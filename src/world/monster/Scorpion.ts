// 1 · Sunscorch — the DUNE SCORPION QUEEN: a sandstone-plated scorpion the size of a barn, claws like gates, a venom-lit sting.
import * as THREE from 'three';
import type { CreatureAction } from '../creature/QuadrupedAnimator';
import { MonsterBase, type Ch } from './MonsterBase';
import { G, SkinChain, grp, hornGeometry, lerp, mesh, spike, wob } from './MonsterKit';

interface Leg {
  hip: THREE.Group;
  up: THREE.Group;
  knee: THREE.Group;
  side: number; // +1 = left (+X)
  yaw0: number;
  parity: number;
}
interface Pal {
  sh: THREE.Group;
  el: THREE.Group;
  wrist: THREE.Group;
  finger: THREE.Group;
  side: number;
}

export class DuneScorpion extends MonsterBase {
  readonly species = 'scorpion';
  protected readonly H = 4.7;
  protected readonly R = 3.0;
  readonly timeScale = 1.15;

  private readonly legs: Leg[] = [];
  private readonly pals: Pal[] = [];
  private tail!: SkinChain;
  private sting!: THREE.Group;
  private venom!: THREE.MeshBasicMaterial;
  private eyeMat!: THREE.MeshBasicMaterial;
  private readonly mand: THREE.Mesh[] = [];

  constructor(S = 1) {
    super(S);
    this.build();
  }

  attackAction(heavy: boolean): CreatureAction {
    if (!heavy) return 'swipe';
    return Math.random() < 0.5 ? 'gore' : 'slam';
  }

