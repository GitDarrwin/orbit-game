// Runs every day just after the daily resets (00:05 UTC): posts yesterday's results and the group streak
// in every channel where someone played ("Your group is on a 12 day streak! 🔥").
import { store, dayNum, discord, recapMessage, playersFor } from '../lib/orbit.mjs';

export default async () => {
  if (!process.env.DISCORD_BOT_TOKEN) return;
  const S = store(), y = dayNum() - 1;
  const { blobs } = await S.list({ prefix: `res/${y}/` });
  const channels = [...new Set(blobs.map(b => b.key.split('/')[2]))];
  for (const ch of channels){
    const players = await playersFor(S, y, ch); if (!players.length) continue;
    const meta = (await S.get(`meta/${ch}`, { type: 'json' })) || { streak: 0, lastDay: 0 };
    if (meta.lastDay === y) continue;                                                   // already posted
    const streak = meta.lastDay === y - 1 ? meta.streak + 1 : 1;
    await S.setJSON(`meta/${ch}`, { streak, lastDay: y });
    await discord(`/channels/${ch}/messages`, { method: 'POST', body: recapMessage(streak, players) });
  }
};

export const config = { schedule: '5 0 * * *' };
