// 2 · Frostspire — HRIMGRAV, the FROST WYRM: a glacier-scaled serpent rearing out of the snow, ice-crystal mane, breath of fog.
import * as THREE from 'three';
import type { CreatureAction } from '../creature/QuadrupedAnimator';
import { MonsterBase, type Ch } from './MonsterBase';
import { G, SkinChain, grp, hornGeometry, lerp, mergeGeos, coneAt, mesh, sstep, clamp01 } from './MonsterKit';

const N = 18;
const LEN = 13.5;

export class FrostWyrm extends MonsterBase {
  readonly species = 'wyrm';
  protected readonly H = 6.2;
  protected readonly R = 3.1;
  readonly timeScale = 1.25;

  private chain!: SkinChain;
  private readonly jaw = new THREE.Group();
  private eyeMat!: THREE.MeshBasicMaterial;
  private mist!: THREE.MeshBasicMaterial;
  private readonly fins: THREE.Mesh[] = [];

  constructor(S = 1) {
    super(S);
    this.build();
  }

  attackAction(heavy: boolean): CreatureAction {
    return heavy ? 'slam' : 'gore';
  }

  private build(): void {
    const M = this.mats;
    const ice = M.make(0xa9dcf5, { rough: 0.3, metal: 0.1, ei: 0.12, emissive: 0x6ab4ff });
    const iceDeep = M.make(0x4f86c4, { rough: 0.45, metal: 0.1 });
    const bone = M.make(0xeaf6ff, { rough: 0.5 });
    const scaleMat = M.make(0xffffff, { rough: 0.55, metal: 0.08, vertex: true });
    const fin = M.make(0x9fd8ff, { rough: 0.2, opacity: 0.72, side: THREE.DoubleSide, ei: 0.25, emissive: 0x5ab8ff });
    this.eyeMat = M.glow(0x7affff, 1.9);
    this.mist = M.glow(0xd8f4ff, 0.9);
    const b = this.body;

    // body tube: slate-blue back with plate bands, pale belly
    const back = new THREE.Color(0x3d6fb0);
    const backLight = new THREE.Color(0x5a8fd0);
    const belly = new THREE.Color(0xd6eefc);
    const tmp = new THREE.Color();
    const radius = (t: number): number => {
      const s = (x: number): number => x * x * (3 - 2 * x);
      return t < 0.6 ? lerp(0.16, 1.32, s(t / 0.6)) : lerp(1.32, 0.66, s((t - 0.6) / 0.4));
    };
    this.chain = new SkinChain(LEN, N, radius, scaleMat, {
      sides: 10,
      rings: N * 3,
      color: (t, a) => {
        const down = Math.sin(a); // chain-local +Z is world down after the group is laid along +Z
        const band = Math.floor(t * 46) % 2 ? 0.0 : 0.16;
        if (down > 0.28) return tmp.copy(belly).multiplyScalar(0.92 + 0.08 * Math.sin(t * 80));
        return tmp.copy(back).lerp(backLight, band + 0.25 * Math.max(0, -down));
      },
    });
    const g = this.chain.group;
    g.rotation.x = Math.PI / 2;
    g.position.set(0, 1.0, -8.6);
    b.add(g);

    // ice crystals riding the spine (children of the bones, so they bend with the body)
    for (let i = 1; i < N - 1; i++) {
      const t = i / N;
      const r = radius(t);
      const h = (0.45 + 0.7 * Math.sin(Math.min(1, t * 1.15) * Math.PI) * (i > 12 ? 0.9 : 1)) * 1.35;
      const s = new THREE.Mesh(G.cone(5), i % 3 === 0 ? bone : ice);
      s.scale.set(0.17 + 0.14 * r, h, 0.13 + 0.12 * r);
      s.position.set(0, 0, -r * 0.92);
      s.rotation.x = -Math.PI / 2 - 0.35; // out of the back (chain-local -Z = up), leaning backwards
      this.chain.attachAt(i, s);
      if (i % 2 === 0 && i > 3) {
        for (const sx of [-1, 1]) {
          const sp = new THREE.Mesh(G.cone(4), ice);
          sp.scale.set(0.11, 0.5, 0.11);
          sp.position.set(sx * r * 0.8, 0, -r * 0.5);
          sp.rotation.set(-Math.PI / 2 - 0.2, 0, -sx * 0.9);
          this.chain.attachAt(i, sp);
        }
      }
    }
    // translucent sail fins on the neck and mid body
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0);
    finShape.quadraticCurveTo(0.9, 0.2, 1.7, 1.9);
    finShape.quadraticCurveTo(1.0, 1.1, 0.3, 1.0);
    finShape.quadraticCurveTo(0.1, 0.5, 0, 0);
    const finGeo = new THREE.ShapeGeometry(finShape);
    for (const [i, sc] of [[13, 1.15], [10, 1.0], [7, 0.8]] as [number, number][]) {
      for (const sx of [-1, 1]) {
        const f = new THREE.Mesh(finGeo, fin);
        f.scale.set(sc * 1.3 * sx, sc * 1.3, sc * 1.3);
        f.position.set(sx * radius(i / N) * 0.7, 0, -radius(i / N) * 0.15);
        f.rotation.set(-Math.PI / 2 + 0.3, 0, 0);
        this.chain.attachAt(i, f);
        this.fins.push(f);
      }
    }

