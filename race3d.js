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
  if (R3.flatOn) return { x, y: 0, z, h, fx: Math.sin(h), fz: -Math.cos(h), rx: Math.cos(h), rz: Math.sin(h), slope: 0 };   // boat races: water is flat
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

  const roadW = new T.Group(); R3.roadW = roadW; scene.add(roadW);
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
  roadW.add(road);
  roadW.add(new T.Mesh(ribbon(-10.5, -7.6, -.06, TR_S0, TR_S1, 4, 8), new T.MeshStandardMaterial({ color: 0x0e0c16, roughness: .9 })));
  roadW.add(new T.Mesh(ribbon(7.6, 10.5, -.06, TR_S0, TR_S1, 4, 8), new T.MeshStandardMaterial({ color: 0x0e0c16, roughness: .9 })));
  // neon edge lines + finish/start checker
  const neonPink = new T.MeshBasicMaterial({ color: new T.Color(3.2, .35, 1.4) }), neonCyan = new T.MeshBasicMaterial({ color: new T.Color(.3, 2.4, 2.6) });
  R3.neonPink = neonPink; R3.neonCyan = neonCyan;
  roadW.add(new T.Mesh(ribbon(-7.62, -7.42, .05, TR_S0, TR_S1, 2, 8), neonPink));
  roadW.add(new T.Mesh(ribbon(7.42, 7.62, .05, TR_S0, TR_S1, 2, 8), neonPink));
  const checker = canvasTex(256, 32, (g, w, h) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++){ g.fillStyle = (i + j) % 2 ? '#f4f0ff' : '#101018'; g.fillRect(i * 16, j * 16, 16, 16); } });
  const fin = new T.Mesh(ribbon(-7.6, 7.6, .04, R_LEN - 1, R_LEN + 1, 2, 2), new T.MeshStandardMaterial({ map: checker, roughness: .5 })); roadW.add(fin);
  const startLine = new T.Mesh(ribbon(-7.6, 7.6, .04, -.5, .5, 1, 1), new T.MeshBasicMaterial({ color: 0xeeeeff })); roadW.add(startLine);
  // synthwave grid ground
  const grid = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#07051a'; g.fillRect(0, 0, w, h); g.fillStyle = '#5b1a7a'; g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 3, h); g.fillStyle = 'rgba(255,60,180,.5)'; g.fillRect(0, 0, w, 1); g.fillRect(0, 0, 1, h); }, true);
  [[-420, -10.5], [10.5, 420]].forEach(([a, b]) => { const gm = new T.Mesh(ribbon(a, b, -1.6, TR_S0, TR_S1, 6, 14, (b - a) / 14), new T.MeshBasicMaterial({ map: grid, color: 0xb070ff })); roadW.add(gm); });
  const emb = new T.MeshStandardMaterial({ color: 0x120f22, roughness: .9, side: T.DoubleSide });
  roadW.add(new T.Mesh(wall(-10.5, -1.6, -.06, TR_S0, TR_S1, 4), emb)); roadW.add(new T.Mesh(wall(10.5, -1.6, -.06, TR_S0, TR_S1, 4), emb));
  // guardrails: metal band + glowing top line + posts
  const metal = new T.MeshStandardMaterial({ color: 0x9aa0bb, metalness: .85, roughness: .3, side: T.DoubleSide });
  [-1, 1].forEach(sd => {
    roadW.add(new T.Mesh(wall(8.4 * sd, .45, .85, TR_S0, TR_S1, 3), metal));
    roadW.add(new T.Mesh(ribbon(8.4 * sd - .06, 8.4 * sd + .06, .88, TR_S0, TR_S1, 3, 8), neonCyan));
  });
  const posts = []; for (let s = TR_S0; s < TR_S1; s += 4){ posts.push({ s, lat: -8.4, up: .45 }); posts.push({ s, lat: 8.4, up: .45 }); }
  roadW.add(instanced(new T.BoxGeometry(.12, .9, .12), new T.MeshStandardMaterial({ color: 0x55586e, metalness: .7, roughness: .4 }), posts));
  // street lamps (poles + arms + glowing heads) with light pools + wet reflections on the road
  const lamps = []; for (let s = -100; s < TR_S1; s += 36){ lamps.push({ s, lat: -9.6 }); lamps.push({ s: s + 18, lat: 9.6 }); }
  const poleMat = new T.MeshStandardMaterial({ color: 0x2a2838, metalness: .6, roughness: .5 });
  roadW.add(instanced(new T.BoxGeometry(.22, 8, .22), poleMat, lamps.map(l => ({ ...l, up: 4 }))));
  roadW.add(instanced(new T.BoxGeometry(2.6, .16, .16), poleMat, lamps.map(l => ({ s: l.s, lat: l.lat - Math.sign(l.lat) * 1.2, up: 7.9 }))));
  R3.lampMat = new T.MeshBasicMaterial({ color: new T.Color(4, 2.4, 1.1) });
  roadW.add(instanced(new T.BoxGeometry(.9, .14, .45), R3.lampMat, lamps.map(l => ({ s: l.s, lat: l.lat - Math.sign(l.lat) * 2.3, up: 7.78 }))));
  const poolMat = new T.MeshBasicMaterial({ map: glowTex, color: new T.Color(.5, .26, .1), transparent: true, blending: T.AdditiveBlending, depthWrite: false });
  const pool = new T.PlaneGeometry(11, 11); pool.rotateX(-Math.PI / 2);
  roadW.add(instanced(pool, poolMat, lamps.map(l => ({ s: l.s, lat: l.lat - Math.sign(l.lat) * 3.2, up: .06 }))));
  const streakMat = new T.MeshBasicMaterial({ map: glowTex, color: new T.Color(.32, .17, .07), transparent: true, blending: T.AdditiveBlending, depthWrite: false });
  const streak = new T.PlaneGeometry(1.4, 16); streak.rotateX(-Math.PI / 2);
  roadW.add(instanced(streak, streakMat, lamps.map(l => ({ s: l.s - 8, lat: l.lat - Math.sign(l.lat) * 2.9, up: .07 }))));
  // overpasses
  const deckMat = new T.MeshStandardMaterial({ color: 0x1b1930, roughness: .8 }), stripMat = new T.MeshBasicMaterial({ color: new T.Color(3.5, 1.9, .7) }), cyanStrip = new T.MeshBasicMaterial({ color: new T.Color(.3, 2, 2.4) });
  [300, 560, 820, 1300].forEach(s => {
    const g = new T.Group(); placeOnTrack(g, s, 0, 0);
    const deck = new T.Mesh(new T.BoxGeometry(90, 1.4, 10), deckMat); deck.position.y = 8.2; g.add(deck);
    [-14, 14, -30, 30].forEach(px => { const p = new T.Mesh(new T.BoxGeometry(1.6, 8, 1.6), deckMat); p.position.set(px, 4, 0); g.add(p); });
    const l1 = new T.Mesh(new T.BoxGeometry(90, .14, .14), stripMat); l1.position.set(0, 7.45, 5.05); g.add(l1);
    const l2 = new T.Mesh(new T.BoxGeometry(90, .12, .12), cyanStrip); l2.position.set(0, 8.95, 5.05); g.add(l2);
    for (let px = -40; px <= 40; px += 6.5){ const b = new T.Mesh(new T.BoxGeometry(.5, .2, .3), stripMat); b.position.set(px, 7.4, -4.8); g.add(b); }
    roadW.add(g);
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
    roadW.add(g); return g;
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
  const towerMat = new T.MeshStandardMaterial({ color: 0x0b0a18, emissive: 0xffffff, emissiveMap: win, emissiveIntensity: .75, roughness: .9 });
  roadW.add(instanced(new T.BoxGeometry(1, 1, 1), towerMat, towers));
  // antenna beacons on the tallest towers
  const beacons = towers.filter(t => t.sy > 120).map(t => ({ s: t.s, lat: t.lat, up: t.sy - 28 + 2 }));
  R3.beaconMat = new T.MeshBasicMaterial({ color: new T.Color(4, .3, .4) });
  if (beacons.length) roadW.add(instanced(new T.SphereGeometry(1.6, 8, 6), R3.beaconMat, beacons));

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
    roadW.add(g); R3.boards.push({ tex, mat });
  });
  // glowing chevron arrows on the road (pulse with the beat)
  const chevTex = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.strokeStyle = '#ffffff'; g.lineWidth = 18; g.lineJoin = 'miter';
    [40, 110, 180].forEach(y => { g.beginPath(); g.moveTo(40, y + 60); g.lineTo(128, y); g.lineTo(216, y + 60); g.stroke(); }); });
  R3.chevMat = new T.MeshBasicMaterial({ map: chevTex, color: new T.Color(.2, 1.6, 1.9), transparent: true, blending: T.AdditiveBlending, depthWrite: false });
  const chevG = new T.PlaneGeometry(3.2, 4.2); chevG.rotateX(-Math.PI / 2);
  const chevs = []; for (let s = 70; s < R_LEN - 20; s += 115) if ([140, 430, 690, 950].every(g2 => Math.abs(g2 - s) > 12)) [-3.5, 0, 3.5].forEach(lat => chevs.push({ s, lat: lat + 1.75 * (lat === 0 ? 0 : 0), up: .05 }));
  roadW.add(instanced(chevG, R3.chevMat, chevs.map(c => ({ ...c, lat: c.lat === 0 ? 0 : c.lat }))));
  // ======== SEA course (boat races): the same route laid flat across open water at night ========
  // Built once next to the road world; setupRace3D shows one or the other.
  const seaW = new T.Group(); R3.seaW = seaW; seaW.visible = false; scene.add(seaW);
  R3.flatOn = true;
  // water: one big plane that follows the camera, shaded from world position so it never seams
  R3.waterMat = new T.ShaderMaterial({ uniforms: { uT: { value: 0 }, uCam: { value: new T.Vector3() }, uFog: { value: scene.fog.color.clone() } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uT; uniform vec3 uCam; uniform vec3 uFog; varying vec3 vW;
      void main(){ vec2 p = vW.xz;
        float w1 = sin(p.x * .23 + uT * 1.1 + sin(p.y * .17) * 2.) * sin(p.y * .29 - uT * .9 + sin(p.x * .13) * 1.7);
        float w2 = sin(p.x * 1.1 - uT * 2.3 + p.y * .63) * sin(p.y * .97 + uT * 1.9 - p.x * .2);
        float w3 = sin(p.x * 2.9 + uT * 3.1 - p.y * 1.7) * sin(p.y * 3.3 - uT * 2.7 + p.x * .4);
        vec3 V = vW - uCam; float dist = length(V); V /= dist;
        float fres = pow(1. - abs(V.y), 9.);
        vec3 c = mix(vec3(.002, .008, .03), vec3(.008, .03, .075), .5 + w1 * .3 + w2 * .2);
        c += vec3(.42, .1, .36) * fres * .35;                                      // the pink horizon glow mirrored on the water
        float sp = smoothstep(.86, .995, w2 * .5 + .5) * smoothstep(.7, 1., w3 * .5 + .5);
        c += vec3(.35, .7, .9) * sp * (.12 + fres * .4);                           // glints on the wave tops
        c += vec3(.05, .16, .22) * smoothstep(.85, 1., w3) * .25;
        float f = 1. - exp(-pow(dist * .0036, 2.));
        gl_FragColor = vec4(mix(c, uFog, f), 1.); }` });
  const wpG = new T.PlaneGeometry(3200, 3200, 1, 1); wpG.rotateX(-Math.PI / 2);
  R3.water = new T.Mesh(wpG, R3.waterMat); R3.water.frustumCulled = false; seaW.add(R3.water);
  // lane ropes + buoys (alternating pink / cyan) with their reflections streaking across the water
  [-1, 1].forEach(sd => seaW.add(new T.Mesh(ribbon(7.6 * sd - .06, 7.6 * sd + .06, .07, TR_S0, TR_S1, 2, 8), neonPink)));
  const buoyG = new T.SphereGeometry(.45, 12, 8), buoys = [[], []];
  for (let s = TR_S0, k = 0; s < TR_S1; s += 9, k++) buoys[k & 1].push({ s, lat: -8.7, up: .08 }, { s, lat: 8.7, up: .08 });
  seaW.add(instanced(buoyG, neonPink, buoys[0])); seaW.add(instanced(buoyG, neonCyan, buoys[1]));
  const bReflG = new T.PlaneGeometry(.9, 7); bReflG.rotateX(-Math.PI / 2);
  [[buoys[0], 0xff4fa0], [buoys[1], 0x3ee6c4]].forEach(([list, c]) => seaW.add(instanced(bReflG,
    new T.MeshBasicMaterial({ map: glowTex, color: new T.Color(c).multiplyScalar(.55), transparent: true, blending: T.AdditiveBlending, depthWrite: false }), list.map(b => ({ ...b, s: b.s - 3.3, up: .03 })))));
  // start + finish lines floating on the water
  seaW.add(new T.Mesh(ribbon(-8.7, 8.7, .05, R_LEN - 1, R_LEN + 1, 2, 2), fin.material));
  seaW.add(new T.Mesh(ribbon(-8.7, 8.7, .05, -.5, .5, 1, 1), startLine.material));
  // floating gates with the core word, on pontoons ringed in neon
  const pontoonMat = new T.MeshStandardMaterial({ color: 0x1d1a33, roughness: .55, metalness: .35 });
  const seaGate = (s, mat) => { const g = new T.Group(); placeOnTrack(g, s, 0, 0);
    [-10.4, 10.4].forEach(px => { const p = new T.Mesh(new T.BoxGeometry(.5, 9.4, .5), gantryMat); p.position.set(px, 4.6, 0); g.add(p);
      const pt = new T.Mesh(new T.CylinderGeometry(1.2, 1.3, 1.2, 14), pontoonMat); pt.position.set(px, .1, 0); g.add(pt);
      const ring = new T.Mesh(new T.TorusGeometry(1.24, .07, 6, 28), neonCyan); ring.rotation.x = Math.PI / 2; ring.position.set(px, .55, 0); g.add(ring); });
    const beam = new T.Mesh(new T.BoxGeometry(21.4, .6, .6), gantryMat); beam.position.y = 8.9; g.add(beam);
    const sign = new T.Mesh(new T.PlaneGeometry(11, 2.75), mat); sign.position.set(0, 10.5, .35); g.add(sign);
    const frame = new T.Mesh(new T.BoxGeometry(11.4, 3.1, .2), gantryMat); frame.position.set(0, 10.5, .2); g.add(frame);
    seaW.add(g); };
  [140, 430, 690, 950].forEach(s => seaGate(s, signMat));
  seaGate(R_LEN, new T.MeshBasicMaterial({ map: finTex, toneMapped: false }));
  // neon hoops arching over the course (they pulse with the beat)
  R3.hoopMat = new T.MeshBasicMaterial({ color: new T.Color(.3, 2.2, 2.6) });
  const hoops = []; for (let s = 70; s < R_LEN - 20; s += 115) if ([140, 430, 690, 950].every(g2 => Math.abs(g2 - s) > 14)) hoops.push({ s, lat: 0, up: 0 });
  seaW.add(instanced(new T.TorusGeometry(9.6, .17, 6, 56, Math.PI), R3.hoopMat, hoops));
  // big arch bridges over the water
  [300, 820, 1300].forEach(s => { const g = new T.Group(); placeOnTrack(g, s, 0, 0);
    const deck = new T.Mesh(new T.BoxGeometry(170, 1.6, 11), deckMat); deck.position.y = 16; g.add(deck);
    [-24, 24, -64, 64].forEach(px => { const p = new T.Mesh(new T.BoxGeometry(2.6, 19, 2.6), deckMat); p.position.set(px, 6.5, 0); g.add(p); });
    [-1, 1].forEach(sd => { const arch = new T.Mesh(new T.TorusGeometry(24, .5, 6, 48, Math.PI), deckMat); arch.position.set(0, 16.8, sd * 5); arch.scale.y = .5; g.add(arch);
      const glow = new T.Mesh(new T.TorusGeometry(24, .12, 4, 48, Math.PI), sd < 0 ? neonPink : neonCyan); glow.position.set(0, 16.8, sd * 5.5); glow.scale.y = .5; g.add(glow); });
    const l1 = new T.Mesh(new T.BoxGeometry(170, .14, .14), stripMat); l1.position.set(0, 15.2, 5.6); g.add(l1);
    const l2 = new T.Mesh(new T.BoxGeometry(170, .12, .12), cyanStrip); l2.position.set(0, 16.85, 5.6); g.add(l2);
    seaW.add(g); });
  // islands, kept well clear of the course (checked against the whole route, not just their own spot)
  const clear = (s, lat, r) => { const [x, , z] = ptAt(s, lat, 0); for (let q = TR_S0; q <= TR_S1; q += 6){ const f = frameAt(q); if (Math.hypot(f.x - x, f.z - z) < r) return false; } return true; };
  const rockMat = new T.MeshStandardMaterial({ color: 0x120d22, roughness: .95, flatShading: true, emissive: 0x0a0418 });
  const isl = [], rI = mulberry32(7);
  for (let i = 0, tries = 0; i < 60 && tries < 400; tries++){ const s = TR_S0 + rI() * (TR_S1 - TR_S0), sd = rI() < .5 ? -1 : 1, r = 14 + rI() * 42, lat = sd * (r + 26 + Math.pow(rI(), 1.4) * 360);
    const sz = r * (.6 + rI() * .7); if (!clear(s, lat, Math.max(r, sz) + 38)) continue; isl.push({ s, lat, up: -3, sx: r, sy: 6 + rI() * 24, sz, yaw: rI() * 6 }); i++; }
  seaW.add(instanced(new T.IcosahedronGeometry(1, 1), rockMat, isl));
  // lighthouses on the bigger islands, beams sweeping round
  const lhTex = canvasTex(16, 64, (g, w, h) => { for (let y = 0; y < h; y += 16){ g.fillStyle = '#e8e2f0'; g.fillRect(0, y, w, 8); g.fillStyle = '#c81e3a'; g.fillRect(0, y + 8, w, 8); } });
  const lhMat = new T.MeshStandardMaterial({ map: lhTex, roughness: .7 }), lampM = new T.MeshBasicMaterial({ color: new T.Color(4, 3.2, 1.4) });
  const beamM = new T.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: .09, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false });
  const lbG = new T.ConeGeometry(9, 190, 18, 1, true); lbG.translate(0, -95, 0); lbG.rotateZ(Math.PI / 2);
  R3.lighthouses = [];
  isl.filter(it => it.sy > 18).slice(0, 7).forEach((it, i) => { const [x, , z] = ptAt(it.s, it.lat, 0), y0 = -3 + it.sy * .82, g = new T.Group(); g.position.set(x, y0, z); seaW.add(g);
    const tw = new T.Mesh(new T.CylinderGeometry(1.3, 2.1, 15, 12), lhMat); tw.position.y = 7.5; g.add(tw);
    const lamp = new T.Mesh(new T.CylinderGeometry(1.5, 1.5, 2, 12), lampM); lamp.position.y = 16; g.add(lamp);
    const cap = new T.Mesh(new T.ConeGeometry(1.9, 1.8, 12), gantryMat); cap.position.y = 17.9; g.add(cap);
    const pivot = new T.Group(); pivot.position.y = 16; pivot.rotation.y = i * 1.3; g.add(pivot); pivot.add(new T.Mesh(lbG, beamM));
    R3.lighthouses.push(pivot); });
  // harbour skyline glowing on the horizon
  const sky2 = [];
  for (let i = 0, tries = 0; i < 150 && tries < 600; tries++){ const s = TR_S0 + rI() * (TR_S1 - TR_S0 + 300), sd = rI() < .5 ? -1 : 1, lat = sd * (560 + rI() * 520), h = 30 + Math.pow(rI(), 1.4) * 200;
    if (!clear(s, lat, 90)) continue; sky2.push({ s, lat, up: h / 2 - 6, sx: 16 + rI() * 30, sy: h, sz: 16 + rI() * 30, yaw: rI() * .4 }); i++; }
  seaW.add(instanced(new T.BoxGeometry(1, 1, 1), towerMat, sky2));
  R3.flatOn = false;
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
  R3.steerSign = -1;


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
    const mobile = innerWidth < 700, scale = Math.min(devicePixelRatio || 1, 2) * (mobile ? .5 : .55) * (R3.qual || 1);
    renderer.setPixelRatio(scale); renderer.setSize(innerWidth, innerHeight, false);
    composer.setPixelRatio(scale); composer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  };
  R3.resize(); addEventListener('resize', () => R3.ok && R3.resize());
  R3.tmp = new T.Vector3();
}

/* ---------------- cars ----------------
   Five original supercar designs, built as lofted bodies (cross-sections along the length):
   0 = GT       rear-engine coupe: wide hips, long fastback, ducktail, full-width LED bar
   1 = SUPER    mid-engine: short cabin, side intakes, hood vents, big wing, quad round lights
   2 = HYPER    wedge hypercar: very low, swan-neck wing, shark fin, chevron lights, centre exhausts
   3 = MUSCLE   front-engine muscle coupe: long flat hood with a scoop, cabin set back, chrome bumpers, side pipes
   4 = PROTO    endurance prototype: very low, narrow bubble canopy, huge fin, single-pylon wing
   Model axes: +x forward, +y up, +z right. Length ~4.7 m, width ~2.1 m.
   Everything about a car's look comes from its LOOK (look.js); with no customization it's the old automatic look.
   The static parts of each car are merged into one mesh per material (r3Bake), so a car costs ~20 draw calls, not ~110. */
const CAR_SPECS = [
  { w: [[-2.3,.86],[-2.15,.96],[-1.45,1.05],[-.7,.97],[.4,.95],[1.35,1.0],[2.0,.92],[2.3,.74]],
    belt: [[-2.3,.8],[-2.1,.93],[-1.3,.96],[.95,.85],[1.6,.75],[2.3,.56]],
    roof: [[-1.6,.96],[-1.0,1.17],[-.3,1.29],[.4,1.27],[1.0,.87]], cab: [-1.6, 1.0] },
  { w: [[-2.3,.9],[-2.1,1.0],[-1.45,1.08],[-.6,.98],[.5,.94],[1.35,1.0],[2.05,.9],[2.32,.7]],
    belt: [[-2.3,.84],[-2.05,.91],[-1.2,.93],[.85,.8],[1.7,.66],[2.32,.5]],
    roof: [[-1.25,.94],[-.75,1.1],[-.1,1.2],[.45,1.17],[1.05,.81]], cab: [-1.25, 1.05] },
  { w: [[-2.35,.95],[-2.1,1.04],[-1.4,1.1],[-.5,1.0],[.6,.95],[1.4,1.0],[2.1,.86],[2.4,.64]],
    belt: [[-2.35,.87],[-2.0,.9],[-1.0,.88],[.9,.74],[1.8,.6],[2.4,.44]],
    roof: [[-1.05,.89],[-.6,1.05],[0,1.13],[.5,1.09],[1.15,.75]], cab: [-1.05, 1.15] },
  { w: [[-2.36,.9],[-2.2,.97],[-1.45,1.03],[-.6,.99],[.5,.97],[1.4,.99],[2.12,.95],[2.38,.86]],
    belt: [[-2.36,.86],[-2.15,.92],[-1.3,.93],[.4,.92],[1.5,.9],[2.12,.86],[2.38,.74]],
    roof: [[-1.25,.93],[-.9,1.22],[-.35,1.31],[.25,1.29],[.72,.92]], cab: [-1.25, .78] },
  { w: [[-2.42,.98],[-2.1,1.05],[-1.4,1.1],[-.5,.94],[.6,.92],[1.4,1.02],[2.1,.9],[2.42,.68]],
    belt: [[-2.42,.8],[-2.0,.84],[-1.0,.79],[.8,.66],[1.8,.55],[2.42,.4]],
    roof: [[-.95,.8],[-.55,1.0],[0,1.07],[.5,1.01],[1.05,.68]], cab: [-.95, 1.1], cabW: .62 }
];
const CAR_BODY_IDS = ['gt', 'super', 'hyper', 'muscle', 'proto'];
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
  const w = lerpKeys(spec.w, x), h = lerpKeys(spec.belt, x), r = Math.max(h, lerpKeys(spec.roof, x)), cw = spec.cabW || 1;
  const zb = w * .72 * cw, zt = w * .5 * cw * Math.min(1, .55 + (r - h) * 2.2);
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
// several geometries (each with its own transform) -> one. Mirrored transforms get their triangles flipped back.
function r3Merge(list){
  const T = R3.T, pos = [], nor = [], uv = [], idx = []; let base = 0;
  const v = new T.Vector3(), nm = new T.Matrix3();
  list.forEach(({ g, m }) => {
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, n = P.count, flip = m.determinant() < 0;
    nm.getNormalMatrix(m);
    for (let i = 0; i < n; i++){
      v.fromBufferAttribute(P, i).applyMatrix4(m); pos.push(v.x, v.y, v.z);
      if (N){ v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z); } else nor.push(0, 1, 0);
      if (U) uv.push(U.getX(i), U.getY(i)); else uv.push(0, 0);
    }
    const I = g.index ? g.index.array : Array.from({ length: n }, (_, i) => i);
    for (let i = 0; i + 2 < I.length; i += 3){ if (flip) idx.push(base + I[i], base + I[i + 2], base + I[i + 1]); else idx.push(base + I[i], base + I[i + 1], base + I[i + 2]); }
    base += n;
  });
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); out.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  out.setIndex(idx); return out;
}
// merge every static mesh under root into one mesh per material (skip(o) = leave it alone: moving parts)
function r3Bake(root, skip){
  const T = R3.T; root.updateMatrixWorld(true);
  const inv = new T.Matrix4().copy(root.matrixWorld).invert(), groups = new Map(), kill = [], olds = new Set();
  root.traverse(o => { if (!o.isMesh || o === root) return;
    for (let p = o; p && p !== root; p = p.parent) if (skip(p)) return;
    const m = new T.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    if (!groups.has(o.material)) groups.set(o.material, []); groups.get(o.material).push({ g: o.geometry, m }); kill.push(o); olds.add(o.geometry); });
  kill.forEach(o => o.parent.remove(o));
  groups.forEach((list, mat) => root.add(new T.Mesh(r3Merge(list), mat)));
  const still = new Set(); root.traverse(o => o.geometry && still.add(o.geometry));
  olds.forEach(g => { if (!still.has(g)) g.dispose(); });
}
// a soft night-city reflection for metallic / pearl / chrome paint (one per renderer, made once)
function r3Env(renderer){
  if (!renderer) return null;
  if (renderer.__orbEnv) return renderer.__orbEnv;
  const T = R3.T, c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 128); sky.addColorStop(0, '#04031a'); sky.addColorStop(.38, '#1a0d3a'); sky.addColorStop(.47, '#6a2a7a'); sky.addColorStop(.5, '#ff7ab0');
  sky.addColorStop(.52, '#2a1450'); sky.addColorStop(.6, '#0d0a20'); sky.addColorStop(1, '#050410'); g.fillStyle = sky; g.fillRect(0, 0, 256, 128);
  const R = mulberry32(3); for (let i = 0; i < 26; i++){ g.fillStyle = R() < .5 ? '#ffd9a0' : R() < .5 ? '#7dfcff' : '#ff8fc8'; g.fillRect(R() * 256, 50 + R() * 12, 2 + R() * 10, 2); }
  const hz = g.createLinearGradient(0, 52, 0, 76); hz.addColorStop(0, 'rgba(255,140,200,0)'); hz.addColorStop(.5, 'rgba(255,170,220,.85)'); hz.addColorStop(1, 'rgba(120,230,255,0)'); g.fillStyle = hz; g.fillRect(0, 52, 256, 24);   // the glowing horizon
  g.fillStyle = 'rgba(255,255,255,.95)'; g.fillRect(30, 16, 80, 9); g.fillRect(140, 20, 70, 7); g.fillStyle = 'rgba(160,240,255,.8)'; g.fillRect(0, 34, 256, 2);   // soft-box highlights
  const tex = new T.CanvasTexture(c); tex.mapping = T.EquirectangularReflectionMapping; tex.colorSpace = T.SRGBColorSpace;
  try { const pm = new T.PMREMGenerator(renderer), rt = pm.fromEquirectangular(tex); pm.dispose(); renderer.__orbEnv = rt.texture; } catch (e){ renderer.__orbEnv = null; }
  tex.dispose(); return renderer.__orbEnv;
}
// paint material for a finish
function r3Paint(finish, opts, env){
  const T = R3.T, F = {
    gloss: { metalness: .45, roughness: .28, clearcoat: 1, clearcoatRoughness: .07 },
    matte: { metalness: .08, roughness: .78, clearcoat: 0 },
    satin: { metalness: .3, roughness: .5, clearcoat: .35, clearcoatRoughness: .45 },
    metal: { metalness: .82, roughness: .3, clearcoat: 1, clearcoatRoughness: .05, env: .9 },
    pearl: { metalness: .4, roughness: .22, clearcoat: 1, clearcoatRoughness: .04, iridescence: 1, iridescenceIOR: 1.35, iridescenceThicknessRange: [120, 480], env: .75 },
    chrome: { metalness: 1, roughness: .08, clearcoat: 1, clearcoatRoughness: .02, env: 1.5 } }[finish] || {};
  const { env: ei, ...p } = F, m = new T.MeshPhysicalMaterial({ ...p, ...opts });
  if (ei && env){ m.envMap = env; m.envMapIntensity = ei; }
  return m;
}
// the light/dark contrast colour for stripes on top of a paint
const r3Contrast = hex => { const c = new R3.T.Color(hex), h = {}; c.getHSL(h); return h.l > .62 ? '#14121c' : '#f4f2ff'; };
const r3Comp = hex => { const c = new R3.T.Color(hex), h = {}; c.getHSL(h); return new R3.T.Color().setHSL((h.h + .5) % 1, .85, .58).getStyle(); };
// a car's resolved look: LOOK.car (when you've customized it) or the old automatic look for this colour + grid slot
function r3CarLook(color, style, lk){
  const L = lk && lk.set ? lk : null, body = L ? Math.max(0, CAR_BODY_IDS.indexOf(L.body)) : style % 3;
  const paint = L && L.paint !== 'auto' ? L.paint : color;
  return { custom: !!L, body, paint, acc: L && L.acc !== 'auto' ? L.acc : r3Comp(paint), finish: L ? L.finish : 'gloss', livery: L ? L.livery : 'classic', num: L ? L.num : 7,
    rims: L ? L.rims : 'five', rimC: L && L.rimC !== 'auto' ? L.rimC : null, cal: L && L.cal !== 'auto' ? L.cal : null,
    glow: L && L.glow !== 'auto' ? L.glow : color, smoke: L ? L.smoke : '#9c96b4', flame: L ? L.flame : 'fire', plate: L ? L.plate : '' };
}
// pixel-art stars / chequers / camo etc. shared by car + boat liveries
function r3Stars(g, x0, y0, w, h, col, n, R){ for (let i = 0; i < n; i++){ const x = x0 + R() * w | 0, y = y0 + R() * h | 0, s = R() < .25 ? 2 : 1;
  g.fillStyle = col; g.fillRect(x, y, s * 2, s * 2); if (s > 1){ g.fillRect(x - 2, y + 1, 2, 2); g.fillRect(x + 4, y + 1, 2, 2); g.fillRect(x + 1, y - 2, 2, 2); g.fillRect(x + 1, y + 4, 2, 2); } } }
function r3Checker(g, x0, y0, w, h, sz){ for (let y = 0; y < h; y += sz) for (let x = 0; x < w; x += sz){ g.fillStyle = ((x + y) / sz) % 2 ? '#101014' : '#f4f2ff'; g.fillRect(x0 + x, y0 + y, sz, sz); } }
function r3Camo(g, x0, y0, w, h, cols, R){ for (let i = 0; i < 70; i++){ g.fillStyle = cols[i % cols.length]; const cx = x0 + R() * w, cy = y0 + R() * h, r = 8 + R() * 22;
  for (let k = 0; k < 4; k++) g.fillRect(cx + (R() - .5) * r, cy + (R() - .5) * r * .6, r * (.6 + R() * .6), r * (.3 + R() * .4)); } }
function r3Number(g, cx, cy, r, num, ink, flipX, flipY){
  g.save(); g.translate(cx, cy); g.scale(flipX ? -1 : 1, flipY ? -1 : 1);
  g.fillStyle = '#f4f2ff'; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.strokeStyle = ink; g.lineWidth = Math.max(2, r * .12); g.stroke();
  g.fillStyle = ink; g.font = `${Math.round(r * 1.05)}px "Press Start 2P", monospace`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(num), 1, 2); g.restore();
}
function r3Text(g, cx, cy, size, txt, col, flipX, flipY, ink){
  g.save(); g.translate(cx, cy); g.scale(flipX ? -1 : 1, flipY ? -1 : 1);
  g.font = `${size}px "Press Start 2P", monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (ink){ g.fillStyle = ink; g.fillText(txt, 2, 2); } g.fillStyle = col; g.fillText(txt, 0, 0); g.restore();
}
function liveryTex(C){
  const base = C.paint, accent = C.acc, stripe = r3Contrast(base), body = C.body, R = mulberry32(C.seed || 7);
  return canvasTex(512, 256, (g, W, H) => {
    const row = r => H * r / 14;
    g.fillStyle = base; g.fillRect(0, 0, W, H);
    const flank = fn => { fn(row(2.6), row(5.4), 1); fn(row(8.6), row(11.4), -1); };     // the two sides (rows run up one side, over the top, down the other)
    switch (C.livery){
      case 'classic': {
        const c = row(7);
        if (body !== 2 && body !== 4){ g.fillStyle = stripe; g.fillRect(0, c - 17, W, 11); g.fillRect(0, c + 6, W, 11); g.fillStyle = accent; g.fillRect(0, c - 19, W, 2); g.fillRect(0, c + 17, W, 2); }
        else { g.fillStyle = stripe; g.fillRect(0, c - 5, W, 10); g.fillStyle = accent; g.fillRect(0, c - 8, W, 2); g.fillRect(0, c + 6, W, 2); }
      } // falls through: the classic look has the speed slashes too
      case 'slash':
        [[3.1, 5.2], [8.8, 10.9]].forEach(([a, b]) => { const y0 = row(a), y1 = row(b);
          const gr = g.createLinearGradient(W * .08, 0, W * .62, 0); gr.addColorStop(0, accent); gr.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = gr; g.beginPath(); g.moveTo(W * .06, y0); g.lineTo(W * .62, y0 + (y1 - y0) * .55); g.lineTo(W * .62, y0 + (y1 - y0) * .7); g.lineTo(W * .06, y1); g.fill();
          g.fillStyle = stripe; g.fillRect(W * .05, (y0 + y1) / 2 - 1, W * .7, 2); });
        break;
      case 'twin': { const c = row(7); g.fillStyle = accent; g.fillRect(0, c - 20, W, 13); g.fillRect(0, c + 7, W, 13); g.fillStyle = stripe; g.fillRect(0, c - 22, W, 2); g.fillRect(0, c + 20, W, 2); break; }
      case 'center': { const c = row(7); g.fillStyle = stripe; g.fillRect(0, c - 16, W, 32); g.fillStyle = accent; g.fillRect(0, c - 12, W, 24); break; }
      case 'twotone': g.fillStyle = accent; g.fillRect(0, 0, W, row(4.7)); g.fillRect(0, row(9.3), W, H - row(9.3)); g.fillStyle = stripe; g.fillRect(0, row(4.7) - 2, W, 3); g.fillRect(0, row(9.3), W, 3); break;
      case 'checker': flank((a, b) => r3Checker(g, W * .18, a + (b - a) * .3, W * .56, (b - a) * .4 | 0, 8)); r3Checker(g, W * .78, row(6.2), W * .2, row(1.6) | 0, 8); break;
      case 'number':
        g.fillStyle = accent; g.fillRect(0, row(6.6), W, row(.8)); g.fillStyle = stripe; g.fillRect(0, row(6.6) - 2, W, 2); g.fillRect(0, row(7.4), W, 2);
        r3Number(g, W * .47, row(4), row(1.15), C.num, '#14121c', true, true); r3Number(g, W * .47, row(10), row(1.15), C.num, '#14121c', false, false); break;
      case 'pin': g.fillStyle = accent; [5.6, 8.4].forEach(r => { g.fillRect(0, row(r), W, 2); g.fillRect(0, row(r) + 5, W, 1); });
        flank((a, b) => { g.fillRect(W * .04, (a + b) / 2, W * .9, 2); }); break;
      case 'fade': for (let x = 0; x < W; x += 8){ const k = 1 - x / W; for (let y = 0; y < H; y += 4){ if (((x / 8 + y / 4) % 4) / 4 < k * 1.2 - .1){ g.fillStyle = accent; g.fillRect(x, y, 8, 4); } } } break;
      case 'camo': r3Camo(g, 0, 0, W, H, [accent, new R3.T.Color(base).multiplyScalar(.55).getStyle(), new R3.T.Color(accent).multiplyScalar(.6).getStyle()], R); break;
      case 'tiger': g.fillStyle = accent; for (let x = -40; x < W; x += 34){ const w2 = 8 + R() * 8; flank((a, b) => { g.beginPath(); g.moveTo(x, a); g.lineTo(x + w2, a); g.lineTo(x + 30 + w2 * .3, b); g.lineTo(x + 26, b); g.fill(); });
        g.fillRect(x + 12, row(6), w2 * .7, row(2)); } break;
      case 'split': g.fillStyle = accent; g.beginPath(); g.moveTo(0, 0); g.lineTo(W * .62, 0); g.lineTo(W * .38, H); g.lineTo(0, H); g.fill(); g.fillStyle = stripe;
        g.beginPath(); g.moveTo(W * .62, 0); g.lineTo(W * .64, 0); g.lineTo(W * .4, H); g.lineTo(W * .38, H); g.fill(); break;
      case 'flames': {
        const tongue = (y0, y1, dir) => { for (let k = 0; k < 7; k++){ const yy = y0 + (y1 - y0) * (k + .5) / 7, len = W * (.3 + R() * .32), th = (y1 - y0) / 7 * 1.25;
          [[accent, 1], ['#ff8c1a', .78], ['#ffd23f', .5]].forEach(([c, f]) => { g.fillStyle = c; g.beginPath(); g.moveTo(W, yy - th * f); g.quadraticCurveTo(W - len * f * .6, yy - th * f * .9, W - len * f, yy + dir * th * .35);
            g.quadraticCurveTo(W - len * f * .55, yy + th * f * .2, W, yy + th * f); g.fill(); }); } };
        flank((a, b, d) => tongue(a, b, d)); tongue(row(5.8), row(8.2), 1); break; }
      case 'stars': g.fillStyle = new R3.T.Color(base).multiplyScalar(.6).getStyle(); g.fillRect(0, row(5.4), W, row(3.2)); r3Stars(g, 0, 0, W, H, '#fff3b0', 90, R); r3Stars(g, 0, 0, W, H, accent, 40, R); break;
      case 'circuit': {
        g.fillStyle = new R3.T.Color(base).multiplyScalar(.35).getStyle(); g.fillRect(0, 0, W, H);
        g.fillStyle = accent; for (let i = 0; i < 46; i++){ let x = R() * W | 0, y = R() * H | 0; const len = 20 + R() * 70 | 0;
          g.fillRect(x, y, len, 2); x += len; const dy = (R() < .5 ? -1 : 1) * (6 + R() * 20 | 0); g.fillRect(x, Math.min(y, y + dy), 2, Math.abs(dy)); g.fillRect(x - 3, y + dy - 3, 7, 7); }
        break; }
    }
    // carbon sills (rows 0–2.5 and 11.5–14 of 14)
    const sill = (y0, y1) => { g.fillStyle = '#101014'; g.fillRect(0, y0, W, y1 - y0); g.fillStyle = '#1c1c24'; for (let x = 0; x < W; x += 4) for (let y = y0; y < y1; y += 4) if ((x + y) % 8 === 0) g.fillRect(x, y, 2, 2); };
    sill(0, H * 2.5 / 14); sill(H * 11.5 / 14, H);
  });
}
// rim: one merged geometry (barrel + spokes + cap), in the wheel's own space
function r3Rim(kind){
  const T = R3.T, parts = [], put = (g, x, y, z, rz, sx) => { const m = new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(0, 0, rz || 0)), new T.Vector3(sx || 1, 1, 1)); parts.push({ g, m }); };
  const barrel = new T.CylinderGeometry(.255, .255, .2, 20, 1, true); barrel.rotateX(Math.PI / 2); put(barrel, 0, 0, .02);
  const cap = new T.CylinderGeometry(.06, .06, .04, 12); cap.rotateX(Math.PI / 2); put(cap, 0, 0, .13);
  const spokes = (n, w, r, len, off) => { const g = new T.BoxGeometry(w, len, .03); for (let k = 0; k < n; k++){ const a = k / n * Math.PI * 2 + (off || 0); put(g, Math.sin(a) * r, Math.cos(a) * r, .12, -a); } return g; };
  const lip = () => { const g = new T.TorusGeometry(.225, .018, 4, 24); put(g, 0, 0, .115); return g; };
  const made = [barrel, cap];
  if (kind === 'six') made.push(spokes(6, .045, .13, .21));
  else if (kind === 'mesh'){ made.push(spokes(10, .022, .13, .21, .12), spokes(10, .022, .13, .21, -.12), lip()); }
  else if (kind === 'split'){ made.push(spokes(5, .028, .13, .21, .1), spokes(5, .028, .13, .21, -.1)); }
  else if (kind === 'turbine'){ const d = new T.CylinderGeometry(.2, .2, .02, 20); d.rotateX(Math.PI / 2); put(d, 0, 0, .105); made.push(d);
    const b = new T.BoxGeometry(.022, .12, .04); for (let k = 0; k < 9; k++){ const a = k / 9 * Math.PI * 2; put(b, Math.sin(a) * .14, Math.cos(a) * .14, .12, -a - .5); } made.push(b); }
  else if (kind === 'dish'){ const d = new T.CylinderGeometry(.228, .2, .03, 22); d.rotateX(Math.PI / 2); put(d, 0, 0, .11); made.push(d, lip());
    const bolt = new T.CylinderGeometry(.018, .018, .03, 6); bolt.rotateX(Math.PI / 2); for (let k = 0; k < 5; k++){ const a = k / 5 * Math.PI * 2; put(bolt, Math.sin(a) * .1, Math.cos(a) * .1, .13); } made.push(bolt); }
  else made.push(spokes(5, .055, .13, .21));
  const g = r3Merge(parts); made.forEach(x => x.dispose()); return g;
}
// the number plate: your text (or your name), pixel font
function r3Plate(text, col){
  return canvasTex(96, 32, (g, w, h) => { g.fillStyle = '#e9e6d6'; g.fillRect(0, 0, w, h); g.fillStyle = col; g.fillRect(0, 0, w, 5); g.fillStyle = '#14121c'; g.fillRect(0, h - 2, w, 2); g.fillRect(0, 0, 2, h); g.fillRect(w - 2, 0, 2, h);
    g.font = `${text.length > 6 ? 9 : 11}px "Press Start 2P", monospace`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#14121c'; g.fillText(text, w / 2 + 1, h / 2 + 3); });
}
function makeCar(color, style, lk, o = {}){
  const T = R3.T, C = r3CarLook(color, style, lk), body = C.body, spec = CAR_SPECS[body], car = new T.Group(), model = new T.Group(); car.add(model); model.rotation.y = Math.PI / 2;
  C.seed = [...String(o.name || '') + C.livery].reduce((a, ch) => a * 31 + ch.charCodeAt(0) | 0, 7);
  const col = new T.Color(C.glow), x0 = -2.4, L = 4.8, env = C.custom ? o.env || r3Env(R3.renderer) : null;   // (a stock car stays exactly as it was: no reflections)
  const paint = r3Paint(C.finish, { map: liveryTex(C) }, env);
  paint.map.flipY = false; paint.map.needsUpdate = true;
  const carbon = new T.MeshStandardMaterial({ color: 0x0c0c10, metalness: .5, roughness: .45 });
  const chrome = new T.MeshStandardMaterial({ color: 0xd8dbe8, metalness: 1, roughness: .18 });
  if (env){ chrome.envMap = env; chrome.envMapIntensity = .8; }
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
  if (rxs.length > 1) model.add(new T.Mesh(loftGeo(rxs, roofRing, [6.1 / 14, 7.9 / 14], x0, L, false), paint));
  // wheels: rounded tyres, rims (one merged mesh each), brake discs + calipers (calipers don't spin)
  const tyreG = new T.LatheGeometry([[.24, -.16], [.33, -.165], [.36, -.14], [WHEEL_R, -.07], [WHEEL_R, .07], [.36, .14], [.33, .165], [.24, .16]].map(([r, y]) => new T.Vector2(r, y)), 22); tyreG.rotateX(Math.PI / 2);
  const tyreM = new T.MeshStandardMaterial({ color: 0x0a0a0d, roughness: .85 });
  const stockRim = body === 1 ? null : body === 2 ? 0x1b1c24 : body === 3 ? 0xc9ccd8 : body === 4 ? 0x2a2c36 : 0x9aa0b4;
  const rimM = C.rimC ? new T.MeshStandardMaterial({ color: C.rimC, metalness: .9, roughness: .25 }) : stockRim === null ? chrome : new T.MeshStandardMaterial({ color: stockRim, metalness: 1, roughness: .25 });
  if (env && rimM !== chrome){ rimM.envMap = env; rimM.envMapIntensity = .6; }
  const calC = C.cal || [0xffd23f, 0xe01a2a, 0x3ee6c4, 0xe01a2a, 0xff9f43][body];
  const caliperM = new T.MeshStandardMaterial({ color: calC, roughness: .4, emissive: !C.cal && body === 2 ? 0x0a5048 : 0x000000 });
  const discG = new T.CylinderGeometry(.24, .24, .025, 20); discG.rotateX(Math.PI / 2);
  const discM = new T.MeshStandardMaterial({ color: 0x4a4c58, metalness: .8, roughness: .35 }), calG = new T.BoxGeometry(.13, .1, .07);
  const rimG = r3Rim(C.rims);
  const wheels = [], holders = [];
  [[WHEEL_X[0], 1], [WHEEL_X[0], -1], [WHEEL_X[1], 1], [WHEEL_X[1], -1]].forEach(([wx, side]) => {
    const holder = new T.Group(); holder.position.set(wx, WHEEL_R, side * .86); holder.scale.z = side; model.add(holder);
    const disc = new T.Mesh(discG, discM); disc.position.z = .02; holder.add(disc);
    const cal = new T.Mesh(calG, caliperM); cal.position.set(-.13, .12, .05); cal.rotation.z = .5; holder.add(cal);
    const spin = new T.Group(); spin.userData.dyn = true; holder.add(spin);
    spin.add(new T.Mesh(tyreG, tyreM));
    spin.add(new T.Mesh(rimG, rimM));
    wheels.push(spin); holders.push(holder);
  });
  // front: splitter, angular LED headlights
  add(new T.BoxGeometry(.32, .03, 1.75), carbon, xFront - .12, BODY_B + .01, 0);
  if (body === 3){ [-1, 1].forEach(sd => [.5, .7].forEach(z => { const lamp = new T.CylinderGeometry(.07, .07, .04, 14); lamp.rotateZ(Math.PI / 2); add(lamp, white, xFront - .02, belt(xFront) - .14, sd * z); }));
    add(new T.BoxGeometry(.05, .05, 1.7), chrome, xFront + .02, BODY_B + .2, 0); }                                                  // round quad lamps + chrome bumper
  else if (body === 4){ [-1, 1].forEach(sd => { add(new T.BoxGeometry(.06, .16, .05), white, xFront - .26, belt(xFront - .26) - .1, sd * .52, 0, sd * .3, 0); add(new T.BoxGeometry(.05, .03, .26), white, xFront - .3, belt(xFront - .3) - .02, sd * .6, 0, sd * .4, 0); }); }
  else [-1, 1].forEach(sd => { add(new T.BoxGeometry(.06, .045, .36), white, xFront - .2, belt(xFront - .2) - .06, sd * .58, 0, sd * .38, 0);
    add(new T.BoxGeometry(.05, .03, .2), white, xFront - .28, belt(xFront - .28) - .13, sd * .66, 0, sd * .5, 0); });
  // mirrors
  [-1, 1].forEach(sd => { const mx = spec.cab[1] - .32, my = belt(mx) + .07, mz = sd * (wid(mx) * .72 * (spec.cabW || 1) + .1);
    add(new T.BoxGeometry(.1, .025, .14), carbon, mx, my, mz - sd * .05); add(new T.BoxGeometry(.18, .09, .13), paint, mx - .02, my + .05, mz + sd * .02); });
  // side neon skirts
  [-1, 1].forEach(sd => add(new T.BoxGeometry(2.0, .028, .02), neon, -.05, BODY_B + .06, sd * (wid(0) * .985)));
  // rear: diffuser with fins
  const rx = xEnd - .01, rb = belt(xEnd);
  add(new T.BoxGeometry(.3, .22, 1.62), carbon, rx + .1, BODY_B + .1, 0);
  for (let k = -2; k <= 2; k++) add(new T.BoxGeometry(.32, .2, .025), carbon, rx - .02, BODY_B + .08, k * .3, 0, 0, -.25);
  add(new T.BoxGeometry(.03, .05, .06), red, rx - .02, BODY_B + .2, 0);                                            // rain light
  // tail lights by body
  if (body === 0){ add(new T.BoxGeometry(.04, .045, 1.7), red, rx - .01, rb - .07, 0); [-1, 1].forEach(sd => add(new T.BoxGeometry(.04, .14, .07), red, rx - .01, rb - .1, sd * .82));
    add(new T.BoxGeometry(.03, .08, 1.5), redDim, rx, rb - .15, 0); }
  if (body === 1 || body === 3){ const lamp = new T.CylinderGeometry(.075, .075, .04, 16); lamp.rotateZ(Math.PI / 2);
    [-.72, -.46, .46, .72].forEach(z => { add(lamp, red, rx - .01, rb - .12, z); add(new T.TorusGeometry(.08, .012, 6, 16), chrome, rx - .02, rb - .12, z, 0, Math.PI / 2, 0); });
    if (body === 3){ add(new T.BoxGeometry(.03, .05, .5), redDim, rx - .01, rb - .12, 0); add(new T.BoxGeometry(.05, .05, 1.7), chrome, rx - .04, BODY_B + .26, 0); } }
  if (body === 2){ [-1, 1].forEach(sd => { add(new T.BoxGeometry(.04, .045, .42), red, rx - .01, rb - .07, sd * .6, -.4 * sd, 0, 0); add(new T.BoxGeometry(.04, .045, .42), red, rx - .01, rb - .19, sd * .66, -.4 * sd, 0, 0); });
    add(new T.BoxGeometry(.04, .03, .5), red, rx - .01, rb - .1, 0); }
  if (body === 4){ add(new T.BoxGeometry(.04, .03, 1.86), red, rx - .01, rb - .05, 0); [-1, 1].forEach(sd => add(new T.BoxGeometry(.04, .2, .04), red, rx - .01, rb - .16, sd * .9)); }
  // exhaust tips
  const tipG = new T.CylinderGeometry(.06, .07, .16, 14, 1, true); tipG.rotateZ(Math.PI / 2);
  const holeG = new T.CircleGeometry(.05, 12); holeG.rotateY(-Math.PI / 2);
  const holeM = new T.MeshBasicMaterial({ color: 0x050505 });
  const tips = body === 0 ? [[-.13, .34], [.13, .34]] : body === 1 ? [[-.62, .33], [-.46, .33], [.46, .33], [.62, .33]] : body === 3 ? [[-.42, .3], [-.27, .3], [.27, .3], [.42, .3]] : body === 4 ? [[0, .5]] : [[-.14, .58], [.14, .58]];
  tips.forEach(([z, y]) => { add(tipG, chrome, rx - .05, y, z); add(holeG, holeM, rx - .12, y, z); });
  // body extras
  if (body === 0){
    add(new T.BoxGeometry(.4, .05, 1.72), paint, xEnd + .22, rb + .07, 0, 0, 0, .16);                               // ducktail
    for (let k = 0; k < 6; k++) add(new T.BoxGeometry(.03, .012, .9), carbon, xEnd + .55 + k * .09, belt(xEnd + .55 + k * .09) + .01, 0);   // engine louvres
  }
  if (body === 1){
    [-1, 1].forEach(sd => { add(new T.BoxGeometry(.7, .24, .06), carbon, -.85, .66, sd * (wid(-.85) - .02), 0, sd * .12, 0); });   // side intakes
    [-1, 1].forEach(sd => add(new T.BoxGeometry(.5, .012, .2), carbon, 1.45, belt(1.45) + .006, sd * .34));                     // hood vents
    [-1, 1].forEach(sd => add(new T.BoxGeometry(.3, .32, .05), carbon, -1.95, rb + .17, sd * .5, 0, 0, -.3));                    // wing stands
    add(new T.BoxGeometry(.48, .05, 2.02), carbon, -2.06, rb + .34, 0, 0, 0, -.1);                                              // wing
    [-1, 1].forEach(sd => { add(new T.BoxGeometry(.56, .26, .03), carbon, -2.06, rb + .3, sd * 1.02); add(new T.BoxGeometry(.56, .02, .035), neon, -2.06, rb + .44, sd * 1.02); });
  }
  if (body === 2){
    [-1, 1].forEach(sd => { add(new T.BoxGeometry(.8, .26, .06), carbon, -.6, .64, sd * (wid(-.6) - .02), 0, sd * .15, 0); });
    add(new T.BoxGeometry(1.25, .16, .022), paint, -1.25, belt(-1.25) + .14, 0, 0, 0, .1);                                    // shark fin
    [-1, 1].forEach(sd => add(new T.BoxGeometry(.08, .5, .05), carbon, -2.02, rb + .3, sd * .45, 0, 0, .35));                    // swan necks
    add(new T.BoxGeometry(.56, .06, 2.12), carbon, -2.12, rb + .55, 0, 0, 0, -.12);
    [-1, 1].forEach(sd => { add(new T.BoxGeometry(.62, .34, .03), carbon, -2.12, rb + .48, sd * 1.07); add(new T.BoxGeometry(.62, .02, .035), neon, -2.12, rb + .66, sd * 1.07); });
    add(new T.BoxGeometry(.06, .02, 2.0), red, -2.38, rb + .57, 0);                                                            // wing light blade
  }
  if (body === 3){
    add(new T.BoxGeometry(.9, .14, .5), paint, 1.15, belt(1.15) + .06, 0); add(new T.BoxGeometry(.06, .1, .42), carbon, 1.6, belt(1.6) + .08, 0);   // hood scoop
    add(new T.BoxGeometry(.3, .04, 1.78), paint, xEnd + .14, rb + .05, 0, 0, 0, .2);                                          // lip spoiler
    [-1, 1].forEach(sd => { const pipe = new T.CylinderGeometry(.05, .05, 1.3, 10); pipe.rotateZ(Math.PI / 2); add(pipe, chrome, -.1, BODY_B + .08, sd * (wid(-.1) + .02)); });   // side pipes
  }
  if (body === 4){
    add(new T.BoxGeometry(1.7, .42, .024), paint, -1.35, belt(-1.35) + .24, 0, 0, 0, .06);                                    // big fin
    add(new T.BoxGeometry(.18, .5, .05), carbon, -2.1, rb + .28, 0, 0, 0, .3);                                               // single pylon
    add(new T.BoxGeometry(.5, .05, 2.08), carbon, -2.2, rb + .52, 0, 0, 0, -.1);
    [-1, 1].forEach(sd => { add(new T.BoxGeometry(.56, .3, .03), carbon, -2.2, rb + .46, sd * 1.05); add(new T.BoxGeometry(.56, .02, .035), neon, -2.2, rb + .62, sd * 1.05);
      add(new T.BoxGeometry(.9, .22, .06), carbon, -.4, .62, sd * (wid(-.4) - .02), 0, sd * .14, 0); });
  }
  // number plate (your text, or your name)
  const plateTxt = (C.plate || LOOK.cleanTxt(o.name, 7) || 'ORBIT').slice(0, 7);
  const plateMat = new T.MeshBasicMaterial({ map: r3Plate(plateTxt, C.glow) });
  const plateG = new T.PlaneGeometry(.5, .17); plateG.rotateY(-Math.PI / 2);
  add(plateG, plateMat, rx - .05, body === 2 ? .46 : body === 4 ? .34 : BODY_B + .36, 0);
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
  const flames = tips.map(([z, y]) => { const f = new T.Mesh(fg, flameMat); f.position.set(rx - .12, y, z); f.visible = false; f.userData.dyn = true; model.add(f); return f; });
  r3Bake(model, x => x.userData.dyn);
  return { car, wheels, flames, flameMat, light, glow, holders, flameKind: C.flame, smoke: new T.Color(C.smoke).getHex(), glowCol: C.glow, fx: { boostT: -1e9, col: '#ffffff' } };
}
// boost flame colour: [normal boost, nitro] per flame kind
const R3_FLAMES = { fire: [[1.6, .6, .15], [.5, .28, 1.5]], blue: [[.35, .8, 2.2], [.9, .5, 2.4]], green: [[.6, 2, .3], [1.4, 2.2, .6]], pink: [[2.2, .4, 1.1], [1.6, .5, 2.2]], white: [[2.4, 2.2, 1.9], [1.6, 1.9, 2.6]] };
function r3FlameRGB(kind, nitro, t){
  if (kind === 'rainbow'){ const c = new R3.T.Color().setHSL((t / 900) % 1, 1, .6); const k = nitro ? 2.4 : 1.9; return [c.r * k, c.g * k, c.b * k]; }
  return (R3_FLAMES[kind] || R3_FLAMES.fire)[nitro ? 1 : 0];
}

/* ---------------- boats (sea races) ----------------
   Three original race boats, same lofted-body approach as the cars:
   0 = OFFSHORE  deep-V powerboat: long foredeck, wraparound screen, radar arch, twin outboards
   1 = CAT       racing catamaran: two slim hulls, bubble canopy, tail wing on twin fins, twin outboards
   2 = HYDRO     hydroplane: wide sponsons, centre pod + canopy, front canard, tall tail fin, jet nozzle
   Model axes: +x forward, +y up, +z right (same as the cars). The keel sits at y = 0.            */
const BOAT_SPECS = [
  { hulls: [0], w: [[-2.7, 1.02], [-1.2, 1.08], [.5, 1.0], [1.6, .8], [2.4, .44], [2.95, .05]], sheer: [[-2.7, .8], [.2, .86], [1.9, 1.0], [2.95, 1.12]], keel: [[-2.7, 0], [.9, 0], [2.2, .22], [2.95, .72]], dead: 1 },
  { hulls: [-.84, .84], w: [[-2.7, .42], [-.8, .45], [1.2, .38], [2.3, .22], [3.0, .03]], sheer: [[-2.7, .76], [1, .82], [3.0, .98]], keel: [[-2.7, 0], [1.4, 0], [2.5, .2], [3.0, .56]], dead: .8 },
  { hulls: [-1.08, 1.08], w: [[-2.5, .4], [-.5, .43], [1.5, .41], [2.4, .3], [2.85, .06]], sheer: [[-2.5, .62], [1.5, .68], [2.85, .8]], keel: [[-2.5, .05], [1.6, .05], [2.5, .2], [2.85, .46]], dead: .55 },
];
const BOAT_HULL_IDS = ['offshore', 'cat', 'hydro'];
function hullRing(sp, x, zc){
  const w = lerpKeys(sp.w, x), h = lerpKeys(sp.sheer, x), k = lerpKeys(sp.keel, x), ch = k + .26 * sp.dead;
  const R = [[w, h], [w * 1.01, (h + ch) / 2], [w * .93, ch], [w * .58, k + .12 * sp.dead], [w * .22, k + .03]];
  return [...R.map(([z, y]) => [zc + z, y]), [zc, k], ...R.slice().reverse().map(([z, y]) => [zc - z, y])];
}
function r3BoatLook(color, style, lk){
  const L = lk && lk.set ? lk : null, paint = L && L.paint !== 'auto' ? L.paint : color, acc = L && L.acc !== 'auto' ? L.acc : r3Comp(paint);
  return { custom: !!L, hull: L ? Math.max(0, BOAT_HULL_IDS.indexOf(L.hull)) : style % 3, paint, acc, deck: L && L.deck !== 'auto' ? L.deck : new R3.T.Color(paint).multiplyScalar(L ? .58 : .72).getStyle(),   // (a customized boat's matched deck sits a bit darker, so a bright paint doesn't bloom out)
    finish: L ? L.finish : 'gloss', livery: L ? L.livery : 'classic', num: L ? L.num : 7, name: L ? L.name : '', glow: L && L.glow !== 'auto' ? L.glow : color,
    wake: L ? L.wake : '#c0f2ff', flag: L ? L.flag : 'none', flagC: L ? L.flagC : '#ff5d8f' };
}
function boatTex(C, name){
  const base = C.paint, accent = C.acc, stripe = r3Contrast(base), R = mulberry32(C.seed || 5);
  return canvasTex(512, 256, (g, W, H) => {
    g.fillStyle = '#0d0b18'; g.fillRect(0, 0, W, H);                                            // bottom paint, mostly under water
    g.fillStyle = base; g.fillRect(0, 0, W, H * .21); g.fillRect(0, H * .79, W, H * .21);       // topsides (v 0 and 1 are the two gunwales)
    const top = fn => { fn(0, H * .21, 1); fn(H * .79, H, -1); };                                // both topside bands: (y0, y1, side)
    switch (C.livery){
      case 'classic': [[0, 1], [H, -1]].forEach(([y, d]) => {
          g.fillStyle = stripe; g.fillRect(W * .03, y + d * H * .06 - (d < 0 ? 4 : 0), W * .82, 4);
          const gr = g.createLinearGradient(W * .96, 0, W * .3, 0); gr.addColorStop(0, accent); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr;
          g.beginPath(); g.moveTo(W * .97, y + d * H * .02); g.lineTo(W * .3, y + d * H * .1); g.lineTo(W * .3, y + d * H * .13); g.lineTo(W * .97, y + d * H * .18); g.fill(); }); break;
      case 'stripes': top((a, b) => { g.fillStyle = accent; g.fillRect(0, a + (b - a) * .3, W, (b - a) * .14); g.fillRect(0, a + (b - a) * .55, W, (b - a) * .08); }); break;
      case 'twotone': g.fillStyle = accent; g.fillRect(0, 0, W, H * .1); g.fillRect(0, H * .9, W, H * .1); g.fillStyle = stripe; g.fillRect(0, H * .1, W, 3); g.fillRect(0, H * .9 - 3, W, 3); break;
      case 'checker': top((a, b) => r3Checker(g, W * .55, a + (b - a) * .25, W * .4, (b - a) * .5 | 0, 7)); break;
      case 'number': top((a, b, d) => r3Number(g, W * .72, (a + b) / 2, (b - a) * .4, C.num, '#14121c', d < 0, d < 0)); break;
      case 'waves': top((a, b) => { g.fillStyle = accent; for (let x = 0; x < W; x += 2){ const y = a + (b - a) * (.45 + Math.sin(x / 18) * .22); g.fillRect(x, y, 2, (b - a) * .14); } }); break;
      case 'fade': top((a, b) => { for (let x = 0; x < W; x += 8){ const k = x / W; for (let y = a; y < b; y += 4){ if (((x / 8 + y / 4) % 4) / 4 < k * 1.2 - .1){ g.fillStyle = accent; g.fillRect(x, y, 8, 4); } } } }); break;
      case 'camo': top((a, b) => r3Camo(g, 0, a, W, b - a, [accent, new R3.T.Color(base).multiplyScalar(.55).getStyle()], R)); break;
      case 'flames': top((a, b, d) => { for (let k = 0; k < 4; k++){ const yy = a + (b - a) * (k + .5) / 4, len = W * (.25 + R() * .25), th = (b - a) / 4 * 1.2;
          [[accent, 1], ['#ff8c1a', .75], ['#ffd23f', .45]].forEach(([c, f]) => { g.fillStyle = c; g.beginPath(); g.moveTo(W, yy - th * f); g.quadraticCurveTo(W - len * f * .6, yy - th * f, W - len * f, yy + d * th * .3); g.quadraticCurveTo(W - len * f * .5, yy + th * f * .2, W, yy + th * f); g.fill(); }); } }); break;
      case 'stars': top((a, b) => r3Stars(g, 0, a, W, b - a, '#fff3b0', 26, R)); break;
      case 'circuit': top((a, b) => { g.fillStyle = accent; for (let i = 0; i < 16; i++){ const x = R() * W, y = a + R() * (b - a); g.fillRect(x, y, 20 + R() * 50, 2); g.fillRect(x, y - 3, 5, 5); } }); break;
    }
    g.fillStyle = accent; g.fillRect(0, H * .21, W, 5); g.fillRect(0, H * .79 - 5, W, 5);           // boot stripe at the waterline
    if (name) top((a, b, d) => r3Text(g, W * .2, (a + b) / 2 + 1, Math.min(18, (b - a) * .42) | 0, name, stripe, d < 0, d < 0, null));   // the boat's name near the stern
  });
}
function deckTex(C){
  const accent = C.acc, stripe = r3Contrast(C.deck);
  return canvasTex(256, 128, (g, W, H) => {
    g.fillStyle = C.deck; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(0,0,0,.18)'; for (let x = 0; x < W; x += 6) for (let y = 0; y < H; y += 6) if ((x + y) % 12 === 0) g.fillRect(x, y, 2, 2);   // non-slip
    g.fillStyle = stripe; g.fillRect(0, H * .44, W, H * .04); g.fillRect(0, H * .52, W, H * .04);
    g.fillStyle = accent; g.fillRect(0, H * .41, W, 2); g.fillRect(0, H * .59 - 2, W, 2);
  });
}
function wakeTex(){
  return R3.wakeTex || (R3.wakeTex = canvasTex(128, 256, (g, W, H) => {
    const img = g.createImageData(W, H), R = mulberry32(5);
    for (let y = 0; y < H; y++){ const k = y / H, fade = Math.pow(1 - k, 1.25) * Math.min(1, y / 6), spread = 9 + k * 50;
      for (let x = 0; x < W; x++){ const dx = Math.abs(x - W / 2); let a = 0;
        a += Math.max(0, 1 - Math.abs(dx - spread) / (2.2 + k * 6)) * (.55 + R() * .45);       // the V
        a += Math.max(0, 1 - dx / (8 + k * 13)) * (.3 + R() * .7) * .85;                        // churned water down the middle
        if (dx < spread && R() < .035 * (1 - k)) a += .55;                                       // foam flecks
        const o = (y * W + x) * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = 255; img.data[o + 3] = Math.min(255, a * fade * 255); } }
    g.putImageData(img, 0, 0); }));
}
function r3Flag(kind, col){
  return canvasTex(64, 40, (g, w, h) => {
    g.fillStyle = col; g.fillRect(0, 0, w, h);
    if (kind === 'checker') r3Checker(g, 0, 0, w, h, 8);
    else if (kind === 'stripes'){ g.fillStyle = '#f4f2ff'; for (let y = 0; y < h; y += 10) g.fillRect(0, y, w, 5); }
    else if (kind === 'star'){ g.fillStyle = '#ffd23f'; const s = (x, y, r) => { g.beginPath(); for (let i = 0; i < 10; i++){ const a = i / 10 * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? r * .45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.fill(); }; s(w / 2, h / 2, 14); }
    else if (kind === 'heart'){ g.fillStyle = '#f4f2ff'; [[2, 0, 3, 1], [7, 0, 3, 1], [1, 1, 10, 3], [2, 4, 8, 1], [3, 5, 6, 1], [4, 6, 4, 1], [5, 7, 2, 1]].forEach(([x, y, ww, hh]) => g.fillRect(20 + x * 2, 10 + y * 2.5, ww * 2, hh * 2.5)); }
    else if (kind === 'orbit'){ g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(w / 2, h / 2, 8, 0, 7); g.fill(); g.strokeStyle = '#f4f2ff'; g.lineWidth = 2; g.beginPath(); g.ellipse(w / 2, h / 2, 22, 7, -.3, 0, 7); g.stroke(); }
    else if (kind === 'pirate'){ g.fillStyle = '#101014'; g.fillRect(0, 0, w, h); g.fillStyle = '#f4f2ff'; g.beginPath(); g.arc(w / 2, 16, 8, 0, 7); g.fill(); g.fillRect(w / 2 - 5, 20, 10, 6);
      g.fillStyle = '#101014'; g.fillRect(w / 2 - 5, 13, 3, 3); g.fillRect(w / 2 + 2, 13, 3, 3); g.fillStyle = '#f4f2ff'; [[-1, 1], [1, -1]].forEach(([a, b]) => { g.save(); g.translate(w / 2, 32); g.rotate(a * .6); g.fillRect(-14, -1.5, 28, 3); g.restore(); }); }
    else if (kind === 'moon'){ g.fillStyle = '#16244a'; g.fillRect(0, 0, w, h); g.fillStyle = '#9fd4ff'; g.beginPath(); g.arc(w / 2, h / 2, 12, 0, 7); g.fill(); g.fillStyle = '#d9ecff'; g.beginPath(); g.arc(w / 2 - 3, h / 2 - 3, 5, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, h - 3, w, 3);
  });
}
function makeBoat(color, style, lk, o = {}){
  const T = R3.T, C = r3BoatLook(color, style, lk), sp = BOAT_SPECS[C.hull], boat = new T.Group(), model = new T.Group(); boat.add(model); model.rotation.y = Math.PI / 2;
  C.seed = [...String(o.name || '') + C.livery].reduce((a, ch) => a * 31 + ch.charCodeAt(0) | 0, 5);
  const style2 = C.hull, col = new T.Color(C.glow), x0 = sp.w[0][0], x1 = sp.w[sp.w.length - 1][0], L = x1 - x0, env = C.custom ? o.env || r3Env(R3.renderer) : null;
  const name = C.name || LOOK.cleanTxt(o.name, 9);
  const hullM = r3Paint(C.finish, { map: boatTex(C, name), side: T.DoubleSide, ...(C.finish === 'gloss' ? { metalness: .35, roughness: .3, clearcoatRoughness: .08 } : {}) }, env);
  hullM.map.flipY = false; hullM.map.needsUpdate = true;
  const deckM = new T.MeshPhysicalMaterial({ map: deckTex(C), metalness: .3, roughness: .35, clearcoat: .8, side: T.DoubleSide });
  deckM.map.flipY = false; deckM.map.needsUpdate = true;
  const paint = r3Paint(C.finish, { color: new T.Color(C.paint) }, env);
  const carbon = new T.MeshStandardMaterial({ color: 0x0c0c10, metalness: .5, roughness: .45 });
  const chrome = new T.MeshStandardMaterial({ color: 0xd8dbe8, metalness: 1, roughness: .18 });
  if (env){ chrome.envMap = env; chrome.envMapIntensity = .8; }
  const glassM = new T.MeshPhysicalMaterial({ color: 0x05060f, metalness: .9, roughness: .05, clearcoat: 1, transparent: true, opacity: .88 });
  const red = new T.MeshBasicMaterial({ color: new T.Color(5, .22, .28) }), green = new T.MeshBasicMaterial({ color: new T.Color(.2, 4, .6) });
  const white = new T.MeshBasicMaterial({ color: new T.Color(3.2, 3.2, 3.6) }), neon = new T.MeshBasicMaterial({ color: col.clone().multiplyScalar(2.8) });
  const trim = new T.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.15) });   // long gunwale lines: softer, or the bloom washes the whole start grid out
  const add = (geo, mat, x, y, z, rx, ry, rz) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx || 0, ry || 0, rz || 0); model.add(m); return m; };
  const finM = r3Paint(C.finish, { color: new T.Color(C.paint), side: T.DoubleSide }, env);
  const fin = (len, hgt) => new T.ShapeGeometry(new T.Shape([[0, 0], [len, 0], [len * .3, hgt], [-len * .25, hgt]].map(([a, b]) => new T.Vector2(-a, b))));   // swept-back fin, leading edge forward
  const sheer = x => lerpKeys(sp.sheer, x), wid = x => lerpKeys(sp.w, x), outer = Math.max(...sp.hulls.map(Math.abs));
  // hulls (+ a transom on each) and the deck over them
  const xs = []; for (let i = 0; i <= 40; i++) xs.push(x0 + L * i / 40);
  const V = Array.from({ length: 11 }, (_, i) => i / 10);
  sp.hulls.forEach(zc => {
    model.add(new T.Mesh(loftGeo(xs, x => hullRing(sp, x, zc), V, x0, L, false), hullM));
    const tg = new T.ShapeGeometry(new T.Shape(hullRing(sp, x0, zc).map(([z, y]) => new T.Vector2(z, y)))); tg.rotateY(-Math.PI / 2); add(tg, hullM, x0, 0, 0);
  });
  const dEnd = sp.hulls.length > 1 ? x1 - .9 : x1, dxs = xs.filter(x => x <= dEnd);
  const deckRing = x => { const W2 = outer + wid(x) * .97, h = sheer(x); return [[-W2, h], [-W2 * .5, h + .03], [0, h + .05], [W2 * .5, h + .03], [W2, h]]; };
  model.add(new T.Mesh(loftGeo(dxs, deckRing, [0, .25, .5, .75, 1], x0, L, false), deckM));
  if (sp.hulls.length > 1){ const fr = deckRing(dEnd), sg = new T.ShapeGeometry(new T.Shape([...fr.map(([z, y]) => new T.Vector2(z, y)), new T.Vector2(outer - .3, fr[0][1] - .35), new T.Vector2(-outer + .3, fr[0][1] - .35)]));
    sg.rotateY(Math.PI / 2); add(sg, carbon, dEnd, 0, 0); }                                            // front face of the bridge deck between the hulls
  // gunwale neon + nav lights (red port / green starboard) + white bow light + red stern lights
  sp.hulls.forEach(zc => [-1, 1].forEach(sd => { if (sp.hulls.length > 1 && Math.sign(zc) !== sd) return;
    add(new T.BoxGeometry(3.6, .022, .022), trim, -.5, sheer(-.5) - .07, zc + sd * (wid(-.5) * 1.01 + .012)); }));
  [-1, 1].forEach(sd => add(new T.BoxGeometry(.12, .07, .05), sd < 0 ? red : green, 1.1, sheer(1.1) + .02, sd * (outer + wid(1.1) * .95)));
  add(new T.BoxGeometry(.08, .06, .08), white, x1 - .25, sheer(x1 - .25) + .06, 0);
  sp.hulls.forEach(zc => add(new T.BoxGeometry(.03, .06, .5), red, x0 - .01, sheer(x0) - .12, zc));
  const flames = [];
  const tailG = new T.ConeGeometry(.55, 6, 10, 1, true); tailG.rotateZ(-Math.PI / 2); tailG.translate(-3, 0, 0);
  const flameMat = new T.MeshBasicMaterial({ color: new T.Color(1.3, 1.5, 1.8), transparent: true, opacity: .55, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
  const outboard = (z) => {                       // racing outboard: cowling in the boat colour, carbon leg, rooster tail behind it
    add(new T.BoxGeometry(.5, .62, .4), paint, x0 - .28, sheer(x0) + .2, z);
    add(new T.BoxGeometry(.52, .1, .42), carbon, x0 - .28, sheer(x0) + .52, z);
    add(new T.BoxGeometry(.04, .05, .42), neon, x0 - .54, sheer(x0) + .3, z);
    add(new T.BoxGeometry(.16, 1.0, .1), carbon, x0 - .36, sheer(x0) - .4, z);
    const f = add(tailG, flameMat, x0 - .5, .15, z, 0, 0, -.32); f.visible = false; f.userData.dyn = true; flames.push(f); };
  let flagAt = null;
  if (style2 === 0){
    add(new T.BoxGeometry(1.7, .1, 1.5), carbon, -1.05, sheer(-1.05) + .01, 0);                                          // cockpit
    [-1, 1].forEach(sd => { add(new T.BoxGeometry(.5, .32, .44), carbon, -1.3, sheer(-1.3) + .2, sd * .4); add(new T.BoxGeometry(.12, .5, .44), paint, -1.55, sheer(-1.3) + .38, sd * .4); });
    add(new T.BoxGeometry(.05, .46, 1.62), glassM, -.1, sheer(-.1) + .26, 0, 0, 0, .62);                                  // wraparound screen
    [-1, 1].forEach(sd => add(new T.BoxGeometry(.62, .34, .04), glassM, -.42, sheer(-.42) + .2, sd * .84, 0, sd * .42, 0));
    add(new T.BoxGeometry(.06, .04, 1.66), chrome, -.27, sheer(-.27) + .48, 0);
    [-1, 1].forEach(sd => add(new T.BoxGeometry(.09, .78, .09), carbon, -1.85, sheer(-1.85) + .39, sd * .74, sd * .18, 0, 0));   // radar arch, legs splayed
    add(new T.BoxGeometry(.3, .08, 1.36), carbon, -1.85, sheer(-1.85) + .78, 0);
    add(new T.BoxGeometry(.07, .07, .07), white, -1.85, sheer(-1.85) + .85, 0);
    [-.45, .45].forEach(outboard);
    flagAt = [-1.85, sheer(-1.85) + .82, .55];
  }
  if (style2 === 1){
    const can = add(new T.SphereGeometry(.55, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), glassM, .1, sheer(.1) + .02, 0); can.scale.set(2.3, .95, 1.1);
    const rim = add(new T.TorusGeometry(.55, .035, 6, 28), paint, .1, sheer(.1) + .03, 0, Math.PI / 2, 0, 0); rim.scale.set(2.3, 1.1, 1);
    [-1, 1].forEach(sd => add(fin(.9, .85), finM, -1.85, sheer(-2.25), sd * .72));
    add(new T.BoxGeometry(.5, .06, 2.1), carbon, -2.45, sheer(-2.25) + .86, 0, 0, 0, -.08); add(new T.BoxGeometry(.52, .025, 2.12), neon, -2.45, sheer(-2.25) + .9, 0);
    sp.hulls.forEach(outboard);
    flagAt = [-2.45, sheer(-2.25) + .9, .9];
  }
  if (style2 === 2){
    add(new T.CapsuleGeometry(.4, 3.2, 6, 14), paint, .05, sheer(0) + .1, 0, 0, 0, Math.PI / 2);
    const can = add(new T.SphereGeometry(.42, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), glassM, .75, sheer(0) + .38, 0); can.scale.set(1.9, 1, 1);
    add(new T.BoxGeometry(.4, .05, 2.6), carbon, 2.35, sheer(2.35) + .12, 0); add(new T.BoxGeometry(.42, .02, 2.62), neon, 2.15, sheer(2.35) + .15, 0);    // canard
    add(fin(1.3, 1.05), finM, -1.55, sheer(-2) + .35, 0);                                                                // tail fin
    add(new T.BoxGeometry(.5, .06, 2.0), carbon, -2.3, sheer(-2) + 1.4, 0); add(new T.BoxGeometry(.52, .025, 2.02), neon, -2.3, sheer(-2) + 1.44, 0);
    const noz = new T.CylinderGeometry(.24, .3, .5, 16, 1, true); noz.rotateZ(Math.PI / 2); add(noz, chrome, x0 - .1, sheer(0) - .05, 0);
    add(new T.TorusGeometry(.25, .04, 6, 20), neon, x0 - .36, sheer(0) - .05, 0, 0, Math.PI / 2, 0);
    const f = add(tailG, flameMat, x0 - .3, .2, 0, 0, 0, -.3); f.visible = false; f.scale.y = 1.3; f.userData.dyn = true; flames.push(f);
    flagAt = [-2.3, sheer(-2) + 1.43, .85];
  }
  // a flag on a short pole, streaming back (it flutters: see render3D)
  let flag = null;
  if (C.flag !== 'none' && flagAt){
    const [fx, fy, fz] = flagAt;
    add(new T.CylinderGeometry(.018, .018, .75, 6), chrome, fx, fy + .37, fz);
    const fgeo = new T.PlaneGeometry(.62, .4); fgeo.translate(-.31, 0, 0);
    flag = new T.Mesh(fgeo, new T.MeshBasicMaterial({ map: r3Flag(C.flag, C.flagC), side: T.DoubleSide, color: new T.Color(.9, .9, .9) }));
    flag.position.set(fx, fy + .55, fz); flag.rotation.y = .5; flag.userData.dyn = true; model.add(flag);
  }
  // underglow on the water, a red stern reflection, and the wake (a separate object so it stays flat on the water)
  const light = new T.PointLight(col, 2, 7, 1.6); light.position.set(0, .15, 0); boat.add(light);   // low, by the waterline: lights the hull sides, not the deck (a lit deck blooms out the whole grid)
  const glowG = new T.PlaneGeometry(4.2, 7.2); glowG.rotateX(-Math.PI / 2);
  const glow = new T.Mesh(glowG, new T.MeshBasicMaterial({ map: R3.glowTex, color: col.clone().multiplyScalar(.4), transparent: true, blending: T.AdditiveBlending, depthWrite: false })); boat.add(glow);
  const reflG = new T.PlaneGeometry(1.6, 6); reflG.rotateX(-Math.PI / 2);
  const refl = new T.Mesh(reflG, new T.MeshBasicMaterial({ map: R3.glowTex, color: new T.Color(.9, .05, .08), transparent: true, blending: T.AdditiveBlending, depthWrite: false })); refl.position.z = 4.6; boat.add(refl);
  const wG = new T.PlaneGeometry(9, 24); wG.rotateX(-Math.PI / 2); wG.translate(0, 0, 12);
  const stock = C.wake === '#c0f2ff', wc = new T.Color(C.wake);                 // the stock white water keeps exactly its old colours
  const spray = stock ? [1.3, 1.5, 1.8, .9, 1.2, 2.6, 1.3, 1.6, 2] : [wc.r * 1.4 + .15, wc.g * 1.4 + .15, wc.b * 1.4 + .15, wc.r * 1.1 + .3, wc.g * 1.1 + .3, wc.b * 1.6 + .4, wc.r * 1.4 + .15, wc.g * 1.4 + .15, wc.b * 1.5 + .2];
  const wake = new T.Mesh(wG, new T.MeshBasicMaterial({ map: wakeTex(), color: stock ? new T.Color(.75, .95, 1.1) : new T.Color(wc.r * .9 + .05, wc.g * .9 + .05, wc.b * .9 + .1), transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false }));
  r3Bake(model, x => x.userData.dyn);
  return { car: boat, boat: true, wheels: [], flames, flameMat, light, glow, refl, wake, flag, holders: [], spray, smoke: stock ? 0xd8f0ff : new T.Color(C.wake).getHex(), glowCol: C.glow, fx: { boostT: -1e9, col: '#ffffff' } };
}

// tyre smoke (cars) / white water mist (boats) at the start: soft sprites that billow, drift and fade
function r3PuffPool(){
  const T = R3.T; if (!R3.puffs){ R3.puffs = Array.from({ length: 28 }, () => { const sp = new T.Sprite(new T.SpriteMaterial({ map: R3.glowTex, transparent: true, depthWrite: false, opacity: 0 }));
    sp.visible = false; R3.scene.add(sp); return { sp, life: 0 }; }); R3.puffI = 0; }
}
function r3Puff(x, y, z, vx, vy, vz, size, col, life){
  r3PuffPool();
  const q = R3.puffs[R3.puffI = (R3.puffI + 1) % R3.puffs.length];
  q.sp.position.set(x, y, z); q.v = [vx, vy, vz]; q.size = size; q.life = q.max = life; q.sp.material.color.set(col); q.sp.visible = true;
}
function r3Puffs(s){ (R3.puffs || []).forEach(q => { if (q.life <= 0) return; q.life -= s; if (q.life <= 0){ q.sp.visible = false; return; }
  const k = 1 - q.life / q.max; q.sp.position.x += q.v[0] * s; q.sp.position.y += q.v[1] * s; q.sp.position.z += q.v[2] * s; q.v[0] *= .96; q.v[2] *= .96;
  q.sp.scale.setScalar(q.size * (.6 + k * 1.8)); q.sp.material.opacity = (k < .15 ? k / .15 : 1 - (k - .15) / .85) * .55; }); }
function r3LaunchPuffs(m, f, launch, boat, mine){
  const now = performance.now(); if (now - (m.puffT || 0) < (mine ? 70 : 140)) return; m.puffT = now;   // a puff every few frames, not every frame
  const p = m.car.position, sz = mine ? .75 : 1;                                     // your own is right under the camera: keep it smaller
  [-1, 1].forEach(sd => { if (Math.random() > launch * .9) return;
    if (boat){
      const x = p.x - f.fx * 2.7 + f.rx * sd * .7, z = p.z - f.fz * 2.7 + f.rz * sd * .7;
      r3Puff(x, .3, z, -f.fx * 3 + f.rx * sd * 1.5, 1 + Math.random(), -f.fz * 3 + f.rz * sd * 1.5, (2 + Math.random()) * sz, m.smoke || 0xd8f0ff, 1 + Math.random() * .5);
      for (let k = 0; k < 2; k++) sparkEmit(x, .2, z, -f.fx * (2 + Math.random() * 5) + f.rx * sd * Math.random() * 3, 2.5 + Math.random() * 4.5, -f.fz * (2 + Math.random() * 5) + f.rz * sd * Math.random() * 3, m.spray ? m.spray[6] : 1.3, m.spray ? m.spray[7] : 1.6, m.spray ? m.spray[8] : 2, .5 + Math.random() * .4);
    } else {
      const x = p.x - f.fx * 1.42 + f.rx * sd * .9, z = p.z - f.fz * 1.42 + f.rz * sd * .9;
      r3Puff(x, p.y + .35, z, -f.fx * 2 + f.rx * sd * 1.2, .5 + Math.random() * .6, -f.fz * 2 + f.rz * sd * 1.2, (1.5 + Math.random() * .7) * sz, m.smoke || 0x9c96b4, 1.1 + Math.random() * .6);
      if (Math.random() < .5) sparkEmit(x, p.y + .1, z, -f.fx * 4 + (Math.random() - .5) * 2, .4 + Math.random(), -f.fz * 4 + (Math.random() - .5) * 2, 2.4, 1.5, .6, .25 + Math.random() * .2);
    }
  });
}
function r3Dispose(o){
  const keep = new Set([R3.glowTex, R3.wakeTex]);
  o.traverse(x => { if (x.geometry) x.geometry.dispose();
    (Array.isArray(x.material) ? x.material : x.material ? [x.material] : []).forEach(mt => { ['map', 'emissiveMap', 'roughnessMap', 'normalMap'].forEach(k => { if (mt[k] && !keep.has(mt[k])) mt[k].dispose(); }); mt.dispose(); }); });
}
function newStreak(L, z){
  let a; do { a = Math.random() * 6.283; } while (a > 4.2 && a < 5.2);          // not straight below the camera, where your car is
  L.a = a; L.r = 2.2 + Math.random() * 3.4; L.z = z; L.w = .03 + Math.random() * .06; L.len = .6 + Math.random() * .9;
  return L;
}

/* ---------------- per race ---------------- */
async function setupRace3D(){
  const T = R3.T, scene = R3.scene;
  // road or water: same route, different world (the sea course is flat)
  R3.flatOn = !!RACE.sea; R3.roadW.visible = !RACE.sea; R3.seaW.visible = !!RACE.sea; R3.bloom.threshold = RACE.sea ? .92 : .82;
  R3.cars.forEach(c => { scene.remove(c.car); c.wake && scene.remove(c.wake); r3Dispose(c.car); c.wake && r3Dispose(c.wake); }); R3.cars.clear();   // free last race's cars on the GPU
  RACE.cars.forEach((c, i) => { const m = RACE.sea ? makeBoat(c.color, c.style, c.look && c.look.boat, { name: c.name }) : makeCar(c.color, c.style, c.look && c.look.car, { name: c.name }); scene.add(m.car); m.wake && scene.add(m.wake);
    c.glowC = m.glowCol;
    // only your own car carries a real light: every extra light makes every lit pixel cost more, and 6-8 of them tanked big party races.
    // Everyone else's underglow is the glow decal underneath, which looks the same from behind.
    if (c !== RACE.me && m.light){ m.car.remove(m.light); m.light.dispose(); m.light = null; }
    R3.cars.set(c.id, m); });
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
  R3.camPos = null; R3.fovKick = 0; R3.goT = 0; (R3.puffs || []).forEach(q => { q.life = 0; q.sp.visible = false; });
  // compile every shader this race will need now, during the countdown, instead of the moment it's first seen
  // (the smoke at GO and the first boost flames used to stall a frame or two, badly in Discord)
  try { r3PuffPool(); const hidden = [];
    R3.puffs.forEach(q => { hidden.push(q.sp); q.sp.visible = true; });
    R3.cars.forEach(m => m.flames.forEach(fm => { hidden.push(fm); fm.visible = true; }));
    R3.renderer.compile(R3.scene, R3.camera); hidden.forEach(o => o.visible = false);
  } catch (e){ console.warn('[orbit] precompile', e); }
  R3.active = true; document.body.classList.add('racing3d');
  R3.resize();
}
function stop3D(){
  if (!R3.ok) return;
  R3.active = false; document.body.classList.remove('racing3d');
  try { R3.renderer.setRenderTarget(null); R3.renderer.clear(); } catch(e){}
  R3.cars.forEach(c => { R3.scene.remove(c.car); c.wake && R3.scene.remove(c.wake); }); R3.cars.clear();
}

/* ---------------- render ---------------- */
function render3D(t, dt){
  const T = R3.T, cam = R3.camera, me = RACE.me, s = dt / 1000;
  // cars
  // launch: the moment the lights go green every car squats and lurches, wheels spin up in tyre smoke (boats: bow up, spray)
  if (RACE.phase !== 'count' && !R3.goT) { R3.goT = t; RACE.shake = Math.max(RACE.shake || 0, 260); }
  const lk = R3.goT ? (t - R3.goT) / 1000 : -1, launch = lk < 0 || lk > 1.6 ? 0 : lk < .12 ? lk / .12 : Math.exp(-(lk - .12) * 2.6);
  RACE.cars.forEach(c => {
    const m = R3.cars.get(c.id); if (!m) return;
    const f = frameAt(VD(c));
    // body motion: the nose points where the car is steering (racing lines come from steerCars in race.js),
    // roll in corners and lane changes, nose up on a boost, dip when slowing, light suspension bob
    const L = m.life || (m.life = { p1: Math.random() * 6.28, p3: Math.random() * 6.28, pv: c.v, acc: 0, pitch: 0, roll: 0, pvx: 0 });
    const tm = t / 1000, live = Math.min(1, c.v / 18), vx = c.ai ? c.ai.vx : 0;
    const turn = frameAt(VD(c) + 9).h - frameAt(VD(c) - 3).h;
    const steer = Math.atan2(vx, Math.max(6, c.v)) * 1.6;
    const ax = (vx - L.pvx) / Math.max(s, .001); L.pvx = vx;
    L.acc += ((c.v - L.pv) / Math.max(s, .001) - L.acc) * Math.min(1, s * 5); L.pv = c.v;
    L.pitch += (Math.max(-.07, Math.min(.06, -L.acc * .0032)) - L.pitch) * Math.min(1, s * 6);
    L.roll += (Math.max(-.08, Math.min(.08, turn * c.v * .02 + ax * .012)) - L.roll) * Math.min(1, s * 5);
    const bob = (Math.sin(tm * 9 + L.p3) * .012 + Math.sin(tm * 23 + L.p1) * .005) * live + (c.flame > .3 ? (Math.random() - .5) * .02 : 0);
    if (m.boat){
      // on the water: rides the swell, climbs onto the plane with speed (bow up), banks into turns, skips on a boost
      const plane = Math.min(1, c.v / 30), swell = Math.sin(tm * 2.1 + L.p1) * .07 + Math.sin(tm * 3.7 + L.p3) * .04;
      const skip = c.flame > .3 ? Math.abs(Math.sin(tm * 9 + L.p1)) * .09 : 0;
      m.car.position.set(f.x + f.rx * c.x, -.36 + plane * .2 + swell * (1 - plane * .5) + skip, f.z + f.rz * c.x);
      if (launch) m.car.position.y -= launch * .12 * (lk < .12 ? 1 : 0) - launch * .05;        // stern digs in, then she lifts
      m.car.rotation.set(.015 + plane * .075 + launch * .17 - L.pitch * 1.6 + Math.sin(tm * 1.7 + L.p3) * .025, -f.h - turn * .35 + R3.steerSign * steer, -L.roll * 1.5 + Math.sin(tm * 1.3 + L.p1) * .03, 'YXZ');
      const y0 = .07 - m.car.position.y; m.glow.position.y = y0; m.refl.position.y = y0;          // keep the glow on the water, not under it
      const w = m.wake, run = c.v > 2 && RACE.phase !== 'count';
      w.position.set(m.car.position.x - f.fx * 2.6, .04, m.car.position.z - f.fz * 2.6); w.rotation.y = m.car.rotation.y;
      w.material.opacity += ((run ? Math.min(.95, .25 + c.v / 45) : .08) - w.material.opacity) * Math.min(1, s * 4);
      w.scale.set(.8 + Math.min(.5, c.v / 90), 1, .35 + Math.min(1.1, c.v / 40) + (c.flame > .3 ? .3 : 0));
    } else {
    m.car.position.set(f.x + f.rx * c.x, f.y + bob, f.z + f.rz * c.x);
    m.car.rotation.set(Math.atan(f.slope) * .9 + L.pitch + launch * .075, -f.h - turn * .35 + R3.steerSign * steer, L.roll + (launch ? (Math.random() - .5) * .025 * launch : 0), 'YXZ');
    if (launch){ m.car.position.y += launch * .03; m.car.position.x += (Math.random() - .5) * .05 * launch; m.car.position.z += (Math.random() - .5) * .05 * launch; }   // squat + shudder
    }
    m.wheels.forEach(w => w.rotation.z -= (c.v + launch * 40) * s / .38);                 // wheelspin off the line
    if (launch > .08 && Math.abs(VD(c) - VD(me)) < 45) r3LaunchPuffs(m, f, launch, !!m.boat, c === me);
    const fl = c.flame;
    m.flames.forEach(fm => { fm.visible = fl > .04; fm.scale.set(.35 + fl * (c.nitro ? .55 : .4) * (.75 + Math.random() * .5), .7 + fl * .35, .7 + fl * .35); });
    if (fl > .04){ if (m.boat){ const k = c.nitro ? 3 : 0; m.flameMat.color.setRGB(m.spray[k], m.spray[k + 1], m.spray[k + 2]); }      // rooster tail of spray
      else m.flameMat.color.setRGB(...r3FlameRGB(m.flameKind, !!c.nitro, t)); }
    if (m.flag) m.flag.rotation.y = .5 + Math.sin(t / 140 + (m.life ? m.life.p1 : 0)) * .22 + Math.sin(t / 61) * .08;       // flutter
    if (m.light) m.light.intensity = 6 + fl * 5;
  });
  // chase camera
  const cf = frameAt(VD(me) - 7.4), lf = frameAt(VD(me) + 12);
  const want = new T.Vector3(cf.x + cf.rx * me.x * .85, cf.y + (RACE.sea ? 3.6 : 2.75), cf.z + cf.rz * me.x * .85);   // a little higher on the water so you see the deck and the wake
  if (!R3.camPos) R3.camPos = want.clone();
  R3.camPos.lerp(want, 1 - Math.exp(-s * 22));
  cam.position.copy(R3.camPos);
  if (RACE.shake > 0){ const k = Math.min(1, RACE.shake / 400) * .16; cam.position.x += (Math.random() - .5) * k; cam.position.y += (Math.random() - .5) * k; }
  RACE.shake = Math.max(0, RACE.shake - dt);
  { const vib = Math.min(1, Math.max(0, me.v - 14) / 60) * (me.nitro && me.flame > .3 ? .07 : .028);   // engine/road vibration at speed
    cam.position.x += (Math.random() - .5) * vib; cam.position.y += (Math.random() - .5) * vib; }
  cam.lookAt(lf.x + lf.rx * me.x * .7, lf.y + 1.1, lf.z + lf.rz * me.x * .7);
  cam.rotation.z += (frameAt(VD(me) + 30).h - frameAt(VD(me)).h) * -.35;            // lean into curves
  if (me.flame > .6 && me.nitro) R3.fovKick = Math.min(10, R3.fovKick + s * 60);
  R3.fovKick = Math.max(0, R3.fovKick - s * 6);
  cam.fov = Math.min(88, 60 + Math.max(0, me.v - 12) * .26 + R3.fovKick * .7); cam.updateProjectionMatrix();
  R3.sky.position.copy(cam.position);
  if (RACE.sea){ R3.water.position.set(cam.position.x, 0, cam.position.z); R3.waterMat.uniforms.uT.value = t / 1000; R3.waterMat.uniforms.uCam.value.copy(cam.position);
    R3.lighthouses.forEach((p, i) => p.rotation.y += s * (.55 + i * .07)); }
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
  R3.bloom.strength = (RACE.sea ? .36 : .6) + (me.nitro ? me.flame * .18 : 0);           // calmer bloom on the water: neon + spray already glow
  r3Puffs(s);
  // can't keep up (a big party race on an older laptop)? render fewer pixels, in steps, until it can. Pixel art hides it well.
  if (dt < 200){ R3.pfAcc = (R3.pfAcc || 0) + dt; R3.pfN = (R3.pfN || 0) + 1;
    if (R3.pfAcc > 2500){ const avg = R3.pfAcc / R3.pfN; R3.pfAcc = 0; R3.pfN = 0; if (avg > 26 && (R3.qual || 1) > .6){ R3.qual = Math.max(.6, (R3.qual || 1) - .15); R3.resize(); } } }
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
  R3.trails = new Map();
  RACE.cars.forEach(c => {
    const N = 26, meshes = [-1, 1].map(() => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 2 * 3), 3)); g.setAttribute('color', new T.BufferAttribute(new Float32Array(N * 2 * 3), 3));
      const idx = []; for (let i = 0; i < N - 1; i++){ const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(idx);
      const m = new T.Mesh(g, R3.trailMat); m.frustumCulled = false; R3.scene.add(m); return m; });
    const tyre = [-1, 1].map(() => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 2 * 3), 3)); g.setAttribute('color', new T.BufferAttribute(new Float32Array(N * 2 * 3), 3));
      const idx = []; for (let i = 0; i < N - 1; i++){ const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(idx);
      const m = new T.Mesh(g, R3.trailMat); m.frustumCulled = false; R3.scene.add(m); return m; });
    R3.trails.set(c.id, { meshes, tyre, thist: [], hist: [], N, col: new T.Color(c.glowC || c.color) });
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
  m.fx.boostT = performance.now(); m.fx.col = b.col;
  if (b.dv >= 24){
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
  R3.hoopMat.color.setRGB(.2 + pulse * .7, 1.3 + pulse * 1.5, 1.6 + pulse * 1.5);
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
    const f = frameAt(VD(c)), base = m.car.position;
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
    const f = frameAt(VD(c)), p = m.car.position, n = c.flame > .15 ? (c.nitro ? 4 : 2) : 1;
    for (let k = 0; k < n; k++){
      const side = Math.random() < .5 ? -1 : 1, nitro = c.nitro && c.flame > .3;
      const x = p.x - f.fx * 2.4 + f.rx * side * (.3 + Math.random() * .4), z = p.z - f.fz * 2.4 + f.rz * side * (.3 + Math.random() * .4);
      const bk = -(4 + Math.random() * 6);
      if (c.flame > .15) sparkEmit(x, p.y + .4, z, f.fx * bk + (Math.random() - .5) * 2, 1 + Math.random() * 2.5, f.fz * bk + (Math.random() - .5) * 2, RACE.sea ? 1.2 : nitro ? 1.6 : 3, RACE.sea ? 1.6 : nitro ? .9 : 1.4, RACE.sea ? 2.4 : nitro ? 3.2 : .3, .5 + Math.random() * .3);
      else sparkEmit(x, p.y + .1, z, f.fx * bk + (Math.random() - .5) * 3, .5 + Math.random() * 1.5, f.fz * bk + (Math.random() - .5) * 3, 1.8, 1.8, 2.6, .25 + Math.random() * .2);
    }
  });
  // Rocket League-style wheel trails: glowing ribbons from the rear wheels whenever the car moves.
  // Longer with speed; brighter and in the boost colour right after a boost.
  RACE.cars.forEach(c => {
    const tr = R3.trails.get(c.id), m = R3.cars.get(c.id); if (!tr || !m || !tr.tyre) return;
    const f = frameAt(VD(c)), p = m.car.position, boost = c.flame > .15;
    const bc = (now - m.fx.boostT) < 1800 && c === RACE.me ? new T.Color(m.fx.col) : null, col = bc || tr.col;
    const wheel = RACE.sea ? sd => [p.x - f.fx * 2.6 + f.rx * sd * .95, .06, p.z - f.fz * 2.6 + f.rz * sd * .95]      // boats: off the stern quarters, on the water
                           : sd => [p.x - f.fx * 1.42 + f.rx * sd * .86, p.y + .06, p.z - f.fz * 1.42 + f.rz * sd * .86];
    tr.thist.unshift({ t: now, w: [-1, 1].map(wheel) });
    const moving = c.v > 4 && RACE.phase !== 'count';
    const life = !moving ? 0 : (boost ? 600 : 340 + Math.min(220, c.v * 3));
    const inten = !moving ? 0 : (boost ? 1 : .55 + Math.min(.3, c.v / 120));
    tr.thist = tr.thist.filter((h, i) => i === 0 || now - h.t < life).slice(0, tr.N);
    const hw = boost ? .17 : .13;
    tr.tyre.forEach((mesh, side) => { const P = mesh.geometry.attributes.position, C = mesh.geometry.attributes.color, H = tr.thist;
      for (let i = 0; i < tr.N; i++){ const h = H[Math.min(i, H.length - 1)], [x, y, z] = h.w[side], k = i / tr.N, fd = Math.pow(1 - k, 1.4) * inten * (H.length > 1 ? 1 : 0);
        const w = hw * (1 - k * .6);                                                       // tapers towards the tail
        P.setXYZ(i * 2, x - f.rx * w, y, z - f.rz * w); P.setXYZ(i * 2 + 1, x + f.rx * w, y, z + f.rz * w);
        const r = col.r * fd + fd * .25, g = col.g * fd + fd * .25, b = col.b * fd + fd * .25;     // a little white in the core
        C.setXYZ(i * 2, r, g, b); C.setXYZ(i * 2 + 1, r, g, b); }
      P.needsUpdate = true; C.needsUpdate = true; });
    // sparkle off the wheels (more at speed and on boosts), only for cars near you
    if (moving && RACE.sea && Math.abs(VD(c) - VD(RACE.me)) < 70){
      // spray: thrown out sideways off the stern quarters and the bow, whiter and higher on a boost
      const rate = boost ? 1 : Math.min(.8, c.v / 60);
      [-1, 1].forEach(sd => { for (let k = 0; k < 2; k++){ if (Math.random() > rate) continue;
        const bow = k === 1, bx = bow ? p.x + f.fx * 1.6 + f.rx * sd * 1.0 : wheel(sd)[0], bz = bow ? p.z + f.fz * 1.6 + f.rz * sd * 1.0 : wheel(sd)[2], out = (bow ? 1.8 : 1) + Math.random() * 1.8, br = (boost ? 1.4 : .9) * (.7 + Math.random() * .5);
        sparkEmit(bx, .15, bz, f.fx * c.v * .9 + f.rx * sd * out, (bow ? 1 : 1.6) + Math.random() * (boost ? 3.2 : 2), f.fz * c.v * .9 + f.rz * sd * out,      // they travel with the boat, so they don't fly into the camera
          1.1 * br, 1.45 * br, 1.9 * br, .22 + Math.random() * .25); } });
    }
    else if (moving && Math.abs(VD(c) - VD(RACE.me)) < 60){
      const rate = boost ? .9 : Math.min(.45, c.v / 120);
      [-1, 1].forEach(sd => { if (Math.random() > rate) return; const [x, y, z] = wheel(sd), br = boost ? 2.4 : 1.6;
        sparkEmit(x + (Math.random() - .5) * .2, y + .05, z + (Math.random() - .5) * .2, f.fx * c.v * .85 + (Math.random() - .5) * 1.5, .6 + Math.random() * 1.6, f.fz * c.v * .85 + (Math.random() - .5) * 1.5,
          col.r * br + .3, col.g * br + .3, col.b * br + .3, .25 + Math.random() * .25); });
    }
  });
  // air trails peeling off the back corners of your car
  { const A = R3.air, c = RACE.me, m = R3.cars.get(c.id);
    if (m){ const f = frameAt(VD(c)), p = m.car.position, nit = c.nitro && c.flame > .3;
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
      while (cnt-- > 0){ const f = frameAt(VD(c) + 16 + Math.random() * 44), lat = (Math.random() - .5) * 15, h = .25 + Math.random() * 4.2, br = .45 + Math.random() * .6;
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
  const SP = R3.sparks, cp = cam.position;
  for (let i = 0; i < SP.n; i++){
    if (SP.life[i] > 0){ const dx = SP.pos[i * 3] - cp.x, dy = SP.pos[i * 3 + 1] - cp.y, dz = SP.pos[i * 3 + 2] - cp.z; if (dx * dx + dy * dy + dz * dz < 16) SP.life[i] = 0; }
    if (SP.life[i] <= 0){ SP.col[i * 3] = SP.col[i * 3 + 1] = SP.col[i * 3 + 2] = 0; continue; }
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
