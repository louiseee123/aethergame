// The first meeting with a monster or a Sovereign. Instead of the 1.65 s "!" it plays a short scripted reveal that shows how big and
// how dangerous the thing is next to the 1.85 m hero:
//   A  low angle just behind the hero's shoulder, the beast looming ahead
//   B  crane up its body, from the feet to the head
//   C  roar close-up with a shake, a flash and the name card
//   D  wide side-on shot with both of them in frame (the scale comparison), then the quote
// The camera is a pure function of the cinematic's progress (see ThirdPersonCameraController.startCinematic). Every shot is
// laid out once when the show starts: for each one the two sides and a few distances are tried and the first one whose
// line of sight is clear of rocks and bone gates wins, so the lens never ends up inside the scenery.
import * as THREE from 'three';
import { CineOverlay } from '../ui/CineOverlay';
import type { EnemyAIController } from './EnemyAIController';
import type { CinePose as CamPose, ThirdPersonCameraController } from './ThirdPersonCameraController';

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const clamp01 = (x: number): number => clamp(x, 0, 1);
const smooth = (x: number): number => x * x * (3 - 2 * x);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const seg = (t: number, a: number, b: number): number => clamp01((t - a) / Math.max(1e-4, b - a));
const bell = (t: number, c: number, w: number): number => Math.exp(-(((t - c) / w) ** 2));

export interface MenaceHooks {
  ground: (x: number, z: number) => number;
  /** distance from -> to before something solid is in the way (Infinity: clear) */
  blocked: (from: THREE.Vector3, to: THREE.Vector3) => number;
  /** the foe's challenge quote, as a one-line subtitle */
  quote: () => string;
}

type ShotId = 'A' | 'B' | 'C' | 'D';
interface Pick {
  /** side of the fight the lens is on (+1 / -1), a distance factor and a lift (fraction of the foe's height) */
  s: number;
  k: number;
  l: number;
  /** swing of the wide shot's lens round the fight, from side-on (0) towards behind the hero (+) or in front of the beast (-) */
  a: number;
  /** sideways reach of the lens: metres beside the hero for the opening shot, a factor of the usual lateral distance for the others */
  o: number;
}

export class MenaceCinematic {
  private running = false;
  /** seconds into the show (public: the QA harness reads it) */
  public t = 0;
  private dur = 0;
  private foe: EnemyAIController | null = null;
  private hooks!: MenaceHooks;
  private full = true;
  private done = { roar: false, title: false, flash: false, quote: false };
  // timeline (seconds): start of B, C, D; the cues
  private T = { b0: 0, c0: 0, d0: 0, roar: 0, title: 0, flash: 0, quote: 0 };
  // frozen geometry of the meeting
  private readonly P = new THREE.Vector3();
  private readonly M = new THREE.Vector3();
  private readonly f = new THREE.Vector3();
  private readonly r = new THREE.Vector3();
  private gP = 0;
  private gM = 0;
  private H = 3;
  private R = 1;
  private D = 6;
  /** the head, smoothed (monster heads bob and swing) */
  private readonly head = new THREE.Vector3();
  private readonly headRaw = new THREE.Vector3();
  private headInit = false;
  private readonly look = new THREE.Vector3();
  private readonly tp = new THREE.Vector3();
  private readonly tq = new THREE.Vector3();
  private tag = '';
  /** how long laying out the shots took (QA) */
  public chooseMs = 0;
  private name = '';
  /** per shot: side (+1 / -1) and a distance factor that were found clear */
  private pick: Record<ShotId, Pick> = { A: { s: 1, k: 1, l: 0, a: 0, o: 1 }, B: { s: 1, k: 1, l: 0, a: 0, o: 1 }, C: { s: 1, k: 1, l: 0, a: 0, o: 1 }, D: { s: 1, k: 1, l: 0, a: 0, o: 1 } };

  constructor(private readonly cam: ThirdPersonCameraController) {}

  public get active(): boolean {
    return this.running;
  }

