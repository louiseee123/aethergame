import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CharacterRig } from '../CharacterRig';
import type { HeroClassId } from '../../core/types';
import { ARMOR_TONES, EYE_TONES, SKIN_TONES, TRIM_TONES } from '../../data/heroLook';
import type { HeroLook } from '../../data/heroLook';
import type { HeroSkin } from './HeroSkin';

type Link = { bone: THREE.Object3D; source: THREE.Object3D; sourceEnd: THREE.Object3D; restQ: THREE.Quaternion; restDirection: THREE.Vector3 };
type RotLink = { bone: THREE.Object3D; source: THREE.Object3D; restQ: THREE.Quaternion };
const KEEP_CLASS_HEAD = new Set<HeroClassId>(['boxer']);

/** A per-rig copy of the actual Quaternius mesh. Gameplay's existing FK/IK rig remains authoritative. */
export class ImportedHeroPose {
  readonly model: THREE.Object3D;
  private readonly links: Link[] = [];
  private readonly rotLinks: RotLink[] = [];
  private readonly frame: THREE.Object3D;
  private readonly ownedGeometry = new Set<THREE.BufferGeometry>();
  private readonly ownedMaterials = new Set<THREE.Material>();
  private readonly coatUniform = { value: new THREE.Color(0xffffff) };
  private readonly skinUniform = { value: new THREE.Color(0xffffff) };
  private readonly skinStrength = { value: 0 };
  private readonly armorUniform = { value: new THREE.Color(0xffffff) };
  private readonly armorStrength = { value: 0 };
  private readonly trimUniform = { value: new THREE.Color(0xffffff) };
  private readonly trimStrength = { value: 0 };
  private readonly tempQ = new THREE.Quaternion();
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly frameQ = new THREE.Quaternion();
  private readonly frameInvQ = new THREE.Quaternion();
  private readonly parentQ = new THREE.Quaternion();
  private readonly targetQ = new THREE.Quaternion();
  private readonly scratch = new THREE.Vector3();
  private readonly feet: { bone: THREE.Object3D; source: THREE.Object3D }[] = [];
  private readonly ornamentParent: THREE.Object3D | undefined;
  private readonly ornamentParentWasVisible: boolean;
  private readonly ornaments: THREE.Object3D[];
  private readonly armPieces: THREE.Group[] = [];
  private readonly dynamicArms: {
    mesh: THREE.Mesh; vertices: { influences: { target: THREE.Object3D; point: THREE.Vector3; weight: number }[]; hand: boolean }[];
    open: THREE.Object3D | undefined; wrist: THREE.Object3D;
  }[] = [];
  private pupil: THREE.MeshStandardMaterial | null = null;
  private readonly hidden = new Map<THREE.Object3D, boolean>();
  private disposed = false;

