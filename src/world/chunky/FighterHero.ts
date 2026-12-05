// The hero: a faceted low-poly martial artist (reference image: spiky dark hair, stern face, open brown vest over a bare
// athletic chest, white wrist wraps with black fingerless gloves, brown belt with a long hanging sash, baggy grey pants gathered
// at the knee and ankle, white sock bands and black boots). A skin on the shared skeleton (RN), so RoninAnimator, the ultimate
// poses and every weapon model keep working unchanged.
import * as THREE from 'three';
import type { CharacterRig } from '../CharacterRig';
import { RN } from '../ronin/RoninModel';
import { ChunkySkin, G, coneAt, frustum, grp, lathe, mergeGeos, mesh, strips, tint } from './ChunkySkin';
import { flameWisp, glowSprite, ownFlameMat } from './ClassFx';

/** the colours the shark-era start screen saved: they must not paint a martial artist teal / olive */
const SHARK_ERA_HAIR = new Set([0x1d6f7b, 0x1f5aa0, 0x7d8d96, 0x3a8a4c, 0x1f7480]);
const SHARK_ERA_COAT = new Set([0x7d8a2e, 0x9b2c2c, 0x2f3f8f, 0xa8742a, 0x2b2f36]);
export const FIGHTER_VESTS = [0x5a463c, 0x7f1d1d, 0x14532d, 0x1e3a5f, 0x3f3f46];
export const FIGHTER_HAIRS = [0x2e211c, 0x111114, 0x7a4b2a, 0xd9a441, 0xd8dde6];

// torso (chest-local, +Y up): a V-taper, wide through the shoulders and narrow at the waist
const TORSO: [number, number][] = [
  [0.001, -0.17],
  [0.172, -0.16],
  [0.176, -0.04],
  [0.19, 0.1],
  [0.23, 0.24],
  [0.268, 0.37],
  [0.285, 0.47],
  [0.268, 0.55],
  [0.19, 0.625],
  [0.001, 0.67],
];
const T_SX = 1.2;
const T_SZ = 0.76;
function torsoR(y: number): number {
  for (let i = 0; i < TORSO.length - 1; i++) {
    const [r0, y0] = TORSO[i];
    const [r1, y1] = TORSO[i + 1];
    if (y >= y0 && y <= y1) return r0 + ((y - y0) / (y1 - y0)) * (r1 - r0);
  }
  return 0.2;
}
/** z of the torso's front surface at (x, y) (chest-local) */
function front(x: number, y: number): number {
  const r = torsoR(y);
  return r * T_SZ * 0.93 * Math.sqrt(Math.max(0, 1 - Math.pow(x / (r * T_SX), 2)));
}

const VEST: [number, number][] = [
  [0.235, -0.03],
  [0.23, 0.07],
  [0.265, 0.2],
  [0.305, 0.34],
  [0.328, 0.45],
  [0.318, 0.54],
  [0.262, 0.615],
];
const GAP = 0.5;

interface Pal {
  skin: THREE.MeshStandardMaterial;
  skinLight: THREE.MeshStandardMaterial;
  skinDark: THREE.MeshStandardMaterial;
  hair: THREE.MeshStandardMaterial;
  hairLight: THREE.MeshStandardMaterial;
  vest: THREE.MeshStandardMaterial;
  vestDark: THREE.MeshStandardMaterial;
  vestLight: THREE.MeshStandardMaterial;
  black: THREE.MeshStandardMaterial;
  wrap: THREE.MeshStandardMaterial;
  wrapDark: THREE.MeshStandardMaterial;
  belt: THREE.MeshStandardMaterial;
  beltDark: THREE.MeshStandardMaterial;
  pants: THREE.MeshStandardMaterial;
  pantsLight: THREE.MeshStandardMaterial;
  pantsDark: THREE.MeshStandardMaterial;
  boot: THREE.MeshStandardMaterial;
  white: THREE.MeshStandardMaterial;
  iris: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  saya: THREE.MeshStandardMaterial;
}

export class FighterHero extends ChunkySkin {
  readonly breathBase = { x: T_SX, y: 1, z: T_SZ };
  readonly eyeGlow = new THREE.Group();
  readonly scabbardGroup = new THREE.Group();
  protected readonly p: Pal;
  private readonly headRef: THREE.Group;
  protected readonly hairSpikes: THREE.Mesh[] = [];
  private eyeParts: { iris: THREE.MeshBasicMaterial; halos: THREE.SpriteMaterial[]; streaks: THREE.Sprite[]; halo: THREE.Sprite[]; slits: THREE.MeshBasicMaterial } | null = null;

