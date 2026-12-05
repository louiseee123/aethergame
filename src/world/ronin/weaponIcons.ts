/**
 * UI side of the reference-art weapons: thumbnails for the Arsenal plus the colourway maths shared with the 3D models
 * (kept free of heavy imports so the menus can use it directly).
 */
import * as THREE from 'three';
import type { WeaponDefinition } from '../../core/types';
import rvIconUrl from '../../assets/weapons/revolver.png';
import gsIconUrl from '../../assets/weapons/greatsword.png';
import scIconUrl from '../../assets/weapons/scythe.png';

// =====================================================================================================
// colour variants: the art has a fixed palette; other weapons of the same family are hue-shifted toward their style
// =====================================================================================================
const REF_HUE = { greatsword: 355, scythe: 284 } as const;

function hslOf(hex: number): { h: number; s: number; l: number } {
  const o = { h: 0, s: 0, l: 0 };
  new THREE.Color(hex).getHSL(o);
  return { h: o.h * 360, s: o.s, l: o.l };
}

/** Hue rotation (degrees) that turns the reference art into this weapon's colourway (0 for the reference weapon). */
export function weaponArtHueDelta(w: WeaponDefinition): number {
  const kind = w.subType === 'Heavy Blade' ? 'greatsword' : w.subType === 'Aether Scythe' ? 'scythe' : w.subType === 'Revolver' ? 'revolver' : null;
  if (!kind) return 0;
  const a = hslOf(w.visualStyle.primaryColor);
  const b = hslOf(w.visualStyle.accentColor);
  const pick = a.s > 0.35 ? a : b.s > 0.35 ? b : null;
  if (!pick) return 0;
  const ref = kind === 'revolver' ? 28 : REF_HUE[kind];
  let d = ((pick.h - ref + 540) % 360) - 180;
  if (Math.abs(d) < 16) d = 0;
  return d;
}

export function weaponIconUrl(w: WeaponDefinition): string | null {
  switch (w.subType) {
    case 'Revolver':
      return rvIconUrl;
    case 'Heavy Blade':
      return gsIconUrl;
    case 'Aether Scythe':
      return scIconUrl;
    default:
      return null;
  }
}

/** CSS filter that recolours the UI icon to the weapon's colourway. */
export function weaponIconFilter(w: WeaponDefinition): string {
  if (w.subType === 'Revolver') {
    if (w.id === 'marshal_peacemaker') return 'none';
    const a = hslOf(w.visualStyle.primaryColor);
    const b = hslOf(w.visualStyle.accentColor);
    const pick = a.s > 0.35 ? a : b.s > 0.35 ? b : null;
    // sepia turns the steel to ~38deg, then rotate to the weapon's hue
    return pick ? `sepia(0.75) saturate(1.7) hue-rotate(${Math.round(pick.h - 38)}deg)` : 'none';
  }
  const d = weaponArtHueDelta(w);
  return d !== 0 ? `hue-rotate(${Math.round(d)}deg)` : 'none';
}

/**
 * Effect colour (blade trail, slash arcs, impact-frame tint) for the reference-art weapon families, taken from the same
 * colourway as their model so a crimson blade cuts red and a void scythe cuts violet. Null = use the default effect colour.
 */
/** colour of bolts / arcs / bursts of a class weapon (a rune's glow overrides it) */
export function classWeaponColor(w: WeaponDefinition): number | null {
  switch (w.subType) {
    case 'Light':
      return 0xffd77a;
    case 'Staff':
    case 'Gauntlet':
      return 0xa78bfa;
    case 'Bow':
      return 0x9d8cff;
    case 'Wraith Blades':
      return 0xe0369f;
    case 'Spear':
      return 0xc4b5fd;
    default:
      return null;
  }
}

export function weaponEffectColor(w: WeaponDefinition): number | null {
  const cw = classWeaponColor(w);
  if (cw !== null) return cw;
  if (w.subType !== 'Revolver' && w.subType !== 'Heavy Blade' && w.subType !== 'Aether Scythe') return null;
  const a = hslOf(w.visualStyle.primaryColor);
  const b = hslOf(w.visualStyle.accentColor);
  const pick = a.s > 0.35 ? a : b.s > 0.35 ? b : null;
  if (!pick) return null;
  return new THREE.Color().setHSL(pick.h / 360, Math.min(1, pick.s), Math.min(0.68, Math.max(0.52, pick.l + 0.1))).getHex();
}
