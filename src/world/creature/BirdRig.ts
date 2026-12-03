// The Brasswing Stormhawk / Volt-Talon Thunderbird: a proper bird with a shoulder -> wrist -> hand wing skeleton whose
// flight feathers are ATTACHED to the bones (primaries on the hand, secondaries on the forearm, tertials on the arm),
// a neck-ruffed raptor head with a hooked beak, a fanning tail and tucking talons.
import * as THREE from 'three';
import type { CompanionDefinition } from '../../core/types';
import { SpringChain, TAU, clamp, damp, lerp, sstep, wrapAngle } from '../ronin/RoninKit';
import { UNIT_SPHERE, bodyGeometry, crystalGeometry, finGeometry, limbGeometry, paintShade, shade, taperedTube, tint } from './CreatureKit';
import type { CreatureAction } from './QuadrupedAnimator';

type V3 = [number, number, number];

interface WingRig {
  side: 1 | -1;
  root: THREE.Group;
  arm: THREE.Group;
  fore: THREE.Group;
  hand: THREE.Group;
  feathers: THREE.Mesh[];
}

interface LegRig {
  upper: THREE.Group;
  lower: THREE.Group;
  foot: THREE.Group;
}

const seg = (u: number, a: number, b: number): number => clamp((u - a) / (b - a), 0, 1);
const ease = (x: number): number => x * x * (3 - 2 * x);

export class BirdRig {
  public readonly group = new THREE.Group(); // bodyPivot
  public readonly head = new THREE.Group();
  public readonly jaw = new THREE.Group();
  public readonly flashMats: THREE.MeshStandardMaterial[] = [];
  public readonly hoverY = 1.42;
  public readonly wings: WingRig[] = [];
  public readonly legs: LegRig[] = [];
  public readonly tail = new THREE.Group();
  public readonly tailFeathers: THREE.Mesh[] = [];
  public readonly crest: THREE.Group[] = [];
  public readonly chain = new SpringChain();

  private readonly fur: THREE.MeshStandardMaterial;
  private readonly brass: THREE.MeshStandardMaterial;
  private readonly dark: THREE.MeshStandardMaterial;
  private readonly glow: THREE.MeshBasicMaterial;
  private readonly cPrimary: THREE.Color;
  private readonly cSecondary: THREE.Color;
  private readonly cGlow: THREE.Color;

