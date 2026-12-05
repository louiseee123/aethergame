// The ten Overdrive ultimates as shot lists: camera keys, effect cues and the look of every damage contact.
// All times are the hero's action progress u (0..1); the hero pose blocks live in world/ronin/UltPoses.ts and share
// their beats with world/ronin/ultBeats.ts.
import * as THREE from 'three';
import type { UltId } from '../world/ronin/ultBeats';
import { CineOverlay } from '../ui/CineOverlay';
import type { Cue, Key, UltCtx, UltScript } from './ultTypes';

const smooth = (x: number): number => x * x * (3 - 2 * x);
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const seg = (u: number, a: number, b: number): number => clamp01((u - a) / (b - a));
const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);

const bez =
  (a: () => THREE.Vector3, b: () => THREE.Vector3, ctrl: () => THREE.Vector3) =>
  (t: number, out: THREE.Vector3): void => {
    const A = a();
    const B = b();
    const C = ctrl();
    const s = 1 - t;
    out.set(0, 0, 0).addScaledVector(A, s * s).addScaledVector(C, 2 * s * t).addScaledVector(B, t * t);
  };

/** the signature opening of every ultimate: the camera swings round the hero and dives into the glowing eye */
function open(c: UltCtx, a: number, b: number, d: number): Key[] {
  // swing round the shoulder the combat camera is already on, so the flight never cuts through the hero's body
  const side = (Math.sign(V().subVectors(c.start.pos, c.H).dot(c.l)) || 1) * c.sg;
  return [
    { u: 0, p: () => c.start.pos, l: () => c.start.look, fov: c.start.fov },
    {
      u: a,
      p: () => c.EYE_(1.15, 0.3, 0.07),
      l: () => c.eye,
      fov: 30,
      e: 'io',
      path: bez(
        () => c.start.pos,
        () => c.EYE_(1.15, 0.3, 0.07),
        () => c.H_(side * 1.9, 1.55, 0.25)
      ),
    },
    { u: b, p: () => c.EYE_(0.5, 0.0, 0.015), l: () => c.eye, fov: 11.5 * (1 + (c.es - 1) * 0.35), e: 'out', sh: 0.0015 },
    { u: d, p: () => c.EYE_(0.4, 0.0, 0.012), l: () => c.eye, fov: 9.2 * (1 + (c.es - 1) * 0.35), e: 'lin', sh: 0.0025 },
  ];
}

/** cues shared by every ultimate: the heartbeat as the eye ignites, the flare at the peak */
function eyeCues(c: UltCtx, a: number, b: number): Cue[] {
  return [
    { u: a, fn: () => c.sound.playUltEye() },
    {
      u: b,
      fn: () => {
        c.sound.playUltIgnite();
        c.fx.glint(c.EYE_(0.1, 0, 0), c.color, 0.11 * c.es, 0.45, 0.3);
        c.fx.bloom(c.EYE_(0.09, 0, 0), c.color, 0.09 * c.es, 0.3);
        c.flash(c.color, 240, 0.45);
        c.shake(0.03, 0.2);
      },
    },
  ];
}

/** blink-dash helper: afterimages + a streak while the hero covers ground fast */
function dashFx(c: UltCtx, moving: boolean): void {
  const prev = c.st.prev as THREE.Vector3 | undefined;
  const now = c.hero.root.position;
  if (!prev) {
    c.st.prev = now.clone();
    return;
  }
  if (moving && prev.distanceTo(now) > 0.5) {
    c.vfx.spawnDashTrail(prev.clone().setY(prev.y + 0.9), now.clone().setY(now.y + 0.9), c.color);
    c.fx.smear(prev, now, c.color, 1.9, 0.4);
    prev.copy(now);
  } else if (!moving) prev.copy(now);
}

const foePoint = (c: UltCtx, spreadR: number, y01: number, fw = 0): THREE.Vector3 =>
  c.foeNow.clone().addScaledVector(c.l, spreadR).addScaledVector(c.f, fw).setY(c.E.y + c.foeTop * y01);

// =====================================================================================================================
// 1. MOONLIT DRAW  (Katana) : eye -> waist -> the blade leaves the saya -> blink-cut through the foe -> sheathe
// =====================================================================================================================
const iaido: UltScript = {
  eye: [0.05, 0.15, 0.26, 0.36],
  keys: (c) => [
    ...open(c, 0.06, 0.16, 0.255),
    // down the body to the waist: the hands on the hilt and the mouth of the saya
    {
      u: 0.315,
      p: () => c.MOUTH_(0.5, 0.17, 0.62),
      l: () => c.MOUTH_(0, 0.04, 0.1),
      fov: 27,
      e: 'io',
      path: bez(
        () => c.EYE_(0.4, 0, 0.012),
        () => c.MOUTH_(0.5, 0.17, 0.62),
        () => c.EYE_(0.9, 0.75, -0.55)
      ),
    },
    { u: 0.372, p: () => c.MOUTH_(0.26, 0.04, 0.4), l: () => c.MOUTH_(0, 0.02, 0.1), fov: 19, e: 'in', sh: 0.002 },
    // the cut: static low camera on the hero's right, panning with the blink
    { u: 0.376, cut: true, p: () => c.M_(-c.dist * 1.15, 0.65, 0), l: () => c.M_(0, 1.1, 0.1), fov: 36 },
    { u: 0.43, p: () => c.M_(-c.dist * 1.1, 0.6, 0), l: () => c.M_(0, 1.15, 0.15), fov: 34, e: 'lin' },
    // the hero stands beyond the foe: a low push-in on the stillness, the foe small behind him
    { u: 0.435, cut: true, p: () => c.H_(-1.25, 0.45, 3.5), l: () => c.H_(0, 1.3, 0), fov: 44 },
    { u: 0.55, p: () => c.H_(-0.85, 0.9, 2.25), l: () => c.H_(0, 1.3, 0), fov: 31, e: 'lin', sh: 0.0015 },
    // ...and the foe, frozen: nothing has happened yet
    { u: 0.555, cut: true, p: () => c.E_(1.7, 0.95, -2.7), l: () => c.F_(0, 0.3, 0), fov: 34 },
    { u: 0.73, p: () => c.E_(1.05, 1.3, -1.75), l: () => c.F_(0, 0.45, 0), fov: 25, e: 'lin', sh: 0.002 },
    // the flick of the blade
    { u: 0.735, cut: true, p: () => c.H_(-0.75, 1.2, 1.15), l: () => c.H_(-0.25, 1.1, 0.45), fov: 32 },
    { u: 0.8, p: () => c.H_(-0.55, 1.15, 0.95), l: () => c.H_(-0.1, 1.1, 0.4), fov: 26, e: 'out' },
    // the blade slides home
    { u: 0.805, cut: true, p: () => c.MOUTH_(0.42, 0.14, 0.5), l: () => c.MOUTH_(0, 0.03, 0.1), fov: 21 },
    { u: 0.866, p: () => c.MOUTH_(0.3, 0.07, 0.36), l: () => c.MOUTH_(0, 0.02, 0.06), fov: 17, e: 'in' },
    // the click: the foe takes every cut at once
    { u: 0.872, cut: true, p: () => c.E_(1.1, 1.5, -c.dist * 0.5), l: () => c.F_(0, 0, 0), fov: 44 },
    { u: 0.94, p: () => c.E_(1.5, 1.6, -c.dist * 0.7), l: () => c.F_(0, 0.1, 0), fov: 46, e: 'lin', sh: 0.01 },
    { u: 1, p: () => c.M_(-c.dist * 0.9, 1.7, -c.dist * 0.35), l: () => c.M_(0, 1.1, 0), fov: 52, e: 'io' },
  ],
  cues: (c) => [
    ...eyeCues(c, 0.07, 0.17),
    { u: 0.3, fn: () => c.fx.glint(c.MOUTH_(0, 0.04, 0.12), c.color, 0.5, 0.5) },
    { u: 0.335, fn: () => c.sound.playUnsheathe() },
    { u: 0.358, fn: () => c.fx.glint(c.MOUTH_(0.02, 0.03, 0.18), 0xffffff, 0.8, 0.45, 1.4) },
    {
      u: 0.372,
      fn: () => {
        c.trail(1.0);
        c.sound.playSwordSlash(true);
        c.flash(0xffffff, 220, 0.5);
      },
    },
    {
      u: 0.585,
      fn: () => {
        // the cut shows itself a beat late: a hairline of light across the frozen foe
        c.line(c.foeNow, 0.18, 6, 0.07, 1.6);
        c.sound.playUltTick(2.4);
        c.react('shake', 0.8);
      },
    },
    { u: 0.74, fn: () => { c.sound.playSwordSlash(false); c.fx.glint(c.muzzle, c.color, 0.7, 0.4); } },
    { u: 0.795, fn: () => c.fx.glint(c.MOUTH_(0, 0.05, 0.3), 0xffffff, 0.55, 0.4) },
  ],
  hit: (c, i) => {
    if (i === 0) {
      // the blade has already passed through: a razor line hangs in the air, nothing moves yet
      c.sound.playUltCut();
      c.line(c.foeNow, 0.18, 8, 0.45, 1.1);
      c.frame(3, 'slash', 0.16, null);
      c.vfx.spawnImpactSparks(c.foeNow.clone().setY(c.E.y), true);
      c.vfx.spawnImpactPop(c.E, c.color, true);
      c.stop(130);
      c.shake(0.3, 0.3);
      c.react('freeze');
    } else {
      c.sound.playSheathe();
      c.flash(0xffffff, 420, 0.95);
      for (let k = 0; k < 5; k++) c.line(foePoint(c, (Math.random() - 0.5) * 0.5, 0.45 + Math.random() * 0.3), -0.9 + k * 0.45, 7, 0.4, 0.8);
      c.frame(3, 'slash', 0.9, 'x');
      c.fx.burst(c.E, c.color, Math.min(c.k, 2.5));
      c.vfx.spawnSlashArc(c.E, c.color, true);
      c.vfx.spawnImpactSparks(c.E, true);
      c.stop(170);
      c.slow(0.4, 500);
      c.shake(0.7, 0.55);
      c.react('blown', 1.1);
      c.sound.playFinisher();
    }
  },
  tick: (c, u) => {
    const P = c.E.clone().addScaledVector(c.f, c.foeR + 1.35);
    const out = smooth(seg(u, 0.374, 0.425));
    const back = smooth(seg(u, 0.905, 0.975));
    c.moveHero(P, out * (1 - back));
    dashFx(c, (u > 0.374 && u < 0.43) || (u > 0.905 && u < 0.975));
  },
};

