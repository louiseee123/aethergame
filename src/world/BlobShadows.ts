// Soft contact shadows: a small, feathered pool of shade on the ground under every character.
//
// The sun's shadow map gives the long, directional shadows. This adds what a shadow map at this resolution cannot:
// the dark patch right under the feet that tells the player where a body is - most of all in mid-jump or mid-dash,
// and inside the shadow of a house, where a cast shadow has nothing left to darken.
import * as THREE from 'three';
import type { WorldEnvironment } from './WorldEnvironment';

const Z_AXIS = new THREE.Vector3(0, 0, 1);
/** above the terrain by this much: the paving and road slabs are up to ~0.12 m thick and must not hide the shade */
const LIFT = 0.13;

function shadeTexture(): THREE.CanvasTexture {
  const size = 64;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d')!;
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.42, 'rgba(255,255,255,0.66)');
  grd.addColorStop(0.78, 'rgba(255,255,255,0.18)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

export class BlobShadows {
  private readonly mesh: THREE.InstancedMesh;
  private readonly o = new THREE.Object3D();
  private readonly n = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly xs: number[] = [];
  private readonly ys: number[] = [];
  private readonly zs: number[] = [];
  private readonly rs: number[] = [];
  private readonly cap: number;

  constructor(scene: THREE.Scene, private readonly world: WorldEnvironment, cap = 72) {
    this.cap = cap;
    const mat = new THREE.MeshBasicMaterial({
      map: shadeTexture(),
      color: 0x0b1020,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.mesh = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 20), mat, cap);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
  }

  /** start a frame: forget the previous frame's bodies */
  public begin(): void {
    this.xs.length = 0;
    this.ys.length = 0;
    this.zs.length = 0;
    this.rs.length = 0;
  }

  /** one body this frame: where it is and how wide its feet are (metres) */
  public add(pos: THREE.Vector3, r: number): void {
    if (this.xs.length >= this.cap) return;
    this.xs.push(pos.x);
    this.ys.push(pos.y);
    this.zs.push(pos.z);
    this.rs.push(r);
  }

  /** lay the discs on the ground (tilted with the slope, shrinking as a body rises above it) */
  public end(): void {
    const h = (x: number, z: number): number => this.world.getTerrainHeight(x, z);
    let n = 0;
    for (let i = 0; i < this.xs.length; i++) {
      const x = this.xs[i];
      const z = this.zs[i];
      const gy = h(x, z);
      const air = Math.max(0, this.ys[i] - gy);
      const s = this.rs[i] * (1 + air * 0.08) * Math.max(0, 1 - air / 7);
      if (s < 0.02) continue;
      const e = 0.35;
      const dx = (h(x + e, z) - h(x - e, z)) / (2 * e);
      const dz = (h(x, z + e) - h(x, z - e)) / (2 * e);
      this.n.set(-dx, 1, -dz).normalize();
      this.q.setFromUnitVectors(Z_AXIS, this.n);
      this.o.position.set(x, gy + LIFT, z);
      this.o.quaternion.copy(this.q);
      this.o.scale.setScalar(s);
      this.o.updateMatrix();
      this.mesh.setMatrixAt(n++, this.o.matrix);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
