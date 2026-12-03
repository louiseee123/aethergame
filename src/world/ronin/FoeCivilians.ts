// Peaceful townsfolk: the same smooth, connected body as the foes, dressed as a marshal, smith, herbalist, ranger,
// elder, merchant or villager, plus a regional accessory set so every island's people look like they belong there.
import * as THREE from 'three';
import type { CharacterRig } from '../CharacterRig';
import { limbGeometry } from '../creature/CreatureKit';
import { clothLathe } from './RoninKit';
import type { SpringChain } from './RoninKit';

export type CivKind = 'marshal' | 'smith' | 'herbalist' | 'ranger' | 'elder' | 'merchant' | 'villager';

export interface CivStyle {
  kind: CivKind;
  /** island index 0..9: picks the regional neckwear / headwear */
  region: number;
  /** 0..3: hat / hair variation for villagers */
  variant?: number;
  shirt?: number;
  pants?: number;
  boots?: number;
  /** sash / scarf / glow colour */
  accent?: number;
  hair?: number;
}

type V3 = [number, number, number];
type Mat = THREE.Material;

export interface CivMats {
  skin: Mat;
  skinDark: Mat;
  shirt: Mat;
  pants: Mat;
  boot: Mat;
  leather: Mat;
  coat: Mat;
  coatDark: Mat;
  trim: Mat;
  steel: Mat;
  steelDark: Mat;
  glove: Mat;
  hair: Mat;
  glow: Mat;
  white: Mat;
  black: Mat;
}

export interface CivCtx {
  rig: CharacterRig;
  m: CivMats;
  pelvis: THREE.Group;
  build: number;
  female: boolean;
  breath: { x: number; y: number; z: number };
  mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: Mat, p?: V3, s?: V3 | number, r?: V3, shadow?: boolean): THREE.Mesh;
  ell(parent: THREE.Object3D, mat: Mat, p: V3, s: V3, r?: V3): THREE.Mesh;
  limb(parent: THREE.Object3D, mat: Mat, len: number, r0: number, r1: number, p?: V3, sx?: number, sz?: number): THREE.Mesh;
  panel(parent: THREE.Object3D, mat: Mat, w0: number, w1: number, len: number, bow?: number): THREE.Mesh;
  shell(mat: Mat, y0: number, y1: number, grow: number, gap?: number, sxm?: number, szm?: number): THREE.Mesh;
  std(color: number, rough?: number, metal?: number, side?: THREE.Side, flash?: boolean): THREE.MeshStandardMaterial;
  torsoR(y: number): number;
  ribbon(points: THREE.Vector3[], normals: THREE.Vector3[], width: number): THREE.BufferGeometry;
  chains: { scarf: SpringChain; rope: SpringChain; rope2: SpringChain; sash: SpringChain };
  hairQueue(len: number, r: number, mat: Mat): void;
  tailPanels(mat: Mat, len: number, count?: number, spread?: number, w0?: number, w1?: number): void;
  dressCoat(captain: boolean): void;
}

const P = Math.PI;
const TAU = Math.PI * 2;

/** default palette bits per kind (used by FoeModel.makePalette) */
export function civDefaults(c: CivStyle, female: boolean): { shirt: number; pants: number; boot: number; hair: number; skin: number; bareHands: boolean } {
  const skin = female ? 0xe3b896 : 0xd3a57e;
  switch (c.kind) {
    case 'marshal':
      return { shirt: 0xe9e4d4, pants: 0x2a2f3c, boot: 0x1d1613, hair: 0x4a2f20, skin, bareHands: false };
    case 'smith':
      return { shirt: 0xb9ab92, pants: 0x3d3228, boot: 0x2b1d14, hair: 0x3a2a1c, skin: 0xc79468, bareHands: false };
    case 'herbalist':
      return { shirt: 0xf1ead8, pants: 0x4a3f36, boot: 0x4b3424, hair: 0x6b3d22, skin: 0xe6bd9c, bareHands: true };
    case 'ranger':
      return { shirt: 0xd8cdb2, pants: 0x4a4332, boot: 0x3a2818, hair: 0x2c2018, skin: 0xcf9d74, bareHands: false };
    case 'elder':
      return { shirt: 0xeee6d2, pants: 0x4d4538, boot: 0x3b2c20, hair: 0xe3e0d8, skin: 0xd9ad8c, bareHands: true };
    case 'merchant':
      return { shirt: 0xf3e9cf, pants: 0x3c4a62, boot: 0x4a2f1c, hair: 0x241a14, skin: 0xc28a60, bareHands: true };
    default:
      return { shirt: 0xe7dcc2, pants: 0x4a4036, boot: 0x3a281a, hair: 0x4a3322, skin, bareHands: true };
  }
}

// ----------------------------------------------------------------------------------------------------------------
// shared garments
// ----------------------------------------------------------------------------------------------------------------
function gown(c: CivCtx, mat: Mat, len: number, flare: number, top = 0.06): THREE.Mesh {
  const b = c.build;
  const sk = clothLathe(
    [
      [0.19 * b, 0.05],
      [0.2 * b + flare * 0.35, -len * 0.45],
      [0.2 * b + flare, -len],
    ],
    { segments: 30, samples: 7, foldAmp: 0.025, foldFreq: 7 }
  );
  return c.mesh(c.pelvis, sk, mat, [0, top, 0], [1, 1, 0.86]);
}

function apron(c: CivCtx, mat: Mat, strap: Mat, top: number, w: number, len: number, tilt = 0.04): void {
  const chest = c.rig.chestGroup;
  const zf = (y: number): number => c.torsoR(y) * c.breath.z + 0.03;
  const bib = new THREE.Group();
  bib.position.set(0, top, zf(top));
  chest.add(bib);
  c.panel(bib, mat, w * 0.72, w, top + 0.02);
  for (const s of [-1, 1]) {
    const pts = [new THREE.Vector3(s * w * 0.34, top, zf(top)), new THREE.Vector3(s * 0.11, 0.74, 0.07), new THREE.Vector3(s * 0.1, 0.7, -0.12), new THREE.Vector3(s * 0.12, 0.3, -0.2)];
    const nrm = pts.map(() => new THREE.Vector3(0, 1, 0.2).normalize());
    c.mesh(chest, c.ribbon(pts, nrm, 0.03), strap, [0, 0, 0], 1, undefined, false);
  }
  const flap = new THREE.Group();
  flap.position.set(0, 0.08, 0.2 * c.build);
  c.pelvis.add(flap);
  c.panel(flap, mat, w, w * 1.16, len);
  c.chains.sash.add(flap, [-tilt, 0, 0], 70, 6, 1.0, 0.7);
  c.mesh(c.pelvis, new THREE.TorusGeometry(0.2 * c.build, 0.014, 6, 24), strap, [0, 0.09, 0], [1, 1, 0.76], [P / 2, 0, 0], false);
}

