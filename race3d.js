/* =====================================================================
   ORBIT RACE: 3D renderer (three.js r186, bundled in /vendor/three)
   Night highway: curving + rolling track, wet asphalt, neon edge lines,
   synthwave grid, guardrails, street lamps with light pools, overpasses,
   neon signs with the core word, a lit city, sky dome with stars + moon.
   Cars: extruded sports-car bodies with clearcoat paint, light bars,
   underglow point lights, exhaust flames. Bloom + vignette/CA post FX.
   Rendered at a reduced pixel ratio for a crunchy retro look.
   ===================================================================== */
const R3 = { ok: false, failed: false, loading: null, active: false, cars: new Map() };
const TR_S0 = -300, TR_S1 = 1750;

function init3D(){
  if (R3.ok) return Promise.resolve(true);
  if (R3.failed) return Promise.resolve(false);
  if (R3.loading) return R3.loading;
  R3.loading = (async () => {
    try {
      const test = document.createElement('canvas');
      if (!(test.getContext('webgl2') || test.getContext('webgl'))) throw new Error('no webgl');
      // one bundled module (three + the post-processing passes), so no import map is needed
      const THREE = await import('./vendor/three/three-bundle.js');
      const { EffectComposer, RenderPass, UnrealBloomPass, ShaderPass, OutputPass } = THREE;
      R3.T = THREE;
      build3D(THREE, { EffectComposer, RenderPass, UnrealBloomPass, ShaderPass, OutputPass });
      R3.ok = true; return true;
    } catch (e){ console.warn('[orbit] 3D race unavailable, using 2D:', e); R3.failed = true; return false; }
  })();
  return R3.loading;
}

/* ---------------- track ---------------- */
const trHeading = s => .34 * Math.sin(s / 210) + .17 * Math.sin(s / 77 + 1) + .06 * Math.sin(s / 31 + 2);
const trHeight = s => 3.2 * Math.sin(s / 150) + 1.3 * Math.sin(s / 47 + .5);
function buildTrack(){
  const n = TR_S1 - TR_S0 + 1, X = new Float32Array(n), Z = new Float32Array(n), H = new Float32Array(n), Y = new Float32Array(n);
  let x = 0, z = 0;
  for (let i = 0; i < n; i++){ const s = TR_S0 + i, h = trHeading(s); H[i] = h; Y[i] = trHeight(s); X[i] = x; Z[i] = z; x += Math.sin(h); z -= Math.cos(h); }
  const i0 = -TR_S0, ox = X[i0], oz = Z[i0], oy = Y[i0];
  for (let i = 0; i < n; i++){ X[i] -= ox; Z[i] -= oz; Y[i] -= oy; }
  return { X, Z, H, Y, n };
}
function frameAt(s){            // position, heading, forward and right vectors at track distance s
  const T = R3.track, f = Math.max(0, Math.min(T.n - 1.001, s - TR_S0)), i = Math.floor(f), k = f - i;
  const x = T.X[i] + (T.X[i + 1] - T.X[i]) * k, z = T.Z[i] + (T.Z[i + 1] - T.Z[i]) * k, y = T.Y[i] + (T.Y[i + 1] - T.Y[i]) * k, h = T.H[i] + (T.H[i + 1] - T.H[i]) * k;
  return { x, y, z, h, fx: Math.sin(h), fz: -Math.cos(h), rx: Math.cos(h), rz: Math.sin(h), slope: (T.Y[i + 1] - T.Y[i]) };
}
function ptAt(s, lat, up){ const f = frameAt(s); return [f.x + f.rx * lat, f.y + (up || 0), f.z + f.rz * lat]; }

/* ---------------- canvas textures ---------------- */
function canvasTex(w, h, draw, repeat){
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new R3.T.CanvasTexture(c); t.colorSpace = R3.T.SRGBColorSpace;
  if (repeat){ t.wrapS = t.wrapT = R3.T.RepeatWrapping; }
  t.anisotropy = 4; return t;
}
const radialTex = () => canvasTex(128, 128, (g, w, h) => { const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.35, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); });

