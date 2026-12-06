import { WORLD_SIZE, WORLD_BOUND, COLOSSEUM, VILLAGE_FISHING } from '../../data/worldLayout';
// Biome engine: scatters each island's own flora, rocks and minerals as GPU instances, and builds its ground water /
// lava / ice, floating things and weather particles. Landmarks live in Landmarks.ts.
import * as THREE from 'three';
import { rng, solidMat } from './Batch';
import * as T from './Props';
import { replaceNatureVisual } from './NatureAssets';
import type { NatureKind } from './NatureAssets';
import type { Tpl } from './Props';
import { roadDistance } from './Terrain';
import type { TerrainDef } from './Terrain';
import { buildLandmarks } from './Landmarks';
import { pondGeometry, puddleGeometry, waterMaterial } from './Water';
import type { Puddle, SkyUniforms } from './Water';

type Pal = { grassColor: number; hillColor: number; roadColor: number; citadelColor: number; foliageColor: number; rockColor: number; crystalColor: number; skyColor: number };

export interface BiomeEnv {
  group: THREE.Group;
  island: number;
  pal: Pal;
  terrain: TerrainDef;
  skyU: SkyUniforms;
  h: (x: number, z: number) => number;
  slope: (x: number, z: number) => number;
  collide: (x0: number, x1: number, z0: number, z1: number, top: number, sight: boolean) => void;
  occlude: (m: THREE.Object3D) => void;
  obstacles: { minX: number; maxX: number; minZ: number; maxZ: number }[];
  taken: { x: number; z: number; r: number }[];
  timeU: { value: number };
  animators: ((t: number, dt: number, player?: THREE.Vector3) => void)[];
  light: (x: number, y: number, z: number, color: number, intensity: number, range: number, kind: 'lamp' | 'fire') => void;
  smoke: (p: THREE.Vector3) => void;
  free: (x: number, z: number, r: number) => boolean;
  mats: BiomeMats;
}

export interface BiomeMats {
  solid: THREE.MeshStandardMaterial;
  glow: THREE.MeshStandardMaterial;
  sway: (amp: number) => THREE.MeshStandardMaterial;
  glowSway: (amp: number) => THREE.MeshStandardMaterial;
  kelp: THREE.MeshStandardMaterial;
}

const P = Math.PI;

// ====================================================================================================================
// materials
// ====================================================================================================================
export function makeBiomeMats(timeU: { value: number }, nightU: { value: number }): BiomeMats {
  const solid = solidMat(true);
  const glow = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0, flatShading: true });
  const glowShader: THREE.Material['onBeforeCompile'] = (sh) => {
    sh.uniforms.uNight = nightU;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * mix(0.32, 1.5, uNight);');
  };
  glow.onBeforeCompile = glowShader;
  glow.customProgramCacheKey = () => 'biomeGlow';
  const cache = new Map<number, THREE.MeshStandardMaterial>();
  const glowCache = new Map<number, THREE.MeshStandardMaterial>();
  const animated = (amp: number, glowing: boolean): THREE.MeshStandardMaterial => {
    const selectedCache = glowing ? glowCache : cache;
    let m = selectedCache.get(amp);
    if (m) return m;
    m = glowing ? glow.clone() : solidMat(true);
    m.onBeforeCompile = (sh, renderer) => {
      if (glowing) glowShader(sh, renderer);
      sh.uniforms.uTime = timeU;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.27;
        #else
          float ph = 0.0;
        #endif
        float kk = clamp(position.y * ${amp.toFixed(3)}, 0.0, 1.6);
        transformed.x += sin(uTime * 1.6 + ph) * kk * 0.07;
        transformed.z += cos(uTime * 1.3 + ph * 1.3) * kk * 0.05;`
      );
    };
    m.customProgramCacheKey = () => `${glowing ? 'glowSway' : 'sway'}${amp}`;
    selectedCache.set(amp, m);
    return m;
  };
  const sway = (amp: number): THREE.MeshStandardMaterial => animated(amp, false);
  const glowSway = (amp: number): THREE.MeshStandardMaterial => animated(amp, true);
  const kelp = solidMat(false);
  kelp.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = timeU;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.29;
      #else
        float ph = 0.0;
      #endif
      float kk = clamp(position.y * 0.25, 0.0, 1.6);
      transformed.x += sin(uTime * 1.1 + ph + position.y * 0.9) * kk * kk * 0.55;
      transformed.z += cos(uTime * 0.9 + ph * 1.2 + position.y * 0.7) * kk * kk * 0.4;`
    );
  };
  kelp.customProgramCacheKey = () => 'kelp';
  return { solid, glow, sway, glowSway, kelp };
}

// ====================================================================================================================
// scatter
// ====================================================================================================================
interface ScatterOpts {
  n: number;
  s0?: number;
  s1?: number;
  tint?: number[];
  /** collider half-size factor (x template radius x scale); 0 / undefined = walk-through */
  collide?: number;
  where?: (x: number, z: number, h: number, slope: number) => boolean;
  tilt?: number;
  yOff?: number;
  sway?: number;
  groups?: number;
  spread?: number;
  margin?: number;
  cast?: boolean;
  occlude?: boolean;
  kelp?: boolean;
  /** stretch factor for the vertical axis */
  sy?: number;
  /** absolute world height (water lilies) instead of ground + yOff */
  absY?: number;
  /** Sample the newly opened outer wilds without changing the original scatter. */
  outer?: boolean;
  /** The newly opened northern/southern reaches beyond the original frontier. */
  further?: boolean;
  imported?: NatureKind;
}

const _o = new THREE.Object3D();
const _c = new THREE.Color();

