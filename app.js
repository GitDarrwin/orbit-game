/* =====================================================================
   ORBIT: word data is loaded from /data (built by tools/build_words.py)
     data/days.json         daily order of core words
     data/vocab.txt         every real word a player may guess
     data/aliases.json      variant -> main word (fireman -> firefighter)
     data/words/<core>.json {"w": core, "top": [closest, 2nd closest, ...]}
   ===================================================================== */
const DATA = { days: null, vocab: null, aliases: {}, cache: new Map() };
const CURVE_MAX = 20000;
const sOf = rank => Math.max(1, 100 * (1 - Math.log(rank) / Math.log(CURVE_MAX)));
const FAR_S = 5;
async function loadBase(){
  const [days, vocab, aliases, packs] = await Promise.all([
    fetch('data/days.json').then(r => r.json()),
    fetch('data/vocab.txt').then(r => r.text()),
    fetch('data/aliases.json').then(r => r.json()).catch(() => ({})),
    fetch('data/packs.json').then(r => r.json()).catch(() => null)
  ]);
  DATA.packs = packs || { all: { name: 'Everything', cores: days } };
  DATA.days = days; DATA.vocab = new Set(vocab.split('\n')); DATA.aliases = aliases;
}
async function loadWord(core){
  if (DATA.cache.has(core)) return DATA.cache.get(core);
  const j = await fetch(`data/words/${encodeURIComponent(core)}.json`).then(r => { if (!r.ok) throw new Error('missing'); return r.json(); });
  const W = { w: j.w, core: norm(j.w), entries: [], byKey: new Map() };
  j.top.forEach((name, i) => { const key = norm(name); if (W.byKey.has(key)) return;
    // singular and plural are one word: if "movie" is already on the list, "movies" lower down just points to it
    const dup = formsOf(name).find(k => W.byKey.has(k)); if (dup){ W.byKey.set(key, W.byKey.get(dup)); return; }
    const e = {name, key, rank: i+1, s: sOf(i+1)}; W.entries.push(e); W.byKey.set(key, e); });
  // a distinctive word from a name on the list counts too ("prime" for "amazon prime", "squid" for "squid game"),
  // a little further out than the full name. Only for words that aren't on the list themselves.
  W.entries.forEach(e => { if (e.rank > 1500 || !e.name.includes(' ')) return;
    e.name.split(' ').forEach(part => { const k = norm(part); if (k.length < 4 || NAME_PART_SKIP.has(k) || k === W.core || W.byKey.has(k)) return;
      const r = Math.min(4999, e.rank * 3); W.byKey.set(k, { name: part, key: k, rank: r, s: sOf(r), of: e.name }); }); });
  DATA.cache.set(core, W);
  return W;
}

/* ---------------- helpers ---------------- */
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cap = s => s.replace(/\b\w/g, c => c.toUpperCase());
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function norm(s){
  s = s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').trim().replace(/^(the|a|an)\s+/,'').replace(/[^a-z0-9]/g,'');
  if (s.length > 4 && s.endsWith('ies')) s = s.slice(0,-3)+'y';
  else if (s.length > 4 && s.endsWith('ves')) s = s.slice(0,-3)+'f';
  else if (s.length > 3 && s.endsWith('s') && !s.endsWith('ss') && !s.endsWith('us')) s = s.slice(0,-1);
  return s;
}
// other spellings of the same word's number: movies -> movie, boxes -> box, knives -> knife, and the plural of a singular
function formsOf(raw){
  const c = raw.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').trim().replace(/^(the|a|an)\s+/,'').replace(/[^a-z0-9]/g,'');
  const out = new Set([norm(c)]);
  if (c.length > 4 && c.endsWith('ies')) out.add(norm(c.slice(0, -1)));            // movies -> movie (cities -> city is norm's own)
  if (c.length > 4 && /(s|x|z|ch|sh|o)es$/.test(c)) out.add(norm(c.slice(0, -2)));   // boxes -> box, potatoes -> potato (not modes -> mod)
  if (c.length > 4 && c.endsWith('ves')){ out.add(norm(c.slice(0, -3) + 'fe')); out.add(norm(c.slice(0, -1))); }   // knives -> knife, waves -> wave
  if (!/s$/.test(c)){ out.add(norm(c + 's')); if (/(x|z|ch|sh|o)$/.test(c)) out.add(norm(c + 'es')); }   // movie -> "movies", potato -> "potatoes" on the list
  return [...out].filter(Boolean);
}
// parts of names that are too generic to stand in for the whole name ("game" from "squid game")
const NAME_PART_SKIP = new Set(['game','show','thing','house','city','world','time','life','night','park','street','island','house','star','king','queen','line','land','team','club','band','book','movie','film','song','story','party','music','water','fire','black','white','great','little','super','first','new','old','big','real','last','along']);
function lev(a,b){const m=a.length,n=b.length;let p=Array.from({length:n+1},(_,i)=>i);for(let i=1;i<=m;i++){const c=[i];for(let j=1;j<=n;j++)c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));p=c}return p[n]}
function find(W, input){
  const raw = input.trim().toLowerCase().replace(/\s+/g, ' ');
  const tryKey = k => { if (!k) return null;
    if (W.byKey.has(k)) return W.byKey.get(k);                 // a real word on this list always counts as itself
    const ka = DATA.aliases[k] ? norm(DATA.aliases[k]) : null; // otherwise British/slang variants map to the main word
    if (ka && W.byKey.has(ka)) return W.byKey.get(ka);
    if (DATA.vocab.has(k)) return {name: k, key: k, rank: null, s: FAR_S, far: true};
    if (ka && DATA.vocab.has(ka)) return {name: ka, key: ka, rank: null, s: FAR_S, far: true};
    return null; };
  // singular/plural: whichever form is on the list (the closer one if both are)
  const byForm = str => { let best = null; for (const k of formsOf(str)){ const x = W.byKey.get(k); if (x && (!best || x.rank < best.rank)) best = x; } return best; };
  // exact (also "ice cream" -> "icecream"), then the last word of a phrase ("hot chocolate" -> chocolate)
  let e = byForm(raw) || tryKey(norm(raw));
  if (!e && raw.includes(' ')){ const parts = raw.split(' ');
    // "xbox game pass" -> "game pass", then "pass"
    if (parts.length > 2){ e = tryKey(norm(parts.slice(-2).join(''))); if (e && e.far) e = null; }
    // "ceylon tea" for tea: the last word is the core word itself, so score the word before it
    const last = norm(parts[parts.length - 1]);
    if (!e && last === W.core && parts.length <= 3){ e = tryKey(norm(parts[parts.length - 2])); if (e && e.far) e = null; }
    if (!e){ e = tryKey(last); if (e && e.far) e = {...e, name: raw}; } }
  if (e) return e;
  // typo tolerance against the ranked list
  const n = norm(raw); let best = null, bd = 99;
  for (const ent of W.entries){ const k = ent.key, tol = k.length>=8 ? 2 : k.length>=5 ? 1 : 0; if (!tol || Math.abs(k.length-n.length) > tol) continue; const d = lev(k,n); if (d<=tol && d<bd){ bd=d; best=ent; if (d===1 && ent.rank < 500) break; } }
  return best;
}
const rankTxt = e => e.rank ? '#' + e.rank.toLocaleString() : '#5000+';
// "THE 10 CLOSEST WORDS" block for result screens; words someone found get a tick
function closestBlock(W, gotKeys, n = 10){
  if (!W || !W.entries) return '';
  return `<div class="sec">THE ${n} CLOSEST WORDS</div>
    <div class="miss">${W.entries.slice(0, n).map(e => `<span class="chip ${gotKeys.has(e.key) ? 'got' : ''}">${gotKeys.has(e.key) ? ic('check') : ''}${esc(cap(e.name))}</span>`).join('')}</div>`;
}
const ptsOf = s => Math.max(1, Math.round(s*s/100));
// the best score you can actually get: the top N words on the list (8 launches → 603). Not N×100: only one word is #1.
const bestPossible = (n = maxG()) => { let t = 0; for (let r = 1; r <= n; r++) t += ptsOf(sOf(r)); return t; };
const bestRank = gs => Math.min(...gs.map(g => g.rank || 1e9)) % 1e9 || 0;   // closest word's rank, 0 if none landed
const TIER = s => s>=76 ? {ic:'fire',  em:'🔥', c:'#ff5a36', nm:'CORE'}
               : s>=58 ? {ic:'pClose',em:'🟠', c:'#ffb627', nm:'CLOSE'}
               : s>=39 ? {ic:'pWarm', em:'🟡', c:'#ffe066', nm:'WARM'}
               :         {ic:'pFar',  em:'🔵', c:'#5ab0ff', nm:'FAR'};
// a guess's tier, but the #1 closest word shows as a Blue Moon (not in Mystery Sun, where #1 is the sun itself)
const MOON_T = {ic:'bmoonIc', em:'🌕', c:'#9fd4ff', nm:'BLUE MOON'};
const SUN_T = {ic:'sun', em:'☀️', c:'#ffd23f', nm:'THE SUN'};
const TIERG = g => g.hit && G && G.sun ? SUN_T : g.rank === 1 && !g.hit && !(G && G.mode === 'mystery') ? MOON_T : TIER(g.s);
// anonymous play counter: a random device id and which mode started, nothing else. Fire and forget, never waited on.
function track(m){ try {
  const now = Date.now(); track.last = track.last || {}; if (now - (track.last[m] || 0) < 20000) return; track.last[m] = now;
  let id = localStorage.getItem('orbit:sid'); if (!id){ id = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()) + now).replace(/[^a-z0-9]/g, '').slice(0, 20); localStorage.setItem('orbit:sid', id); }
  const src = window.IN_DISCORD ? 'discord' : (matchMedia('(display-mode: standalone)').matches || navigator.standalone) ? 'app' : 'web';
  if (/^(localhost|127\.)/.test(location.hostname) || location.hash === '#localtest') return;
  const body = JSON.stringify({ id, m, src }), url = (window.IN_DISCORD ? '/.proxy' : '') + '/api/hit';
  if (!(navigator.sendBeacon && navigator.sendBeacon(url, body))) fetch(url, { method: 'POST', body, keepalive: true }).catch(() => {});
} catch (e) {} }
// "still here" ping for the live player count on the private stats page: about once a minute, only while the game is on screen
function beat(){ try {
  const now = Date.now(); if (document.visibilityState !== 'visible' || now - (beat.last || 0) < 50000) return; beat.last = now;
  if (/^(localhost|127\.)/.test(location.hostname) || location.hash === '#localtest') return;
  const id = localStorage.getItem('orbit:sid'); if (!id) return;                     // set by track() on the first play
  const w = window.RACE_ON ? (RACE.solo ? 'race' : 'partyrace') : (typeof LC !== 'undefined' && LC.on) ? 'lastcall' : (typeof Party !== 'undefined' && Party.net) ? (Party.st && Party.st.settings && Party.st.settings.mode === 'sun' ? 'sunswap' : 'party') : G && G.mode ? G.mode : 'menu';
  const src = window.IN_DISCORD ? 'discord' : (matchMedia('(display-mode: standalone)').matches || navigator.standalone) ? 'app' : 'web';
  const body = JSON.stringify({ id, w, src }), url = (window.IN_DISCORD ? '/.proxy' : '') + '/api/beat';
  if (!(navigator.sendBeacon && navigator.sendBeacon(url, body))) fetch(url, { method: 'POST', body, keepalive: true }).catch(() => {});
} catch (e) {} }
setInterval(beat, 15000); document.addEventListener('visibilitychange', beat); setTimeout(beat, 3000);
const store = { get(k,d){ try{ const v=localStorage.getItem(k); return v?JSON.parse(v):d }catch(e){ return d } }, set(k,v){ try{ localStorage.setItem(k,JSON.stringify(v)) }catch(e){} } };
const EPOCH = Date.UTC(2026,10,25);
const dayNum = () => Math.floor((Date.now()-EPOCH)/864e5) + 1;
const dailyWord = n => DATA.days[(n-1) % DATA.days.length];
function untilMidnight(){ const ms = 864e5 - ((Date.now()-EPOCH) % 864e5); const h=Math.floor(ms/36e5), m=Math.floor(ms%36e5/6e4), s=Math.floor(ms%6e4/1e3); return [h,m,s].map(x=>String(x).padStart(2,'0')).join(':'); }
function toast(m){ const t=$('#toast'); t.textContent=m; t.style.display='block'; clearTimeout(toast.t); toast.t=setTimeout(()=>t.style.display='none',1800); }
const b64e = o => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const b64d = s => { try { s=s.replace(/-/g,'+').replace(/_/g,'/'); return JSON.parse(decodeURIComponent(escape(atob(s)))); } catch(e){ return null; } };
// links people share always point at the real site (inside Discord, location is Discord's proxy address)
// invite + challenge links: play-orbit.fun/party/ABCD etc. unfurl as a picture in chats (netlify/functions/share-link.mjs)
const shareLink = (kind, v) => /^(localhost|127\.)/.test(location.hostname) || LOCAL_TEST ? baseURL() + '?' + { party: 'room', bar: 'lc', c: 'c' }[kind] + '=' + v + (LOCAL_TEST ? '#localtest' : '') : 'https://play-orbit.fun/' + kind + '/' + v;
const baseURL = () => window.IN_DISCORD || /discordsays\.com$/.test(location.hostname) ? 'https://play-orbit.fun/' : location.href.split('#')[0].split('?')[0];
const shade = (hex, f) => { const n=parseInt(hex.slice(1),16); const r=n>>16&255,g=n>>8&255,b=n&255; const m=v=>Math.max(0,Math.min(255,Math.round(f>1?v+(255-v)*(f-1):v*f))); return '#'+((1<<24)|(m(r)<<16)|(m(g)<<8)|m(b)).toString(16).slice(1); };
const rgba = (hex, a) => { const n=parseInt(hex.slice(1),16); return `rgba(${n>>16&255},${n>>8&255},${n&255},${a})`; };
const BAYER = [0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5].map(v => v/16 - .5);
const bayer = (x,y) => BAYER[((y&3)<<2)|(x&3)];

/* =====================================================================
   Pixel icons (replace emoji in the UI)
   ===================================================================== */
const INK = '#05041a';
const ICON_DEF = {
  fire:{p:{r:'#ff3d2e',o:'#ff8c1a',y:'#ffd23f',w:'#fff3b0'}, g:[
    "....r.....","....rr....","...rrr..r.","..rrorr.r.","..roorrrr.",".rrooorrr.",".rroyyorrr","rrooyyyorr","rroyywyyor","rroywwwyor",".rooywyyor","..rooyoor."]},
  rocket:{p:{w:'#e8e6ff',b:'#5ab0ff',r:'#ff5a36',o:'#ffb627',y:'#ffe066'}, g:[
    "....w....","...wbw...","..wwbww..","..wwwww..","..wwbww..","..wwwww..",".rwwwwwr.","rr.www.rr","r...o...r","...oyo...","....y...."]},
  swords:{p:{w:'#ffffff',s:'#a9b4d8',g:'#ffb627',h:'#8a4b1a'}, g:[
    "ww.......ww","wsw.....wsw",".wsw...wsw.","..wsw.wsw..","...wswsw...","....wsw....","...wswsw...",".g.ws.sw.g.","..gg...gg..",".hgg...ggh.","hh.......hh"]},
  trophy:{p:{o:'#ffb627',y:'#ffe066',w:'#fff8d8',d:'#8a5a00'}, g:[
    ".oooooooo.","ooywyyyyoo","o.oyyyyo.o","o.oyyyyo.o",".ooyyyyoo.","...oyyo...","....oo....","....oo....","..oooooo..","..dddddd.."]},
  skull:{p:{w:'#f2efff',k:INK}, g:[
    "..wwwww..",".wwwwwww.","wwwwwwwww","wkkwwwkkw","wkkwwwkkw","wwwwkwwww",".wwwwwww.","..wkwkw..","..wwwww.."]},
  check:{p:{g:'#3ee6c4'}, g:[
    "........g",".......gg","g.....gg.","gg...gg..",".gg.gg...","..ggg....","...g....."]},
  note:{p:{n:'#fff3d6'}, g:[
    "..nnnnnn","..nnnnnn","..n....n","..n....n",".nn...nn","nnn..nnn","nnn..nnn"]},
  noteOff:{p:{n:'#5b54a0',x:'#ff5d8f'}, g:[
    "x.nnnnnn",".xnnnnnn","..x....n","..nx...n",".nn.x.nn","nnn..xnn","nnn..nxn"]},
  share:{p:{c:INK,w:INK}, g:[
    "c.......c",".c..w..c.","c..www..c",".c.www.c.","....w....","....w....","...www...","..w.w.w..",".w..w..w."]},
  play:{p:{p:INK}, g:["pp.....","pppp...","pppppp.","ppppppp","pppppp.","pppp...","pp....."]},
  inf:{p:{i:INK}, g:[".ii...ii.","i..i.i..i","i...i...i","i..i.i..i",".ii...ii."]},
  star:{p:{y:'#ffe066',o:'#ffb627'}, g:[
    "....y....","....y....","...yyy...","yyyyyyyyy",".yyyyyyy.","..yyoyy..","..yy.yy..",".yy...yy.",".y.....y."]},
  starInk:{p:{y:INK}, g:[
    "....y....","....y....","...yyy...","yyyyyyyyy",".yyyyyyy.","..yyyyy..","..yy.yy..",".yy...yy.",".y.....y."]},
  swordsInk:{p:{w:INK,s:INK,g:INK,h:INK}, g:[
    "ww.......ww","wsw.....wsw",".wsw...wsw.","..wsw.wsw..","...wswsw...","....wsw....","...wswsw...",".g.ws.sw.g.","..gg...gg..",".hgg...ggh.","hh.......hh"]}
};
const ICONS = {};
function gridIcon(d){ const h=d.g.length, w=d.g[0].length, c=document.createElement('canvas'); c.width=w; c.height=h; const x=c.getContext('2d');
  d.g.forEach((row,y) => [...row].forEach((ch,i) => { if (ch !== '.'){ x.fillStyle = d.p[ch]; x.fillRect(i,y,1,1); } })); return c.toDataURL(); }
function sphereIcon(col, opt={}){
  const N = opt.ringed ? 13 : 9, Hh = 9, c = document.createElement('canvas'); c.width=N; c.height=Hh; const x = c.getContext('2d');
  const cxp = (N-1)/2, cyp = 4, r = 4.2, L = [-.55,-.6,.58];
  const pal = opt.sun ? ['#c2410c','#ff8c1a','#ffb627','#ffd23f','#fff3b0'] : [shade(col,.5),shade(col,.78),col,shade(col,1.3),shade(col,1.65)];
  if (opt.ringed){ x.fillStyle='#fff3b0'; for (let i=0;i<N;i++){ const yy = Math.round(cyp + (i-cxp)*0.28); x.fillRect(i,yy,1,1); } }
  for (let y=0;y<Hh;y++) for (let i=0;i<N;i++){ const nx=(i-cxp)/r, ny=(y-cyp)/r, d=nx*nx+ny*ny; if (d>1) continue;
    const nz=Math.sqrt(1-d); let b = opt.sun ? .45+.55*nz : .32 + .78*Math.max(0, nx*L[0]+ny*L[1]+nz*L[2]);
    const k = Math.max(0, Math.min(4, Math.floor(b*4.99 + bayer(i,y)*.9))); x.fillStyle = pal[k]; x.fillRect(i,y,1,1); }
  if (opt.ringed){ x.fillStyle='#fff3b0'; for (let i=0;i<N;i++){ const yy = Math.round(cyp + (i-cxp)*0.28); if (i>cxp+1 || i<cxp-3) x.fillRect(i,yy,1,1); } }
  return c.toDataURL();
}
function buildIcons(){
  for (const k in ICON_DEF) ICONS[k] = gridIcon(ICON_DEF[k]);
  ICONS.pClose = sphereIcon('#ffb627'); ICONS.pWarm = sphereIcon('#ffe066'); ICONS.pFar = sphereIcon('#5ab0ff');
  ICONS.pFriend = sphereIcon('#c79bff'); ICONS.ringed = sphereIcon('#ff8c4a',{ringed:true}); ICONS.sun = sphereIcon('#ffd23f',{sun:true});
}
const ic = (name, extra='') => `<img class="pi" src="${ICONS[name]}" alt="" ${extra}>`;

/* ---------------- sound (tiny chiptune synth) ---------------- */
let AC = null, muted = store.get('orbit:mute', false);
function tone(f, d, type='square', vol=.05, slide=0, delay=0){
  if (muted) return;
  try {
    AC = AC || new (window.AudioContext||window.webkitAudioContext)();
    const t = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t+d);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t+d);
    o.connect(g).connect(AC.destination); o.start(t); o.stop(t+d+.03);
  } catch(e){}
}
const sfx = {
  key(){ tone(1100+Math.random()*300,.025,'square',.012) },
  launch(){ tone(160,.5,'square',.04,900); tone(80,.5,'triangle',.05,300) },
  land(s){ const n = s>=76?[523,659,784,1047,1319]:s>=58?[440,554,659,880]:s>=39?[392,494,587]:[330,392]; n.forEach((f,i)=>tone(f,.13,'square',.045,0,i*.06)); if(s>=76) tone(60,.4,'sawtooth',.06,30) },
  bounce(){ tone(260,.3,'sawtooth',.035,70) },
  err(){ tone(150,.12,'square',.04); tone(110,.15,'square',.04,0,.1) },
  start(){ [262,330,392,523].forEach((f,i)=>tone(f,.12,'square',.04,0,i*.08)) },
  win(){ [523,659,784,1047,784,1047,1319].forEach((f,i)=>tone(f,.16,'square',.045,0,i*.11)) }
};

/* =====================================================================
   Hybrid renderer: pixel canvas (lit 3D spheres) + smooth glow canvas
   ===================================================================== */
const cv = $('#c'), cx = cv.getContext('2d'), gl = $('#glow'), gx = gl.getContext('2d'), labels = $('#labels'), coreEl = $('#core');
let S = 3, W = 0, H = 0, CX = 0, CY = 0, R = 60, RMIN = 20, sunR = 14;
let stars = [], planets = [], parts = [], waves = [], comets = [], shakeT = 0, sunBoost = 0, lastT = 0;
let hoverP = null, lastLanded = null;
const NEB = { c: null, shift: 1e9, t: -1e9 }, PERF = { acc: 0, n: 0 }; let LITE = false;
const cam = {yaw:0, pitch:.64, tYaw:0, tPitch:.64, lastMove:-1e9};
const PITCH_MAX = .8, PERSP = 3.2;
function layout(){
  S = innerWidth < 600 ? 2 : 3;
  W = Math.ceil(innerWidth/S); H = Math.ceil(innerHeight/S);
  cv.width = W; cv.height = H; gl.width = innerWidth; gl.height = innerHeight;
  const side = innerWidth >= 1200 ? 280 : 0;
  const top = 58/S, bottom = (innerHeight - 124)/S;
  CX = (innerWidth - side)/2/S; CY = (top + bottom)/2;
  const kmax = 1 + 1/PERSP;
  R = Math.max(40, Math.min(((innerWidth - side)/2/S - 14)/kmax, ((bottom - top)/2 - 8)/(PITCH_MAX*kmax)));
  sunR = Math.round(Math.max(10, Math.min(19, R*0.15)));
  RMIN = sunR + 14;
  const r = mulberry32(7); stars = [];
  for (let i=0;i<Math.min(700, W*H/45);i++) stars.push({x:r()*2-1, y:r()*2-1, z:.05+r()*.95, p:r()*6.28});
  planets.forEach(p => p.r = orbitR(p.s));
  coreEl.style.fontSize = coreFont() + 'px';
}
const orbitR = s => RMIN + Math.pow(Math.max(0, Math.min(1, (100 - s)/62)), 0.8) * (R - RMIN);
function coreFont(){ const len = (G && G.word ? G.word.w.length : 5); const room = sunR*2*S*0.95; return Math.max(8, Math.min(16, Math.floor(room / Math.max(4,len) / 1.3))); }
function P(x,y,c){ cx.fillStyle=c; cx.fillRect(Math.round(x),Math.round(y),1,1); }
/* project a point on the orbital plane (angle, radius) to screen, with perspective */
function proj(ang, r){
  const a = ang + cam.yaw, x3 = Math.cos(a)*r, z3 = Math.sin(a)*r, k = 1 + z3/(R*PERSP);
  return {x: CX + x3*k, y: CY + z3*cam.pitch*k, z: z3, x3, k};
}
/* lit pixel sphere: real lambert lighting from the sun, quantised + bayer dithered */
function sphere(px, py, r, pal, L, tex, t, ctx){
  const cx2 = ctx || cx;
  px = Math.round(px); py = Math.round(py); const ir = Math.ceil(r);
  for (let dy=-ir; dy<=ir; dy++) for (let dx=-ir; dx<=ir; dx++){
    const nx = dx/r, ny = dy/r, d = nx*nx + ny*ny; if (d > 1) continue;
    const nz = Math.sqrt(1-d);
    let b = .14 + .9*Math.max(0, nx*L[0] + ny*L[1] + nz*L[2]);
    if (tex) b *= 1 + tex(nx, ny, nz, t);
    b += Math.pow(1-nz, 3) * .25 * Math.max(0, -(nx*L[0]+ny*L[1])); // rim light
    const k = Math.max(0, Math.min(pal.length-1, Math.floor(b*(pal.length-.01) + bayer(px+dx, py+dy)*.85)));
    cx2.fillStyle = pal[k]; cx2.fillRect(px+dx, py+dy, 1, 1);
  }
}
/* ---------------- planet looks (look.js): surface, rings, launch trail, impact ----------------
   Your own planets keep their closeness colours (red = core ... blue = far): your look changes the surface pattern,
   the rings on the #2/#3 planets, the trail behind a launch and the burst when it lands. */