  constructor(def: CompanionDefinition) {
    this.cPrimary = new THREE.Color(def.visual.primaryColor);
    this.cSecondary = new THREE.Color(def.visual.secondaryColor);
    this.cGlow = new THREE.Color(def.visual.eyeOrGlowColor);
    this.fur = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.06, side: THREE.DoubleSide });
    this.brass = new THREE.MeshStandardMaterial({ color: 0xd9a92e, roughness: 0.3, metalness: 0.85 });
    this.dark = new THREE.MeshStandardMaterial({ color: 0x1f1a17, roughness: 0.55 });
    this.glow = new THREE.MeshBasicMaterial({ color: this.cGlow, side: THREE.DoubleSide });
    this.flashMats.push(this.fur, this.dark);
    this.group.position.y = this.hoverY;
    this.buildBody();
    this.buildHead();
    for (const s of [1, -1] as const) this.wings.push(this.buildWing(s));
    this.buildTail();
    for (const s of [1, -1] as const) this.legs.push(this.buildLeg(s));
  }

  private mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, p: V3 = [0, 0, 0], s?: V3 | number, r?: V3, shadow = true): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(p[0], p[1], p[2]);
    if (typeof s === 'number') m.scale.setScalar(s);
    else if (s) m.scale.set(s[0], s[1], s[2]);
    if (r) m.rotation.set(r[0], r[1], r[2]);
    m.castShadow = shadow;
    parent.add(m);
    return m;
  }

  private ell(parent: THREE.Object3D, mat: THREE.Material, p: V3, s: V3, r?: V3): THREE.Mesh {
    return this.mesh(parent, UNIT_SPHERE, mat, p, s, r);
  }

  /** feather colour: dark root fading to the gold tip, measured along the blade (local |z| after rotateX(-pi/2)) */
  private featherGeo(len: number, w: number, curl: number, tipGold: number, root: THREE.Color, tip: THREE.Color): THREE.BufferGeometry {
    const g = finGeometry(len, w, curl, 0.012);
    g.rotateX(-Math.PI / 2); // lies in the XZ plane, trailing toward -Z
    const pos = g.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const t = clamp(-pos.getZ(i) / len, 0, 1);
      c.copy(root).lerp(tip, sstep(tipGold, 1.0, t));
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  }

  // ---------------------------------------------------------------------------------------------------------------
  private buildBody(): void {
    const top = shade(this.cPrimary, 0.9);
    const belly = tint(this.cSecondary, 0xfff0c0, 0.35);
    const geo = bodyGeometry(
      [
        [-0.4, 0],
        [-0.34, 0.045],
        [-0.22, 0.09],
        [-0.04, 0.14],
        [0.12, 0.17],
        [0.24, 0.155],
        [0.33, 0.105],
        [0.38, 0.05],
        [0.4, 0],
      ],
      { sx: 0.9, sy: 0.96, segs: 26, samples: 36 }
    );
    paintShade(geo, top, belly, { lo: -0.2, hi: 0.45, noise: 0.08 });
    this.mesh(this.group, geo, this.fur);
    // brass breastplate + gorget
    this.ell(this.group, this.brass, [0, -0.045, 0.2], [0.125, 0.095, 0.13], [0.35, 0, 0]);
    this.mesh(this.group, new THREE.TorusGeometry(0.095, 0.014, 8, 20), this.brass, [0, 0.0, 0.3], [1, 1, 1], [Math.PI / 2 - 0.35, 0, 0]);
    // neck: short, thick, ruffed
    const neck = taperedTube([new THREE.Vector3(0, 0.03, 0.26), new THREE.Vector3(0, 0.08, 0.34), new THREE.Vector3(0, 0.13, 0.4)], [0.105, 0.09, 0.078], { radial: 14, tubular: 10 });
    paintShade(neck, top, belly, { lo: -0.2, hi: 0.5 });
    this.mesh(this.group, neck, this.fur);
    for (let i = 0; i < 7; i++) {
      const a = (i - 3) * 0.32;
      const f = this.mesh(this.group, finGeometry(0.11, 0.06, 0.02, 0.014), this.brass, [Math.sin(a) * 0.085, 0.06 + Math.cos(a) * 0.045, 0.33], 1, [-0.75, 0, -a * 0.9], false);
      f.castShadow = false;
    }
  }

  private buildHead(): void {
    const h = this.head;
    h.position.set(0, 0.14, 0.42);
    this.group.add(h);
    const top = shade(this.cPrimary, 1.0);
    const belly = tint(this.cSecondary, 0xffffff, 0.2);
    const skull = this.ell(h, this.fur, [0, 0, 0.0], [0.075, 0.074, 0.092]);
    skull.geometry = skull.geometry.clone();
    paintShade(skull.geometry, top, belly, { lo: -0.3, hi: 0.7 });
    // hooked beak (upper) + hinged lower beak
    const upper = taperedTube(
      [new THREE.Vector3(0, 0.008, 0.055), new THREE.Vector3(0, 0.004, 0.125), new THREE.Vector3(0, -0.018, 0.178), new THREE.Vector3(0, -0.062, 0.2)],
      [0.04, 0.032, 0.02, 0.003],
      { radial: 10, tubular: 14, flat: 0.8 }
    );
    this.mesh(h, upper, this.brass, [0, 0, 0], 1, undefined, true);
    this.jaw.position.set(0, -0.022, 0.04);
    h.add(this.jaw);
    const lower = taperedTube([new THREE.Vector3(0, -0.006, 0.0), new THREE.Vector3(0, -0.012, 0.07), new THREE.Vector3(0, -0.02, 0.135)], [0.026, 0.02, 0.004], { radial: 8, tubular: 8, flat: 0.8 });
    this.mesh(this.jaw, lower, this.brass, [0, 0, 0], 1, undefined, false);
    // fierce eyes with heavy brow
    for (const s of [-1, 1]) {
      const eye = this.ell(h, new THREE.MeshBasicMaterial({ color: this.cGlow }), [s * 0.062, 0.018, 0.045], [0.017, 0.015, 0.024], [0, 0, -s * 0.35]);
      eye.castShadow = false;
      this.ell(h, this.dark, [s * 0.067, 0.018, 0.052], [0.007, 0.011, 0.012]);
      this.ell(h, this.dark, [s * 0.058, 0.044, 0.04], [0.036, 0.011, 0.03], [0, 0, -s * 0.5]);
    }
    // lightning crest
    for (let c = -1; c <= 1; c++) {
      const g = new THREE.Group();
      g.position.set(c * 0.038, 0.06, -0.035);
      g.rotation.set(-1.0 - Math.abs(c) * 0.12, c * 0.18, -c * 0.32);
      h.add(g);
      const m = this.mesh(g, finGeometry(0.2 - Math.abs(c) * 0.045, 0.06, 0.07, 0.018), this.glow, [0, 0, 0], 1, undefined, false);
      m.castShadow = false;
      this.crest.push(g);
    }
  }

  private buildWing(side: 1 | -1): WingRig {
    const root = new THREE.Group();
    root.position.set(side * 0.13, 0.06, 0.07);
    if (side < 0) root.scale.x = -1;
    this.group.add(root);
    const arm = new THREE.Group();
    const fore = new THREE.Group();
    const hand = new THREE.Group();
    root.add(arm);
    const La = 0.3;
    const Lf = 0.3;
    const Lh = 0.24;
    fore.position.set(La, 0, 0);
    hand.position.set(Lf, 0, 0);
    arm.add(fore);
    fore.add(hand);

    const feathers: THREE.Mesh[] = [];
    const brown = shade(this.cPrimary, 0.62);
    const mid = shade(this.cPrimary, 0.9);
    const gold = tint(this.cSecondary, 0xffffff, 0.12);

    // bones: tapered capsules laid along +X (shoulder spar in brass)
    const bone = (len: number, r0: number, r1: number, mat: THREE.Material, parent: THREE.Object3D): void => {
      const g = limbGeometry(len, r0, r1, { segs: 10 });
      g.rotateZ(Math.PI / 2);
      this.mesh(parent, g, mat);
    };
    const boneGeo = (len: number, r0: number, r1: number): THREE.BufferGeometry => {
      const g = limbGeometry(len, r0, r1, { segs: 10 });
      g.rotateZ(Math.PI / 2);
      paintShade(g, mid, tint(this.cSecondary, 0xffffff, 0.1), { lo: -0.3, hi: 0.7 });
      return g;
    };
    this.mesh(arm, boneGeo(La, 0.05, 0.04), this.fur);
    this.mesh(fore, boneGeo(Lf, 0.04, 0.03), this.fur);
    this.mesh(hand, boneGeo(Lh, 0.03, 0.014), this.fur);
    this.mesh(arm, new THREE.TorusGeometry(0.052, 0.012, 8, 16), this.brass, [0.03, 0, 0], 1, [0, Math.PI / 2, 0]);
    void bone;

    // flight feathers: attach points sit ON the bone, blades trail toward -Z
    const addFeather = (parent: THREE.Object3D, x: number, len: number, w: number, ang: number, glowTip: boolean, col: THREE.Color): void => {
      const g = this.featherGeo(len, w, len * 0.06, 0.55, col, gold);
      const m = this.mesh(parent, g, glowTip ? this.fur : this.fur, [x, 0, -0.012], 1, [0, ang, 0], false);
      m.castShadow = true;
      feathers.push(m);
    };
    // primaries (hand): outer ones point out along the wing, inner ones trail
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      addFeather(hand, 0.01 + t * (Lh - 0.03), 0.5 - t * 0.14 + (i === 6 ? 0.0 : 0) - (6 - i) * 0.006, 0.078, lerp(-0.62, -0.1, t), i % 3 === 0, i % 2 === 0 ? brown : mid);
    }
    // secondaries (forearm)
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      addFeather(fore, 0.02 + t * (Lf - 0.05), 0.33 - t * 0.02, 0.085, lerp(-0.08, 0.12, t), false, i % 2 === 0 ? mid : brown);
    }
    // tertials (upper arm)
    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      addFeather(arm, 0.04 + t * (La - 0.08), 0.24, 0.09, lerp(0.12, 0.26, t), false, mid);
    }
    // coverts: overlapping rows on the top of each bone
    const covert = (parent: THREE.Object3D, x: number, row: number, len: number): void => {
      const e = this.ell(parent, this.fur, [x, 0.012 + row * 0.004, -0.03 - row * 0.05], [0.04, 0.012, len]);
      e.geometry = e.geometry.clone();
      paintShade(e.geometry, mid, gold, { lo: -0.5, hi: 0.9 });
    };
    for (let i = 0; i < 6; i++) covert(arm, 0.02 + i * 0.05, 0, 0.07);
    for (let i = 0; i < 6; i++) covert(fore, 0.02 + i * 0.05, 1, 0.075);
    for (let i = 0; i < 4; i++) covert(hand, 0.02 + i * 0.05, 1, 0.07);
    // wing claw
    this.mesh(fore, crystalGeometry(0.045, 0.012, 5), this.brass, [Lf - 0.01, 0, 0.012], 1, [Math.PI / 2, 0, 0], false);

    return { side, root, arm, fore, hand, feathers };
  }

  private buildTail(): void {
    this.tail.position.set(0, 0.0, -0.34);
    this.group.add(this.tail);
    const brown = shade(this.cPrimary, 0.7);
    const gold = tint(this.cSecondary, 0xffffff, 0.12);
    for (let i = -3; i <= 3; i++) {
      const a = Math.abs(i);
      const g = this.featherGeo(0.42 - a * 0.025, 0.085, 0.02, 0.6, a % 2 === 0 ? shade(this.cPrimary, 0.9) : brown, a === 3 ? this.cGlow : gold);
      const m = this.mesh(this.tail, g, this.fur, [i * 0.014, 0, 0], 1, [0, -i * 0.115, 0], true);
      this.tailFeathers.push(m);
    }
    // tail coverts
    const e = this.ell(this.tail, this.fur, [0, 0.01, -0.06], [0.07, 0.014, 0.1]);
    e.geometry = e.geometry.clone();
    paintShade(e.geometry, shade(this.cPrimary, 0.9), tint(this.cSecondary, 0xffffff, 0.2), {});
  }

  private buildLeg(side: 1 | -1): LegRig {
    const upper = new THREE.Group();
    const lower = new THREE.Group();
    const foot = new THREE.Group();
    upper.position.set(side * 0.07, -0.1, 0.0);
    lower.position.set(0, -0.13, 0);
    foot.position.set(0, -0.12, 0);
    this.group.add(upper);
    upper.add(lower);
    lower.add(foot);
    const g1 = limbGeometry(0.13, 0.05, 0.034, { bulge: 1.2, bulgeAt: 0.8, segs: 10 });
    paintShade(g1, shade(this.cPrimary, 0.85), tint(this.cSecondary, 0xffffff, 0.1), {});
    this.mesh(upper, g1, this.fur);
    const g2 = limbGeometry(0.12, 0.03, 0.022, { segs: 8 });
    this.mesh(lower, g2, this.brass);
    // talons: three forward toes + a hind toe, each with a hooked claw
    const toe = (ang: number, len: number, hind = false): void => {
      const g = new THREE.Group();
      g.position.set(0, -0.005, 0);
      g.rotation.set(hind ? 0.6 : -0.9, ang, 0);
      foot.add(g);
      const tg = limbGeometry(len, 0.016, 0.011, { segs: 6 });
      this.mesh(g, tg, this.brass);
      const claw = this.mesh(g, crystalGeometry(0.05, 0.011, 5), this.dark, [0, -len - 0.01, 0], 1, [Math.PI + 0.5, 0, 0], false);
      claw.castShadow = false;
    };
    toe(-0.32, 0.06);
    toe(0, 0.07);
    toe(0.32, 0.06);
    toe(0, 0.045, true);
    return { upper, lower, foot };
  }
}

