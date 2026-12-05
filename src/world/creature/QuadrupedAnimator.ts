// Ground-locked IK gait + combat actions for QuadrupedModel.
//  - stride length and cadence are derived from the measured ground speed, so paws plant instead of skating
//  - walk (lateral sequence) -> trot (diagonals) -> canter -> bounding gallop, blended by speed
//  - body bob / pitch / roll, neck + head counter-motion, tail & ear secondary motion
//  - actions (pounce, swipe, rear-up slam, gore, roar, hurt, dodge) and a limp death collapse
import * as THREE from 'three';
import { TAU, clamp, damp, lerp, smin, solveTwoBone, sstep, wrapAngle } from '../ronin/RoninKit';
import type { QuadrupedModel } from './QuadrupedModel';
import { radiusAt } from './CreatureKit';

export type CreatureAction = 'pounce' | 'swipe' | 'slam' | 'gore' | 'roar' | 'hurt' | 'dodge' | 'dive' | 'taunt';

interface QGait {
  S: number; // half-stride as a fraction of the leg's max comfortable excursion
  D: number; // duty factor
  lift: number;
  bob: number;
  pitch: number;
  roll: number;
  off: [number, number, number, number]; // FL FR HL HR phase offsets
}

const WALK: [number, number, number, number] = [0.25, 0.75, 0.0, 0.5];
const TROT: [number, number, number, number] = [0.0, 0.5, 0.5, 0.0];
const GALLOP: [number, number, number, number] = [0.5, 0.6, 0.0, 0.1];

const GAITS: [number, QGait][] = [
  [0.0, { S: 0.25, D: 0.74, lift: 0.01, bob: 0, pitch: 0, roll: 0, off: WALK }],
  [0.7, { S: 0.45, D: 0.72, lift: 0.035, bob: 0.004, pitch: 0.004, roll: 0.025, off: WALK }],
  [1.6, { S: 0.7, D: 0.68, lift: 0.06, bob: 0.01, pitch: 0.008, roll: 0.035, off: WALK }],
  [2.6, { S: 0.8, D: 0.58, lift: 0.085, bob: 0.02, pitch: 0.012, roll: 0.02, off: [0.1, 0.6, 0.55, 0.05] }],
  [3.8, { S: 0.9, D: 0.48, lift: 0.1, bob: 0.03, pitch: 0.02, roll: 0.012, off: TROT }],
  [5.5, { S: 0.95, D: 0.36, lift: 0.12, bob: 0.05, pitch: 0.05, roll: 0.01, off: [0.2, 0.52, 0.28, 0.04] }],
  [7.5, { S: 1.0, D: 0.26, lift: 0.14, bob: 0.075, pitch: 0.1, roll: 0.012, off: GALLOP }],
  [11.5, { S: 1.0, D: 0.22, lift: 0.15, bob: 0.085, pitch: 0.12, roll: 0.012, off: GALLOP }],
  [18.0, { S: 1.0, D: 0.19, lift: 0.16, bob: 0.09, pitch: 0.12, roll: 0.012, off: GALLOP }],
];

function sampleGait(v: number, o: QGait): void {
  let i = 0;
  while (i < GAITS.length - 2 && v > GAITS[i + 1][0]) i++;
  const [v0, a] = GAITS[i];
  const [v1, b] = GAITS[i + 1];
  const t = clamp((v - v0) / (v1 - v0), 0, 1);
  o.S = lerp(a.S, b.S, t);
  o.D = lerp(a.D, b.D, t);
  o.lift = lerp(a.lift, b.lift, t);
  o.bob = lerp(a.bob, b.bob, t);
  o.pitch = lerp(a.pitch, b.pitch, t);
  o.roll = lerp(a.roll, b.roll, t);
  for (let k = 0; k < 4; k++) o.off[k] = lerp(a.off[k], b.off[k], t);
}

class LegAct {
  x = 0;
  y = 0;
  z = 0;
  pitch = 0;
}

class QPose {
  y = 0;
  z = 0;
  pitch = 0;
  roll = 0;
  yaw = 0;
  neck = 0;
  neck2 = 0;
  head = 0;
  headYaw = 0;
  headRoll = 0;
  jaw = 0;
  tail = 0;
  tailYaw = 0;
  ears = 0;
  leg = [new LegAct(), new LegAct(), new LegAct(), new LegAct()];
  reset(): void {
    this.y = this.z = this.pitch = this.roll = this.yaw = 0;
    this.neck = this.neck2 = this.head = this.headYaw = this.headRoll = this.jaw = 0;
    this.tail = this.tailYaw = this.ears = 0;
    for (const l of this.leg) l.x = l.y = l.z = l.pitch = 0;
  }
}

