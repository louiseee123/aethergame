// The film look of every cinematic (ultimates, combos, boss reveals, lair seals, bonds): one full-screen pass after the OutputPass that
// adds chromatic aberration, a radial zoom blur, an anamorphic light streak, a colour grade in the cinematic's own colour, a vignette
// and film grain. It eases in when CineOverlay.begin() is called, out on end(), and every damage contact punches it (a flash of
// aberration + zoom blur + streak + bloom, plus a kick of the lens). Outside a cinematic the pass is disabled and costs nothing.
import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';

export type CineKind = 'ult' | 'combo' | 'menace' | 'unseal' | 'bond' | 'victory';

interface Look {
  ca: number;
  blur: number;
  vig: number;
  grain: number;
  sat: number;
  con: number;
  streak: number;
  grade: number;
  bloom: number;
}

const LOOKS: Record<CineKind, Look> = {
  // a clean, saturated hero film
  ult: { ca: 0.0015, blur: 0, vig: 0.4, grain: 0.04, sat: 1.16, con: 1.1, streak: 0.5, grade: 0.34, bloom: 0.2 },
  // a touch brighter and warmer: the pair of them
  combo: { ca: 0.0016, blur: 0, vig: 0.38, grain: 0.04, sat: 1.22, con: 1.08, streak: 0.62, grade: 0.38, bloom: 0.24 },
  // dread: drained colour, heavy vignette, crushed blacks
  menace: { ca: 0.0024, blur: 0, vig: 0.66, grain: 0.065, sat: 0.9, con: 1.18, streak: 0.28, grade: 0.52, bloom: 0.1 },
  unseal: { ca: 0.002, blur: 0, vig: 0.5, grain: 0.05, sat: 1.1, con: 1.12, streak: 0.55, grade: 0.46, bloom: 0.26 },
  // wonder: glowing, soft, very light streaks
  bond: { ca: 0.0012, blur: 0, vig: 0.42, grain: 0.03, sat: 1.2, con: 1.08, streak: 0.5, grade: 0.4, bloom: 0.14 },
  victory: { ca: 0.001, blur: 0, vig: 0.3, grain: 0.03, sat: 1.18, con: 1.06, streak: 0.5, grade: 0.3, bloom: 0.2 },
};

const FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uCenter;
uniform vec2 uRes;
uniform float uTime;
uniform float uCA;
uniform float uBlur;
uniform float uVig;
uniform float uGrain;
uniform float uSat;
uniform float uCon;
uniform float uStreak;
uniform float uGrade;
uniform vec3 uTint;
varying vec2 vUv;

float hash(vec2 p){ p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }

vec3 tap(vec2 p, vec2 ca){
  return vec3(texture2D(tDiffuse, p + ca).r, texture2D(tDiffuse, p).g, texture2D(tDiffuse, p - ca).b);
}

void main(){
  vec2 uv = vUv;
  vec2 d = uv - uCenter;
  float asp = uRes.x / uRes.y;
  float r = length(d * vec2(asp, 1.0));
  vec2 ca = d * uCA * (0.35 + r * 1.6);

  vec3 col;
  if (uBlur > 0.002) {
    // zoom blur toward the centre, stronger at the rim (the centre stays sharp)
    col = vec3(0.0);
    float tw = 0.0;
    for (int i = 0; i < 8; i++) {
      float s = float(i) / 7.0;
      float k = 1.0 - uBlur * s * smoothstep(0.02, 0.6, r);
      float w = 1.0 - s * 0.55;
      col += tap(uCenter + d * k, ca * k) * w;
      tw += w;
    }
    col /= tw;
  } else {
    col = tap(uv, ca);
  }

  // anamorphic streak: bright pixels smear sideways in the accent colour
  if (uStreak > 0.01) {
    vec3 acc = vec3(0.0);
    for (int i = -6; i <= 6; i++) {
      if (i == 0) continue;
      float fi = float(i);
      vec2 o = vec2(fi * 0.0105 / asp * 1.9, 0.0);
      vec3 s = texture2D(tDiffuse, uv + o).rgb;
      float l = dot(s, vec3(0.299, 0.587, 0.114));
      float h = smoothstep(0.78, 1.0, l);
      acc += s * h * (1.0 - abs(fi) / 7.5);
    }
    col += acc * uStreak * 0.085 * mix(vec3(1.0), uTint * 1.5, 0.6);
  }

  // grade: contrast + saturation, then the cinematic's own colour pushed into the shadows and a warm / cool split
  col = (col - 0.5) * uCon + 0.5;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(lum), col, uSat);
  col = mix(col, col * (0.7 + uTint * 0.55), uGrade * 0.55);
  col += uTint * (1.0 - lum) * (1.0 - lum) * uGrade * 0.075;

  // vignette + grain
  float vg = smoothstep(1.0, 0.28, r);
  col *= mix(1.0, vg, uVig);
  col += (hash(uv * uRes + uTime * 61.7) - 0.5) * uGrain;

  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

class CineGradeImpl {
  private pass: ShaderPass | null = null;
  private kind: CineKind = 'ult';
  private on = false;
  /** 0..1 how far the film look has faded in */
  private k = 0;
  private readonly accent = new THREE.Color(0xfbbf24);
  private readonly tint = new THREE.Color(0xffffff);
  // pulses (decay by themselves)
  private pCA = 0;
  private pBlur = 0;
  private pVig = 0;
  private pStreak = 0;
  private pBloom = 0;
  private roll = 0;
  private rollV = 0;
  /** lens kick in degrees (the camera adds it to the fov of the shot) */
  public fovKick = 0;
  /** extra camera roll (rad) */
  public rollKick = 0;
  /** extra bloom strength, added by the game after the day / night cycle sets its own */
  public bloomAdd = 0;
  private enabled = true;
  private readonly v = new THREE.Vector3();