// =====================================================================================================================
export class BirdAnimator {
  private t = Math.random() * 10;
  private flap = Math.random() * TAU;
  private vEff = 0;
  private act: CreatureAction | null = null;
  private actT = 0;
  private actDur = 0.6;
  private dead = false;
  private deadW = 0;
  private hasPrev = false;
  private prevPos = new THREE.Vector3();
  private prevYaw = 0;
  private vLZ = 0;
  private yawRate = 0;
  private aZ = 0;
  private bankSm = 0;
  private pitchSm = 0;
  private hoverSm = 0;
  private combatW = 0;

  constructor(private readonly m: BirdRig, private readonly root: THREE.Object3D) {}

  public get isDead(): boolean {
    return this.dead;
  }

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
    const m = this.m;
    const r = this.root;
    if (!this.hasPrev) {
      this.prevPos.copy(r.position);
      this.prevYaw = r.rotation.y;
      this.hasPrev = true;
    }
    const inv = 1 / (dt * (r.scale.x || 1));
    const vx = (r.position.x - this.prevPos.x) * inv;
    const vz = (r.position.z - this.prevPos.z) * inv;
    this.prevPos.copy(r.position);
    const yaw = r.rotation.y;
    const lz = vx * Math.sin(yaw) + vz * Math.cos(yaw);
    const pZ = this.vLZ;
    this.vLZ = damp(this.vLZ, Math.abs(lz) > 40 ? 0 : lz, 12, dt);
    this.aZ = damp(this.aZ, clamp((this.vLZ - pZ) / dt, -60, 60), 10, dt);
    const dyaw = wrapAngle(yaw - this.prevYaw);
    this.prevYaw = yaw;
    this.yawRate = damp(this.yawRate, clamp(dyaw / dt, -10, 10), 10, dt);

