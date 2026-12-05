// The five companion combos. Each one is a short film with the hero and his beast against the foe, directed by the same
// UltimateDirector as the ultimates (camera keys, cues, damage contacts) but on a clock of its own: u runs 0..1 over `dur` seconds.
// Everything is placed in polar coordinates round the FOE (angle, radius, height), scaled by its size, so one script works on a
// boar and on a colossus. Angle 0 is the hero's side of the foe, + is toward his left.
import * as THREE from 'three';
import type { UltDef } from '../world/ronin/ultBeats';
import type { ComboSpec, Cue, Ease, Key, UltCtx, UltScript } from './ultTypes';
import type { BoxerComboLine } from '../core/VoiceBank';
import { CineOverlay } from '../ui/CineOverlay';

const TAU = Math.PI * 2;
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (x: number): number => x * x * (3 - 2 * x);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const wrapA = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const EASE: Record<Ease, (t: number) => number> = { lin: (t) => t, in: (t) => t * t, out: (t) => 1 - (1 - t) * (1 - t), io: smooth };

const POOL = Array.from({ length: 96 }, () => new THREE.Vector3());
let poolI = 0;
const tv = (): THREE.Vector3 => POOL[poolI++ % POOL.length];
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _e = new THREE.Euler();

// ------------------------------------------------------------------------------------------------------------------------
// routes: polar waypoints round the foe
// ------------------------------------------------------------------------------------------------------------------------
interface Wp {
  u: number;
  a: number;
  r: number;
  y: number;
  e: Ease;
  hop: number;
}
/** waypoint: at film time u be at angle a, radius r, height y (arriving with easing e and a hop of `hop` m in the middle of the leg) */
const W = (u: number, a: number, r: number, y = 0, e: Ease = 'io', hop = 0): Wp => ({ u, a, r, y, e, hop });

function evalRoute(c: UltCtx, rt: Wp[], u: number, out: THREE.Vector3): THREE.Vector3 {
  let i = 0;
  while (i + 1 < rt.length && rt[i + 1].u <= u) i++;
  const A = rt[i];
  const B = rt[i + 1];
  if (!B) return c.ringE(A.a, A.r, A.y, out);
  const t = clamp01((u - A.u) / (B.u - A.u));
  const w = EASE[B.e](t);
  return c.ringE(lerp(A.a, B.a, w), lerp(A.r, B.r, w), lerp(A.y, B.y, w) + B.hop * Math.sin(Math.PI * t), out);
}

interface Dims {
  /** size factor, limited */
  ks: number;
  fr: number;
  /** the beast at the foe's flank */
  near: number;
  /** the hero within reach of the foe */
  hnear: number;
  /** the circle the beast runs round the foe */
  ring: number;
  /** height of the foe's top (where the leaps end) */
  top: number;
  mid: number;
}
function dims(c: UltCtx): Dims {
  const ks = Math.max(1, Math.min(c.k, 3.4));
  const fr = c.foeR;
  return { ks, fr, near: fr * 0.95 + 0.9 * ks, hnear: fr * 0.9 + 1.0 * ks, ring: fr * 1.05 + 2.3 * ks + 0.4, top: Math.min(c.foeTop * 0.8 + 0.8, 7.5), mid: Math.min(c.foeTop * 0.5, 4.5) };
}
/** a gun-hero keeps his distance (he fires from where he stands); a blade-hero goes in */
const hr = (c: UltCtx, r: number): number => (c.gun ? Math.max(c.dist * 0.85, r + 2.2) : r);
const hy = (c: UltCtx, y: number): number => (c.gun ? Math.min(y, 1.6) : y);

interface Marks {
  aB: number;
  rB: number;
  yB: number;
  aH: number;
  rH: number;
}
function marks(c: UltCtx): Marks {
  const d = (p: THREE.Vector3): number => Math.hypot(p.x - c.E.x, p.z - c.E.z);
  return { aB: c.beast ? c.angE(c.B) : 0.35, rB: c.beast ? d(c.B) : c.dist, yB: c.beast ? c.B.y - c.E.y : 0, aH: c.angE(c.H), rH: d(c.H) };
}

interface Drive {
  beast: Wp[];
  hero: Wp[];
  /** how fast the beast's legs run (null = stands) */
  gait: (u: number) => number | null;
  /** the beast looks at the foe in this stretch (otherwise it looks where it runs) */
  face?: (u: number) => boolean;
  /** pitch the body from its own climb / dive */
  autoPitch?: boolean;
  /** forced pitch (somersault) */
  tilt?: (u: number) => number;
  /** the beast is a flicker of streaks in this stretch */
  flick?: (u: number) => boolean;
}
interface St {
  byaw: number;
  hyaw: number;
  pitch: number;
  prev: THREE.Vector3;
  side: THREE.Vector3;
  D: Drive;
  dm: Dims;
  mk: Marks;
  trail: THREE.Vector3;
  [k: string]: unknown;
}
const S = (c: UltCtx): St => c.st as unknown as St;

function setup(c: UltCtx): void {
  const st = S(c);
  st.byaw = c.beast ? c.beast.root.rotation.y : 0;
  st.hyaw = c.hero.root.rotation.y;
  st.pitch = 0;
  st.prev = c.B.clone();
  st.trail = c.B.clone();
  st.side = new THREE.Vector3(c.B.x - c.H.x, 0, c.B.z - c.H.z);
  if (st.side.lengthSq() < 0.04) st.side.copy(c.l);
  st.side.normalize();
  st.dm = dims(c);
  st.mk = marks(c);
}

const yawTo = (c: UltCtx, from: THREE.Vector3): number => Math.atan2(c.E.x - from.x, c.E.z - from.z);
const turnTo = (prev: number, want: number, dt: number, rate: number): number => prev + wrapA(want - prev) * Math.min(1, dt * rate);

function drive(c: UltCtx, dt: number): void {
  const st = S(c);
  const D = st.D;
  const u = c.u;
  if (c.beast) {
    evalRoute(c, D.beast, u, _a);
    const mv = _b.subVectors(_a, st.prev).setY(0);
    let want = st.byaw;
    if (D.face?.(u)) want = yawTo(c, _a);
    else if (mv.lengthSq() > 4e-4) want = Math.atan2(mv.x, mv.z);
    st.byaw = turnTo(st.byaw, want, dt, 18);
    let pitch = st.pitch;
    if (D.tilt) pitch = D.tilt(u);
    else if (D.autoPitch && dt > 0) {
      const hs = Math.hypot(mv.x, mv.z);
      const vy = _a.y - st.prev.y;
      const want2 = THREE.MathUtils.clamp(Math.atan2(-vy, Math.max(0.05, hs)), -1.1, 1.3) * clamp01(Math.hypot(hs, vy) / (0.9 * Math.max(dt * 6, 0.05)));
      pitch = lerp(pitch, want2, Math.min(1, dt * 9));
    } else pitch = lerp(pitch, 0, Math.min(1, dt * 8));
    st.pitch = pitch;
    st.prev.copy(_a);
    c.placeBeast(_a, st.byaw, pitch, 0);
    c.gait(D.gait(u));
    if (D.flick) c.beast.root.visible = !D.flick(u) || Math.floor(u * 900) % 2 === 0;
  }
  evalRoute(c, D.hero, u, _c);
  st.hyaw = turnTo(st.hyaw, yawTo(c, _c), dt, 12);
  c.placeHero(_c, st.hyaw);
}

// ------------------------------------------------------------------------------------------------------------------------
// camera + cue helpers
// ------------------------------------------------------------------------------------------------------------------------
type P3 = () => THREE.Vector3;
// (a big foe stands among rocks: its lens never sits lower than a third of its size)
const P = (c: UltCtx, a: number, r: number, y: number): P3 => () => {
  const ks = Math.min(c.k, 3.4);
  return c.ringE(a, r, Math.max(y, 0.35 * ks) + Math.max(0, ks - 1.8) * 3.4, tv());
};
const LF = (c: UltCtx, dy = 0): P3 => () => tv().copy(c.foeNow).setY(c.foeNow.y + dy);
const LB = (c: UltCtx, dy = 0.8): P3 => () => tv().copy(c.bp).setY(c.bp.y + dy);
const LH = (c: UltCtx, dy = 0): P3 => () => tv().copy(c.chest).setY(c.chest.y + dy);
const LM = (c: UltCtx, w: number, dy = 0): P3 => () => {
  const v = tv().lerpVectors(c.bp, c.foeNow, w);
  v.y += dy;
  return v;
};
/** relative to the beast: side = away from the hero, up, fwd = toward the foe */
const BR = (c: UltCtx, side: number, up: number, fwd: number): P3 => () => tv().copy(c.bp).addScaledVector(S(c).side, side).addScaledVector(c.f, fwd).setY(c.bp.y + up);
/** relative to the beast along its own facing: fwd = ahead of it, side = to its right, up */
const BF = (c: UltCtx, fwd: number, side: number, up: number): P3 => () => {
  const y = S(c).byaw;
  // (halfway to the foe at most: a colossus stands farther off than a man)
  fwd = Math.min(fwd, 0.5 * Math.hypot(c.foeNow.x - c.bp.x, c.foeNow.z - c.bp.z));
  return tv()
    .copy(c.bp)
    .addScaledVector(_a.set(Math.sin(y), 0, Math.cos(y)), fwd)
    .addScaledVector(_c.set(Math.cos(y), 0, -Math.sin(y)), side)
    .setY(c.bp.y + up);
};
/** the pair at their marks, seen from behind and a little to the side (lat > 0 = the beast's side): the foe waits in the distance between them */
const TEAM = (c: UltCtx, back: number, lat: number, up: number): P3 => () =>
  tv().addVectors(c.hp, c.bp).multiplyScalar(0.5).addScaledVector(c.f, -back).addScaledVector(S(c).side, lat).setY(c.hp.y + up);
