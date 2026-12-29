
(function () {
  const STYLE_PREFS_KEY = 'rushtune_style_prefs_v1';
  function loadStylePrefs() {
    try { return JSON.parse(localStorage.getItem(STYLE_PREFS_KEY) || '{}'); } catch (e) { return {}; }
  }
  window.saveStylePrefs = saveStylePrefs; // bridge untuk app.js (IIFE tidak mengekspos fungsi lokal)
  function saveStylePrefs(patch) {
    const next = Object.assign({
      liquidGlass: false,
      miniPlayerStyle: 'default',
      sliderStyle: 'default',
      cropAlbumArt: false,
      hidePlayerThumb: false,
      swipeThumb: true,
      appIcon: 'default',
      lyricsAlign: 'center',
      lyricsFontSize: 22,
      lyricsLineHeight: 1.45,
      lyricsGlow: true,
      lyricsAnim: 'fade'
    }, loadStylePrefs(), patch || {});
    try { localStorage.setItem(STYLE_PREFS_KEY, JSON.stringify(next)); } catch (e) {}
    applyStylePrefs(next);
  }
  function applyStylePrefs(p) {
    const r = document.documentElement;
    r.classList.toggle('liquid-glass-ui', !!p.liquidGlass);
    r.classList.toggle('liquid-glass', !!p.liquidGlass);
    try {
      const themeKey = 'rushtify_ui_theme';
      const theme = JSON.parse(localStorage.getItem(themeKey) || '{}');
      if (theme.liquidGlass !== !!p.liquidGlass) {
        theme.liquidGlass = !!p.liquidGlass;
        if (p.liquidGlass) theme.materialYouSystem = false;
        localStorage.setItem(themeKey, JSON.stringify(theme));
      }
    } catch (e) {}
    r.dataset.miniPlayer = p.miniPlayerStyle || 'default';
    r.dataset.sliderStyle = p.sliderStyle || 'default';
    r.classList.toggle('crop-album-art', !!p.cropAlbumArt);
    r.classList.toggle('hide-player-thumb', !!p.hidePlayerThumb);
    r.classList.toggle('lyrics-glow-on', p.lyricsGlow !== false);
    r.dataset.lyricsAnim = p.lyricsAnim || 'fade';
    // Opsi "Karaoke" pada Gaya Animasi Lirik (Pengaturan lama) diteruskan ke mesin
    // lirik AMLL; opsi fade/slide/glow ditangani CSS lewat html[data-lyrics-anim].
    try {
      if ((p.lyricsAnim || 'fade') === 'karaoke' && window.lyricsEngine && typeof window.lyricsEngine.updateSettings === 'function') {
        if ((window.lyricsEngine.settings && window.lyricsEngine.settings.animationStyle) !== 'karaoke') {
          window.lyricsEngine.updateSettings({ animationStyle: 'karaoke' });
        }
      }
    } catch (e) {}
    r.style.setProperty('--lyrics-align', p.lyricsAlign || 'center');
    r.style.setProperty('--lyrics-font-size', (Number(p.lyricsFontSize) || 22) + 'px');
    r.style.setProperty('--lyrics-line-height', String(Number(p.lyricsLineHeight) || 1.45));

    const bindChk = (id, val) => { const el = document.getElementById(id); if (el) el.checked = !!val; };
    bindChk('settingLiquidGlass', p.liquidGlass);
    const myEl = document.getElementById('settingMaterialYouSystem');
    /* eksklusif dikelola klik toggle: jangan disabled-kan toggle lawan */ void myEl;
    bindChk('settingCropAlbumArt', p.cropAlbumArt);
    bindChk('settingHidePlayerThumb', p.hidePlayerThumb);
    bindChk('settingSwipeThumb', p.swipeThumb !== false);
    bindChk('settingLyricsGlow', p.lyricsGlow !== false);

    const fsEl = document.getElementById('settingLyricsFontSize');
    const fsVal = document.getElementById('lyricsFontSizeVal');
    if (fsEl) fsEl.value = String(Number(p.lyricsFontSize) || 22);
    if (fsVal) fsVal.textContent = (Number(p.lyricsFontSize) || 22) + ' px';

    const lhEl = document.getElementById('settingLyricsLineHeight');
    const lhVal = document.getElementById('lyricsLineHeightVal');
    if (lhEl) lhEl.value = String(Number(p.lyricsLineHeight) || 1.45);
    if (lhVal) lhVal.textContent = String(Number(p.lyricsLineHeight) || 1.45);

    const animEl = document.getElementById('settingLyricsAnim');
    if (animEl) animEl.value = p.lyricsAnim || 'fade';

    document.querySelectorAll('#lyricsAlignControl [data-lyrics-align]').forEach(b => {
      b.classList.toggle('is-active', b.dataset.lyricsAlign === (p.lyricsAlign || 'center'));
    });
    document.querySelectorAll('.segmented-control[data-setting="miniPlayerStyle"] .segmented-option').forEach(b => {
      b.classList.toggle('is-active', b.dataset.value === (p.miniPlayerStyle || 'default'));
    });
    document.querySelectorAll('.segmented-control[data-setting="sliderStyle"] .segmented-option').forEach(b => {
      b.classList.toggle('is-active', b.dataset.value === (p.sliderStyle || 'default'));
    });
    document.querySelectorAll('#appIconGrid [data-icon-id]').forEach(b => {
      const cur = (p.appIcon === 'classic' || p.appIcon === 'emerald') ? 'default' : (p.appIcon || 'default');
      b.classList.toggle('is-active', b.dataset.iconId === cur);
    });
  }

  // Sinkron dua arah dengan tema utama (app.js): Liquid Glass dicerminkan ke state tema,
  // dan Material You yang masih aktif menonaktifkan kaca (saling eksklusif).
  try {
    const themeKey = 'rushtify_ui_theme';
    const theme = JSON.parse(localStorage.getItem(themeKey) || '{}');
    const prefsNow = loadStylePrefs();
    if (theme.liquidGlass === true && prefsNow.liquidGlass !== true) {
      localStorage.setItem(STYLE_PREFS_KEY, JSON.stringify(Object.assign({}, prefsNow, { liquidGlass: true })));
    }
    if (theme.materialYouSystem === true && theme.liquidGlass === true) {
      // konflik lama: paksa pilih satu (Material You menang di sini agar tidak bentrok dengan handler app.js)
      theme.liquidGlass = false;
      try { localStorage.setItem(STYLE_PREFS_KEY, JSON.stringify(Object.assign({}, prefsNow, { liquidGlass: false }))); } catch (e) {}
      localStorage.setItem(themeKey, JSON.stringify(theme));
    }
  } catch (e) {}
  const initPrefs = Object.assign({
    liquidGlass: false, miniPlayerStyle: 'default', sliderStyle: 'default',
    cropAlbumArt: false, hidePlayerThumb: false, swipeThumb: true,
    appIcon: 'default', lyricsAlign: 'center', lyricsFontSize: 22,
    lyricsLineHeight: 1.45, lyricsGlow: true, lyricsAnim: 'fade'
  }, loadStylePrefs());
  applyStylePrefs(initPrefs);

  const wireChk = (id, key, msgOn, msgOff) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('change', (e) => {
      saveStylePrefs({ [key]: e.target.checked });
      if (typeof showToast === 'function' && msgOn) showToast(e.target.checked ? msgOn : (msgOff || msgOn));
    });
  };
  // Listener Liquid Glass dimiliki app.js (eksklusif dengan Material You).
  // JANGAN pasang listener tambahan di sini: applyStylePrefs(loadStylePrefs()) saat change akan
  // mengembalikan checkbox ke nilai lama SEBELUM handler app.js membaca e.target.checked (race).
  void 0;
  wireChk('settingCropAlbumArt', 'cropAlbumArt', 'Pangkas sampul aktif', 'Pangkas sampul nonaktif');
  wireChk('settingHidePlayerThumb', 'hidePlayerThumb', 'Sampul pemutar disembunyikan', 'Sampul pemutar ditampilkan');
  wireChk('settingSwipeThumb', 'swipeThumb', 'Geser sampul aktif', 'Geser sampul nonaktif');
  wireChk('settingLyricsGlow', 'lyricsGlow', 'Glow lirik aktif', 'Glow lirik nonaktif');

  document.querySelectorAll('.segmented-control[data-setting="miniPlayerStyle"]').forEach(g => {
    g.addEventListener('click', (e) => {
      const b = e.target.closest('.segmented-option');
      if (b) saveStylePrefs({ miniPlayerStyle: b.dataset.value });
    });
  });
  document.querySelectorAll('.segmented-control[data-setting="sliderStyle"]').forEach(g => {
    g.addEventListener('click', (e) => {
      const b = e.target.closest('.segmented-option');
      if (b) saveStylePrefs({ sliderStyle: b.dataset.value });
    });
  });
  const alignCtrl = document.getElementById('lyricsAlignControl');
  if (alignCtrl) {
    alignCtrl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-lyrics-align]');
      if (b) saveStylePrefs({ lyricsAlign: b.dataset.lyricsAlign });
    });
  }
  const fsSlider = document.getElementById('settingLyricsFontSize');
  if (fsSlider) fsSlider.addEventListener('input', (e) => saveStylePrefs({ lyricsFontSize: Number(e.target.value) }));
  const lhSlider = document.getElementById('settingLyricsLineHeight');
  if (lhSlider) lhSlider.addEventListener('input', (e) => saveStylePrefs({ lyricsLineHeight: Number(e.target.value) }));
  const animSel = document.getElementById('settingLyricsAnim');
  if (animSel) animSel.addEventListener('change', (e) => saveStylePrefs({ lyricsAnim: e.target.value }));

  const iconGrid = document.getElementById('appIconGrid');
  if (iconGrid) {
    iconGrid.addEventListener('click', (e) => {
      const b = e.target.closest('[data-icon-id]');
      if (!b) return;
      const iconId = b.dataset.iconId;
      const normId = (iconId === 'classic' || iconId === 'emerald') ? 'default' : iconId;
      saveStylePrefs({ appIcon: normId });
      if (window.ThemeManager && typeof window.ThemeManager.setAppIcon === 'function') {
        window.ThemeManager.setAppIcon(normId);
        return;
      }
      if (window.AndroidApp && typeof window.AndroidApp.setAppIcon === 'function') {
        try { window.AndroidApp.setAppIcon(normId); } catch (_) {}
      }
      if (window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === 'function') {
        try { window.__TAURI__.core.invoke('set_app_icon', { iconId: normId }).catch(() => {}); } catch (_) {}
      }
      if (typeof showToast === 'function') showToast('Ikon aplikasi dipilih: ' + normId);
    });
  }
})();
