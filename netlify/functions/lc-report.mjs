// Last Call: players report answers the game wrongly called "not on the list".
//   POST /api/lc-report  { q: "Name a famous author", word: "Tom Clancy" }  -> counts one report
//   GET  /api/lc-report                                                       -> every report, most reported first
// Reports are only words, so the list is public; it's what gets reviewed before the lists are updated.
import { getStore } from '@netlify/blobs';

const store = () => globalThis.__LC_STORE || getStore({ name: 'orbit-lc', consistency: 'strong' });
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const key = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

export default async (req) => {
  const S = store();
  if (req.method === 'GET'){
    const { blobs } = await S.list({ prefix: 'r/' });
    const all = (await Promise.all(blobs.slice(0, 2000).map(b => S.get(b.key, { type: 'json' })))).filter(Boolean);
    all.sort((a, b) => b.n - a.n || b.t - a.t);
    return json({ count: all.length, reports: all });
  }
  if (req.method !== 'POST') return json({ error: 'GET or POST' }, 405);
  let b; try { b = await req.json(); } catch (e) { return json({ error: 'bad json' }, 400); }
  const q = String(b && b.q || '').slice(0, 80), word = String(b && b.word || '').trim().slice(0, 40);
  if (!/^Name /.test(q) || !key(word)) return json({ error: 'bad report' }, 400);
  const k = `r/${key(q)}/${key(word)}`;
  const cur = (await S.get(k, { type: 'json' })) || { q, word, n: 0 };
  cur.n++; cur.t = Date.now();
  await S.setJSON(k, cur);
  console.log(`[lc-report] ${q}: "${word}" (${cur.n})`);
  return json({ ok: true, n: cur.n });
};

export const config = { path: '/api/lc-report' };
