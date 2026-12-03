// 3 · Crimson Caldera — IGNAROTH, the CALDERA DRAKE: basalt-plated dragon, rivers of lava under the scales, fire in the throat.
import * as THREE from 'three';
import type { CreatureAction } from '../creature/QuadrupedAnimator';
import { MonsterBase, type Ch } from './MonsterBase';
import { G, Limb, SkinChain, Wing, coneAt, crackTexture, grp, hornGeometry, lerp, mergeGeos, mesh, spike, trot, wob } from './MonsterKit';

export class LavaDrake extends MonsterBase {
  readonly species = 'drake';
  protected readonly H = 6.4;
  protected readonly R = 4.6;
  readonly timeScale = 1.2;

  private readonly legs: Limb[] = [];
  private readonly wings: Wing[] = [];
  private neck!: SkinChain;
  private tail!: SkinChain;
  private readonly jaw = new THREE.Group();
  private readonly flames: THREE.Mesh[] = [];
  private eyeMat!: THREE.MeshBasicMaterial;
  private mouthMat!: THREE.MeshBasicMaterial;
  private flameMat!: THREE.MeshBasicMaterial;
  private chestGlow!: THREE.MeshBasicMaterial;

  constructor(S = 1) {
    super(S);
    this.build();
  }

  attackAction(heavy: boolean): CreatureAction {
    if (heavy) return 'slam';
    return Math.random() < 0.5 ? 'gore' : 'swipe';
  }

  private build(): void {
    const M = this.mats;
    const crack = crackTexture('#ff7a1a', 5, 1.15, 1.0);
    const basalt = M.make(0x2e2724, { rough: 0.88, metal: 0.08, emap: crack, ei: 1.35 });
    const plain = M.make(0x332a26, { rough: 0.9, metal: 0.05 });
    const plate = M.make(0x1f1a18, { rough: 0.7, metal: 0.25 });
    const horn = M.make(0x5a4a40, { rough: 0.6 });
    const bellyMat = M.make(0xd97a2a, { rough: 0.6, emissive: 0xff6a10, ei: 0.55 });
    const membrane = M.make(0x74201a, { rough: 0.85, side: THREE.DoubleSide, emissive: 0xff4a10, ei: 0.3, flat: false });
    this.eyeMat = M.glow(0xffe05a, 1.9);
    this.mouthMat = M.glow(0xff7a1c, 1.5);
    this.flameMat = M.glow(0xff9a30, 1.6);
    this.chestGlow = M.glow(0xff6a18, 1.5);
    const b = this.body;

    // ---- torso ----
    mesh(b, G.sphere(14), basalt, [0, 2.75, -1.2], [1.05, 1.0, 1.25], [0, 0, 0], true);
    mesh(b, G.sphere(14), basalt, [0, 2.72, 0], [1.18, 1.06, 1.65], [0, 0, 0], true);
    mesh(b, G.sphere(14), basalt, [0, 3.05, 1.2], [1.22, 1.2, 1.2], [0, 0, 0], true);
    mesh(b, G.sphere(10), bellyMat, [0, 2.15, 0.2], [0.8, 0.45, 2.2]);
    mesh(b, G.sphere(10), this.chestGlow, [0, 2.7, 2.2], [0.5, 0.45, 0.2]);
    // dorsal plates: one merged mesh
    const plates: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 9; i++) {
      const z = 1.9 - i * 0.48;
      const h = 0.55 + 0.35 * Math.sin((i / 8) * Math.PI);
      plates.push(coneAt([0, 3.85 - Math.abs(z) * 0.05 - (z < -1 ? 0.1 : 0), z], [0, 1, -0.5], 0.22, h, 4));
      if (i % 2 === 0) for (const sx of [-1, 1]) plates.push(coneAt([sx * 0.7, 3.5, z], [sx * 0.8, 1, -0.4], 0.14, 0.4, 4));
    }
    mesh(b, mergeGeos(plates), plate, [0, 0, 0], 1);

