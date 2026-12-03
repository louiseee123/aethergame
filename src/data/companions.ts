import { CompanionDefinition, LootRarity } from '../core/types';
import { EVOLUTIONS } from './companionEvolutions';
import { EXTRA_COMPANIONS } from './companionsExtra';
import { LEGEND_COMPANIONS } from './companionsLegendary';

export const COMPANIONS_DB: Record<string, CompanionDefinition> = {
  timber_wolf: {
    id: 'timber_wolf',
    species: 'wolf',
    name: 'Aetherfang Direwolf',
    title: 'Ferocious Pack Tracker',
    rarity: 'Uncommon',
    lore: 'Silver-maned frontier wolf whose fangs crackle with static aether. Fiercely loyal once tamed.',
    baseHp: 82,
    baseAttack: 17,
    baseDefense: 10,
    baseSpeed: 16,
    baseCatchRate: 48,
    passiveAuraText: 'Pack Hunter Aura: +3 Player Attack & +4% Critical Chance while active',
    passiveBonus: { attackBonus: 3, critBonus: 4 },
    signatureSkill: {
      name: 'Rending Fang',
      description: 'Savage lunge dealing 1.4x beast damage with an 80% chance to inflict Bleeding (3T).',
      powerMultiplier: 1.4,
      cooldown: 2,
      targetStatus: { id: 'bleeding', turns: 3, chance: 0.8 },
    },
    visual: {
      primaryColor: 0x64748b,
      secondaryColor: 0xe2e8f0,
      eyeOrGlowColor: 0x38bdf8,
      scale: 0.95,
    },
  },

  clockwork_hawk: {
    id: 'clockwork_hawk',
    species: 'hawk',
    name: 'Brasswing Stormhawk',
    title: 'Skyborne Scout Raptor',
    rarity: 'Rare',
    lore: 'High-altitude raptor sporting gilded feather-plates. Spots weak points from above.',
    baseHp: 68,
    baseAttack: 15,
    baseDefense: 8,
    baseSpeed: 22,
    baseCatchRate: 42,
    passiveAuraText: 'Falconer Sight: +3 Player Speed & +6% Critical Chance while active',
    passiveBonus: { speedBonus: 3, critBonus: 6 },
    signatureSkill: {
      name: 'Gale Divebomb',
      description: 'Blinding aerial talon strike (1.25x dmg) that lowers enemy Accuracy (-1) and Exposes them.',
      powerMultiplier: 1.25,
      cooldown: 2,
      targetDebuff: { stat: 'accuracy', stages: -1 },
      targetStatus: { id: 'exposed', turns: 2, chance: 0.75 },
    },
    visual: {
      primaryColor: 0x92400e,
      secondaryColor: 0xfbbf24,
      eyeOrGlowColor: 0xfef08a,
      scale: 0.88,
      flies: true,
    },
  },

  ember_lynx: {
    id: 'ember_lynx',
    species: 'lynx',
    name: 'Cinderpelt Lynx',
    title: 'Volcanic Ambush Predator',
    rarity: 'Rare',
    lore: 'Sleek wildcat prowling blackpowder canyons. Moves like a spark in dry brush.',
    baseHp: 75,
    baseAttack: 20,
    baseDefense: 9,
    baseSpeed: 20,
    baseCatchRate: 38,
    passiveAuraText: 'Predator Reflex: +2 Attack, +2 Speed & +5% Crit Chance while active',
    passiveBonus: { attackBonus: 2, speedBonus: 2, critBonus: 5 },
    signatureSkill: {
      name: 'Flash Pounce',
      description: 'Explosive claw ambush (1.45x dmg) with 50% chance to Stun the target & +1 Player Attack.',
      powerMultiplier: 1.45,
      cooldown: 3,
      targetStatus: { id: 'stunned', turns: 1, chance: 0.5 },
      playerBuff: { stat: 'attack', stages: 1 },
    },
    visual: {
      primaryColor: 0xc2410c,
      secondaryColor: 0x292524,
      eyeOrGlowColor: 0xf97316,
      scale: 0.92,
    },
  },

  ironhide_bear: {
    id: 'ironhide_bear',
    species: 'bear',
    name: 'Ironhide Grizzly',
    title: 'Armored Forest Behemoth',
    rarity: 'Masterwork',
    lore: 'Towering Mistwood ursine whose thick pelt deflects musket balls like plate steel.',
    baseHp: 125,
    baseAttack: 21,
    baseDefense: 18,
    baseSpeed: 10,
    baseCatchRate: 30,
    passiveAuraText: 'Ursine Bastion: +5 Player Defense & +2 Attack while active',
    passiveBonus: { defenseBonus: 5, attackBonus: 2 },
    signatureSkill: {
      name: 'Earthshaker Maul',
      description: 'Crushing slam (1.55x dmg) that Weakens enemy Attack and raises Player Defense +1 stage.',
      powerMultiplier: 1.55,
      cooldown: 3,
      targetStatus: { id: 'weakened', turns: 2, chance: 0.85 },
      playerBuff: { stat: 'defense', stages: 1 },
    },
    visual: {
      primaryColor: 0x452c1e,
      secondaryColor: 0x94a3b8,
      eyeOrGlowColor: 0xf59e0b,
      scale: 1.22,
    },
  },

  aether_stag: {
    id: 'aether_stag',
    species: 'stag',
    name: 'Luminescent Stag',
    title: 'Guardian Spirit of Mistwood',
    rarity: 'Masterwork',
    lore: 'Crystalline-antlered sylvan stag revered by frontier alchemists for its restorative aura.',
    baseHp: 96,
    baseAttack: 16,
    baseDefense: 14,
    baseSpeed: 17,
    baseCatchRate: 32,
    passiveAuraText: 'Sylvan Grace: +3 Defense, +2 Speed & soothing vitality while active',
    passiveBonus: { defenseBonus: 3, speedBonus: 2 },
    signatureSkill: {
      name: 'Sylvan Surge',
      description: 'Antler aether pulse (1.15x dmg) that ALSO heals the Player for 45 HP!',
      powerMultiplier: 1.15,
      cooldown: 3,
      healPlayerAmount: 45,
    },
    visual: {
      primaryColor: 0xd6d3d1,
      secondaryColor: 0x2dd4bf,
      eyeOrGlowColor: 0x5eead4,
      scale: 1.08,
    },
  },
};

