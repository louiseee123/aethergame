// Signature moves of the ten island Sovereigns. They are merged into SKILLS_DB (see skills.ts) and handed to each boss
// through EnemyDefinition.extraSkillIds, so the normal turn engine, telegraphs and parry window handle them.
import type { SkillDefinition, StatBuffKey, StatusEffectId } from '../core/types';

type Anim = SkillDefinition['animationType'];
type St = [StatusEffectId, number, number];

export interface Opts {
  desc: string;
  pow?: number;
  acc?: number;
  prio?: number;
  crit?: number;
  cd?: number;
  pen?: number;
  tStatus?: St;
  sStatus?: St;
  sBuff?: [StatBuffKey, number];
  tDebuff?: [StatBuffKey, number];
  heal?: number;
  counter?: boolean;
}

export function sk(id: string, name: string, anim: Anim, o: Opts): SkillDefinition {
  return {
    id,
    name,
    description: o.desc,
    weaponCategory: 'any',
    powerMultiplier: o.pow ?? 0,
    accuracy: o.acc ?? 90,
    priority: o.prio ?? 0,
    critBonus: o.crit ?? 0,
    armorPenetration: o.pen,
    isCounterStance: o.counter,
    cooldown: o.cd ?? 2,
    targetStatus: o.tStatus ? { id: o.tStatus[0], turns: o.tStatus[1], chance: o.tStatus[2] } : undefined,
    selfStatus: o.sStatus ? { id: o.sStatus[0], turns: o.sStatus[1], chance: o.sStatus[2] } : undefined,
    selfBuff: o.sBuff ? { stat: o.sBuff[0], stages: o.sBuff[1] } : undefined,
    targetDebuff: o.tDebuff ? { stat: o.tDebuff[0], stages: o.tDebuff[1] } : undefined,
    healFraction: o.heal,
    animationType: anim,
  };
}

