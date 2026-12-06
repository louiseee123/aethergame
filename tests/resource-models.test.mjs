import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';
const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
after(() => vite.close());
const { bush } = await vite.ssrLoadModule('/src/world/islands/Props.ts');
const { scatter, makeBiomeMats } = await vite.ssrLoadModule('/src/world/islands/Biomes.ts');
const { rng } = await vite.ssrLoadModule('/src/world/islands/Batch.ts');
const { CampfireModel, createCrystalVein } = await vite.ssrLoadModule('/src/world/islands/ResourceModels.ts');
const { WorldEnvironment } = await vite.ssrLoadModule('/src/world/WorldEnvironment.ts');
const context = new Proxy({ createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }) }, {
  get: (target, key) => target[key] ?? (() => {}), set: (target, key, value) => { target[key] = value; return true; },
});
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => context }) };
globalThis.window = { matchMedia: () => ({ matches: false }), innerHeight: 720, devicePixelRatio: 1 };

test('bushes have deterministic detailed leaves and berry clusters and remain walk-through', () => {
  const a = bush(51, { a: 0x56a042, b: 0x3f7d3a, dots: 0xf43f5e });
  const b = bush(51, { a: 0x56a042, b: 0x3f7d3a, dots: 0xf43f5e });
  assert.equal(a.r, 0); assert.ok(a.solid.getAttribute('position').count > 2000); assert.ok(a.glow);
  for (const part of ['solid', 'glow']) for (const key of ['position', 'normal', 'color']) {
    const attr = a[part].getAttribute(key);
    assert.ok(Array.from(attr.array).every(Number.isFinite));
    assert.deepEqual(attr.array, b[part].getAttribute(key).array);
  }
  a.solid.dispose(); a.glow.dispose(); b.solid.dispose(); b.glow.dispose();
});

test('solid and glowing halves of instanced scenery use the same transforms', () => {
  const tpl = bush(52, { a: 0x56a042, b: 0x3f7d3a, dots: 0xf43f5e });
  const group = new THREE.Group();
  const env = { group, free: () => true, h: () => 0, slope: () => 0, mats: makeBiomeMats({value:0},{value:0}), collide() {}, occlude() {} };
  const meshes = scatter(env, rng(123), tpl, { n: 10, sway: .4 });
  assert.equal(meshes.length, 2); assert.equal(meshes[0].count, meshes[1].count);
  assert.equal(meshes[1].material.customProgramCacheKey(), 'glowSway0.4');
  for (let i = 0; i < meshes[0].count; i++) {
    const a = new THREE.Matrix4(), b = new THREE.Matrix4(); meshes[0].getMatrixAt(i, a); meshes[1].getMatrixAt(i, b);
    assert.deepEqual(a.elements, b.elements);
  }
});

test('ore has faceted crystals and a rocky base; campfires animate flames and sparks but pause at zero delta', () => {
  const ore = createCrystalVein(0x667066, 0x38d7e9, 123);
  for (const name of ['ore-rock', 'ore-crystals', 'ore-glints']) assert.ok(ore.getObjectByName(name));
  const crystal = ore.getObjectByName('ore-crystals'); crystal.geometry.computeBoundingBox();
  assert.ok(crystal.geometry.boundingBox.max.y > 1.4);
  assert.ok(crystal.geometry.getAttribute('position').count > 300);
  const fire = new CampfireModel(91);
  assert.ok(fire.group.getObjectByName('campfire-stones-and-logs'));
  const flames = fire.group.getObjectsByProperty('name', 'campfire-flame'); assert.equal(flames.length, 6);
  const sparks = fire.group.getObjectByName('campfire-sparks'); assert.equal(sparks.geometry.attributes.position.count, 18);
  const initial = Array.from(sparks.geometry.attributes.position.array), height = flames[0].scale.y;
  fire.update(.25); assert.notDeepEqual(Array.from(sparks.geometry.attributes.position.array), initial); assert.notEqual(flames[0].scale.y, height);
  const held = Array.from(sparks.geometry.attributes.position.array), heldHeight = flames[0].scale.y;
  fire.update(0); assert.deepEqual(Array.from(sparks.geometry.attributes.position.array), held); assert.equal(flames[0].scale.y, heldHeight);
});

test('ore and rest fires retain interactions and smoke follows raised bog campfires on rebuild', () => {
  const world = new WorldEnvironment(new THREE.Scene());
  for (const island of [0, 4]) {
    if (island) world.rebuildForIsland(island);
    const veins = world.interactables.filter(i => i.type === 'aether_vein');
    const fires = world.interactables.filter(i => i.type === 'campfire');
    assert.equal(veins.length, 5); assert.equal(fires.length, 2);
    assert.ok(veins.every(v => v.lootItemId === 'aether_shard' && v.lootSecondaryItemId === 'aether_gear' && v.radius === 2.9 && v.meshGroup.getObjectByName('ore-crystals')));
    assert.ok(fires.every(f => f.radius === 3.3 && f.promptText.includes('Rest') && f.meshGroup.getObjectByName('campfire-sparks')));
    const smoke = world.group.children.find(o => o.type === 'Points' && o.material?.uniforms?.uColor);
    const positions = smoke.geometry.attributes.position;
    for (const fire of fires) {
      let found = false;
      for (let i = 0; i < positions.count; i++) if (Math.abs(positions.getX(i) - fire.position.x) < .001 && Math.abs(positions.getY(i) - fire.position.y - 1.2) < .001 && Math.abs(positions.getZ(i) - fire.position.z) < .001) found = true;
      assert.ok(found, `campfire smoke on island ${island}`);
    }
    const vein = veins[0]; world.playInteractableAnimation(vein); world.update(.3);
    assert.ok(vein.meshGroup.scale.x < 1.2, 'mining still animates the whole model');
  }
});
