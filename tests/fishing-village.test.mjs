import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true},appType:'custom'}); after(()=>vite.close());
const { WorldEnvironment }=await vite.ssrLoadModule('/src/world/WorldEnvironment.ts');
const { Game }=await vite.ssrLoadModule('/src/Game.ts');
const { fisherDialogue }=await vite.ssrLoadModule('/src/data/npcs.ts');
const { InventoryManager }=await vite.ssrLoadModule('/src/systems/InventoryManager.ts');
const { CompanionManager }=await vite.ssrLoadModule('/src/systems/CompanionManager.ts');
const { MenuOverlay }=await vite.ssrLoadModule('/src/ui/MenuOverlay.ts');
const { FishingSequence, FISHING_DURATION, FISHING_BOB_END }=await vite.ssrLoadModule('/src/systems/FishingSequence.ts');
const { CharacterRig }=await vite.ssrLoadModule('/src/world/CharacterRig.ts');
const { VILLAGE_FISHING:F }=await vite.ssrLoadModule('/src/data/worldLayout.ts');
const { BACKYARD_SPAWNS, VILLAGE_ROAD_PATROL, islandBeastSpawns }=await vite.ssrLoadModule('/src/data/backyard.ts');
const { ARRIVAL_POINT, PlayerController }=await vite.ssrLoadModule('/src/systems/PlayerController.ts');
const { ISLANDS_DB }=await vite.ssrLoadModule('/src/data/islands.ts');
const context=new Proxy({createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}})},{get:(t,k)=>t[k]??(()=>{}),set:(t,k,v)=>{t[k]=v;return true}});
globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>context})};
globalThis.window={matchMedia:()=>({matches:false}),innerHeight:720,devicePixelRatio:1};

test('arrival and the village gate are outside the relocated brigand detection range',()=>{
  for(const [x,z] of VILLAGE_ROAD_PATROL.waypoints) {
    for(const p of [[ARRIVAL_POINT.x,ARRIVAL_POINT.z],[0,-20]]) assert.ok(Math.hypot(x-p[0],z-p[1])>VILLAGE_ROAD_PATROL.detectionRadius+10);
  }
});

test('fisher offers the rod without forcing it, grants one and offers a replacement only if it is missing',()=>{
  const inv=new InventoryManager(), feed=[];
  const fake={inventory:inv,ui:{pushLootFeed:(...a)=>feed.push(a),showToast(){}},sound:{playBuff(){}},saveGameToStorage:()=>true};
  const offer=fisherDialogue(false).nodes.root.opts;
  assert.ok(offer.some(o=>o.act==='fishing_rod')); assert.ok(offer.some(o=>o.act==='end'));
  Game.prototype.grantFishingRod.call(fake); Game.prototype.grantFishingRod.call(fake);
  assert.equal(inv.getCount('fishing_rod'),1); assert.equal(feed.length,1);
  assert.ok(!fisherDialogue(true).nodes.root.opts.some(o=>o.act==='fishing_rod'));
  inv.removeItem('fishing_rod'); Game.prototype.grantFishingRod.call(fake); assert.equal(inv.getCount('fishing_rod'),1);
});

