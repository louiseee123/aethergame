// Sculpted four-legged creatures (direwolf, saber-lynx, ironhide grizzly, kirin stag).
//
// Every limb is a chain of overlapping smooth segments hung from a joint that sits INSIDE the torso (a shoulder / haunch
// mass covers the seam), the neck is a real tapered bone chain carrying the head, and the tail is a spring chain. The
// rig exposes joint groups only; all posing is done by QuadrupedAnimator (ground-locked IK gait, actions, secondary).
import * as THREE from 'three';
import type { CompanionDefinition } from '../../core/types';
import { SpringChain } from '../ronin/RoninKit';
import { blenderWolf } from './BlenderWolf';
import {
  UNIT_SPHERE,
  bodyGeometry,
  crystalGeometry,
  finGeometry,
  limbGeometry,
  limbUp,
  paintShade,
  radiusAt,
  shade,
  taperedTube,
  tint,
} from './CreatureKit';

export type QuadSpecies = 'wolf' | 'lynx' | 'bear' | 'stag';
type V3 = [number, number, number];

export interface LegDims {
  L1: number; // shoulder/hip -> elbow/stifle
  L2: number; // elbow/stifle -> wrist/hock
  L3: number; // wrist/hock -> ground contact (metapodial + paw)
  rTop: number;
  rKnee: number;
  rAnkle: number;
  rPaw: number;
  bulge: number;
}

export interface QuadLeg {
  readonly hind: boolean;
  readonly side: 1 | -1;
  readonly upper: THREE.Group;
  readonly lower: THREE.Group;
  readonly foot: THREE.Group;
  readonly d: LegDims;
  /** joint position in bodyPivot space */
  readonly joint: THREE.Vector3;
  /** standing paw contact point (root space) */
  readonly restX: number;
  readonly restZ: number;
  readonly pole: THREE.Vector3;
}

export interface QuadTail {
  base: THREE.Group;
  chain: SpringChain;
  restPitch: number;
  side: number;
}

export interface QuadTune {
  /** half-stride multiplier */
  stride: number;
  /** foot clearance multiplier */
  lift: number;
  /** body bounce multiplier */
  bob: number;
  /** speed (m/s, rig units) at which the trot becomes a bounding gallop */
  gallopAt: number;
  /** body pitch swing in the gallop (rad) */
  pitch: number;
  /** standing crouch used in combat idle (m) */
  crouch: number;
}

interface HeadCfg {
  skull: V3;
  skullZ: number;
  muzzleLen: number;
  muzzleR0: number;
  muzzleR1: number;
  muzzleSy: number;
  muzzleDrop: number;
  jawLen: number;
  jawR: number;
  eyeX: number;
  eyeY: number;
  eyeZ: number;
  eyeSize: number;
  eyeSlant: number;
  earLen: number;
  earW: number;
  earX: number;
  earY: number;
  earZ: number;
  earSplay: number;
  noise: V3;
}

interface QuadConfig {
  species: QuadSpecies;
  ctrl: [number, number][];
  sx: number;
  sy: number;
  cy: number;
  fore: LegDims;
  hind: LegDims;
  foreJoint: V3;
  hindJoint: V3;
  foreRestDz: number;
  hindRestDz: number;
  neckBase: V3;
  neckSegs: { len: number; r0: number; r1: number; lean: number }[];
  headRest: number;
  head: HeadCfg;
  tune: QuadTune;
  footKind: 'paw' | 'bear' | 'hoof';
}

// ===================================================================================================================
// Species blueprints (rig units; the root is scaled by the companion's visual.scale)
// ===================================================================================================================
const WOLF: QuadConfig = {
  species: 'wolf',
  ctrl: [
    [-0.58, 0],
    [-0.54, 0.1],
    [-0.46, 0.17],
    [-0.33, 0.21],
    [-0.15, 0.195],
    [0.02, 0.2],
    [0.18, 0.235],
    [0.34, 0.26],
    [0.47, 0.24],
    [0.56, 0.195],
    [0.63, 0.125],
    [0.67, 0],
  ],
  sx: 0.82,
  sy: 1.0,
  cy: 0.7,
  fore: { L1: 0.3, L2: 0.3, L3: 0.16, rTop: 0.082, rKnee: 0.064, rAnkle: 0.048, rPaw: 0.062, bulge: 1.12 },
  hind: { L1: 0.31, L2: 0.3, L3: 0.2, rTop: 0.11, rKnee: 0.068, rAnkle: 0.05, rPaw: 0.06, bulge: 1.28 },
  foreJoint: [0.14, 0.66, 0.34],
  hindJoint: [0.135, 0.66, -0.4],
  foreRestDz: 0.02,
  hindRestDz: -0.07,
  neckBase: [0, 0.84, 0.44],
  neckSegs: [{ len: 0.32, r0: 0.19, r1: 0.135, lean: 0.9 }],
  headRest: -0.78,
  head: {
    skull: [0.118, 0.11, 0.135],
    skullZ: 0.03,
    muzzleLen: 0.24,
    muzzleR0: 0.088,
    muzzleR1: 0.05,
    muzzleSy: 0.78,
    muzzleDrop: -0.014,
    jawLen: 0.23,
    jawR: 0.058,
    eyeX: 0.088,
    eyeY: 0.045,
    eyeZ: 0.11,
    eyeSize: 0.03,
    eyeSlant: 0.5,
    earLen: 0.15,
    earW: 0.088,
    earX: 0.078,
    earY: 0.088,
    earZ: -0.03,
    earSplay: 0.3,
    noise: [0.03, 0.022, 0.022],
  },
  tune: { stride: 1.0, lift: 1.0, bob: 1.0, gallopAt: 6.0, pitch: 0.11, crouch: 0.07 },
  footKind: 'paw',
};