const TLOOK = (c: UltCtx, fwd: number, y: number): P3 => () => tv().addVectors(c.hp, c.bp).multiplyScalar(0.5).addScaledVector(c.f, fwd).setY(c.hp.y + y);
/** a flare for a landing: ring, sparks, a glint and a thin short column (the stock burst's thick column hides the foe from a close lens) */
function pop(c: UltCtx, pos: THREE.Vector3, color: number, k = 1): void {
  c.vfx.spawnShockwave(pos.clone(), color, 1.3 * Math.min(k, 2));
  c.vfx.spawnImpactSparks(tv().copy(pos).setY(pos.y + 0.8), true);
  c.fx.glint(tv().copy(pos).setY(pos.y + 1.1 * k), color, 1.5 * k, 0.5);
  c.fx.pillar(pos, 5 * k, 0.2 * k, color, 0.6);
}

interface ShotOpt {
  e?: Ease;
  roll?: number;
  sh?: number;
  path?: (t: number, out: THREE.Vector3) => void;
  lw?: (w: number) => number;
}
/** a shot is a cut to its first key and a move to its second */
function shot(keys: Key[], u0: number, u1: number, p0: P3, l0: P3, f0: number, p1: P3, l1: P3, f1: number, o: ShotOpt = {}): void {
  keys.push({ u: u0, p: p0, l: l0, fov: f0, cut: true, roll: o.roll ?? 0, sh: o.sh ?? 0 });
  keys.push({ u: u1, p: p1, l: l1, fov: f1, e: o.e ?? 'io', roll: o.roll ?? 0, sh: o.sh ?? 0, path: o.path, lw: o.lw });
}

/** hero pose: the sword's, or the gun's */
const BOXER_ACTIONS: Record<string, string> = {
  windup: 'boxer_guard', cast: 'boxer_guard', guard: 'boxer_guard',
  slash: 'boxer_jab', slash_h: 'boxer_hook', slash_up: 'boxer_cross', heavy_slash: 'boxer_hook',
  spin_slash: 'boxer_flurry', rapid: 'boxer_flurry', thrust: 'boxer_cross', jump_slash: 'boxer_combo',
};
const act = (c: UltCtx, blade: string, gun: string, dur: number): void => {
  const action = c.hero.heroClass === 'boxer' ? (BOXER_ACTIONS[blade] ?? blade) : (c.gun ? gun : blade);
  c.hero.playActionAnimation(action as never, dur);
};

function beastAct(c: UltCtx, kind: Parameters<NonNullable<UltCtx['beast']>['playAction']>[0], dur: number): void {
  c.beast?.playAction(kind, dur);
}

/** the hero's cut (a blade) or burst of shots (a gun) at the foe */
function heroStrike(c: UltCtx, angle: number, power = 1): void {
  if (c.hero.heroClass === 'boxer') {
    const impact = c.foeNow.clone().addScaledVector(c.up, -1.2);
    c.vfx.spawnImpactPop(impact, c.color, power > 1.1);
    c.fx.glint(c.foeNow, 0xffe6ab, 0.8 * power, 0.25);
  } else if (c.gun) {
    c.fx.bloom(c.muzzle, c.color, 0.7 * power, 0.12);
    c.fx.beam(c.muzzle, c.foeNow, 0.035 * power, c.color, 0.12, 0.02);
    c.fx.glint(c.foeNow, 0xffffff, 0.8 * power, 0.25);
    c.sound.playGunshot(power > 1.1);
  } else {
    c.line(c.foeNow, angle, 2.8 * power, 0.26, 0.4);
    c.trail(0.4);
    c.sound.playUltCut();
  }
}

const hue = (h: number): number => new THREE.Color().setHSL(((h % 1) + 1) % 1, 0.85, 0.62).getHex();
const spot = (c: UltCtx, a: number, r: number, y = 0): THREE.Vector3 => c.ringE(a, r, y, tv());

// ========================================================================================================================
// WOLF · Moonfang Rush — the pack hunts. The wolf howls a moon into the sky, runs a ring of moonlight round the foe, the two cross
// it from opposite flanks, and they meet above its head in one great crescent cut.
// ========================================================================================================================
const WOLF_DEF: UltDef = { id: 'combo_wolf', action: 'none', dur: 6.8, impacts: [0.43, 0.545, 0.6, 0.775], name: 'Moonfang Rush', tag: 'Pack Hunt · Combo' };
const MOON = 0xbfe3ff;