  public start(foe: EnemyAIController, hero: THREE.Vector3, full: boolean, hooks: MenaceHooks, color: number, tag: string, name: string): void {
    this.foe = foe;
    this.hooks = hooks;
    this.full = full;
    this.t = 0;
    this.done = { roar: false, title: false, flash: false, quote: false };
    this.P.copy(hero);
    this.M.copy(foe.position);
    this.f.subVectors(this.M, this.P).setY(0);
    this.D = Math.max(3, this.f.length());
    this.f.normalize();
    this.r.set(-this.f.z, 0, this.f.x);
    this.gP = hooks.ground(this.P.x, this.P.z);
    this.gM = hooks.ground(this.M.x, this.M.z);
    this.H = Math.max(2.2, foe.cineHeight);
    this.R = Math.max(0.6, foe.bodyRadius);
    this.tag = tag;
    this.name = name;
    this.headInit = false;
    this.trackHead(1);
    if (full) {
      this.T = { b0: 1.6, c0: 3.4, d0: 5.0, roar: 3.45, title: 3.95, flash: 4.35, quote: 5.7 };
      this.dur = 7.6;
    } else {
      this.T = { b0: 0, c0: 0, d0: 1.5, roar: 0.05, title: 0.3, flash: 0.95, quote: 1.8 };
      this.dur = 3.1;
    }
    const t0 = performance.now();
    this.choose();
    this.chooseMs = performance.now() - t0;
    this.running = true;
    CineOverlay.begin(color, '', '', 'menace');
    this.cam.startCinematic(
      (u, out) => this.shot(u * this.dur, out),
      () => this.t / this.dur
    );
  }

  /** advances the show; true once it has finished (the caller then starts the duel) */
  public update(dt: number, skip: boolean): boolean {
    if (!this.running || !this.foe) return true;
    this.t += dt;
    this.trackHead(dt);
    if (skip && this.t > 0.7) this.t = this.dur;
    const T = this.T;
    if (!this.done.roar && this.t >= T.roar) {
      this.done.roar = true;
      this.foe.roarNow(1.5);
    }
    if (!this.done.title && this.t >= T.title) {
      this.done.title = true;
      CineOverlay.showTitle(this.tag, this.name);
    }
    if (!this.done.flash && this.t >= T.flash) {
      this.done.flash = true;
      CineOverlay.flash(0xffffff, 380, 0.45);
      this.cam.triggerShake(0.28, 0.7);
    }
    if (!this.done.quote && this.t >= T.quote) {
      this.done.quote = true;
      const q = this.hooks.quote();
      if (q) CineOverlay.say(q, 2200);
    }
    if (this.t >= this.dur) {
      this.finish();
      return true;
    }
    return false;
  }

  public finish(): void {
    if (!this.running) return;
    this.running = false;
    this.cam.endCinematic();
    CineOverlay.end();
  }

  // -------------------------------------------------------------------------------------------------------------------------
  private trackHead(dt: number): void {
    this.foe!.headWorld(this.headRaw);
    // a rig that has not posed its head yet reports the origin: fall back to a sensible spot
    if (this.headRaw.y < this.gM + 0.4) this.headRaw.set(this.M.x, this.gM + this.H * 0.85, this.M.z);
    if (!this.headInit) {
      this.head.copy(this.headRaw);
      this.headInit = true;
    } else this.head.lerp(this.headRaw, 1 - Math.exp(-dt * 7));
  }

  private shot(t: number, out: CamPose): void {
    const T = this.T;
    if (this.full && t < T.b0) this.shotA(seg(t, 0, T.b0), out, this.pick.A);
    else if (this.full && t < T.c0) this.shotB(seg(t, T.b0, T.c0), out, this.pick.B);
    else if (t < T.d0) this.shotC(seg(t, T.c0, T.d0), t, out, this.pick.C);
    else this.shotD(seg(t, T.d0, this.dur), out, this.pick.D);
  }

  /** the lens placements to try for a shot, the nicest first: every lift x swing x sideways offset x distance x side */
  private candidates(id: ShotId): Pick[] {
    const ks: Record<ShotId, number[]> = { A: [1, 0.8, 0.62], B: [1, 0.82, 0.66], C: [1, 0.85, 0.7], D: [1, 0.88, 0.76, 0.64] };
    const ls: Record<ShotId, number[]> = { A: [0, 0.12], B: [0, 0.25], C: [0, 0.25], D: [0, 0.25, 0.5, 0.9, 1.5] };
    const as: Record<ShotId, number[]> = { A: [0], B: [0], C: [0], D: [0, 0.35, 0.7] };
    const os: Record<ShotId, number[]> = { A: [1, 2.2, 3.4], B: [1, 1.7, 0.4], C: [1, 2.4, 3.6], D: [1] };
    const out: Pick[] = [];
    for (const l of ls[id]) for (const a of as[id]) for (const o of os[id]) for (const k of ks[id]) for (const s of [1, -1]) out.push({ s, k, l, a, o });
    return out;
  }