test('fishing casts into water, waits, lands one fish, and can be repeated immediately',()=>{
  const inv=new InventoryManager(), messages=[], loot=[], scene=new THREE.Scene();
  const weapon=new THREE.Group(); weapon.visible=false;
  const rig={root:new THREE.Group(),weaponSocket:new THREE.Group(),currentAction:'none',
    hideWeaponTemporarily(){const before=weapon.visible;weapon.visible=false;return ()=>{weapon.visible=before}},
    playActionAnimation(action){this.currentAction=action},stopActionAnimation(){this.currentAction='none'}};
  rig.root.add(rig.weaponSocket);scene.add(rig.root);
  const controls=[];
  const game={inventory:inv,fishing:null,scene,gameStarted:true, world:{getFishableWaterSites:()=>[{x:15,z:-94,r:8,level:2,waterId:'pond'}]},
    ui:{showToast:(...a)=>messages.push(a),pushLootFeed:(...a)=>loot.push(a),clearTouchInput(){},isModalOpen:()=>false,isDialogueOpen:()=>false},
    stateManager:{isExplorationAllowed:()=>true},player:{position:new THREE.Vector3(15,3,-85),isMounted:false,isGrounded:true,isDodging:false,rig,
      facingYaw:0,faceTowards(v){this.facingYaw=Math.atan2(v.x-this.position.x,v.z-this.position.z)},setControlsEnabled:v=>controls.push(v)},
    sound:{playBuff(){}},saveGameToStorage:()=>true};
  game.cancelFishing=Game.prototype.cancelFishing;
  const spot={id:'isl_0_fishing_dock',position:new THREE.Vector3(15,3,-85)};
  Game.prototype.fishAtDock.call(game,spot);assert.equal(inv.getCount('pond_fish'),0);assert.match(messages[0][0],/Mara/);
  inv.addItem('fishing_rod'); Game.prototype.fishAtDock.call(game,spot);
  assert.equal(controls.at(-1),false);assert.ok(rig.weaponSocket.getObjectByName('fishing-rod-in-hand'));
  Game.prototype.fishAtDock.call(game,spot);assert.equal(inv.getCount('pond_fish'),0);
  Game.prototype.updateFishing.call(game,FISHING_BOB_END-.1);
  assert.equal(inv.getCount('pond_fish'),0);assert.equal(scene.getObjectByName('fishing-catch').visible,false);
  const float=scene.getObjectByName('fishing-bobber'); assert.ok(Math.hypot(float.position.x-15,float.position.z+94)<8);assert.ok(Math.abs(float.position.y-2)<.2);
  Game.prototype.updateFishing.call(game,.2);assert.equal(scene.getObjectByName('fishing-catch').visible,true);
  Game.prototype.updateFishing.call(game,FISHING_DURATION);assert.equal(inv.getCount('pond_fish'),1);assert.equal(loot.length,1);
  assert.equal(scene.getObjectByName('fishing-line'),undefined);assert.equal(weapon.visible,false);assert.equal(controls.at(-1),true);
  Game.prototype.fishAtDock.call(game,spot);assert.ok(game.fishing);
  Game.prototype.updateFishing.call(game,FISHING_DURATION);assert.equal(inv.getCount('pond_fish'),2);
  const copy=new InventoryManager();copy.deserialize(inv.serialize());assert.equal(copy.getCount('fishing_rod'),1);assert.equal(copy.getCount('pond_fish'),2);
  Game.prototype.fishAtDock.call(game,spot); Game.prototype.cancelFishing.call(game,true);
  assert.equal(inv.getCount('pond_fish'),2);assert.equal(scene.getObjectByName('fishing-bobber'),undefined);assert.equal(controls.at(-1),true);
  Game.prototype.fishAtDock.call(game,spot);rig.currentAction='slash';Game.prototype.updateFishing.call(game,.1);
  assert.equal(inv.getCount('pond_fish'),2);assert.equal(rig.currentAction,'slash');assert.equal(controls.at(-1),true);
  Game.prototype.fishAtDock.call(game,spot);game.stateManager.isExplorationAllowed=()=>false;
  const controlCount=controls.length;Game.prototype.updateFishing.call(game,.1);
  assert.equal(inv.getCount('pond_fish'),2);assert.equal(controls.length,controlCount,'encounter retains control ownership');
  assert.equal(scene.getObjectByName('fishing-line'),undefined);
});

test('real hero action stays synchronized through the cast and restores the weapon',()=>{
  const scene=new THREE.Scene(), rig=new CharacterRig({archetype:'ronin',coatColor:0x223344,trimColor:0xddbb77});
  scene.add(rig.root);
  const sequence=new FishingSequence(scene,rig,new THREE.Vector3(0,0,3));
  let elapsed=0, landed=0;
  for(let i=0;i<600 && !landed;i++){
    const dt=[.016,.033,.05][i%3];
    assert.equal(rig.currentAction,'fish');
    if(sequence.update(dt)) landed++;
    rig.updateLocomotion(dt,0,false,false,'melee',false);
    elapsed+=dt;
  }
  assert.equal(landed,1);assert.ok(elapsed>=FISHING_DURATION && elapsed<FISHING_DURATION+.06);
  assert.equal(rig.currentAction,'none');assert.equal(sequence.update(1),false);
  assert.equal(rig.weaponSocket.getObjectByName('fishing-rod-in-hand'),undefined);
});

