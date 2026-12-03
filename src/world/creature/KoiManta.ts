// The Aether Koi (a carp that swims through the air in slow S-curves, trailing veils of light) and the Tempest Manta (a
// stormglider whose wings roll with a travelling wave and crackle with lightning). Both are boneless: a Spine re-skinned
// every frame (see FlexTube).
import * as THREE from 'three';
import type { CompanionDefinition } from '../../core/types';
import { TAU, clamp, lerp, sstep } from '../ronin/RoninKit';
import { crystalGeometry, limbGeometry, tint } from './CreatureKit';
import { FlexFin, FlexTube, Spine } from './FlexTube';
import type { Rgba } from './FlexTube';
import { SoftRig, ease, prof, seg } from './SoftRig';
import type { SoftCtx } from './SoftRig';

const c01 = (x: number): number => clamp(x, 0, 1);
const _p = new THREE.Vector3();
const _q = new THREE.Vector3();
const _w = new THREE.Vector3();
const _col = new THREE.Color();

// =====================================================================================================================
export class KoiRig extends SoftRig {
  public readonly hoverY = 1.35;
  private readonly L = 1.5;
  private readonly body: FlexTube;
  private readonly fins: FlexFin[] = [];
  private readonly barbels: THREE.Group[][] = [];
  private flap = 0;
  private flare = 0;
  private lobe = 0;