    const moving = ratio > 0.05 && !this.dead;
    this.vEff = damp(this.vEff, moving ? clamp(Math.max(Math.abs(this.vLZ), ratio * 3), 0.5, 16) : 0, 8, dt);
    const spd = clamp(this.vEff / 8, 0, 1.4);
    this.combatW = damp(this.combatW, combat && !this.dead ? 1 : 0, 6, dt);
    this.deadW = damp(this.deadW, this.dead ? 1 : 0, this.dead ? 3.5 : 5, dt);
    const dw = this.deadW;

    // ---- action ----
    let u = -1;
    if (this.act) {
      this.actT += dt;
      u = this.actT / this.actDur;
      if (u >= 1) {
        this.act = null;
        u = -1;
      }
    }
    const kind = this.act;

    // ---- wing beat ----
    const rate = lerp(5.4, 9.5, clamp(spd, 0, 1)) * (1 + this.combatW * 0.2);
    this.flap += dt * rate;
    const f = this.flap;
    let amp = lerp(0.62, 0.5, clamp(spd, 0, 1));
    let raise = lerp(0.16, 0.05, clamp(spd, 0, 1));
    let foldK = 0.55;
    let spread = 0; // extra wing extension (screech)
    let glide = 0;
    let bodyPitch = 0.08 + spd * 0.26;
    let bodyRoll = 0;
    let dropY = 0;
    let legExt = 0;
    let beak = 0.05 + this.combatW * 0.12;
    let headPitch = 0;
    let crestOpen = 0.3 + spd * 0.3 + this.combatW * 0.4;
    let tailSpread = 0.3 + spd * 0.2;
    let tailPitch = 0;
    let z = 0;

