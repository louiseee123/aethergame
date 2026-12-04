// One theme per Sovereign: the music that plays while the island's key-bearer (and its colossus) fights.
// The engine (core/MusicEngine) renders these with its own synthesised instruments; nothing here is audio.
//
// How a theme is written:
//   root    tonic as a MIDI note (the register the bass riff is written in)
//   scale   the notes the riff and the lead are written in (semitones from the tonic); a degree number counts up the scale
//   steps   eighth-note steps per bar: 8 = 4/4, 10 = 5/4, 12 = 6/8, 14 = 7/8
//   kick / snare / hat / tom / metal   drum patterns, one character per step: x = accent, o = soft, . = rest (| starts a bar)
//   riff    the bass riff, one string per bar, one token per step. A token is a scale degree (0-9, a-f), `.` rests,
//           `^` / `_` moves it an octave up / down, `#` / `&` sharpens / flattens it. A note lasts until the next token.
//   lead    the motif (second half of the loop, and all of phase II), written the same way
//   chords  one chord per bar (semitones from the tonic) for the pad / choir
//   color   the instrument colours of the fight (clockwork ticks, a ship's bell, an anvil ...)
//   leadOct how many octaves above `root` the lead is written (default 1)
export type BossColor = 'clockwork' | 'sand' | 'sea' | 'forge' | 'bog' | 'storm' | 'blade' | 'deep' | 'radiant' | 'time';

export interface BossTheme {
  name: string;
  root: number;
  scale: number[];
  bpm: number;
  steps: number;
  bars: number;
  kick: string;
  snare: string;
  hat: string;
  tom: string;
  metal: string;
  riff: string[];
  lead: string[];
  chords: number[][];
  color: BossColor;
  leadOct?: number;
  /** 0..0.3: how far the off-beat eighths are delayed (a lurching shuffle) */
  swing?: number;
}

