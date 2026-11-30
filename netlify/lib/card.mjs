// Results picture for the Discord posts (like Wordle's): one tile per player with their profile picture,
// a mini orbit of their guesses (Daily) or their guess grid (Mystery Sun), and their score.
// Drawn as pixel art at low resolution and scaled up 3x, in the game's style. Never shows the answer.
import { PNG } from 'pngjs';

const S = 3;                                                     // scale-up
const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
const bay = (x, y) => BAYER[y & 3][x & 3] / 16;
export const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const shade = (c, f) => c.map(v => Math.max(0, Math.min(255, Math.round(v * f))));
function rng(seed){ let s = (seed * 2654435761) >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
const hashStr = s => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// 5x7 pixel font
const F = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'], '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'], '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'], '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'], '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'], B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'], D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'], F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'], H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'], J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'], L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'], N: ['10001', '10001', '11001', '10101', '10011', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'], P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'], R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'], T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'], V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'], X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'], Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '#': ['01010', '01010', '11111', '01010', '11111', '01010', '01010'], '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'], '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'], '?': ['01110', '10001', '00001', '00010', '00100', '00000', '00100'], ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};
const CROWN = ['1..1..1', '11.1.11', '1111111', '1111111'];

export class Pix {
  constructor(w, h){ this.w = w; this.h = h; this.d = new Uint8Array(w * h * 3); }
  set(x, y, c, a = 1){ x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3; for (let k = 0; k < 3; k++) this.d[i + k] = Math.round(this.d[i + k] * (1 - a) + c[k] * a); }
  rect(x, y, w, h, c, a = 1){ for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c, a); }
  text(s, x, y, c, { scale = 1, shadow = [5, 4, 26], align = 'left' } = {}){
    s = String(s).toUpperCase(); const w = this.textW(s, scale);
    if (align === 'center') x = Math.round(x - w / 2); else if (align === 'right') x -= w;
    const draw = (ox, oy, col) => [...s].forEach((ch, n) => (F[ch] || F[' ']).forEach((row, r) => [...row].forEach((b, q) => {
      if (b === '1') this.rect(ox + n * 6 * scale + q * scale, oy + r * scale, scale, scale, col); })));
    if (shadow) draw(x + scale, y + scale, shadow); draw(x, y, c); return w;
  }
  textW(s, scale = 1){ return String(s).length * 6 * scale - scale; }
  sphere(cx, cy, r, col, sun){
    const pal = sun ? ['#c2410c', '#ff8c1a', '#ffb627', '#ffd23f', '#fff3b0'].map(hex) : [shade(col, .45), shade(col, .75), col, mix(col, [255, 255, 255], .25), mix(col, [255, 255, 255], .55)];
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++){
      const nx = (x + .5 - cx) / r, ny = (y + .5 - cy) / r, d = nx * nx + ny * ny; if (d > 1) continue;
      const nz = Math.sqrt(1 - d), b = sun ? .45 + .55 * nz : .3 + .8 * Math.max(0, -.55 * nx - .6 * ny + .58 * nz);
      this.set(x, y, pal[Math.max(0, Math.min(4, Math.floor(b * 4.99 + bay(x, y) * .9)))]); }
  }
  glow(cx, cy, r, col, k = .5){ for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++){
    const d = Math.hypot(x - cx, y - cy) / r; if (d <= 1 && bay(x, y) < (1 - d) * (1 - d) * k) this.set(x, y, col); } }
  png(){ // scale up with no smoothing
    const W = this.w * S, H = this.h * S, png = new PNG({ width: W, height: H, colorType: 2, inputHasAlpha: false });
    const out = Buffer.alloc(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++){ const i = ((y / S | 0) * this.w + (x / S | 0)) * 3, o = (y * W + x) * 4;
      out[o] = this.d[i]; out[o + 1] = this.d[i + 1]; out[o + 2] = this.d[i + 2]; out[o + 3] = 255; }
    png.data = out; return PNG.sync.write(png, { colorType: 2 });
  }
}

