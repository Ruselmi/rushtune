
(function () {
  const CURRENT_APP_VERSION = '0.4.4.4.3';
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
  function renderUpdateResult(info) {
    latestUpdateInfo = info;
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
    const isActuallyNewer = !!(info.hasUpdate && info.latestVersion && compareSemver(info.latestVersion, info.currentVersion || CURRENT_APP_VERSION) > 0);
    if (isActuallyNewer) {
      const sizeMb = info.assetSize ? (' · ' + (info.assetSize / (1024 * 1024)).toFixed(1) + ' MB') : '';
      if (statusTitle) statusTitle.textContent = 'Versi baru tersedia: v' + info.latestVersion;
      if (statusDesc) statusDesc.textContent = 'Asset: ' + (info.assetName || info.tagName) + sizeMb;
      if (installBtn) installBtn.style.display = '';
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
      if (statusTitle) statusTitle.textContent = 'Aplikasi sudah versi terbaru (v' + (info.currentVersion || CURRENT_APP_VERSION) + ')';
      if (statusDesc) statusDesc.textContent = 'Rilis terbaru di GitHub: v' + (info.latestVersion || CURRENT_APP_VERSION);
      if (installBtn) installBtn.style.display = 'none';
      if (changelogBtn && info.releaseNotes) changelogBtn.style.display = '';
      if (changelogBox) changelogBox.textContent = info.releaseNotes || '';
      if (dot) dot.classList.remove('visible');
      if (banner) banner.classList.remove('visible');
      const topPill = document.getElementById('btnTopUpdatePill');
      if (topPill && !window._updateDownloading) topPill.style.display = 'none';
      if (hubDesc) hubDesc.textContent = 'Versi terbaru terpasang (v' + (info.currentVersion || CURRENT_APP_VERSION) + ')';
    }
  }

  window.onGitHubUpdateResult = function (jsonStr) {
    try { renderUpdateResult(JSON.parse(jsonStr)); } catch (e) {}
  };

  window.onUpdateDownloadProgress = function (pct, status, msg) {
    const p = Math.max(0, Math.min(100, Number(pct) || 0));
    window._updateDownloading = status === 'downloading';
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
    if (topPill) {
      topPill.style.display = 'inline-flex';
      topPill.classList.toggle('is-downloading', status === 'downloading');
    }
    if (topRing) topRing.setAttribute('stroke-dashoffset', String(44 - (44 * p / 100)));
    if (topBar) topBar.style.width = p + '%';
    if (topTxt) topTxt.textContent = status === 'ready' ? 'Pasang' : (status === 'error' ? 'Gagal' : (p + '%'));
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
      if (window.AndroidApp && typeof window.AndroidApp.downloadAndInstallUpdate === 'function') {
        window.AndroidApp.downloadAndInstallUpdate(latestUpdateInfo.downloadUrl, latestUpdateInfo.assetName || 'RushTune-update.apk');
      } else {
        window.open(latestUpdateInfo.downloadUrl, '_blank');
        if (typeof showToast === 'function') showToast('Mengunduh ' + (latestUpdateInfo.assetName || 'pembaruan') + '...');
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

  // ---------------- WRAPPED STORY MODE (METROLIST 10-SLIDE) ----------------
  function gatherWrappedData() {
    const stats = (typeof currentRewindStats !== 'undefined' && currentRewindStats) ? currentRewindStats : null;
    if (stats) return stats;
    const hist = JSON.parse(localStorage.getItem('rushtify_history') || localStorage.getItem('rush_history') || '[]');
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

  function escapeHtmlStory(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  const RushTuneWrappedStory = {
    slides: [],
    topTracks: [],
    idx: 0,
    muted: false,
    playTrack(idx) {
      const t = this.topTracks[idx];
      if (!t) return;
      if (window.player && typeof window.player.playQueue === 'function') window.player.playQueue(this.topTracks, idx);
      else if (typeof window.handleTrackClick === 'function') window.handleTrackClick(t, this.topTracks, idx, true);
    },
    playAll() {
      if (!this.topTracks.length) return;
      if (window.player && typeof window.player.playQueue === 'function') window.player.playQueue(this.topTracks, 0);
      else if (typeof window.handleTrackClick === 'function') window.handleTrackClick(this.topTracks[0], this.topTracks, 0, true);
      this.close();
    },
    copySummary() {
      const data = gatherWrappedData();
      const top = (data.topTracks && data.topTracks[0]) ? data.topTracks[0].title + ' — ' + data.topTracks[0].artist : '-';
      const txt = 'RushTune Wrapped ' + data.year + '\n• Total: ' + (data.totalMinutes || 0) + ' menit (' + (data.totalPlays || 0) + ' putar)\n• Lagu #1: ' + top + '\n• Artis #1: ' + ((data.topArtist && data.topArtist.name) || '-');
      try { navigator.clipboard.writeText(txt); } catch (_) {}
      if (typeof window.showToast === 'function') window.showToast('Ringkasan Wrapped disalin!');
    },
    open() {
      const data = gatherWrappedData();
      const tracks = (data.topTracks || []).slice(0, 10);
      this.topTracks = tracks;
      const artists = (data.topArtists || []).slice(0, 5);
      const topTrack = data.topTrack || tracks[0] || { title: 'RushTune', artist: '-', thumbnail: '/icon-512.png' };
      const topArtist = data.topArtist || artists[0] || { name: '-', plays: 0 };
      const esc = escapeHtmlStory;
      const totalPlays = Math.max(1, Number(data.totalPlays) || tracks.reduce((s, x) => s + (x.plays || 1), 0) || 1);
      const mins = Number(data.totalMinutes) || 0;
      const aura = mins > 1500 ? 'Sonic Explorer' : mins > 500 ? 'Midnight Dreamer' : mins > 120 ? 'Daily Melodist' : 'Fresh Listener';

      // Build 7-day SVG activity column chart from history timestamps
      let rawHist = [];
      try { rawHist = JSON.parse(localStorage.getItem('rushtify_history') || localStorage.getItem('rush_history') || '[]'); } catch (_) {}
      const dayLabels = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
      const dayCounts = [0, 0, 0, 0, 0, 0, 0];
      rawHist.forEach(h => {
        const d = h && (h.playedAt || h.timestamp || h.date) ? new Date(h.playedAt || h.timestamp || h.date) : null;
        if (d && !isNaN(d.getDay())) dayCounts[d.getDay()]++;
      });
      if (dayCounts.every(c => c === 0)) {
        tracks.slice(0, 7).forEach((t, i) => { dayCounts[i] = Math.max(1, t.plays || 1); });
      }
      const maxDay = Math.max(1, ...dayCounts);
      const svgBars = dayCounts.map((c, i) => {
        const h = Math.max(10, Math.round((c / maxDay) * 108));
        const x = 16 + i * 40;
        const y = 128 - h;
        return '<rect x="' + x + '" y="' + y + '" width="24" height="' + h + '" rx="7" fill="url(#wsGrad)" opacity="' + (c === maxDay ? '1' : '0.72') + '"/>' +
               '<text x="' + (x + 12) + '" y="146" text-anchor="middle" fill="#cbd5e1" font-size="10.5" font-weight="700">' + dayLabels[i] + '</text>' +
               '<text x="' + (x + 12) + '" y="' + (y - 5) + '" text-anchor="middle" fill="#f8fafc" font-size="10" font-weight="800">' + c + '</text>';
      }).join('');
      const chartSvg = '<svg class="ws-svg-chart" viewBox="0 0 304 160" aria-label="Grafik aktivitas mingguan">' +
        '<defs><linearGradient id="wsGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#55f293"/><stop offset="100%" stop-color="#38bdf8"/></linearGradient></defs>' +
        svgBars + '</svg>';

      // Build SVG Donut chart for top 5 artists share
      const palette = ['#55f293', '#38bdf8', '#a78bfa', '#f472b6', '#fbbf24'];
      const donutTotal = Math.max(1, artists.reduce((s, a) => s + Math.max(1, a.plays || 1), 0));
      let offset = 0;
      const r = 42, circ = 2 * Math.PI * r;
      const segs = artists.slice(0, 5).map((a, i) => {
        const val = Math.max(1, a.plays || 1);
        const len = (val / donutTotal) * circ;
        const seg = '<circle cx="58" cy="58" r="' + r + '" fill="none" stroke="' + palette[i % palette.length] + '" stroke-width="16" stroke-dasharray="' + len.toFixed(1) + ' ' + circ.toFixed(1) + '" stroke-dashoffset="' + (-offset).toFixed(1) + '" transform="rotate(-90 58 58)"/>';
        offset += len;
        return seg;
      }).join('');
      const donutLegend = artists.slice(0, 5).map((a, i) => {
        const pct = Math.round((Math.max(1, a.plays || 1) / donutTotal) * 100);
        return '<div class="ws-legend-item"><span class="ws-legend-dot" style="background:' + palette[i % palette.length] + '"></span><span>' + esc(a.name) + ' · <b>' + pct + '%</b></span></div>';
      }).join('');
      const donutHtml = '<div class="ws-donut-wrap"><svg width="116" height="116" viewBox="0 0 116 116"><circle cx="58" cy="58" r="' + r + '" fill="none" stroke="rgba(255,255,255,0.1)" stroke-width="16"/>' + segs + '<text x="58" y="62" text-anchor="middle" fill="#f8fafc" font-size="13" font-weight="900">' + (data.uniqueArtists || artists.length) + ' Artis</text></svg><div class="ws-donut-legend">' + (donutLegend || '<div class="ws-legend-item">Belum ada data artis</div>') + '</div></div>';

      // Top 5 animated horizontal bars
      const maxT = Math.max(1, ...tracks.slice(0, 5).map(t => t.plays || 1));
      const top5Bars = tracks.slice(0, 5).map((t, i) => {
        const w = Math.max(18, Math.round(((t.plays || 1) / maxT) * 100));
        return '<button type="button" class="ws-bar-item" onclick="event.stopPropagation();window.RushTuneWrappedStory.playTrack(' + i + ')">' +
          '<img src="' + esc(t.thumbnail || '/icon-512.png') + '" alt="">' +
          '<span class="ws-bar-meta"><span class="ws-bar-label"><span>' + (i + 1) + '. ' + esc(t.title) + '</span><span>' + (t.plays || 1) + 'x</span></span>' +
          '<span class="ws-bar-track"><span class="ws-bar-fill" style="width:' + w + '%"></span></span></span></button>';
      }).join('');

      // Top 3 Artist Podium (#2 - #1 - #3)
      const a1 = artists[0] || { name: '-', plays: 0 };
      const a2 = artists[1] || { name: '-', plays: 0 };
      const a3 = artists[2] || { name: '-', plays: 0 };
      const podiumHtml = '<div class="ws-podium">' +
        '<div class="ws-pod-col ws-pod-2"><span class="ws-pod-avatar">' + esc((a2.name || '?')[0]) + '</span><span class="ws-pod-name">#2 ' + esc(a2.name) + '</span><span class="ws-pod-sub">' + (a2.plays || 0) + ' putar</span></div>' +
        '<div class="ws-pod-col ws-pod-1"><span class="ws-pod-avatar">' + esc((a1.name || '?')[0]) + '</span><span class="ws-pod-name">#1 ' + esc(a1.name) + '</span><span class="ws-pod-sub">' + (a1.plays || 0) + ' putar</span></div>' +
        '<div class="ws-pod-col ws-pod-3"><span class="ws-pod-avatar">' + esc((a3.name || '?')[0]) + '</span><span class="ws-pod-name">#3 ' + esc(a3.name) + '</span><span class="ws-pod-sub">' + (a3.plays || 0) + ' putar</span></div>' +
      '</div>';

      // Playable Top 10 list
      const top10Html = '<div class="ws-top10-scroll">' + tracks.map((t, i) =>
        '<button type="button" class="ws-top10-row" onclick="event.stopPropagation();window.RushTuneWrappedStory.playTrack(' + i + ')">' +
          '<span class="ws-top10-rank">' + (i + 1) + '</span>' +
          '<img src="' + esc(t.thumbnail || '/icon-512.png') + '" alt="">' +
          '<span class="ws-top10-meta"><strong>' + esc(t.title) + '</strong><small>' + esc(t.artist || '') + ' · ' + (t.plays || 1) + 'x</small></span>' +
        '</button>'
      ).join('') + '</div>' +
      '<button type="button" class="action-btn highlight" style="margin-top:8px;" onclick="event.stopPropagation();window.RushTuneWrappedStory.playAll()">Putar Semua Top Lagu</button>';

      this.slides = [
        { kicker: 'Kilas Balik ' + data.year, html: '<div class="ws-pro-shell"><div class="ws-sparkles"><span></span><span></span><span></span><span></span></div><span class="ws-aura-badge">Aura: ' + aura + '</span><h2 class="wrapped-story-big" style="font-size:34px;margin:4px 0;">Wrapped ' + data.year + '</h2><div class="ws-stat-grid"><div class="ws-stat-box"><strong>' + mins.toLocaleString('id-ID') + '</strong><small>Menit</small></div><div class="ws-stat-box"><strong>' + totalPlays + '</strong><small>Putaran</small></div><div class="ws-stat-box"><strong>' + (data.uniqueArtists || artists.length) + '</strong><small>Artis</small></div></div><p class="wrapped-story-sub">Ketuk kanan untuk lanjut • kiri untuk kembali</p></div>' },
        { kicker: 'Top 5 Lagu • Grafik Putaran', html: '<div class="ws-pro-shell"><img class="wrapped-story-cover" style="width:92px;height:92px;margin:0 auto;" src="' + esc(topTrack.thumbnail || '/icon-512.png') + '" alt=""><div class="ws-bar-list">' + (top5Bars || '<p class="wrapped-story-sub">Belum ada data lagu.</p>') + '</div></div>' },
        { kicker: 'Podium Top 3 Artis', html: '<div class="ws-pro-shell"><h2 class="wrapped-story-big" style="font-size:28px;margin:0;">' + esc(topArtist.name) + '</h2><p class="wrapped-story-sub" style="margin:0;">Paling sering menemanimu tahun ini</p>' + podiumHtml + '</div>' },
        { kicker: 'Grafik Aktivitas 7 Hari', html: '<div class="ws-pro-shell"><p class="wrapped-story-sub" style="margin:0;">Distribusi frekuensi putar musikmu</p>' + chartSvg + '</div>' },
        { kicker: 'Distribusi Artis • Donut Chart', html: '<div class="ws-pro-shell"><p class="wrapped-story-sub" style="margin:0;">Porsi mendengarkan dari artis favoritmu</p>' + donutHtml + '</div>' },
        { kicker: 'Daftar Top 10 Lagu Terbaikmu', html: '<div class="ws-pro-shell">' + top10Html + '</div>' },
        { kicker: 'Ringkasan & Simpan', html: '<div class="ws-pro-shell"><span class="ws-aura-badge">' + aura + ' • ' + data.year + '</span><h2 class="wrapped-story-big" style="font-size:28px;margin:2px 0;">Simpan Kenangan?</h2><p class="wrapped-story-sub" style="margin:0;">Lagu #1: <b>' + esc(topTrack.title) + '</b><br>Artis #1: <b>' + esc(topArtist.name) + '</b></p><div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:8px;"><button type="button" class="action-btn highlight" onclick="event.stopPropagation();window.RushTuneWrappedStory.createPlaylist()">Buat Playlist</button><button type="button" class="action-btn" onclick="event.stopPropagation();window.RushTuneWrappedStory.copySummary()">Salin Ringkasan</button><button type="button" class="action-btn" onclick="event.stopPropagation();window.RushTuneWrappedStory.close();window.openRushtifyWrapped && window.openRushtifyWrapped(false)">Lihat Ringkasan</button></div></div>' }
      ];
      this.idx = 0;
      const overlay = document.getElementById('wrappedStoryOverlay');
      if (overlay) overlay.classList.add('open');
      this.render();
    },
    render() {
      const bars = document.getElementById('wrappedStoryBars');
      const content = document.getElementById('wrappedStoryContent');
      if (bars) {
        bars.innerHTML = this.slides.map((_, i) => '<div class="wrapped-story-bar ' + (i < this.idx ? 'done' : (i === this.idx ? 'active' : '')) + '"><span></span></div>').join('');
      }
      const s = this.slides[this.idx];
      if (content && s) {
        content.innerHTML = '<div class="wrapped-story-kicker">' + s.kicker + '</div>' + s.html;
      }
    },
    next() { if (this.idx < this.slides.length - 1) { this.idx++; this.render(); } else this.close(); },
    prev() { if (this.idx > 0) { this.idx--; this.render(); } },
    close() {
      const overlay = document.getElementById('wrappedStoryOverlay');
      if (overlay) overlay.classList.remove('open');
    },
    createPlaylist() {
      const data = gatherWrappedData();
      const tracks = (data.topTracks || []).slice(0, 30);
      if (!tracks.length) {
        if (typeof showToast === 'function') showToast('Putar beberapa lagu dulu untuk membuat playlist Wrapped.');
        return;
      }
      try {
        const key = 'rushtify_playlists';
        const list = JSON.parse(localStorage.getItem(key) || '[]');
        const name = 'RushTune Wrapped ' + data.year;
        const filtered = list.filter(p => p && p.name !== name);
        filtered.unshift({
          id: 'wrapped_' + data.year,
          name,
          description: 'Lagu paling sering diputar tahun ' + data.year,
          tracks,
          createdAt: Date.now()
        });
        localStorage.setItem(key, JSON.stringify(filtered));
        if (typeof showToast === 'function') showToast('Playlist "' + name + '" dibuat (' + tracks.length + ' lagu)!');
      } catch (e) {
        if (typeof showToast === 'function') showToast('Gagal menyimpan playlist Wrapped.');
      }
    }
  };
  window.RushTuneWrappedStory = RushTuneWrappedStory;

  const tapPrev = document.getElementById('storyTapPrev');
  const tapNext = document.getElementById('storyTapNext');
  const btnStoryClose = document.getElementById('btnStoryClose');
  const btnStoryMute = document.getElementById('btnStoryMute');
  if (tapPrev) tapPrev.addEventListener('click', () => RushTuneWrappedStory.prev());
  if (tapNext) tapNext.addEventListener('click', () => RushTuneWrappedStory.next());
  if (btnStoryClose) btnStoryClose.addEventListener('click', () => RushTuneWrappedStory.close());
  if (btnStoryMute) btnStoryMute.addEventListener('click', () => {
    RushTuneWrappedStory.muted = !RushTuneWrappedStory.muted;
    btnStoryMute.textContent = RushTuneWrappedStory.muted ? 'Suara: Mati' : 'Suara: Hidup';
  });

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
      const speedItems = [];
      const addItem = (t, pinned) => {
        if (!t || !t.id || seen.has(t.id) || speedItems.length >= 36) return;
        seen.add(t.id);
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
