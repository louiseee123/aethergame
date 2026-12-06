// 0 · Oakridge — the GEARBARK COLOSSUS: an ancient oak the Foundry wound up with brass cogs and a furnace heart.
import * as THREE from 'three';
import { ImportedMonster } from './ImportedMonster';
import type { CreatureAction } from '../creature/QuadrupedAnimator';
import { MonsterBase, type Ch } from './MonsterBase';
import { G, Limb, cogGeometry, grp, hornGeometry, lerp, mesh, spike, wob } from './MonsterKit';

interface Arm {
  sh: THREE.Group;
  el: THREE.Group;
  fist: THREE.Group;
}

export class GearbarkColossus extends MonsterBase {
  readonly species = 'gearbark';
  protected readonly H = 6.3;
  protected readonly R = 2.4;

  private readonly legs: Limb[] = [];
  private readonly arms: Arm[] = [];
  private readonly cogs: { o: THREE.Object3D; k: number }[] = [];
  private readonly leaves: THREE.Mesh[] = [];
  private readonly chest = new THREE.Group();
  private readonly jaw = new THREE.Group();
  private coreMat!: THREE.MeshBasicMaterial;
  private eyeMat!: THREE.MeshBasicMaterial;
  private pelvis!: THREE.Mesh;

  constructor(S = 1, imported: 'treegolem' | 'golem' | 'Cyclops' | 'Yeti' | 'Trex' | 'Spider' | 'Cactoro' | 'MushroomKing' | 'Dragon_Evolved' = 'treegolem') {
    super(S);
    this.build();
    this.importedVisual = new ImportedMonster(this.root, this.body, imported, this.H * S);
  }

  attackAction(heavy: boolean): CreatureAction {
    return heavy ? 'slam' : 'swipe';
  }

  private build(): void {
    const M = this.mats;
    const bark = M.make(0x5d4129, { rough: 0.96 });
    const barkDark = M.make(0x3a281a, { rough: 0.98 });
    const root = M.make(0x72502f, { rough: 0.95 });
    const leaf = M.make(0x3f8c3a, { rough: 0.85 });
    const leafLight = M.make(0x74c04a, { rough: 0.8 });
    const brass = M.make(0xc79a3b, { rough: 0.34, metal: 0.78 });
    const iron = M.make(0x4a4540, { rough: 0.5, metal: 0.8 });
    this.coreMat = M.glow(0xffa22a, 1.7);
    this.eyeMat = M.glow(0xffc24a, 1.9);
    const b = this.body;

    // ---- pelvis + legs ----
    this.pelvis = mesh(b, G.sphere(10), barkDark, [0, 2.5, 0], [1.25, 0.72, 1.0], [0, 0, 0], true);
    for (const sx of [1, -1]) {
      const leg = new Limb(b, [sx * 0.78, 2.45, 0], 1.2, 1.2, [0.55, 0.46, 0.52], { skin: bark }, { sides: 8 });
      mesh(leg.foot, G.sphere(8), root, [0, 0.12, 0.28], [0.74, 0.26, 1.05], [0, 0, 0], true);
      for (let t = -1; t <= 1; t++) spike(leg.foot, root, [t * 0.3, 0.1, 0.9], [t * 0.25, -0.1, 1], 0.16, 0.55, 5);
      mesh(leg.knee, G.mast(0.5, 0.5, 0.14, 10), brass, [0, -0.5, 0], 1, [0, 0, 0]);
      mesh(leg.hip, G.mast(0.57, 0.57, 0.12, 10), brass, [0, -0.5, 0], 1);
      this.legs.push(leg);
    }

    // ---- trunk ----
    this.chest.position.set(0, 2.55, 0);
    b.add(this.chest);
    const c = this.chest;
    mesh(c, G.mast(1.0, 1.12, 1.15, 10), bark, [0, 0, 0], 1, [0, 0, 0], true);
    mesh(c, G.mast(1.12, 1.32, 1.2, 10), bark, [0, 1.12, 0], 1, [0, 0, 0], true);
    for (let i = 0; i < 3; i++) mesh(c, G.sphere(10), barkDark, [0, 0.35 + i * 0.7, 0], [1.2 + i * 0.07, 0.11, 1.12 + i * 0.05]);
    mesh(c, G.sphere(9), barkDark, [-0.6, 1.9, -0.35], [0.7, 0.5, 0.6]);
    // furnace heart: brass plate, glowing core, two meshing cogs
    mesh(c, G.mast(0.62, 0.62, 0.12, 20), brass, [0, 1.15, 1.02], 1, [Math.PI / 2, 0, 0]);
    mesh(c, G.sphere(10), this.coreMat, [0, 1.15, 1.12], [0.33, 0.33, 0.2]);
    const cogA = mesh(c, cogGeometry(0.82, 10, 0.1, 0.55), brass, [0, 1.15, 0.98], 1);
    const cogB = mesh(c, cogGeometry(0.42, 8, 0.1, 0.4), brass, [0.92, 0.5, 1.0], 1);
    const cogC = mesh(c, cogGeometry(0.98, 12, 0.12, 0.5), iron, [0, 1.4, -1.12], 1);
    cogC.rotation.y = Math.PI;
    this.cogs.push({ o: cogA, k: 0.5 }, { o: cogB, k: -1.2 }, { o: cogC, k: 0.35 });
    // steam pipes up the back
    for (const sx of [-1, 1]) {
      mesh(c, G.mast(0.13, 0.13, 1.5, 7), iron, [sx * 0.45, 0.9, -1.0], 1);
      mesh(c, G.mast(0.2, 0.15, 0.2, 7), brass, [sx * 0.45, 2.35, -1.0], 1);
    }

    // ---- head ----
    const head = this.headGroup;
    head.position.set(0, 2.55, 0.28);
    c.add(head);
    mesh(head, G.sphere(10), bark, [0, 0, 0], [0.74, 0.66, 0.7], [0, 0, 0], true);
    mesh(head, G.box(), barkDark, [0, 0.2, 0.52], [0.9, 0.2, 0.34], [0.2, 0, 0]);
    for (const sx of [-1, 1]) {
      mesh(head, G.sphere(8), this.eyeMat, [sx * 0.29, 0.06, 0.56], [0.12, 0.1, 0.1]);
      mesh(head, G.sphere(7), barkDark, [sx * 0.66, 0.0, 0.18], [0.16, 0.24, 0.22]);
    }
    this.jaw.position.set(0, -0.2, 0.2);
    head.add(this.jaw);
    mesh(this.jaw, G.sphere(8), root, [0, -0.06, 0.28], [0.46, 0.17, 0.48]);
    for (let i = -2; i <= 2; i++) spike(this.jaw, brass, [i * 0.15, 0.04, 0.6], [0, 1, 0.15], 0.06, 0.26, 4);
    // antler-branches + leaf clumps: the living crown
    const horn = hornGeometry(1.5, 0.11, 1.0, 6, 5);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const h = mesh(head, horn, bark, [Math.cos(a) * 0.38, 0.4, Math.sin(a) * 0.32], 1, [0.0, -a + Math.PI / 2, 0.0], false);
      h.rotation.x = -0.35;
      h.rotation.z = Math.cos(a) * 0.5;
      const lf = mesh(head, G.ico(1), i % 2 ? leaf : leafLight, [Math.cos(a) * 0.95, 1.5 + (i % 3) * 0.12, Math.sin(a) * 0.8], 0.52 + (i % 3) * 0.08, [a, a * 2, 0]);
      this.leaves.push(lf);
    }
    this.leaves.push(mesh(head, G.ico(1), leaf, [0, 1.65, 0], 0.7));

