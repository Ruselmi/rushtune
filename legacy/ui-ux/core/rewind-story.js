/* RushTune Wrapped Story engine (Metrolist/Spotify Wrapped-style)
 * Modul mandiri: memakai data asli dari window.__rtRewindStats (diisi app.js
 * di renderRewind). Tidak bergantung pada variabel internal app.js.
 * API: window.RushTuneWrappedStory = { open(stats?), close(), isOpen(), next(), prev() }
 */
(function () {
  'use strict';
  if (window.RushTuneWrappedStory) return;

  var MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  var SOUND_KEY = 'rt_wrapped_sound';
  var NS = 'http://www.w3.org/2000/svg';

  var nf = (function () {
    try { return new Intl.NumberFormat('id-ID'); } catch (e) { return null; }
  })();

  function fmtNum(n) {
    var v = Math.round(Number(n) || 0);
    return nf ? nf.format(v) : String(v);
  }
  function fmtMinutes(m) {
    var v = Math.max(0, Math.round(Number(m) || 0));
    if (v < 60) return v + ' menit';
    var h = Math.floor(v / 60);
    var r = v % 60;
    return h + ' jam' + (r ? ' ' + r + ' menit' : '');
  }
  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function reducedMotion() {
    var root = document.documentElement;
    return root.classList.contains('reduce-motion') || root.classList.contains('perf-lite') ||
      root.classList.contains('perf-potato') ||
      (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  /* ======================================================================
   * FX LAYER — kanvas partikel: bara mengambang, ledakan partikel saat ganti
   * slide, dan percikan perayaan untuk slide momen. Mati di mode hemat.
   * ==================================================================== */
  var Fx = (function () {
    var canvas = null, ctx = null, hostEl = null;
    var W = 0, H = 0, dpr = 1, raf = 0, last = 0, running = false;
    var ambient = [], parts = [];
    var pal = ['#34d399', '#0ea5e9'];
    var celebrateUntil = 0, emitAcc = 0;

    function ok() { return !reducedMotion(); }

    function attach(host) {
      if (canvas || !host) return;
      hostEl = host;
      canvas = document.createElement('canvas');
      canvas.className = 'ws-fx-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      host.appendChild(canvas);
      ctx = canvas.getContext('2d');
      resize();
      seedAmbient();
    }

    function resize() {
      if (!canvas || !hostEl) return;
      W = hostEl.clientWidth || window.innerWidth || 360;
      H = hostEl.clientHeight || window.innerHeight || 640;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function seedAmbient() {
      ambient = [];
      var n = W < 480 ? 22 : 40;
      for (var i = 0; i < n; i++) ambient.push(newAmb(Math.random() * W, Math.random() * H));
    }
    function newAmb(x, y) {
      return {
        x: x, y: y,
        vx: (Math.random() - 0.5) * 10,
        vy: -(4 + Math.random() * 16),
        r: 0.7 + Math.random() * 2.1,
        ph: Math.random() * 6.283, sp: 0.7 + Math.random() * 1.6,
        hue: Math.random() < 0.5 ? 0 : 1,
        a: 0.22 + Math.random() * 0.5
      };
    }
    function spawn(x, y, n, power, fromBottom) {
      for (var i = 0; i < n; i++) {
        var ang = fromBottom ? (-Math.PI / 2 + (Math.random() - 0.5) * 1.9) : Math.random() * 6.283;
        var sp = power * (0.32 + Math.random() * 0.95);
        var life = 0.8 + Math.random() * 1.0;
        parts.push({
          x: x, y: y,
          vx: Math.cos(ang) * sp,
          vy: Math.sin(ang) * sp,
          g: fromBottom ? 150 + Math.random() * 110 : 90 + Math.random() * 90,
          r: 1.6 + Math.random() * 3.0,
          rot: Math.random() * 6.283, vr: (Math.random() - 0.5) * 9,
          life: life, max: life,
          hue: Math.random() < 0.5 ? 0 : 1,
          rect: !fromBottom && Math.random() < 0.45
        });
      }
      if (parts.length > 360) parts.splice(0, parts.length - 360);
    }

    function frame(ts) {
      if (!running) return;
      raf = requestAnimationFrame(frame);
      if (!ctx) return;
      if (!last) last = ts;
      var dt = Math.min(0.05, (ts - last) / 1000);
      last = ts;
      ctx.clearRect(0, 0, W, H);
      var i, p, c, k;

      for (i = 0; i < ambient.length; i++) {
        p = ambient[i];
        p.ph += dt * p.sp;
        p.x += (p.vx + Math.sin(p.ph) * 8) * dt;
        p.y += p.vy * dt;
        if (p.y < -12) { p.y = H + 10; p.x = Math.random() * W; }
        if (p.x < -12) p.x = W + 10;
        if (p.x > W + 12) p.x = -10;
        var tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(p.ph * 1.7));
        ctx.globalAlpha = p.a * tw;
        ctx.fillStyle = pal[p.hue];
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, 6.283);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // perayaan slide momen: percikan naik dari tepi bawah
      if (celebrateUntil && ts < celebrateUntil) {
        emitAcc += dt;
        while (emitAcc > 0.085) {
          emitAcc -= 0.085;
          spawn(Math.random() * W, H + 8, 2, 150, true);
        }
      }

      for (i = parts.length - 1; i >= 0; i--) {
        p = parts[i];
        p.life -= dt;
        if (p.life <= 0) { parts.splice(i, 1); continue; }
        p.vy += p.g * dt;
        p.vx *= (1 - 1.1 * dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        k = p.life / p.max;
        ctx.globalAlpha = Math.max(0, Math.min(1, k * 1.5));
        ctx.fillStyle = pal[p.hue];
        if (p.rect) {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillRect(-p.r, -p.r * 1.8, p.r * 2, p.r * 3.6);
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * (0.5 + k * 0.6), 0, 6.283);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    function start() {
      if (!canvas || !ok()) return;
      running = true;
      last = 0;
      if (!raf) raf = requestAnimationFrame(frame);
    }
    function stop() {
      running = false;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (ctx) { try { ctx.clearRect(0, 0, W, H); } catch (e) {} }
      parts = [];
      celebrateUntil = 0;
    }
    return {
      attach: attach,
      resize: function () { if (canvas) resize(); },
      setPalette: function (a, b) { if (a) pal[0] = a; if (b) pal[1] = b; },
      start: start,
      stop: stop,
      burst: function (x, y, n, power) { if (running && ok()) spawn(x, y, n || 22, power || 200, false); },
      celebrate: function (ms) { if (ok()) { celebrateUntil = performance.now() + (ms || 0); emitAcc = 0; } },
      isOn: function () { return running; }
    };
  })();

  // Ulangi angka per digit dengan animasi jatuh (odometer) setelah count-up.
  function rollDigits(el, text) {
    var html = '';
    var k = 0;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (ch >= '0' && ch <= '9') {
        html += '<span class="ws-dg" style="--i:' + (k++) + '">' + ch + '</span>';
      } else {
        html += '<span class="ws-dg-sep">' + esc(ch) + '</span>';
      }
    }
    el.innerHTML = html;
    el.classList.add('ws-rolled');
  }

  /* ======================================================================
   * SOUND ENGINE — ambient pad + whoosh + chimes (WebAudio, tanpa file)
   * ==================================================================== */
  var Sound = (function () {
    var ctx = null, master = null, padBus = null, padNodes = [], noiseBuf = null;
    var chordIndex = 0, enabled = readPref(), padActive = false;

    // Progresi akor lembut (frekuensi Hz): Am, F, C, G, D, Bm, Em
    var CHORDS = [
      [110.00, 164.81, 220.00, 261.63],
      [87.31, 130.81, 174.61, 220.00],
      [130.81, 196.00, 261.63, 329.63],
      [98.00, 146.83, 196.00, 246.94],
      [146.83, 220.00, 293.66, 369.99],
      [123.47, 185.00, 246.94, 311.13],
      [164.81, 246.94, 329.63, 415.30]
    ];
    // Tangga nada pentatonik untuk chime (C5..E6)
    var SCALE = [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50, 1174.66, 1318.51];

    function readPref() {
      try { return localStorage.getItem(SOUND_KEY) !== '0'; } catch (e) { return true; }
    }
    function writePref(v) {
      try { localStorage.setItem(SOUND_KEY, v ? '1' : '0'); } catch (e) {}
    }

    function ensureCtx() {
      if (ctx) return ctx;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { ctx = null; return null; }
      master = ctx.createGain();
      master.gain.value = 0.0001;
      master.connect(ctx.destination);
      // buffer noise untuk whoosh
      try {
        var len = Math.floor(ctx.sampleRate * 0.8);
        noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        var data = noiseBuf.getChannelData(0);
        for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      } catch (e) { noiseBuf = null; }
      return ctx;
    }

    function resume() {
      var c = ensureCtx();
      if (!c) return false;
      if (c.state === 'suspended' && c.resume) { try { c.resume(); } catch (e) {} }
      return true;
    }

    function isRunning() { return !!(ctx && ctx.state === 'running'); }

    function stopPad() {
      if (!ctx) return;
      for (var i = 0; i < padNodes.length; i++) {
        try { padNodes[i].osc.stop(ctx.currentTime + 0.25); } catch (e) {}
        try { padNodes[i].osc.disconnect(); } catch (e) {}
        if (padNodes[i].g) { try { padNodes[i].g.disconnect(); } catch (e) {} }
      }
      padNodes = [];
      if (padBus) { try { padBus.disconnect(); } catch (e) {} padBus = null; }
      padActive = false;
    }

    function startPad() {
      var c = ensureCtx();
      if (!c || !master) return;
      stopPad();
      var t = c.currentTime;
      padBus = c.createGain();
      padBus.gain.setValueAtTime(0.0001, t);
      padBus.gain.exponentialRampToValueAtTime(0.085, t + 1.8);
      var lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 820;
      lp.Q.value = 0.4;
      padBus.connect(lp);
      lp.connect(master);
      var chord = CHORDS[chordIndex % CHORDS.length];
      var types = ['sine', 'triangle', 'sine', 'triangle'];
      for (var i = 0; i < chord.length; i++) {
        var osc = c.createOscillator();
        osc.type = types[i % types.length];
        osc.frequency.value = chord[i];
        osc.detune.value = (i % 2 ? 5 : -5);
        var g = c.createGain();
        g.gain.value = i === 0 ? 0.5 : 0.34 / (i * 0.45 + 0.7);
        osc.connect(g);
        g.connect(padBus);
        osc.start(t);
        padNodes.push({ osc: osc, g: g, role: i });
      }
      // LFO halus pada filter agar pad "bernapas"
      var lfo = c.createOscillator();
      lfo.frequency.value = 0.06;
      var lfoGain = c.createGain();
      lfoGain.gain.value = 320;
      lfo.connect(lfoGain);
      lfoGain.connect(lp.frequency);
      lfo.start(t);
      padNodes.push({ osc: lfo, g: null, lfo: true });
      padActive = true;
    }

    function fadeMaster(target, secs) {
      if (!ctx || !master) return;
      var t = ctx.currentTime;
      try {
        master.gain.cancelScheduledValues(t);
        master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), t);
        master.gain.exponentialRampToValueAtTime(Math.max(0.0001, target), t + secs);
      } catch (e) {}
    }

    function pluck(freq, delay, dur, gainVal, type) {
      var c = ctx;
      if (!c || c.state !== 'running' || !enabled) return;
      var t = c.currentTime + Math.max(0, delay || 0);
      try {
        var osc = c.createOscillator();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, t);
        var g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(gainVal, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(t + dur + 0.06);
        // harmonik tipis seperti lonceng
        var o2 = c.createOscillator();
        o2.type = 'sine';
        o2.frequency.setValueAtTime(freq * 2.01, t);
        var g2 = c.createGain();
        g2.gain.setValueAtTime(0.0001, t);
        g2.gain.exponentialRampToValueAtTime(gainVal * 0.28, t + 0.015);
        g2.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.7);
        o2.connect(g2);
        g2.connect(master);
        o2.start(t);
        o2.stop(t + dur * 0.75 + 0.05);
      } catch (e) {}
    }

    function whoosh(dir) {
      var c = ctx;
      if (!c || c.state !== 'running' || !noiseBuf || !enabled) return;
      var t = c.currentTime;
      try {
        var src = c.createBufferSource();
        src.buffer = noiseBuf;
        var bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 1.2;
        var f0 = dir >= 0 ? 520 : 2300;
        var f1 = dir >= 0 ? 2500 : 480;
        bp.frequency.setValueAtTime(f0, t);
        bp.frequency.exponentialRampToValueAtTime(f1, t + 0.36);
        var g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.055, t + 0.09);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
        src.connect(bp);
        bp.connect(g);
        g.connect(master);
        src.start(t);
        src.stop(t + 0.5);
      } catch (e) {}
    }

    return {
      isEnabled: function () { return enabled; },
      audible: function () { return !!(ctx && ctx.state === 'running' && padActive); },
      setEnabled: function (on) {
        enabled = !!on;
        writePref(enabled);
        if (enabled) {
          if (resume()) {
            fadeMaster(0.9, 0.35);
            if (!padActive) startPad();
          }
        } else {
          fadeMaster(0.0001, 0.3);
          setTimeout(function () { if (!enabled) stopPad(); }, 360);
        }
      },
      // Dipanggil saat story dibuka (harus dari gestur pengguna)
      start: function () {
        if (!enabled) return false;
        if (!resume()) return false;
        fadeMaster(0.9, 0.9);
        if (!padActive) startPad();
        return true;
      },
      stop: function () {
        fadeMaster(0.0001, 0.45);
        setTimeout(stopPad, 520);
      },
      // Coba lanjutkan konteks (mis. setelah await di openRushtifyWrapped)
      nudge: function () {
        if (!enabled) return;
        var c = ensureCtx();
        if (!c) return;
        if (c.state === 'suspended') {
          try { c.resume(); } catch (e) {}
        }
        if (c.state === 'running' && enabled) {
          fadeMaster(0.9, 0.5);
          if (!padActive) startPad();
        }
      },
      mood: function (index) {
        chordIndex = ((index % CHORDS.length) + CHORDS.length) % CHORDS.length;
        if (!ctx || !padNodes.length) return;
        var chord = CHORDS[chordIndex];
        var t = ctx.currentTime;
        for (var i = 0; i < padNodes.length; i++) {
          var n = padNodes[i];
          if (n.lfo) continue;
          try { n.osc.frequency.setTargetAtTime(chord[n.role % chord.length], t, 0.35); } catch (e) {}
        }
      },
      sfx: function (kind, slideIndex) {
        if (!enabled || !isRunning()) return;
        var idx = Math.abs(Number(slideIndex) || 0);
        var base = SCALE[idx % 5];
        if (kind === 'open') {
          pluck(SCALE[0], 0.05, 0.9, 0.075, 'sine');
          pluck(SCALE[2], 0.14, 0.9, 0.07, 'sine');
          pluck(SCALE[4], 0.24, 1.1, 0.075, 'sine');
          whoosh(1);
        } else if (kind === 'close') {
          pluck(SCALE[3], 0.0, 0.55, 0.06, 'sine');
          pluck(SCALE[1], 0.09, 0.7, 0.055, 'sine');
        } else if (kind === 'prev') {
          whoosh(-1);
          pluck(SCALE[(idx + 2) % SCALE.length] * 0.75, 0.02, 0.5, 0.045, 'sine');
        } else if (kind === 'next') {
          whoosh(1);
          pluck(base, 0.06, 0.7, 0.06, 'sine');
          pluck(base * 1.5, 0.13, 0.6, 0.035, 'sine');
        } else if (kind === 'moment') {
          pluck(base, 0.03, 0.8, 0.07, 'sine');
          pluck(base * 1.25, 0.11, 0.8, 0.06, 'sine');
          pluck(base * 1.5, 0.19, 0.9, 0.065, 'sine');
          pluck(base * 2, 0.28, 1.1, 0.05, 'sine');
        } else if (kind === 'tick') {
          pluck(SCALE[5], 0.0, 0.16, 0.035, 'sine');
        }
      }
    };
  })();

  /* ======================================================================
   * SLIDE BUILDER — semua angka & teks dari data Rewind asli
   * ==================================================================== */
  function thumbHtml(url, cls) {
    if (url) {
      return '<img class="' + cls + ' ws-img" src="' + esc(url) + '" alt="" loading="lazy" decoding="async">';
    }
    return '<span class="' + cls + ' ws-img ws-img-fallback" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z"/></svg></span>';
  }

  function buildSlides(s) {
    var hasData = !!(s && s.hasData && Number(s.totalPlays) > 0);
    var year = (s && s.year) || new Date().getFullYear();
    var slides = [];
    var PAL = [
      ['#34d399', '#0ea5e9'],
      ['#a78bfa', '#ec4899'],
      ['#fb923c', '#f43f5e'],
      ['#f472b6', '#8b5cf6'],
      ['#22d3ee', '#3b82f6'],
      ['#facc15', '#f97316'],
      ['#4ade80', '#14b8a6'],
      ['#818cf8', '#c084fc'],
      ['#fb7185', '#fdba74'],
      ['#2dd4bf', '#6366f1']
    ];

    function slide(id, o) {
      var pal = PAL[slides.length % PAL.length];
      slides.push({
        id: id,
        mood: slides.length,
        dur: o.dur || 6500,
        stopAtEnd: !!o.stopAtEnd,
        moment: !!o.moment,
        cover: o.cover || '',
        html: '<div class="ws-slide" data-ws-slide="' + id + '">' + o.html + '</div>',
        a: pal[0], b: pal[1]
      });
    }

    // Judul kinetik: tiap kata muncul bergiliran, kata ke-N ke atas memakai gradien.
    function words(text, gradFrom) {
      var parts = String(text || '').split(/\s+/).filter(Boolean);
      var out = '';
      for (var i = 0; i < parts.length; i++) {
        var cls = 'ws-word ws-up' + (gradFrom != null && i >= gradFrom ? ' ws-grad' : '');
        out += (i ? ' ' : '') + '<span class="' + cls + '" style="--d:' + (80 + i * 95) + 'ms">' + esc(parts[i]) + '</span>';
      }
      return out;
    }
    // Gelombang equalizer dekoratif.
    function wave(n, delay) {
      var h = '';
      for (var i = 0; i < n; i++) h += '<i style="--i:' + i + '"></i>';
      return '<div class="ws-wave ws-up" style="--d:' + (delay || 360) + 'ms" aria-hidden="true">' + h + '</div>';
    }

    var ICON_PLAY = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.52.85l10.2-6.5a1 1 0 0 0 0-1.7L9.52 4.65A1 1 0 0 0 8 5.5z"/></svg>';
    var ICON_PLAY_SM = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true" style="margin-right:4px"><path d="M8 5.5v13a1 1 0 0 0 1.52.85l10.2-6.5a1 1 0 0 0 0-1.7L9.52 4.65A1 1 0 0 0 8 5.5z"/></svg>';
    var ICON_NOTE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z"/></svg>';
    var ICON_MIC = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 17v4"/></svg>';
    var ICON_USERS = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';

    if (!hasData) {
      slide('empty', {
        dur: 0, stopAtEnd: true,
        html:
          '<div class="ws-kicker wrapped-story-kicker ws-up" style="--d:0ms">RushTune Wrapped ' + esc(year) + '</div>' +
          '<div class="ws-empty-orb ws-pop" style="--d:70ms" aria-hidden="true"></div>' +
          '<h2 class="ws-hero wrapped-story-big ws-up" style="--d:120ms">Belum ada<br>jejak putar</h2>' +
          '<p class="ws-sub wrapped-story-sub ws-up" style="--d:230ms">Putar beberapa lagu dulu, lalu buka lagi Wrapped-mu. Cerita tahun ini masih kosong.</p>' +
          '<div class="ws-chips ws-up" style="--d:340ms">' +
            '<span class="ws-chip">Tahun ' + esc(year) + '</span>' +
            '<span class="ws-chip">Data asli dari riwayat putarmu</span>' +
          '</div>' +
          '<div class="ws-cta-row ws-up" style="--d:450ms">' +
            '<button type="button" class="ws-cta" data-ws-action="summary">Lihat Ringkasan</button>' +
            '<button type="button" class="ws-cta ghost" data-ws-action="close">Tutup</button>' +
          '</div>'
      });
      return slides;
    }

    // 1) Intro — total menit + orbit berputar + angka tahun raksasa di latar
    var totalPlays = Math.round(s.totalPlays || 0);
    slide('intro', {
      dur: 6600,
      html:
        '<div class="ws-year-ghost ws-pop" style="--d:0ms" aria-hidden="true">' + esc(year) + '</div>' +
        '<div class="ws-kicker wrapped-story-kicker ws-up" style="--d:0ms">RushTune Wrapped · ' + esc(year) + '</div>' +
        '<div class="ws-intro-orbit ws-pop" style="--d:90ms" aria-hidden="true">' +
          '<span class="ws-orbit-glow"></span>' +
          '<span class="ws-orbit-ring"></span>' +
          '<span class="ws-orbit-ring ws-orbit-ring-2"></span>' +
          '<span class="ws-orbit-dot ws-orbit-dot-a"></span>' +
          '<span class="ws-orbit-dot ws-orbit-dot-b"></span>' +
          '<span class="ws-orbit-core">' + ICON_PLAY + '</span>' +
        '</div>' +
        '<h2 class="ws-hero ws-num wrapped-story-big ws-up" style="--d:170ms">' +
          '<span data-ws-count="' + Math.round(s.totalMinutes || 0) + '">0</span>' +
        '</h2>' +
        '<div class="ws-hero-unit ws-up" style="--d:270ms">menit mendengarkan</div>' +
        '<p class="ws-sub wrapped-story-sub ws-up" style="--d:350ms">Setara <strong>' + esc(fmtMinutes(s.totalMinutes)) + '</strong> musik yang menemani harimu sepanjang ' + esc(year) + '.</p>' +
        '<div class="ws-chips ws-up" style="--d:440ms">' +
          '<span class="ws-chip"><span class="ws-chip-dot"></span>' + esc(fmtNum(totalPlays)) + ' kali putar</span>' +
          '<span class="ws-chip"><span class="ws-chip-dot"></span>' + esc(fmtNum(s.uniqueArtists || 0)) + ' artis</span>' +
        '</div>' +
        '<div class="ws-hint ws-up" style="--d:580ms"><span class="ws-hint-dot"></span>Ketuk atau geser untuk lanjut</div>'
    });

    // 2) Angka utama — tiga kartu dengan ikon & mini-equalizer
    slide('numbers', {
      dur: 7000,
      html:
        '<div class="ws-kicker wrapped-story-kicker ws-up" style="--d:0ms">Tahunmu dalam angka</div>' +
        '<h2 class="ws-hero wrapped-story-big ws-hero-kinetic">' + words('Denyut musikmu', 1) + '</h2>' +
        '<div class="ws-stat-grid">' +
          '<div class="ws-stat ws-up" style="--d:250ms">' +
            '<span class="ws-stat-ico" aria-hidden="true">' + ICON_PLAY + '</span>' +
            '<div class="ws-stat-val ws-num" data-ws-count="' + totalPlays + '">0</div>' +
            '<div class="ws-stat-label">lagu diputar</div>' +
            '<div class="ws-stat-spark" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>' +
          '</div>' +
          '<div class="ws-stat ws-up" style="--d:350ms">' +
            '<span class="ws-stat-ico" aria-hidden="true">' + ICON_NOTE + '</span>' +
            '<div class="ws-stat-val ws-num" data-ws-count="' + Math.round(s.uniqueSongs || 0) + '">0</div>' +
            '<div class="ws-stat-label">lagu berbeda</div>' +
            '<div class="ws-stat-spark" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>' +
          '</div>' +
          '<div class="ws-stat ws-up" style="--d:450ms">' +
            '<span class="ws-stat-ico" aria-hidden="true">' + ICON_USERS + '</span>' +
            '<div class="ws-stat-val ws-num" data-ws-count="' + Math.round(s.uniqueArtists || 0) + '">0</div>' +
            '<div class="ws-stat-label">artis</div>' +
            '<div class="ws-stat-spark" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>' +
          '</div>' +
        '</div>' +
        '<p class="ws-sub wrapped-story-sub ws-up" style="--d:560ms">' + esc(fmtNum(s.uniqueSongs || 0)) + ' lagu dari ' + esc(fmtNum(s.uniqueArtists || 0)) + ' artis berbeda ikut mewarnai tahunmu.</p>'
    });

    // 3) Lagu teratas — piringan hitam berputar + gelombang suara + badge #1
    var tt = s.topTrack || {};
    var ttTitle = tt.title || 'Belum ada lagu';
    var ttArtist = tt.artist || 'Artis tanpa nama';
    slide('top-track', {
      dur: 7600, moment: true, cover: tt.thumbnail || '',
      html:
        '<div class="ws-kicker wrapped-story-kicker ws-up" style="--d:0ms">Lagu nomor satu tahun ini</div>' +
        '<div class="ws-cover-wrap ws-pop" style="--d:90ms">' +
          '<span class="ws-cover-glow" aria-hidden="true"></span>' +
          '<span class="ws-vinyl" aria-hidden="true"></span>' +
          '<span class="ws-cover-card">' + thumbHtml(tt.thumbnail, 'ws-cover wrapped-story-cover') +
            '<span class="ws-cover-badge">#1</span>' +
          '</span>' +
          '<span class="ws-cover-sheen" aria-hidden="true"></span>' +
        '</div>' +
        '<h2 class="ws-title ws-up" style="--d:250ms">' + esc(ttTitle) + '</h2>' +
        '<div class="ws-artist ws-up" style="--d:320ms">' + esc(ttArtist) + '</div>' +
        wave(11, 380) +
        '<div class="ws-chip ws-chip-accent ws-up" style="--d:450ms">' + ICON_PLAY_SM + 'Diputar <span class="ws-num" data-ws-count="' + Math.round(tt.plays || 0) + '">0</span> kali</div>'
    });

    // 4) Top 5 lagu — dengan meter porsi putaran
    var topTracks = Array.isArray(s.topTracks) ? s.topTracks.slice(0, 5) : [];
    if (topTracks.length) {
      var rows = '';
      var maxPlays = 1;
      for (var pi = 0; pi < topTracks.length; pi++) {
        maxPlays = Math.max(maxPlays, Number((topTracks[pi] || {}).plays) || 0);
      }
      for (var i = 0; i < topTracks.length; i++) {
        var t = topTracks[i] || {};
        var share = Math.max(0.1, Math.min(1, (Number(t.plays) || 0) / maxPlays));
        rows +=
          '<div class="wrapped-story-row ws-row' + (i === 0 ? ' ws-row-top' : '') + ' ws-up" style="--d:' + (140 + i * 85) + 'ms">' +
            '<span class="wrapped-story-rank ws-rank">' + (i + 1) + '</span>' +
            thumbHtml(t.thumbnail, 'ws-row-thumb') +
            '<span class="wrapped-story-row-text ws-row-text">' +
              '<span class="wrapped-story-row-title">' + esc(t.title || 'Lagu tanpa judul') + '</span>' +
              '<span class="wrapped-story-row-sub">' + esc(t.artist || 'Artis tanpa nama') + '</span>' +
              '<span class="ws-row-meter" aria-hidden="true"><i style="--v:' + share.toFixed(3) + ';--d:' + (360 + i * 85) + 'ms"></i></span>' +
            '</span>' +
            '<span class="ws-row-plays">' + esc(fmtNum(t.plays || 0)) + '×</span>' +
          '</div>';
      }
      slide('top-tracks', {
        dur: 8200, cover: (topTracks[0] && topTracks[0].thumbnail) || '',
        html:
          '<div class="ws-kicker wrapped-story-kicker ws-up" style="--d:0ms">5 lagu paling sering kamu putar</div>' +
          '<h2 class="ws-subhero ws-subhero-kinetic">' + words('Lagu favoritmu', 1) + '</h2>' +
          '<div class="wrapped-story-list ws-list">' + rows + '</div>'
      });
    }

    // 5) Artis teratas — ripple berdenyut + equalizer
    var ta = s.topArtist || {};
    var taName = ta.name || 'Belum ada artis';
    slide('top-artist', {
      dur: 7000, moment: true, cover: ta.thumbnail || '',
      html:
        '<div class="ws-kicker wrapped-story-kicker ws-up" style="--d:0ms">Artis yang paling menemani</div>' +
        '<div class="ws-avatar-wrap ws-pop" style="--d:90ms">' +
          '<span class="ws-ripple" aria-hidden="true"></span>' +
          '<span class="ws-ripple ws-ripple-2" aria-hidden="true"></span>' +
          '<span class="ws-avatar-ring" aria-hidden="true"></span>' +
          thumbHtml(ta.thumbnail, 'ws-avatar') +
        '</div>' +
        '<h2 class="ws-title ws-up" style="--d:240ms">' + esc(taName) + '</h2>' +
        wave(9, 310) +
        '<p class="ws-sub wrapped-story-sub ws-up" style="--d:390ms">Lagu-lagunya diputar <strong><span class="ws-num" data-ws-count="' + Math.round(s.topArtistPlays || ta.plays || 0) + '">0</span> kali</strong> tahun ini. Suaranya terasa seperti rumah kedua.</p>'
    });

    // 6) Genre — donut chart beranimasi + legenda
    var genres = Array.isArray(s.topGenres) ? s.topGenres.slice(0, 4) : [];
    if (genres.length) {
      var gColors = ['#34d399', '#38bdf8', '#a78bfa', '#fb7185'];
      var segs = '', legend = '', accPct = 0;
      for (var g = 0; g < genres.length; g++) {
        var ge = genres[g] || {};
        var pct = Math.max(0, Math.min(100, Number(ge.percent) || 0));
        var dashLen = Math.max(0.6, pct - 1.1);
        segs += '<circle class="ws-donut-seg" cx="66" cy="66" r="46" pathLength="100" stroke="' + gColors[g % gColors.length] + '" stroke-dasharray="' + dashLen.toFixed(2) + ' ' + (100 - dashLen).toFixed(2) + '" stroke-dashoffset="' + (-accPct).toFixed(2) + '" transform="rotate(-90 66 66)" style="--d:' + (160 + g * 120) + 'ms"></circle>';
        accPct += pct;
        legend +=
          '<div class="ws-legend-item ws-up" style="--d:' + (200 + g * 95) + 'ms">' +
            '<span class="ws-legend-dot" style="--c:' + gColors[g % gColors.length] + '"></span>' +
            '<span class="ws-legend-name">' + esc(ge.label || 'Lainnya') + '</span>' +
            '<span class="ws-legend-pct">' + Math.round(pct) + '%</span>' +
          '</div>';
      }
      var topGenrePct = Math.round(Number((genres[0] || {}).percent) || 0);
      slide('genres', {
        dur: 7400,
        html:
          '<div class="ws-kicker wrapped-story-kicker ws-up" style="--d:0ms">Selera musikmu</div>' +
          '<h2 class="ws-hero wrapped-story-big ws-hero-kinetic">' + words('Warna genre', 1) + '</h2>' +
          '<div class="ws-genre-row">' +
            '<div class="ws-donut ws-pop" style="--d:90ms" role="img" aria-label="Komposisi genre musik tahun ini">' +
              '<svg viewBox="0 0 132 132" class="ws-donut-svg" aria-hidden="true">' +
                '<circle class="ws-donut-track" cx="66" cy="66" r="46"></circle>' + segs +
              '</svg>' +
              '<div class="ws-donut-center">' +
                '<span class="ws-donut-val"><span data-ws-count="' + topGenrePct + '">0</span>%</span>' +
                '<span class="ws-donut-cap">' + esc(s.topGenre || (genres[0] || {}).label || 'favorit') + '</span>' +
              '</div>' +
            '</div>' +
            '<div class="ws-legend">' + legend + '</div>' +
          '</div>' +
          '<p class="ws-sub wrapped-story-sub ws-up" style="--d:560ms">Rata-rata harimu banyak diwarnai <strong>' + esc(s.topGenre || 'musik favoritmu') + '</strong>.</p>'
      });
    }

    // 7) Grafik bulanan — area chart SVG melengkung dengan puncak menyala
    var mc = Array.isArray(s.monthCounts) ? s.monthCounts.slice(0, 12) : [];
    while (mc.length < 12) mc.push(0);
    var maxM = 0, maxIdx = -1, sumM = 0;
    for (var mi = 0; mi < 12; mi++) {
      var val = Number(mc[mi]) || 0;
      sumM += val;
      if (val > maxM) { maxM = val; maxIdx = mi; }
    }
    if (maxM > 0) {
      var avgM = Math.round(sumM / 12);
      var CW = 320, CH = 132, PADL = 8, PADR = 8, PADT = 20, PADB = 6;
      var baseY = CH - PADB;
      var pts = [];
      for (var m = 0; m < 12; m++) {
        var cval = Number(mc[m]) || 0;
        pts.push({
          x: PADL + m * (CW - PADL - PADR) / 11,
          y: PADT + (1 - (maxM > 0 ? cval / maxM : 0)) * (baseY - PADT),
          v: cval
        });
      }
      var lineD = 'M' + pts[0].x.toFixed(1) + ',' + pts[0].y.toFixed(1);
      for (var li = 0; li < 11; li++) {
        var p0 = pts[li], p1 = pts[li + 1];
        var mx = ((p0.x + p1.x) / 2).toFixed(1);
        lineD += ' C' + mx + ',' + p0.y.toFixed(1) + ' ' + mx + ',' + p1.y.toFixed(1) + ' ' + p1.x.toFixed(1) + ',' + p1.y.toFixed(1);
      }
      var areaD = lineD + ' L' + pts[11].x.toFixed(1) + ',' + baseY + ' L' + pts[0].x.toFixed(1) + ',' + baseY + ' Z';
      var gridLines = '';
      for (var gl = 1; gl <= 3; gl++) {
        var gy = PADT + (baseY - PADT) * gl / 4;
        gridLines += '<line class="ws-area-grid" x1="' + PADL + '" y1="' + gy.toFixed(1) + '" x2="' + (CW - PADR) + '" y2="' + gy.toFixed(1) + '"></line>';
      }
      var dotsSvg = '';
      for (var di = 0; di < 12; di++) {
        if (pts[di].v <= 0) continue;
        var isPeak = di === maxIdx;
        dotsSvg += '<circle class="ws-area-dot' + (isPeak ? ' ws-area-peak' : '') + '" cx="' + pts[di].x.toFixed(1) + '" cy="' + pts[di].y.toFixed(1) + '" r="' + (isPeak ? 5 : 2.6) + '" style="--d:' + (520 + di * 45) + 'ms"></circle>';
      }
      var peak = pts[maxIdx];
      var peakLabelX = Math.min(CW - 30, Math.max(30, peak.x));
      var peakLabel =
        '<g class="ws-area-peak-tag ws-up" style="--d:760ms">' +
          '<rect x="' + (peakLabelX - 26).toFixed(1) + '" y="' + Math.max(1, peak.y - 21).toFixed(1) + '" width="52" height="16" rx="8"></rect>' +
          '<text x="' + peakLabelX.toFixed(1) + '" y="' + Math.max(12.5, peak.y - 9.5).toFixed(1) + '" text-anchor="middle">' + esc(fmtNum(maxM)) + '×</text>' +
        '</g>';
      var monthsHtml = '';
      for (var ml = 0; ml < 12; ml++) {
        monthsHtml += '<span class="ws-area-mlabel' + (ml === maxIdx ? ' ws-max' : '') + '">' + MONTH_SHORT[ml] + '</span>';
      }
      slide('months', {
        dur: 8000,
        html:
          '<div class="ws-kicker wrapped-story-kicker ws-up" style="--d:0ms">Grafik per bulan</div>' +
          '<h2 class="ws-subhero ws-subhero-kinetic">' + words('Irama sepanjang tahun', 2) + '</h2>' +
          '<div class="ws-chart-wrap ws-up" style="--d:90ms">' +
            '<svg class="ws-area-svg" viewBox="0 0 ' + CW + ' ' + CH + '" role="img" aria-label="Grafik jumlah lagu diputar tiap bulan">' +
              '<defs>' +
                '<linearGradient id="wsAreaFill" x1="0" y1="0" x2="0" y2="1">' +
                  '<stop offset="0%" style="stop-color:var(--ws-a);stop-opacity:.55"></stop>' +
                  '<stop offset="100%" style="stop-color:var(--ws-b);stop-opacity:.02"></stop>' +
                '</linearGradient>' +
                '<linearGradient id="wsAreaStroke" x1="0" y1="0" x2="1" y2="0">' +
                  '<stop offset="0%" style="stop-color:var(--ws-a)"></stop>' +
                  '<stop offset="100%" style="stop-color:var(--ws-b)"></stop>' +
                '</linearGradient>' +
              '</defs>' +
              gridLines +
              '<path class="ws-area-fill" d="' + areaD + '" fill="url(#wsAreaFill)"></path>' +
              '<path class="ws-area-line" d="' + lineD + '" fill="none" stroke="url(#wsAreaStroke)"></path>' +
              dotsSvg +
              '<line class="ws-area-drop" x1="' + peak.x.toFixed(1) + '" y1="' + peak.y.toFixed(1) + '" x2="' + peak.x.toFixed(1) + '" y2="' + baseY + '"></line>' +
              peakLabel +
            '</svg>' +
            '<div class="ws-area-months" aria-hidden="true">' + monthsHtml + '</div>' +
          '</div>' +
          '<p class="ws-sub wrapped-story-sub ws-up" style="--d:650ms">Puncak mendengarmu ada di bulan <strong>' + MONTH_SHORT[maxIdx] + '</strong>.</p>' +
          '<div class="ws-chips ws-up" style="--d:740ms">' +
            '<span class="ws-chip"><span class="ws-chip-dot"></span>Puncak · ' + esc(fmtNum(maxM)) + ' putaran</span>' +
            '<span class="ws-chip"><span class="ws-chip-dot"></span>Rata-rata · ' + esc(fmtNum(avgM)) + '/bulan</span>' +
          '</div>'
      });
    }

    // 8) Waktu mendengarkan — dial 24 jam dengan busur jam favorit + ikon waktu
    var band = s.hourBand || { label: 'Malam', detail: 'Waktu emas mendengarkan' };
    var hasHour = (typeof s.topHour === 'number' && s.topHour >= 0 && s.topHour <= 23);
    var hourNum = hasHour ? Math.round(s.topHour) : 21;
    var hourStr = String(hourNum).padStart(2, '0') + ':00';
    var dialR = 46;
    var circ = 2 * Math.PI * dialR;
    var arcLen = circ * (3 / 24);
    var startDeg = hourNum * 15 - 90 - 22.5;
    var dotRad = (hourNum * 15 - 90) * Math.PI / 180;
    var dotX = (60 + dialR * Math.cos(dotRad)).toFixed(1);
    var dotY = (60 + dialR * Math.sin(dotRad)).toFixed(1);
    var ticksR = 53;
    var tickGap = ((2 * Math.PI * ticksR) / 24 - 2).toFixed(2);
    var isMorning = hourNum >= 5 && hourNum < 11;
    var isDay = hourNum >= 11 && hourNum < 17;
    var isDusk = hourNum >= 17 && hourNum < 19;
    var timeIco = (isDay || isMorning)
      ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"/></svg>'
      : '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M20.2 14.6A8.4 8.4 0 0 1 9.4 3.8a.6.6 0 0 0-.8-.7A9.6 9.6 0 1 0 20.9 15.4a.6.6 0 0 0-.7-.8z"/></svg>';
    var dialSvg =
      '<svg viewBox="0 0 120 120" class="ws-dial-svg" aria-hidden="true">' +
        '<circle class="ws-dial-track" cx="60" cy="60" r="' + dialR + '"></circle>' +
        '<circle class="ws-dial-ticks" cx="60" cy="60" r="' + ticksR + '" stroke-dasharray="2 ' + tickGap + '"></circle>' +
        '<circle class="ws-dial-arc" cx="60" cy="60" r="' + dialR + '" transform="rotate(' + startDeg.toFixed(1) + ' 60 60)" style="--circ:' + circ.toFixed(2) + ';--arc:' + arcLen.toFixed(2) + '"></circle>' +
        '<circle class="ws-dial-dot" cx="' + dotX + '" cy="' + dotY + '" r="4.6"></circle>' +
      '</svg>';
    slide('time', {
      dur: 7200,
      html:
        '<div class="ws-kicker wrapped-story-kicker ws-up" style="--d:0ms">Kebiasaan mendengarmu</div>' +
        '<div class="ws-dial ws-pop" style="--d:90ms" role="img" aria-label="Jam favorit sekitar pukul ' + hourStr + '">' + dialSvg +
          '<div class="ws-dial-center">' +
            '<span class="ws-dial-ico' + (isDay || isMorning ? ' ws-dial-ico-day' : '') + '" aria-hidden="true">' + timeIco + '</span>' +
            '<span class="ws-dial-hour">' + hourStr + '</span><span class="ws-dial-cap">jam favorit</span>' +
          '</div>' +
        '</div>' +
        '<h2 class="ws-hero wrapped-story-big ws-up" style="--d:210ms">' + esc(band.label || 'Malam') + '</h2>' +
        '<p class="ws-sub wrapped-story-sub ws-up" style="--d:290ms">' + esc(band.detail || '') + '</p>' +
        '<div class="ws-chips ws-up" style="--d:380ms">' +
          (s.favoriteDay ? '<span class="ws-chip"><span class="ws-chip-dot"></span>Hari favorit · ' + esc(s.favoriteDay) + '</span>' : '') +
          (Number(s.streak) > 0 ? '<span class="ws-chip"><span class="ws-chip-dot"></span>Streak · ' + esc(fmtNum(s.streak)) + ' hari</span>' : '') +
          (hasHour ? '<span class="ws-chip"><span class="ws-chip-dot"></span>Pukul ' + hourStr + ' paling sering</span>' : '') +
        '</div>'
    });

    // 9) Arketipe — kartu gradien dengan kilau & bintang berkelip
    var arch = s.archetype || { title: 'Penjelajah Melodi', desc: 'Kamu senang menjelajahi berbagai warna musik.' };
    var badges = Array.isArray(s.badges) ? s.badges : [];
    var badgeHtml = '';
    for (var b = 0; b < Math.min(badges.length, 6); b++) {
      var bd = badges[b] || {};
      badgeHtml += '<span class="ws-chip ws-chip-badge ws-up" style="--d:' + (520 + b * 70) + 'ms">' + (bd.icon ? '<span class="ws-chip-icon">' + esc(bd.icon) + '</span>' : '') + esc(bd.label || '') + '</span>';
    }
    slide('archetype', {
      dur: 8000, moment: true,
      html:
        '<div class="ws-kicker wrapped-story-kicker ws-up" style="--d:0ms">Arketipe pendengarmu</div>' +
        '<div class="ws-arch-wrap ws-pop" style="--d:110ms">' +
          '<span class="ws-arch-aura" aria-hidden="true"></span>' +
          '<div class="ws-arch-card">' +
            '<span class="ws-arch-star ws-arch-star-a" aria-hidden="true">✦</span>' +
            '<span class="ws-arch-star ws-arch-star-b" aria-hidden="true">✦</span>' +
            '<span class="ws-arch-star ws-arch-star-c" aria-hidden="true">✦</span>' +
            '<span class="ws-arch-shine" aria-hidden="true"></span>' +
            '<span class="ws-arch-tag">Persona Musikmu</span>' +
            '<h2 class="ws-hero ws-archetype wrapped-story-big">' + esc(arch.title || 'Penjelajah Melodi') + '</h2>' +
            '<p class="ws-sub wrapped-story-sub">' + esc(arch.desc || '') + '</p>' +
          '</div>' +
        '</div>' +
        '<div class="ws-chips">' + badgeHtml + '</div>'
    });

    // 10) Penutup — poster tahunan: statistik ringkas, kutipan, konfeti, CTA
    var ext = window.RushTuneWrappedStoryExtras;
    var extraCtas =
      (ext && typeof ext.createPlaylist === 'function' ? '<button type="button" class="ws-cta ghost" data-ws-action="playlist">Buat Playlist</button>' : '') +
      (ext && typeof ext.copySummary === 'function' ? '<button type="button" class="ws-cta ghost" data-ws-action="copy">Salin Ringkasan</button>' : '');
    slide('closing', {
      dur: 0, stopAtEnd: true,
      html:
        '<div class="ws-confetti" aria-hidden="true"></div>' +
        '<div class="ws-year-big ws-pop" style="--d:0ms" aria-hidden="true">' + esc(year) + '</div>' +
        '<div class="ws-poster ws-up" style="--d:120ms">' +
          '<div class="ws-poster-top">' +
            '<span class="ws-poster-badge">RushTune Wrapped ' + esc(year) + '</span>' +
            '<span class="ws-poster-spark" aria-hidden="true">✦</span>' +
          '</div>' +
          '<div class="ws-poster-stats">' +
            '<div class="ws-poster-stat"><strong class="ws-num">' + esc(fmtNum(s.totalMinutes || 0)) + '</strong><span>menit</span></div>' +
            '<div class="ws-poster-stat"><strong class="ws-num">' + esc(fmtNum(s.totalPlays || 0)) + '</strong><span>putaran</span></div>' +
            '<div class="ws-poster-stat"><strong class="ws-num">' + esc(fmtNum(s.uniqueArtists || 0)) + '</strong><span>artis</span></div>' +
            '<div class="ws-poster-stat"><strong class="ws-num">' + esc(fmtNum(s.uniqueSongs || 0)) + '</strong><span>lagu</span></div>' +
          '</div>' +
          '<span class="ws-poster-divider" aria-hidden="true"></span>' +
          '<p class="ws-quote">' + esc(s.quote || 'Musik adalah tempat pulang yang tidak pernah tutup.') + '</p>' +
        '</div>' +
        '<div class="ws-cta-row ws-up" style="--d:500ms">' +
          '<button type="button" class="ws-cta" data-ws-action="summary">Lihat Ringkasan Lengkap</button>' +
          extraCtas +
          '<button type="button" class="ws-cta ghost" data-ws-action="replay">Putar Ulang</button>' +
        '</div>'
    });

    return slides;
  }

  /* ======================================================================
   * ENGINE UI + PROGRESS + INPUT
   * ==================================================================== */
  var root, contentEl, barsEl, btnMute, tapPrev, tapNext, backdropEl;
  var slides = [], idx = 0, opened = false;
  var rafId = 0, lastTs = 0, elapsed = 0, paused = false, finishedPause = false;
  var holdTimer = 0, holding = false, suppressClick = false;
  var switching = false, animHandles = [];
  var lastFocus = null, prevBodyOverflow = '', prevHtmlOverflow = '';
  var gestureAttached = false;
  var bound = false;

  function els() {
    root = document.getElementById('wrappedStoryOverlay');
    contentEl = document.getElementById('wrappedStoryContent');
    barsEl = document.getElementById('wrappedStoryBars');
    btnMute = document.getElementById('btnStoryMute');
    tapPrev = document.getElementById('storyTapPrev');
    tapNext = document.getElementById('storyTapNext');
    return !!(root && contentEl && barsEl);
  }

  function updateMuteLabel() {
    if (!btnMute) return;
    var supported = !!(window.AudioContext || window.webkitAudioContext);
    btnMute.textContent = !supported ? 'Suara: N/A' : (Sound.isEnabled() ? 'Suara: Hidup' : 'Suara: Mati');
    btnMute.setAttribute('aria-pressed', Sound.isEnabled() ? 'true' : 'false');
    btnMute.classList.toggle('ws-muted', !Sound.isEnabled());
  }

  function setBackdrop() {
    if (!root) return;
    if (!backdropEl) {
      backdropEl = document.createElement('div');
      backdropEl.className = 'ws-backdrop';
      backdropEl.setAttribute('aria-hidden', 'true');
      backdropEl.innerHTML =
        '<span class="ws-cover-backdrop"></span>' +
        '<span class="ws-orb ws-orb-a"></span><span class="ws-orb ws-orb-b"></span><span class="ws-orb ws-orb-c"></span>' +
        '<span class="ws-grain"></span><span class="ws-vignette"></span>';
      root.insertBefore(backdropEl, root.firstChild);
      if (!reducedMotion()) Fx.attach(backdropEl);
    }
    var a = slides[idx] ? slides[idx].a : '#34d399';
    var b = slides[idx] ? slides[idx].b : '#0ea5e9';
    root.style.setProperty('--ws-a', a);
    root.style.setProperty('--ws-b', b);
    Fx.setPalette(a, b);
    var cov = backdropEl.querySelector('.ws-cover-backdrop');
    if (cov) {
      var coverUrl = slides[idx] && slides[idx].cover;
      if (coverUrl) {
        cov.style.backgroundImage = 'url("' + String(coverUrl).replace(/"/g, '\\"') + '")';
        cov.classList.add('show');
      } else {
        cov.classList.remove('show');
      }
    }
  }

  function buildBars() {
    if (!barsEl) return;
    var out = '';
    for (var i = 0; i < slides.length; i++) {
      out += '<div class="wrapped-story-bar ws-bar"><span></span></div>';
    }
    barsEl.innerHTML = out;
    barsEl.classList.toggle('ws-single', slides.length <= 1);
  }

  function paintBars() {
    if (!barsEl) return;
    var bars = barsEl.children;
    for (var i = 0; i < bars.length; i++) {
      var bar = bars[i];
      var span = bar.firstElementChild;
      var active = i === idx;
      var done = i < idx || (i === idx && (finishedPause || elapsed >= (slides[idx] ? slides[idx].dur : 0)));
      bar.classList.toggle('active', active && !done && !finishedPause);
      bar.classList.toggle('done', done);
      if (span) {
        var p;
        if (done) p = 1;
        else if (active) p = currentProgress();
        else p = 0;
        span.style.transform = 'scaleX(' + p.toFixed(4) + ')';
      }
    }
  }

  function currentProgress() {
    var d = slides[idx] ? slides[idx].dur : 0;
    if (!d) return 1;
    return Math.max(0, Math.min(1, elapsed / d));
  }

  /* ---------- animasi angka (count-up) ---------- */
  function cancelAnims() {
    for (var i = 0; i < animHandles.length; i++) {
      try { cancelAnimationFrame(animHandles[i]); } catch (e) {}
    }
    animHandles = [];
  }

  function runCountUps(scope) {
    var nodes = scope.querySelectorAll('[data-ws-count]');
    var reduced = reducedMotion();
    for (var i = 0; i < nodes.length; i++) {
      (function (el) {
        var target = Number(el.getAttribute('data-ws-count')) || 0;
        if (reduced || target === 0) { el.textContent = fmtNum(target); return; }
        var dur = 1150;
        var start = performance.now();
        var step = function (now) {
          var t = Math.min(1, (now - start) / dur);
          var eased = 1 - Math.pow(1 - t, 3);
          el.textContent = fmtNum(target * eased);
          if (t < 1) {
            var id = requestAnimationFrame(step);
            animHandles.push(id);
          } else {
            var fin = fmtNum(target);
            el.textContent = fin;
            if (!reducedMotion()) rollDigits(el, fin);
          }
        };
        animHandles.push(requestAnimationFrame(step));
      })(nodes[i]);
    }
    // fallback gambar rusak
    var imgs = scope.querySelectorAll('img.ws-img');
    for (var k = 0; k < imgs.length; k++) {
      (function (img) {
        img.addEventListener('error', function () {
          img.classList.add('ws-img-fallback');
          img.removeAttribute('src');
        });
      })(imgs[k]);
    }
  }

  /* ---------- dekorasi tambahan per slide (konfeti, dll) ---------- */
  function decorateSlide(node, slideId) {
    if (!node) return;
    if (slideId === 'closing') {
      var box = node.querySelector('.ws-confetti');
      if (box && box.childElementCount === 0) {
        var colors = ['#34d399', '#0ea5e9', '#f59e0b', '#ec4899', '#8b5cf6', '#f43f5e', '#fde047', '#22d3ee'];
        var html = '';
        for (var i = 0; i < 26; i++) {
          var left = (Math.random() * 100).toFixed(1);
          var dx = Math.round((Math.random() - 0.5) * 160);
          var dur = (2.6 + Math.random() * 2.6).toFixed(2);
          var delay = (Math.random() * 2.2).toFixed(2);
          var rot = Math.round(Math.random() * 720 + 360);
          var w = (5 + Math.random() * 5).toFixed(1);
          var h = (8 + Math.random() * 8).toFixed(1);
          var br = Math.random() > 0.65 ? '50%' : '2px';
          var c = colors[i % colors.length];
          html += '<i style="--x:' + left + '%;--dx:' + dx + 'px;--dur:' + dur + 's;--delay:' + delay + 's;--r:' + rot + 'deg;--w:' + w + 'px;--h:' + h + 'px;--br:' + br + ';--c:' + c + '"></i>';
        }
        box.innerHTML = html;
      }
    }
  }

  /* ---------- render slide ---------- */
  function renderSlide(instant) {
    if (!contentEl) return;
    var slide = slides[idx];
    if (!slide) return;
    contentEl.innerHTML = slide.html;
    var node = contentEl.firstElementChild;
    if (node) {
      decorateSlide(node, slide.id);
      if (instant || reducedMotion()) {
        var ups = node.querySelectorAll('.ws-up, .ws-pop, .ws-confetti i, .ws-orbit-dot, .ws-orbit-core, .ws-orbit-ring, .ws-orbit-glow, .ws-vinyl, .ws-cover-card, .ws-ripple, .ws-avatar-ring, .ws-wave i, .ws-stat-spark i, .ws-bar-shimmer, .ws-arch-shine, .ws-arch-star, .ws-arch-aura, .ws-dial-arc, .ws-dial-dot, .ws-donut-seg, .ws-area-line, .ws-area-fill, .ws-area-dot, .ws-area-peak-tag, .ws-area-drop, .ws-hint-dot, .ws-year-ghost');
        for (var i = 0; i < ups.length; i++) ups[i].style.animation = 'none';
      }
      runCountUps(node);
    }
    setBackdrop();
    if (reducedMotion()) {
      var bars = contentEl.querySelectorAll('.ws-bar-fill, .ws-mfill');
      for (var j = 0; j < bars.length; j++) bars[j].style.animation = 'none';
    }
    paintBars();
  }

  /* ---------- efek kanvas saat pindah slide ---------- */
  function slideFx(slide, opts) {
    if (!slide || reducedMotion() || (opts && opts.instant)) return;
    try {
      var w = root.clientWidth || window.innerWidth;
      var h = root.clientHeight || window.innerHeight;
      Fx.burst(w * (0.28 + Math.random() * 0.44), h * (0.3 + Math.random() * 0.2), 26, 250);
      if (slide.id === 'closing') Fx.celebrate(6500);
      else if (slide.moment) Fx.celebrate(1500);
    } catch (e) {}
  }

  function goTo(nextIndex, dir, opts) {
    opts = opts || {};
    if (!slides.length || switching) return;
    nextIndex = Math.max(0, Math.min(slides.length - 1, nextIndex));
    if (!opts.force && nextIndex === idx && !opts.replay) return;
    var oldEl = contentEl ? contentEl.firstElementChild : null;
    var reduced = reducedMotion();
    var swapped = false;
    var swapTimer = 0;
    var doSwap = function () {
      if (swapped) return;
      swapped = true;
      clearTimeout(swapTimer);
      switching = false;
      cancelAnims();
      idx = nextIndex;
      elapsed = 0;
      finishedPause = false;
      paused = false;
      lastTs = 0;
      renderSlide(!!opts.instant);
      // Animasi masuk slide baru: geser + blur, hanya saat tidak reduced/instant.
      var firstEl = contentEl ? contentEl.firstElementChild : null;
      if (firstEl && !opts.instant && !reducedMotion() && !opts.noEnter) {
        firstEl.style.setProperty('--enter-x', (dir < 0 ? -76 : 76) + 'px');
        firstEl.style.setProperty('--enter-y', dir < 0 ? '10px' : '-6px');
        firstEl.style.setProperty('--enter-rot', (dir < 0 ? 12 : -12) + 'deg');
        firstEl.classList.add('ws-enter');
      }
      var slide = slides[idx];
      slideFx(slide, opts);
      Sound.mood(slide ? slide.mood : 0);
      if (!opts.silent) {
        var kind = slide && slide.moment ? 'moment' : (dir < 0 ? 'prev' : 'next');
        if (opts.replay) kind = 'open';
        Sound.sfx(kind, slide ? slide.mood : 0);
      }
      paintBars();
      // Lanjutkan loop progress: penting saat transisi dipicu auto-advance
      // (tick sebelumnya sudah berhenti) maupun navigasi manual.
      if (opened && !paused && !finishedPause && slide && slide.dur > 0 && !rafId) schedule();
    };
    if (oldEl && !reduced && !opts.instant) {
      switching = true;
      var outX = dir < 0 ? 76 : -76;
      var outRot = dir < 0 ? 12 : -12;
      var anim;
      try {
        anim = oldEl.animate([
          { opacity: 1, transform: 'translate3d(0,0,0) rotateY(0deg) scale(1)', filter: 'blur(0px)' },
          { opacity: 0, transform: 'translate3d(' + outX + 'px,0,0) rotateY(' + outRot + 'deg) scale(.88)', filter: 'blur(14px)' }
        ], { duration: 240, easing: 'cubic-bezier(.4,0,.9,.6)', fill: 'forwards' });
      } catch (e) { anim = null; }
      if (anim) {
        anim.onfinish = doSwap;
        anim.oncancel = doSwap;
        // Fallback: di tab background / frame throttled onfinish bisa tertunda;
        // jangan sampai transisi menggantung dan navigasi terkunci.
        swapTimer = setTimeout(doSwap, 330);
      } else {
        doSwap();
      }
    } else {
      doSwap();
    }
  }

  function next() { if (idx < slides.length - 1) goTo(idx + 1, 1); }
  function prev() { if (idx > 0) goTo(idx - 1, -1); }

  /* ---------- progress loop ---------- */
  function tick(ts) {
    rafId = 0;
    if (!opened) return;
    var slide = slides[idx];
    if (!slide) return;
    if (!lastTs) lastTs = ts;
    var dt = ts - lastTs;
    lastTs = ts;
    if (dt > 250) dt = 250; // tab kembali dari background: jangan loncat
    if (!paused && !finishedPause && slide.dur > 0) {
      elapsed += dt;
      if (elapsed >= slide.dur) {
        elapsed = slide.dur;
        if (slide.stopAtEnd) {
          finishedPause = true;
        } else if (idx < slides.length - 1) {
          paintBars();
          goTo(idx + 1, 1, { silent: false });
          schedule();
          return;
        } else {
          finishedPause = true;
        }
      }
    }
    paintBars();
    if (!finishedPause && slide.dur > 0) schedule();
  }

  function schedule() {
    if (!rafId && opened) rafId = requestAnimationFrame(tick);
  }
  function stopRaf() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }

  function setPaused(v) {
    if (paused === v) return;
    paused = v;
    lastTs = 0;
    if (root) root.classList.toggle('ws-paused', !!v);
    if (!paused) schedule();
  }

  /* ---------- gesture: tap, hold, swipe ---------- */
  function isInteractive(target) {
    return !!(target && target.closest && target.closest('button, a, input, select, textarea, [data-ws-action]'));
  }

  function onStagePointerDown(e) {
    if (!opened) return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    var startX = e.clientX, startY = e.clientY, startT = Date.now();
    var moved = false, swiped = false, holdTriggered = false;
    var interactive = isInteractive(e.target);
    suppressClick = false;
    clearTimeout(holdTimer);
    if (!interactive) {
      holdTimer = setTimeout(function () {
        if (moved || swiped) return;
        holdTriggered = true;
        holding = true;
        setPaused(true);
      }, 240);
    }
    function onMove(ev) {
      var dx = ev.clientX - startX, dy = ev.clientY - startY;
      if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
        moved = true;
        clearTimeout(holdTimer);
        if (holdTriggered) { holdTriggered = false; holding = false; setPaused(false); }
      }
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 56 && !swiped && !interactive) {
        swiped = true;
        suppressClick = true;
        setPaused(false);
        if (dx < 0) next(); else prev();
      }
    }
    function onUp() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      clearTimeout(holdTimer);
      if (holdTriggered || holding) {
        holding = false;
        suppressClick = true;
        setPaused(false);
        setTimeout(function () { suppressClick = false; }, 60);
      } else if (moved && !swiped && !interactive) {
        // geser kecil tanpa pindah slide: jangan dianggap tap
        suppressClick = true;
        setTimeout(function () { suppressClick = false; }, 60);
      }
    }
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('pointercancel', onUp, { passive: true });
  }

  function onTapNext(e) {
    if (suppressClick) { e.preventDefault(); e.stopPropagation(); return; }
    if (finishedPause) return;
    next();
  }
  function onTapPrev(e) {
    if (suppressClick) { e.preventDefault(); e.stopPropagation(); return; }
    prev();
  }

  function onKey(e) {
    if (!opened) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); if (finishedPause && e.key === ' ') return; next(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
    else if (e.key === 'm' || e.key === 'M') { toggleMute(); }
  }

  function onVisibility() {
    if (!opened) return;
    if (document.hidden) { lastTs = 0; stopRaf(); }
    else if (!paused && !finishedPause) { lastTs = 0; schedule(); }
  }

  function onContentClick(e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-ws-action]') : null;
    if (!btn) return;
    var action = btn.getAttribute('data-ws-action');
    if (action === 'summary') {
      close(true);
      if (typeof window.openRushtifyWrapped === 'function') window.openRushtifyWrapped(false);
    } else if (action === 'close') {
      close();
    } else if (action === 'replay') {
      goTo(0, -1, { force: true, replay: true });
    } else if (action === 'playlist') {
      var api = window.RushTuneWrappedStory;
      if (api && typeof api.createPlaylist === 'function') api.createPlaylist();
    } else if (action === 'copy') {
      var api2 = window.RushTuneWrappedStory;
      if (api2 && typeof api2.copySummary === 'function') api2.copySummary();
    }
  }

  function toggleMute() {
    var now = !Sound.isEnabled();
    Sound.setEnabled(now);
    updateMuteLabel();
    if (now) {
      Sound.nudge();
      Sound.sfx('tick', idx);
    }
  }

  /* ---------- resume audio setelah await (butuh gestur) ---------- */
  function attachResumeGesture() {
    if (gestureAttached) return;
    gestureAttached = true;
    var handler = function () {
      if (!opened) { detachResumeGesture(); return; }
      Sound.nudge();
      detachResumeGesture();
    };
    window.addEventListener('pointerdown', handler, { passive: true });
    window.addEventListener('keydown', handler);
    function detachResumeGesture() {
      gestureAttached = false;
      window.removeEventListener('pointerdown', handler);
      window.removeEventListener('keydown', handler);
    }
    // simpan untuk dibersihkan saat close
    root._wsDetachResume = detachResumeGesture;
  }

  function bindOnce() {
    if (bound || !els()) return;
    bound = true;
    if (tapNext) tapNext.addEventListener('click', onTapNext);
    if (tapPrev) tapPrev.addEventListener('click', onTapPrev);
    var btnClose = document.getElementById('btnStoryClose');
    if (btnClose) btnClose.addEventListener('click', function (e) { e.stopPropagation(); close(); });
    if (btnMute) btnMute.addEventListener('click', function (e) { e.stopPropagation(); toggleMute(); });
    var stage = root.querySelector('.wrapped-story-stage');
    if (stage) stage.addEventListener('pointerdown', onStagePointerDown, { passive: true });
    if (contentEl) contentEl.addEventListener('click', onContentClick);
    document.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('resize', function () { Fx.resize(); });
    if (root && !root.querySelector('.ws-pause-chip')) {
      var chip = document.createElement('div');
      chip.className = 'ws-pause-chip';
      chip.setAttribute('aria-hidden', 'true');
      chip.innerHTML = '<span class="ws-pause-bars"><i></i><i></i></span>Dijeda';
      root.appendChild(chip);
    }
    updateMuteLabel();
  }

  /* ---------- buka / tutup ---------- */
  function open(statsArg) {
    if (!els()) return;
    bindOnce();
    mergeExtras();
    var stats = statsArg || window.__rtRewindStats || null;
    if (!stats || typeof stats !== 'object') {
      stats = { year: new Date().getFullYear(), hasData: false, totalPlays: 0 };
    }
    slides = buildSlides(stats);
    idx = 0; elapsed = 0; finishedPause = false; paused = false; lastTs = 0; switching = false;
    cancelAnims();
    lastFocus = document.activeElement;
    prevBodyOverflow = document.body.style.overflow;
    prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    document.body.classList.add('ws-open');
    root.classList.add('open');
    opened = true;
    buildBars();
    setBackdrop();
    renderSlide(false);
    updateMuteLabel();

    // suara: start langsung (masih dalam gestur klik). Jika konteks audio
    // masih suspended (mis. open dipanggil setelah await), pasang listener
    // gestur sekali agar suara menyala di sentuhan/ketukan berikutnya.
    Sound.start();
    if (Sound.isEnabled()) {
      setTimeout(function () {
        if (opened && Sound.isEnabled() && !Sound.audible()) attachResumeGesture();
      }, 160);
    }
    Sound.mood(slides[0] ? slides[0].mood : 0);
    Sound.sfx('open', 0);
    if (!reducedMotion()) { Fx.resize(); Fx.start(); Fx.burst((root.clientWidth || window.innerWidth) * 0.5, (root.clientHeight || window.innerHeight) * 0.36, 34, 290); }

    stopRaf();
    lastTs = 0;
    if (slides[idx] && slides[idx].dur > 0) schedule(); else paintBars();
    try { root.focus({ preventScroll: true }); } catch (e) {}
  }

  function close(silent) {
    if (!opened || !root) return;
    opened = false;
    stopRaf();
    clearTimeout(holdTimer);
    holding = false; paused = false; switching = false;
    if (!silent) Sound.sfx('close', idx);
    Sound.stop();
    Fx.stop();
    root.classList.remove('open', 'ws-paused');
    document.body.classList.remove('ws-open');
    document.body.style.overflow = prevBodyOverflow || '';
    document.documentElement.style.overflow = prevHtmlOverflow || '';
    if (typeof root._wsDetachResume === 'function') { try { root._wsDetachResume(); } catch (e) {} }
    cancelAnims();
    contentEl.innerHTML = '';
    if (lastFocus && typeof lastFocus.focus === 'function') {
      try { lastFocus.focus({ preventScroll: true }); } catch (e) {}
    }
    lastFocus = null;
  }

  var api = {
    open: open,
    close: close,
    isOpen: function () { return opened; },
    next: next,
    prev: prev
  };
  // Fitur pendamping dari bridge updater.js (putar lagu, playlist, salin ringkasan)
  function mergeExtras() {
    var ext = window.RushTuneWrappedStoryExtras;
    if (!ext) return;
    for (var k in ext) {
      if (Object.prototype.hasOwnProperty.call(ext, k) && typeof ext[k] === 'function' && !api[k]) {
        api[k] = ext[k];
      }
    }
  }
  mergeExtras();
  window.RushTuneWrappedStory = api;

  // Inisialisasi ringan saat DOM siap (jika overlay ada)
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { if (els()) { bindOnce(); updateMuteLabel(); } }, { once: true });
  } else if (els()) {
    bindOnce(); updateMuteLabel();
  }
})();
