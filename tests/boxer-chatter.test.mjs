import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { access } from 'node:fs/promises';
const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
after(() => vite.close());
const {BoxerWalkingChatter} = await vite.ssrLoadModule('/src/systems/BoxerWalkingChatter.ts');
const {VoiceBank, BOXER_BARKS} = await vite.ssrLoadModule('/src/core/VoiceBank.ts');
const {CombatManager} = await vite.ssrLoadModule('/src/systems/CombatManager.ts');

test('walking chatter only counts actual walking time, spaces lines and retries when blocked', () => {
  const chatter = new BoxerWalkingChatter(() => 0); let lines = 0;
  const say = () => { lines++; return 2; };
  chatter.update(100, false, say); chatter.update(9, true, say); assert.equal(lines, 0);
  chatter.update(1, true, say); assert.equal(lines, 1);
  chatter.update(100, false, say); chatter.update(23, true, say); assert.equal(lines, 1);
  chatter.update(1, true, () => { lines++; return 0; }); assert.equal(lines, 2);
  chatter.update(1.9, true, say); assert.equal(lines, 2);
  chatter.update(.11, true, say); assert.equal(lines, 3);
});

test('walking and battle pools have all clips, vary, and obey mute, pitch and priority', async () => {
  for(const [kind,count] of [['boxer_walk',5],['boxer_battle',3]]) {
    assert.equal(BOXER_BARKS[kind].length,count);
    for (const clip of BOXER_BARKS[kind]) await access(new URL(`../src/assets/voice/${clip.f}`, import.meta.url));
  }
  const bank=Object.create(VoiceBank.prototype), played=[];
  Object.assign(bank,{enabled:true,man:null,lastPick:new Map(),heroFree:0,heroRate:.8,cur:null,play:(clip,priority,delay,gain,rate)=>{played.push({clip,priority,rate});return clip.d/rate}});
  bank.hero('boxer_walk',{force:true});bank.hero('boxer_walk',{force:true});
  assert.notEqual(played[0].clip.f,played[1].clip.f);assert.equal(played[0].rate,.8);
  bank.hero('boxer_battle',{force:true});assert.equal(played[2].priority,2);
  bank.enabled=false;assert.equal(bank.hero('boxer_battle',{force:true}),0);assert.equal(played.length,3);
});

test('duel entry triggers one Boxer reaction and lets the foe answer afterward, not for other heroes', () => {
  for (const cls of ['boxer','samurai']) {
    const spoken=[],foes=[];
    const fake={stats:{heroClass:cls,level:5},sound:{voices:{hero:(...args)=>{spoken.push(args);return 3}}},
      playerCooldowns:new Map(),enemyCooldowns:new Map(),companionSigCooldowns:new Map(),companions:{},
      uiHooks:{onCombatStart(){},onBattleLog(){}},buildUIState:()=>({}),foeBark:(kind,opts)=>foes.push([kind,opts.delay]),armStall(){}};
    const enemy={def:{attributes:{hp:50,maxHp:100},level:5,aiHealCharges:0,isBoss:false,name:'Foe'},isWildBeast:false};
    CombatManager.prototype.startDuel.call(fake,enemy,false);
    assert.equal(spoken.length,cls==='boxer'?1:0);
    if (cls==='boxer') assert.deepEqual(spoken[0],['boxer_battle',{force:true}]);
    assert.deepEqual(foes,[['engage',cls==='boxer'?3.25:0.5]]);
  }
});

