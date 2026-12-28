/**
 * RushTune Hybrid Audio — elemen <audio> virtual untuk Android WebView.
 *
 * Saat berjalan di MainActivity (UI Lengkap Web), audio TIDAK diputar oleh
 * elemen <audio> Chromium, melainkan oleh Media3 ExoPlayer di proses :audio.
 * Kelas ini meniru API HTMLAudioElement yang dipakai PlayerCore
 * (src, currentTime, duration, paused, volume, playbackRate, play(), pause(),
 * addEventListener) dan menjembatani perintah/event ke AndroidApp.hybrid*.
 */
export class NativeAudioElement {
  constructor() {
    this._listeners = new Map();
    this._state = {
      ready: false, playing: false, positionMs: 0, durationMs: 0, bufferedMs: 0,
      ended: false, buffering: false, error: null, index: -1, track: null
    };
    this._src = '';
    this._loaded = false;
    this._pending = null;
    this._volume = 0.9;
    this._speed = 1;
    this._owner = null;
    this._nativeIndex = -1;
    this._nativeId = '';
    this._playSeq = 0;
    this._lastEventAt = 0;
    this._error = null;
    this.crossOrigin = null;
    this.preload = 'auto';
    this.preservesPitch = true;
    try { window.__rushtifyHybrid = this; } catch (_) {}
  }

  _b() {
    try {
      return (typeof window !== 'undefined' && window.AndroidApp) ? window.AndroidApp : null;
    } catch (_) { return null; }
  }

  attach(owner) { this._owner = owner; }

  // ---------- properti ala HTMLAudioElement ----------

  get src() { return this._src; }
  set src(value) { this._src = value == null ? '' : String(value); }

  get currentTime() {
    const s = this._state;
    let ms = s.positionMs || 0;
    if (s.playing && this._lastEventAt) {
      const dt = performance.now() - this._lastEventAt;
      if (dt > 0 && dt < 1500) ms += dt;
    }
    if (s.durationMs > 0) ms = Math.min(ms, s.durationMs);
    return ms / 1000;
  }
  set currentTime(seconds) {
    const ms = Math.max(0, Math.round((Number(seconds) || 0) * 1000));
    this._state.positionMs = ms;
    this._lastEventAt = performance.now();
    try {
      const b = this._b();
      if (b && this._loaded && b.hybridSeek) b.hybridSeek(ms);
    } catch (_) {}
  }

  get duration() {
    const d = this._state.durationMs || 0;
    return d > 0 ? d / 1000 : NaN;
  }

  get paused() { return !this._state.playing; }
  get ended() { return !!this._state.ended; }
  get readyState() { return this._loaded ? (this._state.durationMs > 0 ? 4 : 2) : 0; }
  get error() { return this._error; }

  get volume() { return this._volume; }
  set volume(v) {
    const val = Math.max(0, Math.min(1, Number(v)));
    if (isNaN(val)) return;
    this._volume = val;
    try {
      const b = this._b();
      if (b && this._loaded && b.hybridSetVolume) b.hybridSetVolume(val);
    } catch (_) {}
  }

  get playbackRate() { return this._speed; }
  set playbackRate(v) {
    const val = Math.max(0.5, Math.min(2, Number(v) || 1));
    this._speed = val;
    try {
      const b = this._b();
      if (b && this._loaded && b.hybridSetSpeed) b.hybridSetSpeed(val);
    } catch (_) {}
  }

  get buffered() {
    const b = this._state.bufferedMs || 0;
    return { length: 1, start: () => 0, end: () => b / 1000 };
  }

  // ---------- metode ----------

  load() {}
  removeAttribute(name) { if (String(name).toLowerCase() === 'src') this._src = ''; }
  play() {
    try {
      const b = this._b();
      if (this._pending && b) {
        const p = this._pending;
        this._pending = null;
        this._load(p);
        return Promise.resolve();
      }
      if (!this._loaded) {
        if (this._owner && typeof this._owner._hybridPrepare === 'function') {
          try { this._owner._hybridPrepare(); } catch (_) {}
          if (this._pending && b) {
            const p = this._pending;
            this._pending = null;
            this._load(p);
            return Promise.resolve();
          }
        }
        return Promise.resolve();
      }
      this._state.playing = true;
      this._state.ended = false;
      this._lastEventAt = performance.now();
      if (b && b.hybridResume) b.hybridResume();
      this._emit('play');
      this._emit('playing');
      return Promise.resolve();
    } catch (e) {
      return Promise.reject(e);
    }
  }