// =====================================================================================================================
// 2. DEAD MAN'S FAN  (Revolver / Pistol) : the stare, the draw from the hip, a fanned sweep of six shots
// =====================================================================================================================
const quickdraw: UltScript = {
  eye: [0.04, 0.13, 0.3, 0.4],
  keys: (c): Key[] => [
    ...open(c, 0.055, 0.14, 0.22),
    { u: 0.31, p: () => c.H_(-0.8, 0.38, 1.0), l: () => c.H_(-0.3, 0.8, 0.3), fov: 36, e: 'io' },
    { u: 0.398, p: () => c.H_(-1.0, 1.05, 1.5), l: () => c.CHEST_(-0.2, 0.0, 0.35), fov: 34, e: 'out' },
    // the fan: sweeping orbit from the hero's right to the front
    {
      u: 0.5,
      e: 'lin',
      p: () => c.H_(0, 0, 0),
      l: () => c.CHEST_(0, 0.1, 0.4),
      fov: 38,
      sh: 0.012,
      path: (t: number, out: THREE.Vector3) => c.orbit(c.hp, 2.6, -1.2 + t * 1.0, 1.35, out),
    },
    { u: 0.515, cut: true, p: () => c.E_(0.9, 1.55, 1.0), l: () => c.CHEST_(0, 0.1, 0), fov: 42, sh: 0.014 },
    { u: 0.64, p: () => c.E_(0.6, 1.5, 1.7), l: () => c.CHEST_(0, 0.1, 0), fov: 40, e: 'lin', sh: 0.014 },
    {
      u: 0.76,
      cut: true,
      e: 'lin',
      p: () => c.H_(0, 0, 0),
      l: () => c.CHEST_(0, 0.1, 0.4),
      fov: 36,
      sh: 0.01,
      path: (t: number, out: THREE.Vector3) => c.orbit(c.hp, 2.4, 0.15 + t * 1.0, 1.4, out),
    },
    { u: 0.86, p: () => c.H_(0.7, 1.75, 1.3), l: () => c.EYE_(0, 0, 0), fov: 28, e: 'io' },
    { u: 1, p: () => c.M_(c.dist * 0.7, 1.8, -c.dist * 0.5), l: () => c.M_(0, 1.1, 0), fov: 50, e: 'io' },
  ],
  cues: (c) => [
    ...eyeCues(c, 0.06, 0.15),
    { u: 0.3, fn: () => c.sound.playUltTick(0.7) },
    { u: 0.385, fn: () => { c.sound.playUnsheathe(); c.fx.glint(c.muzzle, c.color, 0.5, 0.3); } },
    { u: 0.78, fn: () => c.fx.glint(c.muzzle, 0xffffff, 0.6, 0.5) },
  ],
  hit: (c, i, n) => {
    const last = i === n - 1;
    const spread = (i / (n - 1) - 0.5) * 2;
    const aim = foePoint(c, spread * Math.max(0.55, c.foeR * 0.8), 0.35 + (i % 3) * 0.15);
    c.vfx.spawnMuzzleFlashAndTracer(c.muzzle.clone(), aim, last);
    c.fx.bloom(c.muzzle, c.color, 0.9, 0.12);
    c.sound.playGunshot(true);
    c.vfx.spawnImpactSparks(aim, last);
    c.vfx.spawnImpactPop(aim.clone().setY(aim.y - 1.2), c.color, last);
    c.sound.playHit(last);
    c.shake(0.1 + (last ? 0.3 : 0), 0.18);
    c.stop(last ? 130 : 22);
    if (last) {
      c.frame(3, 'gun', 0.25);
      c.react('stagger', 1.1);
      c.slow(0.4, 450);
    } else c.react('flinch', 0.5);
  },
};

// =====================================================================================================================
// 3. DEADEYE EXECUTION  (Sniper Rifle / Rail-Arbalest) : eye, shouldered, scope-in, lock, bullet-cam, impact
// =====================================================================================================================
const snipe: UltScript = {
  eye: [0.05, 0.17, 0.33, 0.46],
  keys: (c) => {
    const aim = (): THREE.Vector3 => {
      const a = (c.st.aim as THREE.Vector3) ?? c.foeNow;
      return a;
    };
    const scopePos = (): THREE.Vector3 => {
      const d = V().subVectors(aim(), c.eye).normalize().multiplyScalar(0.22);
      return V().copy(c.eye).add(d).add(V(0, 0.02, 0));
    };
    const bulletPos = (): THREE.Vector3 => (c.st.bpos as THREE.Vector3) ?? c.muzzle;
    const bulletCam = (): THREE.Vector3 => {
      const d = (c.st.bdir as THREE.Vector3) ?? c.f;
      return V().copy(bulletPos()).addScaledVector(d, -0.62).add(V(0, 0.1, 0)).addScaledVector(c.l, 0.08);
    };
    const bulletLook = (): THREE.Vector3 => {
      const d = (c.st.bdir as THREE.Vector3) ?? c.f;
      return V().copy(bulletPos()).addScaledVector(d, 3.5);
    };
    return [
      ...open(c, 0.07, 0.18, 0.26),
      { u: 0.37, p: () => c.H_(-2.3, 0.85, 0.7), l: () => c.H_(0, 0.9, 1.0), fov: 36, e: 'io' },
      { u: 0.395, cut: true, p: scopePos, l: aim, fov: 22 },
      { u: 0.543, p: scopePos, l: aim, fov: 4.2, e: 'in', sh: 0.0005 },
      { u: 0.548, cut: true, p: bulletCam, l: bulletLook, fov: 62, sh: 0.008 },
      { u: 0.703, p: bulletCam, l: bulletLook, fov: 44, e: 'lin', sh: 0.01 },
      { u: 0.708, cut: true, p: () => c.E_(-2.3, 1.5, -1.0), l: () => c.F_(0, 0.35, 0), fov: 34, sh: 0.01 },
      { u: 0.84, p: () => c.E_(-3.4, 1.9, -1.9), l: () => c.F_(0, 0.1, -0.2), fov: 40, e: 'out' },
      { u: 1, p: () => c.M_(-c.dist * 0.9, 1.8, -c.dist * 0.25), l: () => c.M_(0, 1.1, 0), fov: 52, e: 'io' },
    ];
  },
  cues: (c) => [
    ...eyeCues(c, 0.07, 0.18),
    { u: 0.3, fn: () => c.sound.playUltTick(0.55) },
    {
      u: 0.35,
      fn: () => {
        // lock on the weak point: head height
        c.st.aim = foePoint(c, 0, 0.8);
      },
    },
    { u: 0.47, fn: () => c.sound.playUltTick(1.6) },
    {
      u: 0.545,
      fn: () => {
        const aim = (c.st.aim as THREE.Vector3) ?? foePoint(c, 0, 0.8);
        const from = c.muzzle.clone();
        c.st.b0 = from;
        c.st.aim = aim;
        c.st.bdir = V().subVectors(aim, from).normalize();
        const b = c.fx.makeBullet(c.color);
        b.position.copy(from);
        b.lookAt(aim);
        c.vfx.addEffect({ mesh: b, life: 3, maxLife: 3, tick: () => undefined });
        c.st.bullet = b;
        c.st.bpos = b.position;
        c.sound.playSnipeShot();
        c.fx.bloom(from, c.color, 2.6, 0.32);
        c.fx.glint(from, 0xffffff, 1.4, 0.4);
        c.shake(0.55, 0.45);
        c.flash(0xffffff, 240, 0.85);
        CineOverlay.speed(true);
      },
    },
    { u: 0.56, fn: () => c.sound.playBulletCam() },
  ],
  hit: (c) => {
    const aim = (c.st.aim as THREE.Vector3) ?? c.foeNow;
    CineOverlay.speed(false);
    c.sound.playHit(true);
    c.sound.playFinisher();
    c.fx.bloom(aim, c.color, 3.4, 0.35);
    c.fx.glint(aim, 0xffffff, 2.2, 0.5);
    c.vfx.spawnImpactSparks(aim.clone().setY(c.E.y), true);
    c.vfx.spawnImpactPop(aim.clone().setY(aim.y - 1.2), c.color, true);
    c.vfx.spawnShockwave(c.E, c.color, 1.2);
    c.frame(3, 'gun', -0.2);
    c.flash(0xffffff, 380, 0.9);
    c.stop(170);
    c.slow(0.3, 950);
    c.shake(0.7, 0.5);
    c.react('blown', 1.1);
    const b = c.st.bullet as THREE.Object3D | undefined;
    if (b) b.visible = false;
  },
  tick: (c, u) => {
    CineOverlay.scope(u > 0.395 && u < 0.545, u > 0.46 ? 1 : 0);
    const b = c.st.bullet as THREE.Object3D | undefined;
    const b0 = c.st.b0 as THREE.Vector3 | undefined;
    const aim = c.st.aim as THREE.Vector3 | undefined;
    if (b && b0 && aim && u >= 0.545 && u < 0.71) {
      const t = seg(u, 0.545, 0.705);
      // a slow, floating start, then the rush
      const e = t < 0.55 ? 0.12 * (t / 0.55) : 0.12 + 0.88 * Math.pow((t - 0.55) / 0.45, 2.2);
      b.position.lerpVectors(b0, aim, e);
    }
  },
  end: (c) => {
    const b = c.st.bullet as THREE.Group | undefined;
    if (b) {
      b.visible = false;
      c.fx.disposeBullet(b);
    }
  },
};