const TIER = { moon: '#9fd4ff', core: '#ff5a36', close: '#ffb627', warm: '#ffe066', far: '#5ab0ff', sun: '#ffd23f', ice: '#5ab0ff' };
const EMOJI = { '🔥': 'core', '🌕': 'core', '🟠': 'close', '🌔': 'close', '🟡': 'warm', '🌓': 'warm', '🔵': 'far', '🌒': 'far', '☀': 'sun', '🧊': 'ice' };
const gridTiers = g => [...String(g || '').replace(/️/g, '')].map(ch => EMOJI[ch]).filter(Boolean);
const rankTier = r => !r ? 'far' : r === 1 ? 'moon' : r <= 10 ? 'core' : r <= 60 ? 'close' : r <= 400 ? 'warm' : 'far';

// profile picture: fetched, box-filtered down to d x d, cut into a circle
async function avatar(url, d){
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(4000) }); if (!r.ok) return null;
    const img = PNG.sync.read(Buffer.from(await r.arrayBuffer())), out = [];
    for (let y = 0; y < d; y++) for (let x = 0; x < d; x++){
      const x0 = Math.floor(x * img.width / d), x1 = Math.max(x0 + 1, Math.floor((x + 1) * img.width / d)),
            y0 = Math.floor(y * img.height / d), y1 = Math.max(y0 + 1, Math.floor((y + 1) * img.height / d));
      let R = 0, G = 0, B = 0, A = 0, n = 0;
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++){ const o = (j * img.width + i) * 4, a = img.data[o + 3] / 255;
        R += img.data[o] * a; G += img.data[o + 1] * a; B += img.data[o + 2] * a; A += a; n++; }
      out.push(A ? [R / A, G / A, B / A, A / n] : [0, 0, 0, 0]);
    }
    return out;
  } catch (e) { return null; }
}
function drawAvatar(P, img, x, y, d, ring, name){
  const c = (d - 1) / 2;
  for (let j = 0; j < d; j++) for (let i = 0; i < d; i++){
    const dist = Math.hypot(i - c, j - c); if (dist > c + .5) continue;
    if (img){ const p = img[j * d + i]; P.set(x + i, y + j, [18, 12, 42]); if (p[3]) P.set(x + i, y + j, p, Math.min(1, p[3])); }
    else P.set(x + i, y + j, shade(hex('#7a5cff'), .6 + .4 * (1 - dist / c)));
  }
  if (!img) P.text((name || '?')[0], x + d / 2 + 1, y + d / 2 - 3, [255, 243, 176], { scale: 1, align: 'center' });
  for (let a = 0; a < Math.PI * 2; a += .03) P.set(x + c + Math.cos(a) * (c + 1), y + c + Math.sin(a) * (c + 1), ring);
}
export function panel(P, x, y, w, h, border){
  P.rect(x + 1, y + 1, w - 2, h - 2, [18, 12, 42], .92);
  P.rect(x + 2, y, w - 4, 1, border); P.rect(x + 2, y + h - 1, w - 4, 1, border);
  P.rect(x, y + 2, 1, h - 4, border); P.rect(x + w - 1, y + 2, 1, h - 4, border);
  P.set(x + 1, y + 1, border); P.set(x + w - 2, y + 1, border); P.set(x + 1, y + h - 2, border); P.set(x + w - 2, y + h - 2, border);
}
function crown(P, cx, y){ CROWN.forEach((row, r) => [...row].forEach((b, q) => { if (b === '1') P.set(cx - 3 + q, y + r, r < 2 ? hex('#fff3b0') : hex('#ffb627')); }));
  P.set(cx, y + 2, hex('#ff5a8a')); P.set(cx - 2, y + 3, hex('#3ee6c4')); P.set(cx + 2, y + 3, hex('#3ee6c4')); }