export const BOSS_THEMES: BossTheme[] = [
  // 0 High Inquisitor Vane: the Foundry: D phrygian, piston-and-anvil 4/4
  {
    name: 'The Foundry Cog',
    root: 38,
    scale: [0, 1, 3, 5, 7, 8, 10],
    bpm: 104,
    steps: 8,
    bars: 8,
    kick: 'x..x..x.|x..x..x.|x..x..x.|x..x.x..|x..x..x.|x..x..x.|x..x..x.|x.x.x.xx',
    snare: '....x...|....x...|....x...|....x...|....x...|....x...|....x...|....x.xx',
    hat: 'x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.xxxx',
    tom: 'x.......|x.....o.|x.......|x.....o.|x.......|x.....o.|x.......|o.o.o.o.',
    metal: '..x...x.|..x...x.|..x...x.|..x...x.|..x...x.|..x...x.|..x...x.|..x.x.xx',
    riff: ['0 . 0 1 . 0 3 1', '0 . 0 1 . 0 4 3', '0 . 0 1 . 0 3 1', '0 . 0 1 . 5 4 3', '0 . 0 1 . 0 3 1', '0 . 0 1 . 0 4 3', '5 . 5 4 . 3 1 .', '0 . 1 . 0 . . .'],
    lead: ['4 . . 5 4 . 3 .', '4 . . 6 5 . 4 .', '7 . . 6 5 . 4 .', '3 . 1 . 0 . . .', '7 . . 8 7 . 5 .', '7 . . 9 8 . 7 .', '10 . . 9 8 . 7 .', '6 . 5 . 4 . . .'],
    chords: [[0, 3, 7], [1, 5, 8], [0, 3, 7], [1, 5, 8], [0, 3, 7], [1, 5, 8], [8, 12, 15], [0, 7, 12]],
    color: 'clockwork',
  },
  // 1 Sun-Pharaoh Khafre-IX: the Solar Throne: C# phrygian dominant over a 3-3-2 caravan drum
  {
    name: 'Solar Throne',
    root: 37,
    scale: [0, 1, 4, 5, 7, 8, 10],
    bpm: 96,
    steps: 8,
    bars: 8,
    kick: 'x...x..x|x...x..x|x...x..x|x...x.x.|x...x..x|x...x..x|x...x..x|x.x.x.x.',
    snare: '....x...|....x...|....x...|....x...|....x...|....x...|....x...|....xxxx',
    hat: '..x...x.|..x...x.|..x...x.|..x...x.|..x...x.|..x...x.|..x...x.|..x.x.x.',
    tom: 'x..x..x.|x..x..x.|x..x..x.|x..x..x.|x..x..x.|x..x..x.|x..x..x.|x.x.x.x.',
    metal: '........|........|........|........|........|........|........|........',
    riff: ['0 . 1 . 0 . 4 .', '0 . 1 . 3 . 1 .', '0 . 1 . 0 . 4 .', '5 . 4 . 3 . 1 .', '0 . 1 . 0 . 4 .', '0 . 1 . 3 . 1 .', '4 . 3 . 1 . 0 .', '1 . 0 . . . . .'],
    lead: ['4 . 5 4 . 3 1 .', '3 . 4 3 . 1 0 .', '4 . 5 4 . 3 1 .', '5 . 6 5 . 4 3 .', '7 . 8 7 . 5 4 .', '6 . 7 6 . 4 3 .', '5 . 4 . 3 . 1 .', '0 . . . . . . .'],
    chords: [[0, 4, 7], [1, 5, 8], [0, 4, 7], [1, 5, 8], [0, 4, 7], [1, 5, 8], [8, 12, 15], [0, 4, 7]],
    color: 'sand',
  },
  // 2 Grand Admiral Borealis: the Frozen Anchor: E minor in a heavy 6/8, a ship's bell on the bar
  {
    name: 'Frozen Anchor',
    root: 40,
    scale: [0, 2, 3, 5, 7, 8, 10],
    bpm: 112,
    steps: 12,
    bars: 8,
    kick: 'x.....x.....|x.....x.....|x.....x.....|x.....x...x.|x.....x.....|x.....x.....|x.....x.....|x...x...x...',
    snare: '....x.....x.|....x.....x.|....x.....x.|....x.....x.|....x.....x.|....x.....x.|....x.....x.|....x.x.x.xx',
    hat: 'x.x.x.x.x.x.|x.x.x.x.x.x.|x.x.x.x.x.x.|x.x.x.x.x.x.|x.x.x.x.x.x.|x.x.x.x.x.x.|x.x.x.x.x.x.|x.x.x.x.x.xx',
    tom: 'x..x..x..x..|x..x..x..x..|x..x..x..x..|x..x..x..x..|x..x..x..x..|x..x..x..x..|x..x..x..x..|x.x.x.x.x.x.',
    metal: 'x...........|x...........|x...........|x...........|x...........|x...........|x...........|x...........',
    riff: ['0 . 0 0 2 . 3 . 2 0 .', '0 . 0 0 2 . 3 . 4 . .', '0 . 0 0 2 . 3 . 2 0 .', '5 . 5 5 4 . 3 . 2 . .', '0 . 0 0 2 . 3 . 2 0 .', '0 . 0 0 2 . 3 . 4 . .', '3 . 3 3 2 . 1 . 0 . .', '0 . 0 . 0 . . . . . .'],
    lead: ['4 . . 4 5 . 4 . 2 . .', '3 . . 3 4 . 3 . 2 . .', '4 . . 4 5 . 4 . 2 . .', '7 . . 6 5 . 4 . 3 . .', '4 . . 4 5 . 4 . 2 . .', '7 . . 6 5 . 4 . 5 . .', '6 . . 5 4 . 3 . 2 . .', '4 . . . . . . . . . .'],
    chords: [[0, 3, 7], [0, 3, 7], [0, 3, 7], [8, 12, 15], [0, 3, 7], [0, 3, 7], [5, 8, 12], [0, 3, 7]],
    color: 'sea',
  },
  // 3 Forge-Tyrant Ignis Vulcan: the Forge-Brand: F blues scale, the hammer on every backbeat
  {
    name: 'Forge-Brand',
    root: 41,
    scale: [0, 3, 5, 6, 7, 10],
    bpm: 100,
    steps: 8,
    bars: 8,
    kick: 'x..x..x.|x..x..x.|x..x..x.|x..x.x..|x..x..x.|x..x..x.|x..x..x.|x.x.x.x.',
    snare: '....x...|....x...|....x...|....x...|....x...|....x...|....x...|....x.xx',
    hat: 'x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.xxxx',
    tom: 'x.....x.|x.....x.|x.....x.|x.....x.|x.....x.|x.....x.|x.....x.|x.x.x.x.',
    metal: '..x...x.|..x...x.|..x...x.|..x...x.|..x...x.|..x...x.|..x...x.|..x.x.xx',
    riff: ['0 . 0 1 . 2 0 .', '0 . 0 1 . 3 2 .', '0 . 0 1 . 2 0 .', '4 . 3 2 . 1 0 .', '0 . 0 1 . 2 0 .', '0 . 0 1 . 3 2 .', '1 . 2 . 3 . 4 .', '0 . . . 0 . . .'],
    lead: ['6 . . 5 4 . 3 .', '6 . . 7 6 . 4 .', '6 . . 5 4 . 3 .', '4 . 3 . 2 . 1 .', '6 . . 5 4 . 3 .', '6 . . 7 6 . 4 .', '7 . 6 . 5 . 4 .', '6 . . . . . . .'],
    chords: [[0, 7, 12], [0, 7, 12], [0, 7, 12], [5, 12, 17], [0, 7, 12], [0, 7, 12], [3, 10, 15], [0, 7, 12]],
    color: 'forge',
  },
  // 4 Arch-Alchemist Sylvanus: the Spore-Vial: G hungarian minor, a lurching shuffle
  {
    name: 'Spore-Vial',
    root: 43,
    scale: [0, 2, 3, 6, 7, 8, 11],
    bpm: 92,
    steps: 8,
    bars: 8,
    kick: 'x.....x.|x.....x.|x.....x.|x..x..x.|x.....x.|x.....x.|x.....x.|x.x.x.x.',
    snare: '....x...|....x...|....x...|....x...|....x...|....x...|....x...|....x.xx',
    hat: '..x...x.|..x...x.|..x...x.|..x...x.|..x...x.|..x...x.|..x...x.|..x.x.x.',
    tom: 'x..x....|x..x....|x..x....|x..x....|x..x....|x..x....|x..x....|x.x.x.x.',
    metal: 'x.......|........|x.......|........|x.......|........|x.......|........',
    riff: ['0 . . 3 . . 4 .', '0 . . 3 . 2 1 .', '0 . . 3 . . 4 .', '5 . . 4 . 3 2 .', '0 . . 3 . . 4 .', '0 . . 3 . 2 1 .', '6 . 5 . 4 . 3 .', '0 . . . . . . .'],
    lead: ['4 . 5 4 . 3 . .', '4 . 6 5 . 4 . .', '4 . 5 4 . 3 . .', '7 . 6 . 5 . 4 .', '4 . 5 4 . 3 . .', '4 . 6 5 . 4 . .', '8 . 7 . 6 . 5 .', '4 . . . . . . .'],
    chords: [[0, 3, 7], [0, 3, 7], [0, 3, 7], [6, 10, 13], [0, 3, 7], [0, 3, 7], [7, 11, 14], [0, 3, 7]],
    color: 'bog',
    swing: 0.2,
  },
  // 5 Valkyrie-Prime Zephyra: the Storm-Feather: A minor at a gallop
  {
    name: 'Storm-Feather',
    root: 45,
    scale: [0, 2, 3, 5, 7, 8, 10],
    bpm: 132,
    steps: 8,
    bars: 8,
    kick: 'x.xxx.xx|x.xxx.xx|x.xxx.xx|x.xxx.xx|x.xxx.xx|x.xxx.xx|x.xxx.xx|x.x.x.xx',
    snare: '..x...x.|..x...x.|..x...x.|..x...x.|..x...x.|..x...x.|..x...x.|..x.x.xx',
    hat: 'xxxxxxxx|xxxxxxxx|xxxxxxxx|xxxxxxxx|xxxxxxxx|xxxxxxxx|xxxxxxxx|xxxxxxxx',
    tom: 'x.......|x.......|x.......|x.......|x.......|x.......|x.......|x.x.x.x.',
    metal: '........|........|........|........|........|........|........|........',
    riff: ['0 0 7 0 0 7 0 4', '0 0 7 0 0 7 0 5', '0 0 7 0 0 7 0 4', '5 5 12 5 5 12 5 4', '0 0 7 0 0 7 0 4', '0 0 7 0 0 7 0 5', '3 3 10 3 3 10 3 2', '6 6 13 6 4 4 2 1'],
    lead: ['7 . 8 . 7 5 4 .', '7 . 9 . 8 7 5 .', '7 . 8 . 7 5 4 .', '10 . 9 . 8 7 5 .', '7 . 8 . 7 5 4 .', '11 . 10 . 9 8 7 .', '9 . 8 . 7 . 5 .', '7 . . . . . . .'],
    chords: [[0, 3, 7], [0, 3, 7], [0, 3, 7], [8, 12, 15], [0, 3, 7], [0, 3, 7], [5, 8, 12], [7, 11, 14]],
    color: 'storm',
  },
  // 6 Sword-Saint Musashi Kurogane: the Blossom-Bone: B hirajoshi, taiko, clappers and a bamboo flute
  {
    name: 'Blossom-Bone',
    root: 35,
    scale: [0, 2, 3, 7, 8],
    bpm: 108,
    steps: 8,
    bars: 8,
    kick: 'x.......|x.......|x.....x.|x.......|x.......|x.......|x.....x.|x..x..x.',
    snare: '....x...|....x...|....x...|....x...|....x...|....x...|....x...|....x.xx',
    hat: '........|........|........|........|........|........|........|........',
    tom: 'x..x..x.|x..x..x.|x..x..x.|x..x..x.|x..x..x.|x..x..x.|x..x..x.|x.x.x.x.',
    metal: '..x.....|..x.....|..x.....|..x.....|..x.....|..x.....|..x.....|..x..x..',
    riff: ['0 . . 0 . 3 . 4', '0 . . 0 . 2 . 1', '0 . . 0 . 3 . 4', '5 . 4 . 3 . 2 .', '0 . . 0 . 3 . 4', '0 . . 0 . 2 . 1', '3 . 2 . 1 . 0 .', '0 . . . . . . .'],
    lead: ['5 . . 6 5 . 4 .', '5 . . 7 6 . 5 .', '5 . . 6 5 . 4 .', '8 . 7 . 6 . 5 .', '5 . . 6 5 . 4 .', '9 . . 8 7 . 6 .', '7 . 6 . 5 . 4 .', '5 . . . . . . .'],
    chords: [[0, 7, 12], [0, 7, 12], [0, 7, 12], [8, 12, 15], [0, 7, 12], [0, 7, 12], [5, 9, 12], [0, 7, 12]],
    color: 'blade',
    leadOct: 2,
  },
  // 7 Archon Nautilus-VII: the Pearl-Tide: C locrian in a lurching 7/8 (2+2+3), sonar in the dark
  {
    name: 'Pearl-Tide',
    root: 36,
    scale: [0, 1, 3, 5, 6, 8, 10],
    bpm: 88,
    steps: 14,
    bars: 8,
    kick: 'x.x.x..x.x.x..|x.x.x..x.x.x..|x.x.x..x.x.x..|x.x.x..x.x.x.x|x.x.x..x.x.x..|x.x.x..x.x.x..|x.x.x..x.x.x..|x.x.x.x.x.x.x.',
    snare: '.......x......|.......x......|.......x......|.......x......|.......x......|.......x......|.......x......|.......x.x.x.x',
    hat: 'x.x.x.x.x.x.x.|x.x.x.x.x.x.x.|x.x.x.x.x.x.x.|x.x.x.x.x.x.x.|x.x.x.x.x.x.x.|x.x.x.x.x.x.x.|x.x.x.x.x.x.x.|x.x.x.x.x.x.xx',
    tom: 'x.....x.....x.|x.....x.....x.|x.....x.....x.|x.....x.....x.|x.....x.....x.|x.....x.....x.|x.....x.....x.|x.x.x.x.x.x.x.',
    metal: '..............|..............|..............|..............|..............|..............|..............|..............',
    riff: ['0 . 1 . 0 . 3 . 1 . 0 . 4 .', '0 . 1 . 0 . 3 . 1 . 0 . 5 .', '0 . 1 . 0 . 3 . 1 . 0 . 4 .', '6 . 5 . 4 . 3 . 1 . 0 . . .', '0 . 1 . 0 . 3 . 1 . 0 . 4 .', '0 . 1 . 0 . 3 . 1 . 0 . 5 .', '4 . 3 . 1 . 0 . 1 . 0 . . .', '0 . . . 0 . . . 0 . . . . .'],
    lead: ['7 . . 8 . 7 5 . 4 . . . . .', '7 . . 9 . 8 7 . 5 . . . . .', '7 . . 8 . 7 5 . 4 . . . . .', '10 . 9 . 8 . 7 . 5 . 4 . . .', '7 . . 8 . 7 5 . 4 . . . . .', '7 . . 9 . 8 7 . 5 . . . . .', '8 . 7 . 5 . 4 . 3 . 1 . . .', '7 . . . . . . . . . . . . .'],
    chords: [[0, 3, 6], [1, 5, 8], [0, 3, 6], [1, 5, 8], [0, 3, 6], [1, 5, 8], [6, 10, 13], [0, 7, 12]],
    color: 'deep',
  },
  // 8 Seraph-General Aurelius: the Seraph Sun-Key: Eb harmonic minor, choir and bells
  {
    name: 'Seraph Sun',
    root: 39,
    scale: [0, 2, 3, 5, 7, 8, 11],
    bpm: 98,
    steps: 8,
    bars: 8,
    kick: 'x..x..x.|x..x..x.|x..x..x.|x..x.x..|x..x..x.|x..x..x.|x..x..x.|x.x.x.x.',
    snare: '....x...|....x...|....x...|....x...|....x...|....x...|....x...|....xxxx',
    hat: 'x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.x.x.|x.x.xxxx',
    tom: 'x.......|x.....o.|x.......|x.....o.|x.......|x.....o.|x.......|o.o.o.o.',
    metal: 'x.......|........|x.......|........|x.......|........|x.......|........',
    riff: ['0 . 0 2 . 4 . 3', '0 . 0 2 . 6 . 4', '0 . 0 2 . 4 . 3', '5 . 4 . 3 . 2 .', '0 . 0 2 . 4 . 3', '0 . 0 2 . 6 . 4', '3 . 4 . 5 . 6 .', '0 . . . 0 . . .'],
    lead: ['7 . . 8 7 . 6 .', '7 . . 9 8 . 7 .', '7 . . 8 7 . 6 .', '10 . 9 . 8 . 7 .', '7 . . 8 7 . 6 .', '7 . . 9 8 . 7 .', '11 . 10 . 9 . 8 .', '7 . . . . . . .'],
    chords: [[0, 3, 7], [0, 3, 7], [0, 3, 7], [5, 8, 12], [0, 3, 7], [0, 3, 7], [7, 11, 14], [0, 3, 7]],
    color: 'radiant',
  },
  // 9 Chronos-Emperor Aeon: the Null-Rift: F# phrygian in 5/4, the clock that will not stop
  {
    name: 'Null-Rift',
    root: 42,
    scale: [0, 1, 3, 5, 7, 8, 10],
    bpm: 120,
    steps: 10,
    bars: 8,
    kick: 'x..x..x.x.|x..x..x.x.|x..x..x.x.|x..x..x.xx|x..x..x.x.|x..x..x.x.|x..x..x.x.|x.x.x.x.x.',
    snare: '....x.....|....x.....|....x.....|....x.....|....x.....|....x.....|....x.....|....x.x.xx',
    hat: 'x.x.x.x.x.|x.x.x.x.x.|x.x.x.x.x.|x.x.x.x.x.|x.x.x.x.x.|x.x.x.x.x.|x.x.x.x.x.|x.x.x.x.xx',
    tom: 'x.....x...|x.....x...|x.....x...|x.....x...|x.....x...|x.....x...|x.....x...|x.x.x.x.x.',
    metal: '..........|..........|..........|..........|..........|..........|..........|..........',
    riff: ['0 . 0 1 . 0 4 3 . 1', '0 . 0 1 . 0 5 4 . 3', '0 . 0 1 . 0 4 3 . 1', '6 . 5 . 4 . 3 . 1 .', '0 . 0 1 . 0 4 3 . 1', '0 . 0 1 . 0 5 4 . 3', '4 . 3 . 1 . 0 . . .', '0 . . . 0 . . . . .'],
    lead: ['7 . 8 7 . 5 4 . . .', '7 . 9 8 . 7 5 . . .', '7 . 8 7 . 5 4 . . .', '10 . 9 . 8 . 7 . 5 .', '7 . 8 7 . 5 4 . . .', '7 . 9 8 . 7 5 . . .', '11 . 10 . 9 . 8 . 7 .', '7 . . . . . . . . .'],
    chords: [[0, 3, 7], [1, 5, 8], [0, 3, 7], [1, 5, 8], [0, 3, 7], [1, 5, 8], [8, 12, 15], [0, 3, 7]],
    color: 'time',
  },
];