  /** for each shot: the first placement whose lens has a clear view of everything it films (else the best one found) */
  private choose(): void {
    const tmp = new TmpPose();
    const M = this.M;
    const hero = (y: number): THREE.Vector3 => new THREE.Vector3(this.P.x, this.gP + y, this.P.z);
    const foe = (fr: number): THREE.Vector3 => new THREE.Vector3(M.x, this.gM + fr * this.H, M.z);
    // both of them, and the space between them (a pillar standing there would cut the picture in two)
    const mid = (t: number, y: number): THREE.Vector3 => new THREE.Vector3(lerp(this.P.x, M.x, t), lerp(this.gP, this.gM, t) + y, lerp(this.P.z, M.z, t));
    const targets: Record<ShotId, THREE.Vector3[]> = {
      A: [foe(0.4), foe(0.7), hero(1.2)],
      B: [foe(0.2), foe(0.55), this.head.clone()],
      // (the head rears up and lunges when it roars: the view must hold for that pose too)
      C: [this.head.clone(), foe(0.6), this.head.clone().add(new THREE.Vector3(0, 0.22 * this.H, 0)), this.head.clone().addScaledVector(this.f, -0.2 * this.H)],
      D: [hero(1.0), hero(1.7), foe(0.3), foe(0.65), this.head.clone(), mid(0.3, 1.4), mid(0.5, 1.4), mid(0.7, 1.4)],
    };
    for (const id of ['A', 'B', 'C', 'D'] as ShotId[]) {
      let best: Pick = { s: 1, k: 0.62, l: 0, a: 0, o: 1 };
      let bestScore = -1;
      for (const c of this.candidates(id)) {
        this.layout(id, 0.5, tmp, c);
        // the lens must see everything it films: the worst clearance of the lines to the subjects
        let score = 1;
        for (const target of targets[id]) score = Math.min(score, this.clearance(tmp.pos, target));
        // the wide shot must keep its distance from the beast, or it only films a leg
        if (id === 'D' && Math.hypot(tmp.pos.x - M.x, tmp.pos.z - M.z) < Math.max(8, 1.3 * this.H)) score *= 0.5;
        // ... and nothing big may loom a few metres in front of the lens
        if (score > 0.97) score = Math.min(score, 0.4 + 0.6 * Math.min(1, this.openAir(tmp.pos, tmp.look) / 0.7));
        if (score > 0.97) {
          best = c;
          break;
        }
        // (nothing clear: keep the best of what was found)
        if (score > bestScore + 0.02) {
          bestScore = score;
          best = c;
        }
      }
      this.pick[id] = best;
    }
  }

  private layout(id: ShotId, u: number, out: CamPose, p: Pick): void {
    if (id === 'A') this.shotA(u, out, p);
    else if (id === 'B') this.shotB(u, out, p);
    else if (id === 'C') this.shotC(u, this.T.c0, out, p);
    else this.shotD(u, out, p);
  }

  /** 0..1: how much open air there is round the lens (rocks / tusks a few metres in front of it ruin a shot) */
  private openAir(pos: THREE.Vector3, target: THREE.Vector3): number {
    const aim = Math.atan2(target.x - pos.x, target.z - pos.z);
    let worst = 1;
    // a fan across the whole picture: the middle may look further, the edges must not have a wall right beside the lens
    for (const [da, reach] of [[-0.7, 3], [-0.4, 4], [0, 5], [0.4, 4], [0.7, 3]] as [number, number][]) {
      const a = aim + da;
      this.tq.set(pos.x + Math.sin(a) * reach, pos.y, pos.z + Math.cos(a) * reach);
      const d = this.hooks.blocked(pos, this.tq);
      worst = Math.min(worst, Math.min(1, d / reach));
    }
    return worst;
  }

  /** fraction of the way from the lens to its target that is free of solid scenery */
  private clearance(pos: THREE.Vector3, target: THREE.Vector3): number {
    const L = pos.distanceTo(target);
    if (L < 1e-3) return 1;
    const d = this.hooks.blocked(pos, target);
    return Math.min(1, d / L);
  }

