import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

// Use the project's own TS loader, so tests need no extra runtime dependencies.
const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
after(() => vite.close());
const { CharacterStats } = await vite.ssrLoadModule('/src/systems/CharacterStats.ts');
const { TALENT_TREES } = await vite.ssrLoadModule('/src/data/talents.ts');
const { SKILLS_DB } = await vite.ssrLoadModule('/src/data/skills.ts');
const { WeaponManager } = await vite.ssrLoadModule('/src/systems/WeaponManager.ts');
const { TurnManager } = await vite.ssrLoadModule('/src/systems/TurnManager.ts');
const { effectiveCritChance, effectiveCritDamage } = await vite.ssrLoadModule('/src/systems/DamageCalculator.ts');
const classes = ['samurai', 'marksman', 'cavalier', 'mage', 'assassin', 'celestial', 'boxer'];

test('each class has six connected branches and playable unique skills', () => {
  for (const cls of classes) {
    const tree = TALENT_TREES[cls];
    assert.equal(tree.length, 18, cls);
    assert.equal(new Set(tree.map(n => n.branch)).size, 6, cls);
    assert.equal(new Set(tree.map(n => n.skill.name)).size, 18, cls);
    for (let i = 0; i < tree.length; i += 3) {
      assert.equal(tree[i + 1].prerequisite, tree[i].id);
      assert.equal(SKILLS_DB[tree[i].id], tree[i].skill);
      assert.equal(SKILLS_DB[tree[i + 1].id], tree[i + 1].skill);
      assert.equal(tree[i + 2].prerequisite, tree[i + 1].id);
      assert.equal(SKILLS_DB[tree[i + 2].id], tree[i + 2].skill);
    }
    const weapons = new WeaponManager();
    weapons.startKit(cls);
    assert.equal(weapons.canUse(weapons.equippedWeapon), true, cls);
  }
});

test('points, prerequisites, class restrictions and four-slot assignment survive save/load', () => {
  for (const cls of classes) {
    const s = new CharacterStats(); s.heroClass = cls; s.level = 5;
    const [a, b] = TALENT_TREES[cls];
    assert.equal(s.learnTalent(b.id), false); // prerequisite
    assert.equal(s.learnTalent(a.id), true);
    assert.equal(s.learnTalent(a.id), false); // duplicate
    assert.equal(s.learnTalent(b.id), true);
    assert.equal(s.learnTalent(TALENT_TREES[cls === 'mage' ? 'samurai' : 'mage'][0].id), false);
    assert.equal(s.assignTalent(b.id, 3), true);
    assert.equal(s.talentSlots[3], b.id);
    assert.equal(s.talentPoints, 1);
    const loaded = new CharacterStats(); loaded.deserialize(s.serialize());
    assert.deepEqual(loaded.talentSlots, s.talentSlots);
    assert.deepEqual(loaded.talentUnlocked, s.talentUnlocked);
    loaded.resetTalents();
    assert.equal(loaded.talentPoints, 3);
    assert.deepEqual(loaded.talentSlots, [null, null, null, null]);
  }
});

test('legacy saves receive retroactive points without changing stats or weapon arts', () => {
  const initial = new CharacterStats(); initial.level = 15;
  const legacy = initial.serialize(); delete legacy.talentSlots; delete legacy.talentUnlocked;
  const loaded = new CharacterStats(); loaded.deserialize(legacy);
  assert.equal(loaded.talentPoints, 8);
  assert.deepEqual(loaded.base, initial.base);
  assert.deepEqual(loaded.talentSlots, [null, null, null, null]);
});

test('skill priority and critical curves remain bounded', () => {
  const quick = TALENT_TREES.celestial[0].skill;
  assert.equal(TurnManager.resolveActionPriority({ actor: 'player', type: 'skill', skillId: quick.id, priority: 0 }), 1);
  assert.equal(effectiveCritChance(10), 10);
  assert.ok(effectiveCritChance(1000) <= 65);
  assert.equal(effectiveCritDamage(1.6), 1.6);
  assert.ok(effectiveCritDamage(100) <= 2.5);
});

