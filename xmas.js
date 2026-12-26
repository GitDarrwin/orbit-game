// ORBIT · Christmas. Knitted-sweater logo and menu trim, pixel snowfall, fairy lights on the home screen,
// a Santa hat on the sun and ornament caps on the planets. On by itself from Dec 1 to Jan 6 (the ❄ button
// next to the sound button switches it off or on, remembered per device). Nothing here touches the game rules.
(() => {
  const inSeason = () => { const d = new Date(), m = d.getMonth(), day = d.getDate(); return m === 11 || (m === 0 && day <= 6); };
  const pref = () => { try { return JSON.parse(localStorage.getItem('orbit:xmas')) || 'auto'; } catch (e){ return 'auto'; } };
  const wanted = () => pref() === 'on' || (pref() === 'auto' && inSeason());
  const RED = '#c8202f', REDD = '#8e1220', GREEN = '#1f6b3b', GREEND = '#134a28', WHITE = '#f6f1e7', WHITED = '#c9c1b2', GOLD = '#f2b632';

  // ---------- knitting: every cell of a grid is one V-shaped stitch
  function stitch(c, x, y, w, h, col, dark){
    const lean = .42;
    for (const [ox, a] of [[.29, -lean], [.71, lean]]){
      c.save(); c.translate(x + w * ox, y + h * .5); c.rotate(a);
      c.fillStyle = dark; c.beginPath(); c.ellipse(0, h * .06, w * .25, h * .5, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = col; c.beginPath(); c.ellipse(0, -h * .03, w * .2, h * .43, 0, 0, Math.PI * 2); c.fill();
      c.restore();
    }
  }
  const COLS = { r: [RED, REDD], g: [GREEN, GREEND], w: [WHITE, WHITED], y: [GOLD, '#a8761a'], t: ['#2f8a4f', '#1d5c33'] };
  function knit(grid, sw, sh, k){
    const rows = grid.length, cols = grid[0].length, cv = document.createElement('canvas');
    cv.width = cols * sw * k; cv.height = rows * sh * k;
    const c = cv.getContext('2d'); c.scale(k, k);
    c.fillStyle = '#0d3a1f'; c.fillRect(0, 0, cols * sw, rows * sh);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++){ const [a, b] = COLS[grid[y][x]] || COLS.g; stitch(c, x * sw, y * sh, sw, sh, a, b); }
    return cv;
  }
  // chunky two-stitch letters, 7 rows tall
  const FONT = {
    O: ['.XXXX.', 'XX..XX', 'XX..XX', 'XX..XX', 'XX..XX', 'XX..XX', '.XXXX.'],
    R: ['XXXXX.', 'XX..XX', 'XX..XX', 'XXXXX.', 'XX.XX.', 'XX..XX', 'XX..XX'],
    B: ['XXXXX.', 'XX..XX', 'XX..XX', 'XXXXX.', 'XX..XX', 'XX..XX', 'XXXXX.'],
    I: ['XXXX', '.XX.', '.XX.', '.XX.', '.XX.', '.XX.', 'XXXX'],
    T: ['XXXXXX', '..XX..', '..XX..', '..XX..', '..XX..', '..XX..', '..XX..'],
  };
  function logoGrid(){
    const word = 'ORBIT', Z = 2, gap = 3, pad = 5, letters = [...word].map(ch => FONT[ch]);
    const LW = letters.reduce((a, L) => a + L[0].length * Z, 0) + gap * (letters.length - 1), W = pad * 2 + LW;
    const top = 5, LH = 7 * Z, H = top + LH + 3 + 5;
    const g = Array.from({ length: H }, () => Array(W).fill('g'));
    let rnd = 11; const r = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
    // top: red edge and a row of red/white hearts; bottom: a white snow band with red hearts and a red edge
    for (let x = 0; x < W; x++){ g[0][x] = 'r'; g[1][x] = 'r'; g[H - 1][x] = 'r'; g[H - 2][x] = 'r'; for (let y = H - 5; y <= H - 3; y++) g[y][x] = 'w'; }
    const heart = (x0, y0, col) => [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1], [1, 2]].forEach(([dx, dy]) => { if (g[y0 + dy] && x0 + dx < W) g[y0 + dy][x0 + dx] = col; });
    for (let x = 1, i = 0; x < W - 2; x += 6, i++){ heart(x, H - 5, 'r'); if (i % 2 === 0) heart(x + 3, 2, i % 4 ? 'r' : 'w'); }
    let ox = pad;
    letters.forEach(L => { L.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === 'X') for (let a = 0; a < Z; a++) for (let b = 0; b < Z; b++) g[top + y * Z + a][ox + x * Z + b] = 'w'; })); ox += L[0].length * Z + gap; });
    // a gold star over the I
    const iX = pad + (6 + 6 + 6) * Z + gap * 3 + 3; [[0, 1], [1, 0], [1, 1], [1, 2], [2, 1]].forEach(([dy, dx]) => { g[top - 3 + dy][iX + dx - 1] = 'y'; });
    // snow dots in the green, never touching a letter
    const near = (x, y) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++){ const v = g[y + a] && g[y + a][x + b]; if (v && v !== 'g') return true; } return false; };
    for (let y = 2; y < H - 5; y++) for (let x = 0; x < W; x++) if (g[y][x] === 'g' && r() < .045 && !near(x, y)) g[y][x] = 'w';
    return g.map(row => row.join(''));
  }
  function bandGrid(n){ const rows = ['r', 'w', 'w', 'r'].map(ch => Array(n).fill(ch));
    for (let x = 0; x < n; x++){ if (x % 4 === 1) rows[1][x] = 'r'; if (x % 4 === 3) rows[2][x] = 'g'; }
    return rows.map(r => r.join('')); }

  // ---------- snow + lights: one small canvas drawn at 1/3 size and scaled up, so every flake is a chunky pixel
  const PIX = 3; let cv = null, c = null, flakes = [], last = 0, raf = 0;
  function sizeSnow(){
    if (!cv) return;
    cv.width = Math.ceil(innerWidth / PIX); cv.height = Math.ceil(innerHeight / PIX);
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, n = Math.round(Math.max(45, Math.min(170, cv.width * cv.height / 750)) * (calm ? .4 : 1));
    flakes = Array.from({ length: n }, () => newFlake(true));
  }
  function newFlake(anywhere){
    const big = Math.random() < .22;
    return { x: Math.random() * cv.width, y: anywhere ? Math.random() * cv.height : -4, v: (big ? 9 : 5) + Math.random() * (big ? 10 : 7), big, ph: Math.random() * 6.3, sw: .3 + Math.random() * .9 };
  }
  function lights(t){
    if (document.body.classList.contains('ingame') || innerWidth < 640) return;   // home screen only (phones keep the knitted trim)
    const W = cv.width, span = 34, y0 = 2;
    c.fillStyle = '#2a3a2a';
    for (let x = 0; x < W; x++){ const k = (x % span) / span; c.fillRect(x, Math.round(y0 + Math.sin(k * Math.PI) * 7), 1, 1); }
    const cols = ['#ff3b4a', '#ffd23f', '#3ee67a', '#4aa8ff', '#ff7ad9'];
    for (let x = 4, i = 0; x < W; x += 9, i++){
      const k = (x % span) / span, y = Math.round(y0 + Math.sin(k * Math.PI) * 7) + 1, on = Math.floor(t / 650 + i * .37) % 3 !== 0, col = cols[i % cols.length];
      c.fillStyle = '#556655'; c.fillRect(x, y, 2, 1);
      c.fillStyle = on ? col : '#3a2f44'; c.fillRect(x, y + 1, 2, 2); c.fillRect(x, y + 3, 2, 1);
      if (on){ c.globalAlpha = .25; c.fillRect(x - 1, y + 1, 4, 3); c.globalAlpha = 1; }
    }
  }
  function tick(t){
    raf = requestAnimationFrame(tick);
    if (document.hidden || t - last < 33) return;
    const dt = Math.min(.1, (t - (last || t)) / 1000); last = t;
    c.clearRect(0, 0, cv.width, cv.height);
    lights(t);
    const lite = window.LITE;
    flakes.forEach((f, i) => {
      if (lite && i % 2) return;
      f.y += f.v * dt; f.x += Math.sin(t / 900 + f.ph) * f.sw * dt * 6;
      if (f.y > cv.height + 3){ flakes[i] = newFlake(false); return; }
      if (f.x < -3) f.x += cv.width + 6; else if (f.x > cv.width + 3) f.x -= cv.width + 6;
      const x = Math.round(f.x), y = Math.round(f.y);
      if (f.big){ c.fillStyle = 'rgba(255,255,255,.95)'; c.fillRect(x, y, 1, 1); c.fillStyle = 'rgba(220,235,255,.75)'; c.fillRect(x - 1, y, 1, 1); c.fillRect(x + 1, y, 1, 1); c.fillRect(x, y - 1, 1, 1); c.fillRect(x, y + 1, 1, 1); }
      else { c.fillStyle = 'rgba(240,246,255,.8)'; c.fillRect(x, y, 1, 1); }
    });
  }

  // ---------- on the game canvas (pixel units)
  function sun(ctx, x0, y0, r){
    if (!XMAS.on || r < 6) return;
    // a Santa hat sitting on the top of the sun, leaning right; the word on the sun stays clear
    const bw = r * 1.15, by = y0 - r * .72, bx0 = x0 - bw * .62, bx1 = bx0 + bw, tipX = x0 + r * .78, tipY = y0 - r * 1.6;
    const inTri = (px, py) => py <= by && py >= tipY && px >= bx0 + (tipX - bx0) * (by - py) / (by - tipY) && px <= bx1 + (tipX - bx1) * (by - py) / (by - tipY);
    for (let py = Math.floor(tipY); py <= Math.ceil(by); py++) for (let px = Math.floor(Math.min(bx0, tipX)); px <= Math.ceil(Math.max(bx1, tipX)); px++){
      if (!inTri(px + .5, py + .5)) continue;
      const k = (px - bx0) / (bx1 - bx0); ctx.fillStyle = k > .7 ? REDD : (px + py) % 7 === 0 ? '#e23a48' : RED; ctx.fillRect(px, py, 1, 1);
    }
    const fh = Math.max(2, Math.round(r * .22));                         // white fur brim
    for (let py = 0; py < fh; py++) for (let px = Math.floor(bx0 - r * .06); px <= Math.ceil(bx1 + r * .06); px++){
      ctx.fillStyle = py === fh - 1 || (px * 3 + py) % 5 === 0 ? WHITED : WHITE; ctx.fillRect(px, Math.round(by) + py, 1, 1);
    }
    const pr = Math.max(1.5, r * .17);                                   // pompom
    for (let dy = -Math.ceil(pr); dy <= Math.ceil(pr); dy++) for (let dx = -Math.ceil(pr); dx <= Math.ceil(pr); dx++){
      if (dx * dx + dy * dy > pr * pr) continue; ctx.fillStyle = dx + dy > pr * .6 ? WHITED : WHITE; ctx.fillRect(Math.round(tipX) + dx, Math.round(tipY) + dy, 1, 1);
    }
  }
  function cap(ctx, x, y, r){
    if (!XMAS.on || r < 3) return;
    // an ornament cap and hanging loop, so the planets read as baubles
    const w = Math.max(2, Math.round(r * .55)), h = Math.max(1, Math.round(r * .22)), x0 = Math.round(x - w / 2), y0 = Math.round(y - r) - h + 1;
    ctx.fillStyle = '#a8761a'; ctx.fillRect(x0, y0, w, h);
    ctx.fillStyle = GOLD; ctx.fillRect(x0, y0, Math.max(1, w - 1), Math.max(1, h - (h > 1 ? 1 : 0)));
    ctx.fillStyle = '#d9a640'; const lx = Math.round(x); ctx.fillRect(lx - 1, y0 - 2, 1, 1); ctx.fillRect(lx + 1, y0 - 2, 1, 1); ctx.fillRect(lx, y0 - 3, 1, 1); ctx.fillRect(lx, y0 - 1, 1, 1);
  }

  // ---------- switching it on and off
  function apply(){
    const on = wanted(); XMAS.on = on;
    document.body.classList.toggle('xmas', on);
    const b = document.getElementById('bXmas'); if (b){ b.hidden = !(inSeason() || pref() !== 'auto'); b.classList.toggle('off', !on); b.title = on ? 'Turn the snow off' : 'Let it snow'; }
    if (on && !cv){
      if (!XMAS.logo){ XMAS.logo = knit(logoGrid(), 6, 7, 2).toDataURL(); XMAS.band = knit(bandGrid(24), 8, 8, 2).toDataURL(); }
      document.documentElement.style.setProperty('--xlogo', `url(${XMAS.logo})`);
      document.documentElement.style.setProperty('--xband', `url(${XMAS.band})`);
      cv = document.createElement('canvas'); cv.id = 'xsnow'; cv.setAttribute('aria-hidden', 'true'); document.body.appendChild(cv); c = cv.getContext('2d');
      sizeSnow(); addEventListener('resize', sizeSnow); raf = requestAnimationFrame(tick);
    } else if (!on && cv){ cancelAnimationFrame(raf); removeEventListener('resize', sizeSnow); cv.remove(); cv = null; c = null; }
  }
  function toggle(){
    const next = XMAS.on ? 'off' : 'on'; try { localStorage.setItem('orbit:xmas', JSON.stringify(next)); } catch (e){}
    apply(); if (typeof tone === 'function') [1047, 1319, 1568].forEach((f, i) => tone(f, .12, 'triangle', .04, 0, i * .07));
  }
  window.XMAS = { on: false, sun, cap, toggle, apply, inSeason: () => inSeason() || pref() !== 'auto' };
  const go = () => { const b = document.getElementById('bXmas'); if (b) b.onclick = toggle; apply(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
