// Pose blocks of the ten Overdrive ultimates. Same IK target vocabulary as the regular attack poses in RoninAnimator
// (handR / handL / swordF / swordUp live in the CHEST frame, feet in the root frame); every block is a pure function of
// the action progress u (0..1) with the beats of ./ultBeats, so the camera script can follow it frame for frame.
import * as THREE from 'three';
import { ULT } from './ultBeats';
import type { UltId } from './ultBeats';

interface Foot {
  x: number;
  z: number;
  yaw: number;
  lift: number;
  pitch: number;
}
/** the part of the animator's Pose these blocks write */
export interface UltPoseTarget {
  pelvisX: number;
  pelvisY: number;
  pelvisZ: number;
  pelvisYaw: number;
  pelvisRoll: number;
  pelvisPitch: number;
  chestYaw: number;
  chestPitch: number;
  chestRoll: number;
  headYaw: number;
  headPitch: number;
  headRoll: number;
  air: number;
  lift: number;
  spin: number;
  flip: number;
  tilt: number;
  carry: number;
  twoHand: number;
  shaft: number;
  leftOnRope: number;
  footL: Foot;
  footR: Foot;
  handR: THREE.Vector3;
  handL: THREE.Vector3;
  poleR: THREE.Vector3;
  poleL: THREE.Vector3;
  swordF: THREE.Vector3;
  swordUp: THREE.Vector3;
}

/** things a pose asks of the rest of the rig */
export interface UltExtras {
  /** pin the blade to the target orientation (sheathed in the saya) instead of letting the spring lag */
  snap: boolean;
  /** weapon mesh hidden (blade inside the scabbard / holstered) */
  hideWeapon: boolean;
  /** 0..1: the saya is brought across the belly for the draw */
  scabbardK: number;
  /** metres the saya is pulled back along its axis while the blade slides out */
  pull: number;
  /** drive the right hand + blade from the scabbard (pelvis frame) instead of the chest-frame targets: 0..1 */
  grip: number;
  /** extra metres the grip sits out from the mouth along the hilt */
  gripOut: number;
  /** blade direction in the pelvis frame (grip mode only) */
  bladeDir: THREE.Vector3;
}

export function newUltExtras(): UltExtras {
  return { snap: false, hideWeapon: false, scabbardK: 0, pull: 0, grip: 0, gripOut: 0.1, bladeDir: new THREE.Vector3(0, 0, 1) };
}

const TAU = Math.PI * 2;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const seg = (u: number, a: number, b: number): number => Math.min(1, Math.max(0, (u - a) / (b - a)));
const ease = (x: number): number => x * x * (3 - 2 * x);
const kick = (u: number, t0: number, d = 0.05): number => (u < t0 ? 0 : Math.exp(-(u - t0) / d) * (1 - Math.exp(-(u - t0) / 0.006)));
const sstep = (a: number, b: number, x: number): number => ease(seg(x, a, b));

function feet(A: UltPoseTarget, fl: [number, number, number], fr: [number, number, number]): void {
  A.footL.x = fl[0];
  A.footL.z = fl[1];
  A.footL.yaw = fl[2];
  A.footR.x = fr[0];
  A.footR.z = fr[1];
  A.footR.yaw = fr[2];
}

/** hold-the-rifle-to-the-shoulder aim (shared by the marksman blocks) */
function shoulderAim(A: UltPoseTarget, w: number, lowered: number): void {
  A.handR.set(lerp(-0.28, -0.2, w), lerp(0.34, 0.58, w), lerp(0.4, 0.62, w));
  A.swordF.set(0.02 * w, lerp(-0.4, 0.04, w), lerp(0.9, 1, w));
  A.handL.set(lerp(0.1, 0.05, w), lerp(0.4, 0.5, w), lerp(0.5, 0.5, w));
  A.swordUp.set(0, 1, 0);
  A.poleL.set(0.6, -0.2, -0.8);
  void lowered;
}

