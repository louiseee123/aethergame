import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { createServer } from 'vite';
import * as THREE from 'three';

const vite = await createServer({ configFile:false, server:{middlewareMode:true}, appType:'custom' });
after(() => vite.close());
const { COMBOS, makeBoxerCombo, makeTrioCombo } = await vite.ssrLoadModule('/src/systems/comboScripts.ts');
const { VoiceBank, BOXER_BARKS, BOXER_COMBO_LINES } = await vite.ssrLoadModule('/src/core/VoiceBank.ts');
const { CineOverlay } = await vite.ssrLoadModule('/src/ui/CineOverlay.ts');

test('Boxer combo recordings are dedicated, bundled, predecoded and respect mute, pitch and no-repeat', async () => {
  const ordinary=new Set(Object.values(BOXER_BARKS).flat().map(c=>c.f));
  for(const clips of Object.values(BOXER_COMBO_LINES)) for(const clip of clips) {
    assert.ok(!ordinary.has(clip.f));assert.ok(clip.d>0 && clip.text);await access(new URL(`../src/assets/voice/${clip.f}`,import.meta.url));
  }
  // Even at the minimum supported playback rate the opening finishes before the
  // finale begins, and the finale can finish before the 12-second film ends.
  const slowest=.7, start=.015*12, finale=.57*12;
  assert.ok(start+Math.max(...Object.entries(BOXER_COMBO_LINES).filter(([kind])=>kind!=='finish').flatMap(([,clips])=>clips.map(c=>c.d)))/slowest<finale);
  assert.ok(finale+Math.max(...BOXER_COMBO_LINES.finish.map(c=>c.d))/slowest<12);
  const bank=Object.create(VoiceBank.prototype),prepared=[],played=[];
  Object.assign(bank,{enabled:true,heroRate:.9,lastPick:new Map(),buffer:f=>{prepared.push(f);return Promise.resolve(null)},
    play:(clip,priority,delay,gain,rate)=>{played.push({clip,priority,rate});return clip.d/rate}});
  bank.prepareBoxerCombo();assert.equal(prepared.length,8);
  assert.equal(bank.boxerCombo('hunt'),BOXER_COMBO_LINES.hunt[0].text);bank.boxerCombo('finish');bank.boxerCombo('finish');
  assert.notEqual(played[1].clip.f,played[2].clip.f);assert.equal(played[0].priority,9);assert.equal(played[0].rate,.9);
  bank.enabled=false;assert.equal(bank.boxerCombo('trio'),BOXER_COMBO_LINES.trio[0].text);assert.equal(played.length,3);
});

function context(heroClass='boxer') {
  const actions=[],voices=[],calls=[], H=new THREE.Vector3(0,0,-4), E=new THREE.Vector3(), f=new THREE.Vector3(0,0,1),l=new THREE.Vector3(1,0,0);
  const noopProxy = new Proxy({}, {get:(_o,key)=>(...args)=>{calls.push([key,...args])}});
  const beast={root:new THREE.Group(),headGroup:new THREE.Group(),playAction:(...v)=>calls.push(['beast',...v]),attackAction:()=> 'pounce'};
  beast.root.position.set(1,0,-3);
  const hero={heroClass,root:new THREE.Group(),playActionAnimation:(...v)=>actions.push(v)};hero.root.position.copy(H);
  const sound=new Proxy({voices:{boxerCombo:k=>{voices.push(k);return k},stop:()=>voices.push('stop')}}, {get:(o,k)=>o[k]??(()=>{})});
  const c={H,E,f,l,up:new THREE.Vector3(0,1,0),hp:H.clone(),fp:E.clone(),B:beast.root.position.clone(),bp:beast.root.position.clone(),beast,hero,
    foeNow:new THREE.Vector3(0,1,0),chest:new THREE.Vector3(0,1,-4),muzzle:new THREE.Vector3(),sg:1,k:1,foeR:.5,foeTop:2,foeMid:1,dist:4,gun:false,color:0xffaa44,st:{},u:0,
    sound,fx:noopProxy,vfx:noopProxy,cam:new THREE.PerspectiveCamera(),
    ringE(a,r,y,out=new THREE.Vector3()){return out.set(Math.sin(a)*r,y,-Math.cos(a)*r)},
    angE(p){return Math.atan2(p.x,-p.z)}, F_:(x,y,z)=>new THREE.Vector3(x,1+y,z),
    placeBeast(p,y){beast.root.position.copy(p);beast.root.rotation.y=y;this.bp.copy(p)},placeHero(p,y){hero.root.position.copy(p);hero.root.rotation.y=y;this.hp.copy(p)},gait(){},
    flash(){},frame(){},react(){},shake(){},stop(){},slow(){},line(){},trail(){calls.push(['bladeTrail'])},screenDir:()=>new THREE.Vector3(1,0,0)};
  return {c,actions,voices,calls};
}

