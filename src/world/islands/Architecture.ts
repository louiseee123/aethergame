// Parametric architecture: every building is assembled from primitives into three merged meshes
// (opaque, window glow, fire glow). Local frame: origin at ground centre, front door faces +z.
import * as THREE from 'three';
import { Batch, rng } from './Batch';
import type { Kit } from './kits';
import { buildHouse2 } from './Architecture2';

export interface Emit {
  smoke(p: THREE.Vector3): void;
  light(p: THREE.Vector3, color: number, intensity: number, range: number, kind: 'lamp' | 'fire'): void;
}

export type Role = 'hall' | 'shop' | 'forge' | 'home' | 'stable' | 'keep' | 'gate';

export interface HouseSpec {
  w: number;
  d: number;
  h: number;
  role: Role;
  seed?: number;
}

const P = Math.PI;

export class Ctx {
  b = new Batch();
  win = new Batch();
  fire = new Batch();
  constructor(public kit: Kit, public emit: Emit) {}
  at(x = 0, y = 0, z = 0, ry = 0): this {
    this.b.at(x, y, z, ry);
    this.win.at(x, y, z, ry);
    this.fire.at(x, y, z, ry);
    return this;
  }
  push(x = 0, y = 0, z = 0, ry = 0): this {
    this.b.push(x, y, z, ry);
    this.win.push(x, y, z, ry);
    this.fire.push(x, y, z, ry);
    return this;
  }
  pop(): this {
    this.b.pop();
    this.win.pop();
    this.fire.pop();
    return this;
  }
  smoke(x: number, y: number, z: number): void {
    this.emit.smoke(this.b.world(x, y, z));
  }
  lamp(x: number, y: number, z: number, color = this.kit.glow, intensity = 5, range = 12): void {
    this.emit.light(this.b.world(x, y, z), color, intensity, range, 'lamp');
  }
  hearth(x: number, y: number, z: number, color = 0xff7a2a, intensity = 8, range = 14): void {
    this.emit.light(this.b.world(x, y, z), color, intensity, range, 'fire');
  }
}

// ---------------------------------------------------------------------------------------------------------
// shared pieces
// ---------------------------------------------------------------------------------------------------------
export function frontDoor(c: Ctx, z: number, o: { dw?: number; dh?: number; arch?: boolean; col?: number; frame?: number; double?: boolean; x?: number; step?: boolean } = {}): void {
  const k = c.kit;
  const b = c.b;
  const dw = o.dw ?? 1.3;
  const dh = o.dh ?? 2.3;
  const col = o.col ?? 0x3a2616;
  c.push(o.x ?? 0, 0, z, 0);
  b.box(dw + 0.34, dh + 0.2, 0.18, o.frame ?? k.trim, 0, dh / 2 + 0.1, 0);
  b.box(dw, dh, 0.14, col, 0, dh / 2, 0.06);
  // Inset panels and projecting lintel catch light instead of a flat painted door.
  for (const side of [-1, 1]) for (const yy of [0.58, 1.55]) {
    b.box(dw * 0.34, 0.62, 0.045, k.wall2, side * dw * 0.24, yy, 0.15);
    b.box(dw * 0.27, 0.53, 0.05, col, side * dw * 0.24, yy, 0.18);
  }
  b.box(dw + 0.55, 0.16, 0.32, k.trim, 0, dh + 0.22, 0.08);
  if (o.arch) b.cyl(dw / 2, dw / 2, 0.14, 12, col, 0, dh, 0.06, { rx: P / 2 });
  if (o.double) b.box(0.05, dh, 0.06, k.trim, 0, dh / 2, 0.15);
  b.box(0.1, 0.1, 0.1, k.accent2, dw * 0.33, dh * 0.5, 0.16);
  if (o.step !== false) b.box(dw + 0.9, 0.2, 0.8, k.base, 0, 0.1, 0.45);
  c.pop();
}

