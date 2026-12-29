// Musik Lokal — pemutar file audio milik pengguna (MP3, FLAC, WAV, M4A, AAC, OGG).
// File disimpan di IndexedDB (blob + metadata) sehingga tetap ada setelah aplikasi ditutup.
// Fitur: pustaka dengan pencarian, tab otomatis (Semua, Baru Ditambah, Favorit,
// Sering Diputar, Album), antrean putar, serta DSP: equalizer preset, bass boost,
// reverb, dan virtualizer 3D.

const DB_NAME = 'rushtify_local_music_v1';
const DB_STORE = 'tracks';
const FX_KEY = 'rushtify_local_fx_v1';
const EQ_FREQS = [60, 250, 1000, 4000, 14000];

const LOCAL_PRESETS = {
  flat:      [0, 0, 0, 0, 0],
  classical: [3, 2, 0, -1, 2],
  jazz:      [3, 2, 1, 2, 3],
  rock:      [5, 3, -1, 3, 5],
  pop:       [-1, 2, 4, 2, -1],
  hiphop:    [6, 4, 0, 1, 2],
  metal:     [5, 3, 0, 4, 5],
  acoustic:  [3, 2, 1, 3, 2],
};

const L = {
  tracks: new Map(),
  order: [],
  currentId: null,
  playing: false,
  tab: 'all',
  query: '',
  dbPromise: null,
  audio: null,
  objUrl: null,
  ctx: null,
  nodes: null,
  importing: false,
  fx: { preset: 'flat', bass: 0, reverb: 0, virt: 0 },
  wired: false,
  mainHooked: false,
  currentBlobRecord: null,
};

function lel(id) { return document.getElementById(id); }
function lesc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function fmtDur(sec) {
  sec = Math.max(0, Math.round(Number(sec) || 0));
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
function uid() {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

// --- IndexedDB --------------------------------------------------------------
function openDb() {
  if (L.dbPromise) return L.dbPromise;
  L.dbPromise = new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error('IndexedDB tidak tersedia')); return; }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DB_STORE)) {
        db.createObjectStore(DB_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Gagal membuka database lokal'));
  }).catch(err => { L.dbPromise = null; throw err; });
  return L.dbPromise;
}

async function dbTx(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, mode);
    const store = tx.objectStore(DB_STORE);
    let result;
    try { result = fn(store); } catch (e) { reject(e); return; }
    tx.oncomplete = () => resolve(result && result.result !== undefined ? result.result : result);
    tx.onerror = () => reject(tx.error || new Error('Transaksi database gagal'));
    tx.onabort = () => reject(tx.error || new Error('Transaksi database dibatalkan'));
  });
}

async function dbGetAll() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readonly');
    const req = tx.objectStore(DB_STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error || new Error('Gagal membaca pustaka lokal'));
  });
}
async function dbPut(record) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(record);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error || new Error('Gagal menyimpan lagu'));
    tx.onabort = () => reject(tx.error || new Error('Penyimpanan penuh'));
  });
}
async function dbDelete(id) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).delete(id);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error || new Error('Gagal menghapus lagu'));
  });
}

// --- Metadata ---------------------------------------------------------------
function cleanTagValue(v) {
  return String(v || '').replace(/\u0000+$/g, '').replace(/\u0000/g, ' / ').trim();
}

function decodeId3Text(bytes, encoding) {
  try {
    if (encoding === 0) return cleanTagValue(new TextDecoder('windows-1252').decode(bytes));
    if (encoding === 1) {
      // UTF-16 dengan BOM
      if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) return cleanTagValue(new TextDecoder('utf-16le').decode(bytes.subarray(2)));
      if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) return cleanTagValue(new TextDecoder('utf-16be').decode(bytes.subarray(2)));
      return cleanTagValue(new TextDecoder('utf-16le').decode(bytes));
    }
    if (encoding === 2) return cleanTagValue(new TextDecoder('utf-16be').decode(bytes));
    return cleanTagValue(new TextDecoder('utf-8').decode(bytes));
  } catch (_) { return ''; }
}

