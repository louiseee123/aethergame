// The ten seals. Each theme gives the two door panels their look, builds the lock emblem that the key fits, the odd extras
// (chains, pylons, arcs), says how the panels leave when the seal breaks and what flies out. Gate frame: x lateral, y up,
// local -z = the village side (where the hero stands), +z = into the den. Panels hang from hinges at x = +-3.95.
import * as THREE from 'three';
import type { GateKind } from '../../data/lairKeys';
import { box, canvasTex, cone, cyl, glowMat, hexCss, mesh, mixHex, mulberry, oct, plane, softDisc, sph, stdMat, torus } from './GateKit';
import type { G2 } from './GateKit';

export type OpenStyle = 'slide' | 'sink' | 'swing' | 'dissolve' | 'shatter' | 'rise' | 'implode';

export interface Debris {
  n: number;
  size: number;
  shape: 'box' | 'tetra' | 'sphere' | 'plane' | 'oct';
  color: number;
  /** emissive colour (0 = lit by the scene only) */
  glow: number;
  /** downward acceleration (negative: it rises) */
  g: number;
  /** extra upward kick */
  up: number;
  /** outward speed */
  spread: number;
  /** side-to-side flutter (petals, feathers, leaves) */
  flutter: number;
  /** pulled toward the lock instead of thrown away (void) */
  inward?: boolean;
}

export interface Lock {
  obj: THREE.Group;
  /** idle animation; charge 0..1 while the key turns */
  tick: (t: number, dt: number, charge: number) => void;
  /** parts that open with the seal (clam shell): called with the open progress 0..1 */
  opening?: (e: number) => void;
}

export interface Extras {
  obj: THREE.Group;
  tick?: (t: number, dt: number, charge: number) => void;
  /** called with burst progress 0..1 (chains snap, pylons flash) */
  burst?: (e: number) => void;
}

export interface Theme {
  style: OpenStyle;
  tilt?: number;
  /** panel material; `anim` runs every frame (scrolling water, light rays) */
  panel: () => { mat: THREE.Material; solid: boolean; thick: number; anim?: (t: number) => void };
  lock: (glow: number, body: number) => Lock;
  extras?: (glow: number, body: number) => Extras;
  /** decorates a panel pivot (talisman strips) */
  decorate?: (pivot: THREE.Group, side: number, glow: number) => ((e: number) => void)[];
  debris: Debris;
  /** fog / bloom colour of the burst */
  flash: number;
}

const PI = Math.PI;
const rot = (m: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Object3D => {
  m.rotation.set(x, y, z);
  return m;
};

// ------------------------------------------------------------------------------------------------------------------------
// textures
// ------------------------------------------------------------------------------------------------------------------------
function barkTex(): THREE.CanvasTexture {
  return canvasTex(256, 256, (g, w, h) => {
    const r = mulberry(11);
    g.fillStyle = '#35261a';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) {
      const x0 = r() * w;
      const wd = 5 + r() * 12;
      g.strokeStyle = ['#4b3622', '#2a1d12', '#5a4328', '#3c5a2a', '#6b4f2e'][Math.floor(r() * 5)];
      g.lineWidth = wd;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x0, -10);
      for (let y = 0; y <= h + 20; y += 24) g.lineTo(x0 + Math.sin(y * 0.045 + i) * (10 + r() * 14), y);
      g.stroke();
    }
    g.fillStyle = 'rgba(120,200,80,0.35)';
    for (let i = 0; i < 60; i++) g.fillRect(r() * w, r() * h, 3 + r() * 6, 2 + r() * 4);
  });
}

function sandTex(glow: number): { map: THREE.CanvasTexture; emap: THREE.CanvasTexture } {
  const map = canvasTex(256, 256, (g, w, h) => {
    const r = mulberry(21);
    g.fillStyle = '#c9a15a';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(70,45,15,0.55)';
    g.lineWidth = 3;
    for (let y = 0; y <= h; y += 64) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
      for (let x = (y / 64) % 2 ? 40 : 100; x < w; x += 128) {
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x, y + 64);
        g.stroke();
      }
    }
    for (let i = 0; i < 400; i++) {
      g.fillStyle = `rgba(${90 + r() * 60},${60 + r() * 40},${20},${0.1 + r() * 0.15})`;
      g.fillRect(r() * w, r() * h, 2 + r() * 3, 2 + r() * 3);
    }
  });
  const emap = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = hexCss(glow);
    g.lineWidth = 5;
    g.lineCap = 'round';
    const row = (y: number, k: number): void => {
      g.save();
      g.translate(64 + (k % 2) * 128, y);
      if (k % 3 === 0) {
        g.beginPath(); // eye
        g.moveTo(-28, 0);
        g.quadraticCurveTo(0, -22, 28, 0);
        g.quadraticCurveTo(0, 22, -28, 0);
        g.moveTo(-6, 0);
        g.arc(0, 0, 6, 0, PI * 2);
      } else if (k % 3 === 1) {
        g.beginPath(); // ankh
        g.arc(0, -14, 9, 0, PI * 2);
        g.moveTo(0, -5);
        g.lineTo(0, 30);
        g.moveTo(-14, 7);
        g.lineTo(14, 7);
      } else {
        g.beginPath(); // waves
        for (let i = 0; i < 3; i++) {
          g.moveTo(-26, i * 12 - 12);
          g.lineTo(-13, i * 12 - 20);
          g.lineTo(0, i * 12 - 12);
          g.lineTo(13, i * 12 - 20);
          g.lineTo(26, i * 12 - 12);
        }
      }
      g.stroke();
      g.restore();
    };
    for (let i = 0; i < 4; i++) {
      row(32 + i * 64, i);
      row(64 + i * 64 - 32, i + 1);
    }
  });
  return { map, emap };
}