export function scatter(env: BiomeEnv, rnd: () => number, tpl: Tpl, o: ScatterOpts): THREE.InstancedMesh[] {
  const s0 = o.s0 ?? 0.85;
  const s1 = o.s1 ?? 1.3;
  const pts: { x: number; z: number; h: number; s: number }[] = [];
  const centers: { x: number; z: number }[] = [];
  const tries = o.n * 14;
  for (let t = 0; t < tries && pts.length < o.n; t++) {
    let x: number;
    let z: number;
    if (o.groups) {
      if (centers.length < o.groups) {
        const cx = (rnd() - 0.5) * 240;
        const cz = (rnd() - 0.5) * 240;
        if (env.free(cx, cz, 4)) centers.push({ x: cx, z: cz });
        continue;
      }
      const c = centers[Math.floor(rnd() * centers.length)];
      const a = rnd() * P * 2;
      const d = Math.sqrt(rnd()) * (o.spread ?? 12);
      x = c.x + Math.cos(a) * d;
      z = c.z + Math.sin(a) * d;
    } else {
      const span = o.further ? (WORLD_BOUND - 12) * 2 : o.outer ? 480 : 248;
      x = (rnd() - 0.5) * span;
      z = (rnd() - 0.5) * span;
      if (o.further && Math.max(Math.abs(x), Math.abs(z)) < 240) continue;
      if (o.outer && Math.max(Math.abs(x), Math.abs(z)) < 126) continue;
    }
    const s = s0 + (s1 - s0) * rnd();
    if (!env.free(x, z, tpl.r * s * 0.7 + (o.margin ?? 0))) continue;
    const h = env.h(x, z);
    if (o.where && !o.where(x, z, h, env.slope(x, z))) continue;
    pts.push({ x, z, h, s });
  }
  const out: THREE.InstancedMesh[] = [];
  if (!pts.length) return out;
  // Solid and glow are two halves of one prop. Keep their instance transforms identical.
  const transforms: THREE.Matrix4[] = [];
  const make = (geo: THREE.BufferGeometry, mat: THREE.Material, cast: boolean): void => {
    const im = new THREE.InstancedMesh(geo, mat, pts.length);
    pts.forEach((p, i) => {
      _o.position.set(p.x, o.absY !== undefined ? o.absY : p.h + (o.yOff ?? 0), p.z);
      const tl = o.tilt ?? 0.05;
      _o.rotation.set((rnd() - 0.5) * tl * 2, rnd() * P * 2, (rnd() - 0.5) * tl * 2);
      _o.scale.set(p.s, p.s * (o.sy ?? 1), p.s);
      _o.updateMatrix();
      if (!transforms[i]) transforms[i] = _o.matrix.clone();
      im.setMatrixAt(i, transforms[i]);
      if (o.tint && o.tint.length) _c.setHex(o.tint[Math.floor(rnd() * o.tint.length)]);
      else _c.setScalar(0.86 + rnd() * 0.26);
      im.setColorAt(i, _c);
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.castShadow = cast;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    env.group.add(im);
    out.push(im);
  };
  const cast = o.cast ?? true;
  const solidMat0 = o.kelp ? env.mats.kelp : o.sway ? env.mats.sway(o.sway) : env.mats.solid;
  if (tpl.solid) {
    make(tpl.solid, solidMat0, cast);
    if (o.imported) replaceNatureVisual(out[out.length - 1], o.imported, tpl.h);
  }
  if (tpl.glow) make(tpl.glow, o.sway ? env.mats.glowSway(o.sway) : env.mats.glow, false);
  if (o.collide) {
    for (const p of pts) {
      const r = tpl.r * p.s * o.collide;
      env.collide(p.x - r, p.x + r, p.z - r, p.z + r, p.h + tpl.h * p.s, !!o.occlude);
    }
  }
  if (o.occlude) for (const im of out) env.occlude(im);
  return out;
}

// ====================================================================================================================
// per-island flora
// ====================================================================================================================
function flora(env: BiomeEnv, rnd: () => number): void {
  const S = (tpl: Tpl, o: ScatterOpts): THREE.InstancedMesh[] => scatter(env, rnd, tpl, o);
  const wl = env.terrain.waterLevel;
  const dry = (_x: number, _z: number, h: number): boolean => wl === null || h > wl + 0.25;
  const flat = (_x: number, _z: number, _h: number, sl: number): boolean => sl < 0.5;
  const pal = env.pal;
  switch (env.island) {
    case 0: {
      const pines = [T.pine(11, { trunk: 0x4a3525, a: 0x264e2c, b: 0x326137 }), T.pine(12, { trunk: 0x4a3525, a: 0x2b5a31, b: 0x3b6e3e })];
      pines.forEach((t) => S(t, { n: 52, sway: 0.15, collide: 0.6, groups: 9, spread: 22, s0: 0.85, s1: 1.45, imported: 'PineTree_1' }));
      const oaks = [T.oak(21, { trunk: 0x5a4030, a: 0x4a8a3c, b: 0x5a9a44 }), T.oak(22, { trunk: 0x5a4030, a: 0x3f7d3a, b: 0x56a042 })];
      oaks.forEach((t) => S(t, { n: 20, sway: 0.1, collide: 0.5, groups: 6, spread: 14, imported: 'CommonTree_2' }));
      S(T.birch(31, { a: 0x9bcf6a, b: 0xb5dc7a }), { n: 30, sway: 0.1, collide: 0.5, groups: 5, spread: 12 });
      S(T.boulder(41, 0x7a7f86, 0x6a6f76, 0.7, 0x5f8a45), { n: 34, collide: 0.7, s0: 0.7, s1: 1.8, where: flat, imported: 'Rock_1' });
      S(T.bush(51, { a: new THREE.Color(pal.foliageColor).getHex(), b: 0x4d8a3f, dots: 0xf43f5e }), { n: 70, sway: 0.4, s0: 0.7, s1: 1.4 });
      S(T.bush(52, { a: 0x5a9a44, b: 0x3f7d3a }), { n: 60, sway: 0.4, s0: 0.7, s1: 1.3, imported: 'Bush_1' });
      S(T.flowers(61, [0xfef08a, 0xf9a8d4, 0xffffff, 0xa5b4fc]), { n: 110, sway: 0.8, groups: 14, spread: 7, s0: 0.9, s1: 1.4 });
      S(T.grassTuft(71, { a: 0x6aa14e, b: 0x7ab85a }), { n: 220, sway: 0.9, margin: -0.4, cast: false, imported: 'Grass' });
      S(T.fern(81, 0x3f7d3a, 0x4d8f45), { n: 50, sway: 0.5, groups: 8, spread: 8 });
      break;
    }
    case 1: {
      S(T.saguaro(101), { n: 20, sway: 0.05, collide: 0.7, where: flat, s0: 0.8, s1: 1.5 });
      S(T.saguaro(102), { n: 14, sway: 0.05, collide: 0.7, where: flat, s0: 0.7, s1: 1.3 });
      S(T.barrelCactus(111), { n: 60, where: flat, s0: 0.8, s1: 1.4 });
      S(T.palm(121), { n: 12, sway: 0.1, collide: 0.8, groups: 3, spread: 16, where: flat });
      S(T.deadTree(131, { trunk: 0x6b5a46, branch: 0x7a6850 }), { n: 22, collide: 0.6, where: flat, imported: 'CommonTree_Dead_1' });
      S(T.sandstone(141, { a: 0xd9a366, b: 0xc4864a, c: 0xe2b57a }), { n: 26, collide: 0.8, s0: 0.8, s1: 2.0, where: flat });
      S(T.sandstone(142, { a: 0xe0b074, b: 0xb97a40, c: 0xd9a366 }), { n: 18, collide: 0.8, s0: 0.6, s1: 1.4, where: flat });
      S(T.grassTuft(151, { a: 0xc9b45a, b: 0xb09a46 }, 0.9), { n: 150, sway: 0.9, cast: false });
      S(T.ribArch(161), { n: 6, collide: 0.6, where: flat, s0: 1.0, s1: 1.6 });
      S(T.flowers(171, [0xff5c8a, 0xffd23a, 0xff8a3a]), { n: 36, groups: 6, spread: 6 });
      S(T.emberShrub(181), { n: 40, where: flat, s0: 0.7, s1: 1.2 });
      S(T.ruinPillar(191, { a: 0xe2b57a, b: 0xc99a52 }), { n: 12, collide: 0.8, where: flat });
      break;
    }
    case 2: {
      const sp = [T.pine(201, { trunk: 0x4a3a30, a: 0x274a42, b: 0x30594f, snow: true }), T.pine(202, { trunk: 0x4a3a30, a: 0x2b5148, b: 0x356258, snow: true })];
      sp.forEach((t) => S(t, { n: 56, sway: 0.12, collide: 0.6, groups: 9, spread: 20, s0: 0.85, s1: 1.5 }));
      S(T.crystals(211, { a: 0xbfe8ff, b: 0xe6f6ff, glow: 0x8fd8ff }, 1.0), { n: 34, collide: 0.8, s0: 0.7, s1: 1.8, where: flat });
      S(T.crystals(212, { a: 0xa6d8f5, b: 0xd2eefc, glow: 0x7cc8ff }, 0.6), { n: 36, s0: 0.8, s1: 1.4 });
      S(T.boulder(221, 0xcfd9e2, 0xe8eef4, 0.75, 0xf4f8fc), { n: 40, collide: 0.7, s0: 0.7, s1: 1.8, where: flat });
      S(T.ashMound(231), { n: 90, s0: 0.7, s1: 2.2, tint: [0xf4f8fc, 0xe6eef6], cast: false });
      S(T.deadTree(241, { trunk: 0x5a4a40, branch: 0x6a5a50 }), { n: 12, where: flat, collide: 0.5 });
      S(T.logPile(251, 0x6a5040), { n: 8, collide: 0.6 });
      S(T.igloo(261), { n: 3, collide: 0.9, where: (x, z, h, sl) => sl < 0.3 });
      S(T.reed(271, { stem: 0xb8d6e6, tip: 0xe6f4ff }), { n: 70, sway: 0.5, groups: 10, spread: 7 });
      break;
    }
    case 3: {
      S(T.deadTree(301, { trunk: 0x1d1819, branch: 0x2a2224 }), { n: 40, collide: 0.5, where: flat, imported: 'CommonTree_Dead_1' });
      S(T.deadTree(302, { trunk: 0x2a2224, branch: 0x372c2e }), { n: 22, collide: 0.5, where: flat });
      S(T.basalt(311, { a: 0x3a3436, b: 0x2c2628, glow: 0xff6a1a }), { n: 24, collide: 0.8, s0: 0.7, s1: 1.6, where: flat });
      S(T.shard(321, { a: 0x1a1618, glow: 0xff5a1a }, 3.6), { n: 36, collide: 0.7, where: flat });
      S(T.lavaRock(331), { n: 40, collide: 0.7, s0: 0.7, s1: 1.7, where: flat });
      S(T.ashMound(341), { n: 60, s0: 0.8, s1: 2.4, cast: false });
      S(T.emberShrub(351), { n: 50, sway: 0.4, where: flat });
      S(T.geyser(361, 0xff8a3a), { n: 7, collide: 0.9, where: (x, z, h, sl) => sl < 0.3 });
      S(T.boulder(371, 0x3a3234, 0x2c2628, 0.8), { n: 26, collide: 0.7, s0: 0.7, s1: 1.8, where: flat });
      break;
    }
    case 4: {
      S(T.mangrove(401), { n: 30, sway: 0.1, collide: 0.6, where: dry });
      S(T.mushroom(411, { cap: 0x7ee0c0, stem: 0xeae4cf, spot: 0xffffff }, true, 1.4), { n: 22, collide: 0.5, where: dry });
      S(T.mushroom(412, { cap: 0xc9a0ff, stem: 0xe6dfd0, spot: 0xfff4ff }, true, 1.2), { n: 22, collide: 0.5, where: dry });
      S(T.mushroom(413, { cap: 0xff6a8a, stem: 0xefe6d6, spot: 0xffffff }, false, 1.1), { n: 20, collide: 0.5, where: dry });
      S(T.reed(421, { stem: 0x4a7a4a, tip: 0xb6ffb0 }), { n: 120, sway: 0.5, groups: 16, spread: 6 });
      S(T.sporePod(431, 0x9dff9a), { n: 60, sway: 0.5, where: dry });
      S(T.sporePod(432, 0xe879f9), { n: 40, sway: 0.5, where: dry });
      S(T.fern(441, 0x2f6b3a, 0x3a7d44), { n: 90, sway: 0.5, where: dry, groups: 10, spread: 8 });
      S(T.deadTree(451, { trunk: 0x3a3426, branch: 0x4a4430 }), { n: 18, collide: 0.5, where: dry });
      S(T.lilyPad(461), { n: 90, absY: (wl ?? 0) + 0.08, where: (_x, _z, h) => wl !== null && h < wl - 0.05 && h > wl - 1.6, s0: 0.8, s1: 1.5, tilt: 0.02, cast: false });
      S(T.boulder(471, 0x5a5a48, 0x4a4a3a, 0.7, 0x4f6b3a), { n: 18, collide: 0.7, where: dry });
      break;
    }
    case 5: {
      S(T.crystals(501, { a: 0x8a62d8, b: 0xb48cff, glow: 0xe0b8ff }, 1.2), { n: 36, collide: 0.8, s0: 0.8, s1: 2.0, where: flat });
      S(T.crystals(502, { a: 0x5a82e0, b: 0x7ab8ff, glow: 0x9fe3ff }, 1.0), { n: 24, collide: 0.8, where: flat });
      S(T.crystals(503, { a: 0xc860c8, b: 0xf08af0, glow: 0xffc0ff }, 0.8), { n: 24, collide: 0.8, where: flat });
      S(T.spire(511, { a: 0x6a5a9a, b: 0x544a82 }, 0xe0b8ff), { n: 22, collide: 0.8, s0: 0.8, s1: 1.8, where: flat });
      S(T.twistedPine(521, { trunk: 0x4a3a60, leaf: 0x6a5ab0, leaf2: 0x8a70d0 }), { n: 40, sway: 0.15, collide: 0.5, where: flat });
      S(T.boulder(531, 0x5d5084, 0x4d4270, 0.8), { n: 34, collide: 0.7, s0: 0.7, s1: 1.9, where: flat });
      S(T.crystalFlower(541, 0xe879f9), { n: 60, sway: 0.5, groups: 9, spread: 6 });
      S(T.crystalFlower(542, 0x7dd3fc), { n: 50, sway: 0.5, groups: 8, spread: 6 });
      S(T.grassTuft(551, { a: 0x7a68b8, b: 0x9482d0 }, 0.9), { n: 120, sway: 0.9, cast: false });
      break;
    }
    case 6: {
      S(T.blossomTree(601, { a: 0xf6b8cf, b: 0xf0a0c0, trunk: 0x4a3a30 }), { n: 34, sway: 0.1, collide: 0.5, groups: 7, spread: 16 });
      S(T.blossomTree(602, { a: 0xffd0e0, b: 0xf6b8cf, trunk: 0x4a3a30 }), { n: 20, sway: 0.1, collide: 0.5, groups: 5, spread: 12 });
      S(T.blossomTree(603, { a: 0xd8472f, b: 0xe8692f, trunk: 0x4a3a30 }), { n: 22, sway: 0.1, collide: 0.5, groups: 5, spread: 12 });
      S(T.twistedPine(611, { trunk: 0x3a3028, leaf: 0x2f5a3a, leaf2: 0x3f7048 }), { n: 24, sway: 0.15, collide: 0.5 });
      S(T.bamboo(621), { n: 24, sway: 0.2, groups: 6, spread: 10 });
      S(T.stoneLantern(631), { n: 22, collide: 0.5, where: flat });
      S(T.boulder(641, 0x8a8a82, 0x6f7a62, 0.75, 0x6f8a55), { n: 30, collide: 0.7, where: flat });
      S(T.flowers(651, [0xf9a8d4, 0xffffff, 0xfde68a]), { n: 120, sway: 0.8, groups: 14, spread: 7 });
      S(T.grassTuft(661, { a: 0x5f8a58, b: 0x72a062 }), { n: 180, sway: 0.9, cast: false });
      S(T.fern(671, 0x3f7a4a, 0x4a8a52), { n: 50, sway: 0.5, groups: 8, spread: 8 });
      break;
    }
    case 7: {
      S(T.kelp(701), { n: 120, kelp: true, groups: 22, spread: 8, cast: false });
      S(T.kelp(702), { n: 70, kelp: true, groups: 14, spread: 8, cast: false });
      const cols: [number, number][] = [[0xff7a8a, 0xffb0b8], [0xff9a3a, 0xffc87a], [0xb070e0, 0xd8a8ff], [0x3ac8c0, 0x8ae8e0], [0xf0d040, 0xfff090]];
      cols.forEach(([a, b], i) => S(T.coral(710 + i, i % 4, a, b), { n: 22, collide: i % 2 ? 0.6 : 0, groups: 5, spread: 9, s0: 0.8, s1: 1.8, where: flat }));
      S(T.column(721, { shaft: 0xcfd8d0, trim: 0x8aa8a0 }, false), { n: 12, collide: 0.8, where: flat, s0: 0.9, s1: 1.2 });
      S(T.column(722, { shaft: 0xcfd8d0, trim: 0x8aa8a0 }, true), { n: 22, collide: 0.8, where: flat });
      S(T.clam(731), { n: 24, collide: 0.8, where: flat, s0: 0.8, s1: 1.8 });
      S(T.anchor(741), { n: 5, collide: 0.6, where: flat });
      S(T.gearRuin(751, 0x9a7a3a), { n: 7, collide: 0.9, where: flat, s0: 0.9, s1: 1.6 });
      S(T.boulder(761, 0x7a9a96, 0x5f8480, 0.8), { n: 28, collide: 0.7, where: flat });
      S(T.waterPlant(771), { n: 120, sway: 0.6, cast: false });
      break;
    }
    case 8: {
      S(T.goldTree(801), { n: 36, sway: 0.1, collide: 0.5, groups: 8, spread: 14, where: flat });
      S(T.column(811, { shaft: 0xf4efe4, trim: 0xd9a82a }, false), { n: 22, collide: 0.8, where: flat });
      S(T.column(812, { shaft: 0xeee6d2, trim: 0xd9a82a }, true), { n: 30, collide: 0.8, where: flat });
      S(T.marbleBlock(821, 0xf1ebdc, 0xd9a82a), { n: 24, collide: 0.8, where: flat });
      S(T.bush(831, { a: 0x6aa44a, b: 0x86bc58 }), { n: 60, sway: 0.4, where: flat });
      S(T.flowers(841, [0xffffff, 0xfde68a, 0xf9d4a0]), { n: 100, sway: 0.8, groups: 12, spread: 7 });
      S(T.grassTuft(851, { a: 0x9ac062, b: 0xb0d070 }), { n: 120, sway: 0.9, cast: false });
      S(T.boulder(861, 0xe2dccb, 0xd0c8b0, 0.75), { n: 22, collide: 0.7, where: flat });
      break;
    }
    case 9: {
      S(T.monolith(901, { a: 0x3a3470, edge: 0x22d3ee }), { n: 24, collide: 0.8, where: flat });
      S(T.monolith(902, { a: 0x2c2658, edge: 0xe879f9 }), { n: 18, collide: 0.8, where: flat });
      S(T.pylon(911, 0x22d3ee), { n: 20, collide: 0.8, where: flat });
      S(T.pylon(912, 0xe879f9), { n: 14, collide: 0.8, where: flat });
      S(T.shard(921, { a: 0x241c4a, glow: 0x22d3ee }, 3.2), { n: 36, collide: 0.7, where: flat });
      S(T.shard(922, { a: 0x2a1c52, glow: 0xe879f9 }, 2.6), { n: 28, collide: 0.7, where: flat });
      S(T.hexPad(931, 0x22d3ee), { n: 44, where: flat, cast: false });
      S(T.boulder(941, 0x2d2658, 0x241f48, 0.8), { n: 24, collide: 0.7, where: flat });
      S(T.grassTuft(951, { a: 0x6d28d9, b: 0x22d3ee }, 0.8), { n: 100, sway: 0.9, cast: false });
      break;
    }
    default:
      break;
  }
}

// ====================================================================================================================
// floating things (animated instances)
// ====================================================================================================================
function floaters(env: BiomeEnv, rnd: () => number): void {
  const isl = env.island;
  const mk = (tpl: Tpl, n: number, yMin: number, yMax: number, bob: number, spin: number, s0: number, s1: number, minR = 30): void => {
    const pts: { x: number; z: number; y: number; s: number; ph: number }[] = [];
    for (let t = 0; t < n * 12 && pts.length < n; t++) {
      const a = rnd() * P * 2;
      const r = minR + rnd() * (120 - minR);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r * 0.9;
      if (Math.hypot(x, z - 6) < 34) continue;
      pts.push({ x, z, y: yMin + rnd() * (yMax - yMin), s: s0 + rnd() * (s1 - s0), ph: rnd() * 6.28 });
    }
    const make = (geo: THREE.BufferGeometry, mat: THREE.Material, cast: boolean): void => {
      const im = new THREE.InstancedMesh(geo, mat, pts.length);
      im.castShadow = cast;
      im.frustumCulled = false;
      env.group.add(im);
      const o = new THREE.Object3D();
      env.animators.push((t) => {
        pts.forEach((p, i) => {
          o.position.set(p.x, p.y + Math.sin(t * 0.7 + p.ph) * bob, p.z);
          o.rotation.set(0, t * spin + p.ph, Math.sin(t * 0.5 + p.ph) * 0.05);
          o.scale.setScalar(p.s);
          o.updateMatrix();
          im.setMatrixAt(i, o.matrix);
        });
        im.instanceMatrix.needsUpdate = true;
      });
    };
    if (tpl.solid) make(tpl.solid, env.mats.solid, true);
    if (tpl.glow) make(tpl.glow, env.mats.glow, false);
  };
  if (isl === 5) mk(T.floatingRock(1001, { rock: 0x5d5084, grass: 0x7a68b8, glow: 0xe0b8ff }), 14, 12, 34, 0.6, 0.02, 0.8, 1.7, 36);
  if (isl === 8) {
    mk(T.cloudPuff(1002), 40, -9, -3, 0.4, 0.0, 2.0, 4.0, 90);
    mk(T.floater(1003, { a: 0xf4efe4, glow: 0xffd23a }), 26, 5, 16, 0.5, 0.25, 0.9, 1.6, 20);
  }
  if (isl === 9) mk(T.floater(1004, { a: 0x2a2450, glow: 0x22d3ee }), 34, 4, 22, 0.6, 0.35, 0.8, 1.8, 24);
  if (isl === 5) mk(T.cloudPuff(1005), 34, -14, -6, 0.4, 0.0, 2.4, 5.0, 80);
  if (isl === 2) mk(T.cloudPuff(1006), 10, 26, 36, 0.3, 0.0, 3, 6, 70);
}

// ====================================================================================================================
// water, ice, lava
// ====================================================================================================================
const NOISE_GLSL = /* glsl */ `
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm2(vec2 p){ float s = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p *= 2.03; a *= 0.5; } return s; }
`;

export function lavaMaterial(timeU: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: timeU },
    vertexShader: 'varying vec3 vP; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `${NOISE_GLSL}
      varying vec3 vP; uniform float uTime;
      void main(){
        float n = fbm2(vP.xz * 0.22 + vec2(uTime * 0.06, uTime * 0.035));
        float n2 = fbm2(vP.xz * 0.6 - vec2(uTime * 0.09, 0.0));
        float b = smoothstep(0.34, 0.72, n * 0.7 + n2 * 0.4);
        vec3 col = mix(vec3(0.5, 0.06, 0.02), vec3(1.0, 0.55, 0.1), b);
        col += vec3(1.0, 0.8, 0.3) * pow(b, 5.0) * 0.8;
        gl_FragColor = vec4(col * 1.35, 1.0);
      }`,
  });
}

function ribbon(points: THREE.Vector3[], width: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(n - 1, i + 1)];
    const tx = b.x - a.x;
    const tz = b.z - a.z;
    const l = Math.hypot(tx, tz) || 1;
    const nx = -tz / l;
    const nz = tx / l;
    const w = width * (0.85 + 0.3 * Math.sin(i * 1.7));
    pos.push(points[i].x + nx * w * 0.5, points[i].y, points[i].z + nz * w * 0.5, points[i].x - nx * w * 0.5, points[i].y, points[i].z - nz * w * 0.5);
    if (i < n - 1) {
      const k = i * 2;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export const LAVA_RIVERS: [number, number][][] = [
  [[55, -62], [66, -56], [78, -62], [90, -58], [104, -66]],
  [[-18, 56], [-34, 62], [-52, 58], [-70, 66], [-90, 58]],
];
export const LAVA_POOLS: [number, number, number][] = [[-40, 34, 9], [46, 38, 8.5]];

function curve(pts: [number, number][], step: number): [number, number][] {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], 0, p[1])));
  const n = Math.max(8, Math.round(c.getLength() / step));
  return c.getPoints(n).map((v) => [v.x, v.z] as [number, number]);
}

function surfaces(env: BiomeEnv, rnd: () => number): void {
  const pal = env.pal;
  const isl = env.island;
  const g = env.group;
  const mats = env.mats;
  const addDisc = (x: number, z: number, r: number, mat: THREE.Material, lift = 0.09): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 36), mat);
    m.rotation.x = -P / 2;
    m.position.set(x, env.h(x, z) + lift, z);
    m.receiveShadow = true;
    g.add(m);
    return m;
  };
  void pal;
  const rimStones = (x: number, z: number, r: number, col: number, n = 10): void => {
    const geo = new THREE.IcosahedronGeometry(0.6, 1);
    const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: col, roughness: 0.86, flatShading: true }), n);
    const o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * P * 2 + rnd() * 0.3;
      o.position.set(x + Math.cos(a) * (r + 0.2), env.h(x + Math.cos(a) * r, z + Math.sin(a) * r) + 0.15, z + Math.sin(a) * (r + 0.2));
      o.scale.set(0.9 + rnd() * 0.6, 0.55, 0.8 + rnd() * 0.5);
      if (x === VILLAGE_FISHING.x && z === VILLAGE_FISHING.z && Math.abs(o.position.x - VILLAGE_FISHING.dockX) < 2 && o.position.z > VILLAGE_FISHING.dockZ - 5.5 && o.position.z < VILLAGE_FISHING.dockZ + 1) o.scale.setScalar(0);
      o.rotation.y = rnd() * 3;
      o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
    }
    im.castShadow = true;
    g.add(im);
  };
  const lakes = env.terrain.lakes;
  if (isl === 0 || isl === 1 || isl === 4 || isl === 6) {
    // ordinary / oasis / koi water: a pond in a bowl (see Terrain.ts) with ripples, a mirrored sky and a lapping shore
    const wm = waterMaterial(
      env.timeU,
      env.skyU,
      isl === 1
        ? { shallow: 0x86ecdf, deep: 0x1f9a94, alphaShallow: 0.45, alphaDeep: 0.88, foam: 0.7, ripple: 0.07 }
        : isl === 6
        ? { shallow: 0xa6d8e2, deep: 0x2f7f9a, alphaShallow: 0.4, alphaDeep: 0.86, foam: 0.7, ripple: 0.07 }
        : { shallow: 0x93d3da, deep: 0x1f5f7a, alphaShallow: 0.42, alphaDeep: 0.9, foam: 0.8, ripple: 0.085 }
    );
    if (isl !== 4) {
      for (const l of lakes) {
        const level = l.level ?? env.h(l.x, l.z) + 0.09;
        const m = new THREE.Mesh(pondGeometry(l.x, l.z, l.r, level, env.h), wm);
        m.receiveShadow = true;
        m.renderOrder = 2;
        g.add(m);
        rimStones(l.x, l.z, l.r * 0.9, isl === 1 ? 0xc99a62 : 0x6f7a70, 16);
        // Small reed clusters at the water's edge; decorative, not collision barriers.
        if (isl !== 1) {
          const reeds = T.reed(1200 + Math.round(l.x), { stem: 0x617e49, tip: 0x8b6542 });
          for (const [geometry, material] of [[reeds.solid, env.mats.solid], [reeds.glow, env.mats.glow]] as const) {
            if (!geometry) continue;
            const clusters = new THREE.InstancedMesh(geometry, material, 8);
            const o = new THREE.Object3D();
            for (let i = 0; i < 8; i++) {
              const a = i * P * 2 / 8 + 0.2;
              const x = l.x + Math.cos(a) * l.r * 0.87, z = l.z + Math.sin(a) * l.r * 0.87;
              o.position.set(x, env.h(x, z), z);
              o.rotation.y = a;
              const onDock = l.x === VILLAGE_FISHING.x && l.z === VILLAGE_FISHING.z && Math.abs(x - VILLAGE_FISHING.dockX) < 2 && z > VILLAGE_FISHING.dockZ - 5.5 && z < VILLAGE_FISHING.dockZ + 1;
              o.scale.setScalar(onDock ? 0 : 0.7 + (i % 3) * 0.12);
              o.updateMatrix(); clusters.setMatrixAt(i, o.matrix);
            }
            g.add(clusters);
          }
        }
        // a few lily pads drifting on the surface
        const pad = T.lilyPad(900 + Math.round(l.x));
        if (pad.solid) {
          const n = 7;
          const im = new THREE.InstancedMesh(pad.solid, env.mats.solid, n);
          const o = new THREE.Object3D();
          for (let i = 0; i < n; i++) {
            const a = rnd() * P * 2;
            const d = (0.15 + rnd() * 0.5) * l.r;
            let px = l.x + Math.cos(a) * d, pz = l.z + Math.sin(a) * d;
            // Keep floating foliage off the Moon Pond's dry islet.
            if (l.islet && Math.hypot(px - l.islet.x, pz - l.islet.z) < l.islet.r * 1.4) {
              const away = Math.atan2(l.z - l.islet.z, l.x - l.islet.x);
              px = l.x + Math.cos(away) * l.r * 0.62; pz = l.z + Math.sin(away) * l.r * 0.62;
            }
            o.position.set(px, level + 0.015, pz);
            o.rotation.set(0, rnd() * P * 2, 0);
            o.scale.setScalar(0.7 + rnd() * 0.6);
            o.updateMatrix();
            im.setMatrixAt(i, o.matrix);
          }
          im.castShadow = false;
          im.receiveShadow = true;
          g.add(im);
        }
      }
      // puddles on the roads and in the square
      const pud: Puddle[] = [];
      const clear = (x: number, z: number, r: number): boolean => {
        if (env.slope(x, z) > 0.12) return false;
        for (const o of env.obstacles) if (x > o.minX - r && x < o.maxX + r && z > o.minZ - r && z < o.maxZ + r) return false;
        for (const l of lakes) if (Math.hypot(x - l.x, z - l.z) < l.r + 3.4 + r) return false;
        if (isl === 0 && Math.hypot(x + 8, z + 8) < 5 + r) return false; // the teleporter's terrace
        for (const q of pud) if (Math.hypot(x - q.x, z - q.z) < (r + q.r) * 1.5) return false;
        return true;
      };
      const puddle = (x: number, z: number, r: number): void => {
        if (clear(x, z, r)) pud.push({ x, z, r, squash: 0.6 + rnd() * 0.32, rot: rnd() * P, seed: rnd() * 10 });
      };
      for (let z = 25; z > -90; z -= 8 + rnd() * 5) puddle((rnd() - 0.5) * 4.6, z, 0.7 + rnd() * 0.75);
      for (let x = 9; x < 58; x += 9 + rnd() * 6) puddle(x, -24.5 + (rnd() - 0.5) * 5.4, 0.7 + rnd() * 0.75);
      for (let x = -9; x > -58; x -= 9 + rnd() * 6) puddle(x, -23 + (rnd() - 0.5) * 5.4, 0.7 + rnd() * 0.75);
      for (let i = 0; i < 12; i++) {
        const a = rnd() * P * 2;
        const d = 4.5 + rnd() * 7.5;
        puddle(Math.cos(a) * d, 5 + Math.sin(a) * d, 0.65 + rnd() * 0.6);
      }
      if (pud.length) {
        const pm = waterMaterial(env.timeU, env.skyU, {
          shallow: 0x565c66,
          deep: 0x2c3640,
          alphaShallow: 0.22,
          alphaDeep: 0.72,
          depthRange: 0.14,
          ripple: 0.045,
          reflect: 1.0,
          fresnelBase: 0.3,
        });
        const mesh = new THREE.Mesh(puddleGeometry(pud, env.h, 0.135), pm);
        mesh.receiveShadow = true;
        mesh.renderOrder = 1;
        g.add(mesh);
      }
    }
    if (isl === 6) {
      // koi circling under the surface
      const koi = new THREE.InstancedMesh(new THREE.SphereGeometry(0.28, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }), 12);
      const cols = [0xff7a2a, 0xffffff, 0xff9a4a, 0xffd0a0];
      const o = new THREE.Object3D();
      const k: { l: number; a: number; r: number; sp: number }[] = [];
      for (let i = 0; i < 12; i++) {
        k.push({ l: i % lakes.length, a: rnd() * 6, r: 1.5 + rnd() * (lakes[i % lakes.length].r - 3), sp: 0.3 + rnd() * 0.4 });
        koi.setColorAt(i, new THREE.Color(cols[i % cols.length]));
      }
      env.animators.push((t) => {
        k.forEach((q, i) => {
          const l = lakes[q.l];
          const a = q.a + t * q.sp;
          o.position.set(l.x + Math.cos(a) * q.r, (l.level ?? env.h(l.x, l.z)) - 0.1, l.z + Math.sin(a) * q.r);
          o.rotation.y = -a;
          // Don't draw a swimming fish through a dry island or bank.
          if (env.h(o.position.x, o.position.z) >= (l.level ?? 0) - 0.12) o.scale.setScalar(0);
          else o.scale.set(2.2, 0.5, 0.8);
          o.updateMatrix();
          koi.setMatrixAt(i, o.matrix);
        });
        koi.instanceMatrix.needsUpdate = true;
      });
      koi.frustumCulled = false;
      g.add(koi);
    }
  }
  if (isl === 4) {
    // the whole bog sits under one dark, glowing water sheet
    const wl = env.terrain.waterLevel ?? -0.3;
    const sg = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 1, 1);
    const n = sg.attributes.position.count;
    sg.setAttribute('aDepth', new THREE.Float32BufferAttribute(new Float32Array(n).fill(0.6), 1));
    sg.setAttribute('aFade', new THREE.Float32BufferAttribute(new Float32Array(n).fill(1), 1));
    const sheet = new THREE.Mesh(
      sg,
      waterMaterial(env.timeU, env.skyU, { shallow: 0x2a7a62, deep: 0x1d5a4a, alphaShallow: 0.7, alphaDeep: 0.8, ripple: 0.06, glow: 0.3, reflect: 0.8 })
    );
    sheet.rotation.x = -P / 2;
    sheet.position.y = wl;
    g.add(sheet);
  }
  if (isl === 2) {
    // frozen ponds
    const ice = new THREE.MeshStandardMaterial({ color: 0xbfe6f7, emissive: 0x6fb8e0, emissiveIntensity: 0.18, roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.92 });
    for (const l of lakes) {
      addDisc(l.x, l.z, l.r - 1.2, ice, 0.14);
      const cr = new THREE.MeshBasicMaterial({ color: 0xf4fbff });
      for (let i = 0; i < 9; i++) {
        const a = rnd() * 6.28;
        const len = 1.5 + rnd() * (l.r - 2);
        const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.02, 0.06), cr);
        m.position.set(l.x + Math.cos(a) * len * 0.45, env.h(l.x, l.z) + 0.16, l.z + Math.sin(a) * len * 0.45);
        m.rotation.y = a + (rnd() - 0.5) * 0.4;
        g.add(m);
      }
    }
  }
  if (isl === 3) {
    const lava = lavaMaterial(env.timeU);
    for (const [x, z, r] of LAVA_POOLS) {
      const y = env.h(x, z) + 0.5;
      const m = new THREE.Mesh(new THREE.CircleGeometry(r, 32), lava);
      m.rotation.x = -P / 2;
      m.position.set(x, y, z);
      g.add(m);
      env.light(x, y + 1.2, z, 0xff6a1a, 2.2, 26, 'fire');
      env.taken.push({ x, z, r: r + 1 });
      for (let i = 0; i < 6; i++) env.smoke(new THREE.Vector3(x + (rnd() - 0.5) * r, y + 0.6, z + (rnd() - 0.5) * r));
    }
    for (const river of LAVA_RIVERS) {
      const pts = curve(river, 3).map(([x, z]) => new THREE.Vector3(x, env.h(x, z) + 0.45, z));
      g.add(new THREE.Mesh(ribbon(pts, 7.5), lava));
      pts.forEach((p, i) => {
        if (i % 2 === 0) env.collide(p.x - 2.0, p.x + 2.0, p.z - 2.0, p.z + 2.0, p.y + 1, false);
        if (i % 6 === 0) env.light(p.x, p.y + 1, p.z, 0xff6a1a, 1.6, 20, 'fire');
        env.taken.push({ x: p.x, z: p.z, r: 6 });
      });
    }
  }
  if (isl === 5 || isl === 8 || isl === 9) {
    for (const l of lakes) {
      // glowing crystal pools, each in a bowl with a raised rim at the waterline
      const col = isl === 5 ? 0xb48cff : isl === 8 ? 0xfff1b0 : 0x22d3ee;
      const rim = isl === 8 ? 0xd9a82a : isl === 5 ? 0x6a5a9a : 0x2a2450;
      const level = l.level ?? env.h(l.x, l.z) + 0.12;
      const shore = l.r * 0.78 + 0.8;
      const pool = waterMaterial(env.timeU, env.skyU, {
        shallow: isl === 9 ? 0x1a1040 : col,
        deep: isl === 9 ? 0x07041a : col,
        alphaShallow: 0.6,
        alphaDeep: 0.9,
        ripple: 0.06,
        glow: isl === 9 ? 0.25 : 0.5,
        reflect: 0.8,
      });
      const water = new THREE.Mesh(pondGeometry(l.x, l.z, l.r, level, env.h), pool);
      water.receiveShadow = true;
      water.renderOrder = 2;
      g.add(water);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(shore + 0.25, 0.35, 6, 40), new THREE.MeshStandardMaterial({ color: rim, roughness: 0.4, metalness: isl === 8 ? 0.8 : 0.1 }));
      ring.rotation.x = -P / 2;
      ring.position.set(l.x, level + 0.12, l.z);
      ring.castShadow = true;
      g.add(ring);
      const gl = new THREE.Mesh(new THREE.TorusGeometry(isl === 9 ? shore - 0.3 : shore + 0.35, isl === 9 ? 0.07 : 0.06, 6, 40), new THREE.MeshBasicMaterial({ color: col }));
      gl.rotation.x = -P / 2;
      gl.position.set(l.x, level + (isl === 9 ? 0.22 : 0.5), l.z);
      g.add(gl);
    }
  }
  void mats;
  void addDisc;
}

// ====================================================================================================================
// weather / ambient particles
// ====================================================================================================================
interface FxCfg {
  n: number;
  box: [number, number, number];
  vel: [number, number, number];
  size: number;
  col1: number;
  col2: number;
  wob: number;
  shape: 0 | 1 | 2 | 3;
  add: boolean;
  alpha: number;
}

const FX: FxCfg[] = [
  { n: 160, box: [60, 22, 60], vel: [0.25, 0.25, 0.1], size: 0.09, col1: 0xfff6c0, col2: 0xffffff, wob: 0.8, shape: 0, add: false, alpha: 0.7 }, // 0 pollen
  { n: 420, box: [70, 14, 70], vel: [7.5, 0.1, 2.5], size: 0.07, col1: 0xe8c890, col2: 0xf4dcae, wob: 1.2, shape: 0, add: false, alpha: 0.55 }, // 1 blown sand
  { n: 760, box: [60, 26, 60], vel: [0.7, -1.5, 0.3], size: 0.11, col1: 0xffffff, col2: 0xdcecff, wob: 0.7, shape: 0, add: false, alpha: 0.9 }, // 2 snow
  { n: 460, box: [60, 24, 60], vel: [0.4, 1.3, 0.2], size: 0.1, col1: 0xff7a2a, col2: 0xffc040, wob: 1.6, shape: 0, add: true, alpha: 0.95 }, // 3 embers
  { n: 300, box: [56, 18, 56], vel: [0.1, 0.35, 0.05], size: 0.14, col1: 0x7dffb0, col2: 0xe879f9, wob: 1.0, shape: 0, add: true, alpha: 0.85 }, // 4 spores
  { n: 240, box: [60, 24, 60], vel: [0.2, 0.15, 0.15], size: 0.13, col1: 0xe0b8ff, col2: 0x7dd3fc, wob: 0.9, shape: 3, add: true, alpha: 0.9 }, // 5 crystal motes
  { n: 380, box: [64, 22, 64], vel: [1.2, -0.85, 0.5], size: 0.17, col1: 0xffb8d0, col2: 0xffe0ea, wob: 1.4, shape: 1, add: false, alpha: 0.95 }, // 6 petals
  { n: 280, box: [60, 24, 60], vel: [0.05, 0.9, 0.0], size: 0.16, col1: 0xcff6ff, col2: 0xffffff, wob: 1.3, shape: 2, add: true, alpha: 0.8 }, // 7 bubbles
  { n: 260, box: [60, 24, 60], vel: [0.05, 0.28, 0.05], size: 0.11, col1: 0xffe08a, col2: 0xffffff, wob: 0.8, shape: 0, add: true, alpha: 0.8 }, // 8 gold dust
  { n: 260, box: [60, 24, 60], vel: [0.1, 0.6, 0.1], size: 0.14, col1: 0x22d3ee, col2: 0xe879f9, wob: 0.5, shape: 3, add: true, alpha: 0.9 }, // 9 glitch
];

function weather(env: BiomeEnv, rnd: () => number): void {
  const cfg = FX[Math.min(FX.length - 1, env.island)];
  const pos = new Float32Array(cfg.n * 3);
  const seed = new Float32Array(cfg.n * 4);
  for (let i = 0; i < cfg.n; i++) {
    pos[i * 3] = rnd();
    pos[i * 3 + 1] = rnd();
    pos[i * 3 + 2] = rnd();
    seed[i * 4] = rnd();
    seed[i * 4 + 1] = rnd();
    seed[i * 4 + 2] = rnd();
    seed[i * 4 + 3] = rnd();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const uniforms = {
    uTime: env.timeU,
    uCenter: { value: new THREE.Vector3(0, 8, 20) },
    uBox: { value: new THREE.Vector3(...cfg.box) },
    uVel: { value: new THREE.Vector3(...cfg.vel) },
    uSize: { value: cfg.size },
    uScale: { value: 700 },
    uC1: { value: new THREE.Color(cfg.col1) },
    uC2: { value: new THREE.Color(cfg.col2) },
    uWob: { value: cfg.wob },
    uShape: { value: cfg.shape },
    uAlpha: { value: cfg.alpha },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: cfg.add ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `
      attribute vec4 aSeed;
      uniform float uTime; uniform vec3 uCenter; uniform vec3 uBox; uniform vec3 uVel; uniform float uSize; uniform float uScale; uniform float uWob;
      varying float vA; varying vec3 vSeed;
      void main(){
        vec3 p = position * uBox + uVel * uTime;
        p.x += sin(uTime * uWob + aSeed.x * 30.0) * 0.6; p.z += cos(uTime * uWob * 0.8 + aSeed.y * 30.0) * 0.6;
        vec3 base = uCenter - uBox * 0.5;
        p = mod(p - base, uBox) + base;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * (0.55 + aSeed.z) * uScale / max(0.5, -mv.z);
        float d = length(p - uCenter);
        vA = (1.0 - smoothstep(uBox.x * 0.32, uBox.x * 0.5, d)) * smoothstep(0.0, 2.0, -mv.z);
        vSeed = aSeed.xyz;
      }`,
    fragmentShader: `
      uniform vec3 uC1; uniform vec3 uC2; uniform float uShape; uniform float uAlpha; uniform float uTime;
      varying float vA; varying vec3 vSeed;
      void main(){
        vec2 c = gl_PointCoord - 0.5; float a;
        if (uShape < 0.5) { a = 1.0 - smoothstep(0.18, 0.5, length(c)); }
        else if (uShape < 1.5) { float ang = uTime * 1.6 + vSeed.x * 20.0; mat2 r = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)); vec2 q = r * c; a = 1.0 - smoothstep(0.13, 0.3, length(q * vec2(1.0, 2.3))); }
        else if (uShape < 2.5) { float d = length(c); a = smoothstep(0.5, 0.42, d) * smoothstep(0.26, 0.4, d) + 0.35 * smoothstep(0.1, 0.0, length(c - vec2(-0.14, 0.14))); }
        else { float tw = step(0.35, sin(uTime * 7.0 + vSeed.y * 50.0)); a = step(max(abs(c.x), abs(c.y)), 0.34) * tw; }
        vec3 col = mix(uC1, uC2, vSeed.y);
        gl_FragColor = vec4(col, a * vA * uAlpha);
      }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 6;
  env.group.add(pts);
  env.animators.push((_t, _dt, player) => {
    if (player) uniforms.uCenter.value.set(player.x, player.y + cfg.box[1] * 0.35, player.z);
    uniforms.uScale.value = window.innerHeight * 0.95 * Math.min(window.devicePixelRatio || 1, 2);
  });
}

