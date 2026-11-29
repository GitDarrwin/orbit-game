# ORBIT

A word game. There's a core word in the middle, you launch words at it, and the closer a word is in meaning, the tighter it orbits and the more it scores.

Modes:

- **Daily**: same word for everyone, 8 launches.
- **Mystery Sun**: a second daily. The core word is hidden and clue words orbit it (closer clues orbit tighter). 6 guesses; each wrong guess lands at its real distance and reveals a closer clue.
- **Unlimited**: pick a category (Everything, Anime, Movies & TV, Sports, Food, Gaming, Celebrities, Music, Animals, Travel), then play Orbit or Race against bots.
- **Party**: up to 8 players with a room code. Each round is either Orbit (3 launches, highest score wins) or Race.
- **Race**: type words close to the core word to boost your car. Closer words give bigger boosts.
- **Last Call**: a bluffing trivia game at a PS1-style bar, solo against bots or up to 6 friends (bots fill empty seats). The barkeep names a category ("Name a dinosaur"); players take turns naming one, no repeats. Real answers are rated by how famous they are (House Wine 1, Top Shelf 2, Vintage 4, Private Reserve 8). Anything not on the list lets you claim any rarity. Anyone can call LIAR before your next turn, and whoever is wrong pulls the revolver's trigger. 1 bullet in 6 to start; passing, timeouts and surviving a pull each add one. Bluffs nobody called are revealed at the end of the round. Categories live in tools/lc_categories*.txt (one prompt can be spread over several files); run tools/build_lc_cats.py after editing. Players can report answers the game wrongly called "not on the list"; see them at /api/lc-report (most reported first) and add the real ones. tools/import_lc_sources.py regenerates the lists taken from open data (Corpora, CC0).

Plain HTML/JS, no build step. Libraries are bundled in `vendor/`.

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

## Discord Activity

ORBIT can run inside Discord as an Activity, the same way Wordle does. Players launch it from a voice call or DM, and their Discord status shows what they're doing (for example "Daily #4 · 5/8 launches · 312 pts"). All the Discord code is in `discord.js` and only runs inside Discord.

Setup:

1. Create an app at discord.com/developers/applications and put its Application ID in `config.js` as `discordClientId`.
2. OAuth2: add `https://127.0.0.1` as a redirect (Discord requires one), then reset and copy the Client Secret.
3. In Netlify, add the environment variables `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`, then redeploy. `netlify/functions/discord-token.mjs` uses them to sign players in, so the secret never reaches the browser.
4. Activities → Settings: enable Activities. Activities → URL Mappings: `/` → your site's domain, and `/supabase` → your Supabase project's domain.
5. Installation: tick User Install and Guild Install.
6. Rich Presence → Art Assets: upload `assets/orbit-icon-1024.png` with the name `orbit`.

### Results posts and streaks (like Wordle)

When someone finishes the Daily or Mystery Sun inside Discord, the ORBIT bot posts one message per server per day ("Ana and Kasun were playing") with a score bar for each player and a Play now! button, and edits it as more people finish. It posts in the channel ORBIT was launched from if that's a text channel; launches from voice channels post in #general (or the server's welcome channel, or the first text channel the bot can write in), and later posts stay in that channel. Every day at 00:05 UTC it posts yesterday's results and the group streak. Results are kept in Netlify Blobs.

Setup:

1. Discord portal → Bot → Reset Token. Add it to Netlify as `DISCORD_BOT_TOKEN` (mark it secret).
2. Discord portal → General Information → copy the Public Key. Add it to Netlify as `DISCORD_PUBLIC_KEY`.
3. Discord portal → Installation → Guild Install: add the `bot` scope with View Channels, Send Messages and Embed Links. Use the install link to add ORBIT to your server.
4. Redeploy, then set General Information → Interactions Endpoint URL to `https://<your-site>/api/discord-interactions` (this makes the Play now! button work).

Files: `netlify/functions/discord-result.mjs`, `discord-interactions.mjs`, `discord-recap.mjs`, shared code in `netlify/lib/orbit.mjs`.

Until the app is verified by Discord, only you, your developer team and up to 50 App Testers can launch it.

Discord blocks inline scripts and outside URLs inside Activities, so all the JavaScript lives in separate files and the libraries (Three.js, Supabase, fonts) are bundled in `vendor/`.

## Home screen

The site is installable (`manifest.webmanifest`): "Add to Home Screen" gives an ORBIT icon that opens full screen. Long-press it (Android) for shortcuts to Today's Daily, Mystery Sun and Last Call (`/?go=daily`, `/?go=mystery`, `/?go=lastcall`).

## Files

```
index.html          page layout and styles
app.js              game, UI, party mode
discord.js          Discord Activity support
race.js             race logic, bots, 2D fallback
race3d.js           3D race renderer
raceaudio.js        race music and sound (synthesised, no audio files)
lastcall.js         Last Call rules, bots and UI
lastcall3d.js       Last Call bar scene (three.js, PS1 style)
lastcallaudio.js    Last Call jazz and sound effects
config.js           Supabase keys
data/               word data used by the game (lc_cats.json: Last Call categories, built by tools/build_lc_cats.py from tools/lc_categories.txt)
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
