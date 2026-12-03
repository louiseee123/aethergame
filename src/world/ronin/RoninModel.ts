// The "Wandering Wind Ronin" hero: bare-chested swordsman with a huge windswept ponytail, oversized navy cowl,
// spiky one-shoulder pauldron, braided rope belt, baggy hakama, silver greaves and a diamond-wrapped katana.
import * as THREE from 'three';
import type { CharacterRig } from '../CharacterRig';
import type { WeaponDefinition } from '../../core/types';
import type { HumanoidSkin } from './Humanoid';
import {
  TAU,
  SpringChain,
  clothLathe,
  hornGeometry,
  lockSegGeometry,
  latheSmooth,
  lighterCloth,
  makeBraidTextures,
  makeDiamondWrapTexture,
  ribbonGeometry,
  spikeGeometry,
  spikedPlate,
} from './RoninKit';

type V3 = [number, number, number];

/** Skeleton dimensions (metres, rig-root space; the character stands ~1.86 m tall without ponytail). */
export const RN = {
  hipH: 0.97,
  L1: 0.49, // hip -> knee
  L2: 0.41, // knee -> ankle
  ankleH: 0.07,
  hipHalf: 0.125,
  waistUp: 0.1, // chest origin above hip joint line
  shoulderX: 0.345,
  shoulderY: 0.56,
  armL1: 0.31, // shoulder -> elbow
  armL2R: 0.3, // elbow -> sword grip (right)
  armL2L: 0.34, // elbow -> palm centre (left)
  headY: 0.84,
};

const TORSO_PROFILE: [number, number][] = [
  [0.001, -0.14],
  [0.17, -0.13],
  [0.186, -0.02],
  [0.196, 0.1],
  [0.222, 0.24],
  [0.256, 0.38],
  [0.272, 0.49],
  [0.255, 0.57],
  [0.19, 0.62],
  [0.11, 0.655],
  [0.001, 0.67],
];
const TORSO_SX = 1.04;
const TORSO_SZ = 0.7;
function torsoR(y: number): number {
  const prof = TORSO_PROFILE;
  for (let i = 0; i < prof.length - 1; i++) {
    const [r0, y0] = prof[i];
    const [r1, y1] = prof[i + 1];
    if (y >= y0 && y <= y1) return r0 + ((y - y0) / (y1 - y0)) * (r1 - r0);
  }
  return 0.2;
}

const UNIT_SPHERE = new THREE.SphereGeometry(1, 20, 14);

export interface RoninMaterials {
  skin: THREE.MeshStandardMaterial;
  skinDark: THREE.MeshStandardMaterial;
  cloth: THREE.MeshStandardMaterial;
  clothDark: THREE.MeshStandardMaterial;
  clothLight: THREE.MeshStandardMaterial;
  leather: THREE.MeshStandardMaterial;
  wrap: THREE.MeshStandardMaterial;
  silver: THREE.MeshStandardMaterial;
  steelBlue: THREE.MeshStandardMaterial;
  gourd: THREE.MeshStandardMaterial;
  cork: THREE.MeshStandardMaterial;
  hair: THREE.MeshStandardMaterial;
  straw: THREE.MeshStandardMaterial;
  scar: THREE.MeshStandardMaterial;
}

export class RoninModel implements HumanoidSkin {
  public readonly breathBase = { x: 1.12, y: 1, z: 0.72 };
  public readonly pelvis = new THREE.Group();
  public readonly leftFoot = new THREE.Group();
  public readonly rightFoot = new THREE.Group();
  public readonly fist = new THREE.Group();
  public readonly leftHand = new THREE.Group();
  public readonly mats: RoninMaterials;

  // secondary-motion chains (driven by RoninAnimator)
  public readonly ponytail: SpringChain[] = [];
  public readonly fringe: SpringChain[] = [];
  public readonly scarfTail = new SpringChain();
  public readonly ropeTail = new SpringChain();
  public readonly ropeTail2 = new SpringChain();
  public readonly sash = new SpringChain();
  public readonly gourdSwing = new SpringChain();
  public readonly cuffTies: SpringChain[] = [];

  // toggled parts
  private readonly bodyDressing: THREE.Object3D[] = [];
  private readonly hairFront: THREE.Object3D[] = [];
  public torsoMesh!: THREE.Mesh;
  public readonly gourdGroup = new THREE.Group();
  public readonly scabbardGroup = new THREE.Group();
  public readonly scabbardSwing = new SpringChain();
  /** aether glow over both eyes (overdrive ultimates): hidden until setEyeGlow() */
  public readonly eyeGlow = new THREE.Group();
  private eyeGlowParts: { iris: THREE.MeshBasicMaterial; halos: THREE.SpriteMaterial[]; streaks: THREE.Sprite[]; halo: THREE.Sprite[] } | null = null;
  private headRef: THREE.Group | null = null;

  constructor(private readonly rig: CharacterRig, opts: { coatColor: number; hairOrHatColor?: number }) {
    const coat = new THREE.Color(opts.coatColor);
    this.mats = {
      skin: new THREE.MeshStandardMaterial({ color: 0xc88e62, roughness: 0.58, metalness: 0.0 }),
      skinDark: new THREE.MeshStandardMaterial({ color: 0xa8704f, roughness: 0.7 }),
      cloth: new THREE.MeshStandardMaterial({ color: coat, roughness: 0.88, metalness: 0.0, side: THREE.DoubleSide }),
      clothDark: new THREE.MeshStandardMaterial({
        color: coat.clone().multiplyScalar(0.62),
        roughness: 0.9,
        side: THREE.DoubleSide,
      }),
      clothLight: new THREE.MeshStandardMaterial({
        color: lighterCloth(coat, 0.05),
        roughness: 0.85,
        side: THREE.DoubleSide,
      }),
      leather: new THREE.MeshStandardMaterial({ color: 0x3a281d, roughness: 0.6, metalness: 0.08, side: THREE.DoubleSide }),
      wrap: new THREE.MeshStandardMaterial({ color: 0x251d1b, roughness: 0.82 }),
      silver: new THREE.MeshStandardMaterial({ color: 0xc8d0da, roughness: 0.3, metalness: 0.9 }),
      steelBlue: new THREE.MeshStandardMaterial({ color: 0x3a5a96, roughness: 0.38, metalness: 0.62, side: THREE.DoubleSide }),
      gourd: new THREE.MeshStandardMaterial({ color: 0x8c9c3a, roughness: 0.38, metalness: 0.05 }),
      cork: new THREE.MeshStandardMaterial({ color: 0xc9a266, roughness: 0.85 }),
      hair: new THREE.MeshStandardMaterial({
        color: opts.hairOrHatColor ?? 0x18181b,
        roughness: 0.55,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
      straw: new THREE.MeshStandardMaterial({ color: 0xdcc86e, roughness: 0.8 }),
      scar: new THREE.MeshStandardMaterial({ color: 0xa65a4a, roughness: 0.7 }),
    };

    const { bodyPivot, chestGroup, headGroup } = rig;
    bodyPivot.add(this.pelvis);
    this.pelvis.position.set(0, RN.hipH, 0);
    bodyPivot.add(chestGroup);
    chestGroup.position.set(0, RN.hipH + RN.waistUp, 0);
    chestGroup.add(headGroup);
    headGroup.position.set(0, RN.headY, 0);
    headGroup.scale.setScalar(1.08);
    chestGroup.add(rig.armorSocket);

    this.buildTorso(chestGroup);
    this.buildCowl(chestGroup);
    this.headRef = headGroup;
    this.buildHead(headGroup);
    this.buildHair(headGroup);
    this.buildLeftArm();
    this.buildRightArm();
    this.buildPelvis();
    this.buildRope();
    this.buildScabbard();
    this.buildLegs();

    // hats from the wardrobe sit on the (smaller, heroic) head
    headGroup.add(rig.headgearSocket);
    rig.headgearSocket.scale.setScalar(0.68);
    rig.headgearSocket.position.set(0, 0.02, -0.01);
  }

  // ------------------------------------------------------------------------------------------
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

  private ellipsoid(parent: THREE.Object3D, mat: THREE.Material, p: V3, s: V3, r?: V3): THREE.Mesh {
    return this.mesh(parent, UNIT_SPHERE, mat, p, s, r);
  }

  private ropeMat(lengthM: number, tint = 0xffffff): THREE.MeshStandardMaterial {
    const tex = makeBraidTextures();
    const map = tex.map.clone();
    const bump = tex.bump.clone();
    map.repeat.set(Math.max(1, lengthM / 0.36), 1);
    bump.repeat.copy(map.repeat);
    map.needsUpdate = true;
    bump.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 1.1, color: tint, roughness: 0.9, metalness: 0 });
  }

