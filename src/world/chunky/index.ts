// The creature bodies of the Sovereigns (and the shark-man hero): chunky low-poly skins on the shared skeleton.
import type { CharacterRig } from '../CharacterRig';
import type { Persona } from '../ronin/Humanoid';
import type { ChunkySkin } from './ChunkySkin';
import { FrogBoss } from './FrogBoss';
import { GolemBoss } from './GolemBoss';
import { SharkBoss } from './SharkBoss';
import { SkeletonBoss } from './SkeletonBoss';

export type CreatureKind = 'skeleton' | 'golem' | 'frog' | 'shark';

export function createCreatureSkin(kind: CreatureKind, rig: CharacterRig, pal?: string): ChunkySkin & { persona: Persona } {
  switch (kind) {
    case 'skeleton':
      return new SkeletonBoss(rig, pal);
    case 'golem':
      return new GolemBoss(rig, pal);
    case 'shark':
      return new SharkBoss(rig, pal);
    default:
      return new FrogBoss(rig, pal);
  }
}
