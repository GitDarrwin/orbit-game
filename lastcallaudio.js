/* =====================================================================
   LAST CALL: lounge jazz + sound effects, synthesised live (Web Audio)
   Slow swing in C minor: walking bass, brushes and ride, Rhodes-style
   comping, a vibraphone that noodles now and then, rain on the window.
   tension(true) strips it to bass and a heartbeat for call-outs.
   ===================================================================== */
const LCA = { on: false, bpm: 96 };
const LCA_CH = [   // root (bass), voicing (MIDI) per bar
  [36, [51, 55, 58, 62]], [41, [51, 56, 60, 63]], [34, [50, 53, 56, 60]], [39, [50, 55, 58, 63]],
  [32, [51, 55, 56, 60]], [38, [50, 53, 56, 60]], [31, [53, 56, 59, 62]], [36, [51, 55, 58, 62]] ];
const LCA_PENTA = [60, 63, 65, 67, 70, 72, 75, 77];
const lcaF = m => 440 * Math.pow(2, (m - 69) / 12);

function lcaCtx(){ try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); return AC; } catch (e){ return null; } }
function lcaSetup(){
  const ctx = lcaCtx(); if (!ctx || LCA.ctx) return !!ctx; const A = LCA; A.ctx = ctx;
  A.out = ctx.createGain(); A.out.gain.value = 0; A.out.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3; comp.connect(A.out);
  A.bus = ctx.createGain(); A.bus.gain.value = .9; A.bus.connect(comp);
  const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1; A.noise = nb;
  const ir = ctx.createBuffer(2, ctx.sampleRate * 2.2, ctx.sampleRate);
  for (let c = 0; c < 2; c++){ const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3); }
  A.verb = ctx.createConvolver(); A.verb.buffer = ir; const vg = ctx.createGain(); vg.gain.value = .35; A.verb.connect(vg).connect(A.bus);
  const sec = n => { const g = ctx.createGain(); g.gain.value = 1; g.connect(A.bus); A[n] = g; return g; };
  sec('gBass'); sec('gKeys'); sec('gDrums'); sec('gVibes'); sec('gRain');
  A.gKeys.gain.value = .9; A.gVibes.gain.value = .7;
  // a lowpassed "old record" warmth on the band, not the effects
  A.sfx = ctx.createGain(); A.sfx.gain.value = 1; A.sfx.connect(comp);
  // rain: looped filtered noise
  const rn = ctx.createBufferSource(); rn.buffer = nb; rn.loop = true;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 300;
  const rg = ctx.createGain(); rg.gain.value = .045; rn.connect(lp).connect(hp).connect(rg).connect(A.gRain); rn.start();
  return true;
}
function lcaEnv(g, t, a, peak, d){ g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); }
function lcaNoise(t, dur, type, freq, q, vol, dest, decay){
  const A = LCA, s = A.ctx.createBufferSource(); s.buffer = A.noise;
  const f = A.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q || 1;
  const g = A.ctx.createGain(); lcaEnv(g, t, .002, vol, decay || dur);
  s.connect(f).connect(g).connect(dest || A.gDrums); s.start(t, Math.random()); s.stop(t + dur + .1);
}

