// Ten Sovereigns, ten silhouettes. Each boss gets a bespoke set of attachments (halos, wings, tentacles, crowns, packs...)
// bolted onto the shared foe body, animated by a small per-boss update.
import * as THREE from 'three';
import { CharacterRig } from './CharacterRig';
import { ISLANDS_DB } from '../data/islands';
import { BOSSES } from '../data/bosses';
import { cloneWeapon } from '../data/weapons';
import { bustPhoto } from '../ui/icons/ItemIcons';

export interface BossGear {
  update(t: number, dt: number): void;
  /** phase II: everything spins and glows harder */
  enrage(): void;
}

const P = Math.PI;
const std = (c: number, metal = 0.3, rough = 0.5, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color: c, metalness: metal, roughness: rough, flatShading: true, ...extra });
const glow = (c: number, opacity = 1): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color: c, transparent: opacity < 1, opacity, side: THREE.DoubleSide });

function add<T extends THREE.Object3D>(parent: THREE.Object3D, o: T, x = 0, y = 0, z = 0): T {
  o.position.set(x, y, z);
  parent.add(o);
  return o;
}
const mesh = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): THREE.Mesh => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
};
const box = (w: number, h: number, d: number): THREE.BoxGeometry => new THREE.BoxGeometry(w, h, d);
const cone = (r: number, h: number, s = 6): THREE.ConeGeometry => new THREE.ConeGeometry(r, h, s);
const cyl = (rt: number, rb: number, h: number, s = 10): THREE.CylinderGeometry => new THREE.CylinderGeometry(rt, rb, h, s);
const sph = (r: number, ws = 10, hs = 8): THREE.SphereGeometry => new THREE.SphereGeometry(r, ws, hs);
const tor = (r: number, t: number, s = 24): THREE.TorusGeometry => new THREE.TorusGeometry(r, t, 6, s);

function gearWheel(R: number, teeth: number, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  mesh(g, tor(R, R * 0.1, 24), mat);
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * P * 2;
    mesh(g, box(R * 0.24, R * 0.3, R * 0.14), mat, Math.cos(a) * R * 1.1, Math.sin(a) * R * 1.1, 0, 0, 0, a);
  }
  for (let i = 0; i < 4; i++) mesh(g, box(R * 1.9, R * 0.08, R * 0.08), mat, 0, 0, 0, 0, 0, (i * P) / 4);
  return g;
}

function feather(parent: THREE.Object3D, len: number, w: number, m: THREE.Material, tip: THREE.Material | null, ang: number, z = 0): void {
  const f = new THREE.Group();
  f.rotation.z = ang;
  parent.add(f);
  mesh(f, box(w, len, 0.015), m, 0, len / 2, z);
  mesh(f, cone(w * 0.62, w * 1.6, 3), m, 0, len + w * 0.6, z, 0, 0, 0);
  if (tip) mesh(f, sph(w * 0.28, 5, 4), tip, 0, len + w * 0.9, z);
}

function wing(len: number, m: THREE.Material, tip: THREE.Material, n: number, spread: number): THREE.Group {
  const w = new THREE.Group();
  for (let i = 0; i < n; i++) feather(w, len * (0.55 + (i / n) * 0.55) * (i > n - 3 ? 0.9 : 1), 0.07 * len, m, tip, -P / 2 + 0.1 + (i / (n - 1)) * spread, i * 0.004);
  return w;
}

