import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true},appType:'custom'});after(()=>vite.close());
const {COMPANIONS_DB}=await vite.ssrLoadModule('/src/data/companions.ts');
const {ENEMIES_DB}=await vite.ssrLoadModule('/src/data/enemies.ts');
const {BACKYARD_SPAWNS}=await vite.ssrLoadModule('/src/data/backyard.ts');
const {ISLANDS_DB}=await vite.ssrLoadModule('/src/data/islands.ts');
const {makeTerrain}=await vite.ssrLoadModule('/src/world/islands/Terrain.ts');
const {SoundManager}=await vite.ssrLoadModule('/src/core/SoundManager.ts');
const {addVillageProp}=await vite.ssrLoadModule('/src/world/islands/VillagePropAssets.ts');
const flush=()=>new Promise(r=>setTimeout(r,0));
test('three new companions have tameable encounters and dry accessible patrols',()=>{
 const t=makeTerrain(0,ISLANDS_DB[0].palette);
 for(const id of ['wispkin','pebblit','bubbletide']) {
  assert.ok(COMPANIONS_DB[id]); assert.equal(ENEMIES_DB[`wild_${id}`].wildSpeciesId,id);
  const spawn=BACKYARD_SPAWNS.find(s=>s.definitionId===`wild_${id}`); assert.ok(spawn);
  for(const [x,z] of spawn.waypoints) {const h=t.height(x,z);assert.ok(t.waterLevel===null||h>t.waterLevel+.15);assert.ok(t.lakes.every(l=>Math.hypot(x-l.x,z-l.z)>l.r+1.5));assert.ok(Math.hypot(t.height(x+1.5,z)-t.height(x-1.5,z),t.height(x,z+1.5)-t.height(x,z-1.5))/3<=.6);}
 }
});
test('creature calls are distinct, volume-scaled and silent without an audio context',()=>{
 const sound=new SoundManager(),events=[];sound.ensureContext=()=>({currentTime:10});sound.tone=(_c,o)=>events.push(['tone',o]);sound.noise=(_c,o)=>events.push(['noise',o]);
 sound.playCreatureCall('Spider',.5);const spider=events.slice();assert.ok(spider.some(e=>e[0]==='noise'));assert.ok(spider.some(e=>e[0]==='tone'));assert.equal(spider[0][1].vol,.075);
 events.length=0;sound.playCreatureCall('Wasp',1);assert.ok(events.every(e=>e[0]==='tone'));assert.notEqual(events[0][1].f0,spider[0][1].f0);
 events.length=0;sound.ensureContext=()=>null;sound.playCreatureCall('Ghost');assert.equal(events.length,0);
});
test('village assets contain geometry and the market fruit is red',()=>{
 for(const name of ['Well','MarketStand','Apple','Fountain','Anvil']) {const b=readFileSync(`public/assets/village-props/${name}.glb`);assert.equal(b.toString('ascii',0,4),'glTF');const data=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));assert.ok(data.meshes.length,name);if(name==='Apple')assert.ok(data.materials.some(m=>{const c=m.pbrMetallicRoughness?.baseColorFactor;return c&&c[0]>.2&&c[0]>c[1]*1.5}));}
});
test('async village swaps own meshes and ignore late loads for detached islands',async()=>{
 const oldWindow=globalThis.window, original=GLTFLoader.prototype.loadAsync;globalThis.window={fetch(){}};
 const pending=[];GLTFLoader.prototype.loadAsync=()=>new Promise(resolve=>pending.push(resolve));
 try {
  const scene=new THREE.Scene(), island=new THREE.Group(),parent=new THREE.Group();scene.add(island);island.add(parent);const fallback=new THREE.Group();parent.add(fallback);
  const first=addVillageProp(parent,fallback,'Well',[0,0,0],2);const template=new THREE.Group(),mesh=new THREE.Mesh(new THREE.BoxGeometry(1,2,1),new THREE.MeshStandardMaterial());template.add(mesh);
  pending.shift()({scene:template});await flush();assert.equal(fallback.visible,false);const model=first.getObjectByName('imported-village-Well');assert.ok(model);let clone;model.traverse(o=>{if(o.isMesh)clone=o});assert.notEqual(clone.geometry,mesh.geometry);assert.notEqual(clone.material,mesh.material);
  const lateFallback=new THREE.Group();parent.add(lateFallback);const late=addVillageProp(parent,lateFallback,'Anvil',[0,0,0],1);scene.remove(island);pending.shift()({scene:template});await flush();assert.equal(lateFallback.visible,true);assert.equal(late.children.length,0);
 } finally {GLTFLoader.prototype.loadAsync=original;globalThis.window=oldWindow;}
});