export function windowAt(c: Ctx, x: number, y: number, z: number, ry: number, ww = 0.9, wh = 1.15, o: { shut?: boolean; flower?: boolean; arch?: boolean } = {}): void {
  const k = c.kit;
  const b = c.b;
  c.push(x, y, z, ry);
  b.box(ww + 0.22, wh + 0.22, 0.12, k.trim, 0, 0, 0);
  b.box(ww + 0.3, wh + 0.3, 0.22, k.base, 0, 0, -0.02);
  c.win.box(ww, wh, 0.1, k.glow, 0, 0, 0.1);
  if (o.arch) c.win.cyl(ww / 2, ww / 2, 0.1, 10, k.glow, 0, wh / 2, 0.04, { rx: P / 2 });
  b.box(0.06, wh, 0.05, k.trim, 0, 0, 0.18);
  b.box(ww, 0.06, 0.05, k.trim, 0, 0, 0.18);
  b.box(ww + 0.4, 0.1, 0.3, k.trim, 0, -wh / 2 - 0.16, 0.12);
  if (o.shut) for (const s of [-1, 1]) b.box(ww * 0.46, wh + 0.05, 0.06, k.accent, s * (ww / 2 + ww * 0.27), 0, 0.06);
  if (o.flower) {
    b.box(ww + 0.3, 0.22, 0.28, k.trim, 0, -wh / 2 - 0.34, 0.2);
    const cols = [0xf472b6, 0xfacc15, 0xf87171, 0xc084fc];
    for (let i = 0; i < 4; i++) b.sph(0.1, cols[i], -ww * 0.4 + i * ww * 0.27, -wh / 2 - 0.2, 0.22, {}, 5, 4);
  }
  c.pop();
}

export function chimney(c: Ctx, x: number, y: number, z: number, hgt: number, col: number, smoke = true): void {
  c.b.box(0.9, hgt, 0.9, col, x, y + hgt / 2, z);
  c.b.box(1.15, 0.22, 1.15, c.kit.trim, x, y + hgt, z);
  if (smoke) c.smoke(x, y + hgt + 0.3, z);
}

export function awning(c: Ctx, x: number, y: number, z: number, w: number, depth: number, stripes = 5): void {
  const k = c.kit;
  for (let i = 0; i < stripes; i++) {
    const col = i % 2 === 0 ? k.accent : 0xf1ead8;
    c.b.box(w / stripes, 0.07, depth, col, x - w / 2 + ((i + 0.5) * w) / stripes, y, z, { rx: 0.32 });
    c.b.box(w / stripes, 0.22, 0.05, col, x - w / 2 + ((i + 0.5) * w) / stripes, y - depth * 0.16 - 0.1, z + depth * 0.47);
  }
  for (const s of [-1, 1]) c.b.cyl(0.07, 0.07, y, 6, k.trim, x + s * (w / 2 - 0.1), y / 2, z + depth * 0.42);
}

export function lanternPost(c: Ctx, x: number, z: number, hgt = 3.2): void {
  const k = c.kit;
  // A foot, collars and framed glass give the lamp a readable silhouette even in daylight.
  c.b.cyl(0.25, 0.34, 0.22, 8, k.base, x, 0.11, z);
  c.b.cyl(0.13, 0.19, 0.5, 8, k.trim, x, 0.45, z);
  c.b.cyl(0.09, 0.13, hgt - 0.5, 8, k.trim, x, (hgt + 0.5) / 2, z);
  for (const y of [0.72, hgt - 0.65]) c.b.cyl(0.16, 0.16, 0.09, 8, k.accent2, x, y, z);
  c.b.box(0.56, 0.1, 0.56, k.trim, x, hgt - 0.48, z);
  c.fire.box(0.38, 0.44, 0.38, k.glow, x, hgt - 0.22, z);
  for (const dx of [-0.23, 0.23]) for (const dz of [-0.23, 0.23]) {
    c.b.box(0.06, 0.48, 0.06, k.trim, x + dx, hgt - 0.22, z + dz);
  }
  c.b.box(0.55, 0.08, 0.55, k.trim, x, hgt + 0.02, z);
  c.b.cone(0.43, 0.3, 4, k.trim, x, hgt + 0.2, z, { ry: P / 4 });
  c.b.sph(0.09, k.accent2, x, hgt + 0.4, z, {}, 6, 4);
  c.lamp(x, hgt - 0.2, z, k.glow, 6, 13);
}

// ---------------------------------------------------------------------------------------------------------
// styles
// ---------------------------------------------------------------------------------------------------------
function frontWindows(c: Ctx, w: number, d: number, h: number, hasDoor: boolean, o: { shut?: boolean; flower?: boolean; arch?: boolean; sides?: boolean } = {}): void {
  const n = Math.max(1, Math.round(w / 3.2));
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + ((i + 0.5) * w) / n;
    if (hasDoor && Math.abs(x) < 1.2) continue;
    windowAt(c, x, Math.min(h * 0.55, 2.4), d / 2, 0, 0.9, 1.15, o);
  }
  if (o.sides !== false && d > 4) {
    windowAt(c, w / 2, Math.min(h * 0.55, 2.4), 0, P / 2, 0.9, 1.15, o);
    windowAt(c, -w / 2, Math.min(h * 0.55, 2.4), 0, -P / 2, 0.9, 1.15, o);
  }
}