// =====================================================================================================================
// 4. HAILSTORM  (Assault Rifle / Gatling) : nine-round suppression, over-the-shoulder then the foe's point of view
// =====================================================================================================================
const barrage: UltScript = {
  eye: [0.04, 0.14, 0.3, 0.4],
  keys: (c) => [
    ...open(c, 0.05, 0.15, 0.225),
    { u: 0.3, p: () => c.H_(-0.85, 0.5, 0.95), l: () => c.MUZ_(0, 0, 0.4), fov: 38, e: 'io' },
    { u: 0.376, cut: true, p: () => c.H_(-0.6, 1.75, -1.55), l: () => c.F_(0, 0.1, 0), fov: 42 },
    { u: 0.58, p: () => c.H_(-0.5, 1.7, -0.95), l: () => c.F_(0, 0.1, 0), fov: 38, e: 'lin', sh: 0.01 },
    { u: 0.592, cut: true, p: () => c.E_(-0.5, 1.7, 0.9), l: () => c.CHEST_(0, 0.0, 0.2), fov: 36, sh: 0.012 },
    { u: 0.8, p: () => c.E_(-0.2, 1.5, 1.9), l: () => c.CHEST_(0, 0.0, 0.2), fov: 40, e: 'lin', sh: 0.012 },
    { u: 0.805, cut: true, p: () => c.H_(1.4, 1.2, 1.7), l: () => c.CHEST_(0, 0.1, 0.1), fov: 38 },
    { u: 1, p: () => c.M_(c.dist * 0.7, 1.9, -c.dist * 0.4), l: () => c.M_(0, 1.1, 0), fov: 52, e: 'io' },
  ],
  cues: (c) => [
    ...eyeCues(c, 0.05, 0.15),
    { u: 0.3, fn: () => c.sound.playUltTick(0.8) },
    { u: 0.33, fn: () => c.fx.chargeGlow(c.hero.muzzlePoint, c.color, 0.5, 0.7) },
    { u: 0.805, fn: () => c.fx.glint(c.muzzle, 0xffffff, 0.6, 0.4) },
  ],
  hit: (c, i, n) => {
    const last = i === n - 1;
    const sweep = i / (n - 1) - 0.5;
    const aim = foePoint(c, sweep * Math.max(1.0, c.foeR * 1.6), 0.25 + ((i * 37) % 10) * 0.07);
    c.vfx.spawnMuzzleFlashAndTracer(c.muzzle.clone(), aim, last);
    c.fx.bloom(c.muzzle, c.color, 0.7, 0.1);
    c.sound.playGunshot(i % 3 === 0);
    c.vfx.spawnImpactSparks(aim, last);
    c.vfx.spawnImpactPop(aim.clone().setY(aim.y - 1.2), c.color, last);
    if (i % 2 === 0) c.sound.playHit(last);
    c.shake(0.07 + (last ? 0.3 : 0), 0.14);
    c.stop(last ? 140 : 10);
    c.react(last ? 'stagger' : 'shake', last ? 1.1 : 1);
    if (last) {
      c.frame(3, 'gun', 0.5);
      c.slow(0.4, 450);
    }
  },
};

// =====================================================================================================================
// 5. WRATH CANNON  (Shotgun / Plasma Cannon) : the charge, down the barrel, the blast that blows the foe away
// =====================================================================================================================
const blast: UltScript = {
  eye: [0.04, 0.14, 0.26, 0.34],
  keys: (c) => [
    ...open(c, 0.05, 0.14, 0.205),
    { u: 0.28, p: () => c.MUZ_(-0.5, 0.14, 0.8), l: () => c.MUZ_(0, 0, 0.05), fov: 28, e: 'io' },
    { u: 0.405, p: () => c.MUZ_(-0.3, 0.1, 0.55), l: () => c.MUZ_(0, 0, 0.0), fov: 24, e: 'in', sh: 0.003 },
    // down the barrel
    { u: 0.41, cut: true, p: () => c.MUZ_(0.0, 0.05, 1.7), l: () => c.MUZ_(0, 0, 0), fov: 30 },
    { u: 0.558, p: () => c.MUZ_(0.0, 0.05, 1.25), l: () => c.MUZ_(0, 0, 0), fov: 27, e: 'in', sh: 0.006 },
    // the blast from the side: beam, recoil, the foe thrown back
    { u: 0.562, cut: true, p: () => c.M_(-c.dist * 1.2, 1.1, 0), l: () => c.M_(0, 1.3, 0.2), fov: 46, sh: 0.02 },
    { u: 0.69, p: () => c.M_(-c.dist * 1.1, 1.2, 0.1), l: () => c.M_(0, 1.3, 0.3), fov: 48, e: 'lin', sh: 0.015 },
    // from the foe's flank: the beam stripes across, the foe is thrown out of frame
    { u: 0.695, cut: true, p: () => c.E_(2.2, 1.35, 0.7), l: () => c.F_(0, 0.1, 0), fov: 46, sh: 0.02 },
    { u: 0.78, p: () => c.E_(2.7, 1.7, 1.5), l: () => c.F_(0, 0.25, 0.4), fov: 50, e: 'out', sh: 0.01 },
    { u: 1, p: () => c.M_(-c.dist * 0.9, 1.8, -c.dist * 0.3), l: () => c.M_(0, 1.1, 0), fov: 52, e: 'io' },
  ],
  cues: (c) => [
    ...eyeCues(c, 0.05, 0.14),
    {
      u: 0.285,
      fn: () => {
        c.sound.playCannonCharge();
        c.fx.chargeGlow(c.hero.muzzlePoint, c.color, 0.5, 1.7);
        c.fx.converge(c.hero.muzzlePoint, c.color, 0.9, 20, 1.6);
      },
    },
    { u: 0.45, fn: () => { c.fx.converge(c.hero.muzzlePoint, 0xffffff, 0.7, 14, 1.0); c.sound.playUltTick(1.8); } },
    { u: 0.64, fn: () => c.fx.chargeGlow(c.hero.muzzlePoint, c.color, 0.4, 1.4) },
  ],
  hit: (c, i) => {
    const shotgun = c.weapon.subType === 'Shotgun';
    const target = foePoint(c, 0, 0.5);
    c.sound.playCannonBlast();
    c.fx.bloom(c.muzzle, c.color, i ? 2.4 : 2.0, 0.22);
    c.fx.glint(c.muzzle, 0xffffff, i ? 1.7 : 1.4, 0.3);
    c.flash(0xffffff, 200, i ? 0.5 : 0.55);
    if (shotgun) {
      for (let p = 0; p < 11; p++) {
        const a = foePoint(c, (Math.random() - 0.5) * Math.max(2.2, c.foeR * 2.6), 0.12 + Math.random() * 0.8, (Math.random() - 0.5) * 0.8);
        c.vfx.spawnMuzzleFlashAndTracer(c.muzzle.clone(), a, p === 0);
        if (p % 2 === 0) c.vfx.spawnImpactSparks(a.clone().setY(c.E.y), false);
      }
    }
    c.fx.beam(c.muzzle.clone(), target.clone().addScaledVector(c.f, c.foeR + 2.5), i ? 0.6 : 0.45, c.color, i ? 0.7 : 0.55);
    c.vfx.spawnImpactPop(c.E, c.color, true);
    c.vfx.spawnShockwave(c.E, c.color, i ? 1.9 : 1.3);
    c.vfx.spawnImpactSparks(target.clone().setY(c.E.y), true);
    c.sound.playHit(true);
    c.shake(i ? 1.0 : 0.7, 0.55);
    c.stop(i ? 160 : 100);
    if (i) {
      c.frame(3, 'gun', 0.1);
      c.react('launch', 0.8);
      c.slow(0.4, 600);
    } else c.react('blown', 0.7);
  },
};