    // ---- head, riding the last bone ----
    const head = grp(b);
    head.rotation.x = -Math.PI / 2;
    head.scale.setScalar(1.4);
    this.chain.attachTip(head);
    head.parent?.add(this.headGroup);
    this.headGroup.add(head);
    mesh(head, G.sphere(12), ice, [0, 0, 0.3], [0.58, 0.48, 1.0], [0, 0, 0], true);
    mesh(head, G.sphere(10), iceDeep, [0, -0.02, 1.15], [0.38, 0.3, 0.75]);
    mesh(head, G.sphere(7), bone, [0, 0.02, 1.84], [0.2, 0.17, 0.16]);
    for (const sx of [-1, 1]) {
      mesh(head, G.sphere(8), this.eyeMat, [sx * 0.37, 0.22, 0.62], [0.12, 0.09, 0.14]);
      mesh(head, G.box(), iceDeep, [sx * 0.34, 0.37, 0.64], [0.3, 0.07, 0.34], [0.2, sx * -0.3, sx * 0.2]);
      mesh(head, hornGeometry(1.7, 0.15, 0.9, 6, 5), bone, [sx * 0.28, 0.36, 0.0], 1, [-1.2, sx * 0.22, sx * 0.25]);
      mesh(head, hornGeometry(0.8, 0.09, 0.8, 5, 4), ice, [sx * 0.46, 0.12, 0.3], 1, [-0.4, sx * 0.9, sx * 0.9]);
      mesh(head, G.sphere(6), iceDeep, [sx * 0.26, 0.12, 1.6], 0.06);
    }
    // frill of three ice shards behind the skull
    for (let k = -1; k <= 1; k++) mesh(head, G.cone(5), ice, [k * 0.28, 0.25, -0.35], [0.12, 0.9, 0.1], [-1.9, 0, k * 0.5]);
    // upper teeth
    const up: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) for (const sx of [-1, 1]) up.push(coneAt([sx * (0.2 + i * 0.01), -0.2, 0.7 + i * 0.2], [0, -1, 0.15], 0.06, 0.36, 4));
    mesh(head, mergeGeos(up), bone, [0, 0, 0], 1);
    // lower jaw
    this.jaw.position.set(0, -0.2, 0.45);
    head.add(this.jaw);
    mesh(this.jaw, G.sphere(9), iceDeep, [0, -0.08, 0.5], [0.34, 0.14, 0.95]);
    const low: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) for (const sx of [-1, 1]) low.push(coneAt([sx * 0.2, 0.0, 0.25 + i * 0.22], [0, 1, 0.1], 0.055, 0.3, 4));
    mesh(this.jaw, mergeGeos(low), bone, [0, 0, 0], 1);
    mesh(this.jaw, G.sphere(7), this.mist, [0, 0.0, 0.6], [0.22, 0.05, 0.6]);
  }

  protected pose(c: Ch): void {
    const t = c.t;
    const ch = this.chain;
    const rearK = 1 + 0.35 * c.rise + 0.2 * c.roar;
    const sink = 1 - c.die;
    for (let i = 0; i <= N; i++) {
      const f = i / N;
      const lying = i < 8;
      const riseW = i >= 8 && i <= 14 ? 1 : 0;
      const topW = i >= 15 ? 1 : 0;
      // pitch (about local X: + = nose-down)
      let pitch = 0;
      pitch += riseW * -0.2 * rearK * sink;
      pitch += topW * 0.3 * sink;
      // strike: the neck unfurls toward the hero and the head drops; wind-up: it draws back in a tight S
      pitch += riseW * 0.11 * c.strike * sink - riseW * 0.05 * c.wind * sink;
      pitch += topW * (0.09 * c.strike - 0.14 * c.wind) * sink;
      if (c.kind === 'slam') pitch += (riseW * 0.07 + topW * 0.2) * c.slam;
      pitch += (riseW + topW) * 0.02 * Math.sin(t * 1.2 - i * 0.5) * sink; // breathing sway
      // death: the neck crashes down and flattens along the snow
      pitch += riseW * 0.2 * c.die * 1.0 + topW * 0.28 * c.die - (i === 8 ? 0.0 : 0);
      pitch += c.recoil * 0.07 * Math.sin(i * 1.3 + t * 40);
      // lateral: static coil in the tail, a travelling wave when it moves, a sidelong sweep for swipes
      let yaw = 0;
      if (lying && i > 0) yaw += 0.2 * (i < 7 ? 1 : 0.5) * sink;
      yaw += Math.sin(c.phase * 0.9 + i * 0.55) * (0.1 + 0.12 * c.walk) * (lying ? 1 : 0.45 * (1 - f));
      yaw += 0.04 * Math.sin(t * 0.8 + i * 0.4);
      yaw += c.dodge * (i > 4 && i < 16 ? 0.12 : 0) + c.sweep * (i > 11 ? 0.08 : 0);
      ch.bones[i].rotation.set(pitch, 0, yaw);
    }
    // head details
    this.jaw.rotation.x = 0.06 + 0.95 * c.jaw + 0.12 * c.recoil + 0.35 * c.die;
    const glow = (0.8 + 0.25 * Math.sin(t * 2.6) + 0.8 * c.roar + 0.5 * c.strike) * (1 - c.die);
    this.eyeMat.color.setRGB(0.5 * glow, 1.6 * glow, 1.7 * glow);
    this.mist.color.setRGB(0.75, 0.95, 1.0).multiplyScalar(0.35 + 1.3 * c.roar + 0.8 * c.wind);
    for (let i = 0; i < this.fins.length; i++) {
      const f = this.fins[i];
      const sx = i % 2 ? 1 : -1;
      f.rotation.z = sx * (0.12 + 0.35 * c.roar + 0.25 * c.wind + 0.08 * Math.sin(t * 1.8 + i));
    }
    // ---- body ----
    this.applyBody(c, 0, 0.0, { diePitch: 0.0, sink: 0.18, rollDie: 0.08, sway: 0.012 });
    void sstep;
    void clamp01;
  }
}
