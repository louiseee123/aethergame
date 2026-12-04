// 7 · Sunken Chronopolis — the BRASS KRAKEN "Nautilus Maw": a clockwork-plated abyssal horror heaving itself across the plaza on eight tentacles.
import * as THREE from 'three';
import type { CreatureAction } from '../creature/QuadrupedAnimator';
import { MonsterBase, type Ch } from './MonsterBase';
import { G, SkinChain, cogGeometry, coneAt, grp, hornGeometry, lerp, mergeGeos, mesh, sstep, wob } from './MonsterKit';

interface Tent {
  chain: SkinChain;
  a: number; // direction around the body (0 = forward, + = toward +X)
  front: number; // 0..1 how much it takes part in attacks
}

const NT = 8;

export class Kraken extends MonsterBase {
  readonly species = 'kraken';
  protected readonly H = 7.0;
  protected readonly R = 4.8;
  readonly timeScale = 1.15;

  private readonly tents: Tent[] = [];
  private readonly mantle = new THREE.Group();
  private readonly beakTop = new THREE.Group();
  private readonly beakLow = new THREE.Group();
  private readonly cogs: { o: THREE.Object3D; k: number }[] = [];
  private eyeMat!: THREE.MeshBasicMaterial;
  private pupilMat!: THREE.MeshBasicMaterial;
  private coreMat!: THREE.MeshBasicMaterial;
  private readonly eyes: THREE.Group[] = [];

  constructor(S = 1) {
    super(S);
    this.build();
  }

  attackAction(heavy: boolean): CreatureAction {
    if (heavy) return 'slam';
    return Math.random() < 0.5 ? 'swipe' : 'gore';
  }

  private build(): void {
    const M = this.mats;
    const skin = M.make(0x2f6b7a, { rough: 0.55, emissive: 0x20d0ff, ei: 0.06 });
    const skinLight = M.make(0x5bb0b8, { rough: 0.5 });
    const brass = M.make(0xc79a3b, { rough: 0.32, metal: 0.82 });
    const brassDark = M.make(0x7a5a22, { rough: 0.45, metal: 0.7 });
    const beakMat = M.make(0x2a2a30, { rough: 0.4, metal: 0.5 });
    const suck = M.make(0xe8f4ec, { rough: 0.6 });
    this.eyeMat = M.glow(0xe8fff0, 1.1);
    this.pupilMat = M.glow(0x20e0ff, 1.8);
    this.coreMat = M.glow(0x40e8ff, 1.5);
    const b = this.body;

    // ---- head / mantle ----
    this.mantle.position.set(0, 4.3, -0.4);
    b.add(this.mantle);
    const Mt = this.mantle;
    mesh(Mt, G.sphere(16), skin, [0, 0.5, -0.5], [1.75, 2.15, 1.85], [0, 0, 0], true);
    mesh(Mt, G.sphere(14), skin, [0, -0.5, 0.65], [1.55, 1.15, 1.45], [0, 0, 0], true);
    // brass plate shell over the crown (a partial sphere), riveted
    const shellGeo = new THREE.SphereGeometry(1, 60, 30, 0, Math.PI * 2, 0, Math.PI * 0.46);
    mesh(Mt, shellGeo, brass, [0, 0.98, -0.62], [1.86, 2.32, 1.98], [-0.18, 0, 0], true);
    const bands = new THREE.TorusGeometry(1, 0.045, 12, 48);
    for (let i = 0; i < 4; i++) {
      const y = 0.0 + i * 0.5;
      const r = Math.sqrt(Math.max(0.1, 1 - ((y - 0.55) / 2.2) ** 2));
      mesh(Mt, bands, brassDark, [0, y, -0.52], [1.7 * r, 1.9 * r, 1.0], [Math.PI / 2, 0, 0]);
    }
    for (const sx of [-1, 1]) {
      const cg = mesh(Mt, cogGeometry(0.78, 10, 0.12, 0.38), brass, [sx * 1.62, 0.3, -0.45], 1, [0, sx * Math.PI / 2, 0]);
      const cg2 = mesh(Mt, cogGeometry(0.4, 8, 0.12, 0.35), brassDark, [sx * 1.6, 1.05, -0.3], 1, [0, sx * Math.PI / 2, 0]);
      this.cogs.push({ o: cg, k: sx * 0.35 }, { o: cg2, k: -sx * 0.7 });
    }
    // rivets
    const rv: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const s = new THREE.SphereGeometry(0.07, 22, 14);
      s.translate(Math.cos(a) * 1.5, 1.9 - (i % 2) * 0.25, Math.sin(a) * 1.55 - 0.55);
      rv.push(s);
    }
    mesh(Mt, mergeGeos(rv), brassDark, [0, 0, 0], 1);

