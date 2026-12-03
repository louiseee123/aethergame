/**
 * Anime-style impact frames.
 *
 * When a slash lands or a gun crit connects the picture is hijacked for a handful of frames: stark inverted ink
 * (white shapes on black, with a razor slash and radial speed lines burning through the contact point), a negative
 * colour frame tinted by the weapon, a black-on-white counter frame on crits, then a white flash that bleeds back into
 * the scene with a radial blur. A real-time micro-freeze (TimeScale.hitStop) and a camera jolt come with it.
 *
 * It is a full-screen ShaderPass appended after the OutputPass; while idle the pass is disabled so it costs nothing.
 */
import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { TimeScale } from '../core/TimeScale';
import type { SoundManager } from '../core/SoundManager';

export interface ImpactFrameOpts {
  kind: 'slash' | 'gun';
  /** 1 = streak flash (every landed slash), 2 = full inverted frame (heavy / skill finishers), 3 = crit */
  power: 1 | 2 | 3;
  /** world point of contact */
  at: THREE.Vector3;
  /** screen-space angle of the main cut (radians, 0 = left-to-right, + = counter-clockwise) */
  angle?: number;
  /** a second cut crossing the first (spin slash) or a parallel twin (claws) */
  cross?: 'x' | 'twin' | null;
  /** accent colour (weapon / skill colour) */
  tint?: number;
}

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse;
uniform vec2 uRes;
uniform vec2 uCenter;
uniform float uAngle;
uniform float uAngle2;
uniform float uCross;
uniform float uMode;
uniform float uFade;
uniform float uKind;
uniform vec3 uTint;
uniform float uSeed;
uniform float uGrow;
uniform float uPower;
varying vec2 vUv;

float h11(float n) { return fract(sin(n * 91.3458 + uSeed * 17.17) * 47453.5453); }
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

// a cut through the origin: fat in the middle, needle-thin at both ends
float streak(vec2 q, float ang, float len, float w) {
  vec2 d = vec2(cos(ang), sin(ang));
  float along = dot(q, d);
  float across = abs(dot(q, vec2(-d.y, d.x)));
  float t = clamp(abs(along) / len, 0.0, 1.0);
  float width = w * pow(1.0 - t, 0.8) + 0.0007;
  float m = 1.0 - smoothstep(width * 0.82, width, across);
  return m * (1.0 - smoothstep(len * 0.94, len, abs(along)));
}

// radial speed lines that widen away from the contact point
float rays(vec2 q, float count, float inner) {
  float r = length(q);
  float a = atan(q.y, q.x) / 6.2831853 + 0.5;
  float id = floor(a * count);
  float f = fract(a * count);
  float on = step(0.36, h11(id));
  float wdt = min(0.46, mix(0.05, 0.2, h11(id + 13.0)) * (0.4 + r * 1.7));
  float wedge = 1.0 - smoothstep(wdt * 0.55, wdt, abs(f - 0.5));
  float start = inner + h11(id + 7.0) * 0.3;
  return on * wedge * smoothstep(start, start + 0.1, r);
}