  pause() {
    try {
      const was = this._state.playing;
      this._state.playing = false;
      const b = this._b();
      if (b && this._loaded && b.hybridPause) b.hybridPause();
      if (was) this._emit('pause');
    } catch (_) {}
  }

  addEventListener(type, fn) {
    if (typeof fn !== 'function') return;
    if (!this._listeners.has(type)) this._listeners.set(type, []);
    const arr = this._listeners.get(type);
    if (!arr.includes(fn)) arr.push(fn);
  }

  removeEventListener(type, fn) {
    const arr = this._listeners.get(type);
    if (!arr) return;
    const i = arr.indexOf(fn);
    if (i >= 0) arr.splice(i, 1);
  }

  dispatchEvent(ev) {
    const type = typeof ev === 'string' ? ev : ev && ev.type;
    if (type) this._emit(type, ev || {});
    return true;
  }

  _emit(type, detail) {
    const arr = this._listeners.get(type);
    if (!arr || !arr.length) return;
    const ev = Object.assign({ type, target: this, currentTarget: this }, detail || {});
    for (const fn of arr.slice()) {
      try { fn(ev); } catch (e) { console.warn('[NativeAudioElement] listener error', type, e); }
    }
  }

  // ---------- internal ----------

  _setPendingPayload(payload) { this._pending = payload; }

  _load(payload) {
    try {
      const b = this._b();
      if (!b || !b.hybridPlay) throw new Error('Hybrid bridge tidak tersedia');
      const q = Array.isArray(payload.queue) ? payload.queue : [];
      const idx = Math.max(0, Math.min(Math.max(0, q.length - 1), Number(payload.index) || 0));
      this._nativeIndex = idx;
      this._nativeId = q[idx] && q[idx].id ? q[idx].id : '';
      this._loaded = true;
      this._src = 'hybrid://queue';
      this._error = null;
      this._state.playing = !!payload.play;
      this._state.ended = false;
      this._state.error = null;
      this._state.positionMs = Math.max(0, Number(payload.positionMs) || 0);
      this._state.durationMs = q[idx] && q[idx].durationMs ? q[idx].durationMs : 0;
      this._state.index = idx;
      this._state.track = q[idx] || null;
      this._lastEventAt = performance.now();
      this._emit('loadedmetadata');
      if (this._state.playing) { this._emit('play'); this._emit('playing'); }
      this._playSeq++;
      const out = Object.assign({}, payload, { seq: this._playSeq });
      b.hybridPlay(JSON.stringify(out));
    } catch (e) {
      this._fail(e && e.message ? e.message : String(e));
    }
  }

  _adoptNativeState(s) {
    if (!s) return;
    this._state = Object.assign({}, this._state, {
      ready: !!s.ready, playing: !!s.playing, positionMs: Number(s.positionMs) || 0,
      durationMs: Number(s.durationMs) || 0, bufferedMs: Number(s.bufferedMs) || 0,
      index: typeof s.index === 'number' ? s.index : -1, ended: !!s.ended,
      buffering: !!s.buffering, error: s.error || null, track: s.track || null,
      // Field codec/bitrate (sebelumnya terbuang saat hydrate → badge basi setelah WebView recreate)
      codec: s.codec || this._state.codec || null,
      streamCodec: s.streamCodec || this._state.streamCodec || null,
      bitrateKbps: typeof s.bitrateKbps === 'number' ? s.bitrateKbps : this._state.bitrateKbps,
      itag: typeof s.itag === 'number' ? s.itag : this._state.itag,
      cacheHit: typeof s.cacheHit === 'boolean' ? s.cacheHit : this._state.cacheHit,
      offload: typeof s.offload === 'boolean' ? s.offload : this._state.offload,
      lufs: typeof s.lufs === 'number' ? s.lufs : this._state.lufs
    });
    if (this._state.codec || this._state.streamCodec) {
      const status = {
        codec: this._state.codec, streamCodec: this._state.streamCodec,
        bitrateKbps: this._state.bitrateKbps, itag: this._state.itag,
        cacheHit: this._state.cacheHit, offload: this._state.offload, lufs: this._state.lufs
      };
      try { window.__rushtuneAudioStatus = status; } catch (_) {}
      try { window.dispatchEvent(new CustomEvent('rushtune:audiostatus', { detail: status })); } catch (_) {}
    }
    this._nativeIndex = this._state.index;
    this._nativeId = (s.track && s.track.id) ? s.track.id : '';
    this._loaded = true;
    this._src = 'hybrid://queue';
    this._lastEventAt = performance.now();
  }

