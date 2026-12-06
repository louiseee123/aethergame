import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createServer } from 'vite';
const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
after(() => vite.close());
const { addVillageProp } = await vite.ssrLoadModule('/src/world/islands/VillagePropAssets.ts');
const { buildVillage } = await vite.ssrLoadModule('/src/world/islands/Village.ts');
const { buildVillageHome } = await vite.ssrLoadModule('/src/world/islands/VillageHomes.ts');
const { KITS } = await vite.ssrLoadModule('/src/world/islands/kits.ts');
const flush = () => new Promise(resolve => setTimeout(resolve, 0));

test('bundled village meshes are valid GLBs, including a rigged chicken', () => {
  for (const name of ['cottage-small','barn','blacksmith','bread-oven','anvil','bush','cart','chicken','wall-corner','wall-door','wall-straight','wall-window','watchtower','watermill','water-trough','well','wheat-plant','wheelbarrow','windmill','chapel','crate','dirt-terrain-blob']) {
    const b = readFileSync(`public/assets/polyfork-village/${name}.glb`);
    assert.equal(b.toString('ascii', 0, 4), 'glTF');
    const model = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)));
    assert.ok(model.meshes.length, name);
    if (name === 'chicken') { assert.ok(model.skins.length); assert.ok(model.nodes.some(n => n.name === 'Head')); }
    if (name === 'windmill') assert.ok(model.nodes.some(n => n.name === 'sails'));
    if (name === 'watermill') assert.ok(model.nodes.some(n => n.name === 'wheel-spin'));
  }
});

test('cottage and barn use local assets, preserve fallbacks and ignore late loads', async () => {
  const oldWindow = globalThis.window, original = GLTFLoader.prototype.loadAsync;
  globalThis.window = { fetch() {} };
  const pending = [];
  GLTFLoader.prototype.loadAsync = url => new Promise(resolve => pending.push({ url, resolve }));
  try {
    const scene = new THREE.Scene(), island = new THREE.Group(); scene.add(island);
    const house = buildVillageHome(island, KITS[0], 1, 0, 2, 0, 6, 5, 4, 10);
    const barn = addVillageProp(island, house, 'barn', [1,0,2], 4);
    assert.ok(pending.some(p => p.url.endsWith('/polyfork-village/cottage-small.glb')));
    assert.ok(pending.some(p => p.url.endsWith('/polyfork-village/barn.glb')));
    const template = new THREE.Group(); const mesh = new THREE.Mesh(new THREE.BoxGeometry(1,2,1),new THREE.MeshStandardMaterial()); template.add(mesh);
    pending.find(p => p.url.endsWith('barn.glb')).resolve({scene:template}); await flush();
    assert.equal(house.visible, false); assert.ok(barn.getObjectByName('imported-village-barn'));
    scene.remove(island);
    pending.find(p => p.url.endsWith('cottage-small.glb')).resolve({scene:template}); await flush();
    // The cached cottage can finish loading, but no second model is attached to the detached island.
    assert.ok(!house.getObjectByName('polyfork-village-home'));
  } finally { globalThis.window = oldWindow; GLTFLoader.prototype.loadAsync = original; }
});

test('village assembles its modular workshop only when complete and rotates the windmill', async () => {
  const oldWindow = globalThis.window, original = GLTFLoader.prototype.loadAsync;
  globalThis.window = { fetch() {} };
  const loads = new Map();
  GLTFLoader.prototype.loadAsync = url => new Promise(resolve => { loads.set(url,resolve); });
  try {
    const scene = new THREE.Scene(), group = new THREE.Group(); scene.add(group);
    const animators = [], colliders = [];
    const env = {group,h:()=>0,collide:(...args)=>colliders.push(args),occlude:()=>{},register:()=>{},light:()=>{},smoke:()=>{},gear:()=>{},crystal:()=>{},animate:fn=>animators.push(fn)};
    buildVillage(env,KITS[0],0);
    const smithy=group.getObjectByName('village-prop-blacksmith'); assert.ok(smithy); assert.deepEqual(smithy.position.toArray(),[19,0,1]);
    assert.ok(colliders.some(([minX,maxX,minZ,maxZ]) => minX < 19 && maxX > 19 && minZ < 1 && maxZ > 1), 'enlarged smithy has collision');
    const roof = group.getObjectByName('polyfork-workshop-roof'); assert.ok(roof); assert.equal(roof.visible,false);
    const makeScene = () => { const model=new THREE.Group(); model.add(new THREE.Mesh(new THREE.BoxGeometry(2,3,1),new THREE.MeshStandardMaterial())); const sails=new THREE.Group(); sails.name='sails'; model.add(sails); return model; };
    for (const [url,resolve] of loads) if (/wall-(corner|window|door)/.test(url)) resolve({scene:makeScene()});
    await flush(); assert.equal(roof.visible,false,'do not reveal an incomplete building');
    for (const [url,resolve] of loads) if (url.endsWith('/wall-straight.glb') || url.endsWith('/windmill.glb')) resolve({scene:makeScene()});
    await flush(); assert.equal(roof.visible,true);
    for (const kind of ['wall-corner','wall-window','wall-door','wall-straight']) assert.equal(group.getObjectByName(`village-prop-${kind}`).visible,true);
    const sails=group.getObjectByName('imported-village-windmill').getObjectByName('sails'); assert.ok(sails);
    const before=sails.rotation.z; for(const tick of animators) tick(1); assert.ok(sails.rotation.z>before);
    assert.ok(colliders.some(([minX,maxX,minZ,maxZ])=> minX < -30 && maxX > -30 && minZ < 20 && maxZ > 20));
  } finally { globalThis.window=oldWindow; GLTFLoader.prototype.loadAsync=original; }
});
