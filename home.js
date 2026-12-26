/* =====================================================================
   HOME (wide screens): the menu is a solar system. Today's sun in the middle with PLAY under it,
   and the other modes are planets in orbit: Mystery Sun, Race, Party, Last Call.
   Phones keep the classic menu card (app.js intro()).
   Smooth by design: the background (stars, rings, glow) is drawn once at 1/4 resolution;
   each frame only copies it and a few pre-drawn planet sprites.
   ===================================================================== */
const HOME = { on: false, raf: 0, t0: 0, L: 4 };
const homeWide = () => innerWidth >= 780 && innerHeight >= 440;   // PC browsers and the Discord desktop activity window (often ~880x500 at 150% Windows scaling); phones get the classic menu
// the window grew while the classic menu was up (e.g. the Discord activity panel started small, or was popped out): switch to the solar-system home
addEventListener('resize', () => { clearTimeout(HOME.growT); HOME.growT = setTimeout(() => {
  if (!HOME.on && homeWide() && !window.RACE_ON && document.querySelector('#ov.on #bExtras') && typeof intro === 'function') intro(); }, 300); });

function hideHome(){ if (!HOME.on) return; HOME.on = false; document.body.classList.remove('home'); cancelAnimationFrame(HOME.raf); HOME.raf = 0; }