test('Boxer parries use five distinct lines and preserve other classes parries', async () => {
  const {parryBark,parryRiposteStrike}=await vite.ssrLoadModule('/src/systems/CombatManager.ts');
  assert.equal(parryBark('boxer'),'boxer_parry');assert.equal(parryBark('samurai'),'parry');assert.equal(parryBark('mage'),'parry');
  assert.equal(parryRiposteStrike('boxer','Gauntlet','melee'),'boxer_cross');assert.equal(parryRiposteStrike('mage','Gauntlet','melee'),'slash_h');assert.equal(parryRiposteStrike('celestial','Light','magic'),'light_palm');assert.equal(parryRiposteStrike('samurai','Pistol','firearm'),'shoot');
  const list=BOXER_BARKS.boxer_parry;assert.equal(list.length,5);
  for(const clip of list) {assert.ok(clip.d>0);await access(new URL(`../src/assets/voice/${clip.f}`,import.meta.url));}
  const bank=Object.create(VoiceBank.prototype), played=[];
  Object.assign(bank,{enabled:true,man:null,lastPick:new Map(),heroFree:0,heroRate:.8,cur:null,play:(clip,priority,delay,gain,rate)=>{played.push({clip,priority,delay,rate});return clip.d/rate}});
  bank.hero('boxer_parry',{force:true,delay:.1});bank.hero('boxer_parry',{force:true,delay:.1});
  assert.notEqual(played[0].clip.f,played[1].clip.f);assert.equal(played[0].priority,2);assert.equal(played[0].delay,.1);assert.equal(played[0].rate,.8);
  bank.enabled=false;bank.hero('boxer_parry',{force:true});assert.equal(played.length,2);
});

test('pose afterimages freeze visible rig parts, fade and release only their own material', async () => {
  const THREE=await import('three');const {CombatVFX}=await vite.ssrLoadModule('/src/world/CombatVFX.ts');
  const scene=new THREE.Scene(),vfx=new CombatVFX(scene),root=new THREE.Group();scene.add(root);
  const geometry=new THREE.BoxGeometry(),originalMaterial=new THREE.MeshBasicMaterial();let geometryDisposed=0,originalDisposed=0;
  geometry.addEventListener('dispose',()=>geometryDisposed++);originalMaterial.addEventListener('dispose',()=>originalDisposed++);
  const body=new THREE.Mesh(geometry,originalMaterial),hidden=new THREE.Mesh(geometry,originalMaterial);hidden.visible=false;body.position.x=1;root.add(body,hidden);root.position.set(2,0,0);
  const cancel=vfx.spawnPoseAfterimage(root);const ghost=scene.children[0].children[0];assert.equal(ghost.name,'pose-afterimage');assert.equal(ghost.children.length,1);
  ghost.updateWorldMatrix(true,true);const saved=ghost.children[0].getWorldPosition(new THREE.Vector3());assert.equal(saved.x,3);
  root.position.x=9;body.position.x=5;ghost.updateWorldMatrix(true,true);assert.equal(ghost.children[0].getWorldPosition(new THREE.Vector3()).x,3);
  const mat=ghost.children[0].material;let ghostDisposed=0;mat.addEventListener('dispose',()=>ghostDisposed++);const initial=mat.opacity;
  vfx.update(.34);assert.ok(mat.opacity<initial && mat.opacity>0);vfx.update(.35);assert.equal(ghost.parent,null);assert.equal(ghostDisposed,1);assert.equal(geometryDisposed,0);assert.equal(originalDisposed,0);
  cancel();assert.equal(ghostDisposed,1);
  const cancel2=vfx.spawnPoseAfterimage(root),ghost2=scene.children[0].children[0];const material2=ghost2.children[0].material;let cleaned=0;material2.addEventListener('dispose',()=>cleaned++);cancel2();cancel2();assert.equal(cleaned,1);assert.equal(ghost2.parent,null);assert.equal(geometryDisposed,0);
});

test('Boxer capture, mount and victory pools are separate, complete and respect voice settings', async () => {
  const all = new Set();
  for (const kind of ['boxer_capture', 'boxer_mount', 'boxer_victory']) {
    const clips = BOXER_BARKS[kind]; assert.equal(clips.length, 3);
    for (const clip of clips) {
      assert.ok(clip.d > 0); assert.ok(!all.has(clip.f)); all.add(clip.f);
      await access(new URL(`../src/assets/voice/${clip.f}`, import.meta.url));
    }
    const bank = Object.create(VoiceBank.prototype), played = [];
    Object.assign(bank, {enabled:true,man:null,lastPick:new Map(),heroFree:0,heroRate:.8,cur:null,
      play:(clip,priority,delay,gain,rate)=>{played.push({clip,priority,delay,rate});return clip.d/rate}});
    bank.hero(kind,{force:true,delay:.3}); bank.hero(kind,{force:true,delay:.3});
    assert.notEqual(played[0].clip.f, played[1].clip.f);
    assert.equal(played[0].priority, kind === 'boxer_mount' ? 2 : 3);
    assert.equal(played[0].delay,.3); assert.equal(played[0].rate,.8);
    bank.enabled=false; assert.equal(bank.hero(kind,{force:true}),0); assert.equal(played.length,2);
  }
});

