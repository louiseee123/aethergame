// 5 · Amethyst Skycrag — ZEPHYRAX, the CRYSTAL WYVERN: a storm-wyrm grown over with living amethyst, wings of cut crystal, orbiting shards.
import * as THREE from 'three';
import type { CreatureAction } from '../creature/QuadrupedAnimator';
import { MonsterBase, type Ch } from './MonsterBase';
import { G, Limb, SkinChain, Wing, coneAt, grp, hornGeometry, lerp, mergeGeos, mesh, spike, wob } from './MonsterKit';

export class CrystalWyvern extends MonsterBase {
  readonly species = 'wyvern';
  protected readonly H = 6.8;
  protected readonly R = 4.4;
  readonly timeScale = 1.2;

  private readonly legs: Limb[] = [];
  private readonly arms: { sh: THREE.Group; el: THREE.Group }[] = [];
  private readonly wings: Wing[] = [];
  private neck!: SkinChain;
  private tail!: SkinChain;
  private readonly jaw = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly shards: THREE.Mesh[] = [];
  private eyeMat!: THREE.MeshBasicMaterial;
  private coreMat!: THREE.MeshBasicMaterial;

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
    const hide = M.make(0x4a3d78, { rough: 0.7, metal: 0.1 });
    const hideLight = M.make(0x8a78c8, { rough: 0.6 });
    const crystal = M.make(0xb26cff, { rough: 0.18, metal: 0.15, emissive: 0x9a40ff, ei: 0.55 });
    const crystalPale = M.make(0xe4c8ff, { rough: 0.15, emissive: 0xc890ff, ei: 0.4 });
    const wingSkin = M.make(0xa070ff, { rough: 0.2, side: THREE.DoubleSide, emissive: 0x8a50ff, ei: 0.55, opacity: 0.74, flat: false });
    const bone = M.make(0xf0e6ff, { rough: 0.5 });
    this.eyeMat = M.glow(0x70fff0, 1.9);
    this.coreMat = M.glow(0xd8a8ff, 1.5);
    const b = this.body;

