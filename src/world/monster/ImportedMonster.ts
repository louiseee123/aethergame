import * as THREE from 'three';
import { improveModelTextures } from '../chunky/ModelQuality';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Ch } from './MonsterBase';

type Kind = 'treegolem' | 'golem' | 'demon' | 'Cyclops' | 'Yeti' | 'Trex' | 'Spider' | 'Cactoro' | 'MushroomKing' | 'Dragon_Evolved';
type Template = { scene: THREE.Group; animations: THREE.AnimationClip[] };
const cache = new Map<Kind, Promise<Template>>();
function load(kind: Kind): Promise<Template> {
  let p = cache.get(kind);
  if (!p) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    p = loader.loadAsync(kind === 'treegolem' ? `${import.meta.env.BASE_URL}assets/gameassets/worldboss1.glb` : ['Cactoro', 'MushroomKing', 'Dragon_Evolved'].includes(kind) ? `${import.meta.env.BASE_URL}assets/ultimate-monsters/${kind}.gltf` : kind === 'Trex' || kind === 'Spider' ? `${import.meta.env.BASE_URL}assets/frontier-creatures/${kind}.glb` : `${import.meta.env.BASE_URL}assets/fantasy-creatures/${kind}.${kind === 'Cyclops' || kind === 'Yeti' ? 'gltf' : 'glb'}`);
    cache.set(kind, p);
    p.catch(() => { if (cache.get(kind) === p) cache.delete(kind); });
  }
  return p;
}

/** Visual layer only: procedural body keeps its action solver and gameplay anchors. */
export class ImportedMonster {
  private model: THREE.Group | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private readonly clips = new Map<string, THREE.AnimationClip>();
  private readonly mats: THREE.MeshStandardMaterial[] = [];
  private readonly hidden: THREE.Object3D[] = [];
  private current: THREE.AnimationAction | null = null;
  private treeArm: THREE.Object3D | null = null;
  private treeArmRest = new THREE.Quaternion();
  private name = '';
  private disposed = false;
  constructor(private readonly root: THREE.Group, private readonly fallback: THREE.Group, kind: Kind, height: number,
    loader: (kind: Kind) => Promise<Template> = load) {
    if (loader === load && (typeof window === 'undefined' || typeof window.fetch !== 'function')) return;
    void loader(kind).then(template => {
      if (this.disposed) return;
      const model = clone(template.scene) as THREE.Group;
      model.name = `imported-boss-${kind}`;
      improveModelTextures(model);
      model.traverse(node => {
        const mesh = node as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry = mesh.geometry.clone();
        const copy = (mat: THREE.Material) => { const m = mat.clone() as THREE.MeshStandardMaterial; this.mats.push(m); return m; };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(copy) : copy(mesh.material);
        mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
      });
      model.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(model), h = bounds.max.y - bounds.min.y;
      if (!Number.isFinite(h) || h < .01) { this.free(model); return; }
      const scale = height / h;
      model.scale.setScalar(scale); model.position.y = -bounds.min.y * scale;
      this.fallback.traverse(n => { if ((n as THREE.Mesh).isMesh && n.visible) { n.visible = false; this.hidden.push(n); } });
      this.root.add(model); this.model = model;
      if (kind === 'treegolem') { this.treeArm = model.getObjectByName('RightArm') ?? null; if (this.treeArm) this.treeArmRest.copy(this.treeArm.quaternion); }
      this.mixer = new THREE.AnimationMixer(model);
      template.animations.forEach(c => this.clips.set(c.name.split('|').pop()!.replace(/^(TRex|Spider)_/, ''), c));
    }).catch(error => console.warn(`Could not load ${kind} boss; keeping its original rig.`, error));
  }
  update(dt: number, c: Ch, flash: boolean): void {
    if (!this.mixer) return;
    const frontier = this.clips.has('Attack');
    const flying = this.clips.has('Flying_Idle');
    const cute = this.clips.has('HitRecieve');
    const tree = !!this.treeArm;
    const target = tree ? (c.walk > .55 ? 'Run' : c.walk > .08 ? 'Walk' : 'Idle') : frontier ? (c.die > 0 ? 'Death' : c.kind && c.kind !== 'hurt' ? 'Attack' : c.walk > .08 ? 'Walk' : 'Idle') : cute ? (c.die > 0 ? 'Death' : c.kind === 'hurt' ? 'HitRecieve' : c.kind ? 'Bite_Front' : c.walk > .08 ? 'Walk' : 'Idle') : c.die > 0 ? 'Death' : c.kind === 'hurt' ? 'HitReact' : c.kind === 'gore' ? (flying ? 'Headbutt' : 'Punch') :
      c.kind && ['pounce','swipe','slam','dive'].includes(c.kind) ? 'Punch' : c.walk > .08 ? (flying ? 'Fast_Flying' : 'Walk') : (flying ? 'Flying_Idle' : 'Idle');
    if (target !== this.name) {
      const clip = this.clips.get(target);
      if (clip) {
        const next = this.mixer.clipAction(clip).reset();
        const once = !tree && (c.die > 0 || !!c.kind);
        next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); next.clampWhenFinished = once; next.play();
        if (this.current && this.current !== next) { this.current.fadeOut(.15); next.fadeIn(.15); }
        this.current = next; this.name = target;
      }
    }
    for (const m of this.mats) {
      if (m.emissive) m.emissive.setHex(flash ? 0x992222 : 0x000000);
      m.transparent = c.die > 0; m.opacity = 1 - c.die;
    }
    if (this.treeArm) this.treeArm.quaternion.copy(this.treeArmRest);
    this.mixer.update(Math.max(0, Math.min(dt, .1)));
    if (this.treeArm && this.model) {
      this.treeArm.rotateX(-1.1 * c.strike - .55 * c.wind);
      this.model.rotation.z = -.55 * c.die;
    }
  }
  private free(model: THREE.Object3D): void {
    model.traverse(n => { const mesh = n as THREE.Mesh; if (!mesh.isMesh) return; mesh.geometry.dispose();
      if (Array.isArray(mesh.material)) mesh.material.forEach(m => m.dispose()); else mesh.material.dispose(); });
  }
  dispose(): void {
    this.disposed = true;
    if (this.model) { this.mixer?.stopAllAction(); this.mixer?.uncacheRoot(this.model); this.model.removeFromParent(); this.free(this.model); }
    this.model = null; this.mixer = null; this.treeArm = null; this.hidden.forEach(n => n.visible = true); this.hidden.length = 0;
  }
}
