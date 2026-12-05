// Directs an Overdrive ultimate: the hero's pose block (RoninAnimator 'ult_*'), a scripted camera, screen furniture
// (letterbox, scope), sound + VFX cues, the foe's reactions and the damage contacts. Everything is a function of the
// hero's action progress, so hit-stop / slow-motion stretch the whole show consistently.
import * as THREE from 'three';
import type { WeaponDefinition } from '../core/types';
import type { SoundManager } from '../core/SoundManager';
import { TimeScale } from '../core/TimeScale';
import type { CombatVFX } from '../world/CombatVFX';
import { UltimateFx } from '../world/UltimateFx';
import { BoxerRingStage } from '../world/BoxerRingStage';
import { ImpactFx } from '../world/ImpactFrames';
import { CineGrade } from '../world/CineGrade';
import { CineOverlay } from '../ui/CineOverlay';
import { ULT, ultFor } from '../world/ronin/ultBeats';
import type { Combatant } from './CombatChoreography';
import type { CinePose, ThirdPersonCameraController } from './ThirdPersonCameraController';
import type { ComboSpec, Ease, Key, ReactKind, UltCtx, UltScript } from './ultTypes';
import { SCRIPTS } from './ultScripts';
import type { AnimalRig } from '../world/AnimalRig';

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (x: number): number => x * x * (3 - 2 * x);
const EASE: Record<Ease, (t: number) => number> = {
  lin: (t) => t,
  in: (t) => t * t,
  out: (t) => 1 - (1 - t) * (1 - t),
  io: smooth,
};

// pooled temporaries: closures hand out points that are consumed within the same frame
const POOL = Array.from({ length: 96 }, () => new THREE.Vector3());
let poolI = 0;
const tmp = (): THREE.Vector3 => POOL[poolI++ % POOL.length];
const _q = new THREE.Quaternion();
const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _ctr = new THREE.Vector3();

export interface UltPlayOpts {
  player: Combatant;
  enemy: Combatant;
  weapon: WeaponDefinition;
  color: number;
  /** the final blow kills the target (it is left where it falls) */
  lethal: boolean;
  /** damage contact i of n has landed (apply that share of the damage) */
  onHit: (i: number, n: number) => void;
  /** combos: the companion that takes part, and how its legs are driven (null = idle) */
  beast?: AnimalRig | null;
  gait?: (v: number | null) => void;
}

export class UltimateDirector {
  private readonly fx: UltimateFx;
  private running = false;
  private collide: ((pos: THREE.Vector3, radius: number) => void) | null = null;