const seg = (u: number, a: number, b: number): number => clamp((u - a) / (b - a), 0, 1);
const ease = (x: number): number => x * x * (3 - 2 * x);
const frac = (x: number): number => x - Math.floor(x);

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _qU = new THREE.Quaternion();
const _qL = new THREE.Quaternion();
const _qB = new THREE.Quaternion();
const _qF = new THREE.Quaternion();
const _qD = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
const _inv = new THREE.Matrix4();

export class QuadrupedAnimator {
  private t = Math.random() * 20;
  private phase = 0;
  private vEff = 0;
  private gaitW = 0;
  private combatW = 0;
  private gallopW = 0;
  private readonly g: QGait = { S: 0.5, D: 0.7, lift: 0, bob: 0, pitch: 0, roll: 0, off: [0, 0, 0, 0] };
  private sMax = 0.2;

  // root-motion measurement
  private hasPrev = false;
  private prevPos = new THREE.Vector3();
  private prevYaw = 0;
  private vLX = 0;
  private vLZ = 0;
  private aLX = 0;
  private aLZ = 0;
  private yawRate = 0;
  private yRate = 0;
  private bobAcc = 0;
  private prevBodyY = 0;
  private bodyVY = 0;

  // actions
  private act: CreatureAction | null = null;
  private actT = 0;
  private actDur = 0.6;
  private swipeSide = 1;
  private dead = false;
  private deadW = 0;
  private deadSide = 1;
  private readonly P = new QPose();
  private readonly A = new QPose();

  // smoothed pose values
  private bodyY = 0;
  private yawLook = 0;
  private lookTarget = 0;
  private lookTimer = 2;
  private earFlick = [0, 0];
  private earTimer = [1.5, 2.2];
  private pawW = [0, 0, 0, 0];

  // lying down beside an idle hero / a burst of joy (petted, just evolved)
  private resting = false;
  private restW = 0;
  private lieDepth = 0;
  private happyT = 0;
  private happyW = 0;

  // a ridden leap: the beast leaves the ground under its rider
  private airH = 0;
  private airVyIn = 0;
  private airW = 0;
  private airVy = 0;
  private wasAir = false;
  private landT = 0;

  constructor(private readonly m: QuadrupedModel, private readonly root: THREE.Object3D) {
    // widest comfortable half-stride: the ankle must stay within reach of the joint at standing height
    let s = Infinity;
    for (const l of m.legs) {
      const reach = (l.d.L1 + l.d.L2) * 0.97;
      const vert = l.joint.y - l.d.L3 * 0.95;
      s = Math.min(s, Math.sqrt(Math.max(0.0004, reach * reach - vert * vert)));
    }
    this.sMax = clamp(s, 0.1, 0.5);
    // how far the torso sinks when it lies down: until its belly is on the ground
    this.lieDepth = Math.max(0.1, m.cfg.cy - radiusAt(m.cfg.ctrl, 0) * m.cfg.sy * 0.9);
  }

  /** lie down (only while it stands still and nothing else is going on) */
  public setResting(resting: boolean): void {
    this.resting = resting;
  }

  /** wag and bounce for a moment */
  public setHappy(seconds: number): void {
    this.happyT = Math.max(this.happyT, seconds);
  }

  /** the mount is leaping under its rider: `height` metres above the ground, `vy` its vertical speed */
  public setAir(height: number, vy: number): void {
    this.airH = height;
    this.airVyIn = vy;
  }

  public get isDead(): boolean {
    return this.dead;
  }

  /** 0..1 progress of the running action, -1 when none */
  public get actionProgress(): number {
    return this.act ? clamp(this.actT / this.actDur, 0, 1) : -1;
  }

  public get currentAction(): CreatureAction | null {
    return this.act;
  }

  public playAction(kind: CreatureAction, duration: number): void {
    if (this.dead) return;
    this.act = kind;
    this.actT = 0;
    this.actDur = Math.max(0.12, duration);
    if (kind === 'swipe') this.swipeSide *= -1;
  }

  public cancelAction(): void {
    this.act = null;
  }

  public die(): void {
    this.dead = true;
    this.act = null;
    this.deadSide = Math.random() < 0.5 ? -1 : 1;
  }

  public revive(): void {
    this.dead = false;
    this.deadW = 0;
    this.act = null;
  }