// =====================================================================================================================
// 6. CATACLYSM  (Heavy Blade) : crouch, leap into the sky, plunge, the blade splits the ground
// =====================================================================================================================
const slam: UltScript = {
  eye: [0.05, 0.15, 0.27, 0.37],
  keys: (c) => {
    const Pi = (): THREE.Vector3 => V().copy(c.E).addScaledVector(c.f, -(c.foeR + 1.25));
    return [
      ...open(c, 0.06, 0.16, 0.225),
      { u: 0.29, p: () => c.H_(-1.5, 0.3, 1.8), l: () => c.H_(0, 1.0, 0), fov: 44, e: 'io' },
      { u: 0.4, p: () => c.H_(-2.6, 0.3, 1.2), l: () => c.H_(0, 1.1, 0), fov: 46, e: 'io', sh: 0.004 },
      // the leap: a low camera tilts up with the hero against the sky
      { u: 0.56, p: () => c.H_(-3.6, 0.5, 1.0), l: () => c.CHEST_(0, 0, 0), fov: 50, e: 'lin' },
      // the plunge: riding behind the blade
      { u: 0.565, cut: true, p: () => c.CHEST_(-0.5, 1.7, -1.4), l: () => V().copy(c.E).addScaledVector(c.f, -(c.foeR + 1.0)).add(V(0, 0.2, 0)), fov: 62, sh: 0.01 },
      { u: 0.624, p: () => c.CHEST_(-0.3, 1.0, -1.0), l: () => V().copy(c.E).addScaledVector(c.f, -(c.foeR + 1.0)).add(V(0, 0.1, 0)), fov: 80, e: 'in', sh: 0.015 },
      // the strike: ground level, rubble towards the lens
      { u: 0.628, cut: true, p: () => V().copy(Pi()).addScaledVector(c.l, -2.1).addScaledVector(c.f, -0.4).add(V(0, 0.45, 0)), l: () => V().copy(Pi()).addScaledVector(c.f, 0.9).add(V(0, 1.1, 0)), fov: 46, sh: 0.02 },
      { u: 0.8, p: () => V().copy(Pi()).addScaledVector(c.l, -4.8).addScaledVector(c.f, -1.4).add(V(0, 1.8, 0)), l: () => V().copy(Pi()).addScaledVector(c.f, 1.4).add(V(0, 1.7, 0)), fov: 50, e: 'out', sh: 0.01 },
      { u: 1, p: () => c.M_(-c.dist * 0.95, 1.8, -c.dist * 0.2), l: () => c.M_(0, 1.1, 0), fov: 54, e: 'io' },
    ];
  },
  cues: (c) => [
    ...eyeCues(c, 0.06, 0.16),
    {
      u: 0.3,
      fn: () => {
        c.vfx.spawnAuraRing(c.hp, c.color);
        c.fx.chargeGlow(c.hero.weaponSocket, c.color, 0.7, 1.4);
        c.sound.playUltTick(0.5);
      },
    },
    {
      u: 0.4,
      fn: () => {
        c.vfx.spawnShockwave(c.hp, c.color, 0.9);
        c.fx.debris(c.hp, 8, 0x6b5a45, 0.7);
        c.sound.playUltCut();
        c.trail(0.8);
      },
    },
    { u: 0.52, fn: () => c.fx.glint(c.muzzle, 0xffffff, 1.1, 0.5) },
    { u: 0.575, fn: () => { c.fx.chargeGlow(c.hero.muzzlePoint, c.color, 0.45, 1.8); CineOverlay.speed(true); } },
  ],
  hit: (c) => {
    const Pi = V().copy(c.E).addScaledVector(c.f, -(c.foeR + 1.25));
    CineOverlay.speed(false);
    c.sound.playSlamBoom();
    c.vfx.spawnShockwave(Pi, c.color, 2.4);
    c.vfx.spawnShockwave(c.E, c.color, 1.6);
    c.fx.groundCrack(Pi.clone().addScaledVector(c.f, 1.2), 4.4 * Math.min(c.k, 2), c.color, 2.2);
    c.fx.debris(Pi, 26, 0x6b5a45, 1.15);
    c.fx.pillar(c.E, 16, 1.5 * Math.min(c.k, 2.5), c.color, 0.9);
    c.vfx.spawnImpactSparks(Pi, true);
    c.vfx.spawnImpactPop(c.E, c.color, true);
    c.frame(3, 'slash', 1.35);
    c.flash(0xffffff, 380, 0.9);
    c.stop(180);
    c.shake(1.1, 0.8);
    c.react('launch', 1);
    c.slow(0.45, 600);
  },
  tick: (c, u) => {
    const Pi = V().copy(c.E).addScaledVector(c.f, -(c.foeR + 1.25));
    const go = smooth(seg(u, 0.4, 0.62));
    const back = smooth(seg(u, 0.9, 0.975));
    c.moveHero(Pi, go * (1 - back));
    dashFx(c, (u > 0.42 && u < 0.62) || (u > 0.9 && u < 0.975));
  },
};

// =====================================================================================================================
// 7. SOUL HARVEST  (Aether Scythe) : the souls gather, two sweeping reaps, the overhead chop, souls flow home
// =====================================================================================================================
const reap: UltScript = {
  eye: [0.05, 0.16, 0.3, 0.42],
  keys: (c) => [
    ...open(c, 0.06, 0.16, 0.24),
    // out of the eye (on a curve) to the front of the hero: the whole figure, the scythe and the gathering souls
    { u: 0.3, p: () => c.orbit(c.hp, 3.5, 0.45, 1.4, V()), l: () => c.CHEST_(0, 0.05, 0), fov: 38, e: 'io' },
    {
      u: 0.455,
      e: 'io',
      p: () => c.H_(0, 0, 0),
      l: () => c.CHEST_(0, 0, 0),
      fov: 42,
      path: (t, out) => c.orbit(c.hp, 3.5, 0.45 + t * 2.6, 1.4 + 0.5 * Math.sin(t * Math.PI), out),
    },
    { u: 0.462, cut: true, p: () => c.M_(-c.dist * 1.05, 0.45, 0), l: () => c.M_(0, 1.2, 0.2), fov: 46 },
    { u: 0.55, p: () => c.M_(-c.dist * 0.95, 0.55, 0), l: () => c.M_(0, 1.2, 0.2), fov: 44, e: 'lin' },
    // over the foe's shoulder: the hero carves through toward the lens
    { u: 0.557, cut: true, p: () => c.E_(1.7, 1.15, 1.9), l: () => c.CHEST_(0, 0.1, 0), fov: 46, sh: 0.01 },
    { u: 0.64, p: () => c.E_(1.25, 1.2, 1.4), l: () => c.CHEST_(0, 0.1, 0), fov: 50, e: 'lin' },
    { u: 0.645, cut: true, p: () => c.H_(1.5, 0.7, -2.3), l: () => c.CHEST_(0, 1.2, 0.1), fov: 48 },
    { u: 0.7, p: () => c.H_(1.3, 0.9, -2.0), l: () => c.CHEST_(0, 1.4, 0.2), fov: 46, e: 'lin' },
    // the chop from above
    { u: 0.705, cut: true, p: () => c.M_(0.6, Math.max(6.4, c.foeTop + 4.8), -1.0), l: () => c.M_(0, 0.6, 0.2), fov: 42 },
    { u: 0.78, p: () => c.M_(0.2, Math.max(5.2, c.foeTop + 3.8), -0.3), l: () => c.M_(0, 0.6, 0.2), fov: 44, e: 'out', sh: 0.01 },
    { u: 0.785, cut: true, p: () => c.E_(-1.5, 1.5, -1.8), l: () => c.F_(0, 0.2, 0), fov: 42 },
    { u: 0.9, p: () => c.E_(-2.2, 1.8, -2.6), l: () => c.M_(0, 1.3, 0), fov: 46, e: 'out' },
    { u: 1, p: () => c.M_(-c.dist * 0.9, 1.8, -c.dist * 0.3), l: () => c.M_(0, 1.1, 0), fov: 52, e: 'io' },
  ],
  cues: (c) => [
    ...eyeCues(c, 0.06, 0.16),
    {
      u: 0.27,
      fn: () => {
        c.sound.playReap();
        c.fx.vortex(c.hp, 2.4, 3.4, c.color, 1.9, c.hero.root);
        c.fx.converge(c.hero.weaponSocket, c.color, 1.2, 22, 2.2);
      },
    },
    { u: 0.44, fn: () => { c.trail(1.6); c.sound.playSwordSlash(true); } },
    { u: 0.555, fn: () => c.sound.playSwordSlash(true) },
    { u: 0.7, fn: () => { c.sound.playSwordSlash(true); c.fx.chargeGlow(c.hero.muzzlePoint, c.color, 0.35, 1.6); } },
  ],
  hit: (c, i, n) => {
    const last = i === n - 1;
    const yawF = Math.atan2(c.f.x, c.f.z);
    if (!last) {
      // wide horizontal crescents: forehand, then backhand
      c.fx.crescent(c.foeNow.clone().setY(c.E.y + c.foeTop * 0.5), new THREE.Euler(Math.PI / 2 + (i ? 0.15 : -0.15), yawF + (i ? 0.7 : -0.7), 0), c.foeR * 1.3 + 1.5, c.color, 0.55);
      c.line(c.foeNow, i ? -0.05 : 0.05, 7, 0.4, 0.6);
      c.react('flinch', 1.3);
      c.sound.playHit(false);
      c.stop(60);
      c.shake(0.35, 0.3);
    } else {
      c.fx.crescent(c.foeNow.clone().setY(c.E.y + c.foeTop * 0.55), new THREE.Euler(0.3, yawF + Math.PI / 2, 0.9), c.foeR * 1.4 + 2.4, c.color, 0.7);
      c.line(c.foeNow, 1.0, 9, 0.5, 0.8);
      c.frame(3, 'slash', 1.0);
      c.flash(c.color, 280, 0.42);
      c.fx.souls(c.E, c.hero.chestGroup, c.color, 18, 0.05);
      c.fx.burst(c.E, c.color, Math.min(c.k, 2.5));
      c.sound.playHit(true);
      c.sound.playFinisher();
      c.stop(150);
      c.slow(0.4, 500);
      c.shake(0.7, 0.5);
      c.react('launch', 0.6);
    }
  },
  tick: (c, u) => {
    const P = c.E.clone().addScaledVector(c.f, -(c.foeR + 1.9));
    const go = smooth(seg(u, 0.43, 0.5));
    const back = smooth(seg(u, 0.88, 0.97));
    c.moveHero(P, go * (1 - back));
    dashFx(c, (u > 0.43 && u < 0.5) || (u > 0.88 && u < 0.97));
  },
};

