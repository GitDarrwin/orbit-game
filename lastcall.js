/* =====================================================================
   LAST CALL: a bluffing trivia game at a smoky bar. Solo vs bots, or up
   to 6 friends in a room (bots fill the empty seats).
   - The barkeep names a category ("Name a dinosaur"). Players take turns
     naming something in it. No repeats, so the easy answers run out.
   - Real answers are rated automatically: the less famous, the more points.
   - Anything that isn't on the list (made up, or a real thing in the wrong
     category) lets you CLAIM a rarity. Nobody else can tell.
   - Anyone can call LIAR on an answer until its owner's next turn. Whoever
     is wrong pulls the revolver's trigger. Bluffs nobody called are
     revealed at the end of the round.
   - 1 bullet in 6 to start. Passing, running out of time and surviving a
     pull each load another. Last one standing wins, else best score.
   Multiplayer: the host runs the game and sends state + events over
   Supabase Realtime (same transport as Party); guests send actions.
   ===================================================================== */
const LC = { on: false, g: 0, V: null, me: null, q: [], qBusy: false };
const LC_TIERS = [
  { nm: 'HOUSE WINE', pts: 1, c: '#ff9fb2' }, { nm: 'TOP SHELF', pts: 2, c: '#ffb627' },
  { nm: 'VINTAGE', pts: 4, c: '#ff4d6d' }, { nm: 'PRIVATE RESERVE', pts: 8, c: '#ffe066' } ];
const LC_ROUNDS = 3, LC_LAPS = 2, LC_TURN_MS = 30000, LC_LIAR_BONUS = 2, LC_MAX = 6;
const LC_HCOLORS = ['#3ee6c4', '#5ab0ff', '#ffe066', '#7dff9a', '#ff9f43', '#f2efff'];
const LC_CREW = [
  { name: 'VINNIE', color: '#ff5d8f', bluff: .22, bold: 1.1, skill: .5, look: { skin: 0xd9a07a, shirt: 0xd8d0c0, jacket: 0x2a2a3a, face: 'stache', hat: 'fedora', hatC: 0x3a2a1a } },
  { name: 'ROSA', color: '#ffb627', bluff: .18, bold: .9, skill: .7, look: { skin: 0xb07850, shirt: 0x9a2030, jacket: null, face: 'lips', hat: 'bob', hairC: 0x120a06 } },
  { name: 'DUTCH', color: '#7dfcff', bluff: .3, bold: 1.3, skill: .35, look: { skin: 0xe8b890, shirt: 0x3a5a3a, jacket: 0x5a3a1a, face: 'shades', hat: 'cap', hatC: 0x223355 } },
  { name: 'MAE', color: '#c79bff', bluff: .14, bold: .8, skill: .85, look: { skin: 0x8a5a3c, shirt: 0x2a6a6a, jacket: 0x3a1f4a, face: 'lips', hat: 'bob', hairC: 0x2a1408 } },
  { name: 'SAL', color: '#9dff7a', bluff: .26, bold: 1.2, skill: .45, look: { skin: 0xf0c8a0, shirt: 0x3a4a8a, jacket: 0x8a6a4a, face: 'stache', hat: 'none', hairC: 0x5a5a5a } },
  { name: 'GLORIA', color: '#ff8c4a', bluff: .2, bold: 1, skill: .6, look: { skin: 0xc68a62, shirt: 0x111111, jacket: 0x6a1a2a, face: 'lips', hat: 'fedora', hatC: 0x5a1020 } } ];
const LC_LINES = {
  call: ['LIAR!', "Hold it! That ain't real.", 'I call bluff, pal.', 'Nice try. LIAR!', "Nobody's ever heard of that.", "Get outta here. That's made up."],
  defend: ['Look it up.', "It's real. I swear on my mother.", "You're gonna regret that.", '...Prove it.', 'Big mistake, friend.'],
  caught: ['Worth a shot.', 'Okay, okay. Fine.', '...I need a drink.', 'Ugh. Lady luck, where are ya?'],
  right: ['Told ya.', 'Read a book sometime.', 'Pick up the iron, friend.', "Who's laughing now?"],
  wrong: ['...Ah, nuts.', 'It SOUNDED fake!', 'Who even knows that?!', 'Me and my big mouth.'],
  gloat: ['Called it.', 'Nobody bluffs me.', 'Read you like a menu.'],
  live: ['...Ha. Still breathing.', 'Lady luck likes me.', 'Not tonight.', '*exhales*'],
  play: ['Easy one.', 'Write this down.', 'How about...', 'Hmm.', "Here's a good one."],
  pass: ['I got nothing.', 'Pass. Load it.', "...I'll sit this one out."] };
const pick = a => a[Math.floor(Math.random() * a.length)];
const cap1 = s => String(s).replace(/\b[a-z]/g, c => c.toUpperCase());
const lcName = p => p ? p.name[0] + p.name.slice(1).toLowerCase() : '';
const el = id => document.getElementById(id);
const LC_ABORT = { abort: true };
let LC_LINK = (() => { const c = new URLSearchParams(location.search).get('lc'); return c && /^[A-Za-z]{4}$/.test(c) ? c.toUpperCase() : null; })();

