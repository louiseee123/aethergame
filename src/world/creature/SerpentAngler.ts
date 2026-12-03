// The Brassmaw Tidewyrm (a sea-dragon serpent that swims the air) and the Voidlantern Angler (a lantern-fish of the deep dark
// with a gaping, toothed maw and a glowing lure on a springy stalk). Boneless like the koi and manta (see FlexTube).
import * as THREE from 'three';
import type { CompanionDefinition } from '../../core/types';
import { TAU, clamp, lerp, sstep } from '../ronin/RoninKit';
import { crystalGeometry, finGeometry, limbGeometry, limbUp, shade, taperedTube, tint } from './CreatureKit';
import { FlexFin, FlexTube, Spine } from './FlexTube';
import type { Rgba } from './FlexTube';
import { SoftRig, ease, prof, seg } from './SoftRig';
import type { SoftCtx } from './SoftRig';
import { glowTexture } from './Wisps';

const c01 = (x: number): number => clamp(x, 0, 1);
const _p = new THREE.Vector3();
const _q = new THREE.Vector3();
const _w = new THREE.Vector3();
const _col = new THREE.Color();

const REST: SoftCtx = { dt: 0.016, t: 0, spd: 0, combat: 0, dead: 0, bank: 0, pitch: 0, yawRate: 0, phase: 0, wind: 0, strike: 0, flare: 0, roar: 0, hurt: 0, dodge: 0, slam: 0, u: -1, kind: null };

/** 0..1 pulse that rises over [a,b], holds, and falls over [c,d] */
function pulse(u: number, a: number, b: number, c: number, d: number): number {
  return ease(seg(u, a, b)) * (1 - ease(seg(u, c, d)));
}

// =====================================================================================================================
export class SerpentRig extends SoftRig {
  public readonly hoverY = 1.5;
  private readonly L = 2.8;
  private readonly body: FlexTube;
  private readonly fins: FlexFin[] = [];
  private readonly whiskers: THREE.Group[][] = [];
  private readonly frills: THREE.Group[] = [];
  private flap = 0;
  private flare = 0;

