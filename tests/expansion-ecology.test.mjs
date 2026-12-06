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
const {FRONTIER_BOSSES,MONSTER_SKILLS}=await vite.ssrLoadModule('/src/data/monsters.ts');
const {ISLANDS_DB}=await vite.ssrLoadModule('/src/data/islands.ts');
const {makeTerrain}=await vite.ssrLoadModule('/src/world/islands/Terrain.ts');
const {ImportedAnimal}=await vite.ssrLoadModule('/src/world/creature/ImportedAnimal.ts');
const {WorldEnvironment}=await vite.ssrLoadModule('/src/world/WorldEnvironment.ts');
globalThis.ProgressEvent=class ProgressEvent extends Event {constructor(type,options={}){super(type);Object.assign(this,options)}};
const context=new Proxy({createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}})},{get:(o,k)=>o[k]??(()=>{}),set:(o,k,v)=>(o[k]=v,true)});
globalThis.document={createElement:()=>({getContext:()=>context})};globalThis.window={matchMedia:()=>({matches:false}),innerHeight:720,devicePixelRatio:1};
function glb(name){const b=readFileSync(`public/assets/frontier-creatures/${name}.glb`);return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)))}
test('fox, raptor and wasp have distinct rigged models and reachable tameable encounters',()=>{
 for(const [id,file] of [['emberfox','Fox'],['raptor','Velociraptor'],['amberwasp','Wasp']]){
  assert.ok(COMPANIONS_DB[id]);assert.equal(ENEMIES_DB[`wild_${id}`].wildSpeciesId,id);const spawn=BACKYARD_SPAWNS.find(s=>s.definitionId===`wild_${id}`);assert.ok(spawn);
  const t=makeTerrain(0,ISLANDS_DB[0].palette);for(const [x,z] of spawn.waypoints){const h=t.height(x,z);assert.ok(t.waterLevel===null||h>t.waterLevel+.15);assert.ok(t.lakes.every(l=>Math.hypot(x-l.x,z-l.z)>l.r+1.5));assert.ok(Math.hypot(t.height(x+1.5,z)-t.height(x-1.5,z),t.height(x,z+1.5)-t.height(x,z-1.5))/3<=.6)}
  const model=glb(file);assert.ok(model.skins.length);assert.ok(model.animations.some(a=>a.name.includes('Attack')));assert.ok(model.animations.some(a=>a.name.includes('Death')));
 }
});
test('new optional bosses have distinct models, moves and dry patrol sites on every island',()=>{
 for(const id of ['tyrant','spider_queen']){let boss=FRONTIER_BOSSES.find(b=>b.id===id);assert.ok(boss);for(const skill of [...boss.base.skills,boss.base.signature])assert.ok(MONSTER_SKILLS[skill]);assert.ok(glb(id==='tyrant'?'Trex':'Spider').skins.length);
  for(const isl of ISLANDS_DB){const t=makeTerrain(isl.index,isl.palette);const [x,z]=boss.position;for(const [px,pz] of [[x,z],[x+4,z+3],[x-3,z+5]]){const h=t.height(px,pz);assert.ok(t.waterLevel===null||h>t.waterLevel+.15);assert.ok(t.lakes.every(l=>Math.hypot(px-l.x,pz-l.z)>l.r+1.5));assert.ok(Math.hypot(t.height(px+1.5,pz)-t.height(px-1.5,pz),t.height(px,pz+1.5)-t.height(px,pz-1.5))/3<=.6,`${id} ${isl.index}`)}}
 }
});
test('upstream wasp weights are repaired without breaking its animated model',async()=>{
 const b=readFileSync('public/assets/frontier-creatures/Wasp.glb');const template=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');const root=new THREE.Group(),fallback=new THREE.Group();root.add(fallback);const rig=new ImportedAnimal(root,fallback,COMPANIONS_DB.amberwasp,'Wasp',async()=>template);await new Promise(r=>setTimeout(r,0));const model=root.getObjectByName('imported-companion-Wasp');assert.ok(model);assert.equal(fallback.visible,false);model.traverse(n=>{if(!n.isSkinnedMesh)return;const w=n.geometry.getAttribute('skinWeight');for(const x of w.array)assert.ok(Number.isFinite(x))});rig.update(.1,0);assert.equal(rig.name,'Flying');rig.playAction('dive',.5);rig.update(.1,0);assert.equal(rig.name,'Attack');rig.dispose();assert.equal(fallback.visible,true);
});
test('back hamlet has houses, story NPCs, a garden and no warning signs',()=>{
 const w=new WorldEnvironment(new THREE.Scene());assert.ok(w.group.getObjectByName('back-hamlet-orchard-details'));assert.ok(w.interactables.find(i=>i.id==='npc_orchard_keeper'&&i.npc.person.r.length));assert.ok(w.interactables.find(i=>i.id==='npc_orchard_guard'&&i.npc.person.r.length));assert.equal(w.group.getObjectsByProperty('name','lair-warning-sign').length,0);for(const [x,z] of [[-11,49],[12,63]]) assert.ok(w.resolveHorizontalCollision(new THREE.Vector3(x,w.getTerrainHeight(x,z),z),.5));
});
test('licensed grass, evergreen, leafy and dead tree assets are bundled',()=>{
 for(const name of ['Grass_Short','PineTree_1','CommonTree_2','CommonTree_Dead_1']){const b=readFileSync(`public/assets/quaternius-nature/${name}.glb`);assert.equal(b.toString('ascii',0,4),'glTF');assert.ok(b.length>1000)}
});

test('beastmaster has two friendly animated wolves and town locals, cleaned up on island rebuild',()=>{
 const w=new WorldEnvironment(new THREE.Scene());const wolves=w.group.children.filter(o=>o.name.startsWith('town-beastmaster-wolf-'));
 assert.equal(wolves.length,2);assert.ok(w.interactables.some(i=>i.id==='npc_beastmaster'));
 for(const id of ['npc_stable_keeper','npc_lamplighter','npc_scribe'])assert.ok(w.interactables.some(i=>i.id===id));
 assert.ok(w.interactables.some(i=>i.id==='astral_nexus_sanctuary'));
 for(const [x,z] of [[2.5,11],[7,11],[17,5],[-17,12],[11,24]]) {const blockers=w.obstacles.filter(o=>x>o.minX-.2&&x<o.maxX+.2&&z>o.minZ-.2&&z<o.maxZ+.2).filter(o=>!(Math.abs((o.minX+o.maxX)/2-x)<.01&&Math.abs((o.minZ+o.maxZ)/2-z)<.01));assert.equal(blockers.length,0,`clear town site ${x},${z}`);}
 w.update(.016);w.rebuildForIsland(1);
 assert.ok(wolves.every(o=>!o.parent));assert.equal(w.group.children.filter(o=>o.name.startsWith('town-beastmaster-wolf-')).length,2);
});
