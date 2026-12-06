import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {createServer} from 'vite';
globalThis.ProgressEvent = class ProgressEvent extends Event {constructor(type, options={}){super(type);Object.assign(this, options)}};
globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}}),fillRect(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},stroke(){},fill(){},set fillStyle(v){}})})};
const vite=await createServer({configFile:false,server:{middlewareMode:true},appType:'custom'}); after(()=>vite.close());
const {GAME_HERO_ASSET}=await vite.ssrLoadModule('/src/world/chunky/ImportedHeroAssets.ts');
const {CharacterRig}=await vite.ssrLoadModule('/src/world/CharacterRig.ts');
const {FullImportedHero,HERO_RIG_HEIGHT}=await vite.ssrLoadModule('/src/world/chunky/FullImportedHero.ts');
const {classDef}=await vite.ssrLoadModule('/src/data/classes.ts');
const {cloneWeapon}=await vite.ssrLoadModule('/src/data/weapons.ts');
const {FishingSequence}=await vite.ssrLoadModule('/src/systems/FishingSequence.ts');
const {enemyVariantFor,EnemyVisual}=await vite.ssrLoadModule('/src/world/EnemyVisual.ts');
const {VillagerVisual,villagerKind,VILLAGER_RIG_HEIGHT}=await vite.ssrLoadModule('/src/world/VillagerAssets.ts');
const {CAST,ROLE_META}=await vite.ssrLoadModule('/src/data/npcs.ts');
async function asset(name){const b=fs.readFileSync(`public/assets/gameassets/${name}.glb`);return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');}
const step=(rig,n=20,speed=0,mounted=false)=>{for(let i=0;i<n;i++)rig.updateLocomotion(1/60,speed,false,true,'melee',mounted);rig.root.updateMatrixWorld(true)};
test('all new class models work with the original save IDs, combat, fishing and mounts',async()=>{
 assert.equal(classDef('samurai').name,'Berserker'); assert.equal(GAME_HERO_ASSET.cavalier,'calvary');
 for(const [cls,name] of Object.entries(GAME_HERO_ASSET)){
  const source=await asset(name),d=classDef(cls),rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});rig.setHeroClass(cls,d.swatches[0],d.glow);rig.equipWeaponModel(cloneWeapon(d.equip));
  const full=new FullImportedHero(source,rig,rig.ronin,cls);rig.importedHero=full;assert.ok(HERO_RIG_HEIGHT*rig.root.scale.y > VILLAGER_RIG_HEIGHT*1.06,`${cls}: taller than default villagers`);assert.ok(full.hand && full.head,cls);assert.equal(rig.weaponModel.visible,false);
  step(rig);assert.equal(full.currentName,'Idle');step(rig,25,1);assert.equal(full.currentName,'Run');
  const arm=full.model.getObjectByName(cls==='samurai'||cls==='cavalier'||cls==='marksman'?'LeftArm':'RightArm'); const idle=arm.quaternion.clone();rig.playActionAnimation('slash',1);step(rig);assert.equal(full.inProxyPose,false,`${cls}: native combat skeleton`);assert.ok(arm.quaternion.angleTo(idle)>.1,`${cls}: combat moves imported arm`);
  const posed=arm.quaternion.clone();for(let i=0;i<30;i++)full.update(0,0,true,false,'slash',1,false);assert.ok(arm.quaternion.angleTo(posed)<.001,`${cls}: additive pose does not accumulate`);
  rig.playDeath(.5);step(rig,35);rig.revive();step(rig,10,0,true);assert.equal(full.inProxyPose,false,`${cls}: native ride`);if(source.animations.some(c=>c.name==='Ride'))assert.equal(full.currentName,'Ride');
  const scene=new THREE.Scene();scene.add(rig.root);const fish=new FishingSequence(scene,rig,new THREE.Vector3(0,0,5));assert.ok(full.actionSocket.getObjectByName('fishing-rod-in-hand'));step(rig);fish.dispose();rig.disposeImportedHero();assert.equal(full.model.parent,null);
 }
});
test('the six enemy variants retain their base models but hide gameplay weapons',async()=>{
 const found=new Set();for(let realm=0;realm<10;realm++)for(let i=0;i<20;i++){const key=`spawn_${i}`;const a=enemyVariantFor(key,realm);assert.equal(a,enemyVariantFor(key,realm));found.add(a)}assert.deepEqual([...found].sort(),[1,2,3,4,5,6]);
 for(let n=1;n<=6;n++){const source=await asset(`enemynpc${n}`),rig=new CharacterRig({archetype:'foe',coatColor:0x334455,trimColor:0xaaaaaa});rig.equipWeaponModel(cloneWeapon('wanderer_katana'));const visual=new EnemyVisual(rig,0x334455,'melee',()=>Promise.resolve({scene:source.scene,clips:source.animations}),n);await new Promise(r=>setTimeout(r,0));assert.ok(rig.root.getObjectByName('polyfork-enemy'));assert.equal(rig.weaponSocket.parent.name,'RightHand');assert.equal(rig.weaponModel.visible,false);if(n===4)assert.equal(rig.root.getObjectByName('attach-held-greataxe').visible,true);rig.playActionAnimation('slash',1);step(rig,10);visual.update(.1,0);assert.ok(rig.weaponSocket.parent);visual.dispose();}
});
test('new villagers are region-stable and retain their existing interactions and animation',async()=>{
 const selected=new Set();for(let r=0;r<10;r++)for(const role of ['villager1','villager2','elder'])selected.add(villagerKind(CAST[r][role].look,ROLE_META[role],r));assert.ok(selected.has('npc1'));assert.ok(selected.has('npc2'));assert.ok(selected.has('marshall'));assert.equal(selected.size,3);
 for(const name of ['npc1','npc2','marshall']){const source=await asset(name);const v=new VillagerVisual({scene:source.scene,animations:source.animations},{coat:0x445566,trim:0xffffff},null,false);v.update(.1,1,'none');assert.equal(v.active.getClip().name,'Run');v.update(.1,0,'wave');assert.equal(v.active.getClip().name,'Idle');v.dispose();}
});
test('tree boss and spectral stag contain the animations used by their visual adapters',async()=>{for(const name of ['worldboss1','spectral-stag-base']){const a=await asset(name);for(const clip of ['Idle','Walk','Run'])assert.ok(a.animations.some(c=>c.name===clip),`${name}: ${clip}`);}});

