// Shared base of the boneless air-swimmers (koi, manta, tide serpent, angler): the animator state machine (action envelopes,
// velocity / turn sensing, death) that every AnimalRig backend provides, plus small build helpers. Each species subclass only
// builds its body and writes `pose()`.
import * as THREE from 'three';
import type { CompanionDefinition } from '../../core/types';
import { TAU, clamp, damp, lerp, wrapAngle } from '../ronin/RoninKit';
import { UNIT_SPHERE } from './CreatureKit';
import { Spine } from './FlexTube';
import { Wisps } from './Wisps';
import type { CreatureAction } from './QuadrupedAnimator';

export type V3 = [number, number, number];

export const seg = (u: number, a: number, b: number): number => clamp((u - a) / (b - a), 0, 1);
export const ease = (x: number): number => x * x * (3 - 2 * x);

/** piecewise-smooth profile through (u, value) control points */
export function prof(ctrl: [number, number][], u: number): number {
  if (u <= ctrl[0][0]) return ctrl[0][1];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const [u0, v0] = ctrl[i];
    const [u1, v1] = ctrl[i + 1];
    if (u <= u1) return lerp(v0, v1, ease((u - u0) / (u1 - u0)));
  }
  return ctrl[ctrl.length - 1][1];
}

/** what the current action is doing, as smooth 0..1 envelopes every species reads */
export interface Env {
  /** coil / rear back before a strike */
  wind: number;
  /** the dart / swoop / lunge itself */
  strike: number;
  /** fins and wings flare after the strike */
  flare: number;
  roar: number;
  hurt: number;
  /** 0..1 progress of a barrel-roll dodge (0 when not dodging) */
  dodge: number;
  /** the heavy blow (tail slam / headbutt) */
  slam: number;
  /** progress 0..1 of the action, -1 when none */
  u: number;
  kind: CreatureAction | null;
}

export interface SoftCtx extends Env {
  dt: number;
  t: number;
  /** how fast it travels, 0..1.4 */
  spd: number;
  combat: number;
  dead: number;
  /** smoothed turn bank (rad) and body pitch (rad) */
  bank: number;
  pitch: number;
  yawRate: number;
  /** running phase of the main undulation / wing beat (rad) */
  phase: number;
}

function envelopes(kind: CreatureAction | null, u: number): Env {
  const e: Env = { wind: 0, strike: 0, flare: 0, roar: 0, hurt: 0, dodge: 0, slam: 0, u, kind };
  if (!kind || u < 0) return e;
  switch (kind) {
    case 'dive':
    case 'swipe':
    case 'pounce':
      e.wind = ease(seg(u, 0, 0.3)) * (1 - ease(seg(u, 0.3, 0.4)));
      e.strike = ease(seg(u, 0.28, 0.58)) * (1 - ease(seg(u, 0.64, 0.95)));
      e.flare = ease(seg(u, 0.56, 0.66)) * (1 - ease(seg(u, 0.66, 0.95)));
      break;
    case 'slam':
    case 'gore':
      e.wind = ease(seg(u, 0, 0.36)) * (1 - ease(seg(u, 0.36, 0.46)));
      e.slam = ease(seg(u, 0.4, 0.54)) * (1 - ease(seg(u, 0.58, 1)));
      e.strike = e.slam * 0.6;
      e.flare = ease(seg(u, 0.5, 0.6)) * (1 - ease(seg(u, 0.6, 0.95)));
      break;
    case 'roar':
    case 'taunt':
      e.roar = Math.sin(Math.PI * Math.min(1, u * 1.1));
      break;
    case 'hurt':
      e.hurt = Math.sin(Math.PI * Math.min(1, u * 1.1));
      break;
    case 'dodge':
      e.dodge = u;
      break;
  }
  return e;
}

const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();

export abstract class SoftRig {
  public readonly group = new THREE.Group(); // bodyPivot
  public readonly head = new THREE.Group();
  public readonly jaw = new THREE.Group();
  public readonly flashMats: THREE.MeshStandardMaterial[] = [];
  public abstract readonly hoverY: number;

