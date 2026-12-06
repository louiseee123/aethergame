import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';

const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
after(() => vite.close());
const { TitleAttract } = await vite.ssrLoadModule('/src/world/TitleAttract.ts');

function fixture(reduced) {
  globalThis.window = { matchMedia: () => ({ matches: reduced }) };
  const rig = { root: new THREE.Object3D(), updateLocomotion: (...args) => { rig.speed = args[1]; } };
  const camera = new THREE.PerspectiveCamera();
  const world = { getTerrainHeight: () => 3 };
  return { attract: new TitleAttract(), rig, camera, world };
}

test('title flythrough moves the visual hero and camera over the real terrain', () => {
  const { attract, rig, camera, world } = fixture(false);
  attract.update(0, camera, rig, world, 'melee');
  const before = rig.root.position.clone(), cameraBefore = camera.position.clone();
  for (let i = 0; i < 80; i++) attract.update(.05, camera, rig, world, 'melee');
  assert.equal(rig.root.position.y, 3);
  assert.ok(rig.root.position.distanceTo(before) > 1);
  assert.ok(camera.position.distanceTo(cameraBefore) > 1);
  assert.ok(rig.speed > 0);
});

test('the background visibly pans within the first four seconds on desktop and portrait', () => {
  for (const [aspect, fov, minShift] of [[16 / 9, 58, .18], [390 / 844, 66, .5]]) {
    const { attract, rig, camera, world } = fixture(false);
    camera.aspect = aspect; camera.fov = fov; camera.updateProjectionMatrix();
    attract.update(0, camera, rig, world, 'melee');
    const landmark = new THREE.Vector3(0, 4, -60);
    const start = landmark.clone().project(camera);
    for (let i = 0; i < 80; i++) attract.update(.05, camera, rig, world, 'melee');
    const end = landmark.clone().project(camera);
    assert.ok(Math.abs(end.x - start.x) > minShift, `background sweep at aspect ${aspect}`);
  }
});

test('reduced motion keeps the title camera and hero still', () => {
  const { attract, rig, camera, world } = fixture(true);
  attract.update(0, camera, rig, world, 'melee');
  const before = rig.root.position.clone(), cameraBefore = camera.position.clone();
  attract.update(10, camera, rig, world, 'melee');
  assert.deepEqual(rig.root.position.toArray(), before.toArray());
  assert.deepEqual(camera.position.toArray(), cameraBefore.toArray());
  assert.equal(rig.speed, 0);
});

test('portrait framing keeps the live hero above the menu', () => {
  const { attract, rig, camera, world } = fixture(false);
  camera.aspect = 320 / 700;
  camera.updateProjectionMatrix();
  attract.update(0, camera, rig, world, 'melee');
  const center = rig.root.position.clone().add(new THREE.Vector3(0, 1, 0)).project(camera);
  const feet = rig.root.position.clone().project(camera);
  assert.ok(center.y > 0.4 && feet.y > 0.25, `hero should remain above the menu: ${center.y}, ${feet.y}`);
});

test('cinematic sweep keeps the hero framed and clear of village occluders over time', async () => {
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({
    createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }),
    fillRect() {}, strokeRect() {}, fillText() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, stroke() {}, fill() {}, arc() {},
    set fillStyle(_value) {},
  }) }) };
  globalThis.window = { matchMedia: () => ({ matches: false }), innerHeight: 720, devicePixelRatio: 1 };
  const { WorldEnvironment } = await vite.ssrLoadModule('/src/world/WorldEnvironment.ts');
  const scene = new THREE.Scene(), world = new WorldEnvironment(scene);
  const ships = world.group.getObjectsByProperty('name', 'clockwork-airship');
  assert.equal(ships.length, 2);
  for (const ship of ships) {
    assert.equal(ship.getObjectByName('airship-gondola')?.geometry.type, 'ExtrudeGeometry');
    assert.ok(ship.children.length >= 25, 'gondola, cabin, railings and rigging remain attached');
  }
  scene.updateMatrixWorld(true);
  world.update(.016, new THREE.Vector3(0, 0, -18));
  assert.ok(world.npcs.some(n => n.root.visible), 'the title focus keeps nearby townsfolk visible');
  world.update(.016, undefined);
  assert.ok(world.npcs.every(n => !n.root.visible), 'unfocused creator view can cull townsfolk');
  const lamps = [];
  for (const x of [-4.6, 4.6]) for (const z of [-4, -14, -26]) {
    const y = world.getTerrainHeight(x, z);
    lamps.push(new THREE.Box3(new THREE.Vector3(x - .4, y, z - .4), new THREE.Vector3(x + .4, y + 3.6, z + .4)));
  }
  for (const [aspect, fov] of [[16 / 9, 58], [320 / 700, 66]]) {
    const attract = new TitleAttract(), rig = { root: new THREE.Object3D(), updateLocomotion() {} };
    const camera = new THREE.PerspectiveCamera(fov, aspect, .1, 360);
    camera.updateProjectionMatrix();
    const ray = new THREE.Raycaster();
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < 2800; i++) {
      attract.update(.25, camera, rig, world, 'melee');
      const subject = rig.root.position.clone().add(new THREE.Vector3(0, 1.1, 0));
      const direction = subject.clone().sub(camera.position);
      ray.set(camera.position, direction.clone().normalize()); ray.far = direction.length() - .25;
      assert.equal(ray.intersectObjects(world.occluderMeshes, false).length, 0, `occluded at ${i * .25}s`);
      for (const lamp of lamps) {
        const hit = ray.ray.intersectBox(lamp, new THREE.Vector3());
        assert.ok(!hit || hit.distanceTo(camera.position) >= ray.far, `roadside lamp blocks the hero at ${i * .25}s`);
      }
      const projected = subject.project(camera);
      if (aspect < 1) assert.ok(rig.root.position.clone().project(camera).y > .25, 'feet above portrait menu');
      else assert.ok(projected.x > .2 && projected.x < .48, 'hero remains to the right of desktop menu');
      const lateral = camera.position.x - rig.root.position.x;
      lo = Math.min(lo, lateral); hi = Math.max(hi, lateral);
    }
    assert.ok(hi - lo > 3.5, 'camera sweeps across the hero instead of merely following');
  }
});
