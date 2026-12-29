// downloads.js — Antrean unduhan offline (dipisah dari app.js).
//
// Diekspor sebagai fungsi initDownloads(deps) yang menerima dependensi dari
// app.js (player, showToast, setters) agar tidak ada perubahan perilaku:
// elemen DOM dan alur UI tetap sama persis seperti sebelumnya.

export function initDownloads(deps) {
  const { player, showToast, getLibItemsRef, setLibItemsNull, loadDownloads, renderLibrary } = deps;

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
      if (typeof window.prefetchOfflineLyrics === 'function') {
        try { window.prefetchOfflineLyrics(track); } catch (_) {}
      }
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

      // Update kotak khusus antrean unduhan di halaman Unduhan (#view-downloads)
      const activeBox = document.getElementById('downloadActiveBox');
      if (activeBox) {
        if (qLen > 0 && currentTrack) {
          const pct = Math.max(0, Math.min(100, Math.round(activeProgressPercent || 0)));
          activeBox.style.display = 'block';
          const pctEl = document.getElementById('downloadActivePct');
          const titleEl = document.getElementById('downloadActiveTitle');
          const artistEl = document.getElementById('downloadActiveArtist');
          const fillEl = document.getElementById('downloadActiveFill');
          const qListEl = document.getElementById('downloadActiveQueueList');
          if (pctEl) pctEl.textContent = `${pct}%`;
          if (titleEl) titleEl.textContent = currentTrack.title || '-';
          if (artistEl) artistEl.textContent = currentTrack.artist || '-';
          if (fillEl) fillEl.style.width = `${pct}%`;
          if (qListEl) {
            const waiting = downloadQueue.slice(1);
            qListEl.textContent = waiting.length
              ? `Menunggu (${waiting.length}): ${waiting.slice(0, 3).map(t => t.title || '-').join(', ')}${waiting.length > 3 ? '...' : ''}`
              : '';
          }
        } else {
          activeBox.style.display = 'none';
        }
      }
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
        const customDir = (() => { try { return localStorage.getItem('rushtune_download_dir') || ''; } catch (_) { return ''; } })();
        const dirParam = customDir ? `&download_dir=${encodeURIComponent(customDir)}` : '';
        // Lagu yang sudah difavoritkan disimpan di subfolder Favorit saja
        // (bukan folder unduhan utama).
        let subParam = '';
        try { if (window.player && typeof player.isFavorite === 'function' && player.isFavorite(track.id)) subParam = '&subfolder=favorites'; } catch (_) {}
        const res = await fetch(`/api/download?id=${encodeURIComponent(track.id)}&title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}&duration=${encodeURIComponent(track.duration || '')}&thumbnail=${encodeURIComponent(track.thumbnail || '')}${streamParam}${dirParam}${subParam}`);
        clearInterval(progressTimer);
        updateDownloadQueueUI(100);

        // Baca body sekali saja; server bisa membalas JSON error, HTML 404 (server
        // statis tanpa backend Rust), atau kosong saat koneksi terputus.
        let data = null;
        let rawBody = '';
        try { rawBody = await res.text(); } catch (_) {}
        try { data = rawBody ? JSON.parse(rawBody) : null; } catch (_) { data = null; }
        if (res.ok && data && data.file_name) {
          const lrcNotice = data.has_lyrics ? ' + Lirik .lrc tersimpan!' : '';
          const mb = ((data.file_size || 0) / (1024*1024)).toFixed(1);
          if (typeof window.rushtifyInvalidateDownloads === 'function') window.rushtifyInvalidateDownloads();
          if (window.player && typeof player.refreshDownloadedIndex === 'function') player.refreshDownloadedIndex();
          setLibItemsNull();
          // Android: Kotlin mem-publish salinan ke folder Musik publik via MediaStore
          // dan mengembalikan lokasinya (public_path) / alasan bila gagal (publish_error).
          const pubPath = data.public_path || '';
          if (data.public_ok === false && data.publish_error) {
            console.warn('[Download] Gagal menyalin ke folder Musik:', data.publish_error);
            showToast(`Berhasil diunduh: "${track.title}" (${mb} MB)${lrcNotice} — tersimpan di Unduhan & Koleksi, tapi gagal menyalin ke folder Musik (${data.publish_error})`, 5000);
          } else if (pubPath) {
            showToast(`Berhasil diunduh: "${track.title}" (${mb} MB)${lrcNotice} — tersimpan di 🎵 ${pubPath}`, 4500);
          } else {
            showToast(`Berhasil diunduh: "${track.title}" (${mb} MB)${lrcNotice} — tersimpan di Unduhan & Koleksi`);
          }
          await loadDownloads(true);
          if (typeof renderLibrary === 'function') renderLibrary();
          if (typeof window.renderFavoritesCollageHub === 'function') window.renderFavoritesCollageHub();
          downloadQueue.shift();
        } else {
          const errDetail = (data && data.error)
            ? data.error
            : res.status === 404
              ? 'Layanan unduhan (/api/download) tidak tersedia di server ini — fitur unduh berjalan di aplikasi Android (mesin Rust), bukan di pratinjau web statis.'
              : res.status >= 500
                ? 'Mesin unduhan gagal memproses lagu (HTTP ' + res.status + '). Coba lagi beberapa saat.'
                : 'Server tidak dapat mengekstrak stream audio YouTube (HTTP ' + res.status + ').';
          showToast(`Gagal unduh "${track.title}": ${errDetail} (Bisa dicoba lagi)`, 4000);
          console.error(`[Download Failure] "${track.title}":`, errDetail);
          downloadQueue.shift();
        }
      } catch (err) {
        clearInterval(progressTimer);
        showToast(`Gagal unduh "${track.title}": ${(err && err.message) ? err.message : 'Masalah jaringan'}`, 4500);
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


  return { queueDownloadTrack, downloadTrack, updateDownloadQueueUI };
}