const PSURF = {
  bands:   (sd) => (nx,ny,nz,t) => Math.sin(ny*7 + sd)*.13,
  cont:    (sd) => (nx,ny,nz,t) => { const lon = Math.atan2(nx,nz) + t*.0006; return Math.sin(lon*3+sd)*Math.sin(ny*4+sd)*.16; },
  craters: (sd) => (nx,ny,nz,t) => { const lon = Math.atan2(nx,nz) + t*.0004; return (Math.sin(lon*6+sd)*Math.cos(ny*5) > .55 ? -.22 : 0); },
  ice:     (sd) => (nx,ny,nz,t) => { const lon = Math.atan2(nx,nz) + t*.0003, v = Math.abs(Math.sin(lon*5 + sd + ny*9) * Math.cos(ny*6 - lon*2)); return .1 + (v < .09 ? .32 : 0) + (Math.abs(ny) > .78 ? .3 : 0); },
  lava:    (sd) => (nx,ny,nz,t) => { const lon = Math.atan2(nx,nz) + t*.0003, v = Math.abs(Math.sin(lon*4 + sd + Math.sin(ny*5)*1.5) + Math.sin(ny*7 - lon*3 + t*.0012)*.6); return v < .2 ? .55 : -.3; },
  storm:   (sd) => (nx,ny,nz,t) => { const lon = Math.atan2(nx,nz) + t*.0005, dl = Math.atan2(Math.sin(lon - sd), Math.cos(lon - sd)), d = Math.hypot(dl*.9, (ny - .28)*2.2);
             return Math.sin(ny*9 + sd)*.1 + (d < .45 ? (d < .2 ? .3 : -.22) : 0); },
  swirl:   (sd) => (nx,ny,nz,t) => Math.sin(Math.atan2(nx,nz)*2 + ny*10 + t*.0015 + sd)*.2,
  zebra:   (sd) => (nx,ny,nz,t) => Math.sin((Math.atan2(nx,nz) + t*.0004)*6 + ny*4 + sd) > 0 ? .2 : -.24,
  crystal: (sd) => (nx,ny,nz,t) => { const lon = Math.atan2(nx,nz) + t*.0003, q = Math.floor((lon + 3.2)*2.2)*7 + Math.floor((ny + 1)*3.2)*13, h = Math.abs(Math.sin(q*12.9898 + sd)*43758.5) % 1;
             return h*.5 - .18 + (h > .93 && Math.sin(t*.006 + q) > .6 ? .5 : 0); },
  plasma:  (sd) => (nx,ny,nz,t) => { const lon = Math.atan2(nx,nz); return Math.sin(lon*3 + t*.003)*Math.sin(ny*5 - t*.002 + sd)*.3 + Math.sin((lon + ny)*7 + t*.004)*.1; },
};
const PSURF_AUTO = ['bands', 'cont', 'craters'];
// your planet look (or another party player's): null = the plain old look
const myPlanetLook = () => typeof LOOK !== 'undefined' ? LOOK.part('planet') : null;
function ringDraw(p, r, front, ctx){
  const g = ctx || cx, L = p.look, kind = L ? L.ring : 'classic', rc = L && L.ringC !== 'auto' ? L.ringC : null;
  const c1 = kind === 'ice' ? '#9fd4ff' : kind === 'neon' ? (rc || '#7dfcff') : rc ? shade(rc, .72) : '#c9a86a', c2 = kind === 'ice' ? '#ffffff' : kind === 'neon' ? shade(rc || '#7dfcff', 1.35) : rc || '#fff3b0';
  const band = (k, every, ca, cb) => { const n = Math.floor(r*14*k/2); for (let i=0;i<n;i++){ if (every && i % every) continue; const a = i/n*Math.PI*2, ry = Math.sin(a); if ((ry >= 0) !== front) continue;
    const rx = Math.cos(a)*r*k, yy = ry*r*.55*k/2, x = Math.round(p.x + rx), y = Math.round(p.y + yy - rx*.18);
    g.fillStyle = (i%3===0) ? ca : cb; g.fillRect(x, y, 1, 1); } };
  if (kind === 'dotted') band(2, 3, c2, c2);
  else if (kind === 'double'){ band(1.85, 0, c1, c2); band(2.45, 0, c1, c2); }
  else if (kind === 'thick'){ [1.7, 1.85, 2, 2.15].forEach((k, i) => band(k, 0, i % 2 ? c1 : c2, i % 2 ? c2 : c1)); }
  else if (kind === 'ice'){ band(2, 0, c1, Math.random() < .5 ? c2 : c1); band(2.12, 2, c2, c2); }
  else if (kind === 'neon'){ band(2, 0, c2, c2); band(2.08, 0, c1, c1); }
  else band(2, 0, c1, c2);
}
// one frame of launch trail behind a flying planet
function trailEmit(p, t, push){
  const L = p.look, kind = L ? L.trail : 'spark', rnd = Math.random, lite = LITE;
  if (kind === 'none') return;
  const P2 = o => push({x:p.x, y:p.y, vx:(rnd()-.5)*.02, vy:(rnd()-.5)*.02, l:550, ...o});
  if (kind === 'spark'){ if (rnd() < (lite ? .3 : .95)) P2({c: rnd()<.5 ? p.c : '#fff3d6'}); return; }
  if (kind === 'comet'){ if (rnd() < (lite ? .4 : 1)) P2({vx:(rnd()-.5)*.006, vy:(rnd()-.5)*.006, l:950, c: rnd()<.6 ? p.c : '#ffffff'}); if (!lite) P2({vx:0, vy:0, l:700, c: shade(p.c, 1.4)}); return; }
  if (kind === 'dust'){ if (rnd() < (lite ? .2 : .55)) P2({vx:(rnd()-.5)*.03, vy:(rnd()-.5)*.03, l:1200, tw:1, c: ['#fff3b0', '#ffffff', '#c79bff', p.c][rnd()*4|0]}); return; }
  if (kind === 'bubbles'){ if (rnd() < (lite ? .15 : .35)) P2({vx:(rnd()-.5)*.01, vy:-.02 - rnd()*.02, l:900, sh:'o', c: shade(p.c, 1.5)}); return; }
  if (kind === 'fire'){ if (rnd() < (lite ? .3 : .95)) P2({vx:(rnd()-.5)*.015, vy:-.015 - rnd()*.02, l:520, cs:['#5a1a08', '#ff5a36', '#ff8c1a', '#ffd23f', '#fff3b0']}); return; }
  if (kind === 'hearts'){ if (rnd() < (lite ? .08 : .2)) P2({vx:(rnd()-.5)*.01, vy:-.012, l:950, sh:'heart', c: rnd()<.5 ? '#ff5d8f' : '#ffb3cb'}); return; }
  if (kind === 'rainbow'){ if (rnd() < (lite ? .3 : .95)) P2({l:700, c: (typeof LOOK !== 'undefined' ? LOOK.hsl2hex((t*.4 + p.seed*40) % 360, 1, .62) : p.c)}); return; }
}
// the landing: burst + shockwave, in your style. q = how big (quiet planets: smaller)
function impactFx(p, big, q, push, wave){
  const L = p.look, kind = L ? L.impact : 'burst', rnd = Math.random, n = Math.round((big ? 44 : 26) * q), x = p.x, y = p.y, now = performance.now();
  const ring = (c, max, d) => wave({x, y, t0: now + (d || 0), c, max: max * q});
  const spray = (cnt, sp, o) => { for (let i=0;i<cnt;i++){ const a = rnd()*Math.PI*2, v = sp*(.4+rnd()); push({x, y, vx:Math.cos(a)*v, vy:Math.sin(a)*v*.8, l:400+rnd()*500, c: rnd()<.3 ? '#fff3d6' : p.c, ...(typeof o === 'function' ? o(i) : o)}); } };
  switch (kind){
    case 'wave': ring(p.c, big ? 34 : 20); ring(shade(p.c, 1.4), big ? 26 : 15, 110); ring('#fff3d6', big ? 18 : 10, 220); spray(n * .3 | 0, .05); break;
    case 'nova': spray(n * 1.3 | 0, big ? .17 : .12, i => ({ c: i % 3 ? '#ffffff' : p.c, l: 250 + rnd()*300 })); ring('#ffffff', big ? 40 : 24); ring(p.c, big ? 30 : 18, 90); break;
    case 'confetti': spray(n, big ? .11 : .08, () => ({ g: .00012, sh: 'sq', l: 700 + rnd()*600, c: ['#ff5d8f', '#ffd23f', '#3ee6c4', '#5ab0ff', '#c79bff', '#7dff9a'][rnd()*6|0] })); ring(p.c, big ? 22 : 14); break;
    case 'shatter': spray(n * .6 | 0, big ? .1 : .07, () => ({ g: .00016, sh: 'sq', l: 600 + rnd()*400, c: rnd()<.5 ? p.c : shade(p.c, 1.5) })); ring(shade(p.c, .7), big ? 26 : 16); break;
    case 'fireworks': [0, 170, 340].forEach((d, k) => setTimeout(() => { const cc = ['#ff5d8f', '#ffd23f', '#3ee6c4', '#c79bff', '#5ab0ff'][(rnd()*5)|0], ox = (rnd()-.5)*14*q, oy = -6*q - rnd()*10*q;
        for (let i=0;i<Math.round(n*.7);i++){ const a = i/(n*.7)*Math.PI*2, v = (big ? .09 : .07)*(.8+rnd()*.4); push({x: x+ox, y: y+oy, vx:Math.cos(a)*v, vy:Math.sin(a)*v, g:.00008, l:600+rnd()*300, c: rnd()<.25 ? '#fff3d6' : cc}); } }, d));
      ring(p.c, big ? 20 : 12); break;
    default: spray(n, big ? .12 : .08); ring(p.c, big ? 30 : 18);
  }
}
const SUNPAL = ['#a3300a','#d9510f','#ff8c1a','#ffb627','#ffd23f','#ffeb8a','#fff8d8'];
function drawSun(t, r){
  const px = Math.round(CX), py = Math.round(CY), ir = Math.ceil(r), spin = t*0.00012;
  for (let dy=-ir; dy<=ir; dy++) for (let dx=-ir; dx<=ir; dx++){
    const nx = dx/r, ny = dy/r, d = nx*nx+ny*ny; if (d > 1) continue;
    const nz = Math.sqrt(1-d), lon = Math.atan2(nx, nz) + spin, lat = Math.asin(ny);
    let b = .35 + .6*nz + Math.sin(lon*5 + Math.sin(lat*6 + t*.0006)*1.5)*.09 + Math.sin(lat*9 - t*.0004)*.05 + sunBoost*.15;
    const k = Math.max(0, Math.min(SUNPAL.length-1, Math.floor(b*(SUNPAL.length-.01) + bayer(px+dx,py+dy)*.9)));
    cx.fillStyle = SUNPAL[k]; cx.fillRect(px+dx, py+dy, 1, 1);
  }
  for (let i=0;i<46;i++){ const a = Math.random()*Math.PI*2, dd = r + 1 + Math.random()*(2.5+sunBoost*5); P(CX+Math.cos(a)*dd, CY+Math.sin(a)*dd, Math.random()<.5?'#ff8c1a':'#ffcf3f'); }
}
function orbitPath(r, col, front, every=2){
  const n = Math.max(40, Math.floor(2*Math.PI*r/2.2));
  for (let i=0;i<n;i++){ const a = i/n*Math.PI*2 - cam.yaw; const q = proj(a, r); if ((q.z >= 0) !== front) continue;
    if (i % every) continue; cx.fillStyle = col; cx.fillRect(Math.round(q.x), Math.round(q.y), 1, 1); }
}
function lightFor(x3, z3){ const l = Math.hypot(x3, z3) || 1, sp = Math.sqrt(1 - cam.pitch*cam.pitch);
  const L = [-x3/l, -(z3/l)*cam.pitch*.9 - .12, -(z3/l)*sp + .18]; const m = Math.hypot(...L); return L.map(v => v/m); }

function frame(t){
  requestAnimationFrame(frame);
  const rawDt = t - (lastT||t), dt = Math.min(50, rawDt); lastT = t;
  if (window.RACE_ON){ raceFrame(t, Math.min(rawDt, 1000)); return; }   // races use real elapsed time
  // camera: follow pointer, idle sway
  if (t - cam.lastMove > 3500){ cam.tYaw = Math.sin(t/7000)*.35; cam.tPitch = (innerHeight > innerWidth ? .74 : .64) + Math.sin(t/9000)*.05; }
  cam.yaw += (cam.tYaw - cam.yaw) * Math.min(1, dt*.004);
  cam.pitch += (cam.tPitch - cam.pitch) * Math.min(1, dt*.004);

  // ---- background
  cx.fillStyle = '#04051a'; cx.fillRect(0,0,W,H);
  // the nebula drifts very slowly, so it's painted into its own layer and only repainted when it has visibly moved
  // (it used to be tens of thousands of pixels every frame)
  const nebShift = Math.round(cam.yaw*30);
  if (!NEB.c || NEB.c.width !== W || NEB.c.height !== H || NEB.shift !== nebShift || t - NEB.t > 900){
    NEB.c = NEB.c || document.createElement('canvas'); if (NEB.c.width !== W || NEB.c.height !== H){ NEB.c.width = W; NEB.c.height = H; }
    const nx = NEB.c.getContext('2d'); nx.clearRect(0,0,W,H); NEB.shift = nebShift; NEB.t = t;
    for (let y=0;y<H;y+=2) for (let x=(y/2)%2;x<W;x+=2){
      const X = x + nebShift, n = Math.sin(X*0.03+t*0.00004)*Math.cos(y*0.045-0.6)+Math.sin((X+y)*0.018);
      if (n > 1.45){ nx.fillStyle = '#160d40'; nx.fillRect(x,y,1,1); } else if (n > 1.25 && (x+y)%4===0){ nx.fillStyle = '#100a32'; nx.fillRect(x,y,1,1); }
    }
  }
  cx.drawImage(NEB.c, 0, 0);
  // slow device (e.g. a busy party in Discord on an older laptop): drop the extras, keep the game
  PERF.acc += rawDt; PERF.n++; if (PERF.acc > 2500){ const avg = PERF.acc / PERF.n; PERF.acc = 0; PERF.n = 0; if (rawDt < 200) LITE = avg > 26 ? true : avg < 18 ? false : LITE; }
  // 3D starfield, slowly flying forward, with camera parallax
  stars.forEach(s => {
    s.z -= dt*0.000012; if (s.z < .05) { s.z += .95; }
    const sx = W/2 + (s.x - cam.yaw*.25) / s.z * W*.45, sy = H/2 + (s.y + (cam.pitch-.58)*.6) / s.z * H*.55;
    if (sx < 0 || sx >= W || sy < 0 || sy >= H) return;
    const tw = Math.sin(t/600 + s.p);
    const c = s.z < .25 ? (tw > .3 ? '#ffffff' : '#d9d4ff') : s.z < .55 ? '#8a83d6' : '#3f3985';
    P(sx, sy, c); if (s.z < .12) { P(sx+1, sy, '#6d66b8'); P(sx, sy+1, '#6d66b8'); }
  });
  if (Math.random() < 0.003) comets.push({x:Math.random()*W, y:Math.random()*H*0.4, vx:-(.12+Math.random()*.1), vy:.05+Math.random()*.05, l:900});
  comets = comets.filter(c => (c.l -= dt) > 0);
  comets.forEach(c => { c.x += c.vx*dt; c.y += c.vy*dt; for (let i=0;i<8;i++) P(c.x - c.vx*i*12, c.y - c.vy*i*12, i<2?'#ffffff':i<5?'#9fd8ff':'#3a5a9a'); });

  // ---- glow layer reset
  gx.clearRect(0,0,gl.width,gl.height); gx.globalCompositeOperation = 'lighter';

  let ox = 0, oy = 0;
  if (shakeT > 0){ shakeT -= dt; ox = Math.round((Math.random()-.5)*3); oy = Math.round((Math.random()-.5)*3); }
  cx.save(); cx.translate(ox, oy);

  // update planet positions
  planets.forEach(p => {
    p.ang += p.spd * dt;
    const q = proj(p.ang, p.r); p.q = q;
    if (p.state === 'fly'){
      const k = Math.min(1, (t - p.t0) / 1000), e = 1 - Math.pow(1-k, 3);
      const mx = (p.fx + q.x)/2 + p.bend, my = Math.min(p.fy, q.y) - 34;
      p.x = (1-e)*(1-e)*p.fx + 2*(1-e)*e*mx + e*e*q.x;
      p.y = (1-e)*(1-e)*p.fy + 2*(1-e)*e*my + e*e*q.y;
      p.scale = 2.6 + (q.k - 2.6) * e;            // starts close to the camera, shrinks into depth
      p.depth = 9999 * (1-k) + q.z * k;
      trailEmit(p, t, q => parts.push(q));
      if (k >= 1){ p.state = 'orbit'; arrive(p); }
    } else { p.x = q.x; p.y = q.y; p.scale = q.k; p.depth = q.z; }
  });
  // guide rings (back halves)
  const focus = hoverP || (lastLanded && t - lastLanded.landT < 2500 ? lastLanded : null);
  orbitPath(R, '#17143f', false, 3);
  if (focus && focus.state === 'orbit') orbitPath(focus.r, shade(focus.c,.5), false, 2);
  const sorted = [...planets].sort((a,b) => a.depth - b.depth);
  sorted.filter(p => p.depth < 0).forEach(p => drawPlanet(p, t));
  // sun
  sunBoost = Math.max(0, sunBoost - dt*0.004);
  const sr = sunR + Math.sin(t/380)*0.5 + sunBoost*3;
  drawSun(t, sr);
  if (window.XMAS && XMAS.on) XMAS.sun(cx, CX, CY, sr);   // seasonal: Santa hat
  // front halves of rings, then front planets
  orbitPath(R, '#1f1b52', true, 3);
  if (focus && focus.state === 'orbit') orbitPath(focus.r, shade(focus.c,.7), true, 2);
  sorted.filter(p => p.depth >= 0).forEach(p => drawPlanet(p, t));

  // shockwaves on the orbital plane
  waves = waves.filter(w => (t - w.t0) < 750);
  waves.forEach(w => { if (t < w.t0) return; const k = Math.max(0, (t - w.t0)/750), r = Math.max(1, 2 + k*w.max), n = Math.floor(2*Math.PI*r/1.4);
    cx.fillStyle = w.c; for (let i=0;i<n;i++){ if (((i*7)%10)/10 > 1-k) continue; const a=i/n*Math.PI*2; cx.fillRect(Math.round(w.x+Math.cos(a)*r), Math.round(w.y+Math.sin(a)*r*cam.pitch), 1, 1); }
    gx.strokeStyle = rgba(w.c, .5*(1-k)); gx.lineWidth = 3*S*(1-k)+1; gx.beginPath(); gx.ellipse((w.x+ox)*S, (w.y+oy)*S, r*S, r*S*cam.pitch, 0, 0, Math.PI*2); gx.stroke(); });
  // particles
  parts = parts.filter(q => (q.l -= dt) > 0);
  parts.forEach(q => { q.x += q.vx*dt; q.y += q.vy*dt; q.vy += (q.g || 0.00002)*dt;
    if (q.tw && Math.sin(t*.02 + q.x) < -.3) return;                                   // stardust twinkles
    const c = q.cs ? q.cs[Math.min(q.cs.length - 1, Math.floor(q.l / 130))] : q.l < 150 && (q.x|0)%2 ? '#3a3478' : q.c;
    if (q.sh) partShape(cx, q.x, q.y, q.sh, c); else P(q.x, q.y, c); });
  cx.restore();

  // ---- smooth glow: sun bloom + anamorphic lens streak
  const sx = (CX+ox)*S, sy = (CY+oy)*S, gr = sr*S;
  let g = gx.createRadialGradient(sx, sy, gr*.6, sx, sy, gr*5.5);
  g.addColorStop(0, `rgba(255,190,70,${.5+sunBoost*.3})`); g.addColorStop(.35, 'rgba(255,120,40,.14)'); g.addColorStop(1, 'rgba(255,80,20,0)');
  gx.fillStyle = g; gx.fillRect(sx-gr*6, sy-gr*6, gr*12, gr*12);
  gx.save(); gx.translate(sx, sy); gx.scale(1, .035);
  g = gx.createRadialGradient(0,0,0,0,0,gr*4.5); g.addColorStop(0, `rgba(255,220,150,${.28+sunBoost*.3})`); g.addColorStop(1, 'rgba(255,160,80,0)');
  gx.fillStyle = g; gx.beginPath(); gx.arc(0,0,gr*4.5,0,Math.PI*2); gx.fill(); gx.restore();
  // planet glows
  // Blue Moon glows are softer than they were, more so for other players' (a few of them near the sun used to white it out),
  // and they share the brightness when several are up at once
  const moonN = planets.reduce((n, p) => n + (p.moon && !p.ghost ? 1 : 0), 0), moonK = 1 / Math.sqrt(Math.max(1, moonN));
  planets.forEach(p => { if (p.ghost || (LITE && p.owner && p !== hoverP)) return; const px = (p.x+ox)*S, py = (p.y+oy)*S;
    const rr = p.pr*p.scale*S*(p.moon ? (p.owner ? 3.4 : 4.2 + Math.sin(performance.now()*.003)*.4) : 3.2);
    const a = p.moon ? (p.owner ? (p.depth < 0 ? .14 : .24) : (p.depth < 0 ? .26 : .42)) * moonK : p.depth < 0 ? .16 : .3;
    const gg = gx.createRadialGradient(px,py,0,px,py,rr); gg.addColorStop(0, rgba(p.c, a)); gg.addColorStop(1, rgba(p.c, 0)); gx.fillStyle = gg; gx.fillRect(px-rr,py-rr,rr*2,rr*2); });
  // vignette
  gx.globalCompositeOperation = 'source-over';

  coreEl.style.transform = `translate(${(CX+ox)*S}px,${(CY+oy)*S}px) translate(-50%,-50%)`;
  // labels: priority-based placement. Lower-priority labels that would collide are hidden (hover/tap shows them).
  const boxes = [{x:(CX+ox)*S, y:(CY+oy)*S, w:sr*2*S+8, h:sr*2*S+8}];
  const pri = p => p === hoverP ? 1e6 : p === lastLanded ? 1e5 : p.state === 'fly' ? 9e4 : (p.ghost ? -100 : p.s) + (p.depth >= 0 ? 15 : 0);
  const cand = planets.filter(p => p.lbl).sort((a,b) => pri(b) - pri(a));
  cand.forEach(p => {
    const el = p.lbl, pr = p.pr*p.scale*S, px = (p.x+ox)*S, py = (p.y+oy)*S;
    if (!p.lw) { p.lw = el.offsetWidth || el.textContent.length*9; p.lh = el.offsetHeight || 12; }
    let show = false, ly = 0;
    if (!p.ghost || p === hoverP){
      for (const cy of [py - pr - 4 - p.lh/2, py + pr + 4 + p.lh/2]){
        const bx = {x:px, y:cy, w:p.lw+6, h:p.lh+2};
        if (!boxes.some(o => Math.abs(o.x-bx.x) < (o.w+bx.w)/2 && Math.abs(o.y-bx.y) < (o.h+bx.h)/2)){ boxes.push(bx); show = true; ly = cy; break; }
      }
      if (!show && p === hoverP){ show = true; ly = py - pr - 4 - p.lh/2; }
    }
    // the planet itself also blocks space for later labels
    boxes.push({x:px, y:py, w:pr*2+2, h:pr*2+2});
    el.style.transform = `translate(${px}px,${ly}px) translate(-50%,-50%)`;
    el.style.zIndex = p === hoverP ? 4 : p.depth < 0 ? 1 : 3;
    el.style.opacity = show ? (p.ghost ? .8 : p.depth < 0 ? .8 : 1) : 0;
  });
  coreEl.style.zIndex = 2;
}
function drawPlanet(p, t){
  const r = Math.max(1.5, p.pr * p.scale);
  if (p.ghost){
    const n = Math.max(10, Math.floor(r*5)); cx.fillStyle = p.friend ? '#c79bff' : '#6b64b8';
    for (let i=0;i<n;i+=1){ if (i%2) continue; const a=i/n*Math.PI*2; cx.fillRect(Math.round(p.x+Math.cos(a)*r), Math.round(p.y+Math.sin(a)*r), 1, 1); }
    return;
  }
  const q = p.q, L = lightFor(q.x3, q.z);
  if (p.ringed) ringDraw(p, r, false);
  sphere(p.x, p.y, r, p.pal, L, p.tex, t);
  if (p.ringed) ringDraw(p, r, true);
  if (window.XMAS && XMAS.on) XMAS.cap(cx, p.x, p.y, r);   // seasonal: ornament cap
  if (p.moon){                                                     // four sparkles orbiting the moon, each twinkling in turn
    for (let k = 0; k < 4; k++){
      const a = t * .0009 + k * Math.PI / 2, d = r + 3.5 + Math.sin(t * .004 + k) * 1.2, tw = Math.sin(t * .006 + k * 1.7);
      if (tw < -.2) continue;
      const x = Math.round(p.x + Math.cos(a) * d), y = Math.round(p.y + Math.sin(a) * d * .8);
      cx.fillStyle = tw > .6 ? '#ffffff' : '#9fd4ff'; cx.fillRect(x, y, 1, 1);
      if (tw > .6){ cx.fillStyle = '#9fd4ff'; cx.fillRect(x - 1, y, 1, 1); cx.fillRect(x + 1, y, 1, 1); cx.fillRect(x, y - 1, 1, 1); cx.fillRect(x, y + 1, 1, 1); }
    }
  }
}

