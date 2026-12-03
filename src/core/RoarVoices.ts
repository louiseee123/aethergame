// Voices of the big things: every monster, creature Sovereign and boss cry is a harmonic-rich carrier pushed through two moving
// formants (the "mouth"), with growl (amplitude roughness), vibrato, grit and breath. Pure data; SoundManager.voice() renders it.

export type Extra = 'clicks' | 'screech' | 'bubbles' | 'creak' | 'hiss' | 'inhale' | 'grind' | 'crackle';

export interface Voice {
  /** base pitch (Hz) and pitch multipliers at the start / 28% / end of the cry */
  f0: number;
  contour: [number, number, number];
  dur: number;
  attack: number;
  /** detuned saw layers and the cents between them */
  layers: number;
  spread: number;
  /** the two formants (Hz): at the start and at the open-jaw peak */
  f1: [number, number];
  f2: [number, number];
  q: number;
  /** vibrato: rate (Hz), depth (fraction of f0) */
  vib?: [number, number];
  /** growl: rate (Hz), depth 0..1 */
  growl?: [number, number];
  /** distortion 0..1, breath noise 0..1 (and its band), sub-octave level */
  grit: number;
  breath: number;
  breathF?: [number, number];
  sub: number;
  vol: number;
  /** start offset (s): a second head answering the first, a screech after the roar */
  at?: number;
  extra?: Extra;
}

export const MONSTER_VOICES: Record<string, Voice[]> = {
  // 0 an old oak that woke up: a long wooden groan with grinding gears under it
  gearbark: [
    { f0: 74, contour: [0.8, 1.15, 0.58], dur: 2.1, attack: 0.28, layers: 3, spread: 38, f1: [300, 520], f2: [800, 1250], q: 5, vib: [4.2, 0.03], growl: [32, 0.55], grit: 0.45, breath: 0.25, breathF: [250, 700], sub: 0.6, vol: 1, extra: 'creak' },
  ],
  // 1 a hissing, clicking queen
  scorpion: [
    { f0: 215, contour: [1, 1.38, 0.78], dur: 1.35, attack: 0.05, layers: 2, spread: 55, f1: [800, 1500], f2: [2400, 3200], q: 7, vib: [11, 0.05], growl: [62, 0.7], grit: 0.7, breath: 0.6, breathF: [2500, 5200], sub: 0.2, vol: 0.85, extra: 'clicks' },
  ],
  // 2 a glacier cracking open: deep, long, wind in its throat
  wyrm: [
    { f0: 60, contour: [0.9, 1.28, 0.52], dur: 2.5, attack: 0.38, layers: 3, spread: 22, f1: [350, 800], f2: [1100, 1700], q: 4, vib: [2.6, 0.035], growl: [22, 0.4], grit: 0.35, breath: 0.6, breathF: [1800, 4200], sub: 0.7, vol: 1.05, extra: 'hiss' },
  ],
  // 3 a furnace with a throat: raspy, crackling
  drake: [
    { f0: 88, contour: [1.1, 1.32, 0.7], dur: 1.95, attack: 0.12, layers: 3, spread: 42, f1: [450, 900], f2: [1300, 2000], q: 5, vib: [6, 0.04], growl: [48, 0.66], grit: 0.85, breath: 0.5, breathF: [900, 3000], sub: 0.5, vol: 1.05, extra: 'crackle' },
  ],
  // 4 three heads, three voices, one after the other
  hydra: [
    { f0: 96, contour: [1, 1.3, 0.7], dur: 1.6, attack: 0.1, layers: 3, spread: 30, f1: [420, 780], f2: [1200, 1800], q: 5, growl: [30, 0.5], grit: 0.55, breath: 0.35, breathF: [500, 1800], sub: 0.4, vol: 0.85, extra: 'bubbles' },
    { f0: 128, contour: [1, 1.25, 0.8], dur: 1.4, attack: 0.1, layers: 2, spread: 40, f1: [520, 900], f2: [1500, 2100], q: 6, growl: [38, 0.6], grit: 0.6, breath: 0.3, sub: 0.25, vol: 0.7, at: 0.16 },
    { f0: 76, contour: [1, 1.35, 0.66], dur: 1.8, attack: 0.14, layers: 3, spread: 26, f1: [380, 700], f2: [1000, 1500], q: 5, growl: [26, 0.5], grit: 0.55, breath: 0.35, sub: 0.5, vol: 0.85, at: 0.34 },
  ],
  // 5 a glass shriek
  wyvern: [
    { f0: 520, contour: [0.7, 1.55, 0.9], dur: 1.5, attack: 0.04, layers: 2, spread: 30, f1: [900, 1700], f2: [2600, 3600], q: 8, vib: [9, 0.06], growl: [70, 0.35], grit: 0.4, breath: 0.3, breathF: [3000, 6200], sub: 0.15, vol: 0.7, extra: 'screech' },
    { f0: 130, contour: [1, 1.2, 0.7], dur: 1.2, attack: 0.08, layers: 2, spread: 30, f1: [600, 900], f2: [1500, 2200], q: 5, growl: [40, 0.5], grit: 0.5, breath: 0.25, sub: 0.4, vol: 0.6, at: 0.5 },
  ],
  // 6 a man-sized bellow, ten times larger
  oni: [
    { f0: 68, contour: [1, 1.38, 0.78], dur: 2.1, attack: 0.1, layers: 3, spread: 18, f1: [650, 760], f2: [1050, 1260], q: 7, vib: [5.2, 0.025], growl: [18, 0.35], grit: 0.5, breath: 0.3, breathF: [400, 1600], sub: 0.7, vol: 1.1 },
  ],
  // 7 a whale-song from the deep, bubbling
  kraken: [
    { f0: 37, contour: [1, 1.9, 0.7], dur: 3.1, attack: 0.55, layers: 2, spread: 12, f1: [200, 300], f2: [500, 820], q: 4, vib: [1.6, 0.06], growl: [9, 0.3], grit: 0.25, breath: 0.45, breathF: [150, 650], sub: 0.9, vol: 1.2, extra: 'bubbles' },
  ],
  // 8 a lion's roar, then an eagle's scream
  griffin: [
    { f0: 118, contour: [1, 1.22, 0.7], dur: 1.45, attack: 0.08, layers: 3, spread: 30, f1: [600, 950], f2: [1200, 1800], q: 5, growl: [40, 0.62], grit: 0.62, breath: 0.35, breathF: [500, 1800], sub: 0.5, vol: 1 },
    { f0: 1250, contour: [0.8, 1.6, 1.15], dur: 1.0, attack: 0.03, layers: 2, spread: 20, f1: [1800, 2600], f2: [3200, 4200], q: 9, vib: [12, 0.05], grit: 0.2, breath: 0.2, breathF: [3500, 7000], sub: 0, vol: 0.5, at: 0.55, extra: 'screech' },
  ],
  // 9 a drone from under the world: dissonant, it inhales first
  voidmaw: [
    { f0: 33, contour: [1, 1.12, 0.5], dur: 3.1, attack: 0.65, layers: 4, spread: 90, f1: [250, 400], f2: [700, 1100], q: 3, vib: [0.8, 0.08], growl: [13, 0.5], grit: 0.9, breath: 0.5, breathF: [100, 2000], sub: 1, vol: 1.2, at: 0.55, extra: 'inhale' },
  ],
};

