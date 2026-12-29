/* RushTune — Rombak Tahap 3 & 4 Enhancements (core/rombak-enhancements.js)
 * Modular, calm Material 3 Expressive additions:
 *   1. Now Playing 3-Tab (Antrean · Lirik · Terkait) + swipe cover next/prev
 *   2. Swipe-to-Queue on track cards + Uniform ⋮ Track Menu bottom sheet
 *   3. Library Filter/Sort/Pin & Auto-Playlists + Mood & New Releases pills
 *   4. Lyrics Provider Priority Order (Up/Down, persisted)
 *   5. Scheduled Sleep Timer (enable, start/end, fade-out, stop after track)
 *   6. Playlist Exporter (M3U / JSON / CSV) + Changelog viewer
 *   7. Listening Timeline day grouping inside #view-history
 * Zero existing DOM IDs deleted or renamed.
 */
(function () {
  'use strict';

  const LYRICS_ORDER_KEY = 'rushtune_lyrics_provider_order';
  const SLEEP_SCHED_KEY = 'rushtune_sleep_schedule';
  const LIB_PINS_KEY = 'rushtune_library_pins';
  const DEFAULT_PROVIDERS = ['LRCLIB', 'BetterLyrics', 'Kugou', 'Paxsenix', 'LyricsPlus', 'Zemer'];

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function toast(msg) {
    if (typeof window.showToast === 'function') window.showToast(msg);
  }
  function loadJson(key, fallback) {
    try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v == null ? fallback : v; } catch (_) { return fallback; }
  }
  function saveJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) {}
  }
  function getHistory() {
    const h = loadJson('rushtify_history', null);
    if (Array.isArray(h)) return h;
    const h2 = loadJson('rush_history', []);
    return Array.isArray(h2) ? h2 : [];
  }
  function getFavorites() {
    const f = loadJson('rushtify_favorites', null);
    if (Array.isArray(f)) return f;
    const f2 = (window.player && Array.isArray(window.player.favorites)) ? window.player.favorites : [];
    return f2;
  }
  function playAny(track) {
    if (!track) return;
    if (typeof window.playTrack === 'function') window.playTrack(track);
    else if (window.player && typeof window.player.playTrack === 'function') window.player.playTrack(track);
  }
  function enqueueAny(track, next) {
    if (!track) return;
    if (window.player) {
      if (next && typeof window.player.playNext === 'function') { window.player.playNext(track); toast('Ditambahkan untuk diputar berikutnya'); return; }
      if (typeof window.player.addToQueue === 'function') { window.player.addToQueue(track); toast('Ditambahkan ke antrean'); return; }
    }
    toast('Antrean diperbarui: ' + (track.title || 'Lagu'));
  }

  // -------------------------------------------------------------------------
  // 1. NOW PLAYING 4-TAB (MUSIK · LIRIK · TERKAIT · ANTREAN) + SWIPE COVER
  // -------------------------------------------------------------------------
  function initNowPlayingUnifiedTabs() {
    const overlay = document.getElementById('lyricsOverlay');
    if (!overlay || document.getElementById('npUnifiedTabs')) return;

    const tabs = document.createElement('div');
    tabs.id = 'npUnifiedTabs';
    tabs.className = 'np-unified-tabs';
    tabs.setAttribute('role', 'tablist');
    tabs.innerHTML = [
      '<button type="button" class="np-tab-btn" data-np-tab="music" role="tab">Musik</button>',
      '<button type="button" class="np-tab-btn is-active" data-np-tab="lyrics" role="tab">Lirik</button>',
      '<button type="button" class="np-tab-btn" data-np-tab="queue_related" role="tab">Antrean</button>'
    ].join('');

    const musicStage = document.createElement('div');
    musicStage.id = 'npMusicStage';
    musicStage.className = 'np-music-stage';
    musicStage.hidden = true;
    musicStage.innerHTML =
      '<div class="np-music-cover-wrap">' +
        '<img id="npMusicCover" class="np-music-cover" src="/icon-512.png" alt="Cover">' +
      '</div>' +
      '<div class="np-music-meta-wrap">' +
        '<div id="npMusicTitle" class="np-music-title">Pilih Lagu</div>' +
        '<div id="npMusicArtist" class="np-music-artist">RushTune</div>' +
        '<div id="npMusicMeta" class="np-music-meta"></div>' +
      '</div>';

    const relatedPanel = document.createElement('div');
    relatedPanel.id = 'npRelatedPanel';
    relatedPanel.className = 'np-related-panel';
    relatedPanel.hidden = true;
    relatedPanel.innerHTML =
      '<div class="np-subtabs" role="tablist">' +
        '<button type="button" class="np-subtab-btn is-active" id="npSubTabQueue">Antrean</button>' +
        '<button type="button" class="np-subtab-btn" id="npSubTabRelated">Terkait</button>' +
      '</div>' +
      '<div class="np-related-list" id="npQueueList"></div>' +
      '<div class="np-related-list" id="npRelatedList" hidden></div>';

    // Put [Musik | Lirik | Terkait | Antrean] INLINE inside the single lyrics header beside [Video] [⋮] [×]
    const toolbar = overlay.querySelector('.lyrics-toolbar');
    const videoBtn = document.getElementById('btnLyricsWatchVideo');
    if (toolbar) {
      if (videoBtn && videoBtn.parentElement === toolbar) toolbar.insertBefore(tabs, videoBtn);
      else toolbar.prepend(tabs);
    } else {
      const header = overlay.querySelector('.lyrics-header, .lyrics-top-bar') || overlay.firstElementChild;
      if (header) header.appendChild(tabs);
      else overlay.prepend(tabs);
    }
    overlay.appendChild(musicStage);
    overlay.appendChild(relatedPanel);

    function syncMusicStage() {
      const t = window.player && window.player.currentTrack;
      const heroCover = document.getElementById('lyricsHeroCover');
      const heroTitle = document.getElementById('lyricsHeroTitle');
      const heroArtist = document.getElementById('lyricsHeroArtist');
      const coverEl = document.getElementById('npMusicCover');
      const titleEl = document.getElementById('npMusicTitle');
      const artistEl = document.getElementById('npMusicArtist');
      const metaEl = document.getElementById('npMusicMeta');
      const coverSrc = (t && (t.thumbnail || t.cover)) || (heroCover && heroCover.getAttribute('src')) || '/icon-512.png';
      const titleTxt = (t && t.title) || (heroTitle && heroTitle.textContent) || 'Pilih Lagu';
      const artistTxt = (t && t.artist) || (heroArtist && heroArtist.textContent) || 'RushTune';
      if (coverEl) coverEl.src = coverSrc;
      if (titleEl) titleEl.textContent = titleTxt;
      if (artistEl) artistEl.textContent = artistTxt;
      if (metaEl) {
        const parts = [];
        if (t && t.album) parts.push(t.album);
        if (t && t.id && typeof window.getOfflineLyrics === 'function' && window.getOfflineLyrics(t.id)) parts.push('Lirik Offline');
        const _ps = (window.player && window.player.settings) || {};
        if (_ps.wifiQuality === 'ultrabit' || _ps.audioQuality === 'ultrabit') parts.push('UltraBit Hi-Res');
        if (window.player && window.player.hybrid) parts.push('Audio Offload');
        metaEl.textContent = parts.join(' • ');
        metaEl.hidden = parts.length === 0;
      }
    }
    window.syncNpMusicStage = syncMusicStage;

    const heroTitleObsTarget = document.getElementById('lyricsHeroTitle');
    if (heroTitleObsTarget && typeof MutationObserver !== 'undefined') {
      let __rtHeroBusy = false;
      new MutationObserver(() => {
        if (__rtHeroBusy || musicStage.hidden) return;
        __rtHeroBusy = true;
        try { syncMusicStage(); } finally { Promise.resolve().then(() => { __rtHeroBusy = false; }); }
      }).observe(heroTitleObsTarget, { childList: true, characterData: true, subtree: true });
    }

    function renderInlineQueue() {
      const qList = document.getElementById('npQueueList');
      if (!qList) return;
      const q = (window.player && Array.isArray(window.player.queue)) ? window.player.queue : [];
      const curIdx = (window.player && typeof window.player.queueIndex === 'number') ? window.player.queueIndex : -1;
      if (!q.length) {
        qList.innerHTML = '<div class="np-empty-note">Antrean masih kosong. Putar lagu untuk mengisi antrean.</div>';
        return;
      }
      qList.innerHTML = '';
      q.slice(0, 40).forEach((it, idx) => {
        if (!it) return;
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'np-related-row' + (idx === curIdx ? ' is-current' : '');
        row.innerHTML =
          '<img src="' + esc(it.thumbnail || it.cover || '/icon-512.png') + '" alt="" loading="lazy" onerror="this.onerror=null;this.src=\'/icon-512.png\'">' +
          '<span class="np-related-meta"><strong>' + esc(it.title || 'Lagu') + '</strong><small>' + esc(it.artist || '') + (idx === curIdx ? ' · Sedang diputar' : '') + '</small></span>' +
          '<span class="np-related-more" title="Opsi lagu">⋮</span>';
        row.addEventListener('click', (e) => {
          e.stopPropagation();
          if (e.target.closest('.np-related-more')) {
            window.openUniformTrackMenu(it);
            return;
          }
          if (window.player) {
            window.player.queueIndex = idx;
            if (typeof window.player.playTrack === 'function') {
              window.player.playTrack(it, false, idx);
            } else {
              playAny(it);
            }
          } else {
            playAny(it);
          }
          setTimeout(renderInlineQueue, 120);
        });
        qList.appendChild(row);
      });
    }

    const subQ = relatedPanel.querySelector('#npSubTabQueue');
    const subR = relatedPanel.querySelector('#npSubTabRelated');
    const qListEl = relatedPanel.querySelector('#npQueueList');
    const rListEl = relatedPanel.querySelector('#npRelatedList');
    if (subQ && subR) {
      subQ.addEventListener('click', (e) => {
        e.stopPropagation();
        subQ.classList.add('is-active');
        subR.classList.remove('is-active');
        if (qListEl) qListEl.hidden = false;
        if (rListEl) rListEl.hidden = true;
        renderInlineQueue();
      });
      subR.addEventListener('click', (e) => {
        e.stopPropagation();
        subR.classList.add('is-active');
        subQ.classList.remove('is-active');
        if (qListEl) qListEl.hidden = true;
        if (rListEl) rListEl.hidden = false;
        loadRelatedForCurrent();
      });
    }

    let curNpMode = 'lyrics';
    function morphCoverFlip(prevMode, nextMode) {
      if (document.documentElement.classList.contains('perf-lite') || document.documentElement.classList.contains('reduce-motion')) return null;
      if ((prevMode === 'music' && nextMode === 'lyrics') || (prevMode === 'lyrics' && nextMode === 'music')) {
        const fromEl = document.getElementById(prevMode === 'music' ? 'npMusicCover' : 'lyricsHeroCover');
        if (!fromEl) return null;
        const r = fromEl.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) return { rect: r, fromId: fromEl.id, nextId: nextMode === 'music' ? 'npMusicCover' : 'lyricsHeroCover' };
      }
      return null;
    }
    function runCoverFlip(flipData) {
      if (!flipData) return;
      const toEl = document.getElementById(flipData.nextId);
      if (!toEl) return;
      const toRect = toEl.getBoundingClientRect();
      // RT FLIP FALLBACK: di mobile cover lirik (lyricsHeroCover) tersembunyi sehingga
      // rect tujuan 0 -> animasikan cover asal menyusut halus sebagai gantinya,
      // supaya transisi Musik <-> Lirik tetap terasa hidup di HP.
      if (toRect.width <= 0 || toRect.height <= 0) {
        const fromEl = flipData.fromId ? document.getElementById(flipData.fromId) : null;
        if (fromEl && !document.documentElement.classList.contains('perf-potato')) {
          fromEl.style.transition = 'transform 380ms cubic-bezier(0.2, 0, 0, 1), opacity 380ms cubic-bezier(0.2, 0, 0, 1)';
          fromEl.style.transformOrigin = 'center center';
          fromEl.style.transform = 'scale(0.92)';
          fromEl.style.opacity = '0.55';
          setTimeout(() => {
            fromEl.style.transition = 'transform 380ms cubic-bezier(0.2, 0, 0, 1), opacity 380ms cubic-bezier(0.2, 0, 0, 1)';
            fromEl.style.transform = 'scale(1)';
            fromEl.style.opacity = '';
            setTimeout(() => { fromEl.style.transition = ''; fromEl.style.transformOrigin = ''; fromEl.style.transform = ''; }, 400);
          }, 40);
        }
        return;
      }
      const dx = flipData.rect.left - toRect.left;
      const dy = flipData.rect.top - toRect.top;
      const sx = flipData.rect.width / toRect.width;
      const sy = flipData.rect.height / toRect.height;
      toEl.style.transition = 'none';
      toEl.style.transformOrigin = 'top left';
      toEl.style.filter = 'brightness(1.18)';
      toEl.style.transform = 'translate3d(' + dx + 'px,' + dy + 'px,0) scale(' + sx + ',' + sy + ')';
      void toEl.offsetWidth;
      // M3 emphasized easing + radius morph halus (cover foto album <-> stage Musik)
      toEl.style.transition = 'transform 470ms cubic-bezier(0.2, 0, 0, 1), filter 470ms cubic-bezier(0.2, 0, 0, 1)';
      toEl.style.transform = 'translate3d(0,0,0) scale(1,1)';
      toEl.style.filter = 'brightness(1)';
      setTimeout(() => {
        toEl.style.transition = '';
        toEl.style.transformOrigin = '';
        toEl.style.transform = '';
        toEl.style.filter = '';
      }, 500);
    }

    function setNpMode(mode) {
      const normMode = (mode === 'queue' || mode === 'related') ? 'queue_related' : mode;
      const prevMode = curNpMode;
      const flip = prevMode !== normMode ? morphCoverFlip(prevMode, normMode) : null;
      curNpMode = normMode;
      tabs.querySelectorAll('.np-tab-btn').forEach(b => b.classList.toggle('is-active', b.getAttribute('data-np-tab') === normMode));
      if (normMode === 'music') {
        overlay.classList.add('np-mode-music');
        musicStage.hidden = false;
        relatedPanel.hidden = true;
        syncMusicStage();
        if (flip) requestAnimationFrame(() => runCoverFlip(flip));
      } else if (normMode === 'queue_related') {
        overlay.classList.remove('np-mode-music');
        musicStage.hidden = true;
        relatedPanel.hidden = false;
        if (mode === 'related' && subR) subR.click();
        else if (subQ) subQ.click();
        else renderInlineQueue();
      } else {
        overlay.classList.remove('np-mode-music');
        musicStage.hidden = true;
        relatedPanel.hidden = true;
        if (flip) requestAnimationFrame(() => runCoverFlip(flip));
      }
    }
    window.setNowPlayingTab = setNpMode;

    // Ensure bottom ⋮ button opens uniform track menu reliably
    const bottomMore = document.getElementById('btnLyricsBottomMore');
    if (bottomMore && !bottomMore.dataset.utmWired) {
      bottomMore.dataset.utmWired = '1';
      bottomMore.addEventListener('click', (e) => {
        e.stopPropagation();
        window.openUniformTrackMenu();
      }, true);
    }

    // Tapping cover/title area at top of lyrics opens the clean Musik stage instead of bubbling to pause
    const leftArt = overlay.querySelector('.lyrics-left-art');
    if (leftArt && !leftArt.dataset.npTapWired) {
      leftArt.dataset.npTapWired = '1';
      leftArt.addEventListener('click', (e) => {
        if (e.target.closest('button, select, input, a')) return;
        e.stopPropagation();
        setNpMode('music');
      });
    }

    let lastRelatedId = '';
    async function loadRelatedForCurrent() {
      const list = document.getElementById('npRelatedList');
      if (!list) return;
      const t = window.player && window.player.currentTrack;
      const tid = (t && t.id) || '';
      if (tid && tid === lastRelatedId && list.children.length > 0) return;
      lastRelatedId = tid;
      list.innerHTML = '<div class="np-empty-note">Memuat lagu terkait...</div>';
      let items = [];
      if (tid) {
        try {
          const r = await fetch('/api/radio?id=' + encodeURIComponent(tid));
          if (r.ok) {
            const j = await r.json();
            items = Array.isArray(j) ? j : (j.tracks || j.results || j.items || []);
          }
        } catch (_) {}
      }
      if (!items.length) {
        items = getHistory().filter(x => x && x.id && x.id !== tid).slice(0, 12);
      }
      if (!items.length) {
        list.innerHTML = '<div class="np-empty-note">Putar lagu untuk melihat rekomendasi terkait.</div>';
        return;
      }
      list.innerHTML = '';
      items.slice(0, 18).forEach(it => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'np-related-row';
        row.innerHTML =
          '<img src="' + esc(it.thumbnail || it.cover || '/icon-512.png') + '" alt="" loading="lazy" onerror="this.onerror=null;this.src=\'/icon-512.png\'">' +
          '<span class="np-related-meta"><strong>' + esc(it.title || 'Lagu') + '</strong><small>' + esc(it.artist || '') + '</small></span>' +
          '<span class="np-related-more" title="Opsi lagu">⋮</span>';
        row.addEventListener('click', (e) => {
          if (e.target.closest('.np-related-more')) {
            e.stopPropagation();
            window.openUniformTrackMenu(it);
            return;
          }
          playAny(it);
        });
        list.appendChild(row);
      });
    }

    tabs.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-np-tab]');
      if (!btn) return;
      e.stopPropagation();
      setNpMode(btn.getAttribute('data-np-tab'));
    });

    // Swipe cover left/right to skip prev/next track (works on Musik stage too)
    let sx = 0, sy = 0;
    overlay.addEventListener('touchstart', (e) => {
      const target = e.target.closest('#lyricsBottomCover, .lyrics-album-art, .dock-cover, #npMusicCover, .np-music-cover-wrap');
      if (!target || !e.touches || !e.touches[0]) { sx = 0; return; }
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
    }, { passive: true });
    overlay.addEventListener('touchend', (e) => {
      if (!sx || !e.changedTouches || !e.changedTouches[0]) return;
      const prefs = loadJson('rushtune_style_prefs_v1', {});
      if (prefs.swipeThumb === false) { sx = 0; return; }
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      sx = 0;
      if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4 && window.player) {
        if (dx < 0 && typeof window.player.next === 'function') window.player.next();
        else if (dx > 0 && typeof window.player.prev === 'function') window.player.prev();
      }
    }, { passive: true });
  }

  // -------------------------------------------------------------------------
  // 2. UNIFORM ⋮ TRACK MENU & SWIPE-TO-QUEUE
  // -------------------------------------------------------------------------
  function ensureUniformMenu() {
    let m = document.getElementById('uniformTrackMenuModal');
    if (m) return m;
    m = document.createElement('div');
    m.id = 'uniformTrackMenuModal';
    m.className = 'pro-modal uniform-track-menu';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    m.innerHTML =
      '<div class="utm-head">' +
        '<img id="utmCover" src="/icon-512.png" alt="">' +
        '<div class="utm-head-text"><div id="utmTitle" class="utm-title">Lagu</div><div id="utmArtist" class="utm-artist">-</div></div>' +
        '<button type="button" class="m3-back-btn" id="utmCloseBtn" aria-label="Tutup"><span class="msr" style="font-size:20px;" aria-hidden="true">&#xe5cd;</span></button>' +
      '</div>' +
      '<div class="utm-actions" id="utmActions"></div>';
    document.body.appendChild(m);
    m.querySelector('#utmCloseBtn').addEventListener('click', () => {
      if (typeof window.closeModals === 'function') window.closeModals();
      m.classList.remove('show', 'open');
    });
    return m;
  }

  window.openUniformTrackMenu = function (track) {
    const t = track || (window.player && window.player.currentTrack);
    if (!t) return toast('Pilih lagu terlebih dahulu.');
    const m = ensureUniformMenu();
    m.querySelector('#utmCover').src = t.thumbnail || t.cover || '/icon-512.png';
    m.querySelector('#utmTitle').textContent = t.title || 'Tidak diketahui';
    m.querySelector('#utmArtist').textContent = t.artist || 'Tidak diketahui';
    const act = m.querySelector('#utmActions');
    const close = () => {
      if (typeof window.closeModals === 'function') window.closeModals();
      m.classList.remove('show', 'open');
    };
    const items = [
      ['e066', 'Putar Berikutnya', () => { enqueueAny(t, true); close(); }],
      ['e03b', 'Tambah ke Antrean', () => { enqueueAny(t, false); close(); }],
      ['e03e', 'Mulai Radio dari Lagu Ini', () => { close(); if (window.player && window.player.startRadioFromTrack) window.player.startRadioFromTrack(t); else playAny(t); }],
      ['f0d3', 'Lihat Artis', () => { close(); if (t.artist && window.switchView) { window.switchView('search'); const inp = document.getElementById('globalSearchInput'); if (inp) { inp.value = t.artist; inp.dispatchEvent(new Event('input')); inp.form && inp.form.dispatchEvent(new Event('submit')); } } }],
      ['f090', 'Unduh Offline', () => { close(); if (window.player && window.player.downloadTrack) window.player.downloadTrack(t); else document.getElementById('menuItemDownload')?.click(); }],
      ['e030', 'Tambah ke Playlist', () => { close(); if (typeof window.openAddToPlaylistModal === 'function') window.openAddToPlaylistModal(t); else document.getElementById('menuItemAddToPlaylist')?.click(); }],
      ['e80d', 'Bagikan / Salin Tautan', () => { close(); const txt = (t.title || '') + ' — ' + (t.artist || '') + (t.id ? ' https://music.youtube.com/watch?v=' + t.id : ''); try { navigator.clipboard.writeText(txt); } catch (_) {} toast('Tautan lagu disalin'); }],
      ['e88e', 'Tentang Lagu (Detail)', () => { close(); if (window.openSongDetailsModal) window.openSongDetailsModal(t); }]
    ];
    act.innerHTML = '';
    items.forEach(([glyph, label, fn]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'utm-action-btn';
      b.innerHTML = '<span class="msr utm-action-icon" aria-hidden="true">&#x' + glyph + ';</span><span class="utm-action-label">' + label + '</span>';
      b.addEventListener('click', fn);
      act.appendChild(b);
    });
    if (typeof window.closeModals === 'function') window.closeModals();
    m.classList.add('show', 'open');
    document.getElementById('modalBackdrop')?.classList.add('show', 'open');
  };

  // Swipe-right on track cards to add to queue
  function initSwipeToQueue() {
    let tx = 0, ty = 0, card = null;
    document.addEventListener('touchstart', (e) => {
      card = e.target.closest('.quick-pick-card, .track-row, .queue-item');
      if (!card || !e.touches || !e.touches[0]) { card = null; return; }
      tx = e.touches[0].clientX;
      ty = e.touches[0].clientY;
    }, { passive: true });
    document.addEventListener('touchend', (e) => {
      if (!card || !e.changedTouches || !e.changedTouches[0]) return;
      const dx = e.changedTouches[0].clientX - tx;
      const dy = e.changedTouches[0].clientY - ty;
      const targetCard = card;
      card = null;
      if (dx > 76 && Math.abs(dy) < 38) {
        const titleEl = targetCard.querySelector('.title, .track-title, .qp-title, h4');
        const artistEl = targetCard.querySelector('.artist, .track-artist, .qp-artist, p');
        const title = titleEl ? titleEl.textContent.trim() : '';
        if (!title) return;
        const hist = getHistory();
        const found = hist.find(h => h && h.title === title) || { id: targetCard.dataset.id || '', title, artist: artistEl ? artistEl.textContent.trim() : '' };
        enqueueAny(found, false);
      }
    }, { passive: true });
  }

  // -------------------------------------------------------------------------
  // 3. LIBRARY FILTER / SORT / PIN + 2x2 COLLAGE ALBUMS + LOCAL SEARCH
  // -------------------------------------------------------------------------
  function buildCollageFrameHtml(tracks, fallbackSvg) {
    const seen = new Set();
    const covers = [];
    (tracks || []).forEach(t => {
      const url = t && (t.thumbnail || t.cover);
      if (url && !seen.has(url)) {
        seen.add(url);
        covers.push(url);
      }
    });
    if (covers.length === 0) {
      return '<div class="fav-collage-frame fav-collage-empty">' + fallbackSvg + '</div>';
    }
    if (covers.length === 1) {
      return '<div class="fav-collage-frame fav-collage-1"><img src="' + esc(covers[0]) + '" alt="" loading="lazy" onerror="this.onerror=null;this.src=\'/icon-512.png\'"></div>';
    }
    const four = [0, 1, 2, 3].map(i => covers[i % covers.length]);
    return (
      '<div class="fav-collage-frame fav-collage-4">' +
      four.map(u => '<img src="' + esc(u) + '" alt="" loading="lazy" onerror="this.onerror=null;this.src=\'/icon-512.png\'">').join('') +
      '</div>'
    );
  }

  function renderFavoritesCollageHub() {
    const grid = document.getElementById('favCollageGrid');
    const hist = getHistory();
    const favs = getFavorites();

    // Update live subtitle counts on square SVG action tiles
    const histSub = document.getElementById('favTileHistorySub');
    if (histSub) histSub.textContent = hist.length ? hist.length + ' putaran' : 'Putaran';
    const dlSub = document.getElementById('favTileDownloadsSub');
    const dlCount = (window.player && window.player.downloadedMap) ? window.player.downloadedMap.size : 0;
    if (dlSub && dlCount > 0) dlSub.textContent = dlCount + ' lagu';

    if (!grid) return;

    const svgHeart = '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>';
    const svgDl = '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';
    const svgTop = '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>';
    const svgPl = '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';

    const counts = {};
    hist.forEach(t => { if (t && t.id) counts[t.id] = (counts[t.id] || 0) + 1; });
    const topUnique = [];
    const topSeen = new Set();
    hist.slice().sort((a, b) => (counts[b?.id] || 0) - (counts[a?.id] || 0)).forEach(t => {
      if (!t || !t.title) return;
      const k = t.id || t.title;
      if (topSeen.has(k)) return;
      topSeen.add(k);
      topUnique.push(t);
    });

    const dlTracks = (Array.isArray(window._cachedDownloadsList) && window._cachedDownloadsList.length)
      ? window._cachedDownloadsList
      : favs.concat(hist).filter(t => t && t.id && window.player && window.player.downloadedMap && window.player.downloadedMap.has(t.id));
    if (!window._downloadsHubFetched && typeof window.rushtifyGetDownloads === 'function') {
      window._downloadsHubFetched = true;
      window.rushtifyGetDownloads().then(res => {
        const list = res && Array.isArray(res.downloads) ? res.downloads : [];
        window._cachedDownloadsList = list;
        if (list.length) renderFavoritesCollageHub();
      }).catch(() => {});
    }
    const dlCountDisplay = dlTracks.length || dlCount;
    if (dlSub && dlCountDisplay > 0) dlSub.textContent = dlCountDisplay + ' lagu';

    const cards = [];
    cards.push({
      title: 'Lagu Favorit',
      sub: favs.length + ' lagu',
      tracks: favs,
      svg: svgHeart,
      onClick: () => {
        if (favs.length && window.player && typeof window.player.playQueue === 'function') window.player.playQueue(favs, 0);
        else if (favs.length && typeof window.playTrack === 'function') window.playTrack(favs[0]);
      }
    });
    cards.push({
      title: 'Unduhan Offline',
      sub: dlCountDisplay + ' lagu',
      tracks: dlTracks,
      svg: svgDl,
      onClick: () => { if (typeof window.switchView === 'function') window.switchView('downloads'); }
    });
    if (topUnique.length) {
      cards.push({
        title: 'Sering Diputar',
        sub: topUnique.length + ' lagu',
        tracks: topUnique,
        svg: svgTop,
        onClick: () => {
          if (window.player && typeof window.player.playQueue === 'function') window.player.playQueue(topUnique.slice(0, 30), 0);
          else playAny(topUnique[0]);
        }
      });
    }

    // Group user playlists from localStorage if available
    const pls = loadJson('rushtify_playlists', []);
    if (Array.isArray(pls)) {
      pls.slice(0, 6).forEach(pl => {
        if (!pl || !pl.name) return;
        const pTracks = Array.isArray(pl.tracks) ? pl.tracks : [];
        cards.push({
          title: pl.name,
          sub: 'Playlist · ' + pTracks.length + ' lagu',
          tracks: pTracks,
          svg: svgPl,
          onClick: () => {
            if (typeof window.openPlaylistView === 'function' && pl.id) {
              window.openPlaylistView(pl.id, pl.name);
            } else if (typeof window.openAlbumView === 'function') {
              window.openAlbumView(pl.name, 'Playlist');
            } else if (pTracks.length && window.player && typeof window.player.playQueue === 'function') {
              window.player.playQueue(pTracks, 0);
            }
          }
        });
      });
    }

    // Group albums/artists (>= 2 tracks) from favorites + history into 2x2 collage cards
    const groups = new Map();
    favs.concat(hist).forEach(t => {
      if (!t || !t.title) return;
      const key = (t.album && String(t.album).trim()) || (t.artist && String(t.artist).split(',')[0].trim()) || '';
      if (!key || key.length < 2) return;
      if (!groups.has(key)) groups.set(key, { name: key, tracks: [], seen: new Set() });
      const g = groups.get(key);
      const tk = t.id || t.title;
      if (!g.seen.has(tk)) { g.seen.add(tk); g.tracks.push(t); }
    });
    Array.from(groups.values())
      .filter(g => g.tracks.length >= 2)
      .sort((a, b) => b.tracks.length - a.tracks.length)
      .slice(0, 6)
      .forEach(g => {
        cards.push({
          title: g.name,
          sub: g.tracks.length + ' lagu',
          tracks: g.tracks,
          svg: svgPl,
          onClick: () => {
            const firstArtist = (g.tracks && g.tracks[0] && g.tracks[0].artist) || '';
            if (typeof window.openAlbumView === 'function') {
              window.openAlbumView(g.name, firstArtist);
            } else if (window.player && typeof window.player.playQueue === 'function') {
              window.player.playQueue(g.tracks, 0);
            } else {
              playAny(g.tracks[0]);
            }
          }
        });
      });

    grid.innerHTML = '';
    cards.forEach(c => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fav-collage-card';
      btn.innerHTML =
        buildCollageFrameHtml(c.tracks, c.svg) +
        '<div class="fav-collage-title">' + esc(c.title) + '</div>' +
        '<div class="fav-collage-sub">' + esc(c.sub) + '</div>';
      btn.addEventListener('click', c.onClick);
      grid.appendChild(btn);
    });
  }
  window.renderFavoritesCollageHub = renderFavoritesCollageHub;

  function initStorageFoldersSettings() {
    const dlInput = document.getElementById('settingDownloadDir');
    const folderInput = document.getElementById('settingLocalFolderInput');
    const addBtn = document.getElementById('btnAddLocalFolder');
    const scanBtn = document.getElementById('btnScanAllLocalFolders');
    const listEl = document.getElementById('settingLocalFoldersList');
    if (!dlInput || dlInput.dataset.bound) return;
    dlInput.dataset.bound = '1';

    const ua = navigator.userAgent || '';
    const defaultDl = /Android/i.test(ua)
      ? '/storage/emulated/0/Music/RushTune'
      : (/Win/i.test(ua) ? '%USERPROFILE%\\Music\\RushTune' : '~/Music/RushTune');
    const DL_KEY = 'rushtune_download_dir';
    const FOLDERS_KEY = 'rushtune_local_folders';
    const loadFolders = () => {
      try { const a = JSON.parse(localStorage.getItem(FOLDERS_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (_) { return []; }
    };
    const saveFolders = (a) => {
      try { localStorage.setItem(FOLDERS_KEY, JSON.stringify(a)); } catch (_) {}
    };

    dlInput.value = localStorage.getItem(DL_KEY) || defaultDl;
    dlInput.addEventListener('change', () => {
      const v = dlInput.value.trim() || defaultDl;
      dlInput.value = v;
      try { localStorage.setItem(DL_KEY, v); } catch (_) {}
      toast('Lokasi unduhan musik disimpan: ' + v);
    });

    const renderList = () => {
      if (!listEl) return;
      const arr = loadFolders();
      listEl.innerHTML = '';
      if (!arr.length) {
        listEl.innerHTML = '<div style="font-size:12px;color:var(--text-muted);">Belum ada folder musik lokal terdaftar.</div>';
        return;
      }
      arr.forEach((f, idx) => {
        const chip = document.createElement('span');
        chip.className = 'filter-chip active';
        chip.style.cssText = 'display:inline-flex;align-items:center;gap:6px;font-size:12px;padding:5px 10px;';
        chip.innerHTML = `<span>${esc(f.path || f.name || '')}</span><button type="button" aria-label="Hapus folder" style="background:none;border:0;color:inherit;cursor:pointer;font-size:14px;line-height:1;">&times;</button>`;
        chip.querySelector('button')?.addEventListener('click', () => {
          const next = loadFolders();
          next.splice(idx, 1);
          saveFolders(next);
          renderList();
        });
        listEl.appendChild(chip);
      });
    };
    renderList();

    addBtn?.addEventListener('click', () => {
      const raw = (folderInput && folderInput.value || '').trim();
      if (!raw) {
        document.getElementById('localFolderInput')?.click();
        return;
      }
      const next = loadFolders().filter(x => (x.path || x.name) !== raw);
      next.unshift({ name: raw.split(/[\\/]/).pop() || raw, path: raw, count: 0, addedAt: Date.now() });
      saveFolders(next.slice(0, 30));
      folderInput.value = '';
      renderList();
      toast('Folder musik lokal ditambahkan.');
    });

    scanBtn?.addEventListener('click', () => {
      const folders = loadFolders();
      if (typeof window.switchView === 'function') window.switchView('local');
      if (window.RushTuneLocalMusic && typeof window.RushTuneLocalMusic.render === 'function') {
        try { window.RushTuneLocalMusic.render(); } catch (_) {}
      }
      if (!folders.length) {
        document.getElementById('localFolderInput')?.click();
        toast('Pilih folder musik lokal untuk mulai memindai.');
      } else {
        const trackCount = (window.RushTuneLocalMusic && window.RushTuneLocalMusic.state && window.RushTuneLocalMusic.state.tracks)
          ? window.RushTuneLocalMusic.state.tracks.size
          : 0;
        toast(`Pemindaian selesai: ${folders.length} folder terdaftar · ${trackCount} lagu lokal.`);
      }
    });

    // Kontrol Cache Sementara (25MB - 250MB) + Preset Hemat Memori / Medium / Terbagus
    const cacheSlider = document.getElementById('settingCustomCacheMb');
    const cacheSizeEl = document.getElementById('cacheSizeLabel');
    const cacheCountEl = document.getElementById('cacheTrackCountLabel');
    const presetLbl = document.getElementById('cachePresetActiveLabel');
    if (cacheSlider && !cacheSlider.dataset.bound) {
      cacheSlider.dataset.bound = '1';
      const PRESET_MAP = {
        low: { mb: 50, label: 'Hemat Memori' },
        medium: { mb: 125, label: 'Medium' },
        best: { mb: 250, label: 'Terbagus' },
      };
      const updateCacheUi = async (mbVal, presetName) => {
        const mb = Math.max(25, Math.min(250, Math.round(Number(mbVal) || 100)));
        cacheSlider.value = String(mb);
        try { localStorage.setItem('rushtune_temp_cache_mb', String(mb)); } catch (_) {}
        if (window.player && window.player.settings) window.player.settings.maxCacheMb = mb;
        let usedMb = '0.0';
        try {
          if (window.player && typeof window.player.getCacheSizeMb === 'function') {
            usedMb = await window.player.getCacheSizeMb();
          }
        } catch (_) {}
        if (cacheSizeEl) cacheSizeEl.textContent = `Batas: ${mb} MB · Terpakai: ${usedMb} MB`;
        if (cacheCountEl) {
          let count = 0;
          try {
            if (window.player && typeof window.player.getCacheStorage === 'function') {
              const c = await window.player.getCacheStorage();
              if (c) count = (await c.keys()).length;
            }
          } catch (_) {}
          cacheCountEl.textContent = `${count} lagu di cache`;
        }
        if (presetLbl && presetName) presetLbl.textContent = `Preset: ${presetName}`;
      };
      const savedMb = Number(localStorage.getItem('rushtune_temp_cache_mb') || 100) || 100;
      const savedPreset = localStorage.getItem('rushtune_mem_preset') || 'Medium';
      updateCacheUi(savedMb, savedPreset);
      cacheSlider.addEventListener('input', () => updateCacheUi(cacheSlider.value, 'Kustom'));
      document.querySelectorAll('[data-mem-preset]').forEach(btn => {
        btn.addEventListener('click', () => {
          const p = PRESET_MAP[btn.getAttribute('data-mem-preset')];
          if (!p) return;
          try { localStorage.setItem('rushtune_mem_preset', p.label); } catch (_) {}
          updateCacheUi(p.mb, p.label);
          toast(`Preset memori: ${p.label} (Cache ${p.mb} MB)`);
        });
      });
    }
  }

  function initLibraryEnhancer() {
    initStorageFoldersSettings();
    const viewFav = document.getElementById('view-favorites');
    if (!viewFav || document.getElementById('libraryEnhancerBar')) return;
    const bar = document.createElement('div');
    bar.id = 'libraryEnhancerBar';
    bar.className = 'library-enhancer-bar';
    bar.innerHTML =
      '<div class="lib-chip-row">' +
        '<button type="button" class="filter-chip active" data-lib-filter="all">Semua</button>' +
        '<button type="button" class="filter-chip" data-lib-filter="favorites">Favorit</button>' +
        '<button type="button" class="filter-chip" data-lib-filter="top">Top Played</button>' +
        '<button type="button" class="filter-chip" data-lib-filter="recent">Baru Ditambahkan</button>' +
        '<button type="button" class="filter-chip" data-lib-filter="pinned">Disematkan</button>' +
        '<button type="button" class="filter-chip" data-lib-filter="local">Lokal</button>' +
        '<button type="button" class="filter-chip" data-lib-filter="cache">Cache</button>' +
      '</div>' +
      '<select id="libSortSelect" class="select-dark" aria-label="Urutkan koleksi" style="width:155px;padding:6px 10px;font-size:12px;">' +
        '<option value="recent">Terbaru</option>' +
        '<option value="az">A–Z</option>' +
        '<option value="plays">Sering Diputar</option>' +
      '</select>';
    const listWrap = document.createElement('div');
    listWrap.id = 'libraryAutoList';
    listWrap.className = 'library-auto-list';
    listWrap.hidden = true;

    const favTable = viewFav.querySelector('.track-table');
    if (favTable && favTable.parentNode) {
      favTable.parentNode.insertBefore(bar, favTable);
      favTable.parentNode.insertBefore(listWrap, favTable);
    } else {
      const head = viewFav.querySelector('.page-subheadline') || viewFav.querySelector('.page-headline') || viewFav.firstElementChild;
      if (head && head.nextSibling) {
        viewFav.insertBefore(listWrap, head.nextSibling);
        viewFav.insertBefore(bar, listWrap);
      } else {
        viewFav.prepend(listWrap);
        viewFav.prepend(bar);
      }
    }

    let curFilter = 'all';
    function applyLocalSearch() {
      const q = (document.getElementById('favLocalSearch')?.value || '').trim().toLowerCase();
      viewFav.querySelectorAll('#favoritesTableBody tr').forEach(tr => {
        if (!q) { tr.style.display = ''; return; }
        const hay = (tr.dataset.search || tr.textContent || '').toLowerCase();
        tr.style.display = hay.includes(q) ? '' : 'none';
      });
      listWrap.querySelectorAll('.np-related-row').forEach(row => {
        if (!q) { row.style.display = ''; return; }
        row.style.display = (row.textContent || '').toLowerCase().includes(q) ? '' : 'none';
      });
    }

    function renderAutoList() {
      const sortVal = (document.getElementById('libSortSelect') && document.getElementById('libSortSelect').value) || 'recent';
      if (curFilter === 'all' && sortVal === 'recent') {
        listWrap.hidden = true;
        if (favTable) favTable.style.display = '';
        applyLocalSearch();
        return;
      }
      if (favTable) favTable.style.display = 'none';
      const pins = new Set(loadJson(LIB_PINS_KEY, []));
      const hist = getHistory();
      const favs = getFavorites();
      const counts = {};
      hist.forEach(t => { if (t && t.id) counts[t.id] = (counts[t.id] || 0) + 1; });

      let pool = curFilter === 'favorites' ? favs.slice() : hist.slice();
      if (curFilter === 'pinned') pool = hist.concat(favs).filter(t => t && t.id && pins.has(t.id));
      // dedup
      const seen = new Set();
      pool = pool.filter(t => { if (!t || !t.title) return false; const k = t.id || t.title; if (seen.has(k)) return false; seen.add(k); return true; });

      if (curFilter === 'top' || sortVal === 'plays') {
        pool.sort((a, b) => (counts[b.id] || 0) - (counts[a.id] || 0));
      } else if (sortVal === 'az') {
        pool.sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'id'));
      }
      listWrap.hidden = false;
      if (!pool.length) {
        listWrap.innerHTML = '<div class="np-empty-note">Belum ada lagu untuk filter ini.</div>';
        return;
      }
      listWrap.innerHTML = '';
      pool.slice(0, 40).forEach(t => {
        const isPin = t.id && pins.has(t.id);
        const row = document.createElement('div');
        row.className = 'np-related-row';
        row.innerHTML =
          '<img src="' + esc(t.thumbnail || t.cover || '/icon-512.png') + '" alt="" loading="lazy" onerror="this.onerror=null;this.src=\'/icon-512.png\'">' +
          '<span class="np-related-meta"><strong>' + esc(t.title) + '</strong><small>' + esc(t.artist || '') + (counts[t.id] ? ' · ' + counts[t.id] + 'x' : '') + '</small></span>' +
          '<button type="button" class="lib-pin-btn' + (isPin ? ' pinned' : '') + '" title="Sematkan">' + (isPin ? '★' : '☆') + '</button>' +
          '<button type="button" class="lib-more-btn" title="Opsi lagu">⋮</button>';
        row.addEventListener('click', (e) => {
          if (e.target.closest('.lib-pin-btn')) {
            e.stopPropagation();
            if (!t.id) return;
            const next = loadJson(LIB_PINS_KEY, []);
            const i = next.indexOf(t.id);
            if (i >= 0) next.splice(i, 1); else next.unshift(t.id);
            saveJson(LIB_PINS_KEY, next.slice(0, 30));
            renderAutoList();
            return;
          }
          if (e.target.closest('.lib-more-btn')) {
            e.stopPropagation();
            window.openUniformTrackMenu(t);
            return;
          }
          playAny(t);
        });
        listWrap.appendChild(row);
      });
      applyLocalSearch();
    }

    bar.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-lib-filter]');
      if (!chip) return;
      curFilter = chip.getAttribute('data-lib-filter');
      if (curFilter === 'local') {
        if (typeof window.switchView === 'function') window.switchView('local');
        return;
      }
      if (curFilter === 'cache') {
        if (typeof window.openSettingsSubpage === 'function') {
          if (typeof window.switchView === 'function') window.switchView('settings');
          window.openSettingsSubpage('sub-storage');
        }
        toast('Menampilkan statistik & batas cache di Penyimpanan.');
        return;
      }
      bar.querySelectorAll('[data-lib-filter]').forEach(c => c.classList.toggle('active', c === chip));
      renderAutoList();
    });
    document.getElementById('libSortSelect')?.addEventListener('change', renderAutoList);
    document.getElementById('favLocalSearch')?.addEventListener('input', applyLocalSearch);
    document.getElementById('btnFavPlayAll')?.addEventListener('click', () => {
      const favs = getFavorites();
      if (!favs.length) return toast('Belum ada lagu favorit.');
      if (window.player && typeof window.player.playQueue === 'function') window.player.playQueue(favs, 0);
      else playAny(favs[0]);
    });
    document.getElementById('btnFavShuffleAll')?.addEventListener('click', () => {
      const favs = getFavorites().slice();
      if (!favs.length) return toast('Belum ada lagu favorit.');
      for (let i = favs.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = favs[i]; favs[i] = favs[j]; favs[j] = tmp;
      }
      if (window.player && typeof window.player.playQueue === 'function') window.player.playQueue(favs, 0);
      else playAny(favs[0]);
      toast('Memutar favorit secara acak');
    });

    renderFavoritesCollageHub();
  }

  function initHomeDiscoveryPills() {
    const home = document.getElementById('view-home');
    if (!home || document.getElementById('homeDiscoveryQuickRow')) return;
    const chipsRow = home.querySelector('.filter-chips-row');
    if (!chipsRow) return;
    const row = document.createElement('div');
    row.id = 'homeDiscoveryQuickRow';
    row.className = 'home-discovery-quick-row';
    const quickSearch = (label, query) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'action-btn';
      b.textContent = label;
      b.addEventListener('click', () => {
        if (window.switchView) window.switchView('search');
        const inp = document.getElementById('globalSearchInput');
        if (inp) {
          inp.value = query;
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          if (inp.form) inp.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        }
      });
      return b;
    };
    row.appendChild(quickSearch('Rilis Baru', 'lagu baru indonesia 2026'));
    row.appendChild(quickSearch('Mood & Genre', 'top indie pop chill indonesia'));
    row.appendChild(quickSearch('Discovery Station', 'rekomendasi lagu indie terbaru'));
    chipsRow.parentNode.insertBefore(row, chipsRow.nextSibling);
  }

  // -------------------------------------------------------------------------
  // 4. LYRICS PROVIDER PRIORITY ORDER (#sub-content)
  // -------------------------------------------------------------------------
  function initLyricsPriorityCard() {
    const subContent = document.getElementById('sub-content');
    if (!subContent || document.getElementById('cardLyricsPriority') || document.getElementById('lyricsSourceOrder')) return;
    const card = document.createElement('div');
    card.id = 'cardLyricsPriority';
    card.className = 'settings-section-card';
    card.innerHTML =
      '<div class="settings-section-title">Urutan Prioritas Sumber Lirik</div>' +
      '<p style="font-size:12px;color:var(--text-secondary);margin:0 0 10px;">Atur urutan sumber lirik otomatis dari prioritas tertinggi ke terendah.</p>' +
      '<div id="lyricsPriorityList" class="lyrics-priority-list"></div>';
    subContent.appendChild(card);

    function getOrder() {
      const saved = loadJson(LYRICS_ORDER_KEY, null);
      if (Array.isArray(saved) && saved.length) return saved;
      return DEFAULT_PROVIDERS.slice();
    }
    function render() {
      const list = card.querySelector('#lyricsPriorityList');
      const order = getOrder();
      list.innerHTML = '';
      order.forEach((name, idx) => {
        const row = document.createElement('div');
        row.className = 'song-detail-row';
        row.innerHTML =
          '<span class="song-detail-val" style="text-align:left;">' + (idx + 1) + '. ' + esc(name) + '</span>' +
          '<span style="display:flex;gap:6px;">' +
            '<button type="button" class="action-btn" style="padding:4px 10px;font-size:12px;" data-mv="-1" ' + (idx === 0 ? 'disabled' : '') + '>↑</button>' +
            '<button type="button" class="action-btn" style="padding:4px 10px;font-size:12px;" data-mv="1" ' + (idx === order.length - 1 ? 'disabled' : '') + '>↓</button>' +
          '</span>';
        row.querySelectorAll('[data-mv]').forEach(btn => {
          btn.addEventListener('click', () => {
            const delta = Number(btn.dataset.mv);
            const target = idx + delta;
            if (target < 0 || target >= order.length) return;
            const copy = order.slice();
            const tmp = copy[idx]; copy[idx] = copy[target]; copy[target] = tmp;
            saveJson(LYRICS_ORDER_KEY, copy);
            render();
            toast('Urutan sumber lirik disimpan');
          });
        });
        list.appendChild(row);
      });
    }
    render();
  }

  // -------------------------------------------------------------------------
  // 5. SCHEDULED SLEEP TIMER (#sub-player)
  // -------------------------------------------------------------------------
  function initSleepScheduleCard() {
    const subPlayer = document.getElementById('sub-player');
    if (!subPlayer || document.getElementById('cardSleepSchedule')) return;
    const cfg = Object.assign({ enabled: false, start: '23:00', end: '06:00', fadeOut: true, stopAfterSong: false }, loadJson(SLEEP_SCHED_KEY, {}));
    const card = document.createElement('div');
    card.id = 'cardSleepSchedule';
    card.className = 'settings-section-card';
    card.innerHTML =
      '<div class="settings-section-title">Sleep Timer Terjadwal</div>' +
      '<div class="settings-grid-row"><div class="settings-item-info"><span class="settings-item-title">Aktifkan Jadwal Tidur</span><span class="settings-item-desc">Hentikan pemutaran otomatis di rentang jam tidur</span></div><label class="toggle-switch"><input type="checkbox" id="schedSleepOn"' + (cfg.enabled ? ' checked' : '') + '><span class="toggle-slider"></span></label></div>' +
      '<div class="settings-grid-row"><div class="settings-item-info"><span class="settings-item-title">Jam Mulai / Berakhir</span><span class="settings-item-desc">Berlaku setiap hari di perangkat ini</span></div><div style="display:flex;gap:6px;align-items:center;"><input type="time" id="schedSleepStart" class="select-dark" value="' + esc(cfg.start) + '" style="width:105px;"><input type="time" id="schedSleepEnd" class="select-dark" value="' + esc(cfg.end) + '" style="width:105px;"></div></div>' +
      '<div class="settings-grid-row"><div class="settings-item-info"><span class="settings-item-title">Fade-Out Halus</span><span class="settings-item-desc">Kecilkan volume perlahan sebelum berhenti</span></div><label class="toggle-switch"><input type="checkbox" id="schedSleepFade"' + (cfg.fadeOut ? ' checked' : '') + '><span class="toggle-slider"></span></label></div>' +
      '<div class="settings-grid-row"><div class="settings-item-info"><span class="settings-item-title">Berhenti Setelah Lagu Ini</span><span class="settings-item-desc">Tunggu lagu selesai dulu sebelum jeda</span></div><label class="toggle-switch"><input type="checkbox" id="schedSleepAfterSong"' + (cfg.stopAfterSong ? ' checked' : '') + '><span class="toggle-slider"></span></label></div>';
    subPlayer.appendChild(card);

    function persist() {
      const next = {
        enabled: !!card.querySelector('#schedSleepOn').checked,
        start: card.querySelector('#schedSleepStart').value || '23:00',
        end: card.querySelector('#schedSleepEnd').value || '06:00',
        fadeOut: !!card.querySelector('#schedSleepFade').checked,
        stopAfterSong: !!card.querySelector('#schedSleepAfterSong').checked
      };
      saveJson(SLEEP_SCHED_KEY, next);
      return next;
    }
    card.addEventListener('change', persist);

    setInterval(() => {
      const c = loadJson(SLEEP_SCHED_KEY, null);
      if (!c || !c.enabled || !window.player || !window.player.isPlaying) return;
      const now = new Date();
      const hhmm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
      if (hhmm === c.start) {
        if (c.fadeOut && window.player.audio) {
          let v = window.player.audio.volume || 1;
          const step = setInterval(() => {
            v = Math.max(0, v - 0.1);
            try { window.player.audio.volume = v; } catch (_) {}
            if (v <= 0.05) { clearInterval(step); if (window.player.pause) window.player.pause(); }
          }, 250);
        } else if (window.player.pause) {
          window.player.pause();
        }
        toast('Sleep Timer Terjadwal: musik dihentikan.');
      }
    }, 30000);
  }

  // -------------------------------------------------------------------------
  // 6. PLAYLIST EXPORTER (M3U / JSON / CSV) + CHANGELOG (#sub-developer)
  // -------------------------------------------------------------------------
  function downloadTextFile(filename, content, mime) {
    try {
      const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('Diekspor: ' + filename);
    } catch (_) {
      toast('Gagal mengekspor file.');
    }
  }
  function initExportAndChangelogCard() {
    const subDev = document.getElementById('sub-developer');
    if (!subDev || document.getElementById('cardExportChangelog')) return;
    const card = document.createElement('div');
    card.id = 'cardExportChangelog';
    card.className = 'settings-section-card';
    card.innerHTML =
      '<div class="settings-section-title">Ekspor Playlist &amp; Catatan Rilis</div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px;">' +
        '<button type="button" class="action-btn" id="btnExportM3u">Ekspor M3U</button>' +
        '<button type="button" class="action-btn" id="btnExportCsv">Ekspor CSV</button>' +
        '<button type="button" class="action-btn" id="btnExportPlJson">Ekspor JSON</button>' +
        '<button type="button" class="action-btn highlight" id="btnOpenChangelog">Lihat Changelog</button>' +
      '</div>' +
      '<div id="changelogInlineBox" class="m3-changelog-box" style="margin-top:10px;"></div>';
    subDev.appendChild(card);

    function allTracks() {
      const favs = getFavorites();
      const hist = getHistory();
      return favs.length ? favs : hist.slice(0, 100);
    }
    card.querySelector('#btnExportM3u').addEventListener('click', () => {
      const lines = ['#EXTM3U'];
      allTracks().forEach(t => {
        if (!t || !t.title) return;
        lines.push('#EXTINF:-1,' + (t.artist || 'Unknown') + ' - ' + t.title);
        lines.push(t.id ? 'https://music.youtube.com/watch?v=' + t.id : (t.url || t.title));
      });
      downloadTextFile('rushtune-playlist.m3u', lines.join('\n'), 'audio/x-mpegurl');
    });
    card.querySelector('#btnExportCsv').addEventListener('click', () => {
      const escCsv = s => '"' + String(s || '').replace(/"/g, '""') + '"';
      const lines = ['title,artist,id'];
      allTracks().forEach(t => {
        if (!t || !t.title) return;
        lines.push([escCsv(t.title), escCsv(t.artist), escCsv(t.id)].join(','));
      });
      downloadTextFile('rushtune-playlist.csv', lines.join('\n'), 'text/csv;charset=utf-8');
    });
    card.querySelector('#btnExportPlJson').addEventListener('click', () => {
      downloadTextFile('rushtune-playlist.json', JSON.stringify(allTracks(), null, 2), 'application/json');
    });
    card.querySelector('#btnOpenChangelog').addEventListener('click', () => {
      const box = card.querySelector('#changelogInlineBox');
      box.classList.toggle('visible');
      if (box.classList.contains('visible')) {
        box.textContent =
          'RushTune Rombak (Tahap 1–5)\n' +
          '• Engine Audio RushTune: ResolvingDataSource + SimpleCache 250 MB disk + parallel race + silent retry 2x\n' +
          '• Hybrid DSEE-Lite DSP + 4-Layer Neural BWE Lite + Bluetooth AAC Auto-Match + Output Switcher\n' +
          '• Modular core/ & lazy/ (index.html 1.3 MB → 416 KB)\n' +
          '• Now Playing 3-Tab (Antrean · Lirik · Terkait), swipe sampul, Menu ⋮ seragam, Swipe-to-Queue\n' +
          '• Library filter/sort/pin & Auto-Playlists, Mood & New Releases pills\n' +
          '• Urutan Prioritas Sumber Lirik, Sleep Timer Terjadwal, Ekspor M3U/CSV/JSON\n' +
          '• Material 3 Expressive tenang, Liquid Glass (iOS 26/27), 8 Ikon Aplikasi, Pratinjau Lirik Langsung\n' +
          '• Tebak Lagu: Sistem Poin/Level (Lv. 1–5) & Papan Skor Top 15\n' +
          '• Transisi GPU spring 60–120 FPS & GitHub Auto-Updater';
      }
    });
  }

  // -------------------------------------------------------------------------
  // 7. LISTENING TIMELINE IN #view-history
  // -------------------------------------------------------------------------
  function initHistoryTimeline() {
    const view = document.getElementById('view-history');
    if (!view || document.getElementById('historyTimelineBanner')) return;
    const banner = document.createElement('div');
    banner.id = 'historyTimelineBanner';
    banner.className = 'history-timeline-banner';
    const hist = getHistory();
    const today = new Date().toDateString();
    const yest = new Date(Date.now() - 86400000).toDateString();
    let cToday = 0, cYest = 0, cOld = 0;
    hist.forEach(h => {
      const ds = h && (h.playedAt || h.timestamp || h.date) ? new Date(h.playedAt || h.timestamp || h.date).toDateString() : '';
      if (ds === today) cToday++;
      else if (ds === yest) cYest++;
      else cOld++;
    });
    banner.innerHTML =
      '<span class="ht-pill">Hari Ini: <b>' + cToday + '</b></span>' +
      '<span class="ht-pill">Kemarin: <b>' + cYest + '</b></span>' +
      '<span class="ht-pill">Sebelumnya: <b>' + cOld + '</b></span>';
    const head = view.querySelector('.page-subheadline') || view.querySelector('.page-headline') || view.firstElementChild;
    if (head && head.nextSibling) view.insertBefore(banner, head.nextSibling);
    else view.prepend(banner);
  }

  // -------------------------------------------------------------------------
  // 8. SPOTIFY-STYLE SEARCH DISCOVERY HUB (TOP ALBUMS, COUNTRIES, PLAYLISTS, RADIO)
  // -------------------------------------------------------------------------
  function initSearchDiscoveryHub() {
    const viewSearch = document.getElementById('view-search');
    if (!viewSearch || document.getElementById('searchDiscoveryHub')) return;

    const hub = document.createElement('div');
    hub.id = 'searchDiscoveryHub';
    hub.className = 'search-discovery-hub';

    const countries = [
      { id: 'id', name: 'Indonesia', qTop: 'top 50 indonesia 2026', qViral: 'viral 50 indonesia', qAlbum: 'album indonesia terbaik 2026' },
      { id: 'global', name: 'Global', qTop: 'top 50 global spotify hits', qViral: 'viral 50 global', qAlbum: 'top global albums 2026' },
      { id: 'us', name: 'Amerika', qTop: 'top 50 usa billboard hot 100', qViral: 'viral hits usa', qAlbum: 'top pop albums usa 2026' },
      { id: 'jp', name: 'Jepang', qTop: 'top 50 japan j-pop hits', qViral: 'viral j-pop japan', qAlbum: 'top j-pop albums 2026' },
      { id: 'kr', name: 'Korea', qTop: 'top 50 korea k-pop hits', qViral: 'viral k-pop 2026', qAlbum: 'top k-pop albums 2026' },
      { id: 'gb', name: 'Inggris', qTop: 'uk top 40 official charts', qViral: 'viral uk hits', qAlbum: 'top uk albums 2026' },
      { id: 'my', name: 'Malaysia', qTop: 'top 50 malaysia hits', qViral: 'viral malaysia', qAlbum: 'album malaysia terbaik' },
      { id: 'ph', name: 'Filipina', qTop: 'top 50 philippines opm hits', qViral: 'viral opm philippines', qAlbum: 'top opm albums' }
    ];
    let activeCountry = countries[0];

    const runQuery = (query) => {
      if (typeof window.switchView === 'function') window.switchView('search');
      const inp = document.getElementById('globalSearchInput');
      if (!inp) return;
      inp.value = query;
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      if (typeof window.performSearch === 'function') {
        try { window.performSearch(query); return; } catch (_) {}
      }
      if (inp.form) inp.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      else inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    };

    const svgDisc = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/></svg>';
    const svgChart = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 20V10"/><path d="M12 20V4"/><path d="M6 20v-6"/></svg>';
    const svgRadio = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="2"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49"/><path d="M7.76 16.24a6 6 0 0 1 0-8.49"/></svg>';
    const svgList = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';

    const makeCard = (title, sub, query, svg, tone) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sdh-card sdh-tone-' + (tone || 'green');
      b.innerHTML =
        '<span class="sdh-card-ico">' + svg + '</span>' +
        '<span class="sdh-card-title">' + esc(title) + '</span>' +
        '<span class="sdh-card-sub">' + esc(sub) + '</span>';
      b.addEventListener('click', () => runQuery(query));
      return b;
    };

    const countrySec = document.createElement('div');
    countrySec.className = 'sdh-section';
    countrySec.innerHTML =
      '<div class="sdh-head" style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
        '<h3>Top Musik Berbagai Negara</h3>' +
        '<select id="sdhCountrySelect200" class="select-dark" aria-label="Pilih dari 200 negara" style="max-width:165px;padding:5px 10px;font-size:12px;"></select>' +
      '</div>' +
      '<div class="sdh-country-row" id="sdhCountryRow"></div>' +
      '<div class="sdh-card-grid sdh-grid-3" id="sdhCountryCards"></div>';

    const albumSec = document.createElement('div');
    albumSec.className = 'sdh-section';
    albumSec.innerHTML = '<div class="sdh-head"><h3>Top Album Dunia &amp; Indonesia</h3></div><div class="sdh-card-grid"></div>';
    const albumGrid = albumSec.querySelector('.sdh-card-grid');
    [
      ['Top Album Indonesia', 'Lokal terpopuler', 'top album indonesia 2026', 'green'],
      ['Top Album Global', 'Tangga dunia', 'top global albums 2026', 'blue'],
      ['Indie Indonesia', 'Alternatif & folk', 'album indie indonesia terbaik', 'amber'],
      ['Pop & R&B Dunia', 'Rilisan hits', 'top pop rnb albums 2026', 'purple'],
      ['K-Pop & J-Pop', 'Asia trending', 'top kpop jpop albums 2026', 'rose'],
      ['Rock & Alternatif', 'Gitar & energi', 'best rock alternative albums', 'teal']
    ].forEach(([t, s, q, tone]) => albumGrid.appendChild(makeCard(t, s, q, svgDisc, tone)));

    const spotifySec = document.createElement('div');
    spotifySec.className = 'sdh-section';
    spotifySec.innerHTML = '<div class="sdh-head"><h3>Top Musik Ala Spotify</h3></div><div class="sdh-card-grid"></div>';
    const spGrid = spotifySec.querySelector('.sdh-card-grid');
    [
      ['Top 50 Indonesia', 'Paling sering diputar', 'top 50 indonesia spotify', 'green'],
      ['Top 50 Global', 'Hits nomor satu dunia', 'top 50 global spotify', 'blue'],
      ['Viral 50 Indonesia', 'Sedang ramai FYP', 'viral 50 indonesia', 'rose'],
      ['Viral 50 Global', 'Tren sosial dunia', 'viral 50 global', 'purple'],
      ['Rilis Baru Minggu Ini', 'Lagu fresh terbaru', 'new music friday hits 2026', 'amber'],
      ['Hits Terpopuler 2026', 'Kompilasi favorit', 'top hits 2026 playlist', 'teal']
    ].forEach(([t, s, q, tone]) => spGrid.appendChild(makeCard(t, s, q, svgChart, tone)));

    const plRadioSec = document.createElement('div');
    plRadioSec.className = 'sdh-section';
    plRadioSec.innerHTML = '<div class="sdh-head"><h3>Saran Playlist &amp; Radio</h3></div><div class="sdh-card-grid"></div>';
    const prGrid = plRadioSec.querySelector('.sdh-card-grid');
    [
      ['Santai Malam', 'Playlist akustik & chill', 'playlist lagu santai malam indonesia', svgList, 'purple'],
      ['Fokus & Produktif', 'Belajar & kerja tenang', 'lo-fi study focus instrumental', svgList, 'teal'],
      ['Energi Olahraga', 'Beat cepat & gym', 'workout hype music playlist', svgList, 'rose'],
      ['Nostalgia 2000an', 'Pop & band kenangan', 'lagu indonesia 2000an terbaik', svgList, 'amber'],
      ['Radio Indie ID', 'Mix nonstop lokal', 'radio indie indonesia mix', svgRadio, 'green'],
      ['Radio Pop Hits', 'Putaran nonstop hits', 'radio pop hits nonstop', svgRadio, 'blue']
    ].forEach(([t, s, q, ico, tone]) => prGrid.appendChild(makeCard(t, s, q, ico, tone)));

    hub.appendChild(countrySec);
    hub.appendChild(albumSec);
    hub.appendChild(spotifySec);
    hub.appendChild(plRadioSec);

    function renderCountryRow() {
      const cRow = countrySec.querySelector('#sdhCountryRow');
      const cGrid = countrySec.querySelector('#sdhCountryCards');
      const cSel = countrySec.querySelector('#sdhCountrySelect200');
      if (cSel && cSel.options.length === 0 && Array.isArray(window.RUSHTUNE_COUNTRIES_200)) {
        const frag = document.createDocumentFragment();
        window.RUSHTUNE_COUNTRIES_200.forEach(([code, name]) => {
          const opt = document.createElement('option');
          opt.value = code;
          opt.textContent = name + ' (' + code + ')';
          if (code.toLowerCase() === activeCountry.id) opt.selected = true;
          frag.appendChild(opt);
        });
        cSel.appendChild(frag);
        cSel.addEventListener('change', () => {
          const code = cSel.value;
          const found = countries.find(x => x.id.toUpperCase() === code);
          if (found) {
            activeCountry = found;
          } else {
            const pair = (window.RUSHTUNE_COUNTRIES_200 || []).find(x => x[0] === code);
            const cname = pair ? pair[1] : code;
            activeCountry = {
              id: code.toLowerCase(),
              name: cname,
              qTop: 'top 50 ' + cname + ' music hits',
              qViral: 'viral hits ' + cname,
              qAlbum: 'top albums ' + cname
            };
          }
          renderCountryRow();
        });
      } else if (cSel) {
        cSel.value = activeCountry.id.toUpperCase();
      }
      cRow.innerHTML = '';
      countries.forEach(c => {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'sdh-country-pill' + (c.id === activeCountry.id ? ' active' : '');
        pill.textContent = c.name;
        pill.addEventListener('click', () => {
          activeCountry = c;
          renderCountryRow();
        });
        cRow.appendChild(pill);
      });
      cGrid.innerHTML = '';
      cGrid.appendChild(makeCard('Top 50 ' + activeCountry.name, 'Lagu teratas', activeCountry.qTop, svgChart, 'green'));
      cGrid.appendChild(makeCard('Viral ' + activeCountry.name, 'Trending minggu ini', activeCountry.qViral, svgRadio, 'rose'));
      cGrid.appendChild(makeCard('Top Album ' + activeCountry.name, 'Album pilihan', activeCountry.qAlbum, svgDisc, 'blue'));
    }
    renderCountryRow();

    const anchor = viewSearch.querySelector('.search-filters-row') || viewSearch.querySelector('.page-subheadline') || viewSearch.firstElementChild;
    if (anchor && anchor.nextSibling) viewSearch.insertBefore(hub, anchor.nextSibling);
    else viewSearch.appendChild(hub);

    const searchInput = document.getElementById('globalSearchInput');
    const mobileSearchInput = document.getElementById('mobileSearchInput');
    const syncHubVisibility = () => {
      const q1 = (searchInput && searchInput.value || '').trim();
      const q2 = (mobileSearchInput && mobileSearchInput.value || '').trim();
      const resEl = document.getElementById('searchTracksList') || document.getElementById('searchResults') || viewSearch.querySelector('.tracks-table tbody');
      const hasRows = !!(resEl && resEl.children && resEl.children.length > 0);
      const hide = !!(q1 || q2 || hasRows);
      hub.hidden = hide;
      hub.style.display = hide ? 'none' : '';
    };
    if (searchInput) {
      searchInput.addEventListener('input', syncHubVisibility);
      searchInput.addEventListener('search', syncHubVisibility);
    }
    if (mobileSearchInput) mobileSearchInput.addEventListener('input', syncHubVisibility);
    if (typeof MutationObserver !== 'undefined') {
      const resEl = document.getElementById('searchTracksList') || document.getElementById('searchResults') || viewSearch;
      new MutationObserver(() => syncHubVisibility()).observe(resEl, { childList: true, subtree: true });
    }
    syncHubVisibility();
  }

  // -------------------------------------------------------------------------
  // 9. 100 LANGUAGES + 200 COUNTRIES + ULTRABIT QUALITY OPTIONS
  // -------------------------------------------------------------------------
  const RUSHTUNE_LANGUAGES_100 = [
    ['id','Indonesia'],['en_US','English (US)'],['en_GB','English (UK)'],['ms','Melayu'],['jv','Jawa'],
    ['su','Sunda'],['ja','日本語 (Jepang)'],['ko','한국어 (Korea)'],['zh_CN','中文 (Mandarin)'],['zh_TW','繁體中文 (Taiwan)'],
    ['ar','العربية (Arab)'],['es','Español'],['fr','Français'],['de','Deutsch'],['pt','Português'],
    ['ru','Русский'],['hi','हिन्दी (Hindi)'],['th','ไทย (Thai)'],['vi','Tiếng Việt'],['tl','Filipino/Tagalog'],
    ['it','Italiano'],['nl','Nederlands'],['tr','Türkçe'],['pl','Polski'],['uk','Українська'],
    ['sv','Svenska'],['no','Norsk'],['da','Dansk'],['fi','Suomi'],['cs','Čeština'],
    ['sk','Slovenčina'],['hu','Magyar'],['ro','Română'],['bg','Български'],['el','Ελληνικά'],
    ['he','עברית'],['fa','فارسی'],['ur','اردو'],['bn','বাংলা'],['ta','தமிழ்'],
    ['te','తెలుగు'],['ml','മലയാളം'],['kn','ಕನ್ನಡ'],['mr','मराठी'],['gu','ગુજરાતી'],
    ['pa','ਪੰਜਾਬੀ'],['si','සිංහල'],['my','မြန်မာ'],['km','ខ្មែរ'],['lo','ລາວ'],
    ['ne','नेपाली'],['am','አማርኛ'],['sw','Kiswahili'],['zu','isiZulu'],['xh','isiXhosa'],
    ['yo','Yorùbá'],['ig','Igbo'],['ha','Hausa'],['so','Soomaali'],['af','Afrikaans'],
    ['ca','Català'],['eu','Euskara'],['gl','Galego'],['cy','Cymraeg'],['ga','Gaeilge'],
    ['gd','Gàidhlig'],['is','Íslenska'],['et','Eesti'],['lv','Latviešu'],['lt','Lietuvių'],
    ['hr','Hrvatski'],['sr','Српски'],['bs','Bosanski'],['sl','Slovenščina'],['mk','Македонски'],
    ['sq','Shqip'],['hy','Հայերեն'],['ka','ქართული'],['az','Azərbaycan'],['kk','Қазақ'],
    ['uz','Oʻzbek'],['ky','Кыргызча'],['tg','Тоҷикӣ'],['tk','Türkmen'],['mn','Монгол'],
    ['ps','پښتو'],['ku','Kurdî'],['sd','سنڌي'],['ceb','Cebuano'],['ilo','Ilokano'],
    ['haw','ʻŌlelo Hawaiʻi'],['mi','Māori'],['sm','Samoan'],['ht','Kreyòl Ayisyen'],['la','Latina'],
    ['eo','Esperanto'],['mt','Malti'],['lb','Lëtzebuergesch'],['fy','Frysk'],['be','Беларуская']
  ];
  window.RUSHTUNE_LANGUAGES_100 = RUSHTUNE_LANGUAGES_100;

  const RUSHTUNE_COUNTRIES_200 = [
    ['ID','Indonesia'],['MY','Malaysia'],['SG','Singapura'],['TH','Thailand'],['VN','Vietnam'],['PH','Filipina'],['BN','Brunei'],['KH','Kamboja'],['LA','Laos'],['MM','Myanmar'],
    ['TL','Timor Leste'],['JP','Jepang'],['KR','Korea Selatan'],['CN','Tiongkok'],['TW','Taiwan'],['HK','Hong Kong'],['MO','Makau'],['MN','Mongolia'],['IN','India'],['PK','Pakistan'],
    ['BD','Bangladesh'],['LK','Sri Lanka'],['NP','Nepal'],['BT','Bhutan'],['MV','Maladewa'],['AF','Afghanistan'],['IR','Iran'],['IQ','Irak'],['SA','Arab Saudi'],['AE','Uni Emirat Arab'],
    ['QA','Qatar'],['KW','Kuwait'],['BH','Bahrain'],['OM','Oman'],['YE','Yaman'],['JO','Yordania'],['LB','Lebanon'],['SY','Suriah'],['IL','Israel'],['PS','Palestina'],
    ['TR','Turki'],['CY','Siprus'],['GE','Georgia'],['AM','Armenia'],['AZ','Azerbaijan'],['KZ','Kazakhstan'],['UZ','Uzbekistan'],['TM','Turkmenistan'],['KG','Kirgizstan'],['TJ','Tajikistan'],
    ['US','Amerika Serikat'],['CA','Kanada'],['MX','Meksiko'],['GT','Guatemala'],['BZ','Belize'],['HN','Honduras'],['SV','El Salvador'],['NI','Nikaragua'],['CR','Kosta Rika'],['PA','Panama'],
    ['CU','Kuba'],['JM','Jamaika'],['HT','Haiti'],['DO','Republik Dominika'],['BS','Bahama'],['BB','Barbados'],['TT','Trinidad & Tobago'],['LC','Saint Lucia'],['GD','Grenada'],['AG','Antigua & Barbuda'],
    ['BR','Brasil'],['AR','Argentina'],['CL','Chili'],['CO','Kolombia'],['PE','Peru'],['VE','Venezuela'],['EC','Ekuador'],['BO','Bolivia'],['PY','Paraguay'],['UY','Uruguay'],
    ['GY','Guyana'],['SR','Suriname'],['PR','Puerto Riko'],['GP','Guadeloupe'],['MQ','Martinique'],['AW','Aruba'],['CW','Curacao'],['KY','Kepulauan Cayman'],['BM','Bermuda'],['GL','Greenland'],
    ['GB','Inggris'],['IE','Irlandia'],['FR','Prancis'],['DE','Jerman'],['IT','Italia'],['ES','Spanyol'],['PT','Portugal'],['NL','Belanda'],['BE','Belgia'],['LU','Luksemburg'],
    ['CH','Swiss'],['AT','Austria'],['PL','Polandia'],['CZ','Ceko'],['SK','Slovakia'],['HU','Hungaria'],['RO','Rumania'],['BG','Bulgaria'],['GR','Yunani'],['HR','Kroasia'],
    ['SI','Slovenia'],['RS','Serbia'],['BA','Bosnia & Herzegovina'],['ME','Montenegro'],['MK','Makedonia Utara'],['AL','Albania'],['XK','Kosovo'],['MD','Moldova'],['UA','Ukraina'],['BY','Belarus'],
    ['RU','Rusia'],['SE','Swedia'],['NO','Norwegia'],['DK','Denmark'],['FI','Finlandia'],['IS','Islandia'],['EE','Estonia'],['LV','Latvia'],['LT','Lituania'],['MT','Malta'],
    ['MC','Monako'],['AD','Andorra'],['SM','San Marino'],['LI','Liechtenstein'],['VA','Vatikan'],['GI','Gibraltar'],['FO','Kepulauan Faroe'],['AX','Aland'],['IM','Isle of Man'],['JE','Jersey'],
    ['AU','Australia'],['NZ','Selandia Baru'],['PG','Papua Nugini'],['FJ','Fiji'],['SB','Kepulauan Solomon'],['VU','Vanuatu'],['WS','Samoa'],['TO','Tonga'],['TV','Tuvalu'],['KI','Kiribati'],
    ['FM','Mikronesia'],['MH','Kepulauan Marshall'],['PW','Palau'],['NR','Nauru'],['NC','Kaledonia Baru'],['PF','Polinesia Prancis'],['GU','Guam'],['MP','Mariana Utara'],['AS','Samoa Amerika'],['CK','Kepulauan Cook'],
    ['EG','Mesir'],['MA','Maroko'],['DZ','Aljazair'],['TN','Tunisia'],['LY','Libya'],['SD','Sudan'],['SS','Sudan Selatan'],['ET','Etiopia'],['ER','Eritrea'],['DJ','Jibuti'],
    ['SO','Somalia'],['KE','Kenya'],['UG','Uganda'],['TZ','Tanzania'],['RW','Rwanda'],['BI','Burundi'],['CD','Kongo (DRC)'],['CG','Kongo'],['GA','Gabon'],['CM','Kamerun'],
    ['NG','Nigeria'],['GH','Ghana'],['CI','Pantai Gading'],['SN','Senegal'],['ML','Mali'],['BF','Burkina Faso'],['NE','Niger'],['TD','Chad'],['GM','Gambia'],['GN','Guinea'],
    ['ZA','Afrika Selatan'],['NA','Namibia'],['BW','Botswana'],['ZW','Zimbabwe'],['ZM','Zambia'],['MW','Malawi'],['MZ','Mozambik'],['MG','Madagaskar'],['MU','Mauritius'],['SC','Seychelles']
  ];
  window.RUSHTUNE_COUNTRIES_200 = RUSHTUNE_COUNTRIES_200;

  function initGlobalLocaleCatalog() {
    // 1. Expand all language selectors to 100 languages (no duplicate option values)
    ['settingAppLang', 'settingLyricsLang', 'selectBilingualLang', 'settingSubtitleLang', 'settingTranslateLang'].forEach(id => {
      const sel = document.getElementById(id);
      if (!sel) return;
      const curVal = sel.value;
      const existing = new Set(Array.from(sel.options).map(o => o.value));
      const frag = document.createDocumentFragment();
      RUSHTUNE_LANGUAGES_100.forEach(([code, name]) => {
        const short = code.split('_')[0];
        if (existing.has(code) || (id !== 'settingAppLang' && existing.has(short))) return;
        const opt = document.createElement('option');
        opt.value = id === 'settingAppLang' ? code : short;
        opt.textContent = name;
        frag.appendChild(opt);
        existing.add(opt.value);
      });
      sel.appendChild(frag);
      if (curVal) sel.value = curVal;
    });

    // 2. Add 200-country selector in Settings (#sub-content)
    const subContent = document.getElementById('sub-content');
    if (subContent && !document.getElementById('cardRegionCountry200')) {
      const card = document.createElement('div');
      card.id = 'cardRegionCountry200';
      card.className = 'settings-section-card';
      card.innerHTML =
        '<div class="settings-section-title">Negara &amp; Wilayah (200 Opsi)</div>' +
        '<p style="font-size:12px;color:var(--text-secondary);margin:0 0 10px;">Menyesuaikan tangga lagu, rekomendasi album, dan radio lokal.</p>' +
        '<select id="settingContentCountry" class="select-dark" style="width:100%;max-width:340px;" aria-label="Pilih Negara"></select>';
      const sel = card.querySelector('#settingContentCountry');
      const saved = localStorage.getItem('rushtune_region_country') || 'ID';
      const frag = document.createDocumentFragment();
      RUSHTUNE_COUNTRIES_200.forEach(([code, name]) => {
        const opt = document.createElement('option');
        opt.value = code;
        opt.textContent = name + ' (' + code + ')';
        if (code === saved) opt.selected = true;
        frag.appendChild(opt);
      });
      sel.appendChild(frag);
      sel.addEventListener('change', () => {
        localStorage.setItem('rushtune_region_country', sel.value);
        if (window.player && typeof window.player.saveSettings === 'function') {
          window.player.saveSettings({ regionCountry: sel.value });
        }
        toast('Wilayah diubah ke ' + sel.value);
      });
      subContent.appendChild(card);
    }

    // 3. Inject UltraBit Hi-Res option into audio quality dropdowns
    ['settingWifiQuality', 'settingCellularQuality', 'settingAudioQuality'].forEach(id => {
      const sel = document.getElementById(id);
      if (!sel || Array.from(sel.options).some(o => o.value === 'ultrabit')) return;
      const opt = document.createElement('option');
      opt.value = 'ultrabit';
      opt.textContent = 'UltraBit (Hi-Res 24-bit / Bitrate Maks)';
      sel.insertBefore(opt, sel.firstChild);
    });
  }

  // -------------------------------------------------------------------------
  // 10. AI BITRATE UPSCALER (% STRENGTH) & HYBRID STEM PRO (DSP + ONNX 6-STEM)
  // -------------------------------------------------------------------------
  function initAiBitrateAndStemProCards() {
    const subPlayer = document.getElementById('sub-player');
    if (subPlayer && !document.getElementById('cardAiBitrateUpscale')) {
      const ps = (window.player && window.player.settings) || {};
      const enabled = ps.dseeBwe === true;
      const pct = Number.isFinite(Number(ps.bweStrengthPct)) ? Math.max(0, Math.min(100, Number(ps.bweStrengthPct))) : 50;
      const lblText = (v, on) => (!on || v === 0) ? 'Mati (0%)' : v + '% (' + (v <= 35 ? 'Halus' : v <= 70 ? 'Seimbang' : 'Detail Tinggi') + ')';
      const card = document.createElement('div');
      card.id = 'cardAiBitrateUpscale';
      card.className = 'settings-section-card';
      card.innerHTML =
        '<div class="settings-section-title">AI Peningkat Bitrate Lokal (DSEE-Lite + Neural BWE)</div>' +
        '<p style="font-size:12px;color:var(--text-secondary);margin:0 0 12px;">Harmonik koheren langsung dari sinyal asli tanpa osilator sintetis (0 noise/getar). Matikan untuk audio bit-exact asli.</p>' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px;">' +
          '<span style="font-size:13px;font-weight:600;">Aktifkan Peningkat Bitrate AI</span>' +
          '<label class="toggle-switch"><input type="checkbox" id="chkAiBitrateUpscale" ' + (enabled ? 'checked' : '') + '><span class="toggle-slider"></span></label>' +
        '</div>' +
        '<div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;margin-bottom:6px;">' +
          '<span>Intensitas Peningkatan</span>' +
          '<strong id="lblAiBitratePct" style="color:var(--md-sys-color-primary,#55f293);">' + lblText(pct, enabled) + '</strong>' +
        '</div>' +
        '<input type="range" id="rngAiBitratePct" min="0" max="100" step="5" value="' + pct + '" style="width:100%;">';
      const hdrBitrate = subPlayer.querySelector('.m3-subpage-header');
      if (hdrBitrate) hdrBitrate.after(card); else subPlayer.prepend(card);

      const chk = card.querySelector('#chkAiBitrateUpscale');
      const rng = card.querySelector('#rngAiBitratePct');
      const lbl = card.querySelector('#lblAiBitratePct');
      const syncBwe = () => {
        const on = !!chk.checked;
        const val = Number(rng.value) || 0;
        lbl.textContent = lblText(val, on);
        if (window.player && typeof window.player.saveSettings === 'function') {
          window.player.saveSettings({ dseeBwe: on, bweStrengthPct: val });
        }
        if (window.AndroidApp && typeof window.AndroidApp.setAudioEngineConfig === 'function') {
          try { window.AndroidApp.setAudioEngineConfig(JSON.stringify({ dseeBwe: on, bweStrengthPct: val })); } catch (_) {}
        }
      };
      chk.addEventListener('change', () => { syncBwe(); toast(chk.checked ? 'Peningkat Bitrate AI aktif' : 'Peningkat Bitrate AI dimatikan'); });
      rng.addEventListener('input', syncBwe);
    }

    const subStudio = document.getElementById('sub-studio');
    if (subStudio && !document.getElementById('cardStemProHybrid')) {
      const card = document.createElement('div');
      card.id = 'cardStemProHybrid';
      card.className = 'settings-section-card';
      card.innerHTML =
        '<div class="settings-section-title">AI Pisah Suara &amp; Karaoke (stems.cpp GGUF + DSP)</div>' +
        '<p style="font-size:12px;color:var(--text-secondary);margin:0 0 10px;">' +
          'Engine tunggal <b><code>stems.cpp</code> (GGML/GGUF)</b> tanpa ONNX/Python. Tidak ada model dibundel di aplikasi — unduh <i>on-demand</i>, <b>0 MB RAM saat idle</b>.' +
        '</p>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px;">' +
          '<select id="selStemOnnxModel" class="select-dark" style="flex:1;min-width:210px;">' +
            '<option value="htdemucs-6s-f16">HTDemucs 6-Stem F16 GGUF (74,3 MB • HuggingFace)</option>' +
            '<option value="htdemucs-6s-q8km">HTDemucs 6-Stem Q8_K_M INT8 GGUF (~42 MB)</option>' +
            '<option value="htdemucs-6s-q4km">HTDemucs 6-Stem Q4_K_M INT4 GGUF (~24 MB • Hemat)</option>' +
            '<option value="htdemucs-4s-f16">HTDemucs 4-Stem F16 GGUF (105 MB • HuggingFace)</option>' +
          '</select>' +
        '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">' +
          '<button type="button" class="action-btn highlight" id="btnDlStemModel">Auto-Download Model</button>' +
          '<button type="button" class="action-btn" id="btnDelStemModel">Hapus Model</button>' +
          '<button type="button" class="action-btn" id="btnRunStemPro">Proses Lagu Ini</button>' +
        '</div>' +
        '<div id="stemDlProgressWrap" style="display:none;align-items:center;gap:10px;margin:6px 0 8px;">' +
          '<svg width="26" height="26" viewBox="0 0 28 28" style="flex-shrink:0;">' +
            '<circle cx="14" cy="14" r="10" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="3"/>' +
            '<circle id="stemDlRing" cx="14" cy="14" r="10" fill="none" stroke="#1ed760" stroke-width="3" stroke-linecap="round" stroke-dasharray="62.8" stroke-dashoffset="62.8" transform="rotate(-90 14 14)"/>' +
          '</svg>' +
          '<div style="flex:1;min-width:0;">' +
            '<div style="height:6px;border-radius:999px;background:rgba(255,255,255,0.12);overflow:hidden;">' +
              '<div id="stemDlBarFill" style="height:100%;width:0%;background:#1ed760;transition:width 0.18s ease;"></div>' +
            '</div>' +
          '</div>' +
          '<span id="stemDlPctText" style="font-size:11.5px;font-weight:700;color:#1ed760;min-width:36px;text-align:right;">0%</span>' +
        '</div>' +
        '<div id="stemProStatus" style="font-size:11.5px;color:var(--text-secondary);margin-bottom:12px;">Memeriksa status model lokal...</div>' +
        '<div class="settings-section-title" style="font-size:13px;margin:8px 0 8px;">Mixer Real-Time 5-Stem (Adaptive DSP • Instan)</div>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">' +
          '<button type="button" class="action-btn" id="btnStemPresetNoVocal">No Vocal / Karaoke</button>' +
          '<button type="button" class="action-btn" id="btnStemPresetVocalOnly">Vocal Only</button>' +
          '<button type="button" class="action-btn" id="btnStemPresetReset">Reset 100%</button>' +
        '</div>' +
        '<div id="stem5SlidersWrap" style="display:flex;flex-direction:column;gap:8px;font-size:12px;">' +
          '<label>Vokal <strong id="lblStemVocal" style="float:right;">100%</strong><input type="range" id="rngStemVocal" min="0" max="200" step="5" value="100" style="width:100%;"></label>' +
          '<label>Piano <strong id="lblStemPiano" style="float:right;">100%</strong><input type="range" id="rngStemPiano" min="0" max="200" step="5" value="100" style="width:100%;"></label>' +
          '<label>Gitar <strong id="lblStemGuitar" style="float:right;">100%</strong><input type="range" id="rngStemGuitar" min="0" max="200" step="5" value="100" style="width:100%;"></label>' +
          '<label>Bass <strong id="lblStemBass" style="float:right;">100%</strong><input type="range" id="rngStemBass" min="0" max="200" step="5" value="100" style="width:100%;"></label>' +
          '<label>Drum <strong id="lblStemDrum" style="float:right;">100%</strong><input type="range" id="rngStemDrum" min="0" max="200" step="5" value="100" style="width:100%;"></label>' +
        '</div>';
      const hdrStem = subStudio.querySelector('.m3-subpage-header');
      if (hdrStem) hdrStem.after(card); else subStudio.prepend(card);

      const selEl = card.querySelector('#selStemOnnxModel');
      const stEl = card.querySelector('#stemProStatus');

      async function refreshModelStatus() {
        try {
          const r = await fetch('/api/stems/models');
          if (!r.ok) throw new Error('offline');
          const d = await r.json();
          const list = Array.isArray(d.models) ? d.models : [];
          const cur = list.find(m => m.id === selEl.value);
          if (cur) {
            stEl.textContent = cur.installed
              ? 'Status: ' + cur.name + ' TERPASANG (' + (cur.disk_mb || cur.size_mb) + ' MB disk · 0 MB RAM idle).'
              : 'Status: ' + cur.name + ' belum diunduh (~' + cur.size_mb + ' MB on-demand).';
          }
        } catch (_) {
          stEl.textContent = 'Status: Mode Real-Time Adaptive DSP 5-Stem siap (0 MB RAM tambahan).';
        }
      }
      selEl.addEventListener('change', refreshModelStatus);
      refreshModelStatus();

      window.onStemDownloadProgress = function (modelId, pct, dlMb, totMb, status, msg) {
        const wrap = card.querySelector('#stemDlProgressWrap');
        const ring = card.querySelector('#stemDlRing');
        const bar = card.querySelector('#stemDlBarFill');
        const pctEl = card.querySelector('#stemDlPctText');
        const p = Math.max(0, Math.min(100, Number(pct) || 0));
        if (wrap) wrap.style.display = status === 'error' ? 'none' : 'flex';
        if (ring) ring.setAttribute('stroke-dashoffset', String(62.8 - (62.8 * p / 100)));
        if (bar) bar.style.width = p + '%';
        if (pctEl) pctEl.textContent = p + '%';
        if (msg) stEl.textContent = msg;
        if (status === 'done') {
          toast('Model ' + modelId + ' siap dipakai!');
          setTimeout(refreshModelStatus, 400);
        } else if (status === 'error') {
          toast('Gagal mengunduh model');
        }
      };

      card.querySelector('#btnDlStemModel')?.addEventListener('click', async () => {
        const model = selEl.value;
        const wrap = card.querySelector('#stemDlProgressWrap');
        if (wrap) wrap.style.display = 'flex';
        stEl.textContent = 'Memulai unduhan ' + model + '...';
        toast('Mengunduh model ' + model + '...');
        try {
          const r = await fetch('/api/stems/download?model=' + encodeURIComponent(model));
          const j = await r.json().catch(() => ({}));
          if (r.ok && j.ok && j.started) {
            stEl.textContent = 'Mengunduh ' + (j.file || model) + ' di latar belakang...';
          } else if (r.ok && j.ok) {
            window.onStemDownloadProgress(model, 100, j.size_mb || 0, j.size_mb || 0, 'done', 'Berhasil terpasang: ' + (j.file || model) + ' (' + (j.size_mb || '?') + ' MB).');
          } else {
            if (wrap) wrap.style.display = 'none';
            stEl.textContent = 'Gagal unduh: ' + (j.error || ('HTTP ' + r.status));
            toast('Gagal mengunduh model');
          }
        } catch (e) {
          if (wrap) wrap.style.display = 'none';
          stEl.textContent = 'Koneksi gagal atau engine lokal offline (' + (e && e.message || 'error') + ').';
        }
      });

      card.querySelector('#btnDelStemModel')?.addEventListener('click', async () => {
        const model = selEl.value;
        try {
          const r = await fetch('/api/stems/delete?model=' + encodeURIComponent(model));
          const j = await r.json().catch(() => ({}));
          if (r.ok && j.ok) {
            toast(j.deleted ? 'Model dihapus — ruang penyimpanan kembali lega.' : 'Model memang belum terpasang.');
            refreshModelStatus();
          }
        } catch (_) {}
      });

      card.querySelector('#btnRunStemPro')?.addEventListener('click', () => {
        const t = window.player && window.player.currentTrack;
        if (!t || !t.id) return toast('Putar lagu terlebih dahulu.');
        applyStems();
        stEl.textContent = 'Mode Real-Time 5-Stem DSP AKTIF instan untuk "' + (t.title || 'Lagu') + '" — geser slider di bawah sekarang (0 ms tunggu)!';
        toast('5-Stem Real-Time DSP aktif instan!');
      });

      const sliders = {
        vocal: card.querySelector('#rngStemVocal'),
        piano: card.querySelector('#rngStemPiano'),
        guitar: card.querySelector('#rngStemGuitar'),
        bass: card.querySelector('#rngStemBass'),
        drum: card.querySelector('#rngStemDrum')
      };
      const labels = {
        vocal: card.querySelector('#lblStemVocal'),
        piano: card.querySelector('#lblStemPiano'),
        guitar: card.querySelector('#lblStemGuitar'),
        bass: card.querySelector('#lblStemBass'),
        drum: card.querySelector('#lblStemDrum')
      };
      const applyStems = () => {
        const v = Number(sliders.vocal.value) || 0;
        const p = Number(sliders.piano.value) || 0;
        const g = Number(sliders.guitar.value) || 0;
        const b = Number(sliders.bass.value) || 0;
        const d = Number(sliders.drum.value) || 0;
        labels.vocal.textContent = v + '%';
        labels.piano.textContent = p + '%';
        labels.guitar.textContent = g + '%';
        labels.bass.textContent = b + '%';
        labels.drum.textContent = d + '%';
        if (window.AndroidApp && typeof window.AndroidApp.setStemDsp5 === 'function') {
          try { window.AndroidApp.setStemDsp5(v, g, b, d, p); } catch (_) {}
        } else if (window.AndroidApp && typeof window.AndroidApp.setStemDsp === 'function') {
          try { window.AndroidApp.setStemDsp(v, g, b, d); } catch (_) {}
        }
      };
      Object.values(sliders).forEach(el => el.addEventListener('input', applyStems));
      card.querySelector('#btnStemPresetNoVocal')?.addEventListener('click', () => {
        sliders.vocal.value = 0; sliders.piano.value = 110; sliders.guitar.value = 115; sliders.bass.value = 105; sliders.drum.value = 105;
        applyStems(); toast('Preset No Vocal / Karaoke aktif');
      });
      card.querySelector('#btnStemPresetVocalOnly')?.addEventListener('click', () => {
        sliders.vocal.value = 125; sliders.piano.value = 15; sliders.guitar.value = 10; sliders.bass.value = 10; sliders.drum.value = 10;
        applyStems(); toast('Preset Vocal Only aktif');
      });
      card.querySelector('#btnStemPresetReset')?.addEventListener('click', () => {
        sliders.vocal.value = 100; sliders.piano.value = 100; sliders.guitar.value = 100; sliders.bass.value = 100; sliders.drum.value = 100;
        applyStems(); toast('Semua stem direset 100%');
      });
    }
  }

  // -------------------------------------------------------------------------
  // 11. LYRICS BACKGROUND MODES (6 MODES + BLUR + DIM + SWATCHES)
  // -------------------------------------------------------------------------
  function initLyricsBackgroundModes() {
    const overlay = document.getElementById('lyricsOverlay');
    if (!overlay || document.getElementById('lyricsBgLayer')) return;

    const BG_MODE_KEY = 'rushtune_lyrics_bg_mode';
    const BG_COLOR_KEY = 'rushtune_lyrics_bg_color';
    const BG_BLUR_KEY = 'rushtune_lyrics_bg_blur';
    const BG_DIM_KEY = 'rushtune_lyrics_bg_dim';
    const VALID_MODES = ['gradient', 'mesh', 'cover', 'vinyl', 'amoled', 'custom'];
    const SWATCHES = ['#0b0f17', '#071a12', '#1f0a14', '#081726', '#170d29', '#000000'];

    const layer = document.createElement('div');
    layer.id = 'lyricsBgLayer';
    layer.className = 'lyrics-bg-layer';
    layer.innerHTML =
      '<div class="lyrics-bg-gradient"></div>' +
      '<div class="lyrics-bg-mesh">' +
        '<span class="lbg-orb lbg-orb-1"></span>' +
        '<span class="lbg-orb lbg-orb-2"></span>' +
        '<span class="lbg-orb lbg-orb-3"></span>' +
      '</div>' +
      '<img id="lyricsBgCoverImg" class="lyrics-bg-cover-img" src="/icon-512.png" alt="">' +
      '<div class="lyrics-bg-scrim"></div>';
    overlay.insertBefore(layer, overlay.firstChild);

    function syncBgCover() {
      const img = document.getElementById('lyricsBgCoverImg');
      if (!img) return;
      const t = window.player && window.player.currentTrack;
      const hero = document.getElementById('lyricsHeroCover');
      const src = (t && (t.thumbnail || t.cover)) || (hero && hero.getAttribute('src')) || '/icon-512.png';
      if (img.getAttribute('src') !== src) img.setAttribute('src', src);
      const playing = !!(window.player && window.player.isPlaying);
      // RT LOOP GUARD: toggle hanya bila berubah (observer heroTitle ikut membaca class overlay)
      if (overlay.classList.contains('lbg-playing') !== playing) overlay.classList.toggle('lbg-playing', playing);
    }

    function applyBg(mode, color, blurPx, dimPct) {
      const rawM = String(mode || localStorage.getItem(BG_MODE_KEY) || 'mesh');
      const m = VALID_MODES.includes(rawM) ? rawM : 'gradient';
      const c = color || localStorage.getItem(BG_COLOR_KEY) || '#111827';
      const bVal = blurPx !== undefined && blurPx !== null ? Number(blurPx) : Number(localStorage.getItem(BG_BLUR_KEY) ?? 24);
      const blur = Math.max(0, Math.min(48, Number.isFinite(bVal) ? bVal : 24));
      const dVal = dimPct !== undefined && dimPct !== null ? Number(dimPct) : Number(localStorage.getItem(BG_DIM_KEY) ?? 58);
      const dim = Math.max(20, Math.min(90, Number.isFinite(dVal) ? dVal : 58));

      localStorage.setItem(BG_MODE_KEY, m);
      localStorage.setItem(BG_COLOR_KEY, c);
      localStorage.setItem(BG_BLUR_KEY, String(blur));
      localStorage.setItem(BG_DIM_KEY, String(dim));

      overlay.setAttribute('data-lyrics-bg', m);
      overlay.style.setProperty('--lyrics-custom-bg', c);
      overlay.style.setProperty('--lbg-blur', blur + 'px');
      overlay.style.setProperty('--lbg-scrim-alpha', (dim / 100).toFixed(2));
      if (m === 'cover' || m === 'vinyl') syncBgCover();

      document.querySelectorAll('[data-lbg-mode]').forEach(b => b.classList.toggle('is-active', b.getAttribute('data-lbg-mode') === m));
      document.querySelectorAll('.lbg-color-input').forEach(inp => { inp.value = c; });
      document.querySelectorAll('.lbg-swatch').forEach(sw => sw.classList.toggle('is-active', sw.getAttribute('data-color') === c.toLowerCase()));
      document.querySelectorAll('.lbg-blur-slider').forEach(s => { s.value = String(blur); });
      document.querySelectorAll('.lbg-blur-val').forEach(v => { v.textContent = blur + 'px'; });
      document.querySelectorAll('.lbg-dim-slider').forEach(s => { s.value = String(dim); });
      document.querySelectorAll('.lbg-dim-val').forEach(v => { v.textContent = dim + '%'; });
    }
    window.applyLyricsBgMode = applyBg;

    const heroTitle = document.getElementById('lyricsHeroTitle');
    if (heroTitle && typeof MutationObserver !== 'undefined') {
      new MutationObserver(syncBgCover).observe(heroTitle, { childList: true, characterData: true, subtree: true });
    }
    setInterval(() => {
      if (overlay.classList.contains('visible') && overlay.getAttribute('data-lyrics-bg') === 'vinyl') {
        // RT LOOP GUARD: hanya menulis class bila benar-benar berubah.
        const __p = !!(window.player && window.player.isPlaying);
        if (overlay.classList.contains('lbg-playing') !== __p) overlay.classList.toggle('lbg-playing', __p);
      }
    }, 1000);

    function buildControlBlock() {
      const curColor = esc(localStorage.getItem(BG_COLOR_KEY) || '#111827');
      const curBlur = Number(localStorage.getItem(BG_BLUR_KEY) ?? 24);
      const curDim = Number(localStorage.getItem(BG_DIM_KEY) ?? 58);
      const box = document.createElement('div');
      box.className = 'lbg-control-block';
      box.innerHTML =
        '<div class="lbg-label">Latar Belakang Lirik</div>' +
        '<div class="lbg-pill-row">' +
          '<button type="button" class="lbg-pill" data-lbg-mode="gradient">Gradien</button>' +
          '<button type="button" class="lbg-pill" data-lbg-mode="mesh">Aurora</button>' +
          '<button type="button" class="lbg-pill" data-lbg-mode="cover">Gambar</button>' +
          '<button type="button" class="lbg-pill" data-lbg-mode="vinyl">Vinyl</button>' +
          '<button type="button" class="lbg-pill" data-lbg-mode="amoled">AMOLED</button>' +
          '<button type="button" class="lbg-pill" data-lbg-mode="custom">Warna</button>' +
        '</div>' +
        '<label class="lbg-slider-row"><span>Blur</span><input type="range" class="lbg-blur-slider" min="0" max="48" value="' + curBlur + '"><em class="lbg-blur-val">' + curBlur + 'px</em></label>' +
        '<label class="lbg-slider-row"><span>Gelap</span><input type="range" class="lbg-dim-slider" min="20" max="90" value="' + curDim + '"><em class="lbg-dim-val">' + curDim + '%</em></label>' +
        '<div class="lbg-swatches">' +
          SWATCHES.map(col => '<button type="button" class="lbg-swatch" data-color="' + col + '" style="background:' + col + ';" title="' + col + '"></button>').join('') +
          '<input type="color" class="lbg-color-input" value="' + curColor + '" title="Pilih warna kustom">' +
        '</div>';
      box.querySelectorAll('[data-lbg-mode]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          applyBg(btn.getAttribute('data-lbg-mode'));
        });
      });
      box.querySelectorAll('.lbg-swatch').forEach(sw => {
        sw.addEventListener('click', (e) => {
          e.stopPropagation();
          applyBg('custom', sw.getAttribute('data-color'));
        });
      });
      box.querySelector('.lbg-color-input')?.addEventListener('input', (e) => {
        applyBg('custom', e.target.value);
      });
      box.querySelector('.lbg-blur-slider')?.addEventListener('input', (e) => {
        applyBg(null, null, Number(e.target.value), null);
      });
      box.querySelector('.lbg-dim-slider')?.addEventListener('input', (e) => {
        applyBg(null, null, null, Number(e.target.value));
      });
      return box;
    }

    const moreMenu = document.getElementById('stageMoreDropdownMenu');
    if (moreMenu && !moreMenu.querySelector('.lbg-control-block')) {
      moreMenu.prepend(buildControlBlock());
    }
    const subApp = document.getElementById('sub-appearance');
    if (subApp && !document.getElementById('cardLyricsBgAppearance')) {
      const card = document.createElement('div');
      card.id = 'cardLyricsBgAppearance';
      card.className = 'settings-section-card';
      card.innerHTML = '<div class="settings-section-title">Latar Belakang Lirik</div>';
      card.appendChild(buildControlBlock());
      subApp.appendChild(card);
    }

    applyBg(
      localStorage.getItem(BG_MODE_KEY) || 'mesh',
      localStorage.getItem(BG_COLOR_KEY) || '#111827',
      localStorage.getItem(BG_BLUR_KEY) ?? 24,
      localStorage.getItem(BG_DIM_KEY) ?? 58
    );
  }

  // -------------------------------------------------------------------------
  // 12. REAL CROSS-DEVICE PEERJS P2P ROOM PARTY (STUN/TURN + SUB-50ms SYNC)
  // -------------------------------------------------------------------------
  const PartyP2PBridge = {
    peer: null,
    hostConn: null,
    guests: new Map(), // peerId -> { conn, member }
    isHost: false,
    roomCode: '',
    clockOffset: 0,
    lastRttMs: 0,
    lastJitterMs: 0,
    lastDriftMs: 0,
    lastRouteLabel: '',
    lastBroadcastTrackId: '',
    rttSamples: [],
    lastSyncMsg: null,
    manualDelayMs: Math.max(-2000, Math.min(2000, Number(localStorage.getItem('rushtune_party_delay_ms') || 0) || 0)),
    pingTimer: null,
    hostSyncTimer: null,
    _pendingSeekTimer: null,
    _reconnectTimer: null,
    _reconnectAttempts: 0,
    _manualLeave: false,
    _lastMember: null,
    _loadingPromise: null,
    PREFIX: 'rushtune-party-v1-',
    ICE: {
      iceCandidatePoolSize: 4,
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun.cloudflare.com:3478' },
        { urls: 'stun:stun.relay.metered.ca:80' },
        {
          urls: 'turn:a.relay.metered.ca:80',
          username: 'openrelayproject',
          credential: 'openrelayproject'
        },
        {
          urls: 'turn:a.relay.metered.ca:443',
          username: 'openrelayproject',
          credential: 'openrelayproject'
        },
        {
          urls: 'turn:global.relay.metered.ca:80',
          username: 'openrelayproject',
          credential: 'openrelayproject'
        },
        {
          urls: 'turn:global.relay.metered.ca:443',
          username: 'openrelayproject',
          credential: 'openrelayproject'
        },
        {
          urls: 'turns:global.relay.metered.ca:443?transport=tcp',
          username: 'openrelayproject',
          credential: 'openrelayproject'
        }
      ]
    },
    setManualDelay(ms) {
      const val = Math.max(-2000, Math.min(2000, Math.round(Number(ms) || 0)));
      this.manualDelayMs = val;
      try { localStorage.setItem('rushtune_party_delay_ms', String(val)); } catch (_) {}
      const slider = document.getElementById('partyDelaySlider');
      const label = document.getElementById('partyDelayValue');
      if (slider) slider.value = String(val);
      if (label) label.textContent = (val > 0 ? '+' : '') + val + ' ms';
      if (!this.isHost && this.lastSyncMsg) {
        this.applyGuestSync(this.lastSyncMsg, true);
      }
      this.updateSyncBadge();
    },
    forceResync() {
      if (this.isHost) {
        this.broadcast();
        toast('Sinkronisasi dikirim ke semua tamu');
      } else if (this.hostConn && this.hostConn.open) {
        try { this.hostConn.send({ proto: 1, type: 'ping', t0: Date.now() }); } catch (_) {}
        if (this.lastSyncMsg) this.applyGuestSync(this.lastSyncMsg, true);
        toast('Menyinkronkan ulang ke Host...');
      }
    },
    updateSyncBadge() {
      const el = document.getElementById('partySyncStatus');
      if (!el) return;
      const d = Math.round(this.lastDriftMs || 0);
      const rtt = Math.round(this.lastRttMs || 0);
      const jit = Math.round(this.lastJitterMs || 0);
      const off = Math.round(this.manualDelayMs || 0);
      const absD = Math.abs(d);
      const color = absD <= 60 ? '#38de78' : (absD <= 300 ? '#fbbf24' : '#f87171');
      el.style.color = color;
      el.textContent = `●  Drift ${d > 0 ? '+' : ''}${d}ms · RTT ${rtt}ms · Jitter ${jit}ms · Offset ${off > 0 ? '+' : ''}${off}ms`;
    },
    async detectRouteType(conn) {
      try {
        const pc = conn && conn.peerConnection;
        if (!pc || typeof pc.getStats !== 'function') return;
        const stats = await pc.getStats();
        let activePair = null;
        stats.forEach((s) => {
          if (s.type === 'candidate-pair' && (s.nominated || s.selected) && s.state === 'succeeded') {
            activePair = s;
          }
        });
        if (!activePair) return;
        const local = stats.get(activePair.localCandidateId);
        const remote = stats.get(activePair.remoteCandidateId);
        const isRelay = (local && local.candidateType === 'relay') || (remote && remote.candidateType === 'relay');
        this.lastRouteLabel = isRelay ? 'Relayed P2P (TURN)' : 'Direct P2P (STUN/ICE)';
        this.setNetworkPill(this.lastRouteLabel + ' · Aktif', true);
      } catch (_) {}
    },
    injectDelayControl() {
      const card = document.getElementById('partyConnectedState');
      if (!card || document.getElementById('partyDelayControlBox')) return;
      const syncRow = card.querySelector('.party-sync-row');
      const box = document.createElement('div');
      box.id = 'partyDelayControlBox';
      box.style.cssText = 'margin:10px 0;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);';
      const valTxt = (this.manualDelayMs > 0 ? '+' : '') + this.manualDelayMs + ' ms';
      box.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;margin-bottom:6px;">' +
          '<span style="color:var(--text-muted);font-weight:600;">Pengatur Delay / Offset Audio</span>' +
          '<strong id="partyDelayValue" style="color:var(--md-sys-color-primary);font-variant-numeric:tabular-nums;">' + valTxt + '</strong>' +
        '</div>' +
        '<input type="range" id="partyDelaySlider" min="-2000" max="2000" step="25" value="' + this.manualDelayMs + '" style="width:100%;accent-color:var(--md-sys-color-primary,#1ed760);margin-bottom:8px;">' +
        '<div style="display:flex;gap:5px;flex-wrap:wrap;">' +
          '<button type="button" class="action-btn" data-pdelay-delta="-100" style="padding:4px 8px;font-size:11px;">-100ms</button>' +
          '<button type="button" class="action-btn" data-pdelay-delta="-25" style="padding:4px 8px;font-size:11px;">-25ms</button>' +
          '<button type="button" class="action-btn" id="btnPartyDelayReset" style="padding:4px 8px;font-size:11px;">0ms</button>' +
          '<button type="button" class="action-btn" data-pdelay-delta="25" style="padding:4px 8px;font-size:11px;">+25ms</button>' +
          '<button type="button" class="action-btn" data-pdelay-delta="100" style="padding:4px 8px;font-size:11px;">+100ms</button>' +
          '<button type="button" class="action-btn highlight" id="btnPartyForceResync" style="padding:4px 10px;font-size:11px;margin-left:auto;">Sinkron Sekarang</button>' +
        '</div>';
      if (syncRow && syncRow.parentNode) syncRow.parentNode.insertBefore(box, syncRow.nextSibling);
      else card.appendChild(box);
      box.querySelector('#partyDelaySlider')?.addEventListener('input', (e) => this.setManualDelay(e.target.value));
      box.querySelector('#btnPartyDelayReset')?.addEventListener('click', () => this.setManualDelay(0));
      box.querySelector('#btnPartyForceResync')?.addEventListener('click', () => this.forceResync());
      box.querySelectorAll('[data-pdelay-delta]').forEach(btn => {
        btn.addEventListener('click', () => this.setManualDelay(this.manualDelayMs + Number(btn.getAttribute('data-pdelay-delta'))));
      });
    },
    setNetworkPill(text, isOnline) {
      const pill = document.querySelector('#partyNetworkBox .network-mode-pill');
      if (!pill) return;
      pill.innerHTML = `<span class="network-status-dot ${isOnline ? 'online' : ''}"></span> ${esc(text)}`;
    },
    loadPeerJs() {
      if (typeof window.Peer === 'function') return Promise.resolve(true);
      if (this._loadingPromise) return this._loadingPromise;
      const loadUrl = (url) => new Promise((resolve) => {
        let done = false;
        const finish = (ok) => { if (!done) { done = true; clearTimeout(t); resolve(ok); } };
        const s = document.createElement('script');
        s.src = url;
        s.async = true;
        s.onload = () => finish(typeof window.Peer === 'function');
        s.onerror = () => finish(false);
        const t = setTimeout(() => finish(false), 6000);
        document.head.appendChild(s);
      });
      this._loadingPromise = loadUrl('core/peerjs.min.js')
        .then(ok => ok ? true : loadUrl('/core/peerjs.min.js'))
        .then(ok => ok ? true : loadUrl('https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js'))
        .then(ok => ok ? true : loadUrl('https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js'))
        .then(ok => ok ? true : loadUrl('https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.4/peerjs.min.js'))
        .then(ok => {
          if (!ok) this._loadingPromise = null;
          return ok;
        });
      return this._loadingPromise;
    },
    getDefaultDeviceLabel() {
      const ua = (navigator.userAgent || '');
      if (/Android/i.test(ua)) return 'Android HP';
      if (/iPhone|iPad|iPod/i.test(ua)) return 'iPhone / iPad';
      return 'PC Desktop';
    },
    leave(manual = true) {
      this._manualLeave = !!manual;
      if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = null; }
      if (this.hostSyncTimer) { clearInterval(this.hostSyncTimer); this.hostSyncTimer = null; }
      if (this._pendingSeekTimer) { clearInterval(this._pendingSeekTimer); this._pendingSeekTimer = null; }
      if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
      try { if (this.hostConn) this.hostConn.close(); } catch (_) {}
      this.hostConn = null;
      this.guests.forEach(({ conn }) => { try { conn.close(); } catch (_) {} });
      this.guests.clear();
      try { if (this.peer) this.peer.destroy(); } catch (_) {}
      this.peer = null;
      this.isHost = false;
      if (manual) {
        this.roomCode = '';
        this._reconnectAttempts = 0;
      }
      this.rttSamples = [];
      this.lastSyncMsg = null;
      this.lastDriftMs = 0;
      if (window.player && window.player.audio) {
        try { window.player.audio.playbackRate = 1.0; } catch (_) {}
      }
    },
    broadcastLock(locked) {
      if (!this.isHost || !this.guests.size) return;
      const pkt = { proto: 1, type: 'lock', locked: !!locked };
      this.guests.forEach(({ conn }) => {
        if (conn && conn.open) { try { conn.send(pkt); } catch (_) {} }
      });
    },
    sendQueueAdd(track) {
      if (!track || !track.id) return false;
      if (this.isHost) {
        this.broadcast();
        return true;
      }
      if (this.hostConn && this.hostConn.open) {
        try {
          this.hostConn.send({ proto: 1, type: 'queue', track });
          return true;
        } catch (_) {}
      }
      return false;
    },
    sendCoDjControl(track, isPlaying, currentTime) {
      if (this.isHost || !(this.hostConn && this.hostConn.open)) return false;
      const pc = window.partyController;
      if (pc && pc.locked) return false;
      try {
        this.hostConn.send({
          proto: 1,
          type: 'control',
          track: track || null,
          isPlaying: typeof isPlaying === 'boolean' ? isPlaying : undefined,
          currentTime: typeof currentTime === 'number' ? currentTime : undefined
        });
        return true;
      } catch (_) {
        return false;
      }
    },
    buildSnapshot(track, isPlaying, currentTime) {
      const pc = window.partyController;
      const members = [];
      if (pc) {
        members.push({ id: pc.memberId || 'host', name: pc.memberName || 'Host DJ', role: 'host', device: pc.memberDevice || 'Host' });
      }
      this.guests.forEach(({ member }) => { if (member) members.push(member); });
      return {
        proto: 1,
        type: 'sync',
        code: this.roomCode,
        hostName: (pc && pc.memberName) || 'Host DJ',
        track: track || (window.player && window.player.currentTrack) || null,
        isPlaying: typeof isPlaying === 'boolean' ? isPlaying : !!(window.player && window.player.isPlaying),
        currentTime: typeof currentTime === 'number' ? currentTime : ((window.player && window.player.audio && window.player.audio.currentTime) || 0),
        sentAt: Date.now(),
        members
      };
    },
    broadcast(track, isPlaying, currentTime) {
      if (!this.isHost || !this.guests.size) return;
      const pkt = this.buildSnapshot(track, isPlaying, currentTime);
      this.lastBroadcastTrackId = pkt.track && pkt.track.id ? String(pkt.track.id) : '';
      this.guests.forEach(({ conn }) => {
        if (conn && conn.open) {
          try { conn.send(pkt); } catch (_) {}
        }
      });
    },
    broadcastDelta() {
      if (!this.isHost || !this.guests.size) return;
      const curTrack = (window.player && window.player.currentTrack) || null;
      const tid = curTrack && curTrack.id ? String(curTrack.id) : '';
      if (tid !== this.lastBroadcastTrackId) {
        this.broadcast();
        return;
      }
      const pkt = {
        proto: 1,
        type: 'hb',
        tid,
        p: (window.player && window.player.audio && window.player.audio.currentTime) || 0,
        pl: !!(window.player && window.player.isPlaying),
        s: Date.now()
      };
      this.guests.forEach(({ conn }) => {
        if (conn && conn.open) {
          try { conn.send(pkt); } catch (_) {}
        }
      });
    },
    applyGuestSync(msg, forceHardSeek = false) {
      if (!msg || !window.player) return;
      this.lastSyncMsg = msg;
      window.partyController?.updateUI?.({
        code: this.roomCode,
        host_name: msg.hostName || 'Host DJ',
        members: msg.members || [],
        current_track: msg.track,
        is_playing: msg.isPlaying,
        current_time: msg.currentTime
      });
      if (!msg.track || !msg.track.id) return;
      const calcTarget = () => Math.max(
        0,
        (Number(msg.currentTime) || 0) +
        (msg.isPlaying ? Math.max(0, (Date.now() + this.clockOffset - (msg.sentAt || Date.now())) / 1000) : 0) +
        (this.manualDelayMs / 1000)
      );
      const cur = window.player.currentTrack;
      const same = cur && String(cur.id) === String(msg.track.id);
      const audio = window.player.audio;

      if (!same) {
        if (this._pendingSeekTimer) { clearInterval(this._pendingSeekTimer); this._pendingSeekTimer = null; }
        if (typeof window.handleTrackClick === 'function') window.handleTrackClick(msg.track, [msg.track], 0, true);
        else if (typeof window.player.playTrack === 'function') window.player.playTrack(msg.track, false);
        // Post-load seek watcher: eliminates 1-3s buffering start lag
        let tries = 0;
        this._pendingSeekTimer = setInterval(() => {
          tries++;
          const a = window.player && window.player.audio;
          if (!a || tries > 30) {
            clearInterval(this._pendingSeekTimer);
            this._pendingSeekTimer = null;
            return;
          }
          if (a.readyState >= 2 || !a.paused) {
            const liveTarget = calcTarget();
            try {
              if (Math.abs((a.currentTime || 0) - liveTarget) > 0.12) {
                a.currentTime = liveTarget;
              }
              a.playbackRate = 1.0;
            } catch (_) {}
            clearInterval(this._pendingSeekTimer);
            this._pendingSeekTimer = null;
          }
        }, 200);
        return;
      }

      if (msg.isPlaying && !window.player.isPlaying) { try { window.player.resume(); } catch (_) {} }
      else if (!msg.isPlaying && window.player.isPlaying) { try { window.player.pause(); } catch (_) {} }
      if (!audio) return;

      const target = calcTarget();
      const curPos = audio.currentTime || 0;
      const drift = target - curPos; // positive = guest behind host
      this.lastDriftMs = drift * 1000;

      // Adaptive lock band & hard-seek threshold based on measured network jitter
      const jitSec = Math.max(0, (this.lastJitterMs || 0) / 1000);
      const lockSec = Math.max(0.05, Math.min(0.14, 0.05 + jitSec * 0.35));
      const seekSec = Math.max(0.65, Math.min(1.4, 0.65 + jitSec));

      if (forceHardSeek || Math.abs(drift) > seekSec) {
        try {
          audio.currentTime = Math.max(0, target + (msg.isPlaying ? 0.05 : 0));
          audio.playbackRate = 1.0;
        } catch (_) {}
      } else if (Math.abs(drift) <= lockSec) {
        try { if (audio.playbackRate !== 1.0) audio.playbackRate = 1.0; } catch (_) {}
      } else {
        // Smooth phase lock via subtle playbackRate nudge (inaudible pitch shift)
        const rate = Math.max(0.94, Math.min(1.06, 1 + drift * 0.25));
        try { audio.playbackRate = rate; } catch (_) {}
      }
      this.updateSyncBadge();
    },
    async startHost(code) {
      const clean = String(code || '').trim().toUpperCase().slice(0, 4);
      if (!clean) return false;
      this.injectDelayControl();
      const ok = await this.loadPeerJs();
      if (!ok) {
        toast('PeerJS gagal dimuat — cek koneksi internet untuk P2P lintas jaringan.');
        return false;
      }
      this.leave(true);
      this._manualLeave = false;
      this.isHost = true;
      this.roomCode = clean;
      try {
        const peer = new window.Peer(this.PREFIX + clean, { config: this.ICE, debug: 0 });
        this.peer = peer;
        peer.on('open', () => {
          this.setNetworkPill('Online P2P Lintas Jaringan (Host Aktif)', true);
          toast('P2P Room aktif! Kode: ' + clean);
          window.partyController?.log?.('p2p', 'Host P2P siap: ' + this.PREFIX + clean);
        });
        peer.on('disconnected', () => {
          if (!this._manualLeave && this.peer && !this.peer.destroyed) {
            try { this.peer.reconnect(); } catch (_) {}
          }
        });
        peer.on('connection', (conn) => {
          conn.on('data', (msg) => {
            if (!msg || typeof msg !== 'object') return;
            if (msg.type === 'hello') {
              this.guests.set(conn.peer, { conn, member: msg.member || { id: conn.peer, name: 'Teman', role: 'speaker', device: 'Guest' } });
              toast((msg.member && msg.member.name ? msg.member.name : 'Teman') + ' bergabung via P2P!');
              const snap = this.buildSnapshot();
              try { conn.send(snap); } catch (_) {}
              if (window.partyController && typeof window.partyController.locked === 'boolean') {
                try { conn.send({ proto: 1, type: 'lock', locked: window.partyController.locked }); } catch (_) {}
              }
              window.partyController?.updateUI?.({ code: clean, host_name: snap.hostName, members: snap.members, current_track: snap.track, is_playing: snap.isPlaying, current_time: snap.currentTime });
              if (!this.hostSyncTimer) {
                this.hostSyncTimer = setInterval(() => {
                  if (this.isHost && this.guests.size > 0) this.broadcastDelta();
                }, 1500);
              }
              setTimeout(() => this.detectRouteType(conn), 1200);
            } else if (msg.type === 'ping') {
              try { conn.send({ proto: 1, type: 'pong', t0: msg.t0, serverTime: Date.now() }); } catch (_) {}
            } else if (msg.type === 'queue' && msg.track && msg.track.id) {
              if (window.player && typeof window.player.addToQueue === 'function') {
                try { window.player.addToQueue(msg.track); } catch (_) {}
              }
              toast(`Antrean P2P: "${msg.track.title || 'Lagu'}" ditambahkan`);
              this.broadcast();
            } else if (msg.type === 'control') {
              const pc = window.partyController;
              if (pc && pc.locked) return;
              if (msg.track && typeof window.handleTrackClick === 'function') {
                window.handleTrackClick(msg.track, [msg.track], 0, true);
              } else if (window.player) {
                if (typeof msg.isPlaying === 'boolean') {
                  try { msg.isPlaying ? window.player.resume() : window.player.pause(); } catch (_) {}
                }
                if (typeof msg.currentTime === 'number' && window.player.audio) {
                  try { window.player.audio.currentTime = Math.max(0, msg.currentTime); } catch (_) {}
                }
              }
              this.broadcast();
            }
          });
          const drop = () => {
            this.guests.delete(conn.peer);
            if (this.guests.size === 0 && this.hostSyncTimer) {
              clearInterval(this.hostSyncTimer);
              this.hostSyncTimer = null;
            }
            const snap = this.buildSnapshot();
            window.partyController?.updateUI?.({ code: clean, host_name: snap.hostName, members: snap.members, current_track: snap.track, is_playing: snap.isPlaying, current_time: snap.currentTime });
          };
          conn.on('close', drop);
          conn.on('error', drop);
        });
        peer.on('error', (err) => {
          const et = (err && err.type) || 'unknown';
          this.setNetworkPill('Host P2P gagal (' + et + ')', false);
          toast('Host P2P error: ' + et);
          window.partyController?.log?.('p2p', 'Host error: ' + et);
        });
        return true;
      } catch (_) {
        return false;
      }
    },
    async joinHost(code, member) {
      const clean = String(code || '').trim().toUpperCase().slice(0, 4);
      if (!clean) return false;
      this.injectDelayControl();
      const ok = await this.loadPeerJs();
      if (!ok) {
        toast('PeerJS gagal dimuat — cek koneksi internet.');
        return false;
      }
      this.leave(false);
      this._manualLeave = false;
      this._lastMember = member || null;
      this.isHost = false;
      this.roomCode = clean;
      try {
        const peer = new window.Peer({ config: this.ICE, debug: 0 });
        this.peer = peer;
        peer.on('disconnected', () => {
          if (!this._manualLeave && this.peer && !this.peer.destroyed) {
            try { this.peer.reconnect(); } catch (_) {}
          }
        });
        peer.on('open', () => {
          const conn = peer.connect(this.PREFIX + clean, { reliable: true });
          this.hostConn = conn;
          conn.on('open', () => {
            this._reconnectAttempts = 0;
            try { window.partyController?.stopPolling?.(); } catch (_) {}
            this.setNetworkPill('Online P2P Lintas Jaringan (Aktif)', true);
            toast('Terhubung P2P ke Room ' + clean + '!');
            try { conn.send({ proto: 1, type: 'hello', member: Object.assign({ appVersion: '0.4.4.4' }, member || {}) }); } catch (_) {}
            // Burst 5 NTP pings to lock minimum-RTT offset immediately
            for (let i = 0; i < 5; i++) {
              setTimeout(() => {
                if (conn.open) { try { conn.send({ proto: 1, type: 'ping', t0: Date.now() }); } catch (_) {} }
              }, i * 200);
            }
            this.pingTimer = setInterval(() => {
              if (conn.open) { try { conn.send({ proto: 1, type: 'ping', t0: Date.now() }); } catch (_) {} }
            }, 4000);
            setTimeout(() => this.detectRouteType(conn), 1200);
          });
          conn.on('data', (msg) => {
            if (!msg || typeof msg !== 'object') return;
            if (msg.type === 'pong' && typeof msg.t0 === 'number' && typeof msg.serverTime === 'number') {
              const t1 = Date.now();
              const rtt = Math.max(0, t1 - msg.t0);
              const offset = msg.serverTime - (msg.t0 + t1) / 2;
              this.rttSamples.push({ rtt, offset });
              if (this.rttSamples.length > 8) this.rttSamples.shift();
              const best = this.rttSamples.reduce((a, b) => (a.rtt <= b.rtt ? a : b));
              const maxRtt = this.rttSamples.reduce((m, x) => Math.max(m, x.rtt), best.rtt);
              this.lastRttMs = best.rtt;
              this.lastJitterMs = Math.max(0, maxRtt - best.rtt);
              this.clockOffset = best.offset;
              if (window.partyController) {
                window.partyController.clockRttMs = best.rtt;
                window.partyController.clockOffsetMs = best.offset;
                window.partyController.clockSynced = true;
              }
              this.updateSyncBadge();
            } else if (msg.type === 'hb' && this.lastSyncMsg) {
              const curTid = this.lastSyncMsg.track && this.lastSyncMsg.track.id ? String(this.lastSyncMsg.track.id) : '';
              if (msg.tid && msg.tid === curTid) {
                this.lastSyncMsg.currentTime = Number(msg.p) || 0;
                this.lastSyncMsg.isPlaying = !!msg.pl;
                this.lastSyncMsg.sentAt = Number(msg.s) || Date.now();
                this.applyGuestSync(this.lastSyncMsg, false);
              }
            } else if (msg.type === 'lock') {
              if (window.partyController) {
                window.partyController.locked = !!msg.locked;
                window.partyController.updateUI?.();
                toast(msg.locked ? 'Host mengunci kontrol room' : 'Host membuka kunci kontrol room');
              }
            } else if (msg.type === 'sync') {
              this.applyGuestSync(msg, false);
            }
          });
          const tryReconnect = () => {
            if (this._manualLeave || !this.roomCode) return;
            if (this._reconnectAttempts >= 3) {
              this.setNetworkPill('Koneksi P2P terputus', false);
              toast('Koneksi P2P ke Host terputus.');
              return;
            }
            this._reconnectAttempts++;
            const delayMs = this._reconnectAttempts * 2000;
            this.setNetworkPill(`Menyambung ulang P2P (${this._reconnectAttempts}/3)...`, false);
            if (this._reconnectTimer) clearTimeout(this._reconnectTimer);
            this._reconnectTimer = setTimeout(() => {
              if (!this._manualLeave && this.roomCode) this.joinHost(this.roomCode, this._lastMember);
            }, delayMs);
          };
          conn.on('close', tryReconnect);
          conn.on('error', tryReconnect);
        });
        peer.on('error', (err) => {
          const et = (err && err.type) || 'offline';
          if (et === 'peer-unavailable' && !this._manualLeave && this._reconnectAttempts < 3) {
            this._reconnectAttempts++;
            const delayMs = this._reconnectAttempts * 2000;
            this.setNetworkPill(`Mencari Host ${clean} (${this._reconnectAttempts}/3)...`, false);
            if (this._reconnectTimer) clearTimeout(this._reconnectTimer);
            this._reconnectTimer = setTimeout(() => {
              if (!this._manualLeave && this.roomCode) this.joinHost(this.roomCode, this._lastMember);
            }, delayMs);
            return;
          }
          const msg = et === 'peer-unavailable'
            ? `Host ${clean} belum aktif di P2P`
            : `P2P error (${et})`;
          this.setNetworkPill(msg, false);
          toast(`P2P Room ${clean}: ${msg}.`);
        });
        return true;
      } catch (_) {
        return false;
      }
    }
  };
  window.PartyP2PBridge = PartyP2PBridge;

  function initPartyP2PHook() {
    const pc = window.partyController;
    if (!pc || pc._p2pHooked) return;
    pc._p2pHooked = true;
    const origCreate = pc.createRoom.bind(pc);
    const origJoin = pc.joinRoom.bind(pc);
    const origBcast = typeof pc.broadcastPlayback === 'function' ? pc.broadcastPlayback.bind(pc) : null;
    const origQueue = typeof pc.addToRoomQueue === 'function' ? pc.addToRoomQueue.bind(pc) : null;
    const origLock = typeof pc.toggleLock === 'function' ? pc.toggleLock.bind(pc) : null;
    const origLeave = typeof pc.leaveRoom === 'function' ? pc.leaveRoom.bind(pc) : null;

    pc.createRoom = async (...args) => {
      const r = await origCreate(...args);
      if (pc.roomCode) PartyP2PBridge.startHost(pc.roomCode);
      return r;
    };
    pc.joinRoom = async (code, name, role, device, ...rest) => {
      const r = await origJoin(code, name, role, device, ...rest);
      const clean = (pc.roomCode || code || '').trim().toUpperCase().slice(0, 4);
      const devLabel = device || PartyP2PBridge.getDefaultDeviceLabel();
      if (clean) PartyP2PBridge.joinHost(clean, { id: pc.memberId || ('g_' + Date.now()), name: name || 'Teman', role: role || 'speaker', device: devLabel });
      return r;
    };
    if (pc.roomCode && pc.role === 'host' && !PartyP2PBridge.peer) {
      PartyP2PBridge.startHost(pc.roomCode);
    }
    if (origBcast) {
      pc.broadcastPlayback = (...args) => {
        if (PartyP2PBridge.isHost) PartyP2PBridge.broadcast(args[0], args[1], args[2]);
        else if (pc.role === 'codj' && !pc.locked) PartyP2PBridge.sendCoDjControl(args[0], args[1], args[2]);
        return origBcast(...args);
      };
    }
    if (origQueue) {
      pc.addToRoomQueue = async (track, ...rest) => {
        PartyP2PBridge.sendQueueAdd(track);
        return origQueue(track, ...rest);
      };
    }
    if (origLock) {
      pc.toggleLock = async (...args) => {
        const r = await origLock(...args);
        PartyP2PBridge.broadcastLock(pc.locked);
        return r;
      };
    }
    if (origLeave) {
      pc.leaveRoom = (...args) => {
        PartyP2PBridge.leave(true);
        return origLeave(...args);
      };
    }

    // Auto-join via ?room=XXXX share URL
    try {
      const roomParam = (new URLSearchParams(location.search).get('room') || '').trim().toUpperCase().slice(0, 4);
      if (roomParam && roomParam.length === 4 && !pc.roomCode) {
        setTimeout(() => {
          document.getElementById('btnOpenParty')?.click();
          pc.joinRoom(roomParam, 'Tamu', 'speaker', 'Web');
        }, 800);
      }
    } catch (_) {}
  }

  async function applySetupPrefsOnce() {
    if (window.AndroidApp) return;
    try {
      if (localStorage.getItem('rushtune_setup_applied') === '0.4.4') return;
      const r = await fetch('/setup-prefs.json', { cache: 'no-store' });
      if (!r.ok) {
        // File prefs installer tidak ada (404): tandai selesai agar tidak
        // fetch+404 di console pada setiap startup.
        try { localStorage.setItem('rushtune_setup_applied', '0.4.4'); } catch (_) {}
        return;
      }
      const p = await r.json();
      if (p && p.lang) {
        localStorage.setItem('rushtify_ui_lang', p.lang);
        localStorage.setItem('rushtune_ui_lang', p.lang);
      }
      if (window.player && window.player.settings) {
        if (p && p.lang) window.player.settings.uiLanguage = p.lang;
        if (p && p.country) window.player.settings.contentCountry = p.country;
        if (typeof window.player.saveSettings === 'function') window.player.saveSettings();
      }
      if (p && p.lang && typeof window.applyAppLanguage === 'function') {
        window.applyAppLanguage(p.lang);
      }
      localStorage.setItem('rushtune_setup_applied', '0.4.4');
    } catch (_) {}
  }

  function initPreferredStartUiCard() {
    const subApp = document.getElementById('sub-appearance');
    if (!subApp || document.getElementById('cardPreferredStartUi')) return;
    const card = document.createElement('div');
    card.id = 'cardPreferredStartUi';
    card.className = 'settings-section-card';
    const cur = (window.AndroidApp && typeof window.AndroidApp.getPreferredStartUi === 'function')
      ? (window.AndroidApp.getPreferredStartUi() || 'full')
      : (localStorage.getItem('rushtune_preferred_start_ui') || 'full');
    card.innerHTML =
      '<div class="settings-section-title">UI Utama (Tampilan Awal saat Dibuka)</div>' +
      '<p style="font-size:12px;color:var(--text-secondary);margin:0 0 10px;">Pilih tampilan yang langsung dibuka saat RushTune dijalankan.</p>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
        '<button type="button" class="action-btn' + (cur !== 'lite' ? ' highlight' : '') + '" data-start-ui="full">UI Lengkap</button>' +
        '<button type="button" class="action-btn' + (cur === 'lite' ? ' highlight' : '') + '" data-start-ui="lite">Mode Sederhana</button>' +
      '</div>';
    const hdrStartUi = subApp.querySelector('.m3-subpage-header');
    if (hdrStartUi) hdrStartUi.after(card); else subApp.prepend(card);
    card.querySelectorAll('[data-start-ui]').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-start-ui') || 'full';
        localStorage.setItem('rushtune_preferred_start_ui', mode);
        card.querySelectorAll('[data-start-ui]').forEach(b => b.classList.toggle('highlight', b.getAttribute('data-start-ui') === mode));
        if (window.AndroidApp && typeof window.AndroidApp.setPreferredStartUi === 'function') {
          try { window.AndroidApp.setPreferredStartUi(mode); } catch (_) {}
        }
        toast(mode === 'lite' ? 'Tampilan awal diset ke Mode Sederhana' : 'Tampilan awal diset ke UI Lengkap');
      });
    });
  }

  function initGoogleCastController() {
    let castConnected = false;
    let castDeviceName = '';
    let lastCastTrackId = '';

    function syncCastUi() {
      const btn = document.getElementById('btnDockCast');
      const nav = document.getElementById('navSidebarCast');
      if (btn) {
        btn.classList.toggle('active', castConnected);
        btn.style.color = castConnected ? 'var(--md-sys-color-primary, #1ed760)' : '';
        btn.title = castConnected ? `Google Cast: ${castDeviceName}` : 'Google Cast / Kirim ke TV';
      }
      if (nav) {
        nav.style.color = castConnected ? 'var(--md-sys-color-primary, #1ed760)' : '';
      }
    }

    async function resolveCastUrl(track) {
      if (!track) return '';
      if (track.file_name) return `/downloads/${encodeURIComponent(track.file_name)}`;
      const dl = window.player && window.player.downloadedMap && window.player.downloadedMap.get(track.id);
      if (dl) return `/downloads/${encodeURIComponent(dl)}`;
      const cached = window.player && window.player.resolvedCache && window.player.resolvedCache.get(track.id);
      if (cached && cached.streamUrl) return cached.streamUrl;
      return `/api/proxy-audio?id=${encodeURIComponent(track.id || '')}&title=${encodeURIComponent(track.title || '')}&artist=${encodeURIComponent(track.artist || '')}`;
    }

    async function castCurrentTrack() {
      const track = window.player && window.player.currentTrack;
      if (!track || !track.id) return false;
      if (!(window.AndroidApp && typeof window.AndroidApp.castTrack === 'function')) return false;
      const url = await resolveCastUrl(track);
      try {
        window.AndroidApp.castTrack(track.title || 'RushTune', track.artist || '', url, track.thumbnail || '');
        lastCastTrackId = String(track.id);
        return true;
      } catch (_) {
        return false;
      }
    }

    async function openCast() {
      if (window.AndroidApp && typeof window.AndroidApp.openCastDialog === 'function') {
        try { window.AndroidApp.openCastDialog(); return; } catch (_) {}
      }
      // Desktop fallback: open Room Party TV/Layar Lirik mode with LAN URL
      try {
        const res = await fetch('/api/party/network-info');
        const info = res.ok ? await res.json() : null;
        const lanUrl = (info && info.url) || '';
        if (lanUrl && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(lanUrl).catch(() => {});
        }
        toast(lanUrl ? `Buka di TV/Wi-Fi sama: ${lanUrl} (disalin)` : 'Membuka mode TV / Layar Lirik Room Party');
      } catch (_) {
        toast('Membuka mode TV / Layar Lirik Room Party');
      }
      document.getElementById('btnOpenParty')?.click();
    }

    window.RushTuneCast = {
      open: openCast,
      castCurrentTrack,
      isConnected: () => castConnected
    };

    window.onAndroidCastStateChanged = (connected, deviceName) => {
      castConnected = !!connected;
      castDeviceName = String(deviceName || '');
      syncCastUi();
      if (castConnected) {
        toast(`Terhubung ke Google Cast: ${castDeviceName || 'Chromecast'}`);
        castCurrentTrack();
        try { if (window.player && window.player.isPlaying) window.player.pause(); } catch (_) {}
      } else {
        lastCastTrackId = '';
        toast('Google Cast terputus');
      }
    };

    // Inject compact Cast icon button in bottom player dock
    const dockRight = document.querySelector('.dock-right, .player-dock-right, .dock-actions');
    if (dockRight && !document.getElementById('btnDockCast')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'btnDockCast';
      btn.className = 'icon-btn';
      btn.title = 'Google Cast / Kirim ke TV';
      btn.setAttribute('aria-label', 'Google Cast');
      btn.innerHTML = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 16.1A5 5 0 0 1 5.9 20M2 12.05A9 9 0 0 1 9.95 20M2 8V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6"/><line x1="2" y1="20" x2="2.01" y2="20"/></svg>';
      btn.addEventListener('click', (e) => { e.stopPropagation(); openCast(); });
      dockRight.insertBefore(btn, dockRight.firstChild);
    }

    // Re-cast automatically when track changes while connected
    setInterval(() => {
      if (!castConnected) return;
      const cur = window.player && window.player.currentTrack;
      if (cur && cur.id && String(cur.id) !== lastCastTrackId) {
        castCurrentTrack();
      }
    }, 1200);

    // Sync initial state on Android
    if (window.AndroidApp && typeof window.AndroidApp.isChromecastConnected === 'function') {
      try {
        if (window.AndroidApp.isChromecastConnected()) {
          castConnected = true;
          castDeviceName = window.AndroidApp.getCastDeviceName ? (window.AndroidApp.getCastDeviceName() || 'Chromecast') : 'Chromecast';
          syncCastUi();
        }
      } catch (_) {}
    }
  }

  function boot() {
    applySetupPrefsOnce();
    initGlobalLocaleCatalog();
    initPreferredStartUiCard();
    initNowPlayingUnifiedTabs();
    initLyricsBackgroundModes();
    initPartyP2PHook();
    initGoogleCastController();
    initAiBitrateAndStemProCards();
    initSwipeToQueue();
    initLibraryEnhancer();
    initHomeDiscoveryPills();
    initSearchDiscoveryHub();
    initLyricsPriorityCard();
    initSleepScheduleCard();
    initExportAndChangelogCard();
    initHistoryTimeline();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(boot, 350));
  else setTimeout(boot, 350);
})();
