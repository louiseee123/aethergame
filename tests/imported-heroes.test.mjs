import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer } from 'vite';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

globalThis.ProgressEvent = class ProgressEvent extends Event { constructor(type, options={}) { super(type); Object.assign(this, options); } };
globalThis.document = { createElement(type) {
  assert.equal(type, 'canvas');
  return { width: 0, height: 0, getContext() { return {
    createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }),
    fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, stroke() {}, fill() {}, set fillStyle(_value) {},
  }; } };
} };
const vite = await createServer({configFile:false,server:{middlewareMode:true},appType:'custom'});
after(() => vite.close());
const { CharacterRig } = await vite.ssrLoadModule('/src/world/CharacterRig.ts');
const { ImportedHeroPose } = await vite.ssrLoadModule('/src/world/chunky/ImportedHeroPose.ts');
const { HERO_ASSET } = await vite.ssrLoadModule('/src/world/chunky/ImportedHeroAssets.ts');
const { CombatVFX } = await vite.ssrLoadModule('/src/world/CombatVFX.ts');
const { classDef } = await vite.ssrLoadModule('/src/data/classes.ts');
const { cloneWeapon } = await vite.ssrLoadModule('/src/data/weapons.ts');
const { DEFAULT_LOOK } = await vite.ssrLoadModule('/src/data/heroLook.ts');
const { ULT, ultFor } = await vite.ssrLoadModule('/src/world/ronin/ultBeats.ts');
async function load(name) {
  const gltf = JSON.parse(fs.readFileSync(`public/assets/quaternius-rpg/${name}.gltf`));
  // Textures are irrelevant for node-side skeleton checks and require browser image APIs.
  delete gltf.images; delete gltf.textures; delete gltf.samplers;
  for (const mat of gltf.materials ?? []) {
    if (mat.pbrMetallicRoughness) { delete mat.pbrMetallicRoughness.baseColorTexture; delete mat.pbrMetallicRoughness.metallicRoughnessTexture; }
    delete mat.normalTexture; delete mat.occlusionTexture; delete mat.emissiveTexture;
  }
  return (await new GLTFLoader().parseAsync(JSON.stringify(gltf), '')).scene;
}
const templates = new Map();
// ImportedHeroPose is the legacy RPG-body adapter; Cavalier now uses FullImportedHero's knight adapter.
for (const name of new Set(Object.values(HERO_ASSET).filter(name=>name!=='Knight'))) templates.set(name, await load(name));
function finite(object) {
  object.updateWorldMatrix(true,true);
  object.traverse(o => assert.ok(o.matrixWorld.elements.every(Number.isFinite), o.name || o.type));
}

