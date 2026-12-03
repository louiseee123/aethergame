// The Bone Warlord (reference: a horned skull with a black mane, huge spiked bone pauldrons, a ribcage of cream slabs with
// black gaps, a skull belt buckle, tattered leather loincloth, spiked leather bracers and a giant jagged bone cleaver).
import * as THREE from 'three';
import type { CharacterRig } from '../CharacterRig';
import type { Persona } from '../ronin/Humanoid';
import { RN } from '../ronin/RoninModel';
import { hornGeometry } from '../monster/MonsterKit';
import { ChunkySkin, G, coneAt, frustum, grp, mergeGeos, mesh, plate, ragged, strips } from './ChunkySkin';

interface SkelPal {
  bone: number;
  boneDark: number;
  leather: number;
  leatherDark: number;
  hair: number;
  glow: number;
  horn: number;
}

export const SKELETON_PALS: Record<string, SkelPal> = {
  bone: { bone: 0xe9dcbc, boneDark: 0xc4b48c, leather: 0x5b3a26, leatherDark: 0x3a2416, hair: 0x1b1a1f, glow: 0xffa040, horn: 0xeadfbf },
  crimson: { bone: 0xe8d8c2, boneDark: 0xbfa98a, leather: 0x7a2230, leatherDark: 0x461220, hair: 0x15090c, glow: 0xff3a3a, horn: 0xe8d9c0 },
  void: { bone: 0xdcd3ee, boneDark: 0xa99cc8, leather: 0x3b2559, leatherDark: 0x22143a, hair: 0x120a1f, glow: 0xc45cff, horn: 0xd3c8ea },
};

const _hb = new THREE.Matrix4();
/** a bull horn in a mirrored pair: starts outward along +X (per side), curls up (+Y) */
export function hornPair(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, pos: [number, number, number], tilt = 0): void {
  for (const side of [1, -1]) {
    const g = grp(parent);
    g.scale.x = side;
    const m = new THREE.Mesh(geo, mat);
    _hb.makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0));
    m.quaternion.setFromRotationMatrix(_hb);
    m.rotateOnWorldAxis(new THREE.Vector3(0, 0, 1), tilt);
    m.position.set(pos[0], pos[1], pos[2]);
    m.castShadow = true;
    g.add(m);
  }
}

export class SkeletonBoss extends ChunkySkin {
  // the animator re-applies this scale to the torso mesh every frame, so it IS the mesh's size (the black rib core)
  readonly breathBase = { x: 0.4, y: 0.62, z: 0.22 };
  readonly persona: Persona = 'tyrant';
  private readonly jaw = new THREE.Group();
  private readonly P: SkelPal;
  private readonly m: Record<'bone' | 'boneDark' | 'leather' | 'leatherDark' | 'hair' | 'black' | 'horn', THREE.MeshStandardMaterial>;
  private readonly glow: THREE.MeshBasicMaterial;

  constructor(rig: CharacterRig, pal = 'bone') {
    super(rig, { headY: 0.88, headScale: 1.5 });
    const P = (this.P = SKELETON_PALS[pal] ?? SKELETON_PALS.bone);
    const M = this.M;
    this.m = {
      bone: M.make(P.bone, { rough: 0.8 }),
      boneDark: M.make(P.boneDark, { rough: 0.85 }),
      leather: M.make(P.leather, { rough: 0.78 }),
      leatherDark: M.make(P.leatherDark, { rough: 0.82 }),
      hair: M.make(P.hair, { rough: 0.6 }),
      black: M.make(0x0d0c10, { rough: 0.9 }),
      horn: M.make(P.horn, { rough: 0.7 }),
    };
    this.glow = M.glow(P.glow, 1.7);
    this.hookArms();
    this.hookLegs();
    this.buildHead(rig.headGroup);
    this.buildTorso(rig.chestGroup);
    this.buildArms();
    this.buildPelvis();
    this.buildLegs();
    rig.headGroup.add(rig.headgearSocket);
    rig.headgearSocket.scale.setScalar(0.001); // a skull wears no hat
  }