test('old or malformed skill data cannot equip foreign, duplicate or unearned nodes', () => {
  const s = new CharacterStats(); s.heroClass = 'celestial'; s.level = 1;
  const data = s.serialize();
  data.talentUnlocked = [TALENT_TREES.mage[0].id, TALENT_TREES.celestial[1].id, TALENT_TREES.celestial[0].id, TALENT_TREES.celestial[2].id];
  data.talentSlots = [TALENT_TREES.celestial[0].id, TALENT_TREES.celestial[0].id, TALENT_TREES.mage[0].id, TALENT_TREES.celestial[1].id];
  const restored = new CharacterStats(); restored.deserialize(data);
  assert.deepEqual(restored.talentUnlocked, [TALENT_TREES.celestial[0].id]);
  assert.deepEqual(restored.talentSlots, [TALENT_TREES.celestial[0].id, null, null, null]);
  assert.equal(restored.talentPoints, 0);
});

test('rank level gates and slot swap, clear and reassignment', () => {
  const s = new CharacterStats(); s.heroClass = 'samurai'; s.level = 3;
  const [first, second, mastery, other] = TALENT_TREES.samurai;
  assert.equal(s.learnTalent(first.id), true);
  assert.equal(s.learnTalent(second.id), false); // prerequisite met, but level too low
  assert.equal(s.learnTalent(other.id), true);
  assert.deepEqual(s.talentSlots, [first.id, other.id, null, null]);
  assert.equal(s.assignTalent(first.id, 1), true);
  assert.deepEqual(s.talentSlots, [other.id, first.id, null, null]);
  assert.equal(s.assignTalent(first.id, 1), true);
  assert.deepEqual(s.talentSlots, [other.id, null, null, null]);
  assert.equal(s.assignTalent(first.id, 3), true);
  assert.deepEqual(s.talentSlots, [other.id, null, null, first.id]);
  assert.equal(s.assignTalent(first.id, 4), false);
  s.level = 5;
  assert.equal(s.learnTalent(second.id), true);
});


test('masteries require level nine and both preceding ranks, and survive serialization', () => {
  for (const cls of classes) {
    const s = new CharacterStats(); s.heroClass = cls; s.level = 7;
    const [first, second, mastery] = TALENT_TREES[cls];
    assert.equal(s.learnTalent(first.id), true);
    assert.equal(s.learnTalent(mastery.id), false);
    assert.equal(s.learnTalent(second.id), true);
    assert.equal(s.learnTalent(mastery.id), false);
    s.level = 9;
    assert.equal(s.learnTalent(mastery.id), true);
    const restored = new CharacterStats(); restored.deserialize(s.serialize());
    assert.ok(restored.talentUnlocked.includes(mastery.id));
    s.level = 99; s.resetTalents(); assert.equal(s.talentPoints, 18);
  }
});

test('Ascendant and post-forge resonance raise real damage and round-trip in old and new saves', async () => {
  const { getEffectiveWeaponDamage } = await vite.ssrLoadModule('/src/data/weapons.ts');
  const w = new WeaponManager(); const item = w.equippedWeapon;
  item.rarity = 'Mythic';
  assert.equal(w.canAscendRarity(0).canAscend, false);
  assert.equal(w.resonateWeapon(0), false);
  item.upgradeLevel = 5;
  const base = getEffectiveWeaponDamage(item);
  assert.equal(w.ascendWeaponRarity(0).success, true);
  assert.equal(item.rarity, 'Ascendant');
  assert.ok(getEffectiveWeaponDamage(item) > base);
  const ascDamage = getEffectiveWeaponDamage(item);
  for (let i = 0; i < 5; i++) assert.equal(w.resonateWeapon(0), true);
  assert.equal(w.resonateWeapon(0), false);
  assert.ok(getEffectiveWeaponDamage(item) > ascDamage);
  const restored = new WeaponManager(); restored.deserialize(w.serialize());
  assert.equal(restored.equippedWeapon.resonanceLevel, 5);
  assert.equal(restored.equippedWeapon.rarity, 'Ascendant');
  assert.equal(getEffectiveWeaponDamage(restored.equippedWeapon), getEffectiveWeaponDamage(item));
  const legacy = w.serialize(); delete legacy.owned[0].resonanceLevel;
  restored.deserialize(legacy); assert.equal(restored.equippedWeapon.resonanceLevel, 0);
});

