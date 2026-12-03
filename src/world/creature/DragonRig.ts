// The Cinderwing: a proper western dragon. A sculpted torso, a neck and tail that are re-skinned along flowing curves (so they
// whip and sway with a lag), a horned head with a hinged jaw, tucked talons, and two wings with a real bone chain
// (humerus -> forearm -> wrist -> four fingers) over which a membrane is re-skinned every frame so it billows with the beat.
// Heavy attacks breathe fire (particles from the jaw).
import * as THREE from 'three';
import type { CompanionDefinition } from '../../core/types';
import { TAU, clamp, lerp, sstep } from '../ronin/RoninKit';
import { bodyGeometry, crystalGeometry, limbGeometry, radiusAt, shade, taperedTube, tint } from './CreatureKit';
import { FlexFin, FlexTube, Spine } from './FlexTube';
import type { Rgba } from './FlexTube';
import { SoftRig, ease, seg } from './SoftRig';
import type { SoftCtx } from './SoftRig';

const c01 = (x: number): number => clamp(x, 0, 1);
const _p = new THREE.Vector3();
const _q = new THREE.Vector3();
const _w = new THREE.Vector3();
const _d = new THREE.Vector3();
const _col = new THREE.Color();
const _qq = new THREE.Quaternion();
const _inv = new THREE.Matrix4();

const FIRE_END = new THREE.Color(0.5, 0.1, 0.04);
const CORE = new THREE.Color(1.5, 1.2, 0.5);
const REST: SoftCtx = { dt: 0.016, t: 0, spd: 0, combat: 0, dead: 0, bank: 0, pitch: 0, yawRate: 0, phase: 0, wind: 0, strike: 0, flare: 0, roar: 0, hurt: 0, dodge: 0, slam: 0, u: -1, kind: null };

interface Wing {
  side: 1 | -1;
  root: THREE.Group;
  arm: THREE.Group;
  fore: THREE.Group;
  hand: THREE.Group;
  fingers: THREE.Group[];
  tips: THREE.Object3D[];
  elbow: THREE.Object3D;
  wrist: THREE.Object3D;
  mesh: THREE.Mesh;
  pos: Float32Array;
  geo: THREE.BufferGeometry;
}

interface Leg {
  upper: THREE.Group;
  lower: THREE.Group;
  foot: THREE.Group;
  front: boolean;
  side: 1 | -1;
}

const FINGER_LEN = [1.0, 1.2, 1.08, 0.82];
const FINGER_FAN = [-0.12, 0.26, 0.62, 0.98];
const ARM_LEN = 0.58;
const FORE_LEN = 0.72;

// membrane grid: edge points around the wing (see buildWing) x rows out from the wrist
const ROWS = 4;

export class DragonRig extends SoftRig {
  public readonly hoverY = 1.95;
  private readonly neckSp = new Spine(8);
  private readonly neck: FlexTube;
  private readonly tail: FlexTube;
  private readonly fins: FlexFin[] = [];
  private readonly wings: Wing[] = [];
  private readonly legs: Leg[] = [];
  private readonly mouthGlow: THREE.Mesh;
  private readonly hornTips: THREE.Mesh[] = [];
  private readonly torso: THREE.Mesh;
  private readonly edgeN: number;
  private flameT = 0;
  private breath = 0;