const wolf: UltScript = {
  eye: [0, 0.01, 0.02, 0.03],
  keys(c) {
    setup(c);
    const st = S(c);
    const D = st.dm;
    const M = st.mk;
    const RL = D.ring;
    const n = RL < 6 ? 1 : 0;
    const A0 = M.aB + 0.7;
    const AS = 1.0;
    const lap = ((AS - A0) % TAU + TAU) % TAU + TAU * n;
    const T = A0 + lap - AS; // the unwrapped turn count carried through the rest of the beast's route
    st.D = {
      beast: [
        W(0, M.aB, M.rB, M.yB),
        W(0.12, M.aB, M.rB, M.yB),
        W(0.17, A0, RL, 0, 'out'),
        W(0.395, A0 + lap, RL, 0, 'lin'),
        W(0.43, AS + T, D.near, 0, 'in'),
        W(0.5, 2.2 + T, D.near + 0.3 * D.ks, 0, 'io', 0.9),
        W(0.6, 2.5 + T, D.near, 0, 'io', 0.4),
        W(0.69, 2.0 + T, RL * 0.9, 0, 'io'),
        W(0.775, 0.45 + T, D.fr * 0.4 + 0.4, D.top, 'out', 1.4),
        W(0.86, 0.9 + T, D.near + 1.5 * D.ks, 0, 'in'),
        W(1, M.aB + T, M.rB, M.yB, 'io'),
      ],
      hero: [
        W(0, M.aH, M.rH),
        W(0.385, M.aH, M.rH),
        W(0.425, -0.8, hr(c, D.hnear), 0, 'out'),
        W(0.47, -0.5, hr(c, D.hnear)),
        W(0.545, -1.3, hr(c, D.hnear)),
        W(0.62, -1.6, hr(c, D.hnear + 1.2)),
        W(0.69, -1.2, hr(c, D.hnear + 2.6)),
        W(0.775, -0.3, hr(c, D.hnear), hy(c, D.top * 0.9), 'out', c.gun ? 0.3 : 0.7),
        W(0.86, 0.1, hr(c, D.hnear + 2.0), 0, 'in'),
        W(1, M.aH, M.rH),
      ],
      gait: (x) => (x >= 0.13 && x < 0.42 ? 1.6 : x >= 0.44 && x < 0.69 ? 1.3 : x >= 0.86 && x < 0.97 ? 0.9 : null),
      face: (x) => x >= 0.425 && x < 0.62,
      autoPitch: true,
    };
    const k: Key[] = [];
    // the pair at their marks, the foe waiting in the distance between them: the wolf throws back its head
    shot(k, 0, 0.12, TEAM(c, 4.4, 1.7, 1.1), TLOOK(c, 2.2, 1.0), 48, TEAM(c, 3.2, 1.4, 1.3), TLOOK(c, 2.8, 1.2), 40);
    // the ring run: the camera circles the other way round the foe, low and close
    const rr = RL * 1.4 + 1.2 * D.ks;
    const rh = 1.5 + 0.4 * D.ks;
    shot(k, 0.12, 0.4, P(c, -0.3, rr, rh), LF(c, 0.4), 54, P(c, -2.5, rr, rh), LF(c, 0.4), 54, {
      e: 'lin',
      roll: 0.06,
      path: (t, out) => {
        c.ringE(lerp(-0.3, -2.5, t), rr, rh, out);
      },
    });
    shot(k, 0.4, 0.5, P(c, 0.0, RL * 1.3 + D.ks, 1.5 * D.ks), LF(c), 46, P(c, 0.25, RL * 1.15 + 0.8 * D.ks, 1.4 * D.ks), LF(c), 42);
    shot(k, 0.5, 0.65, P(c, -2.3, D.near + 3.2 * D.ks, 0.8), LF(c, 0.3), 54, P(c, -1.2, D.near + 3.4 * D.ks, 0.9), LF(c, 0.4), 48, { roll: -0.07 });
    shot(k, 0.65, 0.775, P(c, -0.2, RL * 1.2, 0.35), LM(c, 0.55, 0.3), 52, P(c, -0.1, RL * 1.2 + D.ks, 0.45), LM(c, 0.6, 0.5), 40, { sh: 0.2 });
    shot(k, 0.775, 0.86, P(c, -0.9, D.near + 2.6 * D.ks, D.top * 0.7), LF(c, 0.4 * D.ks), 40, P(c, -1.1, D.near + 3.0 * D.ks, D.top * 0.8), LF(c, 0.4 * D.ks), 44, { sh: 0.25 });
    shot(k, 0.86, 1, P(c, -1.3, RL * 1.6, 1.8 * D.ks), LF(c, 0.5), 50, P(c, -1.5, RL * 2.2, 2.4 * D.ks), LF(c, 0.5), 54);
    return k;
  },
  cues(c) {
    const RL = dims(c).ring;
    void RL;
    return [
      {
        u: 0.004,
        fn: () => {
          act(c, 'windup', 'aim', 2.6);
          beastAct(c, 'roar', 1.3);
          c.sound.playBuff(true);
          c.fx.pillar(c.F_(0, -c.foeMid, 0), 16, 0.5, MOON, 1.8);
          c.fx.converge(c.beast!.root, 0x9fd8ff, 1.0, 16, 1.4);
        },
      },
      {
        u: 0.06,
        fn: () => {
          // the moon rises over the foe
          c.fx.crescent(c.F_(0, c.foeTop + 7, 0), _e.set(0, c.sg > 0 ? 0.4 : -0.4, 0.6), 4.6, MOON, 4.2);
          c.flash(0x9fd8ff, 260, 0.4);
          c.sound.playUltTick(0.7);
        },
      },
      {
        u: 0.13,
        fn: () => {
          c.fx.glint(c.bp, 0xffffff, 1.6, 0.4);
          c.sound.playDodgeWhoosh();
        },
      },
      { u: 0.395, fn: () => { act(c, 'slash', 'fan_fire', 0.55); beastAct(c, 'pounce', 0.5); c.sound.playDodgeWhoosh(); } },
      { u: 0.5, fn: () => { act(c, 'spin_slash', 'rapid', 0.95); beastAct(c, 'swipe', 0.45); } },
      { u: 0.565, fn: () => beastAct(c, 'swipe', 0.42) },
      { u: 0.69, fn: () => { act(c, 'jump_slash', 'jump_shot', 1.1); beastAct(c, 'pounce', 1.0); c.sound.playUltTick(1.6); } },
      { u: 0.9, fn: () => { act(c, 'victory', 'victory', 1.4); beastAct(c, 'roar', 1.2); c.fx.pillar(c.bp, 10, 0.4, MOON, 1.4); } },
    ];
  },
  tick(c, u, dt) {
    drive(c, dt);
    // the wolf leaves a ring of moonlight where it ran
    if (c.beast && u > 0.14 && u < 0.62) {
      const prev = S(c).trail;
      if (prev.distanceToSquared(c.bp) > 0.3) {
        c.fx.smear(prev, c.bp, 0x9fd8ff, 1.0 + 0.3 * S(c).dm.ks, 0.7);
        prev.copy(c.bp);
      }
    } else S(c).trail.copy(c.bp);
  },
  hit(c, i) {
    c.sound.playHit(i === 3);
    if (i === 0) {
      heroStrike(c, 0.6);
      c.fx.bloom(c.foeNow, MOON, 2.2, 0.25);
      c.fx.glint(c.foeNow, 0xffffff, 2.0, 0.4);
      c.frame(2, 'slash', 0.5, 'x');
      c.react('stagger', 0.8);
      c.shake(0.35, 0.25);
      c.stop(70);
    } else if (i === 1 || i === 2) {
      heroStrike(c, i === 1 ? -0.5 : 0.9, 0.9);
      // three claw rakes at once
      for (let k = -1; k <= 1; k++) c.line(tv().copy(c.foeNow).addScaledVector(c.screenDir(1.9), k * 0.35 * Math.max(1, c.k * 0.5)), 0.7 + k * 0.08, 2.4, 0.16, 0.35);
      c.fx.debris(c.E, 10, 0x9fd8ff, 0.6, 0.8);
      c.react('flinch', 1.1);
      c.shake(0.3, 0.2);
      c.stop(50);
    } else {
      c.fx.crescent(c.foeNow, _e.set(0.35, 0.25, -0.5), 3.2 * Math.min(c.k, 2.5) + 1.5, 0xe6f4ff, 0.6);
      c.fx.pillar(c.E, 16, 0.7 * Math.min(c.k, 2), 0xcfeaff, 1.1);
      pop(c, c.E, 0x9fd8ff, 1.3);
      heroStrike(c, -0.7, 1.3);
      c.frame(3, c.gun ? 'gun' : 'slash', -0.55, c.gun ? null : 'x');
      c.flash(0xe6f4ff, 240, 0.45);
      c.sound.playSlamBoom();
      c.react('launch', 1);
      c.shake(0.7, 0.55);
      c.slow(0.3, 520);
      c.stop(130);
    }
  },
};

// ========================================================================================================================
// HAWK · Skyfall Volley — the hawk climbs into the sun and dives, strafes the foe in three runs while the hero lays down fire,
// climbs again and comes down as a golden comet as the hero strikes from the front.
// ========================================================================================================================
const HAWK_DEF: UltDef = { id: 'combo_hawk', action: 'none', dur: 6.6, impacts: [0.34, 0.5, 0.55, 0.6, 0.82], name: 'Skyfall Volley', tag: 'Sky Hunt · Combo' };
const GOLD = 0xffd24a;

