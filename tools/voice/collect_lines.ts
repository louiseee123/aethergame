// Collects every line an NPC can say (all islands, roles and story states) so the voice pass can cover them.
//   npx esbuild tools/voice/collect_lines.ts --bundle --platform=node --format=cjs --outfile=/tmp/collect_lines.cjs && node /tmp/collect_lines.cjs
import { CAST, ROLE_ORDER, buildNpcDialogue } from '../../src/data/npcs';
import { MONSTER_BY_ISLAND } from '../../src/data/monsters';

const ALIVE_ONLY = process.argv.includes('alive');
const out: Record<string, Map<string, { n: number; where: string }>> = {};
for (const r of ROLE_ORDER) out[r] = new Map();
const add = (role: string, text: string, where: string): void => {
  const m = out[role];
  const e = m.get(text);
  if (e) e.n++;
  else m.set(text, { n: 1, where });
};
for (let i = 0; i < CAST.length; i++) {
  const mon = MONSTER_BY_ISLAND[i];
  for (const role of ROLE_ORDER) {
    const p = CAST[i][role];
    const states: Array<{ alive: boolean; slain: boolean; firstMeet: boolean; bossDown: boolean; canGift: boolean }> = [];
    for (const alive of ALIVE_ONLY ? [true] : [true, false]) for (const slain of alive ? [false] : [true, false]) for (const firstMeet of [true, false]) for (const bossDown of [false, true]) for (const canGift of [false, true]) states.push({ alive, slain, firstMeet, bossDown, canGift });
    for (const s of states) {
      const script = buildNpcDialogue(role, p, {
        visit: 0,
        night: false,
        cls: 'samurai',
        thanked: false,
        islandIdx: i,
        boss: 'the Sovereign',
        bossDown: s.bossDown,
        nextIsland: i < 9 ? 'the next isle' : undefined,
        firstMeet: s.firstMeet,
        canGift: s.canGift,
        hero: 'hero',
        monster: mon ? { name: mon.name, short: mon.short, alive: s.alive, slain: s.slain, cry: mon.cry, tip: mon.tip, thanks: mon.thanks } : undefined,
      });
      for (const [k, n] of Object.entries(script.nodes)) add(role, n.say, `${i}:${k}`);
    }
  }
}
const rows: Record<string, { lines: number; chars: number; unique: string[]; where: string[] }> = {};
for (const r of ROLE_ORDER) {
  const arr = [...out[r].keys()];
  rows[r] = { lines: arr.length, chars: arr.reduce((a, b) => a + b.length, 0), unique: arr, where: arr.map((t) => out[r].get(t)!.where) };
}
if (process.argv.includes('json')) console.log(JSON.stringify(rows));
else for (const r of ROLE_ORDER) console.log(r, rows[r].lines, 'lines', rows[r].chars, 'chars');
