# Builds data/lc_cats.json for Last Call from tools/lc_categories*.txt.
#
# Each file: "Q <prompt>" starts a category; items follow, comma separated, alternate names joined
# by "/". The same prompt can appear in several files: the items are merged (later files tend to
# hold the deeper, more obscure answers). Items ending in "?" are left out.
#
# Short forms are added automatically when they can only mean one answer in the category and
# aren't a plain everyday word: "Arctic" for Arctic Ocean, "Kahlo" for Frida Kahlo, "Basset" for
# Basset Hound. "Red" never matches Red Sea, and a short form two answers share goes to neither.
#
# Rarity: an item's place in the list (written most-famous-first) blended with how common its name
# is (wordfreq); alphabetical lists use frequency alone. Most common 15% = House Wine (at most 22),
# then Top Shelf (25%, at most 50), Vintage (30%, at most 120), Private Reserve (the rest).
#
# Run with the build venv:  python tools/build_lc_cats.py
import glob, json, os, re, unicodedata
from wordfreq import zipf_frequency

HERE = os.path.dirname(__file__)
def key(s):  # must match lcKey() in lastcall.js
    s = unicodedata.normalize('NFD', s.lower())
    s = ''.join(c for c in s if not unicodedata.combining(c))
    s = s.replace('&', 'and').replace('+', 'plus').replace('#', 'sharp')
    return re.sub(r'[^a-z0-9]', '', s)

# words that only say what kind of thing it is; dropping them leaves the real name
GENERIC = set('''the of and a an ocean sea river lake mount mt mountain mountains island islands city desert
  cheese bread sauce dressing tea coffee dog cat hound breed tree flower fish shark whale bird beetle moth
  butterfly ant bee wasp fly snake lizard frog monkey horse cattle pasta salad soup curry roll cake pie
  dance the ii iii'''.split())
PERSONISH = re.compile(r'painter|scientist|composer|philosopher|president|rapper|footballer|cricketer|driver|player|singer|monarch|emperor|author|writer|director|detective|villain|inventor|explorer|mathematician', re.I)

cats, order, first = {}, [], {}
for path in sorted(glob.glob(os.path.join(HERE, 'lc_categories*.txt')), key=lambda p: (not p.endswith('categories.txt'), p)):
    cur = None
    for line in open(path, encoding='utf-8'):
        line = line.strip()
        if not line or line.startswith('#'): continue
        if line.startswith('Q '):
            q = line[2:].strip()
            if q not in cats: cats[q] = []; order.append(q)
            cur = cats[q]; first.setdefault(q, path); cur.append(('#src', path)); continue
        cur += [x.strip() for x in line.split(',') if x.strip()]

def stripped(n):
    toks = re.findall(r"[a-z0-9']+", unicodedata.normalize('NFD', n.lower()).encode('ascii', 'ignore').decode())
    core = [t for t in toks if t not in GENERIC]
    return key(' '.join(core)) if core and len(core) < len(toks) else None

out, added = [], 0
for q in order:
    seen, items, owner = set(), [], {}       # owner: key or "Mediterranean"-style stripped form -> item
    src = None
    for raw in cats[q]:
        if isinstance(raw, tuple): src = raw[1]; continue
        if raw.endswith('?'): continue
        names = [n.strip() for n in raw.split('/') if n.strip()]
        if not names: continue
        keys = [key(n) for n in names if key(n)]
        soft = [k for k in (stripped(n) for n in names) if k]
        hit = next((owner[k] for k in keys + soft if k in owner), None)
        if hit is not None:                  # the same answer written another way: merge the names in
            for n in names:
                k = key(n)
                if k and k not in seen: hit[2].append(k); hit[4].append(n); seen.add(k); owner[k] = hit
            continue
        keys = [k for i, k in enumerate(keys) if k not in seen and k not in keys[:i]]
        if not keys: continue
        it = [names[0], 0, keys, len(items), names, src == first[q]]
        items.append(it); seen.update(keys)
        for k in keys + soft: owner.setdefault(k, it)
        if PERSONISH.search(q):
            for n in names:
                toks = n.split()
                if len(toks) >= 2 and len(key(toks[-1])) >= 4: owner.setdefault(key(toks[-1]), it)
    # how well known: the main name, or a longer alternate name if that's more common
    for it in items:
        it[1] = max([zipf_frequency(it[0], 'en')] + [min(zipf_frequency(n, 'en'), 4.2) - .3 for n in it[4][1:] if len(key(n)) >= 4])
    # automatic short forms
    cand = {}
    for it in items:
        forms = set()
        for n in it[4]:
            toks = re.findall(r"[a-z0-9']+", unicodedata.normalize('NFD', n.lower()).encode('ascii', 'ignore').decode())
            core = [t for t in toks if t not in GENERIC]
            if 0 < len(core) < len(toks): forms.add(' '.join(core))
            if PERSONISH.search(q) and len(toks) >= 2: forms.add(toks[-1])
        for f in forms:
            k = key(f)
            if len(k) < 4 or k in seen: continue
            if zipf_frequency(f, 'en') >= 4.95: continue     # a plain word ("red", "north", "black")
            cand.setdefault(k, set()).add(id(it))
    byid = {id(it): it for it in items}
    for k, owners in cand.items():
        if len(owners) == 1:
            byid[next(iter(owners))][2].append(k); added += 1
    n = len(items)
    if n < 20: print(f'  skipped (only {n} answers): {q}'); continue
    base = [it for it in items if it[5]]            # judge the order by the category's original list
    alpha = sum(base[i][0] <= base[i + 1][0] for i in range(len(base) - 1)) / max(1, len(base) - 1) > .8
    zr = {it[3]: r for r, it in enumerate(sorted(items, key=lambda t: -t[1]))}
    score = lambda it: zr[it[3]] / n if alpha else .6 * it[3] / n + .4 * zr[it[3]] / n
    items.sort(key=score)
    # House Wine is what most people would say, so it stays a small group even in huge lists
    c0 = max(3, min(.15 * n, 22)); c1 = c0 + max(4, min(.25 * n, 50)); c2 = c1 + max(5, min(.30 * n, 120))
    res = [[it[0], 0 if i < c0 else 1 if i < c1 else 2 if i < c2 else 3] + it[2] for i, it in enumerate(items)]
    out.append({'q': q, 'items': res})
    print(f"{len(res):5d}  {q}")
json.dump(out, open(os.path.join(HERE, '..', 'data', 'lc_cats.json'), 'w'), separators=(',', ':'), ensure_ascii=False)
print(len(out), 'categories,', sum(len(c['items']) for c in out), 'items,', added, 'short forms added')