const hawk: UltScript = {
  eye: [0, 0.01, 0.02, 0.03],
  keys(c) {
    setup(c);
    const st = S(c);
    const D = st.dm;
    const M = st.mk;
    const alt = D.top + 4.5 * D.ks + 3;
    const low = 1.3 + 0.5 * D.ks;
    const pass = D.near + 0.2 * D.ks;
    st.D = {
      beast: [
        W(0, M.aB, M.rB, M.yB),
        W(0.03, M.aB, M.rB, M.yB),
        W(0.28, 1.3, D.ring * 1.1, alt, 'io', 0),
        W(0.34, 0.3, D.fr * 0.5 + 0.7, D.mid, 'in'),
        W(0.42, -1.5, D.ring * 0.9, low, 'out'),
        W(0.47, -1.15, pass, low),
        W(0.5, 0.0, pass, low, 'lin'),
        W(0.52, 1.15, pass, low, 'lin'),
        W(0.55, 0.0, pass, low, 'lin'),
        W(0.57, -1.15, pass, low, 'lin'),
        W(0.6, 0.0, pass, low, 'lin'),
        W(0.62, 1.15, pass, low, 'lin'),
        W(0.78, 2.4, D.ring * 0.6, alt + 3, 'in'),
        W(0.82, 0.25, D.fr * 0.3 + 0.2, D.mid * 0.9, 'in'),
        W(0.9, 0.7, D.ring * 0.8, 2.5 + D.ks, 'out'),
        W(1, M.aB, M.rB, M.yB, 'io'),
      ],
      hero: [
        W(0, M.aH, M.rH),
        W(0.3, M.aH, M.rH),
        W(0.44, -1.7, hr(c, D.hnear + 1.4), 0, 'io'),
        W(0.64, -1.7, hr(c, D.hnear + 1.4), 0, 'io'),
        W(0.7, -0.5, hr(c, D.hnear + 2.6), 0, 'io'),
        W(0.82, -0.25, hr(c, D.hnear), hy(c, D.top * 0.85), 'out', c.gun ? 0.2 : 0.8),
        W(0.92, 0.1, hr(c, D.hnear + 2.4), 0, 'in'),
        W(1, M.aH, M.rH),
      ],
      gait: () => 1,
      autoPitch: true,
    };
    const k: Key[] = [];
    shot(k, 0, 0.14, TEAM(c, 4.2, 1.6, 1.1), TLOOK(c, 2.2, 1.0), 50, TEAM(c, 3.2, 1.3, 1.5), TLOOK(c, 2.6, 1.6), 42);
    // the hawk climbs into the sun
    shot(k, 0.14, 0.3, P(c, 0.6, D.ring * 1.2 + 1.5 * D.ks, 1.0), LB(c, 0), 46, P(c, 0.45, D.ring * 1.2 + 1.5 * D.ks, 1.0), LB(c, 0), 34, { e: 'lin' });
    // the dive: the foe low in frame, the hawk drops through it
    shot(k, 0.3, 0.47, P(c, -1.9, D.ring * 1.25 + 1.2 * D.ks, 1.2), LM(c, 0.55, 0.4), 50, P(c, -1.7, D.ring * 1.2 + 1.2 * D.ks, 1.3), LF(c, 0.8), 44);
    shot(k, 0.47, 0.62, P(c, 0.25, D.ring * 1.6 + 2.2 * D.ks, 0.9 * D.ks), LF(c, 0.5), 52, P(c, -0.2, D.ring * 1.5 + 2.2 * D.ks, 1.1 * D.ks), LF(c, 0.6), 48, { roll: -0.05 });
    shot(k, 0.62, 0.78, P(c, -2.3, D.ring * 0.9, 0.6), LB(c, 0), 44, P(c, -2.1, D.ring * 1.0, 0.6), LB(c, 0), 34, { e: 'lin' });
    shot(k, 0.78, 0.86, P(c, -1.6, D.near + 3.2 * D.ks, 1.0 * D.ks), LF(c, 1), 44, P(c, -1.7, D.near + 3.6 * D.ks, 1.0 * D.ks), LF(c, 0.5), 38, { sh: 0.25 });
    shot(k, 0.86, 1, P(c, -2.0, D.ring * 1.7, 3 * D.ks), LF(c, 0.8), 50, P(c, -2.2, D.ring * 2.3, 3.4 * D.ks), LF(c, 0.8), 56);
    return k;
  },
  cues(c) {
    return [
      { u: 0.004, fn: () => { act(c, 'cast', 'aim', 1.4); beastAct(c, 'roar', 0.8); c.sound.playBuff(true); c.fx.converge(c.beast!.root, GOLD, 0.9, 14, 1.0); } },
      { u: 0.04, fn: () => { pop(c, c.bp, GOLD, 0.6); c.fx.debris(c.bp, 8, GOLD, 0.4, 0.6); c.sound.playDodgeWhoosh(); } },
      { u: 0.285, fn: () => { act(c, 'rapid', 'rapid', 0.9); beastAct(c, 'dive', 0.5); c.sound.playUltTick(1.4); } },
      { u: 0.45, fn: () => { act(c, 'slash', 'fan_fire', 0.7); } },
      { u: 0.5, fn: () => { beastAct(c, 'swipe', 0.4); } },
      { u: 0.545, fn: () => { beastAct(c, 'swipe', 0.4); act(c, 'slash_h', 'rapid', 0.6); } },
      { u: 0.59, fn: () => { beastAct(c, 'swipe', 0.4); act(c, 'slash_up', 'fan_fire', 0.6); } },
      { u: 0.66, fn: () => { c.fx.glint(c.bp, 0xffffff, 1.8, 0.4); c.sound.playDodgeWhoosh(); } },
      { u: 0.72, fn: () => { act(c, 'jump_slash', 'jump_shot', 1.0); c.fx.pillar(c.F_(0, -c.foeMid, 0), 30, 0.6, 0xfff0b0, 1.2); c.sound.playCannonCharge(); } },
      { u: 0.775, fn: () => { beastAct(c, 'dive', 0.9); c.flash(GOLD, 240, 0.5); } },
      { u: 0.93, fn: () => { act(c, 'victory', 'victory', 1.2); beastAct(c, 'roar', 0.9); } },
    ];
  },
  tick(c, u, dt) {
    drive(c, dt);
    // the hawk draws a golden line behind it while it dives and strafes
    const st = S(c);
    const diving = (u > 0.28 && u < 0.62) || (u > 0.78 && u < 0.9);
    if (diving && c.beast) {
      if (st.trail.distanceToSquared(c.bp) > 0.12) {
        c.fx.smear(st.trail, c.bp, GOLD, 0.6 + 0.2 * st.dm.ks, 0.55);
        st.trail.copy(c.bp);
      }
    } else st.trail.copy(c.bp);
  },
  hit(c, i) {
    c.sound.playHit(i === 4);
    if (i === 0) {
      c.fx.beam(tv().copy(c.bp).setY(c.bp.y + 4), c.foeNow, 0.2, GOLD, 0.25, 0.02);
      pop(c, c.foeNow, GOLD, 0.7);
      c.fx.debris(c.E, 12, 0xd9a441, 0.8, 1.0);
      c.fx.glint(c.foeNow, 0xffffff, 1.8, 0.35);
      heroStrike(c, 0.4, 0.9);
      c.frame(1, 'gun', 0.3);
      c.react('stagger', 0.8);
      c.shake(0.3, 0.22);
      c.stop(60);
    } else if (i <= 3) {
      c.line(c.foeNow, 0.3 + i * 0.7, 2.6, 0.2, 0.35);
      c.fx.glint(c.foeNow, 0xffe9a0, 1.2, 0.3);
      c.fx.debris(c.foeNow, 6, GOLD, 0.4, 0.6);
      heroStrike(c, -0.6 + i * 0.4, 0.8);
      c.react('flinch', 0.9);
      c.shake(0.22, 0.15);
      c.stop(40);
    } else {
      c.fx.beam(c.F_(0, 40, 0), c.foeNow, 0.35 * Math.min(c.k, 2), 0xfff0b0, 0.55, 0.02);
      c.fx.pillar(c.E, 40, 0.7 * Math.min(c.k, 2), 0xffe27a, 1.1);
      pop(c, c.E, GOLD, 1.5);
      c.fx.groundCrack(c.E, 3.5 * Math.min(c.k, 2.5), GOLD, 1.4);
      c.fx.debris(c.E, 22, GOLD, 1.2, 1.4);
      heroStrike(c, -0.8, 1.3);
      c.frame(3, c.gun ? 'gun' : 'slash', -0.6, c.gun ? null : 'x');
      c.flash(0xfff0b0, 240, 0.5);
      c.sound.playSlamBoom();
      c.react('launch', 1);
      c.shake(0.8, 0.6);
      c.slow(0.3, 500);
      c.stop(130);
    }
  },
};

// ========================================================================================================================
// LYNX · Cinder Fury — the lynx flash-steps round the foe, raking it from three sides while the hero cuts through the gaps; the
// hero flings the foe skyward and the lynx comes down as a wheel of fire.
// ========================================================================================================================
const LYNX_DEF: UltDef = { id: 'combo_lynx', action: 'none', dur: 6.4, impacts: [0.26, 0.34, 0.42, 0.6, 0.8], name: 'Cinder Fury', tag: 'Flash Pounce · Combo' };
const EMBER = 0xff7a1a;

