// Shared helpers for the Wandering-Wind-Ronin hero: procedural textures, sculpt-ish geometry builders,
// a two-bone IK solver and the spring / inertia solvers that give the sword, hair, scarf and rope their weight.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const TAU = Math.PI * 2;
export const clamp = THREE.MathUtils.clamp;
export const lerp = THREE.MathUtils.lerp;

/** Hermite smoothstep on [a,b]. */
export function sstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Frame-rate independent exponential smoothing toward target. */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

/** Smooth minimum (polynomial) - used to blend leg-reach limits into the pelvis height without kinks. */
export function smin(a: number, b: number, k: number): number {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return lerp(b, a, h) - k * h * (1 - h);
}

export function wrapAngle(a: number): number {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

// ---------------------------------------------------------------------------------------------
// Procedural textures (canvas) - generated once and shared
// ---------------------------------------------------------------------------------------------

let braidCache: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } | null = null;

/** Chunky three-strand plait (shimenawa-style rope). U runs along the rope, V around it. */
export function makeBraidTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  if (braidCache) return braidCache;
  const W = 256;
  const H = 128;
  const draw = (colored: boolean): HTMLCanvasElement => {
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const g = cv.getContext('2d')!;
    g.fillStyle = colored ? '#6a4120' : '#2a2a2a';
    g.fillRect(0, 0, W, H);
    const reps = 8;
    const period = W / reps;
    for (let side = 0; side < 2; side++) {
      const cy = H * (0.25 + 0.5 * side);
      const hh = H * 0.285;
      for (let i = -1; i <= reps; i++) {
        const x0 = i * period;
        g.beginPath();
        g.moveTo(x0, cy - hh);
        g.lineTo(x0 + period * 0.52, cy);
        g.lineTo(x0, cy + hh);
        g.lineTo(x0 + period * 0.4, cy + hh);
        g.lineTo(x0 + period * 0.92, cy);
        g.lineTo(x0 + period * 0.4, cy - hh);
        g.closePath();
        const grad = g.createLinearGradient(x0, cy - hh, x0 + period * 0.9, cy + hh);
        if (colored) {
          grad.addColorStop(0, '#d6a566');
          grad.addColorStop(0.5, '#b57a3f');
          grad.addColorStop(1, '#94622f');
        } else {
          grad.addColorStop(0, '#ffffff');
          grad.addColorStop(1, '#9a9a9a');
        }
        g.fillStyle = grad;
        g.fill();
        g.lineWidth = 1.4;
        g.strokeStyle = colored ? '#7a4d25' : '#101010';
        g.stroke();
      }
    }
    return cv;
  };
  const map = new THREE.CanvasTexture(draw(true));
  map.colorSpace = THREE.SRGBColorSpace;
  const bump = new THREE.CanvasTexture(draw(false));
  for (const t of [map, bump]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
  }
  braidCache = { map, bump };
  return braidCache;
}

const wrapCache = new Map<number, THREE.CanvasTexture>();