async function parseId3v2(file) {
  const tags = {};
  try {
    const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
    if (head.length < 10 || head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return tags;
    const ver = head[3];
    const flags = head[5];
    const size = ((head[6] & 0x7f) << 21) | ((head[7] & 0x7f) << 14) | ((head[8] & 0x7f) << 7) | (head[9] & 0x7f);
    const readLen = Math.min(size + 10, 1024 * 1024, file.size);
    const buf = new Uint8Array(await file.slice(0, readLen).arrayBuffer());
    const view = new DataView(buf.buffer);
    let pos = 10;
    if (flags & 0x40) {
      // Extended header dilewati
      const extSize = view.getUint32(pos);
      pos += ver >= 4 ? extSize : extSize + 4;
    }
    const map = { TIT2: 'title', TPE1: 'artist', TALB: 'album', TCON: 'genre', TDRC: 'year', TYER: 'year' };
    while (pos + 10 <= buf.length) {
      const id = String.fromCharCode(buf[pos], buf[pos + 1], buf[pos + 2], buf[pos + 3]);
      if (id.charCodeAt(0) === 0) break;
      let frameSize;
      if (ver >= 4) frameSize = ((buf[pos + 4] & 0x7f) << 21) | ((buf[pos + 5] & 0x7f) << 14) | ((buf[pos + 6] & 0x7f) << 7) | (buf[pos + 7] & 0x7f);
      else frameSize = view.getUint32(pos + 4);
      if (frameSize <= 0 || pos + 10 + frameSize > buf.length) break;
      const key = map[id];
      if (key && !tags[key]) {
        const data = buf.subarray(pos + 11, pos + 10 + frameSize); // lewati 1 byte encoding
        tags[key] = decodeId3Text(data, buf[pos + 10]);
      }
      pos += 10 + frameSize;
    }
  } catch (_) {}
  return tags;
}

function parseFileName(name) {
  const base = String(name || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' ').trim();
  const parts = base.split(/\s+-\s+/);
  if (parts.length >= 2) {
    return { artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() };
  }
  return { artist: '', title: base || 'Tanpa Judul' };
}

function readDuration(file) {
  return new Promise(resolve => {
    let done = false;
    const url = URL.createObjectURL(file);
    const a = new Audio();
    const finish = (d) => {
      if (done) return;
      done = true;
      clearTimeout(t);
      try { a.src = ''; } catch (_) {}
      URL.revokeObjectURL(url);
      resolve(isFinite(d) && d > 0 ? Math.round(d) : 0);
    };
    const t = setTimeout(() => finish(0), 9000);
    a.preload = 'metadata';
    a.onloadedmetadata = () => finish(a.duration);
    a.onerror = () => finish(0);
    a.src = url;
  });
}

const AUDIO_EXT_RE = /\.(mp3|flac|wav|m4a|aac|ogg|oga|opus|weba|mp4|webm)$/i;

async function importFiles(fileList) {
  const files = Array.from(fileList || []).filter(f => (f.type && f.type.startsWith('audio/')) || AUDIO_EXT_RE.test(f.name || ''));
  if (!files.length) { showToast('Tidak ada file audio yang dikenali (MP3, FLAC, WAV, M4A, AAC, OGG)'); return; }
  if (L.importing) { showToast('Sedang mengimpor file lain, tunggu sebentar...'); return; }
  L.importing = true;
  const stats = lel('localStats');
  let added = 0, failed = 0;
  try {
    const existingNames = new Set(Array.from(L.tracks.values()).map(t => `${t.name}|${t.size}`));
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (stats) stats.textContent = `Mengimpor ${i + 1}/${files.length}: ${file.name}...`;
      if (existingNames.has(`${file.name}|${file.size}`)) continue;
      try {
        const fromName = parseFileName(file.name);
        const tags = /\.mp3$/i.test(file.name) ? await parseId3v2(file) : {};
        const duration = await readDuration(file);
        const rec = {
          id: uid(),
          name: file.name,
          title: (tags.title || fromName.title || 'Tanpa Judul').slice(0, 160),
          artist: (tags.artist || fromName.artist || 'Artis Tidak Diketahui').slice(0, 120),
          album: (tags.album || 'Tanpa Album').slice(0, 120),
          genre: tags.genre || '',
          duration,
          size: file.size,
          type: file.type || '',
          addedAt: Date.now(),
          fav: false,
          plays: 0,
          lastPlayed: 0,
          blob: file,
        };
        await dbPut(rec);
        L.tracks.set(rec.id, rec);
        existingNames.add(`${file.name}|${file.size}`);
        added++;
      } catch (err) {
        failed++;
        console.warn('[Musik Lokal] Gagal impor', file.name, err);
      }
    }
  } finally {
    L.importing = false;
  }
  render();
  if (failed && !added) showToast('Gagal menyimpan file. Penyimpanan browser mungkin penuh.');
  else if (added) showToast(`${added} lagu ditambahkan ke Musik Lokal${failed ? `, ${failed} gagal` : ''}`);
  else showToast('Semua file sudah ada di pustaka lokal');
}

