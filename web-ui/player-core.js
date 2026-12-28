/**
 * RushTune Player Core v0.3.1 (High-Performance Streaming & Web Audio Engine)
 * Integrates:
 * - Web Audio API 5-Band Graphic Equalizer (60Hz, 250Hz, 1kHz, 4kHz, 14kHz)
 * - RushTune DynamicsCompressorNode (DSP Loudness Normalizer)
 * - Custom User Playlists Management (CRUD saved in localStorage)
 * - Auto-Radio (Continuous YouTube Automix recommendation engine)
 * - Shuffle & Repeat modes
 * - Real-time streaming chunks with instant playback
 */
// Cache singkat /api/downloads: indeks pemutar dan panel Unduhan memakai data
// yang sama, jadi satu fetch dipakai bersama dan bisa diinvalidasi setelah hapus.
const __downloadsCache = { at: 0, data: null, promise: null };
function rushtifyGetDownloads(force = false) {
  const now = Date.now();
  if (!force && __downloadsCache.data && now - __downloadsCache.at < 5000) return Promise.resolve(__downloadsCache.data);
  if (!force && __downloadsCache.promise) return __downloadsCache.promise;
  const p = fetch('/api/downloads')
    .then(r => (r.ok ? r.json() : null))
    .catch(() => null)
    .then(d => { if (d) { __downloadsCache.data = d; __downloadsCache.at = Date.now(); } return d; })
    .finally(() => { if (__downloadsCache.promise === p) __downloadsCache.promise = null; });
  __downloadsCache.promise = p;
  return p;
}
if (typeof window !== 'undefined') {
  window.rushtifyGetDownloads = rushtifyGetDownloads;
  window.rushtifyInvalidateDownloads = () => { __downloadsCache.at = 0; __downloadsCache.data = null; };
}

import { NativeAudioElement } from './hybrid-audio.js';

export class PlayerCore {
  constructor(options = {}) {
    const { onTimeUpdate, onTrackChange, onStateChange, onLoading, onQueueUpdate, onSpeedChange, onTrackSkipped } = options;
    const __hybridBridge = (typeof window !== 'undefined' && window.AndroidApp) ? window.AndroidApp : null;
    this.hybrid = !!(__hybridBridge && typeof __hybridBridge.hybridAvailable === 'function' && __hybridBridge.hybridAvailable());
    this.audio = this.hybrid ? new NativeAudioElement() : new Audio();
    if (this.hybrid) this.audio.attach(this);
    this.crossfadeDeck = new Audio();
    this.crossfadeDeck.crossOrigin = 'anonymous';
    this.crossfadeDeck.preload = 'auto';
    this.isAndroid = typeof navigator !== 'undefined' && (/android/i.test(navigator.userAgent) || (typeof location !== 'undefined' && location.search.includes('platform=android')));
    this.audio.crossOrigin = 'anonymous';
    this.audio.preload = 'auto';

    // Ensure Web Audio context resumes immediately on Android/mobile touch interactions
    if (typeof window !== 'undefined') {
      const resumeCtx = () => {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
      };
      window.addEventListener('touchstart', resumeCtx, { passive: true });
      window.addEventListener('click', resumeCtx, { passive: true });
    }

    this.onTimeUpdate = onTimeUpdate || (() => {});
    this.onTrackChange = onTrackChange || (() => {});
    this.onStateChange = onStateChange || (() => {});
    this.onLoading = onLoading || (() => {});
    this.onQueueUpdate = onQueueUpdate || (() => {});
    this.onSpeedChange = onSpeedChange || (() => {});
    this.onTrackSkipped = onTrackSkipped || (() => {});

    this.currentTrack = null;
    this.queue = [];
    this.queueIndex = -1;
    this._hybridOrder = [];
    try {
      const fq = JSON.parse(localStorage.getItem('rushtify_fixed_queue') || '[]');
      this.fixedQueue = Array.isArray(fq) ? fq : [];
    } catch (_) {
      this.fixedQueue = [];
    }
    this.cacheIndexKey = 'rushtify_cache_index_v2';
    this.isSuperPowerSave = false;
    this._loadingMoreCandidates = false;
    this._candidatePage = 0;
    this._lastCandidateLoadAt = 0;
    this.isPlaying = false;
    this.isMuted = false;
    this.lastVolume = 0.9;
    this.normalizationEnabled = false;
    this.autoRadioEnabled = true;
    this.shuffleMode = localStorage.getItem('rushtify_shuffle_mode') === 'true';
    this.repeatMode = 'off'; // 'off', 'all', 'one'
    this.playCounter = 0;
    this.activePlayId = 0;
    this.abortController = null;
    this.prevVocalEnergy = 0;
    this.sessionPlayedIds = new Set(); // Session-aware history to prevent repeating recommendations
    this.resolvedCache = new Map(); // In-memory instant stream URL cache
    this.blobUrlCache = new Map(); // In-memory Blob URLs for 0ms cached audio playback
    this.downloadedMap = new Map(); // trackId -> file_name for local disk downloads
    this.activeCacheQueue = new Set();
    try {
      this.playCounts = JSON.parse(localStorage.getItem('rushtify_play_counts') || '{}');
    } catch (_) {
      this.playCounts = {};
    }
    this.lastArtistThumbnail = '';
    this.trackSpeeds = {};
    this.skipPenalties = {};
    this.loadSkipPenalties();

    // Audio Quality & Offline Preload Cache Settings
    this.settings = Object.assign({
      audioQuality: 'adaptive', // 'adaptive', 'high', 'standard', 'saver'
      autoPreloadNext: true,
      autoCacheFavorites: true,
      offlineCacheFirst: true,
      superPowerSave: true,
      tempCacheLimitMb: 50,
      fixedCacheThreshold: 3,
      skipSilenceEnabled: true,
      contentFilterMode: 'all',
      listenBrainzToken: '',
      listenBrainzEnabled: false,
      discordRpcEnabled: false,
      discordClientId: '',
      ytHistoryReporter: false,
      maxCacheMb: 1024,
      ytMusicCookie: '',
      spotifyClientId: '',
      backendInstance: 'official',
      sponsorBlockEnabled: true,
      crossfadeSeconds: 15,
      crossfadeDuration: 15,
      autoEqProfile: 'off',
      smartPrecacheNext: true,
      // Tahap 1 — Engine Audio Metrolist (native Android + desktop)
      wifiQuality: 'high',
      cellularQuality: 'saver',
      autoSkipOnError: false,
      audioOffload: true,
      dseeBwe: false,
      volumeNormalization: false,
      loudnessTarget: -14,
      bluetoothAacMatch: true,
      automix: true,
      preResolvePct: 10,
      // Tahap 4 — Privasi, pemutar lengkap, konten & personalisasi
      pausePlayHistory: false,
      pauseSearchHistory: false,
      persistentQueue: true,
      preventDuplicates: true,
      pauseOnMute: false,
      seekStepSeconds: 10,
      smartShuffle: false,
      contentCountry: 'ID',
      contentLang: 'id',
      hideVideo: false,
      hideShorts: false,
      flagSecure: false,
      keepScreenOn: false,
      hideStatusBar: false,
      initialTab: 'home',
      gridSize: 'm',
      highRefresh: false
    }, JSON.parse(localStorage.getItem('rushtify_player_settings') || localStorage.getItem('aster_player_settings') || '{}'));

    this.refreshDownloadedIndex();

    this.sponsorSegments = [];
    this.crossfading = false;
    this.autoEqProfiles = {
      'off': { name: 'Flat / Asli (Off)', gains: [0, 0, 0, 0, 0] },
      'harman': { name: 'Harman In-Ear Target', gains: [4, 1, -1, 3, 2] },
      'sony_xm4_xm5': { name: 'Sony WH-1000XM4 / XM5', gains: [-3, -1, 2, 4, 3] },
      'airpods_pro': { name: 'Apple AirPods Pro 1 / 2', gains: [2, 0, 1, 2, 3] },
      'galaxy_buds': { name: 'Samsung Galaxy Buds 2 / Pro', gains: [1, 0, -1, 2, 1] },
      'moondrop_chu': { name: 'Moondrop Chu / Chu II / Aria', gains: [2, 1, 0, -2, 1] },
      'sennheiser_hd600': { name: 'Sennheiser HD 600 / HD 650', gains: [5, 2, 0, 1, 2] },
      'ath_m50x': { name: 'Audio-Technica ATH-M50x', gains: [-2, -1, 1, -2, 1] },
      'tangzu_waner': { name: "Tangzu Wan'er / 7Hz Zero", gains: [3, 1, 0, -1, 2] },
      'bass_boost': { name: 'Bass Boost +6dB (Sub-Bass Pump)', gains: [6, 4, 0, 0, 0] },
      'vocal_clarity': { name: 'Vocal Clarity & Acoustic', gains: [-2, 0, 4, 3, 2] }
    };

    // EQ bands configuration
    this.eqFreqs = [60, 250, 1000, 4000, 14000];
    this.fxReverb = 0;       // 0..1 — jumlah efek gema ruang
    this.fxVirtualizer = 0;  // 0..1 — pelebaran stereo (virtualizer 3D)
    this.eqBands = [];
    this.eqGains = [0, 0, 0, 0, 0];

    this.loadLibraryData();
    this.setupListeners();
    try {
      window.addEventListener('rushtune:audiostatus', (e) => this.applyAudioStatus(e && e.detail));
    } catch (_) {}
    this.applyAudioEngineSettings();
    this.setupMediaSession();
    this.startProgressLoop();
    if (this.settings.persistentQueue !== false) this.restorePersistentQueue();
  }

  saveSettings(newSettings) {
    Object.assign(this.settings, newSettings);
    // Normalisasi mirror key ganda agar semua jalur UI konsisten (Tahap 1):
    // tiga kontrol cache menulis key berbeda, slider lama menulis
    // crossfadeDuration, dan quality-pills lama menulis audioQuality.
    if (newSettings && typeof newSettings === 'object') {
      const cacheHit = ['tempCacheLimitMb', 'maxCacheMb', 'cacheSizeMb'].find(k => k in newSettings);
      if (cacheHit) {
        const v = Number(newSettings[cacheHit]);
        if (Number.isFinite(v) && v > 0) {
          this.settings.tempCacheLimitMb = v;
          this.settings.maxCacheMb = v;
          this.settings.cacheSizeMb = v;
        }
      }
      if ('wifiQuality' in newSettings) this.settings.audioQuality = newSettings.wifiQuality;
      else if ('audioQuality' in newSettings) this.settings.wifiQuality = newSettings.audioQuality;
      if ('crossfadeDuration' in newSettings) this.settings.crossfadeSeconds = newSettings.crossfadeDuration;
      else if ('crossfadeSeconds' in newSettings) this.settings.crossfadeDuration = newSettings.crossfadeSeconds;
    }
    try {
      localStorage.setItem('rushtify_player_settings', JSON.stringify(this.settings)); localStorage.setItem('aster_player_settings', JSON.stringify(this.settings));
    } catch (e) {}
    // Terapkan langsung ke engine native tanpa restart
    try {
      if (window.AndroidApp && typeof window.AndroidApp.hybridSetAudioConfig === 'function') {
        window.AndroidApp.hybridSetAudioConfig(JSON.stringify(this.settings));
      }
    } catch (e) {}
    if (newSettings && ('autoSkipOnError' in newSettings || 'crossfadeSeconds' in newSettings || 'crossfadeDuration' in newSettings)) {
      this.applyAudioEngineSettings();
    }
  }

  /** Sinkronkan opsi engine ke native & perbarui badge codec/kualitas di UI. */
  applyAudioEngineSettings() {
    try {
      // Push config settings saat startup agar native tidak tertahan di default
      // Pref/konstanta sampai saveSettings pertama (dipanggil dari konstruktor).
      if (window.AndroidApp && typeof window.AndroidApp.hybridSetAudioConfig === 'function') {
        window.AndroidApp.hybridSetAudioConfig(JSON.stringify(this.settings));
      }
      if (window.AndroidApp && typeof window.AndroidApp.hybridGetAudioStatus === 'function') {
        this.applyAudioStatus(JSON.parse(window.AndroidApp.hybridGetAudioStatus() || '{}'));
      }
    } catch (e) {}
  }

  applyAudioStatus(s) {
    if (!s) return;
    this.audioStatus = Object.assign({}, this.audioStatus || {}, s);
    try {
      const badge = document.getElementById('audioCodecBadge');
      if (badge) {
        const codec = s.streamCodec || s.codec || 'Opus';
        const bitrate = s.bitrateKbps ? ` · ${s.bitrateKbps} kbps` : '';
        const extra = s.cacheHit ? ' · cache' : (s.offload ? ' · offload' : '');
        badge.textContent = `${codec}${bitrate}${extra}`;
        badge.title = s.resolvedBy ? `Resolver: ${s.resolvedBy} · Codec BT: ${s.codec || '-'}` : '';
      }
      const lufsEl = document.getElementById('audioLufsBadge');
      if (lufsEl && typeof s.lufs === 'number' && s.lufs > -50) {
        lufsEl.textContent = `LUFS ${s.lufs.toFixed(1)}`;
      }
    } catch (e) {}
  }

  /** Daftar perangkat output audio (MediaRouter2 / setSinkId). */
  async getAudioOutputs() {
    try {
      if (window.AndroidApp && typeof window.AndroidApp.hybridGetAudioOutputs === 'function') {
        const raw = await window.AndroidApp.hybridGetAudioOutputs();
        const o = JSON.parse(raw || '{}');
        return Array.isArray(o.devices) ? o.devices : [];
      }
      if (this.audio && typeof this.audio.setSinkId === 'function' && navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
        const devs = await navigator.mediaDevices.enumerateDevices();
        return devs.filter(d => d.kind === 'audiooutput').map(d => ({
          id: d.deviceId, name: d.label || 'Speaker', selected: false, type: 'audiooutput'
        }));
      }
    } catch (e) {}
    return [];
  }

  async selectAudioOutput(id) {
    try {
      if (window.AndroidApp && typeof window.AndroidApp.hybridSelectAudioOutput === 'function') {
        return !!window.AndroidApp.hybridSelectAudioOutput(id);
      }
      if (this.audio && typeof this.audio.setSinkId === 'function') {
        await this.audio.setSinkId(id);
        return true;
      }
    } catch (e) {}
    return false;
  }

  // --- SKIP PENALTY & SMART ADAPTIVE RECOMMENDATION FATIGUE ---
  loadSkipPenalties() {
    try {
      this.skipPenalties = JSON.parse(localStorage.getItem('rushtify_skip_penalties') || '{}');
    } catch (e) {
      this.skipPenalties = {};
    }
  }

  saveSkipPenalties() {
    try {
      localStorage.setItem('rushtify_skip_penalties', JSON.stringify(this.skipPenalties));
    } catch (e) {}
  }

  getSkipPenalty(trackId) {
    if (!trackId || !this.skipPenalties || !this.skipPenalties[trackId]) return 0;
    const entry = this.skipPenalties[trackId];
    // Natural time-based decay: if skipped > 7 days ago, decay 1 penalty point every 7 days
    const daysSince = (Date.now() - (entry.lastSkipped || 0)) / (1000 * 60 * 60 * 24);
    if (daysSince >= 7 && entry.penalty > 0) {
      const decayPoints = Math.floor(daysSince / 7);
      entry.penalty = Math.max(0, entry.penalty - decayPoints);
      this.saveSkipPenalties();
    }
    return entry.penalty || 0;
  }

  isSkippedTooOften(trackId) {
    return this.getSkipPenalty(trackId) >= 3;
  }

  recordSkip(track, curSec = 0, durSec = 0) {
    if (!track || !track.id) return;
    const ratio = durSec > 0 ? (curSec / durSec) : 0;
    // Jika lagu sudah didengarkan lebih dari 85% atau tinggal sedikit lagi, jangan penalti (anggap selesai)
    if (durSec > 15 && ratio >= 0.85) {
      this.recordTrackCompleted(track);
      return;
    }

    const id = track.id;
    const now = Date.now();
    const existing = this.skipPenalties[id] || { count: 0, penalty: 0, lastSkipped: now, title: track.title, artist: track.artist };
    existing.count = (existing.count || 0) + 1;
    existing.penalty = (existing.penalty || 0) + 1;
    existing.lastSkipped = now;
    existing.title = track.title || existing.title;
    existing.artist = track.artist || existing.artist;
    this.skipPenalties[id] = existing;
    this.saveSkipPenalties();

    console.log(`[PlayerCore] Track skipped: "${track.title}" (penalty: ${existing.penalty}, skips: ${existing.count})`);

    if (typeof this.onTrackSkipped === 'function') {
      try {
        this.onTrackSkipped(track, existing.penalty, existing.count);
      } catch (_) {}
    }
  }

  recordTrackCompleted(track) {
    if (!track || !track.id) return;
    const id = track.id;
    if (this.skipPenalties && this.skipPenalties[id]) {
      const p = this.skipPenalties[id];
      if (p.penalty > 0) {
        p.penalty = Math.max(0, p.penalty - 1);
        this.saveSkipPenalties();
        console.log(`[PlayerCore] Track completed: "${track.title}" (penalty decayed to: ${p.penalty})`);
      }
    }
  }

  resetAllSkipPenalties() {
    this.skipPenalties = {};
    try {
      localStorage.removeItem('rushtify_skip_penalties');
    } catch (e) {}
    console.log('[PlayerCore] All skip penalties reset.');
  }

  // --- AUTOEQ HEADPHONE CALIBRATION ENGINE ---
  applyAutoEqProfile(profileKey) {
    if (!this.autoEqProfiles[profileKey]) profileKey = 'off';
    this.settings.autoEqProfile = profileKey;
    this.saveSettings({ autoEqProfile: profileKey });
    const profile = this.autoEqProfiles[profileKey];
    if (profile) {
      this.setEqGains(profile.gains);
      return profile.name;
    }
    return 'Off';
  }

  // --- SPONSORBLOCK FOR MUSIC STREAMS (INTRO / NON-MUSIC SKIPPER) ---
  async fetchSponsorBlockSegments(videoId) {
    this.sponsorSegments = [];
    if (!this.settings.sponsorBlockEnabled || !videoId) return;
    try {
      const url = `https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(videoId)}&categories=[%22sponsor%22,%22intro%22,%22outro%22,%22music_offtopic%22,%22preview%22]`;
      const res = await fetch(url, { signal: AbortSignal.timeout(3500) });
      if (res.ok) {
        const data = await res.json();
        this.sponsorSegments = (data || []).map(d => ({
          start: d.segment[0],
          end: d.segment[1],
          category: d.category
        }));
        console.log(`[PlayerCore] SponsorBlock: loaded ${this.sponsorSegments.length} skip segments for ${videoId}`);
      }
    } catch (_) {}
  }

  checkSponsorBlockSkip(curSec) {
    if (!this.settings.sponsorBlockEnabled || !this.sponsorSegments || !this.sponsorSegments.length) return;
    for (const seg of this.sponsorSegments) {
      if (curSec >= seg.start && curSec < seg.end - 0.4) {
        const skipTarget = seg.end + 0.1;
        console.log(`[PlayerCore] SponsorBlock jumping from ${curSec.toFixed(1)}s to ${skipTarget.toFixed(1)}s (${seg.category})`);
        this.audio.currentTime = skipTarget;
        if (typeof showToast === 'function') {
          showToast(`SponsorBlock: Melewati bagian non-musik [${Math.floor(seg.start)}s - ${Math.floor(seg.end)}s]`);
        }
        break;
      }
    }
  }

  // --- SMART PRE-CACHING FOR ZERO-LATENCY NEXT TRACK ---
  async precacheStreamUrl(streamUrl) {
    if (!this.settings.autoPreloadNext || !streamUrl) return;
    try {
      const cache = await this.getCacheStorage();
      if (!cache) return;
      const match = await cache.match(streamUrl);
      if (!match) {
        const res = await fetch(streamUrl, {
          headers: { 'Range': 'bytes=0-1572863' },
          signal: AbortSignal.timeout(6000)
        });
        if (res.ok || res.status === 206) {
          await cache.put(streamUrl, res);
          console.log('[PlayerCore] Pre-cached audio buffer for upcoming track');
        }
      }
    } catch (_) {}
  }

  // --- METROLST-STYLE DUAL-DECK EQUAL-POWER CROSSFADE & GAPLESS ENGINE ---
  async resolveTrackUrlFast(track) {
    if (!track) return null;
    const dl = track.file_name || (track.id ? this.downloadedMap.get(track.id) : null);
    if (dl) return `/downloads/${encodeURIComponent(dl)}`;
    if (track.id && this.settings.offlineCacheFirst !== false) {
      const cached = await this.getCachedAudioSrc(track.id);
      if (cached) return cached;
    }
    const mem = track.id ? this.resolvedCache.get(track.id) : null;
    const streamUrl = track.streamUrl || (mem && mem.streamUrl);
    if (streamUrl) return `/api/proxy-audio?url=${encodeURIComponent(streamUrl)}`;
    if (track.id) {
      return `/api/proxy-audio?id=${encodeURIComponent(track.id)}&title=${encodeURIComponent(track.title || '')}&artist=${encodeURIComponent(track.artist || '')}`;
    }
    return null;
  }