const lynx: UltScript = {
  eye: [0, 0.01, 0.02, 0.03],
  keys(c) {
    setup(c);
    const st = S(c);
    const D = st.dm;
    const M = st.mk;
    const out = D.near + 1.4 * D.ks;
    st.D = {
      beast: [
        W(0, M.aB, M.rB, M.yB),
        W(0.15, M.aB, M.rB, M.yB),
        W(0.18, 1.4, out, 0, 'lin'),
        W(0.26, 1.4, D.near, 0, 'out'),
        W(0.3, 1.4, out, 0, 'lin'),
        W(0.31, -1.2, out, 0, 'lin'),
        W(0.34, -1.2, D.near, 0, 'out'),
        W(0.385, -1.2, out, 0, 'lin'),
        W(0.395, -3.0, out, 0, 'lin'),
        W(0.42, -3.0, D.near, 0, 'out'),
        W(0.47, -3.0, out, 0, 'io'),
        W(0.62, -0.8, D.near + 2.4 * D.ks, 0, 'io'),
        W(0.7, 0.5, D.ring * 1.1, 0, 'io'),
        W(0.8, 0.15, D.fr * 0.3 + 0.5, D.top * 0.8 + 1, 'io', 2.4),
        W(0.86, 0.5, D.near + 1.6 * D.ks, 0, 'in'),
        W(1, M.aB, M.rB, M.yB, 'io'),
      ],
      hero: [
        W(0, M.aH, M.rH),
        W(0.2, M.aH, M.rH),
        W(0.23, -0.6, hr(c, D.hnear), 0, 'out'),
        W(0.3, 0.5, hr(c, D.hnear)),
        W(0.38, -0.4, hr(c, D.hnear)),
        W(0.45, 0.0, hr(c, D.hnear + 0.2)),
        W(0.58, 0.0, hr(c, D.hnear + 0.2)),
        W(0.68, -0.6, hr(c, D.hnear + 1.8)),
        W(0.8, -0.2, hr(c, D.hnear), hy(c, D.top * 0.7 + 0.8), 'out', c.gun ? 0.2 : 0.8),
        W(0.9, 0.1, hr(c, D.hnear + 2.2), 0, 'in'),
        W(1, M.aH, M.rH),
      ],
      gait: () => null,
      face: () => true,
      flick: (x) => (x > 0.17 && x < 0.2) || (x > 0.3 && x < 0.33) || (x > 0.385 && x < 0.41),
      tilt: (x) => (x > 0.68 && x < 0.82 ? smooth(clamp01((x - 0.68) / 0.12)) * TAU : 0),
    };
    const k: Key[] = [];
    shot(k, 0, 0.17, TEAM(c, 3.6, 1.5, 0.9), TLOOK(c, 2.2, 0.9), 44, TEAM(c, 2.8, 1.2, 1.0), TLOOK(c, 2.8, 1.0), 38);
    shot(k, 0.17, 0.3, P(c, 0.1, D.ring * 1.5 + 1.8 * D.ks, 1.3), LF(c, 0.4), 48, P(c, 0.5, D.ring * 1.3 + 1.6 * D.ks, 1.2), LF(c, 0.4), 42);
    shot(k, 0.3, 0.38, P(c, 0.4, D.near + 3.2 * D.ks, 0.8), LF(c, 0.5), 48, P(c, 0.2, D.near + 2.8 * D.ks, 0.9), LF(c, 0.5), 44, { roll: 0.06 });
    shot(k, 0.38, 0.47, P(c, -0.5, D.near + 3.8 * D.ks, 1.9), LF(c, 0.6), 50, P(c, -0.3, D.near + 3.4 * D.ks, 1.7), LF(c, 0.7), 46, { roll: -0.05 });
    shot(k, 0.47, 0.62, P(c, -1.2, D.near + 3.4 * D.ks, 0.6), LF(c, 0.8), 54, P(c, -1.4, D.near + 4.2 * D.ks, 0.9), LF(c, 1.0), 48);
    shot(k, 0.62, 0.8, P(c, -1.7, D.ring * 1.3 + 1.6 * D.ks, 1.8 * D.ks), LM(c, 0.5, 0.6), 52, P(c, -1.5, D.ring * 1.1 + 1.2 * D.ks, 1.5 * D.ks), LM(c, 0.6, 0.6), 44, { sh: 0.2 });
    shot(k, 0.8, 0.88, P(c, -1.4, D.near + 3.0 * D.ks, 1.0), LF(c, 0.3), 40, P(c, -1.5, D.near + 3.4 * D.ks, 1.1), LF(c, 0.3), 44, { sh: 0.25 });
    shot(k, 0.88, 1, P(c, -1.6, D.ring * 1.7, 2.4 * D.ks), LF(c, 0.8), 50, P(c, -1.8, D.ring * 2.2, 2.8 * D.ks), LF(c, 0.8), 54);
    return k;
  },
  cues(c) {
    return [
      { u: 0.004, fn: () => { act(c, 'windup', 'aim', 1.0); beastAct(c, 'taunt', 0.9); c.fx.chargeGlow(c.beast!.headGroup, EMBER, 0.9, 1.0); c.sound.playBuff(true); } },
      { u: 0.16, fn: () => { pop(c, c.bp, EMBER, 0.7); c.sound.playDodgeWhoosh(); } },
      { u: 0.22, fn: () => { beastAct(c, 'pounce', 0.5); act(c, 'slash', 'rapid', 0.55); } },
      { u: 0.295, fn: () => { c.sound.playDodgeWhoosh(); } },
      { u: 0.3, fn: () => { beastAct(c, 'swipe', 0.4); act(c, 'slash_h', 'fan_fire', 0.55); } },
      { u: 0.385, fn: () => { c.sound.playDodgeWhoosh(); beastAct(c, 'swipe', 0.4); act(c, 'thrust', 'rapid', 0.55); } },
      { u: 0.53, fn: () => { act(c, 'slash_up', 'rapid', 0.7); } },
      { u: 0.66, fn: () => { act(c, 'jump_slash', 'jump_shot', 1.0); beastAct(c, 'pounce', 1.0); c.sound.playUltTick(1.4); } },
      { u: 0.92, fn: () => { act(c, 'victory', 'victory', 1.2); beastAct(c, 'roar', 1.0); } },
    ];
  },
  tick(c, u, dt) {
    drive(c, dt);
    const st = S(c);
    if (c.beast) {
      // the flash-steps: the lynx is a streak of fire between its stops
      const moving = (u > 0.17 && u < 0.2) || (u > 0.3 && u < 0.33) || (u > 0.385 && u < 0.41);
      if (moving) {
        c.fx.smear(st.trail, c.bp, EMBER, 1.0, 0.45);
        st.trail.copy(c.bp);
      } else st.trail.copy(c.bp);
      // embers fly off the wheel
      if (u > 0.7 && u < 0.82 && Math.floor(u * 160) !== st.ember) {
        st.ember = Math.floor(u * 160);
        c.fx.glint(c.bp, hue(0.07 + 0.05 * Math.sin(u * 90)), 0.9, 0.4);
      }
    }
  },
  hit(c, i) {
    c.sound.playHit(i === 4);
    if (i <= 2) {
      const ang = [2.4, 0.4, 1.4][i];
      pop(c, c.foeNow, EMBER, 0.6);
      c.fx.bloom(c.foeNow, 0xffb060, 1.8, 0.22);
      for (let k = -1; k <= 1; k++) c.line(tv().copy(c.foeNow).addScaledVector(c.screenDir(ang + 1.57), k * 0.28 * Math.max(1, c.k * 0.5)), ang, 2.6, 0.17, 0.4);
      c.fx.debris(c.E, 8, EMBER, 0.6, 0.8);
      heroStrike(c, -ang, 0.8);
      c.frame(1, 'slash', ang, null);
      c.react(i === 2 ? 'stagger' : 'flinch', 1);
      c.shake(0.28, 0.2);
      c.stop(55);
    } else if (i === 3) {
      c.line(c.foeNow, 1.2, 3.4, 0.3, 0.45);
      heroStrike(c, 1.2, 1.2);
      pop(c, c.foeNow, 0xffd27a, 1.0);
      c.frame(2, 'slash', 1.2, null);
      c.react('launch', 1);
      c.shake(0.4, 0.3);
      c.stop(90);
    } else {
      c.fx.groundCrack(c.E, 3.4 * Math.min(c.k, 2.5), EMBER, 1.6);
      c.fx.pillar(c.E, 24, 0.7 * Math.min(c.k, 2), 0xff9a3a, 1.1);
      pop(c, c.E, EMBER, 1.5);
      c.fx.vortex(c.E, 1.5 * Math.min(c.k, 2), 5, EMBER, 1.0);
      c.fx.debris(c.E, 20, 0xff5a1f, 1.1, 1.3);
      heroStrike(c, -0.9, 1.3);
      c.frame(3, c.gun ? 'gun' : 'slash', -0.8, c.gun ? null : 'x');
      c.flash(0xffb060, 240, 0.5);
      c.sound.playSlamBoom();
      c.react('blown', 1);
      c.shake(0.75, 0.55);
      c.slow(0.3, 500);
      c.stop(130);
    }
  },
};

// ========================================================================================================================
// BEAR · Earthbreaker — the bear rears and roars, charges and slams the foe skyward; the hero vaults over the bear's back and strikes
// the airborne foe, and the bear's second slam and his landing break the ground together.
// ========================================================================================================================
const BEAR_DEF: UltDef = { id: 'combo_bear', action: 'none', dur: 6.6, impacts: [0.38, 0.62, 0.8], name: 'Earthbreaker', tag: 'Iron Maul · Combo' };
const AMBER = 0xf5b13b;
const DUST = 0xcaa472;

