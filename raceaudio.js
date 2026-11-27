/* =====================================================================
   ORBIT RACE: interactive music + sound (Web Audio, synthesised live)
   Original upbeat track in a classic platformer style: bright major key,
   150 BPM, bouncy FM slap bass, FM brass/bell lead, syncopated stabs.
   Countdown builds up → groove drops on GO → melody joins with speed →
   NITRO = "speed-up" section: key change up a tone, tempo 150 → 166,
   new melody, 16th arps, tom fills. Engine, wind, whooshes and impacts.
   ===================================================================== */
const RA = { ctx: null, ready: false, playing: false, bpm: 150, trans: 0 };
const mtof = m => 440 * Math.pow(2, (m - 69 + (RA.trans || 0)) / 12);
// [root, chord tones] per bar (MIDI). A = cruise (D major), B = nitro section
const RA_A = [ [38, [62, 66, 69, 73]], [35, [59, 62, 66, 69]], [31, [55, 59, 62, 66]], [33, [57, 61, 64, 69]] ];
const RA_B = [ [31, [55, 59, 62, 67]], [33, [57, 61, 64, 69]], [30, [54, 57, 61, 64]], [35, [59, 62, 66, 69]] ];
// melodies: per bar, [16th step, midi, length in 16ths]
const MEL_A = [
  [[0, 74, 2], [3, 78, 1], [4, 81, 3], [7, 78, 1], [8, 76, 2], [10, 74, 2], [12, 76, 4]],
  [[0, 78, 2], [3, 74, 1], [4, 71, 4], [10, 69, 2], [12, 71, 2], [14, 74, 2]],
  [[0, 79, 3], [3, 78, 1], [4, 76, 2], [6, 74, 2], [8, 71, 2], [10, 74, 2], [12, 79, 2], [14, 81, 2]],
  [[0, 81, 4], [6, 83, 1], [7, 81, 1], [8, 79, 1], [9, 78, 1], [10, 76, 2], [12, 73, 2], [14, 76, 2]] ];
const MEL_B = [
  [[0, 83, 2], [2, 86, 2], [4, 83, 1], [5, 81, 1], [6, 79, 2], [8, 81, 2], [10, 83, 2], [12, 86, 4]],
  [[0, 85, 3], [3, 88, 3], [6, 85, 2], [8, 81, 4], [12, 76, 2], [14, 81, 2]],
  [[0, 81, 2], [2, 83, 2], [4, 85, 4], [8, 83, 2], [10, 81, 2], [12, 78, 4]],
  [[0, 86, 3], [3, 85, 1], [4, 83, 2], [6, 81, 2], [8, 78, 2], [10, 81, 2], [12, 83, 2], [14, 85, 2]] ];
const BASS_PAT = [[0, 0, 2], [3, 0, 1], [4, 12, 2], [6, 0, 1], [8, 7, 2], [10, 0, 1], [11, 12, 1], [12, 0, 2], [14, 7, 2]];

