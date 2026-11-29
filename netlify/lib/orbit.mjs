// Shared helpers for ORBIT's Discord server functions: day numbers, storage, Discord API, message layout.
import { getStore } from '@netlify/blobs';

export const EPOCH = Date.UTC(2026, 10, 25);                       // must match app.js
export const dayNum = (t = Date.now()) => Math.floor((t - EPOCH) / 864e5) + 1;

// results live in Netlify Blobs (tests can swap in an in-memory store)
export const store = () => globalThis.__ORBIT_STORE || getStore({ name: 'orbit-discord', consistency: 'strong' });

const API = 'https://discord.com/api/v10';
export async function discord(path, { method = 'GET', body, token } = {}){
  const headers = { Authorization: token ? `Bearer ${token}` : `Bot ${process.env.DISCORD_BOT_TOKEN}` };
  if (body) headers['Content-Type'] = 'application/json';
  const r = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, data };
}

export const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
export const playButton = () => [{ type: 1, components: [{ type: 2, style: 1, label: 'Play now!', custom_id: 'orbit_play' }] }];
export const NO_PINGS = { parse: [] };                             // show names, never notify anyone

// "Ana and Kasun were playing", "Ana, Kasun and Maya…", "Ana, Kasun and 3 others…"
export function playingLine(names){
  const n = names.map(s => s.replace(/[*_`~|>]/g, ''));
  const who = n.length === 1 ? n[0] : n.length === 2 ? `${n[0]} and ${n[1]}` : n.length <= 4 ? `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}` : `${n.slice(0, 2).join(', ')} and ${n.length - 2} others`;
  return `${who} ${n.length === 1 ? 'was' : 'were'} playing`;
}

const byDaily = (a, b) => b.daily.score - a.daily.score;
const byMystery = (a, b) => (b.mystery.won - a.mystery.won) || (a.mystery.k - b.mystery.k);

// score bar: 10 blocks, full at 400 pts (a strong daily; the max is 800)
const bar = score => { const n = Math.max(0, Math.min(10, Math.round(score / 40))); return '▰'.repeat(n) + '▱'.repeat(10 - n); };

// the one message per server per day, edited as more people finish
export function dayMessage(day, players){
  const embeds = [];
  const d = players.filter(p => p.daily).sort(byDaily);
  if (d.length){
    const top = d[0].daily.score;
    embeds.push({ title: `🪐 ORBIT #${day}`, color: 0xffb627,
      description: d.map(p => `${p.daily.score === top ? '👑' : '▫️'} <@${p.id}>\n\`${bar(p.daily.score)}\`  **${p.daily.score} pts**${p.daily.best ? ` · closest #${p.daily.best}` : ''}`).join('\n\n') });
  }
  const m = players.filter(p => p.mystery).sort(byMystery);
  if (m.length){
    const best = m[0].mystery;
    embeds.push({ title: `☀️ Mystery Sun #${day}`, color: 0xc79bff,
      description: m.map(p => `${p.mystery.won && best.won && p.mystery.k === best.k ? '👑' : '▫️'} <@${p.id}> · **${p.mystery.won ? `solved in ${p.mystery.k}/6` : 'not solved'}**`).join('\n\n') });
  }
  const names = [...new Map(players.map(p => [p.id, p.name])).values()];
  return { content: `**${playingLine(names)}**`, embeds, components: playButton(), allowed_mentions: NO_PINGS };
}

// the morning recap for one channel
export function recapMessage(streak, players){
  const lines = [];
  const d = players.filter(p => p.daily).sort(byDaily);
  if (d.length){
    const groups = new Map(); d.forEach(p => { const k = p.daily.score; groups.set(k, [...(groups.get(k) || []), p]); });
    let first = true;
    for (const [score, ps] of groups){ lines.push(`${first ? '👑 ' : ''}${score} pts: ${ps.map(p => `<@${p.id}>`).join(' / ')}`); first = false; }
  }
  const m = players.filter(p => p.mystery).sort(byMystery);
  if (m.length){
    const groups = new Map(); m.forEach(p => { const k = p.mystery.won ? `${p.mystery.k}/6` : 'X/6'; groups.set(k, [...(groups.get(k) || []), p]); });
    let first = true; const parts = [];
    for (const [k, ps] of groups){ parts.push(`${first && k !== 'X/6' ? '👑 ' : ''}${k}: ${ps.map(p => `<@${p.id}>`).join(' / ')}`); first = false; }
    lines.push(`☀️ Mystery Sun: ${parts.join(' · ')}`);
  }
  const head = streak > 1 ? `**Your group is on a ${streak} day streak!** 🔥 Here are yesterday's results:` : `**Here are yesterday's ORBIT results:**`;
  return { content: [head, ...lines].join('\n'), components: playButton(), allowed_mentions: NO_PINGS };
}

// results are kept per server ("guild"): res/<day>/<guild>/<user>
export async function playersFor(S, day, guild){
  const { blobs } = await S.list({ prefix: `res/${day}/${guild}/` });
  return (await Promise.all(blobs.map(b => S.get(b.key, { type: 'json' })))).filter(Boolean);
}

// Where a server's results go, best first: the channel used before, the channel ORBIT was launched from
// (if it's a text channel), then #general, the server's welcome channel, and any other text channel.
// Voice-channel launches end up in #general, like Wordle.
const TEXTY = new Set([0, 5, 10, 11, 12]);            // text, announcement, threads
export async function channelCandidates(S, guild, launch){
  const out = [], add = id => id && !out.includes(id) && out.push(id);
  const meta = (await S.get(`guild/${guild}`, { type: 'json' })) || {};
  add(meta.channel);
  const lc = await discord(`/channels/${launch}`);
  if (lc.ok && TEXTY.has(lc.data.type)) add(launch);
  const [g, chans] = await Promise.all([discord(`/guilds/${guild}`), discord(`/guilds/${guild}/channels`)]);
  const text = chans.ok && Array.isArray(chans.data) ? chans.data.filter(c => c.type === 0).sort((a, b) => a.position - b.position) : [];
  text.filter(c => c.name === 'general').forEach(c => add(c.id));
  if (g.ok) add(g.data.system_channel_id);
  text.filter(c => /general|chat|lounge|main/.test(c.name)).forEach(c => add(c.id));
  text.forEach(c => add(c.id));
  return out.slice(0, 8);
}