  /** the Samurai's shadow theme (aether glow colour); null = the original brown martial artist */
  private readonly shadow: number | null;
  private readonly shadowMats: { m: THREE.MeshBasicMaterial; hot: number }[] = [];
  private readonly shadowFlame = { core: ownFlameMat(0xe0245e, 0.8), hot: ownFlameMat(0xff9ec0, 0.62) };

  constructor(rig: CharacterRig, opts: { coatColor: number; hairOrHatColor?: number; shadow?: number }) {
    super(rig, { headY: 0.83, headScale: 1.06 });
    this.shadow = opts.shadow ?? null;
    this.eyeScale = 1;
    this.headRef = rig.headGroup;
    const vest = SHARK_ERA_COAT.has(opts.coatColor) ? FIGHTER_VESTS[0] : opts.coatColor;
    const hair = opts.hairOrHatColor === undefined || SHARK_ERA_HAIR.has(opts.hairOrHatColor) ? FIGHTER_HAIRS[0] : opts.hairOrHatColor;
    const M = this.M;
    const mk = (c: number, rough = 0.78, metal = 0.03, side: THREE.Side = THREE.FrontSide): THREE.MeshStandardMaterial => M.make(c, { rough, metal, side });
    this.p = {
      skin: mk(0xd99f78, 0.7),
      skinLight: mk(0xe8b690, 0.7),
      skinDark: mk(0xb8815c, 0.75),
      hair: mk(hair, 0.62),
      hairLight: mk(tint(hair, 0.07, 0, 0), 0.6),
      vest: mk(vest, 0.82, 0.02, THREE.DoubleSide),
      vestDark: mk(tint(vest, -0.07, 0, 0), 0.84, 0.02, THREE.DoubleSide),
      vestLight: mk(tint(vest, 0.08, 0, 0), 0.8, 0.02, THREE.DoubleSide),
      black: mk(0x1c1c22, 0.55, 0.1),
      wrap: mk(0xd3d9df, 0.85),
      wrapDark: mk(0xa9b2bc, 0.88),
      belt: mk(0x7d4a33, 0.7, 0.04),
      beltDark: mk(0x57331f, 0.74),
      pants: mk(0x4b5058, 0.86, 0.02, THREE.DoubleSide),
      pantsLight: mk(0x6b727b, 0.84),
      pantsDark: mk(0x383c43, 0.88),
      boot: mk(0x47372f, 0.7, 0.06),
      white: mk(0xf2efe8, 0.4),
      iris: mk(0x2a1a12, 0.3),
      metal: mk(0xaab2bb, 0.34, 0.6),
      saya: mk(0x1b2430, 0.3, 0.2),
    };

    if (this.shadow !== null) this.shadowPalette(vest);
    this.hookArms();
    this.hookLegs();
    this.buildTorso(rig.chestGroup);
    this.buildHead(rig.headGroup);
    this.buildArms();
    this.buildPelvis();
    this.buildScabbard();
    this.buildLegs();
    if (this.shadow !== null) this.shadowTrim(this.shadow);

    // hats from the wardrobe sit on the head
    rig.headGroup.add(rig.headgearSocket);
    rig.headgearSocket.scale.setScalar(0.72);
    rig.headgearSocket.position.set(0, 0.05, -0.02);
    // body armour is modelled on a human chest: widen it to this one's
    rig.armorSocket.scale.set(1.18, 1.0, 1.12);
  }

  // ------------------------------------------------------------------------------------------------------------------
  // the shadow theme: the same martial artist in black cloth with crimson sash, violet-lit spikes and aether trim
  // ------------------------------------------------------------------------------------------------------------------
  private shadowPalette(vest: number): void {
    const M = this.M;
    const p = this.p;
    M.recolor(p.pants, 0x1b1826);
    M.recolor(p.pantsLight, 0x2b2639);
    M.recolor(p.pantsDark, 0x110f18);
    M.recolor(p.wrap, 0xa9a4c0);
    M.recolor(p.wrapDark, 0x6f6a8c);
    M.recolor(p.belt, 0x8a1238);
    M.recolor(p.beltDark, 0x4f0a24);
    M.recolor(p.boot, 0x1b1725);
    M.recolor(p.white, 0xd2c6ff);
    M.recolor(p.saya, 0x120f1c);
    M.recolor(p.metal, 0x8d86b0);
    M.recolor(p.vestLight, tint(vest, 0.1, 0.1, 0.0));
  }

