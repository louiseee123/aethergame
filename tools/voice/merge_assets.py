#!/usr/bin/env python3
"""Per line keeps the cut whose transcript matches the script best: the one timed from the recogniser's words (voice_out2) or the one
timed from the pauses alone (voice_out). Lines that neither version speaks cleanly are dropped (their dialogue keeps the blips).
   python3 tools/voice/merge_assets.py   ->  voice_final/
"""
import json, os, shutil
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
A, B, OUT = [os.path.join(ROOT, d) for d in ('voice_out', 'voice_out2', 'voice_final')]
rep = lambda p: {f: (r, t) for r, f, t, g in json.load(open(os.path.join(ROOT, 'voice_raw', p)))}
ra, rb = rep('asr_report_dp.json'), rep('asr_report_asraligned.json')
mA, mB = json.load(open(os.path.join(A, 'manifest.json'))), json.load(open(os.path.join(B, 'manifest.json')))
entryA = {}
for k, lst in mA['hero'].items():
    for c in lst: entryA[c['f']] = c
for role, d in mA['npc'].items():
    for h, c in d.items(): entryA[c['f']] = c
if os.path.exists(OUT): shutil.rmtree(OUT)
os.makedirs(OUT)
picks = {'A': 0, 'B': 0, 'drop': 0}
def choose(c):
    f = c['f']
    sa, ta = ra.get(f, (0, ''))
    sb, tb = rb.get(f, (0, ''))
    words = len(ta.split())
    src, ent = ('B', c)
    if sa > sb + (0.05 if words >= 3 else 0.2) and f in entryA: src, ent = ('A', entryA[f])
    best = max(sa, sb)
    if words >= 3 and best < 0.6:
        picks['drop'] += 1
        print('drop', f, round(sa, 2), round(sb, 2), ta)
        return None
    picks[src] += 1
    if src == 'A' and sa != sb: print('use DP-timed cut for', f, round(sa, 2), 'vs', round(sb, 2), ta[:40])
    d = os.path.join(OUT, os.path.dirname(f)); os.makedirs(d, exist_ok=True)
    shutil.copy(os.path.join(A if src == 'A' else B, f), os.path.join(OUT, f))
    return ent
man = {'v': 1, 'hero': {}, 'npc': {}}
for k, lst in mB['hero'].items():
    for c in lst:
        e = choose(c)
        if e: man['hero'].setdefault(k, []).append(e)
for role, d in mB['npc'].items():
    for h, c in d.items():
        e = choose(c)
        if e: man['npc'].setdefault(role, {})[h] = e
json.dump(man, open(os.path.join(OUT, 'manifest.json'), 'w'), separators=(',', ':'))
print(picks, 'hero kinds', len(man['hero']), 'npc lines', sum(len(v) for v in man['npc'].values()))