  private buildHead(head: THREE.Group): void {
    const m = this.m;
    // skull
    mesh(head, G.sphere(7), m.bone, [0, 0.05, -0.03], [0.17, 0.165, 0.19], [0, 0, 0], true);
    mesh(head, frustum(0.17, 0.12, 0.17), m.bone, [0, -0.04, 0.07], [1, 0.8, 1], [0.05, 0, 0], true); // face
    for (let k = -1; k <= 1; k++) mesh(head, G.cone(4), m.boneDark, [k * 0.07, 0.19, -0.02], [0.03, 0.07, 0.03], [0, 0, -k * 0.3]); // crown nubs
    // eye sockets (slanted, angry) with a burning pinpoint, nose hole
    for (const sx of [-1, 1]) {
      mesh(head, G.box(), m.black, [sx * 0.072, 0.03, 0.158], [0.1, 0.075, 0.06], [0.0, 0, sx * 0.45]);
      mesh(head, G.sphere(5), this.glow, [sx * 0.066, 0.026, 0.19], 0.02);
      mesh(head, G.box(), m.boneDark, [sx * 0.075, 0.085, 0.15], [0.1, 0.022, 0.06], [0.1, 0, sx * 0.5]); // brow ridge
    }
    mesh(head, G.cone(3), m.black, [0, -0.04, 0.245], [0.032, 0.058, 0.02], [Math.PI, 0, 0]);
    // teeth + jaw
    const teeth: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) teeth.push(new THREE.BoxGeometry(0.024, 0.05, 0.022).translate(-0.065 + i * 0.026, -0.1, 0.245));
    mesh(head, mergeGeos(teeth), m.bone, [0, 0, 0]);
    this.jaw.position.set(0, -0.1, 0.02);
    this.jaw.rotation.x = 0.1;
    head.add(this.jaw);
    mesh(this.jaw, frustum(0.15, 0.1, 0.17), m.bone, [0, -0.04, 0.0], [1, 0.45, 1], [0, 0, 0], true);
    const lt: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) lt.push(new THREE.BoxGeometry(0.024, 0.046, 0.022).translate(-0.052 + i * 0.026, 0.012, 0.178));
    mesh(this.jaw, mergeGeos(lt), m.bone, [0, 0, 0]);
    // the horns: big bull horns with a leather band at the base
    hornPair(head, hornGeometry(0.62, 0.062, 1.55, 6, 7), m.horn, [0.12, 0.1, -0.02], 0.2);
    for (const sx of [-1, 1]) mesh(head, G.taper(0.075, 0.07, 0.07, 6), m.leather, [sx * 0.14, 0.11, -0.02], 1, [0, 0, -sx * 1.45]);
    // the black mane streaming down the back of the skull
    const mane: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 7; i++) {
      const a = (i - 3) * 0.3;
      mane.push(coneAt([Math.sin(a) * 0.12, 0.16, -0.12], [Math.sin(a) * 0.6, -0.55, -1], 0.07, 0.62 - Math.abs(i - 3) * 0.06, 4));
    }
    mesh(head, mergeGeos(mane), m.hair, [0, 0, 0]);
  }

  private buildTorso(chest: THREE.Group): void {
    const m = this.m;
    // black core so the gaps between the ribs read as dark
    this.torsoMesh = mesh(chest, G.box(), m.black, [0, 0.3, -0.01], [0.4, 0.62, 0.22], [0, 0, 0], true);
    const ribY = [0.55, 0.46, 0.37, 0.28, 0.19, 0.11];
    const ribW = [0.29, 0.29, 0.27, 0.24, 0.21, 0.18];
    ribY.forEach((y, i) => mesh(chest, G.sphere(8), m.bone, [0, y, 0.035], [ribW[i], 0.037, 0.165], [0.12, 0, 0], true));
    mesh(chest, G.box(), m.boneDark, [0, 0.35, 0.2], [0.05, 0.42, 0.035]); // sternum
    mesh(chest, G.box(), m.bone, [0, 0.64, 0.02], [0.52, 0.05, 0.1], [0, 0, 0], true); // collar bones
    // spine
    const sp: [number, number, number, number, number, number][] = [];
    for (let i = 0; i < 7; i++) sp.push([0, 0.08 + i * 0.1, -0.13, 0.06, 0.06, 0.07]);
    mesh(chest, strips(sp), m.boneDark, [0, 0, 0]);
    mesh(chest, G.mast(0.06, 0.05, 0.14, 6), m.bone, [0, 0.62, -0.03]); // neck bones
  }

  private skull(parent: THREE.Object3D, pos: [number, number, number], s: number): void {
    const m = this.m;
    const g = grp(parent, pos);
    mesh(g, G.sphere(7), m.bone, [0, 0.01 * s, 0], [0.09 * s, 0.085 * s, 0.09 * s], [0, 0, 0], true);
    mesh(g, G.box(), m.bone, [0, -0.07 * s, 0.01 * s], [0.07 * s, 0.05 * s, 0.07 * s]);
    for (const sx of [-1, 1]) mesh(g, G.sphere(5), m.black, [sx * 0.035 * s, 0.015 * s, 0.075 * s], [0.026 * s, 0.03 * s, 0.015 * s]);
    mesh(g, G.cone(3), m.black, [0, -0.025 * s, 0.085 * s], [0.014 * s, 0.026 * s, 0.01 * s], [Math.PI, 0, 0]);
  }

  private buildArms(): void {
    const m = this.m;
    const { leftArm, leftForearm, rightArm, rightForearm } = this.rig;
    const one = (arm: THREE.Group, fore: THREE.Group, foreLen: number): void => {
      // huge spiked bone pauldron
      mesh(arm, G.ico(0), m.bone, [0.04 * (arm === leftArm ? 1 : -1), 0.07, 0], [0.24, 0.18, 0.21], [0, 0, 0], true);
      const sp: THREE.BufferGeometry[] = [];
      const sx = arm === leftArm ? 1 : -1;
      for (const [dx, dy, dz, l] of [[0.5, 1, 0, 0.3], [1, 0.45, 0, 0.26], [0.3, 0.9, 0.7, 0.22], [0.3, 0.9, -0.7, 0.22], [0.9, 0.3, 0.6, 0.18], [0.9, 0.3, -0.6, 0.18]] as [number, number, number, number][])
        sp.push(coneAt([sx * 0.07 + sx * dx * 0.1, 0.09 + dy * 0.1, dz * 0.1], [sx * dx, dy, dz], 0.055, l, 4));
      mesh(arm, mergeGeos(sp), m.bone, [0, 0, 0], 1, [0, 0, 0], true);
      mesh(arm, G.taper(0.075, 0.062, RN.armL1, 6), m.bone, [0, 0, 0], 1, [0, 0, 0], true);
      mesh(fore, G.sphere(6), m.bone, [0, 0, 0], 0.085);
      mesh(fore, G.taper(0.055, 0.045, foreLen, 6), m.bone, [0, 0, 0], 1, [0, 0, 0], true);
      // spiked leather bracer
      mesh(fore, G.taper(0.115, 0.098, 0.2, 7), m.leather, [0, -0.07, 0], 1, [0, 0, 0], true);
      mesh(fore, G.taper(0.12, 0.12, 0.022, 7), m.leatherDark, [0, -0.07, 0]);
      mesh(fore, G.taper(0.1, 0.1, 0.022, 7), m.leatherDark, [0, -0.25, 0]);
      const bs: THREE.BufferGeometry[] = [];
      for (let k = 0; k < 5; k++) {
        const a = k * 1.25;
        bs.push(coneAt([Math.sin(a) * 0.11, -0.1 - (k % 2) * 0.07, Math.cos(a) * 0.11], [Math.sin(a), 0.1, Math.cos(a)], 0.025, 0.1, 4));
      }
      mesh(fore, mergeGeos(bs), m.bone, [0, 0, 0]);
    };
    one(leftArm, leftForearm, RN.armL2L);
    one(rightArm, rightForearm, RN.armL2R);
    const fl = grp(this.leftHand);
    fl.scale.x = -1;
    this.buildFist(fl);
    this.buildFist(this.fist);
  }

  private buildFist(fist: THREE.Group): void {
    const m = this.m;
    mesh(fist, G.mast(0.058, 0.054, 0.11, 6), m.bone, [0, 0, -0.055], 1, [Math.PI / 2, 0, 0], true);
    const cl: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 4; k++) cl.push(coneAt([-0.058, 0, -0.04 + k * 0.027], [-1, 0.1, 0], 0.012, 0.055, 4));
    mesh(fist, mergeGeos(cl), m.boneDark, [0, 0, 0]);
    mesh(fist, G.sphere(5), m.bone, [0, 0.058, 0.02], [0.025, 0.025, 0.05]);
  }

  private buildPelvis(): void {
    const m = this.m;
    const pel = this.pelvis;
    mesh(pel, G.box(), m.bone, [0, 0.05, 0], [0.34, 0.16, 0.2], [0, 0, 0], true);
    // leather belt + skull buckle, tattered loincloth strips
    mesh(pel, G.taper(0.24, 0.235, 0.1, 8), m.leather, [0, 0.19, 0], [1.2, 1, 0.85], [0, 0, 0], true);
    this.skull(pel, [0, 0.12, 0.25], 1.15);
    mesh(pel, G.box(), m.leatherDark, [0.22, 0.12, 0.12], [0.08, 0.11, 0.09], [0, 0.6, 0]);
    const flapF = grp(pel, [0, 0.1, 0.25]);
    mesh(flapF, ragged([[-0.13, 0.08, 0.5], [-0.05, 0.08, 0.58], [0.04, 0.08, 0.52], [0.12, 0.08, 0.46], [0.19, 0.06, 0.34], [-0.2, 0.06, 0.34]], 0, 0), m.leather, [0, 0, 0]);
    this.sash.add(flapF, [0.04, 0, 0], 55, 3.4, 0.8, 0.9);
    const flapB = grp(pel, [0, 0.1, -0.22]);
    mesh(flapB, ragged([[-0.12, 0.1, 0.44], [0.0, 0.1, 0.5], [0.12, 0.1, 0.4]], 0, 0), m.leatherDark, [0, 0, 0]);
    this.ropeTail.add(flapB, [-0.03, 0, 0], 60, 3.5, 0.8, 0.9);
  }

  private buildLegs(): void {
    const m = this.m;
    const { leftLeg, leftShin, rightLeg, rightShin } = this.rig;
    const one = (leg: THREE.Group, shin: THREE.Group, foot: THREE.Group): void => {
      mesh(leg, G.sphere(7), m.bone, [0, 0, 0], 0.11);
      mesh(leg, G.taper(0.085, 0.07, RN.L1, 6), m.bone, [0, 0, 0], 1, [0, 0, 0], true);
      mesh(shin, G.sphere(6), m.bone, [0, 0, 0.02], 0.095); // knee cap
      mesh(shin, G.taper(0.07, 0.055, RN.L2, 6), m.bone, [0, 0, 0], 1, [0, 0, 0], true);
      // spiked leather greave
      mesh(shin, G.taper(0.115, 0.095, 0.27, 7), m.leather, [0, -0.1, 0], 1, [0, 0, 0], true);
      mesh(shin, G.taper(0.12, 0.12, 0.022, 7), m.leatherDark, [0, -0.1, 0]);
      mesh(shin, G.taper(0.1, 0.1, 0.022, 7), m.leatherDark, [0, -0.36, 0]);
      const sp: THREE.BufferGeometry[] = [];
      for (let k = 0; k < 3; k++) sp.push(coneAt([0, -0.16 - k * 0.07, 0.11], [0, 0.1, 1], 0.026, 0.1, 4));
      mesh(shin, mergeGeos(sp), m.bone, [0, 0, 0]);
      // boot + bone toe claws
      mesh(foot, G.box(), m.leatherDark, [0, -0.035, 0.0], [0.15, 0.075, 0.2], [0, 0, 0], true);
      const cl: THREE.BufferGeometry[] = [];
      for (const x of [-0.05, 0, 0.05]) cl.push(coneAt([x, -0.05, 0.1], [0, -0.1, 1], 0.026, 0.15, 4));
      mesh(foot, mergeGeos(cl), m.bone, [0, 0, 0]);
    };
    one(leftLeg, leftShin, this.leftFoot);
    one(rightLeg, rightShin, this.rightFoot);
  }

  /** the giant jagged bone cleaver (+Z along the blade, the hand holds the origin) */
  override ownWeapon(_weapon: unknown, muzzle: THREE.Object3D): THREE.Group {
    const m = this.m;
    const g = new THREE.Group();
    mesh(g, G.mast(0.032, 0.03, 0.42, 6), m.leather, [0, 0, -0.2], 1, [Math.PI / 2, 0, 0], true);
    for (let k = 0; k < 4; k++) mesh(g, G.taper(0.036, 0.036, 0.016, 6), m.leatherDark, [0, 0, -0.04 - k * 0.07], 1, [Math.PI / 2, 0, 0]);
    this.skull(g, [0, 0, -0.26], 0.55);
    const blade = plate(
      [
        [0.14, -0.04],
        [0.14, 0.16],
        [0.34, 0.28],
        [0.42, 0.37],
        [0.54, 0.27],
        [0.64, 0.4],
        [0.76, 0.27],
        [0.88, 0.37],
        [1.0, 0.23],
        [1.12, 0.27],
        [1.3, 0.05],
        [1.38, -0.1],
        [1.0, -0.14],
        [0.6, -0.11],
        [0.3, -0.06],
      ],
      0.05,
      0.01
    );
    blade.rotateY(-Math.PI / 2);
    mesh(g, blade, m.bone, [0, 0, 0], 1, [0, 0, 0], true);
    mesh(g, G.box(), m.boneDark, [0, 0.0, 0.78], [0.056, 0.03, 1.0]); // dark spine groove along the blade
    muzzle.position.set(0, 0.04, 1.34);
    g.add(muzzle);
    return g;
  }

  override setFlash(on: boolean): void {
    this.M.flash(on ? 0.6 : 0);
  }
}
