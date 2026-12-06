// Shared skeleton of every island monster: AnimalRig-compatible API for the combat code (actions, hit flash, death),
// a channel solver that turns "which attack, how far along" into a handful of body-language scalars, and the
// default body transform. Each monster only builds its anatomy and maps the channels onto its own parts.
import * as THREE from 'three';
import { ImportedMonster } from './ImportedMonster';
import type { CreatureAction } from '../creature/QuadrupedAnimator';
import { MonsterMaterials, bell, clamp, clamp01, lerp, sstep } from './MonsterKit';

/** the subset of AnimalRig the combat / world code relies on (AnimalRig itself satisfies it too) */
export interface BeastLike {
  readonly root: THREE.Group;
  readonly isDead: boolean;
  readonly actionProgress: number;
  playAction(kind: CreatureAction, duration: number): void;
  cancelAction(): void;
  die(): void;
  revive(): void;
  triggerHitFlash(): void;
  attackAction(heavy: boolean): CreatureAction;
  updateAnimation(dt: number, moveSpeedRatio: number, isCombatIdle?: boolean): void;
  /** monsters: attack clips run slower and heavier */
  readonly timeScale?: number;
  /** monsters: extra metres between the duellists */
  readonly isMonster?: boolean;
  readonly audioKind?: string;
}

/** Body-language channels, all 0..1 unless noted. Solved once per frame from the current action. */
export interface Ch {
  t: number;
  /** speed ratio of the locomotion (0 idle .. ~1.1 chase) and the gait phase (radians, advances with distance) */
  walk: number;
  phase: number;
  breath: number;
  /** action progress 0..1 and kind (null = none) */
  u: number;
  kind: CreatureAction | null;
  /** pitch forward (rad, + = nose down) and rise (0..1, front goes up), crouch (body sinks) */
  lean: number;
  rise: number;
  drop: number;
  /** body travel forward as a fraction of its length, sideways dodge -1..1 */
  fwd: number;
  dodge: number;
  /** jaw open, head thrust forward, downward crash of arms / head, lateral sweep -1..1 */
  jaw: number;
  head: number;
  slam: number;
  sweep: number;
  /** wind-up 0..1 (everything coils), strike 0..1 (the blow), roar 0..1, recoil from a hit 0..1 */
  wind: number;
  strike: number;
  roar: number;
  recoil: number;
  /** wing / fin energy and open fraction */
  flap: number;
  spread: number;
  /** death 0..1 (collapse) */
  die: number;
  /** 1 right as a foot lands, then fades (the body sinks into the step) and the weight shift -1..1 over the planted foot */
  land: number;
  shift: number;
  /** glow pulse for fires / cracks / eyes 0..1 */
  glow: number;
}

const blankCh = (): Ch => ({
  t: 0,
  walk: 0,
  phase: 0,
  breath: 0,
  u: 0,
  kind: null,
  lean: 0,
  rise: 0,
  drop: 0,
  fwd: 0,
  dodge: 0,
  jaw: 0,
  head: 0,
  slam: 0,
  sweep: 0,
  wind: 0,
  strike: 0,
  roar: 0,
  recoil: 0,
  flap: 0,
  spread: 0,
  die: 0,
  land: 0,
  shift: 0,
  glow: 0.5,
});

export abstract class MonsterBase implements BeastLike {
  readonly root = new THREE.Group();
  /** the scaled body: every part is built in natural metres inside it */
  readonly body = new THREE.Group();
  readonly headGroup = new THREE.Group();
  readonly isMonster = true;
  readonly mats = new MonsterMaterials();
  abstract readonly species: string;
  /** natural (unscaled) dimensions in metres: how tall the monster stands, how far its feet reach out */
  protected abstract readonly H: number;
  protected abstract readonly R: number;
  /** how much slower / heavier its attack clips play than a beast's */
  readonly timeScale: number = 1.3;
  /** world callback when a foot lands (dust + camera shake): position, strength 0..1 */
  onStep?: (pos: THREE.Vector3, k: number) => void;

  protected readonly ch: Ch = blankCh();
  protected importedVisual: ImportedMonster | null = null;
  /** Cancel pending visual loads and release their instance-owned GPU resources. */
  disposeImported(): void { this.importedVisual?.dispose(); this.importedVisual = null; }
  private action: CreatureAction | null = null;
  private actionT = 0;
  private actionDur = 1;
  private dead = false;
  private deadT = 0;
  private flashT = 0;
  private t = Math.random() * 20;
  private phase = 0;
  private walkSm = 0;
  /** how fast it really moves over the ground (m/s), reported by the AI each frame: the strides are paced by it so the feet do not skate. < 0: not reported */
  public groundSpeed = -1;
  private lastStep = 0;
  private landT = 0;
  private dodgeSign = 1;
  private hurtSeed = 0;
  private readonly tmpV = new THREE.Vector3();

  constructor(protected readonly S: number) {
    this.root.add(this.body);
    this.body.scale.setScalar(S);
  }