// small pixel shapes for particles: 'sq' 2x2, 'o' a bubble, 'heart'
function partShape(g, x, y, sh, c){ x = Math.round(x); y = Math.round(y); g.fillStyle = c;
  if (sh === 'sq') g.fillRect(x, y, 2, 2);
  else if (sh === 'o'){ g.fillRect(x, y - 1, 1, 1); g.fillRect(x - 1, y, 1, 1); g.fillRect(x + 1, y, 1, 1); g.fillRect(x, y + 1, 1, 1); }
  else if (sh === 'heart'){ g.fillRect(x - 1, y - 1, 1, 1); g.fillRect(x + 1, y - 1, 1, 1); g.fillRect(x - 1, y, 3, 1); g.fillRect(x, y + 1, 1, 1); }
  else g.fillRect(x, y, 1, 1); }
function burst(x, y, c, n=26, sp=.09){ for (let i=0;i<n;i++){ const a=Math.random()*Math.PI*2, v=sp*(.4+Math.random()); parts.push({x, y, vx:Math.cos(a)*v, vy:Math.sin(a)*v*.8, l:400+Math.random()*500, c: Math.random()<.3?'#fff3d6':c}); } }
function floatText(x, y, txt, c){ const d=document.createElement('div'); d.className='float'; d.textContent=txt; d.style.color=c; d.style.left=(x*S)+'px'; d.style.top=(y*S-30)+'px'; $('#stage').appendChild(d); setTimeout(()=>d.remove(),1150); }

function addPlanet(e, opts={}){
  const moon = e.rank === 1 && !opts.ghost && !opts.friend && (!opts.color || opts.party) && !(G && G.mode === 'mystery');   // the #1 word: a glowing blue moon (main ORBIT + other players' in party; never Mystery Sun)
  const s = e.s, tr = TIER(s), col = moon ? '#9fd4ff' : opts.color || (opts.friend ? '#c79bff' : tr.c), seed = Math.random()*10, kind = moon ? 2 : Math.floor(Math.random()*3);
  // whose look: yours for your own launches, the owner's for other players' (party), none for ghosts / clue planets
  const look = opts.ghost || opts.friend ? null : opts.look !== undefined ? opts.look : !opts.color ? myPlanetLook() : null;
  const surf = !moon && look && look.surface !== 'auto' && PSURF[look.surface] ? PSURF[look.surface](seed) : null;
  const p = { e, s, c: col, r: orbitR(s), ang: opts.ang ?? Math.random()*Math.PI*2,
    pr: moon ? (opts.party ? 5.4 : 6.4) : s>=76 ? 5.5 : s>=58 ? 4.5 : s>=39 ? 3.6 : 2.8, ringed: !moon && !!e.rank && e.rank <= 3 && !opts.ghost, moon, ghost: !!opts.ghost, friend: !!opts.friend,
    quiet: !!opts.quiet, noPts: !!opts.noPts, state: opts.instant ? 'orbit' : 'fly', t0: performance.now(), fx: opts.from === 'edge' ? (Math.random() < .5 ? -8 : W + 8) : CX, fy: opts.from === 'edge' ? Math.random()*H*.6 : H + 8, bend: (Math.random()-.5)*90, x: CX, y: H, scale: 1, depth: 0,
    pal: moon ? ['#2a4fa8', '#4a86e0', '#6fbcff', '#a8dbff', '#dcefff', '#ffffff'] : [shade(col,.18), shade(col,.38), shade(col,.62), col, shade(col,1.3), shade(col,1.65)], look, seed,
    tex: surf || PSURF[PSURF_AUTO[kind]](seed) };
  p.spd = (0.00026 + Math.random()*0.00008) * Math.sqrt(R / p.r) * (opts.ghost ? 0.7 : 1);
  p.q = proj(p.ang, p.r);          // so a planet added mid-frame (e.g. a new clue) can be drawn straight away
  if (!opts.noLabel){
    const l = document.createElement('div'); l.className = 'lbl' + (p.ghost ? ' ghost' : '');
    l.textContent = opts.label || e.name.toUpperCase(); l.style.color = p.ghost && !p.friend ? '#8f88c9' : opts.party && opts.color ? opts.color : moon ? '#d9ecff' : col; if (moon) l.classList.add('moonlbl'); labels.appendChild(l); p.lbl = l;   // (party: the label keeps the player's colour)
  }
  planets.push(p);
  return p;
}
function arrive(p){
  const push = q => parts.push(q), wave = w => waves.push(w);
  if (p.quiet){ if (p.look) impactFx(p, false, .55, push, wave); else { burst(p.x, p.y, p.c, 16, .07); waves.push({x:p.x, y:p.y, t0:performance.now(), c:p.c, max:12}); } tone(300 + p.s*4, .08, 'triangle', .03); return; }
  p.landT = performance.now(); lastLanded = p;
  impactFx(p, p.s >= 76, LITE ? .6 : 1, push, wave);
  if (!p.noPts) floatText(p.x, p.y - p.pr*p.scale - 4, `+${ptsOf(p.s)}`, p.c);
  sfx.land(p.s);
  sunBoost = p.s >= 85 ? 1 : .5;
  if (p.s >= 85) shakeT = 280;
  if (p.onArrive) p.onArrive();
}
function clearScene(){ hoverP = null; lastLanded = null; planets.forEach(p => p.lbl && p.lbl.remove()); planets = []; parts = []; waves = []; }

/* camera input: mouse / touch-drag / device tilt */
function pickPlanet(clientX, clientY){
  let best = null, bd = innerWidth < 600 ? 26 : 18;
  planets.forEach(p => { const d = Math.hypot(p.x*S - clientX, p.y*S - clientY); if (d < bd + p.pr*p.scale*S){ bd = d - p.pr*p.scale*S; best = p; } });
  return best;
}
$('#stage').addEventListener('pointerdown', e => { const p = pickPlanet(e.clientX, e.clientY); hoverP = p; if (p) tone(880,.04,'square',.02); });
addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') hoverP = pickPlanet(e.clientX, e.clientY);
  if (e.pointerType === 'touch' && !e.buttons) return;
  cam.tYaw = (e.clientX/innerWidth - .5) * 1.1;
  cam.tPitch = .5 + (e.clientY/innerHeight) * .3;
  cam.lastMove = performance.now();
});
// iPhone/iPad (iOS 13+) only send tilt events after the page asks, and only from a tap.
// Android doesn't need this. Ask once, on the first tap anywhere.
if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function'){
  const askTilt = () => { removeEventListener('click', askTilt, true); removeEventListener('touchend', askTilt, true);
    DeviceOrientationEvent.requestPermission().catch(() => {}); };
  addEventListener('click', askTilt, true); addEventListener('touchend', askTilt, true);
}
addEventListener('deviceorientation', e => {
  if (e.gamma == null) return;
  cam.tYaw = Math.max(-.6, Math.min(.6, e.gamma/40)); cam.tPitch = Math.max(.42, Math.min(.78, .42 + (e.beta||45)/150)); cam.lastMove = performance.now();
});

/* =====================================================================
   Game
   ===================================================================== */
const maxG = () => G && G.mode === 'party' ? (G.sun ? SUN_LAUNCHES : 3) : G && G.mode === 'mystery' ? 6 : 8;
let G = null;
const fb = $('#fb');

function setFB(html, ok){ fb.innerHTML = html; fb.className = 'fb' + (ok ? ' ok' : ''); }
function renderHUD(){
  $('#hTitle').textContent = G ? (G.mode === 'daily' ? `ORBIT #${G.day}` : G.mode === 'mystery' ? `MYSTERY #${G.day}` : G.mode === 'challenge' ? 'ORBIT VS' : G.mode === 'party' ? (G.sun ? 'SUN SWAP' : 'PARTY') : 'ORBIT ∞') : 'ORBIT';
  const dots = $('#dots'); dots.innerHTML = '';
  for (let i=0;i<(G ? maxG() : 0);i++){ const d=document.createElement('div'); d.className='dot'; const g = G && G.guesses[i];
    if (g && (G.done || i < G.landed)){ d.classList.add('full'); d.innerHTML = `<img src="${ICONS[TIERG(g).ic]}" alt="">`; if (i !== G.landed-1 || G.done) d.style.animation = 'none'; }
    else if (G && !G.done && i === G.guesses.length) d.classList.add('next');
    dots.appendChild(d); }
  const landed = G ? G.guesses.slice(0, G.done ? G.guesses.length : G.landed) : [];
  const total = G && G.mode === 'mystery' ? (G.score || 0) : G && G.sun ? sunScore(landed) : landed.reduce((a,g)=>a+ptsOf(g.s),0);
  countUp($('#hScore'), total);
  const list = $('#glist');
  if (!landed.length){ list.innerHTML = '<div class="empty">Launch a word to begin…</div>'; return; }
  list.innerHTML = [...landed].sort((a,b)=>b.s-a.s).map(g => { const tr = TIERG(g);
    return `<div class="gi" style="${g.fresh?'':'animation:none'}"><span class="w" style="color:${g.hit ? 'var(--amber)' : tr.c}">${ic(g.hit ? 'sun' : tr.ic)} ${esc(cap(g.name))}</span><span class="rk">${g.hit ? 'THE SUN' : rankTxt(g)}</span><span class="p" style="color:${tr.c}">${G.mode === 'mystery' ? (g.hit ? ic('check') : '') : g.hit ? SUN_HIT : ptsOf(g.s)}</span><div class="bar"><i style="width:${g.s}%;background:${tr.c}"></i></div></div>`; }).join('');
  landed.forEach(g => g.fresh = false);
}
function countUp(el, to){ const from = +el.dataset.v || 0; el.dataset.v = to; const t0 = performance.now();
  const step = () => { const k = Math.min(1,(performance.now()-t0)/600); el.textContent = Math.round(from + (to-from)*k) + ' PTS'; if (k<1) requestAnimationFrame(step); }; step(); }

// ---- a little note for Nattie (temporary) ----
// Shows once per visit, before the game starts, when the player's name is "nattie".
// Send her ?for=nattie to set the name on her phone. To remove: delete this block and the loveNote() calls.
function pixelHeart(px, col = '#ff5d8f'){
  const g = ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'];
  let r = ''; g.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === 'X') r += `<rect x="${x}" y="${y}" width="1" height="1" fill="${(x === 1 && y === 1) || (x === 2 && y === 1) ? '#ffd0df' : col}"/>`; }));
  return `<svg class="lheart" width="${px * 7}" height="${px * 6}" viewBox="0 0 7 6" shape-rendering="crispEdges">${r}</svg>`;
}
function isNattie(){ return (store.get('orbit:name', '') || '').trim().toLowerCase() === 'nattie'; }
function loveNote(){
  if (!isNattie() || sessionStorage.getItem('orbit:loved')) return Promise.resolve();
  sessionStorage.setItem('orbit:loved', '1');
  return new Promise(done => {
    const el = document.createElement('div'); el.id = 'love';
    const cols = ['#ff5d8f', '#ff9fbf', '#ffffff', '#c79bff', '#ff3d6e'];
    let hearts = '';
    for (let i = 0; i < 22; i++){ const px = 3 + (Math.random() * 6 | 0);
      hearts += `<div class="lh" style="left:${Math.random() * 100}%;animation-duration:${5 + Math.random() * 6}s;animation-delay:${-Math.random() * 8}s">${pixelHeart(px, cols[i % cols.length]).replace('class="lheart"', '')}</div>`; }
    el.innerHTML = `${hearts}<div class="lc">${pixelHeart(12)}<div class="lbig">I LOVE YOU</div><div class="lname">NATTIE</div>
      <div class="lsub">this one's just for you</div><button class="btn pink" id="loveGo">${ic('play')}PLAY</button></div>`;
    document.body.appendChild(el); requestAnimationFrame(() => el.classList.add('on'));
    const close = () => { el.classList.remove('on'); setTimeout(() => el.remove(), 500); done(); };
    $('#loveGo').onclick = close;
  });
}
(() => { const f = new URLSearchParams(location.search).get('for'); if (f && f.toLowerCase() === 'nattie') store.set('orbit:name', 'Nattie'); })();

// ---- easter egg for Mele: launch the word "mele" and she's unlocked, Broforce style ----
// A pixel-art Tongan supporter (drawn here, not a photo) slams in over a red-and-white starburst with
// "MATE MA'A TONGA!" (give your all for Tonga, the rugby league cry). Tap to skip. Doesn't use a launch.
// To remove: delete this block, the #mele CSS, and the meleUnlock() line in launch().
function meleSprite(){
  if (meleSprite.url) return meleSprite.url;
  const W = 32, H = 48, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const R = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  const E = (cx, cy, rx, ry, col) => { for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++)
    if (((x + .5 - cx) / rx) ** 2 + ((y + .5 - cy) / ry) ** 2 <= 1) R(x, y, 1, 1, typeof col === 'function' ? col(x, y) : col); };
  const hair = '#1a0f0a', hairL = '#3a2418', skin = '#8a5a3c', skinD = '#6e4630', red = '#d4202a', redD = '#9a1018', white = '#f4f2ff', black = '#16161e';
  R(9, 4, 13, 18, hair); R(10, 21, 11, 3, hair);                                   // long hair behind
  R(7, 17, 3, 5, red); R(6, 21, 3, 4, skin); R(8, 24, 3, 2, skin);                  // arm on her hip
  R(9, 16, 13, 14, red); R(18, 16, 4, 14, redD);                                    // jersey
  R(13, 16, 5, 2, white); R(14, 18, 3, 1, white);                                   // collar
  R(10, 19, 5, 5, white); R(12, 19, 1, 5, red); R(10, 21, 5, 1, red);               // Tonga flag canton on the chest
  R(21, 17, 4, 4, red); R(24, 18, 6, 2, skin); R(30, 18, 2, 1, skin); R(28, 17, 1, 1, skinD);   // the pointing arm
  R(9, 30, 13, 6, black); R(9, 30, 13, 1, '#2a2a34');                               // skirt
  R(11, 36, 3, 6, skin); R(17, 36, 3, 6, skinD); R(11, 41, 3, 3, white); R(17, 41, 3, 3, white);   // legs + socks
  R(10, 44, 5, 2, black); R(17, 44, 5, 2, black);                                   // shoes
  R(13, 13, 5, 4, skinD);                                                           // neck
  E(15.5, 9, 5.6, 6.2, (x, y) => x >= 19 ? skinD : skin);                           // face
  E(15.5, 6, 6.2, 4, (x, y) => (x < 13 && y < 5) ? hairL : hair); R(9, 6, 2, 9, hair); R(20, 6, 2, 7, hair);   // hair on top
  R(20, 4, 3, 3, '#ff2f4f'); R(21, 5, 1, 1, '#ffd23f'); R(19, 5, 1, 1, '#ff2f4f'); R(23, 5, 1, 1, '#ff2f4f');   // a red flower by her ear
  R(12, 8, 2, 1, hair); R(17, 8, 2, 1, hair); R(12, 9, 2, 2, '#120806'); R(17, 9, 2, 2, '#120806');            // brows + eyes
  R(12, 9, 1, 1, '#f4f2ff'); R(17, 9, 1, 1, '#f4f2ff');
  R(13, 12, 1, 1, '#5a1a10'); R(14, 13, 3, 1, '#5a1a10'); R(17, 12, 1, 1, '#5a1a10');                          // big grin
  // 1px ink outline
  const img = g.getImageData(0, 0, W, H), d = img.data, out = new Uint8ClampedArray(d);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++){ const o = (y * W + x) * 4; if (d[o + 3]) continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => { const X = x + a, Y = y + b; return X >= 0 && Y >= 0 && X < W && Y < H && d[(Y * W + X) * 4 + 3]; })){ out[o] = 5; out[o + 1] = 4; out[o + 2] = 26; out[o + 3] = 255; } }
  g.putImageData(new ImageData(out, W, H), 0, 0);
  return meleSprite.url = c.toDataURL();
}
// the Tongan flag, pixel by pixel (red, with a white canton holding a red cross); as an image for the big waving one
function tongaFlag(){
  if (tongaFlag.url) return tongaFlag.url;
  const W = 24, H = 12, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  g.fillStyle = '#c10000'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 10, 6);
  g.fillStyle = '#c10000'; g.fillRect(4, 1, 2, 4); g.fillRect(3, 2, 4, 2);
  return tongaFlag.url = c.toDataURL();
}
// a small one inline in text
const tongaFlagSvg = h => `<svg class="mflag" height="${h}" viewBox="0 0 24 12" shape-rendering="crispEdges" style="width:${h * 2}px"><rect width="24" height="12" fill="#c10000"/><rect width="10" height="6" fill="#fff"/><rect x="4" y="1" width="2" height="4" fill="#c10000"/><rect x="3" y="2" width="4" height="2" fill="#c10000"/></svg>`;
// a short original siren-jam sting for the Mele moment: dancehall siren wails over a bouncy island beat (made with the game's own synth)
function meleJam(at){
  const s16 = .15, T = i => at + i * s16;
  for (let bar = 0; bar < 2; bar++){ const b = bar * 16;
    [0, 4, 8, 12].forEach(i => tone(62, .22, 'sine', .11, 38, T(b + i)));                          // kick
    [3, 6, 11, 14].forEach(i => { tone(210, .09, 'triangle', .05, 120, T(b + i)); tone(1900, .04, 'square', .012, 0, T(b + i)); });   // snare
    [2, 6, 10, 14].forEach(i => tone(5200, .03, 'square', .008, 0, T(b + i)));                    // off-beat hats
    const bass = bar ? [[0, 146.8], [6, 130.8], [8, 116.5], [14, 98]] : [[0, 98], [6, 98], [8, 116.5], [14, 130.8]];
    bass.forEach(([i, f]) => tone(f, .26, 'triangle', .085, 0, T(b + i)));
  }
  // the siren: up-and-down wails, then a quick wee-woo
  [[0, 460, 1250], [4, 1250, 460], [8, 460, 1250], [12, 1250, 460]].forEach(([i, a, b]) => tone(a, .58, 'sawtooth', .022, b, T(i)));
  [16, 18, 20, 22].forEach((i, k) => tone(k % 2 ? 900 : 1300, .28, 'square', .018, k % 2 ? 1300 : 900, T(i)));
  [392, 494, 587, 784].forEach(f => tone(f, .5, 'square', .03, 0, T(27)));                         // last stab
}
function meleUnlock(){
  if (document.getElementById('mele')) return;
  const el = document.createElement('div'); el.id = 'mele';
  const side = Math.random() < .5 ? 'l' : 'r';                                      // she comes in from either side
  let boom = ''; for (let i = 0; i < 18; i++) boom += `<i style="left:${10 + Math.random() * 80}%;top:${10 + Math.random() * 80}%;animation-delay:${.35 + Math.random() * 1.6}s;--s:${.6 + Math.random() * 1.2};background:${['#d4202a', '#f4f2ff', '#ffd23f'][i % 3]}"></i>`;
  el.className = 'm' + side;
  el.innerHTML = `<div class="mrays"></div><div class="mstripe"></div>${boom}
    <div class="mbig"><b class="mpole"></b>${Array.from({ length: 24 }, (_, k) => `<span style="background-image:url(${tongaFlag()});background-position:${(k / 23 * 100).toFixed(3)}% 0;animation-delay:${-k * .07}s"></span>`).join('')}</div>
    <div class="mtop">NEW BRO UNLOCKED!</div>
    <img class="mpic" src="assets/mele.jpg" alt="Mele">
    <div class="mname">MELE</div>
    <div class="mcry">MATE MA'A TONGA!</div><div class="mcry2">TONGA 'E! ${tongaFlagSvg(22)}</div>
    <div class="mtap">tap to carry on</div>`;
  document.body.appendChild(el); requestAnimationFrame(() => el.classList.add('on'));
  // the sound: a whoosh, the slam, a fanfare, and the cry
  tone(180, .35, 'sawtooth', .05, 900); tone(90, .3, 'square', .07, 40, .32);
  // her song (the drop lands as she slams in); the synth sting if it can't play
  let song = null;
  if (!muted){ song = new Audio('assets/mele.mp3'); song.volume = .85; song.play().catch(() => meleJam(.45)); }
  const shake = document.getElementById('app') || document.body; shake.classList.add('mshake'); setTimeout(() => shake.classList.remove('mshake'), 500);
  const close = () => { if (!el.isConnected || el.classList.contains('off')) return; el.classList.add('off'); setTimeout(() => el.remove(), 450);
    if (song){ const s0 = song; let v = s0.volume; const f = setInterval(() => { v -= .1; if (v <= 0){ clearInterval(f); s0.pause(); } else s0.volume = v; }, 50); } };
  el.onclick = close; setTimeout(close, 4600);
}

async function start(mode, core, challenge){
  await loveNote();
  stopRace();
  let word;
  try { word = await loadWord(core); } catch(e){ toast('COULD NOT LOAD WORD'); return; }
  clearScene();
  G = { mode, day: dayNum(), wi: core, word, guesses: [], landed: 0, done: false, challenge, busy: false };
  track(mode === 'daily' || mode === 'challenge' || mode === 'party' ? mode : 'practice');
  layout(); revealCore(); renderHUD(); showDock(true); closeOv();
  document.body.classList.add('ingame');
  setFB(`${ic('rocket')} Launch words close in meaning to the core!`, true);
  // resume an unfinished daily
  const prog = mode === 'daily' ? store.get('orbit:dp:' + G.day, null) : null;
  if (prog && Array.isArray(prog.gs) && prog.gs.length && prog.w === core){
    prog.gs.forEach(e => { G.guesses.push({key:e.key, name:e.name, s:e.s, rank:e.rank}); addPlanet(e, {instant:true}); });
    G.landed = G.guesses.length; renderHUD();
    setFB(`${ic('rocket')} Welcome back! ${maxG() - G.guesses.length} launches left.`, true);
  }
  sfx.start();
  setTimeout(() => { const i = $('#inp'); i && i.focus(); }, 60);
}
function revealCore(){
  const w = G.word.w.toUpperCase(); coreEl.style.fontSize = coreFont()+'px'; coreEl.textContent = '';
  let i = 0; clearInterval(revealCore.t);
  revealCore.t = setInterval(() => { coreEl.textContent = w.slice(0, ++i); tone(600+i*80,.04,'square',.03); if (i >= w.length) clearInterval(revealCore.t); }, 70);
  sunBoost = 1.3; burst(CX, CY, '#ffd23f', 60, .15); waves.push({x:CX, y:CY, t0:performance.now(), c:'#ffd23f', max:R});
}
function showDock(on){
  const row = $('#inrow');
  { const sh = $('#shint'); if (sh && !(on && G && G.sun && !G.amSun && G.hintN)) sh.hidden = true; }   // Sun Swap hints only while you're guessing
  if (on){
    row.innerHTML = `<input type="text" id="inp" placeholder="type a word…" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="24" enterkeyhint="go"><button class="btn" id="bLaunch">${ic('rocket')}LAUNCH</button>`;
    const i = $('#inp'); i.onkeydown = e => { if (e.key === 'Enter') launch(); else if (e.key.length === 1) sfx.key(); }; $('#bLaunch').onclick = launch;
  } else if (G && G.mode === 'mystery'){
    row.innerHTML = `<button class="btn wide" id="bRes" style="margin:0 0 8px;flex:2">${ic('starInk')}SEE RESULTS</button>${G.topShown ? '' : `<button class="btn ghost" id="bTop" style="margin:0 0 8px 8px;flex:1">${ic('sun')}TOP 10</button>`}`;
    $('#bRes').onclick = () => mysteryCard(); $('#bTop') && ($('#bTop').onclick = mysteryTop);
  } else { row.innerHTML = `<button class="btn wide" id="bRes" style="margin:0 0 8px">${ic('starInk')}SEE RESULTS</button>`; $('#bRes').onclick = () => G && G.mode === 'mystery' ? mysteryCard() : results(); }
}
function nope(msg){ setFB(msg); sfx.err(); const r = $('#inrow'); r.classList.remove('shake'); void r.offsetWidth; r.classList.add('shake'); const i=$('#inp'); i && i.select(); }