function timber(c: Ctx, s: HouseSpec): number {
  const { w, d, h } = s;
  const k = c.kit;
  const b = c.b;
  const rnd = rng(s.seed ?? 1);
  b.box(w + 0.4, 0.6, d + 0.4, k.base, 0, 0.3, 0);
  b.box(w, h - 0.6, d, rnd() < 0.5 ? k.wall : k.wall2, 0, 0.6 + (h - 0.6) / 2, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.3, h - 0.45, 0.3, k.trim, sx * (w / 2), 0.6 + (h - 0.45) / 2 - 0.05, sz * (d / 2));
  for (const y of [h - 0.15, 0.6 + (h - 0.6) * 0.5]) {
    for (const sz of [-1, 1]) b.box(w + 0.2, 0.22, 0.14, k.trim, 0, y, sz * (d / 2 + 0.03));
    for (const sx of [-1, 1]) b.box(0.14, 0.22, d + 0.2, k.trim, sx * (w / 2 + 0.03), y, 0);
  }
  const panels = Math.max(1, Math.round(w / 3.2));
  for (let i = 1; i < panels; i++) b.box(0.18, h - 0.7, 0.14, k.trim, -w / 2 + (w * i) / panels, 0.6 + (h - 0.7) / 2, d / 2 + 0.04);
  for (let i = 0; i < panels; i++) {
    const px = -w / 2 + ((i + 0.5) * w) / panels;
    b.box(0.14, (h - 0.7) * 0.46, 0.12, k.trim, px, 0.6 + (h - 0.7) * 0.3, d / 2 + 0.05, { rz: i % 2 ? 0.8 : -0.8 });
  }
  const span = d + 1.5;
  const rh = Math.min(span * 0.55, 3.6);
  b.prism(span, rh, w + 1.2, k.roof, 0, h, 0, { ry: P / 2 });
  b.prism(span - 0.5, rh - 0.18, w + 1.3, k.roof2, 0, h - 0.02, 0, { ry: P / 2, sx: 0.992 });
  b.box(w + 1.3, 0.16, 0.3, k.roof2, 0, h + rh + 0.02, 0);
  for (const sx of [-1, 1]) b.prism(d, rh * 0.8, 0.12, k.wall, sx * (w / 2 + 0.02), h, 0, { ry: P / 2 });
  for (const sx of [-1, 1]) {
    b.box(0.1, rh * 0.9, 0.1, k.trim, sx * (w / 2 + 0.1), h + rh * 0.4, d * 0.2, { rz: sx * 0.9 });
  }
  chimney(c, w * 0.28, h + rh * 0.35, -d * 0.12, rh * 0.8 + 0.4, k.base);
  frontDoor(c, d / 2, { arch: false, x: s.role === 'hall' ? 0 : -w * 0.18, dw: s.role === 'hall' ? 2.0 : 1.3, double: s.role === 'hall' });
  frontWindows(c, w, d, h, true, { shut: true, flower: s.role === 'home' });
  c.lamp(s.role === 'hall' ? -1.9 : -w * 0.18 - 1.1, 2.6, d / 2 + 0.3, k.glow, 4, 9);
  c.fire.box(0.22, 0.3, 0.22, k.glow, s.role === 'hall' ? -1.9 : -w * 0.18 - 1.1, 2.6, d / 2 + 0.3);
  if (s.role === 'hall') {
    // clock cupola on the ridge
    b.box(1.4, 1.2, 1.4, k.wall, 0, h + rh + 0.7, 0);
    b.cone(1.2, 1.2, 4, k.roof, 0, h + rh + 1.9, 0, { ry: P / 4 });
    c.win.cyl(0.42, 0.42, 0.06, 14, k.glow, 0, h + rh + 0.75, 0.74, { rx: P / 2 });
  }
  return h + rh;
}