  public setCollisionResolver(fn: (pos: THREE.Vector3, radius: number) => void): void {
    this.collide = fn;
  }

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly cameraCtrl: ThirdPersonCameraController,
    private readonly vfx: CombatVFX,
    private readonly sound: SoundManager
  ) {
    this.fx = new UltimateFx(vfx);
  }

  public get active(): boolean {
    return this.running;
  }

  /** 0..1 of the film now playing (debug / QA) */
  public progress = 0;

  /** which ultimate this weapon performs (UI / log) */
  public static nameFor(w: WeaponDefinition, heroClass?: string): { name: string; tag: string } {
    const d = ULT[ultFor(w.subType, w.category, heroClass)];
    return { name: d.name, tag: d.tag };
  }

  public play(o: UltPlayOpts, combo?: ComboSpec): Promise<void> {
    const hero = o.player.human;
    if (!hero) return Promise.resolve();
    const id = ultFor(o.weapon.subType, o.weapon.category, hero.heroClass);
    const def = combo ? combo.def : ULT[id];
    const script: UltScript = combo ? combo.script : SCRIPTS[id];
    if (combo && hero.heroClass === 'boxer') {
      this.sound.voices?.stop();
      this.sound.voices?.prepareBoxerCombo();
    }
    if (!combo && id === 'boxer_roll') {
      this.sound.voices?.stop();
      this.sound.voices?.prepareBoxerUltimate();
    }
    if (!combo && id === 'horizon') {
      this.sound.voices?.stop();
      this.sound.voices?.prepareCavalier();
    }
    if (!combo && id === 'daggers') {
      this.sound.voices?.stop();
      this.sound.voices?.prepareAssassin();
    }
    if (!combo && id === 'radiance') {
      this.sound.voices?.stop();
      this.sound.voices?.prepareJustice();
    }
    const beast = combo ? o.beast ?? null : null;
    this.running = true;

    const cam = this.camera;
    const H = o.player.home.clone();
    const E = o.enemy.home.clone();
    const f = new THREE.Vector3().subVectors(E, H).setY(0);
    const dist = Math.max(1.5, f.length());
    f.normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const l = new THREE.Vector3(f.z, 0, -f.x); // the hero's left (facing +z -> +x)
    const yaw = Math.atan2(f.x, f.z);
    hero.root.rotation.y = yaw;
    o.enemy.root.rotation.y = yaw + Math.PI;

    // body dimensions of the target (humanoid, beast or monster), measured at its feet. Only what is drawn counts: the
    // sight cone, alert marks and the like hang on the foe's root too and must not inflate its size.
    bodyBox(o.enemy.root, _box);
    _box.getSize(_size);
    _box.getCenter(_ctr);
    const foeTop = THREE.MathUtils.clamp(_box.max.y - E.y, 1.0, 14);
    const foeMid = THREE.MathUtils.clamp(_ctr.y - E.y, 0.5, foeTop);
    const k = THREE.MathUtils.clamp(foeTop / 1.85, 1, 6);
    let foeR = THREE.MathUtils.clamp(Math.max(_size.x, _size.z) * 0.5, 0.4, 9);
    // a duelist's reach (a sword held out to the side) is not its body: keep the dash stops close to the torso
    if (o.enemy.human) foeR = Math.min(foeR, 0.5 * Math.max(1, k));

    const B = beast ? beast.root.position.clone() : H.clone();
    const beastYaw0 = beast ? beast.root.rotation.y : 0;
    const startPos = cam.position.clone();
    const startLook = new THREE.Vector3(0, 0, -5).applyQuaternion(cam.quaternion).add(startPos);

    // static props (lamp posts, crates, walls ...) around the arena: shots must not be hidden behind them
    // (a combo's lens sits farther out round a big foe)
    const props = this.cameraCtrl.collectProps(new THREE.Vector3().addVectors(H, E).multiplyScalar(0.5), dist * 0.5 + 16 + (combo ? 7 * k : 0));
    // the lateral shots sit on the hero's right; when a prop blocks that flank the whole shot list mirrors to the other one
    const mid = new THREE.Vector3().addVectors(H, E).multiplyScalar(0.5).setY(H.y + 1.1);
    const reach = dist * 1.2 + 1.2 + (combo ? 3 * k : 0);
    const rightFree = this.cameraCtrl.freeDistance(mid, mid.clone().addScaledVector(l, -reach), props);
    const leftFree = this.cameraCtrl.freeDistance(mid, mid.clone().addScaledVector(l, reach), props);
    const sg = rightFree >= reach || rightFree >= leftFree ? 1 : -1;
    const lc = sg === 1 ? l : l.clone().negate(); // 'left' as the camera helpers see it

    // ---- foe displacement state (knock-back, launch, tremble) ----
    const fs = { kb: 0, lift: 0, vy: 0, jit: 0, spin: 0 };
    const deathSlide = 0.9 * Math.min(2, k);

    const c: UltCtx = {
      def,
      weapon: o.weapon,
      hero,
      heroC: o.player,
      foe: o.enemy,
      cam,
      fx: this.fx,
      vfx: this.vfx,
      sound: this.sound,
      H,
      E,
      f,
      l,
      sg,
      up,
      dist,
      k,
      foeMid,
      foeTop,
      foeR,
      color: o.color,
      start: { pos: startPos, look: startLook, fov: cam.fov },
      hp: H.clone(),
      fp: E.clone(),
      eye: new THREE.Vector3(),
      eyeDir: new THREE.Vector3(0, 0, 1),
      mouth: new THREE.Vector3(),
      axis: new THREE.Vector3(0, 0, -1),
      muzzle: new THREE.Vector3(),
      chest: new THREE.Vector3(),
      foeNow: E.clone().setY(E.y + foeMid),
      es: hero.eyeScale,
      u: 0,
      lethal: o.lethal,
      gun: o.weapon.category === 'firearm',
      beast,
      B,
      bp: B.clone(),
      st: {},
      H_: (r, y, fw) => tmp().copy(c.hp).addScaledVector(lc, r).addScaledVector(f, fw).setY(c.hp.y + y),
      E_: (r, y, fw) => tmp().copy(c.fp).addScaledVector(lc, r * k).addScaledVector(f, fw * k).setY(E.y + y * k),
      F_: (r, y, fw) => tmp().copy(c.foeNow).addScaledVector(lc, r).addScaledVector(f, fw).setY(c.foeNow.y + y),
      M_: (r, y, fw) =>
        tmp()
          .addVectors(c.hp, c.fp)
          .multiplyScalar(0.5)
          .addScaledVector(lc, r)
          .addScaledVector(f, fw)
          .setY(H.y + y),
      EYE_: (d, side, upv) => tmp().copy(c.eye).addScaledVector(c.eyeDir, d * c.es).addScaledVector(lc, side * c.es).addScaledVector(up, upv * c.es),
      MOUTH_: (r, y, fw) => tmp().copy(c.mouth).addScaledVector(lc, r).addScaledVector(f, fw).addScaledVector(up, y),
      MUZ_: (r, y, fw) => tmp().copy(c.muzzle).addScaledVector(lc, r).addScaledVector(f, fw).addScaledVector(up, y),
      CHEST_: (r, y, fw) => tmp().copy(c.chest).addScaledVector(lc, r).addScaledVector(f, fw).addScaledVector(up, y),
      orbit: (centre, radius, angle, height, out) =>
        out
          .copy(centre)
          .addScaledVector(f, Math.cos(angle) * radius)
          .addScaledVector(lc, Math.sin(angle) * radius)
          .setY(centre.y + height),
      screenDir: (angle) => {
        const r = tmp().set(1, 0, 0).applyQuaternion(cam.quaternion);
        const u2 = tmp().set(0, 1, 0).applyQuaternion(cam.quaternion);
        return r.multiplyScalar(Math.cos(angle)).addScaledVector(u2, Math.sin(angle)).normalize().clone();
      },
      line: (at, angle, length, thickness = 0.3, life = 0.5) => {
        this.fx.slashLine(at, c.screenDir(angle), length * (k > 1 ? Math.min(k, 2.5) : 1), c.color, cam.position, thickness * (k > 1 ? Math.min(k, 2) : 1), life);
      },
      react: (kind: ReactKind, strength = 1) => {
        const h = o.enemy.human;
        const b = o.enemy.beast;
        switch (kind) {
          case 'flinch':
            fs.kb += 0.16 * strength;
            fs.jit = Math.max(fs.jit, 0.05 * strength);
            if (h) h.playActionAnimation('hit', 0.42);
            else b?.playAction('hurt', 0.5);
            break;
          case 'stagger':
            fs.kb += 0.55 * strength;
            fs.jit = Math.max(fs.jit, 0.09 * strength);
            if (h) h.playActionAnimation('stagger', 1.0);
            else b?.playAction('hurt', 0.9);
            break;
          case 'blown':
            fs.kb += 1.5 * strength * Math.min(2, k);
            if (h) h.playActionAnimation('stagger', 1.3);
            else b?.playAction('hurt', 1.1);
            break;
          case 'launch':
            if (k > 2.4) {
              // too big to fly: it reels back and the ground shakes
              fs.kb += 1.1 * strength;
              fs.jit = Math.max(fs.jit, 0.1 * strength);
              b?.playAction('hurt', 1.3);
              this.cameraCtrl.triggerShake(0.5, 0.6);
              break;
            }
            fs.vy = 9.5 * strength;
            fs.kb += 0.8 * strength;
            if (h) h.playActionAnimation('stagger', 1.5);
            else b?.playAction('hurt', 1.3);
            break;
          case 'shake':
            fs.jit = Math.max(fs.jit, 0.07 * strength);
            break;
          case 'freeze':
            break;
        }
      },
      shake: (i, d) => this.cameraCtrl.triggerShake(i, d),
      stop: (ms) => TimeScale.hitStop(ms),
      slow: (s, ms) => TimeScale.slowMo(s, ms),
      flash: (col = 0xffffff, ms = 260, st = 1) => CineOverlay.flash(col, ms, st),
      frame: (power, kind, angle, cross = null) =>
        ImpactFx.trigger({ kind, power, at: c.foeNow.clone(), angle, cross, tint: c.color }),
      trail: (dur) => {
        this.vfx.startBladeTrail(hero.muzzlePoint, hero.trailBase ?? hero.weaponSocket, c.color, dur);
        if (hero.offhandMuzzlePoint && hero.offhandTrailBase) this.vfx.startBladeTrail(hero.offhandMuzzlePoint, hero.offhandTrailBase, c.color, dur);
      },
      moveHero: (to, w) => {
        hero.root.position.lerpVectors(H, to, clamp01(w));
        hero.root.position.y = H.y + (to.y - H.y) * clamp01(w);
      },
      setHeroYaw: (yw) => {
        hero.root.rotation.y = yw;
      },
      seg: (a, b) => clamp01((c.u - a) / (b - a)),
      ringE: (ang, r, y, out = new THREE.Vector3()) =>
        out
          .copy(E)
          .addScaledVector(f, -Math.cos(ang) * r)
          .addScaledVector(lc, Math.sin(ang) * r)
          .setY(E.y + y),
      angE: (p) => {
        const dx = p.x - E.x;
        const dz = p.z - E.z;
        const fw = dx * f.x + dz * f.z;
        const lt = dx * lc.x + dz * lc.z;
        return Math.atan2(lt, -fw);
      },
      placeBeast: (pos, yw, pitch = 0, roll = 0) => {
        if (!beast) return;
        beast.root.rotation.order = 'YXZ';
        beast.root.position.copy(pos);
        beast.root.rotation.set(pitch, yw, roll);
      },
      placeHero: (pos, yw) => {
        hero.root.position.copy(pos);
        hero.root.rotation.y = yw;
      },
      placeHeroSafe: (pos, yw) => {
        hero.root.position.copy(pos);
        const y = hero.root.position.y;
        this.collide?.(hero.root.position, .5);
        hero.root.position.y = y;
        hero.root.rotation.y = yw;
      },
      gait: (v) => o.gait?.(v),
    };

    const refresh = (): void => {
      hero.root.updateWorldMatrix(true, true);
      c.hp.copy(hero.root.position);
      c.fp.copy(o.enemy.root.position);
      hero.eyeWorld(c.eye, c.eyeDir);
      hero.scabbardWorld(c.mouth, c.axis);
      hero.muzzlePoint.getWorldPosition(c.muzzle);
      hero.chestGroup.getWorldPosition(c.chest);
      c.foeNow.copy(c.fp).setY(c.fp.y + foeMid);
      if (beast) c.bp.copy(beast.root.position);
    };
    refresh();

    const keys: Key[] = leaveEye(c, script.keys(c));
    const cues = script.cues(c).sort((a, b) => a.u - b.u);
    const impacts = def.impacts;
    const n = impacts.length;
    const fired = new Array<boolean>(n).fill(false);
    let cueI = 0;
    // Combos have their own staging. Only the solo Boxer ultimate replaces the world with the ring.
    let sceneRoot: THREE.Object3D = hero.root;
    while (sceneRoot.parent) sceneRoot = sceneRoot.parent;
    const ringStage = !combo && id === 'boxer_roll' && sceneRoot instanceof THREE.Scene
      ? new BoxerRingStage(sceneRoot, cam, hero.root, o.enemy.root, this.vfx.cinematicRoot ?? null, H, E, f, foeR, foeTop)
      : null;

    // ---- camera: a pure function of the action progress (plus a soft pull-in when a prop blocks the view) ----
    const pull = { k: 1, t: performance.now(), swing: 0, lift: 0 };
    const _tp = new THREE.Vector3();
    const SWING_UP = [0.3, -0.3, 0.6, -0.6, 0.95, -0.95, 1.4, -1.4];
    const SWING_DN = [-0.3, 0.3, -0.6, 0.6, -0.95, 0.95, -1.4, 1.4];
    const evalCam = (u: number, out: CinePose): void => {
      refresh();
      evalKeys(keys, u, out);
      const d = out.pos.distanceTo(out.look);
      // free distance from the look point toward p: the props (meshes) and the world's collider boxes (rocks, tusks, walls) both count
      const freeTo = (p: THREE.Vector3): number => Math.min(props.length > 0 ? this.cameraCtrl.freeDistance(out.look, p, props) : Infinity, this.cameraCtrl.obstacleDistance(out.look, p));
      let want = 1;
      let wantSwing = 0;
      let wantLift = 0;
      if (d > 1.4) {
        const free = freeTo(out.pos);
        if (free < d - 0.15) {
          // first swing the lens round the look point (same height and distance) to a clear angle; only when none is clear pull it in
          const r = Math.hypot(out.pos.x - out.look.x, out.pos.z - out.look.z);
          const a0 = Math.atan2(out.pos.x - out.look.x, out.pos.z - out.look.z);
          for (const da of pull.swing >= 0 ? SWING_UP : SWING_DN) {
            _tp.set(out.look.x + Math.sin(a0 + da) * r, out.pos.y, out.look.z + Math.cos(a0 + da) * r);
            if (freeTo(_tp) >= d - 0.2) {
              wantSwing = da;
              break;
            }
          }
          if (wantSwing === 0 && k > 1.8) {
            // no clear angle: rise over the clutter (a line that passes above a box is clear)
            for (const dy of [3, 6, 10]) {
              _tp.copy(out.pos);
              _tp.y += dy;
              if (freeTo(_tp) >= out.look.distanceTo(_tp) - 0.2) {
                wantLift = dy;
                break;
              }
            }
          }
          if (wantSwing === 0 && wantLift === 0) want = Math.max(k > 2 ? 0.55 : 0.28, (free - 0.35) / d);
        }
      }
      const now = performance.now();
      const dtp = Math.min(0.1, Math.max(0, (now - pull.t) / 1000));
      pull.t = now;
      pull.swing += (wantSwing - pull.swing) * Math.min(1, dtp * 7);
      pull.lift += (wantLift - pull.lift) * Math.min(1, dtp * 5);
      if (pull.lift > 1e-3) out.pos.y += pull.lift;
      if (Math.abs(pull.swing) > 1e-3) {
        const r = Math.hypot(out.pos.x - out.look.x, out.pos.z - out.look.z);
        const a = Math.atan2(out.pos.x - out.look.x, out.pos.z - out.look.z) + pull.swing;
        out.pos.x = out.look.x + Math.sin(a) * r;
        out.pos.z = out.look.z + Math.cos(a) * r;
      }
      pull.k += (want - pull.k) * Math.min(1, dtp * (want < pull.k ? 14 : 5));
      if (pull.k < 0.995) out.pos.lerpVectors(out.look, out.pos, pull.k);
      this.cameraCtrl.pushOutOfObstacles(out.pos);
      // never inside the hero's own head, chest or hips
      pushOut(out.pos, _hc.copy(c.eye).addScaledVector(c.eyeDir, -0.12 * c.es), 0.3 * c.es);
      pushOut(out.pos, c.chest, 0.42);
      pushOut(out.pos, _hc.set(c.hp.x, c.hp.y + 0.95, c.hp.z), 0.38);
      // ...nor inside the foe: a vertical cylinder round its root (a colossus is a very big obstacle)
      const fr = c.foeR * (k > 2 ? 1.1 : 0.92) + (k > 2 ? 0.5 : 0.32);
      const dx = out.pos.x - c.fp.x;
      const dz = out.pos.z - c.fp.z;
      const dh = Math.hypot(dx, dz);
      if (dh < fr && out.pos.y > c.fp.y - 0.3 && out.pos.y < c.fp.y + c.foeTop + 0.25) {
        const ux = dh > 1e-3 ? dx / dh : -c.f.x;
        const uz = dh > 1e-3 ? dz / dh : -c.f.z;
        out.pos.x = c.fp.x + ux * fr;
        out.pos.z = c.fp.z + uz * fr;
      }
    };

    return new Promise<void>((resolve) => {
      let done = false;
      let started = false;
      let seen = false;
      let watchdog = 0 as unknown as ReturnType<typeof setTimeout>;

      const finish = (): void => {
        if (done) return;
        done = true;
        clearTimeout(watchdog);
        c.u = 1;
        for (let i = 0; i < n; i++)
          if (!fired[i]) {
            fired[i] = true;
            try {
              script.hit(c, i, n);
            } catch {
              /* a broken effect must never block the turn */
            }
            o.onHit(i, n);
          }
        try {
          script.end?.(c);
        } catch {
          /* ignore */
        }
        ringStage?.dispose();
        hero.setEyeGlow(0);
        if (beast) {
          beast.cancelAction();
          beast.root.visible = true;
          beast.root.position.copy(B);
          beast.root.rotation.order = 'XYZ';
          beast.root.rotation.set(0, beastYaw0, 0);
          o.gait?.(null);
        }
        CineOverlay.scope(false);
        CineOverlay.speed(false);
        CineOverlay.end();
        this.cameraCtrl.endCinematic();
        hero.root.position.copy(H);
        hero.root.rotation.y = yaw;
        hero.setWeaponVisible(true);
        o.enemy.root.position.copy(o.enemy.home);
        if (o.lethal) o.enemy.root.position.addScaledVector(f, deathSlide);
        this.running = false;
        this.progress = 0;
        resolve();
      };

      watchdog = setTimeout(finish, (def.dur * 2.2 + 5) * 1000 * TimeScale.watchdog);

      // ---- start ----
      CineOverlay.begin(c.color, def.tag, def.name, combo ? 'combo' : 'ult');
      CineOverlay.flash(c.color, 380, 0.55);
      if (!combo) hero.playActionAnimation(def.action as never, def.dur);
      this.cameraCtrl.startCinematic(evalCam, () => c.u);
      started = true;

      let last = performance.now();
      const step = (): void => {
        if (done) return;
        const now = performance.now();
        const dt = Math.min(0.1, TimeScale.frameDt || (now - last) / 1000);
        last = now;
        if (combo) {
          // a combo has a clock of its own (the hero and the beast play several short actions in it)
          c.u = Math.min(1, c.u + dt / def.dur);
          if (c.u >= 1) {
            finish();
            return;
          }
        } else {
          const prog = hero.actionProgress;
          if (prog >= 0) {
            seen = true;
            c.u = Math.max(c.u, prog);
          } else if (started && (seen || c.u > 0.02)) {
            finish();
            return;
          }
        }
        refresh();
        const u = c.u;
        this.progress = u;

        // eye glow envelope
        if (!combo) {
          const [e0, e1, e2, e3] = script.eye;
          const rise = smooth(clamp01((u - e0) / (e1 - e0)));
          const fall = smooth(clamp01((u - e2) / (e3 - e2)));
          const flare = 0.3 * Math.exp(-Math.pow((u - e1 - 0.02) / 0.03, 2));
          hero.setEyeGlow(Math.max(0, rise * (1 - fall) + flare * (1 - fall)), c.color);
        }

        // the foe is pushed / launched / trembles on top of its mark
        if (fs.vy !== 0 || fs.lift > 0) {
          fs.vy -= 18 * dt;
          fs.lift += fs.vy * dt;
          if (fs.lift <= 0) {
            fs.lift = 0;
            fs.vy = 0;
          }
        }
        if (o.lethal && fired[n - 1]) fs.kb += (deathSlide - fs.kb) * (1 - Math.exp(-dt * 7));
        else fs.kb *= Math.exp(-dt * 4.0);
        fs.jit *= Math.exp(-dt * 6.0);
        o.enemy.root.position
          .copy(o.enemy.home)
          .addScaledVector(f, fs.kb)
          .addScaledVector(l, (Math.random() - 0.5) * fs.jit * 2)
          .addScaledVector(f, (Math.random() - 0.5) * fs.jit * 2);
        o.enemy.root.position.y = o.enemy.home.y + fs.lift;

        script.tick?.(c, u, dt);

        while (cueI < cues.length && u >= cues[cueI].u) {
          try {
            cues[cueI].fn();
          } catch (err) {
            console.warn('[film] cue', def.id, cueI, err);
          }
          cueI++;
        }
        for (let i = 0; i < n; i++) {
          if (!fired[i] && u >= impacts[i]) {
            fired[i] = true;
            try {
              script.hit(c, i, n);
            } catch (err) {
              console.warn('[film] hit', def.id, i, err);
            }
            // the film look: aberration + zoom blur + streak + a kick of the lens, and the hit counter
            const last = i === n - 1;
            CineGrade.punch(last ? 3 : n > 4 ? 0.8 : 1.4, c.foeNow, c.cam);
            CineOverlay.hit(i + 1, n, last && o.lethal);
            o.onHit(i, n);
          }
        }
        // Cues and hits may have just created props or particles: put them on the film layer before drawing.
        ringStage?.sync(u);
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }
}

// ---------------------------------------------------------------------------------------------------------------------
/** bounding box of the visible meshes under `root` (Box3.setFromObject also counts hidden helpers such as the foe's sight cone) */
const _bb = new THREE.Box3();
function bodyBox(root: THREE.Object3D, out: THREE.Box3): THREE.Box3 {
  out.makeEmpty();
  root.updateWorldMatrix(true, true);
  const walk = (o: THREE.Object3D): void => {
    if (!o.visible) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry && !(m as unknown as THREE.Sprite).isSprite) {
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      _bb.copy(m.geometry.boundingBox as THREE.Box3).applyMatrix4(m.matrixWorld);
      out.union(_bb);
    }
    for (const ch of o.children) walk(ch);
  };
  walk(root);
  if (out.isEmpty()) out.setFromCenterAndSize(root.position, _size.set(1, 1.8, 1));
  return out;
}

/**
 * The camera leaves the glowing eye on a curve that swings out in front of the face (and to the side of its next
 * destination) instead of cutting straight through the scarf and chest; the look target stays on the eye a little longer.
 */
function leaveEye(c: UltCtx, keys: Key[]): Key[] {
  const i = keys.findIndex((k, j) => j > 0 && k.fov < 10 && !k.cut);
  const n = keys[i + 1];
  if (i < 0 || !n || n.cut || n.path) return keys;
  const from = keys[i].p;
  const to = n.p;
  const ctrl = (): THREE.Vector3 => {
    const side = Math.sign(_hc.subVectors(to(), c.hp).dot(c.l)) || -1;
    return c.EYE_(1.05, side * c.sg * 0.8, -0.3);
  };
  const path = (t: number, out: THREE.Vector3): void => {
    const A = from();
    const B = to();
    const C = ctrl();
    const r = 1 - t;
    out.set(0, 0, 0).addScaledVector(A, r * r).addScaledVector(C, 2 * r * t).addScaledVector(B, t * t);
  };
  const lw = (w: number): number => clamp01((w - 0.22) / 0.78) ** 1.4;
  return keys.map((k) => (k === n ? { ...k, path, lw } : k));
}

/** keeps the camera out of the hero's own body (spheres at head, chest and hips) */
const _hc = new THREE.Vector3();
const _sv = new THREE.Vector3();
function pushOut(pos: THREE.Vector3, centre: THREE.Vector3, minDist: number): void {
  _sv.subVectors(pos, centre);
  const d = _sv.length();
  if (d < minDist && d > 1e-4) pos.copy(centre).addScaledVector(_sv, minDist / d);
}

function evalKeys(keys: Key[], u: number, out: CinePose): void {
  let i = 0;
  while (i + 1 < keys.length && keys[i + 1].u <= u) i++;
  const a = keys[i];
  const b = keys[i + 1];
  if (!b || b.cut) {
    if (a.path) a.path(1, out.pos);
    else out.pos.copy(a.p());
    out.look.copy(a.l());
    out.fov = a.fov;
    out.roll = a.roll ?? 0;
    out.shake = a.sh ?? 0;
    return;
  }
  const t = clamp01((u - a.u) / Math.max(1e-4, b.u - a.u));
  const w = EASE[b.e ?? 'io'](t);
  if (b.path) b.path(w, out.pos);
  else out.pos.lerpVectors(a.p(), b.p(), w);
  out.look.lerpVectors(a.l(), b.l(), b.lw ? b.lw(w) : w);
  out.fov = a.fov + (b.fov - a.fov) * w;
  out.roll = (a.roll ?? 0) + ((b.roll ?? 0) - (a.roll ?? 0)) * w;
  out.shake = (a.sh ?? 0) + ((b.sh ?? 0) - (a.sh ?? 0)) * w;
  void _q;
}