test('imported bodies and scaled heads follow class poses while preserving attachments and ornaments', () => {
  for (const cls of ['samurai','marksman','mage','assassin','celestial']) {
    const d = classDef(cls), rig = new CharacterRig({archetype:'ronin', coatColor:d.swatches[0],trimColor:d.glow});
    rig.setHeroClass(cls,d.swatches[0],d.glow); const weapon=cloneWeapon(d.equip); rig.equipWeaponModel(weapon);
    const template=templates.get(HERO_ASSET[cls]);
    const copy = new ImportedHeroPose(template,rig,rig.ronin,cls);
    copy.setAppearance(d.swatches[0], {...DEFAULT_LOOK, armor:2, trim:1, skin:3});
    assert.equal(copy.model.parent,rig.bodyPivot);
    assert.ok(rig.weaponModel?.parent === rig.weaponSocket, `${cls} real weapon socket survives`);
    const head = copy.model.getObjectByName('Head');
    assert.ok(head && Math.abs(head.scale.x - .65) < .001, `${cls} head is scaled to suit the body`);
    const originalHead = template.getObjectByName('Head');
    assert.ok(originalHead.scale.x > head.scale.x, `${cls} cached template stays unscaled`);
    let bodyMesh; copy.model.traverse(o => { if (o.isSkinnedMesh) bodyMesh=o; });
    const headIndex = bodyMesh.skeleton.bones.indexOf(head), idx = bodyMesh.geometry.index;
    const si = bodyMesh.geometry.attributes.skinIndex, sw = bodyMesh.geometry.attributes.skinWeight;
    let headVertices=0;
    for (let i=0; i<idx.count; i++) { const v=idx.getX(i); for (let k=0; k<4; k++) if(si.getComponent(v,k)===headIndex && sw.getComponent(v,k)>.5){headVertices++;break;} }
    assert.ok(headVertices > 20, `${cls} head geometry remains present instead of being cut away`);
    const ornaments = rig.ronin.importedHeadOrnaments();
    assert.equal(ornaments.parent.visible, true, `${cls} eye effect parent remains available`);
    copy.suppressOldBody();
    for (const part of ornaments.parts) part.traverse(o => {
      if (o.isMesh || o.isSprite) assert.equal(o.visible,false,`${cls} old headwear is hidden`);
    });
    rig.equipHeadgearDefinition({visual:{headStyle:'helm'}});
    assert.equal(rig.headgearSocket.children.length,0,`${cls} equipped helm visuals stay hidden`);
    for (const name of ['jointed-sode','jointed-pauldron']) for (const arm of [rig.leftArm,rig.rightArm]) {
      const old=arm.getObjectByName(name); if(old) old.traverse(o=>{if(o.isMesh)assert.equal(o.visible,false,`${cls} old shoulder shell is hidden`)});
    }
    if (['samurai','marksman'].includes(cls)) {
      const eyes = head.children.filter(o => o.name === 'imported-face-eye');
      assert.equal(eyes.length, 2, `${cls} blank source face has fitted eyes`);
      assert.equal(head.children.filter(o => o.name === 'imported-face-brow').length, 2);
      assert.ok(head.getObjectByName('imported-face-mouth'));
    }
    assert.equal(template.getObjectByName('imported-hero-model'),undefined, 'template is not modified');
    if(cls==='celestial') assert.equal(rig.root.getObjectByName('celestial-wing-left'),undefined);
    for(const [speed,crouch,combat] of [[0,false,false],[1,false,false],[0,true,false],[0,false,true]]) {
      for(let i=0;i<25;i++){ rig.updateLocomotion(1/60,speed,crouch,combat,weapon.category); copy.update(); }
      finite(copy.model);
      const h = head.getWorldPosition(new THREE.Vector3()), n = head.parent.getWorldPosition(new THREE.Vector3());
      assert.ok(h.distanceTo(n) < .2, `${cls} head stays connected to its neck while moving`);
    }
    const ult = ULT[ultFor(weapon.subType,weapon.category,cls)];
    for(const action of ['guard','hit',ult.action]) {
      rig.playActionAnimation(action,ult.dur || 1);
      for(let i=0;i<60;i++) {rig.updateLocomotion(1/30,0,false,true,weapon.category);copy.update();}
      finite(copy.model);
      const h = head.getWorldPosition(new THREE.Vector3()), n = head.parent.getWorldPosition(new THREE.Vector3());
      assert.ok(h.distanceTo(n) < .2, `${cls} head stays connected during ${action}`);
    }
    for (const side of ['L','R']) {
      const arm = rig.bodyPivot.getObjectByName(`imported-${side}-arm`);
      assert.ok(arm && arm.visible && arm.geometry.attributes.position.count > 30, `${cls} imported ${side} arm exists`);
      assert.ok(Array.from(arm.geometry.attributes.position.array).every(Number.isFinite), `${cls} ${side} arm vertices are finite`);
      let disposed = 0; arm.geometry.addEventListener('dispose',()=>disposed++);
      arm.userData.testDisposal = () => disposed;
    }
    const arms = ['L','R'].map(side=>rig.bodyPivot.getObjectByName(`imported-${side}-arm`));
    const beforeArm = Array.from(arms[0].geometry.attributes.position.array);
    rig.playActionAnimation('hit',1); rig.updateLocomotion(.2,1,false,true,weapon.category); copy.update();
    assert.notDeepEqual(Array.from(arms[0].geometry.attributes.position.array), beforeArm, `${cls} arm follows animated pivots`);
    copy.suppressOldBody();
    assert.ok(rig.weaponModel?.visible, `${cls} weapon remains visible`);
    assert.ok(arms.every(a=>a.visible));
    let body;copy.model.traverse(o=>{if(o.isSkinnedMesh)body=o});
    assert.ok(body && body.geometry !== template.getObjectByName(body.name)?.geometry);
    let disposed=0; body.geometry.addEventListener('dispose',()=>disposed++);
    copy.dispose(); copy.dispose(); assert.equal(disposed,1); assert.equal(copy.model.parent,null);
    assert.equal(ornaments.parent.visible, false, 'old ornament parent restored after disposal');
    assert.ok(arms.every(a=>a.userData.testDisposal() === 1), `${cls} imported arms disposed once`);
    assert.ok(!rig.weaponModel || rig.weaponModel.parent===rig.weaponSocket);
  }
});