test('expanded frontier has a continuous dry, gentle path and remote den on every biome', async () => {
  const { makeTerrain } = await vite.ssrLoadModule('/src/world/islands/Terrain.ts');
  const { ISLANDS_DB } = await vite.ssrLoadModule('/src/data/islands.ts');
  const { LAIR_PATH, DEN_X, DEN_Z, WORLD_BOUND } = await vite.ssrLoadModule('/src/data/worldLayout.ts');
  assert.ok(Math.hypot(DEN_X, DEN_Z - 8) > 215 && Math.hypot(DEN_X, DEN_Z - 8) < 260);
  assert.ok(WORLD_BOUND > DEN_X + 20);
  for (const island of ISLANDS_DB) {
    const terrain = makeTerrain(island.index, island.palette);
    for (let seg = 0; seg < LAIR_PATH.length - 1; seg++) {
      const [ax, az] = LAIR_PATH[seg], [bx, bz] = LAIR_PATH[seg + 1];
      for (let k = 0; k <= 40; k++) {
        const u = k / 40, x = ax + (bx - ax) * u, z = az + (bz - az) * u;
        const h = terrain.height(x, z);
        const slope = Math.hypot(terrain.height(x + 1.5, z) - terrain.height(x - 1.5, z), terrain.height(x, z + 1.5) - terrain.height(x, z - 1.5)) / 3;
        assert.ok(terrain.waterLevel === null || h > terrain.waterLevel + .15, `wet path: ${island.index}`);
        assert.ok(slope <= .6, `steep path: ${island.index}`);
      }
    }
    assert.ok(terrain.height(DEN_X, DEN_Z) >= 2.5);
  }
});

test('mastery signatures apply class-specific combat effects', () => {
  const mastery = cls => TALENT_TREES[cls].filter(n => n.rank === 3);
  assert.equal(mastery('samurai')[0].skill.targetStatus.id, 'bleeding');
  assert.equal(mastery('marksman')[1].skill.critBonus, 25);
  assert.equal(mastery('cavalier')[2].skill.selfBuff.stages, 2);
  assert.equal(mastery('mage')[1].skill.selfStatus.id, 'focused');
  assert.equal(mastery('assassin')[3].skill.targetDebuff.stat, 'speed');
  assert.equal(mastery('celestial')[2].skill.healFraction, .35);
});

test('critical investments use smaller increments and old stats remain unchanged', () => {
  const s = new CharacterStats(); s.unspentStatPoints = 2;
  assert.ok(s.investStatPoint('critChance'));
  assert.ok(s.investStatPoint('critDamage'));
  assert.equal(s.base.critChance, 10.5);
  assert.equal(s.base.critDamage, 1.65);
  const loaded = new CharacterStats(); loaded.deserialize(s.serialize());
  assert.equal(loaded.base.critChance, 10.5);
  assert.equal(loaded.base.critDamage, 1.65);
});

test('level disadvantage is bounded and XP migration preserves progress', async () => {
  const { levelDisadvantage } = await vite.ssrLoadModule('/src/systems/DamageCalculator.ts');
  const { ExperienceManager } = await vite.ssrLoadModule('/src/systems/ExperienceManager.ts');
  assert.equal(levelDisadvantage(10, 13), 1);
  assert.ok(levelDisadvantage(10, 40) < .2 + Number.EPSILON);
  assert.equal(levelDisadvantage(10, 100), .2);
  const s = new CharacterStats(); s.level = 10; s.xp = 250; s.xpToNext = 1000;
  ExperienceManager.normalizeProgress(s);
  assert.equal(s.xpToNext, ExperienceManager.calculateXpForLevel(10));
  assert.ok(Math.abs(s.xp / s.xpToNext - .25) < .01);
});

