// Soft-bodied creature kit: a procedural SPINE (a poly-line the rig bends every frame) plus tubes, fans and ribbons that are
// re-skinned from it. This is what lets a serpent, a koi or a manta undulate with a smooth travelling wave instead of
// rotating rigid parts (the quadruped / bird rigs stay jointed; these animals are boneless).
//
// Axes follow the other creature rigs: the body points along +Z (head in front), so a spine runs head (index 0) to tail (index n)
// toward -Z; `S` is the side axis, `U` the up axis of each ring.
import * as THREE from 'three';

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _q = new THREE.Quaternion();
const YUP = new THREE.Vector3(0, 1, 0);
const ZFWD = new THREE.Vector3(0, 0, 1);

export class Spine {
  public readonly n: number;
  public readonly pts: THREE.Vector3[] = [];
  public readonly T: THREE.Vector3[] = [];
  public readonly S: THREE.Vector3[] = [];
  public readonly U: THREE.Vector3[] = [];
  /** per-ring twist about the tangent (rad): banking of a manta, a flicked tail */
  public readonly roll: number[] = [];

  constructor(n: number) {
    this.n = n;
    for (let i = 0; i <= n; i++) {
      this.pts.push(new THREE.Vector3(0, 0, -i * 0.1));
      this.T.push(new THREE.Vector3(0, 0, -1));
      this.S.push(new THREE.Vector3(-1, 0, 0));
      this.U.push(new THREE.Vector3(0, 1, 0));
      this.roll.push(0);
    }
  }

  /** frames from the points (reference up = +Y, with the roll applied) */
  public solve(): void {
    const n = this.n;
    for (let i = 0; i <= n; i++) {
      const p0 = this.pts[Math.max(0, i - 1)];
      const p1 = this.pts[Math.min(n, i + 1)];
      const T = this.T[i].subVectors(p1, p0);
      if (T.lengthSq() < 1e-10) T.set(0, 0, -1);
      T.normalize();
      const ref = Math.abs(T.y) > 0.96 ? ZFWD : YUP;
      const S = this.S[i].crossVectors(ref, T).normalize();
      const U = this.U[i].crossVectors(T, S).normalize();
      const r = this.roll[i];
      if (r !== 0) {
        _q.setFromAxisAngle(T, r);
        S.applyQuaternion(_q);
        U.applyQuaternion(_q);
      }
    }
  }

  /** position along the spine at a fractional index (for fins, eyes, lures that ride the body) */
  public at(f: number, out: THREE.Vector3): THREE.Vector3 {
    const i = Math.min(this.n - 1e-6, Math.max(0, f));
    const i0 = Math.floor(i);
    return out.lerpVectors(this.pts[i0], this.pts[i0 + 1], i - i0);
  }

  public frameAt(f: number, S: THREE.Vector3, U: THREE.Vector3, T: THREE.Vector3): void {
    const i = Math.min(this.n - 1e-6, Math.max(0, f));
    const i0 = Math.floor(i);
    const k = i - i0;
    S.lerpVectors(this.S[i0], this.S[i0 + 1], k).normalize();
    U.lerpVectors(this.U[i0], this.U[i0 + 1], k).normalize();
    T.lerpVectors(this.T[i0], this.T[i0 + 1], k).normalize();
  }
}

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface TubeSpec {
  /** first / last spine index covered (inclusive) */
  i0: number;
  i1: number;
  radial: number;
  /** half-width / half-height at u (0 at i0 .. 1 at i1) */
  rx: (u: number) => number;
  ry: (u: number) => number;
  /** static vertex colour: u along the tube, angle a (0 = +S side, pi/2 = up, pi = -S, 3pi/2 = belly) */
  paint: (u: number, a: number, out: Rgba) => void;
  /** extra displacement of a vertex along the ring's up axis (wing flaps): lateral = signed distance along S */
  lift?: (u: number, lateral: number, a: number) => number;
  /** extra displacement along the tangent (sweeps wingtips back) */
  sweep?: (u: number, lateral: number, a: number) => number;
}

/** A tube (or, with a tiny ry, a flat fin / wing) skinned over a range of a Spine. Re-skinned by update(). */
export class FlexTube {
  public readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.BufferGeometry();
  private readonly pos: Float32Array;
  private readonly rings: number;
  private readonly R: number;
  /** cached (cos, sin) of each radial step */
  private readonly cs: Float32Array;

