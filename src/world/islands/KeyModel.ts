// The 3D Lair Key: a shaft with a bit and a bow that differs on every island (cog, ankh, anchor, forge hammer, spore vial,
// feather, blossom, pearl shell, wings, rift shard). Built along +Y (bow on top), about 1 m long.
import * as THREE from 'three';
import type { LairKeyDef } from '../../data/lairKeys';
import { box, cone, cyl, glowMat, mesh, oct, softDisc, sph, stdMat, torus } from './GateKit';

export function buildKeyModel(k: LairKeyDef): THREE.Group {
  const g = new THREE.Group();
  const body = stdMat(k.color, { metal: 0.85, rough: 0.28, em: k.color, emI: 0.22 });
  const glow = stdMat(k.glow, { metal: 0.1, rough: 0.3, em: k.glow, emI: 1.6 });
  const dark = stdMat(0x1b1522, { metal: 0.5, rough: 0.5 });

  // shaft and bit (shared)
  g.add(cyl(0.035, 0.035, 0.62, 10, body, 0, 0.05, 0));
  g.add(box(0.2, 0.07, 0.05, body, 0.1, -0.16, 0));
  g.add(box(0.13, 0.07, 0.05, body, 0.065, -0.05, 0));
  g.add(box(0.08, 0.05, 0.05, glow, 0.15, -0.16, 0));

  const bow = new THREE.Group();
  bow.position.y = 0.46;
  g.add(bow);
  switch (k.shape) {
    case 'cog': {
      bow.add(torus(0.17, 0.045, body, 0, 0.1, 0, 20));
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const t = box(0.07, 0.09, 0.06, body, Math.cos(a) * 0.22, 0.1 + Math.sin(a) * 0.22, 0);
        t.rotation.z = a;
        bow.add(t);
      }
      bow.add(sph(0.06, glow, 0, 0.1, 0));
      break;
    }
    case 'ankh': {
      bow.add(torus(0.13, 0.04, body, 0, 0.17, 0, 24));
      bow.add(box(0.3, 0.06, 0.06, body, 0, -0.01, 0));
      bow.add(sph(0.04, glow, 0, 0.17, 0));
      break;
    }
    case 'anchor': {
      bow.add(torus(0.075, 0.03, body, 0, 0.22, 0, 16));
      bow.add(box(0.28, 0.05, 0.05, body, 0, 0.08, 0));
      bow.add(torus(0.17, 0.035, body, 0, -0.04, 0, 20, Math.PI));
      bow.children[bow.children.length - 1].rotation.z = Math.PI;
      bow.add(cone(0.05, 0.12, 4, glow, -0.17, -0.06, 0));
      bow.add(cone(0.05, 0.12, 4, glow, 0.17, -0.06, 0));
      break;
    }
    case 'forge': {
      bow.add(box(0.34, 0.15, 0.12, dark, 0, 0.12, 0));
      bow.add(box(0.3, 0.05, 0.13, glow, 0, 0.21, 0));
      bow.add(cone(0.06, 0.14, 4, glow, 0.2, 0.12, 0));
      break;
    }
    case 'spore': {
      bow.add(sph(0.17, stdMat(0xcaf7d4, { opacity: 0.55, metal: 0, rough: 0.1, em: k.glow, emI: 0.4 }), 0, 0.15, 0));
      bow.add(sph(0.08, glow, 0, 0.15, 0));
      bow.add(cyl(0.05, 0.05, 0.06, 10, body, 0, 0.0, 0));
      for (let i = 0; i < 4; i++) bow.add(sph(0.03, glow, Math.cos(i * 1.6) * 0.1, 0.15 + Math.sin(i * 2.3) * 0.1, Math.sin(i * 1.6) * 0.1, 8, 6));
      break;
    }
    case 'feather': {
      const f = mesh(new THREE.OctahedronGeometry(0.12, 0), glow, 0, 0.22, 0);
      f.scale.set(0.5, 2.2, 0.18);
      bow.add(f);
      const f2 = mesh(new THREE.OctahedronGeometry(0.1, 0), body, 0.0, 0.16, 0);
      f2.scale.set(0.9, 1.7, 0.12);
      bow.add(f2);
      break;
    }
    case 'blossom': {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const p = sph(0.1, body, Math.cos(a) * 0.14, 0.12 + Math.sin(a) * 0.14, 0, 12, 8);
        p.scale.set(1.2, 0.8, 0.35);
        p.rotation.z = a;
        bow.add(p);
      }
      bow.add(sph(0.06, glow, 0, 0.12, 0.02));
      break;
    }
    case 'pearl': {
      for (let i = -2; i <= 2; i++) {
        const c = cone(0.05, 0.3, 5, body, i * 0.075, 0.18, 0);
        c.rotation.z = -i * 0.28;
        c.scale.set(1, 1, 0.45);
        bow.add(c);
      }
      bow.add(sph(0.1, glow, 0, 0.11, 0.02));
      break;
    }
    case 'wing': {
      for (const s of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const f = box(0.04, 0.2 - i * 0.025, 0.02, i % 2 ? body : glow, s * (0.07 + i * 0.07), 0.1 + i * 0.05, 0);
          f.rotation.z = -s * (0.5 + i * 0.22);
          bow.add(f);
        }
      }
      bow.add(sph(0.07, glow, 0, 0.1, 0));
      break;
    }
    case 'rift': {
      bow.add(oct(0.14, stdMat(0x120b2a, { metal: 0.2, rough: 0.2, em: k.glow, emI: 0.8 }), 0, 0.15, 0));
      bow.add(torus(0.2, 0.018, glow, 0, 0.15, 0, 28));
      const t2 = torus(0.2, 0.012, glow, 0, 0.15, 0, 28);
      t2.rotation.x = Math.PI / 2.4;
      bow.add(t2);
      break;
    }
  }
  // a soft halo so it reads from afar
  const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDisc(), color: k.glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.85 }));
  h.scale.setScalar(1.3);
  h.position.y = 0.3;
  g.add(h);
  void glowMat;
  return g;
}
