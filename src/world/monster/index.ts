// The ten island monsters: one big non-humanoid threat per island (the armoured Sovereigns remain the final bosses).
import type { MonsterBase } from './MonsterBase';
import { GearbarkColossus } from './Gearbark';
import { DuneScorpion } from './Scorpion';
import { FrostWyrm } from './FrostWyrm';
import { LavaDrake } from './LavaDrake';
import { FungalHydra } from './FungalHydra';
import { CrystalWyvern } from './CrystalWyvern';
import { Oni } from './Oni';
import { Kraken } from './Kraken';
import { Griffin } from './Griffin';
import { VoidDevourer } from './VoidDevourer';

export type { BeastLike } from './MonsterBase';
export { MonsterBase } from './MonsterBase';

export interface MonsterSpec {
  id: string;
  /** island index it lairs on */
  island: number;
  make: (scale: number) => MonsterBase;
  /** default world scale (natural sizes are 4.7 - 7.6 m tall) */
  scale: number;
  /** colour of its aura / UI accents */
  color: number;
}

export const MONSTERS: MonsterSpec[] = [
  { id: 'gearbark', island: 0, make: (s) => new GearbarkColossus(s), scale: 0.85, color: 0xffa22a },
  { id: 'scorpion', island: 1, make: (s) => new DuneScorpion(s), scale: 0.95, color: 0x9dff4a },
  { id: 'wyrm', island: 2, make: (s) => new FrostWyrm(s), scale: 0.85, color: 0x7affff },
  { id: 'drake', island: 3, make: (s) => new LavaDrake(s), scale: 0.85, color: 0xff7a1c },
  { id: 'hydra', island: 4, make: (s) => new FungalHydra(s), scale: 0.8, color: 0x40ffd0 },
  { id: 'wyvern', island: 5, make: (s) => new CrystalWyvern(s), scale: 0.85, color: 0xb26cff },
  { id: 'oni', island: 6, make: (s) => new Oni(s), scale: 0.78, color: 0xffd23a },
  { id: 'kraken', island: 7, make: (s) => new Kraken(s), scale: 0.82, color: 0x40e8ff },
  { id: 'griffin', island: 8, make: (s) => new Griffin(s), scale: 0.85, color: 0xffd24a },
  { id: 'voidmaw', island: 9, make: (s) => new VoidDevourer(s), scale: 0.8, color: 0xe879f9 },
];

export const MONSTER_BY_ID: Record<string, MonsterSpec> = Object.fromEntries(MONSTERS.map((m) => [m.id, m]));

export function createMonster(id: string, scale?: number): MonsterBase {
  const spec = MONSTER_BY_ID[id];
  if (!spec) throw new Error(`unknown monster ${id}`);
  return spec.make(scale ?? spec.scale);
}
