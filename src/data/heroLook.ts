// The hero's look beyond class + cloth colour + glow colour: what the start screen's Colour and Style tabs set.
// Everything here is cosmetic (nothing changes a stat) and is saved with the character.
import type { HeroClassId } from '../core/types';

export interface HeroLook {
  /** plate / lacquer / leather tone (index into ARMOR_TONES; 0 = the class's own near-black) */
  armor: number;
  /** eye / visor colour (index into EYE_TONES; 0 = the aether glow) */
  eyes: number;
  /** helm style 0..2 (class-specific, see HELM_NAMES; 0 = the signature helm) */
  helm: number;
  /** independently selected metal accents, visible skin, cloak dye and length */
  trim: number;
  skin: number;
  capeColor: number;
  capeStyle: number;
  /** the cloak / coat tails behind the hero */
  cloak: boolean;
  /** build: 0 short, 1 average, 2 tall */
  height: number;
  /** voice pitch: 0 deep, 1 mid, 2 high */
  voice: number;
}

export const DEFAULT_LOOK: Readonly<HeroLook> = { armor: 0, eyes: 0, helm: 0, trim: 0, skin: 0, capeColor: 0, capeStyle: 0, cloak: true, height: 1, voice: 1 };

export const ARMOR_TONES: { id: string; name: string; color: number }[] = [
  { id: 'obsidian', name: 'Obsidian', color: 0x14111c },
  { id: 'gunmetal', name: 'Gunmetal', color: 0x3c4558 },
  { id: 'bone', name: 'Bone', color: 0xbdb5a4 },
  { id: 'oxblood', name: 'Oxblood', color: 0x4e1022 },
  { id: 'abyss', name: 'Abyss', color: 0x14295c },
  { id: 'pine', name: 'Pine', color: 0x143b2d },
  { id: 'gilt', name: 'Gilt', color: 0x8d6b20 },
];

/** Index zero preserves each class's original materials. */
export const TRIM_TONES = [
  { name: 'Class', color: null }, { name: 'Gold', color: 0xc69b50 }, { name: 'Silver', color: 0xbcc8d6 },
  { name: 'Copper', color: 0xb76a43 }, { name: 'Amethyst', color: 0x9a77cf }, { name: 'Verdigris', color: 0x5aaf9b },
];
export const SKIN_TONES = [
  { name: 'Class', color: null }, { name: 'Porcelain', color: 0xe8bba0 }, { name: 'Warm', color: 0xc88868 },
  { name: 'Olive', color: 0xa87954 }, { name: 'Brown', color: 0x81513d }, { name: 'Deep', color: 0x52352e },
];
export const CAPE_TONES = [
  { name: 'Match class', color: null }, { name: 'Ink', color: 0x191a27 }, { name: 'Crimson', color: 0x69283a },
  { name: 'Ocean', color: 0x304d6d }, { name: 'Forest', color: 0x344c3b }, { name: 'Ivory', color: 0xc4bda9 }, { name: 'Violet', color: 0x534267 },
];
export const CAPE_STYLES = ['Long', 'Short', 'Mantle'] as const;

/** color null = the hero's aether glow */
export const EYE_TONES: { id: string; name: string; color: number | null }[] = [
  { id: 'aether', name: 'Aether', color: null },
  { id: 'white', name: 'White', color: 0xf4f7ff },
  { id: 'ice', name: 'Ice', color: 0x7fe6ff },
  { id: 'gold', name: 'Gold', color: 0xffc83d },
  { id: 'ember', name: 'Ember', color: 0xff5a2a },
  { id: 'venom', name: 'Venom', color: 0x7dff5a },
];

/** root scale multiplier per build */
export const HEIGHT_SCALE = [0.94, 1, 1.07];
/** playback rate of the hero's voice per pitch */
export const VOICE_RATE = [0.9, 1, 1.12];

export const HELM_NAMES: Record<HeroClassId, [string, string, string]> = {
  boxer: ['Short', 'Cropped', 'Swept'],
  samurai: ['Crescent', 'Horned', 'Bare'],
  marksman: ['Hat', 'Hood', 'Plume'],
  cavalier: ['Flame', 'Horned', 'Ridge'],
  mage: ['Peak', 'Short', 'Halo'],
  celestial: ['Crown', 'Laurel', 'Diadem'],
  assassin: ['Wraith', 'Hooded', 'Horned'],
};

const int = (v: unknown, lo: number, hi: number, d: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : d;
  return Math.max(lo, Math.min(hi, n));
};

/** a look from anywhere (a save, the remembered creator state) made safe */
export function sanitizeLook(l?: Partial<HeroLook> | null): HeroLook {
  const o = l ?? {};
  return {
    armor: int(o.armor, 0, ARMOR_TONES.length - 1, 0),
    eyes: int(o.eyes, 0, EYE_TONES.length - 1, 0),
    helm: int(o.helm, 0, 2, 0),
    trim: int(o.trim, 0, TRIM_TONES.length - 1, 0),
    skin: int(o.skin, 0, SKIN_TONES.length - 1, 0),
    capeColor: int(o.capeColor, 0, CAPE_TONES.length - 1, 0),
    capeStyle: int(o.capeStyle, 0, CAPE_STYLES.length - 1, 0),
    cloak: typeof o.cloak === 'boolean' ? o.cloak : true,
    height: int(o.height, 0, 2, 1),
    voice: int(o.voice, 0, 2, 1),
  };
}

export function sameLook(a: HeroLook, b: HeroLook): boolean {
  return a.armor === b.armor && a.eyes === b.eyes && a.helm === b.helm && a.trim === b.trim && a.skin === b.skin && a.capeColor === b.capeColor && a.capeStyle === b.capeStyle && a.cloak === b.cloak && a.height === b.height && a.voice === b.voice;
}

/** a random look (the dice button); `rnd` returns 0..1 */
export function randomLook(rnd: () => number = Math.random): HeroLook {
  const pick = (n: number): number => Math.min(n - 1, Math.floor(rnd() * n));
  return {
    armor: pick(ARMOR_TONES.length),
    eyes: pick(EYE_TONES.length),
    helm: pick(3),
    trim: pick(TRIM_TONES.length),
    skin: pick(SKIN_TONES.length),
    capeColor: pick(CAPE_TONES.length),
    capeStyle: pick(CAPE_STYLES.length),
    cloak: rnd() > 0.22,
    height: pick(3),
    voice: pick(3),
  };
}

/** an aether colour that always reads as light (a custom pick is kept bright enough to glow) */
export function glowSafe(hex: number): number {
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const b = hex & 255;
  const mx = Math.max(r, g, b);
  if (mx >= 150) return hex;
  const k = 150 / Math.max(1, mx);
  const c = (v: number): number => Math.min(255, Math.round(v * k));
  return (c(r) << 16) | (c(g) << 8) | c(b);
}

export const HERO_NAMES = [
  'Finn Gillard',
  'Kaito Vane',
  'Mira Ashgrove',
  'Torren Voss',
  'Selene Hartwood',
  'Ronan Blackwater',
  'Yuki Tsurugi',
  'Corvin Ashe',
  'Isolde Marr',
  'Dax Ironvale',
  'Neris Quill',
  'Bram Hollow',
  'Anya Thorne',
  'Jorin Ketch',
  'Lyra Dawnmere',
  'Kestrel Moor',
];