function raSetup(ctx){
  const A = RA; A.ctx = ctx;
  const out = ctx.createGain(); out.gain.value = .72;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -10; comp.knee.value = 6; comp.ratio.value = 4; comp.attack.value = .004; comp.release.value = .18;
  const post = ctx.createGain(); post.gain.value = .8; out.connect(comp).connect(post).connect(ctx.destination); A.out = out;
  A.master = ctx.createGain(); A.master.gain.value = 0; A.master.connect(out);
  // noise
  const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1; A.noise = nb;
  // reverb (generated impulse) + tempo delay
  const ir = ctx.createBuffer(2, ctx.sampleRate * 2.4, ctx.sampleRate);
  for (let c = 0; c < 2; c++){ const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2); }
  A.verb = ctx.createConvolver(); A.verb.buffer = ir; const vg = ctx.createGain(); vg.gain.value = .32; A.verb.connect(vg).connect(A.master);
  A.delay = ctx.createDelay(1); A.delay.delayTime.value = 60 / A.bpm * .75; const fb = ctx.createGain(); fb.gain.value = .38; const dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 3200;
  A.delay.connect(dlp).connect(fb).connect(A.delay); const dg = ctx.createGain(); dg.gain.value = .28; dlp.connect(dg).connect(A.master);
  // buses: drums (no duck) / music (sidechain pump + master filter)
  A.drums = ctx.createGain(); A.drums.gain.value = .95; A.drums.connect(A.master);
  A.mfilt = ctx.createBiquadFilter(); A.mfilt.type = 'lowpass'; A.mfilt.frequency.value = 700; A.mfilt.Q.value = .9;
  A.pump = ctx.createGain(); A.music = ctx.createGain(); A.music.gain.value = .8;
  A.music.connect(A.mfilt).connect(A.pump).connect(A.master);
  // engine: detuned saws + sub through soft clip and a speed-tracking filter, plus wind
  A.eng = ctx.createGain(); A.eng.gain.value = 0; A.eng.connect(A.master);
  const ws = ctx.createWaveShaper(), curve = new Float32Array(1024); for (let i = 0; i < 1024; i++){ const x = i / 512 - 1; curve[i] = Math.tanh(x * 2.4); } ws.curve = curve;
  A.engF = ctx.createBiquadFilter(); A.engF.type = 'lowpass'; A.engF.frequency.value = 300; A.engF.Q.value = 2;
  ws.connect(A.engF).connect(A.eng);
  A.engOsc = [['sawtooth', 1, 0], ['sawtooth', 1.004, 7], ['square', .5, 0]].map(([t, m, det]) => { const o = ctx.createOscillator(); o.type = t; o.frequency.value = 50 * m; o.detune.value = det; const g = ctx.createGain(); g.gain.value = t === 'square' ? .5 : .35; o.connect(g).connect(ws); o.start(); o.m = m; return o; });
  const wsrc = ctx.createBufferSource(); wsrc.buffer = nb; wsrc.loop = true; A.windF = ctx.createBiquadFilter(); A.windF.type = 'bandpass'; A.windF.frequency.value = 900; A.windF.Q.value = .7;
  A.wind = ctx.createGain(); A.wind.gain.value = 0; wsrc.connect(A.windF).connect(A.wind).connect(A.master); wsrc.start();
  A.ready = true;
}