test('frozen afterimages bake skinned positions, do not follow their source, and dispose only owned geometry', () => {
  const d=classDef('mage'), rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});
  rig.setHeroClass('mage',d.swatches[0],d.glow);
  const copy=new ImportedHeroPose(templates.get('Wizard'),rig,rig.ronin,'mage');
  rig.updateLocomotion(.016,0,false,true,'magic');copy.update();
  const scene=new THREE.Scene();scene.add(rig.root);const vfx=new CombatVFX(scene);
  const release=vfx.spawnPoseAfterimage(rig.root), ghost=scene.getObjectByName('pose-afterimage');
  let live;copy.model.traverse(o=>{if(o.isSkinnedMesh)live=o});
  const baked=ghost.children.find(o=>o.geometry !== live.geometry && o.geometry.attributes.position.count===live.geometry.attributes.position.count);
  assert.ok(baked, 'skinned body is present as a static baked mesh');
  const liveArm=rig.bodyPivot.getObjectByName('imported-L-arm');
  const bakedArm=ghost.children.find(o=>o.geometry !== liveArm.geometry && o.geometry.attributes.position.count===liveArm.geometry.attributes.position.count);
  assert.ok(bakedArm, 'dynamic imported arm is frozen into the afterimage');
  const beforeArm=Array.from(bakedArm.geometry.attributes.position.array);
  const before=Array.from(baked.geometry.attributes.position.array);
  rig.playActionAnimation('cast',1);rig.updateLocomotion(.3,0,false,true,'magic');copy.update();
  assert.deepEqual(Array.from(baked.geometry.attributes.position.array),before);
  assert.deepEqual(Array.from(bakedArm.geometry.attributes.position.array),beforeArm);
  let disposed=0; baked.geometry.addEventListener('dispose',()=>disposed++);release();release();assert.equal(disposed,1);
  copy.dispose();
});


test('casting gestures and offhand weapons remain available with imported arms', () => {
  for (const cls of ['mage','assassin','celestial']) {
    const d=classDef(cls), rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});
    rig.setHeroClass(cls,d.swatches[0],d.glow); rig.equipWeaponModel(cloneWeapon(d.equip));
    const copy=new ImportedHeroPose(templates.get(HERO_ASSET[cls]),rig,rig.ronin,cls);
    rig.ronin.setCastingHandOpen(true); copy.suppressOldBody(); copy.update();
    const palm=rig.leftArm.getObjectByName('casting-open-hand');
    if (cls !== 'assassin') assert.ok(palm?.visible, `${cls} authored open hand is visible`);
    if (rig.offhandWeaponModel) assert.ok(rig.offhandWeaponModel.visible, `${cls} offhand weapon is retained`);
    for(const side of ['L','R']) assert.ok(Array.from(rig.bodyPivot.getObjectByName(`imported-${side}-arm`).geometry.attributes.position.array).every(Number.isFinite));
    rig.ronin.setCastingHandOpen(false);copy.update();if (palm) assert.equal(palm.visible,false);
    copy.dispose();
  }
});

test('cape controls and geometry ownership work for imported classes and Boxer', () => {
  for(const cls of ['samurai','mage','celestial','boxer']) {
    const d=classDef(cls), rig=new CharacterRig({archetype:'ronin',coatColor:d.swatches[0],trimColor:d.glow});
    rig.setHeroClass(cls,d.swatches[0],d.glow);
    const cape=rig.root.getObjectByName('flowing-cape-surface');
    assert.equal(cape.userData.sourceAsset,'KayKit Adventurers cape CC0');
    const group=cape.parent;
    rig.setLook({...DEFAULT_LOOK,cloak:false}); assert.equal(group.visible,false);
    const originalColor=cape.material.color.getHex();
    rig.setLook({...DEFAULT_LOOK,cloak:true,capeColor:2,capeStyle:2}); assert.equal(group.visible,true);
    assert.notEqual(cape.material.color.getHex(),originalColor, `${cls} cape dye changes`);
    assert.ok(group.scale.y < 1, `${cls} shortened cape`);
    const position=Array.from(cape.geometry.attributes.position.array);
    for(let i=0;i<45;i++) rig.updateLocomotion(1/60,1,false,true,'sword');
    assert.notDeepEqual(Array.from(cape.geometry.attributes.position.array),position, `${cls} cape animates`);
    let disposed=0;cape.geometry.addEventListener('dispose',()=>disposed++);
    rig.setHeroClass(cls==='boxer'?'mage':'boxer');assert.equal(disposed,1);
  }
});
