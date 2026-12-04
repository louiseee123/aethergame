// 9 · Omega Aether Nexus — the EVENT MAW: a floating singularity with a clamshell of teeth, one enormous eye, tendrils of dark and orbiting monoliths.
import * as THREE from 'three';
import type { CreatureAction } from '../creature/QuadrupedAnimator';
import { MonsterBase, type Ch } from './MonsterBase';
import { G, SkinChain, coneAt, crackTexture, grp, lerp, mergeGeos, mesh, sstep, wob } from './MonsterKit';

const NT = 7;

export class VoidDevourer extends MonsterBase {
  readonly species = 'voidmaw';
  protected readonly H = 7.2;
  protected readonly R = 3.8;
  readonly timeScale = 1.1;

  private readonly core = new THREE.Group();
  private readonly top = new THREE.Group();
  private readonly bot = new THREE.Group();
  private readonly eye = new THREE.Group();
  private readonly ring = new THREE.Group();
  private readonly slabs: THREE.Group[] = [];
  private readonly tents: { chain: SkinChain; a: number; front: number }[] = [];
  private irisMat!: THREE.MeshBasicMaterial;
  private innerMat!: THREE.MeshBasicMaterial;
  private ringMat!: THREE.MeshBasicMaterial;
  private runeMat!: THREE.MeshBasicMaterial;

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
    const crack = crackTexture('#d946ef', 11, 1.0, 1.1);
    const voidSkin = M.make(0x150a24, { rough: 0.35, metal: 0.45, emap: crack, ei: 1.0 });
    const voidFlesh = M.make(0x24103a, { rough: 0.5, metal: 0.2 });
    const tooth = M.make(0xe8dcff, { rough: 0.35, metal: 0.2, emissive: 0xb070ff, ei: 0.2 });
    const slabMat = M.make(0x0d0a14, { rough: 0.25, metal: 0.7 });
    this.irisMat = M.glow(0xf060ff, 1.8);
    this.innerMat = M.glow(0xc030e8, 1.4);
    this.ringMat = M.glow(0xb868ff, 1.3);
    this.runeMat = M.glow(0xff70ff, 1.7);
    const sclera = M.glow(0xf6ecff, 1.0);
    const pupil = M.glow(0x050008, 1.0);
    const b = this.body;

    // ---- the clamshell core: two hemispheres, teeth on the rims, a burning throat between them ----
    this.core.position.set(0, 3.9, 0);
    b.add(this.core);
    const C = this.core;
    const topGeo = new THREE.SphereGeometry(1, 60, 24, 0, Math.PI * 2, 0, Math.PI / 2);
    const botGeo = new THREE.SphereGeometry(1, 60, 24, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    C.add(this.top, this.bot);
    mesh(this.top, topGeo, voidSkin, [0, 0, 0], [2.0, 1.75, 2.0], [0, 0, 0], true);
    mesh(this.bot, botGeo, voidSkin, [0, 0, 0], [2.0, 1.85, 2.0], [0, 0, 0], true);
    // insides
    mesh(C, G.sphere(12), this.innerMat, [0, 0, 0], [1.75, 0.08, 1.75]);
    mesh(this.bot, G.sphere(10), voidFlesh, [0, 0.02, 0.1], [1.7, 0.12, 1.7]);
    // teeth rims
    const upT: THREE.BufferGeometry[] = [];
    const loT: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 17; i++) {
      const a = (i / 17) * Math.PI * 1.55 - Math.PI * 0.775; // front arc
      const x = Math.sin(a) * 1.98;
      const z = Math.cos(a) * 1.98;
      const big = 0.5 + 0.3 * Math.cos(a * 1.7);
      upT.push(coneAt([x, -0.02, z], [-Math.sin(a) * 0.1, -1, -Math.cos(a) * 0.1], 0.12, big, 4));
      loT.push(coneAt([x * 0.99, 0.02, z * 0.99], [-Math.sin(a) * 0.1, 1, -Math.cos(a) * 0.1], 0.1, big * 0.8, 4));
    }
    mesh(this.top, mergeGeos(upT), tooth, [0, 0, 0], 1);
    mesh(this.bot, mergeGeos(loT), tooth, [0, 0, 0], 1);
    // hide the thin seam: dark glow ring
    mesh(C, new THREE.TorusGeometry(1.95, 0.05, 12, 56), this.innerMat, [0, 0, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);

    // ---- the eye on the brow ----
    this.eye.position.set(0, 1.25, 1.3);
    this.top.add(this.eye);
    mesh(this.eye, G.sphere(12), sclera, [0, 0, 0], 0.62);
    mesh(this.eye, G.sphere(10), this.irisMat, [0, 0, 0.3], [0.4, 0.4, 0.32]);
    mesh(this.eye, G.sphere(8), pupil, [0, 0, 0.5], [0.07, 0.34, 0.1]);
    mesh(this.top, G.box(), voidFlesh, [0, 1.74, 1.2], [1.4, 0.18, 0.7], [0.5, 0, 0]);
    this.headGroup.position.set(0, 1.0, 1.4);
    this.top.add(this.headGroup);

    // ---- horn-like crown of obsidian spikes ----
    const crown: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      crown.push(coneAt([Math.sin(a) * 1.2, 1.35, Math.cos(a) * 1.2 - 0.2], [Math.sin(a) * 0.55, 1, Math.cos(a) * 0.55 - 0.3], 0.16, 0.9 + (i % 3) * 0.3, 4));
    }
    mesh(this.top, mergeGeos(crown), slabMat, [0, 0, 0], 1);

