"""Sun Swap hint words: for each secret word, a familiar word from its list around #25-90 ("warm word" hint).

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

def main(report=False):
    S = json.loads((OUT / "sun.json").read_text())
    for tk, t in S.items():
        t["hints"] = {}
        for c in t["cores"]:
            w = pick(c, json.loads((OUT / "words" / f"{c}.json").read_text())["top"])
            if w: t["hints"][c] = w
        if report: print(tk, {c: t["hints"].get(c) for c in t["cores"][:10]})
    (OUT / "sun.json").write_text(json.dumps(S, separators=(",", ":")))
    print("hints:", sum(len(t["hints"]) for t in S.values()), "of", sum(len(t["cores"]) for t in S.values()))

if __name__ == "__main__": main("--report" in sys.argv)
