// The linear storyline of each island: the Sovereign in the north bastion holds a Lair Key; the key opens the seal on the den of
// the island's colossal monster (south, behind the village); the monster guards a hoard of mythic gear. Every island has its own
// key (name, shape, colours) and its own seal (look, opening). Pure data: no imports of the other databases.
import type { EnchantmentId, ItemDefinition } from '../core/types';

export type GateKind = 'roots' | 'sand' | 'ice' | 'lava' | 'spore' | 'storm' | 'talisman' | 'tide' | 'light' | 'void';
export type KeyShape = 'cog' | 'ankh' | 'anchor' | 'forge' | 'spore' | 'feather' | 'blossom' | 'pearl' | 'wing' | 'rift';

export interface LairKeyDef {
  island: number;
  /** inventory item id */
  id: string;
  name: string;
  /** the key's body and the glow of its seal */
  color: number;
  glow: number;
  shape: KeyShape;
  gate: GateKind;
  /** name of the seal it opens */
  seal: string;
  desc: string;
}

export const LAIR_KEYS: LairKeyDef[] = [
  { island: 0, id: 'lair_key_0', name: 'Foundry Cog-Key', color: 0xd8a24a, glow: 0x8be35f, shape: 'cog', gate: 'roots', seal: 'Rootbound Cog-Lock', desc: 'Brass key of High Inquisitor Vane. Its teeth fit the cog-lock on the Gearbark den.' },
  { island: 1, id: 'lair_key_1', name: 'Sun-Ankh Key', color: 0xf2c14e, glow: 0xffd166, shape: 'ankh', gate: 'sand', seal: 'Sun-Disk Seal', desc: 'The Pharaoh\'s golden ankh. It wakes the sun-disk over the scorpion hive.' },
  { island: 2, id: 'lair_key_2', name: 'Frozen Anchor-Key', color: 0x9bdcf5, glow: 0x67e8f9, shape: 'anchor', gate: 'ice', seal: 'Rime Seal', desc: 'An admiral\'s anchor, frozen solid. It melts the rime on the wyrm\'s gate.' },
  { island: 3, id: 'lair_key_3', name: 'Forge-Brand Key', color: 0xff7a1a, glow: 0xff3d00, shape: 'forge', gate: 'lava', seal: 'Obsidian Forge-Seal', desc: 'Still glowing from the crucible. It breaks the obsidian seal over the drake\'s cavern.' },
  { island: 4, id: 'lair_key_4', name: 'Spore-Vial Key', color: 0x7ee081, glow: 0xc084fc, shape: 'spore', gate: 'spore', seal: 'Mycelium Pod-Lock', desc: 'A key with a living vial for a bow. The pod over the hydra\'s nest bursts for it.' },
  { island: 5, id: 'lair_key_5', name: 'Storm-Feather Key', color: 0xc4a3ff, glow: 0xa855f7, shape: 'feather', gate: 'storm', seal: 'Stormglass Lock', desc: 'A feather of captured lightning. It grounds the storm curtain on the wyvern\'s crag.' },
  { island: 6, id: 'lair_key_6', name: 'Blossom-Bone Key', color: 0xf9a8d4, glow: 0xff4d6d, shape: 'blossom', gate: 'talisman', seal: 'Ofuda Seal', desc: 'Carved from a saint\'s rib, in the shape of a petal. It burns the talismans on the oni\'s gate.' },
  { island: 7, id: 'lair_key_7', name: 'Pearl-Tide Key', color: 0xbff7ee, glow: 0x2dd4bf, shape: 'pearl', gate: 'tide', seal: 'Clamshell Lock', desc: 'A pearl in a shell of coral. The tide wall parts for it.' },
  { island: 8, id: 'lair_key_8', name: 'Seraph Sun-Key', color: 0xfff1a8, glow: 0xfbbf24, shape: 'wing', gate: 'light', seal: 'Halo Gate-Lock', desc: 'A winged key of solid dawnlight. It opens the halo gate of the golden griffin.' },
  { island: 9, id: 'lair_key_9', name: 'Null-Rift Key', color: 0x8b5cf6, glow: 0xe879f9, shape: 'rift', gate: 'void', seal: 'Singularity Lock', desc: 'A shard of the end of time. It stills the rift that holds the Voidmaw.' },
];

