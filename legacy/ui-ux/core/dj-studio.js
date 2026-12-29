/* RushTune DJ Studio engine
 * Modul mandiri (IIFE) — UI/UX DJ, Live Deck A/B, FX master (Jedag, Jedug,
 * Velocity, Drop, Roll, Echo, Tape Stop) dan Remix Builder 2-5 lagu + ekspor WAV.
 * API: window.RushTuneDJ
 */
(function () {
  'use strict';
  if (window.RushTuneDJ) return;

  var AC = window.AudioContext || window.webkitAudioContext;
  var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  var SR = 44100;

  /* ---------------------------------------------------------------
   * Helpers
   * --------------------------------------------------------------- */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  function safe(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;';
    });
  }
  function uid(p) { return (p || 't') + '_' + Math.random().toString(36).slice(2, 9); }
  function fmtTime(sec) {
    sec = Math.max(0, safe(sec, 0));
    var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function toast(msg) {
    try { if (typeof window.showToast === 'function') { window.showToast(msg); return; } } catch (_) {}
    try { if (typeof window.toast === 'function') { window.toast(msg); } } catch (_) {}
  }
  function reducedMotion() {
    try {
      if (document.documentElement.classList.contains('perf-potato') || document.documentElement.classList.contains('perf-lite')) return true;
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_) { return false; }
  }
  function isHybrid() {
    try {
      return !!(window.player && window.player.hybrid) ||
        document.documentElement.classList.contains('hybrid-app') ||
        /RushTuneAndroid/i.test(navigator.userAgent || '');
    } catch (_) { return false; }
  }
  function makeNoiseBuffer(ctx, seconds, seed) {
    var len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    var s = (seed || 12345) >>> 0;
    for (var i = 0; i < len; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      d[i] = (s / 2147483648) - 1;
    }
    return buf;
  }

  /* ---------------------------------------------------------------
   * State
   * --------------------------------------------------------------- */
  var state = {
    view: 'live',            // 'live' | 'remix'
    pool: [],                // track entries {id,title,artist,thumbnail,duration,bpm,buffer,isDemo,role,color}
    decks: { A: null, B: null },
    crossfader: 0.5,
    masterVol: 0.85,
    intensity: 6,            // 1..10 (dipakai pump/suck/velocity)
    fx: {
      jedug: false, jedag: false, velocity: false, roll: false, echo: false,
      dropBusy: false, velocityStart: 0, velocityEnd: 0
    },
    remix: {
      plan: null, playing: false, startTime: 0, pausedAt: 0,
      sources: [], intensity: 'normal', rendering: false, lastWav: null
    },
    demoLoading: true,
    active: false,
    apiReady: false
  };

  /* ---------------------------------------------------------------
   * Audio Context + Master graph
   * --------------------------------------------------------------- */
  var actx = null;
  var M = null; // master nodes

  function ensureCtx() {
    if (actx && actx.state !== 'closed') {
      if (actx.state === 'suspended') { try { actx.resume(); } catch (_) {} }
      return actx;
    }
    if (!AC) return null;
    try {
      actx = new AC({ latencyHint: 'interactive' });
    } catch (_) {
      try { actx = new AC(); } catch (e2) { actx = null; }
    }
    if (!actx) return null;
    buildMaster(actx);
    return actx;
  }

  function buildMaster(ctx) {
    var masterIn = ctx.createGain(); masterIn.gain.value = 1.0;
    var pump = ctx.createGain(); pump.gain.value = 1.0;
    var bass = ctx.createBiquadFilter(); bass.type = 'lowshelf'; bass.frequency.value = 110; bass.gain.value = 0;
    var lpf = ctx.createBiquadFilter(); lpf.type = 'lowpass'; lpf.frequency.value = 20000; lpf.Q.value = 0.7;
    var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 20; hp.Q.value = 0.6;
    var out = ctx.createGain(); out.gain.value = 1.0;
    var vol = ctx.createGain(); vol.gain.value = state.masterVol;
    var analyser = ctx.createAnalyser(); analyser.fftSize = 256; analyser.smoothingTimeConstant = 0.78;
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -8; comp.knee.value = 12; comp.ratio.value = 8; comp.attack.value = 0.003; comp.release.value = 0.16;

    var st = ctx.createGain(); st.gain.value = 1.0;
    masterIn.connect(pump);
    pump.connect(bass);
    bass.connect(lpf);
    lpf.connect(hp);
    hp.connect(st);
    st.connect(out);
    out.connect(vol);
    vol.connect(analyser);
    analyser.connect(comp);
    comp.connect(ctx.destination);

    // Delay send (echo) — dari vol ke delay, wet ke compressor (bukan ke out agar tidak feedback ganda)
    var delay = ctx.createDelay(2.0); delay.delayTime.value = 0.34;
    var fb = ctx.createGain(); fb.gain.value = 0.42;
    var wet = ctx.createGain(); wet.gain.value = 0.0;
    vol.connect(delay);
    delay.connect(fb); fb.connect(delay);
    delay.connect(wet); wet.connect(comp);

    // Noise untuk riser / crash / thump
    M = {
      masterIn: masterIn, pump: pump, bass: bass, lpf: lpf, hp: hp, st: st, out: out, vol: vol,
      analyser: analyser, comp: comp, delay: delay, fb: fb, wet: wet,
      noiseBuf: makeNoiseBuffer(ctx, 2.0, 777),
      freq: new Uint8Array(analyser.frequencyBinCount)
    };
  }
﻿  /* ---------------------------------------------------------------
   * Demo tracks (disintesis prosedural via OfflineAudioContext)
   * --------------------------------------------------------------- */
  var DEMO_SPECS = [
    { key: 'neon-senja', title: 'Neon Senja', artist: 'RushTune Lab', bpm: 124, style: 'synthwave', root: 55.00, color: '#ff5f8f', seed: 101, chords: [[0,3,7,10],[ -4,0,3,7],[-9,-5,-2,2],[-7,-3,0,4]] },
    { key: 'jedag-raya', title: 'Jedag Raya', artist: 'RushTune Lab', bpm: 135, style: 'funkot', root: 73.42, color: '#ffb020', seed: 202, chords: [[0,3,7,10],[0,3,7,10],[-2,1,5,8],[-2,1,5,8]] },
    { key: 'lofi-hujan', title: 'Lo-fi Hujan', artist: 'RushTune Lab', bpm: 88, style: 'lofi', root: 43.65, color: '#4aa8ff', seed: 303, chords: [[0,4,7,11],[ -3,0,4,7],[-7,-3,0,4],[-5,-1,2,7]] },
    { key: 'velocity-core', title: 'Velocity Core', artist: 'RushTune Lab', bpm: 150, style: 'hardcore', root: 82.41, color: '#9b6bff', seed: 404, chords: [[0,3,7,10],[0,3,7,10],[5,8,12,15],[3,7,10,14]] },
    { key: 'kopi-pagi', title: 'Kopi Pagi', artist: 'RushTune Lab', bpm: 108, style: 'house', root: 65.41, color: '#1ed760', seed: 505, chords: [[0,4,7,11],[ -5,-1,2,7],[-9,-5,-2,2],[-3,0,4,9]] }
  ];

  function semitone(root, st) { return root * Math.pow(2, st / 12); }

  function synthDemoTrack(ctx, spec) {
    var beat = 60 / spec.bpm;
    var totalBeats = 32; // 8 bar
    var dur = totalBeats * beat;
    var len = Math.ceil(dur * ctx.sampleRate);
    var noise = makeNoiseBuffer(ctx, 2.0, spec.seed);

    var bus = ctx.createGain(); bus.gain.value = 0.82;
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.14;
    bus.connect(comp); comp.connect(ctx.destination);

    function envGain(t, peak, attack, decay, hold) {
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + attack);
      if (hold) g.gain.setValueAtTime(peak, t + attack + hold);
      g.gain.exponentialRampToValueAtTime(0.0001, t + attack + (hold || 0) + decay);
      return g;
    }

    function kick(t, gain) {
      var o = ctx.createOscillator(); var g = envGain(t, gain, 0.002, 0.28);
      o.type = 'sine';
      o.frequency.setValueAtTime(165, t);
      o.frequency.exponentialRampToValueAtTime(46, t + 0.11);
      o.connect(g); g.connect(bus);
      o.start(t); o.stop(t + 0.34);
    }
    function noiseHit(t, gain, hpFreq, bpFreq, attack, decay) {
      var s = ctx.createBufferSource(); s.buffer = noise; s.loop = true;
      var f = ctx.createBiquadFilter();
      if (bpFreq) { f.type = 'bandpass'; f.frequency.value = bpFreq; f.Q.value = 0.9; }
      else { f.type = 'highpass'; f.frequency.value = hpFreq; }
      var g = envGain(t, gain, attack || 0.001, decay);
      s.connect(f); f.connect(g); g.connect(bus);
      s.start(t, (t * 0.37) % 1.5); s.stop(t + (attack || 0.001) + decay + 0.03);
    }
    function snare(t, gain) {
      noiseHit(t, gain, 0, 1900, 0.001, 0.15);
      var o = ctx.createOscillator(); var g = envGain(t, gain * 0.55, 0.001, 0.09);
      o.type = 'triangle'; o.frequency.setValueAtTime(200, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.08);
      o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.12);
    }
    function hat(t, gain, open) { noiseHit(t, gain, 7800, 0, 0.001, open ? 0.14 : 0.035); }
    function bassNote(t, freq, lenS, gain, type, cutoff) {
      var o = ctx.createOscillator(); var f = ctx.createBiquadFilter(); var g = envGain(t, gain, 0.006, lenS * 0.92, lenS * 0.05);
      o.type = type || 'sawtooth'; o.frequency.setValueAtTime(freq, t);
      f.type = 'lowpass'; f.Q.value = 2.5;
      f.frequency.setValueAtTime(cutoff || 420, t);
      f.frequency.exponentialRampToValueAtTime(Math.max(90, (cutoff || 420) * 0.35), t + lenS);
      o.connect(f); f.connect(g); g.connect(bus);
      o.start(t); o.stop(t + lenS + 0.06);
    }
    function pad(t, freqs, lenS, gain) {
      for (var i = 0; i < freqs.length; i++) {
        for (var d = -1; d <= 1; d += 2) {
          var o = ctx.createOscillator(); var f = ctx.createBiquadFilter(); var g = ctx.createGain();
          o.type = 'sawtooth'; o.frequency.value = freqs[i]; o.detune.value = d * 7;
          f.type = 'lowpass'; f.frequency.value = 1500; f.Q.value = 0.6;
          var atk = Math.min(0.18, lenS * 0.3);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(gain, t + atk);
          g.gain.setValueAtTime(gain, t + Math.max(atk, lenS - 0.2));
          g.gain.linearRampToValueAtTime(0.0001, t + lenS);
          o.connect(f); f.connect(g); g.connect(bus);
          o.start(t); o.stop(t + lenS + 0.04);
        }
      }
    }
    function pluck(t, freq, lenS, gain, type) {
      var o = ctx.createOscillator(); var g = envGain(t, gain, 0.004, lenS, lenS * 0.1);
      o.type = type || 'triangle'; o.frequency.setValueAtTime(freq, t);
      o.connect(g); g.connect(bus); o.start(t); o.stop(t + lenS + 0.1);
    }

    var st = spec.style;
    var N = spec.chords.length;
    for (var b = 0; b < totalBeats; b++) {
      var bar = Math.floor(b / 4);
      var bi = b % 4;
      var t = b * beat;
      var chord = spec.chords[bar % N];
      var root = semitone(spec.root, 0);
      var chordRoot = semitone(spec.root, chord[0] + 12);
      var sub = beat / 4;

      // ---- drums ----
      if (st === 'synthwave') {
        if (bi === 0 || bi === 2) kick(t, 0.95);
        if (bi === 1 || bi === 3) snare(t, 0.5);
        hat(t, 0.16, false); hat(t + beat / 2, 0.22, false);
      } else if (st === 'funkot') {
        kick(t, 1.0);
        if (bi === 1 || bi === 3) snare(t, 0.46);
        snare(t + beat / 2, 0.34);
        for (var q = 0; q < 4; q++) hat(t + q * sub, q % 2 ? 0.14 : 0.2, q === 3 && bi === 3);
      } else if (st === 'lofi') {
        if (bi === 0) kick(t, 0.85);
        if (bi === 2) { kick(t + beat * 0.5, 0.6); }
        if (bi === 1 || bi === 3) snare(t, 0.34);
        hat(t, 0.1, false); hat(t + beat * 0.5, 0.12, false); hat(t + beat * 0.75, 0.07, false);
      } else if (st === 'hardcore') {
        kick(t, 0.98);
        if (bi === 1 || bi === 3) snare(t, 0.55);
        for (var h = 0; h < 4; h++) hat(t + h * sub, h % 2 ? 0.13 : 0.2, h === 2);
      } else { // house
        kick(t, 0.95);
        if (bi === 1 || bi === 3) noiseHit(t, 0.42, 0, 1400, 0.002, 0.15);
        hat(t + beat / 2, 0.26, true);
        hat(t + beat / 4, 0.08, false); hat(t + beat * 0.75, 0.09, false);
      }

      // ---- bass ----
      if (st === 'synthwave') {
        bassNote(t, root, beat * 0.45, 0.42, 'sawtooth', 380);
        bassNote(t + beat / 2, root * 2, beat * 0.4, 0.36, 'square', 520);
        if (bar % 2 === 1 && bi === 3) bassNote(t + beat * 0.75, root * 1.5, beat * 0.2, 0.3, 'sawtooth', 420);
      } else if (st === 'funkot') {
        bassNote(t, root, beat * 0.22, 0.46, 'square', 460);
        bassNote(t + beat / 2, root * 1.5, beat * 0.2, 0.4, 'square', 520);
        bassNote(t + beat * 0.75, root * 2, beat * 0.2, 0.36, 'sawtooth', 560);
      } else if (st === 'lofi') {
        if (bi === 0) bassNote(t, root, beat * 1.7, 0.5, 'sine', 240);
        if (bi === 2) bassNote(t + beat * 0.5, root * 1.5, beat * 0.9, 0.36, 'sine', 220);
      } else if (st === 'hardcore') {
        for (var a = 0; a < 4; a++) {
          bassNote(t + a * sub, root * (a % 2 ? 2 : 1), sub * 0.85, 0.34, 'sawtooth', 560 + a * 130);
        }
      } else {
        bassNote(t + beat / 2, root, beat * 0.4, 0.46, 'sawtooth', 340);
        bassNote(t + beat * 0.75, root * 1.5, beat * 0.2, 0.32, 'square', 380);
        if (bi === 3) bassNote(t, root * 2, beat * 0.2, 0.24, 'square', 420);
      }

      // ---- chords & melody ----
      if (bi === 0) {
        var freqs = chord.map(function (c) { return semitone(spec.root, c + 24); });
        if (st !== 'funkot') pad(t, freqs, beat * 4, st === 'house' ? 0.055 : 0.07);
        else pad(t, freqs, beat * 1.1, 0.05);
      }
      if (st === 'funkot') {
        // stabs joget on off-beats
        if (bi % 2 === 1) {
          var cf = chord.map(function (c) { return semitone(spec.root, c + 24); });
          pad(t + beat * 0.5, cf, beat * 0.22, 0.06);
        }
      }
      if (st === 'synthwave' || st === 'hardcore' || st === 'house' || st === 'lofi') {
        var mel = [chord[1] + 36, chord[2] + 36, chord[3] + 36, chord[2] + 36];
        var stepM = (st === 'hardcore') ? sub : (st === 'house' ? beat / 2 : (st === 'lofi' ? beat : beat / 2));
        var stepsPerBeat = Math.round(beat / stepM);
        for (var m = 0; m < stepsPerBeat; m++) {
          if (st === 'lofi' && (bi % 2 === 1) && m % 2 === 1) continue;
          if (st === 'house' && m % 2 === 0) continue;
          var noteIdx = (b * 2 + m) % mel.length;
          var fq = semitone(spec.root, mel[noteIdx] + ((st === 'hardcore' && (m + b) % 4 === 3) ? 12 : 0));
          pluck(t + m * stepM, fq, stepM * (st === 'lofi' ? 1.4 : 0.8), st === 'lofi' ? 0.075 : 0.11, st === 'lofi' ? 'sine' : (st === 'hardcore' ? 'sawtooth' : 'triangle'));
        }
      }
    }
    // lofi vinyl crackle
    if (st === 'lofi') {
      var cr = ctx.createBufferSource(); cr.buffer = noise; cr.loop = true;
      var cf2 = ctx.createBiquadFilter(); cf2.type = 'bandpass'; cf2.frequency.value = 3200; cf2.Q.value = 0.5;
      var cg = ctx.createGain(); cg.gain.value = 0.035;
      cr.connect(cf2); cf2.connect(cg); cg.connect(bus);
      cr.start(0); cr.stop(dur);
    }
    return ctx.startRendering();
  }

  var demoBufCache = {}; // buffer demo yang sudah dirender (AudioBuffer bisa dipakai lintas context)
  function makeDemoEntry(spec, buf) {
    return {
      id: 'demo:' + spec.key, title: spec.title, artist: spec.artist, thumbnail: '',
      duration: buf.duration, bpm: spec.bpm, buffer: buf, isDemo: true, color: spec.color,
      role: '', analysis: { bpm: spec.bpm, phase: 0 }
    };
  }
  function seedDemoTracks() {
    if (!OAC) { state.demoLoading = false; return Promise.resolve([]); }
    var tasks = DEMO_SPECS.map(function (spec) {
      return new Promise(function (resolve) {
        if (demoBufCache[spec.key]) { resolve(makeDemoEntry(spec, demoBufCache[spec.key])); return; }
        var dur = 32 * (60 / spec.bpm);
        var octx;
        try { octx = new OAC(2, Math.ceil(dur * SR), SR); } catch (e) { resolve(null); return; }
        var p;
        try { p = synthDemoTrack(octx, spec); } catch (e) { resolve(null); return; }
        Promise.resolve(p).then(function (buf) {
          if (!buf) { resolve(null); return; }
          demoBufCache[spec.key] = buf;
          resolve(makeDemoEntry(spec, buf));
        }).catch(function () { resolve(null); });
      });
    });
    return Promise.all(tasks).then(function (list) {
      list.forEach(function (t, i) {
        if (!t) return;
        if (state.pool.some(function (x) { return x.id === t.id; })) return;
        if (state.pool.length < 5) { t.role = ROLES[state.pool.length % ROLES.length]; state.pool.push(t); }
      });
      state.demoLoading = false;
      if (state.active || state.apiReady) { try { refreshAll(); } catch (_) {} }
      return list.filter(Boolean);
    });
  }

  var ROLES = ['Pembuka', 'Isi', 'Drop', 'Jembatan', 'Penutup'];

  /* ---------------------------------------------------------------
   * BPM / phase analyzer (untuk lagu non-demo)
   * --------------------------------------------------------------- */
  function analyzeBuffer(buffer) {
    try {
      var sr = buffer.sampleRate;
      var ch0 = buffer.getChannelData(0);
      var ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
      var maxDur = Math.min(buffer.duration, 45);
      var ds = Math.max(1, Math.round(sr / 11025));
      var step = 256 * ds;
      var frames = Math.floor((maxDur * sr) / step);
      if (frames < 64) return { bpm: 120, phase: 0 };
      var env = new Float32Array(frames);
      for (var f = 0; f < frames; f++) {
        var start = f * step, sum = 0;
        for (var i = start; i < start + step; i++) { var v = ch0[i] + (ch1 ? ch1[i] * 0.5 : 0); sum += v * v; }
        env[f] = Math.sqrt(sum / step);
      }
      var on = new Float32Array(frames), mean = 0;
      for (var k = 1; k < frames; k++) { var d = env[k] - env[k - 1]; on[k] = d > 0 ? d : 0; mean += on[k]; }
      mean /= frames;
      for (k = 0; k < frames; k++) on[k] = Math.max(0, on[k] - mean);
      var fps = sr / step;
      var lagMin = Math.max(2, Math.floor(60 / 180 * fps));
      var lagMax = Math.min(frames >> 1, Math.ceil(60 / 60 * fps) + 1);
      if (lagMax <= lagMin) return { bpm: 120, phase: 0 };
      var acf = new Float32Array(lagMax + 2);
      var bestLag = 0, bestVal = -1;
      for (var lag = lagMin; lag <= lagMax; lag++) {
        var s = 0;
        for (var j = lag; j < frames; j++) s += on[j] * on[j - lag];
        var val = s / (frames - lag);
        acf[lag] = val;
        var bpmC = 60 * fps / lag;
        var w = (bpmC >= 80 && bpmC <= 160) ? 1.08 : 1.0;
        if (val * w > bestVal) { bestVal = val * w; bestLag = lag; }
      }
      if (!bestLag || bestVal <= 0) return { bpm: 120, phase: 0 };
      var l0 = acf[bestLag - 1] || 0, l1 = acf[bestLag], l2 = acf[bestLag + 1] || 0;
      var denom = (l0 - 2 * l1 + l2);
      var delta = denom !== 0 ? 0.5 * (l0 - l2) / denom : 0;
      delta = clamp(delta, -0.5, 0.5);
      var bpm = 60 * fps / (bestLag + delta);
      while (bpm < 75) bpm *= 2;
      while (bpm > 180) bpm /= 2;
      bpm = Math.round(bpm * 10) / 10;
      var period = 60 / bpm * fps;
      var bestPh = 0, bestPhVal = -1;
      for (var ph = 0; ph < period; ph += 0.5) {
        var acc = 0, n = 0;
        for (var p = ph; p < frames; p += period) { acc += on[Math.floor(p)]; n++; }
        acc = n ? acc / n : 0;
        if (acc > bestPhVal) { bestPhVal = acc; bestPh = ph; }
      }
      return { bpm: bpm, phase: (bestPh / fps) % (60 / bpm) };
    } catch (e) { return { bpm: 120, phase: 0 }; }
  }

  /* ---------------------------------------------------------------
   * Decode & load buffer dari backend
   * --------------------------------------------------------------- */
  function decodeCompat(ctx, arr) {
    return new Promise(function (resolve, reject) {
      var p = ctx.decodeAudioData(arr, function (b) { resolve(b); }, function (e) { reject(e || new Error('decode gagal')); });
      if (p && typeof p.then === 'function') p.then(resolve, reject);
    });
  }
  function trimBuffer(ctx, buf, maxSec) {
    if (!buf || buf.duration <= maxSec) return buf;
    var sr = buf.sampleRate;
    var len = Math.floor(maxSec * sr);
    var out = ctx.createBuffer(buf.numberOfChannels, len, sr);
    for (var c = 0; c < buf.numberOfChannels; c++) {
      var src = buf.getChannelData(c);
      var dst = out.getChannelData(c);
      for (var i = 0; i < len; i++) dst[i] = src[i];
    }
    return out;
  }
  function parseDuration(v) {
    if (typeof v === 'number' && isFinite(v)) return v > 10000 ? v / 1000 : v;
    var s = String(v || '').trim();
    if (!s) return 0;
    if (/^\d+(\.\d+)?$/.test(s)) { var n = parseFloat(s); return n > 10000 ? n / 1000 : n; }
    var parts = s.split(':').map(function (x) { return parseFloat(x) || 0; });
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return 0;
  }
  function fetchTrackBuffer(entry) {
    if (entry.buffer) return Promise.resolve(entry.buffer);
    var ctx = ensureCtx();
    if (!ctx) return Promise.reject(new Error('Web Audio tidak tersedia'));
    var url = '/api/proxy-audio?id=' + encodeURIComponent(entry.id) + '&title=' + encodeURIComponent(entry.title || '') + '&artist=' + encodeURIComponent(entry.artist || '');
    if (entry.streamUrl) url = '/api/proxy-audio?url=' + encodeURIComponent(entry.streamUrl);
    return fetch(url).then(function (res) {
      if (!res.ok) throw new Error('Gagal memuat audio (HTTP ' + res.status + ')');
      return res.arrayBuffer();
    }).then(function (arr) {
      if (arr.byteLength < 2000) throw new Error('Audio kosong / tidak didukung');
      return decodeCompat(ctx, arr);
    }).then(function (buf) {
      var trimmed = trimBuffer(ctx, buf, 120);
      entry.buffer = trimmed;
      entry.duration = trimmed.duration;
      if (!entry.bpm) {
        var an = analyzeBuffer(trimmed);
        entry.bpm = an.bpm;
        entry.analysis = an;
      }
      return trimmed;
    });
  }
  function fileToTrack(file, ctx) {
    return file.arrayBuffer().then(function (arr) { return decodeCompat(ctx, arr); }).then(function (buf) {
      var trimmed = trimBuffer(ctx, buf, 120);
      var an = analyzeBuffer(trimmed);
      return {
        id: 'file:' + uid('f'), title: file.name.replace(/\.[a-z0-9]{2,5}$/i, ''), artist: 'File Lokal',
        thumbnail: '', duration: trimmed.duration, bpm: an.bpm, buffer: trimmed, analysis: an,
        color: '#22d3ee', role: ''
      };
    });
  }
