// The seal on a monster's den. Sealed it blocks the way between the tusks (door panels, a lock emblem, theme extras). The key
// flies to the lock, the lock charges, the seal bursts and the panels leave in the island's own way. The opening is a pure
// function of the time `tau` since the key touched the lock, so the cinematic (and the previews) can scrub it.
import * as THREE from 'three';
import { LAIR_KEY_BY_ISLAND } from '../../data/lairKeys';
import type { LairKeyDef } from '../../data/lairKeys';
import { canvasTex, disposeTree, glowMat, mesh, mulberry, plane, softDisc } from './GateKit';
import { buildKeyModel } from './KeyModel';
import { THEMES, swirlTex } from './GateThemes';
import type { Extras, Lock, Theme } from './GateThemes';

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (x: number): number => x * x * (3 - 2 * x);
const easeIn = (x: number): number => x * x;

export interface GateEnv {
  group: THREE.Group;
  obstacles: { minX: number; maxX: number; minZ: number; maxZ: number; maxY: number; blocksSight: boolean }[];
  collide: (x0: number, x1: number, z0: number, z1: number, top: number, sight: boolean) => void;
}

export class LairGate {
  public static readonly T_BURST = 1.25;
  public static readonly T_END = 3.7;
  public static readonly T_KEY = 0.9; // the key's flight to the lock (tau from -T_KEY to 0)

  public readonly group = new THREE.Group();
  public readonly def: LairKeyDef;
  public sealed: boolean;
  /** true while the cinematic scrubs the opening (the idle animation stands down) */
  public opening = false;

  private readonly theme: Theme;
  private lock: Lock | null = null;
  private extras: Extras | null = null;
  private readonly pivots: THREE.Group[] = [];
  private readonly fades: ((e: number) => void)[] = [];
  private panelAnim: ((t: number) => void) | null = null;
  private panelMat: THREE.Material | null = null;
  private lockGroup: THREE.Group | null = null;
  private rift: { dark: THREE.Mesh; swirl: THREE.Mesh; map: THREE.Texture } | null = null;
  private keyMesh: THREE.Group | null = null;
  private flashSprite: THREE.Sprite | null = null;
  private ring: THREE.Mesh | null = null;
  private debris: THREE.InstancedMesh | null = null;
  private deb: { o: THREE.Vector3; v: THREE.Vector3; spin: THREE.Vector3; ph: number; s: number }[] = [];
  private colliders: GateEnv['obstacles'] = [];
  private readonly keyFrom = new THREE.Vector3();
  private readonly lockLocal = new THREE.Vector3(0, 3.35, -1.05);
  private readonly obstacles: GateEnv['obstacles'];
  private clock = 0;
  private readonly dummy = new THREE.Object3D();

  constructor(
    public readonly island: number,
    private readonly env: GateEnv,
    at: { x: number; y: number; z: number; ry: number },
    opened: boolean
  ) {
    this.def = LAIR_KEY_BY_ISLAND[island];
    this.theme = THEMES[this.def.gate];
    this.sealed = !opened;
    this.obstacles = env.obstacles;
    this.group.position.set(at.x, at.y, at.z);
    this.group.rotation.y = at.ry;
    env.group.add(this.group);
    if (opened) return;
    this.build(at);
  }

