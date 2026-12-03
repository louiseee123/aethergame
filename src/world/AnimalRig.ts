import * as THREE from 'three';
import type { CompanionDefinition } from '../core/types';
import { BirdAnimator, BirdRig } from './creature/BirdRig';
import { QuadrupedAnimator } from './creature/QuadrupedAnimator';
import type { CreatureAction } from './creature/QuadrupedAnimator';
import { QuadrupedModel } from './creature/QuadrupedModel';
import type { QuadSpecies } from './creature/QuadrupedModel';
import { DragonRig } from './creature/DragonRig';
import { AnglerRig, SerpentRig } from './creature/SerpentAngler';
import { KoiRig, MantaRig } from './creature/KoiManta';
import type { SoftRig } from './creature/SoftRig';

/** the species that are boneless / dragon rigs (the legendary beasts that can only be earned) */
const SOFT_SPECIES: Record<string, new (def: CompanionDefinition, root: THREE.Object3D) => SoftRig> = {
  dragon: DragonRig,
  koi: KoiRig,
  manta: MantaRig,
  serpent: SerpentRig,
  angler: AnglerRig,
};

/** the animator contract every backend (quadruped, bird, soft rig) provides */
interface Backend {
  readonly isDead: boolean;
  readonly actionProgress: number;
  playAction(kind: CreatureAction, duration: number): void;
  cancelAction(): void;
  die(): void;
  revive(): void;
  update(dt: number, ratio: number, combat: boolean): void;
}

export type { CreatureAction };

/**
 * Sculpted creature rig facade (companions, mounts and wild beasts).
 *  - four-legged species -> QuadrupedModel + QuadrupedAnimator (connected limbs, ground-locked IK gait)
 *  - the hawk            -> BirdRig + BirdAnimator (jointed wings with attached feathers)
 *  - dragon / koi / manta / tide serpent / angler -> the legendary soft rigs (re-skinned spines, bone-and-membrane wings)
 * Combat code drives it through playAction() (pounce / swipe / slam / gore / dive / roar / hurt / dodge), die() and
 * revive(); world code only calls updateAnimation().
 */
export class AnimalRig {
  public readonly root: THREE.Group = new THREE.Group();
  public readonly bodyPivot: THREE.Group;
  public readonly headGroup: THREE.Group;
  public readonly jawGroup: THREE.Group;
  public readonly isFlying: boolean;
  public readonly species: string;
  /** y (world units, scale applied) of the back where a rider sits; 0 for flyers */
  public readonly saddleHeight: number;
  /** how high (world units, scale applied) the body hovers over the ground when it flies on its own (0 for walkers) */
  public readonly hoverHeight: number;

  private readonly quad: QuadrupedModel | null = null;
  private readonly bird: BirdRig | null = null;
  private readonly anim: Backend;
  private readonly flashMats: THREE.MeshStandardMaterial[];
  private hitFlashTimer = 0;

  constructor(def: CompanionDefinition) {
    this.root.scale.setScalar(def.visual.scale);
    this.species = def.species;
    this.isFlying = Boolean(def.visual.flies) || def.species === 'hawk' || def.species in SOFT_SPECIES;
    const Soft = SOFT_SPECIES[def.species];
    if (Soft) {
      const soft = new Soft(def, this.root);
      this.anim = soft;
      this.bodyPivot = soft.group;
      this.headGroup = soft.head;
      this.jawGroup = soft.jaw;
      this.flashMats = soft.flashMats;
      this.saddleHeight = 0;
      this.hoverHeight = soft.hoverY * def.visual.scale;
    } else if (this.isFlying) {
      this.bird = new BirdRig(def);
      this.anim = new BirdAnimator(this.bird, this.root);
      this.bodyPivot = this.bird.group;
      this.headGroup = this.bird.head;
      this.jawGroup = this.bird.jaw;
      this.flashMats = this.bird.flashMats;
      this.saddleHeight = 0;
      this.hoverHeight = 0;
    } else {
      const sp: QuadSpecies = def.species === 'lynx' || def.species === 'bear' || def.species === 'stag' ? def.species : 'wolf';
      this.quad = new QuadrupedModel(def, sp);
      this.anim = new QuadrupedAnimator(this.quad, this.root);
      this.bodyPivot = this.quad.group;
      this.headGroup = this.quad.head;
      this.jawGroup = this.quad.jaw;
      this.flashMats = this.quad.flashMats;
      this.saddleHeight = this.quad.seatY * def.visual.scale;
      this.hoverHeight = 0;
    }
    this.root.add(this.bodyPivot);
  }

  public triggerHitFlash(): void {
    this.hitFlashTimer = 0.26;
  }

  public get isDead(): boolean {
    return this.anim.isDead;
  }

  /** 0..1 progress of the current action, or -1 when idle (choreography keys root motion off this) */
  public get actionProgress(): number {
    return this.anim.actionProgress;
  }

  public playAction(kind: CreatureAction, duration: number): void {
    this.anim.playAction(kind, duration);
  }

  public cancelAction(): void {
    this.anim.cancelAction();
  }

  public die(): void {
    this.anim.die();
  }

  /** takes the beast out of the scene for good and frees its GPU buffers (a swapped-out, dismissed or lost companion) */
  public dispose(): void {
    this.root.removeFromParent();
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose?.();
    });
  }

  public revive(): void {
    this.anim.revive();
  }

  /** Attack animation matching the species' natural weapons */
  public attackAction(heavy: boolean): CreatureAction {
    switch (this.species) {
      case 'bear':
        return heavy ? 'slam' : 'swipe';
      case 'stag':
        return 'gore';
      case 'lynx':
        return heavy ? 'pounce' : 'swipe';
      case 'hawk':
        return 'dive';
      case 'dragon':
        return heavy ? 'slam' : 'dive';
      case 'koi':
      case 'manta':
        return 'dive';
      case 'serpent':
      case 'angler':
        return heavy ? 'slam' : 'pounce';
      default:
        return 'pounce';
    }
  }

  public updateAnimation(dt: number, moveSpeedRatio: number, isCombatIdle = false): void {
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      for (const mat of this.flashMats) mat.emissive.setHex(0xaa2222);
    } else {
      for (const mat of this.flashMats) mat.emissive.setHex(0x000000);
    }
    this.anim.update(dt, moveSpeedRatio, isCombatIdle);
  }
}