const bear: UltScript = {
  eye: [0, 0.01, 0.02, 0.03],
  keys(c) {
    setup(c);
    const st = S(c);
    const D = st.dm;
    const M = st.mk;
    const apex = Math.min(D.top * 0.9 + 1.2, 6.5);
    st.D = {
      beast: [
        W(0, M.aB, M.rB, M.yB),
        W(0.15, M.aB, M.rB, M.yB),
        W(0.36, 0.45, D.near + 0.8 * D.ks, 0, 'in'),
        W(0.5, 0.5, D.near + 1.7 * D.ks, 0, 'io'),
        W(0.6, 0.4, D.near + 1.1 * D.ks, 0, 'io'),
        W(0.8, 0.4, D.near + 0.9 * D.ks, 0, 'in'),
        W(1, M.aB, M.rB, M.yB, 'io'),
      ],
      hero: [
        W(0, M.aH, M.rH),
        W(0.15, M.aH, M.rH),
        W(0.4, -0.1, hr(c, D.near + 3.4 * D.ks), 0, 'in'),
        W(0.5, -0.1, hr(c, D.near + 3.4 * D.ks), 0),
        W(0.62, -0.15, hr(c, D.hnear + 0.2), hy(c, apex), 'out', c.gun ? 0.2 : 1.2),
        W(0.7, -0.15, hr(c, D.hnear + 1.1), 0, 'in'),
        W(0.8, -0.15, hr(c, D.hnear + 1.1), 0),
        W(1, M.aH, M.rH, 0, 'io'),
      ],
      gait: (x) => (x > 0.15 && x < 0.36 ? 1.2 : null),
      face: (x) => x > 0.36,
    };
    const k: Key[] = [];
    shot(k, 0, 0.09, TEAM(c, 4.8, 2.0, 1.2), TLOOK(c, 2.2, 1.0), 50, TEAM(c, 4.0, 1.8, 1.3), TLOOK(c, 2.6, 1.1), 46);
    // the roar, from in front of the bear
    shot(k, 0.09, 0.17, BF(c, 4.6, 1.5, 0.9), LB(c, 1.7), 52, BF(c, 3.6, 1.3, 1.0), LB(c, 1.9), 42);
    shot(k, 0.17, 0.38, P(c, 1.4, D.near + 5.4 * D.ks, 0.9), LM(c, 0.45, 0.7), 54, P(c, 1.0, D.near + 4.6 * D.ks, 1.1), LM(c, 0.6, 0.6), 46, { e: 'out' });
    shot(k, 0.38, 0.5, P(c, -0.9, D.near + 4.4 * D.ks, 1.6), LF(c, 0.8), 52, P(c, -1.0, D.near + 4.8 * D.ks, 2.0), LF(c, D.top * 0.5 + 1.4), 52, { sh: 0.35 });
    shot(k, 0.5, 0.62, P(c, -1.5, D.near + 3.4 * D.ks, 0.8), LF(c, 1.4), 56, P(c, -1.6, D.near + 3.8 * D.ks, 1.0), LF(c, 1.6), 48, { sh: 0.1 });
    shot(k, 0.62, 0.8, P(c, -1.3, D.near + 3.8 * D.ks, 0.35), LF(c, 0.9), 42, P(c, -1.3, D.near + 3.6 * D.ks, 0.45), LF(c, 1.0), 38, { sh: 0.5 });
    shot(k, 0.8, 1, P(c, -1.4, D.ring * 1.7, 2.4 * D.ks), LF(c, 0.8), 54, P(c, -1.6, D.ring * 2.2, 2.9 * D.ks), LF(c, 0.8), 56, { sh: 0.3 });
    return k;
  },
  cues(c) {
    return [
      { u: 0.004, fn: () => { act(c, 'guard', 'aim', 1.0); beastAct(c, 'roar', 1.2); c.sound.playBuff(true); c.fx.groundCrack(c.bp, 3.0, AMBER, 1.4); c.fx.debris(c.bp, 12, 0xb08968, 0.6, 1.0); } },
      { u: 0.05, fn: () => c.shake(0.25, 0.6) },
      { u: 0.17, fn: () => { c.flash(AMBER, 200, 0.3); c.sound.playUltTick(0.6); } },
      { u: 0.325, fn: () => beastAct(c, 'slam', 0.7) },
      { u: 0.34, fn: () => act(c, 'heavy_slash', 'fan_fire', 0.7) },
      { u: 0.5, fn: () => { act(c, 'jump_slash', 'jump_shot', 1.1); c.sound.playUltTick(1.0); } },
      { u: 0.56, fn: () => beastAct(c, 'dodge', 0.6) },
      { u: 0.75, fn: () => beastAct(c, 'slam', 0.6) },
      { u: 0.92, fn: () => { act(c, 'victory', 'victory', 1.2); beastAct(c, 'roar', 1.2); } },
    ];
  },
  tick(c, u, dt) {
    drive(c, dt);
    // each stride of the charge shakes the ground
    if (u > 0.17 && u < 0.36) {
      const step = Math.floor(((u - 0.17) / 0.19) * 7);
      if (step !== S(c).step) {
        S(c).step = step;
        c.vfx.spawnFootstepDust(c.bp, true);
        c.shake(0.1 + 0.2 * ((u - 0.17) / 0.19), 0.12);
        c.sound.playSlamBoom();
      }
    }
  },
  hit(c, i) {
    c.sound.playHit(i === 2);
    if (i === 0) {
      pop(c, c.E, DUST, 1.3);
      c.fx.groundCrack(c.E, 3.2 * Math.min(c.k, 2.5), AMBER, 1.3);
      c.fx.debris(c.E, 18, 0xa07850, 1.1, 1.2);
      heroStrike(c, 0.3, 1.0);
      c.frame(2, 'slash', 0.2, null);
      c.sound.playSlamBoom();
      c.react('launch', 1);
      c.shake(0.6, 0.45);
      c.stop(110);
    } else if (i === 1) {
      c.fx.glint(c.foeNow, 0xffffff, 2.0, 0.35);
      heroStrike(c, -1.0, 1.4);
      c.line(c.foeNow, -1.1, 3.6, 0.34, 0.45);
      c.frame(2, c.gun ? 'gun' : 'slash', -1.1, null);
      c.react('stagger', 1);
      c.shake(0.5, 0.3);
      c.stop(90);
    } else {
      c.fx.groundCrack(c.E, 6.0 * Math.min(c.k, 2.5), AMBER, 1.8);
      pop(c, c.E, DUST, 1.9);
      c.fx.pillar(c.E, 22, 0.9 * Math.min(c.k, 2), 0xffd27a, 1.1);
      c.fx.debris(c.E, 28, 0xa07850, 1.5, 1.6);
      c.fx.vortex(c.E, 2.2 * Math.min(c.k, 2), 4, DUST, 0.9);
      heroStrike(c, -0.5, 1.4);
      c.frame(3, c.gun ? 'gun' : 'slash', -0.4, c.gun ? null : 'x');
      c.flash(0xffe0a0, 260, 0.5);
      c.sound.playSlamBoom();
      c.react('blown', 1.3);
      c.shake(0.9, 0.7);
      c.slow(0.3, 520);
      c.stop(150);
    }
  },
};

// ========================================================================================================================
// STAG · Aether Stampede — the stag lights a rune circle and charges straight through the foe with a rainbow of aether behind it,
// leaps and sheds light while the hero cuts inside a vortex, and at the end fires a beam from its antlers as the hero thrusts along
// it. The light that is left heals him.
// ========================================================================================================================
const STAG_DEF: UltDef = { id: 'combo_stag', action: 'none', dur: 6.8, impacts: [0.36, 0.5, 0.55, 0.82], name: 'Aether Stampede', tag: 'Spirit Hunt · Combo' };
const AETHER = 0x5eead4;

const stag: UltScript = {
  eye: [0, 0.01, 0.02, 0.03],
  keys(c) {
    setup(c);
    const st = S(c);
    const D = st.dm;
    const M = st.mk;
    const apex = Math.min(D.top * 0.7 + 1.5, 6);
    const lapA = c.gun ? 0.9 : TAU;
    st.D = {
      beast: [
        W(0, M.aB, M.rB, M.yB),
        W(0.17, M.aB, M.rB, M.yB),
        W(0.19, 1.7, D.near + 5.5 * D.ks, 0, 'lin'),
        W(0.35, 0.2, D.near * 0.8, 0, 'in'),
        W(0.36, 0.2, 0.5, 0, 'lin'),
        W(0.36, 0.2 + Math.PI, 0.5, 0, 'lin'),
        W(0.43, 0.2 + Math.PI, D.near + 4.2 * D.ks, 0, 'out'),
        W(0.62, 0.2 + TAU, D.fr * 0.4 + 0.5, apex, 'io', 2.0),
        W(0.7, 0.5 + TAU, D.near + 2.4 * D.ks, 0, 'in'),
        W(0.86, 0.5 + TAU, D.near + 2.4 * D.ks, 0),
        W(1, M.aB + TAU, M.rB, M.yB, 'io'),
      ],
      hero: [
        W(0, M.aH, M.rH),
        W(0.28, M.aH, M.rH),
        W(0.36, -0.9, hr(c, D.hnear + 0.4), 0, 'out'),
        W(0.42, -0.9, hr(c, D.hnear + 0.4)),
        W(0.6, -0.9 - lapA, hr(c, D.hnear + 0.4), 0, 'io'),
        W(0.72, -0.2 - TAU, hr(c, D.hnear + 3.4), 0, 'io'),
        W(0.82, -0.1 - TAU, hr(c, D.hnear), 0, 'in'),
        W(0.9, -0.1 - TAU, hr(c, D.hnear + 1.4), 0, 'out'),
        W(1, M.aH - TAU, M.rH, 0, 'io'),
      ],
      gait: (x) => (x > 0.17 && x < 0.44 ? 1.4 : null),
      face: (x) => x > 0.62,
    };
    const k: Key[] = [];
    shot(k, 0, 0.17, TEAM(c, 4.4, 1.7, 1.1), TLOOK(c, 2.2, 1.1), 50, TEAM(c, 3.6, 1.4, 1.4), TLOOK(c, 2.6, 1.3), 42);
    shot(k, 0.17, 0.36, P(c, 2.6, D.near + 7.5 * D.ks, 1.4), LB(c, 0.8), 54, P(c, 1.0, D.near + 7.0 * D.ks, 1.5), LF(c, 0.8), 44, { e: 'in' });
    shot(k, 0.36, 0.5, P(c, -0.6, D.near + 5.0 * D.ks, 3.8 * D.ks), LF(c, D.top * 0.5 + 0.8), 56, P(c, -1.6, D.near + 5.0 * D.ks, 4.2 * D.ks), LF(c, D.top * 0.5), 54, { roll: 0.05 });
    shot(k, 0.5, 0.64, P(c, -2.8, D.near + 5.0 * D.ks, 3.0 * D.ks), LF(c, D.top * 0.5), 54, P(c, -3.5, D.near + 5.4 * D.ks, 2.4 * D.ks), LF(c, D.top * 0.55), 52);
    shot(k, 0.64, 0.82, P(c, -1.3, D.ring * 1.3 + 1.0 * D.ks, 1.5), LM(c, 0.5, 0.8), 50, P(c, -1.2, D.ring * 1.15 + 1.0 * D.ks, 1.5), LM(c, 0.55, 0.9), 42, { sh: 0.2 });
    shot(k, 0.82, 1, P(c, -1.4, D.ring * 1.7, 2.4 * D.ks), LF(c, 0.8), 52, P(c, -1.6, D.ring * 2.2, 2.8 * D.ks), LF(c, 0.8), 54);
    return k;
  },
  cues(c) {
    return [
      {
        u: 0.004,
        fn: () => {
          act(c, 'cast', 'aim', 1.2);
          beastAct(c, 'roar', 1.1);
          c.sound.playBuff(true);
          c.fx.converge(c.beast!.root, AETHER, 1.0, 18, 1.5);
          c.fx.groundCrack(c.bp, 2.8, AETHER, 1.6);
        },
      },
      { u: 0.05, fn: () => { for (let k = 0; k < 4; k++) c.fx.pillar(tv().copy(c.bp).add(_b.set(Math.cos(k * 1.57) * 3.0, 0, Math.sin(k * 1.57) * 3.0)), 6, 0.1, hue(k * 0.25), 1.3); } },
      { u: 0.17, fn: () => { c.flash(AETHER, 220, 0.35); c.sound.playDodgeWhoosh(); } },
      { u: 0.3, fn: () => { beastAct(c, 'gore', 0.8); act(c, 'slash', 'rapid', 0.6); } },
      { u: 0.4, fn: () => { act(c, 'spin_slash', 'fan_fire', 1.0); c.fx.vortex(c.F_(0, -c.foeMid, 0), 2.2 * Math.min(c.k, 2), 5, AETHER, 2.0); beastAct(c, 'pounce', 1.0); } },
      { u: 0.66, fn: () => { act(c, 'thrust', 'snipe', 0.9); beastAct(c, 'roar', 0.9); c.fx.chargeGlow(c.beast!.headGroup, AETHER, 0.8, 1.2); c.sound.playCannonCharge(); } },
      { u: 0.92, fn: () => act(c, 'victory', 'victory', 1.2) },
    ];
  },
  tick(c, u, dt) {
    drive(c, dt);
    const st = S(c);
    // the aether it gallops through leaves a spectrum behind it
    if (u > 0.19 && u < 0.43 && c.beast) {
      if (st.trail.distanceToSquared(c.bp) > 0.1) {
        c.fx.smear(st.trail, c.bp, hue(u * 6), 1.3, 0.8);
        st.trail.copy(c.bp);
      }
    } else st.trail.copy(c.bp);
    // the halo it sheds in the leap: motes of light
    if (u > 0.46 && u < 0.62 && c.beast && Math.floor(u * 90) !== st.mote) {
      st.mote = Math.floor(u * 90);
      c.fx.glint(c.bp, hue(u * 9), 0.8, 0.5);
    }
  },
  hit(c, i) {
    c.sound.playHit(i === 3);
    if (i === 0) {
      pop(c, c.foeNow, AETHER, 1.0);
      c.fx.bloom(c.foeNow, 0xd9fff7, 2.0, 0.25);
      c.fx.glint(c.foeNow, 0xffffff, 1.8, 0.4);
      heroStrike(c, 0.5, 1.0);
      c.frame(2, 'slash', 0.4, null);
      c.react('launch', 0.9);
      c.shake(0.5, 0.35);
      c.stop(90);
    } else if (i === 1 || i === 2) {
      c.line(c.foeNow, 0.5 + i * 0.9, 2.8, 0.22, 0.4);
      c.fx.glint(c.foeNow, hue(i * 0.3), 1.4, 0.35);
      c.fx.debris(c.foeNow, 6, AETHER, 0.4, 0.6);
      heroStrike(c, -0.5 - i * 0.4, 0.9);
      c.react('flinch', 0.9);
      c.shake(0.25, 0.18);
      c.stop(45);
    } else {
      c.fx.beam(c.muzzle, c.foeNow, 0.25 * Math.min(c.k, 1.8), 0xd9fff7, 0.6, 0.02);
      c.fx.beam(tv().copy(c.bp).setY(c.bp.y + 1.8), c.foeNow, 0.35 * Math.min(c.k, 1.8), AETHER, 0.6, 0.02);
      pop(c, c.E, AETHER, 1.6);
      c.fx.pillar(c.E, 26, 0.7 * Math.min(c.k, 2), 0xd9fff7, 1.1);
      c.fx.debris(c.E, 20, 0xb8fff0, 1.0, 1.3);
      heroStrike(c, 0.1, 1.3);
      c.frame(3, c.gun ? 'gun' : 'slash', 0.1, c.gun ? null : 'twin');
      c.flash(0xd9fff7, 240, 0.5);
      c.sound.playSlamBoom();
      c.react('blown', 1.2);
      c.shake(0.7, 0.55);
      c.slow(0.3, 520);
      c.stop(130);
    }
  },
};