    if (kind && u >= 0) {
      switch (kind) {
        case 'dive':
        case 'swipe':
        case 'pounce': {
          const wind = ease(seg(u, 0, 0.3)) * (1 - ease(seg(u, 0.3, 0.4)));
          const dive = ease(seg(u, 0.28, 0.58)) * (1 - ease(seg(u, 0.64, 0.95)));
          const flare = ease(seg(u, 0.56, 0.66)) * (1 - ease(seg(u, 0.66, 0.95)));
          bodyPitch += -0.4 * wind + 0.95 * dive - 0.5 * flare;
          dropY = 0.15 * wind - 0.55 * dive + 0.25 * flare;
          z = -0.12 * wind + 0.2 * dive;
          raise += 0.9 * wind - 0.5 * dive + 0.6 * flare;
          amp = lerp(amp, 0.2, dive);
          foldK = lerp(foldK, 1.6, dive);
          glide = dive;
          spread = flare * 0.5;
          legExt = dive * (1 - flare * 0.6);
          beak = 0.05 + 0.5 * flare + 0.25 * dive;
          headPitch = -0.3 * wind + 0.35 * dive;
          crestOpen = 1.0;
          tailSpread = 0.8 * flare + 0.2;
          tailPitch = 0.5 * flare;
          break;
        }
        case 'roar':
        case 'taunt': {
          const w = Math.sin(Math.PI * Math.min(1, u * 1.1));
          spread = 1.0 * w;
          raise += 0.7 * w;
          amp = lerp(amp, 0.28, w);
          bodyPitch += -0.5 * w;
          headPitch = -0.45 * w;
          beak = 0.55 * w + (0.15 * Math.sin(this.t * 22) * w);
          crestOpen = 1.0;
          tailSpread = 0.9;
          dropY = 0.08 * w;
          break;
        }
        case 'hurt': {
          const w = Math.sin(Math.PI * Math.min(1, u * 1.1));
          bodyPitch += -0.5 * w;
          bodyRoll = 0.5 * w;
          dropY = -0.1 * w;
          z = -0.18 * w;
          raise += 0.5 * w;
          amp = lerp(amp, 0.9, w);
          headPitch = 0.4 * w;
          beak = 0.5 * w;
          crestOpen = 1.0;
          break;
        }
        case 'dodge': {
          bodyRoll = TAU * ease(u);
          dropY = 0.12 * Math.sin(Math.PI * u);
          raise += 0.3;
          break;
        }
        case 'slam':
        case 'gore':
          break;
      }
    }