function beard(c: CivCtx, mat: Mat, long: number): void {
  const head = c.rig.headGroup;
  c.ell(head, mat, [0, -0.06, 0.06], [0.082, 0.07, 0.068]);
  c.ell(head, mat, [0.075, -0.02, 0.03], [0.03, 0.06, 0.06]);
  c.ell(head, mat, [-0.075, -0.02, 0.03], [0.03, 0.06, 0.06]);
  c.ell(head, mat, [0, -0.034, 0.108], [0.05, 0.014, 0.016]);
  for (let i = 0; i < Math.round(long * 3); i++) {
    const k = Math.max(0.3, 1 - i * 0.12);
    c.ell(head, mat, [0, -0.11 - i * 0.055, 0.08 + i * 0.018], [0.066 * k, 0.05, 0.05 * k]);
  }
}

function glasses(c: CivCtx, mat: Mat, y = 0.036): void {
  const head = c.rig.headGroup;
  for (const s of [-1, 1]) {
    c.mesh(head, new THREE.TorusGeometry(0.03, 0.0045, 6, 18), mat, [s * 0.04, y, 0.115], 1, undefined, false);
  }
  c.mesh(head, new THREE.CylinderGeometry(0.004, 0.004, 0.02, 5), mat, [0, y + 0.002, 0.12], 1, [0, 0, P / 2], false);
}

function bandolierOfVials(c: CivCtx, glow: Mat, strap: Mat, flip = 1): void {
  const chest = c.rig.chestGroup;
  const pts: THREE.Vector3[] = [];
  const nrm: THREE.Vector3[] = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const y = 0.56 - 0.56 * t;
    const th = THREE.MathUtils.degToRad(flip * (70 - 150 * t));
    const r = c.torsoR(y);
    pts.push(new THREE.Vector3(Math.sin(th) * r * c.breath.x * 1.08, y, Math.cos(th) * r * c.breath.z * 1.08));
    nrm.push(new THREE.Vector3(Math.sin(th), 0.1, Math.cos(th)).normalize());
  }
  c.mesh(chest, c.ribbon(pts, nrm, 0.045), strap, [0, 0, 0], 1, undefined, false);
  for (let i = 3; i < 19; i += 3) {
    const p = pts[i];
    const n = nrm[i];
    c.mesh(chest, new THREE.CylinderGeometry(0.014, 0.014, 0.06, 8), glow, [p.x + n.x * 0.026, p.y - 0.01, p.z + n.z * 0.026], 1, undefined, false);
    c.mesh(chest, new THREE.CylinderGeometry(0.007, 0.009, 0.02, 6), strap, [p.x + n.x * 0.026, p.y + 0.03, p.z + n.z * 0.026], 1, undefined, false);
  }
}

function lips(c: CivCtx): void {
  if (!c.female) return;
  c.ell(c.rig.headGroup, c.std(0xa83040, 0.5, 0, THREE.FrontSide, false), [0, -0.046, 0.104], [0.024, 0.008, 0.012]);
}

// ----------------------------------------------------------------------------------------------------------------
// outfits
// ----------------------------------------------------------------------------------------------------------------
function marshal(c: CivCtx): void {
  c.dressCoat(true);
  const m = c.m;
  const head = c.rig.headGroup;
  const chest = c.rig.chestGroup;
  const b = c.build;
  const zf = (y: number): number => c.torsoR(y) * c.breath.z + 0.03;
  // heavy cloak with a gilded edge
  const cape = new THREE.Group();
  cape.position.set(0, 0.64, -0.17 * b);
  chest.add(cape);
  c.panel(cape, m.coatDark, 0.36 * b, 0.54 * b, 1.05, 0.08).rotation.y = P;
  c.mesh(cape, new THREE.BoxGeometry(0.4 * b, 0.024, 0.02), m.trim, [0, 0, 0], 1, undefined, false);
  c.chains.rope.add(cape, [0.1, 0, 0], 38, 4.2, 1.0, 0.8);
  // service medals
  for (let i = 0; i < 3; i++) {
    c.mesh(chest, new THREE.CylinderGeometry(0.02, 0.02, 0.008, 12), m.trim, [0.1 + i * 0.045, 0.5 - i * 0.012, zf(0.5) + 0.012], 1, [P / 2, 0, 0], false);
    c.mesh(chest, new THREE.BoxGeometry(0.016, 0.03, 0.004), i === 1 ? m.white : m.coatDark, [0.1 + i * 0.045, 0.53 - i * 0.012, zf(0.5) + 0.008], 1, undefined, false);
  }
  // hair + peaked officer's cap
  c.ell(head, m.hair, [0, 0.1, -0.03], [0.108, 0.098, 0.12]);
  c.hairQueue(0.36, 0.036, m.hair);
  c.mesh(head, new THREE.CylinderGeometry(0.15, 0.128, 0.1, 26), m.coatDark, [0, 0.185, 0], [1, 1, 1.06]);
  c.mesh(head, new THREE.CylinderGeometry(0.133, 0.133, 0.032, 26), m.trim, [0, 0.145, 0], [1, 1, 1.06], undefined, false);
  c.ell(head, m.coatDark, [0, 0.235, 0], [0.15, 0.014, 0.159]);
  const visor = c.mesh(head, new THREE.CylinderGeometry(0.13, 0.13, 0.012, 20, 1, false, -P / 2, P), m.leather, [0, 0.13, 0.03], [1, 1, 1.28], [0.14, 0, 0]);
  visor.castShadow = true;
  c.mesh(head, new THREE.OctahedronGeometry(0.03, 0), m.trim, [0, 0.19, 0.162], [1, 1, 0.5], undefined, false);
  lips(c);
}

