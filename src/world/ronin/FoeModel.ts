// Enemy humanoids. One connected, smoothly skinned body (overlapping limb segments + shoulder / hip masses so nothing ever
// floats apart) dressed in one of seven outfits: brigand, outlaw, captain, knight, gunslinger, shadow-blade, tyrant.
// Built on the hero's skeleton (RN) so the shared IK / spring animator drives it unchanged.
import * as THREE from 'three';
import type { CharacterRig } from '../CharacterRig';
import { limbGeometry } from '../creature/CreatureKit';
import type { HumanoidSkin, Persona } from './Humanoid';
import { RN } from './RoninModel';
import { SpringChain, TAU, clothLathe, latheSmooth } from './RoninKit';
import { civDefaults, dressCivilian } from './FoeCivilians';
import type { CivCtx, CivStyle } from './FoeCivilians';

type V3 = [number, number, number];

export type FoeHat = 'bandana' | 'tricorn' | 'helm' | 'tophat' | 'hood' | 'crown_helm' | 'none';

export interface FoeStyle {
  hat: FoeHat;
  coat: number;
  trim: number;
  skin?: number;
  hair?: number;
  /** 1 = average; <1 lean, >1 heavy */
  build?: number;
  female?: boolean;
  /** peaceful townsfolk outfit (overrides the hat-based enemy outfits) */
  civ?: CivStyle;
  /** a creature Sovereign (skeleton / golem / frog) instead of an armoured human, with its colour variant */
  creature?: 'skeleton' | 'golem' | 'frog' | 'shark';
  pal?: string;
}

export function personaFor(hat: FoeHat): Persona {
  switch (hat) {
    case 'bandana':
      return 'brigand';
    case 'tricorn':
      return 'duelist';
    case 'helm':
      return 'knight';
    case 'tophat':
      return 'gunman';
    case 'hood':
      return 'shadow';
    case 'crown_helm':
      return 'tyrant';
    default:
      return 'brigand';
  }
}

const UNIT_SPHERE = new THREE.SphereGeometry(1, 18, 12);

const TORSO_PROFILE: [number, number][] = [
  [0.001, -0.14],
  [0.165, -0.13],
  [0.178, -0.02],
  [0.19, 0.1],
  [0.21, 0.24],
  [0.235, 0.38],
  [0.25, 0.49],
  [0.235, 0.57],
  [0.18, 0.62],
  [0.105, 0.655],
  [0.001, 0.67],
];

function torsoR(y: number): number {
  for (let i = 0; i < TORSO_PROFILE.length - 1; i++) {
    const [r0, y0] = TORSO_PROFILE[i];
    const [r1, y1] = TORSO_PROFILE[i + 1];
    if (y >= y0 && y <= y1) return r0 + ((y - y0) / (y1 - y0)) * (r1 - r0);
  }
  return 0.2;
}

interface Palette {
  skin: THREE.MeshStandardMaterial;
  skinDark: THREE.MeshStandardMaterial;
  shirt: THREE.MeshStandardMaterial;
  pants: THREE.MeshStandardMaterial;
  boot: THREE.MeshStandardMaterial;
  leather: THREE.MeshStandardMaterial;
  coat: THREE.MeshStandardMaterial;
  coatDark: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  steelDark: THREE.MeshStandardMaterial;
  glove: THREE.MeshStandardMaterial;
  hair: THREE.MeshStandardMaterial;
  glow: THREE.MeshBasicMaterial;
  white: THREE.MeshStandardMaterial;
  black: THREE.MeshStandardMaterial;
}

export class FoeModel implements HumanoidSkin {
  public readonly pelvis = new THREE.Group();
  public readonly leftFoot = new THREE.Group();
  public readonly rightFoot = new THREE.Group();
  public readonly fist = new THREE.Group();
  public readonly leftHand = new THREE.Group();
  public torsoMesh!: THREE.Mesh;
  public readonly breathBase = { x: 1.04, y: 1, z: 0.74 };

  public readonly ponytail: SpringChain[] = [];
  public readonly fringe: SpringChain[] = [];
  public readonly scarfTail = new SpringChain();
  public readonly ropeTail = new SpringChain();
  public readonly ropeTail2 = new SpringChain();
  public readonly sash = new SpringChain();
  public readonly gourdSwing = new SpringChain();
  public readonly scabbardSwing = new SpringChain();
  public readonly cuffTies: SpringChain[] = [];

  public readonly persona: Persona;
  private readonly mats: Palette;
  private readonly flashMats: THREE.MeshStandardMaterial[] = [];
  private readonly scabbardGroup = new THREE.Group();
  private readonly build: number;
  /** extra limb / joint thickness (townsfolk are built heavy like the hero) */
  private limbK = 1;
  private readonly female: boolean;

  constructor(private readonly rig: CharacterRig, private readonly style: FoeStyle) {
    this.persona = style.civ ? 'civ' : personaFor(style.hat);
    // townsfolk share the hero's chunky proportions: a big head on heavy shoulders, thick limbs, big hands
    const chunky = !!style.civ;
    this.build = (style.build ?? 1) * (chunky ? 1.24 : 1);
    this.female = !!style.female;
    this.mats = this.makePalette();
    this.breathBase.x = 1.04 * this.build * (this.female ? 0.9 : 1);

    const { bodyPivot, chestGroup, headGroup } = rig;
    bodyPivot.add(this.pelvis);
    this.pelvis.position.set(0, RN.hipH, 0);
    bodyPivot.add(chestGroup);
    chestGroup.position.set(0, RN.hipH + RN.waistUp, 0);
    chestGroup.add(headGroup);
    headGroup.position.set(0, RN.headY, 0);
    this.limbK = chunky ? 1.36 : 1;
    headGroup.scale.setScalar(chunky ? 1.62 : 1.14);
    chestGroup.add(rig.armorSocket);

    this.buildTorso(chestGroup);
    this.buildHead(headGroup);
    this.buildArm(1);
    this.buildArm(-1);
    this.buildPelvis();
    this.buildLegs();
    this.dress();

    headGroup.add(rig.headgearSocket);
    rig.headgearSocket.position.set(0, 0.04, 0);
  }

  // ------------------------------------------------------------------------------------------------------------
  public setFlash(on: boolean): void {
    for (const m of this.flashMats) m.emissive.setHex(on ? 0x8a2020 : 0x000000);
  }

  public setGripStyle(style: 'sword' | 'gun'): void {
    this.fist.rotation.set(style === 'gun' ? Math.PI / 2 - 0.34 : 0, 0, 0);
  }

  public setScabbardVisible(v: boolean): void {
    this.scabbardGroup.visible = v;
  }

