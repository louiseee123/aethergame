// Water: ponds that sit in a real bowl, with a shoreline that follows the depth, drifting ripples, a mirrored sky and
// sun glints - and the puddles that lie on the roads.
import * as THREE from 'three';

const P = Math.PI;

export interface SkyUniforms {
  zenith: { value: THREE.Color };
  horizon: { value: THREE.Color };
  sunDir: { value: THREE.Vector3 };
  sunCol: { value: THREE.Color };
}

export interface WaterOpts {
  /** colour where the water is ankle-deep / over the deep bed */
  shallow: number;
  deep: number;
  alphaShallow?: number;
  alphaDeep?: number;
  /** depth (m) at which the water has taken its deep colour */
  depthRange?: number;
  /** steepness of the ripples */
  ripple?: number;
  /** how much of the sky is mirrored */
  reflect?: number;
  /** how much sky a surface shows when looked straight down at (puddles are more mirror-like than ponds) */
  fresnelBase?: number;
  /** 0..1 white lapping line along the shore */
  foam?: number;
  /** the deep colour glows (crystal pools) */
  glow?: number;
}

/**
 * A lit water surface. It is an ordinary MeshStandardMaterial (so it takes the sun, the hemisphere light and the
 * shadows) with three things added in its shader: the depth baked into each vertex decides colour, opacity and the
 * foam line; two layers of ripples tilt the normal; and the sky above is mirrored in it.
 */