/* ---------------- instruments ---------------- */
function raNoise(t, dur, type, freq, q, gain, dest, attack){
  const A = RA, c = A.ctx, s = c.createBufferSource(); s.buffer = A.noise; s.loop = true;
  const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q || .7;
  const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + (attack || .002)); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  s.connect(f).connect(g).connect(dest || A.drums); s.start(t, Math.random()); s.stop(t + dur + .05); return { f, g };
}
// 2-operator FM voice (the classic 16-bit console sound, cleaned up)
function raFM(t, f, dur, o){
  const c = RA.ctx, car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), g = c.createGain();
  car.frequency.value = f; if (o.det) car.detune.value = o.det; mod.frequency.value = f * o.ratio;
  mg.gain.setValueAtTime(o.idx * f * o.ratio, t); mg.gain.exponentialRampToValueAtTime(Math.max(.5, o.idxEnd * f * o.ratio), t + o.idxDecay);
  mod.connect(mg).connect(car.frequency);
  const rel = o.release || .08, sus = o.sus === undefined ? .7 : o.sus;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.gain, t + (o.attack || .004));
  g.gain.exponentialRampToValueAtTime(Math.max(.0001, o.gain * sus), t + Math.max(.02, dur * .6)); g.gain.setValueAtTime(Math.max(.0001, o.gain * sus), t + dur);
  g.gain.exponentialRampToValueAtTime(.0001, t + dur + rel);
  if (o.vib){ const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 6; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * .007, t + Math.min(dur, .25)); l.connect(lg).connect(car.frequency); l.start(t); l.stop(t + dur + rel + .05); }
  car.connect(g); (o.dests || [RA.music]).forEach(d => g.connect(d));
  car.start(t); mod.start(t); car.stop(t + dur + rel + .05); mod.stop(t + dur + rel + .05);
}
function raKick(t, amt){
  const A = RA, c = A.ctx, o = c.createOscillator(), g = c.createGain();
  o.frequency.setValueAtTime(170, t); o.frequency.exponentialRampToValueAtTime(48, t + .09);
  g.gain.setValueAtTime(amt || 1, t); g.gain.exponentialRampToValueAtTime(.001, t + .3);
  o.connect(g).connect(A.drums); o.start(t); o.stop(t + .32);
  raNoise(t, .015, 'highpass', 2500, .7, .3 * (amt || 1));
  A.kicks = A.kicks || []; A.kicks.push(t); if (A.kicks.length > 12) A.kicks.shift();
  A.pump.gain.cancelScheduledValues(t); A.pump.gain.setValueAtTime(A.pumpDepth || .6, t); A.pump.gain.linearRampToValueAtTime(1, t + .16);
}
function raSnare(t, amt){ amt = amt || 1;
  raNoise(t, .14, 'bandpass', 2200, .9, .42 * amt); raNoise(t, .05, 'highpass', 6000, .7, .2 * amt);
  const c = RA.ctx, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(240, t); o.frequency.exponentialRampToValueAtTime(170, t + .06);
  g.gain.setValueAtTime(.32 * amt, t); g.gain.exponentialRampToValueAtTime(.001, t + .09); o.connect(g).connect(RA.drums); o.start(t); o.stop(t + .1);
  if (amt > .6){ const r = raNoise(t, .2, 'bandpass', 2400, 1, .07); r.g.connect(RA.verb); }
}
function raHat(t, open, amt){ raNoise(t, open ? .22 : .035, 'highpass', open ? 7500 : 9000, .8, (open ? .16 : .12) * (amt || 1)); }
function raCrash(t){ const r = raNoise(t, 2.0, 'highpass', 5000, .5, .26); r.g.connect(RA.verb); }
function raTom(t, f){ const c = RA.ctx, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * .6, t + .18);
  g.gain.setValueAtTime(.5, t); g.gain.exponentialRampToValueAtTime(.001, t + .25); o.connect(g).connect(RA.drums); o.start(t); o.stop(t + .27); }
// slap bass: bright FM attack + clean sub
function raBass(t, midi, dur, amt){ amt = amt || 1;
  raFM(t, mtof(midi), dur, { ratio: 1, idx: 4.2, idxEnd: .5, idxDecay: .11, gain: .26 * amt, sus: .55, release: .05 });
  raFM(t, mtof(midi), dur, { ratio: 1, idx: .01, idxEnd: .01, idxDecay: .1, gain: .2 * amt, sus: .8, release: .05 });
}
// lead: chorused FM brass/bell with vibrato
function raLead(t, midi, dur, amt){ amt = amt || 1; const f = mtof(midi), dests = [RA.music, RA.delay];
  [-7, 7].forEach(det => raFM(t, f, dur, { ratio: 1, idx: 2.6, idxEnd: .9, idxDecay: .22, gain: .055 * amt, sus: .75, release: .12, det, vib: true, attack: .008, dests }));
  raFM(t, f * 2, Math.min(dur, .12), { ratio: 3.5, idx: 1.2, idxEnd: .1, idxDecay: .1, gain: .02 * amt, sus: .2, release: .05, dests: [RA.music] });
}
function raStab(t, midis, amt, brass){ amt = amt || 1;
  midis.forEach(m => raFM(t, mtof(m), brass ? .16 : .11, brass ? { ratio: 1, idx: 3, idxEnd: 1.4, idxDecay: .14, gain: .034 * amt, sus: .6, release: .06, attack: .012 }
                                                                  : { ratio: 2, idx: 1.7, idxEnd: .2, idxDecay: .16, gain: .03 * amt, sus: .35, release: .08 }));
}
function raPad(t, midis, dur, amt){
  const c = RA.ctx, g = c.createGain(); amt = amt || 1;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.026 * amt, t + .1); g.gain.setValueAtTime(.026 * amt, t + dur - .1); g.gain.linearRampToValueAtTime(0, t + dur);
  midis.forEach(m => [-8, 8].forEach(det => { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = mtof(m); o.detune.value = det; o.connect(g); o.start(t); o.stop(t + dur + .02); }));
  g.connect(RA.music); const s = c.createGain(); s.gain.value = .7; g.connect(s).connect(RA.verb);
}
function raArp(t, midi, amt){ raFM(t, mtof(midi), .08, { ratio: 3, idx: 2.2, idxEnd: .1, idxDecay: .08, gain: .035 * (amt || 1), sus: .3, release: .05, dests: [RA.music, RA.delay] }); }
function raSparkle(t){ [0, 4, 7, 12, 16].forEach((iv, i) => raFM(t + i * .045, mtof(86 + iv), .1, { ratio: 3.5, idx: 1.5, idxEnd: .1, idxDecay: .1, gain: .05, sus: .3, release: .15, dests: [RA.music, RA.verb] })); }
function raImpact(t, big){
  const A = RA, c = A.ctx, o = c.createOscillator(), g = c.createGain();
  o.frequency.setValueAtTime(big ? 120 : 95, t); o.frequency.exponentialRampToValueAtTime(30, t + (big ? 1.0 : .7));
  g.gain.setValueAtTime(big ? .95 : .7, t); g.gain.exponentialRampToValueAtTime(.001, t + (big ? 1.2 : .8));
  o.connect(g).connect(A.drums); o.start(t); o.stop(t + 1.3);
  const n = raNoise(t, big ? .9 : .5, 'lowpass', 2600, .6, big ? .45 : .32); n.g.connect(A.verb);
  raCrash(t);
}
function raWhoosh(t, big){
  const r = raNoise(t, big ? .8 : .5, 'bandpass', 500, 1.4, big ? .3 : .2, RA.master, .1);
  r.f.frequency.setValueAtTime(400, t); r.f.frequency.exponentialRampToValueAtTime(big ? 7000 : 4200, t + (big ? .7 : .4));
}
function raRiser(t, dur){
  const r = raNoise(t, dur + .05, 'bandpass', 300, 2, .22, RA.master, dur * .95);
  r.f.frequency.setValueAtTime(250, t); r.f.frequency.exponentialRampToValueAtTime(7500, t + dur);
}

