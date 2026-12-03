// Shared helpers for ORBIT's Discord server functions: day numbers, storage, Discord API, message layout.
import { getStore } from '@netlify/blobs';
import { createHmac } from 'node:crypto';

export const SITE = 'https://play-orbit.fun';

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
export const NO_PINGS = { parse: [] };                             // never notify anyone
// Players are tagged (<@id>). Discord only turns a tag into a name on someone's phone if the member is already
// known to that phone, OR the message lists them as mentioned, which needs the tag allowed in allowed_mentions.
// So the tags are allowed (only the players in the message, never @everyone / roles) and every phone shows names
// instead of <@644323212884443148>. Whether that buzzes: see SILENT.
export const tagsFor = players => ({ parse: [], users: [...new Set(players.map(p => p.id))].filter(id => /^\d{5,25}$/.test(id)).slice(0, 100) });
export const SILENT = 4096;                                        // message flag: tags show, but no push notification

// "Ana and Kasun were playing", "Ana, Kasun and Maya…", "Ana, Kasun and 3 others…"
export function playingLine(names){
  const n = names.map(s => s.replace(/[*_`~|>]/g, ''));
  const who = n.length === 1 ? n[0] : n.length === 2 ? `${n[0]} and ${n[1]}` : n.length <= 4 ? `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}` : `${n.slice(0, 2).join(', ')} and ${n.length - 2} others`;
  return `${who} ${n.length === 1 ? 'was' : 'were'} playing`;
}

// the same line with everyone tagged ("@Ana, @Kasun and @Maya were playing"). Tagging them all in the message text
// (not just in the embed, where Discord doesn't count tags) is what lets every phone show their names.
export function playingTags(players){
  const t = [...new Set(players.map(p => p.id))].filter(id => /^\d{5,25}$/.test(id)).slice(0, 60).map(id => `<@${id}>`);
  if (!t.length) return 'Someone was playing';
  return `${t.length === 1 ? t[0] : `${t.slice(0, -1).join(', ')} and ${t[t.length - 1]}`} ${t.length === 1 ? 'was' : 'were'} playing`;
}

export const byDaily = (a, b) => b.daily.score - a.daily.score;
export const byMystery = (a, b) => (b.mystery.won - a.mystery.won) || (a.mystery.k - b.mystery.k);

// ---- results pictures (/api/discord-card): signed links, so only links ORBIT made will draw anything
const sign = s => createHmac('sha256', 'orbit-card:' + (process.env.DISCORD_BOT_TOKEN || 'dev')).update(s).digest('hex').slice(0, 20);
const hash36 = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
export function cardURL(day, guild, mode, players){
  // the version changes whenever a result or picture changes, so Discord fetches the new picture
  const v = hash36(JSON.stringify(players.filter(p => p[mode]).map(p => [p.id, p[mode], p.av || ''])));
  const q = `d=${day}&g=${guild}&m=${mode}&v=${v}`;
  return `${SITE}/api/discord-card?${q}&s=${sign(q)}`;
}
export function cardOK(sp){
  const q = `d=${sp.get('d')}&g=${sp.get('g')}&m=${sp.get('m')}&v=${sp.get('v')}`;
  return /^\d{1,6}$/.test(sp.get('d') || '') && /^\d{5,25}$/.test(sp.get('g') || '') && ['daily', 'mystery'].includes(sp.get('m')) && sp.get('s') === sign(q);
}
// a player's profile picture: their server one if they set it, else their account one, else Discord's default
export function avatarURL(guild, id, member = {}, user = {}){
  if (member.avatar) return `https://cdn.discordapp.com/guilds/${guild}/users/${id}/avatars/${member.avatar}.png?size=64`;
  if (user.avatar) return `https://cdn.discordapp.com/avatars/${id}/${user.avatar}.png?size=64`;
  let n = 0; try { n = user.discriminator && user.discriminator !== '0' ? +user.discriminator % 5 : Number((BigInt(id) >> 22n) % 6n); } catch (e) {}
  return `https://cdn.discordapp.com/embed/avatars/${n}.png`;
}

// score bar: 10 blocks, full at 400 pts (a strong daily; the best possible is 603)
const bar = score => { const n = Math.max(0, Math.min(10, Math.round(score / 40))); return '▰'.repeat(n) + '▱'.repeat(10 - n); };

// the one message per server per day, edited as more people finish
export function dayMessage(day, players, guild){
  const embeds = [];
  const d = players.filter(p => p.daily).sort(byDaily);
  if (d.length){
    const top = d[0].daily.score;
    embeds.push({ title: `🪐 ORBIT #${day}`, color: 0xffb627,
      description: d.map(p => `${p.daily.score === top ? '👑' : '▫️'} <@${p.id}> · **${p.daily.score} pts**${p.daily.best === 1 ? ' · 🌕 **Blue Moon!**' : p.daily.best ? ` · closest #${p.daily.best}` : ''}`).join('\n'),
      ...(guild ? { image: { url: cardURL(day, guild, 'daily', players) } } : {}) });
  }
  const m = players.filter(p => p.mystery).sort(byMystery);
  if (m.length){
    const best = m[0].mystery;
    embeds.push({ title: `☀️ Mystery Sun #${day}`, color: 0xc79bff,
      description: m.map(p => `${p.mystery.won && best.won && p.mystery.k === best.k ? '👑' : '▫️'} <@${p.id}> · **${p.mystery.won ? `solved in ${p.mystery.k}/6` : 'not solved'}**`).join('\n'),
      ...(guild ? { image: { url: cardURL(day, guild, 'mystery', players) } } : {}) });
  }
  return { content: `**${playingTags(players)}**`, embeds, components: playButton(), allowed_mentions: tagsFor(players) };
}

// the morning recap for one channel
export function recapMessage(streak, players, guild, day){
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
  const embeds = guild && day ? ['daily', 'mystery'].filter(k => players.some(p => p[k])).map(k => ({ color: k === 'daily' ? 0xffb627 : 0xc79bff, image: { url: cardURL(day, guild, k, players) } })) : [];
  return { content: [head, ...lines].join('\n'), embeds, components: playButton(), allowed_mentions: tagsFor(players) };
}

// results are kept per server ("guild"): res/<day>/<guild>/<user>
export async function playersFor(S, day, guild){
  const { blobs } = await S.list({ prefix: `res/${day}/${guild}/` });
  return (await Promise.all(blobs.map(b => S.get(b.key, { type: 'json' })))).filter(Boolean);
}

// Where a server's results go, best first: a channel the server made for ORBIT (any text channel with "orbit" in its
// name, e.g. #orbit), then the channel used before, the channel ORBIT was launched from (if it's a text channel),
// then #general, the server's welcome channel, and any other text channel. Voice-channel launches end up in
// #orbit if there is one, else #general, like Wordle.
const TEXTY = new Set([0, 5, 10, 11, 12]);            // text, announcement, threads
const isOrbitChannel = c => c.type === 0 && /orbit/i.test(c.name || '');
export async function channelCandidates(S, guild, launch){
  const out = [], add = id => id && !out.includes(id) && out.push(id);
  const meta = (await S.get(`guild/${guild}`, { type: 'json' })) || {};
  const [g, chans, lc] = await Promise.all([discord(`/guilds/${guild}`), discord(`/guilds/${guild}/channels`), discord(`/channels/${launch}`)]);
  const text = chans.ok && Array.isArray(chans.data) ? chans.data.filter(c => c.type === 0).sort((a, b) => a.position - b.position) : [];
  text.filter(isOrbitChannel).forEach(c => add(c.id));
  add(meta.channel);
  if (lc.ok && TEXTY.has(lc.data.type)) add(launch);
  text.filter(c => c.name === 'general').forEach(c => add(c.id));
  if (g.ok) add(g.data.system_channel_id);
  text.filter(c => /general|chat|lounge|main/.test(c.name)).forEach(c => add(c.id));
  text.forEach(c => add(c.id));
  return out.slice(0, 8);
}
// the server's own ORBIT channel, if it has one (looked up at most every 10 minutes, kept with the server's info)
export async function orbitChannel(S, guild){
  const meta = (await S.get(`guild/${guild}`, { type: 'json' })) || {};
  if (meta.ot && Date.now() - meta.ot < 10 * 60 * 1000) return meta.orbit || null;
  const chans = await discord(`/guilds/${guild}/channels`);
  if (!chans.ok || !Array.isArray(chans.data)) return meta.orbit || null;
  const c = chans.data.filter(isOrbitChannel).sort((a, b) => a.position - b.position)[0];
  await S.setJSON(`guild/${guild}`, { ...meta, orbit: c ? c.id : null, ot: Date.now() });
  return c ? c.id : null;
}