  /** glowing soles + ankle rings, aether flames licking from the wraps, a lit scabbard mouth */
  private shadowTrim(glow: number): void {
    const gl = (hot = 0): THREE.MeshBasicMaterial => {
      const m = new THREE.MeshBasicMaterial({ color: glow, toneMapped: false });
      this.shadowMats.push({ m, hot });
      return m;
    };
    for (const [shin, foot] of [[this.rig.leftShin, this.leftFoot], [this.rig.rightShin, this.rightFoot]] as [THREE.Group, THREE.Group][]) {
      mesh(foot, G.box(), gl(0.15), [0, -0.077, 0.04], [0.15, 0.012, 0.34]);
      mesh(shin, G.taper(0.097, 0.097, 0.012, 7), gl(0.2), [0, -0.298, 0]);
    }
    for (const [fore, side] of [[this.rig.leftForearm, 1], [this.rig.rightForearm, -1]] as [THREE.Group, number][]) {
      mesh(fore, G.taper(0.1, 0.1, 0.012, 7), gl(0.2), [0, -0.19, 0]);
      const f = flameWisp(glow, 0.36, 3, side * 1.3, this.shadowFlame);
      f.position.set(0, -0.2, -0.02);
      f.rotation.set(0, 0, side * 0.2);
      fore.add(f);
    }
    // a lit rim on the lapels and the belt buckle gem
    const gem = mesh(this.pelvis, G.oct(), gl(0.4), [-0.02, 0.09, 0.24], [0.045, 0.045, 0.022]);
    void gem;
    const halo = glowSprite(glow, 0.2, 0.5);
    halo.position.set(-0.02, 0.09, 0.255);
    this.pelvis.add(halo);
    this.shadowMats.push({ m: halo.material as unknown as THREE.MeshBasicMaterial, hot: 0 });
    this.recolorShadow(glow);
  }

  private recolorShadow(glow: number): void {
    const c = new THREE.Color(glow);
    const white = new THREE.Color(0xffffff);
    for (const { m, hot } of this.shadowMats) m.color.copy(c).lerp(white, hot);
    this.shadowFlame.core.color.copy(c);
    this.shadowFlame.hot.color.copy(c).lerp(white, 0.5);
    // the spikes pick up the aether: tips of the lighter strands glow
    this.M.recolor(this.p.hairLight, tint(glow, -0.12, -0.1, 0));
  }

