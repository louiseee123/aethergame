import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';

const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
after(() => vite.close());
const { GroundCover } = await vite.ssrLoadModule('/src/world/islands/GroundCover.ts');

function environment(island, options = {}) {
  return {
    group: new THREE.Group(), island, timeU: { value: 0 },
    terrain: { waterLevel: options.waterLevel ?? null },
    h: options.h ?? (() => 1), slope: options.slope ?? (() => 0),
    free: options.free ?? (() => true),
  };
}
function matrices(mesh) {
  return Array.from(mesh.instanceMatrix.array.slice(0, mesh.count * 16));
}

test('every island gets bounded, deterministic foreground cover without colliders', () => {
  for (let island = 0; island < 10; island++) {
    const env = environment(island), cover = new GroundCover(env);
    const mesh = env.group.getObjectByName('biome-ground-cover');
    cover.update(new THREE.Vector3(90, 0, 90));
    assert.ok(mesh.count > 0 && mesh.count <= 625, `island ${island}`);
    const first = matrices(mesh);
    cover.update(new THREE.Vector3(91, 0, 91));
    cover.update(new THREE.Vector3(130, 0, 90));
    cover.update(new THREE.Vector3(90, 0, 90));
    assert.deepEqual(matrices(mesh), first, `island ${island} returns to the same patches`);
    assert.equal(mesh.castShadow, false);
    assert.equal(env.group.children.length, 1);
    mesh.geometry.dispose(); mesh.material.dispose();
  }
});

test('cover respects exclusion zones, steep ground and water', () => {
  for (const options of [
    { free: () => false }, { slope: () => .56 }, { waterLevel: 1, h: () => 1.2 },
  ]) {
    const env = environment(0, options), cover = new GroundCover(env);
    cover.update(new THREE.Vector3(100, 0, 100));
    const mesh = env.group.getObjectByName('biome-ground-cover');
    assert.equal(mesh.count, 0);
    mesh.geometry.dispose(); mesh.material.dispose();
  }
});

test('real biome exclusion rules keep cover out of the road and blighted lair', async () => {
  const { makeFree } = await vite.ssrLoadModule('/src/world/islands/Biomes.ts');
  const { roadDistance } = await vite.ssrLoadModule('/src/world/islands/Terrain.ts');
  const { DEN_X, DEN_Z } = await vite.ssrLoadModule('/src/data/worldLayout.ts');
  const env = environment(0, { free: makeFree([{ x: DEN_X, z: DEN_Z, r: 52 }], []) });
  const cover = new GroundCover(env), mesh = env.group.getObjectByName('biome-ground-cover');
  for (const focus of [new THREE.Vector3(0, 0, -50), new THREE.Vector3(DEN_X - 45, 0, DEN_Z)]) {
    cover.update(focus);
    const matrix = new THREE.Matrix4(), position = new THREE.Vector3();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix); position.setFromMatrixPosition(matrix);
      assert.ok(roadDistance(position.x, position.z) >= 5.65 - 1e-5);
      assert.ok(Math.hypot(position.x - DEN_X, position.z - DEN_Z) >= 52.15 - 1e-5);
    }
  }
  mesh.dispose(); mesh.geometry.dispose(); mesh.material.dispose();
});