  constructor(def: CompanionDefinition, root: THREE.Object3D) {
    super(def, root, new Spine(12), 150);
    const obsidian = this.cPrimary;
    const ember = this.cSecondary;
    const glow = this.cGlow;
    const hot = tint(ember, 0xffd070, 0.45);

    // ember-lit skin: the vertex alpha is a glow mask (0 = cold scale, 1 = glowing crack / scute)
    const emberSkin = this.skin(0.46, 0.2);
    emberSkin.onBeforeCompile = (sh): void => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(1.0, 0.46, 0.1) * clamp(vColor.a, 0.0, 1.0) * 1.7;`);
    };
    emberSkin.customProgramCacheKey = (): string => 'dragon-ember-skin';

    // ---- torso ----
    const ctrl: [number, number][] = [[-0.6, 0.12], [-0.5, 0.19], [-0.3, 0.225], [-0.02, 0.245], [0.22, 0.285], [0.42, 0.25], [0.54, 0.17], [0.6, 0.09], [0.62, 0.0]];
    const tg = bodyGeometry(ctrl, { sx: 0.92, sy: 1.06, segs: 26, samples: 40 });
    this.paintTorso(tg, obsidian, ember, hot);
    this.torso = this.mesh(this.group, tg, emberSkin);
    // dorsal spikes
    const spikeM = this.flat(shade(obsidian, 1.25), 0.4, 0.3);
    for (let k = 0; k < 8; k++) {
      const z = 0.42 - k * 0.12;
      const r = radiusAt(ctrl, z) * 1.06;
      const sp = new THREE.Mesh(crystalGeometry(0.14 - k * 0.008, 0.032, 4), spikeM);
      sp.position.set(0, r * 0.96, z);
      sp.rotation.x = -0.45;
      this.group.add(sp);
    }

    // ---- neck (chest -> head) ----
    const nr = (u: number): number => lerp(0.165, 0.092, Math.pow(u, 0.8)) * (1 + 0.12 * Math.sin(Math.PI * Math.min(1, u * 3)));
    const neckPaint = (u: number, a: number, o: Rgba): void => {
      const sn = Math.sin(a);
      this.scalePaint(u * 0.6 + 0.0, a, o, obsidian, ember, hot, sstep(0.0, -0.9, sn) * 0.9);
    };
    this.neck = new FlexTube(this.neckSp, { i0: 0, i1: 8, radial: 12, rx: nr, ry: nr, paint: neckPaint }, emberSkin);
    this.group.add(this.neck.mesh);
    // spikes down the neck
    const finM = this.flat(shade(obsidian, 1.3), 0.4, 0.25);
    void finM;
    const crestM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.2, side: THREE.DoubleSide });
    this.flashMats.push(crestM);
    const NS = 17;
    const neckFin = new FlexFin(
      this.neckSp,
      {
        f0: 0.5,
        f1: 7.2,
        stations: NS,
        side: 0,
        base: (u) => nr(0.05 + u * 0.9) * 0.9,
        height: (u) => (Math.round(u * (NS - 1)) % 2 === 1 ? 0.13 * (1 - 0.45 * u) : 0.01),
        rake: () => -0.05,
        colorRoot: shade(obsidian, 1.4),
        colorTip: ember,
        alphaRoot: 1,
        alphaTip: 1,
      },
      crestM
    );
    this.group.add(neckFin.mesh);
    this.fins.push(neckFin);

    // ---- tail ----
    const tr = (u: number): number => lerp(0.16, 0.012, Math.pow(u, 0.82));
    this.tail = new FlexTube(
      this.spine,
      {
        i0: 0,
        i1: 12,
        radial: 12,
        rx: tr,
        ry: tr,
        paint: (u, a, o) => this.scalePaint(0.5 + u * 0.5, a, o, obsidian, ember, hot, sstep(0.0, -0.9, Math.sin(a)) * 0.9 * (1 - u * 0.4)),
      },
      emberSkin
    );
    this.group.add(this.tail.mesh);
    const NT = 25;
    const tailFin = new FlexFin(
      this.spine,
      {
        f0: 0.4,
        f1: 10.2,
        stations: NT,
        side: 0,
        base: (u) => tr(u * 0.85) * 0.9,
        height: (u) => (Math.round(u * (NT - 1)) % 2 === 1 ? 0.11 * (1 - 0.7 * u) : 0.008),
        rake: () => -0.06,
        colorRoot: shade(obsidian, 1.4),
        colorTip: ember,
        alphaRoot: 1,
        alphaTip: 1,
      },
      crestM
    );
    this.group.add(tailFin.mesh);
    this.fins.push(tailFin);
    // the spade at the end of the tail: two swept leaf lobes of glowing ember
    const spadeM = this.veil(glow, 0.9);
    const mkSpade = (side: number, k: number): void => {
      const f = new FlexFin(
        this.spine,
        {
          f0: 9.6,
          f1: 12.2,
          stations: 7,
          side,
          base: () => 0.012,
          height: (u) => k * (0.04 + Math.sin(Math.PI * (0.05 + 0.95 * u)) * 0.96),
          rake: (u) => 0.05 + 0.3 * u,
          colorRoot: ember,
          colorTip: hot,
          alphaRoot: 0.95,
          alphaTip: 0.7,
        },
        spadeM
      );
      f.mesh.renderOrder = 4;
      this.group.add(f.mesh);
      this.fins.push(f);
    };
    mkSpade(0, 0.2);
    mkSpade(-2, 0.2);

    // ---- head ----
    this.buildHead(obsidian, ember, glow, hot);
    this.mouthGlow = this.ell(this.head, this.glowMat(new THREE.Color(1.0, 0.5, 0.12), 1.3), [0, -0.035, 0.2], [0.05, 0.001, 0.14]);

    // ---- legs ----
    const legM = this.flat(shade(obsidian, 1.1), 0.5, 0.2);
    const clawM = this.flat(0xe9dcc2, 0.35, 0.1);
    for (const front of [true, false]) {
      for (const side of [1, -1] as const) {
        this.legs.push(this.buildLeg(front, side, legM, clawM));
      }
    }
    // ---- wings ----
    for (const side of [1, -1] as const) this.wings.push(this.buildWing(side, obsidian, ember, hot));
    this.edgeN = 15;
    this.pose(REST);
  }

  // ---------------------------------------------------------------------------------------------------------------
  /** scale pattern + glow mask shared by the torso, neck and tail (belly scutes glow, a few ember cracks run down the flanks) */
  private scalePaint(v: number, a: number, o: Rgba, top: THREE.Color, ember: THREE.Color, hot: THREE.Color, belly: number): void {
    const sn = Math.sin(a);
    const sc = 0.82 + 0.18 * Math.sin(v * 160) * Math.sin(a * 16);
    _col.copy(top).multiplyScalar(sc * (0.8 + 0.4 * c01(sn * 0.5 + 0.5)));
    // glowing cracks on the flanks
    const crack = Math.sin(v * 38 + Math.cos(a * 3) * 1.3) * Math.sin(v * 17 - a * 2) > 0.9 ? 0.85 : 0;
    let glowMask = crack * (1 - belly);
    if (crack) _col.lerp(hot, crack * 0.8);
    // belly scutes
    if (belly > 0) {
      const plate = 0.5 + 0.5 * Math.sin(v * 210);
      _col.lerp(ember, belly * 0.85);
      _col.multiplyScalar(1 - 0.2 * (1 - plate) * belly);
      glowMask = Math.max(glowMask, belly * (0.25 + 0.55 * plate));
    }
    o.r = _col.r;
    o.g = _col.g;
    o.b = _col.b;
    o.a = glowMask;
  }

  private paintTorso(geo: THREE.BufferGeometry, top: THREE.Color, ember: THREE.Color, hot: THREE.Color): void {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const nor = geo.attributes.normal as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 4);
    const o: Rgba = { r: 0, g: 0, b: 0, a: 0 };
    for (let i = 0; i < pos.count; i++) {
      const ny = nor.getY(i);
      const a = Math.atan2(ny, nor.getX(i));
      this.scalePaint(pos.getZ(i) * 0.9 + 0.5, a, o, top, ember, hot, sstep(0.1, 0.75, -ny));
      col[i * 4] = o.r;
      col[i * 4 + 1] = o.g;
      col[i * 4 + 2] = o.b;
      col[i * 4 + 3] = o.a;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
  }

  private buildHead(obsidian: THREE.Color, ember: THREE.Color, glow: THREE.Color, hot: THREE.Color): void {
    const skull = this.flat(shade(obsidian, 1.15), 0.42, 0.22);
    const dark = this.flat(shade(obsidian, 0.7), 0.5, 0.15);
    const hornM = this.flat(tint(obsidian, 0x8a6a5a, 0.3), 0.4, 0.3);
    const toothM = this.flat(0xf2e8d2, 0.35, 0.05);
    const eyeM = this.glowMat(glow, 1.7);
    const H = this.head;
    this.ell(H, skull, [0, 0.02, 0.08], [0.125, 0.105, 0.18]);
    this.ell(H, skull, [0, -0.012, 0.28], [0.078, 0.062, 0.18]);
    this.ell(H, dark, [0, -0.006, 0.43], [0.062, 0.05, 0.07]);
    this.ell(H, this.flat(shade(obsidian, 0.6), 0.5, 0.1), [0, 0.03, 0.46], [0.03, 0.022, 0.03]);
    for (const sd of [1, -1]) {
      this.ell(H, dark, [sd * 0.08, 0.075, 0.17], [0.055, 0.03, 0.1], [0, sd * 0.25, sd * -0.35]); // brow
      this.ell(H, eyeM, [sd * 0.092, 0.05, 0.165], [0.03, 0.036, 0.03]);
      this.ell(H, this.flat(0x0a0405, 0.3, 0), [sd * 0.112, 0.052, 0.168], [0.008, 0.03, 0.014]);
      // nostrils
      this.ell(H, this.glowMat(hot, 1.4), [sd * 0.026, 0.026, 0.495], [0.011, 0.011, 0.011]);
      // swept-back horn
      const horn = taperedTube(
        [new THREE.Vector3(sd * 0.06, 0.08, 0.02), new THREE.Vector3(sd * 0.115, 0.18, -0.13), new THREE.Vector3(sd * 0.15, 0.25, -0.34), new THREE.Vector3(sd * 0.135, 0.23, -0.56)],
        [0.036, 0.029, 0.017, 0.004],
        { radial: 8, tubular: 16 }
      );
      this.mesh(H, horn, hornM, [0, 0, 0], 1, [0, 0, 0], false);
      const tip = this.ell(H, this.glowMat(hot, 1.5), [sd * 0.135, 0.23, -0.56], [0.012, 0.012, 0.02]);
      this.hornTips.push(tip);
      // cheek spikes
      for (let k = 0; k < 2; k++) {
        const sp = new THREE.Mesh(crystalGeometry(0.1 - k * 0.03, 0.022, 4), hornM);
        sp.position.set(sd * 0.1, -0.03 - k * 0.012, 0.0 - k * 0.07);
        sp.rotation.set(Math.PI / 2 + 0.2, 0, sd * -1.0);
        H.add(sp);
      }
      // upper fangs
      for (let k = 0; k < 4; k++) {
        const t = new THREE.Mesh(crystalGeometry(0.05 - k * 0.006, 0.011, 4), toothM);
        t.position.set(sd * (0.06 - k * 0.006), -0.065, 0.16 + k * 0.07);
        t.rotation.x = Math.PI;
        H.add(t);
      }
    }
    // a crest of three spikes on the back of the skull
    for (let k = -1; k <= 1; k++) {
      const sp = new THREE.Mesh(crystalGeometry(0.12 - Math.abs(k) * 0.03, 0.026, 4), hornM);
      sp.position.set(k * 0.045, 0.1, -0.06);
      sp.rotation.set(-0.9, 0, -k * 0.25);
      H.add(sp);
    }
    // jaw
    this.jaw.position.set(0, -0.05, 0.1);
    this.ell(this.jaw, skull, [0, -0.012, 0.17], [0.066, 0.032, 0.18]);
    for (const sd of [1, -1]) {
      for (let k = 0; k < 3; k++) {
        const t = new THREE.Mesh(crystalGeometry(0.04 - k * 0.006, 0.01, 4), toothM);
        t.position.set(sd * (0.05 - k * 0.005), 0.016, 0.1 + k * 0.08);
        this.jaw.add(t);
      }
    }
  }

  private buildLeg(front: boolean, side: 1 | -1, legM: THREE.Material, clawM: THREE.Material): Leg {
    const upper = new THREE.Group();
    upper.position.set(side * 0.17, front ? -0.08 : -0.04, front ? 0.3 : -0.34);
    this.mesh(upper, limbGeometry(0.3, 0.085, 0.052, { bulge: 1.2, bulgeAt: 0.7 }), legM);
    const lower = new THREE.Group();
    lower.position.set(0, -0.3, 0);
    this.mesh(lower, limbGeometry(0.3, 0.052, 0.034, { bulge: 1.1, bulgeAt: 0.6 }), legM);
    const foot = new THREE.Group();
    foot.position.set(0, -0.3, 0);
    this.ell(foot, legM, [0, -0.01, 0.03], [0.045, 0.03, 0.07]);
    for (let k = -1; k <= 1; k++) {
      const cl = new THREE.Mesh(crystalGeometry(0.1, 0.017, 4), clawM);
      cl.position.set(k * 0.03, -0.02, 0.09);
      cl.rotation.set(Math.PI / 2 + 0.7, 0, k * 0.2);
      foot.add(cl);
    }
    lower.add(foot);
    upper.add(lower);
    this.group.add(upper);
    return { upper, lower, foot, front, side };
  }

  private buildWing(side: 1 | -1, obsidian: THREE.Color, ember: THREE.Color, hot: THREE.Color): Wing {
    const root = new THREE.Group();
    root.position.set(side * 0.19, 0.2, 0.25);
    root.scale.x = side; // the left wing is the right one mirrored: every rotation below is shared
    const boneM = this.flat(shade(obsidian, 1.2), 0.45, 0.25);
    const clawM = this.flat(0xe3d3b8, 0.35, 0.1);
    const bone = (len: number, r0: number, r1: number, parent: THREE.Object3D): void => {
      const g = limbGeometry(len, r0, r1, { bulge: 1.12, bulgeAt: 0.6 });
      g.rotateZ(Math.PI / 2); // along +X
      this.mesh(parent, g, boneM, [0, 0, 0], 1, [0, 0, 0], false);
    };
    const arm = new THREE.Group();
    root.add(arm);
    this.ell(arm, boneM, [0, 0, 0], [0.085, 0.085, 0.085]);
    bone(ARM_LEN, 0.07, 0.048, arm);
    const fore = new THREE.Group();
    fore.position.set(ARM_LEN, 0, 0);
    arm.add(fore);
    this.ell(fore, boneM, [0, 0, 0], [0.05, 0.05, 0.05]);
    bone(FORE_LEN, 0.046, 0.032, fore);
    const hand = new THREE.Group();
    hand.position.set(FORE_LEN, 0, 0);
    fore.add(hand);
    this.ell(hand, boneM, [0, 0, 0], [0.045, 0.045, 0.045]);
    // thumb claw
    const th = new THREE.Mesh(crystalGeometry(0.16, 0.026, 4), clawM);
    th.position.set(0.02, 0.02, 0.03);
    th.rotation.set(Math.PI / 2 + 0.15, 0, -0.5);
    hand.add(th);
    const fingers: THREE.Group[] = [];
    const tips: THREE.Object3D[] = [];
    for (let k = 0; k < 4; k++) {
      const f = new THREE.Group();
      const g = limbGeometry(FINGER_LEN[k], 0.026 - k * 0.002, 0.006, { bulge: 1.05 });
      g.rotateZ(Math.PI / 2);
      this.mesh(f, g, boneM, [0, 0, 0], 1, [0, 0, 0], false);
      const claw = new THREE.Mesh(crystalGeometry(0.07, 0.012, 4), clawM);
      claw.position.set(FINGER_LEN[k], 0, 0);
      claw.rotation.z = -Math.PI / 2;
      f.add(claw);
      const tip = new THREE.Object3D();
      tip.position.set(FINGER_LEN[k], 0, 0);
      f.add(tip);
      hand.add(f);
      fingers.push(f);
      tips.push(tip);
    }
    this.group.add(root);
    // membrane: a fan from the wrist over [T1 .. T4, R (hip), S0 (shoulder front), E (elbow)] with scalloped edges
    const edgeN = 15;
    const rows = ROWS;
    const pos = new Float32Array(edgeN * (rows + 1) * 3);
    const col = new Float32Array(edgeN * (rows + 1) * 4);
    // edge order: T1, m12, T2, m23, T3, m34, T4, m4R_a, m4R_b, R, S0, S1, E ... (15 entries incl. mids); finger lines are darker
    const dark = shade(obsidian, 0.9);
    const rootC = shade(obsidian, 1.1).lerp(ember, 0.18);
    const mid = ember.clone();
    const edgeC = hot.clone();
    const isFinger = [1, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let j = 0; j < edgeN; j++) {
      for (let i = 0; i <= rows; i++) {
        const t = i / rows;
        const o = (j * (rows + 1) + i) * 4;
        _col.copy(rootC).lerp(mid, sstep(0.05, 0.7, t)).lerp(edgeC, sstep(0.78, 1.0, t) * 0.5);
        if (isFinger[j]) _col.lerp(dark, 0.55 * sstep(0.1, 0.4, t));
        col[o] = _col.r;
        col[o + 1] = _col.g;
        col[o + 2] = _col.b;
        col[o + 3] = 0.97 - 0.12 * t * (isFinger[j] ? 0 : 1);
      }
    }
    const idx: number[] = [];
    for (let j = 0; j < edgeN - 1; j++) {
      for (let i = 0; i < rows; i++) {
        const a = j * (rows + 1) + i;
        const b = (j + 1) * (rows + 1) + i;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    geo.setIndex(idx);
    const memM = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, roughness: 0.6, metalness: 0, emissive: ember, emissiveIntensity: 0.38, depthWrite: true });
    const mesh = new THREE.Mesh(geo, memM);
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    this.group.add(mesh);
    return { side, root, arm, fore, hand, fingers, tips, elbow: fore, wrist: hand, mesh, pos, geo };
  }

  // ---------------------------------------------------------------------------------------------------------------
  /** joint position in the group's local space */
  private jp(o: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 {
    return out.setFromMatrixPosition(o.matrixWorld).applyMatrix4(_inv);
  }

  private skinWing(w: Wing, billow: number, sag: number): void {
    const T: THREE.Vector3[] = w.tips.map((t) => this.jp(t, new THREE.Vector3()));
    const W = this.jp(w.wrist, new THREE.Vector3());
    const E = this.jp(w.elbow, new THREE.Vector3());
    const S0 = new THREE.Vector3(w.side * 0.14, 0.26, 0.36);
    const S1 = new THREE.Vector3(w.side * 0.15, 0.2, 0.2);
    const R = new THREE.Vector3(w.side * 0.17, 0.05, -0.4);
    const mid = (a: THREE.Vector3, b: THREE.Vector3, k: number): THREE.Vector3 => new THREE.Vector3().lerpVectors(a, b, k).lerp(W, sag);
    const R2 = new THREE.Vector3().lerpVectors(T[3], R, 0.33).lerp(W, sag * 0.8);
    const R3 = new THREE.Vector3().lerpVectors(T[3], R, 0.66).lerp(W, sag * 0.7);
    const edge: THREE.Vector3[] = [T[0], mid(T[0], T[1], 0.5), T[1], mid(T[1], T[2], 0.5), T[2], mid(T[2], T[3], 0.5), T[3], R2, R3, R, S0, S1, E, E, E];
    const N = new THREE.Vector3().crossVectors(_d.subVectors(T[0], W), _q.subVectors(T[3], W)).normalize().multiplyScalar(w.side);
    const pos = w.pos;
    const rows = ROWS;
    for (let j = 0; j < this.edgeN; j++) {
      const P = edge[j];
      for (let i = 0; i <= rows; i++) {
        const t = i / rows;
        const bil = billow * Math.sin(Math.PI * t) * (j > 10 ? 0.4 : 1) * (0.5 + 0.5 * Math.sin(j * 1.3));
        const o = (j * (rows + 1) + i) * 3;
        pos[o] = W.x + (P.x - W.x) * t + N.x * bil;
        pos[o + 1] = W.y + (P.y - W.y) * t + N.y * bil;
        pos[o + 2] = W.z + (P.z - W.z) * t + N.z * bil;
      }
    }
    (w.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    w.geo.computeVertexNormals();
  }

  // ---------------------------------------------------------------------------------------------------------------
  protected pose(c: SoftCtx): void {
    const dw = c.dead;
    const sp = this.spine;
    const hz = lerp(1.2, 1.85, clamp(c.spd, 0, 1)) * (1 + c.combat * 0.1) * (1 + 0.5 * c.flare) * (1 - dw);
    this.phase += c.dt * hz * TAU;
    const f = this.phase;
    const s = Math.sin(f);
    const up = Math.max(0, Math.cos(f));
    const t = c.t;

    // ---- wings ----
    const spd = clamp(c.spd, 0, 1);
    let amp = lerp(0.66, 0.5, spd) * (1 - 0.28 * c.combat);
    let raise = lerp(0.2, 0.06, spd) + 0.12 * c.combat;
    const fold = lerp(1.0, 0.8, spd) * (1 + 0.25 * c.combat);
    const glide = c.strike * 0.9 + c.slam * 0.4;
    const spread = c.roar * 1.0 + c.flare * 0.6 + c.wind * 0.5;
    amp = lerp(amp, 0.2, glide) * (1 - 0.6 * spread) * (1 - dw) + 0.55 * c.hurt * Math.sin(t * 24);
    raise += 0.75 * spread - 0.35 * glide;
    for (const w of this.wings) {
      const lag = w.side === 1 ? 0 : 0.05;
      const sL = Math.sin(f + lag);
      const upL = Math.max(0, Math.cos(f + lag));
      const arm = lerp(raise + amp * sL, -0.95, dw);
      w.arm.rotation.set(0.12 * sL - 0.1 * spread, 0.12 + 0.2 * upL * (1 - spread) + glide * 0.85 + 0.15 * c.wind, arm);
      w.fore.rotation.set(0, 0.06 + 0.12 * upL + glide * 0.5, lerp(-0.06 + amp * 0.62 * Math.sin(f - 0.85 + lag) - fold * 0.8 * upL * (1 - spread) - glide * 0.9 - spread * 0.1, -0.3, dw));
      w.hand.rotation.set(0, 0.05 + 0.1 * upL + glide * 0.4, lerp(-0.1 + amp * 0.85 * Math.sin(f - 1.7 + lag) - fold * 0.75 * upL * (1 - spread) - glide * 0.5 + spread * 0.08, -0.35, dw));
      for (let k = 0; k < 4; k++) {
        const open = 0.62 + 0.4 * (1 - upL) * (1 - glide * 0.7) + spread * 0.25 - 0.35 * glide;
        w.fingers[k].rotation.set(0, FINGER_FAN[k] * open + 0.1 * glide, lerp(-0.1 * k * (1 - upL * 0.5) + 0.12 * Math.sin(f - 2.1 - k * 0.3 + lag) * amp - 0.15 * (1 - spread) * upL, -0.25 * k, dw));
      }
    }

    // ---- tail: a lagging whip; the spade follows ----
    const A = (0.12 + 0.06 * spd) * (1 - dw * 0.8);
    for (let i = 0; i <= sp.n; i++) {
      const u = i / sp.n;
      const w = Math.pow(u, 1.2);
      let x = A * Math.sin(f * 0.5 - u * 2.7) * w * 1.4 - c.bank * 0.6 * u * u;
      x += c.slam * 0.75 * Math.sin(u * 3.2) * (u > 0 ? 1 : 0) + c.hurt * 0.3 * Math.sin(u * 8 + t * 22) * u + c.strike * 0.12 * Math.sin(u * 5) * u;
      const y = -0.06 * u + 0.18 * u * u * (0.25 + 0.75 * c.roar + 0.5 * c.wind) + 0.07 * Math.sin(f - u * 2.3 - 0.4) * u * (1 - dw) - c.pitch * 0.7 * u * 0.4 - dw * 0.14 * u;
      sp.pts[i].set(x, 0.02 + y, -0.5 - u * 1.55 + 0.25 * c.strike * u);
      sp.roll[i] = 0;
    }
    sp.solve();
    this.tail.update();

    // ---- neck + head: blend of the rest, roar, wind-up, strike, slam, hurt and death poses ----
    const rest: [number, number, number, number] = [0, 0.52, 1.0, 0.08];
    const roar: [number, number, number, number] = [0, 0.9, 0.86, -0.6];
    const wind: [number, number, number, number] = [0, 0.74, 0.66, -0.25];
    const strike: [number, number, number, number] = [0, 0.3, 1.36, 0.6];
    const slam: [number, number, number, number] = [0, 0.17, 1.28, 0.78];
    const hurt: [number, number, number, number] = [0.14, 0.56, 0.8, -0.35];
    const dead: [number, number, number, number] = [0.1, 0.06, 0.95, 0.85];
    const wts = [Math.max(0, 1 - c.roar - c.wind - c.strike - c.slam - c.hurt - dw), c.roar, c.wind, c.strike, c.slam, c.hurt, dw];
    const poses = [rest, roar, wind, strike, slam, hurt, dead];
    let hx = 0;
    let hy = 0;
    let hz2 = 0;
    let hp = 0;
    let wsum = 0;
    for (let i = 0; i < poses.length; i++) {
      hx += poses[i][0] * wts[i];
      hy += poses[i][1] * wts[i];
      hz2 += poses[i][2] * wts[i];
      hp += poses[i][3] * wts[i];
      wsum += wts[i];
    }
    if (wsum > 0) {
      hx /= wsum;
      hy /= wsum;
      hz2 /= wsum;
      hp /= wsum;
    }
    const look = Math.sin(t * 0.55) * 0.22 * (1 - dw) * (1 - c.strike - c.slam) + c.bank * 0.5;
    hx += Math.sin(look) * 0.12;
    const n = this.neckSp;
    const B = new THREE.Vector3(0, 0.1, 0.5);
    const Hh = new THREE.Vector3(hx, hy, hz2);
    const C1 = new THREE.Vector3(0, 0.1 + 0.36, 0.5 + 0.12);
    const C2 = new THREE.Vector3(hx, hy - Math.sin(-hp) * 0.0 + (hp < 0 ? 0.1 : -0.12) * Math.abs(hp), hz2 - Math.cos(hp) * 0.4);
    for (let i = 0; i <= n.n; i++) {
      const u = i / n.n;
      const k = 1 - u;
      const px = k * k * k * B.x + 3 * k * k * u * C1.x + 3 * k * u * u * C2.x + u * u * u * Hh.x;
      const py = k * k * k * B.y + 3 * k * k * u * C1.y + 3 * k * u * u * C2.y + u * u * u * Hh.y;
      const pz = k * k * k * B.z + 3 * k * k * u * C1.z + 3 * k * u * u * C2.z + u * u * u * Hh.z;
      // the neck lags the body's bob and sways
      n.pts[i].set(px + 0.035 * Math.sin(f * 0.5 - u * 3) * Math.sin(Math.PI * u), py + 0.04 * Math.sin(f - 0.9 - u * 2.2) * Math.sin(Math.PI * u) * (1 - dw), pz);
    }
    n.solve();
    this.neck.update();
    for (const fn of this.fins) fn.update();
    this.head.position.copy(n.pts[n.n]);
    this.head.rotation.set(hp + 0.04 * Math.sin(f - 1.1) * (1 - dw), look + c.hurt * 0.3, -c.bank * 0.3 + c.hurt * 0.25 * Math.sin(t * 20), 'YXZ');
    // jaw
    const gape = 0.1 + 0.05 * Math.sin(t * 1.5) + 0.12 * c.combat + 0.7 * c.roar + 0.55 * c.wind + 0.6 * this.breathOpen(c) + 0.25 * c.strike + 0.5 * dw;
    this.jaw.rotation.x = gape;
    this.mouthGlow.scale.set(0.05, 0.002 + 0.07 * c01((gape - 0.25) * 2.2) * (1 - dw), 0.14);
    this.breath = this.breathOpen(c);

    // ---- legs: tucked in flight, reaching for the strike ----
    const ext = c01(c.strike * 0.95 + c.slam * 0.3 + c.flare * 0.15) * (1 - dw);
    for (const l of this.legs) {
      if (l.front) {
        l.upper.rotation.set(lerp(0.7, -0.95, ext) + dw * 0.3, 0, l.side * (0.12 + 0.1 * ext));
        l.lower.rotation.set(lerp(-1.55, -0.35, ext), 0, 0);
        l.foot.rotation.set(lerp(0.55, 1.0, ext), 0, 0);
      } else {
        l.upper.rotation.set(lerp(0.95, 0.35, ext) + 0.06 * Math.sin(f - 0.6) + dw * 0.4, 0, l.side * (0.1 + 0.08 * ext));
        l.lower.rotation.set(lerp(-1.35, -0.5, ext), 0, 0);
        l.foot.rotation.set(lerp(0.5, 0.7, ext), 0, 0);
      }
    }

    // ---- body ----
    const bob = Math.sin(f - 0.35) * 0.1 * (1 - dw) + Math.sin(t * 0.9) * 0.02;
    this.group.position.set(0, lerp(this.hoverY + bob - c.combat * 0.15 - 0.4 * c.strike + 0.18 * c.wind + 0.1 * c.roar - 0.12 * c.slam, this.lieY() + 0.1, dw), -0.2 * c.hurt + 0.35 * c.strike);
    this.group.rotation.set(lerp(c.pitch + 0.1 * Math.sin(f - 0.5) + 0.38 * c.strike - 0.22 * c.wind - 0.2 * c.roar + 0.2 * c.slam, 0.15, dw), 0, lerp(c.bank * 1.2 + c.dodge * TAU + 0.15 * c.hurt, Math.PI * 0.5, dw), 'YXZ');

    // ---- the wing membranes are re-skinned from the bones (matrices must be current first) ----
    this.group.updateWorldMatrix(true, true);
    _inv.copy(this.group.matrixWorld).invert();
    const billow = (-0.13 * Math.cos(f) * (1 - 0.7 * glide) + 0.04 + 0.06 * spread) * (1 - dw);
    const sag = 0.1 + 0.12 * (1 - up) * (1 - dw) + 0.1 * glide;
    for (const w of this.wings) this.skinWing(w, billow, sag);
    void ease;
    void seg;
  }

  /** how far the jaw is open for a fire breath (0..1) */
  private breathOpen(c: SoftCtx): number {
    if (c.kind === 'slam' || c.kind === 'gore') return ease(seg(c.u, 0.18, 0.34)) * (1 - ease(seg(c.u, 0.64, 0.82)));
    return 0;
  }

  protected onAction(k: string): void {
    this.flameT = 0;
    void k;
  }

  protected fx(c: SoftCtx): void {
    if (c.dead > 0.5) return;
    const head = this.head;
    // fire breath: a long cone of flame out of the jaw during the heavy strikes
    const heavy = c.kind === 'slam' || c.kind === 'gore';
    const breathing = heavy && c.u > 0.46 && c.u < 0.7;
    // the inhale: sparks of fire are drawn into the open jaw while it rears back
    if (heavy && c.u > 0.04 && c.u < 0.4 && Math.random() < c.dt * 90) {
      head.localToWorld(_q.set(0, -0.03, 0.46));
      head.getWorldQuaternion(_qq);
      _p.set((Math.random() - 0.5) * 1.2, (Math.random() - 0.3) * 1.0, 0.5 + Math.random() * 0.9).applyQuaternion(_qq).add(_q);
      _w.subVectors(_q, _p).multiplyScalar(2.6);
      _col.setRGB(1.6, 0.8 + Math.random() * 0.25, 0.12);
      this.spark(_p, _w, 0.32, 0.12 + Math.random() * 0.06, _col);
    }
    const roaring = c.kind === 'roar' && c.u > 0.15 && c.u < 0.7;
    if (breathing || roaring) {
      head.localToWorld(_p.set(0, -0.03, 0.46));
      head.getWorldQuaternion(_qq);
      const dir = _d.set(0, -0.12, 1).applyQuaternion(_qq).normalize();
      const n = Math.min(9, Math.ceil(c.dt * (breathing ? 170 : 55)));
      for (let k = 0; k < n; k++) {
        _w.copy(dir).multiplyScalar((breathing ? 7.5 : 2.6) * (0.7 + Math.random() * 0.6));
        _w.x += (Math.random() - 0.5) * (breathing ? 1.5 : 1.8);
        _w.y += (Math.random() - 0.3) * (breathing ? 1.2 : 1.8);
        _w.z += (Math.random() - 0.5) * 1.3;
        const r = Math.random();
        // a flame body (stays orange on a bright sky) that cools to dark ember smoke, with a bright additive core on top
        _col.setRGB(1, 0.62 + r * 0.3, 0.12 + r * 0.2);
        _q.copy(_p);
        this.puffs.emit(_q, _w, (breathing ? 0.62 : 0.8) * (0.7 + Math.random() * 0.6), (breathing ? 0.3 : 0.16) * (0.7 + Math.random() * 0.6), _col, FIRE_END);
        if (k % 2 === 0) this.spark(_q, _w, 0.4 + Math.random() * 0.3, (breathing ? 0.16 : 0.09) * (0.7 + Math.random() * 0.6), CORE);
      }
    }
    // embers fall from the wings, smoulder from the nostrils and the horns
    if (Math.random() < c.dt * (14 + c.spd * 18 + c.flare * 40)) {
      const w = this.wings[Math.random() < 0.5 ? 0 : 1];
      const k = 1 + Math.floor(Math.random() * 3);
      w.tips[k].getWorldPosition(_p);
      _w.set((Math.random() - 0.5) * 0.4, -0.2 - Math.random() * 0.5, (Math.random() - 0.5) * 0.4);
      _col.setRGB(1.5, 0.55 + Math.random() * 0.4, 0.1);
      this.spark(_p, _w, 0.9 + Math.random() * 0.8, 0.09 + Math.random() * 0.06, _col);
    }
    if (Math.random() < c.dt * 9) {
      head.localToWorld(_p.set((Math.random() < 0.5 ? 1 : -1) * 0.026, 0.026, 0.5));
      _w.set((Math.random() - 0.5) * 0.3, 0.3 + Math.random() * 0.3, 0.2 + Math.random() * 0.3);
      _col.setRGB(1, 0.6, 0.2);
      this.spark(_p, _w, 0.7, 0.07, _col);
    }
    void this.torso;
    void this.hornTips;
  }
}

void lerp;
