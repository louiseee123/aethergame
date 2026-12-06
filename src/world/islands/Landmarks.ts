// Island landmarks: peripheral rock formations, the gateway over the highway, and two signature structures per island.
import * as THREE from 'three';
import { Batch } from './Batch';
import { BASTION } from '../../data/worldLayout';
import type { BiomeEnv } from './Biomes';

const P = Math.PI;

interface Placed {
  solid: THREE.Mesh | null;
  glow: THREE.Mesh | null;
  y: number;
}

function place(env: BiomeEnv, s: Batch, g: Batch | null, x: number, z: number, o: { r?: number; ry?: number; y?: number } = {}): Placed {
  const r = o.r ?? 4;
  let y = env.h(x, z);
  for (let k = 0; k < 8; k++) y = Math.min(y, env.h(x + Math.cos(k * 0.785) * r, z + Math.sin(k * 0.785) * r));
  y += o.y ?? 0;
  const sm = s.mesh(env.mats.solid);
  const gm = g ? g.mesh(env.mats.glow, false, false) : null;
  for (const m of [sm, gm]) {
    if (m) {
      m.position.set(x, y, z);
      m.rotation.y = o.ry ?? 0;
      env.group.add(m);
    }
  }
  s.dispose();
  g?.dispose();
  return { solid: sm, glow: gm, y };
}

const blob = (b: Batch, r: number, col: number, x: number, y: number, z: number, sy = 0.82): Batch => b.geo(new THREE.IcosahedronGeometry(r, 1), col, x, y, z, { sy });

// ====================================================================================================================
// peripheral formations
// ====================================================================================================================
const FORMS: [number, number, number, number][] = [
  [-82, -52, 9.5, 6.2],
  [84, -46, 10.5, 7.0],
  [-76, 18, 8.8, 5.4],
  [78, 16, 9.2, 5.8],
  [44, BASTION.z + 6, 9.8, 6.8],
  [-42, -96, 10.2, 7.2],
];

function formation(env: BiomeEnv, rnd: () => number, x: number, z: number, rad: number, h: number): void {
  const s = new Batch();
  const g = new Batch();
  const pal = env.pal;
  let top = h;
  // The large outcrop beside the north bastion remains a rock on every island.
  switch (x === 44 && z === BASTION.z + 6 ? 0 : env.island) {
    case 0:
      // Weathered outcrop rather than a flat-topped cylinder: overlapping, irregular
      // boulders with chipped faces, shadowed seams and smaller fallen stones.
      for (let k = 0; k < 8; k++) {
        const angle = k * Math.PI * 2 / 7;
        const dist = k === 0 ? 0 : rad * (.39 + rnd() * .16);
        const geo = new THREE.IcosahedronGeometry(1, 2);
        const pos = geo.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
          const rough = 1 + .12 * Math.sin(px * 9 + py * 13 + pz * 7) + .06 * Math.cos(px * 21 - pz * 17);
          pos.setXYZ(i, px * rough, Math.max(-.7, py * rough), pz * rough);
        }
        geo.computeVertexNormals();
        const scale = k === 0 ? rad * .72 : rad * (.34 + rnd() * .15);
        s.geo(geo, new THREE.Color(pal.rockColor).multiplyScalar(.79 + rnd() * .36).getHex(), Math.cos(angle)*dist, h * (k === 0 ? .45 : .25), Math.sin(angle)*dist,
          { sx: scale, sy: scale * (.65 + rnd() * .2), sz: scale * (.85 + rnd() * .2), ry: rnd() * 6 });
        geo.dispose();
      }
      for (let k = 0; k < 8; k++) {
        const a = rnd() * 6.28, d = rad * (.75 + rnd() * .35);
        const pebble = new THREE.IcosahedronGeometry(.4 + rnd() * .8, 1);
        s.geo(pebble, pal.rockColor, Math.cos(a)*d, .35, Math.sin(a)*d, {sy:.65});
        pebble.dispose();
      }
      break;
    case 1: {
      const cols = [0xd9a366, 0xc4864a, 0xe2b57a, 0xb97a40, 0xd9a366];
      let y = 0;
      let r = rad;
      for (let k = 0; k < 5; k++) {
        const hh = (h / 5) * (1.4 + rnd() * 0.5);
        s.cyl(r * 0.94, r, hh, 12, cols[k], 0, y + hh / 2, 0, { ry: rnd() });
        y += hh;
        r *= 0.92;
      }
      s.cyl(r, r, 0.35, 12, 0xe9c48a, 0, y + 0.17, 0);
      s.cone(rad * 1.3, h * 0.7, 12, 0xc9985a, 0, h * 0.3, 0);
      top = y + 0.4;
      break;
    }
    case 2:
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * P * 2 + rnd();
        const d = k === 0 ? 0 : rad * 0.5;
        const hh = h * (1.3 + rnd() * 1.2);
        s.cone(2.0 + rnd() * 1.4, hh, 6, k % 2 ? 0xbfe8ff : 0xe6f6ff, Math.cos(a) * d, hh / 2, Math.sin(a) * d, { rz: Math.cos(a) * 0.1, rx: -Math.sin(a) * 0.1 });
        g.cone(0.7, hh * 0.5, 6, 0x8fd8ff, Math.cos(a) * d, hh * 0.4, Math.sin(a) * d);
        top = Math.max(top, hh);
      }
      break;
    case 3:
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * P * 2 + rnd() * 0.3;
        const d = rad * (0.15 + rnd() * 0.7);
        const hh = h * (0.8 + rnd() * 1.1);
        s.cyl(1.0, 1.2, hh, 6, k % 2 ? 0x3a3436 : 0x2c2628, Math.cos(a) * d, hh / 2, Math.sin(a) * d, { ry: rnd() });
        if (rnd() > 0.55) g.cyl(0.7, 0.7, 0.08, 6, 0xff6a1a, Math.cos(a) * d, hh + 0.02, Math.sin(a) * d);
        top = Math.max(top, hh);
      }
      break;
    case 4: {
      const capCol = [0x7ee0c0, 0xc9a0ff, 0xff7aa0][Math.floor(rnd() * 3)];
      s.cyl(rad * 0.26, rad * 0.4, h * 1.3, 10, 0xeae4cf, 0, h * 0.65, 0);
      g.dome(rad * 1.05, capCol, 0, h * 1.25, 0, { sy: 0.55 }, 18);
      s.cyl(rad * 1.0, rad * 0.3, 0.6, 18, 0xeae4cf, 0, h * 1.25, 0);
      for (let k = 0; k < 9; k++) {
        const a = k * 2.4;
        const rr = rad * (0.2 + rnd() * 0.6);
        s.sph(0.5, 0xffffff, Math.cos(a) * rr, h * 1.25 + Math.sqrt(Math.max(0, 1 - (rr / rad) ** 2)) * rad * 0.58, Math.sin(a) * rr, { sy: 0.4 }, 6, 4);
      }
      top = h * 1.25 + rad * 0.6;
      break;
    }
    case 5: {
      let r = rad * 0.85;
      let y = 0;
      for (let k = 0; k < 5; k++) {
        const hh = h * (0.3 + rnd() * 0.15);
        s.cyl(r * 0.8, r, hh, 6, k % 2 ? 0x6a5a9a : 0x544a82, (rnd() - 0.5) * 0.8, y + hh / 2, (rnd() - 0.5) * 0.8, { ry: rnd() });
        y += hh;
        r *= 0.8;
      }
      for (let k = 0; k < 4; k++) {
        const a = k * 1.6;
        s.cone(1.1, 5 + rnd() * 3, 6, 0x8a62d8, Math.cos(a) * 1.0, y + 2.6, Math.sin(a) * 1.0, { rz: Math.cos(a) * 0.3, rx: -Math.sin(a) * 0.3 });
        g.cone(0.4, 3, 6, 0xe0b8ff, Math.cos(a) * 1.0, y + 2.6, Math.sin(a) * 1.0, { rz: Math.cos(a) * 0.3, rx: -Math.sin(a) * 0.3 });
      }
      top = y + 6;
      break;
    }
    case 6:
      s.cone(rad * 0.82, h * 1.9, 8, 0x7a8a84, 0, h * 0.95, 0);
      s.cone(rad * 0.5, h * 1.1, 8, 0x8a9a92, rad * 0.25, h * 1.4, 0);
      for (let k = 0; k < 7; k++) {
        const a = k * 0.9 + rnd();
        const rr = rad * (0.45 + rnd() * 0.25);
        s.cyl(0.2, 0.3, 1.6, 6, 0x4a3a30, Math.cos(a) * rr, h * (0.55 - rr / rad * 0.1), Math.sin(a) * rr);
        s.cone(1.0, 2.6, 7, 0x2f5a3a, Math.cos(a) * rr, h * (0.55 - rr / rad * 0.1) + 1.8, Math.sin(a) * rr);
      }
      s.box(1.8, 1.1, 1.8, 0xf5ecdc, rad * 0.25, h * 1.95, 0);
      s.cone(1.9, 1.1, 4, 0x3d4a5c, rad * 0.25, h * 1.95 + 1.1, 0, { ry: P / 4 });
      top = h * 2.2;
      break;
    case 7: {
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * P * 2 + rnd();
        blob(s, rad * (0.45 + rnd() * 0.35), 0xc9b88a, Math.cos(a) * rad * 0.45, h * 0.3, Math.sin(a) * rad * 0.45, 0.8);
      }
      const cc = [0xff7a8a, 0xff9a3a, 0xb070e0, 0x3ac8c0, 0xf0d040];
      for (let k = 0; k < 16; k++) {
        const a = rnd() * P * 2;
        const rr = rad * (0.2 + rnd() * 0.6);
        const lean = 0.3 + rnd() * 0.4;
        s.cyl(0.25, 0.4, 2.2 + rnd() * 1.5, 6, cc[k % 5], Math.cos(a) * rr, h * 0.55, Math.sin(a) * rr, { rz: Math.cos(a) * lean, rx: -Math.sin(a) * lean });
      }
      top = h * 0.9;
      break;
    }
    case 8: {
      s.box(rad * 1.9, h * 0.35, rad * 1.9, 0xf1ebdc, 0, h * 0.175, 0);
      s.box(rad * 1.6, h * 0.3, rad * 1.6, 0xe6dec8, 0, h * 0.5, 0);
      s.box(rad * 1.7, h * 0.07, rad * 1.7, 0xd9a82a, 0, h * 0.34, 0);
      s.box(rad * 1.2, h * 0.3, rad * 1.2, 0xf1ebdc, 0, h * 0.8, 0);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * P * 2;
        s.cyl(0.45, 0.5, h * 0.7, 10, 0xf4efe4, Math.cos(a) * rad * 0.42, h * 0.95 + h * 0.35, Math.sin(a) * rad * 0.42);
      }
      g.sph(1.0, 0xffd23a, 0, h * 1.6, 0, {}, 10, 8);
      top = h * 1.9;
      break;
    }
    default:
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * P * 2 + rnd() * 0.3;
        const hh = h * (1.4 + rnd() * 1.0);
        s.box(1.9, hh, 0.85, k % 2 ? 0x3a3470 : 0x2c2658, Math.cos(a) * rad * 0.55, hh / 2, Math.sin(a) * rad * 0.55, { ry: -a, rz: 0.1 });
        g.box(0.07, hh * 0.95, 0.9, k % 2 ? 0x22d3ee : 0xe879f9, Math.cos(a) * rad * 0.55 + Math.cos(a) * 0.0, hh / 2, Math.sin(a) * rad * 0.55, { ry: -a, rz: 0.1 });
        top = Math.max(top, hh);
      }
  }
  const p = place(env, s, g, x, z, { r: rad });
  if (p.solid) env.occlude(p.solid);
  env.collide(x - rad * 0.75, x + rad * 0.75, z - rad * 0.75, z + rad * 0.75, p.y + top, true);
  env.taken.push({ x, z, r: rad + 2 });
}