  constructor(def: CompanionDefinition, root: THREE.Object3D) {
    super(def, root, new Spine(28), 100);
    const sp = this.spine;
    const scale = this.cPrimary;
    const belly = tint(this.cSecondary, 0xfff3d6, 0.5);
    const brass = new THREE.Color(0xd9a92e);
    const glow = this.cGlow;
    const R: [number, number][] = [[0, 0.115], [0.08, 0.15], [0.25, 0.19], [0.5, 0.17], [0.72, 0.11], [0.9, 0.05], [1, 0.016]];
    const r = (u: number): number => prof(R, u);

    const paint = (u: number, a: number, o: Rgba): void => {
      const sn = Math.sin(a);
      const ven = sstep(-0.1, -0.7, sn); // belly plates
      _col.copy(scale);
      const sheen = 0.86 + 0.14 * Math.sin(u * 150) * Math.sin(a * 14);
      _col.multiplyScalar(sheen * (0.78 + 0.3 * c01(sn * 0.5 + 0.5)));
      // brass bands
      const band = sstep(0.42, 0.5, Math.abs(((u * 10.5) % 1) - 0.5)) * sstep(0.08, 0.2, u);
      _col.lerp(brass, band * 0.85);
      // cream belly with plate lines
      const plate = 0.9 + 0.1 * Math.sin(u * 190);
      _col.lerp(belly.clone().multiplyScalar(plate), ven);
      o.r = _col.r;
      o.g = _col.g;
      o.b = _col.b;
    };
    this.body = new FlexTube(sp, { i0: 1, i1: 27, radial: 14, rx: r, ry: r, paint }, this.skin(0.36, 0.2));
    this.group.add(this.body.mesh);

    // ---- fins ----
    const fm = this.veil(glow, 0.55);
    const finRoot = shade(scale, 0.7);
    const mk = (f0: number, f1: number, st: number, side: number, base: (u: number) => number, h: (u: number) => number, rk: (u: number) => number, splay?: (u: number) => number, a0 = 0.92, a1 = 0.3): void => {
      const fin = new FlexFin(sp, { f0, f1, stations: st, side, base, height: h, rake: rk, splay, colorRoot: finRoot, colorTip: glow, alphaRoot: a0, alphaTip: a1 }, fm);
      fin.mesh.renderOrder = 4;
      this.group.add(fin.mesh);
      this.fins.push(fin);
    };
    // the dorsal crest: alternating spikes (every second station is a tall one)
    const NS = 51;
    mk(2.0, 25, NS, 0, (u) => r(0.05 + u * 0.9) * 0.92, (u) => {
      const k = Math.round(u * (NS - 1));
      const tall = k % 2 === 1 ? 1 : 0.1;
      return tall * (0.22 * Math.sin(Math.PI * (0.06 + 0.9 * u)) + 0.05) * (1 + this.flare * 0.4);
    }, () => 0.12);
    // flippers
    for (const sd of [1, -1]) {
      mk(5.6, 7.4, 6, sd, () => 0.15, (u) => (0.26 + 0.14 * Math.sin(Math.PI * u)) * (0.75 + 0.3 * Math.sin(this.flap + (sd > 0 ? 0 : 0.7)) + this.flare * 0.4), (u) => 0.12 + 0.24 * u, (u) => -0.06 - 0.1 * u, 0.95, 0.25);
    }
    // the tail fin: a swept spade made of an upper and a lower lobe and a streamer
    const lobe = (k: number) => (u: number): number => k * (0.03 + 0.97 * Math.sin(Math.PI * (0.1 + 0.9 * u))) * (1 + this.flare * 0.2);
    mk(24.4, 28.2, 9, 0, () => 0.016, lobe(0.34), (u) => 0.06 + 0.46 * u, undefined, 0.92, 0.12);
    mk(24.4, 28.2, 9, -2, () => 0.016, lobe(0.28), (u) => 0.05 + 0.4 * u, undefined, 0.92, 0.12);

    // ---- head ----
    const skullM = this.flat(shade(scale, 0.95), 0.4, 0.2);
    const darkM = this.flat(shade(scale, 0.55), 0.5, 0.15);
    const brassM = this.flat(brass, 0.28, 0.85);
    const toothM = this.flat(0xf4ecd8, 0.4, 0);
    const eyeM = this.glowMat(new THREE.Color(0xffd24a), 1.2);
    this.ell(this.head, skullM, [0, 0.015, 0.09], [0.145, 0.12, 0.2]);
    this.ell(this.head, skullM, [0, -0.012, 0.3], [0.09, 0.075, 0.19]);
    this.ell(this.head, darkM, [0, 0.0, 0.46], [0.075, 0.06, 0.07]);
    for (const sd of [1, -1]) {
      this.ell(this.head, darkM, [sd * 0.085, 0.085, 0.2], [0.05, 0.026, 0.09], [0, sd * 0.2, sd * -0.3]); // brow ridges
      this.ell(this.head, eyeM, [sd * 0.105, 0.05, 0.19], [0.03, 0.034, 0.03]);
      this.ell(this.head, this.flat(0x0a0608, 0.3, 0), [sd * 0.125, 0.052, 0.19], [0.008, 0.028, 0.012]);
      this.ell(this.head, this.flat(0x203030, 0.4, 0.1), [sd * 0.03, 0.02, 0.52], [0.012, 0.012, 0.012]); // nostrils
      // antlers
      const horn = taperedTube(
        [new THREE.Vector3(sd * 0.06, 0.1, 0.02), new THREE.Vector3(sd * 0.1, 0.2, -0.08), new THREE.Vector3(sd * 0.15, 0.3, -0.24), new THREE.Vector3(sd * 0.17, 0.34, -0.42)],
        [0.026, 0.02, 0.012, 0.003],
        { radial: 7, tubular: 14 }
      );
      this.mesh(this.head, horn, brassM, [0, 0, 0], 1, [0, 0, 0], false);
      const prong = taperedTube(
        [new THREE.Vector3(sd * 0.12, 0.22, -0.1), new THREE.Vector3(sd * 0.2, 0.3, -0.04), new THREE.Vector3(sd * 0.27, 0.36, 0.06)],
        [0.014, 0.01, 0.002],
        { radial: 6, tubular: 8 }
      );
      this.mesh(this.head, prong, brassM, [0, 0, 0], 1, [0, 0, 0], false);
      // frills: fans swept back from the cheeks
      for (let k = 0; k < 2; k++) {
        const g = new THREE.Group();
        g.position.set(sd * 0.13, -0.01 + k * 0.05, 0.06 - k * 0.04);
        const fgeo = finGeometry(0.4 - k * 0.12, 0.2, 0.05, 0.006);
        fgeo.rotateX(Math.PI / 2); // lie in the XZ plane, trailing toward -Z
        this.mesh(
          g,
          fgeo,
          new THREE.MeshStandardMaterial({ color: tint(glow, 0xffffff, 0.2), transparent: true, opacity: 0.62, side: THREE.DoubleSide, emissive: glow, emissiveIntensity: 0.5, depthWrite: false }),
          [0, 0, 0],
          1,
          [0, 0, 0],
          false
        );
        this.head.add(g);
        g.userData.sd = sd;
        g.userData.k = k;
        this.frills.push(g);
      }
      // whiskers: five springy segments each, trailing back from the snout
      const chain: THREE.Group[] = [];
      let parent: THREE.Object3D = this.head;
      for (let k = 0; k < 5; k++) {
        const g = new THREE.Group();
        if (k === 0) g.position.set(sd * 0.06, -0.035, 0.42);
        else g.position.set(0, 0, -0.14);
        const geo = limbGeometry(0.15, 0.011 - k * 0.0015, 0.006 - k * 0.001);
        geo.rotateX(Math.PI / 2);
        this.mesh(g, geo, brassM, [0, 0, 0], 1, [0, 0, 0], false);
        parent.add(g);
        parent = g;
        chain.push(g);
      }
      this.whiskers.push(chain);
      // upper fangs
      for (let k = 0; k < 4; k++) {
        const t = new THREE.Mesh(crystalGeometry(0.05 - k * 0.006, 0.012, 4), toothM);
        t.position.set(sd * (0.065 - k * 0.006), -0.075, 0.18 + k * 0.07);
        t.rotation.x = Math.PI;
        this.head.add(t);
      }
    }
    // lower jaw + teeth
    this.jaw.position.set(0, -0.07, 0.1);
    this.ell(this.jaw, skullM, [0, -0.012, 0.18], [0.085, 0.036, 0.2]);
    for (const sd of [1, -1]) {
      for (let k = 0; k < 3; k++) {
        const t = new THREE.Mesh(crystalGeometry(0.04 - k * 0.006, 0.01, 4), toothM);
        t.position.set(sd * (0.06 - k * 0.006), 0.02, 0.1 + k * 0.08);
        this.jaw.add(t);
      }
    }
    // the pearl set in the brow
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 8, 16), brassM);
    ring.position.set(0, 0.13, 0.12);
    ring.rotation.x = Math.PI / 2 - 0.5;
    this.head.add(ring);
    this.ell(this.head, this.glowMat(new THREE.Color(0xdffcff), 1.9), [0, 0.142, 0.125], [0.042, 0.042, 0.042]);
    this.pose(REST);
  }

  protected pose(c: SoftCtx): void {
    const sp = this.spine;
    const n = sp.n;
    const L = this.L;
    const dw = c.dead;
    const freq = lerp(0.5, 1.3, clamp(c.spd, 0, 1)) * (1 + c.combat * 0.2) * (1 + c.strike * 0.9 + c.flare * 0.3) * (1 - dw * 0.9);
    this.phase += c.dt * freq * TAU;
    this.flap += c.dt * (2.4 + c.spd * 2 + c.flare * 3);
    this.flare = c.flare * 0.8 + c.roar + c.hurt * 0.5 + c.combat * 0.15;
    const A0 = (0.1 + 0.05 * c.spd) * (1 - 0.8 * c.strike) * (1 - dw * 0.85);
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const amp = (0.22 + 0.78 * Math.pow(u, 1.15)) * A0 * L;
      let x = amp * Math.sin(this.phase - u * TAU * 1.2);
      // the coil of a wind-up: a tight S that pulls the head back; hurt: a spasm
      x += c.wind * 0.55 * Math.sin(u * TAU * 0.9 + 0.4) * L * 0.2 * Math.sin(Math.PI * u);
      x += c.hurt * 0.4 * Math.sin(u * 9 + c.t * 25) * u * 0.4 - c.bank * 0.7 * u * u * L * 0.5;
      let y = Math.sin(this.phase * 0.5 - u * 3.0) * 0.03 * L * (0.3 + u) + c.pitch * 0.5 * u * L * 0.4 + dw * 0.28 * Math.sin(u * 4) * u;
      // roar / wind-up: the neck rears (the head is the anchor, so the body dips below it)
      const rear = Math.max(c.roar * 0.85, c.wind * 0.55);
      y -= rear * 0.55 * Math.sin(Math.PI * Math.min(1, u / 0.42));
      y -= c.slam * 0.35 * Math.sin(Math.PI * Math.min(1, u / 0.5)); // slam: it drives its head down
      sp.pts[i].set(x, y, -u * L * (1 - 0.18 * c.wind * (1 - u) - 0.05 * c.roar));
      sp.roll[i] = 0.25 * Math.sin(this.phase - u * 3) * u * (1 - dw);
    }
    const x0 = sp.pts[0].x;
    const y0 = sp.pts[0].y;
    for (let i = 0; i <= n; i++) {
      sp.pts[i].x -= x0;
      sp.pts[i].y -= y0;
    }
    sp.solve();
    this.body.update();
    for (const f of this.fins) f.update();
    this.placeHead();
    const look = Math.sin(c.t * 0.6) * 0.18 * (1 - dw) * (1 - c.strike);
    this.head.rotateY(look);
    this.head.rotateX(-0.25 * c.strike + 0.15 * c.slam);
    this.jaw.rotation.x = 0.06 + 0.55 * c.roar + 0.5 * c.wind + 0.3 * c.strike + 0.12 * c.combat + 0.5 * dw + 0.03 * Math.sin(c.t * 2.2);
    for (const g of this.frills) {
      const sd = g.userData.sd as number;
      const k = g.userData.k as number;
      g.rotation.set(0, sd * (0.5 + 0.45 * this.flare + 0.08 * Math.sin(this.flap * 0.7 + k)), sd * -0.1);
    }
    for (let s = 0; s < 2; s++) {
      const sd = s === 0 ? 1 : -1;
      for (let k = 0; k < 5; k++) {
        const g = this.whiskers[s][k];
        const lag = this.phase * 0.8 - k * 0.7 + s;
        g.rotation.set(0.28 + 0.2 * Math.sin(lag) + 0.4 * c.spd, sd * (0.32 - k * 0.04) + 0.22 * Math.sin(lag + 1.1) - c.bank * 0.5, 0);
      }
    }
    const bob = Math.sin(c.t * 1.1) * 0.05;
    this.group.position.set(0, lerp(this.hoverY + bob + 0.34 * c.roar + 0.18 * c.wind - 0.12 * c.slam - c.combat * 0.1, this.lieY(), dw), -0.25 * c.hurt + 0.3 * c.strike);
    this.group.rotation.set(lerp(c.pitch - 0.2 * c.roar + 0.3 * c.strike, 0.05, dw), 0, lerp(c.bank * 0.9 + c.dodge * TAU, Math.PI * 0.95, dw), 'YXZ');
  }

  protected fx(c: SoftCtx): void {
    if (c.dead > 0.5) return;
    if (Math.random() > c.dt * (10 + c.spd * 20 + c.flare * 40)) return;
    const sp = this.spine;
    sp.at(4 + Math.random() * 22, _p);
    _p.y += 0.1 + Math.random() * 0.15;
    this.world(_p, _q);
    _w.set((Math.random() - 0.5) * 0.3, 0.15 + Math.random() * 0.25, (Math.random() - 0.5) * 0.3);
    _col.copy(Math.random() < 0.55 ? this.cGlow : new THREE.Color(0xffe39a)).multiplyScalar(1.3);
    this.spark(_q, _w, 0.8 + Math.random() * 0.7, 0.1 + Math.random() * 0.07, _col);
  }
}