  // =================================================================================================================
  public update(dt: number, ratio: number, combat: boolean): void {
    dt = Math.min(dt, 1 / 20);
    if (dt <= 0) return;
    this.t += dt;
    const m = this.m;

    this.measure(dt);

    // ---- locomotion state ----
    const moving = ratio > 0.05 && !this.dead;
    const vMeas = Math.hypot(this.vLX, this.vLZ);
    const vWant = moving ? clamp(Math.max(vMeas, 0.34 * ratio * 6.5), 0.5, 18) : 0;
    this.vEff = damp(this.vEff, vWant, 12, dt);
    // in the air the legs leave the gait and take the leap pose
    const air = this.airH > 0.05 && !this.dead && !this.act;
    this.airW = damp(this.airW, air ? 1 : 0, air ? 16 : 10, dt);
    this.airVy = damp(this.airVy, clamp(this.airVyIn / 7, -1, 1), 12, dt);
    if (this.wasAir && !air) this.landT = 0.3;
    this.wasAir = air;
    this.landT = Math.max(0, this.landT - dt);
    this.gaitW = sstep(0.12, 0.55, this.vEff) * (1 - this.airW);
    this.restW = damp(this.restW, this.resting && !moving && !this.dead && !this.act ? 1 : 0, 3, dt);
    this.happyT = Math.max(0, this.happyT - dt);
    this.happyW = damp(this.happyW, this.happyT > 0 ? 1 : 0, 7, dt);
    this.combatW = damp(this.combatW, combat && !this.dead ? 1 : 0, 6, dt);
    this.deadW = damp(this.deadW, this.dead ? 1 : 0, this.dead ? 7 : 5, dt);
    const g = this.g;
    sampleGait(this.vEff, g);
    this.gallopW = sstep(m.cfg.tune.gallopAt * 0.75, m.cfg.tune.gallopAt * 1.25, this.vEff);
    const S = Math.max(0.04, g.S * this.sMax * m.cfg.tune.stride);
    const D = g.D;
    const cad = this.vEff > 0.05 ? Math.max(0.35, (this.vEff * D) / (2 * S)) : 0;
    if (this.gaitW < 0.03) this.phase = 0;
    else this.phase = frac(this.phase + cad * dt);

    // ---- action timeline ----
    this.A.reset();
    let aw = 0;
    if (this.act) {
      this.actT += dt;
      const u = this.actT / this.actDur;
      if (u >= 1) {
        this.act = null;
      } else {
        this.fillAction(this.act, u, this.A);
        aw = sstep(0, 0.08, u) * (1 - sstep(0.9, 1, u));
        if (this.act === 'hurt' || this.act === 'dodge') aw = Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 0.7;
      }
    }

    this.composePose(dt, S, D, aw);
    this.applyIK(dt, S, D);
    this.secondary(dt, combat);
  }

  // =================================================================================================================
  private measure(dt: number): void {
    const r = this.root;
    if (!this.hasPrev) {
      this.prevPos.copy(r.position);
      this.prevYaw = r.rotation.y;
      this.hasPrev = true;
    }
    const inv = 1 / (dt * (r.scale.x || 1));
    let vx = (r.position.x - this.prevPos.x) * inv;
    let vz = (r.position.z - this.prevPos.z) * inv;
    const vy = (r.position.y - this.prevPos.y) * inv;
    if (Math.hypot(vx, vz) > 40) {
      vx = 0;
      vz = 0;
    }
    this.prevPos.copy(r.position);
    const yaw = r.rotation.y;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const lx = vx * c - vz * s;
    const lz = vx * s + vz * c;
    const pX = this.vLX;
    const pZ = this.vLZ;
    this.vLX = damp(this.vLX, lx, 14, dt);
    this.vLZ = damp(this.vLZ, lz, 14, dt);
    this.aLX = damp(this.aLX, clamp((this.vLX - pX) / dt, -80, 80), 12, dt);
    this.aLZ = damp(this.aLZ, clamp((this.vLZ - pZ) / dt, -80, 80), 12, dt);
    const dyaw = wrapAngle(yaw - this.prevYaw);
    this.prevYaw = yaw;
    this.yawRate = damp(this.yawRate, clamp(dyaw / dt, -12, 12), 12, dt);
    this.yRate = damp(this.yRate, clamp(vy, -30, 30), 12, dt);
  }

