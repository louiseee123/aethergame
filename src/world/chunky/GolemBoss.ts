// The Stone Colossus (reference: a bucket-helm head with slit eyes and big rust-brown bull horns, a chest and shoulders of piled
// boulders and clay, huge boulder fists, a ragged plank loincloth, wooden bands round the shins). It fights with its fists.
import * as THREE from 'three';
import type { CharacterRig } from '../CharacterRig';
import type { Persona } from '../ronin/Humanoid';
import { RN } from '../ronin/RoninModel';
import { crackTexture, hornGeometry } from '../monster/MonsterKit';
import { ChunkySkin, G, boulder, coneAt, grp, mergeGeos, mesh, strips } from './ChunkySkin';
import { hornPair } from './SkeletonBoss';

interface GolemPal {
  stone: number;
  stoneDark: number;
  stoneLight: number;
  clay: number;
  clayDark: number;
  eye: number;
  horn: number;
  /** glowing cracks (magma) */
  crack?: string;
}

export const GOLEM_PALS: Record<string, GolemPal> = {
  stone: { stone: 0x8d8576, stoneDark: 0x6c665b, stoneLight: 0xa39d8d, clay: 0x8b4a2b, clayDark: 0x5a3320, eye: 0xffa650, horn: 0xa85a32 },
  sand: { stone: 0xb69b6c, stoneDark: 0x8f7650, stoneLight: 0xd3bb8a, clay: 0xa4562f, clayDark: 0x6e3a22, eye: 0xffd870, horn: 0xc0643a },
  magma: { stone: 0x4a4744, stoneDark: 0x2f2d2c, stoneLight: 0x66615c, clay: 0x6b2a1f, clayDark: 0x3d1812, eye: 0xff7a1a, horn: 0x2a2523, crack: '#ff6a1a' },
};

export class GolemBoss extends ChunkySkin {
  // the animator re-applies this scale to the torso mesh every frame, so it IS the mesh's size (the chest boulder)
  readonly breathBase = { x: 0.4, y: 0.38, z: 0.27 };
  readonly persona: Persona = 'tyrant';
  private readonly m: Record<'stone' | 'stoneDark' | 'stoneLight' | 'clay' | 'clayDark' | 'horn' | 'black' | 'crack', THREE.MeshStandardMaterial>;
  private readonly glow: THREE.MeshBasicMaterial;

  constructor(rig: CharacterRig, pal = 'stone') {
    super(rig, { headY: 0.9, headScale: 1.5 });
    const P = GOLEM_PALS[pal] ?? GOLEM_PALS.stone;
    const M = this.M;
    const emap = P.crack ? crackTexture(P.crack, 5, 1.1, 0.8) : undefined;
    this.m = {
      stone: M.make(P.stone, { rough: 0.92, emap, ei: emap ? 0.9 : 0 }),
      stoneDark: M.make(P.stoneDark, { rough: 0.95 }),
      stoneLight: M.make(P.stoneLight, { rough: 0.9 }),
      clay: M.make(P.clay, { rough: 0.9 }),
      clayDark: M.make(P.clayDark, { rough: 0.9 }),
      horn: M.make(P.horn, { rough: 0.7 }),
      black: M.make(0x0f0d0c, { rough: 0.9 }),
      crack: M.make(P.crack ? 0x3a1208 : P.stoneDark, { rough: 0.9, emap, ei: emap ? 1.1 : 0 }),
    };
    this.glow = M.glow(P.eye, 1.9);
    this.hookArms();
    this.hookLegs();
    this.buildHead(rig.headGroup);
    this.buildTorso(rig.chestGroup);
    this.buildArms();
    this.buildPelvis();
    this.buildLegs();
    rig.headGroup.add(rig.headgearSocket);
    rig.headgearSocket.scale.setScalar(0.001);
  }

  private buildHead(head: THREE.Group): void {
    const m = this.m;
    // bucket helm: a blocky stone head with a nose-guard groove and two glowing eye holes
    mesh(head, G.box(), m.stone, [0, 0.02, -0.01], [0.3, 0.36, 0.3], [0, 0, 0], true);
    mesh(head, G.box(), m.stoneLight, [0, 0.0, 0.14], [0.26, 0.31, 0.05], [0, 0, 0], true);
    mesh(head, G.box(), m.stoneDark, [0, 0.2, 0.0], [0.32, 0.05, 0.32]); // helm lip
    for (const sx of [-1, 1]) {
      mesh(head, G.box(), m.black, [sx * 0.018, -0.03, 0.17], [0.012, 0.25, 0.03]); // the two vertical slits
      mesh(head, G.box(), m.black, [sx * 0.085, 0.07, 0.172], [0.08, 0.066, 0.03], [0, 0, sx * 0.15]);
      mesh(head, G.box(), this.glow, [sx * 0.085, 0.07, 0.186], [0.052, 0.04, 0.012], [0, 0, sx * 0.15]);
    }
    mesh(head, G.box(), m.stoneDark, [0, -0.13, 0.15], [0.2, 0.05, 0.04]); // chin guard
    // rust-brown bull horns
    hornPair(head, hornGeometry(0.5, 0.075, 1.45, 6, 6), m.horn, [0.15, 0.12, 0.0], 0.15);
    for (const sx of [-1, 1]) mesh(head, G.sphere(6), m.stoneDark, [sx * 0.16, 0.12, 0], [0.07, 0.07, 0.07]);
    // little rocks on the crown
    mesh(head, G.ico(0), m.stoneLight, [0.06, 0.24, -0.04], [0.06, 0.05, 0.06], [0.4, 0.3, 0]);
    mesh(head, G.ico(0), m.stone, [-0.07, 0.23, 0.03], [0.05, 0.04, 0.05], [0.1, 0.9, 0.2]);
  }

