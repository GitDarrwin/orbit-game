// Invite and challenge links that unfurl as a picture in Discord, WhatsApp, iMessage, X...
//   /party/ABCD  -> party room ABCD          (opens /?room=ABCD)
//   /bar/ABCD    -> Last Call table ABCD     (opens /?lc=ABCD)
//   /c/<data>    -> a challenge: "NAME scored 519/603, beat it?"   (opens /?c=<data>)
//   /api/og?...  -> the 1200x630 picture for those links: the ORBIT art with a pixel banner across the bottom
// Link-preview bots read the <meta> tags; people get sent straight on to the game.
import { PNG } from 'pngjs';
import { Pix, hex, panel } from '../lib/card.mjs';
import { SITE } from '../lib/orbit.mjs';

const CODE = /^[A-Z]{4}$/;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// names on the picture: letters, digits and spaces only (the pixel font has nothing else), max 12
const cleanName = s => String(s || '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/\s+/g, ' ').trim().slice(0, 12);
// best score you can actually get with n launches: the top n words (same curve as app.js sOf/ptsOf). 8 → 603
const bestPossible = n => { let t = 0; for (let r = 1; r <= n; r++){ const sc = Math.max(1, 100 * (1 - Math.log(r) / Math.log(20000))); t += Math.max(1, Math.round(sc * sc / 100)); } return t; };
function readChallenge(p){
  try { const o = JSON.parse(Buffer.from(p.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    const t = Math.max(0, Math.min(9999, Math.round(+o.t || 0))), n = cleanName(o.n);
    return { n, name: String(o.n || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 14), t, max: bestPossible(Array.isArray(o.g) ? Math.max(8, o.g.length) : 8) };
  } catch (e){ return null; }
}

function linkPage(req){
  const u = new URL(req.url), [, kind, raw = ''] = u.pathname.split('/');
  let to = '/', title = 'ORBIT', desc = "A daily word game in space. Launch words at the sun: the closer in meaning, the tighter they orbit.", img = `${SITE}/assets/og.jpg`;
  if (kind === 'party' && CODE.test(raw.toUpperCase())){
    const c = raw.toUpperCase(); to = `/?room=${c}`;
    title = `Join my ORBIT party · Room ${c}`; desc = 'Same word for everyone, 3 launches each. Closest words win the round. Up to 8 players.';
    img = `${SITE}/api/og?k=party&c=${c}`;
  } else if (kind === 'bar' && CODE.test(raw.toUpperCase())){
    const c = raw.toUpperCase(); to = `/?lc=${c}`;
    title = `Pull up a chair · Last Call table ${c}`; desc = 'The bluffing word game at the ORBIT bar. Name real answers or make them up, and call LIAR on your friends.';
    img = `${SITE}/api/og?k=bar&c=${c}`;
  } else if (kind === 'c' && /^[A-Za-z0-9_-]{4,1500}$/.test(raw)){
    const ch = readChallenge(raw); to = `/?c=${raw}`;
    if (ch){ title = `${ch.name || 'A friend'} scored ${ch.t}/${ch.max} on ORBIT. Can you beat it?`; desc = 'Same core word, 8 launches. Get your words as close in meaning as you can.';
      img = `${SITE}/api/og?k=c&n=${encodeURIComponent(ch.n)}&t=${ch.t}&m=${ch.max}`; }
  }
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="ORBIT">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(SITE + u.pathname)}"><meta property="og:image" content="${esc(img)}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:image" content="${esc(img)}">
<meta name="theme-color" content="#ffd23f"><meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0;url=${esc(to)}"><script>location.replace(${JSON.stringify(to)})</script>
</head><body style="background:#05041a;color:#e8dff5;font-family:monospace;text-align:center;padding-top:30vh"><a href="${esc(to)}" style="color:#ffd23f">Open ORBIT</a></body></html>`;
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' } });
}

// ---- the picture
let BASE = null;
async function base(){
  if (BASE) return BASE;
  const r = await fetch(`${SITE}/assets/og-base.png`, { signal: AbortSignal.timeout(5000) });
  const img = PNG.sync.read(Buffer.from(await r.arrayBuffer())), d = new Uint8Array(1200 * 630 * 3);
  for (let i = 0, o = 0; i < 1200 * 630; i++, o += 4) { d[i * 3] = img.data[o]; d[i * 3 + 1] = img.data[o + 1]; d[i * 3 + 2] = img.data[o + 2]; }
  return (BASE = d);
}
async function picture(sp){
  const k = sp.get('k'), P = new Pix(1200, 630); P.d.set(await base());
  // pixel units are 3 real pixels, like the art underneath
  const X = 3, box = (x, y, w, h, c, a) => P.rect(x * X, y * X, w * X, h * X, c, a);
  const line = (parts, y, sc) => {                       // parts: [[text, colour]], centred as one line
    const w = parts.reduce((a, [t]) => a + P.textW(t, sc * X) + 6 * sc * X, 0) - 6 * sc * X; let x = 600 - w / 2;
    parts.forEach(([t, c]) => { P.text(t, x, y * X, hex(c), { scale: sc * X, shadow: [5, 4, 26] }); x += P.textW(t, sc * X) + 6 * sc * X; }); };
  // cover the tagline with a banner
  const bw = k === 'c' ? 380 : 330, bx = 200 - bw / 2, by = 165, bh = 40;
  P.rect((bx + 1) * X, (by + 1) * X, (bw - 2) * X, (bh - 2) * X, [10, 7, 30]);
  const border = hex(k === 'bar' ? '#ff5a8a' : k === 'c' ? '#3ee6c4' : '#ffd23f');
  [[0, 0, bw, 1], [0, bh - 1, bw, 1], [0, 0, 1, bh], [bw - 1, 0, 1, bh]].forEach(([x, y, w, h]) => box(bx + x, by + y, w, h, border));
  [[1, 1], [bw - 4, 1], [1, bh - 4], [bw - 4, bh - 4]].forEach(([x, y]) => box(bx + x, by + y, 3, 3, border));
  if (k === 'party'){ const c = String(sp.get('c') || '').toUpperCase(); if (!CODE.test(c)) return null;
    line([['JOIN MY PARTY', '#3ee6c4'], ['-', '#8a80a8'], ['ROOM', '#e8dff5'], [c, '#ffd23f']], by + 13, 2); }
  else if (k === 'bar'){ const c = String(sp.get('c') || '').toUpperCase(); if (!CODE.test(c)) return null;
    line([['LAST CALL', '#ff8fae'], ['-', '#8a80a8'], ['TABLE', '#e8dff5'], [c, '#ffd23f']], by + 13, 2); }
  else if (k === 'c'){ const n = cleanName(sp.get('n')) || 'A FRIEND', t = Math.max(0, Math.min(9999, +sp.get('t') || 0)), m = Math.max(100, Math.min(9999, +sp.get('m') || 603));
    line([[n, '#e8dff5'], ['SCORED', '#8a80a8'], [`${t}/${m}`, '#ffd23f']], by + 7, 2);
    line([['CAN YOU BEAT IT?', '#3ee6c4']], by + 26, 1); }
  else return null;
  const png = new PNG({ width: 1200, height: 630, colorType: 2, inputHasAlpha: false }), out = Buffer.alloc(1200 * 630 * 4);
  for (let i = 0, o = 0; i < 1200 * 630; i++, o += 4){ out[o] = P.d[i * 3]; out[o + 1] = P.d[i * 3 + 1]; out[o + 2] = P.d[i * 3 + 2]; out[o + 3] = 255; }
  png.data = out; return PNG.sync.write(png, { colorType: 2 });
}

export default async (req) => {
  const u = new URL(req.url);
  if (u.pathname === '/api/og'){
    const png = await picture(u.searchParams).catch(e => { console.error('[og]', e); return null; });
    if (!png) return Response.redirect(`${SITE}/assets/og.jpg`, 302);
    return new Response(png, { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=31536000, immutable', 'netlify-cdn-cache-control': 'public, max-age=31536000, immutable' } });
  }
  return linkPage(req);
};
export const config = { path: ['/party/*', '/bar/*', '/c/*', '/api/og'] };
