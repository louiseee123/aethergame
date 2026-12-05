// Class arts are ordinary combat skills: the tree controls learning and the four assigned arts.
import type { HeroClassId, SkillDefinition, StatusEffectId } from '../core/types';

export interface TalentNode {
  id: string;
  classId: HeroClassId;
  branch: string;
  rank: 1 | 2 | 3;
  level: number;
  prerequisite?: string;
  skill: SkillDefinition;
}

interface ClassArts {
  ranged: boolean;
  status: StatusEffectId;
  branches: [string, string, string][];
}

const ARTS: Record<HeroClassId, ClassArts> = {
  boxer: { ranged: false, status: 'weakened', branches: [
    ['Jab', 'Quick Jab', 'One Two'], ['Timing', 'Watchful Eyes', 'Counter Cross'],
    ['Guard', 'High Guard', 'Second Wind'], ['Footwork', 'Ring Step', 'Slip and Strike'],
    ['Pressure', 'Body Shot', 'Punch Barrage'], ['Heart', 'Fighting Spirit', 'Final Round'],
  ] },
  samurai: { ranged: false, status: 'bleeding', branches: [
    ['Blade', 'Draw Cut', 'Crimson Sever'], ['Discipline', 'Still Mind', 'Perfect Edge'],
    ['Guard', 'Iron Sheath', 'Warrior’s Recovery'], ['Footwork', 'Wind Step', 'Disarming Sweep'],
    ['Wounds', 'Scarlet Mark', 'Thousand Cuts'], ['Resolve', 'Battle Spirit', 'Heaven Splitter'],
  ] },
  marksman: { ranged: true, status: 'exposed', branches: [
    ['Gunnery', 'Snap Round', 'Piercing Round'], ['Sight', 'Steady Aim', 'Bullseye'],
    ['Cover', 'Brace', 'Field Dressing'], ['Mobility', 'Quick Reload', 'Pinning Fire'],
    ['Tracking', 'Hunter’s Mark', 'Marked Volley'], ['Ordnance', 'Overcharge', 'Comet Shot'],
  ] },
  cavalier: { ranged: false, status: 'weakened', branches: [
    ['Lance', 'Swift Thrust', 'Armor Breaker'], ['Vigil', 'Measure Distance', 'True Lance'],
    ['Bulwark', 'Shield Wall', 'Second Wind'], ['Charge', 'Ready Steed', 'Hooking Strike'],
    ['Suppression', 'Crushing Point', 'Siege Sweep'], ['Oath', 'Knight’s Vow', 'Falling Standard'],
  ] },
  mage: { ranged: true, status: 'weakened', branches: [
    ['Evocation', 'Aether Spark', 'Void Needle'], ['Focus', 'Arcane Clarity', 'True Ray'],
    ['Warding', 'Mirror Ward', 'Mending Light'], ['Current', 'Flow State', 'Hexing Bolt'],
    ['Hexcraft', 'Withering Sigil', 'Cascade of Hexes'], ['Ritual', 'Gather Aether', 'Cataclysm'],
  ] },
  assassin: { ranged: false, status: 'bleeding', branches: [
    ['Daggers', 'Shadow Jab', 'Vein Cutter'], ['Instinct', 'Killer’s Calm', 'Unerring Fang'],
    ['Veil', 'Shadow Guard', 'Siphon Breath'], ['Escape', 'Ghost Step', 'Crippling Cut'],
    ['Venom', 'Blood Mark', 'Wraith Flurry'], ['Nightfall', 'Dark Intent', 'Eclipse Execution'],
  ] },
  celestial: { ranged: true, status: 'exposed', branches: [
    ['Radiance', 'Dawn Spark', 'Solar Lance'], ['Starsight', 'Astral Focus', 'Guiding Star'],
    ['Sanctuary', 'Halo Ward', 'Mercy of Dawn'], ['Orbit', 'Comet Step', 'Gravity Well'],
    ['Judgment', 'Sun Mark', 'Meteor Shower'], ['Ascension', 'Celestial Prayer', 'Falling Constellation'],
  ] },
};

