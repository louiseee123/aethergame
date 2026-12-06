import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';
const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
after(() => vite.close());
const { WorldEnvironment } = await vite.ssrLoadModule('/src/world/WorldEnvironment.ts');
const { WAYGATES, ASCENSION_GATE, BASTION } = await vite.ssrLoadModule('/src/data/worldLayout.ts');
const { UIManager } = await vite.ssrLoadModule('/src/systems/UIManager.ts');
const { ISLANDS_DB } = await vite.ssrLoadModule('/src/data/islands.ts');
const { BarrelBreak } = await vite.ssrLoadModule('/src/world/islands/BarrelBreak.ts');
const context = new Proxy({ createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }) }, {
  get: (target, key) => target[key] ?? (() => {}), set: (target, key, value) => { target[key] = value; return true; },
});
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => context }) };
globalThis.window = { matchMedia: () => ({ matches: false }), innerHeight: 720, devicePixelRatio: 1 };

test('barrel staves and hoop pieces fly apart, fade and clean up, freezing when paused', () => {
  const b = new BarrelBreak(new THREE.Vector3(2, 4, 6), .5, 32), scene = new THREE.Group(); scene.add(b.group);
  assert.ok(b.group.children.length >= 20);
  const first = b.group.children[0], origin = first.position.clone(); b.update(0);
  assert.ok(first.position.equals(origin)); b.update(.25);
  assert.ok(first.position.distanceTo(origin) > .3); const mid = first.position.clone(); b.update(0); assert.ok(first.position.equals(mid));
  b.update(.9); assert.ok(first.material.opacity < 1 && first.material.opacity > 0);
  assert.equal(b.update(1), true); assert.equal(first.material.opacity, 0); b.dispose(); assert.equal(b.group.parent, null);
});

test('travel menu and portal positions agree, and all landings and the bastion approach stay clear', () => {
  const menu = UIManager.prototype.waygateList.call({});
  assert.deepEqual(menu, WAYGATES.map(g => ({ name: g.name, x: g.spawnX, z: g.spawnZ })));
  assert.ok(WAYGATES.filter(g => Math.hypot(g.x, g.z) > 100).length >= 5);
  const world = new WorldEnvironment(new THREE.Scene());
  for (const island of ISLANDS_DB) {
    if (island.index) world.rebuildForIsland(island.index);
    assert.ok(world.group.getObjectByName('sovereign-ruined-bastion'));
    for (const g of WAYGATES) {
      const portal = world.interactables.find(o => o.id === g.id);
      assert.ok(portal); assert.equal(portal.position.x, g.x); assert.equal(portal.position.z, g.z);
      const p = new THREE.Vector3(g.spawnX, world.getTerrainHeight(g.spawnX, g.spawnZ), g.spawnZ);
      assert.equal(world.resolveHorizontalCollision(p, .55), false, `spawn in obstacle: ${g.id} island ${island.index}`);
      assert.ok(Math.hypot(g.x - g.spawnX, g.z - g.spawnZ) < portal.radius);
      assert.ok(world.terrain.waterLevel === null || p.y > world.terrain.waterLevel + .15, `wet: ${g.id} island ${island.index}`);
      if (g.frontier) assert.ok(Math.abs(world.getTerrainHeight(g.x,g.z) - p.y) < .05, `unlevel portal: ${g.id} island ${island.index}`);
    }
    const gate = world.interactables.find(i => i.id === 'astral_nexus_citadel');
    assert.equal(gate.position.x, ASCENSION_GATE.x); assert.equal(gate.position.z, ASCENSION_GATE.z);
    assert.ok(Math.hypot(gate.position.x, gate.position.z + 92) > 30);
    const near = new THREE.Vector3(gate.position.x, gate.position.y, gate.position.z);
    assert.equal(world.resolveHorizontalCollision(near, .55), false, `realm gate blocked island ${island.index}`);
    world.setBastionOpen(true);
    for (let z = BASTION.entranceZ + 5; z >= BASTION.z - 5; z -= 1) {
      const p = new THREE.Vector3(0, world.getTerrainHeight(0, z), z);
      assert.equal(world.resolveHorizontalCollision(p, .55), false, `boss approach blocked island ${island.index} at z ${z}`);
    }
  }
});

test('crates are replaced with debris once and disappear without changing the ore shatter', () => {
  const world = new WorldEnvironment(new THREE.Scene());
  const crate = world.interactables.find(i => i.type === 'crate');
  const ore = world.interactables.find(i => i.type === 'aether_vein');
  world.playInteractableAnimation(crate);
  assert.equal(crate.meshGroup.visible, false);
  assert.equal(world.group.getObjectsByProperty('name','barrel-break-debris').length, 1);
  world.playInteractableAnimation(crate); assert.equal(world.group.getObjectsByProperty('name','barrel-break-debris').length, 1);
  world.playInteractableAnimation(ore); world.update(.26);
  assert.notEqual(ore.meshGroup.scale.x, 1, 'ore still uses its separate mining animation');
  world.update(2); assert.equal(world.group.getObjectsByProperty('name','barrel-break-debris').length, 0);
  assert.equal(crate.meshGroup.visible, false);
});