test('fire lion has three forms, a wild encounter and every companion species has a combo', async () => {
  const { COMPANIONS_DB, companionDefAt } = await vite.ssrLoadModule('/src/data/companions.ts');
  const { ENEMIES_DB } = await vite.ssrLoadModule('/src/data/enemies.ts');
  const { BACKYARD_SPAWNS } = await vite.ssrLoadModule('/src/data/backyard.ts');
  const { COMBOS } = await vite.ssrLoadModule('/src/systems/comboScripts.ts');
  assert.deepEqual([0, 1, 2].map(n => companionDefAt('fire_lion', n).name), ['Litleo', 'Leomad', 'Pyroar']);
  assert.equal(ENEMIES_DB.wild_fire_lion.wildSpeciesId, 'fire_lion');
  assert.ok(BACKYARD_SPAWNS.some(s => s.definitionId === 'wild_fire_lion'));
  for (const c of Object.values(COMPANIONS_DB)) assert.ok(COMBOS[c.species], c.id);
});

test('combat effects fade from their authored opacity and release owned GPU resources', async () => {
  const THREE = await import('three');
  const { CombatVFX } = await vite.ssrLoadModule('/src/world/CombatVFX.ts');
  const scene = new THREE.Scene(); const vfx = new CombatVFX(scene);
  vfx.spawnSlashArc(new THREE.Vector3(1, 0, 0), 0x38bdf8, true, new THREE.Vector3(-2, 0, 0), 0.7);
  vfx.spawnImpactSparks(new THREE.Vector3(), true);
  const group = scene.children[0];
  assert.equal(group.children.length, 2);
  const slash = group.children[0], sparks = group.children[1];
  assert.equal(sparks.isPoints, true);
  let disposed = 0;
  for (const obj of [slash, sparks]) {
    obj.geometry.addEventListener('dispose', () => disposed++);
    obj.material.addEventListener('dispose', () => disposed++);
  }
  vfx.update(0.1);
  assert.ok(slash.material.opacity < 0.82 && slash.material.opacity > 0);
  assert.ok(sparks.geometry.attributes.position.array.some(n => n !== 0));
  vfx.update(1);
  assert.equal(group.children.length, 0);
  assert.equal(disposed, 4);
  // External custom effects may share resources; disposal remains opt-in for them.
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  let customDisposed = false; mesh.geometry.addEventListener('dispose', () => { customDisposed = true; });
  vfx.addEffect({ mesh, life: 0.1, maxLife: 0.1 }); vfx.update(0.2);
  assert.equal(customDisposed, false);
  mesh.geometry.dispose(); mesh.material.dispose();
});

test('trio combo gives both companions and hero their own synchronized routes', async () => {
  const THREE = await import('three');
  const { COMBOS, makeTrioCombo } = await vite.ssrLoadModule('/src/systems/comboScripts.ts');
  const first = { root: new THREE.Group(), playAction() {}, attackAction: () => 'pounce' };
  const second = { root: new THREE.Group(), playAction() {}, attackAction: () => 'swipe' };
  first.root.position.set(1, 0, 3); second.root.position.set(-1, 0, 3);
  let gait = null;
  const film = makeTrioCombo(COMBOS.wolf, second, 0xffaa44, v => { gait = v; });
  assert.equal(film.def.id, 'combo_trio'); assert.equal(film.def.impacts.length, 4);
  assert.ok(Math.abs(film.shares.reduce((a,b)=>a+b, 0) - 1) < 1e-6);
  const H = new THREE.Vector3(0, 0, 4), E = new THREE.Vector3();
  const c = { H, E, B: first.root.position.clone(), bp: first.root.position.clone(), beast: first,
    hero: { root: new THREE.Group() }, f: new THREE.Vector3(0, 0, -1), l: new THREE.Vector3(1, 0, 0),
    k: 1, foeR: 0.5, foeTop: 2, dist: 4, gun: false, st: {}, u: 0,
    ringE(a,r,y,out = new THREE.Vector3()) { return out.set(Math.sin(a)*r, y, Math.cos(a)*r); },
    angE(p) { return Math.atan2(p.x, p.z); },
    placeBeast(p,y) { first.root.position.copy(p); first.root.rotation.y=y; },
    placeHero(p,y) { this.hero.root.position.copy(p); this.hero.root.rotation.y=y; }, gait() {} };
  assert.ok(film.script.keys(c).length >= 8);
  c.u = 0.3; film.script.tick(c, c.u, 0.016);
  assert.ok(first.root.position.distanceTo(c.B) > 0.1);
  assert.ok(second.root.position.distanceTo(new THREE.Vector3(-1,0,3)) > 0.1);
  assert.equal(gait, 1.2);
  c.u = 1; film.script.tick(c, c.u, 0.016);
  assert.ok(second.root.position.distanceTo(new THREE.Vector3(-1,0,3)) < 1e-6);
  assert.equal(gait, null);
});