function crackTex(base: string, line: string, seed: number, w = 256, bright = false): THREE.CanvasTexture {
  return canvasTex(w, w, (g, W, H) => {
    const r = mulberry(seed);
    g.fillStyle = base;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = line;
    g.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      let x = r() * W;
      let y = r() * H;
      g.lineWidth = bright ? 2 + r() * 4 : 1 + r() * 3;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 7; k++) {
        x += (r() - 0.5) * 70;
        y += (r() - 0.5) * 70;
        g.lineTo(x, y);
      }
      g.stroke();
    }
  });
}

function veinTex(base: string, vein: string): THREE.CanvasTexture {
  return canvasTex(256, 256, (g, w, h) => {
    const r = mulberry(33);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = vein;
    g.lineWidth = 4;
    for (let i = 0; i < 12; i++) {
      g.beginPath();
      let x = r() * w;
      g.moveTo(x, h + 5);
      for (let y = h; y > -10; y -= 30) {
        x += (r() - 0.5) * 50;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.18)';
    for (let i = 0; i < 40; i++) {
      g.beginPath();
      g.arc(r() * w, r() * h, 3 + r() * 9, 0, PI * 2);
      g.fill();
    }
  });
}

function raysTex(c1: string, c2: string): THREE.CanvasTexture {
  return canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    const r = mulberry(5);
    for (let i = 0; i < 14; i++) {
      const x = r() * w;
      const wd = 3 + r() * 14;
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(0.5, i % 2 ? c1 : c2);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(x - wd / 2, 0, wd, h);
    }
  }, [1, 1]);
}

function waveTex(): THREE.CanvasTexture {
  return canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#0d6a73';
    g.fillRect(0, 0, w, h);
    const r = mulberry(9);
    for (let i = 0; i < 18; i++) {
      const y = (i / 18) * h;
      g.strokeStyle = `rgba(190,255,245,${0.12 + r() * 0.3})`;
      g.lineWidth = 2 + r() * 4;
      g.beginPath();
      for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x * 0.09 + i) * 6);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (let i = 0; i < 26; i++) {
      g.beginPath();
      g.arc(r() * w, r() * h, 2 + r() * 5, 0, PI * 2);
      g.fill();
    }
  }, [1, 1]);
}

function swirlTex(c1: number, c2: number): THREE.CanvasTexture {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    g.translate(w / 2, h / 2);
    for (let arm = 0; arm < 5; arm++) {
      g.beginPath();
      for (let i = 0; i <= 60; i++) {
        const a = arm * ((PI * 2) / 5) + i * 0.1;
        const rr = 6 + i * 2.0;
        g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      const gr = g.createRadialGradient(0, 0, 4, 0, 0, 125);
      gr.addColorStop(0, hexCss(c2, 0.9));
      gr.addColorStop(1, hexCss(c1, 0.0));
      g.strokeStyle = gr;
      g.lineWidth = 9;
      g.lineCap = 'round';
      g.stroke();
    }
  });
}

function sigilTex(): THREE.CanvasTexture {
  return canvasTex(64, 192, (g, w, h) => {
    g.fillStyle = '#efe6cf';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#c9b88e';
    g.lineWidth = 3;
    g.strokeRect(2, 2, w - 4, h - 4);
    g.strokeStyle = '#c21d2d';
    g.lineWidth = 6;
    g.lineCap = 'round';
    const r = mulberry(4);
    for (let i = 0; i < 5; i++) {
      const y = 22 + i * 32;
      g.beginPath();
      g.moveTo(14 + r() * 8, y);
      g.lineTo(w - 14 - r() * 8, y + (r() - 0.5) * 8);
      g.moveTo(w / 2, y - 10);
      g.lineTo(w / 2 + (r() - 0.5) * 14, y + 14);
      g.stroke();
    }
    g.fillStyle = '#c21d2d';
    g.beginPath();
    g.arc(w / 2, h - 22, 8, 0, PI * 2);
    g.fill();
  });
}

function studTex(): THREE.CanvasTexture {
  return canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#2b1010';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(0,0,0,0.5)';
    g.lineWidth = 3;
    for (let x = 0; x < w; x += 32) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, h);
      g.stroke();
    }
    g.fillStyle = '#6a6e78';
    for (let y = 16; y < h; y += 40) for (let x = 16; x < w; x += 32) {
      g.beginPath();
      g.arc(x, y, 4, 0, PI * 2);
      g.fill();
    }
    g.fillStyle = '#4a1414';
    g.fillRect(0, 100, w, 14);
    g.fillRect(0, 190, w, 14);
  });
}

