/* =====================================================================
   LAST CALL: the bar, in PS1 style (three.js, same bundle as the race)
   Rendered at 240 lines and scaled up with hard pixels, vertices snapped
   to a coarse grid (the PS1 wobble), flat-shaded low-poly models, tiny
   nearest-filtered textures, fog, and a dither + 5-bit colour pass.
   Everything is built from primitives here: no model files.
   Seats: 0 = you (the camera), 1 = left, 2 = across, 3 = right.
   ===================================================================== */
const LC3 = { ok: false, failed: false, loading: null, active: false, seats: [], t: 0, shake: 0, flash: 0 };
let LC_SEAT_A = [0, -Math.PI / 2, Math.PI, Math.PI / 2];   // around the table, clockwise from you (set per game: 2-6 seats)
const LC_SEAT_R = 1.45, LC_TABLE_R = 1.05, LC_TABLE_H = .78;

function lc3Init(){
  if (LC3.ok) return Promise.resolve(true);
  if (LC3.failed) return Promise.resolve(false);
  if (LC3.loading) return LC3.loading;
  LC3.loading = (async () => {
    try {
      const test = document.createElement('canvas');
      if (!(test.getContext('webgl2') || test.getContext('webgl'))) throw new Error('no webgl');
      LC3.T = await import('./vendor/three/three-bundle.js');
      lc3Build();
      LC3.ok = true; return true;
    } catch (e){ console.warn('[orbit] Last Call 3D unavailable:', e); LC3.failed = true; return false; }
  })();
  return LC3.loading;
}

/* ---------------- PS1 look ---------------- */
const LC_SNAP = { value: null };
function psx(m){
  m.onBeforeCompile = s => {
    s.uniforms.uSnap = LC_SNAP;
    s.vertexShader = 'uniform vec2 uSnap;\n' + s.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n  { vec4 sp = gl_Position; if (sp.w > 0.0) { sp.xy = floor(sp.xy / sp.w * uSnap + .5) / uSnap * sp.w; gl_Position = sp; } }');
  };
  m.customProgramCacheKey = () => 'psx';
  return m;
}
const lam = (color, o = {}) => psx(new LC3.T.MeshLambertMaterial({ color, flatShading: true, ...o }));
const unlit = (o = {}) => psx(new LC3.T.MeshBasicMaterial(o));

function pxTex(w, h, draw, repeat){
  const T = LC3.T, c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.magFilter = t.minFilter = T.NearestFilter; t.generateMipmaps = false;
  if (repeat){ t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
const rnd = (a, b) => a + Math.random() * (b - a);

/* ---------------- textures ---------------- */
function lcTextures(){
  const X = {};
  X.floor = pxTex(32, 32, (g) => { for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++){ g.fillStyle = (x + y) % 2 ? '#1c0d10' : '#5a1a22'; g.fillRect(x * 16, y * 16, 16, 16); }
    for (let i = 0; i < 60; i++){ g.fillStyle = `rgba(0,0,0,${Math.random() * .25})`; g.fillRect(Math.random() * 32 | 0, Math.random() * 32 | 0, 1, 1); } }, [14, 14]);
  X.panel = pxTex(32, 32, (g, w, h) => { g.fillStyle = '#3b2114'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 8){ g.fillStyle = '#2a170d'; g.fillRect(x, 0, 1, h); g.fillStyle = '#4a2a19'; g.fillRect(x + 1, 0, 1, h); }
    for (let i = 0; i < 40; i++){ g.fillStyle = 'rgba(20,8,2,.35)'; g.fillRect(Math.random() * w | 0, Math.random() * h | 0, 1, 3); } }, [10, 1]);
  X.paper = pxTex(32, 32, (g, w, h) => { g.fillStyle = '#16302a'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) for (let x = (y / 8) % 2 * 4; x < w; x += 8){ g.fillStyle = '#24493f'; g.fillRect(x, y, 2, 2); g.fillRect(x + 1, y + 2, 1, 2); } }, [12, 3]);
  X.wood = pxTex(32, 16, (g, w, h) => { g.fillStyle = '#5c2f17'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2){ g.fillStyle = `rgba(30,10,0,${.15 + Math.random() * .2})`; g.fillRect(0, y, w, 1); }
    for (let i = 0; i < 6; i++){ g.fillStyle = 'rgba(255,190,120,.08)'; g.fillRect(Math.random() * w | 0, Math.random() * h | 0, 6, 1); } }, [2, 1]);
  X.felt = pxTex(32, 32, (g, w, h) => { g.fillStyle = '#0f3d2b'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 120; i++){ g.fillStyle = Math.random() < .5 ? '#0c3324' : '#13493a'; g.fillRect(Math.random() * w | 0, Math.random() * h | 0, 1, 1); } }, [2, 2]);
  X.neon = pxTex(128, 40, (g, w, h) => { g.fillStyle = '#05030c'; g.fillRect(0, 0, w, h);
    g.font = 'bold 22px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = '#ff3d7f'; g.shadowBlur = 8; g.fillStyle = '#ffd0e0'; g.fillText('LAST CALL', w / 2, h / 2 + 1);
    g.shadowBlur = 0; g.strokeStyle = '#3ee6c4'; g.lineWidth = 2; g.strokeRect(3, 3, w - 6, h - 6); });
  X.city = pxTex(64, 48, (g, w, h) => { const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#05061a'); sky.addColorStop(1, '#1d2050'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w;){ const bw = 5 + Math.random() * 9 | 0, bh = 12 + Math.random() * 30 | 0; g.fillStyle = '#0a0b22'; g.fillRect(x, h - bh, bw, bh);
      for (let yy = h - bh + 2; yy < h - 2; yy += 3) for (let xx = x + 1; xx < x + bw - 1; xx += 2) if (Math.random() < .3){ g.fillStyle = Math.random() < .8 ? '#ffcf6b' : '#7dfcff'; g.fillRect(xx, yy, 1, 1); }
      x += bw + 1; } });
  X.rain = pxTex(32, 64, (g, w, h) => { g.clearRect(0, 0, w, h); for (let i = 0; i < 40; i++){ g.fillStyle = `rgba(170,200,255,${.25 + Math.random() * .4})`; const x = Math.random() * w | 0, y = Math.random() * h | 0; g.fillRect(x, y, 1, 3 + Math.random() * 4 | 0); } }, [2, 1]);
  X.poster1 = pxTex(32, 48, (g, w, h) => { g.fillStyle = '#e8d3a8'; g.fillRect(0, 0, w, h); g.fillStyle = '#7a1022'; g.fillRect(2, 2, w - 4, 18);
    g.fillStyle = '#e8d3a8'; g.font = '7px monospace'; g.textAlign = 'center'; g.fillText('VELVET', w / 2, 10); g.fillText('ROOM', w / 2, 17);
    g.fillStyle = '#222'; g.beginPath(); g.arc(w / 2, 32, 8, 0, 7); g.fill(); g.fillStyle = '#7a1022'; g.fillText('JAZZ', w / 2, 46); });
  X.poster2 = pxTex(32, 48, (g, w, h) => { g.fillStyle = '#1b2a4a'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffb627'; g.font = '7px monospace'; g.textAlign = 'center';
    g.fillText("CASSIDY'S", w / 2, 9); g.fillRect(12, 14, 8, 22); g.fillStyle = '#7a3b10'; g.fillRect(13, 20, 6, 15); g.fillStyle = '#ffb627'; g.fillText('RYE', w / 2, 45); });
  X.label = pxTex(16, 16, (g) => { g.fillStyle = '#e8d9b0'; g.fillRect(0, 0, 16, 16); g.fillStyle = '#7a1022'; g.fillRect(2, 5, 12, 3); g.fillRect(4, 10, 8, 2); });
  return X;
}
function faceTex(skin, kind, talk){
  return pxTex(16, 16, (g) => {
    g.clearRect(0, 0, 16, 16);
    g.fillStyle = '#120806';
    if (kind === 'shades'){ g.fillRect(3, 6, 4, 2); g.fillRect(9, 6, 4, 2); g.fillRect(7, 6, 2, 1); }
    else { g.fillRect(4, 6, 2, 2); g.fillRect(10, 6, 2, 2); g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(3, 4, 3, 1); g.fillRect(10, 4, 3, 1); }
    if (kind === 'stache'){ g.fillStyle = '#2a140a'; g.fillRect(5, 10, 6, 1); g.fillRect(4, 11, 2, 1); g.fillRect(10, 11, 2, 1); }
    g.fillStyle = kind === 'lips' ? '#a3123a' : '#3a1208';
    if (talk) g.fillRect(6, 11, 4, 3); else g.fillRect(6, 12, 4, 1);
  });
}