function smith(c: CivCtx, cv: CivStyle): void {
  const m = c.m;
  const head = c.rig.headGroup;
  const chest = c.rig.chestGroup;
  const b = c.build;
  // leather vest + heavy apron + tool belt
  c.shell(m.coatDark, -0.1, 0.56, 0.014, 0.5);
  apron(c, m.coat, m.leather, 0.52, 0.4, 0.72);
  const hammer = new THREE.Group();
  hammer.position.set(-0.22 * b, -0.05, 0.1);
  hammer.rotation.z = 0.15;
  c.pelvis.add(hammer);
  c.mesh(hammer, limbGeometry(0.34, 0.016, 0.016, { segs: 6 }), m.leather, [0, -0.3, 0], 1);
  c.mesh(hammer, new THREE.BoxGeometry(0.1, 0.055, 0.055), m.steelDark, [0, -0.02, 0], 1);
  const tongs = new THREE.Group();
  tongs.position.set(0.22 * b, -0.04, 0.1);
  tongs.rotation.z = -0.12;
  c.pelvis.add(tongs);
  for (const s of [-1, 1]) c.mesh(tongs, limbGeometry(0.4, 0.008, 0.01, { segs: 5 }), m.steelDark, [s * 0.008, -0.38, 0], 1, [0, 0, s * 0.03], false);
  c.mesh(c.pelvis, new THREE.BoxGeometry(0.07, 0.08, 0.05), m.leather, [0.06, 0.02, 0.19 * b], 1);
  // leather bracers + rivets
  for (const s of [-1, 1]) {
    const fore = s > 0 ? c.rig.leftForearm : c.rig.rightForearm;
    c.mesh(fore, new THREE.CylinderGeometry(0.06 * b, 0.052 * b, 0.17, 14), m.leather, [0, -0.18, 0]);
    c.mesh(fore, new THREE.TorusGeometry(0.058 * b, 0.007, 6, 14), m.steelDark, [0, -0.1, 0], 1, [P / 2, 0, 0], false);
  }
  // cropped hair, big beard, soot, forehead goggles
  c.ell(head, m.hair, [0, 0.105, -0.03], [0.106, 0.09, 0.118]);
  beard(c, m.hair, 1);
  c.ell(head, m.skinDark, [0.055, 0.0, 0.104], [0.03, 0.014, 0.01], [0, 0, 0.4]).castShadow = false;
  c.ell(head, m.skinDark, [-0.03, 0.095, 0.1], [0.04, 0.012, 0.01]).castShadow = false;
  c.mesh(head, new THREE.TorusGeometry(0.12, 0.012, 6, 24, P * 1.25), m.leather, [0, 0.115, -0.005], [1, 1, 1.05], [P / 2, 0, -P * 0.125], false);
  for (const s of [-1, 1]) {
    c.mesh(head, new THREE.TorusGeometry(0.036, 0.01, 8, 18), m.trim, [s * 0.052, 0.13, 0.112], 1, [-0.55, 0, 0], false);
    c.ell(head, m.glow, [s * 0.052, 0.13, 0.116], [0.031, 0.031, 0.008], [-0.55, 0, 0]).castShadow = false;
  }
  void cv;
  void chest;
}

function herbalist(c: CivCtx, cv: CivStyle): void {
  const m = c.m;
  const head = c.rig.headGroup;
  const chest = c.rig.chestGroup;
  const b = c.build;
  gown(c, m.coat, 0.88, 0.15);
  c.shell(m.coat, -0.1, 0.58, 0.014, 0.0);
  c.mesh(chest, new THREE.TorusGeometry(0.19 * b, 0.02, 8, 28), m.leather, [0, 0.02, 0], [1.04 * b, 1, 0.76], [P / 2, 0, 0]);
  apron(c, m.white, m.trim, 0.4, 0.3, 0.66, 0.2);
  bandolierOfVials(c, m.glow, m.leather, 1);
  // herb bundles + satchel at the hip
  c.mesh(c.pelvis, new THREE.BoxGeometry(0.1, 0.12, 0.07), m.leather, [-0.2 * b, -0.02, 0.06], 1, [0, 0.2, 0.1]);
  const greens = c.std(0x5da05a, 0.8);
  for (let i = 0; i < 4; i++) {
    c.mesh(c.pelvis, new THREE.ConeGeometry(0.02, 0.17, 6), greens, [0.2 * b + (i - 1.5) * 0.02, -0.02 - Math.abs(i - 1.5) * 0.015, 0.1], 1, [P, 0, (i - 1.5) * 0.18], false);
  }
  // kerchief, braid, round spectacles
  c.ell(head, m.hair, [0, 0.1, -0.03], [0.108, 0.098, 0.12]);
  c.ell(head, m.hair, [0, 0.118, 0.07], [0.09, 0.045, 0.05]);
  const cap = c.mesh(head, new THREE.SphereGeometry(0.126, 22, 14, 0, TAU, 0, P * 0.47), m.trim, [0, 0.082, -0.034], [1.0, 1.0, 1.12], [-0.34, 0, 0]);
  cap.castShadow = true;
  c.mesh(head, new THREE.TorusGeometry(0.118, 0.012, 8, 24), m.trim, [0, 0.12, -0.03], [1, 1, 1.07], [P / 2 - 0.34, 0, 0], false);
  c.ell(head, m.trim, [0.0, 0.07, -0.14], [0.04, 0.034, 0.03]);
  for (const s of [-1, 1]) {
    const tl = new THREE.Group();
    tl.position.set(s * 0.012, 0.06, -0.15);
    head.add(tl);
    c.panel(tl, m.trim, 0.03, 0.05, 0.2, 0.01).rotation.y = P + s * 0.3;
    c.chains.scarf.add(tl, [0.3, 0, s * 0.2], 55, 5, 1.1, 0.9);
  }
  c.hairQueue(0.5, 0.04, m.hair);
  glasses(c, m.trim);
  lips(c);
  void cv;
}

