// Geometry + shading helpers for the sculpted creature rigs (quadrupeds & the thunderbird).
// Everything is built so that neighbouring parts OVERLAP at joints (spherical caps, buried end-rings), which is what
// keeps limbs visually connected while they articulate.
import * as THREE from 'three';
import { lerp } from '../ronin/RoninKit';

export const UNIT_SPHERE = new THREE.SphereGeometry(1, 20, 14);

export interface LimbOpts {
  /** radius multiplier at `bulgeAt` (muscle belly) */
  bulge?: number;
  /** 0 = bottom end, 1 = top end */
  bulgeAt?: number;
  /** cross-section scale along X / Z */
  sx?: number;
  sz?: number;
  segs?: number;
}

/**
 * Smooth tapered limb hanging along -Y, joint (top sphere centre) at y = 0. The end caps are full spheres, so two
 * segments chained joint-to-joint always overlap and never show a gap, whatever the bend angle.
 */
export function limbGeometry(len: number, rTop: number, rBot: number, o: LimbOpts = {}): THREE.BufferGeometry {
  const bulge = o.bulge ?? 1;
  const at = o.bulgeAt ?? 0.7;
  const pts: THREE.Vector2[] = [];
  const cap = 5;
  const n = 9;
  for (let i = 0; i <= cap; i++) {
    const a = -Math.PI / 2 + (i / cap) * (Math.PI / 2);
    pts.push(new THREE.Vector2(Math.max(0.0008, rBot * Math.cos(a)), -len + rBot * Math.sin(a)));
  }
  for (let j = 1; j < n; j++) {
    const t = j / n;
    const r = lerp(rBot, rTop, t) * (1 + (bulge - 1) * Math.exp(-Math.pow((t - at) / 0.32, 2)));
    pts.push(new THREE.Vector2(r, -len * (1 - t)));
  }
  for (let i = 0; i <= cap; i++) {
    const a = (i / cap) * (Math.PI / 2);
    pts.push(new THREE.Vector2(Math.max(0.0008, rTop * Math.cos(a)), rTop * Math.sin(a)));
  }
  const geo = new THREE.LatheGeometry(pts, o.segs ?? 14);
  if (o.sx !== undefined || o.sz !== undefined) geo.scale(o.sx ?? 1, 1, o.sz ?? 1);
  return geo;
}

/** Same as limbGeometry but pointing along +Y (neck segments, horns, tail stubs...). */
export function limbUp(len: number, rBase: number, rEnd: number, o: LimbOpts = {}): THREE.BufferGeometry {
  const g = limbGeometry(len, rBase, rEnd, o);
  g.rotateX(Math.PI);
  return g;
}

/** Body of revolution along +Z. `ctrl` = [z, radius] pairs (tail -> chest); cross-section is scaled (sx, sy). */
export function bodyGeometry(
  ctrl: [number, number][],
  o: { sx?: number; sy?: number; segs?: number; samples?: number } = {}
): THREE.BufferGeometry {
  const curve = new THREE.SplineCurve(ctrl.map(([z, r]) => new THREE.Vector2(r, z)));
  const raw = curve.getPoints(o.samples ?? 40);
  const pts: THREE.Vector2[] = [];
  let lastY = -Infinity;
  for (const p of raw) {
    if (p.y <= lastY + 1e-5) continue;
    lastY = p.y;
    pts.push(new THREE.Vector2(Math.max(0.0008, p.x), p.y));
  }
  const geo = new THREE.LatheGeometry(pts, o.segs ?? 28);
  geo.rotateX(Math.PI / 2);
  geo.scale(o.sx ?? 1, o.sy ?? 1, 1);
  return geo;
}

/** Linear radius at z along a body control list (used to sit dorsal plates / saddles on the surface). */
export function radiusAt(ctrl: [number, number][], z: number): number {
  if (z <= ctrl[0][0]) return ctrl[0][1];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const [z0, r0] = ctrl[i];
    const [z1, r1] = ctrl[i + 1];
    if (z >= z0 && z <= z1) return lerp(r0, r1, (z - z0) / (z1 - z0));
  }
  return ctrl[ctrl.length - 1][1];
}

