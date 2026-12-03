// Small self-animating effects shared by the class bodies and the class weapons: violet flame wisps and glow cards.
// Everything animates itself in onBeforeRender (no update hook is needed on the skin or the weapon).
import * as THREE from 'three';

let flameGeo: THREE.BufferGeometry | null = null;
/** a curling flame leaf: base at the origin, tip at +Y (about 1.25 tall) */
function flameLeaf(): THREE.BufferGeometry {
  if (flameGeo) return flameGeo;
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(0.44, 0.26, 0.16, 0.8);
  s.quadraticCurveTo(0.26, 1.04, 0.04, 1.26);
  s.quadraticCurveTo(-0.12, 0.74, -0.4, 0.46);
  s.quadraticCurveTo(-0.34, 0.14, 0, 0);
  flameGeo = new THREE.ShapeGeometry(s, 5);
  return flameGeo;
}

const flameMats = new Map<number, THREE.MeshBasicMaterial>();
export function flameMat(color: number, opacity = 0.8): THREE.MeshBasicMaterial {
  const k = color * 100 + Math.round(opacity * 100);
  let m = flameMats.get(k);
  if (!m) {
    // (normal blending: additive fire turns white against a bright sky)
    m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
    flameMats.set(k, m);
  }
  return m;
}

/**
 * A little cluster of violet flame leaves rising along local +Y. `size` is the height of the tallest leaf in metres.
 * (the leaves flicker and sway on their own)
 */
export function flameWisp(color: number, size: number, leaves = 3, seed = 0, mats?: { core: THREE.Material; hot: THREE.Material }): THREE.Group {
  const g = new THREE.Group();
  const parts: { m: THREE.Mesh; ph: number; base: number; sx: number }[] = [];
  for (let i = 0; i < leaves; i++) {
    const m = new THREE.Mesh(flameLeaf(), mats ? (i === 1 ? mats.hot : mats.core) : flameMat(i === 0 ? color : i === 1 ? 0xf0cfff : color, i === 1 ? 0.85 : 0.92));
    const k = 1 - i * 0.22;
    const base = size * k;
    m.scale.set(base * 0.62, base, 1);
    m.rotation.y = (i / leaves) * Math.PI + seed;
    m.rotation.z = (i - (leaves - 1) / 2) * 0.28;
    m.renderOrder = 6;
    m.frustumCulled = false;
    g.add(m);
    parts.push({ m, ph: seed * 3.1 + i * 2.1, base, sx: 0.62 });
  }
  // (a Group is never a render item: the first leaf drives the whole cluster)
  parts[0].m.onBeforeRender = () => {
    const t = performance.now() * 0.001;
    for (const p of parts) {
      const f = 1 + 0.22 * Math.sin(t * 9 + p.ph) + 0.1 * Math.sin(t * 17 + p.ph * 1.7);
      p.m.scale.set(p.base * p.sx * (1.05 - 0.12 * Math.sin(t * 7 + p.ph)), p.base * f, 1);
      p.m.rotation.z += Math.sin(t * 3.3 + p.ph) * 0.004;
    }
  };
  return g;
}

let glowTex: THREE.CanvasTexture | null = null;
function radialTex(): THREE.CanvasTexture {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  gr.addColorStop(0.6, 'rgba(255,255,255,0.14)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

/** a soft additive glow sprite (eyes, gems, crystals) */
export function glowSprite(color: number, size: number, opacity = 0.8): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  s.scale.setScalar(size);
  s.renderOrder = 7;
  return s;
}

/** makes a mesh breathe (scale pulse) on its own */
export function pulse(obj: THREE.Object3D, amp = 0.12, speed = 3, phase = 0): void {
  const base = obj.scale.clone();
  const prev = obj.onBeforeRender;
  obj.onBeforeRender = (...a) => {
    const k = 1 + amp * Math.sin(performance.now() * 0.001 * speed + phase);
    obj.scale.set(base.x * k, base.y * k, base.z * k);
    prev.apply(obj, a as never);
  };
}

/** slow self-spin about an axis */
export function spin(obj: THREE.Object3D, axis: 'x' | 'y' | 'z', rate: number, phase = 0): void {
  const prev = obj.onBeforeRender;
  obj.onBeforeRender = (...a) => {
    obj.rotation[axis] = phase + performance.now() * 0.001 * rate;
    prev.apply(obj, a as never);
  };
}

/** a flame material (own copy, so a skin can recolour its fire) */
export function ownFlameMat(color: number, opacity = 0.9): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
}

let streakTexture: THREE.CanvasTexture | null = null;
/** a thin anamorphic streak (eye flares) */
export function streakSprite(color: number, w: number, h: number, opacity = 0): THREE.Sprite {
  if (!streakTexture) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 32;
    const g = c.getContext('2d')!;
    const gx = g.createLinearGradient(0, 0, 256, 0);
    gx.addColorStop(0, 'rgba(255,255,255,0)');
    gx.addColorStop(0.5, 'rgba(255,255,255,1)');
    gx.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gx;
    g.fillRect(0, 0, 256, 32);
    g.globalCompositeOperation = 'destination-in';
    const gy = g.createLinearGradient(0, 0, 0, 32);
    gy.addColorStop(0, 'rgba(0,0,0,0)');
    gy.addColorStop(0.5, 'rgba(0,0,0,1)');
    gy.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gy;
    g.fillRect(0, 0, 256, 32);
    streakTexture = new THREE.CanvasTexture(c);
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: streakTexture, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  s.scale.set(w, h, 1);
  s.renderOrder = 7;
  return s;
}