// =====================================================================================================================
export class AnglerRig extends SoftRig {
  public readonly hoverY = 1.4;
  private readonly body: FlexTube;
  private readonly stalk: FlexTube;
  private readonly fins: FlexFin[] = [];
  private readonly lure: THREE.Group[] = [];
  private readonly orb: THREE.Mesh;
  private readonly halo: THREE.Sprite;
  private readonly core: THREE.Sprite;
  private flap = 0;
  private flare = 0;
  private lureGlow = 1;

  constructor(def: CompanionDefinition, root: THREE.Object3D) {
    super(def, root, new Spine(14), 110);
    const sp = this.spine;
    const hide = this.cPrimary;
    const belly = this.cSecondary;
    const glow = this.cGlow;
    const bell = (u: number): number => Math.pow(Math.sin(Math.PI * Math.pow(c01(u), 0.7)), 0.55);
    const RXf = (u: number): number => 0.3 * bell(u);
    const RYf = (u: number): number => 0.34 * bell(u);

    const paint = (u: number, a: number, o: Rgba): void => {
      const sn = Math.sin(a);
      const mott = 0.78 + 0.22 * Math.sin(u * 23 + a * 3) * Math.sin(u * 13 - a * 5 + 1);
      _col.copy(hide).multiplyScalar(mott * (0.75 + 0.35 * c01(sn * 0.5 + 0.5)));
      _col.lerp(belly, sstep(-0.2, -0.95, sn) * 0.75);
      // faint glowing seam along the flank
      _col.lerp(glow, Math.exp(-Math.pow((sn + 0.12) / 0.07, 2)) * 0.18);
      o.r = _col.r;
      o.g = _col.g;
      o.b = _col.b;
    };
    this.body = new FlexTube(sp, { i0: 0, i1: 9, radial: 20, rx: RXf, ry: RYf, paint }, this.skin(0.32, 0.18));
    this.group.add(this.body.mesh);
    this.stalk = new FlexTube(
      sp,
      {
        i0: 8,
        i1: 14,
        radial: 10,
        rx: (u) => 0.13 * (1 - u * 0.86),
        ry: (u) => 0.15 * (1 - u * 0.86),
        paint: (u, a, o) => {
          _col.copy(hide).multiplyScalar(0.8);
          o.r = _col.r;
          o.g = _col.g;
          o.b = _col.b;
        },
      },
      this.skin(0.4, 0.1)
    );
    this.group.add(this.stalk.mesh);

    // ---- fins ----
    const fm = this.veil(glow, 0.6);
    const root0 = shade(hide, 0.9).lerp(glow, 0.12);
    const mk = (f0: number, f1: number, st: number, side: number, base: (u: number) => number, h: (u: number) => number, rk: (u: number) => number, splay?: (u: number) => number, a0 = 0.92, a1 = 0.25): void => {
      const fin = new FlexFin(sp, { f0, f1, stations: st, side, base, height: h, rake: rk, splay, colorRoot: root0, colorTip: glow, alphaRoot: a0, alphaTip: a1 }, fm);
      fin.mesh.renderOrder = 4;
      this.group.add(fin.mesh);
      this.fins.push(fin);
    };
    for (const sd of [1, -1]) {
      mk(2.4, 4.2, 7, sd, () => 0.27, (u) => (0.3 * Math.pow(Math.sin(Math.PI * (0.08 + 0.84 * u)), 0.7)) * (0.7 + 0.3 * Math.sin(this.flap + (sd > 0 ? 0 : 0.8)) + this.flare * 0.5), (u) => 0.1 + 0.2 * u, (u) => -0.05 + 0.06 * Math.sin(this.flap * 1.2 + (sd > 0 ? 0 : 0.8)), 0.95, 0.2);
    }
    mk(4.4, 7, 6, 0, () => 0.3, (u) => 0.13 * Math.sin(Math.PI * u), () => 0.1);
    const lobe = (k: number) => (u: number): number => k * (0.05 + 0.95 * Math.sin(Math.PI * (0.1 + 0.9 * u))) * (1 + this.flare * 0.2);
    mk(11.6, 14, 10, 0, () => 0.02, lobe(0.4), (u) => 0.04 + 0.34 * u, undefined, 0.92, 0.5);
    mk(11.6, 14, 10, -2, () => 0.02, lobe(0.34), (u) => 0.04 + 0.3 * u, undefined, 0.92, 0.5);

    // ---- the face: a deep toothed maw ----
    const toothM = this.flat(0xf1eadb, 0.35, 0.05);
    const skullM = this.flat(shade(hide, 0.9), 0.38, 0.15);
    const insideM = this.glowMat(tint(glow, 0x2a0a40, 0.8), 0.55);
    this.ell(this.head, insideM, [0, -0.06, -0.19], [0.2, 0.06, 0.2]);
    // upper teeth along the front rim of the head
    for (let k = 0; k < 9; k++) {
      const th = (k / 8 - 0.5) * Math.PI * 1.15;
      const t = new THREE.Mesh(crystalGeometry(0.075 + 0.02 * Math.cos(th), 0.014, 4), toothM);
      t.position.set(Math.sin(th) * 0.24, -0.07, -0.19 + Math.cos(th) * 0.2 - 0.02);
      t.rotation.set(Math.PI + Math.cos(th) * 0.12, 0, -Math.sin(th) * 0.18);
      this.head.add(t);
    }
    // the lower jaw: a deep bowl that sticks out past the nose (the angler's under-bite)
    this.jaw.position.set(0, -0.08, -0.4);
    const bowl = new THREE.SphereGeometry(1, 22, 12, 0, TAU, Math.PI / 2, Math.PI / 2);
    const bowlM = new THREE.MeshStandardMaterial({ color: shade(hide, 0.85), roughness: 0.4, metalness: 0.15, side: THREE.DoubleSide });
    this.flashMats.push(bowlM);
    this.mesh(this.jaw, bowl, bowlM, [0, 0.0, 0.26], [0.23, 0.17, 0.32]);
    for (let k = 0; k < 11; k++) {
      const th = (k / 10 - 0.5) * Math.PI * 1.25;
      const t = new THREE.Mesh(crystalGeometry(0.09 + 0.03 * Math.cos(th), 0.015, 4), toothM);
      t.position.set(Math.sin(th) * 0.22, 0.0, 0.26 + Math.cos(th) * 0.3);
      t.rotation.set(Math.cos(th) * -0.15, 0, -Math.sin(th) * 0.16);
      this.jaw.add(t);
    }
    // eyes: small, pale, cold
    for (const sd of [1, -1]) {
      this.ell(this.head, this.glowMat(new THREE.Color(0xe8fbff), 1.3), [sd * 0.18, 0.2, -0.17], [0.04, 0.04, 0.04]);
      this.ell(this.head, this.flat(0x05030a, 0.2, 0), [sd * 0.205, 0.205, -0.17], [0.018, 0.02, 0.02]);
      this.ell(this.head, skullM, [sd * 0.17, 0.215, -0.15], [0.07, 0.03, 0.06], [0, 0, sd * -0.3]);
    }
    // photophores along the flanks (static: this body barely bends)
    const dotM = this.glowMat(glow, 1.5);
    for (let k = 0; k < 8; k++) {
      const d = 0.16 + k * 0.1;
      const u = d / 1.035;
      for (const sd of [1, -1]) {
        const al = -0.18 - 0.05 * Math.sin(k * 1.7);
        const x = Math.cos(al) * RXf(u) * 1.0 * sd;
        const y = Math.sin(al) * RYf(u) * 1.0;
        this.ell(this.group, dotM, [x, y, -d + 0.0], [0.014, 0.014, 0.014]);
      }
    }
    // ---- the lure: a springy stalk with a glowing lantern ----
    const stalkM = this.flat(shade(hide, 1.1), 0.4, 0.2);
    let parent: THREE.Object3D = this.head;
    for (let k = 0; k < 4; k++) {
      const g = new THREE.Group();
      g.position.set(0, k === 0 ? 0.3 : 0.17, k === 0 ? -0.15 : 0);
      this.mesh(g, limbUp(0.19, 0.022 - k * 0.003, 0.014 - k * 0.002), stalkM, [0, 0, 0], 1, [0, 0, 0], false);
      parent.add(g);
      parent = g;
      this.lure.push(g);
    }
    const tip = new THREE.Group();
    tip.position.set(0, 0.2, 0);
    parent.add(tip);
    this.orb = this.ell(tip, this.glowMat(tint(glow, 0xffffff, 0.55), 2.0), [0, 0.04, 0], [0.07, 0.07, 0.07]);
    // (the halo is normal-blended so it stays violet on a bright sky; a small additive core sits inside it)
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: glow, depthWrite: false, transparent: true, toneMapped: false, opacity: 0.6 }));
    this.halo.scale.setScalar(0.62);
    this.halo.position.set(0, 0.04, 0);
    this.halo.renderOrder = 6;
    tip.add(this.halo);
    this.core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false, opacity: 0.9 }));
    this.core.scale.setScalar(0.22);
    this.core.position.set(0, 0.04, 0);
    this.core.renderOrder = 7;
    tip.add(this.core);
    this.pose(REST);
  }

  protected pose(c: SoftCtx): void {
    const sp = this.spine;
    const n = sp.n;
    const dw = c.dead;
    const freq = lerp(0.45, 1.1, clamp(c.spd, 0, 1)) * (1 + c.combat * 0.2) * (1 + c.strike * 1.2) * (1 - dw * 0.9);
    this.phase += c.dt * freq * TAU;
    this.flap += c.dt * (3 + c.spd * 2 + c.flare * 4) * (1 - dw * 0.8);
    this.flare = c.flare * 0.8 + c.roar + c.hurt * 0.5 + c.combat * 0.1;
    const A0 = (0.07 + 0.05 * c.spd) * (1 - 0.6 * c.strike) * (1 - dw * 0.8);
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const amp = Math.pow(u, 2.2) * A0 * 1.8;
      const x = amp * Math.sin(this.phase - u * 2.6) - c.bank * 0.5 * u * u + c.hurt * 0.2 * Math.sin(u * 8 + c.t * 25) * u;
      const y = Math.sin(this.phase * 0.5 - u * 2) * 0.03 * u + c.pitch * 0.4 * u * 0.4 + dw * 0.1 * u;
      sp.pts[i].set(x, y, -u * 1.6);
      sp.roll[i] = 0;
    }
    sp.solve();
    this.body.update();
    this.stalk.update();
    for (const f of this.fins) f.update();
    this.placeHead();
    // jaw: gapes in a wind-up / roar, snaps shut on the strike
    let open = 0.1 + 0.05 * Math.sin(c.t * 1.4) + 0.12 * c.combat;
    if (c.kind === 'dive' || c.kind === 'swipe' || c.kind === 'pounce' || c.kind === 'slam' || c.kind === 'gore') {
      open += 0.78 * pulse(c.u, 0.08, 0.3, 0.56, 0.64);
      this.lureGlow = 1 + 1.4 * pulse(c.u, 0.05, 0.3, 0.6, 0.9);
    } else {
      open += 0.8 * c.roar;
      this.lureGlow = 1 + 1.3 * c.roar + 0.45 * c.combat;
    }
    this.jaw.rotation.x = open + 0.4 * dw;
    // the stalk: arches over the face, swinging with a lag, whipping forward on the strike
    for (let k = 0; k < 4; k++) {
      const g = this.lure[k];
      const lag = c.t * 1.7 - k * 0.9;
      const lead = k === 0 ? 0.55 : 0.45;
      g.rotation.set(lead + 0.1 * Math.sin(lag) + 0.22 * c.strike + 0.18 * c.wind - c.pitch * 0.8 - 0.25 * c.hurt, 0.08 * Math.sin(lag * 0.8 + 1), 0.06 * Math.sin(lag + 2) - c.bank * 0.4);
    }
    const gl = this.lureGlow * (0.88 + 0.12 * Math.sin(c.t * 5.3)) * (1 - dw * 0.8);
    this.orb.scale.setScalar(0.07 * (0.7 + 0.3 * gl));
    this.halo.scale.setScalar(0.5 + 0.34 * gl);
    this.core.scale.setScalar(0.16 + 0.1 * gl);
    (this.halo.material as THREE.SpriteMaterial).opacity = c01(0.4 + 0.2 * gl) * (1 - dw * 0.9);
    (this.core.material as THREE.SpriteMaterial).opacity = c01(0.5 + 0.3 * gl) * (1 - dw * 0.9);
    const bob = Math.sin(c.t * 0.9) * 0.07 + Math.sin(this.phase) * 0.015;
    this.group.position.set(0, lerp(this.hoverY + bob + 0.1 * c.wind - 0.1 * c.strike - c.combat * 0.1, this.lieY() + 0.05, dw), -0.2 * c.hurt + 0.35 * c.strike);
    this.group.rotation.set(lerp(c.pitch - 0.18 * c.wind + 0.22 * c.strike - 0.15 * c.roar, 0.05, dw), 0, lerp(c.bank * 0.8 + c.dodge * TAU + Math.sin(c.t * 0.7) * 0.04, Math.PI * 0.97, dw), 'YXZ');
  }

  protected fx(c: SoftCtx): void {
    if (c.dead > 0.5) return;
    // dust of the dark is drawn into the maw
    if (Math.random() > c.dt * (7 + c.flare * 24 + c.spd * 8)) return;
    const ang = Math.random() * TAU;
    const r = 0.9 + Math.random() * 0.8;
    _p.set(Math.cos(ang) * r, Math.sin(ang) * r * 0.6, -0.1 + Math.random() * 0.6);
    this.world(_p, _q);
    // flow toward the mouth
    _w.set(-Math.cos(ang) * 0.5, -Math.sin(ang) * 0.3, -0.15).applyQuaternion(this.group.getWorldQuaternion(new THREE.Quaternion()));
    _col.copy(Math.random() < 0.6 ? this.cGlow : new THREE.Color(0xb39bff)).multiplyScalar(1.3);
    this.spark(_q, _w, 1.2 + Math.random() * 0.8, 0.1 + Math.random() * 0.07, _col);
  }
}

void lerp;