test('Celestial attunements replace staffs and migrate old upgrades without losing inventory', async () => {
  const { classDef, classWeaponFor } = await vite.ssrLoadModule('/src/data/classes.ts');
  const { CELESTIAL_STAFF_MIGRATION } = await vite.ssrLoadModule('/src/data/classWeapons.ts');
  const { cloneWeapon } = await vite.ssrLoadModule('/src/data/weapons.ts');
  const celestial = new WeaponManager(); celestial.startKit('celestial');
  assert.equal(celestial.equippedWeapon.subType, 'Light');
  assert.equal(celestial.canUse(cloneWeapon('apprentice_staff')), false);
  for (const id of [classDef('celestial').equip, ...classDef('celestial').armory, classWeaponFor('celestial', 'lair_event_horizon')]) {
    const w = cloneWeapon(id);
    assert.equal(w.subType, 'Light');
    for (const skill of w.skillIds) assert.ok(SKILLS_DB[skill]);
  }
  const entries = Object.keys(CELESTIAL_STAFF_MIGRATION).map((id, i) => ({ id, upgradeLevel: i, rarity: 'Legendary', resonanceLevel: 3, enchantmentId: 'flame' }));
  entries.push({ id: 'clockwork_pistol', upgradeLevel: 2, rarity: 'Rare', resonanceLevel: 1, enchantmentId: undefined });
  celestial.deserialize({ owned: entries, equippedIndex: 4 });
  assert.equal(celestial.weapons.length, entries.length);
  for (let i = 0; i < entries.length - 1; i++) {
    const w = celestial.weapons[i];
    assert.equal(w.id, CELESTIAL_STAFF_MIGRATION[entries[i].id]);
    assert.equal(w.upgradeLevel, i);
    assert.equal(w.rarity, 'Legendary');
    assert.equal(w.resonanceLevel, 3);
    assert.equal(w.enchantmentId, 'flame');
  }
  assert.equal(celestial.equippedWeapon.id, 'aeon_attunement');
  assert.equal(celestial.weapons.at(-1).id, 'clockwork_pistol');
  const mage = new WeaponManager(); mage.setClass('mage'); mage.deserialize({ owned: entries, equippedIndex: 0 });
  assert.equal(mage.equippedWeapon.id, 'apprentice_staff');
});

test('new attack recordings are bundled for all celestial branches and Trinity Assault', async () => {
  const { readFile, access } = await import('node:fs/promises');
  const manifest = JSON.parse(await readFile(new URL('../src/assets/voice/manifest.json', import.meta.url), 'utf8'));
  for (const key of ['celestial_radiance', 'celestial_starsight', 'celestial_sanctuary', 'celestial_orbit', 'celestial_judgment', 'celestial_ascension', 'celestial_attack', 'celestial_ultimate', 'talent_attack', 'trinity']) {
    const clip = manifest.hero[key]?.[0];
    assert.ok(clip && clip.d > 0, key);
    await access(new URL(`../src/assets/voice/${clip.f}`, import.meta.url));
  }
});

