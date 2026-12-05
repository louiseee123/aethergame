// The weapon families of the new hero classes: spears (Cavalier), bows (Marksman), staffs + gauntlets (Mage) and
// wraith blades (Assassin). Colours stay inside the dark / violet family of the class art.
import type { LootRarity, WeaponDefinition, WeaponSubType } from '../core/types';

type Row = [
  id: string,
  name: string,
  rarity: LootRarity,
  dmg: number,
  acc: number,
  crit: number,
  spd: number,
  value: number,
  len: number,
  primary: number,
  accent: number,
  lore: string
];

const SKILLS: Record<string, string[]> = {
  Spear: ['quick_slash', 'piercing_strike', 'lance_charge', 'counter_stance', 'gale_leap', 'iron_resolve'],
  'Wraith Blades': ['quick_slash', 'piercing_strike', 'whirlwind_flurry', 'shadow_strike', 'gale_leap', 'iron_resolve'],
  Light: ['light_bolt', 'light_barrage', 'light_lance', 'light_nova', 'light_starfall', 'light_focus'],
  Staff: ['arcane_bolt', 'hexbarrage', 'void_lance', 'storm_nova', 'starfall', 'arcane_focus'],
  Gauntlet: ['spirit_jab', 'rift_cross', 'shatter_palm', 'phantom_barrage', 'wraithstep', 'ward_stance'],
  Bow: ['quick_nock', 'piercing_arrow', 'eagle_eye', 'arrow_rain', 'thousand_needles', 'skyfall_arrows', 'hawk_sight'],
};

function make(sub: WeaponSubType, category: 'firearm' | 'melee', rows: Row[]): WeaponDefinition[] {
  return rows.map(([id, name, rarity, dmg, acc, crit, spd, value, len, p, a, lore]) => ({
    id,
    name,
    subType: sub,
    category,
    lore,
    baseDamage: dmg,
    accuracy: acc,
    critChance: crit,
    speedModifier: spd,
    upgradeLevel: 0,
    rarity,
    value,
    skillIds: [...SKILLS[sub]],
    visualStyle: { primaryColor: p, accentColor: a, barrelOrBladeLength: len },
  }));
}

