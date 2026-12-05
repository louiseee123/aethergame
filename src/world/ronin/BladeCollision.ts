// Keeps a held weapon out of solid things: the wearer's own body (torso, hips, legs, head, off arm, scabbard), the
// ground (terrain height under every point of the blade) and the island's static boxes (walls, fountain, well, rocks).
//
// The weapon is a segment pivoting about the grip. Every frame a handful of sample points along it are tested against
// a few capsules; the deepest offender is pushed out by rotating the blade about the grip (the smallest rotation that
// moves that point along the contact normal). The same guard pushes the grip itself out of the body and walls.
import * as THREE from 'three';

/** A static world box the blade must not enter (the same AABBs characters collide with; `maxY` is its top). */
export interface BladeObstacle {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
}

let worldObstacles: BladeObstacle[] = [];
let groundFn: ((x: number, z: number) => number) | null = null;

/** Point the blade collision at the current island (called whenever the world is built or rebuilt). */
export function setBladeWorld(
  obstacles: BladeObstacle[] | null,
  ground: ((x: number, z: number) => number) | null
): void {
  worldObstacles = obstacles ?? [];
  groundFn = ground;
}

/** How far a weapon reaches from the grip along the socket's +Z (tip) and -Z (butt), and how thick it is. */
export interface BladeExtent {
  tip: number;
  butt: number;
  radius: number;
}

/** Measures a weapon model in its own socket space (the group's origin = the grip, +Z = the business end). */
export function measureBlade(group: THREE.Object3D): BladeExtent {
  group.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(group, true);
  box.applyMatrix4(new THREE.Matrix4().copy(group.matrixWorld).invert());
  const halfW = Math.max(Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.y), Math.abs(box.max.y));
  return {
    tip: Math.max(0.2, box.max.z),
    butt: Math.min(0, box.min.z),
    radius: Math.min(0.09, Math.max(0.03, halfW)),
  };
}

const MAX_CAPS = 16;
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _wn = new THREE.Vector3();
const _pw = new THREE.Vector3();
const _m3 = new THREE.Matrix3();
const _d0 = new THREE.Vector3();
const _np = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _bn = new THREE.Vector3();

export class BladeGuard {
  /** capsules of the wearer's own body, root frame: ax ay az bx by bz r */
  private caps = new Float32Array(MAX_CAPS * 7);
  private nCaps = 0;
  /** the first `nSolid` capsules are solid for the grip too (torso, hips, thighs) */
  private nSolid = 0;
  private samples: number[] = [];
  private near: BladeObstacle[] = [];
  private rootWorld = new THREE.Matrix4();
  private worldRotT = new THREE.Matrix3();
  private scale = 1;
  private baseY = 0;
  private world = false;
  /** deepest penetration of the last resolve (m, before correction) and the rotation it took (rad) */
  public lastDepth = 0;
  public lastTurn = 0;
  /** what the blade ran into last frame: capsule index, -1 ground, -2 static box, -3 nothing */
  public lastHit = -3;
  /** dev diagnostics: per solver step [hit, depth, distance along the blade, rotation] */
  public trace: number[] = [];

  /** Start a frame: which static boxes are within reach of this character. */
  public begin(root: THREE.Object3D, reach: number, includeWorld = true): void {
    root.updateWorldMatrix(true, false);
    const m = this.rootWorld.copy(root.matrixWorld);
    this.scale = Math.hypot(m.elements[0], m.elements[1], m.elements[2]) || 1;
    this.worldRotT.setFromMatrix4(m).transpose();
    const rx = m.elements[12];
    const ry = m.elements[13];
    const rz = m.elements[14];
    this.baseY = ry;
    this.nCaps = 0;
    this.nSolid = 0;
    this.near.length = 0;
    this.trace.length = 0;
    this.world = includeWorld && (worldObstacles.length > 0 || groundFn !== null);
    if (!this.world) return;
    const r = reach * this.scale;
    for (const o of worldObstacles) {
      if (rx + r < o.minX || rx - r > o.maxX || rz + r < o.minZ || rz - r > o.maxZ || o.maxY < ry - 0.6) continue;
      this.near.push(o);
    }
  }

