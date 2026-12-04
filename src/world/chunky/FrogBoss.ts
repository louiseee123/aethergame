// The Frog Champion (reference: a tall armoured frog with bulging orange eyes, a cream belly under crossed leather straps, grey
// pauldrons, a belt with a big square buckle, a green kilt, grey greaves, big webbed boots and a cleaver on a pole).
import * as THREE from 'three';
import type { CharacterRig } from '../CharacterRig';
import type { Persona } from '../ronin/Humanoid';
import { RN } from '../ronin/RoninModel';
import { ChunkySkin, G, coneAt, frustum, grp, lathe, mergeGeos, mesh, plate, ragged, strips } from './ChunkySkin';

interface FrogPal {
  skin: number;
  skinDark: number;
  belly: number;
  eye: number;
  leather: number;
  leatherDark: number;
  metal: number;
  kilt: number;
  boot: number;
  blade: number;
}

export const FROG_PALS: Record<string, FrogPal> = {
  bog: { skin: 0x86b936, skinDark: 0x6a9a2a, belly: 0xf0d9a0, eye: 0xf48a2a, leather: 0xa8552b, leatherDark: 0x6f3a1e, metal: 0x8d939b, kilt: 0x4f8a4b, boot: 0x7a4a2a, blade: 0xefe6d0 },
  pearl: { skin: 0x4fb0bd, skinDark: 0x378f9c, belly: 0xf3ece0, eye: 0xffd24a, leather: 0x2d4a7a, leatherDark: 0x1c3052, metal: 0xcaa44a, kilt: 0x2d6d8a, boot: 0x2a3e63, blade: 0xf4f0ea },
};

export class FrogBoss extends ChunkySkin {
  readonly breathBase = { x: 1.1, y: 1, z: 0.9 };
  readonly persona: Persona = 'tyrant';
  private readonly m: Record<'skin' | 'skinDark' | 'belly' | 'leather' | 'leatherDark' | 'metal' | 'kilt' | 'boot' | 'blade' | 'black' | 'eye', THREE.MeshStandardMaterial>;

  constructor(rig: CharacterRig, pal = 'bog') {
    super(rig, { headY: 0.82, headScale: 1.5 });
    const P = FROG_PALS[pal] ?? FROG_PALS.bog;
    const M = this.M;
    this.m = {
      skin: M.make(P.skin, { rough: 0.55 }),
      skinDark: M.make(P.skinDark, { rough: 0.6 }),
      belly: M.make(P.belly, { rough: 0.7 }),
      leather: M.make(P.leather, { rough: 0.74 }),
      leatherDark: M.make(P.leatherDark, { rough: 0.78 }),
      metal: M.make(P.metal, { rough: 0.38, metal: 0.55 }),
      kilt: M.make(P.kilt, { rough: 0.9, side: THREE.DoubleSide }),
      boot: M.make(P.boot, { rough: 0.8 }),
      blade: M.make(P.blade, { rough: 0.5, metal: 0.15 }),
      black: M.make(0x0d0f10, { rough: 0.3 }),
      eye: M.make(P.eye, { rough: 0.3, emissive: P.eye, ei: 0.25 }),
    };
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
    // wide flat head, bulging eyes, a wide grim mouth, cream throat
    mesh(head, G.sphere(8), m.skin, [0, 0.0, 0.0], [0.27, 0.17, 0.25], [0, 0, 0], true);
    mesh(head, frustum(0.3, 0.2, 0.14), m.skin, [0, -0.02, 0.1], [1, 0.55, 1], [0, 0, 0], true); // snout
    mesh(head, G.sphere(7), m.belly, [0, -0.12, 0.08], [0.2, 0.09, 0.18]); // chin / throat
    mesh(head, G.box(), m.skinDark, [0, -0.045, 0.236], [0.28, 0.014, 0.012], [0, 0, 0]); // mouth line
    for (const sx of [-1, 1]) {
      mesh(head, G.sphere(7), m.skin, [sx * 0.15, 0.13, 0.06], 0.1, [0, 0, 0], true);
      mesh(head, G.sphere(7), m.eye, [sx * 0.15, 0.135, 0.12], [0.075, 0.075, 0.05]);
      mesh(head, G.sphere(6), m.black, [sx * 0.15, 0.135, 0.158], [0.036, 0.036, 0.02]);
      mesh(head, G.sphere(4), m.belly, [sx * 0.15 - sx * 0.012, 0.15, 0.172], 0.011);
      mesh(head, G.sphere(4), m.skinDark, [sx * 0.045, 0.02, 0.265], 0.014); // nostrils
      mesh(head, G.box(), m.skinDark, [sx * 0.15, 0.2, 0.09], [0.12, 0.02, 0.09], [0.1, 0, sx * 0.25]); // heavy lid
    }
    // a spiked leather collar so the champion reads as a warlord
    mesh(head, G.taper(0.2, 0.17, 0.05, 8), m.leatherDark, [0, -0.17, -0.02], [1.1, 1, 1], [0, 0, 0]);
  }

