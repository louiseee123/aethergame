// The Shark Admiral (reference: teal shark head with a tall dorsal fin and a mouth full of teeth, cream belly, thick green-teal
// arms in tan wraps, spiked leather pauldron, leather baldric, belt with grey buckle, ragged loincloth, clawed feet, a big
// serrated cleaver). A creature Sovereign: a skin on the shared skeleton, so RoninAnimator drives it like any other humanoid.
import * as THREE from 'three';
import type { CharacterRig } from '../CharacterRig';
import { RN } from '../ronin/RoninModel';
import type { Persona } from '../ronin/Humanoid';
import { ChunkySkin, G, coneAt, frustum, grp, lathe, mergeGeos, mesh, plate, ragged, strips, tint } from './ChunkySkin';

interface SharkPal {
  hide: number;
  belly: number;
  teeth: number;
  claw: number;
  leather: number;
  leatherDark: number;
  wrap: number;
  metal: number;
  cloth: number;
  blade: number;
  /** hue shift of the body from the head's colour (the reef shark greens toward the arms, the frost shark does not) */
  shift: number;
}

export const SHARK_PALS: Record<string, SharkPal> = {
  // the reference: reef-teal, cream belly, tan wraps, rusty leather, olive cloth
  reef: { hide: 0x1d6f7b, belly: 0xeadfb2, teeth: 0xf6f1df, claw: 0xe9e1c6, leather: 0x7b4327, leatherDark: 0x4e2a19, wrap: 0xb58a50, metal: 0x9aa2aa, cloth: 0x7d8a2e, blade: 0xd8d3bd, shift: 0.035 },
  // the Frostspire admiral: glacier steel-blue, snow belly, navy leather, pale wraps, icy metal
  frost: { hide: 0x5f93bd, belly: 0xeef6fb, teeth: 0xffffff, claw: 0xe3f0f8, leather: 0x31496b, leatherDark: 0x1d2d49, wrap: 0xc6d5e0, metal: 0xb7cfe3, cloth: 0x2c6e8f, blade: 0xdff0fa, shift: -0.012 },
};

interface Pal {
  head: THREE.MeshStandardMaterial;
  body: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  fin: THREE.MeshStandardMaterial;
  belly: THREE.MeshStandardMaterial;
  teeth: THREE.MeshStandardMaterial;
  gum: THREE.MeshStandardMaterial;
  eye: THREE.MeshStandardMaterial;
  claw: THREE.MeshStandardMaterial;
  leather: THREE.MeshStandardMaterial;
  leatherDark: THREE.MeshStandardMaterial;
  wrap: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  cloth: THREE.MeshStandardMaterial;
  clothDark: THREE.MeshStandardMaterial;
  saya: THREE.MeshStandardMaterial;
}

// torso front surface (chest-local): used to lay the baldric on the body
const TORSO: [number, number][] = [
  [0.001, -0.17],
  [0.19, -0.16],
  [0.205, -0.04],
  [0.225, 0.1],
  [0.27, 0.28],
  [0.3, 0.43],
  [0.285, 0.55],
  [0.19, 0.64],
  [0.001, 0.69],
];
const T_SX = 1.2;
const T_SZ = 0.82;
function torsoR(y: number): number {
  for (let i = 0; i < TORSO.length - 1; i++) {
    const [r0, y0] = TORSO[i];
    const [r1, y1] = TORSO[i + 1];
    if (y >= y0 && y <= y1) return r0 + ((y - y0) / (y1 - y0)) * (r1 - r0);
  }
  return 0.2;
}
function torsoFront(x: number, y: number): number {
  const r = torsoR(y);
  const e = Math.max(0, 1 - Math.pow(x / (r * T_SX), 2));
  const body = r * T_SZ * 0.95 * Math.sqrt(e);
  const plate = 0.17 + 0.1 * Math.sqrt(Math.max(0, 1 - Math.pow(x / 0.2, 2) - Math.pow((y - 0.27) / 0.36, 2)));
  return Math.max(body, plate);
}