// ------------------------------------------------------------------------------------------------------------------------
// locks
// ------------------------------------------------------------------------------------------------------------------------
type GlowMats = THREE.MeshStandardMaterial[];
function pulser(mats: GlowMats, base: number): (t: number, charge: number) => void {
  return (t, charge) => {
    const k = base * (1 + 0.25 * Math.sin(t * 2.4)) * (1 + charge * 1.9);
    for (const m of mats) m.emissiveIntensity = k;
  };
}

function lockCog(glow: number, body: number): Lock {
  const obj = new THREE.Group();
  const brass = stdMat(body, { metal: 0.9, rough: 0.3, em: 0x6a4a10, emI: 0.3 });
  const dark = stdMat(0x2a1c10, { metal: 0.6, rough: 0.5 });
  const lit = stdMat(glow, { em: glow, emI: 1.4, metal: 0.1, rough: 0.4 });
  const mk = (R: number, teeth: number, x: number, y: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(x, y, 0);
    g.add(rot(cyl(R, R, 0.3, 28, brass), PI / 2));
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * PI * 2;
      const t = box(R * 0.32, R * 0.4, 0.3, brass, Math.cos(a) * (R + R * 0.14), Math.sin(a) * (R + R * 0.14), 0);
      t.rotation.z = a - PI / 2;
      g.add(t);
    }
    g.add(torus(R * 0.62, R * 0.07, dark, 0, 0, 0.17, 24));
    return g;
  };
  const main = mk(1.3, 14, 0, 0);
  main.add(rot(cyl(0.5, 0.5, 0.36, 20, dark), PI / 2));
  main.add(box(0.12, 0.5, 0.4, lit, 0, 0.0, 0.0));
  main.add(sph(0.16, lit, 0, 0.3, 0.2, 10, 8));
  const a = mk(0.8, 9, -1.75, -1.0);
  const b = mk(0.65, 8, 1.65, -1.05);
  obj.add(main, a, b);
  const pul = pulser([lit], 1.2);
  return {
    obj,
    tick: (t, dt, c) => {
      const sp = 0.25 + c * 3.2;
      main.rotation.z += dt * sp;
      a.rotation.z -= dt * sp * 1.6;
      b.rotation.z -= dt * sp * 1.9;
      pul(t, c);
    },
  };
}

function lockSun(glow: number, body: number): Lock {
  const obj = new THREE.Group();
  const gold = stdMat(body, { metal: 0.9, rough: 0.25, em: 0xb07a10, emI: 0.4 });
  const lit = stdMat(glow, { em: glow, emI: 1.6, metal: 0.1, rough: 0.4 });
  obj.add(rot(cyl(1.3, 1.3, 0.24, 36, gold), PI / 2));
  obj.add(torus(1.3, 0.1, gold, 0, 0, 0.1, 36));
  const rays = new THREE.Group();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * PI * 2;
    const c = cone(0.16, i % 2 ? 0.7 : 1.0, 4, gold, Math.cos(a) * 1.8, Math.sin(a) * 1.8, 0);
    c.rotation.z = a - PI / 2;
    rays.add(c);
  }
  obj.add(rays);
  // the ankh-shaped keyhole
  const ank = new THREE.Group();
  ank.add(torus(0.26, 0.07, lit, 0, 0.36, 0.16, 20));
  ank.add(box(0.14, 0.75, 0.1, lit, 0, -0.18, 0.14));
  ank.add(box(0.56, 0.13, 0.1, lit, 0, 0.0, 0.14));
  obj.add(ank);
  const pul = pulser([lit], 1.3);
  return { obj, tick: (t, dt, c) => { rays.rotation.z += dt * (0.15 + c * 2.2); pul(t, c); } };
}

function lockRime(glow: number, body: number): Lock {
  const obj = new THREE.Group();
  const ice = stdMat(body, { metal: 0.1, rough: 0.08, opacity: 0.9, em: glow, emI: 0.55 });
  const lit = stdMat(glow, { em: glow, emI: 1.7, metal: 0.1, rough: 0.3 });
  const flake = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Group();
    s.rotation.z = (i / 6) * PI * 2;
    s.add(box(0.22, 1.5, 0.16, ice, 0, 0.85, 0));
    for (const k of [0.5, 1.0]) for (const sd of [-1, 1]) {
      const br = box(0.12, 0.62 - k * 0.2, 0.12, ice, sd * 0.22, 0.55 + k * 0.5, 0);
      br.rotation.z = -sd * 0.7;
      s.add(br);
    }
    s.add(cone(0.14, 0.4, 4, ice, 0, 1.75, 0));
    flake.add(s);
  }
  obj.add(flake);
  obj.add(oct(0.5, lit, 0, 0, 0.08));
  // frost spikes cling to the wall round the lock
  const r = mulberry(7);
  for (let i = 0; i < 9; i++) {
    const a = r() * PI * 2;
    const c = cone(0.1 + r() * 0.08, 0.5 + r() * 0.6, 5, ice, Math.cos(a) * 2.0, Math.sin(a) * 2.0, -0.1);
    c.rotation.z = a - PI / 2;
    obj.add(c);
  }
  const pul = pulser([lit], 1.4);
  return { obj, tick: (t, dt, c) => { flake.rotation.z += dt * (0.08 + c * 1.6); pul(t, c); } };
}