  /** Capsule in the root frame. The first ones added are solid for the grip as well. */
  public addCapsule(a: THREE.Vector3, b: THREE.Vector3, r: number): void {
    if (this.nCaps >= MAX_CAPS) return;
    const c = this.caps;
    const k = this.nCaps * 7;
    c[k] = a.x;
    c[k + 1] = a.y;
    c[k + 2] = a.z;
    c[k + 3] = b.x;
    c[k + 4] = b.y;
    c[k + 5] = b.z;
    c[k + 6] = r;
    this.nCaps++;
  }

  /** Call after the solid capsules (torso, hips, thighs) have been added. */
  public sealSolid(): void {
    this.nSolid = this.nCaps;
  }

  /** Sample distances along the weapon from the grip (negative = behind it). */
  public setExtent(e: BladeExtent | null, butt = true): void {
    const s = this.samples;
    s.length = 0;
    if (!e) return;
    const step = 0.09;
    const n = Math.min(20, Math.max(2, Math.ceil((e.tip - 0.15) / step)));
    for (let i = 0; i <= n; i++) s.push(0.15 + ((e.tip - 0.15) * i) / n);
    if (butt && e.butt < -0.24) {
      const m = Math.min(8, Math.max(1, Math.ceil((-0.16 - e.butt) / 0.14)));
      for (let i = 0; i <= m; i++) s.push(-0.16 + ((e.butt + 0.16) * i) / m);
    }
  }