// ====================================================================================================================
// the gateway over the highway at (0, -56)
// ====================================================================================================================
function gateway(env: BiomeEnv, rnd: () => number): void {
  const s = new Batch();
  const g = new Batch();
  const pal = env.pal;
  const legs = (w: number, hh: number, d: number, col: number): void => {
    s.box(w, hh, d, col, -8.1, hh / 2, 0);
    s.box(w, hh, d, col, 8.1, hh / 2, 0);
  };
  switch (env.island) {
    case 0: {
      // A weathered, continuous stone span, with irregular facets and broken shoulders.
      const span = new THREE.TorusGeometry(8.6, 1.7, 8, 32, P);
      const vertices = span.attributes.position;
      for (let i = 0; i < vertices.count; i++) {
        const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i);
        const rough = 1 + 0.07 * Math.sin(x * 1.13 + y * 1.7) + 0.055 * Math.cos(x * 2.1 - y * 0.9 + z);
        vertices.setXYZ(i, x * rough, y * rough, z * (0.86 + 0.18 * Math.sin(x * 0.7 + y)));
      }
      span.computeVertexNormals();
      s.geo(span, pal.rockColor, 0, 0, 0, { sy: 1.02 });
      span.dispose();
      const stone = new THREE.IcosahedronGeometry(1, 1);
      const hues = [pal.rockColor, 0x777d70, 0x818475];
      for (let i = 0; i < 15; i++) {
        const a = (0.08 + rnd() * 0.84) * P;
        const radius = 8.6 + (rnd() - 0.5) * 1.5;
        s.geo(stone, hues[i % hues.length], Math.cos(a) * radius, Math.sin(a) * radius, (rnd() - 0.5) * 1.4,
          { sx: 0.9 + rnd() * 0.8, sy: 0.9 + rnd() * 0.7, sz: 1 + rnd() * 0.65, ry: rnd() * P, rz: rnd() * P });
      }
      for (const side of [-1, 1]) {
        for (let j = 0; j < 4; j++) {
          s.geo(stone, hues[(j + 1) % hues.length], side * (8.8 + j * 0.35), 0.6 + j * 0.85, (j % 2 ? 1 : -1) * 0.9,
            { sx: 1.5, sy: 1.1, sz: 1.35, ry: rnd() * P, rz: side * 0.2 });
        }
        s.sph(1.0, pal.hillColor, side * 9.25, 3.4, 0.55, { sx: 1.1, sy: 0.16, sz: 0.85 }, 7, 5);
      }
      stone.dispose();
      break;
    }
    case 1:
      s.geo(new THREE.TorusGeometry(9.2, 1.7, 12, 30, P), 0xd9a366, 0, 0, 0, { sy: 0.9, sz: 0.75 });
      s.geo(new THREE.TorusGeometry(9.2, 1.1, 12, 30, P), 0xc4864a, 0, 0, 0.3, { sy: 0.9, sz: 0.8 });
      legs(3.4, 2.2, 3.0, 0xc9985a);
      break;
    case 2:
      s.geo(new THREE.TorusGeometry(9.2, 1.5, 6, 28, P), 0xcdeaff, 0, 0, 0, { sy: 0.92, sz: 0.7 });
      for (let k = 0; k < 14; k++) {
        const a = 0.35 + (k / 13) * (P - 0.7);
        const ix = Math.cos(a) * 8.4;
        const iy = Math.sin(a) * 8.4 * 0.92;
        s.cone(0.22 + rnd() * 0.14, 1.2 + rnd() * 2.2, 5, 0xe6f6ff, ix, iy - 0.9, 0, { rx: P });
      }
      g.geo(new THREE.TorusGeometry(9.2, 0.25, 6, 28, P), 0x8fd8ff, 0, 0, 0.3, { sy: 0.92 });
      legs(3.0, 2.4, 3.0, 0xbfe0f4);
      break;
    case 3:
      s.geo(new THREE.TorusGeometry(9.2, 1.4, 8, 30, P), 0x1d1819, 0, 0, 0, { sy: 0.9, sz: 0.75 });
      g.geo(new THREE.TorusGeometry(8.2, 0.22, 6, 30, P), 0xff6a1a, 0, 0, 0.9, { sy: 0.9 });
      g.geo(new THREE.TorusGeometry(8.2, 0.22, 6, 30, P), 0xff6a1a, 0, 0, -0.9, { sy: 0.9 });
      legs(3.2, 2.4, 3.2, 0x2a2224);
      for (let k = 0; k < 4; k++) g.box(0.08, 1.5, 0.08, 0xff6a1a, k % 2 ? 8 : -8, 0.9, 1.6 - (k >> 1) * 3.2, { rz: rnd() - 0.5 });
      break;
    case 4:
      for (let k = 0; k < 3; k++) {
        s.geo(new THREE.TorusGeometry(9.2 - k * 0.2, 0.9 - k * 0.15, 6, 26, P), k % 2 ? 0x5a4a34 : 0x4a3a28, 0, 0, (k - 1) * 0.55, { sy: 0.9, rz: (k - 1) * 0.06 });
      }
      for (let k = 0; k < 9; k++) {
        const a = 0.2 + (k / 8) * (P - 0.4);
        blob(s, 0.9 + rnd() * 0.5, 0x2f6b3a, Math.cos(a) * 9.2, Math.sin(a) * 9.2 * 0.9 + 0.3, (rnd() - 0.5) * 1.2, 0.7);
        if (k % 2) s.cyl(0.03, 0.04, 2 + rnd() * 2, 4, 0x5aa050, Math.cos(a) * 8.6, Math.sin(a) * 8.6 * 0.9 - 1.2, 0.2);
      }
      for (let k = 0; k < 4; k++) g.dome(0.8 + rnd() * 0.4, k % 2 ? 0xc9a0ff : 0x7ee0c0, k < 2 ? -9 : 9, 0.6, (k % 2) * 1.6 - 0.8, { sy: 0.6 }, 10);
      break;
    case 5:
      s.cone(2.4, 18, 6, 0x8a62d8, -9, 9, 0, { rz: -0.42 });
      s.cone(2.4, 18, 6, 0x7a52c8, 9, 9, 0, { rz: 0.42 });
      g.cone(0.9, 11, 6, 0xe0b8ff, -9, 7, 0, { rz: -0.42 });
      g.cone(0.9, 11, 6, 0xe0b8ff, 9, 7, 0, { rz: 0.42 });
      g.oct(1.5, 0x9fe3ff, 0, 15.5, 0, { sy: 1.7 });
      s.cone(1.2, 6, 5, 0x5a82e0, -12, 3, 1.5, { rz: -0.2 });
      s.cone(1.2, 5, 5, 0xc860c8, 12.5, 2.5, -1.5, { rz: 0.2 });
      break;
    case 6: {
      const red = 0xc2301f;
      const blk = 0x1b1b1f;
      s.cyl(0.85, 1.0, 9.2, 10, red, -7.6, 4.6, 0);
      s.cyl(0.85, 1.0, 9.2, 10, red, 7.6, 4.6, 0);
      s.box(18, 0.75, 1.0, red, 0, 7.8, 0);
      s.box(21, 0.9, 1.5, blk, 0, 9.5, 0);
      s.box(1.8, 0.9, 1.5, blk, -11.4, 10.0, 0, { rz: 0.35 });
      s.box(1.8, 0.9, 1.5, blk, 11.4, 10.0, 0, { rz: -0.35 });
      s.box(0.9, 1.4, 1.0, red, 0, 8.55, 0);
      s.box(2.4, 0.5, 2.4, blk, -7.6, 0.25, 0);
      s.box(2.4, 0.5, 2.4, blk, 7.6, 0.25, 0);
      g.sph(0.4, 0xffe0a0, -5.6, 7.2, 0.4, {}, 6, 5);
      g.sph(0.4, 0xffe0a0, 5.6, 7.2, 0.4, {}, 6, 5);
      break;
    }
    case 7:
      s.geo(new THREE.TorusGeometry(9.2, 1.2, 8, 28, P * 0.78), 0xcfd8d0, 0, 0, 0, { sy: 0.9, sz: 0.8 });
      legs(2.6, 3.2, 2.8, 0xbac8c0);
      for (let k = 0; k < 12; k++) {
        const a = rnd() * P;
        s.cyl(0.15, 0.25, 1.4 + rnd() * 1.4, 5, [0xff7a8a, 0xff9a3a, 0xb070e0][k % 3], Math.cos(a) * 9.2, Math.sin(a) * 8.3 + 0.5, (rnd() - 0.5) * 1.5, { rz: (rnd() - 0.5) });
      }
      g.sph(0.5, 0x9ff0ff, 0, 8.4, 0.8, {}, 6, 5);
      break;
    case 8:
      s.box(3.6, 10, 4.0, 0xf1ebdc, -8.2, 5, 0);
      s.box(3.6, 10, 4.0, 0xf1ebdc, 8.2, 5, 0);
      s.box(20.6, 2.6, 4.4, 0xf4efe4, 0, 11.3, 0);
      s.box(21.0, 0.5, 4.8, 0xd9a82a, 0, 12.8, 0);
      s.box(21.0, 0.5, 4.8, 0xd9a82a, 0, 10.0, 0);
      s.box(14, 2.4, 3.6, 0xeee6d2, 0, 14.2, 0);
      for (let k = 0; k < 4; k++) s.cyl(0.4, 0.45, 8.5, 10, 0xfaf6ec, k < 2 ? -6.9 : 6.9, 4.5, k % 2 ? 2.4 : -2.4);
      g.cyl(2.2, 2.2, 0.4, 20, 0xffd23a, 0, 17, 0, { rx: P / 2 });
      g.tor(2.8, 0.2, 0xffe08a, 0, 17, 0, {}, 20);
      break;
    default:
      s.box(2.6, 12, 1.3, 0x3a3470, -8.2, 6, 0);
      s.box(2.6, 12, 1.3, 0x3a3470, 8.2, 6, 0);
      g.box(0.1, 11.6, 1.4, 0x22d3ee, -6.9, 6, 0);
      g.box(0.1, 11.6, 1.4, 0x22d3ee, 6.9, 6, 0);
      g.box(0.1, 11.6, 1.4, 0xe879f9, -9.5, 6, 0);
      g.box(0.1, 11.6, 1.4, 0xe879f9, 9.5, 6, 0);
      g.tor(7.0, 0.35, 0x22d3ee, 0, 8.2, 0, {}, 40);
      g.tor(5.6, 0.12, 0xe879f9, 0, 8.2, 0, {}, 40);
  }
  const p = place(env, s, g, 0, -56, { r: 9.5, y: -0.4 });
  if (p.solid) p.solid.castShadow = true;
  for (const sx of [-1, 1]) env.collide(sx * 8.1 - 1.9, sx * 8.1 + 1.9, -58, -54, p.y + 12, false);
}