export class SharkBoss extends ChunkySkin {
  readonly breathBase = { x: T_SX, y: 1, z: T_SZ };
  readonly persona: Persona = 'tyrant';
  private readonly jaw = new THREE.Group();
  private readonly p: Pal;
  private readonly P: SharkPal;

  constructor(rig: CharacterRig, pal = 'reef') {
    super(rig, { headY: 0.82, headScale: 1.25 });
    const P = (this.P = SHARK_PALS[pal] ?? SHARK_PALS.reef);
    const hide = P.hide;
    const M = this.M;
    const mk = (c: number, rough = 0.7, metal = 0.04): THREE.MeshStandardMaterial => M.make(c, { rough, metal });
    this.p = {
      head: mk(hide, 0.62),
      body: mk(tint(hide, 0.02, -0.03, P.shift), 0.66),
      dark: mk(tint(hide, -0.09, 0, 0), 0.72),
      fin: mk(tint(hide, -0.05, -0.02, 0), 0.6),
      belly: mk(P.belly, 0.78),
      teeth: mk(P.teeth, 0.45),
      gum: mk(0xa9322b, 0.7),
      eye: mk(0x0a1920, 0.25),
      claw: mk(P.claw, 0.55),
      leather: mk(P.leather, 0.74),
      leatherDark: mk(P.leatherDark, 0.78),
      wrap: mk(P.wrap, 0.88),
      metal: mk(P.metal, 0.34, 0.55),
      cloth: M.make(P.cloth, { rough: 0.9, side: THREE.DoubleSide }),
      clothDark: M.make(new THREE.Color(P.cloth).multiplyScalar(0.62).getHex(), { rough: 0.92, side: THREE.DoubleSide }),
      saya: mk(0x1b2c36, 0.3, 0.2),
    };

    this.hookArms();
    this.hookLegs();
    this.buildTorso(rig.chestGroup);
    this.buildHead(rig.headGroup);
    this.buildArms();
    this.buildPelvis();
    this.buildLegs();

    // hats from the wardrobe sit on the head (the fin ducks out of their way)
    rig.headGroup.add(rig.headgearSocket);
    rig.headgearSocket.scale.setScalar(1.18);
    rig.headgearSocket.position.set(0, 0.1, -0.03);
    // body armour is modelled on a human chest: widen it to the shark's
    rig.armorSocket.scale.set(1.3, 1.04, 1.2);
  }

