/* =====================================================================
   LAST CALL: a bluffing word game at a smoky bar (solo vs 3 bots)
   - The barkeep names a word. Players take turns saying words linked to it.
   - A real word is rated automatically: the less obvious, the more it's worth.
   - A made-up word lets you CLAIM a rarity. Nobody else can tell which is which.
   - Anyone can call LIAR on a word until its owner's next turn. Whoever is
     wrong pulls the revolver's trigger.
   - The revolver starts with 1 bullet in 6. Every fumble (off-topic word,
     running out of time) loads another, and so does surviving a pull.
   - Last one standing wins; otherwise the best score after 3 rounds.
   ===================================================================== */
const LC = { on: false, g: 0, words: [], players: [] };
const LC_TIERS = [
  { nm: 'HOUSE WINE', pts: 1, c: '#ff9fb2' }, { nm: 'TOP SHELF', pts: 2, c: '#ffb627' },
  { nm: 'VINTAGE', pts: 4, c: '#ff4d6d' }, { nm: 'PRIVATE RESERVE', pts: 8, c: '#ffe066' } ];
const LC_ROUNDS = 3, LC_CYCLES = 2, LC_TURN_MS = 30000, LC_LIAR_BONUS = 2;
const LC_STOP = new Set(('the a an and or but if then that this these those it its is are was were be been being have has had do does did will would can could ' +
  'should may might must you he she we they me him her us them my your his our their what which who whom whose when where why how all any each few more most other ' +
  'some such no nor not only own same so than too very just like also into onto from with without about over under again once here there out up down off get got ' +
  'go going make made say said one two thing things stuff lot really much many way yes yeah ok okay').split(' '));
const LC_CREW = [
  { name: 'VINNIE', color: '#ff5d8f', bluff: .22, bold: 1.1, skill: .5, look: { skin: 0xd9a07a, shirt: 0xd8d0c0, jacket: 0x2a2a3a, face: 'stache', hat: 'fedora', hatC: 0x3a2a1a } },
  { name: 'ROSA', color: '#ffb627', bluff: .18, bold: .9, skill: .7, look: { skin: 0xb07850, shirt: 0x9a2030, jacket: null, face: 'lips', hat: 'bob', hairC: 0x120a06 } },
  { name: 'DUTCH', color: '#7dfcff', bluff: .3, bold: 1.3, skill: .35, look: { skin: 0xe8b890, shirt: 0x3a5a3a, jacket: 0x5a3a1a, face: 'shades', hat: 'cap', hatC: 0x223355 } },
  { name: 'MAE', color: '#c79bff', bluff: .14, bold: .8, skill: .85, look: { skin: 0x8a5a3c, shirt: 0x2a6a6a, jacket: 0x3a1f4a, face: 'lips', hat: 'bob', hairC: 0x2a1408 } },
  { name: 'SAL', color: '#9dff7a', bluff: .26, bold: 1.2, skill: .45, look: { skin: 0xf0c8a0, shirt: 0x3a4a8a, jacket: 0x8a6a4a, face: 'stache', hat: 'none', hairC: 0x5a5a5a } },
  { name: 'GLORIA', color: '#ff8c4a', bluff: .2, bold: 1, skill: .6, look: { skin: 0xc68a62, shirt: 0x111111, jacket: 0x6a1a2a, face: 'lips', hat: 'fedora', hatC: 0x5a1020 } } ];
const LC_LINES = {
  call: ['LIAR!', "Hold it! That ain't a word.", 'I call bluff, pal.', 'Nice try. LIAR!', "Nobody's ever said that. Ever.", "Get outta here. That's made up."],
  defend: ['Look it up.', "It's real. I swear on my mother.", "You're gonna regret that.", '...Prove it.', 'Big mistake, friend.'],
  caught: ['Worth a shot.', 'Okay, okay. Fine.', '...I need a drink.', 'Ugh. Lady luck, where are ya?'],
  right: ['Told ya.', 'Read a book sometime.', 'Pick up the iron, friend.', 'Dictionary says hi.'],
  wrong: ['...Ah, nuts.', 'It SOUNDED fake!', 'Who even says that word?!', 'Me and my big mouth.'],
  gloat: ['Called it.', 'Nobody bluffs me.', 'Read you like a menu.'],
  live: ['...Ha. Still breathing.', 'Lady luck likes me.', 'Not tonight.', '*exhales*'],
  play: ['Easy one.', 'Write this down.', 'How about...', 'Hmm.', "Here's a good one."] };
const pick = a => a[Math.floor(Math.random() * a.length)];
const LC_ABORT = { abort: true };