  private buildTorso(chest: THREE.Group): void {
    const m = this.m;
    const prof: [number, number][] = [[0.001, -0.17], [0.2, -0.16], [0.24, 0.0], [0.28, 0.2], [0.3, 0.4], [0.27, 0.55], [0.17, 0.63], [0.001, 0.68]];
    this.torsoMesh = mesh(chest, lathe(prof, 8), m.skin, [0, 0, 0], [1.1, 1, 0.9], [0, 0, 0], true);
    mesh(chest, G.sphere(8), m.belly, [0, 0.27, 0.15], [0.22, 0.34, 0.14], [0, 0, 0], true);
    // crossed leather straps with a metal buckle
    const X = new THREE.Vector3(1, 0, 0);
    for (const dir of [1, -1]) {
      for (let i = 0; i < 6; i++) {
        const t = i / 5;
        const x = dir * (-0.22 + 0.44 * t);
        const y = 0.52 - 0.4 * t;
        const z = 0.26 - Math.abs(x) * 0.28 + 0.02;
        const seg = new THREE.Mesh(G.box(), m.leather);
        seg.scale.set(0.15, 0.07, 0.03);
        seg.position.set(x, y, z);
        seg.quaternion.setFromUnitVectors(X, new THREE.Vector3(dir * 0.44, -0.4, 0).normalize());
        chest.add(seg);
        this.dressing.push(seg);
      }
    }
    const bk = mesh(chest, G.box(), m.metal, [0, 0.32, 0.275], [0.1, 0.1, 0.035], [0, 0, 0.78], true);
    mesh(chest, G.box(), m.leatherDark, [0, 0.32, 0.29], [0.05, 0.05, 0.02], [0, 0, 0.78]);
    this.dressing.push(bk);
    // back stripes of the skin
    mesh(chest, strips([[0, 0.3, -0.26, 0.5, 0.02, 0.02], [0, 0.4, -0.26, 0.46, 0.02, 0.02]]), m.skinDark, [0, 0, 0]);
  }