function lockForge(glow: number, body: number): Lock {
  const obj = new THREE.Group();
  const ob = stdMat(body, { metal: 0.5, rough: 0.35, em: 0x220a04, emI: 0.4 });
  const lit = stdMat(glow, { em: glow, emI: 2.0, metal: 0.1, rough: 0.5 });
  obj.add(rot(cyl(1.5, 1.5, 0.4, 8, ob), PI / 2));
  for (const R of [0.75, 1.1, 1.38]) obj.add(torus(R, 0.055, lit, 0, 0, 0.22, 36));
  obj.add(box(0.2, 0.8, 0.3, lit, 0, 0, 0.1));
  obj.add(box(0.7, 0.2, 0.3, lit, 0, 0.25, 0.1));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2 + 0.2;
    obj.add(sph(0.09, lit, Math.cos(a) * 1.25, Math.sin(a) * 1.25, 0.28, 8, 6));
  }
  const pul = pulser([lit], 1.8);
  return { obj, tick: (t, _dt, c) => pul(t * 1.6, c) };
}

function lockPod(glow: number, body: number): Lock {
  const obj = new THREE.Group();
  const skin = stdMat(body, { metal: 0, rough: 0.35, opacity: 0.88, em: 0x1f6a30, emI: 0.5 });
  const lit = stdMat(glow, { em: glow, emI: 1.6, metal: 0.1, rough: 0.3 });
  const pod = sph(1.25, skin, 0, 0, 0, 24, 16);
  pod.scale.set(1, 1.3, 0.7);
  obj.add(pod);
  obj.add(box(0.16, 1.1, 0.12, lit, 0, 0, 0.82));
  const r = mulberry(3);
  for (let i = 0; i < 12; i++) {
    const a = r() * PI * 2;
    const rr = 0.5 + r() * 0.7;
    obj.add(sph(0.08 + r() * 0.1, lit, Math.cos(a) * rr, Math.sin(a) * rr * 1.3, 0.5, 8, 6));
  }
  // tendrils to the corners of the doors
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(sx * 0.8, sy * 1.1, 0.1), new THREE.Vector3(sx * 1.8, sy * 1.5, 0.35), new THREE.Vector3(sx * 2.8, sy * 1.9, 0.05)]);
    obj.add(mesh(new THREE.TubeGeometry(c, 12, 0.07, 6), skin));
  }
  const pul = pulser([lit], 1.5);
  return { obj, tick: (t, _dt, c) => { const k = 1 + 0.06 * Math.sin(t * 2.2) * (1 + c * 2); pod.scale.set(k, 1.3 * k, 0.7); pul(t, c); } };
}

function lockStorm(glow: number, body: number): Lock {
  const obj = new THREE.Group();
  const cr = stdMat(body, { metal: 0.2, rough: 0.12, opacity: 0.9, em: glow, emI: 0.9 });
  const lit = stdMat(glow, { em: glow, emI: 1.8, metal: 0.1, rough: 0.3 });
  const big = oct(0.9, cr);
  big.scale.set(0.75, 1.6, 0.75);
  obj.add(big);
  const orb = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * PI * 2;
    orb.add(oct(0.22, lit, Math.cos(a) * 1.4, Math.sin(a * 2) * 0.4, Math.sin(a) * 1.4));
  }
  obj.add(orb);
  const ring = torus(1.35, 0.04, lit, 0, 0, 0, 40);
  ring.rotation.x = PI / 2.3;
  obj.add(ring);
  const plume = oct(0.2, lit, 0, 0, 0.5);
  plume.scale.set(0.35, 1.5, 0.12);
  obj.add(plume);
  const pul = pulser([lit], 1.6);
  return { obj, tick: (t, dt, c) => { orb.rotation.y += dt * (0.8 + c * 5); big.rotation.y += dt * 0.7; ring.rotation.z += dt * (1 + c * 4); pul(t * 2, c); } };
}

