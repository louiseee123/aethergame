// Frame-accurate staging of duel attacks.
//
// An attack is a timeline keyed to the attacker rig's own action progress `u` (0..1): the rig plays the pose animation
// (slash / leap / fan-fire / pounce ...) while this module slides the root along a dash path, fires impact events at the
// exact moments the blade / muzzle connects, and drives the defender's reaction (hit-flinch + knockback, dodge sidestep,
// guard) so strike and reaction are visibly the same beat. Enemy attacks get a telegraphed wind-up first, which is also
// the window for the timed Aegis-parry prompt.
import * as THREE from 'three';
import type { SkillDefinition, WeaponDefinition } from '../core/types';
import type { SoundManager } from '../core/SoundManager';
import { TimeScale } from '../core/TimeScale';
import type { CreatureAction } from '../world/AnimalRig';
import type { BeastLike } from '../world/monster';
import type { CharacterRig } from '../world/CharacterRig';
import type { CombatVFX } from '../world/CombatVFX';
import { ImpactFx } from '../world/ImpactFrames';
import { boxerArt } from './boxerArts';

export type HumanStrike =
  | 'slash'
  | 'slash_h'
  | 'slash_up'
  | 'heavy_slash'
  | 'thrust'
  | 'jump_slash'
  | 'spin_slash'
  | 'shoot'
  | 'snipe'
  | 'rapid'
  | 'fan_fire'
  | 'jump_shot'
  | 'cast'
  | 'cast_multi'
  | 'spear_jab' | 'spear_flurry' | 'spear_heavy'
  | 'boxer_jab' | 'boxer_cross' | 'boxer_hook' | 'boxer_body' | 'boxer_combo' | 'boxer_flurry'
  | 'cast_nova'
  | 'light_palm' | 'light_palm_left' | 'light_volley' | 'light_nova';
export type Strike = HumanStrike | CreatureAction;
export type Reaction = 'hit' | 'dodge' | 'guard';

export interface Combatant {
  root: THREE.Object3D;
  human: CharacterRig | null;
  beast: BeastLike | null;
  /** where the combatant stands when idle (terrain height included) */
  home: THREE.Vector3;
  /** body extents of big combatants (monsters): the other side stops short of the body and effects land on its flank */
  radius?: number;
  height?: number;
}

export interface AttackHooks {
  /**
   * called at every moment of contact. Returning 'stagger' upgrades the final reaction to a guard-break reel; returning
   * 'kill' (final contact only) sends the target straight into its death collapse instead of a flinch.
   */
  onImpact: (index: number, count: number) => void | 'stagger' | 'kill';
  /** fired the moment the strike animation begins (camera cut-in) */
  onStrikeStart?: () => void;
  /** enemy attacks: telegraph while this resolves (the parry prompt); a minimum wind-up is enforced */
  telegraph?: () => Promise<void>;
  /** does the strike connect at all? (false = whiff: target dodges, shots miss) */
  connects: boolean;
  /** how the target responds when it connects (may be resolved lazily: the parry prompt closes after attack() starts) */
  reaction: Reaction | (() => Reaction);
  crit: boolean;
  /** extra attacker-side emphasis (heavy skill) */
  heavy: boolean;
  color: number;
  /** play-speed multiplier for the strike (speed buffs make attacks snappier) */
  speed?: number;
  /** support strikes (companions): impact frames only on crits */
  quiet?: boolean;
}

interface StyleSpec {
  /** rig action name for humans */
  action: string;
  dur: number;
  impacts: number[];
  dash?: { inA: number; inB: number; outA: number; outB: number; reach: number };
  ranged?: boolean;
  /** lateral spread (m) of ranged impacts across the target */
  spread?: number;
  /** vertical landing shock at the first impact (jump / slam) */
  shock?: boolean;
  knock: number;
}

