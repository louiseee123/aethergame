// Ten distinct landforms. Every island has its own height profile, ground colouring and a procedural ground "detail"
// shader (grass mottling, sand ripples, glittering snow, glowing lava cracks, spore speckles, crystal facets, caustics,
// marble veins, neon grid ...). The village, colosseum, citadel and fixed camps are flattened so gameplay stays put.
import * as THREE from 'three';
import type { IslandDefinition } from '../../data/islands';
import { COLOSSEUM, DEN_X, DEN_Z, WAYGATES, BASTION, BASTION_GUARDIANS, VILLAGE_FISHING, bastionRoute, frontierPath } from '../../data/worldLayout';

type Pal = IslandDefinition['palette'];

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
export const ss = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function hash(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function vnoise(x: number, z: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi);
  const b = hash(xi + 1, zi);
  const c = hash(xi, zi + 1);
  const d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x: number, z: number, oct = 4): number {
  let s = 0;
  let a = 0.5;
  let f = 1;
  for (let i = 0; i < oct; i++) {
    s += a * vnoise(x * f, z * f);
    f *= 2.03;
    a *= 0.5;
  }
  return s;
}

const bump = (x: number, z: number, cx: number, cz: number, r: number, h: number): number => h * (1 - ss(r * 0.2, r, Math.hypot(x - cx, z - cz)));

type Raw = (x: number, z: number, r: number, rim: number) => number;

const RAW: Raw[] = [
  // 0 ------ Oakridge: gentle rolling meadows
  (x, z, _r, rim) => Math.sin(x * 0.042) * Math.cos(z * 0.042) * 1.45 + Math.sin((x + z) * 0.024) * 0.85 + Math.cos(x * 0.085 - z * 0.075) * 0.38 + rim,
  // 1 ------ Sunscorch: sharp-crested dunes
  (x, z, _r, rim) => {
    const u = x * 0.046 + z * 0.031 + 2.2 * Math.sin(z * 0.017) + 1.6 * Math.sin(x * 0.013);
    const d1 = Math.pow(1 - Math.abs(Math.sin(u)), 1.7) * 3.6;
    const u2 = x * 0.021 - z * 0.038 + 1.4 * Math.sin(x * 0.011);
    const d2 = Math.pow(1 - Math.abs(Math.sin(u2)), 2.0) * 1.8;
    const ripple = Math.sin(x * 0.42 + Math.sin(z * 0.11) * 3) * 0.06;
    return d1 + d2 - 1.6 + ripple + rim * 1.5;
  },
  // 2 ------ Frostspire: snowfields between towering fjord walls
  (x, z, _r, rim) => {
    const hills = Math.sin(x * 0.036 + 1.0) * Math.cos(z * 0.031) * 1.5 + fbm(x * 0.045 + 12, z * 0.045 + 3) * 2.2 - 1.0;
    const drift = Math.sin(x * 0.23 + z * 0.07) * Math.sin(z * 0.19) * 0.22;
    const wall = ss(74, 102, Math.abs(x)) * (11 + 6 * fbm(z * 0.06 + 4, x * 0.02));
    return hills + drift + wall + rim * 0.9;
  },
  // 3 ------ Crimson Caldera: broken ridged rock with lava craters
  (x, z, _r, rim) => {
    const n = fbm(x * 0.052 + 3, z * 0.052 + 9);
    const ridged = 1 - Math.abs(2 * n - 1);
    const rug = Math.pow(ridged, 2.2) * 4.2 + fbm(x * 0.14, z * 0.14) * 0.9 - 0.8;
    const craters = -bump(x, z, -40, 34, 12, 3.2) - bump(x, z, 46, 38, 11, 2.8);
    return rug + craters + rim * 1.7;
  },
  // 4 ------ Bioluminescent Mire: flat bog dotted with pools
  (x, z, _r, rim) => {
    const n = fbm(x * 0.05 + 5, z * 0.05 + 2);
    return (n - 0.5) * 2.6 + 0.55 - ss(0.46, 0.3, n) * 1.4 + rim;
  },
  // 5 ------ Amethyst Skycrag: crags that climb toward the edges
  (x, z, r, rim) => {
    const f1 = fbm(x * 0.035 + 7, z * 0.035 + 1);
    const ridged = 1 - Math.abs(2 * fbm(x * 0.028 + 1, z * 0.028 + 4) - 1);
    return Math.pow(ridged, 3) * (3.5 + 9 * ss(40, 90, r)) + f1 * 2.2 - 1.0 + rim * 1.2;
  },
  // 6 ------ Sakura Zenith: terraced highlands
  (x, z, _r, rim) => {
    const base = fbm(x * 0.03 + 2, z * 0.03 + 8) * 6.4 - 2.4 + Math.sin(x * 0.04) * Math.cos(z * 0.035) * 0.9;
    const step = 1.15;
    const t = base / step;
    const fl = Math.floor(t);
    return (fl + ss(0.55, 0.92, t - fl)) * step * 0.85 + rim * 0.9;
  },
  // 7 ------ Sunken Chronopolis: rippled sea floor with reef mounds
  (x, z, _r, rim) => {
    const rip = Math.sin(x * 0.5 + 2.0 * Math.sin(z * 0.08)) * 0.1 + Math.sin(z * 0.37 + x * 0.05) * 0.07;
    const und = fbm(x * 0.04 + 6, z * 0.04 + 6) * 2.6 - 1.2;
    const reefs = bump(x, z, -64, 40, 15, 5.0) + bump(x, z, 72, 30, 13, 4.2) + bump(x, z, -92, -52, 17, 7) + bump(x, z, 94, -72, 15, 6) + bump(x, z, -30, -104, 12, 4) + bump(x, z, 36, -104, 12, 4.5);
    return und + rip + reefs + rim * 0.8;
  },
  // 8 ------ Gilded Celestia: marble terraces that drop away into the cloud sea
  (x, z, r) => {
    const n = fbm(x * 0.03 + 4, z * 0.03 + 4) * 3.2 - 1.2;
    const step = 1.5;
    const t = n / step;
    const fl = Math.floor(t);
    return (fl + ss(0.78, 0.97, t - fl)) * step - ss(98, 128, r) * (1 - ss(155, 185, r)) * 26;
  },
  // 9 ------ Omega Aether Nexus: faceted plates and jagged shards
  (x, z, _r, rim) => {
    const n = fbm(x * 0.04 + 9, z * 0.04 + 1) * 4.4;
    const step = 0.75;
    const t = n / step;
    const fl = Math.floor(t);
    return (fl + ss(0.75, 0.98, t - fl)) * step - 1.4 + rim * 1.6;
  },
];

