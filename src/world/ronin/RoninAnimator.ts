// Procedural animation for the Ronin hero.
//  - cool bladed idle stance + combat-ready stance
//  - fully articulated walk / run / sprint with foot IK, pelvis weight-shift, spine counter-torsion, heel-toe rolls
//  - the katana is a rotational spring-damper (real inertia, gravity sag, footfall impacts, wrist limits) so it
//    swings, lags and dips with weight instead of being glued to a stiff arm
//  - hair / scarf / rope / sash are spring chains driven by body acceleration, turning and wind
import * as THREE from 'three';
import type { CharacterRig } from '../CharacterRig';
import type { WeaponDefinition } from '../../core/types';
import { RN } from './RoninModel';
import type { HumanoidSkin, Persona } from './Humanoid';
import { QuatSpring, TAU, basisQuat, clamp, damp, lerp, smin, solveTwoBone, sstep, wrapAngle } from './RoninKit';
import { BladeGuard, type BladeExtent } from './BladeCollision';
import { clearArm } from './ArmClearance';
import { newUltExtras, ultPose } from './UltPoses';
import type { UltPoseTarget } from './UltPoses';
import type { UltId } from './ultBeats';

export type RoninAction =
  | 'none'
  | 'recoil'
  | 'slash'
  | 'slash_h'
  | 'slash_up'
  | 'heavy_slash'
  | 'thrust'
  | 'jump_slash'
  | 'spin_slash'
  | 'snipe'
  | 'rapid'
  | 'fan_fire'
  | 'jump_shot'
  | 'guard'
  | 'cast'
  | 'fish'
  | 'spear_jab' | 'spear_flurry' | 'spear_heavy'
  | 'boxer_jab' | 'boxer_cross' | 'boxer_hook' | 'boxer_body' | 'boxer_combo' | 'boxer_flurry' | 'boxer_guard' | 'boxer_step'
  | 'light_palm'
  | 'light_palm_left'
  | 'light_volley'
  | 'light_nova'
  | 'dodge'
  | 'overdrive'
  | 'interact'
  | 'arrival_inspect'
  | 'bond'
  | 'mine'
  | 'forage'
  | 'talk'
  | 'wave'
  | 'hit'
  | 'stagger'
  | 'death'
  | 'victory'
  | 'taunt'
  | 'windup'
  | 'aim'
  | 'ult_iaido'
  | 'ult_quickdraw'
  | 'ult_snipe'
  | 'ult_barrage'
  | 'ult_blast'
  | 'ult_slam'
  | 'ult_reap'
  | 'ult_whirl'
  | 'ult_flurry'
  | 'search'
  | 'ult_boxer_roll'
  | 'ult_horizon'
  | 'ult_daggers'
  | 'ult_judge'
  | 'ult_radiance';

export interface RoninInput {
  dt: number;
  speed: number;
  crouchBlend: number;
  combat: boolean;
  category: 'firearm' | 'melee';
  mounted: boolean;
  flinchPitch: number;
  hitFlash: boolean;
  action: RoninAction;
  actionU: number; // 0..1 progress, -1 when idle
  actionSide?: number;
  capeMesh: THREE.Object3D | null;
}

interface FootTarget {
  x: number;
  z: number;
  yaw: number;
  lift: number;
  pitch: number;
}

class Pose {
  pelvisX = 0;
  pelvisY = 0;
  pelvisZ = 0;
  pelvisYaw = 0;
  pelvisRoll = 0;
  pelvisPitch = 0;
  chestYaw = 0;
  chestPitch = 0;
  chestRoll = 0;
  headYaw = 0;
  headPitch = 0;
  headRoll = 0;
  air = 0;
  footL: FootTarget = { x: 0, z: 0, yaw: 0, lift: 0, pitch: 0 };
  footR: FootTarget = { x: 0, z: 0, yaw: 0, lift: 0, pitch: 0 };
  handR = new THREE.Vector3();
  handL = new THREE.Vector3();
  poleR = new THREE.Vector3(-0.3, -0.25, -1);
  poleL = new THREE.Vector3(0.3, -0.25, -1);
  swordF = new THREE.Vector3(0, 0, 1);
  swordUp = new THREE.Vector3(0, 1, 0);
  /** whole-body extras used by jumps, spins, flips and collapses */
  lift = 0;
  spin = 0;
  flip = 0;
  tilt = 0;
  /** 0 = blade follows the forearm (bent-wrist forward grip), 1 = blade orientation given in chest frame */
  carry = 1;
  twoHand = 0;
  /** 1 = the shaft of a polearm runs from the right grip through the left hand (both hands steer it) */
  shaft = 0;
  leftOnRope = 1;
  /** optional forward-kinematic arm overrides used by a few action poses */
  fkR: { x: number; y: number; z: number; fore: number } | null = null;
  fkL: { x: number; y: number; z: number; fore: number } | null = null;
}

function copyFoot(a: FootTarget, b: FootTarget): void {
  a.x = b.x;
  a.z = b.z;
  a.yaw = b.yaw;
  a.lift = b.lift;
  a.pitch = b.pitch;
}
function lerpFoot(o: FootTarget, a: FootTarget, b: FootTarget, w: number): void {
  o.x = lerp(a.x, b.x, w);
  o.z = lerp(a.z, b.z, w);
  o.yaw = lerp(a.yaw, b.yaw, w);
  o.lift = lerp(a.lift, b.lift, w);
  o.pitch = lerp(a.pitch, b.pitch, w);
}

function blendPose(o: Pose, a: Pose, b: Pose, w: number): void {
  const L = lerp;
  o.pelvisX = L(a.pelvisX, b.pelvisX, w);
  o.pelvisY = L(a.pelvisY, b.pelvisY, w);
  o.pelvisZ = L(a.pelvisZ, b.pelvisZ, w);
  o.pelvisYaw = L(a.pelvisYaw, b.pelvisYaw, w);
  o.pelvisRoll = L(a.pelvisRoll, b.pelvisRoll, w);
  o.pelvisPitch = L(a.pelvisPitch, b.pelvisPitch, w);
  o.chestYaw = L(a.chestYaw, b.chestYaw, w);
  o.chestPitch = L(a.chestPitch, b.chestPitch, w);
  o.chestRoll = L(a.chestRoll, b.chestRoll, w);
  o.headYaw = L(a.headYaw, b.headYaw, w);
  o.headPitch = L(a.headPitch, b.headPitch, w);
  o.headRoll = L(a.headRoll, b.headRoll, w);
  o.air = L(a.air, b.air, w);
  o.lift = L(a.lift, b.lift, w);
  o.spin = L(a.spin, b.spin, w);
  o.flip = L(a.flip, b.flip, w);
  o.tilt = L(a.tilt, b.tilt, w);
  lerpFoot(o.footL, a.footL, b.footL, w);
  lerpFoot(o.footR, a.footR, b.footR, w);
  o.handR.lerpVectors(a.handR, b.handR, w);
  o.handL.lerpVectors(a.handL, b.handL, w);
  o.poleR.lerpVectors(a.poleR, b.poleR, w);
  o.poleL.lerpVectors(a.poleL, b.poleL, w);
  o.swordF.lerpVectors(a.swordF, b.swordF, w);
  o.swordUp.lerpVectors(a.swordUp, b.swordUp, w);
  o.carry = L(a.carry, b.carry, w);
  o.twoHand = L(a.twoHand, b.twoHand, w);
  o.shaft = L(a.shaft, b.shaft, w);
  o.leftOnRope = L(a.leftOnRope, b.leftOnRope, w);
  o.fkR = b.fkR;
  o.fkL = b.fkL;
}

function copyPose(o: Pose, a: Pose): void {
  blendPose(o, a, a, 0);
  o.fkR = a.fkR;
  o.fkL = a.fkL;
}

interface GaitParams {
  cad: number; // gait cycles / s (derived from ground speed so the feet never skate)
  S: number; // half stride (m)
  D: number; // stance duty factor (<0.5 => flight phase)
  lift: number;
  bounce: number;
  lean: number;
  arm: number;
  hipYaw: number;
  twist: number;
  sway: number;
  roll: number;
  knee: number; // standing knee-bend (pelvis drop)
  elbow: number; // 0 straight arm .. 1 pumped 90deg
}

type GaitShape = Omit<GaitParams, 'cad' | 'S' | 'D'>;

/** Keyed by equivalent speed ratio s = v / 7.4 m/s (the game's "run" is 1.0, "walk" 0.57, sprint 1.46). */
const GAIT_TABLE: [number, GaitShape][] = [
  [0.0, { lift: 0.0, bounce: 0.0, lean: 0.0, arm: 0.0, hipYaw: 0.0, twist: 0.0, sway: 0.0, roll: 0.0, knee: 0.04, elbow: 0 }],
  [0.1, { lift: 0.045, bounce: 0.008, lean: 0.02, arm: 0.18, hipYaw: 0.08, twist: 0.12, sway: 0.025, roll: 0.035, knee: 0.045, elbow: 0.05 }],
  [0.2, { lift: 0.07, bounce: 0.012, lean: 0.035, arm: 0.28, hipYaw: 0.11, twist: 0.16, sway: 0.028, roll: 0.04, knee: 0.05, elbow: 0.1 }],
  [0.38, { lift: 0.11, bounce: 0.02, lean: 0.07, arm: 0.38, hipYaw: 0.13, twist: 0.2, sway: 0.026, roll: 0.045, knee: 0.06, elbow: 0.3 }],
  [0.57, { lift: 0.15, bounce: 0.032, lean: 0.11, arm: 0.46, hipYaw: 0.14, twist: 0.23, sway: 0.022, roll: 0.045, knee: 0.07, elbow: 0.55 }],
  [1.0, { lift: 0.22, bounce: 0.05, lean: 0.2, arm: 0.58, hipYaw: 0.15, twist: 0.26, sway: 0.014, roll: 0.045, knee: 0.09, elbow: 1.0 }],
  [1.46, { lift: 0.28, bounce: 0.058, lean: 0.32, arm: 0.66, hipYaw: 0.15, twist: 0.3, sway: 0.01, roll: 0.04, knee: 0.1, elbow: 1.0 }],
  [1.9, { lift: 0.3, bounce: 0.06, lean: 0.36, arm: 0.7, hipYaw: 0.15, twist: 0.3, sway: 0.01, roll: 0.04, knee: 0.1, elbow: 1.0 }],
];

/** v (m/s) -> stance sweep half-length S and duty factor D. Cadence follows from v = 2*S*cad / D. */
const STRIDE_TABLE: [number, number, number][] = [
  [0.0, 0.0, 0.68],
  [0.7, 0.25, 0.67],
  [1.5, 0.35, 0.62],
  [2.8, 0.42, 0.52],
  [4.2, 0.46, 0.43],
  [7.4, 0.5, 0.33],
  [10.8, 0.52, 0.27],
  [14.0, 0.54, 0.25],
];

function sampleGait(s: number, out: GaitParams): void {
  let i = 0;
  while (i < GAIT_TABLE.length - 2 && s > GAIT_TABLE[i + 1][0]) i++;
  const [s0, a] = GAIT_TABLE[i];
  const [s1, b] = GAIT_TABLE[i + 1];
  const t = clamp((s - s0) / (s1 - s0), 0, 1);
  for (const k of Object.keys(a) as (keyof GaitShape)[]) out[k] = lerp(a[k], b[k], t);
}

function sampleStride(v: number, out: GaitParams): void {
  let i = 0;
  while (i < STRIDE_TABLE.length - 2 && v > STRIDE_TABLE[i + 1][0]) i++;
  const [v0, S0, D0] = STRIDE_TABLE[i];
  const [v1, S1, D1] = STRIDE_TABLE[i + 1];
  const t = clamp((v - v0) / (v1 - v0), 0, 1);
  out.S = lerp(S0, S1, t);
  out.D = lerp(D0, D1, t);
  out.cad = Math.max(0.4, (v * out.D) / (2 * Math.max(0.05, out.S)));
}

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

// shared scratch objects
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _q3 = new THREE.Quaternion();
const _q4 = new THREE.Quaternion();
const _qU = new THREE.Quaternion();
const _qL = new THREE.Quaternion();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _v5 = new THREE.Vector3();
const _v6 = new THREE.Vector3();
const _v7 = new THREE.Vector3();
const _v8 = new THREE.Vector3();
const _poleDir = new THREE.Vector3();
const _e = new THREE.Euler();
const _sR = new THREE.Vector3();
const _sL = new THREE.Vector3();
const _gc = new THREE.Vector3();
const _gr = new THREE.Vector3();
const _hl = new THREE.Vector3();
const _torque = new THREE.Vector3();
const _qFore = new THREE.Quaternion();
const seg = (u: number, a: number, b: number): number => clamp((u - a) / (b - a), 0, 1);
const ease = (x: number): number => x * x * (3 - 2 * x);
/** sharp-attack, exponential-decay impulse that starts at t0 */
/**
 * Polearm cuts: the chest turns from `yaw0` to `yaw1` (rad, - = right shoulder back) and the shaft swings within the
 * chest frame from (a0, t0) to (a1, t1) while the rear hand travels r0 -> r1 and the lead hand's hold from s0 to s1.
 */
const POLE_CUTS: Record<string, { yaw0: number; yaw1: number; pitch: number; drop: number; r0: [number, number, number]; a0: number; t0: number; s0: number; r1: [number, number, number]; a1: number; t1: number; s1: number }> = {
  // diagonal: the head comes down from high on the right across to the low left
  slash: { yaw0: -1.3, yaw1: -0.35, pitch: 0.26, drop: 0.1, r0: [-0.34, 0.26, 0.14], a0: 0.65, t0: 0.75, s0: 0.4, r1: [-0.1, 0.4, 0.3], a1: 1.05, t1: -0.3, s1: 0.3 },
  // flat sweep from the right flank across the front
  slash_h: { yaw0: -1.45, yaw1: -0.2, pitch: 0.1, drop: 0.06, r0: [-0.34, 0.34, 0.12], a0: 0.7, t0: 0.1, s0: 0.4, r1: [-0.1, 0.4, 0.3], a1: 1.05, t1: -0.03, s1: 0.3 },
  // rising: from low on the left up through the target
  slash_up: { yaw0: -0.2, yaw1: -1.3, pitch: -0.16, drop: 0.02, r0: [-0.08, 0.42, 0.32], a0: 1.05, t0: -0.45, s0: 0.3, r1: [-0.32, 0.3, 0.16], a1: 0.7, t1: 0.75, s1: 0.4 },
  // overhead chop: raised high over the head, then brought straight down in front (the side-on stance is kept)
  heavy_slash: { yaw0: -0.95, yaw1: -0.7, pitch: 0.4, drop: 0.2, r0: [-0.12, 0.32, 0.34], a0: 0.9, t0: 1.25, s0: 0.42, r1: [-0.12, 0.4, 0.3], a1: 0.9, t1: -0.16, s1: 0.3 },
};
const POLE_ACTIONS = new Set(['spear_jab', 'spear_flurry', 'spear_heavy', 'slash', 'slash_h', 'slash_up', 'heavy_slash', 'thrust', 'jump_slash', 'spin_slash', 'guard', 'windup']);
const kick = (u: number, t0: number, d = 0.05): number => (u < t0 ? 0 : Math.exp(-(u - t0) / d) * (1 - Math.exp(-(u - t0) / 0.006)));
const _qBody = new THREE.Quaternion();
const SC_REST_POS = new THREE.Vector3(0.205, 0.158, 0.29);
const SC_REST_AXIS = new THREE.Vector3(0, -0.3, -0.95).normalize();
const SC_IAI_POS = new THREE.Vector3(0.1, 0.2, 0.36);
const SC_IAI_AXIS = new THREE.Vector3(0.22, -0.22, -0.95).normalize();
const _scAx = new THREE.Vector3();
const _uqP = new THREE.Quaternion();
const _uqC = new THREE.Quaternion();
const _ueP = new THREE.Euler();
const _ueC = new THREE.Euler();
const _uv1 = new THREE.Vector3();
const _uv2 = new THREE.Vector3();
const _uv3 = new THREE.Vector3();
const _uv4 = new THREE.Vector3();
const Z_NEG = new THREE.Vector3(0, 0, -1);
const _qBodyInv = new THREE.Quaternion();
const _vC = new THREE.Vector3();
const _vR = new THREE.Vector3();
const _gDown = new THREE.Vector3();
const _m1 = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _ankL = new THREE.Vector3();
const _ankR = new THREE.Vector3();
const _hipOff = new THREE.Vector3();
// blade guard scratch (root-frame matrices of the body parts)
const _gB = new THREE.Matrix4();
const _gP = new THREE.Matrix4();
const _gC = new THREE.Matrix4();
const _gCi = new THREE.Matrix4();
const _gH = new THREE.Matrix4();
const _gL = new THREE.Matrix4();
const _gS = new THREE.Matrix4();
const _g1 = new THREE.Vector3();
const _g2 = new THREE.Vector3();
const _g3 = new THREE.Vector3();
const _g4 = new THREE.Vector3();
const _g5 = new THREE.Vector3();
const _g6 = new THREE.Vector3();
const _qFix = new THREE.Quaternion();
const scabbardCache = new WeakMap<THREE.Object3D, { ax: number; ay: number; az: number; bx: number; by: number; bz: number; r: number }>();

/** The scabbard as one capsule along its longest side (measured once, in the scabbard group's own frame). */
function measureScabbard(sc: THREE.Object3D): { ax: number; ay: number; az: number; bx: number; by: number; bz: number; r: number } {
  sc.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(sc, true);
  box.applyMatrix4(new THREE.Matrix4().copy(sc.matrixWorld).invert());
  const size = box.getSize(new THREE.Vector3());
  const c = box.getCenter(new THREE.Vector3());
  const h = size.clone().multiplyScalar(0.48);
  const axis = size.x >= size.y && size.x >= size.z ? 0 : size.y >= size.z ? 1 : 2;
  const a = c.clone();
  const b = c.clone();
  a.setComponent(axis, c.getComponent(axis) - h.getComponent(axis));
  b.setComponent(axis, c.getComponent(axis) + h.getComponent(axis));
  const r = Math.min(0.06, Math.max(0.03, (size.getComponent((axis + 1) % 3) + size.getComponent((axis + 2) % 3)) / 4));
  return { ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, r };
}

const DOWN = new THREE.Vector3(0, -1, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);

export class RoninAnimator {
  private t = Math.random() * 10;
  private phase = 0;
  private stepIndex = 0;
  private speedSm = 0;
  private gaitW = 0;
  private gaitWArm = 0;
  private combatBlend = 0;
  private gunBlend = 0;
  private twoHandBlend = 0;
  private airHold = 0;
  private airBlend = 0;

  // kinematic estimation
  private hasPrev = false;
  private prevPos = new THREE.Vector3();
  private prevYaw = 0;
  private vLX = 0;
  private vLZ = 0;
  private aLX = 0;
  private aLZ = 0;
  private vY = 0;
  private yawRate = 0;
  private yawAcc = 0;
  private pelvisYPrev = 0;
  private pelvisVY = 0;
  private bounceAcc = 0;
  private pelvisYSm = 0;

  // sword
  private sword = new QuatSpring();
  private swordOmega0 = 8.4;
  private swordZeta = 0.4;
  private swordLen = 0.92;
  private swordHeavy = 0.3;
  private swordKind: 'sword' | 'gun' | 'pole' = 'sword';
  /** a staff is a ranged weapon (category firearm) carried like a pole */
  private staff = false;
  private cavalierSpear = false;
  private light = false;
  private celestialWristBlend = 0;
  private sidearm = false;
  /** where the off-hand holds the weapon, in metres along it from the right grip (-0.098: the pommel of a hilt, +: up the shaft of a polearm) */
  private gripSpan = -0.098;
  private buttGuard = true;
  /** the collision radius the blade guard uses (a polearm's shaft is far thinner than its bounding box) */
  private bladeRadius = 0.05;
  /** 0..1: the mount is in the air under its rider (he rises out of the saddle) */
  private mountAir = 0;
  /** magic gauntlets: both fists stay free (boxer's guard, no two-handed grip) */
  private fists = false;
  private scythe = false;
  private handPosPrev = new THREE.Vector3();
  private handVelPrev = new THREE.Vector3();
  private handAcc = new THREE.Vector3();
  private handInit = false;
  /** keeps the weapon out of the body, the scabbard, the ground and the island's walls */
  private guard = new BladeGuard();
  private blade: BladeExtent | null = null;
  /** distances along the aimed weapon that the hand itself keeps clear (in front of the grip, and behind it for poles) */
  private handProbe: number[] = [0.18, 0.42];
  private pairedDaggers = false;

  // poses
  private pIdle = new Pose();
  private pGait = new Pose();
  private pMix = new Pose();
  private pAct = new Pose();
  // cross-fade between actions (windup -> strike -> flinch ...): the previous frame's final pose is blended out over ~0.09 s
  private pPrev = new Pose();
  private xfT = 1;
  private lastActKey = 'none';
  private lastActU = -1;
  private pKeep = new Pose();
  // ultimates
  private ultX = newUltExtras();
  private snapNow = false;
  private ultHidden = false;
  private scabbardMoved = false;
  private pGE = new Pose();
  private pGC = new Pose();
  private pGMix = new Pose();
  private deathHold = false;
  private gp: GaitParams = { ...GAIT_TABLE[0][1], cad: 1, S: 0, D: 0.68 };
  private vEff = 0;
  private sEq = 0;

  constructor(
    private readonly rig: CharacterRig,
    private readonly model: HumanoidSkin,
    private readonly persona: Persona = 'ronin',
    private readonly isHero = false
  ) {
    for (const g of [rig.chestGroup, rig.headGroup, model.pelvis]) g.rotation.order = 'YXZ';
    this.pelvisYSm = 0;
  }