  // =================================================================================================================
  // actions: each fills the additive pose A (offsets from the locomotion/idle pose)
  // =================================================================================================================
  private fillAction(kind: CreatureAction, u: number, A: QPose): void {
    const sp = this.m.cfg.species;
    switch (kind) {
      case 'pounce': {
        const coil = ease(seg(u, 0, 0.26)) * (1 - ease(seg(u, 0.26, 0.34)));
        const l = seg(u, 0.26, 0.6);
        const arc = Math.sin(Math.PI * l) * (u < 0.6 ? 1 : 0);
        const flight = ease(seg(u, 0.26, 0.4)) * (1 - ease(seg(u, 0.56, 0.7)));
        const k = seg(u, 0.58, 0.72);
        const rec = seg(u, 0.7, 1);
        A.y = -0.13 * coil + 0.34 * arc;
        A.pitch = 0.1 * coil + lerp(-0.4, 0.5, l) * flight * (1 - rec);
        A.z = -0.08 * coil + 0.12 * flight;
        A.neck = 0.18 * flight;
        A.head = -0.25 * flight + 0.55 * ease(k) * (1 - rec) + 0.2 * coil;
        A.jaw = 0.62 * flight * (1 - ease(k)) + 0.1 * coil;
        A.tail = 0.5 * flight + 0.3 * coil;
        A.ears = 0.7 * flight;
        for (const i of [0, 1]) {
          const lg = A.leg[i];
          lg.z = 0.32 * flight * (1 - ease(k)) - 0.08 * coil;
          lg.y = 0.16 * flight - 0.14 * ease(k) * (1 - rec) * flight;
          lg.pitch = -0.4 * flight;
        }
        for (const i of [2, 3]) {
          const lg = A.leg[i];
          lg.z = -0.22 * flight + 0.1 * coil;
          lg.y = 0.1 * flight;
          lg.pitch = 0.7 * flight;
        }
        break;
      }
      case 'swipe': {
        const wind = ease(seg(u, 0, 0.3)) * (1 - ease(seg(u, 0.3, 0.42)));
        const strike = ease(seg(u, 0.3, 0.5)) * (1 - ease(seg(u, 0.5, 0.8)));
        const side = this.swipeSide;
        A.y = 0.05 * wind - 0.03 * strike;
        A.pitch = -0.16 * wind + 0.12 * strike;
        A.roll = -side * 0.12 * wind + side * 0.14 * strike;
        A.yaw = -side * 0.1 * wind + side * 0.2 * strike;
        A.head = -0.1 * wind + 0.3 * strike;
        A.headYaw = -side * 0.35 * wind + side * 0.4 * strike;
        A.jaw = 0.45 * strike;
        A.tail = 0.3 * wind;
        const swiper = side > 0 ? 0 : 1;
        const lg = A.leg[swiper];
        lg.z = -0.14 * wind + 0.42 * strike;
        lg.y = 0.34 * wind + 0.08 * strike;
        lg.x = -side * 0.1 * wind - side * 0.16 * strike;
        lg.pitch = 0.5 * wind - 0.3 * strike;
        if (sp === 'bear') {
          const other = A.leg[1 - swiper];
          other.y = 0.1 * wind;
        }
        break;
      }
      case 'slam': {
        const rear = ease(seg(u, 0, 0.42));
        const crash = ease(seg(u, 0.42, 0.56));
        const rec = ease(seg(u, 0.62, 1));
        const up = rear * (1 - crash);
        A.pitch = -0.52 * up + 0.2 * crash * (1 - rec);
        A.y = 0.22 * up - 0.12 * crash * (1 - rec);
        A.z = -0.16 * up + 0.12 * crash * (1 - rec);
        A.neck = -0.2 * up + 0.2 * crash * (1 - rec);
        A.head = -0.35 * up + 0.3 * crash * (1 - rec);
        A.jaw = 0.5 * up;
        A.tail = 0.4 * up;
        A.ears = 0.5 * up;
        for (const i of [0, 1]) {
          const lg = A.leg[i];
          lg.y = 0.62 * up + 0.02 * crash;
          lg.z = 0.08 * up + 0.34 * crash * (1 - rec);
          lg.x = (i === 0 ? 1 : -1) * 0.04 * up;
          lg.pitch = -0.9 * up;
        }
        for (const i of [2, 3]) A.leg[i].z = -0.06 * up;
        break;
      }
      case 'gore': {
        const lower = ease(seg(u, 0, 0.32)) * (1 - ease(seg(u, 0.32, 0.46)));
        const thrust = ease(seg(u, 0.3, 0.46)) * (1 - ease(seg(u, 0.56, 0.9)));
        const toss = ease(seg(u, 0.44, 0.6)) * (1 - ease(seg(u, 0.64, 1)));
        A.y = -0.05 * lower;
        A.pitch = 0.08 * lower - 0.06 * toss;
        A.z = 0.1 * thrust;
        A.neck = 0.55 * lower + 0.1 * thrust - 0.55 * toss;
        A.neck2 = 0.3 * lower - 0.3 * toss;
        A.head = 0.6 * lower + 0.2 * thrust - 0.95 * toss;
        A.jaw = 0.2 * toss;
        A.tail = 0.4 * thrust;
        // stamp / paw the ground, then rear the forelegs on the toss
        A.leg[0].y = 0.16 * lower * Math.max(0, Math.sin(this.t * 24)) + 0.3 * toss;
        A.leg[1].y = 0.12 * lower * Math.max(0, -Math.sin(this.t * 24)) + 0.3 * toss;
        A.leg[0].z = 0.16 * thrust;
        A.leg[1].z = 0.16 * thrust;
        break;
      }
      case 'roar':
      case 'taunt': {
        const w = Math.sin(Math.PI * Math.min(1, u * 1.1));
        A.y = 0.04 * w;
        A.pitch = -0.2 * w;
        A.neck = -0.3 * w;
        A.head = -0.55 * w;
        A.jaw = (0.45 + 0.25 * Math.sin(this.t * 14)) * w;
        A.tail = 0.5 * w;
        A.ears = 0.6 * w;
        A.leg[0].z = 0.06 * w;
        A.leg[1].z = 0.06 * w;
        break;
      }
      case 'hurt': {
        const w = Math.sin(Math.PI * Math.min(1, u * 1.1));
        A.z = -0.14 * w;
        A.y = -0.03 * w;
        A.pitch = -0.22 * w;
        A.roll = 0.1 * w * (this.swipeSide);
        A.neck = -0.25 * w;
        A.head = 0.4 * w;
        A.headRoll = 0.2 * w;
        A.jaw = 0.3 * w;
        A.tail = 0.7 * w;
        A.ears = 1.0 * w;
        for (const i of [0, 1]) {
          A.leg[i].y = 0.06 * w;
          A.leg[i].z = 0.08 * w;
        }
        break;
      }
      case 'dodge': {
        const w = Math.sin(Math.PI * u);
        A.y = 0.1 * w;
        A.pitch = -0.12 * w;
        A.roll = 0.16 * w;
        A.head = -0.1 * w;
        A.tail = 0.4 * w;
        for (let i = 0; i < 4; i++) A.leg[i].y = 0.08 * w;
        break;
      }
      case 'dive': {
        const w = Math.sin(Math.PI * Math.min(1, u * 1.05));
        A.pitch = 0.5 * w;
        A.neck = 0.2 * w;
        A.y = 0.1 * w;
        break;
      }
    }
  }