const SITES: [number, number, number, number][] = [
  [56, -24, 15, 28], // outlaw stockade
  [-52, -74, 12, 24], // clockwork mill
  [-72, -32, 7, 15], // shrine
  [-48, -22, 5, 11], // woods waygate
];

/** distance to the nearest of the two main roads (N-S highway, E-W cross road) */
export function roadDistance(x: number, z: number): number {
  const ax = Math.max(0, Math.abs(x) - 4);
  const dz = z > 20 ? z - 20 : z < -94 ? -94 - z : 0;
  const dNS = Math.hypot(ax, dz);
  const bz = Math.max(0, Math.abs(z + 24.5) - 5);
  const dx = Math.abs(x) > 64 ? Math.abs(x) - 64 : 0;
  const dEW = Math.hypot(dx, bz);
  return Math.min(dNS, dEW);
}

interface Colors {
  base: number;
  crest: number;
  trough: number;
  rock: number;
  road: number;
  town: number;
  cit: number;
}

const COL: (Colors | null)[] = [
  null,
  { base: 0xe3bb7a, crest: 0xf3d79c, trough: 0xc4905a, rock: 0xa56a3a, road: 0xb89462, town: 0xc9a672, cit: 0x8c6a46 },
  { base: 0xe8f0f6, crest: 0xffffff, trough: 0xb9cfe2, rock: 0x6f7886, road: 0xcdd9e3, town: 0xd3dde6, cit: 0x8b98a6 },
  { base: 0x3a3234, crest: 0x514548, trough: 0x241d1f, rock: 0x2c2628, road: 0x4b413d, town: 0x4a403d, cit: 0x1c1517 },
  { base: 0x3f6a3c, crest: 0x5a8a48, trough: 0x24402e, rock: 0x4a4636, road: 0x6b5b3b, town: 0x5a5a3a, cit: 0x2f2a22 },
  { base: 0x66549a, crest: 0x9a86d0, trough: 0x40356e, rock: 0x4d4270, road: 0x80729f, town: 0x76699a, cit: 0x2f2552 },
  { base: 0x65905a, crest: 0x86aa62, trough: 0x4c6f48, rock: 0x8a6a4a, road: 0xd8cbb6, town: 0xcfc2ad, cit: 0x4a2f35 },
  { base: 0xc9c39c, crest: 0xdcd6b0, trough: 0x6f9f9a, rock: 0x6b8a86, road: 0xb4ad8a, town: 0xaaa684, cit: 0x3f5f66 },
  { base: 0xb4c874, crest: 0xd6dc8e, trough: 0x8fa85e, rock: 0xcfc6a8, road: 0xe9dfc4, town: 0xe8dcc0, cit: 0xcdbb94 },
  { base: 0x251f46, crest: 0x362d68, trough: 0x15112b, rock: 0x2d2658, road: 0x3b3470, town: 0x332c60, cit: 0x120e26 },
];