const LYNX: QuadConfig = {
  species: 'lynx',
  ctrl: [
    [-0.54, 0],
    [-0.5, 0.09],
    [-0.43, 0.15],
    [-0.31, 0.19],
    [-0.13, 0.175],
    [0.04, 0.18],
    [0.2, 0.213],
    [0.34, 0.23],
    [0.46, 0.213],
    [0.54, 0.17],
    [0.6, 0.105],
    [0.64, 0],
  ],
  sx: 0.8,
  sy: 1.0,
  cy: 0.67,
  fore: { L1: 0.27, L2: 0.27, L3: 0.14, rTop: 0.07, rKnee: 0.056, rAnkle: 0.04, rPaw: 0.06, bulge: 1.1 },
  hind: { L1: 0.31, L2: 0.3, L3: 0.22, rTop: 0.1, rKnee: 0.058, rAnkle: 0.042, rPaw: 0.058, bulge: 1.3 },
  foreJoint: [0.125, 0.6, 0.34],
  hindJoint: [0.125, 0.66, -0.4],
  foreRestDz: 0.03,
  hindRestDz: -0.09,
  neckBase: [0, 0.78, 0.44],
  neckSegs: [{ len: 0.29, r0: 0.16, r1: 0.118, lean: 0.8 }],
  headRest: -0.62,
  head: {
    skull: [0.122, 0.11, 0.125],
    skullZ: 0.03,
    muzzleLen: 0.14,
    muzzleR0: 0.08,
    muzzleR1: 0.05,
    muzzleSy: 0.78,
    muzzleDrop: -0.014,
    jawLen: 0.14,
    jawR: 0.056,
    eyeX: 0.09,
    eyeY: 0.045,
    eyeZ: 0.095,
    eyeSize: 0.03,
    eyeSlant: 0.6,
    earLen: 0.17,
    earW: 0.09,
    earX: 0.085,
    earY: 0.09,
    earZ: -0.03,
    earSplay: 0.18,
    noise: [0.026, 0.02, 0.02],
  },
  tune: { stride: 1.05, lift: 1.1, bob: 0.9, gallopAt: 5.2, pitch: 0.14, crouch: 0.08 },
  footKind: 'paw',
};

const BEAR: QuadConfig = {
  species: 'bear',
  ctrl: [
    [-0.62, 0],
    [-0.58, 0.14],
    [-0.48, 0.26],
    [-0.32, 0.33],
    [-0.1, 0.335],
    [0.1, 0.35],
    [0.28, 0.39],
    [0.44, 0.4],
    [0.56, 0.34],
    [0.65, 0.24],
    [0.71, 0.1],
    [0.74, 0],
  ],
  sx: 0.92,
  sy: 1.0,
  cy: 0.95,
  fore: { L1: 0.4, L2: 0.38, L3: 0.1, rTop: 0.14, rKnee: 0.105, rAnkle: 0.088, rPaw: 0.105, bulge: 1.1 },
  hind: { L1: 0.4, L2: 0.36, L3: 0.12, rTop: 0.16, rKnee: 0.11, rAnkle: 0.092, rPaw: 0.105, bulge: 1.15 },
  foreJoint: [0.25, 0.8, 0.4],
  hindJoint: [0.24, 0.78, -0.44],
  foreRestDz: 0.0,
  hindRestDz: -0.05,
  neckBase: [0, 1.04, 0.54],
  neckSegs: [{ len: 0.32, r0: 0.3, r1: 0.23, lean: 0.78 }],
  headRest: -0.7,
  head: {
    skull: [0.215, 0.19, 0.22],
    skullZ: 0.04,
    muzzleLen: 0.2,
    muzzleR0: 0.125,
    muzzleR1: 0.085,
    muzzleSy: 0.82,
    muzzleDrop: -0.03,
    jawLen: 0.16,
    jawR: 0.08,
    eyeX: 0.115,
    eyeY: 0.05,
    eyeZ: 0.13,
    eyeSize: 0.03,
    eyeSlant: 0.35,
    earLen: 0.07,
    earW: 0.11,
    earX: 0.15,
    earY: 0.14,
    earZ: -0.05,
    earSplay: 0.4,
    noise: [0.045, 0.034, 0.034],
  },
  tune: { stride: 0.78, lift: 0.8, bob: 0.8, gallopAt: 7.0, pitch: 0.08, crouch: 0.1 },
  footKind: 'bear',
};

const STAG: QuadConfig = {
  species: 'stag',
  ctrl: [
    [-0.56, 0],
    [-0.52, 0.09],
    [-0.44, 0.16],
    [-0.31, 0.195],
    [-0.13, 0.178],
    [0.04, 0.183],
    [0.2, 0.213],
    [0.34, 0.23],
    [0.46, 0.205],
    [0.54, 0.16],
    [0.6, 0.095],
    [0.64, 0],
  ],
  sx: 0.74,
  sy: 1.0,
  cy: 1.08,
  fore: { L1: 0.4, L2: 0.42, L3: 0.3, rTop: 0.078, rKnee: 0.054, rAnkle: 0.037, rPaw: 0.04, bulge: 1.12 },
  hind: { L1: 0.44, L2: 0.42, L3: 0.3, rTop: 0.105, rKnee: 0.06, rAnkle: 0.04, rPaw: 0.04, bulge: 1.28 },
  foreJoint: [0.11, 0.99, 0.36],
  hindJoint: [0.115, 0.99, -0.38],
  foreRestDz: 0.02,
  hindRestDz: -0.09,
  neckBase: [0, 1.18, 0.46],
  neckSegs: [
    { len: 0.3, r0: 0.145, r1: 0.112, lean: 0.62 },
    { len: 0.28, r0: 0.112, r1: 0.09, lean: -0.22 },
  ],
  headRest: -0.15,
  head: {
    skull: [0.098, 0.092, 0.125],
    skullZ: 0.03,
    muzzleLen: 0.21,
    muzzleR0: 0.07,
    muzzleR1: 0.045,
    muzzleSy: 0.8,
    muzzleDrop: -0.02,
    jawLen: 0.17,
    jawR: 0.042,
    eyeX: 0.074,
    eyeY: 0.036,
    eyeZ: 0.06,
    eyeSize: 0.022,
    eyeSlant: 0.2,
    earLen: 0.17,
    earW: 0.075,
    earX: 0.07,
    earY: 0.05,
    earZ: -0.05,
    earSplay: 0.9,
    noise: [0.026, 0.02, 0.02],
  },
  tune: { stride: 1.12, lift: 1.25, bob: 0.85, gallopAt: 6.8, pitch: 0.09, crouch: 0.06 },
  footKind: 'hoof',
};

