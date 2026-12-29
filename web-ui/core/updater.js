
(function () {
  const CURRENT_APP_VERSION = '0.4.4.4.8';
  const GH_REPO = 'Ruselmi/rushtune';
  const GH_LATEST_URL = 'https://api.github.com/repos/' + GH_REPO + '/releases/latest';
  const GH_CACHE_KEY = 'rushtune_gh_update_cache';
  const GH_CACHE_TIME_KEY = 'rushtune_gh_update_time';
  const AUTO_UPDATE_KEY = 'rushtune_auto_update';
  const UPDATE_NOTIF_KEY = 'rushtune_update_notif';
  const SPEED_DIAL_PINS_KEY = 'rushtune_speed_dial_pins';
  const WRAPPED_PROMO_DISMISSED_KEY = 'rushtune_wrapped_promo_dismissed';

  // ---------------- SETTINGS SUBPAGE ROUTER (DESKTOP SPLIT-PANE + MOBILE HUB) ----------------
  const DESKTOP_SPLIT_MQ = 960;
  function isDesktopSplit() { return (window.innerWidth || 0) >= DESKTOP_SPLIT_MQ; }
  function markSelectedHubItem(subId) {
    document.querySelectorAll('#settingsHubView [data-open-subpage]').forEach(btn => {
      btn.classList.toggle('is-selected', btn.getAttribute('data-open-subpage') === subId);
    });
  }
  function openSettingsSubpage(subId) {
    const hub = document.getElementById('settingsHubView');
    const pages = document.querySelectorAll('#view-settings .settings-subpage');
    if (hub) hub.style.display = isDesktopSplit() ? '' : 'none';
    pages.forEach(p => p.classList.toggle('active', p.id === subId));
    markSelectedHubItem(subId);
    if (!isDesktopSplit()) {
      const mainEl = document.querySelector('main') || document.getElementById('view-settings');
      if (mainEl) mainEl.scrollTop = 0;
      try { window.scrollTo(0, 0); } catch (e) {}
    }
    if (subId === 'sub-updater' && window.RushTuneUpdater) {
      window.RushTuneUpdater.refreshInfo();
    }
  }
  function closeSettingsSubpage() {
    if (isDesktopSplit()) return;
    const hub = document.getElementById('settingsHubView');
    document.querySelectorAll('#view-settings .settings-subpage').forEach(p => p.classList.remove('active'));
    if (hub) hub.style.display = '';
    markSelectedHubItem('');
    syncAccountHubSummary();
  }
  function syncSettingsLayoutForViewport() {
    const hub = document.getElementById('settingsHubView');
    const activePage = document.querySelector('#view-settings .settings-subpage.active');
    if (isDesktopSplit()) {
      if (hub) hub.style.display = '';
      if (!activePage) openSettingsSubpage('sub-appearance');
      else markSelectedHubItem(activePage.id);
    } else if (activePage) {
      if (hub) hub.style.display = 'none';
    } else if (hub) {
      hub.style.display = '';
    }
  }
  window.openSettingsSubpage = openSettingsSubpage;
  window.closeSettingsSubpage = closeSettingsSubpage;
  window.addEventListener('resize', syncSettingsLayoutForViewport);
  syncSettingsLayoutForViewport();

  function syncAccountHubSummary() {
    const nameEl = document.getElementById('settingsUserName');
    const badgeEl = document.getElementById('settingsUserBadge');
    const avatarEl = document.getElementById('settingsUserAvatar');
    const hubName = document.getElementById('settingsHubAccountName');
    const hubStatus = document.getElementById('settingsHubAccountStatus');
    const hubAvatar = document.getElementById('settingsHubAvatar');
    if (hubName && nameEl) hubName.textContent = nameEl.textContent || 'Akun RushTune';
    if (hubStatus && badgeEl) hubStatus.textContent = badgeEl.textContent + ' · Kelola Google/YT Music & PIN';
    if (hubAvatar && avatarEl) hubAvatar.textContent = (avatarEl.textContent || 'R').slice(0, 1);
  }

  document.addEventListener('click', (e) => {
    const openBtn = e.target.closest('[data-open-subpage]');
    if (openBtn) {
      e.preventDefault();
      openSettingsSubpage(openBtn.getAttribute('data-open-subpage'));
      return;
    }
    const closeBtn = e.target.closest('[data-close-subpage]');
    if (closeBtn) {
      e.preventDefault();
      closeSettingsSubpage();
    }
  });

  // Material You system toggle
  const mySysToggle = document.getElementById('settingMaterialYouSystem');
  if (mySysToggle) {
    mySysToggle.addEventListener('change', (e) => {
      if (typeof saveUiTheme === 'function') {
        saveUiTheme({ materialYouSystem: e.target.checked });
      }
      if (typeof showToast === 'function') {
        showToast(e.target.checked ? 'Material You sistem diaktifkan' : 'Kembali ke palet manual');
      }
    });
  }

  // Google Login extra tokens handler (Metrolist parity)
  window.onNativeYtLoginTokens = function (jsonStr) {
    try {
      const t = JSON.parse(jsonStr || '{}');
      if (t.visitorData) localStorage.setItem('rushtune_yt_visitor_data', t.visitorData);
      if (t.dataSyncId) localStorage.setItem('rushtune_yt_datasync_id', t.dataSyncId);
      if (t.sessionIndex !== undefined && t.sessionIndex !== '') localStorage.setItem('rushtune_yt_session_index', String(t.sessionIndex));
    } catch (e) {}
  };

  // ---------------- GITHUB DIRECT UPDATER ----------------
  function compareSemver(a, b) {
    const parse = s => String(s || '').trim().replace(/^v/i, '').split('-')[0].split('.').map(x => parseInt(x.replace(/\D/g, ''), 10) || 0);
    const pa = parse(a), pb = parse(b);
    for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
      const va = pa[i] || 0, vb = pb[i] || 0;
      if (va !== vb) return va > vb ? 1 : -1;
    }
    return 0;
  }

  let latestUpdateInfo = null;
  // Versi yang benar-benar terpasang (Android: baca ulang dari PackageManager via bridge,
  // jangan andalkan cache/konstanta yang bisa basi setelah update terpasang).
  function getLiveAppVersion() {
    if (window.AndroidApp && typeof window.AndroidApp.getAppVersionInfo === 'function') {
      try {
        const v = JSON.parse(window.AndroidApp.getAppVersionInfo());
        if (v && v.versionName) return String(v.versionName).replace(/^v/i, '');
      } catch (_) {}
    }
    return CURRENT_APP_VERSION;
  }
  window.getLiveAppVersion = getLiveAppVersion;
  function renderUpdateResult(info) {
    latestUpdateInfo = info;
    const liveVer = getLiveAppVersion();
    const statusTitle = document.getElementById('updaterStatusTitle');
    const statusDesc = document.getElementById('updaterStatusDesc');
    const installBtn = document.getElementById('btnInstallGitHubUpdate');
    const changelogBtn = document.getElementById('btnToggleUpdaterChangelog');
    const changelogBox = document.getElementById('updaterChangelogBox');
    const banner = document.getElementById('settingsUpdateBanner');
    const bannerTitle = document.getElementById('settingsUpdateBannerTitle');
    const bannerDesc = document.getElementById('settingsUpdateBannerDesc');
    const dot = document.getElementById('settingsUpdateDot');
    const hubDesc = document.getElementById('settingsHubUpdaterDesc');
    const showNotif = localStorage.getItem(UPDATE_NOTIF_KEY) !== '0';

    if (!info || !info.ok) {
      if (statusTitle) statusTitle.textContent = 'Gagal memeriksa pembaruan';
      if (statusDesc) {
        statusDesc.textContent = ((info && info.error) || 'Periksa koneksi internet Anda.') + ' — Anda tetap bisa membuka halaman rilis GitHub langsung.';
      }
      if (installBtn) {
        installBtn.style.display = '';
        installBtn.textContent = 'Buka Rilis GitHub';
      }
      return;
    }
    if (installBtn) installBtn.textContent = 'Unduh & Pasang Pembaruan';
    // Bandingkan rilis terhadap versi terpasang saat ini (liveVer), bukan currentVersion dari cache.
    const isActuallyNewer = !!(info.latestVersion && compareSemver(info.latestVersion, liveVer) > 0);
    const assetReady = !!info.downloadUrl;
    if (isActuallyNewer) {
      const sizeMb = info.assetSize ? (' · ' + (info.assetSize / (1024 * 1024)).toFixed(1) + ' MB') : '';
      if (statusTitle) statusTitle.textContent = 'Versi baru tersedia: v' + info.latestVersion;
      if (statusDesc) {
        statusDesc.textContent = info.assetError
          ? info.assetError
          : ('Asset: ' + (info.assetName || info.tagName) + sizeMb + ' · Terpasang: v' + liveVer);
      }
      if (installBtn) {
        installBtn.style.display = assetReady ? '' : 'none';
        installBtn.textContent = info.assetError ? 'Aset APK Tidak Tersedia' : 'Unduh & Pasang Pembaruan';
      }
      if (changelogBtn && info.releaseNotes) changelogBtn.style.display = '';
      if (changelogBox) changelogBox.textContent = info.releaseNotes || '';
      if (dot) dot.classList.add('visible');
      const topPill = document.getElementById('btnTopUpdatePill');
      const topPillText = document.getElementById('topUpdatePillText');
      if (topPill) topPill.style.display = 'inline-flex';
      if (topPillText && !window._updateDownloading) topPillText.textContent = 'v' + info.latestVersion;
      if (hubDesc) hubDesc.textContent = 'Versi v' + info.latestVersion + ' tersedia untuk dipasang';
      if (banner && showNotif) {
        banner.classList.add('visible');
        if (bannerTitle) bannerTitle.textContent = 'RushTune v' + info.latestVersion + ' tersedia';
        if (bannerDesc) bannerDesc.textContent = 'Unduh & pasang langsung dari server GitHub.';
      }
      // Auto-download update (sekali per versi) jika opsi pembaruan otomatis aktif
      if (
        localStorage.getItem(AUTO_UPDATE_KEY) !== '0' &&
        assetReady &&
        !info.assetError &&
        info.downloadUrl &&
        !window._updateDownloading &&
        window.AndroidApp &&
        typeof window.AndroidApp.downloadAndInstallUpdate === 'function'
      ) {
        const autoKey = 'rushtune_auto_dl_' + String(info.latestVersion || '');
        if (!sessionStorage.getItem(autoKey)) {
          try { sessionStorage.setItem(autoKey, '1'); } catch (_) {}
          window.AndroidApp.downloadAndInstallUpdate(info.downloadUrl, info.assetName || ('RushTune-v' + info.latestVersion + '.apk'));
        }
      }
    } else {
      if (statusTitle) statusTitle.textContent = 'Aplikasi sudah versi terbaru (v' + liveVer + ')';
      if (statusDesc) statusDesc.textContent = 'Rilis terbaru di GitHub: v' + (info.latestVersion || liveVer) + '. Tidak ada yang perlu dipasang.';
      if (installBtn) installBtn.style.display = 'none';
      // Bersihkan kunci auto-download usang agar tidak memicu unduhan ulang versi yang sudah terpasang.
      try {
        Object.keys(sessionStorage).forEach(k => { if (k.indexOf('rushtune_auto_dl_') === 0) sessionStorage.removeItem(k); });
      } catch (_) {}
      if (changelogBtn && info.releaseNotes) changelogBtn.style.display = '';
      if (changelogBox) changelogBox.textContent = info.releaseNotes || '';
      if (dot) dot.classList.remove('visible');
      if (banner) banner.classList.remove('visible');
      const topPill = document.getElementById('btnTopUpdatePill');
      if (topPill && !window._updateDownloading) topPill.style.display = 'none';
      if (hubDesc) hubDesc.textContent = 'Versi terbaru terpasang (v' + liveVer + ')';
    }
  }

  window.onGitHubUpdateResult = function (jsonStr) {
    try { renderUpdateResult(JSON.parse(jsonStr)); } catch (e) {}
  };

  window.onUpdateDownloadProgress = function (pct, status, msg) {
    const p = Math.max(0, Math.min(100, Number(pct) || 0));
    const st = String(status || '');
    window._updateDownloading = st === 'downloading';
    const wrap = document.getElementById('updaterProgressWrap');
    const fill = document.getElementById('updaterProgressFill');
    const text = document.getElementById('updaterProgressText');
    if (wrap) wrap.classList.add('visible');
    if (fill) fill.style.width = p + '%';
    if (text) text.textContent = msg || ('Mengunduh... ' + p + '%');

    const topPill = document.getElementById('btnTopUpdatePill');
    const topRing = document.getElementById('topUpdateRingCircle');
    const topBar = document.getElementById('topUpdateLinearFill');
    const topTxt = document.getElementById('topUpdatePillText');
    const pillLabels = { ready: 'Pasang', install_prompt: 'Pasang', permission: 'Izin', error: 'Gagal', uptodate: 'Terbaru' };
    if (topPill) {
      topPill.style.display = (st === 'uptodate') ? 'none' : 'inline-flex';
      topPill.classList.toggle('is-downloading', st === 'downloading');
      topPill.classList.toggle('is-error', st === 'error');
    }
    if (topRing) topRing.setAttribute('stroke-dashoffset', String(44 - (44 * p / 100)));
    if (topBar) topBar.style.width = p + '%';
    if (topTxt) topTxt.textContent = pillLabels[st] || (p + '%');

    // Error atau ternyata sudah versi terbaru: izinkan percobaan berikutnya (jangan terkunci sesi).
    if (st === 'error' || st === 'uptodate') {
      try {
        Object.keys(sessionStorage).forEach(k => { if (k.indexOf('rushtune_auto_dl_') === 0) sessionStorage.removeItem(k); });
      } catch (_) {}
    }
    if (st === 'uptodate') {
      try { RushTuneUpdater.check(true); } catch (_) {}
    }
  };

  const RushTuneUpdater = {
    refreshInfo() {
      const verEl = document.getElementById('updaterCurrentVersionLabel');
      const archEl = document.getElementById('updaterCurrentArchLabel');
      const chRow = document.getElementById('updaterChannelRow');
      const chSel = document.getElementById('selectApkUpdateChannel');
      const chStatus = document.getElementById('updaterSigningStatus');
      if (window.AndroidApp && typeof window.AndroidApp.getAppVersionInfo === 'function') {
        try {
          const v = JSON.parse(window.AndroidApp.getAppVersionInfo());
          if (verEl) verEl.textContent = 'RushTune v' + (v.versionName || CURRENT_APP_VERSION);
          if (archEl) archEl.textContent = 'Android · Arsitektur: ' + (v.arch || 'arm64-v8a');
        } catch (e) {}
        if (chRow) chRow.style.display = '';
        if (typeof window.AndroidApp.getApkSigningChannel === 'function') {
          try {
            const c = JSON.parse(window.AndroidApp.getApkSigningChannel());
            if (chSel) chSel.value = c.preferred || 'auto';
            if (chStatus) {
              const detLbl = c.detected === 'signed' ? 'Signed Resmi' : 'Unsigned/Custom';
              const effLbl = c.effective === 'signed' ? 'Signed' : 'Unsigned';
              chStatus.textContent = `Terpasang: ${detLbl} · Unduh: ${effLbl}`;
            }
          } catch (e) {}
        }
        return;
      }
      if (chRow) chRow.style.display = 'none';
      if (verEl) verEl.textContent = 'RushTune v' + CURRENT_APP_VERSION;
      if (archEl) archEl.textContent = 'Windows / Web · x64';
    },
    async check(forceRefresh) {
      const statusTitle = document.getElementById('updaterStatusTitle');
      if (statusTitle) statusTitle.textContent = 'Memeriksa pembaruan GitHub...';
      if (window.AndroidApp && typeof window.AndroidApp.checkGitHubUpdate === 'function') {
        window.AndroidApp.checkGitHubUpdate(!!forceRefresh);
        return;
      }
      const now = Date.now();
      const last = Number(localStorage.getItem(GH_CACHE_TIME_KEY) || 0);
      const cached = localStorage.getItem(GH_CACHE_KEY);
      if (!forceRefresh && cached && (now - last) < 2 * 60 * 60 * 1000) {
        try { renderUpdateResult(JSON.parse(cached)); return; } catch (e) {}
      }
      try {
        const res = await fetch(GH_LATEST_URL, { headers: { Accept: 'application/vnd.github+json' } });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const rel = await res.json();
        const latestVer = String(rel.tag_name || CURRENT_APP_VERSION).replace(/^v/i, '');
        const assets = Array.isArray(rel.assets) ? rel.assets : [];
        const exeAsset = assets.find(a => String(a.name || '').toLowerCase().endsWith('.exe')) || assets[0];
        const info = {
          ok: true,
          hasUpdate: compareSemver(latestVer, CURRENT_APP_VERSION) > 0,
          currentVersion: CURRENT_APP_VERSION,
          latestVersion: latestVer,
          tagName: rel.tag_name,
          releaseNotes: rel.body || '',
          htmlUrl: rel.html_url || ('https://github.com/' + GH_REPO + '/releases/latest'),
          downloadUrl: exeAsset ? exeAsset.browser_download_url : '',
          assetName: exeAsset ? exeAsset.name : '',
          assetSize: exeAsset ? exeAsset.size : 0
        };
        localStorage.setItem(GH_CACHE_KEY, JSON.stringify(info));
        localStorage.setItem(GH_CACHE_TIME_KEY, String(now));
        renderUpdateResult(info);
      } catch (err) {
        renderUpdateResult({ ok: false, error: err.message || 'Gagal menghubungi GitHub' });
      }
    },
    install() {
      if (!latestUpdateInfo || !latestUpdateInfo.downloadUrl) {
        window.open((latestUpdateInfo && latestUpdateInfo.htmlUrl) || ('https://github.com/' + GH_REPO + '/releases/latest'), '_blank');
        return;
      }
      if (!latestUpdateInfo.downloadUrl && latestUpdateInfo.assetError) {
        if (typeof showToast === 'function') showToast(latestUpdateInfo.assetError, 4000);
        return;
      }
      if (window.AndroidApp && typeof window.AndroidApp.downloadAndInstallUpdate === 'function') {
        window.AndroidApp.downloadAndInstallUpdate(latestUpdateInfo.downloadUrl, latestUpdateInfo.assetName || 'RushTune-update.apk');
      } else {
        window.open(latestUpdateInfo.downloadUrl, '_blank');
        if (typeof showToast === 'function') showToast('Mengunduh ' + (latestUpdateInfo.assetName || 'pembaruan') + '...');
      }
    },
    /** Ditekan dari pill atas saat APK sudah siap diunduh / izin sudah diberikan. */
    installReady() {
      if (latestUpdateInfo && latestUpdateInfo.downloadUrl) {
        RushTuneUpdater.install();
      } else {
        RushTuneUpdater.check(true);
      }
    }
  };
  window.RushTuneUpdater = RushTuneUpdater;

  const btnCheck = document.getElementById('btnCheckGitHubUpdate');
  if (btnCheck) btnCheck.addEventListener('click', () => RushTuneUpdater.check(true));
  const selChannel = document.getElementById('selectApkUpdateChannel');
  if (selChannel) {
    selChannel.addEventListener('change', (e) => {
      const val = e.target.value || 'auto';
      if (window.AndroidApp && typeof window.AndroidApp.setApkUpdateChannel === 'function') {
        try { window.AndroidApp.setApkUpdateChannel(val); } catch (_) {}
      }
      RushTuneUpdater.refreshInfo();
      if (typeof showToast === 'function') {
        const msg = val === 'auto'
          ? 'Kanal update: Otomatis mengikuti tanda tangan app'
          : `Kanal update diubah ke ${val === 'signed' ? 'Signed Resmi' : 'Unsigned'} (uninstall 1× jika beda tanda tangan)`;
        showToast(msg, 4000);
      }
      RushTuneUpdater.check(true);
    });
  }
  const btnInstall = document.getElementById('btnInstallGitHubUpdate');
  if (btnInstall) btnInstall.addEventListener('click', () => RushTuneUpdater.install());
  const btnLog = document.getElementById('btnToggleUpdaterChangelog');
  if (btnLog) btnLog.addEventListener('click', () => {
    const box = document.getElementById('updaterChangelogBox');
    if (box) box.classList.toggle('visible');
  });
  const chkAuto = document.getElementById('checkAutoUpdate');
  if (chkAuto) {
    chkAuto.checked = localStorage.getItem(AUTO_UPDATE_KEY) !== '0';
    chkAuto.addEventListener('change', e => localStorage.setItem(AUTO_UPDATE_KEY, e.target.checked ? '1' : '0'));
  }
  const chkNotif = document.getElementById('checkUpdateNotifications');
  if (chkNotif) {
    chkNotif.checked = localStorage.getItem(UPDATE_NOTIF_KEY) !== '0';
    chkNotif.addEventListener('change', e => localStorage.setItem(UPDATE_NOTIF_KEY, e.target.checked ? '1' : '0'));
  }
  setTimeout(() => {
    syncAccountHubSummary();
    RushTuneUpdater.refreshInfo();
    if (localStorage.getItem(AUTO_UPDATE_KEY) !== '0') RushTuneUpdater.check(false);
  }, 4500);

  // ---------------- WRAPPED STORY MODE: bridge ke core/rewind-story.js ----------------
  // Mesin story baru (slide dinamis dari data Rewind asli, animasi, grafik, suara
  // WebAudio) ada di core/rewind-story.js. Di sini hanya fitur pendampingnya:
  // data cadangan, putar lagu top, buat playlist, dan salin ringkasan.
  (function () {
    function gatherWrappedData() {
      const stats = window.__rtRewindStats || null;
      if (stats && Array.isArray(stats.topTracks)) return stats;
      let hist = [];
      try { hist = JSON.parse(localStorage.getItem('rushtify_history') || localStorage.getItem('rush_history') || '[]'); } catch (_) { hist = []; }
      if (!Array.isArray(hist)) hist = [];
      const counts = {};
      const artistCounts = {};
      hist.forEach(t => {
        if (!t || !t.title) return;
        const k = (t.id || t.title) + '|' + (t.artist || '');
        counts[k] = counts[k] || { track: t, plays: 0 };
        counts[k].plays++;
        const a = t.artist || 'Tidak diketahui';
        artistCounts[a] = (artistCounts[a] || 0) + 1;
      });
      const topTracks = Object.values(counts).sort((a, b) => b.plays - a.plays).slice(0, 10).map(x => ({
        id: x.track.id, title: x.track.title, artist: x.track.artist || 'RushTune',
        thumbnail: x.track.thumbnail || x.track.cover || '/icon-512.png', plays: x.plays
      }));
      const topArtists = Object.entries(artistCounts).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, plays]) => ({ name, plays }));
      return {
        year: new Date().getFullYear(),
        hasData: hist.length > 0,
        totalPlays: hist.length,
        totalMinutes: Math.round(hist.length * 3.5),
        uniqueSongs: Object.keys(counts).length,
        uniqueArtists: Object.keys(artistCounts).length,
        topTrack: topTracks[0] || { title: 'Putar lebih banyak lagu', artist: 'RushTune', thumbnail: '/icon-512.png', plays: 0 },
        topTracks,
        topArtist: topArtists[0] || { name: 'RushTune', plays: 0 },
        topArtists
      };
    }
    function topPlayable() {
      const d = gatherWrappedData();
      return (d.topTracks || []).slice(0, 10);
    }
    window.RushTuneWrappedStoryExtras = {
      gatherWrappedData: gatherWrappedData,
      playTrack: function (idx) {
        const tracks = topPlayable();
        const t = tracks[idx];
        if (!t) return;
        if (window.player && typeof window.player.playQueue === 'function') window.player.playQueue(tracks, idx);
        else if (typeof window.handleTrackClick === 'function') window.handleTrackClick(t, tracks, idx, true);
      },
      playAll: function () {
        const tracks = topPlayable();
        if (!tracks.length) {
          if (typeof window.showToast === 'function') window.showToast('Putar beberapa lagu dulu untuk memutar Top Lagu Wrapped.');
          return;
        }
        if (window.player && typeof window.player.playQueue === 'function') window.player.playQueue(tracks, 0);
        else if (typeof window.handleTrackClick === 'function') window.handleTrackClick(tracks[0], tracks, 0, true);
        if (window.RushTuneWrappedStory && typeof window.RushTuneWrappedStory.close === 'function') window.RushTuneWrappedStory.close();
      },
      copySummary: function () {
        const data = gatherWrappedData();
        const top = (data.topTracks && data.topTracks[0]) ? data.topTracks[0].title + ' - ' + data.topTracks[0].artist : '-';
        const txt = ['RushTune Wrapped ' + data.year, '- Total: ' + (data.totalMinutes || 0) + ' menit (' + (data.totalPlays || 0) + ' putar)', '- Lagu #1: ' + top, '- Artis #1: ' + ((data.topArtist && data.topArtist.name) || '-')].join(String.fromCharCode(10));
        try { navigator.clipboard.writeText(txt); } catch (_) {}
        if (typeof window.showToast === 'function') window.showToast('Ringkasan Wrapped disalin!');
      },
      createPlaylist: function () {
        const data = gatherWrappedData();
        const tracks = (data.topTracks || []).slice(0, 30);
        if (!tracks.length) {
          if (typeof window.showToast === 'function') window.showToast('Putar beberapa lagu dulu untuk membuat playlist Wrapped.');
          return;
        }
        try {
          const key = 'rushtify_playlists';
          const list = JSON.parse(localStorage.getItem(key) || '[]');
          const name = 'RushTune Wrapped ' + data.year;
          const filtered = list.filter(p => p && p.name !== name);
          filtered.unshift({
            id: 'wrapped_' + data.year,
            name: name,
            description: 'Lagu paling sering diputar tahun ' + data.year,
            tracks: tracks,
            createdAt: Date.now()
          });
          localStorage.setItem(key, JSON.stringify(filtered));
          if (typeof window.showToast === 'function') window.showToast('Playlist "' + name + '" dibuat (' + tracks.length + ' lagu)!');
        } catch (e) {
          if (typeof window.showToast === 'function') window.showToast('Gagal menyimpan playlist Wrapped.');
        }
      }
    };
  })();

  // ---------------- HOME: SPEED DIAL + FORGOTTEN + WRAPPED PROMO ----------------
  const RushTuneHomeEnhancer = {
    getPins() {
      try { return JSON.parse(localStorage.getItem(SPEED_DIAL_PINS_KEY) || '[]'); } catch (e) { return []; }
    },
    togglePin(track) {
      if (!track || !track.id) return;
      const pins = this.getPins();
      const idx = pins.findIndex(p => p && p.id === track.id);
      if (idx >= 0) pins.splice(idx, 1);
      else pins.unshift({ id: track.id, title: track.title, artist: track.artist || '', thumbnail: track.thumbnail || track.cover || '' });
      localStorage.setItem(SPEED_DIAL_PINS_KEY, JSON.stringify(pins.slice(0, 12)));
      this.render();
    },
    dismissWrappedPromo() {
      localStorage.setItem(WRAPPED_PROMO_DISMISSED_KEY, String(new Date().getFullYear()));
      const el = document.getElementById('homeWrappedPromoCard');
      if (el) el.style.display = 'none';
    },
    playItem(track, list, idx) {
      if (!track) return;
      if (typeof window.handleTrackClick === 'function') {
        window.handleTrackClick(track, Array.isArray(list) ? list : [track], typeof idx === 'number' ? idx : 0, true);
      } else if (window.player && typeof window.player.playTrack === 'function') {
        window.player.playTrack(track);
      } else if (typeof window.playTrack === 'function') {
        window.playTrack(track);
      }
    },
    render() {
      const promo = document.getElementById('homeWrappedPromoCard');
      if (promo) {
        const dismissed = localStorage.getItem(WRAPPED_PROMO_DISMISSED_KEY) === String(new Date().getFullYear());
        promo.style.display = dismissed ? 'none' : 'flex';
      }
      let hist = [];
      try { hist = JSON.parse(localStorage.getItem('rushtify_history') || localStorage.getItem('rush_history') || '[]'); } catch (e) {}
      let favs = [];
      try { favs = JSON.parse(localStorage.getItem('rushtify_favorites') || '[]'); } catch (e) {}
      const queue = (window.player && Array.isArray(window.player.queue)) ? window.player.queue : [];
      const pins = this.getPins();
      const seen = new Set();
      const seenKeys = new Set();
      // Kunci lagu sama beda id (riwayat vs favorit): judul+artis ternormalisasi
      // (lowercase, tanpa diakritik/tanda baca/isi kurung, potong di feat./ft.).
      const normPart = (s) => String(s || '')
        .toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
        .replace(/\b(feat|ft|featuring)\b.*$/, ' ')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
      const speedItems = [];
      const addItem = (t, pinned) => {
        if (!t || !t.id || seen.has(t.id) || speedItems.length >= 36) return;
        const titleKey = normPart(t.title);
        const songKey = titleKey ? titleKey + '|' + normPart(t.artist) : '';
        if (songKey && seenKeys.has(songKey)) return;
        seen.add(t.id);
        if (songKey) seenKeys.add(songKey);
        speedItems.push({ track: t, pinned });
      };
      pins.forEach(p => addItem(p, true));
      hist.forEach(h => addItem(h, false));
      favs.forEach(f => addItem(f, false));
      queue.forEach(q => addItem(q, false));

      const sdSection = document.getElementById('homeSpeedDialSection');
      const sdGrid = document.getElementById('homeSpeedDialGrid');
      if (sdSection && sdGrid && speedItems.length >= 3) {
        sdSection.style.display = '';
        sdGrid.classList.add('home-speed-dial-carousel');
        sdGrid.innerHTML = '';

        const allTracks = speedItems.map(x => x.track);
        const pageSize = 9;
        const pageCount = Math.min(4, Math.ceil(speedItems.length / pageSize));
        for (let p = 0; p < pageCount; p++) {
          const pageEl = document.createElement('div');
          pageEl.className = 'speed-dial-page';
          const slice = speedItems.slice(p * pageSize, (p + 1) * pageSize);
          slice.forEach(({ track, pinned }, localIdx) => {
            const globalIdx = p * pageSize + localIdx;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'speed-dial-card';
            const img = document.createElement('img');
            img.onerror = () => { img.onerror = null; img.src = '/icon-512.png'; };
            img.src = track.thumbnail || track.cover || '/icon-512.png';
            img.alt = track.title || '';
            img.loading = 'lazy';
            const label = document.createElement('span');
            label.className = 'speed-dial-overlay';
            label.textContent = track.title || '';
            const pin = document.createElement('span');
            pin.className = 'speed-dial-pin' + (pinned ? ' pinned' : '');
            pin.title = pinned ? 'Lepas pin' : 'Pin ke Speed Dial';
            pin.textContent = pinned ? '★' : '☆';
            pin.addEventListener('click', (ev) => {
              ev.stopPropagation();
              this.togglePin(track);
            });
            btn.appendChild(img);
            btn.appendChild(label);
            btn.appendChild(pin);
            btn.addEventListener('click', () => this.playItem(track, allTracks, globalIdx));
            pageEl.appendChild(btn);
          });
          sdGrid.appendChild(pageEl);
        }

        let dotsEl = document.getElementById('homeSpeedDialDots');
        if (!dotsEl) {
          dotsEl = document.createElement('div');
          dotsEl.id = 'homeSpeedDialDots';
          dotsEl.className = 'speed-dial-dots';
          sdGrid.parentNode.insertBefore(dotsEl, sdGrid.nextSibling);
        }
        if (pageCount > 1) {
          dotsEl.style.display = 'flex';
          dotsEl.innerHTML = '';
          for (let i = 0; i < pageCount; i++) {
            const d = document.createElement('button');
            d.type = 'button';
            d.className = 'speed-dial-dot' + (i === 0 ? ' active' : '');
            d.setAttribute('aria-label', 'Halaman Speed Dial ' + (i + 1));
            d.addEventListener('click', () => {
              const w = sdGrid.clientWidth || 1;
              sdGrid.scrollTo({ left: i * w, behavior: 'smooth' });
            });
            dotsEl.appendChild(d);
          }
          if (!sdGrid._dotsScrollBound) {
            sdGrid._dotsScrollBound = true;
            sdGrid.addEventListener('scroll', () => {
              if (sdGrid._rafPending) return;
              sdGrid._rafPending = true;
              requestAnimationFrame(() => {
                sdGrid._rafPending = false;
                const dWrap = document.getElementById('homeSpeedDialDots');
                if (!dWrap) return;
                const w = sdGrid.clientWidth || 1;
                const idx = Math.round(sdGrid.scrollLeft / w);
                dWrap.querySelectorAll('.speed-dial-dot').forEach((dot, di) => {
                  dot.classList.toggle('active', di === idx);
                });
              });
            }, { passive: true });
          }
        } else {
          dotsEl.style.display = 'none';
        }
      } else if (sdSection) {
        sdSection.style.display = 'none';
      }

      // Forgotten favorites: tracks played older than the latest 8 plays
      const fgSection = document.getElementById('homeForgottenSection');
      const fgRow = document.getElementById('homeForgottenRow');
      if (fgSection && fgRow) {
        const recentIds = new Set(hist.slice(0, 8).map(x => x && x.id));
        const olderMap = new Map();
        hist.slice(8).forEach(x => {
          if (x && x.id && !recentIds.has(x.id) && !olderMap.has(x.id)) olderMap.set(x.id, x);
        });
        const forgotten = Array.from(olderMap.values()).slice(0, 10);
        if (forgotten.length >= 2) {
          fgSection.style.display = '';
          fgRow.innerHTML = '';
          forgotten.forEach(t => {
            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'home-forgotten-card';
            const img = document.createElement('img');
            img.onerror = () => { img.onerror = null; img.src = '/icon-512.png'; };
            img.src = t.thumbnail || t.cover || '/icon-512.png';
            img.alt = t.title || '';
            img.loading = 'lazy';
            const title = document.createElement('span');
            title.className = 'home-forgotten-title';
            title.textContent = t.title || '';
            const artist = document.createElement('span');
            artist.className = 'home-forgotten-artist';
            artist.textContent = t.artist || '';
            card.appendChild(img);
            card.appendChild(title);
            card.appendChild(artist);
            card.addEventListener('click', () => this.playItem(t));
            fgRow.appendChild(card);
          });
        } else {
          fgSection.style.display = 'none';
        }
      }
    }
  };
  window.RushTuneHomeEnhancer = RushTuneHomeEnhancer;
  setTimeout(() => RushTuneHomeEnhancer.render(), 1200);
})();
