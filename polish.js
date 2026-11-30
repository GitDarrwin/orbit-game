/* =====================================================================
   POLISH: the small things that make ORBIT feel alive.
   Pixel rocket cursor with a comet trail (mouse only), button sounds, screens that warp in.
   Everything here is cosmetic: if it fails, the game is untouched.
   ===================================================================== */
(function(){
  const fine = matchMedia('(pointer:fine)').matches, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const inDiscord = () => window.IN_DISCORD;

  // ---- pixel rocket cursor (drawn once, 2x pixels so it stays crisp)
  function pixCursor(rows, pal, scale = 2){
    const h = rows.length, w = rows[0].length, c = document.createElement('canvas'); c.width = w * scale; c.height = h * scale;
    const x = c.getContext('2d');
    rows.forEach((r, y) => [...r].forEach((ch, i) => { if (pal[ch]){ x.fillStyle = pal[ch]; x.fillRect(i * scale, y * scale, scale, scale); } }));
    return c.toDataURL();
  }
  // a little rocket pointing up-left: the nose is the click point
  const ROCKET = [
    'kk..........',
    'kwk.........',
    'kwwk........',
    'kwcwk.......',
    '.kccwk......',
    '..kwwwkk....',
    '...kwwrrk...',
    '....krrwwk..',
    '.....kwwok..',
    '......kooyk.',
    '.......kyyk.',
    '........kk..'];
  const PAL = { k: '#05041a', w: '#e8dff5', c: '#3ee6c4', r: '#ff5a8a', o: '#ff8c1a', y: '#ffd23f' };
  const PAL_HOT = { ...PAL, w: '#ffffff', c: '#ffd23f', r: '#ff3d2e' };   // over something clickable: brighter, gold window
  if (fine){
    const a = pixCursor(ROCKET, PAL), b = pixCursor(ROCKET, PAL_HOT);
    const st = document.createElement('style');
    st.textContent = `html,body,#stage,.ov{cursor:url(${a}) 1 1,auto}
      a,button,.btn,.icon,[role=button],.pk,.chip.click,.ovback,.tabs button,label{cursor:url(${b}) 1 1,pointer}
      input,textarea{cursor:text}`;
    document.head.appendChild(st);
  }

  // ---- comet trail behind the cursor (mouse only, never in reduced motion)
  if (fine && !calm){
    const cv = document.createElement('canvas'); cv.id = 'trail';
    Object.assign(cv.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: 95, imageRendering: 'pixelated' });
    document.body.appendChild(cv);
    const g = cv.getContext('2d'), P = 3; let W = 0, H = 0, parts = [], raf = 0, lx = null, ly = null;
    const size = () => { W = Math.ceil(innerWidth / P); H = Math.ceil(innerHeight / P); cv.width = W; cv.height = H; cv.style.width = innerWidth + 'px'; cv.style.height = innerHeight + 'px'; };
    size(); addEventListener('resize', size);
    const COLS = ['#fff3b0', '#ffd23f', '#ff8c1a', '#ff5a8a', '#9a7bff'];
    addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse') return;
      const x = e.clientX / P, y = e.clientY / P;
      if (lx !== null){ const d = Math.hypot(x - lx, y - ly); for (let i = 0; i < Math.min(3, d / 2); i++) parts.push({ x: x + 20 / P + (Math.random() - .5) * 1.5, y: y + 20 / P + (Math.random() - .5) * 1.5, l: 1, v: .03 + Math.random() * .03 }); }
      lx = x; ly = y; if (parts.length > 60) parts.splice(0, parts.length - 60);
      if (!raf) raf = requestAnimationFrame(tick);
    }, { passive: true });
    function tick(){
      g.clearRect(0, 0, W, H);
      parts.forEach(p => { p.l -= p.v; p.y += .08; if (p.l <= 0) return; g.fillStyle = COLS[Math.min(4, Math.floor((1 - p.l) * 5))]; g.fillRect(Math.round(p.x), Math.round(p.y), 1, 1); });
      parts = parts.filter(p => p.l > 0);
      raf = parts.length ? requestAnimationFrame(tick) : 0;
      if (!raf) g.clearRect(0, 0, W, H);
    }
  }

  // ---- button sounds: a soft tick on hover (mouse), a blip on press
  let lastHover = null;
  document.addEventListener('pointerover', e => {
    const b = e.target.closest && e.target.closest('.btn,.icon,.tabs button,.ovback');
    if (!b || b === lastHover || e.pointerType !== 'mouse' || b.disabled) return;
    lastHover = b; typeof tone === 'function' && tone(880, .025, 'square', .012);
  }, { passive: true });
  document.addEventListener('pointerout', e => { if (lastHover && !lastHover.contains(e.relatedTarget)) lastHover = null; }, { passive: true });
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest && e.target.closest('.btn,.icon,.ovback');
    if (b && !b.disabled && typeof tone === 'function'){ tone(330, .05, 'square', .03); tone(495, .05, 'square', .025, 0, .04); }
  }, { passive: true });

  // ---- every overlay screen warps in (re-triggered when the card's content changes)
  const card = document.getElementById('card');
  if (card && !calm){
    new MutationObserver(muts => {
      if (!muts.some(m => m.type === 'childList' && m.target === card)) return;
      card.classList.remove('warp'); void card.offsetWidth; card.classList.add('warp');
    }).observe(card, { childList: true });
  }
})();

// ---- small in-game hover tips for anything with data-tip (mouse only; replaces the browser's title popups)
(() => {
  const tip = document.createElement('div'); tip.id = 'tip'; document.body.appendChild(tip); let cur = null;
  const hide = () => { cur = null; tip.classList.remove('on'); };
  document.addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse') return;
    const t = e.target.closest && e.target.closest('[data-tip]'); if (!t || t === cur) return;
    cur = t; tip.textContent = t.dataset.tip; tip.classList.add('on');
    const r = t.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    let x = r.left + r.width / 2 - w / 2, y = r.bottom + 10;
    if (y + h > innerHeight - 6) y = r.top - h - 10;
    tip.style.left = Math.max(6, Math.min(innerWidth - w - 6, x)) + 'px'; tip.style.top = y + 'px';
  }, { passive: true });
  document.addEventListener('pointerout', e => { if (cur && !cur.contains(e.relatedTarget)) hide(); }, { passive: true });
  document.addEventListener('pointerdown', hide, { passive: true });
  addEventListener('scroll', hide, { passive: true, capture: true });
})();