// a customized face (look.js avatars): eyes, mouth, facial hair and marks on the same 16x16 face plane
function faceTex2(look, talk){
  const X = look.hex || {}, ok = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : null;   // (another player's look: only real colours get through)
  const sk = ok(X.skin) || '#c68a62', hc = ok(X.hair) || '#2b1a10', ec = ok(X.eye) || '#120806', ac = ok(X.acc) || '#ffd23f';
  const sh = (hex, f) => { const n = parseInt(hex.slice(1), 16), m = v => Math.max(0, Math.min(255, Math.round(f > 1 ? v + (255 - v) * (f - 1) : v * f))); return `rgb(${m(n >> 16 & 255)},${m(n >> 8 & 255)},${m(n & 255)})`; };
  return pxTex(16, 16, (g) => {
    g.clearRect(0, 0, 16, 16);
    const R = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, ink = '#120806';
    // marks + facial hair first (the eyes and mouth go on top)
    if (look.marks === 'freckles') [[3, 9], [4, 10], [11, 10], [12, 9]].forEach(([x, y]) => R(x, y, 1, 1, sh(sk, .7)));
    else if (look.marks === 'blush'){ R(2, 9, 3, 1, '#ff8fae'); R(11, 9, 3, 1, '#ff8fae'); }
    else if (look.marks === 'scar') [[11, 3], [11, 4], [12, 5], [12, 6], [12, 7]].forEach(([x, y]) => R(x, y, 1, 1, '#a04838'));
    else if (look.marks === 'mole') R(11, 11, 1, 1, '#4a2418');
    else if (look.marks === 'paint'){ R(2, 9, 4, 1, ac); R(10, 9, 4, 1, ac); }
    if (look.beard === 'full'){ R(2, 9, 12, 7, hc); R(1, 6, 1, 6, hc); R(14, 6, 1, 6, hc); R(5, 11, 6, 2, sh(sk, .85)); }
    else if (look.beard === 'goatee') R(6, 13, 4, 3, hc);
    else if (look.beard === 'stubble'){ g.fillStyle = 'rgba(40,20,10,.35)'; for (let y = 9; y < 16; y++) for (let x = 2; x < 14; x++) if ((x * 3 + y * 5) % 3 === 0) g.fillRect(x, y, 1, 1); }
    if (look.beard === 'stache' || look.beard === 'handle' || look.beard === 'full'){ R(4, 10, 8, 1, hc); if (look.beard !== 'full'){ R(3, 11, 2, 1, hc); R(11, 11, 2, 1, hc); } if (look.beard === 'handle'){ R(3, 12, 1, 1, hc); R(12, 12, 1, 1, hc); } }
    // brows + eyes
    const brow = look.hair === 'bald' ? sh(sk, .7) : hc;
    if (look.eyes !== 'shades' && look.eyes !== 'visor'){ R(3, 4, 3, 1, brow); R(10, 4, 3, 1, brow); }
    const dot = x => { R(x, 6, 2, 2, ec); }, arc = x => { R(x, 7, 1, 1, ink); R(x + 1, 6, 1, 1, ink); R(x + 2, 7, 1, 1, ink); };
    switch (look.eyes){
      case 'wide': [3, 10].forEach(x => { R(x, 5, 3, 3, '#f4f2ff'); R(x + 1, 6, 2, 2, ec); }); break;
      case 'sleepy': [3, 10].forEach(x => { R(x, 7, 3, 1, ink); R(x, 6, 3, 1, sh(sk, .75)); }); break;
      case 'happy': arc(3); arc(10); break;
      case 'wink': dot(4); R(10, 7, 3, 1, ink); break;
      case 'shades': R(2, 5, 12, 1, '#101014'); R(2, 6, 5, 2, '#101014'); R(9, 6, 5, 2, '#101014'); break;
      case 'round': dot(4); dot(10); g.strokeStyle = '#2a2a34'; g.lineWidth = 1; g.strokeRect(2.5, 4.5, 5, 4); g.strokeRect(8.5, 4.5, 5, 4); break;
      case 'visor': R(1, 5, 14, 3, ac); break;
      case 'monocle': dot(4); dot(10); g.strokeStyle = '#ffd23f'; g.strokeRect(8.5, 4.5, 5, 4); break;
      default: dot(4); dot(10);
    }
    // mouth (open when talking)
    const mc = look.mouth === 'lips' ? '#a3123a' : '#3a1208';
    if (talk) R(6, 11, 4, 3, mc);
    else switch (look.mouth){
      case 'grin': R(5, 11, 6, 2, '#f4f2ff'); R(5, 13, 6, 1, mc); break;
      case 'flat': R(6, 12, 4, 1, mc); break;
      case 'smirk': R(6, 12, 4, 1, mc); R(10, 11, 1, 1, mc); break;
      case 'o': R(7, 11, 2, 2, mc); break;
      case 'lips': R(6, 11, 4, 1, '#c2185b'); R(6, 12, 4, 1, mc); break;
      case 'tongue': R(5, 11, 1, 1, mc); R(6, 12, 4, 1, mc); R(10, 11, 1, 1, mc); R(7, 13, 2, 1, '#ff5d8f'); break;
      default: R(5, 11, 1, 1, mc); R(6, 12, 4, 1, mc); R(10, 11, 1, 1, mc);
    }
  });
}