  // =================================================================================================================
  private composePose(dt: number, S: number, D: number, aw: number): void {
    const m = this.m;
    const cfg = m.cfg;
    const g = this.g;
    const t = this.t;
    const P = this.P;
    const A = this.A;
    P.reset();
    const gw = this.gaitW;
    const cw = this.combatW;
    const breathe = Math.sin(t * (1.9 + cw * 1.8));

    // ---- idle / combat-idle base ----
    P.y = -cfg.tune.crouch * cw + breathe * 0.006 * (1 - gw);
    const idle = 1 - gw;
    // Slow breathing and a subtle weight transfer keep a waiting companion alive without moving its paws.
    const weight = Math.sin(t * 0.72 + 0.8) * idle;
    P.pitch = 0.05 * cw + breathe * 0.012 * idle;
    P.roll = weight * 0.018;
    P.neck = 0.08 * cw + breathe * 0.025 * idle;
    P.head = 0.16 * cw + Math.sin(t * 0.7) * 0.035 - breathe * 0.008 * idle;
    P.jaw = (0.1 + Math.abs(breathe) * 0.1) * cw;
    P.tail = 0.4 * cw;
    P.ears = 0.3 * cw;

    // lying down beside an idle hero; a happy beast bounces on its paws with its mouth open
    const rw = this.restW * (1 - gw);
    if (rw > 0.001) {
      P.y -= rw * this.lieDepth;
      P.pitch -= rw * 0.07;
      P.neck += rw * 0.16;
      P.head -= rw * 0.05;
      P.jaw += rw * 0.06;
      P.ears *= 1 - rw * 0.7;
      P.tail *= 1 - rw * 0.6;
    }
    if (this.happyW > 0.001) {
      P.y += Math.abs(Math.sin(t * 10)) * 0.05 * this.happyW;
      P.head -= 0.18 * this.happyW;
      P.jaw += 0.3 * this.happyW;
    }

    // head look-around when idling
    this.lookTimer -= dt;
    if (this.lookTimer <= 0) {
      this.lookTarget = (Math.random() - 0.5) * 0.9;
      this.lookTimer = 1.5 + Math.random() * 3.2;
    }
    this.yawLook = damp(this.yawLook, this.lookTarget * (1 - gw * 0.8) * (1 - cw * 0.6), 2.6, dt);
    P.headYaw = this.yawLook + Math.sin(t * 0.4) * 0.05;

    // ---- gait body motion ----
    if (gw > 0.001) {
      const ph = this.phase;
      const gal = this.gallopW;
      const phiB = lerp(0, -0.6 * Math.PI, gal);
      const bobWave = 0.5 - 0.5 * Math.cos(2 * TAU * ph + phiB);
      P.y += g.bob * cfg.tune.bob * bobWave * gw - g.bob * cfg.tune.bob * 0.35 * gw;
      P.pitch += cfg.tune.pitch * (g.pitch / 0.12) * Math.sin(TAU * (ph - 0.3)) * gal * gw + 0.02 * gw;
      P.pitch += g.pitch * 0.5 * Math.sin(2 * TAU * ph + 1.0) * (1 - gal) * gw;
      P.roll += g.roll * Math.sin(TAU * ph) * gw;
      P.yaw += g.roll * 0.9 * Math.sin(TAU * ph + 0.6) * (1 - gal) * gw;
      // head & neck stabilise against the bounce
      P.head += -0.5 * P.pitch * 0 - g.pitch * 1.4 * Math.sin(TAU * (ph - 0.3)) * gal * gw + Math.sin(2 * TAU * ph) * 0.05 * (1 - gal) * gw;
      P.neck += 0.1 * gw * gal;
      P.tail += 0.35 * gw * gal + 0.1 * gw;
      P.jaw += 0.18 * gw * gal;
      P.ears += 0.4 * gw * gal;
    }

    // ---- ridden leap: forelegs tucked, hind legs trailing, the body following the arc; a squash as it lands ----
    const lw = this.airW;
    if (lw > 0.001) {
      const up = this.airVy; // +1 climbing, -1 dropping
      P.pitch += -0.3 * up * lw;
      P.neck += (0.12 - 0.1 * up) * lw;
      P.head += 0.1 * up * lw;
      P.tail += 0.5 * lw;
      P.ears += 0.5 * lw;
      for (const i of [0, 1]) {
        const lg = P.leg[i];
        lg.z += 0.2 * lw;
        lg.y += (0.2 - 0.06 * up) * lw;
        lg.pitch += -0.55 * lw;
      }
      for (const i of [2, 3]) {
        const lg = P.leg[i];
        lg.z += -0.2 * lw;
        lg.y += (0.16 - 0.05 * up) * lw;
        lg.pitch += 0.65 * lw;
      }
    }
    if (this.landT > 0) {
      const sq = Math.sin(Math.PI * (1 - this.landT / 0.3));
      P.y -= 0.09 * sq;
      P.pitch += 0.05 * sq;
      P.neck += 0.1 * sq;
      P.head += 0.12 * sq;
    }

    // ---- blend action ----
    P.y += A.y * aw;
    P.z += A.z * aw;
    P.pitch += A.pitch * aw;
    P.roll += A.roll * aw;
    P.yaw += A.yaw * aw;
    P.neck += A.neck * aw;
    P.neck2 += A.neck2 * aw;
    P.head += A.head * aw;
    P.headYaw += A.headYaw * aw;
    P.headRoll += A.headRoll * aw;
    P.jaw += A.jaw * aw;
    P.tail += A.tail * aw;
    P.tailYaw += A.tailYaw * aw;
    P.ears += A.ears * aw;
    for (let i = 0; i < 4; i++) {
      P.leg[i].x += A.leg[i].x * aw;
      P.leg[i].y += A.leg[i].y * aw;
      P.leg[i].z += A.leg[i].z * aw;
      P.leg[i].pitch += A.leg[i].pitch * aw;
    }
    void S;
    void D;
  }