    // ---- torso (hunched, leaning into the chest) ----
    b.add(this.torso);
    const T = this.torso;
    mesh(T, G.sphere(14), hide, [0, 3.2, -0.2], [1.05, 1.0, 1.75], [0, 0, 0], true);
    mesh(T, G.sphere(12), hide, [0, 3.35, 1.1], [1.0, 1.05, 1.0]);
    mesh(T, G.sphere(12), hide, [0, 3.05, -1.55], [0.85, 0.8, 1.0]);
    mesh(T, G.sphere(10), hideLight, [0, 2.65, 0.3], [0.7, 0.4, 1.7]);
    mesh(T, G.sphere(9), this.coreMat, [0, 3.2, 1.95], [0.32, 0.38, 0.18]);
    // crystal outcrops on the spine, shoulders and flanks (two merged meshes)
    const big: THREE.BufferGeometry[] = [];
    const small: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 7; i++) {
      const z = 1.7 - i * 0.55;
      big.push(coneAt([0, 3.95 - Math.abs(z) * 0.04, z], [0.0, 1, -0.45], 0.2, 0.75 + 0.25 * Math.sin((i / 6) * Math.PI), 5));
      small.push(coneAt([0.35, 3.85, z + 0.1], [0.7, 1, -0.2], 0.1, 0.42, 5));
      small.push(coneAt([-0.35, 3.85, z + 0.1], [-0.7, 1, -0.2], 0.1, 0.42, 5));
    }
    for (const sx of [-1, 1]) {
      big.push(coneAt([sx * 0.95, 3.75, 0.9], [sx * 0.8, 1, 0.2], 0.24, 1.0, 5));
      big.push(coneAt([sx * 0.9, 3.6, 0.5], [sx * 1.0, 0.7, -0.3], 0.18, 0.8, 5));
      small.push(coneAt([sx * 1.0, 3.2, -0.6], [sx * 1.0, 0.4, -0.5], 0.14, 0.6, 5));
    }
    mesh(T, mergeGeos(big), crystal, [0, 0, 0], 1);
    mesh(T, mergeGeos(small), crystalPale, [0, 0, 0], 1);

    // ---- neck + head ----
    this.neck = new SkinChain(3.3, 6, (t) => 0.5 - 0.22 * t, hide, { sides: 9 });
    this.neck.group.position.set(0, 3.6, 1.65);
    this.neck.group.rotation.x = 0.55;
    T.add(this.neck.group);
    const head = this.headGroup;
    head.rotation.x = -Math.PI / 2;
    this.neck.attachTip(head);
    mesh(head, G.sphere(12), hide, [0, 0, 0.1], [0.5, 0.44, 0.78], [0, 0, 0], true);
    mesh(head, G.sphere(9), hideLight, [0, -0.04, 0.82], [0.32, 0.26, 0.6]);
    for (const sx of [-1, 1]) {
      mesh(head, G.sphere(8), this.eyeMat, [sx * 0.34, 0.2, 0.36], [0.1, 0.09, 0.14]);
      mesh(head, G.box(), hide, [sx * 0.32, 0.33, 0.38], [0.28, 0.07, 0.34], [0.2, sx * -0.35, sx * 0.25]);
      mesh(head, hornGeometry(1.5, 0.13, -0.8, 5, 5), crystalPale, [sx * 0.24, 0.3, -0.05], 1, [0.2, sx * 0.25, sx * 0.3]);
    }
    // crystal crown
    const crown: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) crown.push(coneAt([(i - 2) * 0.13, 0.4, -0.05 - Math.abs(i - 2) * 0.1], [(i - 2) * 0.2, 1, -0.4], 0.09, 0.55 - Math.abs(i - 2) * 0.1, 5));
    mesh(head, mergeGeos(crown), crystal, [0, 0, 0], 1);
    const up: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) for (const sx of [-1, 1]) up.push(coneAt([sx * 0.2, -0.14, 0.4 + i * 0.16], [0, -1, 0.2], 0.045, 0.3, 4));
    mesh(head, mergeGeos(up), bone, [0, 0, 0], 1);
    this.jaw.position.set(0, -0.18, 0.3);
    head.add(this.jaw);
    mesh(this.jaw, G.sphere(9), hideLight, [0, -0.07, 0.48], [0.3, 0.12, 0.84]);
    const lo: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) lo.push(coneAt([sx * 0.18, 0.0, 0.25 + i * 0.18], [0, 1, 0.1], 0.04, 0.26, 4));
    mesh(this.jaw, mergeGeos(lo), bone, [0, 0, 0], 1);
    mesh(this.jaw, G.sphere(7), this.coreMat, [0, 0.0, 0.5], [0.2, 0.04, 0.55]);

    // ---- tail with a crystal blade ----
    this.tail = new SkinChain(5.6, 8, (t) => 0.62 - 0.5 * t, hide, { sides: 8 });
    this.tail.group.position.set(0, 3.05, -2.1);
    this.tail.group.rotation.x = -Math.PI / 2;
    T.add(this.tail.group);
    const blade = grp(T);
    this.tail.attachTip(blade);
    mesh(blade, G.oct(), crystal, [0, 0.55, 0], [0.34, 0.95, 0.12]);
    mesh(blade, G.oct(), crystalPale, [0, 0.45, 0.0], [0.17, 0.7, 0.18]);
    for (let i = 2; i < 8; i += 2) {
      const s = new THREE.Mesh(G.cone(4), crystal);
      s.scale.set(0.1, 0.4, 0.1);
      s.position.set(0, 0, -0.4 + i * 0.03);
      s.rotation.x = -Math.PI / 2 - 0.35;
      this.tail.attachAt(i, s);
    }

    // ---- hind legs (bipedal stance) ----
    for (const sx of [1, -1]) {
      const leg = new Limb(b, [sx * 0.95, 3.0, -0.55], 1.55, 1.5, [0.62, 0.42, 0.3], { skin: hide }, { sides: 8 });
      mesh(leg.foot, G.sphere(8), hideLight, [0, 0.1, 0.3], [0.5, 0.2, 0.8], [0, 0, 0], true);
      for (let k = -1; k <= 1; k++) spike(leg.foot, crystalPale, [k * 0.2, 0.08, 0.7], [k * 0.12, -0.2, 1], 0.08, 0.5, 4);
      spike(leg.foot, crystalPale, [0, 0.2, -0.25], [0, 0.2, -1], 0.07, 0.35, 4);
      mesh(leg.hip, G.sphere(8), crystal, [sx * 0.3, 0.1, -0.1], 0.2);
      this.legs.push(leg);
    }
    // small clawed fore-arms
    for (const sx of [1, -1]) {
      const sh = grp(T, [sx * 0.75, 3.0, 1.55]);
      sh.rotation.order = 'YXZ';
      mesh(sh, G.taper(0.26, 0.2, 0.9, 6), hide, [0, 0, 0], 1);
      const el = grp(sh, [0, -0.9, 0]);
      mesh(el, G.taper(0.2, 0.17, 0.85, 6), hide, [0, 0, 0], 1);
      for (let k = -1; k <= 1; k++) spike(el, bone, [k * 0.09, -0.85, 0.04], [k * 0.1, -1, 0.5], 0.05, 0.34, 4);
      this.arms.push({ sh, el });
    }

    // ---- crystal wings ----
    for (const sx of [1, -1] as const) {
      this.wings.push(new Wing(T, [sx * 0.95, 3.85, 0.55], sx, { span: 8.2, chord: 3.6, arm: crystal, skin: wingSkin, kind: 'bat', thick: 0.19 }));
    }

    // ---- orbiting shards ----
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Mesh(G.oct(), i % 2 ? crystal : crystalPale);
      s.scale.set(0.2, 0.42, 0.2);
      b.add(s);
      this.shards.push(s);
    }
  }

  protected pose(c: Ch): void {
    const t = c.t;
    const dive = c.kind === 'dive';
    const swipe = c.kind === 'swipe';
    // ---- legs: long bipedal stride ----
    for (let i = 0; i < 2; i++) {
      const ph = c.phase + (i === 0 ? 0 : Math.PI);
      const sw = Math.sin(ph) * 0.5 * Math.min(1, c.walk * 1.2);
      const lift = Math.max(0, Math.cos(ph)) * Math.min(1, c.walk * 1.2);
      const crouch = 0.28 + 0.5 * c.drop + 0.7 * c.wind * (dive ? 1 : 0) + 1.0 * c.die;
      this.legs[i].set(sw - 0.12 * c.strike + (dive ? 0.5 * c.strike : 0), crouch * 0.8 + lift * 0.85 + 0.35 * c.rise, (i === 0 ? 1 : -1) * (0.06 + 0.3 * c.die));
      this.legs[i].foot.rotation.x = -sw * 0.5 + 0.1 * lift;
    }
    // torso leans forward over the legs
    this.torso.rotation.set(0.22 + 0.18 * c.lean * 2 - 0.12 * c.roar - 0.2 * c.rise * 0 + 0.04 * c.breath, 0.08 * Math.sin(c.phase) * c.walk, 0);
    this.torso.position.y = 0 - 0.3 * c.drop - 0.55 * c.die + 0.06 * Math.abs(Math.cos(c.phase)) * c.walk;
    // ---- neck ----
    const N = this.neck.bones.length;
    for (let i = 0; i < N; i++) {
      const f = i / (N - 1);
      let p = i < 3 ? -0.14 : 0.2;
      p += 0.04 * Math.sin(t * 1.5 - i * 0.7);
      p += (c.kind === 'gore' ? 0.22 : 0.08) * c.strike * (0.6 + f) - 0.1 * c.wind;
      p += -0.12 * c.roar * (i < 3 ? 1 : -0.6) + 0.22 * c.die * (0.4 + f) + (dive ? 0.12 * c.strike : 0);
      this.neck.bones[i].rotation.set(p, 0.05 * Math.sin(t * 0.8 + i) * (1 - c.die) + 0.1 * c.sweep * f, 0);
    }
    this.jaw.rotation.x = 0.07 + 1.0 * c.jaw + 0.3 * c.recoil + 0.35 * c.die;
    // ---- tail: whip on swipe ----
    const TN = this.tail.bones.length;
    for (let i = 0; i < TN; i++) {
      const f = i / (TN - 1);
      const lash = swipe ? c.sweep * 0.3 * (0.3 + f) : 0;
      this.tail.bones[i].rotation.set(0.05 + 0.05 * Math.sin(t * 1.4 - i * 0.6) + 0.12 * c.wind * f + 0.04 * c.die, 0, Math.sin(t * 1.2 - i * 0.55) * 0.08 + lash);
    }
    // ---- arms ----
    for (let i = 0; i < 2; i++) {
      const sg = i === 0 ? 1 : -1;
      const A = this.arms[i];
      const claw = swipe ? Math.max(c.wind, c.strike) : 0;
      A.sh.rotation.set(-0.5 - 1.3 * claw - 0.9 * c.roar + 0.5 * c.strike * (swipe ? 1 : 0) + 0.4 * c.die + 0.08 * Math.sin(t * 1.3 + i), (swipe ? -sg * c.sweep * 0.9 : 0), sg * (0.15 + 0.4 * c.roar));
      A.el.rotation.set(-0.7 - 0.4 * claw, 0, 0);
    }
    // ---- wings ----
    const open = Math.min(1, 0.05 + 0.5 * c.spread + 0.35 * c.roar + (dive ? 0.95 : 0) + 0.45 * c.die + (swipe ? 0.5 * c.strike : 0));
    const flap = Math.sin(t * 2.4) * 0.04 + c.flap * Math.sin(t * 15) * 0.55 + 0.25 * c.roar;
    for (let i = 0; i < 2; i++) this.wings[i].set(open, flap + (dive ? 0.7 * c.wind - 0.8 * c.strike : 0), 0.1 * c.walk, 1.2 * c.die);
    // ---- glow + shards ----
    const glow = (0.75 + 0.25 * Math.sin(t * 2.5) + 0.7 * c.roar + 0.4 * c.strike) * (1 - c.die);
    this.eyeMat.color.setRGB(0.4 * glow, 1.7 * glow, 1.6 * glow);
    this.coreMat.color.setRGB(1.3 * glow, 0.7 * glow, 1.7 * glow);
    for (let i = 0; i < this.shards.length; i++) {
      const s = this.shards[i];
      const a = t * (0.8 + 1.2 * c.roar + 0.6 * c.wind) + (i / this.shards.length) * Math.PI * 2;
      const r = 2.6 + 0.4 * Math.sin(t + i) - 1.8 * c.die;
      s.position.set(Math.cos(a) * r, 3.7 + Math.sin(t * 1.3 + i * 2) * 0.6 - 2.2 * c.die, Math.sin(a) * r);
      s.rotation.set(t * 1.7 + i, a, 0.4);
    }
    this.applyBody(c, 0, -0.55, { diePitch: 0.06, sink: 1.0, rollDie: 0.22 });
    void lerp;
    void wob;
  }
}
