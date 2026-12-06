import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { WeaponDefinition } from '../../core/types';

export type Asset = 'sword_1handed' | 'sword_2handed' | 'dagger' | 'staff' | 'crossbow_1handed';
// Explicit IDs keep the pre-existing silhouettes and save data unchanged.
export const KAYKIT_WEAPON_ASSETS: Record<string, Asset> = {
  kaykit_watch_sword: 'sword_1handed', kaykit_war_greatsword: 'sword_2handed',
  kaykit_twin_daggers: 'dagger', kaykit_adept_staff: 'staff', kaykit_hand_crossbow: 'crossbow_1handed',
};
const cache = new Map<Asset, Promise<THREE.Group>>();
function load(name: Asset): Promise<THREE.Group> {
  let result = cache.get(name);
  if (!result) {
    result = new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}assets/kaykit-weapons/${name}.gltf`).then(g => g.scene);
    cache.set(name, result); result.catch(() => { if (cache.get(name) === result) cache.delete(name); });
  }
  return result;
}
export function disposeImportedWeapon(root: THREE.Object3D): void {
  root.traverse(node => {
    if (!node.userData.ownedImportedWeapon) return;
    const mesh = node as THREE.Mesh; mesh.geometry.dispose();
    if (Array.isArray(mesh.material)) mesh.material.forEach(m => m.dispose()); else mesh.material.dispose();
  });
}
/** Swap only the weapon surface. All gameplay sockets, trails and enchantments remain on the original rig. */
export function attachImportedWeapon(weapon: WeaponDefinition, group: THREE.Group, fallback: THREE.Object3D[], current: () => boolean, ready?: () => void, loader: (asset: Asset) => Promise<THREE.Group> = load): void {
  const name = KAYKIT_WEAPON_ASSETS[weapon.id];
  if (!name || (loader === load && (typeof window === 'undefined' || typeof window.fetch !== 'function'))) return;
  void loader(name).then(template => {
    if (!current()) return;
    const model = template.clone(true); model.name = 'kaykit-weapon-model';
    model.traverse(obj => {
      const mesh = obj as THREE.Mesh; if (!mesh.isMesh) return;
      mesh.geometry = mesh.geometry.clone(); mesh.material = Array.isArray(mesh.material) ? mesh.material.map(m => m.clone()) : mesh.material.clone();
      mesh.userData.ownedImportedWeapon = true; mesh.castShadow = true;
    });
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const tip = name === 'crossbow_1handed' ? box.max.z : box.max.y;
    if (!Number.isFinite(tip) || tip <= 0) { disposeImportedWeapon(model); return; }
    // Models are authored with the hand at the origin. Most point +Y; crossbow points +Z.
    const target = name === 'dagger' ? .52 : name === 'crossbow_1handed' ? .85 : weapon.visualStyle.barrelOrBladeLength;
    model.scale.setScalar(target / tip);
    if (name === 'staff') { model.scale.x *= .65; model.scale.z *= .65; }
    if (name !== 'crossbow_1handed') model.rotation.x = Math.PI / 2;
    group.add(model);
    for (const root of fallback) root.traverse(node => { if ((node as THREE.Mesh).isMesh || (node as THREE.Sprite).isSprite) node.visible = false; });
    ready?.();
  }).catch(error => console.warn(`Could not load weapon ${name}; keeping its existing model.`, error));
}
