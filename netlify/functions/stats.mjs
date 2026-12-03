// Player counts for ORBIT. Anonymous: each device has a random id, nothing else is stored.
//   POST /api/hit    { id, m, src }   one play of mode m (sent with sendBeacon, never waited on)
//   POST /api/beat   { id, w, src }   "still here" ping, about once a minute while the game is on screen
//   GET  /api/stats?k=STATS_KEY      private stats page (set STATS_KEY in Netlify environment variables)
// Storage: p/{day}/{id} = that device's plays today (only that device writes it),
//          seen/{id}    = first day we saw the device (for "new players"),
//          r/{day}      = finished days rolled up into one record; their p/ keys are then deleted.
//          o/{minute}/{id} = a ping in that minute (value: what they're doing); older than a few minutes is deleted.
//          oh/{day}     = busiest moment of each hour that day (players on at once) + the day's peak.
import { getStore } from '@netlify/blobs';

const MODES = ['open', 'daily', 'mystery', 'practice', 'challenge', 'race', 'party', 'sunswap', 'lastcall'];
const SRCS = ['web', 'discord', 'app'];
const store = () => globalThis.__STATS_STORE || getStore({ name: 'orbit-stats', consistency: 'strong' });
const dayOf = t => new Date(t).toISOString().slice(0, 10);
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function hit(req){
  let b; try { b = JSON.parse(await req.text()); } catch (e) { return json({ error: 'bad json' }, 400); }
  const id = String(b && b.id || ''), m = String(b && b.m || ''), src = SRCS.includes(b && b.src) ? b.src : 'web';
  if (!/^[a-z0-9]{8,24}$/.test(id) || !MODES.includes(m)) return json({ error: 'bad hit' }, 400);
  const S = store(), day = dayOf(Date.now()), k = `p/${day}/${id}`;
  let cur = await S.get(k, { type: 'json' });
  if (!cur){
    cur = { src, m: {} };
    if (!(await S.get(`seen/${id}`))){ cur.new = 1; await S.set(`seen/${id}`, day); }
  }
  cur.m[m] = Math.min(999, (cur.m[m] || 0) + 1); cur.src = src;
  await S.setJSON(k, cur);
  return json({ ok: true });
}

// ---- who's on right now: everyone who pinged in the last two minutes
const WHATS = ['menu', 'daily', 'mystery', 'practice', 'challenge', 'race', 'partyrace', 'party', 'sunswap', 'lastcall'];
const minute = t => Math.floor(t / 6e4);
async function onlineNow(S, withWhat){
  const m = minute(Date.now()), [a, b] = await Promise.all([S.list({ prefix: `o/${m}/` }), S.list({ prefix: `o/${m - 1}/` })]);
  const ids = new Map(); [...b.blobs, ...a.blobs].forEach(x => ids.set(x.key.split('/')[2], x.key));   // newest ping wins
  if (!withWhat) return { n: ids.size };
  const what = {}, src = {};
  const vals = await Promise.all([...ids.values()].slice(0, 400).map(k => S.get(k, { type: 'json' }).catch(() => null)));
  vals.forEach(v => { if (!v) return; what[v.w] = (what[v.w] || 0) + 1; src[v.s] = (src[v.s] || 0) + 1; });
  return { n: ids.size, what, src };
}
async function beat(req){
  let b; try { b = JSON.parse(await req.text()); } catch (e) { return json({ error: 'bad json' }, 400); }
  const id = String(b && b.id || ''), w = WHATS.includes(b && b.w) ? b.w : 'menu', src = SRCS.includes(b && b.src) ? b.src : 'web';
  if (!/^[a-z0-9]{8,24}$/.test(id)) return json({ error: 'bad beat' }, 400);
  const S = store(), now = Date.now(), m = minute(now);
  await S.setJSON(`o/${m}/${id}`, { w, s: src });
  // now and then: note the busiest moment of the hour, and sweep away old pings
  if (Math.random() < .3){
    const { n } = await onlineNow(S), day = dayOf(now), h = new Date(now).getUTCHours(), k = `oh/${day}`;
    const rec = (await S.get(k, { type: 'json' })) || { hours: Array(24).fill(0), peak: 0, at: 0 };
    if (n > rec.hours[h] || n > rec.peak){ rec.hours[h] = Math.max(rec.hours[h], n); if (n > rec.peak){ rec.peak = n; rec.at = now; } await S.setJSON(k, rec); }
  }
  if (Math.random() < .05){
    const { blobs } = await S.list({ prefix: 'o/' });
    await Promise.all(blobs.filter(x => +x.key.split('/')[1] < m - 3).map(x => S.delete(x.key)));
  }
  return json({ ok: true });
}