  constructor(def: CompanionDefinition, root: THREE.Object3D) {
    super(def, root, new Spine(20), 110);
    const sp = this.spine;
    const L = this.L;
    const white = tint(this.cSecondary, 0xffffff, 0.55);
    const patch = this.cPrimary;
    const dark = new THREE.Color(0x1d1626);
    const glow = this.cGlow;
    const R = 0.19;
    const bell = (u: number): number => Math.pow(Math.sin(Math.PI * Math.pow(c01(u), 0.6)), 0.65);

    const paint = (u: number, a: number, o: Rgba): void => {
      const back = c01(Math.sin(a) * 0.5 + 0.5);
      const n1 = Math.sin(u * 10.5 + Math.sin(a + 0.7) * 1.6) + Math.sin(u * 4.3 + 1.7 + Math.cos(a) * 1.2);
      const inPatch = sstep(0.12, 0.5, n1 * 0.5 + back * 0.62 - 0.32);
      const cap = sstep(0.2, 0.1, u) * back;
      _col.copy(white).lerp(patch, Math.max(inPatch, cap));
      const fleck = Math.sin(u * 47 + a * 6) * Math.sin(u * 31 - a * 4) > 0.84 && back > 0.55 ? 0.85 : 0;
      if (fleck) _col.lerp(dark, fleck);
      const sheen = 1 + 0.06 * Math.sin(u * 120) * Math.sin(a * 11);
      const k = (0.84 + 0.16 * back) * sheen;
      o.r = _col.r * k;
      o.g = _col.g * k;
      o.b = _col.b * k;
    };
    this.body = new FlexTube(
      sp,
      { i0: 0, i1: 15, radial: 14, rx: (u) => R * 0.8 * bell(u), ry: (u) => R * bell(u), paint },
      this.skin(0.34, 0.14)
    );
    this.group.add(this.body.mesh);

    // ---- fins: gold at the root fading to translucent aether at the tip ----
    const fm = this.veil(tint(glow, 0xff9a3c, 0.55), 0.3);
    const gold = tint(this.cPrimary, 0xffd36b, 0.5);
    const tipC = tint(this.cPrimary, 0xffb347, 0.4);
    const mkFin = (f0: number, f1: number, st: number, side: number, base: (u: number) => number, h: (u: number) => number, rk: (u: number) => number, splay?: (u: number) => number, a0 = 0.92, a1 = 0.42): FlexFin => {
      const fin = new FlexFin(sp, { f0, f1, stations: st, side, base, height: h, rake: rk, splay, colorRoot: gold, colorTip: tipC, alphaRoot: a0, alphaTip: a1 }, fm);
      fin.mesh.renderOrder = 4;
      this.group.add(fin.mesh);
      this.fins.push(fin);
      return fin;
    };
    // dorsal ribbon
    mkFin(2.2, 12.2, 14, 0, (u) => R * bell(0.1 + u * 0.7) * 0.9, (u) => 0.2 * Math.pow(Math.sin(Math.PI * (0.08 + u * 0.9)), 0.8) * (0.8 + this.flare * 0.5), () => 0.1);
    // anal fin
    mkFin(8, 12, 7, -2, () => 0.07, (u) => 0.1 * Math.sin(Math.PI * u), () => 0.07);
    // pectoral fins (they flutter)
    for (const sd of [1, -1]) {
      mkFin(
        2.1,
        3.5,
        6,
        sd,
        () => R * 0.7,
        (u) => (0.2 + 0.13 * Math.sin(Math.PI * u)) * (0.7 + 0.3 * Math.sin(this.flap + (sd > 0 ? 0 : 0.6)) + this.flare * 0.5),
        (u) => 0.12 + 0.2 * u,
        (u) => -0.05 - 0.08 * u + 0.07 * Math.sin(this.flap * 1.1 + (sd > 0 ? 0 : 0.6)),
        0.9,
        0.15
      );
    }
    // the tail veil: three long ribbons (upper lobe, lower lobe and a centre streamer)
    const lobeH = (k: number) => (u: number) => k * (0.04 + Math.sin(Math.PI * (0.12 + 0.88 * u)) * 0.9) * (1 + this.lobe * 0.25);
    mkFin(12.6, 19.4, 12, 0, () => 0.025, lobeH(0.36), (u) => 0.08 + 0.5 * u, undefined, 0.92, 0.4);
    mkFin(12.6, 19.4, 12, -2, () => 0.025, lobeH(0.3), (u) => 0.06 + 0.46 * u, undefined, 0.92, 0.4);
    mkFin(12.8, 20, 12, 0, () => 0.01, (u) => 0.03 + 0.06 * u, (u) => 0.1 + 0.85 * u, undefined, 0.85, 0.15);

    // ---- head: eyes, whiskers, mouth ----
    const irisM = this.glowMat(new THREE.Color(0xffc94a));
    const pupilM = new THREE.MeshStandardMaterial({ color: 0x07070b, roughness: 0.2 });
    for (const sd of [1, -1]) {
      this.ell(this.head, irisM, [sd * 0.112, 0.045, -0.115], [0.032, 0.032, 0.032]);
      this.ell(this.head, pupilM, [sd * 0.134, 0.047, -0.115], [0.018, 0.019, 0.019]);
    }
    const lipM = this.skin(0.4, 0.05);
    const lipGeo = limbGeometry(0.1, 0.05, 0.04, { sx: 1.1, sz: 0.8 });
    lipGeo.rotateX(-Math.PI / 2);
    const lipC = new Float32Array((lipGeo.attributes.position as THREE.BufferAttribute).count * 4);
    for (let i = 0; i < lipC.length; i += 4) {
      lipC[i] = patch.r;
      lipC[i + 1] = patch.g;
      lipC[i + 2] = patch.b;
      lipC[i + 3] = 1;
    }
    lipGeo.setAttribute('color', new THREE.BufferAttribute(lipC, 4));
    this.mesh(this.jaw, lipGeo, lipM, [0, -0.028, -0.03]);
    this.jaw.position.set(0, -0.01, -0.01);
    // barbels: two whiskers made of three springy segments each
    const barbM = this.skin(0.5, 0);
    for (const sd of [1, -1]) {
      const chain: THREE.Group[] = [];
      let parent: THREE.Object3D = this.head;
      for (let k = 0; k < 3; k++) {
        const g = new THREE.Group();
        g.position.set(k === 0 ? sd * 0.045 : 0, k === 0 ? -0.03 : -0.09, k === 0 ? 0.012 : 0);
        const geo = limbGeometry(0.1, 0.01 - k * 0.002, 0.005 - k * 0.001);
        const col = new Float32Array((geo.attributes.position as THREE.BufferAttribute).count * 4);
        for (let i = 0; i < col.length; i += 4) {
          col[i] = gold.r;
          col[i + 1] = gold.g;
          col[i + 2] = gold.b;
          col[i + 3] = 1;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
        this.mesh(g, geo, barbM, [0, 0, 0], 1, [0, 0, 0], false);
        parent.add(g);
        parent = g;
        chain.push(g);
      }
      this.barbels.push(chain);
    }
    this.pose(this.rest());
  }

  private rest(): SoftCtx {
    return { dt: 0.016, t: 0, spd: 0, combat: 0, dead: 0, bank: 0, pitch: 0, yawRate: 0, phase: 0, wind: 0, strike: 0, flare: 0, roar: 0, hurt: 0, dodge: 0, slam: 0, u: -1, kind: null };
  }

  protected pose(c: SoftCtx): void {
    const sp = this.spine;
    const n = sp.n;
    const L = this.L;
    const dw = c.dead;
    const freq = lerp(0.85, 2.0, clamp(c.spd, 0, 1)) * (1 + c.combat * 0.25) * (1 + c.strike * 1.0 + c.flare * 0.4) * (1 - dw);
    this.phase += c.dt * freq * TAU;
    this.flap += c.dt * (3.2 + c.spd * 2.4 + c.flare * 4) * (1 - dw * 0.8);
    this.flare = c.flare * 0.8 + c.roar * 0.9 + c.hurt * 0.6 + c.combat * 0.15;
    this.lobe = this.flare;
    const A0 = (0.05 + 0.045 * c.spd) * (1 - 0.75 * c.strike) * (1 - dw * 0.9) + 0.035 * c.hurt;
    const curl = (c.wind * 0.8 - c.hurt * 0.55 - c.bank * 0.9 + c.dodge * 0) * L * 0.5;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const amp = (0.12 + 0.88 * Math.pow(u, 1.6)) * A0 * L * 2.2;
      const x = amp * Math.sin(this.phase - u * TAU * 0.85) + curl * u * u + (dw > 0 ? Math.sin(u * 5 + this.t) * 0.02 * dw : 0);
      const y = Math.sin(this.phase * 0.5 - u * 2.4) * 0.018 * L * u + (c.pitch * 0.5 - 0.1 * c.roar + 0.08 * c.wind) * u * L * 0.5 + dw * 0.1 * u * L;
      sp.pts[i].set(x, y, -u * L * (1 - 0.04 * c.wind));
      sp.roll[i] = 0.3 * Math.sin(this.phase - u * 2.2) * u * (1 - dw) + c.dodge * 0;
    }
    // the head is the anchor of the body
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
    this.head.rotation.x += 0;
    this.jaw.rotation.x = 0.1 + 0.45 * c.roar + 0.25 * c.strike + 0.12 * c.combat + 0.4 * dw;
    // whiskers
    for (let s = 0; s < 2; s++) {
      const sd = s === 0 ? 1 : -1;
      for (let k = 0; k < 3; k++) {
        const g = this.barbels[s][k];
        const lag = this.phase * 0.7 - k * 0.9 + (s ? 1.3 : 0);
        g.rotation.set(0.6 + 0.25 * Math.sin(lag) - 0.5 * c.spd, 0, sd * (0.5 - k * 0.1) + 0.2 * Math.sin(lag + 1.2));
      }
    }
    // the whole body
    const bob = Math.sin(c.t * 1.25) * 0.05 + Math.sin(this.phase * 0.5) * 0.015;
    const dropY = -0.2 * c.strike + 0.07 * c.wind - 0.08 * c.hurt;
    this.group.position.set(0, lerp(this.hoverY + bob + dropY - c.combat * 0.1, this.lieY(), dw), -0.18 * c.hurt + 0.2 * c.strike);
    this.group.rotation.set(lerp(c.pitch + 0.25 * c.strike - 0.2 * c.roar, 0.1, dw), 0, lerp(c.bank + c.dodge * TAU, Math.PI * 0.96, dw), 'YXZ');
    void seg;
    void ease;
  }

