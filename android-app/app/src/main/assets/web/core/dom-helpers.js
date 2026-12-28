
(function () {
  function escD(s) {
    return String(s || '-').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  window.openSongDetailsModal = function (trackOverride) {
    const t = trackOverride || (window.player && window.player.currentTrack) || null;
    if (!t) {
      if (typeof showToast === 'function') showToast('Putar lagu terlebih dahulu untuk melihat detail.');
      return;
    }
    const cover = document.getElementById('songDetailCover');
    const title = document.getElementById('songDetailTitle');
    const artist = document.getElementById('songDetailArtist');
    const list = document.getElementById('songDetailList');
    if (cover) cover.src = t.thumbnail || t.cover || '/icon-512.png';
    if (title) title.textContent = t.title || 'Tidak diketahui';
    if (artist) artist.textContent = t.artist || 'Tidak diketahui';

    let plays = 0;
    try {
      const hist = JSON.parse(localStorage.getItem('rushtify_history') || localStorage.getItem('rush_history') || '[]');
      plays = hist.filter(h => h && (h.id === t.id || (h.title === t.title && h.artist === t.artist))).length;
    } catch (_) {}

    const quality = (window.player && window.player.settings && window.player.settings.audioQuality) || 'adaptive';
    const ast = (window.player && window.player.audioStatus) || window.__rushtuneAudioStatus || {};
    const codecLabel = (ast.streamCodec || ast.codec || 'Opus') + (ast.bitrateKbps ? ' · ' + ast.bitrateKbps + ' kbps' : '') + (ast.itag ? ' · itag ' + ast.itag : '') + (ast.codec && ast.streamCodec && ast.codec !== ast.streamCodec ? ' → BT ' + ast.codec : '');
    const srcEl = document.getElementById('lyricsSourceBadge') || document.getElementById('lyricsSourceName');
    const lyricsSource = srcEl && srcEl.textContent ? srcEl.textContent.trim() : 'Otomatis (LRCLIB / Unison)';
    const durStr = t.duration || (window.player && window.player.audio && isFinite(window.player.audio.duration) ? Math.floor(window.player.audio.duration / 60) + ':' + String(Math.floor(window.player.audio.duration % 60)).padStart(2, '0') : '-');

    const rows = [
      ['Judul', t.title || '-'],
      ['Artis', t.artist || '-'],
      ['Album', t.album || 'Single / YouTube Music'],
      ['Durasi', durStr],
      ['ID Track', t.id || '-'],
      ['Kualitas / Codec', String(quality).toUpperCase() + ' · ' + codecLabel],
      ['Diputar (Lokal)', plays + ' kali'],
      ['Sumber Lirik', lyricsSource]
    ];
    if (list) {
      list.innerHTML = rows.map(([k, v]) => '<div class="song-detail-row"><span class="song-detail-label">' + escD(k) + '</span><span class="song-detail-val">' + escD(v) + '</span></div>').join('');
    }
    const modal = document.getElementById('modalSongDetails');
    const bd = document.getElementById('modalBackdrop');
    if (typeof closeModals === 'function') closeModals();
    if (modal) modal.classList.add('show', 'open');
    if (bd) bd.classList.add('show', 'open');

    const btnRadio = document.getElementById('sdBtnRadio');
    if (btnRadio) btnRadio.onclick = () => {
      if (typeof closeModals === 'function') closeModals();
      if (window.player && typeof window.player.startRadioFromTrack === 'function') window.player.startRadioFromTrack(t);
      else if (typeof window.startRadioFromTrackNow === 'function') window.startRadioFromTrackNow(t);
      else if (typeof showToast === 'function') showToast('Radio dimulai dari "' + t.title + '"');
    };
    const btnDl = document.getElementById('sdBtnDownload');
    if (btnDl) btnDl.onclick = () => {
      document.getElementById('menuItemDownload')?.click();
    };
    const btnPl = document.getElementById('sdBtnPlaylist');
    if (btnPl) btnPl.onclick = () => {
      if (typeof openAddToPlaylistModal === 'function') openAddToPlaylistModal(t);
      else document.getElementById('menuItemAddToPlaylist')?.click();
    };
    const btnAi = document.getElementById('sdBtnAskAi');
    if (btnAi) btnAi.onclick = () => {
      if (typeof closeModals === 'function') closeModals();
      document.getElementById('btnOpenAiChat')?.click();
    };
    const btnCopy = document.getElementById('sdBtnCopy');
    if (btnCopy) btnCopy.onclick = () => {
      const txt = (t.title || '') + ' — ' + (t.artist || '') + (t.id ? ' (https://music.youtube.com/watch?v=' + t.id + ')' : '');
      try { navigator.clipboard.writeText(txt); } catch (_) {}
      if (typeof showToast === 'function') showToast('Info lagu disalin!');
    };
  };

  const SVG_REPEAT_ALL = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>';
  const SVG_REPEAT_ONE = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/><text x="12" y="15.4" text-anchor="middle" fill="currentColor" stroke="none" font-size="9.5" font-weight="800" font-family="system-ui,sans-serif">1</text></svg>';

  function syncMlBar() {
    const shuf = document.getElementById('mlBtnShuffle');
    const rep = document.getElementById('mlBtnRepeat');
    const shufOn = !!(window.player && (window.player.isShuffled ?? window.player.shuffle));
    if (shuf) {
      shuf.classList.toggle('is-active', shufOn);
      shuf.title = shufOn ? 'Acak Antrean: Aktif' : 'Acak Antrean: Mati';
    }
    const dockShuf = document.getElementById('btnShuffle');
    if (dockShuf) dockShuf.classList.toggle('active', shufOn);
    if (rep && window.player) {
      const m = window.player.repeatMode || 'off';
      rep.classList.toggle('is-active', m !== 'off');
      rep.innerHTML = m === 'one' ? SVG_REPEAT_ONE : SVG_REPEAT_ALL;
      rep.title = m === 'one' ? 'Ulangi 1x (Lagu Ini)' : m === 'all' ? 'Ulangi Semua Antrean' : 'Ulangi: Mati';
    }
  }
  window.syncMlBar = syncMlBar;
  document.getElementById('mlBtnQueue')?.addEventListener('click', () => {
    if (typeof window.toggleLyricsQueue === 'function') window.toggleLyricsQueue();
    else document.getElementById('btnStageQueueToggle')?.click();
  });
  document.getElementById('mlBtnTimer')?.addEventListener('click', () => {
    document.getElementById('btnOpenTimer')?.click();
  });
  document.getElementById('mlBtnShuffle')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (window.player && typeof window.player.toggleShuffle === 'function') {
      const next = window.player.toggleShuffle();
      const on = typeof next === 'boolean' ? next : !!(window.player.isShuffled ?? window.player.shuffle);
      if (typeof window.showToast === 'function') window.showToast(on ? 'Acak antrean: Aktif' : 'Acak antrean: Mati');
    } else {
      document.getElementById('btnShuffle')?.click();
    }
    syncMlBar();
  });
  document.getElementById('mlBtnLyrics')?.addEventListener('click', () => {
    if (typeof toggleLyrics === 'function') toggleLyrics(true);
  });
  document.getElementById('mlBtnRepeat')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const btnRep = document.getElementById('btnLyricsRepeat');
    if (btnRep) {
      btnRep.click();
    } else if (window.player && typeof window.player.toggleRepeat === 'function') {
      const mode = window.player.toggleRepeat();
      if (typeof window.syncRepeatUi === 'function') window.syncRepeatUi(mode);
      if (typeof window.showToast === 'function') {
        window.showToast(mode === 'one' ? 'Ulangi 1x aktif' : mode === 'all' ? 'Ulangi semua aktif' : 'Mode ulang dimatikan');
      }
    }
    syncMlBar();
  });
  syncMlBar();
  document.getElementById('mlBtnSongDetails')?.addEventListener('click', () => {
    window.openSongDetailsModal();
  });

  // --- Tab Terkait pada Now Playing (Tahap 3: Antrean · Lirik · Terkait) ---
  const relatedPanel = document.getElementById('lyricsRelatedPanel');
  const relatedList = document.getElementById('relatedTracksList');
  const relatedBtn = document.getElementById('mlBtnRelated');
  const lyricsBtn = document.getElementById('mlBtnLyrics');
  function setRelatedOpen(open) {
    if (!relatedPanel || !relatedBtn) return;
    relatedPanel.hidden = !open;
    relatedBtn.classList.toggle('is-active', open);
    if (lyricsBtn) lyricsBtn.classList.toggle('is-active', !open);
    if (open) loadRelatedTracks();
  }
  function loadRelatedTracks() {
    if (!relatedList) return;
    const cur = window.player && window.player.currentTrack;
    if (!cur) { relatedList.textContent = 'Tidak ada lagu yang sedang diputar.'; return; }
    relatedList.innerHTML = '<div style="color:var(--text-muted);font-size:12px;padding:10px;">Memuat lagu terkait…</div>';
    const q = encodeURIComponent(`${cur.artist || ''} ${cur.title || ''}`.trim() || cur.artist || '');
    let _hl = '';
    try { _hl = JSON.parse(localStorage.getItem('rushtify_player_settings') || '{}').contentLang || ''; } catch (_) {}
    fetch(`/api/search?q=${q}&filter=songs${_hl ? '&hl=' + encodeURIComponent(_hl) : ''}`)
      .then((r) => r.json())
      .then((data) => {
        const items = (Array.isArray(data) ? data : (data.tracks || data.results || []))
          .filter((t) => t && t.id && t.id !== cur.id);
        relatedList.innerHTML = '';
        if (!items.length) {
          relatedList.textContent = 'Tidak ada lagu terkait ditemukan.';
          return;
        }
        items.slice(0, 20).forEach((t, i) => {
          const row = document.createElement('div');
          row.className = 'related-track-row';
          const img = document.createElement('img');
          img.className = 'related-track-cover';
          img.src = t.thumbnail || '/icon-512.png';
          img.alt = '';
          img.loading = 'lazy';
          const meta = document.createElement('div');
          meta.className = 'related-track-meta';
          const title = document.createElement('div');
          title.className = 'related-track-title';
          title.textContent = t.title || '-';
          const artist = document.createElement('div');
          artist.className = 'related-track-artist';
          artist.textContent = t.artist || '-';
          meta.append(title, artist);
          row.append(img, meta);
          row.addEventListener('click', () => {
            if (window.player && typeof window.player.setQueue === 'function') {
              window.player.setQueue(items, i);
            }
          });
          relatedList.appendChild(row);
        });
      })
      .catch(() => { relatedList.textContent = 'Gagal memuat lagu terkait.'; });
  }
  relatedBtn?.addEventListener('click', () => {
    const opening = relatedPanel ? relatedPanel.hidden : false;
    if (opening) document.getElementById('btnStageQueueClose')?.click();
    setRelatedOpen(opening);
  });
  document.getElementById('btnRelatedClose')?.addEventListener('click', () => setRelatedOpen(false));
  lyricsBtn?.addEventListener('click', () => {
    if (relatedPanel && !relatedPanel.hidden) setRelatedOpen(false);
  });
  document.getElementById('mlBtnQueue')?.addEventListener('click', () => {
    if (relatedPanel && !relatedPanel.hidden) setRelatedOpen(false);
  });

  // --- Tahap 3: Canvas / Visual Loop ringan + swipe sampul + swipe-to-queue ---
  const overlayEl = document.getElementById('lyricsOverlay');
  const canvasLabel = document.getElementById('labelCanvasLoop');
  function applyCanvasLoop(on) {
    if (overlayEl) overlayEl.classList.toggle('canvas-loop-on', on);
    if (canvasLabel) canvasLabel.textContent = on ? 'Canvas Loop: Aktif' : 'Canvas Loop: Nonaktif';
  }
  try { applyCanvasLoop(localStorage.getItem('rushtune_canvas_loop') === '1'); } catch (_) {}
  document.getElementById('btnToggleCanvasLoop')?.addEventListener('click', () => {
    const on = overlayEl ? !overlayEl.classList.contains('canvas-loop-on') : false;
    applyCanvasLoop(on);
    try { localStorage.setItem('rushtune_canvas_loop', on ? '1' : '0'); } catch (_) {}
    document.getElementById('btnStageMoreMenu')?.click();
    if (typeof showToast === 'function') showToast(on ? 'Canvas Loop aktif (visual loop ringan)' : 'Canvas Loop nonaktif');
  });

  let _swipeStart = null;
  let _suppressClickTs = 0;
  document.addEventListener('touchstart', (e) => {
    const t = e.touches && e.touches[0];
    if (!t) return;
    _swipeStart = { x: t.clientX, y: t.clientY, target: e.target };
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (!_swipeStart) return;
    const t = e.changedTouches && e.changedTouches[0];
    const start = _swipeStart;
    _swipeStart = null;
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    const el = start.target;
    const cover = el && el.closest ? el.closest('#lyricsHeroCover, #stageMiniCover, #lyricsBottomCover, #dockCover') : null;
    if (cover) {
      _suppressClickTs = Date.now();
      if (dx < 0) {
        (document.getElementById('btnLyricsNext') || document.getElementById('btnNext') || document.getElementById('btnStageNext'))?.click();
      } else {
        (document.getElementById('btnLyricsPrev') || document.getElementById('btnPrev') || document.getElementById('btnStagePrev'))?.click();
      }
      return;
    }
    // Swipe-to-Queue: geser kiri pada baris lagu → cari lagu itu lalu antrekan di akhir
    const row = el && el.closest ? el.closest('.track-row') : null;
    if (!row || dx > 0) return;
    if (el.closest('button, a, .row-action-btn, select, input')) return;
    const titleEl = row.querySelector('.track-name-bold, .track-title, .card-title');
    const artistEl = row.querySelector('.track-artist-muted, .track-artist, .card-artist');
    const title = titleEl ? titleEl.textContent.trim() : '';
    const artist = artistEl ? artistEl.textContent.trim() : '';
    if (!title || !window.player || typeof window.player.addToQueueEnd !== 'function') return;
    _suppressClickTs = Date.now();
    const q = encodeURIComponent(`${title} ${artist}`.trim());
    fetch(`/api/search?q=${q}&filter=songs`)
      .then((r) => r.json())
      .then((data) => {
        const items = Array.isArray(data) ? data : (data.tracks || data.results || []);
        const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const found = items.find((x) => norm(x.title) === norm(title)) || items[0];
        if (found && found.id) {
          window.player.addToQueueEnd(found);
          if (typeof showToast === 'function') showToast(`➕ Swipe: ditambahkan ke antrean "${found.title}"`);
        }
      })
      .catch(() => {});
  }, { passive: true });
  document.addEventListener('click', (e) => {
    if (Date.now() - _suppressClickTs < 450) {
      e.stopPropagation();
      e.preventDefault();
      _suppressClickTs = 0;
    }
  }, true);

  // --- Tahap 5: drag mini-player ke atas mengikuti jari → buka Now Playing ---
  const dockEl = document.getElementById('playerDock');
  if (dockEl) {
    let dockStartY = null;
    let dockMoved = false;
    dockEl.addEventListener('touchstart', (e) => {
      if (e.target.closest('button, input, select, textarea, a, .scrub-rail, #dockScrubRail, #dockVolSlider')) { dockStartY = null; return; }
      const t = e.touches && e.touches[0];
      dockStartY = t ? t.clientY : null;
      dockMoved = false;
      if (dockStartY !== null) dockEl.style.transition = 'none';
    }, { passive: true });
    dockEl.addEventListener('touchmove', (e) => {
      if (dockStartY === null) return;
      const t = e.touches && e.touches[0];
      if (!t) return;
      const dy = t.clientY - dockStartY;
      if (dy < -8) {
        dockMoved = true;
        dockEl.style.transform = `translateY(${Math.max(dy, -170)}px)`;
      }
    }, { passive: true });
    dockEl.addEventListener('touchend', (e) => {
      dockEl.style.transition = '';
      const startY = dockStartY;
      dockStartY = null;
      dockEl.style.transform = '';
      if (!dockMoved || startY === null) return;
      const t = e.changedTouches && e.changedTouches[0];
      if (!t) return;
      const dy = t.clientY - startY;
      if (dy < -80) {
        _suppressClickTs = Date.now();
        const openBtn = document.getElementById('btnDockLyrics');
        if (openBtn) openBtn.click();
        else if (typeof toggleLyrics === 'function') toggleLyrics(true);
        if (typeof showToast === 'function') showToast('Now Playing dibuka');
      }
      dockMoved = false;
    }, { passive: true });
  }
})();
