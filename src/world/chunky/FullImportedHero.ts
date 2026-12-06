import * as THREE from 'three';
import { improveModelTextures } from './ModelQuality';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CharacterRig } from '../CharacterRig';
import type { HeroClassId } from '../../core/types';
import type { HeroLook } from '../../data/heroLook';
import type { HeroSkin } from './HeroSkin';
import type { RoninAction } from '../ronin/RoninAnimator';
import type { ImportedHeroAsset } from './ImportedHeroAssets';

type Link = { bone: THREE.Object3D; source: THREE.Object3D; end: THREE.Object3D; direction: THREE.Vector3; rest: THREE.Quaternion };
type RotationLink = { bone: THREE.Object3D; source: THREE.Object3D; rest: THREE.Quaternion };
// Account for the class root scale (.93–.97), so default heroes stand slightly
// taller than a 1.06-scaled villager while preserving the player's height choice.
export const HERO_RIG_HEIGHT = 2.30;
const WEAPONS: Partial<Record<HeroClassId,string>> = {samurai:'Warrior_Sword', cavalier:'cavalier-sword', marksman:'Ranger_Bow', mage:'Wizard_Staff', assassin:'Rogue_Dagger', celestial:'Cleric_Staff'};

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
  private readonly polyfork: boolean;
  private readonly headOffset = new THREE.Vector3(0, .12, 0);
  private readonly eyeGlows: THREE.Mesh[] = [];
  private readonly polyClipPose = new Map<THREE.Object3D, THREE.Quaternion>();
  constructor(asset: ImportedHeroAsset, private readonly rig: CharacterRig, private readonly skin: HeroSkin, readonly cls: HeroClassId) {
    this.model = clone(asset.scene) as THREE.Group; this.model.name = 'full-imported-hero';
    this.polyfork = !!this.model.getObjectByName('RightHand');
    improveModelTextures(this.model);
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
    const scale=HERO_RIG_HEIGHT/size.y;
    this.model.scale.setScalar(scale); this.model.position.set(-center.x*scale,-box.min.y*scale,-center.z*scale);
    this.basePosition.copy(this.model.position);
    this.rig.root.add(this.model);
    this.actionSocket.name='imported-action-socket'; this.rig.root.add(this.actionSocket);
    for (const child of [...this.rig.weaponSocket.children])
      if (child.name === 'fishing-rod-in-hand' || child.name === 'boxer-ultimate-pistol') this.actionSocket.add(child);
    const aliases: Record<string,string> = {Hips:'Hips',Abdomen:'Spine',Torso:'Spine2',Neck:'Neck',Head:'Head',
      UpperArmL:'LeftArm',LowerArmL:'LeftForeArm',FistL:'LeftHand',UpperArmR:'RightArm',LowerArmR:'RightForeArm',FistR:'RightHand',
      UpperLegL:'LeftUpLeg',LowerLegL:'LeftLeg',FootL:'LeftFoot',UpperLegR:'RightUpLeg',LowerLegR:'RightLeg',FootR:'RightFoot'};
    const get=(name:string):THREE.Object3D=>{const key=this.polyfork ? aliases[name] ?? name : this.cls === 'cavalier' ? name.replace('Fist', 'Palm') : name;
      const node=this.model.getObjectByName(key);if(!node)throw new Error(`Missing character bone ${name} (${key})`);return node;};
    try {
      this.hand=this.polyfork && (cls==='samurai' || cls==='cavalier' || cls==='marksman') ? get('FistL') : get('FistR');
      this.head=get('Head'); this.addFaceDetails(); this.prepareEyes();
      const polyWeapons: Partial<Record<HeroClassId,string>> = {samurai:'attach-held-greataxe',cavalier:'attach-lefthand',marksman:'attach-lefthand',mage:'attach-held-magic-wand',assassin:'attach-held-stiletto-dagger'};
      const weaponName=this.polyfork ? polyWeapons[cls] : WEAPONS[cls];
      this.weapon=weaponName ? this.model.getObjectByName(weaponName) ?? null : null;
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
      this.mixer=new THREE.AnimationMixer(this.model);asset.animations.forEach(c=>this.clips.set(c.name.split('|').pop()!,c));
      this.prepareProxyLinks(get);
      this.collectFeet();
      this.suppressOldBody();
      this.update(0,0,false,false,'none',0,false);
    } catch(error) { this.dispose(); throw error; }
  }
  /** These two source faces are blank: add subtle, head-attached features without replacing the sculpt. */
  private addFaceDetails(): void {
    if (this.polyfork || !['samurai', 'marksman'].includes(this.cls)) return;
    const geo = new THREE.SphereGeometry(1, 12, 8); this.geometries.add(geo);
    const white = new THREE.MeshStandardMaterial({color: 0xe9e1d8, roughness: .8});
    const pupil = new THREE.MeshStandardMaterial({color: 0x29232b, roughness: .7});
    const browMat = new THREE.MeshStandardMaterial({color: 0x3b302d, roughness: .9});
    const lipMat = new THREE.MeshStandardMaterial({color: 0x815748, roughness: .9});
    for (const mat of [white,pupil,browMat,lipMat]) this.materials.add(mat);
    for (const side of [-1, 1]) {
      const eye = new THREE.Group(); eye.name = 'imported-face-eye';
      eye.position.set(side * .085, .34, .29); eye.rotation.x = -.11;
      const sclera = new THREE.Mesh(geo, white); sclera.scale.set(.038,.016,.006); eye.add(sclera);
      const iris = new THREE.Mesh(geo, pupil); iris.scale.set(.012,.013,.006); iris.position.z = .006; eye.add(iris); this.head.add(eye);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(.084,.013,.01), browMat); this.geometries.add(brow.geometry);
      brow.name = 'imported-face-brow'; brow.position.set(side*.085,.383,.285); brow.rotation.z = -side*.08; this.head.add(brow);
    }
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(.075,.009,.009),lipMat); this.geometries.add(mouth.geometry);
    mouth.name='imported-face-mouth'; mouth.position.set(0,.183,.312); this.head.add(mouth);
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
    if (!this.polyfork) rotation('Body',this.skin.pelvis);rotation('Hips',this.skin.pelvis);rotation('Abdomen',this.rig.chestGroup);rotation('Torso',this.rig.chestGroup);rotation('Neck',this.rig.headGroup);rotation('Head',this.rig.headGroup);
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
  private proxyPose(mounted: boolean, dash = false): void {
    const frame=this.rig.bodyPivot;frame.updateWorldMatrix(true,true);
    const frameQ=frame.getWorldQuaternion(new THREE.Quaternion()), inv=frameQ.clone().invert();
    const apply=(bone:THREE.Object3D,q:THREE.Quaternion)=>{const parent=bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();bone.quaternion.copy(parent.multiply(frameQ).multiply(q));bone.updateWorldMatrix(false,true);};
    for(const r of this.rotations){const q=r.source.getWorldQuaternion(new THREE.Quaternion()).premultiply(inv).multiply(r.rest);apply(r.bone,q);}
    for(const l of this.links){if(!mounted && !dash && /^(UpperLeg|LowerLeg|LeftUpLeg|RightUpLeg|LeftLeg|RightLeg)/.test(l.bone.name)) continue; const a=l.source.getWorldPosition(new THREE.Vector3()),b=l.end.getWorldPosition(new THREE.Vector3());const dir=b.sub(a).applyQuaternion(inv).normalize();
      if(dir.lengthSq()>.01) apply(l.bone,new THREE.Quaternion().setFromUnitVectors(l.direction,dir).multiply(l.rest));}
    if(mounted && !this.polyfork) for(const foot of this.feet){const position=foot.source.getWorldPosition(new THREE.Vector3());
      foot.bone.position.copy(foot.bone.parent!.worldToLocal(position));foot.bone.updateWorldMatrix(false,true);}
  }
  /** Keep proxy joints for gameplay and special props, but never render a second body or equipped weapon. */
  suppressOldBody(): void {
    const inside=(n:THREE.Object3D,root:THREE.Object3D)=>{for(let p:THREE.Object3D|null=n;p;p=p.parent)if(p===root)return true;return false;};
    this.rig.bodyPivot.traverse(node=>{
      if (!(node as THREE.Mesh).isMesh && !(node as THREE.Sprite).isSprite) return;
      if (inside(node,this.model)) return;
      for(let p:THREE.Object3D|null=node;p && p!==this.rig.bodyPivot;p=p.parent){
        if(p.name==='fishing-rod-in-hand' || p.name==='boxer-ultimate-pistol') return;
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
    if (this.polyfork) return speed > .6 ? 'Run' : speed > .06 ? 'Walk' : 'Idle';
    if (this.cls === 'cavalier') {
      if (action === 'death') return 'Death';
      if (action === 'dodge' || action === 'boxer_step') return 'Roll_sword';
      if (action !== 'none' && !['guard','aim','hit','stagger'].includes(action)) return 'Run_swordAttack';
      if (speed > .6) return 'Run_swordRight';
      if (speed > .06) return 'Walking';
      return combat ? 'Idle_swordRight' : 'Idle';
    }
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
  /** Layer authored action gestures directly onto the supplied Mixamo skeleton.
   * GameAssets provides locomotion (and some Ride) clips, not attack clips;
   * these poses are additive to those clips and use gameplay's action clock. */
  private posePolyfork(action: RoninAction): void {
    const u = this.rig.actionProgress < 0 ? (action === 'death' ? 1 : .5) : this.rig.actionProgress;
    const pulse = Math.sin(Math.PI * THREE.MathUtils.clamp(u, 0, 1));
    const turn = Math.sin(Math.PI * Math.min(1, u * 1.5));
    const bone = (name: string, x = 0, y = 0, z = 0): void => {
      const joint = this.model.getObjectByName(name);
      if (!joint) return;
      joint.rotateX(x); joint.rotateY(y); joint.rotateZ(z);
    };
    const leftWeapon = ['samurai','cavalier','marksman'].includes(this.cls);
    const lead = leftWeapon ? 'Left' : 'Right', other = leftWeapon ? 'Right' : 'Left';
    const sign = leftWeapon ? 1 : -1;
    if (action === 'none') return;
    if (action === 'death') { this.model.rotation.z = -.95 * Math.min(1, u * 1.4); return; }
    if (action === 'arrival_inspect') {
      // Study both hands without substituting the first-person proxy geometry.
      bone('Spine2', -.08 * pulse, sign * .08 * pulse);
      bone(`${lead}Arm`, -.55 * pulse, 0, sign * .4 * pulse);
      bone(`${lead}ForeArm`, -.45 * pulse);
      bone(`${other}Arm`, -.4 * pulse, 0, -sign * .35 * pulse);
      bone(`${other}ForeArm`, -.35 * pulse);
      return;
    }
    if (action === 'hit' || action === 'stagger') { bone('Spine2', -.3 * pulse); return; }
    if (action === 'guard' || action === 'boxer_guard' || action === 'aim') {
      bone(`${lead}Arm`, -.6, 0, sign * .45); bone(`${lead}ForeArm`, -.7, 0, 0);
      bone(`${other}Arm`, -.35, 0, -sign * .3); return;
    }
    // Dash uses the authored run cycle unmodified. Adding an extra bend to both
    // thighs/spine on top of that clip visibly crushes some weighted meshes.
    if (action === 'dodge' || action === 'boxer_step') return;
    if (action === 'talk' || action === 'wave' || action === 'victory' || action === 'taunt' || action === 'bond') {
      bone(`${lead}Arm`, -.5 * pulse, 0, sign * .7 * pulse); bone(`${lead}ForeArm`, -.55 * pulse); return;
    }
    if (action === 'interact' || action === 'forage' || action === 'mine') {
      bone('Spine', .3 * pulse); bone(`${lead}Arm`, -.9 * pulse, 0, sign * .2 * pulse); return;
    }
    const ranged = this.cls === 'marksman' || this.cls === 'mage' || this.cls === 'celestial' || /snipe|rapid|fan_fire|shot|cast|light_|recoil|barrage|quickdraw|judge|radiance/.test(action);
    if (ranged) {
      bone('Spine2', .06 * pulse, sign * .15 * pulse);
      bone(`${lead}Arm`, -1.1 * pulse, 0, sign * .55 * pulse);
      bone(`${lead}ForeArm`, -.45 * pulse);
      bone(`${other}Arm`, -.65 * pulse, 0, -sign * .4 * pulse);
      bone(`${other}ForeArm`, -.65 * pulse);
    } else {
      const heavy = /heavy|slam|whirl|spin|ult_|slash_h/.test(action);
      bone('Spine', .1 * pulse, sign * .35 * turn);
      bone('Spine2', 0, sign * .2 * turn);
      bone(`${lead}Arm`, -(heavy ? 1.25 : .95) * pulse, sign * .16 * turn, sign * .75 * pulse);
      bone(`${lead}ForeArm`, -.7 * pulse, 0, -sign * .12 * turn);
      bone(`${other}Arm`, -.5 * pulse, 0, -sign * (heavy ? .55 : .25) * pulse);
      bone(`${other}ForeArm`, -.45 * pulse);
      bone('LeftUpLeg', -.13 * pulse); bone('RightUpLeg', .13 * pulse);
    }
  }
  private updatePolyfork(dt: number, speed: number, action: RoninAction, mounted: boolean, crouch: boolean): void {
    const name = mounted && this.clips.has('Ride') ? 'Ride' : speed > .6 ? 'Run' : speed > .06 ? 'Walk' : 'Idle';
    if (this.inProxyPose) { this.mixer.stopAllAction(); this.current = null; this.currentName = ''; this.resetPose(); this.polyClipPose.clear(); this.inProxyPose = false; }
    // Restore the unmodified clip pose before new actions capture their baseline.
    for (const [joint, rotation] of this.polyClipPose) joint.quaternion.copy(rotation);
    if (this.currentName !== name) {
      const clip = this.clips.get(name) ?? this.clips.get('Idle');
      if (clip) {
        const next = this.mixer.clipAction(clip).reset().setLoop(THREE.LoopRepeat, Infinity).play();
        if (this.current && this.current !== next) { this.current.fadeOut(.12); next.fadeIn(.12); }
        this.current = next; this.currentName = name;
      }
    }
    if (this.current) this.current.timeScale = speed > .06 ? THREE.MathUtils.clamp(.75 + speed * .45,.8,1.35) : 1;
    this.model.rotation.z = 0;
    this.mixer.update(Math.max(0,Math.min(dt,.1)));
    for (const name of ['Hips','Spine','Spine2','LeftArm','RightArm','LeftForeArm','RightForeArm','LeftUpLeg','RightUpLeg','LeftLeg','RightLeg']) {
      const joint = this.model.getObjectByName(name);
      if (joint) {
        let rotation = this.polyClipPose.get(joint);
        if (!rotation) { rotation = new THREE.Quaternion(); this.polyClipPose.set(joint,rotation); }
        rotation.copy(joint.quaternion);
      }
    }
    if (mounted && !this.clips.has('Ride')) {
      for (const side of ['Left','Right']) {
        this.model.getObjectByName(`${side}UpLeg`)?.rotateX(-.9);
        this.model.getObjectByName(`${side}Leg`)?.rotateX(.9);
      }
    } else if (crouch && !mounted) this.model.getObjectByName('Hips')?.rotateX(.18);
    this.posePolyfork(action);
    this.currentAction = action;
    this.placeOnGround(false,mounted); this.syncActionSocket();
  }
  update(dt:number,speed:number,combat:boolean,mounted:boolean,action:RoninAction,duration:number,crouch:boolean):void {
    if(this.disposed)return;
    const dash=action==='dodge' || action==='boxer_step';
    // Fishing retains its functional socket; combat and riding use the model's own skeleton.
    if (this.polyfork && action !== 'fish') { this.updatePolyfork(dt,dash && !mounted ? Math.max(speed,.8) : speed,action,mounted,crouch); return; }
    // Proxy IK's joint targets don't match every imported skeleton (especially
    // Monk), so a dodge must never retarget the model onto that rig.
    const proxy=mounted||(crouch && !dash)||action.startsWith('ult_')||action==='fish';
    if(proxy){
      // Keep the original, anatomically connected legs while the gameplay rig supplies
      // upper-body choreography. The imported foot controls are independent IK targets.
      const proxyClip=mounted && this.polyfork && this.clips.has('Ride') ? 'Ride' : action==='ult_boxer_roll' && this.clips.has('Walk') ? 'Walk' : this.clips.has('Idle_Attacking') ? 'Idle_Attacking' : this.clips.has('Idle_Weapon') ? 'Idle_Weapon' : 'Idle';
      if(!this.inProxyPose || this.currentName!==`proxy:${proxyClip}`){this.mixer.stopAllAction();this.resetPose();
        const clip=this.clips.get(proxyClip);if(clip){this.current=this.mixer.clipAction(clip).reset().setLoop(THREE.LoopRepeat,Infinity).play();}
        this.currentName=`proxy:${proxyClip}`;this.inProxyPose=true;}
      this.mixer.update(Math.max(0,Math.min(dt,.1)));if (!(mounted && this.polyfork && proxyClip === 'Ride')) this.proxyPose(mounted,dash);this.placeOnGround(true,mounted);this.syncActionSocket();return;
    }
    if(this.inProxyPose){this.mixer.stopAllAction();this.current=null;this.currentName='';this.resetPose();this.inProxyPose=false;this.currentAction='none';}
    const clipAction = dash ? 'none' : action;
    const clipSpeed = dash ? Math.max(speed, .8) : speed;
    const name=this.choose(clipAction,clipSpeed,combat), actual=this.clips.has(name)?name:'Idle';
    if(actual!==this.currentName || (clipAction!==this.currentAction && clipAction!=='none')){
      const clip=this.clips.get(actual);if(clip){const next=this.mixer.clipAction(clip);next.reset();
        const once=clipAction!=='none' && !['guard','boxer_guard','aim'].includes(clipAction);
        next.setLoop(once?THREE.LoopOnce:THREE.LoopRepeat,once?1:Infinity);next.clampWhenFinished=once;
        next.timeScale=once&&duration>0?clip.duration/duration:1;next.play();
        if(this.current&&this.current!==next){this.current.fadeOut(.12);next.fadeIn(.12);}this.current=next;this.currentName=actual;}
    }
    // Match the cadence of the original walk/run clips to the player's actual speed.
    if (this.current && clipAction==='none' && clipSpeed>.06) this.current.timeScale=THREE.MathUtils.clamp(.75+clipSpeed*.45,.8,1.35);
    this.currentAction=clipAction;this.mixer.update(Math.max(0,Math.min(dt,.1)));
    this.placeOnGround(false,false);this.syncActionSocket();
  }
  dispose():void {if(this.disposed)return;this.disposed=true;this.mixer?.stopAllAction();this.mixer?.uncacheRoot(this.model);
    for (const child of [...this.actionSocket.children]) this.rig.weaponSocket.add(child);
    this.actionSocket.removeFromParent();this.model.removeFromParent();
    for(const [node,visible] of this.hidden)node.visible=visible;this.hidden.clear();this.geometries.forEach(g=>g.dispose());this.materials.forEach(m=>m.dispose());}
}
