// The playable bodies: one family (black armour, aether-lit trim), all built in ShadowHero.ts - the samurai in lacquer
// and crimson, the marksman, cavalier and mage from the wizard art (image 2), the assassin from image 1.
// (FighterHero, the martial artist of image 8, is retired: the samurai now matches the others.)
import type { HeroClassId } from '../../core/types';
import { HERO_CLASSES } from '../../data/classes';
import type { CharacterRig } from '../CharacterRig';
import type { HeroSkin } from './HeroSkin';
import { BoxerHero } from './BoxerHero';
import { ShadowHero } from './ShadowHero';
import type { HeroLook } from '../../data/heroLook';

export interface HeroSkinOpts {
  coatColor: number;
  /** the second customisation colour: the aether (glow) colour of the shadow bodies */
  hairColor: number;
  look?: HeroLook;
}

/** how much the class body is scaled on the shared rig (the martial artist is designed at 2.1 m) */
export const CLASS_SCALE: Record<HeroClassId, number> = { samurai: 0.93, marksman: 0.93, cavalier: 0.97, mage: 0.96, assassin: 0.95, celestial: 0.96, boxer: 0.93 };

export function createHeroSkin(cls: HeroClassId, rig: CharacterRig, o: HeroSkinOpts): HeroSkin {
  const def = HERO_CLASSES[cls];
  const glow = Number.isFinite(o.hairColor) && o.hairColor > 0 ? o.hairColor : def.glow;
  if (cls === 'boxer') return new BoxerHero(rig, { shorts: o.coatColor, look: o.look });
  return new ShadowHero(cls, rig, { coatColor: o.coatColor, glow, look: o.look });
}
