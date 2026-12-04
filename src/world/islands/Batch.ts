// Collects many small primitives (with a baked transform and a vertex colour) and merges them into ONE mesh,
// so a whole house, tree type or landmark costs a single draw call.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface Xf {
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

const _o = new THREE.Object3D();
const _c = new THREE.Color();

/** triangular prism: apex up, ridge along z. y = bottom */
export function prismGeo(w: number, h: number, d: number): THREE.BufferGeometry {
  const hw = w / 2;
  const hd = d / 2;
  const A = [-hw, 0, hd], B = [hw, 0, hd], C = [0, h, hd];
  const D = [-hw, 0, -hd], E = [hw, 0, -hd], F = [0, h, -hd];
  const tris = [
    A, B, C, //front
    E, D, F, //back
    B, E, F, B, F, C, //right slope
    A, C, F, A, F, D, //left slope
    A, D, E, A, E, B, //bottom
  ];
  const pos = new Float32Array(tris.length * 3);
  tris.forEach((v, i) => pos.set(v, i * 3));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

export class Batch {
  private parts: THREE.BufferGeometry[] = [];
  private base = new THREE.Matrix4();
  private stack: THREE.Matrix4[] = [];
  private m = new THREE.Matrix4();

  /** reset the placement frame: everything added afterwards is positioned relative to (x, y, z) rotated by ry */
  at(x = 0, y = 0, z = 0, ry = 0): this {
    this.stack.length = 0;
    _o.position.set(x, y, z);
    _o.rotation.set(0, ry, 0);
    _o.scale.set(1, 1, 1);
    _o.updateMatrix();
    this.base.copy(_o.matrix);
    return this;
  }

  push(x = 0, y = 0, z = 0, ry = 0): this {
    this.stack.push(this.base.clone());
    _o.position.set(x, y, z);
    _o.rotation.set(0, ry, 0);
    _o.scale.set(1, 1, 1);
    _o.updateMatrix();
    this.base.multiply(_o.matrix);
    return this;
  }

  pop(): this {
    const b = this.stack.pop();
    if (b) this.base.copy(b);
    return this;
  }

  get count(): number {
    return this.parts.length;
  }

  /** world position of a point given in the current placement frame */
  world(x: number, y: number, z: number): THREE.Vector3 {
    return new THREE.Vector3(x, y, z).applyMatrix4(this.base);
  }

  geo(g: THREE.BufferGeometry, col: number, x = 0, y = 0, z = 0, o: Xf = {}): this {
    const ng = g.index ? g.toNonIndexed() : g.clone();
    ng.deleteAttribute('uv');
    _o.position.set(x, y, z);
    _o.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    _o.scale.set(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1);
    _o.updateMatrix();
    this.m.multiplyMatrices(this.base, _o.matrix);
    ng.applyMatrix4(this.m);
    const n = ng.attributes.position.count;
    const arr = new Float32Array(n * 3);
    _c.setHex(col);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = _c.r;
      arr[i * 3 + 1] = _c.g;
      arr[i * 3 + 2] = _c.b;
    }
    ng.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    this.parts.push(ng);
    return this;
  }

  /**
   * Like geo(), but every vertex gets its own colour from `paint`, which is handed the vertex in the placement frame
   * (before the batch's own transform) and its normal. Used for foliage that is dark underneath and bright on top.
   */
  geoPaint(
    g: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    o: Xf,
    paint: (px: number, py: number, pz: number, nx: number, ny: number, nz: number, out: THREE.Color) => void
  ): this {
    const ng = g.index ? g.toNonIndexed() : g.clone();
    ng.deleteAttribute('uv');
    _o.position.set(x, y, z);
    _o.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    _o.scale.set(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1);
    _o.updateMatrix();
    ng.applyMatrix4(_o.matrix);
    const p = ng.attributes.position;
    const nrm = ng.attributes.normal;
    const arr = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      paint(p.getX(i), p.getY(i), p.getZ(i), nrm.getX(i), nrm.getY(i), nrm.getZ(i), _c);
      arr[i * 3] = _c.r;
      arr[i * 3 + 1] = _c.g;
      arr[i * 3 + 2] = _c.b;
    }
    ng.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    // the local transform is already baked in (that is what `paint` saw): only the batch's own frame is left
    ng.applyMatrix4(this.base);
    this.parts.push(ng);
    return this;
  }

  /**
   * Like geo(), but each triangle is painted as a whole (one flat facet, one colour): `paint` gets the facet's centre
   * and normal. This is what gives rocks their chipped, faceted look.
   */
  geoFaces(
    g: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    o: Xf,
    paint: (cx: number, cy: number, cz: number, nx: number, ny: number, nz: number, out: THREE.Color) => void
  ): this {
    const ng = g.index ? g.toNonIndexed() : g.clone();
    ng.deleteAttribute('uv');
    _o.position.set(x, y, z);
    _o.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    _o.scale.set(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1);
    _o.updateMatrix();
    ng.applyMatrix4(_o.matrix);
    const p = ng.attributes.position;
    const arr = new Float32Array(p.count * 3);
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const n = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 3) {
      const ax = p.getX(i), ay = p.getY(i), az = p.getZ(i);
      const bx = p.getX(i + 1), by = p.getY(i + 1), bz = p.getZ(i + 1);
      const cx = p.getX(i + 2), cy = p.getY(i + 2), cz = p.getZ(i + 2);
      e1.set(bx - ax, by - ay, bz - az);
      e2.set(cx - ax, cy - ay, cz - az);
      n.crossVectors(e1, e2).normalize();
      paint((ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3, n.x, n.y, n.z, _c);
      for (let k = 0; k < 3; k++) {
        arr[(i + k) * 3] = _c.r;
        arr[(i + k) * 3 + 1] = _c.g;
        arr[(i + k) * 3 + 2] = _c.b;
      }
    }
    ng.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    // the local transform is already baked in (that is what `paint` saw): only the batch's own frame is left
    ng.applyMatrix4(this.base);
    this.parts.push(ng);
    return this;
  }

  /** A geometry that already carries its own vertex colours (a barrel, a chest): placed like geo(), colours kept. */
  keep(g: THREE.BufferGeometry, x = 0, y = 0, z = 0, o: Xf = {}): this {
    const ng = g.index ? g.toNonIndexed() : g.clone();
    ng.deleteAttribute('uv');
    _o.position.set(x, y, z);
    _o.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    _o.scale.set(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1);
    _o.updateMatrix();
    this.m.multiplyMatrices(this.base, _o.matrix);
    ng.applyMatrix4(this.m);
    this.parts.push(ng);
    return this;
  }

  box(w: number, h: number, d: number, col: number, x = 0, y = 0, z = 0, o: Xf = {}): this {
    return this.geo(new THREE.BoxGeometry(w, h, d), col, x, y, z, o);
  }

  cyl(rt: number, rb: number, h: number, seg: number, col: number, x = 0, y = 0, z = 0, o: Xf = {}): this {
    return this.geo(new THREE.CylinderGeometry(rt, rb, h, seg), col, x, y, z, o);
  }

  cone(r: number, h: number, seg: number, col: number, x = 0, y = 0, z = 0, o: Xf = {}): this {
    return this.geo(new THREE.ConeGeometry(r, h, seg), col, x, y, z, o);
  }

  sph(r: number, col: number, x = 0, y = 0, z = 0, o: Xf = {}, ws = 10, hs = 8): this {
    return this.geo(new THREE.SphereGeometry(r, ws, hs), col, x, y, z, o);
  }

  dome(r: number, col: number, x = 0, y = 0, z = 0, o: Xf = {}, seg = 14): this {
    return this.geo(new THREE.SphereGeometry(r, seg, 8, 0, Math.PI * 2, 0, Math.PI / 2), col, x, y, z, o);
  }

  tor(r: number, t: number, col: number, x = 0, y = 0, z = 0, o: Xf = {}, seg = 16): this {
    return this.geo(new THREE.TorusGeometry(r, t, 6, seg), col, x, y, z, o);
  }

  oct(r: number, col: number, x = 0, y = 0, z = 0, o: Xf = {}): this {
    return this.geo(new THREE.OctahedronGeometry(r, 0), col, x, y, z, o);
  }

  prism(w: number, h: number, d: number, col: number, x = 0, y = 0, z = 0, o: Xf = {}): this {
    return this.geo(prismGeo(w, h, d), col, x, y, z, o);
  }

  mesh(mat: THREE.Material, cast = true, receive = true): THREE.Mesh | null {
    if (!this.parts.length) return null;
    const g = mergeGeometries(this.parts, false);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    return mesh;
  }

  dispose(): void {
    for (const p of this.parts) p.dispose();
    this.parts = [];
  }
}

export function solidMat(flat = true, rough = 0.86): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: 0.04, flatShading: flat });
}

/** small deterministic generator so every island rebuilds identically */
export function rng(seed: number): () => number {
  let s = Math.floor(seed) % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}