/* ---------------- words ---------------- */
async function lcLoadData(){
  if (LC.zipf) return;
  const [v, z] = await Promise.all([fetch('data/vocab.txt').then(r => r.text()), fetch('data/zipf.txt').then(r => r.text())]);
  LC.zipf = new Map(); v.split('\n').forEach((w, i) => LC.zipf.set(w, (z.charCodeAt(i) - 48) / 5));
}
const lcZ = key => LC.zipf.get(key) ?? 0;
const lcTierOf = (rank, z) => { const u = Math.log10(rank) + (5 - z) * .6; return u < 2 ? 0 : u < 2.9 ? 1 : u < 3.9 ? 2 : 3; };
const lcValid = e => e && e.rank && !LC_STOP.has(e.key) && e.key.length >= 3 && (e.rank <= 700 || lcZ(e.key) < 3.2);
function lcCoreLike(k){ const ck = LC.W.core, stem = ck.endsWith('e') && ck.length > 3 ? ck.slice(0, -1) : ck;
  return k === ck || (k.startsWith(stem) && k.length - stem.length <= 4) || (ck.startsWith(k) && ck.length - k.length <= 2); }
// exact lookups only (no typo fixing: a bluff must stay a bluff)
function lcLookup(raw){
  const W = LC.W, s = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  const at = k => { k = DATA.aliases[k] ? norm(DATA.aliases[k]) : k; return W.byKey.get(k) || (DATA.vocab.has(k) ? { key: k, name: s, rank: null } : null); };
  let e = at(norm(s)); if (!e && s.includes(' ')) e = at(norm(s.split(' ').pop()));
  if (!e) return { kind: 'fake', key: norm(s), name: s };
  if (lcValid(e)) return { kind: 'real', key: e.key, name: e.name, tier: lcTierOf(e.rank, lcZ(e.key)) };
  return { kind: 'off', key: e.key, name: e.name || s };
}

/* ---------------- flow helpers ---------------- */
async function lcSleep(ms){ const g = LC.g; await new Promise(r => setTimeout(r, ms)); if (g !== LC.g || !LC.on) throw LC_ABORT; }
async function lcIdle(){ while (LC.busy) await lcSleep(120); }
async function lcThink(ms){ let left = ms; while (left > 0){ await lcSleep(100); if (!LC.busy) left -= 100; } }   // pauses during call-outs
const lcAlive = () => LC.players.filter(p => p.alive);
const lcMe = () => LC.players[0];
const el = id => document.getElementById(id);

/* ---------------- start / stop ---------------- */
async function lastCall(){
  if (typeof loveNote === 'function') await loveNote();
  if (window.RACE_ON) stopRace();
  lcEnsureDom();
  openOv(`<div class="logo"><h1 style="font-size:30px">LAST CALL</h1><div class="sub">A BLUFFING WORD GAME</div></div>
    <div class="steps">
      <div><b>1.</b><span>The barkeep names a word. Take turns saying words that go with it.</span></div>
      <div><b>2.</b><span>Real words are rated automatically: the less obvious, the more they're worth.</span></div>
      <div><b>3.</b><span>Make a word up and you <i class="hl">claim</i> its rarity. Nobody can tell.</span></div>
      <div><b>4.</b><span>Call <i class="hl" style="color:var(--pink)">LIAR</i> on anyone's word before their next turn. Whoever's wrong pulls the trigger.</span></div>
      <div><b>5.</b><span>One bullet in six to start. Off-topic words, running out of time and surviving a pull each load another.</span></div>
    </div>
    <div class="lctiers">${LC_TIERS.map(t => `<span style="color:${t.c}">${t.nm} <b>${t.pts}</b></span>`).join('')}</div>
    <button class="btn wide pink" id="bLcGo">TAKE A SEAT</button>
    <button class="btn ghost wide" id="bLcBack">◀ BACK</button>`);
  el('bLcBack').onclick = intro;
  el('bLcGo').onclick = async () => {
    el('bLcGo').disabled = true; el('bLcGo').textContent = 'POURING DRINKS…';
    lcaSetup();
    try { await Promise.all([lcLoadData(), lc3Init()]); } catch (e){ toast('COULD NOT LOAD'); return intro(); }
    if (!LC3.ok){ toast('LAST CALL NEEDS WEBGL'); return intro(); }
    closeOv(); lcNewGame();
  };
}
function lcNewGame(){
  LC.g++; LC.on = true; LC.busy = false; LC.words = []; LC.round = 0;
  const crew = [...LC_CREW].sort(() => Math.random() - .5).slice(0, 3);
  LC.players = [{ id: 'me', name: (store.get('orbit:name', '') || 'YOU').toUpperCase().slice(0, 10), seat: 0, bot: false, color: '#3ee6c4' },
    ...crew.map((c, i) => ({ ...c, id: 'bot' + i, seat: i + 1, bot: true }))];
  LC.players.forEach(p => Object.assign(p, { score: 0, bullets: 1, alive: true, caught: 0 }));
  document.body.classList.add('lcgame'); el('lc').style.display = 'block'; el('lc').classList.remove('dead'); LC.outShown = false;
  lc3Seat(LC.players); lc3Cam('table'); lc3Start(); lcaStart();
  lcRender(); lcPlatesLoop();
  lcRun().catch(e => { if (e !== LC_ABORT) console.error('[lastcall]', e); });
}
function lcExit(){
  LC.on = false; LC.g++; LC.busy = false; clearInterval(LC.timerIv);
  if (LC.turnDone) LC.turnDone('abort');
  lc3Stop(); lcaStop(); el('lc').style.display = 'none'; document.body.classList.remove('lcgame'); lcModal(null);
  goHome();
}

