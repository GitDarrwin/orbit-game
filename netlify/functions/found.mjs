// "Only 3% of players found CROWN": how many of today's Daily players found each word.
//   POST /api/found { day, id, keys:[...] }  one device's finished Daily (its first finish counts), returns rarity for those words
//   GET  /api/found?day=N&keys=a,b,c         rarity for those words (for results opened again later)
// Anonymous: a random device id and word keys, nothing else. Totals are recounted at most once a minute and cached.
import { getStore } from '@netlify/blobs';

const EPOCH = Date.UTC(2026, 10, 25), today = () => Math.floor((Date.now() - EPOCH) / 864e5) + 1;   // must match app.js
const store = () => globalThis.__FOUND_STORE || getStore({ name: 'orbit-found', consistency: 'strong' });
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const KEY = /^[a-z0-9]{1,24}$/;

async function totals(S, day, fresh){
  const cached = await S.get(`agg/${day}`, { type: 'json' });
  if (cached && !fresh && Date.now() - cached.t < 60000) return cached;
  const { blobs } = await S.list({ prefix: `f/${day}/` }), counts = {};
  for (let i = 0; i < blobs.length; i += 50){
    const recs = await Promise.all(blobs.slice(i, i + 50).map(b => S.get(b.key, { type: 'json' })));
    recs.forEach(r => r && (r.keys || []).forEach(k => counts[k] = (counts[k] || 0) + 1));
  }
  const agg = { t: Date.now(), players: blobs.length, counts };
  await S.setJSON(`agg/${day}`, agg);
  return agg;
}
const answer = (agg, keys) => json({ players: agg.players, found: Object.fromEntries(keys.map(k => [k, agg.counts[k] || 0])) });

export default async (req) => {
  const S = store();
  if (req.method === 'GET'){
    const sp = new URL(req.url).searchParams, day = +sp.get('day'), keys = (sp.get('keys') || '').split(',').filter(k => KEY.test(k)).slice(0, 12);
    if (!day || Math.abs(day - today()) > 2) return json({ error: 'bad day' }, 400);
    return answer(await totals(S, day), keys);
  }
  if (req.method !== 'POST') return json({ error: 'GET or POST' }, 405);
  let b; try { b = JSON.parse(await req.text()); } catch (e) { return json({ error: 'bad json' }, 400); }
  const day = +(b && b.day), id = String(b && b.id || ''), keys = Array.isArray(b && b.keys) ? [...new Set(b.keys.map(String).filter(k => KEY.test(k)))].slice(0, 12) : [];
  if (Math.abs(day - today()) > 1 || !/^[a-z0-9]{8,24}$/.test(id) || !keys.length) return json({ error: 'bad request' }, 400);
  const k = `f/${day}/${id}`, first = !(await S.get(k));
  if (first) await S.setJSON(k, { keys });
  return answer(await totals(S, day, first && (await S.get(`agg/${day}`, { type: 'json' }))?.players < 50), keys);   // small days: count right away
};

export const config = { path: '/api/found' };
