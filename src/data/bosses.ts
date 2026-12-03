// What makes each island Sovereign fight (and look) differently: signature moves live in bossSkills.ts, the rest is here.
import type { StatBuffKey } from '../core/types';

export interface BossPassive {
  name: string;
  note: string;
  playerStages?: Partial<Record<StatBuffKey, number>>;
  enemyStages?: Partial<Record<StatBuffKey, number>>;
  /** chance to avoid one of the player's hits */
  evade?: number;
  /** % of max HP healed at the end of every round */
  regenPct?: number;
  /** chance per round to leave the player bleeding (poison) */
  toxin?: number;
  /** % of the player's max HP lost every round */
  burn?: number;
  /** multiplier on the enemy turn parry window */
  parryScale?: number;
  /** damage taken multiplier while in phase 1 */
  damageMult?: number;
}

export interface BossProfile {
  skills: string[];
  /** replaces Clockwork Overdrive as the "below 65% HP" big move */
  signature: string;
  passive: BossPassive;
  look: { build?: number; female?: boolean; hair?: number; scale?: number; creature?: 'skeleton' | 'golem' | 'frog' | 'shark'; pal?: string };
  aura: number;
  defeat: string;
  /** extra effects when phase II begins */
  p2?: { heal?: number; playerDebuff?: [StatBuffKey, number]; selfStage?: [StatBuffKey, number] };
}

export const BOSSES: BossProfile[] = [
  {
    skills: ['vane_gavel', 'vane_overwind', 'vane_cogshot'],
    signature: 'aether_overdrive',
    passive: { name: 'Overwound', note: 'Acts faster', enemyStages: { speed: 1 } },
    look: { build: 1.2 },
    aura: 0xd4a338,
    defeat: 'The spring... unwinds. Tick. Tock. Done.',
    p2: { playerDebuff: ['speed', -1] },
  },
  {
    skills: ['khafre_sandstorm', 'khafre_scarabs', 'khafre_solar'],
    signature: 'khafre_eclipse',
    passive: { name: "Sun's Blessing", note: 'Heals each round', regenPct: 0.025 },
    look: { build: 1.1, creature: 'golem', pal: 'sand', scale: 1.62 },
    aura: 0xffd23a,
    defeat: 'The sun... sets on Khafre at last.',
    p2: { heal: 0.08 },
  },
  {
    skills: ['bor_broadside', 'bor_freeze', 'bor_irontide'],
    signature: 'bor_blizzard',
    passive: { name: 'Frozen Deck', note: 'You start slowed', playerStages: { speed: -1 } },
    look: { female: true, build: 1.05, hair: 0xdbeafe, creature: 'shark', pal: 'reef', scale: 1.66 },
    aura: 0x7ad4ff,
    defeat: 'The tide... turns... without me.',
    p2: { playerDebuff: ['accuracy', -1] },
  },
  {
    skills: ['ign_molten', 'ign_slag', 'ign_stoke'],
    signature: 'ign_meltdown',
    passive: { name: 'Burning Aura', note: 'You burn each round', burn: 0.03 },
    look: { build: 1.45, creature: 'golem', pal: 'magma', scale: 1.7 },
    aura: 0xff6a1a,
    defeat: 'The forge... goes cold.',
  },
  {
    skills: ['syl_venom', 'syl_draught', 'syl_transmute'],
    signature: 'syl_catalyst',
    passive: { name: 'Toxic Cloud', note: 'Poison clings to you', toxin: 0.35 },
    look: { build: 0.9, creature: 'frog', pal: 'bog', scale: 1.55 },
    aura: 0x9dff9a,
    defeat: 'My greatest experiment... ends.',
    p2: { heal: 0.1 },
  },
  {
    skills: ['zep_skyfall', 'zep_gale', 'zep_spear'],
    signature: 'zep_tempest',
    passive: { name: 'Wind Veil', note: 'Dodges 1 in 5 hits', evade: 0.2 },
    look: { female: true, build: 0.95, hair: 0xe879f9 },
    aura: 0xe0b8ff,
    defeat: 'The wind... carries me home.',
  },
  {
    skills: ['mus_iaido', 'mus_heron', 'mus_petals'],
    signature: 'mus_ten',
    passive: { name: "Saint's Eye", note: 'Parry window shrinks', parryScale: 0.74 },
    look: { build: 1.0, hair: 0x1a1512, creature: 'skeleton', pal: 'crimson', scale: 1.58 },
    aura: 0xffb8d0,
    defeat: 'A fine cut. Finally.',
  },
  {
    skills: ['nau_lash', 'nau_tidestop', 'nau_rewind'],
    signature: 'nau_deluge',
    passive: { name: 'Time Dilation', note: 'Starts hasted', enemyStages: { speed: 1 } },
    look: { build: 1.1, creature: 'frog', pal: 'pearl', scale: 1.55 },
    aura: 0x9ff0ff,
    defeat: 'Time... resumes.',
    p2: { playerDebuff: ['speed', -1] },
  },
  {
    skills: ['aur_smite', 'aur_aegis', 'aur_lance'],
    signature: 'aur_ascend',
    passive: { name: 'Radiant Barrier', note: 'Takes 15% less damage', damageMult: 0.85 },
    look: { build: 1.15 },
    aura: 0xffd23a,
    defeat: 'I was only... a man.',
    p2: { heal: 0.1 },
  },
  {
    skills: ['aeon_timestop', 'aeon_rewind', 'aeon_voidcut'],
    signature: 'aeon_horizon',
    passive: { name: 'Temporal Echo', note: 'Hasted, slowly heals', enemyStages: { speed: 1 }, regenPct: 0.015 },
    look: { build: 1.3, creature: 'skeleton', pal: 'void', scale: 1.7 },
    aura: 0xe879f9,
    defeat: 'Time... finally... ends.',
    p2: { playerDebuff: ['defense', -1] },
  },
];