  private buildTorso(chest: THREE.Group): void {
    const m = this.m;
    // the chest: a heap of boulders
    this.torsoMesh = mesh(chest, boulder(1, 1, 0.1), m.stone, [0, 0.3, 0], [0.4, 0.38, 0.27], [0, 0.3, 0], true);
    mesh(chest, boulder(2, 1, 0.14), m.stoneLight, [-0.12, 0.43, 0.1], [0.22, 0.17, 0.16], [0.3, 0.2, 0.1], true);
    mesh(chest, boulder(3, 1, 0.14), m.clay, [0.15, 0.34, 0.13], [0.19, 0.19, 0.14], [0.1, 0.6, 0.3], true);
    mesh(chest, boulder(4, 1, 0.12), m.stoneDark, [0, 0.08, 0.1], [0.3, 0.14, 0.18], [0.1, 0.1, 0.0], true);
    // a wide wrap of wooden planks round the waist
    mesh(chest, G.taper(0.3, 0.27, 0.2, 8), m.clayDark, [0, 0.07, 0], [1.25, 1, 0.9], [0, 0.2, 0], true);
    mesh(chest, G.taper(0.31, 0.31, 0.03, 8), m.clay, [0, 0.0, 0], [1.25, 1, 0.9], [0, 0.4, 0]);
    // clay bands strapped across it
    mesh(chest, G.box(), m.clay, [-0.02, 0.53, 0.02], [0.66, 0.085, 0.5], [0.05, 0, 0.06], true);
    // the back: one great smooth rock
    mesh(chest, boulder(5, 1, 0.08), m.stoneLight, [0, 0.35, -0.16], [0.34, 0.34, 0.2], [0, 0.2, 0], true);
    mesh(chest, boulder(6, 1, 0.1), m.stone, [0, 0.62, -0.02], [0.2, 0.12, 0.16]); // neck stones
    // cracks of the magma variant
    if (this.m.crack.emissiveMap) mesh(chest, G.box(), m.crack, [0, 0.3, 0.17], [0.2, 0.45, 0.02]);
  }

  private buildArms(): void {
    const m = this.m;
    const { leftArm, leftForearm, rightArm, rightForearm } = this.rig;
    const one = (arm: THREE.Group, fore: THREE.Group, foreLen: number, side: 1 | -1): void => {
      // shoulder boulder + smaller stones
      mesh(arm, boulder(10 + side, 1, 0.14), m.stone, [0.03 * side, 0.04, 0], [0.28, 0.23, 0.26], [0.2, 0.4, 0.1], true);
      mesh(arm, boulder(12 + side, 0, 0.18), m.clay, [0.1 * side, 0.2, 0.05], [0.13, 0.1, 0.12], [0.3, 0.1, 0.3]);
      mesh(arm, boulder(14 + side, 0, 0.18), m.stoneDark, [0.13 * side, 0.02, -0.12], [0.1, 0.1, 0.1]);
      // upper arm: stacked rocks
      mesh(arm, G.taper(0.12, 0.1, RN.armL1, 6), m.stoneDark, [0, 0, 0], 1, [0, 0, 0], true);
      mesh(arm, boulder(16 + side, 1, 0.12), m.stone, [0, -0.14, 0], [0.17, 0.17, 0.16], [0.1, 0.3, 0.2], true);
      mesh(fore, boulder(18 + side, 1, 0.1), m.stone, [0, 0, 0], 0.13);
      // forearm: a big rock cluster ending in the fist, wrapped in clay bands
      mesh(fore, G.taper(0.11, 0.1, foreLen, 6), m.stoneDark, [0, 0, 0], 1, [0, 0, 0], true);
      mesh(fore, boulder(20 + side, 1, 0.14), m.stone, [0, -0.17, 0], [0.19, 0.2, 0.18], [0.2, 0.2, 0.3], true);
      mesh(fore, G.taper(0.14, 0.138, 0.06, 7), m.clayDark, [0, -0.04, 0], 1, [0.06 * side, 0, 0.05]);
      mesh(fore, G.taper(0.135, 0.13, 0.05, 7), m.clay, [0, -0.28, 0], 1, [-0.05 * side, 0.5, 0.04]);
    };
    one(leftArm, leftForearm, RN.armL2L, 1);
    one(rightArm, rightForearm, RN.armL2R, -1);
    const fl = grp(this.leftHand);
    fl.scale.x = -1;
    this.buildFist(fl);
    this.buildFist(this.fist);
  }

