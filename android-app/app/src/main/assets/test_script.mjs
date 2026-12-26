
    import { Icons } from './icons.js';
    import { FluidBackground } from './fluid-background.js';
    import { AmllLyricsEngine } from './amll-lyrics.js';
    import { PlayerCore } from './player-core.js';

    // 0. Render Clean SVG Icons across static elements
    document.getElementById('icon-nav-home').innerHTML = Icons.home(16);
    document.getElementById('icon-nav-search').innerHTML = Icons.search(16);
    document.getElementById('icon-nav-charts').innerHTML = Icons.charts(16);
    document.getElementById('icon-nav-radio').innerHTML = Icons.radio(16);
    document.getElementById('icon-nav-downloads').innerHTML = Icons.downloads(16);
    document.getElementById('icon-nav-favorites').innerHTML = Icons.heart(16);
    document.getElementById('icon-nav-history').innerHTML = Icons.history(16);
    document.getElementById('btnNewPlaylist').innerHTML = Icons.plus(14);
    document.getElementById('btnToggleSidebar').innerHTML = Icons.menu(15);
    function setHtml(id, html) {
      const el = document.getElementById(id);
      if (el) el.innerHTML = html;
    }

    setHtml('icon-toolbar-lyrics', Icons.lyrics(14));
    setHtml('icon-toolbar-eq', Icons.eq(14));
    setHtml('icon-toolbar-timer', Icons.moon(14));
    setHtml('btnShortcuts', Icons.keyboard(15));
    const btnHideLyrics = document.getElementById('btnHideLyrics');
    if (btnHideLyrics) {
      const icon = btnHideLyrics.querySelector('#icon-lyrics-hide');
      if (icon) icon.innerHTML = Icons.chevronDown(16);
    }
    setHtml('icon-pill-stage', Icons.stage(13));
    setHtml('icon-nav-settings', Icons.settings(16));
    setHtml('icon-set-account', Icons.user(16));
    setHtml('icon-set-audio', Icons.wifi(16));
    setHtml('icon-set-storage', Icons.cloud(16));
    setHtml('icon-sync-pitch', Icons.lightning(13));
    const btnExpLrc = document.getElementById('btnExportLrc');
    if (btnExpLrc) {
      const icon = btnExpLrc.querySelector('#icon-lyrics-lrc');
      if (icon) icon.innerHTML = Icons.lyrics(14);
    }
    const btnLySet = document.getElementById('btnLyricsSettings');
    if (btnLySet) {
      const icon = btnLySet.querySelector('#icon-lyrics-settings');
      if (icon) icon.innerHTML = Icons.settings(14);
    }
    setHtml('btnCloseLyrics', Icons.x(15));

    setHtml('btnDockLike', Icons.heart(14));
    setHtml('btnDockDownload', Icons.downloads(14));
    setHtml('btnDockAddToPlaylist', Icons.plus(14));
    setHtml('btnShuffle', Icons.shuffle(15));
    setHtml('btnPrev', Icons.prev(15));
    setHtml('btnPlay', Icons.play(16));
    setHtml('btnNext', Icons.next(15));
    setHtml('btnRepeat', Icons.repeat(15));
    setHtml('btnDockQueue', Icons.queue(15));
    setHtml('icon-queue-header', Icons.queue(16));
    setHtml('icon-close-queue', Icons.x(14));
    document.getElementById('btnDockLyrics').innerHTML = Icons.lyrics(15);
    document.getElementById('btnDockDsp').innerHTML = Icons.lightning(15);
    document.getElementById('btnDockMute').innerHTML = Icons.volume(15);
    const bDockMore = document.getElementById('btnDockMore');
    if (bDockMore) bDockMore.innerHTML = Icons.dotsVertical(16);
    const iconToolbarSettings = document.getElementById('icon-toolbar-settings');
    if (iconToolbarSettings) iconToolbarSettings.innerHTML = Icons.settings(14);
    const iconSetLyricsLang = document.getElementById('icon-set-lyrics-lang');
    if (iconSetLyricsLang) iconSetLyricsLang.innerHTML = Icons.translate(16);

    const menuIconsMap = {
      'icon-menu-translit': Icons.translate(15),
      'icon-menu-translate': Icons.globe(15),
      'icon-menu-lang': Icons.globe(15),
      'icon-menu-sync': Icons.sync(15),
      'icon-menu-queue': Icons.queue(15),
      'icon-menu-stage': Icons.stage(15),
      'icon-menu-settings': Icons.settings(15),
      'icon-menu-dl': Icons.downloads(15),
    };
    for (const [id, svgHtml] of Object.entries(menuIconsMap)) {
      const el = document.getElementById(id);
      if (el) el.innerHTML = svgHtml;
    }

    ['icon-close-eq', 'icon-close-lyrics-settings', 'icon-close-playlist', 'icon-close-add-playlist', 'icon-close-timer', 'icon-close-shortcuts'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = Icons.x(14);
    });

    // Toast Notification System
    function showToast(msg) {
      const container = document.getElementById('toastContainer');
      const div = document.createElement('div');
      div.className = 'toast-msg';
      div.textContent = msg;
      container.appendChild(div);
      setTimeout(() => {
        div.style.transition = 'opacity 0.25s, transform 0.25s';
        div.style.opacity = '0';
        div.style.transform = 'translateY(8px)';
        setTimeout(() => div.remove(), 250);
      }, 2500);
    }
    window.showToast = showToast;

    // 1. Fluid Background & AMLL Engine
    const bg = new FluidBackground('fluid-canvas');
    const lyricsHeroCover = document.getElementById('lyricsHeroCover');
    lyricsHeroCover.addEventListener('load', () => bg.updateFromImage(lyricsHeroCover));

    const lyricsEngine = new AmllLyricsEngine('lyricsStreamViewport', {
      onSeek: (sec) => player.seek(sec)
    });

    let currentLyricsDoc = null;

    // 2. Format Seconds
    function fmt(sec) {
      if (!sec || isNaN(sec)) return '0:00';
      const m = Math.floor(sec / 60);
      const s = Math.floor(sec % 60);
      return `${m}:${s < 10 ? '0' : ''}${s}`;
    }

    // 3. Audio Player Core & Default Track
    const defaultInitialTrack = {
      id: 'yKNxeF4KMsY',
      title: 'Yellow',
      artist: 'Coldplay',
      thumbnail: 'https://i.ytimg.com/vi/yKNxeF4KMsY/hqdefault.jpg',
      duration: 269
    };

    const btnPlay = document.getElementById('btnPlay');
    const btnDockLike = document.getElementById('btnDockLike');

    const player = new PlayerCore({
      onTimeUpdate: (timeMs, durMs) => {
        const isSpike = player.detectVocalSpike();
        lyricsEngine.update(timeMs, isSpike);
        const curSec = timeMs / 1000;
        const durSec = durMs / 1000;
        document.getElementById('dockCurTime').textContent = fmt(curSec);
        if (durSec > 0) {
          document.getElementById('dockTotTime').textContent = fmt(durSec);
          document.getElementById('dockScrubFill').style.width = `${Math.min(100, (curSec / durSec) * 100)}%`;
        }
      },
      onTrackChange: (track) => {
        document.getElementById('dockTitle').textContent = track.title;
        const dArtist = document.getElementById('dockArtist');
        dArtist.innerHTML = `<span class="artist-link">${track.artist}</span>`;
        dArtist.querySelector('.artist-link').onclick = () => openArtistProfile(track.artist);

        document.getElementById('lyricsHeroTitle').textContent = track.title;
        const lArtist = document.getElementById('lyricsHeroArtist');
        lArtist.innerHTML = `<span class="artist-link">${track.artist}</span>`;
        lArtist.querySelector('.artist-link').onclick = () => {
          toggleLyrics(false);
          openArtistProfile(track.artist);
        };

        if (track.thumbnail) {
          document.getElementById('dockCover').src = track.thumbnail;
          lyricsHeroCover.src = track.thumbnail;
          const qCover = document.getElementById('queueNowCover');
          if (qCover) qCover.src = track.thumbnail;
        }
        const qTitle = document.getElementById('queueNowTitle');
        const qArtist = document.getElementById('queueNowArtist');
        if (qTitle) qTitle.textContent = track.title;
        if (qArtist) {
          qArtist.innerHTML = `<span class="artist-link">${track.artist}</span>`;
          qArtist.querySelector('.artist-link').onclick = () => openArtistProfile(track.artist);
        }

        // Stage mini header update
        const sCover = document.getElementById('stageMiniCover');
        const sTitle = document.getElementById('stageMiniTitle');
        const sArtist = document.getElementById('stageMiniArtist');
        if (sCover && track.thumbnail) sCover.src = track.thumbnail;
        if (sTitle) sTitle.textContent = track.title;
        if (sArtist) {
          sArtist.innerHTML = `<span class="artist-link">${track.artist}</span>`;
          sArtist.querySelector('.artist-link').onclick = () => {
            toggleLyrics(false);
            openArtistProfile(track.artist);
          };
        }

        // Load persisted calibration offset for this track
        const off = lyricsEngine.loadTrackOffset(track.id);
        const syncDisp = document.getElementById('syncOffsetDisplay');
        const syncWide = document.getElementById('syncWideSlider');
        if (syncDisp) syncDisp.textContent = (off > 0 ? '+' : '') + off + ' ms';
        if (syncWide) syncWide.value = off;

        if (track.duration) {
          document.getElementById('dockTotTime').textContent = fmt(parseFloat(track.duration));
        }
        updateLikeBtn(track.id);
        loadLyricsForTrack(track);
        loadRadioForTrack(track.id);
        renderStageQueue();
        refreshSidebars();
      },
      onQueueUpdate: (queue, queueIndex) => {
        renderQueue(queue, queueIndex);
        renderStageQueue();
      },
      onStateChange: ({ isPlaying }) => {
        btnPlay.innerHTML = isPlaying ? Icons.pause(16) : Icons.play(16);
        btnPlay.style.opacity = '1';
      },
      onLoading: (isLoading) => {
        btnPlay.style.opacity = isLoading ? '0.6' : '1';
      }
    });

    function updateLikeBtn(trackId) {
      const isFav = player.isFavorite(trackId);
      btnDockLike.innerHTML = Icons.heart(14, isFav);
      btnDockLike.style.color = isFav ? 'var(--accent-red)' : '';
    }

    // --- UP NEXT / QUEUE RENDERING (Spotify Pro Caliber) ---
    function renderQueue(queue, queueIndex) {
      const container = document.getElementById('queueUpcomingList');
      const countEl = document.getElementById('queueUpcomingCount');
      const nowCover = document.getElementById('queueNowCover');
      const nowTitle = document.getElementById('queueNowTitle');
      const nowArtist = document.getElementById('queueNowArtist');
      const nowDuration = document.getElementById('queueNowDuration');

      if (player.currentTrack) {
        if (nowCover) nowCover.src = player.currentTrack.thumbnail || 'https://i.ytimg.com/vi/yKNxeF4KMsY/hqdefault.jpg';
        if (nowTitle) nowTitle.textContent = player.currentTrack.title;
        if (nowArtist) nowArtist.textContent = player.currentTrack.artist;
        if (nowDuration) nowDuration.textContent = player.currentTrack.duration || '';
      }

      if (!container) return;

      const upcoming = queue.slice(queueIndex + 1);
      if (countEl) countEl.textContent = `${upcoming.length} lagu`;

      if (upcoming.length === 0) {
        container.innerHTML = '<div style="text-align: center; color: var(--text-muted); font-size: 12px; padding: 24px 0;">Tidak ada antrean berikutnya.<br>Lagu rekomendasi cerdas akan otomatis diputar!</div>';
        return;
      }

      container.innerHTML = '';
      upcoming.forEach((t, i) => {
        const actualIdx = queueIndex + 1 + i;
        const item = document.createElement('div');
        item.className = 'queue-item';
        item.innerHTML = `
          <div class="queue-item-meta">
            <span class="queue-item-num">${i + 1}</span>
            <img class="queue-item-cover" src="${t.thumbnail || 'https://i.ytimg.com/vi/yKNxeF4KMsY/hqdefault.jpg'}" alt="">
            <div class="queue-item-info">
              <div class="queue-item-title">${t.title}</div>
              <div class="queue-item-artist">${t.artist}</div>
            </div>
          </div>
          <div class="queue-item-right">
            <span class="queue-item-time">${t.duration || ''}</span>
            <button class="queue-remove-btn" title="Hapus dari antrean">${Icons.trash(13)}</button>
          </div>
        `;
        item.querySelector('.queue-item-meta').addEventListener('click', () => {
          player.playQueueIndex(actualIdx);
        });
        item.querySelector('.queue-remove-btn').addEventListener('click', (e) => {
          e.stopPropagation();
          player.removeFromQueue(actualIdx);
          showToast('Dihapus dari antrean');
        });
        container.appendChild(item);
      });
    }

    // Spotify Queue Tabs Wiring
    const tabQActive = document.getElementById('tabQueueActive');
    const tabQHistory = document.getElementById('tabQueueHistory');
    const qContent = document.getElementById('queueTabContent');
    const qHistoryContent = document.getElementById('queueHistoryTabContent');

    if (tabQActive && tabQHistory && qContent && qHistoryContent) {
      tabQActive.addEventListener('click', () => {
        tabQActive.classList.add('active');
        tabQHistory.classList.remove('active');
        qContent.style.display = 'block';
        qHistoryContent.style.display = 'none';
      });
      tabQHistory.addEventListener('click', () => {
        tabQHistory.classList.add('active');
        tabQActive.classList.remove('active');
        qContent.style.display = 'none';
        qHistoryContent.style.display = 'block';
        renderQueueHistory();
      });
    }

    function renderQueueHistory() {
      const container = document.getElementById('queueHistoryList');
      const countEl = document.getElementById('queueHistoryCount');
      if (!container) return;
      const history = player.history || [];
      if (countEl) countEl.textContent = `${history.length} lagu`;
      if (history.length === 0) {
        container.innerHTML = '<div style="text-align: center; color: var(--text-muted); font-size: 12px; padding: 24px 0;">Belum ada riwayat lagu yang diputar</div>';
        return;
      }
      container.innerHTML = '';
      history.slice(-15).reverse().forEach((t, i) => {
        const item = document.createElement('div');
        item.className = 'queue-item';
        item.innerHTML = `
          <div class="queue-item-meta">
            <span class="queue-item-num">${i + 1}</span>
            <img class="queue-item-cover" src="${t.thumbnail || 'https://i.ytimg.com/vi/yKNxeF4KMsY/hqdefault.jpg'}" alt="">
            <div class="queue-item-info">
              <div class="queue-item-title">${t.title}</div>
              <div class="queue-item-artist">${t.artist}</div>
            </div>
          </div>
          <div class="queue-item-right">
            <button class="row-action-btn" title="Putar Ulang">${Icons.play(12)}</button>
          </div>
        `;
        item.addEventListener('click', () => player.playTrack(t));
        container.appendChild(item);
      });
    }

    function renderStageQueue() {
      const panel = document.getElementById('stageQueueList');
      if (!panel) return;
      panel.innerHTML = '';
      if (!player.queue || player.queue.length === 0) {
        panel.innerHTML = '<div style="color: var(--text-muted); font-size: 11px; padding: 12px 0;">Antrean kosong</div>';
        return;
      }
      player.queue.forEach((t, idx) => {
        const item = document.createElement('div');
        item.className = 'queue-item' + (idx === player.queueIndex ? ' active' : '');
        item.innerHTML = `
          <div class="queue-item-meta">
            <img class="queue-item-cover" src="${t.thumbnail || 'https://i.ytimg.com/vi/yKNxeF4KMsY/hqdefault.jpg'}" alt="">
            <div class="queue-item-info">
              <div class="queue-item-title">${t.title}</div>
              <div class="queue-item-artist">${t.artist}</div>
            </div>
          </div>
        `;
        item.onclick = () => player.playQueueIndex(idx);
        panel.appendChild(item);
      });
    }

    btnDockLike.addEventListener('click', () => {
      if (player.currentTrack) {
        const isFav = player.toggleFavorite(player.currentTrack);
        updateLikeBtn(player.currentTrack.id);
        refreshSidebars();
        renderFavorites();
        showToast(isFav ? `Disukai: ${player.currentTrack.title}` : `Dihapus dari favorit`);
      }
    });

    // 4. Download Feature
    const bDockDl = document.getElementById('btnDockDownload');
    if (bDockDl) {
      bDockDl.addEventListener('click', () => {
        if (player.currentTrack) downloadTrack(player.currentTrack);
      });
    }

    const bLyDl = document.getElementById('btnLyricsDownload');
    if (bLyDl) {
      bLyDl.addEventListener('click', () => {
        if (player.currentTrack) downloadTrack(player.currentTrack);
      });
    }

    async function downloadTrack(track) {
      showToast(`Mengunduh "${track.title}" ke disk lokal...`);
      try {
        const res = await fetch(`/api/download?id=${encodeURIComponent(track.id)}&title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}&duration=${encodeURIComponent(track.duration || '')}&thumbnail=${encodeURIComponent(track.thumbnail || '')}`);
        const data = await res.json();
        if (data.file_name) {
          showToast(`Berhasil diunduh: ${data.file_name} (${(data.file_size / (1024*1024)).toFixed(1)} MB)`);
          loadDownloads();
        } else {
          showToast(`Gagal: ${data.error || 'Server error'}`);
        }
      } catch (e) {
        showToast(`Gagal unduh: ${e.message}`);
      }
    }

    async function loadDownloads() {
      try {
        const res = await fetch('/api/downloads');
        const data = await res.json();
        const list = data.downloads || [];
        document.getElementById('downloadCount').textContent = list.length;
        const tbody = document.getElementById('downloadsTableBody');
        tbody.innerHTML = '';

        if (list.length === 0) {
          tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 30px;">Belum ada lagu yang diunduh. Tekan ikon unduh pada trek untuk menyimpan offline!</td></tr>';
          return;
        }

        let totalMb = 0;
        list.forEach((t, i) => {
          totalMb += (t.file_size || 0) / (1024*1024);
          const tr = document.createElement('tr');
          tr.className = 'track-row';
          tr.innerHTML = `
            <td class="track-num">${i + 1}</td>
            <td class="track-meta-cell">
              <div class="track-cover-mini-wrap">
                <img class="track-cover-mini" src="${t.thumbnail}" alt="">
              </div>
              <div>
                <div class="track-name-bold">${t.title}</div>
                <div class="track-artist-muted">${t.artist}</div>
              </div>
            </td>
            <td class="track-time-cell">${(t.file_size / (1024*1024)).toFixed(1)} MB</td>
            <td class="track-actions-cell">
              <button class="row-action-btn btn-play-row" title="Putar">${Icons.play(12)}</button>
            </td>
          `;
          tr.addEventListener('click', () => player.playTrack(t));
          tbody.appendChild(tr);
        });
        document.getElementById('downloadStorageMeta').textContent = `${list.length} lagu tersimpan â€¢ ${totalMb.toFixed(1)} MB penyimpanan lokal`;
      } catch (e) {}
    }

    // 5. Lyrics & LRC Export
    async function loadLyricsForTrack(track) {
      const container = document.getElementById('lyricsStreamViewport');
      container.innerHTML = '<div style="text-align: center; color: var(--text-muted); padding-top: 100px;">Mengambil lirik multi-tier & terjemahan...</div>';
      try {
        const cleanTitle = track.title.replace(/\(Official.*?\)/gi, '').replace(/\[.*?\]/g, '').trim();
        const targetLang = localStorage.getItem('aster_lyrics_lang') || 'id';
        const res = await fetch(`/api/lyrics?title=${encodeURIComponent(cleanTitle)}&artist=${encodeURIComponent(track.artist)}&duration=${track.duration || 0}&targetLang=${targetLang}`);
        if (res.ok) {
          currentLyricsDoc = await res.json();
          lyricsEngine.setDocument(currentLyricsDoc);
        } else {
          currentLyricsDoc = null;
          lyricsEngine.setDocument(null);
        }
      } catch (e) {
        currentLyricsDoc = null;
        lyricsEngine.setDocument(null);
      }
    }

    document.getElementById('btnExportLrc').addEventListener('click', () => {
      if (!currentLyricsDoc || !currentLyricsDoc.lines) {
        showToast('Lirik belum dimuat');
        return;
      }
      let lrcStr = `[ti:${currentLyricsDoc.title}]\n[ar:${currentLyricsDoc.artist}]\n`;
      currentLyricsDoc.lines.forEach(l => {
        const m = Math.floor(l.time / 60000);
        const s = Math.floor((l.time % 60000) / 1000);
        const ms = Math.floor((l.time % 1000) / 10);
        lrcStr += `[${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}.${ms < 10 ? '0' : ''}${ms}]${l.text}\n`;
      });

      const blob = new Blob([lrcStr], { type: 'text/plain;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${currentLyricsDoc.artist} - ${currentLyricsDoc.title}.lrc`;
      a.click();
      showToast('File .LRC berhasil diunduh');
    });

    // 6. Navigation Tabs
    function switchView(viewName) {
      document.querySelectorAll('.nav-item').forEach(el => {
        el.classList.toggle('active', el.dataset.view === viewName);
      });
      document.querySelectorAll('.view-section').forEach(el => {
        el.classList.toggle('active', el.id === `view-${viewName}`);
      });
      if (viewName === 'charts') loadChartsFeeds();
      if (viewName === 'downloads') loadDownloads();
      if (viewName === 'favorites') renderFavorites();
      if (viewName === 'history') renderHistory();
      if (viewName === 'settings') updateSettingsView();
    }

    // Artist Profile View Opener
    window.openArtistProfile = async function(artistName) {
      if (!artistName) return;
      switchView('artist');
      document.getElementById('artistHeroName').textContent = artistName;
      document.getElementById('artistBioText').textContent = `Memuat biografi dan profil ${artistName}...`;
      const tbody = document.getElementById('artistTopTracksTableBody');
      const grid = document.getElementById('artistAlbumsGrid');
      tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 24px;">Memuat musik teratas...</td></tr>';
      grid.innerHTML = '<div style="color: var(--text-muted); font-size: 12px; padding: 10px;">Memuat diskografi album...</div>';

      try {
        const res = await fetch(`/api/artist?name=${encodeURIComponent(artistName)}`);
        const data = await res.json();

        document.getElementById('artistHeroName').textContent = data.name || artistName;
        document.getElementById('artistHeroStat').textContent = data.monthly_listeners || 'Banyak pendengar bulanan';
        document.getElementById('artistBioText').textContent = data.bio || `Musisi dan grup musik yang membawakan deretan karya populer di YouTube Music.`;
        if (data.thumbnail) {
          document.getElementById('artistHeroAvatar').src = data.thumbnail;
        }

        // Render top tracks
        tbody.innerHTML = '';
        const topTracks = data.top_tracks || [];
        if (topTracks.length === 0) {
          tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 24px;">Tidak ada musik yang ditemukan</td></tr>';
        } else {
          topTracks.forEach((t, i) => {
            const tr = document.createElement('tr');
            tr.className = 'track-row';
            tr.innerHTML = `
              <td class="track-num">${i + 1}</td>
              <td class="track-meta-cell">
                <div class="track-cover-mini-wrap">
                  <img class="track-cover-mini" src="${t.thumbnail}" alt="">
                </div>
                <div>
                  <div class="track-name-bold">${t.title}</div>
                  <div class="track-artist-muted">${t.artist}</div>
                </div>
              </td>
              <td class="track-time-cell">${t.duration || ''}</td>
              <td class="track-actions-cell">
                <button class="row-action-btn btn-add-q" title="Tambah ke Antrean">${Icons.plus(13)}</button>
                <button class="row-action-btn btn-dl" title="Unduh">${Icons.downloads(13)}</button>
              </td>
            `;
            tr.querySelector('.btn-add-q').addEventListener('click', (e) => {
              e.stopPropagation();
              player.addToQueueEnd(t);
              showToast(`Ditambahkan ke antrean: ${t.title}`);
            });
            tr.querySelector('.btn-dl').addEventListener('click', (e) => {
              e.stopPropagation();
              downloadTrack(t);
            });
            tr.addEventListener('click', () => player.playTrack(t));
            tbody.appendChild(tr);
          });
        }

        // Wire "Putar Semua"
        document.getElementById('btnPlayAllArtist').onclick = () => {
          if (topTracks.length > 0) {
            player.setQueue(topTracks, 0);
            showToast(`Memutar top tracks ${artistName}`);
          }
        };

        // Render Albums
        grid.innerHTML = '';
        const albums = data.albums || [];
        if (albums.length === 0) {
          grid.innerHTML = '<div style="color: var(--text-muted); font-size: 12px; padding: 10px;">Belum ada album terdaftar.</div>';
        } else {
          albums.forEach(alb => {
            const card = document.createElement('div');
            card.className = 'media-card';
            card.innerHTML = `
              <div class="card-img-wrap">
                <img class="card-img" src="${alb.thumbnail || 'https://i.ytimg.com/vi/yKNxeF4KMsY/hqdefault.jpg'}" alt="">
                <div class="card-play-overlay">${Icons.play(16)}</div>
              </div>
              <div class="card-title">${alb.title}</div>
              <div class="card-artist">${alb.year} â€¢ ${alb.track_count} Lagu</div>
            `;
            card.onclick = () => openAlbumView(alb.title, data.name || artistName);
            grid.appendChild(card);
          });
        }
      } catch (e) {
        tbody.innerHTML = `<tr><td colspan="4" style="color: var(--accent-red); padding: 20px;">Gagal memuat profil: ${e.message}</td></tr>`;
      }
    };

    // Album Detail View Opener
    window.openAlbumView = async function(albumTitle, artistName) {
      if (!albumTitle) return;
      switchView('album');
      document.getElementById('albumHeroTitle').textContent = albumTitle;
      document.getElementById('albumHeroMeta').textContent = `Oleh ${artistName} â€¢ Memuat trek...`;
      const tbody = document.getElementById('albumTracksTableBody');
      tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 24px;">Memuat trek album...</td></tr>';

      try {
        const res = await fetch(`/api/album?title=${encodeURIComponent(albumTitle)}&artist=${encodeURIComponent(artistName)}`);
        const data = await res.json();
        const tracks = data.tracks || [];

        document.getElementById('albumHeroTitle').textContent = data.title;
        document.getElementById('albumHeroMeta').innerHTML = `Oleh <span class="artist-link">${data.artist}</span> â€¢ ${tracks.length} Lagu`;
        const linkEl = document.querySelector('#albumHeroMeta .artist-link');
        if (linkEl) linkEl.onclick = () => openArtistProfile(data.artist);

        if (data.thumbnail) {
          document.getElementById('albumHeroCover').src = data.thumbnail;
        }

        tbody.innerHTML = '';
        if (tracks.length === 0) {
          tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 24px;">Tidak ada trek untuk album ini</td></tr>';
        } else {
          tracks.forEach((t, i) => {
            const tr = document.createElement('tr');
            tr.className = 'track-row';
            tr.innerHTML = `
              <td class="track-num">${i + 1}</td>
              <td class="track-meta-cell">
                <div class="track-cover-mini-wrap">
                  <img class="track-cover-mini" src="${t.thumbnail}" alt="">
                </div>
                <div>
                  <div class="track-name-bold">${t.title}</div>
                  <div class="track-artist-muted">${t.artist}</div>
                </div>
              </td>
              <td class="track-time-cell">${t.duration || ''}</td>
              <td class="track-actions-cell">
                <button class="row-action-btn btn-add-q" title="Tambah ke Antrean">${Icons.plus(13)}</button>
                <button class="row-action-btn btn-dl" title="Unduh">${Icons.downloads(13)}</button>
              </td>
            `;
            tr.querySelector('.btn-add-q').addEventListener('click', (e) => {
              e.stopPropagation();
              player.addToQueueEnd(t);
              showToast(`Ditambahkan ke antrean: ${t.title}`);
            });
            tr.querySelector('.btn-dl').addEventListener('click', (e) => {
              e.stopPropagation();
              downloadTrack(t);
            });
            tr.addEventListener('click', () => player.playTrack(t));
            tbody.appendChild(tr);
          });
        }

        document.getElementById('btnPlayAllAlbum').onclick = () => {
          if (tracks.length > 0) {
            player.setQueue(tracks, 0);
            showToast(`Memutar album "${albumTitle}"`);
          }
        };

        if (player.settings.autoCacheFavorites) {
          tracks.slice(0, 3).forEach(t => player.cacheTrack(t));
        }
      } catch (e) {
        tbody.innerHTML = `<tr><td colspan="4" style="color: var(--accent-red); padding: 20px;">Gagal memuat album: ${e.message}</td></tr>`;
      }
    };

    document.querySelectorAll('.nav-item').forEach(item => {
      item.addEventListener('click', () => switchView(item.dataset.view));
    });

    function refreshSidebars() {
      document.getElementById('favoriteCount').textContent = player.favorites.length;
      renderSidebarPlaylists();
    }

    // 7. Metrolist Quick Picks (Horizontal 4x2 Cards)
    function renderQuickPicks() {
      const container = document.getElementById('homeQuickPicksGrid');
      if (!container) return;
      container.innerHTML = '';
      
      const picks = [
        { id: 'yKNxeF4KMsY', title: 'Yellow', artist: 'Coldplay', thumbnail: 'https://i.ytimg.com/vi/yKNxeF4KMsY/hqdefault.jpg', duration: 269 },
        { id: 'd_HlPboLRL8', title: 'Runaway', artist: 'AURORA', thumbnail: 'https://i.ytimg.com/vi/d_HlPboLRL8/hqdefault.jpg', duration: 248 },
        { id: 'pbMwTqkKSps', title: 'when the party\'s over', artist: 'Billie Eilish', thumbnail: 'https://i.ytimg.com/vi/pbMwTqkKSps/hqdefault.jpg', duration: 193 },
        { id: 'mPt0_l0_14c', title: 'Idol', artist: 'YOASOBI', thumbnail: 'https://i.ytimg.com/vi/mPt0_l0_14c/hqdefault.jpg', duration: 213 },
        { id: 'RB-RcX5DS5A', title: 'The Scientist', artist: 'Coldplay', thumbnail: 'https://i.ytimg.com/vi/RB-RcX5DS5A/hqdefault.jpg', duration: 260 },
        { id: 'Oa_RSwwpPaA', title: 'Somewhere Only We Know', artist: 'Keane', thumbnail: 'https://i.ytimg.com/vi/Oa_RSwwpPaA/hqdefault.jpg', duration: 237 },
        { id: '1G4isv_Fylg', title: 'Paradise', artist: 'Coldplay', thumbnail: 'https://i.ytimg.com/vi/1G4isv_Fylg/hqdefault.jpg', duration: 268 },
        { id: 'V1Pl8CzNzCw', title: 'Dan...', artist: 'Sheila On 7', thumbnail: 'https://i.ytimg.com/vi/V1Pl8CzNzCw/hqdefault.jpg', duration: 285 }
      ];

      picks.forEach(t => {
        const div = document.createElement('div');
        div.className = 'quick-pick-card';
        div.innerHTML = `
          <div class="quick-pick-thumb-wrap">
            <img class="quick-pick-thumb" src="${t.thumbnail}" alt="">
          </div>
          <div class="quick-pick-info">
            <div class="quick-pick-title">${t.title}</div>
            <div class="quick-pick-artist"><span class="artist-link">${t.artist}</span></div>
          </div>
          <div class="quick-pick-play-btn">${Icons.play(14)}</div>
        `;
        const link = div.querySelector('.artist-link');
        if (link) {
          link.addEventListener('click', (e) => {
            e.stopPropagation();
            openArtistProfile(t.artist);
          });
        }
        div.addEventListener('click', () => player.playTrack(t));
        container.appendChild(div);
      });
    }

    // Metrolist Mood Filter Chips Wiring
    document.querySelectorAll('.filter-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        const mood = chip.dataset.mood;
        handleMoodFilter(mood, chip.textContent);
      });
    });

    async function handleMoodFilter(mood, label) {
      if (mood === 'all') {
        document.getElementById('homeHeadline').textContent = 'Pilihan Cepat';
        document.getElementById('homeSubheadline').textContent = 'Mulai mendengarkan dari musik favorit dan rekomendasi untuk Anda';
        loadTrendingFeeds();
        return;
      }

      document.getElementById('homeHeadline').textContent = `Mood: ${label}`;
      document.getElementById('homeSubheadline').textContent = `Memuat kurasi musik ${label}...`;
      showToast(`Memuat kurasi: ${label}`);

      const queries = {
        relax: 'acoustic chill relax songs',
        workout: 'workout gym EDM phonk',
        focus: 'lofi study beats instrumental',
        party: 'dance party pop hits',
        romance: 'romantic love songs',
        indonesia: 'top hits indonesia viral'
      };

      const q = queries[mood] || label;
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        const results = (data.results || []).slice(0, 10);
        const container = document.getElementById('homeTrendingContainer');
        container.innerHTML = '';

        if (results.length > 0) {
          const block = document.createElement('div');
          block.innerHTML = `
            <h4 style="font-size: 14px; font-weight: 700; margin-bottom: 14px; margin-top: 10px; color: var(--md-sys-color-primary);">${label} â€¢ Rekomendasi Terkait</h4>
            <div class="grid-container"></div>
          `;
          const g = block.querySelector('.grid-container');
          results.forEach(t => {
            const card = document.createElement('div');
            card.className = 'media-card';
            card.innerHTML = `
              <div class="card-img-wrap">
                <img class="card-img" src="${t.thumbnail}" alt="">
                <div class="card-play-overlay">${Icons.play(16)}</div>
              </div>
              <div class="card-title">${t.title}</div>
              <div class="card-artist"><span class="artist-link">${t.artist}</span></div>
            `;
            const link = card.querySelector('.artist-link');
            if (link) {
              link.onclick = (e) => {
                e.stopPropagation();
                openArtistProfile(t.artist);
              };
            }
            card.addEventListener('click', () => player.playTrack(t));
            g.appendChild(card);
          });
          container.appendChild(block);
        }
      } catch (e) {}
    }

    // 8. Render Views (Home, Charts, Favorites, History, Radio)
    function renderHomeGrid() {
      const grid = document.getElementById('homeMostPlayedGrid');
      grid.innerHTML = '';
      const list = player.getMostPlayed(6);

      const items = list.length > 0 ? list : [
        { id: 'yKNxeF4KMsY', title: 'Yellow', artist: 'Coldplay', thumbnail: 'https://i.ytimg.com/vi/yKNxeF4KMsY/hqdefault.jpg' },
        { id: 'mPt0_l0_14c', title: 'Idol', artist: 'YOASOBI', thumbnail: 'https://i.ytimg.com/vi/mPt0_l0_14c/hqdefault.jpg' },
        { id: 'V1Pl8CzNzCw', title: 'Dan...', artist: 'Sheila On 7', thumbnail: 'https://i.ytimg.com/vi/V1Pl8CzNzCw/hqdefault.jpg' },
        { id: 'RB-RcX5DS5A', title: 'The Scientist', artist: 'Coldplay', thumbnail: 'https://i.ytimg.com/vi/RB-RcX5DS5A/hqdefault.jpg' }
      ];

      items.forEach(t => {
        const div = document.createElement('div');
        div.className = 'media-card';
        div.innerHTML = `
          <div class="card-img-wrap">
            <img class="card-img" src="${t.thumbnail}" alt="">
            <div class="card-play-overlay">${Icons.play(16)}</div>
          </div>
          <div class="card-title">${t.title}</div>
          <div class="card-artist"><span class="artist-link">${t.artist}</span></div>
        `;
        const link = div.querySelector('.artist-link');
        if (link) {
          link.onclick = (e) => {
            e.stopPropagation();
            openArtistProfile(t.artist);
          };
        }
        div.addEventListener('click', () => player.playTrack(t));
        grid.appendChild(div);
      });
    }

    async function loadTrendingFeeds() {
      try {
        const res = await fetch('/api/trending');
        const data = await res.json();
        const container = document.getElementById('homeTrendingContainer');
        container.innerHTML = '';

        (data.feeds || []).forEach(sec => {
          const block = document.createElement('div');
          block.innerHTML = `
            <h4 style="font-size: 13px; font-weight: 600; margin-bottom: 12px; margin-top: 20px; color: var(--text-secondary);">${sec.category}</h4>
            <div class="grid-container"></div>
          `;
          const g = block.querySelector('.grid-container');
          sec.tracks.forEach(t => {
            const card = document.createElement('div');
            card.className = 'media-card';
            card.innerHTML = `
              <div class="card-img-wrap">
                <img class="card-img" src="${t.thumbnail}" alt="">
                <div class="card-play-overlay">${Icons.play(16)}</div>
              </div>
              <div class="card-title">${t.title}</div>
              <div class="card-artist"><span class="artist-link">${t.artist}</span></div>
            `;
            const link = card.querySelector('.artist-link');
            if (link) {
              link.onclick = (e) => {
                e.stopPropagation();
                openArtistProfile(t.artist);
              };
            }
            card.addEventListener('click', () => player.playTrack(t));
            g.appendChild(card);
          });
          container.appendChild(block);
        });
      } catch (e) {}
    }

    async function loadChartsFeeds() {
      const chartsContainer = document.getElementById('chartsContainer');
      if (!chartsContainer) return;
      chartsContainer.innerHTML = '<div style="text-align: center; color: var(--text-muted); padding: 40px;">Memuat tangga lagu teratas...</div>';

      try {
        const res = await fetch('/api/trending');
        const data = await res.json();
        chartsContainer.innerHTML = '';

        const chartFeeds = [
          {
            title: 'Top 50 Populer Indonesia (Viral Hari Ini)',
            tracks: [
              { id: '9aN216-92S8', title: 'Satu Bulan', artist: 'Bernadya', duration: '3:20', thumbnail: 'https://i.ytimg.com/vi/9aN216-92S8/hqdefault.jpg' },
              { id: '2hQGfZiT96c', title: 'Dari planet lain', artist: 'Sal Priadi', duration: '3:48', thumbnail: 'https://i.ytimg.com/vi/2hQGfZiT96c/hqdefault.jpg' },
              { id: 'jUe8UOql_6Q', title: 'Komang', artist: 'Raim Laode', duration: '3:42', thumbnail: 'https://i.ytimg.com/vi/jUe8UOql_6Q/hqdefault.jpg' },
              { id: 'e7_K_P6aT7U', title: 'Sial', artist: 'Mahalini', duration: '4:03', thumbnail: 'https://i.ytimg.com/vi/e7_K_P6aT7U/hqdefault.jpg' },
              { id: 'V1Pl8CzNzCw', title: 'Dan...', artist: 'Sheila On 7', duration: '4:46', thumbnail: 'https://i.ytimg.com/vi/V1Pl8CzNzCw/hqdefault.jpg' },
              { id: '6r_nQYV3P_g', title: 'Hati-Hati di Jalan', artist: 'Tulus', duration: '4:02', thumbnail: 'https://i.ytimg.com/vi/6r_nQYV3P_g/hqdefault.jpg' },
            ]
          },
          {
            title: 'Billboard Global Top Hits 2024',
            tracks: [
              { id: 'kPa7bsKwL-c', title: 'Die With A Smile', artist: 'Lady Gaga & Bruno Mars', duration: '4:11', thumbnail: 'https://i.ytimg.com/vi/kPa7bsKwL-c/hqdefault.jpg' },
              { id: 'd5gw0wP_87k', title: 'Birds of a Feather', artist: 'Billie Eilish', duration: '3:13', thumbnail: 'https://i.ytimg.com/vi/d5gw0wP_87k/hqdefault.jpg' },
              { id: 'yKNxeF4KMsY', title: 'Yellow', artist: 'Coldplay', duration: '4:29', thumbnail: 'https://i.ytimg.com/vi/yKNxeF4KMsY/hqdefault.jpg' },
              { id: 'RB-RcX5DS5A', title: 'The Scientist', artist: 'Coldplay', duration: '5:10', thumbnail: 'https://i.ytimg.com/vi/RB-RcX5DS5A/hqdefault.jpg' },
              { id: 'eVTXPUF4Oz4', title: 'In the End', artist: 'Linkin Park', duration: '3:36', thumbnail: 'https://i.ytimg.com/vi/eVTXPUF4Oz4/hqdefault.jpg' },
              { id: 'pyi0ZfuIIvo', title: 'I Don\'t Love You', artist: 'My Chemical Romance', duration: '3:58', thumbnail: 'https://i.ytimg.com/vi/pyi0ZfuIIvo/hqdefault.jpg' }
            ]
          },
          {
            title: 'Top Anime & J-Pop Billboard Japan',
            tracks: [
              { id: 'mPt0_l0_14c', title: 'Idol', artist: 'YOASOBI', duration: '3:33', thumbnail: 'https://i.ytimg.com/vi/mPt0_l0_14c/hqdefault.jpg' },
              { id: 'by4SYYWl12U', title: 'Yoru ni Kakeru', artist: 'YOASOBI', duration: '4:21', thumbnail: 'https://i.ytimg.com/vi/by4SYYWl12U/hqdefault.jpg' },
              { id: '1FliVTcX8bQ', title: 'Kaikai Kitan', artist: 'Eve', duration: '3:41', thumbnail: 'https://i.ytimg.com/vi/1FliVTcX8bQ/hqdefault.jpg' },
              { id: 'G-7r_j7tC-w', title: 'Shinunoga E-Wa', artist: 'Fujii Kaze', duration: '3:05', thumbnail: 'https://i.ytimg.com/vi/G-7r_j7tC-w/hqdefault.jpg' },
              { id: 'M2cckDmNLMI', title: 'Kick Back', artist: 'Kenshi Yonezu', duration: '3:13', thumbnail: 'https://i.ytimg.com/vi/M2cckDmNLMI/hqdefault.jpg' },
              { id: 'pvyA_O3yDHg', title: 'Pretender', artist: 'Official HIGE DANdism', duration: '5:26', thumbnail: 'https://i.ytimg.com/vi/pvyA_O3yDHg/hqdefault.jpg' }
            ]
          }
        ];

        chartFeeds.forEach(sec => {
          const block = document.createElement('div');
          block.style.marginBottom = '28px';
          block.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; margin-top: 10px;">
              <h4 style="font-size: 14px; font-weight: 700; color: var(--md-sys-color-primary);">${sec.title}</h4>
              <span style="font-size: 11px; color: var(--text-muted); font-weight: 600;">Tangga Lagu Resmi</span>
            </div>
            <div class="grid-container"></div>
          `;
          const g = block.querySelector('.grid-container');
          sec.tracks.forEach((t, idx) => {
            const card = document.createElement('div');
            card.className = 'media-card';
            card.innerHTML = `
              <div class="card-img-wrap">
                <img class="card-img" src="${t.thumbnail}" alt="">
                <div class="card-play-overlay">${Icons.play(16)}</div>
                <div style="position: absolute; top: 8px; left: 8px; background: rgba(0,0,0,0.72); color: #fff; font-size: 11px; font-weight: 800; padding: 2px 7px; border-radius: 6px; backdrop-filter: blur(4px);">#${idx + 1}</div>
              </div>
              <div class="card-title">${t.title}</div>
              <div class="card-artist"><span class="artist-link">${t.artist}</span></div>
            `;
            const link = card.querySelector('.artist-link');
            if (link) {
              link.onclick = (e) => {
                e.stopPropagation();
                openArtistProfile(t.artist);
              };
            }
            card.addEventListener('click', () => player.playTrack(t));
            g.appendChild(card);
          });
          chartsContainer.appendChild(block);
        });
      } catch (e) {}
    }

    async function loadRadioForTrack(videoId) {
      try {
        const res = await fetch(`/api/radio?id=${encodeURIComponent(videoId)}`);
        const data = await res.json();
        const tracks = data.tracks || [];

        // 1. Dedicated Radio Tab Table
        const tbody = document.getElementById('radioTableBody');
        if (tbody) {
          tbody.innerHTML = '';
          tracks.slice(0, 25).forEach((t, i) => {
            const tr = document.createElement('tr');
            tr.className = 'track-row';
            tr.innerHTML = `
              <td class="track-num">${i + 1}</td>
              <td class="track-meta-cell">
                <div class="track-cover-mini-wrap">
                  <img class="track-cover-mini" src="${t.thumbnail}" alt="">
                </div>
                <div>
                  <div class="track-name-bold">${t.title}</div>
                  <div class="track-artist-muted">${t.artist}</div>
                </div>
              </td>
              <td class="track-time-cell">${t.duration || ''}</td>
              <td class="track-actions-cell">
                <button class="row-action-btn btn-add-q" title="Tambah ke Antrean">${Icons.plus(13)}</button>
                <button class="row-action-btn btn-dl" title="Unduh">${Icons.downloads(13)}</button>
              </td>
            `;
            tr.querySelector('.btn-add-q').addEventListener('click', (e) => {
              e.stopPropagation();
              player.addToQueueEnd(t);
              showToast(`Ditambahkan ke antrean: ${t.title}`);
            });
            tr.querySelector('.btn-dl').addEventListener('click', (e) => {
              e.stopPropagation();
              downloadTrack(t);
            });
            tr.addEventListener('click', () => player.playTrack(t));
            tbody.appendChild(tr);
          });
        }

        // 2. Queue Drawer Auto-Radio List
        const queueRadioList = document.getElementById('queueRadioList');
        if (queueRadioList) {
          queueRadioList.innerHTML = '';
          tracks.slice(0, 10).forEach(t => {
            const item = document.createElement('div');
            item.className = 'queue-item';
            item.innerHTML = `
              <div class="queue-item-meta">
                <img class="queue-item-cover" src="${t.thumbnail}" alt="">
                <div class="queue-item-info">
                  <div class="queue-item-title">${t.title}</div>
                  <div class="queue-item-artist">${t.artist}</div>
                </div>
              </div>
              <button class="row-action-btn btn-q-add" title="Tambah ke antrean">${Icons.plus(12)}</button>
            `;
            item.querySelector('.queue-item-meta').addEventListener('click', () => {
              player.playTrack(t);
            });
            item.querySelector('.btn-q-add').addEventListener('click', (e) => {
              e.stopPropagation();
              player.addToQueueEnd(t);
              showToast('Ditambahkan ke antrean');
            });
            queueRadioList.appendChild(item);
          });
        }
      } catch (e) {}
    }

    function renderFavorites() {
      const tbody = document.getElementById('favoritesTableBody');
      tbody.innerHTML = '';
      if (player.favorites.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 30px;">Belum ada lagu favorit. Tekan ikon hati pada pemutar bawah untuk menyimpan!</td></tr>';
        return;
      }
      player.favorites.forEach((t, i) => {
        const tr = document.createElement('tr');
        tr.className = 'track-row';
        tr.innerHTML = `
          <td class="track-num">${i + 1}</td>
          <td class="track-meta-cell">
            <div class="track-cover-mini-wrap">
              <img class="track-cover-mini" src="${t.thumbnail}" alt="">
            </div>
            <div>
              <div class="track-name-bold">${t.title}</div>
              <div class="track-artist-muted">${t.artist}</div>
            </div>
          </td>
          <td class="track-time-cell">${t.duration || ''}</td>
          <td class="track-actions-cell">
            <button class="row-action-btn btn-add-pl" title="Tambah ke Playlist">${Icons.plus(13)}</button>
            <button class="row-action-btn btn-dl" title="Unduh">${Icons.downloads(13)}</button>
          </td>
        `;
        tr.querySelector('.btn-add-pl').addEventListener('click', (e) => {
          e.stopPropagation();
          openAddToPlaylistModal(t);
        });
        tr.querySelector('.btn-dl').addEventListener('click', (e) => {
          e.stopPropagation();
          downloadTrack(t);
        });
        tr.addEventListener('click', () => player.playTrack(t));
        tbody.appendChild(tr);
      });
    }

    function renderHistory() {
      const tbody = document.getElementById('historyTableBody');
      tbody.innerHTML = '';
      if (player.history.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 30px;">Belum ada riwayat lagu.</td></tr>';
        return;
      }
      player.history.forEach((t, i) => {
        const tr = document.createElement('tr');
        tr.className = 'track-row';
        tr.innerHTML = `
          <td class="track-num">${i + 1}</td>
          <td class="track-meta-cell">
            <div class="track-cover-mini-wrap">
              <img class="track-cover-mini" src="${t.thumbnail}" alt="">
            </div>
            <div>
              <div class="track-name-bold">${t.title}</div>
              <div class="track-artist-muted">${t.artist}</div>
            </div>
          </td>
          <td class="track-time-cell">Diputar</td>
          <td class="track-actions-cell">
            <button class="row-action-btn btn-add-pl" title="Tambah ke Playlist">${Icons.plus(13)}</button>
            <button class="row-action-btn btn-dl" title="Unduh">${Icons.downloads(13)}</button>
          </td>
        `;
        tr.querySelector('.btn-add-pl').addEventListener('click', (e) => {
          e.stopPropagation();
          openAddToPlaylistModal(t);
        });
        tr.querySelector('.btn-dl').addEventListener('click', (e) => {
          e.stopPropagation();
          downloadTrack(t);
        });
        tr.addEventListener('click', () => player.playTrack(t));
        tbody.appendChild(tr);
      });
    }

    // 8. Custom Playlists Management
    function renderSidebarPlaylists() {
      const container = document.getElementById('sidebarPlaylistsList');
      container.innerHTML = '';
      (player.playlists || []).forEach(pl => {
        const item = document.createElement('div');
        item.className = 'nav-item';
        item.innerHTML = `
          <span class="nav-item-icon">${Icons.playlist(15)}</span>
          <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${pl.name}</span>
          <span class="nav-counter">${pl.tracks ? pl.tracks.length : 0}</span>
        `;
        item.addEventListener('click', () => openPlaylistView(pl.id));
        container.appendChild(item);
      });
    }

    let currentSelectedPlaylistId = null;
    function openPlaylistView(playlistId) {
      currentSelectedPlaylistId = playlistId;
      const pl = player.getPlaylist(playlistId);
      if (!pl) return;

      document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
      document.querySelectorAll('.view-section').forEach(el => el.classList.remove('active'));
      document.getElementById('view-playlist').classList.add('active');

      document.getElementById('playlistViewTitle').textContent = pl.name;
      document.getElementById('playlistViewDesc').textContent = pl.description || `${pl.tracks.length} lagu di dalam playlist ini`;

      const tbody = document.getElementById('playlistTracksTableBody');
      tbody.innerHTML = '';
      if (!pl.tracks || pl.tracks.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 30px;">Playlist ini masih kosong. Tambahkan lagu dari pencarian atau favorit!</td></tr>';
        return;
      }

      pl.tracks.forEach((t, i) => {
        const tr = document.createElement('tr');
        tr.className = 'track-row';
        tr.innerHTML = `
          <td class="track-num">${i + 1}</td>
          <td class="track-meta-cell">
            <div class="track-cover-mini-wrap">
              <img class="track-cover-mini" src="${t.thumbnail}" alt="">
            </div>
            <div>
              <div class="track-name-bold">${t.title}</div>
              <div class="track-artist-muted">${t.artist}</div>
            </div>
          </td>
          <td class="track-time-cell">${t.duration || ''}</td>
          <td class="track-actions-cell">
            <button class="row-action-btn btn-del" title="Hapus dari Playlist">${Icons.trash(13)}</button>
          </td>
        `;
        tr.querySelector('.btn-del').addEventListener('click', (e) => {
          e.stopPropagation();
          player.removeTrackFromPlaylist(pl.id, t.id);
          openPlaylistView(pl.id);
          refreshSidebars();
          showToast(`Dihapus dari ${pl.name}`);
        });
        tr.addEventListener('click', () => player.playTrack(t));
        tbody.appendChild(tr);
      });
    }

    document.getElementById('btnPlayAllPlaylist').addEventListener('click', () => {
      if (!currentSelectedPlaylistId) return;
      const pl = player.getPlaylist(currentSelectedPlaylistId);
      if (pl && pl.tracks && pl.tracks.length > 0) {
        player.setQueue(pl.tracks, 0);
        showToast(`Memutar playlist "${pl.name}"`);
      }
    });

    document.getElementById('btnDeletePlaylist').addEventListener('click', () => {
      if (!currentSelectedPlaylistId) return;
      if (confirm('Yakin ingin menghapus playlist ini?')) {
        player.deletePlaylist(currentSelectedPlaylistId);
        refreshSidebars();
        switchView('home');
        showToast('Playlist dihapus');
      }
    });

    document.getElementById('btnNewPlaylist').addEventListener('click', () => {
      document.getElementById('inputPlaylistName').value = '';
      document.getElementById('inputPlaylistDesc').value = '';
      document.getElementById('modalCreatePlaylist').classList.add('show');
      document.getElementById('modalBackdrop').classList.add('show');
    });

    document.getElementById('btnSubmitCreatePlaylist').addEventListener('click', () => {
      const name = document.getElementById('inputPlaylistName').value.trim();
      const desc = document.getElementById('inputPlaylistDesc').value.trim();
      if (!name) {
        showToast('Beri nama untuk playlist Anda');
        return;
      }
      const pl = player.createPlaylist(name, desc);
      closeModals();
      refreshSidebars();
      openPlaylistView(pl.id);
      showToast(`Playlist "${name}" berhasil dibuat`);
    });

    let targetTrackForPlaylist = null;
    function openAddToPlaylistModal(track) {
      targetTrackForPlaylist = track;
      document.getElementById('addToPlaylistTrackTitle').textContent = `Tambahkan "${track.title}" ke:`;
      const container = document.getElementById('addToPlaylistContainer');
      container.innerHTML = '';

      if (player.playlists.length === 0) {
        container.innerHTML = '<div style="color: var(--text-muted); font-size: 12px; padding: 10px 0;">Belum ada playlist. Buat playlist baru terlebih dahulu!</div>';
      } else {
        player.playlists.forEach(pl => {
          const btn = document.createElement('button');
          btn.className = 'action-btn';
          btn.style.width = '100%';
          btn.style.justifyContent = 'space-between';
          btn.innerHTML = `<span style="display:flex;align-items:center;gap:8px;">${Icons.playlist(14)} ${pl.name}</span><span style="opacity: 0.6;">${pl.tracks.length} lagu</span>`;
          btn.addEventListener('click', () => {
            const added = player.addTrackToPlaylist(pl.id, targetTrackForPlaylist);
            closeModals();
            refreshSidebars();
            showToast(added ? `Ditambahkan ke ${pl.name}` : `Lagu sudah ada di ${pl.name}`);
          });
          container.appendChild(btn);
        });
      }
      document.getElementById('modalAddToPlaylist').classList.add('show');
      document.getElementById('modalBackdrop').classList.add('show');
    }

    document.getElementById('btnDockAddToPlaylist').addEventListener('click', () => {
      if (player.currentTrack) openAddToPlaylistModal(player.currentTrack);
    });

    // 9. Search Execution
    const globalSearchInput = document.getElementById('globalSearchInput');
    let searchTimer = null;

    globalSearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') runSearch(globalSearchInput.value.trim());
    });

    globalSearchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      const q = globalSearchInput.value.trim();
      if (!q) return;
      searchTimer = setTimeout(() => runSearch(q), 500);
    });

    let currentSearchResults = [];
    let currentSearchFilter = 'all';
    let lastSearchQuery = '';

    async function runSearch(query) {
      if (!query) return;
      lastSearchQuery = query;
      switchView('search');
      document.getElementById('searchMeta').textContent = `Mencari "${query}" di YouTube Music...`;
      const tbody = document.getElementById('searchResultsTableBody');
      const similarSection = document.getElementById('searchSimilarSection');
      const similarGrid = document.getElementById('searchSimilarGrid');
      const artistHeroCard = document.getElementById('searchArtistHeroCard');
      const albumsSection = document.getElementById('searchAlbumsSection');
      const albumsGrid = document.getElementById('searchAlbumsGrid');

      tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 30px;">Memuat hasil dari YouTube Music...</td></tr>';
      if (artistHeroCard) artistHeroCard.style.display = 'none';
      if (albumsSection) albumsSection.style.display = 'none';

      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
        const data = await res.json();
        currentSearchResults = data.results || [];

        // Check if query matches artist profile or discography
        fetch(`/api/artist?name=${encodeURIComponent(query)}`)
          .then(r => r.json())
          .then(artData => {
            if (artData && artData.top_tracks && artData.top_tracks.length > 0 && artistHeroCard) {
              artistHeroCard.style.display = 'block';
              artistHeroCard.innerHTML = `
                <div class="artist-header-hero" style="padding: 20px 24px; margin-bottom: 0;">
                  <div class="artist-avatar-wrap" style="width: 80px; height: 80px;">
                    <img class="artist-avatar-img" src="${artData.thumbnail}" alt="">
                  </div>
                  <div class="artist-hero-info">
                    <div class="artist-badge-verified">Hasil Artis Teratas</div>
                    <h3 style="font-size: 22px; font-weight: 800; margin-bottom: 2px;">${artData.name}</h3>
                    <div style="font-size: 12px; color: var(--md-sys-color-on-surface-variant); margin-bottom: 10px;">${artData.monthly_listeners} â€¢ ${artData.bio.slice(0, 95)}...</div>
                    <div style="display:flex;gap:10px;">
                      <button class="action-btn highlight btn-open-art-profile">Buka Profil & Bio Artis</button>
                      <button class="action-btn btn-play-art-top">Putar Musik Artis</button>
                    </div>
                  </div>
                </div>
              `;
              artistHeroCard.querySelector('.btn-open-art-profile').onclick = () => openArtistProfile(artData.name);
              artistHeroCard.querySelector('.btn-play-art-top').onclick = () => {
                player.setQueue(artData.top_tracks, 0);
                showToast(`Memutar top tracks ${artData.name}`);
              };

              // Also render albums in albums section
              if (artData.albums && artData.albums.length > 0 && albumsSection && albumsGrid) {
                albumsSection.style.display = 'block';
                albumsGrid.innerHTML = '';
                artData.albums.forEach(alb => {
                  const card = document.createElement('div');
                  card.className = 'media-card';
                  card.innerHTML = `
                    <div class="card-img-wrap">
                      <img class="card-img" src="${alb.thumbnail || 'https://i.ytimg.com/vi/yKNxeF4KMsY/hqdefault.jpg'}" alt="">
                      <div class="card-play-overlay">${Icons.play(16)}</div>
                    </div>
                    <div class="card-title">${alb.title}</div>
                    <div class="card-artist">${alb.year} â€¢ ${alb.track_count} Lagu</div>
                  `;
                  card.onclick = () => openAlbumView(alb.title, artData.name);
                  albumsGrid.appendChild(card);
                });
              }
            }
          })
          .catch(() => {});

        renderFilteredSearch();

        // Also fetch similar genre / recommendations
        if (similarSection && similarGrid) {
          const simRes = await fetch(`/api/search?q=${encodeURIComponent(query + ' similar songs remix')}`);
          const simData = await simRes.json();
          const simList = (simData.results || []).filter(s => !currentSearchResults.some(x => x.id === s.id)).slice(0, 6);
          if (simList.length > 0) {
            similarSection.style.display = 'block';
            similarGrid.innerHTML = '';
            simList.forEach(t => {
              const card = document.createElement('div');
              card.className = 'media-card';
              card.innerHTML = `
                <div class="card-img-wrap">
                  <img class="card-img" src="${t.thumbnail}" alt="">
                  <div class="card-play-overlay">${Icons.play(16)}</div>
                </div>
                <div class="card-title">${t.title}</div>
                <div class="card-artist"><span class="artist-link">${t.artist}</span></div>
              `;
              card.querySelector('.artist-link').onclick = (e) => {
                e.stopPropagation();
                openArtistProfile(t.artist);
              };
              card.addEventListener('click', () => player.playTrack(t));
              similarGrid.appendChild(card);
            });
          } else {
            similarSection.style.display = 'none';
          }
        }
      } catch (e) {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--accent-red); padding: 30px;">Error: ${e.message}</td></tr>`;
      }
    }

    async function renderFilteredSearch() {
      const tbody = document.getElementById('searchResultsTableBody');
      const tableEl = document.querySelector('#view-search .track-table');
      const artistHeroCard = document.getElementById('searchArtistHeroCard');
      const albumsSection = document.getElementById('searchAlbumsSection');
      const albumsGrid = document.getElementById('searchAlbumsGrid');
      tbody.innerHTML = '';
      if (tableEl) tableEl.style.display = 'table';

      let list = [...currentSearchResults];

      if (currentSearchFilter === 'video') {
        if (artistHeroCard) artistHeroCard.style.display = 'none';
        if (albumsSection) albumsSection.style.display = 'none';
        const filtered = list.filter(t => t.title.toLowerCase().includes('video') || t.title.toLowerCase().includes('mv') || t.title.toLowerCase().includes('live'));
        if (filtered.length > 0) {
          list = filtered;
        } else if (lastSearchQuery) {
          tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 30px;">Mencari Video & MV resmi...</td></tr>';
          try {
            const vRes = await fetch(`/api/search?q=${encodeURIComponent(lastSearchQuery + ' official music video')}`);
            const vData = await vRes.json();
            if (vData.results && vData.results.length > 0) {
              list = vData.results;
            }
          } catch(e) {}
        }
      } else if (currentSearchFilter === 'albums') {
        if (artistHeroCard) artistHeroCard.style.display = 'none';
        if (albumsSection) albumsSection.style.display = 'block';
        if (albumsGrid && albumsGrid.children.length === 0 && lastSearchQuery) {
          try {
            const albRes = await fetch(`/api/search?q=${encodeURIComponent(lastSearchQuery + ' album')}`);
            const albData = await albRes.json();
            if (albData.results && albData.results.length > 0) {
              albumsGrid.innerHTML = '';
              albData.results.slice(0, 6).forEach(alb => {
                const card = document.createElement('div');
                card.className = 'media-card';
                card.innerHTML = `
                  <div class="card-img-wrap">
                    <img class="card-img" src="${alb.thumbnail || 'https://i.ytimg.com/vi/yKNxeF4KMsY/hqdefault.jpg'}" alt="">
                    <div class="card-play-overlay">${Icons.play(16)}</div>
                  </div>
                  <div class="card-title">${alb.title}</div>
                  <div class="card-artist">${alb.artist}</div>
                `;
                card.onclick = () => openAlbumView(alb.title, alb.artist);
                albumsGrid.appendChild(card);
              });
            }
          } catch(e) {}
        }
        const albumTracks = list.filter(t => !t.title.toLowerCase().includes('cover') && !t.title.toLowerCase().includes('instrumental'));
        list = albumTracks.length > 0 ? albumTracks : list;
      } else if (currentSearchFilter === 'artists') {
        if (artistHeroCard) artistHeroCard.style.display = 'block';
        if (albumsSection) albumsSection.style.display = 'none';
        list = list.slice(0, 10);
      } else if (currentSearchFilter === 'songs') {
        if (artistHeroCard) artistHeroCard.style.display = 'none';
        if (albumsSection) albumsSection.style.display = 'none';
        list = currentSearchResults;
      } else {
        // 'all'
      }

      if (list.length === 0) {
        list = currentSearchResults; // Always fallback to all results so user never gets blank/empty
      }

      document.getElementById('searchMeta').textContent = `Ditemukan ${list.length} hasil untuk pencarian "${lastSearchQuery || ''}"`;

      tbody.innerHTML = '';
      list.forEach((t, i) => {
        const tr = document.createElement('tr');
        tr.className = 'track-row';
        tr.innerHTML = `
          <td class="track-num">${i + 1}</td>
          <td class="track-meta-cell">
            <div class="track-cover-mini-wrap">
              <img class="track-cover-mini" src="${t.thumbnail}" alt="">
            </div>
            <div>
              <div class="track-name-bold">${t.title}</div>
              <div class="track-artist-muted"><span class="artist-link">${t.artist}</span></div>
            </div>
          </td>
          <td class="track-time-cell">${t.duration || ''}</td>
          <td class="track-actions-cell">
            <button class="row-action-btn btn-add-q" title="Tambah ke Antrean">${Icons.plus(13)}</button>
            <button class="row-action-btn btn-add-pl" title="Tambah ke Playlist">${Icons.playlist(13)}</button>
            <button class="row-action-btn btn-dl" title="Unduh Lagu">${Icons.downloads(13)}</button>
          </td>
        `;
        const link = tr.querySelector('.artist-link');
        if (link) {
          link.addEventListener('click', (e) => {
            e.stopPropagation();
            openArtistProfile(t.artist);
          });
        }
        tr.querySelector('.btn-add-q').addEventListener('click', (e) => {
          e.stopPropagation();
          player.addToQueueEnd(t);
          showToast(`Ditambahkan ke antrean: ${t.title}`);
        });
        tr.querySelector('.btn-add-pl').addEventListener('click', (e) => {
          e.stopPropagation();
          openAddToPlaylistModal(t);
        });
        tr.querySelector('.btn-dl').addEventListener('click', (e) => {
          e.stopPropagation();
          downloadTrack(t);
        });
        tr.addEventListener('click', () => player.playTrack(t));
        tbody.appendChild(tr);
      });
    }

    document.querySelectorAll('.search-filter-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('.search-filter-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        currentSearchFilter = chip.dataset.filter;
        renderFilteredSearch();
      });
    });

    // 10. Direct Mode Toggles & Lyrics Sync Controls
    const btnToggleTranslit = document.getElementById('btnToggleTranslit');
    if (btnToggleTranslit) {
      btnToggleTranslit.addEventListener('click', () => {
        const active = lyricsEngine.toggleRoman();
        btnToggleTranslit.classList.toggle('active', active);
        updateMoreMenuSwitches();
        showToast(active ? 'Romanisasi / Romaji Aktif' : 'Romanisasi Disembunyikan');
      });
    }

    const btnToggleTranslate = document.getElementById('btnToggleTranslate');
    if (btnToggleTranslate) {
      btnToggleTranslate.addEventListener('click', () => {
        const active = lyricsEngine.toggleTranslation();
        btnToggleTranslate.classList.toggle('active', active);
        updateMoreMenuSwitches();
        showToast(active ? 'Terjemahan Subtitle Aktif' : 'Terjemahan Disembunyikan');
      });
    }
    if (btnToggleTranslate) {
      btnToggleTranslate.addEventListener('click', () => {
        const active = lyricsEngine.toggleTranslation();
        btnToggleTranslate.classList.toggle('active', active);
        showToast(active ? 'Terjemahan Subtitle Aktif' : 'Terjemahan Disembunyikan');
      });
    }

    const btnToggleSyncBar = document.getElementById('btnToggleSyncBar');
    const lyricsSyncBar = document.getElementById('lyricsSyncBar');
    if (btnToggleSyncBar && lyricsSyncBar) {
      btnToggleSyncBar.addEventListener('click', () => {
        lyricsSyncBar.classList.toggle('hidden');
        btnToggleSyncBar.classList.toggle('active', !lyricsSyncBar.classList.contains('hidden'));
      });
    }

    const btnAutoPitchSync = document.getElementById('btnAutoPitchSync');
    if (btnAutoPitchSync) {
      btnAutoPitchSync.addEventListener('click', () => {
        const active = lyricsEngine.toggleAutoPitchSync();
        btnAutoPitchSync.classList.toggle('active', active);
        showToast(active ? 'Auto-Pas Nada (Pitch Sync) Aktif' : 'Auto-Pas Nada Dimatikan');
      });
    }

    function updateOffsetDisplay(newOffset) {
      const syncDisp = document.getElementById('syncOffsetDisplay');
      if (syncDisp) {
        syncDisp.textContent = (newOffset > 0 ? '+' : '') + newOffset + ' ms';
      }
      const syncWide = document.getElementById('syncWideSlider');
      if (syncWide) {
        syncWide.value = newOffset;
      }
      if (player.currentTrack?.id) {
        lyricsEngine.setTrackOffset(player.currentTrack.id, newOffset);
      }
    }

    const syncWideSlider = document.getElementById('syncWideSlider');
    if (syncWideSlider) {
      syncWideSlider.addEventListener('input', (e) => {
        const val = parseInt(e.target.value);
        updateOffsetDisplay(lyricsEngine.setOffset(val));
      });
    }

    const bM5s = document.getElementById('btnOffsetMinus5000');
    if (bM5s) bM5s.addEventListener('click', () => updateOffsetDisplay(lyricsEngine.adjustOffset(-5000)));
    const bM1s = document.getElementById('btnOffsetMinus1000');
    if (bM1s) bM1s.addEventListener('click', () => updateOffsetDisplay(lyricsEngine.adjustOffset(-1000)));
    const bM100 = document.getElementById('btnOffsetMinus100');
    if (bM100) bM100.addEventListener('click', () => updateOffsetDisplay(lyricsEngine.adjustOffset(-100)));
    const bP100 = document.getElementById('btnOffsetPlus100');
    if (bP100) bP100.addEventListener('click', () => updateOffsetDisplay(lyricsEngine.adjustOffset(100)));
    const bP1s = document.getElementById('btnOffsetPlus1000');
    if (bP1s) bP1s.addEventListener('click', () => updateOffsetDisplay(lyricsEngine.adjustOffset(1000)));
    const bP5s = document.getElementById('btnOffsetPlus5000');
    if (bP5s) bP5s.addEventListener('click', () => updateOffsetDisplay(lyricsEngine.adjustOffset(5000)));
    const bReset = document.getElementById('btnOffsetReset');
    if (bReset) bReset.addEventListener('click', () => updateOffsetDisplay(lyricsEngine.resetOffset()));

    const bAutoCal = document.getElementById('btnAutoCalibrate');
    if (bAutoCal) {
      bAutoCal.addEventListener('click', () => {
        const curTimeMs = (player.audio.currentTime || 0) * 1000;
        const newOff = lyricsEngine.autoCalibrate(curTimeMs);
        updateOffsetDisplay(newOff);
        showToast(`Auto-Kalibrasi: ${newOff > 0 ? '+' : ''}${newOff} ms diselaraskan`);
      });
    }

    // Stage Mode Toggles
    const btnToggleStageMode = document.getElementById('btnToggleStageMode');
    const btnStageToggleMode = document.getElementById('btnStageToggleMode');
    function toggleStage(forceState) {
      const isStage = lyricsEngine.toggleStageMode(forceState);
      if (btnToggleStageMode) btnToggleStageMode.classList.toggle('active', isStage);
      if (btnStageToggleMode) btnStageToggleMode.textContent = isStage ? 'Mode Klasik' : 'Mode Panggung';
      renderStageQueue();
      showToast(isStage ? 'Mode Panggung Penuh Aktif' : 'Mode Klasik Aktif');
    }
    if (btnToggleStageMode) btnToggleStageMode.addEventListener('click', () => toggleStage());
    if (btnStageToggleMode) btnStageToggleMode.addEventListener('click', () => toggleStage(false));

    // Queue Drawer toggles
    const queueDrawer = document.getElementById('queueDrawer');
    function toggleQueue(forceState) {
      if (!queueDrawer) return;
      const open = forceState !== undefined ? forceState : !queueDrawer.classList.contains('open');
      queueDrawer.classList.toggle('open', open);
    }
    const bDockQ = document.getElementById('btnDockQueue');
    if (bDockQ) bDockQ.addEventListener('click', () => toggleQueue());
    const bLyQ = document.getElementById('btnLyricsQueue');
    if (bLyQ) bLyQ.addEventListener('click', () => toggleQueue());
    const bCloseQ = document.getElementById('btnCloseQueue');
    if (bCloseQ) bCloseQ.addEventListener('click', () => toggleQueue(false));
    const bClearQ = document.getElementById('btnClearQueue');
    if (bClearQ) {
      bClearQ.addEventListener('click', () => {
        player.clearQueue();
        showToast('Antrean dibersihkan');
      });
    }

    // 11. Robust Lyrics Overlay Hide / Toggle
    const lyricsOverlay = document.getElementById('lyricsOverlay');
    const btnDockLyrics = document.getElementById('btnDockLyrics');
    const btnOpenLyrics = document.getElementById('btnOpenLyrics');

    function toggleLyrics(forcedState) {
      const isCurrentlyVisible = lyricsOverlay.classList.contains('visible');
      const targetState = forcedState !== undefined ? forcedState : !isCurrentlyVisible;

      lyricsOverlay.classList.toggle('visible', targetState);
      btnDockLyrics.classList.toggle('active', targetState);
      btnOpenLyrics.classList.toggle('active', targetState);
    }

    // Dedicated Hide Buttons & Click Triggers
    document.getElementById('btnHideLyrics').addEventListener('click', () => toggleLyrics(false));
    document.getElementById('btnCloseLyrics').addEventListener('click', () => toggleLyrics(false));
    btnOpenLyrics.addEventListener('click', () => toggleLyrics());
    btnDockLyrics.addEventListener('click', () => toggleLyrics());

    // Toggle Sidebar Hide / Show (Metrolist Dynamic Island Offset)
    const sidebar = document.getElementById('appSidebar');
    document.getElementById('btnToggleSidebar').addEventListener('click', () => {
      sidebar.classList.toggle('collapsed');
      document.body.classList.toggle('sidebar-is-collapsed', sidebar.classList.contains('collapsed'));
      showToast(sidebar.classList.contains('collapsed') ? 'Sidebar disembunyikan' : 'Sidebar ditampilkan');
    });

    // 12. METROLIST M3 DOCK MORE OPTIONS POPUP (Titik 3) WIRING
    const btnDockMore = document.getElementById('btnDockMore');
    const dockMoreMenu = document.getElementById('dockMoreMenu');
    const btnCloseMoreMenu = document.getElementById('btnCloseMoreMenu');

    function toggleMoreMenu(forceState) {
      if (!dockMoreMenu) return;
      const willClose = forceState !== undefined ? forceState : !dockMoreMenu.classList.contains('hidden');
      dockMoreMenu.classList.toggle('hidden', willClose);
      if (btnDockMore) btnDockMore.classList.toggle('active', !willClose);
      updateMoreMenuSwitches();
    }

    if (btnDockMore) {
      btnDockMore.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleMoreMenu();
      });
    }

    if (btnCloseMoreMenu) {
      btnCloseMoreMenu.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleMoreMenu(true);
      });
    }

    document.addEventListener('click', (e) => {
      if (dockMoreMenu && !dockMoreMenu.classList.contains('hidden')) {
        if (!dockMoreMenu.contains(e.target) && (!btnDockMore || !btnDockMore.contains(e.target))) {
          toggleMoreMenu(true);
        }
      }
    });

    function updateMoreMenuSwitches() {
      const swTranslit = document.getElementById('switchMenuTranslit');
      const swTranslate = document.getElementById('switchMenuTranslate');
      const selLang = document.getElementById('selectMenuLyricsLang');
      const selSettingsLang = document.getElementById('selectSettingsTargetLang');
      const badgeSync = document.getElementById('badgeMenuSync');
      const badgeStage = document.getElementById('badgeMenuStage');

      const isRoman = lyricsEngine.settings.showRoman;
      const isTrans = lyricsEngine.settings.showTranslation;
      const curLang = localStorage.getItem('aster_lyrics_lang') || 'id';

      if (swTranslit) swTranslit.classList.toggle('active', isRoman);
      if (swTranslate) swTranslate.classList.toggle('active', isTrans);
      if (selLang) selLang.value = curLang;
      if (selSettingsLang) selSettingsLang.value = curLang;

      const syncBar = document.getElementById('lyricsSyncBar');
      if (badgeSync && syncBar) {
        badgeSync.textContent = syncBar.classList.contains('hidden') ? 'Tutup' : 'Aktif';
        badgeSync.style.color = syncBar.classList.contains('hidden') ? 'var(--text-muted)' : 'var(--md-sys-color-primary)';
      }
      if (badgeStage) {
        badgeStage.textContent = lyricsEngine.isStageMode ? 'Aktif' : 'Buka';
        badgeStage.style.color = lyricsEngine.isStageMode ? 'var(--md-sys-color-primary)' : 'var(--text-muted)';
      }
    }

    const itemTranslit = document.getElementById('menuItemTranslit');
    if (itemTranslit) {
      itemTranslit.addEventListener('click', (e) => {
        e.stopPropagation();
        const active = lyricsEngine.toggleRoman();
        updateMoreMenuSwitches();
        showToast(active ? 'Translit (Romaji / Hangul) Aktif' : 'Translit Disembunyikan');
      });
    }

    const itemTranslate = document.getElementById('menuItemTranslate');
    if (itemTranslate) {
      itemTranslate.addEventListener('click', (e) => {
        e.stopPropagation();
        const active = lyricsEngine.toggleTranslation();
        updateMoreMenuSwitches();
        showToast(active ? 'Terjemahan Subtitle Aktif' : 'Terjemahan Disembunyikan');
      });
    }

    function changeLyricsLanguage(lang) {
      localStorage.setItem('aster_lyrics_lang', lang);
      updateMoreMenuSwitches();
      const langNames = { id: 'Bahasa Indonesia', en: 'English', ja: 'Jepang', ko: 'Korea', es: 'Spanyol', jv: 'Bahasa Jawa', ms: 'Bahasa Melayu' };
      showToast(`Bahasa lirik diubah ke: ${langNames[lang] || lang}`);
      if (player && player.currentTrack) {
        loadLyricsForTrack(player.currentTrack);
      }
    }

    const selectMenuLang = document.getElementById('selectMenuLyricsLang');
    if (selectMenuLang) {
      selectMenuLang.addEventListener('change', (e) => changeLyricsLanguage(e.target.value));
      selectMenuLang.addEventListener('click', (e) => e.stopPropagation());
    }

    const selectSettingsLang = document.getElementById('selectSettingsTargetLang');
    if (selectSettingsLang) {
      selectSettingsLang.addEventListener('change', (e) => changeLyricsLanguage(e.target.value));
    }

    const checkAutoRoman = document.getElementById('checkAutoRoman');
    if (checkAutoRoman) {
      checkAutoRoman.checked = lyricsEngine.settings.showRoman;
      checkAutoRoman.addEventListener('change', () => {
        lyricsEngine.settings.showRoman = checkAutoRoman.checked;
        lyricsEngine.saveSettings();
        lyricsEngine.render();
        updateMoreMenuSwitches();
      });
    }

    const checkAutoTranslate = document.getElementById('checkAutoTranslate');
    if (checkAutoTranslate) {
      checkAutoTranslate.checked = lyricsEngine.settings.showTranslation;
      checkAutoTranslate.addEventListener('change', () => {
        lyricsEngine.settings.showTranslation = checkAutoTranslate.checked;
        lyricsEngine.saveSettings();
        lyricsEngine.render();
        updateMoreMenuSwitches();
      });
    }

    const itemSyncBar = document.getElementById('menuItemSyncBar');
    if (itemSyncBar) {
      itemSyncBar.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleLyrics(true);
        const lyricsSyncBar = document.getElementById('lyricsSyncBar');
        if (lyricsSyncBar) lyricsSyncBar.classList.toggle('hidden');
        updateMoreMenuSwitches();
      });
    }

    const itemQueue = document.getElementById('menuItemQueue');
    if (itemQueue) {
      itemQueue.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleQueue(true);
        toggleMoreMenu(true);
      });
    }

    const itemStageMode = document.getElementById('menuItemStageMode');
    if (itemStageMode) {
      itemStageMode.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleLyrics(true);
        lyricsEngine.toggleStageMode();
        updateMoreMenuSwitches();
      });
    }

    const itemSettings = document.getElementById('menuItemSettings');
    if (itemSettings) {
      itemSettings.addEventListener('click', (e) => {
        e.stopPropagation();
        switchView('settings');
        toggleMoreMenu(true);
      });
    }

    const itemDownload = document.getElementById('menuItemDownload');
    if (itemDownload) {
      itemDownload.addEventListener('click', (e) => {
        e.stopPropagation();
        if (player && player.currentTrack) {
          downloadTrack(player.currentTrack);
        } else {
          showToast('Tidak ada lagu yang sedang diputar');
        }
        toggleMoreMenu(true);
      });
    }

    // Top Header Pengaturan Button
    const btnOpenSettings = document.getElementById('btnOpenSettings');
    if (btnOpenSettings) {
      btnOpenSettings.addEventListener('click', () => switchView('settings'));
    }

    // 11. Lyrics Settings Modal Handlers
    const modalLyricsSettings = document.getElementById('modalLyricsSettings');
    const settingAnimStyle = document.getElementById('settingAnimStyle');
    const settingScrollSpeed = document.getElementById('settingScrollSpeed');
    const settingFontSize = document.getElementById('settingFontSize');
    const settingFontWeight = document.getElementById('settingFontWeight');
    const settingAlignment = document.getElementById('settingAlignment');
    const settingShowRoman = document.getElementById('settingShowRoman');
    const settingShowTrans = document.getElementById('settingShowTrans');
    const settingBlurAmount = document.getElementById('settingBlurAmount');

    document.getElementById('btnLyricsSettings').addEventListener('click', () => {
      settingAnimStyle.value = lyricsEngine.settings.animationStyle;
      settingScrollSpeed.value = lyricsEngine.settings.scrollSpeed;
      settingFontSize.value = lyricsEngine.settings.fontSize;
      document.getElementById('labelFontSize').textContent = `${lyricsEngine.settings.fontSize} px`;
      settingFontWeight.value = lyricsEngine.settings.fontWeight;
      settingAlignment.value = lyricsEngine.settings.alignment;
      settingShowRoman.checked = lyricsEngine.settings.showRoman;
      settingShowTrans.checked = lyricsEngine.settings.showTranslation;
      document.getElementById('labelSyncOffset').textContent = `${lyricsEngine.settings.timeOffsetMs || 0} ms`;

      modalLyricsSettings.classList.add('show');
      document.getElementById('modalBackdrop').classList.add('show');
    });

    settingAnimStyle.addEventListener('change', (e) => {
      lyricsEngine.updateSettings({ animationStyle: e.target.value });
      showToast(`Animasi: ${e.target.options[e.target.selectedIndex].text}`);
    });

    settingScrollSpeed.addEventListener('change', (e) => {
      lyricsEngine.updateSettings({ scrollSpeed: e.target.value });
      showToast(`Fisika Scroll: ${e.target.options[e.target.selectedIndex].text}`);
    });

    settingFontSize.addEventListener('input', (e) => {
      const val = parseInt(e.target.value);
      document.getElementById('labelFontSize').textContent = `${val} px`;
      lyricsEngine.updateSettings({ fontSize: val });
    });

    settingFontWeight.addEventListener('change', (e) => {
      lyricsEngine.updateSettings({ fontWeight: e.target.value });
    });

    settingAlignment.addEventListener('change', (e) => {
      lyricsEngine.updateSettings({ alignment: e.target.value });
    });

    settingShowRoman.addEventListener('change', (e) => {
      lyricsEngine.updateSettings({ showRoman: e.target.checked });
    });

    settingShowTrans.addEventListener('change', (e) => {
      lyricsEngine.updateSettings({ showTranslation: e.target.checked });
    });

    settingBlurAmount.addEventListener('input', (e) => {
      const px = e.target.value;
      document.getElementById('labelBlurAmount').textContent = `${px} px`;
      document.documentElement.style.setProperty('--canvas-blur', `${px}px`);
    });

    // Time offset calibration buttons
    function updateOffsetLabel() {
      const ms = lyricsEngine.settings.timeOffsetMs || 0;
      document.getElementById('labelSyncOffset').textContent = `${ms > 0 ? '+' : ''}${ms} ms`;
      showToast(`Offset sinkronisasi: ${ms > 0 ? '+' : ''}${ms} ms`);
    }

    document.getElementById('btnOffsetMinus200').addEventListener('click', () => { lyricsEngine.adjustOffset(-200); updateOffsetLabel(); });
    document.getElementById('btnOffsetMinus50').addEventListener('click', () => { lyricsEngine.adjustOffset(-50); updateOffsetLabel(); });
    document.getElementById('btnOffsetReset').addEventListener('click', () => { lyricsEngine.resetOffset(); updateOffsetLabel(); });
    document.getElementById('btnOffsetPlus50').addEventListener('click', () => { lyricsEngine.adjustOffset(50); updateOffsetLabel(); });
    document.getElementById('btnOffsetPlus200').addEventListener('click', () => { lyricsEngine.adjustOffset(200); updateOffsetLabel(); });

    // 12. Modals: Equalizer, Sleep Timer, Shortcuts
    window.closeModals = function() {
      document.querySelectorAll('.pro-modal').forEach(m => m.classList.remove('show'));
      document.getElementById('modalBackdrop').classList.remove('show');
    };

    document.getElementById('btnOpenEq').addEventListener('click', () => {
      document.getElementById('modalEq').classList.add('show');
      document.getElementById('modalBackdrop').classList.add('show');
    });

    document.getElementById('btnOpenTimer').addEventListener('click', () => {
      document.getElementById('modalTimer').classList.add('show');
      document.getElementById('modalBackdrop').classList.add('show');
    });

    document.getElementById('btnShortcuts').addEventListener('click', () => {
      document.getElementById('modalShortcuts').classList.add('show');
      document.getElementById('modalBackdrop').classList.add('show');
    });

    document.getElementById('modalBackdrop').addEventListener('click', closeModals);

    // Sleep Timer
    let sleepTimeout = null;
    window.setSleepTimer = function(minutes) {
      clearTimeout(sleepTimeout);
      const label = document.getElementById('timerLabel');
      if (minutes === 0) {
        label.textContent = 'Sleep Timer';
        showToast('Sleep timer dimatikan');
      } else if (minutes === -1) {
        label.textContent = 'Timer: Akhir Lagu';
        showToast('Musik akan berhenti di akhir lagu ini');
      } else {
        label.textContent = `Timer: ${minutes}m`;
        showToast(`Musik akan berhenti otomatis dalam ${minutes} menit`);
        sleepTimeout = setTimeout(() => {
          player.audio.pause();
          label.textContent = 'Sleep Timer';
          showToast('Sleep timer: Pemutaran dihentikan');
        }, minutes * 60 * 1000);
      }
      closeModals();
    };

    // Equalizer 5-Band Slider Wiring
    const eqSliders = [
      document.getElementById('eqSlider0'),
      document.getElementById('eqSlider1'),
      document.getElementById('eqSlider2'),
      document.getElementById('eqSlider3'),
      document.getElementById('eqSlider4')
    ];
    const eqValLabels = [
      document.getElementById('eqVal0'),
      document.getElementById('eqVal1'),
      document.getElementById('eqVal2'),
      document.getElementById('eqVal3'),
      document.getElementById('eqVal4')
    ];

    eqSliders.forEach((sl, idx) => {
      sl.value = player.eqGains[idx] || 0;
      eqValLabels[idx].textContent = `${sl.value > 0 ? '+' : ''}${sl.value} dB`;
      sl.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        eqValLabels[idx].textContent = `${val > 0 ? '+' : ''}${val} dB`;
        player.setEqBand(idx, val);
      });
    });

    document.querySelectorAll('.preset-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        document.querySelectorAll('.preset-pill').forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        const gains = player.setEqPreset(pill.dataset.preset);
        gains.forEach((g, i) => {
          eqSliders[i].value = g;
          eqValLabels[i].textContent = `${g > 0 ? '+' : ''}${g} dB`;
        });
        showToast(`Preset EQ: ${pill.textContent}`);
      });
    });

    // DSP Normalizer Toggle in Dock
    document.getElementById('btnDockDsp').addEventListener('click', () => {
      const isEnabled = player.toggleLoudnessNormalization();
      document.getElementById('dspStatus').textContent = isEnabled ? 'DSP Normalizer: Aktif' : 'DSP Normalizer: Nonaktif';
      btnDockDsp.classList.toggle('active', isEnabled);
      showToast(`DSP Loudness Normalizer: ${isEnabled ? 'AKTIF' : 'NONAKTIF'}`);
    });

    // Auto-Radio Mode Toggle
    document.getElementById('toggleRadioMode').addEventListener('click', () => {
      const isEnabled = player.toggleAutoRadio();
      document.getElementById('radioStateText').textContent = isEnabled ? 'Radio Mode: AKTIF' : 'Radio Mode: NONAKTIF';
      showToast(`Auto-Radio: ${isEnabled ? 'AKTIF' : 'NONAKTIF'}`);
    });

    // Mute Toggle
    const btnDockMute = document.getElementById('btnDockMute');
    btnDockMute.addEventListener('click', () => {
      const isMuted = player.toggleMute();
      btnDockMute.innerHTML = isMuted ? Icons.mute(15) : Icons.volume(15);
      volSlider.value = player.audio.volume;
      showToast(isMuted ? 'Audio dibisukan (Muted)' : 'Audio aktif');
    });

    // Shuffle & Repeat
    const btnShuffle = document.getElementById('btnShuffle');
    btnShuffle.addEventListener('click', () => {
      const isShuffled = player.toggleShuffle();
      btnShuffle.classList.toggle('active', isShuffled);
      showToast(`Acak Antrean (Shuffle): ${isShuffled ? 'AKTIF' : 'NONAKTIF'}`);
    });

    const btnRepeat = document.getElementById('btnRepeat');
    btnRepeat.addEventListener('click', () => {
      const mode = player.toggleRepeat();
      if (mode === 'one') {
        btnRepeat.innerHTML = Icons.repeatOne(15);
        btnRepeat.classList.add('active');
        showToast('Ulangi: Satu Lagu');
      } else if (mode === 'all') {
        btnRepeat.innerHTML = Icons.repeat(15);
        btnRepeat.classList.add('active');
        showToast('Ulangi: Semua Lagu');
      } else {
        btnRepeat.innerHTML = Icons.repeat(15);
        btnRepeat.classList.remove('active');
        showToast('Ulangi: Nonaktif');
      }
    });

    // Controls Event Handlers
    btnPlay.addEventListener('click', () => {
      if (!player.currentTrack) {
        player.playTrack(defaultInitialTrack);
      } else {
        player.togglePlay(defaultInitialTrack);
      }
    });
    document.getElementById('btnPrev').addEventListener('click', () => player.prev());
    document.getElementById('btnNext').addEventListener('click', () => player.next());

    const volSlider = document.getElementById('dockVolSlider');
    volSlider.addEventListener('input', (e) => {
      player.setVolume(parseFloat(e.target.value));
      btnDockMute.innerHTML = player.audio.volume === 0 ? Icons.mute(15) : Icons.volume(15);
    });

    const scrubRail = document.getElementById('dockScrubRail');
    scrubRail.addEventListener('click', (e) => {
      const rect = scrubRail.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const dur = player.audio.duration || (player.currentTrack?.duration ? parseFloat(player.currentTrack.duration) : 0);
      const targetSec = dur * pct;
      player.seek(targetSec);
    });

    // Settings View Synchronization & Logic
    async function updateSettingsView() {
      const usageEl = document.getElementById('cacheUsageDisplay');
      if (usageEl) {
        const mb = await player.getCacheSizeMb();
        usageEl.textContent = `Terpakai: ${mb} MB di penyimpanan lokal`;
      }
      const inputYt = document.getElementById('inputYtCookie');
      if (inputYt && player.settings.ytMusicCookie) {
        inputYt.value = player.settings.ytMusicCookie;
      }
      const inputSp = document.getElementById('inputSpotifyToken');
      if (inputSp && player.settings.spotifyClientId) {
        inputSp.value = player.settings.spotifyClientId;
      }
      const selBe = document.getElementById('selectBackendInstance');
      if (selBe && player.settings.backendInstance) {
        selBe.value = player.settings.backendInstance;
      }
      const checkPre = document.getElementById('checkAutoPreload');
      if (checkPre) checkPre.checked = !!player.settings.autoPreloadNext;
      const checkFav = document.getElementById('checkAutoCacheFavorites');
      if (checkFav) checkFav.checked = !!player.settings.autoCacheFavorites;
      const selMax = document.getElementById('selectMaxCache');
      if (selMax) selMax.value = player.settings.maxCacheMb || '1024';

      document.querySelectorAll('.quality-pill').forEach(pill => {
        pill.classList.toggle('active', pill.dataset.quality === (player.settings.audioQuality || 'adaptive'));
      });
    }

    const bSaveYt = document.getElementById('btnSaveYtCookie');
    if (bSaveYt) {
      bSaveYt.addEventListener('click', () => {
        const val = document.getElementById('inputYtCookie').value.trim();
        player.saveSettings({ ytMusicCookie: val });
        showToast(val ? 'Cookie YouTube Music disimpan!' : 'Cookie dihapus');
      });
    }

    const bSaveSp = document.getElementById('btnSaveSpotifyToken');
    if (bSaveSp) {
      bSaveSp.addEventListener('click', () => {
        const val = document.getElementById('inputSpotifyToken').value.trim();
        player.saveSettings({ spotifyClientId: val });
        showToast(val ? 'Integrasi Spotify terhubung!' : 'Koneksi Spotify diputus');
      });
    }

    const selBack = document.getElementById('selectBackendInstance');
    if (selBack) {
      selBack.addEventListener('change', (e) => {
        player.saveSettings({ backendInstance: e.target.value });
        showToast(`Backend beralih: ${e.target.options[e.target.selectedIndex].text}`);
      });
    }

    document.querySelectorAll('.quality-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        document.querySelectorAll('.quality-pill').forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        const q = pill.dataset.quality;
        player.saveSettings({ audioQuality: q });
        showToast(`Kualitas Audio: ${pill.querySelector('.quality-pill-title').textContent}`);
      });
    });

    const cPreload = document.getElementById('checkAutoPreload');
    if (cPreload) {
      cPreload.addEventListener('change', (e) => {
        player.saveSettings({ autoPreloadNext: e.target.checked });
        showToast(`Auto-Preload: ${e.target.checked ? 'AKTIF' : 'NONAKTIF'}`);
      });
    }

    const cFav = document.getElementById('checkAutoCacheFavorites');
    if (cFav) {
      cFav.addEventListener('change', (e) => {
        player.saveSettings({ autoCacheFavorites: e.target.checked });
        showToast(`Auto-Cache Favorit & Album: ${e.target.checked ? 'AKTIF' : 'NONAKTIF'}`);
      });
    }

    const sMaxC = document.getElementById('selectMaxCache');
    if (sMaxC) {
      sMaxC.addEventListener('change', (e) => {
        player.saveSettings({ maxCacheMb: parseInt(e.target.value) });
        showToast(`Batas Maksimum Cache: ${e.target.options[e.target.selectedIndex].text}`);
      });
    }

    const bClearC = document.getElementById('btnClearCacheStorage');
    if (bClearC) {
      bClearC.addEventListener('click', async () => {
        await player.clearCache();
        updateSettingsView();
        showToast('Cache Audio berhasil dikosongkan!');
      });
    }

    // 13. Global Keyboard Shortcuts
    document.addEventListener('keydown', (e) => {
      if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
        if (e.key === 'Escape') document.activeElement.blur();
        return;
      }

      if (e.key === 'Escape') {
        if (queueDrawer && queueDrawer.classList.contains('open')) {
          toggleQueue(false);
        } else if (lyricsOverlay.classList.contains('visible')) {
          toggleLyrics(false);
        } else {
          closeModals();
        }
      } else if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        btnPlay.click();
      } else if (e.key === 'q' || e.key === 'Q') {
        toggleQueue();
      } else if (e.key === 'l' || e.key === 'L') {
        toggleLyrics();
      } else if (e.key === 'e' || e.key === 'E') {
        document.getElementById('btnOpenEq').click();
      } else if (e.key === 'm' || e.key === 'M') {
        btnDockMute.click();
      } else if (e.key === 's' || e.key === 'S') {
        btnShuffle.click();
      } else if (e.key === 'r' || e.key === 'R') {
        btnRepeat.click();
      } else if (e.key === 'd' || e.key === 'D') {
        if (player.currentTrack) downloadTrack(player.currentTrack);
      } else if (e.key === 'ArrowRight') {
        player.seek((player.audio.currentTime || 0) + 5);
      } else if (e.key === 'ArrowLeft') {
        player.seek(Math.max(0, (player.audio.currentTime || 0) - 5));
      } else if (e.key === 'ArrowUp') {
        const v = Math.min(1, player.audio.volume + 0.05);
        player.setVolume(v);
        volSlider.value = v;
      } else if (e.key === 'ArrowDown') {
        const v = Math.max(0, player.audio.volume - 0.05);
        player.setVolume(v);
        volSlider.value = v;
      } else if (e.key === '?') {
        document.getElementById('btnShortcuts').click();
      }
    });

    // Init App (Metrolist Material 3 Expressive)
    renderQuickPicks();
    renderHomeGrid();
    loadTrendingFeeds();
    loadDownloads();
    refreshSidebars();
  