  // ------------------------------------------------------------------------------------------------------------
  private std(color: number | THREE.Color, rough = 0.78, metal = 0.05, side: THREE.Side = THREE.FrontSide, flash = true): THREE.MeshStandardMaterial {
    // townsfolk are faceted like the hero (flat-shaded low-poly), enemies stay smooth
    const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, side, flatShading: !!this.style.civ });
    if (flash) this.flashMats.push(m);
    return m;
  }

  private makePalette(): Palette {
    const s = this.style;
    const coat = new THREE.Color(s.coat);
    const trim = new THREE.Color(s.trim);
    const hat = s.hat;
    const skin = new THREE.Color(s.skin ?? (hat === 'bandana' ? 0xc08a5e : hat === 'tophat' ? 0xe0b896 : hat === 'tricorn' ? (this.female ? 0xe8c2a0 : 0xd6a57c) : 0xd0a07a));
    const metal = hat === 'helm' || hat === 'crown_helm';
    const shirt = hat === 'bandana' ? 0xb8a98a : hat === 'hood' ? 0x2c2236 : hat === 'tophat' ? 0xf0ead8 : hat === 'crown_helm' ? 0x15151c : hat === 'helm' ? 0x5a6672 : 0xece4d0;
    const pants =
      hat === 'bandana' ? 0x4d4234 : hat === 'tricorn' ? 0x2b2528 : hat === 'tophat' ? 0x2a2f36 : hat === 'hood' ? 0x2a2030 : hat === 'helm' ? 0x3a424b : 0x17171d;
    const boot = hat === 'bandana' ? 0x35261a : hat === 'hood' ? 0x1d1722 : hat === 'tophat' ? 0x241a14 : 0x1c1613;
    const steel =
      hat === 'crown_helm'
        ? coat.clone().lerp(new THREE.Color(0x5a5a70), 0.28)
        : hat === 'helm'
        ? new THREE.Color(s.trim).lerp(coat, 0.38)
        : new THREE.Color(0xb9c0c8);
    const cv = s.civ;
    const cd = cv ? civDefaults(cv, this.female) : null;
    if (cv && cd) {
      skin.setHex(s.skin ?? cd.skin);
    }
    const m: Palette = {
      skin: this.std(skin, 0.6),
      skinDark: this.std(skin.clone().multiplyScalar(0.72), 0.7),
      shirt: this.std(cv && cd ? cv.shirt ?? cd.shirt : shirt, 0.88, 0, THREE.DoubleSide),
      pants: this.std(cv && cd ? cv.pants ?? cd.pants : pants, 0.9, 0, THREE.DoubleSide),
      boot: this.std(cv && cd ? cv.boots ?? cd.boot : boot, 0.62, 0.08),
      leather: this.std(cv ? 0x5a3e28 : hat === 'bandana' ? 0x4a321f : 0x2a1d15, 0.6, 0.08, THREE.DoubleSide),
      coat: this.std(coat, 0.84, 0.04, THREE.DoubleSide),
      coatDark: this.std(coat.clone().multiplyScalar(0.6), 0.86, 0.03, THREE.DoubleSide),
      trim: this.std(trim, hat === 'bandana' || cv ? 0.7 : 0.3, hat === 'bandana' ? 0.0 : cv ? 0.3 : 0.78, THREE.DoubleSide),
      steel: this.std(steel, 0.34, 0.78, THREE.DoubleSide),
      steelDark: this.std(steel.clone().multiplyScalar(0.58), 0.4, 0.72, THREE.DoubleSide),
      glove: cv && cd ? (cd.bareHands ? this.std(skin, 0.6) : this.std(0x4a3322, 0.65, 0.05)) : this.std(hat === 'bandana' ? 0x3d2c1d : hat === 'tophat' ? 0xe8e2d0 : 0x1e1814, 0.6, 0.05),
      hair: this.std(s.hair ?? cv?.hair ?? cd?.hair ?? (hat === 'tricorn' ? (this.female ? 0x8a2a2a : 0x2a1d14) : hat === 'tophat' ? 0x1a1a1f : 0x2a1f17), 0.55),
      glow: new THREE.MeshBasicMaterial({ color: cv?.accent ?? (hat === 'crown_helm' ? 0xff7a1a : hat === 'tophat' ? 0x38bdf8 : 0x7dd3fc) }),
      white: this.std(0xf4f1e8, 0.5, 0, THREE.FrontSide, false),
      black: this.std(0x120f10, 0.5, 0, THREE.FrontSide, false),
    };
    return m;
  }

  // ------------------------------------------------------------------------------------------------------------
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

  private limb(parent: THREE.Object3D, mat: THREE.Material, len: number, r0: number, r1: number, p: V3 = [0, 0, 0], sx = 1, sz = 1): THREE.Mesh {
    return this.mesh(parent, limbGeometry(len, r0 * this.limbK, r1 * this.limbK, { segs: 14, sx, sz }), mat, p);
  }

  /** hanging cloth panel (hem flares), pivot at the top edge, hangs along -Y */
  private panel(parent: THREE.Object3D, mat: THREE.Material, w0: number, w1: number, len: number, bow = 0.0): THREE.Mesh {
    const shape = new THREE.Shape();
    shape.moveTo(-w0 / 2, 0);
    shape.lineTo(w0 / 2, 0);
    shape.quadraticCurveTo(w1 / 2 + 0.01, -len * 0.55, w1 / 2, -len);
    shape.lineTo(-w1 / 2, -len + bow);
    shape.quadraticCurveTo(-w1 / 2 - 0.01, -len * 0.55, -w0 / 2, 0);
    const g = new THREE.ShapeGeometry(shape, 6);
    return this.mesh(parent, g, mat, [0, 0, 0], 1, undefined, true);
  }

  // ------------------------------------------------------------------------------------------------------------
  // body
  // ------------------------------------------------------------------------------------------------------------
  private buildTorso(chest: THREE.Group): void {
    const m = this.mats;
    const b = this.build;
    const f = this.female ? 0.9 : 1;
    this.torsoMesh = this.mesh(chest, latheSmooth(TORSO_PROFILE, 32, 36), m.shirt, [0, 0, 0], [this.breathBase.x, 1, this.breathBase.z]);
    this.torsoMesh.receiveShadow = true;
    // neck + trapezius + shoulder caps bridging torso and arms
    this.limb(chest, m.skin, 0.17, 0.082, 0.07, [0, 0.82, -0.005]);
    for (const sx of [-1, 1]) {
      this.ell(chest, m.shirt, [sx * 0.13 * b * f, 0.62, -0.02], [0.17 * b, 0.055, 0.1], [0, 0, -sx * 0.3]);
    }
    // chest "hump" to read as a ribcage under cloth
    this.ell(chest, m.shirt, [0, 0.38, -0.01], [0.19 * b * f, 0.2, 0.115]);
  }

  private buildHead(head: THREE.Group): void {
    const m = this.mats;
    const f = this.female;
    // skull + jaw + chin: overlapping masses so the head is one soft form
    this.ell(head, m.skin, [0, 0.075, 0.0], [f ? 0.098 : 0.104, 0.122, 0.116]);
    this.ell(head, m.skin, [0, -0.02, 0.028], [f ? 0.082 : 0.092, 0.075, 0.095]);
    this.ell(head, m.skin, [0, -0.07, 0.05], [f ? 0.05 : 0.062, 0.04, 0.05]);
    const hat = this.style.hat;
    if (hat === 'hood' || hat === 'helm' || hat === 'crown_helm') return; // face is covered
    // nose
    this.ell(head, m.skin, [0, 0.0, 0.112], [0.017, 0.03, 0.026], [-0.25, 0, 0]);
    // brows + eyes
    for (const s of [-1, 1]) {
      const brow = this.ell(head, m.hair, [s * 0.04, this.style.civ ? 0.066 : 0.062, 0.1], [0.032, 0.0085, 0.014], [0, 0, -s * (this.style.civ ? 0.1 : 0.3)]);
      brow.castShadow = false;
      this.ell(head, m.white, [s * 0.04, 0.036, 0.097], [0.017, 0.012, 0.012]);
      this.ell(head, m.black, [s * 0.04, 0.036, 0.107], [0.0085, 0.0095, 0.006]);
      this.ell(head, m.skin, [s * 0.1, 0.02, 0.0], [0.014, 0.03, 0.022]);
    }
    // mouth
    if (this.style.civ) {
      // a gentle smile
      this.mesh(head, new THREE.TorusGeometry(0.02, 0.0042, 5, 12, Math.PI), m.skinDark, [0, -0.03, 0.104], [1, 0.8, 0.6], [0, 0, Math.PI], false);
    } else {
      this.ell(head, m.skinDark, [0, -0.046, 0.1], [0.025, 0.006, 0.012]);
    }
    if (!f && this.style.hat === 'bandana') {
      // stubble + scar
      this.ell(head, m.skinDark, [0, -0.04, 0.05], [0.074, 0.05, 0.08]).castShadow = false;
    }
  }

  private buildArm(side: 1 | -1): void {
    const m = this.mats;
    const b = this.build * 1.1;
    const rig = this.rig;
    const arm = side > 0 ? rig.leftArm : rig.rightArm;
    const fore = side > 0 ? rig.leftForearm : rig.rightForearm;
    const L2 = side > 0 ? RN.armL2L : RN.armL2R;
    arm.position.set(side * RN.shoulderX, RN.shoulderY, 0);
    fore.position.set(0, -RN.armL1, 0);
    rig.chestGroup.add(arm);
    arm.add(fore);
    const sleeve = this.sleeveMat(side);
    const bare = this.style.hat === 'bandana' || (this.style.hat === 'helm' && false);
    const upperMat = bare ? m.skin : sleeve;
    // deltoid + upper arm + elbow joint ball, forearm
    this.ell(arm, upperMat, [0, 0.0, 0], [0.085 * b * this.limbK, 0.092 * this.limbK, 0.088 * b * this.limbK]);
    this.limb(arm, upperMat, RN.armL1, 0.066 * b, 0.054 * b, [0, 0, 0]);
    this.ell(fore, bare ? m.skin : sleeve, [0, 0, 0], [0.056 * b * this.limbK, 0.056 * b * this.limbK, 0.056 * b * this.limbK]);
    this.limb(fore, this.foreMat(side), L2 - 0.02, 0.054 * b, 0.041 * b, [0, 0, 0]);
    // hand / fist
    if (side > 0) {
      const hand = this.leftHand;
      hand.position.set(0, -RN.armL2L, 0);
      fore.add(hand);
      const fistL = new THREE.Group();
      fistL.scale.x = -1;
      if (this.style.civ) fistL.scale.set(-1.55, 1.55, 1.55);
      hand.add(fistL);
      this.buildFist(fistL);
    } else {
      rig.weaponSocket.position.set(0, -RN.armL2R, 0);
      fore.add(rig.weaponSocket);
      rig.weaponSocket.add(this.fist);
      if (this.style.civ) this.fist.scale.setScalar(1.55);
      this.buildFist(this.fist);
    }
  }

  private civSleeve(fore: boolean): THREE.MeshStandardMaterial {
    const m = this.mats;
    const k = this.style.civ!.kind;
    if (k === 'smith') return m.skin;
    if (k === 'merchant' || k === 'villager') return m.shirt;
    if (k === 'ranger' && fore) return m.shirt;
    return m.coat;
  }

  private sleeveMat(side: number): THREE.MeshStandardMaterial {
    const m = this.mats;
    void side;
    if (this.style.civ) return this.civSleeve(false);
    switch (this.style.hat) {
      case 'helm':
        return m.steel;
      case 'crown_helm':
        return m.steelDark;
      case 'hood':
        return m.shirt;
      case 'bandana':
        return m.shirt;
      case 'tophat':
        return m.coat;
      default:
        return m.coat;
    }
  }

  private foreMat(side: number): THREE.MeshStandardMaterial {
    const m = this.mats;
    void side;
    if (this.style.civ) return this.civSleeve(true);
    switch (this.style.hat) {
      case 'helm':
        return m.steel;
      case 'crown_helm':
        return m.steelDark;
      case 'bandana':
        return m.shirt;
      case 'hood':
        return m.leather;
      default:
        return m.coat;
    }
  }

  /** gloved fist wrapped around an axis along local Z (thumb on +Y) */
  private buildFist(fist: THREE.Group): void {
    const m = this.mats;
    this.mesh(fist, new THREE.CylinderGeometry(0.043, 0.043, 0.098, 14), m.glove, [0, 0, 0.005], [1.02, 1, 0.95], [Math.PI / 2, 0, 0]);
    this.mesh(fist, new THREE.CylinderGeometry(0.047, 0.047, 0.034, 12), m.glove, [0, 0, -0.052], 1, [Math.PI / 2, 0, 0]);
    for (let k = 0; k < 4; k++) {
      this.mesh(fist, new THREE.TorusGeometry(0.0455, 0.0115, 8, 14, Math.PI * 1.15), m.glove, [0, 0, -0.03 + k * 0.0235], [1.02, 1, 1], [0, 0, -Math.PI * 0.08]);
    }
    this.mesh(fist, new THREE.CapsuleGeometry(0.0125, 0.055, 4, 8), m.glove, [0, 0.046, 0.022], 1, [Math.PI / 2, 0, 0]);
  }

  private buildPelvis(): void {
    const m = this.mats;
    const b = this.build;
    const pel = this.pelvis;
    this.ell(pel, m.pants, [0, 0.0, 0], [0.2 * b, 0.13, 0.14]);
    this.ell(pel, m.pants, [0, 0.07, 0], [0.19 * b, 0.1, 0.135]);
    // belt
    const belt = this.mesh(pel, new THREE.TorusGeometry(0.19 * b, 0.026, 8, 28), m.leather, [0, 0.135, 0], [1, 1.0, 0.72], [Math.PI / 2, 0, 0]);
    belt.castShadow = true;
    const buckle = this.mesh(pel, new THREE.BoxGeometry(0.06, 0.05, 0.016), m.trim, [0, 0.135, 0.145 * 0.98], 1);
    buckle.castShadow = false;
    // scabbard (shown for sword wielders in the shadow-blade outfit)
    this.scabbardGroup.position.set(0.17 * b, 0.12, -0.03);
    this.scabbardGroup.visible = false;
    pel.add(this.scabbardGroup);
    const sw = new THREE.Group();
    this.scabbardGroup.add(sw);
    this.scabbardSwing.add(sw, [0.1, 0, 0.1], 90, 6, 0.7, 0.5);
    const sc = this.mesh(sw, limbGeometry(0.78, 0.024, 0.018, { segs: 8 }), m.leather, [0, 0, 0], 1, [Math.PI / 2 + 0.05, 0, 0]);
    sc.rotation.set(Math.PI / 2 - 0.45, 0, 0.12);
    sc.position.set(0, 0, 0);
    this.mesh(sw, new THREE.TorusGeometry(0.03, 0.007, 6, 14), m.trim, [0, 0.0, 0.02], 1, [Math.PI / 2, 0, 0], false);
  }

  private buildLegs(): void {
    const m = this.mats;
    const b = this.build;
    const style = this.style.hat;
    const { leftLeg, leftShin, rightLeg, rightShin } = this.rig;
    const bootMat = style === 'helm' || style === 'crown_helm' ? m.steelDark : m.boot;
    const legMat = style === 'helm' || style === 'crown_helm' ? m.steel : m.pants;
    const make = (leg: THREE.Group, shin: THREE.Group, foot: THREE.Group, side: 1 | -1): void => {
      leg.position.set(side * RN.hipHalf, 0, 0);
      this.pelvis.add(leg);
      shin.position.set(0, -RN.L1, 0);
      leg.add(shin);
      foot.position.set(0, -RN.L2, 0);
      shin.add(foot);
      // thigh + knee ball + shin: spherical caps overlap at every joint
      this.limb(leg, m.pants, RN.L1, 0.098 * b, 0.066 * b, [0, 0, 0], 1.0, 1.04);
      this.ell(shin, m.pants, [0, 0, 0], [0.068 * b * this.limbK, 0.068 * b * this.limbK, 0.07 * b * this.limbK]);
      this.limb(shin, m.pants, RN.L2 - 0.02, 0.066 * b, 0.05 * b, [0, 0, 0]);
      if (style === 'helm' || style === 'crown_helm') {
        // plate cuisse + poleyn + greave
        this.limb(leg, legMat, RN.L1 * 0.7, 0.108 * b, 0.078 * b, [0, -0.03, 0], 1, 1.03);
        this.ell(shin, m.steelDark, [0, 0.01, 0.03], [0.08 * b, 0.075, 0.07], [0.2, 0, 0]);
        this.limb(shin, legMat, RN.L2 * 0.72, 0.074 * b, 0.056 * b, [0, -0.07, 0]);
      } else if (this.style.civ && this.style.civ.kind !== 'marshal' && this.style.civ.kind !== 'ranger') {
        // plain town shoes with a short cuff
        this.limb(shin, bootMat, RN.L2 * 0.5, 0.066 * b, 0.056 * b, [0, -0.19, 0]);
        this.mesh(shin, new THREE.CylinderGeometry(0.07 * b, 0.064 * b, 0.05, 14, 1, true), bootMat, [0, -0.19, 0]);
      } else if (style !== 'hood' && style !== 'bandana') {
        // tall riding boot
        this.limb(shin, bootMat, RN.L2 * 0.74, 0.073 * b, 0.057 * b, [0, -0.1, 0]);
        this.mesh(shin, new THREE.TorusGeometry(0.072 * b, 0.014, 8, 20), bootMat, [0, -0.1, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
        // folded cuff
        this.mesh(shin, new THREE.CylinderGeometry(0.083 * b, 0.075 * b, 0.07, 18, 1, true), bootMat, [0, -0.115, 0]);
        this.mesh(shin, new THREE.TorusGeometry(0.083 * b, 0.012, 6, 20), m.trim, [0, -0.08, 0], [1, 1, 1], [Math.PI / 2, 0, 0], false);
      } else if (style === 'hood') {
        // wrapped hakama cuffs + leg wraps
        this.limb(shin, m.shirt, RN.L2 * 0.62, 0.062 * b, 0.05 * b, [0, -0.14, 0]);
        for (let i = 0; i < 6; i++) this.mesh(shin, new THREE.TorusGeometry(0.058 * b - i * 0.001, 0.009, 6, 16), m.leather, [0, -0.17 - i * 0.032, 0], [1, 1, 1], [Math.PI / 2, 0, 0], false);
      } else {
        // bandit: shorter boots with a worn fold + patch
        this.limb(shin, bootMat, RN.L2 * 0.62, 0.069 * b, 0.056 * b, [0, -0.14, 0]);
        this.mesh(shin, new THREE.CylinderGeometry(0.08 * b, 0.07 * b, 0.07, 14, 1, true), bootMat, [0, -0.15, 0]);
      }
      // boot / shoe
      this.ell(foot, bootMat, [0, 0.0, 0.0], [0.058 * b * this.limbK, 0.058 * b * this.limbK, 0.058 * b * this.limbK]);
      this.ell(foot, bootMat, [0, -0.034, 0.05], [0.056 * b * this.limbK, 0.04, 0.125 * (this.limbK > 1 ? 1.15 : 1)], [-0.05, 0, 0]);
      this.mesh(foot, new THREE.BoxGeometry(0.104 * b, 0.018, 0.255), m.black, [0, -0.062, 0.046], 1, undefined, false);
      this.ell(foot, bootMat, [0, -0.045, 0.145], [0.048, 0.03, 0.05]);
      if (style === 'helm' || style === 'crown_helm') {
        this.ell(foot, m.steel, [0, -0.026, 0.1], [0.045, 0.026, 0.085], [-0.15, 0, 0]);
      }
    };
    make(leftLeg, leftShin, this.leftFoot, 1);
    make(rightLeg, rightShin, this.rightFoot, -1);
  }

  // ------------------------------------------------------------------------------------------------------------
  // outfits
  // ------------------------------------------------------------------------------------------------------------
  private civCtx(): CivCtx {
    return {
      rig: this.rig,
      m: this.mats,
      pelvis: this.pelvis,
      build: this.build,
      female: this.female,
      breath: this.breathBase,
      mesh: (parent, geo, mat, p, sc, r, sh) => this.mesh(parent, geo, mat, p, sc, r, sh),
      ell: (parent, mat, p, sc, r) => this.ell(parent, mat, p, sc, r),
      limb: (parent, mat, len, r0, r1, p, sx, sz) => this.limb(parent, mat, len, r0, r1, p, sx, sz),
      panel: (parent, mat, w0, w1, len, bow) => this.panel(parent, mat, w0, w1, len, bow),
      shell: (mat, y0, y1, grow, gap, sxm, szm) => this.shell(mat, y0, y1, grow, gap, sxm, szm),
      std: (color, rough, metal, side, flash) => this.std(color, rough, metal, side, flash),
      torsoR,
      ribbon: ribbonGeo,
      chains: { scarf: this.scarfTail, rope: this.ropeTail, rope2: this.ropeTail2, sash: this.sash },
      hairQueue: (len, r, mat) => this.hairQueue(len, r, mat),
      tailPanels: (mat, len, count, spread, w0, w1) => this.tailPanels(mat, len, count, spread, w0, w1),
      dressCoat: (captain) => this.dressCoat(captain),
    };
  }

  private dress(): void {
    if (this.style.civ) return dressCivilian(this.civCtx(), this.style.civ);
    switch (this.style.hat) {
      case 'bandana':
        return this.dressBrigand();
      case 'tricorn':
        return this.female ? this.dressCaptain() : this.dressOutlaw();
      case 'helm':
        return this.dressKnight();
      case 'tophat':
        return this.dressGunslinger();
      case 'hood':
        return this.dressShadow();
      case 'crown_helm':
        return this.dressTyrant();
      default:
        return this.dressBrigand();
    }
  }

  /** open-front torso shell (vest / coat) following the torso profile */
  private shell(mat: THREE.Material, y0: number, y1: number, grow: number, gap = 0.5, sxm = 1, szm = 1): THREE.Mesh {
    const pts: [number, number][] = [];
    const n = 8;
    for (let i = 0; i <= n; i++) {
      const y = y0 + ((y1 - y0) * i) / n;
      pts.push([torsoR(y) + grow, y]);
    }
    const g = latheSmooth(pts, 28, 12, gap, TAU - gap * 2);
    const mesh = this.mesh(this.rig.chestGroup, g, mat, [0, 0, 0], [this.breathBase.x * sxm, 1, this.breathBase.z * szm]);
    return mesh;
  }

  private tailPanels(mat: THREE.Material, len: number, count = 2, spread = 0.075, w0 = 0.16, w1 = 0.23): void {
    const pel = this.pelvis;
    const chains = [this.ropeTail, this.sash];
    for (let i = 0; i < count; i++) {
      const side = i === 0 ? 1 : -1;
      const node = new THREE.Group();
      node.position.set(side * spread, 0.1, -0.1 * this.build);
      pel.add(node);
      const p = this.panel(node, mat, w0, w1, len, 0.03);
      p.rotation.y = Math.PI;
      p.position.z = 0;
      chains[i % 2].add(node, [0.06, 0, side * 0.04], 60, 5.5, 1.1, 0.85);
    }
  }

  private hairQueue(len: number, r: number, mat: THREE.Material): void {
    const node = new THREE.Group();
    node.position.set(0, 0.04, -0.105);
    this.rig.headGroup.add(node);
    const segs = 3;
    let parent: THREE.Object3D = node;
    const sl = len / segs;
    for (let i = 0; i < segs; i++) {
      const g = new THREE.Group();
      g.position.set(0, i === 0 ? 0 : -sl, 0);
      parent.add(g);
      this.limb(g, mat, sl, r * (1 - i * 0.15), r * (1 - (i + 1) * 0.18), [0, 0, 0]);
      this.ropeTail2.add(g, [i === 0 ? 0.25 : 0.0, 0, 0], 70, 6, 1.0, 0.9);
      parent = g;
    }
  }

  // ------------------------------------------------------------------------------------------------------------
  private dressBrigand(): void {
    const m = this.mats;
    const chest = this.rig.chestGroup;
    const b = this.build;
    // ragged leather vest, open at the front, with a second shoulder strap
    this.shell(m.coat, -0.1, 0.56, 0.014, 0.42);
    this.shell(m.coatDark, 0.46, 0.58, 0.022, 0.5);
    // stitched trim + vest hem
    this.mesh(chest, new THREE.TorusGeometry(0.19 * b, 0.011, 6, 28), m.trim, [0, 0.0, 0], [1.04 * b, 1, 0.74], [Math.PI / 2, 0, 0], false);
    // bandolier of pouches + powder horn
    const pts: THREE.Vector3[] = [];
    const nrm: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const y = 0.58 - 0.5 * t;
      const th = THREE.MathUtils.degToRad(-70 + 150 * t);
      const r = torsoR(y);
      pts.push(new THREE.Vector3(Math.sin(th) * r * 1.04 * b * 1.05, y, Math.cos(th) * r * 0.74 * 1.05));
      nrm.push(new THREE.Vector3(Math.sin(th), 0.1, Math.cos(th)).normalize());
    }
    const strapGeo = ribbonGeo(pts, nrm, 0.05);
    this.mesh(chest, strapGeo, m.leather, [0, 0, 0], 1, undefined, false);
    for (let i = 0; i < 4; i++) {
      const p = pts[4 + i * 5];
      const n = nrm[4 + i * 5];
      const pouch = this.mesh(chest, new THREE.BoxGeometry(0.055, 0.07, 0.04), m.leather, [p.x + n.x * 0.03, p.y - 0.02, p.z + n.z * 0.03], 1, undefined, true);
      pouch.lookAt(pouch.position.clone().add(n));
    }
    // ragged shoulder rag + dangling sash
    const rag = this.panel(this.rig.rightArm, m.coatDark, 0.16, 0.2, 0.2, 0.04);
    rag.position.set(0, 0.06, 0.0);
    rag.rotation.set(0.0, Math.PI / 2, 0.0);
    // hip pouches + hanging dagger
    for (const sx of [-1, 1]) {
      this.mesh(this.pelvis, new THREE.BoxGeometry(0.075, 0.1, 0.06), m.leather, [sx * 0.19 * b, 0.0, 0.07], 1);
    }
    this.mesh(this.pelvis, limbGeometry(0.24, 0.016, 0.01, { segs: 6 }), m.steelDark, [-0.2 * b, 0.07, -0.08], 1, [0.1, 0, 0.12]);
    // tattered coat tails (cloth hip wrap)
    this.tailPanels(m.coatDark, 0.4, 2, 0.1, 0.18, 0.26);
    // cloth wraps on both forearms
    for (const side of [-1, 1]) {
      const fore = side > 0 ? this.rig.leftForearm : this.rig.rightForearm;
      for (let i = 0; i < 5; i++) this.mesh(fore, new THREE.TorusGeometry(0.054 * b - i * 0.002, 0.011, 6, 14), m.shirt, [0, -0.07 - i * 0.034, 0], [1, 1, 1], [Math.PI / 2, 0, 0], false);
    }
    // head: bandana + knot + tails, tousled hair, scruffy sideburns
    const head = this.rig.headGroup;
    const cap = this.mesh(head, new THREE.SphereGeometry(0.118, 20, 14, 0, TAU, 0, Math.PI * 0.52), m.trim, [0, 0.085, -0.004], [1.0, 1.08, 1.08]);
    cap.castShadow = true;
    this.mesh(head, new THREE.TorusGeometry(0.113, 0.02, 8, 24), m.trim, [0, 0.105, -0.002], [1.0, 1, 1.06], [Math.PI / 2 - 0.05, 0, 0]);
    this.ell(head, m.trim, [0, 0.1, -0.12], [0.034, 0.03, 0.03]);
    for (let i = 0; i < 2; i++) {
      const g = new THREE.Group();
      g.position.set((i - 0.5) * 0.03, 0.095, -0.13);
      head.add(g);
      this.panel(g, m.trim, 0.04, 0.06, 0.24, 0.02).rotation.y = Math.PI * 0.5 * (i === 0 ? 1 : -1) + Math.PI / 2;
      this.scarfTail.add(g, [0.4 + i * 0.1, 0, (i - 0.5) * 0.3], 55 + i * 10, 5, 1.2 + i * 0.2, 1.0);
    }
    this.ell(head, m.hair, [0, 0.03, -0.1], [0.09, 0.06, 0.04]);
    // eyepatch-style scar band across the nose
    this.mesh(head, new THREE.BoxGeometry(0.07, 0.01, 0.01), m.skinDark, [0.02, 0.03, 0.118], 1, [0, 0, 0.5], false);
  }

  // ------------------------------------------------------------------------------------------------------------
  private dressOutlaw(): void {
    this.dressCoat(false);
    const head = this.rig.headGroup;
    const m = this.mats;
    // swept-back hair with a tied queue
    this.ell(head, m.hair, [0, 0.1, -0.03], [0.108, 0.098, 0.12]);
    this.ell(head, m.hair, [0, 0.03, -0.1], [0.08, 0.05, 0.04]);
    this.hairQueue(0.26, 0.032, m.hair);
    this.buildTricorn(m.coatDark, m.trim, false);
    // moustache
    this.ell(head, m.hair, [0, -0.032, 0.108], [0.045, 0.012, 0.014]);
  }

  private dressCaptain(): void {
    this.dressCoat(true);
    const head = this.rig.headGroup;
    const m = this.mats;
    this.ell(head, m.hair, [0, 0.1, -0.03], [0.108, 0.098, 0.12]);
    this.hairQueue(0.38, 0.036, m.hair);
    this.buildTricorn(m.coatDark, m.trim, true);
    // lips
    this.ell(head, this.std(0xa83040, 0.5, 0, THREE.FrontSide, false), [0, -0.046, 0.104], [0.024, 0.008, 0.012]);
  }

  /** long open coat with lapels, brass buttons, cuffs, waistcoat, cravat, bandolier and coat tails */
  private dressCoat(captain: boolean): void {
    const m = this.mats;
    const chest = this.rig.chestGroup;
    const b = this.build;
    // waistcoat + shirt front show through the open coat
    this.shell(m.coat, -0.12, 0.6, 0.016, 0.62);
    const vest = this.mesh(chest, latheSmooth(TORSO_PROFILE.map(([r, y]) => [r + 0.013, y] as [number, number]), 28, 4, -0.6, 1.2), m.leather, [0, 0, 0], [this.breathBase.x, 1, this.breathBase.z]);
    vest.castShadow = false;
    // cravat
    this.ell(chest, m.white, [0, 0.68, 0.06], [0.07, 0.07, 0.06]);
    this.ell(chest, m.white, [0.0, 0.64, 0.1], [0.05, 0.06, 0.03]);
    // lapels (flat ribbons from collar to waist)
    for (const s of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      const nrm: THREE.Vector3[] = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        const y = 0.66 - t * 0.56;
        const x = s * (0.05 + t * 0.07 + Math.sin(t * Math.PI) * 0.03) * b;
        const z = torsoR(y) * this.breathBase.z + 0.026;
        pts.push(new THREE.Vector3(x, y, z));
        nrm.push(new THREE.Vector3(0, 0.1, 1).normalize());
      }
      this.mesh(chest, ribbonGeo(pts, nrm, 0.07), m.coat, [0, 0, 0], 1, undefined, false);
      this.mesh(chest, ribbonGeo(pts.map((p) => p.clone().add(new THREE.Vector3(0, 0, 0.004))), nrm, 0.012), m.trim, [0, 0, 0], 1, undefined, false);
    }
    // brass buttons
    for (let i = 0; i < 5; i++) {
      this.ell(chest, m.trim, [0, 0.46 - i * 0.1, torsoR(0.46 - i * 0.1) * this.breathBase.z + 0.03], [0.014, 0.014, 0.01]);
    }
    // epaulettes + coat cuffs
    for (const s of [-1, 1]) {
      const arm = s > 0 ? this.rig.leftArm : this.rig.rightArm;
      const fore = s > 0 ? this.rig.leftForearm : this.rig.rightForearm;
      const ep = this.ell(arm, m.trim, [0, 0.08, 0], [0.095 * b, 0.022, 0.09 * b]);
      ep.castShadow = true;
      this.mesh(fore, new THREE.CylinderGeometry(0.06 * b, 0.057 * b, 0.07, 14, 1, true), m.trim, [0, -0.2, 0]);
      this.mesh(fore, new THREE.TorusGeometry(0.058 * b, 0.008, 6, 14), m.white, [0, -0.236, 0], [1, 1, 1], [Math.PI / 2, 0, 0], false);
    }
    // bandolier + shell loops
    const pts: THREE.Vector3[] = [];
    const nrm: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const y = 0.58 - 0.58 * t;
      const th = THREE.MathUtils.degToRad(70 - 150 * t);
      const r = torsoR(y);
      pts.push(new THREE.Vector3(Math.sin(th) * r * this.breathBase.x * 1.07, y, Math.cos(th) * r * this.breathBase.z * 1.07));
      nrm.push(new THREE.Vector3(Math.sin(th), 0.1, Math.cos(th)).normalize());
    }
    this.mesh(chest, ribbonGeo(pts, nrm, 0.055), m.leather, [0, 0, 0], 1, undefined, false);
    for (let i = 2; i < 22; i += 2) {
      const p = pts[i];
      const n = nrm[i];
      const shell = this.mesh(chest, new THREE.CylinderGeometry(0.014, 0.014, 0.05, 8), captain ? m.steel : m.trim, [p.x + n.x * 0.02, p.y, p.z + n.z * 0.02], 1, undefined, false);
      shell.castShadow = false;
    }
    this.tailPanels(m.coat, 0.62, 2, 0.085, 0.17, 0.27);
    // sash at the waist
    this.mesh(this.pelvis, new THREE.TorusGeometry(0.2 * b, 0.034, 8, 28), captain ? m.trim : m.coatDark, [0, 0.11, 0], [1, 1, 0.76], [Math.PI / 2, 0, 0]);
  }

  private buildTricorn(mat: THREE.Material, trim: THREE.Material, plume: boolean): void {
    const head = this.rig.headGroup;
    const crown = latheSmooth(
      [
        [0.001, -0.02],
        [0.126, -0.02],
        [0.13, 0.04],
        [0.118, 0.1],
        [0.09, 0.14],
        [0.001, 0.15],
      ],
      24,
      14
    );
    this.mesh(head, crown, mat, [0, 0.145, 0], [1.0, 1, 1.08]);
    // three-cornered upturned brim
    const brim = new THREE.Shape();
    const R = 0.24;
    for (let i = 0; i <= 90; i++) {
      const a = (i / 90) * TAU;
      const k = 1 + 0.2 * Math.cos(3 * a + Math.PI / 2);
      const x = Math.cos(a) * R * k;
      const y = Math.sin(a) * R * k;
      if (i === 0) brim.moveTo(x, y);
      else brim.lineTo(x, y);
    }
    const hole = new THREE.Path();
    hole.absellipse(0, 0, 0.122, 0.13, 0, TAU, true);
    brim.holes.push(hole);
    const bg = new THREE.ExtrudeGeometry(brim, { depth: 0.016, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1 });
    bg.rotateX(-Math.PI / 2);
    this.mesh(head, bg, mat, [0, 0.168, 0], 1, [0.0, 0, 0]);
    // gold edge band + cockade + feather
    this.mesh(head, new THREE.TorusGeometry(0.126, 0.012, 6, 28), trim, [0, 0.178, 0], [1.0, 1, 1.08], [Math.PI / 2, 0, 0], false);
    const cock = this.mesh(head, new THREE.TorusGeometry(0.03, 0.01, 8, 16), trim, [0.115, 0.215, 0.07], 1, [0, Math.PI * 0.35, 0], false);
    cock.castShadow = false;
    const fth = new THREE.Group();
    fth.position.set(0.12, 0.23, 0.0);
    head.add(fth);
    const sh = new THREE.Shape();
    sh.moveTo(0, 0);
    sh.quadraticCurveTo(0.05, 0.16, -0.12, plume ? 0.34 : 0.26);
    sh.quadraticCurveTo(-0.02, 0.12, -0.02, 0);
    const fg = new THREE.ShapeGeometry(sh, 8);
    const feather = this.mesh(fth, fg, plume ? this.mats.trim : this.mats.coatDark, [0, 0, 0], 1, [0, Math.PI / 2, 0], false);
    feather.rotation.set(-0.15, 0.4, 0.3);
    this.scarfTail.add(fth, [0.0, 0, 0.0], 50, 4, 0.5, 0.6);
  }

  // ------------------------------------------------------------------------------------------------------------
  private dressKnight(): void {
    const m = this.mats;
    const chest = this.rig.chestGroup;
    const b = this.build;
    // breastplate with centre ridge + gorget + faulds
    this.shell(m.steel, -0.08, 0.55, 0.02, 0.0);
    this.mesh(chest, new THREE.CapsuleGeometry(0.014, 0.4, 4, 8), m.steelDark, [0, 0.3, torsoR(0.3) * this.breathBase.z + 0.026], 1, undefined, false);
    this.mesh(chest, limbGeometry(0.14, 0.13 * b, 0.1 * b, { segs: 18 }), m.steel, [0, 0.74, 0], 1);
    // faulds (overlapping skirt plates) + tassets
    for (let i = 0; i < 3; i++) {
      const sk = clothLathe(
        [
          [0.2 * b + i * 0.012, 0.03],
          [0.215 * b + i * 0.012, -0.05 - i * 0.025],
        ],
        { segments: 24, samples: 4, foldAmp: 0.0 }
      );
      this.mesh(this.pelvis, sk, m.steel, [0, 0.1 - i * 0.07, 0], [1, 1, 0.8]);
    }
    // tabard (front + back panels) in house colours, swaying
    const front = new THREE.Group();
    front.position.set(0, 0.08, 0.17 * b);
    this.pelvis.add(front);
    this.panel(front, m.coat, 0.2, 0.22, 0.62, 0.04);
    this.sash.add(front, [-0.06, 0, 0], 70, 6, 1.0, 0.7);
    this.mesh(front, new THREE.BoxGeometry(0.05, 0.14, 0.004), m.trim, [0, -0.2, 0.004], 1, undefined, false);
    const back = new THREE.Group();
    back.position.set(0, 0.08, -0.17 * b);
    this.pelvis.add(back);
    const bp = this.panel(back, m.coat, 0.22, 0.26, 0.7, 0.04);
    bp.rotation.y = Math.PI;
    this.ropeTail.add(back, [0.06, 0, 0], 60, 5.5, 1.1, 0.8);
    // spiked pauldrons + couters + vambraces + gauntlet cuffs
    for (const s of [-1, 1]) {
      const arm = s > 0 ? this.rig.leftArm : this.rig.rightArm;
      const fore = s > 0 ? this.rig.leftForearm : this.rig.rightForearm;
      this.mesh(arm, new THREE.SphereGeometry(1, 20, 12, 0, TAU, 0, Math.PI * 0.55), m.steel, [s * 0.02, 0.04, 0], [0.14 * b, 0.1, 0.13 * b], [0, 0, -s * 0.2]);
      for (let i = 0; i < 3; i++) {
        this.mesh(arm, new THREE.CylinderGeometry(0.1 * b - i * 0.004, 0.115 * b - i * 0.004, 0.05, 16, 1, true), m.steelDark, [s * 0.016, -0.03 - i * 0.045, 0], [1, 1, 0.95], [0, 0, s * (0.05 + i * 0.04)]);
      }
      this.mesh(arm, new THREE.ConeGeometry(0.03, 0.12, 8), m.steel, [s * 0.1, 0.09, 0], 1, [0, 0, -s * 0.9]);
      this.ell(fore, m.steel, [0, 0.0, -0.02], [0.062 * b, 0.065, 0.066 * b]);
      this.limb(fore, m.steel, 0.2, 0.06 * b, 0.05 * b, [0, -0.04, 0]);
      this.mesh(fore, new THREE.CylinderGeometry(0.056 * b, 0.05 * b, 0.07, 14), m.steelDark, [0, -0.25, 0]);
    }
    // kite shield on the left forearm
    const sh = new THREE.Shape();
    sh.moveTo(0, 0.3);
    sh.quadraticCurveTo(0.2, 0.28, 0.2, 0.1);
    sh.quadraticCurveTo(0.19, -0.18, 0, -0.34);
    sh.quadraticCurveTo(-0.19, -0.18, -0.2, 0.1);
    sh.quadraticCurveTo(-0.2, 0.28, 0, 0.3);
    const sg = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2 });
    const shield = new THREE.Group();
    shield.position.set(0.1, -0.12, 0.02);
    shield.rotation.set(0.0, Math.PI / 2, 0.0);
    shield.scale.setScalar(0.82);
    this.rig.leftForearm.add(shield);
    this.mesh(shield, sg, m.steelDark, [0, 0, 0], 1);
    const emblem = this.mesh(shield, new THREE.CircleGeometry(0.09, 6), m.coat, [0, 0.06, 0.045], 1, undefined, false);
    emblem.rotation.z = Math.PI / 6;
    this.mesh(shield, new THREE.TorusGeometry(0.095, 0.01, 6, 6), m.trim, [0, 0.06, 0.046], 1, [0, 0, Math.PI / 6], false);
    // bucket helm with visor slit, cheek plates and a swaying horsehair plume
    this.buildHelm(false);
  }

  private buildHelm(tyrant: boolean): void {
    const m = this.mats;
    const head = this.rig.headGroup;
    const shell = latheSmooth(
      [
        [0.001, -0.115],
        [0.115, -0.11],
        [0.134, -0.04],
        [0.138, 0.04],
        [0.128, 0.11],
        [0.095, 0.16],
        [0.001, 0.19],
      ],
      28,
      18
    );
    const mat = tyrant ? m.steelDark : m.steel;
    this.mesh(head, shell, mat, [0, 0.03, 0], [1.0, 1, 1.06]);
    // brow band + visor slit (glowing)
    this.mesh(head, new THREE.TorusGeometry(0.135, 0.012, 8, 28), tyrant ? m.trim : m.steelDark, [0, 0.085, 0.0], [1.0, 1, 1.06], [Math.PI / 2, 0, 0], false);
    const slit = this.mesh(head, new THREE.BoxGeometry(0.16, 0.014, 0.02), m.glow, [0, 0.062, 0.144], 1, undefined, false);
    slit.castShadow = false;
    // breathing holes + chin plate
    for (let i = 0; i < 5; i++) this.ell(head, m.black, [0.03, -0.0 - i * 0.016, 0.142], [0.006, 0.006, 0.006]);
    this.mesh(head, new THREE.BoxGeometry(0.01, 0.1, 0.02), mat, [0, -0.03, 0.14], 1, undefined, false);
    // crest ridge
    this.mesh(head, new THREE.TorusGeometry(0.14, 0.014, 8, 24, Math.PI), tyrant ? m.trim : m.steelDark, [0, 0.07, 0], [1.0, 1.05, 1.0], [0, Math.PI / 2, 0], false);
    if (tyrant) return;
    // horsehair plume
    const root = new THREE.Group();
    root.position.set(0, 0.2, -0.04);
    head.add(root);
    let parent: THREE.Object3D = root;
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      g.position.set(0, i === 0 ? 0 : 0.0, i === 0 ? 0 : -0.1);
      parent.add(g);
      this.ell(g, m.coat, [0, 0.02, -0.04], [0.026 + (2 - i) * 0.006, 0.05, 0.075]);
      this.scarfTail.add(g, [-0.5, 0, 0], 50, 4, 1.0, 0.9);
      parent = g;
    }
  }

  // ------------------------------------------------------------------------------------------------------------
  private dressGunslinger(): void {
    const m = this.mats;
    const chest = this.rig.chestGroup;
    const b = this.build;
    // fitted tailcoat, waistcoat, cravat
    this.shell(m.coat, -0.12, 0.6, 0.016, 0.7);
    const vest = this.mesh(chest, latheSmooth(TORSO_PROFILE.map(([r, y]) => [r + 0.014, y] as [number, number]), 28, 4, -0.7, 1.4), m.trim, [0, 0, 0], [this.breathBase.x, 1, this.breathBase.z]);
    vest.castShadow = false;
    this.ell(chest, m.white, [0, 0.68, 0.06], [0.06, 0.06, 0.05]);
    for (let i = 0; i < 4; i++) this.ell(chest, m.coatDark, [0, 0.5 - i * 0.1, torsoR(0.5 - i * 0.1) * this.breathBase.z + 0.026], [0.012, 0.012, 0.01]);
    // long swallow tails
    this.tailPanels(m.coat, 0.78, 2, 0.07, 0.16, 0.2);
    // brass shoulder gears + cuffs
    for (const s of [-1, 1]) {
      const arm = s > 0 ? this.rig.leftArm : this.rig.rightArm;
      const fore = s > 0 ? this.rig.leftForearm : this.rig.rightForearm;
      this.mesh(arm, new THREE.TorusGeometry(0.075 * b, 0.014, 8, 16), m.trim, [0, 0.03, 0], [1, 1, 1], [Math.PI / 2, 0, 0], false);
      this.mesh(fore, new THREE.CylinderGeometry(0.058 * b, 0.055 * b, 0.06, 14, 1, true), m.trim, [0, -0.215, 0]);
    }
    // crossed holsters with revolvers on both hips
    for (const s of [-1, 1]) {
      const h = new THREE.Group();
      h.position.set(s * 0.215 * b, -0.04, 0.02);
      h.rotation.z = -s * 0.12;
      this.pelvis.add(h);
      this.mesh(h, new THREE.BoxGeometry(0.06, 0.18, 0.09), m.leather, [0, -0.04, 0]);
      this.mesh(h, new THREE.CylinderGeometry(0.014, 0.014, 0.1, 8), m.steel, [0, 0.07, 0.03], 1, [0.2, 0, 0], false);
      this.mesh(h, new THREE.BoxGeometry(0.03, 0.09, 0.05), this.mats.boot, [0, 0.1, -0.02], 1, [0.3, 0, 0], false);
    }
    // slim bandolier of vials
    const pts: THREE.Vector3[] = [];
    const nrm: THREE.Vector3[] = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const y = 0.55 - 0.5 * t;
      const th = THREE.MathUtils.degToRad(70 - 150 * t);
      const r = torsoR(y);
      pts.push(new THREE.Vector3(Math.sin(th) * r * this.breathBase.x * 1.08, y, Math.cos(th) * r * this.breathBase.z * 1.08));
      nrm.push(new THREE.Vector3(Math.sin(th), 0.1, Math.cos(th)).normalize());
    }
    this.mesh(chest, ribbonGeo(pts, nrm, 0.045), m.leather, [0, 0, 0], 1, undefined, false);
    for (let i = 2; i < 19; i += 3) {
      const p = pts[i];
      const n = nrm[i];
      const v = this.mesh(chest, new THREE.CylinderGeometry(0.012, 0.012, 0.05, 8), m.glow, [p.x + n.x * 0.025, p.y, p.z + n.z * 0.025], 1, undefined, false);
      v.castShadow = false;
    }
    // head: slicked hair + top hat with brass goggles
    const head = this.rig.headGroup;
    this.ell(head, m.hair, [0, 0.1, -0.03], [0.106, 0.092, 0.118]);
    this.ell(head, m.hair, [0, -0.034, 0.108], [0.042, 0.009, 0.012]);
    const brim = this.mesh(head, new THREE.CylinderGeometry(0.2, 0.205, 0.024, 28), m.coatDark, [0, 0.165, 0], [1, 1, 1.06]);
    brim.castShadow = true;
    this.mesh(head, new THREE.TorusGeometry(0.2, 0.012, 8, 28), m.coatDark, [0, 0.172, 0], [1, 1, 1.06], [Math.PI / 2, 0, 0], false);
    this.mesh(head, new THREE.CylinderGeometry(0.128, 0.138, 0.3, 24), m.coatDark, [0, 0.33, 0], [1, 1, 1.05]);
    this.mesh(head, new THREE.CylinderGeometry(0.14, 0.14, 0.05, 24), m.trim, [0, 0.205, 0], [1, 1, 1.05], undefined, false);
    this.ell(head, m.coatDark, [0, 0.48, 0], [0.128, 0.012, 0.135]);
    // goggles on the hat band
    for (const gx of [-0.06, 0.06]) {
      this.mesh(head, new THREE.TorusGeometry(0.036, 0.011, 8, 18), m.trim, [gx, 0.235, 0.145], 1, undefined, false);
      const lens = this.ell(head, m.glow, [gx, 0.235, 0.147], [0.032, 0.032, 0.012]);
      lens.castShadow = false;
    }
    this.mesh(head, new THREE.TorusGeometry(0.133, 0.008, 6, 28, Math.PI * 1.1), m.leather, [0, 0.235, 0], [1, 1, 1.05], [Math.PI / 2, 0, Math.PI * 0.95 + 0.0], false);
    // eyes get a monocle glint
    const mono = this.mesh(head, new THREE.TorusGeometry(0.026, 0.005, 6, 16), m.trim, [-0.04, 0.036, 0.113], 1, undefined, false);
    mono.castShadow = false;
  }

  // ------------------------------------------------------------------------------------------------------------
  private dressShadow(): void {
    const m = this.mats;
    const chest = this.rig.chestGroup;
    const b = this.build;
    // layered wrap robe: crossed collar, chest bands, red sash
    this.shell(m.coat, -0.1, 0.6, 0.016, 0.0);
    for (let i = 0; i < 3; i++) {
      const pts: THREE.Vector3[] = [];
      const nrm: THREE.Vector3[] = [];
      for (let k = 0; k <= 16; k++) {
        const t = k / 16;
        const y = 0.62 - t * 0.5;
        const x = (i === 0 ? 1 : -1) * (0.12 - t * 0.2) * b;
        const z = torsoR(y) * this.breathBase.z + 0.02 + i * 0.006;
        pts.push(new THREE.Vector3(x, y, z));
        nrm.push(new THREE.Vector3(0, 0.1, 1).normalize());
      }
      if (i < 2) this.mesh(chest, ribbonGeo(pts, nrm, 0.11), i === 0 ? m.coatDark : m.coat, [0, 0, 0], 1, undefined, false);
    }
    this.mesh(chest, new THREE.TorusGeometry(0.18 * b, 0.03, 8, 28), m.trim, [0, -0.03, 0], [1.04 * b, 1, 0.76], [Math.PI / 2, 0, 0]);
    // sash knot with long tails
    const knot = this.ell(this.pelvis, m.trim, [-0.13 * b, 0.11, 0.1], [0.035, 0.04, 0.03]);
    knot.castShadow = true;
    const sn = new THREE.Group();
    sn.position.set(-0.13 * b, 0.1, 0.1);
    this.pelvis.add(sn);
    this.panel(sn, m.trim, 0.05, 0.075, 0.5, 0.03).rotation.y = Math.PI / 2;
    this.sash.add(sn, [0.04, 0, 0], 55, 5, 1.2, 0.9);
    // hakama-style loose pants skirt
    const skirt = clothLathe(
      [
        [0.18 * b, 0.05],
        [0.22 * b, -0.1],
        [0.25 * b, -0.3],
      ],
      { segments: 28, samples: 6, foldAmp: 0.05, foldFreq: 6 }
    );
    this.mesh(this.pelvis, skirt, m.coatDark, [0, 0.03, 0], [1, 1, 0.84]);
    // shoulder mantle (asymmetric) + bracers
    const mantle = this.mesh(this.rig.rightArm, new THREE.SphereGeometry(1, 20, 12, 0, TAU, 0, Math.PI * 0.6), m.coatDark, [0, 0.03, 0], [0.12 * b, 0.1, 0.12 * b]);
    mantle.castShadow = true;
    for (const s of [-1, 1]) {
      const fore = s > 0 ? this.rig.leftForearm : this.rig.rightForearm;
      this.mesh(fore, new THREE.CylinderGeometry(0.058 * b, 0.05 * b, 0.16, 14), m.steelDark, [0, -0.17, 0]);
      this.mesh(fore, new THREE.TorusGeometry(0.058 * b, 0.007, 6, 14), m.trim, [0, -0.09, 0], [1, 1, 1], [Math.PI / 2, 0, 0], false);
    }
    // hood + face mask + long scarf tail
    const head = this.rig.headGroup;
    const hood = this.ell(head, m.coat, [0, 0.07, -0.025], [0.152, 0.16, 0.155]);
    hood.castShadow = true;
    // hood opening (dark shadow under the brim)
    this.ell(head, m.black, [0, 0.055, 0.105], [0.085, 0.07, 0.03]);
    this.mesh(head, new THREE.TorusGeometry(0.108, 0.016, 8, 24, Math.PI * 1.25), m.coatDark, [0, 0.07, 0.05], [1, 1.1, 1], [0.1, 0, Math.PI * 0.875 - 0.0], false);
    // lower-face mask
    const mask = this.mesh(head, limbGeometry(0.1, 0.1, 0.085, { segs: 16, sx: 1, sz: 1.1 }), m.coatDark, [0, -0.0, 0.015], 1);
    mask.rotation.x = 0.0;
    this.ell(head, m.coatDark, [0, -0.03, 0.09], [0.075, 0.07, 0.04]);
    this.mesh(head, new THREE.BoxGeometry(0.1, 0.016, 0.02), m.skinDark, [0, 0.04, 0.113], 1, undefined, false);
    // glowing eyes
    for (const s of [-1, 1]) {
      const eye = this.ell(head, this.mats.glow, [s * 0.04, 0.04, 0.115], [0.016, 0.007, 0.006], [0, 0, -s * 0.2]);
      eye.castShadow = false;
    }
    const tailNode = new THREE.Group();
    tailNode.position.set(0, 0.04, -0.14);
    head.add(tailNode);
    this.panel(tailNode, m.coat, 0.1, 0.18, 0.52, 0.04).rotation.y = Math.PI;
    this.scarfTail.add(tailNode, [0.45, 0, 0], 60, 4.5, 1.2, 1.0);
    this.scabbardGroup.visible = true;
  }

  // ------------------------------------------------------------------------------------------------------------
  private dressTyrant(): void {
    const m = this.mats;
    const chest = this.rig.chestGroup;
    const b = this.build;
    // heavy black plate with gold trim and glowing aether runes
    this.shell(m.steelDark, -0.1, 0.56, 0.024, 0.0);
    this.mesh(chest, new THREE.TorusGeometry(0.2 * b, 0.012, 8, 28), m.trim, [0, 0.52, 0], [1.1 * b, 1, 0.84], [Math.PI / 2, 0, 0], false);
    this.mesh(chest, new THREE.TorusGeometry(0.19 * b, 0.012, 8, 28), m.trim, [0, 0.0, 0], [1.04 * b, 1, 0.78], [Math.PI / 2, 0, 0], false);
    // reactor core in the chest
    const core = this.mesh(chest, new THREE.OctahedronGeometry(0.065, 1), m.glow, [0, 0.36, torsoR(0.36) * this.breathBase.z + 0.05], 1, undefined, false);
    core.castShadow = false;
    this.mesh(chest, new THREE.TorusGeometry(0.08, 0.012, 8, 20), m.trim, [0, 0.36, torsoR(0.36) * this.breathBase.z + 0.03], 1, undefined, false);
    // rune lines down the breastplate
    for (const s of [-1, 1]) {
      const r = this.mesh(chest, new THREE.BoxGeometry(0.008, 0.26, 0.006), m.glow, [s * 0.12, 0.28, torsoR(0.28) * this.breathBase.z + 0.03], 1, [0, 0, s * 0.15], false);
      r.castShadow = false;
    }
    this.mesh(chest, limbGeometry(0.16, 0.14 * b, 0.11 * b, { segs: 18 }), m.steelDark, [0, 0.76, 0], 1);
    // massive spiked pauldrons + couters
    for (const s of [-1, 1]) {
      const arm = s > 0 ? this.rig.leftArm : this.rig.rightArm;
      const fore = s > 0 ? this.rig.leftForearm : this.rig.rightForearm;
      this.mesh(arm, new THREE.SphereGeometry(1, 22, 14, 0, TAU, 0, Math.PI * 0.58), m.steelDark, [s * 0.025, 0.05, 0], [0.17 * b, 0.12, 0.16 * b], [0, 0, -s * 0.22]);
      this.mesh(arm, new THREE.TorusGeometry(0.17 * b, 0.016, 8, 24), m.trim, [s * 0.02, 0.045, 0], [1, 1, 0.95], [Math.PI / 2, 0, -s * 0.22], false);
      for (let i = 0; i < 4; i++) {
        const a = -0.9 + i * 0.6;
        this.mesh(arm, new THREE.ConeGeometry(0.03, 0.16, 8), m.steel, [s * 0.14 * Math.cos(a) + s * 0.03, 0.1, Math.sin(a) * 0.12], 1, [Math.sin(a) * 0.6, 0, -s * (0.7 + 0.2 * Math.cos(a))]);
      }
      this.ell(fore, m.steelDark, [0, 0.0, -0.02], [0.07 * b, 0.07, 0.07 * b]);
      this.limb(fore, m.steelDark, 0.22, 0.066 * b, 0.054 * b, [0, -0.04, 0]);
      this.mesh(fore, new THREE.CylinderGeometry(0.06 * b, 0.054 * b, 0.07, 14), m.trim, [0, -0.26, 0]);
    }
    // plate skirt + hanging runed tabard + long cape
    for (let i = 0; i < 3; i++) {
      const sk = clothLathe([[0.2 * b + i * 0.014, 0.03], [0.22 * b + i * 0.014, -0.06 - i * 0.03]], { segments: 24, samples: 4, foldAmp: 0.0 });
      this.mesh(this.pelvis, sk, m.steelDark, [0, 0.1 - i * 0.075, 0], [1, 1, 0.82]);
    }
    const front = new THREE.Group();
    front.position.set(0, 0.06, 0.2 * b);
    this.pelvis.add(front);
    this.panel(front, m.coat, 0.2, 0.24, 0.7, 0.05);
    this.mesh(front, new THREE.BoxGeometry(0.012, 0.4, 0.004), m.glow, [0, -0.3, 0.004], 1, undefined, false);
    this.sash.add(front, [-0.06, 0, 0], 70, 6, 1.0, 0.7);
    const cape = new THREE.Group();
    cape.position.set(0, 0.62, -0.17 * b);
    chest.add(cape);
    const cp = this.panel(cape, m.coat, 0.42 * b, 0.62 * b, 1.35, 0.1);
    cp.rotation.y = Math.PI;
    this.ropeTail.add(cape, [0.12, 0, 0], 38, 4.2, 1.0, 0.8);
    this.mesh(cape, new THREE.BoxGeometry(0.46 * b, 0.026, 0.02), m.trim, [0, 0.0, 0.0], 1, undefined, false);
    // the crown helm: horned, spired, glowing slit
    this.buildHelm(true);
    const head = this.rig.headGroup;
    for (let i = 0; i < 5; i++) {
      const ang = -0.95 + i * 0.475;
      const spire = this.mesh(head, new THREE.ConeGeometry(0.032, i === 2 ? 0.26 : 0.18, 10), m.trim, [Math.sin(ang) * 0.13, 0.27, Math.cos(ang) * 0.13 - 0.02], 1, [-0.1 * Math.cos(ang), 0, -0.12 * Math.sin(ang)]);
      spire.castShadow = true;
    }
    this.mesh(head, new THREE.TorusGeometry(0.135, 0.02, 8, 28), m.trim, [0, 0.22, 0], [1, 1, 1.05], [Math.PI / 2, 0, 0]);
    for (const s of [-1, 1]) {
      const horn = this.mesh(head, limbGeometry(0.3, 0.04, 0.012, { segs: 8 }), m.steel, [s * 0.14, 0.12, 0.0], 1, [0, 0, s * 2.2]);
      horn.rotation.set(0.0, 0.0, s * 2.1);
    }
  }
}

/** local ribbon helper (RoninKit.ribbonGeometry without the extra import churn) */
function ribbonGeo(points: THREE.Vector3[], normals: THREE.Vector3[], width: number): THREE.BufferGeometry {
  const n = points.length;
  const pos: number[] = [];
  const idx: number[] = [];
  const t = new THREE.Vector3();
  const side = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(n - 1, i + 1)];
    t.subVectors(b, a).normalize();
    side.crossVectors(t, normals[i]).normalize();
    const p = points[i];
    pos.push(p.x + side.x * width * 0.5, p.y + side.y * width * 0.5, p.z + side.z * width * 0.5);
    pos.push(p.x - side.x * width * 0.5, p.y - side.y * width * 0.5, p.z - side.z * width * 0.5);
    if (i < n - 1) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
