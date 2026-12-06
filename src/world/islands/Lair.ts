// The monster's den behind the village: a ring of standing rocks round a trampled hollow, a gate of tusks with a giant skull at
// the way in (it faces the village), bone litter, and a few glowing things in the monster's own colour. Dressed per monster
// ("look"). Everything is merged into three meshes (rock+bone, glow, ground stain): no per-frame work.
import * as THREE from 'three';
import { addDungeonPiece } from './ImportedStructure';
import { replaceNatureVisual } from './NatureAssets';
import { deadTree as deadTreeTemplate } from './Props';
import { MONSTER_BY_ISLAND } from '../../data/monsters';
import type { MonsterDef } from '../../data/monsters';
import { Batch, rng } from './Batch';
import type { BiomeEnv } from './Biomes';
import { STRUCT } from './kits';

type Look = MonsterDef['den']['look'];

const BONE: Record<Look, number> = { bones: 0xe2dac2, ember: 0x9a8878, ice: 0xd5e6f1, hive: 0xcdbf98, roots: 0xcfc4a2, void: 0x7e78a8 };
const mix = (a: number, b: number, t: number): number => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();

let stainTex: THREE.CanvasTexture | null = null;
function stainTexture(): THREE.CanvasTexture {
  if (stainTex) return stainTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, 'rgba(255,255,255,0.95)');
  gr.addColorStop(0.55, 'rgba(255,255,255,0.7)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  stainTex = new THREE.CanvasTexture(c);
  return stainTex;
}

/** Builds the den of this island's monster; returns the circle the scatter must keep clear (null: no monster here). */
export interface LairPlan {
  x: number;
  z: number;
  r: number;
  /** the gate between the tusks: ground position and the yaw that turns local -z toward the village */
  gate: { x: number; y: number; z: number; ry: number };
  /** where the hoard chest stands */
  chest: { x: number; z: number };
  /** direction (atan2(z, x)) from the den to the plaza */
  a0: number;
}

