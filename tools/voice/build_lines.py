#!/usr/bin/env python3
"""Third recording session -> line files + manifest entries (merged into src/assets/voice/manifest.json).

   python3 tools/voice/build_lines.py [clip names...] [--no-acoustic]

The clips are the ones build_texts_j.ts writes (bossdeep_a, bossnoble_a, bossfem_z, foem_a, foef_a ...): one TTS call each,
one line per paragraph. The voice pauses at every sentence, and the pause between two lines is no longer than the pause inside
a line, so the cutter does not look for "the long pauses". It lines the script up with the recording in two steps:

  1. every sentence is weighed by its syllables and spread over the clip's speaking time; each sentence boundary is snapped to
     the pause that fits best (a dynamic programme over all the pauses, plus split points inside a stretch of speech for the
     rare pair of lines the voice runs together);
  2. each candidate span is compared with the same sentence spoken by espeak-ng (MFCC + dynamic time warping), and the
     boundaries are re-chosen with that acoustic evidence added to the duration fit.

Then each Sovereign's voice is dressed with its FX preset (build_extra.fx), the lines are levelled and written as
boss[island][hash of the text] and foe[tag][kind] in the manifest. Kinds without a new take keep their old recordings.

   /tmp/voice-env/bin/python tools/voice/build_lines.py     (needs numpy, scipy, imageio-ffmpeg, espeakng-loader)
"""
import ctypes, json, os, re, subprocess, sys
import numpy as np
from scipy.fftpack import dct
from scipy.signal import resample_poly
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import align as A
import build_extra as X

RAW, OUT, MAN = A.RAW, X.OUT, X.MAN
DEFAULT = ['bossdeep_a', 'bossdeep_b', 'bossnoble_a', 'bossnoble_b', 'bossfem_z'] + [f'foem_{c}' for c in 'abc'] + [f'foef_{c}' for c in 'ab']
VIRT_STEP = 0.2     # split points offered inside a stretch of speech, every this many seconds
VIRT_COST = 3.0     # what a split inside speech costs (in units of the boundary's tolerance), so a real pause wins
GAP_BONUS = 1.2     # how much a full-length pause is preferred over a short one
RHO = 4.0           # weight of the acoustic evidence (DTW distance) against the duration fit (tuned on the older clips)


def load(name):
    """any audio file -> float32 mono at 48 kHz"""
    p = A.source_audio(name)
    pcm = subprocess.run([X.FF, '-v', 'error', '-i', p, '-f', 'f32le', '-ac', '1', '-ar', '48000', '-'], capture_output=True).stdout
    return 48000, np.frombuffer(pcm, dtype=np.float32).copy()


def weight(text):
    """how long a sentence takes to say, in syllables (plus a little for every word)"""
    w = 0.0
    for word in re.findall(r"[A-Za-z']+", text):
        s = word.lower()
        n = len(re.findall(r'[aeiouy]+', s))
        if len(s) > 3 and n > 1:
            if s.endswith('e') and not s.endswith('le'):
                n -= 1
            elif s.endswith('es') and not s.endswith(('ses', 'xes', 'zes', 'ches', 'shes')):
                n -= 1
        w += max(1, n) + 0.4
    return w


# ---------------------------------------------------------------------------------------------------------------------
# espeak-ng (pip install espeakng-loader): the same sentence in a second voice, to compare against
# ---------------------------------------------------------------------------------------------------------------------
class Espeak:
    def __init__(self):
        from espeakng_loader import get_data_path, get_library_path
        lib = ctypes.CDLL(get_library_path())
        lib.espeak_Initialize.restype = ctypes.c_int
        lib.espeak_Initialize.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_char_p, ctypes.c_int]
        lib.espeak_SetVoiceByName.argtypes = [ctypes.c_char_p]
        lib.espeak_SetParameter.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_int]
        lib.espeak_Synth.argtypes = [ctypes.c_void_p, ctypes.c_size_t, ctypes.c_uint, ctypes.c_int, ctypes.c_uint, ctypes.c_uint, ctypes.POINTER(ctypes.c_uint), ctypes.c_void_p]
        lib.espeak_Synth.restype = ctypes.c_int
        self.sr = lib.espeak_Initialize(2, 0, get_data_path().encode(), 0x8000)
        self.buf = []

        def cb(wav, n, _ev):
            if wav and n > 0:
                self.buf.append(np.ctypeslib.as_array(wav, shape=(n,)).copy())
            return 0

        self._cb = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.POINTER(ctypes.c_short), ctypes.c_int, ctypes.c_void_p)(cb)
        lib.espeak_SetSynthCallback(ctypes.cast(self._cb, ctypes.c_void_p))
        lib.espeak_SetVoiceByName(b'en-us')
        lib.espeak_SetParameter(1, 165, 0)
        self.lib = lib

    def synth(self, text):
        self.buf.clear()
        b = text.encode('utf-8')
        uid = ctypes.c_uint(0)
        self.lib.espeak_Synth(b, len(b) + 1, 0, 1, 0, 1, ctypes.byref(uid), None)
        if not self.buf:
            return np.zeros(0, np.float32)
        y = np.concatenate(self.buf).astype(np.float32) / 32768.0
        loud = np.where(np.abs(y) > 0.02)[0]
        if len(loud):
            y = y[max(0, loud[0] - 440):min(len(y), loud[-1] + 440)]
        return y