  constructor(private readonly spine: Spine, private readonly spec: TubeSpec, material: THREE.Material) {
    const rings = spec.i1 - spec.i0 + 1;
    const R = spec.radial;
    this.rings = rings;
    this.R = R;
    this.pos = new Float32Array(rings * R * 3);
    this.cs = new Float32Array(R * 2);
    const col = new Float32Array(rings * R * 4);
    const c: Rgba = { r: 1, g: 1, b: 1, a: 1 };
    for (let j = 0; j < R; j++) {
      const a = (j / R) * Math.PI * 2;
      this.cs[j * 2] = Math.cos(a);
      this.cs[j * 2 + 1] = Math.sin(a);
    }
    for (let i = 0; i < rings; i++) {
      const u = rings > 1 ? i / (rings - 1) : 0;
      for (let j = 0; j < R; j++) {
        c.r = c.g = c.b = c.a = 1;
        spec.paint(u, (j / R) * Math.PI * 2, c);
        const k = (i * R + j) * 4;
        col[k] = c.r;
        col[k + 1] = c.g;
        col[k + 2] = c.b;
        col[k + 3] = c.a;
      }
    }
    const idx: number[] = [];
    for (let i = 0; i < rings - 1; i++) {
      for (let j = 0; j < R; j++) {
        const a = i * R + j;
        const b = i * R + ((j + 1) % R);
        const cc = (i + 1) * R + j;
        const d = (i + 1) * R + ((j + 1) % R);
        idx.push(a, cc, b, b, cc, d);
      }
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.update();
  }

  public update(): void {
    const sp = this.spine;
    const { i0, rx, ry, lift, sweep } = this.spec;
    const rings = this.rings;
    const R = this.R;
    const pos = this.pos;
    for (let i = 0; i < rings; i++) {
      const k = i0 + i;
      const u = rings > 1 ? i / (rings - 1) : 0;
      const P = sp.pts[k];
      const S = sp.S[k];
      const U = sp.U[k];
      const T = sp.T[k];
      const wx = rx(u);
      const wy = ry(u);
      for (let j = 0; j < R; j++) {
        const ca = this.cs[j * 2];
        const sa = this.cs[j * 2 + 1];
        const lat = ca * wx;
        let x = P.x + S.x * lat + U.x * sa * wy;
        let y = P.y + S.y * lat + U.y * sa * wy;
        let z = P.z + S.z * lat + U.z * sa * wy;
        if (lift) {
          const l = lift(u, lat, Math.atan2(sa, ca));
          x += U.x * l;
          y += U.y * l;
          z += U.z * l;
        }
        if (sweep) {
          const w = sweep(u, lat, Math.atan2(sa, ca));
          x += T.x * w;
          y += T.y * w;
          z += T.z * w;
        }
        const o = (i * R + j) * 3;
        pos[o] = x;
        pos[o + 1] = y;
        pos[o + 2] = z;
      }
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.geo.computeVertexNormals();
  }

  public dispose(): void {
    this.geo.dispose();
  }
}

/**
 * A fin: a strip standing off the spine over [f0, f1] (fractional spine indices). At each station the base sits on `side`
 * (0 = the back, +1/-1 = the flanks) and the tip is `height(u)` away along the stand-off axis, raked back by `rake(u)` and
 * waving with the spine. The strip is two quads thick (tip fades via the vertex alpha).
 */
export interface FinSpec {
  f0: number;
  f1: number;
  stations: number;
  /** -1 / 0 / +1: which side of the body the base rides (0 = dorsal, -2 = ventral) */
  side: number;
  /** distance the base sits from the spine centre (the body radius there) */
  base: (u: number) => number;
  height: (u: number) => number;
  rake: (u: number) => number;
  /** lateral splay of the tip away from the body (pectoral fins, tail veils) */
  splay?: (u: number) => number;
  colorRoot: THREE.Color;
  colorTip: THREE.Color;
  alphaRoot: number;
  alphaTip: number;
}

export class FlexFin {
  public readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.BufferGeometry();
  private readonly pos: Float32Array;

  constructor(private readonly spine: Spine, private readonly spec: FinSpec, material: THREE.Material) {
    const n = spec.stations;
    this.pos = new Float32Array(n * 2 * 3);
    const col = new Float32Array(n * 2 * 4);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 2; k++) {
        const c = k === 0 ? spec.colorRoot : spec.colorTip;
        const o = (i * 2 + k) * 4;
        col[o] = c.r;
        col[o + 1] = c.g;
        col[o + 2] = c.b;
        col[o + 3] = k === 0 ? spec.alphaRoot : spec.alphaTip;
      }
    }
    const idx: number[] = [];
    for (let i = 0; i < n - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, material);
    this.mesh.frustumCulled = false;
    this.update();
  }

  public update(): void {
    const sp = this.spine;
    const s = this.spec;
    const n = s.stations;
    for (let i = 0; i < n; i++) {
      const u = n > 1 ? i / (n - 1) : 0;
      const f = s.f0 + (s.f1 - s.f0) * u;
      sp.at(f, _a);
      sp.frameAt(f, _b, _c, _q_T);
      // axis the fin stands along: up for dorsal, +-side for flank fins, -up for ventral
      const ax = s.side === 0 ? _c : s.side === -2 ? _c : _b;
      const sg = s.side === 0 ? 1 : s.side === -2 ? -1 : s.side;
      const base = s.base(u);
      const bx = _a.x + ax.x * sg * base;
      const by = _a.y + ax.y * sg * base;
      const bz = _a.z + ax.z * sg * base;
      const h = s.height(u);
      const rk = s.rake(u);
      const sp2 = s.splay ? s.splay(u) : 0;
      const o = i * 6;
      this.pos[o] = bx;
      this.pos[o + 1] = by;
      this.pos[o + 2] = bz;
      // the tip: out along the axis, raked back along the tangent, splayed along the other lateral axis
      const lat = s.side === 0 || s.side === -2 ? _b : _c;
      this.pos[o + 3] = bx + ax.x * sg * h + _q_T.x * rk + lat.x * sp2;
      this.pos[o + 4] = by + ax.y * sg * h + _q_T.y * rk + lat.y * sp2;
      this.pos[o + 5] = bz + ax.z * sg * h + _q_T.z * rk + lat.z * sp2;
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.geo.computeVertexNormals();
  }
}

const _q_T = new THREE.Vector3();