export const CLASS_WEAPONS: WeaponDefinition[] = [
  // ---- Cavalier: spears and lances ----
  ...make('Spear', 'melee', [
    ['militia_spear', 'Watchman\'s Ash Spear', 'Common', 17, 96, 8, 2, 60, 1.5, 0xb9b4cc, 0x3a2b3f, 'A plain leaf-headed spear issued to island militias. Honest reach, honest steel.'],
    ['duskfang_spear', 'Duskfang Hunting Spear', 'Uncommon', 24, 94, 12, 3, 150, 1.56, 0x9f8cf0, 0x261a3f, 'Barbed head, violet-lacquered haft. Made for things that run.'],
    ['gravewatch_lance', 'Gravewatch Lance', 'Rare', 31, 92, 14, 1, 280, 1.95, 0xc4b5fd, 0x2b2147, 'A cavalry lance with a fluted vamplate. It remembers every charge it led.'],
    ['wyrmspire_pike', 'Wyrmspire Pike', 'Epic', 40, 94, 18, 2, 540, 1.72, 0xa78bfa, 0x1b1230, 'Forged from a drake\'s spine. The head hums when the moon rises.'],
    ['eventide_lance', 'Eventide Lance', 'Legendary', 66, 97, 26, 4, 1180, 2.0, 0xd8b4fe, 0x160f2a, 'Its pennon is woven from dusk itself; riders say it never misses at twilight.'],
    ['lair_dawnbreaker_gae', 'Dawnbreaker Gae', 'Mythic', 100, 99, 30, 6, 4300, 2.05, 0xf0abfc, 0x120b24, 'Spear of the last Cavalier. A spark of the first sunrise sleeps in its point.'],
  ]),
  // ---- Marksman: bows ----
  ...make('Bow', 'firearm', [
    ['hunter_shortbow', 'Hunter\'s Shortbow', 'Common', 16, 96, 11, 4, 60, 0.95, 0x6d5a85, 0x2b1d36, 'Quick, quiet and light. Every ranger learns on one.'],
    ['ranger_longbow', 'Ranger\'s Yew Longbow', 'Uncommon', 23, 95, 16, 3, 150, 1.12, 0x7c6bb5, 0x241936, 'A tall yew bow that sends arrows farther than the eye can follow.'],
    ['stormfeather_bow', 'Stormfeather Recurve', 'Rare', 30, 96, 20, 4, 280, 1.05, 0x8b7cf0, 0x1e1633, 'Fletched with thunderbird plumes: arrows crackle on release.'],
    ['wyrmbone_greatbow', 'Wyrmbone Greatbow', 'Epic', 38, 97, 24, 1, 530, 1.28, 0xb8a3ff, 0x1a1230, 'A drake\'s ribs strung with sinew. It takes a giant\'s pull to bend.'],
    ['eclipse_longbow', 'Eclipse Longbow', 'Legendary', 68, 100, 30, 5, 1120, 1.22, 0xc4b5fd, 0x140e26, 'The string is a thread of shadow. Arrows fly through the dark and land in the light.'],
    ['lair_starfall_recurve', 'Starfall Recurve', 'Mythic', 98, 100, 36, 8, 3900, 1.25, 0xe9d5ff, 0x100a20, 'Each shot calls a falling star. Nothing it marks is ever missed.'],
  ]),
  // ---- Mage: staffs ----
  ...make('Staff', 'firearm', [
    ['apprentice_staff', 'Apprentice\'s Rune Staff', 'Common', 15, 96, 9, 3, 60, 1.5, 0x7a68b8, 0x2a1c3a, 'A gnarled rod topped with a chip of raw aether crystal.'],
    ['emberwood_staff', 'Emberwood Staff', 'Uncommon', 22, 94, 14, 3, 150, 1.56, 0x9b7cf0, 0x2a1830, 'Charred branch, violet heart-glow. It is always warm to hold.'],
    ['moonglass_staff', 'Moonglass Staff', 'Rare', 29, 95, 18, 4, 280, 1.6, 0xa78bfa, 0x1f1640, 'A moon-shard floats in its crown and bends the light around it.'],
    ['stormroot_staff', 'Stormroot Staff', 'Epic', 37, 95, 22, 3, 520, 1.64, 0xb69cff, 0x1b1236, 'Roots twist around a captive storm. The air tastes of lightning.'],
    ['aeon_crown_staff', 'Aeon Crown Staff', 'Legendary', 66, 99, 28, 5, 1150, 1.7, 0xd0b8ff, 0x150e2a, 'A halo of broken hours circles its crown; time stutters near it.'],
    ['lair_voidbloom_staff', 'Voidbloom Staff', 'Mythic', 96, 100, 38, 8, 4000, 1.72, 0xe8d0ff, 0x100a22, 'In its crown a black flower opens once per spell, and the world goes quiet.'],
  ]),
  // ---- Celestial: internal attunements, not physical implements. Stats mirror the old staff tiers for save migration. ----
  ...make('Light', 'firearm', [
    ['dawn_attunement', 'Dawn Attunement', 'Common', 15, 96, 9, 3, 60, 0.24, 0xffdd83, 0xfff7df, 'A spark of living light gathers in an open palm.'],
    ['sun_attunement', 'Sun Attunement', 'Uncommon', 22, 94, 14, 3, 150, 0.24, 0xffd378, 0xfff7dd, 'A warm, unwavering radiance shaped by will.'],
    ['moon_attunement', 'Moon Attunement', 'Rare', 29, 95, 18, 4, 280, 0.24, 0xe8edff, 0xffe8ac, 'Moonlight answers the keeper’s call.'],
    ['aurora_attunement', 'Aurora Attunement', 'Epic', 37, 95, 22, 3, 520, 0.24, 0xb6eeff, 0xffe19a, 'Auroral light dances between the fingers.'],
    ['aeon_attunement', 'Aeon Attunement', 'Legendary', 66, 99, 28, 5, 1150, 0.24, 0xffd88c, 0xffffff, 'The light of a thousand mornings.'],
    ['firmament_attunement', 'Firmament Attunement', 'Mythic', 96, 100, 38, 8, 4000, 0.24, 0xfff2ba, 0xffffff, 'A constellation of stars kindles in the palm.'],
  ]),
  // ---- Mage: magic gauntlets ----
  ...make('Gauntlet', 'melee', [
    ['ring_gloves', 'Ring Gloves', 'Common', 17, 96, 12, 5, 60, 0.34, 0xcf293c, 0xf2eee5, 'A matched pair of well-worn gloves, ready for the next round.'],
    ['spark_gauntlets', 'Spark Gauntlets', 'Common', 17, 96, 12, 5, 60, 0.34, 0x6a5f8a, 0x2a1c3a, 'Plated gloves etched with a single rune. They tingle when you make a fist.'],
    ['ironsoul_knuckles', 'Ironsoul Knuckles', 'Uncommon', 24, 95, 16, 5, 150, 0.36, 0x8571c9, 0x22173a, 'Soul-iron studs that ring like bells on impact.'],
    ['riftbound_gauntlets', 'Riftbound Gauntlets', 'Rare', 31, 94, 20, 6, 290, 0.38, 0x9d83f5, 0x1d1438, 'Each punch opens a tiny rift that drags a little of the foe away.'],
    ['phantom_fists', 'Phantom Fists', 'Epic', 40, 96, 24, 7, 540, 0.4, 0xb094ff, 0x1a1232, 'Ghostly knuckles trail a half-second behind the real ones.'],
    ['eclipse_gauntlets', 'Eclipse Gauntlets', 'Legendary', 68, 98, 32, 8, 1150, 0.42, 0xcdb4ff, 0x140e28, 'Black plate, violet flame in every seam: a fist that blots out the sun.'],
    ['lair_astral_fists', 'Astral Fists', 'Mythic', 100, 99, 38, 9, 4200, 0.44, 0xe6d0ff, 0x100a22, 'Gloves spun from a dying star. They hit with the weight of a falling sky.'],
  ]),
  // ---- Assassin: wraith blades ----
  ...make('Wraith Blades', 'melee', [
    ['shade_fangs', 'Shade Daggers', 'Common', 16, 97, 14, 6, 60, 0.7, 0x8e7ad0, 0x2a1840, 'A matched pair of short daggers, one in each hand.'],
    ['gloomtalon_blades', 'Gloomtalon Blades', 'Uncommon', 23, 96, 18, 6, 150, 0.76, 0x9a82ee, 0x22143a, 'Matched shadow daggers, forged to find the seams in armour.'],
    ['night_crescents', 'Night Crescents', 'Rare', 30, 95, 22, 7, 290, 0.82, 0xa78bfa, 0x1c1236, 'Twin daggers veined with aether. They hum when unseen.'],
    ['umbral_wings', 'Umbral Wings', 'Epic', 38, 96, 26, 8, 540, 0.88, 0xb99cff, 0x180f30, 'Paired daggers that fold shadow along the edge. Cuts leave a violet afterglow.'],
    ['voidwing_pair', 'Voidwing Pair', 'Legendary', 66, 98, 34, 9, 1200, 0.94, 0xd0b4ff, 0x130c28, 'Pulled from the wraith-king\'s own mantle. They float when set down.'],
    ['lair_scythewings', 'Reaper\'s Scythewings', 'Mythic', 96, 99, 40, 10, 4400, 1.0, 0xe9d0ff, 0x0f0920, 'Twin daggers veined with living lightning. The wraith\'s final gift.'],
  ]),
];

/** Old Celestial staff items map one-to-one, preserving rarity, upgrades and runes. */
export const CELESTIAL_STAFF_MIGRATION: Record<string, string> = {
  apprentice_staff: 'dawn_attunement', emberwood_staff: 'sun_attunement', moonglass_staff: 'moon_attunement',
  stormroot_staff: 'aurora_attunement', aeon_crown_staff: 'aeon_attunement', lair_voidbloom_staff: 'firmament_attunement',
};