  private build(): void {
    const M = this.mats;
    const sand = M.make(0xb88a52, { rough: 0.78, metal: 0.04 });
    const sandDark = M.make(0x8a5f34, { rough: 0.82 });
    const plate = M.make(0x5a4030, { rough: 0.6, metal: 0.25 });
    const gold = M.make(0xe0b04a, { rough: 0.35, metal: 0.7 });
    const bone = M.make(0xe8dcc0, { rough: 0.7 });
    this.venom = M.glow(0x9dff4a, 1.5);
    this.eyeMat = M.glow(0xffb02e, 1.8);
    const b = this.body;

    // ---- carapace ----
    mesh(b, G.sphere(12), sand, [0, 1.35, 0.9], [1.3, 0.78, 1.55], [0, 0, 0], true);
    mesh(b, G.sphere(10), plate, [0, 1.85, 0.7], [0.75, 0.22, 0.9], [0.1, 0, 0]);
    mesh(b, G.sphere(11), sand, [0, 1.32, -0.95], [1.15, 0.7, 1.05], [0, 0, 0], true);
    mesh(b, G.sphere(10), sandDark, [0, 1.3, -1.95], [1.0, 0.62, 0.95]);
    mesh(b, G.sphere(10), sand, [0, 1.3, -2.8], [0.78, 0.52, 0.78]);
    for (let i = 0; i < 4; i++) mesh(b, G.sphere(9), plate, [0, 1.84 - i * 0.07, -0.45 - i * 0.95], [0.7 - i * 0.07, 0.15, 0.55], [0.08 * i, 0, 0]);
    for (let i = 0; i < 7; i++) spike(b, bone, [(i % 2 ? 1 : -1) * 0.5, 1.9 - (i > 3 ? 0.1 : 0), 1.4 - i * 0.55], [(i % 2 ? 1 : -1) * 0.5, 1, 0], 0.11, 0.5, 5);
    // eyes
    for (const sx of [-1, 1]) {
      mesh(b, G.sphere(8), this.eyeMat, [sx * 0.34, 2.02, 1.55], [0.18, 0.15, 0.16]);
      for (let k = 0; k < 2; k++) mesh(b, G.sphere(6), this.eyeMat, [sx * (0.62 + k * 0.2), 1.62 - k * 0.06, 2.1 - k * 0.25], 0.07);
    }
    // mandibles
    for (const sx of [-1, 1]) {
      const m = mesh(b, G.cone(5), bone, [sx * 0.3, 1.05, 2.3], [0.12, 0.65, 0.12], [-2.5, 0, sx * 0.2]);
      this.mand.push(m);
    }

    // ---- tail: arches over the back, stinger forward ----
    const bands = (t: number): THREE.Color => new THREE.Color().setHex(Math.floor(t * 9) % 2 ? 0xb88a52 : 0x8f6438);
    this.tail = new SkinChain(4.4, 9, (t) => 0.42 - 0.2 * t, M.make(0xffffff, { rough: 0.8, vertex: true }), { sides: 8, color: (t) => bands(t) });
    this.tail.group.position.set(0, 1.4, -3.0);
    b.add(this.tail.group);
    this.sting = new THREE.Group();
    this.tail.attachTip(this.sting);
    mesh(this.sting, G.sphere(8), sandDark, [0, 0.12, 0], [0.3, 0.34, 0.3]);
    mesh(this.sting, hornGeometry(0.85, 0.2, 1.1, 6, 4), plate, [0, 0.2, 0], 1);
    mesh(this.sting, G.sphere(7), this.venom, [0, 0.38, 0.06], 0.11);

    // ---- eight legs ----
    const yaws = [-0.55, -0.15, 0.22, 0.58];
    const zs = [1.55, 0.7, -0.1, -0.95];
    for (const side of [1, -1]) {
      for (let p = 0; p < 4; p++) {
        const hip = grp(b, [side * 1.0, 1.05, zs[p]]);
        const up = grp(hip);
        mesh(up, G.mast(0.22, 0.17, 1.55, 6), sandDark, [0, 0, 0], 1, [0, 0, -Math.PI / 2], true);
        mesh(up, G.sphere(7), sand, [0, 0, 0], 0.26);
        const knee = grp(up, [1.55, 0, 0]);
        mesh(knee, G.sphere(7), sand, [0, 0, 0], 0.24);
        mesh(knee, G.mast(0.17, 0.08, 2.1, 6), sandDark, [0, 0, 0], 1, [0, 0, -Math.PI / 2], true);
        spike(knee, bone, [2.1, 0, 0], [1, -0.35, 0], 0.075, 0.38, 4);
        this.legs.push({ hip, up, knee, side, yaw0: yaws[p], parity: (p + (side > 0 ? 0 : 1)) % 2 });
      }
    }

    // ---- pincers ----
    for (const side of [1, -1]) {
      const sh = grp(b, [side * 0.85, 1.12, 2.0]);
      sh.rotation.order = 'YXZ';
      mesh(sh, G.sphere(8), sandDark, [0, 0, 0], 0.4);
      mesh(sh, G.mast(0.32, 0.26, 1.9, 7), sand, [0, 0, 0], 1, [Math.PI / 2, 0, 0], true);
      const el = grp(sh, [0, 0, 1.9]);
      el.rotation.order = 'YXZ';
      mesh(el, G.sphere(8), sand, [0, 0, 0], 0.34);
      mesh(el, G.mast(0.27, 0.34, 1.5, 7), sand, [0, 0, 0], 1, [Math.PI / 2, 0, 0], true);
      const wrist = grp(el, [0, 0, 1.5]);
      wrist.rotation.order = 'YXZ';
      mesh(wrist, G.sphere(9), sand, [0, 0, 0.45], [0.58, 0.46, 0.92], [0, 0, 0], true);
      mesh(wrist, G.sphere(7), gold, [0, 0.38, 0.1], 0.14);
      // fixed finger (inner) and the moving finger
      mesh(wrist, hornGeometry(1.05, 0.28, -0.9, 6, 4), plate, [-side * 0.2, 0, 0.8], 1, [Math.PI / 2, side > 0 ? 0 : Math.PI, 0]);
      const finger = grp(wrist, [side * 0.2, 0, 0.8]);
      finger.rotation.order = 'YXZ';
      mesh(finger, hornGeometry(1.05, 0.26, 0.9, 6, 4), plate, [0, 0, 0], 1, [Math.PI / 2, side > 0 ? 0 : Math.PI, 0]);
      this.pals.push({ sh, el, wrist, finger, side });
    }
  }

