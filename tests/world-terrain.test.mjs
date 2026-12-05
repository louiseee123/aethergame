import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
after(() => vite.close());
const { WorldEnvironment } = await vite.ssrLoadModule('/src/world/WorldEnvironment.ts');
const { COLOSSEUM } = await vite.ssrLoadModule('/src/data/worldLayout.ts');
const { ISLANDS_DB } = await vite.ssrLoadModule('/src/data/islands.ts');
const { makeFree } = await vite.ssrLoadModule('/src/world/islands/Biomes.ts');

const context = new Proxy({ createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }) }, {
  get: (target, key) => target[key] ?? (() => {}),
  set: (target, key, value) => { target[key] = value; return true; },
});
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => context }) };
globalThis.window = { matchMedia: () => ({ matches: false }), innerHeight: 720, devicePixelRatio: 1 };

test('arena is outside town, its floor is walkable and spawns stay grounded on every island', () => {
  const world = new WorldEnvironment(new THREE.Scene());
  assert.ok(Math.hypot(COLOSSEUM.x, COLOSSEUM.z) > 55);
  for (const island of ISLANDS_DB) {
    if (island.index) world.rebuildForIsland(island.index);
    const { x, z, floorHeight, floorRadius } = COLOSSEUM;
    const arena = world.interactables.find(i => i.type === 'colosseum_gauntlet');
    assert.equal(arena.position.x, x); assert.equal(arena.position.z, z);
    const level = world.terrain.height(x, z) + floorHeight;
    for (const [dx, dz] of [[0, 0], [1.5, 0], [2, 0], [-floorRadius + .2, 0]]) {
      assert.ok(Math.abs(world.getTerrainHeight(x + dx, z + dz) - level) < 1e-6, `floor on island ${island.index}`);
    }
    assert.equal(world.getTerrainHeight(x - floorRadius - 1, z), world.terrain.height(x - floorRadius - 1, z));
    const p = new THREE.Vector3(x + 10, level, z);
    assert.equal(world.moveWithCollision(p, -8, 0, .55), false, `entrance on island ${island.index}`);
    assert.ok(Math.abs(p.x - (x + 2)) < 1e-6);
    assert.equal(makeFree([], [])(x, z, 1), false);
  }
});

test('new lake has a bowl and stable liquid-water sites only where water is rendered', () => {
  const world = new WorldEnvironment(new THREE.Scene());
  const wet = new Set([0, 1, 5, 6, 8, 9]);
  for (const island of ISLANDS_DB) {
    if (island.index) world.rebuildForIsland(island.index); else world.rebuildForIsland(0);
    const sites = world.getFishableWaterSites();
    if (!wet.has(island.index)) { assert.equal(sites.length, 0); continue; }
    const lake = sites.find(l => l.x === 65 && l.z === -105);
    assert.ok(lake, `highland lake on island ${island.index}`);
    assert.ok(lake.waterId && Number.isFinite(lake.level));
    assert.ok(world.terrain.height(lake.x, lake.z) < lake.level - .5);
    assert.ok(world.terrain.height(lake.x + lake.r, lake.z) > lake.level - .3);
    assert.equal(new Set(sites.map(l => l.waterId)).size, sites.length);
    for (const obs of world.obstacles) {
      const dx = Math.max(obs.minX - lake.x, 0, lake.x - obs.maxX);
      const dz = Math.max(obs.minZ - lake.z, 0, lake.z - obs.maxZ);
      assert.ok(Math.hypot(dx, dz) >= lake.r, `obstacle in new lake island ${island.index}`);
    }
  }
});
