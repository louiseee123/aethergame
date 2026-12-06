import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VILLAGE_FISHING as F } from '../../data/worldLayout';

interface WindmillEnv {
  group: THREE.Group;
  h(x: number, z: number): number;
  collide(x0: number, x1: number, z0: number, z1: number, top: number, sight: boolean): void;
  animate(fn: (dt: number) => void): void;
  /** Injectable for tests. The browser otherwise loads the bundled, CC0 KayKit glTF. */
  load?: () => Promise<THREE.Group>;
}

function disposeModel(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse(obj => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    for (const mat of Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []) {
      materials.add(mat);
      const map = (mat as THREE.MeshStandardMaterial).map;
      if (map) textures.add(map);
    }
  });
  geometries.forEach(g => g.dispose());
  materials.forEach(m => m.dispose());
  textures.forEach(t => t.dispose());
}

/** A complete KayKit mill with its own animated sail; a simple fallback remains if the asset cannot load. */
export function buildVillageWindmill(env: WindmillEnv): THREE.Group {
  const x = F.windmillX, z = F.windmillZ, y = env.h(x, z);
  const root = new THREE.Group();
  root.name = 'village-windmill'; root.position.set(x, y, z); root.rotation.y = Math.PI;
  env.group.add(root);
  // The rectangular bounds enclose the 6x KayKit base; the rotor turns well above head height.
  env.collide(x - 3.42, x + 3.42, z - 2.5, z + 2.5, y + 5, true);

  const fallback = new THREE.Group(); fallback.name = 'windmill-fallback'; root.add(fallback);
  const wood = new THREE.MeshStandardMaterial({ color: 0x69503e, roughness: .9 });
  const plaster = new THREE.MeshStandardMaterial({ color: 0xd5c6a6, roughness: .9 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x934a40, roughness: .9 });
  const add = (mesh: THREE.Mesh, x0: number, y0: number, z0: number): void => { mesh.position.set(x0, y0, z0); mesh.castShadow = true; mesh.receiveShadow = true; fallback.add(mesh); };
  add(new THREE.Mesh(new THREE.CylinderGeometry(2.3, 3, 4.2, 8), plaster), 0, 2.1, 0);
  add(new THREE.Mesh(new THREE.ConeGeometry(2.7, 1.6, 8), roof), 0, 5, 0);
  add(new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.1, .12), wood), 0, 1.05, 2.85);
  const fallbackSails = new THREE.Group(); fallbackSails.name = 'windmill-fallback-sails';
  fallbackSails.position.set(0, 5.7, 2.6); fallback.add(fallbackSails);
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group(); arm.rotation.z = i * Math.PI / 2;
    const sail = new THREE.Mesh(new THREE.BoxGeometry(.6, 2.9, .14), wood);
    sail.position.y = 1.55; arm.add(sail); fallbackSails.add(arm);
  }
  let rotor: THREE.Object3D = fallbackSails;
  env.animate(dt => { rotor.rotation.z += dt * .28; });

  const load = env.load ?? (typeof window !== 'undefined' && typeof window.fetch === 'function'
    ? () => new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}assets/kaykit-windmill/windmill.gltf`).then(gltf => gltf.scene)
    : undefined);
  if (load) void load().then(model => {
    // A previous island may have been unloaded while the asset was in flight.
    if (!root.parent) { disposeModel(model); return; }
    const fan = model.getObjectByName('building_windmill_top_fan_red');
    if (!fan) { disposeModel(model); return; }
    model.name = 'kaykit-windmill-model'; model.scale.setScalar(6);
    model.traverse(obj => { const mesh = obj as THREE.Mesh; if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = true; } });
    root.add(model); rotor = fan;
    fallback.removeFromParent(); disposeModel(fallback);
    // WorldEnvironment disposes geometry/materials on rebuild; the imported map is owned by this instance too.
    root.userData.disposeWindmillTextures = () => {
      const textures = new Set<THREE.Texture>();
      model.traverse(obj => {
        const mesh = obj as THREE.Mesh;
        for (const material of Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []) {
          const map = (material as THREE.MeshStandardMaterial).map; if (map) textures.add(map);
        }
      });
      textures.forEach(t => t.dispose());
    };
  }).catch(err => { console.warn('Windmill asset could not be loaded; using fallback.', err); });
  return root;
}
