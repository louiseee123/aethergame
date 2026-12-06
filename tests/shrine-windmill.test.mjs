import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true},appType:'custom'});after(()=>vite.close());
const { WorldEnvironment }=await vite.ssrLoadModule('/src/world/WorldEnvironment.ts');
const { buildVillageWindmill }=await vite.ssrLoadModule('/src/world/islands/VillageWindmill.ts');
const { PlayerController }=await vite.ssrLoadModule('/src/systems/PlayerController.ts');
const ctx=new Proxy({createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}})},{get:(o,k)=>o[k]??(()=>{}),set:(o,k,v)=>{o[k]=v;return true}});
globalThis.document={createElement:()=>({getContext:()=>ctx})};
globalThis.window={matchMedia:()=>({matches:false}),innerHeight:720,devicePixelRatio:1};

test('shrine dais supports the player and altar is solid without blocking prayer',()=>{
  const world=new WorldEnvironment(new THREE.Scene());
  for (const island of [0,1,2,4,5,9]) {
    if(island)world.rebuildForIsland(island);
    const center=world.interactables.find(o=>o.id==='mistwood_shrine');
    const base=world.terrain.height(-72,-32), top=base+.6;
    const p=new THREE.Vector3(-72,top,-29.5);
    assert.equal(world.getTerrainHeight(p.x,p.z),top);
    assert.equal(world.resolveHorizontalCollision(p,.5),false);
    assert.ok(p.distanceTo(center.position)<center.radius,'prayer can be reached');
    assert.equal(world.getTerrainHeight(-68.01,-28.01),world.terrain.height(-68.01,-28.01),'outside octagonal dais');
    const falling={position:new THREE.Vector3(-72,top+2,-29.5),world,isGrounded:false,velocityY:0,landingTimer:0,vfx:{spawnFootstepDust(){}}};
    for(let i=0;i<100&&!falling.isGrounded;i++)PlayerController.prototype.fall.call(falling,.016);
    assert.equal(falling.isGrounded,true);assert.ok(Math.abs(falling.position.y-top)<1e-6);
    const probe=new THREE.Vector3(-72,top,-29.5);assert.equal(world.moveWithCollision(probe,0,-5,.5),true);
    assert.ok(probe.z>=-32+.62+.5-1e-8,'cannot walk through altar');
    assert.ok(world.group.getObjectByName('shrine-altar'));
  }
});

test('windmill asset attaches its rotor, rotates, and ignores a stale asynchronous load',async()=>{
  let complete;const pending=new Promise(resolve=>complete=resolve);const scene=new THREE.Group(), funcs=[], collisions=[];
  const mill=buildVillageWindmill({group:scene,h:()=>3,collide:(...args)=>collisions.push(args),animate:f=>funcs.push(f),load:()=>pending});
  const fake=new THREE.Group(), fan=new THREE.Group();fan.name='building_windmill_top_fan_red';fake.add(fan);
  complete(fake);await pending;await new Promise(resolve=>setImmediate(resolve));
  assert.equal(fake.parent,mill);assert.equal(fake.name,'kaykit-windmill-model');assert.equal(fake.scale.x,6);
  assert.equal(mill.getObjectByName('windmill-fallback'),undefined);funcs[0](1);assert.ok(fan.rotation.z>0);
  assert.equal(collisions.length,1);assert.equal(collisions[0][5],true);
  let finish;const late=new Promise(resolve=>finish=resolve);const old=buildVillageWindmill({group:scene,h:()=>0,collide(){},animate(){},load:()=>late});
  old.removeFromParent();const mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());const oldModel=new THREE.Group();oldModel.add(mesh);let disposed=0;mesh.geometry.addEventListener('dispose',()=>disposed++);
  finish(oldModel);await late;await new Promise(resolve=>setImmediate(resolve));assert.equal(oldModel.parent,null);assert.equal(disposed,1);
});
