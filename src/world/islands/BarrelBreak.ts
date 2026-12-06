import * as THREE from 'three';
import { rng } from './Batch';

interface Fragment {
  mesh: THREE.Mesh;
  origin: THREE.Vector3;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  rotation: THREE.Euler;
}

/** One-shot debris lives beside, not inside, the consumed barrel so hiding the original is safe. */
export class BarrelBreak {
  public readonly group = new THREE.Group();
  private readonly pieces: Fragment[] = [];
  private readonly materials: THREE.MeshStandardMaterial[];
  private readonly geometries: THREE.BufferGeometry[];
  private elapsed = 0;
  public readonly duration = 1.45;

  constructor(position: THREE.Vector3, yaw: number, seed: number) {
    this.group.name = 'barrel-break-debris'; this.group.position.copy(position); this.group.rotation.y = yaw;
    const rnd = rng(seed);
    this.materials = [0x79502f, 0x96633b, 0x4a4e50].map((color) => new THREE.MeshStandardMaterial({ color, roughness: .8, transparent: true }));
    this.geometries = [new THREE.BoxGeometry(.16, .8, .065), new THREE.TorusGeometry(.4, .025, 5, 8, Math.PI * .46), new THREE.BoxGeometry(.24, .06, .32)];
    const add = (geo: number, mat: number, a: number, radius: number, y: number, v: number): void => {
      const mesh = new THREE.Mesh(this.geometries[geo], this.materials[mat]);
      mesh.position.set(Math.cos(a) * radius, y, Math.sin(a) * radius);
      mesh.rotation.set(geo === 1 ? Math.PI / 2 : 0, -a, geo === 0 ? (rnd() - .5) * .2 : 0);
      mesh.castShadow = true; mesh.receiveShadow = true; this.group.add(mesh);
      this.pieces.push({ mesh, origin: mesh.position.clone(), velocity: new THREE.Vector3(Math.cos(a) * v, 1.25 + rnd() * 1.6, Math.sin(a) * v),
        spin: new THREE.Vector3((rnd() - .5) * 9, (rnd() - .5) * 9, (rnd() - .5) * 9), rotation: mesh.rotation.clone() });
    };
    // The staves start on the original barrel's circumference, then burst apart.
    for (let i = 0; i < 14; i++) add(0, i % 2, i * Math.PI * 2 / 14, .4, .48, 1.1 + rnd() * 1.2);
    for (let i = 0; i < 5; i++) add(1, 2, i * Math.PI * 2 / 5, .25, .32 + (i % 2) * .35, .8 + rnd());
    for (let i = 0; i < 3; i++) add(2, i % 2, i * Math.PI * 2 / 3, .1, .9, .65 + rnd());
  }

  /** Ballistic motion is derived from elapsed simulation time, so pause and large frames are safe. */
  public update(dt: number): boolean {
    this.elapsed = Math.min(this.duration, this.elapsed + Math.max(0, dt));
    const t = this.elapsed;
    const opacity = 1 - THREE.MathUtils.smoothstep(t, .9, this.duration);
    for (const mat of this.materials) mat.opacity = opacity;
    for (const p of this.pieces) {
      p.mesh.position.set(p.origin.x + p.velocity.x * t, Math.max(.06, p.origin.y + p.velocity.y * t - 3.8 * t * t), p.origin.z + p.velocity.z * t);
      p.mesh.rotation.set(p.rotation.x + p.spin.x * t, p.rotation.y + p.spin.y * t, p.rotation.z + p.spin.z * t);
    }
    return t >= this.duration;
  }

  public dispose(): void {
    this.group.removeFromParent();
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
  }
}
