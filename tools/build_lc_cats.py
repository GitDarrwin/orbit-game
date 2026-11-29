# Builds data/lc_cats.json for Last Call from tools/lc_categories.txt.
# Each item gets a rarity tier from its place in the list (written most-famous-first) blended with
# how common its name is (wordfreq):
# the most common 15% are House Wine, then Top Shelf (25%), Vintage (30%), Private Reserve (rest).
# Run with the build venv:  python tools/build_lc_cats.py
import json, os, re, unicodedata
from wordfreq import zipf_frequency

HERE = os.path.dirname(__file__)
def key(s):  # must match lcKey() in lastcall.js
    s = unicodedata.normalize('NFD', s.lower())
    s = ''.join(c for c in s if not unicodedata.combining(c))
    s = s.replace('&', 'and').replace('+', 'plus').replace('#', 'sharp')
    return re.sub(r'[^a-z0-9]', '', s)

cats, cur = [], None
for line in open(os.path.join(HERE, 'lc_categories.txt'), encoding='utf-8'):
    line = line.strip()
    if not line or line.startswith('#'): continue
    if line.startswith('Q '):
        cur = {'q': line[2:].strip(), 'raw': []}; cats.append(cur); continue
    cur['raw'] += [x.strip() for x in line.split(',') if x.strip()]

out = []
for c in cats:
    seen, items = set(), []
    for raw in c['raw']:
        if raw.endswith('?'): continue                    # unsure entries are left out
        names = [n.strip() for n in raw.split('/') if n.strip()]
        keys = []
        for n in names:
            k = key(n)
            if k and k not in seen and k not in keys: keys.append(k)
        if not keys or key(names[0]) in seen: continue
        seen.update(keys)
        items.append((names[0], zipf_frequency(names[0], 'en'), keys, len(items)))
    n = len(items)
    # most lists are written roughly most-famous-first, so blend that order with word frequency;
    # alphabetical lists (countries, states, elements...) use frequency alone
    alpha = sum(items[i][0] <= items[i + 1][0] for i in range(n - 1)) / max(1, n - 1) > .8
    zr = {it[3]: r for r, it in enumerate(sorted(items, key=lambda t: -t[1]))}
    score = lambda it: zr[it[3]] / n if alpha else .6 * it[3] / n + .4 * zr[it[3]] / n
    items.sort(key=score)
    res = []
    for i, (name, z, keys, _) in enumerate(items):
        p = i / n
        tier = 0 if p < .15 else 1 if p < .40 else 2 if p < .70 else 3
        res.append([name, tier] + keys)
    out.append({'q': c['q'], 'items': res})
    print(f"{len(res):4d}  {c['q']}")
json.dump(out, open(os.path.join(HERE, '..', 'data', 'lc_cats.json'), 'w'), separators=(',', ':'), ensure_ascii=False)
print(len(out), 'categories,', sum(len(c['items']) for c in out), 'items')
