import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type * as THREE from 'three';

export interface ImportedHeroAsset { scene: THREE.Group; animations: THREE.AnimationClip[] }
import type { HeroClassId } from '../../core/types';

/** The CC0 pack has six bodies; Samurai and Cavalier adapt the same warrior differently. */
export const HERO_ASSET: Record<HeroClassId, string> = {
  samurai: 'Warrior', marksman: 'Ranger', cavalier: 'Warrior', mage: 'Wizard',
  assassin: 'Rogue', celestial: 'Cleric', boxer: 'Monk',
};
const cache = new Map<string, Promise<ImportedHeroAsset>>();

export function loadImportedHero(cls: HeroClassId): Promise<ImportedHeroAsset> {
  const name = HERO_ASSET[cls];
  let result = cache.get(name);
  if (!result) {
    result = new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}assets/quaternius-rpg/${name}.gltf`).then(gltf => ({scene:gltf.scene, animations:gltf.animations}));
    cache.set(name, result);
    result.catch(() => { if (cache.get(name) === result) cache.delete(name); });
  }
  return result;
}