  /** true while collapsed (death pose running or held) */
  public get isDead(): boolean {
    return this.deathHold;
  }

  /** blade guard telemetry (dev tools): deepest penetration met this frame and the correction it took */
  public get bladeStats(): { depth: number; turn: number; hit: number; on: boolean } {
    return { depth: this.guard.lastDepth, turn: this.guard.lastTurn, hit: this.guard.lastHit, on: !!this.blade && !this.ultHidden };
  }

  /** Stand back up after a death collapse. */
  public revive(): void {
    this.deathHold = false;
  }

  /** Called whenever a weapon is equipped: tunes weight / carry style (and how far the blade reaches, for collision). */
  public setWeapon(w: WeaponDefinition, extent: BladeExtent | null = null): void {
    const len = w.visualStyle.barrelOrBladeLength;
    this.swordLen = len;
    this.cavalierSpear = this.isHero && this.rig.heroClass === 'cavalier' && w.subType === 'Spear';
    this.pairedDaggers = this.isHero && this.rig.heroClass === 'assassin' && (w.subType === 'Wraith Blades' || w.subType === 'Dual Blades');
    this.scythe = w.subType === 'Aether Scythe';
    this.staff = w.subType === 'Staff';
    this.light = w.subType === 'Light';
    this.sidearm = w.subType === 'Pistol' || w.subType === 'Revolver';
    this.fists = w.subType === 'Gauntlet';
    if (this.staff) {
      this.swordKind = 'pole';
      this.swordHeavy = 0.3;
      this.swordOmega0 = 8;
      this.swordZeta = 0.5;
      this.model.setGripStyle('sword');
    } else if (w.category === 'firearm') {
      this.swordKind = 'gun';
      this.swordOmega0 = 13;
      this.swordZeta = 0.6;
      this.swordHeavy = 0.2;
      this.model.setGripStyle('gun');
    } else {
      this.swordKind = len > 1.12 || w.subType === 'Halberd' || w.subType === 'Aether Scythe' || w.subType === 'Twinblade' || w.subType === 'Spear' ? 'pole' : 'sword';
      const heavy = clamp((len - 0.68) / 0.7, 0, 1) + (w.subType === 'Heavy Blade' ? 0.35 : 0);
      this.swordHeavy = clamp(heavy, 0, 1.2);
      this.swordOmega0 = lerp(9.4, 5.0, clamp(this.swordHeavy, 0, 1));
      this.swordZeta = lerp(0.46, 0.34, clamp(this.swordHeavy, 0, 1));
      this.model.setGripStyle('sword');
    }
    // a polearm is steered by both arms: it follows the hands closely instead of swinging on a loose one-handed spring,
    // and the off-hand holds the shaft ahead of the grip
    this.gripSpan = -0.098;
    // the butt of a spear / halberd / scythe legitimately lies along the flank: only the part ahead of the grip is guarded
    this.buttGuard = this.staff || w.subType === 'Twinblade';
    if (this.swordKind === 'pole') {
      this.gripSpan = this.staff ? 0.42 : 0.46;
      this.swordOmega0 = 16;
      this.swordZeta = 0.85;
      this.swordHeavy = 0.3;
    }
    this.sword.reset(this.sword.q);
    this.blade = extent;
    this.bladeRadius = extent?.radius ?? 0.05;
    if (this.swordKind === 'pole') this.bladeRadius = Math.min(this.bladeRadius, 0.05);
    this.guard.setExtent(this.fists ? null : extent, this.swordKind !== 'pole' || this.buttGuard);
    this.handProbe = extent && extent.butt < -0.24 && (this.swordKind !== 'pole' || this.buttGuard) ? [0.18, 0.42, -0.18, -0.42, extent.butt * 0.9] : [0.18, 0.42];
  }

  // =========================================================================================
  public update(inp: RoninInput): void {
    const dt = Math.min(inp.dt, 1 / 20);
    if (dt <= 0) return;
    this.t += dt;
    const { rig, model } = this;

    this.measure(dt);
    model.setFlash(inp.hitFlash);

    // state blends
    const wantsCombat = inp.combat ? 1 : 0;
    this.combatBlend = damp(this.combatBlend, wantsCombat, 7, dt);
    this.gunBlend = damp(this.gunBlend, inp.category === 'firearm' && !this.staff && !this.light ? 1 : 0, 10, dt);
    this.speedSm = damp(this.speedSm, inp.speed, inp.speed > this.speedSm ? 9 : 7, dt);
    if (this.speedSm < 0.004) this.speedSm = 0;
    this.gaitW = sstep(0.03, 0.28, this.speedSm);
    model.setCastingHandOpen?.(this.isHero && (this.light || (this.rig.heroClass === 'mage' && this.staff && this.gaitW < 0.12 && !inp.mounted && inp.crouchBlend < 0.2 && inp.action === 'none')));

    // ground speed locks stride + cadence together so the feet plant instead of skating
    // (falls back to a fraction of the input ratio when the body is blocked by a wall)
    const vMeas = Math.hypot(this.vLX, this.vLZ);
    const vWant = inp.speed > 0.04 ? clamp(Math.max(vMeas, inp.speed * 7.4 * 0.4), 0.7, 13.5) : 0;
    this.vEff = damp(this.vEff, vWant, 16, dt);
    const s = this.vEff / 7.4;
    this.sEq = s;

    // air detection (jumps)
    if (Math.abs(this.vY) > 3.0) this.airHold = 0.24;
    else this.airHold = Math.max(0, this.airHold - dt);
    this.airBlend = damp(this.airBlend, this.airHold > 0 && !inp.mounted ? 1 : 0, this.airHold > 0 ? 24 : 9, dt);
    this.mountAir = damp(this.mountAir, this.airHold > 0 && inp.mounted ? 1 : 0, this.airHold > 0 ? 20 : 11, dt);

    sampleGait(s, this.gp);
    sampleStride(this.vEff, this.gp);
    const g = this.gp;
    // Walk has overlapping foot contacts; running has an airborne interval.
    // The controller's walk speed is high in world units, so use the selected
    // locomotion intent as well as measured speed to keep the two silhouettes distinct.
    if (this.isHero) g.D = lerp(Math.max(g.D, .58), g.D, sstep(.58, .92, this.speedSm));
    const crouch = inp.crouchBlend;
    // crouch-walking: shorter strides, less bounce
    g.S *= 1 - 0.3 * crouch;
    g.bounce *= 1 - 0.55 * crouch;
    g.lift *= 1 - 0.3 * crouch;
    // keep cadence locked to ground speed after the stride was shortened (otherwise the feet skate)
    g.cad = Math.max(0.4, (this.vEff * g.D) / (2 * Math.max(0.05, g.S)));

    // gait phase: reset when standing so the first step always leads with the left foot
    if (this.gaitW < 0.02) {
      this.phase = 0;
      this.stepIndex = 0;
    } else {
      this.phase += TAU * g.cad * dt;
      if (this.phase > TAU * 64) this.phase -= TAU * 64;
    }

    const pose = this.pMix;
    if (inp.mounted) {
      this.poseMounted(pose, inp);
    } else {
      this.poseIdle(this.pIdle, inp);
      this.poseGait(this.pGait, inp);
      blendPose(pose, this.pIdle, this.pGait, this.gaitW);
      // arms + blade follow a slower blend than the legs: starting to move picks the sword up quickly, but when the
      // runner stops the blade is brought back to the ready pose over ~half a second (reads as weight, not a snap)
      this.gaitWArm = damp(this.gaitWArm, this.gaitW, this.gaitW > this.gaitWArm ? 10 : 3.6, dt);
      {
        const w = this.gaitWArm;
        const a = this.pIdle;
        const b = this.pGait;
        pose.handR.lerpVectors(a.handR, b.handR, w);
        pose.handL.lerpVectors(a.handL, b.handL, w);
        pose.poleR.lerpVectors(a.poleR, b.poleR, w);
        pose.poleL.lerpVectors(a.poleL, b.poleL, w);
        pose.swordF.lerpVectors(a.swordF, b.swordF, w);
        pose.swordUp.lerpVectors(a.swordUp, b.swordUp, w);
        pose.carry = lerp(a.carry, b.carry, w);
        pose.twoHand = lerp(a.twoHand, b.twoHand, w);
        pose.shaft = lerp(a.shaft, b.shaft, w);
        pose.leftOnRope = lerp(a.leftOnRope, b.leftOnRope, w);
      }
      this.applyCrouch(pose, inp);
      this.applyAir(pose, inp);
      if (inp.action === 'death' && inp.actionU >= 0) this.deathHold = true;
      this.snapNow = false;
      if (inp.action !== 'none' && inp.actionU >= 0) this.applyAction(pose, inp);
      else if (this.deathHold) this.applyAction(pose, inp, 'death', 1);
      if (!(inp.action.startsWith('ult_') && inp.actionU >= 0)) this.ultRestore();

      // action -> action hand-over: blend from the pose shown last frame so a held wind-up flows into the strike
      const key = inp.action !== 'none' && inp.actionU >= 0 ? inp.action : this.deathHold ? 'death' : 'none';
      const restarted = inp.actionU >= 0 && inp.actionU < this.lastActU - 0.3;
      if ((key !== this.lastActKey || restarted) && (key !== 'none' || this.lastActKey !== 'none')) this.xfT = 0;
      this.lastActKey = key;
      this.lastActU = inp.actionU;
      if (this.xfT < 1) {
        this.xfT = Math.min(1, this.xfT + dt / 0.09);
        blendPose(pose, this.pPrev, pose, sstep(0, 1, this.xfT));
      }
      copyPose(this.pPrev, pose);
    }
    // sword-arm weight: blade steers hand pose/frames
    this.applyPose(pose, dt, inp);
    this.secondary(dt, inp);
    model.animateWings?.(this.t, this.speedSm, this.combatBlend, inp.action, inp.actionU, dt);
    model.animateArmor?.(this.t, this.speedSm, inp.combat, inp.action);
    model.animateCloth?.(dt, this.speedSm, clamp(-this.yawRate * .025 - this.vLX * .008, -.14, .14));

    // footfall impulse on the blade (each heel strike) - detect when the gait phase crosses a half cycle
    if (this.gaitW > 0.4 && !inp.mounted) {
      const idx = Math.floor(this.phase / Math.PI);
      if (idx !== this.stepIndex) {
        this.stepIndex = idx;
        this.footfall(idx % 2 === 0 ? 1 : -1, s);
      }
    }

    // armour cape (if wardrobe cape equipped)
    if (inp.capeMesh) {
      inp.capeMesh.rotation.x = 0.22 + s * 0.34 + Math.sin(this.t * 2.2) * 0.06 + Math.sin(this.phase * 2) * 0.05 * this.gaitW;
    }
  }

  // =========================================================================================
  // measurement of root motion (for inertia of hair, cloth, sword)
  // =========================================================================================
  private measure(dt: number): void {
    const root = this.rig.root;
    if (!this.hasPrev) {
      this.prevPos.copy(root.position);
      this.prevYaw = root.rotation.y;
      this.hasPrev = true;
    }
    // velocities in rig-local units (the rig is built at design size, the root may be uniformly scaled)
    const inv = 1 / (dt * (root.scale.x || 1));
    let vx = (root.position.x - this.prevPos.x) * inv;
    let vy = (root.position.y - this.prevPos.y) * inv;
    let vz = (root.position.z - this.prevPos.z) * inv;
    if (Math.hypot(vx, vy, vz) > 48) vx = vy = vz = 0;
    this.prevPos.copy(root.position);
    const yaw = root.rotation.y;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const lx = vx * c - vz * s;
    const lz = vx * s + vz * c;
    const pX = this.vLX;
    const pZ = this.vLZ;
    this.vLX = damp(this.vLX, lx, 15, dt);
    this.vLZ = damp(this.vLZ, lz, 15, dt);
    this.aLX = damp(this.aLX, clamp((this.vLX - pX) / dt, -110, 110), 13, dt);
    this.aLZ = damp(this.aLZ, clamp((this.vLZ - pZ) / dt, -110, 110), 13, dt);
    const dyaw = wrapAngle(yaw - this.prevYaw);
    this.prevYaw = yaw;
    const prevYR = this.yawRate;
    this.yawRate = damp(this.yawRate, clamp(dyaw / dt, -14, 14), 14, dt);
    this.yawAcc = damp(this.yawAcc, clamp((this.yawRate - prevYR) / dt, -90, 90), 12, dt);
    this.vY = damp(this.vY, vy, 14, dt);
  }

  // =========================================================================================
  // Pose: idle (explore carry-stance & combat ready stance)
  // =========================================================================================
  private poseIdle(P: Pose, inp: RoninInput): void {
    const t = this.t;
    const cb = this.combatBlend;
    const gun = this.gunBlend;
    const breathe = Math.sin(t * 1.9);
    const sway = Math.sin(t * 0.55);
    const sway2 = Math.sin(t * 0.83 + 1.3);
    // alive-ness: a slow weight shift from leg to leg at rest, a light fighter's bounce when guarded
    const drift = Math.sin(t * 0.21) * Math.sin(t * 0.13 + 1.0) * 1.6;
    const bounce = Math.sin(t * 5.6);
    const bounce2 = Math.sin(t * 2.8 + 0.6);

    // ---------- explore: wandering-ronin stance. Weight on the back leg, hip popped, head turned over the shoulder,
    // katana held low across the waist (blade pointing to his left, like the key art), off-hand resting on the rope ----------
    const E = this.pKeep;
    // the idle poses never carry whole-body extras: without this they keep the last action's flip / spin / lift
    // (a finished jump-slash would leave the body spinning, a revived death pose would leave it lying down)
    E.flip = E.spin = E.tilt = E.lift = 0;
    E.pelvisX = -0.05 + sway * 0.006;
    E.pelvisY = -0.085 - breathe * 0.003;
    E.pelvisZ = -0.01;
    E.pelvisYaw = -0.36 + sway2 * 0.012;
    E.pelvisRoll = -0.075 + sway * 0.006;
    E.pelvisPitch = 0.03;
    E.chestYaw = 0.06 + sway * 0.014;
    E.chestPitch = 0.05 + breathe * 0.008;
    E.chestRoll = 0.065 + sway2 * 0.008;
    E.headYaw = 0.3 + Math.sin(t * 0.37) * 0.07;
    E.headPitch = 0.0 + Math.sin(t * 0.5) * 0.015;
    E.headRoll = -0.04;
    E.air = 0;
    E.footL.x = 0.2;
    E.footL.z = 0.25;
    E.footL.yaw = 0.3;
    E.footL.lift = 0;
    E.footL.pitch = 0;
    E.footR.x = -0.27;
    E.footR.z = -0.21;
    E.footR.yaw = -0.7;
    E.footR.lift = 0;
    E.footR.pitch = 0;
    E.handR.set(-0.42, 0.12 + breathe * 0.004, 0.27);
    E.handL.set(0.3, 0.03 + breathe * 0.004, 0.2);
    E.poleR.set(-0.5, -0.15, -1);
    E.poleL.set(0.5, -0.1, -1);
    E.swordF.set(0.9, -0.3, 0.3);
    E.swordUp.set(0, 1, 0);
    E.carry = 1;
    E.twoHand = 0;
    E.leftOnRope = 1;
    E.shaft = 0;
    E.fkR = null;
    E.fkL = null;
    // relaxed at rest: the weight rolls from one leg to the other, the chest opens with each breath, the head scans
    E.pelvisX += drift * 0.022;
    E.pelvisRoll += drift * 0.024;
    E.chestRoll -= drift * 0.014;
    E.chestPitch += breathe * 0.006;
    // Both feet stay planted while the pelvis shifts over them.
    E.headYaw += Math.sin(t * 0.23) * 0.14;
    E.headPitch += Math.sin(t * 0.31 + 0.8) * 0.02;

    // ---------- melee combat ready: two-hand low guard, bladed, wide, katana tip leading ----------
    const C = this.pAct; // scratch (action pose is rebuilt from the mix afterwards)
    C.flip = C.spin = C.tilt = C.lift = 0;
    C.pelvisX = -0.03;
    C.pelvisY = -0.17 - breathe * 0.004;
    C.pelvisZ = 0;
    C.pelvisYaw = 0.32;
    C.pelvisRoll = 0.02;
    C.pelvisPitch = 0.06;
    C.chestYaw = 0.44;
    C.chestPitch = 0.12 + breathe * 0.01;
    C.chestRoll = 0.02;
    C.headYaw = -0.52;
    C.headPitch = -0.07;
    C.headRoll = 0;
    C.air = 0;
    C.footL.x = 0.28;
    C.footL.z = -0.3;
    C.footL.yaw = 0.85;
    C.footL.lift = 0;
    C.footL.pitch = 0;
    C.footR.x = -0.16;
    C.footR.z = 0.39;
    C.footR.yaw = -0.05;
    C.footR.lift = 0;
    C.footR.pitch = 0;
    C.handR.set(-0.08, 0.35 + breathe * 0.006, 0.43);
    C.handL.set(0.1, 0.3, 0.34);
    C.poleR.set(-0.5, -0.5, -1);
    C.poleL.set(0.55, -0.35, -1);
    C.swordF.set(-0.42, 0.3, 0.86);
    C.swordUp.set(0.1, 1, 0);
    C.carry = 1;
    C.twoHand = 1;
    C.leftOnRope = 0;
    C.shaft = 0;
    C.fkR = null;
    C.fkL = null;
    // guarded and on the balls of the feet: a light bounce, the weight rocking between the feet, the blade tip circling
    C.pelvisY += bounce * 0.012;
    C.pelvisX += bounce2 * 0.013;
    C.chestRoll += bounce2 * 0.014;
    // Weight rocks over planted feet, without sliding the soles.
    C.handR.y += bounce * 0.007 + bounce2 * 0.004;
    C.handL.y += bounce * 0.006;
    C.chestPitch += bounce * 0.006;
    C.swordF.y += bounce2 * 0.03;

    if (this.persona !== 'ronin') this.personaStance(E, C, breathe, sway, sway2);
    this.weaponStance(E, C, breathe);
    blendPose(P, E, C, cb);

    if (gun > 0.001) {
      // explore: pistol lowered; combat: arm extended, aiming over the lead shoulder
      const gE = this.pGE;
      copyPose(gE, E);
      gE.handR.set(-0.3, 0.3, 0.32);
      gE.swordF.set(0.0, -0.3, 1);
      gE.swordUp.set(0, 1, 0);
      gE.handL.set(0.285, 0.075, 0.185);
      const gC = this.pGC;
      copyPose(gC, C);
      gC.chestYaw = 0.26;
      gC.pelvisYaw = 0.16;
      gC.headYaw = -0.24;
      gC.handR.set(-0.2, 0.56, 0.58 + breathe * 0.004);
      gC.swordF.set(0.03, 0.03, 1);
      gC.swordUp.set(0, 1, 0);
      gC.handL.set(0.06, 0.5, 0.44);
      gC.footR.z = 0.24;
      gC.footR.yaw = 0.0;
      gC.twoHand = 0;
      gC.leftOnRope = 0;
      const gMix = this.pGMix;
      blendPose(gMix, gE, gC, cb);
      blendPose(P, P, gMix, gun);
    }
    if (this.isHero && cb < 0.999) {
      // Only the hero's exploration idle is reference-driven; action poses and enemy personas remain independent.
      const classIdle = this.pGE;
      copyPose(classIdle, P);
      this.classStance(classIdle, breathe, sway);
      blendPose(P, classIdle, P, cb);
    }
    if (this.isHero && this.rig.heroClass !== 'samurai' && cb > 0.001) {
      const ready = this.pGC;
      copyPose(ready, P);
      this.classCombatStance(ready, breathe, sway, bounce2);
      blendPose(P, P, ready, cb);
    }
    void inp;
  }