  /** a clenched boulder (the weapon socket's origin is inside it: nothing is held) */
  private buildFist(fist: THREE.Group): void {
    const m = this.m;
    mesh(fist, boulder(30, 1, 0.16), m.stoneDark, [0, 0, 0.0], [0.2, 0.19, 0.2], [0.2, 0.3, 0.1], true);
    const k: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) k.push(boulder(31 + i, 0, 0.12).clone().scale(0.06, 0.06, 0.06).translate(-0.12, 0.02, -0.07 + i * 0.05));
    mesh(fist, mergeGeos(k), m.stoneLight, [0, 0, 0]);
  }

  private buildPelvis(): void {
    const m = this.m;
    const pel = this.pelvis;
    mesh(pel, boulder(40, 1, 0.1), m.stoneDark, [0, 0.06, 0], [0.34, 0.18, 0.24], [0, 0.2, 0], true);
    mesh(pel, G.taper(0.25, 0.24, 0.1, 8), m.clayDark, [0, 0.2, 0], [1.2, 1, 0.9], [0, 0, 0], true);
    // plank loincloth: tattered boards front and back
    const pl: [number, number, number, number, number, number, number?, number?][] = [];
    for (let i = 0; i < 6; i++) {
      const x = -0.2 + i * 0.08;
      pl.push([x, -0.12 - (i % 3) * 0.04, 0, 0.07, 0.34 + (i % 3) * 0.09, 0.02, (i - 2.5) * 0.03, 0]);
    }
    const flapF = grp(pel, [0, 0.15, 0.27]);
    mesh(flapF, strips(pl), m.clay, [0, 0, 0], 1, [0, 0, 0], true);
    this.sash.add(flapF, [0.03, 0, 0], 70, 4, 0.5, 0.7);
    const flapB = grp(pel, [0, 0.15, -0.25]);
    mesh(flapB, strips(pl), m.clayDark, [0, 0, 0], 1, [0, 0, 0], true);
    this.ropeTail.add(flapB, [-0.03, 0, 0], 70, 4, 0.5, 0.7);
  }

  private buildLegs(): void {
    const m = this.m;
    const { leftLeg, leftShin, rightLeg, rightShin } = this.rig;
    const one = (leg: THREE.Group, shin: THREE.Group, foot: THREE.Group, side: 1 | -1): void => {
      mesh(leg, boulder(50 + side, 1, 0.1), m.stone, [0, 0, 0], 0.17);
      mesh(leg, G.taper(0.15, 0.125, RN.L1, 7), m.stoneDark, [0, 0, 0], 1, [0, 0, 0], true);
      mesh(leg, boulder(52 + side, 1, 0.14), m.stone, [0, -0.2, 0], [0.19, 0.24, 0.19], [0.1, 0.2, 0.1], true);
      mesh(leg, G.taper(0.17, 0.16, 0.07, 7), m.clay, [0, -0.1, 0], 1, [0.05 * side, 0, 0.05], true);
      mesh(shin, boulder(54 + side, 1, 0.1), m.stone, [0, 0, 0.02], 0.15);
      mesh(shin, G.taper(0.12, 0.1, RN.L2, 7), m.stoneDark, [0, 0, 0], 1, [0, 0, 0], true);
      mesh(shin, boulder(56 + side, 1, 0.14), m.stone, [0, -0.17, 0], [0.16, 0.2, 0.16], [0.1, 0.4, 0.1], true);
      for (let k = 0; k < 3; k++) mesh(shin, G.taper(0.125 - k * 0.006, 0.12 - k * 0.006, 0.07, 7), k % 2 ? m.clay : m.clayDark, [0, -0.2 - k * 0.075, 0], 1, [0.05 * side, k * 0.4, 0.04], true);
      mesh(foot, G.box(), m.clayDark, [0, -0.035, 0.04], [0.2, 0.08, 0.3], [0, 0, 0], true);
      mesh(foot, boulder(58 + side, 0, 0.15), m.stoneDark, [0, -0.02, 0.17], [0.12, 0.05, 0.1]);
    };
    one(leftLeg, leftShin, this.leftFoot, 1);
    one(rightLeg, rightShin, this.rightFoot, -1);
  }

  /** the golem fights with its fists: no weapon model (the muzzle sits just beyond the knuckles for trails and sparks) */
  override ownWeapon(_weapon: unknown, muzzle: THREE.Object3D): THREE.Group {
    const g = new THREE.Group();
    muzzle.position.set(0, 0, 0.36);
    g.add(muzzle);
    return g;
  }

  override setFlash(on: boolean): void {
    this.M.flash(on ? 0.55 : 0);
  }
}

void coneAt;
