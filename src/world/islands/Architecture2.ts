// Second half of the architecture kits (Skycrag crystal halls, Sakura pagodas, Chronopolis domes, Celestia temples, Nexus monoliths).
import { frontDoor, windowAt } from './Architecture';
import type { Ctx, HouseSpec } from './Architecture';
import { rng } from './Batch';

const P = Math.PI;

function crystalHall(c: Ctx, s: HouseSpec): number {
  const { w, d, h } = s;
  const k = c.kit;
  const b = c.b;
  const rnd = rng(s.seed ?? 5);
  const r = Math.max(w, d) * 0.5;
  b.cyl(r + 0.5, r + 0.85, 0.6, 8, k.base, 0, 0.3, 0);
  b.cyl(r, r + 0.12, h, 8, k.wall, 0, 0.6 + h / 2, 0, { ry: P / 8 });
  b.cyl(r + 0.3, r, 0.35, 8, k.wall2, 0, 0.6 + h, 0, { ry: P / 8 });
  const top = 0.6 + h + 0.15;
  const tall = h * 1.1 + 1.8;
  b.cone(r * 0.55, tall, 6, k.roof, 0, top + tall / 2, 0, { ry: P / 6 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * P * 2 + rnd() * 0.3;
    const sh = 1.3 + rnd() * 1.8;
    const rad = r * (0.72 + rnd() * 0.2);
    b.cone(0.3 + rnd() * 0.3, sh, 5, i % 2 ? k.roof2 : k.roof, Math.cos(a) * rad, top + sh / 2 - 0.1, Math.sin(a) * rad, { rz: -Math.cos(a) * 0.28, rx: Math.sin(a) * 0.28 });
    c.fire.cone(0.09, sh * 0.5, 4, k.accent, Math.cos(a) * rad * 1.06, top + sh * 0.9, Math.sin(a) * rad * 1.06);
  }
  b.tor(r * 0.95, 0.12, k.accent, 0, top + tall * 0.62, 0, { rx: P / 2 + 0.28, rz: 0.1 }, 24);
  c.fire.oct(0.34, k.glow, 0, top + tall + 0.5, 0);
  frontDoor(c, r - 0.08, { dw: 1.4, dh: 2.4, col: 0x2a2140, arch: false, step: true });
  b.cone(0.82, 0.9, 4, k.trim, 0, 2.5 + 0.55, r - 0.08, { ry: P / 4, sz: 0.2 });
  for (const a of [-0.75, 0.75]) {
    c.push(Math.sin(a) * (r + 0.02), 0.6 + h * 0.58, Math.cos(a) * (r + 0.02), a);
    b.box(0.7, 1.9, 0.14, k.trim, 0, 0, 0);
    c.win.box(0.46, 1.6, 0.1, k.glow, 0, 0, 0.05);
    c.pop();
  }
  c.lamp(0, 0.6 + h * 0.5, r + 1.2, k.glow, 4, 10);
  return top + tall;
}

function pagoda(c: Ctx, s: HouseSpec): number {
  const { w, d, h } = s;
  const k = c.kit;
  const b = c.b;
  b.box(w + 1.3, 0.5, d + 1.3, k.base, 0, 0.25, 0);
  b.box(Math.min(3.4, w * 0.5), 0.26, 1.0, k.base, 0, 0.13, d / 2 + 0.95);
  const y0 = 0.5;
  b.box(w - 0.1, h - 0.6, d - 0.1, k.wall, 0, y0 + (h - 0.6) / 2, 0);
  // shoji lattice
  for (let i = 1; i < Math.round(w / 0.7); i++) b.box(0.05, h - 0.9, 0.05, k.wall2, -w / 2 + (w * i) / Math.round(w / 0.7), y0 + (h - 0.6) / 2, d / 2 + 0.03);
  for (const f of [0.3, 0.62]) b.box(w - 0.2, 0.05, 0.05, k.wall2, 0, y0 + (h - 0.6) * f + 0.2, d / 2 + 0.03);
  const nx = Math.max(2, Math.round(w / 2.6));
  for (let i = 0; i <= nx; i++) for (const sz of [-1, 1]) b.cyl(0.17, 0.19, h - 0.4, 8, k.trim, -w / 2 + (w * i) / nx, y0 + (h - 0.4) / 2, sz * (d / 2));
  for (const sx of [-1, 1]) for (const f of [0.5]) b.cyl(0.15, 0.17, h - 0.4, 8, k.trim, sx * (w / 2), y0 + (h - 0.4) / 2, f * 0);
  b.box(w + 0.3, 0.26, d + 0.3, k.trim, 0, y0 + h - 0.45, 0);
  const rh = Math.min(2.4, h * 0.55);
  const rw = w + 2.6;
  const rd = d + 2.6;
  b.box(rw * 0.9, 0.22, rd * 0.9, k.roof2, 0, y0 + h - 0.15, 0);
  b.cone(1, rh, 4, k.roof, 0, y0 + h + rh / 2 - 0.1, 0, { ry: P / 4, sx: rw * 0.73, sz: rd * 0.73 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cone(0.17, 0.8, 5, k.roof2, sx * rw * 0.5, y0 + h + 0.12, sz * rd * 0.5, { rz: -sx * 0.85, rx: sz * 0.85 });
  let top = y0 + h + rh - 0.1;
  if (s.role === 'hall' || s.role === 'keep' || h > 5) {
    const h2 = h * 0.5;
    b.box(w * 0.62, h2, d * 0.62, k.wall, 0, top + h2 / 2, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl(0.14, 0.14, h2, 8, k.trim, sx * w * 0.31, top + h2 / 2, sz * d * 0.31);
    b.box(w * 0.7, 0.2, d * 0.7, k.trim, 0, top + h2, 0);
    const rw2 = w * 0.62 + 2.0;
    const rd2 = d * 0.62 + 2.0;
    b.cone(1, rh * 0.85, 4, k.roof, 0, top + h2 + rh * 0.42, 0, { ry: P / 4, sx: rw2 * 0.73, sz: rd2 * 0.73 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cone(0.14, 0.6, 5, k.roof2, sx * rw2 * 0.5, top + h2 + 0.1, sz * rd2 * 0.5, { rz: -sx * 0.85, rx: sz * 0.85 });
    top += h2 + rh * 0.85;
  }
  b.cyl(0.07, 0.07, 1.8, 6, k.accent2, 0, top + 0.8, 0);
  for (let i = 0; i < 4; i++) b.tor(0.28 - i * 0.04, 0.05, k.accent2, 0, top + 0.35 + i * 0.3, 0, { rx: P / 2 }, 10);
  frontDoor(c, d / 2 + 0.02, { dw: 1.7, dh: 2.2, col: k.wall2, frame: k.trim, x: s.role === 'hall' ? 0 : -w * 0.2 });
  for (let i = 0; i < Math.max(1, Math.round(w / 3.4)); i++) {
    const x = -w / 2 + ((i + 0.5) * w) / Math.max(1, Math.round(w / 3.4));
    if (Math.abs(x - (s.role === 'hall' ? 0 : -w * 0.2)) < 1.4) continue;
    windowAt(c, x, Math.min(2.4, h * 0.55), d / 2 + 0.02, 0, 0.8, 1.2);
  }
  for (const sx of [-1, 1]) {
    c.fire.sph(0.3, k.glow, sx * (w / 2 + 0.1), h - 0.9, d / 2 + 0.2, { sy: 1.25 }, 8, 6);
    c.b.cyl(0.02, 0.02, 0.5, 4, k.trim, sx * (w / 2 + 0.1), h - 0.45, d / 2 + 0.2);
    c.lamp(sx * (w / 2 + 0.1), h - 0.9, d / 2 + 0.4, k.glow, 3.5, 9);
  }
  return top + 1.6;
}

function domeHouse(c: Ctx, s: HouseSpec): number {
  const { w, d, h } = s;
  const k = c.kit;
  const b = c.b;
  const r = Math.max(w, d) * 0.5;
  b.cyl(r + 0.45, r + 0.6, 0.5, 14, k.base, 0, 0.25, 0);
  b.cyl(r, r, h, 14, k.wall, 0, 0.5 + h / 2, 0);
  for (const y of [0.9, 0.5 + h * 0.5, 0.5 + h - 0.1]) b.cyl(r + 0.07, r + 0.07, 0.17, 14, k.trim, 0, y, 0);
  const dr = r * 1.04;
  b.dome(dr, k.roof, 0, 0.5 + h, 0, { sy: 0.88 }, 18);
  for (let i = 0; i < 6; i++) b.tor(dr * 1.005, 0.07, k.trim, 0, 0.5 + h, 0, { ry: (i * P) / 6, sy: 0.88 }, 24);
  b.cyl(0.1, 0.16, 0.9, 6, k.trim, 0, 0.5 + h + dr * 0.88 + 0.4, 0);
  c.fire.sph(0.22, k.glow, 0, 0.5 + h + dr * 0.88 + 1.0, 0, {}, 8, 6);
  for (const a of [-0.78, 0.78]) {
    c.push(Math.sin(a) * (r + 0.02), 0.5 + h * 0.58, Math.cos(a) * (r + 0.02), a);
    b.tor(0.5, 0.1, k.trim, 0, 0, 0.02, {}, 14);
    c.win.cyl(0.46, 0.46, 0.1, 14, k.glow, 0, 0, 0.04, { rx: P / 2 });
    c.pop();
  }
  c.push(0, 1.25, r + 0.02, 0);
  b.cyl(1.0, 1.0, 0.2, 16, k.trim, 0, 0, 0, { rx: P / 2 });
  b.cyl(0.82, 0.82, 0.24, 16, 0x2f3f45, 0, 0, 0.02, { rx: P / 2 });
  b.tor(0.5, 0.06, k.trim, 0, 0, 0.16, {}, 12);
  for (let i = 0; i < 4; i++) b.box(0.06, 1.0, 0.06, k.trim, 0, 0, 0.16, { rz: (i * P) / 4 });
  c.pop();
  b.box(1.9, 0.2, 0.9, k.base, 0, 0.1, r + 0.7);
  const px = r * 0.82;
  b.cyl(0.18, 0.18, h + 1.2, 8, k.trim, px, (h + 1.2) / 2 + 0.3, -r * 0.5);
  b.cyl(0.26, 0.26, 0.4, 8, k.accent, px, h + 1.55, -r * 0.5);
  c.smoke(px, h + 1.9, -r * 0.5);
  c.lamp(0, 2.8, r + 1.0, k.glow, 4, 10);
  return 0.5 + h + dr * 0.88 + 1.3;
}

function temple(c: Ctx, s: HouseSpec): number {
  const { w, d, h } = s;
  const k = c.kit;
  const b = c.b;
  b.box(w + 2.3, 0.35, d + 2.3, k.base, 0, 0.17, 0);
  b.box(w + 1.5, 0.35, d + 1.5, k.wall2, 0, 0.52, 0);
  const y0 = 0.7;
  b.box(w, h, d, k.wall, 0, y0 + h / 2, 0);
  const nc = Math.max(4, Math.round(w / 2.1));
  for (let i = 0; i < nc; i++) {
    const x = -w / 2 + 0.5 + ((w - 1) * i) / (nc - 1);
    for (const z of [d / 2 + 0.95, -d / 2 - 0.95]) {
      b.cyl(0.3, 0.36, h, 10, k.wall2, x, y0 + h / 2, z);
      b.box(0.9, 0.18, 0.9, k.trim, x, y0 + h + 0.09, z);
      b.box(0.85, 0.16, 0.85, k.trim, x, y0 + 0.08, z);
    }
  }
  const ns = Math.max(2, Math.round(d / 2.4));
  for (let i = 1; i < ns; i++) {
    const z = -d / 2 + (d * i) / ns;
    for (const sx of [-1, 1]) {
      b.cyl(0.3, 0.36, h, 10, k.wall2, sx * (w / 2 + 0.95), y0 + h / 2, z);
      b.box(0.9, 0.18, 0.9, k.trim, sx * (w / 2 + 0.95), y0 + h + 0.09, z);
    }
  }
  b.box(w + 2.0, 0.5, d + 2.2, k.wall2, 0, y0 + h + 0.43, 0);
  b.box(w + 2.1, 0.14, d + 2.3, k.trim, 0, y0 + h + 0.75, 0);
  const rh = Math.min(2.8, (w + 2) * 0.2);
  b.prism(w + 2.0, rh, d + 2.2, k.roof, 0, y0 + h + 0.68, 0);
  b.prism(w + 2.2, rh + 0.12, 0.2, k.trim, 0, y0 + h + 0.62, d / 2 + 1.12);
  b.cone(0.26, 0.9, 6, k.trim, 0, y0 + h + 0.68 + rh + 0.3, d / 2 + 1.0);
  frontDoor(c, d / 2 + 0.02, { dw: 1.9, dh: Math.min(3.4, h - 0.5), col: 0xf1e7c4, frame: k.trim, double: true });
  windowAt(c, -w * 0.3, h * 0.58, d / 2 + 0.02, 0, 0.9, 1.7, { arch: true });
  windowAt(c, w * 0.3, h * 0.58, d / 2 + 0.02, 0, 0.9, 1.7, { arch: true });
  const ry = y0 + h + 0.68 + rh;
  b.tor(1.5, 0.14, k.trim, 0, ry + 2.6, 0, { rx: 0.2 }, 28);
  c.fire.sph(0.5, k.glow, 0, ry + 2.6, 0, {}, 10, 8);
  for (let i = 0; i < 8; i++) c.fire.cone(0.07, 0.6, 4, k.glow, Math.cos((i * P) / 4) * 0.95, ry + 2.6 + Math.sin((i * P) / 4) * 0.95, 0, { rz: (i * P) / 4 - P / 2 });
  c.lamp(0, 3.0, d / 2 + 1.3, k.glow, 4, 10);
  return ry + 3.2;
}

function monolithHall(c: Ctx, s: HouseSpec): number {
  const { w, d, h } = s;
  const k = c.kit;
  const b = c.b;
  const rnd = rng(s.seed ?? 9);
  b.box(w + 1.2, 0.4, d + 1.2, k.base, 0, 0.2, 0);
  c.fire.box(w + 1.3, 0.07, d + 1.3, k.accent, 0, 0.42, 0);
  b.box(w, h, d, k.wall, 0, 0.4 + h / 2, 0);
  b.cone(1, h * 0.5, 4, k.wall2, 0, 0.4 + h + h * 0.25, 0, { ry: P / 4, sx: w * 0.74, sz: d * 0.74 });
  for (const x of [-w * 0.32, w * 0.32]) c.fire.box(0.09, h * 0.85, 0.06, k.accent, x, 0.4 + h * 0.5, d / 2 + 0.03);
  for (const y of [0.25, 0.62, 0.9]) c.fire.box(w * 0.7, 0.07, 0.06, k.accent2, 0, 0.4 + h * y, d / 2 + 0.03);
  for (const sx of [-1, 1]) c.fire.box(0.06, h * 0.7, 0.09, k.accent, sx * (w / 2 + 0.03), 0.4 + h * 0.5, 0);
  for (let i = 0; i < 3; i++) {
    const cx = (rnd() - 0.5) * w * 0.8;
    const cy = 0.4 + h + h * 0.5 + 1.2 + i * 0.8;
    const cz = (rnd() - 0.5) * d * 0.6;
    b.box(0.55, 0.55, 0.55, k.wall2, cx, cy, cz, { rx: rnd() * 2, ry: rnd() * 2 });
    c.fire.box(0.3, 0.3, 0.3, k.accent, cx, cy, cz, { rx: rnd() * 2, ry: rnd() * 2 });
  }
  frontDoor(c, d / 2 + 0.02, { dw: 1.5, dh: 2.5, col: 0x06040e, frame: k.trim, step: false });
  c.fire.box(1.6, 0.07, 0.06, k.accent, 0, 2.62, d / 2 + 0.14);
  for (const x of [-w * 0.3, w * 0.3]) windowAt(c, x, h * 0.62, d / 2 + 0.02, 0, 0.5, 1.6);
  c.hearth(0, h * 0.5, d / 2 + 1.4, k.accent, 5, 12);
  return 0.4 + h + h * 0.5 + 3.4;
}

export function buildHouse2(c: Ctx, spec: HouseSpec): number {
  switch (c.kit.style) {
    case 'crystal':
      return crystalHall(c, spec);
    case 'pagoda':
      return pagoda(c, spec);
    case 'dome':
      return domeHouse(c, spec);
    case 'temple':
      return temple(c, spec);
    default:
      return monolithHall(c, spec);
  }
}
