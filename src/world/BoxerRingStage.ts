import * as THREE from 'three';

// A private render layer isolates the film from the live world without changing its visibility,
// lights, weather, or background. The world continues updating normally behind the curtain.
const RING_LAYER = 29;
const smooth = (x: number): number => { x = THREE.MathUtils.clamp(x, 0, 1); return x * x * (3 - 2 * x); };

/** A disposable boxing arena used only by the Boxer's solo ultimate. */
export class BoxerRingStage {
  readonly root = new THREE.Group();
  private readonly ring = new THREE.Group();
  private readonly savedMasks = new Map<THREE.Object3D, number>();
  private readonly oldCameraMask: number;
  private readonly spotTargets: THREE.Object3D[] = [];
  private readonly spots: THREE.SpotLight[] = [];
  private readonly cones: THREE.Mesh[] = [];
  private disposed = false;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
    private readonly hero: THREE.Object3D,
    private readonly foe: THREE.Object3D,
    private readonly vfx: THREE.Object3D | null,
    H: THREE.Vector3, E: THREE.Vector3, forward: THREE.Vector3, foeRadius: number, private readonly foeTop: number,
  ) {
    this.oldCameraMask = camera.layers.mask;
    this.root.name = 'boxer-ring-stage';
    this.root.position.copy(H).add(E).multiplyScalar(.5);
    this.root.position.y = Math.min(H.y, E.y) - .08;
    this.root.rotation.y = Math.atan2(forward.x, forward.z);
    const margin = Math.max(2.7, foeRadius + 2.4);
    const halfWidth = Math.max(4.1, foeRadius + 3.1);
    const halfLength = H.distanceTo(E) * .5 + margin;
    const scale = Math.max(1, Math.min(foeTop / 1.85, 6));
    const ropeTop = Math.max(1.65, Math.min(3.2, scale * 1.35));

    const material = (color: number, metalness = 0): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness: .72, metalness });
    const canvas = material(0x202b48), trim = material(0xd6b664, .25), red = material(0xae2b3c), blue = material(0x345e9f), white = material(0xdce0e0), dark = material(0x161d30, .2);
    const box = (name: string, w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.name = name; mesh.position.set(x, y, z); this.ring.add(mesh); return mesh;
    };
    // A shallow canvas mat, gold apron, centre circle and four padded corner posts.
    box('ring-mat', halfWidth * 2 + .5, .12, halfLength * 2 + .5, 0, -.06, 0, canvas);
    for (const x of [-halfWidth, halfWidth]) box('ring-apron', .08, .16, halfLength * 2, x, -.03, 0, trim);
    for (const z of [-halfLength, halfLength]) box('ring-apron', halfWidth * 2, .16, .08, 0, -.03, z, trim);
    const marking = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.12, 64), new THREE.MeshBasicMaterial({ color: 0xc9a655, side: THREE.DoubleSide }));
    marking.name = 'ring-centre-mark'; marking.rotation.x = -Math.PI / 2; marking.position.y = .008; this.ring.add(marking);
    for (const x of [-halfWidth, halfWidth]) for (const z of [-halfLength, halfLength]) {
      box('ring-post', .23, ropeTop + .4, .23, x, (ropeTop + .4) / 2, z, dark);
      box('ring-corner-pad', .38, ropeTop * .75, .38, x, ropeTop * .58, z, z < 0 ? red : blue);
      box('ring-post-cap', .32, .1, .32, x, ropeTop + .4, z, trim);
    }
    // Three contrasting ropes on every side, just outside both fighters' and camera's marks.
    for (let i = 0; i < 3; i++) {
      const y = ropeTop * (.38 + .29 * i), rope = [red, white, blue][i];
      for (const x of [-halfWidth, halfWidth]) box('ring-rope', .055, .055, halfLength * 2, x, y, 0, rope);
      for (const z of [-halfLength, halfLength]) box('ring-rope', halfWidth * 2, .055, .055, 0, y, z, rope);
    }
    this.ring.name = 'boxing-ring';
    this.root.add(this.ring);

    // A black cyclorama gives a theatrical void without mutating the day/night sky or fog.
    const backdrop = new THREE.Mesh(new THREE.SphereGeometry(140, 24, 12), new THREE.MeshBasicMaterial({ color: 0x03040a, side: THREE.BackSide, fog: false }));
    backdrop.name = 'ring-blackout'; this.root.add(backdrop);
    const ambient = new THREE.HemisphereLight(0xcbdcff, 0x20202d, .5); ambient.name = 'ring-fill'; this.root.add(ambient);
    for (let i = 0; i < 2; i++) {
      const spot = new THREE.SpotLight(i === 0 ? 0xffe5b3 : 0xd6e6ff, 180, 0, Math.PI / 5, .65, 2);
      spot.name = i === 0 ? 'ring-hero-spotlight' : 'ring-foe-spotlight';
      const target = new THREE.Object3D(); spot.target = target; this.root.add(spot, target);
      this.spots.push(spot); this.spotTargets.push(target);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(2.5, 8, 32, 1, true), new THREE.MeshBasicMaterial({ color: i === 0 ? 0xffda8c : 0xbcd8ff, transparent: true, opacity: .035, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
      cone.name = 'ring-light-beam'; this.root.add(cone); this.cones.push(cone);
    }
    this.root.traverse(o => o.layers.set(RING_LAYER));
    scene.add(this.root);
    this.sync(0);
  }

  /** Keep newly attached weapon meshes and transient VFX in the film's layer too. */
  sync(u: number): void {
    if (this.disposed) return;
    const include = (root: THREE.Object3D): void => root.traverse(o => {
      if (!this.savedMasks.has(o)) this.savedMasks.set(o, o.layers.mask);
      o.layers.enable(RING_LAYER);
    });
    include(this.hero); include(this.foe); if (this.vfx) include(this.vfx);
    this.camera.layers.set(RING_LAYER);
    const appear = smooth(u / .12), vanish = 1 - smooth((u - .95) / .05);
    this.ring.scale.y = Math.max(.001, appear * vanish);
    const points = [this.hero, this.foe];
    for (let i = 0; i < 2; i++) {
      // Lights follow the actual actors while the ring stays fixed around their original marks.
      const local = this.root.worldToLocal(points[i].getWorldPosition(new THREE.Vector3()));
      const height = i === 0 ? 7 : Math.max(7, Math.min(15, this.foeTop + 5));
      this.spotTargets[i].position.copy(local).add(new THREE.Vector3(0, 1, 0));
      this.spots[i].position.copy(local).add(new THREE.Vector3(0, height, 0));
      this.cones[i].position.copy(local).add(new THREE.Vector3(0, height * .5, 0));
      this.cones[i].scale.set(1, height / 8, 1);
    }
  }


  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.camera.layers.mask = this.oldCameraMask;
    for (const [object, mask] of this.savedMasks) object.layers.mask = mask;
    this.savedMasks.clear();
    this.root.removeFromParent();
    const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>();
    this.root.traverse(o => {
      if (o instanceof THREE.Mesh) {
        geometries.add(o.geometry);
        for (const mat of Array.isArray(o.material) ? o.material : [o.material]) materials.add(mat);
      }
    });
    for (const geometry of geometries) geometry.dispose();
    for (const mat of materials) mat.dispose();
  }
}
