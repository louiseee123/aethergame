// The film that plays when a beast evolves: its own light gathers, it rises off the ground, the shell of the old form bursts
// away and the new one tears out of it, roars, and settles at the hero's side. Camera shots are written in the beast's frame
// (x = left, y = up, z = away from the hero, so the hero is in the background of the close shots). Skippable.
import * as THREE from 'three';
import type { SoundManager } from '../core/SoundManager';
import type { CompanionDefinition } from '../core/types';
import { EVOLUTION_STAGE_NAMES } from '../data/companionEvolutions';
import { CineOverlay } from '../ui/CineOverlay';
import { AnimalRig } from '../world/AnimalRig';
import type { CombatVFX } from '../world/CombatVFX';
import { UltimateFx } from '../world/UltimateFx';
import type { PlayerController } from './PlayerController';
import type { CinePose, ThirdPersonCameraController } from './ThirdPersonCameraController';

type V3 = [number, number, number];
interface K {
  t: number;
  p: V3;
  /** look target, relative to the beast's body centre */
  l: V3;
  fov: number;
  roll?: number;
  sh?: number;
  cut?: boolean;
}

const TOTAL = 8.8;
/** index of the first key of the closing two-shot */
const TWO_SHOT = 6;
const T_RISE = 1.5;
const T_SWAP = 3.7;
const T_ROAR = 4.35;
const T_TWO = 6.4;
const smooth = (x: number): number => x * x * (3 - 2 * x);
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const backOut = (x: number): number => {
  const c1 = 1.9;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** the roar a Legend makes in its evolved form (the others call out with the summon horn) */
const ROAR: Record<string, string> = { dragon: 'drake', serpent: 'kraken', angler: 'voidmaw', manta: 'wyvern' };

export interface EvolutionHooks {
  ground: (x: number, z: number) => number;
  /** the evolved beast steps out of the film as the active companion (the very rig that was on screen is handed over) */
  done: (rig: AnimalRig, pos: THREE.Vector3, yaw: number) => void;
  /** the film is over: the world it pushed out of the picture comes back */
  leave?: () => void;
}

export interface EvolutionStart {
  from: CompanionDefinition;
  to: CompanionDefinition;
  /** 1 = first evolution, 2 = final form */
  stage: number;
  /** the beast as it is now (it is re-parented into the film's pivot and replaced at the burst) */
  rig: AnimalRig;
  pos: THREE.Vector3;
  yaw: number;
  hero: PlayerController;
  hooks: EvolutionHooks;
}

export class EvolutionCinematic {
  public active = false;
  public static readonly TOTAL = TOTAL;
  public progress = 0;
  /** seconds into the film (public: the QA harness jumps between beats with it) */
  public t = 0;
  private hero!: PlayerController;
  private hooks!: EvolutionHooks;
  private fx: UltimateFx;
  private rig: AnimalRig | null = null;
  private pivot: THREE.Group | null = null;
  private to!: CompanionDefinition;
  private stage = 1;
  private keys: K[] = [];
  private cues = new Set<string>();
  private swapped = false;
  private readonly H = new THREE.Vector3();
  private readonly B = new THREE.Vector3();
  private readonly f = new THREE.Vector3();
  private readonly l = new THREE.Vector3();
  private readonly body = new THREE.Vector3();
  private readonly col = new THREE.Color();
  private color = 0xffffff;
  private sc = 1;
  private hv = 0;
  private beastYaw = 0;
  private alt = 0;
  private lastCrack = 0;
  /** the film's own floor: a pool of light in the dark that the world steps out of for the length of the film */
  private stageGroup: THREE.Group | null = null;
  private stageFloor: THREE.Mesh | null = null;
  private stageRing: THREE.Mesh | null = null;
  private stageTex: THREE.CanvasTexture | null = null;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly cameraCtrl: ThirdPersonCameraController,
    private readonly sound: SoundManager,
    private readonly vfx: CombatVFX
  ) {
    this.fx = new UltimateFx(vfx);
  }

  /** local (x left, y up, z away from the hero) -> world */
  private W(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.B.x + this.l.x * x + this.f.x * z, this.B.y + y, this.B.z + this.l.z * x + this.f.z * z);
  }

  public start(o: EvolutionStart): void {
    this.hero = o.hero;
    this.hooks = o.hooks;
    this.to = o.to;
    this.stage = o.stage;
    this.t = 0;
    this.progress = 0;
    this.cues.clear();
    this.swapped = false;
    this.lastCrack = 0;
    this.active = true;
    this.color = o.to.visual.eyeOrGlowColor;
    this.col.set(this.color).lerp(new THREE.Color(0xffffff), 0.3);
    this.H.copy(o.hero.position);
    this.B.copy(o.pos);
    this.B.y = o.hooks.ground(this.B.x, this.B.z);
    this.f.set(this.B.x - this.H.x, 0, this.B.z - this.H.z);
    if (this.f.lengthSq() < 0.04) this.f.set(Math.sin(o.hero.facingYaw), 0, Math.cos(o.hero.facingYaw));
    this.f.normalize();
    this.l.set(this.f.z, 0, -this.f.x);
    this.beastYaw = o.yaw;
    this.sc = o.to.visual.scale;
    this.hv = o.rig.hoverHeight > 0.2 ? o.rig.hoverHeight : 0;
    this.alt = 0;

    // the beast as it is now, re-parented so the film owns its transform
    const pivot = new THREE.Group();
    pivot.rotation.order = 'YXZ';
    pivot.position.copy(this.B);
    pivot.rotation.y = this.beastYaw;
    pivot.add(o.rig.root);
    o.rig.root.position.set(0, 0, 0);
    o.rig.root.rotation.set(0, 0, 0);
    o.rig.root.scale.setScalar(o.from.visual.scale);
    this.scene.add(pivot);
    this.pivot = pivot;
    this.rig = o.rig;
    this.body.set(this.B.x, this.B.y + this.hv + 0.7 * this.sc, this.B.z);

    // the beast turns to face the hero as the film opens
    const want = Math.atan2(this.H.x - this.B.x, this.H.z - this.B.z);

    this.keys = [
      { t: 0, p: [2.7, 1.0, 3.5], l: [0, 0, 0], fov: 44, roll: 0.02 },
      { t: T_RISE, p: [1.9, 0.8, 3.0], l: [0, 0.15, 0], fov: 37, roll: 0 },
      { t: T_RISE, p: [-3.2, 0.6, 0.9], l: [0, 0.2, 0], fov: 33, roll: -0.03, sh: 0.1, cut: true },
      { t: T_SWAP, p: [-2.7, 0.75, 0.5], l: [0, 0.5, 0], fov: 27, sh: 0.9 },
      { t: T_SWAP, p: [2.0, 1.1, 3.2], l: [0, 0, 0], fov: 46, roll: -0.05, sh: 1.0, cut: true },
      { t: T_TWO, p: [1.7, 1.3, 3.3], l: [0, 0, 0], fov: 40, roll: 0 },
      { t: T_TWO, p: [-5.0, 1.35, -0.85], l: [0, 0.1, -0.85], fov: 44, cut: true },
      { t: TOTAL, p: [-4.3, 1.3, -0.85], l: [0, 0.1, -0.85], fov: 40 },
    ];
    this.buildStage();

    CineOverlay.begin(this.color, '', '', 'bond');
    // the world goes out in a flash of the beast's own light ...
    CineOverlay.flash(0xffffff, 460, 0.92);
    o.hero.setControlsEnabled(false);
    this.turnHero(want, 1);
    this.cameraCtrl.startCinematic((_u, out) => this.evalCam(out), () => this.t / TOTAL);
  }

  private turnHero(yaw: number, k: number): void {
    const h = this.hero;
    h.facingYaw += wrap(yaw - h.facingYaw) * k;
    h.rig.root.rotation.y = h.facingYaw;
  }

  // ------------------------------------------------------------------------------------------------------------------
  private evalCam(out: CinePose): void {
    const t = this.t;
    const k = this.keys;
    let i = 0;
    while (i + 1 < k.length && k[i + 1].t <= t) i++;
    const a = k[i];
    const b = k[i + 1];
    let pa = a.p;
    let la = a.l;
    let fov = a.fov;
    let roll = a.roll ?? 0;
    let sh = a.sh ?? 0;
    if (b && !b.cut) {
      const w = smooth(clamp01((t - a.t) / Math.max(1e-4, b.t - a.t)));
      pa = [lerp(a.p[0], b.p[0], w), lerp(a.p[1], b.p[1], w), lerp(a.p[2], b.p[2], w)];
      la = [lerp(a.l[0], b.l[0], w), lerp(a.l[1], b.l[1], w), lerp(a.l[2], b.l[2], w)];
      fov = lerp(a.fov, b.fov, w);
      roll = lerp(a.roll ?? 0, b.roll ?? 0, w);
      sh = lerp(a.sh ?? 0, b.sh ?? 0, w);
    }
    this.W(pa[0], pa[1], pa[2], out.pos);
    // the look target rides on the beast's body (which rises with it)
    out.look.set(
      this.body.x + this.l.x * la[0] + this.f.x * la[2],
      this.body.y + la[1],
      this.body.z + this.l.z * la[0] + this.f.z * la[2]
    );
    out.fov = fov;
    out.roll = roll;
    out.shake = sh;
    this.groundClamp(out.pos);
  }

  private groundClamp(p: THREE.Vector3): void {
    const g = this.hooks.ground(p.x, p.z) + 0.5;
    if (p.y < g) p.y = g;
  }

  private cue(name: string, at: number, fn: () => void): void {
    if (this.t >= at && !this.cues.has(name)) {
      this.cues.add(name);
      fn();
    }
  }

  // ------------------------------------------------------------------------------------------------------------------
  /** advances the scene; returns true when it is over */
  public update(dt: number, skip: boolean): boolean {
    if (!this.active) return true;
    dt = Math.min(dt, 0.1);
    this.t += dt;
    if (skip && this.t > 1.0 && this.t < TOTAL - 0.9) {
      this.t = TOTAL - 0.9;
      for (const n of ['c0', 'c1', 'c2', 'c3', 'roar', 'say', 'two']) this.cues.add(n);
    }
    const t = this.t;
    this.progress = t / TOTAL;
    const hero = this.hero;
    const B = this.B;

    // ---- the hero stands at his mark and watches ----
    hero.rig.root.position.set(hero.position.x, this.B.y + hero.mountSaddleOffset, hero.position.z);
    this.turnHero(Math.atan2(B.x - hero.position.x, B.z - hero.position.z), Math.min(1, dt * 6));

    // ---- the light gathers ----
    this.cue('c0', 0.1, () => {
      this.sound.playBuff(true);
      this.fx.groundCrack(B, 2.6, this.color, 3.0);
      this.vfx.spawnAuraRing(B, this.color);
    });
    this.cue('c1', 0.8, () => this.pivot && this.fx.converge(this.pivot, this.color, 1.3, 18, 1.8));
    this.cue('c2', T_RISE, () => {
      this.fx.vortex(B, 1.8, 2.6, this.color, 2.1, undefined, 0.5);
      this.sound.playCannonCharge();
      this.rig?.playAction('taunt', 1.6);
      CineOverlay.flash(this.color, 220, 0.35);
    });
    this.cue('c3', 2.5, () => this.pivot && this.fx.converge(this.pivot, 0xffffff, 1.0, 22, 2.2));
    if (t > T_RISE + 0.5 && t < T_SWAP && t - this.lastCrack > 0.75 / (1 + 5 * clamp01((t - T_RISE) / (T_SWAP - T_RISE)))) {
      this.lastCrack = t;
      this.fx.glint(this.body, 0xffffff, 0.7 + 1.1 * (t - T_RISE), 0.3);
      this.sound.playUltTick(0.6 + (t - T_RISE));
      this.cameraCtrl.triggerShake(0.08 + 0.1 * (t - T_RISE), 0.18);
      if (t > T_RISE + 1.1) CineOverlay.flash(this.color, 100, 0.2);
    }

    // ---- the burst: the old form is gone, the new one is here ----
    this.cue('swap', T_SWAP, () => this.swap());

    // ---- the beast ----
    const rig = this.rig;
    if (rig) {
      // rises while it charges, hangs in the light, then comes back down
      if (t < T_SWAP) {
        this.alt = 0.85 * smooth(clamp01((t - T_RISE) / (T_SWAP - T_RISE))) + 0.05 * Math.sin(t * 5) * clamp01((t - T_RISE) * 2);
      } else {
        this.alt = lerp(0.85, 0, smooth(clamp01((t - T_SWAP - 0.9) / (T_TWO - T_SWAP - 0.9)))) + 0.06 * Math.sin(t * 2.4);
        rig.root.scale.setScalar(this.sc * Math.max(0.05, backOut(clamp01((t - T_SWAP) / 0.6))));
      }
      const charge = t < T_SWAP ? clamp01((t - T_RISE * 0.6) / (T_SWAP - T_RISE * 0.6)) : Math.max(0, 1 - (t - T_SWAP) / 0.9);
      rig.setGlow(charge * (0.75 + 0.25 * Math.sin(t * 22)), this.col.getHex());
      // it faces the hero through the film
      const wantYaw = Math.atan2(this.H.x - B.x, this.H.z - B.z);
      this.beastYaw += wrap(wantYaw - this.beastYaw) * Math.min(1, dt * 3.5);
      if (this.pivot) {
        this.pivot.position.set(B.x, B.y + this.alt, B.z);
        this.pivot.rotation.y = this.beastYaw;
      }
      this.body.set(B.x, B.y + this.hv + 0.7 * this.sc + this.alt, B.z);
      rig.updateAnimation(dt, 0, false);
    }

    // ---- the mark on the floor grows with the beast's light ----
    if (this.stageRing) {
      const r = 1.3 + 1.9 * smooth(clamp01(t / T_SWAP)) + 0.5 * smooth(clamp01((t - T_SWAP) / 1.2));
      this.stageRing.scale.setScalar(r);
      (this.stageRing.material as THREE.MeshBasicMaterial).opacity = 0.16 + 0.34 * clamp01(t / 1.2);
    }

    // ---- the heart of the film: the roar, the name, the two of them ----
    this.cue('roar', T_ROAR, () => {
      this.rig?.playAction('roar', 1.8);
      const id = ROAR[this.to.species];
      if (id) this.sound.playMonsterRoar(0.9, id);
      else this.sound.playMountSummon();
      CineOverlay.showTitle(`Evolution · ${EVOLUTION_STAGE_NAMES[this.stage] ?? 'Ascended'}`, this.to.name);
      this.cameraCtrl.triggerShake(0.45, 0.9);
      this.fx.vortex(B, 1.55, 2.6, this.color, 1.0, undefined, 0.5);
    });
    this.cue('say', T_ROAR + 0.9, () => CineOverlay.say(this.to.lore, 3200));
    this.cue('two', T_TWO, () => {
      this.vfx.spawnAuraRing(hero.position, this.color);
      this.vfx.spawnShockwave(B.clone(), this.color, 2.4);
      this.fx.glint(this.body, this.color, 1.4, 0.5);
      this.sound.playVictory();
      CineOverlay.flash(this.color, 300, 0.35);
      hero.rig.playActionAnimation('victory', 1.6);
      this.rig?.playAction('taunt', 1.2);
    });

    if (this.t >= TOTAL) {
      this.finish();
      return true;
    }
    return false;
  }

  /** the old rig is freed and the evolved one appears in its place */
  private swap(): void {
    if (this.swapped || !this.pivot) return;
    this.swapped = true;
    const col = this.color;
    const B = this.B;
    CineOverlay.flash(0xffffff, 320, 0.85);
    this.sound.playGuardBreak();
    this.sound.playSlamBoom();
    this.cameraCtrl.triggerShake(0.8, 0.9);
    this.vfx.spawnShockwave(B.clone(), col, 3.2);
    this.vfx.spawnOverdriveBurst(this.body, col);
    this.vfx.spawnLootFountain(B, col);
    this.fx.pillar(B, 38, 0.6, col, 0.62);
    this.fx.burst(this.body, col, 1.5);
    this.fx.glint(this.body, 0xffffff, 2.5, 0.45);
    this.fx.groundCrack(B, 5.0, col, 2.2);
    this.fx.debris(B, 12, col, 0.8, 0.6);
    this.fx.vortex(B, 2.4, 3.2, col, 1.2, undefined, 0.5);

    const old = this.rig;
    if (old) {
      this.pivot.remove(old.root);
      old.dispose();
    }
    const rig = new AnimalRig(this.to);
    rig.root.scale.setScalar(0.05);
    this.pivot.add(rig.root);
    this.rig = rig;
  }

  /** the floor of the film: a dark disc that holds the beast's and the hero's shadows and melts into the dark around them */
  private buildStage(): void {
    this.clearStage();
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(256, 256, 0, 256, 256, 256);
    grad.addColorStop(0, 'rgba(118, 128, 176, 1)');
    grad.addColorStop(0.22, 'rgba(74, 84, 128, 1)');
    grad.addColorStop(0.5, 'rgba(34, 40, 70, 0.96)');
    grad.addColorStop(0.78, 'rgba(14, 18, 34, 0.62)');
    grad.addColorStop(1, 'rgba(7, 10, 20, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 512);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.stageTex = tex;
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(13, 72),
      new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.9, metalness: 0.05, depthWrite: false })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(this.B.x, this.B.y + 0.01, this.B.z);
    floor.receiveShadow = true;
    floor.renderOrder = -1;
    // the beast's mark: a thin ring of its own colour that swells as the film goes on
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.985, 1, 96),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(this.color).lerp(new THREE.Color(0xffffff), 0.25), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(this.B.x, this.B.y + 0.03, this.B.z);
    ring.renderOrder = 4;
    const grp = new THREE.Group();
    grp.add(floor, ring);
    this.scene.add(grp);
    this.stageGroup = grp;
    this.stageFloor = floor;
    this.stageRing = ring;
  }

  private clearStage(): void {
    if (this.stageGroup) this.scene.remove(this.stageGroup);
    this.stageFloor?.geometry.dispose();
    (this.stageFloor?.material as THREE.Material | undefined)?.dispose();
    this.stageRing?.geometry.dispose();
    (this.stageRing?.material as THREE.Material | undefined)?.dispose();
    this.stageTex?.dispose();
    this.stageGroup = null;
    this.stageFloor = null;
    this.stageRing = null;
    this.stageTex = null;
  }

  public finish(): void {
    if (!this.active) return;
    this.active = false;
    if (!this.swapped) this.swap();
    // ... and comes back the same way
    CineOverlay.flash(0xffffff, 460, 0.9);
    CineOverlay.end();
    this.cameraCtrl.endCinematic();
    this.clearStage();
    this.hooks.leave?.();
    const rig = this.rig;
    const pos = this.B.clone();
    const yaw = this.beastYaw;
    if (rig) {
      rig.setGlow(0);
      rig.root.position.copy(pos);
      rig.root.rotation.set(0, yaw, 0);
      rig.root.scale.setScalar(this.sc);
    }
    if (this.pivot) {
      if (rig) this.pivot.remove(rig.root);
      this.scene.remove(this.pivot);
      this.pivot = null;
    }
    this.rig = null;
    this.hero.setControlsEnabled(true);
    if (rig) this.hooks.done(rig, pos, yaw);
  }
}