// small pixel helpers on top of share.js (scSphere, scGlow, scB, scShade)
function homeSprite(kind, r){
  const pad = Math.ceil(r * 2.4) + 4, c = document.createElement('canvas'); c.width = c.height = pad * 2; const x = c.getContext('2d'), m = pad;
  if (kind === 'mystery'){
    for (let k = 0; k < 40; k++){ const a = k / 40 * Math.PI * 2;
      for (let d = r + 1; d < r + 2 + (k * 7 % 3); d++){ x.fillStyle = d > r + 1.5 ? '#ff8c1a' : '#ffd23f'; x.fillRect(Math.round(m + Math.cos(a) * d), Math.round(m + Math.sin(a) * d), 1, 1); } }
    scSphere(x, m, m, r, '#141036');
    x.fillStyle = 'rgba(5,4,26,.55)'; x.beginPath(); x.arc(m, m, r - .5, 0, Math.PI * 2); x.fill();
  } else if (kind === 'race'){
    const ring = front => { x.fillStyle = '#ff8fae'; for (let a = 0; a < Math.PI * 2; a += .02){ const px = m + Math.cos(a) * r * 2, py = m + Math.sin(a) * r * .45 - Math.cos(a) * r * .3; if ((Math.sin(a) > 0) === front) x.fillRect(Math.round(px), Math.round(py), 1, 1); } };
    ring(false); scSphere(x, m, m, r, '#ff5a8a'); ring(true);
  } else if (kind === 'party'){
    scSphere(x, m, m, r, '#3ee6c4');
  } else {
    scSphere(x, m, m, r, '#c2185b');
    x.fillStyle = '#ff8fae'; for (let k = 0; k < r * 2; k++) x.fillRect(Math.round(m - r + k), Math.round(m + Math.sin(k * .9) * .8), 1, 1);
  }
  return c;
}
function homeLayout(){
  const L = HOME.L, lw = Math.ceil(innerWidth / L), lh = Math.ceil(innerHeight / L), cv = document.getElementById('homeCv');
  cv.width = lw; cv.height = lh;
  const sr = Math.max(innerWidth < 900 ? 12 : 16, Math.min(30, Math.min(lw, lh * 1.6) * .065)), cx = lw / 2, cy = lh * .42;   // (a smaller sun in small windows)
  // on shorter screens the sun shrinks but the labels don't, so stretch the outer ring sideways into the spare width
  const rox = Math.min(Math.max(sr * 5.5, Math.min(lw * .39, sr * 7.5)), (innerWidth / 2 - 72) / L);   // ...but never so wide a label falls off the edge
  const rin = [sr * 3.8, sr * 1.08], rout = [rox, sr * 1.75];
  // the background, once: deep space, sparse stars, the two orbit rings, the sun's glow
  const bg = document.createElement('canvas'); bg.width = lw; bg.height = lh; const g = bg.getContext('2d');
  const img = g.createImageData(lw, lh), A = scHex('#0b0826'), B2 = scHex('#04031a');
  for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++){ const t = Math.min(1, Math.hypot(x - cx, (y - cy) * 1.3) / Math.max(lw, lh) * 1.6), o = (y * lw + x) * 4;
    img.data[o] = A[0] + (B2[0] - A[0]) * t; img.data[o + 1] = A[1] + (B2[1] - A[1]) * t; img.data[o + 2] = A[2] + (B2[2] - A[2]) * t; img.data[o + 3] = 255; }
  g.putImageData(img, 0, 0);
  const R = scRand(17), stars = [];
  for (let i = 0; i < lw * lh / 140; i++) stars.push({ x: R() * lw, y: R() * lh, b: R(), ph: R() * 6.28, sp: .6 + R() * 2.2, z: R() < .7 ? 1 : 2.5 });
  [rin, rout].forEach(([rx, ry]) => { g.fillStyle = '#2c2660'; const n = Math.floor(rx * 6); for (let i = 0; i < n; i += 2){ const a = i / n * Math.PI * 2; g.fillRect(Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry), 1, 1); } });
  scGlow(g, cx, cy, sr * 2.2, '#7a2a08', .45); scGlow(g, cx, cy, sr * 1.55, '#ff8c1a', .45);
  const sun = document.createElement('canvas'); sun.width = sun.height = Math.ceil(sr * 2 + 4); scSphere(sun.getContext('2d'), sr + 2, sr + 2, sr, '#ffd23f', { sun: true });
  const P = [
    // each planet glides back and forth in its own stretch of its ring (amp degrees either side), so labels never collide
    { k: 'mystery', ring: rout, a: 192, amp: 15, sp: .45, ph: 0, r: sr * .38 },
    { k: 'race', ring: rin, a: -30, amp: 14, sp: .38, ph: 1.7, r: sr * .3 },
    { k: 'party', ring: rin, a: 152, amp: 12, sp: .52, ph: 3.1, r: sr * .32 },
    { k: 'lastcall', ring: rout, a: 15, amp: 13, sp: .41, ph: 4.4, r: sr * .3 }];
  const moons = [['#ffd23f', .28, 4, 1.1], ['#c79bff', .3, 5.2, -.8], ['#ff5a36', .24, 4.6, 1.6]].map(([c, f, d, sp]) => {
    const r = Math.max(1.4, sr * .32 * f), cv = document.createElement('canvas'); cv.width = cv.height = Math.ceil(r * 2 + 3); scSphere(cv.getContext('2d'), r + 1.5, r + 1.5, r, c); return { cv, d: sr * .32 + d, sp, a: R() * 6 }; });
  P.forEach(p => { p.spr = homeSprite(p.k, p.r); const el = document.getElementById('hp-' + p.k);
    if (el){ el.style.setProperty('--ph', Math.round(p.r * 2 * L + 6) + 'px'); el.style.setProperty('--pw', Math.round(p.r * 2.4 * L) + 'px'); } });
  Object.assign(HOME, { lw, lh, sr, cx, cy, bg, sun, P, stars, moons, shoot: null, nextShoot: 2 });
  const s = document.getElementById('hSun'), word = s.dataset.w || '?', d = sr * 2 * L * .78;
  s.style.left = cx * L + 'px'; s.style.top = cy * L + 'px';
  s.style.fontSize = Math.round(word === '?' ? Math.min(44, sr * L * .5) : Math.min(28, d / (word.length * 1.05))) + 'px';
  const gl = document.getElementById('hGlow'); gl.style.left = cx * L + 'px'; gl.style.top = cy * L + 'px'; gl.style.width = gl.style.height = sr * L * 4.6 + 'px';
  document.getElementById('hCenter').style.top = (cy + rout[1] + 10) * L + 'px';
  document.getElementById('home').classList.toggle('hsmall', innerWidth < 1180);
  document.getElementById('home').classList.toggle('htiny', innerWidth < 960 || innerHeight < 560);
}
function homeFrame(t){
  if (!HOME.on) return;
  HOME.raf = requestAnimationFrame(homeFrame);
  const { lw, lh, cx, cy, bg, sun, P, sr, L, stars, moons } = HOME, x = document.getElementById('homeCv').getContext('2d'), sec = (t - HOME.t0) / 1000;
  const px = (X, Y, c) => { x.fillStyle = c; x.fillRect(Math.round(X), Math.round(Y), 1, 1); };
  x.drawImage(bg, 0, 0);
  // stars: twinkle, and drift a little with the mouse (near ones more)
  const mx = HOME.mx || 0, my = HOME.my || 0;
  stars.forEach(s => { const tw = .5 + .5 * Math.sin(sec * s.sp + s.ph), X = s.x - mx * s.z * 2, Y = s.y - my * s.z * 1.4;
    px(X, Y, s.b > .85 ? (tw > .55 ? '#fff3b0' : '#a9a2d8') : tw > .7 ? '#7d76b8' : '#3d3770');
    if (s.b > .97 && tw > .85){ x.fillStyle = '#5c5590'; x.fillRect(Math.round(X) - 1, Math.round(Y), 3, 1); x.fillRect(Math.round(X), Math.round(Y) - 1, 1, 3); } });
  // a shooting star every few seconds
  // a shooting star every few seconds: it enters from the top edge, streaks across, and fades out (never just blinks off)
  if (!HOME.shoot && !HOME.calm && sec > HOME.nextShoot){ HOME.shoot = { x: lw * (.35 + Math.random() * .6), y: -2, t: sec, dur: 1.6 + Math.random() * .8, dist: lh * (.45 + Math.random() * .3) }; HOME.nextShoot = sec + 4 + Math.random() * 6; }
  if (HOME.shoot){ const S = HOME.shoot, k = (sec - S.t) / S.dur;
    if (k >= 1) HOME.shoot = null;
    else { const ease = 1 - Math.pow(1 - k, 2), head = ease * S.dist, fade = k < .65 ? 1 : 1 - (k - .65) / .35;
      x.globalAlpha = Math.max(0, fade);
      for (let i = 0; i < 16; i++){ const f = head - i * 1.4; if (f < 0) continue;
        px(S.x - f * 1.2, S.y + f * .55, i < 2 ? '#ffffff' : i < 5 ? '#fff3b0' : i < 9 ? '#ffd23f' : '#5c5590'); }
      x.globalAlpha = 1; } }
  const calm = HOME.calm ?? (HOME.calm = matchMedia('(prefers-reduced-motion: reduce)').matches);
  const ak = innerWidth < 940 ? .3 : innerWidth < 980 ? .45 : 1;          // narrow windows (e.g. the Discord activity panel): smaller swings so labels stay apart
  const pos = P.map(p => { const a = (p.a + p.amp * ak * Math.sin(sec * p.sp * (calm ? .25 : 1) + p.ph)) * Math.PI / 180; return { p, x: cx + Math.cos(a) * p.ring[0], y: cy + Math.sin(a) * p.ring[1], back: Math.sin(a) < 0 }; });
  const draw = q => {
    if (q.p.k === HOME.hover){ const r = q.p.r + 4 + Math.sin(sec * 6) * .8; for (let i = 0; i < 28; i += 2){ const a = i / 28 * 6.28 + sec; px(q.x + Math.cos(a) * r, q.y + Math.sin(a) * r, '#fff3b0'); } }
    x.drawImage(q.p.spr, Math.round(q.x - q.p.spr.width / 2), Math.round(q.y - q.p.spr.height / 2));
    if (window.XMAS && XMAS.on && !q.p.ringed) XMAS.cap(x, q.x, q.y, q.p.r);
    if (q.p.k === 'party') moons.forEach(m => { const a = m.a + sec * m.sp; x.drawImage(m.cv, Math.round(q.x + Math.cos(a) * m.d - m.cv.width / 2), Math.round(q.y + Math.sin(a) * m.d * .7 - m.cv.height / 2)); });
    if (q.p.k === 'mystery') for (let i = 0; i < 5; i++){ const a = Math.random() * 6.28, d = q.p.r + 1.5 + Math.random() * 2.5; px(q.x + Math.cos(a) * d, q.y + Math.sin(a) * d, Math.random() < .5 ? '#ffd23f' : '#ff8c1a'); }
  };
  pos.filter(q => q.back).forEach(draw);
  // the sun's rays turn slowly and flicker
  for (let k = 0; k < 18; k++){ const a = k / 18 * 6.28 + sec * .12, len = sr * (k % 2 ? .32 : .55) * (.8 + .25 * Math.sin(sec * 3 + k * 1.7));
    for (let d = sr + 2; d < sr + 2 + len; d += 2) px(cx + Math.cos(a) * d, cy + Math.sin(a) * d, d < sr + len * .5 ? '#ffd23f' : '#ff8c1a'); }
  x.drawImage(sun, Math.round(cx - sun.width / 2), Math.round(cy - sun.height / 2));
  if (window.XMAS && XMAS.on) XMAS.sun(x, cx, cy, sr);   // seasonal: Santa hat
  pos.filter(q => !q.back).forEach(draw);
  pos.forEach(q => { const el = document.getElementById('hp-' + q.p.k); if (el) el.style.transform = `translate(${Math.round(q.x * L)}px,${Math.round((q.y - q.p.r) * L - 3)}px)`; });
}

