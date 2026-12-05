import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, set fillStyle(_v) {} }) }) };
const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
after(() => vite.close());
const { grassTuft, flowers } = await vite.ssrLoadModule('/src/world/islands/Props.ts');
const { AnimalRig } = await vite.ssrLoadModule('/src/world/AnimalRig.ts');
const { companionDefAt } = await vite.ssrLoadModule('/src/data/companions.ts');

test('grass and flower templates are deterministic, finite, colored and rooted at ground level', () => {
  for (const make of [() => grassTuft(71, { a: 0x6aa14e, b: 0x7ab85a }), () => flowers(72, [0xffffff, 0xff88aa])]) {
    const a = make(), b = make();
    assert.equal(a.r, 0); // scenery remains non-blocking
    for (const key of ['solid', 'glow']) {
      const ga = a[key], gb = b[key];
      if (!ga) { assert.equal(gb, null); continue; }
      for (const attr of ['position', 'normal', 'color']) {
        assert.ok(ga.getAttribute(attr));
        assert.ok(Array.from(ga.getAttribute(attr).array).every(Number.isFinite));
        assert.deepEqual(ga.getAttribute(attr).array, gb.getAttribute(attr).array);
      }
      ga.computeBoundingBox();
      assert.ok(ga.boundingBox.min.y >= -1e-5);
      ga.dispose(); gb.dispose();
    }
  }
});

test('fire lion retains its own ruff and never receives stag antlers, including evolved forms', () => {
  for (let stage = 0; stage <= 2; stage++) {
    const lion = new AnimalRig(companionDefAt('fire_lion', stage));
    assert.equal(lion.headGroup.getObjectsByProperty('name', 'lion-cheek-ruff').length, 4);
    assert.equal(lion.headGroup.getObjectsByProperty('name', 'stag-antler').length, 0);
    for (let i = 0; i < 20; i++) lion.updateAnimation(1 / 60, .7);
    lion.root.updateMatrixWorld(true);
    lion.headGroup.traverse(node => assert.ok(node.matrixWorld.elements.every(Number.isFinite)));
    lion.dispose();
  }
  const stag = new AnimalRig(companionDefAt('aether_stag', 0));
  assert.equal(stag.headGroup.getObjectsByProperty('name', 'stag-antler').length, 2);
  stag.dispose();
});

test('quadruped eyes blink together, stay attached, and close smoothly on defeat', () => {
  for (const id of ['timber_wolf', 'ember_lynx', 'ironhide_bear', 'aether_stag', 'fire_lion']) {
    const rig = new AnimalRig(companionDefAt(id, 0));
    const eyes = rig.headGroup.getObjectsByProperty('name', 'creature-eye');
    assert.equal(eyes.length, 2, id);
    assert.ok(eyes.every(e => e.parent === rig.headGroup && e.children.length === 2), id);
    let low = 1, high = 0;
    for (let i = 0; i < 400; i++) {
      rig.updateAnimation(1 / 60, 0);
      low = Math.min(low, eyes[0].scale.y); high = Math.max(high, eyes[0].scale.y);
      assert.ok(Math.abs(eyes[0].scale.y - eyes[1].scale.y) < 1e-8);
    }
    assert.ok(low < .2 && high > .99, `${id} blinks and reopens`);
    const held = eyes[0].scale.y;
    rig.updateAnimation(0, 0);
    assert.equal(eyes[0].scale.y, held, `${id} pauses`);
    rig.die();
    for (let i = 0; i < 240; i++) rig.updateAnimation(1 / 60, 0);
    assert.ok(eyes[0].scale.y < .1, `${id} closes eyes`);
    rig.revive();
    let reopened = 0;
    for (let i = 0; i < 180; i++) {
      rig.updateAnimation(1 / 60, 0);
      reopened = Math.max(reopened, eyes[0].scale.y);
    }
    assert.ok(reopened > .9, `${id} reopens eyes`);
    rig.dispose();
  }
});

test('fountain flow is batched, animated and frozen at zero delta', async () => {
  const { FountainFlow } = await vite.ssrLoadModule('/src/world/islands/FountainFlow.ts');
  const flow = new FountainFlow();
  const drops = flow.group.getObjectByName('fountain-droplets');
  const rings = flow.group.getObjectByName('fountain-ripples');
  assert.equal(flow.group.children.length, 2);
  assert.equal(drops.geometry.attributes.position.count, 72);
  assert.equal(rings.count, 12);
  const original = Array.from(drops.geometry.attributes.position.array);
  flow.update(.5);
  const moved = Array.from(drops.geometry.attributes.position.array);
  assert.notDeepEqual(moved, original);
  assert.ok(moved.every(Number.isFinite));
  assert.ok(Array.from(rings.geometry.attributes.aOpacity.array).every(v => v >= 0 && v <= 1));
  flow.update(0);
  assert.deepEqual(Array.from(drops.geometry.attributes.position.array), moved);
  rings.dispose(); rings.geometry.dispose(); rings.material.dispose();
  drops.geometry.dispose(); drops.material.dispose();
});

test('Blender wolf sculpt is independently owned and remains on the animated quadruped rig', () => {
  const a = new AnimalRig(companionDefAt('timber_wolf', 0));
  const b = new AnimalRig(companionDefAt('timber_wolf', 0));
  const body = a.root.getObjectByName('blender-wolf-body');
  const head = a.root.getObjectByName('blender-wolf-head');
  assert.ok(body && head); assert.equal(head.parent, a.headGroup);
  const other = b.root.getObjectByName('blender-wolf-body');
  assert.notEqual(body.geometry, other.geometry);
  assert.ok(body.geometry.getAttribute('color'));
  let disposed = 0; other.geometry.addEventListener('dispose', () => disposed++);
  for (let i=0; i<60; i++) a.updateAnimation(1/60, .8);
  a.root.updateMatrixWorld(true); assert.ok(head.matrixWorld.elements.every(Number.isFinite));
  a.dispose(); assert.equal(disposed, 0); b.dispose(); assert.equal(disposed, 1);
});