// The third tier is a mastery, not a cosmetic upgrade: each branch adds a new combat choice.
const MASTERY_NAMES: Record<HeroClassId, string[]> = {
  boxer: ['Lightning Hands', 'Perfect Counter', 'Iron Chin', 'Dancing Feet', 'Relentless Bodywork', 'Champion’s Heart'],
  samurai: ['Moonlit Sever', 'Blade of Certainty', 'Unbroken Guard', 'Gale Reversal', 'Blood Moon', 'Last Horizon'],
  marksman: ['Thunder Cartridge', 'Far Sight', 'Entrenched', 'Suppressing Burst', 'Kill Zone', 'Starfall Salvo'],
  cavalier: ['Sundering Lance', 'Oathbound Aim', 'Bastion Oath', 'Wheeling Charge', 'Siege Mark', 'Royal Descent'],
  mage: ['Rift Lance', 'Perfect Channel', 'Aegis of Renewal', 'Arcane Undertow', 'Sigil Collapse', 'Astral Rupture'],
  assassin: ['Widow’s Fang', 'Deadly Precision', 'Veil of Renewal', 'Phantom Rush', 'Crimson Requiem', 'Final Eclipse'],
  celestial: ['Daybreak Lance', 'Heavenly Sight', 'Sanctuary of Dawn', 'Orbital Pull', 'Judgment Star', 'Firmament Fall'],
};