const list: SkillDefinition[] = [
  // 0 ------------------------------------------------------------------------------ Inquisitor Vane (clockwork)
  sk('vane_gavel', 'Gavel of Judgement', 'heavy_slash', { desc: 'Crushing clockwork verdict.', pow: 1.6, acc: 85, prio: -1, cd: 3, tStatus: ['exposed', 2, 0.5] }),
  sk('vane_overwind', 'Overwind', 'buff', { desc: 'Winds the mainspring tight.', sBuff: ['attack', 1], sStatus: ['focused', 3, 1], cd: 4 }),
  sk('vane_cogshot', 'Cog Volley', 'rapid_shoot', { desc: 'A spray of brass cogs.', pow: 0.9, acc: 92, cd: 1, tDebuff: ['speed', -1] }),
  // 1 ------------------------------------------------------------------------------ Sun-Pharaoh Khafre-IX
  sk('khafre_sandstorm', 'Sandstorm', 'spin_slash', { desc: 'Blinding sand.', pow: 1.0, acc: 100, cd: 3, tDebuff: ['accuracy', -2], tStatus: ['weakened', 2, 0.4] }),
  sk('khafre_scarabs', 'Scarab Swarm', 'thrust', { desc: 'Biting scarabs.', pow: 0.95, cd: 2, tStatus: ['bleeding', 3, 0.85] }),
  sk('khafre_solar', 'Solar Flare', 'heavy_slash', { desc: 'A blast of the noon sun.', pow: 1.7, acc: 80, crit: 20, cd: 3, tStatus: ['stunned', 1, 0.25] }),
  sk('khafre_eclipse', 'Eclipse', 'heavy_slash', { desc: 'The sun goes dark.', pow: 1.5, cd: 4, sBuff: ['attack', 1], tStatus: ['exposed', 3, 1] }),
  // 2 ------------------------------------------------------------------------------ Grand Admiral Borealis
  sk('bor_broadside', 'Frostbite Broadside', 'rapid_shoot', { desc: 'Ice shot from the deck guns.', pow: 1.0, cd: 2, tDebuff: ['speed', -1], tStatus: ['weakened', 2, 0.45] }),
  sk('bor_freeze', 'Flash Freeze', 'thrust', { desc: 'Freezes the target in place.', pow: 0.8, acc: 85, cd: 4, tStatus: ['stunned', 1, 0.55] }),
  sk('bor_irontide', 'Iron Tide', 'buff', { desc: 'Braces the hull.', sBuff: ['defense', 1], heal: 0.08, cd: 4 }),
  sk('bor_blizzard', 'Blizzard Salvo', 'fan_fire', { desc: 'A full blizzard barrage.', pow: 1.6, acc: 90, cd: 4, tDebuff: ['accuracy', -1], tStatus: ['stunned', 1, 0.3] }),
  // 3 ------------------------------------------------------------------------------ Forge-Tyrant Ignis Vulcan
  sk('ign_molten', 'Molten Strike', 'heavy_slash', { desc: 'A hammer blow of liquid fire.', pow: 1.8, acc: 80, prio: -1, cd: 3, tStatus: ['bleeding', 3, 0.7] }),
  sk('ign_slag', 'Slag Wave', 'spin_slash', { desc: 'Molten slag sprays out.', pow: 1.1, cd: 2, tStatus: ['bleeding', 2, 0.6], tDebuff: ['defense', -1] }),
  sk('ign_stoke', 'Stoke the Forge', 'buff', { desc: 'Roars the furnace to life.', sBuff: ['attack', 1], sStatus: ['focused', 3, 1], cd: 4 }),
  sk('ign_meltdown', 'Meltdown', 'heavy_slash', { desc: 'The forge goes critical.', pow: 2.0, acc: 85, crit: 15, cd: 5, sBuff: ['speed', 1], tStatus: ['bleeding', 3, 1] }),
  // 4 ------------------------------------------------------------------------------ Arch-Alchemist Sylvanus
  sk('syl_venom', 'Venom Flask', 'snipe', { desc: 'A lobbed flask of poison.', pow: 0.9, acc: 95, cd: 2, tStatus: ['bleeding', 4, 0.9] }),
  sk('syl_draught', 'Restorative Draught', 'buff', { desc: 'Drinks a restorative brew.', heal: 0.18, sBuff: ['defense', 1], cd: 4 }),
  sk('syl_transmute', 'Transmutation', 'thrust', { desc: 'Saps strength.', pow: 0.8, cd: 4, tDebuff: ['attack', -1], tStatus: ['weakened', 3, 1], sBuff: ['defense', 1] }),
  sk('syl_catalyst', 'Catalyst Burst', 'fan_fire', { desc: 'Everything ignites at once.', pow: 1.5, cd: 4, tStatus: ['bleeding', 3, 1] }),
  // 5 ------------------------------------------------------------------------------ Valkyrie-Prime Zephyra
  sk('zep_skyfall', 'Skyfall Dive', 'jump_slash', { desc: 'Plunges from the clouds.', pow: 1.5, acc: 88, prio: 1, crit: 15, cd: 3 }),
  sk('zep_gale', 'Gale Step', 'buff', { desc: 'Rides the wind.', sBuff: ['speed', 2], sStatus: ['defensive', 2, 1], cd: 4 }),
  sk('zep_spear', 'Storm Spear', 'thrust', { desc: 'A lightning-quick thrust.', pow: 1.2, acc: 95, cd: 1, tDebuff: ['speed', -1] }),
  sk('zep_tempest', 'Tempest Wings', 'spin_slash', { desc: 'Wings whip into a gale.', pow: 1.7, cd: 4, sBuff: ['speed', 1], tStatus: ['stunned', 1, 0.35] }),
  // 6 ------------------------------------------------------------------------------ Sword-Saint Musashi Kurogane
  sk('mus_iaido', 'Iaido: Severed Horizon', 'slash', { desc: 'A draw too fast to see.', pow: 1.4, acc: 95, prio: 1, crit: 35, cd: 3 }),
  sk('mus_heron', 'Heron Stance', 'stance', { desc: 'Waits for the opening.', counter: true, cd: 3 }),
  sk('mus_petals', 'Petal Storm', 'spin_slash', { desc: 'Blades like falling petals.', pow: 1.0, cd: 2, tStatus: ['bleeding', 3, 0.75] }),
  sk('mus_ten', 'Ten Thousand Cuts', 'slash', { desc: 'The final technique.', pow: 2.0, acc: 90, crit: 25, cd: 5, tStatus: ['bleeding', 3, 1] }),
  // 7 ------------------------------------------------------------------------------ Archon Nautilus-VII
  sk('nau_lash', 'Tentacle Lash', 'spin_slash', { desc: 'Brass tentacles whip out.', pow: 1.1, acc: 92, cd: 2, tDebuff: ['speed', -1] }),
  sk('nau_tidestop', 'Tidal Stop', 'thrust', { desc: 'Time halts for a heartbeat.', pow: 0.7, acc: 80, cd: 4, tStatus: ['stunned', 1, 0.7] }),
  sk('nau_rewind', 'Rewind the Hour', 'buff', { desc: 'Turns back the clock.', heal: 0.15, sBuff: ['speed', 1], cd: 5 }),
  sk('nau_deluge', 'Deluge', 'fan_fire', { desc: 'A wall of water.', pow: 1.6, cd: 4, tStatus: ['exposed', 3, 0.8] }),
  // 8 ------------------------------------------------------------------------------ Seraph-General Aurelius
  sk('aur_smite', 'Smite', 'heavy_slash', { desc: 'Judgement from above.', pow: 1.7, acc: 85, cd: 3, tStatus: ['exposed', 2, 0.6] }),
  sk('aur_aegis', 'Aegis of Dawn', 'buff', { desc: 'A shield of light.', sStatus: ['defensive', 3, 1], heal: 0.1, cd: 4 }),
  sk('aur_lance', 'Lance of Light', 'thrust', { desc: 'Pierces any armour.', pow: 1.2, acc: 100, pen: 0.5, cd: 2 }),
  sk('aur_ascend', 'Divine Ascension', 'heavy_slash', { desc: 'Rises in blinding glory.', pow: 1.8, cd: 5, sBuff: ['attack', 1], heal: 0.12, tStatus: ['weakened', 3, 1] }),
  // 9 ------------------------------------------------------------------------------ Chronos-Emperor Aeon
  sk('aeon_timestop', 'Time Stop', 'thrust', { desc: 'The world freezes.', pow: 0.9, acc: 100, cd: 4, tStatus: ['stunned', 1, 0.8] }),
  sk('aeon_rewind', 'Rewind', 'buff', { desc: 'Undoes the last wound.', heal: 0.14, sStatus: ['focused', 2, 1], cd: 5 }),
  sk('aeon_voidcut', 'Void Cut', 'slash', { desc: 'Cuts through everything.', pow: 1.5, acc: 92, pen: 0.4, crit: 20, cd: 2 }),
  sk('aeon_horizon', 'Event Horizon', 'spin_slash', { desc: 'Collapses space around you.', pow: 2.1, cd: 5, sBuff: ['attack', 1], tDebuff: ['defense', -1], tStatus: ['exposed', 3, 1] }),
];

export const BOSS_SKILLS: Record<string, SkillDefinition> = Object.fromEntries(list.map((s) => [s.id, s]));
