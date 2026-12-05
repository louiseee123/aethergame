import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { createServer } from 'vite';
const vite = await createServer({configFile:false,server:{middlewareMode:true},appType:'custom'});
after(()=>vite.close());
const {boxerArt}=await vite.ssrLoadModule('/src/systems/boxerArts.ts');
const {CombatChoreography}=await vite.ssrLoadModule('/src/systems/CombatChoreography.ts');
const {TALENT_TREES}=await vite.ssrLoadModule('/src/data/talents.ts');
const {SKILLS_DB}=await vite.ssrLoadModule('/src/data/skills.ts');
const {BOXER_BARKS,VoiceBank}=await vite.ssrLoadModule('/src/core/VoiceBank.ts');
const choreo=new CombatChoreography({},{});
const boxer={human:{heroClass:'boxer'},beast:null}, mage={human:{heroClass:'mage'},beast:null};
const gloves={subType:'Gauntlet',category:'melee'};

test('all Boxer arts have contextual lines and punching or grounded guard poses', async () => {
  const ids=[...TALENT_TREES.boxer.map(n=>n.id),'spirit_jab','rift_cross','shatter_palm','phantom_barrage','wraithstep','ward_stance'];
  for(const id of ids){
    const skill=SKILLS_DB[id], art=boxerArt('boxer','Gauntlet',id);
    assert.ok(skill && art,id);const line=BOXER_BARKS[`boxer_art_${art.voice}`]?.[0];assert.ok(line?.d>0,id);
    await access(new URL(`../src/assets/voice/${line.f}`,import.meta.url));
    if(skill.powerMultiplier) assert.equal(choreo.chooseStrike(boxer,gloves,skill,0),art.strike,id);
    else assert.ok(art.pose,id);
    assert.equal(boxerArt('mage','Gauntlet',id),undefined);
    assert.equal(boxerArt('boxer','Spear',id),undefined);
  }
  assert.equal(boxerArt('boxer','Gauntlet','random'),undefined);
  const bank=Object.create(VoiceBank.prototype),played=[];
  Object.assign(bank,{enabled:true,man:null,lastPick:new Map(),heroFree:0,heroRate:1,play:clip=>{played.push(clip.f);return clip.d}});
  bank.hero('boxer_art_body',{force:true});assert.equal(played[0],'boxer/art_body.mp3');
  bank.enabled=false;bank.hero('boxer_art_jab',{force:true});assert.equal(played.length,1);
});

test('Boxer attacks use fist choreography and multi-hit timing while other classes keep theirs', () => {
  assert.deepEqual([0,1,2].map(i=>choreo.chooseStrike(boxer,gloves,undefined,i)),['boxer_jab','boxer_cross','boxer_hook']);
  assert.equal(choreo.chooseStrike(mage,gloves,SKILLS_DB.phantom_barrage,0),'spin_slash');
  assert.equal(choreo.impactCount(boxer,'boxer_jab'),1);
  assert.equal(choreo.impactCount(boxer,'boxer_combo'),2);
  assert.equal(choreo.impactCount(boxer,'boxer_flurry'),4);
  assert.notEqual(choreo.chooseStrike(mage,gloves,undefined,0),'boxer_jab');
});

test('Boxer flurry strikes four times without blade arcs or steel swooshes', async () => {
  const THREE=await import('three');const {TimeScale}=await vite.ssrLoadModule('/src/core/TimeScale.ts');
  let progress=0,steps=0;const hits=[],events=[];
  const attackerRig={heroClass:'boxer',get actionProgress(){return progress >= 1 ? -1 : progress;},playActionAnimation(action,dur){events.push(['action',action,dur]);}};
  const targetRig={playActionAnimation(){}};
  const attacker={root:new THREE.Group(),home:new THREE.Vector3(0,0,0),human:attackerRig,beast:null};
  const target={root:new THREE.Group(),home:new THREE.Vector3(0,0,4),human:targetRig,beast:null};
  const vfx={spawnAuraRing(){},spawnImpactSparks(){},spawnImpactPop(){},spawnDashTrail(){},startBladeTrail(){events.push(['blade'])},spawnSlashArc(){events.push(['slash'])}};
  const sound={playDodgeWhoosh(){events.push(['whoosh'])},playSwordSlash(){events.push(['steel'])},playHit(){},playMiss(){}};
  const old=globalThis.requestAnimationFrame,oldDt=TimeScale.frameDt;
  globalThis.requestAnimationFrame=fn=>{queueMicrotask(()=>{progress=++steps*.025;fn(steps)});return steps};TimeScale.frameDt=.016;
  try {
    const choreography=new CombatChoreography(vfx,sound);
    await choreography.attack(attacker,target,'boxer_flurry',{connects:true,reaction:'hit',crit:false,heavy:false,color:0xffffff,onImpact:(i,n)=>{hits.push([i,n]);}});
    assert.deepEqual(hits,[[0,4],[1,4],[2,4],[3,4]]);
    assert.equal(events[0][1],'boxer_flurry');assert.equal(events.filter(e=>e[0]==='whoosh').length,4);
    assert.ok(!events.some(e=>['slash','blade','steel'].includes(e[0])));
    assert.deepEqual(attacker.root.position.toArray(),attacker.home.toArray());
  } finally {globalThis.requestAnimationFrame=old;TimeScale.frameDt=oldDt;}
});

test('Boxer ultimate voices are bundled, predecoded and respect mute and selected pitch', async () => {
  const bank=Object.create(VoiceBank.prototype),decoded=[],played=[];
  Object.assign(bank,{enabled:true,heroRate:.7,buffer:f=>{decoded.push(f);return Promise.resolve(null)},play:(...args)=>played.push(args)});
  bank.prepareBoxerUltimate();assert.deepEqual(decoded,['boxer/ultimate_roll.mp3','boxer/ultimate_punchline.mp3']);
  for(const f of decoded)await access(new URL(`../src/assets/voice/${f}`,import.meta.url));
  bank.boxerUltimate('roll');bank.boxerUltimate('punchline');assert.deepEqual(played.map(a=>a[0].f),decoded);
  assert.equal(played[0][4],.7);assert.equal(played[1][4],.7);
  const {ULT}=await vite.ssrLoadModule('/src/world/ronin/ultBeats.ts');
  assert.ok(.69*ULT.boxer_roll.dur+played[1][0].d/.7 < ULT.boxer_roll.dur, 'punchline finishes even at the lowest pitch');
  bank.enabled=false;bank.boxerUltimate('roll');assert.equal(played.length,2);
});
