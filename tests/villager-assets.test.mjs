import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createServer } from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true},appType:'custom'});
after(()=>vite.close());
const {VillagerVisual,villagerKind,VILLAGER_RIG_HEIGHT}=await vite.ssrLoadModule('/src/world/VillagerAssets.ts');
const {ROLE_META,CAST}=await vite.ssrLoadModule('/src/data/npcs.ts');
globalThis.ProgressEvent=class ProgressEvent extends Event {constructor(type,options={}){super(type);Object.assign(this,options);}};
async function load(name) {
  const buf=fs.readFileSync(`public/assets/villagers/${name}.glb`);
  const jsonLength=buf.readUInt32LE(12), json=JSON.parse(buf.subarray(20,20+jsonLength).toString());
  delete json.images;delete json.textures;delete json.samplers;delete json.extensionsRequired;
  for(const m of json.materials??[]) {if(m.pbrMetallicRoughness){delete m.pbrMetallicRoughness.baseColorTexture;delete m.pbrMetallicRoughness.metallicRoughnessTexture;}delete m.normalTexture;delete m.occlusionTexture;delete m.emissiveTexture;}
  const raw=Buffer.from(JSON.stringify(json));const size=(raw.length+3)&~3;const chunk=Buffer.alloc(size,0x20);raw.copy(chunk);
  const binary=buf.subarray(20+jsonLength);const head=Buffer.alloc(20);head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(20+size+binary.length,8);head.writeUInt32LE(size,12);head.write('JSON',16);
  const data=Buffer.concat([head,chunk,binary]);return new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
}
test('CC0 villagers are rigged, animate and have independent instances and hand props',async()=>{
  for(const name of ['husband','wife','grandfather','grandmother']){
    const template=await load(name);const prop=new THREE.Group();prop.name='test-prop';
    const look={coat:0x427752,hair:0x704030,skin:0xc99a77};
    const first=new VillagerVisual(template,look,prop,false), second=new VillagerVisual(template,{coat:0xb53e4a},null,true);
    assert.equal(prop.parent.name,'hand_r');assert.ok(first.model.getObjectByName('Head'));
    // Bind-pose normalization is in NPC-rig space, before its normal 1.06x world scale.
    const bounds=new THREE.Box3().setFromObject(first.model);
    assert.ok(Math.abs(bounds.max.y-bounds.min.y-VILLAGER_RIG_HEIGHT)<1e-4, `${name} uses class-scale height`);
    assert.ok(Math.abs(bounds.min.y)<1e-4, `${name} stays grounded`);
    let a,b;first.model.traverse(o=>{if(o.isSkinnedMesh&&!a)a=o});second.model.traverse(o=>{if(o.isSkinnedMesh&&!b)b=o});
    assert.ok(a && b && a.geometry!==b.geometry && a.material!==b.material);
    const hand=first.model.getObjectByName('hand_r');first.update(.05,0,'none');const before=hand.getWorldPosition(new THREE.Vector3());
    for(let i=0;i<40;i++)first.update(.05,1,'none');first.model.updateMatrixWorld(true);
    assert.ok(hand.getWorldPosition(new THREE.Vector3()).distanceTo(before)>.01,`${name} animates`);
    first.update(.05,0,'talk');first.update(.05,0,'mine');first.update(.05,0,'wave');
    assert.ok(first.model.scale.x>0 && Number.isFinite(first.model.position.y));first.dispose();second.dispose();
  }
});
test('villager selection preserves sex and elder roles',()=>{
  assert.equal(villagerKind(CAST[0].captain.look,ROLE_META.captain),'wife');
  assert.equal(villagerKind(CAST[0].smith.look,ROLE_META.smith),'husband');
  assert.equal(villagerKind(CAST[0].elder.look,ROLE_META.elder),'grandfather');
  assert.equal(villagerKind({female:true,coat:0,trim:0},ROLE_META.elder),'grandmother');
});