export function waterMaterial(timeU: { value: number }, sky: SkyUniforms, o: WaterOpts): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.28, metalness: 0, transparent: true, depthWrite: false });
  const u = {
    uTime: timeU,
    uSkyZ: sky.zenith,
    uSkyH: sky.horizon,
    uSunDir: sky.sunDir,
    uSunCol: sky.sunCol,
    uShallow: { value: new THREE.Color(o.shallow) },
    uDeep: { value: new THREE.Color(o.deep) },
    uAlpha: { value: new THREE.Vector2(o.alphaShallow ?? 0.5, o.alphaDeep ?? 0.9) },
    uDepthRange: { value: o.depthRange ?? 0.45 },
    uRipple: { value: o.ripple ?? 0.09 },
    uReflect: { value: o.reflect ?? 0.9 },
    uFresBase: { value: o.fresnelBase ?? 0.06 },
    uFoam: { value: o.foam ?? 0 },
    uGlow: { value: o.glow ?? 0 },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aDepth;\nattribute float aFade;\nvarying float vDepth;\nvarying float vFade;\nvarying vec3 vWPos;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvDepth = aDepth;\nvFade = aFade;\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vDepth;
        varying float vFade;
        varying vec3 vWPos;
        uniform float uTime;
        uniform vec3 uSkyZ;
        uniform vec3 uSkyH;
        uniform vec3 uSunDir;
        uniform vec3 uSunCol;
        uniform vec3 uShallow;
        uniform vec3 uDeep;
        uniform vec2 uAlpha;
        uniform float uDepthRange;
        uniform float uRipple;
        uniform float uReflect;
        uniform float uFresBase;
        uniform float uFoam;
        uniform float uGlow;
        float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float wNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        // the slope of a handful of small waves crossing at odd angles
        vec2 wRipple(vec2 p, float t) {
          vec2 g = vec2(0.0);
          vec2 d;
          float ph;
          d = vec2(0.80, 0.60); ph = dot(p, d) * 1.7 + t * 1.10; g += d * cos(ph) * 0.50;
          d = vec2(-0.55, 0.83); ph = dot(p, d) * 2.6 - t * 1.45; g += d * cos(ph) * 0.34;
          d = vec2(0.28, -0.96); ph = dot(p, d) * 4.1 + t * 1.90; g += d * cos(ph) * 0.22;
          d = vec2(-0.93, -0.36); ph = dot(p, d) * 6.3 - t * 2.40; g += d * cos(ph) * 0.14;
          d = vec2(0.62, 0.78); ph = dot(p, d) * 9.7 + t * 3.10; g += d * cos(ph) * 0.09;
          return g;
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // the water laps a little: the line where it meets the bank breathes in and out
        float wDepth = vDepth + 0.012 * sin(uTime * 1.3 + vWPos.x * 0.8 + vWPos.z * 0.6);
        float wDeep = smoothstep(0.0, uDepthRange, wDepth);
        diffuseColor.rgb = mix(uShallow, uDeep, wDeep);
        // a thin line of foam where the water is only a few centimetres deep, broken up along its length
        float wBand = smoothstep(0.0, 0.02, wDepth) * (1.0 - smoothstep(0.03, 0.095, wDepth));
        float wFoam = wBand * smoothstep(0.3, 0.62, wNoise(vWPos.xz * 3.1 + vec2(uTime * 0.25, -uTime * 0.18)) + 0.22 * sin(uTime * 0.9 + wDepth * 40.0)) * uFoam;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.97, 1.0), wFoam);
        diffuseColor.a = (mix(uAlpha.x, uAlpha.y, wDeep) * smoothstep(0.0, 0.05, vDepth) + wFoam * 0.45) * vFade;`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec2 wG = wRipple(vWPos.xz, uTime) * uRipple;
        vec3 wN = normalize(vec3(-wG.x, 1.0, -wG.y));
        normal = normalize((viewMatrix * vec4(wN, 0.0)).xyz);`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 wV = normalize(cameraPosition - vWPos);
        vec3 wR = reflect(-wV, wN);
        float wFres = uFresBase + (1.0 - uFresBase) * pow(1.0 - max(dot(wV, wN), 0.0), 4.0);
        vec3 wSky = mix(uSkyH, uSkyZ, clamp(wR.y * 1.5, 0.0, 1.0));
        float wSun = max(dot(wR, uSunDir), 0.0);
        float wGlint = pow(wSun, 240.0) * 2.4 + pow(wSun, 28.0) * 0.12;
        totalEmissiveRadiance += wSky * wFres * uReflect + uSunCol * wGlint * uReflect + uDeep * uGlow;`
      );
  };
  mat.customProgramCacheKey = () => 'water';
  return mat;
}

/**
 * The surface of a pond as a polar grid. Every vertex knows how deep the water is under it (so the shader can draw the
 * shoreline, the shallows and the foam) and fades out towards the rim of the mesh.
 */
export function pondGeometry(cx: number, cz: number, r: number, level: number, h: (x: number, z: number) => number): THREE.BufferGeometry {
  const R = r * 1.22 + 1.5;
  // a fine polar grid, densest over the outer half where the bank is: the shoreline, the shallows and the foam line are
  // drawn from the depth baked into the vertices, and a coarse grid turns that line into blotches
  const radii: number[] = [];
  for (let i = 1; i <= 14; i++) radii.push((i / 14) * 0.5 * R);
  for (let i = 1; i <= 36; i++) radii.push((0.5 + (i / 36) * 0.5) * R);
  const rings = radii.length;
  const segs = 120;
  const pos: number[] = [cx, level, cz];
  const dep: number[] = [level - h(cx, cz)];
  const fade: number[] = [1];
  const idx: number[] = [];
  for (let i = 1; i <= rings; i++) {
    const rr = radii[i - 1];
    const f = rr / R;
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * P * 2;
      const x = cx + Math.cos(a) * rr;
      const z = cz + Math.sin(a) * rr;
      pos.push(x, level, z);
      dep.push(level - h(x, z));
      // the surface ends at the crest of the bowl's bank: beyond it the ground may dip below the waterline again, and a
      // second, thinner ring of water out there would only look like a stain on the grass
      fade.push(1 - Math.max(0, Math.min(1, (rr - (r + 0.3)) / 0.9)));
    }
  }
  for (let j = 0; j < segs; j++) idx.push(0, 1 + ((j + 1) % segs), 1 + j);
  for (let i = 1; i < rings; i++) {
    const a0 = 1 + (i - 1) * segs;
    const b0 = 1 + i * segs;
    for (let j = 0; j < segs; j++) {
      const j1 = (j + 1) % segs;
      idx.push(a0 + j, a0 + j1, b0 + j, a0 + j1, b0 + j1, b0 + j);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aDepth', new THREE.Float32BufferAttribute(dep, 1));
  g.setAttribute('aFade', new THREE.Float32BufferAttribute(fade, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export interface Puddle {
  x: number;
  z: number;
  r: number;
  /** how much the outline is squashed across its long axis */
  squash: number;
  rot: number;
  seed: number;
}

/** Every puddle of an island in one mesh: an irregular outline that thins out to nothing at the rim. */
export function puddleGeometry(list: Puddle[], h: (x: number, z: number) => number, lift: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const dep: number[] = [];
  const fade: number[] = [];
  const idx: number[] = [];
  const rings = [0.42, 0.78, 1.0, 1.28];
  const segs = 22;
  for (const p of list) {
    const base = pos.length / 3;
    const ph = [p.seed * 1.3, p.seed * 2.9 + 1, p.seed * 4.7 + 2];
    const cr = Math.cos(p.rot);
    const sr = Math.sin(p.rot);
    pos.push(p.x, h(p.x, p.z) + lift, p.z);
    dep.push(0.2);
    fade.push(1);
    for (let i = 0; i < rings.length; i++) {
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * P * 2;
        const wob = 1 + 0.2 * Math.sin(2 * a + ph[0]) + 0.13 * Math.sin(3 * a + ph[1]) + 0.07 * Math.sin(5 * a + ph[2]);
        const lx = Math.cos(a) * p.r * wob * rings[i];
        const lz = Math.sin(a) * p.r * wob * rings[i] * p.squash;
        const x = p.x + lx * cr - lz * sr;
        const z = p.z + lx * sr + lz * cr;
        pos.push(x, h(x, z) + lift, z);
        dep.push((1 - rings[i]) * 0.2);
        fade.push(1);
      }
    }
    for (let j = 0; j < segs; j++) idx.push(base, base + 1 + ((j + 1) % segs), base + 1 + j);
    for (let i = 0; i < rings.length - 1; i++) {
      const a0 = base + 1 + i * segs;
      const b0 = base + 1 + (i + 1) * segs;
      for (let j = 0; j < segs; j++) {
        const j1 = (j + 1) % segs;
        idx.push(a0 + j, a0 + j1, b0 + j, a0 + j1, b0 + j1, b0 + j);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aDepth', new THREE.Float32BufferAttribute(dep, 1));
  g.setAttribute('aFade', new THREE.Float32BufferAttribute(fade, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
