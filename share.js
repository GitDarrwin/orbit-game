/* =====================================================================
   SHARE CARDS: a 1080x1920 story image of your result, drawn in the game's pixel style.
   Pixel art is drawn at 270x480 and scaled up 4x with no smoothing; text is drawn on top at full size
   (Press Start 2P at multiples of 8 stays crisp). Daily and Mystery Sun never show the answer.
   ===================================================================== */
const SC = { W: 270, H: 480, S: 4, URL: 'play-orbit.fun' };
const SC_BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
const scB = (x, y) => SC_BAYER[y & 3][x & 3] / 16;
function scRand(seed){ let s = (seed * 2654435761) >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
const scHex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const scMix = (a, b, t) => { const A = scHex(a), B = scHex(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const scShade = (h, f) => '#' + scHex(h).map(v => Math.max(0, Math.min(255, Math.round(v * f))).toString(16).padStart(2, '0')).join('');

// dithered, lit sphere (the same look as the in-game planets)
function scSphere(x, cx, cy, r, col, opt = {}){
  const pal = opt.sun ? ['#c2410c', '#ff8c1a', '#ffb627', '#ffd23f', '#fff3b0'] : [scShade(col, .45), scShade(col, .75), col, scMix(col, '#ffffff', .25), scMix(col, '#ffffff', .55)];   // highlights go toward white, so orange stays orange
  const L = [-.55, -.6, .58];
  for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let i = Math.floor(cx - r); i <= cx + r; i++){
    const nx = (i + .5 - cx) / r, ny = (y + .5 - cy) / r, d = nx * nx + ny * ny; if (d > 1) continue;
    const nz = Math.sqrt(1 - d), b = opt.sun ? .45 + .55 * nz : .3 + .8 * Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
    x.fillStyle = pal[Math.max(0, Math.min(4, Math.floor(b * 4.99 + scB(i, y) * .9)))]; x.fillRect(i, y, 1, 1);
  }
}
function scRing(x, cx, cy, r, front){
  x.fillStyle = '#fff3b0';
  for (let a = 0; a < Math.PI * 2; a += .02){
    const px = Math.round(cx + Math.cos(a) * r * 1.9), py = Math.round(cy + Math.sin(a) * r * .5);
    if ((Math.sin(a) > 0) === front && Math.hypot(px - cx, py - cy) > r - .5) x.fillRect(px, py, 1, 1);
  }
}
// soft dithered glow
function scGlow(x, cx, cy, r, col, strength = .5){
  x.fillStyle = col;
  for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let i = Math.floor(cx - r); i <= cx + r; i++){
    const d = Math.hypot(i - cx, y - cy) / r; if (d > 1) continue;
    if (scB(i, y) < (1 - d) * (1 - d) * strength) x.fillRect(i, y, 1, 1);
  }
}
function scBackground(x, seed){
  const R = scRand(seed), W = SC.W, H = SC.H;
  for (let y = 0; y < H; y++){ const t = y / H; x.fillStyle = scMix('#05041a', '#120a33', Math.sin(t * Math.PI) * .9); x.fillRect(0, y, W, 1); }
  // two nebula clouds
  [[W * (.15 + R() * .2), H * (.25 + R() * .15), 110, '#3b1d6e'], [W * (.7 + R() * .2), H * (.62 + R() * .15), 120, '#0f3a4a']].forEach(([cx, cy, r, c]) => scGlow(x, cx, cy, r, c, .55));
  for (let i = 0; i < 170; i++){ const px = Math.floor(R() * W), py = Math.floor(R() * H), b = R();
    x.fillStyle = b > .93 ? '#fff3b0' : b > .7 ? '#b9b2e6' : '#5c5590'; x.fillRect(px, py, 1, 1);
    if (b > .975){ x.fillStyle = '#5c5590'; x.fillRect(px - 1, py, 1, 1); x.fillRect(px + 1, py, 1, 1); x.fillRect(px, py - 1, 1, 1); x.fillRect(px, py + 1, 1, 1); } }
}
function scFrame(x){
  const W = SC.W, H = SC.H;
  x.fillStyle = '#ffd23f'; x.fillRect(4, 4, W - 8, 1); x.fillRect(4, H - 5, W - 8, 1); x.fillRect(4, 4, 1, H - 8); x.fillRect(W - 5, 4, 1, H - 8);
  x.fillStyle = '#e5631a'; [[4, 4], [W - 7, 4], [4, H - 7], [W - 7, H - 7]].forEach(([a, b]) => x.fillRect(a, b, 3, 3));
}
const SC_TIER = s => s >= 76 ? '#ff5a36' : s >= 58 ? '#ffb627' : s >= 39 ? '#ffe066' : '#5ab0ff';

// the orbit scene: sun in the middle, every word at a distance set by how close it was
function scOrbit(x, o, cx, cy, R){
  // tier rings
  [[.24, '#ff5a36'], [.42, '#ffb627'], [.64, '#ffe066'], [.95, '#5ab0ff']].forEach(([f, c]) => {
    const r = 24 + f * (R - 24); x.fillStyle = scShade(c, .55);
    for (let a = 0; a < Math.PI * 2; a += 1.6 / r){ const px = Math.round(cx + Math.cos(a) * r), py = Math.round(cy + Math.sin(a) * r * .92); if ((px + py) % 3 === 0) x.fillRect(px, py, 1, 1); } });
  scGlow(x, cx, cy, 52, '#ff8c1a', o.solved ? .75 : .5); scGlow(x, cx, cy, 34, '#ffd23f', .45);
  if (o.solved){ x.fillStyle = '#ffd23f'; for (let k = 0; k < 16; k++){ const a = k / 16 * Math.PI * 2; for (let d = 25; d < (k % 2 ? 40 : 48); d++) if (d % 2) x.fillRect(Math.round(cx + Math.cos(a) * d), Math.round(cy + Math.sin(a) * d), 1, 1); } }
  scSphere(x, cx, cy, 21, '#ffd23f', { sun: true });
  if (o.blueMoon){ const mx = cx + 38, my = cy - 38; scGlow(x, mx, my, 26, '#5ab0ff', .55); scSphere(x, mx, my, 11, '#9fd4ff'); }
  const rnd = scRand(o.seed + 7), placed = [];
  if (o.sun && o.sun.length > 2) placed.push({ x: cx, y: cy + 33, r: 14 }, { x: cx - 18, y: cy + 33, r: 8 }, { x: cx + 18, y: cy + 33, r: 8 });   // keep the word's label clear
  const items = o.planets.slice().sort((a, b) => b.s - a.s);
  items.forEach((p, i) => {
    const far = p.far || !p.s || p.s < 6;
    // distance by rank on a log scale (#1 hugs the sun, #5000 sits on the edge), so close guesses don't all bunch into one ring
    const f = p.rank ? Math.log(p.rank) / Math.log(5000) : Math.pow(1 - p.s / 100, .85), dist = far ? R + 4 : 30 + f * (R - 30) + 2;
    const size = far ? 2.5 : p.s >= 76 ? 8 : p.s >= 58 ? 6.5 : p.s >= 39 ? 5 : 4;
    let best = null;
    for (let t = 0; t < 40; t++){
      const a = rnd() * Math.PI * 2, d2 = far ? dist : dist + (rnd() - .5) * 14, px = cx + Math.cos(a) * d2, py = cy + Math.sin(a) * d2 * .92;
      const gap = Math.min(99, ...placed.map(q => Math.hypot(q.x - px, q.y - py) - q.r - size));
      if (!best || gap > best.gap) best = { x: px, y: py, gap }; if (gap > 5) break;
    }
    placed.push({ x: best.x, y: best.y, r: size });
    const col = p.color || SC_TIER(p.s);
    if (p.ringed) scRing(x, best.x, best.y, size, false);
    if (!far) scGlow(x, best.x, best.y, size * 2.6, col, .28);
    scSphere(x, best.x, best.y, size, col);
    if (p.ringed) scRing(x, best.x, best.y, size, true);
  });
}
// Race: the core word is the sun and the racers lap an orbit around it, finishing order shown on the track
function scCar(x, X, Y, h, col, sy, k = 1.75){
  // a top-down sports car, h = heading on the ground, squashed by sy for the tilted view
  const ch = Math.cos(h), sh = Math.sin(h), dark = scShade(col, .62), lite = scMix(col, '#ffffff', .35);
  const inBody = (u, v) => u >= -7 && u <= 7 && Math.abs(v) <= (u > 4.5 ? 3.6 - (u - 4.5) * .9 : u < -6 ? 3.2 : 3.6);
  for (let py = -16; py <= 16; py++) for (let px = -16; px <= 16; px++){
    const gx = px / k, gy = py / sy / k, u = gx * ch + gy * sh, v = -gx * sh + gy * ch;
    if (!inBody(u, v)){ if (inBody(u * .86, v * .78)) { x.fillStyle = '#05041a'; x.fillRect(Math.round(X + px), Math.round(Y + py), 1, 1); } continue; }
    let c = v > 1.2 ? dark : Math.abs(v) < .7 ? lite : col;
    if (u > -3 && u < 2.6 && Math.abs(v) < 2.5) c = u > 1.4 ? '#7fe3ff' : '#160f2c';          // windscreen + roof glass
    if (u >= 5.6 && Math.abs(v) >= 1.2 && Math.abs(v) <= 3) c = '#fff3b0';                    // headlights
    if (u <= -6.2) c = Math.abs(v) > 1.1 ? '#ff2a4a' : '#2a0a14';                             // tail lights
    x.fillStyle = c; x.fillRect(Math.round(X + px), Math.round(Y + py), 1, 1);
  }
}
function scBoat(x, X, Y, h, col, sy, k = 1.75){
  // a top-down race boat: pointed bow, cockpit, outboard at the stern
  const ch = Math.cos(h), sh = Math.sin(h), dark = scShade(col, .6), lite = scMix(col, '#ffffff', .35);
  const half = u => u > 2 ? 3.5 * (7.5 - u) / 5.5 : 3.5;
  const inHull = (u, v) => u >= -6.5 && u <= 7.5 && Math.abs(v) <= half(u);
  for (let py = -16; py <= 16; py++) for (let px = -16; px <= 16; px++){
    const gx = px / k, gy = py / sy / k, u = gx * ch + gy * sh, v = -gx * sh + gy * ch;
    let c = null;
    if (inHull(u, v)){ c = Math.abs(v) > half(u) - 1 ? dark : Math.abs(v) < .55 ? '#f4f2ff' : col;
      if (u > -4 && u < -.6 && Math.abs(v) < 2.3) c = '#160f2c';                                 // cockpit
      if (u >= -.6 && u < .3 && Math.abs(v) < 2.6) c = '#7fe3ff';                                // windscreen
      if (u > 3 && Math.abs(v) < .55) c = lite; }
    else if (u < -6.5 && u > -8.3 && Math.abs(v) < 1.4) c = '#2a2838';                           // outboard
    else if (inHull(u * .88, v * .8)) c = '#05041a';
    if (c){ x.fillStyle = c; x.fillRect(Math.round(X + px), Math.round(Y + py), 1, 1); }
  }
}
function scTrack(x, o, cx, cy){
  const rx = 114, ry = 76, sy = ry / rx, W = .11;
  scGlow(x, cx, cy, 56, '#ff8c1a', .5); scGlow(x, cx, cy, 34, '#ffd23f', .45);
  // the track: wet asphalt band with neon edges (pink outside, teal inside) and a dashed centre line
  for (let py = Math.floor(cy - ry * 1.1); py <= cy + ry * 1.1; py++) for (let px = Math.floor(cx - rx * 1.1); px <= cx + rx * 1.1; px++){
    const dx = (px - cx) / rx, dy = (py - cy) / ry, e = Math.hypot(dx, dy), t = e - 1; if (Math.abs(t) > W) continue;
    const a = Math.atan2(dy, dx), edge = W - Math.abs(t);
    let c;
    if (o.sea){                     // open water: deep blue with ripples, lane buoys instead of neon kerbs
      const rip = Math.sin(px * .9 + py * 2.1) + Math.sin(px * .37 - py * 1.3);
      c = rip > 1.75 ? '#3f7fae' : rip > 1.2 && scB(px, py) > .5 ? '#1a4470' : scB(px, py) > .85 ? '#0f2a4c' : '#0a1d38';
      if (edge < .02){ const k = Math.floor((a + 7) * 26); c = k % 3 === 0 ? (k % 2 ? '#ff5a8a' : '#3ee6c4') : c; }
    } else {
    c = (px + py * 2) % 5 === 0 ? '#241d40' : scB(px, py) > .8 ? '#1c1736' : '#161230';
    if (edge < .018) c = t > 0 ? '#ff5a8a' : '#3ee6c4';
    else if (Math.abs(t) < .008 && Math.floor((a + 7) * 18) % 2 === 0) c = '#8a80a8';
    }
    if (Math.abs(a - Math.PI / 2) < .06) c = ((Math.floor(px / 2) + Math.floor(py)) % 2) ? '#ffffff' : '#05041a';   // chequered finish line, front and centre
    x.fillStyle = c; x.fillRect(px, py, 1, 1);
  }
  // your boost words orbit inside the track, coloured by how close they were
  const ws = (o.planets || []).slice(0, 8), skip = o.sun && o.sun.length > 2;
  ws.forEach((p, i) => { const a = -Math.PI * .95 + (i + .5) / ws.length * Math.PI * (skip ? 1.25 : 1.9), d = .55;
    const px = cx + Math.cos(a) * rx * d, py = cy + Math.sin(a) * ry * d * 1.05, sz = p.s >= 76 ? 4.2 : p.s >= 58 ? 3.6 : p.s >= 39 ? 3 : 2.4, col = SC_TIER(p.s);
    scGlow(x, px, py, sz * 2.4, col, .25); scSphere(x, px, py, sz, col); });
  scSphere(x, cx, cy, 21, '#ffd23f', { sun: true });
  // racers in finishing order: the winner just over the line, everyone else strung out behind
  const cars = o.cars || [], gap = Math.min(.55, 2.7 / Math.max(1, cars.length - 1)), pos = cars.map((c, i) => {
    const th = Math.PI / 2 - .36 + i * gap; return { c, th, X: cx + Math.cos(th) * rx, Y: cy + Math.sin(th) * ry, h: th - Math.PI / 2 }; });
  if (o.sea) pos.forEach(p => {                    // white wakes spreading out behind each boat
    for (let k = 1; k < 34; k++){ const th = p.th + .07 + k * .009, spread = 1 + k * .17;
      [-1, 1].forEach(sd => { if (scB(k, sd + 2) > 1.05 - k / 36) return; const f = 1 + sd * spread / ry;
        x.fillStyle = k < 10 ? '#ffffff' : '#9fd4ff'; x.fillRect(Math.round(cx + Math.cos(th) * rx * (1 + sd * spread / rx)), Math.round(cy + Math.sin(th) * ry * f), 1, 1); });
      if (k < 14 && scB(k, 1) < .6){ x.fillStyle = '#d9ecff'; x.fillRect(Math.round(cx + Math.cos(th) * rx), Math.round(cy + Math.sin(th) * ry), 1, 1); } } });
  else pos.slice().reverse().forEach(p => {             // speed streaks first, so no car is drawn over by someone's trail
    for (let k = 1; k < 30; k++){ const th = p.th + .09 + k * .011; if (scB(k, Math.round(p.Y)) > 1 - k / 30) continue;
      x.fillStyle = k < 8 ? scMix(p.c.color, '#ffffff', .3) : p.c.color; x.fillRect(Math.round(cx + Math.cos(th) * rx), Math.round(cy + Math.sin(th) * ry) + (k % 2 ? 1 : -1), 1, 1); } });
  pos.sort((a, b) => a.Y - b.Y).forEach(p => {
    scGlow(x, p.X, p.Y + 2, 15, p.c.color, p.c.me ? .5 : .32);
    (o.sea ? scBoat : scCar)(x, p.X, p.Y, p.h, p.c.color, sy);
    if (p.c.me) o.youAt = { x: p.X, y: p.Y - 11 };
  });
}
// Last Call: the revolver cylinder, one chamber per pull
function scCylinder(x, o, cx, cy){
  scGlow(x, cx, cy, 80, '#ff5a8a', .35);
  scSphere(x, cx, cy, 52, '#8a8aa0');
  x.fillStyle = '#2a2a38'; for (let y = -8; y <= 8; y++) for (let i = -8; i <= 8; i++) if (i * i + y * y <= 64) x.fillRect(cx + i, cy + y, 1, 1);
  for (let k = 0; k < 6; k++){
    const a = -Math.PI / 2 + k / 6 * Math.PI * 2, hx = cx + Math.cos(a) * 31, hy = cy + Math.sin(a) * 31;
    const loaded = k < (o.bullets || 0), fired = loaded && k === 0 && o.shot;     // brass = bullets loaded, the top one flashes if it went off
    for (let y = -9; y <= 9; y++) for (let i = -9; i <= 9; i++){ const d = i * i + y * y; if (d > 81) continue;
      x.fillStyle = d > 56 ? '#4a4a5c' : fired ? (d < 25 ? '#ffd23f' : '#ff5a36') : loaded ? (d < 30 ? '#f0c060' : '#9a6b1f') : '#14141c'; x.fillRect(Math.round(hx + i), Math.round(hy + y), 1, 1); }
  }
}

const FIRE_ICON = { p: { r: '#c2410c', o: '#ff5a36', y: '#ffd23f', w: '#fff3b0' }, g: [
  "...r....", "..ro..r.", "..roo.r.", ".rooorr.", ".roooor.", "rooyyoor", "royyyyor", "roywwyor", ".royyor.", "..rrrr.."] };
function scMoon(g, cx, cy, S){                       // small dithered blue moon, drawn at full size
  for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++){ const d = x * x + y * y; if (d > 18) continue;
    g.fillStyle = d > 12 ? '#5ab0ff' : (x + y < -2 ? '#ffffff' : (x + y) % 3 === 0 && d > 4 ? '#9fd4ff' : '#d9ecff'); g.fillRect((cx + x) * S, (cy + y) * S, S, S); } }