  protected t = Math.random() * 10;
  protected phase = Math.random() * TAU;
  protected readonly wisps: Wisps;
  /** normal-blended flame / smoke bodies (stay coloured against a bright sky, unlike additive sparks) */
  protected readonly puffs: Wisps;
  protected readonly cPrimary: THREE.Color;
  protected readonly cSecondary: THREE.Color;
  protected readonly cGlow: THREE.Color;

  private act: CreatureAction | null = null;
  private actT = 0;
  private actDur = 0.6;
  private dead = false;
  private deadW = 0;
  private hasPrev = false;
  private readonly prevPos = new THREE.Vector3();
  private prevYaw = 0;
  private vLZ = 0;
  private vEff = 0;
  private yawRate = 0;
  private combatW = 0;
  private bankSm = 0;
  private pitchSm = 0;

  protected constructor(protected readonly def: CompanionDefinition, protected readonly root: THREE.Object3D, protected readonly spine: Spine, wispMax = 90, additive = false) {
    this.cPrimary = new THREE.Color(def.visual.primaryColor);
    this.cSecondary = new THREE.Color(def.visual.secondaryColor);
    this.cGlow = new THREE.Color(def.visual.eyeOrGlowColor);
    this.wisps = new Wisps(wispMax, { additive, rise: 0.25, drag: 1.2 });
    this.puffs = new Wisps(80, { additive: false, mode: 'puff', grow: 2.6, rise: 1.1, drag: 1.1 });
    this.head.add(this.jaw);
    this.group.add(this.head);
    root.add(this.wisps.points);
    root.add(this.puffs.points);
  }

  // ---------------- API shared by every AnimalRig backend ----------------
  public get isDead(): boolean {
    return this.dead;
  }

  public get actionProgress(): number {
    return this.act ? clamp(this.actT / this.actDur, 0, 1) : -1;
  }

  public playAction(kind: CreatureAction, duration: number): void {
    if (this.dead) return;
    this.act = kind;
    this.actT = 0;
    this.actDur = Math.max(0.12, duration);
    this.onAction(kind);
  }

  public cancelAction(): void {
    this.act = null;
  }

  public die(): void {
    this.dead = true;
    this.act = null;
  }

  public revive(): void {
    this.dead = false;
    this.deadW = 0;
    this.act = null;
  }

  public update(dt: number, ratio: number, combat: boolean): void {
    dt = Math.min(dt, 1 / 20);
    if (dt <= 0) return;
    this.t += dt;
    const r = this.root;
    if (!this.hasPrev) {
      this.prevPos.copy(r.position);
      this.prevYaw = r.rotation.y;
      this.hasPrev = true;
    }
    const inv = 1 / (dt * (r.scale.x || 1));
    const vx = (r.position.x - this.prevPos.x) * inv;
    const vz = (r.position.z - this.prevPos.z) * inv;
    const vy = (r.position.y - this.prevPos.y) * inv;
    this.prevPos.copy(r.position);
    const yaw = r.rotation.y;
    const lz = vx * Math.sin(yaw) + vz * Math.cos(yaw);
    this.vLZ = damp(this.vLZ, Math.abs(lz) > 40 ? 0 : lz, 12, dt);
    const dyaw = wrapAngle(yaw - this.prevYaw);
    this.prevYaw = yaw;
    this.yawRate = damp(this.yawRate, clamp(dyaw / dt, -10, 10), 10, dt);
    const moving = ratio > 0.05 && !this.dead;
    this.vEff = damp(this.vEff, moving ? clamp(Math.max(Math.abs(this.vLZ), ratio * 3), 0.5, 16) : 0, 8, dt);
    const spd = clamp(this.vEff / 8, 0, 1.4);
    this.combatW = damp(this.combatW, combat && !this.dead ? 1 : 0, 6, dt);
    this.deadW = damp(this.deadW, this.dead ? 1 : 0, this.dead ? 3.2 : 5, dt);

    let u = -1;
    if (this.act) {
      this.actT += dt;
      u = this.actT / this.actDur;
      if (u >= 1) {
        this.act = null;
        u = -1;
      }
    }
    const env = envelopes(this.act, u);
    this.pitchSm = damp(this.pitchSm, clamp(-vy * 0.04, -0.4, 0.4) + spd * 0.06, 6, dt);
    this.bankSm = damp(this.bankSm, clamp(-this.yawRate * 0.12, -0.6, 0.6), 6, dt);

    const c: SoftCtx = {
      ...env,
      dt,
      t: this.t,
      spd,
      combat: this.combatW,
      dead: this.deadW,
      bank: this.bankSm,
      pitch: this.pitchSm,
      yawRate: this.yawRate,
      phase: this.phase,
    };
    this.pose(c);
    this.group.updateWorldMatrix(true, true);
    this.fx(c);
    this.wisps.update(dt, this.root);
    this.puffs.update(dt, this.root);
  }

