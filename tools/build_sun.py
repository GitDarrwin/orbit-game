#!/usr/bin/env python3
"""Builds the Sun Swap word lists (party mode: one player picks the core word from a topic, the others guess around it).

  /tmp/wv/bin/python tools/build_sun.py            # build, write data/sun.json + any missing data/words/<core>.json
  /tmp/wv/bin/python tools/build_sun.py --report   # also print every kept word's top 10 (for a hand check)

Same ranking as build_words.py (same vocabulary, filters, no-freebies rule, themes), but it never touches days.json
or the existing lists: a core that already has a list (a daily or category word) keeps it.
Quality gate: a word whose main meaning isn't the topic (its vector sits far from the topic's centre, e.g. "bleach"
under Anime means the cleaning stuff to the vectors) is dropped, and listed so it can be checked by hand.
"""
import json, re, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_words import (normalise, edits1, apply_themes, TOP_N, MIN_ZIPF_TOP, MIN_ZIPF_ANY, MIN_ZIPF_NICHE, NICHE_TOP,
                         ALPHA, SLUR_PARTS, PROXIES)

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "data"
GATE_Z = -2.6          # drop a word this many standard deviations below its topic's average closeness to the topic
GATE_MIN = 0.30        # ...or whose closeness to its topic is below this outright

def main():
    import spacy
    from wordfreq import zipf_frequency
    from english_words import get_english_words_set
    report = "--report" in sys.argv
    raw = json.loads((HERE / "sun_topics.json").read_text()); drop_hand = set(raw.get("_drop", []))
    topics = {k: v for k, v in raw.items() if not k.startswith("_")}
    print("loading vectors…")
    nlp = spacy.load("en_core_web_lg", exclude=["parser", "ner", "tagger", "lemmatizer", "attribute_ruler", "senter", "tok2vec"])
    vec = nlp.vocab.vectors
    dictionary = get_english_words_set(["web2", "gcide"], lower=True, alpha=True)
    blocked = set()
    for line in (HERE / "blocklist.txt").read_text().splitlines():
        if not line.startswith("#"): blocked.update(w.strip().lower() for w in line.split() if w.strip())
    themes = {}
    for f in ("themes_packs.json", "themes_daily.json", "themes_sun.json"):
        if (HERE / f).exists(): themes.update({k: v for k, v in json.loads((HERE / f).read_text()).items() if not k.startswith("_")})

    # ---- the same candidate vocabulary as build_words.py
    words, zipf = [], {}
    for key in vec.keys():
        w = nlp.vocab.strings[key]
        if not ALPHA.fullmatch(w) or w in blocked or normalise(w) in blocked or any(b in w for b in SLUR_PARTS) or re.search(r'(.)\1\1|(..)\2\2', w): continue
        z = zipf_frequency(w, "en"); indict = w in dictionary
        if not (indict or z >= MIN_ZIPF_NICHE): continue
        words.append(w); zipf[w] = (z, indict)
    words = sorted(set(words))
    common = {w for w in words if zipf[w][0] >= 3.0}
    def is_typo(w):
        z, indict = zipf[w]
        if indict: return False
        return any(e in common and zipf[e][0] >= z + 1.0 for e in edits1(w))
    words = [w for w in words if not is_typo(w)]
    niche = {w for w in words if not zipf[w][1] and zipf[w][0] < MIN_ZIPF_ANY}
    M = np.array([vec[nlp.vocab.strings[w]] for w in words], dtype=np.float32)
    M /= np.linalg.norm(M, axis=1, keepdims=True) + 1e-9
    index = {w: i for i, w in enumerate(words)}

    def qvec(core):
        if core in index: return M[index[core]]
        if nlp.vocab.has_vector(core): q = nlp.vocab.get_vector(core).astype(np.float32)
        elif core in PROXIES and any(p in index for p in PROXIES[core]): q = np.mean([M[index[p]] for p in PROXIES[core] if p in index], axis=0)
        else: return None
        return q / (np.linalg.norm(q) or 1)

    def rank(core, q):                      # == build_words.py's ranking, with category-word (niche) rules
        sims = M @ q; order = np.argsort(-sims); ck = normalise(core); groups, ranked = {}, []
        stem = ck[:-1] if ck.endswith("e") and len(ck) > 3 else ck
        for i in order:
            w = words[i]; z, indict = zipf[w]
            if w in niche:
                if len(ranked) >= NICHE_TOP: continue
            elif z < MIN_ZIPF_TOP and not indict: continue
            k = normalise(w)
            if k == ck: continue
            if (k.startswith(stem) and len(k) - len(stem) <= 4) or (ck.startswith(k) and len(ck) - len(k) <= 2): continue
            if w.startswith(core) and len(w) - len(core) <= 3: continue
            if k in groups:
                g = groups[k]; cur = g["name"]
                if (w == k and cur != k and z >= zipf[cur][0] - 1.0) or (cur != k and z > zipf[cur][0]): g["name"] = w
                continue
            groups[k] = {"name": w}; ranked.append(k)
            if len(ranked) >= TOP_N: break
        top = [groups[k]["name"] for k in ranked]
        return apply_themes(core, top, themes.get(core, {}), blocked)[:TOP_N]

    vocab_p = OUT / "vocab.txt"; vocab = set(x for x in vocab_p.read_text().split("\n") if x)
    out, built, dropped, nov = {}, 0, {}, []
    for tk, t in topics.items():
        cores = [c for c in dict.fromkeys(w.strip().lower() for w in t["words"].split() if w.strip()) if c not in drop_hand]
        qs = {c: qvec(c) for c in cores}
        for c in [c for c in cores if qs[c] is None]: nov.append(f"{tk}:{c}")
        cores = [c for c in cores if qs[c] is not None]
        cen = np.mean([qs[c] for c in cores], axis=0); cen /= np.linalg.norm(cen)
        sim = {c: float(qs[c] @ cen) for c in cores}
        mu, sd = np.mean(list(sim.values())), np.std(list(sim.values()))
        keep = []
        for c in cores:
            if (sim[c] - mu) / (sd or 1) < GATE_Z or sim[c] < GATE_MIN: dropped.setdefault(tk, []).append(f"{c}({sim[c]:.2f})"); continue
            keep.append(c)
            p = OUT / "words" / f"{c}.json"
            if not p.exists():
                top = rank(c, qs[c]); p.write_text(json.dumps({"w": c, "top": top}, separators=(",", ":"))); built += 1
                vocab.update(normalise(x) for x in top)
            if report: print(f"  {tk:8s} {c:14s} → {', '.join(json.loads(p.read_text())['top'][:10])}")
        out[tk] = {"name": t["name"], "cores": keep}
        print(f"{tk:8s} {len(keep):3d} kept · dropped: {', '.join(dropped.get(tk, [])) or '-'}")
    if nov: print("no vector (skipped):", ", ".join(nov))
    (OUT / "sun.json").write_text(json.dumps(out, separators=(",", ":")))
    vocab_p.write_text("\n".join(sorted(vocab)) + "\n")
    print(f"done: {sum(len(v['cores']) for v in out.values())} secret words in {len(out)} topics, {built} new lists")

if __name__ == "__main__":
    main()
