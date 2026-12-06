import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
after(() => vite.close());
const { ArrivalCinematic } = await vite.ssrLoadModule('/src/systems/ArrivalCinematic.ts');
const { CineOverlay } = await vite.ssrLoadModule('/src/ui/CineOverlay.ts');
const { makeTerrain } = await vite.ssrLoadModule('/src/world/islands/Terrain.ts');
const { ISLANDS_DB } = await vite.ssrLoadModule('/src/data/islands.ts');
const { DEN_X, DEN_Z } = await vite.ssrLoadModule('/src/data/worldLayout.ts');

test('arrival follows the visible hero in third person, reveals the crowd, and restores on skip', () => {
  const originalWindow = globalThis.window, originalDocument = globalThis.document;
  globalThis.window = { innerWidth: 1280, innerHeight: 720 };
  globalThis.document = { body: { appendChild() {} }, createElement: () => ({ addEventListener() {}, remove() {} }) };
  const names = ['begin', 'flash', 'say', 'showTitle', 'end'], old = Object.fromEntries(names.map(k => [k, CineOverlay[k]]));
  names.forEach(k => CineOverlay[k] = () => {});
  try {
    const actions = [], rig = { root: new THREE.Group(), heroClass:'samurai', playActionAnimation: (...args) => actions.push(args), stopActionAnimation() {} };
    const player = { rig, position: new THREE.Vector3(-1, 13, -8), facingYaw: -.5, setControlsEnabled() {}, finishSkyfall() {this.position.y=0} };
    let shot, roar = 0, prepared = 0, restored = 0, finished = 0; const genericLines = [];
    const camera = { camera: new THREE.PerspectiveCamera(), groundAt: () => 0, startCinematic: fn => { shot = fn; }, endCinematic() {}, beginArrivalShot() {} };
    const film = new ArrivalCinematic(player, camera, { arrival: line => genericLines.push(line), stop() {} }, { playMonsterRoar() {}, playSlamBoom() {} }, new THREE.Scene(), () => ({ position: new THREE.Vector3(DEN_X, 0, DEN_Z), voice: 'test' }), () => {finished++}, () => {roar++}, () => {prepared++}, () => {restored++});
    film.start(); const pose = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 0, roll: 0, shake: 0 };
    shot(0,pose);assert.ok(pose.pos.distanceTo(player.position)>6);assert.ok(pose.look.distanceTo(player.position)<2);assert.equal(rig.root.visible,true);assert.equal(prepared,1);
    player.position.y=0;film.landed();film.update(5);shot(0,pose);assert.ok(pose.pos.distanceTo(player.position)>4);assert.ok(actions.some(([type])=>type==='arrival_inspect'));assert.equal(rig.root.visible,true);
    film.update(8.5);shot(0,pose);assert.ok(pose.pos.distanceTo(player.position)>6);assert.equal(roar,1);assert.ok(actions.some(([type])=>type==='hit'));assert.equal(rig.root.visible,true);
    film.update(6.2);shot(0,pose);assert.deepEqual(genericLines,['where','hands','realm']);assert.ok(pose.pos.z < -8);
    for(let t=0;t<28;t+=.1){film.t=film.landedAt+t;shot(0,pose);assert.ok(pose.pos.distanceTo(player.position)>4, `camera avoids hero at ${t}`);
      for(const aspect of [16/9,9/16]) {globalThis.window.innerWidth=aspect<1?720:1280;globalThis.window.innerHeight=aspect<1?1280:720;shot(0,pose); const lens=new THREE.PerspectiveCamera(pose.fov,aspect,.1,1000);lens.position.copy(pose.pos);lens.lookAt(pose.look);lens.updateMatrixWorld();for(const y of [0,2.4]){const point=player.position.clone().add(new THREE.Vector3(0,y,0)).project(lens);assert.ok(Math.abs(point.x)<.95 && Math.abs(point.y)<.85,`hero framed at ${t.toFixed(1)} aspect ${aspect}: ${point.x}, ${point.y}`);}}
    }
    film.skip();film.skip();assert.equal(restored,1);assert.equal(finished,1);assert.equal(rig.root.visible,true);assert.equal(film.active,false);
  } finally { Object.assign(CineOverlay,old);globalThis.window=originalWindow;globalThis.document=originalDocument; }
});

test('blighted ground fades to the ordinary island outside the lair on all biomes', () => {
  for (const island of ISLANDS_DB) {
    const terrain = makeTerrain(island.index, island.palette);
    const near = new THREE.Color(), far = new THREE.Color();
    terrain.paint(DEN_X, DEN_Z, terrain.height(DEN_X, DEN_Z), near);
    terrain.paint(DEN_X - 85, DEN_Z, terrain.height(DEN_X - 85, DEN_Z), far);
    assert.ok(near.r + near.g + near.b < far.r + far.g + far.b, `blight should darken island ${island.index}`);
  }
});

