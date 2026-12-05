import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { access } from 'node:fs/promises';
const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
after(() => vite.close());
const {BoxerWalkingChatter} = await vite.ssrLoadModule('/src/systems/BoxerWalkingChatter.ts');
const {VoiceBank, BOXER_BARKS} = await vite.ssrLoadModule('/src/core/VoiceBank.ts');
const {CombatManager} = await vite.ssrLoadModule('/src/systems/CombatManager.ts');

test('walking chatter only counts actual walking time, spaces lines and retries when blocked', () => {
  const chatter = new BoxerWalkingChatter(() => 0); let lines = 0;
  const say = () => { lines++; return 2; };
  chatter.update(100, false, say); chatter.update(9, true, say); assert.equal(lines, 0);
  chatter.update(1, true, say); assert.equal(lines, 1);
  chatter.update(100, false, say); chatter.update(23, true, say); assert.equal(lines, 1);
  chatter.update(1, true, () => { lines++; return 0; }); assert.equal(lines, 2);
  chatter.update(1.9, true, say); assert.equal(lines, 2);
  chatter.update(.11, true, say); assert.equal(lines, 3);
});

test('walking and battle pools have all clips, vary, and obey mute, pitch and priority', async () => {
  for(const [kind,count] of [['boxer_walk',5],['boxer_battle',3]]) {
    assert.equal(BOXER_BARKS[kind].length,count);
    for (const clip of BOXER_BARKS[kind]) await access(new URL(`../src/assets/voice/${clip.f}`, import.meta.url));
  }
  const bank=Object.create(VoiceBank.prototype), played=[];
  Object.assign(bank,{enabled:true,man:null,lastPick:new Map(),heroFree:0,heroRate:.8,cur:null,play:(clip,priority,delay,gain,rate)=>{played.push({clip,priority,rate});return clip.d/rate}});
  bank.hero('boxer_walk',{force:true});bank.hero('boxer_walk',{force:true});
  assert.notEqual(played[0].clip.f,played[1].clip.f);assert.equal(played[0].rate,.8);
  bank.hero('boxer_battle',{force:true});assert.equal(played[2].priority,2);
  bank.enabled=false;assert.equal(bank.hero('boxer_battle',{force:true}),0);assert.equal(played.length,3);
});

test('duel entry triggers one Boxer reaction and lets the foe answer afterward, not for other heroes', () => {
  for (const cls of ['boxer','samurai']) {
    const spoken=[],foes=[];
    const fake={stats:{heroClass:cls,level:5},sound:{voices:{hero:(...args)=>{spoken.push(args);return 3}}},
      playerCooldowns:new Map(),enemyCooldowns:new Map(),companionSigCooldowns:new Map(),companions:{},
      uiHooks:{onCombatStart(){},onBattleLog(){}},buildUIState:()=>({}),foeBark:(kind,opts)=>foes.push([kind,opts.delay]),armStall(){}};
    const enemy={def:{attributes:{hp:50,maxHp:100},level:5,aiHealCharges:0,isBoss:false,name:'Foe'},isWildBeast:false};
    CombatManager.prototype.startDuel.call(fake,enemy,false);
    assert.equal(spoken.length,cls==='boxer'?1:0);
    if (cls==='boxer') assert.deepEqual(spoken[0],['boxer_battle',{force:true}]);
    assert.deepEqual(foes,[['engage',cls==='boxer'?3.25:0.5]]);
  }
});