test('optional bosses belong to later realms, never the first realm',async()=>{
 const {FRONTIER_BOSSES,frontierBossesForIsland}=await vite.ssrLoadModule('/src/data/monsters.ts');
 assert.equal(frontierBossesForIsland(0).length,0);
 const {backyardSpawnsForIsland}=await vite.ssrLoadModule('/src/data/backyard.ts');
 assert.ok(!backyardSpawnsForIsland(0).some(s=>s.definitionId==='wild_bubbletide'));
 assert.ok(backyardSpawnsForIsland(7).some(s=>s.definitionId==='wild_bubbletide'));
 for(const boss of FRONTIER_BOSSES){assert.ok(boss.island>0 && boss.island<10);assert.equal(frontierBossesForIsland(boss.island).filter(b=>b.id===boss.id).length,1);assert.equal(FRONTIER_BOSSES.filter(b=>b.id===boss.id).length,1);}
});

test('dashing preserves the authored run skeleton across all GameAssets classes and recovers repeatedly',async()=>{
 for(const [cls,name] of Object.entries(GAME_HERO_ASSET)){
  const source=await asset(name),d=classDef(cls);
  function create(){const rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});rig.setHeroClass(cls,d.swatches[0],d.glow);rig.equipWeaponModel(cloneWeapon(d.equip));const full=new FullImportedHero(source,rig,rig.ronin,cls);rig.importedHero=full;return {rig,full};}
  const a=create(),b=create();
  for(let cycle=0;cycle<3;cycle++){
   step(a.rig,15,.8);step(b.rig,15,.8);a.rig.playActionAnimation('dodge',.34);
   for(let i=0;i<20;i++){
    step(a.rig,1,1.6);step(b.rig,1,1.6);assert.equal(a.full.inProxyPose,false,`${cls}: dash never retargets the skeleton`);
    a.full.model.traverse(bone=>{if(!bone.isBone)return;const expected=b.full.model.getObjectByName(bone.name);assert.ok(expected,`${cls}: ${bone.name}`);assert.ok(bone.quaternion.clone().normalize().angleTo(expected.quaternion.clone().normalize())<1e-4,`${cls}: ${bone.name} follows the authored run pose`);assert.ok(bone.position.distanceTo(expected.position)<1e-5,`${cls}: ${bone.name} stays connected`);});
   }
   step(a.rig,20,0);step(b.rig,20,0);assert.equal(a.full.currentName,'Idle');
  }
  a.rig.disposeImportedHero();b.rig.disposeImportedHero();
 }
});


test('villager reactions use imported joints without accumulating rotations',async()=>{
 for(const name of ['npc1','npc2','marshall']){
  const source=await asset(name),v=new VillagerVisual({scene:source.scene,animations:source.animations},{coat:0x445566,trim:0xffffff},null,false);
  v.update(0,0,'none');const arm=v.model.getObjectByName('RightArm'),idle=arm.quaternion.clone();
  v.update(0,0,'startle');const posed=arm.quaternion.clone();assert.ok(posed.angleTo(idle)>.1,`${name}: reacts`);
  for(let i=0;i<20;i++)v.update(0,0,'startle');assert.ok(arm.quaternion.angleTo(posed)<.001,`${name}: gesture does not accumulate`);
  v.update(.1,1,'flee');assert.equal(v.activeName,'Run');v.update(.1,0,'none');assert.equal(v.activeName,'Idle');v.dispose();
 }
});
