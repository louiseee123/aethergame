// Prop templates for the ten biomes. Every template is a handful of primitives baked into one merged, vertex-coloured
// geometry (plus an optional glowing half), ready to be scattered as GPU instances.
import * as THREE from 'three';
import { Batch, rng } from './Batch';

export interface Tpl {
  solid: THREE.BufferGeometry | null;
  glow: THREE.BufferGeometry | null;
  /** rough height & footprint radius (for colliders) */
  h: number;
  r: number;
}

const DUMMY = new THREE.MeshBasicMaterial();
const P = Math.PI;

function make(seed: number, h: number, r: number, fn: (s: Batch, g: Batch, rnd: () => number) => void): Tpl {
  const s = new Batch();
  const g = new Batch();
  fn(s, g, rng(seed));
  const sm = s.mesh(DUMMY);
  const gm = g.mesh(DUMMY);
  s.dispose();
  g.dispose();
  return { solid: sm ? sm.geometry : null, glow: gm ? gm.geometry : null, h, r };
}

const blob = (b: Batch, r: number, col: number, x: number, y: number, z: number, sy = 0.82, det = 1): Batch => b.geo(new THREE.IcosahedronGeometry(r, det), col, x, y, z, { sy });

/** slightly lumpy rock: a squashed dodecahedron with jittered vertices */
function rockGeo(rnd: () => number, r: number, sx = 1, sy = 0.7, sz = 1): THREE.BufferGeometry {
  const g = new THREE.DodecahedronGeometry(r, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 0.84 + rnd() * 0.32;
    p.setXYZ(i, p.getX(i) * k * sx, p.getY(i) * k * sy, p.getZ(i) * k * sz);
  }
  g.computeVertexNormals();
  return g;
}

// ====================================================================================================================
// trees
// ====================================================================================================================
export const pine = (seed: number, c: { trunk: number; a: number; b: number; snow?: boolean }): Tpl =>
  make(seed, 6.5, 0.5, (s, _g, rnd) => {
    const k = 0.9 + rnd() * 0.25;
    s.cyl(0.26 * k, 0.4 * k, 2.4 * k, 7, c.trunk, 0, 1.2 * k, 0);
    ([[1.75, 3.0, 2.6], [1.35, 2.6, 4.2], [0.95, 2.2, 5.6]] as [number, number, number][]).forEach(([r, h, y], i) => {
      s.cone(r * k, h * k, 7, i % 2 ? c.b : c.a, 0, y * k, 0, { ry: rnd() * 3 });
      if (c.snow) s.cone(r * 0.84 * k, h * 0.6 * k, 7, 0xf4f8fc, 0, (y + h * 0.22) * k, 0);
    });
  });

