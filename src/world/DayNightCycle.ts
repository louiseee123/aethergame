import { DEN_X, DEN_Z } from '../data/worldLayout';
/**
 * Day / night cycle for the frontier.
 *
 * One game day = `dayLengthSec` real seconds. Every frame the cycle drives:
 *   - a procedural sky dome (gradient, sun disc + glow, moon, twinkling stars, drifting clouds),
 *   - the key light (sun by day, moon by night) on a real arc, incl. warm/cold colour and shadows,
 *   - hemisphere ambient, environment-map level, exposure, fog colour/density and bloom,
 *   - the lantern / hearth / campfire / window glow of the world plus a small pool of real point lights.
 *
 * The island palettes (data/islands.ts) are the *noon* look of each realm; the cycle starts from them and bends
 * them toward dawn / dusk / night. The old `T` weather presets live on as "moods" that tint the result.
 */
import * as THREE from 'three';
import type { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { WorldEnvironment } from './WorldEnvironment';

export interface SkyPalette {
  skyColor: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
}

export interface SkyMood {
  name: string;
  tint: number;
  tintAmt: number;
  fogMul: number;
  sunMul: number;
  hemiMul: number;
  clouds: number;
  stars: number;
}

/** The T-key / "Sky" presets, now expressed as moods that overlay the time of day. */
export const SKY_MOODS: SkyMood[] = [
  { name: 'Golden Frontier', tint: 0xffffff, tintAmt: 0, fogMul: 1, sunMul: 1, hemiMul: 1, clouds: 0.38, stars: 1 },
  { name: 'Crimson Sunset', tint: 0xff6a3d, tintAmt: 0.5, fogMul: 1.12, sunMul: 0.9, hemiMul: 0.85, clouds: 0.5, stars: 0.9 },
  { name: 'Aether Starlight', tint: 0x4a63d8, tintAmt: 0.4, fogMul: 1.2, sunMul: 0.62, hemiMul: 0.78, clouds: 0.15, stars: 2.4 },
  { name: 'Emerald Mist Storm', tint: 0x2f7d6c, tintAmt: 0.55, fogMul: 1.75, sunMul: 0.7, hemiMul: 0.82, clouds: 1, stars: 0.4 },
];

export type DayPhase = 'Dawn' | 'Morning' | 'Midday' | 'Afternoon' | 'Dusk' | 'Evening' | 'Night' | 'Small Hours';

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
}
`;

const SKY_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uHorizon;
uniform vec3 uZenith;
uniform vec3 uGround;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform float uSunVis;
uniform float uGlow;
uniform vec3 uMoonDir;
uniform float uMoonVis;
uniform float uStars;
uniform float uCloud;
uniform vec3 uCloudLit;
uniform vec3 uCloudShade;
uniform float uTime;
varying vec3 vDir;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float hash31(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 d = normalize(vDir);
  float h = d.y;

  // vertical gradient: horizon haze -> zenith
  float g = pow(clamp(h, 0.0, 1.0), 0.48);
  vec3 col = mix(uHorizon, uZenith, g);

  // warm glow hugging the horizon on the sun side + a wide aureole around the sun
  float sd = clamp(dot(d, uSunDir), 0.0, 1.0);
  float band = exp(-abs(h) * 4.6);
  col += uSunCol * band * pow(sd, 3.0) * 0.5 * uGlow;
  col += uSunCol * pow(sd, 9.0) * 0.26 * uGlow;
  col = mix(col, uGround, 1.0 - smoothstep(-0.2, 0.015, h));

  // sun disc
  float disc = smoothstep(0.99935, 0.99975, sd);
  float aboveH = smoothstep(-0.012, 0.02, h);
  col += uSunCol * (disc * 7.5 + pow(sd, 260.0) * 1.1) * uSunVis * aboveH;

  // moon: disc with soft maria + halo
  float md = clamp(dot(d, uMoonDir), 0.0, 1.0);
  float moonDisc = smoothstep(0.99905, 0.99945, md) * smoothstep(-0.012, 0.02, h);
  vec3 up = abs(uMoonDir.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 mx = normalize(cross(up, uMoonDir));
  vec3 my = cross(uMoonDir, mx);
  vec2 mp = vec2(dot(d, mx), dot(d, my)) * 46.0;
  float maria = 0.78 + 0.22 * vnoise(mp * 3.0) * vnoise(mp * 1.3 + 4.0);
  col += (vec3(0.80, 0.87, 1.0) * moonDisc * 2.7 * maria + vec3(0.45, 0.55, 0.85) * pow(md, 70.0) * 0.38 * smoothstep(-0.05, 0.1, h)) * uMoonVis;

  // stars (hash on a 3D cell grid so they stay put on the dome)
  if (uStars > 0.001 && h > -0.03) {
    vec3 sp = d * 95.0;
    vec3 ip = floor(sp);
    vec3 fp = fract(sp) - 0.5;
    float r = hash31(ip);
    float r2 = hash31(ip + 17.3);
    vec3 off = (vec3(hash31(ip + 3.1), hash31(ip + 7.7), hash31(ip + 11.9)) - 0.5) * 0.6;
    float dist = length(fp - off);
    float s = step(0.962, r) * (1.0 - smoothstep(0.0, 0.2 - r2 * 0.11, dist));
    float tw = 0.62 + 0.38 * sin(uTime * (1.4 + r2 * 3.2) + r * 40.0);
    vec3 sc = mix(vec3(0.82, 0.9, 1.0), vec3(1.0, 0.86, 0.7), step(0.6, r2));
    col += sc * s * tw * (1.3 + r2 * 1.6) * uStars * smoothstep(0.0, 0.22, h);
  }

  // drifting clouds on a planar projection (flatten toward the horizon)
  if (h > 0.015 && uCloud > 0.01) {
    vec2 cp = d.xz / (h + 0.14) * 1.55 + vec2(uTime * 0.011, uTime * 0.0045);
    float n = fbm(cp);
    float cov = smoothstep(0.64 - uCloud * 0.3, 0.92 - uCloud * 0.22, n);
    float fade = smoothstep(0.015, 0.2, h);
    float sunSide = pow(sd, 2.0);
    float shade = clamp(fbm(cp + uSunDir.xz * 0.5) * 1.5 - 0.45, 0.0, 1.0);
    vec3 cc = mix(uCloudShade, uCloudLit, clamp(shade * 0.65 + sunSide * 0.5, 0.0, 1.0));
    col = mix(col, cc, cov * fade * 0.92);
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

interface PoolLight {
  light: THREE.PointLight;
  src: number;
  k: number;
}


function sstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
function damp(cur: number, target: number, rate: number, dt: number): number {
  return target + (cur - target) * Math.exp(-rate * dt);
}

export class DayNightCycle {
  /** hours, 0..24 */
  public hour = 9.2;
  /** real seconds for one full game day */
  public dayLengthSec = 600;
  public paused = false;
  /** a film has taken the stage: the sky dome and the haze step aside for a dark backdrop (the world's own light stays) */
  public stageDark = false;
  public readonly stageColor = new THREE.Color(0x070a14);
  public stageDensity = 0.045;
  public onPhaseChange: ((phase: DayPhase, night: boolean) => void) | null = null;

  /** 0 = full day, 1 = deep night (smoothed, read by HUD / audio / AI) */
  public night = 0;
  /** 0..1 how much the sun is up */
  public daylight = 1;
  public sunElevation = 1;

  private readonly dome: THREE.Mesh;
  private readonly domeMat: THREE.ShaderMaterial;
  private readonly pool: PoolLight[] = [];
  private world: WorldEnvironment | null = null;
  private selT = 0;
  private selFor: unknown = null;
  private readonly want = new Set<number>();
  private readonly taken = new Set<number>();
  private pal: SkyPalette = { skyColor: 0xc7d9e8, fogDensity: 0.0062, sunColor: 0xfff1d6, sunIntensity: 1.38 };
  private zenithDay = new THREE.Color(0x5f8fcf);
  private darkIsland = 0;
  private mood: SkyMood = { ...SKY_MOODS[0] };
  private moodTarget: SkyMood = SKY_MOODS[0];
  private moodTint = new THREE.Color(0xffffff);
  private t = 0;
  private lastPhase: DayPhase = 'Morning';
  private glowSent = -1;
  private readonly cHorizon = new THREE.Color();
  private readonly cHorizonDay = new THREE.Color();
  private readonly cNightH = new THREE.Color();
  private readonly cTwiH = new THREE.Color();
  private readonly cZenith = new THREE.Color();
  private readonly cNightZ = new THREE.Color();
  private readonly cTwiZ = new THREE.Color();
  private readonly cGround = new THREE.Color();
  private readonly cSunWarm = new THREE.Color();
  private readonly cSunCol = new THREE.Color();
  private readonly cMoon = new THREE.Color(0x86a8ff);
  private readonly cTmp = new THREE.Color();
  private readonly sunDir = new THREE.Vector3(0.7, 0.8, 0.55).normalize();
  private readonly moonDir = new THREE.Vector3(-0.7, -0.8, 0.35).normalize();
  private readonly vRight = new THREE.Vector3();
  private readonly vUp = new THREE.Vector3();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly renderer: THREE.WebGLRenderer,
    private readonly camera: THREE.Camera,
    private readonly sun: THREE.DirectionalLight,
    private readonly hemi: THREE.HemisphereLight,
    private readonly bloom: UnrealBloomPass,
    private readonly heroLight: THREE.PointLight
  ) {
    this.domeMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      uniforms: {
        uHorizon: { value: new THREE.Color(0xc7d9e8) },
        uZenith: { value: new THREE.Color(0x5f8fcf) },
        uGround: { value: new THREE.Color(0xa9b7c4) },
        uSunDir: { value: this.sunDir },
        uSunCol: { value: new THREE.Color(0xfff1d6) },
        uSunVis: { value: 1 },
        uGlow: { value: 1 },
        uMoonDir: { value: this.moonDir },
        uMoonVis: { value: 0 },
        uStars: { value: 0 },
        uCloud: { value: 0.38 },
        uCloudLit: { value: new THREE.Color(0xffffff) },
        uCloudShade: { value: new THREE.Color(0x9aa8b8) },
        uTime: { value: 0 },
      },
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20), this.domeMat);
    this.dome.scale.setScalar(240);
    this.dome.renderOrder = -1000;
    this.dome.frustumCulled = false;
    this.scene.add(this.dome);

    // a few real point lights that hop between the lanterns / fires nearest to the player
    for (let i = 0; i < 6; i++) {
      const l = new THREE.PointLight(0xffa24a, 0, 15, 1.7);
      l.castShadow = false;
      this.scene.add(l);
      this.pool.push({ light: l, src: -1, k: 0 });
    }

    // shadow frustum for a sun that now travels the whole sky: a box that rides with the hero (see placeShadowBox)
    this.sun.shadow.camera.near = 8;
    this.sun.shadow.camera.far = 330;
    this.sun.shadow.bias = -0.00025;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.camera.updateProjectionMatrix();
  }

  /** half-size (metres) of the square of ground the shadow map covers around the hero */
  private static readonly SHADOW_HALF = 48;

  /**
   * Centre the shadow box on `focus`, snapped to whole shadow-map texels in the light's own frame: the shadows of
   * everything near the hero stay sharp and their edges do not crawl as the hero walks.
   */
  private placeShadowBox(focus: THREE.Vector3, dir: THREE.Vector3): void {
    const sc = this.sun.shadow.camera;
    const half = DayNightCycle.SHADOW_HALF;
    if (sc.right !== half) {
      sc.left = -half;
      sc.right = half;
      sc.top = half;
      sc.bottom = -half;
      sc.updateProjectionMatrix();
    }
    const texel = (half * 2) / this.sun.shadow.mapSize.x;
    // light frame: right / up span the shadow map, dir points at the light
    const right = this.vRight.set(0, 1, 0).cross(dir);
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    right.normalize();
    const up = this.vUp.copy(dir).cross(right).normalize();
    const a = Math.round(focus.dot(right) / texel) * texel;
    const b = Math.round(focus.dot(up) / texel) * texel;
    const c = focus.dot(dir);
    const t = this.sun.target.position;
    t.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(dir, c);
    this.sun.position.copy(t).addScaledVector(dir, 140);
    this.sun.target.updateMatrixWorld();
  }

  /** Noon look of the realm the player is on. */
  public setPalette(p: SkyPalette): void {
    this.pal = { ...p };
    const hsl = { h: 0, s: 0, l: 0 };
    new THREE.Color(p.skyColor).getHSL(hsl);
    // a deeper, more saturated tone of the horizon colour for the top of the dome
    this.zenithDay.setHSL(hsl.h, Math.min(1, hsl.s * 1.45 + 0.08), Math.max(0.05, hsl.l * 0.6));
    const lum = new THREE.Color(p.skyColor).getHSL(hsl).l;
    this.darkIsland = 1 - sstep(0.06, 0.3, lum);
  }

  public attachWorld(world: WorldEnvironment): void {
    this.world = world;
    this.glowSent = -1;
  }

  public setMood(i: number): string {
    this.moodTarget = SKY_MOODS[((i % SKY_MOODS.length) + SKY_MOODS.length) % SKY_MOODS.length];
    return this.moodTarget.name;
  }

  public get moodName(): string {
    return this.moodTarget.name;
  }

  /** Jump the clock (e.g. the Time button or a loaded save). */
  public setHour(h: number): void {
    this.hour = ((h % 24) + 24) % 24;
    this.lastPhase = this.phaseFor(this.hour);
  }

  /** Skip ahead to the next dawn / noon / dusk / midnight and return its label. */
  public skipToNextPhase(): string {
    const marks: [number, string][] = [
      [6.2, 'Dawn'],
      [12, 'Midday'],
      [18.4, 'Dusk'],
      [23.5, 'Midnight'],
    ];
    const next = marks.find((m) => m[0] > this.hour + 0.05) ?? marks[0];
    this.setHour(next[0]);
    this.snap();
    return next[1];
  }

  public phaseFor(h: number): DayPhase {
    if (h >= 5 && h < 7) return 'Dawn';
    if (h >= 7 && h < 11) return 'Morning';
    if (h >= 11 && h < 14) return 'Midday';
    if (h >= 14 && h < 17.4) return 'Afternoon';
    if (h >= 17.4 && h < 19.4) return 'Dusk';
    if (h >= 19.4 && h < 22) return 'Evening';
    if (h >= 22 || h < 1.5) return 'Night';
    return 'Small Hours';
  }

  public get phase(): DayPhase {
    return this.phaseFor(this.hour);
  }

  public get isNight(): boolean {
    return this.night > 0.5;
  }

  public get clockText(): string {
    const hh = Math.floor(this.hour);
    const mm = Math.floor((this.hour - hh) * 60);
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }

  public get phaseIcon(): string {
    const p = this.phase;
    if (p === 'Dawn') return '🌅';
    if (p === 'Dusk') return '🌇';
    return this.night > 0.5 ? '🌙' : '☀️';
  }

  /** Detection-range multiplier for the stealth system: darkness hides the hero. */
  public get stealthFactor(): number {
    return 1 - 0.26 * this.night;
  }

  /** Apply the current state at once (no easing), used after a time skip and on load. */
  public snap(): void {
    this.mood = { ...this.moodTarget };
    this.moodTint.set(this.moodTarget.tint);
    this.apply(0, true);
  }

  public update(dt: number, playerPos?: THREE.Vector3): void {
    this.t += dt;
    if (!this.paused) this.hour = (this.hour + (dt * 24) / this.dayLengthSec) % 24;
    this.apply(dt, false, playerPos);
    const ph = this.phaseFor(this.hour);
    if (ph !== this.lastPhase) {
      this.lastPhase = ph;
      this.onPhaseChange?.(ph, this.night > 0.5);
    }
  }

  // -----------------------------------------------------------------------------------------------
  private apply(dt: number, snap: boolean, playerPos?: THREE.Vector3): void {
    // ---- mood easing -----------------------------------------------------------------------------
    const m = this.mood;
    const mt = this.moodTarget;
    const r = snap ? 100 : 1.6;
    const k = snap ? 1 : 1 - Math.exp(-r * dt);
    m.tintAmt += (mt.tintAmt - m.tintAmt) * k;
    m.fogMul += (mt.fogMul - m.fogMul) * k;
    m.sunMul += (mt.sunMul - m.sunMul) * k;
    m.hemiMul += (mt.hemiMul - m.hemiMul) * k;
    m.clouds += (mt.clouds - m.clouds) * k;
    m.stars += (mt.stars - m.stars) * k;
    this.moodTint.lerp(this.cTmp.set(mt.tint), k);

    // ---- sun / moon on their arcs ------------------------------------------------------------------
    const a = ((this.hour - 6) / 12) * Math.PI;
    this.sunDir.set(Math.cos(a), Math.sin(a) * 0.9, 0.55).normalize();
    this.moonDir.set(-Math.cos(a), -Math.sin(a) * 0.9, 0.38).normalize();
    const e = this.sunDir.y;
    this.sunElevation = e;

    const dayK = sstep(-0.02, 0.4, e);
    const twi = Math.exp(-Math.pow(e / 0.17, 2));
    const nightK = sstep(0.05, -0.27, e);
    this.daylight = dayK;
    this.night = snap ? nightK : damp(this.night, nightK, 6, dt);
    const dawn = this.hour < 12;
    const dark = this.darkIsland;
    // The monster's blight is local, smoothly fading back to the island's authored sky
    // and weather as the player leaves; cinematic stage lighting always takes priority.
    const gloom = !this.stageDark && playerPos ? 1 - sstep(42, 86, Math.hypot(playerPos.x - DEN_X, playerPos.z - DEN_Z)) : 0;

    // ---- sky colours ---------------------------------------------------------------------------------
    const horizonDay = this.cHorizonDay.set(this.pal.skyColor);
    const horizon = this.cHorizon;
    this.cNightH.set(0x0b1430).lerp(horizonDay, 0.1 + 0.2 * dark).multiplyScalar(1 - 0.45 * dark);
    this.cTwiH.set(dawn ? 0xffa585 : 0xff7a43).lerp(horizonDay, 0.18);
    horizon.copy(this.cNightH).lerp(horizonDay, dayK).lerp(this.cTwiH, twi * 0.82);

    const zenith = this.cZenith;
    this.cNightZ.set(0x03071a).lerp(this.zenithDay, 0.06 + 0.2 * dark).multiplyScalar(1 - 0.3 * dark);
    this.cTwiZ.set(dawn ? 0x5b5f9e : 0x3b3f8a).lerp(this.zenithDay, 0.2);
    zenith.copy(this.cNightZ).lerp(this.zenithDay, dayK).lerp(this.cTwiZ, twi * 0.62);

    // mood tint (storm green, crimson sunset, starlit blue...)
    horizon.lerp(this.moodTint, m.tintAmt * 0.62);
    zenith.lerp(this.moodTint, m.tintAmt * 0.45);
    horizon.lerp(this.cTmp.set(0x343a43), gloom * 0.72);
    zenith.lerp(this.cTmp.set(0x1c202b), gloom * 0.72);
    const ground = this.cGround.copy(horizon).multiplyScalar(0.86);

    // ---- key light -----------------------------------------------------------------------------------
    const sunWarm = this.cSunWarm.set(0xff8a3d).lerp(this.cTmp.set(this.pal.sunColor), sstep(0.03, 0.5, e));
    const sunCol = this.cSunCol.copy(sunWarm);
    // The key light carries a little more of the picture and the fill a little less than a flat "everything is
    // ambient" noon, so the soft shadows under the hero, the trees and the houses actually read.
    const sunI = this.pal.sunIntensity * 1.2 * sstep(-0.03, 0.34, e) * m.sunMul;
    const moonI = 0.6 * sstep(0.02, -0.22, e) * (0.75 + 0.25 * Math.min(2, m.stars));
    const useSun = e >= 0;
    const dir = useSun ? this.sunDir : this.moonDir;
    this.placeShadowBox(playerPos ?? this.camera.position, dir);
    this.sun.color.copy(useSun ? sunCol : this.cMoon);
    this.sun.intensity = (useSun ? sunI : moonI) * (1 - 0.48 * gloom);
    // the world's water mirrors this sky
    this.world?.setSky(zenith, horizon, dir, useSun ? sunCol : this.cMoon, useSun ? sunI : moonI);

    // ---- ambient -------------------------------------------------------------------------------------
    const dayHemi = Math.max(0.4, Math.min(0.8, this.pal.sunIntensity * 0.5));
    const hemiI = (0.27 + (dayHemi - 0.27) * dayK + 0.07 * twi) * m.hemiMul;
    this.hemi.intensity = hemiI * (1 - 0.28 * gloom);
    this.hemi.color.set(0x2e4378).lerp(this.cTmp.set(0xeef6ff), dayK).lerp(this.cTmp.set(0xd9b4c4), twi * 0.45);
    this.hemi.groundColor.set(0x0c1020).lerp(this.cTmp.set(0x55493a), dayK);
    this.scene.environmentIntensity = 0.16 + (0.5 - 0.16) * dayK + 0.06 * twi;
    this.renderer.toneMappingExposure = 1.2 + (1.08 - 1.2) * dayK;
    this.bloom.strength = 0.28 + 0.17 * this.night;
    this.bloom.threshold = 0.84 - 0.1 * this.night;

    // ---- fog / background ------------------------------------------------------------------------------
    const fog = this.scene.fog as THREE.FogExp2 | null;
    if (this.stageDark) {
      if (fog) {
        fog.color.copy(this.stageColor);
        fog.density = this.stageDensity;
      }
      if (this.scene.background instanceof THREE.Color) this.scene.background.copy(this.stageColor);
    } else {
      if (fog) {
        fog.color.copy(horizon);
        fog.density = this.pal.fogDensity * m.fogMul * (1 + 0.28 * twi + 0.3 * this.night) + 0.009 * gloom;
      }
      if (this.scene.background instanceof THREE.Color) this.scene.background.copy(horizon);
    }
    this.dome.visible = !this.stageDark;

    // ---- sky dome ---------------------------------------------------------------------------------------
    const u = this.domeMat.uniforms;
    (u.uHorizon.value as THREE.Color).copy(horizon);
    (u.uZenith.value as THREE.Color).copy(zenith);
    (u.uGround.value as THREE.Color).copy(ground);
    (u.uSunCol.value as THREE.Color).copy(sunWarm);
    u.uSunVis.value = sstep(-0.12, 0.02, e) * (1 - 0.7 * Math.min(1, m.clouds * m.clouds * 0.8)) * (1 - 0.82 * gloom);
    u.uGlow.value = 0.35 + 0.65 * (twi * 0.9 + dayK * 0.5) * (1 - 0.3 * this.darkIsland);
    u.uMoonVis.value = sstep(0.1, -0.08, e) * (1 - 0.65 * Math.max(0, m.clouds - 0.6));
    u.uStars.value = Math.max(this.night, this.darkIsland * 0.85) * m.stars * (1 - 0.8 * Math.max(0, m.clouds - 0.7));
    u.uCloud.value = THREE.MathUtils.lerp(m.clouds, 0.92, gloom);
    (u.uCloudLit.value as THREE.Color).set(0xffffff).lerp(sunCol, 0.35 + 0.4 * twi).multiplyScalar(0.12 + 0.88 * dayK + 0.12 * twi);
    (u.uCloudShade.value as THREE.Color).copy(horizon).multiplyScalar(0.62).lerp(this.cTmp.set(0x1a2236), nightK * 0.7);
    u.uTime.value = this.t;
    this.dome.position.copy(this.camera.position);

    // ---- hero rim light --------------------------------------------------------------------------------
    this.heroLight.intensity = 0.85 + 0.75 * this.night;
    this.heroLight.color.set(0x7dd3fc).lerp(this.cTmp.set(0xa5c8ff), this.night);

    // ---- world glow (lanterns, fires, windows) ----------------------------------------------------------
    if (this.world) {
      const gl = Math.round(this.night * 40) / 40; // avoid touching 100s of materials every frame while nothing changes
      if (gl !== this.glowSent) {
        this.glowSent = gl;
        this.world.setNightGlow(this.night);
      }
      this.updateLightPool(dt, playerPos);
    }
  }

  private updateLightPool(dt: number, playerPos?: THREE.Vector3): void {
    const world = this.world;
    if (!world) return;
    const srcs = world.nightLights;
    const night = this.night;
    if (night < 0.01 || srcs.length === 0 || !playerPos) {
      for (const p of this.pool) {
        p.light.intensity = 0;
        p.k = 0;
        p.src = -1;
      }
      return;
    }
    // nearest N sources to the player (re-evaluated a few times per second, not every frame)
    this.selT -= dt;
    if (this.selT <= 0 || this.selFor !== srcs) {
      this.selT = 0.3;
      this.selFor = srcs;
      const order: { i: number; d: number }[] = [];
      for (let i = 0; i < srcs.length; i++) {
        const s = srcs[i];
        const dx = s.pos.x - playerPos.x;
        const dz = s.pos.z - playerPos.z;
        order.push({ i, d: dx * dx + dz * dz });
      }
      order.sort((x, y) => x.d - y.d);
      this.want.clear();
      for (let n = 0; n < Math.min(this.pool.length, order.length); n++) {
        if (order[n].d < 55 * 55) this.want.add(order[n].i);
      }
    }
    const want = this.want;
    const taken = this.taken;
    taken.clear();
    for (const p of this.pool) if (p.src >= 0 && want.has(p.src)) taken.add(p.src);
    for (const p of this.pool) {
      if (p.src >= 0 && want.has(p.src)) {
        p.k = Math.min(1, p.k + dt * 2.2);
      } else {
        p.k = Math.max(0, p.k - dt * 2.8);
        if (p.k <= 0) {
          p.src = -1;
          for (const w of want) {
            if (!taken.has(w)) {
              p.src = w;
              taken.add(w);
              break;
            }
          }
        }
      }
      if (p.src >= 0) {
        const s = srcs[p.src];
        const fl = s.kind === 'fire' ? 1 + 0.16 * Math.sin(this.t * 13 + p.src * 2.1) + 0.1 * Math.sin(this.t * 7.7 + p.src) : 1 + 0.025 * Math.sin(this.t * 3 + p.src);
        p.light.position.copy(s.pos);
        p.light.color.set(s.color);
        p.light.distance = s.range;
        p.light.intensity = s.intensity * night * p.k * fl;
      } else {
        p.light.intensity = 0;
      }
    }
  }

  public dispose(): void {
    this.scene.remove(this.dome);
    this.dome.geometry.dispose();
    this.domeMat.dispose();
    for (const p of this.pool) this.scene.remove(p.light);
  }
}