function background(P, seed){
  const R = rng(seed);
  for (let y = 0; y < P.h; y++){ const t = y / P.h; P.rect(0, y, P.w, 1, mix(hex('#07051a'), hex('#120a30'), Math.sin(t * Math.PI) * .8)); }
  P.glow(P.w * (.15 + R() * .2), P.h * .35, 70, hex('#2c1660'), .5); P.glow(P.w * (.7 + R() * .2), P.h * .75, 70, hex('#0c2f40'), .5);
  for (let i = 0; i < P.w * P.h / 90; i++){ const b = R(); P.set(R() * P.w, R() * P.h, b > .9 ? hex('#fff3b0') : b > .6 ? hex('#a9a2d8') : hex('#4d4680')); }
}
function frame(P, col){ P.rect(2, 2, P.w - 4, 1, col); P.rect(2, P.h - 3, P.w - 4, 1, col); P.rect(2, 2, 1, P.h - 4, col); P.rect(P.w - 3, 2, 1, P.h - 4, col); }

// mini orbit: sun in the middle, each guess at a distance set by its rank
function miniOrbit(P, cx, cy, R, guesses, seed){
  [[.3, TIER.core], [.5, TIER.close], [.72, TIER.warm], [1, TIER.far]].forEach(([f, c]) => { const r = 7 + f * (R - 7), col = shade(hex(c), .4);
    for (let a = 0; a < Math.PI * 2; a += 1.2 / r){ const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; if ((Math.round(x) + Math.round(y)) % 3 === 0) P.set(x, y, col); } });
  P.glow(cx, cy, 13, hex('#ff8c1a'), .55);
  P.sphere(cx, cy, 5.5, null, true);
  const rnd = rng(seed), placed = [{ x: cx, y: cy, r: 6 }];
  guesses.slice().sort((a, b) => (a.rank || 9e9) - (b.rank || 9e9)).forEach(g => {
    const tier = g.tier, far = tier === 'far' && !g.rank;
    const f = g.rank ? Math.max(.08, Math.log(g.rank) / Math.log(5000)) : { core: .25, close: .45, warm: .66, far: .95 }[tier];
    const dist = 8 + f * (R - 8) + (far ? 1 : 0), size = { moon: 3.6, core: 3.2, close: 2.7, warm: 2.2, far: 1.7 }[tier];
    let best = null;
    for (let t = 0; t < 30; t++){ const a = rnd() * Math.PI * 2, d2 = dist + (rnd() - .5) * 3, x = cx + Math.cos(a) * d2, y = cy + Math.sin(a) * d2;
      const gap = Math.min(...placed.map(p => Math.hypot(p.x - x, p.y - y) - p.r - size)); if (!best || gap > best.gap) best = { x, y, gap }; if (gap > 1) break; }
    placed.push({ x: best.x, y: best.y, r: size });
    if (tier === 'moon') P.glow(best.x, best.y, 8, hex('#5ab0ff'), .6);
    P.sphere(best.x, best.y, size, hex(TIER[tier]));
  });
}