/** Sovereign battle cries (by creature kind; 'human' for the armoured ones) */
export const BOSS_VOICES: Record<string, Voice[]> = {
  skeleton: [{ f0: 190, contour: [1, 1.42, 0.9], dur: 1.35, attack: 0.05, layers: 2, spread: 48, f1: [700, 1250], f2: [1800, 2700], q: 8, vib: [9, 0.05], growl: [55, 0.5], grit: 0.55, breath: 0.55, breathF: [2000, 5000], sub: 0.15, vol: 0.9, extra: 'clicks' }],
  golem: [{ f0: 50, contour: [1, 1.12, 0.7], dur: 2.0, attack: 0.2, layers: 3, spread: 24, f1: [250, 420], f2: [600, 920], q: 3, growl: [14, 0.6], grit: 0.6, breath: 0.4, breathF: [120, 500], sub: 0.9, vol: 1.15, extra: 'grind' }],
  frog: [{ f0: 105, contour: [0.9, 1.2, 0.6], dur: 1.5, attack: 0.07, layers: 2, spread: 30, f1: [350, 620], f2: [900, 1400], q: 6, growl: [26, 0.9], grit: 0.5, breath: 0.35, breathF: [300, 1200], sub: 0.6, vol: 1, extra: 'bubbles' }],
  shark: [{ f0: 84, contour: [1, 1.26, 0.68], dur: 1.7, attack: 0.1, layers: 3, spread: 32, f1: [500, 850], f2: [1500, 2200], q: 5, vib: [5, 0.03], growl: [34, 0.55], grit: 0.6, breath: 0.45, breathF: [600, 2400], sub: 0.5, vol: 1, extra: 'bubbles' }],
  human: [{ f0: 112, contour: [1, 1.3, 0.8], dur: 1.1, attack: 0.05, layers: 2, spread: 14, f1: [600, 800], f2: [1000, 1350], q: 7, vib: [6, 0.03], growl: [20, 0.25], grit: 0.35, breath: 0.25, breathF: [500, 2000], sub: 0.4, vol: 0.85 }],
};

/** footfalls: pitch of the thud, its length, level, plus the texture on top (tick = a bandpassed click: Hz, count) */
export interface StepVoice {
  f: number;
  dur: number;
  vol: number;
  tick?: [number, number];
  slap?: boolean;
  clank?: number;
}
export const STEP_VOICES: Record<string, StepVoice> = {
  gearbark: { f: 72, dur: 0.4, vol: 0.5, tick: [380, 1], clank: 310 },
  scorpion: { f: 130, dur: 0.16, vol: 0.28, tick: [2600, 4] },
  wyrm: { f: 50, dur: 0.3, vol: 0.32, slap: true },
  drake: { f: 62, dur: 0.4, vol: 0.5, tick: [1700, 2] },
  hydra: { f: 70, dur: 0.34, vol: 0.45, slap: true },
  wyvern: { f: 92, dur: 0.26, vol: 0.34, tick: [2200, 2] },
  oni: { f: 58, dur: 0.46, vol: 0.55, clank: 420 },
  kraken: { f: 48, dur: 0.5, vol: 0.5, slap: true },
  griffin: { f: 84, dur: 0.3, vol: 0.4, tick: [2000, 3] },
  voidmaw: { f: 40, dur: 0.5, vol: 0.42 },
};
