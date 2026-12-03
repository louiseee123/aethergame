// Small building blocks shared by the lair seals and the key model: seeded randomness, canvas textures, quick meshes.
import * as THREE from 'three';

export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const hexCss = (c: number, a = 1): string => `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`;
export const mixHex = (a: number, b: number, t: number): number => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();

export type G2 = CanvasRenderingContext2D;

export function canvasTex(w: number, h: number, draw: (g: G2, w: number, h: number) => void, repeat?: [number, number]): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  t.anisotropy = 4;
  return t;
}

export interface MatOpts {
  em?: number;
  emI?: number;
  metal?: number;
  rough?: number;
  opacity?: number;
  map?: THREE.Texture | null;
  emap?: THREE.Texture | null;
  side?: THREE.Side;
  flat?: boolean;
}

export function stdMat(color: number, o: MatOpts = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: o.em ?? 0x000000,
    emissiveIntensity: o.emI ?? (o.em !== undefined ? 1 : 0),
    metalness: o.metal ?? 0.3,
    roughness: o.rough ?? 0.55,
    transparent: o.opacity !== undefined && o.opacity < 1,
    opacity: o.opacity ?? 1,
    map: o.map ?? null,
    emissiveMap: o.emap ?? null,
    side: o.side ?? THREE.FrontSide,
    flatShading: o.flat ?? false,
  });
}

/** additive, unlit: energy, light, magic */
export function glowMat(color: number, opacity = 1, map?: THREE.Texture | null, side: THREE.Side = THREE.DoubleSide): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side, map: map ?? null });
}

export function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = false;
  return m;
}

export const box = (w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
export const cyl = (rt: number, rb: number, h: number, seg: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z);
export const sph = (r: number, mat: THREE.Material, x = 0, y = 0, z = 0, ws = 18, hs = 12): THREE.Mesh => mesh(new THREE.SphereGeometry(r, ws, hs), mat, x, y, z);
export const cone = (r: number, h: number, seg: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => mesh(new THREE.ConeGeometry(r, h, seg), mat, x, y, z);
export const torus = (R: number, r: number, mat: THREE.Material, x = 0, y = 0, z = 0, seg = 28, arc = TAU2): THREE.Mesh => mesh(new THREE.TorusGeometry(R, r, 10, seg, arc), mat, x, y, z);
export const oct = (r: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => mesh(new THREE.OctahedronGeometry(r, 0), mat, x, y, z);
export const plane = (w: number, h: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => mesh(new THREE.PlaneGeometry(w, h), mat, x, y, z);
const TAU2 = Math.PI * 2;

/** a flat soft disc texture (flash, glow) */
let softTex: THREE.CanvasTexture | null = null;
export function softDisc(): THREE.CanvasTexture {
  if (softTex) return softTex;
  softTex = canvasTex(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 1, 32, 32, 31);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  });
  return softTex;
}

export function disposeTree(o: THREE.Object3D): void {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    m.geometry?.dispose?.();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    const kill = (x: THREE.Material): void => {
      const mm = x as THREE.MeshStandardMaterial;
      mm.map?.dispose?.();
      mm.emissiveMap?.dispose?.();
      x.dispose();
    };
    if (Array.isArray(mat)) mat.forEach(kill);
    else if (mat) kill(mat);
  });
}
