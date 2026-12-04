// Small helpers for hand-built models that are merged into one vertex-coloured mesh: barrels, chests and the like.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Xf } from './Batch';

const P = Math.PI;
const _o = new THREE.Object3D();
const _c = new THREE.Color();

type V3 = [number, number, number];

/** a triangle wound so that it faces away from the point `ref` */
function tri(pos: number[], a: V3, b: V3, c: V3, ref: V3): void {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const mx = (a[0] + b[0] + c[0]) / 3 - ref[0];
  const my = (a[1] + b[1] + c[1]) / 3 - ref[1];
  const mz = (a[2] + b[2] + c[2]) / 3 - ref[2];
  if (nx * mx + ny * my + nz * mz >= 0) pos.push(...a, ...b, ...c);
  else pos.push(...a, ...c, ...b);
}

function quad(pos: number[], a: V3, b: V3, c: V3, d: V3, ref: V3): void {
  tri(pos, a, b, c, ref);
  tri(pos, b, d, c, ref);
}

/** a flat-shaded geometry from a triangle soup */
export function soup(pos: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** a transformed, flat vertex-coloured copy of `g`, ready for mergeColored() */
export function part(g: THREE.BufferGeometry, col: number, x = 0, y = 0, z = 0, o: Xf = {}): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g.clone();
  ng.deleteAttribute('uv');
  _o.position.set(x, y, z);
  _o.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
  _o.scale.set(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1);
  _o.updateMatrix();
  ng.applyMatrix4(_o.matrix);
  const n = ng.attributes.position.count;
  const arr = new Float32Array(n * 3);
  _c.setHex(col);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = _c.r;
    arr[i * 3 + 1] = _c.g;
    arr[i * 3 + 2] = _c.b;
  }
  ng.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.dispose();
  return ng;
}

/** the same colour, lighter (k > 1) or darker (k < 1) */
export function shade(col: number, k: number): number {
  _c.setHex(col).multiplyScalar(k);
  return _c.getHex();
}

/** merges painted parts into one geometry (and frees the parts) */
export function mergeColored(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return g;
}

export interface BarrelOpts {
  /** belly radius */
  r?: number;
  h?: number;
  staves?: number;
  wood?: number;
  wood2?: number;
  hoop?: number;
  lid?: number;
  seed?: number;
}

/**
 * A cooper's barrel: bent staves that bulge at the belly, a sunken lid inside the chime (the rim the staves rise
 * above it), four iron hoops and a bung. Returned as two vertex-coloured geometries: the wood and the iron.
 */
