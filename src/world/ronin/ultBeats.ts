// Shared timing + naming of the ten Overdrive ultimates. The hero's pose block (UltPoses), the camera script and the
// effect cues (UltimateDirector) are all functions of the SAME action progress u (0..1), so they stay in sync whatever
// hit-stop or slow-motion does to the clock.

export type UltId = 'iaido' | 'quickdraw' | 'snipe' | 'barrage' | 'blast' | 'slam' | 'reap' | 'whirl' | 'flurry' | 'judge' | 'radiance' | 'daggers' | 'horizon' | 'boxer_roll';

export interface UltDef {
  id: string;
  /** RoninAction name of the pose block */
  action: string;
  /** seconds of simulated time */
  dur: number;
  /** progress of every contact moment (Justice Blast deals damage throughout) */
  impacts: number[];
  name: string;
  tag: string;
}

export const ULT: Record<UltId, UltDef> = {
  boxer_roll: { id: 'boxer_roll', action: 'ult_boxer_roll', dur: 15.5, impacts: [.63], name: 'Dempsey Fake-Out', tag: 'Bisaya Boxer · Overdrive' },
  horizon: { id: 'horizon', action: 'ult_horizon', dur: 13, impacts: [.64, .69, .74, .79, .84], name: 'Horizon Spear', tag: 'Cavalier · Overdrive' },
  daggers: { id: 'daggers', action: 'ult_daggers', dur: 12, impacts: [0.78, 0.84], name: 'Veil of Twin Fangs', tag: 'Assassin · Overdrive' },
  radiance: { id: 'radiance', action: 'ult_radiance', dur: 14, impacts: [0.60, 0.63, 0.66, 0.69, 0.72, 0.75, 0.78, 0.81, 0.84], name: 'Justice Blast', tag: 'Celestial · Overdrive' },
  iaido: { id: 'iaido', action: 'ult_iaido', dur: 6.2, impacts: [0.42, 0.87], name: 'Moonlit Draw', tag: 'Iai · Overdrive' },
  quickdraw: { id: 'quickdraw', action: 'ult_quickdraw', dur: 5.2, impacts: [0.43, 0.49, 0.55, 0.61, 0.67, 0.73], name: 'Dead Man\'s Fan', tag: 'Gunslinger · Overdrive' },
  snipe: { id: 'snipe', action: 'ult_snipe', dur: 6.6, impacts: [0.705], name: 'Deadeye Execution', tag: 'Marksman · Overdrive' },
  barrage: { id: 'barrage', action: 'ult_barrage', dur: 5.0, impacts: [0.38, 0.43, 0.48, 0.53, 0.58, 0.63, 0.68, 0.73, 0.78], name: 'Hailstorm', tag: 'Suppression · Overdrive' },
  blast: { id: 'blast', action: 'ult_blast', dur: 5.2, impacts: [0.56, 0.7], name: 'Wrath Cannon', tag: 'Heavy Ordnance · Overdrive' },
  slam: { id: 'slam', action: 'ult_slam', dur: 5.4, impacts: [0.63], name: 'Cataclysm', tag: 'Executioner · Overdrive' },
  reap: { id: 'reap', action: 'ult_reap', dur: 5.6, impacts: [0.5, 0.58, 0.74], name: 'Soul Harvest', tag: 'Reaper · Overdrive' },
  whirl: { id: 'whirl', action: 'ult_whirl', dur: 5.0, impacts: [0.66, 0.7], name: 'Tempest Crown', tag: 'Polearm · Overdrive' },
  flurry: { id: 'flurry', action: 'ult_flurry', dur: 4.8, impacts: [0.3, 0.38, 0.46, 0.54, 0.62, 0.7, 0.8], name: 'Phantom Flurry', tag: 'Twin Blade · Overdrive' },
  judge: { id: 'judge', action: 'ult_judge', dur: 5.4, impacts: [0.6], name: 'Heaven\'s Verdict', tag: 'Knight · Overdrive' },
};

/** which ultimate a weapon performs */
export function ultFor(subType: string, category: string, heroClass?: string): UltId {
  if (heroClass === 'boxer' && subType === 'Gauntlet') return 'boxer_roll';
  if (heroClass === 'cavalier' && subType === 'Spear') return 'horizon';
  if (heroClass === 'assassin' && (subType === 'Wraith Blades' || subType === 'Dual Blades')) return 'daggers';
  switch (subType) {
    case 'Katana':
      return 'iaido';
    case 'Longsword':
      return 'judge';
    case 'Short Sword':
      return 'flurry';
    case 'Dual Blades':
    case 'Wraith Blades':
      return 'flurry';
    case 'Heavy Blade':
      return 'slam';
    case 'Aether Scythe':
      return 'reap';
    case 'Halberd':
    case 'Twinblade':
    case 'Spear':
      return 'whirl';
    case 'Gauntlet':
      return 'flurry';
    case 'Bow':
      return 'snipe';
    case 'Staff':
      return 'blast';
    case 'Light':
      return 'radiance';
    case 'Pistol':
    case 'Revolver':
      return 'quickdraw';
    case 'Sniper Rifle':
    case 'Rail-Arbalest':
      return 'snipe';
    case 'Assault Rifle':
    case 'Gatling Carbine':
      return 'barrage';
    case 'Shotgun':
    case 'Plasma Cannon':
      return 'blast';
    default:
      return category === 'firearm' ? 'barrage' : 'iaido';
  }
}