/* ---------------- the game ---------------- */
async function lcRun(){
  await lcSleep(700);
  for (LC.round = 1; LC.round <= LC_ROUNDS && lcAlive().length > 1; LC.round++){
    await lcNewPrompt();
    for (let c = 0; c < LC_CYCLES && lcAlive().length > 1; c++)
      for (const p of LC.players){
        if (!p.alive || lcAlive().length <= 1) continue;
        await lcIdle(); lcLockOwn(p); await lcTurn(p); await lcIdle();
      }
    if (lcAlive().length > 1) await lcRoundEnd();
  }
  await lcIdle(); lcEnd();
}
async function lcNewPrompt(){
  const used = LC.usedCores || (LC.usedCores = new Set()), pool = DATA.packs.all.cores.filter(c => !used.has(c));
  let core = pick(pool.length ? pool : DATA.packs.all.cores); used.add(core);
  LC.W = await loadWord(core); LC.used = new Set();
  LC.words.forEach(w => w.old = true);
  lcRender(); lc3Cam('keep');   // look over at the barkeep
  await lcSay('keep', LC.round === 1 ? `Evening, folks. First word of the night: ${LC.W.w.toUpperCase()}.` : `Round ${LC.round}. Next word: ${LC.W.w.toUpperCase()}.`);
  lcSfx.clink(); lc3Cam('table'); lcRender();
}
function lcLockOwn(p){
  LC.words.filter(w => w.owner === p && w.status === 'pending').forEach(w => { w.status = 'locked'; p.score += LC_TIERS[w.tier].pts; lcFloat(p, '+' + LC_TIERS[w.tier].pts, LC_TIERS[w.tier].c); });
  lcRender();
}
async function lcRoundEnd(){
  LC.lastCall = true; lcRender();
  await lcSay('keep', 'Last call on objections...', { hold: 300 });
  await lcThink(5000);
  LC.lastCall = false;
  LC.players.forEach(p => p.alive && lcLockOwn(p));
  await lcSleep(600);
}