  // ------------------------------------------------------------------------------------------
  // Torso: sculpted V-taper, pecs, six-pack, back muscles, diagonal ring-harness
  // ------------------------------------------------------------------------------------------
  private buildTorso(chest: THREE.Group): void {
    const m = this.mats;
    const prof = TORSO_PROFILE;
    const rAt = (y: number): number => torsoR(y);
    const SX = TORSO_SX;
    const SZ = TORSO_SZ;
    this.torsoMesh = this.mesh(chest, latheSmooth(prof, 36, 40), m.skin, [0, 0, 0], [SX, 1, SZ]);
    this.torsoMesh.receiveShadow = true;

    // neck + trapezius slope
    this.mesh(chest, new THREE.CylinderGeometry(0.078, 0.092, 0.17, 16), m.skin, [0, 0.69, -0.005]);
    for (const sx of [-1, 1]) {
      this.ellipsoid(chest, m.skin, [sx * 0.12, 0.615, -0.03], [0.17, 0.05, 0.105], [0, 0, -sx * 0.32]);
    }

    // pecs
    for (const sx of [-1, 1]) {
      const y = 0.42;
      const x = sx * 0.105;
      const surf = rAt(y) * SZ * Math.sqrt(Math.max(0.2, 1 - Math.pow(x / (rAt(y) * SX), 2)));
      this.ellipsoid(chest, m.skin, [x, y, surf - 0.028], [0.12, 0.082, 0.06], [0.12, sx * 0.06, -sx * 0.1]);
    }
    // six-pack (4 rows x 2) + linea alba groove
    const rows: [number, number, number][] = [
      [0.315, 0.056, 0.034],
      [0.235, 0.054, 0.033],
      [0.155, 0.05, 0.032],
      [0.085, 0.047, 0.03],
    ];
    for (const [y, w, h] of rows) {
      for (const sx of [-1, 1]) {
        const x = sx * 0.05;
        const surf = rAt(y) * SZ * Math.sqrt(Math.max(0.2, 1 - Math.pow(x / (rAt(y) * SX), 2)));
        this.ellipsoid(chest, m.skin, [x, y, surf - 0.004], [w, h, 0.03]);
      }
    }
    this.mesh(chest, new THREE.CapsuleGeometry(0.0045, 0.3, 4, 6), m.skinDark, [0, 0.22, rAt(0.22) * SZ + 0.018], 1, [0, 0, 0], false);
    // obliques / serratus
    for (const sx of [-1, 1]) {
      this.ellipsoid(chest, m.skin, [sx * 0.19, 0.2, 0.045], [0.05, 0.14, 0.09], [0, 0, -sx * 0.16]);
      this.ellipsoid(chest, m.skin, [sx * 0.2, 0.36, 0.03], [0.055, 0.09, 0.09]);
    }
    // back: lats, scapulae, spine groove
    for (const sx of [-1, 1]) {
      this.ellipsoid(chest, m.skin, [sx * 0.15, 0.33, -0.13], [0.115, 0.18, 0.06], [0.08, 0, -sx * 0.2]);
      this.ellipsoid(chest, m.skin, [sx * 0.1, 0.49, -0.15], [0.1, 0.085, 0.05], [0, 0, sx * 0.25]);
    }
    this.mesh(chest, new THREE.CapsuleGeometry(0.0055, 0.42, 4, 6), m.skinDark, [0, 0.33, -rAt(0.33) * SZ - 0.004], 1, [0, 0, 0], false);

    // -------- diagonal leather harness with silver O-ring + buckle (front diagonal + back diagonal) --------
    const pts: THREE.Vector3[] = [];
    const nrm: THREE.Vector3[] = [];
    const N = 56;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      let y: number;
      let th: number;
      if (t < 0.5) {
        const u = t / 0.5;
        y = 0.6 - 0.48 * u;
        th = THREE.MathUtils.degToRad(-84 + 164 * u);
      } else {
        const u = (t - 0.5) / 0.5;
        y = 0.12 + 0.48 * u;
        th = THREE.MathUtils.degToRad(80 + 196 * u);
      }
      const r = rAt(y);
      const x = r * SX * Math.sin(th);
      const z = r * SZ * Math.cos(th);
      const off = 1.035;
      pts.push(new THREE.Vector3(x * off, y, z * off));
      nrm.push(new THREE.Vector3(Math.sin(th) / SX, 0.12, Math.cos(th) / SZ).normalize());
    }
    const strap = this.mesh(chest, ribbonGeometry(pts, nrm, 0.056), m.leather, [0, 0, 0], 1, undefined, false);
    this.bodyDressing.push(strap);
    const ringAt = (idx: number, R: number): THREE.Mesh => {
      const ring = this.mesh(chest, new THREE.TorusGeometry(R, R * 0.24, 10, 22), m.silver, [0, 0, 0], 1, undefined, true);
      ring.position.copy(pts[idx]).addScaledVector(nrm[idx], 0.012);
      ring.lookAt(ring.position.clone().add(nrm[idx]));
      this.bodyDressing.push(ring);
      return ring;
    };
    ringAt(7, 0.036);
    ringAt(10, 0.02);
    const buckle = this.mesh(chest, new THREE.BoxGeometry(0.06, 0.05, 0.014), m.silver, [0, 0, 0], 1, undefined, true);
    buckle.position.copy(pts[25]).addScaledVector(nrm[25], 0.012);
    buckle.lookAt(buckle.position.clone().add(nrm[25]));
    this.bodyDressing.push(buckle);
    const buckleHole = this.mesh(chest, new THREE.BoxGeometry(0.034, 0.026, 0.016), m.leather, [0, 0, 0], 1, undefined, false);
    buckleHole.position.copy(buckle.position).addScaledVector(nrm[25], 0.002);
    buckleHole.lookAt(buckleHole.position.clone().add(nrm[25]));
    this.bodyDressing.push(buckleHole);
  }

  // ------------------------------------------------------------------------------------------
  // Oversized layered cowl: rolled collar riding high on the right/front, an asymmetric drape over the
  // right shoulder with a jagged pointed hem, and a fluttering scarf tail
  // ------------------------------------------------------------------------------------------
  private buildCowl(chest: THREE.Group): void {
    const m = this.mats;
    // rim height by azimuth (phi = atan2(x, z): 0 = front, +pi/2 = character's left): high at front-right
    const rimY = (phi: number): number => 0.772 + 0.034 * Math.cos(phi + 0.55);

    const collarGeo = clothLathe(
      [
        [0.252, 0.628],
        [0.238, 0.665],
        [0.222, 0.705],
        [0.206, 0.742],
        [0.198, 0.764],
      ],
      {
        segments: 44,
        samples: 16,
        foldAmp: 0.05,
        foldFreq: 7,
        foldPhase: 0.4,
        // rim rises at the front-right; the lower hem hangs in soft scalloped tongues
        yFn: (phi, _y, t) =>
          Math.pow(t, 2.4) * (rimY(phi) - 0.772) - Math.pow(1 - t, 2.2) * (0.016 + 0.02 * (0.5 + 0.5 * Math.sin(phi * 5 + 0.9))),
      }
    );
    this.mesh(chest, collarGeo, m.cloth, [0, 0, 0.012], [1.0, 1, 0.9]);

    // thick rolled rim + a second layered fold tilted the other way
    const ring = (r: number, dy: number, tilt: number, tube: number, mat: THREE.Material): void => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < 30; i++) {
        const phi = (i / 30) * TAU;
        const rr = r + 0.012 * Math.sin(3 * phi + 1.0);
        pts.push(new THREE.Vector3(Math.sin(phi) * rr, rimY(phi) + dy + tilt * Math.cos(phi + 0.55) + 0.007 * Math.sin(5 * phi), Math.cos(phi) * rr * 0.9 + 0.012));
      }
      const curve = new THREE.CatmullRomCurve3(pts, true);
      this.mesh(chest, new THREE.TubeGeometry(curve, 80, tube, 10, true), mat);
    };
    ring(0.2, 0.004, 0.0, 0.043, m.cloth);
    ring(0.226, -0.052, -0.026, 0.036, m.clothLight);

    // ---- asymmetric drape over the right shoulder (parametric sheet that clears the swinging arm) ----
    const NU = 44;
    const NV = 18;
    const phi0 = -2.85;
    const phi1 = -0.05;
    const pos: number[] = [];
    const idx: number[] = [];
    const sstepL = (a: number, b: number, x: number): number => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    for (let j = 0; j <= NV; j++) {
      const v = j / NV;
      for (let i = 0; i <= NU; i++) {
        const u = i / NU;
        const phi = phi0 + (phi1 - phi0) * u;
        // armour-free diagonal: no cloth at the front edge (neck), longest over the arm, tapering toward the back
        const gate2 = Math.exp(-Math.pow((phi + 1.3) / 0.85, 2));
        const gate = sstepL(-0.05, -1.2, phi) * sstepL(-2.95, -2.0, phi);
        const jag = (0.03 * Math.abs(Math.sin(phi * 6.5 + 0.4)) + 0.012 * Math.sin(phi * 17)) * gate;
        const topY = 0.7;
        const hemY = topY - 0.42 * gate - jag * 1.4;
        const y = topY + (hemY - topY) * Math.pow(v, 0.92);
        const base = torsoR(Math.max(-0.1, Math.min(0.66, y)));
        const armGate = gate2 * sstepL(0.67, 0.6, y);
        const rx = base * TORSO_SX + 0.034 + (0.5 - base * TORSO_SX - 0.034) * armGate * 0.96;
        const rz = base * TORSO_SZ + 0.034 + (0.2 - base * TORSO_SZ - 0.034) * armGate * 0.35;
        const fold = 1 + 0.03 * Math.sin(phi * 9 + y * 11 + 0.5) * v;
        pos.push(Math.sin(phi) * rx * fold, y, Math.cos(phi) * rz * fold);
      }
    }
    for (let j = 0; j < NV; j++) {
      for (let i = 0; i < NU; i++) {
        const a = j * (NU + 1) + i;
        const b = a + 1;
        const c = a + NU + 1;
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const drapeGeo = new THREE.BufferGeometry();
    drapeGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    drapeGeo.setIndex(idx);
    drapeGeo.computeVertexNormals();
    const drape = this.mesh(chest, drapeGeo, m.cloth, [0, 0, 0]);
    this.bodyDressing.push(drape);
    // darker inner lining just under the hem so the torn edge reads as thick cloth
    const lining = this.mesh(chest, drapeGeo, m.clothDark, [0, -0.014, 0], [0.985, 1, 0.985], undefined, false);
    this.bodyDressing.push(lining);

    // ---- fluttering scarf tail from the back of the cowl (4-link spring chain) ----
    const tailRoot = new THREE.Group();
    tailRoot.position.set(-0.07, 0.66, -0.17);
    chest.add(tailRoot);
    let parent: THREE.Object3D = tailRoot;
    const widths = [0.15, 0.135, 0.12, 0.1];
    const linkLen = 0.16;
    for (let i = 0; i < 4; i++) {
      const shape = new THREE.Shape();
      const w0 = widths[i] / 2;
      const w1 = i === 3 ? 0.012 : widths[i + 1] / 2;
      shape.moveTo(-w0, 0);
      shape.lineTo(w0, 0);
      shape.lineTo(w1, -linkLen);
      if (i === 3) shape.lineTo(0, -linkLen - 0.07);
      shape.lineTo(-w1, -linkLen);
      shape.closePath();
      const seg = new THREE.Group();
      seg.position.set(0, i === 0 ? 0 : -linkLen, 0);
      parent.add(seg);
      this.mesh(seg, new THREE.ShapeGeometry(shape), i % 2 ? m.clothDark : m.cloth, [0, 0, 0], 1, undefined, true);
      this.scarfTail.add(seg, [0.2, 0, 0], 40 - i * 7, 3.2, 1.0 + i * 0.35, 1.25);
      parent = seg;
    }
  }

  // ------------------------------------------------------------------------------------------
  // Head: fierce face, scar, stubble, straw, huge windswept ponytail
  // ------------------------------------------------------------------------------------------
  private buildHead(head: THREE.Group): void {
    const m = this.mats;
    const white = new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: 0.4 });
    const iris = new THREE.MeshStandardMaterial({ color: 0x2c1c14, roughness: 0.25 });
    const pupil = new THREE.MeshBasicMaterial({ color: 0x050505 });
    const glint = new THREE.MeshBasicMaterial({ color: 0xffffff });

    // cranium, jaw, cheekbones
    this.ellipsoid(head, m.skin, [0, 0, 0], [0.143, 0.164, 0.155]);
    this.ellipsoid(head, m.skin, [0, -0.082, 0.052], [0.098, 0.082, 0.098]);
    for (const sx of [-1, 1]) {
      this.ellipsoid(head, m.skin, [sx * 0.088, -0.035, 0.09], [0.05, 0.04, 0.045]);
      this.ellipsoid(head, m.skin, [sx * 0.1, -0.07, 0.03], [0.05, 0.055, 0.06]);
      // ears
      this.ellipsoid(head, m.skin, [sx * 0.142, 0.0, -0.012], [0.017, 0.042, 0.03]);
    }
    // nose
    this.mesh(head, new THREE.CapsuleGeometry(0.0155, 0.04, 6, 10), m.skin, [0, -0.012, 0.15], 1, [0.5, 0, 0]);
    this.ellipsoid(head, m.skin, [0, -0.035, 0.168], [0.02, 0.014, 0.016]);

    // eyes: narrowed, heavy-lidded, fierce
    for (const sx of [-1, 1]) {
      this.ellipsoid(head, white, [sx * 0.058, 0.024, 0.134], [0.03, 0.012, 0.017], [0, 0, sx * 0.14]);
      this.ellipsoid(head, iris, [sx * 0.057, 0.022, 0.1455], [0.0135, 0.0125, 0.01]);
      this.ellipsoid(head, pupil, [sx * 0.057, 0.0215, 0.1515], [0.0068, 0.0082, 0.005]);
      this.ellipsoid(head, glint, [sx * 0.057 + 0.004, 0.027, 0.1535], [0.0024, 0.0024, 0.002]);
      // heavy skin lid over the top of the eyeball + dark lash line
      this.ellipsoid(head, m.skin, [sx * 0.058, 0.037, 0.138], [0.034, 0.012, 0.02], [0, 0, sx * 0.2]);
      this.mesh(head, new THREE.CapsuleGeometry(0.0055, 0.055, 4, 8), m.hair, [sx * 0.058, 0.0295, 0.1425], 1, [0, 0, Math.PI / 2 + sx * 0.2]);
      // thick angry brow (inner end low)
      this.mesh(head, new THREE.CapsuleGeometry(0.0135, 0.07, 4, 8), m.hair, [sx * 0.064, 0.058, 0.139], 1, [0.12, 0, Math.PI / 2 + sx * 0.5]);
    }
    this.buildEyeGlow(head);
    // grim mouth + stubble shadow
    this.mesh(head, new THREE.CapsuleGeometry(0.004, 0.045, 4, 6), new THREE.MeshBasicMaterial({ color: 0x3a1a16 }), [0, -0.078, 0.147], 1, [0, 0, Math.PI / 2], false);
    const stubble = this.mesh(
      head,
      new THREE.SphereGeometry(1, 20, 12, Math.PI * 0.15, Math.PI * 1.7, Math.PI * 0.5, Math.PI * 0.48),
      new THREE.MeshBasicMaterial({ color: 0x241810, transparent: true, opacity: 0.33, depthWrite: false }),
      [0, -0.056, 0.03],
      [0.108, 0.115, 0.13],
      undefined,
      false
    );
    void stubble;
    // scar across nose bridge + cheek
    const scar = this.mesh(head, new THREE.CapsuleGeometry(0.0042, 0.1, 4, 6), m.scar, [0.03, 0.0, 0.1465], 1, [0.18, 0, 0.78], false);
    void scar;
    this.mesh(head, new THREE.CapsuleGeometry(0.003, 0.025, 4, 6), m.scar, [0.05, -0.012, 0.148], 1, [0.18, 0, 0.78], false);

    // straw stem in the corner of the mouth
    const strawGroup = new THREE.Group();
    strawGroup.position.set(0.026, -0.08, 0.148);
    strawGroup.rotation.set(-0.38, 0.62, 0.0);
    head.add(strawGroup);
    this.mesh(strawGroup, new THREE.CylinderGeometry(0.0042, 0.0042, 0.19, 6), m.straw, [0, 0, 0.09], 1, [Math.PI / 2, 0, 0], false);
    for (const [fx, fr] of [
      [-0.004, 0.22],
      [0.004, -0.2],
    ] as [number, number][]) {
      this.mesh(strawGroup, new THREE.CylinderGeometry(0.0016, 0.0036, 0.03, 4), m.straw, [fx, 0, 0.195], 1, [Math.PI / 2 - 0.1, fr, 0], false);
    }
  }

  // ------------------------------------------------------------------------------------------
  // Aether eye glow: a shell over each iris, a slit pupil, a halo and an anamorphic streak (all additive, bloom picks it up)
  // ------------------------------------------------------------------------------------------
  private buildEyeGlow(head: THREE.Group): void {
    const radial = (): THREE.CanvasTexture => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d')!;
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.18, 'rgba(255,255,255,0.75)');
      gr.addColorStop(0.5, 'rgba(255,255,255,0.18)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
      return new THREE.CanvasTexture(c);
    };
    const streakTex = (): THREE.CanvasTexture => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 32;
      const g = c.getContext('2d')!;
      const gx = g.createLinearGradient(0, 0, 256, 0);
      gx.addColorStop(0, 'rgba(255,255,255,0)');
      gx.addColorStop(0.5, 'rgba(255,255,255,1)');
      gx.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gx;
      g.fillRect(0, 0, 256, 32);
      g.globalCompositeOperation = 'destination-in';
      const gy = g.createLinearGradient(0, 0, 0, 32);
      gy.addColorStop(0, 'rgba(0,0,0,0)');
      gy.addColorStop(0.5, 'rgba(0,0,0,1)');
      gy.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gy;
      g.fillRect(0, 0, 256, 32);
      return new THREE.CanvasTexture(c);
    };
    const haloTex = radial();
    const stTex = streakTex();
    const irisMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, toneMapped: false, depthWrite: false });
    const slitMat = new THREE.MeshBasicMaterial({ color: 0x05030a, transparent: true, opacity: 0, depthWrite: false });
    const halos: THREE.SpriteMaterial[] = [];
    const haloSprites: THREE.Sprite[] = [];
    const streaks: THREE.Sprite[] = [];
    for (const sx of [-1, 1]) {
      const shell = this.mesh(this.eyeGlow, UNIT_SPHERE, irisMat, [sx * 0.057, 0.022, 0.1455], [0.0146, 0.0134, 0.0118], undefined, false);
      shell.renderOrder = 3;
      const slit = this.mesh(this.eyeGlow, UNIT_SPHERE, slitMat, [sx * 0.057, 0.0222, 0.1556], [0.0036, 0.0098, 0.0044], undefined, false);
      slit.renderOrder = 4;
      const hm = new THREE.SpriteMaterial({ map: haloTex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const halo = new THREE.Sprite(hm);
      halo.position.set(sx * 0.057, 0.022, 0.162);
      halo.scale.setScalar(0.09);
      halo.renderOrder = 5;
      this.eyeGlow.add(halo);
      halos.push(hm);
      haloSprites.push(halo);
      const sm = new THREE.SpriteMaterial({ map: stTex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const streak = new THREE.Sprite(sm);
      streak.position.set(sx * 0.057, 0.022, 0.164);
      streak.scale.set(0.3, 0.02, 1);
      streak.renderOrder = 5;
      this.eyeGlow.add(streak);
      halos.push(sm);
      streaks.push(streak);
    }
    this.eyeGlow.visible = false;
    head.add(this.eyeGlow);
    this.eyeGlowParts = { iris: irisMat, halos, streaks, halo: haloSprites };
  }

  /** k 0..1 (can exceed 1 for a flare), colour of the aether */
  public setEyeGlow(k: number, color = 0xfbbf24): void {
    const g = this.eyeGlowParts;
    if (!g) return;
    this.eyeGlow.visible = k > 0.002;
    if (!this.eyeGlow.visible) return;
    const kk = Math.min(1.15, k);
    const c = new THREE.Color(color);
    const hot = c.clone().lerp(new THREE.Color(0xffffff), 0.22);
    g.iris.color.copy(hot).multiplyScalar(0.9 + 0.9 * kk);
    g.iris.opacity = Math.min(1, k * 1.8);
    g.halos.forEach((m, i) => {
      // even entries are the round halos, odd ones the anamorphic streaks (see buildEyeGlow)
      m.color.copy(c).multiplyScalar(i % 2 ? 1.5 : 1.2);
      m.opacity = i % 2 ? Math.min(0.85, k * 0.9) : Math.min(0.7, k * 0.6);
    });
    for (const h of g.halo) h.scale.setScalar(0.034 + 0.034 * kk);
    for (const s of g.streaks) s.scale.set(0.08 + 0.34 * kk, 0.0035 + 0.0045 * kk, 1);
    // the slit pupils fade in a beat after the iris so the eye "ignites"
    this.eyeGlow.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.material !== g.iris) (m.material as THREE.MeshBasicMaterial).opacity = Math.min(1, Math.max(0, (k - 0.3) * 2.4));
    });
  }

  /** world position between the eyes + the direction the face looks along */
  public eyeWorld(out: THREE.Vector3, dir?: THREE.Vector3): THREE.Vector3 {
    const h = this.headRef;
    if (!h) return out.set(0, 1.9, 0);
    h.updateWorldMatrix(true, false);
    out.set(0, 0.024, 0.135).applyMatrix4(h.matrixWorld);
    if (dir) {
      dir.set(0, 0, 1).transformDirection(h.matrixWorld);
    }
    return out;
  }

  /** world position of the scabbard mouth and the unit axis pointing from the mouth toward the scabbard tip */
  public scabbardWorld(mouth: THREE.Vector3, axisToTip: THREE.Vector3): void {
    const g = this.scabbardGroup;
    g.updateWorldMatrix(true, false);
    mouth.set(0, 0, 0).applyMatrix4(g.matrixWorld);
    axisToTip.set(0, 0, -1).transformDirection(g.matrixWorld);
  }

  private buildHair(head: THREE.Group): void {
    const m = this.mats;
    // scalp cap tilted well back so the forehead and brows stay clear (no bowl-cut)
    const cap = this.mesh(head, new THREE.SphereGeometry(1, 28, 18, 0, TAU, 0, Math.PI * 0.4), m.hair, [0, 0.02, -0.028], [0.155, 0.174, 0.168], [-0.66, 0, 0]);
    cap.castShadow = true;
    for (const sx of [-1, 1]) {
      // swept-back temple locks kept above the ears + a thin sideburn
      this.ellipsoid(head, m.hair, [sx * 0.116, 0.078, -0.045], [0.04, 0.062, 0.095], [0.15, 0, -sx * 0.3]);
      this.mesh(head, spikeGeometry({ length: 0.075, w0: 0.03, w1: 0.018, notches: 0, thickness: 0.012 }), m.hair, [sx * 0.137, 0.03, 0.04], 1, [0, Math.PI / 2, Math.PI]);
    }

    // top-knot base + cord wrap
    this.ellipsoid(head, m.hair, [0, 0.128, -0.118], [0.058, 0.055, 0.056]);
    const cordMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.8 });
    this.mesh(head, new THREE.TorusGeometry(0.052, 0.012, 8, 18), cordMat, [0, 0.135, -0.126], 1, [Math.PI / 2 - 0.85, 0, 0]);
    this.mesh(head, new THREE.TorusGeometry(0.056, 0.01, 8, 18), cordMat, [0, 0.14, -0.134], 1, [Math.PI / 2 - 0.85, 0, 0]);

    // big windswept plume: 8 smooth flat "blade" locks fanning up-and-back from the knot; every lock is a two-link spring chain
    // so it streams, lags and flicks (the tip link curls up slightly and bends sideways for a feathered point)
    const locks: { elev: number; roll: number; len: number; w: number; flick: number; ox: number }[] = [
      { elev: 56, roll: 0.14, len: 0.64, w: 0.15, flick: 0.07, ox: 0 },
      { elev: 44, roll: 0.54, len: 0.62, w: 0.145, flick: -0.08, ox: 0.012 },
      { elev: 44, roll: -0.24, len: 0.62, w: 0.145, flick: 0.08, ox: -0.012 },
      { elev: 32, roll: 0.94, len: 0.56, w: 0.13, flick: -0.07, ox: 0.02 },
      { elev: 32, roll: -0.62, len: 0.56, w: 0.13, flick: 0.07, ox: -0.02 },
      { elev: 22, roll: 0.3, len: 0.54, w: 0.14, flick: -0.05, ox: 0.006 },
      { elev: 68, roll: 0.44, len: 0.46, w: 0.12, flick: 0.06, ox: 0.01 },
      { elev: 68, roll: -0.16, len: 0.46, w: 0.12, flick: -0.06, ox: -0.01 },
    ];
    locks.forEach((lk, i) => {
      const chain = new SpringChain();
      const k0 = 58 + (i % 3) * 8;
      const pitch0 = -(Math.PI / 2 - (lk.elev * Math.PI) / 180);
      const gA = new THREE.Group();
      gA.position.set(lk.ox, 0.145, -0.13);
      head.add(gA);
      const lenA = lk.len * 0.5;
      const lenB = lk.len * 0.56;
      this.mesh(gA, lockSegGeometry(lenA, lk.w * 0.78, lk.w, 0.42, 0, 0, 0, 8, 4), m.hair);
      const gB = new THREE.Group();
      gB.position.set(0, lenA * 0.97, 0);
      gA.add(gB);
      this.mesh(gB, lockSegGeometry(lenB, lk.w, lk.w * 0.5, 0.4, lk.flick, 0.0, 1.9, 8, 6), m.hair);
      chain.add(gA, [pitch0, 0, lk.roll], k0, 4.4, 1.1, 0.9);
      chain.add(gB, [0.36 - (i % 2) * 0.08, 0, lk.roll * 0.1], k0 * 0.62, 2.8, 1.7, 1.15);
      this.ponytail.push(chain);
    });

    // loose face-framing strands + forehead fringe (hidden when a hat is worn)
    const strand = (x: number, y: number, z: number, len: number, w: number, rest: V3, bend: number, thick = 0.011): void => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, z);
      head.add(pivot);
      this.mesh(pivot, spikeGeometry({ length: len, w0: w, w1: w * 0.7, notches: 1, notchDepth: 0.3, bend, thickness: thick }), m.hair, [0, 0, 0], 1, [0, 0, Math.PI]);
      this.hairFront.push(pivot);
      const ch = new SpringChain();
      ch.add(pivot, rest, 120, 5.5, 0.9, 0.6);
      this.fringe.push(ch);
    };
    strand(-0.125, 0.085, 0.07, 0.3, 0.024, [0.1, 0.1, 0.1], 0.016, 0.009); // long wisp framing the right cheek
    strand(0.14, 0.06, 0.06, 0.15, 0.02, [0.1, -0.15, -0.1], -0.01, 0.008);
  }

  // ------------------------------------------------------------------------------------------
  // Arms
  // ------------------------------------------------------------------------------------------
  private armSkin(upperLen: number, foreLen: number): { upper: THREE.BufferGeometry; fore: THREE.BufferGeometry } {
    const upper = latheSmooth(
      [
        [0.001, 0.075],
        [0.07, 0.052],
        [0.086, 0.0],
        [0.082, -0.07],
        [0.07, -0.17],
        [0.058, -0.26],
        [0.052, -upperLen - 0.005],
      ],
      18,
      26
    );
    const fore = latheSmooth(
      [
        [0.001, 0.03],
        [0.056, 0.018],
        [0.064, -0.03],
        [0.062, -0.09],
        [0.05, -0.19],
        [0.042, -foreLen + 0.03],
        [0.04, -foreLen + 0.04],
      ],
      16,
      22
    );
    return { upper, fore };
  }

  private buildLeftArm(): void {
    const { leftArm, leftForearm, chestGroup } = this.rig;
    const m = this.mats;
    leftArm.position.set(RN.shoulderX, RN.shoulderY, 0);
    leftForearm.position.set(0, -RN.armL1, 0);
    chestGroup.add(leftArm);
    leftArm.add(leftForearm);
    const g = this.armSkin(RN.armL1, RN.armL2L);
    this.mesh(leftArm, g.upper, m.skin, [0, 0, 0], [0.94, 1, 0.94]);
    this.mesh(leftForearm, g.fore, m.skin);

    // ---- big spiky multi-plate silver & blue pauldron (left shoulder only): a crown of curled horns over a blue
    //      steel cup, with three tiers of spiked silver lamellae sweeping down the upper arm ----
    const pauldron = new THREE.Group();
    leftArm.add(pauldron);
    this.bodyDressing.push(pauldron);
    pauldron.position.set(0.01, 0.015, 0);
    const steelGrey = new THREE.MeshStandardMaterial({ color: 0xb9c2d0, roughness: 0.3, metalness: 0.86, side: THREE.DoubleSide });
    const cupGeo = new THREE.SphereGeometry(1, 24, 14, 0, TAU, 0, Math.PI * 0.56);
    this.mesh(pauldron, cupGeo, m.steelBlue, [0.03, 0.03, 0.0], [0.14, 0.1, 0.135], [0, 0, -0.18]);
    this.mesh(pauldron, new THREE.TorusGeometry(0.139, 0.014, 8, 26), steelGrey, [0.027, 0.028, 0], [1.0, 1.0, 0.97], [Math.PI / 2, 0, -0.18]);
    for (let i = 0; i < 3; i++) {
      const rT = 0.15 - i * 0.004;
      const arc = Math.PI * (1.45 - i * 0.07);
      const plate = spikedPlate({
        rTop: rT,
        rBottom: rT + 0.014,
        height: 0.054,
        segments: 12,
        arcStart: Math.PI / 2 - arc / 2,
        arc,
        spikeLen: 0.05 + i * 0.01,
        spikeEvery: 2,
      });
      const y = -0.012 - i * 0.05;
      const tilt = 0.1 + i * 0.08;
      const x = 0.034 + i * 0.01;
      this.mesh(pauldron, plate, m.steelBlue, [x, y - 0.006, 0.0], [0.97, 1.0, 0.95], [0, 0, tilt]);
      this.mesh(pauldron, plate, steelGrey, [x, y + 0.004, 0.0], [1.0, 1.0, 0.97], [0, 0, tilt + 0.02]);
    }
    // curled horns fanning over the crest of the shoulder (tip curls toward world-up)
    const placeHorn = (bx: number, by: number, bz: number, dx: number, dy: number, dz: number, len: number, r: number, curl: number): void => {
      const dir = new THREE.Vector3(dx, dy, dz).normalize();
      const up = new THREE.Vector3(0, 1, 0);
      const zAx = up.clone().addScaledVector(dir, -up.dot(dir));
      if (zAx.lengthSq() < 1e-4) zAx.set(0, 0, 1);
      zAx.normalize();
      const xAx = new THREE.Vector3().crossVectors(dir, zAx).normalize();
      const hm = new THREE.Mesh(hornGeometry(len, r, curl, 0.85, 10, 10), steelGrey);
      hm.castShadow = true;
      hm.position.set(bx, by, bz);
      hm.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAx, dir, zAx));
      pauldron.add(hm);
    };
    placeHorn(0.075, 0.07, 0.075, 0.62, 0.7, 0.36, 0.15, 0.04, 0.03);
    placeHorn(0.11, 0.06, 0.012, 0.86, 0.5, 0.03, 0.19, 0.045, 0.04);
    placeHorn(0.09, 0.065, -0.06, 0.66, 0.55, -0.5, 0.17, 0.041, 0.035);
    placeHorn(0.05, 0.075, -0.105, 0.2, 0.55, -0.8, 0.14, 0.034, 0.03);
    placeHorn(0.145, 0.025, 0.06, 0.94, 0.1, 0.33, 0.12, 0.03, 0.015);
    placeHorn(0.155, 0.0, -0.045, 0.94, 0.08, -0.34, 0.12, 0.03, 0.015);

    // ---- armoured bracer: blue steel plate + silver cloud trim + elbow cop ----
    const bracer = new THREE.Group();
    leftForearm.add(bracer);
    this.mesh(bracer, new THREE.CylinderGeometry(0.073, 0.059, 0.2, 16, 1, true), m.steelBlue, [0, -0.165, 0]);
    this.mesh(bracer, new THREE.TorusGeometry(0.074, 0.01, 8, 20), m.silver, [0, -0.065, 0], 1, [Math.PI / 2, 0, 0]);
    this.mesh(bracer, new THREE.TorusGeometry(0.06, 0.009, 8, 20), m.silver, [0, -0.266, 0], 1, [Math.PI / 2, 0, 0]);
    this.ellipsoid(bracer, m.silver, [0.064, -0.15, 0.0], [0.02, 0.075, 0.05], [0, 0, -0.1]);
    this.mesh(bracer, new THREE.TorusGeometry(0.03, 0.007, 6, 14, Math.PI * 1.5), m.steelBlue, [0.078, -0.15, 0], 1, [0, Math.PI / 2, 0]);
    this.ellipsoid(bracer, m.steelBlue, [0.0, 0.01, -0.035], [0.062, 0.05, 0.056]);
    this.mesh(bracer, new THREE.ConeGeometry(0.016, 0.085, 8), m.silver, [0.0, 0.03, -0.09], 1, [-1.2, 0, 0]);

    // ---- fingerless glove: wrist cuff stays on the forearm; the hand itself is a loose fist (axis = local Z) that the
    //      animator rotates onto the hilt for two-handed guards and relaxes otherwise ----
    const hand = this.leftHand;
    hand.position.set(0, -RN.armL2L, 0);
    leftForearm.add(hand);
    this.mesh(leftForearm, new THREE.CylinderGeometry(0.051, 0.047, 0.06, 12), m.wrap, [0, -RN.armL2L + 0.045, 0]);
    const fistL = new THREE.Group();
    fistL.scale.x = -1;
    hand.add(fistL);
    this.buildFist(fistL);
  }

  /** Loose fist wrapped around an axis along local Z (thumb on +Y), fingerless-glove knuckle wrap on -X. */
  private buildFist(fist: THREE.Group): void {
    const m = this.mats;
    const f = new THREE.CylinderGeometry(0.043, 0.043, 0.098, 14);
    this.mesh(fist, f, m.skin, [0, 0, 0.005], [1.02, 1, 0.95], [Math.PI / 2, 0, 0]);
    this.mesh(fist, new THREE.CylinderGeometry(0.047, 0.047, 0.03, 12), m.wrap, [0, 0, -0.05], 1, [Math.PI / 2, 0, 0]);
    this.mesh(fist, new THREE.BoxGeometry(0.014, 0.075, 0.09), m.wrap, [-0.042, 0, 0.012], 1, undefined, false);
    for (let k = 0; k < 4; k++) {
      this.mesh(
        fist,
        new THREE.TorusGeometry(0.0455, 0.0115, 8, 14, Math.PI * 1.15),
        m.skin,
        [0, 0, -0.03 + k * 0.0235],
        [1.02, 1, 1],
        [0, 0, -Math.PI * 0.08]
      );
    }
    this.mesh(fist, new THREE.CapsuleGeometry(0.0125, 0.055, 4, 8), m.skin, [0.0, 0.046, 0.022], 1, [Math.PI / 2, 0, 0]);
  }

  private buildRightArm(): void {
    const { rightArm, rightForearm, chestGroup, weaponSocket } = this.rig;
    const m = this.mats;
    rightArm.position.set(-RN.shoulderX, RN.shoulderY, 0);
    rightForearm.position.set(0, -RN.armL1, 0);
    chestGroup.add(rightArm);
    rightArm.add(rightForearm);
    const g = this.armSkin(RN.armL1, RN.armL2R);
    this.mesh(rightArm, g.upper, m.skin, [0, 0, 0], [0.94, 1, 0.94]);
    this.mesh(rightForearm, g.fore, m.skin);
    // dark cloth / leather wrist wraps
    for (let i = 0; i < 6; i++) {
      const y = -0.09 - i * 0.032;
      const r = 0.063 - i * 0.0034;
      this.mesh(rightForearm, new THREE.TorusGeometry(r, 0.0125, 8, 18), m.wrap, [0, y, 0], 1, [Math.PI / 2, 0, 0], false);
    }
    this.mesh(rightForearm, new THREE.CylinderGeometry(0.051, 0.047, 0.06, 12), m.wrap, [0, -0.255, 0]);

    // sword hand lives in the weapon socket so wrist-lag moves hand and blade together
    weaponSocket.position.set(0, -RN.armL2R, 0);
    rightForearm.add(weaponSocket);
    const fist = this.fist;
    weaponSocket.add(fist);
    this.buildFist(fist);
  }

  // ------------------------------------------------------------------------------------------
  // Hakama waist, long sash panel, chunky braided rope belt + tail, gourd
  // ------------------------------------------------------------------------------------------
  private buildPelvis(): void {
    const m = this.mats;
    const pel = this.pelvis;
    const skirt = clothLathe(
      [
        [0.218, 0.19],
        [0.238, 0.15],
        [0.258, 0.06],
        [0.278, -0.05],
        [0.288, -0.16],
        [0.278, -0.26],
        [0.21, -0.33],
      ],
      { segments: 32, foldAmp: 0.04, foldFreq: 8, foldPhase: 0.6 }
    );
    this.mesh(pel, skirt, m.cloth, [0, 0, 0.0], [1.0, 1, 0.84]);
    // inner waist cloth lip above the rope
    this.mesh(pel, new THREE.TorusGeometry(0.215, 0.026, 8, 28), m.clothLight, [0, 0.2, 0], [1.0, 1.0, 0.84], [Math.PI / 2, 0, 0]);

    // long dark-navy sash panel hanging off the right hip down to the shins (two-link chain so it can bend)
    const sashRoot = new THREE.Group();
    sashRoot.position.set(-0.3, 0.17, 0.03);
    pel.add(sashRoot);
    const s1 = new THREE.Shape();
    s1.moveTo(-0.08, 0);
    s1.lineTo(0.08, 0);
    s1.lineTo(0.1, -0.36);
    s1.lineTo(-0.1, -0.36);
    s1.closePath();
    this.mesh(sashRoot, new THREE.ShapeGeometry(s1), m.clothDark);
    this.sash.add(sashRoot, [-0.03, -0.38, -0.1], 55, 3.4, 0.8, 0.9);
    const sashLow = new THREE.Group();
    sashLow.position.set(0, -0.36, 0.002);
    sashRoot.add(sashLow);
    const s2 = new THREE.Shape();
    s2.moveTo(-0.1, 0);
    s2.lineTo(0.1, 0);
    s2.lineTo(0.118, -0.3);
    s2.lineTo(0.07, -0.42);
    s2.lineTo(0.03, -0.34);
    s2.lineTo(-0.01, -0.52);
    s2.lineTo(-0.06, -0.37);
    s2.lineTo(-0.118, -0.4);
    s2.closePath();
    this.mesh(sashLow, new THREE.ShapeGeometry(s2), m.clothDark);
    this.sash.add(sashLow, [0.06, 0, 0.02], 34, 2.6, 1.3, 1.1);
  }

  private buildRope(): void {
    const m = this.mats;
    const pel = this.pelvis;
    // two heavy braided loops around the waist
    const loop = (y0: number, a: number, b: number, tilt: number, phase: number, rad: number): void => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < 44; i++) {
        const al = (i / 44) * TAU;
        const x = a * Math.sin(al);
        const z = b * Math.cos(al);
        pts.push(new THREE.Vector3(x, y0 + tilt * x + 0.014 * Math.sin(2 * al + phase), z));
      }
      const curve = new THREE.CatmullRomCurve3(pts, true);
      const len = curve.getLength();
      this.mesh(pel, new THREE.TubeGeometry(curve, 128, rad, 12, true), this.ropeMat(len), [0, 0, 0]);
    };
    loop(0.078, 0.288, 0.236, 0.08, 0.5, 0.043);
    loop(0.154, 0.272, 0.222, -0.07, 2.2, 0.04);

    // big front-left knot
    this.mesh(pel, new THREE.TorusKnotGeometry(0.058, 0.03, 90, 12, 2, 3), this.ropeMat(0.9), [0.15, 0.118, 0.228], [1.0, 1.0, 0.85], [0.2, 0.35, 0.5]);

    // long braided tail with a frayed tassel: five-link spring chain curving out from the left hip
    const tailRoot = new THREE.Group();
    tailRoot.position.set(0.19, 0.09, 0.235);
    pel.add(tailRoot);
    let parent: THREE.Object3D = tailRoot;
    const linkLen = 0.125;
    for (let i = 0; i < 5; i++) {
      const seg = new THREE.Group();
      seg.position.set(0, i === 0 ? 0 : -linkLen, 0);
      parent.add(seg);
      const rad = 0.04 - i * 0.0026;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.0, 0),
        new THREE.Vector3(0.004 * (i % 2 ? 1 : -1), -linkLen * 0.5, 0.004),
        new THREE.Vector3(0, -linkLen, 0),
      ]);
      this.mesh(seg, new THREE.TubeGeometry(curve, 12, rad, 10, false), this.ropeMat(linkLen * 1.2), [0, 0, 0]);
      this.mesh(seg, new THREE.SphereGeometry(rad * 1.03, 10, 8), this.ropeMat(0.18), [0, -linkLen, 0], 1, undefined, false);
      this.ropeTail.add(seg, [i === 0 ? 0.1 : 0.03, 0, 0.3 + i * 0.1 - (i === 0 ? 0.0 : 0.0)], 46 - i * 5, 3.0, 1.0 + i * 0.28, 1.3);
      parent = seg;
    }
    // frayed tassel fan
    const tassel = new THREE.Group();
    tassel.position.set(0, -linkLen, 0);
    parent.add(tassel);
    const tasselMat = new THREE.MeshStandardMaterial({ color: 0xa96b34, roughness: 0.95 });
    for (let t = 0; t < 11; t++) {
      const ang = ((t - 5) / 5) * 0.6;
      const len = 0.1 + (5 - Math.abs(t - 5)) * 0.014;
      this.mesh(tassel, new THREE.ConeGeometry(0.0145, len, 5), tasselMat, [Math.sin(ang) * 0.024, -len * 0.5, ((t % 2) - 0.5) * 0.014], 1, [0, 0, ang * 0.8 + Math.PI], false);
    }
    this.ropeTail2.add(tassel, [0.1, 0, 0.0], 30, 2.2, 1.5, 1.2);

    // green sake gourd tucked behind the rope on the left hip
    const gourdPivot = this.gourdGroup;
    gourdPivot.position.set(0.225, 0.15, 0.165);
    pel.add(gourdPivot);
    const body = new THREE.Group();
    body.rotation.set(0.15, 0, -0.32);
    body.scale.setScalar(1.15);
    gourdPivot.add(body);
    this.ellipsoid(body, m.gourd, [0, -0.045, 0], [0.066, 0.07, 0.066]);
    this.ellipsoid(body, m.gourd, [0, 0.038, 0], [0.042, 0.044, 0.042]);
    this.mesh(body, new THREE.CylinderGeometry(0.016, 0.026, 0.04, 10), m.gourd, [0, 0.0, 0]);
    this.mesh(body, new THREE.CylinderGeometry(0.0155, 0.019, 0.034, 10), m.cork, [0, 0.092, 0]);
    this.mesh(body, new THREE.TorusGeometry(0.027, 0.0055, 6, 14), m.leather, [0, 0.006, 0], 1, [Math.PI / 2, 0, 0], false);
    this.gourdSwing.add(body, [0.15, 0, -0.32], 70, 3.4, 0.7, 0.5);
  }

  // ------------------------------------------------------------------------------------------
  // Empty navy lacquered scabbard (saya) threaded through the left-hip rope, tip trailing behind
  // ------------------------------------------------------------------------------------------
  private buildScabbard(): void {
    const m = this.mats;
    const L = 0.98;
    const outer = this.scabbardGroup;
    outer.position.set(0.205, 0.158, 0.29);
    outer.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0.0, -0.3, -0.95).normalize());
    this.pelvis.add(outer);
    const inner = new THREE.Group();
    outer.add(inner);

    const sayaMat = new THREE.MeshStandardMaterial({ color: 0x1b2a4d, roughness: 0.26, metalness: 0.18 });
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 10; i++) {
      const s = (i / 10) * L;
      pts.push(new THREE.Vector3(0, -0.04 * Math.pow(s / L, 2.0), -s));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const body = this.mesh(inner, new THREE.TubeGeometry(curve, 40, 0.0235, 14, false), sayaMat, [0, 0, 0], [0.82, 1.0, 1.0]);
    body.receiveShadow = true;

    // koiguchi (mouth) collar, kurikata knob, ito bands, kojiri end-cap
    this.mesh(inner, new THREE.CylinderGeometry(0.0275, 0.0275, 0.04, 14), m.silver, [0, 0, -0.012], [0.84, 1.0, 1], [Math.PI / 2, 0, 0]);
    for (const s of [0.34, 0.37, 0.62, 0.65]) {
      const p = curve.getPointAt(s / L);
      this.mesh(inner, new THREE.TorusGeometry(0.0245, 0.0035, 6, 16), m.silver, [p.x, p.y, p.z], [0.84, 1.0, 1], [0, 0, 0], false);
    }
    const knobP = curve.getPointAt(0.13 / L);
    this.mesh(inner, new THREE.SphereGeometry(0.014, 10, 8), m.silver, [knobP.x, knobP.y + 0.026, knobP.z], [0.8, 1, 1.5]);
    const endP = curve.getPointAt(1);
    this.mesh(inner, new THREE.SphereGeometry(0.027, 12, 10), m.silver, [endP.x, endP.y, endP.z - 0.012], [0.84, 1.0, 1.6]);

    // sageo cord looping down from the knob
    const cordMat = new THREE.MeshStandardMaterial({ color: 0x7a2630, roughness: 0.85 });
    const cord = new THREE.CatmullRomCurve3([
      new THREE.Vector3(knobP.x, knobP.y + 0.03, knobP.z),
      new THREE.Vector3(knobP.x + 0.02, knobP.y + 0.05, knobP.z + 0.02),
      new THREE.Vector3(knobP.x + 0.05, knobP.y - 0.05, knobP.z - 0.02),
      new THREE.Vector3(knobP.x + 0.025, knobP.y - 0.11, knobP.z - 0.05),
    ]);
    this.mesh(inner, new THREE.TubeGeometry(cord, 16, 0.0065, 6, false), cordMat, [0, 0, 0], 1, undefined, false);
    this.scabbardSwing.add(inner, [0, 0, 0], 120, 7.5, 0.22, 0.12);
  }

  public setScabbardVisible(on: boolean): void {
    this.scabbardGroup.visible = on;
  }

  // ------------------------------------------------------------------------------------------
  // Legs: balloon hakama gathered below the knee, ties, silver/blue greaves, tabi with bare toes
  // ------------------------------------------------------------------------------------------
  private buildLegs(): void {
    const m = this.mats;
    const { leftLeg, leftShin, rightLeg, rightShin } = this.rig;
    const thighPuff = clothLathe(
      [
        [0.095, 0.03],
        [0.135, -0.04],
        [0.165, -0.15],
        [0.172, -0.27],
        [0.154, -0.37],
        [0.128, -0.45],
      ],
      { segments: 26, foldAmp: 0.05, foldFreq: 6, foldPhase: 0.3 }
    );
    const shinPuff = clothLathe(
      [
        [0.128, 0.05],
        [0.142, -0.02],
        [0.138, -0.075],
        [0.104, -0.125],
        [0.083, -0.15],
      ],
      { segments: 24, foldAmp: 0.05, foldFreq: 6, foldPhase: 1.4 }
    );
    const buildLeg = (leg: THREE.Group, shin: THREE.Group, foot: THREE.Group, side: 1 | -1): void => {
      leg.position.set(side * RN.hipHalf, 0, 0);
      this.pelvis.add(leg);
      shin.position.set(0, -RN.L1, 0);
      leg.add(shin);
      foot.position.set(0, -RN.L2, 0);
      shin.add(foot);

      this.mesh(leg, new THREE.CylinderGeometry(0.075, 0.062, RN.L1, 10), m.skin, [0, -RN.L1 / 2, 0]);
      this.mesh(leg, thighPuff, m.cloth, [0, 0, 0], [0.93, 1.09, 1.05]);
      this.mesh(shin, shinPuff, m.cloth, [0, 0, 0], [0.93, 1, 1.04]);
      // cloth knee so the hakama never gaps when the knee bends
      this.ellipsoid(shin, m.cloth, [0, 0.0, 0.0], [0.122, 0.115, 0.125]);
      // black cloth tie cinching the cuff + dangling ends
      this.mesh(shin, new THREE.TorusGeometry(0.083, 0.017, 8, 20), m.wrap, [0, -0.145, 0], [0.96, 1, 1], [Math.PI / 2, 0, 0]);
      for (let t = 0; t < 5; t++) {
        const tieRoot = new THREE.Group();
        const ang = -0.9 + t * 0.8 + (side > 0 ? 0.3 : -0.3);
        tieRoot.position.set(Math.sin(ang) * 0.083, -0.15, Math.cos(ang) * 0.083);
        shin.add(tieRoot);
        const strip = new THREE.Shape();
        strip.moveTo(-0.013, 0);
        strip.lineTo(0.013, 0);
        strip.lineTo(0.008, -0.085 - (t % 2) * 0.03);
        strip.lineTo(-0.008, -0.07);
        strip.closePath();
        this.mesh(tieRoot, new THREE.ShapeGeometry(strip), m.wrap, [0, 0, 0], 1, [0, ang, 0], false);
        const ch = new SpringChain();
        ch.add(tieRoot, [0.2, 0, ang * 0.2], 120, 5, 1.2, 0.8);
        this.cuffTies.push(ch);
      }

      // shin + greave (blue steel, silver scroll trim, flared wings)
      const gy = -0.275;
      this.mesh(shin, new THREE.CylinderGeometry(0.054, 0.041, 0.27, 12), m.skin, [0, -0.255, 0]);
      const greave = new THREE.CylinderGeometry(0.064, 0.05, 0.21, 16, 1, true, -Math.PI * 0.62, Math.PI * 1.24);
      this.mesh(shin, greave, m.steelBlue, [0, gy, 0.002]);
      this.mesh(shin, new THREE.TorusGeometry(0.0655, 0.0095, 8, 16, Math.PI * 1.24), m.silver, [0, gy + 0.105, 0.002], 1, [Math.PI / 2, 0, -Math.PI * 0.12]);
      this.mesh(shin, new THREE.TorusGeometry(0.051, 0.008, 8, 16, Math.PI * 1.24), m.silver, [0, gy - 0.105, 0.002], 1, [Math.PI / 2, 0, -Math.PI * 0.12]);
      this.ellipsoid(shin, m.silver, [0, gy + 0.01, 0.062], [0.034, 0.06, 0.012], [-0.08, 0, 0]);
      this.mesh(shin, new THREE.TorusGeometry(0.02, 0.005, 6, 12, Math.PI * 1.5), m.steelBlue, [0, gy + 0.01, 0.07], 1, [0, 0, 0.5]);
      for (const wx of [-1, 1]) {
        this.mesh(shin, new THREE.ConeGeometry(0.015, 0.07, 6), m.silver, [wx * 0.06, gy + 0.11, 0.014], 1, [0, 0, -wx * 0.7]);
      }

      // tabi foot: wrapped ankle, bare heel, silver instep plate, bare toes
      this.mesh(foot, new THREE.CylinderGeometry(0.052, 0.05, 0.05, 12), m.clothDark, [0, 0.0, 0]);
      this.mesh(foot, new THREE.CapsuleGeometry(0.043, 0.12, 6, 12), m.skin, [0, -0.034, 0.05], [1.1, 1, 0.8], [Math.PI / 2, 0, 0]);
      this.mesh(foot, new THREE.BoxGeometry(0.092, 0.034, 0.07), m.clothDark, [0, -0.02, 0.03], 1, undefined, false);
      this.ellipsoid(foot, m.steelBlue, [0, -0.0, 0.058], [0.038, 0.014, 0.066], [-0.2, 0, 0]);
      this.ellipsoid(foot, m.silver, [0, 0.006, 0.06], [0.03, 0.01, 0.056], [-0.2, 0, 0]);
      const toeX = [-0.03, -0.015, 0.0, 0.015, 0.03];
      const toeR = [0.0165, 0.013, 0.012, 0.0115, 0.0105];
      for (let ti = 0; ti < 5; ti++) {
        const xx = toeX[ti] * side * -1;
        this.ellipsoid(foot, m.skin, [xx, -0.05, 0.138 - ti * 0.002], [toeR[ti] * 1.05, toeR[ti] * 0.95, toeR[ti] * 1.35]);
      }
    };
    buildLeg(leftLeg, leftShin, this.leftFoot, 1);
    buildLeg(rightLeg, rightShin, this.rightFoot, -1);
  }

  // ------------------------------------------------------------------------------------------
  // Public customisation / equipment hooks
  // ------------------------------------------------------------------------------------------
  public setCustomization(coatColor: number, hairColor: number): void {
    const c = new THREE.Color(coatColor);
    this.mats.cloth.color.copy(c);
    this.mats.clothDark.color.copy(c).multiplyScalar(0.62);
    this.mats.clothLight.color.copy(lighterCloth(c, 0.05));
    this.mats.hair.color.setHex(hairColor);
  }

  public setFlash(active: boolean): void {
    const em = active ? 0x8a2020 : 0x000000;
    for (const k of ['skin', 'cloth', 'clothDark', 'clothLight', 'leather'] as const) this.mats[k].emissive.setHex(em);
  }

  public setBodyArmorEquipped(on: boolean): void {
    for (const o of this.bodyDressing) o.visible = !on;
  }

  public setHeadgearEquipped(on: boolean): void {
    for (const o of this.hairFront) o.visible = !on;
  }

  /** 'sword' fist wraps a hilt running along +Z; 'gun' grip hangs along -Y. */
  public setGripStyle(style: 'sword' | 'gun'): void {
    this.fist.rotation.set(style === 'gun' ? Math.PI / 2 - 0.34 : 0, 0, 0);
  }
}

