// Tahap 4: Deteksi Musik 5 Detik (Dual Engine, lazy).
// - Mode "fingerprint": rekaman lingkungan 5 dtk → AudD (Shazam-like).
// - Mode "hum": dengungan/siulan/nada 5 dtk → AudD (hum-to-search).
// Token AudD dari pengaturan (default demo "test", terbatas). Riwayat tersimpan lokal.

const HISTORY_KEY = 'rushtune_recognition_history';
const TOKEN_KEY = 'rushtune_audd_token';

function loadHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch (_) { return []; }
}
function saveHistory(list) {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 30))); } catch (_) {}
}

function setStatus(text) {
  const el = document.getElementById('recognitionStatus');
  if (el) el.textContent = text;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    try {
      const fr = new FileReader();
      fr.onload = () => {
        const s = String(fr.result || '');
        const comma = s.indexOf(',');
        resolve(comma >= 0 ? s.slice(comma + 1) : s);
      };
      fr.onerror = () => reject(fr.error || new Error('Gagal membaca rekaman'));
      fr.readAsDataURL(blob);
    } catch (e) { reject(e); }
  });
}

// Bridge Android meminta izin runtime secara asinkron. Sebelumnya bila izin belum
// diberikan, fungsi langsung berhenti dan pengguna harus menekan tombol dua kali.
// Sekarang tunggu sebentar sampai dialog izin dijawab (maks ~20 dtk).
async function ensureMicPermission() {
  const bridge = window.AndroidApp;
  if (!bridge || typeof bridge.requestMicPermission !== 'function') return true;
  let granted = false;
  try { granted = !!bridge.requestMicPermission(); } catch (_) { return true; }
  if (granted) return true;
  setStatus('Menunggu izin mikrofon… ketuk "Izinkan" pada dialog yang muncul.');
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 500));
    try { if (bridge.requestMicPermission()) return true; } catch (_) { return true; }
  }
  return false;
}

function renderHistory() {
  const listEl = document.getElementById('recognitionHistoryList');
  if (!listEl) return;
  const items = loadHistory();
  listEl.innerHTML = '';
  if (!items.length) {
    listEl.textContent = 'Belum ada deteksi.';
    return;
  }
  items.forEach((h) => {
    const row = document.createElement('div');
    row.className = 'track-row';
    row.style.cursor = 'pointer';
    const meta = document.createElement('div');
    meta.className = 'track-meta-cell';
    const nm = document.createElement('div');
    nm.className = 'track-name-bold';
    nm.textContent = `${h.title || '-'} — ${h.artist || '-'}`;
    const sub = document.createElement('div');
    sub.className = 'track-artist-muted';
    const when = h.at ? new Date(h.at).toLocaleString('id-ID') : '';
    sub.textContent = `${h.mode === 'hum' ? 'Hum' : 'Fingerprint'} • ${when}`;
    meta.append(nm, sub);
    row.appendChild(meta);
    row.addEventListener('click', () => playRecognized(h.title, h.artist));
    listEl.appendChild(row);
  });
}

async function playRecognized(title, artist) {
  const player = window.player;
  if (!player || !title) return;
  try {
    const q = encodeURIComponent(`${title} ${artist || ''}`.trim());
    const res = await fetch(`/api/search?q=${q}&filter=songs`);
    const data = res.ok ? await res.json() : null;
    const items = data ? (Array.isArray(data) ? data : (data.tracks || data.results || [])) : [];
    const playable = items.filter(t => t && t.id);
    if (playable.length && typeof player.setQueue === 'function') {
      player.setQueue(playable, 0);
      if (typeof showToast === 'function') showToast(`Memutar "${playable[0].title}"`);
    } else if (typeof showToast === 'function') {
      showToast('Hasil deteksi tidak ditemukan di katalog RushTune');
    }
  } catch (_) {}
}

function renderResult(result, mode) {
  const box = document.getElementById('recognitionResult');
  if (!box) return;
  box.innerHTML = '';
  if (!result) {
    const msg = document.createElement('div');
    msg.style.marginBottom = '8px';
    msg.textContent = 'Tidak dikenali. Coba rekam lebih dekat ke sumber suara, atau gunakan Pencarian Suara / Lirik.';
    const voiceBtn = document.createElement('button');
    voiceBtn.type = 'button';
    voiceBtn.className = 'action-btn highlight';
    voiceBtn.textContent = 'Cari via Suara / Lirik';
    voiceBtn.addEventListener('click', () => {
      if (typeof window.switchView === 'function') window.switchView('search');
      const vb = document.getElementById('btnVoiceSearch');
      if (vb) setTimeout(() => vb.click(), 220);
    });
    box.append(msg, voiceBtn);
    return;
  }
  const title = result.title || '-';
  const artist = result.artist || '-';
  const card = document.createElement('div');
  card.className = 'track-row';
  const meta = document.createElement('div');
  meta.className = 'track-meta-cell';
  const nm = document.createElement('div');
  nm.className = 'track-name-bold';
  nm.textContent = title;
  const ar = document.createElement('div');
  ar.className = 'track-artist-muted';
  ar.textContent = artist + (result.album ? ` • ${result.album}` : '');
  meta.append(nm, ar);
  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.className = 'action-btn highlight';
  playBtn.textContent = 'Putar di RushTune';
  playBtn.addEventListener('click', () => playRecognized(title, artist));
  card.append(meta, playBtn);
  box.appendChild(card);
  const hist = loadHistory();
  hist.unshift({ at: Date.now(), mode, title, artist });
  saveHistory(hist);
  renderHistory();
}

