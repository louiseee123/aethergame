// The scene at a lair gate: the hero holds up the key, it flies to the lock and turns, the seal bursts and leaves in the island's
// own way, and the monster behind it wakes and roars. Camera shots are written in the gate's own frame (x lateral, y up, local -z
// = the village side). Everything the gate does is a function of one clock (LairGate.setOpen).
import * as THREE from 'three';
import type { SoundManager } from '../core/SoundManager';
import { CineOverlay } from '../ui/CineOverlay';
import { LairGate } from '../world/islands/LairGate';
import type { PlayerController } from './PlayerController';
import type { EnemyAIController } from './EnemyAIController';
import type { CinePose, ThirdPersonCameraController } from './ThirdPersonCameraController';

type V3 = [number, number, number];
interface K {
  t: number;
  p: V3;
  l: V3;
  fov: number;
  roll?: number;
  sh?: number;
  cut?: boolean;
}

const smooth = (x: number): number => x * x * (3 - 2 * x);
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export interface UnsealHooks {
  ground: (x: number, z: number) => number;
  /** the camera and the hero go back to the world */
  done: () => void;
}

export class UnsealCinematic {
  public active = false;
  public static readonly TOTAL = 7.9;
  private static readonly T_KEY = 1.55; // the key touches the lock
  private gate!: LairGate;
  private hero!: PlayerController;
  private monster: EnemyAIController | null = null;
  private hooks!: UnsealHooks;
  private t = 0;
  private keys: K[] = [];
  private readonly mark = new THREE.Vector3();
  private readonly start = new THREE.Vector3();
  private markYaw = 0;
  private monsterYaw0 = 0;
  private cues = new Set<string>();
  private tmpA = new THREE.Vector3();
  private tmpB = new THREE.Vector3();

  constructor(
    private readonly cameraCtrl: ThirdPersonCameraController,
    private readonly sound: SoundManager
  ) {}

  public start0(gate: LairGate, hero: PlayerController, monster: EnemyAIController | null, hooks: UnsealHooks): void {
    this.gate = gate;
    this.hero = hero;
    this.monster = monster;
    this.hooks = hooks;
    this.t = 0;
    this.cues.clear();
    this.active = true;
    gate.opening = true;

    // the hero's mark: a little off the centre line (the skull pole must not stand between the monster and him)
    gate.frontWorld(5.3, 1.35, this.mark);
    this.mark.y = hooks.ground(this.mark.x, this.mark.z);
    this.start.copy(hero.position);
    const lock = gate.lockWorld(this.tmpA);
    this.markYaw = Math.atan2(lock.x - this.mark.x, lock.z - this.mark.z);
    this.monsterYaw0 = monster ? monster.facingYaw : 0;

    const H = monster ? Math.min(8, Math.max(3.5, monster.bodyHeight)) : 5;
    const R = monster ? monster.bodyRadius : 3;
    const mz = 10.2;
    this.keys = [
      { t: 0.0, p: [2.0, 2.25, -8.8], l: [0.5, 2.4, -2.8], fov: 50 },
      { t: 1.95, p: [1.3, 2.1, -7.5], l: [0.2, 2.9, -2.0], fov: 45 },
      { t: 1.95, p: [2.3, 3.7, -4.3], l: [0, 3.35, -1.1], fov: 36, cut: true },
      { t: 3.05, p: [1.2, 3.5, -3.2], l: [0, 3.35, -1.1], fov: 31, sh: 0.55 },
      { t: 3.05, p: [-7.8, 1.2, -10.0], l: [0, 3.0, -0.5], fov: 56, roll: 0.05, cut: true },
      { t: 5.0, p: [-5.5, 2.1, -8.4], l: [0, 3.2, 0.0], fov: 53, roll: 0 },
      { t: 5.0, p: [-2.6, 1.9, -7.8], l: [0, 0.6 * H, mz - 0.6], fov: 44, cut: true },
      { t: 6.45, p: [-1.6, 2.1, -6.6], l: [0, 0.62 * H, mz - 0.8], fov: 38 },
      { t: 6.45, p: [-2.8, 1.8, -2.0], l: [0, 0.78 * H, mz - R * 0.4], fov: 40, cut: true },
      { t: UnsealCinematic.TOTAL, p: [-2.0, 2.0, -1.0], l: [0, 0.8 * H, mz - R * 0.5], fov: 34, sh: 0.2 },
    ];

    CineOverlay.begin(gate.def.glow, 'Lair Seal', gate.def.seal, 'unseal');
    CineOverlay.flash(gate.def.glow, 420, 0.5);
    hero.setControlsEnabled(false);
    hero.rig.playActionAnimation('cast', 1.4);
    // the key leaves the raised hand
    gate.setKeyFrom(this.tmpB.set(this.mark.x, this.mark.y + 1.7, this.mark.z).addScaledVector(this.tmpA.set(Math.sin(this.markYaw), 0, Math.cos(this.markYaw)), 0.45));
    this.cameraCtrl.startCinematic((u, out) => this.evalCam(out), () => this.t / UnsealCinematic.TOTAL);
  }