const HUMAN: Record<HumanStrike, StyleSpec> = {
  boxer_jab: { action: 'boxer_jab', dur: .62, impacts: [.43], dash: { inA: .08, inB: .36, outA: .65, outB: .97, reach: .8 }, knock: .24 },
  boxer_cross: { action: 'boxer_cross', dur: .78, impacts: [.48], dash: { inA: .08, inB: .4, outA: .68, outB: .97, reach: .8 }, knock: .45 },
  boxer_hook: { action: 'boxer_hook', dur: .82, impacts: [.5], dash: { inA: .08, inB: .4, outA: .69, outB: .98, reach: .8 }, knock: .5 },
  boxer_body: { action: 'boxer_body', dur: .7, impacts: [.46], dash: { inA: .08, inB: .38, outA: .68, outB: .97, reach: .8 }, knock: .3 },
  boxer_combo: { action: 'boxer_combo', dur: 1.05, impacts: [.36, .61], dash: { inA: .05, inB: .28, outA: .78, outB: .98, reach: .8 }, knock: .25 },
  boxer_flurry: { action: 'boxer_flurry', dur: 1.38, impacts: [.29, .43, .57, .71], dash: { inA: .04, inB: .23, outA: .83, outB: .99, reach: .8 }, knock: .18 },
  slash: { action: 'slash', dur: 0.56, impacts: [0.47], dash: { inA: 0.1, inB: 0.36, outA: 0.64, outB: 0.95, reach: 0.7 }, knock: 0.32 },
  slash_h: { action: 'slash_h', dur: 0.58, impacts: [0.43], dash: { inA: 0.08, inB: 0.3, outA: 0.64, outB: 0.95, reach: 0.68 }, knock: 0.36 },
  slash_up: { action: 'slash_up', dur: 0.58, impacts: [0.43], dash: { inA: 0.08, inB: 0.3, outA: 0.66, outB: 0.95, reach: 0.68 }, knock: 0.3 },
  heavy_slash: { action: 'heavy_slash', dur: 0.82, impacts: [0.5], dash: { inA: 0.1, inB: 0.42, outA: 0.7, outB: 0.97, reach: 0.72 }, knock: 0.6 },
  thrust: { action: 'thrust', dur: 0.62, impacts: [0.43], dash: { inA: 0.24, inB: 0.42, outA: 0.66, outB: 0.95, reach: 0.8 }, knock: 0.45 },
  jump_slash: { action: 'jump_slash', dur: 1.05, impacts: [0.585], dash: { inA: 0.2, inB: 0.58, outA: 0.76, outB: 0.98, reach: 0.72 }, shock: true, knock: 0.7 },
  spin_slash: { action: 'spin_slash', dur: 0.98, impacts: [0.34, 0.5, 0.66], dash: { inA: 0.08, inB: 0.3, outA: 0.84, outB: 1.0, reach: 0.62 }, knock: 0.2 },
  shoot: { action: 'recoil', dur: 0.5, impacts: [0.2], ranged: true, knock: 0.22 },
  snipe: { action: 'snipe', dur: 1.05, impacts: [0.6], ranged: true, knock: 0.5 },
  rapid: { action: 'rapid', dur: 0.9, impacts: [0.3, 0.46, 0.62], ranged: true, spread: 0.35, knock: 0.12 },
  fan_fire: { action: 'fan_fire', dur: 1.25, impacts: [0.3, 0.39, 0.48, 0.57, 0.66, 0.75], ranged: true, spread: 1.7, knock: 0.1 },
  jump_shot: { action: 'jump_shot', dur: 1.12, impacts: [0.42, 0.5, 0.58], ranged: true, spread: 0.5, knock: 0.16 },
  // the Mage's staff: a raised-arms cast (the same 'cast' pose the cinematics use), one bolt / a volley / a wide nova
  cast: { action: 'cast', dur: 0.85, impacts: [0.5], ranged: true, knock: 0.3 },
  cast_multi: { action: 'cast', dur: 1.15, impacts: [0.4, 0.52, 0.64], ranged: true, spread: 0.55, knock: 0.14 },
  cast_nova: { action: 'cast', dur: 1.3, impacts: [0.36, 0.44, 0.52, 0.6, 0.68, 0.76], ranged: true, spread: 1.7, knock: 0.1 },
  spear_jab: { action: 'spear_jab', dur: .70, impacts: [.46], dash: { inA: .08, inB: .38, outA: .66, outB: .96, reach: .8 }, knock: .3 },
  spear_heavy: { action: 'spear_heavy', dur: .95, impacts: [.46], dash: { inA: .1, inB: .4, outA: .7, outB: .98, reach: .8 }, knock: .55 },
  spear_flurry: { action: 'spear_flurry', dur: 1.35, impacts: [.32, .51, .70], dash: { inA: .05, inB: .25, outA: .82, outB: .98, reach: .8 }, knock: .18 },
  light_palm: { action: 'light_palm', dur: .8, impacts: [.48], ranged: true, knock: .3 },
  light_palm_left: { action: 'light_palm_left', dur: .8, impacts: [.48], ranged: true, knock: .3 },
  light_volley: { action: 'light_volley', dur: 1.2, impacts: [.4, .52, .64], ranged: true, spread: .35, knock: .14 },
  light_nova: { action: 'light_nova', dur: 1.35, impacts: [.36, .44, .52, .6, .68, .76], ranged: true, spread: .8, knock: .1 },
};

