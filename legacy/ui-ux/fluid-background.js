/**
 * Dynamic Fluid Mesh Gradient & Artwork Atmosphere Background
 * Renders smooth animated liquid color blobs driven by album artwork palette,
 * full blurred cover art, or OLED pure black.
 */
export class FluidBackground {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas.getContext('2d');
    this.mode = localStorage.getItem('aster_bg_mode') || 'dynamic-glow'; // 'dynamic-glow' | 'artwork-blur' | 'oled' | 'aurora' | 'sunset'
    this.blurAmount = parseInt(localStorage.getItem('aster_bg_blur') || '85');
    this.brightness = parseFloat(localStorage.getItem('aster_bg_brightness') || '0.75');

    this.defaultPalette = [
      { r: 42, g: 26, b: 78 },
      { r: 99, g: 102, b: 241 },
      { r: 236, g: 72, b: 153 },
      { r: 20, g: 184, b: 166 }
    ];
    this.colors = [...this.defaultPalette];
    this.currentImage = null;
    this.blobs = [];
    this.time = 0;

    this.isMobileOrAndroid = typeof navigator !== 'undefined' && (/android|mobile/i.test(navigator.userAgent) || window.innerWidth <= 768);
    this._rafId = null;
    this._timerId = null;
    this._resizeQueued = false;
    this._lastFrameTime = 0;

