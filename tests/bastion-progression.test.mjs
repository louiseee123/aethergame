import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';
const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
after(() => vite.close());
const { WorldEnvironment } = await vite.ssrLoadModule('/src/world/WorldEnvironment.ts');
const { BASTION, BASTION_GUARDIANS, BASTION_PATROLS, BASTION_ROUTES, bastionProgress, WORLD_BOUND, WORLD_SIZE } = await vite.ssrLoadModule('/src/data/worldLayout.ts');
const { ISLANDS_DB } = await vite.ssrLoadModule('/src/data/islands.ts');
const { Game } = await vite.ssrLoadModule('/src/Game.ts');
const context = new Proxy({ createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }) }, {
  get: (target, key) => target[key] ?? (() => {}), set: (target, key, value) => { target[key] = value; return true; },
});
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => context }) };
globalThis.window = { matchMedia: () => ({ matches: false }), innerHeight: 720, devicePixelRatio: 1 };

test('both wardkeepers and level 3 are required, scoped per island; completed legacy bosses stay open', () => {
  const defeated = new Set();
  assert.equal(bastionProgress(0, 1, defeated).open, false);
  defeated.add(`isl_0_${BASTION_GUARDIANS[0].id}`);
  assert.equal(bastionProgress(0, 30, defeated).open, false);
  defeated.add(`isl_0_${BASTION_GUARDIANS[1].id}`);
  assert.equal(bastionProgress(0, 1, defeated).open, false);
  assert.equal(bastionProgress(0, 3, defeated).open, true);
  assert.equal(bastionProgress(1, 30, defeated).open, false);
  defeated.add('isl_1_enemy_boss_vane'); assert.equal(bastionProgress(1, 1, defeated).open, true);
});

test('the compass points to a remaining guardian before the sovereign', () => {
  const fake = { currentIslandIndex:0, inventory:{getCount:()=>0}, isLairOpen:()=>false, monstersSlain:new Set(),
    stats:{level:1}, globalDefeatedEnemyIds:new Set(), player:{position:new THREE.Vector3(-90,0,-130)} };
  const first = Game.prototype.objective.call(fake);
  assert.equal(first.x, BASTION_GUARDIANS[0].x);
  fake.globalDefeatedEnemyIds.add(`isl_0_${BASTION_GUARDIANS[0].id}`);
  const second = Game.prototype.objective.call(fake);
  assert.equal(second.x, BASTION_GUARDIANS[1].x);
  fake.globalDefeatedEnemyIds.add(`isl_0_${BASTION_GUARDIANS[1].id}`); fake.stats.level=3;
  assert.equal(Game.prototype.objective.call(fake).z, BASTION.z);
});

test('every island has a sealed perimeter, accessible wardkeepers and a clear unlocked approach', () => {
  assert.ok(WORLD_SIZE > 520 && WORLD_BOUND > 252 && BASTION.z < -180);
  const world = new WorldEnvironment(new THREE.Scene());
  for (const island of ISLANDS_DB) {
    if (island.index) world.rebuildForIsland(island.index);
    const gate = world.group.getObjectByName('bastion-sealed-portcullis'); assert.ok(gate?.visible);
    // Try a dash from outside through each side. The fortress cannot be flanked.
    for (const [x,z,dx,dz] of [[0,BASTION.entranceZ+8,0,-12],[-42,BASTION.z,12,0],[42,BASTION.z,-12,0],[0,BASTION.backZ-8,0,12]]) {
      const p = new THREE.Vector3(x,world.getTerrainHeight(x,z),z);
      assert.equal(world.moveWithCollision(p,dx,dz,.55),true,`unblocked perimeter island ${island.index}`);
      assert.ok(!(Math.abs(p.x)<BASTION.halfWidth-2 && p.z < BASTION.entranceZ-2 && p.z > BASTION.backZ+2), `flanked on island ${island.index}`);
    }
    for (const route of BASTION_ROUTES) for(let i=0;i<route.length-1;i++) {
      const [ax,az]=route[i], [bx,bz]=route[i+1], steps=Math.ceil(Math.hypot(bx-ax,bz-az)/3);
      let previous;
      for(let k=0;k<=steps;k++) {
        const t=k/steps, x=ax+(bx-ax)*t, z=az+(bz-az)*t;
        const p=new THREE.Vector3(x,world.getTerrainHeight(x,z),z);
        assert.equal(world.resolveHorizontalCollision(p,.5),false,`route blocked island ${island.index} at ${x.toFixed(1)},${z.toFixed(1)}`);
        assert.ok(world.terrain.waterLevel === null || p.y > world.terrain.waterLevel+.15, `wet route island ${island.index}`);
        if(previous !== undefined) assert.ok(Math.abs(p.y-previous) < Math.hypot(bx-ax,bz-az)/steps*.65, `steep route island ${island.index} at ${x.toFixed(1)},${z.toFixed(1)}`);
        previous=p.y;
      }
    }
    for(const g of BASTION_GUARDIANS) for(const [x,z] of [[g.x,g.z],[g.x+3,g.z+2]]) {
      const p = new THREE.Vector3(x,world.getTerrainHeight(x,z),z);
      assert.equal(world.resolveHorizontalCollision(p,.55),false,`guardian blocked island ${island.index} ${g.name}`);
      assert.ok(world.terrain.waterLevel === null || p.y > world.terrain.waterLevel+.15);
    }
    for(const g of BASTION_PATROLS) for(const [x,z] of [[g.x,g.z],[g.x+3,g.z+1]]) {
      const p = new THREE.Vector3(x,world.getTerrainHeight(x,z),z);
      assert.equal(world.resolveHorizontalCollision(p,.55),false,`patrol blocked island ${island.index}`);
    }
    world.setBastionOpen(true); assert.equal(gate.visible,false);
    const p = new THREE.Vector3(0,world.getTerrainHeight(0,BASTION.entranceZ+6),BASTION.entranceZ+6);
    world.moveWithCollision(p,0,-12,.55);
    assert.ok(p.z < BASTION.entranceZ-3, `open gate inaccessible island ${island.index}`);
    world.setBastionOpen(false); assert.equal(gate.visible,true);
  }
});