    // ---- neck + head ----
    this.neck = new SkinChain(2.9, 6, (t) => 0.62 - 0.27 * t, plain, { sides: 9 });
    this.neck.group.position.set(0, 3.25, 1.75);
    this.neck.group.rotation.x = 0.9;
    b.add(this.neck.group);
    for (let i = 1; i < 6; i++) {
      const s = new THREE.Mesh(G.cone(4), plate);
      s.scale.set(0.13, 0.42 - i * 0.03, 0.13);
      s.position.set(0, 0, -0.5 + i * 0.03);
      s.rotation.x = -Math.PI / 2 - 0.3;
      this.neck.attachAt(i, s);
    }
    const head = this.headGroup;
    head.rotation.x = -Math.PI / 2; // the chain's +Y becomes the head's forward (+Z)
    this.neck.attachTip(head);
    mesh(head, G.sphere(12), basalt, [0, 0.0, 0.1], [0.58, 0.5, 0.86], [0, 0, 0], true);
    mesh(head, G.sphere(10), plain, [0, -0.04, 0.95], [0.4, 0.3, 0.72]);
    mesh(head, G.sphere(7), plate, [0, 0.1, 1.55], [0.3, 0.14, 0.2]);
    for (const sx of [-1, 1]) {
      mesh(head, G.sphere(8), this.eyeMat, [sx * 0.4, 0.2, 0.42], [0.11, 0.1, 0.16]);
      mesh(head, G.box(), plate, [sx * 0.38, 0.34, 0.45], [0.34, 0.09, 0.4], [0.2, sx * -0.35, sx * 0.25]);
      mesh(head, hornGeometry(2.0, 0.17, -1.15, 6, 6), horn, [sx * 0.3, 0.3, -0.1], 1, [0.15, sx * 0.22, sx * 0.3]);
      mesh(head, hornGeometry(0.85, 0.1, -0.6, 5, 4), horn, [sx * 0.52, 0.1, 0.25], 1, [-0.6, sx * 0.9, sx * 0.9]);
      mesh(head, G.sphere(6), this.mouthMat, [sx * 0.15, 0.14, 1.78], 0.05);
    }
    mesh(head, G.cone(4), horn, [0, 0.5, 0.55], [0.1, 0.5, 0.1], [-0.3, 0, 0]);
    const teethUp: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) for (const sx of [-1, 1]) teethUp.push(coneAt([sx * 0.26, -0.16, 0.45 + i * 0.19], [0, -1, 0.2], 0.055, 0.34, 4));
    mesh(head, mergeGeos(teethUp), horn, [0, 0, 0], 1);
    this.jaw.position.set(0, -0.2, 0.35);
    head.add(this.jaw);
    mesh(this.jaw, G.sphere(9), plain, [0, -0.08, 0.5], [0.34, 0.14, 0.95]);
    mesh(this.jaw, G.sphere(8), this.mouthMat, [0, 0.0, 0.55], [0.26, 0.06, 0.78]);
    const teethLo: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) for (const sx of [-1, 1]) teethLo.push(coneAt([sx * 0.22, 0.02, 0.3 + i * 0.2], [0, 1, 0.1], 0.05, 0.3, 4));
    mesh(this.jaw, mergeGeos(teethLo), horn, [0, 0, 0], 1);

    // ---- tail with a flaming tip ----
    this.tail = new SkinChain(5.4, 9, (t) => 0.72 - 0.62 * t, plain, { sides: 9 });
    this.tail.group.position.set(0, 2.8, -2.0);
    this.tail.group.rotation.x = -Math.PI / 2;
    b.add(this.tail.group);
    for (let i = 1; i < 9; i += 1) {
      const s = new THREE.Mesh(G.cone(4), plate);
      s.scale.set(0.12, 0.45 - i * 0.03, 0.12);
      s.position.set(0, 0, -(0.62 - 0.07 * i));
      s.rotation.x = -Math.PI / 2 - 0.35;
      this.tail.attachAt(i, s);
    }
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(G.cone(5), this.flameMat);
      f.scale.set(0.2 - i * 0.025, 0.9 - i * 0.1, 0.2 - i * 0.025);
      f.position.set(0, 0.1, 0);
      f.rotation.set(-0.3 * i, 0, (i - 1.5) * 0.4);
      this.tail.attachTip(f);
      this.flames.push(f);
    }

    // ---- legs ----
    for (const [z, y, l1, l2, r] of [
      [1.15, 2.55, 1.25, 1.2, [0.52, 0.4, 0.3]],
      [-1.25, 2.6, 1.35, 1.3, [0.64, 0.45, 0.32]],
    ] as [number, number, number, number, [number, number, number]][]) {
      for (const sx of [1, -1]) {
        const leg = new Limb(b, [sx * 1.0, y, z], l1, l2, r, { skin: basalt }, { sides: 8 });
        mesh(leg.foot, G.sphere(8), plain, [0, 0.1, 0.28], [0.52, 0.2, 0.74], [0, 0, 0], true);
        for (let k = -1; k <= 1; k++) spike(leg.foot, horn, [k * 0.17, 0.08, 0.66], [k * 0.1, -0.2, 1], 0.07, 0.4, 4);
        this.legs.push(leg);
      }
    }
    // legs come out as [FL(+x), FR, BL, BR] only if pushed in that order: ensure (front pair first)

    // ---- wings ----
    for (const sx of [1, -1] as const) {
      const w = new Wing(b, [sx * 1.0, 3.7, 0.5], sx, { span: 7.4, chord: 3.4, arm: plate, skin: membrane, kind: 'bat', thick: 0.17 });
      this.wings.push(w);
    }
  }

  protected pose(c: Ch): void {
    const t = c.t;
    const slam = c.kind === 'slam';
    const bite = c.kind === 'gore';
    // ---- legs ----
    trot(this.legs, c, { amp: [0.5, 0.42], bend: [0.75, 0.85], base: [0.0, 0.0], splay: 0.07 + 0.3 * c.die, crouch: 0.3 * c.drop + 1.0 * c.die });
    if (c.rise > 0.01 || (slam && c.strike > 0.01)) {
      // rearing: the forelegs paw the air, then hammer down
      const up = c.rise * 1.6;
      for (let i = 0; i < 2; i++) this.legs[i].set(0.5 + up + (slam ? -1.1 * c.strike : 0), 1.0 * c.rise + 0.2, (i === 0 ? 1 : -1) * 0.18);
      for (let i = 2; i < 4; i++) this.legs[i].set(0, 0.4 * c.rise, (i === 2 ? 1 : -1) * 0.08);
    }
    if (c.kind === 'swipe') {
      const k = Math.max(c.wind, c.strike);
      this.legs[1].set(0.6 * k + 0.9 * c.strike, 0.9 * k, -0.2 - 0.25 * c.sweep);
    }
    // ---- neck: rear back to wind up, whip forward to strike, S-curve at rest ----
    const N = this.neck.bones.length;
    for (let i = 0; i < N; i++) {
      const f = i / (N - 1);
      let p = i < 3 ? -0.12 : 0.17;
      p += 0.04 * Math.sin(t * 1.3 - i * 0.7);
      p += (bite ? 0.2 * c.strike - 0.1 * c.wind : 0.1 * c.strike - 0.04 * c.wind) * (0.6 + f);
      p += -0.14 * c.roar * (i < 3 ? 1 : -0.6) - 0.1 * c.rise * (i < 3 ? 1 : 0);
      p += (slam ? 0.14 * c.slam : 0) + 0.25 * c.die * (0.5 + f) + 0.05 * c.recoil;
      this.neck.bones[i].rotation.set(p, 0.05 * Math.sin(t * 0.8 + i) * (1 - c.die) + 0.1 * c.sweep * f, 0.03 * Math.sin(t * 1.1 + i * 0.5));
    }
    this.jaw.rotation.x = 0.07 + 1.0 * c.jaw + 0.3 * c.recoil + 0.35 * c.die;
    // ---- tail: slow sway, whip on swipe ----
    const T = this.tail.bones.length;
    for (let i = 0; i < T; i++) {
      const f = i / (T - 1);
      const sway = Math.sin(t * 1.5 - i * 0.55) * (0.07 + 0.06 * c.walk) + c.sweep * 0.2 * (0.4 + f) * (c.kind === 'swipe' ? 1 : 0);
      this.tail.bones[i].rotation.set(0.04 + 0.05 * Math.sin(t * 1.1 - i) + 0.1 * c.wind * f - 0.08 * c.strike * f + 0.05 * c.die, 0, sway);
    }
    // ---- wings ----
    const open = Math.min(1, 0.04 + 0.55 * c.spread + 0.3 * c.roar + (c.kind === 'dive' ? 1 : 0) + (slam ? 0.45 * c.wind : 0) + 0.5 * c.die);
    const flap = Math.sin(t * 2.6) * 0.04 + c.flap * Math.sin(t * 14) * 0.5 + 0.2 * c.roar;
    for (let i = 0; i < 2; i++) this.wings[i].set(open, flap + (slam ? 0.5 * c.wind : 0), 0.1 * c.walk, 1.1 * c.die);
    // ---- fire ----
    const heat = (0.7 + 0.3 * Math.sin(t * 2.7) + 0.6 * c.roar + 0.5 * c.wind + 0.4 * c.strike) * (1 - c.die);
    // (the blue channel scales with the heat too: a dead drake's embers go black, not navy)
    this.mouthMat.color.setRGB(1.5 * heat + 0.03, 0.55 * heat + 0.02, 0.08 * heat + 0.01);
    this.chestGlow.color.setRGB(1.5 * heat + 0.03, 0.4 * heat + 0.02, 0.06 * heat + 0.01);
    this.eyeMat.color.setRGB(1.6, 1.3 * heat, 0.3 * heat).multiplyScalar(1 - 0.85 * c.die);
    this.flameMat.color.setRGB(1.5 * heat, 0.7 * heat, 0.1 * heat);
    for (let i = 0; i < this.flames.length; i++) {
      const f = this.flames[i];
      f.scale.y = (0.9 - i * 0.1) * (0.8 + 0.35 * wob(t, 7, i) + 0.2 * c.roar) * (1 - 0.8 * c.die);
    }
    // ---- body ----
    this.applyBody(c, 0, -1.25, { diePitch: 0.05, sink: 0.95, rollDie: 0.25 });
    this.body.position.y += 0.05 * Math.abs(Math.cos(c.phase)) * c.walk;
  }
}