export const oak = (seed: number, c: { trunk: number; a: number; b: number }): Tpl =>
  make(seed, 6, 0.6, (s, _g, rnd) => {
    s.cyl(0.32, 0.5, 2.6, 7, c.trunk, 0, 1.3, 0);
    s.cyl(0.14, 0.2, 1.4, 6, c.trunk, 0.55, 2.8, 0.1, { rz: -0.7 });
    s.cyl(0.14, 0.2, 1.3, 6, c.trunk, -0.5, 2.7, -0.1, { rz: 0.7 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * P * 2 + rnd();
      blob(s, 1.1 + rnd() * 0.5, i % 2 ? c.a : c.b, Math.cos(a) * 1.1, 3.6 + rnd() * 1.0, Math.sin(a) * 1.1);
    }
    blob(s, 1.6, c.a, 0, 4.7, 0);
  });

export const birch = (seed: number, c: { a: number; b: number }): Tpl =>
  make(seed, 6, 0.35, (s, _g, rnd) => {
    s.cyl(0.17, 0.24, 4.2, 7, 0xe9e6dc, 0, 2.1, 0, { rz: (rnd() - 0.5) * 0.08 });
    for (let i = 0; i < 5; i++) s.box(0.42, 0.06, 0.05, 0x3a3834, 0, 0.8 + i * 0.7, 0.2, { ry: rnd() * 3 });
    for (let i = 0; i < 4; i++) {
      const a = i * 1.6 + rnd();
      blob(s, 0.9 + rnd() * 0.3, i % 2 ? c.a : c.b, Math.cos(a) * 0.6, 4.3 + rnd() * 0.9, Math.sin(a) * 0.6);
    }
  });

export const blossomTree = (seed: number, c: { a: number; b: number; trunk: number }): Tpl =>
  make(seed, 5.5, 0.5, (s, _g, rnd) => {
    s.cyl(0.24, 0.4, 1.8, 7, c.trunk, 0, 0.9, 0);
    s.cyl(0.15, 0.24, 1.8, 6, c.trunk, 0.5, 2.2, 0, { rz: -0.8 });
    s.cyl(0.13, 0.2, 1.6, 6, c.trunk, -0.45, 2.1, 0.1, { rz: 0.8 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * P * 2 + rnd();
      blob(s, 0.95 + rnd() * 0.45, i % 2 ? c.a : c.b, Math.cos(a) * 1.5, 3.2 + rnd() * 0.9, Math.sin(a) * 1.5, 0.7);
    }
    blob(s, 1.5, c.a, 0, 4.1, 0, 0.7);
  });

export const palm = (seed: number): Tpl =>
  make(seed, 7, 0.3, (s, _g, rnd) => {
    const lean = (rnd() - 0.5) * 0.5;
    let x = 0;
    let y = 0;
    for (let i = 0; i < 6; i++) {
      s.cyl(0.2 - i * 0.012, 0.23 - i * 0.012, 1.1, 7, i % 2 ? 0x8a6a45 : 0x7a5c3c, x, y + 0.55, 0, { rz: lean * 0.5 });
      x += Math.sin(lean * 0.5) * 1.1 * -1;
      y += Math.cos(lean * 0.5) * 1.1;
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * P * 2;
      s.box(0.5, 0.05, 2.6, i % 2 ? 0x3f8a3a : 0x4f9a42, x + Math.cos(a) * 1.2, y + 0.2, Math.sin(a) * 1.2, { ry: -a + P / 2, rx: 0.5 });
    }
    s.sph(0.17, 0x6a4a2a, x + 0.2, y - 0.1, 0.1);
    s.sph(0.17, 0x6a4a2a, x - 0.15, y - 0.15, -0.1);
  });

export const saguaro = (seed: number): Tpl =>
  make(seed, 4.5, 0.5, (s, _g, rnd) => {
    const col = 0x4a8a4c;
    s.cyl(0.4, 0.46, 4.2, 9, col, 0, 2.1, 0);
    s.sph(0.4, col, 0, 4.2, 0);
    const arm = (side: number, y: number, up: number): void => {
      s.cyl(0.24, 0.26, 1.0, 8, col, side * 0.75, y, 0, { rz: P / 2 });
      s.cyl(0.24, 0.24, up, 8, col, side * 1.2, y + up / 2, 0);
      s.sph(0.24, col, side * 1.2, y + up, 0);
    };
    arm(1, 2.0 + rnd() * 0.4, 1.2 + rnd() * 0.6);
    if (rnd() > 0.3) arm(-1, 2.6 + rnd() * 0.4, 1.0 + rnd() * 0.5);
    for (let i = 0; i < 5; i++) s.box(0.04, 3.8, 0.04, 0x356a38, Math.cos(i * 1.25) * 0.4, 2.1, Math.sin(i * 1.25) * 0.4);
  });

export const barrelCactus = (seed: number): Tpl =>
  make(seed, 1, 0.5, (s, g, rnd) => {
    const k = 0.7 + rnd() * 0.5;
    s.sph(0.55 * k, 0x5a9a4a, 0, 0.45 * k, 0, { sy: 0.85 }, 9, 7);
    for (let i = 0; i < 6; i++) s.box(0.03, 0.8 * k, 0.03, 0x3a7038, Math.cos(i * 1.05) * 0.5 * k, 0.45 * k, Math.sin(i * 1.05) * 0.5 * k);
    g.sph(0.14 * k, rnd() > 0.5 ? 0xff5c8a : 0xffd23a, 0, 0.95 * k, 0, {}, 7, 5);
  });

export const deadTree = (seed: number, c: { trunk: number; branch: number }): Tpl =>
  make(seed, 5, 0.4, (s, _g, rnd) => {
    s.cyl(0.18, 0.4, 3.4, 7, c.trunk, 0, 1.7, 0, { rz: (rnd() - 0.5) * 0.15 });
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + rnd();
      const y = 2.0 + i * 0.5;
      s.cyl(0.05, 0.12, 1.5, 5, c.branch, Math.cos(a) * 0.5, y + 0.3, Math.sin(a) * 0.5, { rz: Math.cos(a) * 0.9, rx: -Math.sin(a) * 0.9 });
    }
  });

export const mangrove = (seed: number): Tpl =>
  make(seed, 5.5, 0.7, (s, g, rnd) => {
    s.cyl(0.35, 0.5, 2.0, 7, 0x4a3a28, 0, 2.0, 0);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * P * 2 + rnd() * 0.4;
      s.cyl(0.07, 0.16, 2.5, 5, 0x3e3022, Math.cos(a) * 0.8, 1.1, Math.sin(a) * 0.8, { rz: Math.cos(a) * 0.55, rx: -Math.sin(a) * 0.55 });
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * P * 2 + rnd();
      blob(s, 1.0 + rnd() * 0.5, i % 2 ? 0x2f6b3a : 0x3a7d44, Math.cos(a) * 1.0, 3.8 + rnd() * 0.7, Math.sin(a) * 1.0, 0.7);
    }
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + rnd();
      s.cyl(0.015, 0.02, 1.4 + rnd(), 4, 0x5aa050, Math.cos(a) * 1.5, 2.7, Math.sin(a) * 1.5);
    }
    for (let i = 0; i < 3; i++) g.sph(0.07, 0x9dff9a, Math.cos(i * 2.2) * 1.2, 2.6 - i * 0.2, Math.sin(i * 2.2) * 1.2, {}, 5, 4);
  });