/* ---------------- BLUE MOON: the #1 word (or Mystery Sun on the first guess) ---------------- */
const BM_ICON = () => ICONS.bmoon || (ICONS.bmoon = sphereIcon('#9fd4ff'));
Object.defineProperty(ICONS, 'bmoonIc', { get: () => BM_ICON(), configurable: true });
// the big moon for the Blue Moon moment: 26px dithered sphere with craters
function bigMoon(){
  if (ICONS.bigMoon) return ICONS.bigMoon;
  const N = 26, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), r = 12.2, m = (N - 1) / 2;
  const pal = ['#1d3b8a', '#3a6fd0', '#5ab0ff', '#9fd4ff', '#d9ecff', '#ffffff'];
  const craters = [[-4, -3, 3.2], [4, 3, 2.4], [-2, 6, 1.8], [5, -5, 1.6], [-7, 2, 1.4]];
  for (let y = 0; y < N; y++) for (let i = 0; i < N; i++){
    const nx = (i - m) / r, ny = (y - m) / r, d = nx * nx + ny * ny; if (d > 1) continue;
    const nz = Math.sqrt(1 - d); let b = .25 + .85 * Math.max(0, -.5 * nx - .55 * ny + .67 * nz);
    for (const [cx, cy, cr] of craters){ const cd = Math.hypot(i - m - cx, y - m - cy); if (cd < cr) b -= .22 * (1 - cd / cr) + (cd < cr * .6 ? .06 : 0); else if (cd < cr + 1) b += .08; }
    x.fillStyle = pal[Math.max(0, Math.min(5, Math.floor(b * 5.99 + bayer(i, y) * .9)))]; x.fillRect(i, y, 1, 1);
  }
  return (ICONS.bigMoon = c.toDataURL());
}
function blueMoon(sub){
  store.set('orbit:bm', (store.get('orbit:bm', 0) || 0) + 1);
  if (typeof LOOK !== 'undefined') setTimeout(() => LOOK.checkUnlocks(), 3400);       // after the moon moment
  let el = document.getElementById('bmoon'); if (!el){ el = document.createElement('div'); el.id = 'bmoon'; document.body.appendChild(el); }
  el.innerHTML = `<div class="bm"><img src="${bigMoon()}" alt=""><b>BLUE MOON</b><span>${esc(sub)}</span></div>`;
  el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  // a tap only skips it after the first 2 seconds (a tap to put the phone keyboard away shouldn't kill the moment)
  const t0 = performance.now(); el.onclick = () => { if (performance.now() - t0 > 2000) el.classList.remove('on'); };
  clearTimeout(blueMoon.t); blueMoon.t = setTimeout(() => el.classList.remove('on'), 3200);
  // on phones, drop the keyboard so the whole moon is visible
  if (matchMedia('(pointer:coarse)').matches && document.activeElement && document.activeElement.tagName === 'INPUT') document.activeElement.blur();
  // a soft rising chime, and the sky lights up blue
  [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, .5, 'triangle', .05, 0, i * .09));
  tone(262, 1.2, 'sine', .04, 0, .1);
  sunBoost = 1.5; burst(CX, CY, '#9fd4ff', 90, .16); burst(CX, CY, '#ffffff', 30, .1); waves.push({ x: CX, y: CY, t0: performance.now(), c: '#9fd4ff', max: R * 1.6 });
}
// device id shared with the play counter
function deviceId(){ let id = null; try { id = localStorage.getItem('orbit:sid'); if (!id){ id = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()) + Date.now()).replace(/[^a-z0-9]/g, '').slice(0, 20); localStorage.setItem('orbit:sid', id); } } catch (e) {} return id || 'anon' + Math.floor(Math.random() * 1e9); }
// how many of today's players found these words. post=true records this finish (only the first counts)
async function rarity(day, keys, post, score){
  const url = (window.IN_DISCORD ? '/.proxy' : '') + '/api/found';
  try {
    const r = post ? await fetch(url, { method: 'POST', body: JSON.stringify({ day, id: deviceId(), keys, score }) })
                   : await fetch(`${url}?day=${day}&keys=${keys.join(',')}${score != null ? '&score=' + score : ''}`);
    return r.ok ? await r.json() : null;
  } catch (e) { return null; }
}
const RARE_MIN = 10;                                  // below this many players a percentage means nothing, so none is shown
const pct = (n, of) => { const v = n / of * 100; return v < 1 ? '<1%' : Math.round(v) + '%'; };
// the brag line: your rarest good find (top 60 words only, so a bad guess nobody else made doesn't count)
function rareFind(guesses, R){
  if (!R || R.players < RARE_MIN) return null;
  const good = guesses.filter(g => g.rank && g.rank <= 60 && R.found[g.key] != null).sort((a, b) => R.found[a.key] - R.found[b.key] || a.rank - b.rank);
  return good.length ? { g: good[0], p: pct(R.found[good[0].key], R.players), n: R.players } : null;
}
// "Enjoying ORBIT? Rate it on Dle Hunt": not inside Discord, and not again once tapped
const RATE_URL = 'https://dlehunt.com/game/orbit', KOFI_URL = 'https://ko-fi.com/akashdarwinbowse';   // (neither shows inside Discord)
const rateLine = () => window.IN_DISCORD || store.get('orbit:rated', false) ? '' :
  `<div class="center small" style="margin-top:10px"><a class="rate" href="${RATE_URL}" target="_blank" rel="noopener" onclick="store.set('orbit:rated', true)">★ Enjoying ORBIT? Rate it on Dle Hunt</a></div>`;
const kofiLine = () => window.IN_DISCORD ? '' :
  `<div class="center small" style="margin-top:8px"><a class="kofi" href="${KOFI_URL}" target="_blank" rel="noopener">☕ ORBIT is free and ad-free. Buy me a coffee on Ko-fi</a></div>`;
// share of today's other players you outscored (null until there are enough of them)
const beatPct = R => R && R.of >= RARE_MIN - 1 && R.beat != null ? Math.round(R.beat / R.of * 100) : null;
// the per-launch breakdown on the results screen: the list (WORDS tab) and the summary (STATS tab)
function launchList(){
  const gs = G.guesses.map(g => ({ ...g, pts: ptsOf(g.s) })).sort((a, b) => (a.rank || 9e9) - (b.rank || 9e9));
  return `<div class="bd">${gs.map(g => `<div><span class="w" style="color:${g.rank === 1 ? '#d9ecff' : TIER(g.s).c}">${ic(g.rank === 1 ? 'bmoonIc' : TIER(g.s).ic)}${esc(cap(g.name))}</span><span class="mute">${rankTxt(g)}</span><b>${g.pts}</b></div>`).join('')}</div>`;
}
function launchStats(){
  const gs = G.guesses.map(g => ({ ...g, pts: ptsOf(g.s) })), ranked = gs.filter(g => g.rank);
  const avg = ranked.length ? Math.round(ranked.reduce((a, g) => a + g.rank, 0) / ranked.length) : null;
  const best = ranked.slice().sort((a, b) => a.rank - b.rank)[0], worst = gs.slice().sort((a, b) => a.pts - b.pts)[0];
  const top = G.word.entries[0], gotTop = top && G.guesses.some(g => g.key === top.key);
  return `<div class="bdsum">${avg ? `<span>Average rank <b>#${avg.toLocaleString()}</b></span>` : ''}${best ? `<span>Best <b>${esc(cap(best.name))}</b></span>` : ''}${worst && worst !== best ? `<span>Weakest <b>${esc(cap(worst.name))}</b></span>` : ''}</div>
    ${top && !gotTop ? `<div class="center mute small" style="margin-top:6px">The #1 word was <b style="color:#d9ecff">${esc(top.name.toUpperCase())}</b></div>` : ''}`;
}
// tabs inside an overlay card: <div class="tabs"><button data-t=x>…</button></div> + <div class="tabp" data-p=x>…</div>
function wireTabs(){
  card.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
    card.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
    card.querySelectorAll('.tabp').forEach(p => p.classList.toggle('on', p.dataset.p === b.dataset.t));
    sfx && tone(520, .04, 'square', .025);
  });
}
function fillRarity(R){
  const head = document.getElementById('rhead'), box = document.getElementById('rarity'); if (!G) return;
  G.rarity = R;
  if (!R || R.players < RARE_MIN){
    if (head) head.innerHTML = R && R.players ? `<span class="mute">Rarity stats unlock at ${RARE_MIN} players · ${R.players} so far today</span>` : '';
    if (box) box.innerHTML = '';
    return;
  }
  const beat = beatPct(R), best = rareFind(G.guesses, R);
  if (head) head.innerHTML = beat != null ? `You beat <b>${beat}%</b> of today's players` : best ? `Only <b>${best.p}</b> of players found <b>${esc(best.g.name.toUpperCase())}</b>` : '';
  if (box) box.innerHTML = `<div class="sec">HOW RARE · ${R.players.toLocaleString()} PLAYERS TODAY</div>
    ${best ? `<div class="rare">Only <b>${best.p}</b> of players found <b>${esc(best.g.name.toUpperCase())}</b></div>` : ''}
    <div class="miss">${G.guesses.filter(g => g.rank && R.found[g.key] != null).sort((a, b) => R.found[a.key] - R.found[b.key]).map(g =>
      `<span class="chip" style="color:${TIER(g.s).c}">${esc(cap(g.name))} <span class="mute">${pct(R.found[g.key], R.players)}</span></span>`).join('')}</div>`;
}