﻿  /* ---------------------------------------------------------------
   * Deck (Live Deck A / B)
   * --------------------------------------------------------------- */
  function Deck(id) {
    this.id = id;
    this.track = null;
    this.nodes = null;
    this.source = null;
    this.playing = false;
    this.baseRate = 1;
    this.fxMult = 1;
    this.anchorT = 0;
    this.anchorOff = 0;
    this.loop = false;
    this.loopStart = 0;
    this.loopEnd = 0;
    this.loopBeats = 4;
    this.roll = false;
    this.rollPrev = null;
    this.cue = 0;
    this.filter = 0;
    this.vol = 1;
    this.eq = { lo: 0, mid: 0, hi: 0 };
    this.syncOn = false;
    this.xf = 0.707;
    this._token = 0;
    this.onChange = null;
  }

  Deck.prototype.build = function (ctx) {
    if (this.nodes) return;
    var n = {};
    n.eqLo = ctx.createBiquadFilter(); n.eqLo.type = 'lowshelf'; n.eqLo.frequency.value = 110; n.eqLo.gain.value = this.eq.lo;
    n.eqMid = ctx.createBiquadFilter(); n.eqMid.type = 'peaking'; n.eqMid.frequency.value = 1000; n.eqMid.Q.value = 1.0; n.eqMid.gain.value = this.eq.mid;
    n.eqHi = ctx.createBiquadFilter(); n.eqHi.type = 'highshelf'; n.eqHi.frequency.value = 7000; n.eqHi.gain.value = this.eq.hi;
    n.flt = ctx.createBiquadFilter(); n.flt.type = 'lowpass'; n.flt.frequency.value = 20000; n.flt.Q.value = 0.9;
    n.gain = ctx.createGain(); n.gain.gain.value = this.vol;
    n.xf = ctx.createGain(); n.xf.gain.value = this.xf;
    n.eqLo.connect(n.eqMid); n.eqMid.connect(n.eqHi); n.eqHi.connect(n.flt); n.flt.connect(n.gain); n.gain.connect(n.xf); n.xf.connect(M.masterIn);
    this.nodes = n;
  };

  Deck.prototype.effectiveRate = function () { return clamp(this.baseRate * this.fxMult, 0.25, 2.0); };
  Deck.prototype.effectiveBpm = function () { return this.track ? this.track.bpm * this.baseRate : 0; };
  Deck.prototype.duration = function () { return this.track && this.track.buffer ? this.track.buffer.duration : 0; };

  Deck.prototype.load = function (track, keepPos) {
    var ctx = ensureCtx(); if (!ctx) return;
    this.build(ctx);
    this.stopSource();
    this.playing = false;
    this.roll = false; this.rollPrev = null; this.loop = false;
    this._token++;
    this.track = track || null;
    this.baseRate = 1; this.fxMult = 1;
    this.anchorOff = 0; this.anchorT = ctx.currentTime;
    this.cue = track && track.cue ? track.cue : 0;
    this.applyLoopToSource();
    this.notify();
  };
  Deck.prototype.notify = function () { try { if (typeof this.onChange === 'function') this.onChange(this); } catch (_) {} };

  Deck.prototype.applyLoopToSource = function () {
    var s = this.source;
    if (!s) return;
    if (this.loop && this.loopEnd > this.loopStart + 0.03) {
      s.loop = true; s.loopStart = this.loopStart; s.loopEnd = Math.min(this.loopEnd, this.duration());
    } else { s.loop = false; }
  };

  Deck.prototype.stopSource = function () {
    var s = this.source;
    this.source = null;
    if (!s) return;
    try { s.onended = null; } catch (_) {}
    try { s.stop(); } catch (_) {}
    try { s.disconnect(); } catch (_) {}
  };

  Deck.prototype.startSource = function (offset, when) {
    var ctx = ensureCtx(); if (!ctx || !this.track || !this.track.buffer) return false;
    this.build(ctx);
    this.stopSource();
    var dur = this.duration();
    offset = clamp(safe(offset, 0), 0, Math.max(0, dur - 0.02));
    when = Math.max(when || ctx.currentTime + 0.02, ctx.currentTime + 0.005);
    var s = ctx.createBufferSource();
    s.buffer = this.track.buffer;
    var rate = this.effectiveRate();
    s.playbackRate.setValueAtTime(rate, when);
    this.source = s;
    var self = this;
    var token = ++this._token;
    s.onended = function () {
      if (self.source !== s || self._token !== token) return;
      if (self.playing) {
        // natural end
        var autoLoop = (self.track && self.track.isDemo) || self.loopAll;
        if (autoLoop && !self.tapeStopping) {
          self.playing = false;
          self.startSource(0, ctx.currentTime + 0.015);
        } else {
          self.playing = false;
          self.anchorOff = 0;
          self.notify();
        }
      }
    };
    s.connect(this.nodes.eqLo);
    this.applyLoopToSource();
    try { s.start(when, offset); } catch (_) { try { s.start(0); } catch (_) {} }
    this.anchorT = when; this.anchorOff = offset; this.playing = true;
    this.notify();
    return true;
  };

  Deck.prototype.play = function (offset) {
    var ctx = ensureCtx(); if (!ctx) return false;
    if (!this.track) return false;
    if (!this.track.buffer) return false;
    if (this.playing) return true;
    if (state.remix.playing) { try { stopRemix(true); } catch (_) {} }
    var off = (typeof offset === 'number') ? offset : this.anchorOff;
    if (off >= this.duration() - 0.05) off = 0;
    var r = this.startSource(off, ctx.currentTime + 0.03);
    if (r) setClockFromDeck(this);
    return r;
  };

  Deck.prototype.pause = function () {
    if (!this.playing) return;
    var ctx = actx; var p = this.anchorOff;
    if (ctx) p = this.getPos(ctx.currentTime);
    this._token++;
    this.stopSource();
    this.playing = false;
    this.anchorOff = clamp(p, 0, this.duration());
    this.notify();
  };

  Deck.prototype.toggle = function () {
    if (this.playing) this.pause(); else this.play();
  };

  Deck.prototype.stop = function () {
    this._token++;
    this.stopSource();
    this.playing = false;
    this.roll = false; this.rollPrev = null; this.loop = false;
    this.anchorOff = 0; this.anchorT = actx ? actx.currentTime : 0;
    this.notify();
  };

  Deck.prototype.getPos = function (now) {
    if (!actx && state.pausedTime) now = state.pausedTime;
    now = (typeof now === 'number') ? now : (actx ? actx.currentTime : 0);
    var p = this.anchorOff + (now - this.anchorT) * this.effectiveRate();
    var dur = this.duration();
    if (this.loop && this.loopEnd > this.loopStart + 0.03) {
      var len = this.loopEnd - this.loopStart;
      if (p > this.loopEnd) p = this.loopStart + ((p - this.loopStart) % len);
      else if (p < this.loopStart) p = this.loopStart;
    }
    if (dur > 0 && p > dur) p = dur;
    return Math.max(0, p);
  };

  Deck.prototype.reanchor = function (newRate) {
    if (!actx) return;
    var now = actx.currentTime;
    var p = this.getPos(now);
    this.anchorOff = p; this.anchorT = now;
    if (typeof newRate === 'number') this.baseRate = clamp(newRate, 0.4, 1.6);
  };

  Deck.prototype.applyRate = function (smooth) {
    if (!actx || !this.source) return;
    var now = actx.currentTime;
    var r = this.effectiveRate();
    try {
      this.source.playbackRate.cancelScheduledValues(now);
      this.source.playbackRate.setTargetAtTime(r, now, smooth || 0.018);
    } catch (_) { try { this.source.playbackRate.value = r; } catch (_) {} }
  };

  Deck.prototype.setBaseRate = function (v) {
    if (!actx) { this.baseRate = clamp(v, 0.5, 1.5); return; }
    if (this.tapeStopping) return;
    this.reanchor();
    this.baseRate = clamp(v, 0.5, 1.5);
    this.applyRate(0.02);
    this.notify();
  };

  Deck.prototype.setFxMult = function (m, smooth) {
    var nm = clamp(m, 0.3, 2.0);
    if (Math.abs(nm - this.fxMult) < 0.0005) return;
    this.fxMult = nm;
    this.applyRate(smooth || 0.025);
  };

  Deck.prototype.setVol = function (v) {
    this.vol = clamp(v, 0, 1.3);
    if (actx && this.nodes) this.nodes.gain.gain.setTargetAtTime(this.vol, actx.currentTime, 0.015);
  };
  Deck.prototype.setXf = function (g) {
    this.xf = clamp(g, 0, 1);
    if (actx && this.nodes) this.nodes.xf.gain.setTargetAtTime(this.xf, actx.currentTime, 0.012);
  };
  Deck.prototype.setEq = function (band, db) {
    this.eq[band] = db;
    if (!actx || !this.nodes) return;
    var node = band === 'lo' ? this.nodes.eqLo : (band === 'mid' ? this.nodes.eqMid : this.nodes.eqHi);
    node.gain.setTargetAtTime(db, actx.currentTime, 0.02);
  };
  Deck.prototype.resetEq = function () {
    this.setEq('lo', 0); this.setEq('mid', 0); this.setEq('hi', 0); this.setFilter(0);
  };
  Deck.prototype.setFilter = function (v) {
    this.filter = clamp(v, -1, 1);
    if (!actx || !this.nodes) return;
    var f = this.nodes.flt, t = actx.currentTime;
    var a = Math.abs(this.filter);
    if (a <= 0.02) {
      f.type = 'lowpass';
      f.frequency.setTargetAtTime(20000, t, 0.02);
    } else if (this.filter < 0) {
      f.type = 'lowpass';
      f.frequency.setTargetAtTime(20000 * Math.pow(250 / 20000, a), t, 0.02);
    } else {
      f.type = 'highpass';
      f.frequency.setTargetAtTime(20 * Math.pow(3500 / 20, a), t, 0.02);
    }
  };

  Deck.prototype.seek = function (pos) {
    if (!this.track) return;
    var dur = this.duration();
    pos = clamp(pos, 0, Math.max(0, dur - 0.03));
    if (this.playing) {
      this.startSource(pos, actx.currentTime + 0.02);
    } else {
      this.anchorOff = pos; this.anchorT = actx ? actx.currentTime : 0;
      this.notify();
    }
  };

  Deck.prototype.setCue = function (pos) { this.cue = clamp(safe(pos, 0), 0, Math.max(0, this.duration() - 0.05)); this.notify(); };
  Deck.prototype.jumpCue = function () { this.seek(this.cue); };

  Deck.prototype.setLoopRegion = function (start, end) {
    var dur = this.duration();
    start = clamp(start, 0, Math.max(0, dur - 0.1));
    end = clamp(end, start + 0.05, dur);
    if (actx) this.reanchor();
    this.loop = true; this.loopStart = start; this.loopEnd = end;
    this.applyLoopToSource();
    this.notify();
  };
  Deck.prototype.clearLoop = function () {
    if (!this.loop) return;
    if (actx) this.reanchor();
    this.loop = false; this.loopStart = 0; this.loopEnd = 0;
    this.applyLoopToSource();
    this.notify();
  };
  Deck.prototype.toggleBeatLoop = function (beats) {
    if (!this.track || !this.track.buffer) return;
    beats = beats || this.loopBeats || 4;
    if (this.loop && !this.roll && this.loopBeats === beats) { this.clearLoop(); return; }
    var beatDur = 60 / (this.track.bpm || 120);
    var block = beatDur * beats;
    var pos = actx ? this.getPos(actx.currentTime) : this.anchorOff;
    var start = Math.floor(pos / block + 0.0001) * block;
    // kalau pos berada persis di grid, loop mulai di pos itu; kalau tidak, mulai dari grid sebelumnya agar langsung terasa
    if (pos - start > block * 0.98) start = pos;
    var dur = this.duration();
    if (start + block > dur) start = Math.max(0, dur - block);
    this.loopBeats = beats; this.roll = false;
    this.setLoopRegion(start, start + block);
  };
  Deck.prototype.toggleRoll = function (clockBpm) {
    if (!this.track || !this.track.buffer) return;
    var now = actx ? actx.currentTime : 0;
    if (this.roll) {
      var prev = this.rollPrev;
      this.roll = false; this.rollPrev = null;
      if (actx) this.reanchor();
      if (prev && prev.loop) { this.loop = true; this.loopStart = prev.loopStart; this.loopEnd = prev.loopEnd; }
      else { this.loop = false; }
      this.applyLoopToSource();
      this.notify();
      return;
    }
    if (!this.playing) return;
    var beats = (clockBpm || this.effectiveBpm() || 120) / 60;
    var len = (1 / beats) / 2; // 1/8 beat (real time)
    var pos = this.getPos(now);
    var bufLen = len * this.effectiveRate();
    this.rollPrev = { loop: this.loop, loopStart: this.loopStart, loopEnd: this.loopEnd };
    this.roll = true;
    this.loop = true; this.loopStart = pos; this.loopEnd = Math.min(this.duration(), pos + bufLen);
    this.applyLoopToSource();
    this.notify();
  };
  Deck.prototype.tapeStop = function (dur) {
    if (!this.playing || !actx || !this.source) return;
    dur = dur || 0.65;
    var self = this, now = actx.currentTime;
    var r0 = this.effectiveRate();
    var src = this.source;
    this.tapeStopping = true;
    try {
      src.playbackRate.cancelScheduledValues(now);
      src.playbackRate.setValueAtTime(Math.max(0.05, r0), now);
      src.playbackRate.exponentialRampToValueAtTime(0.04, now + dur);
    } catch (_) {}
    var startPos = this.getPos(now);
    var token = ++this._token;
    this.playing = false; // kunci tick dari menganggap masih main biasa
    setTimeout(function () {
      if (self._token !== token) { self.tapeStopping = false; return; }
      self._token++;
      self.stopSource();
      self.playing = false;
      self.anchorOff = clamp(startPos + dur * r0 * 0.45, 0, self.duration());
      self.anchorT = actx ? actx.currentTime : 0;
      self.tapeStopping = false;
      self.applyRate(0.02);
      self.notify();
    }, Math.ceil(dur * 1000) + 60);
  };
  Deck.prototype.syncTo = function (other) {
    if (!this.track || !other || !other.track) return;
    var targetBpm = other.effectiveBpm() || other.track.bpm;
    var rate = clamp(targetBpm / this.track.bpm, 0.5, 1.5);
    if (actx) this.reanchor();
    this.baseRate = rate;
    if (this.playing && actx && other.playing) {
      var oPos = other.getPos(actx.currentTime);
      var oBeats = oPos / 60 * other.track.bpm * other.effectiveRate();
      // other.effectiveBpm = other.track.bpm * other.baseRate ; oPos * other.track.bpm / 60 * ... -> beats dalam track time
      oBeats = oPos * other.track.bpm / 60;
      var myBeatsTotal = this.duration() * this.track.bpm / 60;
      var myBeat = ((oBeats % myBeatsTotal) + myBeatsTotal) % myBeatsTotal;
      this.startSource(myBeat * 60 / this.track.bpm, actx.currentTime + 0.03);
    } else {
      this.applyRate(0.02);
    }
    this.syncOn = true;
    this.notify();
  };

  function getDecks() {
    var ctx = ensureCtx();
    if (!ctx) return null;
    if (!state.decks.A) {
      state.decks.A = new Deck('A');
      state.decks.B = new Deck('B');
      state.decks.A.onChange = onDeckChange;
      state.decks.B.onChange = onDeckChange;
      state.decks.A.build(ctx); state.decks.B.build(ctx);
    }
    return state.decks;
  }
  function onDeckChange() { try { scheduleUiRefresh(); } catch (_) {} }