export const goldTree = (seed: number): Tpl =>
  make(seed, 6, 0.45, (s, _g, rnd) => {
    s.cyl(0.2, 0.34, 3.2, 8, 0xf1ebdc, 0, 1.6, 0);
    s.tor(0.34, 0.05, 0xd9a82a, 0, 0.4, 0, { rx: P / 2 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * P * 2 + rnd();
      blob(s, 1.0 + rnd() * 0.35, i % 2 ? 0xe9b83a : 0xf3cf5a, Math.cos(a) * 0.9, 4.0 + rnd() * 0.6, Math.sin(a) * 0.9, 0.85, 1);
    }
    blob(s, 1.3, 0xf3cf5a, 0, 4.7, 0, 0.85);
  });

export const twistedPine = (seed: number, c: { trunk: number; leaf: number; leaf2: number }): Tpl =>
  make(seed, 5.5, 0.4, (s, _g, rnd) => {
    let x = 0;
    let y = 0;
    let a = rnd() * 6;
    for (let i = 0; i < 5; i++) {
      a += 0.7;
      const nx = x + Math.cos(a) * 0.35;
      s.cyl(0.14 + (4 - i) * 0.03, 0.2 + (4 - i) * 0.03, 1.0, 6, c.trunk, nx, y + 0.5, Math.sin(a) * 0.3, { rz: Math.cos(a) * 0.25 });
      x = nx;
      y += 0.95;
    }
    for (let i = 0; i < 3; i++) blob(s, 1.3 - i * 0.2, i % 2 ? c.leaf : c.leaf2, x + (i - 1) * 0.5, y - 0.4 + i * 0.5, Math.sin(i * 2) * 0.5, 0.42, 1);
  });

// ====================================================================================================================
// plants & mushrooms
// ====================================================================================================================
export const bush = (seed: number, c: { a: number; b: number; dots?: number }): Tpl =>
  make(seed, 1, 0, (s, g, rnd) => {
    blob(s, 0.62, c.a, 0, 0.38, 0, 0.78);
    blob(s, 0.45, c.b, 0.38, 0.28, 0.18, 0.8);
    blob(s, 0.42, c.b, -0.34, 0.26, -0.2, 0.8);
    if (c.dots !== undefined) for (let i = 0; i < 4; i++) g.sph(0.07, c.dots, Math.cos(i * 1.57 + rnd()) * 0.5, 0.5, Math.sin(i * 1.57 + rnd()) * 0.5, {}, 5, 4);
  });

export const grassTuft = (seed: number, c: { a: number; b: number }, tall = 0.8): Tpl =>
  make(seed, 0.6, 0, (s, _g, rnd) => {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * P * 2 + rnd();
      s.cone(0.055, tall * (0.6 + rnd() * 0.6), 4, i % 2 ? c.a : c.b, Math.cos(a) * 0.1, tall * 0.3, Math.sin(a) * 0.1, { rz: Math.cos(a) * 0.3, rx: -Math.sin(a) * 0.3 });
    }
  });

export const flowers = (seed: number, cols: number[]): Tpl =>
  make(seed, 0.6, 0, (s, g, rnd) => {
    for (let i = 0; i < 6; i++) {
      const x = (rnd() - 0.5) * 0.9;
      const z = (rnd() - 0.5) * 0.9;
      const h = 0.3 + rnd() * 0.25;
      s.cyl(0.012, 0.014, h, 4, 0x4d8a3f, x, h / 2, z);
      g.sph(0.07, cols[i % cols.length], x, h + 0.03, z, {}, 5, 4);
    }
  });

export const fern = (seed: number, col: number, col2: number): Tpl =>
  make(seed, 1, 0, (s, _g, rnd) => {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * P * 2 + rnd() * 0.3;
      s.cone(0.14, 1.0, 5, i % 2 ? col : col2, Math.cos(a) * 0.26, 0.32, Math.sin(a) * 0.26, { sz: 0.25, ry: -a + P / 2, rx: 1.0 });
    }
  });