    // Jangan ukur viewport secara sinkron saat modul dievaluasi: membaca
    // innerWidth di tengah parsing memaksa layout seluruh DOM lebih awal.
    this.width = 0;
    this.height = 0;
    this.scheduleResize();
    // Resize di-debounce ke satu rAF + passive; rotasi / address bar HP bisa
    // memicu puluhan event resize berturut-turut.
    window.addEventListener('resize', () => this.scheduleResize(), { passive: true });
    document.addEventListener('visibilitychange', () => this.syncAnimationState());
    const overlayEl = document.getElementById('lyricsOverlay');
    if (overlayEl && typeof MutationObserver !== 'undefined') {
      let __rtFbBusy = false;
      const obs = new MutationObserver(() => {
        if (__rtFbBusy) return;
        __rtFbBusy = true;
        try { this.syncAnimationState(); } finally { Promise.resolve().then(() => { __rtFbBusy = false; }); }
      });
      obs.observe(overlayEl, { attributes: true, attributeFilter: ['class'] });
    }
    this.initBlobs();
    this.applyCanvasBlur();
    this.syncAnimationState();
  }

  // Mode hemat / kurangi animasi: latar disederhanakan agar ringan di HP.
  isPerfLite() {
    try {
      const cl = document.documentElement.classList;
      return cl.contains('perf-lite') || cl.contains('reduce-motion');
    } catch (_) { return false; }
  }

  shouldAnimate() {
    if (document.hidden || this.isMobileOrAndroid || this.isPerfLite()) return false;
    const overlayEl = document.getElementById('lyricsOverlay');
    return !overlayEl || overlayEl.classList.contains('open');
  }

  syncAnimationState() {
    if (this.shouldAnimate()) {
      if (!this._rafId && !this._timerId) {
        this._lastFrameTime = 0;
        this._rafId = requestAnimationFrame((ts) => this.animate(ts));
      }
    } else {
      if (this._rafId) {
        cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }
      if (this._timerId) {
        clearTimeout(this._timerId);
        this._timerId = null;
      }
    }
  }

  // Jadwalkan frame berikutnya. Mode hemat tidur dulu (setTimeout) baru
  // bangun di vsync berikutnya, jadi tidak ada 60 callback rAF kosong per detik.
  _scheduleNext(perf) {
    if (perf) {
      this._timerId = setTimeout(() => {
        this._timerId = null;
        if (!this.shouldAnimate()) return;
        this._rafId = requestAnimationFrame((ts) => this.animate(ts));
      }, 130);
    } else {
      this._rafId = requestAnimationFrame((ts) => this.animate(ts));
    }
  }

  // Minta resize sekali di frame berikutnya (digabung bila dipanggil berulang).
  scheduleResize() {
    if (this._resizeQueued) return;
    this._resizeQueued = true;
    requestAnimationFrame(() => {
      this._resizeQueued = false;
      this.resize();
    });
  }

  resize() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    this.isMobileOrAndroid = typeof navigator !== 'undefined' && (/android|mobile/i.test(navigator.userAgent) || vw <= 768);
    if (this.isMobileOrAndroid || this.isPerfLite()) {
      if (this.canvas) {
        this.canvas.width = 1;
        this.canvas.height = 1;
        this.canvas.style.display = 'none';
      }
      this.width = 1;
      this.height = 1;
      this.syncAnimationState();
      return;
    }
    if (this.canvas && this.canvas.style.display === 'none') {
      this.canvas.style.display = '';
    }
    // Downscale internal canvas buffer dramatically: blurred mesh gradients look identical at 1/4 resolution and save ~92% GPU/RAM!
    const perf = this.isPerfLite();
    const scale = perf ? 0.12 : (this.isMobileOrAndroid ? 0.22 : 0.35);
    const minW = perf ? 72 : 120, maxW = perf ? 220 : 360;
    const minH = perf ? 96 : 160, maxH = perf ? 280 : 480;
    const w = Math.max(minW, Math.min(maxW, Math.floor(vw * scale)));
    const h = Math.max(minH, Math.min(maxH, Math.floor(vh * scale)));
    // Ukuran sama (mis. applyUiTheme dipanggil berulang): jangan menulis ulang
    // canvas.width/height yang memaksa alokasi ulang buffer & redraw.
    if (this.width === w && this.height === h && this.canvas.width === w && this.canvas.height === h) return;
    this.width = this.canvas.width = w;
    this.height = this.canvas.height = h;
    // Mode statis (oled/artwork-blur) di mode hemat perlu digambar ulang sekali setelah resize.
    if (this.blobs && this.blobs.length && !document.hidden) {
      if (!this._rafId && !this._timerId) this.syncAnimationState();
    }
  }

  initBlobs() {
    this.blobs = [
      { x: 0.22, y: 0.28, r: 0.52, speed: 0.0007, phase: 0, colorIdx: 0 },
      { x: 0.78, y: 0.32, r: 0.58, speed: 0.0006, phase: 1.8, colorIdx: 1 },
      { x: 0.32, y: 0.78, r: 0.50, speed: 0.0005, phase: 3.6, colorIdx: 2 },
      { x: 0.82, y: 0.82, r: 0.44, speed: 0.0008, phase: 5.2, colorIdx: 3 }
    ];
  }

  setMode(mode) {
    this.mode = mode;
    localStorage.setItem('aster_bg_mode', mode);
    if (mode === 'aurora') {
      this.colors = [
        { r: 16, g: 185, b: 129 },
        { r: 59, g: 130, b: 246 },
        { r: 139, g: 92, b: 246 },
        { r: 6, g: 78, b: 59 }
      ];
    } else if (mode === 'sunset') {
      this.colors = [
        { r: 249, g: 115, b: 22 },
        { r: 236, g: 72, b: 153 },
        { r: 168, g: 85, b: 247 },
        { r: 67, g: 20, b: 7 }
      ];
    } else if (mode === 'dynamic-glow' && this.currentImage) {
      this.updateFromImage(this.currentImage);
    }
  }

  setBlur(px) {
    this.blurAmount = px;
    localStorage.setItem('aster_bg_blur', px);
    this.applyCanvasBlur();
  }

  setBrightness(val) {
    this.brightness = Math.max(0.1, Math.min(1.0, val));
    localStorage.setItem('aster_bg_brightness', this.brightness);
  }

  applyCanvasBlur() {
    if (this.canvas) {
      if (this.mode === 'oled' || this.isPerfLite()) {
        // Mode hemat: tanpa filter blur CSS (mahal di GPU HP). Kanvas sudah
        // beresolusi sangat kecil sehingga gradien tetap tampak lembut.
        this.canvas.style.filter = 'none';
      } else if (this.isMobileOrAndroid) {
        const mobileBlur = Math.min(this.blurAmount, 32);
        this.canvas.style.filter = `blur(${mobileBlur}px) saturate(145%)`;
      } else {
        this.canvas.style.filter = `blur(${this.blurAmount}px) saturate(180%)`;
      }
    }
  }

  /**
   * Extracts harmonious dominant colors from music cover image
   */
  updateFromImage(imgElement) {
    if (!imgElement) return;
    this.currentImage = imgElement;

    if (this.mode === 'oled' || this.mode === 'aurora' || this.mode === 'sunset') {
      return;
    }

    const tryExtract = () => {
      try {
        const tempCanvas = document.createElement('canvas');
        const tempCtx = tempCanvas.getContext('2d', { willReadFrequently: true });
        tempCanvas.width = 32;
        tempCanvas.height = 32;
        tempCtx.drawImage(imgElement, 0, 0, 32, 32);
        const data = tempCtx.getImageData(0, 0, 32, 32).data;

        const samples = [];
        for (let i = 0; i < data.length; i += 64) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          // Filter out extreme pure whites or pure blacks
          const brightness = (r * 299 + g * 587 + b * 114) / 1000;
          if (brightness > 25 && brightness < 235) {
            samples.push({ r, g, b });
          }
        }

        if (samples.length >= 4) {
          // Select 4 distinct vibrant colors from quadrant areas
          const step = Math.floor(samples.length / 4);
          this.colors = [
            samples[0],
            samples[step % samples.length],
            samples[(step * 2) % samples.length],
            samples[(step * 3) % samples.length]
          ];
        } else if (samples.length > 0) {
          this.colors = [
            samples[0],
            { r: Math.min(255, samples[0].r + 40), g: Math.max(0, samples[0].g - 30), b: samples[0].b },
            { r: Math.max(0, samples[0].r - 20), g: Math.min(255, samples[0].g + 50), b: samples[0].b },
            { r: samples[0].b, g: samples[0].r, b: samples[0].g }
          ];
        }
      } catch {
        // Fallback: derive harmonious colors using hash of src
        const src = imgElement.src || '';
        let hash = 0;
        for (let i = 0; i < src.length; i++) hash = (hash << 5) - hash + src.charCodeAt(i);
        const hue1 = Math.abs(hash) % 360;
        const hue2 = (hue1 + 60) % 360;
        const hue3 = (hue1 + 180) % 360;
        const hue4 = (hue1 + 240) % 360;

        const hslToRgb = (h, s, l) => {
          s /= 100; l /= 100;
          const k = n => (n + h / 30) % 12;
          const a = s * Math.min(l, 1 - l);
          const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
          return { r: Math.round(255 * f(0)), g: Math.round(255 * f(8)), b: Math.round(255 * f(4)) };
        };

        this.colors = [
          hslToRgb(hue1, 75, 45),
          hslToRgb(hue2, 85, 55),
          hslToRgb(hue3, 70, 40),
          hslToRgb(hue4, 80, 50)
        ];
      }
    };

    if (imgElement.complete && imgElement.naturalWidth > 0) {
      tryExtract();
    } else {
      imgElement.addEventListener('load', tryExtract, { once: true });
    }
  }

  animate(ts = 0) {
    this._rafId = null;
    if (!this.shouldAnimate()) return;
    // Frame pertama bisa tiba sebelum rAF resize: ukur dulu agar buffer tidak nol.
    if (!this.width || !this.height) this.resize();

    const perf = this.isPerfLite();
    // Mode hemat: ~7fps dan berhenti total untuk mode statis (oled/artwork-blur).
    const minInterval = perf ? 130 : (this.isMobileOrAndroid ? 55 : 33);
    if (this._lastFrameTime && (ts - this._lastFrameTime) < minInterval) {
      // Terlalu cepat (mis. dipicu resize): jadwalkan ulang tanpa menggambar.
      this._scheduleNext(perf);
      return;
    }
    this._lastFrameTime = ts;
    this.time += perf ? 4 : (this.isMobileOrAndroid ? 2.5 : 1.5);

    if (this.mode === 'oled') {
      this.ctx.fillStyle = '#07080c';
      this.ctx.fillRect(0, 0, this.width, this.height);
      if (!perf) this._scheduleNext(false);
      return;
    }

    if (this.mode === 'artwork-blur' && this.currentImage && this.currentImage.complete && this.currentImage.naturalWidth > 0) {
      this.ctx.fillStyle = '#08090f';
      this.ctx.fillRect(0, 0, this.width, this.height);
      this.ctx.globalAlpha = this.brightness;
      // Draw cover stretched to cover full canvas
      this.ctx.drawImage(this.currentImage, 0, 0, this.width, this.height);
      this.ctx.globalAlpha = 1.0;
      if (!perf) this._scheduleNext(false);
      return;
    }

    // Default dynamic-glow / aurora / sunset mesh liquid blobs
    this.ctx.fillStyle = '#0a0a0f';
    this.ctx.fillRect(0, 0, this.width, this.height);

    for (const blob of this.blobs) {
      const c = this.colors[blob.colorIdx % this.colors.length] || this.defaultPalette[0];
      const offsetX = Math.sin(this.time * blob.speed + blob.phase) * 0.16;
      const offsetY = Math.cos(this.time * blob.speed * 1.2 + blob.phase) * 0.16;

      const cx = (blob.x + offsetX) * this.width;
      const cy = (blob.y + offsetY) * this.height;
      const radius = blob.r * Math.max(this.width, this.height);

      const grad = this.ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      const alphaHigh = Math.min(0.95, 0.85 * this.brightness);
      const alphaLow = Math.min(0.5, 0.35 * this.brightness);

      grad.addColorStop(0, `rgba(${c.r}, ${c.g}, ${c.b}, ${alphaHigh})`);
      grad.addColorStop(0.55, `rgba(${c.r}, ${c.g}, ${c.b}, ${alphaLow})`);
      grad.addColorStop(1, 'rgba(10, 10, 15, 0)');

      this.ctx.fillStyle = grad;
      this.ctx.beginPath();
      this.ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      this.ctx.fill();
    }

    this._scheduleNext(perf);
  }
}
