// 8 · Gilded Celestia — SOLARION, the GILDED GRIFFIN: a marble-and-gold temple guardian come to life, lion-bodied, eagle-headed, wings of beaten gold.
import * as THREE from 'three';
import type { CreatureAction } from '../creature/QuadrupedAnimator';
import { MonsterBase, type Ch } from './MonsterBase';
import { G, Limb, SkinChain, Wing, coneAt, grp, hornGeometry, lerp, mergeGeos, mesh, spike, trot, wob } from './MonsterKit';

export class Griffin extends MonsterBase {
  readonly species = 'griffin';
  protected readonly H = 6.8;
  protected readonly R = 4.6;
  readonly timeScale = 1.15;

  private readonly legs: Limb[] = [];
  private readonly wings: Wing[] = [];
  private neck!: SkinChain;
  private tail!: SkinChain;
  private readonly beakLow = new THREE.Group();
  private readonly ruff: THREE.Mesh[] = [];
  private eyeMat!: THREE.MeshBasicMaterial;
  private sunMat!: THREE.MeshBasicMaterial;
  private haloMat!: THREE.MeshBasicMaterial;
  private halo!: THREE.Mesh;

  constructor(S = 1) {
    super(S);
    this.build();
  }

  attackAction(heavy: boolean): CreatureAction {
    if (heavy) return 'dive';
    return Math.random() < 0.5 ? 'swipe' : 'gore';
  }

  private build(): void {
    const M = this.mats;
    const marble = M.make(0xece6d6, { rough: 0.55, metal: 0.05 });
    const marbleShade = M.make(0xc9bfa6, { rough: 0.6 });
    const gold = M.make(0xe6b43a, { rough: 0.26, metal: 0.9, emissive: 0xffb020, ei: 0.08 });
    const goldDark = M.make(0xa8761c, { rough: 0.35, metal: 0.8 });
    const feather = M.make(0xf4d77a, { rough: 0.35, metal: 0.6, side: THREE.DoubleSide, emissive: 0xffc040, ei: 0.12 });
    const beakMat = M.make(0xffc43a, { rough: 0.3, metal: 0.4 });
    const dark = M.make(0x3a2c18, { rough: 0.6 });
    this.eyeMat = M.glow(0xff7a1a, 1.9);
    this.sunMat = M.glow(0xffd24a, 1.7);
    this.haloMat = M.glow(0xffe28a, 1.3);
    const b = this.body;

    // ---- lion body: marble with gilded plates ----
    mesh(b, G.sphere(14), marble, [0, 2.95, -0.15], [1.15, 1.0, 1.95], [0, 0, 0], true);
    mesh(b, G.sphere(12), marble, [0, 2.9, -1.55], [1.12, 1.05, 1.15], [0, 0, 0], true);
    mesh(b, G.sphere(12), marble, [0, 3.25, 1.15], [1.2, 1.2, 1.1], [0, 0, 0], true);
    mesh(b, G.sphere(10), marbleShade, [0, 2.4, 0.2], [0.8, 0.4, 1.9]);
    // gilded chest plate with a sun disc; back plates
    mesh(b, G.sphere(10), gold, [0, 3.1, 1.75], [0.95, 0.9, 0.34], [0.1, 0, 0]);
    mesh(b, G.mast(0.42, 0.42, 0.1, 18), this.sunMat, [0, 3.2, 2.05], 1, [Math.PI / 2, 0, 0]);
    const rays: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      rays.push(coneAt([Math.cos(a) * 0.5, 3.2 + Math.sin(a) * 0.5, 2.06], [Math.cos(a), Math.sin(a), 0.1], 0.07, 0.28, 4));
    }
    mesh(b, mergeGeos(rays), gold, [0, 0, 0], 1);
    for (let i = 0; i < 4; i++) mesh(b, G.sphere(9), gold, [0, 3.9 - i * 0.05, 1.1 - i * 0.7], [0.75, 0.16, 0.45], [0.1 * i - 0.1, 0, 0]);
    for (const sx of [-1, 1]) mesh(b, G.sphere(9), gold, [sx * 1.0, 3.5, 0.6], [0.34, 0.36, 0.7]);