/** value range used to normalise ground height into the trough..crest palette */
const RANGE: [number, number][] = [[-2, 3], [-1.6, 3.8], [-1, 5], [-1, 5], [-1.2, 1.4], [-1, 8], [-2, 4], [-1.5, 3], [-2, 3], [-1.5, 4]];

export interface LakeSite {
  x: number;
  z: number;
  r: number;
  /** Stable identifier for a liquid-water site. */
  waterId?: string;
  /** height of the water surface (ponds that sit in a bowl) */
  level?: number;
  /** a round islet that stays above the water (the Moon Pond stands on one) */
  islet?: { x: number; z: number; r: number };
}

export interface TerrainDef {
  height(x: number, z: number): number;
  paint(x: number, z: number, h: number, out: THREE.Color): void;
  detail: number;
  waterLevel: number | null;
  segs: number;
  /** frozen ponds / oases / koi ponds / lava pools etc. live here */
  lakes: LakeSite[];
}

const MOON_ISLET = { x: -36, z: -38, r: 5 };
const MOON_LAKE: LakeSite = { x: -36, z: -44, r: 10.5, islet: MOON_ISLET };
const POND_SITES: LakeSite[] = [{ x: 40, z: -10, r: 6.4 }, MOON_LAKE];
// A quiet highland lake beyond the citadel, away from fixed formations and patrols.
const HIGHLAND_LAKE: LakeSite = { x: 65, z: -105, r: 10 };

