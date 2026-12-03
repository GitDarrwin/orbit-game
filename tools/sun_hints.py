"""Sun Swap hint words: for each secret word, a "warm word" from its list around #12-60.

First choice: a word from the same topic (Spiderman -> WOLVERINE or MARVEL, not HALLOWEEN). Otherwise a familiar word
that points back at the secret word. Hand fixes go in sun_topics.json "_hint": {core: word}.

Run after build_sun.py:  /tmp/wv/bin/python tools/sun_hints.py
Adds  hints: {core: word}  to every topic in data/sun.json. The client looks up the word's rank in the list itself.
"""
import json, re, sys
from pathlib import Path
from wordfreq import zipf_frequency
OUT = Path(__file__).resolve().parent.parent / "data"
LO, HI, MIN_Z = 12, 45, 3.6        # rank window, and how familiar the word must be
from spacy.lang.en.stop_words import STOP_WORDS
# first names / name fragments that read as nonsense on their own ("warm word: TOM" for cat)
NAMEISH = set("""tom chris harry bruno marco romeo sri bart nolan brock levi ryu jim john mike bob joe ben sam max jack james david paul peter mark steve tony nick dan
  alex kevin ryan matt josh adam luke andy bill fred george henry jake kim lee leo lou ray roy ted tim will jean pierre san santa del los las von van mac mc
  jr sr st mr mrs ms dr de la le el al di da jin kent wow""".split())

MUTUAL = 1500   # the hint must point back: the secret word sits in the hint word's own 1500 closest words
import numpy as np, spacy
nlp = spacy.load("en_core_web_lg")
VOC = [w for w in (OUT / "vocab.txt").read_text().split() if re.fullmatch(r"[a-z]+", w) and nlp.vocab.has_vector(w)]
VI = {w: i for i, w in enumerate(VOC)}
VM = np.array([nlp.vocab.get_vector(w) for w in VOC], dtype=np.float32); VM /= np.linalg.norm(VM, axis=1, keepdims=True) + 1e-9

def points_back(w, core):
    if core not in VI or w not in VI: return core not in VI      # stand-ins (Tanjiro...) have no vector of their own: trust the list
    sims = VM @ VM[VI[w]]; return int((sims > sims[VI[core]]).sum()) <= MUTUAL

def pick(core, top):
    stem = core[:4]
    for z_min, mutual in ((MIN_Z, True), (3.2, True), (MIN_Z, False), (2.6, False)):
        for r, w in enumerate(top[LO - 1:HI], start=LO):
            if not re.fullmatch(r"[a-z]+", w) or core in w or w in core or w[:4] == stem or w in STOP_WORDS or w in NAMEISH or len(w) < 3: continue
            if zipf_frequency(w, "en") >= z_min and (not mutual or points_back(w, core)): return w
    return None

TOPICS = json.loads((Path(__file__).resolve().parent / "sun_topics.json").read_text())
HAND = TOPICS.get("_hint", {}); HAND2 = TOPICS.get("_hint2", {})

def pick_topic(core, top, tk, cores):
    pool = set(TOPICS[tk]["words"].split()) | set(cores)
    stem = core[:4]
    for w in top[11:60]:
        if w in pool and w != core and core not in w and w not in core and w[:4] != stem and w not in NAMEISH: return w
    return None

def pick_close(core, top, tk, cores, avoid):
    """the second, warmer hint: a word from #5-11 (same topic first, then any familiar word)"""
    pool = set(TOPICS[tk]["words"].split()) | set(cores); stem = core[:4]
    ok = lambda w: re.fullmatch(r"[a-z]+", w) and w != avoid and core not in w and w not in core and w[:4] != stem and w not in STOP_WORDS and w not in NAMEISH and len(w) >= 3
    for w in top[4:11]:
        if ok(w) and w in pool: return w
    for w in top[4:11]:
        if ok(w) and zipf_frequency(w, "en") >= 3.0: return w
    for w in top[4:14]:
        if ok(w): return w
    return None

def main(report=False):
    S = json.loads((OUT / "sun.json").read_text())
    for tk, t in S.items():
        t["hints"] = {}; t["hints2"] = {}
        for c in t["cores"]:
            top = json.loads((OUT / "words" / f"{c}.json").read_text())["top"]
            w = HAND.get(c) or pick_topic(c, top, tk, t["cores"]) or pick(c, top)
            if w: t["hints"][c] = w
            w2 = HAND2.get(c) or pick_close(c, top, tk, t["cores"], w)
            if w2: t.setdefault("hints2", {})[c] = w2
        if report: print(tk, {c: t["hints"].get(c) for c in t["cores"][:10]})
    (OUT / "sun.json").write_text(json.dumps(S, separators=(",", ":")))
    print("hints:", sum(len(t["hints"]) for t in S.values()), "of", sum(len(t["cores"]) for t in S.values()))

if __name__ == "__main__": main("--report" in sys.argv)
