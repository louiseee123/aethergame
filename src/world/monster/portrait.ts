// A head-and-shoulders photo of an island monster for the challenge splash (cached per monster).
import * as THREE from 'three';
import { bustPhoto } from '../../ui/icons/ItemIcons';
import { createMonster } from './index';

/** how much of the monster the portrait frames, as a fraction of its height, and the camera yaw */
const FRAME: Record<string, { size: number; yaw?: number; lift?: number }> = {
  gearbark: { size: 0.34 },
  scorpion: { size: 0.5, yaw: 0.5, lift: 0.04 },
  wyrm: { size: 0.36 },
  drake: { size: 0.36 },
  hydra: { size: 0.4, yaw: 0.35 },
  wyvern: { size: 0.36 },
  oni: { size: 0.3 },
  kraken: { size: 0.42 },
  griffin: { size: 0.34 },
  voidmaw: { size: 0.5, yaw: 0.2 },
};

export function monsterPortrait(id: string): string {
  if (['thornking', 'sporecrown', 'starwyrm'].includes(id)) return `${import.meta.env.BASE_URL}assets/ultimate-monsters/icons/${id}.png`;
  if (id === 'tyrant' || id === 'spider_queen') return `${import.meta.env.BASE_URL}assets/frontier-creatures/icons/${id}.png`;
  // The two imported bosses have matching pre-rendered busts; the photo booth is synchronous.
  if (id === 'gearbark' || id === 'oni' || id === 'cyclops' || id === 'yeti') return `${import.meta.env.BASE_URL}assets/fantasy-creatures/icons/${id}.png`;
  return bustPhoto(`monster:${id}`, () => {
    const m = createMonster(id);
    // Portraits are synchronous and use the procedural bust; do not attach a late async model.
    m.disposeImported();
    for (let i = 0; i < 3; i++) m.updateAnimation(0.05, 0, false);
    m.root.updateMatrixWorld(true);
    const head = new THREE.Vector3();
    m.headGroup.getWorldPosition(head);
    const f = FRAME[id] ?? { size: 0.36 };
    return { obj: m.root, focus: m.headGroup, opts: { center: head, size: m.height * f.size, dist: 1.0, yaw: f.yaw ?? 0.32, lift: f.lift ?? 0.02, fov: 30, aim: 0 } };
  });
}
