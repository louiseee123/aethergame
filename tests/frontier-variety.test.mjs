import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createServer } from 'vite';
const vite = await createServer({configFile:false,server:{middlewareMode:true},appType:'custom'});
after(()=>vite.close());
const {COMPANIONS_DB} = await vite.ssrLoadModule('/src/data/companions.ts');
const {ENEMIES_DB} = await vite.ssrLoadModule('/src/data/enemies.ts');
const {BACKYARD_SPAWNS,islandBeastId} = await vite.ssrLoadModule('/src/data/backyard.ts');
const {ISLANDS_DB} = await vite.ssrLoadModule('/src/data/islands.ts');
const {makeTerrain,applyGroundShader} = await vite.ssrLoadModule('/src/world/islands/Terrain.ts');
const {FRONTIER_BOSSES,MONSTER_BY_ISLAND,MONSTER_SKILLS,monsterEnemyDef} = await vite.ssrLoadModule('/src/data/monsters.ts');
const {MONSTER_BY_ID,createMonster} = await vite.ssrLoadModule('/src/world/monster/index.ts');
const {villagerKind} = await vite.ssrLoadModule('/src/world/VillagerAssets.ts');
const {CAST,ROLE_META} = await vite.ssrLoadModule('/src/data/npcs.ts');
test('two new distinct companions are tameable and have dry first-island encounters',()=>{
 const terrain=makeTerrain(0,ISLANDS_DB[0].palette);
 for(const id of ['starling','duskbat']){
  assert.ok(COMPANIONS_DB[id]);assert.equal(ENEMIES_DB['wild_'+id].wildSpeciesId,id);
  const spawn=BACKYARD_SPAWNS.find(s=>s.definitionId==='wild_'+id);assert.ok(spawn);
  for(const [x,z] of spawn.waypoints){const h=terrain.height(x,z);assert.ok(terrain.waterLevel===null||h>=terrain.waterLevel+.15);assert.ok(terrain.lakes.every(l=>Math.hypot(x-l.x,z-l.z)>=l.r+1.5));const dx=terrain.height(x+1.5,z)-terrain.height(x-1.5,z),dz=terrain.height(x,z+1.5)-terrain.height(x,z-1.5);assert.ok(Math.hypot(dx,dz)/3<=.6);}
  assert.ok(!Array.from({length:10},(_,i)=>Array.from({length:5},(_,j)=>islandBeastId(i,j))).flat().includes(id));
 }
});
test('optional frontier monsters are registered separately from the ten story monsters',()=>{
 assert.ok(FRONTIER_BOSSES.length >= 4);assert.equal(Object.keys(MONSTER_BY_ISLAND).length,10);
 for(const boss of FRONTIER_BOSSES){assert.ok(MONSTER_BY_ID[boss.id]);assert.ok(!Object.values(MONSTER_BY_ISLAND).some(x=>x.id===boss.id));const def=monsterEnemyDef(boss.base);assert.equal(def.monsterId,boss.id);assert.ok(def.isBoss);for(const id of def.extraSkillIds) assert.ok(MONSTER_SKILLS[id], id);const rig=createMonster(boss.id);assert.ok(rig.height>2);rig.updateAnimation(.05,0);rig.disposeImported();}
});
test('first village uses the supplied villagers while role identities stay stable',()=>{
 assert.equal(villagerKind(CAST[0].captain.look,ROLE_META.captain),'npc2');
 assert.equal(villagerKind(CAST[0].smith.look,ROLE_META.smith),'npc1');
 assert.equal(villagerKind(CAST[0].villager1.look,ROLE_META.villager1),'npc2');
 assert.equal(villagerKind(CAST[0].villager2.look,ROLE_META.villager2),'npc1');
});
test('both authored ground maps feed the existing shader and retain biome effects',()=>{
 for(const name of ['dirt','stone'])assert.ok(readFileSync(`public/assets/ground/${name}.jpg`).length>1000);
 const mat=new THREE.MeshStandardMaterial(), shader={uniforms:{},vertexShader:'#include <common>\n#include <begin_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>\n#include <emissivemap_fragment>'};
 applyGroundShader(mat,0,{value:0});mat.onBeforeCompile(shader,{});assert.ok(shader.uniforms.uDirt.value.isTexture && shader.uniforms.uStone.value.isTexture);assert.match(shader.fragmentShader,/texture2D\(uDirt/);assert.match(shader.fragmentShader,/texture2D\(uStone/);assert.match(shader.fragmentShader,/totalEmissiveRadiance \+= detEmis/);
});
test('all four new GLTFs have embedded resources and playable clips',()=>{
 for(const name of ['Alien','Bat','Cyclops','Yeti']){const gltf=JSON.parse(readFileSync(`public/assets/fantasy-creatures/${name}.gltf`));assert.ok(gltf.buffers.every(b=>b.uri.startsWith('data:')));assert.ok(gltf.images.every(i=>i.uri?.startsWith('data:')||i.bufferView!==undefined));for(const clip of ['Death','Bite_Front','HitRecieve']) assert.ok(gltf.animations.some(a=>a.name===clip));}
});
