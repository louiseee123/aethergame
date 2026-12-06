// 6 · Sakura Zenith — KUROGANE-ONI, the IRON OGRE: a seven-metre red-skinned oni with a spiked kanabo, tiger-pelt and a roar like a temple bell.
import * as THREE from 'three';
import { ImportedMonster } from './ImportedMonster';
import type { CreatureAction } from '../creature/QuadrupedAnimator';
import { MonsterBase, type Ch } from './MonsterBase';
import { G, Limb, coneAt, grp, hornGeometry, lerp, mergeGeos, mesh, rbox, spike, wob } from './MonsterKit';

interface Arm {
  sh: THREE.Group;
  el: THREE.Group;
  fist: THREE.Group;
}

export class Oni extends MonsterBase {
  readonly species = 'oni';
  protected readonly H = 7.6;
  protected readonly R = 3.0;
  readonly timeScale = 1.25;

  private readonly legs: Limb[] = [];
  private readonly arms: Arm[] = [];
  private readonly torso = new THREE.Group();
  private readonly jaw = new THREE.Group();
  private readonly mane: THREE.Mesh[] = [];
  private eyeMat!: THREE.MeshBasicMaterial;
  private emberMat!: THREE.MeshBasicMaterial;

  constructor(S = 1) {
    super(S);
    this.build();
    this.importedVisual = new ImportedMonster(this.root, this.body, 'demon', this.H * S);
  }

  attackAction(heavy: boolean): CreatureAction {
    if (heavy) return 'slam';
    return Math.random() < 0.6 ? 'swipe' : 'gore';
  }

  private build(): void {
    const M = this.mats;
    const skin = M.make(0xb5352c, { rough: 0.78 });
    const skinDark = M.make(0x7e2220, { rough: 0.82 });
    const bone = M.make(0xf0e6c4, { rough: 0.55 });
    const horn = M.make(0xe2d29a, { rough: 0.5 });
    const pelt = M.make(0xe8a21e, { rough: 0.9 });
    const stripe = M.make(0x1c1512, { rough: 0.9 });
    const iron = M.make(0x39343a, { rough: 0.42, metal: 0.82 });
    const ironLight = M.make(0x6c6670, { rough: 0.4, metal: 0.85 });
    const hair = M.make(0xf2eee6, { rough: 0.85 });
    const bead = M.make(0xd8c070, { rough: 0.4, metal: 0.5 });
    this.eyeMat = M.glow(0xffd23a, 1.9);
    this.emberMat = M.glow(0xff6a2a, 1.4);
    const b = this.body;

    // ---- legs ----
    for (const sx of [1, -1]) {
      const leg = new Limb(b, [sx * 0.8, 3.3, 0], 1.7, 1.6, [0.7, 0.55, 0.42], { skin }, { sides: 8 });
      mesh(leg.foot, G.sphere(8), skinDark, [0, 0.12, 0.35], [0.6, 0.24, 0.95], [0, 0, 0], true);
      for (let k = -1; k <= 1; k++) spike(leg.foot, bone, [k * 0.22, 0.12, 0.95], [k * 0.15, -0.1, 1], 0.1, 0.4, 4);
      mesh(leg.knee, G.sphere(8), iron, [0, 0, 0.35], [0.4, 0.3, 0.25]);
      this.legs.push(leg);
    }
    // ---- pelvis: tiger-pelt loincloth ----
    mesh(b, G.sphere(12), skinDark, [0, 3.45, 0], [1.25, 0.7, 0.85], [0, 0, 0], true);
    mesh(b, G.mast(1.15, 1.3, 0.95, 12), pelt, [0, 2.65, 0.05], [1, 1, 0.78]);
    const bars: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const g = rbox(0.18, 0.7, 0.05).clone();
      g.rotateZ(Math.sin(a) * 0.3);
      g.translate(Math.sin(a) * 1.27 * 1.0, 3.05, Math.cos(a) * 1.0 * 0.78);
      g.rotateY(0);
      bars.push(g);
    }
    mesh(b, mergeGeos(bars), stripe, [0, 0, 0], 1);
    mesh(b, G.mast(0.07, 0.07, 1.35, 6), iron, [0, 2.85, 0.0], [1, 1, 1], [0, 0, Math.PI / 2]).position.set(-0.67, 3.2, 0.7);
    mesh(b, G.sphere(8), ironLight, [0, 3.25, 0.82], [0.28, 0.28, 0.12]);