export const reed = (seed: number, c: { stem: number; tip: number }): Tpl =>
  make(seed, 2.4, 0, (s, g, rnd) => {
    for (let i = 0; i < 5; i++) {
      const x = (rnd() - 0.5) * 0.6;
      const z = (rnd() - 0.5) * 0.6;
      const h = 1.4 + rnd() * 1.1;
      s.cone(0.04, h, 4, c.stem, x, h / 2, z, { rz: (rnd() - 0.5) * 0.18 });
      g.sph(0.07, c.tip, x, h, z, {}, 5, 4);
    }
  });

export const mushroom = (seed: number, c: { cap: number; stem: number; spot: number }, glow: boolean, big = 1): Tpl =>
  make(seed, 3 * big, 0.5 * big, (s, g, rnd) => {
    const h = (1.2 + rnd() * 1.2) * big;
    s.cyl(0.2 * big, 0.3 * big, h, 8, c.stem, 0, h / 2, 0, { rz: (rnd() - 0.5) * 0.15 });
    const cap = glow ? g : s;
    cap.dome(0.95 * big, c.cap, 0, h - 0.05, 0, { sy: 0.62 }, 14);
    s.cyl(0.9 * big, 0.5 * big, 0.12 * big, 14, c.stem, 0, h - 0.06, 0);
    for (let i = 0; i < 5; i++) {
      const a = i * 1.3 + rnd();
      const rr = (0.35 + rnd() * 0.3) * big;
      s.sph(0.1 * big, c.spot, Math.cos(a) * rr, h + 0.45 * big - rr * 0.3, Math.sin(a) * rr, { sy: 0.4 }, 6, 4);
    }
  });

export const lilyPad = (seed: number): Tpl =>
  make(seed, 0.2, 0, (s, g, rnd) => {
    s.cyl(0.55, 0.55, 0.04, 12, 0x3f8a46, 0, 0, 0);
    s.box(0.5, 0.05, 0.08, 0x2a5a30, 0.3, 0.01, 0);
    if (rnd() > 0.5) g.sph(0.12, 0xf9a8d4, 0, 0.12, 0, { sy: 1.2 }, 6, 5);
  });

export const sporePod = (seed: number, col: number): Tpl =>
  make(seed, 1.4, 0, (s, g, rnd) => {
    const h = 0.7 + rnd() * 0.8;
    s.cyl(0.03, 0.05, h, 5, 0x4d7a4a, 0, h / 2, 0, { rz: (rnd() - 0.5) * 0.3 });
    g.sph(0.16, col, 0, h + 0.1, 0, { sy: 1.2 }, 7, 5);
  });

export const crystalFlower = (seed: number, col: number): Tpl =>
  make(seed, 1, 0, (s, g, rnd) => {
    const h = 0.4 + rnd() * 0.4;
    s.cyl(0.02, 0.03, h, 4, 0x5a5090, 0, h / 2, 0);
    g.oct(0.13, col, 0, h + 0.1, 0, { sy: 1.8 });
  });

export const kelp = (seed: number): Tpl =>
  make(seed, 4, 0, (s, _g, rnd) => {
    for (let k = 0; k < 3; k++) {
      const h = 2.6 + rnd() * 2.2;
      const x = (rnd() - 0.5) * 0.6;
      const z = (rnd() - 0.5) * 0.6;
      const n = 6;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        s.cone(0.16 * (1 - t * 0.7), (h / n) * 1.25, 4, k % 2 ? 0x3c8a5a : 0x4a9a52, x, (i + 0.5) * (h / n), z, { sz: 0.35, ry: k });
      }
    }
  });

export const coral = (seed: number, kind: number, col: number, col2: number): Tpl =>
  make(seed, 2.2, 0.8, (s, g, rnd) => {
    if (kind === 0) {
      // branching
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * P * 2 + rnd();
        const lean = 0.35 + rnd() * 0.4;
        s.cyl(0.07, 0.13, 1.2 + rnd() * 0.8, 5, col, Math.cos(a) * 0.3, 0.7, Math.sin(a) * 0.3, { rz: Math.cos(a) * lean, rx: -Math.sin(a) * lean });
        s.sph(0.1, col2, Math.cos(a) * 0.75, 1.5 + rnd() * 0.5, Math.sin(a) * 0.75, {}, 5, 4);
      }
    } else if (kind === 1) {
      // fan
      s.cyl(0.07, 0.1, 0.5, 5, col2, 0, 0.25, 0);
      s.geo(new THREE.CircleGeometry(0.85, 12, 0, P), col, 0, 0.5, 0, { sz: 0.3, rz: 0 });
      for (let i = 0; i < 5; i++) s.box(0.03, 0.8, 0.04, col2, (i - 2) * 0.28, 0.9, 0, { rz: (i - 2) * -0.18 });
    } else if (kind === 2) {
      // brain
      s.sph(0.8, col, 0, 0.35, 0, { sy: 0.7 }, 10, 7);
      for (let i = 0; i < 4; i++) s.tor(0.55 - i * 0.1, 0.05, col2, 0, 0.5 + i * 0.12, 0, { rx: P / 2 }, 12);
    } else {
      // tube cluster
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * P * 2;
        const h = 0.8 + rnd() * 1.0;
        s.cyl(0.14, 0.16, h, 7, i % 2 ? col : col2, Math.cos(a) * 0.35, h / 2, Math.sin(a) * 0.35);
        g.cyl(0.09, 0.09, 0.03, 7, 0x1a1020, Math.cos(a) * 0.35, h + 0.01, Math.sin(a) * 0.35);
      }
    }
  });