/* ---------------- geometry helpers ---------------- */
function lcBox(w, h, d, mat, x = 0, y = 0, z = 0, parent){ const m = new LC3.T.Mesh(new LC3.T.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); parent && parent.add(m); return m; }
function lcCyl(rt, rb, h, seg, mat, x = 0, y = 0, z = 0, parent){ const m = new LC3.T.Mesh(new LC3.T.CylinderGeometry(rt, rb, h, seg), mat); m.position.set(x, y, z); parent && parent.add(m); return m; }
function lcLathe(pts, seg, mat){ return new LC3.T.Mesh(new LC3.T.LatheGeometry(pts.map(p => new LC3.T.Vector2(p[0], p[1])), seg), mat); }

function lcBottle(color, x, y, z, parent, s = 1){
  const b = lcLathe([[0, 0], [.045, 0], [.05, .02], [.05, .17], [.035, .2], [.016, .25], [.016, .31], [0, .31]], 6, lam(color, { emissive: color, emissiveIntensity: .25 }));
  b.scale.setScalar(s); b.position.set(x, y, z); parent.add(b);
  const l = new LC3.T.Mesh(new LC3.T.PlaneGeometry(.06 * s, .06 * s), unlit({ map: LC3.X.label })); l.position.set(x, y + .1 * s, z + .052 * s); parent.add(l);
  return b;
}
function lcGlass(x, z, parent, wine = true){
  const g = new LC3.T.Group();
  g.add(lcLathe([[0, 0], [.03, 0], [.03, .006], [.004, .012], [.004, .06], [.022, .07], [.03, .1], [.028, .13], [0, .13]], 6, lam(0xc9dfff, { transparent: true, opacity: .55 })));
  if (wine){ const w = lcLathe([[0, .07], [.022, .072], [.027, .095], [0, .095]], 6, lam(0x6d0820, { emissive: 0x2a0008 })); g.add(w); }
  g.position.set(x, LC_TABLE_H, z); parent.add(g); return g;
}
function lcRevolver(){
  const g = new LC3.T.Group(), steel = lam(0x55565e), dark = lam(0x2a2a30), wood = lam(0x6b3a1c);
  lcCyl(.012, .012, .2, 6, steel, 0, 0, 0, g).rotation.z = Math.PI / 2;  // barrel along x
  g.children[0].position.set(.1, .02, 0);
  const drum = lcCyl(.03, .03, .055, 6, dark, -.01, .012, 0, g); drum.rotation.z = Math.PI / 2; LC3.drum = drum;
  lcBox(.09, .045, .028, steel, -.02, .02, 0, g);
  const grip = lcBox(.035, .09, .03, wood, -.075, -.03, 0, g); grip.rotation.z = -.35;
  const guard = new LC3.T.Mesh(new LC3.T.TorusGeometry(.018, .004, 3, 6, Math.PI), dark); guard.position.set(-.03, -.005, 0); guard.rotation.z = Math.PI; g.add(guard);
  lcBox(.012, .012, .01, steel, .19, .036, 0, g);
  return g;
}

/* ---------------- people ---------------- */
// a patron faces +z (towards the table) once placed with lookAt
function lcPerson(look){
  const T = LC3.T, P = { look, root: new T.Group(), talkT: 0, mode: 'idle', modeT: 0, lookAt: null };
  const skin = lam(look.skin), shirt = lam(look.shirt), jacket = look.jacket ? lam(look.jacket) : shirt, dark = lam(0x1a1414);
  const armM = look.v2 && look.outer === 'vest' ? shirt : jacket;      // a vest leaves the shirt sleeves showing
  // chair
  const chair = new T.Group(), cw = lam(0x2b140a);
  lcBox(.46, .05, .44, cw, 0, .47, -.02, chair); lcBox(.46, .55, .05, cw, 0, .76, -.24, chair);
  [[-.2, -.2], [.2, -.2], [-.2, .18], [.2, .18]].forEach(([x, z]) => lcBox(.04, .46, .04, cw, x, .23, z, chair));
  P.root.add(chair);
  // body pivots at the hips so it can lean or slump
  const body = P.body = new T.Group(); body.position.set(0, .52, -.04); P.root.add(body);
  const torso = lcCyl(.2, .25, .55, 6, jacket, 0, .3, 0, body); torso.scale.z = .72;
  if (look.jacket && !(look.v2 && (look.outer === 'hoodie' || look.outer === 'track'))) lcBox(.1, .4, .02, shirt, 0, .34, .14, body);           // shirt showing under the jacket
  if (look.v2 && look.outer === 'hoodie'){ const hood = new T.Mesh(new T.SphereGeometry(.17, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2), jacket); hood.position.set(0, .58, -.1); hood.rotation.x = -1.2; body.add(hood); }
  if (look.v2 && look.outer === 'track') lcBox(.012, .4, .02, lam(0xc9c9d6), 0, .34, .145, body);
  lcBox(.42, .14, .38, dark, 0, -.02, .12, body);                          // lap
  lcBox(.16, .1, .42, dark, -.1, -.05, .3, body); lcBox(.16, .1, .42, dark, .1, -.05, .3, body);
  const neck = lcCyl(.05, .06, .08, 5, skin, 0, .6, 0, body);
  const head = P.head = new T.Group(); head.position.set(0, .74, .01); body.add(head);
  const skull = new T.Mesh(new T.SphereGeometry(.13, 6, 5), skin); skull.scale.set(1, 1.12, 1); head.add(skull);
  P.faceA = look.v2 ? faceTex2(look, false) : faceTex(look.skin, look.face, false); P.faceB = look.v2 ? faceTex2(look, true) : faceTex(look.skin, look.face, true);
  P.face = new T.Mesh(new T.PlaneGeometry(.2, .2), unlit({ map: P.faceA, transparent: true })); P.face.position.set(0, -.005, .134); head.add(P.face);
  const nose = lcBox(.03, .05, .04, skin, 0, -.012, .145, head);
  const hm = lam(look.hairC || 0x1a0f08);
  if (look.v2) lcLook2(look, head, body, hm, skin, T);
  else if (look.hat === 'fedora'){ const hat = lam(look.hatC); lcCyl(.2, .2, .015, 8, hat, 0, .11, 0, head); lcCyl(.12, .14, .12, 7, hat, 0, .17, 0, head); lcCyl(.141, .141, .025, 7, lam(0x111111), 0, .125, 0, head); }
  else if (look.hat === 'cap'){ const hat = lam(look.hatC); lcCyl(.135, .14, .07, 7, hat, 0, .1, 0, head); lcBox(.16, .015, .1, hat, 0, .07, .14, head); }
  else if (look.hat === 'bob'){ const h = new T.Mesh(new T.SphereGeometry(.15, 6, 5, 0, Math.PI * 2, 0, Math.PI * .42), hm); h.position.y = .03; h.scale.set(1.05, 1.1, 1.05); head.add(h); lcBox(.32, .22, .12, hm, 0, -.04, -.07, head); lcBox(.2, .04, .04, hm, 0, .1, .1, head); }
  else { const h = new T.Mesh(new T.SphereGeometry(.14, 6, 4, 0, Math.PI * 2, 0, Math.PI * .45), hm); h.position.y = .03; head.add(h); }
  if (look.face === 'stache') nose.scale.set(1.2, 1, 1.2);
  // arms: shoulder -> elbow pivots so they can rest, point, or lift the revolver
  P.arms = [-1, 1].map(side => {
    const sh = new T.Group(); sh.position.set(side * .25, .52, 0); body.add(sh);
    lcBox(.1, .3, .1, armM, 0, -.15, 0, sh);
    if (look.v2 && look.outer === 'track') lcBox(.02, .3, .102, lam(0xf4f2ff), side * .045, -.15, 0, sh);
    const el = new T.Group(); el.position.set(0, -.3, 0); sh.add(el);
    lcBox(.09, .28, .09, armM, 0, -.14, 0, el);
    const hand = new T.Group(); hand.position.set(0, -.3, 0); el.add(hand);
    lcBox(.08, .08, .06, skin, 0, 0, 0, hand);
    return { sh, el, hand, side };
  });
  P.rest = { sx: -.42, sz: 0, el: -1.05 };
  return P;
}