function lockSeal(glow: number, body: number): Lock {
  const obj = new THREE.Group();
  const red = stdMat(body, { metal: 0.1, rough: 0.5, em: glow, emI: 1.1 });
  const lit = stdMat(glow, { em: glow, emI: 1.6, metal: 0.1, rough: 0.4 });
  const wood = stdMat(0x2b1210, { metal: 0.2, rough: 0.7 });
  obj.add(rot(cyl(1.5, 1.5, 0.12, 36, wood), PI / 2));
  obj.add(torus(1.3, 0.08, red, 0, 0, 0.1, 40));
  obj.add(torus(0.62, 0.05, red, 0, 0, 0.1, 30));
  const star = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const b = box(0.07, 2.35, 0.05, lit, 0, 0, 0.12);
    b.rotation.z = (i / 6) * PI;
    star.add(b);
  }
  obj.add(star);
  // the petal-shaped keyhole
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * PI * 2;
    const p = sph(0.13, lit, Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0.15, 8, 6);
    p.scale.set(1, 1.5, 0.4);
    p.rotation.z = a;
    obj.add(p);
  }
  const tags = new THREE.Group();
  const tagMat = new THREE.MeshBasicMaterial({ map: sigilTex(), side: THREE.DoubleSide });
  for (let i = 0; i < 5; i++) {
    const t = plane(0.3, 0.9, tagMat, -1.0 + i * 0.5, -1.9, 0.1);
    tags.add(t);
  }
  obj.add(tags);
  const pul = pulser([lit], 1.3);
  return { obj, tick: (t, dt, c) => { star.rotation.z += dt * (0.1 + c * 2.6); tags.children.forEach((m, i) => (m.rotation.z = Math.sin(t * 1.6 + i) * 0.12)); pul(t, c); } };
}

function lockClam(glow: number, body: number): Lock {
  const obj = new THREE.Group();
  const shell = stdMat(body, { metal: 0.3, rough: 0.35, em: glow, emI: 0.25, side: THREE.DoubleSide });
  const lit = stdMat(glow, { em: glow, emI: 1.5, metal: 0.1, rough: 0.2 });
  const half = (flip: boolean): THREE.Group => {
    const g = new THREE.Group();
    const h = mesh(new THREE.SphereGeometry(1.35, 28, 14, 0, PI * 2, 0, PI / 2), shell);
    h.scale.set(1.25, 0.8, 1.0);
    for (let i = -3; i <= 3; i++) {
      const rib = torus(1.34, 0.045, stdMat(0xe9fffb, { metal: 0.2, rough: 0.3 }), 0, 0, 0, 20, PI);
      rib.rotation.set(0, i * 0.4, PI / 2);
      rib.scale.set(1, 1.25, 0.8);
      g.add(rib);
    }
    g.add(h);
    if (flip) g.rotation.x = PI;
    return g;
  };
  const bottom = half(true);
  const topPivot = new THREE.Group();
  topPivot.position.set(0, 0, 0.9);
  const top = half(false);
  top.position.z = -0.9;
  topPivot.add(top);
  obj.add(bottom, topPivot);
  const pearl = sph(0.5, lit, 0, 0, 0, 20, 14);
  obj.add(pearl);
  const pul = pulser([lit], 1.3);
  return {
    obj,
    tick: (t, _dt, c) => { pul(t, c); pearl.scale.setScalar(1 + 0.05 * Math.sin(t * 2.4)); },
    opening: (e) => { topPivot.rotation.x = -e * 1.1; },
  };
}

function lockHalo(glow: number, body: number): Lock {
  const obj = new THREE.Group();
  const gold = stdMat(body, { metal: 0.85, rough: 0.2, em: glow, emI: 0.6 });
  const lit = stdMat(glow, { em: glow, emI: 2.0, metal: 0.1, rough: 0.3 });
  const ring = new THREE.Group();
  ring.add(torus(1.35, 0.09, lit, 0, 0, 0, 44));
  ring.add(torus(1.0, 0.04, gold, 0, 0, 0, 36));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * PI * 2;
    const b = box(0.08, i % 2 ? 0.5 : 0.8, 0.05, gold, Math.cos(a) * 1.8, Math.sin(a) * 1.8, 0);
    b.rotation.z = a - PI / 2;
    ring.add(b);
  }
  obj.add(ring);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
    const f = box(0.14, 1.0 - i * 0.12, 0.04, i % 2 ? gold : stdMat(0xffffff, { em: 0xffffff, emI: 0.5, metal: 0.1, rough: 0.4 }), s * (0.7 + i * 0.28), -0.2 + i * 0.16, -0.05);
    f.rotation.z = -s * (0.9 + i * 0.12);
    obj.add(f);
  }
  obj.add(sph(0.4, lit, 0, 0, 0.05, 18, 12));
  const star = box(0.1, 0.6, 0.08, stdMat(0x2a1a05, {}), 0, 0, 0.45);
  obj.add(star);
  obj.add(box(0.6, 0.1, 0.08, stdMat(0x2a1a05, {}), 0, 0, 0.45));
  const pul = pulser([lit], 1.6);
  return { obj, tick: (t, dt, c) => { ring.rotation.z += dt * (0.2 + c * 2); pul(t, c); } };
}