// --- Audio graph (EQ + bass + reverb + virtualizer) --------------------------
function ensureAudio() {
  if (L.audio) return L.audio;
  const a = new Audio();
  a.preload = 'auto';
  L.audio = a;
  a.addEventListener('timeupdate', updateSeekUI);
  a.addEventListener('loadedmetadata', updateSeekUI);
  a.addEventListener('play', () => { L.playing = true; updateDeckUI(); hookMainPlayer(); });
  a.addEventListener('pause', () => { L.playing = false; updateDeckUI(); });
  a.addEventListener('ended', () => { nextTrack(true); });
  a.addEventListener('error', () => {
    if (a.src) { L.playing = false; updateDeckUI(); }
  });
  return a;
}

function buildImpulse(ctx, seconds, decay) {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.floor(rate * seconds));
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
    }
  }
  return buf;
}

function ensureGraph() {
  if (L.ctx) return;
  const audio = ensureAudio();
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    L.ctx = ctx;
    const source = ctx.createMediaElementSource(audio);
    const bass = ctx.createBiquadFilter();
    bass.type = 'lowshelf';
    bass.frequency.value = 95;
    bass.gain.value = L.fx.bass || 0;
    const bands = EQ_FREQS.map((f, i) => {
      const filter = ctx.createBiquadFilter();
      if (i === 0) filter.type = 'lowshelf';
      else if (i === EQ_FREQS.length - 1) filter.type = 'highshelf';
      else { filter.type = 'peaking'; filter.Q.value = 1.1; }
      filter.frequency.value = f;
      const gains = LOCAL_PRESETS[L.fx.preset] || LOCAL_PRESETS.flat;
      filter.gain.value = gains[i] || 0;
      return filter;
    });
    const master = ctx.createGain();
    master.gain.value = 1.0;
    source.connect(bass);
    let prev = bass;
    bands.forEach(b => { prev.connect(b); prev = b; });
    prev.connect(master);
    master.connect(ctx.destination);

    const convolver = ctx.createConvolver();
    convolver.buffer = buildImpulse(ctx, 2.0, 2.8);
    const reverbWet = ctx.createGain();
    reverbWet.gain.value = (L.fx.reverb / 100) * 0.6;
    prev.connect(convolver);
    convolver.connect(reverbWet);
    reverbWet.connect(ctx.destination);

    const delay = ctx.createDelay(0.08);
    delay.delayTime.value = 0.014;
    const virtWet = ctx.createGain();
    virtWet.gain.value = (L.fx.virt / 100) * 0.42;
    prev.connect(delay);
    delay.connect(virtWet);
    virtWet.connect(ctx.destination);

    L.nodes = { source, bass, bands, master, convolver, reverbWet, delay, virtWet };
  } catch (err) {
    console.warn('[Musik Lokal] Web Audio tidak tersedia:', err && err.message);
    L.nodes = null;
  }
}

