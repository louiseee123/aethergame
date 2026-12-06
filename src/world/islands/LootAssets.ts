import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

type Kind = 'barrel_large.gltf.glb' | 'chest.glb';
const cache = new Map<Kind, Promise<THREE.Group>>();
function load(kind: Kind): Promise<THREE.Group> {
  let p = cache.get(kind);
  if (!p) {
    p = new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}assets/kaykit-dungeon/${kind}`).then(g => g.scene);
    cache.set(kind, p); p.catch(() => { if (cache.get(kind) === p) cache.delete(kind); });
  }
  return p;
}
function owned(template: THREE.Group): THREE.Group {
  const model = template.clone(true);
  model.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return;
    m.geometry = m.geometry.clone(); m.material = Array.isArray(m.material) ? m.material.map(v => v.clone()) : m.material.clone();
    m.castShadow = true; m.receiveShadow = true;
  });
  return model;
}
function normalize(model: THREE.Group, width: number): boolean {
  model.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(model), size = b.getSize(new THREE.Vector3());
  if (b.isEmpty() || size.x < .001) return false;
  const scale = width / size.x; model.scale.setScalar(scale);
  model.position.set(-(b.min.x + b.max.x) * .5 * scale, -b.min.y * scale, -(b.min.z + b.max.z) * .5 * scale);
  return true;
}
function browser(): boolean { return typeof window !== 'undefined' && typeof window.fetch === 'function'; }
export function replaceBarrel(root: THREE.Group, fallback: THREE.Object3D[]): void {
  if (!browser()) return;
  void load('barrel_large.gltf.glb').then(template => {
    if (!root.parent || !root.parent.parent) return;
    const model = owned(template); if (!normalize(model, .86)) return;
    model.name = 'kaykit-supply-barrel'; root.add(model); fallback.forEach(o => { o.visible = false; });
  }).catch(e => console.warn('Could not load supply barrel.', e));
}
export function replaceChest(root: THREE.Group, pivot: THREE.Group, fallback: THREE.Object3D[], interior: { velvet: THREE.Object3D; gold: THREE.Object3D }): void {
  if (!browser()) return;
  void load('chest.glb').then(template => {
    if (!root.parent || !root.parent.parent) return;
    const model = owned(template), lid = model.getObjectByName('chest_lid');
    if (!lid || !normalize(model, 1.3)) return;
    model.name = 'kaykit-loot-chest'; lid.name = 'kaykit-chest-lid'; root.add(model);
    // Preserve the existing public pivot and its state, including a saved open chest.
    const rotation = pivot.rotation.x; pivot.rotation.x = 0;
    root.updateWorldMatrix(true, true);
    const hinge = lid.getWorldPosition(new THREE.Vector3()); root.worldToLocal(hinge);
    pivot.position.copy(hinge); root.updateWorldMatrix(true, true);
    pivot.attach(lid); pivot.rotation.x = rotation;
    // The kit's box has a lower rim than the fallback coffer.
    interior.velvet.position.y = hinge.y + .015;
    interior.velvet.scale.x = .84;
    interior.gold.position.y = hinge.y + .025;
    interior.gold.scale.multiplyScalar(.82);
    fallback.forEach(o => { o.visible = false; });
  }).catch(e => console.warn('Could not load loot chest.', e));
}