function lockEye(glow: number, body: number): Lock {
  const obj = new THREE.Group();
  const lit = stdMat(glow, { em: glow, emI: 1.8, metal: 0.1, rough: 0.3 });
  const dark = new THREE.MeshBasicMaterial({ color: 0x05030a });
  obj.add(sph(0.95, dark, 0, 0, 0, 24, 16));
  const disk = torus(1.3, 0.09, lit, 0, 0, 0, 44);
  disk.rotation.x = PI / 2.5;
  obj.add(disk);
  const disk2 = torus(1.65, 0.04, stdMat(body, { em: body, emI: 1.0, metal: 0.1, rough: 0.4 }), 0, 0, 0, 48);
  disk2.rotation.x = PI / 2.5;
  disk2.rotation.y = 0.5;
  obj.add(disk2);
  const eye = sph(0.36, stdMat(0xfff0ff, { em: glow, emI: 1.1, metal: 0, rough: 0.4 }), 0, 0, 0.78, 18, 12);
  eye.scale.set(1.5, 0.9, 0.5);
  obj.add(eye);
  obj.add(sph(0.13, dark, 0, 0, 0.9, 10, 8));
  const shards = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2;
    const s = oct(0.14, stdMat(0x100820, { em: glow, emI: 0.5, metal: 0.3, rough: 0.3 }), Math.cos(a) * 2.0, Math.sin(a * 1.5) * 0.5, Math.sin(a) * 0.6);
    shards.add(s);
  }
  obj.add(shards);
  const pul = pulser([lit], 1.5);
  return { obj, tick: (t, dt, c) => { shards.rotation.z += dt * (0.5 + c * 3); disk.rotation.z += dt * (0.7 + c * 3); pul(t, c); } };
}

// ------------------------------------------------------------------------------------------------------------------------
// extras
// ------------------------------------------------------------------------------------------------------------------------
function chains(glow: number): Extras {
  const obj = new THREE.Group();
  const iron = stdMat(0xd8a24a, { metal: 0.9, rough: 0.35, em: 0x5a3a08, emI: 0.3 });
  const links: THREE.Mesh[] = [];
  for (const y of [1.5, 4.3]) {
    for (let i = -8; i <= 8; i++) {
      const l = torus(0.17, 0.05, iron, i * 0.42, y + Math.sin(i * 0.6) * 0.05, -0.62, 10);
      l.scale.set(1.2, 0.8, 1);
      if (i % 2) l.rotation.y = PI / 2;
      obj.add(l);
      links.push(l);
    }
  }
  void glow;
  return {
    obj,
    burst: (e) => {
      for (const l of links) {
        l.visible = e < 0.35;
        l.position.y -= 0;
      }
    },
  };
}

function pylons(glow: number): Extras {
  const obj = new THREE.Group();
  const metal = stdMat(0x2a2740, { metal: 0.8, rough: 0.3 });
  const lit = stdMat(glow, { em: glow, emI: 1.8, metal: 0.1, rough: 0.2, opacity: 0.92 });
  const tips: THREE.Vector3[] = [];
  for (const s of [-1, 1]) {
    obj.add(cyl(0.45, 0.6, 0.8, 8, metal, s * 4.0, 0.4, -0.35));
    const c = oct(0.5, lit, s * 4.0, 5.9, -0.35);
    c.scale.set(0.7, 1.9, 0.7);
    obj.add(c);
    obj.add(cyl(0.12, 0.2, 4.4, 6, metal, s * 4.0, 2.9, -0.35));
    for (const y of [1.6, 2.8, 4.0]) {
      const rg = torus(0.3, 0.05, lit, s * 4.0, y, -0.35, 14);
      rg.rotation.x = PI / 2;
      obj.add(rg);
    }
    tips.push(new THREE.Vector3(s * 4.0, 5.0, -0.35));
  }
  // lightning between the pylons
  const lines: THREE.Line[] = [];
  const mat = new THREE.LineBasicMaterial({ color: 0xf2e6ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const y of [1.8, 3.2, 4.6]) {
    const g = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 14 }, () => new THREE.Vector3()));
    const ln = new THREE.Line(g, mat);
    ln.userData.y = y;
    ln.frustumCulled = false;
    obj.add(ln);
    lines.push(ln);
  }
  let acc = 0;
  const rnd = mulberry(12);
  const jag = (charge: number): void => {
    for (const ln of lines) {
      const p = ln.geometry.attributes.position as THREE.BufferAttribute;
      const y0 = ln.userData.y as number;
      for (let i = 0; i < p.count; i++) {
        const u = i / (p.count - 1);
        const amp = Math.sin(u * PI) * (0.25 + charge * 0.5);
        p.setXYZ(i, -4.0 + u * 8.0, y0 + (rnd() - 0.5) * amp * 1.6, -0.35 + (rnd() - 0.5) * amp);
      }
      p.needsUpdate = true;
    }
  };
  jag(0);
  return {
    obj,
    tick: (_t, dt, c) => {
      acc += dt;
      if (acc > 0.07) {
        acc = 0;
        jag(c);
      }
    },
    burst: (e) => {
      mat.opacity = Math.max(0, 0.95 - e * 1.4);
      for (const ln of lines) ln.visible = e < 0.6;
    },
  };
}

