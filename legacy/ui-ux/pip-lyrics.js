// =========================================================================
// Rushtify Picture-in-Picture (PiP) Lyrics Engine
// - Document Picture-in-Picture (Chromium 116+) with Real-Time Word-by-Word Karaoke Animation
// - HTML5 Canvas Capture Stream Video PiP (Universal Firefox/Safari/Android) with Dynamic Karaoke Sweep
// - Floating In-App Glassmorphic Lyrics Pill Fallback with Syllable Fill
// =========================================================================

export class PipLyricsManager {
  constructor(options = {}) {
    this.lyricsEngine = options.lyricsEngine || null;
    this.player = options.player || null;
    this.pipWindow = null;
    this.videoEl = null;
    this.canvasEl = null;
    this.canvasCtx = null;
    this.canvasStream = null;
    this.isActive = false;
    this.mode = null; // 'document' | 'video' | 'inapp'
    this.animFrameId = null;
    this.inAppEl = null;
    this.onStateChange = options.onStateChange || null;

    this.lastDocLineIndex = -1;
    this.lastInAppLineIndex = -1;
    this.vizPhase = 0;

    this.initVideoCanvas();
  }

  initVideoCanvas() {
    this.canvasEl = document.createElement('canvas');
    this.canvasEl.width = 640;
    this.canvasEl.height = 360;
    this.canvasCtx = this.canvasEl.getContext('2d');

    this.videoEl = document.createElement('video');
    this.videoEl.muted = true;
    this.videoEl.playsInline = true;
    this.videoEl.style.position = 'fixed';
    this.videoEl.style.top = '-9999px';
    this.videoEl.style.left = '-9999px';
    this.videoEl.style.width = '10px';
    this.videoEl.style.height = '10px';
    this.videoEl.style.opacity = '0';
    this.videoEl.style.pointerEvents = 'none';
    document.body.appendChild(this.videoEl);

    this.videoEl.addEventListener('leavepictureinpicture', () => {
      if (this.mode === 'video') {
        this.close();
      }
    });
  }

  async toggle() {
    if (this.isActive) {
      await this.close();
      return false;
    } else {
      const opened = await this.open();
      return opened;
    }
  }

  async open() {
    // 1. Prioritize Document Picture-in-Picture (Interactive window with HTML DOM)
    if ('documentPictureInPicture' in window && typeof window.documentPictureInPicture.requestWindow === 'function') {
      try {
        await this.openDocumentPip();
        this.isActive = true;
        this.mode = 'document';
        this.notifyState();
        return true;
      } catch (err) {
        console.warn('[PipLyrics] Document PiP failed, trying Video PiP:', err);
      }
    }

    // 2. Fallback to HTML5 Canvas-to-Video PiP (Universal cross-browser support)
    if (document.pictureInPictureEnabled && this.videoEl && typeof this.videoEl.requestPictureInPicture === 'function') {
      try {
        await this.openVideoPip();
        this.isActive = true;
        this.mode = 'video';
        this.notifyState();
        return true;
      } catch (err) {
        console.warn('[PipLyrics] Video PiP failed, falling back to In-App Floating Pill:', err);
      }
    }

    // 3. Fallback to In-App Floating Mini Lyrics Card
    this.openInAppFloatingLyrics();
    this.isActive = true;
    this.mode = 'inapp';
    this.notifyState();
    return true;
  }

  async close() {
    this.isActive = false;
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }

    if (this.pipWindow) {
      try { this.pipWindow.close(); } catch(e) {}
      this.pipWindow = null;
    }

    if (document.pictureInPictureElement === this.videoEl) {
      try { await document.exitPictureInPicture(); } catch(e) {}
    }

    if (this.inAppEl) {
      this.inAppEl.remove();
      this.inAppEl = null;
    }