test('Celestial attack barks use the new varied voice lines and skill mappings', async () => {
  const {readFile,access}=await import('node:fs/promises');
  const manifest=JSON.parse(await readFile(new URL('../src/assets/voice/manifest.json',import.meta.url),'utf8'));
  const {CombatManager}=await vite.ssrLoadModule('/src/systems/CombatManager.ts');
  const {VoiceBank}=await vite.ssrLoadModule('/src/core/VoiceBank.ts');
  const resolve=id=>CombatManager.prototype.celestialVoice.call({stats:{heroClass:'celestial'}},id);
  assert.equal(resolve(undefined),'celestial_attack');
  const skills={light_bolt:'radiance',light_barrage:'orbit',light_lance:'judgment',light_nova:'ascension',light_starfall:'starsight',light_focus:'sanctuary'};
  for(const [skill,kind] of Object.entries(skills)) {
    const key=resolve(skill);assert.equal(key,`celestial_${kind}`);
    const clip=manifest.hero[key][0];assert.equal(clip.f,`celestial/dawn_${kind}.mp3`);assert.ok(clip.d>0);
    await access(new URL(`../src/assets/voice/${clip.f}`,import.meta.url));
  }
  for(let i=0;i<6;i++) assert.ok(manifest.hero[resolve(`talent_celestial_${i}_1`)][0].f.startsWith('celestial/dawn_'));
  assert.equal(manifest.hero.celestial_attack.length,3);
  for(const clip of manifest.hero.celestial_attack) await access(new URL(`../src/assets/voice/${clip.f}`,import.meta.url));
  // Use the real selection and mute policy, with just the audio sink mocked.
  const bank=Object.create(VoiceBank.prototype),played=[];
  Object.assign(bank,{enabled:true,man:manifest,lastPick:new Map(),heroFree:0,heroRate:1,play:clip=>{played.push(clip.f);return clip.d}});
  bank.hero('celestial_attack',{force:true});bank.hero('celestial_attack',{force:true});
  assert.notEqual(played[0],played[1],'consecutive attacks use different takes');
  bank.enabled=false;bank.hero('celestial_attack',{force:true});assert.equal(played.length,2,'mute is respected');
});

test('focused skill tree shows every path, lock reasons and the selected art for all classes', async () => {
  const { MenuOverlay } = await vite.ssrLoadModule('/src/ui/MenuOverlay.ts');
  for (const cls of classes) {
    const stats = new CharacterStats(); stats.heroClass = cls;
    const menu = new MenuOverlay({ addEventListener() {} }, { stats });
    let html = menu.renderSkillTree();
    assert.equal((html.match(/data-act="talent-branch"/g) ?? []).length, 6, cls);
    assert.equal((html.match(/data-act="talent-select"/g) ?? []).length, 3, cls);
    assert.match(html, /1 skill point/);
    const [first, second] = TALENT_TREES[cls];
    menu.selectedTalent = second.id;
    html = menu.renderSkillTree();
    assert.ok(html.includes(`Reach level ${second.level}`), cls);
    assert.ok(html.includes(`Learn ${first.skill.name}`), cls);
    assert.ok(html.includes('data-act="talent-learn"') && html.includes('disabled'), cls);
    assert.equal(stats.learnTalent(first.id), true);
    menu.selectedTalent = first.id;
    html = menu.renderSkillTree();
    assert.ok(html.includes('Equipped in slot 1'), cls);
    assert.equal((html.match(/data-act="talent-slot"/g) ?? []).length, 4, cls);
    assert.ok(html.includes('1 of 3 learned'), cls);
  }
});

test('all key-holder dialogue has bundled recordings', async () => {
  const { BOSS_LINES } = await vite.ssrLoadModule('/src/data/bossLines.ts');
  const { lineHash } = await vite.ssrLoadModule('/src/core/VoiceBank.ts');
  const fs = await import('node:fs');
  const manifest = JSON.parse(fs.readFileSync('src/assets/voice/manifest.json','utf8'));
  BOSS_LINES.forEach((boss,island) => {
    for(const [kind,value] of Object.entries(boss)) {
      if(kind==='voice') continue;
      for(const line of Array.isArray(value) ? value : [value]) {
        const clip=manifest.boss[String(island)]?.[lineHash(line)];
        assert.ok(clip, `${island} ${kind}: ${line}`);
        assert.ok(fs.existsSync(`src/assets/voice/${clip.f}`), clip.f);
      }
    }
  });
});

