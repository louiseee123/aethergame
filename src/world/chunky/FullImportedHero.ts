import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CharacterRig } from '../CharacterRig';
import type { HeroClassId } from '../../core/types';
import type { HeroLook } from '../../data/heroLook';
import type { HeroSkin } from './HeroSkin';
import type { RoninAction } from '../ronin/RoninAnimator';
import type { ImportedHeroAsset } from './ImportedHeroAssets';

type Link = { bone: THREE.Object3D; source: THREE.Object3D; end: THREE.Object3D; direction: THREE.Vector3; rest: THREE.Quaternion };
type RotationLink = { bone: THREE.Object3D; source: THREE.Object3D; rest: THREE.Quaternion };
const WEAPONS: Partial<Record<HeroClassId,string>> = {samurai:'Warrior_Sword', cavalier:'Warrior_Sword', marksman:'Ranger_Bow', mage:'Wizard_Staff', assassin:'Rogue_Dagger', celestial:'Cleric_Staff'};

/** The original complete lab character, with its own skeleton and clips.
 * The old rig remains invisible as a gameplay/IK proxy and drives the bespoke cinematic poses. */
export class FullImportedHero {
  readonly model: THREE.Group;
  readonly hand: THREE.Object3D;
  readonly head: THREE.Object3D;
  readonly weapon: THREE.Object3D | null;
  readonly tip = new THREE.Object3D();
  readonly actionSocket = new THREE.Group();
  private readonly footSamples: {mesh: THREE.SkinnedMesh; indices: number[]}[] = [];
  private basePosition = new THREE.Vector3();
  private readonly mixer: THREE.AnimationMixer;
  private readonly clips = new Map<string, THREE.AnimationClip>();
  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly materials = new Set<THREE.Material>();
  private readonly hidden = new Map<THREE.Object3D, boolean>();
  private readonly rest = new Map<THREE.Object3D, {position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3}>();
  private readonly links: Link[] = [];
  private readonly rotations: RotationLink[] = [];
  private readonly feet: {bone: THREE.Object3D; source: THREE.Object3D}[] = [];
  private current: THREE.AnimationAction | null = null;
  private currentName = '';
  private currentAction: RoninAction = 'none';
  private inProxyPose = false;
  private disposed = false;
  private weaponVisible = true;
  private readonly headOffset = new THREE.Vector3(0, .12, 0);
  private readonly eyeGlows: THREE.Mesh[] = [];
  constructor(asset: ImportedHeroAsset, private readonly rig: CharacterRig, private readonly skin: HeroSkin, readonly cls: HeroClassId) {
    this.model = clone(asset.scene) as THREE.Group; this.model.name = 'full-imported-hero';
    this.model.traverse(node => {
      this.rest.set(node,{position:node.position.clone(),quaternion:node.quaternion.clone(),scale:node.scale.clone()});
      const mesh = node as THREE.Mesh; if (!mesh.isMesh) return;
      mesh.geometry = mesh.geometry.clone(); this.geometries.add(mesh.geometry);
      const own = (m: THREE.Material) => { const c=m.clone(); this.materials.add(c); return c; };
      mesh.material=Array.isArray(mesh.material)?mesh.material.map(own):own(mesh.material);
      mesh.castShadow=true; mesh.receiveShadow=true; mesh.frustumCulled=false;
    });
    this.model.updateMatrixWorld(true);
    const box=new THREE.Box3().setFromObject(this.model), size=box.getSize(new THREE.Vector3()), center=box.getCenter(new THREE.Vector3());
    if (box.isEmpty() || size.y < .01) { this.dispose(); throw new Error('Imported character has empty bounds'); }
    const scale=1.9/size.y;
    this.model.scale.setScalar(scale); this.model.position.set(-center.x*scale,-box.min.y*scale,-center.z*scale);
    this.basePosition.copy(this.model.position);
    this.rig.root.add(this.model);
    this.actionSocket.name='imported-action-socket'; this.rig.root.add(this.actionSocket);
    for (const child of [...this.rig.weaponSocket.children])
      if (child.name === 'fishing-rod-in-hand' || child.name === 'boxer-ultimate-pistol') this.actionSocket.add(child);
    const get=(name:string):THREE.Object3D=>{const node=this.model.getObjectByName(name);if(!node)throw new Error(`Missing character bone ${name}`);return node;};
    try {
      this.hand=get('FistR'); this.head=get('Head'); this.prepareEyes(); this.weapon=WEAPONS[cls] ? this.model.getObjectByName(WEAPONS[cls]!) ?? null : null;
      this.tip.name='imported-weapon-tip';
      // Effects follow the lab weapon, rather than the invisible equipped gameplay weapon.
      if (this.weapon && cls !== 'marksman' && (this.weapon as THREE.Mesh).isMesh) {
        const mesh=this.weapon as THREE.Mesh; mesh.geometry.computeBoundingBox();
        const bounds=mesh.geometry.boundingBox!; const handWorld=this.hand.getWorldPosition(new THREE.Vector3());
        mesh.updateWorldMatrix(true,false); let far=-1; const pos=mesh.geometry.getAttribute('position'); const p=new THREE.Vector3();
        for(let i=0;i<pos.count;i++){p.fromBufferAttribute(pos,i);const distance=mesh.localToWorld(p.clone()).distanceToSquared(handWorld);if(distance>far){far=distance;this.tip.position.copy(p);}}
        if (!Number.isFinite(far) || bounds.isEmpty()) this.tip.position.set(0,0,0);
        mesh.add(this.tip);
      } else this.hand.add(this.tip);
      this.mixer=new THREE.AnimationMixer(this.model);asset.animations.forEach(c=>this.clips.set(c.name,c));
      this.prepareProxyLinks(get);
      this.collectFeet();
      this.suppressOldBody();
      this.update(0,0,false,false,'none',0,false);
    } catch(error) { this.dispose(); throw error; }
  }
  private prepareEyes(): void {
    this.rig.root.updateMatrixWorld(true);
    const box=new THREE.Box3().setFromObject(this.head);
    if(box.isEmpty())return;
    const center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3());
    const forward=new THREE.Vector3(0,0,1).applyQuaternion(this.rig.root.getWorldQuaternion(new THREE.Quaternion())).normalize();
    // Anchor the camera near the face rather than the imported neck bone.
    center.y=box.min.y+size.y*.72 - (this.cls === 'boxer' ? 0 : .18 * this.rig.root.getWorldScale(new THREE.Vector3()).x); center.addScaledVector(forward,Math.max(size.x,size.z)*.72);
    this.headOffset.copy(this.head.worldToLocal(center.clone()));
    const right=new THREE.Vector3(1,0,0).applyQuaternion(this.rig.root.getWorldQuaternion(new THREE.Quaternion()));
    const geometry=new THREE.SphereGeometry(.014,8,6);this.geometries.add(geometry);
    for(const side of [-1,1]){
      const material=new THREE.MeshBasicMaterial({color:0xffd36b,transparent:true,opacity:0,depthWrite:false,toneMapped:false});this.materials.add(material);
      const eye=new THREE.Mesh(geometry,material);eye.name='imported-ultimate-eye';
      eye.position.copy(this.head.worldToLocal(center.clone().addScaledVector(right,side*size.x*.14)));
      // Head-space scale compensates for the normalized source model's size.
      const headScale=this.head.getWorldScale(new THREE.Vector3()).x;eye.scale.setScalar(1/Math.max(headScale,.001));eye.visible=false;this.head.add(eye);this.eyeGlows.push(eye);
    }
  }
  setEyeGlow(amount:number,color = 0xfbbf24):void {for(const eye of this.eyeGlows){eye.visible=amount>.001;const material=eye.material as THREE.MeshBasicMaterial;material.color.setHex(color);material.opacity=Math.min(1,Math.max(0,amount));eye.scale.setScalar(Math.max(.2,Math.min(1.7,amount)) / Math.max(this.head.getWorldScale(new THREE.Vector3()).x,.001));}}
  private prepareProxyLinks(get:(name:string)=>THREE.Object3D): void {
    const frame=this.rig.bodyPivot;frame.updateWorldMatrix(true,true);
    const inv=frame.getWorldQuaternion(new THREE.Quaternion()).invert();
    const rotation=(name:string,source:THREE.Object3D)=>{const bone=get(name);this.rotations.push({bone,source,rest:inv.clone().multiply(bone.getWorldQuaternion(new THREE.Quaternion()))});};
    rotation('Body',this.skin.pelvis);rotation('Hips',this.skin.pelvis);rotation('Abdomen',this.rig.chestGroup);rotation('Torso',this.rig.chestGroup);rotation('Neck',this.rig.headGroup);rotation('Head',this.rig.headGroup);
    const link=(name:string,next:string,source:THREE.Object3D,end:THREE.Object3D)=>{const bone=get(name), child=get(next);
      this.links.push({bone,source,end,direction:child.getWorldPosition(new THREE.Vector3()).sub(bone.getWorldPosition(new THREE.Vector3())).applyQuaternion(inv).normalize(),rest:inv.clone().multiply(bone.getWorldQuaternion(new THREE.Quaternion()))});};
    for(const [s,arm,fore,hand,leg,shin,foot] of [
      ['L',this.rig.leftArm,this.rig.leftForearm,this.skin.leftHand,this.rig.leftLeg,this.rig.leftShin,this.skin.leftFoot],
      ['R',this.rig.rightArm,this.rig.rightForearm,this.rig.weaponSocket,this.rig.rightLeg,this.rig.rightShin,this.skin.rightFoot],
    ] as const) {
      link(`UpperArm${s}`,`LowerArm${s}`,arm,fore);link(`LowerArm${s}`,`Fist${s}`,fore,hand);
      link(`UpperLeg${s}`,`LowerLeg${s}`,leg,shin);link(`LowerLeg${s}`,`Foot${s}`,shin,foot);
      this.feet.push({bone:get(`Foot${s}`),source:foot});
    }
  }
  /** Sample the actual skinned feet, not the static glTF bounds, to prevent the imported walk clipping through terrain. */
  private collectFeet(): void {
    this.rig.root.updateMatrixWorld(true);
    this.model.traverse(node=>{
      const mesh=node as THREE.SkinnedMesh;if(!mesh.isSkinnedMesh)return;
      const positions=mesh.geometry.getAttribute('position'), point=new THREE.Vector3(), indices:number[]=[];
      for(let i=0;i<positions.count;i++){
        point.fromBufferAttribute(positions,i);mesh.applyBoneTransform(i,point);mesh.localToWorld(point);this.rig.root.worldToLocal(point);
        if(point.y<.22)indices.push(i);
      }
      // A representative subset is enough to ground the feet, even on the large source meshes.
      const step=Math.max(1,Math.floor(indices.length/160));this.footSamples.push({mesh,indices:indices.filter((_,i)=>i%step===0)});
    });
  }
  private placeOnGround(proxy:boolean, mounted:boolean): void {
    this.model.position.copy(this.basePosition);
    if(proxy) this.model.position.add(this.rig.bodyPivot.position);
    if(mounted)return;
    this.rig.root.updateMatrixWorld(true);
    let min=Infinity;const point=new THREE.Vector3();
    for(const sample of this.footSamples){const pos=sample.mesh.geometry.getAttribute('position');
      for(const i of sample.indices){point.fromBufferAttribute(pos,i);sample.mesh.applyBoneTransform(i,point);sample.mesh.localToWorld(point);this.rig.root.worldToLocal(point);min=Math.min(min,point.y);}}
    if(Number.isFinite(min) && min<0)this.model.position.y-=min;
  }
  private syncActionSocket(): void {
    this.rig.root.updateMatrixWorld(true);
    const p=this.hand.getWorldPosition(new THREE.Vector3());this.rig.root.worldToLocal(p);this.actionSocket.position.copy(p);
    const parentQ=this.rig.root.getWorldQuaternion(new THREE.Quaternion()).invert();
    this.actionSocket.quaternion.copy(parentQ.multiply(this.rig.weaponSocket.getWorldQuaternion(new THREE.Quaternion())));
    this.actionSocket.scale.setScalar(1);
  }
  private resetPose(): void { for(const [node,state] of this.rest){ if(node===this.model) continue;node.position.copy(state.position);node.quaternion.copy(state.quaternion);node.scale.copy(state.scale); } }
  private proxyPose(mounted: boolean): void {
    const frame=this.rig.bodyPivot;frame.updateWorldMatrix(true,true);
    const frameQ=frame.getWorldQuaternion(new THREE.Quaternion()), inv=frameQ.clone().invert();
    const apply=(bone:THREE.Object3D,q:THREE.Quaternion)=>{const parent=bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();bone.quaternion.copy(parent.multiply(frameQ).multiply(q));bone.updateWorldMatrix(false,true);};
    for(const r of this.rotations){const q=r.source.getWorldQuaternion(new THREE.Quaternion()).premultiply(inv).multiply(r.rest);apply(r.bone,q);}
    for(const l of this.links){if(!mounted && /^(UpperLeg|LowerLeg)/.test(l.bone.name)) continue; const a=l.source.getWorldPosition(new THREE.Vector3()),b=l.end.getWorldPosition(new THREE.Vector3());const dir=b.sub(a).applyQuaternion(inv).normalize();
      if(dir.lengthSq()>.01) apply(l.bone,new THREE.Quaternion().setFromUnitVectors(l.direction,dir).multiply(l.rest));}
    if(mounted) for(const foot of this.feet){const position=foot.source.getWorldPosition(new THREE.Vector3());
      foot.bone.position.copy(foot.bone.parent!.worldToLocal(position));foot.bone.updateWorldMatrix(false,true);}
  }
  /** Keep proxy joints for gameplay and special props, but never render a second body or equipped weapon. */
  suppressOldBody(): void {
    const inside=(n:THREE.Object3D,root:THREE.Object3D)=>{for(let p:THREE.Object3D|null=n;p;p=p.parent)if(p===root)return true;return false;};
    this.rig.bodyPivot.traverse(node=>{
      if (!(node as THREE.Mesh).isMesh && !(node as THREE.Sprite).isSprite) return;
      if (inside(node,this.model)) return;
      for(let p:THREE.Object3D|null=node;p && p!==this.rig.bodyPivot;p=p.parent){
        if(p.name.startsWith('celestial-wing-') || p.name==='fishing-rod-in-hand' || p.name==='boxer-ultimate-pistol') return;
      }
      if(!this.hidden.has(node))this.hidden.set(node,node.visible); node.visible=false;
    });
    for(const weapon of [this.rig.weaponModel,this.rig.offhandWeaponModel]) if(weapon){
      if(!this.hidden.has(weapon))this.hidden.set(weapon,weapon.visible);weapon.visible=false;
    }
    if(this.weapon)this.weapon.visible=this.weaponVisible;
  }
  /** The arrival camera uses independent copies of the gameplay proxy arms. */
  restoreProxyCopyVisibility(source:THREE.Object3D,copy:THREE.Object3D):void {
    copy.visible=this.hidden.get(source) ?? source.visible;
    for(let i=0;i<Math.min(source.children.length,copy.children.length);i++)this.restoreProxyCopyVisibility(source.children[i],copy.children[i]);
  }
  setAppearance(_coat:number,_look:HeroLook):void { /* The full lab asset retains its authored materials. */ }
  setFlash(on:boolean):void {for(const m of this.materials){const mat=m as THREE.MeshStandardMaterial;if(mat.emissive){mat.emissive.setHex(on?0x9c2020:0);mat.emissiveIntensity=on?.7:1;}}}
  setWeaponVisible(on:boolean):void {this.weaponVisible=on;if(this.weapon)this.weapon.visible=on;}
  get isWeaponVisible():boolean {return this.weaponVisible;}
  eyeWorld(out:THREE.Vector3,dir?:THREE.Vector3):THREE.Vector3 {
    this.head.updateWorldMatrix(true,false);out.copy(this.headOffset).applyMatrix4(this.head.matrixWorld);
    if(dir){this.model.getWorldQuaternion(new THREE.Quaternion());dir.set(0,0,1).applyQuaternion(this.rig.root.getWorldQuaternion(new THREE.Quaternion())).normalize();}return out;
  }
  lookAtCamera(target:THREE.Vector3):void {
    this.head.updateWorldMatrix(true,false);
    const point=this.head.getWorldPosition(new THREE.Vector3());
    const direction=target.clone().sub(point);direction.y=0;
    if(direction.lengthSq()<.0001)return;
    const forward=new THREE.Vector3(0,0,1).applyQuaternion(this.rig.root.getWorldQuaternion(new THREE.Quaternion()));
    const raw=Math.atan2(direction.x,direction.z)-Math.atan2(forward.x,forward.z);
    const delta=THREE.MathUtils.clamp(Math.atan2(Math.sin(raw),Math.cos(raw)),-1.25,1.25);
    const q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),delta).multiply(this.head.getWorldQuaternion(new THREE.Quaternion()));
    this.head.quaternion.copy(this.head.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q));
    this.head.updateWorldMatrix(false,true);
  }
  restartAction(): void { this.currentAction = 'none'; }
  private choose(action:RoninAction,speed:number,combat:boolean):string {
    if(action==='death')return 'Death';
    if(action==='hit'||action==='stagger')return 'RecieveHit';
    if(action==='dodge'||action==='boxer_step')return 'Roll';
    if(action==='interact'||action==='forage'||action==='mine')return 'PickUp';
    if(action==='cast'||action.startsWith('light_'))return this.clips.has('Spell1')?'Spell1':'Punch';
    if(action!=='none' && action!=='guard' && action!=='boxer_guard' && action!=='aim') {
      if(this.cls==='boxer') return action==='boxer_cross'||action==='boxer_hook'?'Attack2':'Attack';
      if(this.cls==='marksman')return 'Bow_Shoot';
      if(this.cls==='mage'||this.cls==='celestial')return 'Staff_Attack';
      if(this.cls==='assassin')return action==='slash_h'?'Dagger_Attack2':'Dagger_Attack';
      return action==='slash_h'||action==='heavy_slash'?'Sword_Attack2':'Sword_Attack';
    }
    if(speed>.6)return this.clips.has('Run_Weapon')?'Run_Weapon':this.clips.has('Run_Holding')?'Run_Holding':'Run';
    if(speed>.06)return 'Walk';
    if(combat)return this.clips.has('Idle_Attacking')?'Idle_Attacking':this.clips.has('Attacking_Idle')?'Attacking_Idle':'Idle_Weapon';
    return this.clips.has('Idle_Weapon')?'Idle_Weapon':'Idle';
  }
  update(dt:number,speed:number,combat:boolean,mounted:boolean,action:RoninAction,duration:number,crouch:boolean):void {
    if(this.disposed)return;
    const proxy=mounted||crouch||action.startsWith('ult_')||action==='fish';
    if(proxy){
      // Keep the original, anatomically connected legs while the gameplay rig supplies
      // upper-body choreography. The imported foot controls are independent IK targets.
      const proxyClip=action==='ult_boxer_roll' && this.clips.has('Walk') ? 'Walk' : this.clips.has('Idle_Attacking') ? 'Idle_Attacking' : this.clips.has('Idle_Weapon') ? 'Idle_Weapon' : 'Idle';
      if(!this.inProxyPose || this.currentName!==`proxy:${proxyClip}`){this.mixer.stopAllAction();this.resetPose();
        const clip=this.clips.get(proxyClip);if(clip){this.current=this.mixer.clipAction(clip).reset().setLoop(THREE.LoopRepeat,Infinity).play();}
        this.currentName=`proxy:${proxyClip}`;this.inProxyPose=true;}
      this.mixer.update(Math.max(0,Math.min(dt,.1)));this.proxyPose(mounted);this.placeOnGround(true,mounted);this.syncActionSocket();return;
    }
    if(this.inProxyPose){this.mixer.stopAllAction();this.current=null;this.currentName='';this.resetPose();this.inProxyPose=false;this.currentAction='none';}
    const name=this.choose(action,speed,combat), actual=this.clips.has(name)?name:'Idle';
    if(actual!==this.currentName || (action!==this.currentAction && action!=='none')){
      const clip=this.clips.get(actual);if(clip){const next=this.mixer.clipAction(clip);next.reset();
        const once=action!=='none' && !['guard','boxer_guard','aim'].includes(action);
        next.setLoop(once?THREE.LoopOnce:THREE.LoopRepeat,once?1:Infinity);next.clampWhenFinished=once;
        next.timeScale=once&&duration>0?clip.duration/duration:1;next.play();
        if(this.current&&this.current!==next){this.current.fadeOut(.12);next.fadeIn(.12);}this.current=next;this.currentName=actual;}
    }
    this.currentAction=action;this.mixer.update(Math.max(0,Math.min(dt,.1)));
    this.placeOnGround(false,false);this.syncActionSocket();
  }
  dispose():void {if(this.disposed)return;this.disposed=true;this.mixer?.stopAllAction();this.mixer?.uncacheRoot(this.model);
    for (const child of [...this.actionSocket.children]) this.rig.weaponSocket.add(child);
    this.actionSocket.removeFromParent();this.model.removeFromParent();
    for(const [node,visible] of this.hidden)node.visible=visible;this.hidden.clear();this.geometries.forEach(g=>g.dispose());this.materials.forEach(m=>m.dispose());}
}
