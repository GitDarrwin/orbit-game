#!/usr/bin/env python3
"""
ORBIT data builder
==================
Ranks every known English word by closeness in meaning to each core word,
using pre-trained word vectors (spaCy en_core_web_lg, ~240k words with vectors).

Outputs (into ../data):
  vocab.txt           every word players may guess (normalised keys, one per line)
  words/<core>.json   {"w": core, "top": [closest word, 2nd closest, ...]}  (rank = index + 1)
  days.json           the daily order of core words
  packs.json          category packs (anime, movies, sports, food, gaming) + "all"
  aliases.json        variant -> main word (fireman -> firefighter)

Layers applied on top of the vectors:
  * typo filter      drops misspellings ("coffe") using a dictionary + word frequency
  * plural grouping  flames/flame count as one word (same normalise() as the game)
  * no freebies      forms of the core word itself (fires, fired, firing) are removed
  * local layer      tools/local.json, hand-picked words (e.g. Sri Lankan) placed at a chosen rank
  * aliases          tools/aliases.json, merged so the variant shows the main word
  * blocklist        tools/blocklist.txt, adult/offensive words never ranked, shown or accepted

Setup (once):
  python3 -m venv .venv && . .venv/bin/activate
  pip install spacy wordfreq english-words
  pip install https://github.com/explosion/spacy-models/releases/download/en_core_web_lg-3.8.0/en_core_web_lg-3.8.0-py3-none-any.whl
Run:
  python tools/build_words.py
"""
import json, re, random, sys, os
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "data"
TOP_N = 5000            # ranked words stored per core word
MIN_ZIPF_TOP = 2.0      # ranked list: word must be at least this common (or in the dictionary)
MIN_ZIPF_ANY = 2.3      # a non-dictionary word counts as "real" at this frequency
MIN_ZIPF_NICHE = 1.2    # rarer words (enderman, ghast) are allowed only for category words...
NICHE_TOP = 300         # ...and only if they land in that word's top 300
ALPHA = re.compile(r"[a-z]{2,20}")

def normalise(s: str) -> str:
    """MUST match norm() in index.html."""
    s = s.lower().strip()
    s = re.sub(r"^(the|a|an)\s+", "", s)
    s = re.sub(r"[^a-z0-9]", "", s)
    if len(s) > 4 and s.endswith("ies"): s = s[:-3] + "y"
    elif len(s) > 4 and s.endswith("ves"): s = s[:-3] + "f"
    elif len(s) > 3 and s.endswith("s") and not s.endswith("ss") and not s.endswith("us"): s = s[:-1]
    return s

def edits1(w):
    letters = "abcdefghijklmnopqrstuvwxyz"
    splits = [(w[:i], w[i:]) for i in range(len(w) + 1)]
    deletes = [a + b[1:] for a, b in splits if b]
    transposes = [a + b[1] + b[0] + b[2:] for a, b in splits if len(b) > 1]
    replaces = [a + c + b[1:] for a, b in splits if b for c in letters]
    inserts = [a + c + b for a, b in splits for c in letters]
    return set(deletes + transposes + replaces + inserts)

SLUR_PARTS = ("nigg", "fagg",    # never allow any word containing these, whatever the spelling
              "fuck", "shit", "cunt", "bitch", "whore", "slut", "asshole", "dickhead", "jackass", "dumbass", "retard", "whiteboy", "douch")
# core words too rare for the main word list: use their own vector, or the mean of related words
PROXIES = {"kpop": ["korean", "pop", "idol"], "youtuber": ["youtube", "vlogger", "vlog"]}

BANDS = {"core": (1, 10), "close": (11, 60), "warm": (61, 400)}   # rank bands that match the score tiers

