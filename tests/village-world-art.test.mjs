import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
const vite = await createServer({configFile:false, server:{middlewareMode:true}, appType:'custom'});
after(() => vite.close());
const { WorldEnvironment } = await vite.ssrLoadModule('/src/world/WorldEnvironment.ts');
const height = (x,z,ground=0) => WorldEnvironment.prototype.getTerrainHeight.call({
  terrain:{height:()=>ground}, fishingDeckHeight:null,
}, x,z);
test('walkable plaza, road and side lanes match their raised paving', () => {
  assert.equal(height(5,6), .12);
  assert.equal(height(0,-15), .095);
  assert.equal(height(20.8,16.5), .06);
  assert.equal(height(-26,6.5), .06);
  assert.equal(height(0,-15,.2), .2, 'higher natural ground wins');
  assert.equal(height(100,100,-2), -2, 'do not clamp unrelated terrain to sea level');
  assert.equal(height(15,0), 0, 'no artificial step outside the paving');
});
function glb(path) {
  const b=readFileSync(path);
  assert.equal(b.toString('ascii',0,4),'glTF');
  return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString());
}
test('enemy model shares the villagers universal hand and comes with combat and death clips', () => {
  const model=glb('public/assets/quaternius-enemies/ranger.glb');
  const clips=glb('public/assets/quaternius-enemies/animations.glb');
  for(const name of ['hand_r','Head','Espada']) assert.ok(model.nodes.some(n=>n.name===name), name);
  for(const name of ['Idle_Loop','Walk_Loop','Jog_Fwd_Loop','Sword_Attack','Hit_Chest','Death01'])
    assert.ok(clips.animations.some(a=>a.name===name), name);
});
test('kit loot and nature models are bundled; chest has a separately hinged lid', () => {
  const chest=glb('public/assets/kaykit-dungeon/chest.glb');
  assert.ok(chest.nodes.some(n=>n.name==='chest_lid' && n.mesh!==undefined));
  for (const path of ['public/assets/kaykit-dungeon/barrel_large.gltf.glb','public/assets/quaternius-nature/Grass.glb',
    'public/assets/quaternius-nature/Bush_1.glb','public/assets/quaternius-nature/Rock_1.glb']) assert.ok(glb(path).meshes.length>0,path);
});

test('enemy visual retains the actual weapon and combat/death state, and cancels late loads', async () => {
  const THREE = await import('three');
  const { CharacterRig } = await vite.ssrLoadModule('/src/world/CharacterRig.ts');
  const { EnemyVisual } = await vite.ssrLoadModule('/src/world/EnemyVisual.ts');
  const { cloneWeapon } = await vite.ssrLoadModule('/src/data/weapons.ts');
  const makeTemplate = () => {
    const scene = new THREE.Group(), hand = new THREE.Group(); hand.name = 'hand_r'; scene.add(hand);
    const body = new THREE.Mesh(new THREE.BoxGeometry(1,2,.5),new THREE.MeshStandardMaterial()); body.position.y=1; scene.add(body);
    const sword=new THREE.Mesh(new THREE.BoxGeometry(.1,1,.1),new THREE.MeshStandardMaterial()); sword.name='Espada'; hand.add(sword);
    const names=['Idle_Loop','Walk_Loop','Jog_Fwd_Loop','Sprint_Loop','Sword_Attack','Punch_Jab','Punch_Cross','Roll','Hit_Chest','Death01'];
    return {scene,clips:names.map(name=>new THREE.AnimationClip(name,1,[]))};
  };
  const rig = new CharacterRig({archetype:'foe', coatColor:0x775533, trimColor:0xaa8844});
  rig.equipWeaponModel(cloneWeapon('iron_shortsword',0));
  const weapon = rig.visibleWeaponModel;
  const visual = new EnemyVisual(rig,0x775533,'melee',async()=>makeTemplate());
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(rig.root.getObjectByName('quaternius-enemy'));
  assert.equal(rig.weaponSocket.parent.name,'hand_r');
  assert.equal(rig.visibleWeaponModel,weapon);
  assert.equal(weapon.visible,true);
  assert.equal(rig.root.getObjectByName('Espada').visible,false);
  rig.playActionAnimation('slash',1); rig.updateLocomotion(.1,0,false,true,'melee'); visual.update(.1,0);
  assert.equal(rig.currentAction,'slash'); assert.equal(rig.weaponSocket.parent.name,'hand_r');assert.equal(visual.name,'Sword_Attack');assert.equal(visual.current.timeScale,1);
  rig.playActionAnimation('boxer_cross',.5);rig.updateLocomotion(.05,0,false,true,'melee');visual.update(.05,0);assert.equal(visual.name,'Punch_Cross');assert.equal(visual.current.timeScale,2);
  rig.playActionAnimation('dodge',.5);rig.updateLocomotion(.05,0,false,true,'melee');visual.update(.05,0);assert.equal(visual.name,'Roll');
  rig.stopActionAnimation();visual.update(.05,1);assert.equal(visual.name,'Sprint_Loop');
  rig.playDeath(); rig.updateLocomotion(.1,0,false,true,'melee'); visual.update(.1,0);
  assert.equal(rig.isDead,true);
  rig.revive(); rig.updateLocomotion(.1,0,false,false,'melee'); visual.update(.1,0); assert.equal(rig.isDead,false);
  visual.dispose();
  const other = new CharacterRig({archetype:'foe',coatColor:0,trimColor:0});
  let complete; const pending = new EnemyVisual(other,0,'melee',()=>new Promise(resolve=>complete=resolve));
  pending.dispose(); complete(makeTemplate()); await new Promise(resolve=>setImmediate(resolve));
  assert.equal(other.root.getObjectByName('quaternius-enemy'),undefined);
});