  private capDepth(i: number, px: number, py: number, pz: number, rad: number, out: THREE.Vector3): number {
    const c = this.caps;
    const k = i * 7;
    const ax = c[k];
    const ay = c[k + 1];
    const az = c[k + 2];
    const bx = c[k + 3] - ax;
    const by = c[k + 4] - ay;
    const bz = c[k + 5] - az;
    const l2 = bx * bx + by * by + bz * bz;
    let t = l2 > 1e-9 ? ((px - ax) * bx + (py - ay) * by + (pz - az) * bz) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = px - (ax + bx * t);
    const dy = py - (ay + by * t);
    const dz = pz - (az + bz * t);
    const rr = c[k + 6] + rad;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= rr * rr) return 0;
    const dist = Math.sqrt(d2);
    if (dist > 1e-5) out.set(dx / dist, dy / dist, dz / dist);
    else out.set(0, 0, 1);
    return rr - dist;
  }

  /** Depth of a world-space point below the terrain / inside a static box; writes the world normal. */
  private worldDepth(pw: THREE.Vector3, radW: number, out: THREE.Vector3): number {
    let depth = 0;
    const gy = groundFn ? groundFn(pw.x, pw.z) : this.baseY;
    const dg = gy + radW - pw.y;
    if (dg > 0) {
      depth = dg;
      out.set(0, 1, 0);
    }
    const near = this.near;
    for (let i = 0; i < near.length; i++) {
      const o = near[i];
      if (pw.x <= o.minX || pw.x >= o.maxX || pw.z <= o.minZ || pw.z >= o.maxZ || pw.y >= o.maxY) continue;
      // the nearest face is the way out
      let m = pw.x - o.minX;
      _bn.set(-1, 0, 0);
      let d = o.maxX - pw.x;
      if (d < m) {
        m = d;
        _bn.set(1, 0, 0);
      }
      d = pw.z - o.minZ;
      if (d < m) {
        m = d;
        _bn.set(0, 0, -1);
      }
      d = o.maxZ - pw.z;
      if (d < m) {
        m = d;
        _bn.set(0, 0, 1);
      }
      d = o.maxY - pw.y;
      if (d < m) {
        m = d;
        _bn.set(0, 1, 0);
      }
      d = m + radW;
      if (d > depth) {
        depth = d;
        out.copy(_bn);
      }
    }
    return depth;
  }

  /**
   * Rotates the blade direction `d` (unit, root frame) about the grip `g` until no sample point is inside anything.
   * Returns true when the direction was changed; the applied rotation is left in `outAxis` (root frame) / `outAngle`.
   */
  public resolve(
    g: THREE.Vector3,
    d: THREE.Vector3,
    rad: number,
    side: THREE.Vector3,
    outAxis: THREE.Vector3
  ): number {
    _d0.copy(d);
    this.lastDepth = 0;
    this.lastHit = -3;
    let turned = 0;
    const s = this.samples;
    if (s.length === 0) return 0;
    for (let iter = 0; iter < 6; iter++) {
      let worst = 1e-4;
      let ws = 0;
      let hit = -3;
      _n.set(0, 1, 0);
      for (let i = 0; i < s.length; i++) {
        const si = s[i];
        _p.copy(g).addScaledVector(d, si);
        for (let c = 0; c < this.nCaps; c++) {
          const depth = this.capDepth(c, _p.x, _p.y, _p.z, rad, _wn);
          if (depth > worst) {
            worst = depth;
            ws = si;
            hit = c;
            _n.copy(_wn);
          }
        }
        if (this.world) {
          _pw.copy(_p).applyMatrix4(this.rootWorld);
          const depth = this.worldDepth(_pw, rad * this.scale, _wn) / this.scale;
          if (depth > worst) {
            worst = depth;
            ws = si;
            hit = this.near.length > 0 && _wn.y < 0.5 ? -2 : -1;
            _n.copy(_wn).applyMatrix3(this.worldRotT).normalize();
          }
        }
      }
      if (worst <= 1e-4) break;
      if (iter === 0) {
        this.lastDepth = worst;
        this.lastHit = hit;
      }
      // Swing the blade in the plane of (blade, contact normal) until that sample clears the surface: the sample's
      // height above it is |s| * cos(angle between blade and normal), so the needed angle is known exactly.
      const sg = ws < 0 ? -1 : 1;
      const c0 = clamp(d.dot(_n), -1, 1);
      const need = clamp(c0 + (sg * worst) / Math.max(Math.abs(ws), 0.2), -1, 1);
      // the blade's own component across the normal: the new direction stays in the plane of (blade, normal)
      _np.copy(d).addScaledVector(_n, -c0);
      let len = _np.length();
      if (len < 1e-3) {
        // the blade points straight into the surface: no preferred way out, so swing it aside about its own flat
        _np.crossVectors(_n, side);
        len = _np.length();
        if (len < 1e-4) break;
      }
      _np.multiplyScalar(1 / len);
      const a0 = Math.acos(c0);
      // a point close to the fist is better fixed by moving the hand (pushOut) than by swinging the whole weapon;
      // a blade pointing straight into a surface is simply laid on it (hard cap), everything else is nudged
      const near = Math.abs(ws) < 0.3;
      const cap = len < 1e-3 ? 1.57 : near ? 0.2 : 0.6;
      const delta = clamp(a0 - Math.acos(need), -cap, cap);
      const a = a0 - delta;
      d.copy(_n).multiplyScalar(Math.cos(a)).addScaledVector(_np, Math.sin(a)).normalize();
      turned += Math.abs(delta);
      this.trace.push(hit, worst, ws, c0, need, delta);
    }
    if (turned > 0) {
      _axis.crossVectors(_d0, d);
      const sn = _axis.length();
      const angle = Math.atan2(sn, _d0.dot(d));
      if (sn > 1e-6) outAxis.copy(_axis).multiplyScalar(1 / sn);
      else outAxis.set(0, 1, 0);
      this.lastTurn = angle;
      return angle;
    }
    this.lastTurn = 0;
    return 0;
  }

  /** Pushes a point (the grip, root frame) out of the body, the ground and the walls. Returns true when it moved. */
  public pushOut(p: THREE.Vector3, margin: number): boolean {
    let moved = false;
    for (let c = 0; c < this.nSolid; c++) {
      const depth = this.capDepth(c, p.x, p.y, p.z, margin, _wn);
      if (depth > 0) {
        p.addScaledVector(_wn, depth);
        moved = true;
      }
    }
    if (this.world) {
      _pw.copy(p).applyMatrix4(this.rootWorld);
      const depth = this.worldDepth(_pw, margin * this.scale, _wn) / this.scale;
      if (depth > 0) {
        _wn.applyMatrix3(this.worldRotT).normalize();
        p.addScaledVector(_wn, depth);
        moved = true;
      }
    }
    return moved;
  }
}