    // ---- arms ----
    for (const sx of [1, -1]) {
      const sh = grp(c, [sx * 1.5, 1.95, 0]);
      sh.rotation.order = 'YXZ';
      mesh(sh, G.sphere(9), barkDark, [0, 0, 0], 0.72, [0, 0, 0], true);
      mesh(sh, G.taper(0.52, 0.44, 1.55, 8), bark, [0, 0, 0], 1, [0, 0, 0], true);
      mesh(sh, G.mast(0.5, 0.5, 0.14, 10), brass, [0, -0.9, 0], 1);
      const el = grp(sh, [0, -1.55, 0]);
      mesh(el, G.sphere(8), bark, [0, 0, 0], 0.46);
      mesh(el, G.taper(0.44, 0.58, 1.5, 8), bark, [0, 0, 0], 1, [0, 0, 0], true);
      mesh(el, G.mast(0.56, 0.56, 0.16, 10), brass, [0, -1.15, 0], 1);
      const fist = grp(el, [0, -1.62, 0.04]);
      mesh(fist, G.sphere(9), root, [0, -0.14, 0.05], [0.74, 0.7, 0.8], [0, 0, 0], true);
      for (let t = -1; t <= 1; t++) spike(fist, root, [t * 0.27, -0.28, 0.4], [t * 0.2, -0.45, 1], 0.14, 0.5, 5);
      this.arms.push({ sh, el, fist });
    }
  }

  protected pose(c: Ch): void {
    const t = c.t;
    const bob = Math.abs(Math.cos(c.phase)) * 0.14 * c.walk;
    // ---- legs ----
    for (let i = 0; i < 2; i++) {
      const sg = i === 0 ? 1 : -1;
      const ph = c.phase + (i === 0 ? 0 : Math.PI);
      const lift = Math.max(0, Math.cos(ph)) * 0.95;
      const swing = Math.sin(ph) * 0.52 * Math.min(1, c.walk * 1.2);
      const crouch = 0.1 + 0.55 * c.wind * (c.kind === 'slam' ? 0 : 1) + 0.5 * c.drop + 1.35 * c.die;
      this.legs[i].set(swing + 0.1 * c.strike - 0.3 * c.die, crouch * 0.7 + lift * c.walk * 0.9, sg * (0.08 + 0.1 * c.roar + 0.06 * c.dodge));
      this.legs[i].foot.rotation.x = -(swing * 0.6) + 0.15 + lift * c.walk * 0.2;
    }
    this.pelvis.position.y = 2.5 - 0.18 * c.drop;
    // ---- trunk + head ----
    const ch = this.chest;
    ch.position.set(0, 2.55 - 0.3 * c.drop - 0.55 * c.die + bob * 0.5, 0);
    ch.rotation.set(0.12 * c.strike + 0.22 * c.lean - 0.28 * c.roar - 0.2 * c.wind * (c.kind === 'slam' ? 1 : 0), Math.sin(c.phase) * 0.12 * c.walk + 0.2 * c.sweep, 0.02 * Math.sin(t * 1.3) + 0.04 * Math.sin(c.phase) * c.walk);
    ch.scale.set(1 + 0.012 * c.breath, 1 + 0.018 * c.breath + 0.1 * c.roar, 1 + 0.012 * c.breath);
    this.headGroup.rotation.set(-0.2 * c.roar - 0.25 * c.head + 0.15 * c.wind + 0.35 * c.die, 0.12 * wob(t, 0.9) + 0.25 * c.sweep, 0.04 * wob(t, 0.7, 2));
    this.jaw.rotation.x = 0.1 + 0.75 * c.jaw + 0.25 * c.recoil;
    // ---- arms ----
    for (let i = 0; i < 2; i++) {
      const A = this.arms[i];
      const sg = i === 0 ? 1 : -1; // +X = the left arm
      const ph = c.phase + (i === 0 ? 0 : Math.PI);
      const swing = -Math.sin(ph) * 0.38 * Math.min(1, c.walk * 1.2);
      const raise = c.wind * (1 - c.strike);
      let x = -0.14 + swing - 2.5 * raise - 0.6 * c.strike * (c.kind === 'slam' ? 1 : 0.4);
      let y = 0;
      let z = sg * (0.14 + 0.12 * Math.sin(t * 1.3 + i));
      let elb = -0.25 - 0.25 * c.walk - 0.5 * raise + 0.3 * c.strike;
      if (c.kind === 'swipe') {
        // right arm (i=1) hooks across the front, left arm braces
        const lead = i === 1 ? 1 : 0.0;
        const prep = Math.max(c.wind, c.strike);
        x = lerp(x, -1.45, prep * lead);
        y = lead * (-c.sweep * 1.25);
        z = lerp(z, 0, prep * lead);
        elb = lerp(elb, -0.3, prep * lead);
      } else if (c.kind === 'pounce' || c.kind === 'gore') {
        x = lerp(x, -1.4 - 0.2 * c.strike, Math.max(c.wind, c.strike) * 0.9);
        elb = lerp(elb, -0.4, c.strike);
      } else if (c.kind === 'roar' || c.kind === 'taunt') {
        x = lerp(x, -0.5, c.roar);
        z = lerp(z, sg * 1.25, c.roar);
        elb = lerp(elb, -0.5, c.roar);
      }
      // death: arms drop limp; hurt: shoulders flinch back
      x = lerp(x, -0.1, c.die) + 0.35 * c.recoil;
      A.sh.rotation.set(x, y, z);
      A.el.rotation.set(elb, 0, 0);
      A.fist.rotation.set(-0.15 + 0.3 * c.strike, 0, 0);
    }
    // ---- cogs / glow ----
    const spin = (0.5 + 1.8 * c.walk + 4 * c.roar + 3 * c.wind) * (1 - c.die);
    for (const g of this.cogs) g.o.rotation.z += g.k * spin * 0.016;
    const glow = (0.75 + 0.25 * Math.sin(t * 2.4) + 0.9 * c.roar + 0.6 * c.strike + 0.5 * c.wind) * (1 - c.die);
    this.coreMat.color.setRGB(1.0 * (0.6 + glow), 0.55 * (0.5 + glow * 0.7), 0.12 * glow);
    this.eyeMat.color.setRGB(1.4 * (0.4 + glow * 0.7), 0.85 * (0.4 + glow * 0.6), 0.2 * glow);
    // leaves tremble with every step and roar
    for (let i = 0; i < this.leaves.length; i++) {
      const L = this.leaves[i];
      const s = 1 + 0.04 * Math.sin(t * 2 + i) + 0.1 * c.roar * Math.sin(t * 30 + i);
      L.scale.setScalar(L.userData.s0 ?? (L.userData.s0 = L.scale.x));
      L.scale.multiplyScalar(s);
    }
    // ---- whole body ----
    this.applyBody(c, 0, 0.9, { diePitch: 0.9, sink: 0.12 * this.H, rollDie: 0.1, sway: 0.04 });
  }
}