  // ------------------------------------------------------------------------------------------------------------------
  // torso: V-taper, pecs, ab plates, open brown vest with lighter lapels and a back yoke, black waist band
  // ------------------------------------------------------------------------------------------------------------------
  private buildTorso(chest: THREE.Group): void {
    const p = this.p;
    this.torsoMesh = mesh(chest, lathe(TORSO, 8), p.skin, [0, 0, 0], [T_SX, 1, T_SZ], [0, 0, 0], true);
    // pecs
    for (const sx of [-1, 1]) {
      const x = sx * 0.112;
      mesh(chest, G.sphere(8), p.skin, [x, 0.43, front(x, 0.43) - 0.025], [0.14, 0.088, 0.075], [0.16, sx * 0.06, -sx * 0.1]);
    }
    // ab plates: lighter slabs separated by darker grooves (2 x 4)
    const rows: [number, number][] = [
      [0.335, 0.078],
      [0.248, 0.078],
      [0.162, 0.072],
      [0.078, 0.068],
    ];
    for (const [y, w] of rows) {
      for (const sx of [-1, 1]) {
        const x = sx * 0.046;
        mesh(chest, G.box(), p.skinLight, [x, y, front(x, y) - 0.004], [w, 0.066, 0.034]);
      }
    }
    mesh(chest, G.box(), p.skinDark, [0, 0.21, front(0, 0.21) - 0.012], [0.008, 0.34, 0.03]); // linea alba
    // neck + trapezius slope
    mesh(chest, G.mast(0.105, 0.09, 0.2, 8), p.skin, [0, 0.55, -0.012]);
    for (const sx of [-1, 1]) mesh(chest, G.sphere(7), p.skin, [sx * 0.135, 0.612, -0.03], [0.17, 0.062, 0.11], [0, 0, -sx * 0.32]);
    // the open vest: back + sides (the chest stays bare)
    const vg = new THREE.LatheGeometry(VEST.map(([r, y]) => new THREE.Vector2(r, y)), 12, GAP, Math.PI * 2 - GAP * 2);
    const vestMesh = mesh(chest, vg, p.vest, [0, 0, 0], [T_SX, 1, T_SZ], [0, 0, 0], true);
    this.dressing.push(vestMesh);
    // lapels along the open edges
    const X = new THREE.Vector3(1, 0, 0);
    const rv = (y: number): number => {
      for (let i = 0; i < VEST.length - 1; i++) {
        const [r0, y0] = VEST[i];
        const [r1, y1] = VEST[i + 1];
        if (y >= y0 && y <= y1) return r0 + ((y - y0) / (y1 - y0)) * (r1 - r0);
      }
      return VEST[VEST.length - 1][0];
    };
    for (const sx of [-1, 1]) {
      const N = 6;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= N; i++) {
        const y = 0.0 + (0.6 * i) / N;
        const r = rv(y) + 0.004;
        pts.push(new THREE.Vector3(sx * r * T_SX * Math.sin(GAP), y, r * T_SZ * Math.cos(GAP)));
      }
      for (let i = 0; i < N; i++) {
        const mid = pts[i].clone().add(pts[i + 1]).multiplyScalar(0.5);
        const d = pts[i + 1].clone().sub(pts[i]);
        const seg = new THREE.Mesh(G.box(), p.vestLight);
        seg.scale.set(d.length() * 1.15, 0.036, 0.024);
        seg.position.copy(mid);
        seg.quaternion.setFromUnitVectors(X, d.normalize());
        chest.add(seg);
        this.dressing.push(seg);
      }
    }
    // shoulder straps of the vest + the lighter yoke across the back
    for (const sx of [-1, 1]) {
      const cap = mesh(chest, G.sphere(7), p.vest, [sx * 0.262, 0.585, -0.025], [0.15, 0.085, 0.16], [0, 0, -sx * 0.45]);
      this.dressing.push(cap);
    }
    this.dressing.push(mesh(chest, G.box(), p.vestLight, [0, 0.5, -(rv(0.5) * T_SZ) - 0.004], [0.46, 0.13, 0.02]));
    // the black band at the vest's hem
    const hem = mesh(chest, lathe([[0.262, -0.05], [0.268, -0.05], [0.268, 0.058], [0.262, 0.058]], 12), p.black, [0, 0, 0], [T_SX, 1, T_SZ]);
    hem.name = 'fighter-vest-hem';
  }

  // ------------------------------------------------------------------------------------------------------------------
  // head: angular face, strong jaw, thick angry brows, narrow eyes, spiky swept hair
  // ------------------------------------------------------------------------------------------------------------------
  private buildHead(head: THREE.Group): void {
    const p = this.p;
    const c: [number, number, number] = [0, 0.035, -0.015];
    // cranium + face wedge + jaw
    mesh(head, G.sphere(8), p.skin, c, [0.132, 0.152, 0.152], [0, 0, 0], true);
    mesh(head, frustum(0.19, 0.122, 0.13), p.skin, [0, 0.0, 0.052], [1, 1.28, 1], [0.04, 0, 0], true);
    // jaw: a wedge that narrows to a firm chin
    mesh(head, frustum(0.16, 0.066, 0.14), p.skin, [0, -0.108, 0.058], [1, 0.62, 1], [0.1, 0, 0], true);
    mesh(head, G.box(), p.skinDark, [0, -0.062, 0.135], [0.13, 0.008, 0.07], [0.1, 0, 0]);  // jaw shadow line
    // nose, mouth
    mesh(head, G.box(), p.skin, [0, -0.012, 0.185], [0.036, 0.07, 0.056], [0.36, 0, 0]);
    mesh(head, G.box(), p.skinDark, [0, -0.082, 0.184], [0.066, 0.009, 0.012]);
    // ears
    for (const sx of [-1, 1]) mesh(head, G.box(), p.skin, [sx * 0.147, 0.02, -0.02], [0.016, 0.05, 0.036], [0, 0, sx * 0.1]);
    // brows + eyes
    for (const sx of [-1, 1]) {
      mesh(head, G.box(), p.hair, [sx * 0.05, 0.08, 0.17], [0.078, 0.022, 0.03], [0.1, 0, sx * 0.32]);
      mesh(head, G.box(), p.white, [sx * 0.05, 0.045, 0.172], [0.04, 0.02, 0.012], [0, 0, sx * 0.12]);
      mesh(head, G.box(), p.iris, [sx * 0.048, 0.045, 0.179], [0.02, 0.02, 0.01]);
    }
    // hair: a scalp cap tilted back (the forehead stays clear) + swept-up spikes
    const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.62), p.hair);
    cap.scale.set(0.158, 0.168, 0.172);
    cap.position.set(0, 0.052, -0.026);
    cap.rotation.x = -0.52;
    cap.castShadow = true;
    cap.name = 'fighter-hair-cap';
    head.add(cap);
    const spikes: THREE.BufferGeometry[] = [];
    const lights: THREE.BufferGeometry[] = [];
    const C = new THREE.Vector3(0, 0.055, -0.03);
    const add = (theta: number, phi: number, len: number, r: number, up: number, fwd: number, light = false): void => {
      const n = new THREE.Vector3(Math.sin(theta) * Math.cos(phi), Math.sin(phi), Math.cos(theta) * Math.cos(phi));
      const base = C.clone().addScaledVector(n, 0.15);
      const dir = n.clone().multiplyScalar(0.55).add(new THREE.Vector3(0, up, fwd)).normalize();
      (light ? lights : spikes).push(coneAt([base.x, base.y, base.z], [dir.x, dir.y, dir.z], r, len, 4));
    };
    // front fringe, swept up and forward
    [-0.7, -0.35, 0.0, 0.35, 0.7].forEach((t, i) => add(t, 0.78, 0.19 - Math.abs(t) * 0.07 + (i % 2) * 0.03, 0.042, 0.85, 0.4, i % 2 === 0));
    // crown
    [-0.9, -0.45, 0, 0.45, 0.9].forEach((t, i) => add(t, 1.12, 0.19 - Math.abs(t) * 0.04, 0.046, 1.05, 0.05, i % 2 === 1));
    // sides and back
    [-1.3, 1.3].forEach((t) => add(t, 0.55, 0.1, 0.036, 0.45, -0.1));
    [-2.0, -2.7, 2.7, 2.0, 3.14].forEach((t) => add(t, 0.55, 0.085, 0.034, 0.3, -0.5));
    [-2.2, 0.0, 2.2].forEach((t) => add(t + 0.2, 1.0, 0.11, 0.038, 0.9, -0.45));
    const sp = mesh(head, mergeGeos(spikes), p.hair, [0, 0, 0], 1, [0, 0, 0], true);
    const sl = mesh(head, mergeGeos(lights), p.hairLight, [0, 0, 0], 1, [0, 0, 0], true);
    this.hairSpikes.push(sp, sl);
    this.buildEyeGlow(head);
  }

  // aether glow over both eyes (overdrive ultimates): hidden until setEyeGlow()
  private buildEyeGlow(head: THREE.Group): void {
    const radial = (): THREE.CanvasTexture => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d')!;
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.18, 'rgba(255,255,255,0.75)');
      gr.addColorStop(0.5, 'rgba(255,255,255,0.18)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
      return new THREE.CanvasTexture(c);
    };
    const streakTex = (): THREE.CanvasTexture => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 32;
      const g = c.getContext('2d')!;
      const gx = g.createLinearGradient(0, 0, 256, 0);
      gx.addColorStop(0, 'rgba(255,255,255,0)');
      gx.addColorStop(0.5, 'rgba(255,255,255,1)');
      gx.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gx;
      g.fillRect(0, 0, 256, 32);
      g.globalCompositeOperation = 'destination-in';
      const gy = g.createLinearGradient(0, 0, 0, 32);
      gy.addColorStop(0, 'rgba(0,0,0,0)');
      gy.addColorStop(0.5, 'rgba(0,0,0,1)');
      gy.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gy;
      g.fillRect(0, 0, 256, 32);
      return new THREE.CanvasTexture(c);
    };
    const haloTex = radial();
    const stTex = streakTex();
    const irisMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, toneMapped: false, depthWrite: false });
    const slitMat = new THREE.MeshBasicMaterial({ color: 0x05030a, transparent: true, opacity: 0, depthWrite: false });
    const halos: THREE.SpriteMaterial[] = [];
    const haloSprites: THREE.Sprite[] = [];
    const streaks: THREE.Sprite[] = [];
    for (const sx of [-1, 1]) {
      const ex = sx * 0.048;
      const shell = mesh(this.eyeGlow, G.sphere(8), irisMat, [ex, 0.045, 0.18], [0.0152, 0.0142, 0.0124]);
      shell.renderOrder = 3;
      const slit = mesh(this.eyeGlow, G.sphere(6), slitMat, [ex, 0.0452, 0.188], [0.0036, 0.0098, 0.0044]);
      slit.renderOrder = 4;
      const hm = new THREE.SpriteMaterial({ map: haloTex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const halo = new THREE.Sprite(hm);
      halo.position.set(ex, 0.045, 0.194);
      halo.scale.setScalar(0.09);
      halo.renderOrder = 5;
      this.eyeGlow.add(halo);
      halos.push(hm);
      haloSprites.push(halo);
      const sm = new THREE.SpriteMaterial({ map: stTex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const streak = new THREE.Sprite(sm);
      streak.position.set(ex, 0.045, 0.198);
      streak.scale.set(0.3, 0.02, 1);
      streak.renderOrder = 5;
      this.eyeGlow.add(streak);
      halos.push(sm);
      streaks.push(streak);
    }
    this.eyeGlow.visible = false;
    head.add(this.eyeGlow);
    this.eyeParts = { iris: irisMat, halos, streaks, halo: haloSprites, slits: slitMat };
  }

  /** k 0..1 (can exceed 1 for a flare), colour of the aether */
  public setEyeGlow(k: number, color = 0xfbbf24): void {
    const g = this.eyeParts;
    if (!g) return;
    this.eyeGlow.visible = k > 0.002;
    if (!this.eyeGlow.visible) return;
    const kk = Math.min(1.15, k);
    const c = new THREE.Color(color);
    const hot = c.clone().lerp(new THREE.Color(0xffffff), 0.22);
    g.iris.color.copy(hot).multiplyScalar(0.9 + 0.9 * kk);
    g.iris.opacity = Math.min(1, k * 1.8);
    g.halos.forEach((m, i) => {
      // even entries are the round halos, odd ones the anamorphic streaks
      m.color.copy(c).multiplyScalar(i % 2 ? 1.5 : 1.2);
      m.opacity = i % 2 ? Math.min(0.85, k * 0.9) : Math.min(0.7, k * 0.6);
    });
    for (const h of g.halo) h.scale.setScalar(0.034 + 0.034 * kk);
    for (const s of g.streaks) s.scale.set(0.08 + 0.34 * kk, 0.0035 + 0.0045 * kk, 1);
    g.slits.opacity = Math.min(1, Math.max(0, (k - 0.3) * 2.4));
  }

  /** world position between the eyes + the direction the face looks along */
  public eyeWorld(out: THREE.Vector3, dir?: THREE.Vector3): THREE.Vector3 {
    const h = this.headRef;
    h.updateWorldMatrix(true, false);
    out.set(0, 0.045, 0.18).applyMatrix4(h.matrixWorld);
    if (dir) dir.set(0, 0, 1).transformDirection(h.matrixWorld);
    return out;
  }

  public scabbardWorld(mouth: THREE.Vector3, axisToTip: THREE.Vector3): void {
    const g = this.scabbardGroup;
    g.updateWorldMatrix(true, false);
    mouth.set(0, 0, 0).applyMatrix4(g.matrixWorld);
    axisToTip.set(0, 0, -1).transformDirection(g.matrixWorld);
  }

  // ------------------------------------------------------------------------------------------------------------------
  // arms: bare and muscular, white wrapped forearms, black fingerless gloves
  // ------------------------------------------------------------------------------------------------------------------
  private buildArms(): void {
    const p = this.p;
    const { leftArm, leftForearm, rightArm, rightForearm } = this.rig;
    const one = (arm: THREE.Group, fore: THREE.Group, foreLen: number, side: 1 | -1): void => {
      mesh(arm, G.sphere(8), p.skin, [0, 0.005, 0], [0.135, 0.13, 0.128], [0, 0, 0], true);
      mesh(arm, G.taper(0.104, 0.084, RN.armL1, 7), p.skin, [0, 0, 0], 1, [0, 0, 0], true);
      mesh(arm, G.sphere(6), p.skinLight, [side * -0.02, -0.12, 0.05], [0.07, 0.1, 0.045], [0, 0, 0]); // bicep
      mesh(fore, G.sphere(7), p.skin, [0, 0, 0], 0.088);
      mesh(fore, G.taper(0.086, 0.068, foreLen, 7), p.skin, [0, 0, 0], 1, [0, 0, 0], true);
      // white wrap over most of the forearm, with darker binding rings
      mesh(fore, G.taper(0.1, 0.082, foreLen * 0.66, 7), p.wrap, [0, -foreLen * 0.12, 0], 1, [0, 0, 0], true);
      for (let k = 0; k < 3; k++) mesh(fore, G.taper(0.097 - k * 0.006, 0.097 - k * 0.006, 0.016, 7), p.wrapDark, [0, -0.1 - k * 0.07, 0], 1, [side * 0.07 * (k % 2 ? 1 : -1), k * 0.5, 0.06]);
      mesh(fore, G.taper(0.083, 0.077, 0.07, 7), p.black, [0, -foreLen + 0.055, 0]); // glove cuff
    };
    one(leftArm, leftForearm, RN.armL2L, 1);
    one(rightArm, rightForearm, RN.armL2R, -1);
    const fl = grp(this.leftHand);
    fl.scale.x = -1;
    this.buildFist(fl);
    this.buildFist(this.fist);
  }

  /** gloved fist wrapped around an axis along local Z (thumb on +Y, knuckles toward -X) */
  private buildFist(fist: THREE.Group): void {
    const p = this.p;
    mesh(fist, G.mast(0.054, 0.052, 0.112, 7), p.black, [0, 0, -0.056], 1, [Math.PI / 2, 0, 0], true);
    for (let k = 0; k < 4; k++) mesh(fist, G.sphere(5), p.skin, [-0.052, 0.0, -0.04 + k * 0.026], [0.024, 0.026, 0.021]);
    mesh(fist, G.sphere(5), p.skin, [0, 0.054, 0.02], [0.026, 0.026, 0.05]);
  }

  // ------------------------------------------------------------------------------------------------------------------
  // pelvis: grey hips, brown belt with a knot at the right hip and a long hanging sash
  // ------------------------------------------------------------------------------------------------------------------
  private buildPelvis(): void {
    const p = this.p;
    const pel = this.pelvis;
    mesh(pel, lathe([[0.001, -0.12], [0.19, -0.1], [0.225, 0.04], [0.215, 0.17], [0.001, 0.18]], 8), p.pants, [0, 0, 0], [1.12, 1, 0.92], [0, 0, 0], true);
    mesh(pel, lathe([[0.236, 0.03], [0.25, 0.04], [0.25, 0.13], [0.236, 0.14]], 10), p.belt, [0, 0, 0], [1.12, 1, 0.94], [0, 0, 0], true);
    mesh(pel, G.box(), p.beltDark, [0, 0.085, -0.225], [0.2, 0.09, 0.04]); // the back of the belt
    // the knot at the right hip + two hanging tails (they swing with the stride)
    mesh(pel, G.sphere(6), p.beltDark, [-0.2, 0.09, 0.15], [0.058, 0.058, 0.05], [0, 0.5, 0]);
    const tailA = grp(pel, [-0.205, 0.075, 0.155]);
    mesh(tailA, strips([[0, -0.2, 0, 0.075, 0.4, 0.018], [0, -0.43, 0, 0.06, 0.07, 0.018]]), p.belt, [0, 0, 0], 1, [0, 0, 0], true);
    mesh(tailA, G.box(), p.beltDark, [0, -0.46, 0.002], [0.062, 0.03, 0.02]);
    this.sash.add(tailA, [0.04, 0, 0.06], 55, 3.4, 0.8, 0.9);
    const tailB = grp(pel, [-0.185, 0.075, 0.165], [0, 0.1, 0]);
    mesh(tailB, strips([[0, -0.17, 0, 0.065, 0.34, 0.016]]), p.beltDark, [0, 0, 0], 1, [0, 0, 0], true);
    this.ropeTail.add(tailB, [0.05, 0, -0.1], 60, 3.5, 0.9, 0.9);
    // a short tie at the back
    const tailC = grp(pel, [0.02, 0.08, -0.245]);
    mesh(tailC, strips([[0, -0.13, 0, 0.07, 0.26, 0.016]]), p.belt, [0, 0, 0], 1, [0, 0, 0], true);
    this.ropeTail2.add(tailC, [-0.04, 0, 0], 65, 3.6, 0.9, 0.9);
  }

  /** the (empty) katana scabbard threaded through the belt at the left hip: the katana is drawn from it in the iaido ultimate */
  private buildScabbard(): void {
    const L = 0.98;
    const outer = this.scabbardGroup;
    outer.position.set(0.255, 0.165, 0.07);
    outer.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0.0, -0.3, -0.95).normalize());
    this.pelvis.add(outer);
    const inner = new THREE.Group();
    outer.add(inner);
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 10; i++) {
      const s = (i / 10) * L;
      pts.push(new THREE.Vector3(0, -0.04 * Math.pow(s / L, 2.0), -s));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const body = mesh(inner, new THREE.TubeGeometry(curve, 24, 0.0245, 6, false), this.p.saya, [0, 0, 0], [0.82, 1.0, 1.0], [0, 0, 0], true);
    body.receiveShadow = true;
    mesh(inner, G.mast(0.03, 0.03, 0.045, 7), this.p.metal, [0, 0, 0.03], [0.84, 1, 1], [-Math.PI / 2, 0, 0]);
    for (const s of [0.34, 0.37, 0.62, 0.65]) {
      const pt = curve.getPointAt(s / L);
      mesh(inner, new THREE.TorusGeometry(0.0255, 0.0045, 4, 8), this.p.metal, [pt.x, pt.y, pt.z], [0.84, 1.0, 1], [0, 0, 0]);
    }
    const endP = curve.getPointAt(1);
    mesh(inner, G.sphere(6), this.p.metal, [endP.x, endP.y, endP.z - 0.012], [0.024, 0.024, 0.04]);
    this.scabbardSwing.add(inner, [0, 0, 0], 120, 7.5, 0.22, 0.12);
  }

  override setScabbardVisible(on: boolean): void {
    this.scabbardGroup.visible = on;
  }

  // ------------------------------------------------------------------------------------------------------------------
  // legs: baggy grey pants (a rounded knee, gathered below it), white wrap + sock band, black boots
  // ------------------------------------------------------------------------------------------------------------------
  private buildLegs(): void {
    const p = this.p;
    const { leftLeg, leftShin, rightLeg, rightShin } = this.rig;
    const one = (leg: THREE.Group, shin: THREE.Group, foot: THREE.Group, side: 1 | -1): void => {
      mesh(leg, G.sphere(8), p.pants, [0, 0, 0], [0.165, 0.15, 0.165]);
      mesh(leg, G.taper(0.158, 0.13, RN.L1, 7), p.pants, [0, 0, 0], 1, [0, 0, 0], true);
      mesh(leg, G.taper(0.162, 0.134, RN.L1 * 0.5, 7), p.pantsLight, [side * 0.012, -RN.L1 * 0.28, 0.01], 1, [0, 0.4, 0]); // a lighter panel on the outer thigh
      // knee: a big faceted bulge, then the cloth gathers in toward the ankle
      mesh(shin, G.sphere(7), p.pantsLight, [0, 0.0, 0.015], [0.15, 0.145, 0.15], [0, 0, 0], true);
      mesh(shin, G.taper(0.128, 0.088, 0.22, 7), p.pants, [0, 0, 0], 1, [0, 0, 0], true);
      // ankle: white wrap, then the boot's sock band and shaft
      mesh(shin, G.taper(0.09, 0.086, 0.07, 7), p.wrap, [0, -0.215, 0], 1, [0.05 * side, 0.4, 0.04]);
      mesh(shin, G.taper(0.094, 0.092, 0.05, 7), p.wrapDark, [0, -0.27, 0], 1, [0, 0, 0]);
      mesh(shin, G.taper(0.092, 0.086, 0.15, 7), p.boot, [0, -0.255, 0], 1, [0, 0, 0], true);
      mesh(shin, G.taper(0.096, 0.096, 0.045, 7), p.white, [0, -0.255, 0], 1, [0, 0, 0]);
      // boot: heel block, a wedge forefoot, a dark toe cap
      mesh(foot, G.box(), p.black, [0, -0.03, -0.035], [0.15, 0.09, 0.15], [0, 0, 0], true);
      mesh(foot, frustum(0.16, 0.1, 0.21), p.black, [0, -0.035, 0.035], [1, 0.52, 1], [0.02, 0, 0], true);
      mesh(foot, G.sphere(6), p.boot, [0, -0.04, 0.235], [0.068, 0.04, 0.06]);
      mesh(foot, G.box(), p.beltDark, [0, -0.074, 0.04], [0.15, 0.014, 0.34]); // the sole
    };
    one(leftLeg, leftShin, this.leftFoot, 1);
    one(rightLeg, rightShin, this.rightFoot, -1);
  }

  // ------------------------------------------------------------------------------------------------------------------
  // customisation / equipment hooks
  // ------------------------------------------------------------------------------------------------------------------
  /** coat colour = the vest; "hair" colour = the spiky hair */
  public setCustomization(coatColor: number, hairColor: number): void {
    const M = this.M;
    const p = this.p;
    if (this.shadow !== null) {
      // shadow theme: the coat swatch tints the vest, the second swatch is the aether colour (hair stays black)
      M.recolor(p.vest, coatColor);
      M.recolor(p.vestDark, tint(coatColor, -0.04, 0, 0));
      M.recolor(p.vestLight, tint(coatColor, 0.1, 0.1, 0));
      this.recolorShadow(hairColor);
      return;
    }
    const vest = SHARK_ERA_COAT.has(coatColor) ? FIGHTER_VESTS[0] : coatColor;
    const hair = SHARK_ERA_HAIR.has(hairColor) ? FIGHTER_HAIRS[0] : hairColor;
    M.recolor(p.vest, vest);
    M.recolor(p.vestDark, tint(vest, -0.07, 0, 0));
    M.recolor(p.vestLight, tint(vest, 0.08, 0, 0));
    M.recolor(p.hair, hair);
    M.recolor(p.hairLight, tint(hair, 0.07, 0, 0));
  }

  override setHeadgearEquipped(on: boolean): void {
    for (const s of this.hairSpikes) s.visible = !on;
  }

  override setFlash(on: boolean): void {
    this.M.flash(on ? 0.5 : 0);
  }
}