  // ---------------- subclass hooks ----------------
  /** write spine points / roll, fin parameters and the body transform for this frame, then re-skin */
  protected abstract pose(c: SoftCtx): void;
  /** emit particles etc. (matrices are current) */
  protected fx(_c: SoftCtx): void {
    void _c;
  }
  protected onAction(_k: CreatureAction): void {
    void _k;
  }

  // ---------------- helpers ----------------
  /** place + orient the head group on spine ring 0 (forward = -tangent) */
  protected placeHead(f = 0, extra?: THREE.Euler): void {
    this.spine.frameAt(f, _x, _y, _z);
    this.spine.at(f, _v);
    // basis columns: right = -S, up = U, forward = -T
    _m.makeBasis(_x.negate(), _y, _z.negate());
    this.head.quaternion.setFromRotationMatrix(_m);
    if (extra) this.head.quaternion.multiply(new THREE.Quaternion().setFromEuler(extra));
    this.head.position.copy(_v);
  }

  /** world position of a point in the group's local frame (matrices must be current) */
  protected world(p: THREE.Vector3, out: THREE.Vector3 = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(p).applyMatrix4(this.group.matrixWorld);
  }

  protected mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, p: V3 = [0, 0, 0], s?: V3 | number, r?: V3, shadow = true): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(p[0], p[1], p[2]);
    if (typeof s === 'number') m.scale.setScalar(s);
    else if (s) m.scale.set(s[0], s[1], s[2]);
    if (r) m.rotation.set(r[0], r[1], r[2]);
    m.castShadow = shadow;
    parent.add(m);
    return m;
  }

  protected ell(parent: THREE.Object3D, mat: THREE.Material, p: V3, s: V3, r?: V3): THREE.Mesh {
    return this.mesh(parent, UNIT_SPHERE, mat, p, s, r);
  }

  /** a standard vertex-coloured creature material that takes the hit flash */
  protected skin(rough = 0.5, metal = 0.1): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal, side: THREE.DoubleSide });
    this.flashMats.push(m);
    return m;
  }

  /** a plain coloured creature material that takes the hit flash */
  protected flat(color: THREE.ColorRepresentation, rough = 0.5, metal = 0.1): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
    this.flashMats.push(m);
    return m;
  }

  /** translucent glowing fin / membrane material (vertex colour + alpha) */
  protected veil(emissive: THREE.Color, k = 0.35): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      vertexColors: true,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      roughness: 0.55,
      metalness: 0,
      emissive,
      emissiveIntensity: k,
    });
  }

  protected glowMat(c: THREE.Color, gain = 1): THREE.MeshBasicMaterial {
    const m = new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(gain), toneMapped: false });
    return m;
  }

  /** death: sink to the ground and turn belly-up */
  protected lieY(): number {
    return 0.24;
  }

  /** an anchor emitter helper: a stream of particles from a world point */
  protected spark(at: THREE.Vector3, vel: THREE.Vector3, life: number, size: number, color: THREE.Color): void {
    this.wisps.emit(at, vel, life, size, color);
  }
}