def apply_themes(core, top, theme, blocked):
    """Lift hand-written associations into their tier: a word already ranked inside (or above) its band stays put,
    anything ranked lower (or missing) is moved into the band, spread evenly in the order listed."""
    if not theme: return top
    # drop: words the vectors rank high only because of an unrelated meaning (Shogun Rua the UFC fighter, for shogun)
    drops = {normalise(w) for w in theme.get("drop", [])}
    if drops: top = [t for t in top if normalise(t) not in drops]
    ck = normalise(core); stem = ck[:-1] if ck.endswith("e") and len(ck) > 3 else ck
    def ok(w):
        k = normalise(w)
        if len(k) < 2 or k == ck or w in blocked or k in blocked: return False
        if core in w.lower().split(): return False                          # "dark chocolate" for chocolate
        if k.startswith(stem) and len(k) - len(stem) <= 4: return False      # plain forms of the core word
        if w.lower().startswith(core) and len(w) - len(core) <= 3: return False
        return True
    keyed = lambda: {normalise(t): i for i, t in reversed(list(enumerate(top)))}
    pos0, done, plan = keyed(), set(), []
    for tier in ("core", "close", "warm"):
        for w in theme.get(tier, []):
            k = normalise(w)
            if k in done or not ok(w): continue
            done.add(k); plan.append((tier, w, pos0.get(k)))
    # take every themed word out, then place each tier's words inside its band:
    # evenly spread in the listed order, or at the old rank if that was already better
    top = [t for t in top if normalise(t) not in done]
    for tier in ("core", "close", "warm"):
        lo, hi = BANDS[tier]
        items = [(w, p) for tr, w, p in plan if tr == tier]
        n = len(items); targets = []
        for i, (w, p) in enumerate(items):
            t = lo - 1 + (i * (hi - lo + 1)) // max(n, 1)
            if p is not None and p < t: t = max(lo - 1, p)
            targets.append((t, i, w))
        prev = -1
        for t, i, w in sorted(targets):
            t = max(t, prev + 1); top.insert(t, w); prev = t
    return top

