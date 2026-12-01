/* =====================================================================
   ORBIT RACE: type words close to the core word to boost your car.
   Pseudo-3D night highway (scanline road), original pixel cars with
   neon underglow, smooth glow layer on top. Solo vs bots or Party.
   Uses globals from index.html (find, TIER, cx, gx, W, H, S, …).
   ===================================================================== */
window.RACE_ON = false;
const RACE = { cars: [], me: null, word: null, used: new Set(), words: [], phase: 'idle', goAt: 0, endAt: 0,
  solo: true, shake: 0, skyOff: 0, lastSend: 0, finishedShown: false, packName: '' };
const R_LEN = 1000, R_BASE = 12, R_TAU = 2.2, R_VMAX = 92, R_LIMIT = 75;    // metres, m/s, seconds
const R_LANES = [-5.25, -1.75, 1.75, 5.25], R_CAMH = 2.4, R_CAMBACK = 9.5, R_FAR = 420;
const BOT_NAMES = ['VOLT', 'NOVA', 'BLAZE', 'ZED', 'ECHO', 'RIOT', 'KAI'];
const PLACE = n => n + (['th','st','nd','rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : Math.min(n % 10, 4) % 4] || 'th');
function tierBoost(rank){
  if (rank <= 3)   return { dv: 42, nm: 'MEGA NITRO', col: '#c79bff', nitro: 2 };
  if (rank <= 10)  return { dv: 34, nm: 'NITRO',      col: '#ff5a36', nitro: 1 };
  if (rank <= 60)  return { dv: 24, nm: 'TURBO',      col: '#ffb627', nitro: 0 };
  if (rank <= 400) return { dv: 16, nm: 'BOOST',      col: '#ffe066', nitro: 0 };
  return                  { dv: 9,  nm: 'NUDGE',      col: '#5ab0ff', nitro: 0 };
}

/* ---------------- setup ---------------- */
function stopRace(){
  window.RACE_ON = false; RACE.phase = 'idle';
  if (typeof closeRaceNet === 'function') closeRaceNet();
  if (typeof stop3D === 'function') stop3D();
  if (typeof raStop === 'function') raStop();
  RACE.cars.forEach(c => c.lbl && c.lbl.remove()); RACE.cars = [];
  document.body.classList.remove('racing', 'raceload'); $('#raceHud').style.display = 'none'; $('#raceCount').textContent = '';
  clearInterval(RACE.botT);
}
async function startRace(opts){
  // opts: {core, solo, players:[{id,name,color}], meId, goIn(ms), packName}
  let word; try { word = await loadWord(opts.core); } catch(e){ toast('COULD NOT LOAD WORD'); return false; }
  if (!opts.solo && typeof track === 'function') track('party');
  if (typeof clearScene === 'function') clearScene();
  stopRace();
  G = null; renderHUD();
  // road or water: solo races take turns, party races pick from the round's word so every player gets the same course
  const sea = opts.sea != null ? !!opts.sea : [...String(opts.core)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) | 0, 7) & 1;
  Object.assign(RACE, { word, used: new Set(), words: [], phase: 'count', solo: !!opts.solo, round: opts.round ?? null, wordsAt: 0, shake: 0, skyOff: 0, sea: !!sea && !R3.failed,
    goAt: performance.now() + (opts.goIn ?? 3600), finishedShown: false, winCounted: false, packName: opts.packName || '' });
  RACE.endAt = RACE.goAt + R_LIMIT * 1000;
  RACE.cars = opts.players.map((p, i) => { const look = p.look || (p.lk && typeof LOOK !== 'undefined' ? LOOK.dec(p.lk) : null), car = look && look.car && look.car.set ? look.car : null;
    return { id: p.id, name: p.name, color: p.color, bot: !!p.bot, skill: p.skill || 1, look,
      paint: car && car.paint !== 'auto' ? car.paint : p.color,                  // (the 2D fallback road uses this)
      d: 0, gridOff: i >= 4 ? -9 : 0, v: 0, lane: R_LANES[[1, 2, 0, 3][i % 4]], x: 0, style: car ? ['gt', 'super', 'hyper', 'muscle', 'proto'].indexOf(car.body) % 3 : i % 3,
      fin: null, flame: 0, nitro: 0, nextBot: 0, at: performance.now() }; });
  RACE.cars.forEach(c => { c.x = c.lane; });
  RACE.me = RACE.cars.find(c => c.id === opts.meId);
  RACE.cars.forEach(c => { if (c !== RACE.me){ const l = document.createElement('div'); l.className = 'lbl'; l.textContent = c.name.toUpperCase(); l.style.color = c.color; labels.appendChild(l); c.lbl = l; } });
  window.RACE_ON = true;
  if (!opts.solo && typeof openRaceNet === 'function') openRaceNet();     // party: positions get their own channel (doesn't hold up the race)
  document.body.classList.add('racing'); document.body.classList.toggle('ingame', !!opts.solo);
  coreEl.textContent = '';
  const hud = $('#raceHud'); hud.style.display = 'block';
  hud.innerHTML = `
    <div class="rcore"><span class="rcat">${esc(RACE.packName || 'CORE WORD')}</span><b>${esc(word.w.toUpperCase())}</b></div>
    <div class="rpos" id="rPos">–</div>
    <div class="rspd"><b id="rSpd">0</b><span>${RACE.sea ? 'KNOTS' : 'KM/H'}</span><i id="rTime">75.0</i></div>
    <div class="rprog" id="rProg">${RACE.cars.map(c => `<span class="rdot ${c === RACE.me ? 'me' : ''}" data-id="${esc(c.id)}" style="--pc:${c.color}"></span>`).join('')}<em class="rflag"></em></div>`;
  closeOv(); showDock(true);
  const i = $('#inp'); i.placeholder = 'type words close to ' + word.w + '…'; i.disabled = true; $('#bLaunch').innerHTML = `${ic('fire')}BOOST`;
  setFB(`Words close to <b style="color:var(--amber)">${esc(word.w.toUpperCase())}</b> boost your ${RACE.sea ? 'boat' : 'car'}. Closer = faster!`, true);
  if (RACE.solo){ clearInterval(RACE.botT); RACE.botT = setInterval(botTick, 120); }
  raStart(RACE.goAt - performance.now());       // music: build-up now, drop on GO
  if (!R3.failed) document.body.classList.add('raceload');   // hide the 2D road while 3D loads (no flash)
  if (await init3D()) await setupRace3D(); else RACE.sea = false;      // 3D highway when WebGL works, otherwise the 2D road
  document.body.classList.remove('raceload');
  return true;
}
async function startSoloRace(packId){
  typeof track === 'function' && track('race');
  if (typeof loveNote === 'function') await loveNote();
  const pack = DATA.packs[packId] || DATA.packs.all, pool = pack.cores;
  const core = pool[Math.floor(Math.random() * pool.length)];
  const me = { id: 'me', name: store.get('orbit:name', '') || 'YOU', color: '#3ee6c4', look: typeof LOOK !== 'undefined' ? LOOK.get() : null };
  const names = [...BOT_NAMES].sort(() => Math.random() - .5);
  // the bots get their own looks (the same one every time for the same bot), so the grid isn't three copies of the stock car
  const bots = [0, 1, 2].map(i => ({ id: 'bot' + i, name: names[i], color: ['#ff5d8f','#ffe066','#c79bff'][i], bot: true, skill: [0.82, 1, 1.15][i], look: typeof LOOK !== 'undefined' ? LOOK.botLook(names[i]) : null }));
  RACE.soloPack = packId;
  const sea = !store.get('orbit:rsea', false); store.set('orbit:rsea', sea);   // alternate: road, water, road…
  startRace({ core, solo: true, sea, players: [me, ...bots], meId: 'me', packName: pack.name.toUpperCase() });
}

/* ---------------- input ---------------- */
function raceWord(){
  const i = $('#inp'), raw = i.value.trim();
  if (!raw || RACE.phase !== 'go' || !RACE.me || RACE.me.fin) return;
  i.value = '';
  if (!/^[a-zA-ZÀ-ɏ][a-zA-ZÀ-ɏ '\-]{0,23}$/.test(raw)) return nope('Letters only!');
  const n = norm(raw), ck = RACE.word.core, stem = ck.endsWith('e') && ck.length > 3 ? ck.slice(0, -1) : ck;
  if (n === ck || (n.startsWith(stem) && n.length - stem.length <= 4) || (ck.startsWith(n) && ck.length - n.length <= 2)) return nope("That's the core word!");
  const e = find(RACE.word, raw);
  if (!e){ sfx.err(); return setFB(`"${esc(raw.slice(0, 18))}" isn't a word we know. No boost.`); }
  if (e.far){ sfx.err(); return setFB(`${esc(cap(e.name))} is too far from ${esc(RACE.word.w.toUpperCase())}. No boost.`); }
  if (RACE.used.has(e.key)) return nope(`Already used ${esc(cap(e.name))}!`);
  RACE.used.add(e.key); RACE.words.push({ key: e.key, name: e.name, s: e.s, rank: e.rank });
  const b = tierBoost(e.rank);
  applyBoost(RACE.me, b);
  if (typeof r3Word === 'function') r3Word(e, b);
  setFB(`${ic(TIER(e.s).ic)} <b style="color:${b.col}">${b.nm}!</b> ${esc(cap(e.name))} · ${rankTxt(e)}`, true);
  if (!RACE.solo){ sendPos(true); sendWords(false); }
}
// party: your word list goes to the host for the results screen. Not after every word (that was most of a big race's
// traffic): at most every 8 s, and once more when time runs out. Finishers send theirs with the finish.
function sendWords(final){
  const now = performance.now(); if (!final && now - (RACE.wordsAt || 0) < 8000) return; RACE.wordsAt = now;
  const ws = RACE.words.slice(-60); if (Party.isHost) return hostRaceWords(Party.me.id, ws);
  send({ t: 'w', words: ws, n: RACE.round });
}
function applyBoost(c, b){
  c.v = Math.min(R_VMAX, c.v + b.dv); c.flame = 1 + b.nitro * .8; c.nitro = b.nitro;
  if (c === RACE.me){
    if (b.nitro) RACE.shake = 380 + b.nitro * 120;
    raBoost(b);
  }
}

/* ---------------- racing lines ----------------
   Each car picks where to be on the road like a racer would: its own line, the inside of bends,
   pulling out to overtake the car ahead and cutting back in, bots covering a car that's catching
   them, and never overlapping a car alongside. Purely positional: it doesn't change anyone's speed. */
const R_XMAX = 6.0;
const VD = c => c.d + (c.gridOff || 0);         // where the car is drawn: second-row cars start a car length back                                     // road half-width is 7.6, cars are ~2 wide
const clampX = (v, a) => Math.max(-a, Math.min(a, v));
function crowdAt(c, x){ let k = 0; RACE.cars.forEach(o => { if (o !== c && Math.abs(o.vd - c.vd) < 14 && Math.abs(o.x - x) < 2.4) k += 4; }); return k; }
function steerCars(dt){
  if (RACE.phase === 'count') return;
  const s = dt / 1000, now = performance.now(), cars = RACE.cars;
  const has3D = typeof R3 !== 'undefined' && R3.ok && typeof frameAt === 'function';
  // first seconds: everyone holds their grid lane, then eases into racing lines (no stampede to the middle)
  const settle = Math.max(0, Math.min(1, ((now - RACE.goAt) / 1000 - 1.8) / 3.2));
  cars.forEach(c => { c.vd = VD(c); });
  cars.forEach(c => {
    const A = c.ai || (c.ai = { tx: c.x, vx: 0, mode: 'line', target: null, until: 0, pref: c.lane * .72, aggr: .5 + Math.random(), defend: 0, defX: 0 });
    // racing line: own spot on the road, pulled towards the inside of the next bend
    let line = A.pref;
    if (has3D){ const f0 = frameAt(c.vd + 6), f1 = frameAt(c.vd + 50); const lat = (f1.x - f0.x) * f0.rx + (f1.z - f0.z) * f0.rz; line += clampX(lat * .3, 3.2); }
    line = c.lane + (line - c.lane) * settle;
    // who's in front of me, and how fast am I closing on them
    let ahead = null, gap = 1e9;
    cars.forEach(o => { if (o === c) return; const dd = o.vd - c.vd, look = 14 + Math.max(0, c.v - o.v) * 1.9;
      if (dd > 0 && dd < look && Math.abs(o.x - c.x) < 2.3 && dd < gap){ gap = dd; ahead = o; } });
    if (A.mode === 'pass' && (!A.target || c.vd > A.target.vd + 5 || c.vd < A.target.vd - 30 || now > A.until)){ A.mode = 'line'; A.target = null; }
    if (A.mode === 'line' && ahead && c.v > ahead.v + .8 && (settle > .5 || c.v > ahead.v + 3)){
      const opts = [ahead.x - 2.75, ahead.x + 2.75].filter(x => Math.abs(x) <= R_XMAX)
        .map(x => ({ x, cost: Math.abs(x - c.x) + Math.abs(x - line) * .3 + crowdAt(c, x) })).sort((a, b) => a.cost - b.cost);
      if (opts.length){ A.mode = 'pass'; A.target = ahead; A.tx = opts[0].x; A.until = now + 7000; }
    }
    // drafting: tuck in behind a car not far ahead (then pull out when closing on it)
    if (A.mode === 'line' && settle >= 1){ let lead = null, lg = 1e9;
      cars.forEach(o => { const dd = o.vd - c.vd; if (o !== c && dd > 6 && dd < 32 && Math.abs(o.x - c.x) < 4.5 && dd < lg){ lg = dd; lead = o; } });
      A.tx = lead ? line + (lead.x - line) * .65 : line; }
    else if (A.mode === 'line') A.tx = line;
    let tgt = A.tx;
    // bots being caught sometimes move across to cover the line, briefly
    if (c !== RACE.me && !c.fin && settle >= 1){
      if (now > A.defend){ const chaser = cars.find(o => o !== c && o.vd < c.vd && c.vd - o.vd < 11 && o.v > c.v + 1.5 && o.ai && o.ai.mode === 'pass');
        if (chaser && Math.random() < s * .5 * A.aggr){ A.defend = now + 1300; A.defX = chaser.ai.tx; } }
      if (now < A.defend) tgt += (A.defX - tgt) * .55;
    }
    // never overlap a car alongside; and move over a little for a car coming up fast behind in the same spot
    let tight = false;
    cars.forEach(o => { if (o === c) return; const dd = o.vd - c.vd, dx = c.x - o.x, side = dx >= 0 ? 1 : -1;
      if (Math.abs(dd) < 6 && Math.abs(dx) < 2.5){ tgt += (2.5 - Math.abs(dx)) * side * 1.6; tight = true; }
      if (dd < 0 && dd > -12 && o.v > c.v + 4 && Math.abs(dx) < 2.2) tgt += side * 1.2; });
    tgt = clampX(tgt, R_XMAX);
    // steer smoothly: spring towards the target, faster when there's a car to get round
    const urgent = ahead ? Math.max(0, c.v - ahead.v) : 0, vmax = tight ? 7 : 2.6 + Math.min(4.5, urgent * .18);
    A.vx = clampX(A.vx + ((tgt - c.x) * (tight ? 5 : 2.4) - A.vx * (tight ? 3.4 : 2.6)) * s, vmax);
    c.x = clampX(c.x + A.vx * s, R_XMAX + .4);
  });
  // last-moment swerve: if two cars would still overlap (a big boost right behind someone), both dodge apart fast
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++){
    const a = cars[i], b = cars[j], dd = Math.abs(a.vd - b.vd), dx = a.x - b.x;
    if (dd < 4.8 && Math.abs(dx) < 2.3){
      let side = dx >= 0 ? 1 : -1; if (Math.abs(a.x + side) > R_XMAX + .4 || Math.abs(b.x - side) > R_XMAX + .4) side = -side;
      const need = (2.3 - Math.abs(dx)) * Math.min(1, s * 26) * .5;
      a.x = clampX(a.x + side * need, R_XMAX + .4); b.x = clampX(b.x - side * need, R_XMAX + .4);
      if (a.ai) a.ai.vx += side * need * 6; if (b.ai) b.ai.vx -= side * need * 6;
    }
  }
}

/* ---------------- simulation ---------------- */
function stepCar(c, dt){
  const s = dt / 1000;
  if (RACE.phase === 'count'){ c.v = 0; return; }
  const target = c.fin ? R_BASE * .6 : R_BASE;
  c.v = target + (c.v - target) * Math.exp(-s / R_TAU);
  c.d += c.v * s;
  if (c.corr){ const k = 1 - Math.exp(-s / .3), dd = c.corr * k; c.d += dd; c.corr -= dd; if (Math.abs(c.corr) < .01) c.corr = 0; }   // other players: smooth network corrections
  // second-row cars close the visual gap only when there's open road ahead of them
  if (c.gridOff && RACE.phase !== 'count' && performance.now() > RACE.goAt + 800){
    const vd = VD(c), blocked = RACE.cars.some(o => o !== c && VD(o) - vd > 0 && VD(o) - vd < 8 && Math.abs(o.x - c.x) < 2.4);
    if (!blocked){ c.gridOff *= Math.exp(-s / 1.6); if (c.gridOff > -.05) c.gridOff = 0; }
  }
  c.flame = Math.max(0, c.flame - s * 1.6);
  if (!c.fin && c.d >= R_LEN){
    c.fin = (performance.now() - RACE.goAt) / 1000;
    if (c === RACE.me) myFinish();
  }
}
function botTick(){
  if (RACE.phase !== 'go') return;
  const now = performance.now();
  RACE.cars.forEach(c => {
    if (!c.bot || c.fin) return;
    if (!c.nextBot) c.nextBot = now + 1200 + Math.random() * 1500;
    if (now >= c.nextBot){
      const r = Math.random(), rank = r < .13 * c.skill ? 1 + (Math.random() * 10 | 0) : r < .45 ? 11 + (Math.random() * 50 | 0) : r < .8 ? 61 + (Math.random() * 300 | 0) : 401 + (Math.random() * 3000 | 0);
      applyBoost(c, tierBoost(rank));
      c.nextBot = now + (2300 + Math.random() * 2000) / c.skill;
    }
  });
}
function myFinish(){
  const me = RACE.me;
  const place = 1 + RACE.cars.filter(c => c !== me && c.fin !== null && c.fin < me.fin).length;
  $('#raceCount').innerHTML = `<span class="pop">${place === 1 ? ic('trophy', 'style="height:.9em;vertical-align:-.1em"') + ' ' : ''}${PLACE(place).toUpperCase()}!</span>`;
  raFinish(place === 1);
  if (place === 1 && !RACE.winCounted && typeof LOOK !== 'undefined'){ RACE.winCounted = true; LOOK.bump('rw'); }   // race wins unlock customization
  if (typeof r3Fireworks === 'function') r3Fireworks();
  $('#inp') && ($('#inp').disabled = true);
  setFB(`Finished in ${me.fin.toFixed(1)}s with ${RACE.words.length} words!`, true);
  if (!RACE.solo){ Party.finAt = performance.now(); Party.finRound = Party.st && Party.st.round ? Party.st.round.n : 0; send({ t: 'fin', time: me.fin, words: RACE.words.slice(), n: RACE.round }); Party.isHost && hostRaceFin(Party.me.id, me.fin, RACE.words); }
}
function sendPos(force){
  const now = performance.now();
  // bigger rooms send less often: everyone's game already moves the other racers between updates, and boosts are sent instantly
  // (a boost is sent straight away, but never more than ~6 times a second)
  const n = RACE.cars.length, gap = n <= 3 ? 250 : n === 4 ? 400 : n <= 6 ? 700 : 1000;
  if (now - RACE.lastSend < (force ? 150 : gap)) return;
  RACE.lastSend = now;
  const m = { t: 'pos', d: +RACE.me.d.toFixed(2), v: +RACE.me.v.toFixed(2), fl: RACE.me.flame > .3 ? 1 : 0, n: RACE.round };   // n: which round, so a late message from the last race is ignored
  sendRace(m, force);
  if (Party.isHost) hostRacePos(Party.me.id, m.d);
}
function onRacePos(id, m){
  if (m.n != null && m.n !== RACE.round) return;                 // from another round's race
  const c = RACE.cars.find(x => x.id === id); if (!c || c === RACE.me) return;
  const d = +m.d || 0, v = +m.v || 0;
  if (m.fl && c.flame < .5) c.flame = 1;
  // ease towards the reported spot instead of jumping (a big gap, e.g. after a reconnect, still snaps)
  const gap = d - c.d; if (Math.abs(gap) > 25) { c.d = Math.max(c.d, d); c.corr = 0; } else c.corr = gap;
  c.v = v; c.at = performance.now();
  if (c.d >= R_LEN && c.fin === null) c.fin = (performance.now() - RACE.goAt) / 1000;
}
function soloEnd(){
  RACE.phase = 'done';
  const order = [...RACE.cars].sort((a, b) => (a.fin ?? 1e9) - (b.fin ?? 1e9) || b.d - a.d);
  const words = [...RACE.words].sort((a, b) => b.s - a.s);
  setTimeout(() => {
    openOv(`
      <div class="center"><span class="tag">RACE · ${esc(RACE.packName)}</span></div>
      <div class="center" style="font-family:'Press Start 2P',monospace;font-size:18px;color:#ffd23f;margin:12px 0 4px;text-shadow:2px 2px 0 #c2410c,4px 4px 0 var(--ink)">${esc(RACE.word.w.toUpperCase())}</div>
      <div class="rtab">${order.map((c, i) => `<div class="rh" style="--pc:${c.color}"><span class="rplace">${i === 0 ? ic('trophy') : ''}${PLACE(i + 1).toUpperCase()}</span><img class="pi" src="${planetIcon(c.color)}" alt=""><b>${esc(c.name)}${c === RACE.me && c.name !== 'YOU' ? ' (YOU)' : ''}</b><span class="rs">${c.fin !== null ? c.fin.toFixed(1) + 's' : Math.round(c.d / R_LEN * 100) + '%'}</span></div>`).join('')}</div>
      <div class="sec">YOUR WORDS · ${words.length}</div>
      <div class="miss">${words.map(g => `<span class="chip" style="color:${TIER(g.s).c}">${ic(TIER(g.s).ic)}${esc(cap(g.name))} <span class="mute">${rankTxt(g)}</span></span>`).join('') || '<span class="mute small">no words</span>'}</div>
      ${closestBlock(RACE.word, new Set(words.map(g => g.key)))}
      <button class="btn pink wide" id="rAgain" style="margin-top:14px">${ic('play')}RACE AGAIN</button>
      <button class="btn alt wide" id="rShare">${ic('share')}SHARE</button>
      ${typeof customize === 'function' ? `<button class="btn ghost wide czbtn" id="rCz">CUSTOMIZE MY ${RACE.sea ? 'BOAT' : 'CAR'}</button>` : ''}
      <button class="btn ghost wide" id="rHome">HOME</button>`);
    const myPlace = order.indexOf(RACE.me) + 1;
    $('#rAgain').onclick = () => startSoloRace(RACE.soloPack);
    $('#rShare').onclick = () => typeof shareRaceCard === 'function' ? shareRaceCard(myPlace, order.length, words, RACE.me.fin) : share(`ORBIT RACE 🏎️ ${PLACE(myPlace)} place on "${RACE.word.w.toUpperCase()}"${RACE.me.fin !== null ? ' in ' + RACE.me.fin.toFixed(1) + 's' : ''} with ${words.length} words ${words.slice(0, 5).map(g => TIER(g.s).em).join('')}\n${baseURL()}`);
    $('#rHome').onclick = goHome;
    const cz = $('#rCz'); if (cz){ const sea = RACE.sea, pack = RACE.soloPack; cz.onclick = () => { goHome(); customize(sea ? 'boat' : 'car', () => startSoloRace(pack)); }; }
  }, 1400);
}

/* ---------------- rendering ---------------- */
let rLastHud = 0;
const curveAt = s => 0.0011 * Math.sin(s / 170) + 0.0006 * Math.sin(s / 61 + 1.3);
function raceFrame(t, dt){
  const me = RACE.me; if (!me) return;
  const now = performance.now();
  // phase transitions + countdown
  if (RACE.phase === 'count'){
    const left = (RACE.goAt - now) / 1000, n = Math.ceil(left);
    if (n !== raceFrame.lastN){ raceFrame.lastN = n; if (n > 0 && n <= 3){ $('#raceCount').innerHTML = `<span class="pop">${n}</span>`; raCount(n); } }
    if (left <= 0){ RACE.phase = 'go'; $('#raceCount').innerHTML = '<span class="pop go">GO!</span>'; raGo(); setTimeout(() => { if (RACE.phase === 'go' && !RACE.me.fin) $('#raceCount').textContent = ''; }, 900);
      const i = $('#inp'); if (i){ i.disabled = false; i.focus(); } }
  }
  for (let left = dt; left > 0; left -= 40){ const step = Math.min(40, left); RACE.cars.forEach(c => stepCar(c, step)); steerCars(step); }   // sub-steps: same physics at any frame rate
  dt = Math.min(dt, 50);
  raUpdate(me.fin !== null ? R_BASE : me.v, me.flame);
  if (!RACE.solo && RACE.phase === 'go' && !me.fin) sendPos(false);
  if (RACE.solo && RACE.phase === 'go' && (RACE.cars.every(c => c.fin !== null) || (me.fin !== null && now - RACE.goAt > (me.fin + 6) * 1000) || now > RACE.endAt)){
    if (me.fin === null){ $('#raceCount').innerHTML = `<span class="pop">TIME!</span>`; $('#inp') && ($('#inp').disabled = true); raFinish(false); }
    soloEnd();
  }
  if (!RACE.solo && RACE.phase === 'go' && now > RACE.endAt && me.fin === null){ RACE.phase = 'done'; $('#raceCount').innerHTML = `<span class="pop">TIME!</span>`; $('#inp') && ($('#inp').disabled = true); raFinish(false); sendWords(true); }

  if (R3.active){ render3D(t, dt); if (now - rLastHud > 90){ rLastHud = now; raceHud(now); } return; }
  if (document.body.classList.contains('raceload')) return;     // 3D still loading: draw nothing
  // ---------- scene (2D fallback)
  const camS = me.d - R_CAMBACK, camX = me.x * .85, curve = curveAt(me.d + 60);
  RACE.skyOff += curve * me.v * dt * .02;
  const shakeX = RACE.shake > 0 ? (Math.random() - .5) * 3 : 0, shakeY = RACE.shake > 0 ? (Math.random() - .5) * 3 : 0;
  RACE.shake = Math.max(0, RACE.shake - dt);
  const portrait = H > W * 1.15;
  const hy = Math.round(H * (portrait ? .5 : .42) + shakeY), D = W * (portrait ? 1.45 : .78) / (1 + Math.max(0, me.v - 40) / 260);   // FOV widens with speed
  const pxOf = (z, xw) => W / 2 + shakeX + (curve * z * z + xw - camX) * (D / z);
  // sky
  const sky = ['#05061a','#080a26','#0c0e30','#120f3a','#1a1244','#23154c','#2e1852','#3a1a55','#4a1d57'];
  const bh = Math.ceil(hy / sky.length);
  sky.forEach((c, i) => { cx.fillStyle = c; cx.fillRect(0, i * bh, W, bh + 1); });
  for (let i = 1; i < sky.length; i++){ cx.fillStyle = sky[i]; for (let x = i % 2; x < W; x += 2) cx.fillRect(x, i * bh - 1, 1, 1); }
  stars.forEach(s => { const sx = ((s.x + 1) / 2 * W * 1.3 - RACE.skyOff * .3) % W, sy = (s.y + 1) / 2 * hy * .8; const x2 = sx < 0 ? sx + W : sx;
    if (Math.sin(t / 600 + s.p) > -.3) P(x2, sy, s.z < .3 ? '#ffffff' : '#6d66b8'); });
  // moon
  const mx = Math.round(W * .78 - RACE.skyOff * .5) % (W + 40), my = Math.round(hy * .62);
  for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) if (x * x + y * y <= 36){ const m = ((mx % (W + 40)) + W + 40) % (W + 40) - 20; P(m + x, my + y, x * x + y * y > 25 ? '#d9c690' : (x + y > 3 ? '#e8d9a8' : '#fbf1cc')); }
  // city skyline (parallax)
  for (let x = 0; x < W; x++){
    const X = x + RACE.skyOff, bw = 7, b = Math.floor(X / bw), r = mulberry32(b * 977)(), hgt = 6 + Math.floor(r * 22);
    cx.fillStyle = '#0d0a26'; cx.fillRect(x, hy - hgt, 1, hgt);
    const col = Math.floor(X) % bw; if (col % 2 === 1){ for (let y = hy - hgt + 2; y < hy - 1; y += 3){ if (mulberry32(b * 31 + y)() < .35) P(x, y, (mulberry32(b + y)() < .5) ? '#ffcf5a' : '#5ab0ff'); } }
  }
  // ground + road, scanline by scanline
  for (let y = hy; y < H; y++){
    const dy = y - hy + .5, z = R_CAMH * D / dy, sAbs = camS + z;
    const cxp = pxOf(z, 0), hw = 7 * D / z, rw = .55 * D / z;
    const band = Math.floor(sAbs / 4) % 2;
    cx.fillStyle = band ? '#0b0918' : '#0e0b1d'; cx.fillRect(0, y, W, 1);                               // desert
    cx.fillStyle = band ? '#ff2f8f' : '#3a0f3a'; cx.fillRect(Math.round(cxp - hw - rw), y, Math.ceil(rw), 1);  // neon rumble
    cx.fillRect(Math.round(cxp + hw), y, Math.ceil(rw), 1);
    cx.fillStyle = band ? '#1b1a2a' : '#1f1e30'; cx.fillRect(Math.round(cxp - hw), y, Math.ceil(hw * 2), 1);   // asphalt
    const lw = Math.max(1, Math.round(.14 * D / z));
    cx.fillStyle = '#e8e3c8'; cx.fillRect(Math.round(cxp - hw + .25 * D / z), y, lw, 1); cx.fillRect(Math.round(cxp + hw - .25 * D / z - lw), y, lw, 1); // edge lines
    if (Math.floor(sAbs / 3) % 3 === 0){ cx.fillStyle = '#cfcab0'; [-3.5, 0, 3.5].forEach(lx => cx.fillRect(Math.round(pxOf(z, lx) - lw / 2), y, lw, 1)); }        // lane dashes
    // finish line
    if (Math.abs(sAbs - R_LEN) < 1.6){ for (let k = -7; k < 7; k += .7){ cx.fillStyle = (Math.floor(k / .7) + Math.floor((sAbs - R_LEN) / .8)) % 2 ? '#f2efff' : '#111'; const a = pxOf(z, k), b2 = pxOf(z, k + .7); cx.fillRect(Math.round(a), y, Math.ceil(b2 - a), 1); } }
  }
  gx.clearRect(0, 0, gl.width, gl.height); gx.globalCompositeOperation = 'lighter';
  // sprites: street lights, bridges, finish gantry, cars (far to near)
  const sprites = [];
  const first = Math.ceil(camS / 32) * 32;
  for (let s = first; s < camS + R_FAR; s += 32){ sprites.push({ z: s - camS, kind: 'lamp', side: -1 }); sprites.push({ z: s - camS, kind: 'lamp', side: 1 }); }
  const firstB = Math.ceil((camS - 10) / 260) * 260;
  for (let s = Math.max(260, firstB); s < camS + R_FAR; s += 260) if (Math.abs(s - R_LEN) > 40) sprites.push({ z: s - camS, kind: 'bridge' });
  sprites.push({ z: R_LEN - camS, kind: 'finish' });
  RACE.cars.forEach(c => sprites.push({ z: c.d - camS, kind: 'car', c }));
  sprites.filter(o => o.z > .8 && o.z < R_FAR).sort((a, b) => b.z - a.z).forEach(o => drawSprite(o, hy, D, pxOf, t));
  RACE.cars.forEach(c => { if (!c.lbl) return; const z = c.d - camS; if (z < 1.2 || z > R_FAR * .7){ c.lbl.style.opacity = 0; return; }
    const sc = D / z, gx0 = pxOf(z, c.x), gy = hy + R_CAMH * sc; c.lbl.style.opacity = 1;
    c.lbl.style.transform = `translate(${gx0 * S}px,${Math.max(118, (gy - 1.7 * sc - 3) * S)}px) translate(-50%,-100%)`; });
  // speed lines
  if (me.v > 34){ const n = Math.floor((me.v - 34) / 4); for (let i = 0; i < n; i++){ const side = Math.random() < .5 ? 0 : 1, y = hy + Math.random() * (H - hy), x = side ? W - Math.random() * W * .18 : Math.random() * W * .18, l = 3 + Math.random() * 8;
    cx.fillStyle = me.nitro && me.flame > .3 ? '#c79bff' : '#e8e6ff'; cx.fillRect(Math.round(x), Math.round(y), Math.round(l), 1); } }
  // sky glow over horizon
  gx.globalCompositeOperation = 'source-over';
  // HUD (throttled)
  if (now - rLastHud > 90){ rLastHud = now; raceHud(now); }
}
function drawSprite(o, hy, D, pxOf, t){
  const z = o.z, sc = D / z, gy = hy + R_CAMH * sc;
  if (o.kind === 'lamp'){
    const x = pxOf(z, 9.2 * o.side), h = 6 * sc, w = Math.max(1, Math.round(.18 * sc));
    cx.fillStyle = '#2a2740'; cx.fillRect(Math.round(x), Math.round(gy - h), w, Math.round(h));
    const arm = 1.6 * sc * -o.side; cx.fillRect(Math.round(Math.min(x, x + arm)), Math.round(gy - h), Math.max(1, Math.round(Math.abs(arm))), w);
    const lx = x + arm, ly = gy - h + w; cx.fillStyle = '#ffd48a'; cx.fillRect(Math.round(lx - w), Math.round(ly), Math.max(1, w * 2), Math.max(1, w));
    if (z < 260){ const a = .55 * (1 - z / 260);
      let g = gx.createRadialGradient(lx * S, ly * S, 0, lx * S, ly * S, 1.4 * sc * S); g.addColorStop(0, `rgba(255,190,90,${a})`); g.addColorStop(1, 'rgba(255,150,60,0)'); gx.fillStyle = g; gx.fillRect((lx - 1.4 * sc) * S, (ly - 1.4 * sc) * S, 2.8 * sc * S, 2.8 * sc * S);
      gx.save(); gx.translate((lx + arm * .2) * S, gy * S); gx.scale(1, .28); g = gx.createRadialGradient(0, 0, 0, 0, 0, 3.6 * sc * S); g.addColorStop(0, `rgba(255,170,80,${a * .45})`); g.addColorStop(1, 'rgba(255,140,60,0)'); gx.fillStyle = g; gx.beginPath(); gx.arc(0, 0, 3.6 * sc * S, 0, 7); gx.fill(); gx.restore(); }
  } else if (o.kind === 'bridge' || o.kind === 'finish'){
    const top = gy - (o.kind === 'finish' ? 6.2 : 7.2) * sc, deck = (o.kind === 'finish' ? .9 : 1.4) * sc, l = pxOf(z, -13), r = pxOf(z, 13), pw = Math.max(1, Math.round(.7 * sc));
    cx.fillStyle = o.kind === 'finish' ? '#2a2650' : '#1a1730';
    [-10, 10].forEach(px => cx.fillRect(Math.round(pxOf(z, px)), Math.round(top), pw, Math.round(gy - top)));
    if (o.kind === 'bridge'){ cx.fillStyle = '#1c1934'; cx.fillRect(Math.round(l - 40 * sc), Math.round(top), Math.round(r - l + 80 * sc), Math.round(deck));
      cx.fillStyle = '#2b2748'; cx.fillRect(Math.round(l - 40 * sc), Math.round(top), Math.round(r - l + 80 * sc), Math.max(1, Math.round(.2 * sc)));
      for (let k = -12; k <= 12; k += 3){ const bx = pxOf(z, k); cx.fillStyle = '#ffcf5a'; cx.fillRect(Math.round(bx), Math.round(top + deck - Math.max(1, .25 * sc)), Math.max(1, Math.round(.3 * sc)), Math.max(1, Math.round(.25 * sc))); }
      if (z < 200){ const g = gx.createLinearGradient(0, (top + deck) * S, 0, (top + deck + 2 * sc) * S); g.addColorStop(0, `rgba(255,200,100,${.25 * (1 - z / 200)})`); g.addColorStop(1, 'rgba(255,200,100,0)'); gx.fillStyle = g; gx.fillRect(l * S, (top + deck) * S, (r - l) * S, 2 * sc * S); }
    } else {
      const cw = Math.max(1, (r - l) / 26);
      for (let k = 0; k < 26; k++) for (let j = 0; j < 2; j++){ cx.fillStyle = (k + j) % 2 ? '#f2efff' : '#14121f'; cx.fillRect(Math.round(l + k * cw), Math.round(top + j * deck / 2), Math.ceil(cw), Math.ceil(deck / 2)); }
      if (z < 300){ const g = gx.createRadialGradient(((l + r) / 2) * S, top * S, 0, ((l + r) / 2) * S, top * S, (r - l) * .7 * S); g.addColorStop(0, 'rgba(255,93,143,.35)'); g.addColorStop(1, 'rgba(255,93,143,0)'); gx.fillStyle = g; gx.fillRect(l * S - (r - l) * S * .2, (top - (r - l) * .5) * S, (r - l) * S * 1.4, (r - l) * S); }
    }
  } else if (o.kind === 'car') drawCar(o.c, pxOf(z, o.c.x), gy, sc, z, t);
}
/* original rear-view pixel cars: 0 = tuner (big wing), 1 = muscle (wide, hood scoop), 2 = hatch (tall roof, roof rack) */
function drawCar(c, x, gy, sc, z, t){
  const u = sc * .1;                                   // 1 unit = 10 cm
  const R = (ux, uy, uw, uh, col) => { cx.fillStyle = col; cx.fillRect(Math.round(x + ux * u), Math.round(gy - (uy + uh) * u), Math.max(1, Math.round(uw * u)), Math.max(1, Math.round(uh * u))); };
  // trapezoid from height y0 (half-width w0) to y1 (half-width w1), with optional vertical shading
  const T = (y0, y1, w0, w1, col, col2) => { const top = Math.round(gy - y1 * u), bot = Math.round(gy - y0 * u);
    for (let py = top; py < bot; py++){ const f = (bot - py) / Math.max(1, bot - top), hw = (w0 + (w1 - w0) * f) * u;
      cx.fillStyle = col2 && f > .55 ? col2 : col; cx.fillRect(Math.round(x - hw), py, Math.max(1, Math.round(hw * 2)), 1); } };
  const body = c.paint || c.color, dark = shade(body, .42), mid = shade(body, .72), lite = shade(body, 1.3), hi = shade(body, 1.6);
  const W2 = c.style === 1 ? 10.5 : 9.8, cab = c.style === 2 ? 7.6 : 7, roofH = c.style === 2 ? 14.2 : c.style === 1 ? 12 : 12.6;
  // underglow + light on the road
  gx.save(); gx.translate(x * S, gy * S); gx.scale(1, .3);
  const g = gx.createRadialGradient(0, 0, 0, 0, 0, 2.4 * sc * S); g.addColorStop(0, rgba(body, z < 90 ? .8 : .45)); g.addColorStop(1, rgba(body, 0));
  gx.fillStyle = g; gx.beginPath(); gx.arc(0, 0, 2.4 * sc * S, 0, 7); gx.fill(); gx.restore();
  R(-W2 - 1.5, -.4, 2 * W2 + 3, 1, shade(body, .35));                                   // glow strip on asphalt
  // tyres
  R(-W2 + .6, 0, 3.6, 3.6, '#06050c'); R(W2 - 4.2, 0, 3.6, 3.6, '#06050c');
  R(-W2 + 1.2, 2.6, 2.4, .6, '#2a2838'); R(W2 - 3.6, 2.6, 2.4, .6, '#2a2838');
  // bumper / diffuser
  T(1.6, 3.6, W2 - .6, W2, dark);
  for (let k = -3; k <= 3; k += 2) R(k * 1.2 - .3, 1.8, .6, 1.4, shade(body, .3));
  // main body (slightly wider at the top of the lower half, like a real rear end)
  T(3.6, 7.8, W2, W2 + .3, mid, body);
  R(-W2 + .4, 7.2, 2 * W2 - .8, .6, lite);                                              // shoulder line
  // full-width light bar + tail lights
  R(-W2 + .6, 5.6, 2 * W2 - 1.2, .5, '#5a0d18');
  R(-W2 + .6, 5.3, 4.6, 1.3, '#ff2a3a'); R(W2 - 5.2, 5.3, 4.6, 1.3, '#ff2a3a');
  R(-W2 + 1, 5.9, 1.6, .5, '#ffb3b8'); R(W2 - 2.6, 5.9, 1.6, .5, '#ffb3b8');
  R(-1.9, 3.9, 3.8, 1.2, '#e8e3c8'); R(-1.5, 4.2, 3, .5, '#8a8678');                    // plate
  // trunk lid
  T(7.8, 8.8, W2 - .2, W2 - 1.2, lite, hi);
  // cabin: sloped pillars, dark rear glass with a reflection
  T(8.8, roofH, cab + 1.6, cab - 1.4, body, lite);
  T(9.4, roofH - .8, cab + .6, cab - 2.2, '#090b1c');
  R(-cab + 1.6, roofH - 2.4, 2.2, .7, '#3d4377'); R(-cab + 2.2, roofH - 3.2, 1.2, .6, '#3d4377');
  R(-cab + .2, roofH - .4, 2 * cab - .4, .5, hi);                                        // roof edge
  R(-cab - 2.2, 9.6, 1.4, 1, dark); R(cab + .8, 9.6, 1.4, 1, dark);                      // mirrors
  if (c.style === 0){ R(-W2 - .8, 10.4, 2 * W2 + 1.6, 1, dark); R(-W2 - .8, 10.9, 2 * W2 + 1.6, .4, lite);
    R(-W2 + 2.5, 8.8, .8, 1.7, dark); R(W2 - 3.3, 8.8, .8, 1.7, dark); }                // wing
  if (c.style === 1){ R(-1.6, roofH - .2, 3.2, 1, dark); R(-.6, 3.6, 1.2, 4.2, hi); }  // scoop + racing stripe
  if (c.style === 2){ R(-cab + 1, roofH + .2, 2 * cab - 2, .5, '#2a2740'); R(-cab + 1.5, roofH, .5, .5, '#2a2740'); R(cab - 2, roofH, .5, .5, '#2a2740'); }
  // tail-light glow
  [-W2 + 2.9, W2 - 2.9].forEach(ox => { const lx = (x + ox * u) * S, ly = (gy - 6 * u) * S, rr = 1.3 * sc * S;
    const gg = gx.createRadialGradient(lx, ly, 0, lx, ly, rr); gg.addColorStop(0, 'rgba(255,50,60,.55)'); gg.addColorStop(1, 'rgba(255,40,60,0)'); gx.fillStyle = gg; gx.fillRect(lx - rr, ly - rr, rr * 2, rr * 2); });
  // exhaust flames
  if (c.flame > .05){
    const nitro = c.nitro, fl = c.flame, cols = nitro ? ['#ffffff','#c79bff','#7a4dff'] : ['#fff3b0','#ffb627','#ff5a36'];
    for (let k = 0; k < 2; k++){ const ex = k ? 3.2 : -4.4;
      for (let j = 0; j < 7 * fl; j++){ const fx = ex + (Math.random() - .5) * 1.4, fy = 2.2 - j * .5 * (1 + Math.random()); R(fx, fy, 1.2, 1.1, cols[Math.min(2, j / 3 | 0)]); } }
    const lx = x * S, ly = (gy - 1.5 * u) * S, rr = 2.6 * sc * S * Math.min(1.4, fl);
    const gg = gx.createRadialGradient(lx, ly, 0, lx, ly, rr); gg.addColorStop(0, nitro ? 'rgba(170,120,255,.6)' : 'rgba(255,160,60,.5)'); gg.addColorStop(1, 'rgba(0,0,0,0)'); gx.fillStyle = gg; gx.fillRect(lx - rr, ly - rr, rr * 2, rr * 2);
  }
}
function raceHud(now){
  const me = RACE.me; if (!me) return;
  const order = [...RACE.cars].sort((a, b) => (a.fin ?? 1e9) - (b.fin ?? 1e9) || b.d - a.d), pos = order.indexOf(me) + 1;
  const p = $('#rPos'); if (p) p.innerHTML = `${PLACE(pos).toUpperCase()}<small>/${RACE.cars.length}</small>`;
  if (RACE.phase === 'go' && me.fin === null && RACE.lastPlace && pos < RACE.lastPlace){       // overtake!
    const pop = $('#racePop'); if (pop){ pop.innerHTML = `OVERTAKE! <b>${PLACE(pos).toUpperCase()}</b>`; pop.classList.remove('on'); void pop.offsetWidth; pop.classList.add('on'); }
    if (typeof raOvertake === 'function') raOvertake(pos === 1);
    if (p){ p.classList.remove('bump'); void p.offsetWidth; p.classList.add('bump'); }
  }
  RACE.lastPlace = RACE.phase === 'go' ? pos : 0;
  const s = $('#rSpd'); if (s) s.textContent = Math.round(me.v * (RACE.sea ? 1.944 : 3.6));
  const tl = $('#rTime'); if (tl) tl.textContent = RACE.phase === 'count' ? R_LIMIT.toFixed(1) : me.fin !== null ? me.fin.toFixed(1) + 's' : Math.max(0, (RACE.endAt - now) / 1000).toFixed(1);
  RACE.cars.forEach(c => { const d = document.querySelector(`.rdot[data-id="${CSS.escape(c.id)}"]`); if (d) d.style.left = Math.min(100, c.d / R_LEN * 100) + '%'; });
}