// =====================================================================================================================
// 8. TEMPEST CROWN  (Halberd / Twinblade) : a whirlwind the hero rides toward the foe, then the piercing lunge
// =====================================================================================================================
const whirl: UltScript = {
  eye: [0.05, 0.14, 0.24, 0.34],
  keys: (c) => [
    ...open(c, 0.05, 0.14, 0.2),
    { u: 0.27, p: () => c.H_(0.5, 0.3, 2.7), l: () => c.H_(0, 1.5, 0), fov: 54, e: 'io' },
    {
      u: 0.62,
      e: 'lin',
      p: () => c.H_(0, 0, 0),
      l: () => c.CHEST_(0, 0.1, 0),
      fov: 52,
      sh: 0.01,
      path: (t, out) => c.orbit(c.hp, 3.4, 0.2 - t * 5.2, 0.35 + t * 1.6, out),
    },
    { u: 0.628, cut: true, p: () => c.M_(-c.dist * 1.15, 0.9, 0), l: () => c.M_(0, 1.25, 0.2), fov: 46 },
    { u: 0.66, p: () => c.M_(-c.dist * 1.0, 1.0, 0.1), l: () => c.M_(0, 1.3, 0.3), fov: 42, e: 'lin' },
    { u: 0.664, cut: true, p: () => c.E_(-1.6, 1.0, -1.2), l: () => c.F_(0, 0.1, 0), fov: 36, sh: 0.015 },
    { u: 0.72, p: () => c.E_(-2.0, 1.4, -1.8), l: () => c.F_(0, 0.3, 0), fov: 40, e: 'out', sh: 0.01 },
    { u: 0.85, p: () => c.E_(-3.0, 2.2, -2.8), l: () => c.F_(0, 1.0, 0), fov: 46, e: 'out' },
    { u: 1, p: () => c.M_(-c.dist * 0.9, 1.8, -c.dist * 0.3), l: () => c.M_(0, 1.1, 0), fov: 52, e: 'io' },
  ],
  cues: (c) => [
    ...eyeCues(c, 0.05, 0.14),
    {
      u: 0.27,
      fn: () => {
        c.sound.playWhirl();
        c.fx.vortex(c.hp, 2.7, 4.2, c.color, 2.1, c.hero.root);
        c.vfx.spawnAuraRing(c.hp, c.color);
        c.trail(2.2);
      },
    },
    { u: 0.45, fn: () => c.vfx.spawnAuraRing(c.hero.root.position, c.color) },
    { u: 0.6, fn: () => { c.sound.playSwordSlash(true); c.fx.glint(c.muzzle, 0xffffff, 1.2, 0.4); } },
  ],
  hit: (c, i) => {
    const tip = c.muzzle.clone();
    if (i === 0) {
      c.sound.playHit(true);
      c.fx.beam(tip, foePoint(c, 0, 0.5), 0.2, 0xffffff, 0.35);
      c.fx.glint(foePoint(c, 0, 0.5), c.color, 1.6, 0.45);
      c.vfx.spawnImpactSparks(foePoint(c, 0, 0.5).setY(c.E.y), true);
      c.vfx.spawnImpactPop(c.E, c.color, true);
      c.frame(2, 'slash', 0.0);
      c.stop(110);
      c.shake(0.5, 0.4);
      c.react('stagger', 0.9);
    } else {
      c.sound.playFinisher();
      c.vfx.spawnShockwave(c.E, c.color, 2.0);
      c.fx.pillar(c.E, 12, 0.8 * Math.min(c.k, 2.2), c.color, 0.7);
      c.fx.crescent(c.foeNow, new THREE.Euler(Math.PI / 2, 0, 0), c.foeR * 1.4 + 2.2, c.color, 0.6);
      c.frame(3, 'slash', 0.1, 'twin');
      c.flash(c.color, 240, 0.45);
      c.stop(160);
      c.slow(0.4, 600);
      c.shake(0.9, 0.6);
      c.react('launch', 0.9);
    }
  },
  tick: (c, u) => {
    const P = c.E.clone().addScaledVector(c.f, -(c.foeR + 2.45));
    const go = smooth(seg(u, 0.3, 0.62));
    const back = smooth(seg(u, 0.9, 0.98));
    c.moveHero(P, go * (1 - back));
    dashFx(c, u > 0.6 && u < 0.66);
  },
};

// =====================================================================================================================
// 9. PHANTOM FLURRY  (Short Sword / Dual Blades) : blink in, seven cuts from seven angles, the cuts land together
// =====================================================================================================================
const FLURRY_ANG = [0.35, -0.6, 0.0, 1.0, -0.25, 0.7, -0.95];
const flurry: UltScript = {
  eye: [0.04, 0.12, 0.2, 0.28],
  keys: (c): Key[] => {
    const cuts: Key[] = [];
    const slots = [0.3, 0.38, 0.46, 0.54, 0.62, 0.7, 0.8];
    const rig: Array<[number, number, number]> = [
      [-2.0, 0.7, -1.9],
      [1.9, 2.4, -1.5],
      [0.7, 1.3, 2.3],
      [-1.2, 2.8, -0.6],
      [2.4, 0.5, -1.4],
      [-0.4, 1.2, -2.4],
      [-2.2, 1.6, -1.2],
    ];
    slots.forEach((u, i) => {
      const [r, y, fw] = rig[i];
      const [r2, y2, fw2] = [r * 0.82, y * 0.9, fw * 0.82];
      cuts.push({ u: u - 0.05, cut: true, p: () => c.E_(r, y, fw), l: () => c.F_(0, 0.0, 0), fov: 38, sh: 0.008 });
      cuts.push({ u: u + 0.028, p: () => c.E_(r2, y2, fw2), l: () => c.F_(0, 0.0, 0), fov: 34, e: 'lin', sh: 0.01 });
    });
    const all: Key[] = [
      ...open(c, 0.045, 0.125, 0.17),
      // the blink in: riding behind the hero's shoulder
      { u: 0.215, p: () => c.H_(-0.6, 1.75, -1.4), l: () => c.F_(0, 0.1, 0), fov: 56, e: 'io', sh: 0.006 },
      { u: 0.265, p: () => c.H_(-0.5, 1.7, -0.5), l: () => c.F_(0, 0.1, 0), fov: 62, e: 'in', sh: 0.01 },
      ...cuts.slice(0, 13),
      { u: 0.86, p: () => c.E_(1.4, 1.6, -2.1), l: () => c.F_(0, 0.1, 0), fov: 44, e: 'out' },
      { u: 1, p: () => c.M_(-c.dist * 0.9, 1.8, -c.dist * 0.3), l: () => c.M_(0, 1.1, 0), fov: 52, e: 'io' },
    ];
    return all.sort((a, b) => a.u - b.u);
  },
  cues: (c) => [
    ...eyeCues(c, 0.04, 0.125),
    { u: 0.2, fn: () => { c.sound.playSwordSlash(false); CineOverlay.speed(true); } },
    { u: 0.27, fn: () => { CineOverlay.speed(false); c.trail(2.4); } },
    { u: 0.8, fn: () => c.sound.playSheathe() },
  ],
  hit: (c, i, n) => {
    const last = i === n - 1;
    const a = FLURRY_ANG[i % FLURRY_ANG.length];
    c.sound.playSwordSlash(last);
    c.sound.playUltTick(1 + i * 0.07);
    c.line(foePoint(c, (Math.random() - 0.5) * 0.4, 0.35 + Math.random() * 0.35), a, last ? 8 : 5.5, last ? 0.5 : 0.32, last ? 0.8 : 0.45);
    c.vfx.spawnSlashArc(c.E, c.color, last);
    c.vfx.spawnImpactSparks(c.E, last);
    c.sound.playHit(last);
    c.stop(last ? 150 : 26);
    c.shake(last ? 0.7 : 0.18, last ? 0.5 : 0.16);
    if (last) {
      c.line(c.foeNow, -a, 8, 0.5, 0.8);
      c.frame(3, 'slash', 0.9, 'x');
      c.flash(0xffffff, 320, 0.8);
      c.fx.burst(c.E, c.color, Math.min(c.k, 2.5));
      c.react('blown', 1.0);
      c.slow(0.4, 500);
      c.sound.playFinisher();
    } else c.react('shake', 1.2);
  },
  tick: (c, u) => {
    const P = c.E.clone().addScaledVector(c.f, -(c.foeR + 1.3));
    const go = smooth(seg(u, 0.2, 0.265));
    const back = smooth(seg(u, 0.9, 0.97));
    c.moveHero(P, go * (1 - back));
    dashFx(c, (u > 0.2 && u < 0.27) || (u > 0.9 && u < 0.97));
  },
};