/* ---------------- sequencer ---------------- */
function raStep(step, t){
  const A = RA, s16 = ((step % 16) + 16) % 16, drop = A.dropUntil > t;
  if (step < 0){                                     // countdown: snare roll + rising arpeggio
    const every = step < -16 ? 4 : step < -8 ? 2 : 1;
    if (((step % every) + every) % every === 0) raSnare(t, .25 + (step + 32) / 32 * .5);
    if (s16 % 2 === 0){ const scale = [62, 64, 66, 67, 69, 71, 73, 74]; raArp(t, scale[((step + 64) / 2 | 0) % 8] + (step >= -8 ? 12 : 0), .8); }
    if (s16 % 4 === 0 && step >= -16) raKick(t, .7);
    return;
  }
  if (A.finished) return;
  const bar = A.bar, prog = drop ? RA_B : RA_A, [root, tones] = prog[bar % 4], L = A.level;
  // drums
  if (s16 === 0 || s16 === 8 || (drop && s16 === 10) || (L >= 2 && s16 === 7)) raKick(t, s16 === 0 ? 1 : .85);
  if (s16 === 4 || s16 === 12) raSnare(t, 1);
  if ((s16 === 7 || s16 === 15) && L >= 2) raSnare(t, .22);
  if (s16 % 2 === 0) raHat(t, drop && s16 === 14, s16 % 4 === 2 ? 1 : .6); else if (L >= 2 || drop) raHat(t, false, .35);
  if (drop && bar % 4 === 3 && s16 >= 12) raTom(t, [220, 180, 150, 120][s16 - 12]);
  if (s16 === 0 && (A.crashNext || (drop && bar % 4 === 0))){ raCrash(t); A.crashNext = false; }
  // bass
  const pat = drop ? BASS_PAT.concat([[1, 12, 1], [5, 12, 1], [9, 12, 1], [13, 12, 1]]) : BASS_PAT;
  pat.forEach(([p, iv, len]) => { if (p === s16) raBass(t, root + 12 + iv, len * A.st * .9, drop ? 1.1 : 1); });
  // chords
  if (s16 === 0) raPad(t, tones, A.st * 16, drop ? 1.2 : .9);
  if (!drop && [2, 6, 10, 14].includes(s16)) raStab(t, tones.slice(0, 3), L >= 2 ? 1 : .8);
  if (drop && [0, 3, 6, 10, 12].includes(s16)) raStab(t, tones, 1.1, true);
  // arps (16ths) when fast or in the nitro section
  if (drop || L >= 3){ const order = [0, 1, 2, 3, 2, 1, 2, 3]; raArp(t, tones[order[s16 % 8]] + (s16 >= 8 ? 12 : 0), drop ? 1 : .7); }
  // melody: joins once you're moving, switches to the B melody in the nitro section
  if (L >= 2 || drop){ (drop ? MEL_B : MEL_A)[bar % 4].forEach(([p, m, len]) => { if (p === s16) raLead(t, m, len * A.st * .92, drop ? 1.1 : 1); }); }
}
function raScheduler(){
  const A = RA; if (!A.playing) return;
  const ahead = A.ctx.currentTime + .14;
  while (A.nextTime < ahead){
    // the nitro section changes key + tempo at bar boundaries
    if (A.step >= 0 && ((A.step % 16) + 16) % 16 === 0){
      const drop = A.dropUntil > A.nextTime;
      if (drop !== A.inDrop){ A.inDrop = drop; A.trans = drop ? 2 : 0; A.bpm = drop ? 166 : 150; A.bar = 0; A.crashNext = true; A.delay.delayTime.setValueAtTime(60 / A.bpm * .75, A.nextTime); }
      else if (A.step > 0) A.bar++;
    }
    A.st = 60 / A.bpm / 4;
    raStep(A.step, A.nextTime); A.step++; A.nextTime += A.st;
  }
  const want = (typeof muted !== 'undefined' && muted) ? 0 : 1;
  if (want !== A.vol){ A.vol = want; A.master.gain.setTargetAtTime(want * .95, A.ctx.currentTime, .05); }
}