    // ---- accretion ring behind the body ----
    this.ring.position.set(0, 3.9, -1.2);
    b.add(this.ring);
    mesh(this.ring, new THREE.TorusGeometry(3.1, 0.12, 12, 80), this.ringMat, [0, 0, 0], 1);
    mesh(this.ring, new THREE.TorusGeometry(2.6, 0.06, 12, 72), this.runeMat, [0, 0, 0], 1);
    const dots: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const s = new THREE.OctahedronGeometry(0.18, 0);
      s.translate(Math.cos(a) * 3.1, Math.sin(a) * 3.1, 0);
      dots.push(s);
    }
    mesh(this.ring, mergeGeos(dots), this.runeMat, [0, 0, 0], 1);

    // ---- tendrils ----
    for (let k = 0; k < NT; k++) {
      const a = (k / NT) * Math.PI * 2;
      const yaw = grp(b, [Math.sin(a) * 1.0, 3.2, Math.cos(a) * 1.0 - 0.1], [0, a, 0]);
      const tg = grp(yaw, [0, 0, 0], [2.3, 0, 0]);
      const chain = new SkinChain(5.0, 7, (t) => 0.4 - 0.34 * t, voidFlesh, { sides: 7 });
      tg.add(chain.group);
      const tip = new THREE.Mesh(G.sphere(7), this.irisMat);
      tip.scale.setScalar(0.17);
      chain.attachTip(tip);
      for (let i = 2; i < 7; i += 2) {
        const e = new THREE.Mesh(G.sphere(6), this.runeMat);
        e.scale.setScalar(0.09);
        e.position.set(0.28 - i * 0.03, 0.0, 0.0);
        chain.attachAt(i, e);
      }
      const ang = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
      this.tents.push({ chain, a, front: Math.max(0, 1 - ang / 1.4) });
    }

    // ---- orbiting monoliths ----
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      mesh(g, G.box(), slabMat, [0, 0, 0], [0.55, 1.9, 0.26], [0, 0, 0], true);
      mesh(g, G.box(), this.runeMat, [0, 0.2, 0.14], [0.1, 1.1, 0.02]);
      mesh(g, G.box(), this.runeMat, [0, -0.7, 0.14], [0.3, 0.06, 0.02]);
      b.add(g);
      this.slabs.push(g);
    }
  }

  protected pose(c: Ch): void {
    const t = c.t;
    const slam = c.kind === 'slam';
    const swipe = c.kind === 'swipe';
    const gore = c.kind === 'gore';
    // ---- float + tilt into the motion ----
    const hover = 0.55 + 0.18 * Math.sin(t * 1.3) + 0.1 * Math.sin(c.phase) * c.walk;
    this.core.position.set(0, 3.9 + hover - 2.7 * c.die * 0 - 0.4 * c.drop + 0.5 * c.rise, 0);
    this.core.rotation.set(0.1 * c.walk + 0.3 * c.strike * (gore ? 1 : 0.4) - 0.25 * c.roar - 0.15 * c.wind * (gore ? 1 : 0), (swipe ? c.sweep * 0.5 : 0) + 0.1 * Math.sin(t * 0.5), 0.04 * Math.sin(t * 0.8));
    // implode on death: spin down and shrink into a point
    const collapse = sstep(0.45, 1, c.die);
    this.core.scale.setScalar(1 - 0.92 * collapse + 0.03 * c.breath + 0.07 * c.roar);
    this.core.rotation.y += c.die * 6 * collapse;
    // ---- the clamshell ----
    const open = 0.08 + 0.55 * c.jaw + 0.18 * c.recoil + (gore ? 0.4 * c.wind : 0) + 0.25 * c.die * (1 - collapse);
    this.bot.rotation.x = 0.8 * open;
    this.top.rotation.x = -0.35 * open;
    this.eye.rotation.set(0.08 * Math.sin(t * 0.9), 0.14 * Math.sin(t * 0.6), 0);
    this.eye.scale.setScalar(1 + 0.15 * c.roar + 0.05 * Math.sin(t * 3.3) - 0.6 * c.die);
    // ---- the ring spins up with every action ----
    this.ring.position.set(0, this.core.position.y, -1.35);
    this.ring.rotation.z += (0.01 + 0.04 * c.walk + 0.12 * c.roar + 0.1 * c.wind + 0.15 * (swipe ? c.strike : 0)) * (1 - collapse);
    this.ring.rotation.y = 0.12 * Math.sin(t * 0.7);
    this.ring.scale.setScalar(1 + 0.3 * c.roar + 1.8 * collapse);
    // ---- tendrils ----
    for (let k = 0; k < NT; k++) {
      const T = this.tents[k];
      const n = T.chain.bones.length;
      const fr = T.front;
      for (let i = 0; i < n; i++) {
        const f = i / (n - 1);
        let p = 0.16 + 0.04 * Math.sin(t * 1.1 + k * 1.3 - i * 0.7) + 0.02 * wob(t, 1.6, k);
        let yaw = 0.07 * Math.sin(t * 0.8 + k * 1.9 + i * 0.5);
        p -= 0.06 * c.walk * f + 0.35 * c.roar * (0.4 + f * 0.6);
        // trailing: tendrils swing back when the body moves
        p += 0.05 * c.walk * Math.sin(c.phase + k + i * 0.4);
        if (slam) p += fr * (-0.4 * c.wind * (0.3 + f) + 0.7 * c.strike * (0.3 + f) * 1.2);
        if (swipe) yaw += fr * c.sweep * -0.4 * (0.3 + f) * (T.a > 0 ? 1 : 0.6);
        if (gore) p += fr * (-0.1 * c.wind + 0.09 * c.strike) * f;
        p += c.recoil * 0.1 * Math.sin(i * 1.4 + k) + c.die * 0.14 * (1 - collapse);
        T.chain.bones[i].rotation.set(p, yaw, 0);
      }
      T.chain.group.visible = collapse < 0.95;
    }
    // ---- monoliths orbit (and fall when it dies) ----
    for (let i = 0; i < this.slabs.length; i++) {
      const s = this.slabs[i];
      const a = t * (0.5 + 0.9 * c.roar + 0.5 * c.wind) + (i / this.slabs.length) * Math.PI * 2;
      const r = 3.4 + 0.3 * Math.sin(t * 0.9 + i) + 1.0 * c.roar - 1.2 * collapse;
      const h = 4.2 + Math.sin(t * 0.7 + i * 1.8) * 0.8 + hover * 0.5 - 3.4 * c.die;
      s.position.set(Math.cos(a) * r, Math.max(0.9, h), Math.sin(a) * r);
      s.rotation.set(0.05 * Math.sin(t + i), -a + Math.PI / 2, 0.1 * Math.sin(t * 1.3 + i));
    }
    // ---- light ----
    const glow = (0.7 + 0.3 * Math.sin(t * 2.0) + 0.9 * c.roar + 0.5 * c.strike + 0.4 * c.wind) * (1 - 0.6 * c.die);
    this.irisMat.color.setRGB(1.6 * glow, 0.4 * glow, 1.9 * glow);
    this.innerMat.color.setRGB(1.2 * glow, 0.2 * glow, 1.7 * glow);
    this.ringMat.color.setRGB(0.9 * glow, 0.45 * glow, 1.7 * glow);
    this.runeMat.color.setRGB(1.7 * glow, 0.45 * glow, 1.8 * glow);
    this.applyBody(c, 0, 0, { diePitch: 0.0, sink: 0.0, rollDie: 0.0, sway: 0 });
    void lerp;
  }
}