function scPix(g, d, X, Y, S){ d.g.forEach((row, y) => [...row].forEach((ch, i) => { if (ch !== '.'){ g.fillStyle = d.p[ch]; g.fillRect((X + i) * S, (Y + y) * S, S, S); } })); }
async function scRender(o){
  try { await document.fonts.load('32px "Press Start 2P"'); } catch (e) {}
  const lo = document.createElement('canvas'); lo.width = SC.W; lo.height = SC.H; const x = lo.getContext('2d');
  scBackground(x, o.seed);
  const cy = 198;
  if (o.scene === 'cylinder') scCylinder(x, o, SC.W / 2, cy); else if (o.scene === 'track') scTrack(x, o, SC.W / 2, cy); else scOrbit(x, o, SC.W / 2, cy, 94);
  // tier row under the score
  const row = o.row || [], gap = row.length > 8 ? 11 : 14, y0 = 338, x0 = SC.W / 2 - (row.length - 1) * gap / 2;
  row.forEach((c, i) => scSphere(x, x0 + i * gap, y0, 4.2, c));
  scFrame(x);
  // scale up, then text at full size
  const out = document.createElement('canvas'); out.width = SC.W * SC.S; out.height = SC.H * SC.S;
  const g = out.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(lo, 0, 0, out.width, out.height);
  const S = SC.S, F = '"Press Start 2P", monospace';
  const text = (s, X, Y, px, col, shadow = '#05041a', align = 'center') => {
    g.font = `${px * S}px ${F}`; g.textAlign = align; g.textBaseline = 'alphabetic';
    if (shadow){ g.fillStyle = shadow; g.fillText(s, X * S + S, Y * S + S); }
    g.fillStyle = col; g.fillText(s, X * S, Y * S); };
  const fit = (s, px, max, min = 8) => { g.font = `${px * S}px ${F}`; while (px > min && g.measureText(s).width > max * S) { px -= px > 8 ? 2 : 1; g.font = `${px * S}px ${F}`; } return px; };
  const C = SC.W / 2;
  // logo with the stacked 3D shadow from the menu
  g.font = `${24 * S}px ${F}`; g.textAlign = 'center';
  [['#05041a', 4], ['#c2410c', 2.5], ['#e5631a', 1.5]].forEach(([c, d]) => { g.fillStyle = c; g.fillText('ORBIT', C * S + d * S, 70 * S + d * S); });
  g.fillStyle = '#ffd23f'; g.fillText('ORBIT', C * S, 70 * S);
  // mode tag
  g.font = `${8 * S}px ${F}`; const tw = g.measureText(o.tag).width / S + 14;
  g.fillStyle = '#05041a'; g.fillRect((C - tw / 2 + 1) * S, 82 * S, tw * S, 15 * S);
  g.fillStyle = o.tagColor || '#3ee6c4'; g.fillRect((C - tw / 2) * S, 81 * S, tw * S, 15 * S);
  text(o.tag, C, 92, 8, '#05041a', null);
  if (o.youAt){ const yx = o.youAt.x, yy = o.youAt.y; g.fillStyle = '#3ee6c4';
    for (let k = 0; k < 3; k++) g.fillRect((yx - 2 + k) * S, (yy + k - 4) * S, (5 - k * 2) * S, S);   // little arrow pointing down
    text('YOU', yx, yy - 7, 6, '#3ee6c4'); }
  // what's on the sun
  if (o.sun){ const short = o.sun.length <= 2, px = fit(o.sun, short ? 16 : 8, short ? 38 : 120, 4);
    if (short || g.measureText(o.sun).width <= 38 * S) text(o.sun, C, cy + px / 2, px, '#3a1200', 'rgba(255,243,176,.7)');
    else text(o.sun, C, cy + 36, px, '#ffd23f', '#05041a'); }                     // long words sit under the sun, like a label
  // score
  const bigPx = fit(o.big, 24, 200);
  if (o.bigSub){ g.font = `${bigPx * S}px ${F}`; const bw = g.measureText(o.big).width / S; g.font = `${8 * S}px ${F}`; const sw = g.measureText(o.bigSub).width / S;
    const left = C - (bw + 6 + sw) / 2; text(o.big, left, 322, bigPx, '#ffd23f', '#c2410c', 'left'); text(o.bigSub, left + bw + 6, 322, 8, '#b9b2e6', '#05041a', 'left'); }
  else text(o.big, C, 322, bigPx, o.bigColor || '#ffd23f', '#c2410c');
  // up to three lines under the score; a line can carry a pixel icon (fire for streaks, moon for a Blue Moon)
  const lines = o.lines || [o.line && { t: o.line, c: '#e8dff5' }, o.line2 && { t: o.line2, c: o.line2Color || '#ff8c4a', icon: o.fire ? 'fire' : null }].filter(Boolean);
  lines.slice(0, 3).forEach((l, n) => {
    const Y = 362 + n * 14, px = fit(l.t, 8, l.icon ? 226 : 240), ic = l.icon ? 14 : 0;
    g.font = `${px * S}px ${F}`; const w = g.measureText(l.t).width / S;
    if (l.icon === 'fire') scPix(g, FIRE_ICON, C - (w + ic) / 2, Y - 8, S);
    if (l.icon === 'moon') scMoon(g, C - (w + ic) / 2 + 4, Y - 4, S);
    text(l.t, C + ic / 2, Y, px, l.c || '#e8dff5');
  });
  // call to action
  const cta = o.cta || 'CAN YOU BEAT ME?'; g.font = `${8 * S}px ${F}`; const bw2 = Math.min(SC.W - 30, g.measureText(cta).width / S + 24);
  const cy0 = 362 + Math.min(3, lines.length) * 14 - 4;
  g.fillStyle = '#ff5a8a'; g.fillRect((C - bw2 / 2) * S, cy0 * S, bw2 * S, 22 * S); g.fillStyle = '#05041a'; g.fillRect((C - bw2 / 2 + 2) * S, (cy0 + 2) * S, (bw2 - 4) * S, 18 * S);
  text(cta, C, cy0 + 15, 8, '#ff8fae');
  text(SC.URL, C, cy0 + 38, 8, '#3ee6c4');
  return out;
}