  private buildArms(): void {
    const m = this.m;
    const { leftArm, leftForearm, rightArm, rightForearm } = this.rig;
    const one = (arm: THREE.Group, fore: THREE.Group, foreLen: number, side: 1 | -1): void => {
      mesh(arm, G.sphere(8), m.skin, [0, 0.01, 0], [0.15, 0.14, 0.14], [0, 0, 0], true);
      mesh(arm, G.taper(0.115, 0.095, RN.armL1, 7), m.skin, [0, 0, 0], 1, [0, 0, 0], true);
      mesh(fore, G.sphere(7), m.skin, [0, 0, 0], 0.1);
      mesh(fore, G.taper(0.095, 0.08, foreLen, 7), m.skin, [0, 0, 0], 1, [0, 0, 0], true);
      // grey pauldron over a brown leather cap (the right one with a small spike)
      const P = grp(arm, [0.02 * side, 0.03, 0]);
      mesh(P, G.sphere(7), m.leather, [0.05 * side, 0.04, 0], [0.19, 0.12, 0.18], [0, 0, 0], true);
      mesh(P, G.box(), m.metal, [0.06 * side, 0.12, 0], [0.22, 0.045, 0.22], [0, 0, -0.3 * side], true);
      mesh(P, G.box(), m.metal, [0.15 * side, 0.05, 0], [0.04, 0.12, 0.22], [0, 0, -0.45 * side], true);
      if (side < 0) mesh(P, G.cone(4), m.metal, [0.0, 0.14, 0], [0.04, 0.12, 0.04], [0, 0, 0.3]);
      this.dressing.push(P);
      // metal bracer
      mesh(fore, G.taper(0.115, 0.1, 0.22, 7), m.metal, [0, -0.09, 0], 1, [0, 0, 0], true);
      mesh(fore, G.taper(0.12, 0.12, 0.02, 7), m.leatherDark, [0, -0.09, 0]);
      mesh(fore, G.taper(0.104, 0.104, 0.02, 7), m.leatherDark, [0, -0.28, 0]);
    };
    one(leftArm, leftForearm, RN.armL2L, 1);
    one(rightArm, rightForearm, RN.armL2R, -1);
    const fl = grp(this.leftHand);
    fl.scale.x = -1;
    this.buildFist(fl);
    this.buildFist(this.fist);
  }

  private buildFist(fist: THREE.Group): void {
    const m = this.m;
    mesh(fist, G.mast(0.066, 0.06, 0.11, 7), m.skin, [0, 0, -0.055], 1, [Math.PI / 2, 0, 0], true);
    for (let k = 0; k < 4; k++) mesh(fist, G.sphere(5), m.skinDark, [-0.06, 0.0, -0.04 + k * 0.027], [0.026, 0.026, 0.022]); // round finger pads
    mesh(fist, G.sphere(5), m.skin, [0, 0.062, 0.02], [0.027, 0.027, 0.05]);
  }

  private buildPelvis(): void {
    const m = this.m;
    const pel = this.pelvis;
    mesh(pel, lathe([[0.001, -0.12], [0.2, -0.1], [0.245, 0.04], [0.235, 0.17], [0.001, 0.18]], 8), m.skin, [0, 0, 0], [1.1, 1, 0.9], [0, 0, 0], true);
    // wide belt with a big square buckle + pouches
    mesh(pel, lathe([[0.255, 0.09], [0.272, 0.1], [0.272, 0.2], [0.255, 0.21]], 8), m.leather, [0, 0, 0], [1.12, 1, 0.92], [0, 0, 0], true);
    mesh(pel, G.box(), m.metal, [0, 0.155, 0.262], [0.14, 0.12, 0.04], [0, 0, 0], true);
    mesh(pel, G.box(), m.leatherDark, [0, 0.155, 0.285], [0.07, 0.06, 0.014]);
    mesh(pel, G.box(), m.leatherDark, [0.22, 0.14, 0.16], [0.08, 0.1, 0.08], [0, 0.5, 0]);
    mesh(pel, G.box(), m.leatherDark, [-0.22, 0.14, 0.16], [0.08, 0.1, 0.08], [0, -0.5, 0]);
    // kilt: green cloth with a brown leather tassel panel in front
    const flapF = grp(pel, [0, 0.11, 0.27]);
    mesh(flapF, ragged([[-0.15, 0.1, 0.4], [-0.05, 0.1, 0.44], [0.05, 0.1, 0.4], [0.15, 0.1, 0.36]], 0, 0), m.kilt, [0, 0, 0]);
    mesh(flapF, ragged([[0, 0.1, 0.5]], 0.012, 0), m.leather, [0, 0, 0]);
    this.sash.add(flapF, [0.04, 0, 0], 55, 3.4, 0.8, 0.9);
    const flapB = grp(pel, [0, 0.11, -0.25]);
    mesh(flapB, ragged([[-0.12, 0.12, 0.4], [0.0, 0.12, 0.44], [0.12, 0.12, 0.38]], 0, 0), m.kilt, [0, 0, 0]);
    this.ropeTail.add(flapB, [-0.03, 0, 0], 60, 3.5, 0.8, 0.9);
  }

