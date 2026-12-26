

    import { Icons } from './icons.js';

    import { FluidBackground } from './fluid-background.js';

    import { AmllLyricsEngine } from './amll-lyrics.js';

    import { PlayerCore } from './player-core.js';

    import { renderChordSVG, transposeChord, CHORD_DATABASE } from './chords-engine.js';

    import { InstrumentStudio } from './instrument-studio.js';

    import { PipLyricsManager } from './pip-lyrics.js';

    // 0. Universal Clean SVG Icons proxy & safe rendering
    const icons = new Proxy(Icons, {
      get: (target, prop) => {
        if (typeof target[prop] === 'function') {
          return target[prop](14);
        }
        return '';
      }
    });
    window.icons = icons;
    window.Icons = Icons;

    function setHtml(id, html) {
      const el = document.getElementById(id);
      if (el) el.innerHTML = html;
    }

    setHtml('icon-nav-home', Icons.home(16));
    setHtml('icon-nav-search', Icons.search(16));
    setHtml('icon-nav-charts', Icons.charts(16));
    setHtml('icon-nav-radio', Icons.radio(16));
    setHtml('icon-nav-downloads', Icons.downloads(16));
    setHtml('icon-nav-favorites', Icons.heart(16));
    setHtml('icon-nav-history', Icons.history(16));
    setHtml('btnNewPlaylist', Icons.plus(14));
    setHtml('btnToggleSidebar', Icons.menu(15));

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

    setHtml('icon-lyrics-queue', Icons.queue(14));

    const btnLySet = document.getElementById('btnLyricsSettings');

    if (btnLySet) {

      const icon = btnLySet.querySelector('#icon-lyrics-settings');

      if (icon) icon.innerHTML = Icons.settings(14);

    }

    setHtml('btnCloseLyrics', Icons.x(15));

    setHtml('icon-toolbar-party', Icons.party(14));

    setHtml('icon-party-modal-title', Icons.party(16));

    setHtml('icon-close-party', Icons.x(14));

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

    setHtml('btnDockLyrics', Icons.lyrics(15));
    setHtml('btnDockDsp', Icons.lightning(15));
    setHtml('btnDockMute', Icons.volume(15));
    setHtml('btnDockMore', Icons.dotsVertical(16));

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

    // Simpan lirik koreksi manual ke localStorage + SQLite server. Hasil
    // tap-to-sync / pilih versi tidak hilang saat cache browser dibersihkan dan
    // tetap dipakai ketika lagu yang sama diputar dari perangkat lain (party).
    function persistCustomLyrics(track, doc) {
      if (!doc) return;
      const trackId = track && track.id ? String(track.id) : '';
      if (!trackId) return;
      try {
        localStorage.setItem('aster_manual_lyrics_' + trackId, JSON.stringify(doc));
      } catch (_) { /* localStorage penuh / private mode */ }
      try {
        fetch('/api/lyrics/custom?id=' + encodeURIComponent(trackId), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(doc)
        }).catch(() => {});
      } catch (_) { /* server offline */ }
    }

    window.showToast = showToast;

    // ===== METROLIST MULTI-SOURCE LYRICS & EDITOR ENGINE =====
    const LYRIC_SOURCE_ENABLED_KEY = 'aster_lyrics_sources_enabled';
    const LYRIC_SOURCE_PREF_KEY = 'rushtify_lyrics_source_pref';
    let lyricsProviderCatalog = [];
    let lyricsSourceCandidates = [];
    let lyricsEditorSnapshot = null;
    let lyricsEditorTapMode = false;

    function lyricsEscapeHtml(value) {
      return String(value == null ? '' : value)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function lyricsTimingMeta(doc) {
      const timing = String((doc && doc.timing) || '').toLowerCase();
      if (timing === 'word' || (doc && doc.is_word_synced)) return { key: 'word', label: 'Word' };
      if (timing === 'line' || (doc && doc.synced)) return { key: 'line', label: 'Line' };
      return { key: 'plain', label: 'Teks' };
    }

    function lyricsProviderLabel(doc) {
      if (!doc) return 'Otomatis';
      const id = String(doc.provider_id || '').toLowerCase();
      if (id === 'manual') return 'Editor Lokal';
      if (id) {
        const found = lyricsProviderCatalog.find(p => String(p.id).toLowerCase() === id);
        if (found) return found.name;
      }
      return doc.provider || 'Otomatis';
    }

    function lyricsGetEnabledProviders() {
      try {
        const raw = localStorage.getItem(LYRIC_SOURCE_ENABLED_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) return parsed.map(String);
      } catch (e) {}
      return null;
    }

    function lyricsSetEnabledProviders(ids) {
      try {
        if (!ids || !ids.length) localStorage.removeItem(LYRIC_SOURCE_ENABLED_KEY);
        else localStorage.setItem(LYRIC_SOURCE_ENABLED_KEY, JSON.stringify(ids));
      } catch (e) {}
    }

    function lyricsGetPreferredSource() {
      try { return localStorage.getItem(LYRIC_SOURCE_PREF_KEY) || 'auto'; } catch (e) { return 'auto'; }
    }

    function lyricsSetPreferredSource(id) {
      try {
        if (!id || id === 'auto') localStorage.removeItem(LYRIC_SOURCE_PREF_KEY);
        else localStorage.setItem(LYRIC_SOURCE_PREF_KEY, String(id));
      } catch (e) {}
    }

    function lyricsGetTrackProvider(track) {
      if (!track || !track.id) return '';
      try {
        const saved = JSON.parse(localStorage.getItem('aster_lyrics_source_' + track.id) || 'null');
        return saved && saved.provider_id ? String(saved.provider_id) : '';
      } catch (e) { return ''; }
    }

    function lyricsRememberTrackProvider(track, providerId) {
      if (!track || !track.id) return;
      try {
        if (!providerId || providerId === 'auto') localStorage.removeItem('aster_lyrics_source_' + track.id);
        else localStorage.setItem('aster_lyrics_source_' + track.id, JSON.stringify({ provider_id: providerId }));
      } catch (e) {}
    }

    function lyricsSourceQuerySuffix(track) {
      const parts = [];
      const perTrack = lyricsGetTrackProvider(track);
      const pref = lyricsGetPreferredSource();
      const provider = perTrack || (pref !== 'auto' ? pref : '');
      if (provider) parts.push('provider=' + encodeURIComponent(provider));
      const enabled = lyricsGetEnabledProviders();
      if (enabled && enabled.length) parts.push('providers=' + encodeURIComponent(enabled.join(',')));
      return parts.length ? '&' + parts.join('&') : '';
    }

    async function lyricsLoadProviderCatalog(force) {
      if (!force && lyricsProviderCatalog.length) return lyricsProviderCatalog;
      try {
        const res = await fetch('/api/lyrics/providers');
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data) ? data : (data.providers || []);
          if (Array.isArray(list) && list.length) {
            lyricsProviderCatalog = list;
            lyricsRenderProviderControls();
          }
        }
      } catch (e) {}
      return lyricsProviderCatalog;
    }

    function lyricsRenderProviderControls() {
      const select = document.getElementById('selectLyricsPreferredSource');
      if (select) {
        const current = select.value || lyricsGetPreferredSource();
        let html = '<option value="auto">Otomatis (Kualitas Terbaik)</option>';
        lyricsProviderCatalog.forEach(p => {
          html += '<option value="' + lyricsEscapeHtml(p.id) + '">' + lyricsEscapeHtml(p.name) + '</option>';
        });
        select.innerHTML = html;
        select.value = current === 'auto' || lyricsProviderCatalog.some(p => String(p.id) === current) ? current : 'auto';
        const subtitle = document.getElementById('lyricsSourceSheetSubtitle');
        if (subtitle) subtitle.textContent = lyricsProviderCatalog.map(p => p.name).join(' · ');
      }
      const catalogEl = document.getElementById('lyricsProviderCatalog');
      if (catalogEl) {
        const enabled = lyricsGetEnabledProviders();
        catalogEl.innerHTML = lyricsProviderCatalog.map(p => {
          const active = !enabled || enabled.indexOf(p.id) !== -1;
          return '<button type="button" class="provider-toggle-chip' + (active ? ' active' : '') + '" data-provider="' + lyricsEscapeHtml(p.id) + '" title="' + lyricsEscapeHtml(p.description || '') + '">' +
            '<span class="provider-dot"></span>' + lyricsEscapeHtml(p.name) + '</button>';
        }).join('');
        catalogEl.querySelectorAll('.provider-toggle-chip').forEach(chip => {
          chip.addEventListener('click', () => {
            const id = chip.dataset.provider;
            let enabledIds = lyricsGetEnabledProviders() || lyricsProviderCatalog.map(p => p.id);
            if (enabledIds.indexOf(id) !== -1) {
              if (enabledIds.length <= 1) { showToast('Minimal satu sumber lirik harus aktif'); return; }
              enabledIds = enabledIds.filter(x => x !== id);
            } else {
              enabledIds.push(id);
            }
            lyricsSetEnabledProviders(enabledIds);
            lyricsRenderProviderControls();
            lyricsRefreshSourceCandidates(true);
          });
        });
      }
    }

    function lyricsUpdateSourceUI(doc) {
      doc = doc || currentLyricsDoc || null;
      const info = lyricsTimingMeta(doc);
      const label = lyricsProviderLabel(doc);
      const pill = document.getElementById('lyricsSourcePill');
      if (pill) {
        pill.classList.toggle('is-word', info.key === 'word');
        pill.classList.toggle('is-unsynced', info.key === 'plain');
      }
      const setText = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
      setText('lyricsSourcePillLabel', 'Sumber: ' + label);
      setText('labelLyricsSourceQuick', label === 'Otomatis' ? 'Sumber' : label);
      setText('labelMenuLyricsSource', 'Sumber Lirik: ' + label);
      const timing = document.getElementById('lyricsSourcePillTiming');
      if (timing) {
        timing.textContent = info.label;
        timing.classList.remove('timing-word', 'timing-line', 'timing-plain');
        timing.classList.add('timing-' + info.key);
        timing.classList.toggle('hidden', !doc);
      }
      const curName = document.getElementById('lyricsSourceCurrentName');
      const chips = document.getElementById('lyricsSourceCurrentChips');
      if (curName) curName.textContent = doc ? label : 'Belum ada lirik';
      if (chips) {
        if (!doc) {
          chips.innerHTML = '';
        } else {
          const count = Array.isArray(doc.lines) ? doc.lines.length : 0;
          const hasRoman = !!doc.has_romanization || (Array.isArray(doc.lines) && doc.lines.some(l => (l.roman_text || '').trim()));
          chips.innerHTML =
            '<span class="source-badge ' + lyricsEscapeHtml(doc.provider_id || '') + '">' + lyricsEscapeHtml(label) + '</span>' +
            '<span class="source-timing-chip timing-' + info.key + '">' + info.label + '</span>' +
            (doc.has_translation ? '<span class="source-badge">Terjemahan</span>' : '') +
            (hasRoman ? '<span class="source-badge">Romanisasi</span>' : '') +
            '<span class="source-badge">' + count + ' baris</span>';
        }
      }
      const editorSubtitle = document.getElementById('lyricsEditorSubtitle');
      if (editorSubtitle) {
        editorSubtitle.textContent = doc
          ? ((player.currentTrack && player.currentTrack.title) || doc.title || '') + ' · ' + label + ' · ' + info.label
          : 'Tap-to-sync, kalibrasi offset, impor & ekspor LRC';
      }
      document.querySelectorAll('.lyrics-source-card').forEach(card => {
        const providerId = String(card.dataset.provider || '').toLowerCase();
        const cardTitle = String(card.dataset.title || '').toLowerCase();
        const active = !!doc && providerId && providerId === String(doc.provider_id || '').toLowerCase()
          && (!cardTitle || !doc.title || cardTitle === String(doc.title || '').toLowerCase());
        card.classList.toggle('is-active', active);
        const btn = card.querySelector('.lyrics-source-use-btn');
        if (btn) btn.textContent = active ? 'Aktif' : 'Pakai';
      });
    }

    async function lyricsRefreshSourceCandidates(reset) {
      const listEl = document.getElementById('lyricsSourceList');
      if (!listEl) return;
      const track = player.currentTrack;
      if (!track) {
        listEl.innerHTML = '<div class="lyrics-source-empty">Putar lagu terlebih dahulu untuk mencari lirik.</div>';
        return;
      }
      const qEl = document.getElementById('lyricsSourceQuery');
      const aEl = document.getElementById('lyricsSourceArtist');
      const q = ((qEl && qEl.value) || '').trim() || track.title || '';
      const artist = ((aEl && aEl.value) || '').trim() || (currentLyricsDoc && currentLyricsDoc.artist) || (q === track.title ? (track.artist || '') : '');
      if (qEl && !qEl.value) qEl.value = q;
      if (aEl && !aEl.value) aEl.value = artist;
      listEl.innerHTML = '<div class="lyrics-source-loading">Mengambil kandidat lirik dari semua provider...</div>';
      const params = new URLSearchParams();
      params.set('title', q);
      params.set('artist', artist);
      params.set('duration', String(parseDurationSec(track.duration) || 0));
      const enabled = lyricsGetEnabledProviders();
      if (enabled && enabled.length) params.set('providers', enabled.join(','));
      try {
        const res = await fetch('/api/lyrics/candidates?' + params.toString());
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        const list = Array.isArray(data) ? data : (data.candidates || data.results || []);
        lyricsSourceCandidates = Array.isArray(list) ? list : [];
        lyricsRenderSourceList();
      } catch (e) {
        lyricsSourceCandidates = [];
        listEl.innerHTML = '<div class="lyrics-source-empty">Gagal memuat kandidat lirik. Periksa koneksi lalu coba lagi.</div>';
      }
    }

    function lyricsRenderSourceList() {
      const listEl = document.getElementById('lyricsSourceList');
      if (!listEl) return;
      const track = player.currentTrack || {};
      if (!lyricsSourceCandidates.length) {
        listEl.innerHTML = '<div class="lyrics-source-empty">Tidak ada lirik yang ditemukan. Coba ubah judul atau artis di atas.</div>';
        return;
      }
      listEl.innerHTML = lyricsSourceCandidates.map((c, i) => {
        const pid = String(c.provider_id || '').toLowerCase();
        const tMeta = lyricsTimingMeta({ timing: c.timing, is_word_synced: c.is_word_synced, synced: c.synced });
        const name = (lyricsProviderCatalog.find(p => String(p.id).toLowerCase() === pid) || {}).name || c.provider || pid || 'Sumber';
        const lines = Array.isArray(c.lines) ? c.lines : [];
        const preview = lines.slice(0, 3).map(l => String(l.text || '').trim()).filter(Boolean).join(' · ') || String(c.preview || '').trim();
        const count = c.lines_count || lines.length || 0;
        const score = Number(c.quality_score) > 0 ? Math.round(Number(c.quality_score)) : 0;
        return '<div class="lyrics-source-card" data-candidate="' + i + '" data-provider="' + lyricsEscapeHtml(pid) + '" data-title="' + lyricsEscapeHtml(c.title || c.trackName || '') + '">' +
          '<div class="lyrics-source-card-body">' +
            '<div class="lyrics-source-card-head">' +
              '<span class="source-badge ' + lyricsEscapeHtml(pid) + '">' + lyricsEscapeHtml(name) + '</span>' +
              '<span class="source-timing-chip timing-' + tMeta.key + '">' + tMeta.label + '</span>' +
              (c.has_translation ? '<span class="source-badge">Terjemahan</span>' : '') +
              (c.has_romanization ? '<span class="source-badge">Romanisasi</span>' : '') +
            '</div>' +
            '<div class="lyrics-source-card-title">' + lyricsEscapeHtml(c.title || c.trackName || track.title || 'Tanpa judul') + '</div>' +
            '<div class="lyrics-source-card-sub">' + lyricsEscapeHtml(c.artist || c.artistName || track.artist || '') + ' · ' + count + ' baris' + (score ? ' · skor ' + score : '') + '</div>' +
            (preview ? '<div class="lyrics-source-preview">' + lyricsEscapeHtml(preview) + '</div>' : '') +
          '</div>' +
          '<div class="lyrics-source-actions">' +
            '<button type="button" class="lyrics-source-use-btn">Pakai</button>' +
          '</div>' +
        '</div>';
      }).join('');
      listEl.querySelectorAll('.lyrics-source-card').forEach(card => {
        card.addEventListener('click', () => {
          lyricsApplySourceCandidate(Number(card.dataset.candidate), card);
        });
      });
      lyricsUpdateSourceUI(currentLyricsDoc);
    }

    async function lyricsApplySourceCandidate(index, card) {
      const cand = lyricsSourceCandidates[index];
      if (!cand) return;
      if (!Array.isArray(cand.lines) || !cand.lines.length) {
        showToast('Kandidat ini tidak memiliki baris lirik lengkap');
        return;
      }
      const track = player.currentTrack || { title: cand.title, artist: cand.artist, id: '' };
      const doc = {
        id: cand.id || ('src_' + Date.now()),
        title: cand.title || cand.trackName || track.title || '',
        artist: cand.artist || cand.artistName || track.artist || '',
        album: cand.album || cand.albumName || '',
        synced: !!cand.synced || !!cand.is_word_synced,
        source: cand.provider || 'candidate',
        provider: cand.provider || '',
        provider_id: cand.provider_id || '',
        provider_url: cand.provider_url || null,
        timing: cand.timing || (cand.is_word_synced ? 'word' : 'line'),
        is_word_synced: !!cand.is_word_synced,
        has_translation: !!cand.has_translation,
        has_romanization: !!cand.has_romanization,
        lines: cand.lines
      };
      currentLyricsDoc = doc;
      try { localStorage.removeItem('aster_manual_lyrics_' + (track.id || '')); } catch (e) {}
      lyricsRememberTrackProvider(track, doc.provider_id || '');
      lyricsEngine.setDocument(doc, track);
      checkAndTranslateLyrics(doc);
      lyricsUpdateSourceUI(doc);
      if (card) {
        lyricsSourceCandidates.forEach((_, i) => {
          const el = document.querySelector('.lyrics-source-card[data-candidate="' + i + '"]');
          if (el) el.classList.remove('is-active');
        });
        card.classList.add('is-active');
      }
      showToast('Lirik dimuat dari ' + lyricsProviderLabel(doc));
      closeModals();
    }

    function lyricsOpenSourceSheet() {
      const track = player.currentTrack;
      if (!track) { showToast('Putar lagu terlebih dahulu'); return; }
      closeModals();
      const qEl = document.getElementById('lyricsSourceQuery');
      const aEl = document.getElementById('lyricsSourceArtist');
      if (qEl) qEl.value = track.title || (currentLyricsDoc && currentLyricsDoc.title) || '';
      if (aEl) aEl.value = track.artist || (currentLyricsDoc && currentLyricsDoc.artist) || '';
      const sheet = document.getElementById('lyricsSourceSheet');
      if (sheet) sheet.classList.add('show');
      const backdrop = document.getElementById('modalBackdrop');
      if (backdrop) backdrop.classList.add('show');
      lyricsLoadProviderCatalog().then(() => {
        const pref = document.getElementById('selectLyricsPreferredSource');
        if (pref) pref.value = lyricsGetPreferredSource();
        lyricsUpdateSourceUI(currentLyricsDoc);
      });
      lyricsRefreshSourceCandidates(true);
    }

    function lyricsFormatTimestamp(ms) {
      ms = Math.max(0, Math.round(Number(ms) || 0));
      const totalSec = Math.floor(ms / 1000);
      const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
      const ss = String(totalSec % 60).padStart(2, '0');
      const cs = String(Math.floor((ms % 1000) / 10)).padStart(2, '0');
      return '[' + mm + ':' + ss + '.' + cs + ']';
    }

    function lyricsDocToEditorText(doc) {
      if (!doc || !Array.isArray(doc.lines)) return '';
      let text = '';
      (doc.lines || []).forEach(line => {
        const body = String(line.text || '').replace(/\r?\n/g, ' ').trim();
        text += lyricsFormatTimestamp(line.time || 0) + ' ' + body + '\n';
      });
      return text.trimEnd();
    }

    function lyricsParseEditorText(text) {
      const out = [];
      String(text || '').split(/\r?\n/).forEach(raw => {
        const m = raw.match(/^\s*\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]\s*(.*)$/);
        if (m) {
          const frac = m[3] || '0';
          const ms = frac.length === 1 ? Number(frac) * 100 : (frac.length === 2 ? Number(frac) * 10 : Number(frac.slice(0, 3)));
          out.push({ time: (Number(m[1]) * 60 + Number(m[2])) * 1000 + ms, text: (m[4] || '').trim() });
        } else if (raw.trim() && !/^\s*\[(ti|ar|al|by|offset|re|ve):/i.test(raw)) {
          out.push({ time: null, text: raw.trim() });
        }
      });
      return out;
    }

    function lyricsBuildEditorDocument(text) {
      const original = lyricsEditorSnapshot || currentLyricsDoc || null;
      const parsed = lyricsParseEditorText(text);
      if (!parsed.length) return null;
      let lastTime = -1;
      parsed.forEach((entry, idx) => {
        if (entry.time == null || isNaN(entry.time)) entry.time = Math.max(lastTime + 1, idx * 4000);
        lastTime = entry.time;
      });
      parsed.sort((a, b) => a.time - b.time);
      const sourceLines = (original && Array.isArray(original.lines)) ? original.lines : [];
      const used = new Set();
      let hasWords = false;
      const lines = parsed.map((entry, idx) => {
        let sourceLine = null;
        for (let i = 0; i < sourceLines.length; i++) {
          if (!used.has(i) && String(sourceLines[i].text || '').trim() === entry.text) {
            sourceLine = sourceLines[i];
            used.add(i);
            break;
          }
        }
        const next = parsed[idx + 1];
        const duration = next && next.time > entry.time
          ? Math.min(12000, Math.max(200, next.time - entry.time))
          : (sourceLine && sourceLine.duration > 0 ? sourceLine.duration : 4000);
        let words = null;
        if (sourceLine && Array.isArray(sourceLine.words) && sourceLine.words.length) {
          const oldStart = Number(sourceLine.time) || 0;
          const lastWordEnd = Math.max.apply(null, sourceLine.words.map(w => Number(w.end) || oldStart));
          const oldDur = Math.max(1, (lastWordEnd - oldStart) || Number(sourceLine.duration) || duration);
          const scale = duration / oldDur;
          words = sourceLine.words.map(w => Object.assign({}, w, {
            start: Math.max(entry.time, entry.time + Math.round(((Number(w.start) || oldStart) - oldStart) * scale)),
            end: Math.max(entry.time + 80, entry.time + Math.round(((Number(w.end) || oldStart + oldDur) - oldStart) * scale))
          }));
          hasWords = true;
        }
        return {
          time: entry.time,
          duration,
          text: entry.text,
          words,
          roman_text: sourceLine ? (sourceLine.roman_text || '') : '',
          translated_text: sourceLine ? (sourceLine.translated_text || '') : '',
          ruby_html: sourceLine ? (sourceLine.ruby_html || null) : null,
          agent: sourceLine ? (sourceLine.agent || null) : null,
          song_part: sourceLine ? (sourceLine.song_part || null) : null,
          is_background: !!(sourceLine && sourceLine.is_background)
        };
      });
      return {
        id: (original && original.id) || ('manual_' + ((player.currentTrack && player.currentTrack.id) || Date.now())),
        title: (player.currentTrack && player.currentTrack.title) || (original && original.title) || 'Lirik Manual',
        artist: (player.currentTrack && player.currentTrack.artist) || (original && original.artist) || '',
        album: (original && original.album) || '',
        synced: true,
        source: 'manual_editor',
        provider: 'Editor Manual',
        provider_id: 'manual',
        provider_url: null,
        timing: hasWords ? 'word' : 'line',
        is_word_synced: hasWords,
        has_translation: lines.some(l => (l.translated_text || '').trim()),
        has_romanization: lines.some(l => (l.roman_text || '').trim()),
        lines
      };
    }

    function lyricsEditorStatus(message, kind) {
      const el = document.getElementById('lyricsEditorStatus');
      if (!el) return;
      el.textContent = message || '';
      el.classList.remove('ok', 'err');
      if (kind) el.classList.add(kind);
    }

    function lyricsEditorCurrentLineIndex() {
      const ta = document.getElementById('lyricsEditorTextarea');
      if (!ta) return 0;
      const pos = typeof ta.selectionStart === 'number' ? ta.selectionStart : 0;
      return ta.value.slice(0, pos).split('\n').length - 1;
    }

    function lyricsEditorStampLine(lineIndex) {
      const ta = document.getElementById('lyricsEditorTextarea');
      if (!ta) return;
      const rows = ta.value.split('\n');
      if (!rows.length) return;
      const idx = Math.max(0, Math.min(rows.length - 1, Number(lineIndex) || 0));
      const nowMs = (player.audio && player.audio.currentTime ? player.audio.currentTime : 0) * 1000;
      const text = rows[idx].replace(/^\s*\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]\s*/, '');
      rows[idx] = lyricsFormatTimestamp(nowMs) + ' ' + text;
      ta.value = rows.join('\n');
      const lines = ta.value.split('\n');
      const nextStart = lines.slice(0, idx + 1).join('\n').length + (idx + 1 < lines.length ? 1 : 0);
      try { ta.focus(); ta.setSelectionRange(nextStart, nextStart); } catch (e) {}
      lyricsEditorStatus('Timestamp baris ' + (idx + 1) + ' diset ke ' + lyricsFormatTimestamp(nowMs) + '.', 'ok');
    }

    function lyricsEditorShiftAll(deltaMs) {
      const ta = document.getElementById('lyricsEditorTextarea');
      if (!ta) return;
      let count = 0;
      ta.value = ta.value.replace(/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g, (all, mm, ss, frac) => {
        const f = frac || '0';
        const ms = f.length === 1 ? Number(f) * 100 : (f.length === 2 ? Number(f) * 10 : Number(f.slice(0, 3)));
        count++;
        return lyricsFormatTimestamp((Number(mm) * 60 + Number(ss)) * 1000 + ms + deltaMs);
      });
      lyricsEditorStatus(count + ' timestamp digeser ' + (deltaMs > 0 ? '+' : '') + deltaMs + ' ms.', 'ok');
    }

    function lyricsOpenEditorSheet() {
      const track = player.currentTrack;
      if (!track) { showToast('Putar lagu terlebih dahulu'); return; }
      closeModals();
      lyricsEditorSnapshot = currentLyricsDoc ? JSON.parse(JSON.stringify(currentLyricsDoc)) : null;
      const ta = document.getElementById('lyricsEditorTextarea');
      if (ta) {
        ta.value = lyricsDocToEditorText(currentLyricsDoc);
        ta.scrollTop = 0;
      }
      lyricsEditorTapMode = false;
      const tapBtn = document.getElementById('btnEditorTapToggle');
      if (tapBtn) tapBtn.classList.remove('active');
      const tapLabel = document.getElementById('labelEditorTapSync');
      if (tapLabel) tapLabel.textContent = 'Tap-to-Sync: Nonaktif';
      const sheet = document.getElementById('lyricsEditorSheet');
      if (sheet) sheet.classList.add('show');
      const backdrop = document.getElementById('modalBackdrop');
      if (backdrop) backdrop.classList.add('show');
      lyricsEditorStatus('Edit teks, klik baris sambil lagu berjalan untuk menandai waktu, lalu Simpan.', '');
      lyricsUpdateSourceUI(currentLyricsDoc);
    }

    async function lyricsSaveEditor() {
      const track = player.currentTrack;
      if (!track) { showToast('Putar lagu terlebih dahulu'); return; }
      const ta = document.getElementById('lyricsEditorTextarea');
      if (!ta) return;
      const doc = lyricsBuildEditorDocument(ta.value);
      if (!doc || !doc.lines.length) {
        lyricsEditorStatus('Lirik masih kosong. Tambahkan teks atau timestamp terlebih dahulu.', 'err');
        return;
      }
      currentLyricsDoc = doc;
      lyricsRememberTrackProvider(track, '');
      lyricsEngine.setDocument(doc, track);
      persistCustomLyrics(track, doc);
      lyricsEditorSnapshot = JSON.parse(JSON.stringify(doc));
      lyricsUpdateSourceUI(doc);
      lyricsEditorStatus('Tersimpan! ' + doc.lines.length + ' baris lirik manual aktif dan dipakai ulang otomatis.', 'ok');
      showToast('Lirik manual disimpan (' + doc.lines.length + ' baris)');
    }

    function lyricsRevertEditor() {
      const ta = document.getElementById('lyricsEditorTextarea');
      if (!ta) return;
      ta.value = lyricsDocToEditorText(lyricsEditorSnapshot || currentLyricsDoc);
      lyricsEditorStatus('Dikembalikan ke versi sumber terakhir.', '');
    }

    function lyricsCopyEditorText() {
      const ta = document.getElementById('lyricsEditorTextarea');
      if (!ta) return;
      const text = ta.value || '';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => showToast('LRC disalin ke clipboard')).catch(() => {});
      } else {
        ta.select();
        try { document.execCommand('copy'); showToast('LRC disalin ke clipboard'); } catch (e) {}
      }
    }

    function lyricsDownloadEditorText() {
      const ta = document.getElementById('lyricsEditorTextarea');
      if (!ta || !ta.value.trim()) { showToast('Belum ada lirik untuk diunduh'); return; }
      const track = player.currentTrack || {};
      const blob = new Blob([ta.value], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = ((track.artist || 'Artis') + ' - ' + (track.title || 'Lirik') + '.lrc').replace(/[\\/:*?"<>|]/g, '_');
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }

    // Source sheet bindings
    (function bindLyricsSourceSheet() {
      const searchBtn = document.getElementById('btnLyricsSourceSearch');
      if (searchBtn) searchBtn.addEventListener('click', () => lyricsRefreshSourceCandidates(true));
      const reloadBtn = document.getElementById('btnLyricsSourceReload');
      if (reloadBtn) reloadBtn.addEventListener('click', () => {
        lyricsLoadProviderCatalog(true);
        lyricsRefreshSourceCandidates(true);
      });
      ['lyricsSourceQuery', 'lyricsSourceArtist'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('keydown', (e) => { if (e.key === 'Enter') lyricsRefreshSourceCandidates(true); });
      });
      const pref = document.getElementById('selectLyricsPreferredSource');
      if (pref) pref.addEventListener('change', (e) => {
        lyricsSetPreferredSource(e.target.value);
        showToast(e.target.value === 'auto'
          ? 'Sumber lirik: Otomatis (kualitas terbaik)'
          : 'Sumber lirik diset ke ' + e.target.options[e.target.selectedIndex].text);
      });
      ['lyricsSourcePill', 'btnLyricsSourceQuick', 'btnMenuLyricsSource'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('click', lyricsOpenSourceSheet);
      });
    })();

    // Editor sheet bindings
    (function bindLyricsEditorSheet() {
      ['btnLyricsEditQuick', 'btnMenuLyricsEdit'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('click', lyricsOpenEditorSheet);
      });
      const tapBtn = document.getElementById('btnEditorTapToggle');
      if (tapBtn) tapBtn.addEventListener('click', () => {
        lyricsEditorTapMode = !lyricsEditorTapMode;
        tapBtn.classList.toggle('active', lyricsEditorTapMode);
        const label = document.getElementById('labelEditorTapSync');
        if (label) label.textContent = lyricsEditorTapMode ? 'Tap-to-Sync: Aktif (klik baris)' : 'Tap-to-Sync: Nonaktif';
        lyricsEditorStatus(lyricsEditorTapMode
          ? 'Mode tap-to-sync aktif. Klik baris lirik saat lagu berjalan untuk menaruh waktu.'
          : 'Mode tap-to-sync nonaktif.', lyricsEditorTapMode ? 'ok' : '');
      });
      const addTs = document.getElementById('btnEditorAddTimestamp');
      if (addTs) addTs.addEventListener('click', () => lyricsEditorStampLine(lyricsEditorCurrentLineIndex()));
      const ta = document.getElementById('lyricsEditorTextarea');
      if (ta) {
        ta.addEventListener('click', () => {
          if (lyricsEditorTapMode) lyricsEditorStampLine(lyricsEditorCurrentLineIndex());
        });
        ta.addEventListener('keydown', (e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'enter') {
            e.preventDefault();
            lyricsSaveEditor();
          }
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            e.preventDefault();
            lyricsSaveEditor();
          }
        });
      }
      const minus = document.getElementById('btnEditorShiftMinus');
      if (minus) minus.addEventListener('click', () => lyricsEditorShiftAll(-100));
      const plus = document.getElementById('btnEditorShiftPlus');
      if (plus) plus.addEventListener('click', () => lyricsEditorShiftAll(100));
      const minus500 = document.getElementById('btnEditorShiftMinus500');
      if (minus500) minus500.addEventListener('click', () => lyricsEditorShiftAll(-500));
      const plus500 = document.getElementById('btnEditorShiftPlus500');
      if (plus500) plus500.addEventListener('click', () => lyricsEditorShiftAll(500));
      const copyBtn = document.getElementById('btnEditorCopy');
      if (copyBtn) copyBtn.addEventListener('click', lyricsCopyEditorText);
      const dlBtn = document.getElementById('btnEditorDownload');
      if (dlBtn) dlBtn.addEventListener('click', lyricsDownloadEditorText);
      const revertBtn = document.getElementById('btnEditorRevert');
      if (revertBtn) revertBtn.addEventListener('click', lyricsRevertEditor);
      const saveBtn = document.getElementById('btnEditorSave');
      if (saveBtn) saveBtn.addEventListener('click', lyricsSaveEditor);
      const importBtn = document.getElementById('btnEditorImportTrigger');
      const fileInput = document.getElementById('editorLrcFileInput');
      if (importBtn && fileInput) {
        importBtn.addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', () => {
          const file = fileInput.files && fileInput.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            const taEl = document.getElementById('lyricsEditorTextarea');
            if (taEl) taEl.value = String(reader.result || '');
            lyricsEditorStatus('File ' + file.name + ' diimpor. Periksa lalu simpan.', 'ok');
          };
          reader.readAsText(file, 'utf-8');
          fileInput.value = '';
        });
      }
    })();

    window.lyricsUpdateSourceUI = lyricsUpdateSourceUI;
    window.lyricsOpenSourceSheet = lyricsOpenSourceSheet;
    window.lyricsOpenEditorSheet = lyricsOpenEditorSheet;
    window.lyricsRefreshSourceCandidates = lyricsRefreshSourceCandidates;


    // 1. Fluid Background & AMLL Engine

    const bg = new FluidBackground('fluid-canvas');
    window.fluidBg = bg;

    const lyricsHeroCover = document.getElementById('lyricsHeroCover');

    lyricsHeroCover.addEventListener('load', () => bg.updateFromImage(lyricsHeroCover));

 const lyricsEngine = new AmllLyricsEngine('lyricsStreamViewport', {

 onSeek: (sec) => player.seek(sec),

 onSyncOffsetChange: (ms) => {
 if (typeof syncOffsetUI === 'function') syncOffsetUI(ms);
 }

 });

    lyricsEngine.onDocumentChange = (doc) => {
 if (typeof window.lyricsUpdateSourceUI === 'function') window.lyricsUpdateSourceUI(doc);
};
lyricsEngine.onNoLyrics = async (track) => {

      const container = document.getElementById('similarLyricsContainer');

      const statusEl = document.getElementById('emptyLyricsStatus');

      if (!container || !track) return;

      statusEl.textContent = 'Mencari versi lirik yang serupa...';

      container.style.display = 'block';

      const cleanTitle = (track.title || '').replace(/\(Official.*?\)/gi, '').replace(/\[.*?\]/g, '').trim();

      let candidatesHtml = '';

      let rawCandidates = [];

      try {

        const res = await fetch(`/api/lyrics/candidates?title=${encodeURIComponent(cleanTitle)}&artist=${encodeURIComponent(track.artist || '')}`);

        const data = await res.json();

        rawCandidates = (data.candidates || []).filter(c => c.id !== track.id);

        if (rawCandidates.length > 0) {

          const rows = rawCandidates.slice(0, 4).map((c, i) => `

            <button class="candidate-row-btn" data-idx="${i}">

              <div style="flex: 1; min-width: 0; padding-right: 8px;">

                <div style="font-weight: 700; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${c.title}</div>

                <div style="font-size: 11px; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${c.artist}</div>

              </div>

              <span style="font-size: 11px; color: var(--md-sys-color-primary); font-weight: 600; flex-shrink: 0;">Pilih Lirik ›</span>

            </button>

          `).join('');

          candidatesHtml = `

            <div class="similar-info">

              <span class="similar-badge"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg> Ditemukan Judul Serupa:</span>

              <div class="similar-desc">Pilih versi lirik yang sesuai untuk lagu ini:</div>

            </div>

            <div class="candidates-list-grid">

              ${rows}

            </div>

          `;

        } else {

          statusEl.textContent = 'Mode Audio Instrumen Aktif (Lirik belum tersedia otomatis)';

        }

      } catch (err) {

        statusEl.textContent = 'Mode Instrumen Aktif';

      }

      container.innerHTML = `

        ${candidatesHtml}

        <div class="manual-lyrics-search-box">

          <span class="similar-badge"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg> Cari Lirik Manual:</span>

          <div class="similar-desc" style="margin-bottom: 8px;">Ketik judul lagu atau nama artis untuk mencari versi lirik:</div>

          <div class="manual-lyrics-input-wrap">

            <input type="text" id="manualLyricsInlineInput" class="manual-lyrics-input" placeholder="Ketik judul lagu atau artis..." value="${cleanTitle}">

            <button id="btnManualLyricsInlineSearch" class="action-btn highlight">Cari Lirik</button>

          </div>

          <div id="manualLyricsInlineResults" class="manual-lyrics-results-list"></div>

        </div>

        <div style="display: flex; justify-content: flex-end; margin-top: 10px;">

          <button id="btnKeepInstrumental" class="action-btn" style="font-size: 11px;">Tetap Mode Instrumen (Tanpa Lirik)</button>

        </div>

      `;

      // Hubungkan tombol kandidat lirik serupa
      container.querySelectorAll('.candidate-row-btn').forEach(btn => {

        btn.addEventListener('click', async () => {

          const idx = parseInt(btn.dataset.idx);

          const c = rawCandidates[idx];

          if (!c) return;

          statusEl.textContent = `Memuat lirik dari ${c.title}...`;

          container.style.display = 'none';

          try {

            const lyr = await fetch(`/api/lyrics?title=${encodeURIComponent(c.title)}&artist=${encodeURIComponent(c.artist)}&duration=${c.duration || 0}`);

            if (lyr.ok) {

              const doc = await lyr.json();

              currentLyricsDoc = doc;

              persistCustomLyrics(track, doc);

              lyricsEngine.setDocument(doc, track);

              showToast(`Lirik alternatif ${c.title} ditampilkan!`);

            } else {

              showToast('Lirik alternatif tidak ditemukan');

            }

          } catch (e) {

            showToast('Gagal memuat lirik alternatif');

          }

        });

      });

      // Hubungkan input pencarian lirik manual inline
      const inlineInput = document.getElementById('manualLyricsInlineInput');

      const inlineBtn = document.getElementById('btnManualLyricsInlineSearch');

      const inlineList = document.getElementById('manualLyricsInlineResults');

      const doInlineSearch = () => {

        const q = inlineInput.value.trim();

        if (!q) return;

        executeManualLyricsSearch(q, inlineList, null, track);

      };

      if (inlineBtn) inlineBtn.addEventListener('click', doInlineSearch);

      if (inlineInput) inlineInput.addEventListener('keydown', (e) => {

        if (e.key === 'Enter') doInlineSearch();

      });

      document.getElementById('btnKeepInstrumental')?.addEventListener('click', () => {

        container.style.display = 'none';

        statusEl.textContent = 'Mode Audio Instrumen Aktif';

      });

    };

    // Auto-Hide Lyrics Header during Inactivity

    const lyricsOverlay = document.getElementById('lyricsOverlay');

    let lyricsIdleTimer = null;

    function resetLyricsIdleTimer() {

      if (!lyricsOverlay.classList.contains('visible')) return;

      lyricsOverlay.classList.remove('idle-hide');

      clearTimeout(lyricsIdleTimer);

      if (player.audio && !player.audio.paused) {

        lyricsIdleTimer = setTimeout(() => {

          if (lyricsOverlay.classList.contains('visible') && !player.audio.paused) {

            lyricsOverlay.classList.add('idle-hide');

          }

        }, 3500);

      }

    }

    lyricsOverlay.addEventListener('mousemove', resetLyricsIdleTimer);

    lyricsOverlay.addEventListener('click', resetLyricsIdleTimer);

    lyricsOverlay.addEventListener('touchstart', resetLyricsIdleTimer);

    let currentLyricsDoc = null;

    // 2. Format Seconds

    function fmt(sec) {

      if (!sec || isNaN(sec)) return '0:00';

      const m = Math.floor(sec / 60);

      const s = Math.floor(sec % 60);

      return `${m}:${s < 10 ? '0' : ''}${s}`;

    }

    function parseDurationSec(dur) {

      if (dur === null || dur === undefined) return 0;

      if (typeof dur === 'number') return isNaN(dur) ? 0 : dur;

      const s = String(dur).trim();

      if (s.includes(':')) {

        const parts = s.split(':').map(p => parseFloat(p) || 0);

        if (parts.length === 2) return parts[0] * 60 + parts[1];

        if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];

      }

      const n = parseFloat(s);

      return isNaN(n) ? 0 : n;

    }

    // --- ARTIST THUMBNAIL FALLBACK & CACHE SYSTEM ---

    const artistThumbCache = new Map();

    async function getArtistAvatar(artistName) {

      if (!artistName) return '';

      const cleanArtist = artistName.replace(/\s*-\s*Topic$/i, '').trim();

      const key = cleanArtist.toLowerCase();

      if (artistThumbCache.has(key)) return artistThumbCache.get(key);

      try {

        const res = await fetch(`/api/artist-thumbnail?name=${encodeURIComponent(cleanArtist)}`);

        if (res.ok) {

          const data = await res.json();

          if (data.thumbnail && !data.thumbnail.includes('yKNxeF4KMsY') && !data.thumbnail.includes('6r_nQYV3P_g')) {

            artistThumbCache.set(key, data.thumbnail);

            return data.thumbnail;

          }

        }

      } catch (e) {}

      return '';

    }

    function isPlaceholderThumb(url) {
      if (!url || typeof url !== 'string') return true;
      const u = url.trim();
      return u === '' || 
        u.includes('yKNxeF4KMsY') || 
        u.includes('6r_nQYV3P_g') || 
        u.includes('no_thumbnail') || 
        (u.includes('default.jpg') && !u.includes('hqdefault.jpg') && !u.includes('maxresdefault.jpg') && !u.includes('mqdefault.jpg') && !u.includes('sddefault.jpg')) ||
        u === '/icon-512.png' || 
        u === 'icon-512.png';
    }

    window.handleTrackThumbError = function(imgEl, artistName) {
      if (!imgEl) return;
      imgEl.onerror = null;
      if (artistName) {
        getArtistAvatar(artistName).then(avatar => {
          imgEl.src = (avatar && avatar.trim() !== '') ? avatar : '/icon-512.png';
        });
      } else {
        imgEl.src = '/icon-512.png';
      }
    };

    function applyTrackThumbnail(imgEl, track) {
      if (!imgEl) return;

      const trackId = (track?.id || '').trim();
      const rawArtist = track?.artist || '';
      const artistName = rawArtist.replace(/\s*-\s*Topic$/i, '').trim();

      // Resolve best initial thumbnail URL
      let bestThumb = (track?.thumbnail || '').trim();
      if (isPlaceholderThumb(bestThumb)) {
        if (trackId && trackId.length === 11 && !trackId.includes(':')) {
          bestThumb = `https://i.ytimg.com/vi/${trackId}/hqdefault.jpg`;
        } else {
          bestThumb = '';
        }
      }

      // Safe tiered fallback: hqdefault -> mqdefault -> artist avatar -> /icon-512.png
      let fallbackStep = 0;
      imgEl.onerror = async () => {
        fallbackStep++;
        if (fallbackStep === 1 && trackId && trackId.length === 11) {
          imgEl.src = `https://i.ytimg.com/vi/${trackId}/mqdefault.jpg`;
          return;
        }
        if (fallbackStep <= 2 && artistName) {
          const avatar = await getArtistAvatar(artistName);
          if (avatar && imgEl.src !== avatar) {
            imgEl.src = avatar;
            return;
          }
        }
        imgEl.onerror = null;
        imgEl.src = '/icon-512.png';
      };

      if (bestThumb) {
        imgEl.src = bestThumb;
      } else if (artistName && artistThumbCache.has(artistName.toLowerCase())) {
        imgEl.src = artistThumbCache.get(artistName.toLowerCase());
      } else {
        imgEl.src = '/icon-512.png';
        if (artistName) {
          getArtistAvatar(artistName).then(avatar => {
            if (avatar && (!imgEl.src || imgEl.src.endsWith('/icon-512.png'))) {
              imgEl.src = avatar;
            }
          });
        }
      }
    }

    // Global Capture Listener: Whenever any track image encounters an error or 404, fallback to artist avatar

    document.addEventListener('error', (e) => {

      const target = e.target;

      if (target && target.tagName === 'IMG') {

        const artist = target.dataset.artist || (() => {

          const row = target.closest('.track-row, .media-card, .quick-pick-card, .queue-item');

          if (row) {

            const aEl = row.querySelector('.track-artist-muted, .card-artist, .quick-pick-artist, .queue-item-artist, .artist-link');

            return aEl ? aEl.textContent.trim() : '';

          }

          if (target.id === 'dockCover' || target.id === 'lyricsHeroCover' || target.id === 'queueNowCover' || target.id === 'stageMiniCover') {

            return player?.currentTrack?.artist || '';

          }

          return '';

        })();

        target.onerror = null;

        if (artist) {

          getArtistAvatar(artist).then(avatar => {

            target.src = (avatar && avatar.trim() !== '') ? avatar : '/icon-512.png';

          });

        } else {

          target.src = '/icon-512.png';

        }

      }

    }, true);

    // 3. Audio Player Core & Saved Track Persistence

    let savedTrack = null;

    try {

      const st = localStorage.getItem('aster_last_track');

      if (st) savedTrack = JSON.parse(st);

    } catch (e) {}

    const defaultInitialTrack = (savedTrack && !isPlaceholderThumb(savedTrack.thumbnail) && savedTrack.id !== 'yKNxeF4KMsY') ? savedTrack : {

      id: '1G4isv_Fylg',

      title: 'Yellow',

      artist: 'Coldplay',

      thumbnail: 'https://i.ytimg.com/vi/1G4isv_Fylg/hqdefault.jpg',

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

          const pct = `${Math.min(100, (curSec / durSec) * 100)}%`;

          document.getElementById('dockScrubFill').style.width = pct;

          if (typeof updateStudioBeat === 'function') updateStudioBeat(curSec);

          const mFill = document.getElementById('dockMobileProgressFill');

          if (mFill) mFill.style.width = pct;

        }

      },

      onTrackChange: (track) => {

        try {

          localStorage.setItem('aster_last_track', JSON.stringify(track));

          localStorage.setItem('aster_last_queue', JSON.stringify(player.queue));

          localStorage.setItem('aster_last_queue_idx', player.queueIndex);

        } catch (e) {}

        renderQuickPicks();

        if (typeof renderPersonalizedHome === 'function') renderPersonalizedHome();

        document.getElementById('dockTitle').textContent = track.title;

        if (typeof updateStudioTrackBadge === 'function') updateStudioTrackBadge(track);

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

        // Synchronize all now-playing cover artwork with Artist Fallback

        applyTrackThumbnail(document.getElementById('dockCover'), track);

        // Animasi mikro saat cover berganti; memberi kesan transisi lagu yang hidup
        ['dockCover', 'lyricsHeroCover'].forEach(coverId => {
          const coverImg = document.getElementById(coverId);
          const coverWrap = coverImg && coverImg.closest('.dock-cover-wrap, .lyrics-hero-cover-wrap');
          if (!coverWrap) return;
          coverWrap.classList.remove('cover-swap');
          void coverWrap.offsetWidth;
          coverWrap.classList.add('cover-swap');
        });

        if (typeof applyAutoAccentFromTrack === 'function') {
          setTimeout(() => applyAutoAccentFromTrack(track), 80);
        }

        applyTrackThumbnail(lyricsHeroCover, track);

        const qCover = document.getElementById('queueNowCover');

        if (qCover) applyTrackThumbnail(qCover, track);

        const sCover = document.getElementById('stageMiniCover');

        if (sCover) applyTrackThumbnail(sCover, track);

        const qTitle = document.getElementById('queueNowTitle');

        const qArtist = document.getElementById('queueNowArtist');

        if (qTitle) qTitle.textContent = track.title;

        if (qArtist) {

          qArtist.innerHTML = `<span class="artist-link">${track.artist}</span>`;

          qArtist.querySelector('.artist-link').onclick = () => openArtistProfile(track.artist);

        }

        // Stage mini header update

        const sTitle = document.getElementById('stageMiniTitle');

        const sArtist = document.getElementById('stageMiniArtist');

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

          document.getElementById('dockTotTime').textContent = fmt(parseDurationSec(track.duration));

        }

        updateLikeBtn(track.id);

        loadLyricsForTrack(track);

        loadRadioForTrack(track.id);

        renderStageQueue();

        refreshSidebars();

        if (window.partyController && window.partyController.isHost) {

          window.partyController.broadcastPlayback(track, true, 0);

        }

        if (typeof isLyricsVideoModeActive !== 'undefined' && isLyricsVideoModeActive && track && track.id) {

          switchLyricsToVideoMode(track);

        }

      },

      onQueueUpdate: (queue, queueIndex) => {

        try {
          if (Array.isArray(queue) && queue.length > 0) {
            localStorage.setItem('aster_last_queue', JSON.stringify(queue));
            localStorage.setItem('aster_last_queue_idx', String(queueIndex ?? 0));
          } else {
            localStorage.removeItem('aster_last_queue');
            localStorage.setItem('aster_last_queue_idx', '-1');
          }
        } catch (e) {}

        renderQueue(queue, queueIndex);

        renderStageQueue();

      },

      onStateChange: ({ isPlaying }) => {

        btnPlay.innerHTML = isPlaying ? Icons.pause(16) : Icons.play(16);
        const mPlay = document.getElementById('btnMobileDockPlay');
        if (mPlay) mPlay.innerHTML = isPlaying ? Icons.pause(14) : Icons.play(14);

        btnPlay.style.opacity = '1';

        if (window.partyController && window.partyController.isHost) {

          window.partyController.broadcastPlayback(player.currentTrack, isPlaying, player.audio.currentTime || 0);

        }

      },

      onLoading: (isLoading) => {

        btnPlay.style.opacity = isLoading ? '0.6' : '1';

      },

      onSpeedChange: (speed) => {

        const speedVal = document.getElementById('speedValue');

        if (speedVal) {

          speedVal.textContent = (speed % 1 === 0 ? speed.toFixed(1) : speed.toString()) + 'x';

        }

        const selSpeed = document.getElementById('selectMenuTrackSpeed');

        if (selSpeed) {
          const matchedOpt = Array.from(selSpeed.options).find(o => Math.abs(parseFloat(o.value) - Number(speed)) < 0.01);
          selSpeed.value = matchedOpt ? matchedOpt.value : '1.0';
        }

      },

      onTrackSkipped: (track, penalty, count) => {

        if (!track) return;

        if (penalty >= 3) {

          showToast(`⏭️ "${track.title}" sering dilewati — disembunyikan dari radio otomatis.`);

        } else {

          showToast(`⏭️ "${track.title}" dilewati — frekuensi lagu ini dikurangi.`);

        }

      }

    });

    // High-refresh 60FPS animation loop for silky smooth word-by-word karaoke sweep

    let _lastLyricsRaf = 0;
    let _lyricsRafActive = false;
    const _isAndroidPerf = /android/i.test(navigator.userAgent) || location.search.includes('platform=android');
    function shouldRunLyricsRaf() {
      if (document.hidden || !player || !player.isPlaying || !player.audio || player.audio.paused) return false;
      const overlayEl = document.getElementById('lyricsOverlay');
      const videoEl = document.getElementById('fullVideoOverlay');
      return (overlayEl && (overlayEl.classList.contains('visible') || overlayEl.classList.contains('open'))) ||
             (lyricsEngine && lyricsEngine.settings && lyricsEngine.settings.pipActive) ||
             (videoEl && !videoEl.classList.contains('hidden'));
    }
    function lyricsRafLoop(ts = 0) {
      if (!shouldRunLyricsRaf()) {
        _lyricsRafActive = false;
        return;
      }
      const minInterval = _isAndroidPerf ? 33 : 16; // 30FPS on Android, 60FPS on Desktop
      if (!_lastLyricsRaf || (ts - _lastLyricsRaf) >= minInterval) {
        _lastLyricsRaf = ts;
        const curMs = (player.audio.currentTime || 0) * 1000;
        const isSpike = player.detectVocalSpike ? player.detectVocalSpike() : false;
        lyricsEngine.update(curMs, isSpike);
      }
      requestAnimationFrame(lyricsRafLoop);
    }
    function ensureLyricsRaf() {
      if (!_lyricsRafActive && shouldRunLyricsRaf()) {
        _lyricsRafActive = true;
        _lastLyricsRaf = 0;
        requestAnimationFrame(lyricsRafLoop);
      }
    }

    if (player && player.audio) {
      player.audio.addEventListener('play', ensureLyricsRaf);
      player.audio.addEventListener('playing', ensureLyricsRaf);
    }
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) ensureLyricsRaf();
    });
    const _lyricsOverlayObs = document.getElementById('lyricsOverlay');
    if (_lyricsOverlayObs && typeof MutationObserver !== 'undefined') {
      new MutationObserver(ensureLyricsRaf).observe(_lyricsOverlayObs, { attributes: true, attributeFilter: ['class'] });
    }
    const _fullVideoObs = document.getElementById('fullVideoOverlay');
    if (_fullVideoObs && typeof MutationObserver !== 'undefined') {
      new MutationObserver(ensureLyricsRaf).observe(_fullVideoObs, { attributes: true, attributeFilter: ['class'] });
    }

    // Auto-apply lazy loading & async decoding to dynamically inserted cover art images (cuts bitmap RAM sharply)
    if (typeof MutationObserver !== 'undefined') {
      const applyLazyImgs = (root) => {
        if (!root || !root.querySelectorAll) return;
        const imgs = root.tagName === 'IMG' ? [root] : root.querySelectorAll('img:not([loading])');
        for (let i = 0; i < imgs.length; i++) {
          imgs[i].loading = 'lazy';
          imgs[i].decoding = 'async';
        }
      };
      new MutationObserver((mutations) => {
        for (const m of mutations) {
          for (const node of m.addedNodes) {
            if (node.nodeType === 1) applyLazyImgs(node);
          }
        }
      }).observe(document.body, { childList: true, subtree: true });
    }

    window.player = player;
    window.lyricsEngine = lyricsEngine;
    window.renderQueue = renderQueue;
    ensureLyricsRaf();

    window.player = player;
    window.rushtifyPlayer = player;

    window.lyricsEngine = lyricsEngine;

    window.renderQueue = renderQueue;

    // Restore saved playback state into dock

    if (savedTrack) {

      player.currentTrack = savedTrack;

      document.getElementById('dockTitle').textContent = savedTrack.title;

      const dArtist = document.getElementById('dockArtist');

      if (dArtist) {

        dArtist.innerHTML = `<span class="artist-link">${savedTrack.artist}</span>`;

        dArtist.querySelector('.artist-link').onclick = () => openArtistProfile(savedTrack.artist);

      }

      const lhTitle = document.getElementById('lyricsHeroTitle');
      if (lhTitle && savedTrack.title) lhTitle.textContent = savedTrack.title;
      const lhArtist = document.getElementById('lyricsHeroArtist');
      if (lhArtist && savedTrack.artist) {
        lhArtist.innerHTML = `<span class="artist-link">${savedTrack.artist}</span>`;
        lhArtist.querySelector('.artist-link').onclick = () => {
          toggleLyrics(false);
          openArtistProfile(savedTrack.artist);
        };
      }

      applyTrackThumbnail(document.getElementById('dockCover'), savedTrack);

      applyTrackThumbnail(lyricsHeroCover, savedTrack);

      if (savedTrack.duration) {

        document.getElementById('dockTotTime').textContent = fmt(parseDurationSec(savedTrack.duration));

      }

      loadLyricsForTrack(savedTrack);

      try {

        const sq = localStorage.getItem('aster_last_queue');

        if (sq) {

          const restoredQ = player.deduplicateQueue(JSON.parse(sq));
          player.queue = restoredQ;
          let restoredIdx = parseInt(localStorage.getItem('aster_last_queue_idx') || '0', 10);
          if (savedTrack?.id) {
            const matchIdx = restoredQ.findIndex(t => t.id === savedTrack.id);
            if (matchIdx >= 0) restoredIdx = matchIdx;
          }
          player.queueIndex = restoredQ.length > 0 ? Math.max(0, Math.min(restoredIdx, restoredQ.length - 1)) : -1;

          renderQueue(player.queue, player.queueIndex);
          if (typeof renderStageQueue === 'function') renderStageQueue();

          renderStageQueue();

        }

      } catch (e) {}

    }

    function updateLikeBtn(trackId) {

      const isFav = player.isFavorite(trackId);

      btnDockLike.innerHTML = Icons.heart(14, isFav);

      btnDockLike.style.color = isFav ? 'var(--accent-red)' : '';

    }

    // --- UP NEXT / QUEUE RENDERING (Spotify Pro Caliber) ---

    function parseQueueDurationSeconds(value) {
      const parts = String(value || '').split(':').map(v => Number(v));
      if (!parts.length || parts.some(v => !Number.isFinite(v))) return 0;
      if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
      if (parts.length === 2) return parts[0] * 60 + parts[1];
      return parts[0] || 0;
    }

    function formatQueueTotal(seconds) {
      if (!seconds || seconds <= 0) return '0 mnt';
      if (seconds >= 3600) {
        const h = Math.floor(seconds / 3600);
        const m = Math.round((seconds % 3600) / 60);
        return h + ' j ' + m + ' mnt';
      }
      const m = Math.floor(seconds / 60);
      if (m > 0) return m + ' mnt';
      return Math.round(seconds) + ' dtk';
    }

    function applyQueueFilterToList() {
      const input = document.getElementById('queueFilterInput');
      if (!input) return;
      const q = input.value.trim().toLowerCase();
      const clearBtn = document.getElementById('btnClearQueueFilter');
      if (clearBtn) clearBtn.style.display = q ? 'flex' : 'none';
      document.querySelectorAll('#queueUpcomingList .queue-item').forEach(it => {
        const title = it.querySelector('.queue-item-title')?.textContent?.toLowerCase() || '';
        const artist = it.querySelector('.queue-item-artist')?.textContent?.toLowerCase() || '';
        it.style.display = (!q || title.includes(q) || artist.includes(q)) ? 'flex' : 'none';
      });
    }

    function renderQueue(queue, queueIndex) {

      const q = Array.isArray(queue) ? queue : (player.queue || []);

      let qIdx = typeof queueIndex === 'number' ? queueIndex : (player.queueIndex >= 0 ? player.queueIndex : 0);

      // SINKRONISASI MUTLAK: Pastikan qIdx selalu sinkron dengan trek yang sedang diputar
      if (player.currentTrack && q.length > 0) {
        const mIdx = q.findIndex(t => (t.id && t.id === player.currentTrack.id) || (t.title && t.title === player.currentTrack.title));
        if (mIdx >= 0) {
          qIdx = mIdx;
          if (player.queueIndex !== mIdx) player.queueIndex = mIdx;
        }
      }

      try {
        if (q.length > 0) {
          localStorage.setItem('aster_last_queue', JSON.stringify(q));
          localStorage.setItem('aster_last_queue_idx', String(qIdx));
        }
      } catch (e) {}

      const container = document.getElementById('queueUpcomingList');

      const countEl = document.getElementById('queueUpcomingCount');

      const nowCover = document.getElementById('queueNowCover');

      const nowTitle = document.getElementById('queueNowTitle');

      const nowArtist = document.getElementById('queueNowArtist');

      const nowDuration = document.getElementById('queueNowDuration');

      if (player.currentTrack) {

        if (nowCover) applyTrackThumbnail(nowCover, player.currentTrack);

        if (nowTitle) nowTitle.textContent = player.currentTrack.title;

        if (nowArtist) nowArtist.textContent = player.currentTrack.artist;

        if (nowDuration) nowDuration.textContent = player.currentTrack.duration || '';

      }

      if (!container) return;

      const upcoming = q.slice(qIdx + 1);

      if (countEl) {
        const totalSec = upcoming.reduce((sum, t) => sum + parseQueueDurationSeconds(t.duration), 0);
        countEl.textContent = totalSec > 0
          ? `${upcoming.length} lagu · ${formatQueueTotal(totalSec)}`
          : `${upcoming.length} lagu`;
      }

      if (upcoming.length === 0) {

        container.innerHTML = '<div style="text-align: center; color: var(--text-muted); font-size: 12px; padding: 24px 0;">Tidak ada antrean berikutnya.<br>Lagu rekomendasi cerdas akan otomatis diputar!</div>';

        return;

      }

      container.innerHTML = '';

      upcoming.forEach((t, i) => {

        const actualIdx = qIdx + 1 + i;

        const item = document.createElement('div');

        item.className = 'queue-item';
        item.style.cursor = 'pointer';
        item.draggable = true;
        item.dataset.queueIndex = String(actualIdx);

        item.innerHTML = `

          <div class="queue-item-meta" style="flex: 1; min-width: 0; cursor: pointer;">

            <span class="queue-drag-handle" title="Seret untuk mengubah urutan">${Icons.dotsVertical(14)}</span>

            <span class="queue-item-num">${i + 1}</span>

            <img class="queue-item-cover" src="${t.thumbnail || ''}" alt="">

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

        const qImg = item.querySelector('.queue-item-cover');

        applyTrackThumbnail(qImg, t);

        let queueDropHandled = false;

        item.addEventListener('dragstart', (e) => {
          player._queueDragFrom = actualIdx;
          item.classList.add('dragging');
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = 'move';
            try { e.dataTransfer.setData('text/plain', String(actualIdx)); } catch (err) {}
          }
        });

        item.addEventListener('dragend', () => {
          item.classList.remove('dragging');
          document.querySelectorAll('#queueUpcomingList .queue-item').forEach(el => el.classList.remove('drag-over'));
        });

        item.addEventListener('dragover', (e) => {
          if (player._queueDragFrom === undefined || player._queueDragFrom === null) return;
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
          item.classList.add('drag-over');
        });

        item.addEventListener('dragleave', (e) => {
          if (!item.contains(e.relatedTarget)) item.classList.remove('drag-over');
        });

        item.addEventListener('drop', (e) => {
          e.preventDefault();
          item.classList.remove('drag-over');
          let from = player._queueDragFrom;
          try {
            const raw = e.dataTransfer ? parseInt(e.dataTransfer.getData('text/plain'), 10) : NaN;
            if (Number.isFinite(raw)) from = raw;
          } catch (err) {}
          player._queueDragFrom = null;
          if (Number.isFinite(from) && from !== actualIdx) {
            queueDropHandled = true;
            setTimeout(() => { queueDropHandled = false; }, 320);
            player.moveInQueue(from, actualIdx);
          }
        });

        // Klik seluruh baris kartu untuk memutar lagu yang tepat
        item.addEventListener('click', (e) => {
          if (e.target.closest('.queue-remove-btn')) return;
          if (queueDropHandled) return;
          player.playQueueTrack(t.id, actualIdx);
        });

        const btnRemove = item.querySelector('.queue-remove-btn');
        if (btnRemove) {
          btnRemove.addEventListener('click', (e) => {
            e.stopPropagation();
            player.removeFromQueue(actualIdx);
            showToast(`Dihapus dari antrean: ${t.title}`);
          });
        }

        container.appendChild(item);

      });

      applyQueueFilterToList();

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

            <img class="queue-item-cover" src="${t.thumbnail || ''}" alt="">

            <div class="queue-item-info">

              <div class="queue-item-title">${t.title}</div>

              <div class="queue-item-artist">${t.artist}</div>

            </div>

          </div>

          <div class="queue-item-right">

            <button class="row-action-btn" title="Putar Ulang">${Icons.play(12)}</button>

          </div>

        `;

        const qImg = item.querySelector('.queue-item-cover');

        applyTrackThumbnail(qImg, t);

        item.addEventListener('click', () => player.playTrack(t));

        container.appendChild(item);

      });

    }

    function renderStageQueue() {

      const panel = document.getElementById('stageQueueList');

      if (!panel) return;

      panel.innerHTML = '';

      if ((!player.queue || player.queue.length === 0) && player.currentTrack) {
        player.queue = [player.currentTrack];
        player.queueIndex = 0;
      }

      if (!player.queue || player.queue.length === 0) {

        panel.innerHTML = `
          <div style="color: var(--text-muted); font-size: 13px; padding: 36px 16px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 10px;">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="opacity: 0.6;"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/></svg>
            <span style="font-weight: 600; color: #f1f5f9;">Belum Ada Antrean Musik</span>
            <span style="font-size: 11px; color: #94a3b8; max-width: 220px;">Klik musik di beranda untuk membuat daftar musik baru</span>
          </div>
        `;

        return;

      }

      // Pastikan index antrean selalu sinkron dengan trek yang sedang diputar
      if (player.currentTrack && player.queue && player.queue.length > 0) {
        const matchIdx = player.queue.findIndex(t => (t.id && t.id === player.currentTrack.id) || (t.title && t.title === player.currentTrack.title));
        if (matchIdx >= 0 && matchIdx !== player.queueIndex) {
          player.queueIndex = matchIdx;
        }
      }

      player.queue.forEach((rawTrack, idx) => {

        const t = player.cleanTrack ? player.cleanTrack(rawTrack) : rawTrack;

        const item = document.createElement('div');

        const isNowPlaying = (idx === player.queueIndex) || (player.currentTrack && ((player.currentTrack.id && player.currentTrack.id === t.id) || (player.currentTrack.title && player.currentTrack.title === t.title)));

        const isUpNext = !isNowPlaying && (idx === player.queueIndex + 1);

        item.className = 'queue-item' + (isNowPlaying ? ' active' : '');
        item.style.position = 'relative';
        item.setAttribute('draggable', 'true');
        item.dataset.index = idx;
        item.style.cursor = 'grab';

        item.addEventListener('dragstart', (e) => {
          e.dataTransfer.setData('text/plain', String(idx));
          item.classList.add('dragging');
        });

        item.addEventListener('dragend', () => {
          item.classList.remove('dragging');
          document.querySelectorAll('.queue-item').forEach(el => el.classList.remove('drag-over'));
        });

        item.addEventListener('dragover', (e) => {
          e.preventDefault();
          item.classList.add('drag-over');
        });

        item.addEventListener('dragleave', () => {
          item.classList.remove('drag-over');
        });

        item.addEventListener('drop', (e) => {
          e.preventDefault();
          item.classList.remove('drag-over');
          const fromIdx = parseInt(e.dataTransfer.getData('text/plain'), 10);
          const toIdx = idx;
          if (!isNaN(fromIdx) && fromIdx !== toIdx && player.queue) {
            const moved = player.queue.splice(fromIdx, 1)[0];
            player.queue.splice(toIdx, 0, moved);
            if (player.currentTrack) {
              const mIdx = player.queue.findIndex(x => (x.id && x.id === player.currentTrack.id) || (x.title && x.title === player.currentTrack.title));
              if (mIdx >= 0) player.queueIndex = mIdx;
            }
            renderStageQueue();
            renderQueue(player.queue, player.queueIndex);
            showToast('Urutan antrean diperbarui');
          }
        });

        item.innerHTML = `

          <div class="queue-item-meta" style="flex: 1; min-width: 0; cursor: pointer;">

            <div style="position: relative; width: 40px; height: 40px; flex-shrink: 0;">

              <img class="queue-item-cover" src="${t.thumbnail || ''}" alt="" style="width: 40px; height: 40px; border-radius: 6px; object-fit: cover;">

              ${isNowPlaying ? '<div style="position: absolute; inset: 0; background: rgba(0,0,0,0.55); border-radius: 6px; display: flex; align-items: center; justify-content: center;"><span class="spotify-eq-bars" style="height: 12px;"><span class="spotify-eq-bar"></span><span class="spotify-eq-bar"></span><span class="spotify-eq-bar"></span></span></div>' : ''}

            </div>

            <div class="queue-item-info" style="min-width: 0; flex: 1;">

              <div class="queue-item-title" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; ${isNowPlaying ? 'color: var(--md-sys-color-primary); font-weight: 700;' : ''}">${t.title}</div>

              <div class="queue-item-artist" style="display: flex; align-items: center; gap: 6px;">

                <span style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${t.artist}</span>

                ${isNowPlaying ? '<span style="font-size: 9px; font-weight: 700; background: var(--md-sys-color-primary); color: #000; padding: 2px 7px; border-radius: 999px;">SEDANG DIPUTAR</span>' : (isUpNext ? '<span style="font-size: 9px; font-weight: 700; background: rgba(255,255,255,0.14); color: #fff; padding: 2px 7px; border-radius: 999px;">BERIKUTNYA</span>' : '')}

              </div>

            </div>

          </div>

          <button class="queue-remove-btn" title="Hapus dari antrean" style="background: none; border: none; color: var(--text-muted); padding: 4px 8px; cursor: pointer; border-radius: 6px; font-size: 16px;">&times;</button>

        `;

        const qImg = item.querySelector('.queue-item-cover');

        applyTrackThumbnail(qImg, t);

        item.addEventListener('click', (e) => {
          if (e.target.closest('.queue-remove-btn')) return;
          player.playQueueTrack(t.id, idx);
        });

        const btnRemove = item.querySelector('.queue-remove-btn');

        if (btnRemove) {

          btnRemove.onclick = (e) => {

            e.stopPropagation();

            player.removeFromQueue(idx);

            showToast(`Dihapus dari antrean: ${t.title}`);

          };

        }

        panel.appendChild(item);

      });

      // Render Rekomendasi Terkait Musik Ini di Bawah Antrean Panggung Lirik
      if (typeof currentRadioTracks !== 'undefined' && currentRadioTracks && currentRadioTracks.length > 0) {
        const recSection = document.createElement('div');
        recSection.className = 'stage-queue-rec-section';
        recSection.style.cssText = 'margin-top: 24px; padding-top: 14px; border-top: 1px solid rgba(255,255,255,0.08);';
        recSection.innerHTML = `
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 10px;">
            <span style="font-size:11px; font-weight:700; color:#55f293; letter-spacing:1px; text-transform:uppercase; display:inline-flex; align-items:center; gap:5px;">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="m10 8 6 4-6 4V8z"/></svg> Musik Rekomendasi
            </span>
            <span style="font-size:9px; background:rgba(85,242,147,0.18); color:#55f293; padding:2px 6px; border-radius:4px; font-weight:700;">AUTOPLAY</span>
          </div>
          <div class="stage-rec-items-wrap"></div>
        `;

        const wrap = recSection.querySelector('.stage-rec-items-wrap');
        currentRadioTracks.slice(0, 6).forEach(rt => {
          const rItem = document.createElement('div');
          rItem.className = 'queue-item stage-rec-item';
          rItem.style.cssText = 'cursor: pointer; opacity: 0.9; margin-bottom: 6px;';
          rItem.innerHTML = `
            <div class="queue-item-meta" style="flex: 1; min-width: 0;">
              <img class="queue-item-cover" src="${rt.thumbnail || '/icon-512.png'}" alt="" style="width: 36px; height: 36px; border-radius: 6px; object-fit: cover;">
              <div class="queue-item-info" style="min-width: 0; flex: 1;">
                <div class="queue-item-title" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 12px; font-weight:600;">${rt.title}</div>
                <div class="queue-item-artist" style="font-size: 11px; color: var(--text-muted);">${rt.artist}</div>
              </div>
            </div>
            <button class="row-action-btn btn-rec-add" title="Tambah ke antrean" style="padding: 4px 6px;">${Icons.plus(11)}</button>
          `;
          rItem.querySelector('.queue-item-meta').addEventListener('click', () => {
            player.addToQueueNext(rt);
            player.next();
          });
          rItem.querySelector('.btn-rec-add').addEventListener('click', (e) => {
            e.stopPropagation();
            player.addToQueueEnd(rt);
            renderStageQueue();
            showToast(`Ditambahkan ke antrean: ${rt.title}`);
          });
          wrap.appendChild(rItem);
        });

        panel.appendChild(recSection);
      }

    }

    // =========================================================================
    // SMART TRACK CLICK & AUTO-INSERT LOGIC
    // "saat klik musik maka buat daftar musik baru"
    // "saat aku play musik aku klik musik auto masuk daftar musik setelah"
    // =========================================================================
    async function handleTrackClick(track, contextList, index, forcePlay = false) {
      if (!track && contextList && typeof index === 'number') {
        track = contextList[index];
      }
      if (!track) return;

      const isCurrentTrack = player.currentTrack && (
        (player.currentTrack.id && player.currentTrack.id === track.id) ||
        (player.currentTrack.title && player.currentTrack.title === track.title)
      );

      // 1. Jika lagu yang diklik adalah lagu yang sedang aktif diputar
      if (isCurrentTrack) {
        if (player.isPlaying) {
          if (typeof toggleLyrics === 'function') toggleLyrics(true);
        } else {
          player.resume();
        }
        return;
      }

      // 2. JIKA SEDANG MEMUTAR MUSIK dan BUKAN forcePlay:
      // "saat aku play musik aku klik musik auto masuk daftar musik setelah"
      if (player.isPlaying && player.currentTrack && !forcePlay) {
        player.addToQueueNext(track);
        if (typeof renderQueue === 'function') renderQueue(player.queue, player.queueIndex);
        if (typeof renderStageQueue === 'function') renderStageQueue();
        showToast(`✅ Masuk daftar musik setelah: "${track.title}" (Putar Berikutnya)`);
        return;
      }

      // 3. JIKA TIDAK SEDANG MEMUTAR MUSIK (atau user minta forcePlay / ganti antrean baru):
      // "saat klik musik maka buat daftar musik baru"
      if (contextList && Array.isArray(contextList) && contextList.length > 1) {
        player.setQueue(contextList, typeof index === 'number' && index >= 0 ? index : 0);
      } else {
        player.setQueue([track], 0);
        // Langsung isi kelanjutan antrean dengan lagu-lagu bergenre sama & user favorites yang beragam!
        setTimeout(async () => {
          try {
            const smartRecs = await player.getSmartRecommendations(track.id);
            if (smartRecs && smartRecs.length > 0 && player.queue && player.queue.length <= 1) {
              const extra = smartRecs.filter(t => t.id !== track.id);
              player.queue.push(...extra);
              if (typeof renderQueue === 'function') renderQueue(player.queue, player.queueIndex);
              if (typeof renderStageQueue === 'function') renderStageQueue();
            }
          } catch (e) {}
        }, 300);
      }
      showToast(`🎵 Memutar: "${track.title}" (Daftar Musik Baru)`);
    }
    window.handleTrackClick = handleTrackClick;

    // =========================================================================
    // TRACK CONTEXT MENU / ACTION SHEET ("OPSI TAMBAH DAFTAR MUSIK DKK")
    // Long-press touch / mouse hold & right-click
    // =========================================================================
    const trackContextBackdrop = document.getElementById('trackContextBackdrop');
    const trackContextMenu = document.getElementById('trackContextMenu');
    const ctxTrackCover = document.getElementById('ctxTrackCover');
    const ctxTrackTitle = document.getElementById('ctxTrackTitle');
    const ctxTrackArtist = document.getElementById('ctxTrackArtist');

    let activeCtxTrack = null;
    let activeCtxContext = null;

    function closeTrackContextMenu() {
      if (trackContextMenu) trackContextMenu.classList.remove('active');
      if (trackContextBackdrop) trackContextBackdrop.classList.remove('active');
      activeCtxTrack = null;
      activeCtxContext = null;
    }
    window.closeTrackContextMenu = closeTrackContextMenu;

    if (trackContextBackdrop) {
      trackContextBackdrop.addEventListener('click', closeTrackContextMenu);
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeTrackContextMenu();
    });

    function openTrackContextMenu(x, y, track, contextList) {
      if (!track || !trackContextMenu) return;
      activeCtxTrack = track;
      activeCtxContext = contextList || null;

      if (ctxTrackTitle) ctxTrackTitle.textContent = track.title || 'Judul Lagu';
      if (ctxTrackArtist) ctxTrackArtist.textContent = track.artist || 'Artis';
      if (ctxTrackCover) applyTrackThumbnail(ctxTrackCover, track);

      const isMobile = window.innerWidth <= 768;
      if (!isMobile) {
        const menuWidth = 290;
        const menuHeight = 360;
        let posX = Math.min(x, window.innerWidth - menuWidth - 16);
        let posY = Math.min(y, window.innerHeight - menuHeight - 16);
        if (posX < 12) posX = 12;
        if (posY < 12) posY = 12;
        trackContextMenu.style.left = `${posX}px`;
        trackContextMenu.style.top = `${posY}px`;
      } else {
        trackContextMenu.style.left = '';
        trackContextMenu.style.top = '';
      }

      trackContextMenu.classList.add('active');
      if (trackContextBackdrop) trackContextBackdrop.classList.add('active');
    }
    window.openTrackContextMenu = openTrackContextMenu;

    document.getElementById('ctxPlayNow')?.addEventListener('click', () => {
      const t = activeCtxTrack;
      const ctx = activeCtxContext;
      closeTrackContextMenu();
      if (t) handleTrackClick(t, ctx, 0, true);
    });

    document.getElementById('ctxPlayNext')?.addEventListener('click', () => {
      const t = activeCtxTrack;
      closeTrackContextMenu();
      if (t) {
        player.addToQueueNext(t);
        if (typeof renderQueue === 'function') renderQueue(player.queue, player.queueIndex);
        if (typeof renderStageQueue === 'function') renderStageQueue();
        showToast(`⏭️ Masuk antrean berikutnya: "${t.title}"`);
      }
    });

    document.getElementById('ctxAddToQueueEnd')?.addEventListener('click', () => {
      const t = activeCtxTrack;
      closeTrackContextMenu();
      if (t) {
        player.addToQueueEnd(t);
        if (typeof renderQueue === 'function') renderQueue(player.queue, player.queueIndex);
        if (typeof renderStageQueue === 'function') renderStageQueue();
        showToast(`➕ Ditambahkan ke akhir antrean: "${t.title}"`);
      }
    });

    document.getElementById('ctxAddToPlaylist')?.addEventListener('click', () => {
      const t = activeCtxTrack;
      closeTrackContextMenu();
      if (t && typeof openAddToPlaylistModal === 'function') {
        openAddToPlaylistModal(t);
      }
    });

    document.getElementById('ctxCreateNewPlaylist')?.addEventListener('click', () => {
      const t = activeCtxTrack;
      closeTrackContextMenu();
      if (!t) return;
      const defName = `${t.title} Mix`;
      const name = prompt('Nama playlist baru:', defName);
      if (name && name.trim()) {
        const pl = player.createPlaylist(name.trim(), `Dibuat dari lagu ${t.title} - ${t.artist}`);
        player.addTrackToPlaylist(pl.id, t);
        player.saveLibraryData();
        refreshSidebars();
        showToast(`✅ Playlist "${pl.name}" berhasil dibuat dengan lagu "${t.title}"`);
      }
    });

    document.getElementById('ctxViewLyrics')?.addEventListener('click', () => {
      const t = activeCtxTrack;
      closeTrackContextMenu();
      if (t) {
        if (player.currentTrack && player.currentTrack.id === t.id) {
          if (typeof toggleLyrics === 'function') toggleLyrics(true);
        } else {
          handleTrackClick(t, [t], 0, true);
          if (typeof toggleLyrics === 'function') toggleLyrics(true);
        }
      }
    });

    document.getElementById('btnLyricsWatchVideo')?.addEventListener('click', () => {
      const t = player.currentTrack;
      if (!t) {
        showToast('Putar lagu terlebih dahulu untuk melihat MV.');
        return;
      }
      if (typeof switchLyricsToVideoMode === 'function') switchLyricsToVideoMode(t);
    });

    document.getElementById('ctxWatchVideo')?.addEventListener('click', () => {
      const t = activeCtxTrack;
      closeTrackContextMenu();
      if (t) {
        if (!player.currentTrack || player.currentTrack.id !== t.id) {
          handleTrackClick(t, [t], 0, true);
        }
        if (typeof switchLyricsToVideoMode === 'function') switchLyricsToVideoMode(t);
      }
    });

    document.getElementById('ctxViewArtist')?.addEventListener('click', () => {
      const t = activeCtxTrack;
      closeTrackContextMenu();
      if (t && t.artist && typeof openArtistProfile === 'function') {
        openArtistProfile(t.artist);
      }
    });

    document.getElementById('ctxDownloadTrack')?.addEventListener('click', () => {
      const t = activeCtxTrack;
      closeTrackContextMenu();
      if (t && typeof downloadTrack === 'function') {
        downloadTrack(t);
      }
    });

    function attachTrackContextMenu(element, track, getContextTracks) {
      if (!element || !track) return;

      element.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const ctx = typeof getContextTracks === 'function' ? getContextTracks() : null;
        openTrackContextMenu(e.clientX, e.clientY, track, ctx);
      });

      let pressTimer = null;
      let startX = 0;
      let startY = 0;
      let isLongPressed = false;

      const handlePressStart = (e) => {
        const pt = e.touches ? e.touches[0] : e;
        startX = pt.clientX;
        startY = pt.clientY;
        isLongPressed = false;

        if (pressTimer) clearTimeout(pressTimer);
        pressTimer = setTimeout(() => {
          isLongPressed = true;
          if (navigator.vibrate) {
            try { navigator.vibrate(40); } catch (_) {}
          }
          const ctx = typeof getContextTracks === 'function' ? getContextTracks() : null;
          openTrackContextMenu(startX, startY, track, ctx);
        }, 450);
      };

      const handlePressMove = (e) => {
        if (!pressTimer) return;
        const pt = e.touches ? e.touches[0] : e;
        const dist = Math.hypot(pt.clientX - startX, pt.clientY - startY);
        if (dist > 10) {
          clearTimeout(pressTimer);
          pressTimer = null;
        }
      };

      const handlePressEnd = (e) => {
        if (pressTimer) {
          clearTimeout(pressTimer);
          pressTimer = null;
        }
        if (isLongPressed) {
          e.preventDefault();
          e.stopPropagation();
          isLongPressed = false;
        }
      };

      element.addEventListener('touchstart', handlePressStart, { passive: true });
      element.addEventListener('touchmove', handlePressMove, { passive: true });
      element.addEventListener('touchend', handlePressEnd);
      element.addEventListener('touchcancel', handlePressEnd);

      element.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        handlePressStart(e);
      });
      element.addEventListener('mousemove', handlePressMove);
      element.addEventListener('mouseup', handlePressEnd);
      element.addEventListener('mouseleave', handlePressEnd);
    }
    window.attachTrackContextMenu = attachTrackContextMenu;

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

    // 4. Download Feature with Multi-Queue, Circular Progress & xN Badge
    const downloadQueue = [];
    let isProcessingDownloads = false;

    function queueDownloadTrack(track) {
      if (!track || !track.id) return;
      if (downloadQueue.some(t => t.id === track.id)) {
        showToast(`"${track.title}" sudah ada di antrean unduhan.`);
        return;
      }
      downloadQueue.push(track);
      updateDownloadQueueUI();
      showToast(`Ditambahkan ke antrean: "${track.title}" (${downloadQueue.length} antrean)`);
      processNextDownload();
    }

    function updateDownloadQueueUI(activeProgressPercent = 0) {
      const qLen = downloadQueue.length;
      const currentTrack = downloadQueue[0];

      // Update semua tombol download di tabel, panggung, dan dock
      document.querySelectorAll('.btn-dock-download, #icon-nav-downloads, #btnDownloadsNav, #btnLyricsDownload, #btnMobileDockDl, .btn-dl').forEach(btn => {
        let badge = btn.querySelector('.download-queue-badge');
        let circleSvg = btn.querySelector('.download-circle-svg');

        if (qLen > 0) {
          if (!badge && !btn.classList.contains('btn-dl')) {
            badge = document.createElement('span');
            badge.className = 'download-queue-badge';
            btn.appendChild(badge);
          }
          if (badge) {
            badge.textContent = `x${qLen}`;
            badge.style.display = 'block';
          }

          if (!circleSvg) {
            circleSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            circleSvg.setAttribute('class', 'download-circle-svg');
            circleSvg.setAttribute('viewBox', '0 0 36 36');
            circleSvg.innerHTML = `
              <circle class="download-circle-track" cx="18" cy="18" r="15.915"></circle>
              <circle class="download-circle-bar" cx="18" cy="18" r="15.915"></circle>
            `;
            btn.classList.add('download-progress-wrap');
            btn.appendChild(circleSvg);
          }
          const bar = circleSvg.querySelector('.download-circle-bar');
          if (bar) {
            const offset = Math.max(0, Math.min(100, 100 - activeProgressPercent));
            bar.style.strokeDashoffset = offset;
          }
        } else {
          if (badge) badge.style.display = 'none';
          if (circleSvg) circleSvg.remove();
          btn.classList.remove('download-progress-wrap');
        }
      });

      // Update counter unduhan di sidebar
      const dlCountEl = document.getElementById('downloadCount');
      if (dlCountEl && qLen > 0) dlCountEl.textContent = `+${qLen}`;
    }

    async function processNextDownload() {
      if (isProcessingDownloads || downloadQueue.length === 0) return;
      isProcessingDownloads = true;
      const track = downloadQueue[0];

      let currentPct = 12;
      updateDownloadQueueUI(currentPct);
      const progressTimer = setInterval(() => {
        if (currentPct < 90) {
          currentPct += Math.floor(Math.random() * 8) + 4;
          updateDownloadQueueUI(currentPct);
        }
      }, 300);

      try {
        let streamParam = '';
        if (window.player && player.resolvedCache && player.resolvedCache.has(track.id)) {
          const cached = player.resolvedCache.get(track.id);
          if (cached && cached.streamUrl) {
            streamParam = `&stream_url=${encodeURIComponent(cached.streamUrl)}`;
          }
        }
        const res = await fetch(`/api/download?id=${encodeURIComponent(track.id)}&title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}&duration=${encodeURIComponent(track.duration || '')}&thumbnail=${encodeURIComponent(track.thumbnail || '')}${streamParam}`);
        clearInterval(progressTimer);
        updateDownloadQueueUI(100);

        const data = await res.json();
        if (data.file_name) {
          const lrcNotice = data.has_lyrics ? ' + Lirik .lrc tersimpan!' : '';
          showToast(`Berhasil diunduh: "${track.title}" (${(data.file_size / (1024*1024)).toFixed(1)} MB)${lrcNotice}`);
          loadDownloads();
          downloadQueue.shift();
        } else {
          const errDetail = data.error || 'Server tidak dapat mengekstrak stream audio YouTube.';
          showToast(`Gagal unduh "${track.title}": ${errDetail} (Bisa dicoba lagi)`, 4000);
          console.error(`[Download Failure] "${track.title}":`, errDetail);
          downloadQueue.shift();
        }
      } catch (err) {
        clearInterval(progressTimer);
        showToast(`Gagal unduh "${track.title}": Masalah jaringan (${err.message})`, 4000);
        downloadQueue.shift();
      } finally {
        isProcessingDownloads = false;
        updateDownloadQueueUI(0);
        if (downloadQueue.length > 0) {
          setTimeout(processNextDownload, 500);
        }
      }
    }

    async function downloadTrack(track) {
      queueDownloadTrack(track);
    }

    async function loadDownloads() {
      try {
        const res = await fetch('/api/downloads');
        const data = await res.json();
        const list = data.downloads || [];
        const dlCounter = document.getElementById('downloadCount');
        if (dlCounter) dlCounter.textContent = list.length;
        const tbody = document.getElementById('downloadsTableBody');
        if (!tbody) return;
        tbody.innerHTML = '';
        if (list.length === 0) {
          tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 30px;">Belum ada lagu yang diunduh. Tekan ikon unduh pada trek untuk menyimpan audio & lirik offline!</td></tr>';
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
                <img class="track-cover-mini" src="${t.thumbnail}" alt="" onerror="this.src='https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=120'">
              </div>
              <div>
                <div class="track-name-bold">${t.title}</div>
                <div class="track-artist-muted">${t.artist} ${t.has_lyrics ? '<span style="display:inline-block; margin-left:6px; font-size:10px; background:#55f29322; color:#55f293; padding:1px 6px; border-radius:999px; font-weight:600;">Lirik .lrc</span>' : ''}</div>
              </div>
            </td>
            <td class="track-time-cell">${(t.file_size / (1024*1024)).toFixed(1)} MB</td>
            <td class="track-actions-cell" style="display: flex; gap: 6px; align-items: center; justify-content: flex-end;">
              <button class="row-action-btn btn-play-row" title="Putar">${Icons.play(12)}</button>
              <button class="row-action-btn btn-del-download" title="Hapus Unduhan & Lirik" style="color: #ff5c7c;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
            </td>
          `;
          tr.querySelector('.btn-play-row').addEventListener('click', (e) => {
            e.stopPropagation();
            handleTrackClick(t, list, i);
          });
          tr.querySelector('.btn-del-download').addEventListener('click', async (e) => {
            e.stopPropagation();
            if (confirm(`Hapus unduhan "${t.title}" beserta file audio dan lirik (.lrc)?`)) {
              await fetch(`/api/downloads/delete?id=${encodeURIComponent(t.id)}`, { method: 'POST' });
              showToast(`Unduhan "${t.title}" berhasil dihapus.`);
              loadDownloads();
            }
          });
          tr.addEventListener('click', (e) => {
            if (e.target.closest('.row-action-btn, .artist-link, a, button')) return;
            handleTrackClick(t, list, i);
          });
          attachTrackContextMenu(tr, t, () => list);
          tbody.appendChild(tr);
        });
        const metaEl = document.getElementById('downloadStorageMeta');
        if (metaEl) metaEl.textContent = `${list.length} lagu tersimpan • ${totalMb.toFixed(1)} MB penyimpanan lokal (Audio + Lirik Synchronized)`;
      } catch (e) {}
    }

    // 5. Lyrics & LRC Export

    // Smart AI Fuzzy Song & Lyrics Normalizer (Handles re-uploaded titles like "Naif - Dimana Aku Di Sini")
    function smartCleanMusicTitleAndArtist(rawTitle = '', rawArtist = '') {
      let t = rawTitle || '';
      let a = rawArtist || '';

      // 1. Remove bracketed / noise tags: [Official Audio], (Music Video), (HQ), (Reupload), etc.
      t = t.replace(/\s*(\(|\[)(official|music\s*video|audio|lyrics?|lirik|video|mv|hq|hd|remastered|re-?upload|live|cover|visualizer|topic).*?(\)|\])/gi, '');
      t = t.replace(/\s*(\(|\[)\d{4}(\)|\])/g, '');

      // 2. Extract split "Artist - Title" embedded in re-uploaded titles
      if (t.includes(' - ')) {
        const parts = t.split(' - ');
        if (parts.length >= 2) {
          const possibleArtist = parts[0].trim();
          const possibleTitle = parts.slice(1).join(' - ').trim();
          if (!a || a.toLowerCase().includes('topic') || a.toLowerCase() === 'various artists' || possibleArtist.toLowerCase().includes(a.toLowerCase())) {
            a = possibleArtist;
            t = possibleTitle;
          }
        }
      }

      // 3. Fix common Indonesian word joins & typos (e.g. "dimana" -> "di mana", "disini" -> "di sini")
      t = t.replace(/\bdimana\b/gi, 'di mana');
      t = t.replace(/\bdisini\b/gi, 'di sini');

      // 4. Clean artist features
      a = a.replace(/- Topic$/i, '').trim();
      if (a.includes(',')) a = a.split(',')[0].trim();
      if (a.includes('&')) a = a.split('&')[0].trim();
      if (a.toLowerCase().includes('feat.')) a = a.split(/feat\./i)[0].trim();
      if (a.toLowerCase().includes('ft.')) a = a.split(/ft\./i)[0].trim();

      return { title: t.trim(), artist: a.trim() };
    }

    async function loadLyricsForTrack(track) {
      if (typeof loadChordsForTrack === 'function') loadChordsForTrack(track);
      if (typeof updateAiSongContext === 'function') updateAiSongContext();
      const container = document.getElementById('lyricsStreamViewport');
      if (container) {
        container.innerHTML = '<div style="text-align: center; color: var(--text-muted); padding-top: 100px;">Mengambil lirik multi-tier & terjemahan cerdas...</div>';
      }

      // 1. Cek lirik manual tersimpan
      if (track?.id) {
        const savedManual = localStorage.getItem('aster_manual_lyrics_' + track.id);
        if (savedManual) {
          try {
            currentLyricsDoc = JSON.parse(savedManual);
            lyricsEngine.setDocument(currentLyricsDoc, track);
            checkAndTranslateLyrics(currentLyricsDoc);
            return;
          } catch (e) {}
        }
      }

      try {
        const cleaned = smartCleanMusicTitleAndArtist(track.title, track.artist);
        const cleanTitle = cleaned.title;
        let artistName = cleaned.artist;

        const durSec = parseDurationSec(track.duration) || 0;
        const targetLang = localStorage.getItem('aster_lyrics_lang') || 'id';

        // Prioritas Khusus: Lagu Slank "I Miss U But I Hate U" (Gunakan lirik asli Slank dari LRCLIB)
        const isSlankMissU = /slank/i.test(artistName || track.artist || '') && /miss\s*(u|you)/i.test(cleanTitle || track.title || '');
        if (isSlankMissU) {
          try {
            const sRes = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent('Slank I Miss U But I Hate U')}`);
            if (sRes.ok) {
              const sData = await sRes.json();
              const slankCand = Array.isArray(sData) ? sData.find(x => /slank/i.test(x.artistName || '') && x.syncedLyrics && (x.syncedLyrics.includes('tinggi') || x.syncedLyrics.includes('sehatku'))) : null;
              if (slankCand && slankCand.syncedLyrics) {
                currentLyricsDoc = {
                  id: slankCand.id,
                  title: 'I Miss U But I Hate U',
                  artist: 'Slank',
                  album: slankCand.albumName || 'I Slank U',
                  synced: true,
                  source: 'lrclib_slank_verified',
                  lines: parseLrcLines(slankCand.syncedLyrics)
                };
                lyricsEngine.setDocument(currentLyricsDoc, track);
                checkAndTranslateLyrics(currentLyricsDoc);
                return;
              }
            }
          } catch (e) {}
        }

        // Direct local/backend lyrics call with integer seconds
        let res = await fetch(`/api/lyrics?title=${encodeURIComponent(cleanTitle)}&artist=${encodeURIComponent(artistName)}&duration=${durSec}&targetLang=${targetLang}&id=${encodeURIComponent(track.id || '')}${lyricsSourceQuerySuffix(track)}`);
        if (res.ok) {
          const docCandidate = await res.json();
          // Pastikan lirik bukan lirik asing yang salah artisnya
          const isInvalidForeign = isSlankMissU && docCandidate.lines && docCandidate.lines.some(l => /cannot sold out|be ur sacrifice/i.test(l.text));
          if (!isInvalidForeign && docCandidate.lines && docCandidate.lines.length > 0) {
            currentLyricsDoc = docCandidate;
            lyricsEngine.setDocument(currentLyricsDoc, track);
            checkAndTranslateLyrics(currentLyricsDoc);
            return;
          }
        }

        // Try variation search with unspaced title if contains "di mana" or "di sini"
        const altTitle = cleanTitle.replace(/di mana/gi, 'dimana').replace(/di sini/gi, 'disini');
        if (altTitle !== cleanTitle) {
          let resAlt = await fetch(`/api/lyrics?title=${encodeURIComponent(altTitle)}&artist=${encodeURIComponent(artistName)}&duration=${durSec}&targetLang=${targetLang}&id=${encodeURIComponent(track.id || '')}${lyricsSourceQuerySuffix(track)}`);
          if (resAlt.ok) {
            const docAlt = await resAlt.json();
            if (docAlt && docAlt.lines && docAlt.lines.length > 0) {
              currentLyricsDoc = docAlt;
              lyricsEngine.setDocument(currentLyricsDoc, track);
              checkAndTranslateLyrics(currentLyricsDoc);
              return;
            }
          }
        }

        // Fallback 1: Search candidate lyrics from candidates endpoint
        try {
          const candRes = await fetch(`/api/lyrics/candidates?title=${encodeURIComponent(cleanTitle)}&artist=${encodeURIComponent(artistName)}${lyricsSourceQuerySuffix(track)}`);
          if (candRes.ok) {
            const candidates = await candRes.json();
            const candList = Array.isArray(candidates) ? candidates : (candidates.candidates || candidates.results || []);
            const best = candList.find(c => (Array.isArray(c.lines) && c.lines.length) || c.syncedLyrics || c.plainLyrics) || candList[0];
            if (best) {
              if (Array.isArray(best.lines) && best.lines.length) {
                currentLyricsDoc = {
                  id: best.id || 'cand_' + track.id,
                  title: best.title || best.trackName || track.title,
                  artist: best.artist || best.artistName || track.artist,
                  album: best.album || best.albumName || '',
                  synced: !!best.synced || !!best.is_word_synced || !!best.syncedLyrics,
                  source: best.provider || 'candidate',
                  provider: best.provider || '',
                  provider_id: best.provider_id || '',
                  provider_url: best.provider_url || null,
                  timing: best.timing || (best.is_word_synced ? 'word' : (best.synced ? 'line' : 'plain')),
                  is_word_synced: !!best.is_word_synced,
                  has_translation: !!best.has_translation,
                  has_romanization: !!best.has_romanization,
                  lines: best.lines
                };
                if (best.provider_id) lyricsRememberTrackProvider(track, best.provider_id);
              } else if (best.syncedLyrics || best.plainLyrics) {
                currentLyricsDoc = {
                  id: best.id || 'cand_' + track.id,
                  title: best.trackName || track.title,
                  artist: best.artistName || track.artist,
                  album: best.albumName || '',
                  synced: !!best.syncedLyrics,
                  source: 'lrclib_candidate',
                  lines: best.syncedLyrics ? parseLrcLines(best.syncedLyrics) : parsePlainLines(best.plainLyrics)
                };
              } else {
                lyricsEngine.setDocument(null, track);
                return;
              }
              lyricsEngine.setDocument(currentLyricsDoc, track);
              checkAndTranslateLyrics(currentLyricsDoc);
              return;
            }
          }
        } catch (e) {}

        // Fallback 2: Direct LRCLIB HTTPS query
        try {
          const lrclibRes = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(cleanTitle + ' ' + artistName)}`);
          if (lrclibRes.ok) {
            const items = await lrclibRes.json();
            if (Array.isArray(items) && items.length > 0) {
              const syncedItem = items.find(x => x.syncedLyrics) || items[0];
              if (syncedItem && (syncedItem.syncedLyrics || syncedItem.plainLyrics)) {
                currentLyricsDoc = {
                  id: syncedItem.id,
                  title: syncedItem.trackName || track.title,
                  artist: syncedItem.artistName || track.artist,
                  album: syncedItem.albumName || '',
                  synced: !!syncedItem.syncedLyrics,
                  source: 'lrclib_direct',
                  lines: syncedItem.syncedLyrics ? parseLrcLines(syncedItem.syncedLyrics) : parsePlainLines(syncedItem.plainLyrics)
                };
                lyricsEngine.setDocument(currentLyricsDoc, track);
                checkAndTranslateLyrics(currentLyricsDoc);
                return;
              }
            }
          }
        } catch (e) {}

        currentLyricsDoc = null;
        lyricsEngine.setDocument(null, track);
      } catch (e) {
        currentLyricsDoc = null;
        lyricsEngine.setDocument(null, track);
      }
    }

    function parseLrcLines(lrcText) {
      if (!lrcText) return [];
      const lines = [];
      const regex = /\[(\d{2}):(\d{2})(?:\.(\d{2,3}))?\](.*)/;
      lrcText.split('\n').forEach(raw => {
        const m = raw.match(regex);
        if (m) {
          const min = parseInt(m[1], 10);
          const sec = parseInt(m[2], 10);
          const ms = m[3] ? (m[3].length === 2 ? parseInt(m[3], 10) * 10 : parseInt(m[3], 10)) : 0;
          const timeMs = (min * 60 + sec) * 1000 + ms;
          const text = m[4].trim();
          if (text) lines.push({ time: timeMs, text });
        }
      });
      return lines;
    }

    function parsePlainLines(plainText) {
      if (!plainText) return [];
      return plainText.split('\n')
        .map(t => t.trim())
        .filter(t => t.length > 0)
        .map((text, i) => ({ time: i * 4000, text }));
    }

    async function checkAndTranslateLyrics(doc, optionalTargetLang = null) {
      if (!doc || !doc.lines || doc.lines.length === 0) return;
      const isBilingualEnabled = localStorage.getItem('aster_bilingual_enabled') !== 'false';
      if (!isBilingualEnabled) return;

      const userTargetLang = optionalTargetLang || localStorage.getItem('aster_lyrics_lang') || 'id';
      const hasTrans = doc.lines.some(l => l.translated_text && l.translated_text.trim().length > 0);
      if (hasTrans && !optionalTargetLang) return;

      // Deteksi bahasa asal lagu secara otomatis
      const validLines = doc.lines.filter(l => l.text && l.text.trim().length > 0);
      if (validLines.length === 0) return;

      const sampleText = validLines.slice(0, 10).map(l => l.text.toLowerCase()).join(' ');
      const idKeywords = ['aku', 'kau', 'kamu', 'kita', 'dia', 'mereka', 'dan', 'yang', 'di', 'ini', 'itu', 'bisa', 'tak', 'hati', 'cinta', 'lagi', 'saat', 'seperti', 'selalu', 'ada'];
      const isIndonesian = idKeywords.some(kw => sampleText.includes(` ${kw} `) || sampleText.startsWith(`${kw} `));

      let srcLang = isIndonesian ? 'id' : 'en';
      let tgtLang = userTargetLang;
      // Jika lagu Bahasa Indonesia dan target disetel ke 'id', tampilkan terjemahan 'en' untuk dwibahasa simultan
      if (isIndonesian && tgtLang === 'id') {
        tgtLang = 'en';
      }

      // Auto-Fallback Translation Function with ismalzikri/free-translate-api + Google Clients5 + GTX + MyMemory
      async function translateBatchWithFallback(batchJoined, src, tgt) {
        let resText = '';

        // TIER 1: ismalzikri/free-translate-api (if custom mirror configured in settings)
        const freeEndpoint = localStorage.getItem('rushtify_free_translate_endpoint');
        if (freeEndpoint) {
          try {
            const r0 = await fetch(freeEndpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ text: batchJoined, to: tgt }),
              signal: AbortSignal.timeout(1800)
            });
            if (r0.ok) {
              const d0 = await r0.json();
              if (d0 && (d0.translatedText || d0.text)) {
                resText = d0.translatedText || d0.text;
                return resText;
              }
            }
          } catch (e) {}
        }

        // TIER 2: Google Chrome Extension API (clients5.google.com) - Ultra high rate limit & zero 429
        if (!resText) {
          try {
            const c5Url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${src}&tl=${tgt}&q=${encodeURIComponent(batchJoined)}`;
            const r1 = await fetch(c5Url, { signal: AbortSignal.timeout(3000) });
            if (r1.ok) {
              const d1 = await r1.json();
              if (Array.isArray(d1) && Array.isArray(d1[0]) && typeof d1[0][0] === 'string') {
                resText = d1[0][0];
                return resText;
              }
            }
          } catch (e) {}
        }

        // TIER 3: Google Translate GTX Web API
        if (!resText) {
          try {
            const gUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${src}&tl=${tgt}&dt=t&q=${encodeURIComponent(batchJoined)}`;
            const r2 = await fetch(gUrl, { signal: AbortSignal.timeout(3500) });
            if (r2.ok) {
              const d2 = await r2.json();
              if (Array.isArray(d2[0])) {
                resText = d2[0].map(item => item[0]).join('');
                return resText;
              }
            }
          } catch (e) {}
        }

        // TIER 4: MyMemory API (Final Fallback)
        if (!resText) {
          try {
            const memUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(batchJoined)}&langpair=${src}|${tgt}`;
            const r3 = await fetch(memUrl, { signal: AbortSignal.timeout(4000) });
            if (r3.ok) {
              const d3 = await r3.json();
              if (d3.responseData && d3.responseData.translatedText) {
                const tr = d3.responseData.translatedText;
                if (!tr.startsWith('MYMEMORY WARNING') && !tr.contains('INVALID SOURCE')) {
                  resText = tr;
                  return resText;
                }
              }
            }
          } catch (e) {}
        }

        return resText;
      }

      // Bagi per batch 15 baris agar cepat dan bebas rate-limit
      const batchSize = 15;
      for (let i = 0; i < validLines.length; i += batchSize) {
        const batch = validLines.slice(i, i + batchSize);
        const batchJoined = batch.map(l => l.text.trim()).join(' \n ');
        const translatedText = await translateBatchWithFallback(batchJoined, srcLang, tgtLang);

        // Terapkan hasil terjemahan langsung ke baris dokumen lirik
        if (translatedText) {
          const splitTrans = translatedText.split('\n').map(s => s.trim());
          batch.forEach((line, bIdx) => {
            const tr = splitTrans[bIdx];
            if (tr && tr.toLowerCase() !== line.text.trim().toLowerCase()) {
              line.translated_text = tr;
            }
          });
          lyricsEngine.render();
        }
      }
    }

 // ===== FITUR BARU: KARTU LIRIK (SHARE CARD 1080x1350) =====

 const lyricCardState = { blob: null, filename: 'rushtify-lyric-card.png', url: null };

 function lyricCardWrapText(ctx, text, maxWidth) {
 const words = String(text || '').split(/\s+/).filter(Boolean);
 const out = [];
 let current = '';
 words.forEach((w) => {
 const candidate = current ? current + ' ' + w : w;
 if (ctx.measureText(candidate).width > maxWidth && current) {
 out.push(current);
 current = w;
 } else {
 current = candidate;
 }
 });
 if (current) out.push(current);
 return out;
 }

 function lyricCardLoadArt(url) {
 return new Promise((resolve) => {
 if (!url) return resolve(null);
 const timer = setTimeout(() => resolve(null), 4000);
 fetch(url, { mode: 'cors', credentials: 'omit' })
 .then((r) => (r.ok ? r.blob() : null))
 .then((blob) => (blob ? createImageBitmap(blob) : null))
 .then((bmp) => { clearTimeout(timer); resolve(bmp); })
 .catch(() => { clearTimeout(timer); resolve(null); });
 });
 }

 function lyricCardTime(sec) {
 const total = Math.max(0, Math.floor(Number(sec) || 0));
 const m = Math.floor(total / 60);
 const s = total % 60;
 return m + ':' + (s < 10 ? '0' : '') + s;
 }

 async function buildLyricCardCanvas() {
 const W = 1080;
 const H = 1350;
 const canvas = document.createElement('canvas');
 canvas.width = W;
 canvas.height = H;
 const ctx = canvas.getContext('2d');
 const track = player.currentTrack || {};
 const title = track.title || currentLyricsDoc?.title || 'Lagu Tanpa Judul';
 const artist = track.artist || currentLyricsDoc?.artist || 'Artis Tidak Dikenal';

 // Latar gradien gelap dengan aksen ungu/biru khas Rushtify.
 const bg = ctx.createLinearGradient(0, 0, W, H);
 bg.addColorStop(0, '#141026');
 bg.addColorStop(0.55, '#1d1535');
 bg.addColorStop(1, '#2b1b45');
 ctx.fillStyle = bg;
 ctx.fillRect(0, 0, W, H);

 const glow = ctx.createRadialGradient(W * 0.22, H * 0.16, 40, W * 0.22, H * 0.16, 620);
 glow.addColorStop(0, 'rgba(124, 92, 255, 0.42)');
 glow.addColorStop(1, 'rgba(124, 92, 255, 0)');
 ctx.fillStyle = glow;
 ctx.fillRect(0, 0, W, H);

 const glow2 = ctx.createRadialGradient(W * 0.86, H * 0.72, 30, W * 0.86, H * 0.72, 560);
 glow2.addColorStop(0, 'rgba(56, 189, 248, 0.18)');
 glow2.addColorStop(1, 'rgba(56, 189, 248, 0)');
 ctx.fillStyle = glow2;
 ctx.fillRect(0, 0, W, H);

 // Bingkai tipis
 ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
 ctx.lineWidth = 3;
 ctx.strokeRect(36, 36, W - 72, H - 72);

 // Wordmark
 ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
 ctx.font = '700 34px "Segoe UI", system-ui, -apple-system, Roboto, sans-serif';
 ctx.textAlign = 'center';
 ctx.fillText('RUSHTIFY', W / 2, 118);
 ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
 ctx.font = '500 22px "Segoe UI", system-ui, -apple-system, Roboto, sans-serif';
 ctx.fillText('MUSIC  •  LYRICS  •  MOMENT', W / 2, 154);

 // Sampul berbentuk lingkaran
 const art = await lyricCardLoadArt(track.thumbnail);
 const cx = W / 2;
 const cy = 400;
 const r = 260;
 ctx.save();
 ctx.beginPath();
 ctx.arc(cx, cy, r, 0, Math.PI * 2);
 ctx.closePath();
 ctx.clip();
 if (art) {
 const scale = Math.max((r * 2) / art.width, (r * 2) / art.height);
 const dw = art.width * scale;
 const dh = art.height * scale;
 ctx.drawImage(art, cx - dw / 2, cy - dh / 2, dw, dh);
 } else {
 const artGrad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
 artGrad.addColorStop(0, '#3b2a63');
 artGrad.addColorStop(1, '#1f6f8b');
 ctx.fillStyle = artGrad;
 ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
 ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
 ctx.font = '700 190px "Segoe UI", system-ui, sans-serif';
 ctx.textAlign = 'center';
 ctx.textBaseline = 'middle';
 ctx.fillText((title || 'R').trim().charAt(0).toUpperCase() || 'R', cx, cy + 8);
 ctx.textBaseline = 'alphabetic';
 }
 ctx.restore();
 ctx.beginPath();
 ctx.arc(cx, cy, r, 0, Math.PI * 2);
 ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
 ctx.lineWidth = 6;
 ctx.stroke();

 // Judul & artis
 ctx.textAlign = 'center';
 ctx.fillStyle = '#ffffff';
 ctx.font = '700 52px "Segoe UI", system-ui, -apple-system, Roboto, sans-serif';
 const titleLines = lyricCardWrapText(ctx, title, 860).slice(0, 2);
 let y = 726;
 titleLines.forEach((line) => { ctx.fillText(line, W / 2, y); y += 62; });

 ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
 ctx.font = '500 30px "Segoe UI", system-ui, -apple-system, Roboto, sans-serif';
 ctx.fillText(lyricCardWrapText(ctx, artist, 820)[0] || '', W / 2, y + 6);

 // Kutipan lirik aktif (1 baris sebelum, aktif, 2 baris sesudah)
 const docLines = (currentLyricsDoc && Array.isArray(currentLyricsDoc.lines)) ? currentLyricsDoc.lines : [];
 let activeIdx = lyricsEngine && lyricsEngine.activeIndex >= 0 ? lyricsEngine.activeIndex : 0;
 if (!docLines.length) {
 activeIdx = 0;
 }
 const excerpt = [];
 if (docLines.length) {
 const from = Math.max(0, activeIdx - 1);
 const to = Math.min(docLines.length, activeIdx + 3);
 for (let i = from; i < to; i++) {
 excerpt.push({ text: docLines[i].text || '', active: i === activeIdx });
 }
 } else {
 excerpt.push({ text: '♪ Instrumental ♪', active: true });
 }

 let lineY = 900;
 ctx.textAlign = 'center';
 excerpt.forEach((row) => {
 const isActive = row.active;
 ctx.fillStyle = isActive ? '#ffffff' : 'rgba(255, 255, 255, 0.42)';
 ctx.font = (isActive ? '700 ' : '500 ') + (isActive ? 46 : 40) + 'px "Segoe UI", system-ui, -apple-system, Roboto, sans-serif';
 const wrapped = lyricCardWrapText(ctx, row.text || ' ', 900).slice(0, 2);
 wrapped.forEach((l) => {
 ctx.fillText(l, W / 2, lineY);
 lineY += isActive ? 60 : 52;
 });
 lineY += isActive ? 18 : 10;
 });

 // Footer: posisi waktu + brand
 const footerY = H - 96;
 ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
 ctx.font = '600 24px "Segoe UI", system-ui, -apple-system, Roboto, sans-serif';
 ctx.textAlign = 'left';
 ctx.fillText(lyricCardTime(player.audio ? player.audio.currentTime : 0) + ' / ' + lyricCardTime(player.audio ? player.audio.duration : 0), 90, footerY);

 ctx.textAlign = 'right';
 ctx.fillText('dibuat dengan Rushtify', W - 90, footerY);

 ctx.textAlign = 'center';
 ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
 ctx.fillRect(W / 2 - 180, footerY - 46, 360, 2);

 return canvas;
 }

 async function openLyricCard() {
 const modal = document.getElementById('modalLyricCard');
 const status = document.getElementById('lyricCardStatus');
 const preview = document.getElementById('lyricCardPreview');
 const btnDown = document.getElementById('btnDownloadLyricCard');
 const btnShare = document.getElementById('btnShareLyricCardNow');
 if (!modal) return;

 if (modal.classList.contains('show')) {
 closeModals();
 return;
 }

 modal.classList.add('show');
 if (status) status.textContent = 'Menyiapkan kartu lirik...';
 if (preview) { preview.style.display = 'none'; preview.removeAttribute('src'); }
 if (btnDown) btnDown.disabled = true;
 if (btnShare) btnShare.disabled = true;

 try {
 const canvas = await buildLyricCardCanvas();
 const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png', 0.95));
 if (!blob) throw new Error('Canvas kosong');
 lyricCardState.blob = blob;
 const cleanName = (player.currentTrack?.title || 'Rushtify').replace(/[^\w\- ]+/g, '').trim().slice(0, 60) || 'Rushtify';
 lyricCardState.filename = 'Rushtify - ' + cleanName + ' - Kartu Lirik.png';
 if (lyricCardState.url) URL.revokeObjectURL(lyricCardState.url);
 lyricCardState.url = URL.createObjectURL(blob);
 if (preview) {
 preview.src = lyricCardState.url;
 preview.style.display = 'block';
 }
 if (status) status.textContent = 'Kartu siap dibagikan. Ukuran 1080 × 1350 px.';
 if (btnDown) btnDown.disabled = false;
 if (btnShare) btnShare.disabled = false;
 } catch (err) {
 if (status) status.textContent = 'Gagal membuat kartu lirik: ' + (err && err.message ? err.message : 'kesalahan tidak diketahui');
 }
 }

 function downloadLyricCard() {
 if (!lyricCardState.blob) return;
 const a = document.createElement('a');
 a.href = lyricCardState.url;
 a.download = lyricCardState.filename;
 document.body.appendChild(a);
 a.click();
 a.remove();
 showToast('Kartu lirik diunduh: ' + lyricCardState.filename);
 }

 async function shareLyricCard() {
 if (!lyricCardState.blob) return;
 const file = new File([lyricCardState.blob], lyricCardState.filename, { type: 'image/png' });
 if (navigator.canShare && navigator.canShare({ files: [file] })) {
 try {
 await navigator.share({ files: [file], title: 'Kartu Lirik Rushtify', text: (player.currentTrack?.title || '') + ' — ' + (player.currentTrack?.artist || '') });
 return;
 } catch (err) {
 if (err && err.name === 'AbortError') return;
 }
 }
 downloadLyricCard();
 }

 document.getElementById('btnShareLyricCard')?.addEventListener('click', openLyricCard);
 document.getElementById('btnDownloadLyricCard')?.addEventListener('click', downloadLyricCard);
 document.getElementById('btnShareLyricCardNow')?.addEventListener('click', shareLyricCard);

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

    // 5b. Manual Lyrics Search Functionality (Modal & Inline)

    async function executeManualLyricsSearch(query, listEl, loadingEl, fallbackTrack = null) {

      if (!listEl) return;

      if (loadingEl) loadingEl.style.display = 'block';

      listEl.innerHTML = '';

      try {

        const res = await fetch(`/api/lyrics/candidates?title=${encodeURIComponent(query)}&artist=`);

        const data = await res.json();

        const candidates = data.candidates || [];

        if (loadingEl) loadingEl.style.display = 'none';

        if (candidates.length === 0) {

          listEl.innerHTML = '<div style="text-align: center; color: var(--text-muted); font-size: 12px; padding: 18px 0;">Tidak menemukan kandidat lirik untuk kata kunci tersebut. Coba kata kunci judul lagu lain.</div>';

          return;

        }

        candidates.slice(0, 10).forEach(c => {

          const item = document.createElement('div');

          item.className = 'candidate-row-btn';

          item.style.marginBottom = '6px';

          item.innerHTML = `

            <div style="flex: 1; min-width: 0; padding-right: 10px;">

              <div style="font-weight: 700; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${c.title}</div>

              <div style="font-size: 11px; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${c.artist}</div>

            </div>

            <button class="action-btn highlight" style="font-size: 11px; padding: 4px 12px; border-radius: 999px; flex-shrink: 0;">Pakai Lirik Ini ›</button>

          `;

          item.addEventListener('click', async () => {

            showToast(`Memuat lirik dari: ${c.title}...`);

            const targetTrack = player.currentTrack || fallbackTrack || { title: c.title, artist: c.artist };

            try {

              const lyr = await fetch(`/api/lyrics?title=${encodeURIComponent(c.title)}&artist=${encodeURIComponent(c.artist)}&duration=${c.duration || 0}`);

              if (lyr.ok) {

                const doc = await lyr.json();

                currentLyricsDoc = doc;

                persistCustomLyrics(targetTrack, doc);

                lyricsEngine.setDocument(doc, targetTrack);

                closeModals();

                const simContainer = document.getElementById('similarLyricsContainer');

                if (simContainer) simContainer.style.display = 'none';

                showToast(`Lirik "${c.title}" berhasil diterapkan!`);

              } else {

                showToast('Lirik tidak ditemukan di server');

              }

            } catch (err) {

              showToast('Gagal memuat lirik');

            }

          });

          listEl.appendChild(item);

        });

      } catch (e) {

        if (loadingEl) loadingEl.style.display = 'none';

        listEl.innerHTML = '<div style="text-align: center; color: var(--text-muted); font-size: 12px; padding: 18px 0;">Gagal terhubung ke database lirik.</div>';

      }

    }

    const btnManualLyricsToolbar = document.getElementById('btnManualLyricsToolbar');

    const modalManualLyrics = document.getElementById('modalManualLyrics');

    const inputManualLyricsModal = document.getElementById('inputManualLyricsModal');

    const btnSubmitManualLyricsModal = document.getElementById('btnSubmitManualLyricsModal');

    const modalManualLyricsLoading = document.getElementById('modalManualLyricsLoading');

    const modalManualLyricsList = document.getElementById('modalManualLyricsList');

    if (btnManualLyricsToolbar) {

      btnManualLyricsToolbar.addEventListener('click', () => {

        closeModals();

        if (player.currentTrack) {

          const cleanTitle = (player.currentTrack.title || '').replace(/\(Official.*?\)/gi, '').replace(/\[.*?\]/g, '').trim();

          inputManualLyricsModal.value = `${cleanTitle} ${player.currentTrack.artist || ''}`.trim();

        }

        modalManualLyrics.classList.add('show');

        modalBackdrop.classList.add('show');

        inputManualLyricsModal.focus();

        if (inputManualLyricsModal.value) {

          executeManualLyricsSearch(inputManualLyricsModal.value, modalManualLyricsList, modalManualLyricsLoading);

        }

      });

    }

    if (btnSubmitManualLyricsModal && inputManualLyricsModal) {

      const doModalSearch = () => {

        const q = inputManualLyricsModal.value.trim();

        if (!q) return;

        executeManualLyricsSearch(q, modalManualLyricsList, modalManualLyricsLoading);

      };

      btnSubmitManualLyricsModal.addEventListener('click', doModalSearch);

      inputManualLyricsModal.addEventListener('keydown', (e) => {

        if (e.key === 'Enter') doModalSearch();

      });

    }

    // 6. Navigation Tabs & History Stack
    let currentActiveView = 'home';
    const viewHistoryStack = [];

    function switchView(viewName, pushHistory = true) {
      if (pushHistory && currentActiveView && currentActiveView !== viewName) {
        viewHistoryStack.push(currentActiveView);
      }
      currentActiveView = viewName;

      toggleLyrics(false);

      document.querySelectorAll('.nav-item').forEach(el => {

        el.classList.toggle('active', el.dataset.view === viewName);

      });

      document.querySelectorAll('.mobile-nav-btn[data-tab]').forEach(el => {

        el.classList.toggle('active', el.dataset.tab === viewName);

      });

      document.querySelectorAll('.view-section').forEach(el => {

        el.classList.toggle('active', el.id === `view-${viewName}`);

      });

      if (viewName === 'charts') loadChartsFeeds();

      if (viewName === 'downloads') loadDownloads();

      if (viewName === 'favorites') renderFavorites();

      if (viewName === 'history') renderHistory();

      if (viewName === 'settings') updateSettingsView();

      if (viewName === 'search') {
        if (typeof renderViewSearchQuickChips === 'function') renderViewSearchQuickChips();
        const heroInp = document.getElementById('viewSearchHeroInput');
        if (heroInp && !heroInp.value) setTimeout(() => heroInp.focus(), 60);
      }

    }

    function goBackView() {
      if (viewHistoryStack.length > 0) {
        const prev = viewHistoryStack.pop();
        switchView(prev, false);
      } else {
        switchView('home', false);
      }
    }

    // Connect back buttons
    setTimeout(() => {
      const bArt = document.getElementById('btnBackFromArtist');
      if (bArt) bArt.onclick = () => goBackView();
      const bAlb = document.getElementById('btnBackFromAlbum');
      if (bAlb) bAlb.onclick = () => goBackView();
    }, 100);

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
        } else {
          getArtistAvatar(artistName).then(av => {
            if (av) document.getElementById('artistHeroAvatar').src = av;
          });
        }

        // Render top tracks

        tbody.innerHTML = '';

        let topTracks = data.top_tracks || [];

        // Fallback: If topTracks empty, fetch popular tracks of this artist via search
        if (topTracks.length === 0) {
          try {
            const fbRes = await fetch(`/api/search?q=${encodeURIComponent(artistName)}&filter=songs`);
            if (fbRes.ok) {
              const fbData = await fbRes.json();
              const items = Array.isArray(fbData) ? fbData : (fbData.tracks || fbData.results || []);
              if (items.length > 0) {
                topTracks = items.slice(0, 15);
              }
            }
          } catch (e) {}
        }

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

              <td class="track-time-cell">${(!isNaN(Number(t.duration)) && Number(t.duration) > 0) ? fmt(Number(t.duration)) : (t.duration || '--:--')}</td>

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

            tr.addEventListener('click', (e) => {
              if (e.target.closest('.row-action-btn, .artist-link, a, button')) return;
              handleTrackClick(topTracks[i], topTracks, i);
            });
            attachTrackContextMenu(tr, topTracks[i], () => topTracks);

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

        // Wire "Acak Lagu" (Shuffle)

        const btnShuffleArtist = document.getElementById('btnShuffleArtist');

        if (btnShuffleArtist) {

          btnShuffleArtist.onclick = () => {

            if (topTracks.length > 0) {

              const shuffled = [...topTracks].sort(() => Math.random() - 0.5);

              player.setQueue(shuffled, 0);

              showToast(`Mengacak dan memutar lagu ${artistName}`);

            } else {

              showToast(`Belum ada lagu untuk ${artistName}`);

            }

          };

        }

        // Wire "Lihat Semua Lagu"

        const btnViewAllArtistTracks = document.getElementById('btnViewAllArtistTracks');

        if (btnViewAllArtistTracks) {

          btnViewAllArtistTracks.onclick = () => {

            switchView('search');

            globalSearchInput.value = artistName;

            runSearch(artistName);

            showToast(`Menampilkan semua lagu ${artistName}`);

          };

        }

        // Render Albums

        grid.innerHTML = '';

        const albums = data.albums || [];

        if (albums.length === 0) {

          grid.innerHTML = '<div style="color: var(--text-muted); font-size: 12px; padding: 10px;">Memuat diskografi album...</div>';

          fetch(`/api/search?q=${encodeURIComponent(artistName)}&filter=albums`)
            .then(r => r.json())
            .then(albData => {
              const rawAlb = Array.isArray(albData) ? albData : (albData.tracks || albData.results || []);
              if (rawAlb.length > 0) {
                grid.innerHTML = '';
                rawAlb.slice(0, 8).forEach(alb => {
                  const card = document.createElement('div');
                  card.className = 'media-card';
                  card.innerHTML = `
                    <div class="card-img-wrap">
                      <img class="card-img" src="${alb.thumbnail || '/icon-512.png'}" alt="" onerror="this.onerror=null;this.src='/icon-512.png'">
                      <div class="card-play-overlay">${Icons.play(16)}</div>
                    </div>
                    <div class="card-title">${alb.title}</div>
                    <div class="card-artist">${alb.artist || artistName}</div>
                  `;
                  card.onclick = () => openAlbumView(alb.title, alb.artist || artistName);
                  grid.appendChild(card);
                });
              } else {
                grid.innerHTML = '<div style="color: var(--text-muted); font-size: 12px; padding: 10px;">Belum ada album terdaftar.</div>';
              }
            })
            .catch(() => {
              grid.innerHTML = '<div style="color: var(--text-muted); font-size: 12px; padding: 10px;">Belum ada album terdaftar.</div>';
            });

        } else {

          albums.forEach(alb => {

            const card = document.createElement('div');

            card.className = 'media-card';

            card.innerHTML = `

              <div class="card-img-wrap">

                <img class="card-img" src="${alb.thumbnail || '/icon-512.png'}" alt="" onerror="this.onerror=null;this.src='/icon-512.png'">

                <div class="card-play-overlay">${Icons.play(16)}</div>

              </div>

              <div class="card-title">${alb.title}</div>

              <div class="card-artist">${alb.year} • ${alb.track_count} Lagu</div>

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

      document.getElementById('albumHeroMeta').textContent = `Oleh ${artistName} • Memuat trek...`;

      const tbody = document.getElementById('albumTracksTableBody');

      tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 24px;">Memuat trek album...</td></tr>';

      try {

        const res = await fetch(`/api/album?title=${encodeURIComponent(albumTitle)}&artist=${encodeURIComponent(artistName)}`);

        const data = await res.json();

        const tracks = data.tracks || [];

        document.getElementById('albumHeroTitle').textContent = data.title;

        document.getElementById('albumHeroMeta').innerHTML = `Oleh <span class="artist-link">${data.artist}</span> • ${tracks.length} Lagu`;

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

              <td class="track-time-cell">${(!isNaN(Number(t.duration)) && Number(t.duration) > 0) ? fmt(Number(t.duration)) : (t.duration || '--:--')}</td>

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

            tr.addEventListener('click', (e) => {
              if (e.target.closest('.row-action-btn, .artist-link, a, button')) return;
              handleTrackClick(tracks[i], tracks, i);
            });
            attachTrackContextMenu(tr, tracks[i], () => tracks);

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
      item.addEventListener('click', () => {
        if (!item.dataset.view) return;
        switchView(item.dataset.view);
      });
    });

    function refreshSidebars() {

      document.getElementById('favoriteCount').textContent = player.favorites.length;

      renderSidebarPlaylists();

    }

    // 7. Dynamic Metrolist Quick Picks (Reflects User's Actual Listening & Tastes)

    let homeInitialTracks = [];
    let homeInitialTracksPromise = null;
    let homePersonalizationRows = [];
    let homePersonalizationKey = '';
    let homePersonalizationPromise = null;

    function splitTrackArtists(value) {
      return String(value || '')
        .split(/\s*(?:,|;|&|\bfeat\.?\b|\bft\.?\b|\bx\b)\s*/i)
        .map(s => s.trim())
        .filter(Boolean);
    }

    function getTopListenArtists(limit = 2) {
      const affinity = {};
      const add = (t, bonus) => {
        if (!t) return;
        splitTrackArtists(t.artist).forEach(name => {
          if (!name || /^various artists$/i.test(name)) return;
          affinity[name] = (affinity[name] || 0) + bonus;
        });
      };
      (player.favorites || []).forEach(t => add(t, 3));
      (player.history || []).slice(0, 60).forEach(t => add(t, 1));
      return Object.entries(affinity)
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit)
        .map(([name]) => name);
    }

    function ensureHomeInitialTracks() {
      if (homeInitialTracks.length > 0) return Promise.resolve(homeInitialTracks);
      if (homeInitialTracksPromise) return homeInitialTracksPromise;
      homeInitialTracksPromise = fetch('/api/charts?country=ID&period=week')
        .then(res => res.ok ? res.json() : null)
        .then(data => {
          const tracks = (data?.tracks || data?.results || []).filter(t => t && t.id && t.title);
          homeInitialTracks = tracks;
          return tracks;
        })
        .catch(() => [])
        .finally(() => { homeInitialTracksPromise = null; });
      return homeInitialTracksPromise;
    }

    function diversifyTrackList(tracks, limit = 8, maxPerArtist = 2) {
      const picked = [];
      const byArtist = new Map();
      const push = (t) => {
        if (!t || !t.id || picked.length >= limit) return false;
        if (picked.some(x => x.id === t.id)) return false;
        const primary = splitTrackArtists(t.artist)[0] || '';
        const count = byArtist.get(primary) || 0;
        if (count >= maxPerArtist) return false;
        byArtist.set(primary, count + 1);
        picked.push(t);
        return true;
      };
      tracks.forEach(push);
      if (picked.length < limit) tracks.forEach(push);
      return picked;
    }

    function renderQuickPicks() {

      const container = document.getElementById('homeQuickPicksGrid');

      if (!container) return;

      container.innerHTML = '';

      const userHistory = (player.history || []).slice(0, 40);

      const userFavs = player.favorites || [];

      // Calculate artist affinity based on user's history and favorites

      const artistAffinity = {};

      userHistory.forEach(t => {

        if (t && t.artist) artistAffinity[t.artist] = (artistAffinity[t.artist] || 0) + 1;

      });

      userFavs.forEach(t => {

        if (t && t.artist) artistAffinity[t.artist] = (artistAffinity[t.artist] || 0) + 2.5;

      });

      const poolMap = new Map();

      [...userFavs, ...userHistory].forEach(t => {

        if (!t || !t.id) return;

        if (!poolMap.has(t.id)) {

          const plays = player.playCounts[t.id] || 1;

          const isFav = player.isFavorite(t.id) ? 3.0 : 1.0;

          const artistBonus = (artistAffinity[t.artist] || 1) * 1.5;

          const score = plays * isFav * artistBonus;

          poolMap.set(t.id, { track: t, score });

        }

      });

      const ranked = Array.from(poolMap.values())

        .sort((a, b) => b.score - a.score)

        .map(item => item.track);

      // Untuk pengguna baru: jangan tampilkan daftar lagu hardcoded. Ambil
      // tangga lagu nyata dari backend, lalu tampilkan skeleton sebentar.
      let picks = diversifyTrackList(ranked, 8, 2);

      if (picks.length === 0 && homeInitialTracks.length > 0) {
        picks = diversifyTrackList(homeInitialTracks, 8, 2);
      }

      if (picks.length === 0) {
        container.innerHTML = Array.from({ length: 8 }).map(() => `
          <div class="quick-pick-card quick-pick-skeleton" aria-hidden="true">
            <div class="quick-pick-thumb-wrap skeleton-box"></div>
            <div class="quick-pick-info">
              <div class="skeleton-line" style="width: 82%;"></div>
              <div class="skeleton-line" style="width: 54%; height: 10px;"></div>
            </div>
          </div>
        `).join('');
        ensureHomeInitialTracks().then(tracks => {
          if (tracks.length > 0) renderQuickPicks();
        });
        return;
      }

      picks.forEach((t, i) => {

        const div = document.createElement('div');

        div.className = 'quick-pick-card';

        div.innerHTML = `

          <div class="quick-pick-thumb-wrap">

            <img class="quick-pick-thumb" src="${t.thumbnail || ''}" alt="">

          </div>

          <div class="quick-pick-info">

            <div class="quick-pick-title" title="${t.title}">${t.title}</div>

            <div class="quick-pick-artist"><span class="artist-link">${t.artist}</span></div>

          </div>

          <div class="quick-pick-play-btn">${Icons.play(14)}</div>

        `;

        const qpImg = div.querySelector('.quick-pick-thumb');

        applyTrackThumbnail(qpImg, t);

        const link = div.querySelector('.artist-link');

        if (link) {

          link.addEventListener('click', (e) => {

            e.stopPropagation();

            openArtistProfile(t.artist);

          });

        }

        div.addEventListener('click', () => {
          handleTrackClick(t, picks, i);
        });
        attachTrackContextMenu(div, t, () => picks);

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

        const rawList = Array.isArray(data) ? data : (data.tracks || data.results || []);
        const results = rawList.slice(0, 10);

        const container = document.getElementById('homeTrendingContainer');

        container.innerHTML = '';

        if (results.length > 0) {

          const block = document.createElement('div');

          block.innerHTML = `

            <h4 style="font-size: 14px; font-weight: 700; margin-bottom: 14px; margin-top: 10px; color: var(--md-sys-color-primary);">${label} • Rekomendasi Terkait</h4>

            <div class="grid-container"></div>

          `;

          const g = block.querySelector('.grid-container');

          results.forEach((t, i) => {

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

            card.addEventListener('click', () => handleTrackClick(t, results, i));
            attachTrackContextMenu(card, t, () => results);

            g.appendChild(card);

          });

          container.appendChild(block);

        }

      } catch (e) {}

    }

    // 8. Render Views (Home, Charts, Favorites, History, Radio)

    function buildPersonalizedCard(track, list, index) {
      const card = document.createElement('div');
      card.className = 'media-card';
      card.innerHTML = `
        <div class="card-img-wrap">
          <img class="card-img" src="${track.thumbnail || ''}" alt="" loading="lazy">
          <div class="card-play-overlay">${Icons.play(16)}</div>
        </div>
        <div class="card-title" title="${track.title || ''}">${track.title || ''}</div>
        <div class="card-artist"><span class="artist-link">${track.artist || ''}</span></div>
      `;
      applyTrackThumbnail(card.querySelector('.card-img'), track);
      const artistLink = card.querySelector('.artist-link');
      if (artistLink) {
        artistLink.addEventListener('click', (e) => {
          e.stopPropagation();
          openArtistProfile(track.artist);
        });
      }
      card.addEventListener('click', () => handleTrackClick(track, list, index));
      attachTrackContextMenu(card, track, () => list);
      return card;
    }

    async function renderPersonalizedHome(force = false) {
      const wrap = document.getElementById('homePersonalizedContainer');
      if (!wrap) return;
      const topArtists = getTopListenArtists(2);
      if (topArtists.length === 0) {
        wrap.innerHTML = '';
        wrap.classList.add('hidden');
        return;
      }
      wrap.classList.remove('hidden');

      const signature = topArtists.join('|');
      if (!force && signature === homePersonalizationKey && homePersonalizationRows.length > 0) {
        paintPersonalizedRows(wrap, homePersonalizationRows);
        return;
      }
      if (!force && homePersonalizationPromise && homePersonalizationPromise.signature === signature) {
        return homePersonalizationPromise;
      }

      wrap.innerHTML = topArtists.map(name => `
        <div class="home-shelf">
          <div class="home-shelf-head">
            <div>
              <h3 class="home-shelf-title">Karena kamu suka <span class="artist-link">${name}</span></h3>
              <p class="home-shelf-subtitle">Lagu nyata dari katalog, dipilih dari kebiasaan mendengarmu</p>
            </div>
          </div>
          <div class="grid-container home-shelf-grid">
            <div class="home-shelf-loading">Mencari lagu ${name}...</div>
          </div>
        </div>
      `).join('');

      const knownIds = new Set([...(player.favorites || []), ...(player.history || [])].map(t => t?.id).filter(Boolean));
      const rows = [];

      await Promise.all(topArtists.map(async (artist, rowIndex) => {
        try {
          const res = await fetch(`/api/search?q=${encodeURIComponent(artist)}&filter=songs&country=ID`);
          if (!res.ok) return;
          const data = await res.json();
          const tracks = (data.tracks || data.results || []).filter(t => t && t.id && t.title);
          const byArtist = tracks.filter(t => splitTrackArtists(t.artist).some(a => a.toLowerCase() === artist.toLowerCase()));
          const pool = (byArtist.length >= 4 ? byArtist : tracks).filter(t => !knownIds.has(t.id));
          const picks = diversifyTrackList(pool, 8, 3);
          if (picks.length > 0) rows[rowIndex] = { artist, tracks: picks };
        } catch (_) {}
      }));

      const validRows = rows.filter(Boolean);
      homePersonalizationKey = signature;
      homePersonalizationRows = validRows;
      paintPersonalizedRows(wrap, validRows);
      return validRows;
    }

    function paintPersonalizedRows(wrap, rows) {
      if (!rows || rows.length === 0) {
        wrap.classList.add('hidden');
        wrap.innerHTML = '';
        return;
      }
      wrap.classList.remove('hidden');
      wrap.innerHTML = rows.map(row => `
        <div class="home-shelf">
          <div class="home-shelf-head">
            <div>
              <h3 class="home-shelf-title">Karena kamu suka <span class="artist-link">${row.artist}</span></h3>
              <p class="home-shelf-subtitle">Lagu nyata dari katalog, dipilih dari kebiasaan mendengarmu</p>
            </div>
          </div>
          <div class="grid-container home-shelf-grid"></div>
        </div>
      `).join('');
      const grids = wrap.querySelectorAll('.home-shelf-grid');
      rows.forEach((row, rowIndex) => {
        const grid = grids[rowIndex];
        if (!grid) return;
        row.tracks.forEach((track, i) => {
          grid.appendChild(buildPersonalizedCard(track, row.tracks, i));
        });
      });
      wrap.querySelectorAll('.home-shelf-title .artist-link').forEach(link => {
        link.addEventListener('click', () => openArtistProfile(link.textContent.trim()));
      });
    }

    function renderHomeGrid() {

      const grid = document.getElementById('homeMostPlayedGrid');

      grid.innerHTML = '';

      const list = player.getMostPlayed(6);

      const items = list.length > 0 ? list : [
        { id: '1G4isv_Fylg', title: 'Yellow', artist: 'Coldplay', thumbnail: 'https://i.ytimg.com/vi/1G4isv_Fylg/hqdefault.jpg' },
        { id: 'ZRtdQ81jPUQ', title: 'Idol', artist: 'YOASOBI', thumbnail: 'https://i.ytimg.com/vi/ZRtdQ81jPUQ/hqdefault.jpg' },
        { id: 'V1Pl8CzNzCw', title: 'Dan...', artist: 'Sheila On 7', thumbnail: 'https://i.ytimg.com/vi/V1Pl8CzNzCw/hqdefault.jpg' },
        { id: 'RB-RcX5DS5A', title: 'The Scientist', artist: 'Coldplay', thumbnail: 'https://i.ytimg.com/vi/RB-RcX5DS5A/hqdefault.jpg' }
      ];

      items.forEach((t, i) => {
        const div = document.createElement('div');
        div.className = 'media-card';
        div.innerHTML = `
          <div class="card-img-wrap">
            <img class="card-img" src="${t.thumbnail}" alt="" style="object-fit:cover; background:#181a20;">
            <div class="card-play-overlay">${Icons.play(16)}</div>
          </div>
          <div class="card-title">${t.title}</div>
          <div class="card-artist"><span class="artist-link">${t.artist}</span></div>
        `;
        applyTrackThumbnail(div.querySelector('.card-img'), t);

        const link = div.querySelector('.artist-link');

        if (link) {

          link.onclick = (e) => {

            e.stopPropagation();

            openArtistProfile(t.artist);

          };

        }

        div.addEventListener('click', () => handleTrackClick(t, items, i));
        attachTrackContextMenu(div, t, () => items);

        grid.appendChild(div);

      });

    }

    async function loadTrendingFeeds() {

      try {

        const res = await fetch('/api/trending');

        const data = await res.json();

        const container = document.getElementById('homeTrendingContainer');

        container.innerHTML = '';

        let feeds = [];
        if (Array.isArray(data.sections)) {
          feeds = data.sections;
        } else if (Array.isArray(data)) {
          feeds = [{ category: 'Lagu Terpopuler Saat Ini', tracks: data }];
        } else if (Array.isArray(data.feeds)) {
          feeds = data.feeds;
        } else if (Array.isArray(data.results)) {
          feeds = [{ category: 'Lagu Terpopuler Saat Ini', tracks: data.results }];
        }

        feeds.forEach(sec => {
          const shuffledTracks = [...(sec.tracks || [])].sort(() => Math.random() - 0.5);
          sec.tracks = shuffledTracks;

          const block = document.createElement('div');

          block.innerHTML = `

            <h4 style="font-size: 13px; font-weight: 600; margin-bottom: 12px; margin-top: 20px; color: var(--text-secondary);">${sec.category}</h4>

            <div class="grid-container"></div>

          `;

          const g = block.querySelector('.grid-container');

          sec.tracks.forEach((t, i) => {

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

            card.addEventListener('click', () => handleTrackClick(t, sec.tracks, i));
            attachTrackContextMenu(card, t, () => sec.tracks);

            applyTrackThumbnail(card.querySelector('.card-img'), t);

            g.appendChild(card);

          });

          container.appendChild(block);

        });

      } catch (e) {}

    }

    // 8. Authentic Live Charts, Community Playlists & Surprise Mix

    let chartsCountry = 'ID';

    let chartsPeriod = 'today';

    const countryLabels = {

      ID: 'Indonesia',

      GLOBAL: 'Global Dunia',

      US: 'Amerika Serikat (US)',

      JP: 'Jepang (JP)',

      KR: 'Korea Selatan (KR)',

      GB: 'Inggris (GB)',

      TH: 'Thailand',

      MY: 'Malaysia',

      SG: 'Singapura',

      PH: 'Filipina',

      FR: 'Prancis',

      DE: 'Jerman',

      BR: 'Brasil'

    };

    const periodLabels = {

      today: 'Hari Ini',

      month: 'Bulan Ini',

      year: 'Tahun Ini'

    };

    async function loadChartsFeeds() {

      await Promise.all([loadLiveCharts(), loadCommunityPlaylists()]);

    }

    async function loadLiveCharts() {

      const tbody = document.getElementById('chartsTracksTableBody');

      const titleEl = document.getElementById('chartsSectionTitle');

      if (!tbody) return;

      const cName = countryLabels[chartsCountry.toUpperCase()] || chartsCountry;

      const pName = periodLabels[chartsPeriod] || chartsPeriod;

      if (titleEl) {

        titleEl.textContent = `Top 50 Hits ${cName} - ${pName}`;

      }

      tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 30px;">Mengambil live data tangga lagu resmi...</td></tr>';

      try {

        const res = await fetch(`/api/charts?country=${encodeURIComponent(chartsCountry)}&period=${encodeURIComponent(chartsPeriod)}`);

        const data = await res.json();

        const tracks = data.tracks || [];

        if (tracks.length === 0) {

          tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 30px;">Tangga lagu sedang diperbarui oleh server...</td></tr>';

          return;

        }

        tbody.innerHTML = '';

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

                <div class="track-artist-muted"><span class="artist-link">${t.artist}</span></div>

              </div>

            </td>

            <td class="track-time-cell">${(!isNaN(Number(t.duration)) && Number(t.duration) > 0) ? fmt(Number(t.duration)) : (t.duration || '--:--')}</td>

            <td class="track-actions-cell">

              <button class="row-action-btn btn-play-next" title="Putar Setelah Lagu Ini (Play Next)">${Icons.playNext ? Icons.playNext(13) : Icons.next(13)}</button>

              <button class="row-action-btn btn-add-q" title="Tambahkan di Akhir Antrean (Add to Queue)">${Icons.plus(13)}</button>

              <button class="row-action-btn btn-add-pl" title="Tambah ke Playlist">${Icons.playlist(13)}</button>

              <button class="row-action-btn btn-dl" title="Unduh">${Icons.downloads(13)}</button>

            </td>

          `;

          const link = tr.querySelector('.artist-link');

          if (link) {

            link.addEventListener('click', (e) => {

              e.stopPropagation();

              openArtistProfile(t.artist);

            });

          }

          const bNext = tr.querySelector('.btn-play-next');

          if (bNext) {

            bNext.addEventListener('click', (e) => {

              e.stopPropagation();

              player.addToQueueNext(t);

              showToast(`Diputar setelah lagu ini: ${t.title}`);

            });

          }

          tr.querySelector('.btn-add-q').addEventListener('click', (e) => {

            e.stopPropagation();

            player.addToQueueEnd(t);

            showToast(`Ditambahkan di akhir antrean: ${t.title}`);

          });

          tr.querySelector('.btn-add-pl').addEventListener('click', (e) => {

            e.stopPropagation();

            openAddToPlaylistModal(t);

          });

          tr.querySelector('.btn-dl').addEventListener('click', (e) => {

            e.stopPropagation();

            downloadTrack(t);

          });

          tr.addEventListener('click', () => handleTrackClick(t, tracks, i));
          attachTrackContextMenu(tr, t, () => tracks);

          tbody.appendChild(tr);

        });

      } catch (e) {

        tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--accent-red); padding: 24px;">Gagal memuat tangga lagu. Periksa koneksi internet.</td></tr>';

      }

    }

    async function loadCommunityPlaylists() {

      const grid = document.getElementById('communityPlaylistsGrid');

      if (!grid) return;

      grid.innerHTML = '<div style="color: var(--text-muted); font-size: 12px; grid-column: 1/-1;">Memuat playlist kurasi komunitas...</div>';

      try {
        let playlists = [];
        const res = await fetch(`/api/community_playlists?country=${encodeURIComponent(chartsCountry)}`).catch(() => null);
        if (res && res.ok) {
          const data = await res.json().catch(() => ({}));
          playlists = data.playlists || [];
        }
        if (playlists.length === 0) {
          // Curated community fallback playlists
          playlists = [
            { id: 'cp_indo_pop', title: 'Indo Pop Hits Terkini', curator: 'Komunitas Rushtify', description: 'Kompilasi lagu pop Indonesia terpopuler & hits viral.', tags: ['Pop', 'Viral', 'Indo'], track_count: 25, thumbnail: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300&q=80' },
            { id: 'cp_akustik_santai', title: 'Akustik Santai Sore', curator: 'Rushtify Music Lab', description: 'Petikan gitar dan alunan vokal santai untuk temani sore.', tags: ['Akustik', 'Chill', 'Sore'], track_count: 20, thumbnail: 'https://images.unsplash.com/photo-1465847899084-d164df4dedc6?w=300&q=80' },
            { id: 'cp_rock_klasik', title: 'Rock Legendaris 90-an', curator: 'Nusantara Sound', description: 'Koleksi tembang rock legendaris Dewa 19, Slank, Sheila On 7.', tags: ['Rock', '90s', 'Legend'], track_count: 30, thumbnail: 'https://images.unsplash.com/photo-1498038432885-c6f3f1b912ee?w=300&q=80' },
            { id: 'cp_lofi_fokus', title: 'Lo-Fi Chill & Fokus', curator: 'DeepMind Beats', description: 'Beat lo-fi menenangkan untuk belajar, membaca, dan ngoding.', tags: ['Lo-Fi', 'Study', 'Beats'], track_count: 18, thumbnail: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=300&q=80' }
          ];
        }

        grid.innerHTML = '';

        playlists.forEach(pl => {

          const card = document.createElement('div');

          card.className = 'community-playlist-card';

          card.innerHTML = `

            <div class="community-card-cover-wrap">

              <img class="community-card-cover" src="${pl.thumbnail}" alt="">

              <div class="card-play-overlay">${Icons.play(16)}</div>

            </div>

            <div class="community-card-meta">

              <div class="community-card-title">${pl.title}</div>

              <div class="community-card-curator">Oleh: ${pl.curator}</div>

              <div class="community-card-desc">${pl.description}</div>

              <div class="community-card-tags">

                ${(pl.tags || []).map(tag => `<span class="community-badge">${tag}</span>`).join('')}

                <span class="community-badge">${pl.track_count} Lagu</span>

              </div>

            </div>

          `;

          card.addEventListener('click', async () => {

            showToast(`Membuka Playlist Komunitas: ${pl.title}...`);

            const q = pl.title.replace(/[\(\)]/g, '');

            switchView('search');

            document.getElementById('globalSearchInput').value = q;

            runSearch(q);

          });

          grid.appendChild(card);

        });

      } catch (e) {}

    }

    async function loadSurpriseMix() {

      showToast('Meracik Surprise Mix tematik untuk Anda...');

      try {

        const res = await fetch('/api/random_playlist');

        const data = await res.json();

        const tracks = data.tracks || [];

        if (tracks.length > 0) {

          player.queue = tracks;

          player.queueIndex = 0;

          player.playTrack(tracks[0]);

          renderQueue();

          showToast(`Memutar ${data.title || 'Surprise Mix'} (${tracks.length} lagu)`);

        } else {

          showToast('Gagal meracik playlist acak');

        }

      } catch (e) {

        showToast('Gagal menghubungkan ke generator playlist');

      }

    }

    // Wiring Charts Chips & Selectors

    document.querySelectorAll('.charts-chip[data-country]').forEach(chip => {

      chip.addEventListener('click', () => {

        document.querySelectorAll('.charts-chip[data-country]').forEach(c => c.classList.remove('active'));

        chip.classList.add('active');

        chartsCountry = chip.dataset.country;

        const sel = document.getElementById('selectCustomCountry');

        if (sel) sel.value = '';

        loadChartsFeeds();

      });

    });

    document.querySelectorAll('.charts-chip[data-period]').forEach(chip => {

      chip.addEventListener('click', () => {

        document.querySelectorAll('.charts-chip[data-period]').forEach(c => c.classList.remove('active'));

        chip.classList.add('active');

        chartsPeriod = chip.dataset.period;

        loadLiveCharts();

      });

    });

    const selCustomCountry = document.getElementById('selectCustomCountry');

    if (selCustomCountry) {

      selCustomCountry.addEventListener('change', (e) => {

        const val = e.target.value;

        if (!val) return;

        document.querySelectorAll('.charts-chip[data-country]').forEach(c => c.classList.remove('active'));

        chartsCountry = val;

        loadChartsFeeds();

      });

    }

    const bHomeSurprise = document.getElementById('btnHomeSurpriseMix');

    if (bHomeSurprise) bHomeSurprise.addEventListener('click', () => loadSurpriseMix());

    const bChartsSurprise = document.getElementById('btnChartsSurpriseMix');

    if (bChartsSurprise) bChartsSurprise.addEventListener('click', () => loadSurpriseMix());

    let currentRadioTracks = [];
    window.dismissedRecIds = window.dismissedRecIds || new Set();

    async function loadRadioForTrack(videoId, isForceRefresh = false) {
      if (!videoId && !player.currentTrack) return;
      const curTrack = player.currentTrack;
      const curArtist = (curTrack?.artist || '').trim();
      const curTitle = (curTrack?.title || '').trim();
      const curId = videoId || curTrack?.id;

      try {
        let rawRadio = [];
        // 1. Fetch from /api/radio with artist and title params
        try {
          const res = await fetch(`/api/radio?id=${encodeURIComponent(curId || '')}&artist=${encodeURIComponent(curArtist)}&title=${encodeURIComponent(curTitle)}`);
          if (res.ok) {
            const data = await res.json();
            rawRadio = Array.isArray(data) ? data : (data.tracks || []);
          }
        } catch (e) {}

        // 2. Fetch official songs by SAME ARTIST for high relevance
        let sameArtistTracks = [];
        if (curArtist) {
          try {
            const primaryArtist = curArtist.split(/[,&feat\.\/]/i)[0].trim();
            const aRes = await fetch(`/api/search?q=${encodeURIComponent(primaryArtist)}&filter=songs`);
            if (aRes.ok) {
              const aData = await aRes.json();
              const aList = Array.isArray(aData) ? aData : (aData.tracks || aData.results || []);
              sameArtistTracks = aList.filter(t => {
                if (!t || t.id === curId) return false;
                if (!isPureStudioMusic(t)) return false;
                const tArt = (t.artist || '').toLowerCase();
                const pArt = primaryArtist.toLowerCase();
                return tArt.includes(pArt) || pArt.includes(tArt);
              });
            }
          } catch (e) {}
        }

        // 3. Multi-Artist Diversity & User Frequently Listened Genres Blend
        const queueIds = new Set((player.queue || []).map(q => q.id));
        const playedIds = player.sessionPlayedIds || new Set();
        const dismissedIds = window.dismissedRecIds || new Set();

        const artistCounts = new Map();
        const curNorm = player.normalizeArtistKey ? player.normalizeArtistKey(curArtist) : curArtist.toLowerCase();
        if (curNorm) artistCounts.set(curNorm, 1); // Maksimal 1 lagu penyanyi yang sama di antrean

        const genreKeywords = player.detectGenreKeywords ? player.detectGenreKeywords(curTrack) : ['pop hits'];
        const userFavorites = player.getUserAlignedFavorites ? player.getUserAlignedFavorites(genreKeywords, curArtist, curId) : [];

        const pool = [];
        const seen = new Set([curId]);

        // Prioritas 1: Lagu dari genre yang sering didengarkan pengguna (dengan skip penalty filter)
        for (const t of userFavorites) {
          if (!t || !t.id || seen.has(t.id) || queueIds.has(t.id) || dismissedIds.has(t.id)) continue;
          if (player.isSkippedTooOften && player.isSkippedTooOften(t.id)) continue;
          const penalty = player.getSkipPenalty ? player.getSkipPenalty(t.id) : 0;
          if (penalty === 2 && Math.random() < 0.75) continue;
          if (penalty === 1 && Math.random() < 0.40) continue;
          const tNorm = player.normalizeArtistKey ? player.normalizeArtistKey(t.artist) : (t.artist || '').toLowerCase();
          if ((artistCounts.get(tNorm) || 0) >= 1) continue;
          seen.add(t.id);
          artistCounts.set(tNorm, (artistCounts.get(tNorm) || 0) + 1);
          pool.push({ ...t, recBadge: 'Sering Didengar' });
        }

        // Prioritas 2: Lagu Radio YouTube (Genre Sama, Penyanyi Beragam & Bebas Lagu Skip!)
        for (const t of rawRadio) {
          if (!t || !t.id || seen.has(t.id) || queueIds.has(t.id) || dismissedIds.has(t.id) || !isPureStudioMusic(t)) continue;
          if (player.isSkippedTooOften && player.isSkippedTooOften(t.id)) continue;
          const penalty = player.getSkipPenalty ? player.getSkipPenalty(t.id) : 0;
          if (penalty === 2 && Math.random() < 0.75) continue;
          if (penalty === 1 && Math.random() < 0.40) continue;
          const tNorm = player.normalizeArtistKey ? player.normalizeArtistKey(t.artist) : (t.artist || '').toLowerCase();
          if ((artistCounts.get(tNorm) || 0) >= 1) continue;
          seen.add(t.id);
          artistCounts.set(tNorm, (artistCounts.get(tNorm) || 0) + 1);
          pool.push({ ...t, recBadge: 'Genre Serupa' });
        }

        // Prioritas 3: Maksimal 1 lagu dari penyanyi yang sama jika ada
        for (const t of sameArtistTracks.slice(0, 1)) {
          if (!seen.has(t.id) && !queueIds.has(t.id) && !dismissedIds.has(t.id)) {
            if (player.isSkippedTooOften && player.isSkippedTooOften(t.id)) continue;
            seen.add(t.id);
            pool.push({ ...t, recBadge: 'Hits Artis' });
          }
        }

        // Acak seimbang & random bebas monoton
        const combined = player.balancedDiverseShuffle ? player.balancedDiverseShuffle(pool) : pool;

        currentRadioTracks = combined;

        // 1. Dedicated Radio Tab Table
        const tbody = document.getElementById('radioTableBody');
        if (tbody) {
          tbody.innerHTML = '';
          combined.slice(0, 25).forEach((t, i) => {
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
              <td class="track-time-cell">${(!isNaN(Number(t.duration)) && Number(t.duration) > 0) ? fmt(Number(t.duration)) : (t.duration || '--:--')}</td>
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
            tr.addEventListener('click', (e) => {
              if (e.target.closest('.row-action-btn, .artist-link, a, button')) return;
              handleTrackClick(t, combined, i);
            });
            attachTrackContextMenu(tr, t, () => combined);
            tbody.appendChild(tr);
          });
        }

        renderStageQueue();
        renderQueueRadioList();
      } catch (err) {
        console.warn('[Rushtify] loadRadioForTrack error:', err);
      }
    }

    window.dismissRecommendation = function(trackId) {
      if (!window.dismissedRecIds) window.dismissedRecIds = new Set();
      window.dismissedRecIds.add(trackId);
      currentRadioTracks = (currentRadioTracks || []).filter(t => t.id !== trackId);
      renderStageQueue();
      renderQueueRadioList();
      if (typeof showToast === 'function') showToast('Rekomendasi dihapus');
    };

    function renderQueueRadioList() {
      const queueRadioList = document.getElementById('queueRadioList');
      if (!queueRadioList) return;
      queueRadioList.innerHTML = '';

      const recs = (currentRadioTracks || []).slice(0, 10);
      if (recs.length === 0) {
        queueRadioList.innerHTML = `
          <div style="text-align: center; color: var(--text-muted); font-size: 11px; padding: 18px 0;">
            Tidak ada rekomendasi tersisa.<br>
            <button onclick="loadRadioForTrack(player.currentTrack?.id, true)" style="margin-top: 8px; padding: 4px 12px; font-size: 11px; border-radius: 99px; background: rgba(85, 242, 147, 0.15); border: 1px solid rgba(85, 242, 147, 0.4); color: #55f293; cursor: pointer;">
              Muat Ulang Rekomendasi
            </button>
          </div>
        `;
        return;
      }

      recs.forEach(t => {
        const item = document.createElement('div');
        item.className = 'queue-item';
        const isSameArtist = t.recBadge === 'Artis Sama';
        const badgeColor = isSameArtist ? '#c4b5fd' : '#55f293';
        const badgeBg = isSameArtist ? 'rgba(167, 139, 250, 0.18)' : 'rgba(85, 242, 147, 0.15)';
        const badgeText = t.recBadge || 'Serupa';

        item.innerHTML = `
          <div class="queue-item-meta" style="flex: 1; min-width: 0; cursor: pointer;">
            <img class="queue-item-cover" src="${t.thumbnail || '/icon-512.png'}" alt="" style="width: 38px; height: 38px; border-radius: 6px; object-fit: cover;">
            <div class="queue-item-info" style="min-width: 0; flex: 1;">
              <div class="queue-item-title" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 12px; font-weight: 600;">${t.title}</div>
              <div class="queue-item-artist" style="display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--text-muted);">
                <span style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${t.artist}</span>
                <span style="font-size: 8.5px; font-weight: 700; padding: 1px 5px; border-radius: 999px; background: ${badgeBg}; color: ${badgeColor}; flex-shrink: 0;">${badgeText}</span>
              </div>
            </div>
          </div>
          <div style="display: flex; align-items: center; gap: 4px;">
            <button class="row-action-btn btn-q-add" title="Tambah ke Antrean" style="padding: 4px 6px;">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            </button>
            <button class="row-action-btn btn-q-dismiss" title="Abaikan / Hapus dari rekomendasi" style="padding: 4px 6px; color: var(--text-muted); opacity: 0.7;">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        `;

        item.querySelector('.queue-item-meta').addEventListener('click', () => {
          player.addToQueueNext(t);
          player.next();
          showToast(`Memutar: ${t.title}`);
        });

        item.querySelector('.btn-q-add').addEventListener('click', (e) => {
          e.stopPropagation();
          player.addToQueueEnd(t);
          showToast(`Ditambahkan ke antrean: ${t.title}`);
        });

        item.querySelector('.btn-q-dismiss').addEventListener('click', (e) => {
          e.stopPropagation();
          dismissRecommendation(t.id);
        });

        queueRadioList.appendChild(item);
      });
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

          <td class="track-time-cell">${(!isNaN(Number(t.duration)) && Number(t.duration) > 0) ? fmt(Number(t.duration)) : (t.duration || '--:--')}</td>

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

        tr.addEventListener('click', () => handleTrackClick(t, player.favorites, i));
        attachTrackContextMenu(tr, t, () => player.favorites);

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

        tr.addEventListener('click', () => handleTrackClick(t, player.history, i));
        attachTrackContextMenu(tr, t, () => player.history);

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

    let lastViewedPlaylistId = null;

    function openPlaylistView(playlistId, explicitFilter) {
      currentSelectedPlaylistId = playlistId;
      const pl = player.getPlaylist(playlistId);
      if (!pl) return;

      document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
      document.querySelectorAll('.view-section').forEach(el => el.classList.remove('active'));
      document.getElementById('view-playlist').classList.add('active');

      document.getElementById('playlistViewTitle').textContent = pl.name;
      document.getElementById('playlistViewDesc').textContent = pl.description || `${(pl.tracks || []).length} lagu di dalam playlist ini`;

      const filterInput = document.getElementById('playlistFilterInput');
      const btnClear = document.getElementById('btnClearPlaylistFilter');
      const countEl = document.getElementById('playlistFilterCount');

      if (playlistId !== lastViewedPlaylistId) {
        if (filterInput && explicitFilter === undefined) filterInput.value = '';
        lastViewedPlaylistId = playlistId;
      }

      const q = (explicitFilter !== undefined ? explicitFilter : (filterInput ? filterInput.value : '')).trim().toLowerCase();
      if (btnClear) btnClear.style.display = q ? 'flex' : 'none';

      const tracks = pl.tracks || [];
      const displayedTracks = q
        ? tracks.filter(t => (t.title && t.title.toLowerCase().includes(q)) || (t.artist && t.artist.toLowerCase().includes(q)))
        : tracks;

      if (countEl) {
        countEl.textContent = q
          ? `Ditemukan ${displayedTracks.length} dari ${tracks.length} lagu`
          : `${tracks.length} lagu`;
      }

      const tbody = document.getElementById('playlistTracksTableBody');
      tbody.innerHTML = '';

      if (displayedTracks.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 30px;">
          ${q ? `Tidak ada lagu yang cocok dengan saringan "${filterInput?.value || ''}".` : 'Playlist ini masih kosong. Tambahkan lagu dari pencarian atau favorit!'}
        </td></tr>`;
        return;
      }

      displayedTracks.forEach((t, i) => {
        const originalIndex = tracks.indexOf(t);
        const tr = document.createElement('tr');
        tr.className = 'track-row';
        tr.innerHTML = `
          <td class="track-num">${i + 1}</td>
          <td class="track-meta-cell">
            <div class="track-cover-mini-wrap">
              <img class="track-cover-mini" src="${t.thumbnail || ''}" alt="">
            </div>
            <div>
              <div class="track-name-bold">${t.title}</div>
              <div class="track-artist-muted">${t.artist}</div>
            </div>
          </td>
          <td class="track-time-cell">${(!isNaN(Number(t.duration)) && Number(t.duration) > 0) ? fmt(Number(t.duration)) : (t.duration || '--:--')}</td>
          <td class="track-actions-cell">
            <button class="row-action-btn btn-del" title="Hapus dari Playlist">${Icons.trash(13)}</button>
          </td>
        `;

        const qImg = tr.querySelector('.track-cover-mini');
        applyTrackThumbnail(qImg, t);

        tr.querySelector('.btn-del').addEventListener('click', (e) => {
          e.stopPropagation();
          player.removeTrackFromPlaylist(pl.id, t.id);
          openPlaylistView(pl.id, filterInput ? filterInput.value : '');
          refreshSidebars();
          showToast(`Dihapus dari ${pl.name}`);
        });

        tr.addEventListener('click', () => {
          handleTrackClick(tracks[originalIndex >= 0 ? originalIndex : i], tracks, originalIndex >= 0 ? originalIndex : i);
        });
        attachTrackContextMenu(tr, t, () => tracks);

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

    // 9. Search Execution & Search History System

    const globalSearchInput = document.getElementById('globalSearchInput');

    const btnClearSearchInput = document.getElementById('btnClearSearchInput');

    if (btnClearSearchInput && globalSearchInput) {

      globalSearchInput.addEventListener('input', () => {

        btnClearSearchInput.style.display = globalSearchInput.value.length > 0 ? 'flex' : 'none';

      });

      btnClearSearchInput.addEventListener('click', (e) => {

        e.stopPropagation();

        globalSearchInput.value = '';

        btnClearSearchInput.style.display = 'none';

        hideSearchSuggestions();

        globalSearchInput.focus();

      });

    }

    // Voice Search Feature (Web Speech API)

    const btnVoiceSearch = document.getElementById('btnVoiceSearch');

    let recognition = null;

    let isListening = false;

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

    if (btnVoiceSearch) {

      if (!SpeechRecognition) {

        btnVoiceSearch.title = 'Pencarian suara memerlukan browser Google Chrome atau Edge';

        btnVoiceSearch.style.opacity = '0.6';

      }

      btnVoiceSearch.addEventListener('click', (e) => {

        e.stopPropagation();

        if (!SpeechRecognition) {

          showToast('Browser ini belum mendukung pengenalan suara (Gunakan Google Chrome atau Edge)');

          return;

        }

        if (isListening && recognition) {

          recognition.stop();

          return;

        }

        try {

          recognition = new SpeechRecognition();

          recognition.continuous = false;

          recognition.interimResults = false;

          recognition.lang = 'id-ID';

          recognition.onstart = () => {

            isListening = true;

            btnVoiceSearch.classList.add('listening');

            btnVoiceSearch.title = 'Mendengarkan... (Klik untuk berhenti)';

            globalSearchInput.placeholder = 'Mendengarkan... Katakan judul lagu atau artis!';

            showToast(' Mendengarkan... Silakan sebutkan judul lagu atau artis');

          };

          recognition.onresult = (event) => {

            const transcript = event.results[0][0].transcript.trim();

            if (transcript) {

              globalSearchInput.value = transcript;

              if (btnClearSearchInput) btnClearSearchInput.style.display = 'flex';

              showToast(`Terdeteksi: "${transcript}"`);

              runSearch(transcript);

            }

          };

          recognition.onerror = (err) => {

            console.warn('[VoiceSearch] Error:', err);

            if (err.error === 'not-allowed') {

              showToast('Izin mikrofon ditolak di peramban');

            } else if (err.error !== 'no-speech') {

              showToast('Pencarian suara dibatalkan atau tidak terdengar');

            }

          };

          recognition.onend = () => {

            isListening = false;

            btnVoiceSearch.classList.remove('listening');

            btnVoiceSearch.title = 'Pencarian Suara (Voice Search)';

            globalSearchInput.placeholder = 'Ketik judul lagu, artis, atau album...';

          };

          recognition.start();

        } catch (err) {

          console.error('[VoiceSearch] Start error:', err);

          isListening = false;

          btnVoiceSearch.classList.remove('listening');

          globalSearchInput.placeholder = 'Ketik judul lagu, artis, atau album...';

          showToast('Tidak dapat memulai mikrofon');

        }

      });

    }

    let searchTimer = null;

    function getSearchHistory() {

      try {

        return JSON.parse(localStorage.getItem('aster_search_history') || '[]');

      } catch (e) {

        return [];

      }

    }

    function saveSearchQuery(query) {

      if (!query || query.length < 2) return;

      let list = getSearchHistory();

      list = list.filter(item => item.toLowerCase() !== query.toLowerCase());

      list.unshift(query);

      if (list.length > 20) list.pop();

      try {

        localStorage.setItem('aster_search_history', JSON.stringify(list));

      } catch (e) {}

      renderSearchHistory();

    }

    function deleteSearchHistoryItem(idx) {

      let list = getSearchHistory();

      list.splice(idx, 1);

      try {

        localStorage.setItem('aster_search_history', JSON.stringify(list));

      } catch (e) {}

      renderSearchHistory();

    }

    
    function renderSearchRecommendations() {
      const tasteContainer = document.getElementById('searchUserTasteChips');
      const genreContainer = document.getElementById('searchGenreBandChips');
      const genreLabel = document.getElementById('searchGenreBandLabel');
      if (!tasteContainer || !genreContainer) return;

      const artistMap = {};
      const historyList = (player.history || []).slice(0, 50);
      historyList.forEach(t => {
        if (t && t.artist) {
          const mainArtist = t.artist.split(/[&,•|/]|feat\.|ft\./i)[0].trim();
          if (mainArtist) {
            const count = player.playCounts[t.id] || 1;
            artistMap[mainArtist] = (artistMap[mainArtist] || 0) + count;
          }
        }
      });

      (player.favorites || []).forEach(t => {
        if (t && t.artist) {
          const mainArtist = t.artist.split(/[&,•|/]|feat\.|ft\./i)[0].trim();
          if (mainArtist) {
            artistMap[mainArtist] = (artistMap[mainArtist] || 0) + 3;
          }
        }
      });

      const sortedArtists = Object.keys(artistMap).sort((a, b) => artistMap[b] - artistMap[a]);
      const topTaste = sortedArtists.length > 0 ? sortedArtists.slice(0, 6) : ['Sheila On 7', 'Tulus', 'Coldplay', 'Bernadya', 'Sal Priadi', 'The Panturas'];

      tasteContainer.innerHTML = '';
      topTaste.forEach(artist => {
        const chip = document.createElement('span');
        chip.className = 'search-tag-chip taste-chip';
        chip.dataset.query = artist;
        chip.innerHTML = `${Icons.music(13)} ${artist}`;
        chip.addEventListener('click', () => {
          globalSearchInput.value = artist;
          hideSearchHistory();
          hideSearchSuggestions();
          runSearch(artist);
        });
        tasteContainer.appendChild(chip);
      });

      // Saran Band Populer & Genre Terkait
      const genreClusters = [
        {
          name: 'Indie & Pop Akustik Indo',
          keywords: ['tulus', 'sal priadi', 'bernadya', 'nadin amizah', 'hindia', 'fourtwnty', 'pamungkas', 'ardhito', 'fiersa', 'yura', 'idgitaf', 'batang senja', 'enau'],
          bands: ['Hindia', '.Feast', 'Fourtwnty', 'Reality Club', 'Barasuara', 'Efek Rumah Kaca', 'Danilla', 'Mocca']
        },
        {
          name: 'Pop Rock & Band Legendaris Indo',
          keywords: ['sheila on 7', 'dewa 19', 'noah', 'peterpan', 'padi', 'slank', 'seventeen', 'armada', 'ungu', 'last child', 'virgoun', 'the panturas', 'vierratale', 'changcuters'],
          bands: ['Sheila On 7', 'Dewa 19', 'The Changcuters', 'The Panturas', 'Padi Reborn', 'Superman Is Dead', 'Kotak', "Maliq & D\'Essentials"]
        },
        {
          name: 'Alternative Rock & Global Hits',
          keywords: ['coldplay', 'linkin park', 'my chemical romance', 'billie eilish', 'olivia rodrigo', 'oasis', 'radiohead', 'green day', 'queen', 'taylor swift', 'bruno mars'],
          bands: ['Coldplay', 'Oasis', 'Linkin Park', 'Radiohead', 'Arctic Monkeys', 'The 1975', 'Imagine Dragons', 'Maroon 5']
        },
        {
          name: 'J-Pop & Anime Hits',
          keywords: ['yoasobi', 'ado', 'eve', 'radwimps', 'aimer', 'kenshi yonezu', 'lisa', 'vaundy', 'official hige dandism'],
          bands: ['YOASOBI', 'RADWIMPS', 'Official HIGE DANDism', 'King Gnu', 'ONE OK ROCK', 'SPYAIR', 'MAN WITH A MISSION']
        }
      ];

      let bestCluster = genreClusters[1];
      let maxScore = -1;
      const listenedText = sortedArtists.join(' ').toLowerCase();

      genreClusters.forEach(cluster => {
        let score = 0;
        cluster.keywords.forEach(kw => {
          if (listenedText.includes(kw)) score += 3;
        });
        if (score > maxScore) {
          maxScore = score;
          bestCluster = cluster;
        }
      });

      if (genreLabel) {
        genreLabel.innerHTML = `${Icons.guitar(13)} Saran Band Populer (${bestCluster.name}):`;
      }

      genreContainer.innerHTML = '';
      bestCluster.bands.slice(0, 6).forEach(band => {
        const chip = document.createElement('span');
        chip.className = 'search-tag-chip band-chip';
        chip.dataset.query = band;
        chip.innerHTML = `${Icons.guitar(13)} ${band}`;
        chip.addEventListener('click', () => {
          globalSearchInput.value = band;
          hideSearchHistory();
          hideSearchSuggestions();
          runSearch(band);
        });
        genreContainer.appendChild(chip);
      });
    }

    function renderSearchHistory() {

      const listContainer = document.getElementById('searchHistoryList');

      if (!listContainer) return;

      const list = getSearchHistory();

      if (list.length === 0) {

        listContainer.innerHTML = '<div style="color: var(--text-muted); font-size: 11px; padding: 6px 0;">Belum ada riwayat pencarian</div>';

        return;

      }

      listContainer.innerHTML = '';

      list.forEach((q, idx) => {

        const item = document.createElement('div');

        item.className = 'search-history-item';

        item.innerHTML = `

          <div class="search-history-item-left">

            ${Icons.clock(13)}

            <span>${q}</span>

          </div>

          <button class="btn-del-history-item" title="Hapus pencarian ini">×</button>

        `;

        item.querySelector('.search-history-item-left').addEventListener('click', () => {

          globalSearchInput.value = q;

          hideSearchHistory();

          runSearch(q);

        });

        item.querySelector('.btn-del-history-item').addEventListener('click', (e) => {

          e.stopPropagation();

          deleteSearchHistoryItem(idx);

        });

        listContainer.appendChild(item);

      });

    }

    function showSearchHistory() {
      const dd = document.getElementById('searchHistoryDropdown');
      if (dd) {
        renderSearchHistory();
        renderSearchRecommendations();

        dd.classList.add('open');

      }

    }

    function hideSearchHistory() {

      const dd = document.getElementById('searchHistoryDropdown');

      if (dd) dd.classList.remove('open');

    }

    const searchSuggestionsBox = document.getElementById('searchSuggestionsBox');

    let suggestionTimer = null;

    let activeSuggestionIndex = -1;

    let currentSuggestions = [];

    function hideSearchSuggestions() {
      const boxes = [
        searchSuggestionsBox,
        document.getElementById('viewSearchSuggestionsBox')
      ].filter(Boolean);
      boxes.forEach(b => {
        b.classList.remove('visible');
        b.style.display = 'none';
        b.innerHTML = '';
      });
      activeSuggestionIndex = -1;
      currentSuggestions = [];
    }

    async function fetchSearchSuggestions(query) {

      if (!query || query.trim().length === 0) {

        hideSearchSuggestions();

        showSearchHistory();

        return;

      }

      hideSearchHistory();

      try {

        const res = await fetch(`/api/suggestions?q=${encodeURIComponent(query.trim())}`);

        if (!res.ok) return;

        const data = await res.json();

        const suggestions = data.suggestions || [];

        currentSuggestions = suggestions;

        if (suggestions.length === 0) {

          hideSearchSuggestions();

          return;

        }

        const boxes = [
          searchSuggestionsBox,
          document.getElementById('viewSearchSuggestionsBox')
        ].filter(Boolean);

        const html = suggestions.map((s, idx) => {
          const safeText = s.replace(/</g, '&lt;').replace(/>/g, '&gt;');
          const qEsc = query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const highlighted = safeText.replace(new RegExp(`(${qEsc})`, 'gi'), '<strong style="color: #a78bfa;">$1</strong>');
          return `
            <div class="suggestion-item" data-index="${idx}">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="opacity: 0.7; flex-shrink: 0;"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
              <span style="flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${highlighted}</span>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="opacity: 0.4; flex-shrink: 0;"><polyline points="9 18 15 12 9 6"/></svg>
            </div>
          `;
        }).join('');

        boxes.forEach(box => {
          box.innerHTML = html;
          box.querySelectorAll('.suggestion-item').forEach(item => {
            item.addEventListener('click', (e) => {
              e.stopPropagation();
              const idx = parseInt(item.dataset.index, 10);
              const chosen = currentSuggestions[idx];
              if (chosen) {
                if (globalSearchInput) globalSearchInput.value = chosen;
                const heroInp = document.getElementById('viewSearchHeroInput');
                if (heroInp) {
                  heroInp.value = chosen;
                  const btnClr = document.getElementById('btnClearViewSearchHero');
                  if (btnClr) btnClr.style.display = 'flex';
                }
                hideSearchSuggestions();
                runSearch(chosen);
              }
            });
          });
          box.classList.add('visible');
          box.style.display = 'block';
        });

      } catch (e) {

        hideSearchSuggestions();

      }

    }

    globalSearchInput.addEventListener('focus', () => {

      if (globalSearchInput.value.trim().length > 0) {

        fetchSearchSuggestions(globalSearchInput.value.trim());

      } else {

        showSearchHistory();

      }

    });

    globalSearchInput.addEventListener('click', () => {

      if (globalSearchInput.value.trim().length > 0) {

        fetchSearchSuggestions(globalSearchInput.value.trim());

      } else {

        showSearchHistory();

      }

    });

    document.addEventListener('click', (e) => {

      if (!e.target.closest('.search-input-wrapper')) {

        hideSearchHistory();

        hideSearchSuggestions();

      }

    });

    const btnClearHistory = document.getElementById('btnClearSearchHistory');

    if (btnClearHistory) {

      btnClearHistory.addEventListener('click', () => {

        localStorage.removeItem('aster_search_history');

        renderSearchHistory();

        showToast('Riwayat pencarian dihapus');

      });

    }

    document.querySelectorAll('.search-tag-chip').forEach(chip => {

      chip.addEventListener('click', () => {

        const q = chip.dataset.query;

        if (q) {

          globalSearchInput.value = q;

          hideSearchHistory();

          hideSearchSuggestions();

          runSearch(q);

        }

      });

    });

    globalSearchInput.addEventListener('keydown', (e) => {

      const items = searchSuggestionsBox ? searchSuggestionsBox.querySelectorAll('.suggestion-item') : [];

      if (searchSuggestionsBox && searchSuggestionsBox.classList.contains('visible') && items.length > 0) {

        if (e.key === 'ArrowDown') {

          e.preventDefault();

          activeSuggestionIndex = (activeSuggestionIndex + 1) % items.length;

          items.forEach((it, i) => it.classList.toggle('active', i === activeSuggestionIndex));

          if (currentSuggestions[activeSuggestionIndex]) {

            globalSearchInput.value = currentSuggestions[activeSuggestionIndex];

          }

          return;

        } else if (e.key === 'ArrowUp') {

          e.preventDefault();

          activeSuggestionIndex = (activeSuggestionIndex - 1 + items.length) % items.length;

          items.forEach((it, i) => it.classList.toggle('active', i === activeSuggestionIndex));

          if (currentSuggestions[activeSuggestionIndex]) {

            globalSearchInput.value = currentSuggestions[activeSuggestionIndex];

          }

          return;

        } else if (e.key === 'Escape') {

          hideSearchSuggestions();

          return;

        }

      }

      if (e.key === 'Enter') {

        hideSearchHistory();

        hideSearchSuggestions();

        runSearch(globalSearchInput.value.trim());

      }

    });

    const searchSvgIcon = document.querySelector('.search-svg-icon');
    if (searchSvgIcon) {
      searchSvgIcon.style.cursor = 'pointer';
      searchSvgIcon.addEventListener('click', () => {
        const q = globalSearchInput.value.trim();
        if (q) {
          hideSearchHistory();
          hideSearchSuggestions();
          runSearch(q);
        }
      });
    }

    globalSearchInput.addEventListener('input', () => {

      clearTimeout(suggestionTimer);

      clearTimeout(searchTimer);

      const q = globalSearchInput.value.trim();

      if (!q) {

        hideSearchSuggestions();

        showSearchHistory();

        return;

      }

      suggestionTimer = setTimeout(() => {

        fetchSearchSuggestions(q);

      }, 120);

    });

    let currentSearchResults = [];

    let currentSearchFilter = 'all';

    let lastSearchQuery = '';

    window.runSearch = runSearch;

    async function runSearch(query) {
      if (!query) return;
      saveSearchQuery(query);
      if (globalSearchInput) globalSearchInput.value = query;
      const heroInp = document.getElementById('viewSearchHeroInput');
      if (heroInp) {
        heroInp.value = query;
        const btnClr = document.getElementById('btnClearViewSearchHero');
        if (btnClr) btnClr.style.display = 'flex';
      }
      hideSearchHistory();
      hideSearchSuggestions();

      lastSearchQuery = query;

      currentSearchFilter = 'all';

      document.querySelectorAll('.search-filter-chip').forEach(c => {
        c.classList.toggle('active', c.dataset.filter === 'all');
      });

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
      if (albumsGrid) albumsGrid.innerHTML = '';
      if (similarGrid) similarGrid.innerHTML = '';

      try {

        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}&filter=songs`);

        const data = await res.json();

        const rawSearchResults = Array.isArray(data) ? data : (data.tracks || data.results || []);
        const studioList = rawSearchResults.filter(t => isPureStudioMusic(t));
        currentSearchResults = studioList.length > 0 ? studioList : rawSearchResults;

        // Determine real artist name from query or from top results

        let primaryArtist = '';

        const topTrack = currentSearchResults[0];

        if (topTrack && topTrack.artist) {

          primaryArtist = topTrack.artist.split(/[&,•|/]|feat\.|ft\./i)[0].trim();

        }

        const isArtistSearch = currentSearchFilter === 'artists' || (primaryArtist && query.trim().toLowerCase() === primaryArtist.toLowerCase());

        const artistQueryToFetch = primaryArtist || query.trim();

        // Check if query matches artist profile or discography (using extracted real artist name)

        fetch(`/api/artist?name=${encodeURIComponent(artistQueryToFetch)}`)

          .then(r => r.json())

          .then(artData => {

            if (artData && artData.top_tracks && artData.top_tracks.length > 0 && artistHeroCard) {

              artistHeroCard.style.display = 'block';

              const badgeText = isArtistSearch ? 'Hasil Artis Teratas' : `Musisi & Artis Terkait`;

              artistHeroCard.innerHTML = `

                <div class="artist-header-hero" style="padding: 20px 24px; margin-bottom: 0;">

                  <div class="artist-avatar-wrap" style="width: 80px; height: 80px;">

                    <img class="artist-avatar-img" src="${artData.thumbnail}" alt="" onerror="this.onerror=null;this.src='/icon-512.png'">

                  </div>

                  <div class="artist-hero-info">

                    <div class="artist-badge-verified">${badgeText}</div>

                    <h3 style="font-size: 22px; font-weight: 800; margin-bottom: 2px;">${artData.name}</h3>

                    <div style="font-size: 12px; color: var(--md-sys-color-on-surface-variant); margin-bottom: 10px;">${artData.monthly_listeners} • ${artData.bio.slice(0, 95)}...</div>

                    <div style="display:flex;gap:10px;flex-wrap:wrap;">

                      <button class="action-btn highlight btn-open-art-profile">Buka Profil & Bio Artis</button>

                      <button class="action-btn btn-play-art-top">Putar Musik Artis</button>

                      <button class="action-btn btn-shuffle-art-top" title="Acak Lagu Artis"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.8-1.1 2-1.7 3.3-1.7H22"/><path d="m18 2 4 4-4 4"/><path d="M2 6h1.4c1.3 0 2.5.6 3.3 1.7l6.1 8.6c.8 1.1 2 1.7 3.3 1.7H22"/><path d="m18 14 4 4-4 4"/></svg> Acak Lagu</button>

                    </div>

                  </div>

                </div>

              `;

              artistHeroCard.querySelector('.btn-open-art-profile').onclick = () => openArtistProfile(artData.name);

              artistHeroCard.querySelector('.btn-play-art-top').onclick = () => {

                player.setQueue(artData.top_tracks, 0);

                showToast(`Memutar top tracks ${artData.name}`);

              };

              const btnShuf = artistHeroCard.querySelector('.btn-shuffle-art-top');

              if (btnShuf) {

                btnShuf.onclick = () => {

                  const shuffled = [...artData.top_tracks].sort(() => Math.random() - 0.5);

                  player.setQueue(shuffled, 0);

                  showToast(`Mengacak lagu ${artData.name}`);

                };

              }

              // Also render albums in albums section (below songs)

              if (artData.albums && artData.albums.length > 0 && albumsSection && albumsGrid) {

                albumsSection.style.display = 'block';

                albumsGrid.innerHTML = '';

                artData.albums.forEach(alb => {

                  const card = document.createElement('div');

                  card.className = 'media-card';

                  card.innerHTML = `

                    <div class="card-img-wrap">

                      <img class="card-img" src="${alb.thumbnail || '/icon-512.png'}" alt="" onerror="this.onerror=null;this.src='/icon-512.png'">

                      <div class="card-play-overlay">${Icons.play(16)}</div>

                    </div>

                    <div class="card-title">${alb.title}</div>

                    <div class="card-artist">${alb.year} • ${alb.track_count} Lagu</div>

                  `;

                  card.onclick = () => openAlbumView(alb.title, artData.name);

                  albumsGrid.appendChild(card);

                });

              }

            }

          })

          .catch(() => {});

        renderFilteredSearch();

        // Also fetch similar genre / recommendations in background (non-blocking)
        if (similarSection && similarGrid) {
          fetch(`/api/search?q=${encodeURIComponent(query + ' lagu')}&filter=songs`)
            .then(r => r.json())
            .then(simData => {
              const rawSim = Array.isArray(simData) ? simData : (simData.tracks || simData.results || []);
              const simList = rawSim
                .filter(s => isPureStudioMusic(s) && !currentSearchResults.some(x => x.id === s.id))
                .slice(0, 6);

              if (simList.length > 0) {
                similarSection.style.display = 'block';
                similarGrid.innerHTML = '';
                simList.forEach((t, i) => {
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
                  const artLink = card.querySelector('.artist-link');
                  if (artLink) {
                    artLink.onclick = (e) => {
                      e.stopPropagation();
                      openArtistProfile(t.artist);
                    };
                  }
                  card.addEventListener('click', () => handleTrackClick(simList[i], simList, i));
                  attachTrackContextMenu(card, simList[i], () => simList);
                  similarGrid.appendChild(card);
                });
              } else {
                similarSection.style.display = 'none';
              }
            })
            .catch(() => {
              if (similarSection) similarSection.style.display = 'none';
            });
        }

      } catch (e) {

        tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--accent-red); padding: 30px;">Error: ${e.message}</td></tr>`;

      }

    }

    function isAiTrack(t) {

      if (!t) return false;

      const text = ((t.title || '') + ' ' + (t.artist || '')).toLowerCase();

      return /suno|udio|ai cover|vocaloid|ai song|generated by ai|ai music|ai version/i.test(text);

    }

    function isLongTrack(t) {

      if (!t) return false;

      const text = ((t.title || '') + ' ' + (t.artist || '')).toLowerCase();

      if (/1 jam|2 jam|full album|kompilasi|dj mix|nonstop|loop/i.test(text)) return true;

      let durSec = 0;

      if (typeof t.duration === 'string' && t.duration.includes(':')) {

        const p = t.duration.split(':').map(Number);

        durSec = p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1];

      } else if (typeof t.duration === 'number') {

        durSec = t.duration;

      }

      return durSec >= 600;

    }

    function isCoverOrKaraokeTrack(t) {

      if (!t) return false;

      const text = ((t.title || '') + ' ' + (t.artist || '')).toLowerCase();

      return /karaoke|instrumental|sing king|minus one|backing track|karaoke version|cover by|live cover|letsjamwithjames|akustik cover|acoustic cover|reaction|gitar tutorial|chord gitar/i.test(text);

    }

    function isNonMusicTrack(t) {

      if (!t) return false;

      const text = ((t.title || '') + ' ' + (t.artist || '')).toLowerCase();

      // Drama cina, shorts, cerita, sinopsis

      if (/dracin|drama cina|drama china|drama korea|alur cerita|sinopsis|film pendek|short movie|presiden|cinderella|ceo|sub indo|sub english|cerita sebelum tidur|dongeng|recap|rekam jejak|trailer|teaser|bts - episode|alur film|bedah film/i.test(text)) {

        return true;

      }

      // Sound effect, ASMR, Sleep sounds, Ambient

      if (/sound effect|sound effects|efek suara|sound fx|suara hujan|suara alam|white noise|brown noise|pink noise|binaural beats|frekuensi|frequency|asmr|hujan tidur|relaksasi tidur|suara burung|suara petir|gelombang otak|terapi tidur|sound system|audio test|check sound|sleep sounds/i.test(text)) {

        return true;

      }

      // Podcasts, ceramah, khotbah, audiobook

      if (/podcast|episode|eps\.|ceramah|khotbah|kajian|dongeng|audiobook|wawancara|talk show|stand up comedy/i.test(text)) {

        return true;

      }

      return false;

    }

    function isPureStudioMusic(t) {

      if (!t) return false;

      let durSec = 0;

      if (typeof t.duration === 'string' && t.duration.includes(':')) {

        const p = t.duration.split(':').map(Number);

        durSec = p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1];

      } else if (typeof t.duration === 'number') {

        durSec = t.duration;

      }

      // Tolak klip sound effect pendek (<50 detik) atau rekaman non-lagu panjang (>660 detik)

      if (durSec > 0 && (durSec < 50 || durSec > 660)) {

        return false;

      }

      return !isAiTrack(t) && !isLongTrack(t) && !isCoverOrKaraokeTrack(t) && !isNonMusicTrack(t);

    }

    function getTrackBadgeHtml(t) {
      if (isAiTrack(t)) {
        return `<span class="track-badge badge-ai" title="Musik AI / Suno / Udio"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M9 2v2"/><path d="M15 2v2"/><path d="M9 20v2"/><path d="M15 20v2"/></svg> Musik AI</span>`;
      }
      if (isLongTrack(t)) {
        return `<span class="track-badge badge-long" title="Durasi Panjang / 1 Jam Nonstop"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg> 1 Jam</span>`;
      }
      if (isCoverOrKaraokeTrack(t)) {
        return `<span class="track-badge badge-karaoke" title="Lagu Karaoke / Cover">${Icons.mic(12)} Karaoke/Cover</span>`;
      }
      return ''; // Clean M3 aesthetic: standard studio tracks require no repetitive badge clutter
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

      if (currentSearchFilter === 'pure') {

        const filtered = list.filter(t => isPureStudioMusic(t));

        list = filtered.length > 0 ? filtered : list;

      } else if (currentSearchFilter === 'cover_karaoke') {

        if (artistHeroCard) artistHeroCard.style.display = 'none';

        if (albumsSection) albumsSection.style.display = 'none';

        const filtered = list.filter(t => isCoverOrKaraokeTrack(t));

        if (filtered.length > 0) {

          list = filtered;

        } else if (lastSearchQuery) {

          tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 30px;">Mencari versi Karaoke & Cover...</td></tr>';

          try {

            const kRes = await fetch(`/api/search?q=${encodeURIComponent(lastSearchQuery + ' karaoke cover')}&filter=all`);

            const kData = await kRes.json();
            const rawK = Array.isArray(kData) ? kData : (kData.tracks || kData.results || []);
            if (rawK.length > 0) {
              list = rawK;
            }
          } catch(e) {}
        }
      } else if (currentSearchFilter === 'long') {
        if (artistHeroCard) artistHeroCard.style.display = 'none';
        if (albumsSection) albumsSection.style.display = 'none';
        const filtered = list.filter(t => isLongTrack(t));
        if (filtered.length > 0) {
          list = filtered;
        } else if (lastSearchQuery) {
          tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 30px;">Mencari kompilasi & video 1 jam nonstop...</td></tr>';
          try {
            const lRes = await fetch(`/api/search?q=${encodeURIComponent(lastSearchQuery + ' 1 jam')}&filter=videos`);
            const lData = await lRes.json();
            const rawL = Array.isArray(lData) ? lData : (lData.tracks || lData.results || []);
            if (rawL.length > 0) {
              list = rawL;
            }
          } catch(e) {}
        }
      } else if (currentSearchFilter === 'ai') {
        if (artistHeroCard) artistHeroCard.style.display = 'none';
        if (albumsSection) albumsSection.style.display = 'none';
        const filtered = list.filter(t => isAiTrack(t));
        if (filtered.length > 0) {
          list = filtered;
        } else if (lastSearchQuery) {
          tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 30px;">Mencari kreasi musik AI & AI Cover...</td></tr>';
          try {
            const aiRes = await fetch(`/api/search?q=${encodeURIComponent(lastSearchQuery + ' suno udio ai cover')}&filter=all`);
            const aiData = await aiRes.json();
            const rawAi = Array.isArray(aiData) ? aiData : (aiData.tracks || aiData.results || []);
            if (rawAi.length > 0) {
              list = rawAi;
            }
          } catch(e) {}
        }
      } else if (currentSearchFilter === 'video') {
        if (artistHeroCard) artistHeroCard.style.display = 'none';
        if (albumsSection) albumsSection.style.display = 'none';
        const filtered = list.filter(t => t.title.toLowerCase().includes('video') || t.title.toLowerCase().includes('mv') || t.title.toLowerCase().includes('live'));
        if (filtered.length > 0) {
          list = filtered;
        } else if (lastSearchQuery) {
          tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 30px;">Mencari Video & MV resmi...</td></tr>';
          try {
            const vRes = await fetch(`/api/search?q=${encodeURIComponent(lastSearchQuery)}&filter=videos`);
            const vData = await vRes.json();
            const rawV = Array.isArray(vData) ? vData : (vData.tracks || vData.results || []);
            if (rawV.length > 0) {
              list = rawV;
            }
          } catch(e) {}
        }
      } else if (currentSearchFilter === 'albums') {
        if (artistHeroCard) artistHeroCard.style.display = 'none';
        if (albumsSection) albumsSection.style.display = 'block';
        if (albumsGrid && albumsGrid.children.length === 0 && lastSearchQuery) {
          try {
            const albRes = await fetch(`/api/search?q=${encodeURIComponent(lastSearchQuery)}&filter=albums`);
            const albData = await albRes.json();
            const rawAlb = Array.isArray(albData) ? albData : (albData.tracks || albData.results || []);
            if (rawAlb.length > 0) {
              albumsGrid.innerHTML = '';
              rawAlb.slice(0, 6).forEach(alb => {

                const card = document.createElement('div');

                card.className = 'media-card';

                card.innerHTML = `

                  <div class="card-img-wrap">

                    <img class="card-img" src="${alb.thumbnail || 'icon-512.png'}" onerror="this.src='icon-512.png'" alt="">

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

      } else {

        // 'all': Default tetap menyaring konten non-musik aneh seperti ceramah/cerita tidur

        list = list.filter(t => !isNonMusicTrack(t));

      }

      if (list.length === 0) {

        list = currentSearchResults.filter(t => !isNonMusicTrack(t));

      }

      document.getElementById('searchMeta').textContent = `Ditemukan ${list.length} hasil untuk pencarian "${lastSearchQuery || ''}"`;

      tbody.innerHTML = '';

      if (list.length === 0) {

        tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 48px 16px;">

          <div style="font-size: 36px; margin-bottom: 10px;"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg></div>

          <div style="font-size: 15px; font-weight: 700; color: var(--text-primary); margin-bottom: 4px;">Tidak ada hasil ditemukan</div>

          <div style="font-size: 13px;">Coba gunakan kata kunci artis atau judul lagu lain untuk "${lastSearchQuery || ''}"</div>

        </td></tr>`;

        return;

      }

      list.forEach((t, i) => {

        const tr = document.createElement('tr');

        tr.className = 'track-row';

        const coverSrc = t.thumbnail || 'icon-192.png';

        tr.innerHTML = `

          <td class="track-num">${i + 1}</td>

          <td class="track-meta-cell">

            <div class="track-cover-mini-wrap">

              <img class="track-cover-mini" src="${coverSrc}" onerror="this.src='icon-192.png'" alt="">

            </div>

            <div>

              <div class="track-name-bold">${t.title} ${getTrackBadgeHtml(t)}</div>

              <div class="track-artist-muted"><span class="artist-link">${t.artist}</span></div>

            </div>

          </td>

          <td class="track-time-cell">${(!isNaN(Number(t.duration)) && Number(t.duration) > 0) ? fmt(Number(t.duration)) : (t.duration || '--:--')}</td>

          <td class="track-actions-cell">

            <button class="row-action-btn btn-play-next" title="Putar Setelah Lagu Ini (Play Next)">${Icons.playNext ? Icons.playNext(13) : Icons.next(13)}</button>

            <button class="row-action-btn btn-add-q" title="Tambahkan di Akhir Antrean (Add to Queue)">${Icons.plus(13)}</button>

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

        const bNext = tr.querySelector('.btn-play-next');

        if (bNext) {

          bNext.addEventListener('click', (e) => {

            e.stopPropagation();

            player.addToQueueNext(t);

            showToast(`Diputar setelah lagu ini: ${t.title}`);

          });

        }

        tr.querySelector('.btn-add-q').addEventListener('click', (e) => {

          e.stopPropagation();

          player.addToQueueEnd(t);

          showToast(`Ditambahkan di akhir antrean: ${t.title}`);

        });

        tr.querySelector('.btn-add-pl').addEventListener('click', (e) => {

          e.stopPropagation();

          openAddToPlaylistModal(t);

        });

        tr.querySelector('.btn-dl').addEventListener('click', (e) => {

          e.stopPropagation();

          downloadTrack(t);

        });

        tr.addEventListener('click', (e) => {
          if (e.target.closest('.row-action-btn, .artist-link, a, button')) return;
          startSmartAlgorithmicQueue(t);
        });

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

    // =========================================================================
    // SMART ALGORITHMIC QUEUE & HYBRID PERSONAL RECOMMENDATION
    // =========================================================================
    async function startSmartAlgorithmicQueue(selectedTrack) {
      if (!selectedTrack) return;
      showToast(`Memutar "${selectedTrack.title}" + Meracik Antrean Cerdas...`);

      // 1. Putar lagu pilihan seketika
      player.playTrack(selectedTrack);

      const smartQueue = [selectedTrack];
      const seenIds = new Set([selectedTrack.id]);

      // 2. Ambil musik yang sering diputar / riwayat favorit pengguna
      try {
        const topHistory = (player.history || []).slice(0, 15);
        const favList = (player.favorites || []).slice(0, 15);
        const userFrequentTracks = [...topHistory, ...favList];

        // Shuffle sedikit untuk variasi segar
        userFrequentTracks.sort(() => Math.random() - 0.5);

        // Sisipkan 2-3 lagu yang sering diputar
        let frequentCount = 0;
        for (const t of userFrequentTracks) {
          if (t && t.id && !seenIds.has(t.id)) {
            smartQueue.push(t);
            seenIds.add(t.id);
            frequentCount++;
            if (frequentCount >= 3) break;
          }
        }
      } catch (e) {}

      // 3. Panggil rekomendasi serupa (Auto Radio / Artist Tracks) secara non-blocking
      try {
        const radioUrl = `/api/radio?id=${encodeURIComponent(selectedTrack.id || '')}&artist=${encodeURIComponent(selectedTrack.artist || '')}&title=${encodeURIComponent(selectedTrack.title || '')}`;
        const res = await fetch(radioUrl);
        if (res.ok) {
          const data = await res.json();
          const recList = Array.isArray(data) ? data : (data.tracks || data.results || []);
          recList.forEach(t => {
            if (t && t.id && !seenIds.has(t.id)) {
              smartQueue.push(t);
              seenIds.add(t.id);
            }
          });
        }
      } catch (e) {}

      // 4. Jika rekomendasi radio kosong, cari lagu lain dari artis yang sama
      if (smartQueue.length < 4 && selectedTrack.artist) {
        try {
          const aRes = await fetch(`/api/search?q=${encodeURIComponent(selectedTrack.artist)}&filter=songs`);
          if (aRes.ok) {
            const aData = await aRes.json();
            const aList = Array.isArray(aData) ? aData : (aData.tracks || aData.results || []);
            aList.forEach(t => {
              if (t && t.id && !seenIds.has(t.id)) {
                smartQueue.push(t);
                seenIds.add(t.id);
              }
            });
          }
        } catch (e) {}
      }

      // Update antrean pemain secara dinamis
      player.queue = smartQueue;
      player.queueIndex = 0;
      renderStageQueue();
      renderQueue(player.queue, 0);
    }

    // =========================================================================
    // LYRIC WORD LEARNING (Kamus Kata Bahasa Inggris Singkat)
    // =========================================================================
    const ENGLISH_WORD_DICT = {
      miss: { pos: 'Kata Kerja', meaning: 'Merindukan, kehilangan, atau luput.', eg: 'I miss you so much.' },
      hate: { pos: 'Kata Kerja / Benda', meaning: 'Membenci / rasa tidak suka yang mendalam.', eg: 'I hate being alone.' },
      love: { pos: 'Kata Kerja / Benda', meaning: 'Mencintai, menyayangi, atau kasih sayang mendalam.', eg: 'All you need is love.' },
      heart: { pos: 'Kata Benda', meaning: 'Jantung atau hati nurani / perasaan terdalam.', eg: 'Listen to your heart.' },
      never: { pos: 'Kata Keterangan', meaning: 'Tidak pernah sama sekali.', eg: 'Never say never.' },
      always: { pos: 'Kata Keterangan', meaning: 'Selalu, senantiasa setiap waktu.', eg: 'I will always remember you.' },
      forever: { pos: 'Kata Keterangan', meaning: 'Selamanya, abadi tanpa akhir.', eg: 'Together forever.' },
      together: { pos: 'Kata Keterangan', meaning: 'Bersama-sama, berdampingan.', eg: 'We stand together.' },
      without: { pos: 'Kata Depan', meaning: 'Tanpa, bebas dari, tidak menyertakan.', eg: 'I can\'t live without you.' },
      crying: { pos: 'Kata Kerja (V-ing)', meaning: 'Sedang menangis atau meratapi kesedihan.', eg: 'Stop crying your heart out.' },
      smile: { pos: 'Kata Benda / Kerja', meaning: 'Senyuman atau tersenyum manis.', eg: 'A smile can heal a wound.' },
      dream: { pos: 'Kata Benda / Kerja', meaning: 'Mimpi, angan-angan, atau cita-cita.', eg: 'Dream big and dare to fail.' },
      lonely: { pos: 'Kata Sifat', meaning: 'Kesepian, merasa sunyi dan terisolasi.', eg: 'A lonely night in the city.' },
      tears: { pos: 'Kata Benda', meaning: 'Tetesan air mata saat menangis.', eg: 'No more tears to cry.' },
      pain: { pos: 'Kata Benda', meaning: 'Rasa sakit fisik maupun kepedihan batin.', eg: 'Time heals all pain.' },
      stay: { pos: 'Kata Kerja', meaning: 'Tinggal, menetap, atau jangan pergi.', eg: 'Stay with me tonight.' },
      leave: { pos: 'Kata Kerja', meaning: 'Meninggalkan, pamit, atau pergi menjauh.', eg: 'Don\'t leave me behind.' },
      hope: { pos: 'Kata Kerja / Benda', meaning: 'Berharap atau keyakinan akan masa depan baik.', eg: 'There is always hope.' },
      soul: { pos: 'Kata Benda', meaning: 'Jiwa, sukma, atau esensi terdalam manusia.', eg: 'Music speaks to the soul.' },
      light: { pos: 'Kata Benda / Sifat', meaning: 'Cahaya penerang, sinar, atau ringan.', eg: 'You are the light in my life.' }
    };

    let activeWordPopover = null;

    function handleWordLearning(rawWord, event, spanEl) {
      if (!rawWord) return;
      const cleanWord = rawWord.toLowerCase().replace(/[^a-z']/g, '').trim();
      if (!cleanWord || cleanWord.length <= 1) return;

      if (activeWordPopover) {
        activeWordPopover.remove();
        activeWordPopover = null;
      }

      const info = ENGLISH_WORD_DICT[cleanWord] || {
        pos: 'Kosakata Musik',
        meaning: `Kata bahasa Inggris: "${cleanWord}". Umum dipakai dalam lirik untuk menggambarkan suasana hati.`,
        eg: `Penggalan lirik: "${spanEl.closest('.lyric-item')?.textContent.slice(0, 40) || cleanWord}..."`
      };

      const popover = document.createElement('div');
      popover.className = 'lyric-learning-popover';
      popover.innerHTML = `
        <div class="lyric-learning-header">
          <span class="lyric-learning-word">${cleanWord.toUpperCase()}</span>
          <span class="lyric-learning-pos">${info.pos}</span>
          <button class="btn-popover-close" style="font-size: 14px; padding: 2px 6px;">&times;</button>
        </div>
        <div class="lyric-learning-meaning"><b>Arti Singkat:</b> ${info.meaning}</div>
        <div class="lyric-learning-example">"${info.eg}"</div>
        <button class="lyric-learning-ask-ai-btn">Tanya Makna Mendalam ke AI</button>
      `;

      popover.querySelector('.btn-popover-close').onclick = (e) => {
        e.stopPropagation();
        popover.remove();
        activeWordPopover = null;
      };

      popover.querySelector('.lyric-learning-ask-ai-btn').onclick = (e) => {
        e.stopPropagation();
        popover.remove();
        activeWordPopover = null;
        if (typeof openAiDrawer === 'function') openAiDrawer();
        const input = document.getElementById('inputAiMessage');
        if (input) {
          input.value = `Apa arti dan makna kata "${cleanWord}" dalam konteks lagu "${player.currentTrack?.title || ''}"?`;
          setTimeout(() => document.getElementById('aiChatForm')?.dispatchEvent(new Event('submit')), 100);
        }
      };

      document.body.appendChild(popover);
      activeWordPopover = popover;

      // Hitung koordinat presisi di atas kata
      const rect = spanEl.getBoundingClientRect();
      const topPos = Math.max(10, rect.top - 160);
      const leftPos = Math.min(window.innerWidth - 320, Math.max(10, rect.left - 40));
      popover.style.top = `${topPos}px`;
      popover.style.left = `${leftPos}px`;

      // Auto dismiss jika klik di luar
      const dismissHandler = (e) => {
        if (!popover.contains(e.target) && e.target !== spanEl) {
          popover.remove();
          activeWordPopover = null;
          document.removeEventListener('click', dismissHandler);
        }
      };
      setTimeout(() => document.addEventListener('click', dismissHandler), 100);
    }

    if (window.lyricsEngine) {
      lyricsEngine.onWordClick = handleWordLearning;
    }

    // =========================================================================
    // TAP-TO-SYNC & SNAP-TO-SONG CONTROLS
    // =========================================================================
    const btnTapToSync = document.getElementById('btnTapToSync');
    const btnSnapSyncLyrics = document.getElementById('btnSnapSyncLyrics');
    let isTapToSyncActive = false;

    if (btnTapToSync) {
      btnTapToSync.addEventListener('click', () => {
        isTapToSyncActive = !isTapToSyncActive;
        lyricsEngine.isTapToSyncActive = isTapToSyncActive;
        btnTapToSync.classList.toggle('highlight', isTapToSyncActive);
        const syncBar = document.getElementById('lyricsSyncBar');
        const syncBtn = document.getElementById('btnToggleSyncBar');
        if (syncBar) {
          syncBar.classList.toggle('hidden', !isTapToSyncActive);
          if (syncBtn) syncBtn.classList.toggle('highlight', isTapToSyncActive);
        }
        document.getElementById('lyricsOverlay')?.classList.toggle('tap-to-sync-active', isTapToSyncActive);
        showToast(isTapToSyncActive ? 'Mode Pas-kan Lirik Aktif: Musik tetap jalan, klik bait lirik saat penyanyi bernyanyi untuk langsung pas!' : 'Mode Pas-kan Lirik Dimatikan');
      });
    }

    if (lyricsEngine) {
      lyricsEngine.onLineSyncClick = (lineIdx, line) => {
        if (!player.audio || isNaN(player.audio.currentTime)) return;
        const curMs = player.audio.currentTime * 1000;
        const delta = lyricsEngine.syncLineToTime(lineIdx, curMs);
        if (player.currentTrack?.id && currentLyricsDoc) {
          persistCustomLyrics(player.currentTrack, currentLyricsDoc);
        }
        showToast(`Bait ${lineIdx + 1} disinkronkan ke [${Math.floor(curMs/1000)}s]!`);
      };

      lyricsEngine.onScrollOffsetChange = (isFarFromCurrent) => {
        if (btnSnapSyncLyrics) {
          const isModalOpen = document.body.classList.contains('karaoke-panel-active') ||
            document.body.classList.contains('lyrics-queue-active') ||
            !document.getElementById('karaokeControlPanel')?.classList.contains('hidden') ||
            document.getElementById('lyricsOverlay')?.classList.contains('show-lyrics-queue');
          btnSnapSyncLyrics.classList.toggle('hidden', !isFarFromCurrent || isModalOpen);
        }
      };
    }

    if (btnSnapSyncLyrics) {
      btnSnapSyncLyrics.addEventListener('click', () => {
        if (lyricsEngine) lyricsEngine.snapToActiveLine();
      });
    }

    // =========================================================================
    // SEAMLESS VIDEO & LYRICS MODE TRANSITION ENGINE (YTM DUAL MODE)
    // =========================================================================
    let isLyricsVideoModeActive = false;
    Object.defineProperty(window, 'isLyricsVideoModeActive', {
      get: () => isLyricsVideoModeActive,
      set: (val) => { isLyricsVideoModeActive = val; },
      configurable: true
    });
    let videoPlaybackStartTime = 0;
    let videoPlaybackStartSec = 0;
    let lastReportedVideoTime = 0;
    let videoWasAudioPlaying = false;
    let videoSubtitleInterval = null;

    let modalVideoStartTime = 0;
    let modalVideoStartSec = 0;
    let modalWasAudioPlaying = false;

    // Listen to real-time YouTube iframe messages (enablejsapi=1)
    window.addEventListener('message', (e) => {
      try {
        const data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        if (!data) return;

        // Detect YouTube iframe embed playback errors (101/150: embed restricted, 100: not found/private, 2/5: invalid param)
        const isError = data.event === 'onError' || data.event === 'onPlayerError' ||
          (data.event === 'infoDelivery' && data.info && (data.info.errorCode || (typeof data.info === 'number' && [2, 5, 100, 101, 150].includes(data.info))));
        if (isError) {
          console.warn('YouTube embed restricted or unavailable:', data);
          if (isLyricsVideoModeActive) {
            const trackObj = player?.currentTrack;
            if (trackObj) {
              if (trackObj.videoCandidates && trackObj.videoCandidates.length > 1) {
                const nextIdx = ((trackObj.videoCandidateIndex || 0) + 1);
                if (nextIdx < trackObj.videoCandidates.length) {
                  trackObj.videoCandidateIndex = nextIdx;
                  const nextCand = trackObj.videoCandidates[nextIdx];
                  trackObj.officialVideoId = nextCand.id;
                  console.log(`Auto-switching to alternative video (${nextIdx + 1}/${trackObj.videoCandidates.length}):`, nextCand.id);
                  if (typeof showToast === 'function') {
                    showToast(`🎬 Klip dibatasi, beralih ke: ${nextCand.title || 'alternatif'}`);
                  }
                  if (typeof window.loadVideoIframe === 'function') {
                    window.loadVideoIframe(nextCand.id);
                    return;
                  }
                }
              } else if (!trackObj._resolvingAlt) {
                trackObj._resolvingAlt = true;
                if (typeof showToast === 'function') {
                  showToast('🎬 Klip dibatasi label, mencari video alternatif...');
                }
                const failedId = trackObj.officialVideoId || trackObj.id || '';
                fetch(`/api/video-search?title=${encodeURIComponent(trackObj.title || '')}&artist=${encodeURIComponent(trackObj.artist || '')}&exclude_id=${encodeURIComponent(failedId)}`)
                  .then(r => r.json())
                  .then(vData => {
                    trackObj._resolvingAlt = false;
                    if (vData && vData.videos && vData.videos.length > 0) {
                      trackObj.videoCandidates = vData.videos;
                      trackObj.videoCandidateIndex = 0;
                      trackObj.officialVideoId = vData.videos[0].id;
                      if (typeof window.loadVideoIframe === 'function') {
                        window.loadVideoIframe(vData.videos[0].id);
                        return;
                      }
                    }
                    document.getElementById('fullVideoFallbackBanner')?.classList.remove('hidden');
                  })
                  .catch(() => {
                    trackObj._resolvingAlt = false;
                    document.getElementById('fullVideoFallbackBanner')?.classList.remove('hidden');
                  });
                return;
              }
            }
            document.getElementById('fullVideoFallbackBanner')?.classList.remove('hidden');
          }
        }

        if (data.event === 'infoDelivery' && data.info) {
          if (typeof data.info.duration === 'number' && data.info.duration > 0) {
            videoTotalDuration = data.info.duration;
            const durLbl = document.getElementById('lblFullVideoDuration');
            if (durLbl) durLbl.textContent = fmt(data.info.duration);
          }
          if (typeof data.info.videoLoadedFraction === 'number') {
            const buf = document.getElementById('fullVideoScrubBuffer');
            if (buf) buf.style.width = (data.info.videoLoadedFraction * 100) + '%';
          }
          if (typeof data.info.currentTime === 'number') {
            lastReportedVideoTime = data.info.currentTime;
            videoPlaybackStartSec = data.info.currentTime;
            videoPlaybackStartTime = Date.now();
            document.getElementById('fullVideoFallbackBanner')?.classList.add('hidden');
            if (isLyricsVideoModeActive) {
              updateLyricsVideoSubtitle(data.info.currentTime * 1000);
              updateVideoControlsUI(data.info.currentTime);
            }
          }
        }
        if (data.event === 'onStateChange') {
          if (data.info === 2) {
            // Paused
            videoPlaybackStartSec = getLiveVideoCurrentTime();
            videoPlaybackStartTime = 0;
            if (typeof setVideoPlayState === 'function') setVideoPlayState(false);
          } else if (data.info === 1) {
            // Playing
            videoPlaybackStartTime = Date.now();
            if (typeof setVideoPlayState === 'function') setVideoPlayState(true);
          }
        }
      } catch (_) {}
    });

    function getLiveVideoCurrentTime() {
      if (videoPlaybackStartTime > 0) {
        const elapsed = (Date.now() - videoPlaybackStartTime) / 1000;
        return videoPlaybackStartSec + elapsed;
      }
      if (typeof window.lastReportedVideoTime === 'number' && window.lastReportedVideoTime > 0) {
        return window.lastReportedVideoTime;
      }
      if (lastReportedVideoTime > 0) return lastReportedVideoTime;
      return player.audio ? (player.audio.currentTime || 0) : 0;
    }
    window.getLiveVideoCurrentTime = getLiveVideoCurrentTime;

    // Helper to resolve authentic 11-char YouTube Video ID (fixes "bug the video is unvalible")
    async function resolveYouTubeVideoId(track) {
      if (!track) return null;
      // 1. If track already has verified officialVideoId
      if (track.officialVideoId && track.officialVideoId.length === 11) {
        return track.officialVideoId;
      }
      // 2. Query backend /api/video-search to get authentic official music video clips (bypasses Topic embeds)
      try {
        const qTitle = encodeURIComponent(track.title || '');
        const qArtist = encodeURIComponent(track.artist || '');
        const excludeId = encodeURIComponent(track.id || '');
        const res = await fetch(`/api/video-search?title=${qTitle}&artist=${qArtist}&exclude_id=${excludeId}`);
        if (res.ok) {
          const data = await res.json();
          if (data && data.videos && data.videos.length > 0) {
            track.videoCandidates = data.videos;
            track.videoCandidateIndex = 0;
            track.officialVideoId = data.videos[0].id;
            track.youtubeId = data.videos[0].id;
            return data.videos[0].id;
          }
        }
      } catch (e) {
        console.warn('[VideoResolver] Video search API failed:', e);
      }
      // 3. Fallbacks if offline or search failed
      if (track.youtubeId && track.youtubeId.length === 11) return track.youtubeId;
      if (track.videoId && track.videoId.length === 11) return track.videoId;
      if (track.id && track.id.length === 11 && !track.id.includes(' ') && !track.id.includes(':') && !track.id.includes('/')) {
        return track.id;
      }
      return null;
    }
    window.resolveYouTubeVideoId = resolveYouTubeVideoId;

    let isVideoSubtitlesEnabled = true;
    function updateLyricsVideoSubtitle(timeMs) {
      const subEl = document.getElementById('fullVideoSubtitleLine');
      if (!subEl) return;
      if (!isVideoSubtitlesEnabled) {
        subEl.classList.add('hidden');
        return;
      }
      subEl.classList.remove('hidden');
      if (!lyricsEngine || !lyricsEngine.doc || !lyricsEngine.doc.lines || !lyricsEngine.doc.lines.length) {
        subEl.innerHTML = '<span class="sub-placeholder">Video klip musik sedang diputar...</span>';
        return;
      }
      const lines = lyricsEngine.doc.lines;
      const curLine = lines.find(l => timeMs >= l.start && timeMs <= (l.end || (l.start + 6000)));
      if (curLine) {
        if (curLine.words && curLine.words.length) {
          const wHtml = curLine.words.map(w => {
            const isWordActive = timeMs >= w.start && timeMs <= w.end;
            return `<span class="${isWordActive ? 'sub-highlight' : ''}">${w.text}</span>`;
          }).join(' ');
          subEl.innerHTML = wHtml;
        } else {
          subEl.innerHTML = `<span class="sub-highlight">${curLine.text}</span>`;
        }
      }
    }

    let fullVideoWasLyricsOpen = false;

    async function switchLyricsToVideoMode(track) {
      const t = track || player.currentTrack;
      if (!t || !t.id) {
        showToast('Pilih lagu terlebih dahulu untuk memutar video.');
        return;
      }

      // Check if lyrics overlay is open, and close it so video is TRUE 100% FULL SCREEN
      const lyricsOverlay = document.getElementById('lyricsOverlay');
      fullVideoWasLyricsOpen = lyricsOverlay && lyricsOverlay.classList.contains('visible');
      if (fullVideoWasLyricsOpen) {
        toggleLyrics(false);
      }

      // Pastikan lirik sudah termuat di lyricsEngine untuk subtitle sinkron
      if (!lyricsEngine || !lyricsEngine.doc || !lyricsEngine.doc.lines || !lyricsEngine.doc.lines.length) {
        if (typeof loadLyricsForTrack === 'function') {
          loadLyricsForTrack(t);
        }
      }

      // 1. Ambil posisi detik pemutaran audio saat ini
      const curSec = Math.floor(player.audio ? (player.audio.currentTime || 0) : 0);
      videoPlaybackStartSec = curSec;
      videoPlaybackStartTime = Date.now();
      lastReportedVideoTime = curSec;
      videoWasAudioPlaying = player.isPlaying && player.audio && !player.audio.paused;

      // 2. Pause audio element agar tidak ada suara ganda
      if (player.audio && !player.audio.paused) {
        player.audio.pause();
      }

      // 3. Mark video mode active & update dock button
      isLyricsVideoModeActive = true;
      document.getElementById('btnDockVideo')?.classList.add('active');
      document.body.classList.add('video-mode-active');

      // 4. Buka #fullVideoOverlay SECARA INSTAN (0ms delay!)
      const overlay = document.getElementById('fullVideoOverlay');
      if (overlay) {
        overlay.classList.remove('hidden');
        const vTitle = document.getElementById('fullVideoTitle');
        const vArtist = document.getElementById('fullVideoArtist');
        if (vTitle) vTitle.textContent = t.title;
        if (vArtist) vArtist.textContent = t.artist;
        const extBtn = document.getElementById('btnFullVideoExternal');
        if (extBtn) extBtn.href = `https://www.youtube.com/results?search_query=${encodeURIComponent((t.title || '') + ' ' + (t.artist || ''))}`;
        const fbYt = document.getElementById('btnFallbackOpenYoutube');
        if (fbYt) fbYt.href = `https://www.youtube.com/results?search_query=${encodeURIComponent((t.title || '') + ' ' + (t.artist || ''))}`;
        document.getElementById('fullVideoFallbackBanner')?.classList.add('hidden');
      }

      // 5. Muat iframe dengan ID video resmi atau resolve
      const loadVideoIframe = (ytId) => {
        if (!ytId) return;
        document.getElementById('fullVideoFallbackBanner')?.classList.add('hidden');
        const iframe = document.getElementById('fullVideoIframe');
        if (iframe) {
          const originParam = (typeof window !== 'undefined' && window.location && window.location.origin && window.location.origin.startsWith('http'))
            ? encodeURIComponent(window.location.origin)
            : 'https://www.youtube.com';
          iframe.src = `https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&start=${curSec}&enablejsapi=1&playsinline=1&rel=0&controls=0&modestbranding=1&iv_load_policy=3&fs=0&disablekb=1&autohide=1&origin=${originParam}&widget_referrer=${originParam}`;
        }
        const extBtn = document.getElementById('btnFullVideoExternal');
        if (extBtn) extBtn.href = `https://www.youtube.com/watch?v=${ytId}&t=${curSec}s`;
        const fbYt = document.getElementById('btnFallbackOpenYoutube');
        if (fbYt) fbYt.href = `https://www.youtube.com/watch?v=${ytId}&t=${curSec}s`;
      };
      window.loadVideoIframe = loadVideoIframe;

      if (t.officialVideoId && t.officialVideoId.length === 11) {
        loadVideoIframe(t.officialVideoId);
      } else {
        showToast(`🎬 Mencari klip video resmi...`);
        resolveYouTubeVideoId(t).then(resolvedId => {
          if (resolvedId && isLyricsVideoModeActive) {
            loadVideoIframe(resolvedId);
          } else if (isLyricsVideoModeActive) {
            document.getElementById('fullVideoFallbackBanner')?.classList.remove('hidden');
          }
        });
      }

      const cycleAlternateVideoClip = () => {
        showToast('🎬 Mencari klip video musik alternatif...');
        if (!t.videoCandidates || t.videoCandidates.length <= 1) {
          const failedId = t.officialVideoId || t.id || '';
          fetch(`/api/video-search?title=${encodeURIComponent(t.title || '')}&artist=${encodeURIComponent(t.artist || '')}&exclude_id=${encodeURIComponent(failedId)}`)
            .then(r => r.json())
            .then(data => {
              if (data && data.videos && data.videos.length > 0) {
                t.videoCandidates = data.videos;
                t.videoCandidateIndex = 0;
                const nextCand = data.videos[0];
                t.officialVideoId = nextCand.id;
                loadVideoIframe(nextCand.id);
                document.getElementById('fullVideoFallbackBanner')?.classList.add('hidden');
                showToast(`🎬 Menemukan klip: ${nextCand.title || 'alternatif'}`);
              } else {
                window.open(`https://www.youtube.com/results?search_query=${encodeURIComponent((t.title || '') + ' ' + (t.artist || '') + ' music video')}`, '_blank');
              }
            })
            .catch(() => {
              window.open(`https://www.youtube.com/results?search_query=${encodeURIComponent((t.title || '') + ' ' + (t.artist || '') + ' music video')}`, '_blank');
            });
          return;
        }
        t.videoCandidateIndex = ((t.videoCandidateIndex || 0) + 1) % t.videoCandidates.length;
        const cand = t.videoCandidates[t.videoCandidateIndex];
        t.officialVideoId = cand.id;
        loadVideoIframe(cand.id);
        document.getElementById('fullVideoFallbackBanner')?.classList.add('hidden');
        showToast(`🎬 Klip alternatif (${t.videoCandidateIndex + 1}/${t.videoCandidates.length})`);
      };

      const altBtn = document.getElementById('btnFallbackAltVideo');
      if (altBtn) altBtn.onclick = cycleAlternateVideoClip;
      const topAltBtn = document.getElementById('btnFullVideoChangeClip');
      if (topAltBtn) topAltBtn.onclick = cycleAlternateVideoClip;

      // 6. Jalankan subtitle sync loop & custom video controls update
      if (videoSubtitleInterval) clearInterval(videoSubtitleInterval);
      videoSubtitleInterval = setInterval(() => {
        if (isLyricsVideoModeActive) {
          const liveTime = getLiveVideoCurrentTime();
          updateLyricsVideoSubtitle(liveTime * 1000);
          if (typeof updateVideoControlsUI === 'function') {
            updateVideoControlsUI(liveTime);
          }
        }
      }, 100);

      // 7. Sembunyikan banner fallback secara default
      document.getElementById('fullVideoFallbackBanner')?.classList.add('hidden');
      if (window.videoPlaybackHealthTimer) {
        clearInterval(window.videoPlaybackHealthTimer);
        window.videoPlaybackHealthTimer = null;
      }

      showToast(`🎬 Layar Penuh Video Klip (${fmt(curSec)}) — Posisi lagu berlanjut mulus`);
    }

    function switchLyricsToSongMode() {
      if (!isLyricsVideoModeActive) return;

      if (window.videoPlaybackHealthTimer) {
        clearInterval(window.videoPlaybackHealthTimer);
        window.videoPlaybackHealthTimer = null;
      }

      // 1. Dapatkan posisi detik video saat ini
      const videoSec = getLiveVideoCurrentTime();

      // 2. Hentikan video dan bersihkan interval
      isLyricsVideoModeActive = false;
      if (videoSubtitleInterval) {
        clearInterval(videoSubtitleInterval);
        videoSubtitleInterval = null;
      }
      const iframe = document.getElementById('fullVideoIframe');
      if (iframe) iframe.src = '';

      // 3. Sembunyikan #fullVideoOverlay
      document.getElementById('fullVideoOverlay')?.classList.add('hidden');
      document.getElementById('fullVideoFallbackBanner')?.classList.add('hidden');
      document.getElementById('btnDockVideo')?.classList.remove('active');
      document.body.classList.remove('video-mode-active');

      // 4. Jika sebelumnya user membuka dari tampilan lirik, buka kembali lirik
      if (fullVideoWasLyricsOpen) {
        toggleLyrics(true);
      }

      // 5. Atur posisi audio ke detik video yang tepat dan lanjutkan pemutaran
      if (player.audio) {
        player.audio.currentTime = videoSec;
        if (player.isPlaying || videoWasAudioPlaying) {
          player.audio.play().catch(() => {});
        }
      }

      // 6. Update engine lirik langsung ke detik tersebut
      const isSpike = player.detectVocalSpike ? player.detectVocalSpike() : false;
      if (lyricsEngine && lyricsEngine.update) {
        lyricsEngine.update(videoSec * 1000, isSpike);
        setTimeout(() => {
          if (lyricsEngine.scrollToActive) lyricsEngine.scrollToActive(true);
        }, 100);
      }

      showToast(`🎵 Melanjutkan Audio (${fmt(videoSec)}) — Transisi mulus tanpa mengulang`);
    }

    function openMusicVideoModal(track) {
      const t = track || player.currentTrack;
      if (!t || !t.id) {
        showToast('Pilih lagu terlebih dahulu untuk memutar video.');
        return;
      }

      const curSec = Math.floor(player.audio ? (player.audio.currentTime || 0) : 0);
      modalVideoStartSec = curSec;
      modalVideoStartTime = Date.now();
      lastReportedVideoTime = curSec;
      modalWasAudioPlaying = player.isPlaying && player.audio && !player.audio.paused;

      if (player.audio && !player.audio.paused) {
        player.audio.pause();
      }

      let modal = document.getElementById('modalMusicVideo');
      if (!modal) {
        modal = document.createElement('div');
        modal.id = 'modalMusicVideo';
        modal.className = 'modal-backdrop';
        modal.innerHTML = `
          <div class="modal-card" style="width: 760px; max-width: 95vw; background: #0b0f19; border: 1px solid rgba(255,255,255,0.15); border-radius: 18px; overflow: hidden; padding: 0; box-shadow: 0 25px 50px rgba(0,0,0,0.85);">
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 14px 20px; background: rgba(255,255,255,0.05); border-bottom: 1px solid rgba(255,255,255,0.1);">
              <div style="font-weight: 700; color: #fff; font-size: 14px; display: flex; align-items: center; gap: 8px;">
                <span>🎬 Video Asli Musik</span>
                <span id="videoModalTrackTitle" style="color: var(--md-sys-color-primary); font-size: 12px;"></span>
              </div>
              <div style="display: flex; align-items: center; gap: 8px;">
                <button id="btnVideoModalToTheater" class="action-btn" style="padding: 4px 10px; font-size: 11px; border-radius: 8px;" title="Beralih ke Layar Penuh Lirik & Video">Mode Teater & Lirik</button>
                <button id="btnCloseMusicVideo" style="background: none; border: none; color: #fff; font-size: 22px; cursor: pointer; line-height: 1;">&times;</button>
              </div>
            </div>
            <div style="position: relative; width: 100%; padding-top: 56.25%; background: #000;">
              <iframe id="musicVideoIframe" style="position: absolute; top:0; left:0; width: 100%; height: 100%; border: none;" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>
            </div>
          </div>
        `;
        document.body.appendChild(modal);

        modal.querySelector('#btnCloseMusicVideo').onclick = () => {
          closeMusicVideoModal(true);
        };

        modal.querySelector('#btnVideoModalToTheater').onclick = () => {
          const liveSec = getModalLiveVideoTime();
          closeMusicVideoModal(false);
          switchLyricsToVideoMode(player.currentTrack);
        };
      }

      modal.querySelector('#videoModalTrackTitle').textContent = `${t.title} - ${t.artist}`;
      modal.querySelector('#musicVideoIframe').src = `https://www.youtube-nocookie.com/embed/${t.id}?autoplay=1&start=${curSec}&enablejsapi=1&rel=0&controls=0&modestbranding=1&iv_load_policy=3&fs=0&disablekb=1`;
      modal.classList.remove('hidden');
    }

    function getModalLiveVideoTime() {
      if (typeof window.lastReportedVideoTime === 'number' && window.lastReportedVideoTime > 0) {
        return window.lastReportedVideoTime;
      }
      if (lastReportedVideoTime > 0) return lastReportedVideoTime;
      if (modalVideoStartTime > 0) {
        const elapsed = (Date.now() - modalVideoStartTime) / 1000;
        return modalVideoStartSec + elapsed;
      }
      return modalVideoStartSec;
    }

    function closeMusicVideoModal(resumeAudio = true) {
      const modal = document.getElementById('modalMusicVideo');
      if (!modal) return;
      const iframe = modal.querySelector('#musicVideoIframe');
      if (iframe) iframe.src = '';
      modal.classList.add('hidden');

      if (resumeAudio) {
        const liveSec = getModalLiveVideoTime();
        if (player.audio) {
          player.audio.currentTime = liveSec;
          if (player.isPlaying || modalWasAudioPlaying) {
            player.audio.play().catch(() => {});
          }
        }
        const isSpike = player.detectVocalSpike ? player.detectVocalSpike() : false;
        lyricsEngine.update(liveSec * 1000, isSpike);
        showToast(`🎵 Melanjutkan lagu pada ${fmt(liveSec)} — Tanpa mengulang`);
      }
    }

    // Full Screen Video Overlay & Buttons wiring
    document.getElementById('btnFullVideoClose')?.addEventListener('click', () => {
      switchLyricsToSongMode();
    });

    document.getElementById('btnFallbackReturnAudio')?.addEventListener('click', () => {
      switchLyricsToSongMode();
    });

    document.getElementById('btnFullVideoSubToggle')?.addEventListener('click', () => {
      isVideoSubtitlesEnabled = !isVideoSubtitlesEnabled;
      const subEl = document.getElementById('fullVideoSubtitleLine');
      const lbl = document.getElementById('lblFullVideoSub');
      if (lbl) lbl.textContent = isVideoSubtitlesEnabled ? 'Sub: Aktif' : 'Sub: Mati';
      if (subEl) subEl.classList.toggle('hidden', !isVideoSubtitlesEnabled);
      showToast(isVideoSubtitlesEnabled ? 'Subtitle lirik diaktifkan' : 'Subtitle lirik disembunyikan');
    });

    async function searchAlternativeVideo() {
      const t = player.currentTrack;
      if (!t) return;
      showToast('🔍 Mencari video klip resmi alternatif...');
      try {
        const q = encodeURIComponent(`${t.title} ${t.artist} official video`);
        const res = await fetch(`/api/search?q=${q}`);
        if (res.ok) {
          const results = await res.json();
          const items = Array.isArray(results) ? results : (results.results || []);
          const alt = items.find(it => it.id && it.id !== t.youtubeId && it.id.length === 11);
          if (alt) {
            t.youtubeId = alt.id;
            document.getElementById('fullVideoFallbackBanner')?.classList.add('hidden');
            switchLyricsToVideoMode(t);
            showToast(`🎬 Memutar video alternatif: ${alt.title}`);
            return;
          }
        }
      } catch (e) {
        console.error('searchAlternativeVideo error:', e);
      }
      showToast('⚠️ Tidak ada klip video lain, membuka di YouTube...');
      window.open(`https://www.youtube.com/results?search_query=${encodeURIComponent(t.title + ' ' + t.artist)}`, '_blank');
    }

    document.getElementById('btnFallbackAltVideo')?.addEventListener('click', () => {
      searchAlternativeVideo();
    });

    document.getElementById('btnFullVideoChangeClip')?.addEventListener('click', () => {
      searchAlternativeVideo();
    });

    document.getElementById('btnFullVideoAltBottom')?.addEventListener('click', () => {
      searchAlternativeVideo();
    });

    // --- CUSTOM MATERIAL 3 CINEMA VIDEO PLAYER CONTROLLER ---
    let isVideoPlayingState = true;
    let videoTotalDuration = 0;
    let videoCurrentSpeed = 1.0;
    let videoIdleTimeout = null;
    let isScrubbingVideo = false;

    function postVideoCommand(command, args = '') {
      const iframe = document.getElementById('fullVideoIframe');
      if (!iframe || !iframe.contentWindow) return;
      try {
        iframe.contentWindow.postMessage(JSON.stringify({
          event: 'command',
          func: command,
          args: args
        }), '*');
      } catch (_) {}
    }

    function setVideoPlayState(isPlaying) {
      isVideoPlayingState = isPlaying;
      const playIcon = document.getElementById('iconVideoPlay');
      const pauseIcon = document.getElementById('iconVideoPause');
      if (playIcon && pauseIcon) {
        playIcon.classList.toggle('hidden', isPlaying);
        pauseIcon.classList.toggle('hidden', !isPlaying);
      }
      if (!isPlaying) {
        document.getElementById('fullVideoOverlay')?.classList.remove('controls-idle');
      }
    }
    window.setVideoPlayState = setVideoPlayState;

    function toggleVideoPlayPause() {
      if (isVideoPlayingState) {
        postVideoCommand('pauseVideo');
        if (player.audio) player.audio.pause();
        setVideoPlayState(false);
        showToast('⏸️ Video Dijeda');
      } else {
        postVideoCommand('playVideo');
        setVideoPlayState(true);
        showToast('▶️ Video Diputar');
      }
    }

    function seekVideoTo(targetSec) {
      const curDur = videoTotalDuration || (player.currentTrack ? (typeof player.currentTrack.duration === 'number' ? player.currentTrack.duration : 240) : 240);
      const clamped = Math.max(0, Math.min(curDur, targetSec));
      videoPlaybackStartSec = clamped;
      videoPlaybackStartTime = Date.now();
      lastReportedVideoTime = clamped;
      postVideoCommand('seekTo', [clamped, true]);
      if (player.audio) player.audio.currentTime = clamped;
      if (lyricsEngine && lyricsEngine.update) {
        lyricsEngine.update(clamped * 1000);
      }
      updateVideoControlsUI(clamped);
    }

    function updateVideoControlsUI(liveSec) {
      const track = player.currentTrack;
      let dur = videoTotalDuration;
      if (!dur && track && typeof track.duration === 'number' && track.duration > 0) {
        dur = track.duration;
      }
      if (!dur) dur = 240;

      const fill = document.getElementById('fullVideoScrubFill');
      const curLbl = document.getElementById('lblFullVideoCurrent');
      const durLbl = document.getElementById('lblFullVideoDuration');

      if (fill && !isScrubbingVideo) {
        const pct = Math.min(100, Math.max(0, (liveSec / dur) * 100));
        fill.style.width = pct + '%';
      }
      if (curLbl) curLbl.textContent = fmt(liveSec);
      if (durLbl) durLbl.textContent = fmt(dur);
    }
    window.updateVideoControlsUI = updateVideoControlsUI;

    // Play/Pause button in video
    document.getElementById('btnFullVideoPlayPause')?.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleVideoPlayPause();
    });

    // Skip Back / Forward 10s
    document.getElementById('btnFullVideoSkipBack')?.addEventListener('click', (e) => {
      e.stopPropagation();
      seekVideoTo(getLiveVideoCurrentTime() - 10);
      showToast('⏪ Mundur 10 detik');
    });

    document.getElementById('btnFullVideoSkipFwd')?.addEventListener('click', (e) => {
      e.stopPropagation();
      seekVideoTo(getLiveVideoCurrentTime() + 10);
      showToast('⏩ Maju 10 detik');
    });

    // Volume Slider & Mute
    const videoVolSlider = document.getElementById('sliderFullVideoVolume');
    const btnVideoMute = document.getElementById('btnFullVideoMute');
    const iconVolHigh = document.getElementById('iconVideoVolHigh');
    const iconVolMute = document.getElementById('iconVideoVolMute');

    if (videoVolSlider) {
      videoVolSlider.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        postVideoCommand('setVolume', [val]);
        if (player.audio) player.audio.volume = val / 100;
        const isMuted = val === 0;
        if (iconVolHigh && iconVolMute) {
          iconVolHigh.classList.toggle('hidden', isMuted);
          iconVolMute.classList.toggle('hidden', !isMuted);
        }
      });
    }

    if (btnVideoMute) {
      btnVideoMute.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!videoVolSlider) return;
        const cur = parseInt(videoVolSlider.value, 10);
        if (cur > 0) {
          videoVolSlider.dataset.prevVal = cur;
          videoVolSlider.value = 0;
          postVideoCommand('mute');
          if (iconVolHigh && iconVolMute) {
            iconVolHigh.classList.add('hidden');
            iconVolMute.classList.remove('hidden');
          }
          showToast('🔇 Video dibisukan');
        } else {
          const restored = parseInt(videoVolSlider.dataset.prevVal || '80', 10);
          videoVolSlider.value = restored;
          postVideoCommand('unMute');
          postVideoCommand('setVolume', [restored]);
          if (iconVolHigh && iconVolMute) {
            iconVolHigh.classList.remove('hidden');
            iconVolMute.classList.add('hidden');
          }
          showToast(`🔊 Volume video: ${restored}%`);
        }
      });
    }

    // Interactive Scrubber seeking
    const videoScrubRail = document.getElementById('fullVideoScrubRail');
    const videoScrubTooltip = document.getElementById('fullVideoScrubTooltip');

    if (videoScrubRail) {
      const handleScrubSeek = (e) => {
        const rect = videoScrubRail.getBoundingClientRect();
        const offsetX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
        const pct = offsetX / rect.width;
        const dur = videoTotalDuration || (player.currentTrack?.duration || 240);
        const targetSec = pct * dur;
        seekVideoTo(targetSec);
      };

      videoScrubRail.addEventListener('click', (e) => {
        e.stopPropagation();
        handleScrubSeek(e);
      });

      videoScrubRail.addEventListener('mousemove', (e) => {
        if (!videoScrubTooltip) return;
        const rect = videoScrubRail.getBoundingClientRect();
        const offsetX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
        const pct = offsetX / rect.width;
        const dur = videoTotalDuration || (player.currentTrack?.duration || 240);
        const hoverSec = pct * dur;
        videoScrubTooltip.textContent = fmt(hoverSec);
        videoScrubTooltip.style.left = offsetX + 'px';
        videoScrubTooltip.classList.remove('hidden');
      });

      videoScrubRail.addEventListener('mouseleave', () => {
        videoScrubTooltip?.classList.add('hidden');
      });
    }

    // Playback Speed Toggle
    const speedLevels = [0.75, 1.0, 1.25, 1.5, 2.0];
    const btnVideoSpeed = document.getElementById('btnFullVideoSpeed');
    const lblVideoSpeed = document.getElementById('lblFullVideoSpeed');

    if (btnVideoSpeed) {
      btnVideoSpeed.addEventListener('click', (e) => {
        e.stopPropagation();
        const curIdx = speedLevels.indexOf(videoCurrentSpeed);
        const nextIdx = (curIdx + 1) % speedLevels.length;
        videoCurrentSpeed = speedLevels[nextIdx];
        postVideoCommand('setPlaybackRate', [videoCurrentSpeed]);
        if (player.audio) player.audio.playbackRate = videoCurrentSpeed;
        if (lblVideoSpeed) lblVideoSpeed.textContent = videoCurrentSpeed.toFixed(videoCurrentSpeed === 1 ? 1 : 2) + 'x';
        showToast(`⚡ Kecepatan Video: ${videoCurrentSpeed}x`);
      });
    }

    // Download Button in Video (Top & Bottom)
    function handleVideoDownloadAction() {
      const track = player.currentTrack;
      if (!track) {
        showToast('Tidak ada track musik yang sedang aktif.');
        return;
      }
      showToast(`📥 Mengunduh Video & Audio Offline: "${track.title}"...`);
      downloadTrack(track);
    }

    document.getElementById('btnFullVideoDownload')?.addEventListener('click', (e) => {
      e.stopPropagation();
      handleVideoDownloadAction();
    });
    document.getElementById('btnFullVideoDownloadTop')?.addEventListener('click', (e) => {
      e.stopPropagation();
      handleVideoDownloadAction();
    });

    // Subtitle Bottom Button sync with Top
    const btnVideoSubBottom = document.getElementById('btnFullVideoSubBottom');
    if (btnVideoSubBottom) {
      btnVideoSubBottom.addEventListener('click', (e) => {
        e.stopPropagation();
        document.getElementById('btnFullVideoSubToggle')?.click();
        btnVideoSubBottom.classList.toggle('active', isVideoSubtitlesEnabled);
      });
    }

    // Fullscreen Toggle
    const btnVideoFs = document.getElementById('btnFullVideoFullscreen');
    const iconFsEnter = document.getElementById('iconVideoFsEnter');
    const iconFsExit = document.getElementById('iconVideoFsExit');

    if (btnVideoFs) {
      btnVideoFs.addEventListener('click', async (e) => {
        e.stopPropagation();
        const overlay = document.getElementById('fullVideoOverlay');
        if (!overlay) return;
        try {
          if (!document.fullscreenElement) {
            await overlay.requestFullscreen();
            if (iconFsEnter && iconFsExit) {
              iconFsEnter.classList.add('hidden');
              iconFsExit.classList.remove('hidden');
            }
            showToast('📺 Mode Bioskop Layar Penuh');
          } else {
            await document.exitFullscreen();
            if (iconFsEnter && iconFsExit) {
              iconFsEnter.classList.remove('hidden');
              iconFsExit.classList.add('hidden');
            }
          }
        } catch (_) {}
      });
    }

    // Auto-hide Idle Controls (Cinema Experience)
    const videoOverlay = document.getElementById('fullVideoOverlay');
    if (videoOverlay) {
      const resetVideoIdleTimer = () => {
        videoOverlay.classList.remove('controls-idle');
        if (videoIdleTimeout) clearTimeout(videoIdleTimeout);
        if (isVideoPlayingState) {
          videoIdleTimeout = setTimeout(() => {
            if (isLyricsVideoModeActive && isVideoPlayingState) {
              videoOverlay.classList.add('controls-idle');
            }
          }, 3500);
        }
      };

      videoOverlay.addEventListener('mousemove', resetVideoIdleTimer);
      videoOverlay.addEventListener('click', (e) => {
        if (!e.target.closest('.full-video-topbar, .full-video-bottombar, .fallback-card, button, a, input')) {
          toggleVideoPlayPause();
        }
        resetVideoIdleTimer();
      });
      videoOverlay.addEventListener('touchstart', resetVideoIdleTimer);
    }

    // Global Video Overlay Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
      const overlay = document.getElementById('fullVideoOverlay');
      if (!overlay || overlay.classList.contains('hidden')) return;
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

      if (e.code === 'Space' || e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        toggleVideoPlayPause();
      } else if (e.key === 'ArrowLeft' || e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        seekVideoTo(getLiveVideoCurrentTime() - 10);
        showToast('⏪ Mundur 10 detik');
      } else if (e.key === 'ArrowRight' || e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        seekVideoTo(getLiveVideoCurrentTime() + 10);
        showToast('⏩ Maju 10 detik');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const slider = document.getElementById('sliderFullVideoVolume');
        if (slider) {
          slider.value = Math.min(100, parseInt(slider.value, 10) + 10);
          slider.dispatchEvent(new Event('input'));
        }
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const slider = document.getElementById('sliderFullVideoVolume');
        if (slider) {
          slider.value = Math.max(0, parseInt(slider.value, 10) - 10);
          slider.dispatchEvent(new Event('input'));
        }
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        document.getElementById('btnFullVideoFullscreen')?.click();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        document.getElementById('btnFullVideoMute')?.click();
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        document.getElementById('btnFullVideoSubToggle')?.click();
      } else if (e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        handleVideoDownloadAction();
      } else if (e.key === 'Escape') {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else {
          switchLyricsToSongMode();
        }
      }
    });

    const staleDockBadge = document.getElementById('btnDockWatchVideo');
    if (staleDockBadge) staleDockBadge.remove();
    document.querySelectorAll('.dock-cover-wrap button, .dock-cover-wrap .thumb-video-badge, .dock-cover-wrap .dock-badge').forEach(el => el.remove());

    const btnHeroWatchVideo = document.getElementById('btnHeroWatchVideo');
    if (btnHeroWatchVideo) btnHeroWatchVideo.addEventListener('click', (e) => {
      e.stopPropagation();
      switchLyricsToVideoMode(player.currentTrack);
    });

    function toggleVideoMode() {
      if (!player.currentTrack || !player.currentTrack.id) {
        showToast('Pilih lagu terlebih dahulu untuk memutar video klip.');
        return;
      }
      if (typeof isLyricsVideoModeActive !== 'undefined' && isLyricsVideoModeActive) {
        switchLyricsToSongMode();
      } else {
        switchLyricsToVideoMode(player.currentTrack);
      }
    }
    window.toggleVideoMode = toggleVideoMode;

    const btnDockVideo = document.getElementById('btnDockVideo');
    if (btnDockVideo) {
      btnDockVideo.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleVideoMode();
      });
    }

    window.switchLyricsToVideoMode = switchLyricsToVideoMode;
    window.switchLyricsToSongMode = switchLyricsToSongMode;
    window.openMusicVideoModal = openMusicVideoModal;
    window.closeMusicVideoModal = closeMusicVideoModal;

    // Background Canvas Video Backdrop Confirmation
    let isRealVideoBackdropActive = false;
    function requestEnableVideoBackdrop() {
      const warned = localStorage.getItem('aster_video_quota_acknowledged') === 'true';
      if (warned) {
        setRealVideoBackdrop(true);
        return;
      }
      let modal = document.getElementById('modalVideoQuotaWarning');
      if (!modal) {
        modal = document.createElement('div');
        modal.id = 'modalVideoQuotaWarning';
        modal.className = 'modal-backdrop';
        modal.innerHTML = `
          <div class="modal-card" style="width: 440px; max-width: 90vw; background: rgba(15,23,42,0.96); border: 1px solid rgba(245,158,11,0.4); border-radius: 18px; padding: 24px; text-align: center;">
            <div style="font-size: 40px; margin-bottom: 12px;"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg></div>
            <h3 style="font-size: 18px; font-weight: 800; color: #fbbf24; margin-bottom: 8px;">Peringatan Kuota Internet</h3>
            <p style="font-size: 13px; line-height: 1.5; color: #cbd5e1; margin-bottom: 20px;">
              Memutar real video YouTube sebagai latar belakang bergerak akan mengonsumsi kuota data internet lebih banyak (~15 hingga 30 MB per lagu).
              Pastikan Anda menggunakan Wi-Fi atau memiliki paket data yang mencukupi.
            </p>
            <div style="display: flex; gap: 12px; justify-content: center;">
              <button id="btnCancelVideoBackdrop" class="action-btn" style="flex: 1;">Batal (Hemat Kuota)</button>
              <button id="btnConfirmVideoBackdrop" class="action-btn highlight" style="flex: 1;">Lanjutkan</button>
            </div>
          </div>
        `;
        document.body.appendChild(modal);
        modal.querySelector('#btnCancelVideoBackdrop').onclick = () => {
          modal.classList.add('hidden');
          const sel = document.getElementById('settingLyricsBackground');
          if (sel) sel.value = 'artwork-blur';
        };
        modal.querySelector('#btnConfirmVideoBackdrop').onclick = () => {
          localStorage.setItem('aster_video_quota_acknowledged', 'true');
          modal.classList.add('hidden');
          setRealVideoBackdrop(true);
        };
      }
      modal.classList.remove('hidden');
    }

    function setRealVideoBackdrop(enable) {
      isRealVideoBackdropActive = enable;
      let wrap = document.getElementById('lyricsVideoBackdropWrap');
      if (!wrap) {
        wrap = document.createElement('div');
        wrap.id = 'lyricsVideoBackdropWrap';
        wrap.className = 'lyrics-video-backdrop-wrap hidden';
        wrap.innerHTML = `<iframe id="lyricsVideoBackdropIframe" class="lyrics-video-backdrop-iframe" frameborder="0" allow="autoplay" allowfullscreen></iframe><div class="lyrics-video-backdrop-dimmer"></div>`;
        document.getElementById('lyricsOverlay')?.prepend(wrap);
      }
      if (enable && player.currentTrack?.id) {
        wrap.classList.remove('hidden');
        wrap.querySelector('iframe').src = `https://www.youtube-nocookie.com/embed/${player.currentTrack.id}?autoplay=1&mute=1&loop=1&controls=0&playlist=${player.currentTrack.id}`;
        showToast(' Latar Belakang Real Video YouTube Aktif');
      } else {
        wrap.classList.add('hidden');
        wrap.querySelector('iframe').src = '';
      }
    }

    // =========================================================================
    // BACKGROUND PLAYBACK & LOW-RAM OPTIMIZER (Android < 50MB RAM)
    // =========================================================================
    if ('mediaSession' in navigator) {
      navigator.mediaSession.setActionHandler('play', () => { if (!player.isPlaying) player.togglePlay(); });
      navigator.mediaSession.setActionHandler('pause', () => { if (player.isPlaying) player.togglePlay(); });
      navigator.mediaSession.setActionHandler('previoustrack', () => player.prev());
      navigator.mediaSession.setActionHandler('nexttrack', () => player.next());
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (details.seekTime !== undefined && player.audio) {
          player.audio.currentTime = details.seekTime;
        }
      });
    }

    // Wake Lock API agar OS Android/Windows tidak mematikan pemutaran audio di latar belakang
    let wakeLockSentinel = null;
    async function requestWakeLock() {
      try {
        if ('wakeLock' in navigator && !wakeLockSentinel) {
          wakeLockSentinel = await navigator.wakeLock.request('screen');
        }
      } catch (e) {}
    }

    document.addEventListener('visibilitychange', () => {
      // Saat tab/aplikasi diminimalkan (background mode):
      if (document.hidden) {
        // Hentikan rendering kanvas visualizer berat untuk memangkas penggunaan RAM dan baterai < 50MB
        if (typeof spectrumRaf !== 'undefined' && spectrumRaf) {
          cancelAnimationFrame(spectrumRaf);
          spectrumRaf = null;
        }
      } else {
        if (player.isPlaying) {
          requestWakeLock();
          if (typeof initSpectrumVisualizer === 'function') initSpectrumVisualizer();
        }
      }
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

 function syncOffsetUI(ms) {

 const normalized = Math.round(Number(ms) || 0);

 const text = (normalized > 0 ? '+' : '') + normalized + ' ms';

 ['syncOffsetDisplay', 'syncOffsetChip', 'labelSyncOffset'].forEach((id) => {

 const el = document.getElementById(id);

 if (el) el.textContent = text;

 });

 const syncWide = document.getElementById('syncWideSlider');

 if (syncWide && Number(syncWide.value) !== normalized) {

 syncWide.value = String(Math.max(-30000, Math.min(30000, normalized)));

 }

 const chip = document.getElementById('syncOffsetChip');

 if (chip) {

 chip.classList.toggle('sync-chip-nudge', normalized !== 0);

 chip.title = normalized === 0
 ? 'Lirik tersinkron tepat. Geser dengan tombol -/+ atau tombol [ dan ] pada keyboard.'
 : 'Kalibrasi khusus lagu ini: ' + text + ' (tombol [ dan ] untuk menggeser)';

 }

 }

 function updateOffsetDisplay(newOffset) {

 syncOffsetUI(newOffset);

 return Math.round(Number(newOffset) || 0);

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

    // Toggle Sembunyikan Lirik & Tampilkan Antrean Musik di Lirik
    const btnToggleLyricsQueue = document.getElementById('btnToggleLyricsQueue');
    const labelLyricsQueue = document.getElementById('labelLyricsQueue');
    const btnStageQueueToggle = document.getElementById('btnStageQueueToggle');
    const btnStageQueueClose = document.getElementById('btnStageQueueClose');
    let isLyricsQueueExpanded = false;

    function toggleLyricsQueue(forceState) {
      const isVisible = typeof forceState === 'boolean'
        ? forceState
        : !lyricsOverlay.classList.contains('show-lyrics-queue');

      lyricsOverlay.classList.toggle('show-lyrics-queue', isVisible);
      document.body.classList.toggle('lyrics-queue-active', isVisible);
      if (isVisible) {
        lyricsOverlay.classList.remove('hide-queue');
        if (typeof toggleKaraokePanel === 'function') toggleKaraokePanel(false);
        document.getElementById('stageMoreDropdownMenu')?.classList.add('hidden');
        document.getElementById('btnSnapSyncLyrics')?.classList.add('hidden');
      } else {
        lyricsOverlay.classList.remove('stage-queue-expanded');
        isLyricsQueueExpanded = false;
        if (labelLyricsQueue) labelLyricsQueue.textContent = 'Sembunyikan / Tampilkan Antrean';
      }
      if (btnStageQueueToggle) btnStageQueueToggle.classList.toggle('active', isVisible);
      if (btnToggleLyricsQueue) btnToggleLyricsQueue.classList.toggle('active', isVisible);
      if (isVisible) {
        renderStageQueue();
      }
    }
    window.toggleLyricsQueue = toggleLyricsQueue;

    if (btnStageQueueToggle) {
      btnStageQueueToggle.addEventListener('click', () => {
        toggleLyricsQueue();
      });
    }

    if (btnStageQueueClose) {
      btnStageQueueClose.addEventListener('click', () => {
        toggleLyricsQueue(false);
      });
    }

    if (btnToggleLyricsQueue) {
      btnToggleLyricsQueue.addEventListener('click', () => {
        isLyricsQueueExpanded = !isLyricsQueueExpanded;
        lyricsOverlay.classList.toggle('stage-queue-expanded', isLyricsQueueExpanded);
        lyricsOverlay.classList.toggle('show-lyrics-queue', isLyricsQueueExpanded);
        if (isLyricsQueueExpanded) {
          lyricsOverlay.classList.remove('hide-queue');
        }
        btnToggleLyricsQueue.classList.toggle('active', isLyricsQueueExpanded);
        if (btnStageQueueToggle) btnStageQueueToggle.classList.toggle('active', isLyricsQueueExpanded);
        if (labelLyricsQueue) {
          labelLyricsQueue.textContent = isLyricsQueueExpanded ? 'Tampilkan Lirik' : 'Sembunyikan Lirik';
        }
        renderStageQueue();
        showToast(isLyricsQueueExpanded ? 'Daftar Musik Ditampilkan Penuh (Lirik Disembunyikan)' : 'Tampilan Lirik & Antrean Normal Kembali');
      });
    }

    // Retro Cassette Mode Visualizer
    const btnToggleRetroMode = document.getElementById('btnToggleRetroMode');
    const retroCassetteDeck = document.getElementById('retroCassetteDeck');
    const retroLeftReel = document.getElementById('retroLeftReel');
    const retroRightReel = document.getElementById('retroRightReel');
    const retroTrackTitle = document.getElementById('retroTrackTitle');
    const retroTrackArtist = document.getElementById('retroTrackArtist');
    const retroTapeCounter = document.getElementById('retroTapeCounter');
    const retroVuLeft = document.getElementById('retroVuLeft');
    const retroVuRight = document.getElementById('retroVuRight');
    let isRetroModeActive = false;

    function updateRetroDeckUI() {
      if (!isRetroModeActive || !retroCassetteDeck) return;
      const t = player.currentTrack;
      if (t) {
        if (retroTrackTitle) retroTrackTitle.textContent = t.title || 'Rushtify Vintage Tape';
        if (retroTrackArtist) retroTrackArtist.textContent = `${t.artist || 'Cassette'} • ${t.album || 'Type II High Bias'}`;
      }
      if (retroTapeCounter) {
        const sec = Math.floor(player.audio.currentTime || 0);
        const m = String(Math.floor(sec / 60)).padStart(2, '0');
        const s = String(sec % 60).padStart(2, '0');
        retroTapeCounter.textContent = `${m}:${s}`;
      }
      const isSpinning = player.isPlaying;
      if (retroLeftReel) retroLeftReel.classList.toggle('spinning', isSpinning);
      if (retroRightReel) retroRightReel.classList.toggle('spinning', isSpinning);

      const freq = player.getFrequencyData();
      if (freq && freq.length > 10) {
        const leftEnergy = Math.min(100, Math.round((freq[2] / 255) * 100));
        const rightEnergy = Math.min(100, Math.round((freq[6] / 255) * 100));
        if (retroVuLeft) retroVuLeft.style.width = `${leftEnergy}%`;
        if (retroVuRight) retroVuRight.style.width = `${rightEnergy}%`;
      }
    }

    // STAGE MORE DROPDOWN MENU
    const btnStageMoreMenu = document.getElementById('btnStageMoreMenu');
    const stageMoreDropdownMenu = document.getElementById('stageMoreDropdownMenu');
    if (btnStageMoreMenu && stageMoreDropdownMenu) {
      btnStageMoreMenu.addEventListener('click', (e) => {
        e.stopPropagation();
        stageMoreDropdownMenu.classList.toggle('hidden');
      });
      document.addEventListener('click', (e) => {
        if (!stageMoreDropdownMenu.contains(e.target) && !btnStageMoreMenu.contains(e.target)) {
          stageMoreDropdownMenu.classList.add('hidden');
        }
      });
      stageMoreDropdownMenu.querySelectorAll('.stage-more-item').forEach(btn => {
        btn.addEventListener('click', () => {
          stageMoreDropdownMenu.classList.add('hidden');
        });
      });
    }

    // LYRICS STREAM WRAPPER SMOOTH DRAG-TO-SCROLL (GESER LIRIK DENGAN MOUSE / TOUCH)
    const streamWrapper = document.querySelector('.lyrics-stream-wrapper');
    if (streamWrapper) {
      let isDragging = false;
      let startY = 0;
      let startScrollTop = 0;
      let hasDragged = false;

      streamWrapper.addEventListener('mousedown', (e) => {
        if (e.target.closest('button, a, input, select')) return;
        isDragging = true;
        hasDragged = false;
        startY = e.pageY;
        startScrollTop = streamWrapper.scrollTop;
      });

      window.addEventListener('mouseup', () => {
        if (!isDragging) return;
        isDragging = false;
      });

      window.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        const delta = e.pageY - startY;
        if (Math.abs(delta) > 5) {
          hasDragged = true;
          e.preventDefault();
          streamWrapper.scrollTop = startScrollTop - delta * 1.4;
          if (window.lyricsEngine) window.lyricsEngine.userScrolling = true;
        }
      });

      streamWrapper.addEventListener('click', (e) => {
        if (hasDragged) {
          e.stopPropagation();
          e.preventDefault();
          hasDragged = false;
        }
      }, true);
    }

    if (btnToggleRetroMode) {
      btnToggleRetroMode.addEventListener('click', () => {
        isRetroModeActive = !isRetroModeActive;
        btnToggleRetroMode.classList.toggle('highlight', isRetroModeActive);
        if (lyricsOverlay) {
          lyricsOverlay.classList.toggle('retro-stage-theme', isRetroModeActive);
        }
        if (retroCassetteDeck) {
          retroCassetteDeck.classList.toggle('hidden', !isRetroModeActive);
        }
        showToast(isRetroModeActive ? 'Mode Retro Kaset Pita & CRT Aktif!' : 'Mode Retro Dinonaktifkan');
        updateRetroDeckUI();
      });
    }

    if (player && player.audio) {
      player.audio.addEventListener('timeupdate', () => {
        if (isRetroModeActive) updateRetroDeckUI();
      });
    }

    // -------------------------------------------------------------
    // PICTURE-IN-PICTURE (PiP) LYRICS CONTROLLER
    // -------------------------------------------------------------
    const pipLyricsManager = new PipLyricsManager({
      lyricsEngine,
      player,
      onStateChange: (active, mode) => {
        const btnStagePip = document.getElementById('btnStagePip');
        const btnTogglePipLyrics = document.getElementById('btnTogglePipLyrics');
        const switchMenuPipLyrics = document.getElementById('switchMenuPipLyrics');

        if (btnStagePip) btnStagePip.classList.toggle('active', active);
        if (btnTogglePipLyrics) btnTogglePipLyrics.classList.toggle('active', active);
        if (switchMenuPipLyrics) switchMenuPipLyrics.classList.toggle('active', active);

        if (active) {
          const modeName = mode === 'document' ? 'Jendela Interaktif' :
                           mode === 'video' ? 'Native PiP' : 'Kartu Melayang';
          showToast(`Picture-in-Picture Lirik Aktif (${modeName})! Lirik tetap melayang.`);
        } else {
          showToast('Picture-in-Picture Lirik Dinonaktifkan');
        }
      }
    });
    window.pipLyricsManager = pipLyricsManager;

    const btnStagePip = document.getElementById('btnStagePip');
    if (btnStagePip) {
      btnStagePip.addEventListener('click', async () => {
        await pipLyricsManager.toggle();
      });
    }

    const btnTogglePipLyrics = document.getElementById('btnTogglePipLyrics');
    if (btnTogglePipLyrics) {
      btnTogglePipLyrics.addEventListener('click', async () => {
        await pipLyricsManager.toggle();
      });
    }

    const menuItemPipLyrics = document.getElementById('menuItemPipLyrics');
    if (menuItemPipLyrics) {
      menuItemPipLyrics.addEventListener('click', async () => {
        await pipLyricsManager.toggle();
      });
    }

    // Queue Drawer toggles

    const queueDrawer = document.getElementById('queueDrawer');

    function toggleQueue(forceState) {
      if (!queueDrawer) return;
      const open = forceState !== undefined ? forceState : !queueDrawer.classList.contains('open');
      queueDrawer.classList.toggle('open', open);
      document.body.classList.toggle('queue-is-open', open);
      if (bDockQ) bDockQ.classList.toggle('active', open);
      if (open) {
        if (typeof renderQueue === 'function' && player) {
          renderQueue(player.queue, player.queueIndex);
        }
      }
    }

    // Close queue drawer when clicking outside
    document.addEventListener('click', (e) => {
      if (queueDrawer && queueDrawer.classList.contains('open')) {
        if (!queueDrawer.contains(e.target) && (!bDockQ || !bDockQ.contains(e.target)) && (!bLyQ || !bLyQ.contains(e.target))) {
          const dockMoreMenu = document.getElementById('dockMoreMenu');
          if (!dockMoreMenu || !dockMoreMenu.contains(e.target)) {
            toggleQueue(false);
          }
        }
      }
    });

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

    const bShuffleUpcoming = document.getElementById('btnShuffleUpcoming');
    if (bShuffleUpcoming) {
      bShuffleUpcoming.addEventListener('click', () => {
        player.shuffleUpcoming();
        showToast('Urutan lagu berikutnya diacak');
      });
    }

    const bClearUpcoming = document.getElementById('btnClearUpcoming');
    if (bClearUpcoming) {
      bClearUpcoming.addEventListener('click', () => {
        player.clearUpcoming();
        showToast('Semua lagu berikutnya dihapus dari antrean');
      });
    }

    // 11. Robust Lyrics Overlay Hide / Toggle

    // lyricsOverlay initialized above

    const btnDockLyrics = document.getElementById('btnDockLyrics');

    const btnOpenLyrics = document.getElementById('btnOpenLyrics');

    function toggleLyrics(forcedState) {
      const overlay = document.getElementById('lyricsOverlay');
      if (!overlay) return;
      const isCurrentlyVisible = overlay.classList.contains('visible');
      const targetState = forcedState !== undefined ? forcedState : !isCurrentlyVisible;
      overlay.classList.toggle('visible', targetState);
      document.body.classList.toggle('lyrics-view-active', targetState);

      const dockBtn = document.getElementById('btnDockLyrics');
      const openBtn = document.getElementById('btnOpenLyrics');
      if (dockBtn) dockBtn.classList.toggle('active', targetState);
      if (openBtn) openBtn.classList.toggle('active', targetState);

      // Hide top toolbars and search dropdowns completely when lyrics is open
      const topToolbar = document.querySelector('.top-toolbar');
      const mobileTopBar = document.querySelector('.mobile-top-bar');
      if (topToolbar) topToolbar.style.display = targetState ? 'none' : '';
      if (mobileTopBar) mobileTopBar.style.display = targetState ? 'none' : '';

      const searchSuggestionsBox = document.getElementById('searchSuggestionsBox');
      const searchHistoryDropdown = document.getElementById('searchHistoryDropdown');
      if (searchSuggestionsBox) searchSuggestionsBox.classList.add('hidden');
      if (searchHistoryDropdown) searchHistoryDropdown.classList.add('hidden');

      const viewsViewport = document.querySelector('.views-viewport');
      if (viewsViewport) {
        viewsViewport.style.display = targetState ? 'none' : 'block';
      }

      if (targetState && player && player.currentTrack) {
        const t = player.currentTrack;
        const lhTitle = document.getElementById('lyricsHeroTitle');
        if (lhTitle && t.title) lhTitle.textContent = t.title;
        const lhArtist = document.getElementById('lyricsHeroArtist');
        if (lhArtist && t.artist) {
          lhArtist.innerHTML = `<span class="artist-link">${t.artist}</span>`;
          lhArtist.querySelector('.artist-link').onclick = () => {
            toggleLyrics(false);
            openArtistProfile(t.artist);
          };
        }
        const lhCover = document.getElementById('lyricsHeroCover');
        if (lhCover) applyTrackThumbnail(lhCover, t);
      }

      if (targetState && typeof ensureLyricsRaf === 'function') {
        ensureLyricsRaf();
        if (lyricsEngine && player && player.audio) {
          lyricsEngine.update((player.audio.currentTime || 0) * 1000, false);
        }
      }
      if (!targetState && typeof isLyricsVideoModeActive !== 'undefined' && isLyricsVideoModeActive) {
        switchLyricsToSongMode();
      }
    }
    window.toggleLyrics = toggleLyrics;

    // Dedicated Hide Buttons & Click Triggers
    const elBtnHideLyrics = document.getElementById('btnHideLyrics');
    if (elBtnHideLyrics) elBtnHideLyrics.addEventListener('click', () => toggleLyrics(false));
    const elBtnCloseLyrics = document.getElementById('btnCloseLyrics');
    if (elBtnCloseLyrics) elBtnCloseLyrics.addEventListener('click', () => toggleLyrics(false));
    if (btnOpenLyrics) btnOpenLyrics.addEventListener('click', () => toggleLyrics());
    if (btnDockLyrics) btnDockLyrics.addEventListener('click', () => toggleLyrics());

    // Toggle Sidebar Hide / Show (Responsive Off-Canvas on Compact/Mobile <= 1080px, Clean Hide on Desktop)

    const sidebar = document.getElementById('appSidebar');

    document.getElementById('btnToggleSidebar').addEventListener('click', () => {

      const isCompact = window.innerWidth <= 1080;

      if (isCompact) {

        const isOpen = document.body.classList.toggle('sidebar-open');

        showToast(isOpen ? 'Menu navigasi dibuka' : 'Menu navigasi ditutup');

      } else {

        const isCollapsed = document.body.classList.toggle('sidebar-collapsed');

        sidebar.classList.toggle('collapsed', isCollapsed);

        showToast(isCollapsed ? 'Sidebar disembunyikan (Navigasi Bawah aktif)' : 'Sidebar ditampilkan');

      }

    });

    const btnCloseSidebarMobile = document.getElementById('btnCloseSidebarMobile');

    if (btnCloseSidebarMobile) {

      btnCloseSidebarMobile.addEventListener('click', () => {

        document.body.classList.remove('sidebar-open');

      });

    }

    const btnMobileDrawerOpen = document.getElementById('btnMobileDrawerOpen');

    if (btnMobileDrawerOpen) {

      btnMobileDrawerOpen.addEventListener('click', (e) => {

        e.stopPropagation();

        document.body.classList.toggle('sidebar-open');

      });

    }

    const btnMobileDrawerNav = document.getElementById('btnMobileDrawerNav');

    if (btnMobileDrawerNav) {

      btnMobileDrawerNav.addEventListener('click', (e) => {

        e.stopPropagation();

        document.body.classList.toggle('sidebar-open');

      });

    }

    const btnMobileLyricsOpen = document.getElementById('btnMobileLyricsOpen');

    if (btnMobileLyricsOpen) {

      btnMobileLyricsOpen.addEventListener('click', (e) => {

        e.stopPropagation();

        toggleLyrics(true);

      });

    }

    // Mobile & Compact Bottom Navigation Tabs

    document.querySelectorAll('.mobile-nav-btn[data-tab]').forEach(btn => {

      btn.addEventListener('click', () => {

        const tab = btn.dataset.tab;

        document.querySelectorAll('.mobile-nav-btn').forEach(b => b.classList.remove('active'));

        btn.classList.add('active');

        if (tab === 'home') switchView('home');

        else if (tab === 'search') {

          switchView('search');

          setTimeout(() => {
            const inp = document.getElementById('viewSearchHeroInput') || document.getElementById('globalSearchInput');
            if (inp) inp.focus();
          }, 80);

        } else if (tab === 'settings') {

          switchView('settings');

        } else if (tab === 'charts') switchView('charts');

        else if (tab === 'favorites') switchView('favorites');

        else if (tab === 'downloads') switchView('downloads');

        else switchView(tab);

      });

    });

    // Playback Speed Pill Button (Dock & More Menu)

    const btnPlaybackSpeed = document.getElementById('btnPlaybackSpeed');

    const selectMenuTrackSpeed = document.getElementById('selectMenuTrackSpeed');

    const speedCycleSteps = [1.0, 1.1, 1.25, 1.5, 0.75, 0.85];

    if (btnPlaybackSpeed) {

      btnPlaybackSpeed.addEventListener('click', (e) => {

        e.stopPropagation();

        const curRate = player.audio.playbackRate || 1.0;

        let nextIdx = speedCycleSteps.findIndex(s => Math.abs(s - curRate) < 0.05) + 1;

        if (nextIdx >= speedCycleSteps.length) nextIdx = 0;

        const nextSpeed = speedCycleSteps[nextIdx];

        player.setTrackSpeed(nextSpeed);

        showToast(`Kecepatan lagu: ${nextSpeed}x (Tersimpan otomatis)`);

      });

    }

    if (selectMenuTrackSpeed) {

      selectMenuTrackSpeed.addEventListener('change', (e) => {

        const val = parseFloat(e.target.value) || 1.0;

        player.setTrackSpeed(val);

        showToast(`Kecepatan lagu: ${val}x (Tersimpan otomatis)`);

      });

    }

    // --- RUSHTIFY AI KARAOKE & TRANSPOSE WIRING ---
    const btnDockKaraoke = document.getElementById('btnDockKaraoke');
    const btnLyricsKaraoke = document.getElementById('btnLyricsKaraoke');
    const btnMenuToggleKaraoke = document.getElementById('btnMenuToggleKaraoke');
    const karaokeControlPanel = document.getElementById('karaokeControlPanel');
    const btnCloseKaraokePanel = document.getElementById('btnCloseKaraokePanel');
    const sliderVocalLevel = document.getElementById('sliderVocalLevel');
    const labelVocalLevel = document.getElementById('labelVocalLevel');
    const labelTransposeKey = document.getElementById('labelTransposeKey');
    const btnTransposeMinus = document.getElementById('btnTransposeMinus');
    const btnTransposeReset = document.getElementById('btnTransposeReset');
    const btnTransposePlus = document.getElementById('btnTransposePlus');
    let currentTransposeKey = 0;

    function toggleKaraokePanel(forceState) {
      if (!karaokeControlPanel) return;
      const isHidden = karaokeControlPanel.classList.contains('hidden');
      const targetHidden = forceState !== undefined ? !forceState : !isHidden;
      karaokeControlPanel.classList.toggle('hidden', targetHidden);
      document.body.classList.toggle('karaoke-panel-active', !targetHidden);
      if (!targetHidden) {
        if (typeof toggleLyricsQueue === 'function') toggleLyricsQueue(false);
        document.getElementById('stageMoreDropdownMenu')?.classList.add('hidden');
        document.getElementById('btnSnapSyncLyrics')?.classList.add('hidden');
      }
      if (btnDockKaraoke) btnDockKaraoke.classList.toggle('active', !targetHidden);
      if (btnLyricsKaraoke) btnLyricsKaraoke.classList.toggle('active', !targetHidden);
    }

    if (btnDockKaraoke) {
      btnDockKaraoke.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleKaraokePanel();
      });
    }

    if (btnLyricsKaraoke) {
      btnLyricsKaraoke.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleKaraokePanel();
      });
    }

    if (btnMenuToggleKaraoke) {
      btnMenuToggleKaraoke.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleKaraokePanel(true);
      });
    }

    if (btnCloseKaraokePanel) {
      btnCloseKaraokePanel.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleKaraokePanel(false);
      });
    }

    if (sliderVocalLevel && labelVocalLevel) {
      sliderVocalLevel.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        player.setVocalLevel(val / 100.0);
        if (val === 100) {
          labelVocalLevel.textContent = '100% (Asli)';
        } else if (val === 0) {
          labelVocalLevel.textContent = '0% (Karaoke Murni)';
        } else {
          labelVocalLevel.textContent = `${val}%`;
        }
      });
    }

    const updateTransposeUI = () => {
      player.setPitchTranspose(currentTransposeKey);
      if (labelTransposeKey) {
        if (currentTransposeKey > 0) {
          labelTransposeKey.textContent = `+${currentTransposeKey} (#)`;
        } else if (currentTransposeKey < 0) {
          labelTransposeKey.textContent = `${currentTransposeKey} (b)`;
        } else {
          labelTransposeKey.textContent = '0 (Normal)';
        }
      }
      showToast(`Transpose nada: ${currentTransposeKey > 0 ? '+' : ''}${currentTransposeKey} semitone`);
    };

    if (btnTransposeMinus) {
      btnTransposeMinus.addEventListener('click', (e) => {
        e.stopPropagation();
        if (currentTransposeKey > -6) {
          currentTransposeKey--;
          updateTransposeUI();
        }
      });
    }

    if (btnTransposeReset) {
      btnTransposeReset.addEventListener('click', (e) => {
        e.stopPropagation();
        currentTransposeKey = 0;
        updateTransposeUI();
      });
    }

    if (btnTransposePlus) {
      btnTransposePlus.addEventListener('click', (e) => {
        e.stopPropagation();
        if (currentTransposeKey < 6) {
          currentTransposeKey++;
          updateTransposeUI();
        }
      });
    }

    // --- RUSHTIFY DUAL YOUTUBE PROVIDER SELECTOR ---
    const selectDualProvider = document.getElementById('selectDualProvider');
    if (selectDualProvider) {
      const savedProvider = localStorage.getItem('rushtify_provider') || 'auto';
      selectDualProvider.value = savedProvider;
      selectDualProvider.addEventListener('change', (e) => {
        localStorage.setItem('rushtify_provider', e.target.value);
        showToast(`Provider YouTube diubah ke: ${e.target.options[e.target.selectedIndex].text}`);
      });
    }

    // --- EBU R128 & DSP TOGGLES ---
    const checkEbuNormalizer = document.getElementById('checkEbuNormalizer');
    if (checkEbuNormalizer) {
      checkEbuNormalizer.addEventListener('change', (e) => {
        player.normalizationEnabled = e.target.checked;
        player.connectDspPipeline();
        showToast(`EBU R128 Normalizer: ${e.target.checked ? 'Aktif (-14 LUFS)' : 'Nonaktif'}`);
      });
    }

    // Auto-close compact/mobile sidebar drawer on tap outside or nav click

    document.addEventListener('click', (e) => {

      if (window.innerWidth <= 1080 && document.body.classList.contains('sidebar-open')) {

        const btnToggle = document.getElementById('btnToggleSidebar');

        const btnDrawerOpen = document.getElementById('btnMobileDrawerOpen');

        const btnBottomMenu = document.getElementById('btnMobileDrawerNav');

        if (sidebar && !sidebar.contains(e.target) &&

            (!btnToggle || !btnToggle.contains(e.target)) &&

            (!btnDrawerOpen || !btnDrawerOpen.contains(e.target)) &&

            (!btnBottomMenu || !btnBottomMenu.contains(e.target))) {

          document.body.classList.remove('sidebar-open');

        }

      }

    });

    document.querySelectorAll('.nav-item').forEach(item => {

      item.addEventListener('click', () => {

        if (window.innerWidth <= 1080) {

          document.body.classList.remove('sidebar-open');

        }

      });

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
      try {
        updateMoreMenuSwitches();
      } catch (err) {
        console.warn('updateMoreMenuSwitches caught error:', err);
      }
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

      const isRoman = !!(lyricsEngine && lyricsEngine.settings && lyricsEngine.settings.showRoman);
      const isTrans = !!(lyricsEngine && lyricsEngine.settings && lyricsEngine.settings.showTranslation);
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
        const isStage = !!(lyricsEngine && lyricsEngine.isStageMode);
        badgeStage.textContent = isStage ? 'Aktif' : 'Buka';
        badgeStage.style.color = isStage ? 'var(--md-sys-color-primary)' : 'var(--text-muted)';
      }

      const selSpeed = document.getElementById('selectMenuTrackSpeed');

      if (selSpeed && player) {
        const curSpd = player.audio.playbackRate || 1.0;
        const matched = Array.from(selSpeed.options).find(o => Math.abs(parseFloat(o.value) - Number(curSpd)) < 0.01);
        selSpeed.value = matched ? matched.value : '1.0';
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

    // 11. Lyrics Settings Modal Handlers (Inspector Live Preview)

    const modalLyricsSettings = document.getElementById('modalLyricsSettings');

    const settingAnimStyle = document.getElementById('settingAnimStyle');

    const settingLyricsViewMode = document.getElementById('settingLyricsViewMode');

    const settingHideStageQueue = document.getElementById('settingHideStageQueue');

    const settingBgMode = document.getElementById('settingBgMode');

    const settingBgBrightness = document.getElementById('settingBgBrightness');

    const settingScrollSpeed = document.getElementById('settingScrollSpeed');

    const settingFontFamily = document.getElementById('settingFontFamily');

    const settingFontSize = document.getElementById('settingFontSize');

    const settingFontWeight = document.getElementById('settingFontWeight');

    const settingAlignment = document.getElementById('settingAlignment');

    const settingShowRoman = document.getElementById('settingShowRoman');

    const settingShowTrans = document.getElementById('settingShowTrans');
    const settingShowSongParts = document.getElementById('settingShowSongParts');
    const settingShowBackgroundVocals = document.getElementById('settingShowBackgroundVocals');
    const settingLineSpacing = document.getElementById('settingLineSpacing');

    const settingBlurAmount = document.getElementById('settingBlurAmount');

    // Toggle hide queue on demand in stage mode (reuse declared element references)
    function updateLyricsQueueVisibility(hide) {
      const overlay = document.getElementById('lyricsOverlay');
      overlay.classList.toggle('hide-queue', hide);
      if (settingHideStageQueue) settingHideStageQueue.checked = hide;
      if (labelLyricsQueue) {
        labelLyricsQueue.textContent = hide ? 'Tampilkan Antrean' : 'Sembunyikan Antrean';
      }
      localStorage.setItem('aster_lyrics_hide_queue', hide ? '1' : '0');
      showToast(hide ? 'Daftar antrean lirik disembunyikan' : 'Daftar antrean lirik ditampilkan');
    }

    if (localStorage.getItem('aster_lyrics_hide_queue') === '1') {

      document.getElementById('lyricsOverlay').classList.add('hide-queue');

      if (labelLyricsQueue) labelLyricsQueue.textContent = 'Tampilkan Antrean';

    }

    document.getElementById('btnLyricsSettings')?.addEventListener('click', () => {
      document.getElementById('stageMoreDropdownMenu')?.classList.add('hidden');
      const lySettings = (lyricsEngine && lyricsEngine.settings) || {
        animationStyle: 'fade-glow',
        scrollSpeed: 'smooth',
        fontSize: 32,
        fontWeight: '700',
        alignment: 'center',
        showRoman: true,
        showTranslation: true,
        showSongParts: true,
        showBackgroundVocals: true,
        lineSpacing: 1.35,
        timeOffsetMs: 0
      };

      if (settingAnimStyle) settingAnimStyle.value = lySettings.animationStyle || 'fade-glow';
      if (settingScrollSpeed) settingScrollSpeed.value = lySettings.scrollSpeed || 'smooth';
      if (settingFontFamily) settingFontFamily.value = lySettings.fontFamily || 'system';
      if (settingFontSize) settingFontSize.value = lySettings.fontSize || 32;
      const lblFs = document.getElementById('labelFontSize');
      if (lblFs) lblFs.textContent = `${lySettings.fontSize || 32} px`;
      if (settingFontWeight) settingFontWeight.value = lySettings.fontWeight || '700';
      if (settingAlignment) settingAlignment.value = lySettings.alignment || 'center';
      if (settingShowRoman) settingShowRoman.checked = lySettings.showRoman ?? true;
      if (settingShowTrans) settingShowTrans.checked = lySettings.showTranslation ?? true;
      if (settingShowSongParts) settingShowSongParts.checked = lySettings.showSongParts !== false;
      if (settingShowBackgroundVocals) settingShowBackgroundVocals.checked = lySettings.showBackgroundVocals !== false;
      if (settingLineSpacing) {
        const spacingVal = Math.round((lySettings.lineSpacing || 1.35) * 100);
        settingLineSpacing.value = spacingVal;
        const lblSpacing = document.getElementById('labelLineSpacing');
        if (lblSpacing) lblSpacing.textContent = (spacingVal / 100).toFixed(2) + 'x';
      }

      if (settingBgMode) settingBgMode.value = bg.mode || 'dynamic-glow';

      if (settingBgBrightness) {

        settingBgBrightness.value = Math.round((bg.brightness || 0.75) * 100);

        document.getElementById('labelBgBrightness').textContent = `${settingBgBrightness.value}%`;

      }

      if (settingBlurAmount) {

        settingBlurAmount.value = bg.blurAmount || 85;

        document.getElementById('labelBlurAmount').textContent = `${bg.blurAmount || 85} px`;

      }

      if (settingHideStageQueue) {

        settingHideStageQueue.checked = document.getElementById('lyricsOverlay').classList.contains('hide-queue');

      }

      if (settingLyricsViewMode) {

        const overlay = document.getElementById('lyricsOverlay');

        if (overlay.classList.contains('mode-karaoke-focus')) {

          settingLyricsViewMode.value = 'karaoke-focus';

        } else if (overlay.classList.contains('stage-mode')) {

          settingLyricsViewMode.value = 'stage';

        } else {

          settingLyricsViewMode.value = 'split';

        }

      }

      document.getElementById('labelSyncOffset').textContent = `${lySettings.timeOffsetMs || 0} ms`;

      modalLyricsSettings.classList.add('show');

      const backdrop = document.getElementById('modalBackdrop');

      backdrop.classList.add('show', 'transparent-preview');

    });

    if (settingLyricsViewMode) {

      settingLyricsViewMode.addEventListener('change', (e) => {

        const val = e.target.value;

        const overlay = document.getElementById('lyricsOverlay');

        overlay.classList.remove('stage-mode', 'mode-karaoke-focus');

        if (val === 'stage') {

          overlay.classList.add('stage-mode');

        } else if (val === 'karaoke-focus') {

          overlay.classList.add('stage-mode', 'mode-karaoke-focus');

        }

        showToast(`Variasi Lirik: ${e.target.options[e.target.selectedIndex].text}`);

      });

    }

    if (settingHideStageQueue) {

      settingHideStageQueue.addEventListener('change', (e) => {

        updateLyricsQueueVisibility(e.target.checked);

      });

    }

    if (settingBgMode) {

      settingBgMode.addEventListener('change', (e) => {

        bg.setMode(e.target.value);

        showToast(`Latar Lirik: ${e.target.options[e.target.selectedIndex].text}`);

      });

    }

    if (settingBgBrightness) {

      settingBgBrightness.addEventListener('input', (e) => {

        const val = parseInt(e.target.value);

        document.getElementById('labelBgBrightness').textContent = `${val}%`;

        bg.setBrightness(val / 100);

      });

    }

    settingAnimStyle.addEventListener('change', (e) => {

      lyricsEngine.updateSettings({ animationStyle: e.target.value });

      showToast(`Animasi: ${e.target.options[e.target.selectedIndex].text}`);

    });

    settingScrollSpeed.addEventListener('change', (e) => {

      lyricsEngine.updateSettings({ scrollSpeed: e.target.value });

      showToast(`Fisika Scroll: ${e.target.options[e.target.selectedIndex].text}`);

    });

    if (settingFontFamily) {
      settingFontFamily.addEventListener('change', (e) => {
        lyricsEngine.updateSettings({ fontFamily: e.target.value });
        showToast(`Gaya Font: ${e.target.options[e.target.selectedIndex].text}`);
      });
    }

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

    if (settingShowSongParts) {
      settingShowSongParts.addEventListener('change', (e) => {
        lyricsEngine.updateSettings({ showSongParts: e.target.checked });
        showToast(e.target.checked ? 'Marker bagian lagu ditampilkan' : 'Marker bagian lagu disembunyikan');
      });
    }

    if (settingShowBackgroundVocals) {
      settingShowBackgroundVocals.addEventListener('change', (e) => {
        lyricsEngine.updateSettings({ showBackgroundVocals: e.target.checked });
        showToast(e.target.checked ? 'Backing vocal ditampilkan' : 'Backing vocal disembunyikan');
      });
    }

    if (settingLineSpacing) {
      settingLineSpacing.addEventListener('input', (e) => {
        const spacing = parseInt(e.target.value) / 100;
        document.getElementById('labelLineSpacing').textContent = spacing.toFixed(2) + 'x';
        lyricsEngine.updateSettings({ lineSpacing: spacing });
      });
    }

    settingBlurAmount.addEventListener('input', (e) => {

      const px = parseInt(e.target.value);

      document.getElementById('labelBlurAmount').textContent = `${px} px`;

      bg.setBlur(px);

      document.documentElement.style.setProperty('--canvas-blur', `${px}px`);

    });

    // Time offset calibration buttons

 function updateOffsetLabel() {

 const ms = lyricsEngine.settings.timeOffsetMs || 0;

 syncOffsetUI(ms);

 showToast(`Offset sinkronisasi lagu ini: ${ms > 0 ? '+' : ''}${ms} ms`);

 }

    document.getElementById('btnOffsetMinus200').addEventListener('click', () => { lyricsEngine.adjustOffset(-200); updateOffsetLabel(); });

    document.getElementById('btnOffsetMinus50').addEventListener('click', () => { lyricsEngine.adjustOffset(-50); updateOffsetLabel(); });

 document.getElementById('btnOffsetReset').addEventListener('click', () => { lyricsEngine.resetOffset(); updateOffsetLabel(); });

 const bResetModal = document.getElementById('btnOffsetResetModal');

 if (bResetModal) bResetModal.addEventListener('click', () => { lyricsEngine.resetOffset(); updateOffsetLabel(); });

    document.getElementById('btnOffsetPlus50').addEventListener('click', () => { lyricsEngine.adjustOffset(50); updateOffsetLabel(); });

    document.getElementById('btnOffsetPlus200').addEventListener('click', () => { lyricsEngine.adjustOffset(200); updateOffsetLabel(); });

    // 12. Modals: Equalizer, Sleep Timer, Shortcuts

    window.closeModals = function() {
      document.querySelectorAll('.pro-modal').forEach(m => m.classList.remove('show', 'open'));
      const backdrop = document.getElementById('modalBackdrop');
      if (backdrop) backdrop.classList.remove('show', 'open', 'transparent-preview');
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

    if (btnShuffle) {
      btnShuffle.classList.toggle('active', !!player.shuffleMode);
      btnShuffle.addEventListener('click', () => {
        const isShuffled = player.toggleShuffle();
        btnShuffle.classList.toggle('active', isShuffled);
        showToast(`Acak Antrean (Shuffle): ${isShuffled ? 'AKTIF' : 'NONAKTIF'}`);
      });
    }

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

    if (scrubRail) {

      scrubRail.addEventListener('click', (e) => {

        const rect = scrubRail.getBoundingClientRect();

        const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));

        const dur = (player.audio.duration && !isNaN(player.audio.duration)) ? player.audio.duration : parseDurationSec(player.currentTrack?.duration);

        const targetSec = dur * pct;

        player.seek(targetSec);

      });

    }

    const mobileScrub = document.getElementById('dockMobileProgress');

    if (mobileScrub) {

      mobileScrub.addEventListener('click', (e) => {

        const rect = mobileScrub.getBoundingClientRect();

        const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));

        const dur = (player.audio.duration && !isNaN(player.audio.duration)) ? player.audio.duration : parseDurationSec(player.currentTrack?.duration);

        const targetSec = dur * pct;

        player.seek(targetSec);

      });

    }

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

      const checkCacheFirst = document.getElementById('checkOfflineCacheFirst');
      if (checkCacheFirst) checkCacheFirst.checked = player.settings.offlineCacheFirst !== false;

      const checkFav = document.getElementById('checkAutoCacheFavorites');

      if (checkFav) checkFav.checked = !!player.settings.autoCacheFavorites;

      const sliderMax = document.getElementById('sliderMaxCache');

      const sliderVal = document.getElementById('sliderMaxCacheValue');

      if (sliderMax) {

        const mb = player.settings.maxCacheMb || 1024;

        sliderMax.value = mb;

        if (sliderVal) {

          sliderVal.textContent = mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB (${mb} MB)` : `${mb} MB`;

        }

      }

      document.querySelectorAll('.quality-pill').forEach(pill => {

        pill.classList.toggle('active', pill.dataset.quality === (player.settings.audioQuality || 'adaptive'));

      });

    }

    const bOpenWeb = document.getElementById('btnOpenWebLogin');

    if (bOpenWeb) {

      bOpenWeb.addEventListener('click', () => {

        window.open('https://music.youtube.com', 'ytLoginWindow', 'width=950,height=650,centerscreen=yes');

        showToast('Jendela login YouTube Music dibuka! Silakan login, lalu copy cookie atau klik Auto-Ambil');

      });

    }

    const bAutoClip = document.getElementById('btnAutoCaptureClipboard');

    if (bAutoClip) {

      bAutoClip.addEventListener('click', async () => {

        try {

          const text = await navigator.clipboard.readText();

          if (!text) {

            showToast('Clipboard kosong! Salin cookie dari browser terlebih dahulu.');

            return;

          }

          let captured = text.trim();

          const sapisidMatch = text.match(/SAPISID=([^;]+)/) || text.match(/__Secure-3PAPISID=([^;]+)/);

          if (sapisidMatch) {

            captured = sapisidMatch[1];

          }

          document.getElementById('inputYtCookie').value = captured;

          player.saveSettings({ ytMusicCookie: captured });

          showToast('Cookie akun berhasil dideteksi dan disimpan!');

        } catch (err) {

          showToast('Izinkan akses clipboard browser atau tempel manual ke input');

        }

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

    const cCacheFirst = document.getElementById('checkOfflineCacheFirst');
    if (cCacheFirst) {
      cCacheFirst.addEventListener('change', (e) => {
        player.saveSettings({ offlineCacheFirst: e.target.checked });
        showToast(`Mode Cache-First: ${e.target.checked ? 'AKTIF (Pakai data tersimpan)' : 'NONAKTIF'}`);
      });
    }

    const cFav = document.getElementById('checkAutoCacheFavorites');

    if (cFav) {

      cFav.addEventListener('change', (e) => {

        player.saveSettings({ autoCacheFavorites: e.target.checked });

        showToast(`Auto-Cache Favorit & Album: ${e.target.checked ? 'AKTIF' : 'NONAKTIF'}`);

      });

    }

    const sliderMax = document.getElementById('sliderMaxCache');

    if (sliderMax) {

      sliderMax.addEventListener('input', (e) => {

        const mb = parseInt(e.target.value);

        const label = mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB (${mb} MB)` : `${mb} MB`;

        const valEl = document.getElementById('sliderMaxCacheValue');

        if (valEl) valEl.textContent = label;

        player.saveSettings({ maxCacheMb: mb });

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

    // 12d. Tampilan & Personalisasi: Tema Material You, AMOLED, Mode Kompak
    const UI_THEME_KEY = 'rushtify_ui_theme';
    const UI_ACCENT_PRESETS = {
      emerald: { label: 'Emerald', primary: '#1ed760', onPrimary: '#00381e', primaryContainer: '#00522c', onPrimaryContainer: '#83fdb5', secondary: '#a3d9b8', secondaryContainer: '#264a38', onSecondaryContainer: '#c4f1d7', tertiary: '#10b981', tertiaryContainer: '#064e3b', onTertiaryContainer: '#a7f3d0' },
      cyan:    { label: 'Cyan', primary: '#22d3ee', onPrimary: '#00272e', primaryContainer: '#155e6e', onPrimaryContainer: '#a5f3fc', secondary: '#7dd3fc', secondaryContainer: '#0c4a6e', onSecondaryContainer: '#e0f2fe', tertiary: '#0ea5e9', tertiaryContainer: '#082f49', onTertiaryContainer: '#bae6fd' },
      violet:  { label: 'Violet', primary: '#a78bfa', onPrimary: '#2e1065', primaryContainer: '#4c1d95', onPrimaryContainer: '#ede9fe', secondary: '#c4b5fd', secondaryContainer: '#3b2a63', onSecondaryContainer: '#ede9fe', tertiary: '#8b5cf6', tertiaryContainer: '#2e1065', onTertiaryContainer: '#ddd6fe' },
      rose:    { label: 'Rose', primary: '#fb7185', onPrimary: '#4c0519', primaryContainer: '#881337', onPrimaryContainer: '#ffe4e6', secondary: '#fda4af', secondaryContainer: '#5b1a2a', onSecondaryContainer: '#ffe4e6', tertiary: '#f43f5e', tertiaryContainer: '#4c0519', onTertiaryContainer: '#fecdd3' },
      amber:   { label: 'Amber', primary: '#fbbf24', onPrimary: '#451a03', primaryContainer: '#92400e', onPrimaryContainer: '#fef3c7', secondary: '#fcd34d', secondaryContainer: '#5a3b0e', onSecondaryContainer: '#fef3c7', tertiary: '#f59e0b', tertiaryContainer: '#78350f', onTertiaryContainer: '#fde68a' }
    };

    function readUiTheme() {
      const defaults = { accent: 'emerald', amoled: false, compact: false, reduceMotion: false, autoAccent: true, auraIntensity: 60 };
      try {
        const parsed = JSON.parse(localStorage.getItem(UI_THEME_KEY) || '{}');
        const intensity = Number(parsed.auraIntensity);
        return {
          accent: UI_ACCENT_PRESETS[parsed.accent] ? parsed.accent : defaults.accent,
          amoled: parsed.amoled === true,
          compact: parsed.compact === true,
          reduceMotion: parsed.reduceMotion === true,
          autoAccent: parsed.autoAccent !== false,
          auraIntensity: Number.isFinite(intensity) ? Math.max(0, Math.min(100, Math.round(intensity))) : defaults.auraIntensity,
          dynamicPalette: null
        };
      } catch (e) { return defaults; }
    }

    const uiThemeState = readUiTheme();

    function applyUiTheme() {
      const dynamic = !!(uiThemeState.autoAccent && uiThemeState.dynamicPalette);
      const preset = dynamic
        ? uiThemeState.dynamicPalette
        : (UI_ACCENT_PRESETS[uiThemeState.accent] || UI_ACCENT_PRESETS.emerald);
      const rgb = colorToRgbParts(preset.primary);
      const intensity = Math.max(0, Math.min(100, Number(uiThemeState.auraIntensity ?? 60)));
      const rootEl = document.documentElement;
      const vars = {
        '--md-sys-color-primary': preset.primary,
        '--md-sys-color-on-primary': preset.onPrimary,
        '--md-sys-color-primary-container': preset.primaryContainer,
        '--md-sys-color-on-primary-container': preset.onPrimaryContainer,
        '--md-sys-color-secondary': preset.secondary,
        '--md-sys-color-secondary-container': preset.secondaryContainer,
        '--md-sys-color-on-secondary-container': preset.onSecondaryContainer,
        '--md-sys-color-tertiary': preset.tertiary,
        '--md-sys-color-tertiary-container': preset.tertiaryContainer,
        '--md-sys-color-on-tertiary-container': preset.onTertiaryContainer,
        '--accent': preset.primary,
        '--accent-color': preset.primary,
        '--accent-rgb': rgb.r + ', ' + rgb.g + ', ' + rgb.b,
        '--accent-soft': 'rgba(' + rgb.r + ', ' + rgb.g + ', ' + rgb.b + ', 0.16)',
        '--accent-glow': 'rgba(' + rgb.r + ', ' + rgb.g + ', ' + rgb.b + ', 0.42)',
        '--accent-contrast': preset.onPrimary,
        '--aura-opacity': String(0.16 + (intensity / 100) * 0.6),
        '--aura-scale': String(0.86 + (intensity / 100) * 0.3)
      };
      Object.keys(vars).forEach(k => rootEl.style.setProperty(k, vars[k]));
      rootEl.dataset.accent = dynamic ? 'dynamic' : uiThemeState.accent;
      rootEl.classList.toggle('auto-accent-on', dynamic);
      rootEl.classList.toggle('amoled-ui', !!uiThemeState.amoled);
      rootEl.classList.toggle('compact-ui', !!uiThemeState.compact);
      rootEl.classList.toggle('reduce-motion', !!uiThemeState.reduceMotion);
      rootEl.classList.add('theme-smoothing');
      clearTimeout(uiThemeState._smoothTimer);
      uiThemeState._smoothTimer = setTimeout(() => rootEl.classList.remove('theme-smoothing'), 900);
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', uiThemeState.amoled ? '#000000' : '#090c10');
      document.querySelectorAll('.accent-swatch').forEach(btn => {
        const active = btn.dataset.accent === uiThemeState.accent;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-checked', active ? 'true' : 'false');
      });
      const auraSlider = document.getElementById('settingAuraIntensity');
      const auraValue = document.getElementById('settingAuraIntensityValue');
      if (auraSlider) auraSlider.value = String(intensity);
      if (auraValue) auraValue.textContent = intensity + '%';
      updateAutoAccentStatus();
    }

    function updateAutoAccentStatus(message) {
      const statusEl = document.getElementById('autoAccentStatus');
      const textEl = document.getElementById('autoAccentStatusText');
      if (!statusEl || !textEl) return;
      const dynamic = !!(uiThemeState.autoAccent && uiThemeState.dynamicPalette);
      statusEl.classList.toggle('is-active', dynamic);
      statusEl.classList.toggle('is-off', !uiThemeState.autoAccent);
      if (message) {
        textEl.textContent = message;
        return;
      }
      if (!uiThemeState.autoAccent) {
        textEl.textContent = 'Nonaktif · memakai warna aksen pilihanmu';
      } else if (dynamic) {
        const title = player && player.currentTrack && player.currentTrack.title;
        textEl.textContent = 'Aura aktif · warna cover ' + (title ? '"' + title + '"' : 'lagu ini');
      } else {
        textEl.textContent = 'Menunggu cover · warna akan mengikuti lagu yang diputar';
      }
    }

    function saveUiTheme(partial) {
      Object.assign(uiThemeState, partial || {});
      if (partial && Object.prototype.hasOwnProperty.call(partial, 'accent')) {
        uiThemeState.dynamicPalette = null;
      }
      applyUiTheme();
      try { localStorage.setItem(UI_THEME_KEY, JSON.stringify(uiThemeState)); } catch (e) {}
      syncUiThemeControls();
    }

    function syncUiThemeControls() {
      const amoled = document.getElementById('settingAmoledMode');
      const compact = document.getElementById('settingCompactMode');
      const reduce = document.getElementById('settingReduceMotion');
      const autoAccent = document.getElementById('settingAutoAccent');
      const auraIntensity = document.getElementById('settingAuraIntensity');
      const auraIntensityValue = document.getElementById('settingAuraIntensityValue');
      if (amoled) amoled.checked = !!uiThemeState.amoled;
      if (compact) compact.checked = !!uiThemeState.compact;
      if (reduce) reduce.checked = !!uiThemeState.reduceMotion;
      if (autoAccent) autoAccent.checked = !!uiThemeState.autoAccent;
      if (auraIntensity) auraIntensity.value = String(uiThemeState.auraIntensity ?? 60);
      if (auraIntensityValue) auraIntensityValue.textContent = String(uiThemeState.auraIntensity ?? 60) + '%';
    }

    applyUiTheme();
    syncUiThemeControls();

    document.querySelectorAll('.accent-swatch').forEach(btn => {
      btn.addEventListener('click', () => {
        const accent = btn.dataset.accent;
        if (!UI_ACCENT_PRESETS[accent]) return;
        saveUiTheme({ accent, autoAccent: false });
        showToast('Warna aksen diubah ke ' + UI_ACCENT_PRESETS[accent].label);
      });
    });

    const settingAmoledMode = document.getElementById('settingAmoledMode');
    if (settingAmoledMode) settingAmoledMode.addEventListener('change', (e) => {
      saveUiTheme({ amoled: e.target.checked });
      showToast(e.target.checked ? 'Mode AMOLED aktif' : 'Mode AMOLED nonaktif');
    });

    const settingCompactMode = document.getElementById('settingCompactMode');
    if (settingCompactMode) settingCompactMode.addEventListener('change', (e) => {
      saveUiTheme({ compact: e.target.checked });
      showToast(e.target.checked ? 'Mode kompak aktif' : 'Mode kompak nonaktif');
    });

    const settingReduceMotion = document.getElementById('settingReduceMotion');
    if (settingReduceMotion) settingReduceMotion.addEventListener('change', (e) => {
      saveUiTheme({ reduceMotion: e.target.checked });
      showToast(e.target.checked ? 'Animasi dikurangi' : 'Animasi penuh diaktifkan');
    });

    function rgbToHsl(r, g, b) {
      r /= 255; g /= 255; b /= 255;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      let h = 0;
      const l = (max + min) / 2;
      const d = max - min;
      const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
      if (d !== 0) {
        if (max === r) h = ((g - b) / d) % 6;
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h *= 60;
        if (h < 0) h += 360;
      }
      return { h, s, l };
    }

    function hslColor(h, s, l) {
      return 'hsl(' + Math.round((h % 360 + 360) % 360) + ' ' + Math.round(s) + '% ' + Math.round(l) + '%)';
    }

    function hslToRgbParts(h, s, l) {
      const hue = ((h % 360) + 360) % 360;
      const sat = Math.max(0, Math.min(100, s)) / 100;
      const light = Math.max(0, Math.min(100, l)) / 100;
      const c = (1 - Math.abs(2 * light - 1)) * sat;
      const x = c * (1 - Math.abs((hue / 60) % 2 - 1));
      const m = light - c / 2;
      let r = 0, g = 0, b = 0;
      if (hue < 60) { r = c; g = x; }
      else if (hue < 120) { r = x; g = c; }
      else if (hue < 180) { g = c; b = x; }
      else if (hue < 240) { g = x; b = c; }
      else if (hue < 300) { r = x; b = c; }
      else { r = c; b = x; }
      return {
        r: Math.round((r + m) * 255),
        g: Math.round((g + m) * 255),
        b: Math.round((b + m) * 255)
      };
    }

    function colorToRgbParts(value) {
      const str = String(value || '').trim();
      let match = str.match(/^#([0-9a-f]{3})$/i);
      if (match) {
        return {
          r: parseInt(match[1][0] + match[1][0], 16),
          g: parseInt(match[1][1] + match[1][1], 16),
          b: parseInt(match[1][2] + match[1][2], 16)
        };
      }
      match = str.match(/^#([0-9a-f]{6})$/i);
      if (match) {
        return {
          r: parseInt(match[1].slice(0, 2), 16),
          g: parseInt(match[1].slice(2, 4), 16),
          b: parseInt(match[1].slice(4, 6), 16)
        };
      }
      match = str.match(/^hsla?\(\s*([0-9.]+)\s*[, ]+\s*([0-9.]+)%\s*[, ]+\s*([0-9.]+)%/i);
      if (match) return hslToRgbParts(Number(match[1]), Number(match[2]), Number(match[3]));
      match = str.match(/^rgba?\(\s*([0-9.]+)\s*[, ]+\s*([0-9.]+)\s*[, ]+\s*([0-9.]+)/i);
      if (match) return { r: Number(match[1]), g: Number(match[2]), b: Number(match[3]) };
      return { r: 30, g: 215, b: 96 };
    }

    function buildDynamicPalette(h, s) {
      const hue = Math.round((h % 360 + 360) % 360);
      const sat = Math.max(45, Math.min(88, Math.round(s)));
      return {
        label: 'Warna Cover',
        primary: hslColor(hue, sat, 62),
        onPrimary: hslColor(hue, 80, 10),
        primaryContainer: hslColor(hue, sat, 21),
        onPrimaryContainer: hslColor(hue, 75, 90),
        secondary: hslColor(hue + 24, Math.max(36, sat * 0.58), 74),
        secondaryContainer: hslColor(hue + 24, Math.max(26, sat * 0.42), 21),
        onSecondaryContainer: hslColor(hue + 24, 45, 90),
        tertiary: hslColor(hue + 68, Math.max(40, sat * 0.65), 71),
        tertiaryContainer: hslColor(hue + 68, Math.max(30, sat * 0.5), 20),
        onTertiaryContainer: hslColor(hue + 68, 50, 89)
      };
    }

    function extractCoverPalette(url) {
      return new Promise((resolve, reject) => {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.decoding = 'async';
        image.onload = () => {
          try {
            const size = 36;
            const canvas = document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (!ctx) throw new Error('Canvas tidak tersedia');
            ctx.drawImage(image, 0, 0, size, size);
            const data = ctx.getImageData(0, 0, size, size).data;
            const bins = new Array(24).fill(null).map(() => ({ weight: 0, hx: 0, hy: 0, count: 0 }));
            for (let i = 0; i < data.length; i += 4) {
              const alpha = data[i + 3];
              if (alpha < 180) continue;
              const hsl = rgbToHsl(data[i], data[i + 1], data[i + 2]);
              if (hsl.s < 0.16 || hsl.l < 0.08 || hsl.l > 0.94) continue;
              const bin = Math.min(23, Math.floor(hsl.h / 15));
              const weight = 0.25 + hsl.s * (1 - Math.abs(hsl.l - 0.55));
              const entry = bins[bin];
              entry.weight += weight;
              entry.hx += Math.cos(hsl.h * Math.PI / 180) * hsl.s;
              entry.hy += Math.sin(hsl.h * Math.PI / 180) * hsl.s;
              entry.count += 1;
            }
            let best = null;
            bins.forEach((entry) => {
              if (!best || entry.weight > best.weight) best = entry;
            });
            if (!best || best.weight <= 0.5) {
              resolve(buildDynamicPalette(152, 70));
              return;
            }
            let hue = Math.atan2(best.hy, best.hx) * 180 / Math.PI;
            if (hue < 0) hue += 360;
            const avgSat = Math.min(1, Math.hypot(best.hx, best.hy) / Math.max(1, best.count) * 1.35);
            resolve(buildDynamicPalette(hue, avgSat * 100));
          } catch (err) {
            reject(err);
          }
        };
        image.onerror = () => reject(new Error('Gagal memuat cover'));
        image.src = url;
      });
    }

    let autoAccentToken = 0;

    function applyAutoAccentFromTrack(track) {
      if (!uiThemeState) return;
      const thumb = (track && (track.thumbnail || track.cover)) || '';
      const dockCover = document.getElementById('dockCover');
      const url = thumb || (dockCover && (dockCover.currentSrc || dockCover.src)) || '';
      const usable = /^https?:\/\//i.test(url) || /^\/(?!\/)/.test(url);
      if (!uiThemeState.autoAccent || !usable) {
        if (uiThemeState.autoAccent) {
          uiThemeState.dynamicPalette = null;
          applyUiTheme();
          updateAutoAccentStatus('Cover tidak tersedia · memakai warna aksen pilihanmu');
        }
        return;
      }
      if (uiThemeState._autoCoverUrl === url && uiThemeState.dynamicPalette) {
        applyUiTheme();
        return;
      }
      const token = ++autoAccentToken;
      uiThemeState._autoCoverUrl = url;
      updateAutoAccentStatus('Menganalisis warna cover untuk aura...');
      extractCoverPalette(url).then((palette) => {
        if (token !== autoAccentToken || !uiThemeState.autoAccent) return;
        uiThemeState.dynamicPalette = palette;
        applyUiTheme();
      }).catch(() => {
        if (token !== autoAccentToken) return;
        uiThemeState.dynamicPalette = null;
        uiThemeState._autoCoverUrl = '';
        applyUiTheme();
        updateAutoAccentStatus('Cover tidak dapat dibaca · memakai warna aksen pilihanmu');
      });
    }

    const settingAutoAccent = document.getElementById('settingAutoAccent');
    if (settingAutoAccent) settingAutoAccent.addEventListener('change', (e) => {
      saveUiTheme({ autoAccent: e.target.checked });
      if (e.target.checked) {
        uiThemeState.dynamicPalette = null;
        uiThemeState._autoCoverUrl = '';
        applyAutoAccentFromTrack(player.currentTrack);
        showToast('Warna dinamis & aura cover diaktifkan');
      } else {
        uiThemeState.dynamicPalette = null;
        applyUiTheme();
        showToast('Warna dinamis nonaktif · kembali ke palet pilihan');
      }
    });

    const settingAuraIntensity = document.getElementById('settingAuraIntensity');
    if (settingAuraIntensity) {
      settingAuraIntensity.addEventListener('input', (e) => {
        uiThemeState.auraIntensity = Math.max(0, Math.min(100, Number(e.target.value) || 0));
        applyUiTheme();
      });
      settingAuraIntensity.addEventListener('change', () => {
        try { localStorage.setItem(UI_THEME_KEY, JSON.stringify(uiThemeState)); } catch (_) {}
        showToast('Intensitas aura diatur ke ' + uiThemeState.auraIntensity + '%');
      });
    }

    if (uiThemeState.autoAccent) {
      setTimeout(() => applyAutoAccentFromTrack(player.currentTrack), 600);
    }

    window.addEventListener('storage', (e) => {
      if (e.key !== UI_THEME_KEY) return;
      Object.assign(uiThemeState, readUiTheme());
      applyUiTheme();
      syncUiThemeControls();
    });

    // 12e. Command Palette (Ctrl / Cmd + K)
    const cpOverlay = document.getElementById('commandPaletteOverlay');
    const cpInput = document.getElementById('commandPaletteInput');
    const cpList = document.getElementById('commandPaletteList');
    const cpTrigger = document.getElementById('btnOpenCommandPalette');
    let cpFiltered = [];
    let cpActiveIndex = 0;
    let cpLastFocus = null;

    function cpEscape(value) {
      return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }

    const CP_COMMANDS = [
      { id: 'home', title: 'Beranda', sub: 'Kembali ke halaman utama Rushtify', icon: Icons.home(16), keywords: 'home beranda utama', hint: 'Menu', run: () => switchView('home') },
      { id: 'search', title: 'Cari Musik', sub: 'Buka pencarian lagu, artis, dan album', icon: Icons.search(16), keywords: 'search cari lagu', hint: 'Menu', run: () => switchView('search') },
      { id: 'charts', title: 'Tangga Lagu', sub: 'Lihat chart harian dan viral global', icon: Icons.charts(16), keywords: 'chart tangga lagu trending viral', hint: 'Menu', run: () => switchView('charts') },
      { id: 'radio', title: 'Auto Radio', sub: 'Radio pintar tanpa henti sesuai selera', icon: Icons.radio(16), keywords: 'radio auto', hint: 'Menu', run: () => switchView('radio') },
      { id: 'downloads', title: 'Unduhan', sub: 'Lagu yang tersimpan offline', icon: Icons.downloads(16), keywords: 'download unduhan offline', hint: 'Menu', run: () => switchView('downloads') },
      { id: 'favorites', title: 'Favorit', sub: 'Semua lagu yang kamu sukai', icon: Icons.heart(16), keywords: 'favorit like suka', hint: 'Menu', run: () => switchView('favorites') },
      { id: 'history', title: 'Riwayat', sub: 'Kembali ke lagu yang pernah diputar', icon: Icons.history(16), keywords: 'history riwayat', hint: 'Menu', run: () => switchView('history') },
      { id: 'settings', title: 'Pengaturan', sub: 'Audio, lirik, tampilan, dan akun', icon: Icons.settings(16), keywords: 'settings pengaturan tema tampilan', hint: 'Menu', run: () => switchView('settings') },
      { id: 'playpause', title: 'Putar / Jeda', sub: 'Kontrol pemutaran lagu saat ini', icon: Icons.play(16), keywords: 'play pause putar jeda', hint: 'Space', run: () => btnPlay.click() },
      { id: 'next', title: 'Lagu Berikutnya', sub: 'Lompat ke trek selanjutnya', icon: Icons.next(16), keywords: 'next berikutnya skip', hint: '>', run: () => btnNext.click() },
      { id: 'prev', title: 'Lagu Sebelumnya', sub: 'Kembali ke trek sebelumnya', icon: Icons.prev(16), keywords: 'prev sebelumnya kembali', hint: '<', run: () => btnPrev.click() },
      { id: 'lyrics', title: 'Buka Lirik AMLL', sub: 'Lirik sinkron dengan animasi karaoke', icon: Icons.lyrics(16), keywords: 'lyrics lirik amll', hint: 'L', run: () => toggleLyrics() },
      { id: 'queue', title: 'Antrean Lagu', sub: 'Lihat dan atur urutan pemutaran', icon: Icons.queue(16), keywords: 'queue antrean', hint: 'Q', run: () => toggleQueue() },
      { id: 'eq', title: 'Equalizer 5-Band', sub: 'Sesuaikan bass, mid, dan treble', icon: Icons.eq(16), keywords: 'eq equalizer audio bass', hint: 'E', run: () => document.getElementById('btnOpenEq').click() },
      { id: 'chords', title: 'Mode Akor & Instrumen', sub: 'Gitar, piano, ukulele, bass, dan drum', icon: Icons.guitar(16), keywords: 'chord akor gitar piano', hint: 'Akor', run: () => document.getElementById('btnOpenChords').click() },
      { id: 'timer', title: 'Sleep Timer', sub: 'Hentikan musik otomatis setelah durasi tertentu', icon: Icons.clock(16), keywords: 'timer tidur sleep', hint: 'Timer', run: () => document.getElementById('btnOpenTimer').click() },
      { id: 'amoled', title: uiThemeState.amoled ? 'Nonaktifkan Mode AMOLED' : 'Aktifkan Mode AMOLED', sub: 'Latar hitam pekat dan hemat baterai', icon: Icons.moon(16), keywords: 'amoled gelap dark tema tema tampilan', hint: 'Tema', run: () => { saveUiTheme({ amoled: !uiThemeState.amoled }); showToast(uiThemeState.amoled ? 'Mode AMOLED aktif' : 'Mode AMOLED nonaktif'); } },
      { id: 'accent', title: 'Ganti Warna Aksen', sub: 'Putar ke palet Material You berikutnya', icon: Icons.lightning(16), keywords: 'accent aksen warna tema tema', hint: 'Tema', run: () => { const keys = Object.keys(UI_ACCENT_PRESETS); const next = keys[(keys.indexOf(uiThemeState.accent) + 1) % keys.length]; saveUiTheme({ accent: next }); showToast('Warna aksen: ' + UI_ACCENT_PRESETS[next].label); } },
      { id: 'wrapped', title: 'Rushtify Wrapped', sub: 'Ringkasan statistik dan lagu favoritmu', icon: Icons.charts(16), keywords: 'wrapped statistik recap', hint: 'Stats', run: () => { if (typeof openRushtifyWrapped === 'function') openRushtifyWrapped(); } },
      { id: 'party', title: 'Room Party', sub: 'Dengarkan musik bersama antar perangkat', icon: Icons.party(16), keywords: 'party room bersama', hint: '', run: () => document.getElementById('btnOpenParty').click() },
      { id: 'import', title: 'Impor Playlist', sub: 'Impor dari Spotify, M3U, atau YouTube Music', icon: Icons.plus(16), keywords: 'import impor playlist spotify m3u', hint: '', run: () => document.getElementById('btnOpenUniversalImportModal').click() },
      { id: 'shortcuts', title: 'Pintasan Keyboard', sub: 'Lihat semua shortcut yang tersedia', icon: Icons.keyboard(16), keywords: 'keyboard shortcut pintasan', hint: '?', run: () => document.getElementById('btnShortcuts').click() },
      { id: 'current-download', title: 'Unduh Lagu Ini', sub: 'Simpan trek yang sedang diputar ke perangkat', icon: Icons.downloads(16), keywords: 'download unduh lagu ini', hint: 'D', run: () => { if (player.currentTrack) downloadTrack(player.currentTrack); else showToast('Belum ada lagu yang diputar'); } }
    ];

    function renderCommandPalette() {
      if (!cpInput || !cpList) return;
      const q = cpInput.value.trim().toLowerCase();
      cpFiltered = CP_COMMANDS.filter(cmd => {
        if (!q) return true;
        return (cmd.title + ' ' + cmd.sub + ' ' + (cmd.keywords || '')).toLowerCase().includes(q);
      });
      if (q) {
        const term = cpInput.value.trim();
        cpFiltered.push({
          id: 'search-query',
          title: 'Cari "' + term + '"',
          sub: 'Telusuri lagu, artis, dan album di YouTube Music',
          icon: Icons.search(16),
          keywords: 'cari search ' + term,
          hint: 'Enter',
          run: () => {
            closeCommandPalette();
            switchView('search');
            const input = document.getElementById('globalSearchInput');
            if (input) input.value = term;
            if (typeof runSearch === 'function') runSearch(term);
          }
        });
      }
      if (cpActiveIndex >= cpFiltered.length) cpActiveIndex = 0;
      if (cpFiltered.length === 0) {
        cpList.innerHTML = '<div class="cp-empty">Tidak ada perintah yang cocok. Coba kata kunci lain.</div>';
        return;
      }
      cpList.innerHTML = cpFiltered.map((cmd, i) => {
        return '<button type="button" class="cp-item ' + (i === cpActiveIndex ? 'is-active' : '') + '" data-cp-index="' + i + '" role="option" aria-selected="' + (i === cpActiveIndex) + '">' +
          '<span class="cp-item-icon">' + (cmd.icon || '') + '</span>' +
          '<span class="cp-item-text"><span class="cp-item-title">' + cpEscape(cmd.title) + '</span><span class="cp-item-sub">' + cpEscape(cmd.sub) + '</span></span>' +
          (cmd.hint ? '<span class="cp-item-hint">' + cpEscape(cmd.hint) + '</span>' : '') +
          '</button>';
      }).join('');
      cpList.querySelectorAll('.cp-item').forEach((el) => {
        el.addEventListener('click', () => executeCommand(parseInt(el.dataset.cpIndex, 10)));
        el.addEventListener('mousemove', () => {
          const idx = parseInt(el.dataset.cpIndex, 10);
          if (idx === cpActiveIndex) return;
          cpActiveIndex = idx;
          cpList.querySelectorAll('.cp-item').forEach((child, childIdx) => {
            child.classList.toggle('is-active', childIdx === cpActiveIndex);
            child.setAttribute('aria-selected', childIdx === cpActiveIndex ? 'true' : 'false');
          });
        });
      });
    }

    function executeCommand(index) {
      const cmd = cpFiltered[index];
      if (!cmd || typeof cmd.run !== 'function') return;
      closeCommandPalette();
      try { cmd.run(); } catch (e) { console.error('[Command Palette]', e); }
    }

    function openCommandPalette(prefill) {
      if (!cpOverlay || !cpInput) return;
      cpLastFocus = document.activeElement;
      cpOverlay.classList.add('open');
      document.body.classList.add('command-palette-open');
      cpInput.value = typeof prefill === 'string' ? prefill : '';
      cpActiveIndex = 0;
      renderCommandPalette();
      setTimeout(() => { try { cpInput.focus(); cpInput.select(); } catch (e) {} }, 30);
    }

    function closeCommandPalette() {
      if (!cpOverlay) return;
      cpOverlay.classList.remove('open');
      document.body.classList.remove('command-palette-open');
      if (cpInput) cpInput.value = '';
      if (cpLastFocus && typeof cpLastFocus.focus === 'function') {
        setTimeout(() => { try { cpLastFocus.focus(); } catch (e) {} }, 20);
      }
    }

    function moveCommandSelection(direction) {
      if (!cpFiltered.length) return;
      cpActiveIndex = (cpActiveIndex + direction + cpFiltered.length) % cpFiltered.length;
      cpList.querySelectorAll('.cp-item').forEach((child, idx) => {
        const active = idx === cpActiveIndex;
        child.classList.toggle('is-active', active);
        child.setAttribute('aria-selected', active ? 'true' : 'false');
        if (active && child.scrollIntoView) child.scrollIntoView({ block: 'nearest' });
      });
    }

    if (cpTrigger) cpTrigger.addEventListener('click', () => openCommandPalette());
    if (cpOverlay) cpOverlay.addEventListener('click', (e) => { if (e.target === cpOverlay) closeCommandPalette(); });
    if (cpInput) {
      cpInput.addEventListener('input', () => { cpActiveIndex = 0; renderCommandPalette(); });
      cpInput.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); moveCommandSelection(1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); moveCommandSelection(-1); }
        else if (e.key === 'Enter') { e.preventDefault(); executeCommand(cpActiveIndex); }
        else if (e.key === 'Escape') { e.preventDefault(); closeCommandPalette(); }
      });
    }

    document.addEventListener('keydown', (e) => {
      const isModK = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k';
      if (isModK) {
        e.preventDefault();
        if (cpOverlay && cpOverlay.classList.contains('open')) closeCommandPalette();
        else openCommandPalette();
      } else if (e.key === 'Escape' && cpOverlay && cpOverlay.classList.contains('open')) {
        e.preventDefault();
        e.stopPropagation();
        closeCommandPalette();
      }
    }, true);

    // 13. Global Keyboard Shortcuts

    document.addEventListener('keydown', (e) => {

      if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {

        if (e.key === 'Escape') document.activeElement.blur();

        return;

      }

      if (e.key === 'Escape') {

        if (typeof isLyricsVideoModeActive !== 'undefined' && isLyricsVideoModeActive) {

          switchLyricsToSongMode();

        } else if (queueDrawer && queueDrawer.classList.contains('open')) {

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

      } else if (e.key === 'v' || e.key === 'V') {

        if (typeof toggleVideoMode === 'function') toggleVideoMode();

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

    // 14. Room Party / Group Session Controller (P2P + Clock Sync)

    class PartyController {

      constructor() {

        this.roomCode = null;

        this.memberId = null;

        this.role = 'speaker'; // 'host', 'speaker', 'screen', 'co_dj', 'listener'

        this.isHost = false;

        this.pollTimer = null;

        this.hostBroadcastTimer = null;

        this.serverClockOffsetMs = 0;

        this.lastSyncedTrackId = null;

        this.lastSyncedPlayState = null;

        this.isPolling = false;

        this.lastHardSeekTime = 0;

      }

      get isConnected() {

        return !!this.roomCode;

      }

      getRoleLabel(role) {

        switch (role) {

          case 'host': return 'Host (DJ Utama)';

          case 'speaker': return 'Speaker Ekstra';

          case 'screen': return 'Layar Lirik TV/Tablet';

          case 'co_dj': return 'Music Maker / Co-DJ';

          case 'listener': return 'Pendengar';

          default: return role || 'Anggota';

        }

      }

      async createRoom(hostName, device) {
        try {
          await this.fetchNetworkInfo();
          let data = null;
          try {
            const res = await fetch(`/api/party/create?host=${encodeURIComponent(hostName)}&device=${encodeURIComponent(device)}`);
            if (res.ok) data = await res.json();
          } catch (e) {}

          if (!data || !data.room_code) {
            // Local & LAN Party Room provider
            const now = Date.now();
            const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
            let code = '';
            for (let i = 0; i < 4; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
            const memberId = 'host_' + Math.random().toString(36).substring(2, 8);
            const hostMember = {
              id: memberId,
              name: hostName || 'Host DJ',
              role: 'host',
              device: device || 'PC Desktop',
              joined_at: now,
              last_seen: now
            };
            const room = {
              code: code,
              host_name: hostMember.name,
              created_at: now,
              members: [hostMember],
              current_track: player.currentTrack || null,
              is_playing: !player.audio.paused,
              current_time: player.audio.currentTime || 0,
              server_timestamp: now,
              queue: []
            };
            data = { status: 'ok', room_code: code, member_id: memberId, room: room };
            localStorage.setItem('rushtify_room_' + code, JSON.stringify(room));
          }

          this.roomCode = (data.room_code || '').slice(0, 4);
          this.memberId = data.member_id;
          this.role = 'host';
          this.isHost = true;
          this.startPolling();
          this.startHostBroadcasting();
          this.updateUI(data.room);
          showToast(`Room Party aktif! Kode: ${this.roomCode}`);
          if (player.currentTrack) {
            this.broadcastPlayback(player.currentTrack, !player.audio.paused, player.audio.currentTime || 0);
          }
        } catch (err) {
          showToast(`Error: ${err.message}`);
        }
      }

      startHostBroadcasting() {

        if (this.hostBroadcastTimer) clearInterval(this.hostBroadcastTimer);

        // Periodic heartbeat broadcast setiap 2 detik dari Host agar time clock server selalu segar

        this.hostBroadcastTimer = setInterval(() => {

          if (this.isHost && this.roomCode && player && player.currentTrack) {

            this.broadcastPlayback(player.currentTrack, !player.audio.paused, player.audio.currentTime || 0);

          }

        }, 2200);

      }

      async fetchNetworkInfo() {

        try {

          const res = await fetch('/api/party/network-info');

          const data = await res.json();

          this.localIp = data.local_ip || '127.0.0.1';

          this.lanUrl = data.lan_url || `http://${this.localIp}:7080`;

        } catch (e) {

          this.lanUrl = window.location.origin;

        }

        const disp = document.getElementById('partyLanIpDisplay');

        if (disp) disp.textContent = this.lanUrl;

      }

      async joinRoom(code, name, role, device) {
        try {
          const upperCode = (code || '').trim().toUpperCase();
          let data = null;
          try {
            const res = await fetch(`/api/party/join?code=${encodeURIComponent(upperCode)}&name=${encodeURIComponent(name)}&role=${encodeURIComponent(role)}&device=${encodeURIComponent(device)}`);
            if (res.ok) data = await res.json();
          } catch (e) {}

          if (!data || !data.room_code) {
            const localRaw = localStorage.getItem('rushtify_room_' + upperCode);
            const now = Date.now();
            let room = localRaw ? JSON.parse(localRaw) : {
              code: upperCode,
              host_name: 'Host DJ',
              created_at: now,
              members: [],
              current_track: player.currentTrack || null,
              is_playing: !player.audio.paused,
              current_time: player.audio.currentTime || 0,
              server_timestamp: now,
              queue: []
            };
            const memberId = 'm_' + Math.random().toString(36).substring(2, 8);
            const newMember = {
              id: memberId,
              name: name || 'Teman',
              role: role || 'speaker',
              device: device || 'Mobile',
              joined_at: now,
              last_seen: now
            };
            room.members.push(newMember);
            room.server_timestamp = now;
            localStorage.setItem('rushtify_room_' + upperCode, JSON.stringify(room));
            data = { status: 'ok', room_code: upperCode, member_id: memberId, role: role, room: room };
          }

          this.roomCode = data.room_code || upperCode;
          this.memberId = data.member_id;
          this.role = data.role || role;
          this.isHost = false;
          this.startPolling();
          this.updateUI(data.room);
          showToast(`Bergabung ke Room ${this.roomCode}! Peran: ${this.getRoleLabel(this.role)}`);
          if (this.role === 'screen') {
            toggleLyrics(true);
            player.setVolume(0);
          }
        } catch (err) {
          showToast(`Error: ${err.message}`);
        }
      }

      async changeRole(newRole) {

        if (!this.roomCode || !this.memberId) return;

        try {

          await fetch(`/api/party/role?code=${encodeURIComponent(this.roomCode)}&member=${encodeURIComponent(this.memberId)}&target=${encodeURIComponent(this.memberId)}&role=${encodeURIComponent(newRole)}`);

          this.role = newRole;

          this.updateUI();

          showToast(`Peran diubah: ${this.getRoleLabel(newRole)}`);

          if (newRole === 'screen') {

            toggleLyrics(true);

            player.setVolume(0);

          } else {

            player.setVolume(player.lastVolume || 0.85);

          }

        } catch (e) {}

      }

      async broadcastPlayback(track, isPlaying, timeSec) {

        if (!this.roomCode || (!this.isHost && this.role !== 'co_dj')) return;

        try {

          const params = new URLSearchParams({

            code: this.roomCode,

            member: this.memberId,

            playing: isPlaying ? 'true' : 'false',

            time: (timeSec || 0).toFixed(3),

            trackId: track?.id || '',

            title: track?.title || '',

            artist: track?.artist || '',

            thumb: track?.thumbnail || '',

          });

          await fetch(`/api/party/sync?${params.toString()}`);

        } catch (e) {}

      }

      async addToRoomQueue(track) {

        if (!this.roomCode) return;

        try {

          const params = new URLSearchParams({

            code: this.roomCode,

            member: this.memberId,

            id: track.id || '',

            title: track.title || '',

            artist: track.artist || '',

            thumb: track.thumbnail || '',

            dur: track.duration || 0,

          });

          await fetch(`/api/party/queue?${params.toString()}`);

          showToast(`Ditambahkan ke antrean Room Party!`);

        } catch (e) {}

      }

      startPolling() {

        this.stopPolling();

        const scheduleNext = () => {

          this.pollTimer = setTimeout(async () => {

            await this.poll();

            if (this.roomCode) scheduleNext();

          }, 1800);

        };

        this.poll();

        scheduleNext();

      }

      stopPolling() {

        if (this.pollTimer) {

          clearTimeout(this.pollTimer);

          this.pollTimer = null;

        }

        if (this.hostBroadcastTimer) {

          clearInterval(this.hostBroadcastTimer);

          this.hostBroadcastTimer = null;

        }

      }

      async poll() {
        if (!this.roomCode || this.isPolling) return;
        this.isPolling = true;
        try {
          let room = null;
          try {
            const res = await fetch(`/api/party/poll?code=${encodeURIComponent(this.roomCode)}&member=${encodeURIComponent(this.memberId)}`);
            if (res.ok) {
              const data = await res.json();
              if (data.room) room = data.room;
            }
          } catch (e) {}

          if (!room) {
            const raw = localStorage.getItem('rushtify_room_' + this.roomCode);
            if (raw) room = JSON.parse(raw);
          }

          if (room) {
            this.handleRoomUpdate(room);
          }
        } catch (e) {
        } finally {
          this.isPolling = false;
        }
      }

      handleRoomUpdate(room) {

        const clientNow = Date.now();

        if (room.server_timestamp) {

          this.serverClockOffsetMs = room.server_timestamp - clientNow;

        }

        this.updateUI(room);

        // Tamu mengikuti playback room

        if (!this.isHost) {

          const serverTrack = room.current_track;

          if (serverTrack && serverTrack.id) {

            if (!player.currentTrack || player.currentTrack.id !== serverTrack.id) {

              player.playTrack(serverTrack, false);

            }

          }

          const expectedTime = Math.max(0, (room.current_time || 0) + (room.is_playing ? ((clientNow + this.serverClockOffsetMs - room.server_timestamp) / 1000) : 0));

          if (this.role === 'screen') {

            // Role Layar Lirik: sinkronkan teks lirik tanpa beban audio

            if (!player.audio.paused) player.audio.pause();

            if (!lyricsOverlay.classList.contains('visible') && !lyricsOverlay.classList.contains('open')) {

              toggleLyrics(true);

            }

            if (window.lyricsEngine) {

              window.lyricsEngine.update(expectedTime * 1000, false);

            }

            return;

          }

          if (this.role === 'speaker' || this.role === 'listener') {

            if (room.is_playing && player.audio.paused) {

              player.audio.play().catch(() => {});

            } else if (!room.is_playing && !player.audio.paused) {

              player.audio.pause();

            }

            // ADAPTIVE PHASE-LOCKED SYNC (BEBAS BUFFER DROP & BEBAS LAG)

            const actualTime = player.audio.currentTime || 0;

            const diff = actualTime - expectedTime; // positif: tamu duluan, negatif: tamu tertinggal

            const absDrift = Math.abs(diff);

            const nowMs = Date.now();

            if (absDrift > 3.5 && (nowMs - this.lastHardSeekTime > 4000) && expectedTime > 0) {

              // Hard seek HANYA jika lompat lagu jauh (> 3.5 detik)

              this.lastHardSeekTime = nowMs;

              player.audio.currentTime = expectedTime;

              player.audio.playbackRate = 1.0;

            } else if (absDrift > 0.35) {

              // Halus: sesuaikan pitch clock rate 4% tanpa me-reload buffer audio!

              if (diff < 0) {

                player.audio.playbackRate = 1.04; // Percepat halus

              } else {

                player.audio.playbackRate = 0.96; // Perlambat halus

              }

            } else {

              player.audio.playbackRate = 1.0; // Pas

            }

          }

        }

      }

      leaveRoom() {

        this.stopPolling();

        this.roomCode = null;

        this.memberId = null;

        this.isHost = false;

        this.role = 'speaker';

        this.updateUI(null);

        showToast('Telah keluar dari Room Party');

      }

      updateUI(room) {

        const notConn = document.getElementById('partyNotConnectedState');

        const conn = document.getElementById('partyConnectedState');

        const codeEl = document.getElementById('partyRoomCodeDisplay');

        const roleBadge = document.getElementById('partyMyRoleBadge');

        const syncStatus = document.getElementById('partySyncStatus');

        const membersCount = document.getElementById('partyMembersCount');

        const membersList = document.getElementById('partyMembersList');

        if (!this.roomCode) {

          if (notConn) notConn.style.display = 'block';

          if (conn) conn.style.display = 'none';

          return;

        }

        if (notConn) notConn.style.display = 'none';

        if (conn) conn.style.display = 'block';

        if (codeEl) codeEl.textContent = this.roomCode;

        if (roleBadge) roleBadge.textContent = this.getRoleLabel(this.role);

        const lanDisp = document.getElementById('partyLanIpDisplay');

        if (lanDisp && this.lanUrl) lanDisp.textContent = this.lanUrl;

        const qrBox = document.getElementById('partyQrCodeBox');

        if (qrBox && this.roomCode) {

          const joinUrl = `${this.lanUrl || window.location.origin}/?party=${this.roomCode}`;

          qrBox.innerHTML = `<img src="https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=${encodeURIComponent(joinUrl)}&margin=1" width="140" height="140" alt="QR" style="display: block; border-radius: 8px;">`;

        }

        const driftMs = Math.abs(this.serverClockOffsetMs);

        if (syncStatus) {

          syncStatus.innerHTML = `<span style="color: #38de78;">●</span> Sinkron (Drift ~${driftMs}ms)`;

        }

        if (room && room.members) {

          if (membersCount) membersCount.textContent = room.members.length;

          if (membersList) {

            membersList.innerHTML = room.members.map(m => `

              <div class="party-member-row" style="display: flex; justify-content: space-between; align-items: center; padding: 6px 8px; border-bottom: 1px solid rgba(255,255,255,0.04); font-size: 12px;">

                <div style="display: flex; align-items: center; gap: 8px;">

                  <span style="display:inline-flex; align-items:center;">${m.role === 'host' ? icons.mic : m.role === 'speaker' ? icons.volume : m.role === 'screen' ? icons.tv : m.role === 'co_dj' ? icons.sliders : icons.headphones}</span>

                  <div>

                    <span style="font-weight: 600;">${m.name}</span>

                    ${m.id === this.memberId ? ' <span style="font-size: 10px; color: var(--text-muted);">(Anda)</span>' : ''}

                    <div style="font-size: 10px; color: var(--text-muted);">${m.device || 'Perangkat'}</div>

                  </div>

                </div>

                <span class="charts-chip active" style="font-size: 10px; padding: 2px 8px; border-radius: 999px;">${this.getRoleLabel(m.role)}</span>

              </div>

            `).join('');

          }

        }

      }

    }

    window.partyController = new PartyController();

    // Event Listeners for Party Modal & Tabs

    const btnOpenParty = document.getElementById('btnOpenParty');

    if (btnOpenParty) {

      btnOpenParty.addEventListener('click', () => {

        document.getElementById('modalParty').classList.add('show');

        document.getElementById('modalBackdrop').classList.add('show');

      });

    }

    const partyTabs = document.querySelectorAll('.party-tab');

    partyTabs.forEach(tab => {

      tab.addEventListener('click', () => {

        partyTabs.forEach(t => t.classList.remove('active'));

        tab.classList.add('active');

        const target = tab.dataset.partyTab;

        document.getElementById('partyViewStatus').style.display = target === 'status' ? 'block' : 'none';

        document.getElementById('partyViewCreate').style.display = target === 'create' ? 'block' : 'none';

        document.getElementById('partyViewJoin').style.display = target === 'join' ? 'block' : 'none';

      });

    });

    const btnGoToCreate = document.getElementById('btnGoToCreate');

    if (btnGoToCreate) {

      btnGoToCreate.addEventListener('click', () => {

        const t = document.getElementById('tabPartyCreate');

        if (t) t.click();

      });

    }

    const btnGoToJoin = document.getElementById('btnGoToJoin');

    if (btnGoToJoin) {

      btnGoToJoin.addEventListener('click', () => {

        const t = document.getElementById('tabPartyJoin');

        if (t) t.click();

      });

    }

    let selectedPartyJoinRole = 'speaker';

    document.querySelectorAll('.party-role-card').forEach(card => {

      card.addEventListener('click', () => {

        document.querySelectorAll('.party-role-card').forEach(c => c.classList.remove('active'));

        card.classList.add('active');

        selectedPartyJoinRole = card.dataset.role || 'speaker';

      });

    });

    const btnActionCreateRoom = document.getElementById('btnActionCreateRoom');

    if (btnActionCreateRoom) {

      btnActionCreateRoom.addEventListener('click', async () => {

        const hostName = document.getElementById('inputHostName')?.value.trim() || 'Host DJ';

        const deviceType = document.getElementById('selectHostDevice')?.value || 'PC Desktop';

        await window.partyController.createRoom(hostName, deviceType);

        const t = document.getElementById('tabPartyStatus');

        if (t) t.click();

      });

    }

    const btnActionJoinRoom = document.getElementById('btnActionJoinRoom');

    if (btnActionJoinRoom) {

      btnActionJoinRoom.addEventListener('click', async () => {

        const code = document.getElementById('inputJoinCode')?.value.trim();

        const name = document.getElementById('inputJoinName')?.value.trim() || 'Teman';

        if (!code) {

          showToast('Masukkan kode room party!');

          return;

        }

        await window.partyController.joinRoom(code, name, selectedPartyJoinRole, 'Desktop');

        const t = document.getElementById('tabPartyStatus');

        if (t) t.click();

      });

    }

    const btnRoleSpeaker = document.getElementById('btnRoleSpeaker');

    if (btnRoleSpeaker) {

      btnRoleSpeaker.addEventListener('click', () => window.partyController.changeRole('speaker'));

    }

    const btnRoleScreen = document.getElementById('btnRoleScreen');

    if (btnRoleScreen) {

      btnRoleScreen.addEventListener('click', () => window.partyController.changeRole('screen'));

    }

    const btnRoleCoDj = document.getElementById('btnRoleCoDj');

    if (btnRoleCoDj) {

      btnRoleCoDj.addEventListener('click', () => window.partyController.changeRole('co_dj'));

    }

    const btnLeaveParty = document.getElementById('btnLeaveParty');

    if (btnLeaveParty) {

      btnLeaveParty.addEventListener('click', () => window.partyController.leaveRoom());

    }

    const btnCopyPartyCode = document.getElementById('btnCopyPartyCode');

    if (btnCopyPartyCode) {

      btnCopyPartyCode.addEventListener('click', () => {

        if (window.partyController?.roomCode) {

          navigator.clipboard?.writeText(window.partyController.roomCode);

          showToast(`Kode room ${window.partyController.roomCode} disalin!`);

        }

      });

    }

    const btnTogglePartyQr = document.getElementById('btnTogglePartyQr');

    if (btnTogglePartyQr) {

      btnTogglePartyQr.addEventListener('click', () => {

        const wrap = document.getElementById('partyQrWrap');

        if (wrap) {

          const isClosed = wrap.style.display === 'none';

          wrap.style.display = isClosed ? 'flex' : 'none';

          btnTogglePartyQr.textContent = isClosed ? 'Tutup QR' : 'Scan QR';

        }

      });

    }

    // Auto-join via URL query parameter (?party=CODE)

    const urlParams = new URLSearchParams(window.location.search);

    const partyParam = urlParams.get('party');

    if (partyParam) {

      document.getElementById('modalParty').classList.add('show');

      document.getElementById('modalBackdrop').classList.add('show');

      document.getElementById('tabPartyJoin').click();

      const inJoin = document.getElementById('inputJoinCode');

      if (inJoin) inJoin.value = partyParam.toUpperCase();

    }

    
    // -------------------------------------------------------------
    // RUSHTIFY INSTRUMENT STUDIO (PLAY WITH ALAT MUSIK) WIRING
    // -------------------------------------------------------------
    const studioState = {
      initialized: false,
      activeInstrument: 'piano',
      activeChord: 'C',
      pianoKeysRendered: false,
      guitarRendered: false,
      ukuleleRendered: false
    };

    const instrumentStudio = new InstrumentStudio({
      onScoreUpdate: ({ score, streak }) => {
        const scoreEl = document.getElementById('studioScoreDisplay');
        const streakEl = document.getElementById('studioStreakDisplay');
        if (scoreEl) scoreEl.textContent = `Skor: ${score.toLocaleString()}`;
        if (streakEl) streakEl.textContent = `${streak}x 🔥`;
      }
    });
    window.instrumentStudio = instrumentStudio;

    const modalInstrumentStudio = document.getElementById('modalInstrumentStudio');
    const btnOpenPlayAlatMusik = document.getElementById('btnOpenPlayAlatMusik');

    window.updateStudioTrackBadge = function(track) {
      const badge = document.getElementById('studioSongBadge');
      if (!badge) return;
      if (track && track.title) {
        badge.textContent = `${track.title} • ${track.artist || 'Artis'}`;
      } else {
        badge.textContent = 'Mode Jam Bebas';
      }
    };

    window.updateStudioBeat = function(curSec) {
      if (!modalInstrumentStudio || !modalInstrumentStudio.classList.contains('show')) return;
      const bpm = (lyricsEngine && lyricsEngine.chordsData && lyricsEngine.chordsData.tempo) || 85;
      const secPerBeat = 60 / bpm;
      const beatNum = (Math.floor(curSec / secPerBeat) % 4) + 1;
      document.querySelectorAll('#studioBeatDots .beat-dot').forEach(dot => {
        dot.classList.toggle('active', parseInt(dot.dataset.beat, 10) === beatNum);
      });
      // Flash drum pads rhythm guide
      if (studioState.activeInstrument === 'drum') {
        const padKick = document.getElementById('padKick');
        const padSnare = document.getElementById('padSnare');
        if (beatNum === 1 || beatNum === 3) {
          if (padKick) {
            padKick.classList.add('pad-target-beat');
            setTimeout(() => padKick.classList.remove('pad-target-beat'), 140);
          }
        } else if (beatNum === 2 || beatNum === 4) {
          if (padSnare) {
            padSnare.classList.add('pad-target-beat');
            setTimeout(() => padSnare.classList.remove('pad-target-beat'), 140);
          }
        }
      }

      // Mode Play Sesuai Lagu: Sync real-time instruments (Piano, Guitar, Ukulele, Bass, Drums)
      if (window.instrumentStudio && window.instrumentStudio.isAutoPlayActive) {
        window.instrumentStudio.syncSongBeat(beatNum, studioState.activeChord, curSec, bpm);
      }
    };

    window.triggerVisualPianoKey = function(note) {
      if (!note) return;
      const keyEl = document.querySelector(`.piano-key[data-note="${note}"]`);
      if (keyEl) {
        keyEl.classList.add('active-press');
        setTimeout(() => keyEl.classList.remove('active-press'), 240);
      }
    };

    window.triggerVisualDrumPad = function(padType) {
      if (!padType) return;
      const padEl = document.querySelector(`.drum-pad-btn[data-pad="${padType}"]`) || document.getElementById(`pad${padType.charAt(0).toUpperCase() + padType.slice(1)}`);
      if (padEl) {
        padEl.classList.add('pad-target-beat');
        setTimeout(() => padEl.classList.remove('pad-target-beat'), 160);
      }
    };

    window.updateStudioActiveChord = function(chordName) {
      if (!chordName) return;
      studioState.activeChord = chordName;
      if (window.instrumentStudio) {
        window.instrumentStudio.setActiveChord(chordName);
      }
      const chordBadge = document.getElementById('studioActiveChordBadge');
      const notesBadge = document.getElementById('studioChordNotesBadge');
      if (chordBadge) chordBadge.textContent = `AKOR: ${chordName}`;
      
      const chordNotes = window.instrumentStudio ? window.instrumentStudio.getActiveChordNotes() : ['C4', 'E4', 'G4'];
      if (notesBadge) notesBadge.textContent = `Nada: ${chordNotes.join(' - ')}`;

      // Highlight targets on Piano
      highlightPianoTargets(chordNotes);

      // Highlight target chips on Guitar & Ukulele
      updateQuickChordChips(chordName);

      // Perbarui posisi jari pada fretboard jika studio sudah pernah dibuka
      if (studioState.guitarRendered && typeof updateGuitarFretboard === 'function') {
        updateGuitarFretboard(chordName);
      }
      if (studioState.ukuleleRendered && typeof updateUkuleleFretboard === 'function') {
        updateUkuleleFretboard(chordName);
      }
    };

    function highlightPianoTargets(chordNotes) {
      document.querySelectorAll('.piano-key').forEach(k => k.classList.remove('tutorial-target'));
      chordNotes.forEach(n => {
        const keyEl = document.querySelector(`.piano-key[data-note="${n}"]`);
        if (keyEl) keyEl.classList.add('tutorial-target');
      });
    }

    function updateQuickChordChips(chordName) {
      document.querySelectorAll('.quick-chord-chip').forEach(chip => {
        if (chip.dataset.chord === chordName) {
          chip.classList.add('active');
        } else {
          chip.classList.remove('active');
        }
      });
      const btnStrumGuitarText = document.getElementById('btnStrumGuitarText');
      if (btnStrumGuitarText) btnStrumGuitarText.textContent = `Genjreng Akor ${chordName} (Spasi)`;
      const btnStrumUkuleleText = document.getElementById('btnStrumUkuleleText');
      if (btnStrumUkuleleText) btnStrumUkuleleText.textContent = `Genjreng Ukulele ${chordName} (Spasi)`;
    }

    function renderStudioPianoKeys() {
      const container = document.getElementById('pianoKeyboardContainer');
      if (!container || studioState.pianoKeysRendered) return;

      const whiteKeys = [
        { note: 'C4', key: 'A' }, { note: 'D4', key: 'S' }, { note: 'E4', key: 'D' },
        { note: 'F4', key: 'F' }, { note: 'G4', key: 'G' }, { note: 'A4', key: 'H' },
        { note: 'B4', key: 'J' }, { note: 'C5', key: 'K' }, { note: 'D5', key: 'L' },
        { note: 'E5', key: ';' }, { note: 'F5', key: "'" }, { note: 'G5', key: 'Z' },
        { note: 'A5', key: 'X' }, { note: 'B5', key: 'C' }, { note: 'C6', key: 'V' }
      ];

      const blackKeys = [
        { note: 'C#4', key: 'W', afterWhite: 0 },
        { note: 'D#4', key: 'E', afterWhite: 1 },
        { note: 'F#4', key: 'T', afterWhite: 3 },
        { note: 'G#4', key: 'Y', afterWhite: 4 },
        { note: 'A#4', key: 'U', afterWhite: 5 },
        { note: 'C#5', key: 'O', afterWhite: 7 },
        { note: 'D#5', key: 'P', afterWhite: 8 },
        { note: 'F#5', key: '[', afterWhite: 10 },
        { note: 'G#5', key: ']', afterWhite: 11 },
        { note: 'A#5', key: '\\', afterWhite: 12 }
      ];

      container.innerHTML = '';

      whiteKeys.forEach((wk, idx) => {
        const wEl = document.createElement('div');
        wEl.className = 'piano-key white';
        wEl.dataset.note = wk.note;
        wEl.dataset.key = wk.key;
        wEl.innerHTML = `
          <span class="key-name-label">${wk.note}</span>
          <span class="key-shortcut-label">${wk.key}</span>
        `;
        const onDown = (e) => {
          e.preventDefault();
          triggerPianoKey(wk.note, wEl);
        };
        wEl.addEventListener('mousedown', onDown);
        wEl.addEventListener('touchstart', onDown, { passive: false });
        container.appendChild(wEl);

        const bk = blackKeys.find(b => b.afterWhite === idx);
        if (bk) {
          const bEl = document.createElement('div');
          bEl.className = 'piano-key black';
          bEl.dataset.note = bk.note;
          bEl.dataset.key = bk.key;
          bEl.innerHTML = `
            <span class="key-name-label">${bk.note}</span>
            <span class="key-shortcut-label">${bk.key}</span>
          `;
          const onBDown = (e) => {
            e.preventDefault();
            triggerPianoKey(bk.note, bEl);
          };
          bEl.addEventListener('mousedown', onBDown);
          bEl.addEventListener('touchstart', onBDown, { passive: false });
          container.appendChild(bEl);
        }
      });

      studioState.pianoKeysRendered = true;
      highlightPianoTargets(window.instrumentStudio.getActiveChordNotes());
    }

    function triggerPianoKey(note, keyEl) {
      if (window.instrumentStudio) {
        window.instrumentStudio.playPianoNote(note);
      }
      if (keyEl) {
        keyEl.classList.add('active-press');
        setTimeout(() => keyEl.classList.remove('active-press'), 120);
      }
    }

    function renderStudioGuitar() {
      const chipContainer = document.getElementById('guitarQuickChords');
      const fretContainer = document.getElementById('guitarStringsContainer');
      if (!chipContainer || !fretContainer || studioState.guitarRendered) return;

      const chords = ['C', 'D', 'Dm', 'E', 'Em', 'F', 'G', 'A', 'Am', 'B', 'Bm', 'C#m', 'F#m'];
      if (studioState.activeChord && !chords.includes(studioState.activeChord)) {
        chords.unshift(studioState.activeChord);
      }
      chipContainer.innerHTML = '';
      chords.forEach(ch => {
        const chip = document.createElement('button');
        chip.className = `quick-chord-chip ${ch === studioState.activeChord ? 'active' : ''}`;
        chip.dataset.chord = ch;
        chip.textContent = ch;
        chip.addEventListener('click', () => {
          updateStudioActiveChord(ch);
          if (window.instrumentStudio) window.instrumentStudio.strumGuitarChord(ch);
        });
        chipContainer.appendChild(chip);
      });

      fretContainer.innerHTML = '';
      const strings = [
        { name: 'e', note: 'E4', f: 329.63 },
        { name: 'B', note: 'B3', f: 246.94 },
        { name: 'G', note: 'G3', f: 196.00 },
        { name: 'D', note: 'D3', f: 146.83 },
        { name: 'A', note: 'A2', f: 110.00 },
        { name: 'E', note: 'E2', f: 82.41 }
      ];

      // Header angka fret. Fret 0 adalah nut / senar terbuka.
      const header = document.createElement('div');
      header.className = 'instrument-string-row fretboard-header';
      header.innerHTML = `
        <span class="string-name-tag" aria-hidden="true"></span>
        <div class="string-wire-visual fretboard-fret-numbers">
          ${Array.from({ length: 7 }, (_, f) => `<span class="fret-cell">${f}</span>`).join('')}
        </div>
        <span class="string-fret-number" aria-hidden="true">Posisi</span>
      `;
      fretContainer.appendChild(header);

      strings.forEach((str, sIdx) => {
        const row = document.createElement('div');
        row.className = 'instrument-string-row';
        row.dataset.stringIndex = sIdx;
        row.title = `Senar ${str.name} — klik untuk memetik`;
        row.innerHTML = `
          <span class="string-name-tag">${str.name}</span>
          <div class="string-wire-visual" id="guitarWire_${sIdx}">
            ${Array.from({ length: 7 }, (_, f) => `<span class="fret-cell" data-fret="${f}"></span>`).join('')}
          </div>
          <span class="string-fret-number" id="guitarFretNum_${sIdx}">Fret 0</span>
        `;
        row.addEventListener('click', () => {
          if (window.instrumentStudio) {
            window.instrumentStudio.playStringPluck(str.f, 1.8, false);
            window.instrumentStudio.awardPlayScore('guitar');
          }
          const wire = document.getElementById(`guitarWire_${sIdx}`);
          if (wire) {
            wire.classList.add('plucked');
            setTimeout(() => wire.classList.remove('plucked'), 200);
          }
        });
        fretContainer.appendChild(row);
      });

      updateGuitarFretboard(studioState.activeChord || 'C');

      const btnStrum = document.getElementById('btnStrumGuitar');
      if (btnStrum) {
        btnStrum.addEventListener('click', () => {
          if (window.instrumentStudio) {
            window.instrumentStudio.strumGuitarChord(studioState.activeChord);
            document.querySelectorAll('#guitarStringsContainer .string-wire-visual').forEach((w, i) => {
              setTimeout(() => {
                w.classList.add('plucked');
                setTimeout(() => w.classList.remove('plucked'), 200);
              }, i * 24);
            });
          }
        });
      }

      studioState.guitarRendered = true;
    }

    function applyFretboardShape(containerId, chordName, instrument) {
      const container = document.getElementById(containerId);
      if (!container || !window.instrumentStudio) return;
      const shape = window.instrumentStudio.getChordFretShape(chordName || 'C', instrument);
      if (!Array.isArray(shape)) return;

      container.querySelectorAll('.instrument-string-row[data-string-index]').forEach(row => {
        const stringIndex = Number(row.dataset.stringIndex);
        const targetFret = Number(shape[stringIndex]);
        row.querySelectorAll('.fret-cell').forEach(cell => {
          const fret = Number(cell.dataset.fret);
          cell.classList.remove('fretted', 'open-string', 'muted-string', 'barre-fret');
          if (!Number.isFinite(targetFret)) return;
          if (targetFret < 0 && fret === 0) {
            cell.classList.add('muted-string');
            cell.dataset.mark = '×';
          } else if (targetFret === 0 && fret === 0) {
            cell.classList.add('open-string');
            cell.dataset.mark = '○';
          } else if (targetFret === fret) {
            cell.classList.add('fretted');
            cell.dataset.mark = String(fret);
          } else {
            delete cell.dataset.mark;
          }
        });
        const label = row.querySelector('.string-fret-number');
        if (label) {
          if (targetFret < 0) label.textContent = 'Mute';
          else if (targetFret === 0) label.textContent = 'Buka';
          else label.textContent = `Fret ${targetFret}`;
        }
      });
    }

    function updateGuitarFretboard(chordName) {
      applyFretboardShape('guitarStringsContainer', chordName, 'guitar');
    }

    function updateUkuleleFretboard(chordName) {
      applyFretboardShape('ukuleleStringsContainer', chordName, 'ukulele');
    }

    function renderStudioUkulele() {
      const chipContainer = document.getElementById('ukuleleQuickChords');
      const fretContainer = document.getElementById('ukuleleStringsContainer');
      if (!chipContainer || !fretContainer || studioState.ukuleleRendered) return;

      const chords = ['C', 'D', 'Dm', 'E', 'Em', 'F', 'G', 'A', 'Am', 'B', 'Bm', 'C#m', 'F#m'];
      if (studioState.activeChord && !chords.includes(studioState.activeChord)) {
        chords.unshift(studioState.activeChord);
      }
      chipContainer.innerHTML = '';
      chords.forEach(ch => {
        const chip = document.createElement('button');
        chip.className = `quick-chord-chip ${ch === studioState.activeChord ? 'active' : ''}`;
        chip.dataset.chord = ch;
        chip.textContent = ch;
        chip.addEventListener('click', () => {
          updateStudioActiveChord(ch);
          if (window.instrumentStudio) window.instrumentStudio.strumUkuleleChord(ch);
        });
        chipContainer.appendChild(chip);
      });

      fretContainer.innerHTML = '';
      const strings = [
        { name: 'A', note: 'A4', f: 440.00 },
        { name: 'E', note: 'E4', f: 329.63 },
        { name: 'C', note: 'C4', f: 261.63 },
        { name: 'G', note: 'G4', f: 392.00 }
      ];

      const header = document.createElement('div');
      header.className = 'instrument-string-row fretboard-header';
      header.innerHTML = `
        <span class="string-name-tag" aria-hidden="true"></span>
        <div class="string-wire-visual fretboard-fret-numbers">
          ${Array.from({ length: 7 }, (_, f) => `<span class="fret-cell">${f}</span>`).join('')}
        </div>
        <span class="string-fret-number" aria-hidden="true">Posisi</span>
      `;
      fretContainer.appendChild(header);

      strings.forEach((str, sIdx) => {
        const row = document.createElement('div');
        row.className = 'instrument-string-row';
        row.dataset.stringIndex = sIdx;
        row.title = `Senar ${str.name} — klik untuk memetik`;
        row.innerHTML = `
          <span class="string-name-tag" style="color: #38bdf8;">${str.name}</span>
          <div class="string-wire-visual" id="ukuleleWire_${sIdx}">
            ${Array.from({ length: 7 }, (_, f) => `<span class="fret-cell" data-fret="${f}"></span>`).join('')}
          </div>
          <span class="string-fret-number" id="ukuleleFretNum_${sIdx}">Fret 0</span>
        `;
        row.addEventListener('click', () => {
          if (window.instrumentStudio) {
            window.instrumentStudio.playStringPluck(str.f, 1.6, true);
            window.instrumentStudio.awardPlayScore('ukulele');
          }
          const wire = document.getElementById(`ukuleleWire_${sIdx}`);
          if (wire) {
            wire.classList.add('plucked');
            setTimeout(() => wire.classList.remove('plucked'), 200);
          }
        });
        fretContainer.appendChild(row);
      });

      updateUkuleleFretboard(studioState.activeChord || 'C');

      const btnStrum = document.getElementById('btnStrumUkulele');
      if (btnStrum) {
        btnStrum.addEventListener('click', () => {
          if (window.instrumentStudio) {
            window.instrumentStudio.strumUkuleleChord(studioState.activeChord);
            document.querySelectorAll('#ukuleleStringsContainer .string-wire-visual').forEach((w, i) => {
              setTimeout(() => {
                w.classList.add('plucked');
                setTimeout(() => w.classList.remove('plucked'), 200);
              }, i * 22);
            });
          }
        });
      }

      studioState.ukuleleRendered = true;
    }

    function wireStudioDrumPads() {
      const pads = ['kick', 'snare', 'hihat', 'openhat', 'crash', 'tom1', 'tom2', 'clap'];
      pads.forEach(p => {
        const btn = document.querySelector(`.drum-pad-btn[data-pad="${p}"]`);
        if (btn) {
          const trigger = (e) => {
            if (e) e.preventDefault();
            if (window.instrumentStudio) window.instrumentStudio.playDrum(p);
            btn.classList.add('pad-pressed');
            setTimeout(() => btn.classList.remove('pad-pressed'), 120);
          };
          btn.addEventListener('mousedown', trigger);
          btn.addEventListener('touchstart', trigger, { passive: false });
        }
      });
    }

    function switchStudioInstrument(inst) {
      studioState.activeInstrument = inst;
      if (window.instrumentStudio) window.instrumentStudio.setInstrument(inst);

      document.querySelectorAll('.studio-tab').forEach(t => {
        t.classList.toggle('active', t.dataset.inst === inst);
      });

      const paneMap = {
        piano: 'studioPanePiano',
        guitar: 'studioPaneGuitar',
        ukulele: 'studioPaneUkulele',
        drum: 'studioPaneDrum'
      };

      Object.entries(paneMap).forEach(([k, paneId]) => {
        const el = document.getElementById(paneId);
        if (el) {
          el.style.display = (k === inst) ? 'block' : 'none';
          el.classList.toggle('active', k === inst);
        }
      });

      const tutorialText = document.getElementById('studioTutorialText');
      if (tutorialText) {
        switch (inst) {
          case 'piano':
            tutorialText.textContent = 'Tutorial Piano: Tekan tuts yang menyala kuning/emas sesuai akor aktif atau gunakan keyboard (A, S, D, F, G, H, J, K, L, ;...)';
            renderStudioPianoKeys();
            break;
          case 'guitar':
            tutorialText.textContent = 'Tutorial Gitar: Klik tombol "Genjreng Akor" (atau tekan Spasi) / klik senar gitar untuk memainkan irama musik!';
            renderStudioGuitar();
            break;
          case 'ukulele':
            tutorialText.textContent = 'Tutorial Ukulele: Klik tombol "Genjreng Ukulele" (atau Spasi) / petik 4 senar nilon ukulele!';
            renderStudioUkulele();
            break;
          case 'drum':
            tutorialText.textContent = 'Tutorial Drum Kit: Mainkan Kick pada Beat 1 & 3 (Spasi) dan Snare pada Beat 2 & 4 (Tombol S) untuk menjaga ketukan lagu!';
            break;
        }
      }
    }

    // Instrument Studio Tab Clicks
    document.querySelectorAll('.studio-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        switchStudioInstrument(tab.dataset.inst);
      });
    });

    // Volume Slider
    const sliderStudioVolume = document.getElementById('sliderStudioVolume');
    if (sliderStudioVolume) {
      sliderStudioVolume.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value) / 100;
        if (window.instrumentStudio && window.instrumentStudio.masterGain && window.instrumentStudio.audioCtx) {
          window.instrumentStudio.masterGain.gain.setValueAtTime(val * 0.85, window.instrumentStudio.audioCtx.currentTime);
        }
      });
    }

    // Mute/Attenuate Vocals Button
    const btnStudioMuteVocals = document.getElementById('btnStudioMuteVocals');
    let isStudioVocalsMuted = false;
    if (btnStudioMuteVocals) {
      btnStudioMuteVocals.addEventListener('click', () => {
        isStudioVocalsMuted = !isStudioVocalsMuted;
        const txt = document.getElementById('btnStudioMuteVocalsText');
        if (isStudioVocalsMuted) {
          btnStudioMuteVocals.classList.add('highlight');
          if (txt) txt.textContent = 'Vokal Diredam (AI)';
          showToast('Vokal penyanyi diredam agar instrumen Anda lebih dominan terdengar!');
          if (typeof player !== 'undefined' && player && typeof player.setVocalGain === 'function') {
            player.setVocalGain(0.15);
          }
        } else {
          btnStudioMuteVocals.classList.remove('highlight');
          if (txt) txt.textContent = 'Redam Vokal Lagu';
          showToast('Vokal penyanyi dikembalikan ke normal.');
          if (typeof player !== 'undefined' && player && typeof player.setVocalGain === 'function') {
            player.setVocalGain(1.0);
          }
        }
      });
    }

    // Physical Keyboard Playing in Studio
    window.addEventListener('keydown', (e) => {
      if (!modalInstrumentStudio || !modalInstrumentStudio.classList.contains('show')) return;
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

      const key = e.key.toUpperCase();

      if (studioState.activeInstrument === 'piano') {
        const keyEl = document.querySelector(`.piano-key[data-key="${key}"]`);
        if (keyEl) {
          e.preventDefault();
          triggerPianoKey(keyEl.dataset.note, keyEl);
        }
      } else if (studioState.activeInstrument === 'guitar') {
        if (e.code === 'Space' || e.key === ' ') {
          e.preventDefault();
          const btn = document.getElementById('btnStrumGuitar');
          if (btn) btn.click();
        }
      } else if (studioState.activeInstrument === 'ukulele') {
        if (e.code === 'Space' || e.key === ' ') {
          e.preventDefault();
          const btn = document.getElementById('btnStrumUkulele');
          if (btn) btn.click();
        }
      } else if (studioState.activeInstrument === 'drum') {
        const drumKeyMap = {
          ' ': 'kick',
          'S': 'snare',
          'H': 'hihat',
          'O': 'openhat',
          'C': 'crash',
          'T': 'tom1',
          'Y': 'tom2',
          'X': 'clap'
        };
        const padType = drumKeyMap[key] || (e.code === 'Space' ? 'kick' : null);
        if (padType) {
          e.preventDefault();
          const btn = document.querySelector(`.drum-pad-btn[data-pad="${padType}"]`);
          if (btn) {
            btn.classList.add('pad-pressed');
            if (window.instrumentStudio) window.instrumentStudio.playDrum(padType);
            setTimeout(() => btn.classList.remove('pad-pressed'), 120);
          }
        }
      }
    });

    // Open Modal Event
    window.openInstrumentStudio = function() {
      if (window.instrumentStudio) {
        window.instrumentStudio.ensureAudioContext();
      }
      if (modalInstrumentStudio) modalInstrumentStudio.classList.add('show');
      const mb = document.getElementById('modalBackdrop');
      if (mb) mb.classList.add('show');
      renderStudioPianoKeys();
      renderStudioGuitar();
      renderStudioUkulele();
      wireStudioDrumPads();
      if (typeof player !== 'undefined' && player && player.currentTrack) {
        window.updateStudioTrackBadge(player.currentTrack);
      }
      const currentChord = (lyricsEngine && lyricsEngine.lastActiveChord) || studioState.activeChord || 'C';
      window.updateStudioActiveChord(currentChord);
    };

    if (btnOpenPlayAlatMusik) {
      btnOpenPlayAlatMusik.addEventListener('click', window.openInstrumentStudio);
    }

    
    // -------------------------------------------------------------
    // SYNC HERO SEARCH INPUT (VIEW-SEARCH) WITH GLOBAL SEARCH
    // -------------------------------------------------------------
    const viewSearchHeroInput = document.getElementById('viewSearchHeroInput');
    const btnClearViewSearchHero = document.getElementById('btnClearViewSearchHero');
    const btnVoiceViewSearchHero = document.getElementById('btnVoiceViewSearchHero');
    const viewSearchQuickChips = document.getElementById('viewSearchQuickChips');

    function renderViewSearchQuickChips() {
      if (!viewSearchQuickChips) return;
      const history = getSearchHistory();
      const defaults = ['Slank', 'Sheila On 7', 'Virgoun', 'Tulus', 'Dewa 19', 'Bernadya', 'Coldplay'];
      const chips = history.length > 0 ? history.slice(0, 8) : defaults;
      viewSearchQuickChips.innerHTML = chips.map(q => `
        <button type="button" class="search-tag-chip hero-quick-chip" data-query="${q.replace(/"/g, '&quot;')}">
          ${Icons.music(12)} <span>${q}</span>
        </button>
      `).join('');

      viewSearchQuickChips.querySelectorAll('.hero-quick-chip').forEach(btn => {
        btn.addEventListener('click', () => {
          const q = btn.dataset.query;
          if (q) {
            if (globalSearchInput) globalSearchInput.value = q;
            if (viewSearchHeroInput) {
              viewSearchHeroInput.value = q;
              if (btnClearViewSearchHero) btnClearViewSearchHero.style.display = 'flex';
            }
            hideSearchHistory();
            hideSearchSuggestions();
            runSearch(q);
          }
        });
      });
    }

    if (viewSearchHeroInput) {
      viewSearchHeroInput.addEventListener('input', () => {
        const val = viewSearchHeroInput.value;
        if (globalSearchInput) globalSearchInput.value = val;
        if (btnClearViewSearchHero) btnClearViewSearchHero.style.display = val.length > 0 ? 'flex' : 'none';
        
        clearTimeout(suggestionTimer);
        const q = val.trim();
        if (!q) {
          hideSearchSuggestions();
          showSearchHistory();
          return;
        }
        suggestionTimer = setTimeout(() => {
          fetchSearchSuggestions(q);
        }, 120);
      });

      viewSearchHeroInput.addEventListener('focus', () => {
        const val = viewSearchHeroInput.value.trim();
        if (val.length > 0) {
          fetchSearchSuggestions(val);
        } else {
          showSearchHistory();
        }
      });

      viewSearchHeroInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const q = viewSearchHeroInput.value.trim();
          if (q) {
            hideSearchHistory();
            hideSearchSuggestions();
            runSearch(q);
          }
        }
      });
    }

    if (btnClearViewSearchHero && viewSearchHeroInput) {
      btnClearViewSearchHero.addEventListener('click', () => {
        viewSearchHeroInput.value = '';
        if (globalSearchInput) globalSearchInput.value = '';
        btnClearViewSearchHero.style.display = 'none';
        viewSearchHeroInput.focus();
        showSearchHistory();
      });
    }

    if (btnVoiceViewSearchHero) {
      btnVoiceViewSearchHero.addEventListener('click', () => {
        const btnVoice = document.getElementById('btnVoiceSearch');
        if (btnVoice) btnVoice.click();
      });
    }

    // Sync from global input back to hero input
    if (globalSearchInput) {
      const origInputHandler = globalSearchInput.oninput;
      globalSearchInput.addEventListener('input', () => {
        if (viewSearchHeroInput) {
          viewSearchHeroInput.value = globalSearchInput.value;
          if (btnClearViewSearchHero) btnClearViewSearchHero.style.display = globalSearchInput.value.length > 0 ? 'flex' : 'none';
        }
      });
    }

    // Render quick chips on startup and view switch
    renderViewSearchQuickChips();

    // Init App (Metrolist Material 3 Expressive)

    renderSearchHistory();

    loadChartsFeeds();

    renderQuickPicks();

    renderHomeGrid();

    loadTrendingFeeds();

    renderPersonalizedHome();

    loadDownloads();

    refreshSidebars();

    // Periksa semua provider AI sekali saat aplikasi baru menyala, lalu
    // ulangi ringan tiap 5 menit supaya status "offline" tidak basi.
    // Ditunda satu tick agar modul selesai dievaluasi lebih dulu.
    setTimeout(() => {
      if (typeof aiLoadModels === 'function') aiLoadModels(true);
    }, 900);
    setInterval(() => {
      if (typeof aiLoadModels === 'function') aiLoadModels(false);
    }, 5 * 60 * 1000);

    // Register PWA Service Worker for Offline Resilience & Standalone Detection

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js?v=3').then(reg => {
          reg.update();
        }).catch(err => console.log('SW register:', err));
        if (window.caches) {
          caches.keys().then(keys => {
            keys.forEach(k => {
              if (k.startsWith('aster-') || k.includes('v2')) caches.delete(k);
            });
          });
        }
      });
    }

  
    // ========================================================
    // ADVANCED SETTINGS, SPOTIFY ECOSYSTEM & DEVELOPER MODE
    // ========================================================

    // 1. Spotify Web Login & Seamless Auto-Import Engine
    let currentSpotifyPopup = null;
    let spotifyCheckTimer = null;

    function updateSpotifyModalUI() {
      const isConn = !!player.settings.spotifyConnected;
      const userEl = document.getElementById('spotifyConnectedUser');
      const descEl = document.getElementById('spotifyConnectedDesc');
      const btnDis = document.getElementById('btnDisconnectSpotifyModal');
      const inputCId = document.getElementById('inputSpotifyClientIdModal');

      if (inputCId && player.settings.spotifyClientId) {
        inputCId.value = player.settings.spotifyClientId;
      }

      if (isConn && userEl) {
        userEl.innerHTML = `${Icons.check(14)} Terhubung: ${player.settings.spotifyUser || 'Spotify User'}`;
        descEl.textContent = 'Seluruh koleksi disukai dan playlist tersinkronisasi';
        if (btnDis) btnDis.style.display = 'block';
      } else if (userEl) {
        userEl.textContent = 'Belum Terhubung ke Spotify';
        descEl.textContent = 'Login untuk sinkronkan seluruh lagu favorit & playlist otomatis';
        if (btnDis) btnDis.style.display = 'none';
      }
    }

    function openSpotifyModal() {
      updateSpotifyModalUI();
      const modal = document.getElementById('modalSpotifyLogin');
      const backdrop = document.getElementById('modalBackdrop');
      if (modal) {
        modal.classList.add('open');
        modal.style.setProperty('display', 'flex');
      }
      if (backdrop) backdrop.classList.add('open');
    }

    const btnOpenSpotifyWebLogin = document.getElementById('btnOpenSpotifyWebLogin');
    if (btnOpenSpotifyWebLogin) {
      btnOpenSpotifyWebLogin.addEventListener('click', openSpotifyModal);
    }

    // PKCE Helpers for Spotify OAuth 2.0 (Implicit Grant response_type=token is deprecated)
    async function createSpotifyPkcePair() {
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
      const arr = new Uint8Array(64);
      crypto.getRandomValues(arr);
      const verifier = Array.from(arr, b => chars[b % chars.length]).join('');
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
      const challenge = btoa(String.fromCharCode(...new Uint8Array(digest)))
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      return { verifier, challenge };
    }

    async function exchangeSpotifyCode(code, verifier, clientId, redirectUri) {
      const body = new URLSearchParams({
        client_id: clientId,
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        code_verifier: verifier
      });
      const res = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body
      });
      if (!res.ok) throw new Error('Gagal menukar kode OAuth Spotify');
      return await res.json();
    }

    // Spotify OAuth 2.0 PKCE Web Popup Trigger
    const btnTriggerSpotifyOAuth = document.getElementById('btnTriggerSpotifyOAuth');
    if (btnTriggerSpotifyOAuth) {
      btnTriggerSpotifyOAuth.addEventListener('click', async () => {
        const customId = (document.getElementById('inputSpotifyClientIdModal')?.value || '').trim();
        const clientId = customId || player.settings.spotifyClientId || '2b85e0960224490f9b602ec8c4e1014e';
        const redirectUri = window.location.origin + window.location.pathname;
        const { verifier, challenge } = await createSpotifyPkcePair();
        localStorage.setItem('rushtify_sp_pkce_verifier', verifier);
        localStorage.setItem('rushtify_sp_pkce_client', clientId);
        player.saveSettings({ spotifyClientId: clientId });

        const scopes = [
          'user-library-read',
          'playlist-read-private',
          'playlist-read-collaborative',
          'user-read-recently-played',
          'user-modify-playback-state',
          'user-read-private',
          'user-read-email'
        ].join(' ');

        const authUrl = `https://accounts.spotify.com/authorize?client_id=${encodeURIComponent(clientId)}&response_type=code&redirect_uri=${encodeURIComponent(redirectUri)}&code_challenge_method=S256&code_challenge=${encodeURIComponent(challenge)}&scope=${encodeURIComponent(scopes)}&show_dialog=true`;

        showToast('Membuka jendela otentikasi Spotify (PKCE)...');
        currentSpotifyPopup = window.open(authUrl, 'SpotifyOAuthPopup', 'width=540,height=720,left=250,top=100');

        if (spotifyCheckTimer) clearInterval(spotifyCheckTimer);
        spotifyCheckTimer = setInterval(async () => {
          try {
            if (!currentSpotifyPopup || currentSpotifyPopup.closed) {
              clearInterval(spotifyCheckTimer);
              return;
            }
            const popSearch = currentSpotifyPopup.location && currentSpotifyPopup.location.search;
            if (popSearch && popSearch.includes('code=')) {
              const code = new URLSearchParams(popSearch).get('code');
              if (code) {
                clearInterval(spotifyCheckTimer);
                try { currentSpotifyPopup.close(); } catch (e) {}
                closeModals();
                const tokData = await exchangeSpotifyCode(code, verifier, clientId, redirectUri);
                if (tokData.access_token) {
                  player.saveSettings({
                    spotifyAccessToken: tokData.access_token,
                    spotifyRefreshToken: tokData.refresh_token || ''
                  });
                  fetchAllSpotifyData(tokData.access_token);
                }
              }
            }
          } catch (e) {
            // Expected cross-origin error while user is on accounts.spotify.com
          }
        }, 350);
      });
    }

    // Handle top-level OAuth PKCE redirect (?code=...)
    const urlCode = new URLSearchParams(window.location.search).get('code');
    const savedVerifier = localStorage.getItem('rushtify_sp_pkce_verifier');
    const savedClient = localStorage.getItem('rushtify_sp_pkce_client');
    if (urlCode && savedVerifier && savedClient) {
      localStorage.removeItem('rushtify_sp_pkce_verifier');
      window.history.replaceState({}, document.title, window.location.pathname);
      exchangeSpotifyCode(urlCode, savedVerifier, savedClient, window.location.origin + window.location.pathname)
        .then(tokData => {
          if (tokData.access_token) {
            player.saveSettings({
              spotifyAccessToken: tokData.access_token,
              spotifyRefreshToken: tokData.refresh_token || ''
            });
            fetchAllSpotifyData(tokData.access_token);
          }
        })
        .catch(() => showToast('Gagal menyelesaikan login Spotify PKCE'));
    }

    // PostMessage Listener for Popup Callback
    window.addEventListener('message', (e) => {
      if (e.data && e.data.type === 'SPOTIFY_AUTH_SUCCESS' && e.data.token) {
        if (currentSpotifyPopup && !currentSpotifyPopup.closed) {
          try { currentSpotifyPopup.close(); } catch (err) {}
        }
        closeModals(); // Auto hide popup modal!
        fetchAllSpotifyData(e.data.token);
      }
    });

    // Metode 1: Impor Instan Tanpa Login
    const btnImportSpotifyDirect = document.getElementById('btnImportSpotifyDirect');
    const inputSpotifyDirectUrl = document.getElementById('inputSpotifyDirectUrl');
    if (btnImportSpotifyDirect && inputSpotifyDirectUrl) {
      btnImportSpotifyDirect.addEventListener('click', () => {
        const u = inputSpotifyDirectUrl.value.trim();
        if (!u) {
          showToast('Tempel tautan Spotify terlebih dahulu');
          return;
        }
        handleSpotifyPlaylistUrl(u);
      });
    }

    const btnSampleSpotifyHits = document.getElementById('btnSampleSpotifyHits');
    if (btnSampleSpotifyHits && inputSpotifyDirectUrl) {
      btnSampleSpotifyHits.addEventListener('click', () => {
        inputSpotifyDirectUrl.value = 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M';
        btnImportSpotifyDirect.click();
      });
    }

    const btnSampleSpotifyIndo = document.getElementById('btnSampleSpotifyIndo');
    if (btnSampleSpotifyIndo && inputSpotifyDirectUrl) {
      btnSampleSpotifyIndo.addEventListener('click', () => {
        inputSpotifyDirectUrl.value = 'https://open.spotify.com/playlist/37i9dQZF1DWVKiGq4z147D';
        btnImportSpotifyDirect.click();
      });
    }

    // Metode 2: Direct Token / Pop-up URL Submit
    const btnSubmitSpotifyTokenModal = document.getElementById('btnSubmitSpotifyTokenModal');
    if (btnSubmitSpotifyTokenModal) {
      btnSubmitSpotifyTokenModal.addEventListener('click', () => {
        let val = (document.getElementById('inputSpotifyTokenModal')?.value || '').trim();
        if (!val) {
          showToast('Masukkan Token Akses Spotify atau tautan playlist');
          return;
        }

        // Auto extract access_token from address bar URL if pasted
        if (val.includes('access_token=')) {
          const m = val.match(/access_token=([^&]+)/);
          if (m) val = m[1];
        }

        closeModals(); // Auto hide popup modal!
        
        if (val.startsWith('http://') || val.startsWith('https://')) {
          handleSpotifyPlaylistUrl(val);
        } else {
          fetchAllSpotifyData(val);
        }
      });
    }

    // Disconnect Spotify
    const btnDisconnectSpotifyModal = document.getElementById('btnDisconnectSpotifyModal');
    if (btnDisconnectSpotifyModal) {
      btnDisconnectSpotifyModal.addEventListener('click', () => {
        player.saveSettings({
          spotifyConnected: false,
          spotifyUser: null,
          spotifyAccessToken: null
        });
        updateSpotifyModalUI();
        showToast('Koneksi akun Spotify berhasil diputus');
      });
    }

    // Comprehensive Fetcher for all Spotify Data
    async function fetchAllSpotifyData(accessToken) {
      showToast(' Mengambil data Spotify: Profil, Liked Songs & Playlist...');
      const progressBox = document.getElementById('spotifySyncProgress');
      const statusText = document.getElementById('spotifySyncStatusText');
      const detailText = document.getElementById('spotifySyncDetailText');
      if (progressBox) progressBox.style.display = 'block';

      let profileName = 'Pengguna Spotify';
      let profileCountry = '';

      // 1. Fetch Profile
      try {
        if (statusText) statusText.textContent = 'Memverifikasi profil Spotify...';
        const profRes = await fetch('https://api.spotify.com/v1/me', {
          headers: { 'Authorization': `Bearer ${accessToken}` }
        });
        if (profRes.ok) {
          const profile = await profRes.json();
          profileName = profile.display_name || profile.id || 'Pengguna Spotify';
          profileCountry = profile.country ? ` (${profile.country})` : '';
          console.log('[Spotify] Logged in as:', profileName);
        } else if (profRes.status === 401) {
          showToast('Token Spotify kadaluarsa atau tidak valid');
          if (progressBox) progressBox.style.display = 'none';
          return;
        }
      } catch (e) {
        console.warn('[Spotify] Profile fetch error:', e);
      }

      // 2. Fetch Liked Songs (Up to 100 tracks)
      let likedCount = 0;
      try {
        if (statusText) statusText.textContent = 'Mengimpor Liked Songs Spotify...';
        let offset = 0;
        let hasMore = true;
        while (hasMore && offset < 100) {
          if (detailText) detailText.textContent = `Memuat lagu ${offset + 1} - ${offset + 50}...`;
          const likedRes = await fetch(`https://api.spotify.com/v1/me/tracks?limit=50&offset=${offset}`, {
            headers: { 'Authorization': `Bearer ${accessToken}` }
          });
          if (!likedRes.ok) break;
          const likedData = await likedRes.json();
          const items = likedData.items || [];
          if (items.length === 0) break;

          for (const item of items) {
            const t = item.track;
            if (!t || !t.id) continue;
            const durSec = Math.round((t.duration_ms || 0) / 1000);
            const mins = Math.floor(durSec / 60);
            const secs = durSec % 60;
            const durStr = `${mins}:${secs < 10 ? '0' : ''}${secs}`;
            const artistStr = (t.artists || []).map(a => a.name).join(', ') || 'Unknown Artist';
            const thumb = (t.album && t.album.images && t.album.images[0]) ? t.album.images[0].url : 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300';

            const trackObj = {
              id: 'sp_' + t.id,
              title: t.name,
              artist: artistStr,
              duration: durStr,
              thumbnail: thumb,
              spotify_id: t.id
            };

            if (!player.isFavorite(trackObj.id)) {
              player.favorites.unshift(trackObj);
              likedCount++;
              // Persist into Rushtify SQLite
              fetch('/api/db/favorites', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  track_id: trackObj.id,
                  title: trackObj.title,
                  artist: trackObj.artist,
                  duration: trackObj.duration,
                  thumbnail: trackObj.thumbnail
                })
              }).catch(() => {});
            }
          }
          offset += items.length;
          if (offset >= (likedData.total || 0) || items.length < 50) hasMore = false;
        }
      } catch (e) {
        console.warn('[Spotify] Liked songs fetch failed:', e);
      }

      // 3. Fetch User Playlists
      let playlistCount = 0;
      try {
        if (statusText) statusText.textContent = 'Mengimpor seluruh playlist Spotify...';
        const plRes = await fetch('https://api.spotify.com/v1/me/playlists?limit=50', {
          headers: { 'Authorization': `Bearer ${accessToken}` }
        });
        if (plRes.ok) {
          const plData = await plRes.json();
          const playlists = plData.items || [];
          for (const pl of playlists) {
            if (!pl || !pl.id) continue;
            let targetPl = player.playlists.find(p => p.spotify_id === pl.id || p.name === pl.name);
            if (!targetPl) {
              targetPl = player.createPlaylist(pl.name, pl.description || `Playlist Spotify: ${pl.name}`);
              targetPl.spotify_id = pl.id;
              playlistCount++;
            }

            try {
              if (detailText) detailText.textContent = `Memuat isi "${pl.name}"...`;
              const plTracksRes = await fetch(`https://api.spotify.com/v1/playlists/${pl.id}/tracks?limit=50`, {
                headers: { 'Authorization': `Bearer ${accessToken}` }
              });
              if (plTracksRes.ok) {
                const plTracksData = await plTracksRes.json();
                for (const item of (plTracksData.items || [])) {
                  const t = item.track;
                  if (!t || !t.id) continue;
                  const durSec = Math.round((t.duration_ms || 0) / 1000);
                  const mins = Math.floor(durSec / 60);
                  const secs = durSec % 60;
                  const durStr = `${mins}:${secs < 10 ? '0' : ''}${secs}`;
                  const artistStr = (t.artists || []).map(a => a.name).join(', ') || 'Unknown Artist';
                  const thumb = (t.album && t.album.images && t.album.images[0]) ? t.album.images[0].url : 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300';

                  const trk = {
                    id: 'sp_' + t.id,
                    title: t.name,
                    artist: artistStr,
                    duration: durStr,
                    thumbnail: thumb,
                    spotify_id: t.id
                  };
                  player.addTrackToPlaylist(targetPl.id, trk);
                }
              }
            } catch (e) {
              console.warn('[Spotify] Playlist tracks fetch failed for', pl.name, e);
            }
          }
        }
      } catch (e) {
        console.warn('[Spotify] Playlists fetch failed:', e);
      }

      // 4. Save and Update App State
      player.saveLibraryData();
      player.saveSettings({
        spotifyConnected: true,
        spotifyUser: profileName + profileCountry,
        spotifyAccessToken: accessToken
      });

      if (progressBox) progressBox.style.display = 'none';
      refreshSidebars();
      renderFavorites();
      updateSpotifyModalUI();

      showToast(`Sukses! Spotify "${profileName}" terhubung. ${likedCount} lagu & ${playlistCount} playlist disinkronkan!`);
    }

    async function handleSpotifyPlaylistUrl(url) {
      showToast('Menganalisis link playlist Spotify...');
      const match = url.match(/playlist\/([a-zA-Z0-9]+)/);
      if (!match) {
        showToast('Format link playlist Spotify tidak valid');
        return;
      }
      const plId = match[1];

      // Metode 1: Ekstraksi Cepat Tanpa Login (Embed Extractor 100% Berhasil)
      try {
        showToast('Mengekstrak seluruh daftar lagu Spotify...');
        const res = await fetch(`/api/spotify/playlist?id=${plId}&url=${encodeURIComponent(url)}`);
        if (res.ok) {
          const data = await res.json();
          if (data.tracks && data.tracks.length > 0) {
            const plTitle = data.title || 'Playlist Spotify';
            const newPl = player.createPlaylist(plTitle, `Diimpor dari Spotify: ${url}`);
            for (const t of data.tracks) {
              const durSec = Math.round((t.duration_ms || 210000) / 1000);
              const mins = Math.floor(durSec / 60);
              const secs = durSec % 60;
              const durStr = `${mins}:${secs < 10 ? '0' : ''}${secs}`;
              player.addTrackToPlaylist(newPl.id, {
                id: 'sp_' + Math.random().toString(36).substring(2, 9),
                title: t.title,
                artist: t.artist || 'Unknown Artist',
                duration: durStr,
                thumbnail: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300'
              });
            }
            player.saveLibraryData();
            refreshSidebars();
            closeModals();
            showToast(`Sukses! ${data.tracks.length} lagu dari "${plTitle}" berhasil diimpor & disimpan!`);
            return;
          }
        }
      } catch (err) {
        console.warn('[Spotify Extractor] Fallback notice:', err);
      }

      // Metode 2: Official Spotify Web API jika Token tersedia
      const token = player.settings.spotifyAccessToken;
      if (token) {
        try {
          const res = await fetch(`https://api.spotify.com/v1/playlists/${plId}`, {
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (res.ok) {
            const plData = await res.json();
            const newPl = player.createPlaylist(plData.name, `Diimpor dari Spotify: ${url}`);
            for (const item of (plData.tracks?.items || [])) {
              const t = item.track;
              if (!t) continue;
              const durSec = Math.round((t.duration_ms || 0) / 1000);
              const mins = Math.floor(durSec / 60);
              const secs = durSec % 60;
              const durStr = `${mins}:${secs < 10 ? '0' : ''}${secs}`;
              const artistStr = (t.artists || []).map(a => a.name).join(', ') || 'Unknown Artist';
              const thumb = (t.album && t.album.images && t.album.images[0]) ? t.album.images[0].url : 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300';
              player.addTrackToPlaylist(newPl.id, {
                id: 'sp_' + t.id,
                title: t.name,
                artist: artistStr,
                duration: durStr,
                thumbnail: thumb
              });
            }
            player.saveLibraryData();
            refreshSidebars();
            closeModals();
            showToast(`Playlist "${plData.name}" berhasil diimpor dari Spotify!`);
            return;
          }
        } catch (e) {}
      }

      // Fallback via oEmbed
      try {
        const oeRes = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`);
        if (oeRes.ok) {
          const oe = await oeRes.json();
          const newPl = player.createPlaylist(oe.title || 'Playlist Spotify', url);
          player.saveLibraryData();
          refreshSidebars();
          closeModals();
          showToast(`Playlist "${oe.title}" dibuat di Koleksi Anda.`);
          return;
        }
      } catch (_) {}

      showToast('Gagal mengimpor playlist. Pastikan URL Spotify publik.');
    }

    // Direct settings page buttons
    const btnImportSpotifyLiked = document.getElementById('btnImportSpotifyLiked');
    if (btnImportSpotifyLiked) {
      btnImportSpotifyLiked.addEventListener('click', () => {
        if (player.settings.spotifyAccessToken) {
          fetchAllSpotifyData(player.settings.spotifyAccessToken);
        } else {
          openSpotifyModal();
        }
      });
    }

    const btnImportSpotifyPlaylists = document.getElementById('btnImportSpotifyPlaylists');
    if (btnImportSpotifyPlaylists) {
      btnImportSpotifyPlaylists.addEventListener('click', () => {
        if (player.settings.spotifyAccessToken) {
          fetchAllSpotifyData(player.settings.spotifyAccessToken);
        } else {
          openSpotifyModal();
        }
      });
    }

    // Check temporary saved token from top-level OAuth callback redirect
    const savedTempSpToken = localStorage.getItem('temp_spotify_token');
    if (savedTempSpToken) {
      localStorage.removeItem('temp_spotify_token');
      setTimeout(() => fetchAllSpotifyData(savedTempSpToken), 500);
    }

    // 2. Language Selector & Internationalization
    const selectAppLanguage = document.getElementById('selectAppLanguage');
    const savedLang = localStorage.getItem('aster_app_lang') || 'id';
    if (selectAppLanguage) {
      selectAppLanguage.value = savedLang;
      selectAppLanguage.addEventListener('change', (e) => {
        const lang = e.target.value;
        localStorage.setItem('aster_app_lang', lang);
        applyAppLanguage(lang);
        showToast('Bahasa aplikasi diperbarui: ' + selectAppLanguage.options[selectAppLanguage.selectedIndex].text);
      });
    }

    function applyAppLanguage(lang) {
      const dict = {
        id: {
          home: 'Beranda', search: 'Pencarian', charts: 'Tangga Lagu', radio: 'Auto Radio',
          downloads: 'Koleksi Unduhan', favorites: 'Lagu Favorit', history: 'Riwayat Putar', settings: 'Pengaturan',
          nowPlaying: 'Sedang Diputar', lyrics: 'Lirik Lagu', queue: 'Daftar Musik & Antrean',
          searchPlaceholder: 'Ketik judul lagu, artis, atau album...', askAi: 'Tanya AI',
          modeAkor: 'Mode Akor', stemMixer: 'Stem Mixer', modeRetro: 'Mode Retro', pasKan: 'Pas-kan Lirik',
          syncToSong: 'Sinkronkan ke Lagu', eq: 'Equalizer', timer: 'Pengatur Waktu Tidur',
          party: 'Dengar Bareng', clearQueue: 'Bersihkan Antrean', soundBooster: 'Penguat Suara'
        },
        en_US: {
          home: 'Home', search: 'Search', charts: 'Top Charts', radio: 'Auto Radio',
          downloads: 'Downloads', favorites: 'Favorites', history: 'Listening History', settings: 'Settings',
          nowPlaying: 'Now Playing', lyrics: 'Lyrics', queue: 'Queue & Music List',
          searchPlaceholder: 'Search songs, artists, or albums...', askAi: 'Ask AI',
          modeAkor: 'Chord Mode', stemMixer: 'Stem Mixer', modeRetro: 'Retro Mode', pasKan: 'Tap-to-Sync',
          syncToSong: 'Sync to Song', eq: 'Equalizer', timer: 'Sleep Timer',
          party: 'Listen Together', clearQueue: 'Clear Queue', soundBooster: 'Volume Booster'
        },
        en_GB: {
          home: 'Home', search: 'Search', charts: 'Charts', radio: 'Radio',
          downloads: 'Downloads', favorites: 'Favourites', history: 'History', settings: 'Settings',
          nowPlaying: 'Now Playing', lyrics: 'Lyrics', queue: 'Queue & Track List',
          searchPlaceholder: 'Search songs, artists, or albums...', askAi: 'Ask AI',
          modeAkor: 'Chord Mode', stemMixer: 'Stem Mixer', modeRetro: 'Retro Tape', pasKan: 'Tap-to-Sync',
          syncToSong: 'Sync to Song', eq: 'Equalizer', timer: 'Sleep Timer',
          party: 'Listen Together', clearQueue: 'Clear Queue', soundBooster: 'Volume Booster'
        },
        jv: {
          home: 'Griya (Utama)', search: 'Pados Tembang', charts: 'Tangga Lagu Kondhang', radio: 'Radhio Otomatis',
          downloads: 'Unduhan Tembang', favorites: 'Tembang Remenan', history: 'Tilas Pemuteran', settings: 'Setelan Piranti',
          nowPlaying: 'Saweg Diputer', lyrics: 'Cakepan Lirik', queue: 'Daftar Tembang & Antrean',
          searchPlaceholder: 'Serat irah-irahan tembang, artis, utawi album...', askAi: 'Tilar Pitakon AI',
          modeAkor: 'Akor Gitar & Piano', stemMixer: 'Pangatur Swara', modeRetro: 'Kaset Pita Jadul', pasKan: 'Pas-kan Lirik',
          syncToSong: 'Larasaken kaliyan Lagu', eq: 'Panyetel Swara (EQ)', timer: 'Wektu Tilem',
          party: 'Mireng Sareng', clearQueue: 'Busek Antrean', soundBooster: 'Panggedhe Swara'
        },
        ja: {
          home: 'ホーム', search: '検索', charts: 'ランキング', radio: 'ラジオ',
          downloads: 'ダウンロード', favorites: 'お気に入り', history: '再生履歴', settings: '設定',
          nowPlaying: '再生中', lyrics: '歌詞', queue: '再生キュー',
          searchPlaceholder: '曲名、アーティスト、アルバムを検索...', askAi: 'AIに質問',
          modeAkor: 'コード表示', stemMixer: 'ステムミキサー', modeRetro: 'レトロカセット', pasKan: '歌詞同期',
          syncToSong: '曲に同期', eq: 'イコライザー', timer: 'スリープタイマー',
          party: '一緒に聴く', clearQueue: 'キューをクリア', soundBooster: '音量増幅'
        },
        ko: {
          home: '홈', search: '검색', charts: '차트', radio: '라디오',
          downloads: '다운로드', favorites: '좋아요', history: '재생 기록', settings: '설정',
          nowPlaying: '현재 재생 중', lyrics: '가사', queue: '대기열',
          searchPlaceholder: '노래, 아티스트 또는 앨범 검색...', askAi: 'AI 질문',
          modeAkor: '코드 모드', stemMixer: '스템 믹서', modeRetro: '레트로 테이프', pasKan: '가사 싱크 맞추기',
          syncToSong: '곡과 동기화', eq: '이퀄라이저', timer: '수면 타이머',
          party: '함께 듣기', clearQueue: '대기열 지우기', soundBooster: '볼륨 증폭'
        },
        es: {
          home: 'Inicio', search: 'Buscar', charts: 'Éxitos', radio: 'Radio',
          downloads: 'Descargas', favorites: 'Favoritos', history: 'Historial', settings: 'Ajustes',
          nowPlaying: 'Reproduciendo', lyrics: 'Letras', queue: 'Cola de Reproducción',
          searchPlaceholder: 'Buscar canciones, artistas o álbumes...', askAi: 'Preguntar a la IA',
          modeAkor: 'Modo Acordes', stemMixer: 'Mezclador Stem', modeRetro: 'Modo Retro', pasKan: 'Sincronizar',
          syncToSong: 'Sincronizar con Canción', eq: 'Ecualizador', timer: 'Temporizador',
          party: 'Escuchar Juntos', clearQueue: 'Limpiar Cola', soundBooster: 'Amplificador'
        },
        ms: {
          home: 'Laman Utama', search: 'Carian', charts: 'Carta Lagu', radio: 'Radio',
          downloads: 'Muat Turun', favorites: 'Lagu Kegemaran', history: 'Sejarah', settings: 'Tetapan',
          nowPlaying: 'Sedang Dimainkan', lyrics: 'Lirik Lagu', queue: 'Senarai Giliran',
          searchPlaceholder: 'Cari lagu, artis atau album...', askAi: 'Tanya AI',
          modeAkor: 'Mod Kord', stemMixer: 'Pengadun Stem', modeRetro: 'Mod Retro', pasKan: 'Selaraskan Lirik',
          syncToSong: 'Selaraskan ke Lagu', eq: 'Penyamaan (EQ)', timer: 'Pemasa Tidur',
          party: 'Dengar Bersama', clearQueue: 'Padam Giliran', soundBooster: 'Peningkat Suara'
        }
      };

      const t = dict[lang] || dict.id;

      // 1. Sidebar Nav
      const navItems = document.querySelectorAll('.sidebar .nav-item');
      if (navItems.length >= 8) {
        const labels = [t.home, t.search, t.charts, t.radio, t.downloads, t.favorites, t.history, t.settings];
        navItems.forEach((item, idx) => {
          const span = item.querySelector('span:not(.nav-item-icon):not(.nav-counter)');
          if (span && labels[idx]) span.textContent = labels[idx];
        });
      }

      // 2. Mobile Bottom Nav Bar
      const mobileNavTabs = document.querySelectorAll('.mobile-nav-bar .mobile-nav-btn');
      if (mobileNavTabs.length >= 5) {
        const mLabels = [t.home, t.search, t.charts, t.favorites, t.downloads];
        mobileNavTabs.forEach((btn, idx) => {
          const span = btn.querySelector('.mobile-nav-label') || btn.querySelector('span');
          if (span && mLabels[idx]) span.textContent = mLabels[idx];
        });
      }

      // 3. Search Placeholder
      const searchInp = document.getElementById('globalSearchInput');
      if (searchInp) searchInp.placeholder = t.searchPlaceholder;

      // 4. Lyrics Stage Controls
      const lblChord = document.getElementById('labelChordMode');
      if (lblChord) lblChord.textContent = t.modeAkor;
      const btnTapToSync = document.getElementById('btnTapToSync');
      if (btnTapToSync) {
        const span = btnTapToSync.querySelector('span');
        if (span) span.textContent = t.pasKan;
      }
      const btnSnapSyncLyrics = document.getElementById('btnSnapSyncLyrics');
      if (btnSnapSyncLyrics) {
        const span = btnSnapSyncLyrics.querySelector('span');
        if (span) span.textContent = t.syncToSong;
      }

      // 5. Antrean Title
      document.querySelectorAll('.stage-queue-title').forEach(el => {
        el.textContent = t.queue;
      });

      // 6. Top Toolbar Titles
      const btnOpenEq = document.getElementById('btnOpenEq');
      if (btnOpenEq) btnOpenEq.title = t.eq;
      const btnOpenTimer = document.getElementById('btnOpenTimer');
      if (btnOpenTimer) btnOpenTimer.title = t.timer;
      const btnOpenParty = document.getElementById('btnOpenParty');
      if (btnOpenParty) btnOpenParty.title = t.party;
      const btnOpenSettings = document.getElementById('btnOpenSettings');
      if (btnOpenSettings) btnOpenSettings.title = t.settings;
    }
    applyAppLanguage(savedLang);

    // 3. Audio Crossfade & Gapless Transition Slider
    const settingCrossfade = document.getElementById('settingCrossfadeDuration');
    const labelCrossfadeVal = document.getElementById('labelCrossfadeVal');
    if (settingCrossfade) {
      settingCrossfade.value = player.settings.crossfadeDuration || 3;
      if (labelCrossfadeVal) labelCrossfadeVal.textContent = `${settingCrossfade.value}s`;
      settingCrossfade.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        if (labelCrossfadeVal) labelCrossfadeVal.textContent = val === 0 ? 'Off' : `${val}s`;
        player.saveSettings({ crossfadeDuration: val });
      });
    }

    // 3b. Reset Skip Penalties Button
    const btnResetSkip = document.getElementById('btnResetSkipPenalties');
    if (btnResetSkip) {
      btnResetSkip.addEventListener('click', () => {
        if (player && player.resetAllSkipPenalties) {
          player.resetAllSkipPenalties();
          showToast('Riwayat skip berhasil direset — semua lagu dapat muncul kembali di radio!');
        }
      });
    }

    // 4. Developer Mode Toggle & Live Diagnostics
    const checkDeveloperMode = document.getElementById('checkDeveloperMode');
    const developerToolsPanel = document.getElementById('developerToolsPanel');
    if (checkDeveloperMode && developerToolsPanel) {
      checkDeveloperMode.checked = localStorage.getItem('aster_dev_mode') === 'true';
      developerToolsPanel.style.display = checkDeveloperMode.checked ? 'flex' : 'none';

      checkDeveloperMode.addEventListener('change', (e) => {
        const isDev = e.target.checked;
        localStorage.setItem('aster_dev_mode', isDev);
        developerToolsPanel.style.display = isDev ? 'flex' : 'none';
        showToast(isDev ? 'Mode Pengembang Aktif!' : 'Mode Pengembang Dinonaktifkan');
        if (isDev) updateDevDiagnostics();
      });

      function updateDevDiagnostics() {
        const stateBadge = document.getElementById('devAudioStateBadge');
        const sRate = document.getElementById('devSampleRate');
        const latency = document.getElementById('devLatency');
        const dspStatus = document.getElementById('devDspStatus');

        if (player.ctx) {
          if (stateBadge) stateBadge.textContent = (player.ctx.state || 'RUNNING').toUpperCase();
          if (sRate) sRate.textContent = `${player.ctx.sampleRate || 48000} Hz`;
          if (latency && player.ctx.baseLatency) latency.textContent = `~${(player.ctx.baseLatency * 1000).toFixed(1)} ms`;
        }
        if (dspStatus) {
          dspStatus.textContent = player.normalizationEnabled ? 'Aktif (Rushtify Dynamics)' : 'Bypass (Flat)';
        }
      }
      setInterval(() => {
        if (checkDeveloperMode.checked) updateDevDiagnostics();
      }, 2000);
    }

    // 5. FPS Counter Toggle
    const checkDevFps = document.getElementById('checkDevFps');
    let fpsEl = null;
    let fpsFrames = 0;
    let fpsLastTime = performance.now();

    if (checkDevFps) {
      checkDevFps.addEventListener('change', (e) => {
        if (e.target.checked) {
          if (!fpsEl) {
            fpsEl = document.createElement('div');
            fpsEl.id = 'fpsCounterOverlay';
            fpsEl.style.cssText = 'position:fixed;top:12px;right:160px;background:rgba(0,0,0,0.85);color:#55f293;font-family:monospace;font-size:11px;font-weight:700;padding:4px 8px;border-radius:6px;border:1px solid #38de78;z-index:99999;pointer-events:none;';
            fpsEl.textContent = '60.0 FPS';
            document.body.appendChild(fpsEl);

            const loop = () => {
              fpsFrames++;
              const now = performance.now();
              if (now - fpsLastTime >= 1000) {
                const fps = ((fpsFrames * 1000) / (now - fpsLastTime)).toFixed(1);
                if (fpsEl) fpsEl.textContent = `${fps} FPS`;
                fpsFrames = 0;
                fpsLastTime = now;
              }
              if (checkDevFps.checked) requestAnimationFrame(loop);
            };
            requestAnimationFrame(loop);
          }
          fpsEl.style.display = 'block';
        } else if (fpsEl) {
          fpsEl.style.display = 'none';
        }
      });
    }

    // 6. Complete Data Backup & Restore (JSON)
    const btnExportBackup = document.getElementById('btnExportBackup');
    if (btnExportBackup) {
      btnExportBackup.addEventListener('click', () => {
        const backupData = {
          version: '0.3.1',
          export_date: new Date().toISOString(),
          playlists: player.playlists || [],
          favorites: player.favorites || [],
          history: player.history || [],
          playCounts: player.playCounts || {},
          eqGains: player.eqGains || [0, 0, 0, 0, 0],
          settings: player.settings || {}
        };
        const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `aster_music_backup_${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast(' Berkas cadangan Rushtify (.json) berhasil diunduh!');
      });
    }

    const btnTriggerRestore = document.getElementById('btnTriggerRestore');
    const inputRestoreBackupFile = document.getElementById('inputRestoreBackupFile');
    if (btnTriggerRestore && inputRestoreBackupFile) {
      btnTriggerRestore.addEventListener('click', () => inputRestoreBackupFile.click());
      inputRestoreBackupFile.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (event) => {
          try {
            const data = JSON.parse(event.target.result);
            if (data.playlists) player.playlists = data.playlists;
            if (data.favorites) player.favorites = data.favorites;
            if (data.history) player.history = data.history;
            if (data.playCounts) player.playCounts = data.playCounts;
            if (data.eqGains) player.eqGains = data.eqGains;
            if (data.settings) Object.assign(player.settings, data.settings);
            player.saveLibraryData();
            refreshSidebars();
            renderFavorites();
            renderHistory();
            renderQuickPicks();
            showToast(' Berhasil memulihkan cadangan data Rushtify!');
          } catch (err) {
            alert('Format berkas cadangan JSON tidak valid atau rusak!');
          }
        };
        reader.readAsText(file);
      });
    }

    const btnFactoryReset = document.getElementById('btnFactoryReset');
    if (btnFactoryReset) {
      btnFactoryReset.addEventListener('click', () => {
        if (confirm('PERINGATAN: Apakah Anda yakin ingin menghapus seluruh data aplikasi (playlist, riwayat, favorit)? Tindakan ini tidak dapat dibatalkan.')) {
          localStorage.clear();
          player.clearCache();
          showToast('Data direset. Memuat ulang aplikasi...');
          setTimeout(() => window.location.reload(), 1000);
        }
      });
    }

  
    // =========================================================================
    // KILLER FEATURES WIRE-UP: ASTER SING, BILINGUAL, SPECTRUM, IMPORTER, DJ
    // =========================================================================

    // 1. Aster Sing (Real-Time Vocal Remover & Karaoke Slider)
    const btnAsterSing = document.getElementById('btnAsterSing');
    const asterSingPopover = document.getElementById('asterSingPopover');
    const asterSingSlider = document.getElementById('asterSingSlider');
    const asterSingVal = document.getElementById('asterSingVal');
    const btnSingKaraoke = document.getElementById('btnSingKaraoke');
    const btnSingDuet = document.getElementById('btnSingDuet');
    const btnSingReset = document.getElementById('btnSingReset');

    function updateAsterSingUI(level) {
      if (!asterSingSlider) return;
      asterSingSlider.value = level;
      const pct = Math.round(level * 100);
      if (asterSingVal) {
        asterSingVal.textContent = pct === 100 ? '100% (Asli)' : (pct === 0 ? '0% (Karaoke)' : `${pct}% (Duet)`);
      }
      if (btnAsterSing) {
        btnAsterSing.classList.toggle('active', level < 0.98);
      }
    }

    if (btnAsterSing && asterSingPopover) {
      btnAsterSing.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = asterSingPopover.classList.contains('hidden');
        if (willOpen) {
          const rect = btnAsterSing.getBoundingClientRect();
          if (rect.right < 270) {
            asterSingPopover.classList.add('align-left');
          } else {
            asterSingPopover.classList.remove('align-left');
          }
        }
        asterSingPopover.classList.toggle('hidden');
      });

      document.addEventListener('click', (e) => {
        if (!asterSingPopover.contains(e.target) && !btnAsterSing.contains(e.target)) {
          asterSingPopover.classList.add('hidden');
        }
      });
    }

    if (asterSingSlider) {
      asterSingSlider.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        player.setVocalLevel(val);
        updateAsterSingUI(val);
      });
    }

    if (btnSingKaraoke) {
      btnSingKaraoke.addEventListener('click', () => {
        player.setVocalLevel(0.0);
        updateAsterSingUI(0.0);
        showToast('Mode Karaoke Aktif (Vokal Dihilangkan)');
      });
    }

    if (btnSingDuet) {
      btnSingDuet.addEventListener('click', () => {
        player.setVocalLevel(0.5);
        updateAsterSingUI(0.5);
        showToast('Mode Duet Aktif (Vokal Seimbang)');
      });
    }

    if (btnSingReset) {
      btnSingReset.addEventListener('click', () => {
        player.setVocalLevel(1.0);
        updateAsterSingUI(1.0);
        showToast('Suara Asli Aktif (100% Vokal)');
      });
    }

    // 2. Bilingual Lyrics Toggle & Second Language Selector
    const btnToggleBilingual = document.getElementById('btnToggleBilingual');
    const selectBilingualLang = document.getElementById('selectBilingualLang');
    const selectSettingsTargetLang = document.getElementById('selectSettingsTargetLang');

    if (selectBilingualLang) {
      const savedLang = localStorage.getItem('aster_lyrics_lang') || 'id';
      selectBilingualLang.value = savedLang;
      if (selectSettingsTargetLang) selectSettingsTargetLang.value = savedLang;

      selectBilingualLang.addEventListener('click', (e) => e.stopPropagation());
      selectBilingualLang.addEventListener('change', async (e) => {
        e.stopPropagation();
        const lang = e.target.value;
        localStorage.setItem('aster_lyrics_lang', lang);
        if (selectSettingsTargetLang) selectSettingsTargetLang.value = lang;
        showToast(`Bahasa lirik subtitle diubah ke: ${lang.toUpperCase()}`);

        if (currentLyricsDoc) {
          currentLyricsDoc.lines.forEach(l => { l.translated_text = ''; });
          await checkAndTranslateLyrics(currentLyricsDoc, lang);
          lyricsEngine.render();
        }
      });
    }

    if (btnToggleBilingual) {
      const isBi = localStorage.getItem('aster_bilingual_enabled') !== 'false';
      btnToggleBilingual.classList.toggle('active', isBi);
      const labelToggleBilingual = document.getElementById('labelToggleBilingual');
      if (labelToggleBilingual) labelToggleBilingual.textContent = isBi ? 'Aktif' : 'Mati';

      btnToggleBilingual.addEventListener('click', (e) => {
        e.stopPropagation();
        const active = lyricsEngine.toggleTranslation();
        localStorage.setItem('aster_bilingual_enabled', active ? 'true' : 'false');
        btnToggleBilingual.classList.toggle('active', active);
        if (labelToggleBilingual) labelToggleBilingual.textContent = active ? 'Aktif' : 'Mati';
        showToast(active ? 'Subtitle Terjemahan Aktif' : 'Subtitle Terjemahan Dimatikan');
        if (active && currentLyricsDoc) {
          checkAndTranslateLyrics(currentLyricsDoc);
        }
      });
    }

    // 3. Audio Spectrum Visualizer Loop
    let spectrumRaf = null;
    function initSpectrumVisualizer() {
      const canvas = document.getElementById('audioSpectrumCanvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');

      function drawFrame() {
        spectrumRaf = requestAnimationFrame(drawFrame);
        const lyricsView = document.getElementById('lyricsOverlay');
        if (!lyricsView || lyricsView.classList.contains('hidden') || !player.isPlaying) {
          return;
        }

        const freq = player.getFrequencyData();
        if (!freq) return;

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const bars = 48;
        const barWidth = (canvas.width / bars) - 2;
        const step = Math.floor(freq.length / bars);

        for (let i = 0; i < bars; i++) {
          const val = freq[i * step] || 0;
          const pct = val / 255;
          const barH = Math.max(2, pct * (canvas.height - 4));
          const x = i * (barWidth + 2);
          const y = canvas.height - barH;

          const grad = ctx.createLinearGradient(0, canvas.height, 0, y);
          grad.addColorStop(0, 'rgba(255, 61, 113, 0.3)');
          grad.addColorStop(0.5, 'rgba(157, 78, 221, 0.7)');
          grad.addColorStop(1, 'rgba(0, 245, 212, 0.9)');

          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.roundRect(x, y, barWidth, barH, [2, 2, 0, 0]);
          ctx.fill();
        }
      }
      drawFrame();
    }
    initSpectrumVisualizer();

    // 4. Playlist Importer Logic
    const btnOpenPlaylistImporter = document.getElementById('btnOpenPlaylistImporter');
    const modalImportPlaylist = document.getElementById('modalImportPlaylist');
    const btnClosePlaylistImporter = document.getElementById('btnClosePlaylistImporter');
    const btnCancelImport = document.getElementById('btnCancelImport');
    const btnExecuteImport = document.getElementById('btnExecuteImport');
    const inputImportPlaylistName = document.getElementById('inputImportPlaylistName');
    const textareaImportTracks = document.getElementById('textareaImportTracks');
    const importProgressBar = document.getElementById('importProgressBar');
    const importProgressFill = document.getElementById('importProgressFill');
    const importProgressPercent = document.getElementById('importProgressPercent');
    const importStatusText = document.getElementById('importStatusText');

    function togglePlaylistImporter(open) {
      if (!modalImportPlaylist) return;
      modalImportPlaylist.classList.toggle('open', open);
      if (open) {
        if (inputImportPlaylistName) inputImportPlaylistName.value = 'Playlist Impor ' + new Date().toLocaleDateString('id-ID');
        if (importProgressBar) importProgressBar.style.display = 'none';
      }
    }

    if (btnOpenPlaylistImporter) {
      btnOpenPlaylistImporter.addEventListener('click', () => togglePlaylistImporter(true));
    }
    if (btnClosePlaylistImporter) {
      btnClosePlaylistImporter.addEventListener('click', () => togglePlaylistImporter(false));
    }
    if (btnCancelImport) {
      btnCancelImport.addEventListener('click', () => togglePlaylistImporter(false));
    }

    if (btnExecuteImport) {
      btnExecuteImport.addEventListener('click', async () => {
        const name = (inputImportPlaylistName.value || '').trim() || 'Playlist Impor';
        const rawText = (textareaImportTracks.value || '').trim();
        if (!rawText) {
          showToast('Masukkan daftar lagu atau tautan');
          return;
        }

        // Create playlist
        const pId = 'pl_' + Date.now();
        const newPlaylist = {
          id: pId,
          name: name,
          description: 'Diimpor pada ' + new Date().toLocaleString('id-ID'),
          tracks: []
        };

        importProgressBar.style.display = 'block';
        btnExecuteImport.disabled = true;

        const lines = rawText.split('\n').map(l => l.trim()).filter(l => l.length > 0 && !l.startsWith('#'));
        let successCount = 0;

        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          const pct = Math.round(((i + 1) / lines.length) * 100);
          importProgressFill.style.width = pct + '%';
          importProgressPercent.textContent = pct + '%';
          importStatusText.textContent = `Mencari (${i + 1}/${lines.length}): ${line.substring(0, 30)}...`;

          try {
            const sRes = await fetch(`/api/search?q=${encodeURIComponent(line)}&filter=songs`);
            if (sRes.ok) {
              const sData = await sRes.json();
              const items = Array.isArray(sData) ? sData : (sData.tracks || sData.results || []);
              if (items.length > 0) {
                newPlaylist.tracks.push(items[0]);
                successCount++;
              }
            }
          } catch (e) {}
        }

        player.playlists.push(newPlaylist);
        player.savePlaylists();
        refreshSidebars();

        btnExecuteImport.disabled = false;
        togglePlaylistImporter(false);
        showToast(`Berhasil mengimpor ${successCount} dari ${lines.length} lagu ke playlist "${name}"!`);
        openPlaylistView(pId);
      });
    }

    // 5. Rushtify DJ Mix Hero Wire-up
    const asterDjPromptInput = document.getElementById('asterDjPromptInput');
    const btnRunAsterDj = document.getElementById('btnRunAsterDj');

    async function executeAsterDjMix(prompt) {
      if (!prompt) return;
      showToast(`Rushtify DJ: Meracik mix untuk "${prompt}"...`);

      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(prompt)}&filter=songs`);
        if (r.ok) {
          const data = await r.json();
          const tracks = Array.isArray(data) ? data : (data.tracks || data.results || []);
          if (tracks.length > 0) {
            player.queue = tracks;
            player.queueIndex = 0;
            player.playTrack(tracks[0]);
            renderStageQueue();
            renderQueue(player.queue, 0);
            showToast(`DJ Aster: Memutarkan mix "${prompt}" (${tracks.length} lagu)`);
            return;
          }
        }
      } catch (e) {}

      showToast('Gagal meracik mix. Coba gunakan prompt lain.');
    }

    if (btnRunAsterDj && asterDjPromptInput) {
      btnRunAsterDj.addEventListener('click', () => {
        executeAsterDjMix(asterDjPromptInput.value.trim());
      });

      asterDjPromptInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          executeAsterDjMix(asterDjPromptInput.value.trim());
        }
      });
    }

    document.querySelectorAll('.dj-mood-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const prompt = chip.dataset.prompt;
        if (prompt) {
          if (asterDjPromptInput) asterDjPromptInput.value = prompt;
          executeAsterDjMix(prompt);
        }
      });
    });

  
    // Wire up Playlist Filter Input & Clear button
    const playlistFilterInput = document.getElementById('playlistFilterInput');
    const btnClearPlaylistFilter = document.getElementById('btnClearPlaylistFilter');

    if (playlistFilterInput) {
      playlistFilterInput.addEventListener('input', () => {
        if (currentSelectedPlaylistId) {
          openPlaylistView(currentSelectedPlaylistId, playlistFilterInput.value);
        }
      });

      playlistFilterInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          playlistFilterInput.value = '';
          if (currentSelectedPlaylistId) {
            openPlaylistView(currentSelectedPlaylistId, '');
          }
        }
      });
    }

    if (btnClearPlaylistFilter && playlistFilterInput) {
      btnClearPlaylistFilter.addEventListener('click', () => {
        playlistFilterInput.value = '';
        btnClearPlaylistFilter.style.display = 'none';
        if (currentSelectedPlaylistId) {
          openPlaylistView(currentSelectedPlaylistId, '');
        }
        playlistFilterInput.focus();
      });
    }

    // Wire up Queue Filter Input
    const queueFilterInput = document.getElementById('queueFilterInput');
    const btnClearQueueFilter = document.getElementById('btnClearQueueFilter');

    if (queueFilterInput) {
      queueFilterInput.addEventListener('input', () => {
        const q = queueFilterInput.value.trim().toLowerCase();
        if (btnClearQueueFilter) btnClearQueueFilter.style.display = q ? 'flex' : 'none';
        const items = document.querySelectorAll('#queueUpcomingList .queue-item');
        items.forEach(it => {
          const title = it.querySelector('.queue-item-title')?.textContent?.toLowerCase() || '';
          const artist = it.querySelector('.queue-item-artist')?.textContent?.toLowerCase() || '';
          const match = !q || title.includes(q) || artist.includes(q);
          it.style.display = match ? 'flex' : 'none';
        });
      });

      queueFilterInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          queueFilterInput.value = '';
          if (btnClearQueueFilter) btnClearQueueFilter.style.display = 'none';
          document.querySelectorAll('#queueUpcomingList .queue-item').forEach(it => it.style.display = 'flex');
        }
      });
    }

    if (btnClearQueueFilter && queueFilterInput) {
      btnClearQueueFilter.addEventListener('click', () => {
        queueFilterInput.value = '';
        btnClearQueueFilter.style.display = 'none';
        document.querySelectorAll('#queueUpcomingList .queue-item').forEach(it => it.style.display = 'flex');
        queueFilterInput.focus();
      });
    }

  
    const btnMobileDockPlay = document.getElementById('btnMobileDockPlay');
    if (btnMobileDockPlay) {
      btnMobileDockPlay.innerHTML = Icons.play(14);
      btnMobileDockPlay.addEventListener('click', (e) => {
        e.stopPropagation();
        player.togglePlay();
      });
    }

    // =========================================================================
    // 12. RUSHTIFY CHORD MODE & MULTI-INSTRUMENT VISUALIZER
    // =========================================================================
    let currentChordsData = null;
    let currentChordInstrument = 'guitar';
    let currentTransposeSemitones = 0;
    let isPracticeModeActive = false;

    // Elements
    const btnOpenChords = document.getElementById('btnOpenChords');
    const btnToggleChordMode = document.getElementById('btnToggleChordMode');
    const chordModeBar = document.getElementById('chordModeBar');
    const chordInstrumentSelect = document.getElementById('chordInstrumentSelect');
    const btnPracticeMode = document.getElementById('btnPracticeMode');
    const chordTransposeVal = document.getElementById('chordTransposeVal');
    const btnTransposeDown = document.getElementById('btnTransposeDown');
    const btnTransposeUp = document.getElementById('btnTransposeUp');
    const btnChordTransposeReset = document.getElementById('btnChordTransposeReset');

    // Chord Diagram Popover Elements
    const chordDiagramPopover = document.getElementById('chordDiagramPopover');
    const chordPopoverTitle = document.getElementById('chordPopoverTitle');
    const chordPopoverFamily = document.getElementById('chordPopoverFamily');
    const btnCloseChordPopover = document.getElementById('btnCloseChordPopover');
    const chordPopoverSvgContainer = document.getElementById('chordPopoverSvgContainer');
    const chordPopoverNotes = document.getElementById('chordPopoverNotes');
    let selectedActiveChord = 'C';

    function getSongMultiChords(track, rawData) {
      const title = (track?.title || '').toLowerCase();
      const artist = (track?.artist || '').toLowerCase();

      // Sheila On 7 - "Dan" (Sesuai Chord Sheet Asli User)
      if (title.includes('dan') && (artist.includes('sheila') || artist.includes('so7') || title.includes('bila esok'))) {
        return {
          key: 'D',
          tempo: 84,
          strumming: 'D - D - U - U - D - U (Pop Ballad 4/4)',
          progression: ['D', 'C#m', 'Bm', 'A', 'E', 'F#m', 'G'],
          introTab: [
            "[Intro]",
            "",
            "Eb|-------2---3-----3-2-----|",
            "Bb|-----3---3---3-------3---|",
            "Gb|---2-----------2---------|",
            "Db|-0-----------------------|",
            "Ab|-------------------------|",
            "Eb|-------------------------|(x4)"
          ],
          tuning: "Half-Step Down (Eb-Bb-Gb-Db-Ab-Eb) / Standard D",
          lines: [
            { chords: ['D', 'C#m', 'Bm'], chord: 'D', text: 'Dan, bila esok datang kembali' },
            { chords: ['A'], chord: 'A', text: 'seperti sejak mula dimana kau bisa bercanda' },
            { chords: ['D', 'C#m', 'Bm'], chord: 'D', text: 'dan perlahan kau pun lupakan aku' },
            { chords: ['A', 'D'], chord: 'A', text: "mimpi burukmu dimana t'lah kutancapkan duri tajam" },
            { chords: ['C#m', 'Bm', 'E', 'F#m'], chord: 'C#m', text: 'kau pun menangis, menangis sedih, maafkan aku' },
            { chords: ['D', 'C#m', 'Bm', 'A'], chord: 'D', text: 'Dan, bukan maksudku, bukan inginku melukaimu' },
            { chords: ['D'], chord: 'D', text: 'Sadarkah kau di sini ku pun terluka' },
            { chords: ['C#m', 'Bm', 'E', 'F#m', 'E'], chord: 'C#m', text: 'melupakanmu, menepikanmu, maafkan aku' },
            { text: '[Chorus]' },
            { chords: ['A'], chord: 'A', text: 'Lupakanlah / Caci maki saja diriku' },
            { chords: ['C#m'], chord: 'C#m', text: 'bila itu bisa membuatmu' },
            { chords: ['Bm'], chord: 'Bm', text: 'kembali bersinar dan berpijar' },
            { chords: ['G', 'E'], chord: 'G', text: 'seperti dulu kala' },
            { chords: ['A'], chord: 'A', text: 'Caci maki saja diriku' },
            { chords: ['C#m'], chord: 'C#m', text: 'bila itu bisa membuatmu' },
            { chords: ['Bm'], chord: 'Bm', text: 'kembali bersinar dan berpijar' },
            { chords: ['G', 'E'], chord: 'G', text: 'seperti dulu kala' },
            { chords: ['D', 'C#m', 'Bm'], chord: 'D', text: 'Dan, bila esok datang kembali' },
            { chords: ['A'], chord: 'A', text: 'seperti sejak mula dimana kau bisa bercanda' }
          ]
        };
      }

      // Virgoun - "Surat Cinta Untuk Starla" (Sesuai Chord Sheet Asli User)
      if (title.includes('starla') || (artist.includes('virgoun') && title.includes('surat'))) {
        return {
          key: 'A',
          tempo: 78,
          strumming: 'D - D - U - U - D - U (Acoustic Fingerstyle 4/4)',
          progression: ['A', 'Bm', 'E', 'C#m', 'F#m', 'F#', 'B'],
          introTab: [
            "[Intro] F#m  B  F#m  B  F#m  B  E . . .",
            "Tuning: Standard E-A-D-G-B-e | Do = A"
          ],
          tuning: "Standard E-A-D-G-B-e | Do = A",
          lines: [
            { chords: ['F#m', 'B', 'E'], chord: 'F#m', text: '[Intro] F#m B F#m B F#m B E' },
            { chords: ['A'], chord: 'A', text: 'Betapa bahagianya hatiku saat' },
            { chords: ['Bm'], chord: 'Bm', text: 'Ku duduk berdua denganmu' },
            { chords: ['E'], chord: 'E', text: 'Berjalan bersamamu' },
            { chords: ['A'], chord: 'A', text: 'Menarilah denganku' },
            { chords: ['A'], chord: 'A', text: 'Namun bila hari ini adalah yang terakhir' },
            { chords: ['Bm'], chord: 'Bm', text: 'Namun ku tetap bahagia' },
            { chords: ['E'], chord: 'E', text: 'Selalu kusyukuri' },
            { chords: ['A'], chord: 'A', text: 'Begitulah adanya' },
            { chords: ['Bm', 'E'], chord: 'Bm', text: 'Namun bila kau ingin sendiri' },
            { chords: ['C#m', 'F#'], chord: 'C#m', text: 'Cepat cepatlah sampaikan kepadaku' },
            { chords: ['Bm', 'E'], chord: 'Bm', text: 'Agar ku tak berharap dan buat kau bersedih' },
            { chords: ['A', 'E'], chord: 'A', text: "Bila nanti saatnya t'lah tiba" },
            { chords: ['F#m', 'C#m'], chord: 'F#m', text: 'Kuingin kau menjadi istriku' },
            { chords: ['D', 'A'], chord: 'D', text: 'Berjalan dan menua bersamaku' },
            { chords: ['Bm', 'E', 'A'], chord: 'Bm', text: 'Hingga nanti di suatu hari' }
          ]
        };
      }

      // If rawData already has rich multi-chord lines, use it
      if (rawData && rawData.lines && rawData.lines.some(l => Array.isArray(l.chords) && l.chords.length > 1)) {
        if (rawData.intro_tab && !rawData.introTab) rawData.introTab = rawData.intro_tab;
        return rawData;
      }

      // Generate realistic multi-chord progression per line for any song
      const key = rawData?.key || 'C';
      const scaleMap = {
        'C': ['C', 'G', 'Am', 'Em', 'F', 'Dm'],
        'G': ['G', 'D', 'Em', 'Bm', 'C', 'Am'],
        'D': ['D', 'A', 'Bm', 'F#m', 'G', 'Em'],
        'A': ['A', 'E', 'F#m', 'C#m', 'D', 'Bm'],
        'E': ['E', 'B', 'C#m', 'G#m', 'A', 'F#m'],
        'F': ['F', 'C', 'Dm', 'Am', 'Bb', 'Gm']
      };
      const [c1, c2, c3, c4, c5, c6] = scaleMap[key] || scaleMap['C'];

      const generatedLines = [
        { chords: [c1, c2], chord: c1 },
        { chords: [c3, c4], chord: c3 },
        { chords: [c1, c6, c2], chord: c1 },
        { chords: [c5, c4], chord: c5 },
        { chords: [c3, c4], chord: c3 },
        { chords: [c2, c6, c4], chord: c2 },
        { chords: [c1, c4, c2], chord: c1 },
        { chords: [c3, c4], chord: c3 },
        { chords: [c1, c2, c3], chord: c1 },
        { chords: [c5, c4, c1], chord: c5 },
        { chords: [c1, c2], chord: c1 },
        { chords: [c3, c4], chord: c3 },
        { chords: [c1, c6, c2], chord: c1 },
        { chords: [c5, c4], chord: c5 },
        { chords: [c2, c5], chord: c2 },
        { chords: [c3, c4], chord: c3 },
        { chords: [c1, c4, c2], chord: c1 },
        { chords: [c3, c4, c1], chord: c3 }
      ];

      return {
        key,
        tempo: rawData?.tempo || 85,
        strumming: rawData?.strumming || 'Down - Down - Up - Up - Down - Up (4/4)',
        progression: rawData?.progression || [c1, c3, c5, c2],
        lines: generatedLines,
        introTab: rawData?.intro_tab || null
      };
    }

    async function loadChordsForTrack(track) {
      if (!track) return;
      try {
        let rawData = null;
        try {
          const res = await fetch(`/api/chords?title=${encodeURIComponent(track.title || '')}&artist=${encodeURIComponent(track.artist || '')}`);
          if (res.ok) rawData = await res.json();
        } catch (e) {}

        const data = getSongMultiChords(track, rawData);
        currentChordsData = data;
        lyricsEngine.setChordsData(data);
        if (aiContextChordBadge) {
          aiContextChordBadge.innerHTML = `${icons.guitar} Nada Dasar: ${data.key || 'C'}`;
        }
        if (data.lines?.[0]?.chords?.[0]) {
          selectedActiveChord = data.lines[0].chords[0];
          updateLiveInstrumentSimulator(selectedActiveChord, currentChordInstrument);
        }
      } catch (e) {
        console.warn('Failed to load chords for track:', e);
      }
    }

    function updateLiveInstrumentSimulator(chordName = selectedActiveChord, instrument = currentChordInstrument) {
      if (!chordName) return;
      selectedActiveChord = chordName;
      currentChordInstrument = instrument;
      const transposed = transposeChord(chordName, currentTransposeSemitones);
      const isMinor = transposed.includes('m') && !transposed.includes('maj');
      const is7th = transposed.includes('7');
      const familyName = isMinor ? 'Minor' : (is7th ? 'Dominant 7' : 'Mayor');
      const chordInfo = CHORD_DATABASE[transposed] || CHORD_DATABASE[transposed.replace(/[^A-G#b]/g, '')];
      const notesText = chordInfo?.notes ? `Komponen Nada: ${chordInfo.notes.join(' - ')}` : `Akor: ${transposed}`;

      // Update Live Visualizer in Chord Bar
      const liveVisChordName = document.getElementById('liveVisChordName');
      const liveVisChordFamily = document.getElementById('liveVisChordFamily');
      const liveVisInstLabel = document.getElementById('liveVisInstLabel');
      const liveVisNotes = document.getElementById('liveVisNotes');
      const liveVisDiagramContainer = document.getElementById('liveVisDiagramContainer');

      if (liveVisChordName) liveVisChordName.textContent = transposed;
      if (liveVisChordFamily) liveVisChordFamily.textContent = familyName;
      if (liveVisInstLabel) {
        const instNames = { guitar: 'Gitar (6 Senar)', piano: 'Piano (Tuts)', ukulele: 'Ukulele (4 Senar)', bass: 'Bass (4 Senar)' };
        liveVisInstLabel.textContent = `Simulasi: ${instNames[instrument] || 'Gitar'}`;
      }
      if (liveVisNotes) liveVisNotes.textContent = notesText;
      if (liveVisDiagramContainer) {
        liveVisDiagramContainer.innerHTML = renderChordSVG(transposed, instrument, false);
      }

      // AUTO-ACCOMPANIMENT: Play local instrument chord automatically in sync with song
      if (window.isAutoAccompanimentActive && window.instrumentStudio && player && player.audio && !player.audio.paused) {
        window.instrumentStudio.playChord(transposed, instrument);
      }

      // Update Live Visualizer Tabs
      document.querySelectorAll('.live-inst-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.inst === instrument);
      });

      // Also update floating popover if open
      if (chordPopoverTitle) chordPopoverTitle.textContent = transposed;
      if (chordPopoverFamily) chordPopoverFamily.textContent = familyName;
      if (chordPopoverNotes) chordPopoverNotes.textContent = notesText;
      document.querySelectorAll('.chord-tab').forEach(tab => {
        tab.classList.toggle('active', tab.dataset.inst === instrument);
      });
      if (chordPopoverSvgContainer) {
        chordPopoverSvgContainer.innerHTML = renderChordSVG(transposed, instrument, false);
      }
    }

    function showChordDiagram(chordName, instrument = currentChordInstrument) {
      updateLiveInstrumentSimulator(chordName, instrument);
      chordDiagramPopover.classList.remove('hidden');
    }

    function switchChordInstrument(inst) {
      const validInst = ['guitar', 'piano', 'ukulele', 'bass'].includes(inst) ? inst : 'guitar';
      currentChordInstrument = validInst;
      try {
        localStorage.setItem('rushtify_chord_instrument', validInst);
      } catch (e) {}
      if (chordInstrumentSelect) chordInstrumentSelect.value = validInst;
      lyricsEngine.setInstrument(validInst);
      updateLiveInstrumentSimulator(selectedActiveChord, validInst);
      showToast(`Instrumen Akor: ${validInst === 'guitar' ? 'Gitar (6 Senar)' : (validInst === 'piano' ? 'Piano (Tuts)' : (validInst === 'ukulele' ? 'Ukulele' : 'Bass'))}`);
    }

    lyricsEngine.onActiveChordChange = (chordName) => {
      updateLiveInstrumentSimulator(chordName, currentChordInstrument);
      if (typeof updateStudioActiveChord === 'function') updateStudioActiveChord(chordName);
    };

    lyricsEngine.onChordClick = (chordName) => {
      updateLiveInstrumentSimulator(chordName, currentChordInstrument);
      showChordDiagram(chordName, currentChordInstrument);
    };

    // Close popover
    if (btnCloseChordPopover) {
      btnCloseChordPopover.addEventListener('click', () => {
        chordDiagramPopover.classList.add('hidden');
      });
    }

    // Tab clicks in live visualizer & chord popover (Sync with dropdown & lyrics badges)
    document.querySelectorAll('.live-inst-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        switchChordInstrument(btn.dataset.inst);
      });
    });

    document.querySelectorAll('.chord-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        switchChordInstrument(tab.dataset.inst);
      });
    });

    // Instrument Select change (Sync with popover tabs & lyrics badges)
    if (chordInstrumentSelect) {
      chordInstrumentSelect.addEventListener('change', (e) => {
        switchChordInstrument(e.target.value);
      });
    }

    // Sync initial instrument setting on startup
    const storedInst = localStorage.getItem('rushtify_chord_instrument');
    currentChordInstrument = (storedInst && ['guitar', 'piano', 'ukulele', 'bass'].includes(storedInst)) ? storedInst : 'guitar';
    if (chordInstrumentSelect) chordInstrumentSelect.value = currentChordInstrument;
    if (lyricsEngine && lyricsEngine.settings) {
      lyricsEngine.settings.currentInstrument = currentChordInstrument;
      lyricsEngine.settings.showChords = false;
      lyricsEngine.settings.showNotAngka = false;
    }
    updateLiveInstrumentSimulator('D', currentChordInstrument);

    if (chordModeBar) chordModeBar.classList.add('hidden');
    if (btnToggleChordMode) btnToggleChordMode.classList.remove('highlight', 'active');
    if (btnOpenChords) btnOpenChords.classList.remove('highlight', 'active');

    function toggleChordMode() {
      const isShown = lyricsEngine.toggleChords();
      if (chordModeBar) chordModeBar.classList.toggle('hidden', !isShown);
      if (btnToggleChordMode) {
        btnToggleChordMode.classList.toggle('highlight', isShown);
        const lbl = document.getElementById('labelChordMode');
        if (lbl) lbl.textContent = isShown ? 'Tutup Akor' : 'Mode Akor';
      }
      if (btnOpenChords) btnOpenChords.classList.toggle('highlight', isShown);
      const labelMenu = document.getElementById('labelMenuChords');
      if (labelMenu) {
        labelMenu.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="m10 8 6 4-6 4V8z"/></svg> ${isShown ? 'Sembunyikan Mode Akor' : 'Tampilkan Mode Akor'}`;
      }
      if (isShown) {
        toggleLyrics(true);
        if (player.currentTrack && (!currentChordsData || currentChordsData.track_id !== player.currentTrack.id)) {
          loadChordsForTrack(player.currentTrack);
        }
        showToast('Mode Akor Aktif: Diagram tuts & fretboard gitar di lirik');
      } else {
        if (chordDiagramPopover) chordDiagramPopover.classList.add('hidden');
        showToast('Mode Akor Disembunyikan');
      }
    }

    if (btnOpenChords) btnOpenChords.addEventListener('click', toggleChordMode);
    if (btnToggleChordMode) btnToggleChordMode.addEventListener('click', toggleChordMode);

    const btnCloseChordBar = document.getElementById('btnCloseChordBar');
    if (btnCloseChordBar) {
      btnCloseChordBar.addEventListener('click', (e) => {
        e.stopPropagation();
        if (chordModeBar && !chordModeBar.classList.contains('hidden')) {
          toggleChordMode();
        }
      });
    }

    const btnMenuToggleChords = document.getElementById('btnMenuToggleChords');
    if (btnMenuToggleChords) {
      btnMenuToggleChords.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleChordMode();
      });
    }

    // =========================================================================
    // RUSHTIFY REWIND (RAPORT TAHUNAN INTERAKTIF + JEJAK PUTAR BERTANGGAL)
    // =========================================================================
    const btnOpenWrappedModal = document.getElementById('btnOpenWrappedModal');
    const modalRushtifyWrapped = document.getElementById('modalRushtifyWrapped');
    const wrappedTotalSongs = document.getElementById('wrappedTotalSongs');
    const wrappedTotalTime = document.getElementById('wrappedTotalTime');
    const wrappedTotalTimeUnit = document.getElementById('wrappedTotalTimeUnit');
    const wrappedUniqueSongs = document.getElementById('wrappedUniqueSongs');
    const wrappedUniqueArtists = document.getElementById('wrappedUniqueArtists');
    const wrappedTopArtist = document.getElementById('wrappedTopArtist');
    const wrappedTopArtistPlays = document.getElementById('wrappedTopArtistPlays');
    const wrappedArtistCover = document.getElementById('wrappedArtistCover');
    const wrappedHeroCover = document.getElementById('wrappedHeroCover');
    const wrappedTopTracksList = document.getElementById('wrappedTopTracksList');
    const wrappedHighlightTrack = document.getElementById('wrappedHighlightTrack');
    const wrappedHighlightArtist = document.getElementById('wrappedHighlightArtist');
    const wrappedMonthChart = document.getElementById('wrappedMonthChart');
    const wrappedFavoriteTime = document.getElementById('wrappedFavoriteTime');
    const wrappedFavoriteTimeSub = document.getElementById('wrappedFavoriteTimeSub');
    const wrappedFavoriteDay = document.getElementById('wrappedFavoriteDay');
    const wrappedStreak = document.getElementById('wrappedStreak');
    const wrappedArchetype = document.getElementById('wrappedArchetype');
    const wrappedArchetypeDesc = document.getElementById('wrappedArchetypeDesc');
    const wrappedGenreChips = document.getElementById('wrappedGenreChips');
    const wrappedBadges = document.getElementById('wrappedBadges');
    const wrappedQuote = document.getElementById('wrappedQuote');
    const wrappedHeroLine = document.getElementById('wrappedHeroLine');
    const wrappedTopGenreHero = document.getElementById('wrappedTopGenreHero');
    const wrappedYearSelect = document.getElementById('wrappedYearSelect');
    const wrappedHeaderYear = document.getElementById('wrappedHeaderYear');
    const wrappedYearLabel = document.getElementById('wrappedYearLabel');
    const wrappedHeroMinutes = document.getElementById('wrappedHeroMinutes');
    const wrappedScenes = document.getElementById('wrappedScenes');
    const wrappedSceneTabs = document.getElementById('wrappedSceneTabs');
    const wrappedStepDots = document.getElementById('wrappedStepDots');
    const wrappedSceneCounter = document.getElementById('wrappedSceneCounter');
    const btnWrappedPrev = document.getElementById('btnWrappedPrev');
    const btnWrappedNext = document.getElementById('btnWrappedNext');
    const btnShareWrappedCard = document.getElementById('btnShareWrappedCard');
    const btnExportWrapped = document.getElementById('btnExportWrapped');

    const REWIND_MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const REWIND_MONTH_LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const REWIND_DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    const REWIND_HOUR_BANDS = [
      { start: 5, end: 10, label: 'Pagi', detail: 'Awal hari yang tenang' },
      { start: 10, end: 15, label: 'Siang', detail: 'Teman aktivitas siangmu' },
      { start: 15, end: 19, label: 'Sore', detail: 'Transisi menuju senja' },
      { start: 19, end: 23, label: 'Malam', detail: 'Waktu emas mendengarkan' },
      { start: 23, end: 29, label: 'Tengah Malam', detail: 'Saat dunia mulai diam' }
    ];
    const REWIND_FALLBACK_TRACKS = [
      { id: 'We1eWWNAEXo', title: 'Tipu Daya', artist: 'The Panturas', duration: '3:12', thumbnail: 'https://i.ytimg.com/vi/We1eWWNAEXo/hqdefault.jpg' },
      { id: '9aN216-92S8', title: 'Satu Bulan', artist: 'Bernadya', duration: '3:20', thumbnail: 'https://i.ytimg.com/vi/9aN216-92S8/hqdefault.jpg' },
      { id: '2hQGfZiT96c', title: 'Dari Planet Lain', artist: 'Sal Priadi', duration: '3:48', thumbnail: 'https://i.ytimg.com/vi/2hQGfZiT96c/hqdefault.jpg' },
      { id: 'V1Pl8CzNzCw', title: 'Dan...', artist: 'Sheila On 7', duration: '4:45', thumbnail: 'https://i.ytimg.com/vi/V1Pl8CzNzCw/hqdefault.jpg' },
      { id: 'jUe8UOql_6Q', title: 'Komang', artist: 'Raim Laode', duration: '3:42', thumbnail: 'https://i.ytimg.com/vi/jUe8UOql_6Q/hqdefault.jpg' }
    ];

    let rewindSceneIndex = 0;
    let currentRewindStats = null;

    function rewindNumber(value) {
      return Number(value || 0).toLocaleString('id-ID');
    }

    function rewindEscape(value) {
      return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }

    function parseRewindDuration(value) {
      if (!value) return 0;
      if (typeof value === 'number' && Number.isFinite(value)) return value;
      const str = String(value).trim();
      if (/^[0-9]+$/.test(str)) return Number(str);
      const parts = str.split(':').map(Number);
      if (parts.some(Number.isNaN)) return 0;
      if (parts.length === 2) return parts[0] * 60 + parts[1];
      if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
      return 0;
    }

    function readRewindEvents() {
      try {
        const list = JSON.parse(localStorage.getItem('rushtify_listening_events') || '[]');
        return Array.isArray(list) ? list.filter(ev => ev && ev.title && ev.at && !Number.isNaN(new Date(ev.at).getTime())) : [];
      } catch (_) {
        return [];
      }
    }

    function rewindGenreOf(track) {
      const lower = (((track && track.title) || '') + ' ' + ((track && track.artist) || '')).toLowerCase();
      if (/lofi|lo-fi|chill|study|sleep|piano|instrumental|ambient/.test(lower)) return 'Lo-Fi & Instrumental';
      if (/jazz|swing|bossa|saxophone/.test(lower)) return 'Jazz & Soul';
      if (/dangdut|koplo|campursari/.test(lower)) return 'Dangdut Koplo';
      if (/anime|j-pop|jpop|yoasobi|vaundy|ado|yorushika|fujii kaze/.test(lower)) return 'Anime & J-Pop';
      if (/k-pop|kpop|blackpink|bts|twice|newjeans|ive|aespa/.test(lower)) return 'K-Pop';
      if (/rock|metal|punk|the panturas|slank|dewa 19|sheila on 7|efek rumah kaca|fourtwnty/.test(lower)) return 'Rock & Alternatif';
      if (/rnb|r&b|soul|frank ocean|daniel caesar|sza/.test(lower)) return 'R&B & Soul';
      if (/electronic|edm|remix|dj |house|techno|daft punk/.test(lower)) return 'Electronic';
      if (/tulus|bernadya|nadin|hindia|sal priadi|mahalini|raim laode|virgoun|tiara andini|lyodra|andmesh|rizky febian/.test(lower)) return 'Pop Indonesia';
      if (/coldplay|ed sheeran|taylor swift|bruno mars|billie eilish|ariana grande/.test(lower)) return 'Pop Internasional';
      return 'Pop & Lainnya';
    }

    function rewindHourBand(hour) {
      if (hour >= 23 || hour < 5) return REWIND_HOUR_BANDS[4];
      return REWIND_HOUR_BANDS.find(b => hour >= b.start && hour < b.end) || REWIND_HOUR_BANDS[3];
    }

    function buildRewindFallbackEvents(year) {
      const seen = new Set();
      const pool = [];
      [...(player.history || []), ...(player.favorites || [])].forEach(t => {
        if (!t || !t.title) return;
        const key = (t.id || (t.title + t.artist)).toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        pool.push(t);
      });
      if (pool.length < 3) {
        REWIND_FALLBACK_TRACKS.forEach(t => {
          if (!seen.has(t.id)) {
            seen.add(t.id);
            pool.push(t);
          }
        });
      }
      const now = new Date();
      const currentYear = now.getFullYear();
      const maxMonth = year === currentYear ? now.getMonth() : 11;
      const events = [];
      pool.slice(0, 32).forEach((track, ti) => {
        const plays = Math.max(1, Math.min(10, Number(player.playCounts && player.playCounts[track.id]) || 1));
        for (let j = 0; j < plays && events.length < 500; j++) {
          const month = maxMonth > 0 ? (ti * 3 + j * 2) % (maxMonth + 1) : 0;
          const day = Math.min(27, 3 + ((ti * 5 + j * 7) % 25));
          const hour = [8, 10, 13, 16, 19, 20, 21, 22][(ti + j) % 8];
          events.push({
            id: track.id || '',
            title: track.title,
            artist: track.artist || 'Artis Rushtify',
            duration: track.duration || '3:45',
            thumbnail: track.thumbnail || '',
            at: new Date(year, month, day, hour, (ti * 11) % 60).getTime()
          });
        }
      });
      return events;
    }

    function computeRewindStats(year) {
      const allEvents = readRewindEvents();
      const realEvents = allEvents.filter(ev => new Date(ev.at).getFullYear() === year);
      const usingFallback = realEvents.length === 0;
      const events = usingFallback ? buildRewindFallbackEvents(year) : realEvents;

      const songs = new Map();
      const artists = new Map();
      const genres = new Map();
      const months = new Array(12).fill(0);
      const hours = new Array(24).fill(0);
      const days = new Array(7).fill(0);
      const uniqueDays = new Set();
      let totalSeconds = 0;

      events.forEach((ev) => {
        const title = ev.title || 'Lagu tanpa judul';
        const artist = ev.artist || 'Artis tanpa nama';
        const songKey = (ev.id || (title + '|' + artist)).toLowerCase();
        const dur = parseRewindDuration(ev.duration) || 225;
        totalSeconds += dur;

        const song = songs.get(songKey) || { id: ev.id || '', title: title, artist: artist, thumbnail: ev.thumbnail || '', plays: 0, lastAt: 0 };
        song.plays += 1;
        song.lastAt = Math.max(song.lastAt, ev.at || 0);
        if (ev.thumbnail) song.thumbnail = ev.thumbnail;
        songs.set(songKey, song);

        const artistKey = artist.toLowerCase();
        const art = artists.get(artistKey) || { name: artist, plays: 0, thumbnail: ev.thumbnail || '', lastAt: 0 };
        art.plays += 1;
        art.lastAt = Math.max(art.lastAt, ev.at || 0);
        if (ev.thumbnail) art.thumbnail = ev.thumbnail;
        artists.set(artistKey, art);

        const genre = rewindGenreOf(ev);
        genres.set(genre, (genres.get(genre) || 0) + 1);

        const d = new Date(ev.at);
        if (!Number.isNaN(d.getTime())) {
          months[d.getMonth()] += 1;
          hours[d.getHours()] += 1;
          days[d.getDay()] += 1;
          uniqueDays.add(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'));
        }
      });

      const sortedSongs = [...songs.values()].sort((a, b) => b.plays - a.plays || b.lastAt - a.lastAt);
      const sortedArtists = [...artists.values()].sort((a, b) => b.plays - a.plays || b.lastAt - a.lastAt);
      const sortedGenres = [...genres.entries()].sort((a, b) => b[1] - a[1]);
      const genreTotal = sortedGenres.reduce((sum, g) => sum + g[1], 0) || 1;

      const topHour = hours.indexOf(Math.max(...hours));
      const topDay = days.indexOf(Math.max(...days));
      const hourBand = rewindHourBand(topHour);
      const topTrack = sortedSongs[0] || REWIND_FALLBACK_TRACKS[0];
      const topArtist = sortedArtists[0] || { name: topTrack.artist, plays: 1, thumbnail: topTrack.thumbnail };
      const totalMinutes = Math.max(1, Math.round(totalSeconds / 60));

      let bestStreak = uniqueDays.size > 0 ? 1 : 0;
      let runningStreak = 1;
      const sortedDates = [...uniqueDays].sort();
      for (let i = 1; i < sortedDates.length; i++) {
        const prev = new Date(sortedDates[i - 1] + 'T12:00:00');
        const cur = new Date(sortedDates[i] + 'T12:00:00');
        const diff = Math.round((cur - prev) / 86400000);
        if (diff === 1) runningStreak += 1;
        else runningStreak = 1;
        if (runningStreak > bestStreak) bestStreak = runningStreak;
      }

      const topGenre = sortedGenres[0] ? sortedGenres[0][0] : 'Pop & Lainnya';
      const topGenres = sortedGenres.slice(0, 4).map(entry => ({ label: entry[0], count: entry[1], percent: Math.round(entry[1] / genreTotal * 100) }));

      let archetype = { title: 'Penjelajah Melodi', desc: 'Kamu senang menjelajahi berbagai warna musik dan menemukan lagu baru di setiap sesi mendengarkan.' };
      if (topGenre === 'Pop Indonesia') archetype = { title: 'Penikmat Cerita', desc: 'Lirik dan melodi pop Indonesia adalah rumah bagimu. Kamu mendengarkan lagu seperti membaca cerita yang hidup.' };
      if (topGenre === 'Rock & Alternatif') archetype = { title: 'Arsitek Energi', desc: 'Distorsi gitar dan hentakan drum mengisi harimu. Kamu memakai musik untuk membangun energi dan melepas tekanan.' };
      if (topGenre === 'Anime & J-Pop') archetype = { title: 'Petualang Dunia Lain', desc: 'Kamu mendengar musik sebagai pintu menuju dunia lain. Setiap lagu terasa seperti adegan pembuka petualangan baru.' };
      if (topGenre === 'Electronic') archetype = { title: 'Arsitek Malam', desc: 'Sintesis dan denyut elektronik menemanimu saat kota melambat. Kamu menemukan ritme di tempat yang sunyi.' };
      if (topGenre === 'R&B & Soul') archetype = { title: 'Penikmat Rasa', desc: 'Kamu mendengar detail vokal dan ruang di antara nada. Musik adalah cara halus untuk merasakan lebih dalam.' };
      if (hourBand.label === 'Tengah Malam' || hourBand.label === 'Malam') {
        if (archetype.title === 'Penjelajah Melodi') archetype = { title: 'Penjelajah Malam', desc: 'Saat dunia mulai diam, kamu justru menemukan lagu-lagu yang paling jujur. Malam adalah panggung pribadimu.' };
      }

      const quotes = [
        'Setiap lagu adalah kamar kecil di dalam kepala yang selalu bisa kamu tinggali.',
        'Tahun ini kamu tidak sekadar mendengar musik, tapi menulis ulang memori dengannya.',
        'Ada lagu yang menyembunyikan satu tahun penuh di dalam tiga menitnya.',
        'Musik adalah tempat pulang yang tidak pernah tutup.'
      ];
      const quoteIndex = (year + topGenre.length) % quotes.length;

      const badges = [];
      if (bestStreak >= 3) badges.push({ icon: '🔥', label: 'Streak ' + bestStreak + ' hari' });
      if (songs.size >= 50) badges.push({ icon: '💎', label: 'Kolektor lagu' });
      if (artists.size >= 20) badges.push({ icon: '🧭', label: 'Penjelajah artis' });
      if (hourBand.label === 'Tengah Malam' || hourBand.label === 'Malam') badges.push({ icon: '🌙', label: 'Night listener' });
      if (topGenres.length >= 2) badges.push({ icon: '🌈', label: 'Multi-genre' });
      badges.push({ icon: '🎧', label: 'High-fidelity listener' });

      return {
        year: year,
        events: events,
        usingFallback: usingFallback,
        totalPlays: events.length,
        totalMinutes: totalMinutes,
        totalSeconds: totalSeconds,
        uniqueSongs: songs.size,
        uniqueArtists: artists.size,
        topTrack: topTrack,
        topArtist: topArtist,
        topArtistPlays: topArtist.plays,
        topTracks: sortedSongs.slice(0, 5),
        topGenres: topGenres,
        topGenre: topGenre,
        monthCounts: months,
        hourBand: hourBand,
        topHour: topHour,
        favoriteDay: REWIND_DAYS[topDay] || 'Jumat',
        streak: bestStreak,
        archetype: archetype,
        quote: quotes[quoteIndex],
        badges: badges
      };
    }

    function populateRewindYears() {
      if (!wrappedYearSelect) return;
      const years = new Set([new Date().getFullYear()]);
      readRewindEvents().forEach(ev => {
        const d = new Date(ev.at);
        if (!Number.isNaN(d.getTime())) years.add(d.getFullYear());
      });
      const list = [...years].sort((a, b) => b - a);
      const previous = wrappedYearSelect.value;
      wrappedYearSelect.innerHTML = list.map(y => '<option value="' + y + '">Tahun ' + y + '</option>').join('');
      const target = previous && list.map(String).includes(previous) ? previous : String(list[0]);
      wrappedYearSelect.value = target;
    }

    function renderRewind(stats) {
      currentRewindStats = stats;
      if (wrappedYearLabel) wrappedYearLabel.textContent = 'Raport musik tahun ' + stats.year + (stats.usingFallback ? ' · perkiraan dari riwayat' : '');
      if (wrappedHeaderYear) wrappedHeaderYear.textContent = stats.year;
      if (wrappedHeroMinutes) wrappedHeroMinutes.textContent = rewindNumber(stats.totalMinutes);
      if (wrappedTotalSongs) wrappedTotalSongs.textContent = rewindNumber(stats.totalPlays);
      if (wrappedTotalTime) {
        const hours = Math.floor(stats.totalMinutes / 60);
        const mins = stats.totalMinutes % 60;
        wrappedTotalTime.textContent = hours > 0 ? (hours + (mins > 0 ? ',' + String(mins).padStart(2, '0') : '')) : rewindNumber(mins);
        if (wrappedTotalTimeUnit) wrappedTotalTimeUnit.textContent = hours > 0 ? 'jam' : 'menit';
      }
      if (wrappedUniqueSongs) wrappedUniqueSongs.textContent = rewindNumber(stats.uniqueSongs);
      if (wrappedUniqueArtists) wrappedUniqueArtists.textContent = rewindNumber(stats.uniqueArtists);
      if (wrappedTopArtist) wrappedTopArtist.textContent = stats.topArtist.name;
      if (wrappedTopArtistPlays) wrappedTopArtistPlays.textContent = rewindNumber(stats.topArtistPlays) + ' kali diputar · menemani momen terbaikmu';
      if (wrappedHighlightTrack) wrappedHighlightTrack.textContent = stats.topTrack.title;
      if (wrappedHighlightArtist) wrappedHighlightArtist.textContent = stats.topTrack.artist;
      if (wrappedTopGenreHero) wrappedTopGenreHero.textContent = stats.topGenre + ' · ' + (stats.topGenres[0] ? stats.topGenres[0].percent : 0) + '%';
      if (wrappedHeroLine) wrappedHeroLine.textContent = 'Kamu memutar ' + rewindNumber(stats.totalPlays) + ' lagu dari ' + rewindNumber(stats.uniqueArtists) + ' artis. ' + stats.topArtist.name + ' paling sering menemanimu.';
      if (wrappedFavoriteTime) wrappedFavoriteTime.textContent = stats.hourBand.label;
      if (wrappedFavoriteTimeSub) wrappedFavoriteTimeSub.textContent = stats.hourBand.detail + ' · sekitar pukul ' + String(stats.topHour).padStart(2, '0') + ':00';
      if (wrappedFavoriteDay) wrappedFavoriteDay.textContent = stats.favoriteDay;
      if (wrappedStreak) wrappedStreak.textContent = rewindNumber(stats.streak) + ' hari';
      if (wrappedArchetype) wrappedArchetype.textContent = stats.archetype.title;
      if (wrappedArchetypeDesc) wrappedArchetypeDesc.textContent = stats.archetype.desc;
      if (wrappedQuote) wrappedQuote.innerHTML = '&ldquo;' + rewindEscape(stats.quote) + '&rdquo;';

      if (wrappedMonthChart) {
        const max = Math.max(...stats.monthCounts, 1);
        wrappedMonthChart.innerHTML = stats.monthCounts.map((count, idx) => {
          const height = Math.max(5, Math.round(count / max * 100));
          return '<div class="rewind-bar-col" title="' + REWIND_MONTH_LONG[idx] + ': ' + count + ' lagu"><span class="rewind-bar-value">' + (count || '') + '</span><span class="rewind-bar" style="height:' + height + '%;"></span><span class="rewind-bar-label">' + REWIND_MONTH_SHORT[idx] + '</span></div>';
        }).join('');
      }

      if (wrappedGenreChips) {
        wrappedGenreChips.innerHTML = stats.topGenres.length
          ? stats.topGenres.map(g => '<span class="rewind-genre"><span>' + rewindEscape(g.label) + '</span><strong>' + g.percent + '%</strong></span>').join('')
          : '<span class="rewind-genre"><span>Belum ada genre</span><strong>0%</strong></span>';
      }

      if (wrappedBadges) {
        wrappedBadges.innerHTML = stats.badges.map(b => '<span class="rewind-badge"><span>' + b.icon + '</span>' + rewindEscape(b.label) + '</span>').join('');
      }

      if (wrappedTopTracksList) {
        if (!stats.topTracks.length) {
          wrappedTopTracksList.innerHTML = '<div class="rewind-empty-row">Belum ada cukup data. Putar beberapa lagu dulu, ya.</div>';
        } else {
          wrappedTopTracksList.innerHTML = stats.topTracks.map((track, idx) =>
            '<div class="rewind-track-row"><span class="rewind-track-rank">' + String(idx + 1).padStart(2, '0') + '</span><img class="rewind-track-cover" data-rewind-track="' + idx + '" src="' + rewindEscape(track.thumbnail || '/icon-512.png') + '" alt="" loading="lazy"><div class="rewind-track-text"><strong>' + rewindEscape(track.title) + '</strong><span>' + rewindEscape(track.artist) + '</span></div><span class="rewind-track-plays">' + rewindNumber(track.plays) + '×</span></div>'
          ).join('');
          wrappedTopTracksList.querySelectorAll('[data-rewind-track]').forEach(img => {
            applyTrackThumbnail(img, stats.topTracks[Number(img.dataset.rewindTrack)]);
          });
        }
      }

      applyTrackThumbnail(wrappedHeroCover, stats.topTrack);
      applyTrackThumbnail(wrappedArtistCover, { title: stats.topArtist.name, artist: stats.topArtist.name, thumbnail: stats.topArtist.thumbnail || stats.topTrack.thumbnail });
    }

    function setRewindScene(index) {
      const scenes = wrappedScenes ? wrappedScenes.querySelectorAll('.rewind-scene') : [];
      const total = scenes.length || 4;
      rewindSceneIndex = Math.max(0, Math.min(total - 1, index));
      scenes.forEach(scene => scene.classList.toggle('active', Number(scene.dataset.rewindScene) === rewindSceneIndex));
      if (wrappedSceneTabs) wrappedSceneTabs.querySelectorAll('[data-rewind-scene]').forEach(btn => {
        const active = Number(btn.dataset.rewindScene) === rewindSceneIndex;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      if (wrappedStepDots) wrappedStepDots.querySelectorAll('[data-rewind-scene]').forEach(btn => {
        btn.classList.toggle('active', Number(btn.dataset.rewindScene) === rewindSceneIndex);
      });
      if (wrappedSceneCounter) wrappedSceneCounter.textContent = (rewindSceneIndex + 1) + ' / ' + total;
      if (btnWrappedPrev) btnWrappedPrev.disabled = rewindSceneIndex === 0;
      if (btnWrappedNext) btnWrappedNext.disabled = rewindSceneIndex === total - 1;
    }

    function renderRewindForYear(year) {
      const stats = computeRewindStats(Number(year) || new Date().getFullYear());
      renderRewind(stats);
      setRewindScene(0);
    }

    function openRushtifyWrapped() {
      populateRewindYears();
      renderRewindForYear(wrappedYearSelect ? wrappedYearSelect.value : new Date().getFullYear());
      if (modalRushtifyWrapped) {
        modalRushtifyWrapped.classList.add('show', 'open');
        const backdrop = document.getElementById('modalBackdrop');
        if (backdrop) backdrop.classList.add('show', 'open');
      }
    }

    if (btnOpenWrappedModal) {
      btnOpenWrappedModal.addEventListener('click', (e) => {
        e.stopPropagation();
        openRushtifyWrapped();
      });
    }

    if (wrappedYearSelect) {
      wrappedYearSelect.addEventListener('change', () => renderRewindForYear(wrappedYearSelect.value));
    }
    if (wrappedSceneTabs) {
      wrappedSceneTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-rewind-scene]');
        if (btn) setRewindScene(Number(btn.dataset.rewindScene));
      });
    }
    if (wrappedStepDots) {
      wrappedStepDots.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-rewind-scene]');
        if (btn) setRewindScene(Number(btn.dataset.rewindScene));
      });
    }
    if (btnWrappedPrev) btnWrappedPrev.addEventListener('click', () => setRewindScene(rewindSceneIndex - 1));
    if (btnWrappedNext) btnWrappedNext.addEventListener('click', () => setRewindScene(rewindSceneIndex + 1));

    document.addEventListener('keydown', (e) => {
      if (!modalRushtifyWrapped || !modalRushtifyWrapped.classList.contains('open')) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); setRewindScene(rewindSceneIndex + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); setRewindScene(rewindSceneIndex - 1); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeModals(); }
    }, true);

    if (btnShareWrappedCard) {
      btnShareWrappedCard.addEventListener('click', () => {
        const s = currentRewindStats;
        if (!s) return;
        const shareText = '🎵 Rushtify Rewind ' + s.year + '\n- Total diputar: ' + s.totalPlays + ' lagu\n- Waktu mendengar: ' + s.totalMinutes + ' menit\n- Artis teratas: ' + s.topArtist.name + ' (' + s.topArtistPlays + 'x)\n- Lagu teratas: ' + s.topTrack.title + '\n- Genre favorit: ' + s.topGenre + '\n- Kepribadian musik: ' + s.archetype.title + '\n\nDibuat dengan Rushtify High-Fidelity Audio Core.';
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(shareText).then(() => showToast('Ringkasan Rewind disalin ke clipboard!')).catch(() => {});
        } else {
          showToast('Ringkasan Rewind siap dibagikan!');
        }
      });
    }

    function exportRewindPoster() {
      const s = currentRewindStats;
      if (!s) return;
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1350;
      const ctx = canvas.getContext('2d');
      if (!ctx) { showToast('Browser tidak mendukung ekspor poster'); return; }
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--md-sys-color-primary').trim() || '#1ed760';
      const bg = ctx.createLinearGradient(0, 0, 1080, 1350);
      bg.addColorStop(0, '#070a0f');
      bg.addColorStop(0.55, '#111722');
      bg.addColorStop(1, '#080b10');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 1080, 1350);

      ctx.globalAlpha = 0.28;
      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.arc(940, 170, 340, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(100, 1200, 360, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;

      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.font = '700 24px Inter, sans-serif';
      ctx.fillText('RUSHTIFY', 70, 84);
      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      ctx.font = '500 20px Inter, sans-serif';
      ctx.fillText('RAPORT TAHUNAN', 70, 116);

      ctx.fillStyle = '#ffffff';
      ctx.font = '800 82px Outfit, sans-serif';
      ctx.fillText('REWIND ' + s.year, 70, 235);

      ctx.fillStyle = accent;
      ctx.font = '800 150px Outfit, sans-serif';
      ctx.fillText(rewindNumber(s.totalMinutes), 70, 410);
      ctx.fillStyle = 'rgba(255,255,255,0.64)';
      ctx.font = '600 30px Inter, sans-serif';
      ctx.fillText('menit mendengarkan', 74, 455);

      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(70, 505, 940, 1);

      const metrics = [
        [rewindNumber(s.totalPlays), 'lagu diputar'],
        [rewindNumber(s.uniqueArtists), 'artis'],
        [rewindNumber(s.streak) + ' hari', 'streak terbaik']
      ];
      metrics.forEach((st, i) => {
        const x = 70 + i * 320;
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 54px Outfit, sans-serif';
        ctx.fillText(st[0], x, 590);
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.font = '500 22px Inter, sans-serif';
        ctx.fillText(st[1], x, 623);
      });

      ctx.fillStyle = 'rgba(255,255,255,0.38)';
      ctx.font = '700 20px Inter, sans-serif';
      ctx.fillText('ARTIS TERATAS', 70, 720);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 44px Outfit, sans-serif';
      ctx.fillText(s.topArtist.name, 70, 770);
      ctx.fillStyle = 'rgba(255,255,255,0.38)';
      ctx.font = '700 20px Inter, sans-serif';
      ctx.fillText('LAGU TERATAS', 70, 830);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 34px Outfit, sans-serif';
      const trackTitle = s.topTrack.title.length > 38 ? s.topTrack.title.slice(0, 37) + '...' : s.topTrack.title;
      ctx.fillText(trackTitle, 70, 872);

      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(70, 930, 940, 1);
      ctx.fillStyle = 'rgba(255,255,255,0.38)';
      ctx.font = '700 20px Inter, sans-serif';
      ctx.fillText('5 LAGU PALING SERING DIPUTAR', 70, 985);
      s.topTracks.slice(0, 5).forEach((tr, i) => {
        ctx.fillStyle = 'rgba(255,255,255,0.52)';
        ctx.font = '700 22px Inter, sans-serif';
        ctx.fillText(String(i + 1).padStart(2, '0'), 70, 1040 + i * 43);
        ctx.fillStyle = 'rgba(255,255,255,0.86)';
        ctx.font = '600 24px Inter, sans-serif';
        const label = tr.title + ' - ' + tr.artist;
        ctx.fillText(label.length > 52 ? label.slice(0, 51) + '...' : label, 120, 1040 + i * 43);
      });

      ctx.fillStyle = accent;
      ctx.font = '700 22px Inter, sans-serif';
      ctx.fillText(s.archetype.title.toUpperCase(), 70, 1292);
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.font = '500 18px Inter, sans-serif';
      ctx.fillText('Rushtify High-Fidelity Audio Core · #RushtifyRewind', 70, 1330);

      canvas.toBlob((blob) => {
        if (!blob) { showToast('Gagal membuat poster'); return; }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'Rushtify-Rewind-' + s.year + '.png';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1200);
        showToast('Poster Rewind berhasil diunduh!');
      }, 'image/png');
    }

    if (btnExportWrapped) btnExportWrapped.addEventListener('click', exportRewindPoster);

    // Practice Mode (Auto-hide music, leave vocal)
    if (btnPracticeMode) {
      btnPracticeMode.addEventListener('click', () => {
        isPracticeModeActive = !isPracticeModeActive;
        player.enablePracticeChordMode(isPracticeModeActive);
        btnPracticeMode.classList.toggle('active', isPracticeModeActive);
        const practiceLabel = document.getElementById('practiceLabel');
        if (isPracticeModeActive) {
          if (practiceLabel) practiceLabel.textContent = 'Mode Latihan: AKTIF (Vokal Saja)';
          showToast(' Mode Latihan: Musik diredam otomatis, vokal dipertahankan!');
        } else {
          if (practiceLabel) practiceLabel.textContent = 'Mode Latihan: Vokal Saja';
          showToast('Mode Latihan nonaktif: Aransemen musik normal kembali');
        }
      });
    }

    // Transpose Buttons (Chord Mode)
    function updateChordTransposeUI() {
      chordTransposeVal.textContent = (currentTransposeSemitones > 0 ? `+${currentTransposeSemitones}` : `${currentTransposeSemitones}`);
      player.setPitchTranspose(currentTransposeSemitones);
      if (player.currentTrack) {
        loadChordsForTrack(player.currentTrack);
      }
      if (!chordDiagramPopover.classList.contains('hidden')) {
        showChordDiagram(selectedActiveChord, currentChordInstrument);
      }
      showToast(`Transpose akor & nada: ${currentTransposeSemitones > 0 ? '+' : ''}${currentTransposeSemitones} semitone`);
    }

    if (btnTransposeUp) {
      btnTransposeUp.addEventListener('click', () => {
        if (currentTransposeSemitones < 6) {
          currentTransposeSemitones++;
          updateChordTransposeUI();
        }
      });
    }

    if (btnTransposeDown) {
      btnTransposeDown.addEventListener('click', () => {
        if (currentTransposeSemitones > -6) {
          currentTransposeSemitones--;
          updateChordTransposeUI();
        }
      });
    }

    if (btnChordTransposeReset) {
      btnChordTransposeReset.addEventListener('click', () => {
        currentTransposeSemitones = 0;
        updateChordTransposeUI();
      });
    }

    // DUET MODE TOGGLE
    const btnToggleDuetMode = document.getElementById('btnToggleDuetMode');
    const labelDuetMode = document.getElementById('labelDuetMode');
    if (btnToggleDuetMode) {
      btnToggleDuetMode.addEventListener('click', () => {
        const nextMode = lyricsEngine.toggleDuetMode();
        let modeLabel = 'Otomatis';
        if (nextMode === 'on') modeLabel = 'Aktif (Kiri, Kanan & Tengah)';
        else if (nextMode === 'off') modeLabel = 'Nonaktif (Normal)';
        
        if (labelDuetMode) labelDuetMode.textContent = `Mode Duet: ${modeLabel}`;
        btnToggleDuetMode.classList.toggle('highlight', nextMode !== 'off');
        showToast(`Mode Duet: ${modeLabel}`);
      });
    }

    // NOT ANGKA (SOLFÈGE 1 2 3 4 5 6 7) TOGGLE
    const btnToggleNotAngka = document.getElementById('btnToggleNotAngka');
    const btnToggleNotAngkaBar = document.getElementById('btnToggleNotAngkaBar');
    const labelNotAngka = document.getElementById('labelNotAngka');

    function toggleNotAngkaAction() {
      const active = lyricsEngine.toggleNotAngka();
      if (labelNotAngka) labelNotAngka.textContent = `Not Angka: ${active ? 'Aktif' : 'Nonaktif'}`;
      if (btnToggleNotAngka) btnToggleNotAngka.classList.toggle('highlight', active);
      if (btnToggleNotAngkaBar) btnToggleNotAngkaBar.classList.toggle('active', active);
      showToast(active ? 'Not Angka (1 2 3 4 5 6 7) di Atas Kata Aktif!' : 'Not Angka Dinonaktifkan');
    }

    if (btnToggleNotAngka) btnToggleNotAngka.addEventListener('click', toggleNotAngkaAction);
    if (btnToggleNotAngkaBar) btnToggleNotAngkaBar.addEventListener('click', toggleNotAngkaAction);

    // =========================================================================
    // 13. MULTI-STEM SEPARATOR & MIXER MODAL
    // =========================================================================
    const modalStemMixer = document.getElementById('modalStemMixer');
    const btnCloseStemMixer = document.getElementById('btnCloseStemMixer');
    const btnOpenStemMixer = document.getElementById('btnOpenStemMixer');
    const btnOpenStemMixerFromBar = document.getElementById('btnOpenStemMixerFromBar');
    const sliderStemVocal = document.getElementById('sliderStemVocal');
    const sliderStemGuitar = document.getElementById('sliderStemGuitar');
    const sliderStemBass = document.getElementById('sliderStemBass');
    const sliderStemDrum = document.getElementById('sliderStemDrum');
    const valStemVocal = document.getElementById('valStemVocal');
    const valStemGuitar = document.getElementById('valStemGuitar');
    const valStemBass = document.getElementById('valStemBass');
    const valStemDrum = document.getElementById('valStemDrum');
    const btnResetStems = document.getElementById('btnResetStems');
    const btnApplyStems = document.getElementById('btnApplyStems');

    function openStemMixer() {
      modalStemMixer.classList.remove('hidden');
    }
    function closeStemMixer() {
      modalStemMixer.classList.add('hidden');
    }

    if (btnOpenStemMixer) btnOpenStemMixer.addEventListener('click', openStemMixer);
    if (btnOpenStemMixerFromBar) btnOpenStemMixerFromBar.addEventListener('click', openStemMixer);
    if (btnCloseStemMixer) btnCloseStemMixer.addEventListener('click', closeStemMixer);

    const sliderVolumeBooster = document.getElementById('sliderVolumeBooster');
    const valVolumeBooster = document.getElementById('valVolumeBooster');

    function syncStemSlidersToAudio() {
      const vocal = parseInt(sliderStemVocal.value, 10);
      const guitar = parseInt(sliderStemGuitar.value, 10);
      const bass = parseInt(sliderStemBass.value, 10);
      const drum = parseInt(sliderStemDrum.value, 10);
      const boosterVal = sliderVolumeBooster ? parseInt(sliderVolumeBooster.value, 10) : 100;

      valStemVocal.textContent = vocal > 100 ? `${vocal}% (Dominan)` : `${vocal}%`;
      valStemGuitar.textContent = `${guitar}%`;
      valStemBass.textContent = `${bass}%`;
      valStemDrum.textContent = `${drum}%`;
      if (valVolumeBooster) {
        valVolumeBooster.textContent = boosterVal > 100 ? `${boosterVal}% (Super Boost)` : '100% (Normal)';
      }

      player.setCustomStems({ vocal, guitar, bass, drum });
      if (player.setVolumeBooster) {
        player.setVolumeBooster(boosterVal / 100.0);
      }
    }

    [sliderStemVocal, sliderStemGuitar, sliderStemBass, sliderStemDrum, sliderVolumeBooster].forEach(slider => {
      if (slider) {
        slider.addEventListener('input', syncStemSlidersToAudio);
      }
    });

    // Stem Presets
    document.querySelectorAll('.stem-preset-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('.stem-preset-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        const p = chip.dataset.preset;
        if (p === 'original') {
          sliderStemVocal.value = 100;
          sliderStemGuitar.value = 100;
          sliderStemBass.value = 100;
          sliderStemDrum.value = 100;
          if (sliderVolumeBooster) sliderVolumeBooster.value = 100;
        } else if (p === 'vocalboost') {
          sliderStemVocal.value = 200; // 200% Vocal Boost!
          sliderStemGuitar.value = 75;
          sliderStemBass.value = 60;
          sliderStemDrum.value = 70;
          if (sliderVolumeBooster) sliderVolumeBooster.value = 100;
        } else if (p === 'loudboost') {
          sliderStemVocal.value = 100;
          sliderStemGuitar.value = 100;
          sliderStemBass.value = 100;
          sliderStemDrum.value = 100;
          if (sliderVolumeBooster) sliderVolumeBooster.value = 300; // 300% Super Loud Audio!
        } else if (p === 'practice') {
          sliderStemVocal.value = 100;
          sliderStemGuitar.value = 10;
          sliderStemBass.value = 15;
          sliderStemDrum.value = 25;
          if (sliderVolumeBooster) sliderVolumeBooster.value = 100;
        } else if (p === 'karaoke') {
          sliderStemVocal.value = 0;
          sliderStemGuitar.value = 100;
          sliderStemBass.value = 100;
          sliderStemDrum.value = 100;
          if (sliderVolumeBooster) sliderVolumeBooster.value = 100;
        } else if (p === 'acoustic') {
          sliderStemVocal.value = 100;
          sliderStemGuitar.value = 100;
          sliderStemBass.value = 25;
          sliderStemDrum.value = 15;
          if (sliderVolumeBooster) sliderVolumeBooster.value = 100;
        } else if (p === 'bassboost') {
          sliderStemVocal.value = 100;
          sliderStemGuitar.value = 80;
          sliderStemBass.value = 150;
          sliderStemDrum.value = 100;
          if (sliderVolumeBooster) sliderVolumeBooster.value = 100;
        }
        syncStemSlidersToAudio();
      });
    });

    if (btnResetStems) {
      btnResetStems.addEventListener('click', () => {
        sliderStemVocal.value = 100;
        sliderStemGuitar.value = 100;
        sliderStemBass.value = 100;
        sliderStemDrum.value = 100;
        if (sliderVolumeBooster) sliderVolumeBooster.value = 100;
        syncStemSlidersToAudio();
        showToast('Stem mixer direset ke pengaturan default 100%');
      });
    }

    if (btnApplyStems) {
      btnApplyStems.addEventListener('click', () => {
        syncStemSlidersToAudio();
        closeStemMixer();
        showToast('Pengaturan Multi-Stem diterapkan!');
      });
    }

    // HTDemucs 6-Stems AI Separation Trigger & Status
    const btnTriggerAiStems = document.getElementById('btnTriggerAiStems');
    const aiStemBadge = document.getElementById('aiStemBadge');
    const aiStemProgressBar = document.getElementById('aiStemProgressBar');
    const aiStemStatusText = document.getElementById('aiStemStatusText');

    async function checkAiStemsStatus() {
      const track = player.currentTrack;
      if (!track || !track.id) return;
      try {
        const res = await fetch(`/api/stems/status?id=${encodeURIComponent(track.id)}`);
        if (res.ok) {
          const data = await res.json();
          if (data.status === 'ready') {
            if (aiStemBadge) {
              aiStemBadge.textContent = '6-Stem AI Siap!';
              aiStemBadge.style.background = 'rgba(16, 185, 129, 0.2)';
              aiStemBadge.style.color = '#34d399';
            }
            if (aiStemProgressBar) aiStemProgressBar.style.display = 'none';
            if (aiStemStatusText) aiStemStatusText.textContent = 'Model HTDemucs 6s aktif: Jalur vokal, drum, bass, gitar, piano, dan synth terisolasi 100%.';
            if (btnTriggerAiStems) btnTriggerAiStems.innerHTML = '<span> Ekstraksi Selesai</span>';
          }
        }
      } catch (e) {}
    }

    if (btnTriggerAiStems) {
      btnTriggerAiStems.addEventListener('click', async () => {
        const track = player.currentTrack;
        if (!track || !track.id) {
          showToast('Pilih dan putar lagu terlebih dahulu untuk memisahkan stem!');
          return;
        }

        btnTriggerAiStems.disabled = true;
        btnTriggerAiStems.innerHTML = '<span> Memproses AI...</span>';
        if (aiStemBadge) {
          aiStemBadge.textContent = 'Memproses...';
          aiStemBadge.style.background = 'rgba(245, 158, 11, 0.2)';
          aiStemBadge.style.color = '#fbbf24';
        }
        if (aiStemProgressBar) aiStemProgressBar.style.display = 'block';
        if (aiStemStatusText) aiStemStatusText.textContent = 'Sedang menjalankan pemisahan neural HTDemucs 6s di background...';

        try {
          const res = await fetch(`/api/stems/separate?id=${encodeURIComponent(track.id)}&title=${encodeURIComponent(track.title || '')}&artist=${encodeURIComponent(track.artist || '')}`);
          const data = await res.json();
          showToast(data.message || 'Pemisahan 6-Stem AI dimulai');

          let checkCount = 0;
          const pollInterval = setInterval(async () => {
            checkCount++;
            try {
              const sRes = await fetch(`/api/stems/status?id=${encodeURIComponent(track.id)}`);
              if (sRes.ok) {
                const sData = await sRes.json();
                if (sData.status === 'ready' || checkCount > 15) {
                  clearInterval(pollInterval);
                  btnTriggerAiStems.disabled = false;
                  checkAiStemsStatus();
                  showToast('6-Stem AI HTDemucs berhasil diproses!');
                }
              }
            } catch (err) {}
          }, 3000);
        } catch (e) {
          btnTriggerAiStems.disabled = false;
          btnTriggerAiStems.innerHTML = '<span>⚡ Ekstrak 6-Stem AI</span>';
          showToast('Menggunakan DSP Separator Realtime');
        }
      });
    }

    // Connect opening stem mixer to status check
    const origOpenStemMixer = openStemMixer;
    openStemMixer = function() {
      if (typeof origOpenStemMixer === 'function') origOpenStemMixer();
      checkAiStemsStatus();
    };

    // =========================================================================
    // 14. DUCKAI & LOCAL MUSIC DATASET ASSISTANT
    // =========================================================================
    const drawerMusicAi = document.getElementById('drawerMusicAi');
    const btnOpenAiChat = document.getElementById('btnOpenAiChat');
    const btnOpenAiFromLyrics = document.getElementById('btnOpenAiFromLyrics');
    const btnCloseAiDrawer = document.getElementById('btnCloseAiDrawer');
    const aiChatFeed = document.getElementById('aiChatFeed');
    const aiChatForm = document.getElementById('aiChatForm');
    const inputAiMessage = document.getElementById('inputAiMessage');
    const aiContextCover = document.getElementById('aiContextCover');
    const aiContextTitle = document.getElementById('aiContextTitle');
    const aiContextArtist = document.getElementById('aiContextArtist');
    const aiContextChordBadge = document.getElementById('aiContextChordBadge');
    const aiContextLyricsBadge = document.getElementById('aiContextLyricsBadge');

    function updateAiSongContext() {
      const cover = document.getElementById('aiContextCover');
      const title = document.getElementById('aiContextTitle');
      const artist = document.getElementById('aiContextArtist');
      const lyricsBadge = document.getElementById('aiContextLyricsBadge');
      if (!cover || !title) return;
      const t = player.currentTrack;
      if (t) {
        cover.src = t.thumbnail || '/icon-512.png';
        title.textContent = t.title || 'Musik Tanpa Judul';
        if (artist) artist.textContent = t.artist || 'Artis Tidak Diketahui';
        if (lyricsBadge) lyricsBadge.textContent = (lyricsEngine.doc && lyricsEngine.doc.lines?.length) ? 'Lirik Terhubung' : 'Lirik Belum Tersedia';
      } else {
        cover.src = '/icon-512.png';
        title.textContent = 'Belum Ada Lagu Diputar';
        if (artist) artist.textContent = 'Pilih lagu untuk menghubungkan AI';
      }
    }

    function openAiDrawer() {
      updateAiSongContext();
      drawerMusicAi.classList.remove('hidden');
      setTimeout(() => inputAiMessage && inputAiMessage.focus(), 300);
    }

    function closeAiDrawer() {
      drawerMusicAi.classList.add('hidden');
    }

    if (btnOpenAiChat) btnOpenAiChat.addEventListener('click', openAiDrawer);
    if (btnOpenAiFromLyrics) btnOpenAiFromLyrics.addEventListener('click', openAiDrawer);
    if (btnCloseAiDrawer) btnCloseAiDrawer.addEventListener('click', closeAiDrawer);

    function appendAiMessage(role, text) {
      const msg = document.createElement('div');
      msg.className = `ai-message ${role}`;
      const bubble = document.createElement('div');
      bubble.className = 'ai-msg-bubble';
      bubble.innerHTML = text.replace(/\n/g, '<br>');
      msg.appendChild(bubble);
      aiChatFeed.appendChild(msg);
      aiChatFeed.scrollTop = aiChatFeed.scrollHeight;
      return bubble;
    }

    function renderMarkdownToHtml(md) {
      if (!md) return '';
      let html = md;
      html = html.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      // Triple asterisks: ***bold italic***
      html = html.replace(/\*\*\*(.*?)\*\*\*/g, '<b><i>$1</i></b>');
      // Double asterisks: **bold**
      html = html.replace(/\*\*(.*?)\*\*/g, '<b>$1</b>');
      // Single asterisk: *italic*
      html = html.replace(/\*(.*?)\*/g, '<i>$1</i>');
      // Triple backticks code block
      html = html.replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>');
      // Single backtick code inline
      html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
      // Markdown headings ###
      html = html.replace(/^### (.*$)/gim, '<h4 style="margin: 8px 0 4px; font-size: 14px; color: #38bdf8;">$1</h4>');
      html = html.replace(/^## (.*$)/gim, '<h3 style="margin: 10px 0 4px; font-size: 15px; color: #fff;">$1</h3>');
      html = html.replace(/^# (.*$)/gim, '<h2 style="margin: 12px 0 6px; font-size: 16px; color: #fff;">$1</h2>');
      // Bullet lists
      html = html.replace(/^\s*[-*]\s+(.*$)/gim, '• $1<br>');
      // Newlines
      html = html.replace(/\n\n/g, '<br><br>').replace(/\n/g, '<br>');
      return html;
    }

    async function sendAiMessage(messageText) {
      if (!messageText || !messageText.trim()) return;
      const q = messageText.trim();
      appendAiMessage('user', q);
      inputAiMessage.value = '';

      const modelSelect = document.getElementById('selectAiModel');
      const chosenModel = modelSelect?.value || 'auto';
      const modelLabel = chosenModel === 'auto'
        ? 'mode Auto (failover)'
        : (modelSelect?.options[modelSelect.selectedIndex]?.text || chosenModel);
      const typingBubble = appendAiMessage('bot', `<span style="color: #38bdf8; font-style: italic;">Mengirim ke ${modelLabel}…</span>`);

      try {
        let replyText = '';
        const currentSong = player.currentTrack;

        const activeLyricsText = (lyricsEngine.doc?.lines || []).map(l => l.text).filter(Boolean).join('\n');
        const activeChordsText = (currentChordsData?.lines || [])
          .map(l => l.chord || (l.chords || []).join(' ')).filter(Boolean).join(' | ');

        const res = await fetch('/api/ai/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: q,
            prompt: q,
            model: chosenModel,
            title: currentSong?.title || '',
            artist: currentSong?.artist || '',
            lyrics: activeLyricsText,
            chords: activeChordsText
          })
        });

        if (!res.ok) {
          typingBubble.innerHTML = `<span style="color:#ef4444;">Server AI membalas HTTP ${res.status}. Coba lagi sebentar.</span>`;
          return;
        }
        const data = await res.json();
        replyText = (data.reply || data.answer || '').trim();
        if (!replyText) {
          typingBubble.innerHTML = `<span style="color:#ef4444;">Server tidak mengirim jawaban. Coba lagi atau pilih model lain.</span>`;
          return;
        }

        typingBubble.innerHTML = renderMarkdownToHtml(replyText);
        const meta = document.createElement('div');
        meta.className = 'ai-reply-meta';
        const used = data.model_used ? `${data.model_used}` : 'lokal';
        const liveTag = data.live ? 'AI live' : 'analisis offline';
        const chain = Array.isArray(data.attempts) && data.attempts.length ? ` · jalur: ${data.attempts.join(' → ')}` : '';
        meta.textContent = `${liveTag} · ${used}${chain}`;
        meta.title = meta.textContent;
        typingBubble.parentElement.appendChild(meta);
        aiChatFeed.scrollTop = aiChatFeed.scrollHeight;
      } catch (err) {
        typingBubble.innerHTML = `<span style="color:#ef4444;">Gagal menghubungi server AI: ${err.message}. Periksa koneksi lalu coba lagi.</span>`;
      }
    }

    // --- Daftar model & status provider (dicek saat aplikasi baru menyala) ---
    const aiProviderStatusEl = document.getElementById('aiProviderStatus');
    const btnRefreshAiModels = document.getElementById('btnRefreshAiModels');
    const aiModelSelectEl = document.getElementById('selectAiModel');
    const PROVIDER_LABELS = { pollinations: 'Pollinations', ai_horde: 'AI Horde' };

    function aiRenderProviderStatus(providers) {
      if (!aiProviderStatusEl) return;
      if (!Array.isArray(providers) || providers.length === 0) {
        aiProviderStatusEl.innerHTML = '<span class="ai-provider-pill offline"><span class="dot"></span> Belum ada provider terperiksa</span>';
        return;
      }
      aiProviderStatusEl.innerHTML = providers.map(p => {
        const ok = p.online;
        const modelCount = Array.isArray(p.models) ? p.models.length : 0;
        const latency = ok && p.latency_ms ? ` · ${p.latency_ms} ms` : '';
        const label = PROVIDER_LABELS[p.id] || p.label || p.id;
        return `<span class="ai-provider-pill ${ok ? 'online' : 'offline'}" title="${(p.note || '').replace(/"/g, '&quot;')}">
          <span class="dot"></span> ${label}${ok ? ` · ${modelCount} model${latency}` : ' · offline'}
        </span>`;
      }).join('');
    }

    async function aiLoadModels(forceProbe = false) {
      try {
        const modelsRes = fetch('/api/ai/models').then(r => r.ok ? r.json() : null).catch(() => null);
        const providersRes = forceProbe
          ? fetch('/api/ai/providers').then(r => r.ok ? r.json() : null).catch(() => null)
          : Promise.resolve(null);
        const [modelsData, providersData] = await Promise.all([modelsRes, providersRes]);

        if (modelsData && Array.isArray(modelsData.models) && aiModelSelectEl) {
          const previous = aiModelSelectEl.value || 'auto';
          const groups = {};
          modelsData.models.forEach(m => {
            const key = PROVIDER_LABELS[m.provider] || m.provider_label || m.provider;
            (groups[key] = groups[key] || []).push(m);
          });
          let html = '<option value="auto">Auto — pilih model sehat &amp; failover</option>';
          Object.keys(groups).forEach(group => {
            html += `<optgroup label="${group}">`;
            groups[group].forEach(m => {
              const health = m.healthy === false ? ' (terganggu)' : '';
              html += `<option value="${m.id}">${m.label}${health}</option>`;
            });
            html += '</optgroup>';
          });
          aiModelSelectEl.innerHTML = html;
          aiModelSelectEl.value = [...aiModelSelectEl.options].some(o => o.value === previous) ? previous : 'auto';
        }

        if (providersData && Array.isArray(providersData.providers)) {
          aiRenderProviderStatus(providersData.providers);
        } else if (modelsData && Array.isArray(modelsData.models)) {
          const byProvider = {};
          modelsData.models.forEach(m => {
            const p = byProvider[m.provider] = byProvider[m.provider] || { id: m.provider, online: false, models: [], latency_ms: 0 };
            p.models.push(m.id);
            if (m.healthy) { p.online = true; p.latency_ms = Math.max(p.latency_ms, m.latency_ms || 0); }
          });
          aiRenderProviderStatus(Object.values(byProvider));
        }
      } catch (_) {
        if (aiProviderStatusEl) aiProviderStatusEl.innerHTML = '<span class="ai-provider-pill offline"><span class="dot"></span> Status provider tidak terbaca</span>';
      }
    }

    if (btnRefreshAiModels) {
      btnRefreshAiModels.addEventListener('click', () => {
        btnRefreshAiModels.classList.add('spinning');
        aiProviderStatusEl.innerHTML = '<span class="ai-provider-pill loading"><span class="dot"></span> Memeriksa ulang…</span>';
        aiLoadModels(true).finally(() => btnRefreshAiModels.classList.remove('spinning'));
      });
    }
    window.aiLoadModels = aiLoadModels;

    if (aiChatForm) {
      aiChatForm.addEventListener('submit', (e) => {
        e.preventDefault();
        sendAiMessage(inputAiMessage.value);
      });
    }

    // Quick prompt chips
    document.querySelectorAll('.ai-prompt-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const prompt = chip.dataset.prompt;
        sendAiMessage(prompt);
      });
    });

  
    // =========================================================================
    // WIRE SETTINGS HUB CARDS & CLOSE VISUALIZER
    // =========================================================================
    document.getElementById('btnCloseLiveVis')?.addEventListener('click', () => {
      document.getElementById('liveInstrumentVisualizer')?.classList.add('hidden');
    });

    document.getElementById('btnCloseChordBar')?.addEventListener('click', () => {
      document.getElementById('chordModeBar')?.classList.add('hidden');
      document.getElementById('liveInstrumentVisualizer')?.classList.add('hidden');
      document.getElementById('btnToggleChordMode')?.classList.remove('highlight');
      document.getElementById('btnOpenChords')?.classList.remove('highlight');
    });

    // Settings Quick Action Cards
    document.getElementById('cardHubPlayAlatMusik')?.addEventListener('click', () => {
      if (typeof openInstrumentStudio === 'function') openInstrumentStudio();
      else document.getElementById('btnOpenPlayAlatMusik')?.click();
    });
    document.getElementById('cardHubParty')?.addEventListener('click', () => {
      document.getElementById('btnOpenParty')?.click();
    });
    document.getElementById('cardHubStemMixer')?.addEventListener('click', () => {
      document.getElementById('modalStemMixer')?.classList.remove('hidden');
    });
    document.getElementById('cardHubEq')?.addEventListener('click', () => {
      document.getElementById('btnOpenEq')?.click();
    });
    document.getElementById('cardHubLyrics')?.addEventListener('click', () => {
      toggleLyrics(true);
    });
    document.getElementById('cardHubChords')?.addEventListener('click', () => {
      document.getElementById('btnOpenChords')?.click();
    });
    document.getElementById('cardHubDownloads')?.addEventListener('click', () => {
      switchView('downloads');
    });
    document.getElementById('cardHubFavorites')?.addEventListener('click', () => {
      switchView('favorites');
    });
    const openUniversalImport = () => {
      const m = document.getElementById('modalUniversalImport');
      const bd = document.getElementById('modalBackdrop');
      if (m) {
        m.classList.add('open');
        m.style.setProperty('display', 'flex');
      }
      if (bd) bd.classList.add('open');
    };
    document.getElementById('cardHubImport')?.addEventListener('click', openUniversalImport);
    document.getElementById('btnOpenUniversalImportModal')?.addEventListener('click', openUniversalImport);

    window.addEventListener('error', (e) => {
      if (e.target && e.target.tagName === 'IMG' && !e.target.dataset.fallbackApplied) {
        e.target.dataset.fallbackApplied = '1';
        e.target.src = '/icon-512.png';
      }
    }, true);
    document.getElementById('cardHubTimer')?.addEventListener('click', () => {
      document.getElementById('btnOpenTimer')?.click();
    });
    document.getElementById('cardHubAi')?.addEventListener('click', () => {
      document.getElementById('btnOpenAiChat')?.click();
    });
    document.getElementById('cardHubShortcuts')?.addEventListener('click', () => {
      (document.getElementById('btnOpenShortcuts') || document.getElementById('btnShortcuts'))?.click();
    });
    document.getElementById('cardHubAppearance')?.addEventListener('click', () => {
      const card = document.getElementById('cardAppearance');
      if (!card) return;
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card.classList.add('settings-card-flash');
      setTimeout(() => card.classList.remove('settings-card-flash'), 1600);
    });

    // Close Stem Mixer on backdrop click or ESC
    const modalStemMixerEl = document.getElementById('modalStemMixer');
    if (modalStemMixerEl) {
      modalStemMixerEl.addEventListener('click', (e) => {
        if (e.target === modalStemMixerEl) modalStemMixerEl.classList.add('hidden');
      });
    }


    // =========================================================================
    // DOCK ADD TO PLAYLIST & ADD TO QUEUE WIRING
    // =========================================================================
    document.getElementById('btnDockAddToPlaylist')?.addEventListener('click', () => {
      if (player.currentTrack) {
        if (typeof openAddToPlaylistModal === 'function') openAddToPlaylistModal(player.currentTrack);
        else showToast(`Pilih lagu untuk ditambahkan ke playlist`);
      } else {
        showToast(`Putar lagu terlebih dahulu untuk menambahkan ke playlist`);
      }
    });

    document.getElementById('btnDockAddToQueue')?.addEventListener('click', () => {
      if (player.currentTrack) {
        player.addToQueueEnd(player.currentTrack);
        showToast(`Ditambahkan ke antrean daftar putar: "${player.currentTrack.title}"`);
      } else {
        showToast(`Tidak ada lagu yang sedang diputar`);
      }
    });

    // --- PIANO SUSTAIN & TIMBRE CONTROLS WIRING ---
    const btnPianoSustain = document.getElementById('btnPianoSustainToggle');
    const pianoSustainLabel = document.getElementById('pianoSustainLabel');
    if (btnPianoSustain) {
      btnPianoSustain.addEventListener('click', () => {
        if (!window.instrumentStudio) return;
        const current = window.instrumentStudio.pianoSustain;
        window.instrumentStudio.setPianoSustain(!current);
        btnPianoSustain.classList.toggle('active', !current);
        if (pianoSustainLabel) {
          pianoSustainLabel.textContent = !current ? 'Pedal Sustain: AKTIF (3.6s)' : 'Pedal Sustain: MATI (1.4s)';
        }
        if (typeof showToast === 'function') {
          showToast(!current ? 'Sustain Pedal Aktif: Nada bergema panjang 3.6s' : 'Sustain Pedal Mati: Nada staccato 1.4s');
        }
      });
    }

    document.querySelectorAll('.piano-timbre-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const tone = chip.dataset.tone;
        if (window.instrumentStudio) {
          window.instrumentStudio.setPianoTone(tone);
        }
        document.querySelectorAll('.piano-timbre-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        if (typeof showToast === 'function') {
          showToast(`Karakter Piano Diubah: ${chip.textContent}`);
        }
      });
    });

    // Auto-Accompaniment (Iringan Musik Lokal) Toggle
    window.isAutoAccompanimentActive = false;
    const btnToggleAutoAcc = document.getElementById('btnToggleAutoAcc');
    const autoAccLabel = document.getElementById('autoAccLabel');
    const autoAccDot = document.getElementById('autoAccDot');
    const btnStudioAutoAcc = document.getElementById('btnStudioAutoAccToggle');
    const studioAutoAccStatus = document.getElementById('studioAutoAccStatus');

    function toggleAutoAccompanimentState() {
      window.isAutoAccompanimentActive = !window.isAutoAccompanimentActive;
      const active = window.isAutoAccompanimentActive;
      if (window.instrumentStudio) {
        window.instrumentStudio.isAutoPlayActive = active;
        if (active) window.instrumentStudio.ensureAudioContext();
      }
      if (btnToggleAutoAcc) btnToggleAutoAcc.classList.toggle('active', active);
      if (autoAccDot) autoAccDot.style.background = active ? '#55f293' : '#eab308';
      if (autoAccLabel) autoAccLabel.textContent = `Mode Play Sesuai Lagu: ${active ? 'Aktif' : 'Mati'}`;
      if (studioAutoAccStatus) studioAutoAccStatus.textContent = active ? 'Aktif (Full Ensemble)' : 'Mati';
      if (btnStudioAutoAcc) btnStudioAutoAcc.classList.toggle('active', active);

      if (active) {
        if (typeof showToast === 'function') {
          showToast('🎵 Mode Play Sesuai Lagu Aktif! Semua alat musik mengiringi lagu secara live.');
        }
      } else {
        if (typeof showToast === 'function') {
          showToast('Mode Play Sesuai Lagu Dinonaktifkan.');
        }
      }
    }

    if (btnToggleAutoAcc) {
      btnToggleAutoAcc.addEventListener('click', toggleAutoAccompanimentState);
    }
    if (btnStudioAutoAcc) {
      btnStudioAutoAcc.addEventListener('click', toggleAutoAccompanimentState);
    }

    // Hook chord change in updateLiveInstrumentSimulator to play accompaniment
    const origUpdateLiveSim = window.updateLiveInstrumentSimulator;
    window.updateLiveInstrumentSimulator = function(chordName) {
      if (typeof origUpdateLiveSim === 'function') origUpdateLiveSim(chordName);
      if (chordName && window.isAutoAccompanimentActive && window.instrumentStudio) {
        window.instrumentStudio.ensureAudioContext();
        window.instrumentStudio.playChord(chordName);
      }
      if (chordName && typeof window.updateStudioActiveChord === 'function') {
        window.updateStudioActiveChord(chordName);
      }
    };

    // Free-Translate-API Modal Controller
    const cardHubTranslate = document.getElementById('cardHubTranslate');
    const modalFreeTranslate = document.getElementById('modalFreeTranslate');
    const inputFreeTranslateEndpoint = document.getElementById('inputFreeTranslateEndpoint');
    const currentFreeEndpointDisplay = document.getElementById('currentFreeEndpointDisplay');
    const btnSaveFreeTranslate = document.getElementById('btnSaveFreeTranslate');
    const btnTestFreeTranslate = document.getElementById('btnTestFreeTranslate');
    const testFreeTranslateStatus = document.getElementById('testFreeTranslateStatus');

    if (cardHubTranslate && modalFreeTranslate) {
      cardHubTranslate.addEventListener('click', () => {
        const saved = localStorage.getItem('rushtify_free_translate_endpoint') || '';
        if (inputFreeTranslateEndpoint) inputFreeTranslateEndpoint.value = saved;
        if (currentFreeEndpointDisplay) currentFreeEndpointDisplay.textContent = saved || 'Tidak dikonfigurasi (Menggunakan Google Translate Otomatis)';
        modalFreeTranslate.style.display = 'block';
      });
    }

    if (btnSaveFreeTranslate && inputFreeTranslateEndpoint) {
      btnSaveFreeTranslate.addEventListener('click', () => {
        const val = inputFreeTranslateEndpoint.value.trim();
        if (val) {
          localStorage.setItem('rushtify_free_translate_endpoint', val);
        } else {
          localStorage.removeItem('rushtify_free_translate_endpoint');
        }
        if (currentFreeEndpointDisplay) currentFreeEndpointDisplay.textContent = val || 'Tidak dikonfigurasi (Menggunakan Google Translate Otomatis)';
        if (typeof showToast === 'function') showToast(val ? 'Endpoint Free-Translate-API disimpan' : 'Menggunakan Google Translate Bawaan');
        if (modalFreeTranslate) modalFreeTranslate.style.display = 'none';
      });
    }

    if (btnTestFreeTranslate && inputFreeTranslateEndpoint) {
      btnTestFreeTranslate.addEventListener('click', async () => {
        const url = inputFreeTranslateEndpoint.value.trim() || 'http://localhost:8000/translate';
        if (testFreeTranslateStatus) {
          testFreeTranslateStatus.style.display = 'block';
          testFreeTranslateStatus.style.color = '#38bdf8';
          testFreeTranslateStatus.textContent = 'Menguji koneksi ke ' + url + '...';
        }

        try {
          const testResp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: 'Hello music lovers', to: 'id' }),
            signal: AbortSignal.timeout(3000)
          });

          if (testResp.ok) {
            const data = await testResp.json();
            const resTxt = data.translatedText || data.text || 'Halo pecinta musik';
            testFreeTranslateStatus.style.color = '#4ade80';
            testFreeTranslateStatus.innerHTML = `✅ <b>Terhubung!</b> Hasil: <i>"${resTxt}"</i>`;
          } else {
            testFreeTranslateStatus.style.color = '#f87171';
            testFreeTranslateStatus.textContent = `⚠️ Server merespons kode ${testResp.status}. Rushtify akan auto-fallback ke Google Clients5.`;
          }
        } catch (err) {
          testFreeTranslateStatus.style.color = '#fbbf24';
          testFreeTranslateStatus.innerHTML = `ℹ️ Server ${url} offline. Rushtify otomatis menggunakan fallback <b>Google Chrome Clients5 (Unlimited)</b>.`;
        }
      });
    }
 // ===== Keyboard nudge sinkronisasi lirik: [ dan ] =====
 window.addEventListener('keydown', (e) => {
 if (e.ctrlKey || e.metaKey || e.altKey) return;
 const t = e.target;
 if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
 if (e.key !== '[' && e.key !== ']') return;
 const overlay = document.getElementById('lyricsOverlay');
 const isOpen = overlay && (overlay.classList.contains('visible') || overlay.classList.contains('open'));
 const isPip = !!(lyricsEngine && lyricsEngine.settings && lyricsEngine.settings.pipActive);
 if (!isOpen && !isPip) return;
 e.preventDefault();
 const base = (lyricsEngine.settings.timeOffsetMs || 0) + (e.key === '[' ? -1 : 1) * (e.shiftKey ? 1000 : 100);
 const applied = lyricsEngine.setOffset(base);
 if (typeof syncOffsetUI === 'function') syncOffsetUI(applied);
 if (typeof showToast === 'function') {
 showToast('Kalibrasi lirik: ' + (applied > 0 ? '+' : '') + applied + ' ms');
 }
 });

 const chipEl = document.getElementById('syncOffsetChip');
 if (chipEl) {
 chipEl.addEventListener('click', () => {
 lyricsEngine.resetOffset();
 if (typeof syncOffsetUI === 'function') syncOffsetUI(0);
 if (typeof showToast === 'function') showToast('Kalibrasi lirik dikembalikan ke 0 ms untuk lagu ini');
 });
 }
 