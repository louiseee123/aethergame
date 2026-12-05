// Contract between a humanoid "skin" (RoninModel, FoeModel) and the shared IK / spring animator (RoninAnimator).
// Every skin is built on the same skeleton (RN dimensions) so the animator can drive any of them unchanged.
import type * as THREE from 'three';
import type { SpringChain } from './RoninKit';

export interface HumanoidSkin {
  readonly pelvis: THREE.Group;
  readonly leftFoot: THREE.Group;
  readonly rightFoot: THREE.Group;
  readonly leftHand: THREE.Group;
  readonly fist: THREE.Group;
  /** torso mesh that breathes; the animator scales it around `breathBase` */
  torsoMesh: THREE.Mesh;
  readonly breathBase: { x: number; y: number; z: number };

  // secondary-motion chains (empty chains are fine)
  readonly ponytail: SpringChain[];
  readonly fringe: SpringChain[];
  readonly scarfTail: SpringChain;
  readonly ropeTail: SpringChain;
  readonly ropeTail2: SpringChain;
  readonly sash: SpringChain;
  readonly gourdSwing: SpringChain;
  readonly scabbardSwing: SpringChain;
  readonly cuffTies: SpringChain[];

  setFlash(on: boolean): void;
  setGripStyle(style: 'sword' | 'gun'): void;
  /** Optional open casting hand for a hero's noncombat idle. */
  setCastingHandOpen?(open: boolean): void;
  setCastingHandRotation?(rotation: THREE.Quaternion): void;
  animateWings?(time: number, speed: number, combat: number, action: string, actionU: number, dt: number): void;
  animateArmor?(time: number, speed: number, combat: boolean, action: string): void;
  animateCloth?(dt: number, speed: number, turn: number): void;
  setScabbardVisible(v: boolean): void;
  /** a weapon model of the body's own (creatures); null = the generic weapon models */
  ownWeapon?(weapon: unknown, muzzle: import('three').Object3D): import('three').Group | null;
}

/** Personality of the stance set the animator uses. */
export type Persona = 'ronin' | 'brigand' | 'duelist' | 'knight' | 'gunman' | 'shadow' | 'tyrant' | 'civ';