export function makeTerrain(index: number, pal: Pal): TerrainDef {
  const raw = RAW[Math.min(RAW.length - 1, index)];
  const colors = COL[Math.min(COL.length - 1, index)];
  const range = RANGE[Math.min(RANGE.length - 1, index)];
  const roadFloor = index === 4 ? 0.14 : 0;
  const cGrass = new THREE.Color(pal.grassColor);
  const cForest = new THREE.Color(pal.hillColor);
  const cRoad0 = new THREE.Color(pal.roadColor);
  const cTown0 = new THREE.Color(pal.roadColor).lerp(new THREE.Color(0x94a3b8), 0.35);
  const cAsh0 = new THREE.Color(pal.citadelColor);
  const tmp = new THREE.Color();
  const MUD = new THREE.Color(0x4a3f2e);
  const lairAsh = new THREE.Color(index === 2 || index === 7 ? 0x353f45 : index === 9 ? 0x20192e : 0x302b29);
  const cBase = new THREE.Color(colors?.base ?? 0);
  const cCrest = new THREE.Color(colors?.crest ?? 0);
  const cTrough = new THREE.Color(colors?.trough ?? 0);
  const cRock = new THREE.Color(colors?.rock ?? 0);
  const cRoad = colors ? new THREE.Color(colors.road) : cRoad0;
  const cTown = colors ? new THREE.Color(colors.town) : cTown0;
  const cCit = colors ? new THREE.Color(colors.cit) : cAsh0;
  const WET = index === 0 || index === 1 || index === 5 || index === 6 || index === 8 || index === 9;
  const lakes = (index === 2 ? POND_SITES.map((p) => ({ ...p, r: p.r + 4 })) : index === 1 ? [{ ...MOON_LAKE, r: 11 }] : index === 6 ? [MOON_LAKE] : POND_SITES).map((p) => ({ ...p }));
  // Only liquid-water biomes receive the new lake and fishing-ready IDs. Ice, lava and
  // the broad bog water sheet have different semantics and are deliberately excluded.
  if (WET) {
    lakes.push({ ...HIGHLAND_LAKE }, { x: VILLAGE_FISHING.x, z: VILLAGE_FISHING.z, r: VILLAGE_FISHING.radius });
    lakes.forEach((lake) => { lake.waterId = `island_${index}_lake_${lake.x}_${lake.z}`; });
  }

  const baseGround = (x: number, z: number): number => {
    const r = Math.hypot(x, z);
    if (r < 25) return 0;
    // Preserve the old landscape while keeping the newly reachable outer highlands walkable.
    const rim = Math.pow(Math.max(0, Math.min(r, 140) - 96) * 0.11, 1.65);
    let h = raw(x, z, r, rim);
    let k = ss(25, 41, r);
    // The expanded village lanes and outer homes need a level foundation, with a soft edge into the biome.
    k = Math.min(k, Math.max(ss(33, 41, Math.abs(x)), ss(23, 30, Math.abs(z - 7))));
    k = Math.min(k, ss(9.5, 21, Math.hypot(x - COLOSSEUM.x, z - COLOSSEUM.z)));
    for (const s of SITES) k = Math.min(k, ss(s[2], s[3], Math.hypot(x - s[0], z - s[1])));
    const dRoad = roadDistance(x, z);
    const damp = 0.28 + 0.72 * ss(0, 8, dRoad);
    h = h * k * damp;
    if (roadFloor > 0) h = Math.max(h, roadFloor * (1 - ss(2, 9, dRoad)));
    if (index === 2) {
      // frozen ponds sit a little lower than the snow around them
      for (const l of lakes) h -= (1 - ss(l.r * 0.6, l.r + 3, Math.hypot(x - l.x, z - l.z))) * 0.5;
    }
    const route = bastionRoute(x, z);
    const routeBlend = 1 - ss(7, 30, route.distance);
    const approachHeight = .6 + 9.4 * route.progress;
    h = h * (1 - routeBlend) + approachHeight * routeBlend;
    for (const guardian of BASTION_GUARDIANS) {
      const blend = 1 - ss(10, 29, Math.hypot(x - guardian.x, z - guardian.z));
      const level = .6 + 9.4 * bastionRoute(guardian.x, guardian.z).progress;
      h = h * (1 - blend) + level * blend;
    }
    const dC = Math.hypot(x, z - BASTION.z);
    const w = 1 - ss(47, 67, dC);
    h = h * (1 - w) + 10 * w;
    // A level remote den with a continuous, dry route from the eastern road on every biome.
    const lr = Math.hypot(DEN_X, DEN_Z);
    const lrim = Math.pow(Math.max(0, Math.min(lr, 140) - 96) * 0.11, 1.65);
    const denLevel = Math.max(2.5, raw(DEN_X, DEN_Z, lr, lrim));
    const { distance, progress } = frontierPath(x, z);
    const path = 1 - ss(7, 18, distance);
    const roadHeight = 0.35 + (denLevel - 0.35) * progress;
    h = h * (1 - path) + roadHeight * path;
    const denBlend = 1 - ss(18, 30, Math.hypot(x - DEN_X, z - DEN_Z));
    h = h * (1 - denBlend) + denLevel * denBlend;
    return h;
  };
  // Safe landing terraces use the *already-shaped* landscape, so a gate beside
  // the lair trail does not create an abrupt step across its walking route.
  const ground = (x: number, z: number): number => {
    let h = baseGround(x, z);
    for (const gate of WAYGATES) {
      if (!gate.frontier) continue;
      const d = Math.hypot(x - gate.x, z - gate.z);
      if (d >= 13) continue;
      const level = Math.max(.65, baseGround(gate.x, gate.z));
      const blend = 1 - ss(6, 13, d);
      h = h * (1 - blend) + level * blend;
    }
    return h;
  };

  // Ponds sit in a real bowl: a flat bed under the water, a low bank that keeps the water in on the downhill side,
  // and a round islet where the Moon Pond stands. The surface is a little below the surrounding ground.
  for (const l of lakes) l.level = ground(l.x, l.z) - 0.14;
  const bowl = (x: number, z: number, h: number): number => {
    if (!WET) return h;
    for (const l of lakes) {
      const d = Math.hypot(x - l.x, z - l.z);
      if (d > l.r + 4.6) continue;
      const level = l.level ?? h;
      const floor = level - 0.62;
      const rim = level + 0.2;
      let y = d <= l.r + 1.2 ? floor + (rim - floor) * ss(l.r * 0.3, l.r + 1.2, d) : h + (rim - h) * (1 - ss(l.r + 1.2, l.r + 4.6, d));
      const it = l.islet;
      if (it) {
        const di = Math.hypot(x - it.x, z - it.z);
        if (di < it.r * 1.4) y += (Math.max(ground(it.x, it.z), level + 0.28) - y) * (1 - ss(it.r * 0.82, it.r * 1.4, di));
      }
      return y;
    }
    return h;
  };
  const height = (x: number, z: number): number => bowl(x, z, ground(x, z));

  const paint = (x: number, z: number, h: number, out: THREE.Color): void => {
    const dx = height(x + 1.4, z) - height(x - 1.4, z);
    const dz = height(x, z + 1.4) - height(x, z - 1.4);
    const slope = Math.hypot(dx, dz) / 2.8;
    if (!colors) {
      out.copy(cGrass);
      if (x < -28) out.lerp(cForest, 0.65);
    } else {
      out.copy(cBase);
      const hn = clamp01((h - range[0]) / (range[1] - range[0]));
      if (hn < 0.5) out.lerp(cTrough, (0.5 - hn) * 1.4);
      else out.lerp(cCrest, (hn - 0.5) * 1.4);
      out.lerp(cRock, ss(0.4, 0.95, slope) * 0.88);
      if (index === 4 && h < -0.05) out.lerp(tmp.setHex(0x1e2f22), 0.7);
      if (index === 7 && h < -0.2) out.lerp(cTrough, 0.5);
      if (index === 2) {
        for (const l of lakes) out.lerp(tmp.setHex(0xa8d2ea), 1 - ss(l.r * 0.75, l.r, Math.hypot(x - l.x, z - l.z)));
      }
      if (index === 3) out.lerp(tmp.setHex(0x151012), (1 - ss(0, 7, Math.hypot(x + 40, z - 34) - 8)) * 0.8 + (1 - ss(0, 7, Math.hypot(x - 46, z - 38) - 8)) * 0.8);
    }
    const onMain = Math.abs(x) < 3.6 && z < 18 && z > -92;
    const onEast = z > -30 && z < -20 && x >= 0 && x < 58;
    const onWest = z > -28 && z < -18 && x <= 0 && x > -62;
    if (Math.hypot(x, z - 4) < 20) out.copy(cTown);
    else if (Math.hypot(x, z - BASTION.z) < 48) out.copy(cCit);
    else if (onMain || onEast || onWest) out.copy(cRoad);
    else {
      const { distance } = frontierPath(x, z);
      out.lerp(cRoad, (1 - ss(3.5, 7, Math.min(distance, bastionRoute(x, z).distance))) * 0.78);
    }
    // wet mud on the bed and the bank of every pond
    if (WET) {
      for (const l of lakes) {
        if (Math.hypot(x - l.x, z - l.z) > l.r + 4.6) continue;
        const under = (l.level ?? h) - h;
        if (under > -0.3) out.lerp(tmp.copy(out).multiplyScalar(0.5).lerp(MUD, 0.45), ss(-0.3, 0.12, under) * 0.8);
      }
    }
    // A gradual ring of dead, ashen ground around the den, on every island.
    // The underlying frontier path and collision heights stay intact.
    const blight = 1 - ss(27, 65, Math.hypot(x - DEN_X, z - DEN_Z));
    out.lerp(lairAsh, blight * 0.88);
    out.offsetHSL(0, 0, Math.sin(x * 0.31) * Math.cos(z * 0.29) * (0.04 - 0.025 * blight));
  };

  return {
    height,
    paint,
    detail: index,
    waterLevel: index === 4 ? -0.3 : null,
    segs: 280,
    lakes,
  };
}

