import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CharacterRig } from './CharacterRig';

export type Assets = { scene: THREE.Group; clips: THREE.AnimationClip[] };
let loading: Promise<Assets> | undefined;
function load(): Promise<Assets> {
  if (!loading) {
    const loader = new GLTFLoader(), base = `${import.meta.env.BASE_URL}assets/quaternius-enemies/`;
    const optional = (name: string) => loader.loadAsync(`${base}${name}.glb`).then(g => g.animations).catch(() => []);
    const request = Promise.all([loader.loadAsync(`${base}ranger.glb`), loader.loadAsync(`${base}animations.glb`),
      optional('Pistol_Idle_Loop'), optional('Pistol_Shoot')])
      .then(([model, animations, idle, shoot]) => ({scene: model.scene, clips: [...animations.animations, ...idle, ...shoot]}));
    loading = request; request.catch(() => { if (loading === request) loading = undefined; });
  }
  return loading;
}

const variantCache = new Map<number, Promise<Assets>>();
export function enemyVariantFor(instanceId: string, island: number): number {
  let hash = 2166136261;
  for (const c of instanceId) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  return ((hash >>> 0) + Math.max(0,island)) % 6 + 1;
}
function loadVariant(variant: number): Promise<Assets> {
  let pending = variantCache.get(variant);
  if (!pending) {
    pending = new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}assets/gameassets/enemynpc${variant}.glb`).then(g => ({scene:g.scene, clips:g.animations}));
    variantCache.set(variant,pending);
    pending.catch(() => { if (variantCache.get(variant) === pending) variantCache.delete(variant); });
  }
  return pending;
}

/** The combat rig stays alive as the AI/FX proxy. Polyfork enemies render only
 * their authored model and equipment, not the separate gameplay weapon. */
export class EnemyVisual {
  private model: THREE.Group | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private clips = new Map<string, THREE.AnimationClip>();
  private current: THREE.AnimationAction | null = null;
  private name = '';
  private lastProgress = -1;
  private disposed = false;
  private flash = 0;
  private polyfork = false;
  private polyArm: THREE.Object3D | null = null;
  private polyArmRest = new THREE.Quaternion();
  private materials: THREE.MeshStandardMaterial[] = [];
  private oldMeshes: THREE.Mesh[] = [];
  private readonly handRotation = new THREE.Euler(-Math.PI / 2, 0, 0);
  constructor(private rig: CharacterRig, private coat: number, private category: 'melee' | 'firearm' = 'melee', loader: () => Promise<Assets> = load, private readonly variant?: number) {
    if (loader === load && (typeof window === 'undefined' || typeof window.fetch !== 'function')) return;
    void (variant !== undefined && loader === load ? loadVariant(variant) : loader()).then(asset => { if (!this.disposed) this.install(asset); })
      .catch(e => console.warn('Could not load enemy model; retaining procedural rig.', e));
  }
  private install(asset: Assets): void {
    const model = clone(asset.scene) as THREE.Group;
    this.polyfork = !!model.getObjectByName('RightHand');
    model.name = this.polyfork ? 'polyfork-enemy' : 'quaternius-enemy';
    if (this.variant !== undefined) model.userData.variant = this.variant;
    const hand = model.getObjectByName(this.polyfork ? 'RightHand' : this.category === 'firearm' ? 'hand_l' : 'hand_r'), sword = model.getObjectByName('Espada');
    if (!hand) return;
    if (sword) sword.visible = false;
    // Preserve any equipment authored into the supplied base model.
    this.polyArm = this.polyfork ? model.getObjectByName('RightArm') ?? null : null;
    if (this.polyArm) this.polyArmRest.copy(this.polyArm.quaternion);
    model.traverse(o => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      m.geometry = m.geometry.clone();
      const copy = (mat: THREE.Material): THREE.Material => {
        const c = mat.clone() as THREE.MeshStandardMaterial;
        if (c.color && /Ranger/i.test(c.name)) c.color.lerp(new THREE.Color(this.coat), .22);
        if (c.emissive) this.materials.push(c);
        return c;
      };
      m.material = Array.isArray(m.material) ? m.material.map(copy) : copy(m.material);
      m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
    });
    // Source bounding boxes include the sword, so measure only visible body meshes.
    model.updateMatrixWorld(true);
    const box = new THREE.Box3();
    model.traverse(o => {
      if (!(o as THREE.Mesh).isMesh) return;
      for (let parent: THREE.Object3D | null = o; parent && parent !== model; parent = parent.parent) if (!parent.visible) return;
      box.union(new THREE.Box3().setFromObject(o));
    });
    const size = box.getSize(new THREE.Vector3());
    if (box.isEmpty() || size.y < .01) {
      model.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return;
        m.geometry.dispose(); if (Array.isArray(m.material)) m.material.forEach(v => v.dispose()); else m.material.dispose();
      });
      this.materials = [];
      return;
    }
    const scale = 1.92 / size.y; model.scale.setScalar(scale);
    model.position.set(-(box.min.x + box.max.x) * .5 * scale, -box.min.y * scale, -(box.min.z + box.max.z) * .5 * scale);
    this.rig.root.traverse(o => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      let ancestor: THREE.Object3D | null = o;
      while (ancestor && ancestor !== this.rig.visibleWeaponModel) ancestor = ancestor.parent;
      if (this.polyfork || !ancestor) { this.oldMeshes.push(m); m.visible = false; }
    });
    if (this.polyfork) {
      if (this.rig.weaponModel) this.rig.weaponModel.visible = false;
      if (this.rig.offhandWeaponModel) this.rig.offhandWeaponModel.visible = false;
    }
    this.rig.root.add(model); this.model = model;
    hand.add(this.rig.weaponSocket); this.rig.weaponSocket.position.set(0, .06, 0);
    this.rig.weaponSocket.rotation.copy(this.handRotation);
    this.clips = new Map(asset.clips.map(clip => [clip.name, clip]));
    this.mixer = new THREE.AnimationMixer(model);
    this.update(0, 0);
  }
  hit(): void { this.flash = .18; }
  update(dt: number, speed: number, combat = false, category: 'melee' | 'firearm' = 'melee'): void {
    if (!this.mixer || !this.model) return;
    const action = this.rig.currentAction;
    const attacking=action !== 'none' && !['taunt','guard','boxer_guard','aim'].includes(action);
    const name = this.polyfork ? (speed > .85 ? 'Run' : speed > .1 ? 'Walk' : 'Idle') : this.rig.isDead ? 'Death01' : this.flash > 0 ? 'Hit_Chest' :
      action === 'recoil' ? (this.clips.has('Pistol_Shoot') ? 'Pistol_Shoot' : 'Spell_Simple_Shoot') :
      action === 'dodge' || action === 'boxer_step' ? 'Roll' :
      action.startsWith('boxer_') ? (action.includes('cross') || action.includes('hook') ? 'Punch_Cross' : 'Punch_Jab') :
      attacking ? 'Sword_Attack' : speed > .85 && this.clips.has('Sprint_Loop') ? 'Sprint_Loop' : speed > .4 ? 'Jog_Fwd_Loop' : speed > .1 ? 'Walk_Loop' :
      combat && category === 'firearm' && this.clips.has('Pistol_Idle_Loop') ? 'Pistol_Idle_Loop' : combat && this.clips.has('Sword_Idle') ? 'Sword_Idle' : 'Idle_Loop';
    const progress=this.rig.actionProgress;
    const restarted=attacking && progress>=0 && this.lastProgress>=0 && progress < this.lastProgress-.2;
    if (this.name !== name || restarted) {
      const clip = this.clips.get(name);
      if (clip) {
        const next = this.mixer.clipAction(clip); next.reset();
        const once=!this.polyfork && (this.rig.isDead || this.flash>0 || attacking);
        next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);next.clampWhenFinished=once;
        next.timeScale=!this.polyfork && attacking ? clip.duration / Math.max(.15,this.rig.actionDuration) : 1;
        next.play(); if (this.current && this.current !== next) { this.current.fadeOut(.1); next.fadeIn(.1); }
        this.current = next; this.name = name;
      }
    }
    this.lastProgress=progress;
    if (this.polyArm) this.polyArm.quaternion.copy(this.polyArmRest);
    this.mixer.update(Math.max(0, Math.min(dt, .15)));
    if (this.polyfork && this.polyArm && attacking && !this.rig.isDead) {
      // The supplied models only have locomotion clips; layer a bounded combat
      // gesture over the clip, timed by the same action progress as damage.
      const phase = Math.sin(Math.PI * THREE.MathUtils.clamp(progress,0,1));
      this.polyArm.rotateX(-1.1 * phase); this.polyArm.rotateZ(-.35 * phase);
    }
    if (this.polyfork) this.model.rotation.z = this.rig.isDead ? -Math.PI * .45 : 0;
    this.flash = Math.max(0, this.flash - dt);
    for (const mat of this.materials) mat.emissive.setHex(this.flash > 0 ? 0x772222 : 0);
    // The old IK animator still updates this socket for gameplay, so restore its
    // imported hand-space orientation after it runs each frame.
    this.rig.weaponSocket.position.set(0, .06, 0); this.rig.weaponSocket.rotation.copy(this.handRotation);
  }
  dispose(): void {
    this.disposed = true;
    if (this.mixer && this.model) { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.model); }
  }
}