_MEL = None


def mfcc(y, sr):
    """16 kHz, 25 ms frames every 10 ms: 12 cepstral coefficients + their deltas, per-utterance normalised"""
    global _MEL
    if sr != 16000:
        y = resample_poly(y, 16000, sr).astype(np.float32)
    y = np.append(y[0], y[1:] - 0.97 * y[:-1])
    fl, hop, nfft = 400, 160, 512
    if len(y) < fl:
        y = np.pad(y, (0, fl - len(y)))
    n = 1 + (len(y) - fl) // hop
    fr = y[np.arange(fl)[None, :] + hop * np.arange(n)[:, None]] * np.hamming(fl)
    P = np.abs(np.fft.rfft(fr, nfft)) ** 2
    if _MEL is None:
        mel = lambda f: 2595 * np.log10(1 + f / 700)
        imel = lambda m: 700 * (10 ** (m / 2595) - 1)
        pts = imel(np.linspace(mel(60), mel(7600), 28))
        bins = np.floor((nfft + 1) * pts / 16000).astype(int)
        fb = np.zeros((26, nfft // 2 + 1))
        for m in range(1, 27):
            l, c, r = bins[m - 1], bins[m], bins[m + 1]
            fb[m - 1, l:c] = (np.arange(l, c) - l) / max(1, c - l)
            fb[m - 1, c:r] = (r - np.arange(c, r)) / max(1, r - c)
        _MEL = fb
    C = dct(np.log(P @ _MEL.T + 1e-10), type=2, axis=1, norm='ortho')[:, 1:13]
    D = np.zeros_like(C)
    D[1:-1] = (C[2:] - C[:-2]) / 2
    F = np.hstack([C, D])
    return (F - F.mean(0)) / (F.std(0) + 1e-8)


def dtw(R, T):
    """mean cost of the best monotone warping between two feature sequences (numpy, one row at a time)"""
    n, m = len(R), len(T)
    if n == 0 or m == 0:
        return 2.0
    D = np.full((n + 1, m + 1), np.inf)
    D[0, 0] = 0
    for i in range(1, n + 1):
        d = np.linalg.norm(T - R[i - 1], axis=1)
        best = np.minimum(D[i - 1, :-1], D[i - 1, 1:])
        S = np.concatenate([[0.0], np.cumsum(d)])
        D[i, 1:] = S[1:] + np.minimum.accumulate(best - S[:-1])
    return float(D[n, m] / (n + m))


# ---------------------------------------------------------------------------------------------------------------------
def align_lines(x, sr, meta, espeak=None):
    """-> ([{key, text, start, end, ratio}], info), one entry per line of the clip's script"""
    G, total = A.gaps(x, sr, -40.0, 0.08)
    t0 = G[0][1] if G and G[0][0] < 0.05 else 0.0
    t1 = G[-1][0] if G and G[-1][1] > total - 0.05 else total
    inner = [g for g in G if g[0] > t0 + 0.05 and g[1] < t1 - 0.05]
    segs, cur = [], t0
    for a, b in inner:
        if a - cur > 0.04:
            segs.append((cur, a))
        cur = b
    if t1 - cur > 0.04:
        segs.append((cur, t1))
    # every place a sentence may end: the pauses (free) and split points inside speech (costly)
    cand, cum = [], 0.0
    for k, (a, b) in enumerate(segs):
        if k > 0:
            cand.append((a - segs[k - 1][1], a, cum))
        q = a + VIRT_STEP
        while q < b - 0.05:
            cand.append((0.0, q, cum + (q - a)))
            q += VIRT_STEP
        cum += b - a
    speech = cum
    n = len(cand)
    C = np.array([c[2] for c in cand])
    gap = np.array([c[0] for c in cand])
    # the sentences, in order
    sents, line_of = [], []
    for li, m in enumerate(meta):
        for s in A.sentences(m['text']):
            sents.append(s)
            line_of.append(li)
    S = len(sents)
    w = np.array([weight(s) for s in sents])
    exp = speech * w / w.sum()
    E = np.cumsum(exp)
    sig = np.maximum(0.3, 0.3 * exp)
    base = VIRT_COST * (gap == 0) - GAP_BONUS * np.minimum(gap, 0.5)
    pick = [0] * (S - 1)
    if S > 1:
        dp = np.full((S - 1, n), 1e18)
        back = np.zeros((S - 1, n), dtype=int)
        dp[0] = ((C - E[0]) / sig[0]) ** 2 + base
        for i in range(1, S - 1):
            cost = ((C - E[i]) / sig[i]) ** 2 + base
            best = np.full(n, 1e18)
            arg = np.zeros(n, dtype=int)
            run, run_i = 1e18, 0
            for j in range(n):
                if run < 1e17:
                    best[j] = run
                    arg[j] = run_i
                if dp[i - 1, j] < run:
                    run, run_i = dp[i - 1, j], j
            dp[i] = cost + best
            back[i] = arg
        j = int(np.argmin(dp[S - 2]))
        for i in range(S - 2, -1, -1):
            pick[i] = j
            j = back[i][j]
    info = {'speech': speech, 'total': total, 'segs': len(segs), 'sents': S, 'acoustic': 0.0, 'worst': 0.0}
    if espeak is not None and S > 1:
        # ---- step 2: re-choose with the acoustic evidence ----
        keep = [j for j in range(n) if gap[j] > 0 or j in set(pick)]
        at = {j: p for p, j in enumerate(keep)}
        # the pauses around where step 1 put each boundary (three either side): step 1's own choice is always in the window,
        # and consecutive windows are in order, so there is always a path
        wins = [keep[max(0, at[pick[i]] - 3):at[pick[i]] + 4] for i in range(S - 1)]
        refs = [mfcc(espeak.synth(s), espeak.sr) for s in sents]
        cache = {}

        def span(i, k, j):
            a = t0 if k < 0 else cand[k][1]
            b = t1 if j == n else cand[j][1] - cand[j][0]
            d = b - a
            if d < 0.3 * exp[i] or d > 3 * exp[i]:
                return None
            key = (k, j)
            if key not in cache:
                seg = x[int(max(0, a) * sr):int(min(t1 + 0.01, b) * sr)]
                cache[key] = dtw(refs[i], mfcc(seg, sr)) if len(seg) > sr * 0.05 else None
            if cache[key] is None:
                return None
            return ((d - exp[i]) / max(0.25, 0.3 * exp[i])) ** 2 + RHO * cache[key]

        prev, back2, costs = {-1: 0.0}, [], []
        for i in range(S):
            ends = [n] if i == S - 1 else wins[i]
            cur2, bk, cs = {}, {}, {}
            for j in ends:
                best, arg = 1e18, None
                for k, c in prev.items():
                    sc = span(i, k, j)
                    if sc is None:
                        continue
                    if j != n:
                        sc += VIRT_COST * (gap[j] == 0) - GAP_BONUS * min(gap[j], 0.5)
                    if c + sc < best:
                        best, arg = c + sc, k
                if arg is not None:
                    cur2[j] = best
                    bk[j] = arg
                    cs[j] = best - prev[arg]
            if os.environ.get('VOICE_DEBUG') and not cur2:
                i0 = max(0, i - 2)
                print(f"   !! no path for sentence {i} {sents[i]!r} exp={exp[i]:.2f}s starts={[(k, round((t0 if k < 0 else cand[k][1]), 2)) for k in prev]} ends={[(j, round((t1 if j == n else cand[j][1] - cand[j][0]), 2)) for j in ends]}", flush=True)
            back2.append(bk)
            costs.append(cs)
            prev = cur2
        if n in prev:
            j = n
            for i in range(S - 1, -1, -1):
                j = back2[i][j]
                if i > 0:
                    pick[i - 1] = j
            info['acoustic'] = float(np.mean([min(cs.values()) for cs in costs if cs]))
            info['worst'] = float(max(min(cs.values()) for cs in costs if cs))
    # sentence i runs from boundary i-1 (its pause's end) to boundary i (its pause's start)
    b_start = [t0] + [cand[j][1] for j in pick]
    b_end = [cand[j][1] - cand[j][0] for j in pick] + [t1]
    lines = []
    for li, m in enumerate(meta):
        ids = [i for i in range(S) if line_of[i] == li]
        s, e = b_start[ids[0]], b_end[ids[-1]]
        lines.append({'key': m['key'], 'text': m['text'], 'start': float(s), 'end': float(e), 'dur': float(e - s), 'ratio': float((e - s) / exp[ids].sum()), 'split': int(any(gap[pick[i]] == 0 for i in ids[:-1]))})
    return lines, info


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    names = args or DEFAULT
    names = [n for n in names if os.path.exists(os.path.join(RAW, n + '.json')) and any(os.path.exists(os.path.join(RAW, n + e)) for e in ('.wav', '.flac'))]
    espeak = None if '--no-acoustic' in sys.argv else Espeak()
    man = json.load(open(MAN))
    boss, foe, report, made, dropped = {}, {'m': {}, 'f': {}}, [], {'boss': 0, 'foe': 0}, []
    for name in names:
        meta = json.load(open(os.path.join(RAW, name + '.json')))
        sr, x = load(name)
        lines, info = align_lines(x, sr, meta, espeak)
        print(f"{name:14s} lines={len(lines):3d} sentences={info['sents']:3d} pauses={info['segs'] - 1:3d} speech={info['speech']:5.1f}s of {info['total']:5.1f}s  span cost mean={info['acoustic']:.2f} worst={info['worst']:.2f}", flush=True)
        bad = [l for l in lines if l['ratio'] < 0.5 or l['ratio'] > 1.9]
        for l in lines:
            if l['split']:
                print(f"   .. split inside speech: {l['text'][:50]!r}")
        if bad:
            print(f"   !! {len(bad)} line(s) with an odd length ratio: " + ', '.join(f"{l['ratio']:.2f} {l['text'][:26]!r}" for l in bad[:10]), flush=True)
        for i, l in enumerate(lines):
            key = l['key']
            if key.startswith('b') and ':' in key:
                isl, kk = key[1:key.index(':')], key.split(':')[1]
                preset = X.BOSS_FX[int(isl)]
                tail, kind, rel = X.TAIL.get(preset, 0.25), 'boss', f'boss/{isl}/{kk}.mp3'
                hash_ = X.fnv(l['text'])
                # a take whose length is far off the script's is a bad cut: keep the older recording of that line if there is one,
                # otherwise leave the line unspoken (the panel still types it)
                lo, hi = (0.6, 1.7) if hash_ in man.get('boss', {}).get(isl, {}) else (0.45, 2.2)
                if not lo <= l['ratio'] <= hi:
                    dropped.append(f"{name} {key} {l['ratio']:.2f} {l['text'][:40]!r}")
                    continue
            else:
                _, tag, kk, n = key.split(':')
                preset, tail, kind, rel = 'none', 0.15, 'foe', f'foe/{tag}/{kk}_{n}.mp3'
                if not 0.4 <= l['ratio'] <= 2.4:
                    dropped.append(f"{name} {key} {l['ratio']:.2f} {l['text'][:40]!r}")
                    continue
            seg = X.cut(x, sr, lines, i, tail)
            y = X.level(X.run_fx(seg, sr, preset), X.TARGET[kind])
            os.makedirs(os.path.dirname(os.path.join(OUT, rel)), exist_ok=True)
            X.encode(y, os.path.join(OUT, rel))
            clip = {'f': rel, 'd': round(len(y) / X.SR_OUT, 2)}
            if kind == 'boss':
                boss.setdefault(isl, {})[hash_] = clip
            else:
                foe[tag].setdefault(kk, []).append(clip)
            made[kind] += 1
            report.append({'clip': name, 'key': key, 'text': l['text'], 'start': round(l['start'], 2), 'end': round(l['end'], 2), 'dur': round(l['dur'], 2), 'ratio': round(l['ratio'], 2), 'split': l['split'], 'file': rel})
    # merge: a new take replaces the recording of the same text; a foe kind with new takes drops its old ones
    man.setdefault('foe', {})
    man.setdefault('boss', {})
    for isl, d in boss.items():
        man['boss'][isl] = {**man['boss'].get(isl, {}), **d}
    kept = []
    for tag in 'mf':
        for kind, arr in foe[tag].items():
            man['foe'].setdefault(tag, {})[kind] = arr
        missing = [k for k in man['foe'].get(tag, {}) if k not in foe[tag]]
        if missing:
            kept.append(f"{tag}: {', '.join(missing)}")
    json.dump(man, open(MAN, 'w'), separators=(',', ':'))
    # files nothing refers to any more
    used = {c['f'] for isl in man['boss'].values() for c in isl.values()} | {c['f'] for t in man['foe'].values() for arr in t.values() for c in arr}
    removed = 0
    for sub in ('boss', 'foe'):
        for dp, _, fs in os.walk(os.path.join(OUT, sub)):
            for f in fs:
                rel = os.path.relpath(os.path.join(dp, f), OUT).replace(os.sep, '/')
                if rel not in used:
                    os.remove(os.path.join(dp, f))
                    removed += 1
    json.dump(report, open('/tmp/voice_lines_report.json', 'w'), indent=1)
    print('made', made, 'removed stale files', removed)
    if dropped:
        print(f"left out {len(dropped)} badly cut line(s):")
        for d in dropped:
            print('   ', d)
    print('kinds still on the old recordings:', '; '.join(kept) if kept else 'none')


if __name__ == '__main__':
    main()
