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

/** Same Quaternius skeleton and outfit family as the town NPCs. The combat rig
 * stays alive as the AI/FX proxy, while its actual weapon follows the new hand. */
export class EnemyVisual {
  private model: THREE.Group | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private clips = new Map<string, THREE.AnimationClip>();
  private current: THREE.AnimationAction | null = null;
  private name = '';
  private disposed = false;
  private flash = 0;
  private materials: THREE.MeshStandardMaterial[] = [];
  private oldMeshes: THREE.Mesh[] = [];
  private readonly handRotation = new THREE.Euler(-Math.PI / 2, 0, 0);
  constructor(private rig: CharacterRig, private coat: number, private category: 'melee' | 'firearm' = 'melee', loader: () => Promise<Assets> = load) {
    if (loader === load && (typeof window === 'undefined' || typeof window.fetch !== 'function')) return;
    void loader().then(asset => { if (!this.disposed) this.install(asset); })
      .catch(e => console.warn('Could not load enemy model; retaining procedural rig.', e));
  }
  private install(asset: Assets): void {
    const model = clone(asset.scene) as THREE.Group; model.name = 'quaternius-enemy';
    const hand = model.getObjectByName(this.category === 'firearm' ? 'hand_l' : 'hand_r'), sword = model.getObjectByName('Espada');
    if (!hand) return;
    if (sword) sword.visible = false;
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
    model.traverse(o => { if ((o as THREE.Mesh).isMesh && o !== sword && o.parent !== sword && o.visible) box.union(new THREE.Box3().setFromObject(o)); });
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
      if (!ancestor) { this.oldMeshes.push(m); m.visible = false; }
    });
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
    const name = this.rig.isDead ? 'Death01' : this.flash > 0 ? 'Hit_Chest' :
      action === 'recoil' ? (this.clips.has('Pistol_Shoot') ? 'Pistol_Shoot' : 'Spell_Simple_Shoot') :
      action !== 'none' && action !== 'taunt' ? 'Sword_Attack' :
      speed > .75 ? 'Jog_Fwd_Loop' : speed > .1 ? 'Walk_Loop' :
      combat && category === 'firearm' && this.clips.has('Pistol_Idle_Loop') ? 'Pistol_Idle_Loop' : 'Idle_Loop';
    if (this.name !== name) {
      const clip = this.clips.get(name);
      if (clip) {
        const next = this.mixer.clipAction(clip); next.reset();
        if (['Death01', 'Hit_Chest', 'Sword_Attack', 'Spell_Simple_Shoot', 'Pistol_Shoot'].includes(name)) { next.setLoop(THREE.LoopOnce, 1); next.clampWhenFinished = true; }
        else { next.setLoop(THREE.LoopRepeat, Infinity); next.clampWhenFinished = false; }
        next.play(); if (this.current && this.current !== next) { this.current.fadeOut(.12); next.fadeIn(.12); }
        this.current = next; this.name = name;
      }
    }
    this.mixer.update(Math.max(0, Math.min(dt, .15)));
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
