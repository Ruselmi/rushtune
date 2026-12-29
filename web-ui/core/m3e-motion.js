/* RushTune - Material 3 Expressive Motion & Shape runtime (v0.4.4.4.7+)
   Menerapkan bahasa gerak Material 3 Expressive langsung ke UI/UX, bukan hanya latar:
   1) Indikator loading shape-morph (bentuk cookie bergelombang yang berubah + berputar)
      pada teks loading yang muncul dinamis, status Kenali Musik, dan dot provider AI.
   2) Shape-morph saat tombol ditekan (pill -> squircle, bulat -> kotak membulat) + pegas.
   3) Wave & handle morph pada scrub bar / progress (CSS :active, lihat styles.css).
   4) Pop pegas saat play/pause dan bounce saat tab/nav diketuk.
   5) Loader shape-morph di atas tombol putar saat audio buffering (html.rt-m3e-buffering).
   Semua dekoratif mati di perf-lite / perf-potato / reduce-motion; indikator loading tetap jalan. */
(function () {
  'use strict';
  if (window.__rtM3EMotionInit) return;
  window.__rtM3EMotionInit = true;

  var root = document.documentElement;
  function motionOff() {
    return root.classList.contains('perf-lite') || root.classList.contains('perf-potato') || root.classList.contains('reduce-motion');
  }
  function makeLoader(size) {
    var s = document.createElement('span');
    s.className = 'm3e-loader';
    s.setAttribute('aria-hidden', 'true');
    if (size) s.style.setProperty('--m3e-loader-size', size + 'px');
    var i = document.createElement('i');
    s.appendChild(i);
    return s;
  }
  window.RTM3E = { loader: makeLoader, motionOff: motionOff };

  /* ---------- 1. Teks loading dinamis diberi indikator shape-morph ---------- */
  var LOADING_SEL = '.home-shelf-loading, .lyrics-source-loading, #modalManualLyricsLoading, .m3e-busy-host';
  function enhanceLoading(el) {
    if (!el || el.nodeType !== 1) return;
    if (!el.classList.contains('m3e-busy')) el.classList.add('m3e-busy');
  }
  function scanLoading(scope) {
    if (!scope || scope.nodeType !== 1) return;
    if (scope.matches && scope.matches(LOADING_SEL)) enhanceLoading(scope);
    if (scope.querySelectorAll) {
      var list = scope.querySelectorAll(LOADING_SEL);
      for (var i = 0; i < list.length; i++) enhanceLoading(list[i]);
    }
    if (scope.id === 'recognitionStatus') syncRecognition(scope);
  }

  var BUSY_RE = /Menunggu izin mikrofon|Mendengarkan|Dengungkan nadanya|Mencocokkan|Memproses|Menganalisis/i;
  function syncRecognition(el) {
    if (!el) return;
    var txt = el.textContent || '';
    el.classList.toggle('m3e-busy', BUSY_RE.test(txt));
  }
  var recEl = document.getElementById('recognitionStatus');
  if (recEl) {
    syncRecognition(recEl);
    try {
      new MutationObserver(function () { syncRecognition(recEl); })
        .observe(recEl, { childList: true, characterData: true, subtree: true });
    } catch (e) {}
  }

  try {
    var mo = new MutationObserver(function (muts) {
      for (var m = 0; m < muts.length; m++) {
        var added = muts[m].addedNodes;
        for (var k = 0; k < added.length; k++) {
          var n = added[k];
          if (n.nodeType === 1) scanLoading(n);
        }
      }
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {}
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { scanLoading(document.documentElement); });
  } else {
    scanLoading(document.documentElement);
  }

  /* ---------- 2. Shape-morph + pegas saat tombol ditekan (fallback sentuh) ---------- */
  var PRESS_SEL = 'button, [role="button"], .action-btn, .icon-btn, .mobile-nav-btn, .lyrics-ml-btn, .lyrics-transport-btn, .np-quick-btn, .lyrics-hide-btn, .lyrics-mode-pill, .np-tab, .np-top-opt, .filter-chip, .dj-mood-chip, .queue-clear-btn, .close-modal-btn, .stage-queue-close-btn';
  var lastPress = null;
  function clearPress() {
    if (lastPress) { lastPress.classList.remove('m3e-press'); lastPress = null; }
  }
  document.addEventListener('pointerdown', function (ev) {
    if (motionOff() || (ev.button !== undefined && ev.button !== 0)) return;
    var t = ev.target && ev.target.closest ? ev.target.closest(PRESS_SEL) : null;
    if (!t || t.disabled) return;
    clearPress();
    lastPress = t;
    t.classList.add('m3e-press');
  }, true);
  ['pointerup', 'pointercancel', 'dragend', 'scroll'].forEach(function (evn) {
    document.addEventListener(evn, clearPress, true);
  });
  window.addEventListener('blur', clearPress);

  /* ---------- 3. Pop pegas saat play/pause & bounce tab/nav ---------- */
  function popOnce(el, cls) {
    if (!el || motionOff()) return;
    el.classList.remove(cls);
    /* reflow agar animasi bisa diputar ulang */
    void el.offsetWidth;
    el.classList.add(cls);
    var done = function () { el.classList.remove(cls); el.removeEventListener('animationend', done); };
    el.addEventListener('animationend', done);
    setTimeout(done, 700);
  }
  var POP_SEL = '#btnPlay, #btnLyricsPlay, #btnStagePlay, #btnMobileDockPlay, #localPlayBtn, #btnFullVideoPlayPause, .lyrics-transport-main';
  var SOFT_SEL = '.mobile-nav-btn, .np-tab, .np-top-opt, .filter-chip, .dj-mood-chip, .lyrics-mode-pill, .queue-tab, .sidebar .nav-item';
  document.addEventListener('click', function (ev) {
    try {
      var t = ev.target && ev.target.closest ? ev.target : null;
      if (!t) return;
      var p = t.closest(POP_SEL);
      if (p) { setTimeout(function () { popOnce(p, 'rt-m3e-pop'); }, 30); }
      var s = t.closest(SOFT_SEL);
      if (s) popOnce(s, 'rt-m3e-pop-soft');
    } catch (e) {}
  }, true);

  /* ---------- 4. Loader buffering di tombol putar (class html.rt-m3e-buffering dari app.js) ---------- */
  function injectBtnLoaders() {
    var els = document.querySelectorAll('#btnPlay, #btnLyricsPlay, #btnStagePlay, .lyrics-transport-main');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.querySelector(':scope > .m3e-btn-loader')) continue;
      var l = makeLoader(18);
      l.classList.add('m3e-btn-loader');
      el.appendChild(l);
    }
  }
  var watchIds = ['btnPlay', 'btnLyricsPlay', 'btnStagePlay'];
  function watchPlayButtons() {
    for (var w = 0; w < watchIds.length; w++) {
      var b = document.getElementById(watchIds[w]);
      if (!b || b.__rtM3EWatched) continue;
      b.__rtM3EWatched = true;
      try {
        new MutationObserver(function () { injectBtnLoaders(); }).observe(b, { childList: true });
      } catch (e) {}
    }
  }
  function bootBtnLoaders() { injectBtnLoaders(); watchPlayButtons(); }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootBtnLoaders);
  } else {
    bootBtnLoaders();
  }

  /* ---------- 5. Kalau API siap, sinkronkan saat view/panel dirender ulang ---------- */
  window.addEventListener('rt:view-changed', function () { try { injectBtnLoaders(); } catch (e) {} });
})();