export function ultPose(id: UltId, u: number, A: UltPoseTarget, t: number, X: UltExtras): void {
  const impacts = ULT[id].impacts;
  A.carry = 1;
  A.leftOnRope = 0;
  A.twoHand = 0;
  X.snap = false;
  X.hideWeapon = false;
  X.scabbardK = 0;
  X.pull = 0;
  X.grip = 0;
  const br = Math.sin(t * 1.9);

  switch (id) {
    // ---------------------------------------------------------------------------------------------------------------
    case 'iaido': {
      // stance (blade sheathed, left hand on the saya) -> draw -> flash cut -> blade out behind the foe -> flick -> sheathe
      const st = ease(seg(u, 0, 0.12));
      const draw = ease(seg(u, 0.335, 0.375));
      const cut = ease(seg(u, 0.372, 0.425));
      const after = ease(seg(u, 0.425, 0.47));
      const flick = seg(u, 0.74, 0.8);
      const back = ease(seg(u, 0.8, 0.855));
      const rise = ease(seg(u, 0.87, 1));
      X.scabbardK = st * (1 - rise);
      X.pull = draw * (1 - cut) * 0.34;
      const sheathed = u < 0.372 || u > 0.855;
      X.snap = (u > 0.12 && u < 0.372) || u > 0.855;
      X.hideWeapon = u > 0.862 && u < 0.935;
      // grip mode: hand + blade follow the saya (stance, draw start and the return)
      X.grip = sheathed ? 1 : back > 0 && u < 0.855 ? back : 0;
      X.gripOut = 0.1 + 0.62 * draw * (1 - cut);
      X.bladeDir.set(0, 0, 1); // filled by the animator from the saya axis
      // body
      const crouch = lerp(0.2, 0.32, after) * st * (1 - rise);
      A.pelvisY = -crouch - 0.04 * br * (1 - after);
      A.chestPitch = 0.16 * st * (1 - after) + 0.12 * after * (1 - rise);
      A.chestYaw = 0.52 * st * (1 - cut) + 0.3 * draw * (1 - cut) + lerp(0, -0.78, cut) * (1 - back) + 0.35 * back * (1 - rise);
      A.pelvisYaw = 0.22 * st * (1 - cut) + lerp(0, -0.5, cut) * (1 - back);
      A.headYaw = -A.chestYaw * 0.55;
      A.headPitch = 0.12 * st * (1 - cut);
      feet(A, [lerp(0.26, 0.3, cut), lerp(-0.22, -0.5, cut) * (1 - rise * 0.8), 0.7], [-0.2, lerp(0.3, 0.62, cut) * (1 - rise * 0.7), -0.1]);
      if (cut > 0.001 && !X.grip) {
        // the flash cut: blade whipped out and across to the right, then held low behind the foe
        const w = cut;
        A.handR.set(lerp(-0.1, -0.58, w), lerp(0.2, 0.42, w), lerp(0.55, 0.42, w));
        A.swordF.set(lerp(0.2, -0.93, w), lerp(0.05, 0.02, w), lerp(0.9, 0.36, w));
        A.swordUp.set(0, 1, 0);
        A.handL.set(lerp(0.2, 0.55, w), lerp(0.1, 0.3, w), lerp(0.3, -0.3, w));
        A.poleR.set(-0.6, 0.1, -0.5);
        const f = flick;
        A.handR.y += 0.1 * Math.sin(f * Math.PI);
        A.swordF.y += 0.5 * Math.sin(f * Math.PI * 2) * (1 - back);
      } else if (!X.grip) {
        A.handR.set(-0.58, 0.42, 0.42);
        A.swordF.set(-0.93, 0.02, 0.36);
        A.swordUp.set(0, 1, 0);
        A.handL.set(0.4, 0.2, 0.2);
      }
      if (u < 0.372 || X.grip > 0) A.handL.set(0.22, 0.1, 0.34);
      A.twoHand = 0;
      break;
    }

    // ---------------------------------------------------------------------------------------------------------------
    case 'quickdraw': {
      const ready = ease(seg(u, 0, 0.12)) * (1 - ease(seg(u, 0.33, 0.4)));
      const draw = ease(seg(u, 0.33, 0.4));
      const sw = ease(seg(u, 0.4, 0.76));
      const fin = ease(seg(u, 0.77, 0.86));
      let k = 0;
      for (const im of impacts) k += kick(u, im - 0.012, 0.022);
      const fan = draw * (1 - ease(seg(u, 0.76, 0.82)));
      A.pelvisY = -0.14 * Math.max(ready, fan) - 0.02 * br;
      A.pelvisYaw = lerp(-0.4, 0.45, sw) * fan + 0.2 * ready;
      A.chestYaw = lerp(-0.95, 1.0, sw) * fan + 0.5 * ready + 0.2 * fin;
      A.chestPitch = 0.04 * fan - 0.07 * k + 0.1 * ready;
      A.headYaw = -A.chestYaw * 0.7;
      A.headPitch = 0.1 * ready - 0.12 * fin;
      // gun: low at the hip -> snapped up -> locked out while the torso sweeps -> upright by the cheek
      const aimX = -0.27;
      A.handR.set(lerp(-0.34, aimX, draw) + 0.08 * fin, lerp(0.16, 0.5, draw) + 0.03 * k + 0.1 * fin, lerp(0.26, 0.56, draw) - 0.05 * k - 0.28 * fin);
      A.swordF.set(0, lerp(-0.9, 0.02 + 0.07 * k, draw) + 0.98 * fin, lerp(0.4, 1, draw) - 0.8 * fin);
      A.swordUp.set(0, 1, 0);
      A.handL.set(lerp(0.12, 0.05 * Math.sin(u * 70), draw), lerp(0.2, 0.4, draw) + 0.02 * Math.sin(u * 35), lerp(0.3, 0.38, draw));
      A.poleL.set(0.4, -0.3, -0.8);
      feet(A, [0.28, -0.24, 0.8], [-0.2, 0.3, 0]);
      X.hideWeapon = false;
      break;
    }

    // ---------------------------------------------------------------------------------------------------------------
    case 'snipe': {
      const w = ease(seg(u, 0.25, 0.37));
      const rel = ease(seg(u, 0.86, 0.98));
      const k = kick(u, 0.54, 0.09) + 0.4 * kick(u, 0.54, 0.4);
      const settle = w * (1 - rel);
      shoulderAim(A, w, 1 - w);
      A.pelvisY = -0.3 * settle - 0.03 * br * (1 - w);
      A.pelvisYaw = 0.25 * settle;
      A.chestYaw = 0.34 * settle + 0.2 * (1 - w) * ease(seg(u, 0, 0.1));
      A.chestPitch = 0.12 * settle - 0.24 * k + 0.012 * Math.sin(t * 1.4) * settle;
      A.headYaw = -0.3 * settle;
      A.headRoll = 0.1 * settle;
      A.pelvisZ = -0.1 * k;
      A.handR.y += 0.1 * k;
      A.handR.z -= 0.14 * k;
      // returning the rifle to the shoulder
      A.handR.x = lerp(A.handR.x, -0.3, rel);
      A.handR.y = lerp(A.handR.y, 0.42, rel);
      A.swordF.y = lerp(A.swordF.y, 0.8, rel);
      A.swordF.z = lerp(A.swordF.z, 0.3, rel);
      feet(A, [0.3, -0.22, 0.9], [-0.16, 0.34, 0]);
      break;
    }

    // ---------------------------------------------------------------------------------------------------------------
    case 'barrage': {
      const br2 = ease(seg(u, 0.26, 0.36)) * (1 - ease(seg(u, 0.8, 0.92)));
      const fire = seg(u, 0.36, 0.8);
      let k = 0;
      for (const im of impacts) k += kick(u, im - 0.01, 0.02);
      const buzz = fire > 0 && fire < 1 ? Math.sin(t * 95) : 0;
      A.pelvisY = -0.24 * br2;
      A.chestPitch = 0.12 * br2 - 0.05 * k;
      A.chestYaw = 0.2 * br2 + lerp(-0.4, 0.45, ease(fire)) * (fire > 0 && fire < 1 ? 1 : 0);
      A.headYaw = -A.chestYaw * 0.6;
      A.handR.set(-0.28, lerp(0.3, 0.32, br2) + 0.012 * buzz, lerp(0.42, 0.46, br2) - 0.03 * k);
      A.swordF.set(0, lerp(-0.2, 0.03, br2) + 0.03 * k, 1);
      A.swordUp.set(0, 1, 0);
      A.handL.set(0.14, lerp(0.3, 0.34, br2) + 0.01 * buzz, lerp(0.5, 0.6, br2));
      A.poleL.set(0.5, -0.4, -0.7);
      feet(A, [lerp(0.2, 0.32, br2), lerp(-0.1, -0.2, br2), 0.7], [lerp(-0.2, -0.3, br2), lerp(0.1, 0.26, br2), -0.1]);
      break;
    }

    // ---------------------------------------------------------------------------------------------------------------
    case 'radiance': {
      // Grounded two-handed gathering at the hip, then both palms drive a
      // sustained beam forward. The torso and front foot brace against recoil.
      const gather = ease(seg(u, .14, .30));
      const fire = ease(seg(u, .53, .59));
      const recover = ease(seg(u, .87, .99));
      const hold = 1 - recover;
      const tremor = Math.sin(t * 23) * .012 * gather * (1 - fire);
      A.lift = 0; A.air = 0; A.twoHand = 0; A.carry = 1;
      A.pelvisY = -.10 - .13 * gather * hold;
      A.pelvisYaw = -.26 * gather * hold + .16 * fire * hold;
      A.chestYaw = -.34 * gather * hold + .30 * fire * hold;
      A.chestPitch = .08 * gather - .16 * fire * hold;
      A.headYaw = -A.chestYaw * .7; A.headPitch = -.10;
      A.handR.set(lerp(-.39, -.29, gather) + .10 * fire, lerp(.36, .27, gather) + .30 * fire + tremor, lerp(.26, .33, gather) + .36 * fire);
      A.handL.set(lerp(.42, -.08, gather) + .20 * fire, lerp(.43, .31, gather) + .26 * fire - tremor, lerp(.30, .36, gather) + .35 * fire);
      A.swordF.set(0, .06, 1); A.swordUp.set(0, 1, 0);
      A.poleR.set(-.9, -.15, -.6); A.poleL.set(.85, -.15, -.6);
      feet(A, [.31, .30, .18], [-.29, -.32, -.45]);
      X.hideWeapon = u < .94;
      break;
    }

    // ---------------------------------------------------------------------------------------------------------------
    case 'blast': {
      const raise = ease(seg(u, 0.26, 0.46));
      const rel = ease(seg(u, 0.74, 0.92));
      const hold = raise * (1 - rel);
      const k = kick(u, 0.56, 0.08) + kick(u, 0.7, 0.08);
      const charge = seg(u, 0.3, 0.56);
      const pump = Math.sin(seg(u, 0.6, 0.68) * Math.PI);
      A.pelvisY = -0.2 * hold - 0.06 * k;
      A.pelvisZ = -0.2 * k;
      A.chestPitch = 0.06 * hold - 0.42 * k + 0.012 * Math.sin(t * 70) * charge * (1 - ease(seg(u, 0.56, 0.58)));
      A.chestYaw = 0.3 * hold;
      A.headYaw = -0.25 * hold;
      A.handR.set(lerp(-0.3, -0.22, raise), lerp(0.3, 0.55, raise) + 0.12 * k, lerp(0.45, 0.6, raise) - 0.14 * k);
      A.swordF.set(0.02, lerp(-0.2, 0.05, raise) + 0.3 * k + 0.8 * rel, lerp(1, 1, raise) - 0.5 * rel);
      A.swordUp.set(0, 1, 0);
      A.handL.set(0.08, 0.5, 0.56 - 0.2 * pump - 0.1 * Math.sin(seg(u, 0.34, 0.5) * Math.PI));
      A.poleL.set(0.5, -0.3, -0.8);
      feet(A, [0.32, -0.3, 0.8], [-0.24, 0.32, 0]);
      break;
    }

    // ---------------------------------------------------------------------------------------------------------------
    case 'slam': {
      const wind = ease(seg(u, 0.26, 0.4));
      const lf = seg(u, 0.4, 0.62);
      const arc = Math.pow(Math.sin(Math.PI * lf), 0.85);
      const plunge = ease(seg(u, 0.555, 0.63));
      const land = ease(seg(u, 0.63, 0.68)) * (1 - ease(seg(u, 0.74, 0.95)));
      const rise = ease(seg(u, 0.74, 0.96));
      const raise = ease(seg(u, 0.4, 0.5)) * (1 - plunge);
      A.lift = 3.3 * arc;
      A.air = u > 0.4 && u < 0.625 ? 1 : 0;
      A.flip = -0.28 * Math.sin(Math.PI * seg(u, 0.4, 0.56)) + 0.5 * plunge * (1 - land);
      A.pelvisY = -0.3 * wind * (1 - ease(seg(u, 0.4, 0.43))) - 0.34 * land;
      A.chestPitch = 0.26 * wind * (1 - raise) - 0.28 * raise + 0.5 * plunge * (1 - land) + 0.3 * land * (1 - rise);
      A.headPitch = -0.2 * raise + 0.15 * land;
      // two-hand grip: on the shoulder -> pulled back -> straight up -> driven down into the ground
      A.twoHand = 1;
      A.handR.set(lerp(-0.38, -0.2, Math.max(raise, plunge)), lerp(0.82, 1.18, raise) * (1 - plunge) + 0.38 * plunge, lerp(0.05, 0.0, raise) * (1 - plunge) + 0.72 * plunge);
      A.swordF.set(
        lerp(-0.1, 0.0, raise),
        lerp(0.8, 0.96, raise) * (1 - plunge) - 0.6 * plunge,
        lerp(-0.6, -0.3, raise) * (1 - plunge) + 0.8 * plunge
      );
      A.swordUp.set(0, 1, 0);
      A.poleR.set(-0.6, 0.3, -0.4);
      A.footL.lift = A.lift * 0.95 + 0.2 * A.air;
      A.footR.lift = A.lift * 0.95 + 0.28 * A.air;
      A.footL.pitch = 0.5 * A.air;
      A.footR.pitch = 0.6 * A.air;
      feet(A, [0.3, lerp(-0.16, 0.1, A.air), 0.5], [-0.3, lerp(0.14, -0.08, A.air), -0.3]);
      A.chestYaw = 0.2 * wind * (1 - plunge);
      break;
    }

    // ---------------------------------------------------------------------------------------------------------------
    case 'reap': {
      // coil behind the right shoulder -> wide horizontal reap -> backhand reap -> overhead coil -> diagonal finishing chop
      const coil0 = ease(seg(u, 0.1, 0.4)) * (1 - ease(seg(u, 0.45, 0.47)));
      const sw1 = ease(seg(u, 0.455, 0.545));
      const sw2 = ease(seg(u, 0.555, 0.625));
      const raise = ease(seg(u, 0.63, 0.7));
      const chop = ease(seg(u, 0.7, 0.755));
      const rec = ease(seg(u, 0.83, 1));
      const D = Math.PI / 180;
      // horizontal sweep angle (chest frame, + = toward the hero's left): -105 -> +85 -> -95
      let phi = lerp(-105 * D, 85 * D, sw1);
      phi = lerp(phi, -95 * D, sw2);
      phi = lerp(phi, 30 * D, raise);
      let theta = 0.1 + 0.1 * Math.sin(Math.PI * sw1);
      theta = lerp(theta, 1.05, raise);
      theta = lerp(theta, -0.95, chop);
      theta = lerp(theta, -0.1, rec);
      let phiF = lerp(phi, 15 * D, chop);
      phiF = lerp(phiF, 0, rec);
      const ct = Math.cos(theta);
      A.swordF.set(Math.sin(phiF) * ct, Math.sin(theta), Math.cos(phiF) * ct);
      // blade plate: lies flat in the sweep plane (up for the forehand, flipped for the backhand, sideways for the chop)
      const flipK = ease(seg(u, 0.535, 0.575)) * (1 - ease(seg(u, 0.625, 0.66)));
      const nY = lerp(1, -1, flipK);
      A.swordUp.set(lerp(nY === 0 ? 0 : 0, 1, chop) * 0.9, nY * (1 - chop * 0.9), 0).normalize();
      const hr = 0.5 * Math.min(1, ct + 0.35);
      A.handR.set(-0.2 + 0.26 * Math.sin(phi * 0.5), 0.38 + 0.2 * Math.max(0, Math.sin(theta)) * 1.2 + 0.1 * raise - 0.12 * chop, 0.18 + hr * 0.5 * Math.cos(phi * 0.5) + 0.12 * chop);
      A.twoHand = 1;
      A.poleR.set(-0.6, 0.1, -0.5);
      // body: twisted back while coiling, drives each sweep, drops into the chop and lands low
      const yawDrive = lerp(-0.62 * coil0, 0.36, sw1) - 0.0;
      A.chestYaw = lerp(yawDrive, -0.4, sw2) * (1 - raise) + 0.1 * raise;
      A.chestYaw = lerp(A.chestYaw, 0.45, chop) * (1 - rec);
      A.pelvisYaw = A.chestYaw * 0.55;
      A.headYaw = -A.chestYaw * 0.5;
      A.chestPitch = 0.12 * coil0 + 0.22 * Math.sin(Math.PI * sw1) + 0.2 * Math.sin(Math.PI * sw2) - 0.3 * raise * (1 - chop) + 0.55 * chop * (1 - rec);
      A.pelvisY = -0.18 * coil0 - 0.12 * Math.sin(Math.PI * sw1) - 0.34 * chop * (1 - rec) + 0.0;
      A.lift = 0.45 * Math.sin(Math.PI * seg(u, 0.63, 0.74));
      A.air = A.lift > 0.12 ? 0.8 : 0;
      A.chestRoll = 0.14 * Math.sin(Math.PI * sw1) - 0.14 * Math.sin(Math.PI * sw2);
      feet(A, [0.3, -0.24 - 0.2 * chop, 0.6], [-0.26, 0.24 + 0.34 * chop * (1 - rec), -0.15]);
      A.footL.lift += 0.3 * A.lift;
      A.footR.lift += 0.3 * A.lift;
      break;
    }

    // ---------------------------------------------------------------------------------------------------------------
    case 'whirl': {
      const sp = seg(u, 0.27, 0.62);
      const hop = Math.sin(Math.PI * sp);
      const lunge = ease(seg(u, 0.6, 0.67)) * (1 - ease(seg(u, 0.82, 0.96)));
      const flour = seg(u, 0.84, 0.95);
      A.spin = TAU * 5 * ease(sp);
      A.lift = 0.55 * hop;
      A.air = sp > 0.04 && sp < 0.97 ? 0.8 : 0;
      A.tilt = -0.18 * hop;
      A.pelvisY = -0.12 * (1 - hop) * ease(seg(u, 0.1, 0.27)) - 0.3 * lunge;
      if (sp > 0 && sp < 1) {
        A.handR.set(-0.56, 0.56, 0.1);
        A.swordF.set(-0.97, 0.02, 0.22);
        A.handL.set(0.52, 0.5, 0.05);
        A.twoHand = 0;
      } else {
        A.handR.set(lerp(-0.3, -0.3, lunge), lerp(0.45, 0.5, lunge), lerp(0.4, 0.82, lunge));
        A.swordF.set(-0.05, 0.05, 1);
        A.twoHand = lunge;
        // flourish: the polearm is twirled once beside the body
        const fa = TAU * ease(flour);
        A.swordF.set(0.9 * Math.sin(fa) * flour * (1 - flour) * 3, 0.05 + 0.9 * (1 - Math.cos(fa)) * 0.5 * (1 - lunge), 0.8 + 0.2 * Math.cos(fa) * (1 - lunge)).normalize();
      }
      A.swordUp.set(0, 1, 0);
      A.poleR.set(-0.5, -0.2, -0.5);
      A.chestPitch = 0.3 * lunge;
      A.chestYaw = 0.5 * lunge;
      feet(A, [0.2 + 0.08 * lunge, lerp(-0.06, -0.5, lunge), 0.5], [-0.2, lerp(0.08, 0.62, lunge), -0.1]);
      A.footL.lift += 0.2 * hop;
      A.footR.lift += 0.28 * hop;
      break;
    }

    // ---------------------------------------------------------------------------------------------------------------
    case 'boxer_roll': {
      // Low figure-eight with planted alternating steps, a sharp draw, aim and recoil.
      const rolling = ease(seg(u, .14, .19)) * (1 - ease(seg(u, .49, .55)));
      const phase = seg(u, .16, .50) * Math.PI * 8;
      const wave = Math.sin(phase);
      const dip = .5 + .5 * Math.cos(phase * 2);
      const draw = ease(seg(u, .51, .57));
      const aim = ease(seg(u, .56, .615));
      const recoil = kick(u, .63, .035);
      const settle = ease(seg(u, .68, .76));
      A.pelvisX = .18 * wave * rolling;
      A.pelvisY = -.12 - (.14 + .10 * dip) * rolling - .06 * recoil;
      A.pelvisYaw = -.08 + .30 * wave * rolling + .12 * aim - .12 * recoil;
      A.pelvisRoll = -.10 * wave * rolling;
      A.chestYaw = -.10 + .46 * wave * rolling + .14 * aim - .20 * recoil;
      A.chestRoll = -.34 * wave * rolling + .08 * recoil;
      A.chestPitch = .06 + (.22 + .14 * dip) * rolling - .28 * recoil;
      A.headYaw = -A.chestYaw * .6; A.headRoll = .23 * wave * rolling; A.headPitch = -.12 * rolling + .10 * recoil;
      A.handL.set(.25 + .06 * wave * rolling, .62 - .08 * dip * rolling, .38 + .05 * rolling);
      A.handR.set(-.24 - .16 * draw * (1 - aim), .60 - .38 * draw * (1 - aim) + .16 * recoil,
        .38 + .52 * aim - .22 * recoil - .08 * settle);
      A.poleL.set(.85, -.2, -.65); A.poleR.set(-.85, -.2, -.65);
      A.swordF.set(0, .1 + .3 * recoil, 1).normalize(); A.swordUp.set(0, 1, 0);
      const stepL = Math.max(0, wave) * rolling, stepR = Math.max(0, -wave) * rolling;
      feet(A, [.23 + .06 * rolling, .22 + .12 * stepL, .1 + .12 * wave * rolling],
        [-.24 - .06 * rolling, -.23 + .12 * stepR, -.3 + .12 * wave * rolling]);
      A.footL.lift = .10 * stepL; A.footR.lift = .10 * stepR;
      A.footL.pitch = -.14 * stepL; A.footR.pitch = -.14 * stepR;
      break;
    }

    case 'horizon': {
      // Wind up and release, empty-handed blink, catch, then five precise thrusts.
      const wind = ease(seg(u, .22, .31)) * (1 - ease(seg(u, .32, .37)));
      const release = ease(seg(u, .31, .36));
      let jab = 0;
      for (const hit of impacts) {
        if (u >= hit - .026 && u <= hit + .023)
          jab = Math.max(jab, Math.sin(Math.PI * seg(u, hit - .026, hit + .023)));
      }
      A.pelvisY = -.14 - .08 * jab; A.pelvisYaw = -.30;
      A.chestYaw = -.50 + .18 * wind + .06 * jab; A.headYaw = -A.chestYaw * .9;
      A.chestPitch = .05 + .15 * jab; A.headPitch = -.06;
      A.handR.set(-.31 + .12 * jab, .31 + .06 * wind, .16 - .28 * wind + .38 * jab + .12 * release * (1 - seg(u,.37,.56)));
      A.swordF.set(.48, .04 + .10 * wind, .88).normalize();
      A.swordUp.set(0, 1, 0); A.handL.copy(A.handR).addScaledVector(A.swordF, .40);
      A.twoHand = 1; A.shaft = 1; A.poleR.set(-.8, -.1, -.6); A.poleL.set(.7, -.5, -.3);
      feet(A, [.20, .30 + .17 * jab, .12], [-.25, -.30, -.65]);
      X.hideWeapon = u >= .34 && u < .57;
      X.snap = true;
      break;
    }

    case 'daggers': {
      // Crouched stalk -> vanish -> poised behind the target -> close twin stab.
      const ready = ease(seg(u, 0, .16));
      const draw = ease(seg(u, .66, .74));
      const thrust = ease(seg(u, .74, .78));
      const second = ease(seg(u, .80, .84));
      const settle = ease(seg(u, .88, 1));
      A.twoHand = 0; A.carry = 1; A.leftOnRope = 0;
      A.pelvisY = -.19 * ready - .08 * draw + .16 * settle;
      A.pelvisYaw = -.18 * ready + .22 * thrust - .28 * second;
      A.chestYaw = -.26 * ready + .30 * thrust - .45 * second;
      A.chestPitch = .13 * ready + .22 * thrust - .08 * settle;
      A.chestRoll = .06 * thrust - .09 * second;
      A.headYaw = -A.chestYaw * .5; A.headPitch = -.10;
      A.handR.set(-.38 + .14 * thrust, .35 + .17 * thrust, .03 - .22 * draw + .83 * thrust);
      A.handL.set(.38 - .12 * second, .34 + .17 * second, .05 - .20 * draw + .81 * second);
      A.poleR.set(-.85, -.2, -.65); A.poleL.set(.85, -.2, -.65);
      A.swordF.set(.12 - .12 * thrust, -.18 + .20 * thrust, 1).normalize();
      A.swordUp.set(0, 1, 0);
      feet(A, [.29, -.20, .14], [-.28, .23, -.18]);
      break;
    }

    // ---------------------------------------------------------------------------------------------------------------
    case 'flurry': {
      const start = 0.26;
      const span = 0.545;
      const n = 7;
      const f = (u - start) / span;
      const active = f > 0 && f < 1;
      const slot = Math.min(n - 1, Math.max(0, Math.floor(f * n)));
      const k = active ? f * n - slot : 0;
      const dirS = slot % 2 === 0 ? 1 : -1;
      const w = ease(seg(k, 0.0, 0.55));
      const ready = ease(seg(u, 0, 0.1));
      const cross = ease(seg(u, 0.8, 0.86)) * (1 - ease(seg(u, 0.92, 1)));
      A.pelvisY = -0.2 * ready * (1 - cross * 0.7) - 0.08 * (active ? Math.sin(Math.PI * k) : 0);
      if (active) {
        const v = slot % 4;
        // four cuts in rotation: horizontal, rising, diagonal, backhand
        const hx = v === 0 ? lerp(-0.5, 0.25, w) : v === 1 ? lerp(0.1, -0.36, w) : v === 2 ? lerp(-0.4, 0.2, w) : lerp(0.3, -0.5, w);
        const hy = v === 0 ? 0.46 : v === 1 ? lerp(0.14, 0.98, w) : v === 2 ? lerp(0.95, 0.22, w) : 0.5;
        A.handR.set(hx * dirS * (v === 1 ? 1 : 1), hy, lerp(0.1, 0.6, w));
        A.swordF.set(v === 1 ? lerp(0.3, -0.3, w) : lerp(-0.85, 0.85, w) * dirS, v === 1 ? lerp(-0.5, 0.9, w) : v === 2 ? lerp(0.8, -0.5, w) : 0.04, lerp(-0.2, 0.6, w));
        A.swordF.normalize();
        A.chestYaw = lerp(-0.8, 0.85, w) * dirS;
        A.chestPitch = 0.1 + 0.1 * Math.sin(Math.PI * k);
        A.pelvisYaw = A.chestYaw * 0.4;
        A.headYaw = -A.chestYaw * 0.4;
        A.twoHand = 0.2;
      } else if (cross > 0 || u > 0.78) {
        A.handR.set(-0.3, lerp(0.5, 0.82, cross), lerp(0.4, 0.55, cross));
        A.swordF.set(lerp(0.0, 0.5, cross), lerp(0.1, 0.1, cross), 0.85).normalize();
        A.handL.set(0.3, lerp(0.4, 0.8, cross), 0.5);
        A.chestPitch = 0.2 * cross;
        A.twoHand = 0.4 * cross;
      } else {
        A.handR.set(-0.34, 0.3, 0.25);
        A.swordF.set(-0.3, -0.3, 0.9).normalize();
        A.chestYaw = 0.3 * ready;
        A.chestPitch = 0.2 * ready;
      }
      A.swordUp.set(0, 1, 0);
      A.poleR.set(-0.6, 0.1, -0.5);
      feet(A, [0.26, -0.2, 0.7], [-0.2, 0.26, -0.1]);
      break;
    }

    // ---------------------------------------------------------------------------------------------------------------
    case 'judge': {
      const up = ease(seg(u, 0.27, 0.46)) * (1 - ease(seg(u, 0.5, 0.57)));
      const cleave = ease(seg(u, 0.5, 0.57));
      const hold = ease(seg(u, 0.57, 0.62)) * (1 - ease(seg(u, 0.68, 0.76)));
      const salute = ease(seg(u, 0.72, 0.92));
      const trem = Math.sin(t * 60) * 0.006 * up * seg(u, 0.4, 0.5);
      A.twoHand = 1;
      A.pelvisY = -0.06 * up - 0.28 * cleave * (1 - salute) - 0.04 * br;
      A.chestPitch = -0.28 * up + 0.52 * cleave * (1 - salute * 0.8);
      A.headPitch = -0.42 * up + 0.2 * cleave * (1 - salute);
      A.chestYaw = 0.12 * up;
      A.handR.set(lerp(-0.25, -0.2, up) + trem, lerp(0.36, 1.2, up) * (1 - cleave) + 0.45 * cleave * (1 - salute) + 0.78 * salute, lerp(0.5, 0.15, up) * (1 - cleave) + 0.7 * cleave * (1 - salute) + 0.3 * salute);
      A.swordF.set(0, lerp(-0.6, 1, up) * (1 - cleave) - 0.6 * cleave * (1 - salute) + 0.95 * salute, lerp(0.8, 0.05, up) * (1 - cleave) + 0.8 * cleave * (1 - salute) + 0.15 * salute);
      A.swordF.normalize();
      A.swordUp.set(0, 1, 0);
      A.poleR.set(-0.5, 0.2, -0.5);
      feet(A, [0.3 + 0.1 * up, -0.2 - 0.3 * cleave * (1 - salute), 0.5], [-0.28 - 0.06 * up, 0.18 + 0.4 * cleave * (1 - salute), -0.2]);
      void hold;
      break;
    }
  }
}
