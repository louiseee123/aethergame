// The six hero classes. Picked on the start screen; each one wields only certain weapon families, wears its own body
// (world/chunky/ClassHero.ts), starts with its own kit and gets a few base-stat leanings.
import type { CharacterAttributes, HeroClassId, WeaponDefinition, WeaponSubType } from '../core/types';
import { RARITY_ORDER, WEAPONS_DB } from './weapons';

export interface HeroClassDef {
  id: HeroClassId;
  name: string;
  /** the weapon families, in two or three words (tooltip) */
  tag: string;
  /** one line of flavour */
  blurb: string;
  /** weapon families the class may wield (enemies, bosses and NPCs are unrestricted) */
  subTypes: WeaponSubType[];
  /** the class colour (UI tile + auras) */
  glow: number;
  /** cloth / coat colours offered on the start screen (first = default) */
  swatches: number[];
  /** does the class show its hair? (hooded and helmed classes hide it) */
  hair: boolean;
  /** the one plain Common weapon a new hero owns at the start (and draws first) */
  starters: string[];
  equip: string;
  /** the class's reference-art weapon: not owned at the start, it is the reward for felling the first island's monster */
  armory: string[];
  /** added to the base attributes of a new character */
  mods: Partial<Record<'maxHp' | 'attack' | 'defense' | 'speed' | 'accuracy' | 'critChance', number>>;
  /** glyph keys (ui/glyphs.ts): the class crest and the weapon families */
  icon: string;
  weaponGlyphs: string[];
}

export const CLASS_ORDER: HeroClassId[] = ['samurai', 'marksman', 'cavalier', 'mage', 'assassin', 'celestial', 'boxer'];

/** aether-glow colours offered on the start screen (the second swatch row); each class's own glow is one of them */
export const GLOW_SWATCHES = [0x8f5cff, 0xb48cff, 0x6d7cff, 0xd926a9, 0xe0245e, 0x3ec9ff, 0xffd36b];