function adobe(c: Ctx, s: HouseSpec): number {
  const { w, d, h } = s;
  const k = c.kit;
  const b = c.b;
  const rnd = rng(s.seed ?? 2);
  b.box(w + 0.3, 0.5, d + 0.3, k.base, 0, 0.25, 0);
  b.box(w, h - 0.5, d, k.wall, 0, 0.5 + (h - 0.5) / 2, 0);
  if (h > 3.4) b.box(w * 0.66, h * 0.42, d * 0.66, k.wall2, -w * 0.08, h + h * 0.21, -d * 0.06);
  for (const sz of [-1, 1]) b.box(w + 0.4, 0.5, 0.35, k.wall2, 0, h + 0.2, sz * (d / 2));
  for (const sx of [-1, 1]) b.box(0.35, 0.5, d, k.wall2, sx * (w / 2), h + 0.2, 0);
  b.box(w - 0.3, 0.12, d - 0.3, k.roof2, 0, h + 0.05, 0);
  // vigas: log ends sticking out below the parapet
  const nV = Math.max(3, Math.round(w / 1.1));
  for (let i = 0; i < nV; i++) b.cyl(0.11, 0.11, 0.9, 6, k.trim, -w / 2 + 0.6 + ((w - 1.2) * i) / (nV - 1), h - 0.4, d / 2 + 0.3, { rx: P / 2 });
  for (let i = 0; i < 3; i++) b.cyl(0.11, 0.11, 0.9, 6, k.trim, w / 2 + 0.3, h - 0.4, -d / 2 + 0.8 + ((d - 1.6) * i) / 2, { rz: P / 2 });
  if (rnd() < 0.7 || s.role === 'hall') {
    b.dome(Math.min(1.5, w * 0.2), k.roof, w * 0.28, h + 0.1, -d * 0.2, { sy: 0.9 });
    b.cone(0.1, 0.55, 6, k.accent2, w * 0.28, h + 1.55, -d * 0.2);
  }
  frontDoor(c, d / 2, { arch: true, x: s.role === 'hall' ? 0 : -w * 0.2, dw: s.role === 'hall' ? 1.9 : 1.2, dh: 2.1, col: 0x4a3018 });
  frontWindows(c, w, d, h, true, { arch: true });
  awning(c, w * 0.26, 2.7, d / 2 + 0.7, Math.min(3.2, w * 0.4), 1.4, 5);
  c.fire.box(0.2, 0.3, 0.2, k.glow, -w * 0.2 - 1.1, 2.4, d / 2 + 0.3);
  c.lamp(-w * 0.2 - 1.1, 2.4, d / 2 + 0.3, k.glow, 4, 9);
  for (let i = 0; i < 2; i++) b.cyl(0.26, 0.2, 0.55, 8, k.accent2, w * 0.1 + i * 0.7, 0.28, d / 2 + 1.3);
  return h + (h > 3.4 ? h * 0.42 : 0.5) + 1.2;
}

function longhouse(c: Ctx, s: HouseSpec): number {
  const { w, d, h } = s;
  const k = c.kit;
  const b = c.b;
  b.box(w + 0.4, 0.7, d + 0.4, k.base, 0, 0.35, 0);
  b.box(w - 0.3, h - 0.7, d - 0.3, k.wall2, 0, 0.7 + (h - 0.7) / 2, 0);
  const rows = Math.round((h - 0.7) / 0.46);
  for (let i = 0; i < rows; i++) {
    const y = 0.7 + 0.23 + i * 0.46;
    for (const sz of [-1, 1]) b.cyl(0.25, 0.25, w + 0.5, 8, i % 2 ? k.wall : k.wall2, 0, y, sz * (d / 2), { rz: P / 2 });
    for (const sx of [-1, 1]) b.cyl(0.25, 0.25, d + 0.5, 8, i % 2 ? k.wall : k.wall2, sx * (w / 2), y, 0, { rx: P / 2 });
  }
  const span = d + 2.0;
  const rh = Math.min(span * 0.75, 4.2);
  b.prism(span, rh, w + 1.4, k.wall2, 0, h, 0, { ry: P / 2 });
  b.prism(span + 0.1, rh * 0.96, w + 1.5, k.roof, 0, h + 0.28, 0, { ry: P / 2, sy: 1.0 });
  b.prism(span * 0.9, rh * 0.5, w + 1.52, k.roof, 0, h + rh * 0.55, 0, { ry: P / 2 });
  for (let i = 0; i < Math.round(w / 0.7); i++) {
    const x = -w / 2 - 0.4 + ((w + 0.8) * i) / Math.max(1, Math.round(w / 0.7) - 1);
    for (const sz of [-1, 1]) b.cone(0.07, 0.4 + ((i * 7) % 3) * 0.14, 5, k.roof2, x, h + 0.1, sz * (span / 2 - 0.15), { rx: P });
  }
  for (const sx of [-1, 1]) {
    b.box(0.12, rh * 1.1, 0.14, k.trim, sx * (w / 2 + 0.75), h + rh * 0.45, 0, { rz: sx * 0.01 });
    for (const t of [-1, 1]) b.cone(0.1, 0.9, 5, k.trim, sx * (w / 2 + 0.75), h + rh * 0.96, t * 0.18, { rz: t * 0.7 });
  }
  frontDoor(c, d / 2 - 0.15, { x: -w * 0.18, dw: 1.4, dh: 2.1, col: 0x4b3425 });
  frontWindows(c, w, d, h, true, { shut: false });
  c.fire.box(0.22, 0.3, 0.22, k.glow, -w * 0.18 + 1.3, 2.3, d / 2 + 0.2);
  c.lamp(-w * 0.18 + 1.3, 2.3, d / 2 + 0.2, k.glow, 4, 9);
  b.box(0.1, 1.9, 0.9, k.accent, w * 0.3, 2.1, d / 2 + 0.25);
  b.cone(0.45, 0.4, 3, k.accent, w * 0.3, 1.0, d / 2 + 0.25, { rz: P, rx: 0 });
  for (let i = 0; i < 6; i++) b.cyl(0.14, 0.14, 0.9, 6, 0x6b4a2b, w / 2 - 0.9 + (i % 3) * 0.3, 0.3 + Math.floor(i / 3) * 0.28, -d / 2 - 0.6, { rx: P / 2 });
  chimney(c, w * 0.3, h + rh * 0.4, -d * 0.1, rh * 0.62, k.base);
  return h + rh;
}