// ====================================================================================================================
export function buildBiome(env: BiomeEnv): void {
  const rnd = rng(7000 + env.island * 131);
  for (const l of env.terrain.lakes) env.taken.push({ x: l.x, z: l.z, r: l.r + 2.5 });
  buildLandmarks(env, rnd);
  surfaces(env, rnd);
  flora(env, rnd);
  outerWilds(env);
  floaters(env, rnd);
  weather(env, rnd);
}


/** Dress the extra playable fringe independently, preserving all existing landmarks and scatter. */
function outerWilds(env: BiomeEnv): void {
  const rnd = rng(52000 + env.island * 47);
  const pal = env.pal;
  const plants: (() => Tpl)[] = [
    () => T.pine(9001, { trunk: 0x4a3525, a: 0x264e2c, b: 0x326137 }),
    () => T.saguaro(9002),
    () => T.pine(9003, { trunk: 0x4a3525, a: 0x375a4a, b: 0x4a735a, snow: true }),
    () => T.deadTree(9004, { trunk: 0x252024, branch: 0x493638 }),
    () => T.mangrove(9005),
    () => T.crystals(9006, { a: 0x6a4f9a, b: 0xa183cf, glow: 0xd8a8ff }, 1.1),
    () => T.twistedPine(9007, { trunk: 0x49312e, leaf: 0xf0a0c0, leaf2: 0xf7c2d0 }),
    () => T.coral(9008, 1, 0xf0979a, 0xe5c080),
    () => T.goldTree(9009),
    () => T.monolith(9010, { a: 0x3a3470, edge: 0x22d3ee }),
  ];
  const dry = (_x: number, _z: number, h: number, slope: number): boolean =>
    slope < 0.8 && (env.terrain.waterLevel === null || h > env.terrain.waterLevel + 0.15);
  scatter(env, rnd, (plants[env.island] ?? plants[0])(), { n: 110, outer: true, collide: 0.5, s0: 0.8, s1: 1.4, where: dry, imported: env.island === 0 ? 'PineTree_1' : env.island === 3 ? 'CommonTree_Dead_1' : undefined });
  scatter(env, rnd, T.boulder(9020 + env.island, pal.rockColor, pal.hillColor), { n: 75, outer: true, collide: 0.7, s0: 0.8, s1: 1.7, where: dry });
  scatter(env, rnd, T.grassTuft(9040 + env.island, { a: pal.foliageColor, b: pal.hillColor }), { n: 180, outer: true, cast: false, sway: 0.6, where: dry });
  scatter(env, rnd, (plants[env.island] ?? plants[0])(), { n: 85, further: true, collide: 0.5, s0: 0.8, s1: 1.4, where: dry, imported: env.island === 0 ? 'CommonTree_2' : env.island === 3 ? 'CommonTree_Dead_1' : undefined });
  scatter(env, rnd, T.boulder(9060 + env.island, pal.rockColor, pal.hillColor), { n: 60, further: true, collide: 0.7, s0: 0.8, s1: 1.7, where: dry });
  scatter(env, rnd, T.grassTuft(9080 + env.island, { a: pal.foliageColor, b: pal.hillColor }), { n: 140, further: true, cast: false, sway: 0.6, where: dry });
}