function ranger(c: CivCtx): void {
  const m = c.m;
  const head = c.rig.headGroup;
  const chest = c.rig.chestGroup;
  const b = c.build;
  const zf = (y: number): number => c.torsoR(y) * c.breath.z + 0.03;
  c.shell(m.coat, -0.1, 0.6, 0.016, 0.34);
  c.shell(m.coatDark, 0.48, 0.62, 0.024, 0.6);
  // crossing straps + quiver full of fletched arrows
  const q = new THREE.Group();
  q.position.set(-0.1, 0.34, -0.24);
  q.rotation.set(0.0, 0.0, 0.28);
  chest.add(q);
  c.mesh(q, new THREE.CylinderGeometry(0.062, 0.05, 0.5, 12), m.leather, [0, 0, 0], 1);
  c.mesh(q, new THREE.TorusGeometry(0.06, 0.01, 6, 14), m.trim, [0, 0.24, 0], 1, [P / 2, 0, 0], false);
  const fl = c.std(0xe8e2d0, 0.7);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    c.mesh(q, new THREE.CylinderGeometry(0.004, 0.004, 0.22, 4), m.leather, [Math.cos(a) * 0.026, 0.35, Math.sin(a) * 0.026], 1, [Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12], false);
    c.mesh(q, new THREE.ConeGeometry(0.016, 0.07, 4), i % 2 ? fl : m.glow, [Math.cos(a) * 0.03, 0.44, Math.sin(a) * 0.03], 1, [0, 0, 0], false);
  }
  const pts: THREE.Vector3[] = [];
  const nrm: THREE.Vector3[] = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const y = 0.58 - 0.58 * t;
    const th = THREE.MathUtils.degToRad(-70 + 150 * t);
    const r = c.torsoR(y);
    pts.push(new THREE.Vector3(Math.sin(th) * r * c.breath.x * 1.07, y, Math.cos(th) * r * c.breath.z * 1.07));
    nrm.push(new THREE.Vector3(Math.sin(th), 0.1, Math.cos(th)).normalize());
  }
  c.mesh(chest, c.ribbon(pts, nrm, 0.05), m.leather, [0, 0, 0], 1, undefined, false);
  // fur-lined collar
  const fur = c.std(0xd9d3c4, 0.95);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * TAU;
    c.ell(chest, fur, [Math.sin(a) * 0.14 * b, 0.69, Math.cos(a) * 0.1 - 0.01], [0.06, 0.045, 0.055]);
  }
  // bracers, belt pouches, coiled lasso
  for (const s of [-1, 1]) {
    const fore = s > 0 ? c.rig.leftForearm : c.rig.rightForearm;
    c.mesh(fore, new THREE.CylinderGeometry(0.058 * b, 0.05 * b, 0.15, 14), m.leather, [0, -0.17, 0]);
    c.mesh(c.pelvis, new THREE.BoxGeometry(0.075, 0.1, 0.06), m.leather, [s * 0.19 * b, 0.0, 0.07]);
  }
  c.mesh(c.pelvis, new THREE.TorusGeometry(0.075, 0.016, 6, 16), c.std(0xb89a62, 0.9), [0.17 * b, -0.04, -0.1], 1, [0.2, 0.3, 0.2]);
  c.tailPanels(m.coatDark, 0.5, 2, 0.1, 0.18, 0.26);
  // wide-brim hat with a feather, scarf, tousled hair
  c.ell(head, m.hair, [0, 0.1, -0.03], [0.108, 0.098, 0.12]);
  c.ell(head, m.hair, [0, 0.03, -0.1], [0.085, 0.06, 0.04]);
  c.ell(head, m.hair, [0, -0.034, 0.108], [0.04, 0.009, 0.012]);
  const brim = c.mesh(head, new THREE.CylinderGeometry(0.235, 0.24, 0.016, 28), m.leather, [0, 0.168, 0], [1, 1, 1.05]);
  brim.castShadow = true;
  c.mesh(head, new THREE.CylinderGeometry(0.128, 0.142, 0.13, 24), m.leather, [0, 0.235, 0], [1, 1, 1.06]);
  c.ell(head, m.leather, [0, 0.3, 0], [0.128, 0.03, 0.136]);
  c.mesh(head, new THREE.CylinderGeometry(0.144, 0.144, 0.034, 24), m.trim, [0, 0.19, 0], [1, 1, 1.06], undefined, false);
  const fth = new THREE.Group();
  fth.position.set(0.13, 0.2, 0.03);
  head.add(fth);
  const sh = new THREE.Shape();
  sh.moveTo(0, 0);
  sh.quadraticCurveTo(0.05, 0.12, -0.1, 0.3);
  sh.quadraticCurveTo(-0.02, 0.12, -0.02, 0);
  c.mesh(fth, new THREE.ShapeGeometry(sh, 8), m.glow, [0, 0, 0], 1, [-0.15, 0.4, 0.3], false);
  c.chains.scarf.add(fth, [0, 0, 0], 50, 4, 0.5, 0.6);
  // companion hawk on the shoulder
  const bird = new THREE.Group();
  bird.position.set(-0.3 * b, 0.7, 0.01);
  bird.rotation.y = 0.5;
  chest.add(bird);
  const brown = c.std(0x7a5232, 0.8);
  const cream = c.std(0xf0e6d0, 0.8);
  c.ell(bird, brown, [0, 0.07, 0], [0.05, 0.062, 0.1], [0.5, 0, 0]);
  c.ell(bird, cream, [0, 0.062, 0.03], [0.04, 0.05, 0.07], [0.5, 0, 0]);
  c.ell(bird, brown, [0, 0.14, 0.07], [0.035, 0.035, 0.04]);
  c.mesh(bird, new THREE.ConeGeometry(0.012, 0.035, 6), c.std(0xe4b43c, 0.5), [0, 0.135, 0.11], 1, [P / 2, 0, 0], false);
  for (const s of [-1, 1]) {
    c.ell(bird, brown, [s * 0.05, 0.075, -0.01], [0.015, 0.05, 0.1], [0.5, 0, s * 0.12]);
    c.ell(bird, m.black, [s * 0.017, 0.148, 0.095], [0.006, 0.006, 0.006]).castShadow = false;
  }
  c.mesh(bird, new THREE.BoxGeometry(0.06, 0.012, 0.12), brown, [0, 0.02, -0.12], 1, [-0.4, 0, 0], false);
  void zf;
  void head;
}