function applyFx() {
  const n = L.nodes;
  if (!n || !L.ctx) return;
  const now = L.ctx.currentTime;
  const gains = LOCAL_PRESETS[L.fx.preset] || LOCAL_PRESETS.flat;
  n.bands.forEach((b, i) => { try { b.gain.setTargetAtTime(gains[i] || 0, now, 0.04); } catch (_) { b.gain.value = gains[i] || 0; } });
  n.bass.gain.setTargetAtTime(L.fx.bass || 0, now, 0.04);
  n.reverbWet.gain.setTargetAtTime((L.fx.reverb / 100) * 0.6, now, 0.05);
  n.virtWet.gain.setTargetAtTime((L.fx.virt / 100) * 0.42, now, 0.05);
}

function loadFx() {
  try {
    const saved = JSON.parse(localStorage.getItem(FX_KEY) || '{}');
    if (saved && typeof saved === 'object') {
      if (LOCAL_PRESETS[saved.preset]) L.fx.preset = saved.preset;
      L.fx.bass = Math.max(0, Math.min(12, Number(saved.bass) || 0));
      L.fx.reverb = Math.max(0, Math.min(100, Number(saved.reverb) || 0));
      L.fx.virt = Math.max(0, Math.min(100, Number(saved.virt) || 0));
    }
  } catch (_) {}
  const presetEl = lel('localEqPreset'), bassEl = lel('localBass'), revEl = lel('localReverb'), virtEl = lel('localVirt');
  if (presetEl) presetEl.value = L.fx.preset;
  if (bassEl) bassEl.value = L.fx.bass;
  if (revEl) revEl.value = L.fx.reverb;
  if (virtEl) virtEl.value = L.fx.virt;
  const bv = lel('localBassVal'), rv = lel('localReverbVal'), vv = lel('localVirtVal');
  if (bv) bv.textContent = L.fx.bass + ' dB';
  if (rv) rv.textContent = L.fx.reverb + '%';
  if (vv) vv.textContent = L.fx.virt + '%';
}
function saveFx() {
  try { localStorage.setItem(FX_KEY, JSON.stringify(L.fx)); } catch (_) {}
}

// --- Pemutaran ---------------------------------------------------------------
async function playTrack(id, { recordPlay = true } = {}) {
  const rec = L.tracks.get(id);
  if (!rec) return;
  const audio = ensureAudio();
  ensureGraph();
  if (L.ctx && L.ctx.state === 'suspended') { try { L.ctx.resume(); } catch (_) {} }
  hookMainPlayer();
  try { if (window.player && typeof window.player.pause === 'function' && window.player.currentTrack) window.player.pause(); } catch (_) {}
  if (window.RushtifyGuess && typeof window.RushtifyGuess.stop === 'function') { try { window.RushtifyGuess.stop(); } catch (_) {} }

  if (L.objUrl) { try { URL.revokeObjectURL(L.objUrl); } catch (_) {} L.objUrl = null; }
  L.objUrl = URL.createObjectURL(rec.blob);
  L.currentId = id;
  L.currentBlobRecord = rec;
  audio.src = L.objUrl;
  try {
    await audio.play();
  } catch (err) {
    showToast('Tidak bisa memutar lagu ini: format mungkin tidak didukung browser');
  }
  if (recordPlay) {
    rec.plays = (rec.plays || 0) + 1;
    rec.lastPlayed = Date.now();
    try { await dbPut(rec); } catch (_) {}
  }
  // Media Session untuk kontrol di notifikasi / layar kunci
  try {
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: rec.title, artist: rec.artist, album: rec.album || '' });
      navigator.mediaSession.playbackState = 'playing';
    }
  } catch (_) {}
  updateDeckUI();
  updateSeekUI();
  render(true);
}