test('mount voice only fires when a Boxer successfully mounts', async () => {
  const {Game} = await vite.ssrLoadModule('/src/Game.ts');
  for (const cls of ['boxer','samurai']) for (const scenario of ['success','dismount','missing','unrideable','blocked']) {
    const lines=[], mounts=[];
    const fake={stats:{heroClass:cls},stateManager:{isExplorationAllowed:()=>scenario!=='blocked'},evolutionFilm:{active:false},
      player:{isMounted:scenario==='dismount',position:{},setMounted:(...args)=>mounts.push(args)},
      companions:{activeCompanion:scenario==='missing'?null:{nickname:'Buddy'},canMountActive:()=>scenario!=='unrideable',getMountSaddleHeight:()=>2},
      voices:{hero:(...args)=>lines.push(args)},sound:{playDodgeWhoosh(){},playMountSummon(){}},vfx:{spawnAuraRing(){}},ui:{showToast(){}}};
    Game.prototype.toggleBeastMount.call(fake);
    assert.deepEqual(lines,cls==='boxer' && scenario==='success'?[['boxer_mount',{force:true}]]:[]);
    assert.equal(mounts.length,scenario==='success'||scenario==='dismount'?1:0);
  }
});

test('wild catches route only successful Boxer captures to the special pool', async () => {
  const THREE = await import('three');
  for (const cls of ['boxer','samurai']) for (const success of [true,false]) {
    const lines=[], stop = new Error('stop after capture');
    const fake={stats:{heroClass:cls,name:'Hero'},enemyCtrl:{def:{name:'Beast',wildSpeciesId:'test',level:1},rootObject:{scale:new THREE.Vector3(1,1,1)},position:new THREE.Vector3()},
      playerCtrl:{position:new THREE.Vector3(),rig:{playActionAnimation(){}}},playerStatuses:[],
      uiHooks:{onCombatStateUpdated(){},onBattleLog(){},onFloatingText(){}},buildUIState:()=>({}),inventory:{removeItem(){}},getCaptureChanceForOrb:()=>success?100:-1,
      cameraCtrl:{triggerActionCutaway(){},returnToDefaultCombatFraming(){}},
      sound:{voices:{hero:(...args)=>lines.push(args)},playBuff(){},playVictory(){},playMiss(){}},
      vfx:{animateCaptureOrbThrow:async()=>{},spawnShockwave(){}},companions:{addCapturedCompanion(){throw stop}}};
    if (success) await assert.rejects(CombatManager.prototype.executeSingleAction.call(fake,{type:'capture',actor:'player',itemId:'capture_snare'}),e=>e===stop);
    else await CombatManager.prototype.executeSingleAction.call(fake,{type:'capture',actor:'player',itemId:'capture_snare'});
    assert.deepEqual(lines, cls==='boxer' ? (success ? [['boxer_capture',{force:true,delay:.3}]] : []) :
      [['capture',{delay:.1}],...(success?[['tame',{force:true,delay:.3}]]:[])]);
  }
});

test('battle victory uses Boxer victory lines while other classes keep their win line', async () => {
  for (const cls of ['boxer','samurai']) {
    const lines=[], stop = new Error('stop after victory');
    const fake={stats:{heroClass:cls},enemyCtrl:{def:{attributes:{hp:0}},isDying:true,isMonster:false},foeDieSaid:true,
      sound:{playVictory(){},voices:{hero:(...args)=>lines.push(args)}},stateManager:{transitionTo(){throw stop}}};
    await assert.rejects(CombatManager.prototype.checkBattleEndCondition.call(fake),e=>e===stop);
    assert.deepEqual(lines,[[cls==='boxer'?'boxer_victory':'win',{force:true,delay:.9}]]);
  }
});
