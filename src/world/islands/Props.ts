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

const _ca = new THREE.Color();
const _cb = new THREE.Color();
const _n = new THREE.Vector3();

/** stable pseudo-random 0..1 for a point: the same point always gives the same value, so the shared corners of neighbouring faces agree */
const hash3 = (x: number, y: number, z: number): number => {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
};

/** a lumpy ball of leaves: an icosphere whose vertices are pushed in and out */
function leafBlob(r: number, sy = 0.82, lump = 0.17, det = 1): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, det);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + (hash3(x / r + 3.1, y / r + 1.7, z / r + 5.3) - 0.5) * 2 * lump;
    p.setXYZ(i, x * k, y * k * sy, z * k);
  }
  g.computeVertexNormals();
  return g;
}

/** one clump of leaves: deep shade underneath, sunlit on top */
export function leafClump(s: Batch, rnd: () => number, col: number, x: number, y: number, z: number, r: number, sy = 0.82): void {
  const g = leafBlob(r, sy, 0.18);
  const k = 0.9 + rnd() * 0.2;
  _ca.setHex(col).multiplyScalar(0.5 * k);
  _cb.setHex(col).multiplyScalar(1.24 * k);
  const hr = r * sy;
  s.geoPaint(g, x, y, z, { ry: rnd() * 6 }, (_px, py, _pz, _nx, ny, _nz, out) => {
    const t = Math.max(0, Math.min(1, (py / hr) * 0.5 + 0.5 + ny * 0.22));
    out.copy(_ca).lerp(_cb, t);
  });
  g.dispose();
}

/** one tier of a conifer: a drooping, star-edged skirt of boughs, open and dark underneath */
function skirtGeo(rTop: number, rBot: number, h: number, n: number, droop: number, rnd: () => number): THREE.BufferGeometry {
  const top: number[][] = [];
  const rim: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * P * 2;
    const long = i % 2 === 0;
    const rr = rBot * (long ? 1 : 0.7) * (0.92 + rnd() * 0.16);
    top.push([Math.cos(a) * rTop, h, Math.sin(a) * rTop]);
    rim.push([Math.cos(a) * rr, long ? -droop : -droop * 0.25, Math.sin(a) * rr]);
  }
  const pos: number[] = [];
  const push = (a: number[], b: number[], c: number[], ref: number[]): void => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const mx = (a[0] + b[0] + c[0]) / 3 - ref[0], my = (a[1] + b[1] + c[1]) / 3 - ref[1], mz = (a[2] + b[2] + c[2]) / 3 - ref[2];
    if (nx * mx + ny * my + nz * mz >= 0) pos.push(...a, ...b, ...c);
    else pos.push(...a, ...c, ...b);
  };
  const axis = [0, h * 0.5, 0];
  const above = [0, h, 0];
  const heart = [0, h * 0.3, 0];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    push(top[i], rim[i], top[j], axis);
    push(top[j], rim[i], rim[j], axis);
    push(heart, rim[i], rim[j], above);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * A weathered boulder: an icosphere, lumpy, then sliced by a few random planes (the flat faces of a split rock),
 * squashed and sat on a flat underside.
 */
function rockGeo(rnd: () => number, r: number, sx = 1, sy = 0.7, sz = 1, cuts = 0, flat = true): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, 1);
  const p = g.attributes.position;
  const planes: [number, number, number, number][] = [];
  for (let i = 0; i < cuts; i++) {
    const a = rnd() * P * 2;
    const e = (rnd() - 0.25) * 1.5;
    const ce = Math.cos(e);
    planes.push([Math.cos(a) * ce, Math.sin(e), Math.sin(a) * ce, r * (0.6 + rnd() * 0.26)]);
  }
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i), p.getY(i), p.getZ(i));
    v.multiplyScalar(0.88 + hash3((v.x / r) * 2.3 + 7.7, (v.y / r) * 2.3 + 1.3, (v.z / r) * 2.3 + 4.1) * 0.26);
    for (const [nx, ny, nz, d] of planes) {
      const over = v.x * nx + v.y * ny + v.z * nz - d;
      if (over > 0) v.addScaledVector(_n.set(nx, ny, nz), -over);
    }
    v.x *= sx;
    v.y *= sy;
    v.z *= sz;
    if (flat && v.y < -0.38 * r * sy) v.y = -0.38 * r * sy;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

// ====================================================================================================================
// trees
// ====================================================================================================================
export const pine = (seed: number, c: { trunk: number; a: number; b: number; snow?: boolean }): Tpl =>
  make(seed, 7.4, 0.5, (s, _g, rnd) => conifer(s, rnd, c, 0.9 + rnd() * 0.25));