const trees = {} as Record<HeroClassId, TalentNode[]>;
const skills: Record<string, SkillDefinition> = {};
for (const [classId, art] of Object.entries(ARTS) as [HeroClassId, ClassArts][]) {
  const nodes: TalentNode[] = [];
  const quick = art.ranged ? 'shoot' : 'slash';
  const heavy = art.ranged ? 'snipe' : 'heavy_slash';
  const volley = art.ranged ? 'fan_fire' : 'spin_slash';
  const statusName = art.status[0].toUpperCase() + art.status.slice(1);
  const mechanics: Omit<SkillDefinition, 'id' | 'name' | 'weaponCategory'>[] = [
    { description: 'A quick 85% power attack with +1 priority.', powerMultiplier: 0.85, accuracy: 96, priority: 1, critBonus: 3, cooldown: 0, animationType: quick },
    { description: 'A 145% power strike that ignores 25% defense.', powerMultiplier: 1.45, accuracy: 86, priority: 0, critBonus: 4, armorPenetration: 0.25, cooldown: 2, animationType: heavy },
    { description: 'Gain Focused for 2 turns and +1 Accuracy stage.', powerMultiplier: 0, accuracy: 999, priority: 0, critBonus: 0, cooldown: 3, selfStatus: { id: 'focused', turns: 2, chance: 1 }, selfBuff: { stat: 'accuracy', stages: 1 }, animationType: 'buff' },
    { description: 'A guaranteed hit at 110% power with +12 critical chance.', powerMultiplier: 1.1, accuracy: 999, priority: 0, critBonus: 12, cooldown: 2, animationType: heavy },
    { description: 'Raise a counter stance against the next attack.', powerMultiplier: 0, accuracy: 999, priority: 2, critBonus: 0, cooldown: 3, isCounterStance: true, animationType: 'stance' },
    { description: 'Restore 18% of maximum HP and gain Defensive for 2 turns.', powerMultiplier: 0, accuracy: 999, priority: 0, critBonus: 0, cooldown: 4, healFraction: 0.18, selfStatus: { id: 'defensive', turns: 2, chance: 1 }, animationType: 'buff' },
    { description: 'Gain +1 Speed stage and Focused for 2 turns.', powerMultiplier: 0, accuracy: 999, priority: 1, critBonus: 0, cooldown: 3, selfBuff: { stat: 'speed', stages: 1 }, selfStatus: { id: 'focused', turns: 2, chance: 1 }, animationType: 'buff' },
    { description: 'Deal 95% power and lower the enemy’s Attack by 1 stage.', powerMultiplier: 0.95, accuracy: 92, priority: 0, critBonus: 0, cooldown: 2, targetDebuff: { stat: 'attack', stages: -1 }, animationType: quick },
    { description: `Deal 90% power with a 65% chance to inflict ${statusName} for 2 turns.`, powerMultiplier: 0.9, accuracy: 93, priority: 0, critBonus: 0, cooldown: 2, targetStatus: { id: art.status, turns: 2, chance: 0.65 }, animationType: quick },
    { description: `Deal 125% power, lower Defense by 1 stage and possibly inflict ${statusName}.`, powerMultiplier: 1.25, accuracy: 85, priority: 0, critBonus: 2, cooldown: 3, targetDebuff: { stat: 'defense', stages: -1 }, targetStatus: { id: art.status, turns: 2, chance: 0.4 }, animationType: volley },
    { description: 'Gain +1 Attack stage and Focused for 2 turns.', powerMultiplier: 0, accuracy: 999, priority: 0, critBonus: 0, cooldown: 3, selfBuff: { stat: 'attack', stages: 1 }, selfStatus: { id: 'focused', turns: 2, chance: 1 }, animationType: 'buff' },
    { description: 'A 165% power finisher with a 30% chance to Stun for 1 turn.', powerMultiplier: 1.65, accuracy: 80, priority: -1, critBonus: 5, cooldown: 3, targetStatus: { id: 'stunned', turns: 1, chance: 0.3 }, animationType: art.ranged ? 'jump_shot' : 'jump_slash' },
  ];
  // Signature variants give each class real tactical differences, not just renamed attacks.
  const signatures: Record<HeroClassId, Record<number, Partial<SkillDefinition>>> = {
    boxer: {},
    samurai: {
      0: { description: 'A swift 85% cut with +1 priority and a 25% chance to Bleed.', targetStatus: { id: 'bleeding', turns: 2, chance: 0.25 } },
      1: { description: 'A 140% cut that ignores 30% defense and has +8 critical chance.', powerMultiplier: 1.4, armorPenetration: 0.3, critBonus: 8 },
      11: { description: 'A 170% descending cut with a 25% chance to Stun.', powerMultiplier: 1.7, targetStatus: { id: 'stunned', turns: 1, chance: 0.25 } },
    },
    marksman: {
      0: { description: 'A swift 80% shot with +1 priority and +10 critical chance.', powerMultiplier: 0.8, critBonus: 10 },
      3: { description: 'A guaranteed 105% shot with +20 critical chance.', powerMultiplier: 1.05, critBonus: 20 },
      7: { description: 'Deal 90% power and lower the enemy’s Accuracy by 1 stage.', powerMultiplier: 0.9, targetDebuff: { stat: 'accuracy', stages: -1 } },
    },
    cavalier: {
      0: { description: 'A swift 90% thrust with +1 priority.', powerMultiplier: 0.9, animationType: 'thrust' },
      1: { description: 'A 140% lance strike that ignores 35% defense.', powerMultiplier: 1.4, armorPenetration: 0.35, animationType: 'thrust' },
      4: { description: 'Raise a counter stance and gain +1 Defense stage.', selfBuff: { stat: 'defense', stages: 1 } },
    },
    mage: {
      1: { description: 'A 140% void ray that ignores 30% defense.', powerMultiplier: 1.4, armorPenetration: 0.3 },
      7: { description: 'Deal 90% power and lower the enemy’s Accuracy by 1 stage.', powerMultiplier: 0.9, targetDebuff: { stat: 'accuracy', stages: -1 } },
      10: { description: 'Gain +1 Attack and Focused for 3 turns.', selfStatus: { id: 'focused', turns: 3, chance: 1 } },
    },
    assassin: {
      0: { description: 'A quick 80% cut with +1 priority and +12 critical chance.', powerMultiplier: 0.8, critBonus: 12 },
      6: { description: 'Gain +2 Speed stages.', selfBuff: { stat: 'speed', stages: 2 }, selfStatus: undefined },
      11: { description: 'A 155% finisher with +18 critical chance and a 25% chance to Stun.', powerMultiplier: 1.55, critBonus: 18, targetStatus: { id: 'stunned', turns: 1, chance: 0.25 } },
    },
    celestial: {
      0: { description: 'A swift 85% spark with +1 priority and a 25% chance to Expose.', targetStatus: { id: 'exposed', turns: 2, chance: 0.25 } },
      4: { description: 'Raise a counter stance and gain Defensive for 2 turns.', selfStatus: { id: 'defensive', turns: 2, chance: 1 } },
      5: { description: 'Restore 25% of maximum HP and gain Defensive for 2 turns.', healFraction: 0.25 },
      11: { description: 'A 155% starfall that lowers enemy Defense by 1 stage and may Stun.', powerMultiplier: 1.55, targetDebuff: { stat: 'defense', stages: -1 } },
    },
  };
  for (const [index, patch] of Object.entries(signatures[classId])) Object.assign(mechanics[Number(index)], patch);

  const mastery: Omit<SkillDefinition, 'id' | 'name' | 'weaponCategory'>[] = [
    { description: 'A 155% strike that ignores 40% defense.', powerMultiplier: 1.55, accuracy: 88, priority: 0, critBonus: 5, armorPenetration: 0.4, cooldown: 3, animationType: heavy },
    { description: 'A guaranteed 135% strike with +18 critical chance.', powerMultiplier: 1.35, accuracy: 999, priority: 0, critBonus: 18, cooldown: 3, animationType: heavy },
    { description: 'Restore 30% maximum HP and gain Defensive for 3 turns.', powerMultiplier: 0, accuracy: 999, priority: 0, critBonus: 0, cooldown: 5, healFraction: 0.3, selfStatus: { id: 'defensive', turns: 3, chance: 1 }, animationType: 'buff' },
    { description: 'A quick 115% strike that lowers enemy Attack.', powerMultiplier: 1.15, accuracy: 94, priority: 1, critBonus: 0, cooldown: 3, targetDebuff: { stat: 'attack', stages: -1 }, animationType: quick },
    { description: `Deal 140% power and inflict ${statusName} for 3 turns.`, powerMultiplier: 1.4, accuracy: 88, priority: 0, critBonus: 0, cooldown: 4, targetStatus: { id: art.status, turns: 3, chance: 1 }, animationType: volley },
    { description: 'A 190% finisher with +10 critical chance.', powerMultiplier: 1.9, accuracy: 80, priority: -1, critBonus: 10, cooldown: 4, animationType: art.ranged ? 'jump_shot' : 'jump_slash' },
  ];
  // Masteries reinforce each class's role instead of sharing the same effects
  // under different names. They still use the normal combat status/cooldown rules.
  const masterySignatures: Record<HeroClassId, Record<number, Partial<SkillDefinition>>> = {
    boxer: {},
    samurai: {
      0: { description: 'A 150% cut that ignores 35% defense and can Bleed.', powerMultiplier: 1.5, armorPenetration: 0.35, targetStatus: { id: 'bleeding', turns: 2, chance: 0.5 } },
      2: { description: 'Restore 20% maximum HP, raise Defense and gain Defensive for 2 turns.', healFraction: 0.2, selfBuff: { stat: 'defense', stages: 1 }, selfStatus: { id: 'defensive', turns: 2, chance: 1 } },
      5: { description: 'A 195% descending cut with a 35% chance to Stun.', powerMultiplier: 1.95, targetStatus: { id: 'stunned', turns: 1, chance: 0.35 } },
    },
    marksman: {
      0: { description: 'A 150% shot that ignores 35% defense and can Expose.', powerMultiplier: 1.5, armorPenetration: 0.35, targetStatus: { id: 'exposed', turns: 2, chance: 0.5 } },
      1: { description: 'A guaranteed 130% shot with +25 critical chance.', powerMultiplier: 1.3, critBonus: 25 },
      5: { description: 'A 180% salvo that lowers enemy Accuracy.', powerMultiplier: 1.8, targetDebuff: { stat: 'accuracy', stages: -1 } },
    },
    cavalier: {
      0: { description: 'A 155% lance strike that ignores 45% defense.', armorPenetration: 0.45, animationType: 'thrust' },
      2: { description: 'Restore 20% maximum HP, gain +2 Defense and Defensive for 2 turns.', healFraction: 0.2, selfBuff: { stat: 'defense', stages: 2 }, selfStatus: { id: 'defensive', turns: 2, chance: 1 } },
      5: { description: 'A 185% strike that lowers enemy Attack.', powerMultiplier: 1.85, targetDebuff: { stat: 'attack', stages: -1 } },
    },
    mage: {
      0: { description: 'A 150% rift strike that ignores 35% defense and can Weaken.', powerMultiplier: 1.5, armorPenetration: 0.35, targetStatus: { id: 'weakened', turns: 2, chance: 0.5 } },
      1: { description: 'A guaranteed 125% ray that also grants Focused for 2 turns.', powerMultiplier: 1.25, selfStatus: { id: 'focused', turns: 2, chance: 1 } },
      5: { description: 'A 180% rupture that lowers enemy Defense.', powerMultiplier: 1.8, targetDebuff: { stat: 'defense', stages: -1 } },
    },
    assassin: {
      0: { description: 'A 145% strike that ignores 35% defense and has a 70% chance to Bleed.', powerMultiplier: 1.45, armorPenetration: 0.35, targetStatus: { id: 'bleeding', turns: 3, chance: 0.7 } },
      3: { description: 'A quick 110% strike that lowers enemy Speed.', powerMultiplier: 1.1, targetDebuff: { stat: 'speed', stages: -1 } },
      5: { description: 'A 175% finisher with +25 critical chance.', powerMultiplier: 1.75, critBonus: 25 },
    },
    celestial: {
      0: { description: 'A 150% lance that ignores 35% defense and can Expose.', powerMultiplier: 1.5, armorPenetration: 0.35, targetStatus: { id: 'exposed', turns: 2, chance: 0.5 } },
      2: { description: 'Restore 35% maximum HP and gain Defensive for 3 turns.', healFraction: 0.35 },
      5: { description: 'A 180% starfall that lowers enemy Defense and can Stun.', powerMultiplier: 1.8, targetDebuff: { stat: 'defense', stages: -1 }, targetStatus: { id: 'stunned', turns: 1, chance: 0.25 } },
    },
  };
  for (const [index, patch] of Object.entries(masterySignatures[classId])) Object.assign(mastery[Number(index)], patch);

  art.branches.forEach(([branch, first, second], b) => {
    for (let rank = 1; rank <= 3; rank++) {
      const id = `talent_${classId}_${b}_${rank}`;
      const skill: SkillDefinition = { id, name: rank === 1 ? first : rank === 2 ? second : MASTERY_NAMES[classId][b], weaponCategory: 'any', ...(rank === 3 ? mastery[b] : mechanics[b * 2 + rank - 1]) };
      nodes.push({ id, classId, branch, rank: rank as 1 | 2 | 3, level: rank === 1 ? 1 : rank === 2 ? 4 : 9, prerequisite: rank > 1 ? `talent_${classId}_${b}_${rank - 1}` : undefined, skill });
      skills[id] = skill;
    }
  });
  trees[classId] = nodes;
}
export const TALENT_TREES: Readonly<Record<HeroClassId, TalentNode[]>> = trees;
export const TALENT_SKILLS: Readonly<Record<string, SkillDefinition>> = skills;
export function talentNode(cls: HeroClassId, id: string): TalentNode | undefined {
  return TALENT_TREES[cls]?.find(node => node.id === id);
}