// add up one day's per-device records
async function tally(S, day){
  const { blobs } = await S.list({ prefix: `p/${day}/` });
  const r = { day, players: 0, new: 0, src: {}, plays: {}, players_by_mode: {} };
  for (let i = 0; i < blobs.length; i += 50){
    const recs = await Promise.all(blobs.slice(i, i + 50).map(b => S.get(b.key, { type: 'json' })));
    for (const p of recs){ if (!p) continue;
      r.players++; if (p.new) r.new++; r.src[p.src] = (r.src[p.src] || 0) + 1;
      for (const [m, n] of Object.entries(p.m || {})){ r.plays[m] = (r.plays[m] || 0) + n; r.players_by_mode[m] = (r.players_by_mode[m] || 0) + 1; } }
  }
  return { r, keys: blobs.map(b => b.key) };
}

async function stats(req){
  const want = process.env.STATS_KEY, k = new URL(req.url).searchParams.get('k') || '';
  if (!want) return new Response('Set STATS_KEY in Netlify environment variables first.', { status: 503 });
  if (k !== want) return new Response('Not found', { status: 404 });
  const S = store(), today = dayOf(Date.now()), days = [];
  for (let i = 0; i < 30; i++) days.push(dayOf(Date.now() - i * 864e5));
  // roll up any finished day that still has raw records
  const { blobs: raw } = await S.list({ prefix: 'p/' });
  const pending = [...new Set(raw.map(b => b.key.split('/')[1]))].filter(d => d < today);
  for (const d of pending){
    const { r, keys } = await tally(S, d), old = await S.get(`r/${d}`, { type: 'json' });
    if (old){ r.players += old.players; r.new += old.new;          // a late hit after the rollup: merge it in
      for (const f of ['src', 'plays', 'players_by_mode']) for (const [x, n] of Object.entries(old[f] || {})) r[f][x] = (r[f][x] || 0) + n; }
    await S.setJSON(`r/${d}`, r); await Promise.all(keys.map(x => S.delete(x)));
  }
  const rows = await Promise.all(days.map(d => d === today ? tally(S, d).then(x => x.r) : S.get(`r/${d}`, { type: 'json' })));
  const [{ blobs: seen }, live, oh, ohY] = await Promise.all([S.list({ prefix: 'seen/' }), onlineNow(S, true), S.get(`oh/${today}`, { type: 'json' }), S.get(`oh/${days[1]}`, { type: 'json' })]);
  if (new URL(req.url).searchParams.get('json')) return json({ allTime: seen.length, online: live, today: oh, days: rows.filter(Boolean) });
  return new Response(page(seen.length, days.map((d, i) => rows[i] || { day: d, players: 0, new: 0, src: {}, plays: {}, players_by_mode: {} }), live, oh, ohY), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

const LABEL = { open: 'Opened', daily: 'Daily', mystery: 'Mystery Sun', practice: 'Practice', challenge: 'Challenge', race: 'Solo race', party: 'Party rounds', sunswap: 'Sun Swap rounds', lastcall: 'Last Call' };
const WLABEL = { menu: 'On the menu', daily: 'Daily', mystery: 'Mystery Sun', practice: 'Unlimited', challenge: 'Challenge', race: 'Solo race', partyrace: 'Party race', party: 'Party room', sunswap: 'Sun Swap', lastcall: 'Last Call' };
function page(allTime, rows, live, oh, ohY){
  live = live || { n: 0, what: {}, src: {} }; oh = oh || { hours: Array(24).fill(0), peak: 0, at: 0 };
  const hmax = Math.max(1, ...oh.hours);
  const hbars = oh.hours.map((n, h) => `<div class="b" title="${n} at once"><i style="height:${n / hmax * 100}%"></i><span data-h="${h}"></span></div>`).join('');
  const what = Object.entries(live.what || {}).sort((a, b) => b[1] - a[1]).map(([w, n]) => `${WLABEL[w] || w} ${n}`).join(' · ') || 'nobody right now';
  const t = rows[0], wk = rows.slice(0, 7), max = Math.max(1, ...rows.map(r => r.players));
  const sum = (rs, f) => rs.reduce((a, r) => a + (r[f] || 0), 0);
  const modeRows = MODES.filter(m => m !== 'open').map(m => `<tr><td>${LABEL[m]}</td><td>${t.players_by_mode[m] || 0}</td><td>${t.plays[m] || 0}</td><td>${wk.reduce((a, r) => a + (r.plays[m] || 0), 0)}</td></tr>`).join('');
  const bars = rows.slice().reverse().map(r => `<div class="b" title="${r.day}: ${r.players} players, ${r.new} new"><i style="height:${r.players / max * 100}%"></i><s style="height:${r.new / max * 100}%"></s><span>${r.day.slice(8)}</span></div>`).join('');
  const src = s => `${t.src[s] || 0}`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ORBIT stats</title><style>
body{margin:0;background:#0d0818;color:#e8dff5;font:15px/1.4 ui-monospace,Menlo,monospace;padding:24px;max-width:860px;margin:auto}
h1{font-size:20px;letter-spacing:2px;color:#ffd75e;margin:0 0 4px}.mute{color:#8a80a8}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:18px 0}
.c{background:#1a1030;border-left:3px solid #3ee6c4;padding:10px 12px}.c b{display:block;font-size:28px;color:#fff}.c small{color:#8a80a8}
.chart{display:flex;align-items:flex-end;gap:3px;height:160px;background:#1a1030;padding:10px 10px 22px;position:relative}
.b{flex:1;height:100%;position:relative;display:flex;align-items:flex-end}.b i{position:absolute;bottom:0;left:0;right:0;background:#7a5cff}.b s{position:absolute;bottom:0;left:0;right:0;background:#3ee6c4}
.b span{position:absolute;bottom:-18px;left:0;right:0;text-align:center;font-size:10px;color:#8a80a8}
table{width:100%;border-collapse:collapse;margin-top:18px;background:#1a1030}td,th{padding:7px 10px;text-align:left;border-bottom:1px solid #2a1f45}th{color:#8a80a8;font-weight:normal}
.k i{display:inline-block;width:10px;height:10px;margin:0 4px 0 12px;vertical-align:-1px}
</style><meta http-equiv="refresh" content="30"></head><body>
<h1>ORBIT PLAYERS</h1><div class="mute">Days are UTC. A player is one device. Counts started when this went live. This page refreshes itself every 30 s.</div>
<div class="cards">
<div class="c" style="border-color:#ffd75e"><small>Playing right now</small><b>${live.n}</b><small>${what}</small></div>
<div class="c" style="border-color:#ffd75e"><small>Most at once today</small><b>${oh.peak}</b><small>${oh.at ? `at <time data-t="${oh.at}"></time>` : '–'}${ohY ? ` · yesterday ${ohY.peak}` : ''}</small></div>
</div>
<div class="mute k">Most players at once, each hour today (your time)</div>
<div class="chart" style="height:110px">${hbars}</div>
<div class="cards">
<div class="c"><small>Today</small><b>${t.players}</b><small>${t.new} new</small></div>
<div class="c"><small>Last 7 days (player-days)</small><b>${sum(wk, 'players')}</b><small>${sum(wk, 'new')} new</small></div>
<div class="c"><small>All time</small><b>${allTime}</b><small>unique devices</small></div>
<div class="c"><small>Today by where</small><b style="font-size:16px;margin-top:6px">Discord ${src('discord')}<br>Web ${src('web')}<br>Home screen ${src('app')}</b></div>
</div>
<div class="mute k">Players per day, last 30 days <i style="background:#7a5cff"></i>returning <i style="background:#3ee6c4"></i>new</div>
<div class="chart">${bars}</div>
<table><tr><th>Mode</th><th>Players today</th><th>Games today</th><th>Games, 7 days</th></tr>${modeRows}</table>
<script>document.querySelectorAll('time[data-t]').forEach(e => e.textContent = new Date(+e.dataset.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
const off = -new Date().getTimezoneOffset() / 60; document.querySelectorAll('span[data-h]').forEach(e => { const h = (+e.dataset.h + off + 48) % 24; const f = Math.floor(h); e.textContent = f % 3 === 0 ? f : ''; });</script>
</body></html>`;
}

export default async (req) => req.method === 'POST' ? (new URL(req.url).pathname.endsWith('/beat') ? beat(req) : hit(req)) : req.method === 'GET' ? stats(req) : json({ error: 'GET or POST' }, 405);
export const config = { path: ['/api/hit', '/api/beat', '/api/stats'] };