/** Tsuka-ito "hishimaki" diamond wrap: dark braided silk with ray-skin diamonds showing through. */
export function makeDiamondWrapTexture(wrapHex: number): THREE.CanvasTexture {
  const hit = wrapCache.get(wrapHex);
  if (hit) return hit;
  const W = 128;
  const H = 256;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  const base = new THREE.Color(wrapHex);
  const dark = base.clone().multiplyScalar(0.62).getStyle();
  const mid = base.getStyle();
  const light = base.clone().lerp(new THREE.Color(0xffffff), 0.28).getStyle();
  g.fillStyle = dark;
  g.fillRect(0, 0, W, H);
  const cols = 3;
  const rows = 8;
  const cw = W / cols;
  const rh = H / rows;
  // crossing wrap strands
  g.lineWidth = 7;
  g.strokeStyle = mid;
  for (let i = -rows; i <= cols + rows; i++) {
    g.beginPath();
    g.moveTo(i * cw * 0.5, 0);
    g.lineTo(i * cw * 0.5 + H * 0.5, H);
    g.stroke();
    g.beginPath();
    g.moveTo(i * cw * 0.5, 0);
    g.lineTo(i * cw * 0.5 - H * 0.5, H);
    g.stroke();
  }
  // ray-skin diamonds
  for (let r = -1; r <= rows; r++) {
    for (let c = -1; c <= cols; c++) {
      const cx = (c + (r % 2 ? 0.5 : 0)) * cw;
      const cy = r * rh + rh * 0.5;
      g.beginPath();
      g.moveTo(cx, cy - rh * 0.34);
      g.lineTo(cx + cw * 0.2, cy);
      g.lineTo(cx, cy + rh * 0.34);
      g.lineTo(cx - cw * 0.2, cy);
      g.closePath();
      g.fillStyle = '#d9ceb4';
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = light;
      g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  wrapCache.set(wrapHex, tex);
  return tex;
}

// ---------------------------------------------------------------------------------------------
// Geometry builders
// ---------------------------------------------------------------------------------------------

/** LatheGeometry from [radius, y] pairs, optionally resampled through a spline for a smooth organic profile. */
export function latheSmooth(
  profile: [number, number][],
  segments = 24,
  samples = 0,
  phiStart = 0,
  phiLength = TAU
): THREE.BufferGeometry {
  let pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  if (samples > 0) pts = new THREE.SplineCurve(pts).getPoints(samples);
  return new THREE.LatheGeometry(pts, segments, phiStart, phiLength);
}

export interface ClothLatheOptions {
  segments?: number;
  samples?: number;
  phiStart?: number;
  phiLength?: number;
  foldAmp?: number;
  foldFreq?: number;
  foldPhase?: number;
  foldRise?: number;
  /** Extra vertical displacement per vertex (phi, y, t∈[0,1] along the profile) - slanted/torn hems etc. */
  yFn?: (phi: number, y: number, t: number) => number;
}

/** Lathe with procedural cloth folds baked into the vertices (smooth normals, seam-free). */
export function clothLathe(profile: [number, number][], o: ClothLatheOptions = {}): THREE.BufferGeometry {
  const geo = latheSmooth(profile, o.segments ?? 28, o.samples ?? 18, o.phiStart ?? 0, o.phiLength ?? TAU);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  let yMin = Infinity;
  let yMax = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    yMin = Math.min(yMin, pos.getY(i));
    yMax = Math.max(yMax, pos.getY(i));
  }
  const amp = o.foldAmp ?? 0;
  const freq = o.foldFreq ?? 6;
  const phase = o.foldPhase ?? 0;
  const rise = o.foldRise ?? 2.5;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const phi = Math.atan2(x, z);
    const t = (y - yMin) / (yMax - yMin || 1);
    const r = Math.hypot(x, z);
    const env = 0.35 + 0.65 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.9 + 0.2);
    const k = 1 + amp * env * (Math.sin(freq * phi + phase + y * rise * 3) + 0.45 * Math.sin(freq * 2.3 * phi + phase * 1.7 - y * 5));
    pos.setXYZ(i, Math.sin(phi) * r * k, y + (o.yFn ? o.yFn(phi, y, t) : 0), Math.cos(phi) * r * k);
  }
  geo.deleteAttribute('uv');
  geo.deleteAttribute('normal');
  const merged = mergeVertices(geo, 1e-4);
  merged.computeVertexNormals();
  geo.dispose();
  return merged;
}

export interface SpikeOptions {
  length: number;
  w0: number;
  w1: number;
  notches?: number;
  notchDepth?: number;
  bend?: number;
  taperPow?: number;
  thickness?: number;
  /** Lateral kink of the very tip (lightning-bolt look). */
  kink?: number;
}

/** Flat jagged "feather blade" (hair spikes, fringe strands). Length runs along +Y, base at the origin. */
export function spikeGeometry(o: SpikeOptions): THREE.BufferGeometry {
  const N = (o.notches ?? 2) * 2 + 2;
  const L = o.length;
  const th = o.thickness ?? 0.012;
  const bend = o.bend ?? 0;
  const tp = o.taperPow ?? 1.0;
  const kink = o.kink ?? 0;
  const left: THREE.Vector2[] = [];
  const right: THREE.Vector2[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const y = L * t;
    let hw = lerp(o.w0, o.w1, Math.pow(t, tp)) * 0.5;
    const tooth = i % 2 === 1 ? 1 - (o.notchDepth ?? 0.35) : 1;
    hw *= tooth * (1 - t * 0.55);
    const cx = bend * t * t + (t > 0.8 ? kink * (t - 0.8) / 0.2 : 0);
    left.push(new THREE.Vector2(cx - hw, y));
    right.push(new THREE.Vector2(cx + hw, y));
  }
  const shape = new THREE.Shape();
  shape.moveTo(left[0].x, left[0].y);
  for (let i = 1; i <= N; i++) shape.lineTo(left[i].x, left[i].y);
  const tip = new THREE.Vector2(bend + kink, L * 1.04);
  shape.lineTo(tip.x, tip.y);
  for (let i = N; i >= 0; i--) shape.lineTo(right[i].x, right[i].y);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: th,
    bevelEnabled: true,
    bevelThickness: th * 0.35,
    bevelSize: th * 0.3,
    bevelSegments: 1,
    steps: 1,
  });
  geo.translate(0, 0, -th / 2);
  return geo;
}

