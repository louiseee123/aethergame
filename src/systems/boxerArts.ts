/** Boxing-only choreography and voice choices. Existing skill power, status and cooldowns remain unchanged. */
export type BoxerStrike = 'boxer_jab' | 'boxer_cross' | 'boxer_hook' | 'boxer_body' | 'boxer_combo' | 'boxer_flurry';
type ArtVoice = 'jab' | 'cross' | 'barrage' | 'counter' | 'guard' | 'step' | 'body' | 'heart';
export interface BoxerArt { strike?: BoxerStrike; voice: ArtVoice; pose?: 'boxer_guard' | 'boxer_step'; }

const talentArts: BoxerArt[][] = [
  [{strike:'boxer_jab',voice:'jab'}, {strike:'boxer_combo',voice:'cross'}, {strike:'boxer_flurry',voice:'barrage'}],
  [{voice:'counter',pose:'boxer_guard'}, {strike:'boxer_cross',voice:'cross'}, {strike:'boxer_cross',voice:'counter'}],
  [{voice:'guard',pose:'boxer_guard'}, {voice:'heart',pose:'boxer_guard'}, {voice:'heart',pose:'boxer_guard'}],
  [{voice:'step',pose:'boxer_step'}, {strike:'boxer_hook',voice:'step'}, {strike:'boxer_jab',voice:'step'}],
  [{strike:'boxer_body',voice:'body'}, {strike:'boxer_flurry',voice:'barrage'}, {strike:'boxer_flurry',voice:'body'}],
  [{voice:'heart',pose:'boxer_guard'}, {strike:'boxer_hook',voice:'heart'}, {strike:'boxer_cross',voice:'heart'}],
];
const weaponArts: Record<string, BoxerArt> = {
  spirit_jab: {strike:'boxer_jab',voice:'jab'},
  rift_cross: {strike:'boxer_cross',voice:'cross'},
  shatter_palm: {strike:'boxer_hook',voice:'cross'},
  phantom_barrage: {strike:'boxer_flurry',voice:'barrage'},
  wraithstep: {strike:'boxer_hook',voice:'step'},
  ward_stance: {voice:'guard',pose:'boxer_guard'},
};

export function boxerArt(heroClass: string | undefined, weaponSubType: string, skillId?: string): BoxerArt | undefined {
  if (heroClass !== 'boxer' || weaponSubType !== 'Gauntlet' || !skillId) return undefined;
  const m = /^talent_boxer_([0-5])_([1-3])$/.exec(skillId);
  return m ? talentArts[Number(m[1])][Number(m[2]) - 1] : weaponArts[skillId];
}
