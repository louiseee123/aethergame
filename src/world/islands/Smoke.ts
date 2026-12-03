// Chimney / forge smoke: a handful of soft puffs per source, animated entirely on the GPU.
import * as THREE from 'three';

export interface SmokeSystem {
  points: THREE.Points;
  add(p: THREE.Vector3): void;
  finish(): void;
  update(dt: number): void;
  setNight(n: number): void;
}

const VERT = /* glsl */ `
attribute vec4 aData;
uniform float uTime;
uniform float uScale;
varying float vA;
void main() {
  float t = fract(uTime * 0.15 + aData.x);
  vec3 p = position + vec3(t * 1.9 + aData.z * t * 1.3, t * 4.4, aData.w * t * 1.3);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float sz = mix(0.55, 2.7, t);
  gl_PointSize = sz * uScale / max(0.5, -mv.z);
  vA = (1.0 - t) * smoothstep(0.0, 0.14, t) * 0.5;
}
`;
const FRAG = /* glsl */ `
uniform vec3 uColor;
varying float vA;
void main() {
  float r = length(gl_PointCoord - 0.5);
  float a = (1.0 - smoothstep(0.12, 0.5, r)) * vA;
  gl_FragColor = vec4(uColor, a);
}
`;

export function createSmokeSystem(): SmokeSystem {
  const sources: THREE.Vector3[] = [];
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: 700 },
      uColor: { value: new THREE.Color(0xdfe3e8) },
    },
  });
  const points = new THREE.Points(new THREE.BufferGeometry(), mat);
  points.frustumCulled = false;
  points.renderOrder = 5;
  const day = new THREE.Color(0xdfe3e8);
  const night = new THREE.Color(0x4a5062);
  let time = 0;
  return {
    points,
    add(p) {
      sources.push(p.clone());
    },
    finish() {
      const per = 7;
      const n = sources.length * per;
      const pos = new Float32Array(n * 3);
      const data = new Float32Array(n * 4);
      let k = 0;
      sources.forEach((s, si) => {
        for (let i = 0; i < per; i++) {
          pos.set([s.x, s.y, s.z], k * 3);
          data.set([(i + (si * 0.37) % 1) / per, 0, Math.sin(si * 7 + i * 2.3) * 0.6, Math.cos(si * 5 + i * 1.7) * 0.6], k * 4);
          k++;
        }
      });
      points.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      points.geometry.setAttribute('aData', new THREE.BufferAttribute(data, 4));
      points.visible = n > 0;
    },
    update(dt) {
      time += dt;
      mat.uniforms.uTime.value = time;
      mat.uniforms.uScale.value = window.innerHeight * 0.95 * Math.min(window.devicePixelRatio || 1, 2);
    },
    setNight(n) {
      (mat.uniforms.uColor.value as THREE.Color).copy(day).lerp(night, n);
    },
  };
}