// ====================================================================================================================
// rocks & minerals
// ====================================================================================================================
export const boulder = (seed: number, col: number, col2: number, sy = 0.7): Tpl =>
  make(seed, 1.6, 1.0, (s, _g, rnd) => {
    s.geo(rockGeo(rnd, 1.1, 1, sy, 0.9 + rnd() * 0.2), col, 0, 0.6 * sy, 0);
    if (rnd() > 0.4) s.geo(rockGeo(rnd, 0.55, 1, 0.8, 1), col2, 0.9, 0.3, 0.4);
  });

export const sandstone = (seed: number, c: { a: number; b: number; c: number }): Tpl =>
  make(seed, 2.4, 1.1, (s, _g, rnd) => {
    const cols = [c.a, c.b, c.c, c.b];
    let y = 0;
    let r = 1.3 + rnd() * 0.4;
    for (let i = 0; i < 4; i++) {
      const h = 0.45 + rnd() * 0.3;
      s.cyl(r * 0.92, r, h, 8, cols[i], (rnd() - 0.5) * 0.15, y + h / 2, 0, { ry: rnd() });
      y += h;
      r *= 0.8 + rnd() * 0.1;
    }
  });

export const basalt = (seed: number, c: { a: number; b: number; glow?: number }): Tpl =>
  make(seed, 4.5, 1.3, (s, g, rnd) => {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * P * 2 + rnd();
      const d = i === 0 ? 0 : 0.55 + rnd() * 0.6;
      const h = 1.4 + rnd() * 3.0;
      s.cyl(0.32, 0.38, h, 6, i % 2 ? c.a : c.b, Math.cos(a) * d, h / 2, Math.sin(a) * d, { ry: rnd() });
      if (c.glow !== undefined && rnd() > 0.55) g.cyl(0.2, 0.2, 0.05, 6, c.glow, Math.cos(a) * d, h + 0.01, Math.sin(a) * d);
    }
  });

export const shard = (seed: number, c: { a: number; glow: number }, tall = 3): Tpl =>
  make(seed, tall, 0.7, (s, g, rnd) => {
    for (let i = 0; i < 4; i++) {
      const a = i * 1.6 + rnd();
      const h = tall * (0.5 + rnd() * 0.6);
      s.cone(0.4 + rnd() * 0.2, h, 4, c.a, Math.cos(a) * 0.4, h / 2, Math.sin(a) * 0.4, { rz: Math.cos(a) * 0.12, rx: -Math.sin(a) * 0.12 });
      g.cone(0.14, h * 0.45, 4, c.glow, Math.cos(a) * 0.4, h * 0.86, Math.sin(a) * 0.4, { rz: Math.cos(a) * 0.12, rx: -Math.sin(a) * 0.12 });
    }
  });

/** crystal / ice cluster: leaning hexagonal spikes with a glowing core */
export const crystals = (seed: number, c: { a: number; b: number; glow: number }, size = 1): Tpl =>
  make(seed, 3.6 * size, 0.9 * size, (s, g, rnd) => {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * P * 2 + rnd();
      const h = (1.2 + rnd() * 2.0) * size;
      const lean = 0.15 + rnd() * 0.45;
      const d = i === 0 ? 0 : 0.4 * size;
      s.cone(0.3 * size, h, 6, i % 2 ? c.a : c.b, Math.cos(a) * d, h / 2, Math.sin(a) * d, { rz: Math.cos(a) * lean, rx: -Math.sin(a) * lean });
      g.cone(0.12 * size, h * 0.6, 6, c.glow, Math.cos(a) * d, h * 0.5, Math.sin(a) * d, { rz: Math.cos(a) * lean, rx: -Math.sin(a) * lean });
    }
  });

export const spire = (seed: number, c: { a: number; b: number }, glow?: number): Tpl =>
  make(seed, 7, 1.0, (s, g, rnd) => {
    let r = 1.1;
    let y = 0;
    for (let i = 0; i < 5; i++) {
      const h = 1.0 + rnd() * 0.5;
      s.cyl(r * 0.8, r, h, 6, i % 2 ? c.a : c.b, (rnd() - 0.5) * 0.2, y + h / 2, (rnd() - 0.5) * 0.2, { ry: rnd() });
      if (glow !== undefined && i > 1) g.tor(r * 0.82, 0.03, glow, 0, y + h, 0, { rx: P / 2 }, 12);
      y += h;
      r *= 0.78;
    }
    s.cone(r * 0.9, 1.5, 6, c.a, 0, y + 0.75, 0);
  });