function togglePlay() {
  const audio = ensureAudio();
  if (!L.currentId) {
    const first = L.order[0] || Array.from(L.tracks.keys())[0];
    if (first) playTrack(first);
    else showToast('Belum ada lagu lokal. Impor file musik dulu.');
    return;
  }
  if (audio.paused) {
    ensureGraph();
    if (L.ctx && L.ctx.state === 'suspended') { try { L.ctx.resume(); } catch (_) {} }
    try { if (window.player && typeof window.player.pause === 'function' && window.player.currentTrack) window.player.pause(); } catch (_) {}
    audio.play().catch(() => {});
  } else {
    audio.pause();
  }
}

function pauseLocal() {
  if (L.audio && !L.audio.paused) { try { L.audio.pause(); } catch (_) {} }
}

function stepTrack(dir, auto = false) {
  const ids = L.order.length ? L.order : Array.from(L.tracks.keys());
  if (!ids.length) return;
  const idx = ids.indexOf(L.currentId);
  let nextIdx;
  if (auto) {
    if (idx < 0) nextIdx = 0;
    else if (idx + 1 < ids.length) nextIdx = idx + 1;
    else { nextIdx = 0; if (ids.length === 1) { pauseLocal(); return; } }
  } else {
    nextIdx = idx < 0 ? 0 : (idx + dir + ids.length) % ids.length;
  }
  playTrack(ids[nextIdx]);
}
function nextTrack(auto = false) { stepTrack(1, auto); }
function prevTrack() {
  const audio = L.audio;
  if (audio && audio.currentTime > 3) { try { audio.currentTime = 0; } catch (_) {} return; }
  stepTrack(-1, false);
}

function updateDeckUI() {
  const titleEl = lel('localNowTitle'), artistEl = lel('localNowArtist'), playBtn = lel('localPlayBtn');
  const rec = L.currentId ? L.tracks.get(L.currentId) : null;
  if (titleEl) titleEl.textContent = rec ? rec.title : 'Belum ada lagu lokal yang dipilih';
  if (artistEl) artistEl.textContent = rec ? `${rec.artist}${rec.album && rec.album !== 'Tanpa Album' ? ' · ' + rec.album : ''}` : 'Impor file atau seret & lepas file musik ke sini';
  if (playBtn) { playBtn.textContent = L.playing ? '⏸' : '▶'; playBtn.setAttribute('aria-label', L.playing ? 'Jeda' : 'Putar'); }
  document.querySelectorAll('#localTrackList .local-row').forEach(row => {
    row.classList.toggle('playing', row.dataset.id === L.currentId && L.playing);
    const b = row.querySelector('.local-row-play');
    if (b) b.textContent = (row.dataset.id === L.currentId && L.playing) ? '⏸' : '▶';
  });
}

function updateSeekUI() {
  const a = L.audio;
  const seek = lel('localSeek'), cur = lel('localCurTime'), dur = lel('localDurTime');
  if (!a) return;
  const d = isFinite(a.duration) ? a.duration : 0;
  const t = isFinite(a.currentTime) ? a.currentTime : 0;
  if (cur) cur.textContent = fmtDur(t);
  if (dur) dur.textContent = d ? fmtDur(d) : (L.currentId && L.tracks.get(L.currentId) ? fmtDur(L.tracks.get(L.currentId).duration) : '0:00');
  if (seek && !seek.matches(':active')) seek.value = d ? String(Math.round((t / d) * 1000)) : '0';
}

function hookMainPlayer() {
  if (L.mainHooked || !window.player || !window.player.audio) return;
  L.mainHooked = true;
  try {
    window.player.audio.addEventListener('play', () => pauseLocal());
  } catch (_) {}
}

// --- Tampilan -----------------------------------------------------------------
function getVisibleTracks() {
  const all = Array.from(L.tracks.values());
  const q = L.query.trim().toLowerCase();
  let list;
  if (L.tab === 'favorites') list = all.filter(t => t.fav);
  else if (L.tab === 'most') list = all.filter(t => (t.plays || 0) > 0).sort((a, b) => (b.plays || 0) - (a.plays || 0) || (b.lastPlayed || 0) - (a.lastPlayed || 0));
  else if (L.tab === 'recent') list = all.slice().sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  else list = all.slice().sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  if (q) {
    list = list.filter(t => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(q));
  }
  return list;
}