export const keyItemId = (island: number): string => `lair_key_${island}`;
export const LAIR_KEY_BY_ISLAND: Record<number, LairKeyDef> = Object.fromEntries(LAIR_KEYS.map((k) => [k.island, k]));
export const isLairKeyItem = (id: string): boolean => id.startsWith('lair_key_');
export const lairKeyOfItem = (id: string): LairKeyDef | undefined => LAIR_KEYS.find((k) => k.id === id);

/** the key as an inventory item (a quest item: it shows in the pack, no price) */
export function lairKeyItems(): Record<string, ItemDefinition> {
  const out: Record<string, ItemDefinition> = {};
  for (const k of LAIR_KEYS) {
    out[k.id] = { id: k.id, name: k.name, category: 'quest', rarity: 'Legendary', description: k.desc, usableInCombat: false, usableInWorld: false, value: 0 };
  }
  return out;
}

export interface LairHoard {
  /** name on the chest */
  name: string;
  weaponId: string;
  headId: string;
  bodyId: string;
  /** the rune unlocked for the Runes tab (weapon rune, mythic) */
  runeId: EnchantmentId;
  shards: number;
  gold: number;
}

/** what the chest behind each monster holds */
export const LAIR_HOARD: LairHoard[] = [
  { name: 'Gearbark Hoard', weaponId: 'lair_heartwood_gearsplitter', headId: 'lair_helm_0', bodyId: 'lair_plate_0', runeId: 'heartwood_bloom', shards: 4, gold: 900 },
  { name: 'Scorpion Queen\'s Hoard', weaponId: 'lair_venomstinger_twins', headId: 'lair_helm_1', bodyId: 'lair_plate_1', runeId: 'sunsting_venom', shards: 4, gold: 1100 },
  { name: 'Wyrm\'s Frozen Hoard', weaponId: 'lair_wyrmfrost_verdict', headId: 'lair_helm_2', bodyId: 'lair_plate_2', runeId: 'wyrmfrost_fang', shards: 5, gold: 1300 },
  { name: 'Drake\'s Molten Hoard', weaponId: 'lair_drakemaw_hellbore', headId: 'lair_helm_3', bodyId: 'lair_plate_3', runeId: 'magma_heart', shards: 5, gold: 1500 },
  { name: 'Hydra\'s Brood Cache', weaponId: 'lair_hydra_trifang', headId: 'lair_helm_4', bodyId: 'lair_plate_4', runeId: 'hydra_bloom', shards: 6, gold: 1700 },
  { name: 'Wyvern\'s Crystal Hoard', weaponId: 'lair_stormglass_longrail', headId: 'lair_helm_5', bodyId: 'lair_plate_5', runeId: 'stormglass_wing', shards: 6, gold: 1900 },
  { name: 'Oni\'s Blood-Vault', weaponId: 'lair_oni_crimson_moon', headId: 'lair_helm_6', bodyId: 'lair_plate_6', runeId: 'oni_crimson_moon', shards: 7, gold: 2100 },
  { name: 'Kraken\'s Sunken Hoard', weaponId: 'lair_tide_reaper', headId: 'lair_helm_7', bodyId: 'lair_plate_7', runeId: 'abyssal_tide', shards: 7, gold: 2300 },
  { name: 'Griffin\'s Gilded Hoard', weaponId: 'lair_griffin_halberd', headId: 'lair_helm_8', bodyId: 'lair_plate_8', runeId: 'gilded_halo', shards: 8, gold: 2500 },
  { name: 'Voidmaw\'s Singularity Hoard', weaponId: 'lair_event_horizon', headId: 'lair_helm_9', bodyId: 'lair_plate_9', runeId: 'event_horizon', shards: 9, gold: 3000 },
];