    // ---- neck + eagle head ----
    this.neck = new SkinChain(1.7, 4, (t) => 0.62 - 0.22 * t, marble, { sides: 9 });
    this.neck.group.position.set(0, 3.5, 1.75);
    this.neck.group.rotation.x = 0.55;
    b.add(this.neck.group);
    // mane of gilded feathers around the neck base
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const f = spike(this.neck.group, gold, [Math.cos(a) * 0.55, 0.15, Math.sin(a) * 0.55], [Math.cos(a) * 1.0, -0.15, Math.sin(a) * 1.0 + 0.2], 0.16, 1.1, 4);
      f.userData.a = a;
      this.ruff.push(f);
    }
    const head = this.headGroup;
    head.rotation.x = -Math.PI / 2;
    this.neck.attachTip(head);
    mesh(head, G.sphere(12), marble, [0, 0, 0.1], [0.55, 0.52, 0.66], [0, 0, 0], true);
    mesh(head, G.sphere(9), marbleShade, [0, 0.0, -0.18], [0.5, 0.45, 0.4]);
    for (const sx of [-1, 1]) {
      mesh(head, G.sphere(8), dark, [sx * 0.36, 0.14, 0.34], 0.15);
      mesh(head, G.sphere(7), this.eyeMat, [sx * 0.38, 0.15, 0.4], [0.09, 0.1, 0.07]);
      mesh(head, G.box(), gold, [sx * 0.36, 0.3, 0.42], [0.28, 0.07, 0.4], [0.25, sx * -0.3, sx * 0.3]);
    }
    // the hooked beak: upper bill curving down, lower bill, cere
    mesh(head, hornGeometry(0.95, 0.31, 1.15, 7, 5), beakMat, [0, 0.05, 0.58], 1, [Math.PI * 0.46, 0, 0]);
    mesh(head, G.sphere(7), goldDark, [0, 0.1, 0.64], [0.2, 0.12, 0.14]);
    this.beakLow.position.set(0, -0.14, 0.5);
    head.add(this.beakLow);
    mesh(this.beakLow, hornGeometry(0.62, 0.2, 0.5, 6, 4), beakMat, [0, 0, 0], 1, [Math.PI * 0.48, 0, 0]);
    // crest + ear-feathers + halo
    const crest: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) crest.push(coneAt([(i - 2.5) * 0.1, 0.4, -0.05 - Math.abs(i - 2.5) * 0.06], [(i - 2.5) * 0.15, 1, -0.5], 0.07, 0.7 - Math.abs(i - 2.5) * 0.08, 4));
    mesh(head, mergeGeos(crest), gold, [0, 0, 0], 1);
    this.halo = mesh(head, new THREE.TorusGeometry(1.0, 0.045, 12, 56), this.haloMat, [0, 0.1, -0.7], 1, [0.2, 0, 0]);

    // ---- tail: lion's tuft ----
    this.tail = new SkinChain(3.6, 6, (t) => 0.3 - 0.14 * t, marble, { sides: 7 });
    this.tail.group.position.set(0, 3.0, -2.55);
    this.tail.group.rotation.x = -Math.PI / 2;
    b.add(this.tail.group);
    const tuft = grp(b);
    this.tail.attachTip(tuft);
    for (let i = 0; i < 6; i++) spike(tuft, gold, [0, 0.05, 0], [Math.sin(i * 1.05) * 0.8, 0.6, Math.cos(i * 1.05) * 0.8 - 0.2], 0.12, 0.7, 4);

    // ---- legs: taloned forelegs, paws behind ----
    for (const [z, y, l1, l2, r, talon] of [
      [1.2, 2.55, 1.3, 1.25, [0.5, 0.38, 0.26], true],
      [-1.5, 2.55, 1.4, 1.3, [0.62, 0.44, 0.3], false],
    ] as [number, number, number, number, [number, number, number], boolean][]) {
      for (const sx of [1, -1]) {
        const leg = new Limb(b, [sx * 1.0, y, z], l1, l2, r, { skin: marble }, { sides: 8 });
        mesh(leg.foot, G.sphere(8), talon ? gold : marbleShade, [0, 0.1, 0.25], [0.46, 0.2, 0.7], [0, 0, 0], true);
        for (let k = -1; k <= 1; k++) spike(leg.foot, talon ? gold : beakMat, [k * 0.17, 0.08, 0.6], [k * 0.12, -0.3, 1], 0.08, talon ? 0.52 : 0.36, 4);
        mesh(leg.knee, G.mast(r[1] * 1.12, r[1] * 1.12, 0.14, 9), gold, [0, 0.0, 0], 1);
        this.legs.push(leg);
      }
    }

    // ---- wings of beaten gold ----
    for (const sx of [1, -1] as const) {
      this.wings.push(new Wing(b, [sx * 1.05, 3.85, 0.45], sx, { span: 8.4, chord: 3.6, arm: gold, skin: feather, kind: 'feather', feathers: 10, thick: 0.18 }));
    }
  }

  protected pose(c: Ch): void {
    const t = c.t;
    const dive = c.kind === 'dive';
    const swipe = c.kind === 'swipe';
    const gore = c.kind === 'gore';
    // ---- legs ----
    trot(this.legs, c, { amp: [0.55, 0.45], bend: [0.7, 0.85], base: [0.0, 0.0], splay: 0.06 + 0.3 * c.die, crouch: 0.28 * c.drop + 1.0 * c.die + (dive ? 0.5 * c.wind : 0) });
    if (c.rise > 0.01 || (dive && c.strike > 0.01)) {
      const up = c.rise * 1.7;
      for (let i = 0; i < 2; i++) this.legs[i].set(0.4 + up - (dive ? 1.3 * c.strike : 0), 0.9 * c.rise + 0.2, (i === 0 ? 1 : -1) * 0.14);
      for (let i = 2; i < 4; i++) this.legs[i].set(0.0, 0.5 * c.rise, 0.05);
    }
    if (swipe) {
      const k = Math.max(c.wind, c.strike);
      this.legs[1].set(0.5 * k + 1.1 * c.strike, 0.9 * k, -0.15 - 0.2 * c.sweep);
      this.legs[0].set(0.1 * k, 0.3 * k, 0.1);
    }
    // ---- neck + head ----
    const N = this.neck.bones.length;
    for (let i = 0; i < N; i++) {
      const f = i / (N - 1);
      let p = i < 2 ? -0.14 : 0.2;
      p += 0.04 * Math.sin(t * 1.4 - i * 0.7);
      p += (gore ? 0.46 : 0.18) * c.strike * (0.5 + f) - 0.2 * c.wind;
      p += -0.18 * c.roar * (i < 2 ? 1 : -0.6) + 0.3 * c.die * (0.4 + f) + (dive ? 0.25 * c.strike : 0);
      this.neck.bones[i].rotation.set(p, 0.08 * wob(t, 0.9, i) * (1 - c.die) + 0.14 * c.sweep * f, 0);
    }
    this.beakLow.rotation.x = 0.04 + 0.65 * c.jaw + 0.25 * c.recoil + 0.3 * c.die;
    for (let i = 0; i < this.ruff.length; i++) {
      const f = this.ruff[i];
      f.rotation.x = 0.05 * Math.sin(t * 2 + i) + 0.15 * c.roar * Math.sin(t * 20 + i);
    }
    this.halo.rotation.z += 0.02 + 0.1 * c.roar;
    // ---- tail ----
    for (let i = 0; i < this.tail.bones.length; i++) {
      const f = i / (this.tail.bones.length - 1);
      this.tail.bones[i].rotation.set(0.1 + 0.05 * Math.sin(t * 1.5 - i * 0.7) + 0.1 * c.wind * f + 0.08 * c.die, 0, Math.sin(t * 1.3 - i * 0.6) * 0.1 + (swipe ? c.sweep * 0.12 * f : 0));
    }
    // ---- wings ----
    const open = Math.min(1, 0.05 + 0.5 * c.spread + 0.45 * c.roar + (dive ? 0.95 : 0) + 0.4 * c.die + (swipe ? 0.5 * Math.max(c.wind, c.strike) : 0));
    const flap = Math.sin(t * 2.2) * 0.04 + c.flap * Math.sin(t * 13) * 0.55 + 0.28 * c.roar;
    for (let i = 0; i < 2; i++) this.wings[i].set(open, flap + (dive ? 0.8 * c.wind - 0.9 * c.strike : 0), 0.08 * c.walk, 1.1 * c.die);
    // ---- light ----
    const glow = (0.75 + 0.25 * Math.sin(t * 2.5) + 0.8 * c.roar + 0.5 * c.strike + 0.4 * c.wind) * (1 - c.die);
    this.eyeMat.color.setRGB(1.7 * glow, 0.75 * glow, 0.1 * glow);
    this.sunMat.color.setRGB(1.6 * glow, 1.3 * glow, 0.35 * glow);
    this.haloMat.color.setRGB(1.4 * glow, 1.15 * glow, 0.5 * glow);
    this.applyBody(c, 0, -1.5, { diePitch: 0.06, sink: 1.0, rollDie: 0.2 });
    this.body.position.y += 0.05 * Math.abs(Math.cos(c.phase)) * c.walk;
    void lerp;
  }
}