/* ---------------- public API used by race.js ---------------- */
function raStart(goInMs){
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === 'suspended') AC.resume();
    if (!RA.ready) raSetup(AC);
  } catch(e){ return; }
  const A = RA, c = A.ctx, st = 60 / 150 / 4, go = c.currentTime + Math.max(.3, goInMs / 1000);
  A.level = 0; A.energy = 0; A.dropUntil = 0; A.finished = false; A.vol = -1; A.pumpDepth = .6; A.bpm = 150; A.trans = 0; A.inDrop = false; A.bar = 0; A.crashNext = true; A.st = 60 / A.bpm / 4;
  // align: step 0 lands exactly on GO; start the build-up up to 2 bars before
  const pre = Math.min(32, Math.floor((go - c.currentTime - .05) / st));
  A.step = -pre; A.nextTime = go - pre * st; A.goTime = go;
  A.playing = true; clearInterval(A.timer); A.timer = setInterval(raScheduler, 25); raScheduler();
  raRiser(Math.max(c.currentTime, go - 2.2), Math.min(2.2, go - c.currentTime));
  A.mfilt.frequency.cancelScheduledValues(c.currentTime); A.mfilt.frequency.setValueAtTime(900, c.currentTime); A.mfilt.frequency.exponentialRampToValueAtTime(5200, go);
  A.eng.gain.setTargetAtTime(.05, c.currentTime, .3);
}
function raCount(n){ if (!RA.playing) return; const t = RA.ctx.currentTime; raKick(t, .8); raFM(t, mtof(n === 1 ? 74 : 69), .14, { ratio: 2, idx: 1.5, idxEnd: .2, idxDecay: .12, gain: .08, sus: .4, release: .1, dests: [RA.music, RA.verb] }); }
function raGo(){ if (!RA.playing) return; const t = RA.ctx.currentTime; raImpact(t, false); raSparkle(t); RA.level = 1; }
function raBoost(b){
  if (!RA.playing) return; const A = RA, t = A.ctx.currentTime;
  if (b.nitro){ raImpact(t, b.nitro > 1); raWhoosh(t, true); raSparkle(t + .05); A.dropUntil = Math.max(A.dropUntil, t) + (b.nitro > 1 ? 9 : 6); A.level = 3;
    A.mfilt.frequency.cancelScheduledValues(t); A.mfilt.frequency.setValueAtTime(14000, t); A.pumpDepth = .5; }
  else { raWhoosh(t, false); raFM(t, mtof(86 + (b.dv > 20 ? 7 : 0)), .09, { ratio: 3.5, idx: 1.4, idxEnd: .1, idxDecay: .08, gain: .045, sus: .3, release: .12, dests: [RA.music, RA.verb] });
    A.boostUntil = t + 2.5; A.mfilt.frequency.setTargetAtTime(Math.min(12000, A.mfilt.frequency.value * 1.6 + 1500), t, .05); }
}
function raUpdate(v, flame){
  if (!RA.playing || RA.finished) return; const A = RA, t = A.ctx.currentTime;
  const e = Math.min(1, Math.max(0, (v - 12) / 60)); A.energy = e;
  const drop = A.dropUntil > t, boosting = A.boostUntil > t;
  A.level = t < A.goTime ? 0 : drop ? 3 : (e > .3 || boosting) ? 2 : 1;
  if (!drop) A.pumpDepth = .6;
  const cutoff = drop ? 14000 : 4200 + e * 7000 + (boosting ? 2000 : 0);
  A.mfilt.frequency.setTargetAtTime(cutoff, t, drop ? .05 : .4);
  // engine + wind follow speed
  const base = 42 + v * 2.1 + flame * 25; A.engOsc.forEach(o => o.frequency.setTargetAtTime(base * o.m, t, .08));
  A.engF.frequency.setTargetAtTime(240 + v * 18 + flame * 600, t, .1);
  A.eng.gain.setTargetAtTime(.03 + e * .035, t, .2);
  A.windF.frequency.setTargetAtTime(700 + v * 30, t, .2); A.wind.gain.setTargetAtTime(Math.max(0, (v - 20) / 80) * .09, t, .25);
}
function raFinish(win){
  if (!RA.playing) return; const A = RA, t = A.ctx.currentTime;
  raImpact(t, true); A.finished = true; A.finishBar = Math.floor(A.step / 16);
  A.mfilt.frequency.setTargetAtTime(1200, t + 1, 1.2);
  // finish fanfare (original): rising D-major arpeggio into a held chord
  A.trans = 0;
  const fan = win ? [[0, 74], [.09, 78], [.18, 81], [.27, 86]] : [[0, 74], [.12, 78], [.24, 81]];
  fan.forEach(([d, m]) => raLead(t + .1 + d, m, .12, 1.1));
  const end = t + .1 + fan[fan.length - 1][0] + .16; raLead(end, win ? 86 : 81, .9, 1.1); raStab(end, [62, 66, 69, 73, 76], 1.2, true); raPad(end, [50, 62, 66, 69], 1.6, 1.4);
  A.eng.gain.cancelScheduledValues(t); A.eng.gain.setTargetAtTime(0, t, .35); A.wind.gain.cancelScheduledValues(t); A.wind.gain.setTargetAtTime(0, t, .3);
}
function raStop(){
  const A = RA; if (!A.ready) return; A.playing = false; clearInterval(A.timer);
  const t = A.ctx.currentTime; A.master.gain.cancelScheduledValues(t); A.master.gain.setTargetAtTime(0, t, .15); A.vol = -1;
  A.eng.gain.cancelScheduledValues(t); A.eng.gain.setTargetAtTime(0, t, .1); A.wind.gain.cancelScheduledValues(t); A.wind.gain.setTargetAtTime(0, t, .1);
}

function raOvertake(first){
  if (!RA.playing) return; const t = RA.ctx.currentTime;
  raWhoosh(t, false);
  (first ? [81, 86, 93] : [81, 88]).forEach((m, i) => raFM(t + .04 + i * .07, mtof(m), .12, { ratio: 3.5, idx: 1.4, idxEnd: .1, idxDecay: .1, gain: .06, sus: .3, release: .15, dests: [RA.music, RA.verb] }));
}