def main():
    import spacy
    from wordfreq import zipf_frequency
    from english_words import get_english_words_set

    print("loading vectors…")
    nlp = spacy.load("en_core_web_lg", exclude=["parser", "ner", "tagger", "lemmatizer", "attribute_ruler", "senter", "tok2vec"])
    vec = nlp.vocab.vectors
    dictionary = get_english_words_set(["web2", "gcide"], lower=True, alpha=True)
    blocked = set()
    if (HERE / "blocklist.txt").exists():
        for line in (HERE / "blocklist.txt").read_text().splitlines():
            if not line.startswith("#"): blocked.update(w.strip().lower() for w in line.split() if w.strip())

    daily_cores = [w.strip().lower() for w in (HERE / "cores.txt").read_text().split() if w.strip()]
    packs = {k: v for k, v in json.loads((HERE / "packs.json").read_text()).items() if not k.startswith("_")}
    cores = list(dict.fromkeys(daily_cores + [c for p in packs.values() for c in p["cores"]]))
    local = json.loads((HERE / "local.json").read_text())
    aliases = json.loads((HERE / "aliases.json").read_text())
    local = {k: v for k, v in local.items() if not k.startswith("_")}
    aliases = {k: v for k, v in aliases.items() if not k.startswith("_")}
    themes = {}
    for f in ("themes_packs.json", "themes_daily.json"):
        if (HERE / f).exists():
            themes.update({k: v for k, v in json.loads((HERE / f).read_text()).items() if not k.startswith("_")})

    # ---- candidate vocabulary: lowercase words that have a vector
    words, zipf = [], {}
    for key in vec.keys():
        w = nlp.vocab.strings[key]
        if not ALPHA.fullmatch(w) or w in blocked or normalise(w) in blocked or any(b in w for b in SLUR_PARTS) or re.search(r'(.)\1\1|(..)\2\2', w): continue
        z = zipf_frequency(w, "en")
        indict = w in dictionary
        if not (indict or z >= MIN_ZIPF_NICHE): continue
        words.append(w); zipf[w] = (z, indict)
    words = sorted(set(words))
    print(f"real words with vectors: {len(words)}")

    # typo filter: a non-dictionary word that is 1 edit away from a much more common word
    common = {w for w in words if zipf[w][0] >= 3.0}
    def is_typo(w):
        z, indict = zipf[w]
        if indict: return False
        for e in edits1(w):
            if e in common and zipf[e][0] >= z + 1.0: return True
        return False
    words = [w for w in words if not is_typo(w)]
    niche = {w for w in words if not zipf[w][1] and zipf[w][0] < MIN_ZIPF_ANY}
    pack_cores = {c for p in packs.values() for c in p["cores"]}
    print(f"niche words (category lists only): {len(niche)}")
    print(f"after typo filter: {len(words)}")

    M = np.array([vec[nlp.vocab.strings[w]] for w in words], dtype=np.float32)
    M /= np.linalg.norm(M, axis=1, keepdims=True) + 1e-9
    index = {w: i for i, w in enumerate(words)}

    # ---- vocab (normalised keys) players may guess
    vocab_keys = {normalise(w) for w in words if w not in niche}
    for core, extra in local.items():
        vocab_keys.update(normalise(w) for w in extra)
    vocab_keys.update(normalise(a) for a in aliases)
    (OUT / "words").mkdir(parents=True, exist_ok=True)

    ok_cores = []
    for core in cores:
        if core in index:
            q = M[index[core]]
        else:
            if nlp.vocab.has_vector(core):
                q = nlp.vocab.get_vector(core).astype(np.float32)
            elif core in PROXIES and any(p in index for p in PROXIES[core]):
                q = np.mean([M[index[p]] for p in PROXIES[core] if p in index], axis=0)
            else:
                print(f"  ! skipping '{core}': no vector"); continue
            q = q / (np.linalg.norm(q) or 1)
        sims = M @ q
        order = np.argsort(-sims)
        ck = normalise(core)
        groups, ranked = {}, []
        for i in order:
            w = words[i]
            z, indict = zipf[w]
            if w in niche:
                if core not in pack_cores or len(ranked) >= NICHE_TOP: continue
            elif z < MIN_ZIPF_TOP and not indict: continue
            k = normalise(w)
            if k == ck: continue
            # no freebies: forms of the core word (fires, fired, firing, coffees)
            stem = ck[:-1] if ck.endswith("e") and len(ck) > 3 else ck
            if (k.startswith(stem) and len(k) - len(stem) <= 4) or (ck.startswith(k) and len(ck) - len(k) <= 2): continue
            if w.startswith(core) and len(w) - len(core) <= 3: continue          # raw check too: "detectives" normalises to "detectif"
            if k in groups:
                # keep the most common spelling as the display name
                g = groups[k]
                cur = g["name"]
                # prefer the singular/base form unless it is much rarer
                if (w == k and cur != k and z >= zipf[cur][0] - 1.0) or (cur != k and z > zipf[cur][0]): g["name"] = w
                continue
            groups[k] = {"name": w}; ranked.append(k)
            if len(ranked) >= TOP_N: break
        top = [groups[k]["name"] for k in ranked]
        # local layer: insert hand-picked words at the requested rank
        for w, rank in sorted(local.get(core, {}).items(), key=lambda x: x[1]):
            k = normalise(w)
            top = [t for t in top if normalise(t) != k]
            top.insert(max(0, rank - 1), w)
        top = apply_themes(core, top, themes.get(core, {}), blocked)
        top = top[:TOP_N]
        vocab_keys.update(normalise(t) for t in top)
        (OUT / "words" / f"{core}.json").write_text(json.dumps({"w": core, "top": top}, separators=(",", ":")))
        ok_cores.append(core)
        print(f"  {core:12s} → {', '.join(top[:8])}")

    (OUT / "vocab.txt").write_text("\n".join(sorted(vocab_keys)))
    print(f"vocab keys: {len(vocab_keys)}")

    # ---- daily order: shuffled with a fixed seed (stable between builds as long as cores.txt keeps its order)
    # existing days stay locked; new core words are shuffled and appended
    days_file = OUT / "days.json"
    old_days = json.loads(days_file.read_text()) if days_file.exists() else []
    days = [d for d in old_days if d in ok_cores]
    if len(days) < len(old_days): print("  ! some past core words are missing from cores.txt; their days were dropped")
    new = [c for c in daily_cores if c in ok_cores and c not in days]
    # days up to 75 days from now never move (today's Daily and Mystery Sun, and everything already played);
    # later days are reshuffled together with any new words, so new words show up within a few months, not after the old list runs out
    import datetime
    lock = (datetime.date.today() - datetime.date(2026, 11, 25)).days + 1 + 75
    rest = days[lock:] + new
    random.Random(20261125 + lock + len(rest)).shuffle(rest)
    days = days[:lock] + rest
    (OUT / "days.json").write_text(json.dumps(days))
    out_packs = {"all": {"name": "Everything", "cores": [c for c in daily_cores if c in ok_cores]}}
    for k, p in packs.items():
        out_packs[k] = {"name": p["name"], "cores": [c for c in p["cores"] if c in ok_cores]}
    (OUT / "packs.json").write_text(json.dumps(out_packs, separators=(",", ":")))
    (OUT / "aliases.json").write_text(json.dumps({normalise(a): b for a, b in aliases.items()}, separators=(",", ":")))
    print(f"done: {len(ok_cores)} core words")

if __name__ == "__main__":
    main()