/** the patterns of one theme as plain step arrays (whitespace and bar lines removed) */
export function themePatterns(th: BossTheme): { kick: string; snare: string; hat: string; tom: string; metal: string } {
  const clean = (s: string): string => s.replace(/[\s|]/g, '');
  return { kick: clean(th.kick), snare: clean(th.snare), hat: clean(th.hat), tom: clean(th.tom), metal: clean(th.metal) };
}

/** every problem the engine would run into (wrong pattern length, a bar with the wrong number of tokens ...), as text */
export function validateThemes(): string[] {
  const errs: string[] = [];
  BOSS_THEMES.forEach((th, n) => {
    const p = themePatterns(th);
    const want = th.steps * th.bars;
    for (const k of ['kick', 'snare', 'hat', 'tom', 'metal'] as const) {
      if (p[k].length !== want) errs.push(`theme ${n} (${th.name}): ${k} has ${p[k].length} steps, expected ${want}`);
    }
    for (const k of ['riff', 'lead'] as const) {
      if (th[k].length !== th.bars) errs.push(`theme ${n} (${th.name}): ${k} has ${th[k].length} bars, expected ${th.bars}`);
      th[k].forEach((bar, b) => {
        const toks = bar.trim().split(/\s+/).length;
        if (toks !== th.steps) errs.push(`theme ${n} (${th.name}): ${k} bar ${b + 1} has ${toks} tokens, expected ${th.steps}`);
      });
    }
    if (th.chords.length !== th.bars) errs.push(`theme ${n} (${th.name}): ${th.chords.length} chords, expected ${th.bars}`);
  });
  return errs;
}
