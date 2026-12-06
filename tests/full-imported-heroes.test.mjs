import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {createServer} from 'vite';
globalThis.ProgressEvent = class ProgressEvent extends Event {constructor(type,options={}){super(type);Object.assign(this,options)}};
globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}}),fillRect(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},stroke(){},fill(){},set fillStyle(v){}})})};
const vite=await createServer({configFile:false,server:{middlewareMode:true},appType:'custom'});after(()=>vite.close());
const {CharacterRig}=await vite.ssrLoadModule('/src/world/CharacterRig.ts');
const {FullImportedHero}=await vite.ssrLoadModule('/src/world/chunky/FullImportedHero.ts');
const {HERO_ASSET}=await vite.ssrLoadModule('/src/world/chunky/ImportedHeroAssets.ts');
const {classDef}=await vite.ssrLoadModule('/src/data/classes.ts');
const {cloneWeapon}=await vite.ssrLoadModule('/src/data/weapons.ts');
const {FishingSequence}=await vite.ssrLoadModule('/src/systems/FishingSequence.ts');
const assets=new Map();
for(const name of new Set(Object.values(HERO_ASSET))){
 const json=JSON.parse(fs.readFileSync(`public/assets/quaternius-rpg/${name}.gltf`));delete json.images;delete json.textures;delete json.samplers;
 for(const mat of json.materials??[]){if(mat.pbrMetallicRoughness){delete mat.pbrMetallicRoughness.baseColorTexture;delete mat.pbrMetallicRoughness.metallicRoughnessTexture}delete mat.normalTexture;delete mat.occlusionTexture;delete mat.emissiveTexture;}
 assets.set(name,await new GLTFLoader().parseAsync(JSON.stringify(json),''));
}
function create(cls){const d=classDef(cls),rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});rig.setHeroClass(cls,d.swatches[0],d.glow);rig.equipWeaponModel(cloneWeapon(d.equip));const full=new FullImportedHero(assets.get(HERO_ASSET[cls]),rig,rig.ronin,cls);rig.importedHero=full;return {rig,full,d};}
function step(rig,n=15,speed=0,mounted=false){for(let i=0;i<n;i++)rig.updateLocomotion(1/60,speed,false,true,'melee',mounted);rig.root.updateMatrixWorld(true);}
function meshBounds(model){let min=Infinity;const point=new THREE.Vector3();model.traverse(o=>{if(!o.isSkinnedMesh)return;const p=o.geometry.attributes.position;for(let i=0;i<p.count;i++){point.fromBufferAttribute(p,i);o.applyBoneTransform(i,point);o.localToWorld(point);min=Math.min(min,point.y)}});return min;}
test('all seven playable classes use the full independent lab model, original equipment and original clips',()=>{
 for(const cls of Object.keys(HERO_ASSET)){
  const {rig,full}=create(cls),source=assets.get(HERO_ASSET[cls]);let sourceMesh,mesh;
  source.scene.traverse(o=>{if(o.isSkinnedMesh)sourceMesh=o});full.model.traverse(o=>{if(o.isSkinnedMesh)mesh=o});
  assert.ok(mesh && sourceMesh,cls);assert.notEqual(mesh.geometry,sourceMesh.geometry);assert.equal(mesh.geometry.index.count,sourceMesh.geometry.index.count,`${cls} uncut geometry`);
  assert.equal(full.model.parent,rig.root);assert.equal(rig.weaponModel.visible,false,`${cls} equipped weapon hidden`);
  if(cls==='boxer')assert.equal(full.weapon,null);else assert.ok(full.weapon?.visible,`${cls} original weapon visible`);
  const head=full.model.getObjectByName('Head');assert.ok(head);assert.deepEqual(head.scale.toArray(),source.scene.getObjectByName('Head').scale.toArray());
  step(rig);assert.ok(full.currentName.startsWith('Idle') || full.currentName === 'Attacking_Idle',`${cls} idle`);
  step(rig,30,1);assert.ok(full.currentName.startsWith('Run'),`${cls} run`);
  rig.playActionAnimation(cls==='boxer'?'boxer_cross':'slash',1);step(rig);assert.equal(full.currentName,({boxer:'Attack2',marksman:'Bow_Shoot',mage:'Staff_Attack',celestial:'Staff_Attack',assassin:'Dagger_Attack',samurai:'Sword_Attack',cavalier:'Sword_Attack'})[cls]);
  rig.playActionAnimation('hit',.5);step(rig);assert.equal(full.currentName,'RecieveHit');
  rig.playDeath(.5);step(rig,40);assert.equal(full.currentName,'Death',`${cls} stays dead`);rig.revive();step(rig);assert.notEqual(full.currentName,'Death');
  rig.playActionAnimation(cls==='boxer'?'ult_boxer_roll':'ult_iaido',2);step(rig,20);assert.ok(full.inProxyPose,`${cls} cinematic uses custom poses`);
  assert.ok(meshBounds(full.model)>-.08,`${cls} feet remain near ground`);
  assert.ok(rig.eyeWorld(new THREE.Vector3()).y>1,`${cls} camera tracks rendered head`);
  let disposed=0;mesh.geometry.addEventListener('dispose',()=>disposed++);rig.disposeImportedHero();assert.equal(disposed,1);assert.equal(full.model.parent,null);
 }
});
test('independent skeletons, weapon visibility and temporary fishing props survive load and cleanup',()=>{
 const a=create('samurai'),b=create('samurai');assert.notEqual(a.full.hand,b.full.hand);assert.notEqual(a.full.model.getObjectByName('Warrior_Sword').material,b.full.model.getObjectByName('Warrior_Sword').material);
 a.rig.setWeaponVisible(false);assert.equal(a.full.weapon.visible,false);assert.equal(b.full.weapon.visible,true);a.rig.setWeaponVisible(true);
 const scene=new THREE.Scene();scene.add(a.rig.root);const fish=new FishingSequence(scene,a.rig,new THREE.Vector3(0,0,5));
 assert.equal(a.full.weapon.visible,false);assert.ok(a.rig.actionHandSocket.getObjectByName('fishing-rod-in-hand'));step(a.rig,30);assert.ok(a.full.inProxyPose);
 fish.dispose();assert.equal(a.full.weapon.visible,true);assert.equal(a.rig.actionHandSocket.getObjectByName('fishing-rod-in-hand'),undefined);
 a.rig.disposeImportedHero();b.rig.disposeImportedHero();
});
test('a weapon temporarily hidden before an imported model arrives stays hidden until restored',()=>{
 const d=classDef('samurai'),rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});rig.equipWeaponModel(cloneWeapon(d.equip));
 const restore=rig.hideWeaponTemporarily();const full=new FullImportedHero(assets.get('Warrior'),rig,rig.ronin,'samurai');rig.importedHero=full;
 full.setWeaponVisible(rig.weaponRequestedVisible && rig.weaponTemporaryHides===0);assert.equal(full.weapon.visible,false);restore();assert.equal(full.weapon.visible,true);restore();assert.equal(full.weapon.visible,true);rig.disposeImportedHero();
});