// The real equipped spear leaves the hand, crosses the arena, and is caught
// behind the enemy before the Cavalier's rapid, forward thrusts.
const horizon: UltScript = {
  eye: [.04, .13, .22, .29],
  keys: c => [
    ...open(c, .07, .15, .22),
    { u: .26, cut: true, p: () => c.M_(-Math.max(4, c.dist * .75), 2.1, 0), l: () => c.M_(0, 1.1, 0), fov: 48 },
    { u: .48, p: () => c.M_(-Math.max(4, c.dist * .75), 2.1, 0), l: () => c.M_(0, 1.1, 0), fov: 48 },
    { u: .51, cut: true, p: () => c.E_(-3.3, 1.8, 1.5), l: () => c.E_(0, 1, .8), fov: 45 },
    { u: .60, p: () => c.E_(-3, 1.6, 1.5), l: () => c.E_(0, 1, .8), fov: 42 },
    { u: .63, cut: true, p: () => c.E_(2.8, 1.4, 1.2), l: () => c.E_(0, 1, .4), fov: 43 },
    { u: .87, p: () => c.E_(3.2, 1.6, 1.4), l: () => c.F_(0, 0, 0), fov: 46, sh: .008 },
    { u: .91, cut: true, p: () => c.M_(-Math.max(4, c.dist * .75), 2.1, 0), l: () => c.M_(0, 1.1, 0), fov: 50 },
    { u: 1, p: () => c.M_(-Math.max(4, c.dist * .75), 2.1, 0), l: () => c.M_(0, 1.1, 0), fov: 50 },
  ],
  cues: c => [
    ...eyeCues(c, .06, .14),
    { u: .08, fn: () => { c.sound.voices?.cavalier('throw'); CineOverlay.say('Watch where the spear leads.', 2200); } },
    { u: .34, fn: () => { c.sound.playSwordSlash(true); c.sound.playDodgeWhoosh(); } },
    { u: .43, fn: () => { c.vfx.spawnShadowBlink(c.H, c.color); c.sound.playDodgeWhoosh(); } },
    { u: .51, fn: () => { c.vfx.spawnShadowBlink(c.hero.root.position, c.color); c.sound.voices?.cavalier('reveal'); CineOverlay.say('The horizon is mine!', 1900); } },
    { u: .65, fn: () => { c.sound.voices?.cavalier('flurry'); CineOverlay.say('No escape! Break through!', 2400); } },
    { u: .90, fn: () => { c.vfx.spawnShadowBlink(c.hero.root.position, c.color); c.sound.playDodgeWhoosh(); } },
  ],
  hit: (c, i, n) => {
    const last = i === n - 1;
    c.sound.playSwordSlash(last); c.sound.playHit(last);
    const tip = c.hero.muzzlePoint.getWorldPosition(new THREE.Vector3());
    c.vfx.spawnSpearThrust(tip, c.foeNow.clone(), c.color);
    c.vfx.spawnImpactSparks(c.E, last);
    c.react(last ? 'flinch' : 'shake', last ? .8 : .35);
    c.shake(last ? .4 : .15, last ? .3 : .12);
    if (last) { c.frame(3, 'slash', 0); c.flash(c.color, 180, .4); c.sound.playFinisher(); }
  },
  tick: (c, u) => {
    const yaw = Math.atan2(c.f.x, c.f.z);
    if (c.st.horizonVisible === undefined) c.st.horizonVisible = c.hero.root.visible;
    const model = c.hero.weaponModel;
    const parent = c.hero.root.parent;
    // Clone shares the equipped weapon's geometry/materials: removing it must
    // never dispose those resources, which still belong to the hero.
    if (!c.st.horizonSpear && u < .57 && model && parent) {
      model.updateWorldMatrix(true, false);
      parent.updateWorldMatrix(true, false);
      const spear = model.clone(true);
      spear.visible = false;
      parent.add(spear);
      const matrix = new THREE.Matrix4().copy(parent.matrixWorld).invert().multiply(model.matrixWorld);
      matrix.decompose(spear.position, spear.quaternion, spear.scale);
      c.st.horizonSpear = spear;
      c.st.horizonStart = spear.position.clone();
    }
    const spear = c.st.horizonSpear as THREE.Object3D | undefined;
    if (spear && model && parent && u < .34) {
      model.updateWorldMatrix(true, false); parent.updateWorldMatrix(true, false);
      const matrix = new THREE.Matrix4().copy(parent.matrixWorld).invert().multiply(model.matrixWorld);
      matrix.decompose(spear.position, spear.quaternion, spear.scale);
      (c.st.horizonStart as THREE.Vector3).copy(spear.position);
    }
    const hidden = (u >= .43 && u < .51) || (u >= .90 && u < .95);
    c.hero.root.visible = !!c.st.horizonVisible && !hidden;
    if (u >= .48 && u < .93) c.placeHeroSafe(c.E.clone().addScaledVector(c.f, c.foeR + 1.35), yaw + Math.PI);
    else { c.hero.root.position.copy(c.H); c.setHeroYaw(yaw); }
    if (spear && parent) {
      spear.visible = u >= .34 && u < .57;
      if (spear.visible) {
        // The spear flies beyond the enemy to the newly appeared hero's hand.
        const start = c.st.horizonStart as THREE.Vector3;
        c.hero.root.updateWorldMatrix(true, true);
        let catchWorld = c.E.clone().addScaledVector(c.f, c.foeR + 1.35).add(new THREE.Vector3(0, 1.05, 0));
        if (model) {
          catchWorld = model.getWorldPosition(new THREE.Vector3());
          if (u < .48) {
            const localGrip = c.hero.root.worldToLocal(catchWorld.clone()).multiply(c.hero.root.scale);
            localGrip.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw + Math.PI);
            catchWorld = c.E.clone().addScaledVector(c.f, c.foeR + 1.35).add(localGrip);
          }
        }
        parent.updateWorldMatrix(true, false);
        const end = parent.worldToLocal(catchWorld);
        spear.position.lerpVectors(start, end, seg(u, .34, .57));
      }
    }
  },
  end: c => {
    const spear = c.st.horizonSpear as THREE.Object3D | undefined;
    spear?.removeFromParent();
    if (typeof c.st.horizonVisible === 'boolean') c.hero.root.visible = c.st.horizonVisible;
    c.hero.setWeaponVisible(true);
    c.sound.voices?.stop();
  },
};

// Veil of Twin Fangs: vanish, leave the enemy searching an empty arena,
// reappear at their back and deliver two close-range dagger thrusts.
const daggers: UltScript = {
  eye: [.04, .14, .28, .34],
  keys: c => [
    ...open(c, .08, .16, .26),
    // Pull out in time to actually see the Assassin vanish.
    { u: .29, cut: true, p: () => c.M_(-c.dist * .8, 1.8, -1.2), l: () => c.M_(0, 1.1, 0), fov: 48 },
    { u: .32, p: () => c.M_(-c.dist * .7, 1.7, -1.0), l: () => c.M_(0, 1.1, 0), fov: 45, e: 'io' },
    // Face the searching enemy: nothing stands in the space where the hero was.
    { u: .34, cut: true, p: () => c.E_(-1.6, 1.35, -2.7), l: () => c.F_(0, .05, 0), fov: 38 },
    { u: .57, p: () => c.E_(1.5, 1.4, -2.7), l: () => c.F_(0, .05, 0), fov: 36, e: 'io' },
    // Side-on reveal shows both the foe's back and the assassin's two hands.
    { u: .64, cut: true, p: () => c.E_(2.9, 1.35, 1.4), l: () => c.E_(0, 1.0, .65), fov: 43 },
    { u: .74, p: () => c.E_(2.5, 1.2, 1.4), l: () => c.E_(0, .95, .65), fov: 37, e: 'io' },
    { u: .78, cut: true, p: () => c.E_(-2.1, 1.1, 1.4), l: () => c.E_(0, 1.0, .35), fov: 38, sh: .01 },
    { u: .87, p: () => c.E_(-2.5, 1.5, 1.5), l: () => c.F_(0, 0, 0), fov: 42, e: 'out', sh: .015 },
    { u: .91, cut: true, p: () => c.M_(-c.dist * .8, 1.8, -1.2), l: () => c.M_(0, 1.1, 0), fov: 50 },
    { u: 1, p: () => c.M_(-c.dist * .8, 1.8, -1.2), l: () => c.M_(0, 1.1, 0), fov: 50 },
  ],
  cues: c => [
    ...eyeCues(c, .06, .15),
    { u: .025, fn: () => { c.sound.voices?.assassin('veil'); CineOverlay.say('The shadows do not hide me. They carry me.', 3500); } },
    { u: .30, fn: () => { c.vfx.spawnShadowBlink(c.H, c.color); c.sound.playDodgeWhoosh(); } },
    { u: .32, fn: () => { c.foe.human?.playActionAnimation('search', 3.8); } },
    { u: .34, fn: () => { c.sound.voices?.assassin('strike'); CineOverlay.say('Two blades. One heartbeat.', 3000); } },
    { u: .66, fn: () => { c.vfx.spawnShadowBlink(c.hero.root.position, c.color); c.sound.playDodgeWhoosh(); } },
    { u: .68, fn: () => { c.sound.voices?.assassin('finale'); CineOverlay.say('Now, let the dark close in.', 3000); } },
    { u: .735, fn: () => { c.trail(1.6); c.sound.playSwordSlash(false); } },
    { u: .90, fn: () => { c.vfx.spawnShadowBlink(c.hero.root.position, c.color); c.sound.playDodgeWhoosh(); } },
    { u: .95, fn: () => { c.vfx.spawnShadowBlink(c.H, c.color); } },
  ],
  hit: (c, i, n) => {
    const last = i === n - 1;
    c.sound.playSwordSlash(last); c.sound.playHit(last);
    c.vfx.spawnImpactSparks(c.E, last);
    c.line(c.foeNow, last ? -.6 : .6, last ? 3.5 : 2.5, .12, .3);
    c.stop(last ? 140 : 65); c.shake(last ? .55 : .25, last ? .4 : .16);
    if (last) { c.frame(3, 'slash', .7, 'x'); c.flash(c.color, 220, .5); c.react('flinch', .8); c.sound.playFinisher(); }
    else c.react('shake', .5);
  },
  tick: (c, u) => {
    if (c.st.daggerVisible === undefined) c.st.daggerVisible = c.hero.root.visible;
    const baseYaw = Math.atan2(c.f.x, c.f.z);
    const hidden = (u >= .30 && u < .66) || (u >= .90 && u < .95);
    c.hero.root.visible = !!c.st.daggerVisible && !hidden;
    // Teleport only while hidden, and turn to face the foe's back (+f is
    // behind the enemy, who normally faces the hero at -f).
    if (u >= .62 && u < .93) {
      const behind = c.E.clone().addScaledVector(c.f, c.foeR + .65);
      c.placeHeroSafe(behind, baseYaw + Math.PI);
    } else {
      c.hero.root.position.copy(c.H);
      c.setHeroYaw(baseYaw);
    }
    if (u >= .32 && u < .64) {
      const look = Math.sin(seg(u, .32, .64) * Math.PI * 3) * Math.sin(seg(u, .32, .64) * Math.PI);
      c.foe.root.rotation.y = baseYaw + Math.PI + look * .48;
    } else if (u >= .64 && !c.st.daggerSearchDone) {
      c.foe.root.rotation.y = baseYaw + Math.PI;
      if (c.foe.human?.currentAction === 'search') c.foe.human.stopActionAnimation();
      c.st.daggerSearchDone = true;
    }
  },
  end: c => {
    if (typeof c.st.daggerVisible === 'boolean') c.hero.root.visible = c.st.daggerVisible;
    c.foe.root.rotation.y = Math.atan2(c.f.x, c.f.z) + Math.PI;
    if (c.foe.human?.currentAction === 'search') c.foe.human.stopActionAnimation();
    c.sound.voices?.stop();
  },
};

