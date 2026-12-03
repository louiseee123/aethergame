// The five Legends: a dragon and four air-swimming sea creatures. They never roam the islands and no shop sells them (they are not in
// EXTRA_COMPANIONS, so no wild version exists either). Each is earned by one specific deed, listed in LEGENDS below and shown to the
// player (as icons) on the Beasts tab. Game.ts awards them through `awardLegend()`.
import type { CompanionDefinition } from '../core/types';

export const LEGEND_COMPANIONS: Record<string, CompanionDefinition> = {
  cinderwing: {
    id: 'cinderwing',
    species: 'dragon',
    name: 'Cinderwing',
    title: 'Heir of the Caldera Drake',
    rarity: 'Mythic',
    lore: 'The last egg in the Drake\'s hoard was never cold. It hatched in your hands, and has been breathing on your shoulder ever since.',
    baseHp: 170,
    baseAttack: 34,
    baseDefense: 20,
    baseSpeed: 22,
    baseCatchRate: 0,
    passiveAuraText: 'Dragonheart: +7 Player Attack & +8% Critical Chance while active',
    passiveBonus: { attackBonus: 7, critBonus: 8 },
    signatureSkill: {
      name: 'Caldera Breath',
      description: 'A river of dragonfire (2.2x dmg): the foe Bleeds and its Defense drops.',
      powerMultiplier: 2.2,
      cooldown: 3,
      targetStatus: { id: 'bleeding', turns: 3, chance: 0.95 },
      targetDebuff: { stat: 'defense', stages: -1 },
    },
    visual: { primaryColor: 0x1d1722, secondaryColor: 0xff5a1a, eyeOrGlowColor: 0xffb347, scale: 1.3, flies: true },
  },
  tidewyrm: {
    id: 'tidewyrm',
    species: 'serpent',
    name: 'Brassmaw Tidewyrm',
    title: 'Brood of the Kraken',
    rarity: 'Mythic',
    lore: 'A brass-horned sea dragon that learned to swim through the air. It still thinks the sky is a very shallow sea.',
    baseHp: 150,
    baseAttack: 30,
    baseDefense: 24,
    baseSpeed: 20,
    baseCatchRate: 0,
    passiveAuraText: 'Deep Current: +6 Player Defense & +5 Player Attack while active',
    passiveBonus: { defenseBonus: 6, attackBonus: 5 },
    signatureSkill: {
      name: 'Maelstrom Coil',
      description: 'It winds round the foe and crushes (1.9x dmg): the foe is Weakened.',
      powerMultiplier: 1.9,
      cooldown: 3,
      targetStatus: { id: 'weakened', turns: 3, chance: 0.95 },
      targetDebuff: { stat: 'attack', stages: -1 },
    },
    visual: { primaryColor: 0x1f7a8c, secondaryColor: 0xf1d9a0, eyeOrGlowColor: 0x6ef3ff, scale: 1.25, flies: true },
  },
  voidlantern: {
    id: 'voidlantern',
    species: 'angler',
    name: 'Voidlantern Angler',
    title: 'Light of the Voidmaw',
    rarity: 'Mythic',
    lore: 'It was the lure on the Voidmaw\'s tongue. Now it is only a very large, very hungry fish with a lamp. It likes you.',
    baseHp: 140,
    baseAttack: 33,
    baseDefense: 16,
    baseSpeed: 21,
    baseCatchRate: 0,
    passiveAuraText: 'Abyssal Gleam: +10% Critical Chance & +5 Player Speed while active',
    passiveBonus: { critBonus: 10, speedBonus: 5 },
    signatureSkill: {
      name: 'Abyssal Lure',
      description: 'It lights the lantern and swallows the dark (1.8x dmg): the foe is left Exposed.',
      powerMultiplier: 1.8,
      cooldown: 2,
      targetStatus: { id: 'exposed', turns: 3, chance: 0.95 },
    },
    visual: { primaryColor: 0x1a1230, secondaryColor: 0x4a2f7a, eyeOrGlowColor: 0xe879f9, scale: 1.35, flies: true },
  },
  tempest_manta: {
    id: 'tempest_manta',
    species: 'manta',
    name: 'Tempest Manta',
    title: 'Stormglider of the Sky-Crags',
    rarity: 'Legendary',
    lore: 'It rode the thunderheads for a thousand years and was never once beaten across the sky. Then you were faster.',
    baseHp: 120,
    baseAttack: 27,
    baseDefense: 14,
    baseSpeed: 30,
    baseCatchRate: 0,
    passiveAuraText: 'Stormglide: +8 Player Speed & +8% Critical Chance while active',
    passiveBonus: { speedBonus: 8, critBonus: 8 },
    signatureSkill: {
      name: 'Chain Lightning',
      description: 'Forked lightning (1.7x dmg) that may Stun the foe.',
      powerMultiplier: 1.7,
      cooldown: 3,
      targetStatus: { id: 'stunned', turns: 1, chance: 0.6 },
    },
    visual: { primaryColor: 0x2a3566, secondaryColor: 0xdaf1ff, eyeOrGlowColor: 0x7df9ff, scale: 1.3, flies: true },
  },
  aether_koi: {
    id: 'aether_koi',
    species: 'koi',
    name: 'Aether Koi',
    title: 'Moon of the Still Water',
    rarity: 'Legendary',
    lore: 'It only surfaces under a full moon, for someone who has brought something to share. Wherever it swims, the air is a little more like water.',
    baseHp: 135,
    baseAttack: 20,
    baseDefense: 18,
    baseSpeed: 24,
    baseCatchRate: 0,
    passiveAuraText: 'Still Water: +6 Player Defense & +4% Critical Chance while active',
    passiveBonus: { defenseBonus: 6, critBonus: 4 },
    signatureSkill: {
      name: 'Tidal Blessing',
      description: 'A wave of moonlit water (0.9x dmg) that mends you and raises your Defense.',
      powerMultiplier: 0.9,
      cooldown: 3,
      healPlayerAmount: 45,
      playerBuff: { stat: 'defense', stages: 1 },
    },
    visual: { primaryColor: 0xff7a2f, secondaryColor: 0xffffff, eyeOrGlowColor: 0x7fffe0, scale: 1.5, flies: true },
  },
};