// ---------------------------------------------------------------------------------------------
// Katana: diamond-wrapped tsuka, silver cloud pommel + guard, curved two-tone blade with hamon line
// ---------------------------------------------------------------------------------------------
export function buildKatana(weapon: WeaponDefinition, muzzle: THREE.Object3D, glowHex?: number): THREE.Group {
  const g = new THREE.Group();
  const len = weapon.visualStyle.barrelOrBladeLength;
  const edgeCol = new THREE.Color(weapon.visualStyle.primaryColor).lerp(new THREE.Color(0xffffff), 0.62);
  const backCol = new THREE.Color(weapon.visualStyle.primaryColor).lerp(new THREE.Color(0x3f6fd0), 0.82);

  const silver = new THREE.MeshStandardMaterial({ color: 0xcbd3dd, roughness: 0.28, metalness: 0.92, emissive: glowHex ?? 0x000000, emissiveIntensity: glowHex ? 0.35 : 0 });
  const steelBlue = new THREE.MeshStandardMaterial({ color: 0x35538c, roughness: 0.36, metalness: 0.7 });

  // tsuka (hilt) with diamond wrap
  const wrapTex = makeDiamondWrapTexture(weapon.visualStyle.accentColor);
  const tsuka = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0225, 0.0238, 0.27, 16),
    new THREE.MeshStandardMaterial({ map: wrapTex, roughness: 0.78, metalness: 0.05 })
  );
  tsuka.rotation.x = Math.PI / 2;
  tsuka.scale.set(0.84, 1, 1);
  tsuka.position.z = -0.012;
  tsuka.castShadow = true;
  g.add(tsuka);

  // kashira: silver wind-cloud pommel
  const kashira = new THREE.Group();
  kashira.position.z = -0.155;
  g.add(kashira);
  const puff = (x: number, y: number, z: number, r: number): void => {
    const m = new THREE.Mesh(UNIT_SPHERE, silver);
    m.position.set(x, y, z);
    m.scale.setScalar(r);
    m.castShadow = true;
    kashira.add(m);
  };
  puff(0, 0, 0, 0.03);
  puff(0.018, 0.012, -0.012, 0.02);
  puff(-0.016, -0.01, -0.012, 0.018);
  puff(0.004, 0.02, 0.004, 0.016);
  const curl = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0065, 6, 14, Math.PI * 1.45), silver);
  curl.position.set(0, 0, -0.022);
  curl.rotation.set(0, 0, 0.4);
  kashira.add(curl);

  // fuchi collar + sweeping silver cloud tsuba
  const fuchi = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.03, 14), silver);
  fuchi.rotation.x = Math.PI / 2;
  fuchi.position.z = 0.13;
  g.add(fuchi);

  const tsubaShape = new THREE.Shape();
  const lobes = 6;
  for (let i = 0; i <= 96; i++) {
    const a = (i / 96) * TAU;
    const rad = 0.07 * (1 + 0.14 * Math.cos(lobes * a)) * (1 + 0.1 * Math.cos(2 * a));
    const x = Math.cos(a) * rad * 1.08;
    const y = Math.sin(a) * rad * 0.92;
    if (i === 0) tsubaShape.moveTo(x, y);
    else tsubaShape.lineTo(x, y);
  }
  const hole = new THREE.Path();
  hole.absellipse(0, 0, 0.012, 0.022, 0, TAU, true);
  tsubaShape.holes.push(hole);
  const tsuba = new THREE.Mesh(
    new THREE.ExtrudeGeometry(tsubaShape, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1 }),
    silver
  );
  tsuba.position.z = 0.142;
  tsuba.castShadow = true;
  g.add(tsuba);
  const tsubaInlay = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.004, 20), steelBlue);
  tsubaInlay.rotation.x = Math.PI / 2;
  tsubaInlay.scale.set(1, 1, 0.9);
  tsubaInlay.position.z = 0.1565;
  g.add(tsubaInlay);
  for (const s of [-1, 1]) {
    const swirl = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.0055, 6, 14, Math.PI * 1.4), silver);
    swirl.position.set(s * 0.066, 0.0, 0.158);
    swirl.rotation.set(0, 0, s > 0 ? 0.6 : Math.PI + 0.6);
    g.add(swirl);
  }
  const habaki = new THREE.Mesh(new THREE.BoxGeometry(0.019, 0.052, 0.046), silver);
  habaki.position.z = 0.183;
  g.add(habaki);

  // blade: curved sori, kissaki tip, two-tone (polished edge / blue steel back) with a wavy hamon
  const bladeStart = 0.205;
  const B = len * 0.93;
  const hb = 0.062;
  const sori = 0.062 * (B / 0.9);
  const hAt = (s: number): number => hb * (1 - 0.3 * (s / B));
  const cAt = (s: number): number => -sori * Math.pow(s / B, 2); // tip bows toward the edge: edge on the concave side
  const shape = new THREE.Shape();
  const nEdge = 16;
  for (let i = 0; i <= nEdge; i++) {
    const s = (i / nEdge) * B * 0.93;
    const y = cAt(s) - 0.58 * hAt(s);
    if (i === 0) shape.moveTo(s, y);
    else shape.lineTo(s, y);
  }
  shape.lineTo(B, cAt(B) + 0.3 * hAt(B));
  const nSpine = 14;
  for (let i = nSpine; i >= 0; i--) {
    const s = (i / nSpine) * B * 0.965;
    shape.lineTo(s, cAt(s) + 0.42 * hAt(s));
  }
  shape.closePath();
  const bladeGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.0095, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.0032, bevelSegments: 1 });
  bladeGeo.translate(0, 0, -0.00475);
  bladeGeo.rotateY(-Math.PI / 2);
  bladeGeo.translate(0, 0, bladeStart);
  const pos = bladeGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const s = pos.getZ(i) - bladeStart;
    const y = pos.getY(i);
    const t = (y - cAt(s)) / hAt(Math.max(0, s));
    const edge = -0.1 + 0.05 * Math.sin(s * 55) + 0.03 * Math.sin(s * 23 + 1);
    const mix = THREE.MathUtils.smoothstep(t, edge - 0.04, edge + 0.04);
    tmp.copy(edgeCol).lerp(backCol, mix);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  bladeGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  bladeGeo.computeVertexNormals();
  const blade = new THREE.Mesh(
    bladeGeo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.3,
      metalness: 0.55,
      envMapIntensity: 1.25,
      emissive: glowHex ?? 0x000000,
      emissiveIntensity: glowHex ? 0.4 : 0,
    })
  );
  blade.castShadow = true;
  g.add(blade);

  muzzle.position.set(0, cAt(B) + 0.02, bladeStart + B);
  g.add(muzzle);
  return g;
}