  // -------------------------------------------------------------------------------------------------------------------
  /** dimensions in the world (after scaling) */
  get height(): number {
    return this.H * this.S;
  }
  get radius(): number {
    return this.R * this.S;
  }

  get isDead(): boolean {
    return this.dead;
  }

  get actionProgress(): number {
    return this.action ? clamp01(this.actionT / this.actionDur) : -1;
  }

  playAction(kind: CreatureAction, duration: number): void {
    if (this.dead) return;
    this.action = kind;
    this.actionT = 0;
    this.actionDur = Math.max(0.2, duration);
    this.dodgeSign = Math.random() < 0.5 ? -1 : 1;
    if (kind === 'hurt') this.hurtSeed = Math.random() * 10;
  }

  cancelAction(): void {
    this.action = null;
  }

  die(): void {
    if (this.dead) return;
    this.dead = true;
    this.deadT = 0;
    this.action = null;
  }

  revive(): void {
    this.dead = false;
    this.deadT = 0;
    this.action = null;
    this.ch.die = 0;
    this.mats.fade(1);
    this.body.position.set(0, 0, 0);
    this.body.rotation.set(0, 0, 0);
    this.reset();
  }

  triggerHitFlash(): void {
    this.flashT = 0.26;
  }

  /** which clip suits this monster's natural weapons */
  abstract attackAction(heavy: boolean): CreatureAction;

  /** build-time hooks */
  protected reset(): void {
    /* optional */
  }
  /** map the solved channels onto the parts */
  protected abstract pose(c: Ch, dt: number): void;

  // -------------------------------------------------------------------------------------------------------------------
  updateAnimation(dt: number, moveSpeedRatio: number, isCombatIdle = false): void {
    dt = Math.min(dt, 0.1);
    this.t += dt;
    if (this.flashT > 0) {
      this.flashT -= dt;
      this.mats.flash(clamp01(this.flashT / 0.26));
    } else if (this.flashT !== -1) {
      this.mats.flash(0);
      this.flashT = -1;
    }
    this.solve(dt, moveSpeedRatio, isCombatIdle);
    this.pose(this.ch, dt);
    this.importedVisual?.update(dt, this.ch, this.flashT > 0);
  }