export type LegendMeans = 'hoard' | 'trial' | 'pond';

/** where each Legend is earned: shown as icons on the Beasts tab and used by Game.awardLegend() */
export interface LegendInfo {
  id: string;
  island: number;
  means: LegendMeans;
  /** glyph names for the little icon hint: [where, deed] */
  hint: [string, string];
  /** the short text on the tooltip */
  deed: string;
}

/** seconds that must still be on the clock when the last ring of the island VI trial is flown (of 38: the course is ~75 m, so ~10 s of sprinting) */
export const MANTA_SPARE = 28;

export const LEGENDS: LegendInfo[] = [
  { id: 'aether_koi', island: 2, means: 'pond', hint: ['moon', 'fish'], deed: 'Frostspire moon pond · night · 5 treats' },
  { id: 'cinderwing', island: 3, means: 'hoard', hint: ['chest', 'flame'], deed: 'Caldera Drake hoard · the last egg' },
  { id: 'tempest_manta', island: 5, means: 'trial', hint: ['flash', 'clock'], deed: `Sky-Crags ring trial · ${MANTA_SPARE}s to spare` },
  { id: 'tidewyrm', island: 7, means: 'hoard', hint: ['chest', 'pearl'], deed: 'Kraken hoard · the tide pearl' },
  { id: 'voidlantern', island: 9, means: 'hoard', hint: ['chest', 'eye'], deed: 'Voidmaw hoard · the lantern' },
];

export const LEGEND_BY_ISLAND_HOARD: Record<number, string> = { 3: 'cinderwing', 7: 'tidewyrm', 9: 'voidlantern' };