test('lair gloom is local, reversible and yields to cinematic stage lighting', async () => {
  const { DayNightCycle } = await vite.ssrLoadModule('/src/world/DayNightCycle.ts');
  const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0xffffff, .006); scene.background = new THREE.Color();
  const camera = new THREE.PerspectiveCamera();
  const sun = new THREE.DirectionalLight(), hemi = new THREE.HemisphereLight(), heroLight = new THREE.PointLight();
  const day = new DayNightCycle(scene, { toneMappingExposure: 1 }, camera, sun, hemi, { strength: 0, threshold: 0 }, heroLight);
  day.paused = true;
  day.update(.016, new THREE.Vector3(0, 0, 0));
  const ordinaryFog = scene.fog.density, ordinaryLight = sun.intensity;
  day.update(.016, new THREE.Vector3(DEN_X, 0, DEN_Z));
  assert.ok(scene.fog.density > ordinaryFog);
  assert.ok(sun.intensity < ordinaryLight);
  day.update(.016, new THREE.Vector3(0, 0, 0));
  assert.ok(Math.abs(scene.fog.density - ordinaryFog) < 1e-8);
  day.stageDark = true;
  day.update(.016, new THREE.Vector3(DEN_X, 0, DEN_Z));
  assert.equal(scene.fog.density, day.stageDensity);
});

test('Boxer arrival uses the two Cebuano lines without interrupting them with generic narration', () => {
  const originalWindow=globalThis.window,originalDocument=globalThis.document;
  globalThis.window={innerWidth:1280,innerHeight:720};globalThis.document={body:{appendChild(){}},createElement:()=>({addEventListener(){},remove(){}})};
  const methods=['begin','flash','say','showTitle','end'],original=Object.fromEntries(methods.map(k=>[k,CineOverlay[k]]));
  const lines=[],subtitles=[],events=[];for(const k of methods)CineOverlay[k]=()=>{};CineOverlay.say=(text)=>subtitles.push(text);
  try {
    const rig={heroClass:'boxer',root:new THREE.Group(),leftForearm:new THREE.Group(),rightForearm:new THREE.Group(),leftArm:new THREE.Group(),rightArm:new THREE.Group(),playActionAnimation(){},stopActionAnimation(){}};
    const player={rig,position:new THREE.Vector3(),facingYaw:0,setControlsEnabled(){},finishSkyfall(){}};
    const camera={camera:new THREE.PerspectiveCamera(),groundAt:()=>0,startCinematic(){},endCinematic(){},beginArrivalShot(){}};
    const voices={arrival:k=>lines.push('generic:'+k),boxerArrival:k=>lines.push(k),stop:()=>events.push('stop')};
    const film=new ArrivalCinematic(player,camera,voices,{playMonsterRoar:()=>events.push('roar'),playSlamBoom(){}},new THREE.Scene(),()=>null,()=>events.push('finish'),()=>events.push('crowd'),()=>{},()=>events.push('restore'));
    film.start();film.landed();film.update(1.1);assert.deepEqual(lines,['arrival']);
    film.update(3);assert.deepEqual(lines,['arrival'],'no hands line cuts off the Boxer');
    film.update(8);assert.deepEqual(events.slice(0,2),['roar','crowd']);assert.deepEqual(lines,['arrival']);
    film.update(.6);assert.deepEqual(lines,['arrival','roar']);
    film.update(7);assert.deepEqual(lines,['arrival','roar'],'no English realm voice cuts off the reaction');
    assert.match(subtitles[0],/Hala, bai/);assert.match(subtitles.at(-1),/patay ko ani ron/);
    film.skip();assert.ok(events.includes('stop'));assert.ok(events.includes('restore'));assert.equal(rig.root.visible,true);
  } finally {Object.assign(CineOverlay,original);globalThis.window=originalWindow;globalThis.document=originalDocument;}
});