test('fish feeds a selected unsummoned beast, levels it, saves and never consumes on invalid selection',()=>{
  const inv=new InventoryManager();inv.addItem('pond_fish',2);
  const pets=new CompanionManager(new THREE.Scene(),{},false);
  const beast=pets.addCapturedCompanion('timber_wolf',1,new THREE.Vector3(),false);beast.hp=1;beast.xp=beast.xpToNext-1;
  const notices=[];let saves=0, changes=0;pets.onChanged(()=>changes++);
  const menu={d:{inventory:inv,companions:pets,toast:(...a)=>notices.push(a),sfx(){},onTalentChanged(){saves++}},render(){}};
  MenuOverlay.prototype.act.call(menu,'bfish',{dataset:{idx:'99'}});assert.equal(inv.getCount('pond_fish'),2);assert.equal(saves,0);
  MenuOverlay.prototype.act.call(menu,'bfish',{dataset:{idx:'0'}});
  assert.equal(inv.getCount('pond_fish'),1);assert.equal(beast.level,2);assert.equal(beast.bond,43);assert.equal(beast.hp,beast.maxHp);
  assert.equal(saves,1);assert.equal(changes,1);assert.match(notices[0][0],/XP.*Level 2/);
  const saved=pets.serialize(), copy=new CompanionManager(new THREE.Scene(),{},false);copy.deserialize(saved);
  assert.equal(copy.roster[0].level,2);assert.equal(copy.roster[0].bond,43);
  MenuOverlay.prototype.act.call(menu,'bfish',{dataset:{idx:'0'}});
  const xp=beast.xp;MenuOverlay.prototype.act.call(menu,'bfish',{dataset:{idx:'0'}});assert.equal(beast.xp,xp);assert.equal(saves,2);
});