  constructor(template: THREE.Object3D, private readonly rig: CharacterRig, private readonly skin: HeroSkin, readonly cls: HeroClassId) {
    this.model = clone(template); this.model.name = 'imported-hero-model'; this.frame = rig.bodyPivot;
    const keepHead = KEEP_CLASS_HEAD.has(cls);
    const ornaments = !keepHead ? skin.importedHeadOrnaments?.() : undefined;
    this.ornamentParent = ornaments?.parent;
    this.ornamentParentWasVisible = ornaments?.parent.visible ?? false;
    // Keep the eye effects, but never layer old hats, crests or helmets onto the imported head.
    this.ornaments = ornaments?.glow ? [ornaments.glow] : [];
    if (this.ornamentParent) this.ornamentParent.visible = true;
    for (const n of ['Warrior_Sword','Wizard_Staff','Cleric_Staff','Ranger_Bow','Rogue_Dagger']) {
      const o = this.model.getObjectByName(n); if (o) o.visible = false;
    }
    if (keepHead) {
      const head = this.model.getObjectByName('Head');
      if (head) for (const child of head.children) if ((child as THREE.Mesh).isMesh) child.visible = false;
    }
    this.frame.add(this.model);
    try {
      this.model.updateWorldMatrix(true, true);
      const get = (name: string): THREE.Object3D => {
        const o = this.model.getObjectByName(name); if (!o) throw new Error(`Missing Quaternius bone ${name}`); return o;
      };
      const body = get('Body'), head = get('Head');
      head.scale.multiplyScalar(.65);
      const distance = head.getWorldPosition(new THREE.Vector3()).distanceTo(body.getWorldPosition(new THREE.Vector3()));
      this.model.scale.setScalar(.72 / Math.max(distance, .01));
      this.model.updateWorldMatrix(true, true);
      const inverse = new THREE.Matrix4().copy(this.frame.matrixWorld).invert();
      const hip = body.getWorldPosition(new THREE.Vector3()).applyMatrix4(inverse);
      const sourceHip = skin.pelvis.getWorldPosition(new THREE.Vector3()).applyMatrix4(inverse);
      this.model.position.add(sourceHip.sub(hip)); this.model.updateWorldMatrix(true, true);
      const invFrame = this.frame.getWorldQuaternion(new THREE.Quaternion()).invert();
      const qOf = (o: THREE.Object3D) => invFrame.clone().multiply(o.getWorldQuaternion(new THREE.Quaternion()));
      const add = (name: string, next: string, source: THREE.Object3D, sourceEnd: THREE.Object3D) => {
        const bone = get(name), child = get(next);
        const direction = child.getWorldPosition(new THREE.Vector3()).sub(bone.getWorldPosition(new THREE.Vector3())).applyQuaternion(invFrame).normalize();
        this.links.push({bone, source, sourceEnd, restQ: qOf(bone), restDirection: direction});
      };
      const rotate = (name: string, source: THREE.Object3D) => { const bone = get(name); this.rotLinks.push({bone, source, restQ: qOf(bone)}); };
      rotate('Body', skin.pelvis); rotate('Hips', skin.pelvis); rotate('Abdomen', rig.chestGroup); rotate('Torso', rig.chestGroup);
      rotate('Neck', rig.headGroup); rotate('Head', rig.headGroup);

      add('UpperLegL','LowerLegL',rig.leftLeg,rig.leftShin); add('LowerLegL','FootL',rig.leftShin,skin.leftFoot);
      add('UpperLegR','LowerLegR',rig.rightLeg,rig.rightShin); add('LowerLegR','FootR',rig.rightShin,skin.rightFoot);
      for (const [name,source] of [['FootL',skin.leftFoot],['FootR',skin.rightFoot]] as const)
        this.feet.push({bone:get(name), source});
      this.prepareMeshes(keepHead);
      if (!keepHead) this.addEyes(head);
      this.update();
      this.suppressOldBody();
    } catch (err) { this.dispose(); throw err; }
  }