// the eight extra beasts (data/companionsExtra.ts)
Object.assign(COMPANIONS_DB, EXTRA_COMPANIONS);
// the five Legends: no wild version, no shop; earned by a specific deed (data/companionsLegendary.ts)
Object.assign(COMPANIONS_DB, LEGEND_COMPANIONS);
// every beast's two evolved forms (data/companionEvolutions.ts)
for (const [id, forms] of Object.entries(EVOLUTIONS)) {
  if (COMPANIONS_DB[id]) COMPANIONS_DB[id].evolutions = forms;
}

const RARITY_LADDER: LootRarity[] = ['Common', 'Uncommon', 'Rare', 'Epic', 'Masterwork', 'Legendary', 'Mythic'];

/** how many times a beast can evolve (0 when it has no evolution data) */
export function maxStageOf(speciesId: string): number {
  return COMPANIONS_DB[speciesId]?.evolutions?.length ?? 0;
}

const derived = new Map<string, CompanionDefinition>();

/** "Pack Hunter Aura: +3 Player Attack & +4% Critical Chance while active" for any bonus block */
function auraText(name: string, b: CompanionDefinition['passiveBonus']): string {
  const parts: string[] = [];
  if (b.attackBonus) parts.push(`+${b.attackBonus} Player Attack`);
  if (b.defenseBonus) parts.push(`+${b.defenseBonus} Player Defense`);
  if (b.speedBonus) parts.push(`+${b.speedBonus} Player Speed`);
  if (b.critBonus) parts.push(`+${b.critBonus}% Critical Chance`);
  return `${name}: ${parts.join(' & ')} while active`;
}

/**
 * The definition of a beast in a given evolution stage. Stage 0 is the base species itself; every later stage is a baked copy
 * (new name / look / signature move, bigger aura) cached per species + stage, so rigs, icons and combat can treat it as an
 * ordinary CompanionDefinition.
 */
export function companionDefAt(speciesId: string, stage = 0): CompanionDefinition | undefined {
  const base = COMPANIONS_DB[speciesId];
  if (!base) return undefined;
  const s = Math.max(0, Math.min(Math.floor(stage), base.evolutions?.length ?? 0));
  if (s === 0) return base;
  const key = `${speciesId}#${s}`;
  const hit = derived.get(key);
  if (hit) return hit;

  let primary = base.visual.primaryColor;
  let secondary = base.visual.secondaryColor;
  let glow = base.visual.eyeOrGlowColor;
  let scale = base.visual.scale;
  for (let i = 0; i < s; i++) {
    const e = base.evolutions![i];
    primary = e.primaryColor ?? primary;
    secondary = e.secondaryColor ?? secondary;
    glow = e.eyeOrGlowColor ?? glow;
    scale *= e.scaleMult;
  }
  const last = base.evolutions![s - 1];
  const auraName = base.passiveAuraText.split(':')[0];
  const k = 1 + 0.4 * s;
  const passiveBonus: CompanionDefinition['passiveBonus'] = {};
  if (base.passiveBonus.attackBonus) passiveBonus.attackBonus = Math.ceil(base.passiveBonus.attackBonus * k);
  if (base.passiveBonus.defenseBonus) passiveBonus.defenseBonus = Math.ceil(base.passiveBonus.defenseBonus * k);
  if (base.passiveBonus.speedBonus) passiveBonus.speedBonus = Math.ceil(base.passiveBonus.speedBonus * k);
  if (base.passiveBonus.critBonus) passiveBonus.critBonus = Math.ceil(base.passiveBonus.critBonus * k);
  const rank = RARITY_LADDER.indexOf(base.rarity);

  const def: CompanionDefinition = {
    ...base,
    name: last.name,
    title: last.title,
    lore: last.lore,
    rarity: RARITY_LADDER[Math.min(RARITY_LADDER.length - 1, rank + s)],
    stage: s,
    passiveBonus,
    passiveAuraText: auraText(`${auraName} ${'I'.repeat(s + 1)}`, passiveBonus),
    signatureSkill: { ...last.signatureSkill },
    visual: { ...base.visual, primaryColor: primary, secondaryColor: secondary, eyeOrGlowColor: glow, scale },
  };
  derived.set(key, def);
  return def;
}