export const HERO_CLASSES: Record<HeroClassId, HeroClassDef> = {
  samurai: {
    id: 'samurai',
    name: 'Berserker',
    tag: 'Swords',
    blurb: 'A fearless frontline fighter wielding swords and heavy blades.',
    // (twin sabers belong to the Assassin)
    subTypes: ['Short Sword', 'Katana', 'Longsword', 'Heavy Blade'],
    glow: 0xe0245e,
    swatches: [0x1c1726, 0x3b1240, 0x6b1034, 0x1f2a52, 0x33323e],
    hair: true,
    starters: ['wanderer_katana'],
    equip: 'wanderer_katana',
    armory: ['crimson_executioner'],
    mods: { attack: 2, critChance: 2 },
    icon: 'cls_samurai',
    weaponGlyphs: ['sword'],
  },
  marksman: {
    id: 'marksman',
    name: 'Marksman',
    tag: 'Guns · Bows',
    blurb: 'Distance is a weapon. Pistols to cannons, and the silent bow.',
    subTypes: ['Pistol', 'Revolver', 'Shotgun', 'Assault Rifle', 'Sniper Rifle', 'Plasma Cannon', 'Gatling Carbine', 'Rail-Arbalest', 'Bow'],
    glow: 0x6d7cff,
    swatches: [0x1b1630, 0x2a1646, 0x13213f, 0x2c2a38, 0x3a1530],
    hair: true,
    starters: ['clockwork_pistol'],
    equip: 'clockwork_pistol',
    armory: ['marshal_peacemaker'],
    mods: { accuracy: 4, speed: 1 },
    icon: 'cls_marksman',
    weaponGlyphs: ['target', 'w_bow'],
  },
  cavalier: {
    id: 'cavalier',
    name: 'Cavalier',
    tag: 'Spears · Polearms',
    blurb: 'Plate and reach. Spears, lances, halberds and glaives.',
    subTypes: ['Spear', 'Halberd', 'Twinblade'],
    glow: 0xb48cff,
    swatches: [0x24202f, 0x2d1a45, 0x1c2540, 0x3a3944, 0x401a3a],
    hair: false,
    starters: ['militia_spear'],
    equip: 'militia_spear',
    armory: ['gravewatch_lance'],
    mods: { maxHp: 20, defense: 3 },
    icon: 'cls_cavalier',
    weaponGlyphs: ['w_spear'],
  },
  mage: {
    id: 'mage',
    name: 'Mage',
    tag: 'Staffs · Gauntlets',
    blurb: 'Violet flame at the fingertips. Staffs for spells, gauntlets for fists.',
    subTypes: ['Staff', 'Gauntlet'],
    glow: 0x8f5cff,
    swatches: [0x16121f, 0x1f1636, 0x1a1a3a, 0x2b1535, 0x2a2a34],
    hair: false,
    starters: ['apprentice_staff'],
    equip: 'apprentice_staff',
    armory: ['emberwood_staff'],
    mods: { attack: 3, maxHp: -10, critChance: 3 },
    icon: 'cls_mage',
    weaponGlyphs: ['w_staff', 'w_fist'],
  },
  assassin: {
    id: 'assassin',
    name: 'Assassin',
    tag: 'Twin blades · Scythes',
    blurb: 'A hooded shadow with a crimson edge. Twin blades and scythes.',
    subTypes: ['Dual Blades', 'Aether Scythe', 'Wraith Blades'],
    glow: 0xd926a9,
    swatches: [0x14101c, 0x2a1240, 0x3b0f2f, 0x1a1a30, 0x2a2733],
    hair: false,
    starters: ['shade_fangs'],
    equip: 'shade_fangs',
    armory: ['voidreaper_scythe'],
    mods: { speed: 3, critChance: 5, maxHp: -15 },
    icon: 'cls_assassin',
    weaponGlyphs: ['w_blades'],
  },
  boxer: {
    id: 'boxer', name: 'Bisaya Boxer', tag: 'Gauntlets',
    blurb: 'A fast, fearless ring fighter. Let the fists do the talking.',
    subTypes: ['Gauntlet'], glow: 0xf0c34e,
    swatches: [0x2452a2, 0xb32332, 0xf1f1eb, 0x20242c, 0x17695c], hair: true,
    starters: ['ring_gloves'], equip: 'ring_gloves', armory: ['ironsoul_knuckles'],
    mods: { attack: 2, speed: 3, critChance: 2 }, icon: 'cls_boxer', weaponGlyphs: ['w_fist'],
  },
  celestial: {
    id: 'celestial', name: 'Celestial', tag: 'Conjured Light',
    blurb: 'A winged keeper who gathers heavenly light and unleashes the Justice Blast.',
    subTypes: ['Light'], glow: 0xffd36b,
    swatches: [0xded4b8, 0xd7e3ed, 0xb7bdd6, 0xd9c49a, 0x829db5], hair: false,
    starters: ['dawn_attunement'], equip: 'dawn_attunement', armory: ['sun_attunement'],
    mods: { maxHp: 10, defense: 1, accuracy: 2 }, icon: 'cls_celestial', weaponGlyphs: ['star', 'spark'],
  },
};

export function classDef(id: string | undefined | null): HeroClassDef {
  return HERO_CLASSES[(id as HeroClassId) ?? 'samurai'] ?? HERO_CLASSES.samurai;
}

export function canWield(cls: HeroClassId | undefined, w: Pick<WeaponDefinition, 'subType'>): boolean {
  return classDef(cls).subTypes.includes(w.subType);
}

/** the first class (in start-screen order) that wields this weapon family */
export function classForSubType(sub: WeaponSubType): HeroClassId {
  return CLASS_ORDER.find((c) => HERO_CLASSES[c].subTypes.includes(sub)) ?? 'samurai';
}

/** base attributes of a fresh character of the class */
export function applyClassMods(base: CharacterAttributes, cls: HeroClassId): void {
  const m = classDef(cls).mods;
  base.maxHp += m.maxHp ?? 0;
  base.hp = base.maxHp;
  base.attack += m.attack ?? 0;
  base.defense += m.defense ?? 0;
  base.speed += m.speed ?? 0;
  base.accuracy += m.accuracy ?? 0;
  base.critChance += m.critChance ?? 0;
}

const hash = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/**
 * Loot is rolled from the whole armoury; a hero who can't wield the roll gets a weapon of their own family at the same
 * tier instead (a stable pick per original weapon). Returns the id unchanged when the class can use it.
 */