function renderAlbums(container, all) {
  const q = L.query.trim().toLowerCase();
  const groups = new Map();
  all.forEach(t => {
    const key = `${t.album || 'Tanpa Album'}||${t.artist || ''}`;
    if (!groups.has(key)) groups.set(key, { album: t.album || 'Tanpa Album', artist: t.artist || '', tracks: [], cover: null });
    const g = groups.get(key);
    g.tracks.push(t);
    if (!g.cover) g.cover = t;
  });
  let list = Array.from(groups.values());
  if (q) list = list.filter(g => `${g.album} ${g.artist}`.toLowerCase().includes(q));
  list.sort((a, b) => a.album.localeCompare(b.album));
  if (!list.length) {
    container.innerHTML = `<div class="local-empty">${all.length ? 'Tidak ada album yang cocok dengan pencarian.' : 'Belum ada musik lokal. Tekan "Impor File Musik" atau seret file ke halaman ini.'}</div>`;
    return;
  }
  container.innerHTML = `<div class="local-album-grid">${list.map(g => {
    const total = g.tracks.reduce((s, t) => s + (t.duration || 0), 0);
    return `<button type="button" class="local-album-card" data-album="${lesc(g.album)}">
      <div class="local-album-icon" aria-hidden="true">💿</div>
      <div class="local-album-name">${lesc(g.album)}</div>
      <div class="local-album-meta">${lesc(g.artist)} · ${g.tracks.length} lagu · ${fmtDur(total)}</div>
    </button>`;
  }).join('')}</div>`;
  container.querySelectorAll('.local-album-card').forEach(card => {
    card.addEventListener('click', () => {
      L.query = card.dataset.album || '';
      const input = lel('localSearchInput');
      if (input) input.value = L.query;
      setTab('all');
    });
  });
}

function render(keepOrder = false) {
  const container = lel('localTrackList');
  const stats = lel('localStats');
  if (!container) return;
  const all = Array.from(L.tracks.values());
  if (L.importing && stats) {
    // jangan timpa pesan progres impor
  } else if (stats) {
    const totalSize = all.reduce((s, t) => s + (t.size || 0), 0);
    stats.textContent = all.length ? `${all.length} lagu · ${fmtDur(all.reduce((s, t) => s + (t.duration || 0), 0))} total · ${(totalSize / (1024 * 1024)).toFixed(1)} MB di penyimpanan browser` : '';
  }
  if (L.tab === 'albums') {
    renderAlbums(container, all);
    L.order = [];
    return;
  }
  const list = getVisibleTracks();
  if (!keepOrder) L.order = list.map(t => t.id);
  else if (!L.order.length || L.order.some(id => !L.tracks.has(id))) L.order = list.map(t => t.id);

  if (!list.length) {
    const msg = all.length
      ? (L.tab === 'favorites' ? 'Belum ada lagu lokal favorit. Tandai dengan tombol ☆.' : L.tab === 'most' ? 'Belum ada lagu yang diputar. Riwayat putar lokal akan muncul di sini.' : 'Tidak ada lagu yang cocok dengan pencarian.')
      : 'Belum ada musik lokal. Tekan "Impor File Musik" atau seret file ke halaman ini.';
    container.innerHTML = `<div class="local-empty">${msg}</div>`;
    return;
  }
  container.innerHTML = list.map((t, i) => `
    <div class="local-row${t.id === L.currentId ? ' current' : ''}${t.id === L.currentId && L.playing ? ' playing' : ''}" data-id="${t.id}">
      <button type="button" class="local-row-play" aria-label="Putar ${lesc(t.title)}">▶</button>
      <div class="local-row-main">
        <div class="local-row-title">${lesc(t.title)}</div>
        <div class="local-row-artist">${lesc(t.artist)}${t.album && t.album !== 'Tanpa Album' ? ' · ' + lesc(t.album) : ''}</div>
      </div>
      <div class="local-row-plays" title="Jumlah diputar">${t.plays ? t.plays + '×' : ''}</div>
      <div class="local-row-dur">${fmtDur(t.duration)}</div>
      <button type="button" class="local-row-fav${t.fav ? ' active' : ''}" aria-label="${t.fav ? 'Hapus dari favorit' : 'Tandai favorit'}" title="${t.fav ? 'Hapus dari favorit' : 'Tandai favorit'}">${t.fav ? '★' : '☆'}</button>
      <button type="button" class="local-row-del" aria-label="Hapus lagu dari pustaka lokal" title="Hapus dari pustaka lokal">✕</button>
    </div>`).join('');

  container.querySelectorAll('.local-row').forEach(row => {
    const id = row.dataset.id;
    const rec = L.tracks.get(id);
    const playBtn = row.querySelector('.local-row-play');
    if (playBtn) playBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (L.currentId === id) togglePlay();
      else playTrack(id);
    });
    row.addEventListener('dblclick', () => playTrack(id));
    row.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      if (L.currentId === id) togglePlay();
      else playTrack(id);
    });
    const fav = row.querySelector('.local-row-fav');
    if (fav) fav.addEventListener('click', async (e) => {
      e.stopPropagation();
      rec.fav = !rec.fav;
      try { await dbPut(rec); } catch (_) {}
      render(true);
    });
    const del = row.querySelector('.local-row-del');
    if (del) del.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (L.currentId === id) { pauseLocal(); L.currentId = null; updateDeckUI(); }
      L.tracks.delete(id);
      try { await dbDelete(id); } catch (_) {}
      render();
    });
  });
}