    // ---- face: two huge eyes, a hooked beak, a sucker ring ----
    const head = this.headGroup;
    head.position.set(0, -0.55, 1.55);
    Mt.add(head);
    for (const sx of [-1, 1]) {
      const eye = grp(head, [sx * 1.0, 0.7, -0.25]);
      mesh(eye, G.sphere(12), this.eyeMat, [0, 0, 0], [0.5, 0.46, 0.42]);
      mesh(eye, G.sphere(9), this.pupilMat, [0, 0, 0.3], [0.2, 0.34, 0.14]);
      mesh(eye, G.box(), brass, [0, 0.45, -0.05], [0.95, 0.11, 0.7], [0.15, 0, sx * 0.12]);
      this.eyes.push(eye);
    }
    mesh(head, G.sphere(10), skinLight, [0, -0.45, 0.2], [0.9, 0.62, 0.85]);
    mesh(head, new THREE.TorusGeometry(0.62, 0.11, 12, 28), suck, [0, -0.48, 0.5], [1, 1, 1], [Math.PI / 2 - 0.3, 0, 0]);
    this.beakTop.position.set(0, -0.35, 0.55);
    head.add(this.beakTop);
    mesh(this.beakTop, hornGeometry(0.95, 0.3, 1.5, 6, 5), beakMat, [0, 0.0, 0.0], 1, [Math.PI * 0.55, 0, 0]);
    this.beakLow.position.set(0, -0.62, 0.52);
    head.add(this.beakLow);
    mesh(this.beakLow, hornGeometry(0.7, 0.24, -1.2, 6, 4), beakMat, [0, 0, 0], 1, [Math.PI * 0.45, 0, 0]);
    mesh(this.beakLow, G.sphere(8), this.coreMat, [0, 0.12, 0.2], [0.34, 0.08, 0.34]);
    // a glowing mechanism in the chest
    mesh(Mt, G.sphere(10), this.coreMat, [0, 0.0, 1.4], [0.36, 0.36, 0.18]);
    mesh(Mt, cogGeometry(0.55, 9, 0.1, 0.4), brass, [0, 0.0, 1.55], 1);