  private prepareMeshes(keepHead: boolean): void {
    this.model.traverse(o => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
      // Per-instance resources: templates and their textures may be shared by other rigs.
      mesh.geometry = mesh.geometry.clone(); this.ownedGeometry.add(mesh.geometry);
      const own = (original: THREE.Material): THREE.Material => {
        const mat = original.clone(); this.ownedMaterials.add(mat);
        const uniforms = { coat: this.coatUniform, skin: this.skinUniform, skinStrength: this.skinStrength, armor: this.armorUniform, armorStrength: this.armorStrength, trim: this.trimUniform, trimStrength: this.trimStrength };
        mat.onBeforeCompile = shader => {
          shader.uniforms.heroCoat = uniforms.coat; shader.uniforms.heroSkin = uniforms.skin; shader.uniforms.heroSkinStrength = uniforms.skinStrength;
          shader.uniforms.heroArmor = uniforms.armor; shader.uniforms.heroArmorStrength = uniforms.armorStrength; shader.uniforms.heroTrim = uniforms.trim; shader.uniforms.heroTrimStrength = uniforms.trimStrength;
          shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 heroCoat; uniform vec3 heroSkin; uniform float heroSkinStrength; uniform vec3 heroArmor; uniform float heroArmorStrength; uniform vec3 heroTrim; uniform float heroTrimStrength;');
          shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
            float warmSkin = smoothstep(0.025, 0.12, diffuseColor.r - diffuseColor.b) * smoothstep(0.09, 0.22, diffuseColor.r) * (1.0 - smoothstep(0.55, 0.90, diffuseColor.r - diffuseColor.g));
            vec3 dyed = diffuseColor.rgb * heroCoat;
            vec3 skinDyed = heroSkin * max(0.26, dot(diffuseColor.rgb, vec3(.30,.59,.11))) * 1.4;
            float neutral = 1.0 - smoothstep(.03, .16, max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)) - min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b)));
            float gold = smoothstep(.02,.16,diffuseColor.r-diffuseColor.b) * smoothstep(.0,.10,diffuseColor.g-diffuseColor.b);
            dyed = mix(dyed, heroArmor * max(.18, dot(diffuseColor.rgb,vec3(.3,.59,.11))) * 1.8, neutral * heroArmorStrength * .65);
            dyed = mix(dyed, heroTrim * max(.2, dot(diffuseColor.rgb,vec3(.3,.59,.11))) * 1.6, gold * heroTrimStrength * .55);
            diffuseColor.rgb = mix(dyed, mix(diffuseColor.rgb, skinDyed, heroSkinStrength * .65), warmSkin);`);
        };
        mat.customProgramCacheKey = () => 'quaternius-hero-dye-v1';
        return mat;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material);
      // Move the imported arm surfaces onto the game's existing IK joints and
      // sockets; preserve the rest of the skinned body and its head.
      const geo = mesh.geometry, idx = geo.index, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
      if (mesh.isSkinnedMesh && idx && si && sw) {
        const armBones = new Set<number>(), headBones = new Set<number>(), torsoBones = new Set<number>();
        const segmentNames = /^(UpperArm|LowerArm|Fist|Thumb)/;
        const segments = new Map<string, number[]>();
        mesh.skeleton.bones.forEach((bone, i) => {
          if (/^(UpperArm|LowerArm|Fist|Thumb|Weapon)/.test(bone.name)) armBones.add(i);
          if (/^(Head|Neck)$/.test(bone.name)) headBones.add(i);
          if (/^(Abdomen|Torso)$/.test(bone.name)) torsoBones.add(i);
        });
        const pos = geo.attributes.position;
        const cut = (i: number): boolean => {
          let arm = 0, head = 0, torso = 0;
          for (let k = 0; k < 4; k++) {
            const bone = si.getComponent(i,k), weight = sw.getComponent(i,k);
            if (armBones.has(bone)) arm += weight;
            if (headBones.has(bone)) head += weight;
            if (torsoBones.has(bone)) torso += weight;
          }
          // Shoulder joints also weight the chest and collar. Cutting by bone alone
          // leaves ugly holes in the actual torso, so restrict the arm cut to the outer sleeve.
          return (Math.abs(pos.getX(i)) > .43 && arm > .45) || (keepHead && head > .5) || (this.cls === 'boxer' && torso > .5);
        };
        const output: number[] = [];
        for (let i = 0; i < idx.count; i += 3) {
          const a = idx.getX(i), b = idx.getX(i+1), c = idx.getX(i+2);
          if (Number(cut(a)) + Number(cut(b)) + Number(cut(c)) < 2) { output.push(a,b,c); continue; }
          if (keepHead) continue;
          // Assign each cut triangle to its dominant joint, preserving its original
          // texture and geometry but anchoring it directly to the game's IK chain.
          const weights = new Map<string, number>();
          for (const v of [a,b,c]) for (let k=0;k<4;k++) {
            const name = mesh.skeleton.bones[si.getComponent(v,k)]?.name ?? '';
            if (!segmentNames.test(name)) continue;
            const side = name.endsWith('L') ? 'L' : name.endsWith('R') ? 'R' : '';
            if (!side) continue;
            const part = name.startsWith('UpperArm') ? 'upper' : name.startsWith('LowerArm') ? 'lower' : 'hand';
            const key = part+side; weights.set(key, (weights.get(key) ?? 0)+sw.getComponent(v,k));
          }
          const key = [...weights].sort((a,b)=>b[1]-a[1])[0]?.[0];
          if (key) { const list = segments.get(key) ?? []; list.push(a,b,c); segments.set(key,list); }
        }
        if (!keepHead) this.buildArmPieces(mesh, segments);
        geo.setIndex(output);
      }
      if (/^(ArmGuard|ShoulderPad)/.test(o.name)) o.visible = false;
    });
  }

  /** Bind original pack vertices to the game's shoulder, elbow and wrist pivots.
   * Blending per vertex avoids cracks where imported triangles cross a joint. */
  private buildArmPieces(mesh: THREE.SkinnedMesh, segments: Map<string, number[]>): void {
    const frameInv = this.frame.getWorldQuaternion(new THREE.Quaternion()).invert();
    const frameScale = this.frame.getWorldScale(new THREE.Vector3());
    const surface = mesh.geometry, pos = surface.getAttribute('position'), uv = surface.getAttribute('uv');
    const skinIndex = surface.getAttribute('skinIndex'), skinWeight = surface.getAttribute('skinWeight');
    mesh.updateMatrixWorld(true); mesh.skeleton.update();
    for (const side of ['L','R'] as const) {
      const upper = side === 'L' ? this.rig.leftArm : this.rig.rightArm;
      const lower = side === 'L' ? this.rig.leftForearm : this.rig.rightForearm;
      const hand = side === 'L' ? this.skin.leftHand : this.rig.weaponSocket;
      const descriptors = new Map<string, {target: THREE.Object3D; origin: THREE.Vector3; rotation: THREE.Quaternion}>();
      for (const part of ['upper','lower','hand'] as const) {
        const fromName = part === 'upper' ? 'UpperArm' : 'LowerArm';
        const endName = part === 'upper' ? 'LowerArm' : 'Fist';
        const pivotName = part === 'hand' ? 'Fist' : fromName;
        const from=this.model.getObjectByName(fromName+side), end=this.model.getObjectByName(endName+side), pivot=this.model.getObjectByName(pivotName+side);
        if (!from || !end || !pivot) throw new Error(`Missing imported arm bone ${part}${side}`);
        const direction=end.getWorldPosition(new THREE.Vector3()).sub(from.getWorldPosition(new THREE.Vector3())).applyQuaternion(frameInv).normalize();
        descriptors.set(part, { target:part === 'upper' ? upper : part === 'lower' ? lower : hand,
          origin:pivot.getWorldPosition(new THREE.Vector3()),
          rotation:new THREE.Quaternion().setFromUnitVectors(direction,new THREE.Vector3(0,part === 'hand' ? 0 : -1,part === 'hand' ? -1 : 0)) });
      }
      const indices = [...(segments.get('upper'+side) ?? []), ...(segments.get('lower'+side) ?? []), ...(segments.get('hand'+side) ?? [])];
      if (!indices.length) continue;
      const output: number[] = [], uvs: number[] = [], vertices: { influences: {target: THREE.Object3D; point: THREE.Vector3; weight: number}[]; hand: boolean }[] = [];
      const point = new THREE.Vector3();
      for (const index of indices) {
        point.fromBufferAttribute(pos,index); mesh.applyBoneTransform(index,point); mesh.localToWorld(point);
        const groups = new Map<string,number>();
        for (let k=0;k<4;k++) {
          const weight=skinWeight.getComponent(index,k); if (weight <= .0001) continue;
          const name=mesh.skeleton.bones[skinIndex.getComponent(index,k)]?.name ?? '';
          const kind = /^(LowerArm)/.test(name) ? 'lower' : /^(Fist|Thumb)/.test(name) ? 'hand' : 'upper';
          groups.set(kind,(groups.get(kind) ?? 0)+weight);
        }
        const total=[...groups.values()].reduce((a,b)=>a+b,0) || 1;
        const influences=[...groups].map(([kind,weight]) => {
          const d=descriptors.get(kind)!;
          const local=point.clone().sub(d.origin).applyQuaternion(frameInv).divide(frameScale).applyQuaternion(d.rotation);
          if (kind === 'hand') local.multiplyScalar(.72);
          return { target:d.target, point:local, weight:weight/total };
        });
        const handWeight=groups.get('hand') ?? 0;
        const isHand=handWeight/total > .5;
        vertices.push({influences,hand:isHand}); output.push(0,0,0);
        if (uv) uvs.push(uv.getX(index),uv.getY(index));
      }
      const geometry=new THREE.BufferGeometry();
      const positions=new THREE.Float32BufferAttribute(output,3); positions.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('position',positions); if (uv) geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
      this.ownedGeometry.add(geometry);
      const part=new THREE.Mesh(geometry,mesh.material); part.name=`imported-${side}-arm`;
      part.castShadow=true; part.receiveShadow=true; part.frustumCulled=false; part.userData.dynamicPoseGeometry=true;
      const group=new THREE.Group(); group.name=`imported-${side}-arm-anchor`; group.add(part); this.frame.add(group); this.armPieces.push(group);
      const open = side === 'L' ? this.skin.leftHand.getObjectByName('casting-open-hand') : this.rig.weaponSocket.getObjectByName('casting-open-hand-right');
      // Hide whole hand triangles for open-palm casting, never individual vertices:
      // partially collapsing a triangle creates long spikes across the sleeve.
      for (let i=0; i<vertices.length; i+=3) {
        const handTriangle = vertices[i].hand && vertices[i+1].hand && vertices[i+2].hand;
        vertices[i].hand = vertices[i+1].hand = vertices[i+2].hand = handTriangle;
      }
      this.dynamicArms.push({mesh:part,vertices,open,wrist:hand});
    }
  }

  private updateArms(): void {
    if (!this.dynamicArms.length) return;
    const inverse = new THREE.Matrix4().copy(this.frame.matrixWorld).invert();
    const matrices = new Map<THREE.Object3D, THREE.Matrix4>();
    const v=new THREE.Vector3(), sum=new THREE.Vector3();
    for (const arm of this.dynamicArms) {
      const out=arm.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const wristPosition = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().multiplyMatrices(inverse,arm.wrist.matrixWorld));
      for (let i=0;i<arm.vertices.length;i++) {
        const vertex=arm.vertices[i]; sum.set(0,0,0);
        for (const influence of vertex.influences) {
          let matrix=matrices.get(influence.target);
          if (!matrix) { matrix=new THREE.Matrix4().multiplyMatrices(inverse,influence.target.matrixWorld); matrices.set(influence.target,matrix); }
          sum.addScaledVector(v.copy(influence.point).applyMatrix4(matrix),influence.weight);
        }
        // An open casting palm uses the authored gesture. Collapse only the imported
        // hand triangles onto the wrist, leaving the textured forearm attached.
        if (vertex.hand && arm.open?.visible) sum.copy(wristPosition);
        out.setXYZ(i,sum.x,sum.y,sum.z);
      }
      out.needsUpdate=true; arm.mesh.geometry.computeVertexNormals();
    }
  }

  /** The Warrior and Ranger heads are intentionally blank in the source pack. */
  private addEyes(head: THREE.Object3D): void {
    if (!['samurai', 'cavalier', 'marksman'].includes(this.cls)) return;
    const geo = new THREE.SphereGeometry(1, 10, 8); this.ownedGeometry.add(geo);
    const white = new THREE.MeshStandardMaterial({color: 0xe9e1d8, roughness: .8});
    const pupil = new THREE.MeshStandardMaterial({color: 0x29232b, roughness: .7});
    this.pupil = pupil; this.ownedMaterials.add(white); this.ownedMaterials.add(pupil);
    const browMaterial = new THREE.MeshStandardMaterial({color: 0x3b302d, roughness: .9}); this.ownedMaterials.add(browMaterial);
    for (const side of [-1, 1]) {
      const eye = new THREE.Group(); eye.name = 'imported-face-eye';
      eye.position.set(side * .085, .34, .29); eye.rotation.x = -.11;
      const sclera = new THREE.Mesh(geo, white); sclera.scale.set(.038,.016,.006); eye.add(sclera);
      const iris = new THREE.Mesh(geo, pupil); iris.scale.set(.012,.013,.006); iris.position.z = .006; eye.add(iris);
      head.add(eye);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(.084, .013, .01), browMaterial);
      this.ownedGeometry.add(brow.geometry); brow.name = 'imported-face-brow';
      brow.position.set(side * .085, .383, .285); brow.rotation.z = -side * .08; head.add(brow);
    }
    // The source atlas has no facial features. Add restrained features
    // to the existing head rather than covering it with a mismatched second face.
    const lipMaterial = new THREE.MeshStandardMaterial({color: 0x815748, roughness: .9});
    this.ownedMaterials.add(lipMaterial);
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(.075, .009, .009), lipMaterial);
    this.ownedGeometry.add(mouth.geometry); mouth.name = 'imported-face-mouth';
    mouth.position.set(0, .183, .312); head.add(mouth);
  }

  /** Hide old body and helmet shells while keeping equipment and compatible ornaments. */
  suppressOldBody(): void {
    const keepHead = KEEP_CLASS_HEAD.has(this.cls);
    const belongs = (object: THREE.Object3D, root: THREE.Object3D): boolean => {
      for (let p: THREE.Object3D | null = object; p; p = p.parent) if (p === root) return true;
      return false;
    };
    const scabbard = (this.skin as HeroSkin & { scabbardGroup?: THREE.Object3D }).scabbardGroup;
    this.frame.traverse(node => {
      if (!(node as THREE.Mesh).isMesh && !(node as THREE.Sprite).isSprite) return;
      if (belongs(node, this.model) || this.armPieces.some(piece => belongs(node,piece)) ||
          (this.rig.weaponModel && belongs(node,this.rig.weaponModel)) ||
          (this.rig.offhandWeaponModel && belongs(node,this.rig.offhandWeaponModel)) ||
          (this.skin.leftHand.getObjectByName('casting-open-hand') && belongs(node,this.skin.leftHand.getObjectByName('casting-open-hand')!)) ||
          (this.rig.weaponSocket.getObjectByName('casting-open-hand-right') && belongs(node,this.rig.weaponSocket.getObjectByName('casting-open-hand-right')!)) ||
          belongs(node, this.rig.armorSocket) || belongs(node, this.rig.headgearSocket) ||
          (keepHead && belongs(node, this.rig.headGroup)) || this.ornaments.some(o => belongs(node, o)) || (scabbard && belongs(node, scabbard))) return;
      if (this.cls === 'boxer' && ((belongs(node, this.rig.chestGroup) && !belongs(node, this.rig.headGroup)) ||
          (belongs(node, this.skin.pelvis) && !belongs(node, this.rig.leftLeg) && !belongs(node, this.rig.rightLeg)))) return;
      for (let p: THREE.Object3D | null = node; p && p !== this.frame; p = p.parent)
        if (p.name.startsWith('celestial-wing-') || p.name.endsWith('-back-cloth')) return;
      if (!this.hidden.has(node)) this.hidden.set(node, node.visible);
      node.visible = false;
    });
  }

  setAppearance(coat: number, look: HeroLook): void {
    // Preserve atlas light/shadow and skin while tinting cloth and armor.
    this.coatUniform.value.setHex(coat).lerp(new THREE.Color(0xffffff), .62);
    const skin = SKIN_TONES[look.skin]?.color;
    this.skinStrength.value = skin == null ? 0 : 1;
    this.skinUniform.value.setHex(skin ?? 0xffffff);
    this.armorStrength.value = look.armor ? 1 : 0;
    this.armorUniform.value.setHex(ARMOR_TONES[look.armor]?.color ?? 0xffffff);
    const trim = TRIM_TONES[look.trim]?.color;
    this.trimStrength.value = trim == null ? 0 : 1;
    this.trimUniform.value.setHex(trim ?? 0xffffff);
    this.pupil?.color.setHex(EYE_TONES[look.eyes]?.color ?? 0x29232b);
  }
  setFlash(on: boolean): void {
    for (const mat of this.ownedMaterials) {
      const m = mat as THREE.MeshStandardMaterial;
      if (m.emissive) { m.emissive.setHex(on ? 0x9c2020 : 0); m.emissiveIntensity = on ? .7 : 1; }
    }
  }

  update(): void {
    if (this.disposed) return;
    this.frame.updateWorldMatrix(true, true);
    this.updateArms();
    this.frame.getWorldQuaternion(this.frameQ); this.frameInvQ.copy(this.frameQ).invert();
    const apply = (bone: THREE.Object3D, rotation: THREE.Quaternion): void => {
      this.targetQ.copy(this.frameQ).multiply(rotation);
      bone.parent!.getWorldQuaternion(this.parentQ).invert();
      bone.quaternion.copy(this.parentQ.multiply(this.targetQ)); bone.updateWorldMatrix(false, true);
    };
    for (const r of this.rotLinks) {
      r.source.getWorldQuaternion(this.tempQ); this.tempQ.premultiply(this.frameInvQ).multiply(r.restQ);
      apply(r.bone, this.tempQ);
    }
    for (const l of this.links) {
      l.source.getWorldPosition(this.scratch); l.bone.position.copy(l.bone.parent!.worldToLocal(this.scratch)); l.bone.updateWorldMatrix(false, true);
      const dir = l.sourceEnd.getWorldPosition(this.a).sub(l.source.getWorldPosition(this.b)).applyQuaternion(this.frameInvQ).normalize();
      this.tempQ.setFromUnitVectors(l.restDirection, dir).multiply(l.restQ); apply(l.bone, this.tempQ);
    }
    for (const f of this.feet) {
      f.source.getWorldPosition(this.scratch); f.bone.position.copy(f.bone.parent!.worldToLocal(this.scratch)); f.bone.updateWorldMatrix(false, true);
    }
  }

  dispose(): void {
    if (this.disposed) return; this.disposed = true;
    this.model.removeFromParent();
    for (const piece of this.armPieces) piece.removeFromParent();
    if (this.ornamentParent) this.ornamentParent.visible = this.ornamentParentWasVisible;
    for (const [node, visible] of this.hidden) node.visible = visible;
    this.hidden.clear(); this.ownedGeometry.forEach(g => g.dispose()); this.ownedMaterials.forEach(m => m.dispose());
  }
}