/** a fir: bare trunk, then six skirts of boughs that get smaller and higher (the village trees use it too) */
export function conifer(s: Batch, rnd: () => number, c: { trunk: number; a: number; b: number; snow?: boolean }, k = 1): void {
  // a trunk with a flared foot, bare for the first metre
  s.cyl(0.3 * k, 0.46 * k, 0.5 * k, 8, c.trunk, 0, 0.25 * k, 0);
  s.cyl(0.15 * k, 0.3 * k, 3.0 * k, 8, c.trunk, 0, 1.9 * k, 0);
  // six skirts of boughs, each smaller and higher than the last
  const tiers = 6;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const r = (2.0 - t * 1.45) * k;
    const h = (1.75 - t * 0.6) * k;
    const y = (1.35 + t * 4.2) * k;
    const col = i % 2 ? c.b : c.a;
    const g = skirtGeo(r * 0.16, r, h, 9, h * 0.3, rnd);
    _ca.setHex(col).multiplyScalar(0.5);
    _cb.setHex(col).multiplyScalar(1.22);
    s.geoPaint(g, 0, y, 0, { ry: rnd() * 3 }, (_px, py, _pz, _nx, ny, _nz, out) => {
      // the boughs are brightest at their tips; the inside of the skirt is in shade
      const tip = Math.max(0, Math.min(1, (h - py) / (h * 1.3)));
      out.copy(_cb).lerp(_ca, ny < -0.2 ? 1 : tip * 0.78);
    });
    g.dispose();
    if (c.snow) {
      const sg = skirtGeo(r * 0.16, r * 0.8, h * 0.86, 9, h * 0.2, rnd);
      _ca.setHex(0xc4d8ea);
      _cb.setHex(0xffffff);
      s.geoPaint(sg, 0, y + h * 0.1, 0, { ry: rnd() * 3 }, (_px, py, _pz, _nx, _ny, _nz, out) => out.copy(_cb).lerp(_ca, Math.max(0, Math.min(1, (h - py) / h))));
      sg.dispose();
    }
  }
  s.cone(0.16 * k, 0.95 * k, 6, c.b, 0, 6.65 * k, 0);
  if (c.snow) s.cone(0.13 * k, 0.6 * k, 6, 0xffffff, 0, 6.75 * k, 0);
}

export const oak = (seed: number, c: { trunk: number; a: number; b: number }): Tpl =>
  make(seed, 6.6, 0.6, (s, _g, rnd) => broadleaf(s, rnd, c));

/** a broadleaf: flared trunk, roots, three limbs and a round crown of leaf clumps (the village trees use it too) */
export function broadleaf(s: Batch, rnd: () => number, c: { trunk: number; a: number; b: number }, k = 1): void {
  // trunk with a flared foot and four roots
  s.cyl(0.42 * k, 0.6 * k, 0.5 * k, 8, c.trunk, 0, 0.25 * k, 0);
  s.cyl(0.3 * k, 0.42 * k, 2.4 * k, 8, c.trunk, 0, 1.7 * k, 0, { rz: 0.05 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * P * 2 + rnd() * 0.6;
    s.cone(0.17 * k, 0.75 * k, 5, c.trunk, Math.cos(a) * 0.52 * k, 0.1 * k, Math.sin(a) * 0.52 * k, { rz: -(P / 2 - 0.12), ry: -a });
  }
  // three limbs reaching into the crown
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * P * 2 + rnd() * 0.8;
    s.cyl(0.11 * k, 0.19 * k, 1.8 * k, 6, c.trunk, Math.cos(a) * 0.62 * k, 3.05 * k, Math.sin(a) * 0.62 * k, { rz: -Math.cos(a) * 0.8, rx: Math.sin(a) * 0.8 });
  }
  // the crown: two rings of leaf clumps and a topknot
  const ring = (n: number, rr: number, y: number, size: number): void => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * P * 2 + rnd() * 0.7;
      const d = rr * (0.8 + rnd() * 0.4) * k;
      leafClump(s, rnd, i % 2 ? c.a : c.b, Math.cos(a) * d, (y + (rnd() - 0.5) * 0.5) * k, Math.sin(a) * d, size * (0.85 + rnd() * 0.35) * k);
    }
  };
  ring(5, 1.4, 3.75, 1.15);
  ring(4, 0.85, 4.7, 1.25);
  leafClump(s, rnd, c.a, 0, 5.45 * k, 0, 1.3 * k);
}