  getUpcomingTrackInfo() {
    if (!this.queue || !this.queue.length || this.repeatMode === 'one') return null;
    let nextIdx = this.queueIndex + 1;
    if (nextIdx >= this.queue.length) {
      if (this.repeatMode === 'all') nextIdx = 0;
      else return null;
    }
    const track = this.queue[nextIdx];
    return track ? { track, index: nextIdx } : null;
  }

  async checkCrossfadeTrigger(curSec, durSec) {
    if (this.hybrid) return;
    if (!durSec || durSec <= 8 || this.crossfading) return;
    const remaining = durSec - curSec;
    const upcoming = this.getUpcomingTrackInfo();
    if (!upcoming) return;

    const rawX = this.settings.crossfadeSeconds !== undefined
      ? this.settings.crossfadeSeconds
      : (this.settings.crossfadeDuration !== undefined ? this.settings.crossfadeDuration : 15);
    const xSec = Math.max(0, Math.min(20, Number(rawX) || 0));

    const getAvgEnergy = () => {
      if (!this.analyser) return null;
      try {
        const bins = new Uint8Array(this.analyser.frequencyBinCount);
        this.analyser.getByteFrequencyData(bins);
        let sum = 0;
        for (let i = 0; i < bins.length; i++) sum += bins[i];
        return bins.length ? sum / bins.length : null;
      } catch (_) {
        return null;
      }
    };

    // Pre-warm secondary deck before end for 0ms Gapless / Crossfade readiness
    if (remaining <= Math.max(12, xSec + 6) && this._prewarmedTrackId !== upcoming.track.id) {
      this._prewarmedTrackId = upcoming.track.id;
      this.resolveTrackUrlFast(upcoming.track).then(url => {
        if (url && this._prewarmedTrackId === upcoming.track.id && !this.crossfading) {
          this.crossfadeDeck.src = url;
          this.crossfadeDeck.load();
        }
      }).catch(() => {});
    }

    const avgEnergyPre = remaining <= 18 ? getAvgEnergy() : (curSec < 10 ? getAvgEnergy() : null);
    if (this.settings.skipSilenceEnabled !== false && avgEnergyPre !== null && avgEnergyPre < 3) {
      this._silentTickCount = (this._silentTickCount || 0) + 1;
      if (this._silentTickCount >= 2) {
        if (curSec >= 0.5 && curSec < 10 && durSec > 20) {
          this.audio.currentTime = Math.min(durSec - 1, curSec + 1.2);
          this._silentTickCount = 0;
          return;
        }
        if (durSec > 20 && remaining <= 18 && remaining > 0.6 && xSec <= 0) {
          this._silentTickCount = 0;
          this.next(false);
          return;
        }
      }
    } else {
      this._silentTickCount = 0;
    }
    const earlyTrailingSilence = this.settings.skipSilenceEnabled !== false && avgEnergyPre !== null && avgEnergyPre < 3 && remaining > 0.6 && remaining <= 18 && durSec > 20;
    if (xSec <= 0 || durSec <= xSec + 4 || (!earlyTrailingSilence && remaining > xSec) || remaining <= 0.2) return;

    this.crossfading = true;
    const initialVol = this.isMuted ? 0 : (this.audio.volume || 0.9);
    const nextUrl = this.crossfadeDeck.src && this._prewarmedTrackId === upcoming.track.id
      ? this.crossfadeDeck.src
      : await this.resolveTrackUrlFast(upcoming.track);

    if (!nextUrl || !this.isPlaying) {
      this.crossfading = false;
      return;
    }

    if (this.crossfadeDeck.src !== nextUrl) {
      this.crossfadeDeck.src = nextUrl;
    }
    this.crossfadeDeck.currentTime = 0;
    this.crossfadeDeck.volume = 0;
    this.crossfadeDeck.play().catch(() => {});

    const fadeStepMs = 60;
    const steps = Math.max(10, Math.round((xSec * 1000) / fadeStepMs));
    let curStep = 0;
    if (this._crossfadeTimer) clearInterval(this._crossfadeTimer);

    this._crossfadeTimer = setInterval(() => {
      curStep++;
      const progress = Math.min(1, curStep / steps);
      const theta = progress * (Math.PI / 2);
      // Equal-power trigonometric crossfade: cos^2 + sin^2 = 1 (zero loudness dip)
      this.audio.volume = Math.max(0, initialVol * Math.cos(theta));
      this.crossfadeDeck.volume = Math.min(initialVol, initialVol * Math.sin(theta));

      const avgEnergyNow = progress >= 0.45 ? getAvgEnergy() : null;
      const silentTailCut = avgEnergyNow !== null && avgEnergyNow < 3;
      if (progress >= 1 || silentTailCut || !this.isPlaying) {
        clearInterval(this._crossfadeTimer);
        this._crossfadeTimer = null;
        if (this.isPlaying) {
          const handoffTime = this.crossfadeDeck.currentTime || 0;
          try { this.crossfadeDeck.pause(); } catch (_) {}
          this.queueIndex = upcoming.index;
          this.currentTrack = this.cleanTrack(upcoming.track);
          if (this.currentTrack.id) this.sessionPlayedIds.add(this.currentTrack.id);
          this.recordTrackPlay(this.currentTrack);
          this.submitListenBrainz(this.currentTrack, 'playing_now');
          this.onTrackChange(this.currentTrack);
          this.onQueueUpdate(this.queue, this.queueIndex);
          this.updateMediaSession(this.currentTrack);
          this.audio.src = nextUrl;
          this.audio.volume = initialVol;
          this.audio.currentTime = handoffTime;
          this.audio.play().catch(() => {});
          this.savePersistentQueue(false);
          this.preloadNextInQueue();
        } else {
          try { this.crossfadeDeck.pause(); } catch (_) {}
          this.audio.volume = initialVol;
        }
        this.crossfading = false;
      }
    }, fadeStepMs);
  }

  // --- OFFLINE CACHE STORAGE ---
  async getCacheStorage() {
    if ('caches' in window) {
      try {
        return await caches.open('aster-audio-cache-v1');
      } catch (e) {}
    }
    return null;
  }

