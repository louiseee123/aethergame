// 4 · Bioluminescent Mire — MYCELORD, the FUNGAL HYDRA: three toad-headed necks rising from a mushroom-capped mass of root and spore.
import * as THREE from 'three';
import type { CreatureAction } from '../creature/QuadrupedAnimator';
import { MonsterBase, type Ch } from './MonsterBase';
import { G, Limb, SkinChain, coneAt, grp, lerp, mergeGeos, mesh, spike, trot, wob } from './MonsterKit';

interface Neck {
  chain: SkinChain;
  jaw: THREE.Group;
  head: THREE.Group;
  idx: number; // 0 = left (+X), 1 = centre, 2 = right
}

export class FungalHydra extends MonsterBase {
  readonly species = 'hydra';
  protected readonly H = 7.2;
  protected readonly R = 3.8;
  readonly timeScale = 1.1;

  private readonly legs: Limb[] = [];
  private readonly necks: Neck[] = [];
  private tail!: SkinChain;
  private readonly spores: THREE.Mesh[] = [];
  private readonly cap = new THREE.Group();
  private glowMat!: THREE.MeshBasicMaterial;
  private eyeMat!: THREE.MeshBasicMaterial;
  private sporeMat!: THREE.MeshBasicMaterial;

  constructor(S = 1) {
    super(S);
    this.build();
  }

  attackAction(heavy: boolean): CreatureAction {
    if (heavy) return 'slam';
    return Math.random() < 0.55 ? 'gore' : 'swipe';
  }