/* ---------------- geometry helpers ---------------- */
function ribbon(x0, x1, yOff, s0, s1, step, vLen, uRepeat){
  const T = R3.T, pos = [], uv = [], idx = []; let k = 0;
  for (let s = s0; s <= s1; s += step, k++){
    const a = ptAt(s, x0, yOff), b = ptAt(s, x1, yOff);
    pos.push(...a, ...b); uv.push(0, s / vLen, uRepeat || 1, s / vLen);
    if (k){ const q = (k - 1) * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function wall(lat, y0, y1, s0, s1, step){
  const T = R3.T, pos = [], idx = []; let k = 0;
  for (let s = s0; s <= s1; s += step, k++){
    pos.push(...ptAt(s, lat, y0), ...ptAt(s, lat, y1));
    if (k){ const q = (k - 1) * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function placeOnTrack(obj, s, lat, up, extraYaw){ const f = frameAt(s); obj.position.set(f.x + f.rx * lat, f.y + (up || 0), f.z + f.rz * lat); obj.rotation.set(0, -f.h + (extraYaw || 0), 0); }
function instanced(geo, mat, list){   // list: [{s, lat, up, sx, sy, sz, yaw}]
  const T = R3.T, m = new T.InstancedMesh(geo, mat, list.length), o = new T.Object3D();
  list.forEach((it, i) => { placeOnTrack(o, it.s, it.lat, it.up, it.yaw); o.scale.set(it.sx || 1, it.sy || 1, it.sz || 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
  m.instanceMatrix.needsUpdate = true; return m;
}

/* ---------------- world ---------------- */
function build3D(THREE, PP){
  const T = THREE;
  R3.track = buildTrack();
  const canvas = document.createElement('canvas'); canvas.id = 'race3d';
  $('#stage').insertBefore(canvas, $('#labels'));
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  R3.renderer = renderer;
  const scene = new T.Scene(); R3.scene = scene;
  scene.fog = new T.FogExp2(0x1a0d36, .0036);
  const camera = new T.PerspectiveCamera(64, innerWidth / innerHeight, .1, 2600); R3.camera = camera; scene.add(camera);

  // sky dome, stars, moon (follow the camera)
  const sky = new T.Group(); R3.sky = sky; scene.add(sky);
  sky.add(new T.Mesh(new T.SphereGeometry(1500, 32, 16), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 vP; void main(){ float h = vP.y;
      vec3 top = vec3(.012,.016,.07), mid = vec3(.07,.035,.20), hor = vec3(.42,.10,.38), glow = vec3(1.,.35,.45);
      vec3 c = mix(hor, mid, smoothstep(.0,.18,h)); c = mix(c, top, smoothstep(.18,.6,h));
      c += glow * pow(max(0., 1. - abs(h) * 7.), 3.) * .35; if (h < 0.) c = mix(hor * .5, vec3(.02,.01,.05), smoothstep(0.,-.1,h));
      gl_FragColor = vec4(c,1.); }` })));
  const sp = [], sc = [];
  for (let i = 0; i < 1400; i++){ const u = Math.random() * 2 - 1, th = Math.random() * 6.283, y = .08 + Math.random() * .92, r = Math.sqrt(1 - y * y);
    sp.push(Math.cos(th) * r * 1400, y * 1400, Math.sin(th) * r * 1400); const b = .5 + Math.random() * .5; sc.push(b, b, b * (1 + Math.random() * .2)); }
  const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.Float32BufferAttribute(sp, 3)); sg.setAttribute('color', new T.Float32BufferAttribute(sc, 3));
  sky.add(new T.Points(sg, new T.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false })));
  const glowTex = radialTex(); R3.glowTex = glowTex;
  const moon = new T.Sprite(new T.SpriteMaterial({ map: canvasTex(256, 256, (g, w) => { const r = g.createRadialGradient(w/2, w/2, 0, w/2, w/2, w/2); r.addColorStop(0, '#fff8dc'); r.addColorStop(.16, '#ffeec0'); r.addColorStop(.19, 'rgba(255,220,180,.5)'); r.addColorStop(1, 'rgba(255,120,180,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); }), fog: false, depthWrite: false, transparent: true }));
  moon.scale.set(260, 260, 1); moon.position.set(-500, 330, -1100); sky.add(moon);

  scene.add(new T.HemisphereLight(0x6a58b8, 0x0a0614, .7));
  const moonLight = new T.DirectionalLight(0xa8b4ff, .6); moonLight.position.set(-.5, 1, -.6); scene.add(moonLight);

  // road: wet asphalt with lane markings
  const X = (m, w) => (m + 7.6) / 15.2 * w;
  const paint = (g, w, h, col, dash) => { g.fillStyle = col; g.fillRect(X(-7.1, w) - 4, 0, 8, h); g.fillRect(X(7.1, w) - 4, 0, 8, h);
    [-3.5, 0, 3.5].forEach(m => { g.fillRect(X(m, w) - 4, 0, 8, h * .32); g.fillRect(X(m, w) - 4, h * .5, 8, h * .32); }); };
  const asphalt = canvasTex(256, 1024, (g, w, h) => {
    g.fillStyle = '#17161f'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++){ const v = 16 + Math.random() * 24; g.fillStyle = `rgb(${v},${v},${v + 8})`; g.fillRect(Math.random() * w, Math.random() * h, 1, 1); }
    g.fillStyle = 'rgba(0,0,0,.22)'; [-5.25, -1.75, 1.75, 5.25].forEach(m => g.fillRect(X(m, w) - 12, 0, 24, h));    // tyre tracks
    paint(g, w, h, '#e9e3c6');
  }, true);
  const lines = canvasTex(256, 1024, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); paint(g, w, h, '#ffffff'); }, true);
  const road = new T.Mesh(ribbon(-7.6, 7.6, .02, TR_S0, TR_S1, 2, 16), new T.MeshStandardMaterial({ map: asphalt, roughness: .38, metalness: .12, color: 0xa9a6bb, emissive: 0xc8c0e0, emissiveMap: lines, emissiveIntensity: .42 }));
  scene.add(road);
  scene.add(new T.Mesh(ribbon(-10.5, -7.6, -.06, TR_S0, TR_S1, 4, 8), new T.MeshStandardMaterial({ color: 0x0e0c16, roughness: .9 })));
  scene.add(new T.Mesh(ribbon(7.6, 10.5, -.06, TR_S0, TR_S1, 4, 8), new T.MeshStandardMaterial({ color: 0x0e0c16, roughness: .9 })));
  // neon edge lines + finish/start checker
  const neonPink = new T.MeshBasicMaterial({ color: new T.Color(3.2, .35, 1.4) }), neonCyan = new T.MeshBasicMaterial({ color: new T.Color(.3, 2.4, 2.6) });
  R3.neonPink = neonPink; R3.neonCyan = neonCyan;
  scene.add(new T.Mesh(ribbon(-7.62, -7.42, .05, TR_S0, TR_S1, 2, 8), neonPink));
  scene.add(new T.Mesh(ribbon(7.42, 7.62, .05, TR_S0, TR_S1, 2, 8), neonPink));
  const checker = canvasTex(256, 32, (g, w, h) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++){ g.fillStyle = (i + j) % 2 ? '#f4f0ff' : '#101018'; g.fillRect(i * 16, j * 16, 16, 16); } });
  const fin = new T.Mesh(ribbon(-7.6, 7.6, .04, R_LEN - 1, R_LEN + 1, 2, 2), new T.MeshStandardMaterial({ map: checker, roughness: .5 })); scene.add(fin);
  const startLine = new T.Mesh(ribbon(-7.6, 7.6, .04, -.5, .5, 1, 1), new T.MeshBasicMaterial({ color: 0xeeeeff })); scene.add(startLine);
  // synthwave grid ground
  const grid = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#07051a'; g.fillRect(0, 0, w, h); g.fillStyle = '#5b1a7a'; g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 3, h); g.fillStyle = 'rgba(255,60,180,.5)'; g.fillRect(0, 0, w, 1); g.fillRect(0, 0, 1, h); }, true);
  [[-420, -10.5], [10.5, 420]].forEach(([a, b]) => { const gm = new T.Mesh(ribbon(a, b, -1.6, TR_S0, TR_S1, 6, 14, (b - a) / 14), new T.MeshBasicMaterial({ map: grid, color: 0xb070ff })); scene.add(gm); });
  const emb = new T.MeshStandardMaterial({ color: 0x120f22, roughness: .9, side: T.DoubleSide });
  scene.add(new T.Mesh(wall(-10.5, -1.6, -.06, TR_S0, TR_S1, 4), emb)); scene.add(new T.Mesh(wall(10.5, -1.6, -.06, TR_S0, TR_S1, 4), emb));
  // guardrails: metal band + glowing top line + posts
  const metal = new T.MeshStandardMaterial({ color: 0x9aa0bb, metalness: .85, roughness: .3, side: T.DoubleSide });
  [-1, 1].forEach(sd => {
    scene.add(new T.Mesh(wall(8.4 * sd, .45, .85, TR_S0, TR_S1, 3), metal));
    scene.add(new T.Mesh(ribbon(8.4 * sd - .06, 8.4 * sd + .06, .88, TR_S0, TR_S1, 3, 8), neonCyan));
  });
  const posts = []; for (let s = TR_S0; s < TR_S1; s += 4){ posts.push({ s, lat: -8.4, up: .45 }); posts.push({ s, lat: 8.4, up: .45 }); }
  scene.add(instanced(new T.BoxGeometry(.12, .9, .12), new T.MeshStandardMaterial({ color: 0x55586e, metalness: .7, roughness: .4 }), posts));
  // street lamps (poles + arms + glowing heads) with light pools + wet reflections on the road
  const lamps = []; for (let s = -100; s < TR_S1; s += 36){ lamps.push({ s, lat: -9.6 }); lamps.push({ s: s + 18, lat: 9.6 }); }
  const poleMat = new T.MeshStandardMaterial({ color: 0x2a2838, metalness: .6, roughness: .5 });
  scene.add(instanced(new T.BoxGeometry(.22, 8, .22), poleMat, lamps.map(l => ({ ...l, up: 4 }))));
  scene.add(instanced(new T.BoxGeometry(2.6, .16, .16), poleMat, lamps.map(l => ({ s: l.s, lat: l.lat - Math.sign(l.lat) * 1.2, up: 7.9 }))));
  R3.lampMat = new T.MeshBasicMaterial({ color: new T.Color(4, 2.4, 1.1) });
  scene.add(instanced(new T.BoxGeometry(.9, .14, .45), R3.lampMat, lamps.map(l => ({ s: l.s, lat: l.lat - Math.sign(l.lat) * 2.3, up: 7.78 }))));
  const poolMat = new T.MeshBasicMaterial({ map: glowTex, color: new T.Color(.5, .26, .1), transparent: true, blending: T.AdditiveBlending, depthWrite: false });
  const pool = new T.PlaneGeometry(11, 11); pool.rotateX(-Math.PI / 2);
  scene.add(instanced(pool, poolMat, lamps.map(l => ({ s: l.s, lat: l.lat - Math.sign(l.lat) * 3.2, up: .06 }))));
  const streakMat = new T.MeshBasicMaterial({ map: glowTex, color: new T.Color(.32, .17, .07), transparent: true, blending: T.AdditiveBlending, depthWrite: false });
  const streak = new T.PlaneGeometry(1.4, 16); streak.rotateX(-Math.PI / 2);
  scene.add(instanced(streak, streakMat, lamps.map(l => ({ s: l.s - 8, lat: l.lat - Math.sign(l.lat) * 2.9, up: .07 }))));
  // overpasses
  const deckMat = new T.MeshStandardMaterial({ color: 0x1b1930, roughness: .8 }), stripMat = new T.MeshBasicMaterial({ color: new T.Color(3.5, 1.9, .7) }), cyanStrip = new T.MeshBasicMaterial({ color: new T.Color(.3, 2, 2.4) });
  [300, 560, 820, 1300].forEach(s => {
    const g = new T.Group(); placeOnTrack(g, s, 0, 0);
    const deck = new T.Mesh(new T.BoxGeometry(90, 1.4, 10), deckMat); deck.position.y = 8.2; g.add(deck);
    [-14, 14, -30, 30].forEach(px => { const p = new T.Mesh(new T.BoxGeometry(1.6, 8, 1.6), deckMat); p.position.set(px, 4, 0); g.add(p); });
    const l1 = new T.Mesh(new T.BoxGeometry(90, .14, .14), stripMat); l1.position.set(0, 7.45, 5.05); g.add(l1);
    const l2 = new T.Mesh(new T.BoxGeometry(90, .12, .12), cyanStrip); l2.position.set(0, 8.95, 5.05); g.add(l2);
    for (let px = -40; px <= 40; px += 6.5){ const b = new T.Mesh(new T.BoxGeometry(.5, .2, .3), stripMat); b.position.set(px, 7.4, -4.8); g.add(b); }
    scene.add(g);
  });
  // gantries with neon signs (core word) + finish gantry
  R3.signTex = canvasTex(1024, 256, () => {}); R3.signs = [];
  const signMat = new T.MeshBasicMaterial({ map: R3.signTex, toneMapped: false }); R3.signMat = signMat;
  const gantryMat = new T.MeshStandardMaterial({ color: 0x2b2840, metalness: .6, roughness: .45 });
  const gantry = (s, mat, label) => {
    const g = new T.Group(); placeOnTrack(g, s, 0, 0);
    [-9.6, 9.6].forEach(px => { const p = new T.Mesh(new T.BoxGeometry(.5, 8.6, .5), gantryMat); p.position.set(px, 4.3, 0); g.add(p); });
    const beam = new T.Mesh(new T.BoxGeometry(19.8, .6, .6), gantryMat); beam.position.y = 8.3; g.add(beam);
    const sign = new T.Mesh(new T.PlaneGeometry(11, 2.75), mat); sign.position.set(0, 9.9, .35); g.add(sign);
    const frame = new T.Mesh(new T.BoxGeometry(11.4, 3.1, .2), gantryMat); frame.position.set(0, 9.9, .2); g.add(frame);
    scene.add(g); return g;
  };
  [140, 430, 690, 950].forEach(s => gantry(s, signMat));
  const finTex = canvasTex(1024, 256, (g, w, h) => { for (let i = 0; i < 32; i++) for (let j = 0; j < 2; j++){ g.fillStyle = (i + j) % 2 ? '#f4f0ff' : '#111'; g.fillRect(i * 32, j * 32, 32, 32); g.fillRect(i * 32, h - 64 + j * 32, 32, 32); }
    g.fillStyle = '#0b0820'; g.fillRect(0, 64, w, h - 128); g.font = 'bold 110px "Press Start 2P", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = '#ff2f8f'; g.shadowBlur = 30; g.fillStyle = '#fff0f8'; g.fillText('FINISH', w / 2, h / 2 + 6); });
  gantry(R_LEN, new T.MeshBasicMaterial({ map: finTex, toneMapped: false }));
  // city: instanced towers with window textures, both sides
  const win = canvasTex(64, 128, (g, w, h) => { g.fillStyle = '#05040c'; g.fillRect(0, 0, w, h);
    for (let y = 4; y < h - 2; y += 6) for (let x = 3; x < w - 2; x += 6){ const r = Math.random(); if (r < .42){ g.fillStyle = r < .25 ? '#ffcf6a' : r < .36 ? '#7fd8ff' : '#ff7ad1'; g.fillRect(x, y, 3, 3); } } });
  const towers = [], rnd = mulberry32(99);
  for (let i = 0; i < 340; i++){ const s = TR_S0 + rnd() * (TR_S1 - TR_S0 + 300), side = rnd() < .5 ? -1 : 1, lat = side * (170 + rnd() * 420), h = 25 + Math.pow(rnd(), 1.5) * 170 * Math.min(1, .35 + (Math.abs(lat) - 170) / 300);
    towers.push({ s, lat, up: h / 2 - 28, sx: 14 + rnd() * 30, sy: h, sz: 14 + rnd() * 30, yaw: rnd() * .4 }); }
  scene.add(instanced(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({ color: 0x0b0a18, emissive: 0xffffff, emissiveMap: win, emissiveIntensity: .75, roughness: .9 }), towers));
  // antenna beacons on the tallest towers
  const beacons = towers.filter(t => t.sy > 120).map(t => ({ s: t.s, lat: t.lat, up: t.sy - 28 + 2 }));
  R3.beaconMat = new T.MeshBasicMaterial({ color: new T.Color(4, .3, .4) });
  if (beacons.length) scene.add(instanced(new T.SphereGeometry(1.6, 8, 6), R3.beaconMat, beacons));

  // ======== ORBIT sky: horizon sun with the core word, a ringed planet, shooting stars ========
  R3.sunTex = canvasTex(512, 512, () => {});
  R3.sunGlow = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color: new T.Color(1.6, .35, .9), fog: false, depthWrite: false, transparent: true, blending: T.AdditiveBlending }));
  R3.sunGlow.scale.set(1100, 1100, 1); sky.add(R3.sunGlow);
  R3.sun = new T.Sprite(new T.SpriteMaterial({ map: R3.sunTex, fog: false, depthWrite: false, transparent: true, toneMapped: false }));
  R3.sun.scale.set(430, 430, 1); sky.add(R3.sun);
  R3.sunDir = new T.Vector3(0, 0, -1);
  // giant ringed planet (Orbit style), high in the sky
  const bands = canvasTex(256, 128, (g, w, h) => { const cols = ['#3b1a7a', '#5a2a9a', '#7d3fb8', '#3ee6c4', '#2a7a9a', '#5a2a9a', '#2b1460']; for (let y = 0; y < h; y += 4){ g.fillStyle = cols[(y / 4 + (Math.sin(y * .3) * 2 | 0) + 7) % cols.length]; g.fillRect(0, y, w, 4); } });
  const giant = new T.Group(); giant.position.set(-760, 560, -820); sky.add(giant);
  const gp = new T.Mesh(new T.SphereGeometry(120, 32, 18), new T.MeshBasicMaterial({ map: bands, fog: false, color: new T.Color(.75, .75, .85) })); giant.add(gp);
  const shade2 = new T.Mesh(new T.SphereGeometry(121, 32, 18), new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .55, fog: false, side: T.FrontSide }));
  shade2.position.set(28, -20, 30); shade2.scale.set(.98, .98, .98); giant.add(shade2);
  const ringTex = canvasTex(256, 16, (g, w, h) => { for (let x = 0; x < w; x++){ const a = .15 + .55 * Math.abs(Math.sin(x * .09)) * (x > 30 ? 1 : 0); g.fillStyle = `rgba(${200 + (x % 40)},${170 + (x % 60)},255,${a})`; g.fillRect(x, 0, 1, h); } });
  const ringG = new T.RingGeometry(155, 250, 72, 1); const rp = ringG.attributes.position, ruv = ringG.attributes.uv;
  for (let i = 0; i < rp.count; i++){ const r = Math.hypot(rp.getX(i), rp.getY(i)); ruv.setXY(i, (r - 155) / 95, .5); }
  const ring = new T.Mesh(ringG, new T.MeshBasicMaterial({ map: ringTex, transparent: true, side: T.DoubleSide, fog: false, depthWrite: false }));
  ring.rotation.set(-1.25, .35, .2); giant.add(ring);
  R3.giant = giant;
  R3.shooters = []; R3.nextShooter = 0;
  R3.shooterMat = new T.MeshBasicMaterial({ color: new T.Color(2.5, 2.5, 3), transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false });
  // word planets that orbit the horizon sun
  R3.planets = []; R3.planetGeo = new T.SphereGeometry(1, 14, 10);
  R3.planetRing = new T.RingGeometry(1.5, 2.3, 32);
  // searchlights sweeping the sky from the city
  R3.beams = [];
  const beamG = new T.ConeGeometry(34, 760, 20, 1, true); beamG.rotateX(Math.PI); beamG.translate(0, 380, 0);
  [[120, -230, 0x7dfcff], [380, 260, 0xff5d8f], [640, -280, 0xc79bff], [900, 240, 0x7dfcff], [1200, -250, 0xff5d8f], [-80, 250, 0xc79bff]].forEach(([s, lat, c], i) => {
    const b = new T.Mesh(beamG, new T.MeshBasicMaterial({ color: c, transparent: true, opacity: .075, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }));
    const f = frameAt(s); b.position.set(f.x + f.rx * lat, f.y - 25, f.z + f.rz * lat); b.userData = { ph: i * 1.7, sp: .25 + (i % 3) * .08 }; scene.add(b); R3.beams.push(b); });
  // LED billboards with scrolling marquee text
  R3.boards = [];
  [[250, -1], [600, 1], [870, -1]].forEach(([s, sd]) => {
    const tex = canvasTex(1024, 128, () => {}, true); tex.wrapT = T.ClampToEdgeWrapping;
    const mat = new T.MeshBasicMaterial({ map: tex, toneMapped: false });
    const g = new T.Group(); placeOnTrack(g, s, sd * 16, 0, sd * .45);
    [-6.5, 6.5].forEach(px => { const p = new T.Mesh(new T.BoxGeometry(.5, 9, .5), gantryMat); p.position.set(px, 4.5, 0); g.add(p); });
    const fr = new T.Mesh(new T.BoxGeometry(15, 4.6, .4), gantryMat); fr.position.set(0, 10.6, -.1); g.add(fr);
    const pl = new T.Mesh(new T.PlaneGeometry(14.2, 3.9), mat); pl.position.set(0, 10.6, .12); g.add(pl);
    const edge = new T.Mesh(new T.BoxGeometry(15.2, .12, .12), neonPink); edge.position.set(0, 12.95, .1); g.add(edge);
    scene.add(g); R3.boards.push({ tex, mat });
  });
  // glowing chevron arrows on the road (pulse with the beat)
  const chevTex = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.strokeStyle = '#ffffff'; g.lineWidth = 18; g.lineJoin = 'miter';
    [40, 110, 180].forEach(y => { g.beginPath(); g.moveTo(40, y + 60); g.lineTo(128, y); g.lineTo(216, y + 60); g.stroke(); }); });
  R3.chevMat = new T.MeshBasicMaterial({ map: chevTex, color: new T.Color(.2, 1.6, 1.9), transparent: true, blending: T.AdditiveBlending, depthWrite: false });
  const chevG = new T.PlaneGeometry(3.2, 4.2); chevG.rotateX(-Math.PI / 2);
  const chevs = []; for (let s = 70; s < R_LEN - 20; s += 115) if ([140, 430, 690, 950].every(g2 => Math.abs(g2 - s) > 12)) [-3.5, 0, 3.5].forEach(lat => chevs.push({ s, lat: lat + 1.75 * (lat === 0 ? 0 : 0), up: .05 }));
  scene.add(instanced(chevG, R3.chevMat, chevs.map(c => ({ ...c, lat: c.lat === 0 ? 0 : c.lat }))));
  // sparks / fireworks particle pool
  const NP = 900, spPos = new Float32Array(NP * 3), sc2 = new Float32Array(NP * 3);
  const spG = new T.BufferGeometry(); spG.setAttribute('position', new T.BufferAttribute(spPos, 3)); spG.setAttribute('color', new T.BufferAttribute(sc2, 3));
  R3.sparks = { geo: spG, pos: spPos, col: sc2, vel: new Float32Array(NP * 3), life: new Float32Array(NP), max: new Float32Array(NP), base: new Float32Array(NP * 3), n: NP, next: 0 };
  const spM = new T.Points(spG, new T.PointsMaterial({ size: .32, vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, sizeAttenuation: true }));
  spM.frustumCulled = false; scene.add(spM);
  R3.fireworks = [];
  // light-trail material + word pop-ups
  R3.trailMat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
  R3.pops = [];

  // wind streaks around the camera (Asphalt-style). Soft-ended, and each one is turned to face the camera.
  const stc = document.createElement('canvas'); stc.width = 4; stc.height = 128; const stg = stc.getContext('2d');
  const sgr = stg.createLinearGradient(0, 0, 0, 128); sgr.addColorStop(0, '#000'); sgr.addColorStop(.3, '#fff'); sgr.addColorStop(.75, '#555'); sgr.addColorStop(1, '#000');
  stg.fillStyle = sgr; stg.fillRect(0, 0, 4, 128);
  const sl = new T.PlaneGeometry(1, 1); sl.rotateX(Math.PI / 2);
  R3.lines = new T.InstancedMesh(sl, new T.MeshBasicMaterial({ map: new T.CanvasTexture(stc), color: 0xffffff, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false, toneMapped: false }), 180);
  R3.lines.frustumCulled = false; R3.lines.count = 0;
  R3.lineData = Array.from({ length: 180 }, () => newStreak({}, -Math.random() * 45));
  camera.add(R3.lines);
  // air trails off the back corners of your car, nitro shockwaves
  R3.air = { N: 18, hist: [], meshes: [0, 1].map(() => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(18 * 6), 3)); g.setAttribute('color', new T.BufferAttribute(new Float32Array(18 * 6), 3));
    const idx = []; for (let i = 0; i < 17; i++){ const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(idx);
    const m = new T.Mesh(g, R3.trailMat); m.frustumCulled = false; scene.add(m); return m; }) };
  R3.waves = []; R3.waveGeo = new T.RingGeometry(.86, 1, 56);
  // NFS-style wheel FX: comic wing texture + cartoon smoke puffs (pool)
  R3.wingTex = wingTexture(T); R3.puffTex = puffTexture(T);
  R3.puffs = Array.from({ length: 80 }, () => { const sp = new T.Sprite(new T.SpriteMaterial({ map: R3.puffTex, transparent: true, depthWrite: false, opacity: 0 })); sp.visible = false; scene.add(sp);
    return { sp, life: 0, max: 1, v: new T.Vector3(), s0: 1, s1: 2 }; });
  R3.puffNext = 0;

  // post-processing: bloom + vignette/chromatic aberration
  const composer = new PP.EffectComposer(renderer); R3.composer = composer;
  composer.addPass(new PP.RenderPass(scene, camera));
  R3.bloom = new PP.UnrealBloomPass(new T.Vector2(256, 256), .62, .42, .82); composer.addPass(R3.bloom);
  R3.fx = new PP.ShaderPass({ uniforms: { tDiffuse: { value: null }, uCA: { value: .0015 }, uVig: { value: 1.05 }, uBlur: { value: 0 }, uTint: { value: new T.Color(.35, .85, 1) }, uTintAmt: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uCA; uniform float uVig; uniform float uBlur; uniform vec3 uTint; uniform float uTintAmt; varying vec2 vUv;
      void main(){ vec2 d = vUv - .5; float r2 = dot(d,d);
        vec3 c = vec3(texture2D(tDiffuse, vUv + d * uCA * 8.).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - d * uCA * 8.).b);
        if (uBlur > .001){
          // zoom blur towards the horizon; fades out around the car (lower middle) so it stays sharp
          vec2 dd = vUv - vec2(.5, .56);
          float m = smoothstep(.01, .14, dot(dd, dd)) * smoothstep(.35, .8, length((vUv - vec2(.5, .24)) * vec2(1.5, 2.6)));
          vec3 acc = c; float ws = 1.;
          for (int i = 1; i < 6; i++){ float t = float(i) / 5.; float w = 1. - t * .6; acc += texture2D(tDiffuse, vUv - dd * uBlur * m * t).rgb * w; ws += w; }
          c = acc / ws;
        }
        c += uTint * uTintAmt * smoothstep(.06, .4, r2);
        c *= 1. - r2 * uVig; gl_FragColor = vec4(c, 1.); }` });
  composer.addPass(R3.fx); composer.addPass(new PP.OutputPass());

  R3.resize = () => {
    const mobile = innerWidth < 700, scale = Math.min(devicePixelRatio || 1, 2) * (mobile ? .5 : .55);
    renderer.setPixelRatio(scale); renderer.setSize(innerWidth, innerHeight, false);
    composer.setPixelRatio(scale); composer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  };
  R3.resize(); addEventListener('resize', () => R3.ok && R3.resize());
  R3.tmp = new T.Vector3();
}

/* ---------------- cars ----------------
   Three original supercar designs, built as lofted bodies (cross-sections along the length):
   0 = GT       rear-engine coupe: wide hips, long fastback, ducktail, full-width LED bar
   1 = SUPER    mid-engine: short cabin, side intakes, hood vents, big wing, quad round lights
   2 = HYPER    wedge hypercar: very low, swan-neck wing, shark fin, chevron lights, centre exhausts
   Model axes: +x forward, +y up, +z right. Length ~4.7 m, width ~2.1 m.                       */
const CAR_SPECS = [
  { w: [[-2.3,.86],[-2.15,.96],[-1.45,1.05],[-.7,.97],[.4,.95],[1.35,1.0],[2.0,.92],[2.3,.74]],
    belt: [[-2.3,.8],[-2.1,.93],[-1.3,.96],[.95,.85],[1.6,.75],[2.3,.56]],
    roof: [[-1.6,.96],[-1.0,1.17],[-.3,1.29],[.4,1.27],[1.0,.87]], cab: [-1.6, 1.0] },
  { w: [[-2.3,.9],[-2.1,1.0],[-1.45,1.08],[-.6,.98],[.5,.94],[1.35,1.0],[2.05,.9],[2.32,.7]],
    belt: [[-2.3,.84],[-2.05,.91],[-1.2,.93],[.85,.8],[1.7,.66],[2.32,.5]],
    roof: [[-1.25,.94],[-.75,1.1],[-.1,1.2],[.45,1.17],[1.05,.81]], cab: [-1.25, 1.05] },
  { w: [[-2.35,.95],[-2.1,1.04],[-1.4,1.1],[-.5,1.0],[.6,.95],[1.4,1.0],[2.1,.86],[2.4,.64]],
    belt: [[-2.35,.87],[-2.0,.9],[-1.0,.88],[.9,.74],[1.8,.6],[2.4,.44]],
    roof: [[-1.05,.89],[-.6,1.05],[0,1.13],[.5,1.09],[1.15,.75]], cab: [-1.05, 1.15] }
];
const WHEEL_X = [-1.42, 1.38], WHEEL_R = .37, BODY_B = .2;
function lerpKeys(keys, x){
  if (x <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (x <= keys[i][0]){ const [x0, y0] = keys[i - 1], [x1, y1] = keys[i], k = (x - x0) / (x1 - x0), e = k * k * (3 - 2 * k); return y0 + (y1 - y0) * e; }
  return keys[keys.length - 1][1];
}
const archK = x => Math.max(...WHEEL_X.map(c => Math.exp(-Math.pow((x - c) / .4, 4))));   // 1 at the wheels, 0 elsewhere
const RING_V = Array.from({ length: 15 }, (_, i) => i / 14);
function bodyRing(spec, x){
  const w = lerpKeys(spec.w, x), h = lerpKeys(spec.belt, x), k = archK(x), inset = w * (1 - .27 * k), b = BODY_B + k * .02;
  const R = [[w * .86 - k * .2, b], [inset * .98, b + .12], [inset, .56], [w, .62], [w * .99, (.62 + h) / 2 + .02], [w * .9, h - .035], [w * .6, h]];
  return [...R.map(([z, y]) => [-z, y]), [0, h + .018], ...R.slice().reverse()];
}
function cabinRing(spec, x){
  const w = lerpKeys(spec.w, x), h = lerpKeys(spec.belt, x), r = Math.max(h, lerpKeys(spec.roof, x));
  const zb = w * .72, zt = w * .5 * Math.min(1, .55 + (r - h) * 2.2);
  return [[-zb, h - .015], [-zt, r], [zt, r], [zb, h - .015]];
}
function loftGeo(xs, ringFn, vArr, x0, L, closed){
  const T = R3.T, pos = [], uv = [], idx = []; let n = 0;
  xs.forEach((x, i) => {
    const ring = ringFn(x); n = ring.length;
    ring.forEach(([z, y], j) => { pos.push(x, y, z); uv.push((x - x0) / L, vArr ? vArr[j] : j / (ring.length - 1)); });
    if (i){ const a = (i - 1) * n, b = i * n, lim = closed ? n : n - 1;
      for (let j = 0; j < lim; j++){ const j2 = (j + 1) % n; idx.push(a + j, a + j2, b + j, a + j2, b + j2, b + j); } }
  });
  if (closed){ // end caps with their own vertices (sharp edges)
    [[0, -1], [xs.length - 1, 1]].forEach(([si, dir]) => {
      const ring = ringFn(xs[si]), base = pos.length / 3, x = xs[si];
      const cy = ring.reduce((s, p) => s + p[1], 0) / ring.length;
      pos.push(x, cy, 0); uv.push((x - x0) / L, .5);
      ring.forEach(([z, y]) => { pos.push(x, y, z); uv.push((x - x0) / L, .5); });
      for (let j = 0; j < ring.length; j++){ const j2 = (j + 1) % ring.length; if (dir > 0) idx.push(base, base + 1 + j, base + 1 + j2); else idx.push(base, base + 1 + j2, base + 1 + j); }
    });
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function liveryTex(color, style){
  const T = R3.T, base = new T.Color(color), hsl = {}; base.getHSL(hsl);
  const accent = new T.Color().setHSL((hsl.h + .5) % 1, .85, .58).getStyle(), light = hsl.l > .62;
  const stripe = light ? '#14121c' : '#f4f2ff';
  return canvasTex(512, 256, (g, W, H) => {
    g.fillStyle = base.getStyle(); g.fillRect(0, 0, W, H);
    // subtle panel shading + carbon sills (rows 0–2.5 and 11.5–14 of 14)
    const sill = (y0, y1) => { g.fillStyle = '#101014'; g.fillRect(0, y0, W, y1 - y0); g.fillStyle = '#1c1c24'; for (let x = 0; x < W; x += 4) for (let y = y0; y < y1; y += 4) if ((x + y) % 8 === 0) g.fillRect(x, y, 2, 2); };
    sill(0, H * 2.5 / 14); sill(H * 11.5 / 14, H);
    // twin racing stripes over the top (row 7 = centre line)
    const c = H * 7 / 14;
    if (style !== 2){ g.fillStyle = stripe; g.fillRect(0, c - 17, W, 11); g.fillRect(0, c + 6, W, 11); g.fillStyle = accent; g.fillRect(0, c - 19, W, 2); g.fillRect(0, c + 17, W, 2); }
    else { g.fillStyle = stripe; g.fillRect(0, c - 5, W, 10); g.fillStyle = accent; g.fillRect(0, c - 8, W, 2); g.fillRect(0, c + 6, W, 2); }
    // side "speed slash" graphics on both flanks (rows ~3–5 and ~9–11)
    [[3.1, 5.2], [8.8, 10.9]].forEach(([a, b]) => { const y0 = H * a / 14, y1 = H * b / 14;
      const gr = g.createLinearGradient(W * .08, 0, W * .62, 0); gr.addColorStop(0, accent); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.beginPath(); g.moveTo(W * .06, y0); g.lineTo(W * .62, y0 + (y1 - y0) * .55); g.lineTo(W * .62, y0 + (y1 - y0) * .7); g.lineTo(W * .06, y1); g.fill();
      g.fillStyle = stripe; g.fillRect(W * .05, (y0 + y1) / 2 - 1, W * .7, 2); });
  });
}
function makeCar(color, style){
  const T = R3.T, spec = CAR_SPECS[style % 3], car = new T.Group(), model = new T.Group(); car.add(model); model.rotation.y = Math.PI / 2;
  const col = new T.Color(color), x0 = -2.4, L = 4.8;
  const paint = new T.MeshPhysicalMaterial({ map: liveryTex(color, style), metalness: .45, roughness: .28, clearcoat: 1, clearcoatRoughness: .07 });
  paint.map.flipY = false; paint.map.needsUpdate = true;
  const carbon = new T.MeshStandardMaterial({ color: 0x0c0c10, metalness: .5, roughness: .45 });
  const chrome = new T.MeshStandardMaterial({ color: 0xd8dbe8, metalness: 1, roughness: .18 });
  const glassM = new T.MeshPhysicalMaterial({ color: 0x05060f, metalness: .9, roughness: .05, clearcoat: 1 });
  const red = new T.MeshBasicMaterial({ color: new T.Color(5, .22, .28) }), redDim = new T.MeshBasicMaterial({ color: new T.Color(1.4, .05, .08) });
  const white = new T.MeshBasicMaterial({ color: new T.Color(3.2, 3.2, 3.6) }), neon = new T.MeshBasicMaterial({ color: col.clone().multiplyScalar(2.8) });
  const xEnd = spec.w[0][0], xFront = spec.w[spec.w.length - 1][0];
  const add = (geo, mat, x, y, z, rx, ry, rz) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx || 0, ry || 0, rz || 0); model.add(m); return m; };
  const belt = x => lerpKeys(spec.belt, x), wid = x => lerpKeys(spec.w, x);
  // body + cabin
  const xs = []; for (let i = 0; i <= 46; i++) xs.push(xEnd + (xFront - xEnd) * i / 46);
  model.add(new T.Mesh(loftGeo(xs, x => bodyRing(spec, x), RING_V, x0, L, true), paint));
  const cxs = []; for (let i = 0; i <= 18; i++) cxs.push(spec.cab[0] + (spec.cab[1] - spec.cab[0]) * i / 18);
  model.add(new T.Mesh(loftGeo(cxs, x => cabinRing(spec, x), null, x0, L, false), glassM));
  // painted roof panel (stripes continue over the roof)
  const roofRing = x => { const r = cabinRing(spec, x); return [[r[1][0] * .9, r[1][1] + .006], [r[2][0] * .9, r[2][1] + .006]]; };
  const rxs = cxs.filter(x => x > spec.cab[0] + .45 && x < spec.cab[1] - .35);
  model.add(new T.Mesh(loftGeo(rxs, roofRing, [6.1 / 14, 7.9 / 14], x0, L, false), paint));
  // wheels: rounded tyres, 5-spoke rims, brake discs + calipers (calipers don't spin)
  const tyreG = new T.LatheGeometry([[.24, -.16], [.33, -.165], [.36, -.14], [WHEEL_R, -.07], [WHEEL_R, .07], [.36, .14], [.33, .165], [.24, .16]].map(([r, y]) => new T.Vector2(r, y)), 22); tyreG.rotateX(Math.PI / 2);
  const tyreM = new T.MeshStandardMaterial({ color: 0x0a0a0d, roughness: .85 });
  const rimM = style === 1 ? chrome : new T.MeshStandardMaterial({ color: style === 2 ? 0x1b1c24 : 0x9aa0b4, metalness: 1, roughness: .25 });
  const caliperM = new T.MeshStandardMaterial({ color: style === 0 ? 0xffd23f : style === 1 ? 0xe01a2a : 0x3ee6c4, roughness: .4, emissive: style === 2 ? 0x0a5048 : 0x000000 });
  const discG = new T.CylinderGeometry(.24, .24, .025, 20); discG.rotateX(Math.PI / 2);
  const barrel = new T.CylinderGeometry(.255, .255, .2, 20, 1, true); barrel.rotateX(Math.PI / 2);
  const spokeG = new T.BoxGeometry(.055, .21, .03), capG = new T.CylinderGeometry(.06, .06, .04, 12); capG.rotateX(Math.PI / 2);
  const wheels = [], holders = [];
  [[WHEEL_X[0], 1], [WHEEL_X[0], -1], [WHEEL_X[1], 1], [WHEEL_X[1], -1]].forEach(([wx, side]) => {
    const holder = new T.Group(); holder.position.set(wx, WHEEL_R, side * .86); holder.scale.z = side; model.add(holder);
    const disc = new T.Mesh(discG, new T.MeshStandardMaterial({ color: 0x4a4c58, metalness: .8, roughness: .35 })); disc.position.z = .02; holder.add(disc);
    const cal = new T.Mesh(new T.BoxGeometry(.13, .1, .07), caliperM); cal.position.set(-.13, .12, .05); cal.rotation.z = .5; holder.add(cal);
    const spin = new T.Group(); holder.add(spin);
    spin.add(new T.Mesh(tyreG, tyreM));
    const br = new T.Mesh(barrel, rimM); br.position.z = .02; spin.add(br);
    for (let k = 0; k < 5; k++){ const s = new T.Mesh(spokeG, rimM); const a = k / 5 * Math.PI * 2; s.position.set(Math.sin(a) * .13, Math.cos(a) * .13, .12); s.rotation.z = -a; spin.add(s); }
    const cap = new T.Mesh(capG, rimM); cap.position.z = .13; spin.add(cap);
    wheels.push(spin); holders.push(holder);
  });
  // front: splitter, angular LED headlights
  add(new T.BoxGeometry(.32, .03, 1.75), carbon, xFront - .12, BODY_B + .01, 0);
  [-1, 1].forEach(sd => { const hl = add(new T.BoxGeometry(.06, .045, .36), white, xFront - .2, belt(xFront - .2) - .06, sd * .58, 0, sd * .38, 0);
    add(new T.BoxGeometry(.05, .03, .2), white, xFront - .28, belt(xFront - .28) - .13, sd * .66, 0, sd * .5, 0); });
  // mirrors
  [-1, 1].forEach(sd => { const mx = spec.cab[1] - .32, my = belt(mx) + .07, mz = sd * (wid(mx) * .72 + .1);
    add(new T.BoxGeometry(.1, .025, .14), carbon, mx, my, mz - sd * .05); add(new T.BoxGeometry(.18, .09, .13), paint, mx - .02, my + .05, mz + sd * .02); });
  // side neon skirts
  [-1, 1].forEach(sd => add(new T.BoxGeometry(2.0, .028, .02), neon, -.05, BODY_B + .06, sd * (wid(0) * .985)));
  // rear: diffuser with fins
  const rx = xEnd - .01, rb = belt(xEnd);
  add(new T.BoxGeometry(.3, .22, 1.62), carbon, rx + .1, BODY_B + .1, 0);
  for (let k = -2; k <= 2; k++) add(new T.BoxGeometry(.32, .2, .025), carbon, rx - .02, BODY_B + .08, k * .3, 0, 0, -.25);
  add(new T.BoxGeometry(.03, .05, .06), red, rx - .02, BODY_B + .2, 0);                                            // rain light
  // tail lights by style
  if (style === 0){ add(new T.BoxGeometry(.04, .045, 1.7), red, rx - .01, rb - .07, 0); [-1, 1].forEach(sd => add(new T.BoxGeometry(.04, .14, .07), red, rx - .01, rb - .1, sd * .82));
    add(new T.BoxGeometry(.03, .08, 1.5), redDim, rx, rb - .15, 0); }
  if (style === 1){ const lamp = new T.CylinderGeometry(.075, .075, .04, 16); lamp.rotateZ(Math.PI / 2);
    [-.72, -.46, .46, .72].forEach(z => { add(lamp, red, rx - .01, rb - .12, z); add(new T.TorusGeometry(.08, .012, 6, 16), chrome, rx - .02, rb - .12, z, 0, Math.PI / 2, 0); }); }
  if (style === 2){ [-1, 1].forEach(sd => { add(new T.BoxGeometry(.04, .045, .42), red, rx - .01, rb - .07, sd * .6, -.4 * sd, 0, 0); add(new T.BoxGeometry(.04, .045, .42), red, rx - .01, rb - .19, sd * .66, -.4 * sd, 0, 0); });
    add(new T.BoxGeometry(.04, .03, .5), red, rx - .01, rb - .1, 0); }
  // exhaust tips
  const tipG = new T.CylinderGeometry(.06, .07, .16, 14, 1, true); tipG.rotateZ(Math.PI / 2);
  const holeG = new T.CircleGeometry(.05, 12); holeG.rotateY(-Math.PI / 2);
  const tips = style === 0 ? [[-.13, .34], [.13, .34]] : style === 1 ? [[-.62, .33], [-.46, .33], [.46, .33], [.62, .33]] : [[-.14, .58], [.14, .58]];
  tips.forEach(([z, y]) => { add(tipG, chrome, rx - .05, y, z); add(holeG, new T.MeshBasicMaterial({ color: 0x050505 }), rx - .12, y, z); });
  // style extras
  if (style === 0){
    add(new T.BoxGeometry(.4, .05, 1.72), paint, xEnd + .22, rb + .07, 0, 0, 0, .16);                               // ducktail
    for (let k = 0; k < 6; k++) add(new T.BoxGeometry(.03, .012, .9), carbon, xEnd + .55 + k * .09, belt(xEnd + .55 + k * .09) + .01, 0);   // engine louvres
  }
  if (style === 1){
    [-1, 1].forEach(sd => { add(new T.BoxGeometry(.7, .24, .06), carbon, -.85, .66, sd * (wid(-.85) - .02), 0, sd * .12, 0); });   // side intakes
    [-1, 1].forEach(sd => add(new T.BoxGeometry(.5, .012, .2), carbon, 1.45, belt(1.45) + .006, sd * .34));                     // hood vents
    [-1, 1].forEach(sd => add(new T.BoxGeometry(.3, .32, .05), carbon, -1.95, rb + .17, sd * .5, 0, 0, -.3));                    // wing stands
    add(new T.BoxGeometry(.48, .05, 2.02), carbon, -2.06, rb + .34, 0, 0, 0, -.1);                                              // wing
    [-1, 1].forEach(sd => { add(new T.BoxGeometry(.56, .26, .03), carbon, -2.06, rb + .3, sd * 1.02); add(new T.BoxGeometry(.56, .02, .035), neon, -2.06, rb + .44, sd * 1.02); });
  }
  if (style === 2){
    [-1, 1].forEach(sd => { add(new T.BoxGeometry(.8, .26, .06), carbon, -.6, .64, sd * (wid(-.6) - .02), 0, sd * .15, 0); });
    add(new T.BoxGeometry(1.25, .16, .022), paint, -1.25, belt(-1.25) + .14, 0, 0, 0, .1);                                    // shark fin
    [-1, 1].forEach(sd => add(new T.BoxGeometry(.08, .5, .05), carbon, -2.02, rb + .3, sd * .45, 0, 0, .35));                    // swan necks
    add(new T.BoxGeometry(.56, .06, 2.12), carbon, -2.12, rb + .55, 0, 0, 0, -.12);
    [-1, 1].forEach(sd => { add(new T.BoxGeometry(.62, .34, .03), carbon, -2.12, rb + .48, sd * 1.07); add(new T.BoxGeometry(.62, .02, .035), neon, -2.12, rb + .66, sd * 1.07); });
    add(new T.BoxGeometry(.06, .02, 2.0), red, -2.38, rb + .57, 0);                                                            // wing light blade
  }
  // underglow: real light + additive glow on the road + taillight reflection
  const light = new T.PointLight(col, 7, 9, 1.6); light.position.set(0, .35, 0); car.add(light);
  const glowG = new T.PlaneGeometry(3.6, 6.4); glowG.rotateX(-Math.PI / 2);
  const glow = new T.Mesh(glowG, new T.MeshBasicMaterial({ map: R3.glowTex, color: col.clone().multiplyScalar(1.4), transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
  glow.position.y = .06; car.add(glow);
  const reflG = new T.PlaneGeometry(1.9, 5); reflG.rotateX(-Math.PI / 2);
  const refl = new T.Mesh(reflG, new T.MeshBasicMaterial({ map: R3.glowTex, color: new T.Color(.9, .05, .08), transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
  refl.position.set(0, .07, 4.2); car.add(refl);
  // exhaust flames from the tips
  const flameMat = new T.MeshBasicMaterial({ color: new T.Color(4, 1.6, .4), transparent: true, opacity: .9, blending: T.AdditiveBlending, depthWrite: false });
  const fg = new T.ConeGeometry(.1, 1, 8); fg.rotateZ(Math.PI / 2); fg.translate(-.5, 0, 0);
  const flames = tips.map(([z, y]) => { const f = new T.Mesh(fg, flameMat); f.position.set(rx - .12, y, z); f.visible = false; model.add(f); return f; });
  // NFS-style wheel FX: neon rim rings (while boosting) and comic wings (on a boost burst)
  const rimMat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false });
  const rimG = new T.TorusGeometry(WHEEL_R + .012, .03, 6, 28);
  const wingMat = new T.MeshBasicMaterial({ map: R3.wingTex, transparent: true, side: T.DoubleSide, depthWrite: false, toneMapped: false });
  const wingG = new T.PlaneGeometry(1.7, .85); wingG.translate(-.8, .4, 0);          // sweeps back (-x) and up from the wheel
  const rims = [], wings = [];
  holders.forEach((h, i) => {
    const r = new T.Mesh(rimG, rimMat); r.position.z = .17; h.add(r); rims.push(r);
    const wp = new T.Group(); wp.position.set(0, .05, .28); wp.rotation.y = .75; h.add(wp);   // splayed outwards so it reads from behind
    const w = new T.Mesh(wingG, wingMat); w.visible = false; wp.add(w); wings.push({ g: wp, m: w, rear: i < 2 }); });
  return { car, wheels, flames, flameMat, light, glow, holders, rims, rimMat, wings, wingMat, fx: { last: 0, wingT: -1e9, col: '#ffffff' } };
}

// pixel-comic feather wing, pivot at the bottom-left (the wheel), sweeping back and up
function wingTexture(T){
  const c = document.createElement('canvas'); c.width = 64; c.height = 32; const g = c.getContext('2d');
  // three solid blades fanning back and up from the pivot (bottom-left)
  const blades = [[[2, 30], [24, 20], [63, 2], [50, 14], [20, 30]], [[2, 30], [26, 24], [56, 13], [44, 22], [18, 31]], [[2, 31], [24, 27], [46, 22], [34, 29], [14, 31]]];
  const path = pts => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); g.quadraticCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1]); g.quadraticCurveTo(pts[3][0], pts[3][1], pts[4][0], pts[4][1]); g.closePath(); };
  g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = '#160c30';
  blades.forEach(b => { path(b); g.stroke(); });
  blades.forEach((b, i) => { path(b); g.fillStyle = i === 0 ? '#ffffff' : i === 1 ? '#e8e4ff' : '#cfc8ff'; g.fill(); });
  g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.5;
  blades.forEach(b => { g.beginPath(); g.moveTo(b[0][0] + 4, b[0][1] - 1); g.quadraticCurveTo(b[1][0], b[1][1] - 1, b[2][0] - 2, b[2][1] + 1); g.stroke(); });
  const t = new T.CanvasTexture(c); t.magFilter = t.minFilter = T.NearestFilter; t.generateMipmaps = false; t.colorSpace = T.SRGBColorSpace; return t;
}
// cartoon smoke cloud with a dark outline
function puffTexture(T){
  const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d');
  const B = [[16, 19, 8], [9, 21, 5.5], [23, 21, 5.5], [12, 14, 5.5], [20, 13, 5]];
  g.fillStyle = '#2a1a4a'; B.forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r + 1.6, 0, 7); g.fill(); });
  g.fillStyle = '#ffffff'; B.forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); });
  g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(150,125,230,.55)'; B.forEach(([x, y, r]) => { g.beginPath(); g.arc(x + 1.5, y + 2.8, r * .75, 0, 7); g.fill(); });
  const t = new T.CanvasTexture(c); t.magFilter = t.minFilter = T.NearestFilter; t.generateMipmaps = false; t.colorSpace = T.SRGBColorSpace; return t;
}
function puffEmit(x, y, z, vx, vy, vz, col, life, s0, s1){
  const P = R3.puffs[R3.puffNext]; R3.puffNext = (R3.puffNext + 1) % R3.puffs.length;
  P.sp.position.set(x, y, z); P.v.set(vx, vy, vz); P.life = P.max = life; P.s0 = s0; P.s1 = s1;
  P.sp.material.color.set(col); P.sp.visible = true; P.sp.scale.setScalar(s0);
}

function newStreak(L, z){
  let a; do { a = Math.random() * 6.283; } while (a > 4.2 && a < 5.2);          // not straight below the camera, where your car is
  L.a = a; L.r = 2.2 + Math.random() * 3.4; L.z = z; L.w = .03 + Math.random() * .06; L.len = .6 + Math.random() * .9;
  return L;
}

/* ---------------- per race ---------------- */
async function setupRace3D(){
  const T = R3.T, scene = R3.scene;
  R3.cars.forEach(c => scene.remove(c.car)); R3.cars.clear();
  RACE.cars.forEach((c, i) => { const m = makeCar(c.color, c.style); scene.add(m.car); R3.cars.set(c.id, m); });
  // sign texture: the core word in neon
  try { await document.fonts.load('80px "Press Start 2P"'); } catch(e){}
  const cv2 = R3.signTex.image, g = cv2.getContext('2d'), w = cv2.width, h = cv2.height, word = RACE.word.w.toUpperCase();
  g.fillStyle = '#0a0720'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#ff2f8f'; g.lineWidth = 10; g.shadowColor = '#ff2f8f'; g.shadowBlur = 24; g.strokeRect(14, 14, w - 28, h - 28);
  g.font = '28px "Press Start 2P", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowBlur = 12; g.fillStyle = '#7dfcff'; g.shadowColor = '#3ee6c4';
  g.fillText(RACE.packName && RACE.packName.length < 30 ? RACE.packName : 'CORE WORD', w / 2, 58);
  const fs = Math.min(110, Math.floor(880 / Math.max(4, word.length)));
  g.font = `${fs}px "Press Start 2P", monospace`; g.shadowColor = '#ff2f8f'; g.shadowBlur = 34; g.fillStyle = '#fff0f8'; g.fillText(word, w / 2, h / 2 + 30);
  R3.signTex.needsUpdate = true;
  r3Reset(); drawBoards();
  R3.camPos = null; R3.fovKick = 0;
  R3.active = true; document.body.classList.add('racing3d');
  R3.resize();
}
function stop3D(){
  if (!R3.ok) return;
  R3.active = false; document.body.classList.remove('racing3d');
  try { R3.renderer.setRenderTarget(null); R3.renderer.clear(); } catch(e){}
  R3.cars.forEach(c => R3.scene.remove(c.car)); R3.cars.clear();
}

/* ---------------- render ---------------- */
function render3D(t, dt){
  const T = R3.T, cam = R3.camera, me = RACE.me, s = dt / 1000;
  // cars
  RACE.cars.forEach(c => {
    const m = R3.cars.get(c.id); if (!m) return;
    const f = frameAt(c.d);
    m.car.position.set(f.x + f.rx * c.x, f.y, f.z + f.rz * c.x);
    m.car.rotation.set(Math.atan(f.slope) * .9, -f.h, 0, 'YXZ');
    m.wheels.forEach(w => w.rotation.z -= c.v * s / .38);
    const fl = c.flame;
    m.flames.forEach(fm => { fm.visible = fl > .04; fm.scale.set(.35 + fl * (c.nitro ? .55 : .4) * (.75 + Math.random() * .5), .7 + fl * .35, .7 + fl * .35); });
    if (fl > .04) m.flameMat.color.setRGB(c.nitro ? .5 : 1.6, c.nitro ? .28 : .6, c.nitro ? 1.5 : .15);
    m.light.intensity = 6 + fl * 5;
    // wheel wings: burst out on a boost (yours via r3Word, everyone else when their flame jumps)
    const now = performance.now(), F = m.fx;
    if (c !== me && fl > .55 && F.last < .35){ F.wingT = now; F.col = c.color; }
    F.last = fl;
    if (fl > .6 && now - F.wingT > 600 && now - F.wingT < 3000) F.wingT = Math.min(F.wingT + dt, now - 600);   // hold while the flame burns
    const wk = (now - F.wingT) / 1600;
    if (wk >= 0 && wk < 1){
      const e = 1 - Math.pow(1 - Math.min(1, wk / .14), 3);
      m.wingMat.color.set(F.col); m.wingMat.opacity = wk < .7 ? 1 : 1 - (wk - .7) / .3;
      m.wings.forEach((w, i) => { w.m.visible = true; w.g.scale.setScalar(.15 + e * (w.rear ? 1.3 : .9)); w.g.rotation.x = Math.sin(now / 50 + i * 1.7) * .2 * (1 - wk); });
    } else if (m.wings[0].m.visible) m.wings.forEach(w => w.m.visible = false);
    // neon rims while boosting
    m.rimMat.opacity = Math.min(.75, fl * .8); if (fl > .03) m.rimMat.color.set(c === me && wk < 2 ? F.col : c.color);
  });
  // chase camera
  const cf = frameAt(me.d - 7.4), lf = frameAt(me.d + 12);
  const want = new T.Vector3(cf.x + cf.rx * me.x * .85, cf.y + 2.75, cf.z + cf.rz * me.x * .85);
  if (!R3.camPos) R3.camPos = want.clone();
  R3.camPos.lerp(want, 1 - Math.exp(-s * 22));
  cam.position.copy(R3.camPos);
  if (RACE.shake > 0){ const k = Math.min(1, RACE.shake / 400) * .16; cam.position.x += (Math.random() - .5) * k; cam.position.y += (Math.random() - .5) * k; }
  RACE.shake = Math.max(0, RACE.shake - dt);
  { const vib = Math.min(1, Math.max(0, me.v - 14) / 60) * (me.nitro && me.flame > .3 ? .07 : .028);   // engine/road vibration at speed
    cam.position.x += (Math.random() - .5) * vib; cam.position.y += (Math.random() - .5) * vib; }
  cam.lookAt(lf.x + lf.rx * me.x * .7, lf.y + 1.1, lf.z + lf.rz * me.x * .7);
  cam.rotation.z += (frameAt(me.d + 30).h - frameAt(me.d).h) * -.35;            // lean into curves
  if (me.flame > .6 && me.nitro) R3.fovKick = Math.min(10, R3.fovKick + s * 60);
  R3.fovKick = Math.max(0, R3.fovKick - s * 6);
  cam.fov = Math.min(88, 60 + Math.max(0, me.v - 12) * .26 + R3.fovKick * .7); cam.updateProjectionMatrix();
  R3.sky.position.copy(cam.position);
  // wind streaks: start at normal speed, more / longer / cyan on nitro
  const sp = Math.max(0, me.v - 30), vk = Math.max(0, me.v - 7), nit = me.nitro && me.flame > .3, o = new T.Object3D();
  const op = Math.min(nit ? .62 : .75, .12 + vk / 30) * (RACE.phase === 'go' || RACE.phase === 'done' ? 1 : 0);
  R3.lines.material.opacity = op; R3.lines.material.color.set(nit ? 0x9fe8ff : 0xffffff);
  R3.lines.count = op > .01 && vk > 0 ? (nit ? 160 : Math.min(150, 70 + (vk * 2.4 | 0))) : 0;
  for (let i = 0; i < R3.lines.count; i++){ const L = R3.lineData[i];
    L.z += me.v * s * 1.7; if (L.z > 3) newStreak(L, -42 - Math.random() * 8);
    o.position.set(Math.cos(L.a) * L.r, Math.sin(L.a) * L.r * .8, L.z); o.rotation.set(0, 0, L.a + Math.PI / 2);
    o.scale.set(L.w * (nit ? 1.2 : 1), 1, (2.5 + vk * .16) * (nit ? 1.4 : 1) * L.len); o.updateMatrix(); R3.lines.setMatrixAt(i, o.matrix); }
  R3.lines.instanceMatrix.needsUpdate = true;
  // post FX: motion blur grows with speed (and jumps on nitro), cyan glow at the edges during nitro
  const U = R3.fx.uniforms;
  R3.dtAvg = (R3.dtAvg || 16) * .95 + Math.min(100, dt) * .05;            // slow device: drop the blur, keep everything else
  const blurOK = R3.dtAvg < 28;
  U.uBlur.value += ((blurOK ? Math.min(.04, vk / 1100) + (nit ? Math.min(.03, .025 * me.flame) : 0) : 0) - U.uBlur.value) * Math.min(1, s * 6);
  U.uTintAmt.value += ((nit ? Math.min(.16, .14 * me.flame) : 0) - U.uTintAmt.value) * Math.min(1, s * 8);
  U.uCA.value = .0008 + Math.min(.0022, sp / 25000) + R3.fovKick * .00012;
  R3.bloom.strength = .6 + (me.nitro ? me.flame * .18 : 0);
  renderFX(t, s, me, cam);
  R3.composer.render(s);
  // name tags
  RACE.cars.forEach(c => { if (!c.lbl) return; const m = R3.cars.get(c.id); if (!m) return;
    const v = R3.tmp.copy(m.car.position); v.y += 2.1; v.project(cam);
    const dist = m.car.position.distanceTo(cam.position);
    if (v.z > 1 || dist > 260){ c.lbl.style.opacity = 0; return; }
    c.lbl.style.opacity = 1;
    c.lbl.style.transform = `translate(${(v.x + 1) / 2 * innerWidth}px,${Math.max(120, (1 - v.y) / 2 * innerHeight)}px) translate(-50%,-100%)`; });
}

/* ---------------- race FX (ORBIT sun, word planets, trails, sparks, pops, beat pulse) ---------------- */
function drawSunTex(word){
  const cv = R3.sunTex.image, g = cv.getContext('2d'), W = cv.width, c = W / 2, r = W * .46;
  g.clearRect(0, 0, W, W);
  g.save(); g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.clip();
  const gr = g.createLinearGradient(0, c - r, 0, c + r); gr.addColorStop(0, '#fff6b0'); gr.addColorStop(.42, '#ffb03a'); gr.addColorStop(.75, '#ff4f7b'); gr.addColorStop(1, '#c2186b');
  g.fillStyle = gr; g.fillRect(0, 0, W, W);
  for (let k = 0; k < 7; k++){ const y = c + r * .12 + k * k * 4.2 + k * 14, hh = 3 + k * 2.2; g.clearRect(0, y, W, hh); }   // synthwave cuts
  g.restore();
  // core word across the sun (pixel font)
  const txt = word.toUpperCase(), fs = Math.min(64, Math.floor(r * 1.75 / Math.max(4, txt.length)));
  g.font = `${fs}px "Press Start 2P", monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 10; g.strokeStyle = 'rgba(255,248,200,.85)'; g.strokeText(txt, c, c - r * .2); g.fillStyle = '#3a0a4a'; g.fillText(txt, c, c - r * .2);
  R3.sunTex.needsUpdate = true;
}
function r3Reset(){
  const T = R3.T;
  R3.planets.forEach(p => R3.sky.remove(p.g)); R3.planets = [];
  R3.pops.forEach(p => R3.scene.remove(p.sp)); R3.pops = [];
  R3.fireworks = []; R3.sparks.life.fill(0);
  R3.air.hist = [];
  R3.waves.forEach(w => { R3.scene.remove(w.ring, w.halo); w.ring.material.dispose(); w.halo.material.dispose(); }); R3.waves = [];
  R3.trails && R3.trails.forEach(tr => [...tr.meshes, ...(tr.tyre || [])].forEach(m => R3.scene.remove(m)));
  R3.puffs.forEach(P => { P.life = 0; P.sp.visible = false; });
  R3.trails = new Map();
  RACE.cars.forEach(c => {
    const N = 26, meshes = [-1, 1].map(() => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 2 * 3), 3)); g.setAttribute('color', new T.BufferAttribute(new Float32Array(N * 2 * 3), 3));
      const idx = []; for (let i = 0; i < N - 1; i++){ const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(idx);
      const m = new T.Mesh(g, R3.trailMat); m.frustumCulled = false; R3.scene.add(m); return m; });
    const tyre = [-1, 1].map(() => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 2 * 3), 3)); g.setAttribute('color', new T.BufferAttribute(new Float32Array(N * 2 * 3), 3));
      const idx = []; for (let i = 0; i < N - 1; i++){ const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(idx);
      const m = new T.Mesh(g, R3.trailMat); m.frustumCulled = false; R3.scene.add(m); return m; });
    R3.trails.set(c.id, { meshes, tyre, thist: [], hist: [], N, col: new T.Color(c.color) });
  });
  drawSunTex(RACE.word.w);
  R3.lastPos = 0;
}
function sparkEmit(x, y, z, vx, vy, vz, r, g, b, life){
  const S = R3.sparks, i = S.next; S.next = (S.next + 1) % S.n;
  S.pos[i * 3] = x; S.pos[i * 3 + 1] = y; S.pos[i * 3 + 2] = z; S.vel[i * 3] = vx; S.vel[i * 3 + 1] = vy; S.vel[i * 3 + 2] = vz;
  S.base[i * 3] = r; S.base[i * 3 + 1] = g; S.base[i * 3 + 2] = b; S.life[i] = life; S.max[i] = life;
}
// a typed word: pops up above your car, then launches a planet into orbit around the horizon sun
function r3Word(e, b){
  if (!R3.active) return; const T = R3.T, m = R3.cars.get(RACE.me.id); if (!m) return;
  const tier = TIER(e.s), col = new T.Color(b.nitro ? '#c79bff' : tier.c);
  // 3D pop-up label
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 160; const g = cv.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '26px "Press Start 2P", monospace'; g.fillStyle = b.col; g.shadowColor = b.col; g.shadowBlur = 16; g.fillText(b.nm + '!', 256, 40);
  g.font = `${Math.min(44, Math.floor(900 / Math.max(6, e.name.length)))}px "Press Start 2P", monospace`; g.fillStyle = '#fff8f0'; g.shadowColor = '#000'; g.shadowBlur = 0;
  g.lineWidth = 8; g.strokeStyle = '#120a2a'; g.strokeText(e.name.toUpperCase(), 256, 104); g.fillText(e.name.toUpperCase(), 256, 104);
  const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace;
  const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
  sp.scale.set(6.4, 2, 1); sp.position.copy(m.car.position); sp.position.y += 2.6; R3.scene.add(sp);
  R3.pops.push({ sp, t0: performance.now(), car: m.car });
  // planet: flies from the car up into orbit around the sun
  const pg = new T.Group(), size = 6 + e.s / 100 * 12;
  pg.add(new T.Mesh(R3.planetGeo, new T.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.6), fog: false })));
  const gl2 = new T.Sprite(new T.SpriteMaterial({ map: R3.glowTex, color: col.clone().multiplyScalar(.8), transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })); gl2.scale.set(3, 3, 1); pg.add(gl2);
  if (e.rank && e.rank <= 3){ const rm = new T.Mesh(R3.planetRing, new T.MeshBasicMaterial({ color: new T.Color(2.2, 2, 1.4), side: T.DoubleSide, fog: false })); rm.rotation.x = -1.2; pg.add(rm); }
  pg.scale.setScalar(.4); R3.sky.add(pg);
  const from = m.car.position.clone().sub(R3.camera.position); from.y += 2;
  R3.planets.push({ g: pg, t0: performance.now(), from, size, ang: Math.random() * 6.28, rad: 250 + Math.random() * 160, spd: (.25 + Math.random() * .25) * (Math.random() < .5 ? -1 : 1), tilt: (Math.random() - .5) * .8 });
  if (b.dv >= 24){
    m.fx.wingT = performance.now(); m.fx.col = b.col;
    const wc = new T.Color(b.col), big = !!b.nitro, cp = m.car.position;
    const ring = new T.Mesh(R3.waveGeo, new T.MeshBasicMaterial({ color: wc.clone().multiplyScalar(2.4), transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }));
    ring.rotation.x = -Math.PI / 2; R3.scene.add(ring);
    const halo = new T.Sprite(new T.SpriteMaterial({ map: R3.glowTex, color: wc.clone().multiplyScalar(.9), transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })); R3.scene.add(halo);
    R3.waves.push({ ring, halo, car: m.car, big, t0: performance.now() });
    for (let k = 0; k < (big ? 60 : 30); k++){ const a = Math.random() * 6.283, v = 8 + Math.random() * (big ? 12 : 7);
      sparkEmit(cp.x, cp.y + .5, cp.z, Math.cos(a) * v, 1 + Math.random() * 3, Math.sin(a) * v, wc.r * 3, wc.g * 3, wc.b * 3, .45 + Math.random() * .35); }
  }
  if (b.nitro){ const fl = $('#raceFlash'); if (fl){ fl.style.setProperty('--fc', b.col); fl.classList.remove('on'); void fl.offsetWidth; fl.classList.add('on'); } }
}
function r3Fireworks(){
  if (!R3.active) return; const now = performance.now();
  for (let k = 0; k < 14; k++) R3.fireworks.push({ at: now + k * 230 + Math.random() * 150, s: R_LEN + 6 + Math.random() * 30, lat: (Math.random() - .5) * 34, h: 14 + Math.random() * 18, col: ['#ff5d8f', '#3ee6c4', '#ffd23f', '#c79bff', '#7dfcff'][k % 5] });
}
function beatPulse(){
  if (typeof RA === 'undefined' || !RA.ctx || !RA.kicks || !RA.kicks.length) return 0;
  const at = RA.ctx.currentTime; let last = -1e9; for (const k of RA.kicks) if (k <= at && k > last) last = k;
  return Math.exp(-(at - last) * 7);
}
function renderFX(t, s, me, cam){
  const T = R3.T, now = performance.now(), pulse = beatPulse();
  // beat-synced neon
  R3.neonPink.color.setRGB(3.2 * (.55 + pulse * .8), .35 * (.55 + pulse * .8), 1.4 * (.55 + pulse * .8));
  R3.neonCyan.color.setRGB(.3 * (.6 + pulse * .6), 2.4 * (.6 + pulse * .6), 2.6 * (.6 + pulse * .6));
  R3.lampMat.color.setRGB(4 * (.8 + pulse * .4), 2.4 * (.8 + pulse * .4), 1.1);
  R3.signMat.color.setScalar(.7 + pulse * .55);
  R3.chevMat.color.setRGB(.2 + pulse * .6, 1.2 + pulse * 1.6, 1.5 + pulse * 1.6);
  R3.beaconMat.color.setRGB(Math.sin(t / 380) > .3 ? 4 : .4, .3, .4);
  R3.bloom.strength += pulse * .16;
  // sun position: toward the finish line, far away (moves with the sky)
  const fin = frameAt(R_LEN + 400), d = R3.sunDir.set(fin.x - cam.position.x, 0, fin.z - cam.position.z);
  if (d.lengthSq() > 1) d.normalize(); const S = R3.sun.position.copy(d).multiplyScalar(1250); S.y = 150 + Math.sin(t / 2500) * 4;
  R3.sunGlow.position.copy(S).addScaledVector(d, 20); R3.sunGlow.material.opacity = .55 + pulse * .25;
  R3.sun.scale.setScalar(430 * (1 + pulse * .025));
  R3.giant.rotation.y += s * .02;
  // word planets
  const up = new T.Vector3(0, 1, 0), right = new T.Vector3().crossVectors(d, up).normalize();
  R3.planets.forEach(p => {
    const k = Math.min(1, (now - p.t0) / 1500), e = 1 - Math.pow(1 - k, 3);
    p.ang += p.spd * s;
    const orbit = S.clone().addScaledVector(right, Math.cos(p.ang) * p.rad).addScaledVector(up, Math.sin(p.ang) * p.rad * .32 + Math.cos(p.ang) * p.rad * p.tilt * .3).addScaledVector(d, Math.sin(p.ang) * p.rad * -.5);
    if (k < 1){ const mid = p.from.clone().lerp(orbit, .5); mid.y += 220; const a = p.from.clone().lerp(mid, e), b = mid.clone().lerp(orbit, e); p.g.position.copy(a.lerp(b, e)); p.g.scale.setScalar(.4 + (p.size - .4) * e); }
    else { p.g.position.copy(orbit); p.g.scale.setScalar(p.size); }
  });
  // pop-up labels rise and fade
  R3.pops = R3.pops.filter(p => { const k = (now - p.t0) / 1300; if (k >= 1){ R3.scene.remove(p.sp); p.sp.material.map.dispose(); p.sp.material.dispose(); return false; }
    p.sp.position.copy(p.car.position); p.sp.position.y += 2.6 + k * 3.2; p.sp.material.opacity = k < .7 ? 1 : 1 - (k - .7) / .3; const sc = k < .12 ? .6 + k / .12 * .4 : 1; p.sp.scale.set(6.4 * sc, 2 * sc, 1); return true; });
  // light trails (taillight streaks; car colour on nitro)
  RACE.cars.forEach(c => {
    const tr = R3.trails.get(c.id), m = R3.cars.get(c.id); if (!tr || !m) return;
    const f = frameAt(c.d), base = m.car.position;
    tr.hist.unshift({ t: now, p: [-1, 1].map(sd => [base.x - f.fx * 2.3 + f.rx * sd * .66, base.y + .8, base.z - f.fz * 2.3 + f.rz * sd * .66]) });
    const life = c === RACE.me ? (c.nitro && c.flame > .3 ? 140 : 0) : 320;           // your own trail stays short so it doesn't streak into the camera
    tr.hist = tr.hist.filter((h, i) => i === 0 || now - h.t < life).slice(0, tr.N);
    const v = Math.min(1, c.v / 60), nit = c.nitro && c.flame > .3;
    tr.meshes.forEach((mesh, side) => {
      const P = mesh.geometry.attributes.position, C = mesh.geometry.attributes.color, H = tr.hist;
      for (let i = 0; i < tr.N; i++){ const h = H[Math.min(i, H.length - 1)], [x, y, z] = h.p[side], fade = (1 - i / tr.N) * v * (H.length > 1 ? 1 : 0);
        P.setXYZ(i * 2, x, y - .05, z); P.setXYZ(i * 2 + 1, x, y + .05, z);
        const r = nit ? tr.col.r * 2.2 : 2.6, gg = nit ? tr.col.g * 2.2 : .12, bb = nit ? tr.col.b * 2.2 : .2;
        C.setXYZ(i * 2, r * fade, gg * fade, bb * fade); C.setXYZ(i * 2 + 1, r * fade, gg * fade, bb * fade); }
      P.needsUpdate = true; C.needsUpdate = true; });
  });
  // sparks: exhausts while boosting, tyres at high speed
  RACE.cars.forEach(c => {
    if (c.flame < .15 && c.v < 55) return; const m = R3.cars.get(c.id); if (!m) return;
    const f = frameAt(c.d), p = m.car.position, n = c.flame > .15 ? (c.nitro ? 4 : 2) : 1;
    for (let k = 0; k < n; k++){
      const side = Math.random() < .5 ? -1 : 1, nitro = c.nitro && c.flame > .3;
      const x = p.x - f.fx * 2.4 + f.rx * side * (.3 + Math.random() * .4), z = p.z - f.fz * 2.4 + f.rz * side * (.3 + Math.random() * .4);
      const bk = -(4 + Math.random() * 6);
      if (c.flame > .15) sparkEmit(x, p.y + .4, z, f.fx * bk + (Math.random() - .5) * 2, 1 + Math.random() * 2.5, f.fz * bk + (Math.random() - .5) * 2, nitro ? 1.6 : 3, nitro ? .9 : 1.4, nitro ? 3.2 : .3, .5 + Math.random() * .3);
      else sparkEmit(x, p.y + .1, z, f.fx * bk + (Math.random() - .5) * 3, .5 + Math.random() * 1.5, f.fz * bk + (Math.random() - .5) * 3, 1.8, 1.8, 2.6, .25 + Math.random() * .2);
    }
  });
  // neon tyre trails on the asphalt + cartoon smoke off the rear tyres (NFS Unbound style)
  RACE.cars.forEach(c => {
    const tr = R3.trails.get(c.id), m = R3.cars.get(c.id); if (!tr || !m || !tr.tyre) return;
    const f = frameAt(c.d), p = m.car.position, boost = c.flame > .15, col = c === RACE.me && (now - m.fx.wingT) < 2500 ? new T.Color(m.fx.col) : tr.col;
    const wheel = sd => [p.x - f.fx * 1.42 + f.rx * sd * .86, p.y + .03, p.z - f.fz * 1.42 + f.rz * sd * .86];
    tr.thist.unshift({ t: now, w: [-1, 1].map(wheel) });
    const life = boost ? 450 : c.v > 50 ? 170 : 0, inten = boost ? Math.min(.85, c.flame * .6 + .25) : Math.min(.35, (c.v - 50) / 60);
    tr.thist = tr.thist.filter((h, i) => i === 0 || now - h.t < life).slice(0, tr.N);
    tr.tyre.forEach((mesh, side) => { const P = mesh.geometry.attributes.position, C = mesh.geometry.attributes.color, H = tr.thist;
      for (let i = 0; i < tr.N; i++){ const h = H[Math.min(i, H.length - 1)], [x, y, z] = h.w[side], fd = (1 - i / tr.N) * inten * (H.length > 1 ? 1 : 0) * .9;
        P.setXYZ(i * 2, x - f.rx * .11, y, z - f.rz * .11); P.setXYZ(i * 2 + 1, x + f.rx * .11, y, z + f.rz * .11);
        C.setXYZ(i * 2, col.r * fd, col.g * fd, col.b * fd); C.setXYZ(i * 2 + 1, col.r * fd, col.g * fd, col.b * fd); }
      P.needsUpdate = true; C.needsUpdate = true; });
    // smoke: only for cars near you, mostly while boosting
    if (Math.abs(c.d - RACE.me.d) < 70 && (boost || c.v > 55)){
      const mine = c === RACE.me, rate = boost ? (mine ? .35 : .3) : .06;
      [-1, 1].forEach(sd => { if (Math.random() > rate) return; const [x, y, z] = wheel(sd), out = (Math.random() * .8 + .3) * sd;
        const tint = new T.Color('#ffffff').lerp(col, boost ? .35 : .1);
        const carry = c.v * (mine ? .96 : .88);
        puffEmit(x + f.rx * out * .3, y + .25, z + f.rz * out * .3, f.rx * out * 1.6 + f.fx * carry, .7 + Math.random() * .8, f.rz * out * 1.6 + f.fz * carry, tint, (mine ? .45 : .55) + Math.random() * .3, .45, (mine ? 1.2 : 1.7) + Math.random() * (mine ? .5 : .9)); });
    }
  });
  R3.puffs.forEach(P => { if (P.life <= 0) return; P.life -= s; if (P.life <= 0){ P.sp.visible = false; return; }
    const k = 1 - P.life / P.max; P.sp.position.addScaledVector(P.v, s); P.sp.scale.setScalar(P.s0 + (P.s1 - P.s0) * (1 - Math.pow(1 - k, 2)));
    P.sp.material.opacity = (k < .15 ? k / .15 : 1 - (k - .15) / .85) * .9; });
  // air trails peeling off the back corners of your car
  { const A = R3.air, c = RACE.me, m = R3.cars.get(c.id);
    if (m){ const f = frameAt(c.d), p = m.car.position, nit = c.nitro && c.flame > .3;
      const k = Math.min(1, Math.max(0, (c.v - 12) / 30)) + (nit ? .6 : 0);
      A.hist.unshift({ t: now, p: [-1, 1].map(sd => [p.x - f.fx * 1.95 + f.rx * sd * 1.0, p.y + .92, p.z - f.fz * 1.95 + f.rz * sd * 1.0]) });
      A.hist = A.hist.filter((h, i) => i === 0 || now - h.t < 230).slice(0, A.N);
      A.meshes.forEach((mesh, side) => { const P = mesh.geometry.attributes.position, C = mesh.geometry.attributes.color, H = A.hist;
        for (let i = 0; i < A.N; i++){ const h = H[Math.min(i, H.length - 1)], [x, y, z] = h.p[side], fd = (1 - i / A.N) * k * (H.length > 1 ? 1 : 0) * 1.3;
          P.setXYZ(i * 2, x, y - .018, z); P.setXYZ(i * 2 + 1, x, y + .018, z);
          const r = nit ? .7 : 1.6, g = nit ? 1.7 : 1.6, b = nit ? 2.2 : 1.8;
          C.setXYZ(i * 2, r * fd, g * fd, b * fd); C.setXYZ(i * 2 + 1, r * fd, g * fd, b * fd); }
        P.needsUpdate = true; C.needsUpdate = true; }); } }
  // wind particles: specks in the air ahead that whip past at speed
  { const c = RACE.me, nit = c.nitro && c.flame > .3;
    if (c.v > 10 && RACE.phase === 'go'){ const n = Math.min(7, .6 + (c.v - 10) / 10 + (nit ? 3 : 0)); let cnt = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
      while (cnt-- > 0){ const f = frameAt(c.d + 16 + Math.random() * 44), lat = (Math.random() - .5) * 15, h = .25 + Math.random() * 4.2, br = .45 + Math.random() * .6;
        sparkEmit(f.x + f.rx * lat, f.y + h, f.z + f.rz * lat, 0, 2.6, 0, (nit ? .55 : 1) * br, (nit ? 1.25 : 1) * br, (nit ? 1.9 : 1.15) * br, .9 + Math.random() * .4); } } }
  // boost shockwaves: a ring along the road and a flash around the car
  R3.waves = R3.waves.filter(w => { const k = (now - w.t0) / (w.big ? 650 : 460);
    if (k >= 1){ R3.scene.remove(w.ring, w.halo); w.ring.material.dispose(); w.halo.material.dispose(); return false; }
    const e = 1 - Math.pow(1 - k, 3), cp = w.car.position;
    w.ring.position.set(cp.x, cp.y + .15, cp.z); w.ring.scale.setScalar(1 + e * (w.big ? 17 : 10)); w.ring.material.opacity = 1 - k;
    w.halo.position.set(cp.x, cp.y + .9, cp.z); w.halo.scale.setScalar(2.5 + e * (w.big ? 6 : 4)); w.halo.material.opacity = (1 - k) * (1 - k) * .5;
    return true; });
  // fireworks
  R3.fireworks = R3.fireworks.filter(fw => { if (now < fw.at) return true; const f = frameAt(fw.s), c = new T.Color(fw.col);
    for (let k = 0; k < 70; k++){ const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, sp = 9 + Math.random() * 6, rr = Math.sqrt(1 - u * u);
      sparkEmit(f.x + f.rx * fw.lat, f.y + fw.h, f.z + f.rz * fw.lat, Math.cos(a) * rr * sp, u * sp + 3, Math.sin(a) * rr * sp, c.r * 3, c.g * 3, c.b * 3, 1.2 + Math.random() * .6); }
    if (typeof raCrash === 'function' && RA.ctx) { const tt = RA.ctx.currentTime; raNoise(tt, .5, 'lowpass', 900, .7, .25); }
    return false; });
  const SP = R3.sparks;
  for (let i = 0; i < SP.n; i++){ if (SP.life[i] <= 0){ SP.col[i * 3] = SP.col[i * 3 + 1] = SP.col[i * 3 + 2] = 0; continue; }
    SP.life[i] -= s; SP.vel[i * 3 + 1] -= 9 * s * .6;
    SP.pos[i * 3] += SP.vel[i * 3] * s; SP.pos[i * 3 + 1] += SP.vel[i * 3 + 1] * s; SP.pos[i * 3 + 2] += SP.vel[i * 3 + 2] * s;
    const k = Math.max(0, SP.life[i] / SP.max[i]); SP.col[i * 3] = SP.base[i * 3] * k; SP.col[i * 3 + 1] = SP.base[i * 3 + 1] * k; SP.col[i * 3 + 2] = SP.base[i * 3 + 2] * k; }
  SP.geo.attributes.position.needsUpdate = true; SP.geo.attributes.color.needsUpdate = true;
  // searchlights sweep
  R3.beams.forEach(b => { const u = b.userData; b.rotation.z = Math.sin(t / 1000 * u.sp + u.ph) * .5; b.rotation.x = Math.cos(t / 1000 * u.sp * .8 + u.ph) * .3; b.material.opacity = .06 + pulse * .03; });
  // shooting stars
  if (now > R3.nextShooter){ R3.nextShooter = now + 1800 + Math.random() * 2600;
    const st = new T.Mesh(new T.PlaneGeometry(60, 1.6), R3.shooterMat); const a = Math.random() * Math.PI * 2;
    st.position.set(Math.cos(a) * 900, 420 + Math.random() * 300, Math.sin(a) * 900); st.lookAt(0, 0, 0); st.userData = { t0: now, v: new T.Vector3((Math.random() - .5) * 900, -260, (Math.random() - .5) * 900) }; R3.sky.add(st); R3.shooters.push(st); }
  R3.shooters = R3.shooters.filter(st => { const k = (now - st.userData.t0) / 900; if (k >= 1){ R3.sky.remove(st); st.geometry.dispose(); return false; }
    st.position.addScaledVector(st.userData.v, s); st.lookAt(st.position.clone().add(st.userData.v)); st.rotateY(Math.PI / 2); st.scale.x = 1 - k * .6; return true; });
  // billboard marquees
  R3.boards.forEach((bd, i) => { bd.tex.offset.x = (t / 1000 * (.06 + i * .015)) % 1; bd.mat.color.setScalar(.85 + pulse * .35); });
}
function drawBoards(){
  const name = (RACE.me && RACE.me.name) || 'YOU', word = RACE.word.w.toUpperCase();
  const lines = [`ORBIT RACE  ★  CORE WORD: ${word}  ★  TOP 3 = MEGA NITRO  ★  `, `TYPE FAST  ★  THINK CLOSE  ★  GO ${name.toUpperCase()}!  ★  `, `NEXT EXIT: ${word}  ★  NITRO = TOP 10  ★  NO BRAKES  ★  `];
  R3.boards.forEach((bd, i) => { const cv = bd.tex.image, g = cv.getContext('2d'), W = cv.width, H = cv.height;
    g.fillStyle = '#07051a'; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,.06)'; for (let x = 0; x < W; x += 6) for (let y = 0; y < H; y += 6) g.fillRect(x, y, 3, 3);
    g.font = '40px "Press Start 2P", monospace'; g.textBaseline = 'middle'; g.fillStyle = ['#7dfcff', '#ff5d8f', '#ffd23f'][i]; g.shadowColor = g.fillStyle; g.shadowBlur = 14;
    const txt = lines[i % 3].repeat(3); g.fillText(txt, 8, H / 2 + 3); g.shadowBlur = 0; bd.tex.needsUpdate = true; });
}