function frostSpikes(glow: number): Extras {
  const obj = new THREE.Group();
  const ice = stdMat(0xcdf1ff, { metal: 0.1, rough: 0.08, opacity: 0.85, em: glow, emI: 0.35 });
  const r = mulberry(17);
  for (let i = 0; i < 16; i++) {
    const s = r() < 0.5 ? -1 : 1;
    const h = 0.9 + r() * 1.6;
    const c = cone(0.18 + r() * 0.16, h, 5, ice, s * (1.0 + r() * 3.0), h / 2 - 0.1, -0.7 - r() * 0.6);
    c.rotation.z = (r() - 0.5) * 0.7;
    c.rotation.x = -0.3 - r() * 0.3;
    obj.add(c);
  }
  return { obj, burst: (e) => obj.children.forEach((c) => (c.visible = e < 0.05)) };
}

function lightBars(glow: number, body: number): Extras {
  const obj = new THREE.Group();
  const gold = stdMat(body, { metal: 0.85, rough: 0.2, em: glow, emI: 0.7 });
  const bars: THREE.Mesh[] = [];
  for (let i = -4; i <= 4; i++) {
    if (i === 0) continue;
    const b = box(0.1, 5.6, 0.12, gold, i * 0.82, 2.8, -0.7);
    obj.add(b);
    bars.push(b);
  }
  const top = box(8.2, 0.22, 0.2, gold, 0, 5.7, -0.7);
  obj.add(top);
  return {
    obj,
    burst: (e) => {
      for (const b of bars) {
        b.scale.y = Math.max(0.001, 1 - e * 1.2);
        b.position.y = 5.6 - b.scale.y * 2.8;
      }
      top.position.y = 5.7 + e * 4;
      top.visible = e < 0.9;
    },
  };
}

function tideFoam(glow: number): Extras {
  const obj = new THREE.Group();
  const foam = glowMat(0xd8fffa, 0.55, softDisc());
  const r = mulberry(8);
  const bubbles: THREE.Mesh[] = [];
  for (let i = 0; i < 18; i++) {
    const b = sph(0.1 + r() * 0.16, stdMat(0xd8fffa, { metal: 0, rough: 0.05, opacity: 0.5, em: glow, emI: 0.4 }), (r() - 0.5) * 7, r() * 5, -0.5);
    b.userData.s = 0.4 + r() * 0.8;
    b.userData.y0 = b.position.y;
    obj.add(b);
    bubbles.push(b);
  }
  const base = plane(8, 1.4, foam, 0, 0.3, -0.55);
  obj.add(base);
  return {
    obj,
    tick: (t) => {
      for (const b of bubbles) b.position.y = ((b.userData.y0 as number) + t * (b.userData.s as number)) % 5.6;
    },
    burst: (e) => obj.children.forEach((c) => (c.visible = e < 0.05)),
  };
}

function rootsExtras(glow: number): Extras {
  const ch = chains(glow);
  const obj = ch.obj;
  const bark = stdMat(0x3d2c1a, { metal: 0, rough: 0.9 });
  const r = mulberry(31);
  for (let i = 0; i < 14; i++) {
    const s = r() < 0.5 ? -1 : 1;
    const x = s * (0.6 + r() * 3.2);
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(x, 0, -0.8), new THREE.Vector3(x + (r() - 0.5) * 1.2, 1.6 + r() * 1.5, -1.0 - r() * 0.3), new THREE.Vector3(x + (r() - 0.5) * 2.0, 3.4 + r() * 2.2, -0.7)]);
    obj.add(mesh(new THREE.TubeGeometry(c, 12, 0.14 + r() * 0.12, 6), bark));
  }
  return { obj, burst: ch.burst };
}

// ------------------------------------------------------------------------------------------------------------------------
// the themes
// ------------------------------------------------------------------------------------------------------------------------
const solidPanel = (m: THREE.Material, thick = 0.9): ReturnType<Theme['panel']> => ({ mat: m, solid: true, thick });