let _recorder = null;
let _stream = null;
let _autoStopTimer = null;

function stopRecording(sendIt) {
  try { if (_autoStopTimer) { clearTimeout(_autoStopTimer); _autoStopTimer = null; } } catch (_) {}
  try { _recorder && _recorder.state !== 'inactive' && _recorder.stop(); } catch (_) {}
  if (!sendIt) {
    try { _stream && _stream.getTracks().forEach(t => t.stop()); } catch (_) {}
    _stream = null;
  }
}

async function recordAndRecognize(mode) {
  const tokenInput = document.getElementById('recognitionToken');
  const token = ((tokenInput && tokenInput.value) || '').trim() || 'test';
  try { localStorage.setItem(TOKEN_KEY, token); } catch (_) {}
  const btnFp = document.getElementById('btnRecStartFp');
  const btnHum = document.getElementById('btnRecStartHum');
  const btnStop = document.getElementById('btnRecStop');
  try {
    // Pastikan rekaman/stream lama sudah dilepas sebelum membuka mikrofon baru
    stopRecording(false);
    if (window.player && window.player.isPlaying) {
      try { window.player.pause(); } catch (_) {}
      // Tunggu 300ms agar AudioManager / ExoPlayer melepas fokus audio di Android
      await new Promise(r => setTimeout(r, 300));
    }
    if (window.AndroidApp && typeof window.AndroidApp.requestMicPermission === 'function') {
      const granted = await ensureMicPermission();
      if (!granted) {
        setStatus('Izin mikrofon belum diberikan. Aktifkan izin mikrofon untuk RushTune di Pengaturan Android, lalu coba lagi.');
        return;
      }
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Mikrofon tidak tersedia di browser ini (butuh HTTPS/localhost).');
    }
    setStatus(mode === 'hum' ? '🎵 Dengungkan nadanya… merekam 5 detik.' : '🎙️ Mendengarkan 5 detik…');
    let micErr = null;
    const attempts = [
      () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }),
      () => navigator.mediaDevices.getUserMedia({ audio: true }),
      async () => {
        await new Promise(r => setTimeout(r, 450));
        return navigator.mediaDevices.getUserMedia({ audio: true });
      },
    ];
    _stream = null;
    for (const runAttempt of attempts) {
      try {
        _stream = await runAttempt();
        if (_stream) break;
      } catch (e) {
        micErr = e;
      }
    }
    if (!_stream) {
      const msg = (micErr && micErr.message) || 'Could not start audio source';
      if (micErr && (micErr.name === 'NotAllowedError' || /not allowed|denied|permission|policy/i.test(msg))) {
        throw new Error('Izin mikrofon ditolak atau diblokir. Aktifkan izin mikrofon untuk aplikasi/situs ini di pengaturan browser/perangkat, lalu coba lagi.');
      }
      if (/audio source|notreadable/i.test(msg)) {
        throw new Error('Mikrofon sedang dipakai aplikasi lain atau belum dilepas. Tutup aplikasi perekam/panggilan lalu coba lagi.');
      }
      throw micErr || new Error(msg);
    }
    const chunks = [];
    let recOpts = undefined;
    if (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function') {
      const mimes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
      const picked = mimes.find(m => MediaRecorder.isTypeSupported(m));
      if (picked) recOpts = { mimeType: picked };
    }
    _recorder = recOpts ? new MediaRecorder(_stream, recOpts) : new MediaRecorder(_stream);
    _recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    _recorder.onstop = async () => {
      try { _stream && _stream.getTracks().forEach(t => t.stop()); } catch (_) {}
      _stream = null;
      if (btnStop) btnStop.disabled = true;
      if (btnFp) btnFp.disabled = false;
      if (btnHum) btnHum.disabled = false;
      if (!chunks.length) { setStatus('Rekaman kosong.'); return; }
      setStatus('Mencocokkan ke katalog (AudD)…');
      try {
        const mime = _recorder.mimeType || 'audio/webm';
        const ext = mime.includes('mp4') ? 'm4a' : (mime.includes('ogg') ? 'ogg' : 'webm');
        const blob = new Blob(chunks, { type: mime });
        const filename = (mode === 'hum' ? 'hum.' : 'fingerprint.') + ext;
        let data = null;
        let backendDown = false;
        try {
          // Jalur utama: backend lokal RushTune (/api/recognize) yang meneruskan ke AudD.
          // Panggilan langsung ke api.audd.io dari halaman diblokir CORS di WebView Android.
          const audio_base64 = await blobToBase64(blob);
          const res = await fetch('/api/recognize', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audio_base64, mime, filename, mode, token })
          });
          const ct = (res.headers.get('content-type') || '').toLowerCase();
          if (res.status === 404 || res.status === 405 || res.status === 501 || !ct.includes('json')) {
            backendDown = true;
          } else {
            data = await res.json();
          }
        } catch (_) {
          backendDown = true;
        }
        if (backendDown) {
          // Pratinjau statis tanpa backend: coba langsung ke AudD (bisa berhasil bila CORS diizinkan).
          try {
            const form = new FormData();
            form.append('file', blob, filename);
            form.append('api_token', token);
            form.append('return', 'apple_music,spotify');
            const res = await fetch('https://api.audd.io/', { method: 'POST', body: form });
            if (!res.ok) throw new Error('HTTP ' + res.status + ' dari AudD');
            const raw = await res.json();
            if (raw && raw.status === 'error') {
              const errObj = raw.error || {};
              data = { ok: false, error: errObj.error_message || 'Layanan deteksi menolak permintaan.', error_code: String(errObj.error_code || ''), needs_token: true, using_demo_token: token === 'test' };
            } else {
              data = { ok: true, result: raw ? raw.result : null, using_demo_token: token === 'test' };
            }
          } catch (e) {
            setStatus('Layanan Kenali Musik hanya tersedia di aplikasi RushTune (APK/desktop) — backend lokal tidak berjalan di pratinjau statis.');
            renderResult(null, mode);
            return;
          }
        }
        if (data && data.ok === false) {
          const errMsg = data.error || 'Layanan deteksi menolak permintaan.';
          const hint = data.using_demo_token
            ? ' Token demo AudD hanya untuk uji coba — masukkan token AudD gratis di kolom Token AudD, atau pakai Cari Suara/Lirik.'
            : (data.needs_token ? ' Periksa token AudD Anda.' : '');
          setStatus('AudD: ' + errMsg + hint);
          renderResult(null, mode);
        } else if (data && data.result) {
          setStatus('Berhasil dikenali.');
          renderResult(data.result, mode);
        } else {
          setStatus(data && data.using_demo_token ? 'Tidak dikenali · token demo AudD sangat terbatas. Masukkan token AudD gratis untuk hasil lebih akurat.' : 'Tidak dikenali.');
          renderResult(null, mode);
        }
      } catch (e) {
        setStatus('Gagal menghubungi layanan deteksi: ' + e.message);
        renderResult(null, mode);
      }
    };
    _recorder.start();
    if (btnStop) btnStop.disabled = false;
    if (btnFp) btnFp.disabled = true;
    if (btnHum) btnHum.disabled = true;
    _autoStopTimer = setTimeout(() => stopRecording(true), 5000);
  } catch (e) {
    setStatus('Gagal mengakses mikrofon: ' + e.message);
    if (btnStop) btnStop.disabled = true;
    if (btnFp) btnFp.disabled = false;
    if (btnHum) btnHum.disabled = false;
  }
}

export function initRecognition() {
  const tokenInput = document.getElementById('recognitionToken');
  if (tokenInput && !tokenInput.dataset.bound) {
    tokenInput.dataset.bound = '1';
    try { tokenInput.value = localStorage.getItem(TOKEN_KEY) || ''; } catch (_) {}
  }
  const btnFp = document.getElementById('btnRecStartFp');
  const btnHum = document.getElementById('btnRecStartHum');
  const btnStop = document.getElementById('btnRecStop');
  if (btnFp && !btnFp.dataset.bound) {
    btnFp.dataset.bound = '1';
    btnFp.addEventListener('click', () => recordAndRecognize('fingerprint'));
  }
  if (btnHum && !btnHum.dataset.bound) {
    btnHum.dataset.bound = '1';
    btnHum.addEventListener('click', () => recordAndRecognize('hum'));
  }
  if (btnStop && !btnStop.dataset.bound) {
    btnStop.dataset.bound = '1';
    btnStop.addEventListener('click', () => stopRecording(true));
  }
  renderHistory();
}
