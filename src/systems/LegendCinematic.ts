// The film that plays when a Legend is earned: the relic (an egg, a pearl, a lantern, a storm, a moon on the water) gathers light,
// shakes, bursts, and the beast tears out of it, climbs, roars, streaks round the hero in one great lap and settles at his side.
// Camera shots are written in the hero's frame (x = left, y = up, z = toward the spot where it happens). Skippable.
import * as THREE from 'three';
import type { SoundManager } from '../core/SoundManager';
import type { CompanionDefinition } from '../core/types';
import { CineOverlay } from '../ui/CineOverlay';
import { AnimalRig } from '../world/AnimalRig';
import type { CombatVFX } from '../world/CombatVFX';
import { UltimateFx } from '../world/UltimateFx';
import { glowTexture } from '../world/creature/Wisps';
import type { PlayerController } from './PlayerController';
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
type Relic = 'egg' | 'pearl' | 'lantern' | 'storm' | 'moon';

const TOTAL = 9.2;
const T_CRACK = 2.2;
const T_BURST = 3.1;
const T_LAP = 5.6;
const T_LAP_END = 7.8;
const TAU = Math.PI * 2;
const smooth = (x: number): number => x * x * (3 - 2 * x);
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const backOut = (x: number): number => {
  const c1 = 1.9;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

interface Style {
  relic: Relic;
  tag: string;
  line: string;
  roar: string | null;
}
const STYLE: Record<string, Style> = {
  dragon: { relic: 'egg', tag: 'Dragon Egg · Hatched', line: 'The last egg in the hoard was never cold.', roar: 'drake' },
  serpent: { relic: 'pearl', tag: 'Tide Pearl · Awakened', line: 'The pearl remembers the deep.', roar: 'kraken' },
  angler: { relic: 'lantern', tag: 'Lantern · Lit', line: 'A light in the dark, and it likes you.', roar: 'voidmaw' },
  manta: { relic: 'storm', tag: 'Storm · Answered', line: 'You outran the thunderheads.', roar: 'wyvern' },
  koi: { relic: 'moon', tag: 'Moon · Risen', line: 'It surfaced for someone who shared.', roar: null },
};

export interface LegendHooks {
  ground: (x: number, z: number) => number;
  /** the beast joins the party (the very rig that was on screen is handed over, with where it stands); the hero is his own again */
  done: (rig: AnimalRig | null, pos: THREE.Vector3, yaw: number) => void;
  /** how far from `from` toward `to` the way is clear of walls and rocks (Infinity when clear): the lens is pulled in front of whatever is in the way */
  free?: (from: THREE.Vector3, to: THREE.Vector3) => number;
  /** where it happens (the chest, the pond); default: a few paces ahead of the hero */
  spot?: THREE.Vector3;
}

export class LegendCinematic {
  public active = false;
  public static readonly TOTAL = TOTAL;
  public progress = 0;
  private t = 0;
  private def!: CompanionDefinition;
  private style!: Style;
  private hero!: PlayerController;
  private hooks!: LegendHooks;
  private fx: UltimateFx;
  private rig: AnimalRig | null = null;
  /** the body's centre is the pivot the beast pitches and banks about (the rig's own origin is on the ground) */
  private pivot: THREE.Group | null = null;
  private relic: THREE.Group | null = null;
  private relicMat: THREE.MeshStandardMaterial | null = null;
  private halo: THREE.Sprite | null = null;
  private ripple: THREE.Mesh[] = [];
  private keys: K[] = [];
  private cues = new Set<string>();
  private readonly H = new THREE.Vector3();
  private readonly S = new THREE.Vector3();
  /** the relic's heart (S, lifted): where the burst is centred */
  private readonly R = new THREE.Vector3();
  private readonly f = new THREE.Vector3();
  private readonly l = new THREE.Vector3();
  /** where the beast stands on the ground / where its body is */
  private readonly beast = new THREE.Vector3();
  private readonly body = new THREE.Vector3();
  private readonly prev = new THREE.Vector3();
  private readonly trail = new THREE.Vector3();
  private d = 6;
  private yaw = 0;
  private color = 0xffffff;
  private hv = 2;
  /** the relic's height over the ground at the spot (it rises out of a chest, hangs over the water) and the one the cameras look at */
  private lift = 1;
  private ry = 1.4;
  private relicScale = 1;
  private beastYaw = 0;
  private beastPitch = 0;
  private beastRoll = 0;
  private lastCrack = 0;
  private eggCracks: THREE.Mesh[] = [];
  private shell: { mesh: THREE.Mesh; velocity: THREE.Vector3; spin: THREE.Vector3 }[] = [];
  private readonly tA = new THREE.Vector3();
  private readonly tB = new THREE.Vector3();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly cameraCtrl: ThirdPersonCameraController,
    private readonly sound: SoundManager,
    private readonly vfx: CombatVFX
  ) {
    this.fx = new UltimateFx(vfx);
  }

  /** local (x left, y up, z toward the spot) -> world */
  private W(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.H.x + this.l.x * x + this.f.x * z, this.H.y + y, this.H.z + this.l.z * x + this.f.z * z);
  }

  public start(def: CompanionDefinition, hero: PlayerController, hooks: LegendHooks): void {
    this.def = def;
    this.style = STYLE[def.species] ?? STYLE.dragon;
    this.hero = hero;
    this.hooks = hooks;
    this.t = 0;
    this.progress = 0;
    this.cues.clear();
    this.lastCrack = 0;
    this.eggCracks = [];
    this.shell = [];
    this.active = true;
    this.color = def.visual.eyeOrGlowColor;
    this.H.copy(hero.position);
    if (hooks.spot) {
      this.f.set(hooks.spot.x - this.H.x, 0, hooks.spot.z - this.H.z);
      this.d = Math.min(9, Math.max(3.5, this.f.length()));
    } else {
      this.f.set(Math.sin(hero.facingYaw), 0, Math.cos(hero.facingYaw));
      this.d = 6.2;
    }
    if (this.f.lengthSq() < 1e-4) this.f.set(0, 0, 1);
    this.f.normalize();
    this.l.set(this.f.z, 0, -this.f.x);
    this.yaw = Math.atan2(this.f.x, this.f.z);
    this.S.copy(this.f).multiplyScalar(this.d).add(this.H);
    this.S.y = hooks.ground(this.S.x, this.S.z);
    const rel = this.style.relic;
    // out of a chest the relic must clear the lid; over the pond it hangs a little above the water; the storm answers at head height
    this.lift = hooks.spot ? (rel === 'moon' ? 1.0 : 1.9) : 1.1;
    this.relicScale = rel === 'egg' ? 1.55 : rel === 'pearl' ? 1.5 : rel === 'lantern' ? 1.35 : rel === 'moon' ? 1.3 : 1.4;
    this.ry = this.S.y - this.H.y + this.lift + 0.55;
    this.R.copy(this.S).setY(this.S.y + this.lift + 0.5);

    // the beast waits, hidden, until the burst
    const rig = new AnimalRig(def);
    const pivot = new THREE.Group();
    pivot.rotation.order = 'YXZ';
    pivot.visible = false;
    pivot.add(rig.root);
    this.scene.add(pivot);
    this.rig = rig;
    this.pivot = pivot;
    this.hv = rig.hoverHeight > 0.2 ? rig.hoverHeight : 1.2;
    rig.root.position.set(0, -this.hv, 0);
    this.beast.copy(this.S);
    this.body.copy(this.S).setY(this.S.y + this.hv);
    this.prev.copy(this.S);
    this.trail.copy(this.S);

    this.buildRelic();
    const d = this.d;
    const ry = this.ry;
    this.keys = [
      { t: 0, p: [-3.2, ry + 0.2, -1.8], l: [0, ry, d], fov: 52, roll: 0.03 },
      { t: T_CRACK, p: [-1.8, ry + 0.1, d - 5.4], l: [0, ry, d], fov: 40, roll: 0 },
      { t: T_CRACK, p: [2.0, ry + 0.15, d - 3.9], l: [0, ry, d], fov: 32, sh: 0.15, cut: true },
      { t: T_BURST, p: [1.2, ry + 0.05, d - 3.0], l: [0, ry, d], fov: 26, sh: 0.9 },
      { t: T_BURST, p: [-4.4, ry - 1.1, d - 3.8], l: [0, ry + 1.2, d], fov: 64, roll: -0.07, sh: 1.0, cut: true },
      { t: 4.4, p: [-4.2, ry - 0.9, d - 3.4], l: [0, ry + 2.6, d], fov: 58, roll: -0.04, sh: 0.5 },
      { t: 4.4, p: [-5.8, ry + 0.2, d - 6.6], l: [0, ry + 2.8, d], fov: 52, roll: 0.03, cut: true },
      { t: T_LAP, p: [-4.6, ry + 0.6, d - 5.2], l: [0, ry + 3.0, d - 0.5], fov: 46, roll: 0 },
      // (5.6 .. 7.8: the orbit, see evalCam)
      { t: T_LAP_END, p: [0, 0, 0], l: [0, 0, 0], fov: 50, cut: true },
      { t: T_LAP_END, p: [2.8, 1.5, -3.5], l: [-0.5, 1.5, 0.9], fov: 41, roll: 0.02, cut: true },
      { t: TOTAL, p: [2.1, 1.6, -2.6], l: [-0.8, 1.6, 0.6], fov: 33, roll: 0 },
    ];

    CineOverlay.begin(this.color, '', '', 'bond');
    CineOverlay.flash(this.color, 380, 0.45);
    hero.setControlsEnabled(false);
    this.faceHero(1);
    hero.rig.playActionAnimation('cast', 2.4);
    this.cameraCtrl.startCinematic((_u, out) => this.evalCam(out), () => this.t / TOTAL);
  }

  private faceHero(w: number): void {
    const h = this.hero;
    h.facingYaw = this.yaw * w + h.facingYaw * (1 - w);
    h.rig.root.rotation.y = h.facingYaw;
  }

  // ------------------------------------------------------------------------------------------------------------------
  private buildRelic(): void {
    const g = new THREE.Group();
    const col = new THREE.Color(this.color);
    const glow = (c: THREE.Color, s: number, o: number, additive = false): THREE.Sprite => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: c, transparent: true, depthWrite: false, toneMapped: false, opacity: o, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
      sp.scale.setScalar(s);
      sp.renderOrder = 6;
      return sp;
    };
    const sec = new THREE.Color(this.def.visual.secondaryColor);
    switch (this.style.relic) {
      case 'egg': {
        const m = new THREE.MeshStandardMaterial({ color: 0x241820, roughness: 0.42, metalness: 0.35, emissive: sec, emissiveIntensity: 0.6 });
        this.relicMat = m;
        const egg = new THREE.Mesh(new THREE.SphereGeometry(0.5, 28, 20), m);
        egg.scale.set(0.78, 1.08, 0.78);
        g.add(egg);
        // Jagged luminous seams appear in stages rather than encircling an intact egg.
        for (let i = 0; i < 8; i++) {
          const angle = i * TAU / 8;
          const points: THREE.Vector3[] = [];
          for (let j = 0; j < 7; j++) {
            const y = -0.32 + j * 0.105;
            const a = angle + (j % 2 ? 0.12 : -0.08);
            const radius = 0.39 * Math.sqrt(Math.max(0.05, 1 - (y / 0.55) ** 2)) + 0.009;
            points.push(new THREE.Vector3(Math.cos(a) * radius, y, Math.sin(a) * radius));
          }
          const seam = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 20, 0.009, 4, false),
            new THREE.MeshBasicMaterial({ color: sec, toneMapped: false }));
          seam.visible = false;
          this.eggCracks.push(seam); g.add(seam);
        }
        for (let i = 0; i < 6; i++) {
          const sp = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.28, 5), new THREE.MeshStandardMaterial({ color: 0x3a2630, roughness: 0.4, metalness: 0.4 }));
          const a = (i / 6) * TAU;
          sp.position.set(Math.cos(a) * 0.36, -0.46, Math.sin(a) * 0.36);
          sp.rotation.set(Math.sin(a) * 0.8, 0, -Math.cos(a) * 0.8);
          sp.rotation.x += Math.PI;
          g.add(sp);
        }
        this.halo = glow(sec, 2.2, 0.55);
        break;
      }
      case 'pearl': {
        const m = new THREE.MeshStandardMaterial({ color: 0xf5fbff, roughness: 0.12, metalness: 0.2, emissive: col, emissiveIntensity: 0.7 });
        this.relicMat = m;
        g.add(new THREE.Mesh(new THREE.SphereGeometry(0.34, 32, 24), m));
        const gold = new THREE.MeshStandardMaterial({ color: 0xd9a92e, roughness: 0.28, metalness: 0.85 });
        for (let i = 0; i < 3; i++) {
          const r = new THREE.Mesh(new THREE.TorusGeometry(0.5 + i * 0.1, 0.016, 8, 40), gold);
          r.rotation.set(i * 1.05, i * 0.7, 0);
          g.add(r);
        }
        this.halo = glow(col, 2.0, 0.5);
        break;
      }
      case 'lantern': {
        const m = new THREE.MeshStandardMaterial({ color: 0x120a22, roughness: 0.35, metalness: 0.7, emissive: col, emissiveIntensity: 0.9 });
        this.relicMat = m;
        const core = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.9, 1.8), toneMapped: false }));
        g.add(core);
        const iron = new THREE.MeshStandardMaterial({ color: 0x1a1030, roughness: 0.4, metalness: 0.8 });
        for (let i = 0; i < 6; i++) {
          const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.62, 5), iron);
          const a = (i / 6) * TAU;
          bar.position.set(Math.cos(a) * 0.26, 0, Math.sin(a) * 0.26);
          g.add(bar);
        }
        for (const y of [-0.32, 0.32]) {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.022, 8, 24), iron);
          ring.rotation.x = Math.PI / 2;
          ring.position.y = y;
          g.add(ring);
        }
        const hook = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.018, 6, 16, Math.PI), iron);
        hook.position.y = 0.4;
        g.add(hook);
        this.halo = glow(col, 2.4, 0.6);
        break;
      }
      case 'moon': {
        const m = new THREE.MeshStandardMaterial({ color: 0xf2fffb, roughness: 0.2, metalness: 0, emissive: col, emissiveIntensity: 0.9 });
        this.relicMat = m;
        g.add(new THREE.Mesh(new THREE.SphereGeometry(0.42, 28, 20), m));
        this.halo = glow(col, 3.0, 0.5);
        // ripples spread over the water
        for (let i = 0; i < 3; i++) {
          const r = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.0, 48), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
          r.rotation.x = -Math.PI / 2;
          r.position.copy(this.S).setY(this.S.y + 0.06);
          this.scene.add(r);
          this.ripple.push(r);
        }
        break;
      }
      case 'storm': {
        // no prop: the sky answers (bolts, see update); a small charged orb keeps the spot
        const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 2.0, 2.4), toneMapped: false });
        g.add(new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), m));
        this.relicMat = null;
        this.halo = glow(col, 2.6, 0.55);
        break;
      }
    }
    if (this.halo) g.add(this.halo);
    g.position.copy(this.S).setY(this.S.y + this.lift);
    g.scale.setScalar(0.01);
    this.scene.add(g);
    this.relic = g;
  }

  // ------------------------------------------------------------------------------------------------------------------
  private evalCam(out: CinePose): void {
    const t = this.t;
    const k = this.keys;
    // the lap: the lens circles the hero the other way round, looking at the beast
    if (t >= T_LAP && t < T_LAP_END) {
      const w = (t - T_LAP) / (T_LAP_END - T_LAP);
      const a = lerp(-2.45, -2.45 - 2.9, smooth(w)); // from behind-left, sweeping toward the front
      const R = lerp(8.6, 7.4, w);
      const x = Math.sin(a) * R;
      const z = Math.cos(a) * R;
      this.W(x, lerp(1.3, 2.4, w), z, out.pos);
      out.look.copy(this.body).lerp(this.hero.position, 0.18);
      out.look.y += 0.2;
      out.fov = lerp(54, 46, w);
      out.roll = 0.06 * Math.sin(w * Math.PI);
      out.shake = 0.12;
      this.groundClamp(out.pos);
      this.clearView(out);
      return;
    }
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
    // (rise / lap shots look where the beast actually is)
    this.W(pa[0], pa[1], pa[2], out.pos);
    if (t >= T_BURST && t < T_LAP) {
      this.W(la[0], la[1], la[2], out.look);
      out.look.lerp(this.body, t < 4.4 ? 0.35 : 0.7);
    } else if (t >= T_LAP_END) {
      out.look.copy(this.hero.position).addScaledVector(this.l, la[0]).addScaledVector(this.f, la[2]);
      out.look.y = this.hero.position.y + la[1];
      out.look.lerp(this.body, 0.4);
    } else this.W(la[0], la[1], la[2], out.look);
    out.fov = fov;
    out.roll = roll;
    out.shake = sh;
    this.groundClamp(out.pos);
    this.clearView(out);
  }

  /** the lens never sits inside a rock or behind a wall: it is pulled in along its own line of sight to the first thing in the way */
  private clearView(out: CinePose): void {
    const free = this.hooks.free;
    if (!free) return;
    const dist = out.pos.distanceTo(out.look);
    if (dist < 0.5) return;
    const d = free(out.look, out.pos);
    if (d < dist - 0.05) {
      const keep = Math.max(1.6, d - 0.7);
      out.pos.copy(out.look).addScaledVector(this.tA.subVectors(out.pos, out.look).normalize(), Math.min(dist, keep));
    }
  }

  private groundClamp(p: THREE.Vector3): void {
    const g = this.hooks.ground(p.x, p.z) + 0.55;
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
    if (skip && this.t > 1.2 && this.t < TOTAL - 0.7) {
      this.t = TOTAL - 0.7;
      // jump to the last act: only the burst (it reveals the beast) and the settle still fire
      for (const n of ['c0', 'c1', 'c2', 'c3', 'c4', 'b1', 'b2', 'b3', 'roar', 'say', 'lap', 'lap2']) this.cues.add(n);
      if (this.relic) this.relic.visible = false;
    }
    const t = this.t;
    this.progress = t / TOTAL;
    const hero = this.hero;
    const col = this.color;
    const relic = this.relic;

    // ---- the hero stands at his mark and watches ----
    hero.rig.root.position.set(hero.position.x, hero.position.y + hero.mountSaddleOffset, hero.position.z);
    this.faceHero(t < T_BURST ? 1 : t < T_LAP ? 0.9 : 0);
    if (t >= T_LAP_END - 0.15) {
      // he turns to the beast at his side
      const want = Math.atan2(this.beast.x - hero.position.x, this.beast.z - hero.position.z);
      hero.facingYaw += wrap(want - hero.facingYaw) * Math.min(1, dt * 5);
      hero.rig.root.rotation.y = hero.facingYaw;
    }

    // ---- the relic: gathers, floats, shakes ----
    if (relic) {
      if (t < T_BURST) {
        const w = clamp01(t / 1.4);
        relic.scale.setScalar(Math.max(0.01, backOut(w)) * this.relicScale);
        const rise = this.lift - 0.35 + 0.9 * smooth(clamp01(t / T_CRACK)) + 0.06 * Math.sin(t * 2.4);
        relic.position.set(this.S.x, this.S.y + rise, this.S.z);
        const shake = t > T_CRACK ? clamp01((t - T_CRACK) / (T_BURST - T_CRACK)) : 0;
        relic.position.x += Math.sin(t * 83) * 0.04 * shake;
        relic.position.z += Math.cos(t * 71) * 0.04 * shake;
        relic.rotation.y += dt * (1.2 + 9 * shake * shake);
        relic.rotation.z = Math.sin(t * 40) * 0.09 * shake;
        this.eggCracks.forEach((seam, i) => { seam.visible = t > 1.3 + i * 0.21; });
        if (this.relicMat) this.relicMat.emissiveIntensity = 0.8 + 3.0 * (t / T_BURST) * (t / T_BURST) + 0.5 * Math.sin(t * (7 + t * 5));
        if (this.halo) {
          const m = this.halo.material as THREE.SpriteMaterial;
          m.opacity = 0.28 + 0.3 * (t / T_BURST) + 0.08 * Math.sin(t * 9);
          this.halo.scale.setScalar(1.3 + 1.5 * (t / T_BURST) * (t / T_BURST));
        }
        if (this.style.relic === 'moon') {
          for (let i = 0; i < this.ripple.length; i++) {
            const ph = (t * 0.55 + i / 3) % 1;
            this.ripple[i].scale.setScalar(0.4 + ph * 4.2);
            (this.ripple[i].material as THREE.MeshBasicMaterial).opacity = (1 - ph) * 0.75 * clamp01(t / 0.8);
          }
        }
        // sparks of light fly into the relic, faster and faster
        this.cue('c0', 0.15, () => {
          this.sound.playBuff(true);
          this.fx.groundCrack(this.S, 2.8, col, 3.0);
          this.vfx.spawnAuraRing(this.S, col);
        });
        this.cue('c1', 0.9, () => this.fx.converge(relic, col, 1.3, 18, 1.8));
        this.cue('c2', 1.5, () => {
          this.fx.vortex(this.S, 1.7, 2.4, col, 1.8);
          this.sound.playUltTick(0.8);
        });
        this.cue('c3', 2.0, () => this.fx.converge(relic, col, 1.0, 22, 2.2));
        this.cue('c4', T_CRACK, () => {
          CineOverlay.flash(col, 220, 0.4);
          this.sound.playCannonCharge();
        });
        if (t > T_CRACK && t - this.lastCrack > 0.9 / (1 + 5 * clamp01((t - T_CRACK) / (T_BURST - T_CRACK)))) {
          this.lastCrack = t;
          this.fx.glint(relic.position, 0xffffff, 0.6 + 0.9 * (t - T_CRACK), 0.3);
          this.sound.playUltTick(0.6 + (t - T_CRACK));
          this.cameraCtrl.triggerShake(0.1 + 0.12 * (t - T_CRACK), 0.18);
          if (t > T_CRACK + 0.5) CineOverlay.flash(col, 100, 0.2);
        }
        // the storm answers: three bolts from a black sky, each closer to the mark
        if (this.style.relic === 'storm') {
          this.cue('b1', 0.9, () => this.bolt(0.45, 0.35));
          this.cue('b2', 1.7, () => this.bolt(0.25, 0.55));
          this.cue('b3', 2.5, () => this.bolt(0.0, 0.85));
        }
      } else {
        relic.visible = false;
      }
    }

    // ---- the burst ----
    this.cue('burst', T_BURST, () => this.burst());

    // Shell fragments keep moving after the egg splits, then fade before the bonding shot.
    for (const shard of this.shell) {
      shard.mesh.position.addScaledVector(shard.velocity, dt);
      shard.velocity.y -= 4 * dt;
      shard.mesh.rotation.x += shard.spin.x * dt;
      shard.mesh.rotation.y += shard.spin.y * dt;
      const mat = shard.mesh.material as THREE.MeshStandardMaterial;
      mat.opacity = 1 - clamp01((t - T_BURST - 1.2) / 1.0);
    }

    // ---- the beast ----
    const rig = this.rig;
    if (rig && t >= T_BURST) {
      this.driveBeast(t, dt, rig);
      rig.updateAnimation(dt, t < T_LAP ? 0.35 : 1, false);
    }

    // ---- the heart of the film: the roar, the lap, the bond ----
    this.cue('roar', T_BURST + 0.55, () => {
      this.rig?.playAction('roar', 1.7);
      if (this.style.roar) this.sound.playMonsterRoar(1, this.style.roar);
      else this.sound.playMountSummon();
      CineOverlay.showTitle(this.style.tag, this.def.name);
      this.cameraCtrl.triggerShake(0.5, 0.9);
      this.fx.vortex(this.S, 2.2, 5, col, 1.5);
    });
    this.cue('say', 4.5, () => CineOverlay.say(this.style.line, 3000));
    this.cue('lap', T_LAP, () => {
      this.rig?.playAction('dive', 0.9);
      this.sound.playDodgeWhoosh();
      CineOverlay.flash(col, 200, 0.3);
    });
    this.cue('lap2', T_LAP + 1.1, () => {
      this.rig?.playAction('slam', 1.0);
      this.sound.playUltTick(1.4);
    });
    this.cue('settle', T_LAP_END, () => {
      this.vfx.spawnAuraRing(hero.position, col);
      this.vfx.spawnLootFountain(hero.position, col);
      this.sound.playVictory();
      CineOverlay.flash(col, 300, 0.4);
      hero.rig.playActionAnimation('victory', 1.6);
      this.rig?.playAction('roar', 1.0);
      CineOverlay.showTitle(this.def.rarity, this.def.name);
    });

    if (this.t >= TOTAL) {
      this.finish();
      return true;
    }
    return false;
  }

  private bolt(lat: number, power: number): void {
    const top = this.tA.copy(this.S).add(this.tB.set(lat * 3, 38, lat * -2));
    this.fx.beam(top, this.R, 0.22 + 0.3 * power, 0xdff8ff, 0.5, 0.01);
    this.fx.pillar(this.S, 30, 0.5 + power, this.color, 0.9);
    this.vfx.spawnShockwave(this.S.clone(), this.color, 1 + power * 2);
    CineOverlay.flash(0xdff8ff, 150 + 200 * power, 0.5 + 0.4 * power);
    this.sound.playSlamBoom();
    this.cameraCtrl.triggerShake(0.25 + 0.3 * power, 0.35);
  }

  private burst(): void {
    const col = this.color;
    if (this.style.relic === 'egg' && this.relic) {
      for (let i = 0; i < 14; i++) {
        const a = i * TAU / 14;
        const material = new THREE.MeshStandardMaterial({ color: 0x3a2630, roughness: 0.5, metalness: 0.25, transparent: true, side: THREE.DoubleSide });
        const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2 + (i % 3) * 0.045, 0), material);
        mesh.scale.set(1.2, 0.6, 0.28);
        mesh.position.copy(this.relic.position).add(new THREE.Vector3(Math.cos(a) * 0.3, (i % 3 - 1) * 0.2, Math.sin(a) * 0.3));
        this.scene.add(mesh);
        this.shell.push({ mesh, velocity: new THREE.Vector3(Math.cos(a) * (1.5 + i % 3 * 0.4), 2 + i % 4 * 0.45, Math.sin(a) * (1.5 + i % 3 * 0.4)), spin: new THREE.Vector3(2 + i % 3, 3 + i % 4, 0) });
      }
    }
    CineOverlay.flash(0xffffff, 300, 0.8);
    this.sound.playGuardBreak();
    this.sound.playSlamBoom();
    this.cameraCtrl.triggerShake(0.9, 0.9);
    this.vfx.spawnShockwave(this.S.clone(), col, 3.4);
    this.vfx.spawnOverdriveBurst(this.R, col);
    this.vfx.spawnLootFountain(this.S, col);
    this.fx.pillar(this.S, 40, 0.6, col, 1.1);
    this.fx.burst(this.R, col, 1.6);
    this.fx.glint(this.R, 0xffffff, 2.6, 0.45);
    this.fx.groundCrack(this.S, 5.5, col, 2.4);
    this.fx.debris(this.S, 30, col, 1.4, 1.6);
    this.fx.vortex(this.S, 2.6, 3.4, col, 1.2);
    if (this.pivot && this.rig) {
      this.pivot.visible = true;
      this.rig.root.scale.setScalar(0.05);
    }
  }

  /** places the beast for film time t */
  private driveBeast(t: number, dt: number, rig: AnimalRig): void {
    const sc = this.def.visual.scale;
    const hv = this.hv;
    const p = this.beast;
    const g = this.hooks.ground;
    let yaw = this.beastYaw;
    let alt: number; // height of the body centre over the ground
    if (t < T_LAP) {
      const w = clamp01((t - T_BURST) / (T_LAP - T_BURST));
      const e = smooth(w);
      p.copy(this.S);
      // it climbs out of the shell, drifts toward the hero a little and rises
      p.addScaledVector(this.f, -1.6 * e);
      alt = lerp(this.lift + 0.55, 4.6, Math.pow(e, 0.8)) + 0.25 * Math.sin(t * 2.3);
      yaw = Math.atan2(this.H.x - p.x, this.H.z - p.z);
      const pop = clamp01((t - T_BURST) / 0.55);
      rig.root.scale.setScalar(sc * Math.max(0.05, backOut(pop)));
    } else if (t < T_LAP_END) {
      const w = clamp01((t - T_LAP) / (T_LAP_END - T_LAP));
      const e = smooth(w);
      const a = e * TAU; // one full lap, from the front, toward the hero's left
      const R = lerp(this.d - 1.6, 4.3, Math.sin(w * Math.PI * 0.5)) + 0.5 * Math.sin(w * Math.PI * 2);
      const x = Math.sin(a) * R;
      const z = Math.cos(a) * R;
      this.W(x, 0, z, p);
      alt = lerp(4.3, 2.3, e) + 0.8 * Math.sin(w * Math.PI * 2 + 0.6);
      // heading = the tangent of the circle
      const nx = Math.cos(a);
      const nz = -Math.sin(a);
      yaw = Math.atan2(this.l.x * nx + this.f.x * nz, this.l.z * nx + this.f.z * nz);
      rig.root.scale.setScalar(sc);
    } else {
      const w = smooth(clamp01((t - T_LAP_END) / 1.0));
      // settles at his side (where the follow point will be), a little behind
      const slot = this.W(-1.9, 0, -0.1, this.tA);
      const a0 = this.W(0, 0, 4.3, this.tB);
      p.lerpVectors(a0, slot, w);
      alt = lerp(2.3, hv, w) + 0.08 * Math.sin(t * 2);
      yaw = this.beastYaw + wrap(Math.atan2(this.f.x, this.f.z) - this.beastYaw) * Math.max(w, 0.15);
      rig.root.scale.setScalar(sc);
    }
    const gy = g(p.x, p.z);
    p.y = gy;
    this.body.set(p.x, gy + alt, p.z);
    // yaw follows its heading smoothly; it banks into the lap and pitches with its climb
    this.beastYaw += wrap(yaw - this.beastYaw) * Math.min(1, dt * (t < T_LAP ? 6 : 14));
    const roll = t >= T_LAP && t < T_LAP_END ? -0.55 * Math.sin(clamp01((t - T_LAP) / (T_LAP_END - T_LAP)) * Math.PI) : 0;
    this.beastRoll += (roll - this.beastRoll) * Math.min(1, dt * 6);
    const dy = this.body.y - this.prev.y;
    const hs = Math.hypot(this.body.x - this.prev.x, this.body.z - this.prev.z);
    const speed = dt > 0 ? Math.hypot(hs, dy) / dt : 0;
    const want = THREE.MathUtils.clamp(Math.atan2(-dy, Math.max(0.05, hs)), -0.7, 0.7) * clamp01(speed / 4);
    this.beastPitch += (want - this.beastPitch) * Math.min(1, dt * 6);
    if (this.pivot) {
      this.pivot.position.copy(this.body);
      this.pivot.rotation.set(this.beastPitch, this.beastYaw, this.beastRoll);
    }
    // a comet tail of its own colour behind it in the lap
    if (t >= T_LAP - 0.2 && t < T_LAP_END + 0.5 && this.trail.distanceToSquared(this.body) > 0.25) {
      // (smear() lifts its quad by half its height from the points it is given: aim it at the body's centre)
      this.fx.smear(this.tA.copy(this.trail).setY(this.trail.y - 0.65), this.tB.copy(this.body).setY(this.body.y - 0.65), this.color, 1.3, 0.8);
      this.trail.copy(this.body);
    } else if (t < T_LAP - 0.2) this.trail.copy(this.body);
    this.prev.copy(this.body);
  }

  public finish(): void {
    if (!this.active) return;
    this.active = false;
    CineOverlay.end();
    this.cameraCtrl.endCinematic();
    if (this.relic) {
      this.scene.remove(this.relic);
      this.relic.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | undefined;
        mat?.dispose?.();
      });
      this.relic = null;
    }
    for (const shard of this.shell) {
      this.scene.remove(shard.mesh);
      shard.mesh.geometry.dispose();
      (shard.mesh.material as THREE.Material).dispose();
    }
    this.shell = [];
    this.eggCracks = [];
    for (const r of this.ripple) {
      this.scene.remove(r);
      r.geometry.dispose();
      (r.material as THREE.Material).dispose();
    }
    this.ripple = [];
    // the beast steps out of the film as it is: the same rig goes on to follow the hero
    const rig = this.rig;
    const pos = this.beast.clone();
    const yaw = this.beastYaw;
    this.rig = null;
    if (this.pivot) {
      if (rig) {
        this.pivot.remove(rig.root);
        rig.root.position.copy(pos);
        rig.root.rotation.set(0, yaw, 0);
        rig.root.scale.setScalar(this.def.visual.scale);
      }
      this.scene.remove(this.pivot);
      this.pivot = null;
    }
    this.hero.setControlsEnabled(true);
    this.hooks.done(rig, pos, yaw);
  }
}