/**
 * Tapered, optionally curled horn / thorn with a flattened round cross-section. Base at the origin, growing along +Y;
 * the tip curls toward local +Z by `curl` (metres) so callers can point the curl "up" via the basis they place it with.
 */
export function hornGeometry(len: number, r0: number, curl = 0, flat = 0.8, radial = 10, seg = 10): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    pts.push(new THREE.Vector3(0, len * t, curl * t * t));
  }
  const tan = new THREE.Vector3();
  const n1 = new THREE.Vector3();
  const n2 = new THREE.Vector3();
  const ref = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(seg, i + 1)];
    tan.subVectors(b, a).normalize();
    ref.set(1, 0, 0);
    n1.crossVectors(tan, ref).normalize(); // lies in the YZ (curl) plane
    n2.crossVectors(tan, n1).normalize();
    const r = r0 * Math.pow(1 - t, 0.82) + 0.0007;
    for (let k = 0; k < radial; k++) {
      const ang = (k / radial) * TAU;
      const c = Math.cos(ang) * r * flat;
      const sn = Math.sin(ang) * r;
      pos.push(pts[i].x + n1.x * c + n2.x * sn, pts[i].y + n1.y * c + n2.y * sn, pts[i].z + n1.z * c + n2.z * sn);
    }
  }
  for (let i = 0; i < seg; i++) {
    for (let k = 0; k < radial; k++) {
      const a = i * radial + k;
      const b = i * radial + ((k + 1) % radial);
      const c = (i + 1) * radial + k;
      const d = (i + 1) * radial + ((k + 1) % radial);
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * One link of a smooth flat "blade" lock (hair plume): a tapered, flattened elliptical tube along +Y, base at the origin.
 * w0/w1 = FULL width at base/top, thick = z-thickness as a fraction of the width, bendX/bendZ = tip offset (quadratic curve),
 * tipPow > 0 sharpens the last stretch into a needle point.
 */
export function lockSegGeometry(
  len: number,
  w0: number,
  w1: number,
  thick: number,
  bendX = 0,
  bendZ = 0,
  tipPow = 0,
  radial = 8,
  seg = 6
): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const cx = bendX * t * t;
    const cz = bendZ * t * t;
    const cy = len * t;
    let hw = lerp(w0, w1, t) * 0.5;
    if (tipPow > 0) hw *= 1 - Math.pow(t, tipPow) * 0.97;
    const hz = Math.max(0.0015, hw * thick);
    for (let k = 0; k < radial; k++) {
      const a = (k / radial) * TAU;
      pos.push(cx + Math.cos(a) * hw, cy, cz + Math.sin(a) * hz);
    }
  }
  for (let i = 0; i < seg; i++) {
    for (let k = 0; k < radial; k++) {
      const a = i * radial + k;
      const b = i * radial + ((k + 1) % radial);
      const c = (i + 1) * radial + k;
      const d = (i + 1) * radial + ((k + 1) % radial);
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Slightly lighter, same-hue variant of a cloth colour (keeps navy navy instead of washing out to grey). */
export function lighterCloth(base: THREE.Color, amount = 0.05): THREE.Color {
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  return new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * 1.02), Math.min(0.9, hsl.l + amount));
}

/** Flat ribbon (leather strap) swept along a path hugging a surface. Double-sided material recommended. */
export function ribbonGeometry(points: THREE.Vector3[], normals: THREE.Vector3[], width: number): THREE.BufferGeometry {
  const n = points.length;
  const pos: number[] = [];
  const idx: number[] = [];
  const t = new THREE.Vector3();
  const side = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(n - 1, i + 1)];
    t.subVectors(b, a).normalize();
    side.crossVectors(t, normals[i]).normalize();
    const p = points[i];
    pos.push(p.x + side.x * width * 0.5, p.y + side.y * width * 0.5, p.z + side.z * width * 0.5);
    pos.push(p.x - side.x * width * 0.5, p.y - side.y * width * 0.5, p.z - side.z * width * 0.5);
    if (i < n - 1) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export interface SpikedPlateOptions {
  rTop: number;
  rBottom: number;
  height: number;
  segments: number;
  arcStart: number;
  arc: number;
  spikeLen: number;
  /** spike every N-th bottom vertex (1 = every vertex alternating) */
  spikeEvery?: number;
}

/** Curved armour lamella with a crown of pointed spikes along its lower edge (samurai sode / suneate). */
export function spikedPlate(o: SpikedPlateOptions): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(o.rTop, o.rBottom, o.height, o.segments, 1, true, o.arcStart, o.arc);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const every = o.spikeEvery ?? 2;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < 0) {
      // bottom ring: vertices are laid out column by column: index within ring = i - (segments+1)
      const ring = i - (o.segments + 1);
      if (ring % every === 0) pos.setY(i, y - o.spikeLen);
    }
  }
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------------------------
// Two-bone IK (hip->knee->ankle / shoulder->elbow->wrist)
// ---------------------------------------------------------------------------------------------

