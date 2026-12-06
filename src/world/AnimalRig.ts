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
import { glowTexture } from './creature/Wisps';
import { ImportedAnimal, type AnimalKind } from './creature/ImportedAnimal';

const CUTE_MODELS: Record<string, AnimalKind> = { aether_stag: 'SpectralStag', sporeling: 'Mushroom', pricklet: 'Cactus', sunwing: 'YellowDragon', starling: 'Alien', duskbat: 'Bat', emberfox: 'Fox', raptor: 'Velociraptor', amberwasp: 'Wasp', glimmerbee: 'Armabee', cloudpuff: 'Alpaking', ripplefin: 'Squidle', cycloon: 'Hywirl', cindrake: 'Dragon', wispkin: 'Ghost', pebblit: 'Goleling', bubbletide: 'Glub' };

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
  /** optional: lie down beside an idle hero / wag and bounce when it is happy */
  setResting?(resting: boolean): void;
  setHappy?(seconds: number): void;
  /** optional: leap under a rider (height above the ground, vertical speed) */
  setAir?(height: number, vy: number): void;
}

export type { CreatureAction };

/**
 * What an evolved beast wears: motes of its own light circling it (first evolution), and for the final form a sigil ring on
 * the ground and a halo that follows its head. Lives in the rig's root space, so it turns and scales with the beast.
 */
class EvolutionAura {
  public readonly group = new THREE.Group();
  private readonly motes: { s: THREE.Sprite; r: number; h: number; w: number; ph: number; bob: number }[] = [];
  private readonly ring = new THREE.Group();
  private readonly halo: THREE.Mesh;
  private readonly v = new THREE.Vector3();
  private t = Math.random() * 10;

  constructor(color: number, stage: number, private readonly centerY: number, private readonly head: THREE.Object3D, private readonly root: THREE.Object3D) {
    const col = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35);
    const n = stage >= 2 ? 8 : 5;
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: glowTexture(), color: col, transparent: true, depthWrite: false, toneMapped: false, opacity: 0.95, blending: THREE.AdditiveBlending })
      );
      s.scale.setScalar(0.2 + (i % 3) * 0.07);
      s.renderOrder = 5;
      this.group.add(s);
      this.motes.push({ s, r: 0.75 + (i % 4) * 0.16, h: centerY - 0.45 + (i / (n - 1)) * 1.0, w: (i % 2 ? 1 : -1) * (0.7 + (i % 3) * 0.25), ph: (i / n) * Math.PI * 2, bob: 1.3 + (i % 3) * 0.5 });
    }
    if (stage >= 2) {
      const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
      const outer = new THREE.Mesh(new THREE.RingGeometry(0.98, 1.05, 56), mat);
      outer.rotation.x = -Math.PI / 2;
      this.ring.add(outer);
      // six arcs that turn the other way
      for (let i = 0; i < 6; i++) {
        const arc = new THREE.Mesh(new THREE.RingGeometry(0.74, 0.82, 10, 1, (i / 6) * Math.PI * 2, (Math.PI * 2) / 9), mat);
        arc.rotation.x = -Math.PI / 2;
        this.ring.add(arc);
      }
      this.ring.position.y = 0.05;
      this.group.add(this.ring);
    }
    this.halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.2, 0.014, 8, 30),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: stage >= 2 ? 0.95 : 0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending })
    );
    this.halo.rotation.x = Math.PI / 2;
    this.halo.visible = stage >= 2;
    this.group.add(this.halo);
  }

  public update(dt: number): void {
    this.t += dt;
    const t = this.t;
    for (const m of this.motes) {
      const a = t * m.w + m.ph;
      m.s.position.set(Math.cos(a) * m.r, m.h + Math.sin(t * m.bob + m.ph) * 0.12, Math.sin(a) * m.r);
      (m.s.material as THREE.SpriteMaterial).opacity = 0.6 + 0.35 * Math.sin(t * 3.1 + m.ph * 2);
    }
    if (this.ring.parent) {
      this.ring.rotation.y = t * 0.5;
      this.ring.children.forEach((c, i) => {
        if (i > 0) c.rotation.z = -t * 0.9;
      });
    }
    if (this.halo.visible) {
      this.head.updateWorldMatrix(true, false);
      this.v.setFromMatrixPosition(this.head.matrixWorld);
      this.root.worldToLocal(this.v);
      this.halo.position.set(this.v.x, this.v.y + 0.42 + Math.sin(t * 2.2) * 0.03, this.v.z);
      this.halo.rotation.z = t * 0.8;
    }
  }
}

/**
 * Sculpted creature rig facade (companions, mounts and wild beasts).
 *  - four-legged species -> QuadrupedModel + QuadrupedAnimator (connected limbs, ground-locked IK gait)
 *  - the hawk            -> BirdRig + BirdAnimator (jointed wings with attached feathers)
 *  - dragon / koi / manta / tide serpent / angler -> the legendary soft rigs (re-skinned spines, bone-and-membrane wings)
 * Combat code drives it through playAction() (pounce / swipe / slam / gore / dive / roar / hurt / dodge), die() and
 * revive(); world code only calls updateAnimation(). An evolved beast (def.stage > 0) also wears an EvolutionAura.
 */
export class AnimalRig {
  public readonly root: THREE.Group = new THREE.Group();
  public readonly bodyPivot: THREE.Group;
  public readonly headGroup: THREE.Group;
  public readonly jawGroup: THREE.Group;
  public readonly isFlying: boolean;
  public readonly species: string;
  public readonly audioKind: string;
  /** y (world units, scale applied) of the back where a rider sits; 0 for flyers */
  public readonly saddleHeight: number;
  /** how high (world units, scale applied) the body hovers over the ground when it flies on its own (0 for walkers) */
  public readonly hoverHeight: number;
  /** evolution stage this rig was built for */
  public readonly stage: number;