const BEAST: Record<string, StyleSpec> = {
  pounce: { action: 'pounce', dur: 0.95, impacts: [0.6], dash: { inA: 0.26, inB: 0.58, outA: 0.7, outB: 0.98, reach: 0.8 }, knock: 0.4 },
  swipe: { action: 'swipe', dur: 0.85, impacts: [0.44], dash: { inA: 0.2, inB: 0.42, outA: 0.62, outB: 0.95, reach: 0.62 }, knock: 0.3 },
  slam: { action: 'slam', dur: 1.05, impacts: [0.52], dash: { inA: 0.3, inB: 0.5, outA: 0.7, outB: 1.0, reach: 0.58 }, shock: true, knock: 0.6 },
  gore: { action: 'gore', dur: 0.95, impacts: [0.46], dash: { inA: 0.24, inB: 0.46, outA: 0.7, outB: 1.0, reach: 0.78 }, knock: 0.7 },
  dive: { action: 'dive', dur: 0.95, impacts: [0.6], dash: { inA: 0.28, inB: 0.58, outA: 0.8, outB: 1.0, reach: 0.86 }, knock: 0.35 },
};

/** how steeply (rad, + = descending along the attack direction) each strike's cut crosses the screen on its impact frame */
const CUT_TILT: Record<string, number> = {
  slash: 0.62,
  slash_h: 0.03,
  slash_up: -0.78,
  heavy_slash: 1.1,
  thrust: 0,
  jump_slash: 1.35,
  spin_slash: 0.35,
  pounce: 0.9,
  swipe: 0.55,
  slam: 1.4,
  gore: -0.5,
  dive: 1.2,
};

const ease = (x: number): number => x * x * (3 - 2 * x);
const seg = (u: number, a: number, b: number): number => Math.min(1, Math.max(0, (u - a) / (b - a)));
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

export class CombatChoreography {
  constructor(private readonly vfx: CombatVFX, private readonly sound: SoundManager) {}

  /**
   * Keeps a body out of the world's walls (set by the game). A lunge, a knock-back or a side-step beside a house then
   * stops at the wall instead of sinking into it.
   */
  public collide: ((pos: THREE.Vector3, radius: number) => void) | null = null;

  private keepClear(c: Combatant): void {
    if (!this.collide) return;
    const y = c.root.position.y;
    this.collide(c.root.position, Math.min(1.6, Math.max(0.5, c.radius ?? 0.5)));
    c.root.position.y = y;
  }