  public attach(composer: EffectComposer): void {
    const pass = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uRes: { value: new THREE.Vector2(1280, 720) },
        uTime: { value: 0 },
        uCA: { value: 0 },
        uBlur: { value: 0 },
        uVig: { value: 0 },
        uGrain: { value: 0 },
        uSat: { value: 1 },
        uCon: { value: 1 },
        uStreak: { value: 0 },
        uGrade: { value: 0 },
        uTint: { value: new THREE.Color(1, 1, 1) },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
    });
    pass.enabled = false;
    composer.addPass(pass);
    this.pass = pass;
  }

  public setSize(w: number, h: number): void {
    this.pass?.uniforms.uRes.value.set(w, h);
  }

  /** accessibility: false drops the film look (the camera work and flashes stay) */
  public setEnabled(on: boolean): void {
    this.enabled = on;
  }

  public get active(): boolean {
    return this.on;
  }

  /** a cinematic starts: `color` is its accent (the grade, the streaks and the shadows lean toward it) */
  public begin(color: number, kind: CineKind = 'ult'): void {
    this.on = true;
    this.kind = kind;
    this.accent.setHex(color);
    // the tint is the accent washed toward white so a red film is warm, not a red wall
    this.tint.copy(this.accent).lerp(new THREE.Color(0xffffff), 0.35);
  }

  public end(): void {
    this.on = false;
  }

  /** a damage contact (power 1..3): aberration, zoom blur, streak and bloom flare up and fall away, and the lens kicks */
  public punch(power = 1, at?: THREE.Vector3, camera?: THREE.Camera): void {
    if (!this.pass) return;
    const p = Math.min(3, Math.max(0.3, power));
    this.pCA = Math.min(0.016, this.pCA + 0.0042 * p);
    this.pBlur = Math.min(0.2, this.pBlur + 0.05 * p);
    this.pVig = Math.min(0.5, this.pVig + 0.11 * p);
    this.pStreak = Math.min(2.2, this.pStreak + 0.55 * p);
    this.pBloom = Math.min(0.8, this.pBloom + 0.2 * p);
    this.fovKick = Math.max(-9, this.fovKick - 1.6 * p); // a quick punch IN (the lens tightens), then it eases back
    this.rollV += (Math.random() < 0.5 ? -1 : 1) * 0.05 * p;
    if (at && camera) {
      this.v.copy(at).project(camera);
      if (Math.abs(this.v.x) < 1.4 && Math.abs(this.v.y) < 1.4 && this.v.z < 1) this.pass.uniforms.uCenter.value.set(this.v.x * 0.5 + 0.5, this.v.y * 0.5 + 0.5);
    } else this.pass.uniforms.uCenter.value.set(0.5, 0.5);
  }

  /** advance with REAL seconds (the film look must not freeze with the hit-stop) */
  public update(dt: number): void {
    const pass = this.pass;
    if (!pass) return;
    dt = Math.min(0.1, dt);
    const want = this.on && this.enabled ? 1 : 0;
    this.k += (want - this.k) * (1 - Math.exp(-dt * (want ? 5 : 3.5)));
    if (this.k < 0.003) this.k = want ? this.k : 0;
    const dec = Math.exp(-dt * 6.2);
    this.pCA *= dec;
    this.pBlur *= dec;
    this.pVig *= dec;
    this.pStreak *= Math.exp(-dt * 4.2);
    this.pBloom *= Math.exp(-dt * 5);
    // the lens: a damped spring back to 0 (so a kick overshoots a little and settles); the roll the same
    this.fovKick *= Math.exp(-dt * 7.5);
    this.rollV += -this.roll * 120 * dt;
    this.rollV *= Math.exp(-dt * 9);
    this.roll += this.rollV * dt;
    this.rollKick = this.enabled ? this.roll : 0;
    if (!this.enabled) this.fovKick = 0;

    const live = this.k > 0.003 || this.pCA > 0.0002 || this.pBlur > 0.004;
    pass.enabled = live && this.enabled;
    this.bloomAdd = this.enabled ? (LOOKS[this.kind].bloom * this.k + this.pBloom) * (live ? 1 : 0) : 0;
    if (!pass.enabled) return;

    const L = LOOKS[this.kind];
    const k = this.k;
    const u = pass.uniforms;
    u.uTime.value = (performance.now() * 0.001) % 100;
    u.uCA.value = L.ca * k + this.pCA;
    u.uBlur.value = L.blur * k + this.pBlur;
    u.uVig.value = Math.min(0.95, L.vig * k + this.pVig);
    u.uGrain.value = L.grain * k;
    u.uSat.value = 1 + (L.sat - 1) * k;
    u.uCon.value = 1 + (L.con - 1) * k;
    u.uStreak.value = L.streak * k + this.pStreak;
    u.uGrade.value = L.grade * k;
    u.uTint.value.copy(this.tint);
    if (this.pBlur < 0.004 && this.pCA < 0.0004) u.uCenter.value.lerp(this._mid, 0.2);
  }

  private readonly _mid = new THREE.Vector2(0.5, 0.5);
}

export const CineGrade = new CineGradeImpl();
