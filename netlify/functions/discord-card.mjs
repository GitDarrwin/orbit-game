// The results picture in the Discord posts: GET /api/discord-card?d=<day>&g=<server>&m=daily|mystery&v=<version>&s=<signature>
// Only links ORBIT signed draw anything. Each version is drawn once; Discord and the CDN keep it after that.
import { store, playersFor, cardOK, byDaily, byMystery, avatarURL, discord } from '../lib/orbit.mjs';
import { renderCard } from '../lib/card.mjs';

export default async (req) => {
  const sp = new URL(req.url).searchParams;
  if (!cardOK(sp)) return new Response('Not found', { status: 404 });
  const day = +sp.get('d'), guild = sp.get('g'), mode = sp.get('m');
  const players = (await playersFor(store(), day, guild)).filter(p => p[mode]).sort(mode === 'daily' ? byDaily : byMystery);
  // results saved before pictures existed: look the picture up with the bot
  await Promise.all(players.filter(p => !p.av).map(async p => {
    const m = await discord(`/guilds/${guild}/members/${p.id}`).catch(() => ({}));
    p.av = m && m.ok ? avatarURL(guild, p.id, m.data, m.data.user || {}) : avatarURL(guild, p.id);
  }));
  const png = await renderCard(mode, day, players);
  return new Response(png, { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=31536000, immutable', 'netlify-cdn-cache-control': 'public, max-age=31536000, immutable, durable' } });
};

export const config = { path: '/api/discord-card' };