export const menhir = (seed: number, col: number, rune?: number): Tpl =>
  make(seed, 4, 0.6, (s, g, rnd) => {
    const h = 3 + rnd() * 2;
    s.box(1.0, h, 0.6, col, 0, h / 2, 0, { rz: (rnd() - 0.5) * 0.1, ry: rnd() * 3 });
    s.prism(1.0, 0.5, 0.6, col, 0, h, 0);
    if (rune !== undefined) {
      g.box(0.08, 0.7, 0.02, rune, 0, h * 0.6, 0.32);
      g.box(0.4, 0.07, 0.02, rune, 0, h * 0.62, 0.32);
    }
  });

export const logPile = (seed: number, col: number): Tpl =>
  make(seed, 0.9, 1, (s, _g, rnd) => {
    for (let i = 0; i < 3; i++) s.cyl(0.18, 0.18, 2.2, 7, col, 0, 0.18 + (i === 2 ? 0.3 : 0), (i - 0.5) * 0.36 * (i === 2 ? 0 : 1), { rz: P / 2, ry: (rnd() - 0.5) * 0.2 });
  });

// ====================================================================================================================
// man-made / themed
// ====================================================================================================================
export const stoneLantern = (seed: number): Tpl =>
  make(seed, 2, 0.4, (s, g) => {
    const st = 0xa9a79f;
    s.cyl(0.32, 0.38, 0.22, 6, st, 0, 0.11, 0);
    s.cyl(0.1, 0.12, 0.8, 6, st, 0, 0.6, 0);
    s.cyl(0.34, 0.34, 0.12, 6, st, 0, 1.06, 0);
    s.box(0.34, 0.34, 0.34, st, 0, 1.28, 0);
    g.box(0.2, 0.2, 0.36, 0xffd98a, 0, 1.28, 0);
    s.cone(0.5, 0.36, 6, 0x7c7a74, 0, 1.64, 0);
    s.sph(0.07, st, 0, 1.86, 0);
  });

export const bamboo = (seed: number): Tpl =>
  make(seed, 7, 0.5, (s, _g, rnd) => {
    for (let k = 0; k < 6; k++) {
      const x = (rnd() - 0.5) * 1.4;
      const z = (rnd() - 0.5) * 1.4;
      const h = 4.5 + rnd() * 2.5;
      const lean = (rnd() - 0.5) * 0.12;
      for (let i = 0; i < 5; i++) s.cyl(0.07, 0.08, h / 5, 6, i % 2 ? 0x7fa84a : 0x6f9a42, x + lean * i, ((i + 0.5) * h) / 5, z, { rz: lean });
      for (let i = 0; i < 3; i++) s.cone(0.1, 0.9, 4, 0x4f8a3a, x + lean * 4 + (rnd() - 0.5) * 0.6, h - 0.5 - i * 0.5, z + (rnd() - 0.5) * 0.6, { sz: 0.3, rz: (rnd() - 0.5) * 1.5 });
    }
  });

export const column = (seed: number, c: { shaft: number; trim: number }, broken = false): Tpl =>
  make(seed, broken ? 2.2 : 5, 0.7, (s, _g, rnd) => {
    const h = broken ? 1.4 + rnd() * 1.3 : 4.2;
    s.box(1.3, 0.3, 1.3, c.shaft, 0, 0.15, 0);
    s.cyl(0.46, 0.52, h, 12, c.shaft, 0, 0.3 + h / 2, 0);
    for (let i = 0; i < 6; i++) s.box(0.05, h, 0.05, c.trim, Math.cos(i * 1.05) * 0.49, 0.3 + h / 2, Math.sin(i * 1.05) * 0.49, { ry: -i * 1.05 });
    if (!broken) {
      s.cyl(0.62, 0.48, 0.3, 12, c.trim, 0, 0.3 + h + 0.15, 0);
      s.box(1.4, 0.3, 1.4, c.shaft, 0, 0.3 + h + 0.45, 0);
    } else {
      s.cyl(0.46, 0.5, 0.5, 8, c.shaft, 1.1, 0.25, 0.4, { rz: P / 2 - 0.2, ry: 0.6 });
    }
  });

export const marbleBlock = (seed: number, col: number, trim: number): Tpl =>
  make(seed, 1.2, 1, (s, _g, rnd) => {
    s.box(1.8, 0.7, 1.2, col, 0, 0.35, 0, { ry: rnd() * 3 });
    s.box(1.9, 0.08, 1.3, trim, 0, 0.72, 0, { ry: 0 });
    s.box(1.1, 0.5, 0.8, col, 0.3, 0.95, 0.1, { ry: rnd() * 0.5 });
  });