/* ---------------- data ---------------- */
async function lcLoadCats(){ if (!LC.cats) LC.cats = await fetch('data/lc_cats.json').then(r => r.json()); }
function lcKey(s){ return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/&/g, 'and').replace(/\+/g, 'plus').replace(/#/g, 'sharp').replace(/[^a-z0-9]/g, ''); }
function lcCatMap(ci){ const c = LC.cats[ci]; if (!c.map){ c.map = new Map(); c.items.forEach((it, i) => it.slice(2).forEach(k => c.map.set(k, i))); } return c; }
// exact name or alias, then plurals, then a small typo allowance
function lcMatch(ci, raw){
  const c = lcCatMap(ci), s = raw.trim().toLowerCase().replace(/^(the|a|an)\s+/, ''), k = lcKey(s);
  if (!k) return -1;
  for (const t of [k, k.replace(/es$/, ''), k.replace(/s$/, '')]) if (c.map.has(t)) return c.map.get(t);
  if (k.length < 5) return -1;
  const lim = k.length >= 9 ? 2 : 1; let best = -1, bd = 9;
  for (const [key, i] of c.map){ if (Math.abs(key.length - k.length) > lim) continue; const d = lev(k, key); if (d < bd){ bd = d; best = i; } }
  return bd <= lim ? best : -1;
}

/* ---------------- flow helpers ---------------- */
async function lcSleep(ms){ const g = LC.g; await new Promise(r => setTimeout(r, ms)); if (g !== LC.g || !LC.on) throw LC_ABORT; }
const lcMeP = () => LC.V && LC.V.players.find(p => p.id === LC.me);
const lcP = id => LC.V && LC.V.players.find(p => p.id === id);
function lcSeat(id){ const ps = LC.V.players, i = ps.findIndex(p => p.id === id), m = ps.findIndex(p => p.id === LC.me); return i < 0 ? -1 : (i - m + ps.length) % ps.length; }

/* =====================================================================
   MENU + LOBBY
   ===================================================================== */
function lastCall(prefill, back){
  lcEnsureDom(); if (back) LC.back = back;
  const name = store.get('orbit:name', '');
  openOv(`<div class="logo"><h1 style="font-size:30px">LAST CALL</h1><div class="sub">A BLUFFING TRIVIA GAME · UP TO 6</div></div>
    <div class="steps">
      <div><b>1.</b><span>The barkeep names a category, like <i class="hl">Name a dinosaur</i>. Take turns naming one. No repeats.</span></div>
      <div><b>2.</b><span>Real answers are rated automatically: the less famous, the more they're worth.</span></div>
      <div><b>3.</b><span>Out of ideas? Make one up and <i class="hl">claim</i> a rarity. Nobody can tell.</span></div>
      <div><b>4.</b><span>Call <i class="hl" style="color:var(--pink)">LIAR</i> on anyone's answer before their next turn. Whoever's wrong pulls the trigger.</span></div>
      <div><b>5.</b><span>One bullet in six to start. Passing, running out of time and surviving a pull each load another.</span></div>
    </div>
    <div class="lctiers">${LC_TIERS.map(t => `<span style="color:${t.c}">${t.nm} <b>${t.pts}</b></span>`).join('')}</div>
    <input type="text" class="namein" id="lcName" placeholder="your name" maxlength="12" value="${esc(name)}">
    <button class="btn wide pink" id="lcSolo">SOLO · VS THE REGULARS</button>
    ${PARTY_OK ? `<button class="btn wide alt" id="lcCreate">CREATE ROOM · PLAY WITH FRIENDS</button>
    <div class="inrow" style="margin-top:8px"><input type="text" id="lcCode" placeholder="CODE" maxlength="4" value="${esc(prefill || '')}" style="text-transform:uppercase;letter-spacing:6px;text-align:center;font-size:28px" autocapitalize="characters"><button class="btn" id="lcJoin">JOIN</button></div>` : ''}
    <button class="btn ghost wide" id="lcBackM">◀ BACK</button>`);
  const nm = () => { const v = el('lcName').value.trim().slice(0, 12); if (v) store.set('orbit:name', v); return (v || 'YOU').toUpperCase(); };
  el('lcBackM').onclick = () => (LC.back || intro)();
  el('lcSolo').onclick = async () => { const n = nm(); if (!(await lcPrep(el('lcSolo')))) return; lcHostStart([{ id: 'me', name: n, bot: false, lk: lcLk() }], 4, null); };
  if (PARTY_OK){
    el('lcCreate').onclick = () => lcCreateRoom(nm());
    el('lcJoin').onclick = () => { const c = el('lcCode').value.trim().toUpperCase(); if (!/^[A-Z]{4}$/.test(c)) return toast('ENTER A 4-LETTER CODE'); lcJoinRoom(c, nm()); };
    if (prefill) setTimeout(() => el('lcName').focus(), 50);
  }
}
async function lcPrep(btn){
  if (btn){ btn.disabled = true; btn.textContent = 'POURING DRINKS…'; }
  if (typeof loveNote === 'function') await loveNote();
  if (window.RACE_ON) stopRace();
  lcaSetup();
  try { await Promise.all([lcLoadCats(), lc3Init()]); } catch (e){ toast('COULD NOT LOAD'); lastCall(); return false; }
  if (!LC3.ok){ toast('LAST CALL NEEDS WEBGL'); lastCall(); return false; }
  return true;
}
// your look for the table (look.js): sent with your name, so the others see your own avatar in your seat
const lcLk = () => typeof LOOK !== 'undefined' ? LOOK.enc() : '';
const lcPortrait = p => { if (typeof LOOK === 'undefined') return ''; const av = p && p.lk ? LOOK.dec(p.lk).av : null; return av && av.set ? `<img class="pi av" src="${LOOK.portrait(av)}" alt="">` : ''; };
const lcCode = () => Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('');
async function lcCreateRoom(name){
  const code = lcCode(), me = { id: pid(), name, bot: false, lk: lcLk() };
  LC.lobby = { host: true, code, me: me.id, players: [me], size: 4, seen: {} };
  try { LC.net = await makeNet('lc-' + code, lcOnNet); } catch (e){ toast('COULD NOT CONNECT'); return lastCall(); }
  lcLobbyShow(); clearInterval(LC.lobbyIv);
  LC.lobbyIv = setInterval(() => { const L = LC.lobby; if (!L || !L.host) return clearInterval(LC.lobbyIv); const now = Date.now();
    const before = L.players.length; L.players = L.players.filter(p => p.id === L.me || now - (L.seen[p.id] || now) < 9000);
    lcLobbySend(); if (L.players.length !== before) lcLobbyShow(); }, 2000);
}
async function lcJoinRoom(code, name){
  const me = { id: pid(), name, bot: false, lk: lcLk() };
  LC.lobby = { host: false, code, me: me.id, players: [], size: 4, lastHost: Date.now() };
  try { LC.net = await makeNet('lc-' + code, lcOnNet); } catch (e){ toast('COULD NOT CONNECT'); return lastCall(); }
  lcLobbyShow(); clearInterval(LC.lobbyIv);
  lcaSetup(); lcLoadCats().catch(() => {}); lc3Init();             // get the bar ready while we wait
  const hello = () => LC.net && LC.net.send({ t: 'hello', from: me.id, p: me });
  hello(); LC.lobbyIv = setInterval(() => { if (!LC.lobby) return clearInterval(LC.lobbyIv); hello();
    if (!LC.lobby.players.length && Date.now() - LC.lobby.lastHost > 9000){ toast('ROOM NOT FOUND'); lcLeaveLobby(); } }, 2500);
}
function lcLobbySend(){ const L = LC.lobby; LC.net && LC.net.send({ t: 'lobby', from: L.me, players: L.players, size: L.size }); }
function lcLobbyShow(){
  const L = LC.lobby; if (!L) return;
  const n = Math.max(L.size, L.players.length), link = shareLink('bar', L.code);
  openOv(`<div class="logo"><h1 style="font-size:26px">LAST CALL</h1><div class="sub">ROOM CODE</div></div>
    <div class="lcbig" style="letter-spacing:10px;font-size:34px">${L.code}</div>
    ${window.IN_DISCORD ? '' : '<button class="btn ghost wide" id="lcCopy">COPY INVITE LINK</button>'}
    <div class="sec">AT THE TABLE · ${L.players.length || '…'} ${L.players.length === 1 ? 'PLAYER' : 'PLAYERS'}</div>
    <div class="lcrank">${L.players.map((p, i) => `<div style="color:${LC_HCOLORS[i % 6]}"><span>${lcPortrait(p)}${esc(p.name)}${p.id === L.me ? ' (YOU)' : ''}</span><span>${i === 0 ? 'HOST' : ''}</span></div>`).join('')}
      ${L.players.length ? Array.from({ length: Math.max(0, n - L.players.length) }, () => '<div style="color:#8a80a8"><span>A REGULAR (BOT)</span><span></span></div>').join('') : '<div class="mute">Finding the room…</div>'}</div>
    ${L.host ? `<div class="sec">TABLE SIZE</div><div class="pick">${[2, 3, 4, 5, 6].map(s => `<button class="btn ${s === L.size ? '' : 'ghost'} lcsz" data-s="${s}">${s}</button>`).join('')}</div>
      <button class="btn wide pink" id="lcStart">OPEN THE BAR</button>` : (L.players.length ? '<div class="mute center" style="margin:12px 0">Waiting for the host to start…</div>' : '')}
    <button class="btn ghost wide" id="lcLeaveL">◀ LEAVE</button>`);
  const cp = el('lcCopy'); if (cp) cp.onclick = () => { navigator.clipboard && navigator.clipboard.writeText(`Pull up a chair at my Last Call table 🍷\n${link}`); toast('INVITE LINK COPIED'); };
  el('lcLeaveL').onclick = () => lcLeaveLobby();
  if (L.host){
    document.querySelectorAll('.lcsz').forEach(b => b.onclick = () => { L.size = +b.dataset.s; lcLobbySend(); lcLobbyShow(); });
    el('lcStart').onclick = async () => { if (!(await lcPrep(el('lcStart')))) return; clearInterval(LC.lobbyIv);
      const players = L.players.slice(0, LC_MAX); LC.lobby = null; lcHostStart(players, Math.max(2, L.size), LC.net, L.code); };
  }
}
function lcLeaveLobby(){ clearInterval(LC.lobbyIv); const L = LC.lobby; if (L && LC.net) LC.net.send({ t: L.host ? 'over' : 'bye', from: L.me }); if (LC.net) LC.net.close(); LC.net = null; LC.lobby = null; lastCall(); }

/* =====================================================================
   NETWORK
   ===================================================================== */
function lcOnNet(m){
  if (!m || !m.t) return;
  const L = LC.lobby, H = LC.H;
  if (L && L.host){
    if (m.t === 'hello' && m.p){ L.seen[m.from] = Date.now(); if (!L.players.some(p => p.id === m.from) && L.players.length < LC_MAX){ L.players.push({ id: m.from, name: String(m.p.name || 'GUEST').slice(0, 12).toUpperCase(), bot: false, lk: typeof m.p.lk === 'string' ? m.p.lk.slice(0, 600) : '' }); lcLobbyShow(); } lcLobbySend(); }
    if (m.t === 'bye'){ L.players = L.players.filter(p => p.id !== m.from); lcLobbyShow(); lcLobbySend(); }
    return;
  }
  if (L && !L.host){
    if (m.t === 'lobby'){ L.lastHost = Date.now(); const was = JSON.stringify([L.players, L.size]);
      if (!m.players.some(p => p.id === L.me)){ if (m.players.length >= LC_MAX){ toast('THAT TABLE IS FULL'); lcLeaveLobby(); } return; }
      L.players = m.players; L.size = m.size; if (was !== JSON.stringify([L.players, L.size])) lcLobbyShow(); }
    if (m.t === 'start' && m.players.some(p => p.id === L.me)){ clearInterval(LC.lobbyIv); LC.me = L.me; LC.lobby = null; lcGuestStart(m); }
    if (m.t === 'over'){ toast('THE HOST CLOSED THE ROOM'); lcLeaveLobby(); }
    return;
  }
  if (H){ if (m.t === 'act') lcHostAct(m.from, m.a || {}); if (m.t === 'ping') H.seen[m.from] = Date.now(); if (m.t === 'bye'){ const p = lcHP(m.from); if (p) H.seen[m.from] = 0; } return; }
  if (LC.guest && LC.early){ LC.early.push(m); return; }
  if (LC.on && LC.guest){
    if (m.t === 'st'){ LC.lastHost = Date.now(); lcSetView(m.st); }
    if (m.t === 'ev'){ LC.lastHost = Date.now(); if (!m.to || m.to === LC.me) lcQueue(m.ev); }
    if (m.t === 'start' && m.players.some(p => p.id === LC.me)) lcGuestStart(m);     // "another round"
    if (m.t === 'over'){ LC.on = false; lcModal(`<div class="lcbig">CLOSING TIME</div><div class="mute center">The host left the bar.</div><button class="btn wide" id="lcBye">BACK TO MENU</button>`); el('lcBye').onclick = lcExit; }
  }
}
// a guest's action goes to the host; the host's own actions are handled directly
function lcAct(a){ if (LC.isHost) lcHostAct(LC.me, a); else if (LC.net) LC.net.send({ t: 'act', from: LC.me, a }); }

/* =====================================================================
   HOST: runs the game
   ===================================================================== */
function lcHostStart(humans, size, net, code){
  typeof track === 'function' && track('lastcall');
  const n = Math.min(LC_MAX, Math.max(size, humans.length, 2));
  const names = new Set(humans.map(p => p.name));
  const crew = [...LC_CREW].filter(c => !names.has(c.name)).sort(() => Math.random() - .5);
  // players who customized their avatar sit down as it; everyone else gets a regular's look in their seat colour, as before
  const players = humans.map((p, i) => { const av = p.lk && typeof LOOK !== 'undefined' ? LOOK.dec(p.lk).av : null;
    return { id: p.id, name: p.name, bot: false, color: LC_HCOLORS[i % 6], lk: p.lk || '',
      look: av && av.set ? LOOK.av3d(av) : { ...LC_CREW[(i + 2) % 6].look, shirt: parseInt(LC_HCOLORS[i % 6].slice(1), 16) } }; });
  while (players.length < n){ const c = crew.shift(); players.push({ id: 'bot-' + c.name, name: c.name, bot: true, color: c.color, look: c.look, bluff: c.bluff, bold: c.bold, skill: c.skill }); }
  // everyone after the host sits in a random order, so friends and regulars mix
  const order = [players[0], ...players.slice(1).sort(() => Math.random() - .5)];
  order.forEach(p => Object.assign(p, { score: 0, bullets: 1, alive: true, caught: 0, gone: false }));
  LC.H = { code, net, players: order, round: 0, cat: -1, catsUsed: (LC.H && LC.H.catsUsed) || new Set(), used: new Set(), words: [], cur: null, turnLeft: 0, busy: false, lastCall: false, know: new Map(), seen: {}, phase: 'start' };
  LC.isHost = true; LC.guest = false; LC.me = humans[0].id; LC.net = net;
  if (net) net.send({ t: 'start', from: LC.me, players: order.map(lcPub), code });
  lcEnterBar(lcSnap());
  clearInterval(LC.hbIv); if (net) LC.hbIv = setInterval(lcHostBeat, 2000);
  lcHostRun().catch(e => { if (e !== LC_ABORT) console.error('[lastcall]', e); });
}
const lcPub = p => ({ id: p.id, name: p.name, bot: p.bot, color: p.color, look: p.look, score: p.score, bullets: p.bullets, alive: p.alive, caught: p.caught, gone: p.gone });
function lcSnap(){
  const H = LC.H;
  return { players: H.players.map(lcPub), round: H.round, rounds: LC_ROUNDS, q: H.cat >= 0 ? LC.cats[H.cat].q : '', cur: H.cur, turnLeft: H.turnLeft,
    busy: H.busy, lastCall: H.lastCall, code: H.code, phase: H.phase, ready: [...(H.ready || [])],
    words: H.words.filter(w => w.round === H.round).map(w => ({ id: w.id, pid: w.pid, name: w.name, tier: w.tier, status: w.status, called: w.called, real: w.shown ? w.real : undefined, gotAway: w.gotAway })) };
}
function lcSync(){ if (!LC.H) return; const st = lcSnap(); lcSetView(st); if (LC.H.net) LC.H.net.send({ t: 'st', from: LC.me, st }); }
function lcEmit(ev, to){ if (LC.H && LC.H.net) LC.H.net.send({ t: 'ev', from: LC.me, ev, to }); if (!to || to === LC.me) return lcQueue(ev); return Promise.resolve(); }
function lcHostBeat(){
  const H = LC.H; if (!H || !LC.on) return; lcSync();
  const now = Date.now();   // humans who stop answering become bots
  H.players.forEach(p => { if (p.bot || p.id === LC.me || p.gone) return; if (H.seen[p.id] === undefined) H.seen[p.id] = now;
    if (now - H.seen[p.id] > 20000){ p.gone = true; p.bot = true; Object.assign(p, { bluff: .2, bold: 1, skill: .5 });
      lcEmit({ k: 'say', who: 'keep', text: `${lcName(p)} stepped out. A regular's playing their hand.` }); lcSync(); } });
}
const lcHP = id => LC.H.players.find(p => p.id === id);
const lcHAlive = () => LC.H.players.filter(p => p.alive);
async function lcHostRun(){
  const H = LC.H; await lcSleep(900);
  const first = Math.floor(Math.random() * H.players.length);   // whoever opens is random, then it moves one seat each round
  for (H.round = 1; H.round <= LC_ROUNDS && lcHAlive().length > 1; H.round++){
    let pool = LC.cats.map((c, i) => i).filter(i => !H.catsUsed.has(i)); if (!pool.length){ H.catsUsed.clear(); pool = LC.cats.map((c, i) => i); }
    H.cat = pick(pool); H.catsUsed.add(H.cat); H.used = new Set(); H.lap = 0; H.phase = 'play';
    lcSync(); await lcEmit({ k: 'prompt', round: H.round, q: LC.cats[H.cat].q });
    for (H.lap = 0; H.lap < LC_LAPS && lcHAlive().length > 1; H.lap++)
      for (let k = 0, n = H.players.length; k < n; k++){
        const p = H.players[(first + H.round - 1 + k) % n];
        if (!p.alive || lcHAlive().length <= 1) continue;
        await lcHIdle(); lcHLockOwn(p); await lcHTurn(p); await lcHIdle();
      }
    if (lcHAlive().length > 1) await lcHRoundEnd();
  }
  await lcHIdle(); H.phase = 'end'; H.cur = null; lcSync();
  const ranked = [...H.players].sort((a, b) => (b.alive - a.alive) || (b.score - a.score) || (a.bullets - b.bullets)), alive = lcHAlive();
  await lcEmit({ k: 'end', win: (alive.length === 1 ? alive[0] : ranked[0]).id, last: alive.length === 1, ranked: ranked.map(p => p.id) });
}
async function lcHIdle(){ while (LC.H.busy) await lcSleep(120); }
async function lcHThink(ms){ let left = ms; while (left > 0){ await lcSleep(100); if (!LC.H.busy) left -= 100; } }
function lcHLockOwn(p){
  LC.H.words.filter(w => w.pid === p.id && w.status === 'pending').forEach(w => { w.status = 'locked'; p.score += LC_TIERS[w.tier].pts; lcEmit({ k: 'float', pid: p.id, txt: '+' + LC_TIERS[w.tier].pts, c: LC_TIERS[w.tier].c }); });
  lcSync();
}
async function lcHRoundEnd(){
  const H = LC.H; H.lastCall = true; H.cur = null; lcSync();
  await lcEmit({ k: 'say', who: 'keep', text: 'Last call on objections...', hold: 300 });
  await lcHThink(5000); await lcHIdle();
  H.lastCall = false; H.players.forEach(p => p.alive && lcHLockOwn(p));
  const away = H.words.filter(w => w.round === H.round && w.status === 'locked' && !w.real);
  away.forEach(w => { w.shown = true; w.gotAway = true; }); lcSync();
  await lcEmit({ k: 'reveal', away: away.map(w => ({ pid: w.pid, name: w.name, tier: w.tier })) });
}
async function lcHTurn(p){
  const H = LC.H; H.cur = p.id; H.turnLeft = LC_TURN_MS; lcSync();
  lcEmit({ k: 'turn', pid: p.id });
  if (p.bot){ await lcHThink(1800 + Math.random() * 2600); await lcHIdle(); if (p.alive && H.cur === p.id && lcHAlive().length > 1) await lcBotPlay(p); }
  else await new Promise(res => {
    H.turnDone = r => { clearInterval(H.tIv); H.turnDone = null; res(r); };
    let last = performance.now(), n = 0;
    const hintAt = Math.random() < .4 ? LC_TURN_MS - (6000 + Math.random() * 9000) : -1; let hinted = false;
    H.tIv = setInterval(() => { const now = performance.now(); if (!H.busy) H.turnLeft -= now - last; last = now;
      if (!hinted && hintAt > 0 && H.turnLeft < hintAt && !H.busy){ hinted = true; const h = lcHint(); if (h) lcEmit({ k: 'hint', name: h }, p.id); }
      if (++n % 25 === 0) lcSync();                                         // keep guests' clocks honest
      if (!LC.on){ H.turnDone('abort'); return; }
      if (!p.alive || lcHAlive().length <= 1){ H.turnDone('dead'); return; }   // last one standing: no more guessing, straight to the winner
      if (p.bot){ H.turnDone('bot'); lcBotPlay(p); return; }                // they left mid-turn
      if (H.turnLeft <= 0){ H.turnDone('timeout'); lcHFumble(p, 'time'); } }, 100);
  });
  H.cur = null; lcSync();
}
// actions from players (guests via the network, the host directly)
function lcHostAct(from, a){
  const H = LC.H; if (!H || !LC.on) return;
  if (a.k === 'pulled'){ if (H.pullWait === from) H.pullDone(); return; }
  if (a.k === 'again'){ if (H.phase === 'end'){ (H.ready = H.ready || new Set()).add(from); lcSync(); } return; }
  const p = lcHP(from); if (!p || !p.alive) return;
  H.seen[from] = Date.now();
  if (a.k === 'liar'){ const w = H.words.find(x => x.id === a.wid); if (w) lcHCall(p, w); return; }
  if (H.cur !== from || !H.turnDone || H.busy) return;
  if (a.k === 'pass'){ H.turnDone('pass'); lcHFumble(p, 'pass'); return; }
  const raw = String(a.raw || '').trim().slice(0, 30);
  if (!/^[a-zA-ZÀ-ɏ0-9][a-zA-ZÀ-ɏ0-9 '\-.&+#]{0,29}$/.test(raw)) return lcEmit({ k: 'res', kind: 'bad' }, from);
  const i = lcMatch(H.cat, raw), item = i >= 0 ? LC.cats[H.cat].items[i] : null, key = item ? 'i' + i : 'f' + lcKey(raw);
  if (H.used.has(key)) return lcEmit({ k: 'res', kind: 'used', name: item ? item[0] : raw }, from);
  if (a.k === 'say' && !item) return lcEmit({ k: 'res', kind: 'fake', name: raw }, from);
  if (a.k === 'claim' && !item && !(a.tier >= 0 && a.tier <= 3)) return;
  const tier = item ? item[1] : a.tier | 0;
  H.turnDone('played');
  lcEmit({ k: 'res', kind: item ? 'real' : 'bluff', tier, name: item ? item[0] : raw }, from);
  lcHPlay(p, item ? item[0] : raw, key, !!item, tier);
}
function lcHPlay(p, name, key, real, tier){
  const H = LC.H, w = { id: Math.random().toString(36).slice(2, 9), pid: p.id, name, key, real, tier, status: 'pending', called: false, round: H.round, lap: H.lap };
  H.words.push(w); H.used.add(key); lcSync();
  lcEmit({ k: 'played', pid: p.id, name, quip: p.bot && Math.random() < .3 ? pick(LC_LINES.play) : '' });
  H.players.forEach(b => b.bot && b.alive && b !== p && lcBotConsider(b, w));
}
async function lcHFumble(p, why){
  p.bullets = Math.min(6, p.bullets + 1); lcSync();
  await lcEmit({ k: 'fumble', pid: p.id, why, line: why === 'pass' ? `${lcName(p)} passes. Load one.` : `Too slow, ${lcName(p)}. Load one.` });
}

// an unused, obscure but real answer: true, but it'll sound like a lie
function lcHint(){ const H = LC.H, items = LC.cats[H.cat].items;
  for (const t of Math.random() < .5 ? [3, 2] : [2, 3]){ const pool = items.filter((it, i) => it[1] === t && !H.used.has('i' + i)); if (pool.length) return pick(pool)[0]; }
  return null; }

/* ---------------- bots ---------------- */
// what a regular knows is decided once per answer, so they're consistent
// with huge lists, a regular only knows a handful of the obscure answers, so they still run dry and bluff
function lcKnows(b, i){ const H = LC.H, k = b.id + ':' + H.cat + ':' + i; if (!H.know.has(k)){ const c = LC.cats[H.cat], t = c.items[i][1], s = b.skill;
  if (!c.tierN){ c.tierN = [0, 0, 0, 0]; c.items.forEach(it => c.tierN[it[1]]++); }
  const cap = [99, 40, 18 + s * 12, 6 + s * 10][t] / c.tierN[t];
  H.know.set(k, Math.random() < Math.min([.97, .72 + s * .2, .35 + s * .4, .1 + s * .35][t], cap)); } return H.know.get(k); }
async function lcBotPlay(p){
  const H = LC.H, items = LC.cats[H.cat].items;
  const known = items.map((it, i) => i).filter(i => !H.used.has('i' + i) && lcKnows(p, i));
  const lead = Math.max(...lcHAlive().map(o => o.score)), behind = p.score < lead - 4;
  const urge = p.bluff * (behind ? 1.5 : 1) * (known.length < 3 ? 2.5 : known.length < 8 ? 1.4 : 1) * (1 + H.lap * .3);
  if (!known.length || Math.random() < urge){
    const f = lcFake();
    if (f){ const t = Math.random() < .5 ? 3 : Math.random() < .6 ? 2 : 1; return lcHPlay(p, f, 'f' + lcKey(f), false, t); }
    if (!known.length){ lcEmit({ k: 'say', who: p.id, text: pick(LC_LINES.pass), quick: true }); return lcHFumble(p, 'pass'); }
  }
  const s = p.skill, wt = [2 - s, 1.5, 1 + s, .4 + s];
  let tot = 0; known.forEach(i => tot += wt[items[i][1]]); let r = Math.random() * tot, choice = known[0];
  for (const i of known){ r -= wt[items[i][1]]; if (r <= 0){ choice = i; break; } }
  lcHPlay(p, items[choice][0], 'i' + choice, true, items[choice][1]);
}
// a bluff: two answers spliced at vowels ("brontosaurus" + "velociraptor" -> "brontoraptor"),
// or now and then a real thing from a different category
function lcFake(){
  const H = LC.H, items = LC.cats[H.cat].items, V = /[aeiouy]/;
  if (Math.random() < .25){ const oc = LC.cats[(H.cat + 1 + Math.floor(Math.random() * (LC.cats.length - 1))) % LC.cats.length].items, it = pick(oc);
    if (lcMatch(H.cat, it[0]) < 0 && !H.used.has('f' + lcKey(it[0])) && it[0].length <= 18) return it[0]; }
  const src = items.map(it => it[0]).filter(n => /^[a-z]{4,12}$/.test(n));
  for (let k = 0; k < 60 && src.length > 1; k++){
    const a = pick(src), b = pick(src); if (a === b) continue;
    let ca = -1; for (let j = Math.ceil(a.length * .4); j < a.length - 1; j++) if (V.test(a[j - 1]) && !V.test(a[j])){ ca = j + 1; break; }
    let cb = -1; for (let j = Math.floor(b.length * .35); j < b.length - 1; j++) if (V.test(b[j])){ cb = j; break; }
    if (ca < 0 || cb < 0) continue;
    const w = a.slice(0, ca) + b.slice(cb);
    if (w.length < 5 || w.length > 14 || /(.)\1\1/.test(w) || /[^aeiouy]{3}/.test(w) || /[aeiouy]{3}/.test(w) || w === a || w === b) continue;
    if (lcMatch(H.cat, w) >= 0 || H.used.has('f' + lcKey(w))) continue;
    return w;
  }
  return null;
}
function lcBotConsider(b, w){
  const H = LC.H, o = lcHP(w.pid); if (!o) return;
  const i = w.real ? +w.key.slice(1) : -1;
  if (i >= 0 && lcKnows(b, i) && Math.random() < .95) return;                 // they know that one
  let p = [.04, .12, .28, .45][w.tier] * b.bold * (1 + .45 * o.caught) * Math.max(.25, 1 - .14 * (b.bullets - 1)) * (1 + .15 * w.lap);
  if (!w.real && /[^aeiouy ]{4}/.test(w.name)) p += .1;
  if (Math.random() > p) return;
  const g = LC.g; let tries = 0;
  const go = () => { if (g !== LC.g || !LC.on || !LC.H || !b.alive || w.status !== 'pending' || w.called) return;
    if (H.busy){ if (++tries < 4) setTimeout(go, 1500 + Math.random() * 1500); return; } lcHCall(b, w); };
  setTimeout(go, 1600 + Math.random() * 4200);
}

/* ---------------- call-outs (the host decides, everyone watches) ---------------- */
async function lcHCall(caller, w){
  const H = LC.H, o = lcHP(w.pid);
  if (H.busy || w.status !== 'pending' || w.called || !caller.alive || !o || !o.alive || caller === o) return;
  w.called = true; H.busy = true; lcSync();
  try {
    const loser = w.real ? caller : o;
    await lcEmit({ k: 'call', caller: caller.id, owner: o.id, name: w.name, real: w.real, tier: w.tier,
      l1: pick(LC_LINES.call), l2: pick(LC_LINES.defend), l3: pick(w.real ? LC_LINES.right : LC_LINES.gloat), l4: pick(w.real ? LC_LINES.wrong : LC_LINES.caught) });
    w.shown = true;
    if (!w.real){ w.status = 'busted'; o.caught++; caller.score += LC_LIAR_BONUS; lcEmit({ k: 'float', pid: caller.id, txt: '+' + LC_LIAR_BONUS, c: '#3ee6c4' }); }
    else { w.status = 'locked'; o.score += LC_TIERS[w.tier].pts; lcEmit({ k: 'float', pid: o.id, txt: '+' + LC_TIERS[w.tier].pts, c: LC_TIERS[w.tier].c }); }
    lcSync();
    // the trigger: a person presses the button themselves (or it goes off after 10s)
    lcEmit({ k: 'pull', pid: loser.id, odds: loser.bullets });
    await new Promise(res => { let done = false, t; H.pullWait = loser.id; H.pullDone = () => { if (done) return; done = true; H.pullWait = null; clearTimeout(t); res(); };
      t = setTimeout(H.pullDone, loser.bot ? 3100 : 11500); });
    await lcSleep(300);
    const dead = Math.random() < loser.bullets / 6;
    if (dead){ loser.alive = false; H.words.filter(x => x.pid === loser.id && x.status === 'pending').forEach(x => x.status = 'void'); }
    else loser.bullets = Math.min(6, loser.bullets + 1);
    lcSync();
    await lcEmit({ k: 'shot', pid: loser.id, dead, line: dead ? '' : pick(LC_LINES.live) });
  } catch (e){ if (e === LC_ABORT) return; console.error(e); }
  if (LC.H === H){ H.busy = false; lcSync(); }
}

/* =====================================================================
   GUEST start + shared bar entry
   ===================================================================== */
async function lcGuestStart(m){
  typeof track === 'function' && track('lastcall');
  LC.isHost = false; LC.H = null; LC.guest = true; LC.early = [];
  if (!LC3.ok || !LC.cats){ try { await Promise.all([lcLoadCats(), lc3Init()]); } catch (e){} }
  if (!LC3.ok){ toast('LAST CALL NEEDS WEBGL'); return lcLeaveLobby(); }
  lcEnterBar({ players: m.players, round: 0, rounds: LC_ROUNDS, q: '', words: [], cur: null, turnLeft: 0, busy: false, code: m.code, phase: 'start' });
  LC.lastHost = Date.now(); clearInterval(LC.hbIv);
  const early = LC.early; LC.early = null; early.forEach(lcOnNet);           // anything that arrived while loading
  LC.hbIv = setInterval(() => { if (!LC.on) return; LC.net && LC.net.send({ t: 'ping', from: LC.me });
    if (Date.now() - LC.lastHost > (LC.V && LC.V.phase === 'end' ? 180000 : 45000)){ LC.on = false; lcModal(`<div class="lcbig">CLOSING TIME</div><div class="mute center">Lost the host. The game is over.</div><button class="btn wide" id="lcBye">BACK TO MENU</button>`); el('lcBye').onclick = lcExit; } }, 3000);
}
function lcEnterBar(st){
  LC.g++; LC.on = true; LC.q = []; LC.qBusy = false; LC.outShown = false; LC.picking = false; LC.endShown = false; LC.winCounted = false;
  closeOv(); lcModal(null); document.body.classList.add('lcgame'); el('lc').style.display = 'block'; el('lc').classList.remove('dead');
  lcSetView(st);
  lc3Seat(st.players.map(p => ({ ...p, seat: lcSeat(p.id) })), Math.max(4, st.players.length)); lc3Cam('table'); lc3Start(); lcaStart();
  lcRender(); lcPlatesLoop(); lcTimerLoop();
}
function lcExit(){
  const wasHost = LC.isHost;
  LC.on = false; LC.g++; clearInterval(LC.hbIv); if (LC.H) clearInterval(LC.H.tIv); cancelAnimationFrame(LC.trigRaf); LC.trigDone && LC.trigDone();
  if (LC.net){ LC.net.send({ t: wasHost ? 'over' : 'bye', from: LC.me }); LC.net.close(); }
  LC.net = null; LC.H = null; LC.V = null; LC.guest = false; LC.early = null;
  lc3Stop(); lcaStop(); el('lc').style.display = 'none'; document.body.classList.remove('lcgame'); lcModal(null);
  goHome();
}
function lcSetView(st){
  const prev = LC.V; LC.V = st; LC.V.recv = performance.now(); if (st.phase === 'end') lcReadyLine();
  if (prev && LC3.ok) st.players.forEach(p => { const q = prev.players.find(x => x.id === p.id); if (q && q.alive && !p.alive && lcSeat(p.id) > 0) lc3Mode(lcSeat(p.id), 'slump'); });
  if (LC.on) lcRender();
}

/* =====================================================================
   PRESENTATION: every client plays the same events in order
   ===================================================================== */
function lcQueue(ev){ return new Promise(res => { LC.q.push({ ev, res }); lcPump(); }); }
async function lcPump(){
  if (LC.qBusy) return; LC.qBusy = true;
  while (LC.q.length && LC.on){ const { ev, res } = LC.q.shift(); try { await lcPresent(ev); } catch (e){ if (e !== LC_ABORT) console.error('[lastcall]', e); } res(); }
  LC.q.forEach(x => x.res()); LC.q = []; LC.qBusy = false;
}
async function lcPresent(ev){
  const me = LC.me, seat = id => lcSeat(id), P = id => lcP(id) || { name: '?', color: '#888' };
  switch (ev.k){
    case 'prompt':
      lc3Cam('keep'); lcRender();
      await lcSay('keep', ev.round === 1 ? `Evening, folks. First round: ${ev.q}.` : `Round ${ev.round}. ${ev.q}.`);
      lcSfx.clink(); lc3Cam('table'); return;
    case 'turn':
      lcSfx.turn();
      if (ev.pid === me){ lc3Cam('table'); LC.V.players.forEach(o => o.id !== me && lc3Look(seat(o.id), 0)); setTimeout(() => { const i = el('lcIn'); i && i.focus(); }, 60); }
      else { lc3Cam({ seat: seat(ev.pid) }); LC.V.players.forEach(o => o.id !== ev.pid && o.id !== me && lc3Look(seat(o.id), seat(ev.pid))); }
      return;
    case 'played':
      lcSfx.clink();
      if (ev.pid !== me) lcSay(ev.pid, `${ev.quip ? ev.quip + ' ' : ''}${cap1(ev.name)}.`, { hold: 500, quick: true }).catch(() => {});
      return;
    case 'res':
      if (ev.kind === 'fake') return lcPicker(ev.name);
      if (ev.kind === 'used') return lcNope(`${cap1(ev.name)} was already said.`);
      if (ev.kind === 'bad') return lcNope('Letters only.');
      lcToast(ev.kind === 'real' ? `ON THE LIST · ${LC_TIERS[ev.tier].nm}` : `BLUFF · CLAIMED ${LC_TIERS[ev.tier].nm}`, LC_TIERS[ev.tier].c); return;
    case 'fumble':
      lcSfx.err(); lcFloat(ev.pid, ev.why === 'pass' ? 'PASS' : 'TIME!', '#9a93d6');
      await lcSay('keep', ev.line, { hold: 400 }); return;
    case 'float': lcFloat(ev.pid, ev.txt, ev.c); return;
    case 'hint': if (lcMyTurn()) lcShowHint(ev.name); return;
    case 'say': await lcSay(ev.who, ev.text, { hold: ev.hold, quick: ev.quick }); return;
    case 'call': {
      const cs = seat(ev.caller), os = seat(ev.owner), w = { name: ev.name };
      lcaTension(true); lcSfx.stinger(); lcBurst(P(ev.caller).color);
      if (cs > 0){ lc3Point(cs, os); lc3Cam({ close: cs }); } else lc3Cam(os > 0 ? { close: os } : 'table');
      LC.V.players.forEach(p => { const s = seat(p.id); if (s > 0 && s !== cs) lc3Look(s, os); });
      await lcSleep(1100);
      await lcSay(ev.caller, ev.caller === me ? `LIAR! "${cap1(ev.name)}"?` : `${ev.l1} "${cap1(ev.name)}"?`);
      lc3Mode(cs, 'idle');
      if (os > 0){ lc3Cam({ close: os }); lc3Mode(os, 'nervous'); await lcSay(ev.owner, ev.l2); } else { lc3Cam('self'); await lcSleep(500); }
      lcVerdict(null, w); await lcSleep(1300);
      lcVerdict(ev.real, w); lcSfx.stamp(ev.real); await lcSleep(1400); lcVerdict(undefined);
      const winner = ev.real ? ev.owner : ev.caller, loser = ev.real ? ev.caller : ev.owner;
      if (seat(winner) > 0){ lc3Mode(seat(winner), 'gloat'); await lcSay(winner, ev.l3, { hold: 400 }); }
      if (seat(loser) > 0) await lcSay(loser, ev.l4, { hold: 400 });
      LC.V.players.forEach(p => seat(p.id) > 0 && p.alive && lc3Mode(seat(p.id), 'idle'));
      return; }
    case 'pull': {
      const s = seat(ev.pid), mine = ev.pid === me;
      LC.V.players.forEach(p => { const q = seat(p.id); if (q > 0 && q !== s) lc3Look(q, s); });
      if (s > 0){ lc3GunTo(s); lc3Mode(s, 'gun'); lc3Cam({ close: s }); } else { LC3.gun.visible = false; lc3Cam('self'); }   // your own gun is the one on screen
      lcPullText(mine ? 'YOU' : P(ev.pid).name, `${ev.odds} IN 6`);
      lc3Spin(); lcSfx.spin(); await lcSleep(1500); lcSfx.cock();
      if (mine) lcPullText('YOU', `${ev.odds} IN 6`, true, () => lcAct({ k: 'pulled' }));
      else lcPullText(P(ev.pid).name, `${ev.odds} IN 6`);
      return; }
    case 'shot': {
      const s = seat(ev.pid), p = P(ev.pid); lcPullText(null);
      if (ev.dead){
        lcSfx.bang(); lc3Bang(); lcBang(true); lc3GunHome(); if (s > 0) lc3Mode(s, 'slump');
        if (ev.pid === me) el('lc').classList.add('dead');
        await lcSleep(1700); lcBang(false); lc3Cam('keep');
        await lcSay('keep', ev.pid === me ? "...And that's last call for you, friend." : `...And that's last call for ${lcName(p)}.`);
        if (ev.pid === me && !LC.outShown){ LC.outShown = true; lcModal(`<div class="lcbig" style="color:var(--pink)">YOU'RE OUT</div><div class="mute center">The night's over for you. Stick around to see who wins?</div>
          <button class="btn wide" id="lcWatch">KEEP WATCHING</button><button class="btn ghost wide" id="lcLeave">BACK TO MENU</button>`);
          el('lcWatch').onclick = () => lcModal(null); el('lcLeave').onclick = lcExit; }
      } else {
        lcSfx.click(); lcBang(false, true); await lcSleep(900); lc3GunHome();
        if (s > 0){ lc3Mode(s, 'idle'); await lcSay(ev.pid, ev.line, { hold: 400 }); }
      }
      lcaTension(false); lc3Cam('table'); return; }
    case 'reveal':
      if (!ev.away.length){ await lcSay('keep', 'Clean round. Not a single bluff got through.', { hold: 300 }); return; }
      lc3Cam('keep');
      await lcSay('keep', ev.away.length === 1 ? 'One bluff got past all of you...' : `${ev.away.length} bluffs got past all of you...`, { hold: 200 });
      for (const a of ev.away){ lcVerdict('away', { name: a.name, who: a.pid === me ? 'You' : P(a.pid).name }); lcSfx.stamp(false); await lcSleep(1700); }
      lcVerdict(undefined); lc3Cam('table'); return;
    case 'end': return lcEndScreen(ev);
  }
}
// who's in for another round (shown on the closing-time card)
function lcReadyLine(){ const r = el('lcReady'); if (!r || !LC.V) return;
  const humans = LC.V.players.filter(p => !p.id.startsWith('bot-') && !p.gone); if (humans.length < 2){ r.textContent = ''; return; }
  const ready = new Set(LC.V.ready || []); if (LC.isHost) ready.add(LC.me);
  r.innerHTML = humans.map(p => `<span style="color:${ready.has(p.id) ? p.color : '#5a5480'}">${ready.has(p.id) ? '✓' : '…'} ${esc(p.name)}</span>`).join(' &nbsp; ')
    + (LC.isHost ? '<br>Start whenever you like. Anyone not ready can still join in.' : ''); }
function lcEndScreen(ev){
  const P = id => lcP(id) || { name: '?', color: '#888' }, win = P(ev.win), me = LC.me;
  const s = lcSeat(ev.win); lc3Cam(s > 0 ? { close: s } : 'table'); if (s > 0) lc3Mode(s, 'gloat');
  (ev.win === me ? lcSfx.stamp(true) : lcSfx.err());
  if (ev.win === me && !LC.winCounted && typeof LOOK !== 'undefined'){ LC.winCounted = true; LOOK.bump('lw'); }   // (unlocks the crown)
  lcModal(`<div class="sec">CLOSING TIME</div>
    <div class="lcbig" style="color:${win.color}">${ev.win === me ? 'YOU WIN' : esc(win.name) + ' WINS'}</div>
    <div class="mute center">${ev.last ? 'Last one standing.' : 'Best score at closing time.'}</div>
    <div class="lcrank">${ev.ranked.map((id, i) => { const p = P(id); return `<div style="color:${p.color}${p.alive ? '' : ';opacity:.5'}"><span>${i + 1}. ${esc(p.name)}${p.alive ? '' : ' · OUT'}</span><span>${p.score} PTS${p.caught ? ` · LIED ${p.caught}×` : ''}</span></div>`; }).join('')}</div>
    <div class="mute center" id="lcReady" style="margin:6px 0 10px"></div>
    <button class="btn wide pink" id="lcAgain">${LC.isHost ? 'ANOTHER ROUND' : "I'M IN FOR ANOTHER ROUND"}</button>
    <button class="btn alt wide" id="lcShare">SHARE MY NIGHT</button>
    <button class="btn ghost wide" id="lcMenu">${LC.isHost && LC.net ? 'CLOSE THE ROOM' : 'BACK TO MENU'}</button>`);
  LC.endShown = true; lcReadyLine();
  el('lcShare').onclick = () => typeof shareLastCallCard === 'function' && shareLastCallCard(ev);
  el('lcAgain').onclick = () => {
    if (!LC.isHost){ lcAct({ k: 'again' }); el('lcAgain').disabled = true; el('lcAgain').textContent = 'WAITING FOR THE HOST…'; return; }
    const H = LC.H, humans = H.players.filter(p => !p.id.startsWith('bot-') && !p.gone).map(p => ({ id: p.id, name: p.name, bot: false, lk: p.lk }));
    const i0 = humans.findIndex(p => p.id === LC.me); if (i0 > 0) humans.unshift(humans.splice(i0, 1)[0]);
    lcModal(null); lcHostStart(humans, H.players.length, LC.net, H.code); };
  el('lcMenu').onclick = lcExit;
}

/* =====================================================================
   YOUR TURN
   ===================================================================== */
const lcMyTurn = () => { const V = LC.V, me = lcMeP(); return V && me && me.alive && V.cur === LC.me && !V.busy; };
function lcSubmit(){
  if (!lcMyTurn() || LC.picking) return;
  const i = el('lcIn'), raw = i.value.trim(); if (!raw) return;
  if (!/^[a-zA-ZÀ-ɏ0-9][a-zA-ZÀ-ɏ0-9 '\-.&+#]{0,29}$/.test(raw)) return lcNope('Letters only.');
  i.value = ''; LC.lastRaw = raw; lcAct({ k: 'say', raw });
}
function lcShowHint(name){
  const h = el('lcHint'); lcSfx.clink();
  h.innerHTML = `<div class="hk">PSST. THE BARKEEP SLIDES YOU A NAPKIN:</div><button class="hw" id="lcHintW">${esc(name.toUpperCase())}</button><div class="hs">It's real. Nobody will believe you.</div>`;
  h.classList.add('on'); el('lcHintW').onclick = () => { const i = el('lcIn'); if (i){ i.value = name; i.focus(); } h.classList.remove('on'); };
}
// "it's real": saved for review, so the lists keep getting better
function lcReport(word){
  const q = LC.V && LC.V.q, k = q + '|' + lcKey(word); LC.reported = LC.reported || new Set();
  if (!q || LC.reported.has(k)) return lcToast('ALREADY REPORTED', '#9a93d6'); LC.reported.add(k);
  fetch((window.IN_DISCORD ? '/.proxy' : '') + '/api/lc-report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q, word }) })
    .then(r => r.ok ? lcToast('REPORTED · THANKS, WE\'LL CHECK IT', '#3ee6c4') : lcToast('COULD NOT REPORT', '#ff8fae'))
    .catch(() => lcToast('COULD NOT REPORT', '#ff8fae'));
  lcRender();
}
function lcPass(){ if (!lcMyTurn() || LC.picking) return; lcAct({ k: 'pass' }); }
function lcPicker(raw){
  if (!lcMyTurn()) return;
  LC.picking = true;
  lcModal(`<div class="sec">NOT ON THE LIST</div>
    <div class="lcbig">${esc(raw.toUpperCase())}</div>
    <div class="mute center" style="margin-bottom:10px">Bluff it. Which rarity will you claim?</div>
    ${LC_TIERS.map((t, i) => `<button class="btn wide lctb" data-t="${i}" style="--tc:${t.c}">${t.nm}<span>${t.pts} PT${t.pts > 1 ? 'S' : ''}</span></button>`).join('')}
    <button class="btn ghost wide" id="lcTake">TAKE IT BACK</button>
    <button class="lcrep" id="lcRepP">It's a real answer? Report it so we can add it</button>`);
  el('lcRepP').onclick = () => { lcReport(raw); el('lcRepP').textContent = 'Reported. You can still bluff it.'; el('lcRepP').disabled = true; };
  document.querySelectorAll('.lctb').forEach(b => b.onclick = () => { LC.picking = false; lcModal(null); if (lcMyTurn()) lcAct({ k: 'claim', raw, tier: +b.dataset.t }); });
  el('lcTake').onclick = () => { LC.picking = false; lcModal(null); const i = el('lcIn'); if (i){ i.value = raw; i.focus(); i.select(); } };
}

/* =====================================================================
   INTERFACE
   ===================================================================== */
function lcEnsureDom(){
  if (el('lc')) return;
  const d = document.createElement('div'); d.id = 'lc';
  d.innerHTML = `<canvas id="lc3d"></canvas>
    <div id="lcTop"><button class="icon" id="lcBack" data-tip="Leave the bar" aria-label="Leave the bar">◀</button>
      <div id="lcPrompt"></div><button class="icon" id="lcMute" data-tip="Sound" aria-label="Sound"></button></div>
    <div id="lcRoom"></div>
    <div id="lcStrip"></div>
    <div id="lcPlates"></div><div id="lcFloats"></div>
    <div id="lcTable"></div>
    <div id="lcDlg"><span class="nm"></span><div class="tx"></div></div>
    <div id="lcDock"></div>
    <div id="lcVerdict"></div><div id="lcPull"></div><div id="lcBang"></div>
    <div id="lcBurst"></div><div id="lcToast"></div>
    <div id="lcHint"></div>
    <div id="lcLegend">${LC_TIERS.map(t => `<div><i style="background:${t.c}"></i><span>${t.nm}</span><b style="color:${t.c}">${t.pts}</b></div>`).join('')}<div class="lgx">Catch a liar <b style="color:#3ee6c4">+${LC_LIAR_BONUS}</b></div></div>
    <div id="lcModal"><div class="card"></div></div>`;
  document.body.appendChild(d);
  el('lcBack').onclick = () => { const me = lcMeP();
    if (!LC.on || !me || !me.alive || (LC.V && LC.V.phase === 'end')) return lcExit();
    lcModal(`<div class="lcbig">LEAVE THE TABLE?</div><div class="mute center" style="margin-bottom:12px">${LC.isHost && LC.net ? "You're the host, so the game ends for everyone." : 'A regular will take your seat.'}</div>
      <button class="btn wide pink" id="lcLeaveY">LEAVE</button><button class="btn ghost wide" id="lcLeaveN">STAY</button>`);
    el('lcLeaveY').onclick = lcExit; el('lcLeaveN').onclick = () => lcModal(null); };
  el('lcMute').onclick = () => { muted = !muted; store.set('orbit:mute', muted); lcMuteIcon(); };
  el('lcDlg').onclick = () => LC.skip && LC.skip();
  el('lcStrip').onclick = e => { if (e.target.closest('.lgd')) el('lcLegend').classList.toggle('show'); };
  el('lcLegend').onclick = () => el('lcLegend').classList.remove('show');
  lcMuteIcon();
}
const lcCompact = () => innerWidth < 700 || innerHeight < 500;
function lcMuteIcon(){ const b = el('lcMute'); if (b) b.textContent = muted ? '✕' : '♪'; }
function lcModal(html){ const m = el('lcModal'); if (!m) return; if (!html){ m.classList.remove('on'); return; } m.querySelector('.card').innerHTML = html; m.classList.add('on'); }
function lcNope(msg){ lcSfx.err(); const s = el('lcMsg'); if (s){ s.textContent = msg; s.classList.remove('shake'); void s.offsetWidth; s.classList.add('shake'); } const i = el('lcIn'); if (i){ if (!i.value && LC.lastRaw) i.value = LC.lastRaw; i.select(); } }
function lcToast(t, c){ const e = el('lcToast'); e.textContent = t; e.style.color = c || ''; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }
function lcFloat(id, txt, c){ const s = lcSeat(id), chip = lcCompact() && el('lcc' + s), r = chip && chip.getBoundingClientRect();
  const pos = r && r.width ? { x: r.left + r.width / 2, y: r.bottom + 14 } : s === 0 ? { x: 120, y: innerHeight - 150 } : lc3Screen(s, 1.75); if (!pos) return;
  const f = document.createElement('div'); f.className = 'lcfloat'; f.textContent = txt; f.style.color = c; f.style.left = pos.x + 'px'; f.style.top = pos.y + 'px'; el('lcFloats').appendChild(f); setTimeout(() => f.remove(), 1400); }
function lcBurst(color){ const b = el('lcBurst'); b.innerHTML = `<div class="burst" style="--bc:${color}"><svg viewBox="0 0 400 220"><polygon points="20,110 70,85 40,40 110,62 125,10 175,52 215,8 240,55 300,20 300,70 380,55 335,105 392,140 320,150 345,205 270,170 230,215 200,168 140,212 130,165 60,190 85,140" /></svg><span>LIAR!</span></div>`;
  b.classList.remove('on'); void b.offsetWidth; b.classList.add('on'); el('lc').classList.add('shake'); setTimeout(() => el('lc').classList.remove('shake'), 500); setTimeout(() => b.classList.remove('on'), 1150); }
function lcVerdict(real, w){ const v = el('lcVerdict');
  if (real === undefined){ v.classList.remove('on'); return; }
  v.innerHTML = real === null ? `<div class="vw">"${esc(w.name.toUpperCase())}"</div><div class="vs mute">THE BARKEEP CHECKS THE LIST…</div>`
    : real === 'away' ? `<div class="vs">${esc(w.who)} said</div><div class="vw">"${esc(w.name.toUpperCase())}"</div><div class="stamp no">GOT AWAY WITH IT</div>`
    : `<div class="vw">"${esc(w.name.toUpperCase())}"</div><div class="stamp ${real ? 'ok' : 'no'}">${real ? 'ON THE LIST' : 'NOT ON THE LIST'}</div>`;
  v.classList.add('on'); }
function lcPullText(who, odds, mine, onPull){ const e = el('lcPull'); cancelAnimationFrame(LC.trigRaf); LC.trigDone && LC.trigDone(); if (!who){ e.classList.remove('on'); return; }
  e.innerHTML = `<div class="who">${esc(who)} ${who === 'YOU' ? 'PULL' : 'PULLS'} THE TRIGGER</div><div class="odds">${odds}</div>${mine ? lcGunSvg() : ''}`; e.classList.add('on');
  if (mine) lcTrigger(onPull); }
// a side-on revolver: press and hold to squeeze; the hammer cocks back as the trigger moves,
// let go and it eases back. All the way = it fires. Space works too.
function lcGunSvg(){ return `<div class="trig" id="lcTrig"><svg viewBox="0 0 230 130" shape-rendering="crispEdges">
  <rect x="104" y="34" width="112" height="14" fill="#6b6d78"/><rect x="104" y="34" width="112" height="3" fill="#9a9ca8"/><rect x="208" y="28" width="6" height="6" fill="#6b6d78"/>
  <polygon points="58,28 108,28 108,64 92,72 58,72" fill="#4a4b55"/>
  <g id="lcCyl"><rect x="64" y="30" width="42" height="30" fill="#33343c"/><rect x="64" y="30" width="42" height="4" fill="#5a5b66"/>
    <rect id="lcFl1" x="70" y="38" width="30" height="3" fill="#22232a"/><rect id="lcFl2" x="70" y="47" width="30" height="3" fill="#22232a"/></g>
  <g id="lcHam" style="transform-origin:60px 32px"><polygon points="60,32 46,12 38,14 52,36" fill="#33343c"/><rect x="38" y="12" width="9" height="4" fill="#5a5b66"/></g>
  <polygon points="58,64 88,68 78,120 44,116" fill="#7a4420"/><rect x="56" y="80" width="22" height="3" fill="#5a2e12"/><rect x="53" y="92" width="22" height="3" fill="#5a2e12"/><rect x="50" y="104" width="22" height="3" fill="#5a2e12"/>
  <path d="M78 72 Q90 100 106 72" stroke="#33343c" stroke-width="5" fill="none"/>
  <g id="lcTg" style="transform-origin:92px 72px"><polygon points="89,72 96,72 93,92 86,90" fill="#1c1c22"/></g>
  <rect id="lcFlash" x="214" y="26" width="16" height="30" fill="#ffe08a" opacity="0"/>
</svg><div class="tbar2"><i id="lcTrigBar"></i></div><div class="th" id="lcTrigHint">PRESS AND HOLD TO SQUEEZE</div></div>`; }
function lcTrigger(onFire){
  const box = el('lcTrig'); let prog = 0, hold = false, last = performance.now(), fired = false, notch = 0;
  const down = e => { e.preventDefault(); hold = true; box.classList.add('hold'); }, up = () => { hold = false; box.classList.remove('hold'); };
  box.addEventListener('pointerdown', down); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  // Space squeezes too, but never while someone is typing (a leftover listener here used to eat spaces on phones)
  const typing = e => { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable); };
  const isSpace = e => e.code === 'Space' || e.key === ' ';
  const kd = e => { if (isSpace(e) && !typing(e)){ e.preventDefault(); hold = true; box.classList.add('hold'); } }, ku = e => { if (isSpace(e) && !typing(e)) up(); };
  addEventListener('keydown', kd); addEventListener('keyup', ku);
  const done = () => { removeEventListener('pointerup', up); removeEventListener('pointercancel', up); removeEventListener('keydown', kd); removeEventListener('keyup', ku); if (LC.trigDone === done) LC.trigDone = null; };
  LC.trigDone && LC.trigDone(); LC.trigDone = done;
  const f = now => {
    if (!document.body.contains(box)){ done(); return; }
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    prog = Math.max(0, Math.min(1, prog + (hold ? dt / 1.4 : -dt / .7)));
    const n = Math.floor(prog * 3); if (n > notch) lcSfx.tick(); notch = n;            // the cylinder clicks round as you squeeze
    el('lcTg').style.transform = `rotate(${-prog * 28}deg)`; el('lcHam').style.transform = `rotate(${-prog * 42}deg)`;
    el('lcFl1').setAttribute('y', 38 + (prog * 18) % 9); el('lcFl2').setAttribute('y', 47 + (prog * 18) % 9);
    el('lcTrigBar').style.width = prog * 100 + '%'; box.style.setProperty('--shake', (prog * prog * 3).toFixed(2) + 'px');
    if (prog > .55) el('lcTrigHint').textContent = 'KEEP GOING…';
    if (prog >= 1 && !fired){ fired = true; done(); el('lcHam').style.transform = 'rotate(0deg)'; box.classList.add('fired'); el('lcTrigHint').textContent = ''; onFire && onFire(); return; }
    LC.trigRaf = requestAnimationFrame(f);
  };
  LC.trigRaf = requestAnimationFrame(f);
}
function lcBang(on, click){ const b = el('lcBang'); if (!on && !click){ b.classList.remove('on'); return; } b.textContent = on ? 'BANG' : '*click*'; b.className = on ? 'on bang' : 'on click'; if (click) setTimeout(() => b.classList.remove('on'), 1100); }
// dialogue box: typewriter text with blips; resolves when done (click skips)
function lcSay(who, text, o = {}){
  const g = LC.g, p = who === 'keep' ? null : lcP(who), s = who === 'keep' ? 'keep' : lcSeat(who);
  const name = who === 'keep' ? 'BARKEEP' : p ? (p.id === LC.me ? 'YOU' : p.name) : '';
  const box = el('lcDlg'), tx = box.querySelector('.tx');
  box.querySelector('.nm').textContent = name; box.querySelector('.nm').style.background = who === 'keep' ? '#c47a00' : p ? p.color : '#888';
  box.classList.add('on'); tx.textContent = '';
  const pitch = who === 'keep' ? 330 : 420 + (s > 0 ? s * 60 : 0);
  if (s !== 0) lc3Talk(s, text.length * 30 + 200);
  return new Promise((res, rej) => {
    let i = 0, done = false, ht;
    const end = () => { LC.skip = null; if (LC.sayEnd === end) box.classList.remove('on'); if (g !== LC.g) return rej(LC_ABORT); res(); };
    const finish = () => { if (done) return; done = true; clearInterval(iv); tx.textContent = text; LC.skip = () => { clearTimeout(ht); end(); };
      ht = setTimeout(end, (o.hold ?? 700) + text.length * (o.quick ? 8 : 18)); };
    LC.sayEnd = end; LC.skip = finish;
    const iv = setInterval(() => { if (g !== LC.g){ clearInterval(iv); return rej(LC_ABORT); } i++; tx.textContent = text.slice(0, i); if (i % 2 && text[i - 1] !== ' ') lcSfx.blip(pitch); if (i >= text.length) finish(); }, o.quick ? 22 : 30);
  });
}
const lcRev = n => `<span class="rev" data-tip="${n} bullet${n > 1 ? 's' : ''} in 6">${[0, 1, 2, 3, 4, 5].map(i => `<i class="${i < n ? 'b' : ''}"></i>`).join('')}</span>`;
function lcRender(){
  if (!el('lc') || !LC.V) return;
  const V = LC.V, me = lcMeP(); if (!me) return;
  el('lcPrompt').innerHTML = V.q ? `<small>ROUND ${Math.min(V.round, V.rounds)}/${V.rounds}</small><b>${esc(V.q.toUpperCase())}</b>` : '<small>LAST CALL</small><b>…</b>';
  el('lcRoom').textContent = V.code ? 'ROOM ' + V.code : '';
  el('lcPlates').innerHTML = V.players.map(p => { const s = lcSeat(p.id); return `<div class="lcp${p.id === V.cur ? ' cur' : ''}${p.alive ? '' : ' out'}${s === 0 ? ' me' : ''}" id="lcp${s}" style="--pc:${p.color}">
    <div class="pn">${s === 0 && typeof LOOK !== 'undefined' && LOOK.part('av').set ? `<img class="pi av" src="${LOOK.portrait(LOOK.part('av'))}" alt="" style="margin-right:6px">` : ''}${esc(p.name)}${p.id === LC.me && p.name !== 'YOU' ? ' (YOU)' : ''}${p.alive ? '' : ' · OUT'}${p.gone ? ' · BOT' : ''}</div><div class="ps">${p.score} PTS ${lcRev(p.bullets)}</div>${p.caught ? `<div class="plie">LIED ${p.caught}×</div>` : ''}</div>`; }).join('');
  lcPlacePlates();
  el('lcStrip').innerHTML = V.players.map(p => `<div class="chip${p.id === V.cur ? ' cur' : ''}${p.alive ? '' : ' out'}" id="lcc${lcSeat(p.id)}" style="--pc:${p.color}">
      <b>${esc(p.id === LC.me ? 'YOU' : p.name.slice(0, 7))}</b><span>${p.score}</span>${lcRev(p.bullets)}${p.caught ? `<em>${p.caught}✗</em>` : ''}</div>`).join('')
    + `<div class="chip lgd">${LC_TIERS.map(t => `<i style="background:${t.c}">${t.pts}</i>`).join('')}</div>`;
  const ws = V.words.slice().reverse();
  el('lcTable').innerHTML = (V.lastCall ? '<div class="lcl">LAST CALL ON OBJECTIONS</div>' : '') + (ws.length ? ws.map(w => {
    const t = LC_TIERS[w.tier], o = lcP(w.pid) || { name: '?', color: '#888', alive: false }, mine = w.pid === LC.me;
    const canCall = w.status === 'pending' && !mine && me.alive && !V.busy && !w.called && o.alive;
    const st = w.status === 'pending' ? (canCall ? `<button class="liar" data-w="${w.id}">LIAR!</button>` : `<span class="pend">${w.called ? 'CALLED' : '…'}</span>`)
      : w.status === 'locked' ? (w.gotAway ? `<span class="no">BLUFF +${t.pts}</span>` : `<span class="ok">+${t.pts}</span>`) : w.status === 'busted' ? '<span class="no">BLUFF</span>' : '<span class="pend">—</span>';
    const rep = mine && (w.status === 'busted' || w.gotAway) && !(LC.reported && LC.reported.has(V.q + '|' + lcKey(w.name)))
      ? `<button class="lcrep" data-r="${esc(w.name)}">It's real? Report</button>` : '';
    return `<div class="lcw ${w.status}${w.gotAway ? ' away' : ''}" style="--oc:${o.color}"><div class="who">${esc(o.name)}</div><div class="wd">${esc(w.name.toUpperCase())}</div><div class="tr" style="color:${t.c}">${t.nm}</div>${st}${rep}</div>`;
  }).join('') : '');
  document.querySelectorAll('#lcTable .lcrep').forEach(b => b.onclick = () => lcReport(b.dataset.r));
  document.querySelectorAll('#lcTable .liar').forEach(b => b.onclick = () => { b.disabled = true; lcAct({ k: 'liar', wid: b.dataset.w }); });
  if (LC.picking && !lcMyTurn()){ LC.picking = false; lcModal(null); }
  if (!lcMyTurn()) el('lcHint').classList.remove('on');
  const dock = el('lcDock'), cur = lcP(V.cur);
  if (lcMyTurn()){
    if (!el('lcIn')){ dock.innerHTML = `<div id="lcMsg" class="lcmsg">${esc(lcTurnMsg(V))}</div>
      <div class="row"><input id="lcIn" type="text" maxlength="30" placeholder="your answer…" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go"><button class="btn" id="lcGo">SAY IT</button><button class="btn ghost" id="lcPassB" data-tip="Pass and load a bullet">PASS</button></div><div class="tbar"><i id="lcTime"></i></div>`;
      el('lcIn').onkeydown = e => { if (e.key === 'Enter') lcSubmit(); }; el('lcGo').onclick = lcSubmit; el('lcPassB').onclick = lcPass; }
    else el('lcMsg').textContent = lcTurnMsg(V);
  } else dock.innerHTML = `<div class="lcmsg">${!me.alive ? "You're out. Watching the table." : V.busy ? 'Call-out in progress…' : cur ? `${esc(cur.name)} is thinking…` : V.lastCall ? 'Any objections? Call LIAR now or never.' : ''}</div>`;
  lcFitTable();
}
function lcTurnMsg(V){ return innerWidth < 700 ? 'Your turn. Real, or make one up.' : `Your turn. ${V.q}: a real one, or make one up.`; }
// keep the answer cards clear of the dock, however tall the dock gets (wrapped message, phone keyboard, odd window sizes)
function lcFitTable(){ const t = el('lcTable'), d = el('lcDock'); if (!t || !d) return; t.style.bottom = '';
  const tr = t.getBoundingClientRect(), dr = d.getBoundingClientRect();
  if (!dr.height || tr.right <= dr.left || dr.right <= tr.left || tr.bottom <= dr.top - 8) return;
  const cb = (t.offsetParent || document.body).getBoundingClientRect(); t.style.bottom = Math.round(cb.bottom - dr.top + 8) + 'px'; }
addEventListener('resize', () => { if (typeof LC !== 'undefined' && LC.on && LC.V) lcRender(); });
function lcTimerLoop(){ const g = LC.g; const f = () => { if (g !== LC.g || !LC.on) return; const b = el('lcTime');
  if (b && LC.V){ const left = LC.V.busy ? LC.V.turnLeft : LC.V.turnLeft - (performance.now() - LC.V.recv); b.style.width = Math.max(0, Math.min(1, left / LC_TURN_MS)) * 100 + '%';
    const sec = Math.ceil(left / 1000); if (sec <= 5 && sec > 0 && sec !== LC.lastTick){ LC.lastTick = sec; lcSfx.tick(); } }
  requestAnimationFrame(f); }; requestAnimationFrame(f); }
function lcPlacePlates(){
  const cm = LC3.camMode, show = cm === 'table' || (cm && cm.seat !== undefined); el('lcPlates').classList.toggle('hide', !show);
  if (!LC.V) return;
  LC.V.players.forEach(p => { const s = lcSeat(p.id); if (s === 0) return; const e = el('lcp' + s), sc = lc3Screen(s, 1.78); if (!e || !sc) return;
    e.style.left = Math.max(70, Math.min(innerWidth - (innerWidth >= 700 ? 330 : 70), sc.x)) + 'px'; e.style.top = Math.max(innerWidth < 700 ? 190 : 150, sc.y) + 'px'; });
}
function lcPlatesLoop(){ const g = LC.g; const f = () => { if (g !== LC.g || !LC.on) return; lcPlacePlates(); requestAnimationFrame(f); }; requestAnimationFrame(f); }