export function barrelGeometries(o: BarrelOpts = {}): { wood: THREE.BufferGeometry; metal: THREE.BufferGeometry } {
  const r = o.r ?? 0.42;
  const h = o.h ?? 0.95;
  const n = o.staves ?? 14;
  const wood = o.wood ?? 0x7c5333;
  const wood2 = o.wood2 ?? 0x8a5f3b;
  const hoop = o.hoop ?? 0x475569;
  const lid = o.lid ?? 0x9a6e44;
  let s = o.seed ?? 7;
  const rnd = (): number => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  const R = (t: number): number => r * (0.78 + 0.22 * Math.sin(P * t));
  const rings = 7;
  const woodParts: THREE.BufferGeometry[] = [];
  const metalParts: THREE.BufferGeometry[] = [];

  // staves: one bent strip each, alternating shades so the joints read
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * P * 2;
    const a1 = ((i + 1) / n) * P * 2;
    const am = (a0 + a1) / 2;
    const pos: number[] = [];
    for (let j = 0; j < rings - 1; j++) {
      const t0 = j / (rings - 1);
      const t1 = (j + 1) / (rings - 1);
      const r0 = R(t0);
      const r1 = R(t1);
      quad(
        pos,
        [Math.cos(a0) * r0, t0 * h, Math.sin(a0) * r0],
        [Math.cos(a1) * r0, t0 * h, Math.sin(a1) * r0],
        [Math.cos(a0) * r1, t1 * h, Math.sin(a0) * r1],
        [Math.cos(a1) * r1, t1 * h, Math.sin(a1) * r1],
        [0, h / 2, 0]
      );
    }
    woodParts.push(part(soup(pos), shade(i % 2 ? wood : wood2, 0.9 + rnd() * 0.2)));
  }

  // chime: the staves stand a little proud of the sunken lid
  const rIn = r * 0.69;
  const lidY = h - 0.055 * (h / 0.95);
  const rim: number[] = [];
  const wall: number[] = [];
  const disc: number[] = [];
  const below: V3 = [0, h + 1, 0];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * P * 2;
    const a1 = ((i + 1) / n) * P * 2;
    const am = (a0 + a1) / 2;
    const far: V3 = [Math.cos(am) * 5, lidY, Math.sin(am) * 5];
    quad(
      rim,
      [Math.cos(a0) * R(1), h, Math.sin(a0) * R(1)],
      [Math.cos(a1) * R(1), h, Math.sin(a1) * R(1)],
      [Math.cos(a0) * rIn, h, Math.sin(a0) * rIn],
      [Math.cos(a1) * rIn, h, Math.sin(a1) * rIn],
      below
    );
    quad(
      wall,
      [Math.cos(a0) * rIn, h, Math.sin(a0) * rIn],
      [Math.cos(a1) * rIn, h, Math.sin(a1) * rIn],
      [Math.cos(a0) * rIn, lidY, Math.sin(a0) * rIn],
      [Math.cos(a1) * rIn, lidY, Math.sin(a1) * rIn],
      far
    );
    tri(disc, [0, lidY, 0], [Math.cos(a0) * rIn, lidY, Math.sin(a0) * rIn], [Math.cos(a1) * rIn, lidY, Math.sin(a1) * rIn], below);
  }
  woodParts.push(part(soup(rim), shade(wood2, 1.25)));
  woodParts.push(part(soup(wall), shade(wood, 0.6)));
  woodParts.push(part(soup(disc), lid));
  // the lid is three boards
  for (const zz of [-rIn * 0.36, rIn * 0.36]) {
    woodParts.push(part(new THREE.BoxGeometry(rIn * 1.8, 0.012, 0.018), shade(wood, 0.55), 0, lidY + 0.004, zz));
  }
  // bung on the belly
  const ba = rnd() * P * 2;
  woodParts.push(
    part(new THREE.CylinderGeometry(0.038 * (r / 0.42), 0.046 * (r / 0.42), 0.07, 8), shade(wood, 0.62), Math.cos(ba) * (r + 0.012), h / 2, Math.sin(ba) * (r + 0.012), {
      rz: -P / 2,
      ry: -ba,
    })
  );

  // iron hoops: a band with a lip top and bottom
  const hh = 0.058 * (h / 0.95);
  for (const t of [0.1, 0.31, 0.69, 0.9]) {
    const y = t * h;
    const ro = R(t) + 0.013;
    const ri = R(t) - 0.01;
    const pos: number[] = [];
    const seg = 18;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * P * 2;
      const a1 = ((i + 1) / seg) * P * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      quad(pos, [c0 * ro, y - hh / 2, s0 * ro], [c1 * ro, y - hh / 2, s1 * ro], [c0 * ro, y + hh / 2, s0 * ro], [c1 * ro, y + hh / 2, s1 * ro], [0, y, 0]);
      quad(pos, [c0 * ri, y + hh / 2, s0 * ri], [c1 * ri, y + hh / 2, s1 * ri], [c0 * ro, y + hh / 2, s0 * ro], [c1 * ro, y + hh / 2, s1 * ro], [0, y - 1, 0]);
      quad(pos, [c0 * ri, y - hh / 2, s0 * ri], [c1 * ri, y - hh / 2, s1 * ri], [c0 * ro, y - hh / 2, s0 * ro], [c1 * ro, y - hh / 2, s1 * ro], [0, y + 1, 0]);
    }
    metalParts.push(part(soup(pos), shade(hoop, 0.92 + rnd() * 0.16)));
  }
  return { wood: mergeColored(woodParts), metal: mergeColored(metalParts) };
}
