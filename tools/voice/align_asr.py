#!/usr/bin/env python3
"""Cuts the clips at the pauses that really separate the lines: a recogniser (faster-whisper, word timestamps) tells where each
script word is spoken; the cut between two lines goes into the longest quiet stretch between the last word of one and the first
word of the next.   python3 tools/voice/align_asr.py [names...]   (writes voice_raw/<name>.words.json, then reports)
"""
import json, os, re, subprocess, sys, difflib
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import align as A

FF = A.ffmpeg()
RAW = A.RAW
NAMES = ['hero', 'hero2', 'captain', 'smith', 'herbalist', 'beastmaster', 'elder', 'merchant', 'villager1', 'villager2']
PROMPT = ("Gearbark, Hrimgrav, Ignaroth, Mycelord, Zephyrax, Zephyra, Oni, Kraken, Solarion, Voidmaw, Khafre-IX, Borealis, Sylvanus, "
          "Musashi, Nautilus-VII, Aurelius, Aeon, Nexus, Aether, Sovereign, Moonfang, Skyfall, Earthbreaker, Overdrive, "
          "Sun-Ankh, Cog-Key, Anchor-Key, Forge-Brand, Spore-Vial, Storm-Feather, Blossom-Bone, Pearl-Tide, Sun-Key, Null-Rift, Voss, iaido.")

def tok(s):
    return re.sub(r"[^a-z0-9' ]", ' ', s.lower().replace('-', ' ')).split()

def transcribe(name, model):
    cache = os.path.join(RAW, name + '.words.json')
    if os.path.exists(cache): return json.load(open(cache))
    pcm = subprocess.run([FF, '-v', 'error', '-i', A.source_audio(name), '-f', 'f32le', '-ac', '1', '-ar', '16000', '-'], capture_output=True).stdout
    audio = np.frombuffer(pcm, dtype=np.float32)
    segs, _ = model.transcribe(audio, language='en', beam_size=5, word_timestamps=True, vad_filter=False,
                               condition_on_previous_text=False, initial_prompt=PROMPT)
    out = [(w.word, float(w.start), float(w.end)) for s in segs for w in s.words]
    json.dump(out, open(cache, 'w'))
    return out

def quiet_runs(db, hop, a, b, thr):
    """(start, end) seconds of the quiet runs in [a, b]"""
    i0, i1 = max(0, int(a / hop)), min(len(db), int(b / hop))
    runs, i = [], i0
    while i < i1:
        if db[i] < thr:
            j = i
            while j < i1 and db[j] < thr: j += 1
            runs.append((i * hop, j * hop))
            i = j
        else: i += 1
    return runs

def speech_segments(db, hop, a, b, thr, min_gap=0.10, min_len=0.06):
    """(start, end) seconds of the stretches of speech in [a, b], pauses shorter than min_gap bridged"""
    i0, i1 = max(0, int(a / hop)), min(len(db), int(b / hop))
    segs, i = [], i0
    while i < i1:
        if db[i] >= thr:
            j = i
            while j < i1 and db[j] >= thr: j += 1
            segs.append([i * hop, j * hop])
            i = j
        else: i += 1
    merged = []
    for sg in segs:
        if merged and sg[0] - merged[-1][1] < min_gap: merged[-1][1] = sg[1]
        else: merged.append(sg)
    return [(x, y) for x, y in merged if y - x >= min_len]