  private build(): void {
    const M = this.mats;
    const skin = M.make(0x4f7a56, { rough: 0.8, emissive: 0x2fffb0, ei: 0.08 });
    const skinDark = M.make(0x2f4b3a, { rough: 0.85 });
    const belly = M.make(0xa8c98a, { rough: 0.8 });
    const capMat = M.make(0x8a3aa8, { rough: 0.6, emissive: 0xb040ff, ei: 0.25 });
    const capUnder = M.make(0xd8b0e8, { rough: 0.8 });
    const root = M.make(0x6a5236, { rough: 0.95 });
    const shroomStem = M.make(0xe8e0c8, { rough: 0.8 });
    const shroomCap = M.make(0x30e0c0, { rough: 0.5, emissive: 0x20ffd0, ei: 0.55 });
    const tooth = M.make(0xf0ecd0, { rough: 0.6 });
    this.glowMat = M.glow(0x40ffd0, 1.5);
    this.eyeMat = M.glow(0xd8ff4a, 1.8);
    this.sporeMat = M.glow(0x7affd8, 1.3);
    const b = this.body;

    // ---- body mass ----
    mesh(b, G.sphere(14), skin, [0, 1.95, 0], [1.9, 1.35, 2.35], [0, 0, 0], true);
    mesh(b, G.sphere(10), belly, [0, 1.25, 0.1], [1.3, 0.5, 1.9]);
    mesh(b, G.sphere(12), skinDark, [0, 2.15, -1.55], [1.2, 0.95, 1.1]);
    // the cap on its back
    this.cap.position.set(0, 3.05, -0.4);
    b.add(this.cap);
    mesh(this.cap, G.sphere(16), capMat, [0, 0, 0], [2.7, 0.85, 2.7], [0, 0, 0], true);
    mesh(this.cap, G.sphere(12), capUnder, [0, -0.3, 0], [2.45, 0.35, 2.45]);
    const spots: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4;
      const r = 0.45 + (i % 4) * 0.5;
      const y = 0.82 * Math.sqrt(Math.max(0.05, 1 - (r / 2.7) ** 2));
      const s = new THREE.SphereGeometry(0.2 + (i % 3) * 0.07, 20, 14);
      s.scale(1, 0.4, 1);
      s.translate(Math.cos(a) * r, y - 0.04, Math.sin(a) * r);
      spots.push(s);
    }
    mesh(this.cap, mergeGeos(spots), this.glowMat, [0, 0, 0], 1);
    // small mushrooms and roots sprouting from the flanks
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.4;
      const px = Math.cos(a) * 1.75;
      const pz = Math.sin(a) * 2.0;
      const h = 0.45 + (i % 3) * 0.2;
      mesh(b, G.mast(0.1, 0.07, h, 6), shroomStem, [px, 2.0 + Math.sin(a) * 0.2, pz], 1, [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.5]);
      mesh(b, G.sphere(8), shroomCap, [px * 1.04, 2.05 + h + Math.sin(a) * 0.2, pz * 1.04], [0.3 + (i % 2) * 0.08, 0.16, 0.3 + (i % 2) * 0.08]);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      spike(b, root, [Math.cos(a) * 1.6, 1.0, Math.sin(a) * 2.1], [Math.cos(a), -0.6, Math.sin(a)], 0.18, 0.8, 5);
    }

    // ---- legs: four stumpy root-limbs ----
    for (const z of [1.25, -1.2]) {
      for (const sx of [1, -1]) {
        const leg = new Limb(b, [sx * 1.4, 1.65, z], 0.95, 0.9, [0.5, 0.42, 0.3], { skin: skinDark }, { sides: 7 });
        mesh(leg.foot, G.sphere(8), root, [0, 0.1, 0.18], [0.62, 0.22, 0.72], [0, 0, 0], true);
        for (let k = -1; k <= 1; k++) spike(leg.foot, root, [k * 0.22, 0.06, 0.5], [k * 0.2, -0.15, 1], 0.1, 0.42, 4);
        this.legs.push(leg);
      }
    }

    // ---- tail with a glowing bulb ----
    this.tail = new SkinChain(3.4, 6, (t) => 0.55 - 0.38 * t, skinDark, { sides: 8 });
    this.tail.group.position.set(0, 2.0, -2.35);
    this.tail.group.rotation.x = -Math.PI / 2;
    b.add(this.tail.group);
    const bulb = grp(b);
    this.tail.attachTip(bulb);
    mesh(bulb, G.sphere(9), shroomCap, [0, 0.1, 0], 0.36);
    mesh(bulb, G.sphere(7), this.glowMat, [0, 0.12, 0.0], 0.2);

    // ---- three necks ----
    const mkHead = (parent: THREE.Object3D, big: number): { jaw: THREE.Group } => {
      mesh(parent, G.sphere(12), skin, [0, 0.0, 0.12], [0.5 * big, 0.42 * big, 0.7 * big], [0, 0, 0], true);
      mesh(parent, G.sphere(9), skin, [0, -0.02, 0.72 * big], [0.4 * big, 0.28 * big, 0.5 * big]);
      for (const sx of [-1, 1]) {
        mesh(parent, G.sphere(8), skinDark, [sx * 0.34 * big, 0.28 * big, 0.28 * big], 0.17 * big);
        mesh(parent, G.sphere(7), this.eyeMat, [sx * 0.36 * big, 0.3 * big, 0.36 * big], 0.1 * big);
        mesh(parent, G.sphere(6), skinDark, [sx * 0.14 * big, 0.08 * big, 1.05 * big], 0.05 * big);
      }
      // a little glowing cap grown on the crown
      mesh(parent, G.sphere(9), capMat, [0, 0.42 * big, -0.02], [0.52 * big, 0.2 * big, 0.52 * big]);
      mesh(parent, G.sphere(6), this.glowMat, [0, 0.55 * big, 0.0], [0.14 * big, 0.06 * big, 0.14 * big]);
      const jaw = grp(parent, [0, -0.16 * big, 0.2 * big]);
      mesh(jaw, G.sphere(9), belly, [0, -0.07 * big, 0.45 * big], [0.38 * big, 0.14 * big, 0.78 * big]);
      mesh(jaw, G.sphere(8), this.glowMat, [0, 0.0, 0.45 * big], [0.26 * big, 0.04 * big, 0.6 * big]);
      const lo: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) lo.push(coneAt([sx * 0.2 * big, 0.0, (0.2 + i * 0.18) * big], [0, 1, 0.1], 0.04 * big, 0.26 * big, 4));
      mesh(jaw, mergeGeos(lo), tooth, [0, 0, 0], 1);
      const up: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) up.push(coneAt([sx * 0.24 * big, -0.14 * big, (0.35 + i * 0.16) * big], [0, -1, 0.1], 0.04 * big, 0.26 * big, 4));
      mesh(parent, mergeGeos(up), tooth, [0, 0, 0], 1);
      return { jaw };
    };
    const bases: [number, number, number][] = [
      [0.9, 2.5, 1.5],
      [0, 2.85, 1.75],
      [-0.9, 2.5, 1.5],
    ];
    for (let k = 0; k < 3; k++) {
      const len = k === 1 ? 4.9 : 4.3;
      const chain = new SkinChain(len, 7, (t) => 0.58 - 0.26 * t - (k === 1 ? 0 : 0.04), skin, { sides: 8 });
      chain.group.position.set(...bases[k]);
      b.add(chain.group);
      // glowing warts along the neck
      for (let i = 1; i < 7; i += 2) {
        const w = new THREE.Mesh(G.sphere(6), this.glowMat);
        w.scale.setScalar(0.1);
        w.position.set(0, 0, 0.5 - i * 0.04);
        chain.attachAt(i, w);
        const w2 = w.clone();
        w2.position.x = 0.35 - i * 0.03;
        chain.attachAt(i, w2);
      }
      const head = k === 1 ? this.headGroup : new THREE.Group();
      head.rotation.x = -Math.PI / 2;
      chain.attachTip(head);
      const { jaw } = mkHead(head, k === 1 ? 1.2 : 1.0);
      this.necks.push({ chain, jaw, head, idx: k });
    }

    // ---- drifting spores ----
    for (let i = 0; i < 9; i++) {
      const s = new THREE.Mesh(G.sphere(6), this.sporeMat);
      s.scale.setScalar(0.07 + (i % 3) * 0.03);
      b.add(s);
      this.spores.push(s);
    }
  }

  protected pose(c: Ch): void {
    const t = c.t;
    // ---- legs ----
    trot(this.legs, c, { amp: [0.34, 0.3], bend: [0.6, 0.65], base: [0.0, 0.0], splay: 0.12 + 0.35 * c.die, crouch: 0.2 * c.drop + 0.8 * c.die + 0.15 * c.rise });
    // ---- necks ----
    for (const N of this.necks) {
      const k = N.idx;
      const centre = k === 1 ? 1 : 0;
      const lead = centre ? 1 : 0.7;
      // which heads take part in this attack
      let strike = c.strike * lead;
      let wind = c.wind;
      if (c.kind === 'gore') {
        strike = c.strike * (centre ? 1 : 0.35);
        wind = c.wind * (centre ? 1 : 0.5);
      }
      if (c.kind === 'swipe') {
        strike = c.strike * (centre ? 0.4 : 1);
      }
      const nb = N.chain.bones.length;
      const side = (k - 1) * -1; // +1 left, -1 right
      for (let i = 0; i < nb; i++) {
        const f = i / (nb - 1);
        let p = i < 3 ? -0.06 : 0.2;
        p += 0.05 * Math.sin(t * 1.2 + k * 2.1 - i * 0.7) + 0.02 * wob(t, 1.7, k * 3);
        p += (0.2 * strike - 0.12 * wind) * (0.5 + f);
        p -= 0.16 * c.roar * (i < 3 ? 1 : -0.4) + 0.1 * c.rise * (i < 3 ? 1 : 0);
        if (c.kind === 'slam') p += 0.22 * c.slam * (0.4 + f);
        p += 0.3 * c.die * (0.4 + f) + 0.05 * c.recoil * Math.sin(i + k);
        // fan the outer necks outward, more when roaring; swipes lash them across
        let yaw = side * (i === 0 ? 0.32 : 0.04) * (1 + 0.5 * c.roar);
        yaw += c.kind === 'swipe' ? side * -0.14 * c.sweep * (centre ? 0.3 : 1) * (0.5 + f) : 0;
        yaw += 0.05 * Math.sin(t * 0.9 + k * 1.7 + i * 0.5) * (1 - c.die);
        N.chain.bones[i].rotation.set(p, yaw, 0);
      }
      N.jaw.rotation.x = 0.08 + (0.85 * c.jaw + 0.4 * (c.kind === 'gore' ? strike : 0.0)) * (0.7 + 0.3 * lead) + 0.3 * c.recoil + 0.4 * c.die;
    }
    // ---- tail ----
    for (let i = 0; i < this.tail.bones.length; i++) {
      this.tail.bones[i].rotation.set(0.07 + 0.05 * Math.sin(t * 1.4 - i * 0.7) + 0.1 * c.wind * i * 0.1, 0, Math.sin(t * 1.1 - i * 0.6) * 0.1 + 0.08 * c.sweep);
    }
    // ---- cap pulses, spores drift ----
    const breathe = 1 + 0.03 * c.breath + 0.08 * c.roar - 0.12 * c.die;
    this.cap.scale.set(breathe, 1 + 0.05 * c.breath - 0.2 * c.die, breathe);
    this.cap.position.y = 3.05 - 0.5 * c.die + 0.05 * Math.sin(t * 1.3);
    const glow = (0.7 + 0.3 * Math.sin(t * 2.2) + 0.6 * c.roar + 0.35 * c.strike) * (1 - c.die);
    this.glowMat.color.setRGB(0.25 * glow, 1.5 * glow, 0.95 * glow);
    this.eyeMat.color.setRGB(1.5 * (0.5 + glow * 0.5), 1.8 * (0.5 + glow * 0.5), 0.3);
    this.sporeMat.color.setRGB(0.3 * glow, 1.2 * glow, 0.9 * glow);
    for (let i = 0; i < this.spores.length; i++) {
      const s = this.spores[i];
      const a = t * (0.35 + 0.06 * i) + i * 2.4;
      const r = 1.2 + (i % 4) * 0.45 + 1.2 * c.roar;
      const rise = (t * (0.25 + 0.03 * i) + i * 0.37) % 1;
      s.position.set(Math.cos(a) * r, 3.2 + rise * 3.2 - 1.2 * c.die, Math.sin(a) * r - 0.4);
      s.scale.setScalar((0.06 + (i % 3) * 0.03) * Math.sin(rise * Math.PI) * (1 - c.die));
    }
    // ---- body ----
    this.applyBody(c, 0, -1.2, { diePitch: 0.04, sink: 0.7, rollDie: 0.12 });
    this.body.position.y += 0.06 * Math.abs(Math.cos(c.phase)) * c.walk;
    void lerp;
  }
}
