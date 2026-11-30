// Player counts for ORBIT. Anonymous: each device has a random id, nothing else is stored.
//   POST /api/hit    { id, m, src }   one play of mode m (sent with sendBeacon, never waited on)
//   GET  /api/stats?k=STATS_KEY      private stats page (set STATS_KEY in Netlify environment variables)
// Storage: p/{day}/{id} = that device's plays today (only that device writes it),
//          seen/{id}    = first day we saw the device (for "new players"),
//          r/{day}      = finished days rolled up into one record; their p/ keys are then deleted.
import { getStore } from '@netlify/blobs';

const MODES = ['open', 'daily', 'mystery', 'practice', 'challenge', 'race', 'party', 'lastcall'];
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
  const { blobs: seen } = await S.list({ prefix: 'seen/' });
  if (new URL(req.url).searchParams.get('json')) return json({ allTime: seen.length, days: rows.filter(Boolean) });
  return new Response(page(seen.length, days.map((d, i) => rows[i] || { day: d, players: 0, new: 0, src: {}, plays: {}, players_by_mode: {} })), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

const LABEL = { open: 'Opened', daily: 'Daily', mystery: 'Mystery Sun', practice: 'Practice', challenge: 'Challenge', race: 'Solo race', party: 'Party rounds', lastcall: 'Last Call' };
function page(allTime, rows){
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
</style></head><body>
<h1>ORBIT PLAYERS</h1><div class="mute">Days are UTC. A player is one device. Counts started when this went live.</div>
<div class="cards">
<div class="c"><small>Today</small><b>${t.players}</b><small>${t.new} new</small></div>
<div class="c"><small>Last 7 days (player-days)</small><b>${sum(wk, 'players')}</b><small>${sum(wk, 'new')} new</small></div>
<div class="c"><small>All time</small><b>${allTime}</b><small>unique devices</small></div>
<div class="c"><small>Today by where</small><b style="font-size:16px;margin-top:6px">Discord ${src('discord')}<br>Web ${src('web')}<br>Home screen ${src('app')}</b></div>
</div>
<div class="mute k">Players per day, last 30 days <i style="background:#7a5cff"></i>returning <i style="background:#3ee6c4"></i>new</div>
<div class="chart">${bars}</div>
<table><tr><th>Mode</th><th>Players today</th><th>Games today</th><th>Games, 7 days</th></tr>${modeRows}</table>
</body></html>`;
}

export default async (req) => req.method === 'POST' ? hit(req) : req.method === 'GET' ? stats(req) : json({ error: 'GET or POST' }, 405);
export const config = { path: ['/api/hit', '/api/stats'] };