    // ---- eight tentacles ----
    for (let k = 0; k < NT; k++) {
      const a = (k / NT) * Math.PI * 2;
      const tilt = grp(b, [Math.sin(a) * 1.15, 3.5, Math.cos(a) * 1.15 - 0.35], [0, a, 0]);
      const tg = grp(tilt, [0, 0, 0], [1.75, 0, 0]);
      const chain = new SkinChain(5.4, 7, (t) => 0.55 - 0.46 * t + 0.07 * Math.sin(t * 14) * (1 - t), skin, { sides: 8 });
      tg.add(chain.group);
      // suckers: little rings along the underside (chain-local +Z side after tilt points down)
      for (let i = 1; i < 7; i++) {
        const s = new THREE.Mesh(G.sphere(6), suck);
        s.scale.set(0.12 - i * 0.01, 0.12 - i * 0.01, 0.07);
        s.position.set(0, 0, 0.5 - i * 0.06);
        chain.attachAt(i, s);
      }
      // brass cuff near the base
      const cuff = new THREE.Mesh(G.mast(0.58, 0.5, 0.25, 8), brass);
      cuff.position.set(0, 0.55, 0);
      chain.attachAt(0, cuff);
      const ang = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
      this.tents.push({ chain, a, front: Math.max(0, 1 - ang / 1.3) });
    }
  }

  protected pose(c: Ch): void {
    const t = c.t;
    const slam = c.kind === 'slam';
    const swipe = c.kind === 'swipe';
    const gore = c.kind === 'gore';
    // ---- tentacles: the rear ones crawl, the front ones fight ----
    for (let k = 0; k < NT; k++) {
      const T = this.tents[k];
      const n = T.chain.bones.length;
      const ph = c.phase * 0.9 + k * 0.8;
      const crawl = Math.sin(ph) * Math.min(1, c.walk * 1.3);
      const raise = c.rise * 0.6 + c.roar * 0.9;
      const fr = T.front;
      for (let i = 0; i < n; i++) {
        const f = i / (n - 1);
        let p = 0.06 + 0.17 * (i > 0 ? 1 : 0.2) + 0.04 * Math.sin(t * 1.3 + k * 1.4 - i * 0.8);
        let yaw = 0.05 * Math.sin(t * 0.9 + k * 2.0 + i * 0.6);
        // crawl: tips reach out and pull back
        p += -0.12 * Math.max(0, crawl) * (0.5 + f) + 0.1 * Math.max(0, -crawl) * f;
        // roar: everything lifts and flares
        p -= raise * (0.2 + 0.3 * f);
        if (slam) p += fr * (-0.5 * c.wind * (0.4 + f) + 0.65 * c.strike * (0.3 + f) * 1.3);
        if (swipe) {
          p += fr * (-0.18 * Math.max(c.wind, c.strike) * (0.4 + f));
          yaw += fr * c.sweep * -0.38 * (0.3 + f) * (T.a > 0 ? 1 : 0.5);
        }
        if (gore) p += fr * (-0.12 * c.wind * f + 0.1 * c.strike * f) - (1 - fr) * 0.05 * c.strike;
        // hit: the whole nest shudders; death: they flop limp and sprawl
        p += c.recoil * 0.08 * Math.sin(i * 1.7 + k) + c.die * (0.16 + 0.1 * f);
        yaw += c.die * 0.05 * Math.sin(k * 3 + i);
        T.chain.bones[i].rotation.set(p, yaw, 0);
      }
    }
    // ---- mantle + beak + eyes ----
    const inflate = 1 + 0.03 * c.breath + 0.1 * c.roar - 0.35 * c.die;
    this.mantle.scale.set(inflate, 1 + 0.04 * c.breath - 0.4 * c.die + 0.06 * c.roar, inflate);
    this.mantle.position.y = 4.3 - 1.1 * c.die - 0.25 * c.drop + 0.1 * Math.sin(t * 1.2) + 0.1 * Math.abs(Math.sin(c.phase * 0.9)) * c.walk;
    this.mantle.rotation.set(0.06 + 0.35 * c.strike * (gore ? 1 : 0.4) - 0.3 * c.roar - 0.12 * c.wind * (gore ? 1 : 0) + 0.2 * c.die, (swipe ? c.sweep * 0.3 : 0) + 0.06 * Math.sin(t * 0.7), 0.03 * Math.sin(t * 0.9));
    const open = 0.1 + 0.7 * c.jaw + 0.25 * c.recoil + 0.4 * c.die;
    this.beakTop.rotation.x = -0.1 * open;
    this.beakLow.rotation.x = 0.5 * open;
    for (let i = 0; i < this.eyes.length; i++) {
      this.eyes[i].rotation.y = (i === 0 ? -1 : 1) * 0.1 * Math.sin(t * 0.6);
      this.eyes[i].scale.setScalar(1 + 0.12 * c.roar - 0.5 * c.die + 0.06 * Math.sin(t * 3));
    }
    for (const g of this.cogs) g.o.rotation.z += g.k * (0.4 + 3 * c.roar + 2 * c.wind + 1.2 * c.walk) * (1 - c.die) * 0.016;
    const glow = (0.75 + 0.25 * Math.sin(t * 2.3) + 0.8 * c.roar + 0.4 * c.strike) * (1 - c.die);
    this.pupilMat.color.setRGB(0.1 * glow, 1.5 * glow, 1.9 * glow);
    this.coreMat.color.setRGB(0.2 * glow, 1.5 * glow, 1.8 * glow);
    this.applyBody(c, 0, -0.3, { diePitch: 0.0, sink: 0.5, rollDie: 0.08, sway: 0.012 });
    void lerp;
    void sstep;
    void wob;
    void coneAt;
  }
}