// ====================================================================================================================
// signature landmarks (two per island)
// ====================================================================================================================
interface LM {
  x: number;
  z: number;
  r: number;
  /** collider half-size (default 0.55 x r) */
  cr?: number;
  build: (s: Batch, g: Batch) => { top: number; solid?: boolean } | void;
  after?: (p: Placed) => void;
}

function landmarkList(env: BiomeEnv, rnd: () => number): LM[] {
  const L1 = { x: -38, z: 40 };
  const L2 = { x: 46, z: 42 };
  switch (env.island) {
    case 0:
      return [
        {
          ...L1,
          r: 9,
          build: (s, g) => {
            for (let k = 0; k < 8; k++) {
              const a = (k / 8) * P * 2;
              const hh = 4 + rnd() * 1.4;
              s.box(1.3, hh, 0.9, 0x8a8f94, Math.cos(a) * 7, hh / 2, Math.sin(a) * 7, { ry: -a + P / 2, rz: (rnd() - 0.5) * 0.06 });
              s.prism(1.3, 0.6, 0.9, 0x8a8f94, Math.cos(a) * 7, hh, Math.sin(a) * 7, { ry: -a + P / 2 });
              if (k % 2) g.box(0.08, 0.9, 0.02, 0x7dd3fc, Math.cos(a) * 6.55, hh * 0.6, Math.sin(a) * 6.55, { ry: -a + P / 2 });
            }
            s.box(3.4, 0.9, 1.8, 0x9a9fa4, 0, 0.45, 0);
            g.box(2.6, 0.06, 0.8, 0x7dd3fc, 0, 0.93, 0);
            s.cyl(4.6, 5, 0.2, 20, 0x6f7a70, 0, 0.05, 0);
          },
        },
        {
          ...L2,
          r: 8,
          build: (s, g) => {
            s.cyl(2.0, 3.0, 8, 10, 0x5a4030, 0, 4, 0);
            for (let k = 0; k < 6; k++) {
              const a = (k / 6) * P * 2;
              s.cyl(0.35, 0.8, 6, 6, 0x5a4030, Math.cos(a) * 2.8, 0.8, Math.sin(a) * 2.8, { rz: Math.cos(a) * 0.5, rx: -Math.sin(a) * 0.5 });
            }
            for (let k = 0; k < 5; k++) {
              const a = (k / 5) * P * 2;
              s.cyl(0.4, 0.7, 5, 6, 0x5a4030, Math.cos(a) * 1.6, 8.2, Math.sin(a) * 1.6, { rz: Math.cos(a) * 0.9, rx: -Math.sin(a) * 0.9 });
            }
            for (let k = 0; k < 11; k++) {
              const a = (k / 11) * P * 2 + rnd();
              blob(s, 3.4 + rnd() * 1.6, k % 2 ? 0x4a8a3c : 0x3f7d3a, Math.cos(a) * 4.2, 10.5 + rnd() * 3, Math.sin(a) * 4.2);
            }
            blob(s, 5, 0x4a8a3c, 0, 14, 0);
            s.cyl(3.0, 3.0, 0.3, 10, 0x8a6a45, 0, 7.5, 0);
            s.box(2.6, 2, 2.6, 0xd8c7a0, 0, 8.6, 0);
            s.prism(3.2, 1.3, 3.0, 0x8a3a2c, 0, 9.6, 0);
            for (let k = 0; k < 6; k++) g.sph(0.14, 0xffd98a, Math.cos(k * 1.05) * 3.6, 7.0 - (k % 2) * 0.4, Math.sin(k * 1.05) * 3.6, {}, 5, 4);
            g.box(0.5, 0.7, 0.05, 0xffd98a, 0, 8.4, 1.32);
          },
        },
      ];
    case 1:
      return [
        {
          ...L1,
          x: -44,
          r: 17,
          cr: 14.5,
          build: (s, g) => {
            for (let k = 0; k < 7; k++) {
              const w = 28 - k * 3.6;
              s.box(w, 2.3, w, k % 2 ? 0xe2b57a : 0xd9a366, 0, 1.15 + k * 2.3, 0);
              s.box(w + 0.3, 0.25, w + 0.3, 0xc4864a, 0, 2.3 + k * 2.3 - 0.1, 0);
            }
            g.cone(1.9, 3.6, 4, 0xffd23a, 0, 7 * 2.3 + 1.8, 0, { ry: P / 4 });
            s.box(4.2, 5.0, 1.0, 0x20150e, 0, 2.5, 14.0);
            g.box(3.0, 0.18, 0.1, 0xffd23a, 0, 5.2, 14.0);
            for (const sx of [-1, 1]) {
              s.box(1.4, 12, 1.4, 0xd9a366, sx * 8, 6, 17);
              s.prism(1.4, 1.6, 1.4, 0xffd23a, sx * 8, 12, 17);
            }
            return { top: 18 };
          },
        },
        {
          ...L2,
          r: 8,
          build: (s, g) => {
            const sand = 0xd9b27a;
            const sand2 = 0xcaa068;
            const dark = 0x15100c;
            const blue = 0x1a3a8a;
            s.sph(5.4, sand, 0, 5.6, 0, { sy: 1.12 }, 14, 10);
            s.box(5.4, 6.0, 1.8, sand2, 0, 5.4, 4.6);
            s.box(1.4, 3.0, 2.2, sand, 0, 4.9, 5.9);
            s.box(5.2, 0.7, 1.4, sand, 0, 7.5, 5.2);
            for (const sx of [-1, 1]) {
              s.box(1.5, 0.8, 1.0, dark, sx * 1.8, 6.5, 5.45);
              s.box(0.8, 0.35, 0.3, 0xffd23a, sx * 1.8, 6.5, 6.0);
            }
            s.box(3.0, 0.5, 0.9, dark, 0, 3.0, 5.5);
            s.box(1.2, 2.8, 1.2, blue, 0, 1.4, 5.0);
            s.box(1.0, 0.4, 1.3, 0xd9a82a, 0, 2.7, 5.0);
            for (const sx of [-1, 1]) {
              s.box(1.9, 7.2, 4.2, blue, sx * 5.0, 4.2, 1.2, { rz: sx * 0.08 });
              for (let k = 0; k < 4; k++) s.box(2.0, 0.45, 4.3, 0xd9a82a, sx * 5.0, 1.8 + k * 1.6, 1.2, { rz: sx * 0.08 });
            }
            s.box(6.6, 0.8, 1.6, 0xd9a82a, 0, 8.7, 4.4);
            s.cone(0.9, 2.2, 6, 0xd9a82a, 0, 9.8, 5.0);
            s.box(2.2, 2.2, 3.0, sand, 0, 8.6, 1.2);
            for (let k = 0; k < 6; k++) s.geo(new THREE.DodecahedronGeometry(0.8 + rnd() * 0.9, 0), 0xc9985a, (rnd() - 0.5) * 12, 0.5, (rnd() - 0.5) * 10);
            g.sph(0.3, 0xffd23a, 0, 10.4, 5.0);
            return { top: 6 };
          },
        },
        {
          ...L2,
          r: 10,
          build: (s, g) => {
            for (let k = 0; k < 7; k++) {
              const a = (k / 7) * P * 2;
              const hh = 5 + rnd() * 2;
              s.box(1.4, hh, 0.9, 0x7a8590, Math.cos(a) * 8, hh / 2, Math.sin(a) * 8, { ry: -a + P / 2, rz: (rnd() - 0.5) * 0.08 });
              g.box(0.09, 1.6, 0.03, 0x7ad4ff, Math.cos(a) * 7.5, hh * 0.65, Math.sin(a) * 7.5, { ry: -a + P / 2 });
              g.box(0.5, 0.09, 0.03, 0x7ad4ff, Math.cos(a) * 7.5, hh * 0.7, Math.sin(a) * 7.5, { ry: -a + P / 2 });
            }
            s.cyl(2.0, 2.6, 1.2, 8, 0x8a96a2, 0, 0.6, 0);
            g.oct(1.5, 0x9fe8ff, 0, 3.0, 0, { sy: 1.8 });
            g.tor(2.4, 0.08, 0x7ad4ff, 0, 1.6, 0, { rx: P / 2 }, 20);
          },
          after: (p) => {
            if (p.glow) env.animators.push((t) => (p.glow!.rotation.y = t * 0.4));
          },
        },
      ];
    case 3:
      return [
        {
          x: -98,
          z: 34,
          r: 30,
          build: (s, g) => {
            s.cyl(9, 36, 30, 16, 0x34292b, 0, 15, 0);
            s.cyl(9.8, 11.5, 3.4, 16, 0x1d1618, 0, 31.4, 0);
            g.cyl(8.4, 8.4, 0.3, 16, 0xff7a1a, 0, 32.2, 0);
            for (let k = 0; k < 8; k++) {
              const a = (k / 8) * P * 2 + rnd() * 0.5;
              g.push(0, 0, 0, -a);
              g.box(37.5, 0.16, 1.0 + rnd() * 0.9, 0xff6a1a, 22.9, 15.3, 0, { rz: -0.84 });
              g.pop();
            }
            return { top: 36, solid: false };
          },
          after: (p) => {
            env.light(p.solid!.position.x, p.y + 36, p.solid!.position.z, 0xff6a1a, 6, 80, 'fire');
            for (let k = 0; k < 6; k++) env.smoke(new THREE.Vector3(p.solid!.position.x + (rnd() - 0.5) * 8, p.y + 33.2, p.solid!.position.z + (rnd() - 0.5) * 8));
          },
        },
        {
          ...L2,
          r: 8,
          build: (s, g) => {
            const iron = 0x3a3d46;
            s.cyl(3.0, 4.0, 3.2, 8, 0x2c2e36, 0, 1.6, 0);
            s.box(8, 2.4, 3.6, iron, 0, 4.4, 0);
            s.cone(1.5, 4, 6, iron, 5.8, 4.4, 0, { rz: -P / 2 });
            s.box(5, 0.8, 3.0, 0x4a4d56, -1, 6.0, 0);
            g.box(5.4, 0.1, 2.4, 0xff7a1a, -1, 6.45, 0);
            s.cyl(1.8, 2.4, 15, 10, 0x2c2628, -7.5, 7.5, -3);
            g.cyl(1.4, 1.4, 0.2, 10, 0xff7a1a, -7.5, 15.1, -3);
            for (let k = 0; k < 5; k++) s.box(3 + rnd() * 2, 2 + rnd() * 3, 0.9, 0x34302f, 8 - k * 4, 1.5 + rnd(), -6 + rnd() * 2, { ry: rnd() * 0.5 });
            s.tor(2.4, 0.4, 0x6a5a3a, 6.5, 2.6, 4, { rx: 0.3 }, 14);
            return { top: 8 };
          },
          after: (p) => {
            const px = p.solid!.position.x;
            const pz = p.solid!.position.z;
            env.light(px - 7.5, p.y + 16, pz - 3, 0xff7a1a, 3, 40, 'fire');
            env.smoke(new THREE.Vector3(px - 7.5, p.y + 15.6, pz - 3));
            env.smoke(new THREE.Vector3(px - 7.0, p.y + 15.6, pz - 3));
          },
        },
      ];
    case 4:
      return [
        {
          ...L1,
          r: 8,
          build: (s, g) => {
            s.cyl(4.0, 5.5, 14, 12, 0x4a3a28, 0, 7, 0);
            for (let k = 0; k < 7; k++) {
              const a = (k / 7) * P * 2;
              s.cyl(0.7, 1.4, 7, 6, 0x3e3022, Math.cos(a) * 5, 1.5, Math.sin(a) * 5, { rz: Math.cos(a) * 0.7, rx: -Math.sin(a) * 0.7 });
            }
            for (let k = 0; k < 9; k++) {
              const a = (k / 9) * P * 2 + rnd();
              blob(s, 5 + rnd() * 2, k % 2 ? 0x2f6b3a : 0x3a7d44, Math.cos(a) * 5.5, 16.5 + rnd() * 3, Math.sin(a) * 5.5, 0.7);
            }
            s.box(2.6, 4.0, 1.4, 0x120e08, 0, 2.2, 5.2);
            g.box(2.0, 3.2, 0.2, 0xffd98a, 0, 2.0, 4.6);
            for (let k = 0; k < 6; k++) {
              const a = k * 1.05;
              s.cyl(0.03, 0.04, 3 + rnd() * 2, 4, 0x5aa050, Math.cos(a) * 8, 14, Math.sin(a) * 8);
              g.sph(0.2, 0x9dff9a, Math.cos(a) * 8, 12.5 - rnd(), Math.sin(a) * 8, {}, 5, 4);
            }
            return { top: 14 };
          },
        },
        {
          ...L2,
          r: 12,
          build: (s, g) => {
            const caps = [0x7ee0c0, 0xc9a0ff, 0xff7aa0, 0x7ee0c0, 0xc9a0ff, 0xffb86a, 0x7ee0c0, 0xc9a0ff];
            for (let k = 0; k < 8; k++) {
              const a = (k / 8) * P * 2;
              const hh = 4 + rnd() * 3;
              const cr = 2.6 + rnd() * 1.0;
              s.cyl(0.5, 0.7, hh, 8, 0xeae4cf, Math.cos(a) * 9, hh / 2, Math.sin(a) * 9);
              g.dome(cr, caps[k], Math.cos(a) * 9, hh - 0.1, Math.sin(a) * 9, { sy: 0.6 }, 12);
              s.cyl(cr, 0.6, 0.3, 12, 0xeae4cf, Math.cos(a) * 9, hh - 0.1, Math.sin(a) * 9);
            }
            g.cyl(4.2, 4.2, 0.12, 20, 0x9dff9a, 0, 0.12, 0);
            g.cone(0.9, 4, 5, 0xe879f9, 0, 2, 0);
            for (let k = 0; k < 10; k++) g.sph(0.14, 0x9dff9a, (rnd() - 0.5) * 7, 0.3 + rnd() * 3, (rnd() - 0.5) * 7, {}, 5, 4);
          },
        },
      ];
    case 5:
      return [
        {
          ...L1,
          r: 9,
          build: (s, g) => {
            blob(s, 7.5, 0x5d5084, 0, 2.4, 0, 0.62);
            const cols = [0x8a62d8, 0x5a82e0, 0xc860c8, 0x8a62d8, 0x7a52c8];
            const glows = [0xe0b8ff, 0x9fe3ff, 0xffc0ff, 0xe0b8ff, 0xb48cff];
            for (let k = 0; k < 11; k++) {
              const a = (k / 11) * P * 2 + rnd() * 0.4;
              const d = k === 0 ? 0 : 2.0 + rnd() * 2.6;
              const hh = (k === 0 ? 11 : 5 + rnd() * 5);
              const lean = k === 0 ? 0.05 : 0.2 + rnd() * 0.4;
              s.cone(1.0 + rnd() * 0.7, hh, 6, cols[k % 5], Math.cos(a) * d, 4.2 + hh / 2, Math.sin(a) * d, { rz: Math.cos(a) * lean, rx: -Math.sin(a) * lean });
              g.cone(0.45, hh * 0.65, 6, glows[k % 5], Math.cos(a) * d, 4.2 + hh * 0.45, Math.sin(a) * d, { rz: Math.cos(a) * lean, rx: -Math.sin(a) * lean });
            }
            return { top: 12 };
          },
        },
        {
          ...L2,
          r: 8,
          build: (s, g) => {
            let y = 0;
            for (let k = 0; k < 6; k++) {
              const r = 4.4 - k * 0.2;
              s.cyl(r, r + 0.15, 3, 10, k % 2 ? 0x6a5a9a : 0x544a82, (rnd() - 0.5) * 0.3, y + 1.5, 0, { ry: rnd() });
              s.cyl(r + 0.25, r + 0.25, 0.3, 10, 0xd9a82a, 0, y + 3.05, 0);
              for (let w = 0; w < 3; w++) g.box(0.4, 1.2, 0.1, 0xe0b8ff, Math.cos(w * 2.1 + k) * r, y + 1.6, Math.sin(w * 2.1 + k) * r, { ry: -(w * 2.1 + k) + P / 2 });
              y += 3.2;
            }
            for (let k = 0; k < 6; k++) {
              const a = (k / 6) * P * 2;
              s.box(1.0, 2.2 + rnd() * 2.6, 1.0, 0x544a82, Math.cos(a) * 2.8, y + 1.3, Math.sin(a) * 2.8, { rz: Math.cos(a) * 0.12, rx: -Math.sin(a) * 0.12 });
            }
            for (let k = 0; k < 3; k++) {
              s.box(1.6, 1.4, 1.6, 0x6a5a9a, Math.cos(k * 2.1) * 6.5, y + 3 + k * 1.5, Math.sin(k * 2.1) * 6.5, { rz: 0.3 });
              g.cone(0.45, 1.2, 5, 0xe0b8ff, Math.cos(k * 2.1) * 6.5, y + 2 + k * 1.5, Math.sin(k * 2.1) * 6.5, { rx: P });
            }
            return { top: y + 3 };
          },
        },
      ];
    case 6:
      return [
        {
          ...L1,
          r: 9,
          build: (s, g) => {
            s.box(14, 1.2, 14, 0x8a8a8a, 0, 0.6, 0);
            s.box(8, 0.5, 5, 0x9a9a9a, 0, 0.3, 8.8);
            let y = 1.2;
            for (let k = 0; k < 5; k++) {
              const w = 8 - k * 1.1;
              s.box(w, 2.6, w, 0xf5ecdc, 0, y + 1.3, 0);
              for (const sx of [-1, 1]) for (const sz of [-1, 1]) s.cyl(0.22, 0.22, 2.6, 8, 0xc2301f, (sx * w) / 2, y + 1.3, (sz * w) / 2);
              s.cone(w * 0.9, 1.8, 4, 0x3d4a5c, 0, y + 2.6 + 0.9, 0, { ry: P / 4 });
              g.box(w * 0.4, 0.6, 0.1, 0xffe0a0, 0, y + 1.4, w / 2 + 0.01);
              y += 3.4;
            }
            s.cyl(0.18, 0.28, 5, 8, 0xd9a82a, 0, y + 1.6, 0);
            for (let k = 0; k < 4; k++) s.tor(0.45 - k * 0.07, 0.07, 0xd9a82a, 0, y + 0.4 + k * 0.75, 0, { rx: P / 2 }, 10);
            return { top: y + 4 };
          },
        },
        {
          ...L2,
          r: 10,
          build: (s, g) => {
            s.box(7, 0.6, 5.4, 0xcfc2ad, 0, 0.3, 0);
            s.box(6, 2.8, 4.4, 0xf5ecdc, 0, 2.0, 0);
            for (const sx of [-1, 1]) for (const sz of [-1, 1]) s.cyl(0.2, 0.2, 2.8, 8, 0xc2301f, sx * 3.0, 2.0, sz * 2.2);
            s.prism(7.6, 2.6, 6.4, 0x3d4a5c, 0, 3.4, 0);
            g.box(1.2, 1.4, 0.1, 0xffe0a0, 0, 1.8, 2.25);
            for (let k = 0; k < 3; k++) {
              const zz = 5 + k * 3.4;
              s.cyl(0.3, 0.3, 4.2, 8, 0xc2301f, -1.6, 2.1, zz);
              s.cyl(0.3, 0.3, 4.2, 8, 0xc2301f, 1.6, 2.1, zz);
              s.box(4.6, 0.3, 0.5, 0xc2301f, 0, 3.9, zz);
              s.box(5.4, 0.3, 0.6, 0x1b1b1f, 0, 4.4, zz);
            }
            for (let k = 0; k < 4; k++) {
              s.box(0.7, 0.2, 0.7, 0xa9a79f, k % 2 ? 3.2 : -3.2, 0.1, 5 + (k >> 1) * 5);
              g.box(0.34, 0.3, 0.34, 0xffd98a, k % 2 ? 3.2 : -3.2, 0.8, 5 + (k >> 1) * 5);
              s.cyl(0.1, 0.12, 0.7, 6, 0xa9a79f, k % 2 ? 3.2 : -3.2, 0.4, 5 + (k >> 1) * 5);
            }
            return { top: 6 };
          },
        },
      ];
    case 7:
      return [
        {
          ...L1,
          r: 9,
          build: (s, g) => {
            s.cyl(7.4, 7.4, 1.0, 36, 0xc99e32, 0, 4.2, 0, { rx: P / 2 });
            s.cyl(6.4, 6.4, 1.1, 36, 0xefe4c0, 0, 4.2, 0.1, { rx: P / 2 });
            for (let k = 0; k < 24; k++) {
              const a = (k / 24) * P * 2;
              s.box(0.7, 0.7, 0.8, 0xc99e32, Math.cos(a) * 7.7, 4.2 + Math.sin(a) * 7.7, 0, { rz: a });
            }
            for (let k = 0; k < 12; k++) {
              const a = (k / 12) * P * 2;
              s.box(0.25, k % 3 === 0 ? 1.3 : 0.8, 0.2, 0x2a2018, Math.cos(a) * 5.4, 4.2 + Math.sin(a) * 5.4, 0.7, { rz: a - P / 2 });
            }
            s.box(0.35, 4.6, 0.25, 0x2a2018, 0.6, 5.9, 0.8, { rz: -0.4 });
            s.box(0.28, 3.4, 0.25, 0x2a2018, -1.2, 3.9, 0.8, { rz: 1.2 });
            g.sph(0.5, 0x9ff0ff, 0, 4.2, 0.9, {}, 8, 6);
            s.box(14, 1.6, 4, 0x57706f, 0, 0.3, -1.2);
            for (let k = 0; k < 8; k++) s.cyl(0.2, 0.35, 1.6 + rnd() * 1.5, 5, [0xff7a8a, 0xff9a3a, 0xb070e0][k % 3], (rnd() - 0.5) * 12, 1.0, 0.8 + rnd(), { rz: (rnd() - 0.5) });
            return { top: 11 };
          },
        },
        {
          ...L2,
          r: 12,
          build: (s, g) => {
            const wood = 0x4a3a30;
            s.box(16, 2.4, 4.6, wood, 0, 2.2, 0, { rz: 0.12 });
            s.box(17, 1.0, 5.2, 0x5a4a3c, 0, 3.6, 0, { rz: 0.12 });
            for (let k = 0; k < 7; k++) s.box(0.16, 3.2, 0.22, 0x3a2a20, -7 + k * 2.2, 4.3 + k * 0.1, 2.5, { rz: 0.12 + (rnd() - 0.5) * 0.3 });
            s.cyl(0.3, 0.38, 6, 7, wood, 1, 6, 0, { rz: 0.5 });
            s.box(5, 0.1, 3, 0xcdd0c0, 3.6, 8, 0.1, { rz: 0.5 });
            g.sph(0.28, 0x9ff0ff, -7, 5.6, 0, {}, 6, 5);
            for (let k = 0; k < 9; k++) s.cyl(0.2, 0.32, 0.6 + rnd() * 0.8, 5, [0xff7a8a, 0xff9a3a, 0xb070e0, 0x3ac8c0][k % 4], (rnd() - 0.5) * 14, 4.0, (rnd() > 0.5 ? 1 : -1) * 2.4, { rz: (rnd() - 0.5) * 0.8, rx: (rnd() - 0.5) * 0.8 });
            for (let k = 0; k < 6; k++) blob(s, 0.7 + rnd() * 0.8, 0x7a6a50, (rnd() - 0.5) * 18, 0.5, (rnd() - 0.5) * 7, 0.6);
            return { top: 6 };
          },
        },
      ];
    case 8:
      return [
        {
          ...L1,
          r: 8,
          build: (s, g) => {
            s.cyl(2.6, 3.4, 1.2, 12, 0xf1ebdc, 0, 0.6, 0);
            s.cyl(1.0, 1.6, 2.6, 12, 0xf4efe4, 0, 2.5, 0);
            s.tor(2.4, 0.12, 0xd9a82a, 0, 1.25, 0, { rx: P / 2 }, 18);
            g.sph(1.4, 0xffd23a, 0, 8.4, 0, {}, 12, 10);
            return { top: 4 };
          },
          after: (p) => {
            const mats = new THREE.MeshStandardMaterial({ color: 0xe3b73a, metalness: 0.85, roughness: 0.25, emissive: 0x6a4a10, emissiveIntensity: 0.4 });
            const rings: THREE.Mesh[] = [];
            for (let k = 0; k < 3; k++) {
              const r = new THREE.Mesh(new THREE.TorusGeometry(4.4 + k * 0.6, 0.2, 8, 40), mats);
              r.position.set(p.solid!.position.x, p.y + 8.4, p.solid!.position.z);
              env.group.add(r);
              rings.push(r);
            }
            env.animators.push((t) => {
              rings[0].rotation.set(t * 0.5, 0, 0);
              rings[1].rotation.set(0.9, t * 0.4, 0.3);
              rings[2].rotation.set(0.3, 0.2, t * 0.35);
            });
          },
        },
        {
          ...L2,
          r: 12,
          build: (s, g) => {
            s.cyl(10, 10.4, 0.8, 24, 0xe6dec8, 0, 0.4, 0);
            s.cyl(11.2, 11.2, 0.4, 24, 0xf1ebdc, 0, 0.2, 0);
            for (let k = 0; k < 10; k++) {
              const a = (k / 10) * P * 2;
              s.cyl(0.55, 0.62, 6, 12, 0xf4efe4, Math.cos(a) * 8, 3.8, Math.sin(a) * 8);
              s.cyl(0.78, 0.6, 0.35, 12, 0xd9a82a, Math.cos(a) * 8, 6.9, Math.sin(a) * 8);
            }
            s.cyl(8.9, 8.9, 0.8, 24, 0xf4efe4, 0, 7.4, 0);
            s.geo(new THREE.SphereGeometry(8.6, 24, 10, 0, P * 2, 0, P / 2), 0xf7f2e8, 0, 7.8, 0, { sy: 0.65 });
            g.cyl(1.8, 1.8, 0.1, 14, 0xffe08a, 0, 13.4, 0);
            s.box(2.4, 1.2, 1.4, 0xd9a82a, 0, 0.9, 0);
            g.sph(0.7, 0xffd23a, 0, 2.2, 0, {}, 8, 6);
            return { top: 14 };
          },
        },
      ];
    default:
      return [
        {
          ...L1,
          r: 12,
          build: (s, g) => {
            for (let k = 0; k < 7; k++) {
              const a = (k / 7) * P * 2;
              const hh = 9 + rnd() * 4;
              s.box(2.2, hh, 1.1, k % 2 ? 0x3a3470 : 0x2c2658, Math.cos(a) * 10, hh / 2, Math.sin(a) * 10, { ry: -a + P / 2, rz: Math.cos(a) * 0.06 });
              g.box(0.09, hh * 0.95, 1.14, 0x22d3ee, Math.cos(a) * 10, hh / 2, Math.sin(a) * 10, { ry: -a + P / 2 });
            }
            g.cyl(6.5, 6.5, 0.06, 36, 0x22d3ee, 0, 0.06, 0);
            g.tor(6.5, 0.12, 0xe879f9, 0, 0.1, 0, { rx: P / 2 }, 36);
            g.tor(4.0, 0.08, 0x22d3ee, 0, 0.12, 0, { rx: P / 2 }, 36);
            return { top: 12 };
          },
          after: (p) => {
            const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5, 1), new THREE.MeshBasicMaterial({ color: 0x9fe8ff }));
            const ring = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.06, 6, 36), new THREE.MeshBasicMaterial({ color: 0xe879f9 }));
            env.group.add(orb, ring);
            env.animators.push((t) => {
              orb.position.set(p.solid!.position.x, p.y + 6 + Math.sin(t * 0.8) * 0.6, p.solid!.position.z);
              ring.position.copy(orb.position);
              orb.rotation.y = t * 0.7;
              ring.rotation.set(t * 0.5, t * 0.3, 0);
            });
          },
        },
        {
          ...L2,
          r: 8,
          build: (s, g) => {
            g.cyl(3.6, 3.6, 0.06, 30, 0x22d3ee, 0, 0.06, 0);
            g.tor(3.6, 0.1, 0xe879f9, 0, 0.1, 0, { rx: P / 2 }, 30);
            return { top: 2, solid: false };
          },
          after: (p) => {
            const m = new THREE.MeshStandardMaterial({ color: 0x2a2450, roughness: 0.3, metalness: 0.4, flatShading: true });
            const grp = new THREE.Group();
            const cone = new THREE.Mesh(new THREE.ConeGeometry(6, 11, 4), m);
            cone.rotation.x = P;
            cone.rotation.y = P / 4;
            cone.castShadow = true;
            grp.add(cone);
            const edges = new THREE.LineSegments(new THREE.EdgesGeometry(cone.geometry), new THREE.LineBasicMaterial({ color: 0x22d3ee }));
            edges.rotation.copy(cone.rotation);
            grp.add(edges);
            const cap = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.6, 8.5), m);
            cap.position.y = 5.8;
            cap.rotation.y = P / 4;
            grp.add(cap);
            const glowCore = new THREE.Mesh(new THREE.OctahedronGeometry(1.2, 0), new THREE.MeshBasicMaterial({ color: 0xe879f9 }));
            glowCore.position.y = -1;
            grp.add(glowCore);
            env.group.add(grp);
            env.animators.push((t) => {
              grp.position.set(p.solid ? p.solid.position.x : 46, p.y + 14 + Math.sin(t * 0.6) * 0.8, p.solid ? p.solid.position.z : 42);
              grp.rotation.y = t * 0.3;
            });
          },
        },
      ];
  }
}



