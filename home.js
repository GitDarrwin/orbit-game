/* =====================================================================
   HOME (wide screens): the menu is a solar system. Today's sun in the middle with PLAY under it,
   and the other modes are planets in orbit: Mystery Sun, Race, Party, Last Call.
   Phones keep the classic menu card (app.js intro()).
   Smooth by design: the background (stars, rings, glow) is drawn once at 1/4 resolution;
   each frame only copies it and a few pre-drawn planet sprites.
   ===================================================================== */
const HOME = { on: false, raf: 0, t0: 0, L: 4 };
const homeWide = () => innerWidth >= 1000 && innerHeight >= 600;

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
    [[-.6, r + 4, r * .28, '#ffd23f'], [2.4, r + 5, r * .3, '#c79bff'], [1.2, r + 4.5, r * .24, '#ff5a36']].forEach(([a, d, mr, c]) => scSphere(x, m + Math.cos(a) * d, m + Math.sin(a) * d * .8, Math.max(1.4, mr), c));
  } else {
    scSphere(x, m, m, r, '#c2185b');
    x.fillStyle = '#ff8fae'; for (let k = 0; k < r * 2; k++) x.fillRect(Math.round(m - r + k), Math.round(m + Math.sin(k * .9) * .8), 1, 1);
  }
  return c;
}
function homeLayout(){
  const L = HOME.L, lw = Math.ceil(innerWidth / L), lh = Math.ceil(innerHeight / L), cv = document.getElementById('homeCv');
  cv.width = lw; cv.height = lh;
  const sr = Math.max(16, Math.min(30, Math.min(lw, lh * 1.6) * .065)), cx = lw / 2, cy = lh * .42;
  const rin = [sr * 3.8, sr * 1.08], rout = [sr * 5.5, sr * 1.75];
  // the background, once: deep space, sparse stars, the two orbit rings, the sun's glow
  const bg = document.createElement('canvas'); bg.width = lw; bg.height = lh; const g = bg.getContext('2d');
  const img = g.createImageData(lw, lh), A = scHex('#0b0826'), B2 = scHex('#04031a');
  for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++){ const t = Math.min(1, Math.hypot(x - cx, (y - cy) * 1.3) / Math.max(lw, lh) * 1.6), o = (y * lw + x) * 4;
    img.data[o] = A[0] + (B2[0] - A[0]) * t; img.data[o + 1] = A[1] + (B2[1] - A[1]) * t; img.data[o + 2] = A[2] + (B2[2] - A[2]) * t; img.data[o + 3] = 255; }
  g.putImageData(img, 0, 0);
  const R = scRand(17);
  for (let i = 0; i < lw * lh / 140; i++){ g.fillStyle = R() > .85 ? '#a9a2d8' : '#3d3770'; g.fillRect(Math.floor(R() * lw), Math.floor(R() * lh), 1, 1); }
  [rin, rout].forEach(([rx, ry]) => { g.fillStyle = '#2c2660'; const n = Math.floor(rx * 6); for (let i = 0; i < n; i += 2){ const a = i / n * Math.PI * 2; g.fillRect(Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry), 1, 1); } });
  scGlow(g, cx, cy, sr * 2.2, '#7a2a08', .45); scGlow(g, cx, cy, sr * 1.55, '#ff8c1a', .45);
  const sun = document.createElement('canvas'); sun.width = sun.height = Math.ceil(sr * 2 + 4); scSphere(sun.getContext('2d'), sr + 2, sr + 2, sr, '#ffd23f', { sun: true });
  const P = [
    { k: 'mystery', ring: rout, a: 192 * Math.PI / 180, sp: .007, r: sr * .38 },
    { k: 'race', ring: rin, a: -28 * Math.PI / 180, sp: .011, r: sr * .3 },
    { k: 'party', ring: rin, a: 152 * Math.PI / 180, sp: .011, r: sr * .32 },
    { k: 'lastcall', ring: rout, a: 16 * Math.PI / 180, sp: .007, r: sr * .3 }];
  P.forEach(p => { p.spr = homeSprite(p.k, p.r); const el = document.getElementById('hp-' + p.k);
    if (el){ el.style.setProperty('--ph', Math.round(p.r * 2 * L + 6) + 'px'); el.style.setProperty('--pw', Math.round(p.r * 2.4 * L) + 'px'); } });
  Object.assign(HOME, { lw, lh, sr, cx, cy, bg, sun, P });
  const s = document.getElementById('hSun'), word = s.dataset.w || '?', d = sr * 2 * L * .78;
  s.style.left = cx * L + 'px'; s.style.top = cy * L + 'px';
  s.style.fontSize = Math.round(word === '?' ? Math.min(44, sr * L * .5) : Math.min(28, d / (word.length * 1.05))) + 'px';
  const gl = document.getElementById('hGlow'); gl.style.left = cx * L + 'px'; gl.style.top = cy * L + 'px'; gl.style.width = gl.style.height = sr * L * 4.6 + 'px';
  document.getElementById('hCenter').style.top = (cy + rout[1] + 10) * L + 'px';
}
function homeFrame(t){
  if (!HOME.on) return;
  HOME.raf = requestAnimationFrame(homeFrame);
  if (t - (HOME.last || 0) < 33) return; HOME.last = t;                 // 30 fps is plenty for a slow orbit
  const { lw, lh, cx, cy, bg, sun, P, sr, L } = HOME, x = document.getElementById('homeCv').getContext('2d'), sec = (t - HOME.t0) / 1000;
  x.drawImage(bg, 0, 0);
  const pos = P.map(p => { const a = p.a + sec * p.sp; return { p, x: cx + Math.cos(a) * p.ring[0], y: cy + Math.sin(a) * p.ring[1], back: Math.sin(a) < 0 }; });
  const draw = q => x.drawImage(q.p.spr, Math.round(q.x - q.p.spr.width / 2), Math.round(q.y - q.p.spr.height / 2));
  pos.filter(q => q.back).forEach(draw);
  x.drawImage(sun, Math.round(cx - sun.width / 2), Math.round(cy - sun.height / 2));
  pos.filter(q => !q.back).forEach(draw);
  pos.forEach(q => { const el = document.getElementById('hp-' + q.p.k); if (el) el.style.transform = `translate(${Math.round(q.x * L)}px,${Math.round((q.y - q.p.r) * L - 3)}px)`; });
}

