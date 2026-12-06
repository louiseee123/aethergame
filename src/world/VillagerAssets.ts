import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { NpcLook, RoleMeta } from '../data/npcs';

export type VillagerKind = 'npc1' | 'npc2' | 'marshall';
export type Template = { scene: THREE.Group; animations: THREE.AnimationClip[] };
const cache = new Map<VillagerKind, Promise<Template>>();
const ready = new Map<VillagerKind, Template>();
export function readyVillager(kind: VillagerKind): Template | undefined { return ready.get(kind); }
export function villagerKind(look: NpcLook, meta: RoleMeta, region = 0): VillagerKind {
  if (meta.kind === 'elder' && !look.female && region % 3 === 0) return 'marshall';
  return look.female ? 'npc2' : 'npc1';
}
export function loadVillager(kind: VillagerKind): Promise<Template> {
  let promise = cache.get(kind);
  if (!promise) {
    promise = new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}assets/gameassets/${kind}.glb`)
      .then(({scene,animations}) => { const template = {scene,animations}; ready.set(kind,template); return template; });
    cache.set(kind,promise);
    promise.catch(() => { if (cache.get(kind) === promise) cache.delete(kind); });
  }
  return promise;
}

// Bind-pose height in rig-local units. NPC rigs normally apply another 1.06x;
// this places villagers alongside the default-height playable classes in-world.
export const VILLAGER_RIG_HEIGHT = 1.92;

/** Every instance owns its geometry/materials; the loaded templates and textures remain shared. */
export class VillagerVisual {
  readonly model: THREE.Group;
  readonly mixer: THREE.AnimationMixer;
  private readonly clips: Map<string, THREE.AnimationClip>;
  private active: THREE.AnimationAction | null = null;
  private activeName = '';
  private readonly clipPose = new Map<THREE.Object3D, THREE.Quaternion>();
  private gestureTime = 0;
  private readonly gesturePhase: number;
  constructor(template: Template, look: NpcLook, prop: THREE.Object3D | null, shadows: boolean) {
    this.gesturePhase = (look.coat % 97) * .07;
    this.model = clone(template.scene) as THREE.Group;
    this.model.name = 'imported-villager';
    this.model.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      node.geometry = node.geometry.clone();
      const tint = (original: THREE.Material): THREE.Material => {
        const mat = original.clone() as THREE.MeshStandardMaterial;
        // Retain the authored texture and use mild per-person dyes for variety.
        if (mat.color && /Peasant|Ranger/i.test(mat.name)) mat.color.lerp(new THREE.Color(look.coat), .52);
        if (mat.color && /Regular_Male|Superhero/i.test(mat.name) && look.skin !== undefined) mat.color.lerp(new THREE.Color(look.skin), .4);
        if (mat.color && /Hair/i.test(mat.name) && look.hair !== undefined) mat.color.lerp(new THREE.Color(look.hair), .55);
        return mat;
      };
      node.material = Array.isArray(node.material) ? node.material.map(tint) : tint(node.material);
      node.castShadow = shadows; node.receiveShadow = true; node.frustumCulled = false;
    });
    const box = new THREE.Box3().setFromObject(this.model);
    const scale = VILLAGER_RIG_HEIGHT / Math.max(.01, box.max.y-box.min.y);
    this.model.scale.setScalar(scale); this.model.position.y = -box.min.y * scale;
    this.clips = new Map(template.animations.map(clip => [clip.name,clip]));
    this.mixer = new THREE.AnimationMixer(this.model);
    if (prop) {
      const hand = this.model.getObjectByName('hand_r') ?? this.model.getObjectByName('RightHand');
      if (hand) { hand.add(prop); prop.position.set(0,0,0); prop.rotation.set(0,0,0); }
    }
    this.update(0,0,'none');
  }
  update(dt: number, speed: number, action: string): void {
    const poly = this.clips.has('Idle') && !this.clips.has('Idle_Loop');
    const name = poly ? (speed > .9 ? 'Run' : speed > .1 ? 'Walk' : 'Idle') : speed > .4 ? (speed > .9 ? 'Jog_Fwd_Loop' : 'Walk_Loop') :
      action === 'talk' ? 'Idle_Talking_Loop' : action === 'wave' ? 'Interact' :
      action === 'mine' ? 'TreeChopping_Loop' : action === 'forage' ? 'Farm_Harvest' :
      action === 'hit' ? 'Hit_Chest' : 'Idle_Loop';
    // Restore the clip's last untouched pose before blending a new action.
    for (const [bone, rotation] of this.clipPose) bone.quaternion.copy(rotation);
    if (name !== this.activeName) {
      const clip = this.clips.get(name) ?? this.clips.get('Idle_Loop');
      if (clip) {
        const next = this.mixer.clipAction(clip); next.reset().play();
        if (this.active && this.active !== next) { this.active.fadeOut(.16); next.fadeIn(.16); }
        this.active = next; this.activeName = name;
      }
    }
    const delta = Math.max(0,Math.min(dt,.1));
    this.gestureTime += delta;
    this.mixer.update(delta);
    if (poly) {
      for (const key of ['Spine','Spine2','Head','LeftArm','RightArm','LeftForeArm','RightForeArm']) {
        const bone = this.model.getObjectByName(key);
        if (!bone) continue;
        let rotation = this.clipPose.get(bone);
        if (!rotation) { rotation = new THREE.Quaternion(); this.clipPose.set(bone,rotation); }
        rotation.copy(bone.quaternion);
      }
      // The source GLBs have Idle/Walk/Run only. Modest gestures are layered on
      // their own skeleton, preserving the authored stride and avoiding drift.
      const wave = .5 + .5 * Math.sin(this.gestureTime * 5 + this.gesturePhase);
      const bone = (key: string, x = 0, y = 0, z = 0): void => {
        const joint = this.model.getObjectByName(key); if (!joint) return;
        joint.rotateX(x); joint.rotateY(y); joint.rotateZ(z);
      };
      if (action === 'startle' || action === 'hit') {
        bone('Spine2', -.12, 0, .05); bone('RightArm', -.3, 0, -.4); bone('LeftArm', -.3, 0, .4);
        bone('RightForeArm', -.35); bone('LeftForeArm', -.35);
      } else if (action === 'flee') {
        bone('Spine', .12); bone('Head', -.12, .1 * Math.sin(this.gestureTime * 2 + this.gesturePhase));
      } else if (action === 'wave' || action === 'talk' || action === 'mine' || action === 'forage') {
        bone('RightArm', action === 'wave' ? -.35 : -.2, 0, action === 'wave' ? -.35 - .22 * wave : -.18);
        bone('RightForeArm', action === 'wave' ? -.3 - .15 * wave : -.16);
      }
    }
  }
  dispose(): void {
    this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.model);
    // The world teardown owns the instance and borrowed prop meshes.
  }
}