  /** Reference-inspired, grounded versions of each class's silhouette. Shared by the stage and exploration idle. */
  private classStance(P: Pose, breathe: number, sway: number): void {
    P.air = P.lift = P.flip = P.spin = P.tilt = 0;
    P.footL.lift = P.footR.lift = P.footL.pitch = P.footR.pitch = 0;
    P.leftOnRope = P.shaft = 0;
    P.carry = 1;
    P.fkR = P.fkL = null;
    P.poleR.set(-0.8, -0.4, -0.8);
    P.poleL.set(0.8, -0.4, -0.8);
    switch (this.rig.heroClass) {
      case 'samurai':
        // Relaxed, planted middle guard: offset feet, soft knees, and both hands
        // in front of the waist. The sword leads rather than crossing the body.
        P.pelvisX = -0.025; P.pelvisY = -0.12; P.pelvisZ = 0;
        P.pelvisYaw = 0.16; P.pelvisRoll = -0.025; P.pelvisPitch = 0.035;
        P.chestYaw = 0.17; P.chestPitch = 0.05 + breathe * 0.006; P.chestRoll = 0.025;
        P.headYaw = -0.25; P.headPitch = -0.035; P.headRoll = 0;
        P.footL.x = 0.24; P.footL.z = -0.17; P.footL.yaw = 0.38;
        P.footR.x = -0.23; P.footR.z = 0.22; P.footR.yaw = -0.12;
        P.handR.set(-0.13, 0.30 + breathe * 0.004, 0.39);
        P.handL.set(0.06, 0.26, 0.31);
        P.swordF.set(-0.22, 0.12, 0.97); P.swordUp.set(0, 1, 0);
        P.twoHand = 1;
        break;
      case 'boxer':
        // A compact southpaw guard: bare shoulders, chin tucked, gloves up.
        P.pelvisY = -.10; P.pelvisYaw = .25; P.chestYaw = .32;
        P.chestPitch = .08 + breathe*.006; P.headYaw = -.28; P.headPitch = -.10;
        P.footL.x = .24; P.footL.z = -.18; P.footL.yaw = .35;
        P.footR.x = -.23; P.footR.z = .23; P.footR.yaw = -.12;
        P.handR.set(-.22,.56,.40); P.handL.set(.23,.54,.33);
        P.swordF.set(0,.05,1); P.swordUp.set(0,1,0); P.twoHand = 0;
        break;
      case 'marksman':
        // Long guns and bows keep their normal carry; the sidearm is aimed one-handed like the reference.
        P.pelvisX = -0.04; P.pelvisY = -0.09; P.pelvisZ = 0;
        P.pelvisYaw = -0.15; P.pelvisRoll = -0.06; P.pelvisPitch = 0;
        P.chestYaw = -0.18; P.chestPitch = 0.02 + breathe * 0.006; P.chestRoll = 0.05;
        P.headYaw = 0.17; P.headPitch = -0.08; P.headRoll = -0.03;
        P.footL.x = 0.28; P.footL.z = 0.2; P.footL.yaw = 0.2;
        P.footR.x = -0.3; P.footR.z = -0.16; P.footR.yaw = -0.4;
        P.handL.set(0.43, -0.01, 0.06);
        if (this.swordKind === 'gun' && this.sidearm) {
          P.handR.set(-0.49, 0.30 + breathe * 0.006, 0.34);
          P.swordF.set(-0.36, -0.22, 0.91); P.swordUp.set(0, 1, 0);
        }
        P.twoHand = 0;
        break;
      case 'cavalier':
        // Contrapposto with one straight leg and the spear diagonally behind the shoulder.
        P.pelvisX = -0.08; P.pelvisY = -0.045; P.pelvisZ = -0.02;
        P.pelvisYaw = 0.12; P.pelvisRoll = -0.09; P.pelvisPitch = 0;
        P.chestYaw = -0.08; P.chestPitch = -0.02 + breathe * 0.006; P.chestRoll = 0.08;
        P.headYaw = -0.06; P.headPitch = -0.07; P.headRoll = 0.04;
        P.footL.x = 0.16; P.footL.z = 0.14; P.footL.yaw = 0.16;
        P.footR.x = -0.22; P.footR.z = -0.15; P.footR.yaw = -0.23;
        if (this.cavalierSpear) {
          P.pelvisYaw = -.28; P.chestYaw = -.48; P.headYaw = .43;
          P.footL.x = .20; P.footL.z = .25; P.footL.yaw = .12;
          P.footR.x = -.24; P.footR.z = -.25; P.footR.yaw = -.55;
          this.poleHold(P, -.30, .29 + breathe * .006, .20, .50, .04, .40);
        }
        break;
      case 'celestial': {
        // At ease: shoulders level, weight shared between grounded feet and
        // hands resting beside the hips, not held up in a perpetual spell.
        P.pelvisX = -.025; P.pelvisY = -.035; P.pelvisZ = 0;
        P.pelvisYaw = -.045; P.pelvisRoll = -.025; P.pelvisPitch = 0;
        P.chestYaw = .045; P.chestPitch = -.015 + breathe * .008; P.chestRoll = .018;
        P.headYaw = -.035; P.headPitch = -.035; P.headRoll = 0;
        P.footL.x = .22; P.footL.z = .12; P.footL.yaw = .12;
        P.footR.x = -.23; P.footR.z = -.10; P.footR.yaw = -.14;
        P.handR.set(-.43, .075 + breathe * .006, .13);
        P.handL.set(.43, .09 + breathe * .006, .13);
        P.poleR.set(-.85, -.25, -.65); P.poleL.set(.85, -.25, -.65);
        P.swordF.set(0, .12, 1); P.swordUp.set(0, 1, 0); P.twoHand = P.shaft = P.leftOnRope = 0;
        break;
      }
      case 'mage':
        // Staff upright in the right hand; the free hand reaches out in a spell-casting gesture.
        P.pelvisX = -0.02; P.pelvisY = -0.07; P.pelvisZ = 0;
        P.pelvisYaw = 0.08; P.pelvisRoll = -0.02; P.pelvisPitch = 0;
        P.chestYaw = -0.08; P.chestPitch = 0.01 + breathe * 0.008; P.chestRoll = 0;
        P.headYaw = 0.08; P.headPitch = -0.04; P.headRoll = 0;
        P.footL.x = 0.28; P.footL.z = 0.18; P.footL.yaw = 0.12;
        P.footR.x = -0.25; P.footR.z = -0.12; P.footR.yaw = -0.28;
        P.handR.set(-0.48, 0.22, 0.16); P.handL.set(0.48, 0.59 + breathe * 0.004, 0.46);
        if (this.staff) { P.swordF.set(-0.08, 0.98, -0.12); P.swordUp.set(0, 0, 1); }
        else if (this.fists) { P.handR.set(-0.3, 0.43, 0.38); P.handL.set(0.32, 0.48, 0.36); P.swordF.set(0, .12, 1); }
        P.twoHand = 0;
        break;
      case 'assassin':
        // The reference is airborne: translate its diagonal twin-dagger lunge into a planted, sustainable idle.
        P.pelvisX = -0.05; P.pelvisY = -0.16; P.pelvisZ = 0.03;
        P.pelvisYaw = -0.38; P.pelvisRoll = -0.08; P.pelvisPitch = 0.12;
        P.chestYaw = -0.42; P.chestPitch = 0.22 + breathe * 0.006; P.chestRoll = 0.12;
        P.headYaw = 0.36; P.headPitch = -0.12; P.headRoll = -0.04;
        P.footL.x = 0.28; P.footL.z = 0.22; P.footL.yaw = 0.2;
        P.footR.x = -0.28; P.footR.z = -0.19; P.footR.yaw = -0.45;
        P.handR.set(-0.35, 0.26, 0.32); P.handL.set(0.43, 0.25, 0.12);
        if (this.swordKind !== 'pole') { P.swordF.set(0.22, -0.54, 0.81); P.swordUp.set(0, 1, 0); }
        P.twoHand = 0;
        break;
    }
    // Class silhouettes remain distinct, but breathe and transfer their weight instead of freezing in a pose.
    const shift = Math.sin(this.t * 0.64) * 0.5 + Math.sin(this.t * 0.29 + 1.4) * 0.5;
    P.pelvisX += shift * 0.018;
    P.pelvisRoll += shift * 0.014;
    P.chestRoll += sway * 0.01 - shift * 0.009;
    P.chestYaw += sway * 0.012;
    P.headYaw += Math.sin(this.t * 0.31 + 0.6) * 0.055;
    P.headPitch += breathe * 0.009;
    P.handR.y += breathe * 0.008;
    P.handL.y += breathe * 0.007;
    if (this.rig.heroClass !== 'samurai') {
      // Distinct, gentle idle gestures, not repeated attack animations. Both feet stay planted.
      const slow = Math.sin(this.t * .72), look = Math.sin(this.t * .34 + .8);
      switch (this.rig.heroClass) {
        case 'marksman':
          P.headYaw += look * .11; P.chestYaw -= look * .025;
          if (this.sidearm) { P.handR.z += slow * .015; P.swordF.x += slow * .025; }
          break;
        case 'cavalier':
          P.pelvisX += slow * .014; P.chestPitch -= breathe * .009;
          P.headYaw += look * .075; P.swordF.x += slow * .018;
          break;
        case 'mage':
          P.handL.y += slow * .035; P.handL.z += Math.sin(this.t * .46) * .025;
          P.headRoll += slow * .022; P.headYaw += look * .05;
          break;
        case 'assassin':
          P.pelvisY += slow * .012; P.chestYaw += look * .035;
          P.handL.y += slow * .025; P.handR.z += slow * .015; P.headYaw -= look * .045;
          break;
        case 'celestial':
          P.handL.y += slow * .028; P.handR.y -= slow * .018;
          P.handL.x += Math.sin(this.t * .5) * .018; P.headPitch -= slow * .018;
          break;
      }
    }
  }

  /** Battle-ready silhouettes use the same IK and weapon grip rules as movement and actions. */
  private classCombatStance(P: Pose, breathe: number, sway: number, bounce: number): void {
    P.air = P.lift = P.flip = P.spin = P.tilt = 0;
    P.leftOnRope = 0;
    switch (this.rig.heroClass) {
      case 'boxer':
        P.pelvisY = -.13 + bounce*.008; P.pelvisYaw = .25; P.chestYaw = .32 + sway*.02;
        P.chestPitch = .09; P.headYaw = -.28; P.headPitch = -.12;
        P.footL.x = .24; P.footL.z = -.20; P.footL.yaw = .35;
        P.footR.x = -.23; P.footR.z = .27; P.footR.yaw = -.12;
        P.handR.set(-.22,.58+breathe*.008,.43); P.handL.set(.23,.56+breathe*.008,.34);
        P.swordF.set(0,.05,1); P.swordUp.set(0,1,0); P.twoHand=0;
        break;
      case 'marksman':
        P.pelvisY = -.14 + bounce * .009; P.pelvisYaw = .2;
        P.chestYaw = .3 + sway * .018; P.headYaw = -.30; P.headPitch = -.07;
        P.footL.x = .28; P.footL.z = -.18; P.footL.yaw = .45;
        P.footR.x = -.24; P.footR.z = .26; P.footR.yaw = -.12;
        if (this.sidearm) {
          P.handR.set(-.28, .56 + breathe*.009, .58); P.handL.set(.20, .38, .30);
          P.swordF.set(.02, .025, 1); P.swordUp.set(0,1,0); P.twoHand = 0;
        }
        break;
      case 'cavalier':
        // Retain the two-handed shaft constraint established by weaponStance.
        P.pelvisY = -.16 + bounce*.007; P.chestPitch = .06 + breathe*.008;
        P.headPitch = -.06; P.chestRoll += sway*.012;
        if (this.cavalierSpear) {
          P.pelvisYaw = -.30; P.chestYaw = -.50; P.headYaw = .46;
          P.footL.x = .20; P.footL.z = .30; P.footL.yaw = .12;
          P.footR.x = -.25; P.footR.z = -.30; P.footR.yaw = -.65;
          this.poleHold(P, -.31, .31 + breathe*.006, .20, .52, .03, .40);
        }
        break;
      case 'mage':
        P.pelvisY = -.11 + bounce*.006; P.pelvisYaw = -.13; P.chestYaw = -.19;
        P.headYaw = .17; P.headPitch = -.05; P.footL.x = .28; P.footL.z = .2; P.footR.x = -.26; P.footR.z = -.2;
        if (this.staff) {
          P.shaft = 0; P.twoHand = 0; P.handR.set(-.43,.30,.23);
          P.handL.set(.4,.54+breathe*.02,.46); P.swordF.set(-.08,.97,-.18); P.swordUp.set(0,0,1);
        } else if (this.fists) {
          P.handR.set(-.23,.59+breathe*.01,.44); P.handL.set(.25,.58+breathe*.01,.41); P.twoHand = 0;
        }
        break;
      case 'assassin':
        P.pelvisX = -.035; P.pelvisY = -.26 + bounce*.012; P.pelvisYaw = -.28; P.pelvisPitch = .11;
        P.chestYaw = -.36 + sway*.02; P.chestPitch = .19; P.headYaw = .33; P.headPitch = -.1;
        P.footL.x = .34; P.footL.z = .27; P.footL.yaw = .16; P.footR.x = -.34; P.footR.z = -.26; P.footR.yaw = -.55;
        P.handR.set(-.18,.48+breathe*.01,.47); P.handL.set(.5,.48,-.18); P.twoHand = 0; P.shaft = 0;
        if (this.swordKind !== 'pole') { P.swordF.set(.5,-.22,.82); P.swordUp.set(0,1,0); }
        break;
      case 'celestial':
        // A balanced, low guard. Both hands stay below the shoulders.
        P.pelvisY = -.10 + bounce * .005; P.pelvisYaw = -.10; P.chestYaw = .08;
        P.chestPitch = .025; P.headYaw = -.06; P.headPitch = -.04;
        P.footL.x = .26; P.footL.z = .20; P.footL.yaw = .12;
        P.footR.x = -.26; P.footR.z = -.18; P.footR.yaw = -.20;
        P.handR.set(-.40, .23 + breathe * .008, .30); P.handL.set(.40, .29 - breathe * .008, .33);
        P.poleR.set(-.9, -.25, -.7); P.poleL.set(.9, -.25, -.7);
        P.swordF.set(0, .12, 1); P.swordUp.set(0, 1, 0); P.twoHand = P.shaft = P.leftOnRope = 0;
        break;
    }
  }

  /**
   * Enemy stances. The hero's carry (blade across the waist, off-hand on the rope) is replaced by an at-ease and a
   * combat-ready stance that suits each outfit: slouching brigand, fencing duelist, shielded knight, relaxed gunslinger,
   * crouched shadow-blade, and an imposing tyrant with a planted greatsword.
   */
  private personaStance(E: Pose, C: Pose, breathe: number, sway: number, sway2: number): void {
    const t = this.t;
    const look = Math.sin(t * 0.45);
    const feet = (P: Pose, lx: number, lz: number, lyaw: number, rx: number, rz: number, ryaw: number): void => {
      P.footL.x = lx;
      P.footL.z = lz;
      P.footL.yaw = lyaw;
      P.footL.lift = 0;
      P.footL.pitch = 0;
      P.footR.x = rx;
      P.footR.z = rz;
      P.footR.yaw = ryaw;
      P.footR.lift = 0;
      P.footR.pitch = 0;
    };
    E.carry = 1;
    E.twoHand = 0;
    E.leftOnRope = 0;
    C.carry = 1;
    C.twoHand = 0;
    C.leftOnRope = 0;
    switch (this.persona) {
      case 'brigand': {
        // street tough at ease: weight on the left leg, hips pushed forward, shoulders rolled, blade hanging low
        E.pelvisX = 0.045 + sway * 0.012;
        E.pelvisY = -0.075 - breathe * 0.004;
        E.pelvisZ = 0.03;
        E.pelvisYaw = 0.12 + sway2 * 0.02;
        E.pelvisRoll = 0.06 + 0.02 * sway;
        E.pelvisPitch = 0.07;
        E.chestYaw = -0.1 + sway * 0.03;
        E.chestPitch = 0.17 + breathe * 0.01;
        E.chestRoll = -0.06;
        E.headYaw = 0.05 + look * 0.45;
        E.headPitch = -0.12;
        E.headRoll = 0.06;
        feet(E, 0.2, -0.06, 0.32, -0.24, 0.12, -0.42);
        E.handR.set(-0.4, 0.06, 0.24 + sway * 0.02);
        E.poleR.set(-0.6, -0.3, -1);
        E.swordF.set(-0.08, -0.66, 0.75);
        E.handL.set(0.3, 0.1, 0.12);
        E.poleL.set(0.9, -0.1, -0.6);
        // ready to chop: hunched and wide, blade cocked by the shoulder, off-hand out for balance
        C.pelvisX = -0.02;
        C.pelvisY = -0.2 - breathe * 0.004;
        C.pelvisZ = 0;
        C.pelvisPitch = 0.1;
        C.pelvisYaw = 0.3;
        C.pelvisRoll = 0.02;
        C.chestYaw = 0.42;
        C.chestPitch = 0.2;
        C.chestRoll = 0;
        C.headYaw = -0.5;
        C.headPitch = -0.1;
        feet(C, 0.3, -0.3, 0.8, -0.18, 0.38, -0.08);
        C.handR.set(-0.3, 0.52 + breathe * 0.006, 0.3);
        C.poleR.set(-0.7, -0.4, -0.6);
        C.swordF.set(-0.05, 0.5, 0.86);
        C.swordUp.set(0, 1, 0);
        C.handL.set(0.36, 0.3, 0.3);
        C.poleL.set(0.7, -0.4, -0.6);
        break;
      }
      case 'duelist': {
        // fencer at ease: sword-side foot leading, body turned side-on, off-hand folded behind the back
        E.pelvisX = 0.02;
        E.pelvisY = -0.035 - breathe * 0.003;
        E.pelvisZ = 0;
        E.pelvisYaw = 0.34;
        E.pelvisRoll = 0.03 * sway;
        E.pelvisPitch = 0.0;
        E.chestYaw = 0.16 + sway * 0.012;
        E.chestPitch = -0.04 + breathe * 0.006;
        E.chestRoll = -0.03;
        E.headYaw = -0.42 + look * 0.3;
        E.headPitch = -0.02;
        E.headRoll = 0;
        feet(E, 0.15, -0.2, 0.85, -0.1, 0.2, -0.05);
        E.handR.set(-0.34, 0.1, 0.28);
        E.poleR.set(-0.5, -0.2, -1);
        E.swordF.set(-0.1, -0.74, 0.66);
        E.handL.set(0.2, 0.06, -0.16);
        E.poleL.set(0.5, -0.2, -1);
        // en garde: long line, point at the opponent's throat, rear arm curled back
        C.pelvisX = 0;
        C.pelvisY = -0.15;
        C.pelvisZ = 0;
        C.pelvisYaw = 0.5;
        C.pelvisRoll = 0;
        C.pelvisPitch = 0.02;
        C.chestYaw = 0.6;
        C.chestPitch = 0.04;
        C.chestRoll = 0;
        C.headYaw = -0.85;
        C.headPitch = -0.02;
        feet(C, 0.3, -0.42, 1.2, -0.12, 0.42, 0.05);
        C.handR.set(-0.2, 0.5 + breathe * 0.006, 0.6);
        C.poleR.set(-0.5, -0.3, -1);
        C.swordF.set(-0.1, 0.1, 1);
        C.swordUp.set(0, 1, 0);
        C.handL.set(0.34, 0.32, -0.2);
        C.poleL.set(0.8, 0.2, -0.4);
        break;
      }
      case 'knight': {
        // at ease: sword point-down in front, both gauntlets on the hilt, chest out
        E.pelvisX = 0;
        E.pelvisY = -0.03 - breathe * 0.003;
        E.pelvisZ = 0;
        E.pelvisYaw = 0.06 * sway2;
        E.pelvisRoll = 0;
        E.pelvisPitch = 0;
        E.chestYaw = 0;
        E.chestPitch = -0.05 + breathe * 0.006;
        E.chestRoll = 0;
        E.headYaw = look * 0.35;
        E.headPitch = -0.04;
        E.headRoll = 0;
        feet(E, 0.21, 0.05, 0.22, -0.21, -0.05, -0.22);
        E.handR.set(-0.05, 0.2 + breathe * 0.004, 0.36);
        E.poleR.set(-0.9, -0.3, -0.4);
        E.poleL.set(0.9, -0.3, -0.4);
        E.swordF.set(0, -1, 0.12);
        E.swordUp.set(0, 0, 1);
        E.twoHand = 1;
        // high guard: blade up over the shoulder, off-hand forward as a parry
        C.pelvisX = -0.02;
        C.pelvisY = -0.14;
        C.pelvisZ = 0;
        C.pelvisYaw = 0.26;
        C.pelvisRoll = 0.02;
        C.pelvisPitch = 0.04;
        C.chestYaw = 0.32;
        C.chestPitch = 0.07;
        C.chestRoll = 0;
        C.headYaw = -0.45;
        C.headPitch = -0.03;
        feet(C, 0.28, -0.26, 0.7, -0.18, 0.34, -0.05);
        C.handR.set(-0.3, 0.64 + breathe * 0.005, 0.14);
        C.poleR.set(-0.8, -0.2, -0.5);
        C.swordF.set(-0.12, 0.92, -0.36);
        C.swordUp.set(0, 0, 1);
        C.handL.set(0.16, 0.5, 0.46);
        C.poleL.set(0.7, -0.6, -0.4);
        break;
      }
      case 'civ': {
        // townsfolk: weight on the left leg, right foot forward and light, one hand on the belt
        E.pelvisX = 0.04 + sway * 0.006;
        E.pelvisY = -0.02 - breathe * 0.003;
        E.pelvisZ = 0;
        E.pelvisYaw = -0.12 + 0.04 * sway2;
        E.pelvisRoll = 0.055 + 0.015 * sway;
        E.pelvisPitch = 0.02;
        E.chestYaw = 0.06 + 0.03 * sway;
        E.chestPitch = 0.04 + breathe * 0.006;
        E.chestRoll = -0.05;
        E.headYaw = 0.06 + look * 0.4;
        E.headPitch = 0.02;
        E.headRoll = 0.03;
        feet(E, 0.15, -0.09, 0.26, -0.18, 0.11, -0.22);
        E.handR.set(-0.33, -0.03, 0.07);
        E.poleR.set(-0.3, -0.2, -1);
        E.swordF.set(0, -0.9, 0.3);
        E.handL.set(0.3, 0.1, 0.1);
        E.poleL.set(1, -0.1, -0.5);
        break;
      }
      case 'gunman': {
        // gunslinger: weight back on the right leg, gun hand low, off-hand thumbed into the belt
        E.pelvisX = -0.04 + sway * 0.006;
        E.pelvisY = -0.045 - breathe * 0.003;
        E.pelvisZ = 0;
        E.pelvisYaw = -0.24;
        E.pelvisRoll = -0.05 + 0.02 * sway;
        E.pelvisPitch = 0.02;
        E.chestYaw = 0.02;
        E.chestPitch = 0.02 + breathe * 0.006;
        E.chestRoll = 0.05;
        E.headYaw = 0.2 + look * 0.35;
        E.headPitch = 0.0;
        E.headRoll = 0.07;
        feet(E, 0.17, 0.14, 0.2, -0.2, -0.15, -0.5);
        E.handL.set(0.28, 0.1, 0.1);
        E.poleL.set(0.9, -0.1, -0.6);
        C.pelvisY = -0.14;
        C.chestYaw = 0.5;
        C.pelvisYaw = 0.35;
        C.headYaw = -0.5;
        break;
      }
      case 'shadow': {
        // coiled low, blade reversed along the forearm, eyes up from under the hood
        E.pelvisX = -0.03;
        E.pelvisY = -0.16 - breathe * 0.004;
        E.pelvisZ = 0;
        E.pelvisPitch = 0.1;
        E.pelvisYaw = -0.2;
        E.pelvisRoll = -0.04;
        E.chestPitch = 0.2;
        E.chestYaw = 0.06;
        E.chestRoll = 0.04;
        E.headYaw = 0.14 + look * 0.3;
        E.headPitch = -0.18;
        feet(E, 0.22, 0.14, 0.3, -0.24, -0.16, -0.5);
        E.handR.set(-0.4, 0.1, 0.08);
        E.swordF.set(-0.2, -0.3, -0.93);
        E.handL.set(0.28, 0.05, 0.12);
        C.pelvisY = -0.3;
        C.pelvisYaw = 0.35;
        C.chestYaw = 0.5;
        C.chestPitch = 0.28;
        C.headYaw = -0.5;
        C.headPitch = -0.2;
        feet(C, 0.32, -0.32, 0.9, -0.15, 0.42, -0.1);
        C.handR.set(-0.3, 0.12, 0.2);
        C.swordF.set(-0.25, -0.15, -0.96);
        C.swordUp.set(0, 1, 0);
        C.handL.set(0.3, 0.05, 0.12);
        C.poleL.set(0.6, -0.2, -0.6);
        break;
      }
      case 'tyrant': {
        // lord at rest: greatsword planted point-down between his feet, both hands on the pommel, chin high
        E.pelvisX = 0;
        E.pelvisY = -0.02 - breathe * 0.003;
        E.pelvisZ = 0;
        E.pelvisYaw = 0.05 * sway2;
        E.pelvisRoll = 0;
        E.pelvisPitch = -0.02;
        E.chestYaw = 0.05 * sway;
        E.chestPitch = -0.08 + breathe * 0.005;
        E.chestRoll = 0;
        E.headYaw = look * 0.25;
        E.headPitch = -0.1;
        E.headRoll = 0;
        feet(E, 0.3, 0.04, 0.26, -0.3, -0.08, -0.26);
        E.handR.set(-0.05, 0.22 + breathe * 0.004, 0.38);
        E.poleR.set(-0.9, -0.3, -0.4);
        E.poleL.set(0.9, -0.3, -0.4);
        E.swordF.set(0, -1, 0.1);
        E.swordUp.set(0, 0, 1);
        E.twoHand = 1;
        // battle: wide and low, blade levelled at the challenger
        C.pelvisX = 0;
        C.pelvisY = -0.2;
        C.pelvisZ = 0;
        C.pelvisYaw = 0.2;
        C.pelvisRoll = 0;
        C.pelvisPitch = 0.05;
        C.chestYaw = 0.3;
        C.chestPitch = 0.1;
        C.chestRoll = 0;
        C.headYaw = -0.4;
        C.headPitch = -0.05;
        feet(C, 0.34, -0.24, 0.7, -0.26, 0.32, -0.2);
        break;
      }
      default:
        break;
    }
  }

