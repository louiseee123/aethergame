import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';
const vite = await createServer({configFile:false,server:{middlewareMode:true},appType:'custom'});
after(()=>vite.close());
const {buildVillageHome}=await vite.ssrLoadModule('/src/world/islands/VillageHomes.ts');
const {KITS}=await vite.ssrLoadModule('/src/world/islands/kits.ts');
const {attachImportedWeapon,disposeImportedWeapon,KAYKIT_WEAPON_ASSETS}=await vite.ssrLoadModule('/src/world/ronin/ImportedWeapon.ts');
const {WEAPONS_DB}=await vite.ssrLoadModule('/src/data/weapons.ts');
const {ENEMIES_DB}=await vite.ssrLoadModule('/src/data/enemies.ts');
const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
function template(){const root=new THREE.Group();const mesh=new THREE.Mesh(new THREE.BoxGeometry(1,2,1),new THREE.MeshStandardMaterial());mesh.position.y=1;root.add(mesh);return root;}
test('new weapons are registered, have distinct ids and keep their existing subtype and skills',()=>{
  for(const id of Object.keys(KAYKIT_WEAPON_ASSETS)) {
    const w=WEAPONS_DB[id];assert.ok(w && w.id===id);assert.ok(w.skillIds.length>0);assert.ok(w.visualStyle.barrelOrBladeLength>0);
    assert.ok(Object.values(ENEMIES_DB).some(enemy => enemy.lootTable.some(drop => drop.weaponId === id)), `${id} can be obtained`);
  }
  assert.equal(new Set(Object.keys(KAYKIT_WEAPON_ASSETS).map(id=>WEAPONS_DB[id].subType)).size,5);
});
test('weapon swap retains sockets, owns its clone and refuses stale loads',async()=>{
  const weapon=WEAPONS_DB.kaykit_watch_sword,root=new THREE.Group(),original=template(),fallback=template();root.add(fallback);
  let ready=0;attachImportedWeapon(weapon,root,[fallback],()=>true,()=>ready++,async()=>original);await flush();
  const replacement=root.getObjectByName('kaykit-weapon-model');assert.ok(replacement);assert.equal(fallback.children[0].visible,false);assert.equal(ready,1);
  assert.notEqual(replacement.children[0].geometry,original.children[0].geometry);
  let disposed=0;replacement.children[0].geometry.addEventListener('dispose',()=>disposed++);disposeImportedWeapon(root);assert.equal(disposed,1);
  const stale=new THREE.Group(),fb=template();stale.add(fb);attachImportedWeapon(weapon,stale,[fb],()=>false,undefined,async()=>original);await flush();
  assert.equal(stale.getObjectByName('kaykit-weapon-model'),undefined);assert.equal(fb.children[0].visible,true);
});
test('village homes replace their own fallback, fit their footprint and ignore late loads',async()=>{
  const scene=new THREE.Scene(),group=new THREE.Group();scene.add(group);const source=template();
  const home=buildVillageHome(group,KITS[0],10,3,5,0,6,5,4,10,async()=>source);
  assert.ok(home.getObjectByName('village-home-fallback'));await flush();
  const model=home.getObjectByName('polyfork-village-home');assert.ok(model);assert.equal(home.getObjectByName('village-home-fallback'),undefined);
  scene.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(model), size=box.getSize(new THREE.Vector3());
  assert.ok(size.x<=6 && size.z<=5 && size.y<=6);assert.ok(Math.abs(box.min.y-3)<.001);
  let resolve;const slow=new Promise(r=>{resolve=r});const stale=buildVillageHome(group,KITS[0],0,0,0,0,6,5,4,11,()=>slow);group.remove(stale);resolve(source);await flush();
  assert.equal(stale.getObjectByName('polyfork-village-home'),undefined);assert.ok(stale.getObjectByName('village-home-fallback'));
});