// returns true when it drew the home screen (wide screens), false to fall back to the classic menu
function homeIntro({ n, done, st, ch }){
  if (!homeWide()) { hideHome(); return false; }
  closeOv(); const card = document.getElementById('card'); if (card) card.innerHTML = '';   // no stale menu buttons left behind it
  let el = document.getElementById('home');
  if (!el){ el = document.createElement('div'); el.id = 'home'; document.body.appendChild(el);
    addEventListener('resize', () => { if (!HOME.on) return; if (!homeWide()) { hideHome(); intro(); } else homeLayout(); });
    addEventListener('pointermove', e => { if (!HOME.on) return; HOME.mx = (e.clientX / innerWidth - .5) * 2; HOME.my = (e.clientY / innerHeight - .5) * 2; }, { passive: true });
    el.addEventListener('pointerover', e => { const a = e.target.closest && e.target.closest('.hplanet'); HOME.hover = a ? a.id.slice(3) : null; });
    el.addEventListener('pointerleave', () => HOME.hover = null); }
  const word = done && G === null && DATA.days ? dailyWord(n).toUpperCase() : null;
  const mysDone = store.get('orbit:m:' + n, null), streak = st.streak && (st.last === n || st.last === n - 1) ? st.streak : 0, bm = store.get('orbit:bm', 0) || 0;
  const pl = (k, name, sub, color, extra = '') => `<a class="hplanet" id="hp-${k}" href="#" style="--c:${color}"><b>${name}${extra}</b><span>${sub}</span></a>`;
  el.innerHTML = `<canvas id="homeCv"></canvas>
    <div id="hGlow" class="hglow" aria-hidden="true"></div>
    <div id="hSun" class="hsun" data-w="${word ? esc(word) : '?'}">${word ? esc(word) : '?'}</div>
    <div class="hword">ORBIT</div>
    <div class="htop">
      ${streak ? `<div class="hpill" data-tip="${streak}-day streak. Play the daily every day to keep it going." aria-label="${streak} day streak"><img src="${ICONS.fire}" alt="">${streak} DAY${streak > 1 ? 'S' : ''}</div>` : ''}
      ${bm ? `<div class="hpill moon" data-tip="${bm} Blue Moon${bm > 1 ? 's' : ''}: the times you found the #1 closest word." aria-label="${bm} Blue Moons"><img src="${BM_ICON()}" alt="">${bm}</div>` : ''}
      <button class="hpill hcz czbtn" id="hCz" data-tip="Your car, boat, planets and avatar">CUSTOMIZE${typeof czDot === 'function' ? czDot() : ''}</button>
      ${window.XMAS && XMAS.inSeason() ? `<button class="icon${XMAS.on ? "" : " off"}" id="hXmas" aria-label="Snow" title="Snow on / off">${document.getElementById('bXmas') ? document.getElementById('bXmas').innerHTML : '*'}</button>` : ''}<button class="icon" id="hMute" aria-label="Sound">${ic(muted ? 'noteOff' : 'note')}</button><button class="icon" id="hHelp" aria-label="How to play">?</button>
    </div>
    ${pl('mystery', 'MYSTERY SUN', mysDone ? 'see your result' : 'guess the hidden word', '#e3cfff')}
    ${pl('race', 'RACE', 'every word is a boost', '#ffb3cb')}
    ${pl('party', 'PARTY', 'live with friends', '#a6fff0')}
    ${pl('lastcall', 'LAST CALL', 'the bluffing bar', '#ffb3cb', '<i class="hnew">NEW!</i>')}
    <div class="hcenter" id="hCenter">
      ${ch ? `<div class="hch">${ic('swords')} <b>${esc(ch.n || 'A friend')}</b> scored <b style="color:var(--amber)">${ch.t}</b>. Same word. Beat it?</div>` : ''}
      <div class="hday">${done ? `DAILY #${n} · ${done.total} PTS` : `DAILY #${n}`}</div>
      <div class="hbtns">
        ${ch ? `<button class="btn pink" id="bCh">ACCEPT CHALLENGE</button>` : ''}
        <button class="btn" id="bDaily">${done ? 'SEE RESULTS' : 'PLAY'}</button>
        <button class="btn hghost" id="bUnl">UNLIMITED</button>
      </div>
      <div class="hline">${done ? `New word in <span id="cd">${untilMidnight()}</span>. Unlimited: any category, any time.` : '8 launches. Get as close to the sun as you can.'}</div>
    </div>
    <nav class="hnav">
      <a href="#" id="hHow">How to play</a><a href="/how-to-play/" target="_blank" rel="noopener">Guide</a>
      ${window.IN_DISCORD ? `<span id="dcLine">${window.DISCORD && DISCORD.line ? esc(DISCORD.line()) : 'Signing in to Discord…'}</span>` : `<a href="${RATE_URL}" target="_blank" rel="noopener" class="hrate" onclick="store.set('orbit:rated', true)">★ Rate ORBIT</a><a href="${KOFI_URL}" target="_blank" rel="noopener" class="hkofi">☕ Support</a><a href="privacy.html">Privacy</a><a href="terms.html">Terms</a>`}
    </nav>`;
  document.body.classList.add('home'); HOME.on = true; HOME.t0 = performance.now(); HOME.last = 0;
  homeLayout(); cancelAnimationFrame(HOME.raf); HOME.raf = requestAnimationFrame(homeFrame);
  const go = (id, fn) => { const b = document.getElementById(id); if (b) b.onclick = e => { e.preventDefault(); fn(); }; };
  go('hp-mystery', () => startMystery());
  go('hp-race', () => typeof startSoloRace === 'function' ? startSoloRace('all') : picker());   // the quick race on the home screen is always Everything (a category you once picked under PLAY stays there)
  go('hp-party', () => partyMenu());
  go('hp-lastcall', () => lastCall('', intro));
  go('hMute', () => { $('#bMute').click(); document.getElementById('hMute').innerHTML = ic(muted ? 'noteOff' : 'note'); });
  go('hHelp', help); go('hHow', help);
  go('hXmas', () => { XMAS.toggle(); const b = document.getElementById('hXmas'); if (b) b.classList.toggle('off', !XMAS.on); });
  go('hCz', () => customize());
  return true;
}
