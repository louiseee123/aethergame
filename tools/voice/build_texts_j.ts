// Builds the text of the second recording session (enemy barks, Sovereign lines, extra townsfolk lines):
//   npx esbuild tools/voice/build_texts_j.ts --bundle --platform=node --format=cjs --outfile=/tmp/bt_j.cjs && node /tmp/bt_j.cjs
// -> voice_raw/<clip>.txt (what the voice reads, one line per paragraph) + voice_raw/<clip>.json (the line list the cutter aligns to)
// Clips (voice): bossdeep (voice-09), bossnoble (voice-10), bossfem (voice-11, + the female foe barks), foem (voice-14), npc2_<role> (the role's voice).
// A voice's lines are split into as many clips as the 1500-character limit of one TTS call needs (<clip>_a, <clip>_b, ...).
import * as fs from 'fs';
import * as path from 'path';
import { BOSS_LINES, bossLineList } from '../../src/data/bossLines';
import { FOE_BARKS, FOE_KINDS } from '../../src/data/foeBarks';
import { POOLS, poolLines } from '../../src/data/npcVariants';
import type { NpcRole } from '../../src/data/npcs';

const OUT = path.join(process.cwd(), 'voice_raw'); // run from the project root
fs.mkdirSync(OUT, { recursive: true });
const sentences = (t: string): string[] => t.trim().split(/(?<=[.!?])(?<!\.\.\.)\s+(?=[A-Z"'])/).filter(Boolean);

interface Item { key: string; text: string }
const clips: Record<string, Item[]> = {};
const LIMIT = 1380;

/** adds the lines as one clip when they fit into a single TTS call, otherwise as <name>_a, <name>_b, ... */
function addClip(name: string, items: Item[], maxLines = 40): void {
  const chunks: Item[][] = [[]];
  let len = 0;
  for (const it of items) {
    const add = it.text.length + 2;
    const cur = chunks[chunks.length - 1];
    if ((len + add > LIMIT || cur.length >= maxLines) && cur.length) {
      chunks.push([]);
      len = 0;
    }
    chunks[chunks.length - 1].push(it);
    len += add;
  }
  chunks.forEach((c, i) => {
    clips[chunks.length === 1 ? name : `${name}_${String.fromCharCode(97 + i)}`] = c;
  });
}

const bossItems: Record<'deep' | 'noble' | 'fem', Item[]> = { deep: [], noble: [], fem: [] };
BOSS_LINES.forEach((b, i) => {
  for (const l of bossLineList(b)) bossItems[b.voice].push({ key: `b${i}:${l.kind}`, text: l.text });
});
addClip('bossdeep', bossItems.deep);
addClip('bossnoble', bossItems.noble);
addClip('bossfem_z', bossItems.fem);
for (const tag of ['m', 'f'] as const) {
  const items: Item[] = [];
  for (const k of FOE_KINDS) FOE_BARKS[tag][k].forEach((t, n) => items.push({ key: `foe:${tag}:${k}:${n}`, text: t }));
  addClip(tag === 'm' ? 'foem' : 'foef', items);
}
const VOICED: NpcRole[] = (process.env.ROLES ?? 'captain,elder,merchant,beastmaster,villager1,villager2').split(',') as NpcRole[];
for (const r of VOICED) addClip(`npc2_${r}`, poolLines(r).map((t) => ({ key: t, text: t })));
void POOLS;

for (const [name, items] of Object.entries(clips)) {
  const text = items.map((i) => i.text).join('\n\n');
  fs.writeFileSync(path.join(OUT, name + '.txt'), text);
  fs.writeFileSync(path.join(OUT, name + '.json'), JSON.stringify(items.map((i) => ({ key: i.key, text: i.text, sent: sentences(i.text).length })), null, 1));
  console.log(name.padEnd(18), 'lines', String(items.length).padStart(3), 'chars', String(text.length).padStart(5), text.length > 1496 ? 'TOO LONG' : '');
}