  protected pose(c: Ch): void {
    const t = c.t;
    const raise = c.wind * (1 - c.strike);
    const sting = c.kind === 'gore';
    // ---- legs: alternating tetrapod gait ----
    for (const L of this.legs) {
      const ph = c.phase + L.parity * Math.PI;
      const sw = Math.sin(ph) * 0.34 * Math.min(1, c.walk * 1.3);
      const lift = Math.max(0, Math.cos(ph)) * Math.min(1, c.walk * 1.3);
      const spread = 0.05 * Math.sin(t * 1.4 + L.yaw0 * 3) + 0.12 * c.roar - 0.1 * c.drop + 0.1 * c.slam;
      const yaw = L.yaw0 - sw + (L.yaw0 < 0 ? -0.12 : 0.1) * c.wind + 0.35 * c.die * Math.sign(L.yaw0 || 1) * 0;
      L.hip.rotation.y = L.side > 0 ? yaw : Math.PI - yaw;
      const elev = 0.62 + 0.4 * lift + spread + 0.55 * c.die + 0.3 * (c.kind === 'slam' ? c.wind * (L.yaw0 < 0 ? 1 : 0) : 0);
      L.up.rotation.z = elev;
      L.knee.rotation.z = -(elev + 1.29 - 0.25 * lift + 0.9 * c.die - 0.5 * c.drop * 0);
    }
    // ---- tail: curls over the back; wind-up rears it, the strike whips it forward ----
    const rest = 0.3 + 0.03 * Math.sin(t * 1.1);
    for (let i = 0; i < this.tail.bones.length; i++) {
      const f = i / (this.tail.bones.length - 1);
      let bend = i === 0 ? 0.35 : 0.27;
      bend += 0.025 * Math.sin(t * 1.6 - i * 0.6) * (1 + c.walk);
      if (sting) bend = lerp(bend, i === 0 ? -0.1 : 0.12, c.wind * (1 - c.strike)) + 0.28 * c.strike * (0.4 + f);
      else if (c.kind === 'roar' || c.kind === 'taunt') bend = lerp(bend, i === 0 ? 0.0 : 0.15, c.roar);
      else bend += 0.1 * c.strike * f - 0.06 * c.wind;
      bend += 0.2 * c.die * (i === 0 ? 1 : 0.8) + 0.08 * c.recoil * Math.sin(i);
      this.tail.bones[i].rotation.set(bend + (i === 0 ? rest - 0.3 : 0), 0.05 * Math.sin(t * 0.9 + i * 0.7) * (1 - c.die) + 0.12 * c.sweep * f, 0.04 * Math.sin(t * 1.7 + i));
    }
    this.venom.color.setRGB(0.5 + 0.5 * (c.strike + c.wind), 1.4 + 0.3 * Math.sin(t * 3), 0.3).multiplyScalar(1 - c.die * 0.9);
    // ---- pincers ----
    for (const P of this.pals) {
      const s = P.side;
      const lead = c.kind === 'swipe' ? (s < 0 ? 1 : 0.35) : 1; // right claw does the sweeping
      let sy = s * 0.28; // shoulder yaw (+ = toward +X)
      let sx = 0.05 + 0.04 * Math.sin(t * 1.2 + s);
      let ey = -s * 0.78;
      let ex = 0.1;
      let open = 0.35 + 0.1 * Math.sin(t * 2 + s);
      if (c.kind === 'slam') {
        sx = lerp(sx, -1.25, raise);
        ex = lerp(ex, -0.5, raise);
        sy = lerp(sy, s * 0.45, raise);
        ey = lerp(ey, -s * 0.2, raise);
        open = lerp(open, 1.0, raise);
        sx = lerp(sx, 0.42, c.strike);
        ex = lerp(ex, 0.2, c.strike);
        sy = lerp(sy, s * 0.1, c.strike);
        ey = lerp(ey, -s * 0.5, c.strike);
        open = lerp(open, 0.0, c.strike);
      } else if (c.kind === 'swipe') {
        const prep = Math.max(c.wind, c.strike) * lead;
        sy = lerp(sy, -s * 1.2 * c.sweep + s * 0.3, prep);
        ey = lerp(ey, -s * 0.4, prep);
        open = lerp(open, c.strike > 0.2 ? 0.1 : 1.0, prep);
        sx = lerp(sx, -0.1, prep);
      } else if (sting) {
        sx = lerp(sx, -0.4, c.wind);
        open = lerp(open, 0.9, c.wind);
        ey = lerp(ey, -s * 0.35, c.wind);
      } else if (c.kind === 'roar' || c.kind === 'taunt') {
        sx = lerp(sx, -1.05, c.roar);
        sy = lerp(sy, s * 0.65, c.roar);
        ey = lerp(ey, -s * 0.15, c.roar);
        open = lerp(open, 1.1, c.roar);
      }
      // death: claws fall open and splay; hit: flinch
      sx = lerp(sx, 0.25, c.die);
      open = lerp(open, 0.8, c.die);
      sy += s * 0.15 * c.recoil;
      P.sh.rotation.set(sx, sy, 0);
      P.el.rotation.set(ex, ey, 0);
      P.wrist.rotation.set(0, -P.side * 0.1, 0);
      P.finger.rotation.y = -P.side * (0.1 + open * 0.7);
    }
    // mandibles chatter
    for (let i = 0; i < this.mand.length; i++) this.mand[i].rotation.x = -2.5 + 0.35 * Math.sin(t * 9 + i * 3) * (0.2 + c.jaw + c.roar) + 0.3 * c.jaw;
    const glow = (0.8 + 0.2 * Math.sin(t * 3) + c.roar * 0.7 + c.strike * 0.5) * (1 - c.die);
    this.eyeMat.color.setRGB(1.5 * glow, 0.9 * glow, 0.15 * glow);
    // ---- body ----
    this.applyBody(c, 0, 1.4, { diePitch: 0.1, sink: 0.55, rollDie: 0.18 });
    this.body.position.y += 0.08 * Math.abs(Math.sin(c.phase * 2)) * c.walk;
    void wob;
  }
}
