// Called by the game (inside Discord) when someone finishes the Daily or Mystery Sun.
// Saves their result and posts / updates the server's message for the day ("Ana and Kasun were playing").
import { store, dayNum, discord, json, dayMessage, playersFor, channelCandidates, orbitChannel, avatarURL, warmCards } from '../lib/orbit.mjs';

const GRID = new Set(['🌕', '🌔', '🌓', '🌒', '🔥', '🟠', '🟡', '🔵', '☀️', '🧊', '☀']);
const int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(+v || 0)));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ID = /^\d{5,25}$/;

export default async (req) => {
  console.log('[discord-result] called');
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  // errors go back as 200: Discord's proxy hides the body of 5xx replies
  if (!process.env.DISCORD_BOT_TOKEN){ console.log('[discord-result] DISCORD_BOT_TOKEN is missing'); return json({ error: 'bot not configured' }); }
  let b; try { b = await req.json(); } catch (e) { return json({ error: 'bad json' }, 400); }
  const { access_token, channel_id, guild_id, mode } = b || {}, day = int(b && b.day, 0, 1e6);
  const bad = why => { console.log('[discord-result] refused:', why); return json({ error: why }, 400); };
  if (typeof access_token !== 'string' || access_token.length > 200 || !ID.test(channel_id || '') || !ID.test(guild_id || '')) return bad('bad request');
  if (!b.sync && mode !== 'daily' && mode !== 'mystery') return bad('bad mode');
  if (Math.abs(day - dayNum()) > 1) return bad(`wrong day (${day}, server says ${dayNum()})`);
  const grid = typeof b.grid === 'string' ? [...b.grid.replace(/️/g, '')].filter(ch => GRID.has(ch)).slice(0, 12).join('').replace(/☀/g, '☀️') : '';

  // who is this, and are they really in that server? (so nobody can post as someone else, or into other servers)
  const me = await discord('/users/@me', { token: access_token });
  if (!me.ok || !me.data.id){ console.log('[discord-result] could not identify the player:', me.status); return json({ error: 'not signed in' }, 401); }
  // "what did I already play today?": the game asks this on sign-in, so a Daily finished on your phone shows as
  // finished on your laptop too (each device keeps its own progress otherwise)
  if (b.sync){
    const r = (await store().get(`res/${day}/${guild_id}/${me.data.id}`, { type: 'json' })) || {};
    return json({ ok: true, day, daily: r.daily || null, mystery: r.mystery || null });
  }
  const member = await discord(`/guilds/${guild_id}/members/${me.data.id}`);
  if (!member.ok){ console.log(`[discord-result] ${me.data.username} not found in server ${guild_id}: ${member.status}`);
    return json({ ok: false, status: 403, error: member.status === 403 || member.status === 404 ? 'ORBIT bot is not in this server' : 'could not check server' }); }
  console.log(`[discord-result] ${mode} #${day} from ${me.data.username} in server ${guild_id} (launched in ${channel_id})`);
  const name = String(member.data.nick || me.data.global_name || me.data.username || 'player').slice(0, 32);

  // your first finish of the day counts; a repeat only makes sure the day's message exists
  const S = store(), key = `res/${day}/${guild_id}/${me.data.id}`;
  const p = (await S.get(key, { type: 'json' })) || { id: me.data.id };
  const already = !!p[mode];
  const av = avatarURL(guild_id, me.data.id, member.data, me.data);
  const ranks = Array.isArray(b.ranks) ? b.ranks.slice(0, 12).map(r => int(r, 0, 5000)) : undefined;
  const words = Array.isArray(b.words) ? b.words.slice(0, 12).map(w => String(w).toLowerCase().replace(/[^a-z' -]/g, '').slice(0, 24)) : undefined;   // so another device can show the same board
  const got = mode === 'daily' ? { score: int(b.score, 0, 800), best: int(b.best, 0, 5000), grid, ...(ranks ? { ranks } : {}), ...(words ? { words } : {}) }
                               : { won: !!b.won, k: int(b.k, 1, 6), grid, ...(words ? { words } : {}) };
  // Played on two devices (phone and computer keep separate progress)? The second game already knew the answer, so of
  // two different finishes the WORSE one stands: a Mystery Sun solved in 1/6 after a 5/6 elsewhere still shows 5/6.
  const worse = (o, n) => mode === 'daily' ? n.score < o.score : (o.won && !n.won) || (o.won === n.won && n.k > o.k);
  if (!already || worse(p[mode], got)){
    if (already) console.log(`[discord-result] ${me.data.username} sent a worse ${mode} result (another device?): keeping that one`);
    p.name = name; p.av = av; p[mode] = got;
    await S.setJSON(key, p);
  } else if (p.av !== av || (words && !p[mode].words)){ p.av = av; if (words && !p[mode].words) p[mode].words = words; await S.setJSON(key, p); }   // picture changed / board words arrived

  const msg = dayMessage(day, await playersFor(S, day, guild_id), guild_id);
  await warmCards(msg);   // draw the pictures first, so they're ready when Discord asks
  const mkey = `msg/${day}/${guild_id}`;
  const edit = async m => { const r = await discord(`/channels/${m.channel}/messages/${m.id}`, { method: 'PATCH', body: msg }); return r.ok; };
  let saved = await S.get(mkey, { type: 'json' });
  // someone else is posting the first message right now: wait for it, then edit it
  if (saved && !saved.id && Date.now() - saved.t < 8000) for (let i = 0; i < 6 && saved && !saved.id; i++){ await sleep(700); saved = await S.get(mkey, { type: 'json' }); }
  if (saved && saved.id){
    // the server has made an ORBIT channel since today's message went up somewhere else: move the message there
    const home = await orbitChannel(S, guild_id);
    if (home && home !== saved.channel){
      const r = await discord(`/channels/${home}/messages`, { method: 'POST', body: msg });
      if (r.ok){
        console.log(`[discord-result] moved today's message to the server's ORBIT channel ${home}`);
        await discord(`/channels/${saved.channel}/messages/${saved.id}`, { method: 'DELETE' }).catch(() => {});   // (the bot's own message)
        await S.setJSON(mkey, { id: r.data.id, channel: home, t: Date.now() });
        const gm = (await S.get(`guild/${guild_id}`, { type: 'json' })) || {}; await S.setJSON(`guild/${guild_id}`, { ...gm, channel: home });
        return json({ ok: true, posted: true, moved: true, already });
      }
      console.log(`[discord-result] can't post in the ORBIT channel ${home}: ${r.status}`);
    }
    if (await edit(saved)) return json({ ok: true, edited: true, already }); console.log('[discord-result] editing failed, posting a new message'); }
  else if (!saved){
    const claim = await S.setJSON(mkey, { id: null, t: Date.now() }, { onlyIfNew: true });
    if (!claim.modified){ await sleep(1500); saved = await S.get(mkey, { type: 'json' }); if (saved && saved.id && await edit(saved)) return json({ ok: true, edited: true, already }); }
  }

  // post in the first channel that lets the bot in
  let last;
  for (const ch of await channelCandidates(S, guild_id, channel_id)){
    const r = await discord(`/channels/${ch}/messages`, { method: 'POST', body: msg });
    if (r.ok){
      console.log(`[discord-result] posted message ${r.data.id} in channel ${ch}`);
      await S.setJSON(mkey, { id: r.data.id, channel: ch, t: Date.now() });
      const gm = (await S.get(`guild/${guild_id}`, { type: 'json' })) || {}; await S.setJSON(`guild/${guild_id}`, { ...gm, channel: ch });
      return json({ ok: true, posted: true, already });
    }
    last = r; console.log(`[discord-result] can't post in ${ch}: ${r.status} ${r.data && r.data.message}`);
  }
  await S.delete(mkey).catch(() => {});
  return json({ ok: false, status: last ? last.status : 403, error: last ? last.data && last.data.message : 'no text channel found' });
};

export const config = { path: '/api/discord-result' };