export interface ComboDef extends ComboSpec {
  species: string;
  /** damage multiplier on top of the shared formula */
  power: number;
  /** the colour of the show */
  color: number;
  /** how the damage is shared between the contacts (sums to 1) */
  shares: number[];
  /** what else the combo does besides damage */
  extra: 'bleed' | 'expose' | 'stun' | 'weaken' | 'heal';
  /** one short line for the tooltip */
  desc: string;
}

export const COMBOS: Record<string, ComboDef> = {
  wolf: { species: 'wolf', def: WOLF_DEF, script: wolf, power: 1.0, color: 0x9fd8ff, shares: [0.2, 0.14, 0.14, 0.52], extra: 'bleed', desc: 'Moonlit ring, cross rakes, crescent leap. Bleeds.' },
  hawk: { species: 'hawk', def: HAWK_DEF, script: hawk, power: 1.05, color: 0xffd24a, shares: [0.14, 0.09, 0.09, 0.09, 0.59], extra: 'expose', desc: 'Strafing dives, comet strike. Exposes.' },
  lynx: { species: 'lynx', def: LYNX_DEF, script: lynx, power: 1.05, color: 0xff7a1a, shares: [0.11, 0.11, 0.11, 0.2, 0.47], extra: 'stun', desc: 'Flash-steps, wheel of fire. May stun.' },
  bear: { species: 'bear', def: BEAR_DEF, script: bear, power: 1.15, color: 0xf5b13b, shares: [0.28, 0.22, 0.5], extra: 'weaken', desc: 'Charge, launch, double quake. Weakens.' },
  stag: { species: 'stag', def: STAG_DEF, script: stag, power: 0.95, color: 0x5eead4, shares: [0.22, 0.12, 0.12, 0.54], extra: 'heal', desc: 'Rune stampede, antler beam. Heals you.' },
};

// The rarer companions use the same director contract, with their own named
// attack and rider. These rigs can all play the shared choreographic actions.
COMBOS.dragon = { ...COMBOS.lynx, species: 'dragon', def: { ...COMBOS.lynx.def, id: 'combo_dragon', name: 'Dragonfire Covenant', tag: 'Dragon · Combo' }, color: 0xff7136, extra: 'stun', desc: 'A dragonfire assault with a chance to stun.' };
COMBOS.koi = { ...COMBOS.stag, species: 'koi', def: { ...COMBOS.stag.def, id: 'combo_koi', name: 'Moonwater Accord', tag: 'Koi · Combo' }, color: 0x60dfe3, extra: 'heal', desc: 'A moonlit current that also heals you.' };
COMBOS.manta = { ...COMBOS.hawk, species: 'manta', def: { ...COMBOS.hawk.def, id: 'combo_manta', name: 'Tempest Wing', tag: 'Manta · Combo' }, color: 0x77d8ff, extra: 'expose', desc: 'A sweeping aerial strike that exposes the foe.' };
COMBOS.serpent = { ...COMBOS.wolf, species: 'serpent', def: { ...COMBOS.wolf.def, id: 'combo_serpent', name: 'Undertow Coil', tag: 'Serpent · Combo' }, color: 0x4ccfca, extra: 'weaken', desc: 'A circling assault that weakens the foe.' };
COMBOS.angler = { ...COMBOS.bear, species: 'angler', def: { ...COMBOS.bear.def, id: 'combo_angler', name: 'Abyssal Ambush', tag: 'Angler · Combo' }, color: 0xc084fc, extra: 'expose', desc: 'A deepwater ambush that exposes the foe.' };