  // ------------------------------------------------------------------------------------------------------------------
  // torso: V-shaped octagonal trunk, cream belly plate, spine spikes, leather baldric with grey buckle, sword hilt on the back
  // ------------------------------------------------------------------------------------------------------------------
  private buildTorso(chest: THREE.Group): void {
    const p = this.p;
    this.torsoMesh = mesh(chest, lathe(TORSO, 8), p.body, [0, 0, 0], [T_SX, 1, T_SZ], [0, 0, 0], true);
    mesh(chest, G.sphere(8), p.belly, [0, 0.27, 0.17], [0.2, 0.36, 0.1], [0, 0, 0], true);
    // ab ridges on the belly
    mesh(chest, strips([[0, 0.14, 0.268, 0.3, 0.012, 0.02], [0, 0.26, 0.272, 0.32, 0.012, 0.02], [0, 0.38, 0.268, 0.3, 0.012, 0.02]]), p.dark, [0, 0, 0]);
    // neck block under the head
    mesh(chest, G.mast(0.17, 0.15, 0.2, 8), p.body, [0, 0.55, -0.01]);
    // dorsal spikes down the spine
    const spines: THREE.BufferGeometry[] = [];
    [0.52, 0.38, 0.24].forEach((y, i) => spines.push(coneAt([0, y, -0.2 + i * 0.012], [0, 0.55, -1], 0.04, 0.13 - i * 0.02, 3)));
    mesh(chest, mergeGeos(spines), p.dark, [0, 0, 0]);
    // shoulder yoke so the arms never float
    for (const sx of [-1, 1]) mesh(chest, G.sphere(7), p.body, [sx * 0.27, 0.52, -0.01], [0.17, 0.12, 0.15], [0, 0, -sx * 0.4]);

    // baldric: right shoulder -> left hip, laid on the body
    const A: [number, number] = [-0.25, 0.6];
    const B: [number, number] = [0.2, 0.0];
    const N = 8;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const x = A[0] + (B[0] - A[0]) * t;
      const y = A[1] + (B[1] - A[1]) * t;
      pts.push(new THREE.Vector3(x, y, torsoFront(x, y) + 0.02));
    }
    const X = new THREE.Vector3(1, 0, 0);
    for (let i = 0; i < N; i++) {
      const mid = pts[i].clone().add(pts[i + 1]).multiplyScalar(0.5);
      const d = pts[i + 1].clone().sub(pts[i]);
      const len = d.length();
      const seg = new THREE.Mesh(G.box(), p.leatherDark);
      seg.scale.set(len * 1.12, 0.078, 0.028);
      seg.position.copy(mid);
      seg.quaternion.setFromUnitVectors(X, d.normalize());
      seg.castShadow = false;
      chest.add(seg);
      this.dressing.push(seg);
    }
    const bk = pts[5];
    const buckle = mesh(chest, G.box(), p.metal, [bk.x, bk.y, bk.z + 0.012], [0.085, 0.085, 0.03], [0, 0, -0.55], true);
    const hole = mesh(chest, G.box(), p.leatherDark, [bk.x, bk.y, bk.z + 0.03], [0.045, 0.045, 0.012], [0, 0, -0.55]);
    this.dressing.push(buckle, hole);
    // a blade hilt rising behind the right shoulder (as in the reference)
    const hilt = grp(chest, [-0.2, 0.64, -0.2], [0.25, 0, 0.42]);
    mesh(hilt, G.mast(0.032, 0.03, 0.22, 6), p.leatherDark, [0, 0, 0]);
    mesh(hilt, G.box(), p.metal, [0, 0.23, 0], [0.22, 0.035, 0.04]);
    mesh(hilt, G.sphere(6), p.metal, [0, -0.01, 0], 0.045);
  }

  // ------------------------------------------------------------------------------------------------------------------
  // head: wedge snout, jaw full of teeth, tall dorsal fin, angry brow, gill slits
  // ------------------------------------------------------------------------------------------------------------------
  private buildHead(head: THREE.Group): void {
    const p = this.p;
    const gum = this.M.make(0x8e2620, { rough: 0.8 });
    const socket = this.M.make(tint(0x1d6f7b, -0.09, 0, 0), { rough: 0.8 });
    // cranium (rounded, wide)
    mesh(head, G.sphere(8), p.head, [0, 0.04, -0.03], [0.215, 0.2, 0.225], [0, 0, 0], true);
    // upper face: a wide wedge running down to a pointed nose (teal)
    mesh(head, frustum(0.27, 0.075, 0.34), p.head, [0, 0.0, 0.05], [1, 0.62, 1], [0.05, 0, 0], true);
    for (const sx of [-1, 1]) mesh(head, G.box(), p.eye, [sx * 0.024, 0.04, 0.37], [0.016, 0.006, 0.03], [0, sx * 0.4, 0]); // nostril slits
    // mouth interior (recessed), throat, then the hinged lower jaw (both cream)
    mesh(head, frustum(0.235, 0.07, 0.3), gum, [0, -0.1, 0.01], [1, 0.3, 1]);
    mesh(head, G.box(), p.belly, [0, -0.2, 0.05], [0.32, 0.2, 0.2]);
    this.jaw.position.set(0, -0.105, 0.0);
    this.jaw.rotation.x = 0.22;
    head.add(this.jaw);
    mesh(this.jaw, frustum(0.25, 0.08, 0.33), p.belly, [0, -0.03, 0.0], [1, 0.36, 1], [0, 0, 0], true);
    // teeth: two rows of big fangs
    const up: THREE.BufferGeometry[] = [];
    const lo: THREE.BufferGeometry[] = [];
    const rows = 5;
    for (let i = 0; i < rows; i++) {
      const z = 0.1 + i * 0.062;
      const f = (z - 0.05) / 0.34;
      const hw = 0.19 + (0.062 - 0.19) * f - 0.01;
      const yb = -(0.114 + (0.037 - 0.114) * f);
      for (const sx of [-1, 1]) {
        up.push(coneAt([sx * hw, yb + 0.01, z], [0, -1, 0.1], 0.022, 0.075, 4));
        lo.push(coneAt([sx * (hw - 0.012), 0.015, z - 0.02], [0, 1, 0.1], 0.02, 0.066, 4));
      }
    }
    up.push(coneAt([0, -0.037, 0.385], [0, -1, 0.15], 0.024, 0.075, 4));
    lo.push(coneAt([0, 0.01, 0.325], [0, 1, 0.15], 0.022, 0.07, 4));
    mesh(head, mergeGeos(up), p.teeth, [0, 0, 0]);
    mesh(this.jaw, mergeGeos(lo), p.teeth, [0, -0.03, 0]);
    // eyes: dark slanted sockets, a black eye and a glint, a heavy angry brow over each
    for (const sx of [-1, 1]) {
      mesh(head, G.box(), socket, [sx * 0.15, 0.072, 0.11], [0.1, 0.07, 0.04], [0, sx * 0.3, sx * 0.4]);
      mesh(head, G.sphere(7), p.eye, [sx * 0.152, 0.075, 0.13], [0.043, 0.047, 0.034]);
      mesh(head, G.sphere(5), p.teeth, [sx * 0.152 - sx * 0.011, 0.091, 0.158], 0.012);
      mesh(head, G.box(), p.fin, [sx * 0.125, 0.15, 0.115], [0.115, 0.032, 0.1], [0.1, 0, sx * 0.5]);
      const gl = strips([
        [sx * 0.222, 0.04, -0.08, 0.014, 0.11, 0.02, sx * 0.4],
        [sx * 0.216, 0.04, -0.03, 0.014, 0.11, 0.02, sx * 0.4],
        [sx * 0.208, 0.04, 0.02, 0.014, 0.11, 0.02, sx * 0.4],
      ]);
      const gm = new THREE.Mesh(gl, p.dark);
      gm.rotation.y = sx * 0.1;
      head.add(gm);
    }
    // the dorsal fin: a tall blade leaning back, with a smaller one behind it
    mesh(head, G.cone(3), p.fin, [0, 0.19, -0.1], [0.05, 0.5, 0.24], [-0.3, 0, 0], true);
    mesh(head, G.cone(3), p.fin, [0, 0.16, -0.24], [0.04, 0.24, 0.14], [-0.75, 0, 0]);
  }

  // ------------------------------------------------------------------------------------------------------------------
  // arms: heavy deltoids, thick limbs in tan wraps, blocky fists; the left shoulder carries the spiked pauldron
  // ------------------------------------------------------------------------------------------------------------------
  private buildArms(): void {
    const p = this.p;
    const { leftArm, leftForearm, rightArm, rightForearm } = this.rig;
    const one = (arm: THREE.Group, fore: THREE.Group, foreLen: number, side: 1 | -1): void => {
      mesh(arm, G.sphere(8), p.body, [0, 0.01, 0], [0.155, 0.14, 0.145], [0, 0, 0], true);
      mesh(arm, G.taper(0.122, 0.098, RN.armL1, 7), p.body, [0, 0, 0], 1, [0, 0, 0], true);
      mesh(fore, G.sphere(7), p.body, [0, 0, 0], 0.102);
      mesh(fore, G.taper(0.1, 0.084, foreLen, 7), p.body, [0, 0, 0], 1, [0, 0, 0], true);
      // tan bandage bracer: stacked wraps tilted a little against each other, dark straps between
      for (let k = 0; k < 3; k++) {
        const y = -0.075 - k * 0.075;
        mesh(fore, G.taper(0.128 - k * 0.003, 0.124 - k * 0.003, 0.074, 7), p.wrap, [0, y, 0], 1, [side * 0.05 * (k % 2 ? 1 : -1), k * 0.4, 0.05 * (k % 2 ? -1 : 1)], true);
        mesh(fore, G.taper(0.131 - k * 0.003, 0.131 - k * 0.003, 0.014, 7), p.leatherDark, [0, y - 0.037, 0]);
      }
    };
    one(leftArm, leftForearm, RN.armL2L, 1);
    one(rightArm, rightForearm, RN.armL2R, -1);

    // fists
    const fistL = grp(this.leftHand);
    fistL.scale.x = -1;
    this.buildFist(fistL);
    this.buildFist(this.fist);

    // spiked pauldron on the left shoulder (leather cap, layered plates, grey metal rim + spikes)
    const P = grp(leftArm, [0.02, 0.02, 0]);
    mesh(P, G.sphere(8), p.leather, [0.03, 0.05, 0], [0.2, 0.15, 0.19], [0, 0, -0.1], true);
    mesh(P, G.box(), p.leatherDark, [0.115, -0.03, 0], [0.11, 0.05, 0.25], [0, 0, -0.55]);
    mesh(P, G.box(), p.leatherDark, [0.14, -0.1, 0], [0.1, 0.045, 0.22], [0, 0, -0.7]);
    mesh(P, G.box(), p.metal, [0.065, 0.128, 0], [0.24, 0.036, 0.25], [0, 0, -0.25], true);
    mesh(P, G.box(), p.metal, [0.17, 0.065, 0], [0.04, 0.12, 0.26], [0, 0, -0.35], true);
    const sp: THREE.BufferGeometry[] = [];
    [-0.085, 0.0, 0.085].forEach((z) => sp.push(coneAt([0.05, 0.14, z], [0.25, 1, 0], 0.03, 0.1, 4)));
    sp.push(coneAt([0.2, 0.08, 0], [1, 0.35, 0], 0.032, 0.11, 4));
    sp.push(coneAt([0.18, 0.1, 0.1], [0.8, 0.5, 0.4], 0.026, 0.08, 4));
    sp.push(coneAt([0.18, 0.1, -0.1], [0.8, 0.5, -0.4], 0.026, 0.08, 4));
    mesh(P, mergeGeos(sp), p.claw, [0, 0, 0]);
    this.dressing.push(P);
  }

  /** blocky fist wrapped around an axis along local Z (thumb on +Y, knuckles toward -X) */
  private buildFist(fist: THREE.Group): void {
    const p = this.p;
    mesh(fist, G.mast(0.066, 0.064, 0.112, 7), p.dark, [0, 0, -0.056], 1, [Math.PI / 2, 0, 0], true);
    for (let k = 0; k < 4; k++) mesh(fist, G.sphere(5), p.dark, [-0.058, 0.0, -0.04 + k * 0.027], [0.026, 0.028, 0.02]);
    mesh(fist, G.sphere(6), p.dark, [0, 0.064, 0.02], [0.027, 0.027, 0.055]);
    // short claws on the knuckles
    const cl: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 4; k++) cl.push(coneAt([-0.07, 0.0, -0.04 + k * 0.027], [-1, 0.2, 0], 0.011, 0.04, 4));
    mesh(fist, mergeGeos(cl), p.claw, [0, 0, 0]);
  }

  // ------------------------------------------------------------------------------------------------------------------
  // pelvis: hips, belt with big grey buckle + pouches, leather tassels, ragged olive loincloth front and back
  // ------------------------------------------------------------------------------------------------------------------
  private buildPelvis(): void {
    const p = this.p;
    const pel = this.pelvis;
    mesh(pel, lathe([[0.001, -0.12], [0.2, -0.1], [0.235, 0.04], [0.225, 0.17], [0.001, 0.18]], 8), p.body, [0, 0, 0], [1.1, 1, 0.86], [0, 0, 0], true);
    mesh(pel, lathe([[0.245, 0.09], [0.262, 0.1], [0.262, 0.19], [0.245, 0.2]], 8), p.leather, [0, 0, 0], [1.1, 1, 0.9], [0, 0, 0], true);
    mesh(pel, lathe([[0.24, 0.2], [0.256, 0.22], [0.246, 0.285]], 8), p.cloth, [0, 0, 0], [1.08, 1, 0.88]);
    // buckle + side plate + pouches
    mesh(pel, G.box(), p.metal, [0, 0.145, 0.248], [0.13, 0.1, 0.04], [0, 0, 0], true);
    mesh(pel, G.box(), p.leatherDark, [0, 0.145, 0.27], [0.06, 0.05, 0.014]);
    mesh(pel, G.box(), p.metal, [0.215, 0.145, 0.15], [0.045, 0.1, 0.11], [0, 0.55, 0]);
    mesh(pel, G.box(), p.leatherDark, [-0.2, 0.13, 0.17], [0.07, 0.09, 0.07], [0, -0.5, 0]);
    mesh(pel, G.box(), p.leatherDark, [0.12, 0.13, -0.22], [0.08, 0.09, 0.06], [0, 0.3, 0]);
    // leather tassels along the belt front
    const tas: [number, number, number, number, number, number, number?, number?][] = [];
    for (let i = 0; i < 8; i++) {
      const a = -0.95 + i * 0.27;
      tas.push([Math.sin(a) * 0.27 * 1.1, 0.01, Math.cos(a) * 0.255 * 0.9, 0.05, 0.2 - (i % 2) * 0.04, 0.012, Math.sin(a) * -0.2, a]);
    }
    mesh(pel, strips(tas), p.leatherDark, [0, 0, 0]);
    // front loincloth (sways with the stride) and back flap
    const flapF = grp(pel, [0, 0.1, 0.262]);
    mesh(flapF, ragged([[-0.115, 0.085, 0.52], [-0.04, 0.085, 0.62], [0.035, 0.085, 0.56], [0.11, 0.085, 0.48], [0.17, 0.06, 0.36]], 0, 0), p.cloth, [0, 0, 0]);
    this.sash.add(flapF, [0.04, 0, 0], 55, 3.4, 0.8, 0.9);
    const flapB = grp(pel, [0, 0.1, -0.235]);
    mesh(flapB, ragged([[-0.11, 0.1, 0.46], [0.0, 0.1, 0.54], [0.11, 0.1, 0.44]], 0, 0), p.clothDark, [0, 0, 0]);
    this.ropeTail.add(flapB, [-0.03, 0, 0], 60, 3.5, 0.8, 0.9);
  }

  // ------------------------------------------------------------------------------------------------------------------
  // legs: thick thighs, tan ankle wraps, big clawed feet
  // ------------------------------------------------------------------------------------------------------------------
  private buildLegs(): void {
    const p = this.p;
    const { leftLeg, leftShin, rightLeg, rightShin } = this.rig;
    const one = (leg: THREE.Group, shin: THREE.Group, foot: THREE.Group, side: 1 | -1): void => {
      mesh(leg, G.sphere(8), p.body, [0, 0, 0], [0.175, 0.15, 0.175]);
      mesh(leg, G.taper(0.165, 0.128, RN.L1, 7), p.body, [0, 0, 0], 1, [0, 0, 0], true);
      mesh(shin, G.sphere(7), p.body, [0, 0, 0], 0.135);
      mesh(shin, G.taper(0.125, 0.088, RN.L2, 7), p.body, [0, 0, 0], 1, [0, 0, 0], true);
      for (let k = 0; k < 3; k++) {
        mesh(shin, G.taper(0.112 - k * 0.004, 0.108 - k * 0.004, 0.062, 7), p.wrap, [0, -0.255 - k * 0.062, 0], 1, [0.05 * side * (k % 2 ? 1 : -1), k * 0.5, 0.04], true);
        mesh(shin, G.taper(0.114 - k * 0.004, 0.114 - k * 0.004, 0.012, 7), p.leatherDark, [0, -0.255 - k * 0.062 - 0.031, 0]);
      }
      // clawed foot: heel block, wedge forefoot, three toe pads + claws
      mesh(foot, G.box(), p.dark, [0, -0.035, -0.03], [0.16, 0.07, 0.14], [0, 0, 0], true);
      mesh(foot, frustum(0.135, 0.095, 0.21), p.dark, [0, -0.02, 0.03], [1, 0.55, 1], [0, 0, 0], true);
      const toes: THREE.BufferGeometry[] = [];
      const claws: THREE.BufferGeometry[] = [];
      for (const x of [-0.052, 0, 0.052]) {
        toes.push(new THREE.SphereGeometry(0.033, 22, 15).scale(1, 0.8, 1.2).translate(x, -0.045, 0.235));
        claws.push(coneAt([x, -0.052, 0.255], [0, -0.18, 1], 0.021, 0.09, 4));
      }
      mesh(foot, mergeGeos(toes), p.dark, [0, 0, 0]);
      mesh(foot, mergeGeos(claws), p.claw, [0, 0, 0]);
      mesh(foot, G.sphere(5), p.claw, [0, -0.04, -0.1], [0.02, 0.02, 0.03]);
    };
    one(leftLeg, leftShin, this.leftFoot, 1);
    one(rightLeg, rightShin, this.rightFoot, -1);
  }

  // ------------------------------------------------------------------------------------------------------------------
  // the serrated shark-tooth cleaver (+Z along the blade, the hand holds the origin)
  // ------------------------------------------------------------------------------------------------------------------
  override ownWeapon(_weapon: unknown, muzzle: THREE.Object3D): THREE.Group {
    const p = this.p;
    const g = new THREE.Group();
    mesh(g, G.mast(0.034, 0.032, 0.4, 6), p.leatherDark, [0, 0, -0.2], 1, [Math.PI / 2, 0, 0], true);
    for (let k = 0; k < 4; k++) mesh(g, G.taper(0.039, 0.039, 0.016, 6), p.wrap, [0, 0, -0.05 - k * 0.07], 1, [Math.PI / 2, 0, 0]);
    mesh(g, G.sphere(6), p.metal, [0, 0, -0.41], 0.06); // pommel
    // a hooked guard in the shape of a fin
    mesh(g, G.cone(3), p.metal, [0, 0.04, 0.1], [0.05, 0.2, 0.09], [0.3, 0, 0]);
    // the blade: a broad curved cleaver, tooth-notched on the back, hooked at the point
    const top: [number, number][] = [];
    for (let i = 0; i <= 8; i++) top.push([0.26 + i * 0.12, 0.13 + i * 0.008 + (i % 2 ? 0.06 : 0)]);
    const outline: [number, number][] = [[0.14, -0.03], [0.14, 0.08], ...top, [1.3, 0.14], [1.42, 0.0], [1.46, -0.1], [1.12, -0.09], [0.86, -0.07], [0.68, -0.1], [0.62, -0.19], [0.54, -0.09], [0.34, -0.05]];
    const blade = plate(outline, 0.055, 0.01);
    blade.rotateY(-Math.PI / 2);
    mesh(g, blade, new THREE.MeshStandardMaterial({ color: P_BLADE(this.P), roughness: 0.4, metalness: 0.5, flatShading: true }), [0, 0, 0], 1, [0, 0, 0], true);
    mesh(g, G.box(), p.leatherDark, [0, 0.02, 0.8], [0.06, 0.025, 1.0]); // dark spine groove
    muzzle.position.set(0, 0.06, 1.4);
    g.add(muzzle);
    return g;
  }

  override setFlash(on: boolean): void {
    this.M.flash(on ? 0.55 : 0);
  }
}

const P_BLADE = (p: SharkPal): number => p.blade;