function forgeHall(c: Ctx, s: HouseSpec): number {
  const { w, d, h } = s;
  const k = c.kit;
  const b = c.b;
  b.box(w + 0.6, 0.9, d + 0.6, k.base, 0, 0.45, 0);
  b.box(w, h - 0.9, d, k.wall, 0, 0.9 + (h - 0.9) / 2, 0);
  for (let i = 0; i <= Math.round(w / 2.4); i++) {
    const x = -w / 2 + (w * i) / Math.round(w / 2.4);
    b.box(0.3, h - 0.8, 0.22, k.accent2, x, 0.9 + (h - 0.8) / 2, d / 2 + 0.06);
  }
  b.box(w + 0.5, 0.32, d + 0.5, k.trim, 0, h + 0.1, 0);
  b.prism(d + 1.0, Math.min(2.4, h * 0.55), w + 0.8, k.roof, 0, h + 0.25, 0, { ry: P / 2 });
  for (let i = 0; i < 3; i++) b.box(w * 0.9, 0.1, 0.26, k.roof2, 0, h + 0.55 + i * 0.5, d * 0.28 - i * 0.55, { rx: -0.45 });
  for (const sx of [-1, 1]) {
    const cx = sx * w * 0.3;
    b.cyl(0.55, 0.7, h * 0.9 + 1.4, 8, k.wall2, cx, h + 1.1, -d * 0.2);
    b.cyl(0.72, 0.62, 0.35, 8, k.trim, cx, h + 1.1 + h * 0.45 + 0.7, -d * 0.2);
    c.fire.cyl(0.46, 0.46, 0.08, 8, k.accent, cx, h + 1.1 + h * 0.45 + 0.9, -d * 0.2);
    c.smoke(cx, h + 1.1 + h * 0.45 + 1.1, -d * 0.2);
  }
  // furnace mouth
  const fw = Math.min(2.6, w * 0.4);
  b.box(fw + 0.8, 2.8, 0.5, k.trim, w * 0.12, 1.4 + 0.45, d / 2 + 0.05);
  c.fire.box(fw, 2.0, 0.2, k.accent, w * 0.12, 1.1 + 0.45, d / 2 + 0.3);
  c.fire.cyl(fw / 2, fw / 2, 0.2, 10, k.accent, w * 0.12, 2.1 + 0.45, d / 2 + 0.3, { rx: P / 2 });
  c.hearth(w * 0.12, 1.4, d / 2 + 1.0, 0xff6a1a, 9, 16);
  frontDoor(c, d / 2, { x: -w * 0.28, dw: 1.5, dh: 2.3, col: 0x2a2c33, frame: k.accent2, step: false });
  frontWindows(c, w, d, h, true, {});
  for (const sx of [-1, 1]) b.cyl(0.14, 0.14, h * 0.7, 6, k.accent2, sx * (w / 2 + 0.25), 0.9 + h * 0.35, 0.4, { rz: 0 });
  b.cyl(0.9, 0.9, 0.25, 12, k.accent2, w / 2 + 0.12, h * 0.7, 0, { rz: P / 2 });
  for (let i = 0; i < 8; i++) b.box(0.28, 0.5, 0.3, k.accent2, w / 2 + 0.12, h * 0.7 + Math.cos((i * P) / 4) * 1.05, Math.sin((i * P) / 4) * 1.05, { rx: (i * P) / 4 });
  return h + 1.1 + h * 0.5 + 1.0;
}