    // ---- torso ----
    this.torso.position.set(0, 3.7, 0);
    b.add(this.torso);
    const T = this.torso;
    mesh(T, G.sphere(14), skin, [0, 0.55, 0.0], [1.15, 0.95, 0.85], [0, 0, 0], true);
    mesh(T, G.sphere(14), skin, [0, 1.35, 0.1], [1.65, 1.0, 1.0], [0, 0, 0], true);
    mesh(T, G.sphere(10), skinDark, [0, 0.6, 0.72], [0.8, 0.6, 0.18]);
    for (const sx of [-1, 1]) {
      mesh(T, G.sphere(10), skin, [sx * 0.6, 1.5, 0.6], [0.62, 0.52, 0.4]);
      mesh(T, G.sphere(8), skinDark, [sx * 0.4, 0.7, 0.72], [0.4, 0.34, 0.14]);
    }
    // bead necklace + a pauldron of iron plates on the right shoulder
    mesh(T, new THREE.TorusGeometry(0.78, 0.09, 12, 28), bead, [0, 2.0, 0.12], [1, 1, 1], [Math.PI / 2 - 0.3, 0, 0]);
    mesh(T, G.sphere(10), iron, [-1.75, 2.0, 0], [0.7, 0.4, 0.7]);
    for (let k = 0; k < 4; k++) spike(T, ironLight, [-1.75 + Math.cos(k * 1.57) * 0.4, 2.2, Math.sin(k * 1.57) * 0.4], [Math.cos(k * 1.57), 1.2, Math.sin(k * 1.57)], 0.1, 0.38, 4);