  protected fx(c: SoftCtx): void {
    if (c.dead > 0.5) return;
    const n = Math.random() < c.dt * (16 + c.spd * 26 + c.flare * 60);
    if (!n) return;
    const sp = this.spine;
    const f = 4 + Math.random() * 15;
    sp.at(f, _p);
    _p.y += (Math.random() - 0.3) * 0.16;
    _p.x += (Math.random() - 0.5) * 0.3;
    this.world(_p, _q);
    _w.set((Math.random() - 0.5) * 0.4, 0.1 + Math.random() * 0.35, (Math.random() - 0.5) * 0.4);
    _col.copy(Math.random() < 0.5 ? this.cGlow : tint(this.cPrimary, 0xffe08a, 0.6)).multiplyScalar(1.35);
    this.spark(_q, _w, 0.9 + Math.random() * 0.8, 0.1 + Math.random() * 0.07, _col);
  }
}

// =====================================================================================================================
export class MantaRig extends SoftRig {
  public readonly hoverY = 1.95;
  private readonly body: FlexTube;
  private readonly tail: FlexTube;
  private readonly horns: THREE.Group[] = [];
  private fa = 0.34; // flap amplitude
  private fp = 0; // flap phase
  private fd = 0; // droop (+up / -down) of the wing tips
  private readonly span = 1.2;
  private readonly arcs: THREE.Line[] = [];
  private arcT = 0;
  private charge = 0;

