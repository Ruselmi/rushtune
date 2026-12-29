// power-save.js — Super Power Save + statistik cache (dipisah dari app.js).
//
// Dipanggil app.js lewat initPowerSave(deps). Semua nama/elemen DOM sama
// persis seperti sebelumnya (window.RushtifyPowerSave, refreshCacheStatsUi).

export function initPowerSave(deps) {
  const { player, escapeHtml } = deps;
  // ===== SUPER POWER SAVE + CACHE UI + NON-DUPLICATE BOTTOM MORE MENU =====
  window.RushtifyPowerSave = {
    active: false,
    enter() {
      this.active = true;
      try { player?.enterSuperPowerSave?.(); } catch (_) {}
    },
    exit() {
      this.active = false;
      try { player?.exitSuperPowerSave?.(); } catch (_) {}
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) window.RushtifyPowerSave.enter();
    else window.RushtifyPowerSave.exit();
  });

  async function refreshCacheStatsUi() {
    if (!player || typeof player.getCacheStats !== 'function') return;
    const sumEl = document.getElementById('cacheStatsSummary');
    const listEl = document.getElementById('fixedCacheList');
    const st = await player.getCacheStats();
    const mb = (b) => (Number(b || 0) / (1024 * 1024)).toFixed(1);
    if (sumEl) {
      sumEl.textContent = `Cache Sementara: ${mb(st.tempBytes)} MB / ${mb(st.tempLimitBytes)} MB (${st.tempCount} lagu) · Cache Tetap: ${st.fixedCount} lagu (${mb(st.fixedBytes)} MB, ambang ${st.fixedThreshold}x)`;
    }
    if (listEl) {
      if (!st.fixedItems.length) {
        listEl.innerHTML = '<div style="font-size:11.5px;color:var(--text-muted);padding:4px 0;">Belum ada lagu di Cache Tetap (akan terisi otomatis setelah diputar 3–5x).</div>';
      } else {
        listEl.innerHTML = st.fixedItems.map(it => `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border-radius:10px;background:rgba(255,255,255,0.04);font-size:12px;">
            <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(it.title || it.id)} <span style="color:var(--text-muted);">· ${escapeHtml(it.artist || '')} (${mb(it.size)} MB)</span></span>
            <button type="button" class="action-btn btn-del-fixed-cache" data-cache-id="${escapeHtml(it.id)}" style="padding:3px 8px;font-size:11px;">Hapus</button>
          </div>
        `).join('');
        listEl.querySelectorAll('.btn-del-fixed-cache').forEach(btn => {
          btn.addEventListener('click', async () => {
            await player.deleteCachedTrack(btn.dataset.cacheId);
            showToast('Lagu dihapus dari Cache Tetap');
            refreshCacheStatsUi();
          });
        });
      }
    }
  }
  window.refreshCacheStatsUi = refreshCacheStatsUi;

  return { refreshCacheStatsUi };
}
