/* =====================================================================
   LOOK: customization. Your car, your boat, your planets, your avatar.
   Everything is cosmetic: nothing here changes a score.
   - Saved on this device (localStorage 'orbit:look'), no account.
   - Sent to other players as one short string (LOOK.enc) when you join a room;
     whoever receives one runs it through LOOK.dec, which only lets known values through.
   - Most things are free. Some special items unlock with milestones (LOOK.NEED).
   ===================================================================== */
const LOOK = (() => {
  // ---------- catalogs ----------
  // opt: one of a list (stored as its index, so only ever ADD to the end of a list)
  // col: a colour, '#rrggbb', or 'auto' where allowed (auto = what the game used before customization)
  // need: a milestone that unlocks the option (see NEED)
  const O = (id, nm, need) => ({ id, nm, need });
  const CAT = {
    car: {
      body:   { t: 'opt', nm: 'BODY', o: [O('gt', 'GT'), O('super', 'SUPER'), O('hyper', 'HYPER'), O('muscle', 'MUSCLE'), O('proto', 'PROTO', 'rw25')] },
      paint:  { t: 'col', nm: 'PAINT', auto: 'YOUR COLOUR' },
      acc:    { t: 'col', nm: 'ACCENT', auto: 'MATCHED' },
      finish: { t: 'opt', nm: 'FINISH', o: [O('gloss', 'GLOSS'), O('matte', 'MATTE'), O('satin', 'SATIN'), O('metal', 'METALLIC'), O('pearl', 'PEARL', 'bs7'), O('chrome', 'CHROME', 'rw10')] },
      livery: { t: 'opt', nm: 'LIVERY', o: [O('classic', 'CLASSIC'), O('none', 'PLAIN'), O('twin', 'TWIN STRIPES'), O('center', 'CENTRE STRIPE'), O('slash', 'SPEED SLASH'),
        O('twotone', 'TWO-TONE'), O('checker', 'CHECKER'), O('number', 'RACE NUMBER'), O('pin', 'PINSTRIPE'), O('fade', 'FADE'), O('camo', 'CAMO'), O('tiger', 'TIGER'),
        O('split', 'SPLIT'), O('flames', 'FLAMES', 'rw1'), O('stars', 'STARRY', 'bm1'), O('circuit', 'CIRCUIT', 'rw5')] },
      num:    { t: 'num', nm: 'NUMBER', min: 0, max: 99 },
      rims:   { t: 'opt', nm: 'RIMS', o: [O('five', '5-SPOKE'), O('mesh', 'MESH'), O('turbine', 'TURBINE'), O('split', 'SPLIT'), O('dish', 'DISH'), O('six', '6-SPOKE')] },
      rimC:   { t: 'col', nm: 'RIM COLOUR', auto: 'STOCK' },
      cal:    { t: 'col', nm: 'BRAKE CALIPERS', auto: 'STOCK' },
      glow:   { t: 'col', nm: 'UNDERGLOW', auto: 'YOUR COLOUR' },
      smoke:  { t: 'col', nm: 'TYRE SMOKE' },
      flame:  { t: 'opt', nm: 'BOOST FLAME', o: [O('fire', 'FIRE'), O('blue', 'BLUE'), O('green', 'TOXIC'), O('pink', 'PINK'), O('white', 'WHITE HOT'), O('rainbow', 'RAINBOW', 'bm10')] },
      plate:  { t: 'txt', nm: 'NUMBER PLATE', max: 7, ph: 'your name' },
    },
    boat: {
      hull:   { t: 'opt', nm: 'HULL', o: [O('offshore', 'OFFSHORE'), O('cat', 'CATAMARAN'), O('hydro', 'HYDROPLANE')] },
      paint:  { t: 'col', nm: 'PAINT', auto: 'YOUR COLOUR' },
      acc:    { t: 'col', nm: 'ACCENT', auto: 'MATCHED' },
      deck:   { t: 'col', nm: 'DECK', auto: 'MATCHED' },
      finish: { t: 'opt', nm: 'FINISH', o: [O('gloss', 'GLOSS'), O('matte', 'MATTE'), O('satin', 'SATIN'), O('metal', 'METALLIC'), O('pearl', 'PEARL', 'bs7'), O('chrome', 'CHROME', 'rw10')] },
      livery: { t: 'opt', nm: 'LIVERY', o: [O('classic', 'CLASSIC'), O('none', 'PLAIN'), O('stripes', 'STRIPES'), O('twotone', 'TWO-TONE'), O('checker', 'CHECKER'), O('number', 'RACE NUMBER'),
        O('waves', 'WAVES'), O('fade', 'FADE'), O('camo', 'CAMO'), O('flames', 'FLAMES', 'rw1'), O('stars', 'STARRY', 'bm1'), O('circuit', 'CIRCUIT', 'rw5')] },
      num:    { t: 'num', nm: 'NUMBER', min: 0, max: 99 },
      name:   { t: 'txt', nm: 'BOAT NAME', max: 9, ph: 'your name' },
      glow:   { t: 'col', nm: 'UNDERGLOW', auto: 'YOUR COLOUR' },
      wake:   { t: 'col', nm: 'WAKE + SPRAY' },
      flag:   { t: 'opt', nm: 'FLAG', o: [O('none', 'NONE'), O('checker', 'CHEQUERED'), O('star', 'STAR'), O('stripes', 'STRIPES'), O('heart', 'HEART'), O('orbit', 'ORBIT'), O('pirate', 'JOLLY ROGER', 'rw3'), O('moon', 'BLUE MOON', 'bm5')] },
      flagC:  { t: 'col', nm: 'FLAG COLOUR' },
    },
    planet: {
      color:  { t: 'col', nm: 'PARTY COLOUR', auto: 'ANY FREE ONE', bright: true },
      surface:{ t: 'opt', nm: 'SURFACE', o: [O('auto', 'MIXED'), O('bands', 'GAS BANDS'), O('cont', 'CONTINENTS'), O('craters', 'CRATERS'), O('ice', 'ICE'), O('lava', 'LAVA'),
        O('storm', 'STORM'), O('swirl', 'SWIRL'), O('zebra', 'ZEBRA'), O('crystal', 'CRYSTAL', 'pf1'), O('plasma', 'PLASMA', 'mw5')] },
      ring:   { t: 'opt', nm: 'RINGS (#2 + #3)', o: [O('classic', 'CLASSIC'), O('dotted', 'DOTTED'), O('double', 'DOUBLE'), O('thick', 'WIDE'), O('ice', 'ICE'), O('neon', 'NEON', 'bm5')] },
      ringC:  { t: 'col', nm: 'RING COLOUR', auto: 'GOLD' },
      trail:  { t: 'opt', nm: 'LAUNCH TRAIL', o: [O('spark', 'SPARKS'), O('comet', 'COMET'), O('dust', 'STARDUST'), O('bubbles', 'BUBBLES'), O('fire', 'PIXEL FIRE'), O('hearts', 'HEARTS', 'pl10'), O('rainbow', 'RAINBOW', 'bs30'), O('none', 'NONE')] },
      impact: { t: 'opt', nm: 'IMPACT', o: [O('burst', 'BURST'), O('wave', 'SHOCKWAVE'), O('nova', 'NOVA'), O('confetti', 'CONFETTI'), O('shatter', 'SHATTER'), O('fireworks', 'FIREWORKS', 'pw1')] },
    },
    av: {
      skin:   { t: 'col', nm: 'SKIN', sw: ['#f6d5b8', '#f0c8a0', '#e8b890', '#d9a07a', '#c68a62', '#b07850', '#8a5a3c', '#6e4630', '#4e3022', '#9fd4ff', '#9dff7a', '#c79bff'] },
      hair:   { t: 'opt', nm: 'HAIR', o: [O('short', 'SHORT'), O('bald', 'BALD'), O('buzz', 'BUZZ'), O('bob', 'BOB'), O('long', 'LONG'), O('bun', 'BUN'), O('pony', 'PONYTAIL'), O('afro', 'AFRO'),
        O('curly', 'CURLY'), O('mohawk', 'MOHAWK'), O('spiky', 'SPIKY'), O('side', 'SIDE PART'), O('braids', 'BRAIDS')] },
      hairC:  { t: 'col', nm: 'HAIR COLOUR', sw: ['#120a06', '#2b1a10', '#5a3416', '#8a5a2a', '#c49a5a', '#e8d090', '#a03018', '#d0d0d8', '#5a5a5a', '#ff5d8f', '#3ee6c4', '#5ab0ff', '#c79bff'] },
      eyes:   { t: 'opt', nm: 'EYES', o: [O('dot', 'DOTS'), O('wide', 'WIDE'), O('sleepy', 'SLEEPY'), O('happy', 'HAPPY'), O('wink', 'WINK'), O('shades', 'SHADES'), O('round', 'GLASSES'), O('visor', 'VISOR'), O('monocle', 'MONOCLE', 'pl25')] },
      eyeC:   { t: 'col', nm: 'EYE COLOUR', sw: ['#120806', '#3a2010', '#2a5a9a', '#2a7a4a', '#7a5a2a', '#5a5a6a', '#9a1a3a'] },
      mouth:  { t: 'opt', nm: 'MOUTH', o: [O('smile', 'SMILE'), O('flat', 'NEUTRAL'), O('grin', 'GRIN'), O('smirk', 'SMIRK'), O('o', 'SURPRISED'), O('lips', 'LIPSTICK'), O('tongue', 'CHEEKY')] },
      beard:  { t: 'opt', nm: 'FACIAL HAIR', o: [O('none', 'NONE'), O('stache', 'MOUSTACHE'), O('handle', 'HANDLEBAR'), O('goatee', 'GOATEE'), O('stubble', 'STUBBLE'), O('full', 'FULL BEARD')] },
      marks:  { t: 'opt', nm: 'FACE', o: [O('none', 'CLEAN'), O('freckles', 'FRECKLES'), O('blush', 'BLUSH'), O('scar', 'SCAR'), O('mole', 'BEAUTY MARK'), O('paint', 'WAR PAINT')] },
      hat:    { t: 'opt', nm: 'HAT', o: [O('none', 'NONE'), O('cap', 'CAP'), O('beanie', 'BEANIE'), O('fedora', 'FEDORA'), O('beret', 'BERET'), O('cowboy', 'COWBOY'), O('bucket', 'BUCKET'),
        O('phones', 'HEADPHONES'), O('band', 'HEADBAND'), O('tophat', 'TOP HAT', 'mw5'), O('crown', 'CROWN', 'lw1'), O('halo', 'HALO', 'bs14')] },
      hatC:   { t: 'col', nm: 'HAT COLOUR' },
      shirt:  { t: 'col', nm: 'SHIRT' },
      outer:  { t: 'opt', nm: 'JACKET', o: [O('none', 'NONE'), O('blazer', 'BLAZER'), O('leather', 'LEATHER'), O('hoodie', 'HOODIE'), O('vest', 'VEST'), O('track', 'TRACK TOP')] },
      outerC: { t: 'col', nm: 'JACKET COLOUR' },
      acc:    { t: 'opt', nm: 'ACCESSORY', o: [O('none', 'NONE'), O('bowtie', 'BOW TIE'), O('tie', 'TIE'), O('scarf', 'SCARF'), O('chain', 'CHAIN'), O('pearls', 'PEARLS'), O('earring', 'EARRING'), O('medal', 'MEDAL', 'pw3')] },
      accC:   { t: 'col', nm: 'ACCESSORY COLOUR' },
    },
  };
  const DEF = {
    car: { body: 'gt', paint: 'auto', acc: 'auto', finish: 'gloss', livery: 'classic', num: 7, rims: 'five', rimC: 'auto', cal: 'auto', glow: 'auto', smoke: '#9c96b4', flame: 'fire', plate: '' },
    boat: { hull: 'offshore', paint: 'auto', acc: 'auto', deck: 'auto', finish: 'gloss', livery: 'classic', num: 7, name: '', glow: 'auto', wake: '#c0f2ff', flag: 'none', flagC: '#ff5d8f' },
    planet: { color: 'auto', surface: 'auto', ring: 'classic', ringC: 'auto', trail: 'spark', impact: 'burst' },
    av: { skin: '#c68a62', hair: 'short', hairC: '#2b1a10', eyes: 'dot', eyeC: '#120806', mouth: 'smile', beard: 'none', marks: 'none', hat: 'none', hatC: '#3a2a1a',
      shirt: '#3ee6c4', outer: 'blazer', outerC: '#2a2a3a', acc: 'none', accC: '#ffd23f' },
  };
  const SECS = ['car', 'boat', 'planet', 'av'];
  // the colour swatches every colour picker starts with (plus a custom picker for anything else)
  const SWATCH = ['#ff5a36', '#ff9f43', '#ffd23f', '#ffe066', '#7dff9a', '#2ecc71', '#3ee6c4', '#7dfcff', '#5ab0ff', '#2f5bff', '#7a5cff', '#c79bff',
    '#ff5d8f', '#ff2f8f', '#c2185b', '#8a1a2a', '#f2efff', '#c9c9d6', '#8a8a9a', '#3a3a48', '#16161e', '#6b3a1c', '#c9a86a', '#1d4a3a'];

  // ---------- milestones + unlocks ----------
  // m: which counter, n: how many. Counters: played (dailies), bm (Blue Moons), bs (best streak), rw (race wins),
  // mw (Mystery Suns solved), lw (Last Call wins), pw (party game wins), pf (perfect 603 games)
  const NEED = {
    rw1: { m: 'rw', n: 1, t: 'Win a race' }, rw3: { m: 'rw', n: 3, t: 'Win 3 races' }, rw5: { m: 'rw', n: 5, t: 'Win 5 races' },
    rw10: { m: 'rw', n: 10, t: 'Win 10 races' }, rw25: { m: 'rw', n: 25, t: 'Win 25 races' },
    bm1: { m: 'bm', n: 1, t: 'Find a Blue Moon' }, bm5: { m: 'bm', n: 5, t: 'Find 5 Blue Moons' }, bm10: { m: 'bm', n: 10, t: 'Find 10 Blue Moons' },
    bs7: { m: 'bs', n: 7, t: 'Reach a 7-day streak' }, bs14: { m: 'bs', n: 14, t: 'Reach a 14-day streak' }, bs30: { m: 'bs', n: 30, t: 'Reach a 30-day streak' },
    pl10: { m: 'played', n: 10, t: 'Play 10 dailies' }, pl25: { m: 'played', n: 25, t: 'Play 25 dailies' },
    mw5: { m: 'mw', n: 5, t: 'Solve 5 Mystery Suns' }, lw1: { m: 'lw', n: 1, t: 'Win a game of Last Call' },
    pw1: { m: 'pw', n: 1, t: 'Win a party game' }, pw3: { m: 'pw', n: 3, t: 'Win 3 party games' }, pf1: { m: 'pf', n: 1, t: 'Score a perfect 603' },
  };
  const sget = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const sset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  function mile(){
    let m = sget('orbit:mile', null);
    if (!m || typeof m !== 'object'){
      // first run: give credit for what's already on this device (Mystery Suns solved, the current streak)
      m = { rw: 0, mw: 0, lw: 0, pw: 0, pf: 0, bs: 0 };
      try { for (let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if (/^orbit:m:\d+$/.test(k)){ const v = sget(k, null); if (v && v.won) m.mw++; } } } catch (e) {}
      sset('orbit:mile', m);
    }
    return m;
  }
  function counts(){
    const m = mile(), st = sget('orbit:stats', {}) || {};
    return { ...m, played: +st.played || 0, bm: +sget('orbit:bm', 0) || 0, bs: Math.max(+m.bs || 0, +st.streak || 0) };
  }
  function bump(k, n = 1){ const m = mile(); m[k] = (+m[k] || 0) + n; sset('orbit:mile', m); checkUnlocks(); }
  function best(k, v){ const m = mile(); if (v > (+m[k] || 0)){ m[k] = v; sset('orbit:mile', m); checkUnlocks(); } }
  const isOpen = need => !need || !NEED[need] || counts()[NEED[need].m] >= NEED[need].n;
  // every special item, for the unlock list and the "new unlock" toasts
  function specials(){
    const out = [];
    SECS.forEach(sec => Object.entries(CAT[sec]).forEach(([k, f]) => (f.o || []).forEach(o => { if (o.need) out.push({ sec, k, o, f }); })));
    return out;
  }
  const SEC_NM = { car: 'CAR', boat: 'BOAT', planet: 'PLANET', av: 'AVATAR' };
  function checkUnlocks(quiet){
    const seen = sget('orbit:unl', null), now = specials().filter(x => isOpen(x.o.need)).map(x => x.sec + '.' + x.k + '.' + x.o.id);
    if (!Array.isArray(seen)){ sset('orbit:unl', now); return; }          // first run: no flood of toasts for what you already had
    const fresh = now.filter(id => !seen.includes(id)); if (!fresh.length) return;
    sset('orbit:unl', [...seen, ...fresh]); sset('orbit:czNew', true);
    if (quiet) return;
    const names = fresh.map(id => { const [sec, k, oid] = id.split('.'), f = CAT[sec][k], o = f.o.find(x => x.id === oid);
      return o ? `${o.nm} ${f.nm.replace(/ \(.*\)$/, '')} · ${SEC_NM[sec]}` : ''; }).filter(Boolean);
    unlockToast(names);
  }
  function unlockToast(names){
    let el = document.getElementById('unlk'); if (!el){ el = document.createElement('div'); el.id = 'unlk'; document.body.appendChild(el); }
    el.innerHTML = `<b>UNLOCKED!</b><span>${names.slice(0, 3).map(n => String(n).replace(/[<>&]/g, '')).join('<br>')}${names.length > 3 ? `<br>+${names.length - 3} more` : ''}</span><i>see CUSTOMIZE</i>`;
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    clearTimeout(unlockToast.t); unlockToast.t = setTimeout(() => el.classList.remove('on'), 4200);
    if (typeof tone === 'function') [784, 988, 1175, 1568].forEach((f, i) => tone(f, .18, 'square', .03, 0, i * .07));
  }

  // ---------- validation ----------
  const HEX = /^#[0-9a-f]{6}$/;
  const normHex = v => { v = String(v || '').trim().toLowerCase(); if (/^#?[0-9a-f]{6}$/.test(v)) return v[0] === '#' ? v : '#' + v; if (/^#?[0-9a-f]{3}$/.test(v)){ v = v.replace('#', ''); return '#' + v.split('').map(c => c + c).join(''); } return null; };
  const cleanTxt = (v, max) => String(v || '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
  // a full, valid look from anything (missing / unknown values fall back to the defaults).
  // own=true also checks unlocks (yours only: other players' unlocks aren't ours to check)
  function clean(L, own){
    const out = {};
    SECS.forEach(sec => { const src = (L && typeof L === 'object' && L[sec]) || {}, d = DEF[sec], o = out[sec] = {};
      Object.entries(CAT[sec]).forEach(([k, f]) => {
        let v = src[k];
        if (f.t === 'opt'){ const opt = f.o.find(x => x.id === v); v = opt && (!own || isOpen(opt.need)) ? v : d[k]; }
        else if (f.t === 'col'){ v = v === 'auto' && f.auto ? 'auto' : normHex(v) || d[k]; }
        else if (f.t === 'num'){ v = Math.max(f.min, Math.min(f.max, Math.round(+v))); if (!isFinite(v)) v = d[k]; }
        else if (f.t === 'txt') v = cleanTxt(v, f.max);
        o[k] = v; });
      o.set = !!src.set; });                  // set: you've customized this part (unset parts keep the old automatic looks)
    return out;
  }
  // ---------- compact network form ----------
  // 'L1' + per section: a flags char, then each field in catalog order. opt = 1 base-36 char, col = '_' (auto) or 6 hex,
  // num = 2 digits, txt = length (base 36) + text. New fields only ever go on the end of a section.
  function enc(L){
    L = clean(L || get());
    let s = 'L1';
    SECS.forEach(sec => { const o = L[sec]; s += o.set ? '1' : '0';
      Object.entries(CAT[sec]).forEach(([k, f]) => { const v = o[k];
        if (f.t === 'opt') s += Math.max(0, f.o.findIndex(x => x.id === v)).toString(36);
        else if (f.t === 'col') s += v === 'auto' ? '_' : v.slice(1);
        else if (f.t === 'num') s += String(v).padStart(2, '0');
        else if (f.t === 'txt') s += v.length.toString(36) + v; }); s += '.'; });
    return s;
  }
  function dec(str){
    const L = {};
    try {
      str = String(str || ''); if (str.slice(0, 2) !== 'L1' || str.length > 600) return clean({});
      let i = 2; const take = n => { const v = str.slice(i, i + n); i += n; if (v.length < n) throw 0; return v; };
      for (const sec of SECS){
        const o = L[sec] = {}; if (i >= str.length) break;
        o.set = take(1) === '1';
        for (const [k, f] of Object.entries(CAT[sec])){
          if (str[i] === '.') break;          // an older sender: the rest keeps its defaults
          if (f.t === 'opt'){ const n = parseInt(take(1), 36); o[k] = f.o[n] ? f.o[n].id : undefined; }
          else if (f.t === 'col'){ if (str[i] === '_'){ i++; o[k] = 'auto'; } else o[k] = '#' + take(6); }
          else if (f.t === 'num') o[k] = +take(2);
          else if (f.t === 'txt'){ const n = parseInt(take(1), 36); o[k] = take(Math.min(n, 12)); }
        }
        while (i < str.length && str[i] !== '.') i++;   // skip fields from a newer version we don't know yet
        i++;
      }
    } catch (e) {}
    return clean(L);
  }

  // ---------- yours ----------
  let cur = null;
  function get(){ if (!cur) cur = clean(sget('orbit:look', {}), true); return cur; }
  function save(L){ cur = clean(L, true); sset('orbit:look', cur); return cur; }
  const part = sec => get()[sec];

  // ---------- colours ----------
  const rgbOf = h => { h = normHex(h) || '#000000'; return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); };
  const hexOf = (r, g, b) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  function hsl2hex(h, s, l){ h = ((h % 360) + 360) % 360 / 360; const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    return hexOf(f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255); }
  function hex2hsl(hex){ const [r, g, b] = rgbOf(hex).map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0;
    if (mx !== mn){ const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
    return [h, s, l]; }
  const colDist = (a, b) => { const A = rgbOf(a), B = rgbOf(b), rm = (A[0] + B[0]) / 2; return Math.sqrt((2 + rm / 256) * (A[0] - B[0]) ** 2 + 4 * (A[1] - B[1]) ** 2 + (2 + (255 - rm) / 256) * (A[2] - B[2]) ** 2); };
  // a colour that has to read as a name on the dark background (party colour): lifted if it's too dark or too grey
  function bright(hex){ let [h, s, l] = hex2hsl(hex); return hsl2hex(h, Math.max(s, .45), Math.max(.55, Math.min(.85, l))); }

  // ---------- random looks (race bots, the dice button) ----------
  function rnd(seed){ let a = seed >>> 0 || 1; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function randomPart(sec, R = Math.random, keepAuto){
    const o = {};
    Object.entries(CAT[sec]).forEach(([k, f]) => {
      if (f.t === 'opt'){ const free = f.o.filter(x => !x.need); o[k] = free[Math.floor(R() * free.length)].id; }
      else if (f.t === 'col') o[k] = keepAuto && f.auto && (k === 'paint' || k === 'glow' || k === 'color') ? 'auto' : (f.sw || SWATCH)[Math.floor(R() * (f.sw || SWATCH).length)];
      else if (f.t === 'num') o[k] = Math.floor(R() * 100);
      else o[k] = DEF[sec][k];
    });
    if (sec === 'av' && R() < .35) o.beard = 'none';
    if (sec === 'av' && R() < .5) o.hat = 'none';
    o.set = true; return o;
  }
  // race bots: same look every time for the same bot name, in its own colour
  function botLook(name){ const R = rnd([...String(name)].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 11));
    return clean({ car: randomPart('car', R, true), boat: randomPart('boat', R, true) }); }

  return { CAT, DEF, SECS, SWATCH, NEED, SEC_NM, get, save, part, clean, enc, dec, counts, bump, best, isOpen, specials, checkUnlocks, unlockToast,
    normHex, cleanTxt, rgbOf, hexOf, hsl2hex, hex2hsl, colDist, bright, rnd, randomPart, botLook, sget, sset };
})();

// =====================================================================
// AVATAR PORTRAIT: a 32x32 pixel bust drawn from an avatar look (lobbies, scoreboards, the customize screen)
// =====================================================================
LOOK.portrait = (() => {
  const cache = new Map();
  const sh = (hex, f) => { const [r, g, b] = LOOK.rgbOf(hex); const m = v => f > 1 ? v + (255 - v) * (f - 1) : v * f; return LOOK.hexOf(m(r), m(g), m(b)); };
  function draw(av, size){
    const N = 32, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
    const px = (x, y, col) => { if (x < 0 || y < 0 || x >= N || y >= N) return; g.fillStyle = col; g.fillRect(x | 0, y | 0, 1, 1); };
    const rect = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    const ell = (cx, cy, rx, ry, col, test) => { for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++){
      const d = ((x + .5 - cx) / rx) ** 2 + ((y + .5 - cy) / ry) ** 2; if (d <= 1 && (!test || test(x, y))) px(x, y, typeof col === 'function' ? col(x, y) : col); } };
    const sk = av.skin, skD = sh(sk, .78), skL = sh(sk, 1.1), hc = av.hairC, hD = sh(hc, .7), hL = sh(hc, 1.3);
    const oc = av.outerC, oD = sh(oc, .75), sc = av.shirt, sD = sh(sc, .78), ac = av.accC, hat = av.hatC, haD = sh(hat, .72), haL = sh(hat, 1.25);
    const inHead = (x, y) => ((x + .5 - 16) / 7.2) ** 2 + ((y + .5 - 13.5) / 8.2) ** 2 <= 1;
    // ---- hair behind the head
    const back = { bob: () => ell(16, 13, 9.4, 9.2, hD, (x, y) => y < 22), long: () => { ell(16, 13, 9.2, 9, hD); rect(7, 13, 18, 13, hD); },
      afro: () => ell(16, 10.5, 11.5, 10.5, (x, y) => (x * 7 + y * 3) % 5 ? hc : hD), pony: () => { rect(22, 9, 4, 4, hD); rect(23, 12, 3, 13, hD); rect(24, 24, 2, 3, hD); },
      braids: () => { [7, 23].forEach(x => { for (let y = 12; y < 28; y++) px(x + (y % 3 === 0 ? 1 : 0), y, y % 3 ? hD : hc), px(x + 1, y, hD); rect(x, 27, 3, 1, ac); }); } }[av.hair];
    if (back) back();
    if (av.outer === 'hoodie') ell(16, 22, 10, 5, oD, (x, y) => y < 25);
    // ---- torso
    for (let y = 23; y < N; y++){ const hw = Math.min(13, 7 + (y - 23) * 1.4), x0 = Math.round(16 - hw), x1 = Math.round(16 + hw);
      for (let x = x0; x < x1; x++) px(x, y, x > 20 ? sD : sc); }
    const sides = (col, colD, open) => { for (let y = 23; y < N; y++){ const hw = Math.min(13, 7 + (y - 23) * 1.4), x0 = Math.round(16 - hw), x1 = Math.round(16 + hw), gap = open ? Math.max(1, 3 - (y - 23) * .35) : 0;
      for (let x = x0; x < x1; x++) if (Math.abs(x + .5 - 16) > gap) px(x, y, x > 20 ? colD : col); } };
    if (av.outer === 'blazer'){ sides(oc, oD, true); for (let y = 23; y < 28; y++){ px(16 - 3 + (y - 23) * .5, y, oD); px(15 + 3 - (y - 23) * .5, y, oD); } }
    else if (av.outer === 'leather'){ sides(oc, oD, true); px(12, 25, sh(oc, 1.5)); px(11, 27, sh(oc, 1.5)); px(21, 26, sh(oc, 1.4)); for (let y = 24; y < N; y++) px(13, y, '#c9c9d6'); }
    else if (av.outer === 'hoodie'){ sides(oc, oD, false); px(14, 25, '#f4f2ff'); px(14, 26, '#f4f2ff'); px(18, 25, '#f4f2ff'); px(18, 26, '#f4f2ff'); rect(12, 28, 9, 3, oD); }
    else if (av.outer === 'vest'){ for (let y = 24; y < N; y++){ const hw = Math.min(10, 5 + (y - 24) * 1.2); for (let x = Math.round(16 - hw); x < Math.round(16 + hw); x++) if (Math.abs(x + .5 - 16) > 2) px(x, y, x > 20 ? oD : oc); } }
    else if (av.outer === 'track'){ sides(oc, oD, false); let pl = null;
      for (let y = 24; y < N; y++){ const hw = Math.min(13, 7 + (y - 23) * 1.4), xl = Math.round(16 - hw) + 2, xr = Math.round(16 + hw) - 3;
        for (let x = Math.min(xl, pl ?? xl); x <= Math.max(xl, pl ?? xl); x++){ px(x, y, '#f4f2ff'); px(31 - x, y, '#f4f2ff'); } pl = xl; px(16, y, '#c9c9d6'); } }
    // collar
    if (av.outer !== 'hoodie' && av.outer !== 'track'){ px(14, 23, sh(sc, 1.25)); px(13, 23, sh(sc, 1.25)); px(18, 23, sh(sc, 1.25)); px(19, 23, sh(sc, 1.25)); }
    // ---- neck, ears, head
    rect(13, 19, 6, 5, skD);
    px(8, 13, skD); px(8, 14, skD); px(8, 15, skD); px(24, 13, skD); px(24, 14, skD); px(24, 15, skD);
    ell(16, 13.5, 7.2, 8.2, (x, y) => x >= 20 || y >= 19 ? skD : x <= 11 && y <= 11 ? skL : sk);
    // ---- face
    const eyeY = 13, eL = 12, eR = 18, ec = av.eyeC, ink = '#120806';
    const dotEye = (x) => { rect(x, eyeY, 2, 2, ec); px(x, eyeY, sh(ec, 1.8)); };
    const arcEye = (x) => { px(x, eyeY + 1, ink); px(x + 1, eyeY, ink); px(x + 2, eyeY + 1, ink); };
    // brows
    if (av.eyes !== 'shades' && av.eyes !== 'visor') { rect(eL, eyeY - 2, 3, 1, av.hair === 'bald' ? skD : hD); rect(eR, eyeY - 2, 3, 1, av.hair === 'bald' ? skD : hD); }
    switch (av.eyes){
      case 'wide': [eL, eR].forEach(x => { rect(x, eyeY - 1, 3, 3, '#f4f2ff'); rect(x + 1, eyeY, 2, 2, ec); }); break;
      case 'sleepy': [eL, eR].forEach(x => { rect(x, eyeY + 1, 3, 1, ink); rect(x, eyeY, 3, 1, skD); }); break;
      case 'happy': arcEye(eL); arcEye(eR); break;
      case 'wink': dotEye(eL); rect(eR, eyeY + 1, 3, 1, ink); break;
      case 'shades': rect(10, eyeY - 1, 12, 1, '#101014'); rect(10, eyeY, 5, 3, '#101014'); rect(17, eyeY, 5, 3, '#101014'); px(11, eyeY, '#7dfcff'); px(18, eyeY, '#7dfcff'); break;
      case 'round': dotEye(eL + 1); dotEye(eR); [eL - .5, eR - 1.5].forEach(x => { for (let a = 0; a < 6.28; a += .5) px(x + 2 + Math.cos(a) * 2.6, eyeY + 1 + Math.sin(a) * 2.4, '#2a2a34'); }); rect(15, eyeY, 2, 1, '#2a2a34'); break;
      case 'visor': rect(9, eyeY - 1, 15, 3, ac); rect(9, eyeY - 1, 15, 1, sh(ac, 1.5)); break;
      case 'monocle': dotEye(eL); dotEye(eR); for (let a = 0; a < 6.28; a += .45) px(eR + 1 + Math.cos(a) * 2.6, eyeY + 1 + Math.sin(a) * 2.6, '#ffd23f'); for (let y = eyeY + 4; y < 21; y++) px(eR + 3, y, '#c9a86a'); break;
      default: dotEye(eL); dotEye(eR);
    }
    // marks
    if (av.marks === 'freckles') [[11, 16], [12, 17], [13, 16], [19, 16], [20, 17], [21, 16]].forEach(([x, y]) => px(x, y, skD));
    else if (av.marks === 'blush'){ rect(10, 16, 3, 1, '#ff8fae'); rect(20, 16, 3, 1, '#ff8fae'); }
    else if (av.marks === 'scar'){ for (let k = 0; k < 6; k++) px(20 + (k > 3 ? 1 : 0), 9 + k * 1.3, '#a04838'); }
    else if (av.marks === 'mole') px(19, 18, '#4a2418');
    else if (av.marks === 'paint'){ rect(10, 16, 4, 1, ac); rect(19, 16, 4, 1, ac); rect(10, 17, 3, 1, sh(ac, .7)); rect(20, 17, 3, 1, sh(ac, .7)); }
    // facial hair (under the mouth)
    const bc = hc;
    if (av.beard === 'full'){ ell(16, 17.5, 7.4, 5.2, (x, y) => (x + y) % 3 ? bc : hD, (x, y) => y >= 16 && inHead(x, y)); rect(10, 14, 1, 4, bc); rect(22, 14, 1, 4, bc); }
    else if (av.beard === 'goatee'){ rect(15, 19, 3, 3, bc); px(16, 22, hD); }
    else if (av.beard === 'stubble'){ for (let y = 16; y < 22; y++) for (let x = 10; x < 23; x++) if (inHead(x, y) && (x * 3 + y * 5) % 4 === 0) px(x, y, sh(skD, .82)); }
    if (av.beard === 'stache' || av.beard === 'handle' || av.beard === 'full'){ rect(13, 16, 7, 1, bc); rect(14, 17, 5, 0, bc); if (av.beard === 'handle'){ px(12, 17, bc); px(12, 18, bc); px(20, 17, bc); px(20, 18, bc); } }
    // mouth
    const mc = '#5a1a10', my = 18;
    switch (av.mouth){
      case 'flat': rect(14, my, 5, 1, mc); break;
      case 'grin': rect(13, my - 1, 7, 2, '#f4f2ff'); rect(13, my + 1, 7, 1, mc); px(12, my - 1, mc); px(20, my - 1, mc); break;
      case 'smirk': rect(14, my, 4, 1, mc); px(18, my - 1, mc); break;
      case 'o': rect(15, my - 1, 2, 2, mc); break;
      case 'lips': rect(14, my - 1, 5, 1, '#c2185b'); rect(14, my, 5, 1, '#9a1040'); break;
      case 'tongue': px(13, my - 1, mc); rect(14, my, 5, 1, mc); px(19, my - 1, mc); px(16, my + 1, '#ff5d8f'); px(17, my + 1, '#ff5d8f'); break;
      default: px(13, my - 1, mc); rect(14, my, 5, 1, mc); px(19, my - 1, mc);
    }
    // ---- hair on top
    const cap = (y1, col) => ell(16, 13.5, 7.6, 8.6, col || ((x, y) => y < 7 && x < 15 ? hL : x > 19 ? hD : hc), (x, y) => y <= y1);
    switch (av.hair){
      case 'bald': px(12, 7, sh(sk, 1.3)); px(13, 6, sh(sk, 1.3)); break;
      case 'buzz': cap(8, (x, y) => (x + y) % 2 ? hc : hD); break;
      case 'short': cap(8); rect(9, 9, 2, 4, hc); rect(22, 9, 2, 4, hD); break;
      case 'bob': cap(9); rect(8, 9, 3, 10, hc); rect(21, 9, 3, 10, hD); break;
      case 'long': cap(9); rect(8, 9, 2, 14, hc); rect(22, 9, 2, 14, hD); break;
      case 'bun': cap(8); ell(16, 3.5, 3.4, 3, (x, y) => x < 16 ? hL : hc); break;
      case 'pony': cap(8); rect(9, 9, 2, 3, hc); break;
      case 'afro': cap(9, (x, y) => (x * 7 + y * 3) % 5 ? hc : hD); break;
      case 'curly': cap(8); [[9, 9], [11, 6], [14, 5], [18, 5], [21, 6], [23, 9], [8, 12], [24, 12]].forEach(([x, y]) => ell(x, y, 1.8, 1.8, (xx, yy) => (xx + yy) % 2 ? hc : hL)); break;
      case 'mohawk': rect(9, 8, 2, 5, sh(sk, .7)); rect(22, 8, 2, 5, sh(sk, .7)); for (let y = 0; y < 9; y++) rect(14 + (y < 3 ? 1 : 0), y, y < 3 ? 3 : 4, 1, y < 4 ? hL : hc); break;
      case 'spiky': cap(8); [[10, 4], [13, 2], [16, 1], [19, 2], [22, 4]].forEach(([x, y]) => { for (let k = 0; k < 4; k++) rect(x - Math.floor((3 - k) / 2), y + k, 1 + (3 - k > 0 ? 1 : 0), 1, k < 1 ? hL : hc); }); break;
      case 'side': cap(8); for (let k = 0; k < 6; k++) rect(10 + k, 8 + Math.floor(k / 2), 1, 2, hc); rect(18, 5, 1, 3, hD); break;
      case 'braids': cap(8); break;
    }
    // ---- hats
    switch (av.hat){
      case 'cap': ell(16, 8, 8, 5.2, (x, y) => x < 14 ? haL : x > 20 ? haD : hat, (x, y) => y <= 9); rect(4, 8, 12, 2, haD); rect(4, 8, 12, 1, hat); px(16, 3, haD); break;
      case 'beanie': ell(16, 8.5, 8.2, 6, (x, y) => (x % 2) ? hat : haD, (x, y) => y <= 9); rect(8, 8, 17, 2, haL); ell(16, 2.5, 2, 2, haL); break;
      case 'fedora': rect(11, 2, 10, 6, hat); rect(11, 2, 10, 1, haL); rect(11, 6, 10, 1, '#101014'); rect(5, 8, 22, 1, haD); rect(7, 7, 18, 1, hat); break;
      case 'beret': ell(15, 6, 9, 3.4, (x, y) => x < 14 ? haL : hat, (x, y) => y <= 8); px(14, 2, haD); break;
      case 'cowboy': rect(11, 1, 10, 7, hat); rect(15, 1, 2, 2, haD); rect(11, 5, 10, 1, '#5a3416'); rect(3, 8, 26, 1, haD); rect(3, 7, 3, 1, hat); rect(26, 7, 3, 1, hat); rect(6, 8, 20, 1, hat); break;
      case 'bucket': rect(10, 3, 12, 5, hat); rect(10, 3, 12, 1, haL); rect(7, 8, 18, 2, haD); break;
      case 'phones': for (let a = 3.3; a < 6.2; a += .12) px(16 + Math.cos(a) * 9, 13 + Math.sin(a) * 10, hat); rect(6, 11, 3, 6, haD); rect(23, 11, 3, 6, haD); rect(6, 12, 1, 4, haL); break;
      case 'band': rect(9, 8, 15, 2, hat); rect(9, 8, 15, 1, haL); px(24, 9, haD); px(25, 10, haD); break;
      case 'tophat': rect(10, 0, 12, 7, '#101014'); rect(10, 5, 12, 2, hat); rect(6, 7, 20, 2, '#1c1c24'); px(11, 1, '#3a3a48'); break;
      case 'crown': rect(10, 3, 12, 5, '#ffd23f'); [10, 13, 16, 19, 21].forEach(x => rect(x, 1, 1, 2, '#ffd23f')); rect(10, 6, 12, 1, '#c9a86a'); px(13, 5, '#ff2f8f'); px(16, 4, '#5ab0ff'); px(19, 5, '#7dff9a'); break;
      case 'halo': for (let a = 0; a < 6.28; a += .2) px(16 + Math.cos(a) * 7, 2 + Math.sin(a) * 1.6, a % 1 > .5 ? '#fff3b0' : '#ffd23f'); break;
    }
    // ---- accessory
    switch (av.acc){
      case 'bowtie': rect(13, 22, 3, 3, ac); rect(17, 22, 3, 3, ac); rect(15, 23, 3, 1, sh(ac, .7)); break;
      case 'tie': rect(15, 22, 3, 2, sh(ac, .8)); for (let y = 24; y < N; y++) rect(15, y, 3, 1, ac); break;
      case 'scarf': rect(11, 21, 11, 3, ac); rect(11, 21, 11, 1, sh(ac, 1.3)); rect(18, 24, 3, 6, sh(ac, .8)); break;
      case 'chain': for (let k = 0; k <= 8; k++) px(12 + k, 23 + (4 - Math.abs(k - 4)) * .8, k % 2 ? '#c9a86a' : '#ffd23f'); rect(15, 27, 3, 2, '#ffd23f'); break;
      case 'pearls': for (let k = 0; k <= 8; k++) px(12 + k, 23 + (4 - Math.abs(k - 4)) * .6, '#f4f2ff'); break;
      case 'earring': px(8, 16, ac); px(8, 17, sh(ac, 1.3)); px(24, 16, ac); px(24, 17, sh(ac, 1.3)); break;
      case 'medal': for (let y = 23; y < 27; y++){ px(14 + (y - 23) * .5, y, '#2f5bff'); px(18 - (y - 23) * .5, y, '#ff5d8f'); } ell(16, 28.5, 2.4, 2.4, '#ffd23f'); px(15, 28, '#fff3b0'); break;
    }
    // 1px ink outline round the whole figure
    const img = g.getImageData(0, 0, N, N), d = img.data, out = new Uint8ClampedArray(d);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++){ const o = (y * N + x) * 4; if (d[o + 3]) continue;
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => { const X = x + a, Y = y + b; return X >= 0 && Y >= 0 && X < N && Y < N && d[(Y * N + X) * 4 + 3]; })){ out[o] = 5; out[o + 1] = 4; out[o + 2] = 26; out[o + 3] = 255; } }
    g.putImageData(new ImageData(out, N, N), 0, 0);
    return c;
  }
  // a data URL for an avatar (cached); av can be a look's .av part or a whole look
  return (av) => { av = av && av.av ? av.av : av; if (!av) av = LOOK.DEF.av; const key = JSON.stringify(av);
    if (!cache.has(key)){ if (cache.size > 80) cache.clear(); try { cache.set(key, draw(av).toDataURL()); } catch (e){ return ''; } }
    return cache.get(key); };
})();
// the 32x32 canvas itself (for the bigger preview)
// an avatar look -> the format the Last Call 3D patrons are built from (lastcall3d.js lcPerson)
LOOK.av3d = av => { av = av || LOOK.DEF.av; const h = c => parseInt(String(c).slice(1), 16);
  return { v2: true, skin: h(av.skin), shirt: h(av.shirt), jacket: av.outer === 'none' ? null : h(av.outerC), outer: av.outer, hat: av.hat, hatC: h(av.hatC), hairC: h(av.hairC), hair: av.hair,
    eyes: av.eyes, mouth: av.mouth, beard: av.beard, marks: av.marks, acc: av.acc, accC: h(av.accC), hex: { skin: av.skin, hair: av.hairC, eye: av.eyeC, acc: av.accC } }; };
// first run on this device: note what's already unlocked, quietly (so the first real unlock gets its moment, and nothing floods)
try { LOOK.checkUnlocks(true); } catch (e) {}
