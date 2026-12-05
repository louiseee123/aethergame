import * as THREE from 'three';

/** A continuous, double-sided cloth surface pinned along the shoulder line.
 * Coordinates are chest-local (+Z is forward); the curved yoke hugs the back.
 * Vertices farther from the yoke lag and billow more than the pinned edge. */
export class FlowingCape {
  readonly mesh: THREE.Mesh;
  private readonly positions: THREE.BufferAttribute;
  private readonly columns = 18;
  private readonly rows = 24;
  private time = 0;
  private speed = 0;
  private turn = 0;
  private readonly width: number;
  private readonly length: number;
  private readonly split: number;

  constructor(material: THREE.Material, options: { width: number; length: number; split?: number }) {
    this.width = options.width;
    this.length = options.length;
    this.split = options.split ?? 0;
    const geometry = new THREE.BufferGeometry();
    this.positions = new THREE.BufferAttribute(new Float32Array((this.columns + 1) * (this.rows + 1) * 3), 3);
    this.positions.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', this.positions);
    const uv: number[] = [], indices: number[] = [];
    for (let row = 0; row <= this.rows; row++) for (let col = 0; col <= this.columns; col++) uv.push(col / this.columns, row / this.rows);
    for (let row = 0; row < this.rows; row++) for (let col = 0; col < this.columns; col++) {
      const a = row * (this.columns + 1) + col, b = a + this.columns + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
    geometry.setIndex(indices); geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'flowing-cape-surface';
    this.mesh.userData.rigOwnedGeometry = true;
    this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.update(0, 0);
  }

  /** Local point on the deformed cloth, also used to attach the emblem. */
  private point(u: number, v: number, out: THREE.Vector3): THREE.Vector3 {
    const edge = Math.abs(u);
    const flare = 1 + .22 * v + .06 * this.speed * v;
    const flutter = v * v;
    const wave = Math.sin(this.time * 2.5 - v * 7 + u * 3) * .022 + Math.sin(this.time * 3.8 - v * 11 - u * 5) * .012;
    const folds = Math.cos(u * Math.PI * 3.5 + v * .5) * .017 * (0.2 + v);
    // The root follows the curved shoulders, with enough clearance for the
    // cuirass and pelvis. Motion pulls the hem backwards, never through legs.
    const z = .065 * edge * edge * (1 - v) - .09 * Math.min(v / .12, 1) - .045 * Math.sin(v * Math.PI * .5)
      - .18 * this.speed * flutter + folds - wave * flutter;
    const hem = this.split * Math.max(0, 1 - edge * 3) * Math.pow(v, 8);
    const sway = this.turn * flutter + Math.sin(this.time * 1.45 - v * 2.8) * .035 * flutter + this.speed * .012 * Math.sin(this.time * 4 - v * 4) * flutter;
    return out.set(u * this.width * .5 * flare + sway, -v * this.length + hem + wave * .3 * flutter, z);
  }

  update(dt: number, speed: number, turn = 0): void {
    const step = Math.max(0, Math.min(.05, dt));
    this.time += step;
    this.speed += (THREE.MathUtils.clamp(speed, 0, 1) - this.speed) * (1 - Math.exp(-4 * step));
    this.turn += (THREE.MathUtils.clamp(turn, -.14, .14) - this.turn) * (1 - Math.exp(-5 * step));
    const p = new THREE.Vector3();
    for (let row = 0; row <= this.rows; row++) for (let col = 0; col <= this.columns; col++) {
      this.point(col / this.columns * 2 - 1, row / this.rows, p);
      this.positions.setXYZ(row * (this.columns + 1) + col, p.x, p.y, p.z);
    }
    this.positions.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }

  attachEmblem(emblem: THREE.Object3D): void {
    const p = this.point(0, .29, new THREE.Vector3());
    emblem.position.set(p.x, p.y, p.z - .035);
    const below = this.point(0, .30, new THREE.Vector3());
    emblem.rotation.x = Math.atan2(-(below.z - p.z), -(below.y - p.y));
  }
}