  /** Picks the animation for an attack: species move for beasts, weapon + skill (+ variety) for humans. */
  public chooseStrike(a: Combatant, weapon: WeaponDefinition, skill: SkillDefinition | undefined, variant: number): Strike {
    if (a.beast) return a.beast.attackAction(!!skill);
    const t = skill?.animationType;
    if (a.human?.heroClass === 'boxer' && weapon.subType === 'Gauntlet') {
      const art = boxerArt(a.human.heroClass, weapon.subType, skill?.id);
      if (art?.strike) return art.strike;
      if (!skill) return (['boxer_jab', 'boxer_cross', 'boxer_hook'] as const)[Math.abs(variant) % 3];
      // Unrecognised gauntlet skills still use fists, never a sword animation.
      return t === 'spin_slash' ? 'boxer_flurry' : t === 'heavy_slash' || t === 'jump_slash' ? 'boxer_hook' : 'boxer_jab';
    }
    if (a.human?.heroClass === 'cavalier' && weapon.subType === 'Spear') {
      if (t === 'spin_slash' || t === 'rapid_shoot') return 'spear_flurry';
      if (t === 'heavy_slash' || t === 'jump_slash') return 'spear_heavy';
      if (!skill && Math.abs(variant) % 3 === 2) return 'spear_flurry';
      return 'spear_jab';
    }
    if (weapon.subType === 'Light') {
      if (t === 'fan_fire') return 'light_nova';
      if (t === 'rapid_shoot' || t === 'jump_shot') return 'light_volley';
      return Math.abs(variant) % 2 ? 'light_palm_left' : 'light_palm';
    }
    if (weapon.subType === 'Staff') {
      // the staff casts instead of aiming
      switch (t) {
        case 'rapid_shoot':
        case 'jump_shot':
          return 'cast_multi';
        case 'fan_fire':
          return 'cast_nova';
        default:
          return 'cast';
      }
    }
    if (weapon.category === 'firearm') {
      switch (t) {
        case 'rapid_shoot':
          return 'rapid';
        case 'snipe':
          return 'snipe';
        case 'fan_fire':
          return 'fan_fire';
        case 'jump_shot':
          return 'jump_shot';
        default:
          return 'shoot';
      }
    }
    switch (t) {
      case 'heavy_slash':
        return 'heavy_slash';
      case 'thrust':
        return 'thrust';
      case 'jump_slash':
        return 'jump_slash';
      case 'spin_slash':
        return 'spin_slash';
      default: {
        // plain attacks and quick slashes rotate through diagonal / horizontal / rising cuts for variety
        const v = ['slash', 'slash_h', 'slash_up'] as const;
        return v[Math.abs(variant) % v.length];
      }
    }
  }

  /** number of contact moments of a strike (multi-hit flurries / fan fire) */
  public impactCount(a: Combatant, s: Strike): number {
    return this.spec(a, s).impacts.length;
  }

  private spec(a: Combatant, s: Strike): StyleSpec {
    return a.beast ? BEAST[s] ?? BEAST.pounce : HUMAN[s as HumanStrike] ?? HUMAN.slash;
  }

  private progress(c: Combatant): number {
    return c.human ? c.human.actionProgress : c.beast ? c.beast.actionProgress : -1;
  }

  private play(c: Combatant, action: string, dur: number): void {
    if (c.human) c.human.playActionAnimation(action as never, dur);
    else if (c.beast) c.beast.playAction(action as CreatureAction, dur);
  }