/** A single coordinated film for the hero and both active companions. The caller owns the second rig and restores it. */
export function makeTrioCombo(primary: ComboDef, partner: import('../world/AnimalRig').AnimalRig, partnerColor: number, partnerGait: (speed: number | null) => void): ComboDef {
  const start = partner.root.position.clone();
  const route: Wp[] = [];
  const previous = start.clone();
  const partnerPos = new THREE.Vector3();
  const partnerDelta = new THREE.Vector3();
  let yaw = partner.root.rotation.y;
  const spec: UltScript = {
    eye: [0, 0.01, 0.02, 0.03],
    keys(c) {
      setup(c);
      const st = S(c), d = st.dm, m = st.mk;
      st.D = {
        beast: [W(0, m.aB, m.rB, m.yB), W(0.12, m.aB, m.rB, m.yB), W(0.3, 1.25, d.ring, 0, 'out'), W(0.43, 1.1, d.near, 0, 'in', 0.4), W(0.58, 2.0, d.ring, 0, 'out'), W(0.76, 0.9, d.near, d.mid * 0.35, 'in', 0.8), W(0.9, 1.1, d.ring, 0, 'out'), W(1, m.aB, m.rB, m.yB)],
        hero: [W(0, m.aH, m.rH), W(0.2, m.aH, m.rH), W(0.48, -0.5, hr(c, d.hnear), 0, 'out'), W(0.62, -0.8, hr(c, d.hnear + 1)), W(0.76, -0.15, hr(c, d.hnear), hy(c, d.mid * 0.3), 'in', c.gun ? 0 : 0.5), W(0.9, -0.4, hr(c, d.hnear + 2)), W(1, m.aH, m.rH)],
        gait: u => (u > 0.13 && u < 0.39) || (u > 0.48 && u < 0.72) ? 1.25 : null,
        face: u => u > 0.38 && u < 0.5 || u > 0.72 && u < 0.85,
        autoPitch: true,
      };
      const bAngle = c.angE(start);
      const bRadius = Math.hypot(start.x - c.E.x, start.z - c.E.z);
      route.splice(0, route.length, W(0, bAngle, bRadius, start.y - c.E.y), W(0.12, bAngle, bRadius, start.y - c.E.y), W(0.3, -1.35, d.ring, 0, 'out'), W(0.53, -1.15, d.near, 0, 'in', 0.55), W(0.65, -2.1, d.ring, 0, 'out'), W(0.76, -0.95, d.near, d.mid * 0.35, 'in', 0.8), W(0.9, -1.3, d.ring, 0, 'out'), W(1, bAngle, bRadius, start.y - c.E.y));
      const k: Key[] = [];
      shot(k, 0, 0.17, TEAM(c, 5.8, 2.0, 0.8), TLOOK(c, 2.5, 1), 52, TEAM(c, 4.5, 1.6, 1.0), TLOOK(c, 2.8, 1), 44);
      shot(k, 0.17, 0.42, P(c, 0, d.ring * 1.8, 2.8 * d.ks), LF(c), 55, P(c, 0.55, d.ring * 1.45, 1.8 * d.ks), LF(c), 48);
      shot(k, 0.42, 0.63, P(c, -1.9, d.ring + 3 * d.ks, 1.1 * d.ks), LF(c), 48, P(c, -0.8, d.ring + 2.5 * d.ks, 1.5 * d.ks), LF(c), 46);
      shot(k, 0.63, 0.85, P(c, 0.1, d.ring * 1.7, 3 * d.ks), LF(c, 0.3), 50, P(c, -0.2, d.ring * 1.3, 2.0 * d.ks), LF(c, 0.3), 42, { sh: 0.12 });
      shot(k, 0.85, 1, P(c, -0.8, d.ring * 1.8, 2.5 * d.ks), LF(c), 50, P(c, -1.1, d.ring * 2.1, 3 * d.ks), LF(c), 56);
      return k;
    },
    cues(c) {
      return [
        { u: 0.01, fn: () => { act(c, 'windup', 'aim', 1.0); beastAct(c, 'roar', 0.8); partner.playAction('roar', 0.8); c.sound.playBuff(true); c.vfx.spawnAuraRing(c.H, c.color); } },
        { u: 0.3, fn: () => { beastAct(c, c.beast?.attackAction(false) ?? 'pounce', 0.8); c.sound.playDodgeWhoosh(); } },
        { u: 0.43, fn: () => { act(c, 'slash', 'rapid', 0.65); partner.playAction(partner.attackAction(false), 0.8); } },
        { u: 0.64, fn: () => { act(c, 'jump_slash', 'jump_shot', 1.0); beastAct(c, c.beast?.attackAction(true) ?? 'pounce', 0.9); partner.playAction(partner.attackAction(true), 0.9); c.sound.playUltTick(1.2); } },
        { u: 0.88, fn: () => { act(c, 'victory', 'victory', 1.0); beastAct(c, 'roar', 0.8); partner.playAction('roar', 0.8); } },
      ];
    },
    tick(c, u, dt) {
      drive(c, dt);
      const p = evalRoute(c, route, u, partnerPos);
      const delta = partnerDelta.subVectors(p, previous).setY(0);
      const facing = (u > 0.48 && u < 0.57) || (u > 0.72 && u < 0.86) ? yawTo(c, p) : delta.lengthSq() > 0.0001 ? Math.atan2(delta.x, delta.z) : yaw;
      yaw = turnTo(yaw, facing, dt, 15);
      partner.root.position.copy(p);
      partner.root.rotation.set(0, yaw, 0);
      previous.copy(p);
      partnerGait((u > 0.15 && u < 0.48) || (u > 0.57 && u < 0.72) ? 1.2 : null);
    },
    hit(c, i, n) {
      const last = i === n - 1;
      const tint = i === 1 ? partnerColor : c.color;
      c.sound.playHit(last);
      if (i === 2 || last) heroStrike(c, last ? -0.6 : 0.6, last ? 1.3 : 0.8);
      c.vfx.spawnImpactPop(c.E, tint, last);
      c.vfx.spawnImpactSparks(c.E, last);
      if (last) {
        c.vfx.spawnShockwave(c.E, partnerColor, Math.min(2.2, c.k));
        c.frame(3, c.gun ? 'gun' : 'slash', -0.6, c.gun ? null : 'x');
        c.flash(0xffffff, 220, 0.4);
        c.sound.playSlamBoom();
        c.react('blown', 1.0);
        c.shake(0.6, 0.45);
        c.slow(0.4, 350);
        c.stop(90);
      } else {
        c.react('flinch', 0.7);
        c.shake(0.2, 0.16);
        c.stop(40);
      }
    },
  };
  return { ...primary, def: { id: 'combo_trio', action: 'none', dur: 6.6, impacts: [0.42, 0.53, 0.62, 0.77], name: 'Trinity Assault', tag: 'Hero + Two Companions' }, script: spec, shares: [0.2, 0.2, 0.2, 0.4] };
}


/** Boxer-specific camera, punch choreography and voice cues, layered over each beast's own film. */
export function makeBoxerCombo(primary: ComboDef, trio = false, partner?: THREE.Object3D): ComboDef {
  const base = primary.script;
  const themes: Record<string, BoxerComboLine> = {
    wolf: 'hunt', serpent: 'hunt', hawk: 'sky', manta: 'sky', lynx: 'flame', dragon: 'flame',
    bear: 'crush', angler: 'crush', stag: 'aether', koi: 'aether',
  };
  const theme: BoxerComboLine = trio ? 'trio' : (themes[primary.species] ?? 'aether');
  const finish = primary.def.impacts[primary.def.impacts.length - 1];
  const script: UltScript = {
    eye: base.eye,
    keys(c) {
      // Calling the original first initializes the beast's existing routes and camera state.
      const original = base.keys(c);
      const d = dims(c), out: Key[] = [];
      const trioCentre: P3 = () => tv().copy(c.hp).add(c.bp).add(partner!.getWorldPosition(new THREE.Vector3())).multiplyScalar(1 / 3);
      const trioCam = (back: number, y: number): P3 => () => trioCentre().addScaledVector(c.f, -back).addScaledVector(c.l, c.sg * .7).setY(c.hp.y + y);
      const trioLook: P3 = () => trioCentre().addScaledVector(c.f, 1.8).setY(c.hp.y + 1.05);
      const hasTrio = trio && !!partner;
      shot(out, 0, .10, hasTrio ? trioCam(5.6, 1.65) : TEAM(c, 3.9, 1.5, 1.25), hasTrio ? trioLook : TLOOK(c, 1.6, 1.05), hasTrio ? 52 : 45,
        hasTrio ? trioCam(4.8, 1.7) : TEAM(c, 3.3, 1.1, 1.4), hasTrio ? trioLook : TLOOK(c, 2.0, 1.15), hasTrio ? 48 : 40, { e: 'lin' });
      // Keep each species' chase/dive/run, but give their joint final hit a readable flank view.
      for (const key of original) if (key.u >= .12 && !(key.u >= finish - .075 && key.u <= finish + .045)) out.push(key);
      const teamImpact: P3 = () => {
        const aim = tv().copy(c.foeNow).multiplyScalar(hasTrio ? .4 : .45)
          .addScaledVector(c.chest, .25).addScaledVector(c.bp, hasTrio ? .2 : .30).addScaledVector(c.up, .24);
        if (hasTrio) aim.addScaledVector(partner!.getWorldPosition(new THREE.Vector3()), .15);
        return aim;
      };
      shot(out, finish - .075, finish + .045, P(c, -1.2, d.ring + 3.3 * d.ks, 2.2 * d.ks), teamImpact, 52,
        P(c, -.9, d.ring + 2.8 * d.ks, 2.3 * d.ks), teamImpact, 48, { e: 'lin', sh: .04 });
      return out.sort((a, b) => a.u - b.u);
    },
    cues(c) {
      return [
        ...base.cues(c),
        { u: .015, fn: () => {
          const line = c.sound.voices?.boxerCombo(theme);
          if (line) CineOverlay.say(line, 4200);
          c.vfx.spawnAuraRing(c.hp, c.color); c.vfx.spawnAuraRing(c.bp, c.color);
        } },
        { u: .57, fn: () => {
          const line = c.sound.voices?.boxerCombo('finish');
          if (line) CineOverlay.say(line, 3900);
        } },
        { u: finish - .045, fn: () => { c.hero.playActionAnimation('boxer_combo', .9); c.sound.playDodgeWhoosh(); } },
      ];
    },
    tick: (c, u, dt) => base.tick?.(c, u, dt),
    hit: (c, i, n) => base.hit(c, i, n),
    end: c => { base.end?.(c); c.sound.voices?.stop(); },
  };
  // Long enough for both new lines, including the slowest selectable hero voice.
  return { ...primary, def: { ...primary.def, dur: 12, tag: trio ? 'Boxer + Two Companions' : 'Boxer + Companion' }, script };
}
