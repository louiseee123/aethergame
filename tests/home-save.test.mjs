import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
after(() => vite.close());
const { SaveSystem } = await vite.ssrLoadModule('/src/systems/SaveSystem.ts');
const { CharacterStats } = await vite.ssrLoadModule('/src/systems/CharacterStats.ts');
const store = new Map();
globalThis.localStorage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
const key = 'iron_and_aether_rpg_save_v3';

test('title menu recognizes current and legacy saves without losing corrupt-save overwrite protection', () => {
  assert.equal(SaveSystem.hasSave(), false);
  assert.equal(SaveSystem.hasStoredSave(), false);
  const stats = new CharacterStats().serialize();
  const save = { playerPos: { x: 1, y: 2, z: 3 }, stats, weapons: { owned: [], equippedIndex: 0 }, inventory: { gold: 1, entries: [] } };
  SaveSystem.save(save);
  assert.equal(SaveSystem.hasSave(), true);
  delete stats.heroClass; delete stats.look; delete stats.talentSlots; delete stats.talentUnlocked;
  SaveSystem.save(save);
  assert.equal(SaveSystem.hasSave(), true);
  store.set(key, '{broken');
  assert.equal(SaveSystem.hasSave(), false);
  assert.equal(SaveSystem.hasStoredSave(), true);
  save.playerPos.x = null; SaveSystem.save(save);
  assert.equal(SaveSystem.hasSave(), false);
});

test('storage failures are reported without replacing the previous save', () => {
  const previous = store.get(key);
  const old = globalThis.localStorage;
  try {
    globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: () => { throw new Error('storage full'); } };
    assert.equal(SaveSystem.save({ timestamp: 1 }), false);
    assert.equal(store.get(key), previous);
  } finally {
    globalThis.localStorage = old;
  }
});

test('manual save failures are visible, while silent saves return their outcome', async () => {
  const { Game } = await vite.ssrLoadModule('/src/Game.ts');
  const notices = [], sounds = [];
  const serial = { serialize: () => ({}) };
  const fake = {
    enemies: [], world: { interactables: [] }, globalDefeatedEnemyIds: new Set(), globalUsedInteractableIds: new Set(),
    currentIslandIndex: 0, unlockedIslandIndex: 0, player: { position: { x: 0, y: 0, z: 0 } },
    stats: serial, weapons: serial, equipment: serial, inventory: serial, companions: serial,
    monstersSlain: new Set(), lairsOpened: new Set(), knownRunes: new Set(), moonFed: 0, quests: [], dayNight: { hour: 12 },
    ui: { showToast: (...args) => notices.push(args) }, sound: { playUi: kind => sounds.push(kind) },
  };
  const old = globalThis.localStorage;
  try {
    globalThis.localStorage = { setItem: () => { throw new Error('denied'); } };
    assert.equal(Game.prototype.saveGameToStorage.call(fake), false);
    assert.match(notices[0][0], /save failed/i);
    assert.deepEqual(sounds, ['deny']);
    notices.length = 0; sounds.length = 0;
    assert.equal(Game.prototype.saveGameToStorage.call(fake, true), false);
    assert.equal(notices.length, 0);
    assert.equal(sounds.length, 0);
    globalThis.localStorage = { setItem() {} };
    assert.equal(Game.prototype.saveGameToStorage.call(fake), true);
    assert.equal(notices[0][0], 'Saved');
  } finally { globalThis.localStorage = old; }
});
