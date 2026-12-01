/* =====================================================================
   CUSTOMIZE: the screen where you make your car, boat, planets and avatar (look.js holds the data).
   Live preview on top: your car / boat on a turntable (three.js, the same models the race uses),
   your planets in orbit with your trail and impact (the same 2D drawing as the game), your avatar
   as it sits at the Last Call table plus its pixel portrait. Every change saves straight away.
   The preview only runs while this screen is open, and everything it made is freed when you leave.
   ===================================================================== */
const CZ = { tab: 'car', prev: null, raf: 0, busy: false, pick: null, back: null, unl: false };
const CZ_TABS = [['car', 'CAR'], ['boat', 'BOAT'], ['planet', 'PLANET'], ['av', 'AVATAR']];
const CZ_NOTE = {
  car: 'Your car in every road race, solo and party. Other players see it too.',
  boat: 'Your boat in every water race, solo and party. Other players see it too.',
  planet: 'Your planets keep their closeness colours (red = core … blue = far), so you can always read them. Your look shows in the surface, the rings on #2 and #3, the launch trail and the landing. In party games, everyone sees your planets in your party colour and style.',
  av: 'You at the Last Call table (the others see you in your seat), and your picture in party lobbies and results.',
};
// fields that only matter with another choice
const CZ_SHOW = { 'car.num': L => L.car.livery === 'number', 'boat.num': L => L.boat.livery === 'number', 'boat.flagC': L => L.boat.flag !== 'none',
  'av.hatC': L => !['none', 'crown', 'halo', 'tophat'].includes(L.av.hat) || L.av.hat === 'tophat', 'av.outerC': L => L.av.outer !== 'none', 'av.accC': L => ['bowtie', 'tie', 'scarf', 'earring'].includes(L.av.acc) || L.av.eyes === 'visor' || L.av.marks === 'paint',
  'planet.ringC': L => L.planet.ring !== 'ice' };
