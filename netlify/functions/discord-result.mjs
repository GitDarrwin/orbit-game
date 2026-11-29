// Called by the game (inside Discord) when someone finishes the Daily or Mystery Sun.
// Saves their result and posts / updates the channel's message for the day ("Ana and Kasun were playing").
import { store, dayNum, discord, json, dayMessage, playersFor } from '../lib/orbit.mjs';

const GRID = new Set(['🔥', '🟠', '🟡', '🔵', '☀️', '🧊', '☀']);
const int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(+v || 0)));
const sleep = ms => new Promise(r => setTimeout(r, ms));

export default async (req) => {
  console.log('[discord-result] called');
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  if (!process.env.DISCORD_BOT_TOKEN){ console.log('[discord-result] DISCORD_BOT_TOKEN is missing'); return json({ error: 'bot not configured' }); }
  let b; try { b = await req.json(); } catch (e) { return json({ error: 'bad json' }, 400); }
  const { access_token, channel_id, mode } = b || {}, day = int(b && b.day, 0, 1e6);
  const bad = why => { console.log('[discord-result] refused:', why); return json({ error: why }, 400); };
  if (typeof access_token !== 'string' || access_token.length > 200 || !/^\d{5,25}$/.test(channel_id || '')) return bad('bad request');
  if (mode !== 'daily' && mode !== 'mystery') return bad('bad mode');
  if (Math.abs(day - dayNum()) > 1) return bad(`wrong day (${day}, server says ${dayNum()})`);
  const grid = typeof b.grid === 'string' ? [...b.grid.replace(/️/g, '')].filter(ch => GRID.has(ch)).slice(0, 12).join('').replace(/☀/g, '☀️') : '';

  // who is this? (so nobody can post results as someone else)
  const me = await discord('/users/@me', { token: access_token });
  if (!me.ok || !me.data.id){ console.log('[discord-result] could not identify the player:', me.status); return json({ error: 'not signed in' }, 401); }
  console.log(`[discord-result] ${mode} #${day} from ${me.data.username} in channel ${channel_id}`);
  const name = String(me.data.global_name || me.data.username || 'player').slice(0, 32);

  const S = store(), key = `res/${day}/${channel_id}/${me.data.id}`;
  const p = (await S.get(key, { type: 'json' })) || { id: me.data.id };
  // your first finish of the day counts; a repeat only makes sure the day's message exists
  const already = !!p[mode];
  if (already) console.log('[discord-result] already recorded today, checking the message');
  else {
    p.name = name;
    p[mode] = mode === 'daily' ? { score: int(b.score, 0, 800), grid } : { won: !!b.won, k: int(b.k, 1, 6), grid };
    await S.setJSON(key, p);
  }

  const msg = dayMessage(day, await playersFor(S, day, channel_id));
  const mkey = `msg/${day}/${channel_id}`;
  let saved = await S.get(mkey, { type: 'json' });
  // someone else is posting the first message right now: wait for it, then edit it
  if (saved && !saved.id && Date.now() - saved.t < 8000) for (let i = 0; i < 6 && saved && !saved.id; i++){ await sleep(700); saved = await S.get(mkey, { type: 'json' }); }
  if (saved && saved.id){
    const r = await discord(`/channels/${channel_id}/messages/${saved.id}`, { method: 'PATCH', body: msg });
    if (r.ok) return json({ ok: true, edited: true, already });
    console.log(`[discord-result] editing failed (${r.status}), posting a new message`);
  }
  if (!saved){ const claim = await S.setJSON(mkey, { id: null, t: Date.now() }, { onlyIfNew: true });
    if (!claim.modified){ await sleep(1500); saved = await S.get(mkey, { type: 'json' });
      if (saved && saved.id){ const r = await discord(`/channels/${channel_id}/messages/${saved.id}`, { method: 'PATCH', body: msg }); if (r.ok) return json({ ok: true, edited: true, already }); } } }
  const r = await discord(`/channels/${channel_id}/messages`, { method: 'POST', body: msg });
  if (!r.ok){ console.log(`[discord-result] posting failed: ${r.status} ${r.data && r.data.message} (code ${r.data && r.data.code})`); await S.delete(mkey).catch(() => {}); return json({ ok: false, status: r.status, error: r.data && r.data.message, code: r.data && r.data.code }); }   // 200: Discord's proxy hides the body of 5xx replies
  console.log('[discord-result] posted message', r.data.id);
  await S.setJSON(mkey, { id: r.data.id, t: Date.now() });
  return json({ ok: true, posted: true, already });
};

export const config = { path: '/api/discord-result' };
