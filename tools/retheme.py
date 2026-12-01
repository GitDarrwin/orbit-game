#!/usr/bin/env python3
"""Re-applies the theme layer (themes_*.json) and the local layer to already-built word lists, without the
vectors and without a full rebuild (which would also redo days.json). Use after editing a theme.
  python3 tools/retheme.py sensei shogun"""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_words import apply_themes, normalise
HERE = Path(__file__).resolve().parent; OUT = HERE.parent / "data"
themes = {}
for f in ("themes_packs.json", "themes_daily.json"):
    themes.update({k: v for k, v in json.loads((HERE / f).read_text()).items() if not k.startswith("_")})
local = {k: v for k, v in json.loads((HERE / "local.json").read_text()).items() if not k.startswith("_")}
blocked = set()
for line in (HERE / "blocklist.txt").read_text().splitlines():
    if not line.startswith("#"): blocked.update(w.strip().lower() for w in line.split() if w.strip())
vocab_p = OUT / "vocab.txt"; vocab = vocab_p.read_text().split("\n"); have = set(vocab)
for core in sys.argv[1:]:
    p = OUT / "words" / f"{core}.json"; d = json.loads(p.read_text()); top = d["top"]
    for w, rank in sorted(local.get(core, {}).items(), key=lambda x: x[1]):
        k = normalise(w); top = [t for t in top if normalise(t) != k]; top.insert(max(0, rank - 1), w)
    top = apply_themes(core, top, themes.get(core, {}), blocked)[:len(d["top"])]
    p.write_text(json.dumps({"w": d["w"], "top": top}, separators=(",", ":")))
    new = [normalise(t) for t in top if normalise(t) not in have]
    for k in new: vocab.append(k); have.add(k)
    print(f"{core}: {', '.join(top[:20])}  (+{len(new)} new guessable words)")
vocab_p.write_text("\n".join(sorted(x for x in have if x)) + "\n")