  // =================================================================================================================
  private applyIK(dt: number, S: number, D: number): void {
    const m = this.m;
    const cfg = m.cfg;
    const P = this.P;
    const g = this.g;
    const body = m.group;
    const dw = this.deadW;
    const cw = this.combatW;
    const gw = this.gaitW;

    // ---- foot targets in root space ----
    const tx: number[] = [0, 0, 0, 0];
    const ty: number[] = [0, 0, 0, 0];
    const tz: number[] = [0, 0, 0, 0];
    const tp: number[] = [0, 0, 0, 0];
    const stanceStagger = [0.1, -0.04, -0.07, 0.04]; // combat stance: staggered paws
    for (let i = 0; i < 4; i++) {
      const leg = m.legs[i];
      // standing / combat stance
      let x = leg.restX + leg.side * 0.03 * cw;
      let z = leg.restZ + stanceStagger[i] * cw;
      let y = 0;
      let p = 0;
      if (gw > 0.001) {
        const ph = frac(this.phase + g.off[i]);
        let gz: number;
        let gy = 0;
        let gp = 0;
        if (ph < D) {
          const s = ph / D;
          gz = leg.restZ + S * (1 - 2 * s);
          gp = 0.45 * sstep(0.72, 1.0, s) * (leg.hind ? 1 : 0.6) - 0.08 * (1 - sstep(0, 0.2, s));
        } else {
          const k = (ph - D) / (1 - D);
          const e = ease(k);
          gz = leg.restZ - S + 2 * S * e;
          const lift = g.lift * cfg.tune.lift;
          gy = lift * Math.pow(Math.sin(Math.PI * Math.min(1, k * 1.04)), 0.85);
          gp = (leg.hind ? 0.85 : 0.65) * Math.sin(Math.PI * k) * (1 - 0.4 * k);
          if (cfg.species === 'bear') gp *= 0.45;
        }
        z = lerp(z, gz, gw);
        y = lerp(y, gy, gw);
        p = lerp(p, gp, gw);
      }
      // action offsets (rear / swipe / pounce)
      x += P.leg[i].x;
      y += P.leg[i].y;
      z += P.leg[i].z;
      p += P.leg[i].pitch;
      tx[i] = x;
      ty[i] = y;
      tz[i] = z;
      tp[i] = p;
    }

    // ---- body transform ----
    // the reach limit keeps planted paws on the ground: the body may not rise above what the legs allow
    let py = P.y;
    if (dw < 0.5) {
      let maxY = Infinity;
      for (let i = 0; i < 4; i++) {
        const leg = m.legs[i];
        const L3 = leg.d.L3;
        const ankleY = ty[i] + L3 * Math.cos(tp[i]) + 0.03 * Math.sin(tp[i]);
        const dz = tz[i] + L3 * Math.sin(tp[i]) - leg.joint.z - P.z;
        const dx = tx[i] - leg.joint.x * 1;
        const reach = (leg.d.L1 + leg.d.L2) * 0.992;
        const vert = Math.sqrt(Math.max(0.0004, reach * reach - dx * dx - dz * dz));
        maxY = Math.min(maxY, ankleY + vert - leg.joint.y);
      }
      py = smin(py, maxY, 0.03);
    }
    this.bodyY = damp(this.bodyY, py, 60, dt);
    const by = dw < 0.5 ? Math.min(this.bodyY, py + 0.02) : py;
    body.rotation.set(P.pitch, P.yaw, P.roll, 'YXZ');
    body.position.set(0, by, P.z);
    // lying on its side when dead: rotate about the torso centre and rest it on the ground
    if (dw > 0.001) {
      const rollDead = this.deadSide * 1.42 * dw;
      body.rotation.set(P.pitch * (1 - dw) + 0.05 * dw, P.yaw, P.roll * (1 - dw) + rollDead, 'YXZ');
      _qB.setFromEuler(body.rotation);
      _v1.set(0, cfg.cy, 0).applyQuaternion(_qB);
      const restH = 0.17 * dw + (cfg.cy) * (1 - dw);
      body.position.set(-_v1.x * dw, restH - _v1.y * dw + by * (1 - dw), P.z * (1 - dw) - _v1.z * dw);
    }
    body.updateMatrix();
    _inv.copy(body.matrix).invert();
    _qB.copy(body.quaternion);

    // ---- IK per leg ----
    for (let i = 0; i < 4; i++) {
      const leg = m.legs[i];
      const L3 = leg.d.L3;
      const p = tp[i];
      // ankle target in root space
      _v1.set(tx[i], ty[i] + L3 * Math.cos(p) + 0.03 * Math.sin(p), tz[i] + L3 * Math.sin(p) - 0.03 * Math.cos(p));
      // -> body space, relative to the joint
      _v1.applyMatrix4(_inv).sub(leg.joint);
      solveTwoBone(_v1, leg.d.L1, leg.d.L2, leg.pole, _qU, _qL);
      leg.upper.quaternion.copy(_qU);
      leg.lower.quaternion.copy(_qL);
      // foot orientation: pitch about X (world), kept level against body motion
      _e.set(p, 0, 0, 'YXZ');
      _qF.setFromEuler(_e);
      _q1.copy(_qB).multiply(_qU).multiply(_qL).invert();
      leg.foot.quaternion.copy(_q1).multiply(_qB).multiply(_qF);
      void _q2;
    }

    // death: limp legs
    if (dw > 0.001) {
      for (let i = 0; i < 4; i++) {
        const leg = m.legs[i];
        const sgn = leg.side;
        _e.set(-0.35 + (leg.hind ? 0.8 : -0.1) + Math.sin(i * 2.1) * 0.15, 0, sgn * 0.45, 'XYZ');
        _qD.setFromEuler(_e);
        leg.upper.quaternion.slerp(_qD, dw);
        _e.set(0.95 + (leg.hind ? 0.1 : 0), 0, 0, 'XYZ');
        _qD.setFromEuler(_e);
        leg.lower.quaternion.slerp(_qD, dw);
        _e.set(0.35, 0, 0, 'XYZ');
        _qD.setFromEuler(_e);
        leg.foot.quaternion.slerp(_qD, dw);
      }
    }

    // ---- neck / head / jaw ----
    const neckSegs = m.neck;
    const n0 = m.neckRest[0];
    neckSegs[0].rotation.set(n0 + P.neck * (1 - dw) + 0.5 * dw, this.neckYaw(P.headYaw * 0.4), 0);
    if (neckSegs.length > 1) {
      neckSegs[1].rotation.set(m.neckRest[1] + P.neck2 + P.neck * 0.6 * (1 - dw), this.neckYaw(P.headYaw * 0.6), 0);
    }
    m.head.rotation.set(m.headRestRot + P.head * (1 - dw) + 0.6 * dw - (neckSegs.length > 0 ? 0 : 0), P.headYaw * (neckSegs.length > 1 ? 0.5 : 0.7), P.headRoll);
    m.jaw.rotation.x = Math.max(0, P.jaw) * (1 - dw) + 0.25 * dw;
    void cw;
  }

