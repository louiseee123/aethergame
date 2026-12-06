import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { createServer } from 'vite';
const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
after(() => vite.close());
const { COMPANIONS_DB } = await vite.ssrLoadModule('/src/data/companions.ts');
const { ENEMIES_DB } = await vite.ssrLoadModule('/src/data/enemies.ts');
const { BACKYARD_SPAWNS, islandBeastId } = await vite.ssrLoadModule('/src/data/backyard.ts');
const { ISLANDS_DB } = await vite.ssrLoadModule('/src/data/islands.ts');
const { makeTerrain } = await vite.ssrLoadModule('/src/world/islands/Terrain.ts');
const { ImportedAnimal } = await vite.ssrLoadModule('/src/world/creature/ImportedAnimal.ts');
const { ImportedMonster } = await vite.ssrLoadModule('/src/world/monster/ImportedMonster.ts');
const { SoundManager } = await vite.ssrLoadModule('/src/core/SoundManager.ts');
const flush = () => new Promise(r => setTimeout(r, 0));
function template(names) {
  const scene = new THREE.Group(), mesh = new THREE.Mesh(new THREE.BoxGeometry(1,2,1),new THREE.MeshStandardMaterial());
  mesh.name = 'body'; mesh.position.y = 1; scene.add(mesh);
  return {scene, animations:names.map(name => new THREE.AnimationClip(name, 1, [new THREE.NumberKeyframeTrack('body.position[x]', [0,1], [0,1])]))};
}
test('new companions have tameable wild encounters on dry accessible starting-island ground without changing rotations', () => {
  const terrain = makeTerrain(0, ISLANDS_DB[0].palette);
  for (const id of ['sporeling', 'pricklet', 'sunwing']) {
    assert.ok(COMPANIONS_DB[id]); assert.equal(ENEMIES_DB[`wild_${id}`].wildSpeciesId, id);
    const spawn = BACKYARD_SPAWNS.find(s => s.definitionId === `wild_${id}`); assert.ok(spawn);
    for (const [x,z] of spawn.waypoints) {
      const h=terrain.height(x,z), wl=terrain.waterLevel;
      assert.ok(wl===null || h>=wl+.15); assert.ok(terrain.lakes.every(l=>Math.hypot(x-l.x,z-l.z)>=l.r+1.5));
      const dx=terrain.height(x+1.5,z)-terrain.height(x-1.5,z), dz=terrain.height(x,z+1.5)-terrain.height(x,z-1.5);
      assert.ok(Math.hypot(dx,dz)/3<=.6, `${id} waypoint ${x},${z}`);
    }
    assert.ok(!Array.from({length:10},(_,i)=>Array.from({length:5},(_,j)=>islandBeastId(i,j))).flat().includes(id));
  }
});
test('companion models have embedded data and usable authored animations', async () => {
  for (const [file, clips] of [['Mushroom',['Idle','Walk','Bite_Front','Death']],['Cactus',['Idle','Walk','Bite_Front','Death']],['YellowDragon',['Flying','Bite_Front','Death']]]) {
    const gltf=JSON.parse(await readFile(`public/assets/fantasy-creatures/${file}.gltf`,'utf8'));
    for (const clip of clips) assert.ok(gltf.animations.some(a=>a.name===clip),`${file} ${clip}`);
    assert.ok(gltf.buffers.every(b=>b.uri.startsWith('data:')));
    assert.ok(gltf.images.every(i=>i.uri?.startsWith('data:') || i.bufferView!==undefined));
  }
  for (const name of ['golem','demon']) {
    const file=await readFile(`public/assets/fantasy-creatures/${name}.glb`); assert.equal(file.toString('ascii',0,4),'glTF');
    const gltf=JSON.parse(file.subarray(20,20+file.readUInt32LE(12))); for(const clip of ['Death','Punch','HitReact']) assert.ok(gltf.animations.some(a=>a.name===clip));
  }
});
test('new imported creatures animate, preserve their materials, and clean up', async () => {
  const root=new THREE.Group(),fallback=new THREE.Group(),source=template(['Idle','Walk','Bite_Front','HitRecieve','Death']);root.add(fallback);
  const animal=new ImportedAnimal(root,fallback,COMPANIONS_DB.sporeling,'Mushroom',async()=>source);await flush();
  const model=root.getObjectByName('imported-companion-Mushroom');assert.ok(model);assert.equal(fallback.visible,false);
  animal.update(.1,.4);assert.equal(animal.name,'Walk');animal.playAction('pounce',.5);animal.update(.1,0);assert.equal(animal.name,'Bite_Front');
  animal.die();animal.update(.1,0);assert.equal(animal.name,'Death');animal.dispose();assert.equal(fallback.visible,true);
});
test('boss visual tracks combat, preserves anchors, and can be disposed before loading', async () => {
  const root=new THREE.Group(), fallback=new THREE.Group(), mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());
  const anchor=new THREE.Group();fallback.add(mesh,anchor);root.add(fallback);
  const source=template(['Idle','Walk','Punch','HitReact','Death']);
  const boss=new ImportedMonster(root,fallback,'demon',6,async()=>source);await flush();
  assert.equal(mesh.visible,false);assert.equal(anchor.visible,true);assert.ok(root.getObjectByName('imported-boss-demon'));
  boss.update(.1,{die:0,kind:'slam',walk:0},false);assert.equal(boss.name,'Punch');
  boss.update(.1,{die:.3,kind:null,walk:0},true);assert.equal(boss.name,'Death');
  boss.dispose();assert.equal(mesh.visible,true);assert.equal(root.getObjectByName('imported-boss-demon'),undefined);
  let resolve;const pending=new ImportedMonster(root,fallback,'demon',6,()=>new Promise(r=>resolve=r));pending.dispose();resolve(source);await flush();assert.equal(mesh.visible,true);assert.equal(root.getObjectByName('imported-boss-demon'),undefined);
});
test('roars use cached MP3s on the effects bus and retain procedural fallback on misses and mute', async () => {
  for (const n of ['deep','beast','dragon']) { const data=await readFile(`public/assets/monster-roars/${n}.mp3`);assert.ok(data.length>1000); }
  const sound=new SoundManager(), events=[];
  const param=()=>({value:0,setValueAtTime(v,t){events.push(['value',v,t]);this.value=v},linearRampToValueAtTime(v,t){events.push(['ramp',v,t])}});
  const ctx={currentTime:10,createBufferSource(){return {connect(){},start(...args){events.push(['start',...args])}}},createGain(){return {gain:param(),connect(dest){events.push(['bus',dest])}}}};
  sound.ensureContext=()=>ctx;sound.sfx={bus:true};sound.loadRoar=()=>{};sound.roarBuffers.set('deep',{duration:2});
  sound.voice=()=>events.push(['synth']);sound.playMonsterRoar(.5,'oni',true);
  assert.ok(events.some(e=>e[0]==='start' && e[3]===.65));assert.ok(events.some(e=>e[0]==='bus' && e[1]===sound.sfx));assert.ok(events.some(e=>e[0]==='value' && e[1]===.36));assert.ok(!events.some(e=>e[0]==='synth'));
  events.length=0;sound.playMonsterRoar(1,'drake');assert.ok(events.some(e=>e[0]==='synth'));
  events.length=0;sound.ensureContext=()=>null;sound.playMonsterRoar();assert.equal(events.length,0);
});
