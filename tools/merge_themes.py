#!/usr/bin/env python3
"""Merges the plain-text theme files into the JSON the builder reads.
  themes_core.txt  -> "core" tier (the top 10) for existing daily words
  themes_new1.txt  -> new daily words (cores.txt + themes_daily.json)
  themes_new2.txt  -> new pack words (packs.json + themes_packs.json)
Safe to run again: it only adds what is missing."""
import json
from pathlib import Path
HERE = Path(__file__).resolve().parent
lines = lambda f: [l.strip() for l in (HERE / f).read_text().splitlines() if l.strip() and not l.startswith('#')]
words = lambda s: [w.strip() for w in s.split(',') if w.strip()]
def dedupe(t):
    seen, out = set(), {}
    for tier in ('core', 'close', 'warm'):
        out[tier] = [w for w in t.get(tier, []) if not (w.lower() in seen or seen.add(w.lower()))]
    return {k: v for k, v in out.items() if v}

daily = json.loads((HERE / 'themes_daily.json').read_text())
packs_t = json.loads((HERE / 'themes_packs.json').read_text())
packs = json.loads((HERE / 'packs.json').read_text())
cores = (HERE / 'cores.txt').read_text().split()

for l in lines('themes_core.txt'):
    k, v = l.split(':', 1); k = k.strip()
    t = daily.setdefault(k, {}); t['core'] = words(v); daily[k] = dedupe(t)
new_daily = []
for l in lines('themes_new1.txt'):
    c, top, close, warm = [x.strip() for x in l.split('|')]
    daily[c] = dedupe({'core': words(top), 'close': words(close), 'warm': words(warm)})
    if c not in cores: cores.append(c); new_daily.append(c)
for l in lines('themes_new2.txt'):
    p, c, top, close, warm = [x.strip() for x in l.split('|')]
    packs_t[c] = dedupe({'core': words(top), 'close': words(close), 'warm': words(warm)})
    if c not in packs[p]['cores']: packs[p]['cores'].append(c)
# new daily words that belong in a pack too
EXTRA = {'animals': 'penguin dolphin whale octopus turtle frog owl eagle parrot giraffe kangaroo panda rabbit dinosaur',
         'travel': 'pyramid cave lake waterfall lighthouse village palace camping',
         'food': 'strawberry pineapple watermelon pasta pancake cookie sandwich potato butter juice',
         'movies': 'dinosaur mermaid astronaut skeleton halloween', 'gaming': 'chess puzzle', 'music': 'radio'}
for p, ws in EXTRA.items():
    for c in ws.split():
        if c not in packs[p]['cores']: packs[p]['cores'].append(c)

(HERE / 'themes_daily.json').write_text(json.dumps(daily, indent=1, ensure_ascii=False))
(HERE / 'themes_packs.json').write_text(json.dumps(packs_t, indent=1, ensure_ascii=False))
(HERE / 'packs.json').write_text(json.dumps(packs, indent=1, ensure_ascii=False))
out, row = [], []
for c in cores:
    row.append(c)
    if len(' '.join(row)) > 70: out.append(' '.join(row)); row = []
(HERE / 'cores.txt').write_text('\n'.join(out + [' '.join(row)] if row else out) + '\n')
print(f'daily words: {len(cores)} (+{len(new_daily)}), themes: daily {len(daily)}, packs {len(packs_t)}')
print({k: len(v['cores']) for k, v in packs.items() if not k.startswith('_')})
