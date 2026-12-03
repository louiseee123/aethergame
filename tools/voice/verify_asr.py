#!/usr/bin/env python3
"""Checks every cut line against its script with a small speech recogniser (faster-whisper): flags lines whose transcript
does not match the text they are supposed to say (a wrong cut would voice the wrong sentence).
   python3 tools/voice/verify_asr.py [voice_dir] [model]
"""
import json, os, re, sys, difflib, time, subprocess
import numpy as np
from faster_whisper import WhisperModel
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import align as A
FF = A.ffmpeg()
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
D = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'voice_out')
MODEL = sys.argv[2] if len(sys.argv) > 2 else 'tiny.en'
man = json.load(open(os.path.join(D, 'manifest.json')))
raw = os.path.join(ROOT, 'voice_raw')
exp = {}   # file -> expected text (the file name carries the clip and the line's index in it)
metas = {}
def text_of(f):
    parts = f.split('/')
    clip = parts[0] if parts[0].startswith('hero') else parts[1]
    if clip not in metas: metas[clip] = json.load(open(os.path.join(raw, clip + '.json')))
    return metas[clip][int(parts[-1][:3])]['text']
files = [c['f'] for lst in man['hero'].values() for c in lst] + [c['f'] for d in man['npc'].values() for c in d.values()]
only = os.environ.get('ONLY')
for f in files:
    if not only or f.startswith(only): exp[f] = text_of(f)
norm = lambda s: re.sub(r'[^a-z0-9 ]', '', s.lower().replace('-', ' ')).split()
model = WhisperModel(MODEL, device='cpu', compute_type='int8', cpu_threads=2)
rows = []
t0 = time.time()
for i, (f, text) in enumerate(sorted(exp.items())):
    pcm = subprocess.run([FF, '-v', 'error', '-i', os.path.join(D, f), '-f', 'f32le', '-ac', '1', '-ar', '16000', '-'], capture_output=True).stdout
    audio = np.frombuffer(pcm, dtype=np.float32)
    segs, _ = model.transcribe(audio, language='en', beam_size=1, vad_filter=False, condition_on_previous_text=False)
    got = ' '.join(s.text for s in segs)
    a, b = ' '.join(norm(text)), ' '.join(norm(got))
    r = difflib.SequenceMatcher(None, a, b).ratio()
    rows.append((r, f, text, got.strip()))
    if i % 40 == 0: print(f'{i}/{len(exp)} {time.time()-t0:.0f}s', flush=True)
json.dump(rows, open(sys.argv[3] if len(sys.argv) > 3 else os.path.join(ROOT, 'voice_raw', 'asr_report.json'), 'w'), indent=1)
bad = [r for r in rows if r[0] < 0.7 and len(norm(r[2])) >= 3]
print('lines', len(rows), 'below 0.7 (3+ words):', len(bad), 'mean', sum(r[0] for r in rows) / len(rows))
for r in sorted(bad)[:40]: print(f'{r[0]:.2f} {r[1]} | {r[2]!r} | {r[3]!r}')