  private build(at: { x: number; y: number; z: number; ry: number }): void {
    const th = this.theme;
    const kind = this.def.gate;
    const { mat, solid, thick, anim } = th.panel();
    this.panelMat = mat;
    this.panelAnim = anim ?? null;

    if (kind === 'void') {
      const map = swirlTex(this.def.color, this.def.glow);
      const dark = mesh(new THREE.CircleGeometry(3.8, 48), new THREE.MeshBasicMaterial({ color: 0x04020a, side: THREE.DoubleSide }), 0, 3.3, -0.4);
      const swirl = mesh(new THREE.CircleGeometry(3.9, 48), glowMat(0xffffff, 0.95, map), 0, 3.3, -0.43);
      this.group.add(dark, swirl);
      this.rift = { dark, swirl, map };
    } else {
      for (const side of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(side * 3.95, 0, -0.4);
        let m: THREE.Mesh;
        if (kind === 'spore') {
          m = mesh(new THREE.SphereGeometry(1, 22, 16), mat, 0, 2.8, 0);
          m.scale.set(1.9, 3.0, 0.55);
          m.position.x = -side * 1.75;
        } else if (solid) {
          m = mesh(new THREE.BoxGeometry(3.5, 5.6, thick), mat, -side * 1.75, 2.8, 0);
        } else {
          m = plane(3.5, 5.6, mat, -side * 1.75, 2.8, 0);
        }
        m.castShadow = false;
        pivot.add(m);
        const dec = th.decorate?.(pivot, side, this.def.glow);
        if (dec) this.fades.push(...dec);
        this.group.add(pivot);
        this.pivots.push(pivot);
      }
    }

    // the lock emblem hangs in front of the seam (its front looks at the village)
    const lock = th.lock(this.def.glow, this.def.color);
    this.lock = lock;
    const lg = new THREE.Group();
    lg.position.copy(this.lockLocal);
    lg.rotation.y = Math.PI;
    lg.add(lock.obj);
    this.group.add(lg);
    this.lockGroup = lg;

    if (th.extras) {
      this.extras = th.extras(this.def.glow, this.def.color);
      this.group.add(this.extras.obj);
    }

    // the key (hidden until it flies), the burst flash, the ground ring and the debris
    const key = buildKeyModel(this.def);
    key.visible = false;
    key.scale.setScalar(1.15);
    this.group.add(key);
    this.keyMesh = key;

    // drawn over everything (no depth test), so the burst is an even bloom of light and not a wash that one panel hides
    const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDisc(), color: th.flash, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, opacity: 0 }));
    fl.renderOrder = 30;
    fl.position.copy(this.lockLocal).add(new THREE.Vector3(0, 0, -0.4));
    this.group.add(fl);
    this.flashSprite = fl;

    const ring = mesh(new THREE.RingGeometry(0.9, 1.0, 56), glowMat(th.flash, 0, undefined, THREE.DoubleSide), 0, 0.14, -2.0);
    ring.rotation.x = -Math.PI / 2;
    ring.visible = false;
    this.group.add(ring);
    this.ring = ring;

    this.buildDebris();
    this.setOpen(-LairGate.T_KEY - 0.01, 0);
    this.keyMesh.visible = false;

    // colliders: a row of boxes across the gap (the box test is axis aligned, the gate is not)
    const c = Math.cos(at.ry);
    const s = Math.sin(at.ry);
    const before = this.obstacles.length;
    for (let i = -5; i <= 5; i++) {
      const lx = i * 0.82;
      const lz = -0.4;
      const wx = at.x + lx * c + lz * s;
      const wz = at.z - lx * s + lz * c;
      this.env.collide(wx - 0.75, wx + 0.75, wz - 0.75, wz + 0.75, at.y + 6, true);
    }
    this.colliders = this.obstacles.slice(before);
  }

  private buildDebris(): void {
    const d = this.theme.debris;
    let geo: THREE.BufferGeometry;
    switch (d.shape) {
      case 'box': geo = new THREE.BoxGeometry(1, 0.7, 0.8); break;
      case 'tetra': geo = new THREE.TetrahedronGeometry(1); break;
      case 'sphere': geo = new THREE.SphereGeometry(1, 8, 6); break;
      case 'plane': geo = new THREE.PlaneGeometry(1, 1.5); break;
      default: geo = new THREE.OctahedronGeometry(1); break;
    }
    const m = new THREE.MeshStandardMaterial({
      color: d.color,
      emissive: d.glow || 0x000000,
      emissiveIntensity: d.glow ? 1.4 : 0,
      metalness: 0.2,
      roughness: 0.55,
      side: d.shape === 'plane' ? THREE.DoubleSide : THREE.FrontSide,
      flatShading: true,
    });
    const im = new THREE.InstancedMesh(geo, m, d.n);
    im.frustumCulled = false;
    im.visible = false;
    this.group.add(im);
    this.debris = im;
    const r = mulberry(100 + this.island * 13);
    for (let i = 0; i < d.n; i++) {
      const ox = (r() - 0.5) * 7.2;
      const oy = 0.4 + r() * 5.0;
      const o = new THREE.Vector3(ox, oy, -0.5);
      const toward = new THREE.Vector3(ox * 0.18 + (r() - 0.5) * 1.2, 0, -(0.35 + r() * 0.9)).normalize();
      const v = new THREE.Vector3(toward.x * d.spread * (0.4 + r() * 0.9), d.up * (0.3 + r() * 1.0) * (r() < 0.2 ? 1.6 : 1), toward.z * d.spread * (0.4 + r() * 0.9));
      this.deb.push({ o, v, spin: new THREE.Vector3(r() * 8, r() * 8, r() * 8), ph: r() * 6.28, s: d.size * (0.5 + r() * 0.9) });
    }
  }

  /** world position of the keyhole */
  public lockWorld(out: THREE.Vector3): THREE.Vector3 {
    this.group.updateWorldMatrix(true, false);
    return out.copy(this.lockLocal).applyMatrix4(this.group.matrixWorld);
  }

  /** a world point `dist` metres in front of the gate (village side) at ground level */
  public frontWorld(dist: number, lateral = 0, out = new THREE.Vector3()): THREE.Vector3 {
    this.group.updateWorldMatrix(true, false);
    return out.set(lateral, 0, -dist).applyMatrix4(this.group.matrixWorld);
  }

  /** world point from a gate-frame point */
  public toWorld(x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    this.group.updateWorldMatrix(true, false);
    return out.set(x, y, z).applyMatrix4(this.group.matrixWorld);
  }

  /** where the key starts its flight (world position of the hero's hand) */
  public setKeyFrom(world: THREE.Vector3): void {
    this.group.updateWorldMatrix(true, false);
    this.keyFrom.copy(world);
    this.group.worldToLocal(this.keyFrom);
  }

  /** idle animation while sealed */
  public update(t: number, dt: number): void {
    this.clock = t;
    if (!this.sealed || this.opening) return;
    this.panelAnim?.(t);
    this.lock?.tick(t, dt, 0);
    this.extras?.tick?.(t, dt, 0);
    if (this.def.gate === 'void' && this.rift) this.rift.swirl.rotation.z -= dt * 0.35;
  }

  /**
   * The unsealing as a function of time: tau < 0 the key flies to the lock, 0..T_BURST it turns and the seal charges, at
   * T_BURST the seal bursts, then the panels leave until T_END.
   */
  public setOpen(tau: number, dt: number): void {
    if (!this.sealed) return;
    const th = this.theme;
    this.opening = true;
    const tb = LairGate.T_BURST;
    this.clock += dt;
    this.panelAnim?.(this.clock);
    const charge = clamp01(tau / tb);
    this.lock?.tick(this.clock, dt, charge);
    this.extras?.tick?.(this.clock, dt, charge);
    if (this.rift) this.rift.swirl.rotation.z -= dt * (0.35 + charge * 3.5);

    // ---- the key ----
    const km = this.keyMesh!;
    if (tau < -LairGate.T_KEY) {
      km.visible = false;
    } else if (tau < tb) {
      km.visible = true;
      if (tau < 0) {
        const u = smooth(clamp01((tau + LairGate.T_KEY) / LairGate.T_KEY));
        const A = this.keyFrom;
        const B = new THREE.Vector3(this.lockLocal.x, this.lockLocal.y, this.lockLocal.z - 0.55);
        const C = new THREE.Vector3((A.x + B.x) / 2 + 0.6, Math.max(A.y, B.y) + 1.0, (A.z + B.z) / 2);
        km.position.set(0, 0, 0).addScaledVector(A, (1 - u) * (1 - u)).addScaledVector(C, 2 * u * (1 - u)).addScaledVector(B, u * u);
        km.rotation.set(0, u * Math.PI * 2, u * 1.2);
        km.rotation.z = 1.2 * (1 - u);
        km.scale.setScalar(1.15 * (0.6 + 0.4 * u));
      } else {
        // inserted: the key sinks into the keyhole and turns a quarter
        const u = smooth(clamp01(tau / (tb * 0.8)));
        km.position.set(this.lockLocal.x, this.lockLocal.y, this.lockLocal.z - 0.55 + 0.42 * u);
        km.rotation.set(0, 0, 0);
        km.rotation.set(Math.PI / 2 * 0, 0, 0);
        km.rotation.z = u * (Math.PI / 2);
        km.scale.setScalar(1.15);
      }
    } else {
      km.visible = false;
    }

    // ---- the seal ----
    const burst = clamp01((tau - tb) / 0.6);
    const open = smooth(clamp01((tau - tb - 0.1) / 1.5));
    const shake = tau > 0 && tau < tb ? (charge * 0.06) : 0;
    this.extras?.burst?.(burst);

    this.pivots.forEach((p, idx) => {
      const side = idx === 0 ? -1 : 1;
      p.visible = true;
      p.position.set(side * 3.95 + (Math.random() - 0.5) * shake, 0 + (Math.random() - 0.5) * shake, -0.4);
      p.rotation.set(0, 0, 0);
      p.scale.set(1, 1, 1);
      const e = open;
      if (tau >= tb) {
        switch (th.style) {
          case 'slide': p.scale.x = Math.max(0.05, 1 - 0.9 * e); break;
          case 'sink': p.position.y = -6.6 * easeIn(e); p.rotation.z = side * (th.tilt ?? 0) * e; break;
          case 'swing': p.rotation.y = side * 1.75 * e; break;
          case 'dissolve': p.scale.y = Math.max(0.04, 1 - 0.96 * e); p.scale.x = 1 + 0.12 * Math.sin(e * 3); break;
          case 'shatter': p.visible = false; break;
          case 'rise': p.position.y = 7.5 * easeIn(e); break;
          default: break;
        }
      }
    });
    for (const f of this.fades) f(clamp01((tau - tb) / 1.1));
    if (this.panelMat) {
      const mm = this.panelMat as THREE.Material & { opacity: number };
      if ((th.style === 'dissolve' || th.style === 'rise') && tau >= tb) {
        mm.transparent = true;
        mm.opacity = (this.def.gate === 'storm' ? 0.72 : this.def.gate === 'light' ? 0.8 : 0.86) * (1 - clamp01((tau - tb) / (th.style === 'dissolve' ? 0.9 : 1.1)));
      }
    }
    if (this.rift) {
      const sc = tau < tb ? 1 + 0.04 * Math.sin(this.clock * 9) * charge : Math.max(0.001, 1 - smooth(clamp01((tau - tb) / 0.9)));
      this.rift.dark.scale.setScalar(sc);
      this.rift.swirl.scale.setScalar(sc * 1.02);
      this.rift.dark.visible = this.rift.swirl.visible = tau < tb + 1.0;
    }
    if (this.lockGroup) {
      const gone = clamp01((tau - tb) / 0.35);
      this.lockGroup.visible = gone < 1;
      this.lockGroup.scale.setScalar(Math.max(0.001, 1 - easeIn(gone)) * (1 + 0.1 * charge));
      this.lock?.opening?.(smooth(clamp01((tau - 0.5) / 0.7)));
    }

    // ---- flash, ring, debris ----
    const fl = this.flashSprite!;
    if (tau >= tb - 0.05 && tau < tb + 0.9) {
      const u = clamp01((tau - tb + 0.05) / 0.95);
      fl.material.opacity = (1 - u) * 1.0;
      fl.scale.setScalar(2 + 15 * Math.sqrt(u));
    } else if (tau > 0 && tau < tb) {
      fl.material.opacity = charge * 0.55;
      fl.scale.setScalar(1.8 + charge * 1.6);
    } else fl.material.opacity = 0;

    const ring = this.ring!;
    if (tau >= tb && tau < tb + 1.2) {
      const u = clamp01((tau - tb) / 1.2);
      ring.visible = true;
      ring.scale.setScalar(1 + 9 * Math.sqrt(u));
      (ring.material as THREE.MeshBasicMaterial).opacity = (1 - u) * 0.9;
    } else ring.visible = false;

    this.stepDebris(tau - tb);
  }

  private stepDebris(tt: number): void {
    const im = this.debris!;
    const d = this.theme.debris;
    if (tt < 0 || tt > 2.4) {
      im.visible = false;
      return;
    }
    im.visible = true;
    const lockP = this.lockLocal;
    for (let i = 0; i < this.deb.length; i++) {
      const q = this.deb[i];
      const p = this.dummy.position;
      let alive = 1 - smooth(clamp01((tt - 1.3) / 1.1));
      if (d.inward) {
        const a = (i / this.deb.length) * Math.PI * 2;
        const rr = 3.2 + (i % 5) * 0.5;
        const e = smooth(clamp01(tt / 0.5));
        const base = new THREE.Vector3(lockP.x + Math.cos(a) * rr, lockP.y - 0.1 + Math.sin(a) * rr, -0.5);
        p.copy(base).lerp(new THREE.Vector3(lockP.x, lockP.y, -0.6), e);
        if (tt > 0.5) p.addScaledVector(new THREE.Vector3(Math.cos(a) * 0.7, Math.sin(a) * 0.7, -0.7), (tt - 0.5) * d.spread);
      } else {
        p.copy(q.o).addScaledVector(q.v, tt);
        p.y -= 0.5 * d.g * tt * tt;
        p.x += Math.sin(tt * 6 + q.ph) * d.flutter * 0.35;
        p.z += Math.cos(tt * 5 + q.ph) * d.flutter * 0.25;
        if (d.g > 0 && p.y < 0.08) p.y = 0.08;
      }
      this.dummy.rotation.set(q.spin.x * tt, q.spin.y * tt, q.spin.z * tt);
      const s = q.s * Math.max(0.001, alive);
      alive = 0;
      this.dummy.scale.setScalar(s);
      this.dummy.updateMatrix();
      im.setMatrixAt(i, this.dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
  }

  /** the seal is gone for good: free the way */
  public finish(): void {
    if (!this.sealed) return;
    this.sealed = false;
    this.opening = false;
    for (const c of this.colliders) {
      const i = this.obstacles.indexOf(c);
      if (i >= 0) this.obstacles.splice(i, 1);
    }
    this.colliders = [];
    this.pivots.forEach((p) => disposeTree(p));
    this.pivots.forEach((p) => p.removeFromParent());
    this.pivots.length = 0;
    for (const o of [this.lockGroup, this.extras?.obj, this.keyMesh, this.flashSprite, this.ring, this.debris, this.rift?.dark, this.rift?.swirl]) {
      if (!o) continue;
      disposeTree(o);
      o.removeFromParent();
    }
    this.lockGroup = this.keyMesh = this.flashSprite = this.ring = this.debris = null;
    this.extras = null;
    this.lock = null;
    this.rift = null;
  }

  public dispose(): void {
    this.finish();
    disposeTree(this.group);
    this.group.removeFromParent();
  }
}

void canvasTex;