test('Boxer arrival recordings preload separately and use the normal mute and pitch controls', async () => {
  const {VoiceBank}=await vite.ssrLoadModule('/src/core/VoiceBank.ts');const {access}=await import('node:fs/promises');
  for(const name of ['arrival','roar'])await access(new URL(`../src/assets/voice/boxer/${name}.mp3`,import.meta.url));
  const bank=Object.create(VoiceBank.prototype),decoded=[],played=[];
  Object.assign(bank,{enabled:true,heroRate:.9,buffer:f=>{decoded.push(f);return Promise.resolve(null)},play:(...args)=>played.push(args)});
  bank.prepareArrival('boxer');assert.deepEqual(decoded.slice(0,2),['boxer/arrival.mp3','boxer/roar.mp3']);assert.equal(decoded.length,54);
  decoded.length=0;bank.prepareArrival('samurai');assert.deepEqual(decoded,['arrival/where.mp3','arrival/hands.mp3','arrival/realm.mp3']);
  bank.boxerArrival('arrival');bank.boxerArrival('roar');assert.deepEqual(played.map(x=>x[0].f),['boxer/arrival.mp3','boxer/roar.mp3']);assert.equal(played[0][4],.9);
  bank.enabled=false;bank.boxerArrival('roar');assert.equal(played.length,2);
});


test('villagers react in staggered, grounded paths without moving their interaction anchors', async () => {
  const {NpcActor}=await vite.ssrLoadModule('/src/world/NpcActor.ts');
  const {CAST,ROLE_META}=await vite.ssrLoadModule('/src/data/npcs.ts');
  const a=new NpcActor(CAST[0].villager1,ROLE_META.villager1,0,-4,0,3);
  const b=new NpcActor(CAST[0].villager2,ROLE_META.villager2,0,4,0,3);
  const focus=new THREE.Vector3(0,0,-8),ground=(x,z)=>.02*x,move=(p,dx,dz)=>{p.x+=dx;p.z+=dz};
  const anchorA=a.root.position.clone(),anchorB=b.root.position.clone();
  a.shout=()=>{};b.shout=()=>{};
  a.prepareIntro(0,ground,focus,move);b.prepareIntro(4,ground,focus,move);
  for(let i=0;i<10;i++){a.update(.1,focus,0);b.update(.1,focus,0)}
  assert.equal(a.rig.root.visible,true);assert.equal(b.rig.root.visible,true);assert.equal(a.rig.root.position.x,0);
  a.cueIntroCrowd();b.cueIntroCrowd();for(let i=0;i<8;i++){a.update(.1,focus,0);b.update(.1,focus,0)}
  assert.equal(a.intro.started,true);assert.equal(b.intro.started,true);assert.equal(b.intro.running,false);assert.equal(a.intro.running,true);
  for(let i=0;i<25;i++){a.update(.1,focus,0);b.update(.1,focus,0)}
  assert.ok(a.rig.root.position.x<0);assert.ok(b.rig.root.position.x>0);
  assert.ok(Math.abs(a.root.position.y+a.rig.root.position.y-ground(a.root.position.x+a.rig.root.position.x,0))<1e-6);
  assert.deepEqual(a.root.position.toArray(),anchorA.toArray());assert.deepEqual(b.root.position.toArray(),anchorB.toArray());
  a.restoreAfterIntro();b.restoreAfterIntro();assert.deepEqual(a.rig.root.position.toArray(),[0,0,0]);assert.deepEqual(b.rig.root.position.toArray(),[0,0,0]);assert.equal(a.intro,null);assert.equal(b.intro,null);a.dispose();b.dispose();
});

test('completed arrival restores the crowd and hands the camera back once', () => {
  const oldWindow=globalThis.window,oldDocument=globalThis.document;globalThis.window={innerWidth:1280,innerHeight:720};globalThis.document={body:{appendChild(){}},createElement:()=>({addEventListener(){},remove(){}})};
  const names=['begin','flash','say','showTitle','end'],old=Object.fromEntries(names.map(k=>[k,CineOverlay[k]]));names.forEach(k=>CineOverlay[k]=()=>{});
  try {
    let restored=0,finished=0,handed=0,stopped=0;const rig={root:new THREE.Group(),heroClass:'samurai',playActionAnimation(){},stopActionAnimation(){stopped++}};
    const player={rig,position:new THREE.Vector3(),facingYaw:0,setControlsEnabled(){},finishSkyfall(){}};
    const camera={camera:new THREE.PerspectiveCamera(),groundAt:()=>0,startCinematic(){},endCinematic(){},beginArrivalShot(){handed++}};
    const film=new ArrivalCinematic(player,camera,{arrival(){},stop(){}},{playMonsterRoar(){},playSlamBoom(){}},new THREE.Scene(),()=>null,()=>finished++,()=>{},()=>{},()=>restored++);
    film.start();film.landed();film.update(29);film.update(1);film.skip();assert.equal(film.active,false);assert.equal(restored,1);assert.equal(finished,1);assert.equal(handed,1);assert.equal(stopped,1);assert.equal(rig.root.visible,true);
  } finally {Object.assign(CineOverlay,old);globalThis.window=oldWindow;globalThis.document=oldDocument;}
});