test('Monk performs the Boxer ultimate with a real hand-attached revolver and baked afterimages',async()=>{
 const {SCRIPTS}=await vite.ssrLoadModule('/src/systems/ultScripts.ts');
 const {CombatVFX}=await vite.ssrLoadModule('/src/world/CombatVFX.ts');
 const {rig,full}=create('boxer'),scene=new THREE.Scene();scene.add(rig.root);
 rig.playActionAnimation('ult_boxer_roll',3);step(rig,20);
 const vfx=new CombatVFX(scene),cancel=vfx.spawnPoseAfterimage(rig.root),ghost=scene.getObjectByName('pose-afterimage');
 assert.ok(ghost && ghost.children.length>0,'full skinned Monk appears in afterimage');cancel?.();
 const H=new THREE.Vector3(),E=new THREE.Vector3(0,0,5),f=new THREE.Vector3(0,0,1),l=new THREE.Vector3(1,0,0),cam=new THREE.PerspectiveCamera();cam.position.set(2,1.6,4);
 let ghosts=0,cleaned=0;const c={hero:rig,H,E,f,l,cam,dist:5,foeR:.4,st:{},vfx:{spawnPoseAfterimage:()=>{ghosts++;return ()=>cleaned++}},sound:{voices:{stop(){}}},placeHeroSafe:(p,y)=>{rig.root.position.copy(p);rig.root.rotation.y=y}};
 SCRIPTS.boxer_roll.tick(c,.25,0);SCRIPTS.boxer_roll.tick(c,.56,0);
 const gun=rig.root.getObjectByName('boxer-ultimate-pistol');assert.ok(gun);assert.equal(gun.parent,full.actionSocket);assert.ok(gun.getObjectByName('boxer-pistol-muzzle'));
 SCRIPTS.boxer_roll.tick(c,.75,0);SCRIPTS.boxer_roll.end(c);assert.equal(gun.parent,null);assert.equal(ghosts,1);assert.equal(cleaned,1);rig.disposeImportedHero();
});

test('first-person arrival keeps proxy arms visible without showing the hidden equipped weapon',async()=>{
 const {ArrivalViewModel}=await vite.ssrLoadModule('/src/systems/ArrivalViewModel.ts');
 const {rig}=create('samurai'),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera();scene.add(rig.root);
 const view=new ArrivalViewModel(scene,camera,rig);let rendered=0;view.root.traverse(o=>{if(o.isMesh && o.visible)rendered++});assert.ok(rendered>5,'proxy arms are available for the first-person camera');
 assert.equal(rig.weaponModel.visible,false);view.dispose();rig.disposeImportedHero();
});