    // ---- body ----
    this.pitchSm = damp(this.pitchSm, bodyPitch, 10, dt);
    this.bankSm = damp(this.bankSm, clamp(-this.yawRate * 0.14, -0.55, 0.55), 6, dt);
    const bob = Math.sin(f) * (0.045 - spd * 0.02) + Math.sin(this.t * 1.3) * 0.02;
    const body = m.group;
    const lieY = 0.22;
    body.position.set(0, lerp(m.hoverY + bob + dropY - this.combatW * 0.12, lieY, dw), z * (1 - dw));
    body.rotation.set(
      lerp(this.pitchSm, 0.2, dw),
      0,
      lerp(this.bankSm + bodyRoll, Math.PI * 0.98, dw),
      'YXZ'
    );

    // head stays level-ish and looks around
    m.head.rotation.set(-this.pitchSm * 0.6 + headPitch + Math.sin(this.t * 0.9) * 0.05 + dw * 0.7, Math.sin(this.t * 0.6) * 0.25 * (1 - dw), -this.bankSm * 0.4);
    m.jaw.rotation.x = Math.max(0, beak) + dw * 0.4;
    for (let i = 0; i < m.crest.length; i++) {
      const c = m.crest[i];
      const k = i - 1;
      c.rotation.x = -1.0 - Math.abs(k) * 0.12 + crestOpen * 0.5 - Math.sin(this.t * 6 + i) * 0.04;
      c.rotation.z = -k * (0.2 + crestOpen * 0.3);
    }

    // ---- wings: wave travels shoulder -> wrist -> hand, folding on the upstroke ----
    for (const w of m.wings) {
      const lag = w.side === 1 ? 0 : 0.04;
      const s = Math.sin(f + lag);
      const up = Math.max(0, Math.cos(f + lag)); // upstroke fold amount
      const armZ = raise + amp * s;
      const foreZ = -0.05 + amp * 0.55 * Math.sin(f - 0.85 + lag) + spread * 0.15;
      const handZ = -0.1 + amp * 0.75 * Math.sin(f - 1.6 + lag);
      w.arm.rotation.set(0.0, -0.18 - glide * 0.5 - foldK * 0.1 * up + (1 - spread) * 0.0, lerp(armZ, 0.5 + armZ * 0.2, dw));
      w.fore.rotation.set(0, -foldK * 0.75 * up - glide * 0.9 + spread * 0.12, lerp(foreZ, -0.25, dw));
      w.hand.rotation.set(0, -foldK * 0.55 * up - glide * 0.5 + spread * 0.18, lerp(handZ, -0.35, dw));
      // feathers fan wider in the screech, close when diving
      const fan = 1 + spread * 0.5 - glide * 0.45;
      w.feathers.forEach((fe, i) => {
        fe.rotation.y = fe.rotation.y * 0.0 + this.featherBase(w, i) * fan;
      });
    }

    // ---- tail rudder ----
    m.tail.rotation.set(0.15 - this.pitchSm * 0.35 + tailPitch + dw * 0.4, Math.sin(this.t * 1.7) * 0.18 + this.bankSm * 0.5, Math.sin(this.t * 2.3) * 0.05);
    m.tailFeathers.forEach((tf, i) => {
      const k = i - 3;
      tf.rotation.y = -k * 0.115 * (0.5 + tailSpread * 1.2);
    });

    // ---- legs: tucked in flight, thrust forward for the talon strike ----
    for (let i = 0; i < m.legs.length; i++) {
      const l = m.legs[i];
      const s = i === 0 ? 1 : -1;
      l.upper.rotation.set(lerp(0.75, -0.35, legExt) + dw * 0.5, 0, s * 0.1 + dw * s * 0.3);
      l.lower.rotation.set(lerp(-1.25, -0.2, legExt), 0, 0);
      l.foot.rotation.set(lerp(0.35, 0.9, legExt), 0, 0);
    }
  }

  private baseAngles = new Map<THREE.Mesh, number>();
  private featherBase(w: WingRig, i: number): number {
    const fe = w.feathers[i];
    let a = this.baseAngles.get(fe);
    if (a === undefined) {
      a = fe.rotation.y;
      this.baseAngles.set(fe, a);
    }
    return a;
  }
}