/* ---------------- turns ---------------- */
async function lcTurn(p){
  LC.cur = p; lcRender(); lcSfx.turn();
  if (p.bot){ lc3Cam({ seat: p.seat }); LC.players.forEach(o => o.bot && o !== p && lc3Look(o.seat, p.seat)); await lcThink(1800 + Math.random() * 2600); await lcIdle(); await lcBotPlay(p); }
  else { lc3Cam('table'); LC.players.forEach(o => o.bot && lc3Look(o.seat, 0)); await lcHumanTurn(); }
  LC.cur = null; lcRender();
}
function lcHumanTurn(){
  return new Promise(res => {
    LC.turnLeft = LC_TURN_MS; let last = performance.now();
    LC.turnDone = r => { clearInterval(LC.timerIv); LC.turnDone = null; LC.myTurn = false; lcRender(); res(r); };
    LC.myTurn = true; lcRender();
    setTimeout(() => { const i = el('lcIn'); i && i.focus(); }, 50);
    LC.timerIv = setInterval(() => {
      const now = performance.now(), dt = now - last; last = now;
      if (!LC.busy) LC.turnLeft -= dt;   // call-outs pause the clock; the tier picker doesn't
      const b = el('lcTime'); if (b) b.style.width = Math.max(0, LC.turnLeft / LC_TURN_MS * 100) + '%';
      if (LC.turnLeft <= 5000 && Math.floor(LC.turnLeft / 1000) !== LC.lastTick){ LC.lastTick = Math.floor(LC.turnLeft / 1000); lcSfx.tick(); }
      if (LC.turnLeft <= 0){ lcModal(null); LC.picking = false; LC.turnDone('timeout'); lcFumble(lcMe(), 'Too slow, pal. Load one.'); }
    }, 100);
  });
}
function lcSubmit(){
  if (!LC.myTurn || LC.busy || LC.picking) return;
  const i = el('lcIn'), raw = i.value.trim(); if (!raw) return;
  if (!/^[a-zA-ZÀ-ɏ][a-zA-ZÀ-ɏ '\-]{0,23}$/.test(raw)) return lcNope('Letters only.');
  const k = norm(raw); if (!k) return lcNope('Letters only.');
  if (lcCoreLike(k)) return lcNope("That's the barkeep's word. Say something else.");
  const r = lcLookup(raw);
  if (LC.used.has(r.key)) return lcNope(`${cap(r.name)} was already said.`);
  i.value = '';
  if (r.kind === 'real'){ LC.turnDone('played'); lcPlay(lcMe(), r.name, r.key, true, r.tier); }
  else if (r.kind === 'off'){ LC.turnDone('off'); lcFumble(lcMe(), `${cap(r.name)}? Nothing to do with ${LC.W.w}. Load one.`, r.name); }
  else lcPicker(r);
}
function lcPicker(r){
  LC.picking = true;
  lcModal(`<div class="sec">NOT IN THE DICTIONARY</div>
    <div class="lcbig">${esc(r.name.toUpperCase())}</div>
    <div class="mute center" style="margin-bottom:10px">Bluff it. Which rarity will you claim?</div>
    ${LC_TIERS.map((t, i) => `<button class="btn wide lctb" data-t="${i}" style="--tc:${t.c}">${t.nm}<span>${t.pts} PT${t.pts > 1 ? 'S' : ''}</span></button>`).join('')}
    <button class="btn ghost wide" id="lcTake">TAKE IT BACK</button>`);
  document.querySelectorAll('.lctb').forEach(b => b.onclick = () => { if (!LC.myTurn) return; LC.picking = false; lcModal(null); LC.turnDone('played'); lcPlay(lcMe(), r.name, r.key, false, +b.dataset.t); });
  el('lcTake').onclick = () => { LC.picking = false; lcModal(null); const i = el('lcIn'); if (i){ i.value = r.name; i.focus(); i.select(); } };
}
function lcPlay(p, name, key, real, tier){
  const w = { id: Math.random().toString(36).slice(2), owner: p, name, key, real, tier, status: 'pending', round: LC.round };
  LC.words.push(w); LC.used.add(key); lcSfx.clink(); lcRender();
  if (p.bot) lcSay(p.seat, `${Math.random() < .3 ? pick(LC_LINES.play) + ' ' : ''}${cap(name)}.`, { hold: 500, quick: true });
  else lcToast(real ? `REAL WORD · ${LC_TIERS[tier].nm}` : `BLUFF · CLAIMED ${LC_TIERS[tier].nm}`, LC_TIERS[tier].c);
  LC.players.forEach(b => b.bot && b.alive && b !== p && lcBotConsider(b, w));
}
async function lcFumble(p, line, word){
  p.bullets = Math.min(6, p.bullets + 1); lcSfx.err(); lcRender();
  if (word) lcFloat(p, 'OFF TOPIC', '#9a93d6'); else lcFloat(p, 'TIME!', '#9a93d6');
  await lcSay('keep', line.replace('pal', p.bot ? p.name[0] + p.name.slice(1).toLowerCase() : 'pal'), { hold: 500 });
}

/* ---------------- bots ---------------- */
async function lcBotPlay(p){
  if (Math.random() < .05){   // fumble: a real word that's off topic
    const off = pick(['telephone', 'umbrella', 'tax', 'carpet', 'algebra', 'stapler', 'lawnmower', 'spreadsheet'].filter(w => !LC.W.byKey.has(w) || !lcValid(LC.W.byKey.get(w))));
    await lcSay(p.seat, `Uh... ${cap(off)}?`, { hold: 400, quick: true }); return lcFumble(p, `${cap(off)}? Off topic. Load one.`, off);
  }
  const cands = LC.W.entries.filter(e => lcValid(e) && !LC.used.has(e.key) && lcZ(e.key) >= 2.6 && !lcCoreLike(e.key));
  const behind = p.score < Math.max(...lcAlive().map(o => o.score)) - 4;
  if (!cands.length || Math.random() < p.bluff * (behind ? 1.5 : 1)){
    const f = lcFake(); if (f){ const t = Math.random() < .55 ? 3 : Math.random() < .75 ? 2 : 1; return lcPlay(p, f, norm(f), false, t); }
  }
  const s = p.skill, wts = [1 - s * .6, 1, .6 + s, .15 + s * .7];
  let tier = 0, r = Math.random() * wts.reduce((a, b) => a + b); while (r > wts[tier]) r -= wts[tier++];
  let pool = cands.filter(e => lcTierOf(e.rank, lcZ(e.key)) === tier).slice(0, 60);
  if (!pool.length) pool = cands.slice(0, 80);
  const e = pick(pool); lcPlay(p, e.name, e.key, true, lcTierOf(e.rank, lcZ(e.key)));
}
function lcFake(){
  // blend two on-topic words at vowel boundaries ("phoenix" + "dragon" -> "phoeragon"), keep it pronounceable
  const src = LC.W.entries.slice(0, 600).filter(e => /^[a-z]{4,9}$/.test(e.key) && lcValid(e)), V = /[aeiouy]/;
  for (let i = 0; i < 60 && src.length > 1; i++){
    const a = pick(src).key, b = pick(src).key; if (a === b) continue;
    let ca = -1; for (let j = Math.ceil(a.length * .45); j < a.length - 1; j++) if (V.test(a[j - 1]) && !V.test(a[j])){ ca = j + 1; break; }
    let cb = -1; for (let j = Math.floor(b.length * .3); j < b.length - 1; j++) if (V.test(b[j])){ cb = j; break; }
    let w = ca > 0 && cb > 0 ? a.slice(0, ca) + b.slice(cb) : a + pick(['ite', 'ella', 'ium', 'ard', 'ling', 'oni', 'ette']);
    if (Math.random() < .2) w = a.replace(/[aeiouy]$/, '') + pick(['ite', 'ella', 'ium', 'ling', 'oni', 'ette', 'ster']);
    if (w.length < 5 || w.length > 12 || /(.)\1\1/.test(w) || /[^aeiouy]{3}/.test(w) || /[aeiouy]{3}/.test(w)) continue;
    if (DATA.vocab.has(norm(w)) || LC.used.has(norm(w)) || w.startsWith(b) || w === a) continue;
    return w;
  }
  return null;
}
function lcBotConsider(b, w){
  const o = w.owner, z = w.real ? lcZ(w.key) : 0;
  if (w.real && z >= 3 && Math.random() < .92) return;                     // they know that word
  let p = [.03, .1, .26, .45][w.tier] * b.bold * (1 + .45 * o.caught) * Math.max(.25, 1 - .14 * (b.bullets - 1));
  if (!w.real && (/[^aeiouy]{4}/.test(w.key) || w.key.length > 10)) p += .15;
  if (Math.random() > p) return;
  const g = LC.g; let tries = 0;
  const go = () => { if (g !== LC.g || !LC.on || !b.alive || w.status !== 'pending' || w.called) return;
    if (LC.busy){ if (++tries < 4) setTimeout(go, 1500 + Math.random() * 1500); return; } lcCall(b, w); };
  setTimeout(go, 1600 + Math.random() * 4200);
}

/* ---------------- call-outs ---------------- */
async function lcCall(caller, w){
  if (LC.busy || w.status !== 'pending' || w.called || !caller.alive || !w.owner.alive) return;
  w.called = true; LC.busy = true; lcRender();
  try { await lcResolve(caller, w); } catch (e){ if (e !== LC_ABORT) console.error(e); else return; }
  LC.busy = false; lcRender();
  if (!lcMe().alive && !LC.outShown){ LC.outShown = true; lcModal(`<div class="lcbig" style="color:var(--pink)">YOU'RE OUT</div><div class="mute center">The night's over for you. Stick around to see who wins?</div>
    <button class="btn wide" id="lcWatch">KEEP WATCHING</button><button class="btn ghost wide" id="lcLeave">BACK TO MENU</button>`);
    el('lcWatch').onclick = () => lcModal(null); el('lcLeave').onclick = lcExit; }
}
async function lcResolve(caller, w){
  const o = w.owner, seatOf = p => p.seat;
  lcaTension(true); lcSfx.stinger(); lcBurst(caller);
  if (caller.bot){ lc3Point(caller.seat, o.seat); lc3Cam({ close: caller.seat }); } else lc3Cam(o.bot ? { close: o.seat } : 'table');
  LC.players.forEach(p => p.bot && p !== caller && lc3Look(p.seat, o.seat));
  await lcSleep(1100);
  await lcSay(caller.bot ? caller.seat : 'me', caller.bot ? `${pick(LC_LINES.call)} "${cap(w.name)}"?` : `LIAR! "${cap(w.name)}"?`);
  lc3Mode(caller.seat, 'idle');
  if (o.bot){ lc3Cam({ close: o.seat }); lc3Mode(o.seat, 'nervous'); await lcSay(o.seat, pick(LC_LINES.defend)); }
  else { lc3Cam('self'); await lcSleep(500); }
  // the verdict
  lcVerdict(null, w); await lcSleep(1300);
  lcVerdict(w.real, w); lcSfx.stamp(w.real); await lcSleep(1300); lcVerdict(undefined);
  let loser;
  if (!w.real){ w.status = 'busted'; o.caught++; caller.score += LC_LIAR_BONUS; loser = o; lcFloat(caller, '+' + LC_LIAR_BONUS, '#3ee6c4'); lcRender();
    if (caller.bot){ lc3Mode(caller.seat, 'gloat'); await lcSay(caller.seat, pick(LC_LINES.gloat), { hold: 400 }); }
    if (o.bot) await lcSay(o.seat, pick(LC_LINES.caught), { hold: 400 }); }
  else { w.status = 'locked'; o.score += LC_TIERS[w.tier].pts; loser = caller; lcFloat(o, '+' + LC_TIERS[w.tier].pts, LC_TIERS[w.tier].c); lcRender();
    if (o.bot){ lc3Mode(o.seat, 'gloat'); await lcSay(o.seat, pick(LC_LINES.right), { hold: 400 }); }
    if (caller.bot) await lcSay(caller.seat, pick(LC_LINES.wrong), { hold: 400 }); }
  LC.players.forEach(p => p.bot && p.alive && lc3Mode(p.seat, 'idle'));
  await lcPull(loser);
  lcaTension(false); lc3Cam('table');
}
async function lcPull(p){
  const odds = p.bullets;
  lcPullText(`${p.bot ? p.name : 'YOU'}`, `${odds} IN 6`);
  LC.players.forEach(q => q.bot && q !== p && q.alive && lc3Look(q.seat, p.seat));
  if (p.bot){ lc3GunTo(p.seat); lc3Mode(p.seat, 'gun'); lc3Cam({ close: p.seat }); }
  else { lc3GunTo(0); lc3Cam('self'); }
  lc3Spin(); lcSfx.spin(); await lcSleep(1500); lcSfx.cock();
  if (!p.bot && LC.on){   // you pull it yourself
    await new Promise(res => { lcPullText('YOU', `${odds} IN 6`, true); const t = setTimeout(res, 8000); el('lcPullBtn').onclick = () => { clearTimeout(t); res(); }; });
  } else await lcSleep(1600);
  lcPullText(null);
  const dead = Math.random() < p.bullets / 6;
  if (dead){
    lcSfx.bang(); lc3Bang(); lcBang(true); p.alive = false; lc3GunHome(); if (p.bot) lc3Mode(p.seat, 'slump');
    LC.words.filter(w => w.owner === p && w.status === 'pending').forEach(w => w.status = 'void');
    if (!p.bot) el('lc').classList.add('dead');
    lcRender(); await lcSleep(1700); lcBang(false);
    lc3Cam('keep');
    await lcSay('keep', p.bot ? `...And that's last call for ${p.name[0] + p.name.slice(1).toLowerCase()}.` : '...And that\'s last call for you, friend.');
  } else {
    lcSfx.click(); lcBang(false, true); p.bullets = Math.min(6, p.bullets + 1); lcRender();
    await lcSleep(900); lc3GunHome(); if (p.bot){ lc3Mode(p.seat, 'idle'); await lcSay(p.seat, pick(LC_LINES.live), { hold: 400 }); }
  }
}

/* ---------------- end ---------------- */
function lcEnd(){
  if (!LC.on) return;
  const alive = lcAlive(), ranked = [...LC.players].sort((a, b) => (b.alive - a.alive) || (b.score - a.score) || (a.bullets - b.bullets));
  const win = alive.length === 1 ? alive[0] : ranked[0], me = lcMe();
  lc3Cam(win.bot ? { close: win.seat } : 'table'); if (win.bot) lc3Mode(win.seat, 'gloat');
  (win === me ? lcSfx.stamp(true) : lcSfx.err());
  lcModal(`<div class="sec">CLOSING TIME</div>
    <div class="lcbig" style="color:${win.color}">${win === me ? 'YOU WIN' : esc(win.name) + ' WINS'}</div>
    <div class="mute center">${alive.length === 1 ? 'Last one standing.' : 'Best score at closing time.'}</div>
    <div class="lcrank">${ranked.map((p, i) => `<div style="color:${p.color}${p.alive ? '' : ';opacity:.5'}"><span>${i + 1}. ${esc(p.name)}${p.alive ? '' : ' · OUT'}</span><span>${p.score} PTS${p.caught ? ` · LIED ${p.caught}×` : ''}</span></div>`).join('')}</div>
    <button class="btn wide pink" id="lcAgain">ANOTHER ROUND</button><button class="btn ghost wide" id="lcMenu">BACK TO MENU</button>`);
  el('lcAgain').onclick = () => { lcModal(null); lcNewGame(); }; el('lcMenu').onclick = lcExit;
}

/* ---------------- interface ---------------- */
function lcEnsureDom(){
  if (el('lc')) return;
  const d = document.createElement('div'); d.id = 'lc';
  d.innerHTML = `<canvas id="lc3d"></canvas>
    <div id="lcTop"><button class="icon" id="lcBack" title="Leave the bar">◀</button>
      <div id="lcPrompt"></div><button class="icon" id="lcMute" title="Sound"></button></div>
    <div id="lcPlates"></div><div id="lcFloats"></div>
    <div id="lcTable"></div>
    <div id="lcDlg"><span class="nm"></span><div class="tx"></div></div>
    <div id="lcDock"></div>
    <div id="lcVerdict"></div><div id="lcPull"></div><div id="lcBang"></div>
    <div id="lcBurst"></div><div id="lcToast"></div>
    <div id="lcModal"><div class="card"></div></div>`;
  document.body.appendChild(d);
  el('lcBack').onclick = () => { if (confirmLeave()) lcExit(); };
  el('lcMute').onclick = () => { muted = !muted; store.set('orbit:mute', muted); lcMuteIcon(); };
  el('lcDlg').onclick = () => LC.skip && LC.skip();
  lcMuteIcon();
}
function confirmLeave(){ return !LC.on || !lcMe().alive || LC.round > LC_ROUNDS || window.confirm('Leave the table? This game will end.'); }
function lcMuteIcon(){ const b = el('lcMute'); if (b) b.textContent = muted ? '✕' : '♪'; }
function lcModal(html){ const m = el('lcModal'); if (!m) return; if (!html){ m.classList.remove('on'); return; } m.querySelector('.card').innerHTML = html; m.classList.add('on'); }
function lcNope(msg){ lcSfx.err(); const s = el('lcMsg'); if (s){ s.textContent = msg; s.classList.remove('shake'); void s.offsetWidth; s.classList.add('shake'); } const i = el('lcIn'); i && i.select(); }
function lcToast(t, c){ const e = el('lcToast'); e.textContent = t; e.style.color = c || ''; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }
function lcFloat(p, txt, c){ const pos = p.seat === 0 ? { x: 120, y: innerHeight - 150 } : lc3Screen(p.seat, 1.75); if (!pos) return;
  const f = document.createElement('div'); f.className = 'lcfloat'; f.textContent = txt; f.style.color = c; f.style.left = pos.x + 'px'; f.style.top = pos.y + 'px'; el('lcFloats').appendChild(f); setTimeout(() => f.remove(), 1400); }
function lcBurst(caller){ const b = el('lcBurst'); b.innerHTML = `<div class="burst" style="--bc:${caller.color}"><svg viewBox="0 0 400 220"><polygon points="20,110 70,85 40,40 110,62 125,10 175,52 215,8 240,55 300,20 300,70 380,55 335,105 392,140 320,150 345,205 270,170 230,215 200,168 140,212 130,165 60,190 85,140" /></svg><span>LIAR!</span></div>`;
  b.classList.remove('on'); void b.offsetWidth; b.classList.add('on'); document.getElementById('lc').classList.add('shake'); setTimeout(() => document.getElementById('lc').classList.remove('shake'), 500); setTimeout(() => b.classList.remove('on'), 1150); }
function lcVerdict(real, w){ const v = el('lcVerdict');
  if (real === undefined){ v.classList.remove('on'); return; }
  v.innerHTML = real === null ? `<div class="vw">"${esc(w.name.toUpperCase())}"</div><div class="vs mute">THE DICTIONARY SAYS…</div>`
    : `<div class="vw">"${esc(w.name.toUpperCase())}"</div><div class="stamp ${real ? 'ok' : 'no'}">${real ? 'REAL WORD' : 'NOT A WORD'}</div>`;
  v.classList.add('on'); }
function lcPullText(who, odds, btn){ const e = el('lcPull'); if (!who){ e.classList.remove('on'); return; }
  e.innerHTML = `<div class="who">${esc(who)} ${who === 'YOU' ? 'PULL' : 'PULLS'} THE TRIGGER</div><div class="odds">${odds}</div>${btn ? '<button class="btn pink" id="lcPullBtn">PULL THE TRIGGER</button>' : ''}`; e.classList.add('on'); }
function lcBang(on, click){ const b = el('lcBang'); if (!on && !click){ b.classList.remove('on'); return; } b.textContent = on ? 'BANG' : '*click*'; b.className = on ? 'on bang' : 'on click'; if (click) setTimeout(() => b.classList.remove('on'), 1100); }
// dialogue box: typewriter text with blips; resolves when done (click skips)
function lcSay(who, text, o = {}){
  const g = LC.g, p = who === 'me' ? lcMe() : who === 'keep' ? null : LC.players.find(q => q.seat === who);
  const name = who === 'keep' ? 'BARKEEP' : p ? p.name : '';
  const box = el('lcDlg'), tx = box.querySelector('.tx');
  box.querySelector('.nm').textContent = name; box.querySelector('.nm').style.background = who === 'keep' ? '#c47a00' : p ? p.color : '#888';
  box.classList.add('on'); tx.textContent = '';
  const pitch = who === 'keep' ? 330 : 420 + (p ? p.seat * 70 : 0);
  if (who !== 'me') lc3Talk(who, text.length * 30 + 200);
  return new Promise((res, rej) => {
    let i = 0, done = false;
    const finish = () => { if (done) return; done = true; clearInterval(iv); tx.textContent = text; LC.skip = () => { clearTimeout(ht); end(); };
      const ht = setTimeout(end, (o.hold ?? 700) + text.length * (o.quick ? 8 : 18)); };
    const end = () => { LC.skip = null; if (LC.sayEnd === end) box.classList.remove('on'); if (g !== LC.g) return rej(LC_ABORT); res(); };
    LC.sayEnd = end; LC.skip = finish;
    const iv = setInterval(() => { if (g !== LC.g){ clearInterval(iv); return rej(LC_ABORT); } i++; tx.textContent = text.slice(0, i); if (i % 2 && text[i - 1] !== ' ') lcSfx.blip(pitch); if (i >= text.length) finish(); }, o.quick ? 22 : 30);
  });
}
const lcRev = n => `<span class="rev" title="${n} bullet${n > 1 ? 's' : ''} in 6">${[0, 1, 2, 3, 4, 5].map(i => `<i class="${i < n ? 'b' : ''}"></i>`).join('')}</span>`;
function lcRender(){
  if (!el('lc')) return;
  const W = LC.W, me = lcMe();
  el('lcPrompt').innerHTML = W ? `<small>ROUND ${Math.min(LC.round, LC_ROUNDS)}/${LC_ROUNDS} · WORDS THAT GO WITH</small><b>${esc(W.w.toUpperCase())}</b>` : '<small>LAST CALL</small><b>…</b>';
  // plates
  el('lcPlates').innerHTML = LC.players.map(p => `<div class="lcp${p === LC.cur ? ' cur' : ''}${p.alive ? '' : ' out'}${p.seat === 0 ? ' me' : ''}" id="lcp${p.seat}" style="--pc:${p.color}">
    <div class="pn">${esc(p.name)}${p.alive ? '' : ' · OUT'}</div><div class="ps">${p.score} PTS ${lcRev(p.bullets)}</div>${p.caught ? `<div class="plie">LIED ${p.caught}×</div>` : ''}</div>`).join('');
  lcPlacePlates();
  // words this round, newest first
  const ws = LC.words.filter(w => w.round === LC.round).slice().reverse();
  el('lcTable').innerHTML = (LC.lastCall ? '<div class="lcl">LAST CALL ON OBJECTIONS</div>' : '') + (ws.length ? ws.map(w => {
    const t = LC_TIERS[w.tier], mine = w.owner === me;
    const canCall = w.status === 'pending' && !mine && me.alive && !LC.busy && !w.called && w.owner.alive;
    const st = w.status === 'pending' ? (canCall ? `<button class="liar" data-w="${w.id}">LIAR!</button>` : `<span class="pend">${w.called ? 'CALLED' : mine ? (w.real ? 'REAL' : 'BLUFF') : '…'}</span>`)
      : w.status === 'locked' ? `<span class="ok">+${t.pts}</span>` : w.status === 'busted' ? '<span class="no">BLUFF</span>' : '<span class="pend">—</span>';
    return `<div class="lcw ${w.status}" style="--oc:${w.owner.color}"><div class="who">${esc(w.owner.name)}</div><div class="wd">${esc(w.name.toUpperCase())}</div><div class="tr" style="color:${t.c}">${t.nm}</div>${st}</div>`;
  }).join('') : '<div class="lcw empty">No words yet this round.</div>');
  document.querySelectorAll('#lcTable .liar').forEach(b => b.onclick = () => { const w = LC.words.find(x => x.id === b.dataset.w); if (w) lcCall(me, w); });
  // dock
  const dock = el('lcDock');
  if (LC.myTurn && me.alive){
    if (!el('lcIn')){ dock.innerHTML = `<div id="lcMsg" class="lcmsg">Your turn. Say a word that goes with ${esc(W.w.toUpperCase())}, or make one up.</div>
      <div class="row"><input id="lcIn" type="text" maxlength="24" placeholder="say a word…" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go"><button class="btn" id="lcGo">SAY IT</button></div><div class="tbar"><i id="lcTime"></i></div>`;
      el('lcIn').onkeydown = e => { if (e.key === 'Enter') lcSubmit(); }; el('lcGo').onclick = lcSubmit; }
  } else dock.innerHTML = `<div class="lcmsg">${!me.alive ? "You're out. Watching the table." : LC.busy ? 'Call-out in progress…' : LC.cur ? `${esc(LC.cur.name)} is thinking…` : LC.lastCall ? 'Any objections? Call LIAR now or never.' : ''}</div>`;
}
function lcPlacePlates(){
  const cm = LC3.camMode, show = cm === 'table' || (cm && cm.seat !== undefined); el('lcPlates').classList.toggle('hide', !show);
  LC.players.forEach(p => { if (p.seat === 0) return; const e = el('lcp' + p.seat), s = lc3Screen(p.seat, 1.78); if (!e || !s) return;
    e.style.left = Math.max(70, Math.min(innerWidth - 70, s.x)) + 'px'; e.style.top = Math.max(innerWidth < 700 ? 190 : 150, s.y) + 'px'; });
}
function lcPlatesLoop(){ const g = LC.g; const f = () => { if (g !== LC.g || !LC.on) return; lcPlacePlates(); requestAnimationFrame(f); }; requestAnimationFrame(f); }
