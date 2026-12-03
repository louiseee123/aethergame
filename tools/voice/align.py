#!/usr/bin/env python3
"""Aligns a multi-line TTS clip to its script: finds the silences, then picks the sentence boundaries with a small DP
(expected sentence length from its characters + a bonus for long silences). Returns the start/end of every line.
   python3 tools/voice/align.py <clip name> [--report]
"""
import json, os, re, subprocess, sys
import numpy as np
from scipy.io import wavfile

RAW = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'voice_raw')

def sentences(t):
    return [s for s in re.split(r'(?<=[.!?])(?<!\.\.\.)\s+(?=[A-Z"\'])', t.strip()) if s]

def ffmpeg():
    """the ffmpeg binary (pip install imageio-ffmpeg gives a static one)"""
    p = '/tmp/bin/ffmpeg'
    if os.path.exists(p): return p
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()

def source_audio(name):
    """the raw TTS clip: a wav, or the flac it was archived as"""
    for ext in ('.wav', '.flac'):
        p = os.path.join(RAW, name + ext)
        if os.path.exists(p): return p
    raise FileNotFoundError(name)

def load(name):
    p = source_audio(name)
    if p.endswith('.flac'):
        tmp = f'/tmp/voice_{name}.wav'
        if not os.path.exists(tmp): subprocess.run([ffmpeg(), '-y', '-v', 'error', '-i', p, tmp], check=True)
        p = tmp
    sr, x = wavfile.read(p)
    x = x.astype(np.float32) / 32768.0 if x.dtype == np.int16 else x.astype(np.float32)
    if x.ndim > 1: x = x.mean(axis=1)
    return sr, x

def gaps(x, sr, thr_db=-40.0, min_len=0.08, hop_s=0.005):
    hop = int(sr * hop_s); win = int(sr * 0.010)
    n = (len(x) - win) // hop
    idx = np.arange(n)[:, None] * hop + np.arange(win)[None, :]
    rms = np.sqrt((x[idx] ** 2).mean(axis=1) + 1e-12)
    db = 20 * np.log10(rms)
    quiet = db < thr_db
    out, i = [], 0
    while i < n:
        if quiet[i]:
            j = i
            while j < n and quiet[j]: j += 1
            if (j - i) * hop_s >= min_len: out.append((i * hop_s, j * hop_s + 0.010))
            i = j
        else: i += 1
    return out, n * hop_s + 0.010

def align(name, lam_in=0.9, lam_line=0.9, thr_db=-40.0, min_len=0.08, iters=2, sig_rel=0.20):
    sr, x = load(name)
    meta = json.load(open(os.path.join(RAW, name + '.json')))
    G, total = gaps(x, sr, thr_db, min_len)
    # the leading and trailing silence bound the speech
    t0 = G[0][1] if G and G[0][0] < 0.05 else 0.0
    t1 = G[-1][0] if G and G[-1][1] > total - 0.05 else total
    G = [g for g in G if g[0] > t0 + 0.05 and g[1] < t1 - 0.05]
    sents, line_of = [], []
    for li, m in enumerate(meta):
        for s in sentences(m['text']):
            sents.append(s); line_of.append(li)
    S = len(sents)
    ch = np.array([len(re.sub(r'\s', '', s)) for s in sents], dtype=np.float64)
    # boundary after sentence i is "between lines" when the next sentence belongs to another line
    between = np.array([i + 1 < S and line_of[i + 1] != line_of[i] for i in range(S - 1)])
    gap_len = np.array([g[1] - g[0] for g in G])
    speech = (t1 - t0) - 0.33 * (S - 1)
    b = 0.12
    a = max(0.02, (speech - b * S) / ch.sum())
    ST = [t0] + [g[1] for g in G]          # candidate segment starts (after gap j)  index 0 = speech start
    EN = [g[0] for g in G] + [t1]          # candidate segment ends (at gap j)        last = speech end
    nG = len(G)
    INF = 1e18

    def run(a, b):
        exp = a * ch + b
        sig = sig_rel * exp + 0.10
        dp = np.full((S, nG + 1), INF); back = np.zeros((S, nG + 1), dtype=int)
        for j in range(nG + 1):
            d = EN[j] - ST[0]
            dp[0][j] = ((d - exp[0]) / sig[0]) ** 2
        for i in range(1, S):
            lam = lam_line if between[i - 1] else lam_in
            for j in range(i - 1, nG + 1):
                best, bk = INF, -1
                for k in range(i - 1, j):             # sentence i-1 ended at EN[k]; sentence i starts at ST[k+1]
                    if dp[i - 1][k] >= INF: continue
                    d = EN[j] - ST[k + 1]
                    if d <= 0.05: continue
                    c = dp[i - 1][k] + ((d - exp[i]) / sig[i]) ** 2 - lam * gap_len[k]
                    if c < best: best, bk = c, k
                dp[i][j] = best; back[i][j] = bk
        j = nG
        ends = [0] * S
        ends[S - 1] = j
        for i in range(S - 1, 0, -1):
            j = back[i][j]; ends[i - 1] = j
        seg = []
        for i in range(S):
            st = ST[0] if i == 0 else ST[ends[i - 1] + 1]
            seg.append((st, EN[ends[i]]))
        return ends, seg, exp

    for it in range(iters + 1):
        ends, seg, exp = run(a, b)
        if it == iters: break
        d = np.array([e - s0 for s0, e in seg])
        ok = (d / exp > 0.7) & (d / exp < 1.4)
        if ok.sum() > 8:
            A_ = np.vstack([ch[ok], np.ones(ok.sum())]).T
            a, b = np.linalg.lstsq(A_, d[ok], rcond=None)[0]
            b = max(0.0, b)
    # lines
    lines = []
    for li, m in enumerate(meta):
        ids = [i for i in range(S) if line_of[i] == li]
        s, e = seg[ids[0]][0], seg[ids[-1]][1]
        expd = float(sum(exp[i] for i in ids)) + 0.25 * (len(ids) - 1)
        lines.append({'key': m['key'], 'text': m['text'], 'start': s, 'end': e, 'ratio': (e - s) / expd, 'dur': e - s})
    info = {'a': a, 'S': S, 'gaps': nG, 'sr': sr, 'dur': total}
    bgap = [gap_len[ends[i]] for i in range(S - 1)]
    info['between_gap_mean'] = float(np.mean([bgap[i] for i in range(S - 1) if between[i]])) if between.any() else 0
    info['within_gap_mean'] = float(np.mean([bgap[i] for i in range(S - 1) if not between[i]])) if (~between).any() else 0
    return lines, info, seg

if __name__ == '__main__':
    name = sys.argv[1]
    lines, info, seg = align(name)
    print(name, {k: (round(v, 3) if isinstance(v, float) else v) for k, v in info.items()})
    r = np.array([l['ratio'] for l in lines])
    print(' ratio min/med/max', r.min().round(2), np.median(r).round(2), r.max().round(2), ' outside[.65,1.5]:', int(((r < 0.65) | (r > 1.5)).sum()))
    for l in lines:
        flag = '  <<<' if (l['ratio'] < 0.65 or l['ratio'] > 1.5) else ''
        if '--report' in sys.argv or flag:
            print(f"  {l['start']:7.2f}-{l['end']:7.2f} r={l['ratio']:.2f} {l['text'][:60]!r}{flag}")
