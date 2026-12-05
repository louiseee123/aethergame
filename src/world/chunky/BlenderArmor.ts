import * as THREE from 'three';
import type { HeroClassId } from '../../core/types';
import samurai from '../../assets/models/samurai-armor.json?raw';
import marksman from '../../assets/models/marksman-armor.json?raw';
import cavalier from '../../assets/models/cavalier-armor.json?raw';
import mage from '../../assets/models/mage-armor.json?raw';
import assassin from '../../assets/models/assassin-armor.json?raw';
import celestial from '../../assets/models/celestial-armor.json?raw';

type Part = { positions: number[]; indices: number[] };
const source: Record<Exclude<HeroClassId, 'boxer'>, string> = { samurai, marksman, cavalier, mage, assassin, celestial };
const cache = new Map<Exclude<HeroClassId, 'boxer'>, Map<string, THREE.BufferGeometry>>();

/** Blender-authored joint-local armor, merged by part and material to limit draw calls. */
export function blenderArmor(kind: Exclude<HeroClassId, 'boxer'>): ReadonlyMap<string, THREE.BufferGeometry> {
  let geometry = cache.get(kind);
  if (geometry) return geometry;
  geometry = new Map();
  const parts = JSON.parse(source[kind]) as Record<string, Part>;
  for (const [name, part] of Object.entries(parts)) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(part.positions, 3));
    g.setIndex(part.indices);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    geometry.set(name, g);
  }
  cache.set(kind, geometry);
  return geometry;
}