  /** How the weapon itself is held in the two idle stances (applies to the hero and to every enemy persona). */
  private weaponStance(E: Pose, C: Pose, breathe: number): void {
    if (this.swordKind === 'pole') {
      // at ease: upright at the right side like a walking staff, held clear of the shoulder
      E.swordF.set(0.03, 0.985, -0.17);
      E.swordUp.set(0, 0, 1);
      E.handR.set(-0.53, 0.22, 0.14);
      E.poleR.set(-0.9, -0.2, -0.5);
      E.twoHand = 0;
      E.leftOnRope = 0;
      // ready: side-on with the left side leading, rear hand at the waist, lead hand in front of the left shoulder,
      // the point at the foe
      C.pelvisYaw = -0.42;
      C.pelvisY = -0.19 - breathe * 0.004;
      C.chestYaw = -0.8;
      C.chestPitch = 0.08 + breathe * 0.01;
      C.chestRoll = 0;
      C.headYaw = 0.74;
      C.headPitch = -0.05;
      C.footL.x = 0.18;
      C.footL.z = 0.32;
      C.footL.yaw = 0.12;
      C.footL.lift = 0;
      C.footL.pitch = 0;
      C.footR.x = -0.24;
      C.footR.z = -0.32;
      C.footR.yaw = -0.95;
      C.footR.lift = 0;
      C.footR.pitch = 0;
      this.poleHold(C, -0.36, 0.2 + breathe * 0.006, 0.12, 0.94, 0.12, 0.44);
      if (this.staff) {
        // a caster stands square with the staff planted upright in front, both hands on it
        C.pelvisYaw = -0.15;
        C.pelvisY = -0.1 - breathe * 0.004;
        C.chestYaw = -0.3;
        C.headYaw = 0.28;
        C.footL.z = 0.2;
        C.footR.z = -0.2;
        C.footR.yaw = -0.5;
        this.poleHold(C, -0.06, 0.26 + breathe * 0.006, 0.34, 0.35, 1.35, 0.36);
      }
    }
    if (this.fists) {
      // relaxed fists at the hips, knuckles forward; boxer's guard when ready
      E.swordF.set(0.02, -0.25, 0.97);
      E.swordUp.set(0, 1, 0);
      E.leftOnRope = 0;
      C.handR.set(-0.2, 0.62 + breathe * 0.006, 0.42);
      C.handL.set(0.2, 0.6 + breathe * 0.006, 0.4);
      C.poleR.set(-0.6, -0.3, -1);
      C.poleL.set(0.6, -0.3, -1);
      C.swordF.set(-0.05, 0.12, 1);
      C.swordUp.set(0, 1, 0);
      C.twoHand = 0;
    }
  }

  // =========================================================================================
  // Pose: locomotion (walk / jog / run / sprint)
  // =========================================================================================
  private poseGait(P: Pose, inp: RoninInput): void {
    const g = this.gp;
    const s = this.sEq;
    const ph = this.phase;
    const runW = this.isHero ? sstep(.58, .95, this.speedSm) : sstep(0.35, 0.7, s);
    const midL = ph - Math.PI * g.D; // left foot mid-stance reference
    // Contact -> compression -> passing -> push-off. The run compresses a
    // little earlier and has a sharper rise than the walk's even transfer.
    const cm = -Math.sin(2 * ph + .32 * runW);
    const gun = this.gunBlend;

    // --- pelvis kinematics ---
    P.pelvisY = -g.knee + g.bounce * cm * (1 + .22 * runW);
    P.pelvisX = g.sway * Math.cos(midL) + 0.01;
    P.pelvisZ = 0;
    P.pelvisYaw = -g.hipYaw * Math.cos(ph) + 0.03;
    P.pelvisRoll = g.roll * Math.cos(midL) - 0.012;
    P.pelvisPitch = 0.02 + g.lean * 0.32 + .035 * runW;

    // --- spine: counter-torsion, forward lean, turning lean ---
    const leanTurn = clamp(this.yawRate * 0.012 * (0.4 + s), -0.12, 0.12);
    P.chestYaw = g.twist * Math.cos(ph - .14) + 0.04;
    P.chestPitch = g.lean + .08 * runW + 0.025 * Math.sin(2 * ph + .8) * (0.3 + s);
    P.chestRoll = 0.02 - 0.045 * Math.cos(midL - .18) - leanTurn - clamp(this.aLX * 0.0012, -0.05, 0.05);

    // --- head: stabilised against the chest, looks ahead ---
    P.headYaw = -P.chestYaw * 0.75;
    P.headPitch = -P.chestPitch * 0.7 + 0.02;
    P.headRoll = -P.chestRoll * 0.5;
    P.air = 0;
    P.flip = P.spin = P.tilt = P.lift = 0;

    // --- feet ---
    this.gaitFoot(P.footL, ph, g, 1);
    this.gaitFoot(P.footR, ph + Math.PI, g, -1);

    // --- arms ---
    // free (left) arm swings opposite to the left leg, elbow progressively pumped as speed rises
    const swingL = -g.arm * (1 + .28 * runW) * Math.cos(ph - 0.24);
    const reach = lerp(0.57, 0.38, Math.max(g.elbow, .8 * runW));
    P.handL.set(
      RN.shoulderX + 0.045 - 0.03 * Math.max(0, Math.sin(swingL)) * g.elbow,
      RN.shoulderY - reach * Math.cos(swingL) + 0.09 * runW * Math.max(0, Math.sin(swingL)),
      reach * Math.sin(swingL) + 0.02
    );
    P.poleL.set(0.5, -0.45, -1);

    // sword arm: carried low at the hip with the blade trailing behind the right leg; the arm's own swing is damped,
    // the hand drops a little on every footfall and the blade's inertia (spring) does the rest
    const swingR = -g.arm * (0.48 + 0.20 * runW) * Math.cos(ph + Math.PI - 0.35);
    const drop = 0.035 * (0.4 + s * 0.5) * (0.5 + 0.5 * Math.cos(2 * (ph - Math.PI * g.D)));
    P.handR.set(-0.4 - 0.02 * g.elbow, 0.2 - drop - 0.035 * s, 0.1 - 0.07 * s + 0.38 * Math.sin(swingR));
    P.poleR.set(-0.5, -0.4, -1);
    P.swordF.set(
      -0.3 + 0.13 * (0.4 + s) * Math.sin(ph + 0.6),
      -0.38 - 0.05 * runW + 0.07 * (0.4 + s) * Math.cos(2 * (ph - Math.PI * g.D) + 0.5),
      -0.87
    );
    P.swordUp.set(0, 1, 0.1);
    P.carry = 1;
    P.twoHand = 0;
    P.leftOnRope = 0;
    P.fkR = null;
    P.fkL = null;
    if (this.persona !== 'ronin' && this.persona !== 'shadow') {
      // drawn weapon held out in front, point angled to the ground, free hand swinging naturally
      P.handR.set(-0.38, 0.14 - drop, 0.22 + 0.1 * Math.sin(swingR));
      P.swordF.set(-0.08 + 0.1 * Math.sin(ph + 0.6) * (0.4 + s), -0.6 + 0.05 * Math.cos(2 * (ph - Math.PI * g.D) + 0.5), 0.8);
    }

    if (this.isHero && this.rig.heroClass === 'celestial' && this.light) {
      // Unarmed/light gait: relaxed arms counter-swing against the opposite
      // leg, with a little more elbow bend at a run. No sword carry or
      // one-sided locked wrist. Targets remain outside the breastplate.
      const run = sstep(.55, .95, this.speedSm);
      // An upright, measured stride with quieter torso rotation than a
      // swordsman; feet still use the contact/flight solver and ground lock.
      P.pelvisYaw *= .8; P.pelvisRoll *= .8;
      P.chestYaw *= .75; P.chestRoll *= .8; P.chestPitch *= .86;
      P.headYaw = -P.chestYaw * .7; P.headPitch = -P.chestPitch * .65;
      P.footL.x += .015; P.footR.x -= .015;
      const swing = Math.cos(ph - .12);
      const amplitude = .16 + .10 * run;
      const height = .08 + .10 * run;
      P.handL.set(.43, height + .045 * run * Math.max(0, -swing), .10 - amplitude * swing);
      P.handR.set(-.43, height + .045 * run * Math.max(0, swing), .10 + amplitude * swing);
      P.poleL.set(.85, -.30, -.7); P.poleR.set(-.85, -.30, -.7);
      P.swordF.set(0, .12, 1); P.swordUp.set(0, 1, 0);
      P.carry = 1; P.twoHand = P.shaft = P.leftOnRope = 0;
    }

    if (this.swordKind === 'pole') {
      // at the trail: the head forward and up beside the right shoulder, levelling toward the charge as the pace rises
      P.swordF.set(0.03 + 0.03 * Math.sin(ph + 0.6), 0.8 - 0.34 * runW, 0.6 + 0.3 * runW);
      P.swordUp.set(0, 1, 0);
      P.handR.set(-0.52, 0.28 - drop, 0.13 - 0.05 * s);
      P.poleR.set(-0.9, -0.2, -0.5);
      // in a fight both hands stay on the shaft and the point stays on the target, as when standing ready
      const cb = this.staff ? 0 : this.combatBlend;
      if (cb > 0.01) {
        // side-on like the ready stance, so the lead hand can reach the shaft
        P.chestYaw -= 0.75 * cb;
        P.pelvisYaw -= 0.38 * cb;
        P.headYaw += 0.56 * cb;
        P.handR.lerp(_poleDir.set(-0.36, 0.2, 0.12), cb);
        const ahead = -P.chestYaw + 0.14;
        P.swordF.lerp(_poleDir.set(Math.sin(ahead) * 0.993, 0.12, Math.cos(ahead) * 0.993), cb).normalize();
        P.handL.copy(P.handR).addScaledVector(P.swordF, 0.44);
        P.twoHand = cb;
        P.shaft = cb;
      }
    }
    if (this.fists) {
      // fists swing with the stride, knuckles forward
      P.swordF.set(0.0, -0.3, 0.95);
      P.swordUp.set(0, 1, 0);
      P.handR.set(-0.36, 0.2 - drop, 0.12 + 0.1 * Math.sin(swingR * 3));
    }
    if (gun > 0.001) {
      const gw = gun;
      _v1.set(-0.3, 0.3 - drop * 0.5, 0.3 + 0.08 * Math.sin(swingR));
      P.handR.lerp(_v1, gw);
      _v2.set(0.0, -0.32, 1);
      P.swordF.lerp(_v2, gw);
    }
    void inp;
  }

  /** Foot trajectory (stance sweep + Hermite swing with heel-kick, toe-off and heel-strike pitch). */
  private gaitFoot(out: FootTarget, phaseRad: number, g: GaitParams, side: 1 | -1): void {
    let p = (phaseRad / TAU) % 1;
    if (p < 0) p += 1;
    const D = g.D;
    const S = g.S;
    const run = this.isHero ? sstep(.58, .95, this.speedSm) : sstep(.35, .7, this.sEq);
    const zc = -0.03 - 0.03 * sstep(0.3, 1.0, this.sEq);
    out.x = side * (0.15 - 0.032 * sstep(0.5, 1.2, this.sEq));
    out.yaw = side * 0.1;
    if (p < D) {
      const u = p / D;
      out.z = zc + S * (1 - 2 * u);
      out.pitch = lerp(-.30, -.12, run) * (1 - sstep(0, 0.28, u)) + lerp(.48, .68, run) * sstep(0.58, 1.0, u);
      out.lift = Math.max(0, out.pitch) * 0.11;
    } else {
      const u = (p - D) / (1 - D);
      const m = (-2 * S * (1 - D)) / D;
      const u2 = u * u;
      const u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1;
      const h10 = u3 - 2 * u2 + u;
      const h01 = -2 * u3 + 3 * u2;
      const h11 = u3 - u2;
      out.z = zc + h00 * -S + h10 * m + h01 * S + h11 * m;
      // Stronger recovery folds the knee during a run; the foot comes back
      // under the hip before reaching to the next contact.
      out.lift = (g.lift + .09 * run) * Math.sin(Math.PI * Math.pow(u, .82)) + Math.max(0, 0.55 * (1 - sstep(0, 0.25, u))) * 0.11;
      out.pitch = lerp(lerp(.48, .72, run), lerp(-.3, -.12, run), sstep(0.0, 0.85, u));
    }
  }

  // =========================================================================================
  // crouch / air / mounted modifiers
  // =========================================================================================
  private applyCrouch(P: Pose, inp: RoninInput): void {
    const c = inp.crouchBlend;
    if (c < 0.001) return;
    // Lower the hips over two planted, staggered feet. The IK pose owns body height for these rigs.
    P.pelvisY -= 0.24 * c;
    P.pelvisZ -= 0.06 * c;
    P.chestPitch += 0.22 * c;
    P.headPitch -= 0.16 * c;
    P.pelvisPitch += 0.07 * c;
    P.footL.x = lerp(P.footL.x, 0.25, 0.55 * c);
    P.footR.x = lerp(P.footR.x, -0.25, 0.55 * c);
    P.footL.z += 0.07 * c;
    P.footR.z -= 0.06 * c;
    const creep = Math.sin(this.phase) * this.gaitW * c;
    P.chestRoll += creep * 0.025;
    P.headRoll -= creep * 0.015;
    P.handR.z += 0.1 * c;
    P.handR.y += 0.08 * c;
    P.handL.z += 0.08 * c;
    P.leftOnRope *= 1 - c;
    if (this.swordKind === 'sword') {
      P.swordF.y += 0.26 * c;
      P.swordF.z += 0.1 * c;
    }
  }

  private applyAir(P: Pose, inp: RoninInput): void {
    const a = this.airBlend;
    if (a < 0.002) return;
    const rising = this.vY > 0 ? 1 : 0;
    P.footL.z = lerp(P.footL.z, 0.2 + 0.12 * (1 - rising), a);
    P.footR.z = lerp(P.footR.z, -0.14 + 0.1 * (1 - rising), a);
    P.footL.lift = lerp(P.footL.lift, 0.2 * rising + 0.06, a);
    P.footR.lift = lerp(P.footR.lift, 0.28 * rising + 0.1, a);
    P.footL.pitch = lerp(P.footL.pitch, 0.3, a);
    P.footR.pitch = lerp(P.footR.pitch, 0.5, a);
    P.pelvisY = lerp(P.pelvisY, 0, a);
    P.chestPitch = lerp(P.chestPitch, 0.05, a);
    P.handR.x = lerp(P.handR.x, -0.55, a);
    P.handR.y = lerp(P.handR.y, 0.3, a);
    P.handL.x = lerp(P.handL.x, 0.58, a);
    P.handL.y = lerp(P.handL.y, 0.32, a);
    P.handL.z = lerp(P.handL.z, 0.05, a);
    P.air = Math.max(P.air, a);
    void inp;
  }

  private poseMounted(P: Pose, inp: RoninInput): void {
    const s = this.speedSm;
    this.phase += TAU * (0.6 + s * 1.2) * 0 * 0;
    const bounce = s > 0.05 ? Math.abs(Math.sin(this.t * (4 + s * 7))) * 0.06 : 0;
    P.pelvisX = 0;
    // the game parks the rig root at the beast's saddle height: drop the pelvis so he sits ON the back with his legs astride
    // (standing pelvis height 0.97 -> ~0.16 above the root)
    P.pelvisY = bounce - (RN.hipH - 0.16);
    P.pelvisZ = 0;
    P.pelvisYaw = 0;
    P.pelvisRoll = 0;
    P.pelvisPitch = 0;
    P.chestYaw = 0;
    P.chestPitch = s * 0.18 + inp.flinchPitch;
    P.chestRoll = 0;
    P.headYaw = 0;
    P.headPitch = -0.05;
    P.headRoll = 0;
    P.air = 1;
    P.flip = P.spin = P.tilt = P.lift = 0;
    // legs astride: handled directly in applyPose (FK)
    P.footL.z = 0.1;
    P.footR.z = 0.1;
    P.handL.set(0.3, 0.2, 0.42);
    P.handR.set(-0.3, 0.26, 0.4 + Math.sin(this.t * 6) * 0.02 * s);
    P.poleL.set(0.5, -0.4, -1);
    P.poleR.set(-0.5, -0.4, -1);
    P.swordF.set(-0.46, 0.28, 0.84);
    P.swordUp.set(0, 1, 0);
    if (this.swordKind === 'pole') {
      // couched: the lance rides the right flank, point forward and a little up (a staff stays upright)
      P.handR.set(-0.47, 0.3, 0.02 + Math.sin(this.t * 6) * 0.015 * s);
      P.poleR.set(-0.8, -0.2, -0.6);
      P.swordF.set(0.05, this.staff ? 0.72 : 0.2, this.staff ? 0.69 : 0.98);
    }
    // a leaping mount throws its rider up out of the saddle and forward over its neck
    const air = this.mountAir;
    if (air > 0.002) {
      P.pelvisY += 0.11 * air;
      P.pelvisZ += 0.04 * air;
      P.chestPitch += 0.26 * air;
      P.headPitch -= 0.14 * air;
      P.handL.y += 0.07 * air;
      P.handR.y += 0.05 * air;
    }
    P.carry = 1;
    P.twoHand = 0;
    P.leftOnRope = 0;
    P.fkL = null;
    P.fkR = null;
  }

  /**
   * Both hands on a polearm. The rear (right) hand goes to (rx, ry, rz) in the chest frame; the shaft points `ang`
   * radians around the chest's vertical (0 = straight ahead of the chest, + = toward its left) and `tilt` up, and the
   * lead (left) hand holds it `s` metres up the shaft. Both targets are within the arms' reach by construction, so
   * the weapon always passes through both fists.
   */
  private poleHold(A: Pose, rx: number, ry: number, rz: number, ang: number, tilt: number, s: number): void {
    const c = Math.cos(tilt);
    _poleDir.set(Math.sin(ang) * c, Math.sin(tilt), Math.cos(ang) * c);
    A.handR.set(rx, ry, rz);
    A.swordF.copy(_poleDir);
    A.handL.copy(A.handR).addScaledVector(_poleDir, s);
    A.twoHand = 1;
    A.shaft = 1;
    A.carry = 1;
    A.leftOnRope = 0;
    A.poleR.set(-0.8, -0.1, -0.6);
    A.poleL.set(0.7, -0.5, -0.3);
    A.swordUp.set(0, 1, 0);
    // scythe guard: the crescent hooks out toward the enemy
    if (this.scythe) A.swordUp.set(0.05, -0.64, 0.77);
  }