test('lake, dock, fisher, new villagers and outposts are reachable on all suitable islands',()=>{
  const world=new WorldEnvironment(new THREE.Scene()), wet=new Set([0,1,5,6,8,9]);
  for(const island of ISLANDS_DB){
    if(island.index)world.rebuildForIsland(island.index);
    for(const id of ['npc_gardener','npc_carpenter','npc_messenger','npc_tailor']){
      const npc=world.interactables.find(o=>o.id===id);assert.ok(npc,`${id} on island ${island.index}`);
      const {x,z}=npc.position;
      const blocked=world.obstacles.filter(o=>x>o.minX&&x<o.maxX&&z>o.minZ&&z<o.maxZ).filter(o=>!(Math.abs((o.maxX-o.minX)-.68)<.001&&Math.abs((o.maxZ-o.minZ)-.68)<.001));
      assert.equal(blocked.length,0,`${id} inside obstacle on island ${island.index}`);
    }
    assert.ok(world.group.getObjectByName('outposts-architectural-details'));
    const shrine=world.interactables.find(o=>o.id==='mistwood_shrine');
    const millChest=world.interactables.find(o=>o.id===`isl_${island.index}_chest_mill_ruins`);
    for(const obj of [shrine,millChest]) {
      assert.ok(obj);
      // The altar itself is solid; the player can still approach close enough to pray.
      const p=obj === shrine ? obj.position.clone().add(new THREE.Vector3(0,0,2.5)) : obj.position.clone();
      p.y=world.getTerrainHeight(p.x,p.z);
      assert.equal(world.resolveHorizontalCollision(p,.5),false,`${obj.id} approach is blocked on island ${island.index}`);
      assert.ok(p.distanceTo(obj.position)<obj.radius,`${obj.id} interaction unreachable`);
    }
    for(const [x,z] of [[-64,-28],[-64,-37],...VILLAGE_ROAD_PATROL.waypoints]) {
      const p=new THREE.Vector3(x,world.getTerrainHeight(x,z),z);
      assert.equal(world.resolveHorizontalCollision(p,.5),false,`patrol blocked island ${island.index} at ${x},${z}`);
    }
    const fisher=world.interactables.find(o=>o.id==='npc_fisher'), spot=world.interactables.find(o=>o.type==='fishing_spot');
    const lake=world.getFishableWaterSites().find(l=>l.x===F.x&&l.z===F.z);
    if(!wet.has(island.index)){assert.equal(fisher,undefined);assert.equal(spot,undefined);assert.equal(lake,undefined);assert.equal(world.group.getObjectByName('village-windmill'),undefined);continue;}
    const mill=world.group.getObjectByName('village-windmill');assert.ok(mill,`no windmill on island ${island.index}`);
    assert.equal(mill.position.x,F.windmillX);assert.equal(mill.position.z,F.windmillZ);
    assert.ok(Math.hypot(mill.position.x-fisher.position.x,mill.position.z-fisher.position.z)<26);
    const millCollider=world.obstacles.find(o=>o.blocksSight && F.windmillX>o.minX && F.windmillX<o.maxX && F.windmillZ>o.minZ && F.windmillZ<o.maxZ);
    assert.ok(millCollider,'windmill body is solid and blocks sight');
    let blocked=new THREE.Vector3(F.windmillX,0,F.windmillZ-6);assert.equal(world.moveWithCollision(blocked,0,12,.5),true);assert.ok(blocked.z<F.windmillZ-2.5);
    assert.ok(fisher.position.x < millCollider.minX-.5 || fisher.position.x > millCollider.maxX+.5 || fisher.position.z < millCollider.minZ-.5 || fisher.position.z > millCollider.maxZ+.5, 'windmill blocks fisherman');
    assert.ok(fisher && spot && lake && world.group.getObjectByName('village-fishing-hole'));
    const boatwright=world.interactables.find(o=>o.id==='npc_boatwright'); assert.ok(boatwright);
    const {x:bx,z:bz}=boatwright.position;
    const overlap=world.obstacles.filter(o=>bx>o.minX&&bx<o.maxX&&bz>o.minZ&&bz<o.maxZ).filter(o=>!(Math.abs((o.maxX-o.minX)-.68)<.001&&Math.abs((o.maxZ-o.minZ)-.68)<.001));
    assert.equal(overlap.length,0,`boatwright inside obstacle island ${island.index}`);
    const surface=world.terrain.height(F.dockX,F.dockZ)+.31;
    for (const z of [F.dockZ-1,F.dockZ-2.5,F.dockZ-4.4]) {
      const deck=world.getTerrainHeight(F.dockX,z);
      assert.ok(Math.abs(deck-Math.max(surface,world.terrain.height(F.dockX,z)))<1e-8,`dock deck unsupported island ${island.index}`);
      assert.ok(deck>=lake.level,`dock deck under water island ${island.index}`);
    }
    assert.equal(world.getTerrainHeight(F.dockX+1.5,F.dockZ-3),world.terrain.height(F.dockX+1.5,F.dockZ-3));
    const landZ=F.dockZ-3, actor={position:new THREE.Vector3(F.dockX,surface+2,landZ),world,isGrounded:false,velocityY:0,landingTimer:0,vfx:{spawnFootstepDust(){}}};
    for(let i=0;i<100&&!actor.isGrounded;i++) PlayerController.prototype.fall.call(actor,.016);
    assert.equal(actor.isGrounded,true,`no landing on island ${island.index}`);
    assert.ok(Math.abs(actor.position.y-world.getTerrainHeight(F.dockX,landZ))<1e-8,`feet below deck island ${island.index}`);
    const {x:fx,z:fz}=fisher.position;
    const obstacles=world.obstacles.filter(o=>fx>o.minX&&fx<o.maxX&&fz>o.minZ&&fz<o.maxZ).filter(o=>!(Math.abs((o.maxX-o.minX)-.68)<.001&&Math.abs((o.maxZ-o.minZ)-.68)<.001));
    assert.equal(obstacles.length,0,`fisher inside obstacle island ${island.index}`);
    assert.ok(world.terrain.height(F.x,F.z)<lake.level-.5);
    for(let j=0;j<8;j++) {
      const x=lake.x+Math.cos(j*Math.PI/4)*lake.r*.32, z=lake.z+Math.sin(j*Math.PI/4)*lake.r*.32;
      assert.ok(world.terrain.height(x,z)<lake.level-.2, `bobber is not in open water on island ${island.index}`);
      assert.ok(!(Math.abs(x-F.dockX)<=1.3 && z<=F.dockZ+.275 && z>=F.dockZ-4.775), 'bobber landed on dock');
    }
    const p=new THREE.Vector3(F.dockX,world.getTerrainHeight(F.dockX,F.dockZ+1),F.dockZ+1);
    assert.equal(world.resolveHorizontalCollision(p,.5),false,`dock landing blocked island ${island.index}`);
    assert.ok(p.distanceTo(spot.position)<spot.radius);
    const threats=[VILLAGE_ROAD_PATROL,...BACKYARD_SPAWNS,...islandBeastSpawns(island.index)];
    for(const enemy of threats)for(const [x,z] of enemy.waypoints)assert.ok(Math.hypot(x-F.fisherX,z-F.fisherZ)>(enemy.detectionRadius??12)+2,`fisher threatened by ${enemy.instanceId}`);
  }
});