/** Tube with a per-control-point radius along a Catmull-Rom path (necks, tails, antlers, tentacles). */
export function taperedTube(
  path: THREE.Vector3[],
  radii: number[],
  o: { radial?: number; tubular?: number; flat?: number } = {}
): THREE.BufferGeometry {
  const radial = o.radial ?? 12;
  const tubular = o.tubular ?? 20;
  const flat = o.flat ?? 1;
  const curve = new THREE.CatmullRomCurve3(path);
  const frames = curve.computeFrenetFrames(tubular, false);
  const rAt = (u: number): number => {
    const f = u * (radii.length - 1);
    const i = Math.min(radii.length - 2, Math.floor(f));
    const t = f - i;
    const s = t * t * (3 - 2 * t);
    return lerp(radii[i], radii[i + 1], s);
  };
  const pos: number[] = [];
  const idx: number[] = [];
  const P = new THREE.Vector3();
  for (let i = 0; i <= tubular; i++) {
    const u = i / tubular;
    curve.getPointAt(u, P);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const r = rAt(u);
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const c = Math.cos(a) * r;
      const s = Math.sin(a) * r * flat;
      pos.push(P.x + N.x * c + B.x * s, P.y + N.y * c + B.y * s, P.z + N.z * c + B.z * s);
    }
  }
  for (let i = 0; i < tubular; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * radial + j;
      const b = i * radial + ((j + 1) % radial);
      const c = (i + 1) * radial + j;
      const d = (i + 1) * radial + ((j + 1) % radial);
      idx.push(a, b, c, b, d, c);
    }
  }
  // end caps (fans) so the open ends never show
  const startC = pos.length / 3;
  curve.getPointAt(0, P);
  pos.push(P.x, P.y, P.z);
  curve.getPointAt(1, P);
  const endC = startC + 1;
  pos.push(P.x, P.y, P.z);
  for (let j = 0; j < radial; j++) {
    const jn = (j + 1) % radial;
    idx.push(startC, jn, j);
    idx.push(endC, tubular * radial + j, tubular * radial + jn);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Flat swept blade (ears, mane tufts, crystals, feathers). The BASE sits on the origin and the tip points along +Y; the
 * blade is thin along Z and curls toward -X by `curveBack`.
 */
export function finGeometry(length: number, baseWidth: number, curveBack: number, thickness: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-baseWidth * 0.5, 0);
  shape.quadraticCurveTo(baseWidth * 0.55, length * 0.45, -curveBack, length);
  shape.quadraticCurveTo(-baseWidth * 0.5 - curveBack * 0.35, length * 0.5, -baseWidth * 0.5, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.4,
    bevelSize: thickness * 0.3,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -thickness * 0.5);
  return geo;
}

/** Slim pointed pyramid / crystal along +Y (base on the origin). */
export function crystalGeometry(len: number, r: number, sides = 4): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(r, len, sides, 1);
  g.translate(0, len * 0.5, 0);
  return g;
}

const _c = new THREE.Color();

function sstep01(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Counter-shading baked into vertex colours: back (normal up) takes `top`, belly (normal down) takes `belly`.
 * Optionally darkens everything below `sockY` (local geometry y) with `sock`, and tints the +Z tip (muzzles) with `tip`.
 */
export function paintShade(
  geo: THREE.BufferGeometry,
  top: THREE.Color,
  belly: THREE.Color,
  o: { lo?: number; hi?: number; sockY?: number; sockSoft?: number; sock?: THREE.Color; tipZ?: number; tip?: THREE.Color; noise?: number } = {}
): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const nor = geo.attributes.normal as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const ny = nor.getY(i);
    const t = sstep01(o.lo ?? -0.2, o.hi ?? 0.6, -ny);
    _c.copy(top).lerp(belly, t);
    if (o.sock && o.sockY !== undefined) {
      const w = sstep01(o.sockY, o.sockY - (o.sockSoft ?? 0.05), pos.getY(i));
      if (w > 0) _c.lerp(o.sock, w);
    }
    if (o.tip && o.tipZ !== undefined) {
      const w = sstep01(o.tipZ, o.tipZ + 0.06, pos.getZ(i));
      if (w > 0) _c.lerp(o.tip, w);
    }
    if (o.noise) {
      const n = (Math.sin(pos.getX(i) * 41 + pos.getZ(i) * 27) * Math.sin(pos.getY(i) * 37 + 1.3) + 1) * 0.5;
      _c.multiplyScalar(1 - o.noise * n);
    }
    col[i * 3] = _c.r;
    col[i * 3 + 1] = _c.g;
    col[i * 3 + 2] = _c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

export function shade(c: THREE.Color, k: number): THREE.Color {
  return c.clone().multiplyScalar(k);
}

export function tint(c: THREE.Color, to: number | THREE.Color, amount: number): THREE.Color {
  return c.clone().lerp(to instanceof THREE.Color ? to : new THREE.Color(to), amount);
}
