#!/usr/bin/env python3
"""Second recording session -> line files + manifest entries (merged into src/assets/voice/manifest.json).

   python3 tools/voice/build_extra.py [clip names...]

Clips (see build_texts_j.ts):
  bossdeep / bossnoble / bossfem  Sovereign lines `b<island>:<kind>`; each Sovereign's voice is dressed by an FX preset (below).
                                  bossfem also holds the female foe barks `foe:f:<kind>:<n>`.
  foem                            male foe barks `foe:m:<kind>:<n>`. When it has not been recorded yet the male barks are the
                                  female takes lowered in pitch (an interim: delete src/assets/voice/foe/m and run again once foem.wav exists).
  npc2_<role>                     extra townsfolk lines (keyed by their text, like the first session).
Manifest: boss[island][hash] = clip, foe[tag][kind] = [clip...], npc[role][hash] = clip.
"""
import json, os, subprocess, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import align as A
import align_asr as AA

FF = A.ffmpeg()
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
OUT = os.path.join(ROOT, 'src', 'assets', 'voice')
MAN = os.path.join(OUT, 'manifest.json')
SR_OUT = 24000

def fnv(text):
    h = 0x811c9dc5
    for b in ' '.join(text.split()).encode('utf-8'):
        h ^= b; h = (h * 0x01000193) & 0xffffffff
    return f'{h:08x}'

def pitch(sr, f):
    """filter chain that moves the pitch by factor f and keeps the speed (formants move with it: it reads as a bigger / smaller body)"""
    return f'asetrate={int(sr * f)},aresample={SR_OUT},atempo={1 / f:.5f}'

def layer(sr, f, vol):
    """the voice plus a copy shifted by f at `vol`"""
    return f'asplit[a][b];[b]{pitch(sr, f)},volume={vol}[g];[a][g]amix=inputs=2:normalize=0'

# what each Sovereign's voice becomes (same order as BOSS_FX in data/bossLines.ts)
def fx(name, sr):
    P = {
        'none': 'anull',
        # Vane: a voice in a crowned helm, a little metal and a slap of echo
        'inquisitor': 'highpass=f=110,equalizer=f=1800:t=q:w=1.2:g=3,aecho=0.8:0.55:28:0.22,acompressor=threshold=-18dB:ratio=3',
        # Khafre-IX: stone, deep, a long dry echo
        'monolith': f'{pitch(sr, 0.86)},lowpass=f=5200,aecho=0.8:0.8:70|140:0.4|0.25,equalizer=f=140:t=q:w=1:g=5',
        # Borealis: the shark admiral, as if heard through a ship's hull
        'admiral': f'{pitch(sr, 0.93)},lowpass=f=4300,chorus=0.6:0.9:55:0.4:0.25:2,aecho=0.8:0.65:45:0.28',
        # Ignis Vulcan: furnace roar: lower, gritty, a little crushed
        'furnace': f'{pitch(sr, 0.84)},acrusher=bits=10:mix=0.18:mode=log:aa=1,aecho=0.8:0.6:38:0.3,equalizer=f=220:t=q:w=1:g=5,lowpass=f=5600',
        # Sylvanus: the bog-king, a wet wobble
        'alchemist': f'{pitch(sr, 0.92)},vibrato=f=7:d=0.35,lowpass=f=3600,aecho=0.8:0.6:22:0.35,equalizer=f=900:t=q:w=1.5:g=3',
        # Zephyra: open air, a shimmer on top
        'valkyrie': 'highpass=f=140,equalizer=f=3200:t=q:w=1.5:g=2.5,aecho=0.8:0.55:80|160:0.3|0.18',
        # Musashi: the bone saint, a ghost an octave and a fourth below, in a cave
        'saint': f'{layer(sr, 0.79, 0.45)},highpass=f=160,aecho=0.8:0.6:110|230:0.32|0.2,lowpass=f=5200',
        # Nautilus: the toad-archon, from the bottom of the trench
        'archon': f'{pitch(sr, 0.86)},vibrato=f=5:d=0.3,lowpass=f=3200,aecho=0.8:0.7:55|110:0.38|0.24,chorus=0.5:0.9:45:0.4:0.2:2',
        # Aurelius: a choir an octave and a half above
        'seraph': f'{layer(sr, 1.5, 0.28)},aecho=0.8:0.7:90|180|300:0.34|0.22|0.14,equalizer=f=4000:t=q:w=1.5:g=2',
        # Aeon: a second voice far below, and time itself echoing
        'emperor': f'{layer(sr, 0.75, 0.55)},aecho=0.85:0.85:380|760:0.32|0.2,lowpass=f=5400,equalizer=f=120:t=q:w=1:g=4',
        # the interim male foe: the female take, lowered
        'foe_m': f'{pitch(sr, 0.80)},acrusher=bits=11:mix=0.1:mode=log:aa=1,equalizer=f=160:t=q:w=1:g=3,lowpass=f=5000',
    }
    return P[name]

BOSS_FX = ['inquisitor', 'monolith', 'admiral', 'furnace', 'alchemist', 'valkyrie', 'saint', 'archon', 'seraph', 'emperor']
TAIL = {'monolith': 0.6, 'admiral': 0.3, 'saint': 0.5, 'seraph': 0.7, 'emperor': 1.1, 'archon': 0.5, 'valkyrie': 0.4, 'furnace': 0.3}
TARGET = {'boss': -18.0, 'foe': -20.0, 'npc': -21.0}