// ====================================================================================================================
// ground detail shader
// ====================================================================================================================
const GLSL_FUNCS = /* glsl */ `
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = h21(i); float b = h21(i + vec2(1.0, 0.0)); float c = h21(i + vec2(0.0, 1.0)); float d = h21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
float fbm2(vec2 p){ float s = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p *= 2.03; a *= 0.5; } return s; }
vec2 vor(vec2 p){ vec2 g = floor(p); vec2 f = fract(p); float d1 = 8.0; float d2 = 8.0; float id = 0.0;
  for (int j = -1; j <= 1; j++) { for (int i = -1; i <= 1; i++) {
    vec2 o = vec2(float(i), float(j));
    vec2 r = o + vec2(h21(g + o), h21(g + o + 17.3)) - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = h21(g + o + 3.1); } else if (d < d2) { d2 = d; }
  } }
  return vec2(sqrt(d2) - sqrt(d1), id); }
`;

const GLSL_COLOR = /* glsl */ `
vec2 wp = vWP.xz;
float dn1 = fbm2(wp * 0.3);
float dn2 = fbm2(wp * 1.6 + 11.0);
float dn3 = vn(wp * 6.0);
vec3 detEmis = vec3(0.0);
vec3 dc = diffuseColor.rgb;
float tpulse = 0.5 + 0.5 * sin(uTime * 1.7);
if (uKind < 0.5) {
  dc *= 0.9 + 0.24 * dn1 + 0.1 * (dn3 - 0.5);
} else if (uKind < 1.5) {
  float rip = sin(wp.x * 1.3 + wp.y * 0.55 + dn1 * 7.0);
  dc *= 0.93 + 0.07 * rip + 0.12 * (dn2 - 0.5);
  dc += step(0.988, dn3) * 0.14;
} else if (uKind < 2.5) {
  dc *= 0.95 + 0.1 * dn1;
  float sp = step(0.993, vn(wp * 9.0));
  detEmis += sp * vec3(0.5, 0.58, 0.7) * (0.5 + 0.5 * sin(uTime * 2.6 + wp.x * 4.0));
} else if (uKind < 3.5) {
  vec2 v = vor(wp * 0.26);
  float crack = 1.0 - smoothstep(0.015, 0.075, v.x);
  float mask = smoothstep(0.46, 0.64, fbm2(wp * 0.05 + 3.0));
  dc *= 0.8 + 0.4 * dn2;
  detEmis += vec3(1.0, 0.36, 0.08) * crack * (0.06 + 0.94 * mask) * (0.7 + 0.3 * sin(uTime * 1.3 + v.y * 6.28));
} else if (uKind < 4.5) {
  dc *= 0.82 + 0.3 * dn1 + 0.1 * (dn3 - 0.5);
  float sp = step(0.962, vn(wp * 2.6));
  detEmis += sp * vec3(0.3, 1.0, 0.55) * (0.45 + 0.4 * sin(uTime * 1.4 + wp.x * 3.1 + wp.y * 2.3));
} else if (uKind < 5.5) {
  vec2 v = vor(wp * 0.22);
  dc *= 0.88 + 0.24 * v.y;
  dc += (1.0 - smoothstep(0.0, 0.05, v.x)) * 0.08;
  detEmis += step(0.93, v.y) * vec3(0.6, 0.25, 0.8) * (0.4 + 0.6 * tpulse) * 0.45;
} else if (uKind < 6.5) {
  dc *= 0.88 + 0.22 * dn1;
  float sp = step(0.972, vn(wp * 4.2));
  dc = mix(dc, vec3(0.97, 0.7, 0.8), sp * 0.85);
} else if (uKind < 7.5) {
  float ca = abs(sin(wp.x * 0.7 + uTime * 0.7 + dn1 * 5.0)) * abs(sin(wp.y * 0.8 - uTime * 0.6 + dn2 * 5.0));
  dc *= 0.9 + 0.12 * dn1;
  detEmis += vec3(0.35, 0.8, 0.95) * pow(ca, 4.0) * 0.5;
} else if (uKind < 8.5) {
  float vein = 1.0 - smoothstep(0.0, 0.035, abs(fbm2(wp * 0.11 + fbm2(wp * 0.27) * 2.2) - 0.5));
  dc *= 0.96 + 0.08 * dn2;
  dc = mix(dc, vec3(0.78, 0.66, 0.38), vein * 0.5);
} else {
  vec2 gq = abs(fract(wp / 6.0) - 0.5);
  float gl = max(smoothstep(0.468, 0.5, gq.x), smoothstep(0.468, 0.5, gq.y));
  float pulse = 0.4 + 0.6 * pow(0.5 + 0.5 * sin(uTime * 1.2 - (wp.x + wp.y) * 0.05), 3.0);
  dc *= 0.9 + 0.2 * dn2;
  detEmis += gl * vec3(0.15, 0.85, 1.0) * pulse * 0.9;
}
diffuseColor.rgb = dc;
`;

