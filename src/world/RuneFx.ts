// What a rune does to the weapon it is imbued in. Every rune gets its own living aura: glowing sparks that are born on the weapon
// and then drift in the WORLD (so they trail behind a swing), lightning, helixes of vines or frost, crystals, a hovering sigil
// drawn with the rune's own glyph. The aura is a child of the weapon model; `update(dt)` runs from the rig's animation tick.
import * as THREE from 'three';
import type { EnchantmentId } from '../core/types';
import { drawRune } from '../ui/icons/draw';
import { canvasTex, glowMat, mulberry, softDisc } from './islands/GateKit';

const TAU = Math.PI * 2;
const rnd = mulberry(20241);
const R = (a = 0, b = 1): number => a + (b - a) * rnd();

// ------------------------------------------------------------------------------------------------------------------------
// textures (shared, tiny)
// ------------------------------------------------------------------------------------------------------------------------
const texCache = new Map<string, THREE.CanvasTexture>();
function cached(key: string, make: () => THREE.CanvasTexture): THREE.CanvasTexture {
  let t = texCache.get(key);
  if (!t) {
    t = make();
    texCache.set(key, t);
  }
  return t;
}
const css = (c: number, a = 1): string => `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`;

const glyphTex = (id: string, color: number): THREE.CanvasTexture =>
  cached(`g:${id}`, () =>
    canvasTex(128, 128, (g) => {
      g.clearRect(0, 0, 128, 128);
      drawRune(g, id, color);
    })
  );
const starTex = (): THREE.CanvasTexture =>
  cached('star', () =>
    canvasTex(64, 64, (g) => {
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 14);
      r.addColorStop(0, 'rgba(255,255,255,1)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, 64, 64);
      g.fillStyle = 'rgba(255,255,255,0.95)';
      for (const [w, h] of [[2.4, 60], [60, 2.4]]) {
        g.beginPath();
        g.moveTo(32 - w / 2, 32);
        g.lineTo(32, 32 - h / 2);
        g.lineTo(32 + w / 2, 32);
        g.lineTo(32, 32 + h / 2);
        g.closePath();
        g.fill();
      }
    })
  );
const crescentTex = (color: number): THREE.CanvasTexture =>
  cached(`cres:${color}`, () =>
    canvasTex(128, 128, (g) => {
      g.save();
      g.shadowColor = css(color, 0.95);
      g.shadowBlur = 16;
      g.fillStyle = css(color, 0.95);
      g.beginPath();
      g.arc(64, 64, 42, 0, TAU);
      g.fill();
      g.globalCompositeOperation = 'destination-out';
      g.shadowBlur = 0;
      g.beginPath();
      g.arc(82, 58, 38, 0, TAU);
      g.fill();
      g.restore();
      g.globalCompositeOperation = 'source-over';
      g.strokeStyle = 'rgba(255,235,235,0.9)';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(64, 64, 41, Math.PI * 0.62, Math.PI * 1.38);
      g.stroke();
    })
  );
const haloTex = (color: number): THREE.CanvasTexture =>
  cached(`halo:${color}`, () =>
    canvasTex(128, 128, (g) => {
      g.translate(64, 64);
      g.strokeStyle = css(color, 0.95);
      g.shadowColor = css(color, 1);
      g.shadowBlur = 12;
      g.lineWidth = 5;
      g.beginPath();
      g.arc(0, 0, 36, 0, TAU);
      g.stroke();
      g.lineWidth = 2;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU;
        const r0 = 41;
        const r1 = i % 2 ? 50 : 58;
        g.beginPath();
        g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
        g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
        g.stroke();
      }
    })
  );
const reticleTex = (color: number): THREE.CanvasTexture =>
  cached(`ret:${color}`, () =>
    canvasTex(128, 128, (g) => {
      g.translate(64, 64);
      g.strokeStyle = css(color, 0.95);
      g.shadowColor = css(color, 1);
      g.shadowBlur = 10;
      g.lineWidth = 3.4;
      g.beginPath();
      g.arc(0, 0, 38, 0, TAU);
      g.stroke();
      g.lineWidth = 3;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU;
        g.beginPath();
        g.moveTo(Math.cos(a) * 26, Math.sin(a) * 26);
        g.lineTo(Math.cos(a) * 58, Math.sin(a) * 58);
        g.stroke();
      }
      g.beginPath();
      g.arc(0, 0, 3, 0, TAU);
      g.fillStyle = css(color, 1);
      g.fill();
    })
  );