export const cloudPuff = (seed: number): Tpl =>
  make(seed, 1.5, 0, (s, _g, rnd) => {
    for (let i = 0; i < 6; i++) blob(s, 1.4 + rnd() * 1.4, i % 2 ? 0xffffff : 0xf0f4fa, (rnd() - 0.5) * 4.5, 0.8 + rnd() * 0.8, (rnd() - 0.5) * 3.2, 0.62, 1);
  });

export const clam = (seed: number): Tpl =>
  make(seed, 1.2, 0.8, (s, g, rnd) => {
    const cols = [0xd9b0a0, 0xc99a90];
    for (let k = 0; k < 2; k++) {
      s.geo(new THREE.SphereGeometry(0.9, 12, 6, 0, P * 2, 0, P / 2), cols[k], 0, 0.1 + k * 0.05, 0, { sy: 0.55, rx: k === 0 ? 0.35 : P - 0.35 });
    }
    g.sph(0.22, 0xfdf6ff, 0, 0.3, 0, {}, 8, 6);
    void rnd;
  });

export const ruinPillar = (seed: number, c: { a: number; b: number }): Tpl =>
  make(seed, 4, 0.7, (s, g, rnd) => {
    const h = 2.4 + rnd() * 2.2;
    s.cyl(0.5, 0.6, h, 10, c.a, 0, h / 2, 0, { rz: (rnd() - 0.5) * 0.18 });
    s.cyl(0.62, 0.62, 0.18, 10, c.b, 0, 0.1, 0);
    for (let i = 0; i < 3; i++) s.cyl(0.52, 0.52, 0.08, 10, c.b, 0, h * (0.25 + i * 0.25), 0);
    g.sph(0.1, 0xfcd34d, 0.5, h * 0.55, 0, {}, 5, 4);
  });

export const ribArch = (seed: number): Tpl =>
  make(seed, 3.6, 1.2, (s) => {
    for (let i = 0; i < 4; i++) {
      s.geo(new THREE.TorusGeometry(1.7 - i * 0.1, 0.13, 6, 14, P), 0xeee5cf, (i - 1.5) * 0.7, 0.05, 0, { rz: 0, ry: 0, sy: 1.1 });
    }
    s.box(0.2, 0.2, 3.0, 0xe2d8c0, 0, 0.1, 0);
  });

export const monolith = (seed: number, c: { a: number; edge: number }): Tpl =>
  make(seed, 7, 0.9, (s, g, rnd) => {
    const h = 4 + rnd() * 4;
    s.box(1.3, h, 0.55, c.a, 0, h / 2, 0, { ry: rnd() * 3, rz: (rnd() - 0.5) * 0.08 });
    g.box(0.06, h * 0.96, 0.58, c.edge, 0.6, h / 2, 0, { ry: 0 });
    g.box(0.06, h * 0.96, 0.58, c.edge, -0.6, h / 2, 0, { ry: 0 });
    g.box(1.2, 0.05, 0.6, c.edge, 0, h * 0.7, 0);
    g.box(0.5, 0.05, 0.6, c.edge, 0.1, h * 0.35, 0);
  });

export const pylon = (seed: number, col: number): Tpl =>
  make(seed, 5, 0.3, (s, g, rnd) => {
    const h = 3.5 + rnd() * 2;
    s.cyl(0.14, 0.22, h, 6, 0x2a2450, 0, h / 2, 0);
    s.cyl(0.38, 0.45, 0.3, 6, 0x1d1838, 0, 0.15, 0);
    for (let i = 0; i < 3; i++) g.tor(0.3, 0.025, col, 0, h * (0.35 + i * 0.25), 0, { rx: P / 2 }, 10);
    g.oct(0.18, col, 0, h + 0.2, 0, { sy: 1.5 });
  });

export const hexPad = (seed: number, col: number): Tpl =>
  make(seed, 0.2, 0, (s, g) => {
    s.cyl(1.1, 1.2, 0.12, 6, 0x2a2450, 0, 0.06, 0);
    g.cyl(0.9, 0.9, 0.02, 6, col, 0, 0.13, 0);
  });

export const floater = (seed: number, c: { a: number; glow: number }): Tpl =>
  make(seed, 1.4, 0, (s, g, rnd) => {
    s.geo(new THREE.IcosahedronGeometry(0.7 + rnd() * 0.3, 0), c.a, 0, 0, 0, { sy: 1.3 });
    g.oct(0.3, c.glow, 0, 0, 0);
    g.tor(0.95, 0.02, c.glow, 0, 0, 0, { rx: P / 2.2 }, 14);
  });

