import * as THREE from 'three';
import { improveModelTextures } from '../chunky/ModelQuality';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CompanionDefinition } from '../../core/types';
import type { CreatureAction } from './QuadrupedAnimator';

export type AnimalKind = 'SpectralStag' | 'wolf' | 'stag' | 'Mushroom' | 'Cactus' | 'YellowDragon' | 'Alien' | 'Bat' | 'Fox' | 'Velociraptor' | 'Wasp' | 'Spider' | 'Snake' | 'Frog' | 'Rat' | 'Armabee' | 'Alpaking' | 'Squidle' | 'Hywirl' | 'Dragon' | 'Ghost' | 'Goleling' | 'Glub';
type Kind = AnimalKind;
type Template = { scene: THREE.Group; animations: THREE.AnimationClip[] };
const templates = new Map<Kind, Promise<Template>>();
function load(kind: Kind): Promise<Template> {
  let result = templates.get(kind);
  if (!result) {
    result = new GLTFLoader().loadAsync(kind === 'SpectralStag' ? `${import.meta.env.BASE_URL}assets/gameassets/spectral-stag-base.glb` : kind === 'wolf' || kind === 'stag' ? `${import.meta.env.BASE_URL}assets/quaternius-animals/${kind}.glb` : ['Fox', 'Velociraptor', 'Wasp', 'Spider', 'Snake', 'Frog', 'Rat'].includes(kind) ? `${import.meta.env.BASE_URL}assets/frontier-creatures/${kind}.glb` : ['Armabee', 'Alpaking', 'Squidle', 'Hywirl', 'Dragon', 'Ghost', 'Goleling', 'Glub'].includes(kind) ? `${import.meta.env.BASE_URL}assets/ultimate-monsters/${kind}.gltf` : `${import.meta.env.BASE_URL}assets/fantasy-creatures/${kind}.gltf`).then(g => ({scene:g.scene, animations:g.animations}));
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
    private readonly kind: Kind, loader: (kind: Kind) => Promise<Template> = load, private readonly tint?: number) {
    if (loader === load && (typeof window === 'undefined' || typeof window.fetch !== 'function')) return;
    void loader(kind).then(template => {
      if (this.disposed) return;
      const model = clone(template.scene) as THREE.Group; model.name = `imported-companion-${kind}`; improveModelTextures(model);
      model.traverse(node => {
        const mesh = node as THREE.Mesh; if (!mesh.isMesh) return;
        mesh.geometry = mesh.geometry.clone();
        // The upstream Wasp export contains a few NaN skin weights. Repair those
        // vertices per instance before computing bounds or sending them to WebGL.
        if (kind === 'Wasp' && (mesh as THREE.SkinnedMesh).isSkinnedMesh) {
          const weights = mesh.geometry.getAttribute('skinWeight');
          const joints = mesh.geometry.getAttribute('skinIndex');
          if (weights && joints) for (let i = 0; i < weights.count; i++) {
            const w = [weights.getX(i), weights.getY(i), weights.getZ(i), weights.getW(i)].map(v => Number.isFinite(v) && v > 0 ? v : 0);
            const sum = w.reduce((a,b) => a+b, 0);
            if (sum < 1e-8) { weights.setXYZW(i, 1, 0, 0, 0); joints.setXYZW(i, 0, 0, 0, 0); }
            else weights.setXYZW(i, w[0]/sum, w[1]/sum, w[2]/sum, w[3]/sum);
          }
        }
        const material = (m: THREE.Material): THREE.Material => {
          const copy = m.clone() as THREE.MeshStandardMaterial;
          if ((kind === 'wolf' || kind === 'stag') && copy.color && (copy.name === 'Main' || copy.name === 'Material')) copy.color.lerp(new THREE.Color(def.visual.primaryColor), .68);
          if ((kind === 'wolf' || kind === 'stag') && copy.color && copy.name === 'Main_Light') copy.color.lerp(new THREE.Color(def.visual.secondaryColor), .35);
          if (copy.color && kind === 'stag' && mesh.name === 'Stag_Horns') copy.color.lerp(new THREE.Color(def.visual.secondaryColor), .72);
          if (this.tint !== undefined && copy.color) copy.color.multiply(new THREE.Color(this.tint));
          this.materials.push(copy); return copy;
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(material) : material(mesh.material);
        mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
      });
      model.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(model), height = bounds.max.y-bounds.min.y;
      if (!Number.isFinite(height) || height < .01) { this.disposeModel(model); return; }
      // Heights match the existing adult silhouettes, independent of the caller's visual.scale.
      const scale = (kind === 'wolf' ? 1.22 : kind === 'stag' || kind === 'SpectralStag' ? 1.95 : kind === 'YellowDragon' ? 1.35 : 1.2) / height;
      model.scale.setScalar(scale); model.position.y = -bounds.min.y * scale + (kind === 'YellowDragon' ? 0.8 : kind === 'Bat' || kind === 'Wasp' || ['Armabee','Alpaking','Squidle','Hywirl','Dragon','Ghost','Goleling','Glub'].includes(kind) ? 0.65 : 0);
      this.model = model; root.add(model); this.fallback.visible = false;
      this.mixer = new THREE.AnimationMixer(model);
      template.animations.forEach(clip => {
        const plain = clip.name.split('|').pop()!.replace(/^(Velociraptor|Wasp|Spider|Snake|Frog|Rat)_/, '');
        this.clips.set(plain, clip);
      });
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
    const ultimate = ['Armabee','Alpaking','Squidle','Hywirl','Dragon','Ghost','Goleling','Glub'].includes(this.kind);
    const frontier = ['Fox','Velociraptor','Wasp','Spider','Snake','Frog','Rat'].includes(this.kind);
    const cute = !frontier && !ultimate && this.kind !== 'wolf' && this.kind !== 'stag';
    const attack = cute ? 'Bite_Front' : this.kind === 'wolf' ? 'Attack' : 'Attack_Headbutt';
    const actionClip = this.action && (cute ? (this.action.kind === 'hurt' ? 'HitRecieve' : ['pounce','swipe','slam','gore','dive'].includes(this.action.kind) ? attack : this.kind === 'YellowDragon' || this.kind === 'Bat' ? 'Flying' : 'Jump') : (['pounce','swipe','slam','gore'].includes(this.action.kind) ? attack :
      this.action.kind === 'dodge' ? 'Gallop' : this.action.kind === 'hurt' ? 'Idle' : 'Idle_2'));
    const frontierTarget = this.dead ? 'Death' : this.action?.kind === 'hurt' && this.clips.has('Idle_HitReact_Left') ? 'Idle_HitReact_Left' : this.action?.kind === 'dodge' && this.clips.has('Jump') ? 'Jump' : this.action && ['pounce','swipe','slam','gore','dive'].includes(this.action.kind) ? 'Attack' : this.kind === 'Wasp' ? 'Flying' : speed > .8 ? (this.kind === 'Fox' ? 'Gallop' : this.kind === 'Frog' ? 'Jump' : 'Run') : speed > .08 ? (this.kind === 'Frog' ? 'Jump' : 'Walk') : 'Idle';
    const ultimateTarget = this.dead ? 'Death' : this.action?.kind === 'hurt' ? 'HitReact' : this.action && ['pounce','swipe','slam','gore','dive'].includes(this.action.kind) ? (['pounce','gore','dive'].includes(this.action.kind) && this.clips.has('Headbutt') ? 'Headbutt' : 'Punch') : speed > .08 ? 'Fast_Flying' : 'Flying_Idle';
    const target = this.kind === 'SpectralStag' ? (speed > .8 ? 'Run' : speed > .08 ? 'Walk' : 'Idle') : ultimate ? ultimateTarget : frontier ? frontierTarget : this.dead ? 'Death' : actionClip || (cute ? (this.kind === 'YellowDragon' || this.kind === 'Bat' ? 'Flying' : speed > .08 ? 'Walk' : 'Idle') : speed > .8 ? 'Gallop' : speed > .08 ? 'Walk' : this.resting ? (this.kind === 'wolf' ? 'Idle_2_HeadLow' : 'Idle_Headlow') : 'Idle');
    if (target !== this.name) {
      const clip = this.clips.get(target) ?? this.clips.get('Idle') ?? this.clips.get('Flying') ?? this.clips.get('Flying_Idle');
      if (clip) {
        const next = this.mixer.clipAction(clip); next.reset();
        const once = this.kind !== 'SpectralStag' && (this.dead || !!this.action);
        next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); next.clampWhenFinished = once;
        next.timeScale = this.kind !== 'SpectralStag' && this.action ? clip.duration / this.action.duration : 1; next.play();
        if (this.current && this.current !== next) { this.current.fadeOut(.12); next.fadeIn(.12); }
        this.current = next; this.name = target;
      }
    }
    for (const material of this.materials) if (material.emissive) {
      if (flash) material.emissive.setHex(0xaa2222);
      else material.emissive.copy(glowColor).multiplyScalar(glow * .36);
    }
    this.mixer.update(Math.max(0,Math.min(dt,.1)));
    if (this.kind === 'SpectralStag' && this.model) {
      // The supplied stag only has locomotion clips; retain visible action and
      // death feedback while the procedural rig handles gameplay and timing.
      const phase = this.action ? Math.sin(Math.PI * Math.min(1,this.action.elapsed / this.action.duration)) : 0;
      this.model.rotation.x = -.22 * phase;
      this.model.rotation.z = this.dead ? -.7 : 0;
    }
  }
  dispose(): void {
    if (this.disposed) return; this.disposed=true;
    if (this.model) { this.mixer?.stopAllAction(); this.mixer?.uncacheRoot(this.model); this.model.removeFromParent(); this.disposeModel(this.model); }
    this.model=null; this.mixer=null; this.fallback.visible = true;
  }
}
