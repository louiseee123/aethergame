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
const {HERO_ASSET,assembleKnight}=await vite.ssrLoadModule('/src/world/chunky/ImportedHeroAssets.ts');
const {classDef}=await vite.ssrLoadModule('/src/data/classes.ts');
const {cloneWeapon}=await vite.ssrLoadModule('/src/data/weapons.ts');
const {FishingSequence}=await vite.ssrLoadModule('/src/systems/FishingSequence.ts');
const assets=new Map();
for(const name of new Set(Object.values(HERO_ASSET))){
 if(name==='Knight') {const parts=[];for(const n of ['Knight','Helmet','Sword']) {const b=fs.readFileSync(`public/assets/knight/${n}.glb`);parts.push(await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),''));}assets.set(name,assembleKnight(...parts));continue;}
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
  if(['samurai','marksman'].includes(cls)){assert.equal(head.children.filter(o=>o.name==='imported-face-eye').length,2);assert.ok(head.getObjectByName('imported-face-mouth'));}
  step(rig);assert.ok(full.currentName.startsWith('Idle') || full.currentName === 'Attacking_Idle',`${cls} idle`);
  step(rig,30,1);assert.ok(full.currentName.startsWith('Run'),`${cls} run`);
  rig.playActionAnimation(cls==='boxer'?'boxer_cross':'slash',1);step(rig);assert.equal(full.currentName,({boxer:'Attack2',marksman:'Bow_Shoot',mage:'Staff_Attack',celestial:'Staff_Attack',assassin:'Dagger_Attack',samurai:'Sword_Attack',cavalier:'Run_swordAttack'})[cls]);
  rig.playActionAnimation('hit',.5);step(rig);assert.equal(full.currentName,cls==='cavalier'?'Idle_swordRight':'RecieveHit');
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

test('loading hides the old class body, stale completions cannot reveal it, and failures restore the fallback', async () => {
 const pending=[];const loader=cls=>new Promise((resolve,reject)=>pending.push({cls,resolve,reject}));
 const rig=new CharacterRig({archetype:'ronin',coatColor:0x444444,trimColor:0xffffff,heroLoader:loader});
 assert.equal(rig.importedHeroState,'loading');assert.equal(rig.bodyPivot.visible,false);
 rig.setHeroClass('boxer');assert.equal(rig.bodyPivot.visible,false);assert.equal(pending.length,2);
 pending[0].resolve(assets.get('Warrior'));await new Promise(r=>setTimeout(r,0));
 assert.equal(rig.importedHeroState,'loading');assert.equal(rig.bodyPivot.visible,false);assert.equal(rig.usesFullImportedHero,false);
 pending[1].resolve(assets.get('Monk'));await new Promise(r=>setTimeout(r,0));
 assert.equal(rig.importedHeroState,'ready');assert.equal(rig.bodyPivot.visible,true);assert.equal(rig.usesFullImportedHero,true);
 let visible=0;rig.bodyPivot.traverse(o=>{if((o.isMesh||o.isSprite)&&o.visible)visible++});assert.equal(visible,0,'proxy meshes remain hidden after the model appears');
 rig.setHeroClass('mage');assert.equal(rig.bodyPivot.visible,false);assert.equal(rig.importedHeroState,'loading');
 const warning=console.warn;console.warn=()=>{};try {pending[2].reject(new Error('offline'));await new Promise(r=>setTimeout(r,0));} finally {console.warn=warning;}
 assert.equal(rig.importedHeroState,'fallback');assert.equal(rig.bodyPivot.visible,true);assert.equal(rig.usesFullImportedHero,false);
 rig.setHeroClass('assassin');assert.equal(rig.bodyPivot.visible,false);rig.disposeImportedHero();assert.equal(rig.bodyPivot.visible,true);
 pending[3].resolve(assets.get('Rogue'));await new Promise(r=>setTimeout(r,0));assert.equal(rig.usesFullImportedHero,false);
});

test('hero texture refinement preserves authored filtering and color space', async () => {
 const {improveModelTextures}=await vite.ssrLoadModule('/src/world/chunky/ModelQuality.ts');
 const texture=new THREE.Texture();texture.colorSpace=THREE.SRGBColorSpace;const oldFilter=texture.minFilter;
 const root=new THREE.Group();root.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({map:texture})));
 improveModelTextures(root);assert.equal(texture.anisotropy,8);assert.equal(texture.colorSpace,THREE.SRGBColorSpace);assert.equal(texture.minFilter,oldFilter);
});

test('every hero runs at a speed-sensitive cadence and uses a grounded dash pose before recovering',()=>{
 for(const cls of Object.keys(HERO_ASSET)){
  const {rig,full}=create(cls);step(rig,20,.7);const slow=full.current.timeScale;step(rig,20,1);assert.ok(full.current.timeScale>slow,cls);
  rig.playActionAnimation('dodge',.5);step(rig,12);assert.equal(full.inProxyPose,false,`${cls} keeps its own skeleton during the step`);assert.match(full.currentName,/^Run/,`${cls} uses its run clip`);full.model.updateMatrixWorld(true);
  full.model.traverse(o=>assert.ok(o.matrixWorld.elements.every(Number.isFinite),`${cls}: ${o.name}`));assert.ok(meshBounds(full.model)>-.08,`${cls} grounded`);
  step(rig,40);assert.equal(full.inProxyPose,false,`${cls} returns to locomotion`);rig.disposeImportedHero();
 }
});

test('legacy hero dash uses the original run skeleton, not distorted proxy IK',()=>{
 for(const cls of Object.keys(HERO_ASSET)){
  const a=create(cls),b=create(cls);
  step(a.rig,15,.8);step(b.rig,15,.8);a.rig.playActionAnimation('dodge',.34);
  for(let i=0;i<20;i++){
   step(a.rig,1,1.6);step(b.rig,1,1.6);assert.equal(a.full.inProxyPose,false,cls);
   a.full.model.traverse(bone=>{if(!bone.isBone)return;const expected=b.full.model.getObjectByName(bone.name);assert.ok(expected,`${cls}: ${bone.name}`);assert.ok(bone.quaternion.clone().normalize().angleTo(expected.quaternion.clone().normalize())<1e-4,`${cls}: ${bone.name} rotation`);assert.ok(bone.position.distanceTo(expected.position)<1e-5,`${cls}: ${bone.name} position`);});
  }
  step(a.rig,20,0);assert.equal(a.full.inProxyPose,false);a.rig.disposeImportedHero();b.rig.disposeImportedHero();
 }
});