const CONFIGS: Record<QuadSpecies, QuadConfig> = { wolf: WOLF, lynx: LYNX, bear: BEAR, stag: STAG };

// ===================================================================================================================
export class QuadrupedModel {
  public readonly group = new THREE.Group(); // bodyPivot
  public readonly legs: QuadLeg[] = [];
  public readonly neck: THREE.Group[] = [];
  public readonly neckRest: number[] = [];
  public readonly head = new THREE.Group();
  public readonly jaw = new THREE.Group();
  public readonly ears: { g: THREE.Group; rest: THREE.Euler }[] = [];
  public readonly eyes: THREE.Group[] = [];
  public readonly tails: QuadTail[] = [];
  public readonly cfg: QuadConfig;
  /** every material that should flash red when the creature is hit */
  public readonly flashMats: THREE.MeshStandardMaterial[] = [];
  /** height (rig units) of the torso's centre above the ground */
  public readonly centerY: number;
  /** height (rig units) of the back where a rider sits */
  public seatY = 0;
  public headRestRot = 0;

  private readonly fur: THREE.MeshStandardMaterial;
  private readonly accent: THREE.MeshStandardMaterial;
  private readonly dark: THREE.MeshStandardMaterial;
  private readonly fang: THREE.MeshStandardMaterial;
  private readonly brass: THREE.MeshStandardMaterial;
  private readonly glow: THREE.MeshBasicMaterial;
  private readonly cPrimary: THREE.Color;
  private readonly cSecondary: THREE.Color;
  private readonly cGlow: THREE.Color;

