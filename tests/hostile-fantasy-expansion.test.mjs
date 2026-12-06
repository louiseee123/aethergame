import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true},appType:'custom'});after(()=>vite.close());
const {HOSTILE_CREATURES,HOSTILE_SPAWNS}=await vite.ssrLoadModule('/src/data/hostileCreatures.ts');
const {ENEMIES_DB}=await vite.ssrLoadModule('/src/data/enemies.ts');
const {COMPANIONS_DB}=await vite.ssrLoadModule('/src/data/companions.ts');
const {BACKYARD_SPAWNS}=await vite.ssrLoadModule('/src/data/backyard.ts');
const {ISLANDS_DB}=await vite.ssrLoadModule('/src/data/islands.ts');
const {makeTerrain}=await vite.ssrLoadModule('/src/world/islands/Terrain.ts');
const {FRONTIER_BOSSES,MONSTER_SKILLS,monsterEnemyDef}=await vite.ssrLoadModule('/src/data/monsters.ts');
const {MONSTER_BY_ID}=await vite.ssrLoadModule('/src/world/monster/index.ts');
const {EnemyAIController}=await vite.ssrLoadModule('/src/systems/EnemyAIController.ts');
const {CombatManager}=await vite.ssrLoadModule('/src/systems/CombatManager.ts');
const {GameState}=await vite.ssrLoadModule('/src/core/types.ts');
function safe(t,[x,z]) {const h=t.height(x,z); return (t.waterLevel===null||h>=t.waterLevel+.15)&&t.lakes.every(l=>Math.hypot(x-l.x,z-l.z)>=l.r+1.5)&&Math.hypot(t.height(x+1.5,z)-t.height(x-1.5,z),t.height(x,z+1.5)-t.height(x,z-1.5))/3<=.6;}
test('twenty distinct hostile types have spawn, combat, models and no capture identity',()=>{
 assert.equal(Object.keys(HOSTILE_CREATURES).length,20); assert.equal(new Set(HOSTILE_SPAWNS.map(s=>s.definitionId)).size,20);
 assert.ok(Object.values(HOSTILE_CREATURES).filter(h=>h.model==='Spider').length>=4);
 assert.ok(Object.values(HOSTILE_CREATURES).filter(h=>h.model==='Wasp'||h.model==='Armabee').length>=8);
 const terrain=makeTerrain(0,ISLANDS_DB[0].palette);
 for(const spawn of HOSTILE_SPAWNS){const def=ENEMIES_DB[spawn.definitionId];assert.ok(def);assert.ok(HOSTILE_CREATURES[def.hostileCreatureId]);assert.equal(def.wildSpeciesId,undefined);assert.ok(def.extraSkillIds.every(id=>MONSTER_SKILLS[id]));assert.ok(spawn.waypoints.every(p=>safe(terrain,p)),spawn.instanceId);
  const ctrl=new EnemyAIController(new THREE.Scene(),{getTerrainHeight:()=>0},def,spawn);assert.equal(ctrl.isWildBeast,false);assert.ok(ctrl.animalRig);assert.equal(ctrl.humanRig,null);ctrl.dispose(new THREE.Scene());
 }
});
test('capture commands are rejected for hostile creatures even when the player has orbs',async()=>{
 const logs=[];const fake={awaitingInput:true,enemyCtrl:{isWildBeast:false},stateManager:{state:GameState.Combat},companionPrompt:null,inventory:{getCount:()=>1},uiHooks:{onBattleLog:(s)=>logs.push(s)}};
 await CombatManager.prototype.submitPlayerAction.call(fake,{actor:'player',type:'capture',itemId:'capture_snare'});
 assert.match(logs[0],/only tame marked wild companions/i);assert.equal(fake.awaitingInput,true);
});
test('five magical companions have distinct animated silhouettes and catchable first-island spawns',()=>{
 const t=makeTerrain(0,ISLANDS_DB[0].palette);
 for(const [id,model] of [['glimmerbee','Armabee'],['cloudpuff','Alpaking'],['ripplefin','Squidle'],['cycloon','Hywirl'],['cindrake','Dragon']]){
  const c=COMPANIONS_DB[id];assert.ok(c?.visual.flies);assert.equal(ENEMIES_DB[`wild_${id}`].wildSpeciesId,id);const spawn=BACKYARD_SPAWNS.find(s=>s.definitionId===`wild_${id}`);assert.ok(spawn?.waypoints.every(p=>safe(t,p)),id);
  const gltf=JSON.parse(readFileSync(`public/assets/ultimate-monsters/${model}.gltf`));assert.ok(gltf.skins.length);for(const name of ['Flying_Idle','Fast_Flying','Punch','Death'])assert.ok(gltf.animations.some(a=>a.name===name));assert.ok(readFileSync(`public/assets/ultimate-monsters/icons/${id}.png`).length>100);
 }
});
test('three fantastical bosses are independent optional encounters with original skills and animated models',()=>{
 for(const [id,model] of [['thornking','Cactoro'],['sporecrown','MushroomKing'],['starwyrm','Dragon_Evolved']]){const b=FRONTIER_BOSSES.find(b=>b.id===id);assert.ok(b&&MONSTER_BY_ID[id]);assert.equal(monsterEnemyDef(b.base).monsterId,id);assert.ok([...b.base.skills,b.base.signature].every(s=>MONSTER_SKILLS[s]));const gltf=JSON.parse(readFileSync(`public/assets/ultimate-monsters/${model}.gltf`));assert.ok(gltf.skins.length);assert.ok(gltf.animations.some(a=>a.name==='Punch'));for(const isl of ISLANDS_DB){const t=makeTerrain(isl.index,isl.palette),[x,z]=b.position;assert.ok([[x,z],[x+4,z+3],[x-3,z+5]].every(p=>safe(t,p)),`${id} ${isl.index}`)}}
});