def lines_for(name, words=None, thr=-42.0):
    sr, x = A.load(name)
    meta = json.load(open(os.path.join(RAW, name + '.json')))
    words = words if words is not None else json.load(open(os.path.join(RAW, name + '.words.json')))
    hop = 0.005
    h, w = int(sr * hop), int(sr * 0.010)
    n = (len(x) - w) // h
    idx = np.arange(n)[:, None] * h + np.arange(w)[None, :]
    db = 20 * np.log10(np.sqrt((x[idx] ** 2).mean(axis=1) + 1e-12))
    total = len(x) / sr
    script, line_of = [], []
    for li, m in enumerate(meta):
        for t in tok(m['text']): script.append(t); line_of.append(li)
    atok, atime = [], []
    for (wd, s, e) in words:
        for t in tok(wd): atok.append(t); atime.append((s, e))
    sm = difflib.SequenceMatcher(None, script, atok, autojunk=False)
    match = {}
    for a, b, size in sm.get_matching_blocks():
        for k in range(size): match[a + k] = b + k
    L = len(meta)
    first, last, cov = [None] * L, [None] * L, [0] * L
    mode = ['asr'] * L
    cnt = [0] * L
    for si, li in enumerate(line_of): cnt[li] += 1
    for si, li in enumerate(line_of):
        if si in match:
            s, e = atime[match[si]]
            first[li] = s if first[li] is None else min(first[li], s)
            last[li] = e if last[li] is None else max(last[li], e)
            cov[li] += 1
    # runs of lines the recogniser could not hear (grunts, odd names): their speech sits between the matched neighbours and is
    # split by its own pauses (or by text length when the pauses do not tell)
    li = 0
    while li < L:
        if first[li] is not None:
            li += 1
            continue
        lj = li
        while lj < L and first[lj] is None: lj += 1
        k = lj - li
        p = (last[li - 1] if li > 0 else 0.0) + 0.04
        q = (first[lj] if lj < L else total) - 0.04
        segs = speech_segments(db, hop, p, q, thr)
        while len(segs) > k and len(segs) > 1:
            gaps = [segs[i + 1][0] - segs[i][1] for i in range(len(segs) - 1)]
            i = int(np.argmin(gaps))
            segs[i:i + 2] = [(segs[i][0], segs[i + 1][1])]
        if len(segs) == k:
            for t, (a_, b_) in enumerate(segs): first[li + t], last[li + t], mode[li + t] = a_, b_, 'seg'
        else:
            lo, hi = (segs[0][0], segs[-1][1]) if segs else (p, q)
            chars = [max(1, len(meta[li + t]['text'])) for t in range(k)]
            acc = 0.0
            for t in range(k):
                first[li + t] = lo + (hi - lo) * acc / sum(chars)
                acc += chars[t]
                last[li + t] = lo + (hi - lo) * acc / sum(chars) - 0.05
                mode[li + t] = 'prop'
        li = lj
    # the cut between line k and k+1: the longest quiet stretch between their words
    cuts = [0.0]
    for k in range(L - 1):
        a, b = last[k], first[k + 1]
        if b < a: a, b = (a + b) / 2 - 0.05, (a + b) / 2 + 0.05
        runs = quiet_runs(db, hop, a - 0.06, b + 0.06, thr)
        if runs:
            s0, e0 = max(runs, key=lambda r: r[1] - r[0])
            cuts.append((s0 + e0) / 2)
        else:
            cuts.append((a + b) / 2)
    cuts.append(total)
    out = []
    for k in range(L):
        a, b = cuts[k], cuts[k + 1]
        i0, i1 = int(a / hop), min(len(db), int(b / hop))
        loud = np.where(db[i0:i1] > thr)[0]
        if len(loud) == 0:
            s, e = a, b
        else:
            s, e = (i0 + loud[0]) * hop, (i0 + loud[-1] + 1) * hop + 0.01
        out.append({'key': meta[k]['key'], 'text': meta[k]['text'], 'start': float(s), 'end': float(e), 'ratio': 1.0, 'dur': float(e - s), 'cov': cov[k] / max(1, cnt[k]), 'mode': mode[k], 'cut_lo': float(a), 'cut_hi': float(b)})
    return out

if __name__ == '__main__':
    from faster_whisper import WhisperModel
    names = sys.argv[1:] or NAMES
    model = WhisperModel('base.en', device='cpu', compute_type='int8', cpu_threads=2)
    for name in names:
        w = transcribe(name, model)
        ls = lines_for(name, w)
        cov = np.array([l['cov'] for l in ls])
        print(f"{name:12s} words={len(w):4d} lines={len(ls)} line coverage mean={cov.mean():.2f} min={cov.min():.2f} low(<0.5)={(cov<0.5).sum()}", flush=True)