// =====================================================================================================================
// 10. HEAVEN'S VERDICT  (Longsword) : the blade raised to the sky, a column of light answers the cleave
// =====================================================================================================================
const judge: UltScript = {
  eye: [0.05, 0.15, 0.27, 0.37],
  keys: (c) => [
    ...open(c, 0.06, 0.155, 0.22),
    { u: 0.28, p: () => c.H_(-0.8, 0.3, 1.9), l: () => c.H_(0, 2.6, 0.2), fov: 54, e: 'io' },
    { u: 0.495, p: () => c.H_(-0.5, 1.2, 3.6), l: () => c.H_(0, 3.0, 0.1), fov: 52, e: 'lin', sh: 0.004 },
    { u: 0.5, cut: true, p: () => c.M_(-c.dist * 1.3, 1.9, 0), l: () => c.M_(0, 2.4, 0.1), fov: 56 },
    { u: 0.61, p: () => c.M_(-c.dist * 1.15, 1.7, 0), l: () => c.M_(0, 1.9, 0.2), fov: 50, e: 'lin', sh: 0.014 },
    { u: 0.615, cut: true, p: () => c.E_(-1.1, 1.3, -3.0), l: () => c.F_(0, 0.3, 0), fov: 40, sh: 0.016 },
    { u: 0.74, p: () => c.E_(-1.6, 1.0, -3.6), l: () => c.F_(0, 0.9, 0), fov: 46, e: 'out' },
    { u: 0.745, cut: true, p: () => c.EYE_(1.2, 0.35, 0.05), l: () => c.eye, fov: 26 },
    { u: 0.88, p: () => c.EYE_(1.6, 0.5, 0.1), l: () => c.eye, fov: 34, e: 'out' },
    { u: 1, p: () => c.M_(-c.dist * 0.9, 1.8, -c.dist * 0.3), l: () => c.M_(0, 1.1, 0), fov: 52, e: 'io' },
  ],
  cues: (c) => [
    ...eyeCues(c, 0.06, 0.155),
    {
      u: 0.3,
      fn: () => {
        c.fx.chargeGlow(c.hero.muzzlePoint, c.color, 1.5, 2.4);
        c.fx.converge(c.hero.muzzlePoint, c.color, 1.2, 26, 2.2);
        c.vfx.spawnAuraRing(c.hp, c.color);
      },
    },
    { u: 0.34, fn: () => c.sound.playVerdict() },
    { u: 0.48, fn: () => c.vfx.spawnAuraRing(c.E, c.color) },
    {
      u: 0.55,
      fn: () => {
        c.trail(0.6);
        c.fx.pillar(c.E, 46, 1.9 * Math.min(c.k, 2.6), c.color, 1.5);
        c.fx.crescent(c.hero.muzzlePoint.getWorldPosition(V()), new THREE.Euler(0, Math.atan2(c.f.x, c.f.z) + Math.PI / 2, 0), 2.4, c.color, 0.5);
      },
    },
  ],
  hit: (c) => {
    c.vfx.spawnShockwave(c.E, c.color, 2.3);
    c.fx.burst(c.E, c.color, Math.min(c.k, 2.5));
    c.fx.debris(c.E, 14, 0xd9c27a, 0.8);
    c.fx.groundCrack(c.E, 3.5 * Math.min(c.k, 2), c.color, 1.5);
    c.frame(3, 'slash', 1.35);
    c.flash(0xffffff, 520, 1);
    c.stop(170);
    c.slow(0.4, 700);
    c.shake(1.0, 0.7);
    c.sound.playHit(true);
    c.sound.playFinisher();
    c.react('stagger', 1.3);
  },
};

/** A live point between the caster's actual hands, shared by the charge and beam. */
function justiceAnchor(c: UltCtx): THREE.Object3D {
  let anchor = c.st.justiceAnchor as THREE.Object3D | undefined;
  if (!anchor) { anchor = new THREE.Object3D(); c.st.justiceAnchor = anchor; }
  const right = c.hero.handWorld(new THREE.Vector3(), 'right');
  const left = c.hero.handWorld(new THREE.Vector3(), 'left');
  anchor.position.copy(right).add(left).multiplyScalar(.5).addScaledVector(c.f, .10);
  return anchor;
}

// Justice Blast: gather light between two palms and drive one sustained beam
// through the target, with an original voiced call rather than a stock bark.
const radiance: UltScript = {
  eye: [.04, .16, .48, .62],
  keys: c => [
    ...open(c, .05, .14, .21),
    { u: .25, cut: true, p: () => c.H_(-3.1, 1.45, 3.9), l: () => c.CHEST_(0, -.08, .2), fov: 48 },
    { u: .42, p: () => c.H_(-2.8, 1.35, 3.4), l: () => c.CHEST_(0, -.08, .2), fov: 46, e: 'io' },
    { u: .52, p: () => c.H_(-2.5, 1.35, 3.2), l: () => c.CHEST_(0, -.08, .2), fov: 44, e: 'in' },
    { u: .58, cut: true, p: () => c.M_(-Math.max(6, c.dist * 1.2), 2.0, -.3), l: () => c.M_(0, 1.05, 0), fov: 48, sh: .025 },
    { u: .70, p: () => c.M_(-Math.max(5.5, c.dist * 1.1), 1.8, .4), l: () => c.F_(0, 0, 0), fov: 45, e: 'lin', sh: .03 },
    { u: .76, cut: true, p: () => c.E_(1.8, 1.4, -2.6), l: () => c.F_(0, 0, 0), fov: 38, sh: .045 },
    { u: .86, p: () => c.E_(-1.8, 1.7, -2.5), l: () => c.F_(0, 0, 0), fov: 44, e: 'out' },
    { u: .90, cut: true, p: () => c.H_(2.7, 1.5, 3.5), l: () => c.CHEST_(0, 0, 0), fov: 46 },
    { u: 1, p: () => c.M_(-c.dist * .85, 1.8, -1.2), l: () => c.M_(0, 1.1, 0), fov: 50, e: 'io' },
  ],
  cues: c => [
    ...eyeCues(c, .06, .15),
    { u: .02, fn: () => { c.sound.voices?.justice('charge'); CineOverlay.say('Let the heavens bear witness. I gather the light for those who cannot stand alone.', 5500); } },
    { u: .23, fn: () => { c.sound.playUltIgnite(); c.fx.converge(justiceAnchor(c), c.color, 3.8, 30, 1.6); c.fx.chargeGlow(justiceAnchor(c), c.color, 5.1, 1.5); } },
    { u: .42, fn: () => { c.sound.voices?.justice('fire'); CineOverlay.say('Face the dawn! Justice Blast!', 3300); c.sound.playUltTick(1.6); } },
    { u: .59, fn: () => {
      const start = justiceAnchor(c).position.clone();
      // Continue past the target and beyond the cinema frame, retaining the exact aim angle.
      const direction = c.foeNow.clone().sub(start).normalize();
      const end = start.clone().addScaledVector(direction, Math.max(45, c.dist + c.foeR + 30));
      c.fx.justiceBeam(start, end, .38 * Math.min(c.k, 1.6), c.color, 3.8);
      c.fx.glint(start, 0xffffff, 1.8, .7); c.flash(0xfff5d4, 230, .6);
      c.sound.playUltIgnite(); c.shake(.45, .5);
    } },
    { u: .73, fn: () => { c.sound.voices?.justice('end'); CineOverlay.say('No shadow can endure this radiance.', 3000); } },
  ],
  hit: (c, i, n) => {
    const last = i === n - 1;
    c.vfx.spawnImpactPop(c.E, c.color, true); c.vfx.spawnImpactSparks(c.E, last);
    c.sound.playHit(last); c.shake(last ? .9 : .18, last ? .55 : .14); c.stop(last ? 150 : 12);
    if (last) {
      c.flash(0xfff3cc, 330, .75); c.fx.burst(c.E, c.color, Math.min(c.k, 2));
      c.frame(3, 'gun', 0); c.react('blown', .8); c.sound.playFinisher();
    } else c.react('shake', .65);
  },
  tick: c => { justiceAnchor(c); },
  end: c => { c.sound.voices?.stop(); },
};