  private neckYaw(y: number): number {
    return y;
  }

  // =================================================================================================================
  private secondary(dt: number, combat: boolean): void {
    const m = this.m;
    const t = this.t;
    const P = this.P;
    const gw = this.gaitW;
    const dw = this.deadW;
    const gust = 0.55 + 0.45 * Math.sin(t * 0.37) * Math.sin(t * 0.81 + 1);

    // A quick, asymmetric-in-time blink makes idle beasts feel alive. It is
    // driven by the simulation clock, and closes gradually when defeated.
    const blinkPhase = frac(t / 5.4);
    const blink = sstep(0, 0.022, blinkPhase) * (1 - sstep(0.022, 0.055, blinkPhase));
    const eyeHeight = 1 - 0.94 * Math.max(blink * (1 - dw), dw);
    for (const eye of m.eyes) eye.scale.y = eyeHeight;

    // tails: pitch lifted by the pose, swung by lateral acceleration & wag
    for (const tail of m.tails) {
      tail.base.rotation.x = tail.restPitch + (P.tail * 0.9) * (1 - dw) - 0.4 * dw;
      tail.base.rotation.y = tail.side * 0.0 + P.tailYaw * (1 - dw) + Math.sin(t * (combat ? 5.5 : 1.7) + tail.side) * (combat ? 0.14 : 0.1 + gw * 0.08) * (1 - dw);
      const wag = Math.sin(t * (combat ? 6.2 : 2.4) + tail.side * 0.7) * (combat ? 5 : 2.6) + this.happyW * Math.sin(t * 17) * 9;
      tail.chain.update(
        dt,
        -this.aLZ * 0.05 - this.yRate * 0.12 + Math.sin(t * 3.3) * gust * 0.8,
        this.aLX * 0.05 - this.yawRate * 1.6 + wag,
        gust * 1.5,
        Math.sin(t * 1.1) * gust * 2,
        0.5
      );
    }

    // ears: flicks + pinned back in combat / pain
    for (let i = 0; i < this.m.ears.length; i++) {
      const e = this.m.ears[i];
      const ti = i % 2;
      this.earTimer[ti] -= dt;
      if (this.earTimer[ti] <= 0) {
        this.earFlick[ti] = 1;
        this.earTimer[ti] = 1.4 + Math.random() * 4;
      }
      this.earFlick[ti] = damp(this.earFlick[ti], 0, 7, dt);
      const back = clamp(P.ears, 0, 1.2);
      e.g.rotation.set(e.rest.x + back * 0.6 + this.earFlick[ti] * 0.35, e.rest.y, e.rest.z + (i % 2 === 0 ? 1 : -1) * back * 0.45 - this.earFlick[ti] * 0.15 * (i % 2 === 0 ? 1 : -1));
    }
  }
}