    // ---- head ----
    const head = this.headGroup;
    head.position.set(0, 2.55, 0.28);
    T.add(head);
    mesh(head, G.sphere(14), skin, [0, 0.0, 0.12], [0.72, 0.68, 0.74], [0, 0, 0], true);
    mesh(head, G.box(), skinDark, [0, 0.2, 0.62], [1.0, 0.2, 0.34], [0.25, 0, 0]);
    mesh(head, G.sphere(9), skin, [0, -0.36, 0.45], [0.55, 0.28, 0.45]);
    mesh(head, G.sphere(7), skinDark, [0, -0.12, 0.8], [0.18, 0.15, 0.14]);
    for (const sx of [-1, 1]) {
      mesh(head, G.sphere(8), this.eyeMat, [sx * 0.3, 0.08, 0.62], [0.12, 0.09, 0.08]);
      mesh(head, G.sphere(8), skin, [sx * 0.7, -0.04, 0.0], [0.12, 0.26, 0.2]);
      mesh(head, hornGeometry(1.35, 0.17, 0.9, 6, 5), horn, [sx * 0.34, 0.5, 0.3], 1, [-0.15, sx * 0.1, sx * 0.28]);
      mesh(head, hornGeometry(0.6, 0.07, 0.5, 5, 3), horn, [sx * 0.7, 0.2, 0.05], 1, [0, 0, sx * 1.0]);
    }
    this.jaw.position.set(0, -0.3, 0.2);
    head.add(this.jaw);
    mesh(this.jaw, G.sphere(9), skinDark, [0, -0.07, 0.34], [0.5, 0.17, 0.5]);
    mesh(this.jaw, G.sphere(8), this.emberMat, [0, 0.0, 0.34], [0.38, 0.05, 0.4]);
    for (const sx of [-1, 1]) spike(this.jaw, bone, [sx * 0.34, 0.0, 0.55], [sx * 0.2, 1, 0.3], 0.07, 0.5, 5);
    const fangs: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) fangs.push(coneAt([sx * (0.1 + i * 0.07), 0.0, 0.5 + i * 0.01], [0, 1, 0.1], 0.04, 0.2, 4));
    mesh(this.jaw, mergeGeos(fangs), bone, [0, 0, 0], 1);
    // wild white mane
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI - Math.PI / 2;
      const m = spike(head, hair, [Math.sin(a) * 0.5, 0.4, -0.2 - Math.abs(Math.sin(a)) * 0.05], [Math.sin(a) * 1.2, 0.8, -1.2], 0.17, 1.35 - Math.abs(Math.sin(a)) * 0.3, 5);
      this.mane.push(m);
    }

    // ---- arms: right (-X) carries the kanabo, left (+X) is an open claw ----
    for (const sx of [1, -1]) {
      const sh = grp(T, [sx * 1.7, 1.55, 0]);
      sh.rotation.order = 'YXZ';
      mesh(sh, G.sphere(9), skin, [0, 0, 0], 0.66, [0, 0, 0], true);
      mesh(sh, G.taper(0.58, 0.46, 1.7, 8), skin, [0, 0, 0], 1, [0, 0, 0], true);
      const el = grp(sh, [0, -1.7, 0]);
      mesh(el, G.sphere(8), skin, [0, 0, 0], 0.46);
      mesh(el, G.taper(0.46, 0.52, 1.55, 8), skin, [0, 0, 0], 1, [0, 0, 0], true);
      mesh(el, G.mast(0.5, 0.5, 0.28, 8), iron, [0, -0.98, 0], 1);
      const fist = grp(el, [0, -1.62, 0.02]);
      mesh(fist, G.sphere(9), skinDark, [0, -0.1, 0.05], [0.58, 0.55, 0.62], [0, 0, 0], true);
      for (let k = -1; k <= 1; k++) spike(fist, bone, [k * 0.22, -0.3, 0.3], [k * 0.15, -0.5, 1], 0.09, 0.42, 4);
      if (sx < 0) {
        // the kanabo: a studded iron club, held upright in the fist
        const club = grp(fist, [0, -0.1, 0.1]);
        club.rotation.x = Math.PI * 0.5;
        mesh(club, G.mast(0.12, 0.14, 1.0, 6), iron, [0, -0.5, 0], 1);
        mesh(club, G.mast(0.15, 0.5, 2.6, 8), iron, [0, 0.5, 0], 1, [0, 0, 0], true);
        mesh(club, G.sphere(8), ironLight, [0, 3.15, 0], [0.52, 0.28, 0.52]);
        const studs: THREE.BufferGeometry[] = [];
        for (let r = 0; r < 6; r++) {
          const y = 1.0 + r * 0.42;
          const rad = 0.26 + (y - 0.5) * 0.12;
          for (let k = 0; k < 5; k++) {
            const a = (k / 5) * Math.PI * 2 + r * 0.6;
            studs.push(coneAt([Math.cos(a) * rad * 0.9, y, Math.sin(a) * rad * 0.9], [Math.cos(a), 0.2, Math.sin(a)], 0.09, 0.3, 4));
          }
        }
        mesh(club, mergeGeos(studs), ironLight, [0, 0, 0], 1);
      }
      this.arms.push({ sh, el, fist });
    }
    // arms[0] = left (+X), arms[1] = right (-X, with the club)
  }

  protected pose(c: Ch): void {
    const t = c.t;
    const slam = c.kind === 'slam';
    const swipe = c.kind === 'swipe';
    const gore = c.kind === 'gore';
    // ---- legs ----
    for (let i = 0; i < 2; i++) {
      const ph = c.phase + (i === 0 ? 0 : Math.PI);
      const sw = Math.sin(ph) * 0.55 * Math.min(1, c.walk * 1.2);
      const lift = Math.max(0, Math.cos(ph)) * Math.min(1, c.walk * 1.2);
      const crouch = 0.12 + 0.35 * c.drop + 0.5 * c.wind * (slam || swipe ? 1 : 0) + 1.25 * c.die;
      this.legs[i].set(sw + (swipe ? (i === 0 ? 0.3 : -0.2) * c.strike : 0) + 0.25 * c.strike * (i === 0 ? 1 : 0) - 0.2 * c.die, crouch * 0.8 + lift * 0.9, (i === 0 ? 1 : -1) * (0.07 + 0.08 * c.roar + 0.25 * c.die));
      this.legs[i].foot.rotation.x = -sw * 0.4 + 0.1 * lift;
    }
    // ---- torso ----
    const T = this.torso;
    T.position.y = 3.7 - 0.35 * c.drop - 0.5 * c.wind * (slam ? 1 : 0) * 0 - 0.9 * c.die + 0.07 * Math.abs(Math.cos(c.phase)) * c.walk;
    T.rotation.set(
      0.08 + 0.3 * c.strike * (slam ? 1.2 : 0.7) + 0.25 * c.lean - 0.3 * c.roar - 0.35 * c.wind * (slam ? 1 : 0) + 0.7 * c.die,
      (swipe ? (c.sweep - 0.1 * c.wind) * 1.0 : 0) + Math.sin(c.phase) * 0.14 * c.walk,
      0.02 * Math.sin(t * 1.3) - 0.05 * c.dodge
    );
    T.scale.set(1 + 0.012 * c.breath + 0.05 * c.roar, 1 + 0.018 * c.breath + 0.06 * c.roar, 1 + 0.012 * c.breath);
    this.headGroup.rotation.set(-0.15 * c.roar * 2 - 0.2 * c.head + 0.15 * c.wind + 0.3 * c.die, 0.12 * wob(t, 0.9) - (swipe ? c.sweep * 0.5 : 0), 0.04 * wob(t, 0.7, 2));
    this.jaw.rotation.x = 0.1 + 0.8 * c.jaw + 0.3 * c.recoil + 0.4 * c.die;
    // ---- arms ----
    for (let i = 0; i < 2; i++) {
      const A = this.arms[i];
      const sg = i === 0 ? 1 : -1;
      const club = i === 1;
      const ph = c.phase + (i === 0 ? 0 : Math.PI);
      const swing = -Math.sin(ph) * 0.4 * Math.min(1, c.walk * 1.2);
      // rest: the club rests on the shoulder (right arm), the left hangs loose and claws
      let x = club ? -1.1 + swing * 0.25 : -0.1 + swing;
      let y = 0;
      let z = sg * (0.16 + 0.05 * Math.sin(t * 1.3 + i));
      let elb = club ? -1.7 : -0.3 - 0.2 * c.walk;
      if (slam) {
        // lift the club high over the head, then bring it down
        const raise = c.wind * (1 - c.strike);
        if (club) {
          x = lerp(x, -3.0, raise);
          elb = lerp(elb, -0.9, raise);
          x = lerp(x, -0.55, c.strike);
          elb = lerp(elb, -0.3, c.strike);
        } else x = lerp(x, -2.4, raise * 0.8) + 1.5 * c.strike;
      } else if (swipe) {
        const prep = Math.max(c.wind, c.strike);
        if (club) {
          x = lerp(x, -1.5, prep);
          y = lerp(0, 1.2 * -c.sweep + 0.5, prep);
          z = lerp(z, -1.1, prep);
          elb = lerp(elb, -0.4, prep);
        } else x = lerp(x, -0.9, prep * 0.6);
      } else if (gore) {
        x = lerp(x, club ? -1.3 : -1.4, Math.max(c.wind, c.strike) * 0.8);
        elb = lerp(elb, -0.5, c.strike);
      } else if (c.kind === 'roar' || c.kind === 'taunt') {
        // chest-beating roar: the free fist drums, the club is hoisted
        if (club) {
          x = lerp(x, -2.7, c.roar);
          elb = lerp(elb, -0.6, c.roar);
        } else {
          x = lerp(x, -1.0 + Math.sin(t * 22) * 0.14, c.roar);
          z = lerp(z, 0.3, c.roar);
          elb = lerp(elb, -1.5, c.roar);
        }
      }
      x = lerp(x, club ? 0.1 : -0.1, c.die) + 0.35 * c.recoil;
      A.sh.rotation.set(x, y, z);
      A.el.rotation.set(elb, 0, 0);
      A.fist.rotation.set(club ? 0.1 : -0.15 + 0.3 * c.strike, 0, 0);
    }
    // ---- mane + eyes ----
    for (let i = 0; i < this.mane.length; i++) this.mane[i].rotation.z = 0.06 * Math.sin(t * 2.2 + i) + 0.12 * c.roar * Math.sin(t * 24 + i);
    const glow = (0.8 + 0.2 * Math.sin(t * 3) + 0.7 * c.roar + 0.4 * c.strike) * (1 - c.die);
    this.eyeMat.color.setRGB(1.7 * glow, 1.3 * glow, 0.2 * glow);
    this.emberMat.color.setRGB(1.5 * glow, 0.5 * glow, 0.1 * glow);
    this.applyBody(c, 0, 0, { diePitch: 0.0, sink: 0.55, rollDie: 0.15, sway: 0.04 });
  }
}