  /**
   * Polearm moves (spear, lance, halberd, scythe): the same action names as the sword cuts, but the shaft stays in
   * both hands and the body turns to swing it. Hands are in the chest frame (x: the chest's left, y: up, z: forward).
   */
  private poleAction(A: Pose, type: string, u: number, inp: RoninInput): void {
    A.carry = 1;
    A.leftOnRope = 0;
    A.swordUp.set(0, 1, 0);
    A.twoHand = 1;
    A.shaft = 1;
    A.poleR.set(-0.8, -0.1, -0.6);
    A.poleL.set(0.7, -0.5, -0.3);
    /** the shaft's angle in the chest frame that points it at a foe straight ahead of the character */
    const ahead = (extra = 0): number => -A.chestYaw + 0.14 + extra;
    switch (type) {
      case 'spear_jab':
      case 'spear_heavy':
      case 'spear_flurry': {
        const heavy = type === 'spear_heavy';
        const slots = type === 'spear_flurry' ? [.32, .51, .70] : [.46];
        let jab = 0;
        for (const hit of slots) jab = Math.max(jab, Math.sin(Math.PI * seg(u, hit - .14, hit + .12)) * (u >= hit - .14 && u <= hit + .12 ? 1 : 0));
        const wind = ease(seg(u, 0, .18));
        A.pelvisYaw = -.32 + .07 * jab; A.chestYaw = -.52 + .08 * jab;
        A.headYaw = -A.chestYaw * .88; A.headPitch = -.05;
        A.pelvisY = -.14 - .10 * jab; A.pelvisZ = -.04 * wind + .16 * jab;
        A.chestPitch = .04 + (heavy ? .20 : .13) * jab;
        A.footL.x = .20; A.footL.z = .28 + .20 * jab; A.footL.yaw = .12;
        A.footR.x = -.24; A.footR.z = -.30; A.footR.yaw = -.65;
        this.poleHold(A, -.31 + .12 * jab, .30 + .04 * jab, .12 + .28 * jab, ahead(), .03, .40);
        break;
      }
      case 'thrust': {
        // the rear hand draws back to the flank, then drives the shaft through the lead hand as the body lunges
        const wind = ease(seg(u, 0, 0.3));
        const st = ease(seg(u, 0.3, 0.44));
        A.pelvisYaw = lerp(-0.45, -0.3, st);
        A.chestYaw = lerp(-0.8, -0.65, st);
        A.chestPitch = lerp(-0.05 * wind, 0.22, st);
        A.pelvisZ = lerp(-0.08 * wind, 0.24, st);
        A.pelvisY = lerp(-0.12 * wind, -0.25, st);
        A.headYaw = -A.chestYaw * 0.9;
        A.headPitch = -0.05;
        A.footL.x = 0.16;
        A.footL.z = lerp(0.3, 0.64, st);
        A.footL.yaw = 0.15;
        A.footR.x = -0.22;
        A.footR.z = lerp(-0.32, -0.5, st);
        A.footR.yaw = -0.95;
        A.footR.pitch = 0.3 * st;
        this.poleHold(A, lerp(-0.4, -0.12, st), lerp(0.22, 0.4, st), lerp(0.06, 0.3, st), ahead(), lerp(0.1, 0.03, st), lerp(0.44, 0.26, st));
        break;
      }
      case 'slash':
      case 'slash_h':
      case 'slash_up':
      case 'heavy_slash': {
        const k = POLE_CUTS[type];
        // the heavy shaft is swung a little earlier than a sword cut so that it is crossing the target on the impact frame
        let swing: number;
        if (u < 0.2) swing = -Math.sin((u / 0.2) * (Math.PI / 2));
        else swing = -1 + 2 * (1 - Math.pow(1 - Math.min(1, (u - 0.2) / 0.4), 3));
        const w = (swing + 1) * 0.5; // 0 wound up .. 1 through the cut
        const wind = Math.max(0, -swing);
        const strike = Math.max(0, swing);
        // the left side keeps leading: the lead foot steps in and the rear foot pivots
        A.footL.x = 0.18;
        A.footL.z = lerp(0.3, 0.5, w);
        A.footL.yaw = 0.15;
        A.footR.x = -0.24;
        A.footR.z = lerp(-0.32, -0.36, w);
        A.footR.yaw = lerp(-0.95, -0.6, w);
        A.footR.pitch = 0.3 * strike;
        A.pelvisZ = lerp(-0.04 * wind, 0.14, w);
        A.headPitch = -0.04;
        A.pelvisYaw = lerp(k.yaw0, k.yaw1, w) * 0.45;
        A.chestYaw = lerp(k.yaw0, k.yaw1, w);
        A.headYaw = -A.chestYaw * 0.85;
        A.chestPitch = -0.12 * wind + k.pitch * strike;
        A.pelvisY = -0.08 - k.drop * strike;
        this.poleHold(A, lerp(k.r0[0], k.r1[0], w), lerp(k.r0[1], k.r1[1], w), lerp(k.r0[2], k.r1[2], w), lerp(k.a0, k.a1, w), lerp(k.t0, k.t1, w), lerp(k.s0, k.s1, w));
        break;
      }
      case 'jump_slash': {
        // coil -> leap with the shaft raised overhead -> brought down through the target -> landing crouch
        const coil = ease(seg(u, 0, 0.2)) * (1 - ease(seg(u, 0.2, 0.27)));
        const lf = seg(u, 0.2, 0.62);
        const arc = Math.sin(Math.PI * lf);
        const air = u > 0.2 && u < 0.6 ? 1 : 0;
        const land = ease(seg(u, 0.6, 0.68)) * (1 - ease(seg(u, 0.72, 0.95)));
        const strike = ease(seg(u, 0.5, 0.6));
        const raise = ease(seg(u, 0.2, 0.36)) * (1 - strike);
        A.lift = 1.2 * arc * (u < 0.62 ? 1 : 0);
        A.air = air;
        A.pelvisY = -0.3 * coil - 0.24 * land;
        A.chestPitch = 0.22 * coil - 0.2 * raise + 0.45 * strike * (1 - land) + 0.2 * land;
        A.chestYaw = lerp(-0.9, -0.7, strike);
        A.pelvisYaw = lerp(-0.4, -0.3, strike);
        A.headPitch = -0.2 * raise;
        A.headYaw = -A.chestYaw * 0.85;
        this.poleHold(A, -0.1 - 0.02 * raise, 0.3 + 0.1 * strike, 0.32 + 0.02 * raise - 0.02 * strike, 0.9, lerp(lerp(0.5, 1.25, raise), -0.16, strike), lerp(lerp(0.36, 0.42, raise), 0.3, strike));
        A.footL.lift = A.lift * 0.95 + 0.18 * air;
        A.footR.lift = A.lift * 0.95 + 0.26 * air;
        A.footL.z = lerp(-0.1, 0.12, air);
        A.footR.z = lerp(0.14, -0.06, air);
        A.footL.pitch = 0.5 * air;
        A.footR.pitch = 0.6 * air;
        A.footL.x = 0.2;
        A.footR.x = -0.2;
        break;
      }
      case 'spin_slash': {
        // whirlwind: two full turns with the shaft held out level at shoulder height, hopping off the ground
        const sp = seg(u, 0.16, 0.84);
        const hop = Math.sin(Math.PI * sp);
        A.spin = TAU * 2 * (sp * 0.82 + 0.18 * ease(sp));
        A.lift = 0.16 * hop;
        A.air = sp > 0.05 && sp < 0.95 ? 0.6 : 0;
        A.pelvisY = -0.14 * (1 - hop);
        A.chestPitch = 0.08;
        A.chestRoll = -0.14 * hop;
        A.chestYaw = 0;
        this.poleHold(A, -0.12, 0.46, 0.3, 0.9, 0.02, 0.36);
        A.footL.lift = 0.16 * hop + 0.05 * sstep(0.1, 0.5, hop);
        A.footR.lift = 0.16 * hop + 0.09 * sstep(0.1, 0.5, hop);
        A.footL.x = 0.2;
        A.footR.x = -0.2;
        A.footL.z = -0.06;
        A.footR.z = 0.08;
        break;
      }
      case 'cast': {
        // a staff is swept up across the body, both hands on it, its head thrust high toward the target
        const lift = Math.sin(u * Math.PI);
        A.pelvisY = 0.06 * lift - 0.04;
        A.pelvisYaw = -0.15;
        A.chestYaw = lerp(-0.3, 0, lift);
        A.chestPitch = -0.16 * lift;
        A.headYaw = -A.chestYaw * 0.9;
        A.headPitch = -0.1 * lift;
        this.poleHold(A, -0.14, 0.3 + 0.2 * lift, 0.3 + 0.05 * lift, 0.9, 0.9 + 0.15 * lift, 0.4);
        A.footL.lift = 0.1 * lift;
        A.footR.lift = 0.1 * lift;
        A.air = lift * 0.4;
        break;
      }
      case 'guard': {
        // the shaft held across the body at chest height, head out to the left
        const brace = Math.sin(Math.min(1, u * 3) * (Math.PI / 2));
        A.pelvisY = -0.14 * brace - 0.04;
        A.chestYaw = 0.12 * brace;
        A.chestPitch = 0.08 * brace + inp.flinchPitch;
        A.headYaw = -0.1;
        this.poleHold(A, -0.3, 0.36, 0.32, 1.45, 0.3, 0.5);
        A.footL.x = 0.26;
        A.footL.z = -0.2;
        A.footR.x = -0.2;
        A.footR.z = 0.2;
        break;
      }
      case 'windup': {
        // telegraphed attack: the point drawn back along the flank, weight sunk onto the rear leg, trembling with held power
        const w = ease(seg(u, 0, 0.32));
        const tr = Math.sin(u * 70) * 0.008 * w;
        A.pelvisY = lerp(A.pelvisY, -0.2, w);
        A.chestYaw = lerp(A.chestYaw, -0.8, w);
        A.pelvisYaw = lerp(A.pelvisYaw, -0.42, w);
        A.headYaw = lerp(A.headYaw, 0.74, w);
        A.chestPitch = lerp(A.chestPitch, 0.04, w);
        this.poleHold(A, lerp(-0.36, -0.42, w) + tr, lerp(0.2, 0.26, w), lerp(0.12, 0.06, w), ahead(), 0.22, 0.44);
        A.footR.z = lerp(A.footR.z, 0.12, w);
        A.footL.z = lerp(A.footL.z, -0.34, w);
        break;
      }
      default:
        break;
    }
  }

  /** small polearm corrections to the shared (sword) action poses */
  private poleFinish(A: Pose, type: string): void {
    if (type === 'dodge') {
      // the shaft trails level behind the hip through the dash
      A.swordF.set(-0.12, 0.1, -0.99);
      A.swordUp.set(0, 1, 0);
      A.twoHand = 0;
    } else if (type === 'interact' || type === 'talk') {
      // planted upright like a staff while the free hand does the work
      A.swordF.set(0.04, 0.99, 0.1);
      A.swordUp.set(0, 0, 1);
      A.twoHand = 0;
    }
  }

  // =========================================================================================
  // Actions: attacks, guard, dodge, cast ... built on the same IK targets
  // =========================================================================================
  /** staggering hit -> knees buckle -> topple backwards and lie sprawled (held by deathHold) */
  private deathPose(A: Pose, u: number): void {
    const recoil = Math.sin(Math.PI * Math.min(1, u / 0.3)) * (1 - ease(seg(u, 0.3, 0.5)));
    const kneel = ease(seg(u, 0.16, 0.52));
    const fall = ease(seg(u, 0.48, 0.97));
    A.chestPitch = -0.3 * recoil + 0.42 * kneel * (1 - fall);
    A.headPitch = -0.3 * recoil + 0.3 * kneel * (1 - fall);
    A.pelvisZ = -0.1 * recoil;
    A.pelvisY = -0.5 * kneel * (1 - fall);
    A.handR.set(lerp(A.handR.x, -0.4, kneel), lerp(A.handR.y, -0.05, kneel), lerp(A.handR.z, 0.15, kneel));
    A.handL.set(lerp(A.handL.x, 0.38, kneel), lerp(A.handL.y, 0.0, kneel), lerp(A.handL.z, 0.1, kneel));
    A.swordF.set(0, -0.95, 0.3);
    A.swordUp.set(0, 1, 0);
    A.carry = 1;
    A.twoHand = 0;
    A.leftOnRope = 0;
    // topple backwards about the hips (the hip centre drops from 1.03 m to ~0.2 m)
    A.flip = -1.5 * fall;
    A.lift = -0.82 * fall;
    A.air = fall > 0.04 ? 1 : A.air;
    A.footL.z = lerp(A.footL.z, 0.74, fall);
    A.footR.z = lerp(A.footR.z, 0.86, fall);
    A.footL.x = lerp(A.footL.x, 0.2, fall);
    A.footR.x = lerp(A.footR.x, -0.26, fall);
    A.footL.lift = lerp(A.footL.lift, 0.1, fall);
    A.footR.lift = lerp(A.footR.lift, 0.09, fall);
    A.footL.pitch = lerp(A.footL.pitch, 0.5, fall);
    A.footR.pitch = lerp(A.footR.pitch, 0.4, fall);
    A.footL.yaw = lerp(A.footL.yaw, 0.15, fall);
    A.footR.yaw = lerp(A.footR.yaw, -0.2, fall);
    // arms flung wide
    A.handR.x = lerp(A.handR.x, -0.62, fall);
    A.handR.y = lerp(A.handR.y, 0.12, fall);
    A.handR.z = lerp(A.handR.z, -0.12, fall);
    A.handL.x = lerp(A.handL.x, 0.62, fall);
    A.handL.y = lerp(A.handL.y, 0.16, fall);
    A.handL.z = lerp(A.handL.z, -0.1, fall);
    A.poleR.set(-0.8, 0.2, -0.3);
    A.poleL.set(0.8, 0.2, -0.3);
    A.headYaw = 0.3 * fall;
  }

  /** Overdrive ultimate: pose block + the rig-side extras (sheathed blade pinned to the saya, saya brought across the belly) */
  private ultAction(A: Pose, id: UltId, u: number): void {
    const X = this.ultX;
    ultPose(id, u, A as unknown as UltPoseTarget, this.t, X);
    // while the eyes burn the hero lifts his chin and glares over the rolled collar (a crouch would bury the eyes in it)
    const glare = Math.min(1, this.rig.eyeGlowK * 1.6);
    if (glare > 0.001) A.headPitch -= (0.3 + Math.max(0, A.chestPitch) * 0.9) * glare;
    this.snapNow = X.snap;
    if (X.hideWeapon !== this.ultHidden) {
      this.ultHidden = X.hideWeapon;
      this.rig.setWeaponVisible(!X.hideWeapon);
    }
    const g = (this.model as unknown as { scabbardGroup?: THREE.Group }).scabbardGroup;
    if (id !== 'iaido' || !g) return;
    const K = X.scabbardK;
    const axis = _scAx.lerpVectors(SC_REST_AXIS, SC_IAI_AXIS, K).normalize();
    g.position.lerpVectors(SC_REST_POS, SC_IAI_POS, K).addScaledVector(axis, X.pull);
    g.quaternion.setFromUnitVectors(Z_NEG, axis);
    this.scabbardMoved = true;
    if (X.grip < 0.001) return;
    // right hand on the hilt and the blade lying in the saya, whatever the crouch / twist: pelvis frame -> chest frame
    _uqP.setFromEuler(_ueP.set(A.pelvisPitch, A.pelvisYaw, A.pelvisRoll, 'XYZ'));
    _uqC.setFromEuler(_ueC.set(A.chestPitch, A.chestYaw, A.chestRoll, 'XYZ')).invert();
    const toChest = (v: THREE.Vector3, point: boolean): THREE.Vector3 => {
      v.applyQuaternion(_uqP);
      if (point) v.add(_uv4.set(0, RN.hipH, 0)).sub(_uv4.set(0, RN.hipH + RN.waistUp, 0));
      return v.applyQuaternion(_uqC);
    };
    const grip = toChest(_uv1.copy(g.position).addScaledVector(axis, -X.gripOut), true);
    const blade = toChest(_uv2.copy(axis), false);
    const upv = toChest(_uv3.set(0, 1, 0), false);
    A.handR.lerp(grip, X.grip);
    A.swordF.lerp(blade, X.grip).normalize();
    A.swordUp.lerp(upv, X.grip).normalize();
    A.carry = 1;
    // left hand holds the saya just behind the mouth
    const saya = toChest(_uv1.copy(g.position).addScaledVector(axis, 0.1), true);
    A.handL.lerp(saya, X.grip);
  }

  /** puts the weapon / scabbard back after an ultimate (also when it was interrupted) */
  private ultRestore(): void {
    if (this.ultHidden) {
      this.ultHidden = false;
      this.rig.setWeaponVisible(true);
    }
    if (this.scabbardMoved) {
      this.scabbardMoved = false;
      const g = (this.model as unknown as { scabbardGroup?: THREE.Group }).scabbardGroup;
      if (g) {
        g.position.copy(SC_REST_POS);
        g.quaternion.setFromUnitVectors(Z_NEG, SC_REST_AXIS);
      }
    }
  }