/* ------------------------------ the share sheet ------------------------------ */
async function shareCard(o){
  const ov = document.getElementById('shareOv') || Object.assign(document.createElement('div'), { id: 'shareOv' });
  document.body.appendChild(ov);
  ov.innerHTML = '<div class="shc"><div class="mute center">Drawing your card…</div></div>'; ov.classList.add('on');
  let canvas; try { canvas = await scRender(o); } catch (e){ console.error('[share card]', e); ov.classList.remove('on'); return share(o.text); }
  const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
  const name = `orbit-${(o.file || 'result')}.png`, file = new File([blob], name, { type: 'image/png' }), url = URL.createObjectURL(blob);
  const canFiles = !window.IN_DISCORD && navigator.canShare && (() => { try { return navigator.canShare({ files: [file] }); } catch (e) { return false; } })();
  ov.innerHTML = `<div class="shc">
    <img src="${url}" alt="Your ORBIT result card">
    ${canFiles ? `<button class="btn wide" id="shGo">${typeof ic === 'function' ? ic('share') : ''}SHARE CARD</button>` : ''}
    <button class="btn ${canFiles ? 'alt' : ''} wide" id="shSave">SAVE IMAGE</button>
    <button class="btn alt wide" id="shCopy">COPY TEXT + LINK</button>
    <button class="btn ghost wide" id="shX">CLOSE</button>
    <div class="mute small center">${canFiles ? 'Stories, WhatsApp status, anywhere.' : window.IN_DISCORD ? 'Right-click or long-press the card to save it.' : 'Save it, then post it to your story or status.'}</div></div>`;
  const close = () => { ov.classList.remove('on'); setTimeout(() => URL.revokeObjectURL(url), 1000); };
  ov.onclick = e => { if (e.target === ov) close(); };
  document.getElementById('shX').onclick = close;
  document.getElementById('shCopy').onclick = () => share(o.text, true);
  document.getElementById('shSave').onclick = () => { const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); typeof toast === 'function' && toast('SAVED!'); };
  const go = document.getElementById('shGo');
  if (go) go.onclick = async () => { try { await navigator.share({ files: [file], text: o.text }); } catch (e) { if (e && e.name !== 'AbortError') { try { await navigator.share({ files: [file] }); } catch (_) {} } } };
}