const TW = 62, GAP = 6, PAD = 9, TOP = 30, PER_ROW = 5, MAX = 10;
// mode: 'daily' | 'mystery'. players: [{ id, name, av, daily:{score,best,grid,ranks}, mystery:{won,k,grid} }] already sorted best first
export async function renderCard(mode, day, players){
  const list = players.slice(0, MAX), more = players.length - list.length;
  const TH = mode === 'daily' ? 104 : 80, cols = Math.max(1, Math.min(PER_ROW, list.length)), rows = Math.max(1, Math.ceil(list.length / PER_ROW));
  const title = mode === 'daily' ? `ORBIT #${day}` : `MYSTERY SUN #${day}`;
  const W = Math.max(PAD * 2 + cols * TW + (cols - 1) * GAP, title.length * 12 + 30), H = TOP + rows * TH + (rows - 1) * GAP + (more > 0 ? 16 : 0) + 8;
  const P = new Pix(W, H);
  background(P, day * 7 + (mode === 'daily' ? 1 : 2));
  frame(P, hex(mode === 'daily' ? '#ffb627' : '#c79bff'));
  P.text(title, W / 2, 9, hex(mode === 'daily' ? '#ffd23f' : '#e3cfff'), { scale: 2, shadow: hex(mode === 'daily' ? '#c2410c' : '#5b3a9e'), align: 'center' });
  const avs = await Promise.all(list.map(p => p.av ? avatar(p.av, 28) : null));
  const top = mode === 'daily' ? Math.max(...list.map(p => p.daily.score)) : null, bestM = mode === 'mystery' && list[0] ? list[0].mystery : null;
  const x0 = Math.round((W - (cols * TW + (cols - 1) * GAP)) / 2);
  list.forEach((p, i) => {
    const x = x0 + (i % PER_ROW) * (TW + GAP), y = TOP + Math.floor(i / PER_ROW) * (TH + GAP), cx = x + TW / 2;
    const win = mode === 'daily' ? p.daily.score === top && top > 0 : p.mystery.won && bestM.won && p.mystery.k === bestM.k;
    const border = hex(win ? '#ffb627' : '#2c2156');
    panel(P, x, y, TW, TH, border);
    if (win) crown(P, cx, y + 2);
    drawAvatar(P, avs[i], x + (TW - 28) / 2, y + 8, 28, hex(win ? '#ffd23f' : '#5c4f99'), p.name);
    if (mode === 'daily' && p.daily.best === 1){                                          // Blue Moon badge (main ORBIT only)
      P.glow(x + TW - 11, y + 11, 10, hex('#5ab0ff'), .7); P.sphere(x + TW - 11, y + 11, 5, hex('#9fd4ff')); }
    if (mode === 'daily'){
      const d = p.daily, tiers = gridTiers(d.grid), ranks = Array.isArray(d.ranks) ? d.ranks : [];
      const gs = (ranks.length ? ranks.map((r, k) => ({ rank: r || 0, tier: r ? rankTier(r) : 'far' })) : tiers.map(t => ({ rank: 0, tier: t })));
      miniOrbit(P, cx, y + 61, 21, gs, hashStr(p.id) + day);
      const row = (ranks.length ? gs.map(g => g.tier) : tiers).slice(0, 8), dw = row.length * 5 - 2;
      row.forEach((t, k) => P.sphere(cx - dw / 2 + k * 5 + 1, y + 85, 1.6, hex(TIER[t])));
      const s = String(d.score), w = P.textW(s) + 3 + P.textW('PTS');
      P.text(s, cx - w / 2, y + 92, hex('#ffd23f')); P.text('PTS', cx - w / 2 + P.textW(s) + 3, y + 92, hex('#a9a2d8'));
    } else {
      const m = p.mystery, tiers = gridTiers(m.grid);
      for (let k = 0; k < 6; k++){
        const gx = cx - 16 + (k % 3) * 11, gy = y + 42 + Math.floor(k / 3) * 11, t = tiers[k];
        if (!t){ P.rect(gx, gy, 9, 9, hex('#1d1640')); P.rect(gx + 1, gy + 1, 7, 7, hex('#120c2a')); continue; }
        if (t === 'sun'){ P.rect(gx, gy, 9, 9, hex('#ff8c1a')); P.sphere(gx + 4.5, gy + 4.5, 4, null, true); continue; }
        const c = hex(TIER[t]); P.rect(gx, gy, 9, 9, shade(c, .55)); P.rect(gx + 1, gy + 1, 7, 7, c); P.rect(gx + 1, gy + 1, 7, 2, mix(c, [255, 255, 255], .3));
      }
      P.text(m.won ? `${m.k}/6` : 'X/6', cx, y + 68, hex(m.won ? '#ffd23f' : '#ff8fae'), { align: 'center' });
    }
  });
  if (more > 0) P.text(`+${more} MORE`, W / 2, H - 18, hex('#a9a2d8'), { align: 'center' });
  return P.png();
}