export const floatingRock = (seed: number, c: { rock: number; grass: number; glow: number }): Tpl =>
  make(seed, 5, 0, (s, g, rnd) => {
    s.geo(rockGeo(rnd, 3.0, 1.3, 0.55, 1.2), c.rock, 0, 0, 0);
    s.cone(2.0, 3.2, 6, c.rock, 0, -2.4, 0, { rx: P });
    s.geo(new THREE.CylinderGeometry(2.7, 2.9, 0.4, 9), c.grass, 0, 1.4, 0, { sy: 1 });
    g.cone(0.35, 1.8, 5, c.glow, 0.7, -4.3, 0, { rx: P });
    g.cone(0.25, 1.2, 5, c.glow, -0.8, -3.6, 0.5, { rx: P });
    blob(s, 1.0, c.grass, 0.4, 2.2, 0.2, 0.7);
  });

export const geyser = (seed: number, col: number): Tpl =>
  make(seed, 0.8, 1.2, (s, g, rnd) => {
    s.cyl(1.0, 1.4, 0.5, 9, 0x2c2628, 0, 0.25, 0, { ry: rnd() });
    s.cyl(0.7, 0.95, 0.2, 9, 0x3a3234, 0, 0.5, 0);
    g.cyl(0.5, 0.5, 0.04, 9, col, 0, 0.62, 0);
  });

export const lavaRock = (seed: number): Tpl =>
  make(seed, 1.8, 1, (s, g, rnd) => {
    s.geo(rockGeo(rnd, 1.1, 1, 0.75, 1), 0x2e2829, 0, 0.6, 0);
    for (let i = 0; i < 3; i++) g.box(0.9, 0.04, 0.05, 0xff6a1a, (rnd() - 0.5) * 0.4, 0.4 + i * 0.28, 0.82 - i * 0.04, { ry: (rnd() - 0.5) * 0.6, rz: (rnd() - 0.5) * 0.8 });
  });

export const emberShrub = (seed: number): Tpl =>
  make(seed, 1, 0, (s, g, rnd) => {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * P * 2 + rnd();
      s.cone(0.05, 1.0, 4, 0x2a2020, Math.cos(a) * 0.15, 0.5, Math.sin(a) * 0.15, { rz: Math.cos(a) * 0.5, rx: -Math.sin(a) * 0.5 });
      g.sph(0.07, 0xff7a2a, Math.cos(a) * 0.5, 0.9, Math.sin(a) * 0.5, {}, 4, 3);
    }
  });

export const ashMound = (seed: number): Tpl =>
  make(seed, 0.6, 0, (s, _g, rnd) => {
    s.geo(new THREE.SphereGeometry(1, 8, 5), 0x4a4244, 0, 0, 0, { sx: 1.4 + rnd(), sy: 0.35, sz: 1.0 + rnd() * 0.6 });
  });

export const anchor = (seed: number): Tpl =>
  make(seed, 3, 0.8, (s) => {
    const m = 0x6a5a4a;
    s.cyl(0.1, 0.1, 2.6, 6, m, 0, 1.3, 0, { rz: 0.15 });
    s.cyl(0.08, 0.08, 1.6, 6, m, 0, 2.4, 0, { rz: P / 2 + 0.15 });
    s.geo(new THREE.TorusGeometry(0.9, 0.1, 6, 12, P), m, 0, 0.4, 0, { rz: P, sy: 0.8 });
    s.tor(0.22, 0.05, m, 0, 2.7, 0);
  });

export const gearRuin = (seed: number, col: number): Tpl =>
  make(seed, 3, 2, (s) => {
    s.tor(2.2, 0.35, col, 0, 1.2, 0, {}, 18);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * P * 2;
      s.box(0.55, 0.5, 0.5, col, Math.cos(a) * 2.3, 1.2 + Math.sin(a) * 2.3, 0, { rz: a });
    }
    s.cyl(0.4, 0.4, 0.8, 8, col, 0, 1.2, 0, { rx: P / 2 });
    for (let i = 0; i < 4; i++) s.box(0.12, 4.2, 0.12, col, 0, 1.2, 0, { rz: (i * P) / 4 });
  });

export const igloo = (seed: number): Tpl =>
  make(seed, 2.4, 1.8, (s, g) => {
    s.dome(2.0, 0xe8f2fa, 0, 0, 0, {}, 10);
    s.box(1.0, 1.0, 1.4, 0xdce9f4, 0, 0.5, 1.8);
    g.box(0.7, 0.8, 0.1, 0xffd9a0, 0, 0.45, 2.52);
    void seed;
  });

export const waterPlant = (seed: number): Tpl =>
  make(seed, 0.6, 0, (s, _g, rnd) => {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * P * 2 + rnd();
      s.cone(0.12, 0.7, 4, 0x2f8a52, Math.cos(a) * 0.2, 0.3, Math.sin(a) * 0.2, { sz: 0.3, rz: Math.cos(a) * 0.5, rx: -Math.sin(a) * 0.5 });
    }
  });
