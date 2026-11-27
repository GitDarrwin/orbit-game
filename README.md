# ORBIT

A word game. There's a core word in the middle, you launch words at it, and the closer a word is in meaning, the tighter it orbits and the more it scores.

Modes:

- **Daily**: same word for everyone, 8 launches.
- **Unlimited**: pick a category (Everything, Anime, Movies & TV, Sports & Cricket, Food, Gaming), then play Orbit or Race against bots.
- **Party**: up to 8 players with a room code. Each round is either Orbit (3 launches, highest score wins) or Race.
- **Race**: type words close to the core word to boost your car. Closer words give bigger boosts.

Plain HTML/JS, no build step. Three.js is bundled in `vendor/`.

## Run locally

It loads files from `data/`, so it needs a local server:

```
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Deploy

Any static host works. On Netlify: Add new site → Import from Git → this repo. Leave the build command empty and set the publish directory to `/`.

## Party mode setup

Party mode uses Supabase Realtime broadcast, so there are no tables to create.

1. Create a free project at supabase.com.
2. Put the project URL and the publishable (anon) key in `config.js`. Never put the secret or service_role key there.
3. If players can't connect, check that public channels are allowed under Supabase → Realtime → Settings.

To test without Supabase, add `#localtest` to the URL and open the game in a few tabs.

## Files

```
index.html          game, UI, party mode
race.js             race logic, bots, 2D fallback
race3d.js           3D race renderer
raceaudio.js        race music and sound (synthesised, no audio files)
config.js           Supabase keys
data/               word data used by the game
tools/              scripts and sources that build data/
```

## Scoring

Each core word has a ranked list of its 5,000 closest words, built from spaCy `en_core_web_lg` word vectors. Your score depends on your word's rank in that list:

| Rank | Points |
|---|---|
| 1–10 | 59–100 |
| 11–60 | 35–58 |
| 61–400 | 16–34 |
| 401–5000 | 2–15 |
| beyond 5000 | bounces, no launch used |

The build also filters typos, groups plurals, blocks offensive words, and maps aliases (fireman → firefighter).

## Changing words

- `tools/cores.txt`: the core words.
- `tools/themes_packs.json` and `tools/themes_daily.json`: strong associations the vectors miss, like pop culture, names and second meanings (batman for detective, fire and water for avatar). Each word goes in `core` (ranks 1–10), `close` (11–60) or `warm` (61–400). Only add names that are obvious to most players.
- `tools/local.json`: words placed at an exact rank.
- `tools/aliases.json`: alternative spellings (fireman → firefighter).
- `tools/blocklist.txt`: words that never count.

Then rebuild:

```
python3 -m venv .venv && . .venv/bin/activate
pip install spacy wordfreq english-words
pip install https://github.com/explosion/spacy-models/releases/download/en_core_web_lg-3.8.0/en_core_web_lg-3.8.0-py3-none-any.whl
python tools/build_words.py
```

The daily order in `data/days.json` stays fixed. New core words get added to the end.