  /** a lens that had to come closer sees wider, so the framing holds */
  private wide(fov: number, k: number): number {
    return Math.min(78, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov) / 2) / Math.max(0.5, k))));
  }

  /** keeps the lens above the ground and aims it */
  private place(out: CamPose, pos: THREE.Vector3, look: THREE.Vector3, fov: number): void {
    const gy = this.hooks.ground(pos.x, pos.z) + 0.5;
    if (pos.y < gy) pos.y = gy;
    out.pos.copy(pos);
    out.look.copy(look);
    out.fov = fov;
  }

  /** A: low, just behind the hero's shoulder; the hero is small in the corner, the beast fills the frame */
  private shotA(u: number, out: CamPose, p: Pick): void {
    const e = smooth(u);
    const pos = this.tp.copy(this.P).addScaledVector(this.f, -(3.5 - 0.9 * e) * p.k).addScaledVector(this.r, p.s * p.o);
    pos.y = this.gP + 0.8 + 0.3 * e;
    this.look.copy(this.M);
    this.look.y = this.gM + lerp(0.36, 0.56, e) * this.H;
    pos.y += p.l * this.H;
    this.place(out, pos, this.look, lerp(52, 44, e));
    out.shake = 0.006;
  }

  /** B: crane up the beast from its feet to its head */
  private shotB(u: number, out: CamPose, p: Pick): void {
    const e = smooth(u);
    const h = this.head;
    const d0 = Math.max(5.6, this.R + 3.6) * p.k;
    const pos = this.tp.copy(this.M).addScaledVector(this.f, -lerp(d0, d0 * 1.25, e)).addScaledVector(this.r, p.s * p.o * lerp(d0 * 0.62, d0 * 0.4, e));
    pos.y = this.gM + lerp(0.45, 0.5 * this.H, e);
    this.look.copy(this.M);
    this.look.y = lerp(this.gM + 0.12 * this.H, h.y, smooth(e));
    pos.y += p.l * this.H;
    this.place(out, pos, this.look, this.wide(lerp(62, 50, e), p.k));
    out.roll = p.s * lerp(0.07, 0, e);
    out.shake = 0.01;
  }

  /** C: the roar, close on the head, slightly from below */
  private shotC(u: number, t: number, out: CamPose, p: Pick): void {
    const e = smooth(u);
    const h = this.head;
    const dC = clamp(0.6 * this.H + 2.1, 3.4, 9.5) * lerp(1, 0.86, e) * p.k;
    const pos = this.tp.copy(h).addScaledVector(this.f, -dC).addScaledVector(this.r, p.s * p.o * dC * 0.3);
    pos.y = h.y - dC * 0.16;
    this.look.copy(h);
    this.look.y += 0.07 * this.H;
    pos.y += p.l * this.H * 0.8;
    this.place(out, pos, this.look, this.wide(lerp(42, 36, e), p.k));
    out.shake = 0.02 + 0.13 * bell(t, this.T.flash, 0.45);
    out.roll = p.s * 0.045 * bell(t, this.T.flash, 0.6) * (this.full ? 1 : 0.5);
  }

  /** D: wide, side-on; both of them in frame: how small the hero is */
  private shotD(u: number, out: CamPose, p: Pick): void {
    const e = smooth(u);
    const fov0 = lerp(44, 41, e);
    const halfV = Math.tan(THREE.MathUtils.degToRad(fov0) / 2);
    const halfH = halfV * Math.max(1, this.cam.camera.aspect);
    const dist = Math.max(11, (this.D * 0.5 + this.R * 0.9 + 2.2) / halfH, (this.H * 0.55 + 1.2) / halfV) * (1 + 0.06 * e) * p.k;
    const mid = this.tq.copy(this.P).lerp(this.M, 0.5);
    const gy = this.hooks.ground(mid.x, mid.z);
    const pos = this.tp.copy(mid);
    pos.addScaledVector(this.r, p.s * Math.cos(p.a) * (dist + 1.2 * e));
    pos.addScaledVector(this.f, -Math.sin(p.a) * (dist + 1.2 * e));
    pos.y = gy + (0.3 + p.l) * this.H + 0.8;
    this.look.copy(mid);
    this.look.y = gy + 0.4 * this.H;
    this.place(out, pos, this.look, this.wide(fov0, p.k));
    out.shake = 0.004;
  }
}

/** scratch pose used while the shots are being laid out */
class TmpPose implements CamPose {
  pos = new THREE.Vector3();
  look = new THREE.Vector3();
  fov = 50;
  roll = 0;
  shake = 0;
}
