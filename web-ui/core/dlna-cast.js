/* RushTune — DLNA / UPnP cast (TV & speaker di jaringan lokal).
   Menemukan MediaRenderer lewat SSDP di server Rust (/api/dlna/discover)
   dan mengendalikannya lewat SOAP (/api/dlna/action). */
(function () {
  'use strict';

  var LAST_DEVICE_KEY = 'rushtune_dlna_last_device';
  var state = {
    devices: [],
    selectedUdn: '',
    localIp: '',
    port: 7180,
    connected: false,
    castingTrackId: '',
    busy: false,
    discovering: false,
    volume: 40,
    volumeTimer: null
  };

  function $(id) { return document.getElementById(id); }

  function toast(msg) {
    if (typeof window.showToast === 'function') {
      try { window.showToast(msg); return; } catch (_) {}
    }
    console.info('[DLNA] ' + msg);
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function serverAvailable() {
    if (window.AndroidApp && typeof window.AndroidApp.openCastDialog === 'function') return false;
    return /^https?:$/.test(location.protocol);
  }

  function selectedDevice() {
    for (var i = 0; i < state.devices.length; i++) {
      if (state.devices[i].udn === state.selectedUdn) return state.devices[i];
    }
    return null;
  }

  function setStatus(text, isError) {
    var el = $('dlnaStatus');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('is-error', !!isError);
  }

  function loadLastDevice() {
    try { return localStorage.getItem(LAST_DEVICE_KEY) || ''; } catch (_) { return ''; }
  }
  function saveLastDevice(udn) {
    try {
      if (udn) localStorage.setItem(LAST_DEVICE_KEY, udn);
      else localStorage.removeItem(LAST_DEVICE_KEY);
    } catch (_) {}
  }

  function absoluteUrl(pathOrUrl) {
    var raw = String(pathOrUrl || '');
    if (!raw) return '';
    if (/^https?:\/\//i.test(raw)) return raw;
    var host = state.localIp || location.hostname || '127.0.0.1';
    var port = state.port || 7180;
    return 'http://' + host + ':' + port + (raw.charAt(0) === '/' ? raw : '/' + raw);
  }

  async function resolveMediaUrl(track) {
    if (!track) return '';
    var url = '';
    if (track.file_name) {
      url = '/downloads/' + encodeURIComponent(track.file_name);
    } else {
      var dl = window.player && window.player.downloadedMap && window.player.downloadedMap.get(track.id);
      if (dl) {
        url = '/downloads/' + encodeURIComponent(dl);
      } else {
        var cached = window.player && window.player.resolvedCache && window.player.resolvedCache.get(track.id);
        if (cached && cached.streamUrl) {
          url = cached.streamUrl;
        } else {
          url = '/api/proxy-audio?id=' + encodeURIComponent(track.id || '')
            + '&title=' + encodeURIComponent(track.title || '')
            + '&artist=' + encodeURIComponent(track.artist || '');
        }
      }
    }
    return absoluteUrl(url);
  }

  async function action(payload) {
    var res = await fetch('/api/dlna/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify(payload)
    });
    var data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) {
      throw new Error((data && data.error) || ('Server menolak permintaan (' + res.status + ')'));
    }
    if (data && data.ok === false) {
      throw new Error(data.error || 'Perangkat DLNA menolak aksi');
    }
    return data || { ok: true };
  }

  function renderDevices() {
    var list = $('dlnaDeviceList');
    if (!list) return;
    if (!state.devices.length) {
      list.innerHTML = '';
      return;
    }
    var html = '';
    for (var i = 0; i < state.devices.length; i++) {
      var d = state.devices[i];
      var canControl = !!d.av_control_url;
      var meta = [d.model || '', d.ip || ''].filter(Boolean).join(' · ');
      var active = d.udn === state.selectedUdn;
      html += '<button type="button" class="dlna-device' + (active ? ' is-active' : '') + '" role="option" aria-selected="' + (active ? 'true' : 'false') + '" data-udn="' + esc(d.udn) + '"'
        + (canControl ? '' : ' disabled title="Perangkat tidak punya layanan AVTransport"') + '>'
        + '<span class="msr dlna-device-icon" aria-hidden="true">&#xe63b;</span>'
        + '<span class="dlna-device-text">'
        + '<span class="dlna-device-name">' + esc(d.name || 'Perangkat DLNA') + '</span>'
        + (meta ? '<span class="dlna-device-meta">' + esc(meta) + '</span>' : '')
        + '</span>'
        + '<span class="dlna-device-check msr" aria-hidden="true">&#xe5ca;</span>'
        + '</button>';
    }
    list.innerHTML = html;
  }

  function syncUi() {
    var dev = selectedDevice();
    var hasDev = !!dev;
    var busy = state.busy || state.discovering;
    var playBtn = $('dlnaPlayBtn');
    var pauseBtn = $('dlnaPauseBtn');
    var resumeBtn = $('dlnaResumeBtn');
    var stopBtn = $('dlnaStopBtn');
    var vol = $('dlnaVolume');
    var volVal = $('dlnaVolumeValue');
    var refresh = $('dlnaRefreshBtn');
    if (playBtn) playBtn.disabled = busy || !hasDev;
    if (pauseBtn) pauseBtn.disabled = busy || !hasDev || !state.connected;
    if (resumeBtn) resumeBtn.disabled = busy || !hasDev || !state.connected;
    if (stopBtn) stopBtn.disabled = busy || !hasDev || !state.connected;
    if (vol) vol.disabled = busy || !hasDev || !dev.rc_control_url;
    if (volVal) volVal.textContent = state.volume + '%';
    if (vol && document.activeElement !== vol) vol.value = String(state.volume);
    if (refresh) refresh.disabled = state.discovering;

    var now = $('dlnaNow');
    if (now) {
      var cur = window.player && window.player.currentTrack;
      if (state.connected && dev) {
        now.textContent = cur && cur.id
          ? 'Dikirim ke ' + dev.name + ': ' + (cur.title || 'Tanpa judul')
          : 'Terhubung ke ' + dev.name;
        now.classList.add('is-active');
      } else {
        now.textContent = 'Belum ada lagu dikirim. Pilih perangkat lalu tekan Putar di Perangkat Ini.';
        now.classList.remove('is-active');
      }
    }
    var nav = $('navSidebarDlna');
    if (nav) nav.style.color = state.connected ? 'var(--md-sys-color-primary, #1ed760)' : '';
  }

  async function probeStatus() {
    var dev = selectedDevice();
    if (!dev || !dev.av_control_url) return;
    try {
      var data = await action({
        action: 'status',
        av_control_url: dev.av_control_url,
        rc_control_url: dev.rc_control_url || ''
      });
      if (data && data.volume !== null && data.volume !== undefined && !isNaN(Number(data.volume))) {
        state.volume = Math.max(0, Math.min(100, Number(data.volume)));
        syncUi();
      }
    } catch (_) {}
  }

  function selectDevice(udn, silent) {
    var found = null;
    for (var i = 0; i < state.devices.length; i++) {
      if (state.devices[i].udn === udn) { found = state.devices[i]; break; }
    }
    if (!found || !found.av_control_url) return;
    if (state.selectedUdn !== udn) {
      state.connected = false;
      state.castingTrackId = '';
      state.selectedUdn = udn;
      saveLastDevice(udn);
    }
    renderDevices();
    syncUi();
    if (!silent) setStatus('Perangkat dipilih: ' + (found.name || 'Perangkat DLNA'), false);
    probeStatus();
  }

  async function discover() {
    if (state.discovering) return;
    if (!serverAvailable()) {
      state.devices = [];
      state.selectedUdn = '';
      renderDevices();
      setStatus('DLNA / UPnP hanya tersedia di RushTune desktop/web (server lokal). Di Android gunakan Google Cast.', true);
      syncUi();
      return;
    }
    state.discovering = true;
    setStatus('Mencari perangkat DLNA di jaringan Wi-Fi yang sama…', false);
    syncUi();
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 15000);
    try {
      var res = await fetch('/api/dlna/discover?timeout=2500', {
        signal: ctrl ? ctrl.signal : undefined,
        cache: 'no-store'
      });
      var data = null;
      try { data = await res.json(); } catch (_) {}
      if (!res.ok || !data) throw new Error('Server tidak merespons (' + res.status + ')');
      if (data.local_ip) state.localIp = String(data.local_ip);
      if (data.port) state.port = Number(data.port) || 7180;
      if (data.ok === false) {
        state.devices = [];
        renderDevices();
        setStatus('Pencarian gagal: ' + (data.error || 'tidak diketahui'), true);
        return;
      }
      state.devices = Array.isArray(data.devices) ? data.devices : [];
      var saved = state.selectedUdn || loadLastDevice();
      var stillThere = false;
      for (var i = 0; i < state.devices.length; i++) {
        if (state.devices[i].udn === saved && state.devices[i].av_control_url) { stillThere = true; break; }
      }
      state.selectedUdn = stillThere ? saved : '';
      renderDevices();
      if (!state.devices.length) {
        setStatus('Tidak ada perangkat DLNA ditemukan. Pastikan TV/speaker menyala, fitur DLNA/UPnP aktif, dan berada di Wi-Fi yang sama.', true);
      } else {
        setStatus('Ditemukan ' + state.devices.length + ' perangkat' + (state.selectedUdn ? '' : ' · pilih salah satu'), false);
        if (!state.selectedUdn && state.devices.length === 1 && state.devices[0].av_control_url) {
          selectDevice(state.devices[0].udn, true);
        }
      }
      if (state.connected) probeStatus();
    } catch (err) {
      var msg = err && err.name === 'AbortError'
        ? 'waktu pencarian habis'
        : (err && err.message ? err.message : 'gagal');
      setStatus('Pencarian DLNA gagal: ' + msg + '. Pastikan aplikasi berjalan lewat server RushTune.', true);
    } finally {
      clearTimeout(timer);
      state.discovering = false;
      syncUi();
    }
  }

  async function playCurrent(silent) {
    if (state.busy) return false;
    var dev = selectedDevice();
    var track = window.player && window.player.currentTrack;
    if (!dev) {
      if (!silent) toast('Pilih perangkat DLNA terlebih dahulu');
      return false;
    }
    if (!track || !track.id) {
      if (!silent) toast('Belum ada lagu yang diputar');
      return false;
    }
    state.busy = true;
    syncUi();
    try {
      var url = await resolveMediaUrl(track);
      if (!url) throw new Error('URL audio tidak tersedia');
      await action({
        action: 'play',
        av_control_url: dev.av_control_url,
        rc_control_url: dev.rc_control_url || '',
        url: url,
        title: track.title || 'RushTune',
        mime: track.mime || 'audio/mpeg'
      });
      state.connected = true;
      state.castingTrackId = String(track.id);
      try {
        if (window.player && typeof window.player.pause === 'function' && window.player.isPlaying) {
          window.player.pause();
        }
      } catch (_) {}
      if (!silent) toast('Memutar di ' + (dev.name || 'perangkat DLNA'));
      return true;
    } catch (err) {
      if (!silent) toast('DLNA: ' + (err && err.message ? err.message : 'gagal memutar'));
      return false;
    } finally {
      state.busy = false;
      syncUi();
    }
  }

  async function transport(name, okMsg) {
    if (state.busy) return;
    var dev = selectedDevice();
    if (!dev || !state.connected) {
      toast('Belum terhubung ke perangkat DLNA');
      return;
    }
    state.busy = true;
    syncUi();
    try {
      await action({
        action: name,
        av_control_url: dev.av_control_url,
        rc_control_url: dev.rc_control_url || ''
      });
      if (name === 'stop') {
        state.connected = false;
        state.castingTrackId = '';
      }
      if (okMsg) toast(okMsg);
    } catch (err) {
      toast('DLNA: ' + (err && err.message ? err.message : 'aksi gagal'));
    } finally {
      state.busy = false;
      syncUi();
    }
  }

  function sendVolume() {
    var dev = selectedDevice();
    if (!dev || !dev.rc_control_url) {
      state.volumeTimer = null;
      return;
    }
    var vol = state.volume;
    action({
      action: 'volume',
      av_control_url: dev.av_control_url,
      rc_control_url: dev.rc_control_url,
      volume: vol
    }).catch(function (err) {
      toast('DLNA volume: ' + (err && err.message ? err.message : 'gagal'));
    }).finally(function () { state.volumeTimer = null; });
  }

  function onVolumeInput() {
    var el = $('dlnaVolume');
    if (!el) return;
    var dev = selectedDevice();
    if (!dev || !dev.rc_control_url) {
      toast('Perangkat tidak mendukung pengaturan volume');
      el.value = String(state.volume);
      return;
    }
    state.volume = Math.max(0, Math.min(100, Number(el.value) || 0));
    var label = $('dlnaVolumeValue');
    if (label) label.textContent = state.volume + '%';
    if (state.volumeTimer) clearTimeout(state.volumeTimer);
    state.volumeTimer = setTimeout(sendVolume, 250);
  }

  function open() {
    var modal = $('modalDlna');
    if (!modal) return;
    if (typeof window.openProModal === 'function') {
      try { window.openProModal('modalDlna'); } catch (_) { modal.classList.add('show', 'open'); }
    } else {
      modal.classList.add('show', 'open');
      var bd = $('modalBackdrop');
      if (bd) bd.classList.add('show', 'open');
    }
    syncUi();
    discover();
  }

  function init() {
    var list = $('dlnaDeviceList');
    if (list) {
      list.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('.dlna-device') : null;
        if (!btn || btn.disabled) return;
        selectDevice(btn.getAttribute('data-udn'), false);
      });
    }
    var refresh = $('dlnaRefreshBtn');
    if (refresh) refresh.addEventListener('click', function () { discover(); });
    var playBtn = $('dlnaPlayBtn');
    if (playBtn) playBtn.addEventListener('click', function () { playCurrent(false); });
    var pauseBtn = $('dlnaPauseBtn');
    if (pauseBtn) pauseBtn.addEventListener('click', function () { transport('pause', 'Dijeda di perangkat DLNA'); });
    var resumeBtn = $('dlnaResumeBtn');
    if (resumeBtn) resumeBtn.addEventListener('click', function () { transport('resume', 'Dilanjutkan di perangkat DLNA'); });
    var stopBtn = $('dlnaStopBtn');
    if (stopBtn) stopBtn.addEventListener('click', function () { transport('stop', 'Dihentikan di perangkat DLNA'); });
    var vol = $('dlnaVolume');
    if (vol) vol.addEventListener('input', onVolumeInput);

    window.RushTuneDlna = {
      open: open,
      refresh: discover,
      playCurrent: function () { return playCurrent(false); },
      pause: function () { return transport('pause', 'Dijeda di perangkat DLNA'); },
      resume: function () { return transport('resume', 'Dilanjutkan di perangkat DLNA'); },
      stop: function () { return transport('stop', 'Dihentikan di perangkat DLNA'); },
      isConnected: function () { return state.connected; },
      getDevices: function () { return state.devices.slice(); },
      getState: function () {
        return {
          selectedUdn: state.selectedUdn,
          connected: state.connected,
          castingTrackId: state.castingTrackId,
          volume: state.volume,
          localIp: state.localIp,
          port: state.port
        };
      }
    };

    syncUi();

    // Saat lagu lokal berganti dan sedang cast DLNA, dorong lagu baru otomatis.
    setInterval(function () {
      if (!state.connected || state.busy || state.discovering) return;
      var cur = window.player && window.player.currentTrack;
      if (cur && cur.id && String(cur.id) !== state.castingTrackId) {
        playCurrent(true);
      }
    }, 2000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