function elder(c: CivCtx): void {
  const m = c.m;
  const head = c.rig.headGroup;
  const chest = c.rig.chestGroup;
  const b = c.build;
  gown(c, m.coat, 0.9, 0.11);
  c.shell(m.coat, -0.1, 0.6, 0.016, 0.0);
  // shawl, high collar, sash with tassels
  c.mesh(chest, new THREE.SphereGeometry(1, 22, 12, 0, TAU, 0, P * 0.5), m.coatDark, [0, 0.6, -0.02], [0.25 * b, 0.075, 0.19 * b]).castShadow = true;
  c.mesh(chest, new THREE.TorusGeometry(0.2 * b, 0.016, 6, 26), m.trim, [0, 0.6, -0.01], [1, 1, 0.78], [P / 2, 0, 0], false);
  c.mesh(chest, new THREE.TorusGeometry(0.1, 0.03, 8, 20), m.coatDark, [0, 0.76, 0], [1, 1, 0.9], [P / 2, 0, 0]);
  c.mesh(c.pelvis, new THREE.TorusGeometry(0.2 * b, 0.034, 8, 28), m.trim, [0, 0.09, 0], [1, 1, 0.78], [P / 2, 0, 0]);
  const tas = new THREE.Group();
  tas.position.set(0.1 * b, 0.08, 0.17 * b);
  c.pelvis.add(tas);
  c.panel(tas, m.trim, 0.04, 0.06, 0.5, 0.02);
  c.chains.sash.add(tas, [-0.03, 0, 0], 60, 5, 1.0, 0.8);
  // long white beard, bushy brows, wire spectacles, wispy side hair
  beard(c, m.hair, 2);
  for (const s of [-1, 1]) {
    c.ell(head, m.hair, [s * 0.04, 0.066, 0.104], [0.036, 0.012, 0.016], [0, 0, -s * 0.35]);
    c.ell(head, m.hair, [s * 0.098, 0.02, -0.035], [0.018, 0.04, 0.06]);
  }
  c.ell(head, m.hair, [0, 0.03, -0.1], [0.09, 0.05, 0.04]);
  glasses(c, m.steelDark);
}

function merchant(c: CivCtx, cv: CivStyle): void {
  const m = c.m;
  const head = c.rig.headGroup;
  const chest = c.rig.chestGroup;
  const b = c.build;
  c.shell(m.coat, -0.1, 0.56, 0.016, 0.5);
  // wide sash, baggy trousers, coin purse
  c.mesh(c.pelvis, new THREE.CylinderGeometry(0.2 * b, 0.2 * b, 0.11, 26, 1, true), c.std(cv.accent ?? 0xb83a3a, 0.85, 0, THREE.DoubleSide), [0, 0.08, 0], [1, 1, 0.78]);
  for (const s of [-1, 1]) {
    const leg = s > 0 ? c.rig.leftLeg : c.rig.rightLeg;
    c.ell(leg, m.pants, [0, -0.22, 0], [0.135 * b, 0.27, 0.135 * b]);
  }
  c.ell(c.pelvis, m.leather, [0.2 * b, -0.01, 0.1], [0.05, 0.06, 0.045]);
  // the big pack: bedroll, kettle, hanging lantern, straps
  const pack = new THREE.Group();
  pack.position.set(0, 0.3, -0.27);
  chest.add(pack);
  c.mesh(pack, new THREE.BoxGeometry(0.36, 0.44, 0.2), m.leather, [0, 0, 0], 1);
  c.mesh(pack, new THREE.CylinderGeometry(0.075, 0.075, 0.42, 14), m.coatDark, [0, 0.29, 0.0], 1, [0, 0, P / 2]);
  for (const s of [-1, 1]) c.mesh(pack, new THREE.TorusGeometry(0.076, 0.008, 6, 14), m.trim, [s * 0.1, 0.29, 0], 1, [0, P / 2, 0], false);
  c.ell(pack, m.steel, [0.22, -0.1, 0.02], [0.08, 0.07, 0.08]);
  c.mesh(pack, new THREE.CylinderGeometry(0.03, 0.03, 0.1, 10), m.glow, [-0.22, -0.18, 0.02], 1, undefined, false);
  c.mesh(pack, new THREE.TorusGeometry(0.03, 0.005, 6, 12), m.trim, [-0.22, -0.12, 0.02], 1, undefined, false);
  for (const s of [-1, 1]) {
    const pts = [new THREE.Vector3(s * 0.14, 0.5, -0.18), new THREE.Vector3(s * 0.15, 0.62, 0.0), new THREE.Vector3(s * 0.15, 0.4, 0.14), new THREE.Vector3(s * 0.12, 0.1, 0.19)];
    c.mesh(chest, c.ribbon(pts, pts.map(() => new THREE.Vector3(0, 1, 0)), 0.04), m.leather, [0, 0, 0], 1, undefined, false);
  }
  // round cap with a tassel, curled moustache
  c.ell(head, m.hair, [0, 0.1, -0.03], [0.108, 0.09, 0.12]);
  if (cv.region !== 1) {
    const fez = c.std(cv.accent ?? 0xb83a3a, 0.8);
    c.mesh(head, new THREE.CylinderGeometry(0.095, 0.125, 0.15, 22), fez, [0, 0.215, 0], [1, 1, 1.05]);
    c.ell(head, fez, [0, 0.29, 0], [0.095, 0.012, 0.1]);
    c.mesh(head, new THREE.TorusGeometry(0.125, 0.01, 6, 22), m.trim, [0, 0.15, 0], [1, 1, 1.05], [P / 2, 0, 0], false);
    const tas = new THREE.Group();
    tas.position.set(0.04, 0.3, 0);
    head.add(tas);
    c.panel(tas, m.trim, 0.012, 0.03, 0.2, 0.01).rotation.y = P / 2;
    c.chains.scarf.add(tas, [0.1, 0, 0.4], 50, 4, 0.5, 0.6);
  }
  c.ell(head, m.hair, [0, -0.034, 0.108], [0.05, 0.012, 0.016]);
  for (const s of [-1, 1]) c.mesh(head, new THREE.TorusGeometry(0.018, 0.005, 5, 10, P * 1.3), m.hair, [s * 0.055, -0.04, 0.108], 1, [0, 0, s > 0 ? 0.3 : P - 0.3], false);
}

