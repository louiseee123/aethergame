#!/usr/bin/env python3
"""Cuts every aligned clip into line files (mp3, mono 24 kHz) + writes the manifest the game loads.
   python3 tools/voice/build_assets.py [outdir]      (default: voice_out/, move to public/voice/ afterwards)
"""
import json, os, subprocess, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import align as A
import align_asr as AA
USE_ASR = '--asr' in sys.argv
sys.argv = [a for a in sys.argv if a != '--asr']

FF = A.ffmpeg()
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'voice_out')
CLIPS = ['hero', 'hero2', 'captain', 'smith', 'herbalist', 'beastmaster', 'elder', 'merchant', 'villager1', 'villager2']
PARAMS = {'elder': dict(lam_in=2, lam_line=2, thr_db=-36.0, min_len=0.05)}
TARGET_DB = {'hero': -19.0, 'hero2': -19.0}      # mean active-speech level; the rest sit at -21 dB
OK_RATIO = (0.55, 1.7)

def fnv(text):
    h = 0x811c9dc5
    for b in ' '.join(text.split()).encode('utf-8'):
        h ^= b; h = (h * 0x01000193) & 0xffffffff
    return f'{h:08x}'

def encode(x, sr, path):
    p = subprocess.run([FF, '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-', '-ar', '24000', '-ac', '1', '-codec:a', 'libmp3lame', '-b:a', '48k', path],
                       input=x.astype(np.float32).tobytes(), capture_output=True)
    if p.returncode: raise RuntimeError(p.stderr.decode())

manifest = {'v': 1, 'hero': {}, 'npc': {}}
report = []
for name in CLIPS:
    if USE_ASR:
        lines, info = AA.lines_for(name), {}
    else:
        lines, info, seg = A.align(name, **PARAMS.get(name, {}))
    sr, x = A.load(name)
    # level: mean level of the active speech
    act = np.zeros(len(x), dtype=bool)
    for l in lines: act[int(l['start'] * sr):int(l['end'] * sr)] = True
    m_db = 20 * np.log10(np.sqrt(np.mean(x[act] ** 2)) + 1e-9)
    gain = 10 ** ((TARGET_DB.get(name, -21.0) - m_db) / 20)
    peak = np.abs(x).max()
    if peak * gain > 0.92: gain = 0.92 / peak
    d = os.path.join(OUT, name if name.startswith('hero') else f'npc/{name}')
    os.makedirs(d, exist_ok=True)
    bad = 0
    for i, l in enumerate(lines):
        r = l['ratio']
        if (USE_ASR and l['mode'] == 'prop') or (not USE_ASR and not (OK_RATIO[0] <= r <= OK_RATIO[1])):
            bad += 1; report.append(f"  skipped {name} #{i} r={r:.2f} cov={l.get('cov', 1):.2f} {l['text'][:50]!r}"); continue
        prev_end = lines[i - 1]['end'] if i else 0.0
        next_start = lines[i + 1]['start'] if i + 1 < len(lines) else len(x) / sr
        a = max(prev_end + 0.01, l['start'] - 0.05)
        b = min(next_start - 0.01, l['end'] + 0.11)
        seg_x = x[int(a * sr):int(b * sr)].copy() * gain
        n = len(seg_x)
        fi, fo = int(0.006 * sr), int(0.06 * sr)
        seg_x[:fi] *= np.linspace(0, 1, fi); seg_x[-fo:] *= np.linspace(1, 0, fo)
        fn = f'{i:03d}.mp3'
        encode(seg_x, sr, os.path.join(d, fn))
        rel = (name + '/' if name.startswith('hero') else f'npc/{name}/') + fn
        dur = round(n / sr, 2)
        if name.startswith('hero'):
            manifest['hero'].setdefault(l['key'], []).append({'f': rel, 'd': dur})
        else:
            manifest['npc'].setdefault(name, {})[fnv(l['text'])] = {'f': rel, 'd': dur}
    print(f"{name:12s} gain={20*np.log10(gain):+.1f} dB lines={len(lines)} skipped={bad} peak_after={min(peak*gain,1):.2f}")
json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w'), separators=(',', ':'))
print('\n'.join(report))
tot = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(OUT) for f in fs)
print('total bytes', tot, 'hero keys', len(manifest['hero']), 'npc lines', sum(len(v) for v in manifest['npc'].values()))