/* ------------------------------ cards per mode ------------------------------ */
function scStreak(){ const st = typeof store !== 'undefined' ? store.get('orbit:stats', null) : null, n = typeof dayNum === 'function' ? dayNum() : 0;
  return st && st.streak >= 2 && (st.last === n || st.last === n - 1) ? st.streak : 0; }

function shareOrbitCard(){
  const total = G.guesses.reduce((a, g) => a + ptsOf(g.s), 0), max = bestPossible(), daily = G.mode === 'daily', ranks = G.guesses.filter(g => g.rank).map(g => g.rank);
  const best = ranks.length ? Math.min(...ranks) : null, cores = G.guesses.filter(g => g.s >= 76).length, streak = daily ? scStreak() : 0;
  const bm = best === 1, rare = daily && typeof rareFind === 'function' ? rareFind(G.guesses, G.rarity) : null;
  const grid = G.guesses.map(g => TIERG(g).em).join('');
  const label = daily ? `ORBIT #${G.day}` : 'ORBIT';
  const lines = [];
  if (bm) lines.push({ t: 'BLUE MOON · THE #1 WORD', c: '#d9ecff', icon: 'moon' });
  else lines.push({ t: best ? `CLOSEST WORD #${best}${cores ? ` · ${cores} CORE HIT${cores > 1 ? 'S' : ''}` : ''}` : 'ALL FAR OUT', c: '#e8dff5' });
  const beat = daily && typeof beatPct === 'function' ? beatPct(G.rarity) : null;
  if (beat != null) lines.push({ t: `BEAT ${beat}% OF TODAY'S PLAYERS`, c: '#3ee6c4' });
  if (rare && (beat == null || !streak)) lines.push({ t: `ONLY ${rare.p} FOUND MY RAREST WORD`, c: beat != null ? '#9fd4ff' : '#3ee6c4' });   // never names the word: no spoilers
  if (streak) lines.push({ t: `${streak} DAY STREAK`, c: '#ff8c4a', icon: 'fire' });
  shareCard({
    seed: (G.day || 1) * 7 + total, file: daily ? 'daily-' + G.day : 'orbit', blueMoon: bm,
    tag: daily ? `DAILY #${G.day}` : G.mode === 'challenge' ? 'CHALLENGE' : 'PRACTICE',
    sun: daily ? '?' : G.word.w.toUpperCase(),
    planets: G.guesses.map(g => ({ s: g.s, rank: g.rank, far: !g.rank, ringed: g.rank && g.rank <= 3 && g.rank > 1 })).filter(p => p.rank !== 1),
    row: G.guesses.map(g => g.rank === 1 ? '#9fd4ff' : SC_TIER(g.s)),
    big: String(total), bigSub: '/ ' + max, lines,
    text: `${label} 🪐 ${total}/${max}${bm ? ' · 🌕 BLUE MOON' : ''}${streak ? ` · 🔥${streak}` : ''}\n${grid}${beat != null ? `\nBeat ${beat}% of today's players` : ''}${rare ? `\nOnly ${rare.p} of players found my rarest word` : ''}\nCan you beat me? https://${SC.URL}`,
  });
}
function shareMysteryCard(won){
  const k = G.guesses.length, em = G.guesses.map(g => g.hit ? '☀️' : g.far ? '🧊' : TIER(g.s).em).join('');
  shareCard({
    seed: G.day * 13 + k, file: 'mystery-' + G.day, tag: `MYSTERY SUN #${G.day}`, tagColor: '#ffd23f', solved: won, sun: '?',
    planets: [...G.clues.slice(0, G.shown).map(c => ({ s: c.s, rank: c.rank, color: '#c79bff' })), ...G.guesses.filter(g => !g.hit).map(g => ({ s: g.far ? 0 : g.s, rank: g.rank, far: g.far }))],
    row: G.guesses.map(g => g.hit ? '#ffd23f' : g.far ? '#5ab0ff' : SC_TIER(g.s)),
    big: won ? `SOLVED ${k}/6` : 'X/6', bigColor: won ? '#ffd23f' : '#ff8fae',
    lines: [{ t: won ? `${G.score} PTS · ${k === 1 ? 'FIRST TRY!' : k <= 2 ? 'BIG BRAIN' : k <= 4 ? 'NICE' : 'CLUTCH'}` : 'THE SUN STAYED HIDDEN', c: '#e8dff5' }],
    cta: won ? 'CAN YOU FIND IT FASTER?' : 'CAN YOU FIND IT?',
    text: `ORBIT Mystery Sun #${G.day} ${won ? k : 'X'}/6\n${em}\nCan you find it? https://${SC.URL}`,
  });
}
function shareRaceCard(place, cars, words, fin){
  const PL = ['1ST', '2ND', '3RD'][place - 1] || place + 'TH';
  const order = [...RACE.cars].sort((a, b) => (a.fin ?? 1e9) - (b.fin ?? 1e9) || b.d - a.d).map(c => ({ color: c.color, me: c === RACE.me }));
  shareCard({
    seed: words.length * 31 + place, file: 'race', tag: RACE.sea ? 'BOAT RACE' : 'RACE', tagColor: RACE.sea ? '#3ee6c4' : '#ff5a8a', sun: RACE.word.w.toUpperCase(), scene: 'track', cars: order, sea: !!RACE.sea,
    planets: words.map(g => ({ s: g.s, rank: g.rank, ringed: g.rank && g.rank <= 3 })), row: words.slice(0, 12).map(g => SC_TIER(g.s)),
    big: `${PL} PLACE`, line: `${fin !== null ? fin.toFixed(1) + 's · ' : ''}${words.length} WORD${words.length === 1 ? '' : 'S'} · ${cars} RACERS`,
    cta: 'RACE ME', text: `ORBIT ${RACE.sea ? 'BOAT RACE 🚤' : 'RACE 🏎️'} ${PL.toLowerCase()} place on "${RACE.word.w.toUpperCase()}"${fin !== null ? ' in ' + fin.toFixed(1) + 's' : ''}\n${words.slice(0, 10).map(g => TIER(g.s).em).join('')}\nRace me: https://${SC.URL}`,
  });
}
function shareLastCallCard(ev){
  const me = lcP(LC.me) || {}, rank = ev.ranked.indexOf(LC.me) + 1, n = ev.ranked.length, won = ev.win === LC.me;
  shareCard({
    seed: (me.score || 0) * 17 + n, file: 'last-call', tag: 'LAST CALL', tagColor: '#ff5a8a', scene: 'cylinder',
    bullets: me.bullets || 1, shot: !me.alive,
    big: won ? 'LAST ONE STANDING' : me.alive ? `#${rank} OF ${n}` : 'SHOT AT THE BAR', bigColor: won ? '#ffd23f' : me.alive ? '#e8dff5' : '#ff8fae',
    line: `${me.score || 0} PTS${me.caught ? ` · CAUGHT LYING ${me.caught}x` : ''}`,
    line2: me.alive ? `SURVIVED ${me.bullets || 1} IN 6 ODDS` : `${me.bullets || 1} IN 6. NOT MY NIGHT.`, line2Color: '#b9b2e6',
    cta: 'PULL UP A CHAIR', text: `🥃 LAST CALL · ${won ? 'last one standing' : me.alive ? `#${rank} of ${n}` : 'shot at the bar'} · ${me.score || 0} pts\nBluff your way out: https://${SC.URL}`,
  });
}