/** A short-lived gag prop, attached to the glove rather than replacing the equipped weapon. */
function boxerGun(c: UltCtx): THREE.Object3D {
  const existing = c.st.boxerGun as THREE.Object3D | undefined;
  if (existing) return existing;
  const gun = new THREE.Group();
  gun.name = 'boxer-ultimate-pistol';
  const metal = new THREE.MeshStandardMaterial({ color: 0x707985, roughness: .48, metalness: .42 });
  const grip = new THREE.MeshStandardMaterial({ color: 0x704329, roughness: .7 });
  const part = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material): void => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x,y,z); mesh.castShadow = true; gun.add(mesh);
  };
  // A recognisable revolver silhouette: the grip sits within the glove,
  // a round cylinder crosses the frame, and the barrel points toward the foe.
  part(.085,.16,.09,0,-.065,.10,grip);
  part(.10,.085,.23,0,.11,.29,metal);
  const cylinder = new THREE.Mesh(new THREE.CylinderGeometry(.076,.076,.13,12), metal);
  cylinder.name = 'boxer-revolver-cylinder'; cylinder.rotation.z = Math.PI / 2;
  cylinder.position.set(0,.055,.29); cylinder.castShadow = true; gun.add(cylinder);
  part(.085,.075,.25,0,.055,.46,metal);
  part(.045,.03,.035,0,.12,.56,metal);
  const muzzle = new THREE.Object3D(); muzzle.name = 'boxer-pistol-muzzle'; muzzle.position.set(0,.055,.59); gun.add(muzzle);
  c.hero.weaponSocket.add(gun);
  c.st.boxerGun = gun;
  return gun;
}

/** Behind the opponent, offset just enough to keep the approaching boxer visible
 * over the shoulder even as he closes the distance. Works for large foes too. */
function boxerRollPOV(c: UltCtx): THREE.Vector3 {
  const back = c.foeR + .65;
  const distance = Math.max(.75, c.fp.clone().sub(c.hp).dot(c.f));
  const heroSide = c.hp.clone().sub(c.fp).dot(c.l) * c.sg;
  const shoulder = Math.max(c.foeR + .35, ((c.foeR + .36) * (distance + back) - heroSide * back) / distance);
  return c.fp.clone().addScaledVector(c.f, back).addScaledVector(c.l, c.sg * shoulder)
    .setY(c.fp.y + Math.max(1.25, Math.min(c.foeTop * .70, 4.0)));
}

/** The prop is created by the draw cue, never by camera evaluation. */
function boxerGunPoint(c: UltCtx): THREE.Vector3 {
  const gun = c.st.boxerGun as THREE.Object3D | undefined;
  if (gun) {
    gun.updateWorldMatrix(true, false);
    return gun.localToWorld(new THREE.Vector3(0, .07, .34));
  }
  return c.hero.weaponSocket.getWorldPosition(new THREE.Vector3());
}

/** Aim for the upper body even when the target's bounds include low weapons or limbs. */
function boxerImpactAim(c: UltCtx): THREE.Vector3 {
  return c.foeNow.clone().setY(c.fp.y + Math.max(c.foeMid, c.foeTop * .58));
}

/** The impact is on the side of the target facing the shooter, not at its feet. */
function boxerShotContact(c: UltCtx): THREE.Vector3 {
  return boxerImpactAim(c).addScaledVector(c.f, -c.foeR * .65);
}

/** A front three-quarter portrait of the target, tracking the knockback. */
function boxerImpactCamera(c: UltCtx, push: number): THREE.Vector3 {
  const scale = Math.max(1, c.k);
  return boxerImpactAim(c).addScaledVector(c.f, -(c.foeR + (1.65 - push) * scale))
    .addScaledVector(c.l, c.sg * 2.5 * scale).addScaledVector(c.up, .12 * scale);
}

const boxerRoll: UltScript = {
  eye: [.03,.10,.16,.22],
  keys: c => [
    ...open(c,.05,.105,.15),
    // From behind the opponent: the rolling boxer closes straight toward us.
    { u:.16, cut:true, p:()=>boxerRollPOV(c), l:()=>c.H_(0,1.20,0), fov:48 },
    { u:.53, p:()=>boxerRollPOV(c), l:()=>c.H_(0,1.20,0), fov:45, e:'lin', sh:.006 },
    // Reveal the gag prop, then cut to the target BEFORE the shot so the hit reads.
    { u:.54, cut:true, p:()=>boxerGunPoint(c).addScaledVector(c.l, -c.sg * 1.25).addScaledVector(c.f, .25).addScaledVector(c.up, .28), l:()=>boxerGunPoint(c), fov:32 },
    { u:.61, p:()=>boxerGunPoint(c).addScaledVector(c.l, -c.sg * 1.15).addScaledVector(c.f, .25).addScaledVector(c.up, .25), l:()=>boxerGunPoint(c), fov:30, e:'lin', sh:.008 },
    { u:.615, cut:true, p:()=>boxerImpactCamera(c, 0), l:()=>boxerImpactAim(c), fov:39 },
    { u:.675, p:()=>boxerImpactCamera(c, .28), l:()=>boxerImpactAim(c), fov:37, e:'lin', sh:.008 },
    // The camera is in front of him for the fourth-wall punchline.
    { u:.68, cut:true, p:()=>c.H_(1.9,1.65,1.05), l:()=>c.H_(0,1.55,0), fov:30 },
    { u:.91, p:()=>c.H_(1.65,1.65,.95), l:()=>c.H_(0,1.55,0), fov:28, e:'lin' },
    { u:1, p:()=>c.M_(-Math.max(4,c.dist*.8),1.7,-.8), l:()=>c.M_(0,1.1,0), fov:48, e:'io' },
  ],
  cues: c => [
    ...eyeCues(c,.04,.12),
    { u:.10, fn:()=>{ c.sound.voices?.boxerUltimate('roll'); CineOverlay.say('Awa lang ka, boanga ka!', 4300); } },
    ...[.23,.30,.37,.44].map(u=>({u,fn:()=>{ c.sound.playDodgeWhoosh(); c.vfx.spawnFootstepDust(c.hero.root.position, false); }})),
    { u:.55, fn:()=>{ boxerGun(c); c.sound.playEquip(); } },
    { u:.69, fn:()=>{ c.sound.voices?.boxerUltimate('punchline'); CineOverlay.say('Hahaha, ede tipaklong!', 4300); } },
  ],
  hit: c => {
    const gun = boxerGun(c);
    gun.updateWorldMatrix(true,true);
    const muzzle = gun.getObjectByName('boxer-pistol-muzzle')!.getWorldPosition(new THREE.Vector3());
    const contact = boxerShotContact(c);
    // These two VFX APIs add 1.2m internally; compensate so the burst lands on the body.
    const impactBase = contact.clone().addScaledVector(c.up, -1.2);
    c.vfx.spawnMuzzleFlashAndTracer(muzzle, contact, false, 0xffd27a);
    c.vfx.spawnImpactSparks(impactBase, true); c.vfx.spawnImpactPop(impactBase, 0xffb65b, true);
    c.sound.playGunshot(true); c.sound.playHit(true);
    c.fx.bloom(muzzle, 0xffd27a, .65, .16); c.fx.glint(contact, 0xffe5a3, .65 * Math.min(c.k, 2), .3);
    c.flash(0xffe2a0, 110, .28);
    c.frame(2, 'gun', 0); c.react('blown', .85); c.shake(.42,.28); c.stop(100);
  },
  tick: (c,u) => {
    const yaw = Math.atan2(c.f.x,c.f.z);
    const advance = smooth(seg(u,.16,.50));
    const back = smooth(seg(u,.90,.99));
    const swayEnvelope = smooth(seg(u,.16,.20)) * (1 - smooth(seg(u,.47,.51)));
    const sway = Math.sin(seg(u,.16,.50) * Math.PI * 8) * .52 * swayEnvelope;
    const distance = Math.max(0,c.dist - c.foeR - 1.15);
    const pos = c.H.clone().addScaledVector(c.f,distance * advance * (1-back)).addScaledVector(c.l,sway);
    c.placeHeroSafe(pos,yaw);
    if (u >= .16 && u < .50 && (c.st.boxerGhostAt === undefined || u - (c.st.boxerGhostAt as number) >= .016)) {
      c.st.boxerGhostAt = u;
      const cancel = c.vfx.spawnPoseAfterimage(c.hero.root, 0xffd36b);
      if (cancel) ((c.st.boxerGhosts ??= []) as (() => void)[]).push(cancel);
    }
    if (u >= .54) boxerGun(c);
    if (u >= .68 && u < .91) {
      c.hero.headGroup.updateWorldMatrix(true,false);
      c.hero.headGroup.lookAt(c.cam.position);
    }
  },
  end: c => {
    for (const cancel of (c.st.boxerGhosts as (() => void)[] | undefined) ?? []) cancel();
    delete c.st.boxerGhosts;
    const gun = c.st.boxerGun as THREE.Object3D | undefined;
    if (gun) {
      gun.removeFromParent();
      const materials = new Set<THREE.Material>();
      gun.traverse(part => { if (part instanceof THREE.Mesh) { part.geometry.dispose(); for (const m of Array.isArray(part.material) ? part.material : [part.material]) materials.add(m); } });
      for (const material of materials) material.dispose();
      delete c.st.boxerGun;
    }
    c.sound.voices?.stop();
  },
};

export const SCRIPTS: Record<UltId, UltScript> = { iaido, quickdraw, snipe, barrage, blast, slam, reap, whirl, flurry, judge, radiance, daggers, horizon, boxer_roll: boxerRoll };