  constructor(def: CompanionDefinition, root: THREE.Object3D) {
    super(def, root, new Spine(14), 80);
    const sp = this.spine;
    const back = this.cPrimary;
    const belly = tint(this.cSecondary, 0xffffff, 0.7);
    const glow = this.cGlow;
    const dark = shade(back, 0.45);
    // planform + thickness profiles (u along the body, nose -> tail root)
    const span = this.span;
    const RX: [number, number][] = [[0, 0.05], [0.06, 0.2], [0.14, 0.5], [0.3, 0.98], [0.46, 1.2], [0.62, 0.95], [0.82, 0.4], [1, 0.07]];
    const RY: [number, number][] = [[0, 0.05], [0.1, 0.13], [0.2, 0.18], [0.36, 0.18], [0.55, 0.14], [0.78, 0.08], [1, 0.03]];
    const rx = (u: number): number => prof(RX, u);
    const ry = (u: number): number => prof(RY, u);
    const paint = (u: number, a: number, o: Rgba): void => {
      const isBack = Math.sin(a) > 0;
      const edge = sstep(0.6, 1.0, Math.abs(Math.cos(a)));
      if (isBack) {
        _col.copy(back);
        // white shoulder patches (the manta's chevrons)
        const shoulder = sstep(0.08, 0.2, u) * sstep(0.5, 0.36, u) * sstep(0.18, 0.5, Math.abs(Math.cos(a)));
        _col.lerp(new THREE.Color(0xe9f3ff), shoulder * 0.9);
        // spots along the back
        if (Math.sin(u * 40 + a * 5) * Math.sin(u * 23 - a * 7) > 0.88) _col.lerp(dark, 0.7);
        // the glowing rim of the wing
        _col.lerp(glow, edge * 0.85 * sstep(0.12, 0.3, u));
      } else {
        _col.copy(belly);
        if (Math.sin(u * 55 + a * 3) * Math.sin(u * 27 + a * 5) > 0.9) _col.lerp(dark, 0.5);
        _col.lerp(glow, edge * 0.35);
      }
      o.r = _col.r;
      o.g = _col.g;
      o.b = _col.b;
    };
    const lat01 = (lat: number): number => Math.pow(Math.min(1, Math.abs(lat) / span), 1.45);
    this.body = new FlexTube(
      sp,
      {
        i0: 0,
        i1: 8,
        radial: 24,
        rx,
        ry,
        paint,
        lift: (u, lat) => (this.fa * Math.sin(this.fp - Math.abs(lat) * 1.7 - u * 0.5) + this.fd * Math.abs(lat)) * lat01(lat) * 1.1,
        sweep: (u, lat) => 0.2 * Math.pow(Math.min(1, Math.abs(lat) / span), 2.2),
      },
      this.skin(0.62, 0.0)
    );
    this.group.add(this.body.mesh);
    // the whip tail with a glowing bead
    this.tail = new FlexTube(
      sp,
      {
        i0: 8,
        i1: 14,
        radial: 8,
        rx: (u) => 0.04 * (1 - u * 0.85),
        ry: (u) => 0.04 * (1 - u * 0.85),
        paint: (u, a, o) => {
          _col.copy(back).lerp(glow, sstep(0.55, 1, u) * 0.9);
          o.r = _col.r;
          o.g = _col.g;
          o.b = _col.b;
        },
      },
      this.skin(0.4, 0.1)
    );
    this.group.add(this.tail.mesh);

    // head: eyes, cephalic horns, a wide ventral mouth
    const eyeM = this.glowMat(new THREE.Color(0xffe27a));
    for (const sd of [1, -1]) {
      this.ell(this.head, this.glowMat(new THREE.Color(0x0a1020)), [sd * 0.2, 0.1, -0.1], [0.05, 0.045, 0.05]);
      this.ell(this.head, eyeM, [sd * 0.225, 0.11, -0.095], [0.022, 0.022, 0.022]);
    }
    const hornM = this.skin(0.45, 0.12);
    for (const sd of [1, -1]) {
      const g = new THREE.Group();
      g.position.set(sd * 0.1, 0.0, -0.02);
      const geo = limbGeometry(0.34, 0.07, 0.014, { sx: 0.7 });
      geo.rotateX(-Math.PI / 2);
      const cc = new Float32Array((geo.attributes.position as THREE.BufferAttribute).count * 4);
      for (let i = 0; i < cc.length; i += 4) {
        cc[i] = back.r * 0.8;
        cc[i + 1] = back.g * 0.8;
        cc[i + 2] = back.b * 0.8;
        cc[i + 3] = 1;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(cc, 4));
      this.mesh(g, geo, hornM, [0, 0, 0.0], 1, [0, 0, 0], false);
      this.head.add(g);
      this.horns.push(g);
    }
    const mouthGeo = limbGeometry(0.2, 0.06, 0.05, { sx: 3.2, sz: 1.0 });
    mouthGeo.rotateX(-Math.PI / 2);
    const mc = new Float32Array((mouthGeo.attributes.position as THREE.BufferAttribute).count * 4);
    for (let i = 0; i < mc.length; i += 4) {
      mc[i] = belly.r * 0.8;
      mc[i + 1] = belly.g * 0.8;
      mc[i + 2] = belly.b * 0.85;
      mc[i + 3] = 1;
    }
    mouthGeo.setAttribute('color', new THREE.BufferAttribute(mc, 4));
    this.mesh(this.jaw, mouthGeo, this.skin(0.5, 0.05), [0, 0, -0.05]);
    this.jaw.position.set(0, -0.11, 0.02);
    // lightning arcs (jagged lines redrawn every few frames while it is charged)
    const arcM = new THREE.LineBasicMaterial({ color: 0xbfefff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    for (let i = 0; i < 4; i++) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12 * 3), 3));
      const ln = new THREE.Line(g, arcM);
      ln.frustumCulled = false;
      ln.visible = false;
      this.group.add(ln);
      this.arcs.push(ln);
    }
    this.pose({ dt: 0.016, t: 0, spd: 0, combat: 0, dead: 0, bank: 0, pitch: 0, yawRate: 0, phase: 0, wind: 0, strike: 0, flare: 0, roar: 0, hurt: 0, dodge: 0, slam: 0, u: -1, kind: null });
  }

  protected pose(c: SoftCtx): void {
    const sp = this.spine;
    const n = sp.n;
    const dw = c.dead;
    const hz = lerp(0.5, 1.05, clamp(c.spd, 0, 1)) * (1 + c.combat * 0.2) * (1 + 0.7 * c.flare) * (1 - dw);
    this.phase += c.dt * hz * TAU;
    this.fp = this.phase;
    // the downstroke is deeper than the upstroke; tips droop at rest, lift when it glides
    this.fa = lerp(0.36, 0.5, clamp(c.spd, 0, 1)) * (1 - 0.7 * c.strike) * (1 - 0.6 * c.roar) * (1 - 0.8 * dw) + 0.35 * c.hurt * Math.sin(c.t * 30);
    this.fd = lerp(-0.08, 0.05, clamp(c.spd, 0, 1)) - 0.5 * c.strike + 0.42 * c.roar + 0.25 * c.wind + 0.35 * dw;
    this.charge = clamp(c.combat * 0.4 + c.wind + c.strike + c.roar + c.flare * 0.6, 0, 1) * (1 - dw);
    const L = 1.7;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const body = i <= 8 ? i / 8 : 1;
      const tailU = i > 8 ? (i - 8) / 6 : 0;
      const z = -(i <= 8 ? body * 1.15 : 1.15 + tailU * 1.05);
      const y = Math.sin(this.phase - 0.5) * 0.07 * (1 - tailU * 0.5) * (1 - dw) + (i > 8 ? Math.sin(this.phase * 0.8 - tailU * 2.4) * 0.14 * tailU : 0) - c.pitch * u * 0.3 + dw * 0.0;
      const x = i > 8 ? Math.sin(this.phase * 0.6 - tailU * 2.0 + 1) * 0.18 * tailU * (1 - dw) - c.bank * 0.5 * tailU : 0;
      sp.pts[i].set(x, y, z);
      sp.roll[i] = 0;
    }
    void L;
    const y0 = sp.pts[0].y;
    for (let i = 0; i <= n; i++) sp.pts[i].y -= y0;
    sp.solve();
    this.body.update();
    this.tail.update();
    this.placeHead();
    // cephalic horns curl in to feed and out when it flares
    for (let i = 0; i < 2; i++) {
      const sd = i === 0 ? 1 : -1;
      this.horns[i].rotation.set(0.15 + 0.5 * Math.sin(this.phase * 0.5 + i) * 0.2 - 0.35 * c.strike + 0.5 * c.roar, sd * (-0.18 + 0.5 * c.flare + 0.3 * c.roar), sd * (0.2 + 0.2 * c.hurt));
    }
    this.jaw.rotation.x = 0.06 + 0.4 * c.roar + 0.3 * c.strike + 0.5 * dw;
    const bob = Math.sin(this.phase) * 0.12 * (1 - dw) + Math.sin(c.t * 0.9) * 0.03;
    this.group.position.set(0, lerp(this.hoverY + bob - c.combat * 0.2 - 0.45 * c.strike + 0.14 * c.wind, this.lieY() + 0.1, dw), -0.2 * c.hurt + 0.3 * c.strike);
    this.group.rotation.set(lerp(c.pitch + 0.55 * c.strike - 0.25 * c.wind - 0.2 * c.roar, 0, dw), 0, lerp(c.bank * 1.5 + c.dodge * TAU + 0.3 * c.hurt, Math.PI * 0.97, dw), 'YXZ');
    this.updateArcs(c);
  }

  /** wing-tip height at a lateral offset (mirrors the tube's lift for the arcs) */
  private tipY(lat: number): number {
    return (this.fa * Math.sin(this.fp - Math.abs(lat) * 1.7 - 0.2) + this.fd * Math.abs(lat)) * Math.pow(Math.min(1, Math.abs(lat) / this.span), 1.45) * 1.1;
  }

  private updateArcs(c: SoftCtx): void {
    this.arcT -= c.dt;
    const on = this.charge > 0.18;
    for (const ln of this.arcs) ln.visible = on;
    if (!on || this.arcT > 0) return;
    this.arcT = 0.045;
    const sp = this.spine;
    const tip = this.span * 0.97;
    const tipPts: THREE.Vector3[] = [new THREE.Vector3(tip, this.tipY(tip) + 0.03, -0.55 - 0.18), new THREE.Vector3(-tip, this.tipY(-tip) + 0.03, -0.55 - 0.18), sp.pts[14].clone(), sp.pts[0].clone().add(new THREE.Vector3(0, 0.12, 0.02))];
    const pairs: [number, number][] = [[0, 3], [1, 3], [0, 2], [1, 2]];
    for (let k = 0; k < this.arcs.length; k++) {
      const [a, b] = pairs[k];
      const pos = this.arcs[k].geometry.attributes.position as THREE.BufferAttribute;
      const A = tipPts[a];
      const B = tipPts[b];
      const m = pos.count;
      for (let i = 0; i < m; i++) {
        const t = i / (m - 1);
        const j = Math.sin(Math.PI * t) * 0.16 * (0.4 + this.charge);
        pos.setXYZ(i, lerp(A.x, B.x, t) + (Math.random() - 0.5) * j, lerp(A.y, B.y, t) + (Math.random() - 0.5) * j, lerp(A.z, B.z, t) + (Math.random() - 0.5) * j);
      }
      pos.needsUpdate = true;
      const vis = Math.random() < 0.35 + 0.65 * this.charge;
      this.arcs[k].visible = vis;
      if (vis) {
        // a glint on every bend of the bolt, so the lightning reads at a distance (a GL line is one pixel wide)
        for (let i = 1; i < m - 1; i += 2) {
          _p.set(pos.getX(i), pos.getY(i), pos.getZ(i));
          this.world(_p, _q);
          _w.set(0, 0, 0);
          _col.copy(this.cGlow).multiplyScalar(1.6);
          this.spark(_q, _w, 0.11, 0.17, _col);
        }
      }
    }
  }

  protected fx(c: SoftCtx): void {
    if (c.dead > 0.5) return;
    if (Math.random() > c.dt * (8 + this.charge * 50 + c.spd * 14)) return;
    const sp = this.spine;
    const side = Math.random() < 0.5 ? 1 : -1;
    const lat = side * (0.4 + Math.random() * 0.8);
    _p.set(lat, this.tipY(lat), -0.55 - Math.random() * 0.4);
    this.world(_p, _q);
    _w.set((Math.random() - 0.5) * 0.5, -0.1 - Math.random() * 0.3, -0.2 + (Math.random() - 0.5) * 0.4);
    _col.copy(this.cGlow).multiplyScalar(1.4);
    this.spark(_q, _w, 0.5 + Math.random() * 0.5, 0.08 + Math.random() * 0.06, _col);
    void sp;
  }
}

function shade(c: THREE.Color, k: number): THREE.Color {
  return c.clone().multiplyScalar(k);
}

void crystalGeometry;
