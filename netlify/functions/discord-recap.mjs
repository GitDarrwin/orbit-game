// Runs every day just after the daily resets (00:05 UTC): posts yesterday's results and the group streak
// in every server where someone played ("Your group is on a 12 day streak! 🔥").
import { store, dayNum, discord, recapMessage, playersFor } from '../lib/orbit.mjs';

export default async () => {
  if (!process.env.DISCORD_BOT_TOKEN) return;
  const S = store(), y = dayNum() - 1;
  const { blobs } = await S.list({ prefix: `res/${y}/` });
  const guilds = [...new Set(blobs.map(b => b.key.split('/')[2]))];
  for (const g of guilds){
    const players = await playersFor(S, y, g); if (!players.length) continue;
    const meta = (await S.get(`meta/${g}`, { type: 'json' })) || { streak: 0, lastDay: 0 };
    if (meta.lastDay === y) continue;                                                   // already posted
    const msg = (await S.get(`msg/${y}/${g}`, { type: 'json' })) || {}, home = (await S.get(`guild/${g}`, { type: 'json' })) || {};
    const ch = msg.channel || home.channel; if (!ch) continue;                          // results never made it into a channel
    const streak = meta.lastDay === y - 1 ? meta.streak + 1 : 1;
    await S.setJSON(`meta/${g}`, { streak, lastDay: y });
    await discord(`/channels/${ch}/messages`, { method: 'POST', body: recapMessage(streak, players, g, y) });
  }
};

export const config = { schedule: '5 0 * * *' };