// ====================================================================================================================
export function attachBossGear(rig: CharacterRig, island: number): BossGear {
  const root = rig.root;
  const chest = rig.chestGroup;
  const head = rig.headGroup;
  const hat = rig.headgearSocket;
  const upd: ((t: number, dt: number) => void)[] = [];
  let rage = 1;
  switch (island) {
    case 0: {
      // clockwork inquisitor: brass gear halo, shoulder gears, hanging chains
      const brass = std(0xd4a338, 0.8, 0.3);
      const red = glow(0xff3a2a);
      const halo = add(head, new THREE.Group(), 0, 0.16, -0.34);
      const outer = add(halo, gearWheel(0.52, 16, brass));
      const inner = add(halo, gearWheel(0.28, 9, brass), 0, 0, 0.03);
      mesh(halo, sph(0.07, 8, 6), red, 0, 0, 0.06);
      const sg = [-1, 1].map((s) => add(chest, gearWheel(0.17, 8, brass), s * 0.46, 0.7, -0.1));
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) mesh(rig.bodyPivot, tor(0.045, 0.012, 8), brass, s * 0.24, 0.89 - i * 0.07, 0.1, i % 2 ? 0 : P / 2, 0, 0);
      mesh(chest, sph(0.045, 8, 6), red, 0.1, 0.5, 0.2);
      upd.push((_t, dt) => {
        outer.rotation.z += dt * 0.5 * rage;
        inner.rotation.z -= dt * 1.1 * rage;
        sg[0].rotation.z += dt * 1.4 * rage;
        sg[1].rotation.z -= dt * 1.4 * rage;
      });
      break;
    }
    case 1: {
      // sun-pharaoh: double crown, usekh collar, sun disc, orbiting scarabs
      const gold = std(0xe3b73a, 0.85, 0.25);
      const blue = std(0x1a3a8a, 0.3, 0.5);
      const white = std(0xf4efe4, 0.1, 0.6);
      const red = std(0xc2301f, 0.1, 0.6);
      mesh(hat, cyl(0.13, 0.17, 0.18, 10), red, 0, 0.2, 0);
      mesh(hat, cyl(0.07, 0.12, 0.55, 10), white, 0, 0.56, 0);
      mesh(hat, sph(0.07, 8, 6), white, 0, 0.86, 0);
      mesh(hat, cone(0.035, 0.14, 5), gold, 0, 0.3, 0.17, 0.3, 0, 0);
      [0.2, 0.26, 0.32].forEach((R, i) => mesh(chest, tor(R, 0.034, 20), i === 1 ? blue : gold, 0, 0.64, -0.01, P / 2, 0, 0).scale.set(1, 0.85, 1));
      for (let i = 0; i < 3; i++) mesh(rig.bodyPivot, box(0.1, 0.5, 0.03), i === 1 ? blue : gold, (i - 1) * 0.1, 0.85, 0.2);
      const sun = add(head, new THREE.Group(), 0, 0.14, -0.44);
      const disc = mesh(sun, new THREE.CircleGeometry(0.46, 24), glow(0xffd23a));
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * P * 2;
        mesh(sun, box(0.05, i % 2 ? 0.16 : 0.26, 0.01), glow(0xffe08a), Math.cos(a) * 0.66, Math.sin(a) * 0.66, 0, 0, 0, a - P / 2);
      }
      const bug = [0, 1].map((i) => mesh(root, new THREE.SphereGeometry(0.1, 8, 6), i ? blue : gold, 0, 1.5, 0));
      bug.forEach((b) => b.scale.set(1, 0.6, 1.4));
      upd.push((t, dt) => {
        sun.rotation.z += dt * 0.35 * rage;
        disc.scale.setScalar(1 + Math.sin(t * 2) * 0.05);
        bug.forEach((b, i) => {
          const a = t * 1.3 * rage + i * P;
          b.position.set(Math.cos(a) * 0.95, 1.4 + Math.sin(t * 2 + i) * 0.15, Math.sin(a) * 0.95);
          b.rotation.y = -a;
        });
      });
      break;
    }
    case 2: {
      // frost admiral: ice epaulettes, icicle hat fringe, frozen cape, ghostly anchor
      const ice = std(0xcdeaff, 0.1, 0.15, { emissive: 0x4aa8e0, emissiveIntensity: 0.35 });
      const cg = glow(0x9fe3ff, 0.75);
      for (const [arm, s] of [[rig.leftArm, 1], [rig.rightArm, -1]] as [THREE.Object3D, number][]) {
        [0.3, 0.42, 0.28].forEach((h, i) => mesh(arm, cone(0.06, h, 5), ice, s * (0.04 + i * 0.05), 0.1 + h * 0.4, (i - 1) * 0.07, 0, 0, -s * (0.2 + i * 0.35)));
      }
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * P * 2;
        mesh(hat, cone(0.025, 0.07 + (i % 3) * 0.03, 4), ice, Math.cos(a) * 0.23, 0.12, Math.sin(a) * 0.23, P, 0, 0);
      }
      const cape = add(chest, new THREE.Group(), 0, 0.64, -0.2);
      mesh(cape, box(0.5, 1.0, 0.03), std(0xa6d8f5, 0.1, 0.2, { transparent: true, opacity: 0.85 }), 0, -0.5, 0);
      for (let i = 0; i < 7; i++) mesh(cape, cone(0.05, 0.22, 4), ice, -0.22 + i * 0.073, -1.08, 0, P, 0, 0);
      const anchor = add(root, new THREE.Group(), 0, 1.7, -0.95);
      mesh(anchor, cyl(0.03, 0.03, 0.9, 6), cg);
      mesh(anchor, tor(0.1, 0.02, 12), cg, 0, 0.5, 0);
      mesh(anchor, new THREE.TorusGeometry(0.34, 0.03, 6, 14, P), cg, 0, -0.35, 0, 0, 0, P);
      mesh(anchor, box(0.5, 0.03, 0.03), cg, 0, 0.3, 0);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * P * 2;
        mesh(root, cone(0.05, 0.2 + (i % 2) * 0.1, 4), ice, Math.cos(a) * 0.6, 0.1, Math.sin(a) * 0.6, 0, 0, Math.cos(a) * 0.3);
      }
      upd.push((t, dt) => {
        anchor.rotation.y += dt * 0.5;
        anchor.position.y = 1.7 + Math.sin(t * 1.2) * 0.08;
        cape.rotation.x = Math.sin(t * 1.6) * 0.06 + 0.06;
      });
      break;
    }
    case 3: {
      // forge-tyrant: furnace backpack, lava cracks, flame crest, rising embers
      const iron = std(0x2c2e36, 0.7, 0.4);
      const fire = glow(0xff7a1a);
      const gold = glow(0xffc040);
      const pack = add(chest, new THREE.Group(), 0, 0.28, -0.3);
      mesh(pack, box(0.5, 0.62, 0.28), iron);
      mesh(pack, box(0.26, 0.2, 0.02), fire, 0, -0.05, -0.15);
      for (const s of [-1, 1]) {
        mesh(pack, cyl(0.06, 0.07, 0.55, 8), iron, s * 0.15, 0.55, 0);
        mesh(pack, tor(0.065, 0.015, 8), fire, s * 0.15, 0.83, 0, P / 2, 0, 0);
      }
      for (let i = 0; i < 3; i++) mesh(chest, box(0.012, 0.22, 0.012), fire, -0.1 + i * 0.1, 0.34, 0.215, 0, 0, 0.5 - i * 0.5);
      for (const s of [-1, 1]) mesh(s > 0 ? rig.leftArm : rig.rightArm, sph(0.09, 8, 6), fire, 0, 0.1, 0);
      const flames: THREE.Mesh[] = [];
      for (let i = 0; i < 5; i++) {
        const f = mesh(hat, cone(0.06, 0.32 + (i === 2 ? 0.18 : 0), 5), i % 2 ? gold : fire, (i - 2) * 0.07, 0.34, -0.02);
        flames.push(f);
      }
      const sparks = Array.from({ length: 12 }, () => mesh(root, sph(0.03, 5, 4), fire, 0, 0, 0));
      const seeds = sparks.map(() => Math.random() * 10);
      upd.push((t) => {
        flames.forEach((f, i) => f.scale.set(1, 1 + Math.sin(t * 9 + i * 1.7) * 0.28 * rage, 1));
        sparks.forEach((s, i) => {
          const u = (t * 0.45 * rage + seeds[i]) % 1;
          s.position.set(Math.cos(seeds[i] * 6 + t) * (0.4 + u * 0.4), 0.3 + u * 2.4, Math.sin(seeds[i] * 6 + t) * (0.4 + u * 0.4));
          s.scale.setScalar(1 - u);
        });
      });
      break;
    }
    case 4: {
      // arch-alchemist: flask backpack, vial bandolier, glowing goggles, toxic cloud, shoulder mushroom
      const glass = std(0x7ee0a0, 0.1, 0.1, { transparent: true, opacity: 0.55, emissive: 0x2a8a50, emissiveIntensity: 0.4 });
      const liq = glow(0x9dff9a, 0.9);
      const brass = std(0xb89a52, 0.7, 0.4);
      const pack = add(chest, new THREE.Group(), 0, 0.3, -0.3);
      [[0, 0, 0.13], [0.2, 0.12, 0.1], [-0.2, 0.08, 0.09]].forEach(([x, y, r]) => {
        mesh(pack, sph(r), glass, x, y, 0);
        mesh(pack, sph(r * 0.65, 8, 6), liq, x, y - r * 0.2, 0);
        mesh(pack, cyl(r * 0.28, r * 0.28, r * 0.9, 6), glass, x, y + r * 1.2, 0);
      });
      mesh(pack, tor(0.2, 0.015, 12), brass, 0, 0.28, 0.02, 0.3, 0, 0);
      for (let i = 0; i < 5; i++) mesh(chest, cyl(0.014, 0.014, 0.07, 6), liq, 0.16 - i * 0.07, 0.55 - i * 0.1, 0.2);
      for (const s of [-1, 1]) {
        mesh(head, tor(0.045, 0.012, 12), brass, s * 0.055, 0.04, 0.13);
        mesh(head, new THREE.CircleGeometry(0.04, 12), liq, s * 0.055, 0.04, 0.135);
      }
      mesh(rig.rightArm, new THREE.SphereGeometry(0.07, 8, 6, 0, P * 2, 0, P / 2), liq, 0, 0.13, 0).scale.y = 0.7;
      const cloud = Array.from({ length: 6 }, (_, i) => mesh(root, sph(0.3, 8, 6), glow(0x8aff90, 0.2), Math.cos(i) * 0.7, 0.2 + (i % 3) * 0.12, Math.sin(i) * 0.7));
      upd.push((t) =>
        cloud.forEach((c, i) => {
          const a = i * 1.05 + t * 0.35;
          c.position.set(Math.cos(a) * 0.75, 0.22 + (i % 3) * 0.13 + Math.sin(t * 1.5 + i) * 0.04, Math.sin(a) * 0.75);
          c.scale.setScalar(1 + Math.sin(t * 1.8 + i) * 0.18 * rage);
        })
      );
      break;
    }
    case 5: {
      // valkyrie: great feathered wings, crystal halo
      const fe = std(0xf1ecff, 0.1, 0.5, { emissive: 0x6a5ab0, emissiveIntensity: 0.15 });
      const tip = glow(0xe879f9);
      const wings = [-1, 1].map((s) => {
        const g = add(chest, new THREE.Group(), s * 0.12, 0.52, -0.2);
        const w = wing(1.1, fe, tip, 9, 1.9);
        w.scale.x = s;
        g.add(w);
        g.rotation.y = s * 0.5;
        return g;
      });
      const halo = mesh(head, tor(0.3, 0.02, 28), glow(0xe0b8ff), 0, 0.46, 0, P / 2 - 0.3, 0, 0);
      for (const s of [-1, 1]) mesh(hat, cone(0.05, 0.3, 4), fe, s * 0.17, 0.12, 0, 0, 0, -s * 0.9);
      upd.push((t, dt) => {
        wings.forEach((w, i) => (w.rotation.y = (i ? 1 : -1) * (0.45 + Math.sin(t * 2.2 * rage) * 0.2)));
        halo.rotation.z += dt * 0.8;
      });
      break;
    }
    case 6: {
      // sword-saint: kasa, crossed katana, long scarf, orbiting petals
      const straw = std(0xd9bd6a, 0.1, 0.9);
      const red = std(0xa8281f, 0.1, 0.7);
      mesh(hat, cone(0.5, 0.22, 14), straw, 0, 0.22, 0);
      mesh(hat, cyl(0.12, 0.12, 0.05, 12), red, 0, 0.2, 0.0);
      for (let i = 0; i < 2; i++) {
        const s = i ? 1 : -1;
        const k = add(chest, new THREE.Group(), 0, 0.3, -0.2);
        k.rotation.z = s * 0.62;
        mesh(k, box(0.045, 1.0, 0.035), std(0x1a1a20, 0.3, 0.4), 0, 0.1, 0);
        mesh(k, cyl(0.06, 0.06, 0.012, 10), std(0xd9a82a, 0.8, 0.3), 0, 0.5, 0, P / 2, 0, 0);
        mesh(k, box(0.04, 0.2, 0.04), red, 0, -0.55, 0);
      }
      const scarf = add(chest, new THREE.Group(), 0, 0.7, -0.14);
      mesh(scarf, box(0.13, 0.85, 0.015), red, 0, -0.42, 0);
      const petals = Array.from({ length: 16 }, () => mesh(root, new THREE.SphereGeometry(0.05, 6, 4), glow(0xffb8d0), 0, 0, 0));
      petals.forEach((p) => p.scale.set(1.6, 0.35, 1));
      upd.push((t) => {
        scarf.rotation.x = 0.35 + Math.sin(t * 2.4) * 0.12;
        petals.forEach((p, i) => {
          const a = t * 0.9 * rage + i * 0.4;
          p.position.set(Math.cos(a) * (0.75 + (i % 4) * 0.12), 0.4 + ((i * 0.37 + t * 0.15) % 1.6), Math.sin(a) * (0.75 + (i % 4) * 0.12));
          p.rotation.set(t * 2 + i, t + i, 0);
        });
      });
      break;
    }
    case 7: {
      // archon: nautilus shell, brass tentacles, orbiting pocket-watches
      const shell = std(0xf0dcc0, 0.2, 0.5);
      const brass = std(0xc99e32, 0.85, 0.3);
      const teal = std(0x2a8a8a, 0.3, 0.5);
      mesh(rig.leftArm, sph(0.2), shell, 0.04, 0.12, 0).scale.set(1, 0.8, 1);
      [0.16, 0.11, 0.07].forEach((r, i) => mesh(rig.leftArm, tor(r, 0.03, 16), brass, 0.04 + i * 0.03, 0.14 + i * 0.04, 0.0, 0, P / 2, 0));
      mesh(rig.leftArm, cone(0.05, 0.16, 6), shell, 0.04, 0.34, 0);
      mesh(chest, tor(0.14, 0.03, 18), brass, 0, 0.7, 0, P / 2, 0, 0);
      const tent: THREE.Mesh[][] = [];
      for (let k = 0; k < 6; k++) {
        const seg: THREE.Mesh[] = [];
        for (let i = 0; i < 8; i++) seg.push(mesh(chest, sph(0.075 - i * 0.007, 6, 5), i % 2 ? teal : brass, 0, 0, 0));
        tent.push(seg);
      }
      const clocks = [0, 1, 2].map(() => {
        const g = add(root, new THREE.Group());
        mesh(g, cyl(0.16, 0.16, 0.025, 14), brass, 0, 0, 0, P / 2, 0, 0);
        mesh(g, cyl(0.14, 0.14, 0.03, 14), std(0xf4efe0, 0.1, 0.6), 0, 0, 0.005, P / 2, 0, 0);
        const h = mesh(g, box(0.015, 0.12, 0.01), std(0x20160e), 0, 0.05, 0.02);
        h.geometry.translate(0, 0.0, 0);
        return { g, h };
      });
      upd.push((t) => {
        tent.forEach((seg, k) => {
          const base = (k / 6) * P - P / 2;
          seg.forEach((s, i) => {
            const u = i / 7;
            const sway = Math.sin(t * 1.6 * rage + k + u * 3.2);
            s.position.set(Math.sin(base) * (0.15 + u * 0.55) + sway * 0.12 * u, 0.2 - u * 0.5 + Math.abs(sway) * 0.1, -0.3 - u * 0.75 + Math.cos(base) * 0.1);
          });
        });
        clocks.forEach((c, i) => {
          const a = t * 0.8 * rage + (i * P * 2) / 3;
          c.g.position.set(Math.cos(a) * 0.75, 1.9 + Math.sin(t + i) * 0.1, Math.sin(a) * 0.75);
          c.g.rotation.y = -a + P / 2;
          c.h.rotation.z = -t * 3 * rage;
        });
      });
      break;
    }
    case 8: {
      // seraph-general: six golden wings, radiant halo, golden orbs
      const fe = std(0xfff3d0, 0.2, 0.4, { emissive: 0xd9a82a, emissiveIntensity: 0.25 });
      const tip = glow(0xffd23a);
      const sizes = [1.25, 1.0, 0.78];
      const wings: THREE.Group[] = [];
      [-1, 1].forEach((s) =>
        sizes.forEach((sz, i) => {
          const g = add(chest, new THREE.Group(), s * 0.12, 0.56 - i * 0.2, -0.2);
          const w = wing(sz, fe, tip, 8, 1.7);
          w.scale.x = s;
          g.add(w);
          g.userData.base = s * (0.35 + i * 0.28);
          g.userData.i = i;
          wings.push(g);
        })
      );
      const halo = mesh(head, tor(0.36, 0.032, 30), glow(0xffe08a), 0, 0.5, 0, P / 2 - 0.2, 0, 0);
      mesh(head, tor(0.44, 0.012, 30), glow(0xfff1b0, 0.7), 0, 0.5, 0, P / 2 - 0.2, 0, 0);
      const orbs = Array.from({ length: 4 }, () => mesh(root, sph(0.09, 8, 6), glow(0xffe08a), 0, 0, 0));
      upd.push((t, dt) => {
        wings.forEach((w) => (w.rotation.y = (w.userData.base as number) + Math.sin(t * 1.6 * rage + (w.userData.i as number) * 0.5) * 0.12 * Math.sign(w.userData.base as number)));
        halo.rotation.z += dt * 0.5;
        orbs.forEach((o, i) => {
          const a = t * 1.1 * rage + (i * P) / 2;
          o.position.set(Math.cos(a) * 1.0, 1.1 + Math.sin(t * 1.4 + i) * 0.3, Math.sin(a) * 1.0);
        });
      });
      break;
    }
    default: {
      // chronos-emperor: shard crown, clock rings, starry void cape
      const cy = glow(0x22d3ee);
      const mg = glow(0xe879f9);
      const shards = Array.from({ length: 7 }, (_, i) => mesh(head, new THREE.OctahedronGeometry(0.06, 0), i % 2 ? cy : mg, 0, 0.4, 0));
      shards.forEach((s) => s.scale.set(0.7, 1.7, 0.7));
      const rings = add(chest, new THREE.Group(), 0, 0.5, -0.55);
      const r1 = mesh(rings, tor(0.85, 0.018, 48), cy);
      const r2 = mesh(rings, tor(1.05, 0.014, 48), mg);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * P * 2;
        mesh(r1, box(0.025, i % 3 ? 0.07 : 0.13, 0.02), cy, Math.cos(a) * 0.85, Math.sin(a) * 0.85, 0, 0, 0, a - P / 2);
      }
      const cape = add(chest, new THREE.Group(), 0, 0.66, -0.2);
      mesh(cape, box(0.52, 1.15, 0.02), std(0x1a1040, 0.2, 0.6), 0, -0.58, 0);
      for (let i = 0; i < 16; i++) mesh(cape, sph(0.013, 4, 3), i % 2 ? cy : mg, (Math.random() - 0.5) * 0.46, -0.1 - Math.random() * 1.0, 0.015);
      for (const s of [-1, 1]) mesh(chest, box(0.008, 0.3, 0.006), cy, s * 0.11, 0.34, 0.215, 0, 0, s * 0.12);
      upd.push((t, dt) => {
        shards.forEach((s, i) => {
          const a = t * 1.2 * rage + (i / 7) * P * 2;
          s.position.set(Math.cos(a) * 0.34, 0.4 + Math.sin(t * 2 + i) * 0.03, Math.sin(a) * 0.34);
          s.rotation.y = a;
        });
        r1.rotation.z += dt * 0.6 * rage;
        r2.rotation.z -= dt * 0.4 * rage;
        r2.rotation.x = Math.sin(t * 0.5) * 0.25;
        cape.rotation.x = Math.sin(t * 1.4) * 0.05 + 0.05;
      });
    }
  }
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).castShadow === undefined) (o as THREE.Mesh).castShadow = false;
  });
  return {
    update: (t, dt) => upd.forEach((f) => f(t, dt)),
    enrage: () => {
      rage = 1.9;
    },
  };
}

