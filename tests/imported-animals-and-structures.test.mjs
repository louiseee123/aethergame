import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createServer} from 'vite';
import {readFile} from 'node:fs/promises';
const vite=await createServer({configFile:false,server:{middlewareMode:true},appType:'custom'});
after(()=>vite.close());
const {ImportedAnimal}=await vite.ssrLoadModule('/src/world/creature/ImportedAnimal.ts');
const {AnimalRig}=await vite.ssrLoadModule('/src/world/AnimalRig.ts');
const {COMPANIONS_DB}=await vite.ssrLoadModule('/src/data/companions.ts');
const {addDungeonPiece}=await vite.ssrLoadModule('/src/world/islands/ImportedStructure.ts');
const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
function template(){
  const scene=new THREE.Group();const mesh=new THREE.Mesh(new THREE.BoxGeometry(1,2,1),new THREE.MeshStandardMaterial({name:'Main',color:0x777777}));
  mesh.name='body';mesh.position.y=1;scene.add(mesh);
  const names=['Idle','Idle_2','Idle_2_HeadLow','Idle_Headlow','Walk','Gallop','Attack','Attack_Headbutt','Death'];
  return {scene,animations:names.map(name=>new THREE.AnimationClip(name,1,[new THREE.NumberKeyframeTrack('body.position[x]',[0,1],[0,1])]))};
}
test('imported companion owns independent geometry, drives actions, death, flash and cleanup',async()=>{
  const root=new THREE.Group(),fallback=new THREE.Group(),source=template();root.add(fallback);
  const animal=new ImportedAnimal(root,fallback,COMPANIONS_DB.timber_wolf,'wolf',async()=>source);
  await flush();const model=root.getObjectByName('imported-companion-wolf');assert.ok(model);assert.equal(fallback.visible,false);
  const body=model.getObjectByName('body');assert.notEqual(body.geometry,source.scene.children[0].geometry);assert.notEqual(body.material,source.scene.children[0].material);
  animal.update(.1,0);assert.equal(animal.name,'Idle');animal.update(.1,.5);assert.equal(animal.name,'Walk');animal.update(.1,1);assert.equal(animal.name,'Gallop');
  animal.playAction('pounce',.6);animal.update(.1,0,true);assert.equal(animal.name,'Attack');assert.ok(body.material.emissive.r>0);
  animal.playAction('hurt',.4);animal.update(.1,0);assert.equal(animal.name,'Idle');
  animal.die();animal.update(.1,0);assert.equal(animal.name,'Death');animal.revive();animal.setResting(true);animal.update(.1,0);assert.equal(animal.name,'Idle_2_HeadLow');
  let disposals=0;body.geometry.addEventListener('dispose',()=>disposals++);animal.dispose();animal.dispose();assert.equal(disposals,1);assert.equal(fallback.visible,true);assert.equal(root.getObjectByName('imported-companion-wolf'),undefined);
});
test('pending animals cannot attach after disposal; procedural stages and portrait opt-out remain available',async()=>{
  const root=new THREE.Group(),fallback=new THREE.Group();root.add(fallback);let resolve;
  const animal=new ImportedAnimal(root,fallback,COMPANIONS_DB.timber_wolf,'wolf',()=>new Promise(r=>resolve=r));animal.dispose();resolve(template());await flush();
  assert.equal(root.getObjectByName('imported-companion-wolf'),undefined);assert.equal(fallback.visible,true);
  const portrait=new AnimalRig(COMPANIONS_DB.timber_wolf,{imported:false});assert.equal(portrait.importedAnimal,null);portrait.dispose();
  globalThis.document={createElement:()=>({getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillRect(){}})})};
  try { const evolved=new AnimalRig({...COMPANIONS_DB.timber_wolf,stage:1});assert.equal(evolved.importedAnimal,null);evolved.dispose(); } finally { delete globalThis.document; }
});
test('dungeon decorations clone and normalize models and ignore detached or torn down roots',async()=>{
  const scene=new THREE.Scene(),parent=new THREE.Group();scene.add(parent);const source=template().scene;
  const anchor=addDungeonPiece(parent,'pillar_decorated',2,3,4,4,0,async()=>source);await flush();scene.updateMatrixWorld(true);
  const model=anchor.getObjectByName('kaykit-dungeon-model');assert.ok(model);const bounds=new THREE.Box3().setFromObject(model);assert.ok(Math.abs(bounds.min.y-3)<.001);assert.ok(Math.abs(bounds.max.y-7)<.001);
  assert.notEqual(model.children[0].geometry,source.children[0].geometry);
  let resolve;const stale=addDungeonPiece(parent,'wall_broken',0,0,0,2,0,()=>new Promise(r=>resolve=r));scene.remove(parent);resolve(source);await flush();assert.equal(stale.children.length,0);
});
test('bundled animal animations and dungeon details are self-contained glb files',async()=>{
  for(const kind of ['wolf','stag']){
    const file=await readFile(`public/assets/quaternius-animals/${kind}.glb`);assert.equal(file.toString('ascii',0,4),'glTF');
    const json=JSON.parse(file.subarray(20,20+file.readUInt32LE(12)).toString());const names=json.animations.map(a=>a.name);
    for(const name of ['Idle','Walk','Gallop','Death',kind==='wolf'?'Attack':'Attack_Headbutt'])assert.ok(names.includes(name),`${kind} ${name}`);
  }
  for(const kind of ['banner_patternA_red','banner_shield_brown','pillar_decorated','wall_broken']){
    const file=await readFile(`public/assets/kaykit-dungeon/${kind}.gltf.glb`);assert.equal(file.toString('ascii',0,4),'glTF');
  }
});