﻿  /* ---------------------------------------------------------------
   * Beat clock + Master FX (JEDUG, JEDAG, VELOCITY, DROP, ROLL, ECHO, TAPE STOP)
   * --------------------------------------------------------------- */
  var clock = { active: false, live: false, source: null, bpm: 120, t0: 0, lastScheduledBeat: -1, lastBeatFired: -1 };
  var tickTimer = null;

  function anyLiveDeckPlaying() {
    var d = state.decks;
    return !!((d.A && d.A.playing) || (d.B && d.B.playing));
  }
  function getClockBpm() {
    if (state.remix.playing && state.remix.plan) return state.remix.plan.baseBpm;
    var d = state.decks;
    var src = (clock.source && d[clock.source] && d[clock.source].playing) ? d[clock.source]
      : (d.A && d.A.playing ? d.A : (d.B && d.B.playing ? d.B : null));
    return src ? (src.effectiveBpm() || 120) : 120;
  }
  function reanchorClock(bpm, t0) {
    clock.bpm = bpm; clock.t0 = t0;
    clock.lastScheduledBeat = -1; clock.lastBeatFired = -1;
  }
  function setClockFromDeck(deck) {
    if (!actx || !deck) return;
    clock.active = true; clock.live = true; clock.source = deck.id;
    reanchorClock(deck.effectiveBpm() || 120, actx.currentTime + 0.05);
  }
  function startRemixClock(plan, t0) {
    clock.active = true; clock.live = false; clock.source = null;
    reanchorClock(plan.baseBpm, t0);
    clock.lastScheduledBeat = Math.max(-1, Math.floor((actx.currentTime - t0) * plan.baseBpm / 60) - 1);
    clock.lastBeatFired = clock.lastScheduledBeat;
  }
  function stopClock() { clock.active = false; clock.live = false; clock.source = null; }

  function subThump(t, peak, dur, freq) {
    if (!actx || !M) return;
    var ctx = actx;
    var o = ctx.createOscillator(); var g = ctx.createGain();
    o.type = 'sine';
    freq = freq || 50;
    o.frequency.setValueAtTime(freq * 2.1, t);
    o.frequency.exponentialRampToValueAtTime(freq, t + 0.09);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (dur || 0.26));
    o.connect(g); g.connect(M.pump);
    o.start(t); o.stop(t + (dur || 0.26) + 0.03);
  }

  function scheduleBeatFx(k, t, beatDur) {
    if (!M || !actx) return;
    var depth = clamp(state.intensity / 10, 0.2, 1);
    if (state.fx.jedug) {
      try {
        M.pump.gain.setValueAtTime(1.0 - 0.74 * depth, t);
        M.pump.gain.linearRampToValueAtTime(1.0, t + beatDur * 0.84);
      } catch (_) {}
    }
    if (state.fx.jedag) {
      try {
        var lf = M.lpf.frequency;
        lf.setValueAtTime(200 + (1 - depth) * 900, t);
        lf.exponentialRampToValueAtTime(20000, t + Math.min(beatDur * 0.6, 0.42));
        var bg = M.bass.gain;
        bg.setValueAtTime(3 + 8.5 * depth, t);
        bg.linearRampToValueAtTime(0, t + beatDur * 0.9);
      } catch (_) {}
      subThump(t, 0.5 * depth, Math.min(0.3, beatDur * 0.55), 48);
    }
  }

  function setPad(name, on) {
    if (!AC) { toast('Web Audio tidak tersedia di perangkat ini'); return; }
    var ctx = ensureCtx(); if (!ctx) { toast('Audio belum siap'); return; }
    getDecks();
    var now = ctx.currentTime;
    if (name === 'jedug') {
      state.fx.jedug = !!on;
      if (!on) {
        try { M.pump.gain.cancelScheduledValues(now); M.pump.gain.setTargetAtTime(1.0, now, 0.04); } catch (_) {}
      }
    } else if (name === 'jedag') {
      state.fx.jedag = !!on;
      if (!on) {
        try {
          M.lpf.frequency.cancelScheduledValues(now); M.lpf.frequency.setTargetAtTime(20000, now, 0.05);
          M.bass.gain.cancelScheduledValues(now); M.bass.gain.setTargetAtTime(0, now, 0.05);
        } catch (_) {}
      }
    } else if (name === 'echo') {
      state.fx.echo = !!on;
      var bpm = getClockBpm();
      M.delay.delayTime.setTargetAtTime(clamp(60 / bpm * 0.75, 0.08, 1.5), now, 0.05);
      M.fb.gain.setTargetAtTime(0.42, now, 0.03);
      M.wet.gain.setTargetAtTime(on ? 0.46 : 0.0, now, 0.06);
    } else if (name === 'roll') {
      state.fx.roll = !!on;
      var d = state.decks, bpmR = getClockBpm();
      ['A', 'B'].forEach(function (id) {
        var dk = d[id];
        if (!dk) return;
        if (on) { if (dk.playing && !dk.roll) dk.toggleRoll(bpmR); }
        else { if (dk.roll) { dk.toggleRoll(bpmR); if (dk.roll) dk.toggleRoll(bpmR); } }
      });
    } else if (name === 'velocity') {
      if (state.fx.velocity) { endVelocity(); }
      else {
        var beats = 8, dur = beats * 60 / getClockBpm();
        dur = clamp(dur, 2.4, 6.0);
        state.fx.velocity = true;
        state.fx.velocityStart = now;
        state.fx.velocityEnd = now + dur;
        flash('velocity');
      }
    }
    refreshFxUI();
  }

  function endVelocity() {
    state.fx.velocity = false;
    if (state.decks.A) state.decks.A.setFxMult(1, 0.05);
    if (state.decks.B) state.decks.B.setFxMult(1, 0.05);
    if (actx && M) {
      try { M.hp.frequency.setTargetAtTime(20, actx.currentTime, 0.06); } catch (_) {}
    }
    refreshFxUI();
  }

  function dropSequence() {
    if (!AC) { toast('Web Audio tidak tersedia'); return; }
    var ctx = ensureCtx(); if (!ctx) return;
    if (state.fx.dropBusy) return;
    var now = ctx.currentTime + 0.03;
    var beatDur = 60 / getClockBpm();
    var rise = clamp(beatDur * 4, 1.2, 2.8);
    var gap = clamp(beatDur * 0.5, 0.14, 0.3);
    state.fx.dropBusy = true;
    refreshFxUI();
    flash('drop');
    // Riser
    try {
      var rs = ctx.createBufferSource(); rs.buffer = M.noiseBuf; rs.loop = true;
      var rf = ctx.createBiquadFilter(); rf.type = 'bandpass'; rf.Q.value = 1.3;
      rf.frequency.setValueAtTime(280, now); rf.frequency.exponentialRampToValueAtTime(5200, now + rise);
      var rg = ctx.createGain();
      rg.gain.setValueAtTime(0.0001, now); rg.gain.exponentialRampToValueAtTime(0.3, now + rise); rg.gain.setValueAtTime(0.0001, now + rise + gap);
      rs.connect(rf); rf.connect(rg); rg.connect(M.out);
      rs.start(now); rs.stop(now + rise + gap + 0.05);
    } catch (_) {}
    var sil = now + rise;
    var bt = sil + gap;
    try {
      var og = M.out.gain;
      og.setValueAtTime(1.0, sil);
      og.linearRampToValueAtTime(0.0001, sil + 0.012);
      og.setValueAtTime(0.0001, bt);
      og.linearRampToValueAtTime(1.16, bt + 0.015);
      og.setTargetAtTime(1.0, bt + 0.05, 0.12);
      // Crash
      var cs = ctx.createBufferSource(); cs.buffer = M.noiseBuf; cs.loop = true;
      var cf = ctx.createBiquadFilter(); cf.type = 'lowpass';
      cf.frequency.setValueAtTime(9000, bt); cf.frequency.exponentialRampToValueAtTime(480, bt + 0.9);
      var cg = ctx.createGain();
      cg.gain.setValueAtTime(0.0001, bt); cg.gain.linearRampToValueAtTime(0.42, bt + 0.01); cg.gain.exponentialRampToValueAtTime(0.0001, bt + 1.0);
      cs.connect(cf); cf.connect(cg); cg.connect(M.out);
      cs.start(bt); cs.stop(bt + 1.05);
      var bg = M.bass.gain;
      bg.setValueAtTime(12, bt);
      bg.linearRampToValueAtTime(0, bt + 1.6);
      subThump(bt, 0.9, 0.6, 38);
    } catch (_) {}
    setTimeout(function () {
      state.fx.dropBusy = false;
      refreshFxUI();
    }, Math.ceil((rise + gap) * 1000) + 250);
  }

  function tapeStopAll() {
    if (!AC) return;
    var ctx = ensureCtx(); if (!ctx) return;
    var now = ctx.currentTime;
    var did = false;
    ['A', 'B'].forEach(function (id) {
      var dk = state.decks[id];
      if (dk && dk.playing) { dk.tapeStop(0.65); did = true; }
    });
    if (state.remix.playing && state.remix.sources.length) {
      did = true;
      state.remix.pausedAt = Math.max(0, now - state.remix.startTime);
      state.remix.sources.forEach(function (it) {
        try {
          var p = it.src.playbackRate;
          p.cancelScheduledValues(now);
          p.setValueAtTime(Math.max(0.08, it.rate), now);
          p.exponentialRampToValueAtTime(0.04, now + 0.65);
        } catch (_) {}
      });
      setTimeout(function () { stopRemix(false); }, 700);
    }
    if (!did) toast('Tidak ada deck yang sedang main');
    flash('tape');
  }

  function resetFx() {
    if (!actx || !M) {
      state.fx.jedug = state.fx.jedag = state.fx.echo = state.fx.roll = state.fx.velocity = false;
      refreshFxUI(); return;
    }
    var now = actx.currentTime;
    state.fx.jedug = state.fx.jedag = state.fx.echo = state.fx.roll = false;
    state.fx.velocity = false;
    try {
      M.pump.gain.cancelScheduledValues(now); M.pump.gain.setTargetAtTime(1.0, now, 0.03);
      M.lpf.frequency.cancelScheduledValues(now); M.lpf.frequency.setTargetAtTime(20000, now, 0.04);
      M.bass.gain.cancelScheduledValues(now); M.bass.gain.setTargetAtTime(0, now, 0.04);
      M.hp.frequency.cancelScheduledValues(now); M.hp.frequency.setTargetAtTime(20, now, 0.04);
      M.wet.gain.setTargetAtTime(0, now, 0.04);
      M.out.gain.cancelScheduledValues(now); M.out.gain.setTargetAtTime(1.0, now, 0.03);
    } catch (_) {}
    ['A', 'B'].forEach(function (id) {
      var dk = state.decks[id];
      if (!dk) return;
      dk.fxMult = 1;
      if (dk.roll) dk.toggleRoll();
      if (dk.source) dk.applyRate(0.03);
      if (dk.tapeStopping) { dk.tapeStopping = false; dk._token++; dk.stopSource(); dk.playing = false; dk.applyRate(0.02); dk.notify(); }
    });
    refreshFxUI();
    flash('reset');
  }

  /* ---------------------------------------------------------------
   * Clock ticker (~30 ms) — beat scheduling dengan lookahead + visual
   * --------------------------------------------------------------- */
  function startTicker() {
    if (tickTimer) return;
    tickTimer = setInterval(tick, 30);
  }
  function stopTicker() {
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
  }

  function tick() {
    if (!actx || !M) return;
    var now = actx.currentTime;
    var d = state.decks;
    var live = anyLiveDeckPlaying();

    // sinkronisasi clock
    if (state.remix.playing && !live) {
      if (clock.live || !clock.active) startRemixClock(state.remix.plan, state.remix.startTime);
    } else if (live) {
      var src = (clock.source && d[clock.source] && d[clock.source].playing) ? d[clock.source]
        : (d.A && d.A.playing ? d.A : d.B);
      if (!clock.live || !clock.active) { setClockFromDeck(src); }
      else if (clock.source !== src.id) { clock.source = src.id; reanchorClock(src.effectiveBpm() || 120, now); }
      else {
        var eb = src.effectiveBpm() || 120;
        if (Math.abs(eb - clock.bpm) > 0.6) {
          // tempo berubah signifikan (SYNC / slider) — re-anchor agar pump tidak meleset
          clock.bpm = eb; clock.t0 = now; clock.lastScheduledBeat = -1; clock.lastBeatFired = -1;
        }
      }
    } else if (clock.active && !state.remix.playing) {
      stopClock();
    }

    // velocity envelope
    if (state.fx.velocity) {
      var p = (now - state.fx.velocityStart) / Math.max(0.1, state.fx.velocityEnd - state.fx.velocityStart);
      if (p >= 1) { endVelocity(); }
      else {
        var e = p < 0.18 ? p / 0.18 : (p > 0.75 ? (1 - p) / 0.25 : 1);
        e = clamp(e, 0, 1);
        if (d.A) d.A.setFxMult(1 + 0.30 * e, 0.03);
        if (d.B) d.B.setFxMult(1 + 0.30 * e, 0.03);
        try { M.hp.frequency.setTargetAtTime(20 + 220 * e, now, 0.03); } catch (_) {}
      }
    }

    // beat scheduling untuk JEDUG / JEDAG live
    if (clock.active && (state.fx.jedug || state.fx.jedag)) {
      var beatDur = 60 / clock.bpm;
      var horizon = now + 0.25;
      var k = clock.lastScheduledBeat + 1;
      var guard = 0;
      while (clock.t0 + k * beatDur <= horizon && guard < 16) {
        var bt = clock.t0 + k * beatDur;
        if (bt >= now - 0.02) scheduleBeatFx(k, Math.max(bt, now), beatDur);
        clock.lastScheduledBeat = k;
        k++; guard++;
      }
    } else if (clock.active) {
      // tetap majukan pointer supaya saat pad dinyalakan tidak menyusul beat lama
      var bd2 = 60 / clock.bpm;
      var cur = Math.floor((now - clock.t0) / bd2);
      if (cur > clock.lastScheduledBeat) clock.lastScheduledBeat = cur;
    }

    // beat visual
    if (clock.active) {
      var bd3 = 60 / clock.bpm;
      var current = Math.floor((now - clock.t0) / bd3);
      if (current > clock.lastBeatFired) {
        clock.lastBeatFired = current;
        onBeatTick(current);
      }
    }

    if (state.active) updateLiveVisuals();
  }

  var lastBeatUi = 0;
  function onBeatTick(beatIndex) {
    lastBeatUi = beatIndex;
    if (reducedMotion()) return;
    var root = document.getElementById('djRoot');
    if (!root || !root.classList.contains('active')) return;
    root.classList.add('dj-beat-hit');
    setTimeout(function () { root.classList.remove('dj-beat-hit'); }, 90);
    var seg = document.getElementById('djBeatSegs');
    if (seg) {
      var kids = seg.children;
      for (var i = 0; i < kids.length; i++) kids[i].classList.toggle('on', i === (beatIndex % 4));
    }
  }
  function flash(kind) {
    if (reducedMotion()) return;
    var root = document.getElementById('djRoot');
    if (!root) return;
    root.classList.remove('dj-flash-drop', 'dj-flash-velocity', 'dj-flash-tape', 'dj-flash-reset');
    void root.offsetWidth;
    root.classList.add('dj-flash-' + kind);
    setTimeout(function () { root.classList.remove('dj-flash-' + kind); }, 520);
  }