  private buildLegs(): void {
    const m = this.m;
    const { leftLeg, leftShin, rightLeg, rightShin } = this.rig;
    const one = (leg: THREE.Group, shin: THREE.Group, foot: THREE.Group, side: 1 | -1): void => {
      mesh(leg, G.sphere(8), m.skin, [0, 0, 0], [0.17, 0.15, 0.17]);
      mesh(leg, G.taper(0.16, 0.125, RN.L1, 7), m.skin, [0, 0, 0], 1, [0, 0, 0], true);
      mesh(shin, G.sphere(7), m.skin, [0, 0, 0], 0.13);
      mesh(shin, G.taper(0.12, 0.085, RN.L2, 7), m.skin, [0, 0, 0], 1, [0, 0, 0], true);
      // grey greaves with a rim, knee plate
      mesh(shin, G.taper(0.135, 0.105, 0.3, 7), m.metal, [0, -0.06, 0.012], 1, [0, 0, 0], true);
      mesh(shin, G.taper(0.14, 0.14, 0.022, 7), m.leatherDark, [0, -0.06, 0]);
      mesh(shin, G.box(), m.metal, [0, 0.0, 0.12], [0.1, 0.12, 0.04], [0.1, 0, 0]);
      // big brown boots with webbed toes
      mesh(foot, G.box(), m.boot, [0, -0.035, -0.01], [0.18, 0.075, 0.22], [0, 0, 0], true);
      mesh(foot, frustum(0.16, 0.12, 0.18), m.boot, [0, -0.032, 0.1], [1, 0.45, 1], [0, 0, 0], true);
      const toes: THREE.BufferGeometry[] = [];
      for (const x of [-0.06, 0, 0.06]) toes.push(new THREE.SphereGeometry(0.04, 22, 15).scale(1, 0.55, 1.4).translate(x, -0.05, 0.3));
      mesh(foot, mergeGeos(toes), m.skin, [0, 0, 0]);
      mesh(foot, G.box(), m.skinDark, [0, -0.055, 0.285], [0.17, 0.014, 0.08]); // the web
    };
    one(leftLeg, leftShin, this.leftFoot, 1);
    one(rightLeg, rightShin, this.rightFoot, -1);
  }

  /** the cleaver on a pole: a long haft, a broad cream cleaver blade with a notch, a grey pommel (+Z along the pole) */
  override ownWeapon(_weapon: unknown, muzzle: THREE.Object3D): THREE.Group {
    const m = this.m;
    const g = new THREE.Group();
    mesh(g, G.mast(0.034, 0.03, 1.9, 6), m.leatherDark, [0, 0, -0.55], 1, [Math.PI / 2, 0, 0], true);
    mesh(g, G.sphere(6), m.metal, [0, 0, -0.56], 0.06);
    for (const z of [0.12, 0.5]) mesh(g, G.taper(0.04, 0.04, 0.04, 6), m.metal, [0, 0, z], 1, [Math.PI / 2, 0, 0]);
    // head: socket, then the cleaver (flat plate with a notch and a jagged back)
    mesh(g, G.box(), m.metal, [0, 0, 1.3], [0.1, 0.1, 0.16]);
    const blade = plate(
      [
        [1.28, -0.02],
        [1.28, 0.1],
        [1.45, 0.34],
        [1.62, 0.4],
        [1.78, 0.28],
        [1.74, 0.16],
        [1.84, 0.1],
        [1.7, -0.06],
        [1.5, -0.1],
      ],
      0.06,
      0.012
    );
    blade.rotateY(-Math.PI / 2);
    mesh(g, blade, m.blade, [0, 0.0, 0], 1, [0, 0, 0], true);
    mesh(g, G.box(), m.metal, [0, 0.0, 1.42], [0.075, 0.07, 0.07]);
    mesh(g, mergeGeos([coneAt([0, 0.06, 1.86], [0, 0.2, 1], 0.03, 0.14, 4)]), m.metal, [0, 0, 0]);
    muzzle.position.set(0, 0.12, 1.62);
    g.add(muzzle);
    return g;
  }

  override setFlash(on: boolean): void {
    this.M.flash(on ? 0.55 : 0);
  }
}