test('every species gets Boxer team shots, themed lines, punch choreography and unchanged damage beats', () => {
  const themes={wolf:'hunt',serpent:'hunt',hawk:'sky',manta:'sky',lynx:'flame',dragon:'flame',bear:'crush',angler:'crush',stag:'aether',koi:'aether'};
  const originalSay=CineOverlay.say;CineOverlay.say=()=>{};
  try {
    for (const [species,base] of Object.entries(COMBOS)) {
      const film=makeBoxerCombo(base),{c,actions,voices,calls}=context();
      assert.equal(film.def.dur,12);assert.deepEqual(film.def.impacts,base.def.impacts);assert.equal(film.shares,base.shares);assert.equal(film.power,base.power);assert.equal(film.extra,base.extra);
      const keys=film.script.keys(c),last=base.def.impacts.at(-1);
      assert.ok(keys.some(k=>k.u===0&&k.cut));assert.ok(keys.some(k=>k.u===.10));assert.ok(keys.some(k=>k.u===last-.075&&k.cut));
      for(const key of keys) {assert.ok(key.p().toArray().every(Number.isFinite));assert.ok(key.l().toArray().every(Number.isFinite));}
      const cues=film.script.cues(c).sort((a,b)=>a.u-b.u);
      for(const cue of cues) cue.fn();
      assert.deepEqual(voices,[themes[species],'finish']);
      assert.ok(actions.some(([a])=>a.startsWith('boxer_')));assert.ok(!actions.some(([a])=>/slash|windup|cast|thrust|rapid/.test(a)),`${species} uses fists`);
      assert.ok(actions.some(([a])=>a==='boxer_combo'));
      for(let i=0;i<base.def.impacts.length;i++) film.script.hit(c,i,base.def.impacts.length);
      assert.ok(!calls.some(([key])=>key==='bladeTrail'),`${species} has no hero blade trail`);
      film.script.end(c);assert.equal(voices.at(-1),'stop');
    }
  } finally {CineOverlay.say=originalSay}
});

test('Boxer trio retains all three routes and gets its own voice while other heroes keep existing films', () => {
  const partner={root:new THREE.Group(),playAction(){},attackAction:()=> 'pounce'};partner.root.position.set(-1,0,-3);
  const base=makeTrioCombo(COMBOS.wolf,partner,0xffaa44,()=>{}),film=makeBoxerCombo(base,true,partner.root),{c,voices}=context();
  const originalSay=CineOverlay.say;CineOverlay.say=()=>{};
  try {
    const keys=film.script.keys(c);const cameraStart=keys[0].p().clone();partner.root.position.x-=3;assert.ok(keys[0].p().distanceTo(cameraStart)>.9, 'opening includes the second companion');partner.root.position.x+=3;const cues=film.script.cues(c);cues.find(x=>x.u===.015).fn();assert.deepEqual(voices,['trio']);
    c.u=.3;film.script.tick(c,c.u,.016);assert.ok(partner.root.position.distanceTo(new THREE.Vector3(-1,0,-3))>.1);
    assert.equal(film.def.tag,'Boxer + Two Companions');assert.deepEqual(film.def.impacts,base.def.impacts);
    const other=context('samurai');COMBOS.wolf.script.keys(other.c);COMBOS.wolf.script.cues(other.c).find(x=>x.u===.395).fn();
    assert.equal(other.actions.at(-1)[0],'slash');assert.equal(COMBOS.wolf.def.dur,6.8);
  } finally {CineOverlay.say=originalSay}
});

test('combat routes only Boxer duo and trio into the new film without generic combo barks', async () => {
  const {CombatManager}=await vite.ssrLoadModule('/src/systems/CombatManager.ts');
  for(const cls of ['boxer','samurai']) for(const trio of [false,true]) {
    const lines=[],staged=[],stop=new Error('stop after film begins');
    const animal=()=>({root:new THREE.Group(),cancelAction(){}});
    const rig=animal(),partnerRig=animal();
    const comp={activeCompanion:{nickname:'Buddy',attack:10,bond:10},activeDefinition:{species:'wolf',visual:{eyeOrGlowColor:0xeeeeee}},activeRig:rig};
    const partner=trio?{activeCompanion:{nickname:'Pal',attack:10,bond:10},activeDefinition:{species:'bear',visual:{eyeOrGlowColor:0xffaa00}},activeRig:partnerRig}:undefined;
    const fake={stats:{heroClass:cls,name:'Hero'},companions:comp,enemyCtrl:{position:new THREE.Vector3(),def:{name:'Enemy',attributes:{hp:0,defense:10}},triggerHitFlash(){},playDeath(){}},
      weapons:{equippedWeapon:{baseDamage:12}},createPlayerSnapshot:()=>({attributes:{attack:20}}),outgoingDamage:x=>x,
      combatantOf:()=>({}),sound:{voices:{hero:(...args)=>lines.push(args)}},
      uiHooks:{onBattleLog(){},onCombatStateUpdated(){},onFloatingText(){}},buildUIState:()=>({}),
      ultimate:{play:async (_opts,film)=>{staged.push(film);throw stop}}};
    await assert.rejects(CombatManager.prototype.executeCompanionCombo.call(fake,comp,partner),e=>e===stop);
    assert.equal(staged.length,1);assert.equal(staged[0].def.dur,cls==='boxer'?12:trio?6.6:6.8);
    assert.deepEqual(lines,cls==='boxer'?[]:[[trio?'trinity':'combo_wolf',{force:true}]]);
    assert.equal(comp.strikeControl,false);if(partner)assert.equal(partner.strikeControl,false);
  }
});
