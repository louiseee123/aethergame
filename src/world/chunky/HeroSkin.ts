// What the rig needs from a playable hero body (the five class skins implement it on top of ChunkySkin).
import type * as THREE from 'three';
import type { HumanoidSkin } from '../ronin/Humanoid';
import type { HeroLook } from '../../data/heroLook';

export interface HeroSkin extends HumanoidSkin {
  eyeScale: number;
  importedHeadOrnaments?(): { parent: THREE.Object3D; parts: THREE.Object3D[]; glow?: THREE.Object3D };
  setCustomization(coatColor: number, hairColor: number): void;
  /** plate tone, eye colour, helm style and cloak */
  applyLook(look: HeroLook): void;
  setHeadgearEquipped(on: boolean): void;
  setBodyArmorEquipped(on: boolean): void;
  setEyeGlow(k: number, color?: number): void;
  eyeWorld(out: THREE.Vector3, dir?: THREE.Vector3): THREE.Vector3;
  scabbardWorld(mouth: THREE.Vector3, axis: THREE.Vector3): void;
}
