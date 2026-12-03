// Little glowing particles that belong to a creature rig (ember sparks off a dragon, motes off a koi, void dust off an
// angler, lightning flecks off a manta). They are simulated in WORLD space (so a trail stays behind the animal as it moves)
// and drawn in the rig root's local space, so no scene reference is needed.
import * as THREE from 'three';

let SPRITE: THREE.Texture | null = null;
export function glowTexture(): THREE.Texture {
  return sprite();
}
function sprite(): THREE.Texture {
  if (SPRITE) return SPRITE;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.28, 'rgba(255,255,255,0.78)');
  gr.addColorStop(0.62, 'rgba(255,255,255,0.18)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  SPRITE = new THREE.CanvasTexture(c);
  return SPRITE;
}

const VERT = /* glsl */ `
uniform float uPx;
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
varying float vA;
varying vec3 vC;
void main(){
  vA = aAlpha; vC = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  // aSize is a diameter in metres: uPx = (screen height / 2) * projection[1][1]
  gl_PointSize = clamp(aSize * uPx / max(0.2, -mv.z), 1.0, 220.0);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */ `
uniform sampler2D map;
varying float vA;
varying vec3 vC;
void main(){
  vec4 t = texture2D(map, gl_PointCoord);
  gl_FragColor = vec4(vC, t.a * vA);
}`;

export interface WispOpts {
  /** additive glow (sparks) or normal alpha (smoke, dust, flame bodies that must stay coloured on a bright sky) */
  additive?: boolean;
  /** 'puff': the particle swells to `grow` times its size and its colour runs to `emit`'s end colour; 'spark': a quick glint */
  mode?: 'spark' | 'puff';
  grow?: number;
  /** upward acceleration in m/s^2 (negative sinks) */
  rise?: number;
  /** velocity damping per second */
  drag?: number;
}

export class Wisps {
  public readonly points: THREE.Points;
  private readonly max: number;
  private readonly pw: Float32Array; // world positions
  private readonly vel: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly size0: Float32Array;
  private readonly col0: Float32Array;
  private readonly col1: Float32Array;
  private readonly lpos: Float32Array;
  private readonly aSize: Float32Array;
  private readonly aAlpha: Float32Array;
  private readonly aColor: Float32Array;
  private readonly geo = new THREE.BufferGeometry();
  private head = 0;
  private readonly inv = new THREE.Matrix4();
  private readonly v = new THREE.Vector3();
  private readonly rise: number;
  private readonly drag: number;
  private readonly puff: boolean;
  private readonly grow: number;

  constructor(max: number, o: WispOpts = {}) {
    this.max = max;
    this.rise = o.rise ?? 0;
    this.drag = o.drag ?? 1.5;
    this.puff = o.mode === 'puff';
    this.grow = o.grow ?? 2.2;
    this.pw = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max).fill(1);
    this.size0 = new Float32Array(max);
    this.col0 = new Float32Array(max * 3);
    this.col1 = new Float32Array(max * 3);
    this.lpos = new Float32Array(max * 3);
    this.aSize = new Float32Array(max);
    this.aAlpha = new Float32Array(max);
    this.aColor = new Float32Array(max * 3);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.lpos, 3));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.aSize, 1));
    this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.aAlpha, 1));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.aColor, 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: sprite() }, uPx: { value: 600 } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: o.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 7;
    const uni = mat.uniforms;
    const sz = new THREE.Vector2();
    this.points.onBeforeRender = (renderer, _scene, camera): void => {
      const rt = renderer.getRenderTarget();
      let h = rt ? rt.height : (renderer.getDrawingBufferSize(sz), sz.y);
      if (!h) h = 600;
      uni.uPx.value = h * 0.5 * (camera as THREE.PerspectiveCamera).projectionMatrix.elements[5];
    };
  }

  /** emit one particle at a WORLD position with a world-space velocity */
  public emit(p: THREE.Vector3, v: THREE.Vector3, life: number, size: number, color: THREE.Color, endColor?: THREE.Color): void {
    const i = this.head;
    this.head = (this.head + 1) % this.max;
    this.pw[i * 3] = p.x;
    this.pw[i * 3 + 1] = p.y;
    this.pw[i * 3 + 2] = p.z;
    this.vel[i * 3] = v.x;
    this.vel[i * 3 + 1] = v.y;
    this.vel[i * 3 + 2] = v.z;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size0[i] = size;
    this.col0[i * 3] = color.r;
    this.col0[i * 3 + 1] = color.g;
    this.col0[i * 3 + 2] = color.b;
    const e = endColor ?? color;
    this.col1[i * 3] = e.r;
    this.col1[i * 3 + 1] = e.g;
    this.col1[i * 3 + 2] = e.b;
  }

  /** a burst of `n` particles (breath, a wing-beat shed, a roar): spread = cone half-angle (rad) around `dir` */
  public burst(p: THREE.Vector3, dir: THREE.Vector3, n: number, speed: number, spread: number, life: number, size: number, color: THREE.Color): void {
    for (let k = 0; k < n; k++) {
      this.v.set(dir.x + (Math.random() - 0.5) * spread * 2, dir.y + (Math.random() - 0.5) * spread * 2, dir.z + (Math.random() - 0.5) * spread * 2).normalize().multiplyScalar(speed * (0.55 + Math.random() * 0.7));
      this.emit(p, this.v, life * (0.7 + Math.random() * 0.6), size * (0.7 + Math.random() * 0.7), color);
    }
  }

  public update(dt: number, root: THREE.Object3D): void {
    root.updateWorldMatrix(true, false);
    this.inv.copy(root.matrixWorld).invert();
    const k = Math.exp(-this.drag * dt);
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) {
        this.aAlpha[i] = 0;
        this.aSize[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const f = Math.max(0, this.life[i] / this.maxLife[i]); // 1 -> 0
      const o = i * 3;
      this.vel[o] *= k;
      this.vel[o + 1] = this.vel[o + 1] * k + this.rise * dt;
      this.vel[o + 2] *= k;
      this.pw[o] += this.vel[o] * dt;
      this.pw[o + 1] += this.vel[o + 1] * dt;
      this.pw[o + 2] += this.vel[o + 2] * dt;
      this.v.set(this.pw[o], this.pw[o + 1], this.pw[o + 2]).applyMatrix4(this.inv);
      this.lpos[o] = this.v.x;
      this.lpos[o + 1] = this.v.y;
      this.lpos[o + 2] = this.v.z;
      // quick fade-in, long fade-out; the size swells then shrinks
      const age = 1 - f;
      if (this.puff) {
        // flame / smoke body: opaque for most of its life, swelling, its colour running to the end colour
        this.aAlpha[i] = Math.min(1, age * 14) * (1 - age * age * age) * 0.85;
        this.aSize[i] = this.size0[i] * (0.5 + (this.grow - 0.5) * Math.sqrt(age));
        const m = Math.min(1, age * 1.35);
        this.aColor[o] = this.col0[o] + (this.col1[o] - this.col0[o]) * m;
        this.aColor[o + 1] = this.col0[o + 1] + (this.col1[o + 1] - this.col0[o + 1]) * m;
        this.aColor[o + 2] = this.col0[o + 2] + (this.col1[o + 2] - this.col0[o + 2]) * m;
      } else {
        this.aAlpha[i] = Math.min(1, age * 12) * f * f * (3 - 2 * f);
        this.aSize[i] = this.size0[i] * (0.55 + 0.9 * Math.sin(Math.PI * Math.min(1, age * 0.85 + 0.12)));
        this.aColor[o] = this.col0[o];
        this.aColor[o + 1] = this.col0[o + 1];
        this.aColor[o + 2] = this.col0[o + 2];
      }
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
  }

  public clear(): void {
    this.life.fill(0);
  }

  public dispose(): void {
    this.geo.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}