  private evalCam(out: CinePose): void {
    const k = this.keys;
    const t = this.t;
    let i = 0;
    while (i + 1 < k.length && k[i + 1].t <= t) i++;
    const a = k[i];
    const b = k[i + 1];
    let pa: V3 = a.p;
    let la: V3 = a.l;
    let fov = a.fov;
    let roll = a.roll ?? 0;
    let sh = a.sh ?? 0;
    if (b && !b.cut) {
      const w = smooth(clamp01((t - a.t) / Math.max(1e-4, b.t - a.t)));
      pa = [a.p[0] + (b.p[0] - a.p[0]) * w, a.p[1] + (b.p[1] - a.p[1]) * w, a.p[2] + (b.p[2] - a.p[2]) * w];
      la = [a.l[0] + (b.l[0] - a.l[0]) * w, a.l[1] + (b.l[1] - a.l[1]) * w, a.l[2] + (b.l[2] - a.l[2]) * w];
      fov = a.fov + (b.fov - a.fov) * w;
      roll = (a.roll ?? 0) + ((b.roll ?? 0) - (a.roll ?? 0)) * w;
      sh = (a.sh ?? 0) + ((b.sh ?? 0) - (a.sh ?? 0)) * w;
    }
    this.gate.toWorld(pa[0], pa[1], pa[2], out.pos);
    this.gate.toWorld(la[0], la[1], la[2], out.look);
    const g = this.hooks.ground(out.pos.x, out.pos.z) + 1.0;
    if (out.pos.y < g) out.pos.y = g;
    out.fov = fov;
    out.roll = roll;
    out.shake = sh;
  }

  private cue(name: string, at: number, fn: () => void): void {
    if (this.t >= at && !this.cues.has(name)) {
      this.cues.add(name);
      fn();
    }
  }

  /** advances the scene; returns true when it is over */
  public update(dt: number, skip: boolean): boolean {
    if (!this.active) return true;
    const gate = this.gate;
    const hero = this.hero;
    this.t += dt;
    if (skip && this.t > 0.9 && this.t < UnsealCinematic.TOTAL - 0.4) this.t = UnsealCinematic.TOTAL - 0.4;

    // the hero glides to his mark and stands at it
    const glide = smooth(clamp01(this.t / 0.7));
    hero.position.lerpVectors(this.start, this.mark, glide);
    hero.rig.root.position.set(hero.position.x, hero.position.y + hero.mountSaddleOffset, hero.position.z);
    const yaw = this.t < 0.7 ? this.start.distanceTo(this.mark) > 0.2 ? Math.atan2(this.mark.x - this.start.x, this.mark.z - this.start.z) * (1 - glide) + this.markYaw * glide : this.markYaw : this.markYaw;
    hero.facingYaw = yaw;
    hero.rig.root.rotation.y = yaw;

    const tau = this.t - UnsealCinematic.T_KEY;
    gate.setOpen(tau, dt);

    this.cue('key', UnsealCinematic.T_KEY, () => {
      this.sound.playUi('select');
      this.sound.playUltTick(1.5);
    });
    this.cue('charge', UnsealCinematic.T_KEY + 0.15, () => this.sound.playCannonCharge());
    this.cue('burst', UnsealCinematic.T_KEY + LairGate.T_BURST, () => {
      CineOverlay.flash(gate.def.glow, 520, 0.95);
      this.sound.playGuardBreak();
      this.sound.playSlamBoom();
      this.cameraCtrl.triggerShake(0.5, 0.9);
    });
    this.cue('open', UnsealCinematic.T_KEY + LairGate.T_BURST + 0.5, () => {
      this.sound.playMountSummon();
      this.cameraCtrl.triggerShake(0.3, 0.8);
    });
    this.cue('free', UnsealCinematic.T_KEY + LairGate.T_END, () => gate.finish());

    // the monster behind the gate turns toward the hero and bellows
    const m = this.monster;
    if (m) {
      const face = wrap(Math.atan2(hero.position.x - m.position.x, hero.position.z - m.position.z) - this.monsterYaw0);
      const turn = smooth(clamp01((this.t - 4.3) / 1.3));
      m.facingYaw = this.monsterYaw0 + face * turn;
      m.rootObject.rotation.y = m.facingYaw;
      m.updatePose(dt, 0, false);
      this.cue('roar', 5.35, () => {
        m.monster?.playAction('roar', 1.7);
        m.onRoar?.(m.position, 1);
        this.cameraCtrl.triggerShake(0.35, 0.8);
      });
    }

    if (this.t >= UnsealCinematic.TOTAL) {
      this.finish();
      return true;
    }
    return false;
  }

  public finish(): void {
    if (!this.active) return;
    this.active = false;
    this.gate.setOpen(LairGate.T_END, 0);
    this.gate.finish();
    CineOverlay.end();
    this.cameraCtrl.endCinematic();
    this.hero.position.copy(this.mark);
    this.hero.rig.root.position.set(this.mark.x, this.mark.y + this.hero.mountSaddleOffset, this.mark.z);
    this.hero.setControlsEnabled(true);
    const m = this.monster;
    if (m) {
      m.dormant = false;
      m.state = 'suspicious';
      m.suspicionProgress = 0.9;
    }
    this.hooks.done();
  }
}
