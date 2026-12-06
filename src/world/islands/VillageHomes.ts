import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Ctx, buildHouse } from './Architecture';
import { solidMat } from './Batch';
import type { Kit } from './kits';
import type { Role } from './Architecture';

type HomeKind = `home_${'A' | 'B'}_${'red' | 'green' | 'blue' | 'yellow'}` | `${'tavern' | 'blacksmith' | 'market'}_red`;
const cache = new Map<HomeKind, Promise<THREE.Group>>();
function loadHome(kind: HomeKind): Promise<THREE.Group> {
  let promise = cache.get(kind);
  if (!promise) {
    const url = kind.startsWith('home_') ? `${import.meta.env.BASE_URL}assets/polyfork-village/cottage-small.glb` : `${import.meta.env.BASE_URL}assets/kaykit-homes/building_${kind}.gltf`;
    promise = new GLTFLoader().loadAsync(url).then(g => g.scene);
    cache.set(kind, promise);
    promise.catch(() => { if (cache.get(kind) === promise) cache.delete(kind); });
  }
  return promise;
}
function disposeVisual(obj: THREE.Object3D): void {
  obj.traverse(node => {
    const mesh = node as THREE.Mesh;
    mesh.geometry?.dispose();
    if (Array.isArray(mesh.material)) mesh.material.forEach(m => m.dispose()); else mesh.material?.dispose();
  });
}
/** Imported houses retain the existing footprint, ground height and collision. */
export function buildVillageHome(group: THREE.Group, kit: Kit, x: number, y: number, z: number, face: number, w: number, d: number, h: number, seed: number,
  load: (kind: HomeKind) => Promise<THREE.Group> = loadHome): THREE.Group {
  const colors = ['red', 'green', 'blue', 'yellow'] as const;
  const kind: HomeKind = `home_${seed % 2 ? 'B' : 'A'}_${colors[Math.floor(seed / 2) % colors.length]}`;
  return buildImportedVillageBuilding(group, kit, x, y, z, face, w, d, h, seed, 'home', kind, load);
}

export function buildVillageService(group: THREE.Group, kit: Kit, x: number, y: number, z: number, face: number, w: number, d: number, h: number,
  seed: number, role: 'hall' | 'shop' | 'forge'): THREE.Group {
  const kind: HomeKind = role === 'hall' ? 'tavern_red' : role === 'shop' ? 'market_red' : 'blacksmith_red';
  return buildImportedVillageBuilding(group, kit, x, y, z, face, w, d, h, seed, role, kind, loadHome);
}
function buildImportedVillageBuilding(group: THREE.Group, kit: Kit, x: number, y: number, z: number, face: number, w: number, d: number, h: number,
  seed: number, role: Role, kind: HomeKind, load: (kind: HomeKind) => Promise<THREE.Group>): THREE.Group {
  const root = new THREE.Group(); root.name = 'village-home'; root.position.set(x, y, z); root.rotation.y = face; group.add(root);
  // Keep the old building as a complete fallback, independently removable on success.
  const ctx = new Ctx(kit, { smoke: () => {}, light: () => {} });
  ctx.at(); buildHouse(ctx, { w, d, h, role, seed });
  const fallback = new THREE.Group(); fallback.name = 'village-home-fallback';
  const solid = ctx.b.mesh(solidMat(true)); if (solid) fallback.add(solid);
  const windows = ctx.win.mesh(new THREE.MeshBasicMaterial({vertexColors: true}), false, false); if (windows) fallback.add(windows);
  const fire = ctx.fire.mesh(new THREE.MeshBasicMaterial({vertexColors: true}), false, false); if (fire) fallback.add(fire);
  ctx.b.dispose(); ctx.win.dispose(); ctx.fire.dispose(); root.add(fallback);
  // Node/test environments retain the fallback without attempting a browser fetch.
  if (load === loadHome && (typeof window === 'undefined' || typeof window.fetch !== 'function')) return root;
  void load(kind).then(template => {
    // World rebuilds detach the containing group before the load resolves.
    if (!root.parent || !group.parent) return;
    const model = template.clone(true); model.name = role === 'home' ? 'polyfork-village-home' : 'kaykit-village-service';
    model.traverse(node => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry = mesh.geometry.clone();
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(m => m.clone()) : mesh.material.clone();
      mesh.castShadow = true; mesh.receiveShadow = true;
    });
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3());
    if (box.isEmpty() || Math.min(size.x, size.y, size.z) <= 0) { disposeVisual(model); return; }
    const scale = Math.min(w * .94 / size.x, d * .94 / size.z, (h + 2) / size.y);
    model.scale.setScalar(scale);
    model.position.set(-(box.min.x + box.max.x) * .5 * scale, -box.min.y * scale, -(box.min.z + box.max.z) * .5 * scale);
    root.add(model); fallback.removeFromParent(); disposeVisual(fallback);
  }).catch(error => console.warn('Could not load village home; keeping fallback.', error));
  return root;
}