export const birch = (seed: number, c: { a: number; b: number }): Tpl =>
  make(seed, 6.8, 0.35, (s, _g, rnd) => {
    const bark = 0xe9e6dc;
    // a slender white trunk that wanders a little as it climbs
    const lean = (rnd() - 0.5) * 0.12;
    let x = 0;
    let y = 0;
    for (const [r0, r1, h] of [[0.21, 0.17, 1.5], [0.17, 0.14, 1.4], [0.14, 0.11, 1.3], [0.11, 0.07, 1.2]] as [number, number, number][]) {
      const tilt = lean + (rnd() - 0.5) * 0.1;
      s.cyl(r1, r0, h + 0.05, 7, bark, x - Math.sin(tilt) * h * 0.5, y + Math.cos(tilt) * h * 0.5, 0, { rz: tilt });
      x -= Math.sin(tilt) * h;
      y += Math.cos(tilt) * h;
    }
    // the dark dashes of birch bark
    for (let i = 0; i < 8; i++) {
      const t = 0.07 + (i / 8) * 0.8 + rnd() * 0.05;
      const rr = 0.21 - t * 0.14;
      s.box(rr * 2.3, 0.05, rr * 1.2, 0x34312c, x * t, t * y, 0, { ry: rnd() * 3, rz: lean });
    }
    // a few thin boughs
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + rnd();
      const t = 0.6 + i * 0.1;
      s.cyl(0.03, 0.06, 1.2, 5, 0xd8d4c8, x * t + Math.cos(a) * 0.42, y * t + 0.35, Math.sin(a) * 0.42, { rz: -Math.cos(a) * 0.9, rx: Math.sin(a) * 0.9 });
    }
    // an airy, oval crown of small clumps
    const ring = (n: number, rr: number, cy: number, size: number): void => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * P * 2 + rnd() * 0.9;
        const d = rr * (0.75 + rnd() * 0.5);
        leafClump(s, rnd, i % 2 ? c.a : c.b, x + Math.cos(a) * d, cy + (rnd() - 0.5) * 0.4, Math.sin(a) * d, size * (0.8 + rnd() * 0.4), 0.92);
      }
    };
    ring(5, 0.85, y * 0.82, 0.72);
    ring(3, 0.5, y * 0.97, 0.78);
    leafClump(s, rnd, c.a, x, y + 0.35, 0, 0.8, 0.92);
  });

