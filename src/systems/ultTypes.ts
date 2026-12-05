// Types shared by the ultimate director and the ten ultimate scripts.
import * as THREE from 'three';
import type { CharacterRig } from '../world/CharacterRig';
import type { CombatVFX } from '../world/CombatVFX';
import type { UltimateFx } from '../world/UltimateFx';
import type { SoundManager } from '../core/SoundManager';
import type { UltDef } from '../world/ronin/ultBeats';
import type { WeaponDefinition } from '../core/types';
import type { Combatant } from './CombatChoreography';
import type { AnimalRig } from '../world/AnimalRig';

/** a companion combo is played by the same director: its own def and script, and a clock of its own */
export interface ComboSpec {
  def: UltDef;
  script: UltScript;
}

export type Ease = 'lin' | 'in' | 'out' | 'io';

/** one camera key: position + look target (live closures: they follow the moving fighters), lens and handheld shake */
export interface Key {
  u: number;
  p: () => THREE.Vector3;
  l: () => THREE.Vector3;
  fov: number;
  roll?: number;
  /** handheld shake amplitude (m) */
  sh?: number;
  /** hard cut: the previous key is held until this key's u, then the camera jumps here */
  cut?: boolean;
  e?: Ease;
  /** custom camera path for the segment that ENDS at this key (t = eased 0..1) */
  path?: (t: number, out: THREE.Vector3) => void;
  /** own easing for the look target of the segment that ends at this key (default: same as the position) */
  lw?: (w: number) => number;
}

export interface Cue {
  u: number;
  fn: () => void;
}

export type ReactKind = 'flinch' | 'stagger' | 'blown' | 'launch' | 'freeze' | 'shake';

export interface UltCtx {
  def: UltDef;
  weapon: WeaponDefinition;
  hero: CharacterRig;
  heroC: Combatant;
  foe: Combatant;
  cam: THREE.PerspectiveCamera;
  fx: UltimateFx;
  vfx: CombatVFX;
  sound: SoundManager;
  /** fixed marks (feet) */
  H: THREE.Vector3;
  E: THREE.Vector3;
  /** horizontal unit vectors: forward (hero -> foe), the hero's left, world up */
  f: THREE.Vector3;
  l: THREE.Vector3;
  /** +1, or -1 when the lateral shots were mirrored to the other flank (a prop blocked the usual one) */
  sg: number;
  up: THREE.Vector3;
  dist: number;
  /** size factor of the target (1 = human-sized) and its body dimensions above its feet */
  k: number;
  foeMid: number;
  foeTop: number;
  foeR: number;
  color: number;
  /** the camera when the ultimate began */
  start: { pos: THREE.Vector3; look: THREE.Vector3; fov: number };
  /** live anchors, refreshed every frame */
  hp: THREE.Vector3;
  fp: THREE.Vector3;
  eye: THREE.Vector3;
  eyeDir: THREE.Vector3;
  mouth: THREE.Vector3;
  axis: THREE.Vector3;
  muzzle: THREE.Vector3;
  chest: THREE.Vector3;
  foeNow: THREE.Vector3;
  u: number;
  /** how much bigger than a human face the hero's face is (eye framing scales by it) */
  es: number;
  /** will the final blow kill? */
  lethal: boolean;
  /** the hero fires a gun (not a blade): the combos give him shots instead of cuts */
  gun: boolean;
  /** the companion (combos only) with its mark (feet) and its live position */
  beast: AnimalRig | null;
  B: THREE.Vector3;
  bp: THREE.Vector3;
  /** scratch shared state of a script (bullets, flags ...) */
  st: Record<string, unknown>;
  // ---- helpers -------------------------------------------------------------------------------------------------
  /** world point relative to the hero's feet: r = toward the hero's left, y = metres up, fw = toward the foe */
  H_(r: number, y: number, fw: number): THREE.Vector3;
  /** same, relative to the foe's feet (y and the horizontal offsets are multiplied by the foe's size factor) */
  E_(r: number, y: number, fw: number): THREE.Vector3;
  /** relative to the live centre of the foe's body (offsets not scaled) */
  F_(r: number, y: number, fw: number): THREE.Vector3;
  /** relative to the midpoint between the fighters */
  M_(r: number, y: number, fw: number): THREE.Vector3;
  /** in front of the hero's eyes: d metres out along the gaze, side to the hero's left, up */
  EYE_(d: number, side: number, up: number): THREE.Vector3;
  MOUTH_(r: number, y: number, fw: number): THREE.Vector3;
  MUZ_(r: number, y: number, fw: number): THREE.Vector3;
  CHEST_(r: number, y: number, fw: number): THREE.Vector3;
  /** a point on a circle around `centre` (angle 0 = in front of the hero toward the foe, + = toward the hero's left) */
  orbit(centre: THREE.Vector3, radius: number, angle: number, height: number, out: THREE.Vector3): THREE.Vector3;
  /** direction in the plane facing the camera, `angle` radians counter-clockwise from screen-right */
  screenDir(angle: number): THREE.Vector3;
  /** a razor-line cut through `at` (screen angle, length in m) */
  line(at: THREE.Vector3, angle: number, length: number, thickness?: number, life?: number): void;
  react(kind: ReactKind, strength?: number): void;
  shake(intensity: number, dur: number): void;
  stop(ms: number): void;
  slow(scale: number, ms: number): void;
  flash(color?: number, ms?: number, strength?: number): void;
  /** impact frame on the foe */
  frame(power: 1 | 2 | 3, kind: 'slash' | 'gun', angle: number, cross?: 'x' | 'twin' | null): void;
  /** the hero's blade ribbon */
  trail(dur: number): void;
  /** move the hero's root along a path blend: pos = lerp(from, to, w) (the hero's yaw is kept) */
  moveHero(to: THREE.Vector3, w: number): void;
  /** the hero's yaw (rad) */
  setHeroYaw(yaw: number): void;
  /** 0..1 of a segment of u */
  seg(a: number, b: number): number;
  /** a point on the circle round the foe: ang 0 = on the hero's side, + = toward the hero's left; r and y in plain metres (y above the foe's feet) */
  ringE(ang: number, r: number, y: number, out?: THREE.Vector3): THREE.Vector3;
  /** the angle of a world point on that circle */
  angE(p: THREE.Vector3): number;
  /** put the companion / the hero down (feet position, yaw) */
  placeBeast(pos: THREE.Vector3, yaw: number, pitch?: number, roll?: number): void;
  placeHero(pos: THREE.Vector3, yaw: number): void;
  /** Place the hero while respecting solid world props, retaining the supplied ground height. */
  placeHeroSafe(pos: THREE.Vector3, yaw: number): void;
  /** the beast's legs run (ratio of the full gait) or stand (null) */
  gait(v: number | null): void;
}

export interface UltScript {
  /** eye-glow envelope in u: rises from [0] to its peak at [1], holds until [2], gone at [3] */
  eye: [number, number, number, number];
  keys(c: UltCtx): Key[];
  cues(c: UltCtx): Cue[];
  /** damage contact i of n: VFX, sound and the foe's reaction */
  hit(c: UltCtx, i: number, n: number): void;
  /** optional per-frame driver (hero root path, bullets, scope overlay ...) run before the camera is evaluated */
  tick?(c: UltCtx, u: number, dt: number): void;
  /** optional cleanup */
  end?(c: UltCtx): void;
}