const _dir = new THREE.Vector3();
const _perp = new THREE.Vector3();
const _knee = new THREE.Vector3();
const _u1 = new THREE.Vector3();
const _xAx = new THREE.Vector3();
const _yAx = new THREE.Vector3();
const _zAx = new THREE.Vector3();
const _m4 = new THREE.Matrix4();
const X_AXIS = new THREE.Vector3(1, 0, 0);

/**
 * Solves a planar two-bone chain whose bones hang along local -Y. `target` is the end effector relative to the
 * root joint in the parent frame, `pole` the preferred bend direction (knees forward, elbows back/out).
 * Writes exact local quaternions (upper bone, lower bone: pure hinge about local X). Returns reach clamp ratio.
 */
export function solveTwoBone(
  target: THREE.Vector3,
  L1: number,
  L2: number,
  pole: THREE.Vector3,
  outUpper: THREE.Quaternion,
  outLower: THREE.Quaternion
): number {
  const d0 = target.length();
  const dMax = (L1 + L2) * 0.9993;
  const dMin = Math.abs(L1 - L2) + 0.012;
  const d = clamp(d0, dMin, dMax);
  if (d0 < 1e-5) _dir.set(0, -1, 0);
  else _dir.copy(target).multiplyScalar(1 / d0);
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  _perp.copy(pole).addScaledVector(_dir, -pole.dot(_dir));
  if (_perp.lengthSq() < 1e-6) {
    _perp.set(0, 0, 1).addScaledVector(_dir, -_dir.z);
    if (_perp.lengthSq() < 1e-6) _perp.set(1, 0, 0);
  }
  _perp.normalize();
  _knee.copy(_dir).multiplyScalar(a).addScaledVector(_perp, h);
  _u1.copy(_knee).multiplyScalar(1 / L1);
  _xAx.crossVectors(_perp, _dir).normalize();
  _yAx.copy(_u1).negate();
  _zAx.crossVectors(_xAx, _yAx).normalize();
  _m4.makeBasis(_xAx, _yAx, _zAx);
  outUpper.setFromRotationMatrix(_m4);
  const cg = clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1);
  outLower.setFromAxisAngle(X_AXIS, Math.PI - Math.acos(cg));
  return d / (d0 || 1);
}

/** Orientation whose local +Z points along `forward` with local +Y as close to `up` as possible. */
export function basisQuat(forward: THREE.Vector3, up: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  _zAx.copy(forward).normalize();
  _xAx.crossVectors(up, _zAx);
  if (_xAx.lengthSq() < 1e-6) _xAx.set(1, 0, 0);
  _xAx.normalize();
  _yAx.crossVectors(_zAx, _xAx);
  _m4.makeBasis(_xAx, _yAx, _zAx);
  return out.setFromRotationMatrix(_m4);
}

// ---------------------------------------------------------------------------------------------
// Physics: rotational spring for the sword (gives it real weight / inertia) and spring chains for cloth & hair
// ---------------------------------------------------------------------------------------------

const _qErr = new THREE.Quaternion();
const _qInv = new THREE.Quaternion();
const _dq = new THREE.Quaternion();
const _ax = new THREE.Vector3();
const _tq = new THREE.Vector3();

/** Damped rotational spring following a (moving) target orientation; angular velocity lives in the same frame. */
export class QuatSpring {
  public q = new THREE.Quaternion();
  public w = new THREE.Vector3();
  private initialised = false;

  public reset(q: THREE.Quaternion): void {
    this.q.copy(q);
    this.w.set(0, 0, 0);
    this.initialised = true;
  }

