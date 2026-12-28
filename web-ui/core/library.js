// library.js — Koleksi/Library (dipisah dari app.js).
//
// Mengekstrak _libFetchItems + renderLibrary + chip/sort wiring.
// Dependensi dari app.js diteruskan eksplisit lewat deps agar perilaku
// dan nama/DOM lama (libraryList, libraryPinned, librarySort, data-lib)
// tetap persis sama. Cache item di-invalidasi lewat invalidate().

export function createLibrary(deps) {
  const switchView = (...a) => deps.switchView && deps.switchView(...a);
  const showToast = (...a) => deps.showToast && deps.showToast(...a);
  const handleTrackClick = (...a) => deps.handleTrackClick && deps.handleTrackClick(...a);
  const openPlaylistView = (...a) => deps.openPlaylistView && deps.openPlaylistView(...a);
  const openArtistProfile = (...a) => deps.openArtistProfile && deps.openArtistProfile(...a);
  const openAlbumView = (...a) => deps.openAlbumView && deps.openAlbumView(...a);
    // --- Koleksi (Library): chip filter + pin favorit + sortir + auto-playlists ---
    let _libFilter = 'all';
    let _libItems = null;
    async function _libFetchItems() {
      const items = [];
      const safeJson = async (url, fallback) => {
        try { const r = await fetch(url); return r.ok ? await r.json() : fallback; } catch (_) { return fallback; }
      };
      const [pls, favs, dls] = await Promise.all([
        safeJson('/api/db/playlists', []),
        safeJson('/api/db/favorites', []),
        safeJson('/api/downloads', { downloads: [] }),
      ]);
      const memPls = (window.player && Array.isArray(deps.player()?.playlists)) ? deps.player()?.playlists : [];
      const mergedPls = new Map();
      (Array.isArray(pls) ? pls : []).forEach(p => { if (p && p.id) mergedPls.set(p.id, p); });
      memPls.forEach(mp => {
        if (!mp || !mp.id) return;
        const dbp = mergedPls.get(mp.id);
        const memLen = Array.isArray(mp.tracks) ? mp.tracks.length : 0;
        const dbLen = dbp ? (dbp.track_count || 0) : 0;
        mergedPls.set(mp.id, Object.assign({}, dbp || {}, mp, { track_count: Math.max(dbLen, memLen) }));
      });
      mergedPls.forEach(p => {
        items.push({ kind: 'playlist', id: 'pl:' + p.id, title: p.name || 'Playlist', sub: `${p.track_count || 0} lagu`, raw: p });
      });
      const favRaw = Array.isArray(favs) ? favs : (favs.tracks || favs.favorites || []);
      // DB favorites memakai track_id (bukan id) — normalisasi agar lagu/pin muncul di Koleksi
      const favList = favRaw.map(t => (t && t.id) ? t : (t ? { ...t, id: t.track_id || t.id || '' } : t));
      // Favorit TIDAK ditaruh langsung di folder utama Koleksi — cukup satu
      // kartu folder Favorit (subfolder "Favorit" di folder unduhan). Isinya
      // dibuka semua saat kartu diklik / filter Favorit dipilih.
      const favTracks = favList.filter(t => t && t.id);
      items.push({ kind: 'favorites-folder', id: 'folder:favorites', title: 'Favorit', sub: favTracks.length + ' lagu \u2022 subfolder Favorit', raw: { tracks: favTracks } });
      // Musik Lokal: kartu folder menuju view Musik Lokal (file pengguna di
      // perangkat). Jumlah lagu lokal dari pustaka local-music.js bila ada.
      let localCount = 0;
      try {
        const lt = window.RushTuneLocalMusic && window.RushTuneLocalMusic.state && window.RushTuneLocalMusic.state.tracks;
        if (lt && typeof lt.size === 'number') localCount = lt.size;
      } catch (_) {}
      items.push({ kind: 'local', id: 'folder:local', title: 'Musik Lokal', sub: localCount ? (localCount + ' lagu di perangkat') : 'Lagu di perangkat \u2022 subfolder Lokal', raw: { count: localCount } });
      const dlList = (dls && dls.downloads) || (Array.isArray(dls) ? dls : []);
      dlList.forEach(d => {
        const id = d.id || d.track_id || '';
        if (id || d.file_name) items.push({ kind: 'download', id: id || ('dl:' + (d.file_name || Math.random())), title: d.title || d.file_name || '-', sub: d.artist || 'Unduhan', raw: d });
      });
      const seenAlbum = new Set();
      const seenArtist = new Set();
      favList.forEach(t => {
        if (t && t.artist) {
          const ak = String(t.artist).toLowerCase();
          if (!seenArtist.has(ak)) { seenArtist.add(ak); items.push({ kind: 'artist', id: 'ar:' + t.artist, title: t.artist, sub: 'Artis', raw: t }); }
        }
        const alb = t && (t.album || '');
        if (alb) {
          const key = (alb + '|' + (t.artist || '')).toLowerCase();
          if (!seenAlbum.has(key)) { seenAlbum.add(key); items.push({ kind: 'album', id: 'al:' + key, title: alb, sub: t.artist || '-', raw: t }); }
        }
      });
      return items;
    }
    function _libPlayCount(it) {
      try { return (deps.player()?.playCounts && it.raw && it.raw.id && deps.player()?.playCounts[it.raw.id]) || 0; } catch (_) { return 0; }
    }
    async function renderLibrary() {
      const listEl = document.getElementById('libraryList');
      const pinnedEl = document.getElementById('libraryPinned');
      const autoEl = document.getElementById('libraryAutoPlaylists');
      if (!listEl) return;
      // Auto-playlist cards (statis)
      if (autoEl && !autoEl.children.length) {
        const autos = [
          { label: 'Cache', sub: 'Lagu terunduh', icon: '⬇', grad: 'linear-gradient(135deg,#0f766e,#0d9488)', act: () => switchView('downloads') },
          { label: 'Top Played', sub: 'Paling sering diputar', icon: '🔥', grad: 'linear-gradient(135deg,#9a3412,#ea580c)', act: () => { const s = document.getElementById('librarySort'); if (s) s.value = 'played'; _libFilter = 'song'; renderLibrary(); } },
          { label: 'Favorit', sub: 'Disukai Anda', icon: '♥', grad: 'linear-gradient(135deg,#15803d,#22c55e)', act: () => switchView('favorites') },
          { label: 'Baru Diputar', sub: 'Dari riwayat putar', icon: '🕘', grad: 'linear-gradient(135deg,#4338ca,#6366f1)', act: () => switchView('history') },
        ];
        autos.forEach(a => {
          const card = document.createElement('button');
          card.type = 'button';
          card.className = 'lib-auto-card';
          card.style.background = a.grad;
          card.innerHTML = `<span class="lib-auto-icon">${a.icon}</span><span class="lib-auto-meta"><strong>${a.label}</strong><small>${a.sub}</small></span>`;
          card.addEventListener('click', a.act);
          autoEl.appendChild(card);
        });
      }
      if (!_libItems) {
        listEl.innerHTML = '<div style="color:var(--text-muted);font-size:12px;padding:10px;">Memuat koleksi…</div>';
        try { _libItems = await _libFetchItems(); } catch (_) { _libItems = []; }
      }
      const makeLibCard = (it, idxBadge) => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'lib-item-card';
        const thumbUrl = it.raw && (it.raw.thumbnail || it.raw.cover_url || '');
        const kindLabel = it.kind === 'playlist' ? 'Playlist' : it.kind === 'album' ? 'Album' : it.kind === 'artist' ? 'Artis' : it.kind === 'download' ? 'Unduhan' : it.kind === 'local' ? 'Lokal' : it.kind === 'favorites-folder' ? 'Folder Favorit' : 'Lagu';
        const iconMap = { playlist: '♫', album: '◉', artist: '♪', download: '⬇', song: '▶', local: '▣', 'favorites-folder': '♥' };
        const thumb = document.createElement('span');
        thumb.className = 'lib-item-thumb lib-thumb-' + it.kind;
        if (thumbUrl) {
          const img = document.createElement('img');
          img.src = thumbUrl;
          img.alt = '';
          img.loading = 'lazy';
          img.onerror = () => { thumb.textContent = iconMap[it.kind] || '♪'; };
          thumb.appendChild(img);
        } else {
          thumb.textContent = idxBadge ? String(idxBadge) : (iconMap[it.kind] || '♪');
        }
        const text = document.createElement('span');
        text.className = 'lib-item-text';
        const nm = document.createElement('span');
        nm.className = 'lib-item-title';
        nm.textContent = it.title;
        const sub = document.createElement('span');
        sub.className = 'lib-item-sub';
        sub.textContent = it.sub;
        text.append(nm, sub);
        const pill = document.createElement('span');
        pill.className = 'lib-kind-pill';
        pill.textContent = kindLabel;
        card.append(thumb, text, pill);
        return card;
      };
      // Pin favorit di atas — lagu favorit tidak lagi menjadi kartu lepas di
      // folder utama; pin di sini hanya jalan pintas menuju folder Favorit.
      if (pinnedEl) {
        const folderIt = _libItems.find(i => i.kind === 'favorites-folder');
        const favTracks = (folderIt && folderIt.raw && folderIt.raw.tracks) || [];
        const favs = favTracks.slice(0, 6);
        pinnedEl.innerHTML = '';
        if (!favs.length) {
          pinnedEl.innerHTML = '<div style="color:var(--text-muted);font-size:12px;padding:6px 0;">Belum ada favorit terpin.</div>';
        } else {
          favs.forEach((t, idx) => {
            const card = makeLibCard({ kind: 'song', title: t.title || '-', sub: t.artist || '-', raw: t }, idx + 1);
            card.addEventListener('click', () => {
              if (typeof handleTrackClick === 'function') handleTrackClick(t, favTracks, idx);
            });
            pinnedEl.appendChild(card);
          });
        }
      }
      // Daftar utama sesuai filter + sortir
      const sortMode = (document.getElementById('librarySort') || {}).value || 'recent';
      let view = _libItems.filter(it => _libFilter === 'all' || it.kind === _libFilter);
      if (sortMode === 'az') view = [...view].sort((a, b) => String(a.title).localeCompare(String(b.title)));
      if (sortMode === 'played') view = [...view].sort((a, b) => _libPlayCount(b) - _libPlayCount(a));
      listEl.innerHTML = '';
      if (!view.length) {
        listEl.innerHTML = `<div style="color:var(--text-muted);font-size:12px;padding:10px;">Tidak ada item ${_libFilter === 'podcast' ? 'podcast' : 'pada kategori ini'}.</div>`;
        return;
      }
      const songRaws = view.filter(i => i.kind === 'song' || i.kind === 'download').map(i => i.raw);
      view.forEach(it => {
        const card = makeLibCard(it);
        card.addEventListener('click', () => {
          if (it.kind === 'local') {
            // Kartu Musik Lokal -> halaman Musik Lokal (file di perangkat)
            if (typeof switchView === 'function') switchView('local');
            else showToast('Buka Musik Lokal dari menu samping.');
          } else if (it.kind === 'favorites-folder') {
            // Kartu folder Favorit -> halaman Favorit (semua lagu favorit di satu tempat)
            if (typeof switchView === 'function') switchView('favorites');
            else showToast('Buka Lagu Favorit dari menu samping.');
          } else if (it.kind === 'playlist') {
            if (typeof openPlaylistView === 'function') openPlaylistView(it.raw.id);
            else showToast(`Playlist "${it.title}"`);
          } else if (it.kind === 'artist') {
            openArtistProfile(it.title);
          } else if (it.kind === 'album') {
            openAlbumView(it.title, it.raw.artist || '');
          } else if (typeof handleTrackClick === 'function') {
            handleTrackClick(it.raw, songRaws.length ? songRaws : [it.raw], Math.max(0, songRaws.indexOf(it.raw)));
          } else {
            deps.player()?.setQueue([it.raw], 0);
          }
        });
        listEl.appendChild(card);
      });
    }
    document.getElementById('libraryChipsRow')?.addEventListener('click', (e) => {
      const chip = e.target.closest('.lib-chip');
      if (!chip) return;
      document.querySelectorAll('#libraryChipsRow .lib-chip').forEach(c => c.classList.toggle('active', c === chip));
      _libFilter = chip.dataset.lib || 'all';
      _libItems = null;
      renderLibrary();
    });
    document.getElementById('librarySort')?.addEventListener('change', () => renderLibrary());
  function invalidate() { _libItems = null; }
  return { renderLibrary, invalidate };
}