function mushroomHouse(c: Ctx, s: HouseSpec): number {
  const { w, d, h } = s;
  const k = c.kit;
  const b = c.b;
  const r = Math.max(w, d) * 0.5;
  const rnd = rng(s.seed ?? 4);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * P * 2;
    b.cone(0.5, 1.2, 5, k.base, Math.cos(a) * r * 0.78, 0.45, Math.sin(a) * r * 0.78, { rz: Math.cos(a) * 0.5, rx: -Math.sin(a) * 0.5 });
  }
  b.cyl(r * 0.78, r * 0.92, h, 12, k.wall, 0, h / 2, 0);
  b.cyl(r * 0.82, r * 0.82, 0.18, 12, k.wall2, 0, h * 0.5, 0);
  const capCol = rnd() < 0.5 ? k.roof : k.roof2;
  b.cyl(r * 1.4, r * 1.0, 0.35, 14, k.wall2, 0, h + 0.1, 0);
  b.dome(r * 1.52, capCol, 0, h + 0.2, 0, { sy: 0.78 }, 16);
  for (let i = 0; i < 9; i++) {
    const a = rnd() * P * 2;
    const rr = 0.35 + rnd() * 0.55;
    const hh = Math.sqrt(Math.max(0, 1 - rr * rr)) * 0.78 * r * 1.52;
    b.sph(0.16 + rnd() * 0.18, 0xf6efd8, Math.cos(a) * rr * r * 1.5, h + 0.2 + hh * 0.97, Math.sin(a) * rr * r * 1.5, { sy: 0.4 }, 6, 4);
  }
  c.fire.sph(0.2, k.accent, 0, h + 0.2 + 0.78 * r * 1.52 + 0.2, 0, {}, 6, 5);
  frontDoor(c, r * 0.86, { arch: true, dw: 1.15, dh: 1.9, col: 0x3a2a1a, step: false });
  for (let i = 0; i < 2; i++) {
    const a = (i ? 1 : -1) * 0.8;
    c.push(Math.sin(a) * r * 0.82, h * 0.62, Math.cos(a) * r * 0.82, a);
    c.b.cyl(0.52, 0.52, 0.12, 10, k.trim, 0, 0, 0, { rx: P / 2 });
    c.win.cyl(0.42, 0.42, 0.1, 10, k.glow, 0, 0, 0.05, { rx: P / 2 });
    c.pop();
  }
  for (let i = 0; i < 6; i++) {
    const a = 0.6 + i * 0.55;
    b.box(0.9, 0.14, 0.5, k.trim, Math.sin(a) * (r * 0.8 + 0.35), 0.3 + i * (h * 0.11), Math.cos(a) * (r * 0.8 + 0.35), { ry: a });
  }
  for (let i = 0; i < 3; i++) {
    const a = 2.2 + i * 0.9;
    c.b.cyl(0.02, 0.02, 1.0, 4, 0x2f6b3a, Math.sin(a) * r * 1.35, h - 0.3, Math.cos(a) * r * 1.35);
    c.fire.sph(0.16, k.glow, Math.sin(a) * r * 1.35, h - 0.9, Math.cos(a) * r * 1.35, {}, 6, 5);
  }
  c.lamp(0, h * 0.7, r + 0.8, k.glow, 4, 10);
  return h + 0.78 * r * 1.52 + 0.3;
}

const STYLE_FNS: Record<string, (c: Ctx, s: HouseSpec) => number> = {
  timber,
  adobe,
  longhouse,
  forge: forgeHall,
  mushroom: mushroomHouse,
};

/** builds one building in the current placement frame; returns the apex height */
export function buildHouse(c: Ctx, spec: HouseSpec): number {
  const fn = STYLE_FNS[c.kit.style];
  if (fn) return fn(c, spec);
  return buildHouse2(c, spec);
}