def run_fx(seg, sr, preset):
    """float32 mono segment -> float32 mono at SR_OUT, through the preset"""
    graph = fx(preset, sr)
    cmd = [FF, '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-']
    if ';' in graph:
        cmd += ['-filter_complex', graph]
    else:
        cmd += ['-af', graph]
    cmd += ['-f', 'f32le', '-ar', str(SR_OUT), '-ac', '1', '-']
    p = subprocess.run(cmd, input=seg.astype(np.float32).tobytes(), capture_output=True)
    if p.returncode: raise RuntimeError(p.stderr.decode()[:400])
    return np.frombuffer(p.stdout, dtype=np.float32).copy()

def level(x, target_db):
    act = np.abs(x) > 0.004
    if act.sum() < 100: return x
    m = 20 * np.log10(np.sqrt(np.mean(x[act] ** 2)) + 1e-9)
    g = 10 ** ((target_db - m) / 20)
    y = x * g
    pk = np.abs(y).max()
    if pk > 0.93: y = y * (0.93 / pk)
    return y

def encode(x, path):
    p = subprocess.run([FF, '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(SR_OUT), '-ac', '1', '-i', '-', '-codec:a', 'libmp3lame', '-b:a', '48k', path],
                       input=x.astype(np.float32).tobytes(), capture_output=True)
    if p.returncode: raise RuntimeError(p.stderr.decode())

def cut(x, sr, lines, i, tail):
    l = lines[i]
    prev_end = lines[i - 1]['end'] if i else 0.0
    next_start = lines[i + 1]['start'] if i + 1 < len(lines) else len(x) / sr
    a = max(prev_end + 0.01, l['start'] - 0.05)
    b = min(next_start - 0.01, l['end'] + 0.11)
    seg = x[int(a * sr):int(b * sr)].copy()
    fi, fo = int(0.006 * sr), int(0.06 * sr)
    seg[:fi] *= np.linspace(0, 1, fi)
    seg[-fo:] *= np.linspace(1, 0, fo)
    return np.concatenate([seg, np.zeros(int(tail * sr), dtype=np.float32)])

def main():
    names = sys.argv[1:] or ['bossdeep', 'bossnoble', 'bossfem', 'foem'] + [f'npc2_{r}' for r in ('captain', 'smith', 'herbalist', 'beastmaster', 'elder', 'merchant', 'villager1', 'villager2')]
    names = [n for n in names if os.path.exists(os.path.join(A.RAW, n + '.json')) and any(os.path.exists(os.path.join(A.RAW, n + e)) for e in ('.wav', '.flac'))]
    man = json.load(open(MAN)) if os.path.exists(MAN) else {'v': 1, 'hero': {}, 'npc': {}}
    man.setdefault('foe', {}); man.setdefault('boss', {})
    report = []
    made = {'boss': 0, 'foe': 0, 'npc': 0}
    for name in names:
        lines = AA.lines_for(name)
        sr, x = A.load(name)
        role = name[5:] if name.startswith('npc2_') else None
        if role:
            os.makedirs(os.path.join(OUT, 'npc', role), exist_ok=True)
        for i, l in enumerate(lines):
            if l['mode'] == 'prop' or l.get('cov', 1) < 0.34:
                report.append(f"  skipped {name} #{i} cov={l.get('cov', 1):.2f} mode={l['mode']} {l['text'][:48]!r}"); continue
            key = l['key']
            if role:
                kind, preset, tail = 'npc', 'none', 0.0
                rel = f'npc/{role}/v2_{i:03d}.mp3'
            elif key.startswith('b') and ':' in key and not key.startswith('foe'):
                isl = int(key[1:key.index(':')]); kk = key.split(':')[1]
                preset = BOSS_FX[isl]; tail = TAIL.get(preset, 0.25); kind = 'boss'
                rel = f'boss/{isl}/{kk}.mp3'
            else:
                _, tag, kk, n = key.split(':')
                preset, tail, kind = 'none', 0.15, 'foe'
                rel = f'foe/{tag}/{kk}_{n}.mp3'
            seg = cut(x, sr, lines, i, tail)
            y = level(run_fx(seg, sr, preset), TARGET[kind])
            os.makedirs(os.path.dirname(os.path.join(OUT, rel)), exist_ok=True)
            encode(y, os.path.join(OUT, rel))
            clip = {'f': rel, 'd': round(len(y) / SR_OUT, 2)}
            if kind == 'npc': man['npc'].setdefault(role, {})[fnv(l['text'])] = clip
            elif kind == 'boss': man['boss'].setdefault(str(isl), {})[fnv(l['text'])] = clip
            else:
                arr = man['foe'].setdefault(tag, {}).setdefault(kk, [])
                arr[:] = [c for c in arr if c['f'] != rel] + [clip]
            made[kind] += 1
            # interim male barks: the female take, lowered (only while no male recording exists)
            if kind == 'foe' and tag == 'f' and not os.path.exists(os.path.join(A.RAW, 'foem.wav')) and 'Voss' not in l['text']:
                ym = level(run_fx(seg, sr, 'foe_m'), TARGET['foe'])
                relm = f'foe/m/{kk}_{n}.mp3'
                os.makedirs(os.path.dirname(os.path.join(OUT, relm)), exist_ok=True)
                encode(ym, os.path.join(OUT, relm))
                arr = man['foe'].setdefault('m', {}).setdefault(kk, [])
                arr[:] = [c for c in arr if c['f'] != relm] + [{'f': relm, 'd': round(len(ym) / SR_OUT, 2)}]
        print(f'{name:18s} lines={len(lines)}', flush=True)
    json.dump(man, open(MAN, 'w'), separators=(',', ':'))
    print('\n'.join(report))
    tot = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(OUT) for f in fs)
    print('made', made, 'total bytes', tot)

if __name__ == '__main__':
    main()