function villager(c: CivCtx, cv: CivStyle): void {
  const m = c.m;
  const head = c.rig.headGroup;
  const chest = c.rig.chestGroup;
  const b = c.build;
  const v = cv.variant ?? 0;
  const acc = c.std(cv.accent ?? 0x4f7f9a, 0.85, 0, THREE.DoubleSide);
  if (c.female) {
    gown(c, m.coat, 0.82, 0.12);
    c.shell(m.coat, -0.1, 0.58, 0.014, 0.0);
    c.mesh(chest, new THREE.TorusGeometry(0.19 * b, 0.018, 8, 28), acc, [0, 0.02, 0], [1.04 * b, 1, 0.76], [P / 2, 0, 0]);
    if (v % 2 === 0) apron(c, m.white, acc, 0.36, 0.28, 0.6, 0.17);
    c.ell(head, m.hair, [0, 0.1, -0.03], [0.108, 0.098, 0.12]);
    if (v === 0) {
      c.mesh(head, new THREE.SphereGeometry(0.122, 22, 14, 0, TAU, 0, P * 0.5), acc, [0, 0.085, -0.006], [1.0, 1.05, 1.1]).castShadow = true;
      c.ell(head, acc, [0, 0.07, -0.125], [0.04, 0.034, 0.03]);
      c.hairQueue(0.3, 0.034, m.hair);
    } else if (v === 1) {
      c.ell(head, m.hair, [0, 0.2, -0.06], [0.07, 0.06, 0.07]);
      c.mesh(head, new THREE.TorusGeometry(0.11, 0.01, 6, 22), acc, [0, 0.125, 0], [1, 1, 1.04], [P / 2 - 0.1, 0, 0], false);
    } else if (v === 2) {
      c.hairQueue(0.55, 0.04, m.hair);
      c.ell(head, m.hair, [0.1, 0.04, 0.0], [0.03, 0.08, 0.1]);
      c.ell(head, m.hair, [-0.1, 0.04, 0.0], [0.03, 0.08, 0.1]);
    } else {
      c.mesh(head, new THREE.CylinderGeometry(0.2, 0.21, 0.012, 24), c.std(0xd9bd6a, 0.9), [0, 0.15, 0], [1, 1, 1.05]);
      c.mesh(head, new THREE.CylinderGeometry(0.1, 0.12, 0.09, 20), c.std(0xd9bd6a, 0.9), [0, 0.2, 0], [1, 1, 1.05]);
      c.mesh(head, new THREE.TorusGeometry(0.12, 0.012, 6, 20), acc, [0, 0.175, 0], [1, 1, 1.05], [P / 2, 0, 0], false);
      c.hairQueue(0.4, 0.036, m.hair);
    }
    lips(c);
  } else {
    c.shell(m.coat, -0.1, 0.56, 0.014, v % 2 ? 0.3 : 0.55);
    c.mesh(c.pelvis, new THREE.TorusGeometry(0.2 * b, 0.022, 8, 28), m.leather, [0, 0.12, 0], [1, 1, 0.76], [P / 2, 0, 0]);
    c.mesh(c.pelvis, new THREE.BoxGeometry(0.05, 0.045, 0.014), m.trim, [0, 0.12, 0.155 * b], 1, undefined, false);
    c.ell(head, m.hair, [0, 0.1, -0.03], [0.108, 0.098, 0.12]);
    c.ell(head, m.hair, [0, 0.03, -0.1], [0.085, 0.055, 0.04]);
    if (v === 0) {
      c.mesh(head, new THREE.SphereGeometry(0.128, 22, 12, 0, TAU, 0, P * 0.45), acc, [0, 0.1, 0], [1, 1, 1.08]).castShadow = true;
      c.mesh(head, new THREE.CylinderGeometry(0.13, 0.13, 0.014, 18, 1, false, -P / 2, P), acc, [0, 0.13, 0.04], [1, 1, 1.0], [0.1, 0, 0]);
    } else if (v === 1) {
      const straw = c.std(0xd9bd6a, 0.95);
      c.mesh(head, new THREE.CylinderGeometry(0.24, 0.25, 0.014, 26), straw, [0, 0.16, 0], [1, 1, 1.05]).castShadow = true;
      c.mesh(head, new THREE.CylinderGeometry(0.115, 0.135, 0.11, 22), straw, [0, 0.21, 0], [1, 1, 1.05]);
      c.mesh(head, new THREE.CylinderGeometry(0.137, 0.137, 0.03, 22), acc, [0, 0.18, 0], [1, 1, 1.05], undefined, false);
    } else if (v === 2) {
      c.mesh(c.rig.chestGroup, new THREE.TorusGeometry(0.1, 0.034, 8, 18), acc, [0, 0.72, 0.0], [1, 1, 0.9], [P / 2, 0, 0]);
    } else {
      c.mesh(head, new THREE.SphereGeometry(0.122, 20, 12, 0, TAU, 0, P * 0.55), acc, [0, 0.08, -0.01], [1, 1.1, 1.1]).castShadow = true;
      c.ell(head, acc, [0, 0.215, -0.01], [0.022, 0.03, 0.022]);
    }
    if (v >= 2) c.ell(head, m.hair, [0, -0.06, 0.06], [0.07, 0.06, 0.06]);
    c.ell(head, m.hair, [0, -0.034, 0.108], [0.04, 0.009, 0.012]);
  }
}