// Shared tiled CC0 colour maps; neutral pixels preserve the old shader while images load
// (and in non-browser tests). A failed download therefore never turns the terrain black.
let groundMaps: { dirt: THREE.Texture; stone: THREE.Texture } | undefined;
function groundTextures(): { dirt: THREE.Texture; stone: THREE.Texture } {
  if (groundMaps) return groundMaps;
  const make = (name: string): THREE.Texture => {
    const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (canvas) { canvas.width = canvas.height = 1; const ctx = canvas.getContext('2d'); if (ctx) { ctx.fillStyle = '#bcbcbc'; ctx.fillRect(0, 0, 1, 1); } }
    const texture = new THREE.Texture(canvas ?? undefined);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
    if (typeof document !== 'undefined') new THREE.ImageLoader().load(`${import.meta.env.BASE_URL}assets/ground/${name}.jpg`, image => {
      // The fallback may already have GPU storage at 1×1. Release it before
      // replacing it with a differently-sized image (WebGL textures are immutable).
      texture.dispose();
      texture.image = image;
      texture.needsUpdate = true;
    }, undefined, () => console.warn(`Ground texture ${name} unavailable; using neutral fallback.`));
    return texture;
  };
  return groundMaps = { dirt: make('dirt'), stone: make('stone') };
}