export function classWeaponFor(cls: HeroClassId | undefined, weaponId: string): string {
  const orig = WEAPONS_DB[weaponId];
  if (!orig || canWield(cls, orig)) return weaponId;
  const def = classDef(cls);
  const pool = Object.values(WEAPONS_DB).filter((w) => def.subTypes.includes(w.subType));
  if (pool.length === 0) return weaponId;
  const r = RARITY_ORDER.indexOf(orig.rarity);
  // the nearest tier at or below the original, else the nearest above
  for (let d = 0; d < RARITY_ORDER.length; d++) {
    for (const t of [r - d, r + d]) {
      if (t < 0 || t >= RARITY_ORDER.length) continue;
      const ring = pool.filter((w) => RARITY_ORDER.indexOf(w.rarity) === t);
      if (ring.length) return ring[hash(weaponId) % ring.length].id;
    }
  }
  return pool[0].id;
}

/** weapons of the class sold by the island merchants (everything the class can use from the shop list, plus its own tiers) */
export function shopWeaponsFor(cls: HeroClassId, unlocked: number): string[] {
  const own: Record<HeroClassId, [number, string][]> = {
    samurai: [],
    boxer: [[0, 'ironsoul_knuckles'], [1, 'riftbound_gauntlets'], [3, 'phantom_fists'], [6, 'eclipse_gauntlets']],
    marksman: [[0, 'ranger_longbow'], [1, 'stormfeather_bow'], [3, 'wyrmbone_greatbow'], [6, 'eclipse_longbow']],
    cavalier: [[0, 'duskfang_spear'], [1, 'gravewatch_lance'], [3, 'wyrmspire_pike'], [6, 'eventide_lance']],
    mage: [
      [0, 'emberwood_staff'], [0, 'ironsoul_knuckles'], [1, 'moonglass_staff'], [1, 'riftbound_gauntlets'],
      [3, 'stormroot_staff'], [3, 'phantom_fists'], [6, 'aeon_crown_staff'], [6, 'eclipse_gauntlets'],
    ],
    celestial: [[0, 'sun_attunement'], [1, 'moon_attunement'], [3, 'aurora_attunement'], [6, 'aeon_attunement']],
    assassin: [[0, 'gloomtalon_blades'], [1, 'night_crescents'], [3, 'umbral_wings'], [6, 'voidwing_pair']],
  };
  return own[cls].filter(([u]) => unlocked >= u).map(([, id]) => id);
}

/** the Mythic weapon each island lair holds for a class (their own family; others keep the island's original) */
export const CLASS_MYTHICS: Partial<Record<HeroClassId, string[]>> = {
  marksman: ['lair_starfall_recurve'],
  cavalier: ['lair_dawnbreaker_gae'],
  mage: ['lair_voidbloom_staff', 'lair_astral_fists'],
  celestial: ['firmament_attunement'],
  boxer: ['lair_astral_fists'],
  assassin: ['lair_scythewings'],
};

/**
 * What each island's lair hoard holds for a class. The island's own weapon when the class can wield it; every other lair
 * gets the best weapon of the class's own families that no other lair gives (Mythic first, then Legendary...). The hoard
 * hands them over at Mythic rarity either way, so a Cavalier's ten lairs are ten different spears and halberds.
 */
export function hoardPlan(cls: HeroClassId | undefined, hoardIds: string[]): string[] {
  const def = classDef(cls);
  const own = hoardIds.map((id) => {
    const w = WEAPONS_DB[id];
    return w && canWield(cls, w) ? id : '';
  });
  const used = new Set(own.filter(Boolean));
  const pool = Object.values(WEAPONS_DB)
    .filter((w) => def.subTypes.includes(w.subType) && !used.has(w.id))
    .sort((a, b) => RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity) || a.id.localeCompare(b.id))
    .map((w) => w.id);
  let k = 0;
  return own.map((id) => id || (pool.length ? pool[k++ % pool.length] : hoardIds[0]));
}

export function hoardWeaponFor(cls: HeroClassId | undefined, island: number, hoardIds: string[]): string {
  return hoardPlan(cls, hoardIds)[island] ?? hoardIds[island];
}

/** the class swatch closest to a colour (old saves chose a vest colour before classes existed) */
export function nearestSwatch(cls: HeroClassId | undefined, hex: number): number {
  const sw = classDef(cls).swatches;
  const d = (a: number, b: number): number => {
    const dr = ((a >> 16) & 255) - ((b >> 16) & 255);
    const dg = ((a >> 8) & 255) - ((b >> 8) & 255);
    const db = (a & 255) - (b & 255);
    return dr * dr + dg * dg + db * db;
  };
  return sw.reduce((best, c) => (d(c, hex) < d(best, hex) ? c : best), sw[0]);
}
