import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as THREE from 'three';

export interface ImportedHeroAsset { scene: THREE.Group; animations: THREE.AnimationClip[] }
import type { HeroClassId } from '../../core/types';

/** Each class uses its own CC0 character; Cavalier uses the separate animated knight. */
export const HERO_ASSET: Record<HeroClassId, string> = {
  samurai: 'Warrior', marksman: 'Ranger', cavalier: 'Knight', mage: 'Wizard',
  assassin: 'Rogue', celestial: 'Cleric', boxer: 'Monk',
};
// Keep the legacy class id and mapping for old saves and fallback tests; the
// display name is Berserker and the new artwork lives in GameAssets.
export const GAME_HERO_ASSET: Partial<Record<HeroClassId, string>> = {
  samurai:'berserker', marksman:'marksman', cavalier:'calvary', mage:'mage',
  assassin:'human-assassin-base', celestial:'celestial',
};
const cache = new Map<string, Promise<ImportedHeroAsset>>();

export function loadImportedHero(cls: HeroClassId): Promise<ImportedHeroAsset> {
  const name = GAME_HERO_ASSET[cls] ?? HERO_ASSET[cls];
  let result = cache.get(name);
  if (!result) {
    const loader = new GLTFLoader();
    result = GAME_HERO_ASSET[cls] ? loader.loadAsync(`${import.meta.env.BASE_URL}assets/gameassets/${name}.glb`).then(gltf => ({scene:gltf.scene,animations:gltf.animations}))
      : name === 'Knight' ? Promise.all(['Knight','Helmet','Sword'].map(part => loader.loadAsync(`${import.meta.env.BASE_URL}assets/knight/${part}.glb`))).then(([gltf, helmet, sword]) => assembleKnight(gltf, helmet, sword))
      : loader.loadAsync(`${import.meta.env.BASE_URL}assets/quaternius-rpg/${name}.gltf`).then(gltf => ({scene:gltf.scene, animations:gltf.animations}));
    cache.set(name, result);
    result.catch(() => { if (cache.get(name) === result) cache.delete(name); });
  }
  return result;
}

/** Attach the pack's loose equipment in its original rest pose before cloning the skeleton. */
export function assembleKnight(gltf: ImportedHeroAsset, helmet: ImportedHeroAsset, sword: ImportedHeroAsset): ImportedHeroAsset {
  const head=gltf.scene.getObjectByName('Head'), hand=gltf.scene.getObjectByName('PalmR');
  if (!head || !hand) throw new Error('Knight is missing its head or palm');
  gltf.scene.updateMatrixWorld(true);
  const place = (item: THREE.Group, bone: THREE.Object3D, y: number) => {
    gltf.scene.add(item); item.position.copy(bone.getWorldPosition(new THREE.Vector3())); item.position.y += y;
    item.updateMatrixWorld(true); bone.attach(item);
  };
  place(helmet.scene,head,.63); helmet.scene.name='cavalier-helmet';
  place(sword.scene,hand,0); sword.scene.name='cavalier-sword';
  return {scene:gltf.scene,animations:gltf.animations};
}
