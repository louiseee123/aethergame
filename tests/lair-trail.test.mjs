import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
after(() => vite.close());
const { WorldEnvironment } = await vite.ssrLoadModule('/src/world/WorldEnvironment.ts');
const { makeTerrain } = await vite.ssrLoadModule('/src/world/islands/Terrain.ts');
const { LAIR_PATH, WORLD_SIZE } = await vite.ssrLoadModule('/src/data/worldLayout.ts');
const { LAIR_TRAIL_LENGTH, WARNING_DISTANCES, sampleLairTrail, visibleGround } = await vite.ssrLoadModule('/src/world/islands/Trail.ts');
const { ISLANDS_DB } = await vite.ssrLoadModule('/src/data/islands.ts');
const context = new Proxy({ createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }) }, {
  get: (target, key) => target[key] ?? (() => {}), set: (target, key, value) => { target[key] = value; return true; },
});
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => context }) };
globalThis.window = { matchMedia: () => ({ matches: false }), innerHeight: 720, devicePixelRatio: 1 };

test('trail follows the authored route and the visible height matches the actual terrain triangles', () => {
  let distance = 0;
  for (let i = 0; i < LAIR_PATH.length; i++) {
    if (i) distance += Math.hypot(LAIR_PATH[i][0] - LAIR_PATH[i - 1][0], LAIR_PATH[i][1] - LAIR_PATH[i - 1][1]);
    const p = sampleLairTrail(distance);
    assert.ok(Math.hypot(p.x - LAIR_PATH[i][0], p.z - LAIR_PATH[i][1]) < 1e-8);
  }
  for (const island of [ISLANDS_DB[0], ISLANDS_DB[2], ISLANDS_DB[5]]) {
    const t = makeTerrain(island.index, island.palette);
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, t.segs, t.segs); geo.rotateX(-Math.PI / 2);
    const v = geo.attributes.position;
    for (let i = 0; i < v.count; i++) v.setY(i, t.height(v.getX(i), v.getZ(i)));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); mesh.updateMatrixWorld();
    const ray = new THREE.Raycaster();
    for (const [x,z] of [[24.3,-37.4], [110.7, 43.2], [155.4, 128.1]]) {
      ray.set(new THREE.Vector3(x, 100, z), new THREE.Vector3(0, -1, 0));
      const hit = ray.intersectObject(mesh)[0]; assert.ok(hit);
      assert.ok(Math.abs(hit.point.y - visibleGround(t,x,z)) < 1e-5, `mesh alignment island ${island.index}`);
    }
    geo.dispose(); mesh.material.dispose();
  }
});

test('warning signs, stones and forward markers are present, clear and lead to the gate on all islands', () => {
  const world = new WorldEnvironment(new THREE.Scene());
  for (const island of ISLANDS_DB) {
    if (island.index) world.rebuildForIsland(island.index);
    const trail = world.group.getObjectByName('frontier-trail'); assert.ok(trail);
    const stones = trail.getObjectByName('worn-road-stones'), arrows = trail.getObjectByName('lair-direction-arrows');
    assert.ok(stones.count > 400); assert.ok(arrows.count > 15);
    const signs = trail.children.filter(c => c.name === 'lair-warning-sign');
    assert.equal(signs.length, WARNING_DISTANCES.length, `missing sign on island ${island.index}`);
    assert.ok(signs[0].userData.distance >= 58, 'warnings start away from the village');
    assert.ok(LAIR_TRAIL_LENGTH - signs.at(-1).userData.distance < 10);
    for (let i = 0; i < signs.length; i++) {
      const sign = signs[i]; const { x, z } = sign.position;
      const p = sampleLairTrail(sign.userData.distance);
      assert.ok(Math.hypot(x - p.x, z - p.z) < 7);
      assert.ok(Math.abs(sign.userData.direction[0] - p.dx) < 1e-8 && Math.abs(sign.userData.direction[1] - p.dz) < 1e-8);
      assert.ok(i === 0 || sign.userData.distance - signs[i-1].userData.distance <= 30);
      for (const o of world.obstacles) assert.ok(!(x > o.minX - 1.2 && x < o.maxX + 1.2 && z > o.minZ - 1.2 && z < o.maxZ + 1.2), `sign in obstacle on island ${island.index}`);
    }
    // The marked centreline remains physically traversable until the sealed entrance.
    for (let d = 0; d < LAIR_TRAIL_LENGTH - 1; d += 2) {
      const p = sampleLairTrail(d);
      assert.equal(world.resolveHorizontalCollision(new THREE.Vector3(p.x, world.getTerrainHeight(p.x, p.z), p.z), .55), false, `blocked route island ${island.index} at ${d}`);
    }
  }
});