  private applyAction(P: Pose, inp: RoninInput, typeOverride?: RoninAction, uOverride?: number): void {
    const u = clamp(uOverride ?? inp.actionU, 0, 1);
    const A = this.pAct;
    copyPose(A, P);
    const type = typeOverride ?? inp.action;
    const hold = type === 'windup' || type === 'aim';
    const isUlt = type.startsWith('ult_');
    const aw = type === 'fish'
      ? sstep(0, .035, u) * (1 - sstep(.95, 1, u))
      : isUlt
      ? sstep(0, 0.035, u) * (1 - sstep(0.9, 1.0, u))
      : type === 'death'
      ? sstep(0, 0.05, u)
      : type === 'dodge'
      ? sstep(0, 0.06, u) * (1 - sstep(0.88, 1.0, u))
      : hold
      ? sstep(0, 0.14, u)
      : sstep(0, 0.1, u) * (1 - sstep(0.82, 1.0, u));
    const breathe = Math.sin(this.t * 1.9);
    A.fkR = null;
    A.fkL = null;
    A.shaft = 0;

    if (this.swordKind === 'pole' && !isUlt && (POLE_ACTIONS.has(type) || (type === 'cast' && this.staff))) {
      this.poleAction(A, type, u, inp);
    } else if (isUlt) {
      this.ultAction(A, type.slice(4) as UltId, u);
    } else if (type.startsWith('boxer_')) {
      // Boxing: maintain the opposite hand at the cheek while driving each glove
      // from the shoulder. Contact peaks match CombatChoreography's impact beats.
      const pulse = (peak: number): number => ease(seg(u, peak - .12, peak)) * (1 - ease(seg(u, peak, peak + .11)));
      let left = 0, right = 0;
      if (type === 'boxer_jab') left = pulse(.43);
      else if (type === 'boxer_cross') right = pulse(.48);
      else if (type === 'boxer_hook') right = pulse(.5);
      else if (type === 'boxer_body') left = pulse(.46);
      else if (type === 'boxer_combo') { left = pulse(.36); right = pulse(.61); }
      else if (type === 'boxer_flurry') { left = Math.max(pulse(.29), pulse(.57)); right = Math.max(pulse(.43), pulse(.71)); }
      const hook = type === 'boxer_hook' ? right : 0;
      const body = type === 'boxer_body' ? left : 0;
      const step = type === 'boxer_step' ? Math.sin(Math.PI * u) : 0;
      A.pelvisY = -.12 - .08 * body - .06 * step;
      A.pelvisX = .12 * Math.sin(Math.PI * 2 * u) * step;
      A.pelvisYaw = -.12 + .25 * right - .12 * left;
      A.chestYaw = -.12 + .48 * right - .26 * left;
      A.chestPitch = .06 + .12 * right + .16 * body;
      A.headYaw = -A.chestYaw * .65; A.headPitch = -.04;
      A.handL.set(.22 - .08 * left, .61 - .23 * body, .39 + .46 * left);
      A.handR.set(-.22 + .14 * right - .13 * hook, .62 - .06 * hook, .39 + .44 * right);
      A.poleL.set(.9, -.2, -.7); A.poleR.set(-.9, -.2, -.7);
      A.swordF.set(0, .1, 1); A.swordUp.set(0, 1, 0);
      A.twoHand = 0; A.carry = 1; A.leftOnRope = 0;
      A.footL.x = .23; A.footL.z = .22 + .08 * left; A.footL.yaw = .1;
      A.footR.x = -.24; A.footR.z = -.24 + .1 * right; A.footR.yaw = -.35 + .35 * right;
    } else if (type === 'slash' || type === 'heavy_slash') {
      const heavy = type === 'heavy_slash';
      let swing: number;
      if (u < 0.28) swing = -Math.sin((u / 0.28) * (Math.PI / 2));
      else {
        const t2 = Math.min(1, (u - 0.28) / 0.52);
        swing = -1 + 2 * (1 - Math.pow(1 - t2, 3));
      }
      const w = (swing + 1) * 0.5; // 0 wind-up .. 1 strike
      const wind = Math.max(0, -swing);
      const strike = Math.max(0, swing);
      // hand path: high behind the shoulder -> sweeping low across the body (diagonal draw-cut)
      const px = lerp(-0.34, 0.1, w) + Math.sin(w * Math.PI) * -0.1;
      const py = lerp(heavy ? 1.02 : 0.9, 0.22, w * w * (3 - 2 * w)) + Math.sin(w * Math.PI) * 0.12;
      const pz = lerp(-0.1, 0.56, w) + Math.sin(w * Math.PI) * 0.1;
      A.handR.set(px, py, pz);
      A.swordF.set(lerp(-0.15, 0.3, w), lerp(0.62, -0.18, w), lerp(-0.76, 0.94, w));
      A.swordUp.set(lerp(0.2, 0.2, w), 1, 0);
      A.carry = 1;
      A.twoHand = heavy ? 1 : 0.35 + 0.0 * wind;
      A.poleR.set(-0.6, 0.2, -0.6);
      A.chestYaw = lerp(-0.62, 0.72, w) * (heavy ? 1.15 : 1);
      A.chestPitch = -0.14 * wind + (heavy ? 0.4 : 0.26) * strike;
      A.chestRoll = lerp(0.12, -0.1, w);
      A.pelvisYaw = lerp(-0.2, 0.42, w);
      A.headYaw = -A.chestYaw * 0.55;
      A.pelvisY = -0.07 - 0.06 * strike;
      A.pelvisX = 0.0;
      A.footR.z = lerp(0.1, 0.36, w);
      A.footR.x = -0.18;
      A.footR.yaw = -0.1;
      A.footL.z = lerp(-0.16, -0.3, w);
      A.footL.x = 0.24;
      A.footL.yaw = 0.7;
      A.footL.pitch = 0.35 * strike;
      if (heavy && u > 0.15 && u < 0.7) {
        const arc = Math.sin(((u - 0.15) / 0.55) * Math.PI);
        A.pelvisY += 0.26 * arc;
        A.footL.lift = 0.2 * arc;
        A.footR.lift = 0.26 * arc;
        A.footR.z = 0.2;
        A.air = arc;
      }
      A.leftOnRope = 0;
    } else if (type === 'recoil') {
      const kick = u < 0.22 ? Math.sin((u / 0.22) * (Math.PI / 2)) : Math.cos(((u - 0.22) / 0.78) * (Math.PI / 2));
      A.pelvisZ = -0.09 * kick;
      A.chestPitch = -0.2 * kick + inp.flinchPitch;
      A.chestYaw = 0.3 - 0.1 * kick;
      A.headYaw = -0.28;
      A.handR.set(-0.2, 0.58 + 0.08 * kick, 0.6 - 0.12 * kick);
      A.swordF.set(0.03, 0.12 * kick + 0.03, 1);
      A.swordUp.set(0, 1, 0);
      A.handL.set(0.07, 0.5, 0.45 - 0.08 * kick);
      A.carry = 1;
      A.leftOnRope = 0;
      A.footL.z = -0.24;
      A.footR.z = 0.26;
    } else if (type === 'guard') {
      const brace = Math.sin(Math.min(1, u * 3) * (Math.PI / 2));
      A.pelvisY = -0.12 * brace - 0.04;
      A.chestYaw = lerp(P.chestYaw, 0.38, brace);
      A.chestPitch = 0.1 * brace + inp.flinchPitch;
      A.handR.set(-0.2, 0.64, 0.42);
      A.swordF.set(0.9, 0.35, 0.28);
      A.swordUp.set(0, 0, 1);
      A.handL.set(0.14, 0.56, 0.4);
      A.twoHand = 0.0;
      A.carry = 1;
      A.leftOnRope = 0;
      A.footL.x = 0.26;
      A.footR.x = -0.2;
      A.footR.z = 0.2;
      A.footL.z = -0.2;
    } else if (type === 'light_palm' || type === 'light_palm_left' || type === 'light_volley' || type === 'light_nova') {
      // The Celestial fights with open palms, not a staff: draw back, then
      // project light, alternating hands for the volley and raising both for nova.
      const nova = type === 'light_nova', volley = type === 'light_volley';
      const charge = ease(seg(u, .06, .3));
      const thrust = ease(seg(u, .29, .46));
      const cycle = volley ? Math.sin((u - .3) * Math.PI * 8) * Math.sin(Math.PI * seg(u, .25, .82)) : 0;
      const left = type === 'light_palm_left';
      const r = nova ? thrust : left ? 0 : thrust + .25 * cycle;
      const l = nova ? thrust : left ? thrust : volley ? thrust - .25 * cycle : 0;
      A.pelvisY = -.12 - .08 * charge; A.pelvisYaw = -.2 * charge + .28 * thrust;
      A.chestYaw = -.32 * charge + .5 * thrust; A.chestPitch = .06 * charge - .12 * thrust;
      A.headYaw = -A.chestYaw * .65; A.headPitch = -.08;
      A.handR.set(-.38, .32 + .19 * r + (nova ? .18 * charge : 0), .12 + .58 * r);
      A.handL.set(.38, .38 + .15 * l + (nova ? .22 * charge : 0), .20 + .52 * l);
      A.poleR.set(-.9, -.15, -.6); A.poleL.set(.9, -.15, -.6);
      A.swordF.set(0, .1, 1); A.swordUp.set(0, 1, 0);
      A.twoHand = 0; A.carry = 1; A.leftOnRope = 0;
      A.footL.x = .3; A.footL.z = .26; A.footR.x = -.28; A.footR.z = -.25;
    } else if (type === 'fish') {
      // Wind back, flick forward, hold for five seconds, then yank and reel.
      const sec = u * 8.25;
      const back = sstep(.05, .35, sec) * (1 - sstep(.36, .85, sec));
      const yank = sstep(6, 6.22, sec) * (1 - sstep(7.3, 7.9, sec));
      const reel = sec > 6.25 ? Math.sin((sec - 6.25) * 13) * (1 - sstep(7.3, 7.9, sec)) : 0;
      A.pelvisY = -.04 - .12 * yank; A.pelvisYaw = -.12 * back + .18 * yank;
      A.chestPitch = -.18 * back - .28 * yank; A.chestYaw = -.22 * back + .24 * yank;
      A.handR.set(-.32, .4 + .38 * back + .38 * yank, .42 - .26 * back - .15 * yank);
      A.handL.set(.08 + .05 * reel, .31 + .08 * reel + .24 * yank, .39 - .12 * yank);
      A.poleR.set(-.9, -.2, -.6); A.poleL.set(.9, -.2, -.6);
      A.swordF.set(0, .42 + .48 * back + .55 * yank, 1 - 1.45 * back - .55 * yank);
      A.swordUp.set(0, 1, 0); A.carry = 1; A.twoHand = 0; A.leftOnRope = 0;
      A.footL.x = .23; A.footL.z = .24; A.footR.x = -.24; A.footR.z = -.24;
    } else if (type === 'cast') {
      const lift = Math.sin(u * Math.PI);
      A.pelvisY = 0.1 * lift - 0.02;
      A.chestPitch = -0.2 * lift;
      A.handR.set(-0.34, 0.5 + 0.55 * lift, 0.3 + 0.1 * lift);
      A.handL.set(0.34, 0.5 + 0.55 * lift, 0.3 + 0.1 * lift);
      A.swordF.set(0.0, 0.8, 0.6);
      A.swordUp.set(0, 0, 1);
      A.carry = 1;
      A.leftOnRope = 0;
      A.footL.lift = 0.1 * lift;
      A.footR.lift = 0.1 * lift;
      A.air = lift * 0.5;
    } else if (type === 'dodge') {
      // Aether-step: coil -> explosive low launch -> long stretched glide -> heel plant and skid -> rise out of it.
      // (the game moves the root ~4.8 m along +Z during the first three quarters; this is the body that rides it)
      const coil = ease(seg(u, 0, 0.13)) * (1 - ease(seg(u, 0.13, 0.26)));
      const fly = ease(seg(u, 0.1, 0.3)) * (1 - ease(seg(u, 0.56, 0.76)));
      const plant = ease(seg(u, 0.56, 0.74)) * (1 - ease(seg(u, 0.86, 1)));
      const side = inp.actionSide || 1;
      A.pelvisX = 0.02 * side * fly;
      A.pelvisY = -0.24 * coil - 0.3 * fly - 0.2 * plant;
      A.pelvisZ = 0.05 * fly - 0.06 * plant;
      A.pelvisYaw = 0.22 * fly - 0.2 * plant;
      A.pelvisPitch = 0.1 * fly;
      A.flip = 0.52 * fly + 0.1 * plant;
      A.tilt = -0.1 * side * fly;
      A.chestPitch = 0.36 * coil + 0.46 * fly + 0.26 * plant;
      A.chestYaw = 0.3 * fly - 0.25 * plant;
      A.chestRoll = 0.05 * plant;
      A.headPitch = -0.28 * coil - 0.75 * fly - 0.2 * plant;
      A.headYaw = -0.18 * fly + 0.12 * plant;
      // rear (right) leg drives off and trails; left knee drives through, then the left heel digs in to brake
      A.footR.x = -0.13;
      A.footR.z = -0.14 * coil - 0.78 * fly - 0.36 * plant;
      A.footR.lift = 0.04 * coil + 0.3 * fly + 0.02 * plant;
      A.footR.pitch = 0.3 * coil + 0.95 * fly + 0.55 * plant;
      A.footR.yaw = -0.12;
      A.footL.x = 0.14;
      A.footL.z = 0.12 * coil + 0.32 * fly + 0.5 * plant;
      A.footL.lift = 0.02 * coil + 0.3 * fly;
      A.footL.pitch = -0.12 * coil - 0.22 * fly - 0.28 * plant;
      A.footL.yaw = 0.12;
      // arms swept back along the body in flight, thrown forward to brake
      A.handR.set(-0.38 - 0.04 * fly, 0.2 - 0.14 * fly + 0.14 * plant, 0.06 - 0.28 * fly + 0.3 * plant);
      A.handL.set(0.38 + 0.04 * fly, 0.24 - 0.16 * fly + 0.14 * plant, 0.08 - 0.28 * fly + 0.32 * plant);
      A.poleR.set(-0.7, 0.2, -0.7);
      A.poleL.set(0.7, 0.2, -0.7);
      // blade: tucked back in the coil, trailing level behind in flight, swung forward to guard on the skid
      _v1.set(-0.2, -0.6, -0.78);
      _v2.set(-0.15, -0.88, -0.45);
      A.swordF.lerpVectors(_v1, _v2, fly);
      A.swordF.lerp(_v3.set(-0.2, 0.25, 0.94), plant).normalize();
      A.swordUp.set(0, 1, 0.1);
      A.carry = 1;
      A.twoHand = 0;
      A.leftOnRope = 0;
    } else if (type === 'overdrive') {
      const lev = Math.sin(u * Math.PI);
      A.pelvisY = 0.38 * lev;
      A.chestPitch = -0.34 * lev;
      A.chestYaw = Math.sin(u * Math.PI * 2) * 0.22;
      A.headPitch = -0.28 * lev;
      A.handR.set(-0.52, 0.4 + 0.65 * lev, 0.1);
      A.handL.set(0.52, 0.4 + 0.65 * lev, 0.1);
      A.swordF.set(-0.2, 0.9, 0.2);
      A.swordUp.set(0, 0, 1);
      A.carry = 1;
      A.leftOnRope = 0;
      A.footL.lift = 0.36 * lev;
      A.footR.lift = 0.36 * lev;
      A.footL.z = 0.05;
      A.footR.z = -0.05;
      A.air = lev;
    } else if (type === 'arrival_inspect') {
      // Wake in an unfamiliar body: lift the free hand, study the weapon, then look up.
      const inspect = ease(seg(u, 0.05, 0.28)) * (1 - ease(seg(u, 0.68, 0.95)));
      const weapon = ease(seg(u, 0.35, 0.58)) * (1 - ease(seg(u, 0.72, 0.96)));
      A.handL.set(0.3, 0.35 + 0.48 * inspect, 0.2 + 0.25 * inspect);
      A.handR.set(-0.32, 0.3 + 0.4 * weapon, 0.18 + 0.2 * weapon);
      A.headPitch = 0.3 * inspect - 0.16 * ease(seg(u, 0.7, 0.95));
      A.headYaw = 0.25 * inspect - 0.48 * weapon;
      A.chestYaw = -0.16 * weapon;
      A.swordF.set(-0.15, 0.35 + 0.5 * weapon, 0.9 - 0.5 * weapon);
      A.swordUp.set(0, 1, 0);
      A.carry = 1; A.twoHand = 0; A.leftOnRope = 0;
    } else if (type === 'bond') {
      // A slow, non-threatening hand offered to the new companion.
      const reach = ease(seg(u, 0.08, 0.35)) * (1 - ease(seg(u, 0.76, 1)));
      A.pelvisY = -0.17 * reach;
      A.chestPitch = 0.22 * reach;
      A.headPitch = 0.16 * reach;
      A.handL.set(0.28, 0.4 + 0.08 * reach, 0.18 + 0.5 * reach);
      A.leftOnRope = 0;
    } else if (type === 'interact') {
      const kneel = u < 0.6 ? Math.sin((u / 0.6) * (Math.PI / 2)) : Math.cos(((u - 0.6) / 0.4) * (Math.PI / 2));
      A.pelvisY = -0.34 * kneel;
      A.chestPitch = 0.46 * kneel;
      A.footL.z = 0.3;
      A.footR.z = -0.28;
      A.footR.pitch = 1.1 * kneel;
      A.footR.lift = 0.02;
      A.pelvisX = -0.04;
      if (u < 0.65) {
        A.handR.set(-0.2, 0.55 - 0.45 * kneel, 0.34 + 0.2 * kneel);
        A.handL.set(0.2, 0.55 - 0.45 * kneel, 0.34 + 0.2 * kneel);
      } else {
        const tri = (u - 0.65) / 0.35;
        A.handR.set(-0.25, 0.3 + 0.7 * tri, 0.3);
        A.handL.set(0.25, 0.3 + 0.55 * tri, 0.3);
      }
      A.swordF.set(0.2, -0.3, 0.9);
      A.carry = 1;
      A.leftOnRope = 0;
    } else if (type === 'mine') {
      const strike = u < 0.38 ? -Math.sin((u / 0.38) * (Math.PI / 2)) : Math.sin(((u - 0.38) / 0.62) * Math.PI);
      const w = (strike + 1) * 0.5;
      A.pelvisY = strike > 0 ? -0.16 * strike : 0.04 * -strike;
      A.chestPitch = strike * 0.55;
      A.handR.set(-0.12, lerp(1.1, 0.25, w), lerp(0.0, 0.5, w));
      A.handL.set(0.1, lerp(1.1, 0.28, w), lerp(0.0, 0.46, w));
      A.swordF.set(0, lerp(0.9, -0.3, w), lerp(0.2, 0.95, w));
      A.swordUp.set(0, 1, 0);
      A.twoHand = 0;
      A.carry = 1;
      A.leftOnRope = 0;
      A.footL.x = 0.24;
      A.footR.x = -0.22;
      A.footL.z = -0.1;
      A.footR.z = 0.18;
    } else if (type === 'forage') {
      const dip = Math.sin(u * Math.PI);
      A.pelvisY = -0.36 * dip;
      A.chestPitch = 0.52 * dip;
      A.handL.set(0.22, 0.56 - 0.62 * dip, 0.3 + 0.2 * dip);
      A.footL.z = 0.16;
      A.footR.z = -0.12;
      A.footL.x = 0.22;
      A.footR.x = -0.22;
      A.leftOnRope = 0;
    } else if (type === 'talk') {
      // an open-handed explaining gesture with a little nod
      const k = Math.sin(Math.min(1, u) * Math.PI);
      const w = Math.sin(u * Math.PI * 4);
      A.handR.set(-0.3 - 0.03 * w, 0.46 + 0.2 * k, 0.3 + 0.08 * k);
      A.swordF.set(0.0, 0.3, 0.95);
      A.swordUp.set(0, 0, 1);
      A.poleR.set(-0.7, 0.0, -0.6);
      A.chestPitch = 0.05 * k + 0.01 * w;
      A.headPitch = 0.1 * w * k;
      A.carry = 1;
      A.leftOnRope = 0;
    } else if (type === 'wave') {
      const k = Math.min(1, u * 6) * Math.min(1, (1 - u) * 6);
      const w = Math.sin(u * Math.PI * 8);
      A.handR.set(-0.22 - 0.1 * w * k, 0.2 + 0.85 * k, 0.12 + 0.12 * k);
      A.poleR.set(-0.9, 0.2, -0.3);
      A.swordF.set(0, 0.9, 0.2);
      A.swordUp.set(0, 0, 1);
      A.carry = 1;
      A.leftOnRope = 0;
    } else if (type === 'search') {
      // Confused foe: keep a defensive stance while scanning left, right, then back.
      const look = Math.sin(u * Math.PI * 3) * Math.sin(u * Math.PI);
      A.headYaw = look * .8;
      A.headPitch = -.10 + .07 * Math.sin(u * Math.PI * 2);
      A.chestYaw = look * .22;
      A.handR.set(-.34, .38, .22); A.handL.set(.37, .42, .2);
      A.poleR.set(-.8, -.1, -.5); A.poleL.set(.8, -.1, -.5);
      A.twoHand = 0;
    } else if (type === 'slash_h') {
      // horizontal sweep: blade cocked out to the right at shoulder height, whipped across the front
      const wind = ease(seg(u, 0, 0.26));
      const sw = ease(seg(u, 0.26, 0.5));
      const w = sw;
      A.handR.set(lerp(-0.5, 0.22, w), lerp(0.5, 0.44, w) + 0.05 * Math.sin(w * Math.PI), lerp(-0.08, 0.52, w) - 0.02 * wind);
      A.swordF.set(lerp(-0.85, 0.85, w), 0.04, lerp(-0.5, 0.55, w));
      A.swordUp.set(0, 1, 0);
      A.carry = 1;
      A.twoHand = 0.4;
      A.poleR.set(-0.6, 0.1, -0.5);
      A.chestYaw = lerp(-0.8, 0.85, w);
      A.chestPitch = 0.1 * w;
      A.chestRoll = lerp(0.1, -0.1, w);
      A.pelvisYaw = lerp(-0.35, 0.4, w);
      A.headYaw = -A.chestYaw * 0.5;
      A.pelvisY = -0.1 - 0.05 * w;
      A.footR.z = lerp(0.1, 0.4, w);
      A.footR.x = -0.2;
      A.footR.yaw = -0.1;
      A.footL.z = lerp(-0.12, -0.3, w);
      A.footL.x = 0.26;
      A.footL.yaw = 0.7;
      A.leftOnRope = 0;
    } else if (type === 'slash_up') {
      // rising cut (uppercut): low sweep up through the opponent
      const wind = ease(seg(u, 0, 0.26));
      const w = ease(seg(u, 0.26, 0.5));
      A.handR.set(lerp(0.1, -0.36, w), lerp(0.14, 0.98, w), lerp(0.5, 0.26, w));
      A.swordF.set(lerp(0.35, -0.3, w), lerp(-0.55, 0.9, w), lerp(0.75, 0.3, w));
      A.swordUp.set(0, 1, 0);
      A.carry = 1;
      A.twoHand = 0.5;
      A.poleR.set(-0.5, 0.2, -0.6);
      A.chestYaw = lerp(0.1, 0.45, w);
      A.chestPitch = lerp(0.3 * wind, -0.22, w);
      A.pelvisYaw = lerp(0.0, 0.3, w);
      A.pelvisY = lerp(-0.22 * wind, 0.02, w);
      A.headYaw = -A.chestYaw * 0.4;
      A.footR.z = lerp(0.2, 0.34, w);
      A.footL.z = -0.26;
      A.footL.x = 0.24;
      A.footL.yaw = 0.6;
      A.leftOnRope = 0;
    } else if (type === 'thrust') {
      // lunging stab: coil, then drive the front foot and the whole body behind the point
      const wind = ease(seg(u, 0, 0.3));
      const st = ease(seg(u, 0.3, 0.44));
      A.handR.set(lerp(-0.3, -0.3, st), lerp(0.36, 0.46, st), lerp(0.02, 0.74, st) - 0.02 * wind);
      A.swordF.set(-0.08, 0.07, 1);
      A.swordUp.set(0, 1, 0);
      A.carry = 1;
      A.twoHand = 0.55;
      A.poleR.set(-0.6, -0.2, -0.8);
      A.chestYaw = 0.55 + 0.2 * st;
      A.pelvisYaw = 0.4;
      A.chestPitch = lerp(-0.08 * wind, 0.26, st);
      A.pelvisZ = lerp(-0.06 * wind, 0.2, st);
      A.pelvisY = lerp(-0.12 * wind, -0.26, st);
      A.headYaw = -0.5;
      A.footR.z = lerp(0.28, 0.62, st);
      A.footR.x = -0.16;
      A.footR.yaw = 0.0;
      A.footL.z = lerp(-0.2, -0.46, st);
      A.footL.x = 0.28;
      A.footL.yaw = 0.9;
      A.leftOnRope = 0;
    } else if (type === 'jump_slash') {
      // coil -> leap with a full twist -> overhead blade dropped through the target -> landing crouch
      const coil = ease(seg(u, 0, 0.2)) * (1 - ease(seg(u, 0.2, 0.27)));
      const lf = seg(u, 0.2, 0.62);
      const arc = Math.sin(Math.PI * lf);
      const air = u > 0.2 && u < 0.6 ? 1 : 0;
      const land = ease(seg(u, 0.6, 0.68)) * (1 - ease(seg(u, 0.72, 0.95)));
      const strike = ease(seg(u, 0.5, 0.6));
      const raise = ease(seg(u, 0.2, 0.36)) * (1 - strike);
      A.lift = 1.35 * arc * (u < 0.62 ? 1 : 0);
      A.spin = TAU * ease(seg(u, 0.22, 0.58));
      A.air = air;
      A.pelvisY = -0.3 * coil - 0.24 * land;
      A.chestPitch = 0.22 * coil - 0.25 * raise + 0.5 * strike * (1 - land) + 0.2 * land;
      A.chestYaw = 0.15 * raise;
      A.headPitch = -0.2 * raise;
      A.handR.set(lerp(-0.34, -0.3, strike), lerp(0.4, 1.0, raise) * (1 - strike) + 0.34 * strike, lerp(0.2, 0.02, raise) * (1 - strike) + 0.62 * strike);
      A.swordF.set(lerp(-0.1, -0.05, strike), lerp(0.2, 0.96, raise) * (1 - strike) - 0.62 * strike, lerp(0.8, 0.2, raise) * (1 - strike) + 0.78 * strike);
      A.swordUp.set(0, 1, 0);
      A.carry = 1;
      A.twoHand = 1;
      A.poleR.set(-0.6, 0.3, -0.4);
      A.footL.lift = A.lift * 0.95 + 0.18 * air;
      A.footR.lift = A.lift * 0.95 + 0.26 * air;
      A.footL.z = lerp(-0.1, 0.12, air);
      A.footR.z = lerp(0.14, -0.06, air);
      A.footL.pitch = 0.5 * air;
      A.footR.pitch = 0.6 * air;
      A.footL.x = 0.2;
      A.footR.x = -0.2;
      A.leftOnRope = 0;
    } else if (type === 'spin_slash') {
      // whirlwind: two full turns with the blade held out at shoulder height, hopping off the ground
      const sp = seg(u, 0.16, 0.84);
      const hop = Math.sin(Math.PI * sp);
      A.spin = TAU * 2 * (sp * 0.82 + 0.18 * ease(sp));
      A.lift = 0.16 * hop;
      A.air = sp > 0.05 && sp < 0.95 ? 0.6 : 0;
      A.pelvisY = -0.14 * (1 - hop);
      A.chestPitch = 0.08;
      A.chestRoll = -0.14 * hop;
      A.handR.set(-0.56, 0.56, 0.1);
      A.swordF.set(-0.97, 0.02, 0.22);
      A.swordUp.set(0, 1, 0);
      A.carry = 1;
      A.twoHand = 0;
      A.poleR.set(-0.5, -0.2, -0.5);
      A.handL.set(0.52, 0.5, 0.05);
      A.poleL.set(0.6, -0.1, -0.6);
      A.footL.lift = 0.16 * hop + 0.05 * sstep(0.1, 0.5, hop);
      A.footR.lift = 0.16 * hop + 0.09 * sstep(0.1, 0.5, hop);
      A.footL.x = 0.2;
      A.footR.x = -0.2;
      A.footL.z = -0.06;
      A.footR.z = 0.08;
      A.leftOnRope = 0;
    } else if (type === 'snipe') {
      // braced two-hand aim, long steady hold, then one heavy shot with a violent kick
      const aim = ease(seg(u, 0, 0.32));
      const k = kick(u, 0.6, 0.09);
      A.pelvisY = -0.16 * aim;
      A.pelvisYaw = 0.25 * aim;
      A.chestYaw = 0.34 * aim;
      A.chestPitch = 0.1 * aim - 0.22 * k;
      A.pelvisZ = -0.1 * k;
      A.headYaw = -0.3 * aim;
      A.handR.set(-0.2, 0.56 + 0.1 * k, 0.62 - 0.14 * k);
      A.swordF.set(0.02, 0.03 + 0.12 * k, 1);
      A.swordUp.set(0, 1, 0);
      A.handL.set(0.05, 0.5 + 0.05 * k, 0.5 - 0.1 * k);
      A.poleL.set(0.6, -0.2, -0.8);
      A.twoHand = 0;
      A.carry = 1;
      A.footL.z = -0.22;
      A.footL.x = 0.3;
      A.footL.yaw = 0.9;
      A.footR.z = 0.34;
      A.footR.x = -0.16;
      A.leftOnRope = 0;
    } else if (type === 'rapid') {
      // short burst: three snap shots while sidestepping
      const aim = ease(seg(u, 0, 0.2));
      const k = kick(u, 0.3, 0.05) + kick(u, 0.46, 0.05) + kick(u, 0.62, 0.06);
      A.pelvisX = 0.08 * Math.sin(u * 9) * aim;
      A.pelvisY = -0.1 * aim;
      A.chestYaw = 0.28 * aim + 0.12 * Math.sin(u * 14);
      A.chestPitch = -0.1 * k;
      A.headYaw = -0.25 * aim;
      A.handR.set(-0.2, 0.56 + 0.05 * k, 0.6 - 0.08 * k);
      A.swordF.set(0.03, 0.03 + 0.08 * k, 1);
      A.swordUp.set(0, 1, 0);
      A.handL.set(0.06, 0.5, 0.44);
      A.twoHand = 0;
      A.carry = 1;
      A.footL.z = -0.2 + 0.12 * Math.sin(u * 9);
      A.footR.z = 0.26 - 0.12 * Math.sin(u * 9);
      A.leftOnRope = 0;
    } else if (type === 'fan_fire') {
      // "fanning the hammer": the gun arm stays locked out while the whole torso sweeps across a wide arc, the
      // off-hand slapping the hammer; every shot kicks the muzzle
      const aim = ease(seg(u, 0, 0.2)) * (1 - ease(seg(u, 0.84, 1)));
      const sw = ease(seg(u, 0.24, 0.8));
      let k = 0;
      for (let i = 0; i < 6; i++) k += kick(u, 0.3 + i * 0.09, 0.03);
      A.pelvisY = -0.1 * aim;
      A.pelvisYaw = lerp(-0.4, 0.45, sw) * aim;
      A.chestYaw = lerp(-0.95, 1.0, sw) * aim + 0.2 * (1 - aim);
      A.chestPitch = 0.04 * aim - 0.06 * k;
      A.headYaw = -A.chestYaw * 0.7;
      A.handR.set(-0.27, 0.5 + 0.03 * k, 0.56 - 0.05 * k);
      A.swordF.set(0.0, 0.02 + 0.07 * k, 1);
      A.swordUp.set(0, 1, 0);
      A.handL.set(-0.0 + 0.05 * Math.sin(u * 70), 0.4 + 0.02 * Math.sin(u * 35), 0.38);
      A.poleL.set(0.4, -0.3, -0.8);
      A.twoHand = 0;
      A.carry = 1;
      A.footL.x = 0.28;
      A.footL.z = -0.24;
      A.footL.yaw = 0.8;
      A.footR.x = -0.2;
      A.footR.z = 0.3;
      A.leftOnRope = 0;
    } else if (type === 'jump_shot') {
      // leap straight up, lean back and rain three shots downward from the apex
      const coil = ease(seg(u, 0, 0.18)) * (1 - ease(seg(u, 0.18, 0.24)));
      const lf = seg(u, 0.18, 0.66);
      const arc = Math.sin(Math.PI * lf);
      const air = u > 0.18 && u < 0.64 ? 1 : 0;
      const land = ease(seg(u, 0.64, 0.72)) * (1 - ease(seg(u, 0.74, 0.95)));
      const aimDown = ease(seg(u, 0.3, 0.42)) * (1 - ease(seg(u, 0.6, 0.66)));
      const k = kick(u, 0.42, 0.04) + kick(u, 0.5, 0.04) + kick(u, 0.58, 0.04);
      A.lift = 1.5 * arc * (u < 0.66 ? 1 : 0);
      A.air = air;
      A.flip = -0.3 * Math.sin(Math.PI * seg(u, 0.18, 0.66));
      A.spin = 0.35 * ease(seg(u, 0.2, 0.5)) * (1 - ease(seg(u, 0.62, 0.72)));
      A.pelvisY = -0.28 * coil - 0.24 * land;
      A.chestPitch = 0.2 * coil - 0.12 * aimDown + 0.18 * land - 0.08 * k;
      A.handR.set(-0.28, lerp(0.5, 0.12, aimDown) + 0.04 * k, lerp(0.4, 0.5, aimDown));
      A.swordF.set(0.0, lerp(0.1, -0.78, aimDown) + 0.12 * k, lerp(1.0, 0.62, aimDown));
      A.swordUp.set(0, 1, 0);
      A.handL.set(0.1, lerp(0.34, 0.18, aimDown), 0.4);
      A.twoHand = 0;
      A.carry = 1;
      A.footL.lift = A.lift * 0.95 + 0.2 * air;
      A.footR.lift = A.lift * 0.95 + 0.3 * air;
      A.footL.z = lerp(-0.1, 0.1, air);
      A.footR.z = lerp(0.14, -0.1, air);
      A.footL.pitch = 0.6 * air;
      A.footR.pitch = 0.4 * air;
      A.leftOnRope = 0;
    } else if (type === 'hit') {
      // flinch: torso whips back, knees give, free arm flails, blade lags
      const w = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.08)), 0.8);
      A.pelvisZ = -0.12 * w;
      A.pelvisY = -0.09 * w;
      A.chestPitch = -0.34 * w;
      A.chestRoll = 0.14 * w * (inp.actionSide || 1);
      A.chestYaw = -0.2 * w;
      A.headPitch = -0.3 * w;
      A.headYaw = 0.22 * w;
      A.handL.y += 0.14 * w;
      A.handL.x += 0.12 * w;
      A.handR.y += 0.08 * w;
      A.footL.z -= 0.08 * w;
      A.footR.z -= 0.06 * w;
    } else if (type === 'stagger') {
      // guard broken: reeling, hunched, swaying on loose knees
      const w = ease(seg(u, 0, 0.14)) * (1 - ease(seg(u, 0.82, 1)));
      A.pelvisX = 0.07 * Math.sin(u * 14) * w;
      A.pelvisZ = -0.1 * w;
      A.pelvisY = -0.14 * w;
      A.chestPitch = 0.38 * w;
      A.chestRoll = 0.2 * Math.sin(u * 10) * w;
      A.chestYaw = 0.3 * Math.sin(u * 7) * w;
      A.headPitch = 0.34 * w;
      A.handR.y = lerp(A.handR.y, 0.0, w);
      A.handL.y = lerp(A.handL.y, 0.0, w);
      A.swordF.set(0, -0.9, 0.4);
      A.carry = 1;
      A.twoHand = 0;
    } else if (type === 'death') {
      this.deathPose(A, u);
    } else if (type === 'victory') {
      const w = ease(seg(u, 0, 0.2)) * (1 - ease(seg(u, 0.85, 1)));
      A.handR.set(lerp(A.handR.x, -0.3, w), lerp(A.handR.y, 0.98, w), lerp(A.handR.z, 0.1, w));
      A.swordF.lerp(_v1.set(0.0, 1, 0.15), w);
      A.swordUp.set(0, 0, 1);
      A.carry = 1;
      A.twoHand = 0;
      A.chestPitch = -0.14 * w;
      A.headPitch = -0.2 * w;
      A.pelvisY = 0.0;
      A.handL.lerp(_v2.set(0.4, 0.2, 0.1), w);
      A.footL.z = -0.1;
    } else if (type === 'taunt') {
      // brandish the weapon at the opponent, twirling the point
      const w = ease(seg(u, 0, 0.25)) * (1 - ease(seg(u, 0.85, 1)));
      A.handR.set(lerp(A.handR.x, -0.22, w), lerp(A.handR.y, 0.74, w), lerp(A.handR.z, 0.46, w));
      A.swordF.set(-0.12 * w + 0.12 * Math.sin(u * 22) * w, lerp(A.swordF.y, 0.4, w), 0.9);
      A.swordUp.set(0, 1, 0);
      A.carry = 1;
      A.twoHand = 0;
      A.chestYaw = 0.35 * w;
      A.pelvisYaw = 0.2 * w;
      A.headPitch = -0.12 * w;
      A.chestPitch = -0.06 * w;
      A.pelvisY = -0.04 * w;
    } else if (type === 'windup') {
      // telegraphed attack: weapon drawn back and up, weight sunk onto the rear leg, trembling with held power
      const w = ease(seg(u, 0, 0.32));
      const tr = Math.sin(u * 70) * 0.008 * w;
      A.pelvisY = lerp(A.pelvisY, -0.2, w);
      A.chestYaw = lerp(A.chestYaw, -0.45, w);
      A.pelvisYaw = lerp(A.pelvisYaw, -0.2, w);
      A.chestPitch = lerp(A.chestPitch, -0.1, w);
      A.headYaw = lerp(A.headYaw, 0.3, w);
      A.handR.set(lerp(A.handR.x, -0.4, w) + tr, lerp(A.handR.y, 0.86, w), lerp(A.handR.z, -0.04, w));
      A.swordF.set(lerp(A.swordF.x, -0.18, w), lerp(A.swordF.y, 0.86, w), lerp(A.swordF.z, -0.46, w));
      A.swordUp.set(0, 0, 1);
      A.poleR.set(-0.7, 0.3, -0.5);
      A.carry = 1;
      A.twoHand = lerp(A.twoHand, 0.6, w);
      A.footR.z = lerp(A.footR.z, 0.12, w);
      A.footL.z = lerp(A.footL.z, -0.34, w);
    } else if (type === 'aim') {
      // telegraphed shot: gun raised and trained on the target, shoulders squared, breath held
      const w = ease(seg(u, 0, 0.32));
      A.pelvisY = lerp(A.pelvisY, -0.14, w);
      A.chestYaw = lerp(A.chestYaw, 0.3, w);
      A.chestPitch = lerp(A.chestPitch, 0.06, w);
      A.headYaw = lerp(A.headYaw, -0.28, w);
      A.handR.set(lerp(A.handR.x, -0.2, w), lerp(A.handR.y, 0.58, w), lerp(A.handR.z, 0.58, w));
      A.swordF.set(lerp(A.swordF.x, 0.02, w), lerp(A.swordF.y, 0.04, w), 1);
      A.swordUp.set(0, 1, 0);
      A.handL.set(lerp(A.handL.x, 0.06, w), lerp(A.handL.y, 0.5, w), lerp(A.handL.z, 0.46, w));
      A.carry = 1;
      A.twoHand = 0;
      A.footL.z = lerp(A.footL.z, -0.22, w);
      A.footR.z = lerp(A.footR.z, 0.32, w);
    }
    if (this.pairedDaggers && !isUlt && ['slash','slash_h','slash_up','heavy_slash','thrust','jump_slash','spin_slash'].includes(type)) {
      // The off hand counter-cuts rather than gripping a single hilt.
      const cut = ease(seg(u,.18,.5)), recover = ease(seg(u,.55,.92));
      A.handL.set(lerp(.47,.12,cut) + .20*recover, lerp(.32,.55,cut) - .12*recover, lerp(-.06,.56,cut) - .24*recover);
      A.poleL.set(.85,-.15,-.65); A.twoHand = 0;
    }
    if (this.swordKind === 'pole' && !isUlt) this.poleFinish(A, type);
    blendPose(P, P, A, aw);
    P.fkR = A.fkR;
    P.fkL = A.fkL;
    void breathe;
  }

  // =========================================================================================
  // Applying a pose to the skeleton (IK for legs & arms, spring for the sword)
  // =========================================================================================
  private applyPose(P: Pose, dt: number, inp: RoninInput): void {
    const { rig, model } = this;
    const body = rig.bodyPivot;
    const pelvis = model.pelvis;
    const chest = rig.chestGroup;
    const head = rig.headGroup;

    // ---- pelvis / chest / head ----
    pelvis.rotation.set(P.pelvisPitch, P.pelvisYaw, P.pelvisRoll);
    pelvis.updateMatrix();
    const Qp = pelvis.quaternion;

    // ---- feet targets (root frame) & leg-reach-limited pelvis height ----
    const reach = (RN.L1 + RN.L2) * 0.985;
    const ankleL = _ankL.set(P.footL.x, RN.ankleH + P.footL.lift, P.footL.z);
    const ankleR = _ankR.set(P.footR.x, RN.ankleH + P.footR.lift, P.footR.z);
    const hipOff = _hipOff;
    let maxY = Infinity;
    for (let k = 0; k < 2; k++) {
      const ankle = k === 0 ? ankleL : ankleR;
      const side = k === 0 ? 1 : -1;
      hipOff.set(side * RN.hipHalf, 0, 0).applyQuaternion(Qp);
      const hx = P.pelvisX + hipOff.x;
      const hz = P.pelvisZ + hipOff.z;
      const dx = ankle.x - hx;
      const dz = ankle.z - hz;
      const horiz2 = dx * dx + dz * dz;
      const vert = Math.sqrt(Math.max(0.0004, reach * reach - horiz2));
      // hip height = H + pelvisY + hipOff.y  must be <= ankle.y + vert
      maxY = Math.min(maxY, ankle.y + vert - RN.hipH - hipOff.y);
    }
    let py = P.pelvisY;
    const airborne = Math.max(P.air, 0);
    if (airborne < 0.5) py = smin(py, maxY, 0.035);
    py = clamp(py, inp.mounted ? -1.0 : -0.34 - 0.16 * inp.crouchBlend, 0.5);
    if (this.pelvisYSm === 0 && this.t < 0.1) this.pelvisYSm = py;
    // light smoothing removes residual kinks where the reach limit takes over
    this.pelvisYSm = damp(this.pelvisYSm, py, 60, dt);
    const pyFinal = airborne < 0.5 ? Math.min(this.pelvisYSm, maxY + 0.004) : py;

    // bounce acceleration (drives hair / rope flutter)
    const vyP = (pyFinal - this.pelvisYPrev) / dt;
    this.bounceAcc = damp(this.bounceAcc, clamp((vyP - this.pelvisVY) / dt, -90, 90), 16, dt);
    this.pelvisVY = vyP;
    this.pelvisYPrev = pyFinal;

    // whole-body transform: jump height, spin / flip / tilt around the hip centre (jumps, whirls, collapses)
    body.rotation.set(P.flip, P.spin, P.tilt, 'YXZ');
    if (P.flip !== 0 || P.spin !== 0 || P.tilt !== 0) {
      _qBody.setFromEuler(body.rotation);
      _vC.set(0, RN.hipH + 0.06, 0);
      _vR.copy(_vC).applyQuaternion(_qBody);
      body.position.set(P.pelvisX + _vC.x - _vR.x, pyFinal + P.lift + _vC.y - _vR.y, P.pelvisZ + _vC.z - _vR.z);
    } else {
      body.position.set(P.pelvisX, pyFinal + P.lift, P.pelvisZ);
    }
    body.updateMatrix();
    pelvis.updateMatrix();
    _qBodyInv.copy(body.quaternion).invert();

    // chest / head with flinch
    chest.rotation.set(P.chestPitch + inp.flinchPitch, P.chestYaw, P.chestRoll);
    head.rotation.set(P.headPitch - inp.flinchPitch * 0.6, P.headYaw, P.headRoll);
    // breathing
    const br = Math.sin(this.t * 1.9) * (1 - this.gaitW * 0.5);
    const bb = model.breathBase;
    model.torsoMesh.scale.set(bb.x * (1 + 0.01 * br), bb.y * (1 + 0.008 * br), bb.z * (1 + 0.014 * br));

    // ---- legs ----
    if (inp.mounted) {
      this.mountedLegs(this.mountAir);
    } else {
      this.solveLeg(rig.leftLeg, rig.leftShin, model.leftFoot, ankleL, P.footL, 1, Qp, pyFinal, hipOff);
      this.solveLeg(rig.rightLeg, rig.rightShin, model.rightFoot, ankleR, P.footR, -1, Qp, pyFinal, hipOff);
    }

    // ---- arms (IK) ----
    chest.updateMatrix();
    this.solveArms(P, dt, inp);
  }

  private solveLeg(
    leg: THREE.Group,
    shin: THREE.Group,
    foot: THREE.Group,
    ankle: THREE.Vector3,
    ft: FootTarget,
    side: 1 | -1,
    Qp: THREE.Quaternion,
    pelvisY: number,
    tmp: THREE.Vector3
  ): void {
    void Qp;
    void pelvisY;
    void tmp;
    // pelvis frame in root space = bodyPivot * pelvis (the body may be lifted / spun / flipped)
    _m1.multiplyMatrices(this.rig.bodyPivot.matrix, this.model.pelvis.matrix);
    _m2.copy(_m1).invert();
    _v1.copy(ankle).applyMatrix4(_m2);
    _v1.x -= side * RN.hipHalf;
    _q4.setFromRotationMatrix(_m1);
    _q1.copy(_q4).invert();
    // knee points along the toes (in pelvis frame)
    _v2.set(Math.sin(ft.yaw * 0.8 + side * 0.05), 0.02, Math.cos(ft.yaw * 0.8)).applyQuaternion(_q1);
    solveTwoBone(_v1, RN.L1, RN.L2, _v2, _qU, _qL);
    leg.quaternion.copy(_qU);
    shin.quaternion.copy(_qL);
    // foot orientation: yaw + pitch in the root frame
    _q2.copy(_q4).multiply(_qU).multiply(_qL).invert();
    _e.set(ft.pitch, ft.yaw, 0, 'YXZ');
    _q3.setFromEuler(_e);
    foot.quaternion.copy(_q2).multiply(_q3);
  }

  private mountedLegs(air = 0): void {
    const { rig, model } = this;
    for (const [leg, shin, foot, side] of [
      [rig.leftLeg, rig.leftShin, model.leftFoot, 1],
      [rig.rightLeg, rig.rightShin, model.rightFoot, -1],
    ] as [THREE.Group, THREE.Group, THREE.Group, number][]) {
      // a leaping mount: the knees straighten as the rider stands in the stirrups
      _e.set(-0.78 + 0.2 * air, 0, side * 0.36, 'XYZ');
      leg.quaternion.setFromEuler(_e);
      shin.rotation.set(0.82 - 0.22 * air, 0, 0);
      foot.rotation.set(0.5, side * 0.4, 0);
    }
  }

  /** Fills the blade guard with this frame's body capsules (all in the rig-root frame). */
  private buildGuard(): void {
    const { rig, model, guard } = this;
    const pel = model.pelvis;
    const chest = rig.chestGroup;
    const head = rig.headGroup;
    pel.updateMatrix();
    chest.updateMatrix();
    head.updateMatrix();
    _gB.copy(rig.bodyPivot.matrix);
    _gP.multiplyMatrices(_gB, pel.matrix);
    _gC.multiplyMatrices(_gB, chest.matrix);
    _gCi.copy(_gC).invert();
    guard.begin(rig.root, (this.blade?.tip ?? 1) + 0.9, !rig.previewRig);
    // torso: two side-by-side capsules (the chest is wider than it is deep)
    for (const sx of [-1, 1]) {
      guard.addCapsule(_g1.set(sx * 0.085, 0.06, 0).applyMatrix4(_gC), _g2.set(sx * 0.085, 0.47, 0).applyMatrix4(_gC), 0.19);
    }
    // hips / hakama / belt
    for (const sx of [-1, 1]) {
      guard.addCapsule(_g1.set(sx * 0.035, -0.15, 0).applyMatrix4(_gP), _g2.set(sx * 0.035, 0.05, 0).applyMatrix4(_gP), 0.245);
    }
    // thighs
    const legs: [THREE.Group, THREE.Group, number][] = [
      [rig.leftLeg, rig.leftShin, 1],
      [rig.rightLeg, rig.rightShin, -1],
    ];
    for (const [leg, , side] of legs) {
      leg.updateMatrix();
      _gL.multiplyMatrices(_gP, leg.matrix);
      guard.addCapsule(_g1.set(side * RN.hipHalf, 0, 0).applyMatrix4(_gP), _g2.set(0, -RN.L1, 0).applyMatrix4(_gL), 0.14);
    }
    guard.sealSolid();
    // shins
    for (const [leg, shin] of legs) {
      leg.updateMatrix();
      shin.updateMatrix();
      _gL.multiplyMatrices(_gP, leg.matrix);
      _gS.multiplyMatrices(_gL, shin.matrix);
      guard.addCapsule(_g1.set(0, -RN.L1, 0).applyMatrix4(_gL), _g2.set(0, -RN.L2, 0).applyMatrix4(_gS), 0.095);
    }
    // head
    _gH.multiplyMatrices(_gC, head.matrix);
    guard.addCapsule(_g1.set(0, 0.03, 0).applyMatrix4(_gH), _g2.set(0, 0.1, 0).applyMatrix4(_gH), 0.17 * head.scale.y);
    // off arm (its joints still hold last frame's pose at this point: a one-frame lag is invisible here)
    rig.leftArm.updateMatrix();
    rig.leftForearm.updateMatrix();
    _gL.multiplyMatrices(_gC, rig.leftArm.matrix);
    _gS.multiplyMatrices(_gL, rig.leftForearm.matrix);
    guard.addCapsule(_g1.set(0, 0, 0).applyMatrix4(_gL), _g2.set(0, -RN.armL1, 0).applyMatrix4(_gL), 0.08);
    if (this.twoHandBlend < 0.35) guard.addCapsule(_g2, _g1.set(0, -RN.armL2L + 0.07, 0).applyMatrix4(_gS), 0.065);
    // the empty scabbard on the hip
    const sc = (model as unknown as { scabbardGroup?: THREE.Object3D }).scabbardGroup;
    if (sc && sc.visible && sc.children.length > 0) {
      let c = scabbardCache.get(sc);
      if (!c) {
        c = measureScabbard(sc);
        scabbardCache.set(sc, c);
      }
      sc.updateMatrix();
      _gL.multiplyMatrices(_gP, sc.matrix);
      guard.addCapsule(_g1.set(c.ax, c.ay, c.az).applyMatrix4(_gL), _g2.set(c.bx, c.by, c.bz).applyMatrix4(_gL), c.r);
    }
  }

  private solveArms(P: Pose, dt: number, inp: RoninInput): void {
    const { rig } = this;
    const chest = rig.chestGroup;
    const sR = _sR.set(-RN.shoulderX, RN.shoulderY, 0);
    const sL = _sL.set(RN.shoulderX, RN.shoulderY, 0);

    // two-hand blend (smoothed so the off-hand glides onto the hilt)
    this.twoHandBlend = damp(this.twoHandBlend, P.twoHand, 10, dt);

    // ---- anti-clip: where the body is this frame, and the grip itself kept out of it ----
    const guard = this.guard;
    const guarding = !!this.blade && !this.ultHidden && !this.scabbardMoved;
    if (guarding) {
      this.buildGuard();
      // the aimed blade direction (root frame)
      _g4.copy(P.swordF).applyQuaternion(chest.quaternion).applyQuaternion(rig.bodyPivot.quaternion).normalize();
      // the fist, the guard and the first half-metre of the weapon must all clear the body, the ground and the walls:
      // whatever has to move is moved by the hand (a blade pointing into the hip is carried further out, not swung)
      _g1.copy(P.handR).applyMatrix4(_gC);
      let moved = false;
      for (let pass = 0; pass < 2; pass++) {
        for (const k of this.handProbe) {
          _g5.copy(_g1).addScaledVector(_g4, k);
          _g6.copy(_g5);
          if (guard.pushOut(_g5, 0.03)) {
            _g1.add(_g5.sub(_g6));
            moved = true;
          }
        }
      }
      _g5.copy(_g1);
      if (guard.pushOut(_g1, 0.065)) moved = true;
      if (moved) P.handR.copy(_g1).applyMatrix4(_gCi);
    }

    // ---- right (sword) arm ----
    _v1.copy(P.handR).sub(sR);
    solveTwoBone(_v1, RN.armL1, RN.armL2R, P.poleR, _qU, _qL);
    const qUR = _q1.copy(_qU);
    const qLR = _q2.copy(_qL);
    if (P.fkR) {
      _e.set(P.fkR.x, P.fkR.y, P.fkR.z, 'XYZ');
      qUR.setFromEuler(_e);
      qLR.setFromAxisAngle(X_AXIS, P.fkR.fore);
    }
    if (this.isHero) clearArm(sR, RN.armL1, RN.armL2R, P.poleR, qUR, qLR);
    rig.rightArm.quaternion.copy(qUR);
    rig.rightForearm.quaternion.copy(qLR);

    // chest-frame forearm orientation & the actual grip position (own scratch: it is needed again for the left hand)
    const qForeChest = _qFore.copy(qUR).multiply(qLR);
    const gripChest = _gc.set(0, -RN.armL1, 0).applyQuaternion(qUR).add(sR);
    _v1.set(0, -RN.armL2R, 0).applyQuaternion(qForeChest);
    gripChest.add(_v1);

    // ---- sword: spring-damper with inertia ----
    const qChest = chest.quaternion;
    // target orientation in chest frame (blend of 'carry/ready pose' and 'forearm-relative' grip)
    let aim = P.swordF;
    if (P.shaft > 0.001) {
      // polearm: the shaft runs from the (actual) grip through the lead hand, whatever the arms had to do to get there
      _v7.subVectors(P.handL, gripChest);
      const len = _v7.length();
      if (len > 1e-3) aim = _v8.copy(P.swordF).lerp(_v7.multiplyScalar(1 / len), P.shaft).normalize();
    }
    basisQuat(aim, P.swordUp, _q4);
    _q1.copy(qForeChest).multiply(WRIST_FORWARD); // forearm-relative bent-wrist grip
    _q2.copy(_q1).slerp(_q4, P.carry); // P.carry==1 -> pose given in chest frame
    if (guarding) {
      // anti-clip: the aim itself is bent out of the body / scabbard / ground / walls before the blade chases it,
      // so the spring never learns a direction that passes through something
      const body = rig.bodyPivot;
      // the grip and the aimed direction, root frame (the spring itself lives in the body frame)
      _g1.copy(gripChest).applyQuaternion(qChest).add(chest.position).applyMatrix4(body.matrix);
      _g2.set(0, 0, 1).applyQuaternion(_q2).applyQuaternion(qChest).applyQuaternion(body.quaternion);
      _g4.set(1, 0, 0).applyQuaternion(_q2).applyQuaternion(qChest).applyQuaternion(body.quaternion);
      const turn = guard.resolve(_g1, _g2, this.bladeRadius, _g4, _g3);
      if (turn > 0) {
        // the axis is in the root frame; _q2 is in the chest frame (= body * chest)
        _g3.applyQuaternion(_q4.copy(body.quaternion).invert()).applyQuaternion(_q4.copy(qChest).invert());
        _q2.premultiply(_qFix.setFromAxisAngle(_g3, turn));
      }
    }
    const qTargetRoot = _q2.premultiply(qChest);
    if (this.snapNow) this.sword.reset(qTargetRoot);
    // hand acceleration in root frame (translation inertia)
    const handRoot = _gr.copy(gripChest).applyQuaternion(qChest).add(chest.position);
    if (!this.handInit) {
      this.handPosPrev.copy(handRoot);
      this.handVelPrev.set(0, 0, 0);
      this.handInit = true;
    }
    const hv = _v3.subVectors(handRoot, this.handPosPrev).multiplyScalar(1 / dt);
    this.handAcc.lerp(_v4.subVectors(hv, this.handVelPrev).multiplyScalar(1 / dt), 1 - Math.exp(-dt * 18));
    this.handVelPrev.copy(hv);
    this.handPosPrev.copy(handRoot);

    // current blade direction in root frame
    const dirBlade = _v3.set(0, 0, 1).applyQuaternion(this.sword.q);
    const L = Math.max(0.5, this.swordLen);
    const heavy = 0.55 + this.swordHeavy * 0.9;
    const gunK = this.swordKind === 'gun';
    // a polearm is held by both hands: it has none of a one-handed blade's lag and swing
    const poleK = this.swordKind === 'pole' ? 0.3 : 1;
    // inertial torque from hand acceleration (r x -a), scaled to rad/s^2 for a rod pivoting about its grip
    const torque = _torque.set(0, 0, 0);
    const aHand = _v2.copy(this.handAcc).clamp(_vNeg(70), _vPos(70)).multiplyScalar(-1);
    torque.crossVectors(dirBlade, aHand).multiplyScalar((1.5 / L) * heavy * (gunK ? 0.25 : 1) * poleK);
    // gravity sag (stronger for heavier blades)
    _gDown.copy(DOWN).applyQuaternion(_qBodyInv);
    torque.addScaledVector(_v1.crossVectors(dirBlade, _gDown), 6.2 * heavy * (gunK ? 0.2 : 1) * poleK);
    // turning pseudo-force about the vertical axis
    torque.y += -this.yawAcc * 0.45;
    this.sword.step(dt, qTargetRoot, this.swordOmega0, this.swordZeta, gunK ? 0.35 : 0.95, torque);

    // ---- anti-clip: the blade may not enter the body, the scabbard, the ground or a wall ----
    if (guarding) {
      const body = rig.bodyPivot;
      _g1.copy(handRoot).applyMatrix4(body.matrix); // the grip, root frame
      _g2.set(0, 0, 1).applyQuaternion(this.sword.q).applyQuaternion(body.quaternion); // blade direction, root frame
      _g4.set(1, 0, 0).applyQuaternion(this.sword.q).applyQuaternion(body.quaternion); // the blade's flat, root frame
      const turn = guard.resolve(_g1, _g2, this.bladeRadius, _g4, _g3);
      if (turn > 0) {
        _g3.applyQuaternion(_q4.copy(body.quaternion).invert()); // the same rotation in the body's own frame
        _qFix.setFromAxisAngle(_g3, turn);
        this.sword.q.premultiply(_qFix).normalize();
        this.sword.w.multiplyScalar(0.3);
      }
    }

    // apply: socket orientation relative to forearm so hand+blade follow the spring
    _q1.copy(qChest).multiply(qForeChest).invert();
    rig.weaponSocket.quaternion.copy(_q1).multiply(this.sword.q);
    if (this.isHero && rig.heroClass === 'boxer' && this.fists && inp.action !== 'fish') {
      // Boxing gloves are worn over the hand, not gripped like a sword:
      // +Z points down the forearm's -Y axis and stays there during strikes.
      rig.weaponSocket.quaternion.setFromAxisAngle(X_AXIS, Math.PI / 2);
    }

    // ---- left arm ----
    const handL = _hl.copy(P.handL);
    const grip = this.fists ? 0 : this.twoHandBlend;
    // two-handed grip: left fist on the hilt end, following the (lagging) blade
    if (grip > 0.001) {
      const dir = _v2.set(0, 0, 1).applyQuaternion(this.sword.q); // root frame
      // grip point in chest frame: right grip + gripSpan * blade dir (the pommel of a hilt, or a hold up the shaft)
      const leftGrip = _v4.copy(_gr).addScaledVector(dir, this.gripSpan).sub(chest.position).applyQuaternion(_q3.copy(qChest).invert());
      if (this.gripSpan > 0) {
        // a polearm's lead hand slides along the shaft: to where the pose put it, or as near as the arm can hold
        const dC = _v5.copy(dir).applyQuaternion(_q3); // shaft direction, chest frame
        const want = P.shaft > 0.5 ? clamp(P.handL.distanceTo(gripChest), 0.12, 0.62) : this.gripSpan;
        leftGrip.copy(gripChest).addScaledVector(dC, want);
        const reach = (RN.armL1 + RN.armL2L) * 0.975;
        const w = _v6.subVectors(gripChest, sL); // right grip relative to the left shoulder
        const b = w.dot(dC);
        const disc = b * b - (w.lengthSq() - reach * reach);
        if (disc >= 0) {
          const sq = Math.sqrt(disc);
          const lo = Math.max(0.11, -b - sq);
          const hi = Math.min(want, -b + sq);
          if (lo <= hi) leftGrip.copy(gripChest).addScaledVector(dC, clamp(want, lo, hi));
        }
      }
      handL.lerp(leftGrip, grip);
    }
    _v1.copy(handL).sub(sL);
    solveTwoBone(_v1, RN.armL1, RN.armL2L, P.poleL, _qU, _qL);
    if (P.fkL) {
      _e.set(P.fkL.x, P.fkL.y, P.fkL.z, 'XYZ');
      _qU.setFromEuler(_e);
      _qL.setFromAxisAngle(X_AXIS, P.fkL.fore);
    }
    if (this.isHero) clearArm(sL, RN.armL1, RN.armL2L, P.poleL, _qU, _qL, grip > .5);
    rig.leftArm.quaternion.copy(_qU);
    rig.leftForearm.quaternion.copy(_qL);
    // left fist: relaxed bent wrist, or rotated onto the hilt axis for the two-handed grip
    const qForeL = _q3.copy(_qU).multiply(_qL); // chest frame
    _q1.copy(qChest).multiply(qForeL).invert().multiply(this.sword.q); // grip orientation in forearm frame
    this.model.leftHand.quaternion.copy(WRIST_FORWARD).slerp(_q1, sstep(0.05, 0.9, grip));
    if (this.isHero && rig.heroClass === 'boxer' && this.fists && inp.action !== 'fish') {
      this.model.leftHand.quaternion.setFromAxisAngle(X_AXIS, Math.PI / 2);
    }
    if (this.isHero && rig.heroClass === 'celestial' && this.light) {
      const casting = inp.action.startsWith('light_') || inp.action.startsWith('ult_') || inp.action === 'cast';
      const desiredWrist = casting && inp.actionU >= 0
        ? sstep(0, .16, inp.actionU) * (1 - sstep(.86, 1, inp.actionU)) : 0;
      this.celestialWristBlend = damp(this.celestialWristBlend, desiredWrist, 14, dt);
      const wristBlend = this.celestialWristBlend;
      // The fingers extend along local -Z. In neutral follow the forearm;
      // during a cast rotate the palms toward the target, then ease back.
      // The right palm lives under the independently springing spell socket.
      _q1.copy(rig.weaponSocket.quaternion).invert().multiply(CELESTIAL_RELAXED_WRIST);
      this.model.leftHand.quaternion.copy(CELESTIAL_RELAXED_WRIST);
      if (wristBlend > .001) {
        basisQuat(_v3.set(0, -1, 0), _v4.set(0, 0, 1), _q4);
        _q2.copy(qForeL).invert().multiply(_q4);
        this.model.leftHand.quaternion.slerp(_q2, wristBlend);
        _q2.copy(qForeChest).multiply(rig.weaponSocket.quaternion).invert().multiply(_q4);
        _q1.slerp(_q2, wristBlend);
      }
      this.model.setCastingHandRotation?.(_q1);
    }
    if (this.isHero && (rig.heroClass === 'mage' || rig.heroClass === 'celestial') && this.staff && this.gaitW < 0.12 && (this.combatBlend < 0.3 || rig.heroClass === 'mage') && !inp.mounted && inp.crouchBlend < 0.2 && inp.action === 'none') {
      // Palm faces outward, fingers up. Compute in chest space so it stays attached while the arm breathes.
      basisQuat(_v3.set(0.12, -0.96, 0.26), _v4.set(0, 0, 1), _q4);
      this.model.leftHand.quaternion.copy(qForeL).invert().multiply(_q4);
    }
  }

  // =========================================================================================
  private footfall(side: 1 | -1, s: number): void {
    // heel strike: blade dips then rebounds, rolling slightly toward the leading foot
    const dir = _v1.set(0, 0, 1).applyQuaternion(this.sword.q);
    const dip = _v2.crossVectors(dir, DOWN).normalize();
    const amount = (1.0 + 1.6 * clamp(s, 0, 1.4)) * (0.8 + this.swordHeavy * 0.9) * (this.swordKind === 'gun' ? 0.25 : 1);
    this.sword.w.addScaledVector(dip, amount);
    this.sword.w.addScaledVector(dir, side * 0.28 * amount);
  }

  // =========================================================================================
  // Secondary motion: hair, scarf, rope, sash, gourd, cuff ties
  // =========================================================================================
  private secondary(dt: number, inp: RoninInput): void {
    const { model } = this;
    const t = this.t;
    const s = this.speedSm;
    const aX = this.aLX;
    const aZ = this.aLZ;
    const vX = this.vLX;
    const vZ = this.vLZ;
    const clampD = (v: number, m: number): number => clamp(v, -m, m);
    const bob = this.bounceAcc;

    // ambient wind with slow gusts
    const gust = 0.55 + 0.45 * Math.sin(t * 0.31) * Math.sin(t * 0.73 + 1.0);
    const wind = (f: number, ph: number): number => (Math.sin(t * f + ph) * 0.7 + Math.sin(t * f * 2.31 + ph * 1.7) * 0.3) * gust;

    // hanging chains: forward accel/velocity pushes tips backwards (+x), lateral pushes opposite
    const hangX = clampD(aZ * 0.55 + vZ * 1.4 - this.yawRate * 0.0, 55);
    const hangZ = clampD(-aX * 0.55 - vX * 1.4 - this.yawRate * 1.1, 55);

    // ---- ponytail (rises up-back): signs flipped, vertical bounce lifts/lowers tips ----
    const ptX = clampD(-aZ * 0.5 - vZ * 1.15 - bob * 0.12, 60);
    const ptZ = clampD(aX * 0.5 + vX * 1.15 + this.yawRate * 0.9, 60);
    model.ponytail.forEach((ch, i) => {
      ch.update(dt, ptX * (1 + (i % 3) * 0.12), ptZ * (1 + (i % 2) * 0.1), wind(1.4 + i * 0.13, i * 1.7) * 6.5, wind(1.1 + i * 0.1, i * 2.3) * 4.5, 0.42);
    });
    // ---- fringe strands ----
    model.fringe.forEach((ch, i) => {
      ch.update(dt, clampD(aZ * 0.5 + vZ * 1.0, 40) * 0.5 - bob * 0.05, ptZ * -0.4, wind(1.9 + i * 0.2, i * 1.3) * 5, wind(1.6, i) * 4, 0.2);
    });
    // ---- scarf tail ----
    model.scarfTail.update(dt, hangX * 1.0 - bob * 0.04, hangZ, wind(1.7, 0.2) * 11 + 3.5 * (1 - this.gaitW), wind(1.3, 1.9) * 8, 0.5);
    // ---- rope tail (heavy: smaller wind, bigger swing from stride bounce) ----
    model.ropeTail.update(dt, hangX * 0.85 + bob * 0.05, hangZ * 0.85, wind(1.2, 0.8) * 2.2, wind(0.9, 2.1) * 2.0, 0.55);
    model.ropeTail2.update(dt, hangX, hangZ, wind(2.0, 1) * 5, wind(1.7, 0.4) * 4, 0.4);
    // ---- sash panel ----
    model.sash.update(dt, hangX * 0.8, hangZ * 0.8, wind(1.45, 3.1) * 5.5, wind(1.0, 0.6) * 4, 0.5);
    // ---- gourd wobble ----
    model.gourdSwing.update(dt, clampD(aZ * 0.4 + bob * 0.05, 30), clampD(-aX * 0.4, 30), 0, 0, 0.1);
    model.scabbardSwing.update(dt, clampD(-aZ * 0.1 + bob * 0.03, 20), clampD(aX * 0.1, 20), 0, 0, 0.1);
    for (const c of model.cuffTies) c.update(dt, hangX * 0.6, hangZ * 0.6, wind(2.4, 1.0) * 3, wind(2.0, 2.0) * 2, 0.2);
    void s;
    void inp;
  }
}

const WRIST_FORWARD = new THREE.Quaternion().setFromAxisAngle(X_AXIS, 0.55);
const CELESTIAL_RELAXED_WRIST = new THREE.Quaternion().setFromAxisAngle(X_AXIS, -Math.PI / 2 + .12);
const _vNegCache = new Map<number, THREE.Vector3>();
function _vNeg(m: number): THREE.Vector3 {
  let v = _vNegCache.get(-m);
  if (!v) {
    v = new THREE.Vector3(-m, -m, -m);
    _vNegCache.set(-m, v);
  }
  return v;
}
function _vPos(m: number): THREE.Vector3 {
  let v = _vNegCache.get(m);
  if (!v) {
    v = new THREE.Vector3(m, m, m);
    _vNegCache.set(m, v);
  }
  return v;
}
void V;
void Y_AXIS;