/* ---------------- the band ---------------- */
function lcaBass(t, m, dur){
  const A = LCA, o = A.ctx.createOscillator(), o2 = A.ctx.createOscillator(), f = A.ctx.createBiquadFilter(), g = A.ctx.createGain();
  o.type = 'triangle'; o2.type = 'sine'; o.frequency.value = lcaF(m); o2.frequency.value = lcaF(m);
  f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(260, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.32, t + .012); g.gain.exponentialRampToValueAtTime(.12, t + dur * .6); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(f); o2.connect(f); f.connect(g).connect(A.gBass); o.start(t); o2.start(t); o.stop(t + dur + .05); o2.stop(t + dur + .05);
}
function lcaKey(t, m, dur, vol){   // Rhodes-ish: sine with a soft FM bark and tremolo
  const A = LCA, c = A.ctx, o = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), g = c.createGain(), trem = c.createOscillator(), tg = c.createGain();
  o.type = 'sine'; o.frequency.value = lcaF(m); mod.frequency.value = lcaF(m) * 1; mg.gain.setValueAtTime(lcaF(m) * 1.2, t); mg.gain.exponentialRampToValueAtTime(lcaF(m) * .05, t + .4);
  mod.connect(mg).connect(o.frequency);
  trem.frequency.value = 4.5; tg.gain.value = vol * .25; trem.connect(tg).connect(g.gain);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g); g.connect(A.gKeys); g.connect(A.verb);
  [o, mod, trem].forEach(x => { x.start(t); x.stop(t + dur + .05); });
}
function lcaVibe(t, m, dur){
  const A = LCA, c = A.ctx, g = c.createGain();
  [[1, 1], [4, .18], [10, .05]].forEach(([r, v]) => { const o = c.createOscillator(), og = c.createGain(); o.frequency.value = lcaF(m) * r; og.gain.value = v; o.connect(og).connect(g); o.start(t); o.stop(t + dur + .05); });
  const trem = c.createOscillator(), tg = c.createGain(); trem.frequency.value = 5.5; tg.gain.value = .02; trem.connect(tg).connect(g.gain); trem.start(t); trem.stop(t + dur);
  lcaEnv(g, t, .004, .07, dur); g.connect(A.gVibes); g.connect(A.verb);
}
function lcaBar(bar, t0){
  const A = LCA, b = 60 / A.bpm, sw = b * 2 / 3;   // swung eighth
  const [root, voi] = LCA_CH[bar % 8], next = LCA_CH[(bar + 1) % 8][0];
  // walking bass: root, a chord tone, the fifth, then a half step into the next root
  const r = root < 33 ? root + 12 : root, nx = next < 33 ? next + 12 : next;
  const walk = [r, r + (Math.random() < .5 ? 3 : 2), r + 7, nx + (Math.random() < .5 ? -1 : 1)];
  walk.forEach((m, i) => lcaBass(t0 + i * b, m, b * .95));
  // ride: ding, ding-a, ding, ding-a; feet on 2 and 4; brushes swishing on every beat
  for (let i = 0; i < 4; i++){
    lcaNoise(t0 + i * b, .25, 'highpass', 6500, .7, i % 2 ? .05 : .07, A.gDrums, .22);
    if (i % 2) { lcaNoise(t0 + i * b + sw, .18, 'highpass', 6500, .7, .04, A.gDrums, .15); lcaNoise(t0 + i * b, .05, 'bandpass', 9000, 2, .05); }
    const s = A.ctx.createBufferSource(); s.buffer = A.noise; const f = A.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = .6;
    const g = A.ctx.createGain(); g.gain.setValueAtTime(0, t0 + i * b); g.gain.linearRampToValueAtTime(.025, t0 + i * b + b * .45); g.gain.linearRampToValueAtTime(0, t0 + i * b + b);
    s.connect(f).connect(g).connect(A.gDrums); s.start(t0 + i * b, Math.random()); s.stop(t0 + (i + 1) * b + .05);
  }
  if (bar % 4 === 0){ const o = A.ctx.createOscillator(), g = A.ctx.createGain(); o.frequency.setValueAtTime(70, t0); o.frequency.exponentialRampToValueAtTime(40, t0 + .2); lcaEnv(g, t0, .005, .18, .25); o.connect(g).connect(A.gDrums); o.start(t0); o.stop(t0 + .3); }
  // comping: Charleston-ish hits with small variations
  const hits = Math.random() < .5 ? [[0, 1.3], [1 + 2 / 3, .9]] : [[2 / 3, .8], [2, 1.2], [3 + 2 / 3, .5]];
  hits.forEach(([beat, len]) => voi.forEach((m, i) => lcaKey(t0 + beat * b + i * .008, m, len * b + .4, .05)));
  // vibes noodle every other phrase
  if (Math.floor(bar / 4) % 2 === 1 && Math.random() < .85){
    let k = 2 + Math.floor(Math.random() * 4);
    for (let e = 0; e < 8; e++){ if (Math.random() < .4) continue;
      k = Math.max(0, Math.min(LCA_PENTA.length - 1, k + (Math.random() < .5 ? -1 : 1) * (Math.random() < .3 ? 2 : 1)));
      lcaVibe(t0 + Math.floor(e / 2) * b + (e % 2 ? sw : 0), LCA_PENTA[k], b * 1.2); }
  }
}
function lcaTick(){
  const A = LCA; if (!A.on) return;
  A.out.gain.setTargetAtTime(muted ? 0 : .8, A.ctx.currentTime, .05);
  while (A.next < A.ctx.currentTime + .25){
    if (A.tense){ // heartbeat + a single low bass note per bar
      const b = 60 / A.bpm; lcaBass(A.next, 31, b * 2); lcaThump(A.next); lcaThump(A.next + .28); lcaThump(A.next + b * 2); lcaThump(A.next + b * 2 + .28);
    } else lcaBar(A.bar, A.next);
    A.bar++; A.next += 4 * 60 / A.bpm;
  }
}
function lcaThump(t){ const A = LCA, o = A.ctx.createOscillator(), g = A.ctx.createGain(); o.frequency.setValueAtTime(62, t); o.frequency.exponentialRampToValueAtTime(38, t + .15); lcaEnv(g, t, .004, .35, .18); o.connect(g).connect(A.gBass); o.start(t); o.stop(t + .25); }
function lcaStart(){ if (!lcaSetup()) return; const A = LCA; if (A.on) return; A.on = true; A.tense = false; A.bar = 0; A.next = A.ctx.currentTime + .15; clearInterval(A.iv); A.iv = setInterval(lcaTick, 40); lcaTick(); }
function lcaStop(){ const A = LCA; A.on = false; clearInterval(A.iv); if (A.out) A.out.gain.setTargetAtTime(0, A.ctx.currentTime, .15); }
function lcaTension(on){ const A = LCA; if (!A.ctx) return; A.tense = on; const t = A.ctx.currentTime;
  ['gKeys', 'gDrums', 'gVibes'].forEach(k => A[k].gain.setTargetAtTime(on ? 0 : (k === 'gKeys' ? .9 : k === 'gVibes' ? .7 : 1), t, on ? .08 : .6)); }