export const blossomTree = (seed: number, c: { a: number; b: number; trunk: number }): Tpl =>
  make(seed, 5.6, 0.5, (s, _g, rnd) => {
    s.cyl(0.32, 0.5, 0.45, 8, c.trunk, 0, 0.225, 0);
    s.cyl(0.22, 0.32, 1.9, 8, c.trunk, 0, 1.35, 0, { rz: 0.06 });
    // low, wide limbs: the crown spreads like an umbrella
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * P * 2 + rnd() * 0.7 + 0.4;
      s.cyl(0.09, 0.16, 1.9, 6, c.trunk, Math.cos(a) * 0.75, 2.55, Math.sin(a) * 0.75, { rz: -Math.cos(a) * 0.95, rx: Math.sin(a) * 0.95 });
    }
    const ring = (n: number, rr: number, y: number, size: number): void => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * P * 2 + rnd() * 0.7;
        const d = rr * (0.8 + rnd() * 0.4);
        leafClump(s, rnd, i % 2 ? c.a : c.b, Math.cos(a) * d, y + (rnd() - 0.5) * 0.4, Math.sin(a) * d, size * (0.85 + rnd() * 0.35), 0.7);
      }
    };
    ring(5, 1.65, 3.25, 1.0);
    ring(3, 0.95, 3.95, 1.15);
    leafClump(s, rnd, c.a, 0, 4.45, 0, 1.3, 0.7);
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
  make(seed, 1.15, 0, (s, g, rnd) => {
    // a mound of seven leaf clumps of different sizes
    const clumps: [number, number, number, number][] = [
      [0, 0.44, 0, 0.6],
      [0.44, 0.3, 0.14, 0.44],
      [-0.4, 0.28, -0.2, 0.43],
      [0.08, 0.27, -0.46, 0.38],
      [-0.14, 0.3, 0.44, 0.4],
      [0.52, 0.19, -0.3, 0.3],
      [-0.54, 0.18, 0.24, 0.28],
    ];
    for (const [cx, cy, cz, r0] of clumps) {
      const x = cx + (rnd() - 0.5) * 0.08;
      const z = cz + (rnd() - 0.5) * 0.08;
      const r = r0 * (0.92 + rnd() * 0.2);
      leafClump(s, rnd, rnd() < 0.5 ? c.a : c.b, x, cy, z, r, 0.8);
      if (c.dots !== undefined) {
        // berries / blossoms sit on the surface of the clump
        const n = r0 > 0.35 ? 2 : 1;
        for (let i = 0; i < n; i++) {
          const a = rnd() * P * 2;
          const e = 0.3 + rnd() * 0.95;
          const bx = x + Math.cos(a) * Math.cos(e) * r * 1.02;
          const by = cy + Math.sin(e) * r * 0.8 * 1.02;
          const bz = z + Math.sin(a) * Math.cos(e) * r * 1.02;
          for (let berry = 0; berry < 3; berry++) {
            const ba = berry * P * 2 / 3;
            g.sph(.045, c.dots, bx + Math.cos(ba) * .042, by + (berry % 2) * .025, bz + Math.sin(ba) * .042, {}, 6, 5);
          }
        }
      }
    }
    // Faceted individual leaves on the crown and flanks break up the round clumps.
    // Each is a folded blade with a raised central ridge.
    const canopy = s.mesh(DUMMY);
    const ray = new THREE.Raycaster();
    for (let i = 0; i < 70; i++) {
      const a = i * 2.399 + rnd() * 0.3;
      const [cx, , cz, radius] = clumps[i % clumps.length];
      const dx = Math.cos(a), dz = Math.sin(a);
      const reach = radius * (.22 + rnd() * .72);
      ray.set(new THREE.Vector3(cx + dx * reach, 3, cz + dz * reach), new THREE.Vector3(0, -1, 0));
      const hit = canopy && ray.intersectObject(canopy)[0];
      if (!hit) continue;
      const root = hit.point.clone().add(new THREE.Vector3(0, .012, 0));
      const len = 0.16 + rnd() * 0.16, width = len * (0.28 + rnd() * 0.13);
      const tip = root.clone().add(new THREE.Vector3(dx * len * 0.8, len * (0.45 + rnd() * 0.4), dz * len * 0.8));
      const mid = root.clone().lerp(tip, .52);
      const left = mid.clone().add(new THREE.Vector3(-dz * width, 0, dx * width));
      const right = mid.clone().add(new THREE.Vector3(dz * width, 0, -dx * width));
      const ridge = mid.clone().add(new THREE.Vector3(0, width * .22, 0));
      const pts = [root, left, ridge, root, ridge, right, left, tip, ridge, ridge, tip, right];
      const pos: number[] = [];
      for (let j = 0; j < pts.length; j += 3) {
        const a = pts[j], b = pts[j + 1], c = pts[j + 2];
        const normal = b.clone().sub(a).cross(c.clone().sub(a));
        if (normal.y >= 0) pos.push(...a.toArray(), ...b.toArray(), ...c.toArray());
        else pos.push(...a.toArray(), ...c.toArray(), ...b.toArray());
      }
      const leaf = new THREE.BufferGeometry();
      leaf.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); leaf.computeVertexNormals();
      const leafColor = new THREE.Color(i % 2 ? c.a : c.b).multiplyScalar(.92 + rnd() * .3).getHex();
      s.geo(leaf, leafColor); leaf.dispose();
    }
    canopy?.geometry.dispose();
  });

export const grassTuft = (seed: number, c: { a: number; b: number }, tall = 0.8): Tpl =>
  make(seed, tall * 1.2, 0, (s, _g, rnd) => {
    // Folded, tapered blades bend away from the center rather than reading as tiny cones.
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * P * 2 + rnd() * 0.35;
      const h = tall * (0.62 + rnd() * 0.5), lean = h * (0.18 + rnd() * 0.18);
      const width = h * 0.085, dx = Math.cos(a), dz = Math.sin(a);
      const x = dx * 0.055, z = dz * 0.055;
      const left = [x - dz * width, 0, z + dx * width];
      const right = [x + dz * width, 0, z - dx * width];
      const midL = [x + dx * lean * 0.42 - dz * width * 0.55, h * 0.58, z + dz * lean * 0.42 + dx * width * 0.55];
      const midR = [x + dx * lean * 0.42 + dz * width * 0.55, h * 0.58, z + dz * lean * 0.42 - dx * width * 0.55];
      const tip = [x + dx * lean, h, z + dz * lean];
      const triangles = [left, right, midL, right, midR, midL, midL, midR, tip];
      const positions: number[] = [];
      for (let j = 0; j < triangles.length; j += 3) {
        positions.push(...triangles[j], ...triangles[j + 1], ...triangles[j + 2]);
        positions.push(...triangles[j + 2], ...triangles[j + 1], ...triangles[j]);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.computeVertexNormals();
      _ca.setHex(i % 2 ? c.a : c.b).multiplyScalar(0.67);
      _cb.setHex(i % 2 ? c.a : c.b).multiplyScalar(1.15);
      s.geoPaint(geo, 0, 0, 0, {}, (_x, y, _z, _nx, _ny, _nz, out) => out.copy(_ca).lerp(_cb, Math.min(1, Math.max(0, y / h))));
      geo.dispose();
    }
  });