  // =================================================================================================================
  public async attack(attacker: Combatant, target: Combatant, strike: Strike, h: AttackHooks): Promise<void> {
    const spec = this.spec(attacker, strike);
    const speed = Math.max(0.6, h.speed ?? 1);
    // monsters swing slower and heavier than beasts of normal size
    const dur = (spec.dur / speed) * (attacker.beast?.timeScale ?? 1);
    const home = attacker.home;
    const dir = _a.subVectors(target.home, home).setY(0);
    const dist = Math.max(0.5, dir.length());
    dir.normalize();
    const bigA = attacker.beast?.isMonster ? attacker.radius ?? 0 : 0;
    const bigT = target.beast?.isMonster ? target.radius ?? 0 : 0;
    const massK = target.beast?.isMonster ? 0.22 : 1; // a colossus is barely moved by a blow
    const dirV = dir.clone();
    const sideV = new THREE.Vector3(-dirV.z, 0, dirV.x);
    const yaw = Math.atan2(dirV.x, dirV.z);
    attacker.root.rotation.y = yaw;
    target.root.rotation.y = yaw + Math.PI;

    // ---- telegraph (enemy attacks): coil / aim while the player lines up the parry ----
    if (h.telegraph) {
      const ranged = !!spec.ranged;
      if (attacker.human) attacker.human.playActionAnimation(ranged ? 'aim' : 'windup', 1.2);
      else {
        attacker.beast?.playAction('roar', 1.0);
        if (attacker.beast?.isMonster) this.sound.playMonsterRoar(0.6, (attacker.beast as { species?: string }).species, true);
        else if(attacker.beast) this.sound.playCreatureCall(attacker.beast.audioKind, .8);
      }
      this.vfx.spawnAuraRing(attacker.home, ranged ? 0x38bdf8 : 0xf97316);
      const t0 = performance.now();
      await h.telegraph();
      const waited = performance.now() - t0;
      if (waited < 300) await sleep(300 - waited);
    }

    // ---- the strike ----
    h.onStrikeStart?.();
    this.play(attacker, spec.action, dur);
    // lunge toward the target but stop short of a big body (the hero never walks into a monster, nor it into the hero)
    const pairedDaggers = !!attacker.human?.offhandMuzzlePoint && attacker.human.heroClass === 'assassin';
    let lunge = dist * (spec.dash?.reach ?? 0);
    if (strike.startsWith('boxer_') && spec.dash) {
      lunge = Math.max(0, dist - Math.max(.4, target.radius ?? .4) - .65);
    } else if (strike.startsWith('spear_') && spec.dash) {
      lunge = Math.max(0, dist - bigT - 1.45);
    } else if (pairedDaggers && spec.dash) {
      // Short daggers must physically reach the defender, not stop at a fraction
      // of the arena and leave the target-side VFX looking like a thrown blade.
      lunge = Math.max(0, dist - Math.max(.4, target.radius ?? .4) - .55);
    } else if (bigA > 0 || bigT > 0) lunge = Math.max(0, Math.min(lunge, dist - bigA - bigT - (bigA > 0 ? 1.15 : 1.4)));
    const strikePos = new THREE.Vector3().copy(home).addScaledVector(dirV, lunge);
    const prev = new THREE.Vector3().copy(home);
    const n = spec.impacts.length;
    const fired = new Array<boolean>(n).fill(false);
    const punchWhooshed = new Array<boolean>(n).fill(false);
    let reacted = false;
    const reaction: Reaction | 'miss' = h.connects
      ? typeof h.reaction === 'function'
        ? h.reaction()
        : h.reaction
      : 'miss';
    let staggerUpgrade = false;
    let killed = false; // the final blow was lethal: the target collapses and is thrown back a little
    let deathSlide = 0;
    let slideDone = 0;
    let kb = 0; // knockback (m) of the target along the attack axis
    let akb = 0; // attacker recoil (parried)
    let dodgeT = -1;
    const dodgeSign = Math.random() < 0.5 ? -1 : 1;
    let trailStarted = false;
    let whooshed = false;

    // one moment of contact: the VFX / hit callback, the defender's flinch and the knock-back impulse
    const doImpact = (i: number, late: boolean): void => {
      fired[i] = true;
      const r = this.impact(attacker, target, spec, strike, i, n, h, reaction, sideV, late);
      if (i === n - 1 && r === 'stagger') staggerUpgrade = true;
      if (!h.connects) return;
      if (i === n - 1 && r === 'kill' && (reaction === 'hit' || reaction === 'guard')) {
        // the killing blow flows straight into the collapse - no flinch, no standing around at 0 HP
        killed = true;
        deathSlide = Math.max(0.4, spec.knock * (h.heavy || h.crit ? 2 : 1.4)) * massK;
        if (target.human) target.human.playDeath(1.15);
        else if (target.beast && !target.beast.isDead) target.beast.die();
        // the finisher: a deep slow-motion beat, a shock ring from the body and (for a blow that had no impact frame yet) the
        // frame itself - a colossus or a heavy / critical kill gets the longest, quietest beat
        const big = !!target.beast?.isMonster || h.heavy || h.crit;
        // (the blow's own impact frame already fired unless it was a guarded hit, a late (watchdog) one or a plain gunshot)
        const framed = !late && reaction !== 'guard' && (!spec.ranged || !attacker.human || h.crit);
        setTimeout(() => {
          TimeScale.slowMo(big ? 0.2 : 0.38, big ? 900 : 520);
          this.sound.playFinisher();
          if (!framed) {
            ImpactFx.trigger({
              kind: 'slash',
              power: big ? 3 : 2,
              at: target.home.clone().setY(target.home.y + (target.human ? 1.05 : 0.7)),
              angle: -ImpactFx.screenSign(attacker.home, target.home) * 0.8,
              cross: 'x',
              tint: h.color,
            });
          }
          this.vfx.spawnShockwave(target.home.clone(), h.color, big ? 2.6 : 1.6);
        }, late ? 0 : 120); // let the hit-stop crunch land first
        return;
      }
      if (reaction === 'hit') {
        kb += (((spec.knock * (h.heavy ? 1.2 : 1)) / n) * (n > 1 ? 1.6 : 1)) * massK;
        if (staggerUpgrade && i === n - 1) {
          if (target.human) target.human.playActionAnimation('stagger', 1.0);
          else target.beast?.playAction('hurt', 0.9);
        } else if (target.human) {
          target.human.playActionAnimation('hit', 0.42);
        } else {
          target.beast?.playAction('hurt', 0.5);
        }
      } else if (reaction === 'guard') {
        akb += 0.45;
      }
    };

    await new Promise<void>((resolve) => {
      let done = false;
      let watchdog = 0 as unknown as ReturnType<typeof setTimeout>;
      // Every impact is guaranteed to fire - even on a very slow device or if the tab is hidden (requestAnimationFrame
      // paused) - so damage, status effects and the turn flow never depend on the frame rate.
      const finish = (): void => {
        if (done) return;
        done = true;
        clearTimeout(watchdog);
        for (let i = 0; i < n; i++) if (!fired[i]) doImpact(i, true);
        resolve();
      };
      watchdog = setTimeout(finish, (dur * 12 + 4) * 1000 * TimeScale.watchdog);

      const step = (): void => {
        if (done) return;
        const dtS = TimeScale.frameDt;
        const u = this.progress(attacker);
        if (u < 0) {
          finish();
          return;
        }

        // blade ribbon + swoosh as the swing begins
        if (!trailStarted && attacker.human && !spec.ranged && !strike.startsWith('boxer_') && u >= Math.max(0.04, spec.impacts[0] - 0.22)) {
          trailStarted = true;
          this.vfx.startBladeTrail(attacker.human.effectTip, attacker.human.effectBase, h.color, dur * (pairedDaggers ? 0.3 : 0.62));
          if (!attacker.human.usesFullImportedHero && attacker.human.offhandMuzzlePoint && attacker.human.offhandTrailBase)
            this.vfx.startBladeTrail(attacker.human.offhandMuzzlePoint, attacker.human.offhandTrailBase, h.color, dur * 0.3);
        }
        if (strike.startsWith('boxer_')) {
          for (let i = 0; i < n; i++) {
            if (!punchWhooshed[i] && u >= Math.max(.05, spec.impacts[i] - .1)) {
              punchWhooshed[i] = true;
              this.sound.playDodgeWhoosh();
            }
          }
        } else if (!whooshed && !spec.ranged && u >= Math.max(0.05, spec.impacts[0] - 0.2)) {
          whooshed = true;
          this.sound.playSwordSlash(h.heavy || !!attacker.beast);
        }

        // root path: ease in to the strike point, hold through the impacts, ease back out
        if (spec.dash) {
          const d = spec.dash;
          const f = ease(seg(u, d.inA, d.inB)) - ease(seg(u, d.outA, d.outB));
          attacker.root.position.lerpVectors(home, strikePos, f);
          // A small weight shift before launch gives the lunge a readable anticipation beat.
          const coil = Math.sin(Math.PI * seg(u, 0, d.inB)) * (1 - ease(seg(u, d.inA, d.inB)));
          attacker.root.position.addScaledVector(dirV, -coil * (h.heavy ? 0.16 : 0.08));
          if (f > 0.05 && prev.distanceTo(attacker.root.position) > 0.35) {
            this.vfx.spawnDashTrail(prev, attacker.root.position, h.color);
            prev.copy(attacker.root.position);
          }
          if (f <= 0.02) prev.copy(attacker.root.position);
        }
        if (akb > 0.001) {
          attacker.root.position.addScaledVector(dirV, -akb);
          akb *= Math.exp(-dtS * 7);
        }
        this.keepClear(attacker);

        // defender: pre-impact reaction so the dodge / guard starts BEFORE the blow lands
        const first = spec.impacts[0];
        if (!reacted && u >= first - 0.13) {
          reacted = true;
          if (reaction === 'miss' || reaction === 'dodge') {
            dodgeT = 0;
            this.play(target, 'dodge', 0.5);
            this.sound.playDodgeWhoosh();
          } else if (reaction === 'guard') {
            if (target.human) target.human.playActionAnimation('guard', 0.6);
            else target.beast?.playAction('hurt', 0.4);
          }
        }
        if (dodgeT >= 0) {
          dodgeT += dtS / 0.46;
          const off = Math.sin(Math.PI * Math.min(1, dodgeT)) * 0.95 * dodgeSign;
          target.root.position.copy(target.home).addScaledVector(sideV, off).addScaledVector(dirV, kb);
          if (dodgeT >= 1) dodgeT = -1;
        } else {
          target.root.position.copy(target.home).addScaledVector(dirV, kb + slideDone);
        }
        this.keepClear(target);
        kb *= Math.exp(-dtS * 5.5);
        if (killed) slideDone += (deathSlide - slideDone) * (1 - Math.exp(-dtS * 7));

        // impacts
        for (let i = 0; i < n; i++) {
          if (!fired[i] && u >= spec.impacts[i]) doImpact(i, false);
        }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });

    // settle both combatants exactly on their marks
    attacker.root.position.copy(attacker.home);
    target.root.position.copy(target.home);
    if (killed) target.root.position.addScaledVector(dirV, deathSlide); // the body stays where it fell
    this.keepClear(attacker);
    this.keepClear(target);
    attacker.root.rotation.y = yaw;
  }

  // =================================================================================================================
  /** Impact frame for the last connecting slash of a strike: every landed cut flashes; heavy / multi-hit finishers and crits hit harder. */
  private cutFrame(attacker: Combatant, target: Combatant, strike: Strike, count: number, h: AttackHooks): void {
    let power: 1 | 2 | 3 = h.crit ? 3 : h.heavy || count > 1 || strike === 'heavy_slash' || strike === 'jump_slash' || strike === 'slam' ? 2 : 1;
    if (!attacker.human) power = Math.min(power, 2) as 1 | 2 | 3; // claws and fangs never get the full crit treatment
    if (h.quiet) {
      if (!h.crit) return;
      power = 2;
    }
    const sgn = ImpactFx.screenSign(attacker.home, target.home);
    const tilt = CUT_TILT[strike] ?? 0.5;
    const at = target.home.clone().setY(target.home.y + (target.human ? 1.05 : 0.7));
    if (target.beast?.isMonster && (target.radius ?? 0) > 0) {
      _b.subVectors(attacker.home, target.home).setY(0).normalize();
      at.addScaledVector(_b, (target.radius ?? 0) * 0.8);
      at.y = target.home.y + Math.min((target.height ?? 0) * 0.34, 2.2);
    }
    ImpactFx.trigger({
      kind: 'slash',
      power,
      at,
      angle: -sgn * tilt + (Math.random() - 0.5) * 0.16,
      cross: strike === 'spin_slash' ? 'x' : strike === 'swipe' ? 'twin' : null,
      tint: h.color,
    });
  }

  // =================================================================================================================
  /** One moment of contact: muzzle flash / tracer or blade arc, sparks, shock, shake, hit-stop. */
  private impact(
    attacker: Combatant,
    target: Combatant,
    spec: StyleSpec,
    strike: Strike,
    index: number,
    count: number,
    h: AttackHooks,
    reaction: Reaction | 'miss',
    side: THREE.Vector3,
    late: boolean
  ): void | 'stagger' | 'kill' {
    const tp = target.home.clone();
    const bigT = target.beast?.isMonster ? target.radius ?? 0 : 0;
    const bigA = attacker.beast?.isMonster ? attacker.radius ?? 0 : 0;
    if (bigT > 0) {
      // blows land on the flank of a colossus that faces the attacker, at chest height
      _b.subVectors(attacker.home, target.home).setY(0).normalize();
      tp.addScaledVector(_b, bigT * 0.8);
      tp.y += Math.min((target.height ?? 0) * 0.22, 1.7);
    }
    const connects = h.connects && reaction !== 'dodge';
    const lastHit = index === count - 1;
    if (spec.ranged && attacker.human) {
      // muzzle -> a point spread across the target's body (fan fire sweeps a wide arc; misses fly wide)
      const muzzle = _b;
      const celestial = strike.startsWith('light_');
      if (celestial) attacker.human.handWorld(muzzle, strike === 'light_palm_left' || (count > 1 && index % 2 === 1) ? 'left' : 'right');
      else attacker.human.effectTip.getWorldPosition(muzzle);
      const k = count > 1 ? index / (count - 1) - 0.5 : 0;
      const lateral = (spec.spread ?? 0) * k * 2 + (connects ? 0 : (index % 2 ? 1 : -1) * 1.1);
      const aim = tp.clone().addScaledVector(side, lateral);
      aim.y = tp.y + 0.2 + Math.random() * 1.0;
      const aimFlat = aim.clone();
      const kind = attacker.human.visualRangedKind;
      if (celestial) this.vfx.spawnCelestialLance(muzzle.clone(), aimFlat, attacker.human.rangedTint ?? h.color, h.heavy || strike === 'light_nova');
      else this.vfx.spawnMuzzleFlashAndTracer(muzzle.clone(), new THREE.Vector3(aimFlat.x, aimFlat.y, aimFlat.z), h.crit && lastHit, attacker.human.rangedTint, kind);
      if (celestial) this.sound.playCastBolt(h.heavy);
      else if (kind === 'bow') this.sound.playBowShot(h.heavy);
      else if (kind === 'staff') this.sound.playCastBolt(h.heavy || strike === 'cast_nova');
      else this.sound.playGunshot(h.heavy);
      if (connects) {
        if (celestial) this.vfx.spawnAuraRing(tp, attacker.human.rangedTint ?? h.color);
        this.vfx.spawnImpactSparks(aim.clone().setY(tp.y), h.crit && lastHit);
        this.vfx.spawnImpactPop(aim.clone().setY(tp.y), h.color, h.crit && lastHit);
        this.sound.playHit(h.crit && lastHit);
      } else {
        this.vfx.spawnImpactSparks(aim.clone().setY(tp.y - 0.9), false);
      }
      if (connects && !late) TimeScale.hitStop(count > 1 ? 24 : h.heavy ? 90 : 50);
      // gun crit: the final connecting shot hijacks the screen with an impact frame
      if (connects && !late && lastHit && h.crit && reaction !== 'guard' && attacker.human) {
        ImpactFx.trigger({
          kind: 'gun',
          power: 3,
          at: aim.clone().setY(tp.y + 1.05),
          angle: ImpactFx.screenAngle(muzzle, aim),
          tint: h.color,
        });
      }
    } else {
      // melee / beast: crescent + sparks at the target, plus a ground shock for leaps and slams
      if (connects) {
        const spinTilt = strike === 'spin_slash' ? (index - 1) * 0.5 : 0;
        if (strike.startsWith('boxer_')) {
          this.vfx.spawnAuraRing(tp, h.color);
        } else if (strike.startsWith('spear_') && attacker.human) {
          const tip = attacker.human.effectTip.getWorldPosition(new THREE.Vector3());
          this.vfx.spawnSpearThrust(tip, target.root.position.clone().setY(tp.y + .95), h.color);
        } else this.vfx.spawnSlashArc(tp.clone().addScaledVector(side, spinTilt), h.color, h.heavy || strike === 'jump_slash', attacker.root.position, CUT_TILT[strike] ?? 0.5);
        this.vfx.spawnImpactSparks(tp, h.crit && lastHit);
        this.vfx.spawnImpactPop(tp, h.color, h.crit || h.heavy);
        this.sound.playHit(h.crit && lastHit);
        if (!late) TimeScale.hitStop(h.crit ? 120 : count > 1 ? 36 : h.heavy ? 95 : 62);
        if (lastHit && !late && reaction !== 'guard' && !strike.startsWith('boxer_')) this.cutFrame(attacker, target, strike, count, h);
      } else {
        // The swing remains visible on a miss, but no hit flash or contact sparks are shown.
        const whiff = tp.clone().addScaledVector(side, 0.8);
        if (strike.startsWith('boxer_')) { /* fist travels visibly; no blade arc on a whiff */ }
        else if (strike.startsWith('spear_') && attacker.human) this.vfx.spawnSpearThrust(attacker.human.effectTip.getWorldPosition(new THREE.Vector3()), whiff.clone().setY(tp.y + .95), h.color);
        else this.vfx.spawnSlashArc(whiff, h.color, false, attacker.root.position, CUT_TILT[strike] ?? 0.5);
        this.sound.playMiss();
      }
      if (spec.shock && index === 0) {
        const landing = attacker.root.position.clone().setY(attacker.home.y);
        if (bigA > 0) {
          _b.subVectors(target.home, attacker.root.position).setY(0).normalize();
          landing.addScaledVector(_b, bigA * 0.9);
        }
        this.vfx.spawnShockwave(landing, h.color, (h.heavy ? 1.2 : 1) * (bigA > 0 ? 2.2 : 1));
      }
    }
    return h.onImpact(index, count);
  }
}
