/* RushTune — Lapisan UI Prototipe (runtime aditif)
   Pasangan prototype-ui.css: ripple, transisi layar bertahap, pop cover
   saat ganti lagu, bentuk tombol play saat memutar, penanda perangkat
   (hp/pad/laptop/tv), dan navigasi D-pad untuk TV >= 1920px.
   Tidak menyentuh logika pemutar, endpoint API, flag pengaturan, atau
   DOM id lama. Semua dekorasi mati di perf-lite / perf-potato /
   reduce-motion. */
(function () {
  'use strict';
  if (window.__rtProtoUIInit) return;
  window.__rtProtoUIInit = true;

  var root = document.documentElement;
  root.classList.add('rt-proto-ui');

  function motionOff() {
    return root.classList.contains('perf-lite') ||
      root.classList.contains('perf-potato') ||
      root.classList.contains('reduce-motion') ||
      (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /* ---------- 1. Penanda perangkat (untuk CSS & debugging) ---------- */
  function markDevice() {
    var w = window.innerWidth || 0;
    /* Selaras breakpoint asli: <=768 HP, 769-1099 Pad (bottom nav + drawer),
       >=1100 Laptop (grid minimal.css), >=1920 TV. */
    var dev = w >= 1920 ? 'tv' : w >= 1100 ? 'laptop' : w >= 769 ? 'pad' : 'hp';
    if (root.dataset.rtDevice !== dev) root.dataset.rtDevice = dev;
    /* .nav-item asli berupa <div> tanpa tabindex: di TV beri tabindex agar
       D-pad bisa memfokuskannya (id/logika klik tidak berubah). */
    if (dev === 'tv') {
      document.querySelectorAll('.sidebar .nav-item:not([tabindex])').forEach(function (el) {
        el.setAttribute('tabindex', '0');
      });
    }
  }
  markDevice();
  var resizeT = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeT);
    resizeT = setTimeout(markDevice, 120);
  }, { passive: true });

  /* ---------- 2. Ripple prototipe ---------- */
  var RIPPLE_SEL = 'button, .nav-item, .media-card, .filter-chip, .mobile-nav-btn';
  document.addEventListener('pointerdown', function (ev) {
    try {
      if (motionOff() || (ev.button !== undefined && ev.button !== 0)) return;
      var t = ev.target && ev.target.closest ? ev.target.closest(RIPPLE_SEL) : null;
      if (!t || t.disabled) return;
      var r = t.getBoundingClientRect();
      if (!r.width || !r.height) return;
      if (!t.classList.contains('rt-proto-ripple-host')) t.classList.add('rt-proto-ripple-host');
      var d = Math.max(r.width, r.height);
      var s = document.createElement('span');
      s.className = 'rt-proto-ripple';
      s.setAttribute('aria-hidden', 'true');
      s.style.width = s.style.height = d + 'px';
      s.style.left = (ev.clientX - r.left - d / 2) + 'px';
      s.style.top = (ev.clientY - r.top - d / 2) + 'px';
      t.appendChild(s);
      setTimeout(function () {
        if (s.parentNode) s.parentNode.removeChild(s);
        /* Host overflow:hidden hanya selama ripple: permanen akan memotong
           badge/tooltip/dropdown di dalam tombol. */
        if (!t.querySelector('.rt-proto-ripple')) t.classList.remove('rt-proto-ripple-host');
      }, 650);
    } catch (e) { /* dekorasi tidak boleh mengganggu aplikasi */ }
  }, true);

  /* ---------- 3. Transisi layar bertahap ----------
     Saat .view-section berganti jadi .active, anak langsungnya masuk
     berurutan (maks 12 elemen agar tetap ringan). */
  function stagger(view) {
    if (!view || motionOff()) return;
    var kids = view.children;
    var shown = 0;
    for (var i = 0; i < kids.length && shown < 12; i++) {
      var el = kids[i];
      if (el.hidden || el.classList.contains('hidden')) continue;
      var idx = shown++;
      el.style.setProperty('--rt-i', String(idx));
      el.classList.remove('rt-proto-enter');
      void el.offsetWidth; /* reflow agar animasi bisa diputar ulang */
      el.classList.add('rt-proto-enter');
      (function (node) {
        setTimeout(function () { node.classList.remove('rt-proto-enter'); }, 1400);
      })(el);
    }
  }
  try {
    var viewMo = new MutationObserver(function (muts) {
      for (var m = 0; m < muts.length; m++) {
        var el = muts[m].target;
        /* Hanya saat BARU jadi aktif: app.js juga menambah/menghapus class
           entering/leaving pada view yang sama, tanpa guard ini stagger
           berputar ulang berkali-kali dan mengganggu klik. */
        var wasActive = /(^|\s)active(\s|$)/.test(muts[m].oldValue || '');
        if (!wasActive && el.classList && el.classList.contains('view-section') && el.classList.contains('active')) {
          stagger(el);
        }
      }
    });
    var views = document.querySelectorAll('.view-section');
    for (var v = 0; v < views.length; v++) {
      viewMo.observe(views[v], { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
    }
  } catch (e) {}

  /* ---------- 4. Pop cover + bentuk play saat ganti lagu ----------
     Judul di dock berubah = lagu berganti (sinyal yang sudah ada,
     tanpa menyentuh logika pemutar). */
  var PLAY_IDS = ['btnPlay', 'btnLyricsPlay', 'btnStagePlay'];
  var COVER_IDS = ['dockCover', 'stageMiniCover', 'lyricsHeroCover'];
  function popCovers() {
    if (motionOff()) return;
    COVER_IDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.classList.remove('rt-proto-cover-pop');
      void el.offsetWidth;
      el.classList.add('rt-proto-cover-pop');
      setTimeout(function () { el.classList.remove('rt-proto-cover-pop'); }, 700);
    });
  }
  try {
    var titleEl = document.getElementById('dockTitle');
    if (titleEl) {
      var lastTitle = titleEl.textContent;
      new MutationObserver(function () {
        if (titleEl.textContent !== lastTitle) {
          lastTitle = titleEl.textContent;
          popCovers();
        }
      }).observe(titleEl, { childList: true, characterData: true, subtree: true });
    }
  } catch (e) {}

  /* Tombol play jadi bentuk clover saat memutar: ikon di dalam tombol
     diganti app.js tiap play/pause, jadi amati perubahan isinya dan
     baca petunjuk yang tersedia (aria-label/title/class) tanpa menebak
     data mock. Bila tidak terbaca, bentuk pill tetap dipakai. */
  function syncPlayShape() {
    /* Sinyal asli app.js: #lyricsOverlay.rt-is-playing + aria-label tombol
       lirik persis "Jeda"/"Putar". Label awal "Putar atau jeda" dan title
       statis btnPlay "Putar/Jeda (Spasi)" TIDAK boleh dibaca sebagai
       sedang memutar (bug versi sebelumnya: clover selalu tampil). */
    var ov = document.getElementById('lyricsOverlay');
    var globalPlaying = !!(ov && ov.classList.contains('rt-is-playing'));
    PLAY_IDS.forEach(function (id) {
      var b = document.getElementById(id);
      if (!b) return;
      var label = (b.getAttribute('aria-label') || '').trim().toLowerCase();
      var title = (b.title || '').trim().toLowerCase();
      var playing = globalPlaying || label === 'jeda' || label === 'pause' ||
        title === 'jeda' || title === 'pause';
      b.classList.toggle('rt-proto-playing', playing);
    });
  }
  try {
    PLAY_IDS.forEach(function (id) {
      var b = document.getElementById(id);
      if (!b) return;
      new MutationObserver(syncPlayShape).observe(b, {
        childList: true, subtree: true, attributes: true,
        attributeFilter: ['aria-label', 'title']
      });
    });
    var ovEl = document.getElementById('lyricsOverlay');
    if (ovEl) {
      new MutationObserver(syncPlayShape).observe(ovEl, {
        attributes: true, attributeFilter: ['class']
      });
    }
    syncPlayShape();
  } catch (e) {}

  /* ---------- 5. D-pad TV (>=1920px): panah memindah fokus ----------
     Hanya di layar TV dan hanya bila fokus tidak sedang di isian teks/
     slider, agar pintasan keyboard lama tidak terganggu. */
  document.addEventListener('keydown', function (ev) {
    try {
      if ((window.innerWidth || 0) < 1920) return;
      var focused = document.activeElement;
      if ((ev.key === 'Enter' || ev.key === ' ') && focused &&
          focused.classList && focused.classList.contains('nav-item')) {
        ev.preventDefault();
        focused.click();
        return;
      }
      var dirs = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };
      var dir = dirs[ev.key];
      if (!dir) return;
      var a = document.activeElement;
      var tag = a && a.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (a && a.isContentEditable)) return;
      function visible(el) {
        if (el.disabled || el.hidden || el.getAttribute('aria-hidden') === 'true') return false;
        var r = el.getBoundingClientRect();
        if (!r.width || !r.height) return false;
        var cs = window.getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden';
      }
      var focusables = Array.prototype.filter.call(
        document.querySelectorAll('button, [href], .nav-item, [tabindex]:not([tabindex="-1"])'),
        visible
      );
      if (!focusables.length) return;
      if (!a || focusables.indexOf(a) === -1) {
        ev.preventDefault();
        focusables[0].focus({ preventScroll: false });
        return;
      }
      /* Tetangga terdekat searah panah (bukan urutan DOM): skor = jarak
         searah + 2x jarak menyamping, agar fokus bergerak wajar di grid. */
      var ar = a.getBoundingClientRect();
      var ax = ar.left + ar.width / 2, ay = ar.top + ar.height / 2;
      var best = null, bestScore = Infinity;
      focusables.forEach(function (el) {
        if (el === a) return;
        var r = el.getBoundingClientRect();
        var dx = (r.left + r.width / 2) - ax;
        var dy = (r.top + r.height / 2) - ay;
        var along = dx * dir[0] + dy * dir[1];
        if (along <= 4) return;
        var across = Math.abs(dx * dir[1] - dy * dir[0]);
        var score = along + across * 2;
        if (score < bestScore) { bestScore = score; best = el; }
      });
      if (best) {
        ev.preventDefault();
        best.focus({ preventScroll: false });
      }
    } catch (e) {}
  });

  /* ---------- 6. Segmented picker 3 mode tema (prototipe) ----------
     Baris baru di kartu Tampilan, tersinkron ke toggle lama
     #settingMaterialYouSystem / #settingLiquidGlass: klik picker hanya
     mengubah checkbox lama + dispatch change, jadi handler & state
     app.js tetap satu-satunya sumber kebenaran. Id lama tidak disentuh. */
  try {
    var card = document.getElementById('cardAppearance');
    var myChk = document.getElementById('settingMaterialYouSystem');
    var lgChk = document.getElementById('settingLiquidGlass');
    if (card && myChk && lgChk && !card.querySelector('.rt-proto-theme-row')) {
      var row = document.createElement('div');
      row.className = 'settings-grid-row rt-proto-theme-row';
      row.innerHTML =
        '<div class="settings-item-info">' +
          '<span class="settings-item-title">Mode Tema</span>' +
          '<span class="settings-item-desc">Normal, Material 3 Expressive, atau Liquid Glass — tersinkron dengan toggle di bawah</span>' +
        '</div>' +
        '<div class="rt-proto-segmented" role="radiogroup" aria-label="Mode tema">' +
          '<button type="button" class="rt-proto-segment" data-rt-theme="normal" role="radio" aria-checked="false">Normal</button>' +
          '<button type="button" class="rt-proto-segment" data-rt-theme="m3e" role="radio" aria-checked="false">M3 Expressive</button>' +
          '<button type="button" class="rt-proto-segment" data-rt-theme="glass" role="radio" aria-checked="false">Liquid Glass</button>' +
        '</div>';
      var firstRow = card.querySelector('.settings-grid-row');
      if (firstRow) card.insertBefore(row, firstRow); else card.appendChild(row);

      function currentTheme() {
        if (root.classList.contains('liquid-glass') || lgChk.checked) return 'glass';
        if (root.dataset.accent === 'material3-expressive' || myChk.checked) return 'm3e';
        return 'normal';
      }
      function syncPicker() {
        var cur = currentTheme();
        row.querySelectorAll('.rt-proto-segment').forEach(function (btn) {
          var on = btn.dataset.rtTheme === cur;
          btn.classList.toggle('is-active', on);
          btn.setAttribute('aria-checked', on ? 'true' : 'false');
        });
      }
      function setChk(chk, on) {
        if (chk.checked === on) return;
        chk.checked = on;
        chk.dispatchEvent(new Event('change', { bubbles: true }));
      }
      row.addEventListener('click', function (ev) {
        var btn = ev.target.closest ? ev.target.closest('.rt-proto-segment') : null;
        if (!btn) return;
        var mode = btn.dataset.rtTheme;
        if (mode === 'normal') { setChk(lgChk, false); setChk(myChk, false); }
        else if (mode === 'm3e') { setChk(myChk, true); }
        else if (mode === 'glass') { setChk(lgChk, true); }
        setTimeout(syncPicker, 0);
      });
      myChk.addEventListener('change', syncPicker);
      lgChk.addEventListener('change', syncPicker);
      new MutationObserver(syncPicker).observe(root, {
        attributes: true, attributeFilter: ['class', 'data-accent']
      });
      syncPicker();
    }
  } catch (e) {}
})();