void main() {
  vec2 uv = vUv;
  vec2 asp = vec2(uRes.x / uRes.y, 1.0);
  vec2 q = (uv - uCenter) * asp;
  float r = length(q);

  // frame jitter on the hard frames
  if (uMode > 0.5 && uMode < 3.5) {
    uv += (vec2(h11(1.0), h11(2.0)) - 0.5) * 0.010 * uPower;
  }

  vec3 src = texture2D(tDiffuse, uv).rgb;
  vec3 col = src;

  float len = 1.6;
  float w = (uKind > 0.5 ? 0.012 : 0.03) * (0.55 + 0.45 * uPower) * (0.35 + 0.65 * uGrow);
  float s1 = streak(q, uAngle, len, w);
  float s1o = streak(q, uAngle, len, w * 1.9 + 0.003);
  float s2 = 0.0;
  float s2o = 0.0;
  if (uCross > 0.5) {
    vec2 q2 = q;
    if (uCross < 1.5) q2 = q - vec2(-sin(uAngle2), cos(uAngle2)) * 0.075; // twin claw
    s2 = streak(q2, uAngle2, len * 0.9, w * 0.8);
    s2o = streak(q2, uAngle2, len * 0.9, w * 1.6 + 0.003);
  }
  float slash = max(s1, s2);
  float slashO = max(s1o, s2o);
  float core = exp(-r * r * 38.0 / (0.35 + 0.65 * uGrow));
  float rr = rays(q, 54.0, 0.1) * (0.6 + 0.4 * uGrow);

  // soft zoom blur used by the white-out fade
  if (uMode > 3.5 && uMode < 4.5) {
    vec3 acc = vec3(0.0);
    float tot = 0.0;
    for (int i = 0; i < 7; i++) {
      float k = float(i) / 6.0;
      vec2 suv = uCenter + (vUv - uCenter) * (1.0 - 0.07 * uFade * k);
      float wgt = 1.0 - k * 0.6;
      acc += texture2D(tDiffuse, suv).rgb * wgt;
      tot += wgt;
    }
    src = acc / tot;
    float flash = uFade * (0.5 + 0.5 * exp(-r * 2.2));
    col = mix(src, vec3(1.0), flash);
    col += (slash * 0.9 + rr * 0.35) * uFade;
  } else if (uMode > 4.5) {
    // light variant (plain slash): desaturated punch + one bright cut
    float l = lum(src);
    col = mix(src, vec3(l * 1.1), 0.6);
    col = (col - 0.5) * 1.4 + 0.5;
    col = mix(col, vec3(1.0), slashO * 0.0 + slash);
    col += core * 0.5;
    col = mix(col, uTint * 1.4 + 0.2, slashO * (1.0 - slash) * 0.7);
  } else if (uMode > 0.5 && uMode < 1.5) {
    // A: inverted ink - shapes become white on black
    vec2 px = 1.0 / uRes;
    float lx = lum(texture2D(tDiffuse, uv + vec2(px.x * 1.5, 0.0)).rgb) - lum(texture2D(tDiffuse, uv - vec2(px.x * 1.5, 0.0)).rgb);
    float ly = lum(texture2D(tDiffuse, uv + vec2(0.0, px.y * 1.5)).rgb) - lum(texture2D(tDiffuse, uv - vec2(0.0, px.y * 1.5)).rgb);
    float edge = clamp(length(vec2(lx, ly)) * 8.0, 0.0, 1.0);
    float ink = 1.0 - smoothstep(0.3, 0.5, lum(src));
    float shape = clamp(ink * 0.8 + edge * 0.7, 0.0, 1.0);
    col = mix(vec3(0.01, 0.0, 0.025), vec3(1.0), shape);
    col = mix(col, vec3(0.0), rr * 0.0);
    col = mix(col, vec3(1.0), rr);
    col = mix(col, vec3(0.0), slashO * (1.0 - slash));
    col = mix(col, vec3(1.0), slash);
    col = mix(col, vec3(1.0), core);
  } else if (uMode > 1.5 && uMode < 2.5) {
    // B: film negative with a tinted shadow, chromatic split along the cut
    vec2 dir = vec2(cos(uAngle), sin(uAngle)) * 0.006 * uPower;
    vec3 sp;
    sp.r = texture2D(tDiffuse, uv + dir).r;
    sp.g = src.g;
    sp.b = texture2D(tDiffuse, uv - dir).b;
    vec3 neg = vec3(1.0) - sp;
    neg = (neg - 0.5) * 2.0 + 0.5;
    neg = mix(neg, vec3(lum(neg)), 0.3);
    neg = mix(neg, neg * (uTint * 1.5 + 0.25), 0.55);
    col = clamp(neg, 0.0, 1.0);
    col = mix(col, uTint * 0.35, rr * 0.55);
    col = mix(col, vec3(0.02), slashO * (1.0 - slash));
    col = mix(col, vec3(1.0), slash);
    col = mix(col, vec3(1.0), core * 0.85);
  } else if (uMode > 2.5 && uMode < 3.5) {
    // C: black on white counter-frame
    vec2 px = 1.0 / uRes;
    float lx = lum(texture2D(tDiffuse, uv + vec2(px.x * 1.5, 0.0)).rgb) - lum(texture2D(tDiffuse, uv - vec2(px.x * 1.5, 0.0)).rgb);
    float ly = lum(texture2D(tDiffuse, uv + vec2(0.0, px.y * 1.5)).rgb) - lum(texture2D(tDiffuse, uv - vec2(0.0, px.y * 1.5)).rgb);
    float edge = clamp(length(vec2(lx, ly)) * 8.0, 0.0, 1.0);
    float ink = 1.0 - smoothstep(0.3, 0.5, lum(src));
    float shape = clamp(ink * 0.55 + edge * 0.8, 0.0, 1.0);
    col = vec3(1.0 - shape * 0.92);
    col = mix(col, vec3(0.0), rr);
    col = mix(col, uTint * 0.5, slashO * (1.0 - slash) * 0.8);
    col = mix(col, vec3(0.0), slash);
    col = mix(col, vec3(0.0), core * 0.9);
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

interface Segment {
  end: number;
  mode: number;
  fade0?: number;
}

const TIMELINES: Record<1 | 2 | 3, Segment[]> = {
  // [end time (s), shader mode, fade start]; mode 1=A ink, 2=B negative, 3=C counter, 4=white fade, 5=light streak
  1: [
    { end: 0.05, mode: 5 },
    { end: 0.12, mode: 4, fade0: 0.5 },
  ],
  2: [
    { end: 0.055, mode: 1 },
    { end: 0.1, mode: 2 },
    { end: 0.2, mode: 4, fade0: 0.8 },
  ],
  3: [
    { end: 0.065, mode: 1 },
    { end: 0.12, mode: 2 },
    { end: 0.165, mode: 3 },
    { end: 0.29, mode: 4, fade0: 1 },
  ],
};

export class ImpactFrames {
  private pass: ShaderPass | null = null;
  private camera: THREE.Camera | null = null;
  private sound: SoundManager | null = null;
  private shake: ((i: number, d: number) => void) | null = null;
  private active = false;
  /** Accessibility: false skips the full-screen flash (the freeze, shake and sound stay). Persisted by the game. */
  public enabled = true;
  private t = 0;
  private power: 1 | 2 | 3 = 1;
  private readonly v = new THREE.Vector3();
  /** recently fired impact (prevents a 6-shot fan from strobing) */
  private lastAt = -1;

  /** Add the pass to the composer (after the OutputPass). */
  public attach(
    composer: EffectComposer,
    camera: THREE.Camera,
    sound: SoundManager,
    shake: (intensity: number, duration: number) => void
  ): void {
    this.camera = camera;
    this.sound = sound;
    this.shake = shake;
    const pass = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uRes: { value: new THREE.Vector2(1280, 720) },
        uCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uAngle: { value: -0.6 },
        uAngle2: { value: 0.4 },
        uCross: { value: 0 },
        uMode: { value: 0 },
        uFade: { value: 0 },
        uKind: { value: 0 },
        uTint: { value: new THREE.Color(0xff3355) },
        uSeed: { value: 0 },
        uGrow: { value: 1 },
        uPower: { value: 1 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
    });
    pass.enabled = false;
    composer.addPass(pass);
    this.pass = pass;
  }

  /** +1 when `b` lies to the right of `a` on screen (attacker on the left), -1 otherwise. */
  public screenSign(a: THREE.Vector3, b: THREE.Vector3): number {
    const cam = this.camera;
    if (!cam) return 1;
    const x0 = this.v.copy(a).project(cam).x;
    const x1 = new THREE.Vector3().copy(b).project(cam).x;
    return x1 >= x0 ? 1 : -1;
  }

  /** Screen-space angle (aspect-correct, y up) of the line from `a` to `b`. */
  public screenAngle(a: THREE.Vector3, b: THREE.Vector3): number {
    const cam = this.camera;
    if (!cam || !this.pass) return 0;
    const res = this.pass.uniforms.uRes.value as THREE.Vector2;
    const asp = res.x / Math.max(1, res.y);
    const p0 = this.v.copy(a).project(cam);
    const x0 = p0.x * asp;
    const y0 = p0.y;
    const p1 = new THREE.Vector3().copy(b).project(cam);
    return Math.atan2(p1.y - y0, p1.x * asp - x0);
  }

  public setSize(w: number, h: number): void {
    if (this.pass) (this.pass.uniforms.uRes.value as THREE.Vector2).set(w, h);
  }

  public get isActive(): boolean {
    return this.active;
  }

  /** Fire an impact frame. Also triggers the stinger sound, a camera jolt and a short real-time freeze. */
  public trigger(o: ImpactFrameOpts): void {
    const pass = this.pass;
    const cam = this.camera;
    if (!pass || !cam) return;
    const now = performance.now();
    // never restart a running power-2/3 frame with a weaker one; rapid volleys only flash once
    if ((this.active || !this.enabled) && (this.active ? o.power <= this.power : true) && now - this.lastAt < 160) return;
    if (this.active && o.power <= this.power) return;
    this.lastAt = now;

    // contact point -> screen UV
    this.v.copy(o.at);
    this.v.project(cam);
    let cx = this.v.x * 0.5 + 0.5;
    let cy = this.v.y * 0.5 + 0.5;
    if (this.v.z > 1 || !isFinite(cx) || !isFinite(cy)) {
      cx = 0.5;
      cy = 0.5;
    }
    cx = Math.min(0.85, Math.max(0.15, cx));
    cy = Math.min(0.8, Math.max(0.25, cy));

    const u = pass.uniforms;
    (u.uCenter.value as THREE.Vector2).set(cx, cy);
    const ang = o.angle ?? -0.6;
    u.uAngle.value = ang;
    u.uAngle2.value = o.cross === 'x' ? ang + 1.25 * (Math.random() < 0.5 ? 1 : -1) : ang;
    u.uCross.value = o.cross === 'x' ? 1 : o.cross === 'twin' ? 2 : 0;
    u.uKind.value = o.kind === 'gun' ? 1 : 0;
    u.uPower.value = o.power;
    u.uSeed.value = Math.random() * 10;
    (u.uTint.value as THREE.Color).set(o.tint ?? 0xff3355);

    this.power = o.power;
    if (this.enabled) {
      this.t = 0;
      this.active = true;
      pass.enabled = true;
      this.applyFrame(0);
    }

    this.sound?.playImpactFrame(o.kind, o.power);
    if (o.power >= 2) {
      TimeScale.hitStop(o.power === 3 ? 150 : 105);
      this.shake?.(o.power === 3 ? 0.3 : 0.18, o.power === 3 ? 0.28 : 0.2);
    } else {
      this.shake?.(0.08, 0.12);
    }
  }

  /** Advance with REAL (unscaled) seconds. */
  public update(dt: number): void {
    if (!this.active || !this.pass) return;
    this.t += dt;
    const tl = TIMELINES[this.power];
    if (this.t >= tl[tl.length - 1].end) {
      this.active = false;
      this.pass.enabled = false;
      this.pass.uniforms.uMode.value = 0;
      return;
    }
    this.applyFrame(this.t);
  }

  private applyFrame(t: number): void {
    const pass = this.pass;
    if (!pass) return;
    const tl = TIMELINES[this.power];
    let start = 0;
    for (const seg of tl) {
      if (t < seg.end) {
        const k = (t - start) / (seg.end - start);
        pass.uniforms.uMode.value = seg.mode;
        pass.uniforms.uFade.value = seg.fade0 !== undefined ? seg.fade0 * (1 - k) * (1 - k) : 0;
        pass.uniforms.uGrow.value = Math.min(1, 0.45 + 0.55 * (t / 0.04));
        return;
      }
      start = seg.end;
    }
  }
}

/** Shared instance: the game attaches it to the composer; the duel choreography fires it. */
export const ImpactFx = new ImpactFrames();
