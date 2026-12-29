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
    var dev = w >= 1920 ? 'tv' : w >= 1025 ? 'laptop' : w >= 600 ? 'pad' : 'hp';
    if (root.dataset.rtDevice !== dev) root.dataset.rtDevice = dev;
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
      setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 650);
    } catch (e) { /* dekorasi tidak boleh mengganggu aplikasi */ }
  }, true);

  /* ---------- 3. Transisi layar bertahap ----------
     Saat .view-section berganti jadi .active, anak langsungnya masuk
     berurutan (maks 12 elemen agar tetap ringan). */
  function stagger(view) {
    if (!view || motionOff()) return;
    var kids = view.children;
    var n = Math.min(kids.length, 12);
    for (var i = 0; i < n; i++) {
      var el = kids[i];
      el.style.setProperty('--rt-i', String(i));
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
        if (el.classList && el.classList.contains('view-section') && el.classList.contains('active')) {
          stagger(el);
        }
      }
    });
    var views = document.querySelectorAll('.view-section');
    for (var v = 0; v < views.length; v++) {
      viewMo.observe(views[v], { attributes: true, attributeFilter: ['class'] });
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
    PLAY_IDS.forEach(function (id) {
      var b = document.getElementById(id);
      if (!b) return;
      var hint = ((b.getAttribute('aria-label') || '') + ' ' + (b.title || '') + ' ' + b.className).toLowerCase();
      var playing = /jeda|pause|playing|is-playing/.test(hint) && !/putar\/jeda|play\/pause/.test(hint);
      b.classList.toggle('rt-proto-playing', playing);
    });
  }
  try {
    PLAY_IDS.forEach(function (id) {
      var b = document.getElementById(id);
      if (!b) return;
      new MutationObserver(syncPlayShape).observe(b, {
        childList: true, subtree: true, attributes: true,
        attributeFilter: ['aria-label', 'title', 'class']
      });
    });
    syncPlayShape();
  } catch (e) {}

  /* ---------- 5. D-pad TV (>=1920px): panah memindah fokus ----------
     Hanya di layar TV dan hanya bila fokus tidak sedang di isian teks/
     slider, agar pintasan keyboard lama tidak terganggu. */
  document.addEventListener('keydown', function (ev) {
    try {
      if ((window.innerWidth || 0) < 1920) return;
      var keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
      var dir = keys[ev.key];
      if (!dir) return;
      var a = document.activeElement;
      var tag = a && a.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (a && a.isContentEditable)) return;
      var focusables = Array.prototype.filter.call(
        document.querySelectorAll('button, [href], [tabindex]:not([tabindex="-1"])'),
        function (el) {
          return !el.disabled && el.offsetParent !== null &&
            el.getBoundingClientRect().width > 0;
        }
      );
      if (!focusables.length) return;
      var idx = focusables.indexOf(a);
      var next = idx === -1
        ? focusables[0]
        : focusables[Math.min(focusables.length - 1, Math.max(0, idx + dir))];
      if (next && next !== a) {
        ev.preventDefault();
        next.focus({ preventScroll: false });
      }
    } catch (e) {}
  });
})();