const czEsc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function customize(tab, back){
  CZ.tab = tab || CZ.tab || 'car'; CZ.back = back || null; CZ.pick = null; CZ.unl = false;
  LOOK.sset('orbit:czNew', false);
  openOv(`
    <div class="center"><span class="tag">CUSTOMIZE</span></div>
    <div class="tabs cztabs">${CZ_TABS.map(([k, n]) => `<button data-t="${k}" class="${k === CZ.tab ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div class="czwrap">
      <div class="czprev" id="czPrev"><canvas id="czCv"></canvas><img id="czPort" class="czport" alt=""><div class="czload" id="czLoad">LOADING…</div>
        <div class="czpb"><button class="icon" id="czRand" title="Random look" aria-label="Random look">⚄</button><button class="icon" id="czReset" title="Reset this tab" aria-label="Reset">↺</button></div></div>
      <div class="czside"><p class="czhint" id="czHint"></p><div id="czCtl"></div></div>
    </div>
    <div id="czUnl"></div>
    <button class="btn alt wide" id="czDone" style="margin-top:12px">DONE</button>`, () => czClose());
  card.classList.add('cz');
  card.querySelectorAll('.cztabs button').forEach(b => b.onclick = () => { if (b.dataset.t === CZ.tab) return; CZ.tab = b.dataset.t; CZ.pick = null;
    card.querySelectorAll('.cztabs button').forEach(x => x.classList.toggle('on', x === b)); typeof tone === 'function' && tone(520, .04, 'square', .025); czRender(); czPreview(); });
  $('#czDone').onclick = () => czClose();
  $('#czRand').onclick = () => { const L = LOOK.get(); L[CZ.tab] = LOOK.randomPart(CZ.tab); if (CZ.tab === 'planet') L.planet.color = L.planet.color || 'auto'; LOOK.save(L); typeof tone === 'function' && tone(660, .06, 'square', .03); czRender(); czUpdate(); };
  $('#czReset').onclick = () => { const L = LOOK.get(); L[CZ.tab] = { ...LOOK.DEF[CZ.tab], set: false }; LOOK.save(L); czRender(); czUpdate(); };
  czRender(); czPreview();
}
function czClose(){
  czStop();
  card.classList.remove('cz');
  const b = CZ.back; CZ.back = null;
  if (typeof czAfter === 'function') czAfter();
  if (typeof b === 'function') b(); else intro();
}
// ---------------- controls ----------------
function czRender(){
  const box = $('#czCtl'); if (!box) return;
  const L = LOOK.get(), sec = CZ.tab, C = LOOK.CAT[sec], cnt = LOOK.counts();
  $('#czHint').textContent = CZ_NOTE[sec];
  box.innerHTML = Object.entries(C).map(([k, f]) => {
    if (CZ_SHOW[sec + '.' + k] && !CZ_SHOW[sec + '.' + k](L)) return '';
    const v = L[sec][k];
    if (f.t === 'opt') return `<div class="czf"><div class="sec">${f.nm}</div><div class="czopts">${f.o.map(o => { const open = LOOK.isOpen(o.need), N = o.need && LOOK.NEED[o.need];
        return `<button class="czo ${o.id === v ? 'on' : ''} ${open ? '' : 'lock'} ${o.need && open ? 'spec' : ''}" data-k="${k}" data-v="${o.id}" ${N ? `data-tip="${czEsc(N.t)}${open ? ' · unlocked' : ` · ${Math.min(cnt[N.m], N.n)}/${N.n}`}"` : ''}>${open ? '' : '🔒 '}${o.nm}</button>`; }).join('')}</div></div>`;
    if (f.t === 'col'){ const sw = f.sw || LOOK.SWATCH, cur = v === 'auto' ? null : v;
      return `<div class="czf"><div class="sec">${f.nm}${cur ? `<i class="czcur" style="background:${cur}"></i>` : ''}</div><div class="czsw">
        ${f.auto ? `<button class="czo czauto ${v === 'auto' ? 'on' : ''}" data-k="${k}" data-v="auto">${f.auto}</button>` : ''}
        ${sw.map(c => `<button class="czc ${c === cur ? 'on' : ''}" data-k="${k}" data-v="${c}" style="--c:${c}" aria-label="${c}"></button>`).join('')}
        <button class="czc czplus ${cur && !sw.includes(cur) ? 'on' : ''}" data-k="${k}" data-pick="1" style="--c:${cur && !sw.includes(cur) ? cur : 'transparent'}" aria-label="Any colour">+</button></div>
        ${CZ.pick === k ? czPicker(k, cur || '#3ee6c4') : ''}</div>`; }
    if (f.t === 'num') return `<div class="czf"><div class="sec">${f.nm}</div><div class="czrow"><button class="czo" data-num="-1" data-k="${k}">−</button><b class="cznum">${v}</b><button class="czo" data-num="1" data-k="${k}">+</button></div></div>`;
    if (f.t === 'txt') return `<div class="czf"><div class="sec">${f.nm}</div><input type="text" class="czin" data-k="${k}" maxlength="${f.max}" placeholder="${czEsc(f.ph || '')}" value="${czEsc(v)}" autocomplete="off" spellcheck="false"></div>`;
    return '';
  }).join('');
  // wire it up
  box.querySelectorAll('.czo[data-v],.czc[data-v]').forEach(b => b.onclick = () => {
    if (b.classList.contains('lock')){ czLocked(b); return; }
    czSet(b.dataset.k, b.dataset.v); });
  box.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { CZ.pick = CZ.pick === b.dataset.k ? null : b.dataset.k; czRender(); });
  box.querySelectorAll('[data-num]').forEach(b => b.onclick = () => { const f = LOOK.CAT[CZ.tab][b.dataset.k], L2 = LOOK.get(); let n = (+L2[CZ.tab][b.dataset.k] || 0) + (+b.dataset.num);
    if (n > f.max) n = f.min; if (n < f.min) n = f.max; czSet(b.dataset.k, n); });
  box.querySelectorAll('.czin').forEach(i => { i.oninput = () => { const v = LOOK.cleanTxt(i.value, +i.maxLength); czSet(i.dataset.k, v, true); };
    i.onkeydown = e => e.stopPropagation(); });
  box.querySelectorAll('.czhs input[type=range]').forEach(r => r.oninput = () => czPickerInput(r.closest('.czhs')));
  box.querySelectorAll('.czhexin').forEach(i => { i.oninput = () => { if (LOOK.normHex(i.value) && i.value.replace('#', '').length === 6) czPickerInput(i.closest('.czhs'), true); }; i.onkeydown = e => e.stopPropagation(); });
  czUnlocks();
}
function czLocked(b){
  const f = LOOK.CAT[CZ.tab][b.dataset.k], o = f.o.find(x => x.id === b.dataset.v), N = LOOK.NEED[o.need], have = Math.min(LOOK.counts()[N.m], N.n);
  const h = $('#czHint'); h.innerHTML = `🔒 <b>${czEsc(o.nm)}</b>: ${czEsc(N.t)} to unlock <span class="mute">(${have}/${N.n})</span>`; h.classList.add('lockmsg');
  clearTimeout(czLocked.t); czLocked.t = setTimeout(() => { h.classList.remove('lockmsg'); h.textContent = CZ_NOTE[CZ.tab]; }, 3200);
  typeof tone === 'function' && tone(220, .08, 'square', .03);
}
function czSet(k, v, quiet){
  const L = LOOK.get(), part = { ...L[CZ.tab], [k]: v, set: true };
  if (CZ.tab === 'car' && k === 'livery' && v === 'number' && !L.car.num) part.num = 7;
  L[CZ.tab] = part; LOOK.save(L);
  if (!quiet){ typeof tone === 'function' && tone(700 + Math.random() * 200, .04, 'square', .025); czRender(); }
  czUpdate();
}
// the custom colour picker: hue, saturation, lightness sliders with live gradients
function czPicker(k, hex){
  const [h, s, l] = LOOK.hex2hsl(hex);
  return `<div class="czhs" data-k="${k}">
    <label>HUE<input type="range" min="0" max="359" value="${Math.round(h)}" data-c="h"></label>
    <label>COLOUR<input type="range" min="0" max="100" value="${Math.round(s * 100)}" data-c="s"></label>
    <label>LIGHT<input type="range" min="4" max="96" value="${Math.round(l * 100)}" data-c="l"></label>
    <div class="czhex"><i style="background:${hex}"></i><input type="text" class="czhexin" maxlength="7" value="${hex}" spellcheck="false" autocomplete="off"></div></div>`;
}
function czPickerInput(box, fromHex){
  const k = box.dataset.k, r = q => box.querySelector(`[data-c="${q}"]`);
  let hex;
  if (fromHex){ hex = LOOK.normHex(box.querySelector('.czhexin').value); if (!hex) return; const [h, s, l] = LOOK.hex2hsl(hex); r('h').value = Math.round(h); r('s').value = Math.round(s * 100); r('l').value = Math.round(l * 100); }
  else hex = LOOK.hsl2hex(+r('h').value, +r('s').value / 100, +r('l').value / 100);
  czPaintSliders(box, hex);
  if (!fromHex) box.querySelector('.czhexin').value = hex;
  box.querySelector('.czhex i').style.background = hex;
  const sw = box.parentElement.querySelector('.czplus'); if (sw){ sw.style.setProperty('--c', hex); box.parentElement.querySelectorAll('.czsw .czo,.czsw .czc').forEach(x => x.classList.toggle('on', x === sw)); }
  const cur = box.parentElement.querySelector('.czcur'); if (cur) cur.style.background = hex;
  czSet(k, hex, true);
}
function czPaintSliders(box, hex){
  const [h, s, l] = LOOK.hex2hsl(hex), r = q => box.querySelector(`[data-c="${q}"]`);
  r('h').style.background = `linear-gradient(90deg,${[0, 60, 120, 180, 240, 300, 360].map(x => LOOK.hsl2hex(x, Math.max(.5, s), .55)).join(',')})`;
  r('s').style.background = `linear-gradient(90deg,${LOOK.hsl2hex(h, 0, l)},${LOOK.hsl2hex(h, 1, l)})`;
  r('l').style.background = `linear-gradient(90deg,#000,${LOOK.hsl2hex(h, s, .5)},#fff)`;
}
// the unlocks list (collapsed: a one-line count)
function czUnlocks(){
  const box = $('#czUnl'); if (!box) return;
  const all = LOOK.specials(), cnt = LOOK.counts(), open = all.filter(x => LOOK.isOpen(x.o.need)).length;
  box.innerHTML = `<button class="btn ghost wide czunlb" id="czUnlB">${CZ.unl ? '▾' : '▸'} UNLOCKS · ${open}/${all.length}</button>
    ${CZ.unl ? `<div class="czunl">${all.map(x => { const N = LOOK.NEED[x.o.need], have = Math.min(cnt[N.m], N.n), done = have >= N.n;
      return `<div class="${done ? 'done' : ''}"><span>${done ? '✓' : '🔒'} <b>${czEsc(x.o.nm)}</b> <em>${czEsc(LOOK.SEC_NM[x.sec])} · ${czEsc(x.f.nm)}</em></span><span class="mute">${czEsc(N.t)}</span><i><u style="width:${have / N.n * 100}%"></u></i></div>`; }).join('')}</div>` : ''}`;
  $('#czUnlB').onclick = () => { CZ.unl = !CZ.unl; czUnlocks(); };
  // the slider gradients for an open picker
  const hs = card.querySelector('.czhs'); if (hs) czPaintSliders(hs, hs.querySelector('.czhexin').value);
}

// ---------------- preview ----------------
function czStop(){
  cancelAnimationFrame(CZ.raf); CZ.raf = 0;
  const P = CZ.prev; CZ.prev = null;
  if (P && P.dispose) try { P.dispose(); } catch (e) {}
}
// called after every change: rebuild the model (throttled to one per frame)
function czUpdate(){ const P = CZ.prev; if (P && P.update){ P.dirty = true; } const pt = $('#czPort'); if (pt && CZ.tab === 'av') pt.src = LOOK.portrait(LOOK.part('av')); }
async function czPreview(){
  czStop();
  // a fresh canvas each time (the old one's WebGL context was released when its preview stopped)
  const old = $('#czCv'), load = $('#czLoad'), pt = $('#czPort'); if (!old) return; const cv = old.cloneNode(); old.replaceWith(cv);
  pt.style.display = CZ.tab === 'av' ? 'block' : 'none'; if (CZ.tab === 'av') pt.src = LOOK.portrait(LOOK.part('av'));
  load.style.display = 'block';
  const tab = CZ.tab, token = CZ.token = (CZ.token || 0) + 1;
  let P = null;
  try { P = tab === 'planet' ? czPlanetPrev(cv) : await czThreePrev(cv, tab); }
  catch (e){ console.warn('[orbit] customize preview', e); P = null; }
  if (token !== CZ.token || !document.body.contains(cv)){ if (P && P.dispose) P.dispose(); return; }
  load.style.display = 'none';
  if (!P){ cv.style.display = 'none'; if (tab === 'av'){ pt.classList.add('big'); } else { load.style.display = 'block'; load.textContent = '3D PREVIEW NEEDS WEBGL'; } return; }
  cv.style.display = 'block'; pt.classList.remove('big');
  CZ.prev = P; P.dirty = true;
  let last = performance.now();
  const loop = t => {
    if (CZ.prev !== P) return;
    if (!document.body.contains(cv) || !ov.classList.contains('on')){ czStop(); card.classList.remove('cz'); return; }   // the screen was left some other way
    CZ.raf = requestAnimationFrame(loop);
    const dt = Math.min(50, t - last); last = t;
    if (P.dirty){ P.dirty = false; P.update(); }
    P.frame(t, dt);
  };
  CZ.raf = requestAnimationFrame(loop);
}
function czSize(cv, scale){
  const r = cv.getBoundingClientRect(), w = Math.max(80, Math.round(r.width * scale)), h = Math.max(60, Math.round(r.height * scale));
  return [w, h];
}
// drag to turn the model; it turns by itself when you let go
function czDrag(cv, st){
  let down = null;
  cv.onpointerdown = e => { down = { x: e.clientX, yaw: st.yaw }; st.held = true; cv.setPointerCapture(e.pointerId); };
  cv.onpointermove = e => { if (!down) return; st.yaw = down.yaw + (e.clientX - down.x) * .012; };
  cv.onpointerup = cv.onpointercancel = () => { down = null; st.held = false; st.idleT = performance.now(); };
}
async function czThreePrev(cv, tab){
  const test = document.createElement('canvas'); if (!(test.getContext('webgl2') || test.getContext('webgl'))) return null;
  const T = await import('./vendor/three/three-bundle.js');
  if (!R3.T) R3.T = T;
  if (!R3.glowTex) R3.glowTex = radialTex();
  if (tab === 'av' && !LC3.T) LC3.T = T;
  const renderer = new T.WebGLRenderer({ canvas: cv, antialias: false, alpha: false, powerPreference: 'low-power' });
  renderer.setPixelRatio(1); renderer.outputColorSpace = T.SRGBColorSpace;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(tab === 'av' ? 32 : 30, 1, .05, 200);
  const st = { yaw: tab === 'av' ? 0 : -.75, held: false, idleT: 0 };
  czDrag(cv, st);
  const stage = new T.Group(); scene.add(stage);
  let model = null, env = null, ring = null, water = null;
  if (tab === 'av'){
    scene.background = new T.Color(0x140a10); scene.fog = new T.Fog(0x140a10, 3, 7);
    scene.add(new T.HemisphereLight(0x5a4f86, 0x241008, 1.8));
    const key = new T.PointLight(0xffb070, 9, 6, 1.2); key.position.set(.7, 2, 1.6); scene.add(key);
    const fill = new T.PointLight(0x9fb4ff, 3, 6, 1.4); fill.position.set(-1, 1.2, 2); scene.add(fill);
    const rim = new T.PointLight(0xff5d8f, 3, 4, 1.6); rim.position.set(-1.2, 1.4, -.8); scene.add(rim);
    const floor = new T.Mesh(new T.CircleGeometry(1.1, 20), new T.MeshLambertMaterial({ color: 0x3a1a20 })); floor.rotation.x = -Math.PI / 2; stage.add(floor);
    cam.position.set(0, 1.32, 2.6); cam.lookAt(0, .98, 0);
    if (!LC_SNAP.value) LC_SNAP.value = new T.Vector2(120, 90);
  } else {
    renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
    env = r3Env(renderer);
    scene.background = new T.Color(0x0c0722); scene.fog = new T.Fog(0x0c0722, 14, 34);
    scene.add(new T.HemisphereLight(0x8a7ad6, 0x1a0d36, 1.1));
    const key = new T.DirectionalLight(0xfff0e0, 1.6); key.position.set(4, 7, 5); scene.add(key);
    const pink = new T.PointLight(0xff5d8f, 30, 14, 1.6); pink.position.set(-5, 2.5, -3); scene.add(pink);
    const cyan = new T.PointLight(0x3ee6c4, 22, 14, 1.6); cyan.position.set(5, 2, -2); scene.add(cyan);
    if (tab === 'car'){
      const plat = new T.Mesh(new T.CylinderGeometry(3.6, 3.7, .12, 40), new T.MeshStandardMaterial({ color: 0x15122e, roughness: .4, metalness: .6 })); plat.position.y = -.06; stage.add(plat);
      ring = new T.Mesh(new T.TorusGeometry(3.62, .035, 4, 64), new T.MeshBasicMaterial({ color: 0x3ee6c4 })); ring.rotation.x = Math.PI / 2; ring.position.y = .0; stage.add(ring);
      const grid = new T.GridHelper(40, 40, 0x3a2a80, 0x22184a); grid.position.y = -.12; scene.add(grid);
    } else {
      water = new T.Mesh(new T.PlaneGeometry(60, 60, 1, 1), new T.MeshStandardMaterial({ color: 0x0b1a3a, roughness: .25, metalness: .7, envMap: env, envMapIntensity: .6 }));
      water.rotation.x = -Math.PI / 2; water.position.y = .25; scene.add(water);
    }
    cam.position.set(0, tab === 'boat' ? 3.1 : 2.4, tab === 'boat' ? 9.6 : 8.2); cam.lookAt(0, tab === 'boat' ? .9 : .55, 0);
  }
  const color = () => { const c = LOOK.part('planet').color; return c && c !== 'auto' ? LOOK.bright(c) : '#3ee6c4'; };
  const name = () => (typeof store !== 'undefined' && store.get('orbit:name', '')) || 'YOU';
  const resize = () => { const [w, h] = czSize(cv, tab === 'av' ? .62 : .55); if (cv.width !== w || cv.height !== h){ renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); if (tab === 'av') LC_SNAP.value.set(w / 1.3, h / 1.3); } };
  const P = { st,
    update(){
      if (model){ stage.remove(model.root); r3Dispose(model.root); if (model.extra) model.extra.forEach(o => { stage.remove(o); r3Dispose(o); }); }
      const L = LOOK.get();
      if (tab === 'av'){ const per = lcPerson(LOOK.av3d(L.av)); per.root.rotation.y = 0; model = { root: per.root, per }; }
      else if (tab === 'car'){ const m = makeCar(color(), 0, { ...L.car, set: true }, { env, name: name() }); model = { root: m.car, m }; ring.material.color.set(m.glowCol); }
      else { const m = makeBoat(color(), 0, { ...L.boat, set: true }, { env, name: name() }); model = { root: m.car, m, extra: [m.wake] }; m.wake.material.opacity = .55; m.wake.scale.set(.9, 1, .45); m.wake.position.set(0, .27, 0); stage.add(m.wake); }
      stage.add(model.root);
    },
    frame(t){
      resize();
      if (!st.held && t - st.idleT > 1600){ if (tab === 'av') st.yaw += (Math.sin(t / 2600) * .45 - st.yaw) * .03; else st.yaw += .0045; }   // the avatar sways (faces you); vehicles turn round
      stage.rotation.y = st.yaw;
      if (model && model.m){ const m = model.m;
        m.wheels.forEach(w => w.rotation.z -= .02);
        if (m.boat){ m.car.position.y = .02 + Math.sin(t / 700) * .05; m.car.rotation.x = Math.sin(t / 900) * .02; m.car.rotation.z = Math.sin(t / 800) * .025;
          if (m.flag) m.flag.rotation.y = .5 + Math.sin(t / 140) * .22 + Math.sin(t / 61) * .08; }
        // a short boost every few seconds, so you can see your flame
        const ph = (t / 1000) % 5, on = ph > 3.6 && ph < 4.5;
        m.flames.forEach(fm => { fm.visible = on; if (on) fm.scale.set(.55 * (.75 + Math.random() * .5), .9, .9); });
        if (on){ if (m.boat){ m.flameMat.color.setRGB(m.spray[0], m.spray[1], m.spray[2]); } else m.flameMat.color.setRGB(...r3FlameRGB(m.flameKind, false, t)); }
      }
      if (model && model.per){ const per = model.per; per.head.rotation.y = Math.sin(t / 1400) * .25; per.head.rotation.x = Math.sin(t / 2100) * .06;
        per.face.material.map = (t % 3000) < 260 || ((t % 3000) > 520 && (t % 3000) < 700) ? per.faceB : per.faceA; }
      renderer.render(scene, cam);
    },
    dispose(){ if (model){ r3Dispose(model.root); if (model.extra) model.extra.forEach(r3Dispose); } stage.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      if (env) env.dispose(); renderer.dispose(); try { renderer.forceContextLoss(); } catch (e) {} },
  };
  return P;
}
// planets: the game's own 2D drawing at a small size, scaled up
function czPlanetPrev(cv){
  const ctx = cv.getContext('2d'), st = { yaw: 0, held: false, idleT: 0 };
  let W = 0, H = 0, stars = [], pl = [], parts2 = [], waves2 = [], nextLaunch = 600, fly = null;
  const build = () => {
    const look = LOOK.part('planet'), party = look.color !== 'auto' ? LOOK.bright(look.color) : null;
    const mk = (c, r, ring, ang, rad, surf) => ({ c, pr: r, ringed: ring, ang, rad, look, seed: Math.random() * 10, pal: [shade(c, .18), shade(c, .38), shade(c, .62), c, shade(c, 1.3), shade(c, 1.65)],
      tex: look.surface !== 'auto' && PSURF[look.surface] ? PSURF[look.surface](Math.random() * 10) : PSURF[surf](Math.random() * 10) });
    pl = [mk('#ff5a36', 6, true, 0, 1, 'bands'), mk('#ffb627', 5, true, 2.1, 1.35, 'cont'), mk(party || '#5ab0ff', 4.5, false, 4.1, 1.7, 'craters')];
  };
  const P = {
    update(){ build(); },
    frame(t, dt){
      const [w, h] = czSize(cv, 1 / 3); if (w !== W || h !== H){ W = cv.width = w; H = cv.height = h; const R = mulberry32(4); stars = Array.from({ length: Math.round(W * H / 30) }, () => [R() * W, R() * H, R()]); }
      if (!st.held && t - st.idleT > 1600) st.yaw += .0008 * dt;
      ctx.fillStyle = '#04051a'; ctx.fillRect(0, 0, W, H);
      stars.forEach(([x, y, b]) => { ctx.fillStyle = b > .8 ? (Math.sin(t / 500 + x) > 0 ? '#fff' : '#8a83d6') : '#3f3985'; ctx.fillRect(x | 0, y | 0, 1, 1); });
      const cx0 = W * .5, cy0 = H * .52, R0 = Math.min(W * .4, H * .7), sun = Math.max(5, R0 * .2);
      const pos = p => { const a = p.ang + st.yaw + t * .00025 / p.rad, r = R0 * p.rad / 1.7; return { x: cx0 + Math.cos(a) * r, y: cy0 + Math.sin(a) * r * .42, z: Math.sin(a) }; };
      const drawP = p => { const q = pos(p); p.x = q.x; p.y = q.y; const L = [-Math.cos(p.ang), -.2, .6], m = Math.hypot(...L), Ln = L.map(v => v / m);
        if (p.ringed) ringDraw(p, p.pr, false, ctx); sphere(p.x, p.y, p.pr, p.pal, Ln, p.tex, t, ctx); if (p.ringed) ringDraw(p, p.pr, true, ctx); };
      // orbit rings, back planets, sun, front planets
      ctx.fillStyle = '#1f1b52'; [1, 1.35, 1.7].forEach(k => { const r = R0 * k / 1.7; for (let i = 0; i < 90; i += 2){ const a = i / 90 * 6.283; ctx.fillRect(Math.round(cx0 + Math.cos(a) * r), Math.round(cy0 + Math.sin(a) * r * .42), 1, 1); } });
      pl.filter(p => pos(p).z < 0).forEach(drawP);
      sphere(cx0, cy0, sun, SUNPAL, [0, 0, 1], null, t, ctx);
      pl.filter(p => pos(p).z >= 0).forEach(drawP);
      // a launch every few seconds: trail, then your impact on the planet it hits
      nextLaunch -= dt;
      if (nextLaunch <= 0 && !fly){ const tgt = pl[Math.floor(Math.random() * pl.length)]; fly = { tgt, t0: t, x: W * .5, y: H + 4, c: tgt.c, look: tgt.look, seed: tgt.seed, s: 80 }; nextLaunch = 2600; }
      if (fly){ const k = Math.min(1, (t - fly.t0) / 900), e = 1 - Math.pow(1 - k, 3), q = pos(fly.tgt);
        fly.x = (1 - e) * W * .5 + e * q.x; fly.y = (1 - e) * (H + 4) + e * q.y - Math.sin(e * Math.PI) * H * .25;
        trailEmit(fly, t, o => parts2.push(o));
        if (k < 1){ ctx.fillStyle = fly.c; ctx.fillRect(Math.round(fly.x) - 1, Math.round(fly.y) - 1, 3, 3); }
        else { impactFx(fly, true, .7, o => parts2.push(o), w => waves2.push(w)); fly = null; } }
      waves2 = waves2.filter(w => t - w.t0 < 750); waves2.forEach(w => { if (t < w.t0) return; const k = (t - w.t0) / 750, r = 2 + k * w.max, n = Math.floor(2 * Math.PI * r / 1.4);
        ctx.fillStyle = w.c; for (let i = 0; i < n; i++){ if (((i * 7) % 10) / 10 > 1 - k) continue; const a = i / n * Math.PI * 2; ctx.fillRect(Math.round(w.x + Math.cos(a) * r), Math.round(w.y + Math.sin(a) * r * .42), 1, 1); } });
      parts2 = parts2.filter(q => (q.l -= dt) > 0); if (parts2.length > 500) parts2.splice(0, parts2.length - 500);
      parts2.forEach(q => { q.x += q.vx * dt; q.y += q.vy * dt; q.vy += (q.g || .00002) * dt; if (q.tw && Math.sin(t * .02 + q.x) < -.3) return;
        const c = q.cs ? q.cs[Math.min(q.cs.length - 1, Math.floor(q.l / 130))] : q.c; if (q.sh) partShape(ctx, q.x, q.y, q.sh, c); else { ctx.fillStyle = c; ctx.fillRect(Math.round(q.x), Math.round(q.y), 1, 1); } });
    },
    dispose(){},
  };
  czDrag(cv, st);
  return P;
}