﻿  /* ---------------------------------------------------------------
   * Remix Builder 2-5 lagu (plan + live playback + offline export)
   * --------------------------------------------------------------- */
  function getRemixTracks() {
    return state.pool.filter(function (t) { return t && t.buffer && t.bpm && t.duration > 4; }).slice(0, 5);
  }
  function roleOf(track, index) {
    if (track.role && ROLES.indexOf(track.role) >= 0) return track.role;
    return ROLES[index % ROLES.length];
  }

  function buildPlan(intensity) {
    intensity = intensity || state.remix.intensity || 'normal';
    var tracks = getRemixTracks();
    if (tracks.length < 2) return null;
    var bpms = tracks.map(function (t) { return t.bpm; }).sort(function (a, b) { return a - b; });
    var baseBpm = bpms.length % 2 ? bpms[(bpms.length - 1) / 2] : (bpms[bpms.length / 2 - 1] + bpms[bpms.length / 2]) / 2;
    baseBpm = Math.round(baseBpm * 10) / 10;
    var beatDur = 60 / baseBpm;
    var n = tracks.length;
    var totalBeats = 8 + 24 * n;
    var F = [];
    for (var i = 0; i < n; i++) F.push(8 + i * 24);

    var items = [], sections = [], events = [];
    for (i = 0; i < n; i++) {
      var tr = tracks[i];
      var rate = clamp(baseBpm / tr.bpm, 0.78, 1.32);
      var role = roleOf(tr, i);
      var startBeat = i === 0 ? 0 : F[i] - 8;
      var endBeat = i === n - 1 ? totalBeats : F[i] + 24;
      var offsetSec = i === 0 ? 0 : (8 * 60 / tr.bpm);
      if (offsetSec > tr.duration - 1) offsetSec = 0;
      items.push({
        trackIndex: i, track: tr, rate: rate, role: role,
        startBeat: startBeat, endBeat: endBeat, offsetSec: offsetSec,
        featureBeat: F[i],
        blendIn: i > 0 ? F[i] - 8 : -1,
        blendOut: i < n - 1 ? F[i] + 16 : -1,
        fadeOut: i === n - 1 ? F[i] + 16 : -1
      });
      sections.push({
        trackIndex: i, role: role, title: tr.title, artist: tr.artist, color: tr.color || '#1ed760',
        bpm: tr.bpm, rate: rate, beat: F[i], featureBeats: 16,
        startBeat: i === 0 ? 0 : F[i], endBeat: i === n - 1 ? totalBeats : F[i] + 24,
        isIntro: i === 0, isLast: i === n - 1
      });
    }

    // ---- Acak FX terkuantisasi ----
    for (i = 0; i < n - 1; i++) events.push({ type: 'echo', fromBeat: F[i] + 16, toBeat: F[i] + 24, amount: intensity === 'santai' ? 0.26 : (intensity === 'maks' ? 0.46 : 0.36) });
    for (i = 0; i < n; i++) {
      var it = items[i], roleI = it.role, fs = F[i], fe = i === n - 1 ? totalBeats : fs + 24;
      if (roleI === 'Drop') {
        events.push({ type: 'pump', fromBeat: it.startBeat, toBeat: it.endBeat, depth: intensity === 'santai' ? 0.3 : (intensity === 'normal' ? 0.5 : 0.64) });
        if (intensity !== 'santai') events.push({ type: 'suck', fromBeat: fs + 8, toBeat: fs + 16, depth: intensity === 'maks' ? 0.8 : 0.6 });
        events.push({ type: 'drop', beat: fs });
      } else if (roleI === 'Isi') {
        if (intensity !== 'santai') events.push({ type: 'pump', fromBeat: fs, toBeat: Math.min(it.endBeat, fs + 16), depth: intensity === 'maks' ? 0.55 : 0.36 });
        else events.push({ type: 'pump', fromBeat: fs, toBeat: Math.min(it.endBeat, fs + 16), depth: 0.24 });
        if (intensity === 'maks') events.push({ type: 'suck', fromBeat: fs + 12, toBeat: fs + 16, depth: 0.5 });
      } else if (roleI === 'Jembatan') {
        if (intensity !== 'santai') events.push({ type: 'velocity', fromBeat: fs, toBeat: fs + 8 });
        events.push({ type: 'echo', fromBeat: fs, toBeat: fs + 8, amount: 0.32 });
      } else if (roleI === 'Penutup') {
        if (intensity === 'maks') {
          events.push({ type: 'velocity', fromBeat: fs, toBeat: fs + 8 });
          events.push({ type: 'pump', fromBeat: fs + 8, toBeat: fs + 16, depth: 0.6 });
          events.push({ type: 'drop', beat: fs + 8 });
        } else if (intensity === 'normal') {
          events.push({ type: 'pump', fromBeat: fs + 8, toBeat: fs + 16, depth: 0.42 });
        }
        events.push({ type: 'echo', fromBeat: fs + 16, toBeat: totalBeats, amount: 0.3 });
      } else if (roleI === 'Pembuka') {
        if (intensity === 'maks') events.push({ type: 'pump', fromBeat: it.startBeat + 8, toBeat: it.endBeat, depth: 0.42 });
      }
    }
    if (intensity === 'maks') {
      for (i = 0; i < n - 1; i++) events.push({ type: 'stutter', fromBeat: F[i] + 15, toBeat: F[i] + 16, div: 8 });
      events.push({ type: 'stutter', fromBeat: totalBeats - 2, toBeat: totalBeats - 0.5, div: 8 });
    }
    events.sort(function (a, b) {
      var ta = a.type === 'drop' ? a.beat : a.fromBeat, tb = b.type === 'drop' ? b.beat : b.fromBeat;
      return ta - tb;
    });
    return {
      tracks: tracks, items: items, sections: sections, events: events,
      baseBpm: baseBpm, beatDur: beatDur, totalBeats: totalBeats, totalSec: totalBeats * beatDur,
      intensity: intensity, n: n
    };
  }

  function velAt(b, from, to) {
    if (b <= from || b >= to) return 0;
    var span = to - from, db = b - from;
    var up = Math.min(1, span * 0.2), down = Math.min(1.5, span * 0.25);
    if (db < up) return db / up;
    if (b > to - down) return (to - b) / down;
    return 1;
  }

  function thumpOn(ctx, dest, t, peak, dur, freq) {
    try {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq * 2.1, t);
      o.frequency.exponentialRampToValueAtTime(freq, t + 0.09);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(dest);
      o.start(t); o.stop(t + dur + 0.03);
    } catch (_) {}
  }

  function applyFxEvents(ctx, chain, plan, t0, sources, noise, fromBeat) {
    var bd = plan.beatDur;
    var fb0 = fromBeat || 0;
    var beatAt = function (b) { return t0 + b * bd; };

    plan.events.forEach(function (ev) {
      var tS, tE, b, t;
      if (ev.type === 'pump') {
        for (b = Math.max(Math.ceil(ev.fromBeat), Math.ceil(fb0)); b < ev.toBeat; b++) {
          t = beatAt(b);
          chain.pump.gain.setValueAtTime(clamp(1 - 0.74 * ev.depth, 0.0001, 4), t);
          chain.pump.gain.linearRampToValueAtTime(1, t + bd * 0.84);
        }
      } else if (ev.type === 'suck') {
        for (b = Math.max(Math.ceil(ev.fromBeat), Math.ceil(fb0)); b < ev.toBeat; b++) {
          t = beatAt(b);
          chain.lpf.frequency.setValueAtTime(200 + (1 - ev.depth) * 900, t);
          chain.lpf.frequency.exponentialRampToValueAtTime(20000, t + Math.min(bd * 0.6, 0.42));
          chain.bass.gain.setValueAtTime(3 + 8.5 * ev.depth, t);
          chain.bass.gain.linearRampToValueAtTime(0, t + bd * 0.9);
          thumpOn(ctx, chain.pump, t, 0.46 * ev.depth, Math.min(0.3, bd * 0.55), 48);
        }
      } else if (ev.type === 'echo') {
        if (ev.toBeat <= fb0 + 0.01) return;
        tS = beatAt(Math.max(ev.fromBeat, fb0, 0.001));
        tS = Math.max(tS, t0);
        tE = beatAt(ev.toBeat);
        if (tE <= tS + 0.05) return;
        var w = clamp(ev.amount * 0.75, 0, 0.6);
        chain.delay.delayTime.setValueAtTime(clamp(bd * 0.75, 0.08, 1.5), tS);
        chain.fb.gain.setValueAtTime(0.42, tS);
        chain.wet.gain.setValueAtTime(0, tS);
        chain.wet.gain.linearRampToValueAtTime(w, tS + Math.min(bd * 0.5, 0.3));
        chain.wet.gain.setValueAtTime(w, Math.max(tS + 0.02, tE - bd * 0.5));
        chain.wet.gain.linearRampToValueAtTime(0, tE);
      } else if (ev.type === 'velocity') {
        if (ev.toBeat <= fb0 + 0.01) return;
        sources.forEach(function (s) {
          if (s.endBeat <= ev.fromBeat || s.startBeat >= ev.toBeat) return;
          var a = Math.max(ev.fromBeat, fb0, s.startBeat), b2 = Math.min(ev.toBeat, s.endBeat);
          if (b2 <= a + 0.01) return;
          var pr = s.src.playbackRate, base = s.rate;
          pr.setValueAtTime(base * (1 + 0.3 * velAt(a, ev.fromBeat, ev.toBeat)), beatAt(a));
          [ev.fromBeat + 1, ev.toBeat - 1.5, ev.toBeat].forEach(function (k) {
            if (k > a + 0.005 && k <= b2 + 0.001) pr.linearRampToValueAtTime(base * (1 + 0.3 * velAt(k, ev.fromBeat, ev.toBeat)), beatAt(k));
          });
          if (b2 < ev.toBeat - 0.01) pr.setValueAtTime(base, beatAt(b2));
        });
      } else if (ev.type === 'drop') {
        if (ev.beat < fb0 - 0.01) return;
        var dB = ev.beat;
        var rise = Math.min(bd * 4, 2.8), gap = clamp(bd * 0.5, 0.14, 0.3);
        var dropT = beatAt(dB);
        var riserStart = Math.max(t0, dropT - rise);
        try {
          var rs = ctx.createBufferSource(); rs.buffer = noise; rs.loop = true;
          var rf = ctx.createBiquadFilter(); rf.type = 'bandpass'; rf.Q.value = 1.3;
          rf.frequency.setValueAtTime(280, riserStart); rf.frequency.exponentialRampToValueAtTime(5200, dropT);
          var rg = ctx.createGain();
          rg.gain.setValueAtTime(0.0001, riserStart); rg.gain.exponentialRampToValueAtTime(0.28, dropT); rg.gain.setValueAtTime(0.0001, dropT + gap);
          rs.connect(rf); rf.connect(rg); rg.connect(chain.out);
          if (dropT > riserStart + 0.05) { rs.start(riserStart, (riserStart * 0.37) % 1.0); rs.stop(dropT + gap + 0.05); }
          else { rs.disconnect(); }
        } catch (_) {}
        var bt = dropT + gap;
        try {
          var og = chain.out.gain;
          og.setValueAtTime(1, dropT);
          og.linearRampToValueAtTime(0.0001, dropT + 0.012);
          og.setValueAtTime(0.0001, bt);
          og.linearRampToValueAtTime(1.16, bt + 0.015);
          og.setTargetAtTime(1, bt + 0.05, 0.12);
          var cs = ctx.createBufferSource(); cs.buffer = noise; cs.loop = true;
          var cf = ctx.createBiquadFilter(); cf.type = 'lowpass';
          cf.frequency.setValueAtTime(9000, bt); cf.frequency.exponentialRampToValueAtTime(480, bt + 0.9);
          var cg = ctx.createGain();
          cg.gain.setValueAtTime(0.0001, bt); cg.gain.linearRampToValueAtTime(0.4, bt + 0.01); cg.gain.exponentialRampToValueAtTime(0.0001, bt + 1.0);
          cs.connect(cf); cf.connect(cg); cg.connect(chain.out);
          cs.start(bt, (bt * 0.53) % 1.0); cs.stop(bt + 1.05);
          chain.bass.gain.setValueAtTime(12, bt);
          chain.bass.gain.linearRampToValueAtTime(0, bt + 1.6);
          thumpOn(ctx, chain.pump, bt, 0.85, 0.6, 38);
        } catch (_) {}
      } else if (ev.type === 'stutter') {
        if (ev.toBeat <= fb0 + 0.01) return;
        var step = 1 / (ev.div || 8);
        var stStart = ev.fromBeat;
        if (fb0 > stStart) stStart = ev.fromBeat + Math.ceil((fb0 - stStart) / step) * step;
        for (var bb = stStart; bb < ev.toBeat - 0.001; bb += step) {
          t = beatAt(bb);
          var len = bd * step;
          chain.st.gain.setValueAtTime(1, t);
          chain.st.gain.setValueAtTime(0.12, t + len * 0.45);
        }
        chain.st.gain.setValueAtTime(1, beatAt(ev.toBeat));
      }
    });
  }

  function scheduleRemix(ctx, chain, plan, t0, opts) {
    opts = opts || {};
    var bd = plan.beatDur;
    var fromBeat = opts.fromBeat || 0;
    var beatAt = function (b) { return t0 + b * bd; };
    var noise = makeNoiseBuffer(ctx, 2.0, 909);
    var sources = [], nodes = [];
    plan.items.forEach(function (it) {
      if (it.endBeat <= fromBeat + 0.01) return;
      var inA = it.blendIn, inB = it.featureBeat, outA = it.blendOut, outB = it.endBeat, fOut = it.fadeOut;
      function gAt(b) {
        if (inA >= 0 && b < inB) { var th = clamp((b - inA) / Math.max(0.001, inB - inA), 0, 1); return Math.sin(th * Math.PI / 2); }
        if (outA >= 0 && b >= outA) { var th2 = clamp((b - outA) / Math.max(0.001, outB - outA), 0, 1); return Math.cos(th2 * Math.PI / 2); }
        if (fOut >= 0 && b >= fOut) { var th3 = clamp((b - fOut) / Math.max(0.001, outB - fOut), 0, 1); return 1 - th3; }
        return 1;
      }
      var curBeat = Math.max(fromBeat, it.startBeat);
      var sT = beatAt(curBeat), eT = beatAt(it.endBeat);
      if (sT < ctx.currentTime + 0.005 && ctx === actx) sT = ctx.currentTime + 0.01;
      var src = ctx.createBufferSource();
      src.buffer = it.track.buffer;
      src.loop = true; src.loopStart = 0; src.loopEnd = it.track.duration;
      var g = ctx.createGain(); g.gain.value = 0;
      src.connect(g); g.connect(chain.in);
      src.playbackRate.setValueAtTime(it.rate, sT);
      var gg = g.gain;
      gg.setValueAtTime(gAt(curBeat), sT);
      if (inA < 0 && curBeat < it.startBeat + 0.05) gg.linearRampToValueAtTime(1, sT + 0.02);
      if (inA >= 0 && curBeat < inB - 0.001) {
        var b1 = beatAt(inB), dur = Math.max(0.02, b1 - sT);
        var N = 25, c = new Float32Array(N);
        var th0 = clamp((curBeat - inA) / Math.max(0.001, inB - inA), 0, 1);
        for (var q = 0; q < N; q++) c[q] = Math.sin((th0 + (1 - th0) * q / (N - 1)) * Math.PI / 2);
        gg.setValueCurveAtTime(c, sT, dur);
        gg.setValueAtTime(1, b1 + 0.001);
      }
      var tailA = outA >= 0 ? outA : fOut;
      if (tailA >= 0 && curBeat < outB - 0.001) {
        var t0b = Math.max(curBeat, tailA);
        var tA = Math.max(beatAt(t0b), sT + 0.004);
        var tB = beatAt(outB);
        var dur2 = tB - tA;
        if (dur2 >= 0.02) {
          var N2 = 25, c2 = new Float32Array(N2);
          var thA = clamp((t0b - tailA) / Math.max(0.001, outB - tailA), 0, 1);
          for (var q2 = 0; q2 < N2; q2++) {
            var th = thA + (1 - thA) * q2 / (N2 - 1);
            c2[q2] = outA >= 0 ? Math.cos(th * Math.PI / 2) : (1 - th);
          }
          if (tA > sT + 0.01) gg.setValueAtTime(gAt(t0b), tA - 0.002);
          gg.setValueCurveAtTime(c2, tA, dur2);
        }
      }
      var durT = it.track.duration;
      var off = it.offsetSec + (curBeat - it.startBeat) * bd * it.rate;
      off = ((off % durT) + durT) % durT;
      off = clamp(off, 0, Math.max(0, durT - 0.05));
      src.start(sT, off);
      src.stop(eT + 0.06);
      sources.push({ src: src, gain: g, rate: it.rate, startBeat: curBeat, endBeat: it.endBeat, trackIndex: it.trackIndex });
      nodes.push(src, g);
    });
    if (opts.fx !== false) applyFxEvents(ctx, chain, plan, t0, sources, noise, fromBeat);
    return { sources: sources, nodes: nodes, t0: t0, endTime: beatAt(plan.totalBeats) };
  }

  function createOfflineChain(ctx) {
    var chain = {};
    chain.in = ctx.createGain(); chain.in.gain.value = 1.0;
    chain.pump = ctx.createGain(); chain.pump.gain.value = 1.0;
    chain.bass = ctx.createBiquadFilter(); chain.bass.type = 'lowshelf'; chain.bass.frequency.value = 110; chain.bass.gain.value = 0;
    chain.lpf = ctx.createBiquadFilter(); chain.lpf.type = 'lowpass'; chain.lpf.frequency.value = 20000; chain.lpf.Q.value = 0.7;
    chain.hp = ctx.createBiquadFilter(); chain.hp.type = 'highpass'; chain.hp.frequency.value = 20; chain.hp.Q.value = 0.6;
    chain.st = ctx.createGain(); chain.st.gain.value = 1.0;
    chain.out = ctx.createGain(); chain.out.gain.value = 1.0;
    chain.comp = ctx.createDynamicsCompressor();
    chain.comp.threshold.value = -8; chain.comp.knee.value = 12; chain.comp.ratio.value = 8; chain.comp.attack.value = 0.003; chain.comp.release.value = 0.16;
    chain.delay = ctx.createDelay(2.0); chain.delay.delayTime.value = 0.3;
    chain.fb = ctx.createGain(); chain.fb.gain.value = 0.42;
    chain.wet = ctx.createGain(); chain.wet.gain.value = 0;
    chain.in.connect(chain.pump); chain.pump.connect(chain.bass); chain.bass.connect(chain.lpf); chain.lpf.connect(chain.hp);
    chain.hp.connect(chain.st); chain.st.connect(chain.out); chain.out.connect(chain.comp); chain.comp.connect(ctx.destination);
    chain.out.connect(chain.delay); chain.delay.connect(chain.fb); chain.fb.connect(chain.delay);
    chain.delay.connect(chain.wet); chain.wet.connect(chain.comp);
    return chain;
  }

  function renderRemixBuffer(plan, opts) {
    opts = opts || {};
    if (!OAC) return Promise.reject(new Error('OfflineAudioContext tidak tersedia'));
    var tail = 1.0;
    var total = plan.totalSec + tail;
    var sampleRate = opts.sampleRate || SR;
    var len = Math.ceil(total * sampleRate);
    var octx;
    try { octx = new OAC(2, len, sampleRate); } catch (e) { return Promise.reject(e); }
    var chain = createOfflineChain(octx);
    scheduleRemix(octx, chain, plan, 0.05, { fx: true });
    var p = octx.startRendering();
    return Promise.resolve(p).then(function (buf) {
      // trim trailing silence ringan (max tail 1s)
      var ch = buf.getChannelData(0), last = buf.length - 1;
      var minLen = Math.floor(plan.totalSec * sampleRate * 0.9);
      while (last > minLen && Math.abs(ch[last]) < 0.0008) last--;
      var outLen = Math.min(buf.length, last + Math.floor(0.15 * sampleRate));
      return { buffer: buf, length: outLen, sampleRate: sampleRate };
    });
  }

  /* ---------- WAV encoder 16-bit PCM ---------- */
  function encodeWav(buffer, length) {
    var numCh = Math.min(2, buffer.numberOfChannels);
    var sr = buffer.sampleRate;
    var n = Math.max(1, length || buffer.length);
    var bytesPerSample = 2;
    var blockAlign = numCh * bytesPerSample;
    var dataSize = n * blockAlign;
    var ab = new ArrayBuffer(44 + dataSize);
    var dv = new DataView(ab);
    function wstr(o, s) { for (var i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); }
    wstr(0, 'RIFF'); dv.setUint32(4, 36 + dataSize, true); wstr(8, 'WAVE');
    wstr(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, numCh, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * blockAlign, true); dv.setUint16(32, blockAlign, true); dv.setUint16(34, 16, true);
    wstr(36, 'data'); dv.setUint32(40, dataSize, true);
    var chans = [];
    for (var c = 0; c < numCh; c++) chans.push(buffer.getChannelData(c));
    var offset = 44;
    for (var i = 0; i < n; i++) {
      for (var c2 = 0; c2 < numCh; c2++) {
        var s = chans[c2][i] || 0;
        s = s < -1 ? -1 : (s > 1 ? 1 : s);
        dv.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        offset += 2;
      }
    }
    return ab;
  }
  function renderRemixWav(plan, opts) {
    return renderRemixBuffer(plan, opts).then(function (res) {
      var ab = encodeWav(res.buffer, res.length);
      var blob = new Blob([ab], { type: 'audio/wav' });
      return { blob: blob, bytes: ab.byteLength, duration: res.length / res.sampleRate, sampleRate: res.sampleRate, buffer: res.buffer, length: res.length };
    });
  }

  /* ---------- Live remix playback ---------- */
  function startRemix() {
    var ctx = ensureCtx();
    if (!ctx) { toast('Web Audio tidak tersedia di perangkat ini'); return false; }
    if (state.remix.playing) { pauseRemix(); return true; }
    var plan = state.remix.plan;
    if (!plan || plan.stale) { plan = buildPlan(state.remix.intensity); state.remix.plan = plan; }
    if (!plan) { toast('Tambahkan minimal 2 lagu di Pool Remix dulu'); return false; }
    // hentikan live deck agar tidak tabrakan
    ['A', 'B'].forEach(function (id) { var dk = state.decks[id]; if (dk && dk.playing) dk.pause(); });
    try { if (window.player && typeof window.player.pause === 'function') window.player.pause(); } catch (_) {}
    var offset = state.remix.pausedAt || 0;
    if (offset >= plan.totalSec - 0.15) offset = 0;
    var fromBeat = offset / plan.beatDur;
    var t0 = ctx.currentTime + 0.08 - fromBeat * plan.beatDur;
    // Bersihkan otomasi efek live sebelumnya
    if (M) {
      var nw = ctx.currentTime;
      try {
        M.pump.gain.cancelScheduledValues(nw); M.pump.gain.setValueAtTime(1, nw);
        M.lpf.frequency.cancelScheduledValues(nw); M.lpf.frequency.setValueAtTime(20000, nw);
        M.bass.gain.cancelScheduledValues(nw); M.bass.gain.setValueAtTime(0, nw);
        M.hp.frequency.cancelScheduledValues(nw); M.hp.frequency.setValueAtTime(20, nw);
        M.st.gain.cancelScheduledValues(nw); M.st.gain.setValueAtTime(1, nw);
        M.out.gain.cancelScheduledValues(nw); M.out.gain.setValueAtTime(1, nw);
        M.wet.gain.cancelScheduledValues(nw); M.wet.gain.setValueAtTime(0, nw);
      } catch (_) {}
    }
    var res = scheduleRemix(ctx, { in: M.masterIn, pump: M.pump, bass: M.bass, lpf: M.lpf, hp: M.hp, st: M.st, out: M.out, delay: M.delay, fb: M.fb, wet: M.wet }, plan, t0, { fx: true, fromBeat: fromBeat });
    state.remix.sources = res.sources;
    state.remix.playing = true;
    state.remix.startTime = t0;
    state.remix.pausedAt = offset;
    startRemixClock(plan, t0);
    state.fx.jedug = state.fx.jedag = state.fx.echo = state.fx.roll = state.fx.velocity = false;
    startTicker();
    refreshRemixUI(); refreshFxUI();
    toast('Remix diputar: ' + plan.n + ' lagu • ' + fmtTime(plan.totalSec) + ' • ' + plan.baseBpm + ' BPM');
    return true;
  }

  function pauseRemix() {
    if (!state.remix.playing) return;
    var ctx = actx; if (!ctx) return;
    state.remix.pausedAt = clamp(ctx.currentTime - state.remix.startTime, 0, state.remix.plan ? state.remix.plan.totalSec : 0);
    stopRemixSources();
    state.remix.playing = false;
    stopClock();
    refreshRemixUI();
  }

  function stopRemixSources() {
    state.remix.sources.forEach(function (it) {
      try { it.src.onended = null; it.src.stop(); } catch (_) {}
      try { it.src.disconnect(); } catch (_) {}
      try { it.gain.disconnect(); } catch (_) {}
    });
    state.remix.sources = [];
  }

  function stopRemix(resetPos) {
    stopRemixSources();
    state.remix.playing = false;
    if (resetPos !== false) state.remix.pausedAt = 0;
    stopClock();
    // pulihkan master live
    if (actx && M) {
      var nw = actx.currentTime;
      try {
        M.pump.gain.cancelScheduledValues(nw); M.pump.gain.setTargetAtTime(1, nw, 0.03);
        M.lpf.frequency.cancelScheduledValues(nw); M.lpf.frequency.setTargetAtTime(20000, nw, 0.04);
        M.bass.gain.cancelScheduledValues(nw); M.bass.gain.setTargetAtTime(0, nw, 0.04);
        M.hp.frequency.cancelScheduledValues(nw); M.hp.frequency.setTargetAtTime(20, nw, 0.04);
        M.st.gain.cancelScheduledValues(nw); M.st.gain.setTargetAtTime(1, nw, 0.03);
        M.out.gain.cancelScheduledValues(nw); M.out.gain.setTargetAtTime(1, nw, 0.03);
        M.wet.gain.cancelScheduledValues(nw); M.wet.gain.setTargetAtTime(0, nw, 0.05);
      } catch (_) {}
    }
    refreshRemixUI();
  }
  /* ---------------------------------------------------------------
   * UI — Template & render
   * --------------------------------------------------------------- */
  var uiBuilt = false;
  var lastRefreshAt = 0;
  var refreshTimer = null;
  var picker = { tab: 'queue', list: [], search: [] };

  function fmtTempo(v) { return (Math.round(v * 100) / 100).toFixed(2) + '×'; }
  function fmtFilter(v) { return Math.abs(v) < 0.02 ? 'OFF' : (v < 0 ? 'LP ' : 'HP ') + Math.round(Math.abs(v) * 100) + '%'; }
  function fmtDb(v) { return (v > 0 ? '+' : '') + (Math.round(v * 10) / 10) + ' dB'; }
  function fmtPct(v) { return Math.round(v * 100) + '%'; }
  function fmtBytes(b) { return b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.round(b / 1024) + ' KB'; }

  function sliderHtml(deckId, ctl, label, min, max, step, val, txt) {
    return '<label class="dj-ctl"><span class="dj-ctl-label">' + label + '</span>' +
      '<input type="range" data-dj-ctl="' + ctl + '" data-deck="' + deckId + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '" aria-label="' + label + ' deck ' + deckId + '">' +
      '<span class="dj-ctl-val" data-val="' + ctl + '-' + deckId + '">' + txt + '</span></label>';
  }

  function deckCardHtml(id) {
    var dk = state.decks ? state.decks[id] : null;
    var t = dk && dk.track;
    var br = dk ? dk.baseRate : 1, flt = dk ? dk.filter : 0, vol = dk ? dk.vol : 1;
    var eq = dk ? dk.eq : { lo: 0, mid: 0, hi: 0 };
    var bpm = t ? (dk.effectiveBpm()).toFixed(1) : '--';
    return '<article class="dj-deck dj-deck-' + id + '" data-deck="' + id + '">' +
      '<header class="dj-deck-head">' +
        '<span class="dj-deck-badge">DECK ' + id + '</span>' +
        '<div class="dj-deck-meta">' +
          '<div class="dj-deck-title" data-el="title">' + (t ? esc(t.title) : 'Belum ada lagu') + '</div>' +
          '<div class="dj-deck-artist" data-el="artist">' + (t ? esc(t.artist || '') + ' · ' + (Math.round((t.bpm || 0) * 10) / 10) + ' BPM asli' : 'Klik kartu lagu di Pool untuk memuat ke deck ini') + '</div>' +
        '</div>' +
        '<div class="dj-deck-bpm"><span data-el="bpm">' + bpm + '</span><small>BPM</small></div>' +
      '</header>' +
      '<div class="dj-wave-wrap">' +
        '<canvas class="dj-wave" data-dj-wave="' + id + '" height="84" aria-label="Waveform deck ' + id + ' — klik untuk seek, Shift+klik untuk set CUE"></canvas>' +
        '<span class="dj-wave-time" data-el="time">0:00 / ' + (t ? fmtTime(t.duration) : '0:00') + '</span>' +
        '<span class="dj-role-pill" data-el="role">' + (t ? esc(t.role || roleOf(t, id === 'A' ? 0 : 1)) : '') + '</span>' +
      '</div>' +
      '<div class="dj-transport">' +
        '<button type="button" class="dj-tbtn dj-tbtn-play" data-dj-act="deck-toggle" data-deck="' + id + '" title="Putar / Jeda (Spasi untuk Deck A)"><span data-el="playico">▶</span> <span data-el="playlbl">Putar</span></button>' +
        '<button type="button" class="dj-tbtn" data-dj-act="deck-cue" data-deck="' + id + '" title="Kembali ke titik CUE">CUE</button>' +
        '<button type="button" class="dj-tbtn" data-dj-act="deck-setcue" data-deck="' + id + '" title="Tandai posisi sekarang sebagai CUE">Set CUE</button>' +
        '<button type="button" class="dj-tbtn" data-dj-act="deck-sync" data-deck="' + id + '" title="Samakan BPM + fase dengan deck satunya">SYNC</button>' +
        '<button type="button" class="dj-tbtn" data-dj-act="deck-loop" data-deck="' + id + '" data-beats="4">LOOP 4</button>' +
        '<button type="button" class="dj-tbtn" data-dj-act="deck-loop" data-deck="' + id + '" data-beats="8">LOOP 8</button>' +
        '<button type="button" class="dj-tbtn" data-dj-act="deck-loopx" data-deck="' + id + '">Keluar Loop</button>' +
        '<button type="button" class="dj-tbtn" data-dj-act="deck-eject" data-deck="' + id + '">Kosongkan</button>' +
      '</div>' +
      '<div class="dj-deck-sliders">' +
        sliderHtml(id, 'tempo', 'TEMPO', 0.85, 1.15, 0.005, Math.round(br * 1000) / 1000, fmtTempo(br)) +
        sliderHtml(id, 'filter', 'FILTER', -1, 1, 0.01, flt, fmtFilter(flt)) +
        sliderHtml(id, 'gain', 'VOL', 0, 1.2, 0.01, vol, fmtPct(vol)) +
      '</div>' +
      '<div class="dj-deck-eq">' +
        sliderHtml(id, 'eqlo', 'LO', -26, 8, 0.5, eq.lo, fmtDb(eq.lo)) +
        sliderHtml(id, 'eqmid', 'MID', -26, 8, 0.5, eq.mid, fmtDb(eq.mid)) +
        sliderHtml(id, 'eqhi', 'HI', -26, 8, 0.5, eq.hi, fmtDb(eq.hi)) +
        '<button type="button" class="dj-tbtn dj-tbtn-sm" data-dj-act="deck-flat" data-deck="' + id + '">FLAT</button>' +
      '</div>' +
    '</article>';
  }

  function mixerHtml() {
    var pads = [
      ['jedug', 'Q', 'JEDUG', 'Pump gain tiap beat'],
      ['jedag', 'W', 'JEDAG', 'Suck filter + bass'],
      ['velocity', 'E', 'VELOCITY', 'Sped-up ×1.3 lalu balik'],
      ['drop', 'R', 'DROP!', 'Riser → hening → ledakan'],
      ['roll', 'A', 'ROLL 1/8', 'Stutter loop 1/8 beat'],
      ['echo', 'S', 'ECHO', 'Delay send'],
      ['tape', 'D', 'TAPE STOP', 'Pelan lalu berhenti'],
      ['reset', 'F', 'RESET FX', 'Matikan semua efek']
    ];
    var html = '<section class="dj-mixer dj-card">' +
      '<div class="dj-mixer-top">' +
        '<div class="dj-xf-wrap">' +
          '<div class="dj-xf-labels"><span class="dj-xf-a">A</span><span class="dj-xf-mid">CROSSFADER <button type="button" class="dj-mini-btn" data-dj-act="xf-center">Tengah</button></span><span class="dj-xf-b">B</span></div>' +
          '<input type="range" data-dj-ctl="xf" min="0" max="1" step="0.01" value="' + state.crossfader + '" class="dj-xf" aria-label="Crossfader deck A ke B">' +
        '</div>' +
        '<div class="dj-beatbox">' +
          '<div class="dj-beat-segs" id="djBeatSegs" aria-hidden="true"><i></i><i></i><i></i><i></i></div>' +
          '<div class="dj-beat-info"><strong id="djClockBpm">120</strong> BPM · <span id="djClockSrc">berhenti</span></div>' +
        '</div>' +
        '<label class="dj-ctl dj-ctl-intensity"><span class="dj-ctl-label">KEDALAMAN FX</span><input type="range" data-dj-ctl="intensity" min="1" max="10" step="1" value="' + state.intensity + '" aria-label="Kedalaman efek"><span class="dj-ctl-val" id="djIntensityVal">' + state.intensity + '</span></label>' +
      '</div>' +
      '<div class="dj-pads" role="group" aria-label="Efek master">';
    pads.forEach(function (p) {
      html += '<button type="button" class="dj-pad dj-pad-' + p[0] + '" data-dj-pad="' + p[0] + '" data-key="' + p[1] + '" aria-pressed="false">' +
        '<span class="dj-pad-key">' + p[1] + '</span><strong>' + p[2] + '</strong><small>' + p[3] + '</small></button>';
    });
    html += '</div></section>';
    return html;
  }

  function remixHtml() {
    return '<div id="djRemix" class="dj-remix" hidden>' +
      '<section class="dj-card dj-remix-panel">' +
        '<div class="dj-remix-top">' +
          '<div class="dj-remix-int"><span class="dj-ctl-label">INTENSITAS REMIX</span>' +
            '<div class="dj-seg" role="radiogroup" aria-label="Intensitas remix">' +
              '<button type="button" class="dj-seg-btn" data-dj-int="santai" aria-pressed="false">Santai</button>' +
              '<button type="button" class="dj-seg-btn active" data-dj-int="normal" aria-pressed="true">Normal</button>' +
              '<button type="button" class="dj-seg-btn" data-dj-int="maks" aria-pressed="false">Jedag Maks</button>' +
            '</div>' +
          '</div>' +
          '<div class="dj-remix-actions">' +
            '<button type="button" class="dj-btn" data-dj-act="remix-rebuild" title="Susun ulang struktur mix dari Pool">↻ Susun Ulang</button>' +
            '<button type="button" class="dj-btn dj-btn-primary" data-dj-act="remix-play"><span data-el="rmPlayIco">▶</span> <span data-el="rmPlayLbl">Putar Remix</span></button>' +
            '<button type="button" class="dj-btn" data-dj-act="remix-stop">■ Stop</button>' +
            '<button type="button" class="dj-btn dj-btn-accent" data-dj-act="remix-export">⤓ Render &amp; Unduh WAV</button>' +
          '</div>' +
        '</div>' +
        '<div id="djRemixSummary" class="dj-remix-summary"></div>' +
        '<div class="dj-remix-now">' +
          '<div class="dj-remix-now-title" id="djRemixNow">Belum ada mix</div>' +
          '<div class="dj-remix-progress"><div id="djRemixFill" class="dj-remix-fill"></div></div>' +
          '<div class="dj-remix-time" id="djRemixTime">0:00 / 0:00</div>' +
        '</div>' +
        '<div id="djRemixTimeline" class="dj-remix-timeline" aria-label="Struktur remix"><div id="djRemixHead" class="dj-remix-head" hidden></div></div>' +
        '<div id="djRemixFxList" class="dj-remix-fxlist"></div>' +
      '</section>' +
    '</div>';
  }

  function buildUIOnce() {
    var mount = document.getElementById('djMount');
    if (!mount || uiBuilt) return;
    var html = '' +
      '<div id="djRoot" class="dj-root">' +
        '<div class="dj-bg" aria-hidden="true"></div>' +
        '<header class="dj-head">' +
          '<div class="dj-head-left">' +
            '<div class="dj-kicker"><span class="msr" aria-hidden="true">&#xe1b8;</span> DJ STUDIO</div>' +
            '<h2 class="dj-title">RushTune DJ <span class="dj-title-accent">Studio</span></h2>' +
            '<p class="dj-sub">Blend 2–5 lagu, mainkan Deck A/B, lalu gebrak pakai Jedag, Jedug, Velocity &amp; Drop.</p>' +
          '</div>' +
          '<div class="dj-head-right">' +
            '<div class="dj-mode-switch" role="tablist" aria-label="Mode DJ">' +
              '<button type="button" class="dj-mode-btn active" data-dj-mode="live" role="tab" aria-selected="true">Live Deck</button>' +
              '<button type="button" class="dj-mode-btn" data-dj-mode="remix" role="tab" aria-selected="false">Remix 2–5 Lagu</button>' +
            '</div>' +
            '<div class="dj-head-master">' +
              '<label class="dj-ctl dj-ctl-master"><span class="msr" aria-hidden="true">&#xe050;</span><input type="range" data-dj-ctl="master" min="0" max="1" step="0.01" value="' + state.masterVol + '" aria-label="Volume master DJ"><span class="dj-ctl-val" id="djMasterVal">' + Math.round(state.masterVol * 100) + '%</span></label>' +
            '</div>' +
          '</div>' +
        '</header>' +
        '<div id="djHybridNotice" class="dj-notice" hidden><strong>Mode terbatas:</strong> Aplikasi Android memakai pemutar native, jadi Live Deck &amp; FX Web Audio hanya jalan penuh di versi web/desktop. Kamu tetap bisa menyusun rencana remix dan mengunduh WAV di sini jika Web Audio tersedia.</div>' +
        '<section class="dj-visual dj-card"><canvas id="djViz" height="58" aria-label="Visualizer spektrum master"></canvas><span class="dj-visual-tag">MASTER SPECTRUM</span></section>' +
        '<section class="dj-pool dj-card">' +
          '<div class="dj-pool-head">' +
            '<div><h3 class="dj-h3">Pool Lagu <span id="djPoolCount" class="dj-chip">0/5</span></h3><p class="dj-hint">Minimal 2, maksimal 5 lagu untuk remix. Klik kartu untuk memuat ke Deck A, atau tombol <strong>A</strong>/<strong>B</strong> untuk deck tertentu.</p></div>' +
            '<div class="dj-pool-actions">' +
              '<button type="button" class="dj-btn dj-btn-primary" data-dj-act="open-picker">+ Tambah Lagu</button>' +
              '<button type="button" class="dj-btn" data-dj-act="seed-demo" title="Muat ulang 5 lagu demo sintetis">Lagu Demo</button>' +
            '</div>' +
          '</div>' +
          '<div id="djPoolLane" class="dj-pool-lane"></div>' +
        '</section>' +
        '<section id="djPicker" class="dj-picker dj-card" hidden>' +
          '<div class="dj-picker-head">' +
            '<div class="dj-picker-tabs" role="tablist" aria-label="Sumber lagu">' +
              '<button type="button" class="dj-tab active" data-dj-tab="queue" role="tab" aria-selected="true">Antrean</button>' +
              '<button type="button" class="dj-tab" data-dj-tab="fav" role="tab" aria-selected="false">Favorit</button>' +
              '<button type="button" class="dj-tab" data-dj-tab="search" role="tab" aria-selected="false">Cari</button>' +
              '<button type="button" class="dj-tab" data-dj-tab="local" role="tab" aria-selected="false">File Lokal</button>' +
            '</div>' +
            '<button type="button" class="dj-icon-btn" data-dj-act="close-picker" aria-label="Tutup panel tambah lagu">✕</button>' +
          '</div>' +
          '<div class="dj-picker-body">' +
            '<div id="djPickQueue" class="dj-pick-pane" data-pane="queue"></div>' +
            '<div id="djPickFav" class="dj-pick-pane" data-pane="fav" hidden></div>' +
            '<div id="djPickSearch" class="dj-pick-pane" data-pane="search" hidden>' +
              '<form id="djPickSearchForm" class="dj-search-row"><input id="djPickSearchInput" type="search" placeholder="Cari lagu di YouTube Music..." autocomplete="off" aria-label="Cari lagu"><button type="submit" class="dj-btn dj-btn-primary">Cari</button></form>' +
              '<div id="djPickSearchResults" class="dj-pick-list" aria-live="polite"></div>' +
            '</div>' +
            '<div id="djPickLocal" class="dj-pick-pane" data-pane="local" hidden>' +
              '<label class="dj-file-drop"><input id="djFileInput" type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac" multiple hidden>⬆ Pilih file audio dari perangkat (MP3, WAV, OGG, M4A, FLAC)</label>' +
              '<p class="dj-hint">File diproses lokal di browser — tidak diunggah ke mana pun.</p>' +
            '</div>' +
          '</div>' +
        '</section>' +
        '<div id="djLive" class="dj-live">' +
          '<div class="dj-decks">' + deckCardHtml('A') + deckCardHtml('B') + '</div>' +
          mixerHtml() +
        '</div>' +
        remixHtml() +
        '<details class="dj-guide dj-card"><summary>Cara cepat pakai DJ Studio &amp; shortcut keyboard</summary>' +
          '<div class="dj-guide-grid">' +
            '<div><h4>Live Deck</h4><ol><li>Klik kartu lagu di <strong>Pool</strong> → masuk ke Deck A. Klik tombol <strong>B</strong> di kartu pool untuk Deck B.</li><li>Tekan <strong>Putar</strong> di deck. Aktifkan <strong>LOOP 4/8</strong> biar lagu terus berputar.</li><li>Geser <strong>CROSSFADER</strong> ke A atau B, atau tekan <strong>SYNC</strong> agar BPM &amp; fase kedua deck sama.</li><li>Gunakan <strong>FILTER</strong> (kiri = lowpass, kanan = highpass) dan <strong>EQ LO/MID/HI</strong> saat transisi.</li><li>Klik waveform untuk seek; <strong>Shift + klik</strong> untuk menandai CUE.</li></ol></div>' +
            '<div><h4>Remix 2–5 Lagu</h4><ol><li>Isi Pool dengan 2–5 lagu, atur <strong>peran</strong> tiap lagu: Pembuka, Isi, Drop, Jembatan, Penutup.</li><li>Pindah ke tab <strong>Remix 2–5 Lagu</strong>, pilih intensitas <strong>Santai / Normal / Jedag Maks</strong>.</li><li><strong>Putar Remix</strong> untuk mendengar langsung, atau <strong>Render &amp; Unduh WAV</strong> untuk menyimpan hasilnya.</li><li>Struktur: Intro 8 beat → tiap lagu 16 beat → blend 8 beat → outro 8 beat, semua di-quantize ke BPM median pool.</li></ol></div>' +
            '<div><h4>Shortcut (saat halaman DJ aktif)</h4><p class="dj-keys"><kbd>Spasi</kbd> Putar/Jeda Deck A (atau Remix) · <kbd>Q</kbd> Jedug · <kbd>W</kbd> Jedag · <kbd>E</kbd> Velocity · <kbd>R</kbd> Drop · <kbd>A</kbd> Roll 1/8 · <kbd>S</kbd> Echo · <kbd>D</kbd> Tape Stop · <kbd>F</kbd> Reset FX · <kbd>←</kbd>/<kbd>→</kbd> Crossfader</p></div>' +
          '</div>' +
        '</details>' +
      '</div>';
    mount.innerHTML = html;
    uiBuilt = true;
    var root = document.getElementById('djRoot');
    if (root) {
      root.addEventListener('click', onRootClick);
      root.addEventListener('input', onRootInput);
      root.addEventListener('change', onRootChange);
      root.addEventListener('pointerdown', function () { ensureCtx(); }, true);
      root.addEventListener('submit', onRootSubmit);
      if (isHybrid()) { var n = document.getElementById('djHybridNotice'); if (n) n.hidden = false; }
    }
    applyXfGains();
    refreshAll();
  }

  /* ---------------------------------------------------------------
   * Pool render
   * --------------------------------------------------------------- */
  function refreshPool() {
    var lane = document.getElementById('djPoolLane');
    var cnt = document.getElementById('djPoolCount');
    if (!lane) return;
    if (cnt) cnt.textContent = state.pool.length + '/5';
    if (state.demoLoading && !state.pool.length) {
      lane.innerHTML = '<div class="dj-pool-empty">Menyiapkan 5 lagu demo…</div>';
      return;
    }
    if (!state.pool.length) {
      lane.innerHTML = '<div class="dj-pool-empty">Pool kosong. Klik <strong>+ Tambah Lagu</strong> atau <strong>Lagu Demo</strong>.</div>';
      return;
    }
    var html = '';
    state.pool.forEach(function (t, i) {
      var role = t.role || ROLES[i % ROLES.length];
      var loadCls = t.loading ? ' dj-pool-loading' : '';
      var status = t.loading ? '<span class="dj-pool-status">Memuat audio…</span>' : (t.buffer ? '' : '<span class="dj-pool-status">Belum dimuat</span>');
      html += '<div class="dj-pool-card' + loadCls + '" data-dj-pool-idx="' + i + '" style="--pc:' + (t.color || '#1ed760') + '">' +
        '<div class="dj-pool-top"><span class="dj-pool-num">' + (i + 1) + '</span>' +
          '<div class="dj-pool-meta"><div class="dj-pool-title" title="' + esc(t.title) + '">' + esc(t.title) + '</div><div class="dj-pool-artist">' + esc(t.artist || '') + '</div></div>' +
          '<button type="button" class="dj-pool-x" data-dj-act="pool-remove" data-idx="' + i + '" aria-label="Hapus ' + esc(t.title) + ' dari pool" title="Hapus dari pool">✕</button>' +
        '</div>' +
        '<div class="dj-pool-chips"><span class="dj-mini-chip">' + (t.bpm ? Math.round(t.bpm * 10) / 10 + ' BPM' : '— BPM') + '</span><span class="dj-mini-chip">' + fmtTime(t.duration || 0) + '</span>' + (t.isDemo ? '<span class="dj-mini-chip dj-chip-demo">DEMO</span>' : '') + status + '</div>' +
        '<div class="dj-pool-foot">' +
          '<select class="dj-role-select" data-dj-role="' + i + '" aria-label="Peran lagu ' + esc(t.title) + ' di remix">' +
            ROLES.map(function (r) { return '<option value="' + r + '"' + (r === role ? ' selected' : '') + '>' + (t.role === r || (!t.role && r === role) ? '★ ' : '') + r + '</option>'; }).join('') +
          '</select>' +
          '<div class="dj-pool-btns">' +
            '<button type="button" class="dj-mini-btn" data-dj-act="pool-move" data-idx="' + i + '" data-dir="-1" aria-label="Geser ke kiri" title="Geser maju"' + (i === 0 ? ' disabled' : '') + '>◀</button>' +
            '<button type="button" class="dj-mini-btn" data-dj-act="pool-move" data-idx="' + i + '" data-dir="1" aria-label="Geser ke kanan" title="Geser mundur"' + (i === state.pool.length - 1 ? ' disabled' : '') + '>▶</button>' +
            '<button type="button" class="dj-mini-btn dj-mini-a" data-dj-act="pool-load" data-deck="A" data-idx="' + i + '" title="Muat ke Deck A">A</button>' +
            '<button type="button" class="dj-mini-btn dj-mini-b" data-dj-act="pool-load" data-deck="B" data-idx="' + i + '" title="Muat ke Deck B">B</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    });
    lane.innerHTML = html;
  }

  function poolCardClick(idx) {
    var t = state.pool[idx];
    if (!t) return;
    loadTrackToDeck(t, 'A');
  }
  function loadTrackToDeck(track, deckId) {
    var decks = getDecks();
    if (!decks) { toast('Web Audio tidak tersedia'); return; }
    var dk = decks[deckId];
    var ensure = track.buffer ? Promise.resolve(track.buffer) : fetchTrackBuffer(track);
    track.loading = !track.buffer;
    if (track.loading) refreshPool();
    ensure.then(function () {
      track.loading = false;
      refreshPool();
      dk.load(track);
      renderDeckCard(deckId);
      refreshRemixPlan(true);
      if (track.role === '') track.role = track.role || ROLES[state.pool.indexOf(track) % ROLES.length];
      toast('Deck ' + deckId + ': ' + track.title + ' (' + (Math.round((track.bpm || 120) * 10) / 10) + ' BPM)');
    }).catch(function (e) {
      track.loading = false;
      refreshPool();
      toast('Gagal memuat "' + track.title + '": ' + (e && e.message ? e.message : 'error'));
    });
  }
  function renderDeckCard(id) {
    var el = document.querySelector('.dj-deck[data-deck="' + id + '"]');
    if (!el) return;
    var tmp = document.createElement('div');
    tmp.innerHTML = deckCardHtml(id);
    var nu = tmp.firstElementChild;
    if (nu) el.parentNode.replaceChild(nu, el);
    drawWave(id);
    updateDeckCard(id);
  }
  /* ---------------------------------------------------------------
   * Picker (Antrean / Favorit / Cari / File Lokal)
   * --------------------------------------------------------------- */
  function normalizeTrack(t) {
    if (!t) return null;
    var id = t.id || t.videoId || t.video_id || t.trackId || '';
    var artist = t.artist || t.channel || t.artists || t.uploader || t.author || '';
    if (Array.isArray(artist)) artist = artist.join(', ');
    if (typeof artist === 'object' && artist) artist = artist.name || '';
    var thumb = t.thumbnail || t.thumbnailUrl || t.thumb || t.cover || t.image || '';
    if (thumb && typeof thumb === 'object') thumb = thumb.url || '';
    return {
      id: String(id || uid('trk')), title: t.title || t.name || t.song || 'Tanpa Judul',
      artist: String(artist || 'Artis'), thumbnail: String(thumb || ''),
      duration: parseDuration(t.duration || t.durationSeconds || t.length || t.durationMs || 0),
      streamUrl: t.streamUrl || '', bpm: null, buffer: null, role: '', color: '#22d3ee'
    };
  }

  function addEntryToPool(entry) {
    if (!entry) return false;
    if (state.pool.length >= 5) { toast('Pool penuh (maksimal 5 lagu). Hapus salah satu dulu.'); return false; }
    if (state.pool.some(function (p) { return p.id === entry.id; })) { toast('Lagu itu sudah ada di Pool'); return false; }
    entry.loading = false;
    if (!entry.role || ROLES.indexOf(entry.role) < 0) entry.role = ROLES[state.pool.length % ROLES.length];
    state.pool.push(entry);
    refreshPool(); refreshRemixPlan(true);
    return true;
  }

  function addTrackToPool(item) {
    if (!item || !item.id) { toast('Lagu tidak valid'); return; }
    if (state.pool.length >= 5) { toast('Pool penuh (maksimal 5 lagu). Hapus salah satu dulu.'); return; }
    if (state.pool.some(function (p) { return p.id === item.id; })) { toast('Lagu itu sudah ada di Pool'); return; }
    var entry = normalizeTrack(item);
    entry.loading = true;
    entry.role = ROLES[state.pool.length % ROLES.length];
    state.pool.push(entry);
    refreshPool(); refreshRemixPlan(false);
    fetchTrackBuffer(entry).then(function () {
      entry.loading = false;
      refreshPool(); refreshRemixPlan(true);
      toast('Ditambahkan ke Pool: ' + entry.title + ' • ' + (Math.round((entry.bpm || 0) * 10) / 10) + ' BPM');
    }).catch(function (e) {
      entry.loading = false;
      var idx = state.pool.indexOf(entry); if (idx >= 0) state.pool.splice(idx, 1);
      refreshPool(); refreshRemixPlan(true);
      toast('Gagal memuat "' + entry.title + '": ' + (e && e.message ? e.message : 'error'));
    });
  }

  function fillPickList(elId, list, emptyMsg) {
    var el = document.getElementById(elId);
    if (!el) return;
    el.__list = list;
    if (!list.length) { el.innerHTML = '<div class="dj-pool-empty">' + esc(emptyMsg) + '</div>'; return; }
    var html = '';
    list.forEach(function (t, i) {
      var inPool = state.pool.some(function (p) { return p.id === t.id; });
      html += '<div class="dj-pick-row">' +
        (t.thumbnail ? '<img class="dj-pick-thumb" src="' + esc(t.thumbnail) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '<span class="dj-pick-thumb dj-pick-thumb-ph">♪</span>') +
        '<div class="dj-pick-meta"><div class="dj-pick-title">' + esc(t.title) + '</div><div class="dj-pick-artist">' + esc(t.artist) + ' · ' + fmtTime(t.duration) + '</div></div>' +
        '<button type="button" class="dj-btn dj-btn-sm' + (inPool ? ' is-in' : '') + '" data-dj-add="' + i + '"' + (inPool ? ' disabled' : '') + '>' + (inPool ? 'Sudah di Pool' : '+ Pool') + '</button>' +
        '</div>';
    });
    el.innerHTML = html;
  }

  function renderPicker() {
    var player = window.player || {};
    var queue = Array.isArray(player.queue) ? player.queue : [];
    var favs = Array.isArray(player.favorites) ? player.favorites : [];
    picker.list = queue.slice(0, 40).map(normalizeTrack).filter(Boolean);
    fillPickList('djPickQueue', picker.list, 'Antrean pemutar kosong. Putar lagu dulu, atau pakai tab Cari / Lagu Demo.');
    fillPickList('djPickFav', favs.slice(0, 40).map(normalizeTrack).filter(Boolean), 'Belum ada lagu favorit.');
  }

  function searchInPicker(q) {
    var out = document.getElementById('djPickSearchResults');
    if (!q) return;
    if (!out) return;
    out.innerHTML = '<div class="dj-pool-empty">Mencari…</div>';
    fetch('/api/search?q=' + encodeURIComponent(q) + '&filter=songs').then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (data) {
      var arr = Array.isArray(data) ? data : (data.tracks || data.results || []);
      picker.search = arr.slice(0, 30).map(normalizeTrack).filter(Boolean);
      fillPickList('djPickSearchResults', picker.search, 'Tidak ada hasil untuk "' + q + '".');
    }).catch(function () {
      picker.search = [];
      fillPickList('djPickSearchResults', [], 'Pencarian butuh backend RushTune (/api/search). Di pratinjau statis, gunakan Lagu Demo atau File Lokal.');
    });
  }

  function onFilesPicked(files) {
    var ctx = ensureCtx();
    if (!ctx) { toast('Web Audio tidak tersedia'); return; }
    var arr = Array.prototype.slice.call(files || []).slice(0, 5);
    arr.forEach(function (file) {
      if (state.pool.length >= 5) { toast('Pool penuh (maksimal 5 lagu).'); return; }
      toast('Membaca file: ' + file.name + '…');
      fileToTrack(file, ctx).then(function (entry) {
        if (addEntryToPool(entry)) toast('Ditambahkan: ' + entry.title + ' • ' + (Math.round(entry.bpm * 10) / 10) + ' BPM (analisis otomatis)');
      }).catch(function (e) {
        toast('Gagal membaca "' + file.name + '": ' + (e && e.message ? e.message : 'format tidak didukung'));
      });
    });
  }

  /* ---------------------------------------------------------------
   * Waveform, visualizer, panel remix
   * --------------------------------------------------------------- */
  function getPeaks(track, buckets) {
    var cache = track._peaks;
    if (cache && cache.data && cache.n >= buckets) return cache.data.subarray(0, buckets);
    var buf = track.buffer;
    var data = new Float32Array(buckets);
    try {
      var ch0 = buf.getChannelData(0);
      var ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : null;
      var len = buf.length;
      var per = Math.max(1, Math.floor(len / buckets));
      for (var i = 0; i < buckets; i++) {
        var s = i * per, e = Math.min(len, s + per), mx = 0;
        var step = Math.max(1, Math.floor((e - s) / 220));
        for (var j = s; j < e; j += step) {
          var v = Math.abs(ch0[j]) + (ch1 ? Math.abs(ch1[j]) * 0.6 : 0);
          if (v > mx) mx = v;
        }
        data[i] = Math.min(1, mx);
      }
      // normalisasi ringan
      var top = 0.01; for (i = 0; i < buckets; i++) if (data[i] > top) top = data[i];
      for (i = 0; i < buckets; i++) data[i] = Math.min(1, data[i] / top);
      track._peaks = { n: buckets, data: data };
    } catch (_) {}
    return data;
  }

  function paintWave(id) {
    var cv = document.querySelector('.dj-wave[data-dj-wave="' + id + '"]');
    if (!cv) return;
    var dk = state.decks ? state.decks[id] : null;
    var t = dk && dk.track;
    var w = cv.clientWidth || 320, h = 84;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    }
    var c = cv.getContext('2d');
    if (!c) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,255,0.025)'; c.fillRect(0, 0, w, h);
    if (!t || !t.buffer) {
      c.fillStyle = 'rgba(230,238,246,0.4)'; c.font = '600 12px system-ui,sans-serif'; c.textAlign = 'center';
      c.fillText('Muat lagu untuk melihat waveform', w / 2, h / 2 + 4);
      return;
    }
    var buckets = Math.max(100, Math.floor(w / 3));
    var peaks = getPeaks(t, buckets);
    var n = peaks.length;
    var pos = (dk.playing && actx) ? dk.getPos(actx.currentTime) : dk.anchorOff;
    var dur = Math.max(0.05, t.duration);
    var frac = clamp(pos / dur, 0, 1);
    var mid = h * 0.56, amp = h * 0.4;
    var bw = w / n;
    var col = id === 'A' ? '#1ed760' : '#22d3ee';
    for (var i = 0; i < n; i++) {
      var bh = Math.max(1.5, peaks[i] * amp);
      c.fillStyle = (i / n) < frac ? col : 'rgba(230,238,246,0.26)';
      c.fillRect(i * bw, mid - bh, Math.max(1, bw - 0.6), bh * 2);
    }
    if (dk.loop && dur > 0) {
      var x0 = dk.loopStart / dur * w, x1 = dk.loopEnd / dur * w;
      c.fillStyle = 'rgba(255,176,32,0.16)'; c.fillRect(x0, 0, Math.max(2, x1 - x0), h);
      c.strokeStyle = 'rgba(255,176,32,0.9)'; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(x0, 0); c.lineTo(x0, h); c.moveTo(x1, 0); c.lineTo(x1, h); c.stroke();
    }
    if (dk.cue > 0.05) {
      var cx = clamp(dk.cue / dur, 0, 1) * w;
      c.fillStyle = '#ff5f8f'; c.fillRect(cx - 1, 0, 2, h);
    }
    var px = frac * w;
    c.fillStyle = '#ffffff'; c.fillRect(px - 1, 0, 2, h);
  }
  function drawWave(id) { paintWave(id); }

  function drawViz() {
    var cv = document.getElementById('djViz');
    if (!cv) return;
    var w = cv.clientWidth || 320, h = 58;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    }
    var c = cv.getContext('2d'); if (!c) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    var bins = 48, bars = new Array(bins);
    var i;
    if (M && M.freq && !reducedMotion()) {
      try {
        M.analyser.getByteFrequencyData(M.freq);
        var len = M.freq.length;
        for (i = 0; i < bins; i++) {
          var a = Math.floor(i / bins * len * 0.82), b = Math.max(a + 1, Math.floor((i + 1) / bins * len * 0.82));
          var s = 0; for (var j = a; j < b; j++) s += M.freq[j];
          bars[i] = s / (b - a) / 255;
        }
      } catch (_) { for (i = 0; i < bins; i++) bars[i] = 0; }
    } else {
      for (i = 0; i < bins; i++) bars[i] = 0.1 + 0.06 * Math.abs(Math.sin(i * 0.55));
    }
    var bw = w / bins;
    var grd = c.createLinearGradient(0, h, 0, 0);
    grd.addColorStop(0, '#1ed760'); grd.addColorStop(0.55, '#ffb020'); grd.addColorStop(1, '#ff5f8f');
    c.fillStyle = grd;
    for (i = 0; i < bins; i++) {
      var bh = Math.max(2, Math.pow(bars[i], 1.25) * h * 0.94);
      c.fillRect(i * bw + 1, h - bh, Math.max(1, bw - 2), bh);
    }
  }

  function refreshFxUI() {
    var pads = document.querySelectorAll('[data-dj-pad]');
    for (var i = 0; i < pads.length; i++) {
      var el = pads[i], name = el.getAttribute('data-dj-pad');
      var on = false;
      if (name === 'jedug') on = !!state.fx.jedug;
      else if (name === 'jedag') on = !!state.fx.jedag;
      else if (name === 'velocity') on = !!state.fx.velocity;
      else if (name === 'roll') on = !!state.fx.roll;
      else if (name === 'echo') on = !!state.fx.echo;
      else if (name === 'drop') on = !!state.fx.dropBusy;
      el.classList.toggle('active', on);
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function updateLiveVisuals() {
    if (!uiBuilt) return;
    var now = nowMs();
    var skip = (document.documentElement.classList.contains('perf-lite') || document.documentElement.classList.contains('perf-potato'));
    var every = skip ? 4 : 1;
    uiFrame++;
    if (uiFrame % every === 0) {
      paintWave('A'); paintWave('B');
      updateDeckCard('A'); updateDeckCard('B');
      drawViz();
    } else if (uiFrame % (every * 3) === 0) {
      updateDeckCard('A'); updateDeckCard('B');
    }
    var bpmEl = document.getElementById('djClockBpm');
    if (bpmEl) bpmEl.textContent = (Math.round(getClockBpm() * 10) / 10).toFixed(1);
    var srcEl = document.getElementById('djClockSrc');
    if (srcEl) {
      var txt = clock.active ? (clock.live ? ('Live Deck ' + (clock.source || '')) : 'Remix') : 'berhenti';
      if (srcEl.textContent !== txt) srcEl.textContent = txt;
    }
    if (state.remix.playing) updateRemixProgress();
    // auto-stop remix saat selesai
    if (state.remix.playing && actx && state.remix.plan) {
      if (actx.currentTime - state.remix.startTime >= state.remix.plan.totalSec + 0.2) {
        stopRemix(true);
        toast('Remix selesai');
      }
    }
  }
  var uiFrame = 0;

  function updateDeckCard(id) {
    var dk = state.decks ? state.decks[id] : null;
    var card = document.querySelector('.dj-deck[data-deck="' + id + '"]');
    if (!card || !dk) return;
    var t = dk.track;
    var pos = (actx && dk.playing) ? dk.getPos(actx.currentTime) : dk.anchorOff;
    var timeEl = card.querySelector('[data-el="time"]');
    if (timeEl) {
      var txt = fmtTime(pos) + ' / ' + fmtTime(t ? t.duration : 0);
      if (timeEl.textContent !== txt) timeEl.textContent = txt;
    }
    var bpmEl = card.querySelector('[data-el="bpm"]');
    if (bpmEl && t) {
      var bt = dk.effectiveBpm().toFixed(1);
      if (bpmEl.textContent !== bt) bpmEl.textContent = bt;
    }
    var pi = card.querySelector('[data-el="playico"]'), pl = card.querySelector('[data-el="playlbl"]');
    if (pi) pi.textContent = dk.playing ? '❚❚' : '▶';
    if (pl) pl.textContent = dk.playing ? 'Jeda' : 'Putar';
    var pb = card.querySelector('[data-dj-act="deck-toggle"]');
    if (pb) pb.classList.toggle('active', dk.playing);
  }

  function updateRemixProgress() {
    var plan = state.remix.plan;
    if (!plan || !actx) return;
    var pos = state.remix.playing ? clamp(actx.currentTime - state.remix.startTime, 0, plan.totalSec) : (state.remix.pausedAt || 0);
    var pct = clamp(pos / plan.totalSec, 0, 1);
    var fill = document.getElementById('djRemixFill');
    if (fill) fill.style.width = (pct * 100).toFixed(2) + '%';
    var head = document.getElementById('djRemixHead');
    if (head) { head.hidden = false; head.style.left = (pct * 100).toFixed(2) + '%'; }
    var timeEl = document.getElementById('djRemixTime');
    if (timeEl) timeEl.textContent = fmtTime(pos) + ' / ' + fmtTime(plan.totalSec);
    var nowEl = document.getElementById('djRemixNow');
    if (nowEl) {
      var beat = pos / plan.beatDur, cur = null;
      for (var i = 0; i < plan.sections.length; i++) {
        var s = plan.sections[i];
        if (beat >= s.startBeat && beat < s.endBeat) { cur = s; break; }
      }
      var nt = cur ? ('▶ ' + cur.title + ' — ' + cur.role + ' (' + cur.bpm + ' BPM)') : (state.remix.playing ? 'Selesai' : 'Siap diputar');
      if (nowEl.textContent !== nt) nowEl.textContent = nt;
      var secs = document.querySelectorAll('#djRemixTimeline [data-dj-sec]');
      for (var k = 0; k < secs.length; k++) {
        var el = secs[k];
        var on = cur && el.getAttribute('data-start') === String(cur.startBeat);
        el.classList.toggle('playing', !!on);
      }
    }
  }

  function refreshRemixPlan(rebuild) {
    if (state.remix.playing) { if (state.remix.plan) state.remix.plan.stale = true; return; }
    if (rebuild !== false) state.remix.plan = buildPlan(state.remix.intensity);
    refreshRemixUI();
  }

  function refreshRemixUI() {
    var plan = state.remix.plan;
    var sum = document.getElementById('djRemixSummary');
    var tl = document.getElementById('djRemixTimeline');
    var fxl = document.getElementById('djRemixFxList');
    var playLbl = document.querySelector('#djRemix [data-el="rmPlayLbl"]');
    var playIco = document.querySelector('#djRemix [data-el="rmPlayIco"]');
    if (playLbl) playLbl.textContent = state.remix.playing ? 'Jeda Remix' : (state.remix.pausedAt > 0.05 ? 'Lanjut Remix' : 'Putar Remix');
    if (playIco) playIco.textContent = state.remix.playing ? '❚❚' : '▶';
    var segBtns = document.querySelectorAll('#djRemix [data-dj-int]');
    for (var sb = 0; sb < segBtns.length; sb++) {
      var onInt = segBtns[sb].getAttribute('data-dj-int') === state.remix.intensity;
      segBtns[sb].classList.toggle('active', onInt);
      segBtns[sb].setAttribute('aria-pressed', onInt ? 'true' : 'false');
    }
    if (!sum || !tl || !fxl) return;
    if (!plan) {
      sum.innerHTML = '<span class="dj-hint">Pool butuh minimal 2 lagu yang audionya sudah dimuat untuk menyusun remix. Sekarang: ' + state.pool.length + ' lagu.</span>';
      tl.innerHTML = '<div class="dj-pool-empty">Belum ada struktur remix.</div>';
      fxl.innerHTML = '';
      var nowEl = document.getElementById('djRemixNow');
      if (nowEl && !state.remix.playing) nowEl.textContent = 'Belum ada mix';
      return;
    }
    var fxCount = {};
    plan.events.forEach(function (e) { fxCount[e.type] = (fxCount[e.type] || 0) + 1; });
    sum.innerHTML =
      '<span class="dj-chip dj-chip-strong">' + plan.n + ' lagu</span>' +
      '<span class="dj-chip">Base ' + plan.baseBpm + ' BPM</span>' +
      '<span class="dj-chip">Durasi ' + fmtTime(plan.totalSec) + '</span>' +
      '<span class="dj-chip">' + plan.totalBeats + ' beat</span>' +
      '<span class="dj-chip dj-chip-accent">' + plan.events.length + ' event FX</span>' +
      '<span class="dj-chip">Intensitas: ' + (plan.intensity === 'maks' ? 'Jedag Maks' : (plan.intensity === 'santai' ? 'Santai' : 'Normal')) + '</span>' +
      (plan.stale ? '<span class="dj-chip dj-chip-warn">Pool berubah — Susun Ulang setelah remix berhenti</span>' : '');
    var html = '';
    plan.sections.forEach(function (s) {
      var w = Math.max(1, s.endBeat - s.startBeat);
      html += '<div class="dj-sec" data-dj-sec data-start="' + s.startBeat + '" data-end="' + s.endBeat + '" style="flex:' + w + ' 1 0;--sc:' + esc(s.color) + '">' +
        '<div class="dj-sec-role">' + (s.isIntro ? 'INTRO · ' : '') + esc(s.role).toUpperCase() + (s.isLast ? ' · OUTRO' : '') + '</div>' +
        '<div class="dj-sec-title">' + esc(s.title) + '</div>' +
        '<div class="dj-sec-meta">' + s.bpm + ' → ' + fmtTempo(s.rate) + ' · ' + w + ' beat</div>' +
        '</div>';
    });
    html += '<div id="djRemixHead" class="dj-remix-head" hidden></div>';
    tl.innerHTML = html;
    var chips = '';
    var labels = { pump: 'JEDUG', suck: 'JEDAG', echo: 'ECHO', velocity: 'VELOCITY', drop: 'DROP!', stutter: 'STUTTER 1/8' };
    plan.events.forEach(function (e) {
      var b = e.type === 'drop' ? ('beat ' + e.beat) : ('beat ' + e.fromBeat + '–' + e.toBeat);
      chips += '<span class="dj-fx-chip dj-fx-chip-' + e.type + '"><strong>' + labels[e.type] + '</strong> ' + b + '</span>';
    });
    fxl.innerHTML = '<span class="dj-fxlist-label">FX otomatis (terkuantisasi):</span>' + chips;
    updateRemixProgress();
  }

  /* ---------------------------------------------------------------
   * Refresh gabungan & throttle
   * --------------------------------------------------------------- */
  function scheduleUiRefresh() {
    var now = nowMs();
    if (now - lastRefreshAt > 50) {
      lastRefreshAt = now;
      updateDeckCard('A'); updateDeckCard('B'); paintWave('A'); paintWave('B');
      refreshFxUI();
      return;
    }
    if (refreshTimer) return;
    refreshTimer = setTimeout(function () {
      refreshTimer = null; lastRefreshAt = nowMs();
      updateDeckCard('A'); updateDeckCard('B'); paintWave('A'); paintWave('B');
      refreshFxUI();
    }, 60);
  }

  function refreshAll() {
    if (!uiBuilt) return;
    refreshPool();
    renderDeckCard('A'); renderDeckCard('B');
    refreshFxUI();
    refreshRemixUI();
    syncModeVisibility();
    applyXfGains();
    var mv = document.getElementById('djMasterVal'); if (mv) mv.textContent = Math.round(state.masterVol * 100) + '%';
    var iv = document.getElementById('djIntensityVal'); if (iv) iv.textContent = String(state.intensity);
    var xi = document.querySelector('[data-dj-ctl="xf"]'); if (xi) xi.value = String(state.crossfader);
  }

  function syncModeVisibility() {
    var live = document.getElementById('djLive'), rm = document.getElementById('djRemix');
    if (live) live.hidden = state.view !== 'live';
    if (rm) rm.hidden = state.view !== 'remix';
    var mb = document.querySelectorAll('[data-dj-mode]');
    for (var i = 0; i < mb.length; i++) {
      var on = mb[i].getAttribute('data-dj-mode') === state.view;
      mb[i].classList.toggle('active', on);
      mb[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
  }
  /* ---------------------------------------------------------------
   * Event handler (delegated)
   * --------------------------------------------------------------- */
  function pauseMainPlayer() {
    try {
      var p = window.player;
      if (p && !p.hybrid && p.audio && typeof p.pause === 'function' && !p.audio.paused) p.pause();
    } catch (_) {}
  }

  function handleDeckAct(act, deckId, btn) {
    var decks = getDecks();
    if (!decks) { toast('Web Audio tidak tersedia di perangkat ini'); return; }
    var dk = decks[deckId], other = decks[deckId === 'A' ? 'B' : 'A'];
    if (!dk) return;
    ensureCtx();
    if (act === 'deck-toggle') {
      if (!dk.track) { toast('Deck ' + deckId + ' masih kosong — klik lagu di Pool dulu'); return; }
      if (!dk.track.buffer) { loadTrackToDeck(dk.track, deckId); return; }
      dk.toggle();
      if (dk.playing) pauseMainPlayer();
    } else if (act === 'deck-cue') {
      if (dk.track) dk.jumpCue();
    } else if (act === 'deck-setcue') {
      if (dk.track) {
        var p = (actx && dk.playing) ? dk.getPos(actx.currentTime) : dk.anchorOff;
        dk.setCue(p);
        toast('CUE Deck ' + deckId + ' diset di ' + fmtTime(p));
      }
    } else if (act === 'deck-sync') {
      if (!dk.track) { toast('Deck ' + deckId + ' kosong'); return; }
      if (!other.track) { toast('Deck ' + (deckId === 'A' ? 'B' : 'A') + ' belum diisi'); return; }
      dk.syncTo(other);
      renderDeckCard(deckId);
      toast('Deck ' + deckId + ' sinkron ke ' + dk.effectiveBpm().toFixed(1) + ' BPM');
    } else if (act === 'deck-loop') {
      if (dk.track) dk.toggleBeatLoop(parseFloat(btn.getAttribute('data-beats')) || 4);
    } else if (act === 'deck-loopx') {
      if (dk.roll) dk.toggleRoll(); else dk.clearLoop();
    } else if (act === 'deck-flat') {
      dk.resetEq();
      renderDeckCard(deckId);
    } else if (act === 'deck-eject') {
      dk.load(null);
      renderDeckCard(deckId);
    }
    onDeckChange();
  }

  function onRootClick(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    ensureCtx();

    var wave = t.closest('[data-dj-wave]');
    if (wave) {
      var wid = wave.getAttribute('data-dj-wave');
      var wdk = state.decks ? state.decks[wid] : null;
      if (wdk && wdk.track) {
        var rect = wave.getBoundingClientRect();
        var frac = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
        var pos = frac * wdk.duration();
        if (e.shiftKey) { wdk.setCue(pos); toast('CUE Deck ' + wid + ' diset di ' + fmtTime(pos)); }
        else { wdk.seek(pos); }
        paintWave(wid);
      }
      return;
    }

    var padEl = t.closest('[data-dj-pad]');
    if (padEl) {
      var name = padEl.getAttribute('data-dj-pad');
      if (name === 'drop') dropSequence();
      else if (name === 'tape') tapeStopAll();
      else if (name === 'reset') resetFx();
      else if (name === 'velocity') setPad('velocity', !state.fx.velocity);
      else setPad(name, !state.fx[name]);
      return;
    }

    var intBtn = t.closest('[data-dj-int]');
    if (intBtn) {
      state.remix.intensity = intBtn.getAttribute('data-dj-int') || 'normal';
      if (state.remix.playing) { if (state.remix.plan) state.remix.plan.stale = true; refreshRemixUI(); toast('Intensitas dipakai setelah remix berhenti / disusun ulang'); }
      else { refreshRemixPlan(true); }
      return;
    }

    var modeBtn = t.closest('[data-dj-mode]');
    if (modeBtn) {
      state.view = modeBtn.getAttribute('data-dj-mode') === 'remix' ? 'remix' : 'live';
      syncModeVisibility();
      if (state.view === 'remix') { if (!state.remix.plan) refreshRemixPlan(true); else refreshRemixUI(); }
      else { paintWave('A'); paintWave('B'); }
      return;
    }

    var tabBtn = t.closest('[data-dj-tab]');
    if (tabBtn) {
      picker.tab = tabBtn.getAttribute('data-dj-tab');
      var tabs = document.querySelectorAll('#djPicker [data-dj-tab]');
      for (var ti = 0; ti < tabs.length; ti++) {
        var onT = tabs[ti] === tabBtn;
        tabs[ti].classList.toggle('active', onT);
        tabs[ti].setAttribute('aria-selected', onT ? 'true' : 'false');
      }
      var panes = document.querySelectorAll('#djPicker .dj-pick-pane');
      for (var pi = 0; pi < panes.length; pi++) panes[pi].hidden = panes[pi].getAttribute('data-pane') !== picker.tab;
      return;
    }

    var addBtn = t.closest('[data-dj-add]');
    if (addBtn) {
      var pane = addBtn.closest('.dj-pick-pane');
      var list = (pane && pane.__list) || [];
      var idx = parseInt(addBtn.getAttribute('data-dj-add'), 10);
      var item = list[idx];
      if (item) {
        addTrackToPool(item);
        renderPicker();
        if (picker.tab === 'search') fillPickList('djPickSearchResults', picker.search || [], 'Tidak ada hasil.');
      }
      return;
    }

    var actEl = t.closest('[data-dj-act]');
    if (actEl) {
      var act = actEl.getAttribute('data-dj-act');
      var deckId = actEl.getAttribute('data-deck');
      if (act && act.indexOf('deck-') === 0) { handleDeckAct(act, deckId, actEl); return; }
      if (act === 'open-picker') {
        var pk = document.getElementById('djPicker');
        if (pk) { pk.hidden = false; renderPicker(); try { pk.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'nearest' }); } catch (_) {} }
        return;
      }
      if (act === 'close-picker') { var pk2 = document.getElementById('djPicker'); if (pk2) pk2.hidden = true; return; }
      if (act === 'seed-demo') {
        if (state.pool.length >= 5) { toast('Pool sudah penuh (5 lagu). Hapus salah satu dulu.'); return; }
        state.demoLoading = true; refreshPool();
        seedDemoTracks().then(function () { refreshRemixPlan(true); toast('Lagu demo dimuat'); });
        return;
      }
      if (act === 'pool-remove') {
        var ri = parseInt(actEl.getAttribute('data-idx'), 10);
        if (ri >= 0 && ri < state.pool.length) {
          var removed = state.pool.splice(ri, 1)[0];
          ['A', 'B'].forEach(function (id) {
            var dk = state.decks[id];
            if (dk && dk.track === removed) { dk.load(null); renderDeckCard(id); }
          });
          refreshPool(); refreshRemixPlan(true);
        }
        return;
      }
      if (act === 'pool-move') {
        var mi = parseInt(actEl.getAttribute('data-idx'), 10);
        var dir = parseInt(actEl.getAttribute('data-dir'), 10) || 0;
        var mj = mi + dir;
        if (mi >= 0 && mj >= 0 && mi < state.pool.length && mj < state.pool.length) {
          var tmp = state.pool[mi]; state.pool[mi] = state.pool[mj]; state.pool[mj] = tmp;
          // tukar role mengikuti posisi jika role masih default
          refreshPool(); refreshRemixPlan(true);
        }
        return;
      }
      if (act === 'pool-load') {
        var li = parseInt(actEl.getAttribute('data-idx'), 10);
        ensureCtx();
        if (state.pool[li]) loadTrackToDeck(state.pool[li], deckId === 'B' ? 'B' : 'A');
        return;
      }
      if (act === 'xf-center') {
        state.crossfader = 0.5; applyXfGains();
        var xi = document.querySelector('[data-dj-ctl="xf"]'); if (xi) xi.value = '0.5';
        return;
      }
      if (act === 'remix-rebuild') {
        if (state.remix.playing) { pauseRemix(); }
        refreshRemixPlan(true);
        toast(state.remix.plan ? 'Struktur remix disusun ulang' : 'Pool butuh minimal 2 lagu');
        return;
      }
      if (act === 'remix-play') { startRemix(); return; }
      if (act === 'remix-stop') { stopRemix(true); return; }
      if (act === 'remix-export') { exportRemix(); return; }
      return;
    }

    if (t.closest('.dj-role-select')) return;
    var card = t.closest('[data-dj-pool-idx]');
    if (card) {
      var ci = parseInt(card.getAttribute('data-dj-pool-idx'), 10);
      ensureCtx();
      poolCardClick(ci);
      return;
    }
  }

  function onRootInput(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var ctlEl = t.closest('[data-dj-ctl]');
    if (!ctlEl) return;
    var ctl = ctlEl.getAttribute('data-dj-ctl');
    var v = parseFloat(ctlEl.value);
    if (!isFinite(v)) return;
    if (ctl === 'xf') {
      state.crossfader = clamp(v, 0, 1);
      applyXfGains();
    } else if (ctl === 'master') {
      state.masterVol = clamp(v, 0, 1);
      if (actx && M) { try { M.vol.gain.setTargetAtTime(state.masterVol, actx.currentTime, 0.02); } catch (_) {} }
      var mv = document.getElementById('djMasterVal'); if (mv) mv.textContent = Math.round(state.masterVol * 100) + '%';
    } else if (ctl === 'intensity') {
      state.intensity = clamp(Math.round(v), 1, 10);
      var iv = document.getElementById('djIntensityVal'); if (iv) iv.textContent = String(state.intensity);
    } else {
      var deckId = ctlEl.getAttribute('data-deck');
      var decks = getDecks();
      if (!decks) return;
      var dk = decks[deckId];
      if (!dk) return;
      var valEl = document.querySelector('[data-val="' + ctl + '-' + deckId + '"]');
      if (ctl === 'tempo') { dk.setBaseRate(v); if (valEl) valEl.textContent = fmtTempo(dk.baseRate); updateDeckCard(deckId); }
      else if (ctl === 'filter') { dk.setFilter(v); if (valEl) valEl.textContent = fmtFilter(dk.filter); }
      else if (ctl === 'gain') { dk.setVol(v); if (valEl) valEl.textContent = fmtPct(dk.vol); }
      else if (ctl === 'eqlo' || ctl === 'eqmid' || ctl === 'eqhi') {
        var band = ctl === 'eqlo' ? 'lo' : (ctl === 'eqmid' ? 'mid' : 'hi');
        dk.setEq(band, v);
        if (valEl) valEl.textContent = fmtDb(dk.eq[band]);
      }
    }
  }

  function onRootChange(e) {
    var t = e.target;
    if (!t) return;
    if (t.id === 'djFileInput') {
      onFilesPicked(t.files);
      try { t.value = ''; } catch (_) {}
      return;
    }
    if (t.getAttribute && t.getAttribute('data-dj-role') !== null) {
      var idx = parseInt(t.getAttribute('data-dj-role'), 10);
      var entry = state.pool[idx];
      if (entry) {
        entry.role = t.value;
        refreshPool(); refreshRemixPlan(true);
        toast('Peran "' + entry.title + '": ' + entry.role);
      }
    }
  }

  function onRootSubmit(e) {
    var f = e.target;
    if (!f || f.id !== 'djPickSearchForm') return;
    e.preventDefault();
    var inp = document.getElementById('djPickSearchInput');
    var q = inp ? inp.value.trim() : '';
    if (q) searchInPicker(q);
  }

  function applyXfGains() {
    var x = clamp(state.crossfader, 0, 1);
    var ga = Math.cos(x * Math.PI / 2), gb = Math.sin(x * Math.PI / 2);
    if (state.decks.A) state.decks.A.setXf(ga);
    if (state.decks.B) state.decks.B.setXf(gb);
  }

  /* ---------------------------------------------------------------
   * Ekspor WAV
   * --------------------------------------------------------------- */
  function exportRemix() {
    if (state.remix.rendering) return;
    if (!OAC) { toast('OfflineAudioContext tidak tersedia — render WAV tidak didukung di perangkat ini'); return; }
    var plan = (state.remix.plan && !state.remix.plan.stale) ? state.remix.plan : buildPlan(state.remix.intensity);
    if (!plan) { toast('Tambahkan minimal 2 lagu di Pool dulu'); return; }
    state.remix.plan = plan;
    if (state.remix.playing) pauseRemix();
    state.remix.rendering = true;
    var btn = document.querySelector('[data-dj-act="remix-export"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Merender…'; }
    renderRemixWav(plan).then(function (res) {
      state.remix.rendering = false;
      state.remix.lastWav = { bytes: res.bytes, duration: res.duration, name: 'RushTune-Remix-' + plan.n + 'lagu-' + String(plan.baseBpm).replace('.', '_') + 'bpm-' + plan.intensity + '.wav' };
      try {
        var url = URL.createObjectURL(res.blob);
        var a = document.createElement('a'); a.href = url; a.download = state.remix.lastWav.name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 8000);
      } catch (_) {}
      toast('WAV siap: ' + fmtTime(res.duration) + ' • ' + fmtBytes(res.bytes) + ' — unduhan dimulai');
      refreshRemixUI();
    }).catch(function (err) {
      state.remix.rendering = false;
      toast('Render gagal: ' + (err && err.message ? err.message : 'error'));
    }).then(function () {
      if (btn) { btn.disabled = false; btn.innerHTML = '⤓ Render &amp; Unduh WAV'; }
    });
  }

  /* ---------------------------------------------------------------
   * Keyboard + main player hooks + viewchange
   * --------------------------------------------------------------- */
  var KEY_PADS = { q: 'jedug', w: 'jedag', e: 'velocity', r: 'drop', a: 'roll', s: 'echo', d: 'tape', f: 'reset' };

  function onKeydown(e) {
    if (!state.active) return;
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.repeat) return;
    try {
      if (document.querySelector('.modal-overlay.open, .modal-overlay.active, .modal.open, .modal.active, .ws-overlay.open')) return;
    } catch (_) {}
    var key = e.key;
    if (key === ' ' || key === 'Spacebar' || e.code === 'Space') {
      e.preventDefault(); e.stopPropagation();
      if (state.view === 'remix') {
        if (state.remix.playing) pauseRemix(); else startRemix();
      } else {
        var decks = getDecks();
        if (!decks) return;
        if (!decks.A.track) { toast('Deck A kosong — klik lagu di Pool dulu'); return; }
        ensureCtx();
        decks.A.toggle();
        if (decks.A.playing) pauseMainPlayer();
      }
      return;
    }
    var k = key.length === 1 ? key.toLowerCase() : key;
    if (KEY_PADS[k]) {
      e.preventDefault(); e.stopPropagation();
      ensureCtx();
      var name = KEY_PADS[k];
      if (name === 'drop') dropSequence();
      else if (name === 'tape') tapeStopAll();
      else if (name === 'reset') resetFx();
      else if (name === 'velocity') setPad('velocity', !state.fx.velocity);
      else setPad(name, !state.fx[name]);
      return;
    }
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      if (t && t.tagName === 'INPUT') return;
      e.preventDefault(); e.stopPropagation();
      state.crossfader = clamp(state.crossfader + (key === 'ArrowLeft' ? -0.05 : 0.05), 0, 1);
      var xi = document.querySelector('[data-dj-ctl="xf"]'); if (xi) xi.value = String(state.crossfader);
      applyXfGains();
    }
  }

  function stopAllDj() {
    ['A', 'B'].forEach(function (id) {
      var dk = state.decks[id];
      if (dk && (dk.playing || dk.tapeStopping)) dk.stop();
    });
    if (state.remix.playing) stopRemix(true);
    if (state.fx.jedug || state.fx.jedag || state.fx.echo || state.fx.roll || state.fx.velocity) resetFx();
    if (uiBuilt) { scheduleUiRefresh(); refreshRemixUI(); }
  }

  function ensureHooks() {
    try {
      var p = window.player;
      if (!p || p.__djHooked) return;
      ['play', 'resume', 'playTrack'].forEach(function (m) {
        var orig = p[m];
        if (typeof orig !== 'function') return;
        p[m] = function () {
          try {
            if (state.remix.playing || anyLiveDeckPlaying() || state.fx.dropBusy) stopAllDj();
          } catch (_) {}
          return orig.apply(this, arguments);
        };
      });
      p.__djHooked = true;
    } catch (_) {}
  }

  function onViewChange(e) {
    var v = e && e.detail && e.detail.view;
    if (v === 'dj') {
      activate();
    } else if (state.active) {
      state.active = false;
      if (!anyLiveDeckPlaying() && !state.remix.playing) stopTicker();
    }
  }

  var resizeBound = false;
  function bindResize() {
    if (resizeBound) return;
    resizeBound = true;
    window.addEventListener('resize', function () {
      if (!state.active || !uiBuilt) return;
      paintWave('A'); paintWave('B'); drawViz();
    });
  }

  function activate() {
    ensureHooks();
    if (state.active) { if (uiBuilt) { updateDeckCard('A'); updateDeckCard('B'); } return; }
    state.active = true;
    getDecks();
    buildUIOnce();
    startTicker();
    bindResize();
    if (!state._demoStarted) { state._demoStarted = true; seedDemoTracks().then(function () { if (state.active) refreshAll(); }); }
    refreshAll();
  }

  /* ---------------------------------------------------------------
   * Public API
   * --------------------------------------------------------------- */
  function deckSummary(id) {
    var dk = state.decks ? state.decks[id] : null;
    if (!dk) return null;
    var pos = (actx && dk.playing) ? dk.getPos(actx.currentTime) : dk.anchorOff;
    return {
      hasTrack: !!dk.track, title: dk.track ? dk.track.title : null, bpm: dk.track ? dk.track.bpm : 0,
      effectiveBpm: dk.track ? Math.round(dk.effectiveBpm() * 100) / 100 : 0, baseRate: dk.baseRate, fxMult: dk.fxMult,
      playing: dk.playing, pos: Math.round(pos * 100) / 100, duration: dk.duration(), loop: dk.loop, roll: dk.roll,
      loopStart: dk.loopStart, loopEnd: dk.loopEnd, cue: dk.cue, filter: dk.filter, vol: dk.vol, eq: { lo: dk.eq.lo, mid: dk.eq.mid, hi: dk.eq.hi }
    };
  }

  var api = {
    version: '1.0.0',
    open: function () { if (typeof window.switchView === 'function') window.switchView('dj'); else activate(); },
    activate: activate,
    setView: function (v) {
      state.view = v === 'remix' ? 'remix' : 'live';
      if (uiBuilt) { syncModeVisibility(); if (state.view === 'remix') refreshRemixPlan(true); }
    },
    getState: function () {
      var plan = state.remix.plan;
      return {
        view: state.view, active: state.active, demoLoading: state.demoLoading,
        poolCount: state.pool.length,
        pool: state.pool.map(function (t, i) { return { index: i, id: t.id, title: t.title, bpm: t.bpm, duration: t.duration, role: t.role || ROLES[i % ROLES.length], hasBuffer: !!t.buffer, isDemo: !!t.isDemo, loading: !!t.loading }; }),
        decks: { A: deckSummary('A'), B: deckSummary('B') },
        crossfader: state.crossfader, masterVol: state.masterVol, intensity: state.intensity,
        fx: { jedug: !!state.fx.jedug, jedag: !!state.fx.jedag, velocity: !!state.fx.velocity, roll: !!state.fx.roll, echo: !!state.fx.echo, dropBusy: !!state.fx.dropBusy },
        clock: { active: clock.active, live: clock.live, source: clock.source, bpm: clock.bpm },
        remix: {
          playing: state.remix.playing, pausedAt: state.remix.pausedAt, intensity: state.remix.intensity, rendering: !!state.remix.rendering, lastWav: state.remix.lastWav,
          plan: plan ? { baseBpm: plan.baseBpm, totalBeats: plan.totalBeats, totalSec: plan.totalSec, n: plan.n, intensity: plan.intensity, stale: !!plan.stale, events: plan.events, sections: plan.sections.map(function (s) { return { role: s.role, title: s.title, bpm: s.bpm, rate: s.rate, startBeat: s.startBeat, endBeat: s.endBeat }; }) } : null,
          pos: (plan && state.remix.playing && actx) ? Math.max(0, actx.currentTime - state.remix.startTime) : state.remix.pausedAt
        }
      };
    },
    getPool: function () { return state.pool.slice(); },
    seedDemoTracks: seedDemoTracks,
    addTrack: addTrackToPool,
    addEntry: addEntryToPool,
    loadDeck: function (deckId, idxOrId) {
      var t = null;
      if (typeof idxOrId === 'number') t = state.pool[idxOrId];
      else t = state.pool.filter(function (p) { return p.id === idxOrId; })[0];
      if (!t) return false;
      loadTrackToDeck(t, deckId === 'B' ? 'B' : 'A');
      return true;
    },
    playDeck: function (deckId) { var d = getDecks(); var dk = d && d[deckId]; if (!dk || !dk.track) return false; ensureCtx(); if (!dk.playing) { var r = dk.play(); if (r) pauseMainPlayer(); return r; } return true; },
    pauseDeck: function (deckId) { var d = getDecks(); var dk = d && d[deckId]; if (dk) dk.pause(); },
    toggleDeck: function (deckId) { var d = getDecks(); var dk = d && d[deckId]; if (!dk) return; ensureCtx(); dk.toggle(); if (dk.playing) pauseMainPlayer(); },
    stopDeck: function (deckId) { var d = getDecks(); var dk = d && d[deckId]; if (dk) dk.stop(); },
    seekDeck: function (deckId, sec) { var d = getDecks(); var dk = d && d[deckId]; if (dk) dk.seek(sec); },
    deckLoop: function (deckId, beats) { var d = getDecks(); var dk = d && d[deckId]; if (dk) dk.toggleBeatLoop(beats || 4); },
    deckClearLoop: function (deckId) { var d = getDecks(); var dk = d && d[deckId]; if (dk) dk.clearLoop(); },
    deckSetCue: function (deckId, sec) {
      var d = getDecks(); var dk = d && d[deckId];
      if (!dk) return;
      if (typeof sec === 'number') { dk.setCue(sec); return; }
      var p = (actx && dk.playing) ? dk.getPos(actx.currentTime) : dk.anchorOff;
      dk.setCue(p);
    },
    deckJumpCue: function (deckId) { var d = getDecks(); var dk = d && d[deckId]; if (dk) dk.jumpCue(); },
    deckSync: function (deckId) { var d = getDecks(); var dk = d && d[deckId]; var other = d && d[deckId === 'A' ? 'B' : 'A']; if (dk && other) dk.syncTo(other); },
    setTempo: function (deckId, rate) { var d = getDecks(); var dk = d && d[deckId]; if (dk) dk.setBaseRate(rate); },
    setFilter: function (deckId, v) { var d = getDecks(); var dk = d && d[deckId]; if (dk) dk.setFilter(v); },
    setEq: function (deckId, band, db) { var d = getDecks(); var dk = d && d[deckId]; if (dk) dk.setEq(band, db); },
    setCrossfader: function (x) {
      state.crossfader = clamp(Number(x) || 0, 0, 1);
      var xi = document.querySelector('[data-dj-ctl="xf"]'); if (xi) xi.value = String(state.crossfader);
      applyXfGains();
    },
    setPad: setPad,
    drop: dropSequence,
    tapeStop: tapeStopAll,
    resetFx: resetFx,
    buildPlan: buildPlan,
    renderRemixBuffer: renderRemixBuffer,
    renderRemixWav: renderRemixWav,
    encodeWav: encodeWav,
    renderPlanWav: function (intensity, opts) {
      var plan = buildPlan(intensity || state.remix.intensity);
      if (!plan) return Promise.reject(new Error('Butuh minimal 2 lagu di pool'));
      state.remix.intensity = plan.intensity;
      state.remix.plan = plan;
      return renderRemixWav(plan, opts);
    },
    startRemix: startRemix,
    pauseRemix: pauseRemix,
    stopRemix: stopRemix,
    exportRemix: exportRemix,
    stopAll: stopAllDj,
    detachDeck: function (deckId) { var d = state.decks[deckId]; if (d) { d.load(null); if (uiBuilt) renderDeckCard(deckId); } },
    _state: state,
    _ctx: function () { return actx; },
    _master: function () { return M; }
  };
  window.RushTuneDJ = api;
  state.apiReady = true;

  /* ---------------------------------------------------------------
   * Init
   * --------------------------------------------------------------- */
  function init() {
    window.addEventListener('rushtify:viewchange', onViewChange);
    document.addEventListener('rushtify:viewchange', onViewChange);
    window.addEventListener('keydown', onKeydown, true);
    var v = document.getElementById('view-dj');
    if (v && v.classList.contains('active')) { activate(); }
    try {
      var params = new URLSearchParams(window.location.search || '');
      if (params.get('dj') === '1') {
        setTimeout(function () { if (typeof window.switchView === 'function') window.switchView('dj'); else activate(); }, 700);
      }
    } catch (_) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