  constructor(public readonly def: CompanionDefinition, species: QuadSpecies) {
    this.cfg = CONFIGS[species];
    this.cPrimary = new THREE.Color(def.visual.primaryColor);
    this.cSecondary = new THREE.Color(def.visual.secondaryColor);
    this.cGlow = new THREE.Color(def.visual.eyeOrGlowColor);
    this.fur = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.02 });
    this.accent = new THREE.MeshStandardMaterial({ color: this.cSecondary, roughness: 0.55, metalness: 0.2 });
    this.dark = new THREE.MeshStandardMaterial({ color: 0x1b1a20, roughness: 0.55, metalness: 0.1 });
    this.fang = new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 0.3, metalness: 0.05 });
    this.brass = new THREE.MeshStandardMaterial({ color: 0xd4a338, roughness: 0.28, metalness: 0.85 });
    this.glow = new THREE.MeshBasicMaterial({ color: this.cGlow });
    this.flashMats.push(this.fur, this.accent, this.dark, this.fang);

    this.buildTorso();
    this.buildLegs();
    this.buildNeckAndHead();
    this.buildTail();
    this.dress(species);
    this.centerY = this.cfg.cy;
    this.dressEvolution(def.stage ?? 0);
  }

  // ---------------------------------------------------------------------------------------------------------------
  private mesh(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    p: V3 = [0, 0, 0],
    s?: V3 | number,
    r?: V3,
    shadow = true
  ): THREE.Mesh {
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

  private get topColor(): THREE.Color {
    switch (this.cfg.species) {
      case 'wolf':
        return shade(this.cPrimary, 0.82);
      case 'lynx':
        return this.cPrimary.clone();
      case 'bear':
        return this.cPrimary.clone();
      default:
        return tint(this.cPrimary, 0xffffff, 0.12);
    }
  }

  private get bellyColor(): THREE.Color {
    switch (this.cfg.species) {
      case 'wolf':
        return tint(this.cSecondary, 0xffffff, 0.2);
      case 'lynx':
        return tint(this.cSecondary, 0xfff2d8, 0.55);
      case 'bear':
        return tint(this.cPrimary, 0xa07040, 0.28);
      default:
        return tint(this.cPrimary, 0xffffff, 0.45);
    }
  }

  private get sockColor(): THREE.Color {
    switch (this.cfg.species) {
      case 'wolf':
        return shade(this.cPrimary, 0.5);
      case 'lynx':
        return new THREE.Color(0x1d1a1f);
      case 'bear':
        return shade(this.cPrimary, 0.62);
      default:
        return tint(this.cGlow, 0xffffff, 0.15);
    }
  }

  // ---------------------------------------------------------------------------------------------------------------
  private buildTorso(): void {
    const c = this.cfg;
    const geo = c.species === 'wolf' ? blenderWolf('body') : bodyGeometry(c.ctrl, { sx: c.sx, sy: c.sy, segs: 32, samples: 44 });
    paintShade(geo, this.topColor, this.bellyColor, { lo: -0.35, hi: 0.5, noise: 0.07 });
    const torso = this.mesh(this.group, geo, this.fur, [0, c.cy, 0]);
    if (c.species === 'wolf') torso.name = 'blender-wolf-body';
    torso.receiveShadow = true;

    // seat of the rider: top of the back just behind the shoulders
    const zSeat = 0.04;
    this.seatY = c.cy + radiusAt(c.ctrl, zSeat) * c.sy;

    // shoulder blades + haunch masses hide every limb seam against the flank
    const [fx, fy, fz] = c.foreJoint;
    const [hx, hy, hz] = c.hindJoint;
    for (const s of [-1, 1]) {
      const sh = this.ell(this.group, this.fur, [s * fx * 0.92, fy + 0.05, fz - 0.01], [c.fore.rTop * 1.25, c.fore.rTop * 2.0, c.fore.rTop * 1.9]);
      this.paintMass(sh);
      const hp = this.ell(this.group, this.fur, [s * hx * 0.96, hy + 0.03, hz - 0.02], [c.hind.rTop * 1.15, c.hind.rTop * 1.65, c.hind.rTop * 1.75]);
      this.paintMass(hp);
    }
  }

  /** gives a unit-sphere mass the same counter-shaded vertex colours as the torso (belly lighter) */
  private paintMass(m: THREE.Mesh): void {
    const g = (m.geometry as THREE.BufferGeometry).clone();
    paintShade(g, this.topColor, this.bellyColor, { lo: -0.4, hi: 0.8 });
    m.geometry = g;
  }

  // ---------------------------------------------------------------------------------------------------------------
  private buildLegs(): void {
    const c = this.cfg;
    const make = (side: 1 | -1, hind: boolean): void => {
      const d = hind ? c.hind : c.fore;
      const j = hind ? c.hindJoint : c.foreJoint;
      const upper = new THREE.Group();
      const lower = new THREE.Group();
      const foot = new THREE.Group();
      upper.position.set(side * j[0], j[1], j[2]);
      lower.position.set(0, -d.L1, 0);
      foot.position.set(0, -d.L2, 0);
      this.group.add(upper);
      upper.add(lower);
      lower.add(foot);

      const top = this.topColor;
      const belly = this.bellyColor;
      const sock = this.sockColor;

      const gu = limbGeometry(d.L1, d.rTop, d.rKnee, { bulge: d.bulge, bulgeAt: 0.72, sz: hind ? 1.05 : 0.96, segs: 16 });
      paintShade(gu, top, belly, { lo: -0.3, hi: 1.1 });
      this.mesh(upper, gu, this.fur);
      const gl = limbGeometry(d.L2, d.rKnee, d.rAnkle, { bulge: 1.0, segs: 14 });
      paintShade(gl, top, belly, { lo: -0.3, hi: 1.1, sockY: -d.L2 * (c.species === 'stag' ? 0.2 : 0.62), sockSoft: d.L2 * 0.35, sock });
      this.mesh(lower, gl, this.fur);
      this.buildFoot(foot, d);

      // elbow / hock accents
      if (c.species === 'bear') {
        this.mesh(lower, new THREE.TorusGeometry(d.rKnee * 0.98, 0.016, 8, 18), this.brass, [0, -d.L2 * 0.45, 0], 1, [Math.PI / 2, 0, 0]);
      }

      const rx = side * j[0] * 0.99;
      const rz = j[2] + (hind ? c.hindRestDz : c.foreRestDz);
      this.legs.push({
        hind,
        side,
        upper,
        lower,
        foot,
        d,
        joint: new THREE.Vector3(side * j[0], j[1], j[2]),
        restX: rx,
        restZ: rz,
        pole: new THREE.Vector3(0, 0, hind ? 1 : -1),
      });
    };
    // order matters for the animator: FL, FR, HL, HR
    make(1, false);
    make(-1, false);
    make(1, true);
    make(-1, true);
  }

  private buildFoot(foot: THREE.Group, d: LegDims): void {
    const kind = this.cfg.footKind;
    const top = this.topColor;
    const sock = this.sockColor;
    const L3 = d.L3;
    if (kind === 'hoof') {
      const cannon = limbGeometry(L3 - 0.05, d.rAnkle, d.rPaw * 0.92, { segs: 12 });
      paintShade(cannon, tint(this.cGlow, 0xffffff, 0.15), tint(this.cGlow, 0xffffff, 0.35), { lo: -1, hi: 1 });
      this.mesh(foot, cannon, this.fur);
      // fetlock ring + hoof
      this.mesh(foot, new THREE.TorusGeometry(d.rPaw * 1.0, 0.009, 6, 14), this.glow, [0, -L3 + 0.085, 0], 1, [Math.PI / 2, 0, 0], false);
      const hoof = this.mesh(foot, new THREE.CylinderGeometry(d.rPaw * 0.86, d.rPaw * 1.18, 0.06, 12), this.dark, [0, -L3 + 0.032, 0.012]);
      hoof.scale.set(1, 1, 1.18);
      return;
    }
    if (kind === 'bear') {
      const meta = limbGeometry(Math.max(0.02, L3 - 0.03), d.rAnkle, d.rPaw * 0.95, { segs: 14 });
      paintShade(meta, top, this.bellyColor, { lo: -0.3, hi: 1.1 });
      this.mesh(foot, meta, this.fur);
      const paw = this.ell(foot, this.fur, [0, -L3 + 0.05, 0.07], [d.rPaw * 1.12, 0.055, d.rPaw * 1.75]);
      this.paintMass(paw);
      this.mesh(foot, new THREE.CylinderGeometry(d.rPaw * 0.55, d.rPaw * 0.6, 0.01, 10), this.dark, [0, -L3 + 0.002, 0.08], 1, undefined, false);
      for (let i = -2; i <= 2; i++) {
        const claw = this.mesh(foot, crystalGeometry(0.075, 0.014, 6), this.fang, [i * 0.036, -L3 + 0.05, 0.19 - Math.abs(i) * 0.012], 1, [Math.PI / 2 + 0.25, 0, i * 0.08]);
        claw.castShadow = false;
      }
      return;
    }
    // digitigrade paw (wolf, lynx)
    const meta = limbGeometry(Math.max(0.02, L3 - 0.032), d.rAnkle, d.rPaw * 0.78, { segs: 12 });
    paintShade(meta, top, this.bellyColor, { lo: -0.3, hi: 1.1, sockY: -L3 * 0.05, sockSoft: L3 * 0.5, sock });
    this.mesh(foot, meta, this.fur);
    const paw = this.ell(foot, this.fur, [0, -L3 + 0.03, 0.035], [d.rPaw * 0.95, 0.034, d.rPaw * 1.55]);
    this.paintMass(paw);
    for (const i of [-1, 0, 1]) {
      this.ell(foot, this.fur, [i * d.rPaw * 0.5, -L3 + 0.022, 0.085 - Math.abs(i) * 0.012], [0.02, 0.018, 0.03]);
      const claw = this.mesh(foot, crystalGeometry(0.036, 0.0085, 5), this.fang, [i * d.rPaw * 0.5, -L3 + 0.022, 0.108 - Math.abs(i) * 0.012], 1, [Math.PI / 2 + 0.5, 0, 0]);
      claw.castShadow = false;
    }
  }

  // ---------------------------------------------------------------------------------------------------------------
  private buildNeckAndHead(): void {
    const c = this.cfg;
    let parent: THREE.Object3D = this.group;
    c.neckSegs.forEach((seg, i) => {
      const g = new THREE.Group();
      if (i === 0) g.position.set(c.neckBase[0], c.neckBase[1], c.neckBase[2]);
      else g.position.set(0, c.neckSegs[i - 1].len, 0);
      g.rotation.x = seg.lean;
      parent.add(g);
      const geo = limbUp(seg.len, seg.r0, seg.r1, { segs: 18, sz: c.species === 'stag' ? 0.92 : 1 });
      paintShade(geo, this.topColor, this.bellyColor, { lo: -0.2, hi: 0.9, noise: 0.05 });
      // the neck is lighter on its throat side (+Z of the leaning segment)
      this.mesh(g, geo, this.fur);
      this.neck.push(g);
      this.neckRest.push(seg.lean);
      parent = g;
    });
    const last = c.neckSegs[c.neckSegs.length - 1];
    this.head.position.set(0, last.len, 0);
    this.head.rotation.x = c.headRest;
    this.headRestRot = c.headRest;
    parent.add(this.head);
    this.buildHead();
  }

  private buildHead(): void {
    const h = this.cfg.head;
    const head = this.head;
    const top = this.topColor;
    const belly = this.bellyColor;
    const species = this.cfg.species;
    const tipCol = species === 'wolf' ? shade(this.cSecondary, 0.95) : species === 'lynx' ? tint(this.cSecondary, 0xfff2d8, 0.4) : species === 'bear' ? shade(this.cPrimary, 1.25) : tint(this.cPrimary, 0xffffff, 0.35);

    // skull
    if (species === 'wolf') {
      const wolfHead = blenderWolf('head');
      paintShade(wolfHead, top, belly, { lo: -0.2, hi: 0.9 });
      const skull = this.mesh(head, wolfHead, this.fur);
      skull.name = 'blender-wolf-head';
    } else {
      const skull = this.ell(head, this.fur, [0, 0, h.skullZ], h.skull);
      skull.geometry = skull.geometry.clone();
      paintShade(skull.geometry, top, belly, { lo: -0.2, hi: 0.9 });
    }

    // muzzle: tapered body of revolution along +Z, slightly flattened
    const mz0 = h.skullZ + h.skull[2] * 0.4;
    const mg = species === 'wolf' ? blenderWolf('muzzle') : bodyGeometry(
      [
        [0, h.muzzleR0 * 0.98],
        [h.muzzleLen * 0.5, lerpN(h.muzzleR0, h.muzzleR1, 0.55)],
        [h.muzzleLen, h.muzzleR1],
        [h.muzzleLen + h.muzzleR1 * 0.9, 0.004],
      ],
      { sx: 1, sy: h.muzzleSy, segs: 18, samples: 14 }
    );
    paintShade(mg, top, belly, { lo: -0.1, hi: 0.5, tipZ: h.muzzleLen * 0.55, tip: tipCol });
    this.mesh(head, mg, this.fur, [0, h.muzzleDrop, mz0]);
    // nose
    this.ell(head, this.dark, [0, h.muzzleDrop + 0.006, mz0 + h.muzzleLen + h.muzzleR1 * 0.55], [h.muzzleR1 * 0.78, h.muzzleR1 * 0.55, h.muzzleR1 * 0.6]);

    // lower jaw (hinged)
    this.jaw.position.set(0, -h.skull[1] * 0.55, h.skullZ + 0.02);
    head.add(this.jaw);
    const jg = bodyGeometry(
      [
        [0, h.jawR * 0.9],
        [h.jawLen * 0.55, h.jawR * 0.78],
        [h.jawLen, h.jawR * 0.55],
        [h.jawLen + h.jawR * 0.7, 0.004],
      ],
      { sx: 0.9, sy: 0.62, segs: 14, samples: 12 }
    );
    paintShade(jg, belly, belly, {});
    this.mesh(this.jaw, jg, this.fur, [0, 0, 0.02]);
    // tongue + teeth
    this.ell(this.jaw, new THREE.MeshStandardMaterial({ color: 0xc4506a, roughness: 0.6 }), [0, h.jawR * 0.38, h.jawLen * 0.5], [h.jawR * 0.55, 0.012, h.jawLen * 0.42]);
    for (const s of [-1, 1]) {
      this.mesh(this.jaw, crystalGeometry(h.jawR * 1.0, 0.011, 5), this.fang, [s * h.jawR * 0.62, h.jawR * 0.3, h.jawLen * 0.88], 1, undefined, false);
      this.mesh(head, crystalGeometry(h.jawR * 1.25, 0.013, 5), this.fang, [s * h.muzzleR1 * 0.9, h.muzzleDrop - h.muzzleR1 * 0.35, mz0 + h.muzzleLen * 0.86], 1, [Math.PI, 0, 0], false);
    }

    // eyes + brows
    const eyeMat = new THREE.MeshBasicMaterial({ color: this.cGlow });
    for (const s of [-1, 1]) {
      // Eye and pupil share a pivot, allowing a blink without shifting their placement.
      const eyePivot = new THREE.Group();
      eyePivot.name = 'creature-eye';
      eyePivot.position.set(s * h.eyeX, h.eyeY, h.eyeZ);
      head.add(eyePivot);
      this.eyes.push(eyePivot);
      const eye = this.ell(eyePivot, eyeMat, [0, 0, 0], [h.eyeSize * 0.7, h.eyeSize * 0.62, h.eyeSize * 1.1], [0, 0, -s * h.eyeSlant]);
      eye.castShadow = false;
      const pupil = this.ell(eyePivot, this.dark, [s * 0.003, 0, h.eyeSize * 0.2], [h.eyeSize * 0.28, h.eyeSize * 0.52, h.eyeSize * 0.5]);
      pupil.castShadow = false;
      const brow = this.ell(head, this.fur, [s * (h.eyeX - 0.004), h.eyeY + h.eyeSize * 1.05, h.eyeZ - 0.005], [h.eyeSize * 1.5, h.eyeSize * 0.5, h.eyeSize * 1.4], [0, 0, -s * (h.eyeSlant + 0.35)]);
      brow.geometry = brow.geometry.clone();
      paintShade(brow.geometry, shade(top, 0.75), shade(top, 0.75), {});
    }

    // ears (pivoted so the animator can flick them)
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      const rest = new THREE.Euler(-0.12, s * 0.1, -s * h.earSplay);
      g.position.set(s * h.earX, h.earY, h.earZ);
      g.rotation.copy(rest);
      head.add(g);
      if (species === 'bear' || this.def.id === 'fire_lion') {
        // rounded ears for bears and lion cubs
        const ear = this.ell(g, this.fur, [s * 0.02, 0.03, 0], [h.earW * 0.5, h.earW * 0.5, h.earW * 0.22]);
        this.paintMass(ear);
        this.ell(g, this.dark, [s * 0.02, 0.03, 0.012], [h.earW * 0.3, h.earW * 0.3, h.earW * 0.12]);
      } else {
        const fin = this.mesh(g, finGeometry(h.earLen, h.earW, h.earLen * 0.08, 0.016), this.fur, [0, 0, 0]);
        fin.geometry = fin.geometry.clone();
        paintShade(fin.geometry, top, top, {});
        this.mesh(g, finGeometry(h.earLen * 0.78, h.earW * 0.6, h.earLen * 0.06, 0.012), this.dark, [0, 0.01, 0.01], 1, undefined, false);
      }
      this.ears.push({ g, rest });
    }
  }

  // ---------------------------------------------------------------------------------------------------------------
  private buildTail(): void {
    const c = this.cfg;
    const sp = c.species;
    const back = c.ctrl[0][0];
    const make = (side: number, segLens: number[], radii: number[], pitch: number, baseY: number, curl: number): QuadTail => {
      const base = new THREE.Group();
      base.position.set(side * 0.03, baseY, back + 0.1);
      base.rotation.x = pitch;
      this.group.add(base);
      const chain = new SpringChain();
      let parent: THREE.Object3D = base;
      segLens.forEach((len, i) => {
        const g = new THREE.Group();
        g.position.set(0, i === 0 ? 0 : -segLens[i - 1], 0);
        parent.add(g);
        const geo = limbGeometry(len, radii[i], radii[i + 1], { segs: 12 });
        const tc = shade(this.topColor, 0.92);
        paintShade(geo, tc, tc, {});
        this.mesh(g, geo, this.fur);
        chain.add(g, [curl, 0, 0], 70 - i * 6, 7 + i * 0.4, 1 + i * 0.12, 0.9);
        parent = g;
      });
      return { base, chain, restPitch: pitch, side };
    };
    if (sp === 'wolf') {
      const t = make(0, [0.15, 0.15, 0.15, 0.13], [0.055, 0.075, 0.082, 0.07, 0.025], 1.3, c.cy + 0.06, 0.14);
      // bushy fur: long overlapping tufts so the brush reads as one soft mass
      const segs = t.chain.segs;
      segs.forEach((sg, i) => {
        const fur = this.ell(sg.node, this.fur, [0, -0.085, 0], [0.078 + i * 0.008, 0.16, 0.085 + i * 0.008]);
        fur.geometry = fur.geometry.clone();
        paintShade(fur.geometry, shade(this.topColor, 0.92), shade(this.topColor, 0.92), {});
      });
      const tip = this.mesh(segs[3].node, finGeometry(0.2, 0.09, 0.03, 0.022), this.glow, [0, -0.14, 0], 1, [Math.PI, 0, 0]);
      tip.castShadow = false;
      this.tails.push(t);
    } else if (sp === 'lynx' && this.def.id === 'fire_lion') {
      const t = make(0, [0.20, 0.20, 0.18, 0.16], [0.035, 0.033, 0.029, 0.026, 0.02], 1.2, c.cy + 0.08, 0.24);
      const flameMat = new THREE.MeshStandardMaterial({ color: 0xe84818, emissive: 0x9a2405, emissiveIntensity: 0.25, roughness: 0.65 });
      this.mesh(t.chain.segs[3].node, finGeometry(0.22, 0.10, 0.05, 0.025), flameMat, [0, -0.14, 0], 1, [Math.PI, 0, 0]);
      this.tails.push(t);
    } else if (sp === 'lynx') {
      for (const s of [-1, 1]) {
        const t = make(s, [0.15, 0.15, 0.14], [0.036, 0.034, 0.03, 0.022], 1.05, c.cy + 0.08, 0.2);
        t.base.rotation.z = -s * 0.22;
        const flame = this.mesh(t.chain.segs[2].node, finGeometry(0.2, 0.08, 0.05, 0.02), this.glow, [0, -0.12, 0], 1, [Math.PI, 0, 0]);
        flame.castShadow = false;
        // dark tip ring
        this.mesh(t.chain.segs[1].node, new THREE.CylinderGeometry(0.037, 0.037, 0.05, 10), this.dark, [0, -0.1, 0], 1, undefined, false);
        this.tails.push(t);
      }
    } else if (sp === 'bear') {
      const t = make(0, [0.09, 0.08], [0.06, 0.07, 0.04], 1.0, c.cy + 0.12, 0.1);
      this.tails.push(t);
    } else {
      const t = make(0, [0.14, 0.14, 0.13], [0.04, 0.05, 0.045, 0.02], 1.0, c.cy + 0.1, 0.18);
      // ribbon of starlight
      const ribbon = this.mesh(t.chain.segs[2].node, finGeometry(0.42, 0.11, 0.12, 0.02), this.glow, [0, -0.1, 0], 1, [Math.PI, 0, 0]);
      ribbon.castShadow = false;
      this.tails.push(t);
    }
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Species flourishes (aether crystals, brass barding, antlers...)
  // ---------------------------------------------------------------------------------------------------------------
  private dress(species: QuadSpecies): void {
    if (species === 'wolf') this.dressWolf();
    else if (species === 'lynx' && this.def.id === 'fire_lion') this.dressLion();
    else if (species === 'lynx') this.dressLynx();
    else if (species === 'bear') this.dressBear();
    else this.dressStag();
  }

  private spineY(z: number): number {
    return this.cfg.cy + radiusAt(this.cfg.ctrl, z) * this.cfg.sy;
  }

  private dressWolf(): void {
    const c = this.cfg;
    // swept crest of fur blades running down the neck and withers (flat faces in the sagittal plane, curling back)
    for (let i = 0; i < 8; i++) {
      const z = 0.5 - i * 0.055;
      const len = 0.2 - i * 0.012;
      const blade = this.mesh(this.group, finGeometry(len, 0.1, 0.07, 0.03), this.accent, [0, this.spineY(Math.min(z, 0.45)) + (i < 3 ? 0.14 - i * 0.045 : -0.02), z], 1, [-0.95 + i * 0.05, -Math.PI / 2, 0]);
      blade.castShadow = true;
    }
    for (const s of [-1, 1]) {
      // shoulder mane tufts framing the crest
      for (let i = 0; i < 3; i++) {
        const b = this.mesh(this.group, finGeometry(0.18 - i * 0.025, 0.09, 0.05, 0.026), this.accent, [s * (0.07 + i * 0.012), this.spineY(0.3) + 0.01 - i * 0.025, 0.36 - i * 0.07], 1, [-0.95, -Math.PI / 2 + s * 0.3, 0]);
        b.castShadow = true;
      }
    }
    // aether crystal spines along the back
    for (let s = 0; s < 5; s++) {
      const z = -0.32 + s * 0.14;
      const cr = this.mesh(this.group, crystalGeometry(0.17 - s * 0.016, 0.028, 4), this.glow, [0, this.spineY(z) - 0.01, z], 1, [-0.38, Math.PI / 4, 0], false);
      cr.castShadow = false;
    }
    // cheek ruffs
    for (const s of [-1, 1]) {
      this.mesh(this.head, finGeometry(0.15, 0.08, 0.02, 0.02), this.accent, [s * 0.085, -0.03, 0.02], 1, [-0.4, s * 0.5, -s * 1.15]);
    }
    void c;
  }

  private dressLion(): void {
    // The cub has its own cheek ruff; its animated crest and evolved mane are
    // attached by AnimalRig. It must not inherit the stag's crystal antlers.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        const tuft = this.mesh(this.head, finGeometry(0.11 - i * 0.02, 0.055, 0.02, 0.015), this.accent,
          [side * (0.08 + i * 0.01), -0.035 - i * 0.035, -0.005], 1,
          [-0.4, side * 0.45, -side * 1.15]);
        tuft.name = 'lion-cheek-ruff';
      }
    }
  }

  private dressLynx(): void {
    // spots on the flanks and back
    let seed = 7;
    const rnd = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const c = this.cfg;
    for (let i = 0; i < 18; i++) {
      const z = -0.38 + rnd() * 0.78;
      const ang = (rnd() * 0.5 + 0.08) * Math.PI; // from the back (0) down the flank (pi/2)
      const side = rnd() < 0.5 ? -1 : 1;
      const r = radiusAt(c.ctrl, z);
      const x = side * Math.sin(ang) * r * c.sx * 0.985;
      const y = c.cy + Math.cos(ang) * r * c.sy * 0.985;
      const spot = this.ell(this.group, this.dark, [x, y, z], [0.03 + rnd() * 0.02, 0.012, 0.034 + rnd() * 0.02]);
      spot.lookAt(new THREE.Vector3(x * 2, y * 1.02 + 0.2, z));
      spot.castShadow = false;
    }
    // shoulder flame-blades
    for (const s of [-1, 1]) {
      const fl = this.mesh(this.group, finGeometry(0.34, 0.1, 0.14, 0.026), this.glow, [s * 0.14, this.spineY(0.28) - 0.03, 0.26], 1, [-0.95, s * 0.2, -s * 0.5]);
      fl.castShadow = false;
    }
    // tufted ears + cheek ruffs + saber fangs
    for (const e of this.ears) {
      const tuft = this.mesh(e.g, crystalGeometry(0.1, 0.02, 6), this.glow, [0, this.cfg.head.earLen * 0.96, 0], 1, [0, 0, 0], false);
      tuft.castShadow = false;
    }
    for (const s of [-1, 1]) {
      this.mesh(this.head, finGeometry(0.17, 0.09, 0.03, 0.02), this.accent, [s * 0.09, -0.03, 0.0], 1, [-0.4, s * 0.55, -s * 1.2]);
      const sab = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.04, -0.05, 0.19),
        new THREE.Vector3(s * 0.045, -0.12, 0.215),
        new THREE.Vector3(s * 0.04, -0.2, 0.195),
      ]);
      this.mesh(this.head, taperedTube(sab.getPoints(8), [0.017, 0.012, 0.003], { radial: 8, tubular: 10 }), this.fang, [0, 0, 0], 1, undefined, false);
    }
  }

  private dressBear(): void {
    const c = this.cfg;
    // shoulder hump (the grizzly's characteristic mass) over the withers
    const hump = this.ell(this.group, this.fur, [0, c.cy + 0.27, 0.3], [0.27, 0.19, 0.3]);
    this.paintMass(hump);
    // brass war-barding saddle over the back + reactor core
    this.seatY = c.cy + 0.44;
    const saddle = this.ell(this.group, this.brass, [0, c.cy + 0.36, 0.04], [0.36, 0.1, 0.4]);
    saddle.rotation.x = -0.05;
    this.mesh(this.group, new THREE.TorusGeometry(0.33, 0.014, 8, 36), this.brass, [0, c.cy + 0.3, 0.04], [1, 1, 1.15], [Math.PI / 2, 0, 0]);
    const core = this.mesh(this.group, new THREE.OctahedronGeometry(0.1, 1), this.glow, [0, c.cy + 0.55, 0.26]);
    core.castShadow = false;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      this.ell(this.group, this.brass, [Math.cos(a) * 0.25, c.cy + 0.425, 0.04 + Math.sin(a) * 0.28], [0.022, 0.022, 0.022]);
    }
    // spiked pauldrons
    for (const s of [-1, 1]) {
      const p = this.ell(this.group, this.brass, [s * 0.4, c.cy + 0.16, 0.36], [0.17, 0.12, 0.2], [0, 0, -s * 0.5]);
      p.castShadow = true;
      const sp = this.mesh(this.group, crystalGeometry(0.2, 0.05, 6), this.brass, [s * 0.5, c.cy + 0.22, 0.36], 1, [0, 0, -s * 1.15]);
      sp.castShadow = true;
    }
    // head: crest plate + tusks
    const h = c.head;
    const crest = this.mesh(this.head, finGeometry(0.2, 0.18, 0.06, 0.04), this.brass, [0, h.skull[1] * 0.8, 0.04], 1, [-1.25, 0, 0]);
    crest.castShadow = true;
    for (const s of [-1, 1]) {
      this.mesh(this.head, crystalGeometry(0.15, 0.026, 8), this.fang, [s * 0.1, h.muzzleDrop - 0.05, h.skullZ + h.skull[2] * 0.4 + h.muzzleLen * 0.65], 1, [Math.PI - 0.35, 0, -s * 0.2], false);
    }
  }

  private dressStag(): void {
    const c = this.cfg;
    const head = this.head;
    const gl = this.glow;
    // crystal antlers
    for (const s of [-1, 1]) {
      const main = [
        new THREE.Vector3(s * 0.05, 0.07, -0.02),
        new THREE.Vector3(s * 0.15, 0.2, -0.07),
        new THREE.Vector3(s * 0.25, 0.4, -0.1),
        new THREE.Vector3(s * 0.2, 0.6, -0.02),
      ];
      const antler = this.mesh(head, taperedTube(main, [0.022, 0.02, 0.016, 0.006], { radial: 8, tubular: 16 }), gl, [0, 0, 0], 1, undefined, false);
      antler.name = 'stag-antler';
      const tine = (pts: V3[], r: number): void => {
        const v = pts.map((p) => new THREE.Vector3(s * p[0], p[1], p[2]));
        this.mesh(head, taperedTube(v, [r, r * 0.55, 0.004], { radial: 6, tubular: 8 }), gl, [0, 0, 0], 1, undefined, false);
      };
      tine([[0.14, 0.18, -0.06], [0.2, 0.26, 0.04], [0.24, 0.38, 0.13]], 0.014);
      tine([[0.23, 0.38, -0.1], [0.36, 0.5, -0.14], [0.44, 0.64, -0.16]], 0.013);
      tine([[0.2, 0.52, -0.06], [0.14, 0.66, -0.0], [0.1, 0.78, 0.04]], 0.011);
    }
    // halo + star between the antlers
    const halo = this.mesh(head, new THREE.TorusGeometry(0.12, 0.014, 10, 28), this.brass, [0, 0.46, -0.05], 1, [0.05, 0, 0], false);
    halo.castShadow = false;
    const star = this.mesh(head, new THREE.OctahedronGeometry(0.045, 0), gl, [0, 0.46, -0.05], 1, undefined, false);
    star.castShadow = false;
    // shoulder crystals + chest gem + neck ruff
    for (const s of [-1, 1]) {
      const cr = this.mesh(this.group, finGeometry(0.3, 0.09, 0.14, 0.024), gl, [s * 0.12, this.spineY(0.3) - 0.02, 0.28], 1, [-0.85, s * 0.25, -s * 0.4], false);
      cr.castShadow = false;
    }
    const gem = this.mesh(this.group, new THREE.OctahedronGeometry(0.05, 0), gl, [0, c.cy - 0.05, 0.62], 1, undefined, false);
    gem.castShadow = false;
    for (let i = 0; i < 6; i++) {
      const g = this.neck[0];
      const blade = this.mesh(g, finGeometry(0.13, 0.07, 0.03, 0.02), this.accent, [0, 0.05 + i * 0.045, 0.1], 1, [0.9, 0, 0.0], false);
      blade.castShadow = false;
    }
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Evolved forms: blades of aether light on the shoulders (first evolution) and a crown + haunch blades (final form)
  // ---------------------------------------------------------------------------------------------------------------
  private dressEvolution(stage: number): void {
    if (stage <= 0) return;
    const c = this.cfg;
    const h = c.head;
    const gl = this.glow;
    const len = 0.3 + 0.09 * stage;
    for (const s of [-1, 1]) {
      // shoulder blades, swept back and outward
      const sh = this.mesh(this.group, finGeometry(len, 0.1, 0.14, 0.026), gl, [s * (c.foreJoint[0] * 0.62), this.spineY(c.foreJoint[2] + 0.02) - 0.03, c.foreJoint[2] + 0.02], 1, [-0.85, s * 0.3, -s * 0.5], false);
      sh.castShadow = false;
      if (stage >= 2) {
        // haunch blades
        const ha = this.mesh(this.group, finGeometry(len * 0.85, 0.09, 0.12, 0.024), gl, [s * (c.hindJoint[0] * 0.6), this.spineY(c.hindJoint[2]) - 0.04, c.hindJoint[2]], 1, [-0.6, s * 0.3, -s * 0.45], false);
        ha.castShadow = false;
      }
    }
    // a gem of its own light on the brow
    const gem = this.mesh(this.head, new THREE.OctahedronGeometry(0.03 + 0.012 * stage, 0), gl, [0, h.skull[1] * 0.86, h.skullZ + h.skull[2] * 0.3], 1, [0.5, 0.6, 0], false);
    gem.castShadow = false;
    if (stage >= 2) {
      // a crown of three shards behind the brow
      for (const i of [-1, 0, 1]) {
        const cr = this.mesh(this.head, crystalGeometry(0.2 - Math.abs(i) * 0.06, 0.026, 4), gl, [i * 0.06, h.skull[1] * 0.8, h.skullZ - h.skull[2] * 0.35], 1, [-0.55, Math.PI / 4, -i * 0.35], false);
        cr.castShadow = false;
      }
    }
  }
}

function lerpN(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