/* ---------------- sound effects ---------------- */
const lcSfx = {
  ok(){ return !muted && lcaSetup(); },
  blip(i){ if (!this.ok()) return; const c = LCA.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = 'square'; o.frequency.value = (i || 520) + Math.random() * 40; lcaEnv(g, t, .002, .025, .035); o.connect(g).connect(LCA.sfx); o.start(t); o.stop(t + .05); },
  clink(){ if (!this.ok()) return; const c = LCA.ctx, t = c.currentTime; [2650, 3980, 5300].forEach((f, i) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; lcaEnv(g, t + i * .004, .002, .05 / (i + 1), .5); o.connect(g).connect(LCA.sfx); o.connect(g).connect(LCA.verb); o.start(t); o.stop(t + .6); }); },
  stinger(){ if (!this.ok()) return; const c = LCA.ctx, t = c.currentTime, f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass'; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(4200, t + .06); f.frequency.exponentialRampToValueAtTime(700, t + .7);
    lcaEnv(g, t, .01, .2, .8); f.connect(g); g.connect(LCA.sfx); g.connect(LCA.verb);
    [48, 54, 60, 63, 66].forEach(m => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = lcaF(m) * (1 + (Math.random() - .5) * .006); o.connect(f); o.start(t); o.stop(t + .9); });
    const b = c.createOscillator(), bg = c.createGain(); b.frequency.setValueAtTime(90, t); b.frequency.exponentialRampToValueAtTime(40, t + .5); lcaEnv(bg, t, .005, .5, .6); b.connect(bg).connect(LCA.sfx); b.start(t); b.stop(t + .7); },
  click(){ if (!this.ok()) return; const t = LCA.ctx.currentTime; lcaNoise(t, .03, 'highpass', 3000, 1, .5, LCA.sfx, .03); lcaNoise(t + .01, .04, 'bandpass', 1800, 6, .4, LCA.sfx, .04); },
  cock(){ if (!this.ok()) return; const t = LCA.ctx.currentTime; lcaNoise(t, .02, 'bandpass', 2400, 5, .35, LCA.sfx, .02); lcaNoise(t + .09, .03, 'bandpass', 1500, 5, .45, LCA.sfx, .03); },
  spin(){ if (!this.ok()) return; const t = LCA.ctx.currentTime; let at = 0, gap = .03; for (let i = 0; i < 16; i++){ lcaNoise(t + at, .015, 'bandpass', 3200, 8, .22, LCA.sfx, .015); at += gap; gap *= 1.13; } },
  bang(){ if (!this.ok()) return; const c = LCA.ctx, t = c.currentTime;
    lcaNoise(t, .9, 'lowpass', 5000, .5, 1.2, LCA.sfx, .7); lcaNoise(t, .9, 'lowpass', 5000, .5, .6, LCA.verb, .9);
    const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(28, t + .5); lcaEnv(g, t, .002, 1.2, .7); o.connect(g).connect(LCA.sfx); o.start(t); o.stop(t + .8); },
  stamp(good){ if (!this.ok()) return; const c = LCA.ctx, t = c.currentTime; lcaNoise(t, .12, 'lowpass', 600, 1, .7, LCA.sfx, .12);
    (good ? [523, 659, 784] : [233, 220]).forEach((f, i) => { const o = c.createOscillator(), g = c.createGain(); o.type = good ? 'triangle' : 'sawtooth'; o.frequency.value = f; lcaEnv(g, t + .05 + i * .07, .005, .06, good ? .3 : .45); o.connect(g).connect(LCA.sfx); o.start(t); o.stop(t + .8); }); },
  turn(){ if (!this.ok()) return; const c = LCA.ctx, t = c.currentTime; [784, 1047].forEach((f, i) => { const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = f; lcaEnv(g, t + i * .08, .004, .05, .25); o.connect(g).connect(LCA.sfx); o.start(t); o.stop(t + .5); }); },
  tick(){ if (!this.ok()) return; lcaNoise(LCA.ctx.currentTime, .02, 'bandpass', 2000, 4, .12, LCA.sfx, .02); },
  err(){ if (!this.ok()) return; const c = LCA.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = 'square'; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(90, t + .25); lcaEnv(g, t, .005, .05, .28); o.connect(g).connect(LCA.sfx); o.start(t); o.stop(t + .35); }
};
