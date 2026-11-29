# Builds data/zipf.txt: how common each word in data/vocab.txt is, one character per word,
# in the same order as vocab.txt. Character = chr(48 + round(zipf * 5)), so '0' = unheard of
# and 'W' (zipf ~7.8) = "the". Used by Last Call to rate how rare an answer is.
# Run with the same venv as build_words.py:  python tools/build_zipf.py
import json, os, re, unicodedata
from wordfreq import zipf_frequency

ROOT = os.path.join(os.path.dirname(__file__), '..', 'data')

def norm(s):  # must match norm() in app.js
    s = unicodedata.normalize('NFD', s.lower())
    s = ''.join(c for c in s if not unicodedata.combining(c)).strip()
    s = re.sub(r'^(the|a|an)\s+', '', s)
    s = re.sub(r'[^a-z0-9]', '', s)
    if len(s) > 4 and s.endswith('ies'): s = s[:-3] + 'y'
    elif len(s) > 4 and s.endswith('ves'): s = s[:-3] + 'f'
    elif len(s) > 3 and s.endswith('s') and not s.endswith('ss') and not s.endswith('us'): s = s[:-1]
    return s

vocab = open(os.path.join(ROOT, 'vocab.txt')).read().split('\n')
best = {}
# display names from the word lists ("finding nemo") rate better than squashed keys ("findingnemo")
for f in os.listdir(os.path.join(ROOT, 'words')):
    for name in json.load(open(os.path.join(ROOT, 'words', f)))['top']:
        k = norm(name)
        if k not in best: best[k] = zipf_frequency(name, 'en')
out = []
for k in vocab:
    z = best.get(k)
    if z is None or z == 0: z = max(z or 0, zipf_frequency(k, 'en'))
    out.append(chr(48 + max(0, min(39, round(z * 5)))))
open(os.path.join(ROOT, 'zipf.txt'), 'w').write(''.join(out))
print(len(out), 'words')
