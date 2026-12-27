/* ============================================================================
 * RUSHTIFY ONBOARDING WIZARD (selera musik awal)
 * ----------------------------------------------------------------------------
 * Wizard 4 langkah: nama -> genre -> musisi -> daftar lagu untukmu.
 * - Overlay sendiri (#rushtifyOnboarding) di luar .pro-modal, z-index 6985
 *   (di bawah modal login 7000, toast 7500, dan app lock 100000).
 * - Data disimpan di localStorage:
 *     rushtify_taste_profile_v1 : { name, genres[], artists[], skipped, doneAt }
 *     rushtify_taste_tracks_v1  : { savedAt, tracks[] }
 * - Hanya memakai endpoint engine yang sudah ada:
 *     /api/search?q=...&filter=songs | filter=artists
 * - API publik: window.RushtifyOnboarding
 *     open(), close(), getTaste(), getTasteTracks(), ensureTasteTracks(),
 *     getArtistNames(), getGenreLabels(), hasTasteOrSkipped(),
 *     needsOnboarding(), saveTaste()
 * ========================================================================== */
(function () {
  'use strict';

  var PROFILE_KEY = 'rushtify_taste_profile_v1';
  var TRACKS_KEY = 'rushtify_taste_tracks_v1';
  var LEGACY_FLAG = 'rushtify_onboarded';
  var CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 hari
  var MAX_GENRE_FETCH = 4;
  var MAX_ARTIST_FETCH = 6;
  var MAX_TRACKS = 60;
  var MAX_SHOWN = 40;
  var FETCH_WORKERS = 3;
  var TOTAL_STEPS = 4;

  /* ---------- Daftar genre (kurasi statis, q dipakai untuk /api/search) ---- */
  var GENRES = [
    { label: 'Pop Indonesia', q: 'pop indonesia hits', dot: '#22c55e', artists: ['Tulus', 'Rizky Febian', 'Mahalini', 'Nadin Amizah', 'Juicy Luicy', 'Pamungkas', 'Dewa 19', 'Sheila On 7'] },
    { label: 'Dangdut / Koplo', q: 'dangdut koplo', dot: '#f59e0b', artists: ['Denny Caknan', 'Guyon Waton', 'Happy Asmara', 'NDX A.K.A', 'Lesti', 'Via Vallen', 'Nella Kharisma', 'Siti Badriah'] },
    { label: 'Pop Barat', q: 'top pop hits', dot: '#3b82f6', artists: ['Taylor Swift', 'Ed Sheeran', 'Billie Eilish', 'Bruno Mars', 'Adele', 'The Weeknd', 'Ariana Grande', 'Coldplay'] },
    { label: 'Rock / Metal', q: 'rock metal hits', dot: '#ef4444', artists: ['Linkin Park', 'Nirvana', 'Queen', 'Metallica', 'Green Day', 'Bring Me The Horizon', 'Slipknot', 'Guns N Roses'] },
    { label: 'Indie', q: 'indie songs', dot: '#a78bfa', artists: ['Arctic Monkeys', 'The 1975', 'Hindia', 'Feast', 'LANY', 'Cigarettes After Sex', 'Reality Club', 'Ardhito Pramono'] },
    { label: 'Hip-Hop / R&B', q: 'hip hop r&b hits', dot: '#f97316', artists: ['Drake', 'Kendrick Lamar', 'SZA', 'Frank Ocean', 'Rich Brian', 'NIKI', 'J. Cole', 'Post Malone'] },
    { label: 'K-Pop', q: 'kpop hits', dot: '#ec4899', artists: ['BTS', 'BLACKPINK', 'NewJeans', 'TWICE', 'Stray Kids', 'IVE', 'aespa', 'SEVENTEEN'] },
    { label: 'J-Pop / Anime', q: 'jpop anime songs', dot: '#f472b6', artists: ['YOASOBI', 'Kenshi Yonezu', 'Official HIGE DANdism', 'LiSA', 'Aimer', 'Eve', 'Ado', 'RADWIMPS'] },
    { label: 'Jazz', q: 'jazz classics', dot: '#d97706', artists: ['Frank Sinatra', 'Louis Armstrong', 'Ella Fitzgerald', 'Miles Davis', 'Norah Jones', 'Chet Baker', 'Bill Evans', 'Diana Krall'] },
    { label: 'Akustik', q: 'acoustic songs', dot: '#84cc16', artists: ['Ed Sheeran', 'James Arthur', 'Passenger', 'Shawn Mendes', 'Jason Mraz', 'John Mayer', 'Ardhito Pramono', 'Nadin Amizah'] },
    { label: 'EDM / Elektronik', q: 'edm dance hits', dot: '#06b6d4', artists: ['Avicii', 'Martin Garrix', 'Calvin Harris', 'Alan Walker', 'David Guetta', 'Zedd', 'Marshmello', 'The Chainsmokers'] },
    { label: 'Reggae', q: 'reggae songs', dot: '#16a34a', artists: ['Bob Marley', 'UB40', 'Shaggy', 'Toots and The Maytals', 'Inner Circle', 'Steel Pulse', 'Tony Q Rastafara', 'Dhyo Haw'] },
    { label: 'Klasik / Instrumental', q: 'classical music', dot: '#94a3b8', artists: ['Beethoven', 'Mozart', 'Chopin', 'Bach', 'Vivaldi', 'Debussy', 'Tchaikovsky', 'Ludovico Einaudi'] },
    { label: 'Religi', q: 'lagu religi', dot: '#14b8a6', artists: ['Opick', 'Raihan', 'Sabyan', 'Maher Zain', 'Mishary Rashid Alafasy', 'Ustadz Jefri Al Buchori', 'Sulis', 'Nissa Sabyan'] },
    { label: 'Campursari / Daerah', q: 'campursari', dot: '#eab308', artists: ['Didi Kempot', 'Dory Harsa', 'Sagita', 'Cak Diqin', 'Manthous', 'Soimah', 'Gildcoustic', 'Nella Kharisma'] },
    { label: 'OST / Soundtrack', q: 'ost film', dot: '#6366f1', artists: ['Hans Zimmer', 'John Williams', 'Danny Elfman', 'Michael Giacchino', 'Ludwig Goransson', 'Ramin Djawadi', 'Alexandre Desplat', 'Ennio Morricone'] }
  ];

  // Saran musisi umum bila pengguna belum memilih genre dan belum punya riwayat.
  var DEFAULT_ARTISTS = [
    'Tulus', 'Rizky Febian', 'Mahalini', 'Nadin Amizah', 'Pamungkas', 'Juicy Luicy',
    'Denny Caknan', 'Happy Asmara', 'Taylor Swift', 'Ed Sheeran', 'Billie Eilish', 'Bruno Mars',
    'Coldplay', 'Linkin Park', 'The Weeknd', 'SZA', 'BTS', 'BLACKPINK', 'YOASOBI', 'Hindia'
  ];

  /* ------------------------------ Util kecil ------------------------------ */
  function readJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var val = JSON.parse(raw);
      return val == null ? fallback : val;
    } catch (_) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (_) { return false; }
  }

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function safeThumb(url) {
    var s = String(url || '').trim();
    return /^(https?:)?\/\//i.test(s) || s.indexOf('data:image/') === 0 ? s : '';
  }

  function toast(msg) {
    try {
      if (typeof window.showToast === 'function') { window.showToast(msg); return; }
    } catch (_) {}
    try { console.log('[Rushtify] ' + msg); } catch (_) {}
  }

  function normalizeTrack(t) {
    if (!t || !t.id || !t.title) return null;
    return {
      id: String(t.id),
      title: String(t.title).trim(),
      artist: String(t.artist || '').trim() || 'Tanpa artis',
      thumbnail: String(t.thumbnail || ''),
      duration: t.duration || ''
    };
  }

  function primaryArtist(artist) {
    return String(artist || '').split(/\s*(?:,|;|&|\bfeat\.?\b|\bft\.?\b)\s*/i)[0].trim();
  }

  // Pilih lagu dengan komposisi artis seimbang: maks `maxPerArtist` per artis di
  // putaran pertama, lalu longgarkan sedikit sampai `limit` terpenuhi.
  function diversify(tracks, limit, maxPerArtist) {
    var picked = [];
    var ids = new Set();
    var perArtist = new Map();
    var cap = maxPerArtist;
    function pass(strict) {
      for (var i = 0; i < tracks.length && picked.length < limit; i++) {
        var t = tracks[i];
        if (!t || !t.id || ids.has(t.id)) continue;
        var key = primaryArtist(t.artist).toLowerCase();
        var n = perArtist.get(key) || 0;
        if (strict ? n >= cap : n >= cap + 2) continue;
        ids.add(t.id);
        perArtist.set(key, n + 1);
        picked.push(t);
      }
    }
    pass(true);
    if (picked.length < limit) pass(false);
    return picked;
  }

  /* --------------------------- Profil & cache ---------------------------- */
  function sanitizeProfile(p) {
    if (!p || typeof p !== 'object') return null;
    var strList = function (arr) {
      var out = [], seen = new Set();
      (Array.isArray(arr) ? arr : []).forEach(function (v) {
        var s = String(v == null ? '' : v).trim();
        var k = s.toLowerCase();
        if (!s || seen.has(k)) return;
        seen.add(k); out.push(s);
      });
      return out;
    };
    return {
      name: String(p.name || '').trim().slice(0, 40),
      genres: strList(p.genres),
      artists: strList(p.artists).slice(0, 30),
      skipped: !!p.skipped,
      doneAt: Number(p.doneAt) || 0
    };
  }

  function getTaste() {
    return sanitizeProfile(readJSON(PROFILE_KEY, null));
  }

  function hasTasteOrSkipped() {
    var p = getTaste();
    return !!(p && (p.skipped || p.genres.length > 0 || p.artists.length > 0 || p.doneAt > 0));
  }

  function needsOnboarding() {
    return !hasTasteOrSkipped();
  }

  function getTasteTracks() {
    var raw = readJSON(TRACKS_KEY, null);
    var list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.tracks) ? raw.tracks : []);
    var savedAt = raw && !Array.isArray(raw) ? Number(raw.savedAt) || 0 : 0;
    if (savedAt && Date.now() - savedAt > CACHE_TTL_MS) return [];
    return list.map(normalizeTrack).filter(Boolean);
  }

  function setTasteTracks(tracks) {
    writeJSON(TRACKS_KEY, { savedAt: Date.now(), tracks: (tracks || []).slice(0, MAX_TRACKS) });
  }

  function saveTaste(profile, tracks) {
    var clean = sanitizeProfile(profile) || { name: '', genres: [], artists: [], skipped: true, doneAt: Date.now() };
    clean.skipped = !(clean.genres.length > 0 || clean.artists.length > 0);
    clean.doneAt = Date.now();
    writeJSON(PROFILE_KEY, clean);
    if (tracks && tracks.length) setTasteTracks(tracks);
    try { localStorage.setItem(LEGACY_FLAG, '1'); } catch (_) {}
    try { document.dispatchEvent(new CustomEvent('rushtify:taste-updated', { detail: clean })); } catch (_) {}
    return clean;
  }

  function genreByLabel(label) {
    var key = String(label || '').toLowerCase();
    for (var i = 0; i < GENRES.length; i++) if (GENRES[i].label.toLowerCase() === key) return GENRES[i];
    return null;
  }

  /* --------------------- Ambil lagu dari engine (paralel) ----------------- */
  function fetchTasteTracks(genreLabels, artistNames, onBatch) {
    var jobs = [];
    (genreLabels || []).slice(0, MAX_GENRE_FETCH).forEach(function (label) {
      var g = genreByLabel(label);
      if (g) jobs.push({ kind: 'genre', q: g.q, label: g.label });
    });
    (artistNames || []).slice(0, MAX_ARTIST_FETCH).forEach(function (name) {
      jobs.push({ kind: 'artist', q: name, label: name });
    });
    if (!jobs.length) return Promise.resolve({ tracks: [], failed: 0 });

    var sources = jobs.map(function () { return []; });
    var done = 0, failed = 0;

    function merge() {
      var out = [], seen = new Set();
      var maxLen = 0;
      sources.forEach(function (arr) { if (arr.length > maxLen) maxLen = arr.length; });
      for (var r = 0; r < maxLen; r++) {
        for (var s = 0; s < sources.length; s++) {
          var t = sources[s][r];
          if (t && !seen.has(t.id)) { seen.add(t.id); out.push(t); }
        }
      }
      return diversify(out, MAX_TRACKS, 2);
    }

    function report(job, ok) {
      done++;
      if (!ok) failed++;
      try {
        if (onBatch) onBatch(merge(), { done: done, total: jobs.length, ok: ok, job: job, failed: failed });
      } catch (_) {}
    }

    var queue = jobs.map(function (job, idx) { return { job: job, idx: idx }; });
    function worker() {
      if (!queue.length) return Promise.resolve();
      var item = queue.shift();
      var url = '/api/search?q=' + encodeURIComponent(item.job.q) + '&filter=songs';
      return fetch(url, { cache: 'no-store' })
        .then(function (res) { return res.ok ? res.json() : null; })
        .then(function (data) {
          var list = (data && (data.tracks || data.results)) || [];
          sources[item.idx] = list.map(normalizeTrack).filter(Boolean);
          report(item.job, sources[item.idx].length > 0);
        })
        .catch(function () { report(item.job, false); })
        .then(worker);
    }

    var lanes = [];
    for (var i = 0; i < Math.min(FETCH_WORKERS, jobs.length); i++) lanes.push(worker());
    return Promise.all(lanes).then(function () {
      return { tracks: merge(), failed: failed };
    });
  }

  var tasteRefresh = null;
  function ensureTasteTracks(force) {
    var profile = getTaste();
    var cached = getTasteTracks();
    if (!profile || profile.skipped || !(profile.genres.length || profile.artists.length)) return Promise.resolve(cached);
    if (!force && cached.length > 0) return Promise.resolve(cached);
    if (tasteRefresh) return tasteRefresh;
    tasteRefresh = fetchTasteTracks(profile.genres, profile.artists, null)
      .then(function (r) {
        tasteRefresh = null;
        if (r.tracks.length > 0) { setTasteTracks(r.tracks); return r.tracks; }
        return cached;
      })
      .catch(function () { tasteRefresh = null; return cached; });
    return tasteRefresh;
  }

  /* ============================== UI WIZARD ============================== */
  var overlay = null;
  var els = {};
  var state = {
    step: 1,
    name: '',
    genres: [],       // urutan pilihan
    artists: [],      // urutan pilihan
    tracks: [],
    pool: [],
    fetchInfo: null,
    fetchToken: 0,
    fetchingDone: false,
    finishing: false,
    artistSuggest: [],
    artistResults: [],
    artistSearchSeq: 0,
    artistSearchTimer: null,
    autoOpened: false,
    lastFocus: null
  };

  function buildOverlay() {
    if (overlay && document.body.contains(overlay)) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'rushtifyOnboarding';
    overlay.className = 'onb-overlay';
    overlay.hidden = true;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'onbTitle');
    var dots = '';
    for (var d = 0; d < TOTAL_STEPS; d++) dots += '<span></span>';
    overlay.innerHTML = ''
      + '<div class="onb-panel" role="document">'
      + '  <header class="onb-head">'
      + '    <div class="onb-brand">'
      + '      <span class="onb-logo" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg></span>'
      + '      <div><div class="onb-brand-name">Rushtify</div><div class="onb-brand-sub" id="onbStepLabel">Langkah 1 dari ' + TOTAL_STEPS + '</div></div>'
      + '    </div>'
      + '    <div class="onb-dots" id="onbDots" aria-hidden="true">' + dots + '</div>'
      + '    <button type="button" class="onb-close" id="onbClose" aria-label="Tutup wizard selera musik" title="Tutup">&times;</button>'
      + '  </header>'
      + '  <div class="onb-body" id="onbBody"></div>'
      + '  <footer class="onb-foot" id="onbFoot"></footer>'
      + '</div>';
    document.body.appendChild(overlay);
    els = {
      body: overlay.querySelector('#onbBody'),
      foot: overlay.querySelector('#onbFoot'),
      stepLabel: overlay.querySelector('#onbStepLabel'),
      dots: overlay.querySelector('#onbDots'),
      close: overlay.querySelector('#onbClose')
    };
    els.close.addEventListener('click', handleCloseClick);
    overlay.addEventListener('keydown', onOverlayKeydown);
    return overlay;
  }

  function handleCloseClick() {
    // Wizard otomatis (pertama kali) yang ditutup paksa dihitung "lewati" supaya
    // tidak muncul terus-menerus; wizard yang dibuka manual hanya ditutup.
    if (state.autoOpened && needsOnboarding()) {
      saveTaste({ name: currentName(), genres: [], artists: [], skipped: true }, []);
      state.autoOpened = false;
      close();
      toast('Bisa atur selera musik kapan saja dari Pengaturan');
      return;
    }
    close();
  }

  function onOverlayKeydown(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      handleCloseClick();
      return;
    }
    if (e.key !== 'Tab') return;
    var focusables = overlay.querySelectorAll('button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])');
    if (!focusables.length) return;
    var first = focusables[0], last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function currentName() {
    var inp = overlay && overlay.querySelector('#inputOnboardingName');
    return String((inp ? inp.value : state.name) || '').trim().slice(0, 40);
  }

  function updateChrome() {
    if (!els.stepLabel) return;
    els.stepLabel.textContent = 'Langkah ' + state.step + ' dari ' + TOTAL_STEPS;
    var dots = els.dots ? els.dots.querySelectorAll('span') : [];
    for (var i = 0; i < dots.length; i++) {
      dots[i].className = i < state.step - 1 ? 'done' : (i === state.step - 1 ? 'active' : '');
    }
  }

  function focusFirst(selector) {
    setTimeout(function () {
      try {
        var el = overlay.querySelector(selector);
        if (el) el.focus({ preventScroll: true });
      } catch (_) {}
    }, 60);
  }

  /* ------------------------------- Step 1 -------------------------------- */
  function renderStep1() {
    var asmName = '';
    try { asmName = localStorage.getItem('rushtify_account_name') || ''; } catch (_) {}
    var val = state.name || asmName || '';
    state.step = 1;
    els.body.innerHTML = ''
      + '<div class="onb-step onb-step-1">'
      + '  <div class="onb-hero" aria-hidden="true">'
      + '    <div class="onb-hero-ring r1"></div><div class="onb-hero-ring r2"></div>'
      + '    <div class="onb-hero-note n1">&#9834;</div><div class="onb-hero-note n2">&#9835;</div><div class="onb-hero-note n3">&#9833;</div>'
      + '  </div>'
      + '  <h1 class="onb-title" id="onbTitle">Halo! Siapa nama panggilanmu?</h1>'
      + '  <p class="onb-desc">Kami pakai nama ini untuk menyapamu di beranda. Setelah ini kamu pilih genre dan musisi favorit, lalu kami siapkan daftar lagu untukmu.</p>'
      + '  <label class="onb-label" for="inputOnboardingName">Nama panggilan</label>'
      + '  <input type="text" id="inputOnboardingName" class="onb-input" placeholder="Contoh: Rusel" maxlength="40" autocomplete="off" spellcheck="false" value="' + esc(val) + '">'
      + '  <div class="onb-connect">'
      + '    <button type="button" id="btnOnboardGoogle" class="onb-btn onb-btn-ghost"><span class="onb-gdot" aria-hidden="true"></span>Hubungkan Google / YT Music</button>'
      + '    <button type="button" id="btnOnboardSpotify" class="onb-btn onb-btn-ghost"><span class="onb-sdot" aria-hidden="true"></span>Hubungkan Spotify</button>'
      + '  </div>'
      + '  <p class="onb-hint">Opsional — akun juga bisa dihubungkan nanti dari Pengaturan.</p>'
      + '</div>';
    els.foot.innerHTML = '<span class="onb-foot-note">Bisa diubah kapan saja</span>'
      + '<button type="button" class="onb-btn onb-btn-primary" id="onbNext">Lanjut: Pilih Genre' + arrowSvg() + '</button>';

    var inp = overlay.querySelector('#inputOnboardingName');
    var google = overlay.querySelector('#btnOnboardGoogle');
    var spotify = overlay.querySelector('#btnOnboardSpotify');
    if (google) google.addEventListener('click', function () {
      state.name = currentName();
      var b = document.getElementById('btnYtWebViewLogin');
      if (b) b.click();
    });
    if (spotify) spotify.addEventListener('click', function () {
      state.name = currentName();
      var t = document.getElementById('btnTriggerSpotifyOAuth');
      if (t) t.click();
    });
    if (inp) inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); goNext(); }
    });
    overlay.querySelector('#onbNext').addEventListener('click', goNext);
    updateChrome();
    focusFirst('#inputOnboardingName');
  }

  /* ------------------------------- Step 2 -------------------------------- */
  function renderStep2() {
    state.step = 2;
    var selected = new Set(state.genres.map(function (g) { return g.toLowerCase(); }));
    els.body.innerHTML = ''
      + '<div class="onb-step onb-step-2">'
      + '  <h1 class="onb-title" id="onbTitle">Genre apa yang sering kamu dengarkan?</h1>'
      + '  <p class="onb-desc">Pilih satu atau lebih genre favoritmu. Kami akan menyiapkan daftar lagu dari genre yang kamu pilih.</p>'
      + '  <div class="onb-search-wrap"><input type="text" id="onbGenreFilter" class="onb-input onb-input-sm" placeholder="Cari genre..." autocomplete="off" spellcheck="false" aria-label="Cari genre"></div>'
      + '  <div class="onb-chips onb-genre-grid" id="onbGenreChips" role="group" aria-label="Pilihan genre">'
      + GENRES.map(function (g) {
          var on = selected.has(g.label.toLowerCase());
          return '<button type="button" class="onb-chip onb-genre-chip' + (on ? ' is-on' : '') + '" data-genre="' + esc(g.label) + '" aria-pressed="' + (on ? 'true' : 'false') + '" style="--dot:' + g.dot + '">'
            + '<span class="onb-dot" aria-hidden="true"></span><span>' + esc(g.label) + '</span><span class="onb-check" aria-hidden="true">' + checkSvg() + '</span></button>';
        }).join('')
      + '  </div>'
      + '  <div class="onb-empty" id="onbGenreEmpty" hidden>Tidak ada genre yang cocok. Coba kata lain atau lewati dulu.</div>'
      + '  <div class="onb-count" id="onbGenreCount" aria-live="polite"></div>'
      + '</div>';
    els.foot.innerHTML = '<button type="button" class="onb-btn onb-btn-ghost" id="onbSkip">Lewati</button>'
      + '<div class="onb-foot-right"><button type="button" class="onb-btn onb-btn-quick" id="onbBack">' + backSvg() + 'Kembali</button>'
      + '<button type="button" class="onb-btn onb-btn-primary" id="onbNext">Lanjut: Pilih Musisi' + arrowSvg() + '</button></div>';

    var filter = overlay.querySelector('#onbGenreFilter');
    var chips = overlay.querySelector('#onbGenreChips');
    var count = overlay.querySelector('#onbGenreCount');
    var empty = overlay.querySelector('#onbGenreEmpty');

    function refreshCount() {
      var n = state.genres.length;
      count.textContent = n === 0 ? 'Belum ada genre dipilih — pilih minimal satu atau tekan Lewati.' : (n + ' genre dipilih');
      count.className = 'onb-count' + (n ? ' has' : '');
    }

    filter.addEventListener('input', function () {
      var q = String(filter.value || '').trim().toLowerCase();
      var visible = 0;
      var all = chips.querySelectorAll('.onb-genre-chip');
      for (var i = 0; i < all.length; i++) {
        var btn = all[i];
        var label = String(btn.getAttribute('data-genre') || '').toLowerCase();
        var show = !q || label.indexOf(q) !== -1;
        btn.hidden = !show;
        if (show) visible++;
      }
      if (empty) empty.hidden = visible > 0;
    });
    chips.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('.onb-genre-chip') : null;
      if (!btn) return;
      var label = btn.getAttribute('data-genre');
      var k = label.toLowerCase();
      var idx = -1;
      for (var i = 0; i < state.genres.length; i++) if (state.genres[i].toLowerCase() === k) { idx = i; break; }
      if (idx >= 0) { state.genres.splice(idx, 1); btn.classList.remove('is-on'); btn.setAttribute('aria-pressed', 'false'); }
      else { state.genres.push(label); btn.classList.add('is-on'); btn.setAttribute('aria-pressed', 'true'); }
      refreshCount();
    });
    overlay.querySelector('#onbBack').addEventListener('click', function () { state.name = currentName(); goTo(1); });
    overlay.querySelector('#onbNext').addEventListener('click', function () {
      if (state.genres.length === 0) { toast('Pilih minimal satu genre, atau tekan Lewati'); return; }
      goTo(3);
    });
    overlay.querySelector('#onbSkip').addEventListener('click', function () {
      state.genres = [];
      goTo(3);
    });
    refreshCount();
    updateChrome();
  }

  /* ------------------------------- Step 3 -------------------------------- */
  function buildArtistSuggestions() {
    var out = [], seen = new Set();
    function add(name) {
      var s = String(name || '').trim();
      if (!s) return;
      var k = s.toLowerCase();
      if (seen.has(k)) return;
      seen.add(k); out.push(s);
    }
    // 1) Kurasi musisi dari genre terpilih (bergiliran antar genre agar beragam).
    var lists = [];
    state.genres.forEach(function (label) { var g = genreByLabel(label); if (g && g.artists.length) lists.push(g.artists); });
    var round = 0, maxLen = 0;
    lists.forEach(function (a) { if (a.length > maxLen) maxLen = a.length; });
    while (round < maxLen) {
      lists.forEach(function (a) { if (round < a.length) add(a[round]); });
      round++;
    }
    // 2) Musisi dari favorit & riwayat nyata pengguna (bila ada).
    try {
      var p = window.player;
      if (p) {
        var raw = [];
        (p.favorites || []).forEach(function (t) { if (t && t.artist) raw.push(t.artist); });
        (p.history || []).slice(0, 30).forEach(function (t) { if (t && t.artist) raw.push(t.artist); });
        raw.forEach(function (a) {
          String(a).split(/\s*(?:,|;|&|\bfeat\.?\b|\bft\.?\b)\s*/i).forEach(function (n) { add(n); });
        });
      }
    } catch (_) {}
    // 3) Bila masih kosong, saran umum.
    if (out.length === 0) DEFAULT_ARTISTS.forEach(add);
    return out.slice(0, 30);
  }

  function renderArtistChips() {
    if (!overlay) return;
    var pickedBox = overlay.querySelector('#onbArtistPicked');
    var suggBox = overlay.querySelector('#onbArtistSuggest');
    var resBox = overlay.querySelector('#onbArtistResults');
    var resHead = overlay.querySelector('#onbArtistResultHead');
    var pickedCount = overlay.querySelector('#onbArtistPickedCount');
    if (!pickedBox || !suggBox || !resBox) return;
    var pickedKeys = new Set(state.artists.map(function (a) { return a.toLowerCase(); }));

    pickedBox.innerHTML = state.artists.length === 0
      ? '<span class="onb-picked-empty">Belum ada musisi dipilih.</span>'
      : state.artists.map(function (name) {
          return '<button type="button" class="onb-chip onb-picked-chip" data-remove-artist="' + esc(name) + '" aria-label="Hapus ' + esc(name) + '"><span>' + esc(name) + '</span><span class="onb-x" aria-hidden="true">&times;</span></button>';
        }).join('');

    var chipHtml = function (name) {
      var on = pickedKeys.has(name.toLowerCase());
      return '<button type="button" class="onb-chip onb-artist-chip' + (on ? ' is-on' : '') + '" data-artist="' + esc(name) + '" aria-pressed="' + (on ? 'true' : 'false') + '"><span>' + esc(name) + '</span><span class="onb-check" aria-hidden="true">' + checkSvg() + '</span></button>';
    };
    suggBox.innerHTML = state.artistSuggest.map(chipHtml).join('');
    if (resHead) resHead.hidden = state.artistResults.length === 0;
    resBox.innerHTML = state.artistResults.map(chipHtml).join('');
    if (pickedCount) pickedCount.textContent = state.artists.length ? '(' + state.artists.length + ')' : '';
  }

  function toggleArtist(name) {
    var s = String(name || '').trim();
    if (!s) return;
    var k = s.toLowerCase();
    var idx = -1;
    for (var i = 0; i < state.artists.length; i++) if (state.artists[i].toLowerCase() === k) { idx = i; break; }
    if (idx >= 0) state.artists.splice(idx, 1);
    else {
      if (state.artists.length >= 30) { toast('Maksimal 30 musisi'); return; }
      state.artists.push(s);
    }
    renderArtistChips();
  }

  function onStep3Click(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var rm = t.closest('[data-remove-artist]');
    if (rm) { toggleArtist(rm.getAttribute('data-remove-artist')); return; }
    var chip = t.closest('.onb-artist-chip');
    if (chip) toggleArtist(chip.getAttribute('data-artist'));
  }

  function runArtistSearch(q) {
    var status = overlay && overlay.querySelector('#onbArtistSearchStatus');
    var seq = ++state.artistSearchSeq;
    fetch('/api/search?q=' + encodeURIComponent(q) + '&filter=artists', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (seq !== state.artistSearchSeq || state.step !== 3) return;
        var list = (data && (data.results || data.tracks)) || [];
        var out = [], seen = new Set();
        list.forEach(function (r) {
          var name = String((r && (r.title || r.artist)) || '').trim();
          if (!name) return;
          var k = name.toLowerCase();
          if (seen.has(k)) return;
          seen.add(k); out.push(name);
        });
        state.artistResults = out.slice(0, 18);
        if (status) status.textContent = state.artistResults.length ? (state.artistResults.length + ' musisi ditemukan') : 'Musisi tidak ditemukan — coba kata kunci lain.';
        renderArtistChips();
      })
      .catch(function () {
        if (seq !== state.artistSearchSeq || state.step !== 3) return;
        state.artistResults = [];
        if (status) status.textContent = 'Pencarian gagal — periksa koneksi lalu coba lagi.';
        renderArtistChips();
      });
  }

  function renderStep3() {
    state.step = 3;
    state.artistSuggest = buildArtistSuggestions();
    state.artistResults = [];
    state.artistSearchSeq++;
    els.body.innerHTML = ''
      + '<div class="onb-step onb-step-3">'
      + '  <h1 class="onb-title" id="onbTitle">Musisi siapa yang sering kamu dengar?</h1>'
      + '  <p class="onb-desc">Pilih dari saran di bawah — sesuai genre pilihanmu dan riwayat mendengarmu — atau cari nama musisi lain.</p>'
      + '  <div class="onb-search-wrap onb-search-artist">'
      + '    <input type="text" id="onbArtistSearch" class="onb-input onb-input-sm" placeholder="Cari musisi... (mis. Tulus, Taylor Swift)" autocomplete="off" spellcheck="false" aria-label="Cari musisi">'
      + '    <span class="onb-search-status" id="onbArtistSearchStatus" aria-live="polite"></span>'
      + '  </div>'
      + '  <div class="onb-subhead">Musisi pilihanmu <span class="onb-subhead-count" id="onbArtistPickedCount"></span></div>'
      + '  <div class="onb-chips onb-picked" id="onbArtistPicked"></div>'
      + '  <div class="onb-subhead" id="onbArtistResultHead" hidden>Hasil pencarian</div>'
      + '  <div class="onb-chips" id="onbArtistResults"></div>'
      + '  <div class="onb-subhead">Saran untukmu</div>'
      + '  <div class="onb-chips" id="onbArtistSuggest"></div>'
      + '</div>';
    els.foot.innerHTML = '<button type="button" class="onb-btn onb-btn-ghost" id="onbSkip">Lewati</button>'
      + '<div class="onb-foot-right"><button type="button" class="onb-btn onb-btn-quick" id="onbBack">' + backSvg() + 'Kembali</button>'
      + '<button type="button" class="onb-btn onb-btn-primary" id="onbNext">Lanjut: Lihat Lagu' + arrowSvg() + '</button></div>';

    var search = overlay.querySelector('#onbArtistSearch');
    var status = overlay.querySelector('#onbArtistSearchStatus');
    renderArtistChips();

    els.body.onclick = onStep3Click;
    search.addEventListener('input', function () {
      clearTimeout(state.artistSearchTimer);
      var q = search.value.trim();
      if (q.length < 2) {
        state.artistSearchSeq++;
        state.artistResults = [];
        if (status) status.textContent = '';
        renderArtistChips();
        return;
      }
      if (status) status.textContent = 'Mencari...';
      state.artistSearchTimer = setTimeout(function () { runArtistSearch(q); }, 420);
    });
    overlay.querySelector('#onbBack').addEventListener('click', function () { clearTimeout(state.artistSearchTimer); state.artistSearchSeq++; goTo(2); });
    overlay.querySelector('#onbNext').addEventListener('click', function () { clearTimeout(state.artistSearchTimer); state.artistSearchSeq++; goTo(4); });
    overlay.querySelector('#onbSkip').addEventListener('click', function () { clearTimeout(state.artistSearchTimer); state.artistSearchSeq++; state.artists = []; goTo(4); });
    updateChrome();
  }

  /* ------------------------------- Step 4 -------------------------------- */
  function renderStep4() {
    state.step = 4;
    var hasChoice = state.genres.length > 0 || state.artists.length > 0;
    state.tracks = [];
    state.pool = [];
    state.fetchInfo = null;
    state.fetchingDone = false;
    var token = ++state.fetchToken;

    els.body.innerHTML = ''
      + '<div class="onb-step onb-step-4">'
      + '  <h1 class="onb-title" id="onbTitle">Lagu untukmu</h1>'
      + '  <p class="onb-desc" id="onbTracksDesc"></p>'
      + '  <div class="onb-fetchbar" id="onbFetchBar" ' + (hasChoice ? '' : 'hidden') + '><span id="onbFetchFill"></span></div>'
      + '  <div class="onb-tracks" id="onbTrackList" aria-live="polite"></div>'
      + '</div>';
    els.foot.innerHTML = '<button type="button" class="onb-btn onb-btn-quick" id="onbBack">' + backSvg() + 'Kembali</button>'
      + '<div class="onb-foot-right">'
      + '  <button type="button" class="onb-btn onb-btn-ghost" id="onbSave">' + (hasChoice ? 'Simpan ke Beranda' : 'Lewati &amp; Mulai') + '</button>'
      + (hasChoice ? '<button type="button" class="onb-btn onb-btn-primary" id="onbPlayAll" disabled>' + playSvg() + 'Putar Semua</button>' : '')
      + '</div>';

    var desc = overlay.querySelector('#onbTracksDesc');
    var trackList = overlay.querySelector('#onbTrackList');
    overlay.querySelector('#onbBack').addEventListener('click', function () { state.fetchToken++; goTo(3); });
    overlay.querySelector('#onbSave').addEventListener('click', function () { finish(hasChoice ? 'save' : 'skip'); });
    var playAll = overlay.querySelector('#onbPlayAll');
    if (playAll) playAll.addEventListener('click', function () { if (state.tracks.length) finish('play'); });
    trackList.addEventListener('click', function (e) {
      var row = e.target && e.target.closest ? e.target.closest('.onb-track') : null;
      if (!row) return;
      var idx = parseInt(row.getAttribute('data-idx'), 10);
      if (!isNaN(idx) && state.tracks[idx]) finish('play-one', idx);
    });

    if (!hasChoice) {
      desc.textContent = 'Belum ada genre atau musisi yang dipilih. Kamu bisa kembali untuk memilih, atau lewati dulu dan atur selera musik kapan saja dari Pengaturan.';
      trackList.innerHTML = '<div class="onb-state"><div class="onb-state-icon" aria-hidden="true">' + musicSvg() + '</div><strong>Belum ada pilihan</strong><span>Pilih minimal satu genre atau musisi agar kami bisa menyiapkan daftar lagu khusus untukmu.</span></div>';
      updateChrome();
      return;
    }

    desc.textContent = 'Menyiapkan lagu dari genre & musisi pilihanmu...';
    var skel = '';
    for (var s = 0; s < 6; s++) skel += '<div class="onb-track onb-track-skel" aria-hidden="true"><div class="onb-skel onb-skel-thumb"></div><div class="onb-skel-lines"><div class="onb-skel onb-skel-line w70"></div><div class="onb-skel onb-skel-line w40"></div></div></div>';
    trackList.innerHTML = skel;
    updateChrome();

    var totalJobs = Math.min(state.genres.length, MAX_GENRE_FETCH) + Math.min(state.artists.length, MAX_ARTIST_FETCH);
    fetchTasteTracks(state.genres, state.artists, function (tracks, info) {
      if (token !== state.fetchToken || state.step !== 4) return;
      state.fetchInfo = info;
      paintStep4Tracks(tracks, info, totalJobs, false);
    }).then(function (r) {
      if (token !== state.fetchToken || state.step !== 4) return;
      state.fetchingDone = true;
      paintStep4Tracks(r.tracks, { done: totalJobs, total: totalJobs, failed: r.failed }, totalJobs, true);
    });
  }

  function paintStep4Tracks(tracks, info, totalJobs, done) {
    if (!overlay) return;
    var list = overlay.querySelector('#onbTrackList');
    var desc = overlay.querySelector('#onbTracksDesc');
    var fill = overlay.querySelector('#onbFetchFill');
    var bar = overlay.querySelector('#onbFetchBar');
    var playAll = overlay.querySelector('#onbPlayAll');
    if (!list) return;
    var total = (info && info.total) || totalJobs || 1;
    var finished = (info && info.done) || 0;
    var pct = Math.max(0, Math.min(100, Math.round((finished / total) * 100)));
    if (fill) fill.style.width = pct + '%';
    if (bar && done) bar.classList.add('is-done');
    state.pool = tracks.slice();
    state.tracks = tracks.slice(0, MAX_SHOWN);
    if (playAll) playAll.disabled = state.tracks.length === 0;

    if (done && tracks.length === 0) {
      if (desc) desc.textContent = 'Tidak bisa memuat lagu saat ini. Periksa koneksi internet lalu coba lagi.';
      list.innerHTML = '<div class="onb-state"><div class="onb-state-icon" aria-hidden="true">' + musicSvg() + '</div><strong>Katalog belum merespons</strong><span>Engine tidak mengembalikan lagu untuk pilihanmu. Coba lagi, atau kembali dan ubah pilihan.</span><button type="button" class="onb-btn onb-btn-ghost" id="onbRetry">' + refreshSvg() + 'Coba Lagi</button></div>';
      var retry = list.querySelector('#onbRetry');
      if (retry) retry.addEventListener('click', function () { renderStep4(); });
      return;
    }
    if (tracks.length === 0) return; // masih memuat, biarkan skeleton

    if (desc) {
      desc.textContent = done
        ? (tracks.length + ' lagu siap diputar — dipilih dari ' + describeChoice())
        : ('Menemukan lagu... ' + tracks.length + ' lagu terkumpul (' + finished + '/' + total + ' sumber)');
    }
    var html = '';
    var shown = state.tracks;
    for (var i = 0; i < shown.length; i++) {
      var t = shown[i];
      var th = safeThumb(t.thumbnail);
      html += '<button type="button" class="onb-track" data-idx="' + i + '">'
        + '<span class="onb-track-thumb">' + (th ? '<img src="' + esc(th) + '" alt="" loading="lazy" decoding="async">' : '<span class="onb-track-ph" aria-hidden="true">' + musicSvg() + '</span>') + '</span>'
        + '<span class="onb-track-info"><span class="onb-track-title">' + esc(t.title) + '</span><span class="onb-track-artist">' + esc(t.artist) + '</span></span>'
        + '<span class="onb-track-play" aria-hidden="true">' + playSvg() + '</span>'
        + '</button>';
    }
    if (!done) html += '<div class="onb-track-more">Masih mencari lagu lain...</div>';
    list.innerHTML = html;
  }

  function describeChoice() {
    var parts = [];
    if (state.genres.length) parts.push(state.genres.slice(0, 3).join(', ') + (state.genres.length > 3 ? ', dll' : ''));
    if (state.artists.length) parts.push(state.artists.slice(0, 3).join(', ') + (state.artists.length > 3 ? ', dll' : ''));
    return parts.join(' · ') || 'pilihanmu';
  }

  /* ----------------------------- Navigasi -------------------------------- */
  function goTo(step) {
    els.body.onclick = null;
    state.step = step;
    if (step === 1) renderStep1();
    else if (step === 2) renderStep2();
    else if (step === 3) renderStep3();
    else renderStep4();
    try { els.body.scrollTop = 0; } catch (_) {}
  }

  function goNext() {
    if (state.step === 1) {
      state.name = currentName();
      goTo(2);
    } else if (state.step === 2) {
      goTo(3);
    } else if (state.step === 3) {
      goTo(4);
    }
  }

  /* ------------------------------- Selesai ------------------------------- */
  async function finish(action, index) {
    if (state.finishing) return;
    state.finishing = true;
    try {
      var name = currentName();
      var hasChoice = state.genres.length > 0 || state.artists.length > 0;
      var tracksToSave = (state.pool && state.pool.length ? state.pool : state.tracks).slice(0, MAX_TRACKS);
      var profile = saveTaste({ name: name, genres: state.genres.slice(), artists: state.artists.slice(), skipped: !hasChoice }, tracksToSave);
      state.name = profile.name;
      state.autoOpened = false;

      // Nama panggilan: pakai jalur akun yang sudah ada (silent, tanpa menimpa login).
      if (profile.name) {
        var asm = window.AccountSessionManager;
        try {
          if (asm && typeof asm.setDisplayName === 'function') await asm.setDisplayName(profile.name, { silent: true });
          else localStorage.setItem('rushtify_account_name', profile.name);
        } catch (_) {
          try { localStorage.setItem('rushtify_account_name', profile.name); } catch (e2) {}
        }
      }

      state.fetchToken++;
      close();
      try { if (window.AccountSessionManager && window.AccountSessionManager.renderBadges) window.AccountSessionManager.renderBadges(); } catch (_) {}
      try { if (window.RushtifyAccountSync && window.RushtifyAccountSync.updateStatus) window.RushtifyAccountSync.updateStatus(); } catch (_) {}

      var tracks = tracksToSave.slice(0, MAX_SHOWN);
      if (action === 'play' || action === 'play-one') {
        try { if (typeof window.switchView === 'function') await window.switchView('home'); } catch (_) {}
        if (tracks.length && window.player && typeof window.player.setQueue === 'function') {
          var idx = Math.max(0, Math.min(typeof index === 'number' ? index : 0, tracks.length - 1));
          window.player.setQueue(tracks, idx);
          if (action === 'play') toast('Memutar ' + tracks.length + ' lagu pilihanmu');
          else toast('Memutar: "' + tracks[idx].title + '"');
        } else if (action === 'play') {
          toast('Tersimpan. Pilih lagu di beranda untuk mulai memutar.');
        }
        return;
      }

      try { if (typeof window.switchView === 'function') await window.switchView('home'); } catch (_) {}
      if (typeof window.refreshHomeAfterActivity === 'function') { try { window.refreshHomeAfterActivity(); } catch (_) {} }
      if (profile.skipped) toast('Selesai! Selera musik bisa diatur kapan saja dari Pengaturan');
      else toast('Selera musik disimpan — ' + tracks.length + ' lagu pilihanmu ada di Beranda');
    } finally {
      state.finishing = false;
    }
  }

  /* ------------------------------ Buka/Tutup ----------------------------- */
  function open(opts) {
    opts = opts || {};
    buildOverlay();
    if (window.RushtifyAppLock && typeof window.RushtifyAppLock.isLocked === 'function' && window.RushtifyAppLock.isLocked()) return false;
    var existing = getTaste();
    var accName = '';
    try { accName = localStorage.getItem('rushtify_account_name') || ''; } catch (_) {}
    state.name = existing ? existing.name : accName;
    state.genres = existing ? existing.genres.slice() : [];
    state.artists = existing ? existing.artists.slice() : [];
    state.tracks = []; state.pool = []; state.fetchInfo = null; state.fetchToken++;
    state.fetchingDone = false;
    state.artistResults = []; state.artistSearchSeq++;
    state.autoOpened = !!opts.auto;
    var step = typeof opts.step === 'number' ? Math.max(1, Math.min(TOTAL_STEPS, opts.step)) : 1;
    state.lastFocus = document.activeElement;
    overlay.hidden = false;
    document.documentElement.classList.add('onb-open');
    document.body.classList.add('onb-open');
    try { if (typeof window.closeModals === 'function') window.closeModals(); } catch (_) {}
    goTo(step);
    return true;
  }

  function close() {
    if (!overlay) return;
    state.fetchToken++;
    clearTimeout(state.artistSearchTimer);
    state.artistSearchSeq++;
    overlay.hidden = true;
    document.documentElement.classList.remove('onb-open');
    document.body.classList.remove('onb-open');
    try { if (state.lastFocus && typeof state.lastFocus.focus === 'function') state.lastFocus.focus({ preventScroll: true }); } catch (_) {}
    state.lastFocus = null;
  }

  function isOpen() {
    return !!(overlay && !overlay.hidden);
  }

  /* --------------------------- Auto-show pertama -------------------------- */
  function appLocked() {
    return !!(window.RushtifyAppLock && typeof window.RushtifyAppLock.isLocked === 'function' && window.RushtifyAppLock.isLocked());
  }

  function autoShow() {
    if (!needsOnboarding() || isOpen() || appLocked()) return;
    open({ auto: true });
  }

  function boot() {
    buildOverlay();
    // Tunggu modul utama index.html selesai memasang window.player & switchView.
    var tries = 0;
    (function waitReady() {
      tries++;
      var ready = typeof window.switchView === 'function' && !!window.player;
      if (!ready && tries < 60) { setTimeout(waitReady, 150); return; }
      setTimeout(function () {
        if (!needsOnboarding() || isOpen()) return;
        if (appLocked()) {
          // Tunggu sampai pengguna membuka kunci aplikasi.
          var onUnlocked = function () {
            document.removeEventListener('rushtify:applock-hidden', onUnlocked);
            setTimeout(autoShow, 300);
          };
          document.addEventListener('rushtify:applock-hidden', onUnlocked);
          return;
        }
        autoShow();
      }, 350);
    })();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* ------------------------------- Ikon SVG ------------------------------- */
  function arrowSvg() { return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>'; }
  function backSvg() { return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></svg>'; }
  function checkSvg() { return '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>'; }
  function playSvg() { return '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11.2-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z"/></svg>'; }
  function musicSvg() { return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>'; }
  function refreshSvg() { return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>'; }

  /* ------------------------------- API publik ----------------------------- */
  window.RushtifyOnboarding = {
    version: 1,
    open: open,
    close: close,
    isOpen: isOpen,
    needsOnboarding: needsOnboarding,
    hasTasteOrSkipped: hasTasteOrSkipped,
    getTaste: getTaste,
    getTasteTracks: getTasteTracks,
    ensureTasteTracks: ensureTasteTracks,
    getArtistNames: function () { var p = getTaste(); return p ? p.artists.slice() : []; },
    getGenreLabels: function () { var p = getTaste(); return p ? p.genres.slice() : []; },
    saveTaste: saveTaste,
    genres: GENRES.map(function (g) { return g.label; })
  };
})();