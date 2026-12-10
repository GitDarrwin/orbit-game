// Keeps the free Supabase projects awake. Party rooms, races and Last Call only use Supabase Realtime, which isn't
// "database activity", so a free project can look idle for 7 days and get paused (ORBIT-RACES was, Dec 2026).
// Once a day this reads one row from a tiny `keepalive` table in each project (see tools/supabase-keepalive.sql),
// which counts as database activity. Uses the public (publishable) keys from config.js: nothing secret here.
const PROJECTS = [
  { name: 'party', url: 'https://hegvylarpaxwdclpjibb.supabase.co', key: 'sb_publishable_Q1gZN21wCirzdGCoO-64lw_IDxVN3XX' },
  { name: 'races', url: 'https://btszylmdjbaeddqdcafp.supabase.co', key: 'sb_publishable_vmhix_mwk8Z7jyyz1XDDuw_8cJwDf0U' },
];

export default async () => {
  for (const p of PROJECTS){
    try {
      const r = await fetch(`${p.url}/rest/v1/keepalive?select=id&limit=1`, { headers: { apikey: p.key, Authorization: `Bearer ${p.key}` }, signal: AbortSignal.timeout(8000) });
      const body = await r.text();
      console.log(`[keepalive] ${p.name}: ${r.status} ${body.slice(0, 120)}`);
      if (r.status === 404) console.log(`[keepalive] ${p.name}: the keepalive table is missing: run tools/supabase-keepalive.sql in that project`);
    } catch (e){ console.log(`[keepalive] ${p.name}: no answer (paused? resume it in the Supabase dashboard)`, String(e)); }
  }
  return new Response('ok');
};

export const config = { schedule: '23 9 * * *' };   // daily