// ----------------------------------------------------------------------------------------------------------------
// regional accessories: neckwear on everyone, plus headwear for the hatless (elders & villagers)
// ----------------------------------------------------------------------------------------------------------------
function region(c: CivCtx, cv: CivStyle): void {
  const m = c.m;
  const head = c.rig.headGroup;
  const chest = c.rig.chestGroup;
  const b = c.build;
  const hatless = cv.kind === 'elder' || (cv.kind === 'villager' && (cv.variant ?? 0) >= 2);
  const acc = cv.accent ?? 0xd9a82a;
  const accMat = c.std(acc, 0.5, 0.3, THREE.DoubleSide, false);
  const glowMat = new THREE.MeshBasicMaterial({ color: acc });
  switch (cv.region) {
    case 1: {
      // desert: broad gold collar + head-cloth
      c.mesh(chest, new THREE.TorusGeometry(0.17 * b, 0.028, 8, 26), m.trim, [0, 0.66, -0.005], [1, 1, 0.8], [P / 2, 0, 0.0]);
      for (let i = 0; i < 7; i++) {
        const a = -0.9 + (i / 6) * 1.8;
        c.mesh(chest, new THREE.ConeGeometry(0.018, 0.06, 5), accMat, [Math.sin(a) * 0.17 * b, 0.62, Math.cos(a) * 0.14], 1, [P - 0.2 * Math.cos(a) + 0.4, 0, Math.sin(a) * 0.4], false);
      }
      if (hatless) {
        const cloth = c.std(0xf3ead2, 0.9, 0, THREE.DoubleSide, false);
        c.mesh(head, new THREE.SphereGeometry(0.128, 22, 14, 0, TAU, 0, P * 0.58), cloth, [0, 0.085, -0.008], [1.02, 1.1, 1.1]).castShadow = true;
        c.mesh(head, new THREE.TorusGeometry(0.12, 0.022, 8, 24), accMat, [0, 0.105, -0.004], [1, 1, 1.07], [P / 2 - 0.1, 0, 0]);
        const tl = new THREE.Group();
        tl.position.set(0, 0.06, -0.13);
        head.add(tl);
        c.panel(tl, cloth, 0.12, 0.2, 0.46, 0.04).rotation.y = P;
        c.chains.scarf.add(tl, [0.4, 0, 0], 60, 4.5, 1.2, 1.0);
        c.ell(head, glowMat, [0, 0.15, 0.12], [0.02, 0.02, 0.012]);
      }
      break;
    }
    case 2: {
      // fjord: thick fur collar + fur cuffs, bobble hat
      const fur = c.std(0xe9eef2, 0.95, 0, THREE.FrontSide, false);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        c.ell(chest, fur, [Math.sin(a) * 0.15 * b, 0.7, Math.cos(a) * 0.115 - 0.01], [0.065, 0.05, 0.06]);
      }
      for (const s of [-1, 1]) {
        const fore = s > 0 ? c.rig.leftForearm : c.rig.rightForearm;
        c.mesh(fore, new THREE.TorusGeometry(0.058 * b, 0.022, 8, 16), fur, [0, -0.22, 0], 1, [P / 2, 0, 0], false);
      }
      if (hatless) {
        const knit = c.std(acc, 0.95, 0, THREE.DoubleSide, false);
        c.mesh(head, new THREE.SphereGeometry(0.124, 20, 12, 0, TAU, 0, P * 0.55), knit, [0, 0.082, -0.006], [1.0, 1.12, 1.1]).castShadow = true;
        c.mesh(head, new THREE.TorusGeometry(0.118, 0.026, 8, 22), fur, [0, 0.105, -0.003], [1, 1, 1.06], [P / 2 - 0.08, 0, 0]);
        c.ell(head, fur, [0, 0.235, -0.01], [0.04, 0.04, 0.04]);
      }
      break;
    }
    case 3: {
      // caldera: scorched leather shoulder guard + glowing ember pendant
      const arm = c.rig.rightArm;
      c.mesh(arm, new THREE.SphereGeometry(1, 20, 12, 0, TAU, 0, P * 0.55), m.leather, [0, 0.04, 0], [0.13 * b, 0.1, 0.13 * b]).castShadow = true;
      for (let i = 0; i < 3; i++) c.mesh(arm, new THREE.ConeGeometry(0.018, 0.07, 6), c.std(0x2a1a14, 0.5, 0.3, THREE.FrontSide, false), [-0.06 + i * 0.05, 0.13, 0.0], 1, [0, 0, -0.2 + i * 0.2]);
      c.mesh(chest, new THREE.OctahedronGeometry(0.034, 0), new THREE.MeshBasicMaterial({ color: 0xff7a1a }), [0, 0.5, c.torsoR(0.5) * c.breath.z + 0.05], [1, 1.3, 0.8], undefined, false);
      if (hatless) {
        c.mesh(head, new THREE.TorusGeometry(0.12, 0.012, 6, 24, P * 1.25), m.leather, [0, 0.115, -0.005], [1, 1, 1.05], [P / 2, 0, -P * 0.125], false);
        for (const s of [-1, 1]) {
          c.mesh(head, new THREE.TorusGeometry(0.036, 0.01, 8, 18), m.trim, [s * 0.052, 0.13, 0.112], 1, [-0.55, 0, 0], false);
          c.ell(head, new THREE.MeshBasicMaterial({ color: 0xffa04a }), [s * 0.052, 0.13, 0.116], [0.031, 0.031, 0.008], [-0.55, 0, 0]).castShadow = false;
        }
      }
      break;
    }
    case 4: {
      // mire: mossy shawl, glowing mushroom cluster on the shoulder, mushroom-cap hat
      const moss = c.std(0x4f8a4a, 0.95, 0, THREE.DoubleSide, false);
      c.mesh(chest, new THREE.SphereGeometry(1, 20, 12, 0, TAU, 0, P * 0.5), moss, [0, 0.6, -0.01], [0.26 * b, 0.1, 0.19 * b]).castShadow = true;
      const cap = new THREE.MeshBasicMaterial({ color: acc });
      for (let i = 0; i < 3; i++) {
        const s = 1 - i * 0.28;
        c.mesh(chest, new THREE.CylinderGeometry(0.01 * s, 0.014 * s, 0.07 * s, 6), c.std(0xeee8d6, 0.8, 0, THREE.FrontSide, false), [0.2 * b + i * 0.03, 0.74 + i * 0.01, 0.0], 1, undefined, false);
        c.mesh(chest, new THREE.SphereGeometry(0.04 * s, 12, 8, 0, TAU, 0, P * 0.55), cap, [0.2 * b + i * 0.03, 0.775 + i * 0.012 - 0.0, 0.0], 1, undefined, false);
      }
      if (hatless) {
        c.mesh(head, new THREE.SphereGeometry(0.2, 22, 12, 0, TAU, 0, P * 0.5), c.std(acc, 0.7, 0, THREE.DoubleSide, false), [0, 0.12, 0], [1.0, 0.8, 1.0]).castShadow = true;
        for (let i = 0; i < 4; i++) c.ell(head, c.std(0xf3efe0, 0.8, 0, THREE.FrontSide, false), [Math.sin(i * 1.7) * 0.1, 0.24 + (i % 2) * 0.02, Math.cos(i * 1.7) * 0.1], [0.026, 0.012, 0.026]);
      }
      break;
    }
    case 5: {
      // skycrag: floating gem pin + crystal shards on the shoulder + circlet
      const gem = new THREE.MeshBasicMaterial({ color: acc });
      for (let i = 0; i < 3; i++) {
        c.mesh(c.rig.leftArm, new THREE.OctahedronGeometry(0.034 - i * 0.006, 0), gem, [0.02 + i * 0.03, 0.12 + i * 0.045, 0.0], [0.7, 1.9, 0.7], [0, 0, -0.3 + i * 0.3], false);
      }
      c.mesh(chest, new THREE.OctahedronGeometry(0.036, 0), gem, [0, 0.62, c.torsoR(0.62) * c.breath.z + 0.04], [0.8, 1.3, 0.6], undefined, false);
      if (hatless) {
        c.mesh(head, new THREE.TorusGeometry(0.118, 0.008, 6, 26), m.trim, [0, 0.13, -0.003], [1, 1, 1.07], [P / 2 - 0.12, 0, 0], false);
        c.mesh(head, new THREE.OctahedronGeometry(0.03, 0), gem, [0, 0.16, 0.125], [0.8, 1.5, 0.6], undefined, false);
      }
      break;
    }
    case 6: {
      // sakura: wide obi with a bow, hair sticks, kasa-style flower
      c.mesh(c.pelvis, new THREE.CylinderGeometry(0.205 * b, 0.205 * b, 0.15, 28, 1, true), accMat, [0, 0.1, 0], [1, 1, 0.78]);
      const bow = new THREE.Group();
      bow.position.set(0, 0.1, -0.17 * b);
      c.pelvis.add(bow);
      for (const s of [-1, 1]) c.ell(bow, accMat, [s * 0.07, 0, -0.01], [0.08, 0.06, 0.03], [0, 0, s * 0.3]);
      c.ell(bow, m.trim, [0, 0, 0], [0.03, 0.03, 0.03]);
      const flower = c.std(0xf6a9c6, 0.7, 0, THREE.FrontSide, false);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU;
        c.ell(head, flower, [0.1 + Math.cos(a) * 0.018, 0.14 + Math.sin(a) * 0.018, 0.0], [0.014, 0.014, 0.01]);
      }
      c.mesh(head, new THREE.CylinderGeometry(0.004, 0.004, 0.2, 5), m.trim, [0.06, 0.2, -0.05], 1, [0, 0, -0.6], false);
      c.mesh(head, new THREE.CylinderGeometry(0.004, 0.004, 0.2, 5), m.trim, [0.04, 0.2, -0.05], 1, [0, 0, -0.9], false);
      break;
    }
    case 7: {
      // sunken: riveted brass collar + glowing lamp lens
      c.mesh(chest, new THREE.CylinderGeometry(0.14 * b, 0.19 * b, 0.1, 22, 1, true), m.trim, [0, 0.66, -0.005], [1, 1, 0.8]);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        c.mesh(chest, new THREE.SphereGeometry(0.01, 6, 5), m.steelDark, [Math.sin(a) * 0.165 * b, 0.64, Math.cos(a) * 0.13 - 0.005], 1, undefined, false);
      }
      c.mesh(chest, new THREE.TorusGeometry(0.05, 0.012, 8, 18), m.trim, [0, 0.44, c.torsoR(0.44) * c.breath.z + 0.03], 1, undefined, false);
      c.ell(chest, glowMat, [0, 0.44, c.torsoR(0.44) * c.breath.z + 0.034], [0.042, 0.042, 0.014]);
      if (hatless) {
        c.mesh(head, new THREE.SphereGeometry(0.124, 20, 12, 0, TAU, 0, P * 0.5), m.trim, [0, 0.085, -0.006], [1.0, 1.08, 1.1]).castShadow = true;
        c.mesh(head, new THREE.CylinderGeometry(0.04, 0.04, 0.05, 12), m.steelDark, [0, 0.19, 0.1], 1, [P / 2, 0, 0]);
        c.ell(head, glowMat, [0, 0.19, 0.13], [0.03, 0.03, 0.01]);
      }
      break;
    }
    case 8: {
      // celestia: gold laurel + draped sash + gold clasp
      const leaf = c.std(0xe3b73a, 0.35, 0.6, THREE.FrontSide, false);
      if (hatless || cv.kind === 'marshal' || cv.kind === 'ranger') {
        // (marshal & ranger keep their hats; a clasp-only look)
      }
      if (hatless) {
        // open at the back like a real wreath, leaves swept up and around the crown
        for (let i = 0; i < 15; i++) {
          const a = -P * 0.82 + (i / 14) * P * 1.64;
          c.ell(head, leaf, [Math.sin(a) * 0.125, 0.15 + (i % 2) * 0.014, Math.cos(a) * 0.128 - 0.012], [0.04, 0.012, 0.018], [0, a + P / 2, (i % 2 ? 0.45 : -0.45)]);
        }
      }
      const pts: THREE.Vector3[] = [];
      const nrm: THREE.Vector3[] = [];
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        const y = 0.66 - 0.64 * t;
        const th = THREE.MathUtils.degToRad(-70 + 140 * t);
        const r = c.torsoR(y);
        pts.push(new THREE.Vector3(Math.sin(th) * r * c.breath.x * 1.09, y, Math.cos(th) * r * c.breath.z * 1.09));
        nrm.push(new THREE.Vector3(Math.sin(th), 0.1, Math.cos(th)).normalize());
      }
      c.mesh(chest, c.ribbon(pts, nrm, 0.07), c.std(0xf6f1e4, 0.8, 0, THREE.DoubleSide, false), [0, 0, 0], 1, undefined, false);
      c.mesh(chest, new THREE.TorusGeometry(0.03, 0.01, 8, 16), leaf, [-0.12 * b, 0.64, c.torsoR(0.64) * c.breath.z + 0.04], 1, undefined, false);
      break;
    }
    case 9: {
      // nexus: glowing circuit lines + orbiting orb + halo
      for (const s of [-1, 1]) {
        c.mesh(chest, new THREE.BoxGeometry(0.008, 0.34, 0.006), glowMat, [s * 0.1 * b, 0.34, c.torsoR(0.34) * c.breath.z + 0.034], 1, [0, 0, s * 0.1], false);
      }
      c.mesh(chest, new THREE.TorusGeometry(0.19 * b, 0.006, 6, 28), glowMat, [0, 0.06, 0], [1.05, 1, 0.8], [P / 2, 0, 0], false);
      const orb = new THREE.Group();
      orb.position.set(0.34 * b, 0.9, 0.0);
      chest.add(orb);
      c.mesh(orb, new THREE.IcosahedronGeometry(0.04, 1), glowMat, [0, 0, 0], 1, undefined, false);
      c.mesh(orb, new THREE.TorusGeometry(0.07, 0.004, 6, 20), glowMat, [0, 0, 0], 1, [P / 2.4, 0.3, 0], false);
      if (hatless) c.mesh(head, new THREE.TorusGeometry(0.17, 0.006, 6, 30), glowMat, [0, 0.31, -0.02], [1, 1, 1], [P / 2, 0, 0], false);
      break;
    }
    default:
      break;
  }
}

export function dressCivilian(c: CivCtx, cv: CivStyle): void {
  switch (cv.kind) {
    case 'marshal':
      marshal(c);
      break;
    case 'smith':
      smith(c, cv);
      break;
    case 'herbalist':
      herbalist(c, cv);
      break;
    case 'ranger':
      ranger(c);
      break;
    case 'elder':
      elder(c);
      break;
    case 'merchant':
      merchant(c, cv);
      break;
    default:
      villager(c, cv);
  }
  region(c, cv);
}