// customized hair, hats and accessories (look.js avatars)
function lcLook2(look, head, body, hm, skin, T){
  const cap = (r = .14, th = .45) => { const h = new T.Mesh(new T.SphereGeometry(r, 6, 4, 0, Math.PI * 2, 0, Math.PI * th), hm); h.position.y = .03; head.add(h); return h; };
  const ball = (r, x, y, z, m) => { const b = new T.Mesh(new T.SphereGeometry(r, 5, 4), m || hm); b.position.set(x, y, z); head.add(b); return b; };
  switch (look.hair){
    case 'bald': break;
    case 'buzz': cap(.135, .42); break;
    case 'bob': { const h = cap(.15, .42); h.scale.set(1.05, 1.1, 1.05); lcBox(.32, .22, .12, hm, 0, -.04, -.07, head); lcBox(.2, .04, .04, hm, 0, .1, .1, head); break; }
    case 'long': cap(.15, .45); lcBox(.3, .42, .1, hm, 0, -.12, -.08, head); [-1, 1].forEach(sd => lcBox(.05, .3, .08, hm, sd * .135, -.08, .01, head)); break;
    case 'bun': cap(); ball(.065, 0, .16, -.07); break;
    case 'pony': { cap(); const p = lcBox(.06, .28, .06, hm, 0, -.04, -.17, head); p.rotation.x = .35; break; }
    case 'afro': { const a = ball(.19, 0, .07, -.05); a.scale.set(1.08, 1, 1); break; }
    case 'curly': cap(); [[-.1, .1, .02], [.1, .1, .02], [0, .14, -.02], [-.08, .12, -.09], [.08, .12, -.09], [0, .08, .09]].forEach(([x, y, z]) => ball(.05, x, y, z)); break;
    case 'mohawk': lcBox(.05, .12, .28, hm, 0, .13, -.01, head); break;
    case 'spiky': cap(); [[-.07, .14, .03], [0, .16, .0], [.07, .14, .03], [-.04, .14, -.07], [.04, .14, -.07]].forEach(([x, y, z]) => { const c = new T.Mesh(new T.ConeGeometry(.035, .1, 4), hm); c.position.set(x, y + .03, z); head.add(c); }); break;
    case 'side': { cap(); const f = lcBox(.16, .04, .05, hm, -.03, .09, .1, head); f.rotation.z = .25; break; }
    case 'braids': cap(); [-1, 1].forEach(sd => lcBox(.04, .3, .04, hm, sd * .12, -.13, -.02, head)); break;
    default: cap();
  }
  const hat = lam(look.hatC || 0x3a2a1a), dark = lam(0x111111);
  switch (look.hat){
    case 'fedora': lcCyl(.2, .2, .015, 8, hat, 0, .11, 0, head); lcCyl(.12, .14, .12, 7, hat, 0, .17, 0, head); lcCyl(.141, .141, .025, 7, dark, 0, .125, 0, head); break;
    case 'cap': lcCyl(.135, .14, .07, 7, hat, 0, .1, 0, head); lcBox(.16, .015, .1, hat, 0, .07, .14, head); break;
    case 'beanie': { lcCyl(.145, .15, .1, 7, hat, 0, .1, 0, head); const t = new T.Mesh(new T.SphereGeometry(.145, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2), hat); t.position.y = .15; head.add(t); ball(.035, 0, .3, 0, hat); break; }
    case 'beret': { const b = new T.Mesh(new T.SphereGeometry(.16, 7, 4), hat); b.scale.set(1, .3, 1); b.position.set(-.02, .14, 0); b.rotation.z = .2; head.add(b); break; }
    case 'cowboy': lcCyl(.27, .27, .012, 9, hat, 0, .1, 0, head); lcCyl(.11, .13, .14, 7, hat, 0, .18, 0, head); lcCyl(.131, .131, .02, 7, lam(0x5a3416), 0, .12, 0, head); break;
    case 'bucket': lcCyl(.12, .18, .12, 8, hat, 0, .12, 0, head); break;
    case 'phones': { const band = new T.Mesh(new T.TorusGeometry(.155, .015, 3, 10, Math.PI), hat); band.position.y = .0; head.add(band);
      [-1, 1].forEach(sd => { const c = lcCyl(.05, .05, .04, 7, hat, sd * .15, -.01, 0, head); c.rotation.z = Math.PI / 2; }); break; }
    case 'band': lcCyl(.143, .143, .035, 7, hat, 0, .07, 0, head); break;
    case 'tophat': lcCyl(.2, .2, .012, 8, dark, 0, .11, 0, head); lcCyl(.11, .11, .24, 7, dark, 0, .23, 0, head); lcCyl(.112, .112, .04, 7, hat, 0, .14, 0, head); break;
    case 'crown': { const gold = lam(0xffd23f, { emissive: 0x553300 }); lcCyl(.12, .12, .07, 7, gold, 0, .15, 0, head);
      for (let k = 0; k < 6; k++){ const a = k / 6 * Math.PI * 2, c = new T.Mesh(new T.ConeGeometry(.025, .07, 3), gold); c.position.set(Math.sin(a) * .11, .21, Math.cos(a) * .11); head.add(c); } break; }
    case 'halo': { const h = new T.Mesh(new T.TorusGeometry(.12, .012, 4, 16), unlit({ color: 0xffe9a0 })); h.rotation.x = Math.PI / 2; h.position.y = .29; head.add(h); break; }
  }
  const acc = lam(look.accC || 0xffd23f);
  switch (look.acc){
    case 'bowtie': lcBox(.05, .05, .02, acc, -.035, .56, .16, body); lcBox(.05, .05, .02, acc, .035, .56, .16, body); break;
    case 'tie': lcBox(.05, .3, .02, acc, 0, .38, .155, body); break;
    case 'scarf': lcCyl(.085, .09, .06, 7, acc, 0, .58, 0, body); lcBox(.05, .16, .02, acc, .04, .48, .15, body); break;
    case 'chain': case 'pearls': { const t = new T.Mesh(new T.TorusGeometry(.085, .009, 3, 12), look.acc === 'chain' ? lam(0xffd23f, { emissive: 0x442200 }) : lam(0xf4f2ff)); t.position.set(0, .5, .1); t.rotation.x = 1.25; body.add(t); break; }
    case 'earring': [-1, 1].forEach(sd => ball(.014, sd * .132, -.06, .0, acc)); break;
    case 'medal': { const m = lcCyl(.035, .035, .01, 8, lam(0xffd23f, { emissive: 0x442200 }), 0, .34, .16, body); m.rotation.x = Math.PI / 2; lcBox(.03, .12, .01, lam(0x2f5bff), 0, .44, .155, body); break; }
  }
}

