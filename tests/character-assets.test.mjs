import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const folder='public/assets/quaternius-rpg';
for (const [name,required] of Object.entries({Warrior:'Sword_Attack',Ranger:'Bow_Shoot',Wizard:'Spell1',Rogue:'Dagger_Attack',Cleric:'Staff_Attack',Monk:'Punch'})) {
  test(`${name} candidate is a self-contained, rigged animated model`,()=>{
    const doc=JSON.parse(fs.readFileSync(path.join(folder,`${name}.gltf`),'utf8'));
    assert.ok(doc.skins?.[0].joints.length>10);
    assert.ok(doc.meshes?.length>0);
    assert.ok(doc.animations.some(a=>a.name==='Idle'));
    // Monk calls its unarmed strike Attack, not Punch.
    assert.ok(doc.animations.some(a=>a.name===(name==='Monk'?'Attack':required)));
    for (const b of doc.buffers) assert.ok(b.uri?.startsWith('data:'),'no network-dependent buffers');
    for (const img of doc.images??[]) assert.ok(img.bufferView!==undefined || img.uri?.startsWith('data:'),'no network-dependent textures');
  });
}