export function makeFree(taken: BiomeEnv['taken'], obstacles: BiomeEnv['obstacles']): BiomeEnv['free'] {
  return (x, z, r) => {
    if (Math.abs(x) > WORLD_BOUND - 8 || Math.abs(z) > WORLD_BOUND - 8) return false;
    if (Math.hypot(x, z - 6) < 29 + r) return false;
    if (roadDistance(x, z) < 5.5 + r) return false;
    if (Math.hypot(x - COLOSSEUM.x, z - COLOSSEUM.z) < 14 + r) return false;
    for (const t of taken) if (Math.hypot(x - t.x, z - t.z) < t.r + r) return false;
    for (const o of obstacles) if (x > o.minX - r && x < o.maxX + r && z > o.minZ - r && z < o.maxZ + r) return false;
    return true;
  };
}

// ====================================================================================================================
// the seven stealth boulders along the patrol routes (they block sight lines), dressed per island
// ====================================================================================================================
const TACT: [number, number, number][] = [
  [-8, -36, 1.8],
  [9, -42, 2.1],
  [-26, -24, 2.0],
  [28, -22, 1.9],
  [-35, -52, 2.4],
  [22, -62, 2.2],
  [-14, -64, 2.0],
];
const TACT_COLS: [number, number][] = [
  [0x6f747a, 0x5f646a],
  [0xc9985a, 0xb4824a],
  [0xb8d2e4, 0x9fbfd6],
  [0x2a2426, 0x1d1819],
  [0x4f5a42, 0x3f4a34],
  [0x5d5084, 0x4d4270],
  [0x7a8274, 0x667060],
  [0x7a9a96, 0x5f8480],
  [0xe2dccb, 0xcfc7b0],
  [0x2d2658, 0x241f48],
];

export function tacticalRocks(env: BiomeEnv): void {
  const [a, b] = TACT_COLS[Math.min(TACT_COLS.length - 1, env.island)];
  TACT.forEach(([x, z, s], i) => {
    const tpl = T.boulder(5100 + i + env.island * 10, a, b, 0.85);
    if (!tpl.solid) return;
    const k = s / 1.05;
    const m = new THREE.Mesh(tpl.solid, env.mats.solid);
    const y = env.h(x, z);
    m.position.set(x, y, z);
    m.scale.setScalar(k);
    m.rotation.y = i * 1.3;
    m.castShadow = true;
    m.receiveShadow = true;
    env.group.add(m);
    env.occlude(m);
    env.collide(x - s * 0.85, x + s * 0.85, z - s * 0.85, z + s * 0.85, y + s * 1.5, true);
  });
}
