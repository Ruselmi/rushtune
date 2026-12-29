// Gestur swipe atas/bawah untuk panel & sheet RushTune.
// - Swipe TURUN menutup: modal (.pro-modal), lirik (#lyricsOverlay), antrean
//   (#queueDrawer), menu ⋮ panggung (#stageMoreDropdownMenu), panel Antrean &
//   Terkait di lirik (#lyricsStageQueuePanel / #lyricsRelatedPanel).
// - Swipe NAIK pada bilah navigasi bawah (#mobileBottomNav) membuka Now Playing.
// Drag mengikuti jari (pakai properti CSS \`translate\` agar tidak bentrok dengan
// \`transform\` bawaan mis. translate(-50%,-50%) milik .pro-modal), lalu dilepas
// dengan pegas kembali atau animasi keluar.
(() => {
  'use strict';
  if (window.__rtSwipeSheetsInit) return;
  window.__rtSwipeSheetsInit = true;

  const LOCK_PX = 7;            // ambang sebelum sumbu gesture dikunci
  const MIN_CLOSE_PX = 72;      // jarak minimum untuk menutup
  const VELOCITY_CLOSE = 0.5;   // px/ms — lemparan cepat
  const SPRING = 'cubic-bezier(0.34, 1.56, 0.64, 1)';
  const EXIT_MS = 170;

  let suppressClickUntil = 0;
  let clickBypass = false;
  let active = null;
  let navGesture = null;

  // Klik yang dipicu kode (bukan jari pengguna) tetap harus jalan meski
  // penekan klik-hantu sedang aktif.
  function withBypass(fn) {
    clickBypass = true;
    try { return fn(); } finally { clickBypass = false; }
  }

  function motionOff() {
    try {
      if (typeof window.__rtMotionOff === 'function') return !!window.__rtMotionOff();
    } catch (_) {}
    const h = document.documentElement;
    return h.classList.contains('reduce-motion') || h.classList.contains('perf-potato');
  }

  function isShown(el) {
    if (!el || el.hidden) return false;
    try {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    } catch (_) { return false; }
  }

  function hasClass(el, c) { return !!(el && el.classList && el.classList.contains(c)); }

  // Panel paling dalam dicek lebih dulu supaya panel di dalam lirik tidak
  // "bocor" ke handler lirik overlay.
  const SHEETS = [
    {
      sel: '#lyricsStageQueuePanel',
      dir: 1,
      visible: (el) => isShown(el),
      close: () => document.getElementById('btnStageQueueClose')?.click(),
    },
    {
      sel: '#lyricsRelatedPanel',
      dir: 1,
      visible: (el) => isShown(el),
      close: () => document.getElementById('btnRelatedClose')?.click(),
    },
    {
      sel: '#stageMoreDropdownMenu',
      dir: 1,
      visible: (el) => !el.classList.contains('hidden') && isShown(el),
      close: () => { if (typeof window.__rtStageMoreClose === 'function') window.__rtStageMoreClose(); },
    },
    {
      sel: '.pro-modal',
      dir: 1,
      visible: (el) => (hasClass(el, 'show') || hasClass(el, 'open')) && isShown(el),
      close: () => { if (typeof window.closeModals === 'function') window.closeModals(); },
    },
    {
      sel: '#lyricsOverlay',
      dir: 1,
      visible: (el) => hasClass(el, 'visible') && isShown(el),
      close: () => { if (typeof window.toggleLyrics === 'function') window.toggleLyrics(false); },
      exitMs: 250,
    },
    {
      sel: '#queueDrawer',
      dir: 1,
      visible: (el) => hasClass(el, 'open') && isShown(el),
      close: () => { document.getElementById('btnCloseQueue')?.click(); },
      exitMs: 340,
    },
  ];

  const FORM_SEL = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [data-no-swipe-close]';

  // Cari scroll container antara target dan sheet. Bila sedang di-scroll ke bawah
  // (scrollTop > 1) dan pengguna menarik ke bawah, biarkan gulir alami dulu.
  function scrollBlocked(sheet, target, dir) {
    if (dir < 0) return false;
    let n = target;
    while (n && n !== sheet.parentElement) {
      if (n.nodeType === 1) {
        let oy = '';
        try { oy = getComputedStyle(n).overflowY; } catch (_) {}
        if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && n.scrollTop > 1) return true;
      }
      if (n === sheet) break;
      n = n.parentElement;
    }
    return false;
  }

  function applyProgress(el, dist, dir) {
    const off = dist * dir;
    el.style.translate = '0 ' + off.toFixed(1) + 'px';
    if (dir > 0) {
      const h = Math.max(220, el.getBoundingClientRect().height || 420);
      const fade = Math.max(0.35, 1 - dist / (h * 0.9));
      el.style.opacity = fade.toFixed(3);
    }
  }

  function cleanup(el, delay) {
    const done = () => {
      el.classList.remove('rt-swiping', 'rt-swiping-out');
      el.style.translate = '';
      el.style.opacity = '';
      el.style.transition = '';
    };
    if (delay > 0) setTimeout(done, delay); else done();
  }

  function springBack(el) {
    if (motionOff()) { cleanup(el, 0); return; }
    el.classList.remove('rt-swiping');
    el.style.transition = 'translate 340ms ' + SPRING + ', opacity 220ms ease-out';
    el.style.translate = '';
    el.style.opacity = '';
    cleanup(el, 360);
  }

  function finishClose(el, sheet, dir) {
    withBypass(() => sheet.close());
    // Sheet dengan animasi tutup bawaan (lirik, antrean) dibiarkan tetap
    // tergeser & transparan sampai animasinya selesai agar tidak "melompat".
    cleanup(el, sheet.exitMs || 0);
  }

  function animateOut(el, sheet, dir) {
    el.classList.remove('rt-swiping');
    if (motionOff()) { finishClose(el, sheet, dir); return; }
    const h = Math.max(240, el.getBoundingClientRect().height || 420);
    el.classList.add('rt-swiping-out');
    el.style.transition = 'translate ' + EXIT_MS + 'ms cubic-bezier(0.4, 0, 1, 1), opacity ' + EXIT_MS + 'ms ease-in';
    el.style.translate = '0 ' + (dir * (h + 60)).toFixed(0) + 'px';
    el.style.opacity = '0';
    setTimeout(() => finishClose(el, sheet, dir), EXIT_MS);
  }

  function findSheet(target) {
    if (!target || !target.closest) return null;
    for (const sheet of SHEETS) {
      const el = target.closest(sheet.sel);
      if (el && sheet.visible(el)) return { sheet, el };
    }
    return null;
  }

  document.addEventListener('touchstart', (e) => {
    if (e.touches.length > 1) { active = null; navGesture = null; return; }
    const t = e.touches[0];
    if (!t) return;
    const target = e.target;

    const nav = target && target.closest ? target.closest('#mobileBottomNav') : null;
    if (nav) {
      navGesture = { nav, x: t.clientX, y: t.clientY, t: performance.now(), done: false, moved: false };
      return;
    }

    const hit = findSheet(target);
    if (!hit) return;
    if (target.closest && target.closest(FORM_SEL)) return;
    if (scrollBlocked(hit.el, target, hit.sheet.dir)) return;
    active = {
      el: hit.el,
      sheet: hit.sheet,
      dir: hit.sheet.dir,
      x: t.clientX,
      y: t.clientY,
      t: performance.now(),
      lastY: t.clientY,
      lastT: performance.now(),
      vy: 0,
      locked: false,
      cancelled: false,
    };
  }, { passive: true, capture: true });

  document.addEventListener('touchmove', (e) => {
    if (navGesture) {
      const t = e.touches[0];
      if (!t) return;
      const dy = t.clientY - navGesture.y;
      const dx = t.clientX - navGesture.x;
      if (dy < -10 && Math.abs(dy) > Math.abs(dx) * 1.2) {
        navGesture.moved = true;
        if (!motionOff()) navGesture.nav.style.translate = '0 ' + Math.max(-16, dy * 0.14).toFixed(1) + 'px';
      }
      return;
    }
    if (!active || active.cancelled) return;
    const t = e.touches[0];
    if (!t) return;
    const dx = t.clientX - active.x;
    const dy = t.clientY - active.y;
    if (!active.locked) {
      if (Math.abs(dx) < LOCK_PX && Math.abs(dy) < LOCK_PX) return;
      // Geser mendatar (mis. swipe sampul lagu) atau arah sebaliknya → serahkan ke handler lain.
      if (Math.abs(dx) > Math.abs(dy) * 1.25 || dy * active.dir < 0) {
        active.cancelled = true;
        return;
      }
      active.locked = true;
      active.el.classList.add('rt-swiping');
      active.el.style.transition = 'none';
    }
    const now = performance.now();
    const dt = now - active.lastT;
    if (dt > 0) {
      const inst = (t.clientY - active.lastY) / dt;
      active.vy = active.vy * 0.4 + inst * 0.6;
      active.lastY = t.clientY;
      active.lastT = now;
    }
    const dist = Math.max(0, dy * active.dir);
    applyProgress(active.el, dist, active.dir);
  }, { passive: true, capture: true });

  function endTouch(e) {
    const cancelled = e.type === 'touchcancel';

    if (navGesture) {
      const g = navGesture;
      navGesture = null;
      const nav = g.nav;
      nav.style.transition = motionOff() ? '' : 'translate 300ms ' + SPRING;
      nav.style.translate = '';
      setTimeout(() => { nav.style.transition = ''; }, 320);
      if (cancelled || !g.moved) return;
      const t = e.changedTouches && e.changedTouches[0];
      if (!t) return;
      const dy = t.clientY - g.y;
      const dx = t.clientX - g.x;
      if (dy < -48 && Math.abs(dy) > Math.abs(dx) * 1.2) {
        suppressClickUntil = performance.now() + 420;
        withBypass(() => {
          const btn = document.getElementById('btnDockLyrics');
          if (btn) btn.click();
          else if (typeof window.toggleLyrics === 'function') window.toggleLyrics(true);
        });
      }
      return;
    }

    if (!active) return;
    const a = active;
    active = null;
    if (!a.locked) return;

    const t = e.changedTouches && e.changedTouches[0];
    const y = t ? t.clientY : a.lastY;
    const dist = Math.max(0, (y - a.y) * a.dir);
    const total = Math.max(1, performance.now() - a.t);
    const avgV = ((y - a.y) / total) * a.dir;
    const h = Math.max(220, a.el.getBoundingClientRect().height || 420);
    const threshold = Math.min(Math.max(MIN_CLOSE_PX, h * 0.16), 150);
    const shouldClose = !cancelled && (dist >= threshold || (avgV > VELOCITY_CLOSE && dist > 28));

    suppressClickUntil = performance.now() + 420;
    if (shouldClose) animateOut(a.el, a.sheet, a.dir);
    else springBack(a.el);
  }
  document.addEventListener('touchend', endTouch, { passive: true, capture: true });
  document.addEventListener('touchcancel', endTouch, { passive: true, capture: true });

  // Cegah klik "hantu" setelah drag (tombol di bawah jari tidak ikut terpicu).
  document.addEventListener('click', (e) => {
    if (!clickBypass && suppressClickUntil && performance.now() < suppressClickUntil) {
      suppressClickUntil = 0;
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);

  // Pegangan visual (grab handle) di atas overlay lirik.
  function injectLyricsHandle() {
    const overlay = document.getElementById('lyricsOverlay');
    if (!overlay || document.getElementById('rtLyricsGrabHandle')) return;
    const handle = document.createElement('div');
    handle.id = 'rtLyricsGrabHandle';
    handle.className = 'rt-sheet-grab rt-sheet-grab-lyrics';
    handle.setAttribute('aria-hidden', 'true');
    handle.innerHTML = '<span></span>';
    overlay.insertBefore(handle, overlay.firstChild);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectLyricsHandle, { once: true });
  } else {
    injectLyricsHandle();
  }
})();