  /**
   * Dipanggil dari MainActivity.dispatchHybridEvent(json) setiap 250ms dan
   * setiap kali status ExoPlayer berubah.
   */
  _nativeEvent(raw) {
    let s;
    try { s = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (_) { return; }
    if (!s) return;
    if (typeof s.seq === 'number' && s.seq < this._playSeq) return;
    const prev = this._state;
    const prevPlaying = !!prev.playing;
    const wasEnded = !!prev.ended;
    const now = performance.now();
    this._state = {
      ready: !!s.ready,
      playing: !!s.playing,
      positionMs: Number(s.positionMs) || 0,
      durationMs: Number(s.durationMs) || prev.durationMs || 0,
      bufferedMs: Number(s.bufferedMs) || 0,
      index: typeof s.index === 'number' ? s.index : prev.index,
      ended: !!s.ended,
      buffering: !!s.buffering,
      error: s.error || null,
      track: s.track || prev.track,
      volume: typeof s.volume === 'number' ? s.volume : prev.volume,
      speed: typeof s.speed === 'number' ? s.speed : prev.speed,
      codec: s.codec || prev.codec || null,
      streamCodec: s.streamCodec || prev.streamCodec || null,
      bitrateKbps: typeof s.bitrateKbps === 'number' ? s.bitrateKbps : prev.bitrateKbps,
      itag: typeof s.itag === 'number' ? s.itag : prev.itag,
      cacheHit: typeof s.cacheHit === 'boolean' ? s.cacheHit : prev.cacheHit,
      offload: typeof s.offload === 'boolean' ? s.offload : prev.offload,
      lufs: typeof s.lufs === 'number' ? s.lufs : prev.lufs
    };
    this._lastEventAt = now;
    if (s.codec || s.streamCodec) {
      const status = {
        codec: this._state.codec,
        streamCodec: this._state.streamCodec,
        bitrateKbps: this._state.bitrateKbps,
        itag: this._state.itag,
        cacheHit: this._state.cacheHit,
        offload: this._state.offload,
        lufs: this._state.lufs
      };
      try { window.__rushtuneAudioStatus = status; } catch (_) {}
      try { window.dispatchEvent(new CustomEvent('rushtune:audiostatus', { detail: status })); } catch (_) {}
    }
    if (s.ready && !this._loaded) { this._loaded = true; this._src = 'hybrid://queue'; }

    if (s.error) { this._fail(s.error); return; }

    // Track berganti dari sisi native (auto-advance ExoPlayer / headset / notifikasi / layar kunci)
    if (s.track && (s.index !== this._nativeIndex || (s.track.id && s.track.id !== this._nativeId))) {
      this._nativeIndex = s.index;
      this._nativeId = s.track.id || '';
      this._loaded = true;
      this._src = 'hybrid://queue';
      this._emit('loadedmetadata');
      this._emit('durationchange');
      if (this._owner && typeof this._owner._onNativeTrackChanged === 'function') {
        try { this._owner._onNativeTrackChanged(s.index, s.track); } catch (e) { console.warn(e); }
      }
    }

    if (s.playing && !prevPlaying) { this._emit('play'); this._emit('playing'); }
    else if (!s.playing && prevPlaying) { this._emit('pause'); }
    if (s.ended && !wasEnded && !s.playing) { this._emit('ended'); }
    this._emit('timeupdate');
  }

  _fail(message) {
    this._error = { code: 4, message: message || 'Pemutaran gagal' };
    this._state.playing = false;
    this._state.error = this._error.message;
    this._emit('error', { message: this._error.message });
  }
}