export function buildLair(env: BiomeEnv): LairPlan | null {
  const def = MONSTER_BY_ISLAND[env.island];
  if (!def) return null;
  const [cx, cz] = def.den.at;
  const look = def.den.look;
  const rnd = rng(7100 + env.island * 131);
  const st = STRUCT[Math.min(STRUCT.length - 1, env.island)];
  const boneC = BONE[look];
  const glowC = def.color;
  const gy = (x: number, z: number): number => env.h(x, z);
  const rocks = new Batch();
  const glow = new Batch();
  const ico = new THREE.IcosahedronGeometry(1, 0);

  const a0 = Math.atan2(8 - cz, -cx); // direction (atan2(z, x)) from the den to the plaza: the way in
  const P = (a: number, r: number): [number, number] => [cx + Math.cos(a) * r, cz + Math.sin(a) * r];

  // ---- the ring of boulders and spires round the back and flanks ---------------------------------------------------------------
  const n = 11;
  for (let k = 0; k < n; k++) {
    const a = a0 + THREE.MathUtils.degToRad(58 + (244 * k) / (n - 1)) + (rnd() - 0.5) * 0.1;
    const [x, z] = P(a, 11 + rnd() * 2.6);
    const s = 2 + rnd() * 1.8;
    const y = gy(x, z);
    rocks.geo(ico, mix(st.stone, st.obsidian, rnd() * 0.7), x, y + s * 0.4, z, { sx: s * 1.15, sy: s * (0.85 + rnd() * 0.4), sz: s, ry: rnd() * 6.28, rx: (rnd() - 0.5) * 0.4 });
    if (rnd() < 0.75) {
      const [x2, z2] = P(a + (rnd() - 0.5) * 0.35, 9.6 + rnd() * 1.5);
      const s2 = s * (0.45 + rnd() * 0.25);
      rocks.geo(ico, mix(st.stone, st.obsidian, rnd()), x2, gy(x2, z2) + s2 * 0.4, z2, { sx: s2, sy: s2 * 0.9, sz: s2 * 1.1, ry: rnd() * 6.28 });
    }
    env.collide(x - s * 0.85, x + s * 0.85, z - s * 0.85, z + s * 0.85, y + s * 1.4, true);
  }
  for (let k = 0; k < 6; k++) {
    const a = a0 + THREE.MathUtils.degToRad(80 + k * 40 + (rnd() - 0.5) * 16);
    const [x, z] = P(a, 13.6 + rnd() * 1.8);
    const h = 4.6 + rnd() * 3.4;
    const r = 1.0 + rnd() * 0.6;
    rocks.cone(r, h, 5, mix(st.obsidian, 0x000000, 0.25), x, gy(x, z) + h * 0.45, z, { rx: (rnd() - 0.5) * 0.22, rz: (rnd() - 0.5) * 0.22, ry: rnd() * 6 });
    if (look === 'ember' || look === 'void') glow.cone(r * 0.32, h * 0.2, 5, glowC, x, gy(x, z) + h * 0.9, z, { ry: 0 });
    env.collide(x - r, x + r, z - r, z + r, gy(x, z) + h, true);
  }

  // Ancient fragments perch on the rear ring, leaving the arena and its seal untouched.
  const ruins = new THREE.Group(); ruins.name = 'lair-ancient-fragments'; env.group.add(ruins);
  for (const offset of [125, 180, 235]) {
    const a = a0 + THREE.MathUtils.degToRad(offset), [x,z] = P(a, 12.7);
    addDungeonPiece(ruins, offset === 180 ? 'wall_broken' : 'pillar_decorated', x, gy(x,z) + 1.4, z, offset === 180 ? 2.1 : 2.8, -a);
  }

  // ---- the closing fence: the open arc of the ring is walled up on both sides of the gate, so the only way in is the sealed gate ----------------
  for (const sgn of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const a = a0 + sgn * THREE.MathUtils.degToRad(31 + k * 9.2 + (rnd() - 0.5) * 2);
      const [x, z] = P(a, 11.3 + rnd() * 1.1);
      const s = 2.5 + rnd() * 0.9;
      const y = gy(x, z);
      rocks.geo(ico, mix(st.stone, st.obsidian, rnd() * 0.7), x, y + s * 0.42, z, { sx: s * 1.1, sy: s * (0.9 + rnd() * 0.5), sz: s, ry: rnd() * 6.28, rx: (rnd() - 0.5) * 0.4 });
      env.collide(x - s * 0.9, x + s * 0.9, z - s * 0.9, z + s * 0.9, y + s * 1.5, true);
      if (k % 2 === 0) {
        const [x2, z2] = P(a + sgn * 0.05, 9.4 + rnd() * 0.8);
        const h = 2.6 + rnd() * 1.6;
        rocks.cone(0.5 + rnd() * 0.25, h, 5, boneC, x2, gy(x2, z2) + h * 0.42, z2, { rx: (rnd() - 0.5) * 0.25, rz: (rnd() - 0.5) * 0.25, ry: rnd() * 6 });
      }
    }
  }

  // ---- the gate: two leaning tusks and the monster's skull looking down the road ---------------------------------------------------
  const [gx, gz] = P(a0, 10.2);
  const gyv = gy(gx, gz);
  const ry = Math.atan2(-Math.cos(a0), -Math.sin(a0));
  {
    rocks.at(gx, gyv, gz, ry);
    for (const s of [-1, 1]) {
      // (the beasts stand 4.5 - 6 m tall: the gate frames them, it must not dwarf them)
      rocks.cone(1.1, 8.2, 6, boneC, s * 4.1, 3.95, 0, { rz: s * 0.3 });
      rocks.cone(0.6, 3.6, 5, boneC, s * 5.5, 1.6, 0.7, { rz: s * 0.2, rx: 0.18 });
    }
    // skull (snout toward local -z = the village)
    const sy = 7.5;
    rocks.sph(1, boneC, 0, sy, 0, { sx: 1.8, sy: 1.5, sz: 2.15 }, 8, 6);
    rocks.box(1.75, 1.0, 2.7, boneC, 0, sy - 0.5, -2.25, { rx: 0.06 });
    rocks.box(1.5, 0.4, 2.4, mix(boneC, 0x000000, 0.1), 0, sy - 1.4, -2.1, { rx: -0.3 });
    for (let t = 0; t < 5; t++) rocks.cone(0.18, 0.85, 4, 0xf4efe0, -1.0 + t * 0.5, sy - 1.1, -3.45, { rx: Math.PI });
    for (const s of [-1, 1]) {
      rocks.box(0.65, 0.6, 0.6, 0x0b0907, s * 0.78, sy + 0.2, -1.55);
      glow.sph(0.27, glowC, s * 0.78, sy + 0.2, -1.75, {}, 6, 4);
      rocks.cone(0.4, 2.3, 5, boneC, s * 1.6, sy + 1.2, 0.2, { rz: -s * 0.7 }); // horns
    }
    rocks.cyl(0.36, 0.5, 6.5, 6, mix(st.stone, 0x000000, 0.4), 0, 3.1, 0.6);
    rocks.at(0, 0, 0, 0);
  }

  // ---- the hoard's dais at the back of the den (the chest stands on it) ------------------------------------------------------------
  const [chx, chz] = P(a0 + Math.PI, 6.6);
  {
    const cy0 = gy(chx, chz);
    rocks.cyl(2.2, 2.7, 0.5, 10, mix(st.stone, 0x000000, 0.25), chx, cy0 + 0.22, chz);
    rocks.cyl(1.8, 2.1, 0.22, 10, mix(st.stone, st.obsidian, 0.5), chx, cy0 + 0.55, chz);
    glow.tor(2.0, 0.07, glowC, chx, cy0 + 0.7, chz, { rx: Math.PI / 2 }, 28);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const hh = 1.2 + (k % 2) * 0.8;
      rocks.cone(0.22, hh, 5, boneC, chx + Math.cos(a) * 2.9, cy0 + hh * 0.45, chz + Math.sin(a) * 2.9, { rz: (rnd() - 0.5) * 0.2 });
    }
  }

  // ---- bone litter --------------------------------------------------------------------------------------------------------------
  {
    // a giant's ribcage on one flank of the hollow
    const [bx, bz] = P(a0 + 1.55, 6.6);
    const by = gy(bx, bz);
    rocks.at(bx, by, bz, Math.atan2(Math.cos(a0 + 1.55), Math.sin(a0 + 1.55)) + 1.1);
    rocks.box(6.2, 0.4, 0.4, boneC, 0, 0.35, 0);
    for (let i = 0; i < 7; i++) {
      const x = -2.6 + i * 0.88;
      const len = 2.5 - Math.abs(i - 3) * 0.22;
      for (const s of [-1, 1]) {
        rocks.cone(0.16, len * 0.62, 5, boneC, x, 0.9, s * 0.55, { rx: s * 0.55 });
        rocks.cone(0.11, len * 0.5, 5, boneC, x, 1.85, s * 1.05, { rx: -s * 0.25 });
      }
    }
    rocks.at(0, 0, 0, 0);
    // skulls, long bones and broken gear scattered round the hollow
    for (let k = 0; k < 5; k++) {
      const [x, z] = P(rnd() * 6.28, 3.6 + rnd() * 5.6);
      const y = gy(x, z);
      const sr = 0.28 + rnd() * 0.22;
      rocks.sph(sr, boneC, x, y + sr * 0.8, z, { sx: 1, sy: 0.85, sz: 1.15, ry: rnd() * 6 }, 6, 5);
      rocks.box(sr * 0.7, sr * 0.4, sr * 0.8, boneC, x + Math.cos(rnd() * 6) * 0.05, y + sr * 0.25, z + sr * 0.6, { ry: rnd() * 6 });
      rocks.box(sr * 0.35, sr * 0.3, sr * 0.25, 0x0b0907, x + sr * 0.3, y + sr * 0.95, z + sr * 0.7, { ry: rnd() * 6 });
    }
    for (let k = 0; k < 16; k++) {
      const [x, z] = P(rnd() * 6.28, 3 + rnd() * 7);
      const y = gy(x, z);
      const len = 0.9 + rnd() * 1.1;
      rocks.cyl(0.07, 0.09, len, 5, boneC, x, y + 0.1, z, { rx: Math.PI / 2, rz: rnd() * 3.14, ry: rnd() * 3.14 });
    }
    for (let k = 0; k < 5; k++) {
      const [x, z] = P(rnd() * 6.28, 4 + rnd() * 5);
      const y = gy(x, z);
      if (k % 2) rocks.box(0.12, 0.04, 1.4, 0x8a8f98, x, y + 0.12, z, { ry: rnd() * 6, rz: 0.1 });
      else rocks.cyl(0.55, 0.5, 0.06, 9, 0x6a4a2a, x, y + 0.15, z, { rx: (rnd() - 0.5) * 0.5, rz: (rnd() - 0.5) * 0.5 });
    }
  }

  // ---- the look of this den -------------------------------------------------------------------------------------------------------
  if (look === 'ember') {
    for (let k = 0; k < 13; k++) {
      const a = (k / 13) * 6.28 + rnd() * 0.3;
      const r0 = 1.8 + rnd() * 1.2;
      const len = 2.4 + rnd() * 3.2;
      const [x, z] = P(a, r0 + len * 0.5);
      glow.box(0.2, 0.05, len, glowC, x, gy(x, z) + 0.06, z, { ry: Math.atan2(Math.cos(a), Math.sin(a)) });
    }
  } else if (look === 'ice') {
    for (let k = 0; k < 9; k++) {
      const [x, z] = P(rnd() * 6.28, 6 + rnd() * 6);
      const y = gy(x, z);
      for (let j = 0; j < 4; j++) {
        const hh = 1.4 + rnd() * 2.6;
        glow.oct(0.7, mix(glowC, 0xffffff, 0.45), x + (rnd() - 0.5) * 1.1, y + hh * 0.5, z + (rnd() - 0.5) * 1.1, { sx: 0.55, sy: hh, sz: 0.55, ry: rnd() * 3, rz: (rnd() - 0.5) * 0.5, rx: (rnd() - 0.5) * 0.5 });
      }
    }
  } else if (look === 'hive') {
    for (let k = 0; k < 11; k++) {
      const [x, z] = P(rnd() * 6.28, 6 + rnd() * 5.5);
      const y = gy(x, z);
      const r = 0.5 + rnd() * 0.45;
      glow.sph(r, mix(glowC, 0xffffff, 0.2), x, y + r * 1.1, z, { sy: 1.3 }, 7, 6);
      if (rnd() < 0.6) glow.sph(r * 0.7, mix(glowC, 0xffffff, 0.2), x + r * 1.1, y + r * 0.8, z + r * 0.4, { sy: 1.25 }, 7, 6);
      rocks.cone(0.5, 3 + rnd() * 2.2, 5, 0x6b4e2a, x + (rnd() - 0.5) * 2.4, y + 1.4, z + (rnd() - 0.5) * 2.4, { rz: (rnd() - 0.5) * 0.3 });
    }
  } else if (look === 'roots') {
    for (let k = 0; k < 6; k++) {
      const a = a0 + THREE.MathUtils.degToRad(70 + k * 44);
      const [x, z] = P(a, 8.4 + (k % 2) * 1.5);
      const R = 2.6 + rnd() * 2.4;
      rocks.tor(R, 0.5, k % 2 ? 0x5a4026 : 0x4a3524, x, gy(x, z), z, { ry: Math.atan2(Math.cos(a), Math.sin(a)) + (rnd() - 0.5) * 0.6 }, 9);
      glow.sph(0.32, glowC, x + Math.cos(a) * 0.3, gy(x, z) + R * 0.7, z + Math.sin(a) * 0.3, {}, 6, 4);
    }
    for (let k = 0; k < 4; k++) {
      const [x, z] = P(rnd() * 6.28, 5 + rnd() * 5);
      rocks.cyl(1.3, 1.3, 0.3, 10, 0xb6893a, x, gy(x, z) + 0.5, z, { rx: 1.2 + rnd() * 0.3, rz: rnd() });
    }
  } else if (look === 'void') {
    for (let k = 0; k < 15; k++) {
      const [x, z] = P(rnd() * 6.28, 4 + rnd() * 9);
      const hh = 1.2 + rnd() * 2.2;
      glow.oct(0.6, mix(glowC, 0x120a2a, rnd() * 0.6), x, gy(x, z) + 1.8 + rnd() * 5, z, { sx: 0.5, sy: hh, sz: 0.5, rx: (rnd() - 0.5) * 0.9, rz: (rnd() - 0.5) * 0.9, ry: rnd() * 3 });
    }
    glow.tor(6.2, 0.07, glowC, cx, gy(cx, cz) + 0.12, cz, { rx: Math.PI / 2 }, 28);
  } else {
    // bones: skull-poles flank the approach
    for (let k = 0; k < 6; k++) {
      const s = k % 2 ? 1 : -1;
      // (well to the sides of the road: the first meeting is filmed down it)
      const [x, z] = P(a0 + s * (0.46 + 0.07 * Math.floor(k / 2)), 13 + Math.floor(k / 2) * 3.2);
      const y = gy(x, z);
      rocks.cyl(0.08, 0.1, 3.2, 5, 0x4a3524, x, y + 1.6, z);
      rocks.sph(0.3, boneC, x, y + 3.3, z, { sx: 1, sy: 0.85, sz: 1.2 }, 6, 5);
      glow.sph(0.08, glowC, x + 0.1, y + 3.38, z + 0.2, {}, 4, 3);
    }
  }

  // ---- the monster's blighted outskirts: dead trunks, splintered branches and scattered remains ----
  // No new colliders here: the route, sealed gate and boss arena must stay playable.
  // Respect the established approach and interactables when dressing the outer ring.
  const deadTpl = deadTreeTemplate(776, { trunk: 0x302923, branch: 0x43362e });
  const treeMatrices: THREE.Matrix4[] = [];
  const treeTransform = new THREE.Object3D();
  let deadTrees = 0;
  for (let attempt = 0; attempt < 180 && deadTrees < 28; attempt++) {
    const a = rnd() * Math.PI * 2;
    const r = 19 + rnd() * 31;
    const [x, z] = P(a, r);
    if (!env.free(x, z, 2.3)) continue;
    const y = gy(x, z);
    const h = 3.8 + rnd() * 4.5;
    treeTransform.position.set(x, y, z);
    treeTransform.rotation.set(0, rnd() * Math.PI * 2, (rnd() - .5) * .12);
    treeTransform.scale.setScalar(h / deadTpl.h);
    treeTransform.updateMatrix(); treeMatrices.push(treeTransform.matrix.clone());
    if (deadTrees % 3 === 0) {
      rocks.cone(0.7 + rnd() * 0.4, 1.4 + rnd(), 5, 0x27272a, x + 1.2, y + 0.65, z - 0.6, { rz: 0.25, ry: rnd() * 6 });
      rocks.cyl(0.08, 0.12, 1.5, 5, boneC, x - 0.8, y + 0.12, z + 0.8, { rx: Math.PI / 2, ry: rnd() * 6 });
    }
    deadTrees++;
  }
  if (deadTpl.solid && treeMatrices.length) {
    const trees = new THREE.InstancedMesh(deadTpl.solid, env.mats.solid, treeMatrices.length);
    trees.name = 'lair-dead-trees';
    treeMatrices.forEach((matrix, i) => trees.setMatrixAt(i, matrix));
    trees.instanceMatrix.needsUpdate = true; trees.castShadow = true; trees.receiveShadow = true;
    trees.computeBoundingSphere(); env.group.add(trees);
    replaceNatureVisual(trees, 'CommonTree_Dead_1', deadTpl.h);
  }
  // Bleached ribs and black, broken shards frame the seal without blocking its opening.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const [x, z] = P(a0 + side * (0.52 + i * 0.16), 15 + i * 2.2);
      const y = gy(x, z), h = 3.2 + i * 0.7;
      rocks.cone(0.48, h, 5, mix(boneC, 0x352b28, 0.35), x, y + h * 0.46, z, { rz: side * 0.3, rx: -0.16 });
      rocks.cone(0.62, h * 0.75, 5, 0x211e20, x + side * 1.2, y + h * 0.32, z + 0.6, { rz: -side * 0.24 });
    }
  }

  // ---- meshes ----------------------------------------------------------------------------------------------------------------------
  const ground = gy(cx, cz);
  const solid = rocks.mesh(env.mats.solid, true, true);
  if (solid) {
    solid.name = 'lair-stone-and-blight';
    env.group.add(solid);
    env.occlude(solid);
  }
  const lit = glow.mesh(env.mats.glow, false, false);
  if (lit) env.group.add(lit);
  rocks.dispose();
  glow.dispose();

  // the trampled, stained hollow follows the ground
  const ring = new THREE.RingGeometry(0.01, 11.5, 34, 6);
  ring.rotateX(-Math.PI / 2);
  const pos = ring.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, gy(cx + pos.getX(i), cz + pos.getZ(i)) + 0.1);
  ring.computeVertexNormals();
  const stain = new THREE.Mesh(
    ring,
    new THREE.MeshBasicMaterial({
      color: look === 'ice' ? 0x6f8ca0 : look === 'void' ? 0x0d0820 : 0x120e0c,
      alphaMap: stainTexture(),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    })
  );
  stain.position.set(cx, 0, cz);
  stain.renderOrder = 1;
  stain.receiveShadow = false;
  env.group.add(stain);

  // Thin drifting ground haze stays local to the lair rather than darkening the entire island.
  const mistMaterial = new THREE.SpriteMaterial({ map: stainTexture(), color: 0x79747c, transparent: true, opacity: 0.13, depthWrite: false });
  const wisps: { sprite: THREE.Sprite; x: number; z: number; phase: number }[] = [];
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI * 2 / 8 + 0.3;
    const [x, z] = P(a, 18 + (i % 3) * 8);
    const sprite = new THREE.Sprite(mistMaterial);
    sprite.name = 'lair-mist';
    sprite.position.set(x, gy(x, z) + 1.7, z);
    sprite.scale.set(11 + (i % 3) * 2, 3.8, 1);
    env.group.add(sprite);
    wisps.push({ sprite, x, z, phase: i * 1.7 });
  }
  env.animators.push((t) => {
    for (const w of wisps) {
      w.sprite.position.x = w.x + Math.sin(t * 0.14 + w.phase) * 2;
      w.sprite.position.z = w.z + Math.cos(t * 0.11 + w.phase) * 1.4;
    }
  });

  if (look === 'ember') for (const [dx, dz] of [[-3, 2], [4, -2]]) env.smoke(new THREE.Vector3(cx + dx, ground + 0.4, cz + dz));
  env.light(cx, ground + 2.4, cz, glowC, 1.6, 26, 'fire');
  return { x: cx, z: cz, r: 17, gate: { x: gx, y: gyv, z: gz, ry }, chest: { x: chx, z: chz }, a0 };
}