// ====================================================================================================================
// the Sovereign's arena: a ring of themed standards around the citadel plateau
// ====================================================================================================================
function arenaDressing(env: BiomeEnv, rnd: () => number): void {
  const cx = 0;
  const cz = BASTION.z - 2;
  const angles: number[] = [P * 0.14, P * 0.86];
  for (let k = 0; k <= 9; k++) {
    const a = P + (k / 9) * P;
    if (Math.abs(a - P * 1.5) < P * 0.2) continue;
    angles.push(a);
  }
  for (const a of angles) {
    const x = cx + Math.cos(a) * 16;
    const z = cz + Math.sin(a) * 16;
    if (env.obstacles.some((o) => x > o.minX - 2 && x < o.maxX + 2 && z > o.minZ - 2 && z < o.maxZ + 2)) continue;
    const s = new Batch();
    const g = new Batch();
    const y0 = env.h(x, z);
    let fire = 0;
    switch (env.island) {
      case 0:
        s.cyl(0.1, 0.22, 2.4, 6, 0xd4a338, 0, 1.2, 0);
        s.cyl(0.55, 0.32, 0.4, 8, 0xb88a2c, 0, 2.5, 0);
        g.cone(0.34, 1.0, 6, 0xff7a2a, 0, 3.1, 0);
        fire = 0xff7a2a;
        break;
      case 1:
        s.box(1.0, 5.6, 1.0, 0xd9a366, 0, 2.8, 0);
        s.prism(1.0, 0.9, 1.0, 0xe3b73a, 0, 5.6, 0);
        g.box(0.12, 1.6, 0.03, 0xffd23a, 0, 3.2, 0.52);
        fire = 0xffb347;
        break;
      case 2:
        s.cone(0.9, 5, 6, 0xcdeaff, 0, 2.5, 0, { rz: (rnd() - 0.5) * 0.2 });
        g.cone(0.3, 2.6, 6, 0x8fd8ff, 0, 1.8, 0);
        break;
      case 3:
        s.cone(0.8, 4.6, 5, 0x1a1618, 0, 2.3, 0);
        g.cyl(1.1, 1.1, 0.06, 8, 0xff6a1a, 0, 0.06, 0);
        fire = 0xff6a1a;
        break;
      case 4:
        s.cyl(0.2, 0.32, 2.6, 8, 0xeae4cf, 0, 1.3, 0);
        g.dome(1.4, a > P * 1.4 ? 0xc9a0ff : 0x7ee0c0, 0, 2.5, 0, { sy: 0.6 }, 12);
        break;
      case 5:
        s.cone(0.8, 5.2, 6, 0x8a62d8, 0, 2.6, 0, { rz: (rnd() - 0.5) * 0.2 });
        g.cone(0.3, 3.2, 6, 0xe0b8ff, 0, 2.2, 0);
        break;
      case 6:
        s.cyl(0.14, 0.18, 4.4, 8, 0xc2301f, 0, 2.2, 0);
        s.box(1.5, 1.8, 0.04, 0xf5ecdc, 0.8, 3.3, 0);
        g.box(0.5, 0.6, 0.06, 0xc2301f, 0.8, 3.3, 0.03);
        s.box(0.9, 0.9, 0.9, 0xa9a79f, 0, 0.45, 0);
        g.sph(0.22, 0xffd98a, 0, 1.15, 0, {}, 6, 5);
        break;
      case 7:
        s.cyl(0.35, 0.5, 3.6, 7, [0xff7a8a, 0xff9a3a, 0xb070e0, 0x3ac8c0][Math.floor(rnd() * 4)], 0, 1.8, 0);
        g.sph(0.35, 0x9ff0ff, 0, 4.0, 0, {}, 8, 6);
        break;
      case 8:
        s.cyl(0.45, 0.5, 5.2, 12, 0xf4efe4, 0, 2.6, 0);
        s.cyl(0.65, 0.5, 0.35, 12, 0xd9a82a, 0, 5.3, 0);
        g.sph(0.5, 0xffd23a, 0, 6.2, 0, {}, 8, 6);
        break;
      default:
        s.cyl(0.14, 0.24, 4.4, 6, 0x2a2450, 0, 2.2, 0);
        for (let i = 0; i < 3; i++) g.tor(0.32, 0.03, i % 2 ? 0xe879f9 : 0x22d3ee, 0, 1.3 + i * 1.1, 0, { rx: P / 2 }, 10);
        g.oct(0.22, 0x22d3ee, 0, 4.7, 0, { sy: 1.6 });
    }
    const p = place(env, s, g, x, z, { r: 1.2 });
    if (p.solid) p.solid.castShadow = true;
    env.collide(x - 0.7, x + 0.7, z - 0.7, z + 0.7, y0 + 4, false);
    if (fire) env.light(x, y0 + 3.2, z, fire, 1.9, 20, 'fire');
  }
}

// ====================================================================================================================
export function buildLandmarks(env: BiomeEnv, rnd: () => number): void {
  FORMS.forEach(([x, z, rad, h]) => formation(env, rnd, x, z, rad, h));
  gateway(env, rnd);
  arenaDressing(env, rnd);
  for (const lm of landmarkList(env, rnd)) {
    const s = new Batch();
    const g = new Batch();
    const info = lm.build(s, g);
    const p = place(env, s, g, lm.x, lm.z, { r: Math.min(lm.r, 10) });
    if (!p.solid && !p.glow) {
      // glow-only anchors still need a position for `after`
      p.solid = new THREE.Mesh();
      p.solid.position.set(lm.x, p.y, lm.z);
    }
    if (p.solid && p.solid.geometry && p.solid.geometry.attributes.position) env.occlude(p.solid);
    const top = info && info.top ? info.top : 8;
    if (!info || info.solid !== false) {
      const c = lm.cr ?? lm.r * 0.55;
      env.collide(lm.x - c, lm.x + c, lm.z - c, lm.z + c, p.y + top, true);
    }
    env.taken.push({ x: lm.x, z: lm.z, r: lm.r + 3 });
    lm.after?.(p);
  }
}