function setTab(tab) {
  L.tab = tab;
  document.querySelectorAll('.local-tab').forEach(b => b.classList.toggle('active', b.dataset.localTab === tab));
  render();
  if (L.tab === 'most') updateDeckUI();
}

async function initLibrary() {
  try {
    const records = await dbGetAll();
    records.forEach(r => { if (r && r.id) L.tracks.set(r.id, r); });
  } catch (err) {
    console.warn('[Musik Lokal] Gagal memuat pustaka:', err);
  }
  render();
}

function wireLocalUi() {
  if (L.wired) return;
  L.wired = true;
  loadFx();
  const input = lel('localFileInput');
  const importBtn = lel('localImportBtn');
  if (importBtn && input) importBtn.addEventListener('click', () => input.click());
  if (input) input.addEventListener('change', () => { importFiles(input.files); input.value = ''; });

  const FOLDERS_KEY = 'rushtune_local_folders';
  const loadFolders = () => {
    try { const arr = JSON.parse(localStorage.getItem(FOLDERS_KEY) || '[]'); return Array.isArray(arr) ? arr : []; } catch (_) { return []; }
  };
  const saveFolders = (arr) => {
    try { localStorage.setItem(FOLDERS_KEY, JSON.stringify(arr)); } catch (_) {}
  };
  const renderFolders = () => {
    const wrap = lel('localRegisteredFolders');
    if (!wrap) return;
    const folders = loadFolders();
    wrap.innerHTML = '';
    folders.forEach((f, idx) => {
      const chip = document.createElement('span');
      chip.className = 'filter-chip active';
      chip.style.cssText = 'display:inline-flex;align-items:center;gap:6px;font-size:12px;padding:5px 10px;';
      chip.innerHTML = `<span>${lesc(f.name)} (${f.count || 0})</span><button type="button" aria-label="Hapus folder" style="background:none;border:0;color:inherit;cursor:pointer;font-size:13px;line-height:1;">&times;</button>`;
      chip.querySelector('button')?.addEventListener('click', () => {
        const list = loadFolders();
        list.splice(idx, 1);
        saveFolders(list);
        renderFolders();
      });
      wrap.appendChild(chip);
    });
  };
  renderFolders();

  const folderBtn = lel('localFolderBtn');
  const folderInput = lel('localFolderInput');
  if (folderBtn && folderInput) folderBtn.addEventListener('click', () => folderInput.click());
  if (folderInput) {
    folderInput.addEventListener('change', () => {
      const files = Array.from(folderInput.files || []);
      const audioFiles = files.filter(f => (f.type && f.type.startsWith('audio/')) || AUDIO_EXT_RE.test(f.name || ''));
      if (files.length) {
        const rel = files[0].webkitRelativePath || '';
        const folderName = rel.split('/')[0] || 'Folder Musik';
        const list = loadFolders().filter(x => x.name !== folderName);
        list.unshift({ name: folderName, count: audioFiles.length, addedAt: Date.now() });
        saveFolders(list.slice(0, 20));
        renderFolders();
      }
      if (audioFiles.length) importFiles(audioFiles);
      else showToast('Tidak ada file audio di folder tersebut.');
      folderInput.value = '';
    });
  }

  const view = lel('view-local');
  if (view) {
    ['dragenter', 'dragover'].forEach(evt => view.addEventListener(evt, (e) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
        e.preventDefault();
        view.classList.add('local-dragging');
      }
    }));
    ['dragleave', 'dragend'].forEach(evt => view.addEventListener(evt, () => view.classList.remove('local-dragging')));
    view.addEventListener('drop', (e) => {
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        e.preventDefault();
        view.classList.remove('local-dragging');
        importFiles(e.dataTransfer.files);
      }
    });
  }

  const playBtn = lel('localPlayBtn');
  if (playBtn) playBtn.addEventListener('click', togglePlay);
  const nextBtn = lel('localNextBtn');
  if (nextBtn) nextBtn.addEventListener('click', () => nextTrack(false));
  const prevBtn = lel('localPrevBtn');
  if (prevBtn) prevBtn.addEventListener('click', prevTrack);
  const seek = lel('localSeek');
  if (seek) seek.addEventListener('input', () => {
    const a = L.audio;
    if (!a || !isFinite(a.duration)) return;
    a.currentTime = (parseInt(seek.value, 10) / 1000) * a.duration;
  });

  document.querySelectorAll('.local-tab').forEach(btn => btn.addEventListener('click', () => setTab(btn.dataset.localTab)));
  const search = lel('localSearchInput');
  if (search) search.addEventListener('input', () => { L.query = search.value || ''; render(); });

  const presetEl = lel('localEqPreset'), bassEl = lel('localBass'), revEl = lel('localReverb'), virtEl = lel('localVirt');
  if (presetEl) presetEl.addEventListener('change', () => { L.fx.preset = presetEl.value; applyFx(); saveFx(); });
  if (bassEl) bassEl.addEventListener('input', () => { L.fx.bass = Number(bassEl.value) || 0; const bv = lel('localBassVal'); if (bv) bv.textContent = L.fx.bass + ' dB'; applyFx(); saveFx(); });
  if (revEl) revEl.addEventListener('input', () => { L.fx.reverb = Number(revEl.value) || 0; const rv = lel('localReverbVal'); if (rv) rv.textContent = L.fx.reverb + '%'; ensureGraph(); applyFx(); saveFx(); });
  if (virtEl) virtEl.addEventListener('input', () => { L.fx.virt = Number(virtEl.value) || 0; const vv = lel('localVirtVal'); if (vv) vv.textContent = L.fx.virt + '%'; ensureGraph(); applyFx(); saveFx(); });

  try {
    if ('mediaSession' in navigator && navigator.mediaSession.setActionHandler) {
      navigator.mediaSession.setActionHandler('play', () => togglePlay());
      navigator.mediaSession.setActionHandler('pause', () => pauseLocal());
      navigator.mediaSession.setActionHandler('previoustrack', () => prevTrack());
      navigator.mediaSession.setActionHandler('nexttrack', () => nextTrack(false));
    }
  } catch (_) {}

  initLibrary();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireLocalUi);
else wireLocalUi();

window.RushtifyLocal = {
  pause: pauseLocal,
  onShow() {
    hookMainPlayer();
    render(true);
    updateDeckUI();
  },
  importFiles,
  playTrack,
  get state() { return L; },
};