  /**
   * @param omega0 natural frequency (rad/s) - lower = heavier, laggier
   * @param zeta   damping ratio - lower = more overshoot / swing
   * @param maxLag hard limit (rad) between simulated and target orientation (wrist range of motion)
   * @param torque optional external torque (rad/s^2) such as gravity sag
   */
  public step(dt: number, target: THREE.Quaternion, omega0: number, zeta: number, maxLag: number, torque?: THREE.Vector3): number {
    if (!this.initialised) this.reset(target);
    const sub = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / sub;
    const k = omega0 * omega0;
    const c = 2 * zeta * omega0;
    let angle = 0;
    for (let s = 0; s < sub; s++) {
      _qInv.copy(this.q).invert();
      _qErr.copy(target).multiply(_qInv);
      if (_qErr.w < 0) {
        _qErr.x = -_qErr.x;
        _qErr.y = -_qErr.y;
        _qErr.z = -_qErr.z;
        _qErr.w = -_qErr.w;
      }
      angle = 2 * Math.acos(clamp(_qErr.w, -1, 1));
      const sn = Math.sqrt(Math.max(0, 1 - _qErr.w * _qErr.w));
      if (sn > 1e-5) _ax.set(_qErr.x / sn, _qErr.y / sn, _qErr.z / sn);
      else _ax.set(0, 0, 0);
      _tq.copy(_ax).multiplyScalar(k * angle).addScaledVector(this.w, -c);
      if (torque) _tq.add(torque);
      this.w.addScaledVector(_tq, h);
      const mag = this.w.length() * h;
      if (mag > 1e-7) {
        _dq.setFromAxisAngle(_ax.copy(this.w).normalize(), mag);
        this.q.premultiply(_dq).normalize();
      }
    }
    // wrist range-of-motion limit
    _qInv.copy(this.q).invert();
    _qErr.copy(target).multiply(_qInv);
    if (_qErr.w < 0) {
      _qErr.x = -_qErr.x;
      _qErr.y = -_qErr.y;
      _qErr.z = -_qErr.z;
      _qErr.w = -_qErr.w;
    }
    angle = 2 * Math.acos(clamp(_qErr.w, -1, 1));
    if (angle > maxLag) {
      this.q.slerpQuaternions(target, this.q, maxLag / angle);
      this.w.multiplyScalar(0.6);
    }
    return angle;
  }
}

export interface ChainSegment {
  node: THREE.Object3D;
  restX: number;
  restY: number;
  restZ: number;
  k: number;
  c: number;
  infl: number;
  maxAng: number;
  ax: number;
  az: number;
  vx: number;
  vz: number;
  accX: number;
  accZ: number;
}

/** A hierarchy of angular springs (hair plume, scarf tail, rope tail, sash ...) driven by body inertia and wind. */
export class SpringChain {
  public segs: ChainSegment[] = [];

  public add(node: THREE.Object3D, rest: [number, number, number], k: number, c: number, infl: number, maxAng = 1.1): this {
    this.segs.push({
      node,
      restX: rest[0],
      restY: rest[1],
      restZ: rest[2],
      k,
      c,
      infl,
      maxAng,
      ax: 0,
      az: 0,
      vx: 0,
      vz: 0,
      accX: 0,
      accZ: 0,
    });
    node.rotation.set(rest[0], rest[1], rest[2]);
    return this;
  }

  /** dX / dZ: angular acceleration drive (rad/s^2) about local X / Z; wX / wZ: ambient wind drive. */
  public update(dt: number, dX: number, dZ: number, wX: number, wZ: number, coupling = 0.4): void {
    const sub = Math.max(1, Math.ceil(dt / (1 / 90)));
    const h = dt / sub;
    for (let s = 0; s < sub; s++) {
      let pX = 0;
      let pZ = 0;
      for (const g of this.segs) {
        g.accX = -g.k * g.ax - g.c * g.vx + g.infl * (dX + wX) - coupling * pX;
        g.accZ = -g.k * g.az - g.c * g.vz + g.infl * (dZ + wZ) - coupling * pZ;
        g.vx += g.accX * h;
        g.vz += g.accZ * h;
        g.ax += g.vx * h;
        g.az += g.vz * h;
        if (Math.abs(g.ax) > g.maxAng) {
          g.ax = Math.sign(g.ax) * g.maxAng;
          g.vx *= -0.2;
        }
        if (Math.abs(g.az) > g.maxAng) {
          g.az = Math.sign(g.az) * g.maxAng;
          g.vz *= -0.2;
        }
        pX = g.accX;
        pZ = g.accZ;
      }
    }
    for (const g of this.segs) g.node.rotation.set(g.restX + g.ax, g.restY, g.restZ + g.az);
  }
}