test('Cavalier recordings are bundled, vary on attacks and obey mute', async () => {
  const {readFile,access}=await import('node:fs/promises');
  const manifest=JSON.parse(await readFile(new URL('../src/assets/voice/manifest.json',import.meta.url),'utf8'));
  const {VoiceBank}=await vite.ssrLoadModule('/src/core/VoiceBank.ts');
  assert.equal(manifest.hero.cavalier_attack.length,3);
  for(const clip of manifest.hero.cavalier_attack){assert.ok(clip.d>0);await access(new URL(`../src/assets/voice/${clip.f}`,import.meta.url));}
  for(const kind of ['throw','reveal','flurry'])await access(new URL(`../src/assets/voice/cavalier/ultimate_${kind}.mp3`,import.meta.url));
  const bank=Object.create(VoiceBank.prototype),played=[];
  Object.assign(bank,{enabled:true,man:manifest,lastPick:new Map(),heroFree:0,heroRate:1,play:clip=>{played.push(clip.f);return clip.d}});
  bank.hero('cavalier_attack',{force:true});bank.hero('cavalier_attack',{force:true});assert.notEqual(played[0],played[1]);
  bank.cavalier('throw');assert.equal(played.at(-1),'cavalier/ultimate_throw.mp3');
  bank.enabled=false;bank.hero('cavalier_attack',{force:true});bank.cavalier('flurry');assert.equal(played.length,3);
});

test('Boxer punch and hurt pools use their own recordings without assigning skills or combos', async () => {
  const {access}=await import('node:fs/promises');
  const {VoiceBank,BOXER_BARKS}=await vite.ssrLoadModule('/src/core/VoiceBank.ts');
  const {boxerAttackBark}=await vite.ssrLoadModule('/src/systems/CombatManager.ts');
  assert.equal(boxerAttackBark('boxer','attack','Gauntlet'),'boxer_punch');
  assert.equal(boxerAttackBark('boxer','skill','Gauntlet'),null);
  assert.equal(boxerAttackBark('boxer','attack','Spear'),null);
  assert.equal(boxerAttackBark('mage','attack','Gauntlet'),null);
  for(const kind of ['boxer_punch','boxer_hurt']){
    assert.equal(BOXER_BARKS[kind].length,kind === 'boxer_punch' ? 13 : 9);
    for(const clip of BOXER_BARKS[kind]){assert.ok(clip.d>0);await access(new URL(`../src/assets/voice/${clip.f}`,import.meta.url));}
  }
  const bank=Object.create(VoiceBank.prototype),played=[];
  Object.assign(bank,{enabled:true,man:{hero:{atk:[{f:'other.mp3',d:1}],ult:[{f:'ult.mp3',d:1}]}},lastPick:new Map(),heroFree:0,heroRate:1,cur:null,play:(clip,prio,delay,gain,rate)=>{played.push({clip,prio,rate});return clip.d}});
  bank.hero('boxer_punch',{force:true});bank.hero('boxer_punch',{force:true});
  assert.notEqual(played[0].clip.f,played[1].clip.f);assert.match(played[0].clip.f,/boxer\/punch_/);
  bank.hero('boxer_hurt',{force:true});assert.match(played.at(-1).clip.f,/boxer\/hit_/);
  bank.hero('ult',{force:true});assert.equal(played.at(-1).clip.f,'ult.mp3');
  bank.hero('atk',{force:true});assert.equal(played.at(-1).clip.f,'other.mp3');
  bank.enabled=false;bank.hero('boxer_punch',{force:true});assert.equal(played.length,5);
  bank.enabled=true;bank.heroFree=performance.now()+10000;bank.cur={prio:0,until:performance.now()+5000};
  assert.equal(bank.hero('boxer_punch'),0);assert.ok(bank.hero('boxer_hurt')>0,'hurt can interrupt punch');
  bank.cur={prio:4,until:performance.now()+5000};assert.equal(bank.hero('boxer_hurt'),0,'cinematics are not interrupted');
  // Every recording must be reachable, including the new additions.
  const originalRandom=Math.random;
  try {
    for(const kind of ['boxer_punch','boxer_hurt']) for(let i=0;i<BOXER_BARKS[kind].length;i++){
      bank.lastPick.delete(kind);Math.random=()=>(i+.1)/BOXER_BARKS[kind].length;
      bank.hero(kind,{force:true});assert.equal(played.at(-1).clip.f,BOXER_BARKS[kind][i].f);
    }
  } finally {Math.random=originalRandom;}
});