export const flowers = (seed: number, cols: number[]): Tpl =>
  make(seed, 0.6, 0, (s, g, rnd) => {
    for (let i = 0; i < 6; i++) {
      const x = (rnd() - 0.5) * 0.9;
      const z = (rnd() - 0.5) * 0.9;
      const h = 0.3 + rnd() * 0.25;
      s.cyl(0.012, 0.014, h, 4, 0x4d8a3f, x, h / 2, z);
      // Five faceted petals catch the light as a flower, not a glowing ball.
      const positions: number[] = [];
      for (let p = 0; p < 5; p++) {
        const a = p * P * 2 / 5 + i * 0.25, dx = Math.cos(a), dz = Math.sin(a);
        const center = [0, 0, 0], left = [dx * .075 - dz * .038, .013, dz * .075 + dx * .038];
        const tip = [dx * .13, .025, dz * .13], right = [dx * .075 + dz * .038, .013, dz * .075 - dx * .038];
        for (const [a0, b0, c0] of [[center, left, tip], [center, tip, right]]) {
          positions.push(...a0, ...b0, ...c0, ...c0, ...b0, ...a0);
        }
      }
      const petals = new THREE.BufferGeometry();
      petals.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      petals.computeVertexNormals();
      g.geo(petals, cols[i % cols.length], x, h + 0.025, z);
      petals.dispose();
      s.sph(0.035, 0xe9bd56, x, h + 0.04, z, { sy: 0.55 }, 6, 4);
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
/**
 * A boulder with a smaller stone leaning on it (and often a pebble): every facet a slightly different grey, the top
 * bleached and the foot dark. `cap` paints the upward faces (moss, snow, lichen).
 */
export const boulder = (seed: number, col: number, col2: number, sy = 0.7, cap?: number): Tpl =>
  make(seed, 1.6, 1.0, (s, _g, rnd) => {
    const paint = (base: number) => (cx: number, cy: number, cz: number, nx: number, ny: number, nz: number, out: THREE.Color): void => {
      const k = 0.6 + 0.44 * Math.max(0, Math.min(1, (cy + 0.3) / 1.1)) + (hash3(cx * 3.1, cy * 3.1, cz * 3.1) - 0.5) * 0.17 + ny * 0.1;
      out.setHex(base).multiplyScalar(k);
      if (cap !== undefined && ny > 0.62 && cy > 0.1) out.lerp(_cb.setHex(cap), Math.min(1, (ny - 0.62) * 3.2));
    };
    const r = 1.2;
    const main = rockGeo(rnd, r, 1, sy, 0.9 + rnd() * 0.2, 7);
    s.geoFaces(main, 0, 0.38 * r * sy - 0.04, 0, {}, paint(col));
    main.dispose();
    const a = rnd() * P * 2;
    const side = rockGeo(rnd, 0.62, 1, 0.78, 1, 5);
    s.geoFaces(side, Math.cos(a) * 1.0, 0.38 * 0.62 * 0.78 - 0.04, Math.sin(a) * 1.0, { ry: rnd() * 6 }, paint(col2));
    side.dispose();
    if (rnd() > 0.3) {
      const peb = rockGeo(rnd, 0.32, 1, 0.7, 1, 4);
      s.geoFaces(peb, Math.cos(a + 2.2) * 1.25, 0.38 * 0.32 * 0.7 - 0.03, Math.sin(a + 2.2) * 1.25, { ry: rnd() * 6 }, paint(col2));
      peb.dispose();
    }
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
    s.geo(rockGeo(rnd, 3.0, 1.3, 0.55, 1.2, 0, false), c.rock, 0, 0, 0);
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
    s.geo(rockGeo(rnd, 1.1, 1, 0.75, 1, 0, false), 0x2e2829, 0, 0.6, 0);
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
