#!/usr/bin/env python3
"""Builds the text of each voice clip (<= 1500 chars, one voice per clip) from the NPC corpus + the hero's barks.
   python3 tools/voice/build_texts.py            -> voice_raw/<clip>.txt + voice_raw/<clip>.json
"""
import json, re, os, sys
ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, '..', '..', 'voice_raw')
os.makedirs(OUT, exist_ok=True)
D = json.load(open(os.path.join(ROOT, 'lines_alive.json')))
LIMIT = 1496

HERO = [
  ('atk', 'Hah!'), ('atk', 'Yaah!'), ('atk', 'Take this!'), ('atk', 'Here I come!'), ('atk', 'Hyaah!'),
  ('heavy', 'Feel the iron!'), ('heavy', 'Break!'), ('heavy', 'This ends now!'),
  ('crit', 'Right through!'), ('crit', 'Found the gap!'),
  ('hurt', 'Ugh!'), ('hurt', 'Not bad.'), ('hurt', 'Argh! Is that all you have?'),
  ('dodge', 'Too slow!'), ('dodge', 'Nice try.'), ('dodge', 'I see you!'),
  ('parry', 'Not today!'), ('parry', 'Got it!'),
  ('gbreak', 'Your guard is gone!'),
  ('win', 'Another fight won.'), ('win', 'It is over. Rest easy.'), ('win', 'One step closer.'),
  ('low', 'I am not done yet!'), ('low', 'Still standing!'),
  ('ult', 'Aether, answer me!'), ('ult', 'Overdrive!'),
  ('combo_wolf', 'Together! Moonfang Rush!'), ('combo_hawk', 'Together! Skyfall Volley!'), ('combo_lynx', 'Together! Cinder Fury!'),
  ('combo_bear', 'Together! Earthbreaker!'), ('combo_stag', 'Together! Aether Stampede!'),
  ('unseal', "By the Sovereign's key... open!"), ('chest', 'Now that is treasure.'), ('capture', 'Easy now, friend.'),
  ('ascend', 'Onward!'), ('heal', 'That helps.'),
]

HERO2 = [
  ('atk', 'Here we go!'), ('atk', 'Stand your ground!'), ('atk', 'Eat steel!'), ('atk', 'On your guard!'),
  ('heavy', 'Down you go!'), ('heavy', 'Feel that!'), ('heavy', 'Crush!'),
  ('crit', 'Clean cut!'), ('crit', 'Got you!'), ('crit', 'Perfect strike!'),
  ('hurt', 'Gah!'), ('hurt', 'That hurt.'), ('hurt', 'I felt that.'),
  ('dodge', 'Missed me!'), ('dodge', 'Not this time.'), ('dodge', 'Too easy.'),
  ('parry', 'Blocked!'), ('parry', 'Is that all?'), ('parry', 'Counter!'),
  ('win', 'Done.'), ('win', 'Stay down.'), ('win', "That's how it's done."),
  ('low', 'Hold on...'), ('low', 'Just a scratch.'),
  ('ally', 'Good work!'), ('ally', "That's it, friend!"), ('ally', 'Nice one!'), ('ally', 'Together, always.'),
  ('tame', 'Welcome to the team!'), ('tame', 'Gotcha! Easy now.'),
  ('heal', 'Better.'), ('heal', 'Back on my feet.'),
  ('ult', "Everything I've got!"), ('ult', 'Aether, burn bright!'),
  ('chest', "Now that's a haul."), ('chest', 'Look at that shine.'),
  ('ascend', 'Next isle. Let us go.'),
]

def sentences(t):
    # split after . ! ? when the next word starts a new sentence (ellipses stay inside one sentence)
    return [s for s in re.split(r'(?<=[.!?])(?<!\.\.\.)\s+(?=[A-Z"\'])', t.strip()) if s]

def prio(where):
    k = where.split(':')[1]
    if k in ('root', 'healed', 'gift', 'again'): return 1
    if k.startswith('r'): return 2 + int(k[1:]) * 0.01
    return 3

clips = {}
clips['hero'] = [{'key': k, 'text': t} for k, t in HERO]
clips['hero2'] = [{'key': k, 'text': t} for k, t in HERO2]
for role, v in D.items():
    items = [{'text': t, 'where': w} for t, w in zip(v['unique'], v['where'])]
    for i, it in enumerate(items): it['i'] = i
    chosen, used = [], 0
    for it in sorted(items, key=lambda x: (prio(x['where']), int(x['where'].split(':')[0]), x['i'])):
        cost = len(it['text']) + 2
        if used + cost <= LIMIT:
            chosen.append(it); used += cost
    chosen.sort(key=lambda x: (int(x['where'].split(':')[0]), x['i']))
    clips[role] = [{'key': it['text'], 'text': it['text']} for it in chosen]
    dropped = [it['text'] for it in items if it not in chosen]
    clips[role + '__dropped'] = dropped

for name, lines in clips.items():
    if name.endswith('__dropped'): continue
    text = '\n\n'.join(l['text'] for l in lines)
    meta = [{'key': l['key'], 'text': l['text'], 'sent': len(sentences(l['text']))} for l in lines]
    open(os.path.join(OUT, name + '.txt'), 'w').write(text)
    json.dump(meta, open(os.path.join(OUT, name + '.json'), 'w'), indent=1)
    dr = clips.get(name + '__dropped', [])
    print(f"{name:12s} lines={len(lines):3d} chars={len(text):5d} sentences={sum(m['sent'] for m in meta):3d} dropped={len(dr)}")