// returns true when it drew the home screen (wide screens), false to fall back to the classic menu
function homeIntro({ n, done, st, ch }){
  if (!homeWide()) { hideHome(); return false; }
  closeOv();
  let el = document.getElementById('home');
  if (!el){ el = document.createElement('div'); el.id = 'home'; document.body.appendChild(el);
    addEventListener('resize', () => { if (!HOME.on) return; if (!homeWide()) { hideHome(); intro(); } else homeLayout(); }); }
  const word = done && G === null && DATA.days ? dailyWord(n).toUpperCase() : null;
  const mysDone = store.get('orbit:m:' + n, null), streak = st.streak && (st.last === n || st.last === n - 1) ? st.streak : 0, bm = store.get('orbit:bm', 0) || 0;
  const pl = (k, name, sub, color, extra = '') => `<a class="hplanet" id="hp-${k}" href="#" style="--c:${color}"><b>${name}${extra}</b><span>${sub}</span></a>`;
  el.innerHTML = `<canvas id="homeCv"></canvas>
    <div id="hGlow" class="hglow" aria-hidden="true"></div>
    <div id="hSun" class="hsun" data-w="${word ? esc(word) : '?'}">${word ? esc(word) : '?'}</div>
    <div class="hword">ORBIT</div>
    <div class="htop">
      ${streak ? `<div class="hpill" title="Day streak"><img src="${ICONS.fire}" alt="">${streak} DAY${streak > 1 ? 'S' : ''}</div>` : ''}
      ${bm ? `<div class="hpill moon" title="Blue Moons found"><img src="${BM_ICON()}" alt="">${bm}</div>` : ''}
      <button class="icon" id="hMute" aria-label="Sound">${ic(muted ? 'noteOff' : 'note')}</button><button class="icon" id="hHelp" aria-label="How to play">?</button>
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
      ${window.IN_DISCORD ? `<span id="dcLine">${window.DISCORD && DISCORD.line ? esc(DISCORD.line()) : 'Signing in to Discord…'}</span>` : `<a href="privacy.html">Privacy</a><a href="terms.html">Terms</a>`}
    </nav>`;
  document.body.classList.add('home'); HOME.on = true; HOME.t0 = performance.now(); HOME.last = 0;
  homeLayout(); cancelAnimationFrame(HOME.raf); HOME.raf = requestAnimationFrame(homeFrame);
  const go = (id, fn) => { const b = document.getElementById(id); if (b) b.onclick = e => { e.preventDefault(); fn(); }; };
  go('hp-mystery', () => startMystery());
  go('hp-race', () => typeof startSoloRace === 'function' ? startSoloRace(store.get('orbit:pack', 'all')) : picker());
  go('hp-party', () => partyMenu());
  go('hp-lastcall', () => lastCall('', intro));
  go('hMute', () => { $('#bMute').click(); document.getElementById('hMute').innerHTML = ic(muted ? 'noteOff' : 'note'); });
  go('hHelp', help); go('hHow', help);
  return true;
}
