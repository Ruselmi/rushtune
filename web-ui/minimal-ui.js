/* ==========================================================================
   RUSHTIFY MINIMAL SKIN — pendukung tata letak (dimuat sebelum minimal.css).
   Semua perubahan bersifat tambahan/visual; fitur yang ada tidak diubah.
   ========================================================================== */
(function () {
  'use strict';
  var docEl = document.documentElement;
  docEl.classList.add('minimal-skin');

  var DESKTOP_MQ = window.matchMedia('(min-width: 1100px)');
  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------------------------------------------------------------
     1. Sapaan waktu di beranda ("Selamat pagi/siang/sore/malam")
     --------------------------------------------------------------------- */
  function greetingText() {
    var h = new Date().getHours();
    if (h >= 4 && h < 11) return 'Selamat pagi';
    if (h >= 11 && h < 15) return 'Selamat siang';
    if (h >= 15 && h < 18) return 'Selamat sore';
    return 'Selamat malam';
  }

  function mountGreeting() {
    var home = document.getElementById('view-home');
    if (!home) return;
    var el = document.getElementById('mGreeting');
    if (!el) {
      el = document.createElement('h1');
      el.id = 'mGreeting';
      el.className = 'm-greeting';
      home.insertBefore(el, home.firstChild);
    }
    el.textContent = greetingText();
  }

  /* ---------------------------------------------------------------------
     2. Sidebar: kelompok "Lainnya" agar daftar utama tetap ringkas
     --------------------------------------------------------------------- */
  var ADVANCED_VIEWS = ['guess', 'local', 'statistics', 'smart-playlists', 'lastfm', 'themes', 'widgets', 'offline', 'visualizer', 'collab'];

  function buildMoreNav() {
    var sidebar = document.getElementById('appSidebar');
    if (!sidebar || document.getElementById('mMoreNav')) return;
    var settingsItem = null;
    var advanced = [];
    var others = [];
    Array.prototype.forEach.call(sidebar.children, function (el) {
      if (!el.classList || !el.classList.contains('nav-item')) return;
      if (el.id === 'btnOpenUniversalImportModal') { others.push(el); return; }
      var view = el.dataset ? el.dataset.view : '';
      if (el.dataset && el.dataset.view === 'settings') { settingsItem = el; return; }
      if (el.id === 'btnOpenWrappedModal' || ADVANCED_VIEWS.indexOf(view) !== -1) advanced.push(el);
    });
    // Judul grup "Fitur Lanjutan" tidak diperlukan lagi setelah digabung.
    Array.prototype.forEach.call(sidebar.querySelectorAll('.nav-group-title'), function (t) {
      if (/fitur lanjutan/i.test(t.textContent || '')) t.style.display = 'none';
    });

    // Pindahkan Impor Playlist ke kelompok koleksi (sebelum item lanjutan pertama).
    var firstAdvanced = advanced[0] || settingsItem;
    others.forEach(function (el) {
      if (firstAdvanced && firstAdvanced.parentNode === sidebar) sidebar.insertBefore(el, firstAdvanced);
    });

    var toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.id = 'mMoreNavToggle';
    toggle.className = 'nav-item';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', 'mMoreNav');
    toggle.innerHTML =
      '<span class="nav-item-icon"><span class="msr" style="font-size:18px;" aria-hidden="true">&#xe5d3;</span></span>' +
      '<span>Lainnya</span>' +
      '<span class="m-chev"><span class="msr" style="font-size:14px;" aria-hidden="true">&#xe5cf;</span></span>';

    var more = document.createElement('div');
    more.id = 'mMoreNav';

    if (settingsItem && settingsItem.parentNode === sidebar) {
      sidebar.insertBefore(toggle, settingsItem);
      sidebar.insertBefore(more, settingsItem);
    } else {
      sidebar.appendChild(toggle);
      sidebar.appendChild(more);
    }
    advanced.forEach(function (el) { more.appendChild(el); });

    function setOpen(open) {
      more.classList.toggle('open', !!open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    toggle.addEventListener('click', function () {
      setOpen(!more.classList.contains('open'));
    });
    // Bila pengguna membuka salah satu tampilan di grup ini (dari mana pun), buka grupnya.
    // RT LOOP GUARD: setOpen mengubah class di dalam grup yang sama -> observer terpanggil lagi.
    // Guard harus bertahan sampai callback observer berikutnya selesai (bukan try/finally sinkron),
    // kalau tidak microtask observer berputar tanpa ujung dan thread utama macet (semua klik mati).
    try {
      var moBusy = false;
      var mo = new MutationObserver(function () {
        if (moBusy) return;
        if (!more.querySelector('.nav-item.active')) return;
        moBusy = true;
        try { setOpen(true); } catch (e) {}
        // Lepas guard di microtask SETELAH callback observer ini, supaya mutasi dari setOpen
        // terabsorb oleh guard ini dan tidak memicu putaran baru.
        Promise.resolve().then(function () { moBusy = false; });
      });
      mo.observe(more, { subtree: true, attributes: true, attributeFilter: ['class'] });
    } catch (e) {}
  }

  /* ---------------------------------------------------------------------
     3. Avatar akun bulat di top bar (mengikuti avatar sidebar)
     --------------------------------------------------------------------- */
  var _lastTopAvatarUrl = null;
  var _lastTopAvatarText = null;
  function syncTopAvatar() {
    var pill = document.getElementById('btnTopAccountPill');
    if (!pill) return;
    var slot = document.getElementById('mTopAvatar');
    if (!slot) {
      slot = document.createElement('span');
      slot.id = 'mTopAvatar';
      slot.setAttribute('aria-hidden', 'true');
      pill.insertBefore(slot, pill.firstChild);
    }
    var src = document.getElementById('sidebarAccountAvatar');
    var name = document.getElementById('sidebarAccountName');
    var img = src ? src.querySelector('img') : null;
    var url = img && img.src ? img.src : '';
    // RT PERF: jangan rebuild <img> bila URL/nama tidak berubah. Interval 4 dtk
    // sebelumnya memuat ulang avatar terus-menerus (network + layout churn).
    var nameTxt = name && name.textContent ? name.textContent : '';
    if (url && url === _lastTopAvatarUrl && slot.querySelector('img')) return;
    if (!url && nameTxt === _lastTopAvatarText && slot.textContent) return;
    _lastTopAvatarUrl = url || null;
    _lastTopAvatarText = nameTxt;
    slot.style.backgroundImage = '';
    slot.style.background = '';
    if (url) {
      slot.innerHTML = '';
      var im = document.createElement('img');
      im.alt = '';
      im.referrerPolicy = 'no-referrer';
      im.src = url;
      im.addEventListener('error', function () { slot.textContent = initial(name); slot.style.background = 'var(--m-green)'; });
      slot.appendChild(im);
    } else {
      slot.textContent = initial(name);
      slot.style.background = 'linear-gradient(135deg, #1ed760, #159947)';
    }
  }
  function initial(nameEl) {
    var n = (nameEl && nameEl.textContent ? nameEl.textContent : '').trim();
    if (!n || /^akun rushtify$/i.test(n)) return 'R';
    return n.charAt(0).toUpperCase();
  }
  function watchAvatar() {
    syncTopAvatar();
    var src = document.getElementById('sidebarAccountAvatar');
    var nameEl = document.getElementById('sidebarAccountName');
    var avBusy = false;
    var guardedAvatarSync = function () {
      if (avBusy) return;
      avBusy = true;
      try { syncTopAvatar(); } catch (e) {}
      Promise.resolve().then(function () { avBusy = false; });
    };
    try {
      var mo = new MutationObserver(guardedAvatarSync);
      if (src) mo.observe(src, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['src', 'style'] });
      if (nameEl) mo.observe(nameEl, { childList: true, characterData: true, subtree: true });
    } catch (e) {}
    // Beberapa bagian kode mengganti teks nama tanpa memicu mutasi avatar; segarkan berkala ringan.
    setInterval(function () { if (!document.hidden) syncTopAvatar(); }, 4000);
  }

  /* ---------------------------------------------------------------------
     4. Panel Queue menempel di kanan pada desktop
     --------------------------------------------------------------------- */
  function queueEl() { return document.getElementById('queueDrawer'); }

  function applyQueueDock(initial) {
    var drawer = queueEl();
    if (!drawer) return;
    var on = DESKTOP_MQ.matches;
    document.body.classList.toggle('queue-docked', on);
    if (on) {
      if (initial || !document.body.classList.contains('queue-dock-collapsed')) {
        document.body.classList.remove('queue-dock-collapsed');
        document.body.classList.add('queue-is-open');
        drawer.classList.add('open');
        var q = document.getElementById('btnDockQueue');
        if (q) q.classList.add('active');
      }
    } else if (!initial) {
      // Kembali ke layar sempit: perlakukan seperti drawer biasa (tertutup).
      document.body.classList.remove('queue-dock-collapsed');
      document.body.classList.remove('queue-is-open');
      drawer.classList.remove('open');
      var q2 = document.getElementById('btnDockQueue');
      if (q2) q2.classList.remove('active');
    }
  }

  function bindQueueDock() {
    // Tombol antrean di dock: buka/tutup panel (di desktop = collapse/expand kolom kanan).
    document.addEventListener('click', function (e) {
      if (!DESKTOP_MQ.matches) return;
      var t = e.target instanceof Element ? e.target : null;
      if (!t) return;
      if (!t.closest('#btnDockQueue') && !t.closest('#btnLyricsQueue')) return;
      var open = document.body.classList.contains('queue-is-open');
      document.body.classList.toggle('queue-dock-collapsed', !open);
    });
    // Tombol tutup di header panel: di desktop menyembunyikan kolom kanan.
    document.addEventListener('click', function (e) {
      if (!DESKTOP_MQ.matches) return;
      var t = e.target instanceof Element ? e.target : null;
      if (!t || !t.closest('#btnCloseQueue')) return;
      e.preventDefault();
      e.stopPropagation();
      var drawer = queueEl();
      if (drawer) drawer.classList.remove('open');
      document.body.classList.remove('queue-is-open');
      document.body.classList.add('queue-dock-collapsed');
      var q = document.getElementById('btnDockQueue');
      if (q) q.classList.remove('active');
    }, true);

    if (DESKTOP_MQ.addEventListener) DESKTOP_MQ.addEventListener('change', function () { applyQueueDock(false); });
    else if (DESKTOP_MQ.addListener) DESKTOP_MQ.addListener(function () { applyQueueDock(false); });
  }

  /* ---------------------------------------------------------------------
     5. Init
     --------------------------------------------------------------------- */
  /* Panel antrean di markup berada di luar .desktop-shell; pindahkan ke dalam
     agar bisa menjadi kolom kanan grid (desktop) tanpa mengubah fitur. */
  function adoptQueueDrawer() {
    var shell = document.querySelector('.desktop-shell');
    var drawer = queueEl();
    if (!shell || !drawer) return;
    if (drawer.parentNode === shell) return;
    var dock = shell.querySelector(':scope > .player-dock');
    if (dock && dock.parentNode === shell) shell.insertBefore(drawer, dock);
    else shell.appendChild(drawer);
  }

  function init() {
    adoptQueueDrawer();
    mountGreeting();
    // Perbarui sapaan tiap 10 menit & saat tab kembali terlihat.
    setInterval(function () { if (!document.hidden) mountGreeting(); }, 600000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) mountGreeting(); });
    buildMoreNav();
    watchAvatar();
    applyQueueDock(true);
    bindQueueDock();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
