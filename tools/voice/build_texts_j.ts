// Builds the text of the second recording session (enemy barks, Sovereign lines, extra townsfolk lines):
//   npx esbuild tools/voice/build_texts_j.ts --bundle --platform=node --format=cjs --outfile=/tmp/bt_j.cjs && node /tmp/bt_j.cjs
// -> voice_raw/<clip>.txt (what the voice reads, one line per paragraph) + voice_raw/<clip>.json (the line list the cutter aligns to)
// Clips (voice): bossdeep (voice-09), bossnoble (voice-10), bossfem (voice-11, + the female foe barks), foem (voice-14), npc2_<role> (the role's voice).
import * as fs from 'fs';
import * as path from 'path';
import { BOSS_LINES } from '../../src/data/bossLines';
import { FOE_BARKS, FOE_KINDS } from '../../src/data/foeBarks';
import { POOLS, poolLines } from '../../src/data/npcVariants';
import type { NpcRole } from '../../src/data/npcs';

const OUT = path.join(process.cwd(), 'voice_raw'); // run from the project root
fs.mkdirSync(OUT, { recursive: true });
const sentences = (t: string): string[] => t.trim().split(/(?<=[.!?])(?<!\.\.\.)\s+(?=[A-Z"'])/).filter(Boolean);

interface Item { key: string; text: string }
const clips: Record<string, Item[]> = { bossdeep: [], bossnoble: [], bossfem: [], foem: [] };

BOSS_LINES.forEach((b, i) => {
  const clip = b.voice === 'deep' ? 'bossdeep' : b.voice === 'noble' ? 'bossnoble' : 'bossfem';
  clips[clip].push({ key: `b${i}:intro0`, text: b.intro[0] }, { key: `b${i}:intro1`, text: b.intro[1] });
  clips[clip].push({ key: `b${i}:p2`, text: b.p2 }, { key: `b${i}:taunt`, text: b.taunt }, { key: `b${i}:hurt`, text: b.hurt }, { key: `b${i}:defeat`, text: b.defeat });
});
for (const tag of ['m', 'f'] as const) {
  const clip = tag === 'm' ? 'foem' : 'bossfem';
  for (const k of FOE_KINDS) FOE_BARKS[tag][k].forEach((t, n) => clips[clip].push({ key: `foe:${tag}:${k}:${n}`, text: t }));
}
const VOICED: NpcRole[] = (process.env.ROLES ?? 'captain,elder,merchant,beastmaster,villager1,villager2').split(',') as NpcRole[];
for (const r of VOICED) clips[`npc2_${r}`] = poolLines(r).map((t) => ({ key: t, text: t }));
void POOLS;

for (const [name, items] of Object.entries(clips)) {
  const text = items.map((i) => i.text).join('\n\n');
  fs.writeFileSync(path.join(OUT, name + '.txt'), text);
  fs.writeFileSync(path.join(OUT, name + '.json'), JSON.stringify(items.map((i) => ({ key: i.key, text: i.text, sent: sentences(i.text).length })), null, 1));
  console.log(name.padEnd(18), 'lines', String(items.length).padStart(3), 'chars', String(text.length).padStart(5), text.length > 1496 ? 'TOO LONG' : '');
}