// ====================================================================================================================
/** the boss exactly as spawned in the world, for portraits */
export function buildBossRig(island: number): CharacterRig {
  const isl = ISLANDS_DB[island];
  const b = isl.bossOverride;
  const look = BOSSES[island].look;
  const rig = new CharacterRig({
    coatColor: b.coatColor,
    trimColor: b.trimColor,
    hatType: b.hatType,
    scale: look.scale ?? 1.28 + island * 0.02,
    archetype: 'foe',
    foeStyle: { hat: b.hatType, coat: b.coatColor, trim: b.trimColor, build: look.build, female: look.female, hair: look.hair, creature: look.creature, pal: look.pal },
  });
  if (look.creature) {
    // a creature Sovereign: its own body and weapon, no armour gear
    rig.equipWeaponModel(cloneWeapon(look.creature === 'frog' ? 'solar_halberd' : 'crimson_executioner', 2));
    return rig;
  }
  rig.equipWeaponModel(cloneWeapon(b.weaponId, 2));
  attachBossGear(rig, island);
  return rig;
}

export function bossPortrait(island: number): string {
  return bustPhoto(`boss:${island}`, () => {
    const rig = buildBossRig(island);
    rig.updateLocomotion(0.05, 0, false, false, 'melee');
    rig.updateLocomotion(0.05, 0, false, false, 'melee');
    rig.root.updateMatrixWorld(true);
    const head = new THREE.Vector3();
    rig.headGroup.getWorldPosition(head);
    const big = BOSSES[island].look.creature ? 1.45 : 1;
    head.y += 0.16 * big;
    return { obj: rig.root, focus: rig.headGroup, opts: { center: head, size: 1.28 * big, dist: 1.0, yaw: 0.3, lift: 0.0, fov: 26, aim: 0 } };
  });
}