  private readonly quad: QuadrupedModel | null = null;
  private readonly bird: BirdRig | null = null;
  private readonly anim: Backend;
  private readonly flashMats: THREE.MeshStandardMaterial[];
  private readonly aura: EvolutionAura | null = null;
  private importedAnimal: ImportedAnimal | null = null;
  private hitFlashTimer = 0;
  private glow = 0;
  private readonly glowColor = new THREE.Color(0xffffff);

  constructor(def: CompanionDefinition, options: { imported?: boolean; importedKind?: AnimalKind; tint?: number } = {}) {
    this.root.scale.setScalar(def.visual.scale);
    this.species = def.species;
    this.audioKind = options.importedKind ?? CUTE_MODELS[def.id] ?? def.species;
    this.stage = def.stage ?? 0;
    this.isFlying = Boolean(def.visual.flies) || def.species === 'hawk' || def.species in SOFT_SPECIES;
    let centerY: number;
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
      centerY = soft.hoverY;
    } else if (this.isFlying) {
      this.bird = new BirdRig(def);
      this.anim = new BirdAnimator(this.bird, this.root);
      this.bodyPivot = this.bird.group;
      this.headGroup = this.bird.head;
      this.jawGroup = this.bird.jaw;
      this.flashMats = this.bird.flashMats;
      this.saddleHeight = 0;
      this.hoverHeight = 0;
      centerY = this.bird.hoverY;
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
      centerY = this.quad.centerY;
    }
    if (def.id === 'fire_lion') {
      // A sculpted flame crest and growing mane move with the existing animated head.
      const red = new THREE.MeshStandardMaterial({ color: 0xc62b16, roughness: 0.72 });
      const gold = new THREE.MeshStandardMaterial({ color: 0xf6b72c, roughness: 0.66 });
      const stage = def.stage ?? 0;
      const flame = (x: number, y: number, z: number, size: number, angle: number, mat: THREE.Material) => {
        const m = new THREE.Mesh(new THREE.ConeGeometry(size * 0.38, size, 7), mat);
        m.position.set(x, y, z); m.rotation.z = angle; m.castShadow = true;
        this.headGroup.add(m);
      };
      flame(0, 0.19, 0.03, 0.31 + stage * 0.06, 0.12, red);
      flame(0, 0.22, 0.045, 0.21 + stage * 0.05, -0.18, gold);
      if (stage > 0) for (let side of [-1, 1]) {
        flame(side * 0.15, 0.07, -0.05, 0.29 + stage * 0.08, -side * 0.9, red);
        if (stage > 1) {
          flame(side * 0.21, -0.07, -0.07, 0.38, -side * 1.35, red);
          flame(side * 0.18, -0.13, 0.0, 0.28, -side * 1.0, gold);
        }
      }
    }
    this.root.add(this.bodyPivot);
    // Evolution-specific meshes stay intact; only replace base wolves and stags.
    const importedKind = options.importedKind ?? (def.id === 'aether_stag' && this.stage > 0 ? undefined : CUTE_MODELS[def.id]) ?? (this.stage === 0 && (def.species === 'wolf' || def.species === 'stag') ? def.species : undefined);
    if (options.imported !== false && importedKind)
      this.importedAnimal = new ImportedAnimal(this.root, this.bodyPivot, def, importedKind, undefined, options.tint);
    if (this.stage > 0) {
      this.aura = new EvolutionAura(def.visual.eyeOrGlowColor, this.stage, centerY, this.headGroup, this.root);
      this.root.add(this.aura.group);
    }
  }

  public triggerHitFlash(): void {
    this.hitFlashTimer = 0.26;
  }

  /** the whole body lights up from within (0 = off, 1 = white-hot): the evolution film charges the beast with it */
  public setGlow(amount: number, color = 0xffffff): void {
    this.glow = Math.max(0, amount);
    this.glowColor.set(color);
  }

  /** lie down (walkers) while the hero stands still */
  public setResting(resting: boolean): void {
    this.anim.setResting?.(resting);
    this.importedAnimal?.setResting(resting);
  }

  /** a burst of joy: wagging and bouncing for a moment */
  public setHappy(seconds: number): void {
    this.anim.setHappy?.(seconds);
  }

  /** a ridden beast leaps with its rider: `height` metres above the ground, `vy` its vertical speed (0 = on the ground) */
  public setAir(height: number, vy: number): void {
    this.anim.setAir?.(height, vy);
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
    this.importedAnimal?.playAction(kind, duration);
  }

  public cancelAction(): void {
    this.anim.cancelAction();
    this.importedAnimal?.cancelAction();
  }

  public die(): void {
    this.anim.die();
    this.importedAnimal?.die();
  }

  /** takes the beast out of the scene for good and frees its GPU buffers (a swapped-out, dismissed or lost companion) */
  public dispose(): void {
    this.importedAnimal?.dispose(); this.importedAnimal = null;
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
    this.importedAnimal?.revive();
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
    } else if (this.glow > 0.001) {
      // a rim of its own light, not a flat fill: the form has to stay readable while it burns
      for (const mat of this.flashMats) mat.emissive.copy(this.glowColor).multiplyScalar(this.glow * 0.36);
    } else {
      for (const mat of this.flashMats) mat.emissive.setHex(0x000000);
    }
    this.anim.update(dt, moveSpeedRatio, isCombatIdle);
    this.importedAnimal?.update(dt, moveSpeedRatio, this.hitFlashTimer > 0, this.glow, this.glowColor);
    this.aura?.update(dt);
  }
}