function launch(){
  { const iv = $('#inp'); if (iv && !window.RACE_ON && /^grape\s*juice$/.test(iv.value.trim().toLowerCase())){ iv.value = ''; meleUnlock(); return; } }   // easter egg: "grape juice" brings in Mele
  if (window.RACE_ON) return raceWord();
  if (!G || G.done || G.busy) return;
  if (G.mode === 'mystery') return mysteryGuess();
  const i = $('#inp'), raw = i.value.trim();
  if (!raw) return;
  if (!/^[a-zA-ZÀ-ɏ][a-zA-ZÀ-ɏ '\-]{0,23}$/.test(raw)) return nope('Letters only, please!');
  const n = norm(raw);
  if (G.sun){ if (sunHitTest(raw)) return sunHit(); }   // Sun Swap: the word is hidden, so saying it (or a form of it) is the jackpot, not a "nope"
  else {
  if (n === G.word.core || n === norm(G.word.w + 's')) return nope("That's the core word itself!");
  { const ck = G.word.core, stem = ck.endsWith('e') && ck.length > 3 ? ck.slice(0,-1) : ck;
    if ((n.startsWith(stem) && n.length - stem.length <= 4) || (ck.startsWith(n) && ck.length - n.length <= 2)) return nope("That's just a form of the core word. Try another!"); } }
  const e = find(G.word, raw);
  if (!e){
    comets.push({x:CX, y:H+2, vx:(Math.random()<.5?-1:1)*.12, vy:-.16, l:1400});
    sfx.bounce(); setFB(`"${esc(raw.slice(0,18))}" isn't in our star chart. Check the spelling! No launch used.`);
    i.select(); return;
  }
  if (e.far){
    comets.push({x:CX, y:H+2, vx:(Math.random()<.5?-1:1)*.12, vy:-.16, l:1400});
    sfx.bounce(); setFB(`${esc(cap(e.name))} is too far from ${G.sun ? 'the sun' : esc(G.word.w.toUpperCase())}. Try something closer! No launch used.`);
    i.select(); return;
  }
  if (G.guesses.some(g => g.key === e.key)) return nope(`${esc(cap(e.name))} is already in orbit!`);
  const g = {key:e.key, name:e.name, s:e.s, rank:e.rank, fresh:true};
  G.guesses.push(g); i.value = ''; G.busy = true;
  if (G.mode === 'daily') store.set('orbit:dp:' + G.day, { w: G.wi, gs: G.guesses.map(x => ({key:x.key, name:x.name, s:x.s, rank:x.rank})) });
  setFB(''); sfx.launch();
  if (G.mode === 'party') partyLaunched(g);
  const p = addPlanet(e);
  p.onArrive = () => {
    G.busy = false; G.landed++; renderHUD();
    const tr = TIER(e.s);
    setFB(e.rank === 1 ? `${ic('bmoonIc')} <b style="color:#d9ecff">${esc(cap(e.name))}: BLUE MOON · #1 closest</b>` : `${ic(tr.ic)} ${esc(cap(e.name))}: ${tr.nm} · ${rankTxt(e)} closest${e.rank && e.rank<=3?' '+ic('ringed'):''}`, true);
    if (e.rank === 1) blueMoon(`${cap(e.name)} is the #1 closest word`);
    if (G.guesses.length >= maxG()) finish();
    else { const ii = $('#inp'); ii && ii.focus(); }
  };
  renderHUD();
}

function finish(){
  if (G.mode === 'party'){ G.done = true; partyDone(); return; }
  G.done = true; showDock(false);
  const total = G.guesses.reduce((a,g)=>a+ptsOf(g.s),0);
  if (G.mode === 'daily'){
    store.set('orbit:dp:'+G.day, null);
    store.set('orbit:d:'+G.day, {g:G.guesses.map(g=>g.key), gs:G.guesses.map(g=>({key:g.key,name:g.name,s:g.s,rank:g.rank})), total});
    if (window.DISCORD && DISCORD.report) DISCORD.report({ mode: 'daily', day: G.day, score: total, best: bestRank(G.guesses), grid: G.guesses.map(g => TIERG(g).em).join(''), ranks: G.guesses.map(g => g.rank || 0), words: G.guesses.map(g => g.name) });
    const st = store.get('orbit:stats', {played:0,streak:0,best:0,last:0});
    if (st.last !== G.day){ st.played++; st.streak = st.last === G.day-1 ? st.streak+1 : 1; st.last = G.day; st.best = Math.max(st.best,total); store.set('orbit:stats', st);
      if (typeof LOOK !== 'undefined') LOOK.best('bs', st.streak); }

    G.rarityP = rarity(G.day, G.guesses.filter(g => g.rank).map(g => g.key), true, total);
  }
  setTimeout(() => {
    const got = new Set(G.guesses.map(g=>g.key));
    G.word.entries.slice(0,10).filter(e => !got.has(e.key)).slice(0,5).forEach((e,i) => setTimeout(() => addPlanet(e, {ghost:true}), i*180));
    if (G.challenge) G.challenge.g.forEach(k => { const e = G.word.byKey.get(k) || (DATA.vocab.has(k) ? {key:k,name:k,s:FAR_S,rank:null} : null); if (e && !got.has(e.key)) addPlanet(e, {ghost:true, friend:true, instant:true}); });
    sfx.win(); sunBoost = 1.5; waves.push({x:CX, y:CY, t0:performance.now(), c:'#ffd23f', max:R*1.1});
  }, 500);
  // the results open by themselves once the finale has played, unless you already opened them (SEE RESULTS):
  // then this timer is cancelled, so the panel doesn't open a second time over the one you're reading
  const g0 = G; G.resT = setTimeout(() => { if (G === g0) results(); }, 1800);
}

function goHome(){
  if (window.RACE_ON) stopRace();
  G = null; clearScene(); renderHUD(); showDock(true); const i = $('#inp'); if (i) i.disabled = true; setFB('');
  document.body.classList.remove('ingame'); intro();
}
/* ---------------- overlay screens ---------------- */
const ov = $('#ov'), card = $('#card');
// every overlay screen gets a small back arrow in its corner (except the main menu: pass back=false).
// It does what that screen's own back/leave/menu button does, or goes to the menu.
const OV_BACK = '#xBack,#pkBack,#pBack,#lcBackM,#lcLeaveL,#pLeave,#bMHome,#bRHome,#rHome,#bOk';
function openOv(html, back){
  if (typeof hideHome === 'function') hideHome();
  card.classList.remove('cz');
  card.innerHTML = html; card.style.transform = ''; ov.classList.add('on'); card.scrollTop = 0;
  if (back === false || card.querySelector('#bDaily') || /Couldn't load the word data/.test(html)) return;   // main menu / load error: nowhere to go back to
  const b = document.createElement('button'); b.className = 'ovback'; b.title = 'Back'; b.setAttribute('aria-label', 'Back'); b.textContent = '◀';
  b.onclick = () => { if (typeof back === 'function') return back(); const own = card.querySelector(OV_BACK); if (own) return own.click(); (G || window.RACE_ON) ? goHome() : intro(); };
  card.prepend(b);
}
function closeOv(){ ov.classList.remove('on'); if (typeof hideHome === 'function') hideHome(); }
card.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; const r = card.getBoundingClientRect();
  const x = (e.clientX-r.left)/r.width - .5, y = (e.clientY-r.top)/r.height - .5;
  card.style.transition = 'transform .12s'; card.style.transform = `rotateY(${x*9}deg) rotateX(${-y*9}deg)`; });
card.addEventListener('pointerleave', () => { card.style.transition = ''; card.style.transform = ''; });
let cdTimer = null;
function tickCD(){ clearInterval(cdTimer); cdTimer = setInterval(() => { const c = $('#cd'); if (c) c.textContent = untilMidnight(); }, 1000); }

async function intro(){
  if (window.RACE_ON) stopRace();
  if (!DATA.days){ openOv(`<div class="logo"><h1>ORBIT</h1><div class="sub">LOADING STAR CHARTS…</div></div>`, false);
    if (await BOOT === 'fail'){ openOv(`<div class="logo"><h1>ORBIT</h1></div><p class="center">Couldn't load the word data.<br><span class="mute small">If you opened index.html straight from your computer, run it from a web server instead (see README).</span></p>`); return; } }
  const n = dayNum(), done = store.get('orbit:d:'+n, null), st = store.get('orbit:stats', {played:0,streak:0,best:0});
  const ch = CHALLENGE;
  const streakNow = st.streak && (st.last === n || st.last === n - 1) ? st.streak : 0;
  if (!(typeof homeIntro === 'function' && homeIntro({ n, done, st, ch }))) openOv(`
    <div class="logo"><h1>ORBIT</h1><div class="sub">GUESS WHAT'S CLOSEST TO THE CORE</div></div>
    ${streakNow ? `<div class="center" style="margin:-4px 0 10px"><span class="streakpill">${ic('fire')}${streakNow} DAY STREAK</span></div>` : ''}
    ${ch ? `<div class="banner">${ic('swords')} <b>${esc(ch.n||'A friend')}</b> challenged you!<br><span class="mute">They scored <b style="color:var(--amber)">${ch.t}</b>. Same core word. Can you beat it?</span></div>` : ''}
    <div class="steps">
      <div>${ic('sun')}<span>A word sits at the <b style="color:var(--amber)">core</b>.</span></div>
      <div>${ic('rocket')}<span>Launch <b>8 words</b>. The closer in meaning, the tighter they orbit.</span></div>
      <div>${ic('fire')}<span>Tighter orbit = more points. Find the closest words to win.</span></div>
    </div>
    ${ch ? `<button class="btn pink wide" id="bCh">${ic('swordsInk')}ACCEPT CHALLENGE</button>` : ''}
    <button class="btn wide" id="bDaily">${ic('play')}${done ? 'VIEW TODAY\'S ORBIT' : 'PLAY DAILY #'+n}</button>
    <button class="btn wide mys" id="bMys">${ic('sun')}${store.get('orbit:m:'+n, null) ? 'MYSTERY SUN · SEE RESULT' : 'MYSTERY SUN #'+n}</button>
    <button class="btn alt wide" id="bUnl">${ic('inf')}UNLIMITED · CATEGORIES · RACE</button>
    <button class="btn pink wide" id="bParty">${ic('swordsInk')}PARTY · PLAY WITH FRIENDS</button>
    <button class="btn ghost wide" id="bExtras">EXTRAS<span class="new">NEW</span></button>
    <button class="btn ghost wide czbtn" id="bCz">CUSTOMIZE${czDot()}</button>
    <div class="center mute small" style="margin-top:12px"><span class="nw">Played ${st.played}</span> · <span class="nw">Streak ${st.streak}</span> · <span class="nw">Best ${st.best}</span>${store.get('orbit:bm', 0) ? `<br><span class="nw" style="color:#9fd4ff"><img class="pi" src="${BM_ICON()}" alt="" style="height:1em;vertical-align:-2px;margin-right:4px">${store.get('orbit:bm', 0)} Blue Moon${store.get('orbit:bm', 0) > 1 ? 's' : ''}</span>` : ''}<br>Next daily in <span id="cd">${untilMidnight()}</span></div>
    ${window.XMAS && XMAS.inSeason() ? `<div class="center" style="margin-top:10px"><button class="xsw${XMAS.on ? '' : ' off'}" id="bXsw">${document.getElementById('bXmas') ? document.getElementById('bXmas').innerHTML : ''}<span>SNOW ${XMAS.on ? 'ON' : 'OFF'}</span></button></div>` : ''}
    ${window.IN_DISCORD ? `<div class="center small" id="dcLine" style="margin-top:10px;color:var(--teal)">${window.DISCORD && DISCORD.line ? esc(DISCORD.line()) : 'Signing in to Discord…'}</div>` : ''}
    <div class="center mute small" style="margin-top:8px">${window.IN_DISCORD ? '' : `<a href="${RATE_URL}" target="_blank" rel="noopener" class="rate" onclick="store.set('orbit:rated', true)">★ Rate ORBIT</a> · <a href="${KOFI_URL}" target="_blank" rel="noopener" class="kofi">☕ Support</a> · `}<a href="privacy.html" style="color:inherit">Privacy</a> · <a href="terms.html" style="color:inherit">Terms</a></div>`);
  tickCD();
  // wire the buttons of the menu that's actually showing: the hidden classic card can still hold an old #bDaily,
  // and binding that one left the home's SEE RESULTS / PLAY dead until another menu replaced the card
  const root = typeof HOME !== 'undefined' && HOME.on ? document.getElementById('home') : $('#card');
  const on = (id, fn) => { const b = root && root.querySelector('#' + id); if (b) b.onclick = fn; };
  // the Christmas switch, reachable from the phone menu too (the top bar sits behind the menu card there)
  on('bXsw', () => { XMAS.toggle(); const b = root.querySelector('#bXsw'); if (b){ b.classList.toggle('off', !XMAS.on); b.querySelector('span').textContent = 'SNOW ' + (XMAS.on ? 'ON' : 'OFF'); } });
  if (ch) on('bCh', () => start('challenge', ch.w, ch));
  on('bDaily', () => done ? restoreDaily(n, done) : start('daily', dailyWord(n)));
  on('bUnl', picker);
  on('bMys', () => startMystery());
  on('bExtras', extrasMenu);
  on('bParty', () => partyMenu());
  on('bCz', () => customize());
  if (ROOM_LINK){ const c = ROOM_LINK; ROOM_LINK = null; partyMenu(c); }
  else if (typeof LC_LINK !== 'undefined' && LC_LINK){ const c = LC_LINK; LC_LINK = null; lastCall(c, () => partyMenu()); }
  else if (GO_LINK){ const g = GO_LINK; GO_LINK = null; history.replaceState(null, '', location.pathname);   // home-screen shortcuts
    if (g === 'daily') { const b = root && root.querySelector('#bDaily'); b && b.click(); } else if (g === 'mystery') startMystery(); else if (g === 'lastcall') lastCall('', intro); }
}
// side games that aren't ORBIT itself
function extrasMenu(){
  openOv(`<div class="logo"><h1 style="font-size:34px">EXTRAS</h1><div class="sub">SIDE GAMES</div></div>
    <button class="btn wide lcb" id="xLC">LAST CALL · BLUFF BAR<span class="new">NEW</span></button>
    <div class="center mute small" style="margin:-4px 0 12px">A bluffing trivia game at a PS1 bar. Solo or up to 6 friends.</div>
    <button class="btn ghost wide" id="xBack">◀ BACK</button>`);
  $('#xLC').onclick = () => lastCall('', extrasMenu); $('#xBack').onclick = intro;
}
function unlimited(packId){
  packId = packId || store.get('orbit:pack', 'all');
  const today = dailyWord(dayNum()), pool = (DATA.packs[packId] || DATA.packs.all).cores; let w;
  do { w = pool[Math.floor(Math.random()*pool.length)]; } while (w === today && pool.length > 1);
  start('unlimited', w);
}
/* ---------------- Mystery Sun ----------------
   A second daily: the core word is hidden. Clue words orbit it (closer clues orbit tighter).
   You get 6 guesses; every wrong guess still lands at its real distance and reveals a closer clue. */
const MYS_CLUE_RANKS = [300, 130, 55, 22, 9, 3], MYS_PTS = [100, 80, 60, 45, 30, 20];
const MYS_SKIP = new Set('she her hers him his they them their theirs there here this that these those what when where which while whom whose with from into onto than then also just like some more most very much only over such even make made does done being been were would could should about your yours ours mine have having want wants thing things stuff really maybe everything everyone everybody something someone somebody anything anyone anybody nothing nobody whatever whenever wherever lots kind kinda sort once twice trying alright okay yeah gonna wanna amazing awesome wonderful great good nice cool pretty dich booty right meant especially actually basically probably usually going planned outside '.trim().split(/\s+/));
function mysteryWord(n){ const L = DATA.days.length; let w = DATA.days[(n - 1 + 61) % L]; if (w === dailyWord(n)) w = DATA.days[(n + 61) % L]; return w; }
function mysteryClues(W){
  const ck = W.core, used = new Set(), out = [];
  for (const target of MYS_CLUE_RANKS){
    for (let i = Math.min(target, W.entries.length) - 1; i < W.entries.length; i++){
      const e = W.entries[i]; if (!e || used.has(e.key) || e.key.length < (target >= 200 ? 5 : 4) || MYS_SKIP.has(e.name.toLowerCase())) continue;
      if (e.key.slice(0, 4) === ck.slice(0, 4) || e.key.includes(ck) || ck.includes(e.key)) continue;     // no giveaways
      if (out.some(o => o.key.slice(0, 4) === e.key.slice(0, 4))) continue;                              // no near-duplicate clues
      used.add(e.key); out.push(e); break;
    }
  }
  return out;
}
function mysteryHit(raw){
  const n = norm(raw), ck = G.word.core, stem = ck.endsWith('e') && ck.length > 3 ? ck.slice(0, -1) : ck;
  if (n === ck || n === norm(G.word.w + 's')) return true;
  if (DATA.aliases[n] && norm(DATA.aliases[n]) === ck) return true;
  return n.startsWith(stem) && n.length - stem.length <= 3 && n.length >= ck.length;      // plurals and simple forms count
}
async function startMystery(){
  const n = dayNum(), saved = store.get('orbit:m:' + n, null);
  await loveNote(); stopRace();
  const core = mysteryWord(n); let word;
  try { word = await loadWord(core); } catch(e){ toast('COULD NOT LOAD WORD'); return; }
  clearScene();
  track('mystery');
  G = { mode: 'mystery', day: n, wi: core, word, guesses: [], landed: 0, done: false, busy: false, score: 0, clues: mysteryClues(word), shown: 0 };
  layout(); coreEl.style.fontSize = Math.round(coreFont() * 1.8) + 'px'; coreEl.textContent = '?';
  renderHUD(); showDock(true); closeOv(); document.body.classList.add('ingame');
  const prog = saved ? { gs: saved.gs } : store.get('orbit:mp:' + n, null);
  const showClue = instant => { const c = G.clues[G.shown++]; if (c) addPlanet(c, { color: '#c79bff', quiet: true, noPts: true, instant, from: 'edge' }); };
  showClue(false); setTimeout(() => G && G.mode === 'mystery' && G.shown < 2 && showClue(false), 450);
  G.showClue = showClue;
  if (prog && Array.isArray(prog.gs) && prog.gs.length){
    G.shown = 0; clearScene(); showClue(true); showClue(true);
    prog.gs.forEach(g => { G.guesses.push(g); if (g.rank && !g.hit) addPlanet(g, { instant: true, noPts: true }); if (!g.hit) showClue(true); });
    G.landed = G.guesses.length;
    if (saved){ G.done = true; G.score = saved.score; if (saved.won) revealMystery(true); else coreEl.textContent = word.w.toUpperCase(); renderHUD(); showDock(false);
      if (window.DISCORD && DISCORD.report) DISCORD.report({ mode: 'mystery', day: n, won: !!saved.won, k: saved.gs.length, grid: saved.gs.map(g => g.hit ? '☀️' : g.far ? '🧊' : TIER(g.s).em).join(''), words: saved.gs.map(g => g.name) });
      setTimeout(() => G && G.mode === 'mystery' && mysteryCard(), 600); return; }
    renderHUD();
  }
  setFB(`${ic('sun')} Guess the hidden word. The clues orbit it: closer clues orbit tighter.`, true);
  sfx.start(); setTimeout(() => { const i = $('#inp'); i && i.focus(); }, 60);
}
function revealMystery(quiet){
  const w = G.word.w.toUpperCase(); coreEl.textContent = ''; coreEl.style.fontSize = coreFont() + 'px';
  if (quiet){ coreEl.textContent = w; return; }
  let i = 0; clearInterval(revealCore.t);
  revealCore.t = setInterval(() => { coreEl.textContent = w.slice(0, ++i); tone(600 + i * 80, .04, 'square', .03); if (i >= w.length) clearInterval(revealCore.t); }, 70);
  sunBoost = 1.6; shakeT = 300; burst(CX, CY, '#ffd23f', 110, .2); waves.push({ x: CX, y: CY, t0: performance.now(), c: '#ffd23f', max: R * 1.4 });
}
function mysteryGuess(){
  const i = $('#inp'), raw = i.value.trim(); if (!raw) return;
  if (!/^[a-zA-ZÀ-ɏ][a-zA-ZÀ-ɏ '\-]{0,23}$/.test(raw)) return nope('Letters only, please!');
  const save = () => store.set('orbit:mp:' + G.day, { gs: G.guesses.map(g => ({ key: g.key, name: g.name, s: g.s, rank: g.rank, hit: !!g.hit, far: !!g.far })) });
  if (mysteryHit(raw)){
    const g = { key: G.word.core, name: G.word.w, s: 100, rank: 0, hit: true, fresh: true };
    G.guesses.push(g); G.landed = G.guesses.length; i.value = '';
    G.score = MYS_PTS[G.guesses.length - 1] || 10; G.done = true; save();
    revealMystery(false); sfx.land(100); setFB(`${ic('ringed')} <b>${esc(G.word.w.toUpperCase())}</b>! Solved in ${G.guesses.length}/6.`, true);
    renderHUD(); return setTimeout(() => mysteryEnd(true), 1500);
  }
  const e = find(G.word, raw);
  if (!e) return nope(`Hmm, I don't know "${esc(raw)}". Try another word.`);
  if (G.guesses.some(g => g.key === e.key)) return nope(`You already tried ${esc(cap(e.name))}!`);
  if (G.clues.some(c => c.key === e.key)) return nope(`${esc(cap(e.name))} is a clue, not the answer!`);
  const g = { key: e.key, name: e.name, s: e.far ? 4 : e.s, rank: e.far ? null : e.rank, far: !!e.far, fresh: true };
  G.guesses.push(g); i.value = ''; save();
  if (e.far){ comets.push({ x: CX, y: H + 2, vx: (Math.random() < .5 ? -1 : 1) * .12, vy: -.16, l: 1400 }); sfx.bounce();
    G.landed = G.guesses.length; afterMiss(`${ic('pFar')} ${esc(cap(e.name))} is ice cold.`); }
  else { G.busy = true; sfx.launch(); const p = addPlanet(e, { noPts: true });
    p.onArrive = () => { G.busy = false; G.landed = G.guesses.length; const tr = TIER(e.s); afterMiss(`${ic(tr.ic)} ${esc(cap(e.name))}: not it, but ${tr.nm.toLowerCase()} (${rankTxt(e)}).`); }; }
  renderHUD();
}
function afterMiss(msg){
  renderHUD();
  if (G.guesses.length >= 6){ G.done = true; G.score = 0;
    store.set('orbit:m:' + G.day, { won: false, score: 0, gs: G.guesses.map(g => ({ key: g.key, name: g.name, s: g.s, rank: g.rank, hit: !!g.hit, far: !!g.far })) });
    store.set('orbit:mp:' + G.day, null); coreEl.textContent = G.word.w.toUpperCase(); sfx.err();
    setFB(`${msg} The sun was <b>${esc(G.word.w.toUpperCase())}</b>.`, true); showDock(false); return setTimeout(() => mysteryEnd(false), 1400); }
  G.showClue(false);
  setFB(`${msg} New clue in orbit! ${6 - G.guesses.length} guesses left.`, true);
  const ii = $('#inp'); ii && ii.focus();
}
function mysteryEnd(won){
  showDock(false);
  const k = G.guesses.length, n = G.day;
  if (won && !store.get('orbit:m:' + n, null) && typeof LOOK !== 'undefined') LOOK.bump('mw');
  if (won){ store.set('orbit:m:' + n, { won: true, score: G.score, gs: G.guesses.map(g => ({ key: g.key, name: g.name, s: g.s, rank: g.rank, hit: !!g.hit, far: !!g.far })) }); store.set('orbit:mp:' + n, null); }
  const em = G.guesses.map(g => g.hit ? '☀️' : g.far ? '🧊' : TIER(g.s).em).join('');
  if (!G.reported && window.DISCORD && DISCORD.report){ G.reported = true; DISCORD.report({ mode: 'mystery', day: n, won, k, grid: em, words: G.guesses.map(g => g.name) }); }
  mysteryCard(won);
}
// the Mystery Sun results card (also what SEE RESULTS opens after a Mystery Sun)
function mysteryCard(won = G.guesses.some(g => g.hit)){
  const k = G.guesses.length, n = G.day, em = G.guesses.map(g => g.hit ? '☀️' : g.far ? '🧊' : TIER(g.s).em).join('');
  openOv(`
    <div class="logo"><h1 style="font-size:28px">MYSTERY SUN #${n}</h1><div class="sub">${won ? `SOLVED IN ${k}/6 · ${G.score} PTS` : 'THE SUN STAYED HIDDEN'}</div></div>
    <div class="center" style="font-size:34px;margin:6px 0 12px;font-family:'Press Start 2P',monospace;color:var(--amber)">${esc(G.word.w.toUpperCase())}</div>
    <div class="sec">THE CLUES</div>
    <div class="miss">${G.clues.slice(0, G.shown).map(c => `<span class="chip" style="color:#c79bff">${esc(cap(c.name))} <span class="mute">${rankTxt(c)}</span></span>`).join('')}</div>
    <div class="sec">THE 10 CLOSEST WORDS</div>
    <div class="miss">${G.word.entries.slice(0, 10).map(e => `<span class="chip">${esc(cap(e.name))}</span>`).join('')}</div>
    <div style="margin-top:16px">
      <button class="btn wide" id="bMShare">${ic('share')}SHARE RESULT</button>
      <button class="btn ghost wide" id="bMView">${ic('ringed')}VIEW MY ORBIT</button>
      <button class="btn alt wide" id="bMHome">${ic('play')}BACK TO MENU</button>
    </div>
    <div class="center mute small" style="margin-top:8px">Next Mystery Sun in <span id="cd">${untilMidnight()}</span></div>
    ${rateLine()}`);
  tickCD();
  $('#bMShare').onclick = () => typeof shareMysteryCard === 'function' ? shareMysteryCard(won) : share(`ORBIT Mystery Sun #${n} ${won ? k : 'X'}/6\n${em}\n${baseURL()}`);
  $('#bMHome').onclick = goHome;
  $('#bMView').onclick = () => { closeOv(); showDock(false); setFB(`${ic('ringed')} Your Mystery Sun orbit. Tap <b>TOP 10</b> to drop the closest words in too.`, true); };
}
// after a Mystery Sun: put the 10 closest words into the orbit so you can look around
function mysteryTop(){
  if (!G || G.mode !== 'mystery' || !G.done || G.topShown) return; G.topShown = true;
  const have = new Set([...G.guesses.map(g => g.key), ...G.clues.slice(0, G.shown).map(c => c.key)]);
  G.word.entries.slice(0, 10).filter(e => !have.has(e.key)).forEach((e, i) => setTimeout(() => G && G.mode === 'mystery' && addPlanet(e, { color: '#ffe9a8', quiet: true, noPts: true, from: 'edge' }), i * 120));
  sfx.launch(); showDock(false); setFB(`${ic('sun')} The 10 closest words to <b>${esc(G.word.w.toUpperCase())}</b> are in orbit now.`, true);
}

function picker(){
  if (typeof init3D === 'function') init3D();
  const cur = store.get('orbit:pack', 'all');
  openOv(`
    <div class="logo"><h1 style="font-size:34px">PLAY</h1><div class="sub">PICK A CATEGORY AND A MODE</div></div>
    <div class="sec">CATEGORY</div>
    <div class="pick">${Object.entries(DATA.packs).map(([k, p]) => `<button class="btn ${k === cur ? '' : 'ghost'} pk" data-k="${k}">${esc(p.name.toUpperCase())}</button>`).join('')}</div>
    <div class="sec">MODE · ${esc((DATA.packs[cur] || DATA.packs.all).name.toUpperCase())}</div>
    <button class="btn alt wide" id="pkOrbit">${ic('inf')}ORBIT · 8 LAUNCHES</button>
    <button class="btn pink wide" id="pkRace">${ic('rocket')}RACE · VS 3 BOTS</button>
    <button class="btn ghost wide" id="pkBack">◀ BACK</button>`);
  document.querySelectorAll('.pk').forEach(b => b.onclick = () => { store.set('orbit:pack', b.dataset.k); tone(700,.05); picker(); });
  $('#pkOrbit').onclick = () => unlimited(store.get('orbit:pack', 'all'));
  $('#pkRace').onclick = () => startSoloRace(store.get('orbit:pack', 'all'));
  $('#pkBack').onclick = intro;
}
// Inside Discord: today's Daily / Mystery Sun finished on another device (phone vs laptop keep separate progress) is
// written into this device's save, so it shows as played (with the same board) instead of a fresh run.
async function orbitRemote(j){
  const n = j.day; if (n !== dayNum()) return;
  let changed = false;
  try {
    if (j.daily && Array.isArray(j.daily.words) && j.daily.words.length && !store.get('orbit:d:' + n, null)){
      const W = await loadWord(dailyWord(n));
      const gs = j.daily.words.map(w => find(W, w)).filter(e => e && !e.far).map(e => ({ key: e.key, name: e.name, s: e.s, rank: e.rank }));
      if (gs.length){
        store.set('orbit:d:' + n, { g: gs.map(g => g.key), gs, total: j.daily.score, remote: true }); store.set('orbit:dp:' + n, null);
        const st = store.get('orbit:stats', { played: 0, streak: 0, best: 0, last: 0 });
        if (st.last !== n){ st.played++; st.streak = st.last === n - 1 ? st.streak + 1 : 1; st.last = n; st.best = Math.max(st.best, j.daily.score); store.set('orbit:stats', st); }
        changed = 'daily';
      }
    }
    if (j.mystery && Array.isArray(j.mystery.words) && j.mystery.words.length && !store.get('orbit:m:' + n, null)){
      const W = await loadWord(mysteryWord(n)), grid = [...String(j.mystery.grid || '').replace(/\uFE0F/g, '')];
      const gs = j.mystery.words.map((w, i) => { const hit = grid[i] === '☀', e = !hit && find(W, w);
        return hit ? { key: W.core, name: W.w, s: 100, rank: 0, hit: true, far: false } : e && !e.far ? { key: e.key, name: e.name, s: e.s, rank: e.rank, hit: false, far: false } : { key: norm(w), name: w, s: 0, rank: 0, hit: false, far: true }; });
      store.set('orbit:m:' + n, { won: !!j.mystery.won, score: j.mystery.won ? (MYS_PTS[gs.length - 1] || 10) : 0, gs, remote: true }); store.set('orbit:mp:' + n, null);
      changed = changed || 'mystery';
    }
  } catch (e){ console.warn('[orbit] could not apply results from another device', e); return; }
  if (!changed) return;
  toast('TODAY\'S RESULT FROM YOUR OTHER DEVICE IS LOADED');
  // on a menu: redraw it so it says VIEW TODAY'S ORBIT; mid-way through a fresh copy of that game: show the real one
  if (G && !G.done && G.mode === 'daily' && store.get('orbit:d:' + n, null)) restoreDaily(n, store.get('orbit:d:' + n));
  else if (G && !G.done && G.mode === 'mystery' && store.get('orbit:m:' + n, null)) startMystery();
  else if (!document.body.classList.contains('ingame') && !document.body.classList.contains('inparty')) intro();
}
async function restoreDaily(n, saved){
  document.body.classList.add('ingame');
  stopRace();
  let word; try { word = await loadWord(dailyWord(n)); } catch(e){ toast('COULD NOT LOAD WORD'); return; }
  clearScene();
  G = { mode:'daily', day:n, wi:dailyWord(n), word, guesses: [], landed: 0, done: true };
  layout(); coreEl.style.fontSize = coreFont()+'px'; coreEl.textContent = G.word.w.toUpperCase();
  (saved.gs || saved.g.map(k => G.word.byKey.get(k)).filter(Boolean)).forEach(e => { G.guesses.push({key:e.key,name:e.name,s:e.s,rank:e.rank}); addPlanet(e, {instant:true}); });
  G.landed = G.guesses.length;
  const got = new Set(saved.g); G.word.entries.slice(0,10).filter(e=>!got.has(e.key)).slice(0,5).forEach(e => addPlanet(e,{ghost:true,instant:true}));
  renderHUD(); showDock(false); setFB(''); results();
  // inside Discord: make sure today's result is in the channel's post (the server ignores repeats)
  if (window.DISCORD && DISCORD.report) DISCORD.report({ mode: 'daily', day: n, score: saved.total ?? G.guesses.reduce((a, g) => a + ptsOf(g.s), 0), best: bestRank(G.guesses), grid: G.guesses.map(g => TIERG(g).em).join(''), ranks: G.guesses.map(g => g.rank || 0), words: G.guesses.map(g => g.name) });
}

function results(){
  clearTimeout(G.resT); G.resT = 0;
  const total = G.guesses.reduce((a,g)=>a+ptsOf(g.s),0), max = bestPossible();
  if (total >= max && !G.pfDone && typeof LOOK !== 'undefined'){ G.pfDone = true; const k = G.mode === 'daily' ? 'orbit:pf:' + G.day : null;   // a perfect game (once per daily)
    if (!k || !store.get(k, false)){ if (k) store.set(k, true); LOOK.bump('pf'); } }
  const got = new Set(G.guesses.map(g=>g.key));
  const top = G.word.entries.slice(0,10);
  const label = G.mode === 'daily' ? `ORBIT #${G.day}` : 'ORBIT';
  const ch = G.challenge;
  let vs = '';
  if (ch){
    const win = total > ch.t, tie = total === ch.t;
    vs = `<div class="sec">HEAD TO HEAD</div>
      <div class="vs"><div><span class="mute small">YOU</span><b style="color:var(--amber)">${total}</b></div><div class="x">VS</div><div><span class="mute small">${esc((ch.n||'FRIEND').toUpperCase())}</span><b style="color:#c79bff">${ch.t}</b></div></div>
      <div class="verdict" style="color:${win?'var(--teal)':tie?'var(--amber)':'var(--pink)'}">${win?ic('trophy')+'YOU WIN!':tie?ic('star')+'TIE!':ic('skull')+'THEY WIN'}</div>
      <div class="sec">THEIR WORDS</div><div class="miss">${ch.g.map(k => { const e=G.word.byKey.get(k) || (DATA.vocab.has(k) ? {key:k,name:k,s:FAR_S} : null); return e ? `<span class="chip ${got.has(e.key)?'got':''}" style="color:#c79bff">${ic('pFriend')}${esc(cap(e.name))} ${ptsOf(e.s)}</span>` : ''; }).join('')}</div>`;
  }
  const daily = G.mode === 'daily';
  openOv(`
    <div class="center"><span class="tag">${daily?'DAILY #'+G.day+' COMPLETE':G.mode==='challenge'?'CHALLENGE COMPLETE':'RUN COMPLETE'}</span></div>
    <div class="center rsword">${ic('sun','style="height:20px;vertical-align:-4px;margin-right:8px"')}${esc(G.word.w.toUpperCase())}</div>
    <div class="big">${total}<small> / ${max}</small></div>
    <div class="grid">${G.guesses.map((g,i) => ic(g.rank === 1 ? 'bmoonIc' : TIER(g.s).ic, `style="animation-delay:${.15+i*.09}s"`)).join('')}</div>
    ${total >= max ? `<div class="bmline" style="color:var(--amber)">${ic('star')}PERFECT · THE TOP ${maxG()} WORDS</div>` : ''}
    ${G.guesses.some(g => g.rank === 1) ? `<div class="bmline"><img class="pi" src="${BM_ICON()}" alt="">BLUE MOON · YOU FOUND THE #1 WORD</div>` : ''}
    ${daily ? '<div id="rhead" class="rhead"><span class="mute">Checking how you did against everyone…</span></div>' : ''}
    ${ch ? vs.split('<div class="sec">THEIR WORDS</div>')[0] : ''}
    <div class="rbtns">
      <button class="btn" id="bShare">${ic('share')}SHARE</button>
      <button class="btn pink" id="bChal">${ic('swordsInk')}CHALLENGE</button>
    </div>
    <div id="chalBox" style="display:none">
      <input type="text" class="namein" id="nm" placeholder="your name" maxlength="14" value="${esc(store.get('orbit:name',''))}">
      <button class="btn pink wide" id="bCopyCh">COPY CHALLENGE LINK</button>
    </div>
    <div class="tabs"><button data-t="w" class="on">WORDS</button><button data-t="s">STATS</button><button data-t="m">MORE</button></div>
    <div class="tabp on" data-p="w">
      <div class="sec">YOUR LAUNCHES</div>${launchList()}
      <div class="sec">THE 10 CLOSEST WORDS</div>
      <div class="miss">${top.map(e => `<span class="chip ${got.has(e.key)?'got':''}">${got.has(e.key)?ic('check'):''}${esc(cap(e.name))}</span>`).join('')}</div>
    </div>
    <div class="tabp" data-p="s">
      ${daily ? '<div id="rarity"></div>' : ''}
      <div class="sec">YOUR ROUND</div>${launchStats()}
      ${ch ? '<div class="sec">THEIR WORDS</div>' + vs.split('<div class="sec">THEIR WORDS</div>')[1] : ''}
    </div>
    <div class="tabp" data-p="m">
      ${daily ? `<div class="center mute small" style="margin-top:10px">Next daily in <span id="cd">${untilMidnight()}</span></div>` : ''}
      ${rateLine()}${kofiLine()}
    </div>
    <button class="btn alt wide" id="bAgain" style="margin-top:14px">${ic('inf')}${G.mode === 'unlimited' ? 'PLAY AGAIN' : 'PLAY PRACTICE'}</button>
    <button class="btn ghost wide" id="bView">${ic('ringed')}VIEW MY ORBIT</button>
    <button class="btn ghost wide" id="bRHome">${ic('play')}BACK TO MENU</button>`);
  wireTabs();
  tickCD();
  if (G.mode === 'daily'){ const g0 = G; (G.rarityP || (G.rarityP = rarity(G.day, G.guesses.filter(g => g.rank).map(g => g.key), true, G.guesses.reduce((a, g) => a + ptsOf(g.s), 0)))).then(R => G === g0 && fillRarity(R)); }
  const grid = G.guesses.map(g => TIERG(g).em).join('');   // real emoji in share text so it works in any chat
  $('#bShare').onclick = () => typeof shareOrbitCard === 'function' ? shareOrbitCard() : share(`${label} 🪐 ${total}/${max}\n${grid}\n${baseURL()}`);
  $('#bChal').onclick = () => { const b = $('#chalBox'); b.style.display = b.style.display === 'block' ? 'none' : 'block'; if (b.style.display === 'block') $('#nm').focus(); };
  $('#bCopyCh').onclick = () => {
    const name = $('#nm').value.trim().slice(0,14); store.set('orbit:name', name);
    const url = shareLink('c', b64e({n:name, w:G.wi, g:G.guesses.map(g=>g.key), t:total}));
    share(`${name||'I'} scored ${total}/${max} in ORBIT 🪐 ${grid}\nCan you beat me? ${url}`, true);
  };
  $('#bAgain').onclick = () => unlimited();   // a new word from the same category (unlimited remembers it)
  $('#bView').onclick = closeOv;
  $('#bRHome').onclick = goHome;
}
async function share(text, forceCopy){
  try { if (!forceCopy && navigator.share && matchMedia('(pointer:coarse)').matches){ await navigator.share({text}); return; } } catch(e){}
  try { await navigator.clipboard.writeText(text); toast('COPIED!'); }
  catch(e){ const ta=document.createElement('textarea'); ta.value=text; document.body.appendChild(ta); ta.select(); try{ document.execCommand('copy'); toast('COPIED!'); }catch(_){ prompt('Copy this:', text); } ta.remove(); }
}
function help(){
  openOv(`
    <div class="logo"><h1 style="font-size:34px">ORBIT</h1></div>
    <div class="steps">
      <div>${ic('sun')}<span>Each round has one <b style="color:var(--amber)">core word</b>, shown on the sun.</span></div>
      <div>${ic('rocket')}<span>Type a word and press <kbd>ENTER</kbd> to launch it. You get <b>8 launches</b>.</span></div>
      <div>${ic('pClose')}<span>Every word is ranked by closeness in meaning, from #1 to #5,000. Closer words orbit tighter and score far more. Words too far away (or made up) drift off and <b>don't use a launch</b>.</span></div>
      <div>${ic('star')}<span><b>How is closeness measured?</b> By how words are used: words that turn up in the same kinds of sentences across millions of pages sit close together (<i>coffee</i> and <i>tea</i>), then the top words are hand-checked so they're the ones people would actually say. Every rank is fixed: same word, same rank, for everyone.</span></div>
      <div>${ic('bmoonIc')}<span>The #1 closest word is a <b style="color:#d9ecff">Blue Moon</b>. The #2 and #3 words get ringed planets.</span></div>
      <div>${ic('star')}<span><b>Make it yours:</b> CUSTOMIZE (on the menu) has your car, boat, planets and avatar. Win races, find Blue Moons and keep streaks to unlock special items.</span></div>
    </div>
    <div class="miss" style="justify-content:center;margin:6px 0 12px">
      <span class="chip" style="color:#ff5a36">${ic('fire')}Core · top 10</span><span class="chip" style="color:#ffb627">${ic('pClose')}Close · top 60</span>
      <span class="chip" style="color:#ffe066">${ic('pWarm')}Warm · top 400</span><span class="chip" style="color:#5ab0ff">${ic('pFar')}Far · top 5,000</span>
    </div>
    <p class="small mute center" style="margin:0 0 8px">Move your mouse (or drag on mobile) to tilt the solar system. Finish the daily, then send a challenge link. Your friend gets the same core word and sees your planets next to theirs.</p>
    ${window.IN_DISCORD ? '' : '<p class="small center" style="margin:0 0 10px"><a href="/how-to-play/" target="_blank" rel="noopener" style="color:var(--teal)">Full guide: every mode, Blue Moons and more</a></p>'}
    <button class="btn wide" id="bOk">GOT IT</button>`);
  $('#bOk').onclick = () => (G || Party.st) ? (Party.st && Party.st.phase === 'lobby' ? (Party.lobbyCode = '', lobby()) : closeOv()) : intro();
}

/* =====================================================================
   PARTY MODE: live rooms, host-authoritative
   Transport: Supabase Realtime broadcast (config.js), or BroadcastChannel
   between tabs for local testing (#localtest or localhost without keys).
   ===================================================================== */
const CFG = window.ORBIT_CONFIG || {};
const LOCAL_TEST = location.hash.includes('localtest') || (!CFG.supabaseUrl && /^(localhost|127\.0\.0\.1)$/.test(location.hostname));
const PARTY_OK = LOCAL_TEST || !!(CFG.supabaseUrl && CFG.supabaseKey);
const P_COLORS = ['#3ee6c4','#ff5d8f','#5ab0ff','#c79bff','#ffe066','#7dff9a','#ff9f43','#f2efff'];
const P_LAUNCHES = 3, P_MAX_PLAYERS = 8;
/* ---- SUN SWAP: each round one player is the sun and secretly picks a word from a random topic (data/sun.json);
   everyone else gets 5 launches to find it. A guesser scores their closest launch (the word itself: 150).
   The sun scores the guessers' average, so a findable word pays and an impossible one doesn't. ---- */
const SUN_LAUNCHES = 5, SUN_PICK = 30, SUN_HIT = 150;
const isSunSt = st => !!(st && st.round && st.round.mode === 'sun');
const launchesOf = st => isSunSt(st) ? SUN_LAUNCHES : P_LAUNCHES;
const roundsOf = st => st.sunTotal && (isSunSt(st) || st.settings.mode === 'sun') ? st.sunTotal : st.settings.rounds;
// the secret word travels lightly scrambled, so it isn't sitting in plain text in every message
const sunHide = w => btoa(w.split('').reverse().map(c => String.fromCharCode(c.charCodeAt(0) ^ 7)).join(''));
const sunShow = x => { try { return atob(x).split('').map(c => String.fromCharCode(c.charCodeAt(0) ^ 7)).reverse().join(''); } catch (e){ return ''; } };
const sunUsed = st => (st.sunUsed || []).map(sunShow);   // words already used as suns this game (scrambled too: the state goes to everyone)
const coreOf = st => st.round.core || (st.round.cx ? sunShow(st.round.cx) : '');
// three hints drop during the round, each a step warmer: a word to think about (#12-45), a warmer one (#5-11), then the
// letter count with the first letter. Both words are picked per secret word in data/sun.json (tools/sun_hints.py).
const SUN_HINT_AT = [.25, .5, .75];
function sunHints(word, topic){
  const ck = word.core, w = String(word.w || ck).toLowerCase(), T = DATA.sun && DATA.sun[topic] || {};
  const find = x => x ? word.byKey.get(norm(x)) || null : null;
  let h = 0; for (const c of ck) h = (h * 31 + c.charCodeAt(0)) >>> 0;   // fallback pick, the same on every screen
  const ok = e => e && !/\s/.test(e.name) && !e.key.includes(ck) && !ck.includes(e.key) && e.key.slice(0, 4) !== ck.slice(0, 4);
  const near = (lo, n, not) => { for (let k = 0; k < n * 2; k++){ const e = word.entries[lo + (h + k) % n]; if (ok(e) && e !== not) return e; } return null; };
  const w1 = find(T.hints && T.hints[ck]) || near(12, 34), w2 = find(T.hints2 && T.hints2[ck]) || near(4, 7, w1);
  const letters = w.replace(/[^a-z]/g, ''), cap = e => esc(e.name.toUpperCase());
  return [w1 ? { html: `${ic('ringed')}think about <b>${cap(w1)}</b>`, plain: `think about ${w1.name}`, say: `Hint: think about <b>${cap(w1)}</b>` } : null,
          w2 ? { html: `${ic('fire')}warmer: <b>${cap(w2)}</b>`, plain: `warmer: ${w2.name}`, say: `Warmer: <b>${cap(w2)}</b> is really close` } : null,
          { html: `${ic('star')}<b>${letters.length}</b> letters, starts with <b>${esc(letters[0].toUpperCase())}</b>`, plain: `${letters.length} letters, starts with ${letters[0].toUpperCase()}`,
            say: `Last hint: <b>${letters.length} letters</b>, starts with <b>${esc(letters[0].toUpperCase())}</b>` }].filter(Boolean);
}
function sunHintTick(st, left){
  if (!G || !G.sun || !G.hints) return;
  const el = $('#shint'), k = 1 - left / st.settings.secs;
  let n = SUN_HINT_AT.filter(t => k >= t).length; n = Math.min(n, G.hints.length);
  if (n <= (G.hintN || 0)) return;
  G.hintN = n; const h = G.hints[n - 1];
  if (G.amSun) toast(`HINT FOR THEM: ${h.plain.toUpperCase()}`);
  else if (!G.done){ [880, 1175].forEach((f, i) => tone(f, .1, 'triangle', .04, 0, i * .07)); }
  if (el && !G.amSun && !G.done){ el.innerHTML = G.hints.slice(0, n).map((x, i) => `<i class="${i === n - 1 ? 'new' : ''}">${x.html}</i>`).join(''); el.hidden = false;
    if (!G.busy) setFB(`${ic('star')} ${h.say}`, true); }
}
const sunScore = gs => gs.some(g => g.hit) ? SUN_HIT : gs.reduce((a, g) => Math.max(a, ptsOf(g.s)), 0);
async function loadSun(){ if (!DATA.sun) DATA.sun = await fetch('data/sun.json').then(r => { if (!r.ok) throw new Error('sun'); return r.json(); }); return DATA.sun; }
// did they say the hidden word? (plural/singular, a listed alias, or a one-letter typo in a longer word)
function sunHitTest(raw){
  const ck = G.word.core, n = norm(raw);
  if (!n) return false;
  if (n === ck || formsOf(raw).includes(ck)) return true;
  if (DATA.aliases[n] && norm(DATA.aliases[n]) === ck) return true;
  if (G.word.byKey.has(n)) return false;                      // a real word on the list is its own word ("cats" isn't "catch")
  const stem = ck.endsWith('e') && ck.length > 3 ? ck.slice(0, -1) : ck;
  if (ck.length >= 5 && n.startsWith(stem) && n.length >= ck.length && n.length - stem.length <= 2) return true;
  return ck.length >= 6 && Math.abs(n.length - ck.length) <= 1 && lev(n, ck) <= 1;
}
function sunHit(){
  const i = $('#inp'); if (i) i.value = '';
  const g = { key: G.word.core, name: G.word.w, s: 100, rank: 0, hit: true, fresh: true };
  G.guesses.push(g); G.landed = G.guesses.length; G.done = true;
  partyLaunched(g); revealMystery(false); sfx.win();
  setFB(`${ic('sun')} <b style="color:var(--amber)">${esc(G.word.w.toUpperCase())}</b>! You found the sun: ${SUN_HIT} points!`, true);
  showDock(false); $('#inrow').innerHTML = ''; renderHUD();
}

const Party = {
  net: null, me: null, code: '', st: null, isHost: false,
  shownRound: 0, shownPhase: '', seen: new Set(), deadline: 0, lastHostMsg: 0,
  timers: [], hostSeen: {}
};
const pid = () => Math.random().toString(36).slice(2, 10);
// bundled locally and loaded as a module: no CDN, and no injected <script> (Discord's CSP blocks both)
async function loadSupabase(){ if (!window.supabase){ const m = await import('./vendor/supabase/supabase-bundle.js'); window.supabase = { createClient: m.createClient }; } }

// race: true connects to the separate races project (race positions are the chatty part), if config.js has one
async function makeNet(code, onMsg, race){
  if (LOCAL_TEST){
    const bc = new BroadcastChannel('orbit-' + code);
    bc.onmessage = e => onMsg(e.data);
    return { send: m => bc.postMessage(m), close: () => bc.close() };
  }
  await loadSupabase();
  // the races client is made once per party and reused every round (a new client per round would pile up sockets)
  const sb = race ? (Party.raceSb || (Party.raceSb = window.supabase.createClient(CFG.raceSupabaseUrl, CFG.raceSupabaseKey))) : window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey);
  const ch = sb.channel('orbit-' + code, { config: { broadcast: { self: false, ack: false } } });
  ch.on('broadcast', { event: 'm' }, ({ payload }) => onMsg(payload));
  try {
    await new Promise((res, rej) => {
      const to = setTimeout(() => rej(new Error('timeout')), race ? 5000 : 10000);
      ch.subscribe(s => { if (s === 'SUBSCRIBED'){ clearTimeout(to); res(); } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT'){ clearTimeout(to); rej(new Error(s)); } });
    });
  } catch (e){ try { sb.removeChannel(ch); sb.realtime.disconnect(); } catch (_){} if (race) Party.raceSb = null; throw e; }   // don't leave a socket retrying in the background
  return { send: m => ch.send({ type: 'broadcast', event: 'm', payload: m }), close: () => sb.removeChannel(ch) };
}
function send(m){ if (Party.net){ Party.net.send({ ...m, from: Party.me.id }); Party.lastSend = performance.now(); } }
// party races: positions go over their own channel (on the races project when there is one) so they can't crowd out the room
// (inside Discord it needs a "/supabase-race" URL mapping in the Developer Portal first: set raceInDiscord once that's added)
const RACE_PROJECT = () => !!(CFG.raceSupabaseUrl && CFG.raceSupabaseKey) && (!window.IN_DISCORD || !!CFG.raceInDiscord);
// Positions only move to the race channel once EVERY racer this round has confirmed they're on it (the host lists them in
// st.rok). Until then, or if anyone can't reach it (a VPN, a blocked network), they go over the room channel as before,
// so nobody ever ends up sending where someone else isn't listening. Everyone listens on both.
function raceChannelReady(){
  const st = Party.st; if (!Party.raceNet || !st || !st.round) return false;
  const ok = st.rok || {}; return st.round.ids.every(id => { const p = playerOf(id); return !p || p.gone || ok[id] === st.round.n; });
}
// On the race channel, every 4th update and every boost also go over the room channel: if the race channel quietly
// dies mid-race (it can behind Discord's proxy), the others still see you move instead of you jumping to the line at the end.
function sendRace(m, important){
  if (!raceChannelReady()) return send(m);
  Party.raceNet.send({ ...m, from: Party.me.id });
  Party.posN = (Party.posN || 0) + 1; if (important || Party.posN % 4 === 0) send(m);
}
async function openRaceNet(){
  closeRaceNet(); if (!RACE_PROJECT() || (LOCAL_TEST && !location.hash.includes('race'))) return;   // no races project: positions use the room channel
  const n = Party.st && Party.st.round ? Party.st.round.n : 0, want = Party.code + '-' + n, tag = Party.raceTag = want;
  try {
    const net = await makeNet('race-' + want, onMsg, true);
    if (Party.raceTag !== tag || !Party.net){ net.close(); return; }
    Party.raceNet = net;
    if (Party.isHost){ const st = Party.st; if (st && st.round && st.round.n === n){ st.rok = st.rok || {}; st.rok[Party.me.id] = n; hostBroadcast(); } }
    else send({ t: 'rok', n });
  } catch (e){ console.warn('[orbit] race channel unavailable, using the room channel', e); }
}
function closeRaceNet(all){ Party.raceTag = null; if (Party.raceNet){ try { Party.raceNet.close(); } catch (e){} Party.raceNet = null; }
  if (all && Party.raceSb){ try { Party.raceSb.realtime.disconnect(); } catch (e){} Party.raceSb = null; } }

/* ---------------- entry screens ---------------- */
function partyMenu(prefill){
  const name = store.get('orbit:name', '');
  if (!PARTY_OK){
    openOv(`<div class="logo"><h1 style="font-size:34px">PARTY</h1></div>
      <p class="center">Party mode needs a free Supabase project.<br><span class="mute small">Add your project URL and anon key to <b>config.js</b> (see README), then reload.</span></p>
      <button class="btn ghost wide" id="pBack">◀ BACK</button>`);
    $('#pBack').onclick = intro; return;
  }
  openOv(`
    <div class="logo"><h1 style="font-size:40px">PARTY</h1><div class="sub">UP TO 8 PLAYERS · 3 LAUNCHES A ROUND</div></div>
    <div class="steps">
      <div>${ic('swords')}<span>Everyone gets the same core word and <b>3 launches</b>.</span></div>
      <div>${ic('pFriend')}<span>Friends' planets land live in their colour, but their words stay <b>hidden</b> until the reveal.</span></div>
      <div>${ic('trophy')}<span>Most points each round wins it. Most points overall wins the game.</span></div>
      <div>${ic('sun')}<span><b>New: Sun Swap.</b> Take turns hiding a secret word for everyone else to hunt.</span></div>
    </div>
    <input type="text" class="namein" id="pName" placeholder="your name" maxlength="12" value="${esc(name)}">
    <button class="btn pink wide" id="pCreate">${ic('starInk')}CREATE ROOM</button>
    <div class="inrow" style="margin-top:8px">
      <input type="text" id="pCode" placeholder="CODE" maxlength="4" value="${esc(prefill||'')}" style="text-transform:uppercase;letter-spacing:6px;text-align:center;font-size:28px" autocapitalize="characters">
      <button class="btn alt" id="pJoin">${ic('play')}JOIN</button>
    </div>
    <div class="fb" id="pErr" style="margin-top:8px"></div>
    <div class="sec" style="margin-top:14px">OR PLAY</div>
    <button class="btn wide lcb" id="pLC">LAST CALL · BLUFF BAR<span class="new">NEW</span></button>
    <button class="btn ghost wide" id="pBack">◀ BACK</button>`);
  const getName = () => { const n = $('#pName').value.trim().slice(0, 12); if (!n){ $('#pErr').textContent = 'Enter your name first!'; $('#pName').focus(); return null; } store.set('orbit:name', n); return n; };
  $('#pCreate').onclick = () => { const n = getName(); if (n) loveNote().then(() => createRoom(n)); };
  $('#pJoin').onclick = () => { const n = getName(); if (!n) return; const c = $('#pCode').value.trim().toUpperCase(); if (!/^[A-Z]{4}$/.test(c)){ $('#pErr').textContent = 'Room codes are 4 letters.'; return; } loveNote().then(() => joinRoom(n, c)); };
  $('#pCode').onkeydown = e => { if (e.key === 'Enter') $('#pJoin').click(); };
  $('#pLC').onclick = () => lastCall('', () => partyMenu());
  $('#pBack').onclick = intro;
  if (prefill) $('#pName').focus();
}

async function connect(code){
  Party.code = code; document.body.classList.add('inparty'); document.body.classList.remove('ingame');
  try { Party.net = await makeNet(code, onMsg); }
  catch(e){ toast('COULD NOT CONNECT'); const er = $('#pErr'); if (er) er.textContent = 'Could not connect to the room service. Check your internet and try again.'; return false; }
  clearInterval(Party.pingT);
  Party.pingT = setInterval(() => { if (Party.isHost) return hostTick(); if (performance.now() - (Party.lastSend || 0) > 2800) send({ t: 'ping' }); watchHost(); }, 1000);
  return true;
}
async function createRoom(name){
  const code = Array.from({length: 4}, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random()*24)]).join('');
  Party.me = { id: pid(), name }; Party.isHost = true;
  $('#pCreate').disabled = true;
  if (!await connect(code)) { $('#pCreate').disabled = false; return; }
  Party.st = { code, host: Party.me.id, phase: 'lobby', settings: { rounds: 5, secs: 60, mode: 'orbit', pack: 'all', laps: 1 }, players: [], round: null, guesses: {}, used: [] };
  hostAddPlayer(Party.me.id, name, myLk());
  hostBroadcast();
}
async function joinRoom(name, code){
  // one id per tab (sessionStorage), so a reload rejoins as the same player
  let id = null; try { id = sessionStorage.getItem('orbit:pid:' + code); } catch(e){}
  if (!id){ id = pid(); try { sessionStorage.setItem('orbit:pid:' + code, id); } catch(e){} }
  Party.me = { id, name }; Party.isHost = false;
  $('#pJoin').disabled = true; $('#pErr').textContent = 'Connecting…';
  if (!await connect(code)) { $('#pJoin').disabled = false; return; }
  Party.lastHostMsg = performance.now();
  send({ t: 'hello', name, lk: myLk() });
  Party.joinT = setTimeout(() => { if (!Party.st){ const er = $('#pErr'); if (er){ er.textContent = `No room "${code}" found. Check the code with your host.`; $('#pJoin').disabled = false; } leaveParty(true); } }, 6000);
}
function leaveParty(silent){
  try { send({ t: 'bye' }); } catch(e){}
  clearInterval(Party.pingT); clearTimeout(Party.joinT); Party.timers.forEach(clearTimeout); Party.timers = [];
  closeRaceNet(true); Party.pending = null;
  if (Party.net) Party.net.close();
  document.body.classList.remove('inparty', 'phost'); $('#endMenu').classList.remove('on');
  Party.net = null; Party.st = null; Party.isHost = false; Party.shownRound = 0; Party.shownPhase = ''; Party.seen = new Set();
  $('#pbar').style.display = 'none';
  stopRace();
  if (!silent){ G = null; clearScene(); renderHUD(); showDock(true); $('#inp').disabled = true; intro(); }
}

/* ---------------- host logic ---------------- */
// someone who dropped out and came back with a new id (phone slept, page reopened, Discord reloaded): give them back their
// old seat (points, colour, guesses, sun turns) instead of a second player with the same name
function hostReclaim(st, id, name){
  const nm = String(name || '').trim().toLowerCase(); if (!nm) return null;
  const now = performance.now();   // gone, or silent for 7s+ (players ping every ~3s): a same-named player who's actually here is left alone
  const old = st.players.find(x => x.id !== id && x.id !== Party.me.id && String(x.name).trim().toLowerCase() === nm && (x.gone || now - (Party.hostSeen[x.id] || 0) > 7000));
  if (!old) return null;
  const was = old.id; old.id = id; old.gone = false;
  for (const k of ['guesses', 'fin', 'dist', 'words', 'rok']) if (st[k] && was in st[k]){ st[k][id] = st[k][was]; delete st[k][was]; }
  if (st.sunTurns && was in st.sunTurns){ st.sunTurns[id] = st.sunTurns[was]; delete st.sunTurns[was]; }
  if (st.round){ if (st.round.ids) st.round.ids = st.round.ids.map(x => x === was ? id : x); if (st.round.sun === was) st.round.sun = id; }
  delete Party.hostSeen[was];
  return old;
}
// ...and if they were back before the old seat looked dropped, the two seats get merged once the old one goes quiet
function hostMergeDupes(st){
  const now = performance.now(), key = x => String(x.name).trim().toLowerCase(), live = x => !x.gone && (x.id === Party.me.id || now - (Party.hostSeen[x.id] || 0) < 7000);
  let changed = false;
  for (const old of st.players.slice()){
    if (old.id === Party.me.id || live(old)) continue;
    const nw = st.players.find(x => x !== old && key(x) === key(old) && live(x) && st.players.indexOf(x) > st.players.indexOf(old));
    if (!nw) continue;
    for (const k of ['guesses', 'fin', 'dist', 'words', 'rok']) if (st[k] && old.id in st[k]){ if (!(nw.id in st[k]) || !(st[k][nw.id] || []).length) st[k][nw.id] = st[k][old.id]; delete st[k][old.id]; }
    if (st.sunTurns && old.id in st.sunTurns){ st.sunTurns[nw.id] = (st.sunTurns[nw.id] || 0) + st.sunTurns[old.id]; delete st.sunTurns[old.id]; }
    if (st.round){ if (st.round.ids && st.round.ids.includes(old.id)) st.round.ids = st.round.ids.includes(nw.id) ? st.round.ids.filter(x => x !== old.id) : st.round.ids.map(x => x === old.id ? nw.id : x);
      if (st.round.sun === old.id) st.round.sun = nw.id; }
    nw.total += old.total; nw.wins += old.wins; nw.last = nw.last || old.last; nw.color = old.color;
    st.players.splice(st.players.indexOf(old), 1); delete Party.hostSeen[old.id]; changed = true;
  }
  return changed;
}
function hostAddPlayer(id, name, lk){
  const st = Party.st; let p = st.players.find(x => x.id === id) || hostReclaim(st, id, name);
  lk = typeof lk === 'string' && lk.length <= 600 ? lk : '';
  if (p){ p.name = name; p.gone = false;
    if (lk && lk !== p.lk){ p.lk = lk;   // a new look from the lobby: take the new party colour too, if it's free
      const want = typeof LOOK !== 'undefined' ? LOOK.dec(lk).planet.color : 'auto', mine = want !== 'auto' ? LOOK.bright(want) : null;
      if (mine && !st.players.some(x => x !== p && !x.gone && LOOK.colDist(x.color, mine) < 90)) p.color = mine; } }
  else {
    if (st.players.filter(x => !x.gone).length >= P_MAX_PLAYERS) return;
    // your own party colour if you picked one (look.js) and nobody here already has one too close to it; otherwise a free one, as before
    const used = st.players.filter(x => !x.gone).map(x => x.color), want = typeof LOOK !== 'undefined' && lk ? LOOK.dec(lk).planet.color : 'auto';
    const mine = want !== 'auto' ? LOOK.bright(want) : null;
    const color = mine && !used.some(c => LOOK.colDist(c, mine) < 90) ? mine : P_COLORS.find(c => !used.some(u => LOOK.colDist ? LOOK.colDist(u, c) < 90 : u === c)) || P_COLORS[st.players.length % 8];
    p = { id, name, color, total: 0, last: 0, wins: 0, ...(lk ? { lk } : {}) };
    st.players.push(p);
  }
  Party.hostSeen[id] = performance.now();
}
function hostBroadcast(){
  const st = Party.st; if (!st) return;
  const msg = { t: 'state', st: { ...st, left: st.round ? Math.max(0, st.round.ends - Date.now()) : 0, goLeft: st.round && st.round.go ? st.round.go - Date.now() : 0 } };
  send({ ...msg, st: { ...msg.st, words: undefined } }); onState(msg.st);   // word lists stay on the host
}
function hostTick(){
  const st = Party.st; if (!st) return;
  const now = performance.now(); let changed = false;
  st.players.forEach(p => { if (p.id !== Party.me.id && !p.gone && now - (Party.hostSeen[p.id] || 0) > 15000){ p.gone = true; changed = true; } });
  if (hostMergeDupes(st)) changed = true;
  if (st.phase === 'pick' && isSunSt(st)){
    const sp = st.players.find(x => x.id === st.round.sun);
    if (!sp || sp.gone){ hostSunTurn(true); return; }                     // the sun left: the next player picks instead
    if (Date.now() > st.round.ends + 1500){                                 // ran out of time: the sun gets a random well-known word
      const used = sunUsed(st), all = ((DATA.sun || {})[st.round.topic] || { cores: [] }).cores.filter(c => !used.includes(c)), top = all.slice(0, Math.max(12, all.length >> 1));
      if (top.length) hostSunChose(st.round.sun, st.round.n, top[Math.floor(Math.random() * top.length)]); }
  }
  if (st.phase === 'round'){
    const active = st.round.ids.filter(id => { const p = st.players.find(x => x.id === id); return p && !p.gone; }), L = launchesOf(st);
    const allDone = st.round.mode === 'race' ? active.every(id => st.fin && st.fin[id]) : active.every(id => { const gs = st.guesses[id] || []; return gs.length >= L || gs.some(g => g.hit); });
    if (allDone && !st.round.ending){ st.round.ending = true; Party.timers.push(setTimeout(hostReveal, 1600)); }
    else if (Date.now() > st.round.ends + 1200 && !st.round.ending){ st.round.ending = true; hostReveal(); }
  }
  Party.tick = (Party.tick || 0) + 1;
  if (changed || Party.tick % 3 === 0) hostBroadcast();   // regular heartbeat/resync
}
function hostStartRound(){
  const st = Party.st;
  if (st.settings.mode === 'sun') return hostSunTurn();
  const today = dailyWord(dayNum()), packCores = (DATA.packs[st.settings.pack] || DATA.packs.all).cores;
  const pool = packCores.filter(w => w !== today && !st.used.includes(w));
  const core = (pool.length ? pool : packCores)[Math.floor(Math.random() * (pool.length || packCores.length))];
  st.used.push(core);
  const n = st.round ? st.round.n + 1 : 1, mode = st.settings.mode || 'orbit';
  if (mode === 'race'){ const go = Date.now() + 4200; st.round = { n, core, mode, go, ends: go + R_LIMIT * 1000, ids: st.players.filter(p => !p.gone).map(p => p.id) }; }
  else st.round = { n, core, mode, ends: Date.now() + st.settings.secs * 1000, ids: st.players.filter(p => !p.gone).map(p => p.id) };
  st.guesses = {}; st.fin = {}; st.dist = {}; st.words = {}; st.rok = {}; st.phase = 'round';
  hostBroadcast();
}
// Sun Swap: choose the next sun (fewest turns so far, then join order) and a topic, and give them SUN_PICK seconds to pick
async function hostSunTurn(redo){
  const st = Party.st; if (!st || Party.sunBusy) return;
  Party.sunBusy = true; let S;
  try { S = await loadSun(); } catch (e){ toast('COULD NOT LOAD TOPICS'); return; } finally { Party.sunBusy = false; }
  if (Party.st !== st) return;
  const here = st.players.filter(p => !p.gone);
  const n = redo && st.round ? st.round.n : st.round ? st.round.n + 1 : 1;
  if (n === 1 && !redo){ st.sunTotal = Math.min(16, Math.max(2, (st.settings.laps || 1) * here.length)); st.sunTurns = {}; st.topics = []; st.sunUsed = []; }
  const turns = st.sunTurns = st.sunTurns || {};
  const sun = here.slice().sort((a, b) => (turns[a.id] || 0) - (turns[b.id] || 0) || st.players.indexOf(a) - st.players.indexOf(b))[0];
  if (!sun){ st.phase = 'final'; hostBroadcast(); return; }
  turns[sun.id] = (turns[sun.id] || 0) + 1;
  const topic = hostSunTopic(S, st);
  st.round = { n, mode: 'sun', sun: sun.id, topic, tname: S[topic].name, ends: Date.now() + SUN_PICK * 1000, ids: [] };
  st.guesses = {}; st.fin = {}; st.dist = {}; st.words = {}; st.rok = {}; st.phase = 'pick';
  hostBroadcast();
}
// a topic that hasn't come up lately and still has unused words
function hostSunTopic(S, st){
  const keys = Object.keys(S), recent = (st.topics = st.topics || []).slice(-Math.min(keys.length - 1, 6));
  const used = sunUsed(st), ok = k => S[k].cores.some(c => !used.includes(c));
  const pool = keys.filter(k => !recent.includes(k) && ok(k)), from = pool.length ? pool : keys.filter(ok).length ? keys.filter(ok) : keys;
  const k = from[Math.floor(Math.random() * from.length)]; st.topics.push(k); return k;
}
function hostSunReroll(id, n){
  const st = Party.st; if (!st || st.phase !== 'pick' || !isSunSt(st) || st.round.sun !== id || st.round.n !== n || st.round.rr || !DATA.sun) return;
  const topic = hostSunTopic(DATA.sun, st);
  Object.assign(st.round, { topic, tname: DATA.sun[topic].name, rr: true, ends: Date.now() + SUN_PICK * 1000 });
  hostBroadcast();
}
function hostSunChose(id, n, core){
  const st = Party.st; if (!st || st.phase !== 'pick' || !isSunSt(st) || st.round.sun !== id || st.round.n !== n) return;
  const list = DATA.sun && DATA.sun[st.round.topic] ? DATA.sun[st.round.topic].cores : [];
  if (typeof core !== 'string' || !list.includes(core)) return;
  if (sunUsed(st).includes(core)) return;
  (st.sunUsed = st.sunUsed || []).push(sunHide(core));
  Object.assign(st.round, { cx: sunHide(core), ends: Date.now() + st.settings.secs * 1000, ids: st.players.filter(p => !p.gone && p.id !== id).map(p => p.id) });
  st.phase = 'round'; Party.hostSeen[id] = performance.now();
  hostBroadcast();
}
function hostReveal(quiet){
  const st = Party.st; if (!st || st.phase !== 'round') return;
  st.phase = 'reveal';
  if (st.round.mode === 'race'){
    const PTS = [100, 75, 55, 40, 30, 22, 16, 12];
    const racers = st.round.ids.map(id => ({ id, fin: st.fin[id] ? st.fin[id].time : null, d: (st.fin[id] ? R_LEN : (st.dist[id] || 0)) }));
    racers.sort((a, b) => (a.fin ?? 1e9) - (b.fin ?? 1e9) || b.d - a.d);
    st.round.result = racers.map((r, i) => ({ id: r.id, place: i + 1, time: r.fin, pct: Math.min(100, Math.round(r.d / R_LEN * 100)) }));
    st.players.forEach(p => { const r = st.round.result.find(x => x.id === p.id); p.last = r ? PTS[r.place - 1] || 10 : 0; p.total += p.last; if (r && r.place === 1) p.wins++;
      st.guesses[p.id] = ((st.fin[p.id] && st.fin[p.id].words) || (st.words && st.words[p.id]) || []).slice().sort((a, b) => b.s - a.s).slice(0, 6); });
    st.round.best = 100;
    if (!quiet) hostBroadcast(); return;
  }
  if (st.round.mode === 'sun'){
    st.round.core = coreOf(st);
    Object.values(st.guesses).forEach(gs => gs.forEach(g => { if (g.hit){ g.key = norm(st.round.core); g.name = st.round.core; } }));
    let best = -1, sum = 0, cnt = 0;
    st.players.forEach(p => { const gs = st.guesses[p.id] || []; p.last = 0; if (!st.round.ids.includes(p.id)) return;
      p.last = sunScore(gs); best = Math.max(best, p.last); if (!p.gone || gs.length){ sum += p.last; cnt++; } });
    const sp = st.players.find(p => p.id === st.round.sun); if (sp) sp.last = cnt ? Math.round(sum / cnt) : 0;
    st.players.forEach(p => { p.total += p.last; if (st.round.ids.includes(p.id) && p.last === best && best > 0) p.wins++; });
    st.round.best = best;
    if (!quiet) hostBroadcast(); return;
  }
  let best = -1;
  st.players.forEach(p => { const gs = st.guesses[p.id] || []; p.last = gs.reduce((a, g) => a + ptsOf(g.s), 0); if (st.round.ids.includes(p.id)) best = Math.max(best, p.last); });
  st.players.forEach(p => { p.total += p.last; if (st.round.ids.includes(p.id) && p.last === best && best > 0) p.wins++; });
  st.round.best = best;
  if (!quiet) hostBroadcast();
}
function hostNext(){
  const st = Party.st;
  if (st.round && st.round.n >= roundsOf(st)){ st.phase = 'final'; hostBroadcast(); }
  else hostStartRound();
}
// host ends early: 'round' scores the round as it stands and shows the results, 'party' does that and goes to the podium
function hostEnd(kind){
  const st = Party.st; if (!Party.isHost || !st) return;
  if (st.phase === 'round'){ st.round.ending = true; hostReveal(kind === 'party'); }
  if (kind === 'party' && (st.phase === 'reveal' || st.phase === 'round' || st.phase === 'pick')){ st.phase = 'final'; hostBroadcast(); }
}
function hostAgain(){
  const st = Party.st; st.phase = 'lobby'; st.round = null; st.guesses = {}; st.used = []; st.gid = Math.random().toString(36).slice(2, 8); st.sunTotal = null; st.sunTurns = {}; st.topics = []; st.sunUsed = [];
  st.players = st.players.filter(p => !p.gone); st.players.forEach(p => { p.total = 0; p.last = 0; p.wins = 0; });
  hostBroadcast();
}

function hostRecordGuess(id, g){
  const st = Party.st; if (!st || st.phase !== 'round' || !st.round.ids.includes(id)) return;
  const gs = st.guesses[id] = st.guesses[id] || [];
  if (gs.length < launchesOf(st) && typeof g.key === 'string' && !gs.some(x => x.key === g.key || x.hit)){
    const hit = isSunSt(st) && g.hit === true && g.key === norm(coreOf(st));   // only the host's own copy of the word decides a hit
    if (g.hit && !hit) return;
    gs.push(hit ? { key: '*sun', name: '?', s: 100, rank: 0, hit: true }   // the word itself is filled in at the reveal (the state goes to everyone)

                : { key: g.key.slice(0, 24), name: String(g.name || g.key).slice(0, 24), s: Math.max(0, Math.min(100, +g.s || 0)), rank: g.rank ? +g.rank : null }); }
  Party.hostSeen[id] = performance.now();
  hostBroadcast();
}
function hostRacePos(id, d){ const st = Party.st; if (!st || st.phase !== 'round' || st.round.mode !== 'race') return; st.dist[id] = Math.max(st.dist[id] || 0, Math.min(R_LEN, d)); Party.hostSeen[id] = performance.now(); }
const cleanWords = words => words.slice(0, 60).map(g => ({ key: String(g.key).slice(0, 24), name: String(g.name).slice(0, 24), s: Math.max(0, Math.min(100, +g.s || 0)), rank: g.rank ? +g.rank : null }));
function hostRaceWords(id, words){ const st = Party.st; if (!st || st.phase !== 'round' || st.round.mode !== 'race' || !st.round.ids.includes(id)) return; st.words = st.words || {}; st.words[id] = cleanWords(words); }
function hostRaceFin(id, time, words){
  const st = Party.st; if (!st || st.phase !== 'round' || st.round.mode !== 'race' || !st.round.ids.includes(id) || st.fin[id]) return;
  if (+time > (Date.now() - st.round.go) / 1000 + 3) return;              // a finish time longer than this race has run can't be from this race
  if (!Object.keys(st.fin).length) st.round.ends = Math.min(st.round.ends, Date.now() + (st.round.ids.length >= 4 ? 20000 : 15000));   // first finisher: 15 s for everyone else (20 s in bigger races)
  st.fin[id] = { time: Math.max(1, Math.min(R_LIMIT + 5, +time || R_LIMIT)), words: cleanWords(words) };
  hostBroadcast();
}
/* ---------------- messages ---------------- */
function onMsg(m){
  if (!m || !Party.me || m.from === Party.me.id) return;
  if (Party.isHost){
    const st = Party.st; if (!st) return;
    if (m.t !== 'bye' && st.players.some(p => p.id === m.from)) Party.hostSeen[m.from] = performance.now();   // any message means they're still here
    if (m.t === 'hello'){ hostAddPlayer(m.from, String(m.name || 'Player').slice(0, 12), m.lk);
      if (!st.players.some(p => p.id === m.from)) send({ t: 'full', to: m.from });   // the room already has 8: say so (they used to wait, then hear "no room found")
      hostBroadcast(); }
    else if (m.t === 'ping'){ if (st.players.some(p => p.id === m.from)) { const p = st.players.find(x => x.id === m.from); Party.hostSeen[m.from] = performance.now(); if (p.gone){ p.gone = false; hostBroadcast(); } } }
    else if (m.t === 'bye'){ const p = st.players.find(x => x.id === m.from); if (p){ p.gone = true; hostBroadcast(); } }
    else if (m.t === 'guess') hostRecordGuess(m.from, m.g || {});
    else if (m.t === 'pick') hostSunChose(m.from, +m.n, m.core);
    else if (m.t === 'reroll') hostSunReroll(m.from, +m.n);
    else if (m.t === 'pos'){ if (m.n == null || (st.round && +m.n === st.round.n)) hostRacePos(m.from, +m.d || 0); if (window.RACE_ON) onRacePos(m.from, m); }
    else if (m.t === 'fin'){ if (m.n == null || (st.round && +m.n === st.round.n)) hostRaceFin(m.from, +m.time, Array.isArray(m.words) ? m.words : []); }
    else if (m.t === 'w' && Array.isArray(m.words)){ if (m.n == null || (st.round && +m.n === st.round.n)) hostRaceWords(m.from, m.words); }
    else if (m.t === 'rok' && st.round && +m.n === st.round.n){ st.rok = st.rok || {}; st.rok[m.from] = st.round.n; Party.hostSeen[m.from] = performance.now(); hostBroadcast(); }
  } else if (m.t === 'full' && m.to === Party.me.id && !Party.st){ clearTimeout(Party.joinT); const er = $('#pErr'); if (er){ er.textContent = `That room is full (${P_MAX_PLAYERS} players).`; $('#pJoin').disabled = false; } leaveParty(true);
  } else if (m.t === 'bye' && Party.st && m.from === Party.st.host){ toast('THE HOST LEFT'); leaveParty();
  } else if (m.t === 'pos'){ if (window.RACE_ON) onRacePos(m.from, m);
  } else if (m.t === 'state' && m.st && m.st.code === Party.code){
    Party.lastHostMsg = performance.now(); clearTimeout(Party.joinT);
    partyResend(m.st);
    onState(m.st);
  }
}
function watchHost(){
  if (Party.st && performance.now() - Party.lastHostMsg > 20000){ toast('HOST DISCONNECTED'); leaveParty(); }
}

/* ---------------- client view ---------------- */
async function onState(st){
  const prevPhase = Party.shownPhase;
  Party.st = st;
  if (st.round) Party.deadline = performance.now() + (st.left || 0);
  const meIn = st.players.find(p => p.id === Party.me.id);
  if (!meIn && !Party.isHost){
    if (st.players.filter(p => !p.gone).length >= P_MAX_PLAYERS){ toast('ROOM IS FULL'); leaveParty(); return; }
    send({ t: 'hello', name: Party.me.name, lk: myLk() }); return;   // host hasn't added us yet
  }
  document.body.classList.toggle('phost', Party.isHost && (st.phase === 'round' || st.phase === 'reveal' || st.phase === 'pick'));
  if (!document.body.classList.contains('phost')) $('#endMenu').classList.remove('on');
  renderPBar();
  if (st.phase === 'lobby'){ if (prevPhase && prevPhase !== 'lobby'){ G = null; clearScene(); renderHUD(); Party.shownRound = 0; } Party.pending = null; Party.myPick = null; Party.finRound = 0; if (prevPhase !== 'lobby' || $('#lobby')) lobby(); Party.shownPhase = 'lobby'; return; }
  if (st.phase === 'round' && st.round.mode === 'race'){
    if (Party.shownRound !== st.round.n){ Party.shownRound = st.round.n; Party.shownPhase = 'round';
      const ids = st.round.ids;
      {
        const players = ids.map(id => playerOf(id)).filter(Boolean).map(p => ({ id: p.id, name: p.name, color: p.color, lk: p.lk }));
        if (!ids.includes(Party.me.id)) players.push({ id: Party.me.id, name: Party.me.name, color: '#6b6699' });
        await startRace({ core: st.round.core, solo: false, round: st.round.n, players, meId: Party.me.id, goIn: st.goLeft, packName: (DATA.packs[st.settings.pack] || DATA.packs.all).name.toUpperCase() + ' · ROUND ' + st.round.n + '/' + st.settings.rounds });
        if (!ids.includes(Party.me.id)){ RACE.me.fin = 0; setFB("You joined mid-race. You're in from the next one!", true); }
      } }
    if (window.RACE_ON && RACE.phase !== 'count'){ const ne = performance.now() + (st.left || 0); if (ne < RACE.endAt - 500){ RACE.endAt = ne; if (RACE.me && RACE.me.fin === null && Object.keys(st.fin || {}).length){ $('#raceCount').innerHTML = `<span class="pop" style="font-size:.4em">${Math.round((st.left || 15000) / 1000)}s TO FINISH!</span>`; tone(660,.2,'square',.05); setTimeout(() => { if (RACE.me && RACE.me.fin === null && RACE.phase === 'go') $('#raceCount').textContent = ''; }, 1800); } } }
    // the host's record of how far everyone has got (comes with every state, ~every 3 s): if our picture of someone is
    // well behind it, catch them up smoothly, so nobody sits still on your progress line and then jumps to the finish
    if (window.RACE_ON && RACE.round === st.round.n && RACE.phase === 'go') Object.entries(st.dist || {}).forEach(([id, d]) => { const c = RACE.cars.find(x => x.id === id); if (!c || c === RACE.me || c.fin !== null) return;
      const gap = d - c.d; if (gap > 60) c.d = d; else if (gap > 12) c.corr = Math.max(c.corr || 0, gap); });
    // late fins from others: mark finished
    Object.entries(st.fin || {}).forEach(([id, f]) => { const c = RACE.cars.find(x => x.id === id); if (c && c !== RACE.me && c.fin === null){ c.fin = f.time; c.d = Math.max(c.d, R_LEN); } });
    return;
  }
  if (st.phase === 'pick'){
    const key = st.round.n + ':' + st.round.sun + ':' + st.round.topic;
    if (Party.pickKey !== key){ Party.pickKey = key; Party.shownPhase = 'pick'; await showPick(st); }
    return;
  }
  if (st.phase === 'round'){
    if (Party.shownRound !== st.round.n){ Party.shownRound = st.round.n; Party.shownPhase = 'round'; await startPartyRound(st); }
    syncMystery(st);
    return;
  }
  if (st.phase === 'reveal' && prevPhase !== 'reveal'){ Party.shownPhase = 'reveal'; if (Party.shownRound !== st.round.n){ Party.shownRound = st.round.n; await startPartyRound(st, true); } partyReveal(st); return; }
  if (st.phase === 'final' && prevPhase !== 'final'){ Party.shownPhase = 'final'; podium(st); return; }
}
function playerOf(id){ return Party.st.players.find(p => p.id === id); }

function lobby(){
  if (typeof init3D === 'function') init3D();
  if (!G){ $('#inrow').innerHTML = ''; setFB(''); }
  const st = Party.st, host = Party.isHost, link = shareLink('party', st.code);
  const here = st.players.filter(p => !p.gone);
  // already showing this room's lobby: only update the parts that changed (no replayed animations)
  if ($('#lobby') && ov.classList.contains('on') && Party.lobbyCode === st.code){ updateLobby(); return; }
  Party.lobbyCode = st.code; Party.lobbySig = ''; Party.lobbySeen = new Set();
  openOv(`
    <div class="center" id="lobby"><span class="tag">PARTY ROOM</span></div>
    <div class="code3d">${st.code.split('').map(c => `<span>${c}</span>`).join('')}</div>
    <button class="btn alt wide" id="pCopy">${ic('share')}COPY INVITE LINK</button>
    <div id="lbBody"></div>
    <button class="btn ghost wide czbtn" id="pCz">MY LOOK</button>
    <button class="btn ghost wide" id="pLeave">LEAVE ROOM</button>`);
  $('#pCz').onclick = () => customize(Party.st && Party.st.settings.mode === 'race' ? 'car' : 'planet', () => { Party.lobbyCode = null; if (Party.st && Party.st.phase === 'lobby') lobby(); });
  $('#pCopy').onclick = () => share(`Join my ORBIT party! Room ${st.code} 🪐\n${link}`, true);
  $('#pLeave').onclick = () => leaveParty();
  updateLobby();
}
function updateLobby(){
  const st = Party.st, host = Party.isHost, here = st.players.filter(p => !p.gone);
  const sig = JSON.stringify([here.map(p => [p.id, p.name, p.color, p.lk || '']), st.settings, st.host]);
  if (sig === Party.lobbySig) return;            // nothing changed: leave the DOM alone
  Party.lobbySig = sig;
  const lab = (k, v) => k === 'secs' ? v + 's' : k === 'pack' ? esc(DATA.packs[v].name.toUpperCase()) : k === 'mode' ? (v === 'race' ? 'RACE' : v === 'sun' ? 'SUN SWAP' : 'ORBIT') : k === 'laps' ? (v === 1 ? 'EVERYONE ONCE' : 'EVERYONE TWICE') : v;
  const mode = st.settings.mode || 'orbit';
  if (mode === 'sun') loadSun().catch(() => {});   // everyone fetches the topics while they wait
  const opt = (k, v, cur) => `<button class="btn ${v === cur ? '' : 'ghost'} popt" data-k="${k}" data-v="${v}" ${host ? '' : 'disabled'} style="margin:4px 2px;padding:10px 12px">${lab(k, v)}</button>`;
  $('#lbBody').innerHTML = `
    <div class="sec">PLAYERS · ${here.length}/${P_MAX_PLAYERS}</div>
    <div class="plist">${here.map(p => { const fresh = !Party.lobbySeen.has(p.id); Party.lobbySeen.add(p.id);
      return `<div class="pl" style="--pc:${p.color};${fresh ? '' : 'animation:none'}">${pIcon(p)}<span>${esc(p.name)}</span>${p.id === st.host ? ic('star') : ''}${p.id === Party.me.id ? '<em>YOU</em>' : ''}</div>`; }).join('')}</div>
    <div class="sec">GAME</div><div>${['orbit','race','sun'].map(v => opt('mode', v, mode)).join('')}</div>
    ${mode === 'sun' ? `<div class="sec">WHO'S THE SUN</div><div>${[1,2].map(v => opt('laps', v, st.settings.laps || 1)).join('')}</div>
      <div class="sec">TIME TO GUESS</div><div>${[60,90,120].map(v => opt('secs', v, st.settings.secs)).join('')}</div>
      <p class="mute small" style="margin:10px 0 0">Sun Swap: each round one player is the sun and secretly picks a word from a random topic (anime, cars, pets…). Everyone else gets ${SUN_LAUNCHES} launches to find it, and your closest one scores. The sun scores everyone's average, so pick something findable!</p>`
    : `<div class="sec">CATEGORY</div><div>${Object.keys(DATA.packs).map(v => opt('pack', v, st.settings.pack || 'all')).join('')}</div>
    <div class="sec">ROUNDS</div><div>${[3,5,7].map(v => opt('rounds', v, st.settings.rounds)).join('')}</div>
    ${mode === 'orbit' ? `<div class="sec">TIME PER ROUND</div><div>${[45,60,90].map(v => opt('secs', v, st.settings.secs)).join('')}</div>` : `<p class="mute small" style="margin:10px 0 0">Race: type words close to the core word to boost your car or boat. First to the finish wins!</p>`}`}
    ${host ? `<button class="btn pink wide" id="pStart" style="margin-top:14px" ${here.length < 2 ? 'disabled' : ''}>${ic('rocket')}${here.length < 2 ? 'WAITING FOR PLAYERS…' : 'START GAME'}</button>`
           : `<p class="center mute" style="margin:14px 0 6px">Waiting for the host to start…</p>`}`;
  if (host){
    document.querySelectorAll('.popt').forEach(b => b.onclick = () => { const k = b.dataset.k; st.settings[k] = (k === 'rounds' || k === 'secs' || k === 'laps') ? +b.dataset.v : b.dataset.v;
      if (k === 'mode'){ const ok = st.settings.mode === 'sun' ? [60,90,120] : [45,60,90]; if (!ok.includes(st.settings.secs)) st.settings.secs = st.settings.mode === 'sun' ? 90 : 60; }   // each game has its own time options
      tone(700,.05); hostBroadcast(); });
    const s2 = $('#pStart'); if (s2) s2.onclick = () => { if (st.players.filter(p => !p.gone).length >= 2) hostStartRound(); };
  }
}
// a little blinking dot on CUSTOMIZE when something new has unlocked
const czDot = () => typeof LOOK !== 'undefined' && LOOK.sget('orbit:czNew', false) ? '<i class="newdot"></i>' : '';
// back from CUSTOMIZE while in a party room: tell the room your new look (and take your new colour if it's free)
function czAfter(){ if (!Party.st || !Party.me) return; if (Party.isHost){ hostAddPlayer(Party.me.id, Party.me.name, myLk()); hostBroadcast(); } else send({ t: 'hello', name: Party.me.name, lk: myLk() }); }
const planetIconCache = {};
// look.js: your look as the short string other players get, and another player's look (parts unset = their old automatic look)
const myLk = () => typeof LOOK !== 'undefined' ? LOOK.enc() : '';
const LOOKS = new Map();
function lookOf(p, part){ if (!p || !p.lk || typeof LOOK === 'undefined') return null; let L = LOOKS.get(p.lk); if (!L){ if (LOOKS.size > 64) LOOKS.clear(); L = LOOK.dec(p.lk); LOOKS.set(p.lk, L); }
  const x = L[part]; return x && x.set ? x : null; }
// a player's icon: their avatar if they've made one, else their planet
function pIcon(p, h){ const av = lookOf(p, 'av'); return av ? `<img class="pi av" src="${LOOK.portrait(av)}" alt="" style="--pc:${p.color}${h ? ';height:' + h + 'px' : ''}">` : `<img class="pi" src="${planetIcon(p.color)}" alt=""${h ? ` style="height:${h}px"` : ''}>`; }
function planetIcon(c){ return planetIconCache[c] || (planetIconCache[c] = sphereIcon(c)); }

async function startPartyRound(st, silentReveal){
  stopRace();
  const sunM = isSunSt(st), core = coreOf(st);
  if (sunM) await loadSun().catch(() => {});   // for the hint words
  let word; try { word = await loadWord(core); } catch(e){ toast('COULD NOT LOAD WORD'); return; }
  clearScene(); Party.seen = new Set(); track(sunM ? 'sunswap' : 'party');
  const playing = st.round.ids.includes(Party.me.id), amSun = sunM && st.round.sun === Party.me.id, sp = sunM ? playerOf(st.round.sun) : null;
  G = { mode: 'party', sun: sunM, amSun, day: dayNum(), wi: core, word, guesses: [], landed: 0, done: !playing || !!silentReveal, busy: false, hints: sunM ? sunHints(word, st.round.topic) : null, hintN: 0 };
  { const sh = $('#shint'); if (sh){ sh.hidden = true; sh.innerHTML = ''; } }
  layout();
  if (sunM && !amSun && !silentReveal){ coreEl.style.fontSize = Math.round(coreFont() * 1.8) + 'px'; coreEl.textContent = '?'; sunBoost = 1.3; burst(CX, CY, '#ffd23f', 50, .15); }   // the word stays hidden
  else revealCore();
  renderHUD(); closeOv();
  if (playing && !silentReveal){ showDock(true);
    setFB(sunM ? `${ic('sun')} <b>${esc(sp ? sp.name : 'The sun')}</b> hid a word about <b>${esc(st.round.tname.toUpperCase())}</b>. ${SUN_LAUNCHES} launches: find it!` : `${ic('rocket')} Round ${st.round.n}: 3 launches. Go!`, true);
    sfx.start(); setTimeout(() => { const i = $('#inp'); i && i.focus(); }, 60); }
  else { showDock(false); $('#inrow').innerHTML = '';
    setFB(amSun && !silentReveal ? `${ic('sun')} You're the sun! Watch them hunt for <b style="color:var(--amber)">${esc(core.toUpperCase())}</b>. You score their average.` : playing || silentReveal ? '' : 'You joined mid-round. You\'re in from the next one!', true); }
}
function syncMystery(st){
  if (!G || G.mode !== 'party') return;
  Object.entries(st.guesses || {}).forEach(([id, gs]) => {
    if (id === Party.me.id) return;
    const pl = playerOf(id); if (!pl) return;
    gs.forEach(g => {
      const k = id + ':' + g.key; if (Party.seen.has(k)) return; Party.seen.add(k);
      if (g.hit){ toast(`${pl.name.toUpperCase()} FOUND THE SUN!`); [523, 659, 784, 1047].forEach((f, i) => tone(f, .16, 'triangle', .04, 0, i * .08)); sunBoost = 1.5; burst(CX, CY, pl.color, 40, .12); return; }
      // the sun watches with the words showing (they already know the answer); guessers only see whose planet it is
      const p = addPlanet({ name: g.name, key: g.key, s: g.s, rank: g.rank }, { color: pl.color, label: G.amSun ? String(g.name).toUpperCase() : pl.name.toUpperCase(), quiet: true, from: 'edge', party: true, look: lookOf(pl, 'planet') });
      p.owner = id; p.word = g.name;
      if (g.rank === 1) setTimeout(() => { if (!G || G.mode !== 'party') return;      // someone else found the #1 word: everyone hears about it
        toast(`${pl.name.toUpperCase()} FOUND A BLUE MOON!`); [784, 988, 1319].forEach((f, i) => tone(f, .18, 'triangle', .04, 0, i * .09)); shakeT = 200; }, 1050);
    });
  });
}
function partyLaunched(g){ const m = { key: g.key, name: g.name, s: g.s, rank: g.rank, ...(g.hit ? { hit: true } : {}) }; if (Party.isHost) return hostRecordGuess(Party.me.id, m);
  const n = Party.st && Party.st.round ? Party.st.round.n : 0, gid = Party.st && Party.st.gid; if (!Party.pending || Party.pending.n !== n || Party.pending.gid !== gid) Party.pending = { n, gid, gs: [], at: 0 };
  Party.pending.gs.push(m); Party.pending.at = performance.now(); send({ t: 'guess', g: m }); }
// after a connection blip, anything the host never got is sent again (the host ignores duplicates)
function partyResend(st){
  if (Party.isHost || !st || !st.round) return; const now = performance.now(), me = Party.me.id;
  const MP = Party.myPick;   // Sun Swap: a pick the host hasn't acted on yet goes again
  if (st.phase === 'pick' && st.round.sun === me && MP && MP.n === st.round.n && now - MP.at > 2500){ MP.at = now; send({ t: 'pick', n: MP.n, core: MP.core }); }
  if (st.phase !== 'round') return;
  const P = Party.pending;
  if (P && P.n === st.round.n && P.gid === st.gid && now - P.at > 2500){ const have = st.guesses && st.guesses[me] || [];
    const miss = P.gs.filter(g => !have.some(x => x.key === g.key || (g.hit && x.hit))); if (miss.length){ P.at = now; miss.forEach(g => send({ t: 'guess', g })); } }
  // only a finish from THIS round: when the next round's first state arrives, RACE still holds the last race's finish
  if (st.round.mode === 'race' && Party.finRound === st.round.n && window.RACE_ON && RACE.me && RACE.me.fin != null && st.fin && !st.fin[me] && now - (Party.finAt || 0) > 2500){
    Party.finAt = now; send({ t: 'fin', time: RACE.me.fin, words: RACE.words.slice(), n: st.round.n }); }
}
function partyDone(){ setFB(`${ic('check')} All ${maxG()} launched! Waiting for the others…`, true); showDock(false); $('#inrow').innerHTML = ''; }

function renderPBar(){
  const st = Party.st, bar = $('#pbar');
  if (!st || st.phase === 'lobby'){ bar.style.display = 'none'; return; }
  bar.style.display = 'block';
  if (!$('#ptFill')){ bar.innerHTML = `<div class="ptime"><i id="ptFill"></i><span id="ptTxt"></span></div><div class="pboard" id="pBoard"></div>`; Party.boardSig = ''; tickPBar(); }
  const ids = st.round ? st.round.ids : [];
  const rows = st.players.filter(p => !p.gone || ids.includes(p.id)).sort((a,b) => b.total - a.total);
  const L = launchesOf(st), sun = isSunSt(st) ? st.round.sun : null;
  const sig = JSON.stringify([sun, L, rows.map(p => [p.id, p.name, p.color, p.gone, p.total, (st.guesses[p.id] || []).length, ids.includes(p.id)])]);
  if (sig === Party.boardSig) return;            // nothing changed: leave the DOM alone (no flicker)
  Party.boardSig = sig;
  $('#pBoard').innerHTML = rows.map(p => {
    const n = (st.guesses[p.id] || []).length, inRound = ids.includes(p.id);
    return `<div class="pb ${p.gone ? 'gone' : ''}" style="--pc:${p.color}"><img class="pi" src="${planetIcon(p.color)}" alt=""><span class="nm">${esc(p.name)}</span>
      <span class="lz">${p.id === sun ? ic('sun') : inRound ? Array.from({length: L}, (_, i) => `<b class="${i < n || (st.guesses[p.id] || []).some(g => g.hit) ? 'on' : ''}"></b>`).join('') : ''}</span><span class="tt">${p.total}</span></div>`; }).join('');
}
function tickPBar(){
  const st = Party.st; const f = $('#ptFill'), t = $('#ptTxt');
  if (!st || !st.round || !f) return;
  if (st.phase === 'pick'){
    const left = Math.max(0, (Party.deadline - performance.now()) / 1000), sp = playerOf(st.round.sun);
    f.style.width = (left / SUN_PICK * 100) + '%'; f.style.background = '#ffd23f';
    t.textContent = `${(sp ? sp.name : '?').toUpperCase()} IS PICKING · ${Math.ceil(left)}s`;
    const w = $('#pkTime'); if (w) w.textContent = Math.ceil(left) + 's';
    // the sun chose a word but didn't press PICK: it goes in by itself just before the time runs out
    if (st.round.sun === Party.me.id && left < 1.6 && Party.pickSel && !Party.myPick){ const b = $('#sgGo'); b && b.click(); }
    return;
  }
  if (st.phase !== 'round'){ f.style.width = '0%'; t.textContent = st.phase === 'reveal' ? 'REVEAL' : ''; return; }
  const left = Math.max(0, (Party.deadline - performance.now()) / 1000), k = left / st.settings.secs;
  f.style.width = (k * 100) + '%'; f.style.background = left < 10 ? '#ff4848' : '#3ee6c4';
  t.textContent = `ROUND ${st.round.n}/${roundsOf(st)}${isSunSt(st) ? ' · ' + st.round.tname.toUpperCase() : ''} · ${Math.ceil(left)}s`;
  if (isSunSt(st)) sunHintTick(st, left);
  if (left <= 0 && G && G.mode === 'party' && !G.done){ G.done = true; partyDone(); setFB("Time's up!", false); }
  if (left > 0 && left < 5.5 && Math.ceil(left) !== tickPBar.last){ tickPBar.last = Math.ceil(left); tone(440, .06, 'square', .03); }
}
setInterval(tickPBar, 200);

function partyReveal(st){
  if (st.round.mode === 'race'){
    if (typeof raFinish === 'function' && RA.playing && !RA.finished) raFinish(false);
    $('#inrow').innerHTML = `<button class="btn wide" id="bRev" style="margin:0 0 8px">${ic('starInk')}RACE RESULTS</button>`; $('#bRev').onclick = () => revealCard(Party.st);
    const r = st.round.result.find(x => x.id === Party.me.id);
    if (r && r.place === 1) sfx.win(); else tone(330, .3, 'triangle', .05);
    Party.timers.push(setTimeout(() => revealCard(Party.st), 1800)); return;
  }
  if (G) { G.done = true; if (G.sun && !G.amSun && coreEl.textContent === '?') revealMystery(false); }
  showDock(false); $('#inrow').innerHTML = `<button class="btn wide" id="bRev" style="margin:0 0 8px">${ic('starInk')}ROUND RESULTS</button>`; $('#bRev').onclick = () => revealCard(Party.st);
  // reveal the hidden words with a little pop, one by one
  const myst = planets.filter(p => p.owner);
  myst.forEach((p, i) => Party.timers.push(setTimeout(() => {
    if (!p.lbl) return; p.lbl.textContent = String(p.word).toUpperCase(); p.lw = 0;
    burst(p.x, p.y, p.c, 14, .06); tone(500 + i*60, .06, 'square', .03);
  }, 300 + i * 160)));
  sunBoost = 1.4; waves.push({ x: CX, y: CY, t0: performance.now(), c: '#ffd23f', max: R * 1.1 });
  const winners = st.players.filter(p => st.round.ids.includes(p.id) && p.last === st.round.best && st.round.best > 0);
  if (winners.some(w => w.id === Party.me.id)) sfx.win(); else tone(330, .3, 'triangle', .05);
  Party.timers.push(setTimeout(() => revealCard(Party.st), 700 + myst.length * 160));
}
function revealCard(st){
  if (!st || st.phase !== 'reveal') return;
  const ids = st.round.ids, rows = st.players.filter(p => ids.includes(p.id)).sort((a,b) => b.last - a.last);
  if (st.round.mode === 'race') return raceRevealCard(st, rows);
  if (st.round.mode === 'sun') return sunRevealCard(st, rows);
  const winners = rows.filter(p => p.last === st.round.best && st.round.best > 0);
  const last = st.round.n >= roundsOf(st);
  openOv(`
    <div class="center" id="pRev"><span class="tag">ROUND ${st.round.n} OF ${roundsOf(st)}</span></div>
    <div class="center" style="font-family:'Press Start 2P',monospace;font-size:18px;color:#ffd23f;margin:12px 0 4px;text-shadow:2px 2px 0 #c2410c,4px 4px 0 var(--ink)">${ic('sun','style="height:20px;vertical-align:-3px;margin-right:8px"')}${esc(st.round.core.toUpperCase())}</div>
    <div class="verdict" style="margin:10px 0;color:var(--amber)">${winners.length ? ic('trophy') + winners.map(w => esc(w.name.toUpperCase())).join(' & ') + (winners.length > 1 ? ' TIE!' : ' WINS!') : 'NO POINTS THIS ROUND'}</div>
    <div class="rtab">${rows.map((p, i) => `<div class="rr" style="--pc:${p.color}">
        <div class="rh">${pIcon(p)}<b>${esc(p.name)}</b><span class="rs">+${p.last}</span></div>
        <div class="miss">${(st.guesses[p.id] || []).sort((a,b) => b.s - a.s).map(g => g.rank === 1 ? `<span class="chip" style="color:#d9ecff;border-color:#6fbcff">${ic('bmoonIc')}${esc(cap(g.name))} <span style="color:#9fd4ff">BLUE MOON</span> ${ptsOf(g.s)}</span>`
                                                         : `<span class="chip" style="color:${TIER(g.s).c}">${ic(TIER(g.s).ic)}${esc(cap(g.name))} <span class="mute">${rankTxt(g)}</span> ${ptsOf(g.s)}</span>`).join('') || '<span class="mute small">no launches</span>'}</div>
      </div>`).join('')}</div>
    ${G && G.word ? closestBlock(G.word, new Set(Object.values(st.guesses || {}).flat().map(g => g.key))) : ''}
    ${Party.isHost ? `<button class="btn pink wide" id="pNext" style="margin-top:14px">${ic('play')}${last ? 'FINAL RESULTS' : 'NEXT ROUND'}</button>`
                   : `<p class="center mute" style="margin:14px 0 4px">Waiting for the host…</p>`}
    <button class="btn ghost wide" id="pView">${ic('ringed')}VIEW ORBIT</button>`);
  $('#pView').onclick = closeOv;
  if (Party.isHost) $('#pNext').onclick = hostNext;
}
function sunRevealCard(st, rows){
  const sp = playerOf(st.round.sun), N = roundsOf(st), last = st.round.n >= N;
  const winners = rows.filter(p => p.last === st.round.best && st.round.best > 0);
  const chip = g => g.hit ? `<span class="chip" style="color:var(--amber)">${ic('sun')}${esc(cap(g.name))} <span style="color:#ffe9a8">THE SUN</span> ${SUN_HIT}</span>`
    : g.rank === 1 ? `<span class="chip" style="color:#d9ecff">${ic('bmoonIc')}${esc(cap(g.name))} <span style="color:#9fd4ff">BLUE MOON</span> ${ptsOf(g.s)}</span>`
    : `<span class="chip" style="color:${TIER(g.s).c}">${ic(TIER(g.s).ic)}${esc(cap(g.name))} <span class="mute">${rankTxt(g)}</span> ${ptsOf(g.s)}</span>`;
  openOv(`
    <div class="center" id="pRev"><span class="tag">ROUND ${st.round.n} OF ${N}</span></div>
    <div class="center" style="font-family:'Press Start 2P',monospace;font-size:18px;color:#ffd23f;margin:12px 0 4px;text-shadow:2px 2px 0 #c2410c,4px 4px 0 var(--ink)">${ic('sun','style="height:20px;vertical-align:-3px;margin-right:8px"')}${esc(st.round.core.toUpperCase())}</div>
    <div class="center mute small">${esc(sp ? sp.name : 'The sun')}'s word · ${esc(st.round.tname)}</div>
    <div class="verdict" style="margin:10px 0;color:var(--amber)">${winners.length ? ic('trophy') + winners.map(w => esc(w.name.toUpperCase())).join(' & ') + (winners.length > 1 ? ' TIE!' : ' WINS!') : 'NOBODY GOT CLOSE'}</div>
    <div class="rtab">
      ${sp ? `<div class="rr sunrow" style="--pc:${sp.color}"><div class="rh">${pIcon(sp)}<b>${esc(sp.name)}</b><span class="mute small">${ic('sun', 'style="margin-right:6px"')}SUN · THEIR AVERAGE</span><span class="rs">+${sp.last}</span></div></div>` : ''}
      ${rows.map(p => { const gs = (st.guesses[p.id] || []).slice().sort((a, b) => b.s - a.s);
        return `<div class="rr" style="--pc:${p.color}"><div class="rh">${pIcon(p)}<b>${esc(p.name)}</b><span class="rs">+${p.last}</span></div>
          <div class="miss">${gs.map(chip).join('') || '<span class="mute small">no launches</span>'}</div></div>`; }).join('')}</div>
    <p class="center mute small" style="margin:6px 0 0">Closest launch counts. The sun scores everyone's average.</p>
    ${G && G.word ? closestBlock(G.word, new Set(Object.values(st.guesses || {}).flat().map(g => g.key))) : ''}
    ${Party.isHost ? `<button class="btn pink wide" id="pNext" style="margin-top:14px">${ic('play')}${last ? 'FINAL RESULTS' : 'NEXT SUN'}</button>`
                   : `<p class="center mute" style="margin:14px 0 4px">Waiting for the host…</p>`}
    <button class="btn ghost wide" id="pView">${ic('ringed')}VIEW ORBIT</button>`);
  $('#pView').onclick = closeOv;
  if (Party.isHost) $('#pNext').onclick = hostNext;
}
// Sun Swap pick phase: the sun gets the word picker; everyone else sees who's picking and the topic
async function showPick(st){
  const r = st.round, me = Party.me.id, sp = playerOf(r.sun), N = roundsOf(st);
  if (G){ G.done = true; G.busy = false; } showDock(false); $('#inrow').innerHTML = ''; setFB('');
  Party.pickSel = null; Party.myPick = null;
  if (r.sun !== me){
    openOv(`<div class="center" id="pPick"><span class="tag">ROUND ${r.n} OF ${N}</span></div>
      <div class="sunwho">${sp ? pIcon(sp, 30) : ''}<b style="color:${sp ? sp.color : 'var(--cream)'}">${esc((sp ? sp.name : '?').toUpperCase())}</b> IS THE SUN</div>
      <p class="center" style="margin:6px 0">They're secretly picking a word about</p>
      <div class="suntopic">${esc(r.tname.toUpperCase())}</div>
      <p class="center mute small">Then you get <b>${SUN_LAUNCHES} launches</b> to find it. Your closest launch scores, and the word itself is worth ${SUN_HIT}!</p>
      <div class="center sgtime" id="pkTime"></div>
      <button class="btn ghost wide" id="pLeave">LEAVE ROOM</button>`, false);
    $('#pLeave').onclick = () => leaveParty();
    return;
  }
  let S; try { S = await loadSun(); } catch (e){ toast('COULD NOT LOAD TOPICS'); return; }
  const cur = Party.st; if (!cur || cur.phase !== 'pick' || cur.round.n !== r.n || cur.round.topic !== r.topic) return;
  const used = sunUsed(cur), all = ((S[r.topic] || {}).cores || []).filter(c => !used.includes(c));
  const known = all.slice(0, Math.max(24, Math.round(all.length * .6)));   // ideas lean to the better-known words (lists start with them)
  const ideas = () => known.slice().sort(() => Math.random() - .5).slice(0, 8);
  sfx.start();
  openOv(`<div class="center" id="pPick"><span class="tag">ROUND ${r.n} OF ${N}</span></div>
    <div class="sunwho">${ic('sun', 'style="height:26px"')}YOU'RE THE SUN</div>
    <div class="suntopic">${esc(r.tname.toUpperCase())}</div>
    <p class="center small" style="margin:4px 0 0">Pick a secret word. The others get ${SUN_LAUNCHES} launches to find it, and you score <b>their average</b>: make it findable!</p>
    <div class="sec sgsec">IDEAS <button class="sgc sgmini" id="sgMore">SHUFFLE</button></div>
    <div class="sgl" id="sgIdeas"></div>
    <div class="sec">OR ANY OF THE ${all.length}</div>
    <input type="text" class="namein sgfind" id="sgFind" placeholder="search…" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="20">
    <div class="sgl sgall" id="sgAll"></div>
    <button class="btn pink wide" id="sgGo" style="margin-top:12px" disabled>CHOOSE A WORD</button>
    <div class="center sgtime" id="pkTime"></div>
    ${r.rr ? '' : `<button class="btn ghost wide" id="sgNew">NEW TOPIC (ONCE)</button>`}`, false);
  const chips = ws => ws.map(w => `<button class="sgc ${w === Party.pickSel ? 'on' : ''}" data-w="${esc(w)}">${esc(w.toUpperCase())}</button>`).join('');
  const wire = box => box.querySelectorAll('.sgc').forEach(b => b.onclick = () => { if (Party.myPick) return;
    Party.pickSel = b.dataset.w; tone(700, .05); card.querySelectorAll('.sgl .sgc').forEach(x => x.classList.toggle('on', x.dataset.w === Party.pickSel));
    const go = $('#sgGo'); go.disabled = false; go.textContent = 'PICK ' + Party.pickSel.toUpperCase(); });
  const showIdeas = () => { const b = $('#sgIdeas'); b.innerHTML = chips(ideas()); wire(b); };
  const showAll = () => { const q = norm($('#sgFind').value || ''), b = $('#sgAll');
    const hit = q ? all.filter(w => norm(w).startsWith(q)).concat(all.filter(w => !norm(w).startsWith(q) && norm(w).includes(q))) : all.slice().sort();
    b.innerHTML = hit.length ? chips(hit) : '<span class="mute small">nothing on this topic matches</span>'; wire(b); };
  showIdeas(); showAll();
  $('#sgMore').onclick = () => { tone(520, .04, 'square', .025); showIdeas(); };
  $('#sgFind').oninput = showAll;
  $('#sgGo').onclick = () => { const w = Party.pickSel; if (!w || Party.myPick) return;
    Party.myPick = { n: r.n, core: w, at: performance.now() }; const go = $('#sgGo'); go.disabled = true; go.textContent = 'LOCKED IN…'; sfx.launch();
    if (Party.isHost) hostSunChose(me, r.n, w); else send({ t: 'pick', n: r.n, core: w }); };
  const nb = $('#sgNew'); if (nb) nb.onclick = () => { if (Party.myPick) return; nb.disabled = true; if (Party.isHost) hostSunReroll(me, r.n); else send({ t: 'reroll', n: r.n }); };
}
function raceRevealCard(st, rows){
  const last = st.round.n >= st.settings.rounds, res = st.round.result, win = playerOf(res[0].id);
  openOv(`
    <div class="center" id="pRev"><span class="tag">RACE ${st.round.n} OF ${st.settings.rounds}</span></div>
    <div class="center" style="font-family:'Press Start 2P',monospace;font-size:18px;color:#ffd23f;margin:12px 0 4px;text-shadow:2px 2px 0 #c2410c,4px 4px 0 var(--ink)">${esc(st.round.core.toUpperCase())}</div>
    <div class="verdict" style="margin:10px 0;color:var(--amber)">${ic('trophy')}${esc((win ? win.name : '?').toUpperCase())} WINS THE RACE!</div>
    <div class="rtab">${res.map(r => { const p = playerOf(r.id); if (!p) return ''; const gs = st.guesses[p.id] || [];
      return `<div class="rr" style="--pc:${p.color}"><div class="rh"><span class="rplace">${r.place === 1 ? ic('trophy') : ''}${PLACE(r.place).toUpperCase()}</span>${pIcon(p)}<b>${esc(p.name)}</b><span class="mute small">${r.time !== null ? r.time.toFixed(1) + 's' : 'DNF ' + r.pct + '%'}</span><span class="rs">+${p.last}</span></div>
        <div class="miss">${gs.map(g => `<span class="chip" style="color:${TIER(g.s).c}">${ic(TIER(g.s).ic)}${esc(cap(g.name))} <span class="mute">${rankTxt(g)}</span></span>`).join('') || '<span class="mute small">no words</span>'}</div></div>`; }).join('')}</div>
    ${closestBlock(RACE.word && RACE.word.w === st.round.core ? RACE.word : null, new Set(Object.values(st.guesses || {}).flat().map(g => g.key)))}
    ${Party.isHost ? `<button class="btn pink wide" id="pNext" style="margin-top:14px">${ic('play')}${last ? 'FINAL RESULTS' : 'NEXT RACE'}</button>` : `<p class="center mute" style="margin:14px 0 4px">Waiting for the host…</p>`}
    <button class="btn ghost wide" id="pView">VIEW TRACK</button>`);
  $('#pView').onclick = closeOv;
  if (Party.isHost) $('#pNext').onclick = hostNext;
}
function podium(st){
  stopRace();
  clearScene(); G = null; renderHUD(); showDock(false); $('#inrow').innerHTML = ''; setFB('');
  const rows = st.players.filter(p => !p.gone || p.total > 0).sort((a,b) => b.total - a.total || b.wins - a.wins);
  const top = rows.slice(0, 3), order = [top[1], top[0], top[2]];
  sfx.win(); sunBoost = 2;
  // you won the whole game (top score; a tie counts): unlocks customization. Once per game.
  const tok = st.code + ':' + rows.map(p => p.id + p.total).join(',');
  if (rows[0] && Party.me && rows.some(p => p.id === Party.me.id && p.total === rows[0].total && p.total > 0) && Party.wonTok !== tok && typeof LOOK !== 'undefined'){ Party.wonTok = tok; LOOK.bump('pw'); }
  openOv(`
    <div class="logo"><h1 style="font-size:34px">FINAL</h1></div>
    <div class="podium">${order.map((p, i) => p ? `<div class="pod p${[2,1,3][i]}" style="--pc:${p.color}">
        ${[2,1,3][i] === 1 ? ic('trophy','style="height:30px"') : ''}${pIcon(p, [2,1,3][i] === 1 ? 34 : 26)}
        <b>${esc(p.name)}</b><span>${p.total}</span><div class="step">${[2,1,3][i]}</div></div>` : '<div></div>').join('')}</div>
    ${rows.length > 3 ? `<div class="rtab">${rows.slice(3).map((p, i) => `<div class="rh" style="--pc:${p.color}"><span class="mute">${i + 4}.</span>${pIcon(p)}<b>${esc(p.name)}</b><span class="rs">${p.total}</span></div>`).join('')}</div>` : ''}
    <div class="center mute small" style="margin-top:8px">${rows.map(p => `${esc(p.name)}: ${p.wins} round win${p.wins === 1 ? '' : 's'}`).join(' · ')}</div>
    ${Party.isHost ? `<button class="btn pink wide" id="pAgain" style="margin-top:14px">${ic('play')}PLAY AGAIN</button>` : `<p class="center mute">The host can start another game.</p>`}
    <button class="btn alt wide" id="pShareRes">${ic('share')}SHARE RESULT</button>
    <button class="btn ghost wide" id="pLeave">LEAVE ROOM</button>`);
  $('#pLeave').onclick = () => leaveParty();
  $('#pShareRes').onclick = () => share(`ORBIT party 🪐 ${rows.map((p, i) => `${['🥇','🥈','🥉'][i] || (i+1)+'.'} ${p.name} ${p.total}`).join('  ')}\n${baseURL()}`);
  if (Party.isHost) $('#pAgain').onclick = hostAgain;
}

/* ---------------- boot ---------------- */
buildIcons();
const qs = new URLSearchParams(location.search);
let CHALLENGE = qs.get('c') ? b64d(qs.get('c')) : null;
let GO_LINK = ['daily', 'mystery', 'lastcall'].includes(qs.get('go')) ? qs.get('go') : null;
let ROOM_LINK = /^[A-Za-z]{4}$/.test(qs.get('room') || '') ? qs.get('room').toUpperCase() : null;
if (CHALLENGE && !(typeof CHALLENGE.w === 'string' && /^[a-z]{2,20}$/.test(CHALLENGE.w) && Array.isArray(CHALLENGE.g))) CHALLENGE = null;
if (CHALLENGE) CHALLENGE.g = CHALLENGE.g.filter(k => typeof k === 'string').slice(0, 8);
if (CHALLENGE) CHALLENGE.t = Math.max(0, Math.min(800, +CHALLENGE.t || 0));

const setMuteIcon = () => $('#bMute').innerHTML = ic(muted ? 'noteOff' : 'note');
setMuteIcon();
$('#bMute').onclick = () => { muted = !muted; store.set('orbit:mute', muted); setMuteIcon(); if (!muted) tone(660,.08); };
$('#bHelp').onclick = help;
$('#bBack').onclick = goHome;
$('#bEnd').onclick = () => { const r = Party.st && Party.st.phase === 'round'; $('#emRound').style.display = r ? '' : 'none'; $('#endMenu').classList.add('on'); };
$('#emCancel').onclick = () => $('#endMenu').classList.remove('on');
$('#endMenu').onclick = e => { if (e.target.id === 'endMenu') $('#endMenu').classList.remove('on'); };
$('#emRound').onclick = () => { $('#endMenu').classList.remove('on'); hostEnd('round'); };
$('#emParty').onclick = () => { $('#endMenu').classList.remove('on'); hostEnd('party'); };
addEventListener('resize', layout);
layout(); renderHUD(); showDock(true); $('#inp').disabled = true; $('#bLaunch').disabled = true;
(function demo(){ [1,3,9,40,150,900].forEach(r => addPlanet({name:'', key:'d'+r, rank:r, s:sOf(r)}, {instant:true, noLabel:true})); coreEl.textContent = '?'; coreEl.style.fontSize = '16px'; })();
requestAnimationFrame(frame);
const BOOT = loadBase().catch(e => { console.error(e); return 'fail'; });
setTimeout(() => track('open'), 1500);
if (window.ORBIT_MOVED) setTimeout(() => toast('ORBIT MOVED TO PLAY-ORBIT.FUN · YOUR STREAK CAME WITH YOU'), 2500);   // after discord.js has set IN_DISCORD
if (document.fonts) document.fonts.ready.then(() => { planets.forEach(p => p.lw = 0); coreEl.style.fontSize = coreFont()+'px'; });
intro();
