import fs from 'node:fs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
after(() => vite.close());
const { CreatorPanel, adjacentClass } = await vite.ssrLoadModule('/src/ui/CreatorPanel.ts');
const { CLASS_ORDER, classDef } = await vite.ssrLoadModule('/src/data/classes.ts');

test('class carousel wraps in both directions through every class', () => {
  let current=CLASS_ORDER[0];const visited=[current];
  for(let i=1;i<CLASS_ORDER.length;i++){current=adjacentClass(current,1);visited.push(current);}
  assert.deepEqual(visited,CLASS_ORDER);
  assert.equal(adjacentClass(current,1),CLASS_ORDER[0]);
  assert.equal(adjacentClass(CLASS_ORDER[0],-1),CLASS_ORDER.at(-1));
  for(const cls of CLASS_ORDER)assert.equal(adjacentClass(adjacentClass(cls,1),-1),cls);
});

test('class selection updates defaults and previews once, preserving unrelated choices', () => {
  let paints=0;const changes=[];
  const fake={state:{cls:'samurai',coat:0,glow:0,weapon:'x',name:'Hero',look:{helm:2,skin:4}},open:'coat',paintAll(){paints++;},afterChange(v){changes.push(v)}};
  CreatorPanel.prototype.selectClass.call(fake,'boxer');
  assert.equal(fake.state.cls,'boxer');assert.equal(fake.state.weapon,classDef('boxer').equip);
  assert.equal(fake.state.coat,classDef('boxer').swatches[0]);assert.equal(fake.state.glow,classDef('boxer').glow);
  assert.equal(fake.state.name,'Hero');assert.equal(fake.state.look.skin,4);assert.equal(fake.state.look.helm,0);assert.equal(fake.open,null);
  assert.equal(paints,1);assert.deepEqual(changes,[true]);
  CreatorPanel.prototype.selectClass.call(fake,'boxer');assert.equal(paints,1);assert.deepEqual(changes,[true]);
});


test('creator omits helm choice while preserving saved helm and cloak controls', async () => {
  const text=fs.readFileSync('src/ui/CreatorPanel.ts','utf8');
  assert.doesNotMatch(text,/helm-opts|HELM_NAMES/);
  for(const id of ['cape-swatches','cape-style-opts','cloak-switch']) assert.ok(text.includes(id));
  const {sanitizeLook,randomLook}=await vite.ssrLoadModule('/src/data/heroLook.ts');
  assert.equal(sanitizeLook({helm:2}).helm,2);
  for(let i=0;i<30;i++) assert.equal(randomLook().helm,0);
});
