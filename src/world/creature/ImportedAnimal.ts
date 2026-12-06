import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CompanionDefinition } from '../../core/types';
import type { CreatureAction } from './QuadrupedAnimator';

type Kind = 'wolf' | 'stag';
type Template = { scene: THREE.Group; animations: THREE.AnimationClip[] };
const templates = new Map<Kind, Promise<Template>>();
function load(kind: Kind): Promise<Template> {
  let result = templates.get(kind);
  if (!result) {
    result = new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}assets/quaternius-animals/${kind}.glb`).then(g => ({scene:g.scene, animations:g.animations}));
    templates.set(kind,result); result.catch(() => { if (templates.get(kind) === result) templates.delete(kind); });
  }
  return result;
}
/** Imported animal is visual only; the procedural rig still owns all combat, mount and world anchors. */
export class ImportedAnimal {
  private model: THREE.Group | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private current: THREE.AnimationAction | null = null;
  private name = '';
  private readonly clips = new Map<string, THREE.AnimationClip>();
  private dead = false;
  private resting = false;
  private action: { kind: CreatureAction; duration: number; elapsed: number } | null = null;
  private disposed = false;
  private readonly materials: THREE.MeshStandardMaterial[] = [];
  constructor(private readonly root: THREE.Group, private readonly fallback: THREE.Group, private readonly def: CompanionDefinition,
    private readonly kind: Kind, loader: (kind: Kind) => Promise<Template> = load) {
    if (loader === load && (typeof window === 'undefined' || typeof window.fetch !== 'function')) return;
    void loader(kind).then(template => {
      if (this.disposed) return;
      const model = clone(template.scene) as THREE.Group; model.name = `imported-companion-${kind}`;
      model.traverse(node => {
        const mesh = node as THREE.Mesh; if (!mesh.isMesh) return;
        mesh.geometry = mesh.geometry.clone();
        const material = (m: THREE.Material): THREE.Material => {
          const copy = m.clone() as THREE.MeshStandardMaterial;
          if (copy.color && (copy.name === 'Main' || copy.name === 'Material')) copy.color.lerp(new THREE.Color(def.visual.primaryColor), .68);
          if (copy.color && copy.name === 'Main_Light') copy.color.lerp(new THREE.Color(def.visual.secondaryColor), .35);
          if (copy.color && kind === 'stag' && mesh.name === 'Stag_Horns') copy.color.lerp(new THREE.Color(def.visual.secondaryColor), .72);
          this.materials.push(copy); return copy;
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(material) : material(mesh.material);
        mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
      });
      model.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(model), height = bounds.max.y-bounds.min.y;
      if (!Number.isFinite(height) || height < .01) { this.disposeModel(model); return; }
      // Heights match the existing adult silhouettes, independent of the caller's visual.scale.
      const scale = (kind === 'wolf' ? 1.22 : 1.95) / height;
      model.scale.setScalar(scale); model.position.y = -bounds.min.y * scale;
      this.model = model; root.add(model); this.fallback.visible = false;
      this.mixer = new THREE.AnimationMixer(model);
      template.animations.forEach(clip => this.clips.set(clip.name,clip));
      this.update(0,0);
    }).catch(error => console.warn(`Could not load ${kind} companion; keeping the original rig.`,error));
  }
  private disposeModel(model: THREE.Object3D): void {
    model.traverse(node => { const mesh=node as THREE.Mesh; if (!mesh.isMesh) return; mesh.geometry.dispose();
      if (Array.isArray(mesh.material)) mesh.material.forEach(m=>m.dispose()); else mesh.material.dispose(); });
  }
  playAction(kind: CreatureAction, duration: number): void { this.action = {kind,duration:Math.max(.01,duration),elapsed:0}; this.name = ''; }
  cancelAction(): void { this.action = null; this.name = ''; }
  die(): void { this.dead = true; this.action = null; this.name = ''; }
  revive(): void { this.dead = false; this.action = null; this.name = ''; }
  setResting(value: boolean): void { this.resting = value; }
  update(dt: number, speed: number, flash = false, glow = 0, glowColor = new THREE.Color(0xffffff)): void {
    if (!this.mixer) return;
    if (this.action) { this.action.elapsed += Math.max(0,dt); if (this.action.elapsed >= this.action.duration) this.action = null; }
    const attack = this.kind === 'wolf' ? 'Attack' : 'Attack_Headbutt';
    const actionClip = this.action && (['pounce','swipe','slam','gore'].includes(this.action.kind) ? attack :
      this.action.kind === 'dodge' ? 'Gallop' : this.action.kind === 'hurt' ? 'Idle' : 'Idle_2');
    const target = this.dead ? 'Death' : actionClip || (speed > .8 ? 'Gallop' : speed > .08 ? 'Walk' : this.resting ? (this.kind === 'wolf' ? 'Idle_2_HeadLow' : 'Idle_Headlow') : 'Idle');
    if (target !== this.name) {
      const clip = this.clips.get(target) ?? this.clips.get('Idle');
      if (clip) {
        const next = this.mixer.clipAction(clip); next.reset();
        const once = this.dead || !!this.action;
        next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); next.clampWhenFinished = once;
        next.timeScale = this.action ? clip.duration / this.action.duration : 1; next.play();
        if (this.current && this.current !== next) { this.current.fadeOut(.12); next.fadeIn(.12); }
        this.current = next; this.name = target;
      }
    }
    for (const material of this.materials) if (material.emissive) {
      if (flash) material.emissive.setHex(0xaa2222);
      else material.emissive.copy(glowColor).multiplyScalar(glow * .36);
    }
    this.mixer.update(Math.max(0,Math.min(dt,.1)));
  }
  dispose(): void {
    if (this.disposed) return; this.disposed=true;
    if (this.model) { this.mixer?.stopAllAction(); this.mixer?.uncacheRoot(this.model); this.model.removeFromParent(); this.disposeModel(this.model); }
    this.model=null; this.mixer=null; this.fallback.visible = true;
  }
}