  private solve(dt: number, speed: number, combat: boolean): void {
    const c = this.ch;
    // ---- action clock ----
    if (this.action) {
      this.actionT += dt;
      if (this.actionT >= this.actionDur) {
        this.action = null;
      }
    }
    const u = this.action ? clamp01(this.actionT / this.actionDur) : 0;
    c.t = this.t;
    c.u = u;
    c.kind = this.action;
    // ---- locomotion ----
    this.walkSm += (clamp(speed, 0, 1.4) - this.walkSm) * Math.min(1, dt * 5);
    c.walk = this.walkSm;
    // one half cycle (a step) covers a stride that suits its size; with no measured speed the old fixed pace is used
    const pace = this.groundSpeed >= 0 ? clamp((Math.PI * this.groundSpeed) / clamp(0.4 * this.height, 1.2, 2.6), 0, 6.2) : 1.2 + 3.1 * this.walkSm;
    this.phase += dt * (this.walkSm > 0.02 ? Math.max(pace, 1.2) : 1.2 * 0.2);
    c.phase = this.phase;
    c.breath = Math.sin(this.t * (combat ? 1.9 : 1.3));
    // footfalls: a foot lands when the legs are furthest apart (phase = pi/2 + k pi), the body sinks into the step
    this.landT *= Math.exp(-dt * 8);
    if (this.walkSm > 0.25 && !this.dead) {
      const half = Math.floor((this.phase + Math.PI / 2) / Math.PI);
      if (half !== this.lastStep) {
        this.lastStep = half;
        this.landT = clamp01(this.walkSm * 0.95);
        this.onStep?.(this.root.getWorldPosition(this.tmpV), clamp01(this.walkSm * 0.9));
      }
    }
    c.land = this.dead ? 0 : this.landT;
    c.shift = Math.sin(this.phase) * Math.min(1, this.walkSm * 1.2) * (this.dead ? 0 : 1);
    // ---- zero the action channels ----
    c.lean = c.rise = c.drop = c.fwd = c.dodge = c.jaw = c.head = c.slam = c.sweep = 0;
    c.wind = c.strike = c.roar = c.recoil = c.flap = c.spread = 0;
    c.glow = 0.55 + 0.25 * Math.sin(this.t * 2.1);
    // ---- action shapes ----
    switch (this.action) {
      case 'pounce': {
        c.wind = sstep(0, 0.34, u) * (1 - sstep(0.4, 0.5, u));
        c.strike = sstep(0.42, 0.6, u) * (1 - sstep(0.66, 0.97, u));
        c.fwd = 0.35 * c.strike;
        c.lean = 0.3 * c.strike - 0.12 * c.wind;
        c.drop = 0.35 * c.wind;
        c.head = c.strike;
        c.jaw = c.strike * 0.95 * (1 - sstep(0.75, 0.97, u));
        c.slam = 0.35 * c.strike;
        break;
      }
      case 'swipe': {
        c.wind = sstep(0, 0.26, u) * (1 - sstep(0.26, 0.34, u));
        c.strike = sstep(0.28, 0.46, u) * (1 - sstep(0.52, 0.94, u));
        c.sweep = lerp(-1, 1, sstep(0.18, 0.46, u)) * (1 - sstep(0.62, 0.98, u));
        c.lean = 0.14 * c.strike;
        c.fwd = 0.18 * c.strike;
        c.drop = 0.12 * c.wind;
        c.head = 0.4 * c.strike;
        break;
      }
      case 'slam': {
        c.wind = sstep(0, 0.4, u) * (1 - sstep(0.42, 0.5, u));
        c.strike = sstep(0.42, 0.52, u) * (1 - sstep(0.56, 0.96, u));
        c.rise = 0.55 * c.wind;
        c.slam = c.strike;
        c.lean = 0.28 * c.strike;
        c.fwd = 0.22 * c.strike;
        c.jaw = 0.5 * c.wind;
        c.head = 0.5 * c.strike;
        break;
      }
      case 'gore': {
        c.wind = sstep(0, 0.3, u) * (1 - sstep(0.34, 0.44, u));
        c.strike = sstep(0.34, 0.5, u) * (1 - sstep(0.58, 0.98, u));
        c.lean = 0.42 * c.strike - 0.1 * c.wind;
        c.drop = 0.3 * c.wind + 0.12 * c.strike;
        c.fwd = 0.34 * c.strike;
        c.head = c.strike;
        c.slam = 0.4 * c.strike;
        break;
      }
      case 'dive': {
        c.wind = sstep(0, 0.3, u) * (1 - sstep(0.34, 0.44, u));
        c.strike = sstep(0.38, 0.6, u) * (1 - sstep(0.68, 0.98, u));
        c.rise = 0.5 * c.wind;
        c.flap = c.wind + 0.5 * (1 - c.strike);
        c.spread = clamp01(c.wind * 1.2 + c.strike);
        c.lean = 0.55 * c.strike;
        c.fwd = 0.6 * c.strike;
        c.head = c.strike;
        c.jaw = 0.8 * c.strike;
        c.slam = 0.6 * c.strike;
        break;
      }
      case 'roar':
      case 'taunt': {
        const k = this.action === 'roar' ? 1 : 0.6;
        c.roar = bell(0.04, 0.96, u) * sstep(0, 0.18, u) * k;
        c.rise = 0.4 * c.roar;
        c.jaw = c.roar;
        c.spread = 0.8 * c.roar;
        c.flap = 0.5 * c.roar;
        break;
      }
      case 'hurt': {
        c.recoil = Math.exp(-Math.pow((u - 0.18) / 0.22, 2));
        c.jaw = 0.5 * c.recoil;
        c.spread = 0.5 * c.recoil;
        break;
      }
      case 'dodge': {
        const s = Math.sin(Math.PI * u);
        c.dodge = s * this.dodgeSign;
        c.drop = 0.3 * s;
        c.lean = 0.1 * s;
        break;
      }
      default:
        break;
    }
    // ---- death ----
    if (this.dead) {
      this.deadT += dt;
      c.die = sstep(0, 2.1, this.deadT);
      this.mats.fade(1 - c.die);
      c.recoil = Math.exp(-this.deadT * 4) * 0.8;
    } else c.die = 0;
  }

  /**
   * Default body transform: pitch about a pivot (the rear feet for rearing), crouch, travel, dodge and hit shake.
   * pivotY / pivotZ are natural metres in body space.
   */
  protected applyBody(c: Ch, pivotY: number, pivotZ: number, extra: { rollDie?: number; sink?: number; diePitch?: number; sway?: number } = {}): void {
    const S = this.S;
    const th = c.lean - c.rise * 0.8 + c.recoil * 0.2 + c.die * (extra.diePitch ?? -0.12) + c.land * 0.016;
    // the weight rolls over the planted foot and the body sinks into every step
    const roll = c.dodge * 0.3 + c.die * (extra.rollDie ?? 0.0) + c.shift * (extra.sway ?? 0.028);
    const cs = Math.cos(th);
    const sn = Math.sin(th);
    const shake = c.recoil > 0.02 ? Math.sin(this.t * 90 + this.hurtSeed) * 0.05 * c.recoil * S : 0;
    this.body.rotation.set(th, 0, roll);
    this.body.position.set(
      c.dodge * S * 0.5 + shake,
      pivotY * S - (pivotY * cs - pivotZ * sn) * S - c.drop * S * 0.5 * (this.H * 0.12) - c.die * (extra.sink ?? 0.28 * this.H) * S - c.land * 0.03 * this.H * S,
      pivotZ * S - (pivotY * sn + pivotZ * cs) * S + c.fwd * S * this.R * 0.9 - c.recoil * S * this.R * 0.18
    );
  }
}