    this.mode = null;
    this.lastDocLineIndex = -1;
    this.lastInAppLineIndex = -1;
    this.notifyState();
  }

  notifyState() {
    if (typeof this.onStateChange === 'function') {
      this.onStateChange(this.isActive, this.mode);
    }
  }

  // -------------------------------------------------------------
  // 1. Document Picture-in-Picture (Interactive HTML DOM + Live Animations)
  // -------------------------------------------------------------
  async openDocumentPip() {
    this.pipWindow = await window.documentPictureInPicture.requestWindow({
      width: 480,
      height: 270
    });

    const doc = this.pipWindow.document;
    doc.title = 'Rushtify • Lirik Melayang';

    const style = doc.createElement('style');
    style.textContent = `
      * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
      body {
        background: radial-gradient(circle at 50% 25%, #161e32 0%, #080b14 100%);
        color: #f8fafc;
        padding: 12px 16px;
        height: 100vh;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        overflow: hidden;
        user-select: none;
      }
      .pip-header {
        display: flex;
        align-items: center;
        gap: 10px;
        padding-bottom: 8px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      }
      .pip-cover {
        width: 36px;
        height: 36px;
        border-radius: 8px;
        object-fit: cover;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.5);
      }
      .pip-meta {
        flex: 1;
        min-width: 0;
      }
      .pip-title {
        font-size: 13px;
        font-weight: 700;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        color: #fff;
      }
      .pip-artist {
        font-size: 11px;
        color: #94a3b8;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .pip-eq-badge {
        display: flex;
        align-items: flex-end;
        gap: 2.5px;
        height: 14px;
      }
      .pip-eq-bar {
        width: 3px;
        background: #55f293;
        border-radius: 2px;
        height: 4px;
        transition: height 0.08s ease;
      }

      .pip-lyrics-body {
        flex: 1;
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        padding: 6px 0;
        text-align: center;
        overflow: hidden;
        position: relative;
      }
      .pip-active-line {
        font-size: 20px;
        font-weight: 800;
        line-height: 1.45;
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        align-items: center;
        gap: 2px 5px;
        transition: transform 0.28s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.28s ease;
        max-width: 100%;
      }
      .pip-active-line.line-enter {
        transform: translateY(12px) scale(0.96);
        opacity: 0.25;
      }
      .pip-word {
        display: inline-block;
        font-size: 20px;
        font-weight: 800;
        transition: transform 0.1s ease, text-shadow 0.1s ease;
        background: rgba(255, 255, 255, 0.42);
        -webkit-background-clip: text;
        -webkit-text-fill-color: transparent;
        transform-origin: center bottom;
      }
      .pip-word.word-sung {
        background: #fde047;
        -webkit-background-clip: text;
        -webkit-text-fill-color: transparent;
        text-shadow: 0 0 10px rgba(253, 224, 71, 0.45);
        transform: scale(1.0);
      }
      .pip-word.word-singing {
        transform: scale(1.09) translateY(-2px);
        text-shadow: 0 0 16px rgba(253, 224, 71, 0.9), 0 0 28px rgba(255, 255, 255, 0.6);
      }
      .pip-sub-line {
        font-size: 12px;
        color: #38bdf8;
        margin-top: 5px;
        font-weight: 600;
        letter-spacing: 0.2px;
        transition: opacity 0.2s ease;
      }
      .pip-next-line {
        font-size: 12px;
        color: rgba(255, 255, 255, 0.35);
        margin-top: 5px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 90%;
        transition: opacity 0.2s ease;
      }

      .pip-controls {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-top: 6px;
        border-top: 1px solid rgba(255, 255, 255, 0.08);
      }
      .pip-progress-rail {
        flex: 1;
        height: 4px;
        background: rgba(255, 255, 255, 0.15);
        border-radius: 99px;
        margin-right: 12px;
        overflow: hidden;
      }
      .pip-progress-fill {
        height: 100%;
        background: linear-gradient(90deg, #55f293, #fde047);
        width: 0%;
        transition: width 0.15s linear;
      }
      .pip-btns {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .pip-btn {
        background: rgba(255, 255, 255, 0.08);
        border: none;
        color: #fff;
        width: 28px;
        height: 28px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: background 0.15s, transform 0.1s;
      }
      .pip-btn:hover {
        background: rgba(255, 255, 255, 0.2);
        transform: scale(1.08);
      }
      .pip-btn.play-btn {
        background: #55f293;
        color: #000;
        width: 32px;
        height: 32px;
        font-weight: bold;
      }
    `;
    doc.head.appendChild(style);

    doc.body.innerHTML = `
      <div class="pip-header">
        <img class="pip-cover" id="pipCover" src="/icon-512.png" alt="">
        <div class="pip-meta">
          <div class="pip-title" id="pipTitle">Rushtify</div>
          <div class="pip-artist" id="pipArtist">Memutar Musik</div>
        </div>
        <div class="pip-eq-badge">
          <span class="pip-eq-bar" id="pipBar1"></span>
          <span class="pip-eq-bar" id="pipBar2"></span>
          <span class="pip-eq-bar" id="pipBar3"></span>
          <span class="pip-eq-bar" id="pipBar4"></span>
        </div>
      </div>
      <div class="pip-lyrics-body">
        <div class="pip-active-line" id="pipActiveLine">Menunggu lirik...</div>
        <div class="pip-sub-line" id="pipSubLine"></div>
        <div class="pip-next-line" id="pipNextLine"></div>
      </div>
      <div class="pip-controls">
        <div class="pip-progress-rail">
          <div class="pip-progress-fill" id="pipProgress"></div>
        </div>
        <div class="pip-btns">
          <button class="pip-btn" id="pipBtnPrev" title="Sebelumnya">⏮</button>
          <button class="pip-btn play-btn" id="pipBtnPlay" title="Putar/Jeda">▶</button>
          <button class="pip-btn" id="pipBtnNext" title="Selanjutnya">⏭</button>
        </div>
      </div>
    `;

    // Transport controls wiring inside PiP
    doc.getElementById('pipBtnPrev')?.addEventListener('click', () => {
      if (this.player && typeof this.player.prevTrack === 'function') this.player.prevTrack();
      else if (this.player && typeof this.player.prev === 'function') this.player.prev();
    });
    doc.getElementById('pipBtnPlay')?.addEventListener('click', () => {
      if (this.player && typeof this.player.togglePlay === 'function') this.player.togglePlay();
    });
    doc.getElementById('pipBtnNext')?.addEventListener('click', () => {
      if (this.player && typeof this.player.nextTrack === 'function') this.player.nextTrack();
      else if (this.player && typeof this.player.next === 'function') this.player.next();
    });

    this.pipWindow.addEventListener('pagehide', () => {
      this.close();
    });

    // Start live updates with animation
    this.updateDocumentPip();
    const updateLoop = () => {
      if (!this.isActive || this.mode !== 'document') return;
      this.updateDocumentPip();
      this.animFrameId = requestAnimationFrame(updateLoop);
    };
    this.animFrameId = requestAnimationFrame(updateLoop);
  }

  updateDocumentPip() {
    if (!this.pipWindow || !this.pipWindow.document) return;
    const doc = this.pipWindow.document;

    const track = this.player?.currentTrack;
    if (track) {
      const titleEl = doc.getElementById('pipTitle');
      const artistEl = doc.getElementById('pipArtist');
      const coverEl = doc.getElementById('pipCover');
      if (titleEl && titleEl.textContent !== track.title) titleEl.textContent = track.title;
      if (artistEl && artistEl.textContent !== track.artist) artistEl.textContent = track.artist || '';
      if (coverEl && coverEl.src !== track.thumbnail && track.thumbnail) coverEl.src = track.thumbnail;
    }

    const curTime = (this.player && this.player.audio) ? this.player.audio.currentTime : 0;
    const duration = (this.player && this.player.audio) ? (this.player.audio.duration || 1) : 1;
    const isPaused = (this.player && this.player.audio) ? this.player.audio.paused : true;

    // Progress
    const progEl = doc.getElementById('pipProgress');
    if (progEl) {
      const pct = Math.min(100, Math.max(0, (curTime / duration) * 100));
      progEl.style.width = `${pct}%`;
    }

    // Play/Pause icon
    const playBtn = doc.getElementById('pipBtnPlay');
    if (playBtn) {
      playBtn.textContent = isPaused ? '▶' : '❚❚';
    }

    // Equalizer bars in header
    this.vizPhase += 0.15;
    for (let b = 1; b <= 4; b++) {
      const barEl = doc.getElementById(`pipBar${b}`);
      if (barEl) {
        const h = isPaused ? 3 : Math.round(4 + Math.abs(Math.sin(this.vizPhase + b * 0.9)) * 10);
        barEl.style.height = `${h}px`;
      }
    }

    // Lyrics lines
    const lineInfo = this.lyricsEngine ? this.lyricsEngine.getCurrentLineInfo(curTime) : null;
    const activeLineEl = doc.getElementById('pipActiveLine');
    const subLineEl = doc.getElementById('pipSubLine');
    const nextLineEl = doc.getElementById('pipNextLine');

    if (activeLineEl && lineInfo) {
      const timeMs = lineInfo.timeMs || (curTime * 1000);

      // Re-populate words if line changed (Line entry animation)
      if (lineInfo.index !== this.lastDocLineIndex) {
        this.lastDocLineIndex = lineInfo.index;
        activeLineEl.innerHTML = '';
        activeLineEl.classList.add('line-enter');
        requestAnimationFrame(() => activeLineEl.classList.remove('line-enter'));

        if (lineInfo.words && lineInfo.words.length > 0) {
          lineInfo.words.forEach(w => {
            if (w.isSpace) {
              const sp = doc.createElement('span');
              sp.innerHTML = '&nbsp;';
              activeLineEl.appendChild(sp);
            } else {
              const span = doc.createElement('span');
              span.className = 'pip-word';
              span.dataset.start = w.start;
              span.dataset.end = w.end;
              span.textContent = w.word;
              activeLineEl.appendChild(span);
            }
          });
        } else {
          activeLineEl.textContent = lineInfo.activeText || '(Musik Instrumen)';
        }

        if (subLineEl) {
          subLineEl.textContent = lineInfo.translation || lineInfo.roman || '';
          subLineEl.style.display = (lineInfo.translation || lineInfo.roman) ? 'block' : 'none';
        }
        if (nextLineEl) {
          nextLineEl.textContent = lineInfo.nextText ? `Selanjutnya: ${lineInfo.nextText}` : '';
        }
      }

      // 60 FPS Word-by-word Karaoke Gradient Sweep Animation
      const wordEls = activeLineEl.querySelectorAll('.pip-word');
      if (wordEls.length > 0) {
        wordEls.forEach(wEl => {
          const start = parseFloat(wEl.dataset.start);
          const end = parseFloat(wEl.dataset.end);
          if (isNaN(start) || isNaN(end)) return;

          if (timeMs >= end) {
            // Word fully sung
            wEl.className = 'pip-word word-sung';
            wEl.style.background = '#fde047';
            wEl.style.webkitBackgroundClip = 'text';
            wEl.style.webkitTextFillColor = 'transparent';
            wEl.style.transform = 'scale(1)';
          } else if (timeMs < start) {
            // Word upcoming
            wEl.className = 'pip-word';
            wEl.style.background = 'rgba(255, 255, 255, 0.42)';
            wEl.style.webkitBackgroundClip = 'text';
            wEl.style.webkitTextFillColor = 'transparent';
            wEl.style.transform = 'scale(1)';
          } else {
            // Word currently being sung: Smooth Real-Time Karaoke Gradient Sweep!
            wEl.className = 'pip-word word-singing';
            const dur = Math.max(1, end - start);
            const pct = Math.min(100, Math.max(0, ((timeMs - start) / dur) * 100));
            const p1 = Math.max(0, pct - 4);
            const p2 = Math.min(100, pct + 4);
            wEl.style.background = `linear-gradient(to right, #fde047 0%, #fde047 ${p1}%, #ffffff ${pct}%, rgba(255, 255, 255, 0.42) ${p2}%, rgba(255, 255, 255, 0.42) 100%)`;
            wEl.style.webkitBackgroundClip = 'text';
            wEl.style.webkitTextFillColor = 'transparent';
            wEl.style.transform = 'scale(1.09) translateY(-2px)';
          }
        });
      }
    }
  }

  // -------------------------------------------------------------
  // 2. HTML5 Canvas-to-Video Picture-in-Picture Fallback
  // -------------------------------------------------------------
  async openVideoPip() {
    this.canvasStream = this.canvasEl.captureStream(30);
    this.videoEl.srcObject = this.canvasStream;
    await this.videoEl.play();
    await this.videoEl.requestPictureInPicture();

    const drawLoop = () => {
      if (!this.isActive || this.mode !== 'video') return;
      this.drawCanvasFrame();
      this.animFrameId = requestAnimationFrame(drawLoop);
    };
    this.animFrameId = requestAnimationFrame(drawLoop);
  }

  drawCanvasFrame() {
    const ctx = this.canvasCtx;
    const w = this.canvasEl.width;
    const h = this.canvasEl.height;

    this.vizPhase += 0.08;

    // Background gradient with deep stage ambiance
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#090d16');
    grad.addColorStop(0.5, '#121727');
    grad.addColorStop(1, '#0c101c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Accent lighting radial glow
    const orb = ctx.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, 240);
    orb.addColorStop(0, 'rgba(85, 242, 147, 0.12)');
    orb.addColorStop(0.5, 'rgba(253, 224, 71, 0.06)');
    orb.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = orb;
    ctx.fillRect(0, 0, w, h);

    // Track Meta Header
    const track = this.player?.currentTrack;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText('RUSHTIFY • LIRIK MELAYANG', 24, 34);

    if (track) {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      const title = track.title || 'Judul Lagu';
      ctx.fillText(title.length > 30 ? title.slice(0, 30) + '...' : title, 24, 60);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      const artist = track.artist || 'Artis';
      ctx.fillText(artist.length > 36 ? artist.slice(0, 36) + '...' : artist, 24, 82);
    }

    // Audio Dancing Equalizer Waveform in Canvas
    const curTime = (this.player && this.player.audio) ? this.player.audio.currentTime : 0;
    const duration = (this.player && this.player.audio) ? (this.player.audio.duration || 1) : 1;
    const isPaused = (this.player && this.player.audio) ? this.player.audio.paused : true;

    ctx.save();
    const numBars = 20;
    const barW = 4;
    const gap = 3;
    const totalW = numBars * (barW + gap);
    const startBarX = w - 24 - totalW;
    for (let i = 0; i < numBars; i++) {
      const bh = isPaused ? 4 : Math.max(3, Math.round(4 + Math.sin(this.vizPhase + i * 0.4) * 14 + Math.cos(this.vizPhase * 0.7 + i * 0.3) * 8));
      ctx.fillStyle = i % 2 === 0 ? '#55f293' : '#fde047';
      ctx.fillRect(startBarX + i * (barW + gap), 72 - bh, barW, bh);
    }
    ctx.restore();

    // Active Lyrics with Word-level Karaoke Sweep Highlight
    const lineInfo = this.lyricsEngine ? this.lyricsEngine.getCurrentLineInfo(curTime) : null;
    ctx.textAlign = 'center';

    if (lineInfo && lineInfo.activeText) {
      const text = lineInfo.activeText;
      ctx.font = 'bold 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      const textWidth = ctx.measureText(text).width;
      const startX = (w - textWidth) / 2;
      const textY = 165;

      // 1. Draw unsung text (soft translucent white)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.shadowBlur = 0;
      ctx.fillText(text, w / 2, textY);

      // 2. Draw Karaoke Sweep Fill over active progress!
      const sweepProgress = Math.max(0, Math.min(1, lineInfo.progress || 0));
      const fillWidth = textWidth * sweepProgress;

      if (fillWidth > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(startX - 2, textY - 30, fillWidth + 2, 40);
        ctx.clip();

        // Luminous glowing sung text
        ctx.shadowColor = 'rgba(253, 224, 71, 0.85)';
        ctx.shadowBlur = 16;
        ctx.fillStyle = '#fde047';
        ctx.fillText(text, w / 2, textY);
        ctx.restore();

        // Glowing sweep head spark
        const sparkX = startX + fillWidth;
        if (sweepProgress > 0 && sweepProgress < 1) {
          ctx.beginPath();
          ctx.arc(sparkX, textY - 8, 3, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.shadowColor = 'rgba(255, 255, 255, 0.9)';
          ctx.shadowBlur = 8;
          ctx.fill();
        }
      }

      // Subtitle translation / Romaji
      if (lineInfo.translation || lineInfo.roman) {
        ctx.fillStyle = '#38bdf8';
        ctx.font = '15px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
        ctx.shadowBlur = 0;
        ctx.fillText(lineInfo.translation || lineInfo.roman, w / 2, 200);
      }

      // Next line
      if (lineInfo.nextText) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.font = '14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
        const next = `Selanjutnya: ${lineInfo.nextText}`;
        ctx.fillText(next.length > 42 ? next.slice(0, 42) + '...' : next, w / 2, 245);
      }
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText('(Menunggu Lirik / Musik Instrumen...)', w / 2, 175);
    }

    // Bottom Track Progress Bar
    const pct = Math.min(1, Math.max(0, curTime / duration));
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(24, h - 28, w - 48, 6);

    const barGrad = ctx.createLinearGradient(24, 0, w - 24, 0);
    barGrad.addColorStop(0, '#55f293');
    barGrad.addColorStop(1, '#fde047');
    ctx.fillStyle = barGrad;
    ctx.fillRect(24, h - 28, (w - 48) * pct, 6);
  }

  // -------------------------------------------------------------
  // 3. In-App Floating Mini Lyrics Card Fallback with Karaoke
  // -------------------------------------------------------------
  openInAppFloatingLyrics() {
    if (this.inAppEl) return;

    this.inAppEl = document.createElement('div');
    this.inAppEl.id = 'floatingLyricsPill';
    this.inAppEl.className = 'floating-lyrics-pill';
    this.inAppEl.innerHTML = `
      <div class="floating-pip-drag"></div>
      <div class="floating-pip-content">
        <div class="floating-pip-active" id="inAppActiveLine">Memuat lirik...</div>
        <div class="floating-pip-sub" id="inAppSubLine"></div>
      </div>
      <button class="floating-pip-close" id="btnCloseFloatingPip" title="Tutup">&times;</button>
    `;

    document.body.appendChild(this.inAppEl);

    // Close button
    this.inAppEl.querySelector('#btnCloseFloatingPip')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.close();
    });

    // Click pill to open full lyrics view
    this.inAppEl.addEventListener('click', () => {
      if (typeof window.toggleLyrics === 'function') {
        window.toggleLyrics(true);
      }
    });

    // Make Draggable
    this.makeDraggable(this.inAppEl);

    // Update loop
    const inAppLoop = () => {
      if (!this.isActive || this.mode !== 'inapp') return;
      const curTime = (this.player && this.player.audio) ? this.player.audio.currentTime : 0;
      const lineInfo = this.lyricsEngine ? this.lyricsEngine.getCurrentLineInfo(curTime) : null;
      const actEl = document.getElementById('inAppActiveLine');
      const subEl = document.getElementById('inAppSubLine');

      if (actEl && lineInfo) {
        const timeMs = lineInfo.timeMs || (curTime * 1000);

        if (lineInfo.index !== this.lastInAppLineIndex) {
          this.lastInAppLineIndex = lineInfo.index;
          actEl.innerHTML = '';

          if (lineInfo.words && lineInfo.words.length > 0) {
            lineInfo.words.forEach(w => {
              if (w.isSpace) {
                const sp = document.createElement('span');
                sp.innerHTML = '&nbsp;';
                actEl.appendChild(sp);
              } else {
                const span = document.createElement('span');
                span.className = 'floating-pip-word';
                span.dataset.start = w.start;
                span.dataset.end = w.end;
                span.textContent = w.word;
                actEl.appendChild(span);
              }
            });
          } else {
            actEl.textContent = lineInfo.activeText || '(Musik Instrumen)';
          }

          if (subEl) {
            subEl.textContent = lineInfo.translation || lineInfo.roman || '';
            subEl.style.display = (lineInfo.translation || lineInfo.roman) ? 'block' : 'none';
          }
        }

        // Live syllable fill in floating pill
        const wordEls = actEl.querySelectorAll('.floating-pip-word');
        if (wordEls.length > 0) {
          wordEls.forEach(wEl => {
            const start = parseFloat(wEl.dataset.start);
            const end = parseFloat(wEl.dataset.end);
            if (isNaN(start) || isNaN(end)) return;

            if (timeMs >= end) {
              wEl.className = 'floating-pip-word word-sung';
              wEl.style.background = '#fde047';
              wEl.style.webkitBackgroundClip = 'text';
              wEl.style.webkitTextFillColor = 'transparent';
              wEl.style.transform = 'scale(1)';
            } else if (timeMs < start) {
              wEl.className = 'floating-pip-word';
              wEl.style.background = 'rgba(255, 255, 255, 0.42)';
              wEl.style.webkitBackgroundClip = 'text';
              wEl.style.webkitTextFillColor = 'transparent';
              wEl.style.transform = 'scale(1)';
            } else {
              wEl.className = 'floating-pip-word word-singing';
              const dur = Math.max(1, end - start);
              const pct = Math.min(100, Math.max(0, ((timeMs - start) / dur) * 100));
              const p1 = Math.max(0, pct - 4);
              const p2 = Math.min(100, pct + 4);
              wEl.style.background = `linear-gradient(to right, #fde047 0%, #fde047 ${p1}%, #ffffff ${pct}%, rgba(255, 255, 255, 0.42) ${p2}%, rgba(255, 255, 255, 0.42) 100%)`;
              wEl.style.webkitBackgroundClip = 'text';
              wEl.style.webkitTextFillColor = 'transparent';
              wEl.style.transform = 'scale(1.08) translateY(-1px)';
            }
          });
        }
      }
      this.animFrameId = requestAnimationFrame(inAppLoop);
    };
    this.animFrameId = requestAnimationFrame(inAppLoop);
  }

  makeDraggable(el) {
    let isDragging = false;
    let startX = 0, startY = 0, initialX = 0, initialY = 0;

    const onMouseDown = (e) => {
      if (e.target.tagName === 'BUTTON') return;
      isDragging = true;
      startX = e.clientX || (e.touches && e.touches[0].clientX);
      startY = e.clientY || (e.touches && e.touches[0].clientY);
      const rect = el.getBoundingClientRect();
      initialX = rect.left;
      initialY = rect.top;
      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
      document.addEventListener('touchmove', onMouseMove, { passive: false });
      document.addEventListener('touchend', onMouseUp);
    };

    const onMouseMove = (e) => {
      if (!isDragging) return;
      const curX = e.clientX || (e.touches && e.touches[0].clientX);
      const curY = e.clientY || (e.touches && e.touches[0].clientY);
      const dx = curX - startX;
      const dy = curY - startY;
      el.style.left = `${Math.max(10, Math.min(window.innerWidth - el.offsetWidth - 10, initialX + dx))}px`;
      el.style.top = `${Math.max(10, Math.min(window.innerHeight - el.offsetHeight - 10, initialY + dy))}px`;
      el.style.right = 'auto';
      el.style.bottom = 'auto';
    };

    const onMouseUp = () => {
      isDragging = false;
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('touchmove', onMouseMove);
      document.removeEventListener('touchend', onMouseUp);
    };

    el.addEventListener('mousedown', onMouseDown);
    el.addEventListener('touchstart', onMouseDown, { passive: true });
  }
}