// ------------------------------------------------------------------------------------------------------------------------
// building blocks
// ------------------------------------------------------------------------------------------------------------------------
interface Frame {
  /** parent world matrix and its inverse (refreshed once per frame) */
  m: THREE.Matrix4;
  inv: THREE.Matrix4;
}

interface Part {
  obj: THREE.Object3D;
  tick: (t: number, dt: number, f: Frame) => void;
}

interface SprayOpts {
  n: number;
  color: number;
  size: number;
  life: [number, number];
  /** world gravity m/s^2: + falls, - rises */
  grav?: number;
  drag?: number;
  /** spawn in the weapon's own frame: position p, velocity v */
  emit: (p: THREE.Vector3, v: THREE.Vector3) => void;
  fade?: (a: number) => number;
  tex?: THREE.Texture;
  /** overall brightness */
  gain?: number;
}

const _p = new THREE.Vector3();
const _v = new THREE.Vector3();

/** sparks that are born on the weapon and then live in the world, so a swing leaves them hanging behind it */
function spray(o: SprayOpts): Part {
  const n = o.n;
  const wp = new Float32Array(n * 3);
  const wv = new Float32Array(n * 3);
  const age = new Float32Array(n);
  const life = new Float32Array(n);
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const base = new THREE.Color(o.color);
  for (let i = 0; i < n; i++) {
    life[i] = R(o.life[0], o.life[1]);
    age[i] = -R(0, life[i]); // not yet born: staggered
  }
  const geo = new THREE.BufferGeometry();
  const pa = new THREE.BufferAttribute(pos, 3);
  const ca = new THREE.BufferAttribute(col, 3);
  geo.setAttribute('position', pa);
  geo.setAttribute('color', ca);
  const mat = new THREE.PointsMaterial({
    size: o.size,
    map: o.tex ?? softDisc(),
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  const fade = o.fade ?? ((a: number) => Math.sin(Math.min(1, a) * Math.PI) ** 0.7);
  const grav = o.grav ?? 0;
  const drag = o.drag ?? 0;
  const gain = o.gain ?? 1;
  return {
    obj: pts,
    tick: (_t, dt, f) => {
      const k = Math.exp(-drag * dt);
      const e = f.m.elements;
      for (let i = 0; i < n; i++) {
        age[i] += dt;
        if (age[i] < 0) {
          col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0;
          continue;
        }
        if (age[i] >= life[i]) {
          age[i] = 0;
          life[i] = R(o.life[0], o.life[1]);
          o.emit(_p, _v);
          // the velocity turns with the weapon (rotation part of its world matrix), the position goes through all of it
          const vx = _v.x * e[0] + _v.y * e[4] + _v.z * e[8];
          const vy = _v.x * e[1] + _v.y * e[5] + _v.z * e[9];
          const vz = _v.x * e[2] + _v.y * e[6] + _v.z * e[10];
          _p.applyMatrix4(f.m);
          wp[i * 3] = _p.x;
          wp[i * 3 + 1] = _p.y;
          wp[i * 3 + 2] = _p.z;
          wv[i * 3] = vx;
          wv[i * 3 + 1] = vy;
          wv[i * 3 + 2] = vz;
        } else {
          wp[i * 3] += wv[i * 3] * dt;
          wp[i * 3 + 1] += wv[i * 3 + 1] * dt;
          wp[i * 3 + 2] += wv[i * 3 + 2] * dt;
          wv[i * 3 + 1] -= grav * dt;
          if (drag > 0) {
            wv[i * 3] *= k;
            wv[i * 3 + 1] *= k;
            wv[i * 3 + 2] *= k;
          }
        }
        _p.set(wp[i * 3], wp[i * 3 + 1], wp[i * 3 + 2]).applyMatrix4(f.inv);
        pos[i * 3] = _p.x;
        pos[i * 3 + 1] = _p.y;
        pos[i * 3 + 2] = _p.z;
        const b = fade(age[i] / life[i]) * gain;
        col[i * 3] = base.r * b;
        col[i * 3 + 1] = base.g * b;
        col[i * 3 + 2] = base.b * b;
      }
      pa.needsUpdate = true;
      ca.needsUpdate = true;
    },
  };
}

/** points on a helix around the weapon (coils, vines, serpents, waves) */
function helix(o: {
  n: number;
  color: number;
  size: number;
  len: number;
  radius: number | ((z01: number, t: number) => number);
  turns: number;
  speed: number;
  phase?: number;
  z0?: number;
  z1?: number;
  tex?: THREE.Texture;
  gain?: number;
  flow?: number;
}): Part {
  const pos = new Float32Array(o.n * 3);
  const col = new Float32Array(o.n * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({ size: o.size, map: o.tex ?? softDisc(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  const c = new THREE.Color(o.color);
  const z0 = (o.z0 ?? 0.12) * o.len;
  const z1 = (o.z1 ?? 1.0) * o.len;
  return {
    obj: pts,
    tick: (t) => {
      for (let i = 0; i < o.n; i++) {
        let u = i / (o.n - 1);
        if (o.flow) u = (u + t * o.flow) % 1;
        const a = (o.phase ?? 0) + u * o.turns * TAU + t * o.speed;
        const r = typeof o.radius === 'number' ? o.radius : o.radius(u, t);
        pos[i * 3] = Math.cos(a) * r;
        pos[i * 3 + 1] = Math.sin(a) * r;
        pos[i * 3 + 2] = z0 + (z1 - z0) * u;
        const b = (0.45 + 0.55 * Math.sin(u * Math.PI)) * (o.gain ?? 1);
        col[i * 3] = c.r * b;
        col[i * 3 + 1] = c.g * b;
        col[i * 3 + 2] = c.b * b;
      }
      (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    },
  };
}

/** a soft glowing shell round the blade */
function shell(len: number, radius: number, color: number, pulse: (t: number) => number, z0 = 0.1, z1 = 1.0): Part {
  const L = (z1 - z0) * len;
  const geo = new THREE.CylinderGeometry(radius * 0.75, radius, L, 10, 1, true);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0, z0 * len + L / 2);
  const mat = glowMat(color, 0.2, null, THREE.DoubleSide);
  const m = new THREE.Mesh(geo, mat);
  return {
    obj: m,
    tick: (t) => {
      mat.opacity = 0.2 * pulse(t);
      const s = 1 + 0.12 * (pulse(t) - 1);
      m.scale.set(s, s, 1);
    },
  };
}

/** crackling lightning between two points of the blade, redrawn at `hz` */
function arcs(o: { count: number; len: number; color: number; core: number; hz: number; reach: number; jag: number; segs?: number }): Part {
  const segs = o.segs ?? 9;
  const g = new THREE.Group();
  const lines: { line: THREE.Line; pos: Float32Array }[] = [];
  for (let k = 0; k < o.count; k++) {
    const pos = new Float32Array((segs + 1) * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: k === 0 ? o.core : o.color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    line.frustumCulled = false;
    g.add(line);
    lines.push({ line, pos });
  }
  let acc = 1;
  const redraw = (): void => {
    for (const { line, pos } of lines) {
      const a = R(0, TAU);
      const za = R(0.1, 0.55) * o.len;
      const zb = Math.min(o.len * 1.05, za + R(0.3, 0.7) * o.len);
      const r0 = 0.03;
      const rr = R(0.5, 1) * o.reach;
      const aa = a + R(-1, 1);
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const bulge = Math.sin(u * Math.PI);
        const ang = a + (aa - a) * u;
        const rad = r0 + rr * bulge * 0.5 + (i === 0 || i === segs ? 0 : R(-1, 1) * o.jag);
        pos[i * 3] = Math.cos(ang) * rad;
        pos[i * 3 + 1] = Math.sin(ang) * rad;
        pos[i * 3 + 2] = za + (zb - za) * u + (i === 0 || i === segs ? 0 : R(-1, 1) * o.jag * 0.6);
      }
      (line.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      line.visible = rnd() < 0.82;
    }
  };
  return {
    obj: g,
    tick: (_t, dt) => {
      acc += dt;
      if (acc >= 1 / o.hz) {
        acc = 0;
        redraw();
      }
    },
  };
}

function sprite(tex: THREE.Texture, color: number, size: number, tick: (s: THREE.Sprite, t: number, dt: number) => void, additive = true): Part {
  const m = new THREE.SpriteMaterial({ map: tex, color, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, opacity: 1 });
  const s = new THREE.Sprite(m);
  s.scale.set(size, size, 1);
  return { obj: s, tick: (t, dt) => tick(s, t, dt) };
}

/** the rune's own glyph, hovering and orbiting the weapon like a sigil */
function sigil(id: string, color: number, len: number, o: { r?: number; z?: number; size?: number; speed?: number } = {}): Part {
  const r = o.r ?? 0.3;
  const z = (o.z ?? 0.55) * len;
  const size = o.size ?? 0.34;
  return sprite(glyphTex(id, color), 0xffffff, size, (s, t) => {
    const a = t * (o.speed ?? 0.9);
    s.position.set(Math.cos(a) * r, Math.sin(a) * r * 0.8 + 0.06, z + Math.sin(t * 1.7) * 0.05 * len);
    const k = 0.9 + 0.1 * Math.sin(t * 3.1);
    s.scale.set(size * k, size * k, 1);
    (s.material as THREE.SpriteMaterial).opacity = 0.62 + 0.38 * Math.sin(t * 2.3 + 1);
  });
}

const along = (len: number, a = 0.1, b = 1): number => R(a, b) * len;
const ringPos = (p: THREE.Vector3, z: number, r: number, a = R(0, TAU)): THREE.Vector3 => p.set(Math.cos(a) * r, Math.sin(a) * r, z);

// ------------------------------------------------------------------------------------------------------------------------
// the fifteen runes
// ------------------------------------------------------------------------------------------------------------------------
type Build = (len: number, glow: number) => Part[];

const BUILD: Partial<Record<EnchantmentId, Build>> = {
  // ---- the five old weapon runes -------------------------------------------------------------------------------------
  blaze_edge: (len, glow) => [
    shell(len, 0.07, glow, (t) => 1 + 0.35 * Math.sin(t * 17) * Math.sin(t * 5.3)),
    spray({ n: 30, color: 0xff8a2a, size: 0.075, life: [0.5, 1.1], grav: -2.4, drag: 0.6, emit: (p, v) => { ringPos(p, along(len), 0.04); v.set(R(-0.3, 0.3), R(-0.3, 0.3), R(-0.2, 0.3)); } }),
    spray({ n: 10, color: 0xffd27a, size: 0.05, life: [0.25, 0.55], grav: -3.5, emit: (p, v) => { ringPos(p, along(len, 0.7, 1), 0.03); v.set(R(-0.5, 0.5), R(-0.5, 0.5), R(0, 0.6)); } }),
    sprite(softDisc(), 0xff5a10, 0.42, (s, t) => { s.position.set(R(-0.012, 0.012), R(-0.012, 0.03), len * (1.0 + 0.02 * Math.sin(t * 23))); const k = 0.8 + 0.5 * Math.abs(Math.sin(t * 13)); s.scale.set(0.3 * k, 0.5 * k, 1); (s.material as THREE.SpriteMaterial).opacity = 0.7; }),
  ],
  frost_coil: (len, glow) => [
    shell(len, 0.06, glow, (t) => 1 + 0.15 * Math.sin(t * 2.2)),
    helix({ n: 26, color: 0xb6efff, size: 0.06, len, radius: 0.09, turns: 3.2, speed: 3.2 }),
    helix({ n: 20, color: glow, size: 0.045, len, radius: 0.12, turns: 2.4, speed: -2.0, phase: 2 }),
    spray({ n: 20, color: 0xcfeeff, size: 0.12, life: [0.9, 1.6], grav: 0.7, drag: 0.8, gain: 0.5, emit: (p, v) => { ringPos(p, along(len), 0.07); v.set(R(-0.15, 0.15), R(-0.15, 0.15), R(-0.1, 0.1)); } }),
  ],
  voltaic_surge: (len, glow) => [
    shell(len, 0.055, glow, (t) => 1 + 0.4 * Math.sin(t * 41) * Math.sin(t * 9)),
    arcs({ count: 3, len, color: glow, core: 0xffffff, hz: 20, reach: 0.34, jag: 0.06 }),
    spray({ n: 22, color: 0xfff08a, size: 0.05, life: [0.15, 0.36], drag: 2, emit: (p, v) => { ringPos(p, along(len), 0.05); v.set(R(-1.4, 1.4), R(-1.4, 1.4), R(-1, 1.4)); } }),
    sprite(starTex(), 0xfff6b0, 0.32, (s, t) => { s.position.set(0, 0, len * 1.02); const k = Math.max(0, Math.sin(t * 31) * Math.sin(t * 7.3)); s.scale.set(0.12 + 0.3 * k, 0.12 + 0.3 * k, 1); }),
  ],
  vampiric_siphon: (len, glow) => [
    shell(len, 0.06, glow, (t) => 1 + 0.5 * Math.max(0, Math.sin(t * 6.6)) ** 3 + 0.3 * Math.max(0, Math.sin(t * 6.6 - 0.9)) ** 3),
    spray({ n: 16, color: 0xc01818, size: 0.065, life: [0.5, 0.95], grav: 7, emit: (p, v) => { p.set(R(-0.02, 0.02), -0.03, along(len, 0.3, 1)); v.set(R(-0.05, 0.05), 0, 0); } }),
    // the blade drinks: wisps run from the tip to the hilt
    spray({ n: 14, color: 0xff5a5a, size: 0.05, life: [0.4, 0.7], drag: 1, emit: (p, v) => { ringPos(p, len * R(0.85, 1.02), R(0.05, 0.22)); v.set(-p.x * 2.2, -p.y * 2.2, -len * R(1.3, 2.0)); } }),
    sigil('vampiric_siphon', glow, len, { r: 0.26, size: 0.3 }),
  ],
  deadeye_rune: (len, glow) => [
    shell(len, 0.045, glow, (t) => 1 + 0.2 * Math.sin(t * 4)),
    sprite(reticleTex(glow), 0xffffff, 0.34, (s, t) => { s.position.set(0, 0, len + 0.2); (s.material as THREE.SpriteMaterial).rotation = t * 0.8; const k = 1 + 0.12 * Math.sin(t * 5); s.scale.set(0.34 * k, 0.34 * k, 1); (s.material as THREE.SpriteMaterial).opacity = 0.75; }),
    spray({ n: 14, color: 0xd9a8ff, size: 0.045, life: [0.5, 1.0], grav: -0.4, emit: (p, v) => { ringPos(p, along(len, 0.4, 1.05), 0.06); v.set(R(-0.2, 0.2), R(-0.2, 0.2), R(0.1, 0.6)); } }),
  ],

  // ---- the ten lair runes --------------------------------------------------------------------------------------------
  heartwood_bloom: (len, glow) => [
    shell(len, 0.055, glow, (t) => 1 + 0.2 * Math.sin(t * 2.4)),
    helix({ n: 30, color: 0x6fd24a, size: 0.05, len, radius: 0.07, turns: 3.6, speed: 0.8, gain: 1.1 }),
    helix({ n: 22, color: 0xa0f070, size: 0.04, len, radius: 0.09, turns: 2.8, speed: 0.8, phase: 3 }),
    // leaves and falling petals
    spray({ n: 18, color: 0x7ee05a, size: 0.085, life: [1.0, 1.8], grav: 0.55, drag: 0.5, emit: (p, v) => { const a = R(0, TAU); ringPos(p, along(len), 0.07, a); v.set(-Math.sin(a) * 0.45, Math.cos(a) * 0.45, R(-0.1, 0.2)); } }),
    spray({ n: 14, color: 0xffc8e4, size: 0.075, life: [1.1, 2.0], grav: 0.4, drag: 0.4, emit: (p, v) => { const a = R(0, TAU); ringPos(p, along(len, 0.3, 1), 0.08, a); v.set(Math.cos(a) * 0.3, Math.sin(a) * 0.3 + 0.2, R(-0.1, 0.3)); } }),
    sigil('heartwood_bloom', glow, len),
  ],
  sunsting_venom: (len, glow) => [
    shell(len, 0.05, glow, (t) => 1 + 0.18 * Math.sin(t * 3.3)),
    spray({ n: 18, color: 0xffb21f, size: 0.075, life: [0.55, 1.0], grav: 5.5, emit: (p, v) => { p.set(R(-0.02, 0.02), -0.035, along(len, 0.4, 1)); v.set(R(-0.04, 0.04), 0, R(0, 0.1)); } }),
    spray({ n: 28, color: 0xffe08a, size: 0.045, life: [0.8, 1.5], grav: -0.25, drag: 0.4, emit: (p, v) => { const a = R(0, TAU); ringPos(p, along(len), 0.06, a); v.set(-Math.sin(a) * 0.55, Math.cos(a) * 0.55, R(-0.05, 0.3)); } }),
    sprite(starTex(), 0xfff1b0, 0.4, (s, t) => { s.position.set(0, 0, len * 1.02); const k = 0.7 + 0.5 * Math.sin(t * 6); (s.material as THREE.SpriteMaterial).rotation = t * 1.4; s.scale.set(0.34 * k, 0.34 * k, 1); }),
    sigil('sunsting_venom', glow, len, { size: 0.32 }),
  ],
  wyrmfrost_fang: (len, glow) => {
    // frost crystals that grow out of the blade, spaced along it
    const cryst: Part[] = [];
    const n = 7;
    for (let i = 0; i < n; i++) {
      const g = new THREE.ConeGeometry(0.022, 0.13, 5);
      g.translate(0, 0.065, 0);
      const m = new THREE.Mesh(g, glowMat(0xd6f6ff, 0.8));
      const side = i % 2 ? 1 : -1;
      const ang = side * (0.5 + R(0, 0.6));
      m.rotation.set(0, 0, -side * 0.9 + R(-0.3, 0.3));
      const z = len * (0.2 + 0.78 * (i / (n - 1)));
      cryst.push({
        obj: m,
        tick: (t) => {
          const grow = 0.55 + 0.45 * Math.sin(t * 1.3 + i * 1.9);
          m.position.set(Math.sin(ang) * 0.025, Math.cos(ang) * 0.03 * side, z);
          m.scale.set(1 + 0.4 * grow, 0.6 + 1.1 * grow, 1 + 0.4 * grow);
        },
      });
    }
    return [
      shell(len, 0.06, glow, (t) => 1 + 0.12 * Math.sin(t * 2)),
      ...cryst,
      spray({ n: 26, color: 0xd6f4ff, size: 0.15, life: [1.0, 1.8], grav: 1.1, drag: 0.7, gain: 0.45, emit: (p, v) => { ringPos(p, along(len), 0.07); v.set(R(-0.2, 0.2), R(-0.1, 0.1), R(-0.1, 0.1)); } }),
      spray({ n: 14, color: 0xffffff, size: 0.05, tex: starTex(), life: [0.5, 1.1], drag: 1.2, emit: (p, v) => { ringPos(p, along(len), 0.1); v.set(R(-0.5, 0.5), R(-0.5, 0.5), R(-0.3, 0.3)); } }),
      sigil('wyrmfrost_fang', glow, len),
    ];
  },
  magma_heart: (len, glow) => {
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffe3a0 }));
    return [
      shell(len, 0.07, glow, (t) => 1 + 0.4 * Math.abs(Math.sin(t * 2.4)) + 0.15 * Math.sin(t * 13)),
      { obj: core, tick: (t) => { const k = 1 + 0.35 * Math.max(0, Math.sin(t * 5.2)) ** 2; core.scale.setScalar(k); core.position.set(0, 0.04, len * 0.2); } },
      sprite(softDisc(), 0xff6a1a, 0.5, (s, t) => { s.position.set(0, 0.04, len * 0.2); const k = 0.9 + 0.35 * Math.max(0, Math.sin(t * 5.2)) ** 2; s.scale.set(0.5 * k, 0.5 * k, 1); (s.material as THREE.SpriteMaterial).opacity = 0.9; }),
      spray({ n: 34, color: 0xff6a22, size: 0.07, life: [0.6, 1.3], grav: -2.8, drag: 0.5, emit: (p, v) => { ringPos(p, along(len), 0.05); v.set(R(-0.35, 0.35), R(-0.2, 0.4), R(-0.2, 0.4)); } }),
      spray({ n: 12, color: 0xff3d00, size: 0.08, life: [0.5, 0.9], grav: 6, emit: (p, v) => { p.set(R(-0.02, 0.02), -0.04, along(len, 0.2, 1)); v.set(0, 0, 0); } }),
      sigil('magma_heart', glow, len),
    ];
  },
  hydra_bloom: (len, glow) => [
    shell(len, 0.05, glow, (t) => 1 + 0.2 * Math.sin(t * 3)),
    // three serpents coil round it, each with a bright head
    helix({ n: 16, color: 0xb5f542, size: 0.055, len, radius: 0.08, turns: 1.6, speed: 3.0, phase: 0, flow: 0.18 }),
    helix({ n: 16, color: 0x8be35f, size: 0.055, len, radius: 0.08, turns: 1.6, speed: 3.0, phase: TAU / 3, flow: 0.18 }),
    helix({ n: 16, color: 0xd6ff7a, size: 0.055, len, radius: 0.08, turns: 1.6, speed: 3.0, phase: (2 * TAU) / 3, flow: 0.18 }),
    spray({ n: 18, color: 0xc084fc, size: 0.06, life: [0.7, 1.4], grav: -0.3, drag: 0.5, emit: (p, v) => { ringPos(p, along(len, 0.5, 1.05), 0.07); v.set(R(-0.3, 0.3), R(-0.3, 0.3), R(0, 0.5)); } }),
    sigil('hydra_bloom', glow, len),
  ],
  stormglass_wing: (len, glow) => {
    const shards: Part[] = [];
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), glowMat(0xd9b8ff, 0.7));
      m.scale.set(0.6, 0.6, 1.8);
      shards.push({ obj: m, tick: (t) => { const a = t * (1.4 + i * 0.3) + i * 2.1; m.position.set(Math.cos(a) * 0.2, Math.sin(a) * 0.2, len * (0.55 + 0.4 * Math.sin(t * 0.8 + i))); m.rotation.set(t * 2, t * 1.3 + i, 0); } });
    }
    return [
      shell(len, 0.06, glow, (t) => 1 + 0.45 * Math.sin(t * 37) * Math.sin(t * 6)),
      arcs({ count: 4, len, color: glow, core: 0xf3e8ff, hz: 17, reach: 0.4, jag: 0.07 }),
      ...shards,
      spray({ n: 24, color: 0xc8a0ff, size: 0.05, life: [0.2, 0.45], drag: 2, emit: (p, v) => { ringPos(p, along(len), 0.06); v.set(R(-1.5, 1.5), R(-1.5, 1.5), R(-1.2, 1.5)); } }),
      sprite(starTex(), 0xe9d5ff, 0.4, (s, t) => { s.position.set(0, 0, len * 1.03); const k = Math.max(0, Math.sin(t * 23) * Math.sin(t * 5.1)); s.scale.set(0.14 + 0.36 * k, 0.14 + 0.36 * k, 1); }),
      sigil('stormglass_wing', glow, len),
    ];
  },
  oni_crimson_moon: (len, glow) => [
    shell(len, 0.05, glow, (t) => 1 + 0.18 * Math.sin(t * 2.6)),
    // a blood moon hangs behind the blade and sways
    sprite(crescentTex(glow), 0xffffff, 0.82, (s, t) => { s.position.set(0.02, 0.1 + 0.03 * Math.sin(t * 1.4), len * 0.52); (s.material as THREE.SpriteMaterial).rotation = 0.5 + 0.22 * Math.sin(t * 0.9); const k = 1 + 0.06 * Math.sin(t * 2.1); s.scale.set(0.82 * k, 0.82 * k, 1); (s.material as THREE.SpriteMaterial).opacity = 0.78 + 0.2 * Math.sin(t * 3); }),
    spray({ n: 18, color: 0xb0102e, size: 0.2, life: [1.2, 2.0], grav: -0.35, drag: 0.6, gain: 0.5, emit: (p, v) => { ringPos(p, along(len), 0.08); v.set(R(-0.2, 0.2), R(-0.1, 0.2), R(-0.2, 0.3)); } }),
    spray({ n: 16, color: 0xff3355, size: 0.065, life: [0.9, 1.6], grav: 1.1, drag: 0.4, emit: (p, v) => { const a = R(0, TAU); ringPos(p, along(len, 0.3, 1), 0.07, a); v.set(Math.cos(a) * 0.5, Math.sin(a) * 0.5, R(-0.1, 0.2)); } }),
  ],
  abyssal_tide: (len, glow) => [
    shell(len, 0.06, glow, (t) => 1 + 0.25 * Math.sin(t * 2.2 + 1) * Math.sin(t * 0.7)),
    // a wave of water runs up the blade
    helix({ n: 30, color: 0x2dd4bf, size: 0.055, len, radius: (u, t) => 0.07 + 0.045 * Math.sin(u * 14 - t * 5), turns: 2.2, speed: 2.4, flow: 0.12 }),
    helix({ n: 24, color: 0xbff7ee, size: 0.04, len, radius: (u, t) => 0.1 + 0.04 * Math.sin(u * 11 - t * 4.2 + 1), turns: 1.8, speed: -1.8, phase: 1.3, flow: 0.1 }),
    spray({ n: 16, color: 0xc8fff4, size: 0.085, life: [1.0, 1.8], grav: -1.3, drag: 0.5, gain: 0.55, emit: (p, v) => { ringPos(p, along(len), 0.06); v.set(R(-0.15, 0.15), R(-0.1, 0.2), R(-0.1, 0.1)); } }),
    spray({ n: 12, color: 0x2dd4bf, size: 0.06, life: [0.6, 1.0], grav: 4.5, emit: (p, v) => { p.set(R(-0.02, 0.02), -0.04, along(len, 0.3, 1)); v.set(0, 0, 0); } }),
    sigil('abyssal_tide', glow, len),
  ],
  gilded_halo: (len, glow) => [
    shell(len, 0.05, glow, (t) => 1 + 0.2 * Math.sin(t * 2.8)),
    // a halo floats above the blade, turning
    sprite(haloTex(glow), 0xffffff, 0.62, (s, t) => { s.position.set(0, 0.12 + 0.02 * Math.sin(t * 2), len * 0.62); (s.material as THREE.SpriteMaterial).rotation = t * 0.7; const k = 1 + 0.05 * Math.sin(t * 2.6); s.scale.set(0.62 * k, 0.62 * k, 1); (s.material as THREE.SpriteMaterial).opacity = 0.9; }),
    spray({ n: 30, color: 0xffe58a, size: 0.05, life: [1.0, 1.8], grav: 0.25, drag: 0.5, emit: (p, v) => { const a = R(0, TAU); ringPos(p, along(len), R(0.05, 0.28), a); v.set(R(-0.1, 0.1), R(-0.1, 0.1), R(-0.1, 0.2)); } }),
    spray({ n: 10, color: 0xffffff, size: 0.09, tex: starTex(), life: [0.5, 1.0], emit: (p, v) => { const a = R(0, TAU); ringPos(p, along(len, 0.2, 1.05), R(0.06, 0.3), a); v.set(0, 0, 0); } }),
    sigil('gilded_halo', glow, len, { size: 0.3 }),
  ],
  event_horizon: (len, glow) => {
    const hole = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 10), new THREE.MeshBasicMaterial({ color: 0x03000a }));
    const disc = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.014, 8, 36), glowMat(glow, 0.95));
    const disc2 = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.008, 8, 40), glowMat(0xffffff, 0.55));
    return [
      shell(len, 0.05, glow, (t) => 1 + 0.2 * Math.sin(t * 3.4)),
      { obj: hole, tick: (t) => { hole.position.set(0, 0, len * 1.05); hole.scale.setScalar(1 + 0.08 * Math.sin(t * 6)); } },
      { obj: disc, tick: (t) => { disc.position.set(0, 0, len * 1.05); disc.rotation.set(1.15, 0.3, t * 3.6); } },
      { obj: disc2, tick: (t) => { disc2.position.set(0, 0, len * 1.05); disc2.rotation.set(1.15, 0.3, -t * 2.2); } },
      // light is pulled in toward the hole
      spray({ n: 26, color: 0xf0abfc, size: 0.05, life: [0.5, 0.9], drag: 0.6, emit: (p, v) => { const a = R(0, TAU); const r = R(0.22, 0.4); p.set(Math.cos(a) * r, Math.sin(a) * r * 0.5, len * 1.05 + Math.sin(a) * r * 0.5); v.set(-p.x * 2.4 - Math.sin(a) * 0.6, -p.y * 2.4 + Math.cos(a) * 0.3, -(p.z - len * 1.05) * 2.4); } }),
      sigil('event_horizon', glow, len, { z: 0.4 }),
    ];
  },
};

/** does this rune have an aura of its own? */
export const runeHasAura = (id: EnchantmentId): boolean => !!BUILD[id];

export class RuneAura {
  public readonly group = new THREE.Group();
  private readonly parts: Part[] = [];
  private t = R(0, 10);
  private readonly frame: Frame = { m: new THREE.Matrix4(), inv: new THREE.Matrix4() };

  constructor(
    id: EnchantmentId,
    private readonly parent: THREE.Object3D,
    len: number,
    glow: number
  ) {
    this.group.name = 'rune_aura';
    const build = BUILD[id];
    if (build) {
      for (const p of build(len, glow)) {
        this.parts.push(p);
        this.group.add(p.obj);
      }
    }
    parent.add(this.group);
  }

  public update(dt: number): void {
    if (this.parts.length === 0 || !this.parent.visible) return;
    this.t += Math.min(dt, 0.1);
    this.parent.updateWorldMatrix(true, false);
    this.frame.m.copy(this.parent.matrixWorld);
    this.frame.inv.copy(this.frame.m).invert();
    for (const p of this.parts) p.tick(this.t, Math.min(dt, 0.1), this.frame);
  }

  public dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose?.();
    });
    this.parts.length = 0;
  }
}