export const THEMES: Record<GateKind, Theme> = {
  roots: {
    style: 'slide',
    panel: () => solidPanel(stdMat(0xffffff, { map: barkTex(), metal: 0, rough: 0.95 }), 1.0),
    lock: lockCog,
    extras: rootsExtras,
    debris: { n: 44, size: 0.22, shape: 'tetra', color: 0x5a7a30, glow: 0, g: 9, up: 3.0, spread: 5.5, flutter: 0.8 },
    flash: 0xb9f27a,
  },
  sand: {
    style: 'sink',
    panel: () => {
      const t = sandTex(0xffb21f);
      return solidPanel(stdMat(0xffffff, { map: t.map, emap: t.emap, em: 0xffffff, emI: 1.0, metal: 0, rough: 0.9 }), 0.9);
    },
    lock: lockSun,
    debris: { n: 52, size: 0.18, shape: 'box', color: 0xd9b36a, glow: 0, g: 11, up: 2.4, spread: 6.5, flutter: 0.3 },
    flash: 0xffd166,
  },
  ice: {
    style: 'shatter',
    panel: () => ({ mat: stdMat(0xffffff, { map: crackTex('#a9e4ff', '#ffffff', 41), metal: 0.05, rough: 0.06, opacity: 0.78, em: 0x38bdf8, emI: 0.3 }), solid: true, thick: 0.8 }),
    lock: lockRime,
    extras: frostSpikes,
    debris: { n: 64, size: 0.3, shape: 'tetra', color: 0xcdf1ff, glow: 0x67e8f9, g: 10, up: 4.5, spread: 7.5, flutter: 0.2 },
    flash: 0xbff2ff,
  },
  lava: {
    style: 'sink',
    tilt: 0.28,
    panel: () => {
      const map = crackTex('#15100e', '#ff6a1a', 51, 256, true);
      return solidPanel(stdMat(0xffffff, { map, emap: map, em: 0xffffff, emI: 0.9, metal: 0.4, rough: 0.5 }), 1.0);
    },
    lock: lockForge,
    debris: { n: 56, size: 0.2, shape: 'box', color: 0x2a1a14, glow: 0xff5a1f, g: 9, up: 5.5, spread: 6.5, flutter: 0.2 },
    flash: 0xff8a3d,
  },
  spore: {
    style: 'dissolve',
    panel: () => ({ mat: stdMat(0xffffff, { map: veinTex('#4fae62', '#a259ff'), metal: 0, rough: 0.35, opacity: 0.86, em: 0x2a7a3a, emI: 0.55, side: THREE.DoubleSide }), solid: false, thick: 0.9 }),
    lock: lockPod,
    debris: { n: 64, size: 0.12, shape: 'sphere', color: 0xb5f542, glow: 0xc084fc, g: -1.2, up: 1.5, spread: 5.0, flutter: 1.0 },
    flash: 0xc9ff6a,
  },
  storm: {
    style: 'dissolve',
    panel: () => {
      const t = raysTex('rgba(206,170,255,0.9)', 'rgba(130,70,255,0.9)');
      const m = glowMat(0xffffff, 0.72, t);
      return { mat: m, solid: false, thick: 0.1, anim: (tt) => { t.offset.x = tt * 0.12; t.offset.y = -tt * 0.9; } };
    },
    lock: lockStorm,
    extras: pylons,
    debris: { n: 40, size: 0.22, shape: 'oct', color: 0xc4a3ff, glow: 0xb06bff, g: 6, up: 5.0, spread: 7.5, flutter: 0.1 },
    flash: 0xe0c8ff,
  },
  talisman: {
    style: 'swing',
    panel: () => solidPanel(stdMat(0xffffff, { map: studTex(), metal: 0.2, rough: 0.7 }), 0.4),
    lock: lockSeal,
    decorate: (pivot, side, glow) => {
      const m = new THREE.MeshBasicMaterial({ map: sigilTex(), side: THREE.DoubleSide, transparent: true });
      const r = mulberry(side > 0 ? 3 : 5);
      const strips: THREE.Mesh[] = [];
      for (let i = 0; i < 7; i++) {
        const s = plane(0.42, 1.3, m, -side * (0.4 + i * 0.5), 1.0 + r() * 3.6, -0.24);
        s.rotation.z = (r() - 0.5) * 1.1;
        pivot.add(s);
        strips.push(s);
      }
      void glow;
      void strips;
      return [(e) => { m.opacity = Math.max(0, 1 - e * 2.2); }];
    },
    debris: { n: 60, size: 0.16, shape: 'plane', color: 0xffb3c9, glow: 0xff4d6d, g: 1.8, up: 3.4, spread: 5.0, flutter: 1.6 },
    flash: 0xff8aa5,
  },
  tide: {
    style: 'slide',
    panel: () => {
      const t = waveTex();
      const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.68, side: THREE.DoubleSide, color: 0xffffff });
      return { mat: m, solid: false, thick: 0.1, anim: (tt) => { t.offset.y = -tt * 0.55; t.offset.x = Math.sin(tt * 0.5) * 0.05; } };
    },
    lock: lockClam,
    extras: tideFoam,
    debris: { n: 60, size: 0.14, shape: 'sphere', color: 0xd8fffa, glow: 0x2dd4bf, g: -3.0, up: 2.0, spread: 5.5, flutter: 0.6 },
    flash: 0x9ff7ea,
  },
  light: {
    style: 'rise',
    panel: () => {
      const t = raysTex('rgba(255,236,160,0.95)', 'rgba(255,200,80,0.95)');
      const m = glowMat(0xffffff, 0.8, t);
      return { mat: m, solid: false, thick: 0.1, anim: (tt) => { t.offset.y = -tt * 0.6; } };
    },
    lock: lockHalo,
    extras: lightBars,
    debris: { n: 56, size: 0.16, shape: 'plane', color: 0xfff6d2, glow: 0xffd34d, g: -2.0, up: 4.0, spread: 6.0, flutter: 1.2 },
    flash: 0xfff0b0,
  },
  void: {
    style: 'implode',
    panel: () => solidPanel(new THREE.MeshBasicMaterial({ color: 0x05020c }), 0.1),
    lock: lockEye,
    debris: { n: 44, size: 0.2, shape: 'box', color: 0x1a0d36, glow: 0xe879f9, g: 0, up: 0, spread: 7, flutter: 0, inward: true },
    flash: 0xe0a0ff,
  },
};

export { swirlTex, mixHex };