/* ---------------- the room ---------------- */
function lc3Build(){
  const T = LC3.T, X = LC3.X = lcTextures();
  const cv = document.getElementById('lc3d');
  const r = LC3.renderer = new T.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance' });
  r.setPixelRatio(1); r.outputColorSpace = T.SRGBColorSpace;
  const S = LC3.scene = new T.Scene(); S.background = new T.Color(0x07040a); S.fog = new T.Fog(0x0b0610, 4.5, 11);
  const cam = LC3.cam = new T.PerspectiveCamera(58, 4 / 3, .05, 40);
  LC3.camPos = new T.Vector3(0, 1.32, 1.85); LC3.camLook = new T.Vector3(0, .92, -.3);
  LC3.camTP = LC3.camPos.clone(); LC3.camTL = LC3.camLook.clone();

  // lights: one warm lamp over the table, a dim blue room, the neon and the bar
  S.add(new T.HemisphereLight(0x5a4f86, 0x241008, 1.8));
  const fill = new T.PointLight(0xffb070, 5, 3.2, 1.4); fill.position.set(0, 1.55, 0); S.add(fill);   // light bouncing off the table onto faces
  [[-4.05, -1.6], [4.05, -1.6], [-4.05, 1.8], [4.05, 1.8]].forEach(([x, z]) => { const l = new T.PointLight(0xff9a50, 2.2, 4, 1.6); l.position.set(x * .95, 2.1, z); S.add(l);
    lcBox(.08, .16, .1, unlit({ color: 0xffd28a }), x, 2.1, z); });
  const lamp = LC3.lamp = new T.Group(); lamp.position.set(0, 2.6, 0); S.add(lamp);
  const cord = lcCyl(.006, .006, .7, 3, lam(0x111111), 0, .35, 0, lamp);
  const shade = lcCyl(.08, .32, .2, 8, lam(0x1f4d33, { side: T.DoubleSide }), 0, -.05, 0, lamp);
  const bulb = new T.Mesh(new T.SphereGeometry(.06, 5, 4), unlit({ color: 0xffe2a0 })); bulb.position.y = -.12; lamp.add(bulb);
  const spot = LC3.spot = new T.SpotLight(0xffc77a, 38, 7, .9, .55, 1.6); spot.position.set(0, -.1, 0); lamp.add(spot);
  const tgt = new T.Object3D(); tgt.position.set(0, -2.6, 0); lamp.add(tgt); spot.target = tgt;
  const barL = new T.PointLight(0xff5d8f, 6, 6, 1.6); barL.position.set(0, 2.1, -3.4); S.add(barL); LC3.neonL = barL;
  const winL = new T.PointLight(0x5a7dff, 3, 6, 1.6); winL.position.set(-3.6, 1.6, 0); S.add(winL);

  // room shell
  const floor = new T.Mesh(new T.PlaneGeometry(14, 14), lam(0xffffff, { map: X.floor })); floor.rotation.x = -Math.PI / 2; S.add(floor);
  const ceil = new T.Mesh(new T.PlaneGeometry(14, 14), lam(0x150b10)); ceil.rotation.x = Math.PI / 2; ceil.position.y = 3.2; S.add(ceil);
  const wall = (w, x, z, ry) => { const g = new T.Group(); g.position.set(x, 0, z); g.rotation.y = ry; S.add(g);
    const lo = new T.Mesh(new T.PlaneGeometry(w, 1.1), lam(0xffffff, { map: X.panel })); lo.position.y = .55; g.add(lo);
    const hi = new T.Mesh(new T.PlaneGeometry(w, 2.1), lam(0xffffff, { map: X.paper })); hi.position.y = 2.15; g.add(hi);
    lcBox(w, .06, .05, lam(0x2a160b), 0, 1.12, .02, g); return g; };
  wall(9, 0, -4.2, 0); wall(9, 0, 4.2, Math.PI); const wl = wall(9, -4.2, 0, Math.PI / 2); wall(9, 4.2, 0, -Math.PI / 2);

  // the bar along the back wall: counter, shelves of bottles, neon sign, the barkeep
  const bar = new T.Group(); bar.position.set(0, 0, -3.3); S.add(bar);
  lcBox(4.6, 1.05, .55, lam(0xffffff, { map: X.wood }), 0, .52, 0, bar);
  lcBox(4.8, .06, .7, lam(0x2a1208), 0, 1.07, 0, bar);
  for (let i = 0; i < 6; i++) lcCyl(.12, .1, .05, 6, lam(0x2a1208), -2 + i * .8, .72, .55, bar), lcCyl(.03, .03, .7, 4, lam(0x777777), -2 + i * .8, .36, .55, bar);
  [1.6, 2.15].forEach((y, row) => { lcBox(4.4, .04, .25, lam(0x3b1e0e), 0, y, -.65, bar);
    for (let i = 0; i < 16; i++){ const c = [0x2f6b2a, 0x7a3b10, 0x9a2030, 0xd8b04a, 0x3a5a8a, 0x5b2a5a][(i * 7 + row * 3) % 6]; lcBottle(c, -2.05 + i * .27, y + .02, -.65, bar, .8 + (i % 3) * .12); } });
  const mirror = new T.Mesh(new T.PlaneGeometry(4.2, .9), lam(0x1a2433, { emissive: 0x0a0f18 })); mirror.position.set(0, 2.85, -.8); bar.add(mirror);
  const neon = LC3.neon = new T.Mesh(new T.PlaneGeometry(1.6, .5), unlit({ map: X.neon })); neon.position.set(0, 2.8, -.75); bar.add(neon);
  const keep = LC3.keep = lcPerson({ skin: 0xc68a62, shirt: 0xe8e2d0, jacket: null, face: 'stache', hat: 'none', hairC: 0x2b2b2b });
  keep.root.position.set(.9, 0, -3.95); keep.root.lookAt(0, 0, 0); keep.root.children[0].visible = false; keep.body.position.y = .62; S.add(keep.root);
  lcBox(.36, .02, .3, lam(0x8a1a2a), 0, .3, .17, keep.body);  // bow tie... close enough to an apron strap

  // window with the rainy city on the left wall
  const win = new T.Group(); win.position.set(-4.15, 1.75, -.4); win.rotation.y = Math.PI / 2; S.add(win);
  const city = new T.Mesh(new T.PlaneGeometry(2.2, 1.3), unlit({ map: X.city })); win.add(city);
  const rain = LC3.rain = new T.Mesh(new T.PlaneGeometry(2.2, 1.3), unlit({ map: X.rain, transparent: true })); rain.position.z = .01; win.add(rain);
  [[0, .68, 2.4, .08], [0, -.68, 2.4, .12], [-1.13, 0, .08, 1.4], [1.13, 0, .08, 1.4], [0, 0, .05, 1.3]].forEach(([x, y, w, h]) => lcBox(w, h, .08, lam(0x241208), x, y, .03, win));
  // posters + a jukebox on the right wall
  const wr = new T.Group(); wr.position.set(4.15, 0, 0); wr.rotation.y = -Math.PI / 2; S.add(wr);
  [[X.poster1, -1.2], [X.poster2, .2]].forEach(([m, x]) => { const p = new T.Mesh(new T.PlaneGeometry(.6, .9), lam(0xffffff, { map: m })); p.position.set(x, 1.9, .01); wr.add(p); lcBox(.66, .96, .02, lam(0x1a0c06), x, 1.9, 0, wr); });
  const juke = new T.Group(); juke.position.set(1.7, 0, .35); wr.add(juke);
  lcBox(.8, 1.3, .5, lam(0x5a1530), 0, .65, 0, juke);
  const arch = lcCyl(.4, .4, .5, 8, lam(0xffb627, { emissive: 0xff7a00, emissiveIntensity: .8 }), 0, 1.3, 0, juke); arch.rotation.x = Math.PI / 2; arch.scale.set(1, 1, 1);
  LC3.jukeGlow = lcBox(.5, .5, .02, unlit({ color: 0x3ee6c4 }), 0, .85, .26, juke);
  const jl = new T.PointLight(0xffa040, 2.5, 3, 1.6); jl.position.set(0, 1.1, .6); juke.add(jl);

  // the table, drinks, the revolver
  const table = LC3.table = new T.Group(); S.add(table);
  lcCyl(LC_TABLE_R, LC_TABLE_R, .05, 12, lam(0xffffff, { map: X.felt }), 0, LC_TABLE_H - .025, 0, table);
  lcCyl(LC_TABLE_R + .04, LC_TABLE_R + .04, .06, 12, lam(0xffffff, { map: X.wood }), 0, LC_TABLE_H - .06, 0, table);
  lcCyl(.08, .14, LC_TABLE_H - .08, 6, lam(0x1a0c06), 0, (LC_TABLE_H - .08) / 2, 0, table);
  lcCyl(.4, .45, .04, 8, lam(0x1a0c06), 0, .02, 0, table);
  lcBottle(0x1d4a1d, -.18, LC_TABLE_H, .12, table, 1.15);
  const ash = lcCyl(.07, .06, .03, 7, lam(0x333338), .3, LC_TABLE_H + .015, -.25, table);
  LC3.glasses = [];
  const gun = LC3.gun = lcRevolver(); gun.scale.setScalar(1.6); gun.position.set(.05, LC_TABLE_H + .02, -.05); gun.rotation.set(-Math.PI / 2, 0, .6); table.add(gun);
  LC3.gunHome = { p: gun.position.clone(), r: gun.rotation.clone() };

  // dust in the lamp light
  const n = 90, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++){ pos[i * 3] = rnd(-.8, .8); pos[i * 3 + 1] = rnd(.9, 2.4); pos[i * 3 + 2] = rnd(-.8, .8); }
  const dg = new T.BufferGeometry(); dg.setAttribute('position', new T.BufferAttribute(pos, 3));
  LC3.dust = new T.Points(dg, new T.PointsMaterial({ color: 0xffd9a0, size: .014, transparent: true, opacity: .35 })); S.add(LC3.dust);

  // your own hands resting on the table edge
  const you = LC3.you = new T.Group(); S.add(you);
  const ys = lam(0xd9a07a), yj = lam(0x1c2233);
  [-1, 1].forEach(s => { const a = lcBox(.075, .07, .4, yj, s * .3, LC_TABLE_H + .03, 1.2, you); a.rotation.y = -s * .3; lcBox(.08, .05, .1, ys, s * .24, LC_TABLE_H + .02, .97, you); });

  // post: dither + 5-bit colour at the low resolution
  const { EffectComposer, RenderPass, ShaderPass, OutputPass } = T;
  const comp = LC3.comp = new EffectComposer(r);
  comp.addPass(new RenderPass(S, cam)); comp.addPass(new OutputPass());
  LC3.dither = new ShaderPass({ uniforms: { tDiffuse: { value: null }, res: { value: new T.Vector2(320, 240) }, flash: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 res; uniform float flash; varying vec2 vUv;
      void main(){ vec4 c = texture2D(tDiffuse, vUv); vec2 p = floor(vUv * res);
        float n = fract(52.9829189 * fract(.06711056 * p.x + .00583715 * p.y)) - .5;
        vec2 q = vUv - .5; c.rgb *= 1.0 - dot(q, q) * 1.1;                      // vignette
        c.rgb = mix(c.rgb, vec3(1.0, .95, .85), flash);
        c.rgb = floor(c.rgb * 31.0 + .5 + n * .9) / 31.0; gl_FragColor = vec4(c.rgb, 1.0); }` });
  comp.addPass(LC3.dither);
  lc3Resize(); addEventListener('resize', () => LC3.active && lc3Resize());
}
function lc3Resize(){
  const h = innerWidth < 700 ? 220 : 240, w = Math.round(h * innerWidth / innerHeight);
  LC3.renderer.setSize(w, h, false); LC3.comp.setSize(w, h);
  LC3.cam.aspect = w / h; LC3.cam.fov = innerWidth < innerHeight ? 78 : 58; LC3.cam.updateProjectionMatrix();
  LC_SNAP.value = new LC3.T.Vector2(w / 4, h / 4); LC3.dither.uniforms.res.value.set(w, h); LC3.w = w; LC3.h = h;
}

/* ---------------- seating ---------------- */
function lc3Seat(players, n){
  n = n || Math.max(4, players.length);
  LC_SEAT_A = Array.from({ length: n }, (_, i) => -i * Math.PI * 2 / n);
  LC3.n = n;
  LC3.seats.forEach(p => p && LC3.scene.remove(p.root)); LC3.seats = [null];
  LC3.glasses.forEach(g => LC3.table.remove(g));
  LC3.glasses = LC_SEAT_A.map(a => lcGlass(Math.sin(a) * .72 + Math.cos(a) * .2, Math.cos(a) * .72 - Math.sin(a) * .2, LC3.table, Math.random() < .8));
  players.forEach(pl => { if (pl.seat === 0) return;
    const P = lcPerson(pl.look); const a = LC_SEAT_A[pl.seat];
    P.root.position.set(Math.sin(a) * LC_SEAT_R, 0, Math.cos(a) * LC_SEAT_R); P.root.lookAt(0, 0, 0);
    P.seat = pl.seat; P.phase = Math.random() * 6; LC3.scene.add(P.root); LC3.seats[pl.seat] = P; });
  LC3.gunAt = null; lc3GunHome();
}
const lcHeadPos = seat => { const a = LC_SEAT_A[seat]; return new LC3.T.Vector3(Math.sin(a) * (LC_SEAT_R - .04), 1.28, Math.cos(a) * (LC_SEAT_R - .04)); };

/* ---------------- director ---------------- */
// camera: 'table' (your view), {seat} (turn towards someone), {close: seat} (hard cut close-up), 'self' (you, accused)
function lc3Cam(c){
  const T = LC3.T; LC3.camMode = c;
  if (c === 'table' || !c){ const big = (LC3.n || 4) > 4; if (innerWidth < innerHeight){ LC3.camTP.set(0, big ? 2.45 : 2.15, big ? 3.4 : 3.0); LC3.camTL.set(0, .62, .1); } else if (big){ LC3.camTP.set(0, 1.55, 2.3); LC3.camTL.set(0, .86, -.25); } else { LC3.camTP.set(0, 1.32, 1.85); LC3.camTL.set(0, .92, -.3); } return; }
  if (c === 'keep'){ LC3.camTP.set(.35, 1.4, 1.6); LC3.camTL.set(.9, 1.35, -3.4); return; }
  if (c === 'self'){ LC3.camTP.set(0, 1.22, 1.62); LC3.camTL.set(0, .84, .2); return; }
  if (c.close !== undefined){
    const h = lcHeadPos(c.close), dir = h.clone().setY(0).normalize();
    const p = h.clone().addScaledVector(dir, -1.15).setY(1.34);
    p.add(new T.Vector3(-dir.z, 0, dir.x).multiplyScalar(.18));
    LC3.camPos.copy(p); LC3.camTP.copy(p); LC3.camLook.copy(h).setY(1.2); LC3.camTL.copy(LC3.camLook); LC3.shake = .6; return;   // hard cut
  }
  if (c.seat !== undefined){ const h = lcHeadPos(c.seat), port = innerWidth < innerHeight; LC3.camTP.set(h.x * .12, port ? 2.2 : 1.3, port ? 3.3 : 1.8); LC3.camTL.set(h.x * .55, 1.0, h.z * .6 - .1); }
}
function lc3Talk(seat, ms){ const P = LC3.seats[seat] || (seat === 'keep' ? LC3.keep : null); if (P) P.talkT = performance.now() + ms; }
function lc3Look(seat, target){ const P = LC3.seats[seat]; if (P) P.lookAt = target; }
function lc3Mode(seat, mode){ const P = LC3.seats[seat]; if (P){ P.mode = mode; P.modeT = performance.now(); } }
function lc3GunHome(){ const g = LC3.gun; if (!g) return; g.visible = true; LC3.gunAt = null; LC3.youGun = false; LC3.table.add(g); g.scale.setScalar(1.6); g.position.copy(LC3.gunHome.p); g.rotation.copy(LC3.gunHome.r); }
// how far a seated person turns from facing the table centre to face another seat. Two points on a circle:
// the chord sits (pi - |gap|)/2 off the line to the centre, so the person straight across turns 0, a neighbour turns 45deg
function lcTurn(me, them){ const d = ((them - me) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI; return d === 0 ? 0 : -Math.sign(d) * (Math.PI - Math.abs(d)) / 2; }
function lc3Point(seat, target){ const P = LC3.seats[seat]; if (!P) return; P.pointD = lcTurn(LC_SEAT_A[seat], LC_SEAT_A[target]) * 1.2; lc3Mode(seat, 'point'); }
function lc3GunTo(seat){
  const g = LC3.gun; LC3.gunAt = seat;
  if (seat === 0){ LC3.youGun = true; LC3.scene.attach(g); return; }
  const P = LC3.seats[seat]; if (!P) return;
  P.arms[1].hand.add(g); g.scale.setScalar(1.3); g.position.set(0, -.02, .03); g.rotation.set(0, Math.PI, 0);
}
function lc3Bang(){ LC3.flash = 1; LC3.shake = 1.4; LC3.lampKick = 1; }
function lc3Spin(){ LC3.spinT = performance.now(); }

/* ---------------- loop ---------------- */
function lc3Start(){ if (!LC3.ok) return; LC3.active = true; lc3Resize(); document.body.classList.add('lcon'); if (!LC3.raf) LC3.raf = requestAnimationFrame(lc3Frame); }
function lc3Stop(){ LC3.active = false; document.body.classList.remove('lcon'); }
function lc3Frame(now){
  LC3.raf = null; if (!LC3.active) return;
  LC3.raf = requestAnimationFrame(lc3Frame);
  const dt = Math.min(.05, (now - (LC3.last || now)) / 1000); LC3.last = now; const t = LC3.t += dt;
  // camera: ease towards the target, idle sway, shake
  const k = 1 - Math.pow(.02, dt);
  LC3.camPos.lerp(LC3.camTP, k * .9); LC3.camLook.lerp(LC3.camTL, k);
  const sh = LC3.shake; LC3.shake = Math.max(0, sh - dt * 2.2);
  LC3.cam.position.copy(LC3.camPos).add(new LC3.T.Vector3(Math.sin(t * .5) * .015 + (Math.random() - .5) * sh * .06, Math.sin(t * .7) * .01 + (Math.random() - .5) * sh * .06, 0));
  LC3.cam.lookAt(LC3.camLook);
  // lamp sway (kicks on a gunshot), neon flicker, rain, jukebox, dust
  LC3.lampKick = Math.max(0, (LC3.lampKick || 0) - dt * .4);
  LC3.lamp.rotation.z = Math.sin(t * 1.3) * (.025 + LC3.lampKick * .35); LC3.lamp.rotation.x = Math.cos(t * 1.1) * (.015 + LC3.lampKick * .2);
  const fl = Math.random() < .015 ? .25 : 1; LC3.neon.material.color.setScalar(fl); LC3.neonL.intensity = 6 * fl;
  LC3.rain.material.map.offset.y += dt * 1.6; LC3.rain.material.map.offset.x = Math.sin(t * .3) * .05;
  LC3.jukeGlow.material.color.setHSL((t * .05) % 1, .8, .55);
  const dp = LC3.dust.geometry.attributes.position; for (let i = 0; i < dp.count; i++){ let y = dp.getY(i) + dt * .03; if (y > 2.5) y = .9; dp.setY(i, y); dp.setX(i, dp.getX(i) + Math.sin(t + i) * dt * .01); } dp.needsUpdate = true;
  LC3.flash = Math.max(0, LC3.flash - dt * 2.5); LC3.dither.uniforms.flash.value = LC3.flash;
  // your gun: raised into view when it's your turn to pull
  if (LC3.youGun){ const g = LC3.gun, c = LC3.cam; g.scale.setScalar(.95); const v = new LC3.T.Vector3(.19, -.04, -.3).applyQuaternion(c.quaternion).add(c.position); g.position.lerp(v, k); g.quaternion.copy(c.quaternion); g.rotateY(-2.5); g.rotateX(-.25); }
  if (LC3.spinT && LC3.drum){ const e = (now - LC3.spinT) / 1000; LC3.drum.rotation.x = e < 1.2 ? e * e * 30 : LC3.drum.rotation.x; }
  // people
  LC3.seats.forEach(P => P && lcAnimate(P, now, t));
  lcAnimate(LC3.keep, now, t);
  LC3.comp.render();
}
function lcAnimate(P, now, t){
  const ph = (P.phase || 0) + t;
  const talking = now < P.talkT;
  P.face.material.map = talking && Math.floor(now / 110) % 2 ? P.faceB : P.faceA;
  // body
  let lean = Math.sin(ph * .9) * .02, yaw = 0, sx = P.rest.sx, el = P.rest.el, szR = 0, armUp = 0;
  const m = P.mode, mt = (now - P.modeT) / 1000;
  if (m === 'slump'){ lean = Math.min(1, mt * 3) * 1.05; }
  else if (m === 'nervous'){ lean = -.06 + Math.sin(now / 40) * .015; }
  else if (m === 'lean'){ lean = .18; }
  else if (m === 'gloat'){ lean = -.12; }
  P.body.rotation.x += (lean - P.body.rotation.x) * .2;
  P.body.position.y = (P.body.position.y || .52) + 0;
  P.body.scale.y = 1 + Math.sin(ph * 1.7) * .012;
  // head: look at someone (seat index) or wander
  let hy = Math.sin(ph * .37) * .2, hx = Math.sin(ph * .53) * .05;
  if (P.lookAt !== null && P.lookAt !== undefined && P.seat !== undefined){
    hy = Math.max(-1.2, Math.min(1.2, lcTurn(LC_SEAT_A[P.seat], LC_SEAT_A[P.lookAt] || 0))) + Math.sin(ph * .37) * .04; hx = .06; }
  if (m === 'slump'){ hy = .3; hx = .5; }
  P.head.rotation.y += (hy - P.head.rotation.y) * .12; P.head.rotation.x += (hx - P.head.rotation.x) * .12;
  if (talking) P.head.rotation.x += Math.sin(now / 90) * .01;
  // arms
  P.arms.forEach(a => {
    let tsx = sx, tel = el, tsz = a.side * .12, tsy = 0;
    if (a.side === 1 && m === 'point'){ tsx = -1.45; tel = -.05; const d = P.pointD || 0; tsy = d; }
    if (a.side === 1 && (m === 'gun' || m === 'aim')){ tsx = -2.55; tel = -2.15; tsz = .32; tsy = -.35; }
    if (m === 'slump'){ tsx = -.9; tel = -.5; }
    a.sh.rotation.x += (tsx - a.sh.rotation.x) * .15; a.el.rotation.x += (tel - a.el.rotation.x) * .15;
    a.sh.rotation.z += (tsz - a.sh.rotation.z) * .15; a.sh.rotation.y += (tsy - a.sh.rotation.y) * .15;
  });
}
// where a seat's head is on screen (CSS pixels), for the name plates
function lc3Screen(seat, y = 1.62){
  if (!LC3.ok) return null; const a = LC_SEAT_A[seat];
  const v = new LC3.T.Vector3(Math.sin(a) * LC_SEAT_R, y, Math.cos(a) * LC_SEAT_R).project(LC3.cam);
  if (v.z > 1) return null;
  return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
}