export function applyGroundShader(mat: THREE.MeshStandardMaterial, kind: number, time: { value: number }): void {
  mat.onBeforeCompile = (sh) => {
    const maps = groundTextures();
    sh.uniforms.uDirt = { value: maps.dirt };
    sh.uniforms.uStone = { value: maps.stone };
    sh.uniforms.uTime = time;
    sh.uniforms.uKind = { value: kind };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWP;\nuniform float uTime;\nuniform float uKind;\nuniform sampler2D uDirt;\nuniform sampler2D uStone;\n${GLSL_FUNCS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
${GLSL_COLOR}
// Tile the photographed materials in world space. Keep the island's painted palette,
// and use stone on steeper slopes and the built-up village/citadel ground.
vec3 dirtTex = texture2D(uDirt, vWP.xz * 0.19).rgb;
vec3 stoneTex = texture2D(uStone, vWP.xz * 0.16).rgb;
float slope = 1.0 - abs(normalize(cross(dFdx(vWP), dFdy(vWP))).y);
float plaza = 1.0 - smoothstep(17.0, 24.0, length(vWP.xz - vec2(0.0, 4.0)));
float bastion = 1.0 - smoothstep(38.0, 51.0, length(vWP.xz - vec2(0.0, -220.0)));
float rocky = max(smoothstep(0.06, 0.32, slope), max(plaza, bastion) * 0.85);
vec3 surface = mix(dirtTex, stoneTex, clamp(rocky, 0.0, 1.0));
float grain = clamp(dot(surface, vec3(0.299, 0.587, 0.114)) * 1.6, 0.45, 1.35);
diffuseColor.rgb *= mix(1.0, grain, 0.52);
`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += detEmis;');
  };
  mat.customProgramCacheKey = () => `ground-textured-v1-${kind}`;
}