  async submitListenBrainz(track, listenType = 'playing_now') {
    const token = (this.settings.listenBrainzToken || '').trim();
    if (!this.settings.listenBrainzEnabled || !token || !track || !track.title) return;
    try {
      const payload = {
        listen_type: listenType,
        payload: [
          {
            ...(listenType === 'single' ? { listened_at: Math.floor(Date.now() / 1000) } : {}),
            track_metadata: {
              artist_name: track.artist || 'Unknown Artist',
              track_name: track.title,
              additional_info: {
                media_player: 'RushTune',
                submission_client: 'RushTune',
                duration_ms: track.duration ? Math.round(Number(track.duration) * 1000) : undefined
              }
            }
          }
        ]
      };
      await fetch('https://api.listenbrainz.org/1/submit-listens', {
        method: 'POST',
        headers: {
          'Authorization': `Token ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });
    } catch (_) {}
  }

  // Discord Rich Presence via IPC lokal (best-effort; butuh Client ID aplikasi Discord pengguna).
  _updateDiscordPresence(track) {
    try {
      const clientId = (this.settings.discordClientId || '').trim();
      if (!this.settings.discordRpcEnabled || !clientId) return;
      const activity = track && track.title ? {
        details: track.title,
        state: track.artist || '',
        assets: { large_text: 'RushTune' },
        timestamps: { start: Date.now() },
        instance: false,
      } : null;
      const send = () => {
        try {
          this._discordWs?.send(JSON.stringify({
            cmd: 'SET_ACTIVITY',
            args: { pid: 0, activity },
            nonce: String(Date.now()),
          }));
        } catch (_) {}
      };
      if (this._discordWs && this._discordWs.readyState === 1) { send(); return; }
      const ws = new WebSocket('ws://127.0.0.1:6463/?v=1');
      this._discordWs = ws;
      ws.onopen = () => ws.send(JSON.stringify({ v: 1, client_id: clientId }));
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg && msg.evt === 'READY') send();
        } catch (_) {}
      };
      ws.onerror = () => { try { ws.close(); } catch (_) {} if (this._discordWs === ws) this._discordWs = null; };
    } catch (_) {}
  }

  // YouTube History Reporter (best-effort): laporkan lagu selesai didengar ke
  // riwayat akun YouTube Music memakai SAPISIDHASH dari cookie pengguna sendiri.
  async reportYouTubeWatchHistory(track) {
    if (!this.settings.ytHistoryReporter || !track || !track.id || track.id.length !== 11) return;
    try {
      const cookieStr = this.settings.ytMusicCookie || '';
      const m1 = cookieStr.match(/SAPISID=([^;]+)/);
      const m2 = cookieStr.match(/__Secure-3PAPISID=([^;]+)/);
      const sapisid = (m1 && m1[1]) || (m2 && m2[1]) || '';
      if (!sapisid) return;
      const visitorData = (() => { try { return localStorage.getItem('rushtune_yt_visitor_data') || ''; } catch (_) { return ''; } })();
      const ts = Math.floor(Date.now() / 1000);
      const origin = 'https://music.youtube.com';
      const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(`${ts} ${sapisid} ${origin}`));
      const hex = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
      const headers = {
        'Content-Type': 'application/json',
        'Authorization': `SAPISIDHASH ${ts}_${hex}`,
        'Origin': origin,
        ...(visitorData ? { 'X-Goog-Visitor-Id': visitorData } : {}),
      };
      await fetch('https://music.youtube.com/youtubei/v1/history/join', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20240101.01.00', hl: 'en', gl: 'US', ...(visitorData ? { visitorData } : {}) } },
          videoId: track.id,
          watchTime: Math.round(Number(track.duration) || 0),
        }),
      });
    } catch (_) {}
  }

  saveLongTrackPosition(track, sec) {
    if (!track || !track.id || !track.duration || Number(track.duration) < 900) return;
    try {
      const map = JSON.parse(localStorage.getItem('rushtify_long_track_positions') || '{}');
      map[track.id] = Math.floor(sec || 0);
      localStorage.setItem('rushtify_long_track_positions', JSON.stringify(map));
    } catch (_) {}
  }

  getLongTrackPosition(trackId) {
    if (!trackId) return 0;
    try {
      const map = JSON.parse(localStorage.getItem('rushtify_long_track_positions') || '{}');
      return Number(map[trackId]) || 0;
    } catch (_) {
      return 0;
    }
  }

  async getCacheSizeMb() {
    const cache = await this.getCacheStorage();
    if (!cache) return '0.0';
    try {
      const keys = await cache.keys();
      let total = 0;
      for (const req of keys) {
        const resp = await cache.match(req);
        if (resp) {
          const blob = await resp.clone().blob();
          total += blob.size;
        }
      }
      return (total / (1024 * 1024)).toFixed(1);
    } catch (e) {
      return '0.0';
    }
  }

  async clearCache() {
    if ('caches' in window) {
      try {
        await caches.delete('aster-audio-cache-v1');
        return true;
      } catch (e) {}
    }
    return false;
  }

  getStableCacheKey(trackId) {
    return `/rushtify-audio-cache/${encodeURIComponent(trackId)}`;
  }

  async refreshDownloadedIndex(force = false) {
    try {
      const payload = typeof window !== 'undefined' && typeof window.rushtifyGetDownloads === 'function'
        ? await window.rushtifyGetDownloads(force)
        : await fetch('/api/downloads').then(r => (r.ok ? r.json() : null)).catch(() => null);
      if (!payload) return;
      // /api/downloads membalas { downloads: [...], count } - bukan array langsung.
      const list = Array.isArray(payload) ? payload : (payload && Array.isArray(payload.downloads) ? payload.downloads : []);
      this.downloadedMap.clear();
      for (const item of list) {
        if (item && item.id && item.file_name) {
          this.downloadedMap.set(item.id, item.file_name);
        }
      }
    } catch (_) {}
  }

  async getCachedAudioSrc(trackId) {
    if (this.hybrid) return null;
    if (!trackId) return null;
    if (this.blobUrlCache.has(trackId)) {
      const existingUrl = this.blobUrlCache.get(trackId);
      // Refresh LRU order
      this.blobUrlCache.delete(trackId);
      this.blobUrlCache.set(trackId, existingUrl);
      return existingUrl;
    }
    const cache = await this.getCacheStorage();
    if (!cache) return null;
    try {
      const match = await cache.match(this.getStableCacheKey(trackId));
      if (match) {
        const blob = await match.blob();
        if (blob && blob.size > 4096) {
          // Enforce LRU cap (max 3 active Blob URLs on Android, 8 on Desktop) to keep WebView RAM low
          const maxBlobs = this.isAndroid ? 3 : 8;
          while (this.blobUrlCache.size >= maxBlobs) {
            const oldestKey = this.blobUrlCache.keys().next().value;
            const oldestUrl = this.blobUrlCache.get(oldestKey);
            this.blobUrlCache.delete(oldestKey);
            if (oldestUrl) {
              try { URL.revokeObjectURL(oldestUrl); } catch (_) {}
            }
          }
          const url = URL.createObjectURL(blob);
          this.blobUrlCache.set(trackId, url);
          return url;
        }
      }
    } catch (_) {}
    return null;
  }

  bumpPlayCount(trackId) {
    if (!trackId) return 0;
    const count = (this.playCounts[trackId] || 0) + 1;
    this.playCounts[trackId] = count;
    try {
      // Simpan ke kedua nama kunci: versi lama membaca `rushtify_play_counts`,
      // loadLibraryData membaca `rushtify_playcounts`.
      localStorage.setItem('rushtify_play_counts', JSON.stringify(this.playCounts));
      localStorage.setItem('rushtify_playcounts', JSON.stringify(this.playCounts));
    } catch (_) {}
    return count;
  }

  loadCacheIndex() {
    try {
      const parsed = JSON.parse(localStorage.getItem(this.cacheIndexKey) || '{}');
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  saveCacheIndex(idx) {
    try { localStorage.setItem(this.cacheIndexKey, JSON.stringify(idx || {})); } catch (_) {}
  }

  async getCacheStats() {
    const idx = this.loadCacheIndex();
    let tempBytes = 0, tempCount = 0, fixedBytes = 0, fixedCount = 0;
    const fixedItems = [];
    Object.values(idx).forEach(entry => {
      if (!entry || !entry.id) return;
      const sz = Number(entry.size || 0);
      if (entry.tier === 'fixed') {
        fixedBytes += sz;
        fixedCount++;
        fixedItems.push(entry);
      } else {
        tempBytes += sz;
        tempCount++;
      }
    });
    fixedItems.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    return {
      tempBytes,
      tempCount,
      tempLimitBytes: Math.max(50, Number(this.settings.tempCacheLimitMb || 250)) * 1024 * 1024,
      fixedBytes,
      fixedCount,
      fixedThreshold: Math.max(2, Number(this.settings.fixedCacheThreshold || 3)),
      fixedItems
    };
  }

  async enforceTempCacheLimit() {
    const limitBytes = Math.max(50, Number(this.settings.tempCacheLimitMb || 250)) * 1024 * 1024;
    const idx = this.loadCacheIndex();
    const temps = Object.values(idx).filter(e => e && e.id && e.tier !== 'fixed');
    let total = temps.reduce((s, e) => s + Number(e.size || 0), 0);
    if (total <= limitBytes) return;
    temps.sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0));
    const cache = await this.getCacheStorage();
    for (const entry of temps) {
      if (total <= limitBytes) break;
      try { if (cache) await cache.delete(this.getStableCacheKey(entry.id)); } catch (_) {}
      delete idx[entry.id];
      total -= Number(entry.size || 0);
    }
    this.saveCacheIndex(idx);
  }

  async deleteCachedTrack(trackId) {
    if (!trackId) return;
    const idx = this.loadCacheIndex();
    delete idx[trackId];
    this.saveCacheIndex(idx);
    if (this.blobUrlCache.has(trackId)) {
      try { URL.revokeObjectURL(this.blobUrlCache.get(trackId)); } catch (_) {}
      this.blobUrlCache.delete(trackId);
    }
    const cache = await this.getCacheStorage();
    if (cache) {
      try { await cache.delete(this.getStableCacheKey(trackId)); } catch (_) {}
    }
  }

  async clearTempCache() {
    const idx = this.loadCacheIndex();
    const cache = await this.getCacheStorage();
    for (const [id, entry] of Object.entries(idx)) {
      if (entry && entry.tier !== 'fixed') {
        try { if (cache) await cache.delete(this.getStableCacheKey(id)); } catch (_) {}
        if (this.blobUrlCache.has(id) && (!this.currentTrack || this.currentTrack.id !== id)) {
          try { URL.revokeObjectURL(this.blobUrlCache.get(id)); } catch (_) {}
          this.blobUrlCache.delete(id);
        }
        delete idx[id];
      }
    }
    this.saveCacheIndex(idx);
  }

  async clearFixedCache() {
    const idx = this.loadCacheIndex();
    const cache = await this.getCacheStorage();
    for (const [id, entry] of Object.entries(idx)) {
      if (entry && entry.tier === 'fixed') {
        try { if (cache) await cache.delete(this.getStableCacheKey(id)); } catch (_) {}
        if (this.blobUrlCache.has(id) && (!this.currentTrack || this.currentTrack.id !== id)) {
          try { URL.revokeObjectURL(this.blobUrlCache.get(id)); } catch (_) {}
          this.blobUrlCache.delete(id);
        }
        delete idx[id];
      }
    }
    this.saveCacheIndex(idx);
  }

  enterSuperPowerSave() {
    if (this.settings.superPowerSave === false) return;
    this.isSuperPowerSave = true;
    try { document.documentElement.classList.add('super-power-save'); } catch (_) {}
    try { if (window.AudioVisualizer?.stop) window.AudioVisualizer.stop(); } catch (_) {}
    try { if (window.fluidBg?.stop) window.fluidBg.stop(); } catch (_) {}
    // Release offscreen GPU image textures while backgrounded
    try {
      const blank = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
      document.querySelectorAll('img').forEach(img => {
        if (img.id === 'dockCover' || img.id === 'lyricsHeroCover' || img.id === 'lyricsBottomCover') return;
        const s = img.getAttribute('src') || '';
        if (s && !s.startsWith('data:') && !img.dataset.psSrc) {
          img.dataset.psSrc = s;
          img.src = blank;
        }
      });
    } catch (_) {}
    // Trim in-memory stream URL cache
    try {
      if (this.resolvedCache && this.resolvedCache.size > 12) {
        const keep = [...this.resolvedCache.entries()].slice(-12);
        this.resolvedCache.clear();
        keep.forEach(([k, v]) => this.resolvedCache.set(k, v));
      }
    } catch (_) {}
    // Keep at most 2 active Blob URLs (current + next) to hold RAM under target
    while (this.blobUrlCache.size > 2) {
      const oldestKey = this.blobUrlCache.keys().next().value;
      if (this.currentTrack && oldestKey === this.currentTrack.id) break;
      const oldestUrl = this.blobUrlCache.get(oldestKey);
      this.blobUrlCache.delete(oldestKey);
      if (oldestUrl) { try { URL.revokeObjectURL(oldestUrl); } catch (_) {} }
    }
    try {
      const hasDsp = (Array.isArray(this.eqGains) && this.eqGains.some(g => Math.abs(g) > 0.1)) ||
        (this.volumeBooster && this.volumeBooster > 1.01) ||
        (typeof this.vocalLevel === 'number' && this.vocalLevel < 0.99);
      if (!hasDsp && this.ctx && this.ctx.state === 'running' && this.audio?.paused) {
        this.ctx.suspend().catch(() => {});
      }
    } catch (_) {}
  }

  exitSuperPowerSave() {
    this.isSuperPowerSave = false;
    try { document.documentElement.classList.remove('super-power-save'); } catch (_) {}
    try {
      document.querySelectorAll('img[data-ps-src]').forEach(img => {
        img.src = img.dataset.psSrc;
        delete img.dataset.psSrc;
      });
    } catch (_) {}
    try { if (window.fluidBg?.scheduleResize) window.fluidBg.scheduleResize(); } catch (_) {}
  }

  async canPreloadSafely() {
    if (!this.settings.autoPreloadNext) return 0;
    try {
      const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      if (conn && conn.saveData) return 0;
      if (typeof navigator.getBattery === 'function') {
        const bat = await navigator.getBattery();
        if (bat && !bat.charging && bat.level < 0.2) return 1;
      }
      if (conn && conn.type === 'cellular') return 1;
    } catch (_) {}
    return this.isSuperPowerSave ? 1 : 2;
  }

  async preloadNextInQueue() {
    if (this.hybrid) return;
    const maxTargets = await this.canPreloadSafely();
    if (maxTargets <= 0) return;
    const candidates = [
      ...(this.fixedQueue || []),
      ...((this.queue || []).slice(Math.max(0, this.queueIndex + 1)))
    ].filter(t => t && t.id && !this.downloadedMap.has(t.id));
    let started = 0;
    for (const nextTrack of candidates) {
      if (started >= maxTargets) break;
      started++;
      await this.cacheTrack(nextTrack, { tier: 'temp' });
    }
  }

  savePersistentQueue(force = false) {
    const now = Date.now();
    if (!force && this._lastQueueSaveAt && (now - this._lastQueueSaveAt) < 30000) return;
    this._lastQueueSaveAt = now;
    try {
      localStorage.setItem('rushtify_persistent_queue', JSON.stringify({
        queue: (this.queue || []).slice(0, 60),
        queueIndex: this.queueIndex,
        position: Math.floor(this.audio?.currentTime || 0),
        updatedAt: now
      }));
    } catch (_) {}
  }

  restorePersistentQueue() {
    try {
      const raw = localStorage.getItem('rushtify_persistent_queue');
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (Array.isArray(data?.queue) && data.queue.length > 0 && !this.currentTrack) {
        this.queue = data.queue;
        this.queueIndex = Math.max(0, Math.min(data.queueIndex || 0, this.queue.length - 1));
        this.currentTrack = this.queue[this.queueIndex];
        this.onQueueUpdate(this.queue, this.queueIndex);
        this.onTrackChange(this.currentTrack);
        return data;
      }
    } catch (_) {}
    return null;
  }

  async cacheTrack(track, opts = {}) {
    if (!track || !track.id) return;
    if (typeof window.prefetchOfflineLyrics === 'function') {
      try { window.prefetchOfflineLyrics(track); } catch (_) {}
    }
    if (this.hybrid) return;
    const tier = opts.tier === 'fixed' ? 'fixed' : 'temp';
    if (this.downloadedMap.has(track.id)) return;
    const idx = this.loadCacheIndex();
    if (idx[track.id]) {
      // Promote temp -> fixed without re-downloading
      if (tier === 'fixed' && idx[track.id].tier !== 'fixed') {
        idx[track.id].tier = 'fixed';
        idx[track.id].updatedAt = Date.now();
        this.saveCacheIndex(idx);
      }
      return;
    }
    if (this.activeCacheQueue.has(track.id) || this.activeCacheQueue.size >= 1) return;
    this.activeCacheQueue.add(track.id);
    try {
      const cache = await this.getCacheStorage();
      if (!cache) return;
      const cacheKey = this.getStableCacheKey(track.id);
      const existing = await cache.match(cacheKey);
      if (existing) {
        const blob = await existing.blob();
        idx[track.id] = {
          id: track.id,
          title: track.title || '',
          artist: track.artist || '',
          size: blob.size || 0,
          tier,
          updatedAt: Date.now()
        };
        this.saveCacheIndex(idx);
        return;
      }

      const cachedStream = this.resolvedCache.get(track.id);
      const streamUrl = track.streamUrl || (cachedStream && cachedStream.streamUrl);
      const fetchUrl = streamUrl
        ? `/api/proxy-audio?url=${encodeURIComponent(streamUrl)}`
        : `/api/proxy-audio?id=${encodeURIComponent(track.id)}&title=${encodeURIComponent(track.title || '')}&artist=${encodeURIComponent(track.artist || '')}`;

      const resp = await fetch(fetchUrl);
      if (resp.ok) {
        const buf = await resp.arrayBuffer();
        if (buf.byteLength > 4096) {
          const okResp = new Response(buf, {
            status: 200,
            headers: { 'Content-Type': resp.headers.get('Content-Type') || 'audio/mp4' }
          });
          await cache.put(cacheKey, okResp);
          idx[track.id] = {
            id: track.id,
            title: track.title || '',
            artist: track.artist || '',
            size: buf.byteLength,
            tier,
            updatedAt: Date.now()
          };
          this.saveCacheIndex(idx);
          if (tier === 'temp') await this.enforceTempCacheLimit();
          console.log(`[PlayerCore] Cached (${tier}):`, track.title);
        }
      }
    } catch (e) {
      console.warn('[PlayerCore] Cache track error:', e);
    } finally {
      this.activeCacheQueue.delete(track.id);
    }
  }

  shouldFilterTrack(track) {
    if (!track) return true;
    const mode = this.settings.contentFilterMode || 'all';
    if (mode === 'all') return false;
    const text = `${track.title || ''} ${track.artist || ''} ${track.album || ''}`.toLowerCase();
    if (mode === 'no_ai') {
      return /\b(ai cover|ai generated|ai version|suno ai|udio ai|made with ai)\b/i.test(text);
    }
    if (mode === 'sfw') {
      return !!(track.isExplicit || track.explicit || /\b(explicit|18\+|uncensored)\b/i.test(text));
    }
    return false;
  }

  // Helper: Bersihkan metadata trek (hindari judul menempel pada nama artis)
  cleanTrack(track) {
    if (!track) return track;
    const t = { ...track };
    const decodePlus = (s) => (typeof s === 'string' && !s.includes(' ') && s.includes('+')) ? s.replace(/\+/g, ' ').trim() : s;
    if (t.title) t.title = decodePlus(t.title);
    if (t.artist) t.artist = decodePlus(t.artist);
    if (t.title && t.artist && typeof t.artist === 'string') {
      const titleLower = t.title.toLowerCase().trim();
      if (t.artist.includes(' & ')) {
        const parts = t.artist.split(/\s*&\s*/).filter(part => {
          const pLower = part.trim().toLowerCase();
          return pLower && !titleLower.includes(pLower) && !pLower.includes(titleLower);
        });
        if (parts.length > 0) {
          t.artist = parts.join(' & ');
        }
      }
    }
    return t;
  }

  // Helper: Hapus duplikasi trek dalam antrean berdasarkan ID atau Judul & Artis
  deduplicateQueue(tracks) {
    if (!Array.isArray(tracks)) return [];
    const seen = new Set();
    const result = [];
    for (const raw of tracks) {
      if (!raw) continue;
      const t = this.cleanTrack(raw);
      const key = t.id ? `id:${t.id}` : `title:${(t.title || '').toLowerCase()}|artist:${(t.artist || '').toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        result.push(t);
      }
    }
    return result;
  }

  // Helper: Evaluasi apakah trek merupakan musik studio murni resmi
  isPureStudioMusic(track) {
    if (!track) return false;
    const text = ((track.title || '') + ' ' + (track.artist || '')).toLowerCase();
    
    // 1. Filter out Drama Cina (Dracin), Film Shorts, Alur Cerita
    if (/dracin|drama cina|drama korea|alur cerita|sinopsis|film pendek|short movie|presiden|cinderella|ceo|sub indo|rekam jejak|trailer|teaser|bts - episode/i.test(text)) {
      return false;
    }

    // 2. Filter out Sound Effects, ASMR, Sleep Noise, Ambience
    if (/sound effect|efek suara|sound fx|suara hujan|suara alam|white noise|brown noise|pink noise|binaural beats|frekuensi|frequency|asmr|hujan tidur|relaksasi tidur|suara burung|suara petir|gelombang otak|terapi tidur|sound system/i.test(text)) {
      return false;
    }

    // 3. Filter out AI Generation
    if (/suno|udio|ai cover|vocaloid|ai song|generated by ai|ai music|ai version/i.test(text)) {
      return false;
    }

    // 4. Filter out Karaoke, Minus One, Backing Track
    if (/karaoke|instrumental|sing king|minus one|backing track|karaoke version|no vocal|karaoke video|lirik dan nada/i.test(text)) {
      return false;
    }

    // 5. Filter out Amateur Covers, Reaction & Guitar Tutorials
    if (/cover by|live cover|letsjamwithjames|akustik cover|acoustic cover|gitar tutorial|chord gitar|reaction|react to|belajar gitar|fingerstyle/i.test(text)) {
      return false;
    }

    // 6. Filter out Podcast, Story, Sermons, Non-Music
    if (/podcast|episode|eps\.|cerita sebelum tidur|tanda tanda|ceramah|khotbah|kajian|dongeng|audiobook|bedah lagu/i.test(text)) {
      return false;
    }

    // 7. Filter out Long Compilations (> 10 mins or compilation keywords)
    if (/1 jam|2 jam|full album|kompilasi|dj mix|nonstop|loop|lofi hip hop radio/i.test(text)) {
      return false;
    }

    let durSec = 0;
    if (typeof track.duration === 'string' && track.duration.includes(':')) {
      const p = track.duration.split(':').map(Number);
      durSec = p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1];
    } else if (typeof track.duration === 'number') {
      durSec = track.duration;
    }

    // Filter out sound effects / ringtone (< 50s) and long video essays / compilations (>= 600s)
    if (durSec > 0 && (durSec < 50 || durSec >= 600)) return false;

    return true;
  }

  // Helper: Normalize artist name to avoid duplicate variations (e.g. "Tulus feat. Yura" -> "tulus")
  normalizeArtistKey(artist) {
    if (!artist) return '';
    return String(artist)
      .toLowerCase()
      .split(/[,&/]|feat\.?|ft\.?|x /i)[0]
      .replace(/[^a-z0-9]/g, '')
      .trim();
  }

  // Helper: Detect broad genre & mood keywords from track title & artist
  detectGenreKeywords(track) {
    if (!track) return ['pop hits'];
    const text = `${track.title || ''} ${track.artist || ''}`.toLowerCase();

    // 1. Dangdut & Koplo
    if (/denny caknan|happy asmara|ndarboy|guyon waton|gilga|woro|yeni inka|didi kempot|neoblang|koplo|dangdut|campursari|ambyar/i.test(text)) {
      return ['dangdut koplo', 'koplo hits', 'jawa pop'];
    }
    // 2. Rock / Metal / Punk / Alternative
    if (/linkin park|coldplay|avenged|queen|green day|oasis|radiohead|nirvana|muse|slank|kotak|jamrud|padi|dewa 19|sheila on 7|rock|metal|punk|alternative/i.test(text)) {
      return ['rock hits', 'alternative rock', 'pop rock'];
    }
    // 3. Indo Pop / Galau / Acoustic
    if (/tulus|mahalini|bernadya|juicy luicy|nadin amizah|hindia|yura yunita|pamungkas|tiara andini|lyodra|ziva|rizky febian|sal priadi|kunto aji|glenn fredly|judika|afgan|noah|peterpan|vierra|rossa|bcl|galau|senja|akustik|cinta|hati/i.test(text)) {
      return ['pop indonesia', 'lagu galau hits', 'akustik indonesia'];
    }
    // 4. K-Pop
    if (/bts|blackpink|newjeans|ive|twice|stray kids|seventeen|aespa|le sserafim|txt|exo|k-pop|kpop/i.test(text)) {
      return ['k-pop hits', 'kpop girlgroup', 'kpop boygroup'];
    }
    // 5. J-Pop / Anime
    if (/yoasobi|ado|kenshi yonezu|lisa|higedan|king gnu|vaundy|radwimps|aimer|j-pop|jpop|anime/i.test(text)) {
      return ['j-pop hits', 'japanese pop'];
    }
    // 6. Hip-Hop / Rap / R&B
    if (/eminem|drake|travis scott|kendrick|kanye|rich brian|saykoji|post malone|the weeknd|sza|frank ocean|hip hop|rap|r&b/i.test(text)) {
      return ['hip hop hits', 'r&b hits'];
    }
    // 7. Western Pop
    if (/taylor swift|ariana grande|bruno mars|dua lipa|billie eilish|ed sheeran|sabrina carpenter|olivia rodrigo|charlie puth/i.test(text)) {
      return ['top pop hits', 'billboard pop'];
    }

    return ['pop hits', 'acoustic'];
  }

  // Helper: Get user's favorite tracks that align with this genre
  getUserAlignedFavorites(genreKeywords, seedArtist, seedTrackId) {
    const pool = [];
    const seedNorm = this.normalizeArtistKey(seedArtist);
    const history = Array.isArray(this.history) ? this.history : [];
    const favorites = Array.isArray(this.favorites) ? this.favorites : [];
    const combined = [...favorites, ...history];

    const seenIds = new Set([seedTrackId]);
    const seenArtists = new Set();
    if (seedNorm) seenArtists.add(seedNorm);

    for (const t of combined) {
      if (!t || !t.id || seenIds.has(t.id)) continue;
      const tNorm = this.normalizeArtistKey(t.artist);
      if (seenArtists.has(tNorm)) continue; // Keep artist diversity!

      const text = `${t.title || ''} ${t.artist || ''}`.toLowerCase();
      const matchesGenre = genreKeywords.some(gk => {
        const words = gk.split(' ');
        return words.some(w => w.length > 3 && text.includes(w));
      });

      if (matchesGenre || combined.length <= 8) {
        seenIds.add(t.id);
        seenArtists.add(tNorm);
        pool.push(t);
        if (pool.length >= 6) break;
      }
    }
    return pool;
  }

  // Helper: Spotify-style Balanced Artist-Spread Shuffle ("Fewer Repeats" + Fisher-Yates)
  balancedDiverseShuffle(list) {
    if (!list || list.length <= 1) return list;

    const fisherYates = (arr) => {
      const a = [...arr];
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };

    // Group tracks by artist and prioritize unplayed tracks earlier in each bucket
    const buckets = new Map();
    for (const track of list) {
      const key = this.normalizeArtistKey(track?.artist) || `unknown_${track?.id || Math.random()}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(track);
    }

    const bucketList = Array.from(buckets.values()).map(group => {
      const fresh = fisherYates(group.filter(t => !this.sessionPlayedIds.has(t?.id)));
      const played = fisherYates(group.filter(t => this.sessionPlayedIds.has(t?.id)));
      return [...fresh, ...played];
    });

    // Sort heaviest artist buckets first with small random jitter for natural spread
    bucketList.sort((a, b) => (b.length - a.length) + (Math.random() - 0.5) * 1.5);

    const result = [];
    while (bucketList.length > 0) {
      for (let i = 0; i < bucketList.length; ) {
        const bucket = bucketList[i];
        result.push(bucket.shift());
        if (bucket.length === 0) {
          bucketList.splice(i, 1);
        } else {
          i++;
        }
      }
    }
    return result;
  }

  // --- SMART GENRE & MULTI-ARTIST BALANCED RECOMMENDATIONS ---
  async getSmartRecommendations(seedTrackId) {
    try {
      const curTrack = this.currentTrack;
      const seedArtist = (curTrack?.artist || '').trim();
      const seedTitle = (curTrack?.title || '').trim();
      const seedNorm = this.normalizeArtistKey(seedArtist);

      // 1. Fetch from /api/radio (YouTube Music's authentic musical similarity graph)
      let radioTracks = [];
      try {
        const res = await fetch(`/api/radio?id=${encodeURIComponent(seedTrackId)}&artist=${encodeURIComponent(seedArtist)}&title=${encodeURIComponent(seedTitle)}`);
        if (res.ok) {
          const radioData = await res.json();
          const raw = Array.isArray(radioData) ? radioData : (radioData.tracks || []);
          radioTracks = raw.filter(t => t && t.id !== seedTrackId && this.isPureStudioMusic(t));
        }
      } catch (e) {}

      // 2. Identify genre keywords from current track
      const genreKeywords = this.detectGenreKeywords(curTrack);

      // 3. Gather matching songs from user's frequently listened history & favorites
      const userMatchingTracks = this.getUserAlignedFavorites(genreKeywords, seedArtist, seedTrackId);

      // 4. Assemble candidate pool with STRICT ARTIST DIVERSITY (Max 1 song per artist!)
      // Ini mencegah antrean didominasi oleh 1 penyanyi saja!
      const artistCounts = new Map();
      if (seedNorm) {
        // Izinkan maksimal 1 lagu dari penyanyi yang sama di antrean mendatang
        artistCounts.set(seedNorm, 1);
      }

      const pool = [];
      const seenIds = new Set([seedTrackId]);
      if (this.queue) {
        this.queue.forEach(q => { if (q && q.id) seenIds.add(q.id); });
      }
      if (this.sessionPlayedIds) {
        this.sessionPlayedIds.forEach(id => seenIds.add(id));
      }

      // Masukkan 2-4 lagu favorit / riwayat putar pengguna yang satu genre (dengan filter skip penalty)
      for (const t of userMatchingTracks) {
        if (!t || !t.id || seenIds.has(t.id)) continue;
        if (this.isSkippedTooOften(t.id)) continue;
        const penalty = this.getSkipPenalty(t.id);
        if (penalty === 2 && Math.random() < 0.75) continue;
        if (penalty === 1 && Math.random() < 0.40) continue;
        const normArt = this.normalizeArtistKey(t.artist);
        if ((artistCounts.get(normArt) || 0) >= 1) continue;
        seenIds.add(t.id);
        artistCounts.set(normArt, (artistCounts.get(normArt) || 0) + 1);
        pool.push({ ...t, recBadge: 'Sering Didengar' });
      }

      // Masukkan lagu-lagu radio YouTube (genre sama, tapi penyanyi HARUS BEDA & bebas lagu yang sering di-skip!)
      for (const t of radioTracks) {
        if (!t || !t.id || seenIds.has(t.id)) continue;
        if (this.isSkippedTooOften(t.id)) continue;
        const penalty = this.getSkipPenalty(t.id);
        if (penalty === 2 && Math.random() < 0.75) continue;
        if (penalty === 1 && Math.random() < 0.40) continue;
        const normArt = this.normalizeArtistKey(t.artist);
        if ((artistCounts.get(normArt) || 0) >= 1) continue;
        seenIds.add(t.id);
        artistCounts.set(normArt, (artistCounts.get(normArt) || 0) + 1);
        pool.push({ ...t, recBadge: 'Genre Serupa' });
      }

      // 5. Jika pool masih kurang (< 8 lagu), ambil lagu hits populer dalam genre yang sama
      if (pool.length < 8 && genreKeywords.length > 0) {
        try {
          const gQuery = genreKeywords[0] + ' lagu hits';
          const gRes = await fetch(`/api/search?q=${encodeURIComponent(gQuery)}&filter=songs`);
          if (gRes.ok) {
            const gData = await gRes.json();
            const gTracks = Array.isArray(gData) ? gData : (gData.tracks || gData.results || []);
            for (const t of gTracks) {
              if (!t || !t.id || seenIds.has(t.id) || !this.isPureStudioMusic(t)) continue;
              if (this.isSkippedTooOften(t.id)) continue;
              const penalty = this.getSkipPenalty(t.id);
              if (penalty === 2 && Math.random() < 0.75) continue;
              if (penalty === 1 && Math.random() < 0.40) continue;
              const normArt = this.normalizeArtistKey(t.artist);
              if ((artistCounts.get(normArt) || 0) >= 1) continue;
              seenIds.add(t.id);
              artistCounts.set(normArt, (artistCounts.get(normArt) || 0) + 1);
              pool.push({ ...t, recBadge: 'Hits Genre' });
              if (pool.length >= 20) break;
            }
          }
        } catch (e) {}
      }

      // 6. Acak dengan Balanced Diverse Shuffle (tidak ada 2 lagu berurutan dari penyanyi yang sama)
      return this.balancedDiverseShuffle(pool);
    } catch (e) {
      console.error('[PlayerCore] getSmartRecommendations error:', e);
      return [];
    }
  }

  loadLibraryData() {
    try {
      const isClean = t => t && t.id && !t.id.includes('test') && !t.id.includes('sore-sssst') && !t.id.includes('RushTune') && (!t.title || !t.title.toLowerCase().includes('pilih lagu'));
      this.history = (JSON.parse(localStorage.getItem('rushtify_history') || localStorage.getItem('aster_history') || '[]')).filter(isClean);
      this.favorites = (JSON.parse(localStorage.getItem('rushtify_favorites') || localStorage.getItem('aster_favorites') || '[]')).filter(isClean);
      this.playlists = JSON.parse(localStorage.getItem('rushtify_playlists') || localStorage.getItem('aster_playlists') || '[]');
      this.playCounts = JSON.parse(localStorage.getItem('rushtify_playcounts') || localStorage.getItem('rushtify_play_counts') || localStorage.getItem('aster_playcounts') || '{}');
      this.eqGains = JSON.parse(localStorage.getItem('rushtify_eq_gains') || localStorage.getItem('aster_eq_gains') || '[0, 0, 0, 0, 0]');
      this.fxReverb = Math.max(0, Math.min(1, parseFloat(localStorage.getItem('rushtify_fx_reverb') || '0') || 0));
      this.fxVirtualizer = Math.max(0, Math.min(1, parseFloat(localStorage.getItem('rushtify_fx_virtualizer') || '0') || 0));
      this.trackSpeeds = JSON.parse(localStorage.getItem('rushtify_track_speeds') || localStorage.getItem('aster_track_speeds') || '{}');
    } catch (e) {
      this.history = [];
      this.favorites = [];
      this.playlists = [];
      this.playCounts = {};
      this.eqGains = [0, 0, 0, 0, 0];
      this.trackSpeeds = {};
    }

    // Connect and synchronize with RushTune SQLite Engine
    setTimeout(() => {
      this.syncWithSqliteDb();
    }, 100);

    // Clean start: no hardcoded template playlists on fresh install
    if (!Array.isArray(this.playlists)) {
      this.playlists = [];
    }

    // Sync per-track speed overrides from backend disk storage (survives cache clearance)
    this.syncTrackSpeedsFromBackend();
  }

  async syncTrackSpeedsFromBackend() {
    try {
      const res = await fetch('/api/user-data/track-speeds');
      if (res.ok) {
        const data = await res.json();
        if (data.track_speeds) {
          Object.assign(this.trackSpeeds, data.track_speeds);
          try {
            localStorage.setItem('aster_track_speeds', JSON.stringify(this.trackSpeeds));
          } catch(e) {}
        }
      }
    } catch(e) {}
  }

  setTrackSpeed(speed, trackId) {
    const id = trackId || this.currentTrack?.id;
    const rate = Math.max(0.25, Math.min(3.0, parseFloat(speed) || 1.0));
    this.audio.playbackRate = rate;

    if (id) {
      this.trackSpeeds[id] = rate;
      try {
        localStorage.setItem('aster_track_speeds', JSON.stringify(this.trackSpeeds));
      } catch(e) {}
      // Sync to backend persistent storage on disk
      fetch(`/api/user-data/track-speed?id=${encodeURIComponent(id)}&speed=${rate}`, { method: 'POST' }).catch(() => {});
    }

    if (this.onSpeedChange) {
      this.onSpeedChange(rate);
    }
  }

  getTrackSpeed(trackId) {
    const id = trackId || this.currentTrack?.id;
    if (id && this.trackSpeeds[id]) {
      return this.trackSpeeds[id];
    }
    return 1.0;
  }

  saveLibraryData() {
    try {
      localStorage.setItem('rushtify_history', JSON.stringify(this.history.slice(0, 100)));
      localStorage.setItem('rushtify_favorites', JSON.stringify(this.favorites));
      localStorage.setItem('rushtify_playlists', JSON.stringify(this.playlists));
      localStorage.setItem('rushtify_playcounts', JSON.stringify(this.playCounts));
      localStorage.setItem('rushtify_eq_gains', JSON.stringify(this.eqGains));
    } catch (e) {}
  }

  // --- SQLITE DATABASE BIDIRECTIONAL SYNC ---
  async syncWithSqliteDb() {
    // Cegah dua sinkronisasi berjalan bersamaan (mis. saat aplikasi kembali
    // aktif berbarengan dengan sinkron pasca-login): keduanya berbagi hasil.
    if (this._syncInFlight) return this._syncInFlight;
    const run = this._syncWithSqliteDbInner().finally(() => {
      if (this._syncInFlight === run) this._syncInFlight = null;
    });
    this._syncInFlight = run;
    return run;
  }

  async _syncWithSqliteDbInner() {
    // Tunggu pemeriksaan identitas instalasi selesai lebih dulu. Tanpa ini,
    // favorit/riwayat dari localStorage lama (profil WebView yang sama) bisa
    // terkirim ke database instalasi baru sebelum sempat dibersihkan.
    try {
      if (window.rushtifyInstallReady && typeof window.rushtifyInstallReady.then === 'function') {
        // Batas tunggu 5 dtk supaya sinkronisasi tetap jalan bila gerbang
        // instalasi tidak pernah selesai (mis. skrip lain gagal dimuat).
        await Promise.race([
          window.rushtifyInstallReady,
          new Promise(resolve => setTimeout(resolve, 5000)),
        ]);
      }
    } catch (_) {}
    if (window.__rushtifyInstallWiped) return;
    try {
      const [favRes, plsRes, histRes] = await Promise.all([
        fetch('/api/db/favorites').catch(() => null),
        fetch('/api/db/playlists').catch(() => null),
        // Riwayat dipakai beranda (Pilihan Cepat, Paling Sering Diputar) dan
        // Rewind. Tanpa ini, browser/profil baru jatuh ke chart generik.
        fetch('/api/db/history?limit=400').catch(() => null),
      ]);

      if (histRes && histRes.ok) {
        const dbHistory = await histRes.json();
        if (Array.isArray(dbHistory) && dbHistory.length > 0) {
          const normalise = row => ({
            id: row.track_id || row.id,
            title: row.title,
            artist: row.artist,
            duration: row.duration,
            thumbnail: row.thumbnail
          });
          const seen = new Set();
          const merged = [];
          // API mengembalikan urutan terbaru dulu; pertahankan urutan itu.
          for (const row of dbHistory) {
            const track = normalise(row);
            if (!track.id || seen.has(track.id)) continue;
            seen.add(track.id);
            merged.push(track);
          }
          for (const track of this.history) {
            if (track && track.id && !seen.has(track.id)) {
              seen.add(track.id);
              merged.push(track);
            }
          }
          this.history = merged.slice(0, 100);

          // Hitung jumlah putar nyata dari seluruh baris SQLite, lalu
          // tambahkan putaran lokal yang belum tersimpan di database.
          const counts = {};
          for (const row of dbHistory) {
            const id = row.track_id || row.id;
            if (id) counts[id] = (counts[id] || 0) + 1;
          }
          for (const id of Object.keys(this.playCounts || {})) {
            if (!counts[id]) counts[id] = this.playCounts[id];
          }
          this.playCounts = counts;
          this.saveLibraryData();
        }
      }

      if (favRes && favRes.ok) {
        const dbFavs = await favRes.json();
        if (Array.isArray(dbFavs)) {
          // SQLite adalah sumber utama: daftar favorit di DB selalu menimpa
          // salinan localStorage, termasuk saat DB kosong (favorit dihapus
          // dari UI lain, mis. Mode Sederhana). Jadi favorit yang sudah
          // dihapus tidak "hidup lagi", dan favorit baru dari UI lain langsung
          // terlihat di sini.
          this.favorites = dbFavs
            .map(f => ({
              id: f.track_id || f.id,
              title: f.title,
              artist: f.artist,
              duration: f.duration,
              thumbnail: f.thumbnail
            }))
            .filter(t => t.id);
          this.saveLibraryData();
        }
      }

      if (plsRes && plsRes.ok) {
        const dbPls = await plsRes.json();
        if (Array.isArray(dbPls)) {
          // Playlist lokal yang belum ada di SQLite (mis. dibuat saat engine
          // sibuk, atau dibuat versi lama yang ID-nya berbeda dari ID server)
          // dikirim dulu ke SQLite supaya lagu-lagunya tidak hilang saat
          // daftar DB menimpa salinan localStorage.
          const dbIds = new Set(dbPls.map(p => p && p.id).filter(Boolean));
          const claimed = new Set();
          const localOnly = (Array.isArray(this.playlists) ? this.playlists : [])
            .filter(p => p && p.id && !dbIds.has(p.id))
            .filter(p => (Array.isArray(p.tracks) && p.tracks.length > 0) ||
              (p.created_at && (Date.now() - Date.parse(p.created_at)) < 24 * 60 * 60 * 1000));
          for (const lp of localOnly) {
            try {
              // Cocokkan dulu dengan playlist DB yang namanya sama dan masih
              // kosong (sisa bug ID lama: playlist DB ada tetapi lagunya
              // tersimpan di ID lokal yang berbeda).
              let target = dbPls.find(dp => dp && dp.name === lp.name && Number(dp.track_count || 0) === 0 && !claimed.has(dp.id));
              let targetId = target ? target.id : '';
              if (!targetId) {
                const cr = await fetch('/api/db/playlists', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ id: lp.id, name: lp.name || 'Playlist Baru', description: lp.description || '', cover_url: lp.cover_url || '' })
                }).catch(() => null);
                const created = cr && cr.ok ? await cr.json().catch(() => null) : null;
                if (!created || !created.id) continue;
                target = dbPls.find(dp => dp && dp.id === created.id);
                if (!target) {
                  target = {
                    id: created.id,
                    name: created.name || lp.name || 'Playlist Baru',
                    description: created.description || lp.description || '',
                    cover_url: created.cover_url || '',
                    track_count: 0,
                    created_at: created.created_at || 0
                  };
                  dbPls.unshift(target);
                }
                dbIds.add(target.id);
                targetId = target.id;
              }
              claimed.add(targetId);
              const tracks = Array.isArray(lp.tracks) ? lp.tracks : [];
              for (const t of tracks) {
                if (!t || !(t.id || t.track_id)) continue;
                await fetch('/api/db/playlist-tracks', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    playlist_id: targetId,
                    track_id: t.id || t.track_id,
                    title: t.title || '',
                    artist: t.artist || '',
                    duration: t.duration || '',
                    thumbnail: t.thumbnail || ''
                  })
                }).catch(() => {});
              }
            } catch (_) {}
          }
          // Muat lagu tiap playlist dari SQLite (sumber utama).
          for (const pl of dbPls) {
            try {
              const trkRes = await fetch(`/api/db/playlist-tracks?id=${encodeURIComponent(pl.id)}`);
              if (trkRes.ok) {
                const trks = await trkRes.json();
                pl.tracks = (trks || []).map(t => ({
                  id: t.track_id || t.id,
                  title: t.title,
                  artist: t.artist,
                  duration: t.duration,
                  thumbnail: t.thumbnail
                })).filter(t => t.id);
                pl.track_count = pl.tracks.length;
              }
            } catch (_) {}
          }
          this.playlists = dbPls;
          this.saveLibraryData();
        }
      }
      console.log('[RushTune] Synchronized with SQLite database (rushtify.db)');
    } catch (err) {
      console.warn('[RushTune] SQLite sync notice:', err);
    }

    // Beri tahu UI bahwa data perpustakaan berubah, supaya beranda/Wrapped
    // tidak tertinggal menampilkan chart generik setelah riwayat termuat.
    try {
      document.dispatchEvent(new CustomEvent('rushtify:library-synced'));
    } catch (_) {}
  }

  // --- PLAYLIST MANAGEMENT (SQLITE PERSISTED) ---
  createPlaylist(name, description = '') {
    const plName = name.trim() || 'Playlist Baru';
    const plDesc = description.trim();
    const newPlaylist = {
      // ID unik (dengan akhiran acak agar dua playlist di milidetik yang sama tidak bentrok).
      id: 'pl_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      name: plName,
      description: plDesc,
      created_at: new Date().toISOString(),
      tracks: []
    };
    this.playlists.unshift(newPlaylist);
    this.saveLibraryData();

    // Simpan ke SQLite dengan ID yang sama (ID ikut dikirim). Bila engine
    // lama mengabaikan ID dan mengembalikan ID lain, playlist lokal
    // dipindahkan ke ID server dan lagu yang sempat ditambahkan ikut dikirim
    // ulang supaya tidak hilang saat sinkronisasi berikutnya.
    const persist = async () => {
      try {
        const res = await fetch('/api/db/playlists', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: newPlaylist.id, name: plName, description: plDesc })
        });
        if (!res.ok) return;
        const created = await res.json().catch(() => null);
        if (!created || !created.id) return;
        if (!this.playlists.includes(newPlaylist)) {
          // Sudah dihapus pengguna sebelum server selesai membuatnya.
          fetch(`/api/db/playlists?id=${encodeURIComponent(created.id)}`, { method: 'DELETE' }).catch(() => {});
          return;
        }
        if (created.id === newPlaylist.id) return;
        newPlaylist.id = created.id;
        this.saveLibraryData();
        const tracks = Array.isArray(newPlaylist.tracks) ? newPlaylist.tracks.slice() : [];
        for (const t of tracks) {
          if (!t || !(t.id || t.track_id)) continue;
          await fetch('/api/db/playlist-tracks', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              playlist_id: created.id,
              track_id: t.id || t.track_id,
              title: t.title || '',
              artist: t.artist || '',
              duration: t.duration || '',
              thumbnail: t.thumbnail || ''
            })
          }).catch(() => {});
        }
      } catch (_) {}
    };
    persist();

    return newPlaylist;
  }

  deletePlaylist(playlistId) {
    this.playlists = this.playlists.filter(p => p.id !== playlistId);
    this.saveLibraryData();

    // Persist to SQLite
    fetch(`/api/db/playlists?id=${encodeURIComponent(playlistId)}`, {
      method: 'DELETE'
    }).catch(() => {});
  }

  addTrackToPlaylist(playlistId, track) {
    const pl = this.playlists.find(p => p.id === playlistId);
    if (!pl || !track) return false;
    const norm = this.cleanTrack ? this.cleanTrack(track) : Object.assign({}, track);
    if (!norm.id && track.track_id) norm.id = track.track_id;
    if (!norm.id) return false;
    if (!pl.tracks) pl.tracks = [];
    if (!pl.tracks.some(t => t.id === norm.id)) {
      pl.tracks.push(norm);
      pl.track_count = pl.tracks.length;
      this.saveLibraryData();

      // Persist to SQLite
      fetch('/api/db/playlist-tracks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playlist_id: playlistId,
          track_id: norm.id,
          title: norm.title || '',
          artist: norm.artist || '',
          duration: norm.duration || '',
          thumbnail: norm.thumbnail || ''
        })
      }).catch(() => {});

      return true;
    }
    return false;
  }

  removeTrackFromPlaylist(playlistId, trackId) {
    const pl = this.playlists.find(p => p.id === playlistId);
    if (!pl || !pl.tracks) return;
    pl.tracks = pl.tracks.filter(t => t.id !== trackId);
    this.saveLibraryData();

    // Persist to SQLite
    fetch(`/api/db/playlist-tracks?playlist_id=${encodeURIComponent(playlistId)}&track_id=${encodeURIComponent(trackId)}`, {
      method: 'DELETE'
    }).catch(() => {});
  }

  getPlaylist(playlistId) {
    return this.playlists.find(p => p.id === playlistId);
  }

  // --- FAVORITES & STATS (SQLITE PERSISTED) ---
  recordTrackPlay(track) {
    if (!track || !track.id) return;
    if (this.settings.pausePlayHistory) return;
    if (track.id.includes('test') || track.id.includes('sore-sssst') || track.id.includes('RushTune') || (track.title && track.title.toLowerCase().includes('pilih lagu'))) return;
    this.history = this.history.filter(t => t.id !== track.id);
    this.history.unshift(track);
    this.playCounts[track.id] = (this.playCounts[track.id] || 0) + 1;
    try {
      localStorage.setItem('rushtify_play_counts', JSON.stringify(this.playCounts));
      localStorage.setItem('rushtify_playcounts', JSON.stringify(this.playCounts));
    } catch (_) {}
    const threshold = Math.max(2, Number(this.settings.fixedCacheThreshold || 3));
    if (this.playCounts[track.id] >= threshold) {
      this.cacheTrack(track, { tier: 'fixed' });
    }

    // Simpan jejak putar bertanggal untuk RushTune Rewind (laporan tahunan)
    try {
      const events = JSON.parse(localStorage.getItem('rushtify_listening_events') || '[]');
      events.push({
        id: track.id,
        title: track.title || '',
        artist: track.artist || '',
        duration: track.duration || '',
        thumbnail: track.thumbnail || '',
        at: Date.now()
      });
      localStorage.setItem('rushtify_listening_events', JSON.stringify(events.slice(-3000)));
    } catch (_) {}

    this.saveLibraryData();

    // Persist to SQLite History
    fetch('/api/db/history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        track_id: track.id,
        title: track.title,
        artist: track.artist,
        duration: track.duration || '',
        thumbnail: track.thumbnail || ''
      })
    }).catch(() => {});
  }

  toggleFavorite(track) {
    if (!track || !track.id) return false;
    const idx = this.favorites.findIndex(t => t.id === track.id);
    let isFav = false;
    if (idx >= 0) {
      this.favorites.splice(idx, 1);
      isFav = false;

      // Remove from SQLite
      fetch(`/api/db/favorites?track_id=${encodeURIComponent(track.id)}`, {
        method: 'DELETE'
      }).catch(() => {});
    } else {
      this.favorites.unshift(track);
      isFav = true;

      // Add to SQLite
      fetch('/api/db/favorites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          track_id: track.id,
          title: track.title,
          artist: track.artist,
          duration: track.duration || '',
          thumbnail: track.thumbnail || ''
        })
      }).catch(() => {});
    }
    this.saveLibraryData();
    return isFav;
  }

  isFavorite(trackId) {
    return this.favorites.some(t => t.id === trackId);
  }

  getMostPlayed(limit = 8) {
    const list = [...this.history];
    list.sort((a, b) => (this.playCounts[b.id] || 0) - (this.playCounts[a.id] || 0));
    return list.slice(0, limit);
  }

  // --- WEB AUDIO API & EQUALIZER ---
  ensureAudioContext() {
    if (this.hybrid) return;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      return;
    }

    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      try {
        this.ctx = new AudioCtx({ latencyHint: 'playback' });
      } catch (_) {
        this.ctx = new AudioCtx();
      }
      this.source = this.ctx.createMediaElementSource(this.audio);

      // Create 5-band graphic equalizer
      this.eqBands = this.eqFreqs.map((freq, i) => {
        const filter = this.ctx.createBiquadFilter();
        if (i === 0) {
          filter.type = 'lowshelf';
        } else if (i === this.eqFreqs.length - 1) {
          filter.type = 'highshelf';
        } else {
          filter.type = 'peaking';
          filter.Q.setValueAtTime(1.2, this.ctx.currentTime);
        }
        filter.frequency.setValueAtTime(freq, this.ctx.currentTime);
        filter.gain.setValueAtTime(this.eqGains[i] || 0, this.ctx.currentTime);
        return filter;
      });

      // Chain EQ bands together: source -> eq0 -> eq1 -> eq2 -> eq3 -> eq4
      let lastNode = this.source;
      for (const filter of this.eqBands) {
        lastNode.connect(filter);
        lastNode = filter;
      }
      this.eqEndNode = lastNode;

      // RushTune Dynamics Compressor (Loudness Normalizer)
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-24, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(30, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(12, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.25, this.ctx.currentTime);

      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.setValueAtTime(this.audio.volume || 1.0, this.ctx.currentTime);

      // Aster Sing Vocal Remover & Karaoke Balance DSP Nodes
      this.vocalLevel = 1.0; // 1.0 = normal original, 0.0 = full karaoke
      this.vocalDryGain = this.ctx.createGain();
      this.vocalWetGain = this.ctx.createGain();
      this.vocalDryGain.gain.setValueAtTime(1.0, this.ctx.currentTime);
      this.vocalWetGain.gain.setValueAtTime(0.0, this.ctx.currentTime);

      this.vocalSplitter = this.ctx.createChannelSplitter(2);
      this.vocalMerger = this.ctx.createChannelMerger(2);
      this.vocalInverter = this.ctx.createGain();
      this.vocalInverter.gain.setValueAtTime(-1.0, this.ctx.currentTime);

      // Web Audio Analyser for Real-Time Vocal Frequency & Spectrum Visualizer
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.65;
      this.analyserFreqData = new Uint8Array(this.analyser.frequencyBinCount);

      // --- F/X: Reverb (Convolver dengan impulse response buatan) ---
      try {
        this.reverbConvolver = this.ctx.createConvolver();
        this.reverbConvolver.buffer = this.buildReverbImpulse(2.0, 2.8);
        this.reverbWet = this.ctx.createGain();
        this.reverbWet.gain.setValueAtTime(this.fxReverb * 0.55, this.ctx.currentTime);

        // --- F/X: Virtualizer 3D (Haas widening: delay pendek lintas kanal) ---
        this.virtSplitter = this.ctx.createChannelSplitter(2);
        this.virtDelayL = this.ctx.createDelay(0.06);
        this.virtDelayR = this.ctx.createDelay(0.06);
        this.virtDelayL.delayTime.setValueAtTime(0.013, this.ctx.currentTime);
        this.virtDelayR.delayTime.setValueAtTime(0.017, this.ctx.currentTime);
        this.virtMerger = this.ctx.createChannelMerger(2);
        this.virtWet = this.ctx.createGain();
        this.virtWet.gain.setValueAtTime(this.fxVirtualizer * 0.45, this.ctx.currentTime);
      } catch (fxErr) {
        console.warn('[PlayerCore] FX nodes unavailable:', fxErr && fxErr.message);
      }

      this.connectDspPipeline();
    } catch (e) {
      console.warn('[PlayerCore] Web Audio API fallback:', e.message);
    }
  }

  getFrequencyData() {
    if (this.analyser && this.analyserFreqData) {
      this.analyser.getByteFrequencyData(this.analyserFreqData);
      return this.analyserFreqData;
    }
    return null;
  }

  setVocalLevel(level) {
    const isMobileOrAndroid = (typeof window !== 'undefined') && (
      window.location.search.includes('platform=android') ||
      window.innerWidth <= 768 ||
      (typeof document !== 'undefined' && document.documentElement.classList.contains('perf-lite'))
    );
    const needsDsp = !isMobileOrAndroid ||
      (Array.isArray(this.eqGains) && this.eqGains.some(g => Math.abs(g) > 0.1)) ||
      (this.volumeBooster && this.volumeBooster > 1.01) ||
      (typeof this.vocalLevel === 'number' && this.vocalLevel < 0.99);
    if (needsDsp) {
      this.ensureAudioContext();
    }
    // Allow up to 2.0 (200% Dominant Vocal Boost)
    this.vocalLevel = Math.max(0, Math.min(2.0, parseFloat(level) || 0));
    if (!this._stems) this._stems = { vocal: 100, guitar: 100, bass: 100, drum: 100 };
    this._stems.vocal = Math.round(this.vocalLevel * 100);
    if (typeof window !== 'undefined' && window.AndroidApp && typeof window.AndroidApp.hybridStemDsp === 'function') {
      try {
        window.AndroidApp.hybridStemDsp(this._stems.vocal, this._stems.guitar, this._stems.bass, this._stems.drum);
      } catch (_) {}
    }
    if (this.ctx && this.vocalDryGain && this.vocalWetGain) {
      const now = this.ctx.currentTime;
      // Exponential / smooth crossfade between original stereo and karaoke center-cancellation
      // For level > 1.0, amplify the dry signal directly up to 2.0x!
      this.vocalDryGain.gain.setTargetAtTime(this.vocalLevel, now, 0.05);
      const wetAmount = this.vocalLevel <= 1.0 ? (1.0 - this.vocalLevel) * 0.9 : 0;
      this.vocalWetGain.gain.setTargetAtTime(wetAmount, now, 0.05);
    }
    if (this.onVocalLevelChange) {
      this.onVocalLevelChange(this.vocalLevel);
    }
    return this.vocalLevel;
  }

  setVolumeBooster(multiplier) {
    const isMobileOrAndroid = (typeof window !== 'undefined') && (
      window.location.search.includes('platform=android') ||
      window.innerWidth <= 768 ||
      (typeof document !== 'undefined' && document.documentElement.classList.contains('perf-lite'))
    );
    const needsDsp = !isMobileOrAndroid ||
      (Array.isArray(this.eqGains) && this.eqGains.some(g => Math.abs(g) > 0.1)) ||
      (this.volumeBooster && this.volumeBooster > 1.01) ||
      (typeof this.vocalLevel === 'number' && this.vocalLevel < 0.99);
    if (needsDsp) {
      this.ensureAudioContext();
    }
    // Volume Booster up to 300% (1.0 = 100%, 3.0 = 300%)
    this.volumeBooster = Math.max(1.0, Math.min(3.0, parseFloat(multiplier) || 1.0));
    if (this.gainNode && this.ctx) {
      const baseVol = this.isMuted ? 0 : (this.audio.volume || 1.0);
      const boostedGain = baseVol * this.volumeBooster;
      this.gainNode.gain.setTargetAtTime(boostedGain, this.ctx.currentTime, 0.05);
    }
    return this.volumeBooster;
  }

  setPitchTranspose(semitones) {
    this.pitchTranspose = Math.max(-12, Math.min(12, parseInt(semitones) || 0));
    const factor = Math.pow(2, this.pitchTranspose / 12);
    if (typeof window !== 'undefined' && window.AndroidApp && typeof window.AndroidApp.hybridSetPitch === 'function') {
      try { window.AndroidApp.hybridSetPitch(factor); } catch (_) {}
    }
    if (this.audio) {
      if (this.pitchTranspose === 0) {
        this.audio.preservesPitch = true;
        this.audio.playbackRate = this.trackSpeed || 1.0;
      } else {
        this.audio.preservesPitch = false;
        this.audio.playbackRate = (this.trackSpeed || 1.0) * factor;
      }
    }
    return this.pitchTranspose;
  }

  extractM3DynamicColors(imageUrl) {
    if (!imageUrl || typeof document === 'undefined') return;
    if (this.isAndroid && !document.documentElement.classList.contains('auto-accent-on')) return;
    const preset = localStorage.getItem('rushtify_theme_preset') || 'auto-music';
    if (preset !== 'auto-music') return;

    const applyRgbPalette = (r, g, b) => {
      // Slightly boost saturation for vivid Material 3 accents
      const avg = (r + g + b) / 3;
      const boost = 1.28;
      r = Math.max(0, Math.min(255, Math.round(avg + (r - avg) * boost)));
      g = Math.max(0, Math.min(255, Math.round(avg + (g - avg) * boost)));
      b = Math.max(0, Math.min(255, Math.round(avg + (b - avg) * boost)));
      const primaryHex = `rgb(${r}, ${g}, ${b})`;
      const glowHex = `rgba(${r}, ${g}, ${b}, 0.65)`;
      const surfaceContainer = `rgba(${Math.max(12, Math.round(r * 0.14))}, ${Math.max(14, Math.round(g * 0.14))}, ${Math.max(20, Math.round(b * 0.16))}, 0.92)`;
      const bgHex = `rgb(${Math.max(6, Math.round(r * 0.06))}, ${Math.max(8, Math.round(g * 0.06))}, ${Math.max(12, Math.round(b * 0.08))})`;
      const root = document.documentElement.style;
      root.setProperty('--md-sys-color-primary', primaryHex);
      root.setProperty('--accent-rgb', `${r}, ${g}, ${b}`);
      root.setProperty('--md-sys-color-glow', glowHex);
      root.setProperty('--md-sys-color-surface-container', surfaceContainer);
      root.setProperty('--md-sys-color-background', bgHex);
    };

    const applyFallbackColorFromUrl = (urlStr) => {
      let hash = 0;
      for (let i = 0; i < urlStr.length; i++) {
        hash = ((hash << 5) - hash) + urlStr.charCodeAt(i);
        hash |= 0;
      }
      const hue = Math.abs(hash) % 360;
      const s = 0.72, l = 0.56;
      const c = (1 - Math.abs(2 * l - 1)) * s;
      const x = c * (1 - Math.abs((hue / 60) % 2 - 1));
      const m = l - c / 2;
      let r1 = 0, g1 = 0, b1 = 0;
      if (hue < 60) { r1 = c; g1 = x; }
      else if (hue < 120) { r1 = x; g1 = c; }
      else if (hue < 180) { g1 = c; b1 = x; }
      else if (hue < 240) { g1 = x; b1 = c; }
      else if (hue < 300) { r1 = x; b1 = c; }
      else { r1 = c; b1 = x; }
      applyRgbPalette(Math.round((r1 + m) * 255), Math.round((g1 + m) * 255), Math.round((b1 + m) * 255));
    };

    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onerror = () => {
        applyFallbackColorFromUrl(imageUrl);
      };
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 16;
          canvas.height = 16;
          const ctx = canvas.getContext('2d');
          if (!ctx) { applyFallbackColorFromUrl(imageUrl); return; }
          ctx.drawImage(img, 0, 0, 16, 16);
          const data = ctx.getImageData(0, 0, 16, 16).data;
          let r = 0, g = 0, b = 0, count = 0;
          for (let i = 0; i < data.length; i += 4) {
            const pr = data[i], pg = data[i + 1], pb = data[i + 2];
            const brightness = (pr * 299 + pg * 587 + pb * 114) / 1000;
            if (brightness > 35 && brightness < 220) {
              r += pr; g += pg; b += pb; count++;
            }
          }
          if (count > 0) {
            applyRgbPalette(Math.round(r / count), Math.round(g / count), Math.round(b / count));
          } else {
            applyFallbackColorFromUrl(imageUrl);
          }
        } catch (_) {
          applyFallbackColorFromUrl(imageUrl);
        }
      };
      img.src = imageUrl;
    } catch (e) {
      applyFallbackColorFromUrl(imageUrl);
    }
  }

  connectDspPipeline() {
    if (!this.eqEndNode || !this.ctx) return;
    try {
      this.eqEndNode.disconnect();
      if (this.compressor) this.compressor.disconnect();
      if (this.vocalDryGain) this.vocalDryGain.disconnect();
      if (this.vocalWetGain) this.vocalWetGain.disconnect();
      if (this.vocalSplitter) this.vocalSplitter.disconnect();
      if (this.vocalInverter) this.vocalInverter.disconnect();
      if (this.vocalMerger) this.vocalMerger.disconnect();

      let dspOut = this.eqEndNode;
      if (this.normalizationEnabled && this.compressor) {
        this.eqEndNode.connect(this.compressor);
        dspOut = this.compressor;
      }

      // Route through Aster Sing Karaoke processor
      if (this.vocalSplitter && this.vocalMerger && this.vocalDryGain && this.vocalWetGain) {
        // 1. Dry path (unaltered original stereo)
        dspOut.connect(this.vocalDryGain);
        this.vocalDryGain.connect(this.gainNode);

        // 2. Wet path (Center-channel vocal phase cancellation: Left - Right)
        dspOut.connect(this.vocalSplitter);
        // Left channel directly to both channels of merger
        this.vocalSplitter.connect(this.vocalMerger, 0, 0);
        this.vocalSplitter.connect(this.vocalMerger, 0, 1);
        // Right channel inverted then to both channels of merger
        this.vocalSplitter.connect(this.vocalInverter, 1);
        this.vocalInverter.connect(this.vocalMerger, 0, 0);
        this.vocalInverter.connect(this.vocalMerger, 0, 1);

        this.vocalMerger.connect(this.vocalWetGain);
        this.vocalWetGain.connect(this.gainNode);
      } else {
        dspOut.connect(this.gainNode);
      }

      // Jalur efek opsional setelah gainNode (volume utama):
      // dry tetap penuh; reverb & virtualizer hanya menambah sinyal basah.
      try { this.gainNode.disconnect(); } catch (_) {}
      if (this.reverbConvolver && this.reverbWet) {
        this.gainNode.connect(this.reverbConvolver);
        this.reverbConvolver.connect(this.reverbWet);
        this.reverbWet.connect(this.ctx.destination);
      }
      if (this.virtSplitter && this.virtMerger && this.virtDelayL && this.virtDelayR && this.virtWet) {
        // Kanan asli -> kiri tertunda, kiri asli -> kanan tertunda: sensasi ruang lebar.
        this.gainNode.connect(this.virtSplitter);
        this.virtSplitter.connect(this.virtDelayR, 1, 0);
        this.virtDelayR.connect(this.virtMerger, 0, 0);
        this.virtSplitter.connect(this.virtDelayL, 0, 0);
        this.virtDelayL.connect(this.virtMerger, 0, 1);
        this.virtMerger.connect(this.virtWet);
        this.virtWet.connect(this.ctx.destination);
      }
      this.gainNode.connect(this.ctx.destination);
      this.gainNode.connect(this.analyser);
    } catch (e) {
      console.warn('[PlayerCore] Connect DSP error:', e);
    }
  }

  buildReverbImpulse(seconds, decay) {
    const rate = this.ctx.sampleRate;
    const len = Math.max(1, Math.floor(rate * seconds));
    const buf = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        // Derau yang meluruh cepat = ekor gema ruang yang natural.
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (i < 200 ? i / 200 : 1);
      }
    }
    return buf;
  }

  setFxReverb(value) {
    const isMobileOrAndroid = (typeof window !== 'undefined') && (
      window.location.search.includes('platform=android') ||
      window.innerWidth <= 768 ||
      (typeof document !== 'undefined' && document.documentElement.classList.contains('perf-lite'))
    );
    const needsDsp = !isMobileOrAndroid ||
      (Array.isArray(this.eqGains) && this.eqGains.some(g => Math.abs(g) > 0.1)) ||
      (this.volumeBooster && this.volumeBooster > 1.01) ||
      (typeof this.vocalLevel === 'number' && this.vocalLevel < 0.99);
    if (needsDsp) {
      this.ensureAudioContext();
    }
    const v = Math.max(0, Math.min(1, parseFloat(value) || 0));
    this.fxReverb = v;
    try { localStorage.setItem('rushtify_fx_reverb', String(v)); } catch (_) {}
    if (this.reverbWet && this.ctx) {
      this.reverbWet.gain.setTargetAtTime(v * 0.55, this.ctx.currentTime, 0.05);
    }
    return v;
  }

  setFxVirtualizer(value) {
    const isMobileOrAndroid = (typeof window !== 'undefined') && (
      window.location.search.includes('platform=android') ||
      window.innerWidth <= 768 ||
      (typeof document !== 'undefined' && document.documentElement.classList.contains('perf-lite'))
    );
    const needsDsp = !isMobileOrAndroid ||
      (Array.isArray(this.eqGains) && this.eqGains.some(g => Math.abs(g) > 0.1)) ||
      (this.volumeBooster && this.volumeBooster > 1.01) ||
      (typeof this.vocalLevel === 'number' && this.vocalLevel < 0.99);
    if (needsDsp) {
      this.ensureAudioContext();
    }
    const v = Math.max(0, Math.min(1, parseFloat(value) || 0));
    this.fxVirtualizer = v;
    try { localStorage.setItem('rushtify_fx_virtualizer', String(v)); } catch (_) {}
    if (this.virtWet && this.ctx) {
      this.virtWet.gain.setTargetAtTime(v * 0.45, this.ctx.currentTime, 0.05);
    }
    return v;
  }

  setCustomStems({ vocal, guitar, bass, drum }) {
    if (!this._stems) this._stems = { vocal: 100, guitar: 100, bass: 100, drum: 100 };
    if (vocal !== undefined) this._stems.vocal = Math.round(vocal);
    if (guitar !== undefined) this._stems.guitar = Math.round(guitar);
    if (bass !== undefined) this._stems.bass = Math.round(bass);
    if (drum !== undefined) this._stems.drum = Math.round(drum);
    const { vocal: v, guitar: g, bass: b, drum: d } = this._stems;
    if (typeof window !== 'undefined' && window.AndroidApp && typeof window.AndroidApp.hybridStemDsp === 'function') {
      try { window.AndroidApp.hybridStemDsp(v, g, b, d); } catch (_) {}
    }
    const isMobileOrAndroid = (typeof window !== 'undefined') && (
      window.location.search.includes('platform=android') ||
      window.innerWidth <= 768 ||
      (typeof document !== 'undefined' && document.documentElement.classList.contains('perf-lite'))
    );
    const anyStemChanged = v !== 100 || g !== 100 || b !== 100 || d !== 100;
    const needsDsp = !isMobileOrAndroid || anyStemChanged ||
      (Array.isArray(this.eqGains) && this.eqGains.some(x => Math.abs(x) > 0.1)) ||
      (this.volumeBooster && this.volumeBooster > 1.01) ||
      (typeof this.vocalLevel === 'number' && this.vocalLevel < 0.99);
    if (needsDsp) this.ensureAudioContext();
    if (vocal !== undefined) this.setVocalLevel(vocal / 100.0);
    // 100% = 0 dB netral, 0% = -24 dB potong kuat, 200% = +8 dB boost
    const toDb = (pct) => pct <= 100 ? ((pct - 100) / 100.0) * 24.0 : ((pct - 100) / 100.0) * 8.0;
    if (bass !== undefined && this.eqBands && this.eqBands[0]) {
      const db = toDb(bass);
      this.setEqBand(0, db);
      this.setEqBand(1, db * 0.75);
    }
    if (guitar !== undefined && this.eqBands && this.eqBands[2]) {
      this.setEqBand(2, toDb(guitar));
    }
    if (drum !== undefined && this.eqBands && this.eqBands[3]) {
      const db = toDb(drum);
      this.setEqBand(3, db);
      this.setEqBand(4, db * 0.85);
    }
  }

  enablePracticeChordMode(enabled) {
    this.isPracticeChordMode = !!enabled;
    if (this.isPracticeChordMode) {
      // Practice mode: Cut backing instruments and leave crisp solo vocals so user plays their instrument!
      this.setCustomStems({ vocal: 100, guitar: 10, bass: 15, drum: 25 });
    } else {
      // Normal full fidelity playback
      this.setCustomStems({ vocal: 100, guitar: 80, bass: 75, drum: 80 });
    }
    return this.isPracticeChordMode;
  }

  setEqBand(bandIndex, gainDb) {
    const isMobileOrAndroid = (typeof window !== 'undefined') && (
      window.location.search.includes('platform=android') ||
      window.innerWidth <= 768 ||
      (typeof document !== 'undefined' && document.documentElement.classList.contains('perf-lite'))
    );
    const needsDsp = !isMobileOrAndroid ||
      (Array.isArray(this.eqGains) && this.eqGains.some(g => Math.abs(g) > 0.1)) ||
      (this.volumeBooster && this.volumeBooster > 1.01) ||
      (typeof this.vocalLevel === 'number' && this.vocalLevel < 0.99);
    if (needsDsp) {
      this.ensureAudioContext();
    }
    if (this.eqBands[bandIndex] && this.ctx) {
      const val = Math.max(-12, Math.min(12, gainDb));
      this.eqBands[bandIndex].gain.setValueAtTime(val, this.ctx.currentTime);
      this.eqGains[bandIndex] = val;
      this.saveLibraryData();
    }
  }

  setEqGains(gains) {
    if (!Array.isArray(gains)) return;
    gains.forEach((g, i) => this.setEqBand(i, g));
  }

  setEqPreset(presetName) {
    const presets = {
      flat: [0, 0, 0, 0, 0],
      bass: [6, 4, 1, -1, 0],
      vocal: [-2, 1, 4, 3, 1],
      rock: [5, 3, -1, 3, 5],
      electronic: [6, 3, 0, 2, 4],
      acoustic: [2, 1, 2, 3, 2],
      classical: [4, 2, -1, 2, 3]
    };
    const gains = presets[presetName] || presets.flat;
    gains.forEach((g, i) => this.setEqBand(i, g));
    return gains;
  }

  toggleLoudnessNormalization() {
    this.normalizationEnabled = !this.normalizationEnabled;
    this.connectDspPipeline();
    return this.normalizationEnabled;
  }

  // --- AUDIO LISTENERS & ENDLESS AUTO-RADIO ---
  setupListeners() {
    this.audio.addEventListener('play', () => {
      this.isPlaying = true;
      this.isLoading = false;
      this.onLoading(false);
      this.onStateChange({ isPlaying: true });
      this.notifyAndroidApp();
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'playing';
      }
    });

    this.audio.addEventListener('pause', () => {
      this.isPlaying = false;
      this.onStateChange({ isPlaying: false });
      this.notifyAndroidApp();
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'paused';
      }
    });

    this.audio.addEventListener('waiting', () => {
      this.isLoading = true;
      this.onLoading(true);
    });

    this.audio.addEventListener('canplay', () => {
      this.isLoading = false;
      this.onLoading(false);
    });

    this.audio.addEventListener('playing', () => {
      this.isPlaying = true;
      this.isLoading = false;
      this.onLoading(false);
      this.onStateChange({ isPlaying: true });
      this.notifyAndroidApp();
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'playing';
      }
    });

    this.audio.addEventListener('ended', async () => {
      await this.handleTrackEnd();
    });

    this.audio.addEventListener('error', (e) => {
      if (!this.audio.src || this.audio.src === window.location.href) {
        return;
      }
      // Ignore MEDIA_ERR_ABORTED (code 1) - normal when switching tracks or replacing src
      if (this.audio.error && this.audio.error.code === 1) {
        console.log('[PlayerCore] Previous audio track playback aborted for transition');
        return;
      }
      console.warn('[PlayerCore] Audio element error on src:', this.audio.src, e);
      const erroredTrack = this.currentTrack;
      const wasProxy = this.audio.src.includes('/api/proxy-audio');
      // Only try direct streamUrl if it is NOT googlevideo.com (Chrome blocks direct googlevideo with ERR_BLOCKED_BY_ORB)
      if (erroredTrack && wasProxy && erroredTrack.streamUrl && !erroredTrack.streamUrl.includes('googlevideo.com') && !erroredTrack._triedDirect) {
        erroredTrack._triedDirect = true;
        console.log('[PlayerCore] Retrying with non-googlevideo direct streamUrl...');
        try { this.audio.removeAttribute('crossorigin'); } catch (_) {}
        this.audio.src = erroredTrack.streamUrl;
        this.audio.play().catch(err => console.warn('[PlayerCore] Direct stream retry error:', err));
        return;
      }
      if (erroredTrack && erroredTrack.id) {
        this._handlePlaybackFailure(erroredTrack, this.activePlayId);
        return;
      }
      this.isPlaying = false;
      this.isLoading = false;
      this.onLoading(false);
      this.onStateChange({ isPlaying: false });
      this.notifyAndroidApp();
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'none';
      }
    });

    this.audio.addEventListener('timeupdate', () => {
      if ('mediaSession' in navigator && typeof navigator.mediaSession.setPositionState === 'function') {
        const duration = this.audio.duration;
        const position = this.audio.currentTime;
        if (Number.isFinite(duration) && duration > 0 && Number.isFinite(position)) {
          try {
            navigator.mediaSession.setPositionState({
              duration,
              playbackRate: this.audio.playbackRate || 1,
              position: Math.min(position, duration)
            });
          } catch (_) {}
        }
      }
      this.triggerTimeUpdate();
    });
  }

  parseDurationSec(dur) {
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

  isPlaceholderThumb(thumb) {
    if (!thumb || typeof thumb !== 'string') return true;
    const t = thumb.trim();
    return t === '' || 
      t.includes('yKNxeF4KMsY') || 
      t.includes('6r_nQYV3P_g') || 
      t.includes('no_thumbnail') ||
      (t.includes('default.jpg') && !t.includes('hqdefault.jpg') && !t.includes('maxresdefault.jpg') && !t.includes('mqdefault.jpg') && !t.includes('sddefault.jpg')) ||
      t === '/icon-512.png' ||
      t === 'icon-512.png';
  }

  triggerTimeUpdate() {
    const curSec = this.audio.currentTime || 0;
    const timeMs = curSec * 1000;
    const durSec = (this.audio.duration && !isNaN(this.audio.duration)) ? this.audio.duration : this.parseDurationSec(this.currentTrack?.duration);
    const durMs = durSec * 1000;
    this.onTimeUpdate(timeMs, durMs);
    if (!this.hybrid) {
      this.checkSponsorBlockSkip(curSec);
      this.checkCrossfadeTrigger(curSec, durSec);
    }

    const now = performance.now ? performance.now() : Date.now();
    if ('mediaSession' in navigator && 'setPositionState' in navigator.mediaSession && durSec > 0 && (!this._lastMediaSessionUpdate || (now - this._lastMediaSessionUpdate) >= 1000)) {
      this._lastMediaSessionUpdate = now;
      try {
        navigator.mediaSession.setPositionState({
          duration: durSec,
          playbackRate: this.audio.playbackRate || 1,
          position: Math.min(this.audio.currentTime || 0, durSec)
        });
      } catch (e) {}
    }

    // Auto-advance safeguard jika durasi habis atau audio ended
    const isAtEnd = (durSec > 5 && this.audio.currentTime > 0 && (durSec - this.audio.currentTime) <= 0.4);
    if (!this.hybrid && (this.audio.ended || isAtEnd) && !this.isHandlingEnd && this.isPlaying) {
      this.handleTrackEnd();
    }
  }

  async handleTrackEnd() {
    if (this.isHandlingEnd) return;
    this.isHandlingEnd = true;
    try {
      if (this.currentTrack) {
        this.recordTrackCompleted(this.currentTrack);
        // ListenBrainz: scrobble "single" untuk pendengaran selesai (Tahap 4)
        this.submitListenBrainz(this.currentTrack, 'single');
        this.reportYouTubeWatchHistory(this.currentTrack);
        this._updateDiscordPresence(null);
      }
      // Sleep Timer "berhenti setelah lagu ini" (Tahap 4, diatur app.js)
      if (typeof window !== 'undefined' && window.__rtSleepAfterTrack) {
        window.__rtSleepAfterTrack = false;
        this.pause();
        return;
      }
      if (this.repeatMode === 'one') {
        this.seek(0);
        await this.audio.play();
        return;
      }
      this.next(false);
    } catch (e) {
      console.warn('[PlayerCore] handleTrackEnd error:', e);
    } finally {
      setTimeout(() => { this.isHandlingEnd = false; }, 800);
    }
  }

  async fetchAndPlayAutoRadio() {
    if (!this.autoRadioEnabled || !this.currentTrack?.id) return;
    this.onLoading(true);
    try {
      const smartRecs = await this.getSmartRecommendations(this.currentTrack.id);
      const incoming = (smartRecs || []).filter(t => t.id !== this.currentTrack.id && !this.queue.some(q => q.id === t.id));

      if (incoming.length > 0) {
        const cleanIncoming = this.deduplicateQueue(incoming);
        this.queue.push(...cleanIncoming);
        this.queueIndex++;
        this.onQueueUpdate(this.queue, this.queueIndex);
        await this.playTrack(this.queue[this.queueIndex], false);
        return;
      }
    } catch (err) {
      console.error('[PlayerCore] Smart Radio fetch error:', err);
    } finally {
      this.onLoading(false);
    }

    // Default: jika radio kosong, loop antrean
    if (this.queue.length > 0) {
      this.queueIndex = 0;
      this.onQueueUpdate(this.queue, this.queueIndex);
      await this.playTrack(this.queue[0], false);
    }
  }

  startProgressLoop() {
    let lastTick = 0;
    let rafActive = false;
    let suspendTimer = null;
    const minInterval = this.isAndroid ? 250 : 50; // 4Hz on Android, 20Hz on Desktop for low CPU

    const loop = (ts) => {
      if (document.hidden || !this.isPlaying || this.audio.paused) {
        rafActive = false;
        return;
      }
      if (!lastTick || (ts - lastTick) >= minInterval) {
        lastTick = ts;
        this.triggerTimeUpdate();
      }
      requestAnimationFrame(loop);
    };

    const ensureLoop = () => {
      if (suspendTimer) {
        clearTimeout(suspendTimer);
        suspendTimer = null;
      }
      if (this.ctx && this.ctx.state === 'suspended' && this.isPlaying && !this.audio.paused) {
        this.ctx.resume().catch(() => {});
      }
      if (!rafActive && !document.hidden && this.isPlaying && !this.audio.paused) {
        rafActive = true;
        lastTick = 0;
        requestAnimationFrame(loop);
      }
    };

    const scheduleSuspend = () => {
      if (suspendTimer) clearTimeout(suspendTimer);
      suspendTimer = setTimeout(() => {
        if ((!this.isPlaying || this.audio.paused) && this.ctx && this.ctx.state === 'running') {
          this.ctx.suspend().catch(() => {});
        }
      }, 2500);
    };

    this.audio.addEventListener('play', ensureLoop);
    this.audio.addEventListener('playing', ensureLoop);
    this.audio.addEventListener('pause', scheduleSuspend);
    this.audio.addEventListener('ended', scheduleSuspend);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) ensureLoop();
      });
    }
    ensureLoop();
  }

  toggleAutoRadio() {
    this.autoRadioEnabled = !this.autoRadioEnabled;
    return this.autoRadioEnabled;
  }

  toggleShuffle() {
    this.shuffleMode = !this.shuffleMode;
    try { localStorage.setItem('rushtify_shuffle_mode', String(this.shuffleMode)); } catch (e) {}
    this._internalAdvance = true;
    // Mengubah mode acak tidak boleh memutar/menggeser Daftar Musik Fix.
    // Hanya urutan calon yang diacak; lagu aktif tetap di depan.
    if (this.shuffleMode && this.queue.length > 1) {
      const cur = this.queue[this.queueIndex];
      const rest = this.queue.filter((_, i) => i !== this.queueIndex);
      const mixed = this.balancedDiverseShuffle(rest);
      this.queue = cur ? [cur, ...mixed] : mixed;
      this.queueIndex = 0;
      this.onQueueUpdate(this.queue, this.queueIndex);
    }
    this._syncHybridModes();
    this._syncNativeQueue();
    return this.shuffleMode;
  }

  toggleRepeat() {
    if (this.repeatMode === 'off') {
      this.repeatMode = 'all';
    } else if (this.repeatMode === 'all') {
      this.repeatMode = 'one';
    } else {
      this.repeatMode = 'off';
    }
    this._syncHybridModes();
    return this.repeatMode;
  }

  toggleMute() {
    if (this.isMuted) {
      this.setVolume(this.lastVolume || 0.8);
      this.isMuted = false;
    } else {
      this.lastVolume = this.audio.volume || 0.9;
      this.setVolume(0);
      this.isMuted = true;
      if (this.settings.pauseOnMute) this.pause();
    }
    return this.isMuted;
  }

  // --- REAL-TIME AUDIO FREQUENCY & VOCAL PITCH ALIGNMENT ---
  getVocalEnergy() {
    if (!this.analyser || !this.ctx || this.audio.paused) return 0;
    this.analyser.getByteFrequencyData(this.analyserFreqData);
    // Vocal band: 300Hz - 3400Hz
    const sampleRate = this.ctx.sampleRate || 44100;
    const binSize = sampleRate / (this.analyser.fftSize || 512);
    const startBin = Math.max(1, Math.floor(300 / binSize));
    const endBin = Math.min(this.analyserFreqData.length - 1, Math.ceil(3400 / binSize));

    let sum = 0;
    let count = 0;
    for (let i = startBin; i <= endBin; i++) {
      sum += this.analyserFreqData[i];
      count++;
    }
    return count > 0 ? sum / count : 0;
  }

  detectVocalSpike(threshold = 28) {
    const cur = this.getVocalEnergy();
    const delta = cur - (this.prevVocalEnergy || 0);
    this.prevVocalEnergy = cur * 0.7 + (this.prevVocalEnergy || 0) * 0.3;
    return delta > threshold && cur > 40;
  }

  // --- APPLE MUSIC SMOOTH CROSSFADE & GAIN TRANSITIONS ---
  smoothFadeOut(durationMs = 240) {
    return new Promise((resolve) => {
      if (!this.gainNode || !this.ctx || this.audio.paused) {
        resolve();
        return;
      }
      try {
        const curTime = this.ctx.currentTime;
        const curVal = this.gainNode.gain.value;
        this.gainNode.gain.cancelScheduledValues(curTime);
        this.gainNode.gain.setValueAtTime(curVal, curTime);
        this.gainNode.gain.setTargetAtTime(0.001, curTime, durationMs / 3000);
        setTimeout(resolve, durationMs);
      } catch (e) {
        resolve();
      }
    });
  }

  smoothFadeIn(durationMs = 340) {
    if (!this.gainNode || !this.ctx) return;
    try {
      const curTime = this.ctx.currentTime;
      const targetVol = this.isMuted ? 0 : (this.audio.volume || 0.9);
      this.gainNode.gain.cancelScheduledValues(curTime);
      this.gainNode.gain.setValueAtTime(0.001, curTime);
      this.gainNode.gain.setTargetAtTime(targetVol, curTime, durationMs / 2500);
    } catch (e) {}
  }

  // --- MEDIASESSION API (DYNAMIC NOTCH, LOCKSCREEN & SYSTEM CONTROLS) ---
  play() {
    if (!this.audio) return;
    if (this.audio.paused) {
      this.audio.play().catch(() => {});
    }
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'playing';
    }
  }

  pause() {
    if (!this.audio) return;
    if (!this.audio.paused) {
      this.audio.pause();
    }
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'paused';
    }
  }

  setupMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const safeHandler = (action, handler) => {
      try {
        ms.setActionHandler(action, handler);
      } catch (e) {
        // Some browsers do not expose every action. Never let one unsupported
        // action disable the pause/play handlers.
        console.warn('[PlayerCore] MediaSession action unsupported:', action);
      }
    };

    safeHandler('play', () => this.play());
    safeHandler('pause', () => this.pause());
    safeHandler('previoustrack', () => this.prev());
    safeHandler('nexttrack', () => this.next());
    safeHandler('seekto', (details) => {
      if (details.seekTime !== undefined) this.seek(details.seekTime);
    });
    safeHandler('seekbackward', (details) => {
      const offset = details.seekOffset || this.settings.seekStepSeconds || 10;
      this.seek(Math.max(0, (this.audio.currentTime || 0) - offset));
    });
    safeHandler('seekforward', (details) => {
      const offset = details.seekOffset || this.settings.seekStepSeconds || 10;
      this.seek((this.audio.currentTime || 0) + offset);
    });
    safeHandler('stop', () => {
      this.audio.pause();
      this.isPlaying = false;
      this.onStateChange({ isPlaying: false });
      this.notifyAndroidApp();
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'paused';
      }
    });
  }

  updateMediaSessionPosition() {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
    const duration = Number(this.audio && this.audio.duration);
    const position = Number(this.audio && this.audio.currentTime);
    if (!Number.isFinite(duration) || duration <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: this.audio.playbackRate || 1,
        position: Math.min(Math.max(position || 0, 0), duration)
      });
    } catch (e) {}
  }

  notifyAndroidApp() {
    if (this.hybrid) return;
    if (window.AndroidApp && typeof window.AndroidApp.onPlaybackStateChanged === 'function') {
      try {
        const t = this.currentTrack;
        window.AndroidApp.onPlaybackStateChanged(
          Boolean(this.isPlaying),
          t ? (t.title || '') : '',
          t ? (t.artist || '') : '',
          t ? (t.thumbnail || '') : ''
        );
      } catch (e) {
        console.warn('[PlayerCore] AndroidApp bridge notice:', e);
      }
    }
  }

  updateMediaSession(track) {
    this.notifyAndroidApp();
    if (!('mediaSession' in navigator) || !track) return;
    try {
      const artwork = [];
      const thumb = (track.thumbnail && !track.thumbnail.includes('hqdefault.jpg'))
        ? track.thumbnail
        : (this.lastArtistThumbnail || '/icon-512.png');

      artwork.push({ src: thumb, sizes: '512x512', type: 'image/png' });
      artwork.push({ src: '/icon-192.png', sizes: '192x192', type: 'image/png' });

      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title || 'RushTune',
        artist: track.artist || 'Aster Hi-Fi',
        album: track.album || 'RushTune Player',
        artwork: artwork
      });
      navigator.mediaSession.playbackState = this.audio && !this.audio.paused ? 'playing' : 'paused';
      this.updateMediaSessionPosition();
    } catch (e) {
      console.warn('[PlayerCore] MediaSession update error:', e);
    }
  }

  // --- ZERO DELAY PRE-RESOLVING QUEUE ENGINE ---
  async preResolveUpcoming() {
    if (this.hybrid) return;
    if (this.queue.length <= 1) return;
    const targets = [this.queueIndex + 1, this.queueIndex + 2];
    for (const idx of targets) {
      if (idx >= 0 && idx < this.queue.length) {
        const nextT = this.queue[idx];
        if (nextT && nextT.id && !this.resolvedCache.has(nextT.id)) {
          this.resolveTrackStream(nextT).catch(() => {});
        }
      }
    }
  }

  async _handlePlaybackFailure(erroredTrack, playSession) {
    if (!erroredTrack || this.activePlayId !== playSession) return;
    if (this._retryingSession === playSession) return;
    this._retryingSession = playSession;

    const failCount = (erroredTrack._failStep || 0) + 1;
    erroredTrack._failStep = failCount;
    const prevStreamUrl = erroredTrack.streamUrl || '';

    try {
      // Step 1: Force fresh stream resolution (cache-busted)
      if (failCount === 1 && erroredTrack.id) {
        this.resolvedCache.delete(erroredTrack.id);
        erroredTrack.streamUrl = '';
        const qTitle = encodeURIComponent(erroredTrack.title || '');
        const qArtist = encodeURIComponent(erroredTrack.artist || '');
        const res = await fetch(`/api/stream?id=${encodeURIComponent(erroredTrack.id)}&title=${qTitle}&artist=${qArtist}&refresh=1&${this._streamQueryParams()}&_t=${Date.now()}`);
        if (this.activePlayId !== playSession) return;
        if (res.ok) {
          const data = await res.json();
          if (data && data.streamUrl && data.streamUrl !== prevStreamUrl) {
            erroredTrack.streamUrl = data.streamUrl;
            this.resolvedCache.set(erroredTrack.id, {
              id: data.id || erroredTrack.id,
              youtubeId: data.id || erroredTrack.id,
              streamUrl: data.streamUrl,
              duration: data.duration,
              thumbnail: data.thumbnail,
              codec: data.codec || null,
              itag: data.itag || null
            });
            this.audio.src = `/api/proxy-audio?url=${encodeURIComponent(data.streamUrl)}`;
            if (this.hybrid) this.audio._setPendingPayload(this._hybridQueuePayload(true, 0));
            await this.audio.play();
            return;
          }
        }
      }

      // Step 2: Search for an alternate playable upload/ID of the same song
      if (failCount <= 2 && erroredTrack.title) {
        const q = encodeURIComponent(`${erroredTrack.title} ${erroredTrack.artist || ''} audio`.trim());
        const sRes = await fetch(`/api/search?q=${q}`);
        if (this.activePlayId !== playSession) return;
        if (sRes.ok) {
          const sData = await sRes.json();
          const normTitle = (erroredTrack.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          const normArtist = (erroredTrack.artist || '').toLowerCase().replace(/\s*-\s*topic$/i, '').trim();
          const artistTokens = normArtist.split(/\s+/).filter(w => w.length >= 2);
          const candidates = Array.isArray(sData.tracks) ? sData.tracks : (Array.isArray(sData.results) ? sData.results : []);
          const alt = candidates.find(item => {
            if (!item || !item.id || item.id === erroredTrack.id || item.id === erroredTrack._triedAltId) return false;
            const itemTitle = (item.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
            const itemArtist = (item.artist || '').toLowerCase();
            const titleOk = normTitle && (itemTitle === normTitle || itemTitle.includes(normTitle));
            const artistOk = !artistTokens.length || artistTokens.some(tok => itemArtist.includes(tok));
            return titleOk && artistOk;
          });
          if (alt) {
            erroredTrack._triedAltId = alt.id;
            console.log('[PlayerCore] Retrying with alternate match:', alt.id, alt.title);
            this.audio.src = `/api/proxy-audio?id=${encodeURIComponent(alt.id)}&title=${encodeURIComponent(alt.title || erroredTrack.title)}&artist=${encodeURIComponent(alt.artist || erroredTrack.artist || '')}`;
            if (this.hybrid) {
              const q = Array.isArray(this.queue) ? this.queue : [];
              let i = (this.queueIndex >= 0 && this.queueIndex < q.length && q[this.queueIndex] && q[this.queueIndex].id === erroredTrack.id) ? this.queueIndex : q.findIndex(t => t && t.id === erroredTrack.id);
              const altTrack = Object.assign({}, erroredTrack, { id: alt.id, title: alt.title || erroredTrack.title, artist: alt.artist || erroredTrack.artist || '', thumbnail: alt.thumbnail || erroredTrack.thumbnail || '' });
              delete altTrack._failStep; delete altTrack._triedAltId;
              if (i >= 0) this.queue[i] = altTrack; else { this.queue.push(altTrack); i = this.queue.length - 1; }
              this.queueIndex = i;
              this.currentTrack = altTrack;
              this.audio._setPendingPayload(this._hybridQueuePayload(true, 0));
            }
            await this.audio.play();
            return;
          }
        }
      }
    } catch (err) {
      console.warn('[PlayerCore] Playback failure recovery error:', err);
    } finally {
      if (this._retryingSession === playSession) {
        this._retryingSession = null;
      }
    }

    if (this.activePlayId !== playSession) return;
    this.isPlaying = false;
    this.isLoading = false;
    this.onLoading(false);
    this.onStateChange({ isPlaying: false });
    this.notifyAndroidApp();
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'none';
    }
    if (typeof showToast === 'function') {
      showToast(`"${erroredTrack.title || 'Lagu'}" gagal diputar (stream diblokir).`);
    }
    this._consecutiveErrors = (this._consecutiveErrors || 0) + 1;
    // AUTO-SKIP DEFAULT OFF (0% auto-skip akibat error jaringan sesaat).
    // Native ResolvingDataSource sudah melakukan silent retry 2x lintas client.
    if (this.settings.autoSkipOnError === true &&
        !this._userInitiatedPlay && this.queue && this.queue.length > 1 && this._consecutiveErrors <= 2) {
      setTimeout(() => {
        if (this.activePlayId === playSession && !this.isPlaying) {
          this.next();
        }
      }, 600);
    }
  }

  _streamQueryParams() {
    const s = this.settings || {};
    const isWifi = !('connection' in navigator) || navigator.connection.type !== 'cellular';
    const quality = (isWifi ? s.wifiQuality : s.cellularQuality) || s.audioQuality || 'adaptive';
    const aac = (s.bluetoothAacMatch && this.audioStatus && /AAC|LDAC|APTX/i.test(String(this.audioStatus.codec || ''))) ? '1' : '0';
    return `quality=${encodeURIComponent(quality)}&aac=${aac}`;
  }

  async resolveTrackStream(track) {
    if (!track || !track.id) return null;
    if (this.resolvedCache.has(track.id)) {
      return this.resolvedCache.get(track.id);
    }
    try {
      const qTitle = encodeURIComponent(track.title || '');
      const qArtist = encodeURIComponent(track.artist || '');
      const qProvider = encodeURIComponent(localStorage.getItem('rushtify_provider') || localStorage.getItem('rushtune_provider') || 'auto');
      const res = await fetch(`/api/stream?id=${encodeURIComponent(track.id)}&title=${qTitle}&artist=${qArtist}&provider=${qProvider}&${this._streamQueryParams()}`);
      if (res.ok) {
        const data = await res.json();
        if (data.streamUrl) {
          const info = {
            id: data.id,
            youtubeId: data.id,
            streamUrl: data.streamUrl,
            duration: data.duration,
            thumbnail: data.thumbnail,
            codec: data.codec || null,
            itag: data.itag || null,
            client: data.client || null,
            bitrate: data.bitrate || null,
            format: data.format || null
          };
          track.youtubeId = data.id;
          this.resolvedCache.set(track.id, info);
          return info;
        }
      }
    } catch (e) {}
    return null;
  }

  async playQueue(tracks, startIndex = 0) {
    if (!Array.isArray(tracks) || tracks.length === 0) return;
    const rawIdx = Math.max(0, Math.min(Number(startIndex) || 0, tracks.length - 1));
    const targetTrack = tracks[rawIdx];
    const list = this.deduplicateQueue(tracks);
    if (!list.length) return;
    let idx = (targetTrack && targetTrack.id)
      ? list.findIndex(t => t && String(t.id) === String(targetTrack.id))
      : -1;
    if (idx < 0) idx = Math.max(0, Math.min(rawIdx, list.length - 1));
    this.queue = list;
    this.queueIndex = idx;
    if (typeof this.onQueueUpdate === 'function') this.onQueueUpdate(this.queue, this.queueIndex);
    return this.playTrack(this.queue[this.queueIndex], false, this.queueIndex);
  }

  async playTrack(track, addToQueue = true, queueIndexHint = -1) {
    if (!track) return;
    this._hasPlayedThisSession = true;
    // Prefetch next track URL & lyrics in background so tapping Next is instant
    setTimeout(() => {
      try {
        const nextIdx = (this.queueIndex >= 0 ? this.queueIndex : 0) + 1;
        const nextTrack = Array.isArray(this.queue) ? this.queue[nextIdx] : null;
        if (nextTrack && nextTrack.id && nextTrack.id !== track.id) {
          if (typeof window.prefetchOfflineLyrics === 'function') window.prefetchOfflineLyrics(nextTrack);
          if (!this.hybrid && this.resolvedCache && !this.resolvedCache.has(nextTrack.id)) {
            fetch(`/api/stream?id=${encodeURIComponent(nextTrack.id)}&title=${encodeURIComponent(nextTrack.title || '')}&artist=${encodeURIComponent(nextTrack.artist || '')}`)
              .then(r => r.ok ? r.json() : null)
              .then(d => { if (d && d.streamUrl) this.resolvedCache.set(nextTrack.id, d); })
              .catch(() => {});
          }
        }
      } catch (_) {}
    }, 500);
    this._userInitiatedPlay = !this._internalAdvance;
    this._internalAdvance = false;
    const isMobileOrAndroid = (typeof window !== 'undefined') && (
      window.location.search.includes('platform=android') ||
      window.innerWidth <= 768 ||
      (typeof document !== 'undefined' && document.documentElement.classList.contains('perf-lite'))
    );
    const needsDsp = !isMobileOrAndroid ||
      (Array.isArray(this.eqGains) && this.eqGains.some(g => Math.abs(g) > 0.1)) ||
      (this.volumeBooster && this.volumeBooster > 1.01) ||
      (typeof this.vocalLevel === 'number' && this.vocalLevel < 0.99);
    if (needsDsp) {
      this.ensureAudioContext();
    }
    const playSession = ++this.playCounter;
    this.activePlayId = playSession;

    // Immediately stop previous audio when user switches tracks (skip on hybrid to avoid conflicting IPC)
    if (!this.hybrid) {
      try {
        this.audio.pause();
        this.audio.currentTime = 0;
      } catch (_) {}
    }

    if (this._crossfadeTimer) {
      clearInterval(this._crossfadeTimer);
      this._crossfadeTimer = null;
    }
    this.crossfading = false;
    try {
      this.crossfadeDeck.pause();
      this.crossfadeDeck.volume = 0;
    } catch (_) {}

    // Cancel pending network fetch if user clicked another track
    if (this.abortController) {
      try { this.abortController.abort(); } catch (e) {}
    }
    this.abortController = new AbortController();

    track = this.cleanTrack(track);
    this.currentTrack = track;
    this.isLoading = true;
    if (track.id) this.sessionPlayedIds.add(track.id);
    this.recordTrackPlay(track);

    // Apply per-track playback speed override if saved
    const targetSpeed = this.getTrackSpeed(track.id);
    this.audio.playbackRate = targetSpeed;
    if (this.onSpeedChange) {
      this.onSpeedChange(targetSpeed);
    }

    this.onTrackChange(track);
    this._scrobbledThisPlay = false;
    this.updateMediaSession(track);
    this.onLoading(true);
    setTimeout(() => {
      if (this.activePlayId !== playSession) return;
      try {
        if (track.thumbnail) this.extractM3DynamicColors(track.thumbnail);
        this.submitListenBrainz(track, 'playing_now');
        this._updateDiscordPresence(track);
        this.savePersistentQueue(false);
        this.fetchSponsorBlockSegments(track.id);
      } catch (_) {}
    }, 120);

    if (typeof queueIndexHint === 'number' && queueIndexHint >= 0 && queueIndexHint < this.queue.length) {
      this.queueIndex = queueIndexHint;
      this.onQueueUpdate(this.queue, this.queueIndex);
    } else if (addToQueue) {
      const existingIdx = this.queue.findIndex(t => this._sameTrack(t, track));
      if (existingIdx >= 0) {
        this.queueIndex = existingIdx;
      } else {
        const insertAt = this.queueIndex >= 0 ? this.queueIndex + 1 : this.queue.length;
        this.queue.splice(insertAt, 0, track);
        this.queueIndex = insertAt;
      }
      this.onQueueUpdate(this.queue, this.queueIndex);
    } else {
      const existingIdx = this.queue.findIndex(t => this._sameTrack(t, track));
      if (existingIdx >= 0) {
        this.queueIndex = existingIdx;
      } else if (this.queue.length === 0) {
        this.queue = [track];
        this.queueIndex = 0;
      }
      this.onQueueUpdate(this.queue, this.queueIndex);
    }

    // Determine target audio URL immediately: Disk Download -> Local Cache -> Network Stream
    let targetSrc = null;
    let playedFromLocal = false;
    const playCount = this.bumpPlayCount(track.id);
    const downloadedFile = track.file_name || (track.id ? this.downloadedMap.get(track.id) : null);

    if (downloadedFile) {
      targetSrc = `/downloads/${encodeURIComponent(downloadedFile)}`;
      playedFromLocal = true;
    } else if (track.id && this.settings.offlineCacheFirst !== false) {
      const cachedSrc = await this.getCachedAudioSrc(track.id);
      if (this.activePlayId !== playSession) return;
      if (cachedSrc) {
        targetSrc = cachedSrc;
        playedFromLocal = true;
      }
    }

    if (!targetSrc) {
      // Check in-memory stream cache
      let streamUrl = track.streamUrl;
      const cachedStream = this.resolvedCache.get(track.id);
      if (cachedStream && cachedStream.streamUrl) {
        streamUrl = cachedStream.streamUrl;
        if (cachedStream.duration) this.currentTrack.duration = cachedStream.duration;
        if (cachedStream.thumbnail && (!this.currentTrack.thumbnail || this.isPlaceholderThumb(this.currentTrack.thumbnail))) {
          this.currentTrack.thumbnail = cachedStream.thumbnail;
          this.onTrackChange(this.currentTrack);
        }
      }

      if (streamUrl) {
        targetSrc = `/api/proxy-audio?url=${encodeURIComponent(streamUrl)}`;
      } else if (track.id) {
        targetSrc = `/api/proxy-audio?id=${encodeURIComponent(track.id)}&title=${encodeURIComponent(track.title || '')}&artist=${encodeURIComponent(track.artist || '')}`;
      }
    }

    if (!targetSrc) {
      console.error('[PlayerCore] No stream URL or track ID available');
      this.isLoading = false;
      this.onLoading(false);
      return;
    }

    // Immediately assign src and initiate play synchronously within user click gesture tick!
    console.log('[PlayerCore][diag] playTrack begin', JSON.stringify({
      id: track.id, title: track.title, src: targetSrc,
      playedFromLocal, playCount, session: playSession,
      ctxState: this.ctx ? this.ctx.state : 'none'
    }));
    if (this.hybrid) {
      // Hybrid Media3: ExoPlayer (proses :audio) memutar antrean ini; <audio> hanya virtual.
      this.audio._setPendingPayload(this._hybridQueuePayload(true, 0));
    } else {
      try {
        this.audio.pause();
      } catch (_) {}
    }
    this.audio.src = targetSrc;
    const playPromise = this.audio.play();
    if (playPromise !== undefined) {
      playPromise
        .then(() => {
          console.log('[PlayerCore][diag] play() resolved', JSON.stringify({ session: playSession, active: this.activePlayId }));
          if (this.activePlayId === playSession) {
            this._consecutiveErrors = 0;
            this.isLoading = false;
            this.onLoading(false);
            if (!this.hybrid) {
              const cfMs = Math.max(280, Math.min(1800, Number(this.settings.crossfadeDuration || 1.2) * 350));
              this.smoothFadeIn(cfMs);
            }
            this.updateMediaSession(this.currentTrack);
            if (!this.hybrid && !playedFromLocal && (this.settings.offlineCacheFirst !== false || playCount >= 2 || this.settings.autoCacheFavorites)) {
              this.cacheTrack(this.currentTrack);
            } else if (this.hybrid && this.currentTrack && this.currentTrack.id) {
              const _t = this.currentTrack;
              setTimeout(() => {
                if (typeof window.prefetchOfflineLyrics === 'function') {
                  try { window.prefetchOfflineLyrics(_t); } catch (_) {}
                }
              }, 1200);
            }
            this.preResolveUpcoming();
            this.preloadNextInQueue();
          }
        })
        .catch(err => {
          console.warn('[PlayerCore][diag] play() rejected', JSON.stringify({ session: playSession, active: this.activePlayId, name: err.name, msg: err.message }));
          if (this.activePlayId === playSession) {
            if (err.name !== 'AbortError') {
              console.warn('[PlayerCore] Play gesture error:', err.message);
              this._handlePlaybackFailure(track, playSession);
            }
          }
        });
    }

    // Background enrichment: only resolve from network if not already playing from local disk/cache
    if (!playedFromLocal && !track.file_name && track.id) {
      this.resolveTrackStream(track).then(streamData => {
        if (this.activePlayId !== playSession) return;
        if (streamData) {
          if (streamData.duration) {
            this.currentTrack.duration = streamData.duration;
          }
          if (streamData.thumbnail && (!this.currentTrack.thumbnail || this.isPlaceholderThumb(this.currentTrack.thumbnail))) {
            this.currentTrack.thumbnail = streamData.thumbnail;
            this.onTrackChange(this.currentTrack);
            this.updateMediaSession(this.currentTrack);
          }
        }
      }).catch(() => {});

      if (track.artist && (!this.currentTrack.thumbnail || this.isPlaceholderThumb(this.currentTrack.thumbnail))) {
        this.resolveArtistThumbnail(track.artist).then(thumb => {
          if (thumb && this.currentTrack?.id === track.id) {
            this.lastArtistThumbnail = thumb;
            this.currentTrack.thumbnail = thumb;
            this.onTrackChange(this.currentTrack);
            this.updateMediaSession(this.currentTrack);
          }
        }).catch(() => {});
      }
    }
  }

  async resolveArtistThumbnail(artistName) {
    if (!artistName) return '';
    try {
      const res = await fetch(`/api/artist-thumbnail?name=${encodeURIComponent(artistName)}`);
      if (res.ok) {
        const data = await res.json();
        return data.thumbnail || '';
      }
    } catch (e) {}
    return '';
  }

  // --- QUEUE MANAGEMENT ---
  // "Tambah ke antrean" = masukkan ke Daftar Musik Fix (prioritas diputar lebih
  // dulu oleh next() dan ExoPlayer), BUKAN ke Calon Daftar Musik.
  addToQueueNext(track) {
    this.addToFixedQueue(track, true);
  }

  addToQueueEnd(track) {
    this.addToFixedQueue(track, false);
  }

  removeFromQueue(index) {
    if (index < 0 || index >= this.queue.length) return;
    this.queue.splice(index, 1);
    if (index < this.queueIndex) {
      this.queueIndex--;
    } else if (index === this.queueIndex && this.queue.length > 0) {
      this.queueIndex = Math.min(this.queueIndex, this.queue.length - 1);
      this.playTrack(this.queue[this.queueIndex], false);
      return;
    }
    this.onQueueUpdate(this.queue, this.queueIndex);
    this._syncNativeQueue();
  }

  moveInQueue(fromIdx, toIdx) {
    if (fromIdx < 0 || toIdx < 0) return false;
    if (fromIdx >= this.queue.length || toIdx >= this.queue.length) return false;
    if (fromIdx === toIdx) return false;

    const [moved] = this.queue.splice(fromIdx, 1);
    if (!moved) return false;
    this.queue.splice(toIdx, 0, moved);

    // Pertahankan posisi lagu yang sedang diputar setelah reorder.
    if (this.currentTrack) {
      const currentIdx = this.queue.findIndex(t => (t.id && t.id === this.currentTrack.id) || (t.title && t.title === this.currentTrack.title));
      if (currentIdx >= 0) this.queueIndex = currentIdx;
    }

    this.onQueueUpdate(this.queue, this.queueIndex);
    this._syncNativeQueue();
    return true;
  }

  clearUpcoming() {
    if (this.queueIndex >= 0 && this.queueIndex < this.queue.length) {
      this.queue = this.queue.slice(0, this.queueIndex + 1);
    } else {
      this.queue = [];
      this.queueIndex = -1;
    }
    this.onQueueUpdate(this.queue, this.queueIndex);
    this._syncNativeQueue();
  }

  shuffleUpcoming() {
    if (this.queueIndex < 0 || this.queueIndex >= this.queue.length) return;
    const head = this.queue.slice(0, this.queueIndex + 1);
    const upcoming = this.queue.slice(this.queueIndex + 1);
    for (let i = upcoming.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [upcoming[i], upcoming[j]] = [upcoming[j], upcoming[i]];
    }
    this.queue = [...head, ...upcoming];
    this.onQueueUpdate(this.queue, this.queueIndex);
    this._syncNativeQueue();
  }

  clearQueue() {
    if (this.currentTrack) {
      this.queue = [this.currentTrack];
      this.queueIndex = 0;
    } else {
      this.queue = [];
      this.queueIndex = -1;
    }
    this.onQueueUpdate(this.queue, this.queueIndex);
    this._syncNativeQueue();
  }

  // Memutar lagu pada posisi queueIndex saat ini. Dipakai Smart Playlist,
  // Command Palette, dan pemulihan antrean yang sebelumnya memanggil playCurrent().
  async playCurrent() {
    if (!Array.isArray(this.queue) || this.queue.length === 0) return false;
    let idx = this.queueIndex;
    if (!Number.isInteger(idx) || idx < 0 || idx >= this.queue.length) idx = 0;
    this.queueIndex = idx;
    this.onQueueUpdate(this.queue, this.queueIndex);
    return this.playTrack(this.queue[idx], false, idx);
  }

  playQueueIndex(index) {
    if (index >= 0 && index < this.queue.length) {
      this.queueIndex = index;
      this.playTrack(this.queue[index], false, index);
      this.onQueueUpdate(this.queue, this.queueIndex);
    }
  }

  playQueueTrack(trackId, indexHint = -1) {
    let targetIdx = -1;
    if (typeof indexHint === 'number' && indexHint >= 0 && indexHint < this.queue.length) {
      if (!trackId || this.queue[indexHint]?.id === trackId) {
        targetIdx = indexHint;
      }
    }
    if (targetIdx === -1 && trackId) {
      targetIdx = this.queue.findIndex(t => t.id === trackId);
    }
    if (targetIdx === -1 && typeof indexHint === 'number' && indexHint >= 0 && indexHint < this.queue.length) {
      targetIdx = indexHint;
    }
    if (targetIdx >= 0 && targetIdx < this.queue.length) {
      this.queueIndex = targetIdx;
      this.playTrack(this.queue[targetIdx], false, targetIdx);
      this.onQueueUpdate(this.queue, this.queueIndex);
    }
  }

  saveFixedQueue() {
    try { localStorage.setItem('rushtify_fixed_queue', JSON.stringify((this.fixedQueue || []).slice(0, 100))); } catch (_) {}
  }

  addToFixedQueue(track, toTop = false) {
    if (!track || !track.id) return;
    const clean = this.cleanTrack(track);
    // Lagu yang sedang diputar tidak perlu masuk daftar fix (tidak boleh dobel),
    // kecuali pengguna mematikan "Cegah Duplikat" di pengaturan.
    const dedupe = this.settings.preventDuplicates !== false;
    if (dedupe && this.currentTrack && this.currentTrack.id === clean.id) return;
    if (dedupe) this.fixedQueue = (this.fixedQueue || []).filter(t => t.id !== clean.id);
    else this.fixedQueue = (this.fixedQueue || []);
    if (toTop) this.fixedQueue.unshift(clean);
    else this.fixedQueue.push(clean);
    this.saveFixedQueue();
    this.onQueueUpdate(this.queue, this.queueIndex);
    this._syncNativeQueue();
  }

  removeFromFixedQueue(idx) {
    if (!Array.isArray(this.fixedQueue) || idx < 0 || idx >= this.fixedQueue.length) return;
    this.fixedQueue.splice(idx, 1);
    this.saveFixedQueue();
    this.onQueueUpdate(this.queue, this.queueIndex);
    this._syncNativeQueue();
  }

  moveFixedQueue(from, to) {
    if (!Array.isArray(this.fixedQueue)) return;
    if (from < 0 || from >= this.fixedQueue.length || to < 0 || to >= this.fixedQueue.length || from === to) return;
    const [item] = this.fixedQueue.splice(from, 1);
    this.fixedQueue.splice(to, 0, item);
    this.saveFixedQueue();
    this.onQueueUpdate(this.queue, this.queueIndex);
    this._syncNativeQueue();
  }

  promoteCandidateToFixed(candidateQueueIdx) {
    if (!Array.isArray(this.queue) || candidateQueueIdx < 0 || candidateQueueIdx >= this.queue.length) return;
    const [track] = this.queue.splice(candidateQueueIdx, 1);
    if (candidateQueueIdx < this.queueIndex) this.queueIndex = Math.max(0, this.queueIndex - 1);
    if (track) this.addToFixedQueue(track, false);
  }

  moveCandidateQueue(from, to) {
    if (!Array.isArray(this.queue)) return;
    if (from <= this.queueIndex || to <= this.queueIndex || from >= this.queue.length || to >= this.queue.length || from === to) return;
    const [item] = this.queue.splice(from, 1);
    this.queue.splice(to, 0, item);
    this.onQueueUpdate(this.queue, this.queueIndex);
    this._syncNativeQueue();
  }

  removeCandidateQueue(idx) {
    if (!Array.isArray(this.queue) || idx <= this.queueIndex || idx >= this.queue.length) return;
    this.queue.splice(idx, 1);
    this.onQueueUpdate(this.queue, this.queueIndex);
    this._syncNativeQueue();
  }

  async loadMoreCandidates() {
    if (this._loadingMoreCandidates) return 0;
    const now = Date.now();
    if (now - (this._lastCandidateLoadAt || 0) < 1200) return 0;
    this._loadingMoreCandidates = true;
    this._lastCandidateLoadAt = now;
    try {
      const seenIds = new Set();
      const seenKeys = new Set();
      const mark = (t) => {
        if (!t) return;
        if (t.id) seenIds.add(String(t.id));
        const key = `${(t.title || '').toLowerCase().trim()}|${(t.artist || '').toLowerCase().trim()}`;
        if (key !== '|') seenKeys.add(key);
      };
      (this.queue || []).forEach(mark);
      (this.fixedQueue || []).forEach(mark);
      if (this.currentTrack) mark(this.currentTrack);

      const poolSrc = (this.queue || []).length > 0 ? this.queue : (this.currentTrack ? [this.currentTrack] : []);
      const seedTrack = poolSrc.length > 0
        ? poolSrc[Math.max(0, poolSrc.length - 1 - (this._candidatePage % Math.min(poolSrc.length, 6)))]
        : this.currentTrack;
      const seedId = seedTrack?.id || '';
      const seedArtist = (seedTrack?.artist || this.currentTrack?.artist || 'pop indonesia').trim();
      const seedTitle = (seedTrack?.title || '').trim();
      const page = this._candidatePage++;

      const collected = [];
      const addIfNew = (raw) => {
        if (!raw || !raw.id) return false;
        const t = this.cleanTrack ? this.cleanTrack(raw) : raw;
        if (seenIds.has(String(t.id))) return false;
        const key = `${(t.title || '').toLowerCase().trim()}|${(t.artist || '').toLowerCase().trim()}`;
        if (key !== '|' && seenKeys.has(key)) return false;
        if (typeof this.shouldFilterTrack === 'function' && this.shouldFilterTrack(t)) return false;
        seenIds.add(String(t.id));
        if (key !== '|') seenKeys.add(key);
        collected.push(t);
        return true;
      };

      if (seedId) {
        try {
          const res = await fetch(`/api/radio?id=${encodeURIComponent(seedId)}&artist=${encodeURIComponent(seedArtist)}&title=${encodeURIComponent(seedTitle)}`);
          if (res.ok) {
            const data = await res.json();
            const list = Array.isArray(data) ? data : (data.tracks || []);
            list.forEach(addIfNew);
          }
        } catch (_) {}
      }

      if (collected.length < 4) {
        const suffixes = ['mix', 'lagu populer', 'hits', 'akustik', 'indie', 'terbaik', 'santuy', 'playlist'];
        const suffix = suffixes[page % suffixes.length];
        const query = `${seedArtist} ${suffix}`.trim();
        try {
          const res = await fetch(`/api/search?q=${encodeURIComponent(query)}&filter=songs`);
          if (res.ok) {
            const data = await res.json();
            const list = data.results || data.tracks || [];
            list.forEach(addIfNew);
          }
        } catch (_) {}
      }

      if (collected.length > 0) {
        const toAdd = collected.slice(0, 12);
        this.queue = [...(this.queue || []), ...toAdd];
        this.onQueueUpdate(this.queue, this.queueIndex);
        this._syncNativeQueue();
        return toAdd.length;
      }
      return 0;
    } finally {
      this._loadingMoreCandidates = false;
    }
  }

  setQueue(tracks, startIndex = 0, clearFixed = false) {
    this._candidatePage = 0;
    if (clearFixed) {
      this.fixedQueue = [];
      if (typeof this.saveFixedQueue === 'function') this.saveFixedQueue();
      if (this.sessionPlayedIds && typeof this.sessionPlayedIds.clear === 'function') {
        this.sessionPlayedIds.clear();
      }
    }
    if (!Array.isArray(tracks) || tracks.length === 0) return;
    const idx = Math.max(0, Math.min(startIndex, tracks.length - 1));
    const targetTrack = tracks[idx] || tracks[0];
    if (this.shuffleMode && tracks.length > 1) {
      const rest = tracks.filter((_, i) => i !== idx);
      this.queue = [targetTrack, ...this.balancedDiverseShuffle(rest)];
      this.queueIndex = 0;
    } else {
      this.queue = [...tracks];
      this.queueIndex = idx;
    }
    this.onQueueUpdate(this.queue, this.queueIndex);
    if (targetTrack) {
      this.playTrack(targetTrack, false, this.queueIndex);
    }
  }

  togglePlay(fallbackTrack = null) {
    const isMobileOrAndroid = (typeof window !== 'undefined') && (
      window.location.search.includes('platform=android') ||
      window.innerWidth <= 768 ||
      (typeof document !== 'undefined' && document.documentElement.classList.contains('perf-lite'))
    );
    const needsDsp = !isMobileOrAndroid ||
      (Array.isArray(this.eqGains) && this.eqGains.some(g => Math.abs(g) > 0.1)) ||
      (this.volumeBooster && this.volumeBooster > 1.01) ||
      (typeof this.vocalLevel === 'number' && this.vocalLevel < 0.99);
    if (needsDsp) {
      this.ensureAudioContext();
    }
    if (!this.currentTrack) {
      if (fallbackTrack) {
        this.playTrack(fallbackTrack);
      }
      return;
    }

    // If audio element has no source yet, or hybrid session hasn't played yet, start playing currentTrack explicitly
    if (!this.audio.src || this.audio.src === '' || this.audio.src === window.location.href || (this.hybrid && !this._hasPlayedThisSession)) {
      this.playTrack(this.currentTrack, false, this.queueIndex);
      return;
    }

    // If already has source and currently paused, resume play without restarting track
    if (this.audio.paused) {
      this.audio.play().catch(e => {
        console.warn('[PlayerCore] Play resume error, refreshing stream:', e);
        this.playTrack(this.currentTrack, false);
      });
    } else {
      this.audio.pause();
    }
  }

  // Lanjutkan lagu aktif tanpa menjeda. Dipakai saat pengguna mengklik lagu
  // yang sama ketika pemutar sedang berhenti (sebelumnya handleTrackClick
  // memanggil player.resume() yang tidak ada sehingga lagu tidak mau diputar).
  resume() {
    const isMobileOrAndroid = (typeof window !== 'undefined') && (
      window.location.search.includes('platform=android') ||
      window.innerWidth <= 768 ||
      (typeof document !== 'undefined' && document.documentElement.classList.contains('perf-lite'))
    );
    const needsDsp = !isMobileOrAndroid ||
      (Array.isArray(this.eqGains) && this.eqGains.some(g => Math.abs(g) > 0.1)) ||
      (this.volumeBooster && this.volumeBooster > 1.01) ||
      (typeof this.vocalLevel === 'number' && this.vocalLevel < 0.99);
    if (needsDsp) {
      this.ensureAudioContext();
    }
    if (!this.currentTrack) return;
    const noSrc = !this.audio.src || this.audio.src === '' || this.audio.src === window.location.href;
    if (noSrc) {
      this.playTrack(this.currentTrack, false);
      return;
    }
    if (this.audio.paused) {
      this.audio.play().catch(e => {
        console.warn('[PlayerCore] Play resume error, refreshing stream:', e);
        this.playTrack(this.currentTrack, false);
      });
    }
  }

  // Alias: pintasan keyboard & Command Palette memanggil player.previous().
  previous() {
    return this.prev();
  }

  // Alias kompatibilitas untuk kontrol vokal Studio & penyimpanan playlist lokal.
  setVocalGain(level) {
    return this.setVocalLevel(level);
  }

  savePlaylists() {
    this.saveLibraryData();
  }

  seek(seconds) {
    if (!isNaN(seconds) && isFinite(seconds)) {
      this.audio.currentTime = seconds;
      this.triggerTimeUpdate();
    }
  }

  setVolume(fraction) {
    const val = Math.max(0, Math.min(1, fraction));
    this.audio.volume = val;
    if (this.gainNode && this.ctx) {
      const booster = this.volumeBooster || 1.0;
      this.gainNode.gain.setValueAtTime(val * booster, this.ctx.currentTime);
    }
    if (val > 0) this.isMuted = false;
  }

  next(isManualSkip = true) {
    if (isManualSkip && this.currentTrack) {
      const cur = this.audio ? (this.audio.currentTime || 0) : 0;
      const dur = this.audio ? (this.audio.duration || 0) : 0;
      this.recordSkip(this.currentTrack, cur, dur);
    }

    this._internalAdvance = true;
    // 0. Prioritas tertinggi: Daftar Musik (Fix) yang diatur pengguna
    if (Array.isArray(this.fixedQueue) && this.fixedQueue.length > 0) {
      const nextFixed = this.fixedQueue.shift();
      this.saveFixedQueue();
      if (nextFixed) {
        this.playTrack(nextFixed, false);
        this.onQueueUpdate(this.queue, this.queueIndex);
        return;
      }
    }
    if (this.shuffleMode && this.queue.length > 1) {
      // Shuffle mode: pick random unplayed track from queue
      const unplayedIndices = this.queue
        .map((t, idx) => idx)
        .filter(idx => idx !== this.queueIndex && !this.sessionPlayedIds.has(this.queue[idx]?.id));
      const pool = unplayedIndices.length > 0 ? unplayedIndices
        : this.queue.map((_, idx) => idx).filter(idx => idx !== this.queueIndex);
      if (pool.length > 0) {
        if (this.settings.smartShuffle && pool.length > 1) {
          // Smart Shuffle: dari sampel acak, utamakan lagu yang jarang diputar
          const sample = [...pool].sort(() => Math.random() - 0.5).slice(0, 5);
          sample.sort((a, b) => {
            const ca = this.playCounts[this.queue[a]?.id] || 0;
            const cb = this.playCounts[this.queue[b]?.id] || 0;
            return ca - cb;
          });
          this.queueIndex = sample[0];
        } else {
          this.queueIndex = pool[Math.floor(Math.random() * pool.length)];
        }
        this.playTrack(this.queue[this.queueIndex], false);
        this.onQueueUpdate(this.queue, this.queueIndex);
        return;
      }
    }

    // 1. Prioritas Utama: Maju sesuai urutan antrean yang ada!
    if (this.queue.length > 0 && this.queueIndex + 1 < this.queue.length) {
      this.queueIndex++;
      this.playTrack(this.queue[this.queueIndex], false);
      this.onQueueUpdate(this.queue, this.queueIndex);
      return;
    }

    // 2. Repeat all mode: Loop ke awal antrean
    if (this.repeatMode === 'all' && this.queue.length > 0) {
      this.queueIndex = 0;
      this.playTrack(this.queue[0], false);
      this.onQueueUpdate(this.queue, this.queueIndex);
      return;
    }

    // 3. Auto Radio jika antrean selesai
    if (this.autoRadioEnabled && this.currentTrack?.id) {
      this.fetchAndPlayAutoRadio();
      return;
    }

    // 4. Default: Ulang antrean dari awal
    if (this.queue.length > 0) {
      this.queueIndex = 0;
      this.playTrack(this.queue[0], false);
      this.onQueueUpdate(this.queue, this.queueIndex);
    }
  }

  prev() {
    if (this.audio.currentTime > 3) {
      this.seek(0);
    } else if (this.queueIndex > 0) {
      this.queueIndex--;
      this.playTrack(this.queue[this.queueIndex], false);
      this.onQueueUpdate(this.queue, this.queueIndex);
    } else {
      this.seek(0);
    }
  }

  // ================= HYBRID MEDIA3 / EXOPLAYER =================

  /** Kunci dedup antrean terencana: id utama, fallback judul|artis. */
  _plannedTrackKey(t) {
    if (!t) return '';
    if (t.id) return 'id:' + String(t.id);
    const title = String(t.title || '').trim().toLowerCase();
    const artist = String(t.artist || '').trim().toLowerCase();
    return (title || artist) ? ('ta:' + title + '|' + artist) : '';
  }

  /** Samakan dua trek: id bila keduanya punya id, selain itu judul + artis. */
  _sameTrack(a, b) {
    if (!a || !b) return false;
    if (a.id && b.id) return String(a.id) === String(b.id);
    const norm = (v) => String(v || '').trim().toLowerCase();
    return norm(a.title) !== '' && norm(a.title) === norm(b.title) && norm(a.artist) === norm(b.artist);
  }

  /**
   * Urutan putar terencana untuk ExoPlayer: lagu aktif, lalu Daftar Musik Fix,
   * lalu sisa Calon Daftar Musik setelah posisi queueIndex. Urutan ini sama
   * dengan prioritas next() di JS, sehingga auto-advance native dan tombol
   * next/prev notifikasi tidak pernah memutar calon sebelum Daftar Musik Fix.
   */
  _buildPlannedOrder() {
    const out = [];
    const seen = new Set();
    const add = (t) => {
      if (!t) return;
      const key = this._plannedTrackKey(t);
      if (!key || seen.has(key)) return;
      seen.add(key);
      out.push(t);
    };
    const q = Array.isArray(this.queue) ? this.queue : [];
    const cur = this.currentTrack || null;
    add(cur);
    (Array.isArray(this.fixedQueue) ? this.fixedQueue : []).forEach(add);

    let startExclusive = -1;
    if (cur) {
      const byId = cur.id ? q.findIndex(t => t && t.id === cur.id) : -1;
      if (byId >= 0) {
        startExclusive = byId;
      } else if (this.queueIndex >= 0 && this.queueIndex < q.length) {
        // Lagu aktif berasal dari Daftar Musik Fix (bukan calon): queueIndex
        // masih menunjuk calon terakhir yang sudah lewat, jadi lanjut setelahnya.
        startExclusive = this.queueIndex;
      }
    }
    for (let i = startExclusive + 1; i < q.length; i++) add(q[i]);
    return out;
  }

  _hybridNativeRepeat() {
    return this.repeatMode === 'one' ? 'one' : 'off';
  }

  /** Bentuk payload antrean untuk ExoPlayer (proses :audio). */
  _hybridQueuePayload(play = true, positionMs = 0) {
    const planned = this._buildPlannedOrder().slice(0, 15);
    this._hybridOrder = planned.slice();
    const queue = planned.map(t => {
      const file = t.file_name || (t.id ? this.downloadedMap.get(t.id) : null);
      const url = file
        ? `/downloads/${encodeURIComponent(file)}`
        : (t.streamUrl
            ? `/api/proxy-audio?url=${encodeURIComponent(t.streamUrl)}`
            : `/api/proxy-audio?id=${encodeURIComponent(t.id || '')}&title=${encodeURIComponent(t.title || '')}&artist=${encodeURIComponent(t.artist || '')}`);
      return {
        id: t.id || '', title: t.title || '', artist: t.artist || '', thumbnail: t.thumbnail || '',
        durationMs: Math.round((this.parseDurationSec(t.duration) || 0) * 1000), url
      };
    });
    const vol = this.isMuted ? 0 : (typeof this.audio.volume === 'number' ? this.audio.volume : 1);
    let speed = 1;
    try { speed = this.getTrackSpeed ? this.getTrackSpeed(this.currentTrack && this.currentTrack.id) : 1; } catch (_) {}
    return {
      index: 0, queue, play: !!play,
      positionMs: Math.max(0, Math.round(Number(positionMs) || 0)),
      // Native tidak mengacak/mengulang seluruh daftar sendiri: urutan sudah
      // diatur JS. Repeat 'all' dan auto-radio ditangani lewat event 'ended' → next(false).
      repeat: this._hybridNativeRepeat(), shuffle: false,
      volume: vol, speed: speed || 1
    };
  }

  _hybridPrepare() {
    if (!this.hybrid || !this.currentTrack) return;
    this.audio._setPendingPayload(this._hybridQueuePayload(true, 0));
  }

  /** Kirim ulang antrean terencana ke ExoPlayer setelah Daftar Fix/calon berubah. */
  _syncNativeQueue() {
    if (!this.hybrid || !this.currentTrack) return;
    try {
      const b = window.AndroidApp;
      if (!b || typeof b.hybridSyncQueue !== 'function') return;
      const payload = this._hybridQueuePayload(false, 0);
      if (!payload.queue || payload.queue.length === 0) return;
      b.hybridSyncQueue(JSON.stringify(payload));
    } catch (_) {}
  }

  _syncHybridModes() {
    if (!this.hybrid) return;
    try {
      const b = window.AndroidApp;
      // Urutan native sudah terurut sesuai rencana JS; jangan biarkan ExoPlayer
      // mengacak sendiri. Repeat 'all' ditangani JS lewat 'ended' → next(false).
      if (b && b.hybridSetShuffle) b.hybridSetShuffle(false);
      if (b && b.hybridSetRepeat) b.hybridSetRepeat(this._hybridNativeRepeat());
    } catch (_) {}
  }

  /** Dipanggil NativeAudioElement saat ExoPlayer berpindah lagu sendiri (auto-advance/kontrol sistem). */
  _onNativeTrackChanged(nativeIndex, ntrack) {
    if (!this.hybrid || !ntrack) return;
    const prevTrack = this.currentTrack;
    const norm = (v) => String(v || '').trim().toLowerCase();
    const sameAsPrev = !!prevTrack && (
      (prevTrack.id && ntrack.id)
        ? String(prevTrack.id) === String(ntrack.id)
        : (norm(prevTrack.title) === norm(ntrack.title) && norm(prevTrack.artist) === norm(ntrack.artist))
    );
    if (sameAsPrev) return;

    const idx = typeof nativeIndex === 'number' ? nativeIndex : -1;
    const snapshot = (Array.isArray(this._hybridOrder) && idx >= 0 && idx < this._hybridOrder.length)
      ? this._hybridOrder[idx]
      : null;
    // Snapshot hanya dipakai bila memang cocok dengan item yang dilaporkan native.
    const planned = (snapshot && this._sameTrack(snapshot, ntrack)) ? snapshot : null;
    let target = null;

    // (1) Daftar Musik Fix: keluarkan dari daftar fix; lagu aktif menjadi item fix ini.
    if (!Array.isArray(this.fixedQueue)) this.fixedQueue = [];
    let fixedIdx = planned ? this.fixedQueue.findIndex(t => this._sameTrack(t, planned)) : -1;
    if (fixedIdx < 0) fixedIdx = this.fixedQueue.findIndex(t => this._sameTrack(t, ntrack));
    if (fixedIdx >= 0) {
      const [fixedTrack] = this.fixedQueue.splice(fixedIdx, 1);
      target = fixedTrack;
      this.saveFixedQueue();
    } else {
      const q = Array.isArray(this.queue) ? this.queue : [];
      const findInQueue = (from, to) => {
        for (let i = from; i < to; i++) {
          if (this._sameTrack(q[i], ntrack) || (planned && this._sameTrack(q[i], planned))) return i;
        }
        return -1;
      };
      // (2) Calon Daftar Musik: cari di sisa setelah queueIndex dulu, baru dari awal.
      let candIdx = findInQueue(this.queueIndex + 1, q.length);
      if (candIdx < 0) candIdx = findInQueue(0, q.length);
      if (candIdx >= 0) {
        this.queueIndex = candIdx;
        target = q[candIdx];
      } else if (planned) {
        // (3) Ada di snapshot (mis. tombol Previous ke lagu fix yang sudah lewat):
        //     putar lagu itu tanpa mengubah queueIndex.
        target = planned;
      } else {
        // (4) Tidak dikenal: perilaku lama, masukkan ke queue.
        target = {
          id: ntrack.id || '', title: ntrack.title || '', artist: ntrack.artist || '',
          thumbnail: ntrack.thumbnail || '', duration: ntrack.durationMs ? (ntrack.durationMs / 1000) : ''
        };
        if (!Array.isArray(this.queue)) this.queue = [];
        this.queue.push(target);
        this.queueIndex = this.queue.length - 1;
      }
    }

    if (prevTrack) { try { this.recordTrackCompleted(prevTrack); } catch (_) {} }
    this.currentTrack = target;
    this._internalAdvance = true;
    if (this.currentTrack.id) this.sessionPlayedIds.add(this.currentTrack.id);
    this.recordTrackPlay(this.currentTrack);
    this.onQueueUpdate(this.queue, this.queueIndex);
    this.onTrackChange(this.currentTrack);
    this.updateMediaSession(this.currentTrack);
    this.savePersistentQueue(true);
    // Sengaja tidak memanggil _syncNativeQueue() di sini: daftar native masih
    // memakai snapshot batch yang sama sampai lagu terakhir; mengirim ulang
    // justru menggeser indeks native yang sedang berjalan.
  }

  /** Sinkronkan status ExoPlayer saat WebView dibuat ulang setelah dihancurkan di background. */
  hydrateFromNative() {
    if (!this.hybrid) return;
    try {
      const raw = window.AndroidApp.hybridGetState();
      const s = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!s || !s.ready) return;
      this.audio._adoptNativeState(s);
      const t = s.track;
      if (t && t.id) {
        let idx = (typeof s.index === 'number' && s.index >= 0 && s.index < this.queue.length) ? s.index : -1;
        if (idx < 0 || !this.queue[idx] || this.queue[idx].id !== t.id) {
          const byId = this.queue.findIndex(q => q && q.id === t.id);
          if (byId >= 0) idx = byId;
          else {
            this.queue.push({ id: t.id, title: t.title || '', artist: t.artist || '', thumbnail: t.thumbnail || '', duration: t.durationMs ? (t.durationMs / 1000) : '' });
            idx = this.queue.length - 1;
          }
        }
        this.queueIndex = idx;
        const newTrack = this.queue[idx];
        const changed = !this.currentTrack || this.currentTrack.id !== newTrack.id;
        this.currentTrack = newTrack;
        this.updateMediaSession(newTrack);
        if (changed) this.onTrackChange(newTrack);
        this.onQueueUpdate(this.queue, this.queueIndex);
        this.isPlaying = !!s.playing;
        this.onStateChange({ isPlaying: !!s.playing, isLoading: false });
        this.triggerTimeUpdate();
      }
    } catch (e) {
      console.warn('[PlayerCore] hydrateFromNative:', e);
    }
  }
}

// Segarkan pustaka (favorit, riwayat, playlist) dari SQLite setiap kali
// aplikasi/tab kembali aktif — mis. setelah mengubah favorit di Mode
// Sederhana (Compose) atau setelah WebView dilanjutkan dari background.
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  let _lastLibraryRefresh = 0;
  window.rushtifyRefreshLibrary = function () {
    const pl = window.player;
    if (!pl || typeof pl.syncWithSqliteDb !== 'function') return null;
    const now = Date.now();
    if (now - _lastLibraryRefresh < 1200) return null;
    _lastLibraryRefresh = now;
    try {
      return pl.syncWithSqliteDb();
    } catch (_) {
      return null;
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) window.rushtifyRefreshLibrary();
  });
}
