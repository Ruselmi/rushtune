// Tebak Lagu — game kuis musik memakai potongan audio nyata dari katalog.
// Sumber lagu: grafik resmi (/api/charts) lalu /api/trending sebagai cadangan.
// Audio diputar lewat /api/stream (streamUrl), potongan diambil dari tengah lagu.

const DIFFICULTY = {
  easy:   { options: 4, clip: 15, base: 100, hintCost: 30, label: 'Mudah' },
  normal: { options: 4, clip: 10, base: 150, hintCost: 40, label: 'Sedang' },
  hard:   { options: 6, clip: 7,  base: 200, hintCost: 50, label: 'Sulit' },
};
const TOTAL_ROUNDS = 10;
const BEST_KEY = 'rushtify_guess_best_v1';
const PROFILE_KEY = 'rushtune_guess_profile_v1';
const BOARD_KEY = 'rushtune_guess_board_v1';

const RANK_TIERS = [
  { level: 1, min: 0,    next: 500,  name: 'Pendengar Baru' },
  { level: 2, min: 500,  next: 1500, name: 'Pecinta Musik' },
  { level: 3, min: 1500, next: 3500, name: 'Penebak Andal' },
  { level: 4, min: 3500, next: 7000, name: 'Ahli Melodi' },
  { level: 5, min: 7000, next: null, name: 'Maestro RushTune' },
];

function getRankTier(points) {
  let tier = RANK_TIERS[0];
  for (const t of RANK_TIERS) {
    if (points >= t.min) tier = t;
  }
  return tier;
}

function loadProfile() {
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}');
    return {
      totalPoints: Number(p.totalPoints) || 0,
      gamesPlayed: Number(p.gamesPlayed) || 0,
      totalCorrect: Number(p.totalCorrect) || 0,
      bestStreak: Number(p.bestStreak) || 0,
    };
  } catch (_) {
    return { totalPoints: 0, gamesPlayed: 0, totalCorrect: 0, bestStreak: 0 };
  }
}

function saveProfile(p) {
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch (_) {}
}

function loadBoard() {
  try {
    const arr = JSON.parse(localStorage.getItem(BOARD_KEY) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch (_) {
    return [];
  }
}

function saveBoard(arr) {
  try { localStorage.setItem(BOARD_KEY, JSON.stringify(arr.slice(0, 15))); } catch (_) {}
}

function getCurrentPlayerName() {
  try {
    const elName = el('settingsUserName');
    const domName = elName && elName.textContent ? elName.textContent.trim() : '';
    if (domName && domName !== 'Akun RushTune') return domName.slice(0, 28);
    const saved = localStorage.getItem('rushtify_nickname') || localStorage.getItem('rushtune_nickname') || '';
    if (saved.trim()) return saved.trim().slice(0, 28);
  } catch (_) {}
  return 'Pemain RushTune';
}

function escText(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function renderProfileBar() {
  const bar = el('guessProfileBar');
  if (!bar) return;
  const p = loadProfile();
  const tier = getRankTier(p.totalPoints);
  const pct = tier.next ? Math.min(100, Math.round(((p.totalPoints - tier.min) / (tier.next - tier.min)) * 100)) : 100;
  const nextText = tier.next ? `${p.totalPoints.toLocaleString('id-ID')} / ${tier.next.toLocaleString('id-ID')} poin menuju Lv. ${tier.level + 1}` : `${p.totalPoints.toLocaleString('id-ID')} poin · Level Maksimal`;
  bar.innerHTML = `
    <div class="guess-profile-main">
      <div class="guess-profile-left">
        <span class="guess-tier-badge">Lv. ${tier.level}</span>
        <div class="guess-profile-info">
          <div class="guess-profile-name">${escText(tier.name)}</div>
          <div class="guess-profile-meta">${nextText}</div>
        </div>
      </div>
      <div class="guess-profile-stats">
        <span><b>${p.gamesPlayed}</b> main</span>
        <span><b>${p.totalCorrect}</b> benar</span>
        <span><b>${p.bestStreak}x</b> beruntun</span>
      </div>
    </div>
    <div class="guess-profile-progress"><span style="width:${pct}%"></span></div>`;
}

function renderScoreboard(filterDiff) {
  const listEl = el('guessScoreboardList');
  if (!listEl) return;
  const activeFilter = filterDiff || (el('guessBoardFilter') && el('guessBoardFilter').value) || 'all';
  const rows = loadBoard().filter(r => activeFilter === 'all' || r.difficulty === activeFilter);
  if (!rows.length) {
    listEl.innerHTML = '<div class="guess-board-empty">Belum ada skor tersimpan. Selesaikan 10 ronde untuk masuk papan skor!</div>';
    return;
  }
  const diffLabel = { easy: 'Mudah', normal: 'Sedang', hard: 'Sulit' };
  listEl.innerHTML = rows.slice(0, 15).map((r, i) => {
    const rankClass = i === 0 ? 'rank-1' : i === 1 ? 'rank-2' : i === 2 ? 'rank-3' : '';
    const dStr = r.date ? new Date(r.date).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }) : '-';
    return `
      <div class="guess-board-row">
        <span class="guess-board-rank ${rankClass}">${i + 1}</span>
        <div class="guess-board-info">
          <div class="guess-board-player">${escText(r.player || 'Pemain RushTune')}</div>
          <div class="guess-board-meta">
            <span class="guess-diff-pill">${escText(diffLabel[r.difficulty] || 'Sedang')}</span>
            <span>${r.correct || 0}/${r.total || TOTAL_ROUNDS} benar</span>
            <span>Streak ${r.maxStreak || 0}x</span>
            <span>${escText(dStr)}</span>
          </div>
        </div>
        <div class="guess-board-score">${Number(r.score || 0).toLocaleString('id-ID')}</div>
      </div>`;
  }).join('');
}

const G = {
  pool: [],
  poolPromise: null,
  poolFor: null,
  usedIds: new Set(),
  score: 0,
  streak: 0,
  maxStreak: 0,
  correctCount: 0,
  round: 0,
  best: 0,
  current: null,
  options: [],
  answered: false,
  hintUsed: false,
  timerId: null,
  timeLeftMs: 0,
  timeTotalMs: 0,
  playing: false,
  clipEndAt: 0,
  audio: null,
  streamCache: new Map(),
  started: false,
  wired: false,
  viewHooked: false,
  playerHooked: false,
  roundToken: 0,
};

function el(id) { return document.getElementById(id); }
function fmt(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return s + ' dtk';
}
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function normTitle(s) {
  return String(s || '').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

function loadBest() {
  try { G.best = parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (_) { G.best = 0; }
  const bestEl = el('guessBest');
  if (bestEl) bestEl.textContent = String(G.best);
}

function ensureAudio() {
  if (G.audio) return G.audio;
  const a = new Audio();
  a.preload = 'auto';
  // Jangan set crossOrigin: URL googlevideo tidak mengirim header CORS dan
  // elemen Audio biasa tidak membutuhkannya untuk memutar.
  G.audio = a;
  return a;
}

function setStatus(text) {
  const s = el('guessStatus');
  if (s) s.textContent = text || '';
}

function setDiscSpinning(on) {
  const d = el('guessDisc');
  if (d) d.classList.toggle('spinning', !!on);
}

function stopClip() {
  G.playing = false;
  setDiscSpinning(false);
  try { if (G.audio) G.audio.pause(); } catch (_) {}
}

function clearTimer() {
  if (G.timerId) { clearInterval(G.timerId); G.timerId = null; }
}

function updateTimerBar() {
  const bar = el('guessTimerBar');
  if (!bar) return;
  const ratio = G.timeTotalMs > 0 ? Math.max(0, Math.min(1, G.timeLeftMs / G.timeTotalMs)) : 0;
  bar.style.width = Math.round(ratio * 100) + '%';
  bar.classList.toggle('low', ratio < 0.3);
}

function setControls({ replay, hint, skip, next }) {
  const r = el('guessReplayBtn'), h = el('guessHintBtn'), s = el('guessSkipBtn'), n = el('guessNextBtn');
  if (r) r.disabled = !replay;
  if (h) h.disabled = !hint;
  if (s) s.disabled = !skip;
  if (n) n.style.display = next ? '' : 'none';
}

// --- Sumber lagu populer --------------------------------------------------
async function fetchPool(force = false) {
  if (!force && G.pool.length >= 8 && G.poolFor && (Date.now() - G.poolFor) < 10 * 60 * 1000) return G.pool;
  if (G.poolPromise) return G.poolPromise;
  G.poolPromise = (async () => {
    const out = [];
    const seen = new Set();
    const push = (t) => {
      if (!t || !t.id || !t.title || !t.artist) return;
      if (t.title.length < 2 || t.title.length > 90) return;
      if (/top \d+|best selling|dj mix|full album|compilation|nonstop/i.test(t.title)) return;
      if (seen.has(t.id)) return;
      seen.add(t.id);
      out.push({ id: t.id, title: t.title, artist: t.artist, duration: t.duration || '', thumbnail: t.thumbnail || '' });
    };
    // 1) Grafik Indonesia (sumber utama)
    for (const period of ['week', 'today']) {
      try {
        const r = await fetch(`/api/charts?country=ID&period=${period}`);
        if (r.ok) {
          const j = await r.json();
          (j.tracks || j.results || []).forEach(push);
        }
      } catch (_) {}
      if (out.length >= 30) break;
    }
    // 2) Trending multi-region sebagai tambahan
    try {
      const r = await fetch('/api/trending');
      if (r.ok) {
        const j = await r.json();
        const secs = Array.isArray(j.sections) ? j.sections : (Array.isArray(j) ? [{ tracks: j }] : []);
        secs.forEach(s => (s.tracks || []).forEach(push));
      }
    } catch (_) {}
    G.pool = out;
    G.poolFor = Date.now();
    return out;
  })().finally(() => { G.poolPromise = null; });
  return G.poolPromise;
}

async function resolveStream(track) {
  if (G.streamCache.has(track.id)) return G.streamCache.get(track.id);
  const q = `id=${encodeURIComponent(track.id)}&title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}`;
  try {
    const r = await fetch('/api/stream?' + q);
    if (!r.ok) return null;
    const j = await r.json();
    if (j && j.streamUrl) {
      G.streamCache.set(track.id, j.streamUrl);
      if (G.streamCache.size > 40) {
        const firstKey = G.streamCache.keys().next().value;
        G.streamCache.delete(firstKey);
      }
      return j.streamUrl;
    }
  } catch (_) {}
  return null;
}

// --- Ronde -----------------------------------------------------------------
function renderOptions(options) {
  const wrap = el('guessOptions');
  if (!wrap) return;
  wrap.innerHTML = '';
  options.forEach((opt, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'guess-option';
    btn.dataset.index = String(idx);
    btn.innerHTML = `<span class="guess-option-key">${String.fromCharCode(65 + idx)}</span>
      <span class="guess-option-text"><span class="guess-option-title">${escapeHtml(opt.title)}</span><span class="guess-option-artist" data-artist="${escapeAttr(opt.artist)}">${opt.artistHidden ? '???' : escapeHtml(opt.artist)}</span></span>`;
    btn.addEventListener('click', () => onAnswer(idx));
    wrap.appendChild(btn);
  });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function escapeAttr(s) { return escapeHtml(s); }

function updateHud() {
  const sc = el('guessScore'), rd = el('guessRound'), st = el('guessStreak');
  if (sc) sc.textContent = String(G.score);
  if (rd) rd.textContent = `${Math.min(G.round, TOTAL_ROUNDS)} / ${TOTAL_ROUNDS}`;
  if (st) st.textContent = String(G.streak);
}

function buildOptions(correct, count) {
  const others = shuffle(G.pool.filter(t => t.id !== correct.id && normTitle(t.title) !== normTitle(correct.title)));
  const picked = [correct];
  const usedArtists = new Set([String(correct.artist || '').toLowerCase()]);
  for (const cand of others) {
    if (picked.length >= count) break;
    // Utamakan pengecoh dari artis berbeda supaya tidak mudah ditebak dari nama artis.
    if (usedArtists.has(String(cand.artist || '').toLowerCase())) continue;
    usedArtists.add(String(cand.artist || '').toLowerCase());
    picked.push(cand);
  }
  for (const cand of others) {
    if (picked.length >= count) break;
    if (!picked.some(p => p.id === cand.id)) picked.push(cand);
  }
  return shuffle(picked);
}

async function startRound() {
  const token = ++G.roundToken;
  clearTimer();
  stopClip();
  G.answered = false;
  G.hintUsed = false;
  const diff = DIFFICULTY[(el('guessDifficulty') && el('guessDifficulty').value) || 'normal'] || DIFFICULTY.normal;
  const summary = el('guessSummary');
  if (summary) { summary.style.display = 'none'; summary.innerHTML = ''; }
  const optsWrap = el('guessOptions');
  if (optsWrap) optsWrap.innerHTML = '';
  setControls({ replay: false, hint: false, skip: false, next: false });
  setStatus('Menyiapkan potongan lagu...');
  updateHud();

  const pool = await fetchPool();
  if (token !== G.roundToken) return;
  if (pool.length < 6) {
    setStatus('Belum bisa memuat daftar lagu populer. Periksa koneksi internet lalu coba lagi.');
    setControls({ replay: false, hint: false, skip: false, next: false });
    return;
  }

  let candidates = pool.filter(t => !G.usedIds.has(t.id));
  if (candidates.length < 1) { G.usedIds.clear(); candidates = pool.slice(); }

  let track = null, streamUrl = null;
  // Coba beberapa kandidat bila stream gagal diresolusi.
  const tryOrder = shuffle(candidates).slice(0, 4);
  for (const cand of tryOrder) {
    setStatus('Menyiapkan potongan lagu...');
    const url = await resolveStream(cand);
    if (token !== G.roundToken) return;
    if (url) { track = cand; streamUrl = url; break; }
  }
  if (!track || !streamUrl) {
    setStatus('Tidak bisa memuat audio lagu kali ini. Tekan "Lewati" untuk mencoba lagu lain.');
    setControls({ replay: false, hint: false, skip: true, next: false });
    G.current = null;
    return;
  }

  G.usedIds.add(track.id);
  G.current = track;
  G.options = buildOptions(track, diff.options);
  renderOptions(G.options);

  const audio = ensureAudio();
  audio.pause();
  try { audio.src = streamUrl; audio.load(); } catch (_) {}

  const clipMs = diff.clip * 1000;
  // Durasi total ronde = potongan + jeda menjawab (agar pemain tetap bisa menebak setelah klip habis)
  G.timeTotalMs = clipMs + 5000;
  G.timeLeftMs = G.timeTotalMs;
  updateTimerBar();

  let metaReady = false;
  const onMeta = () => {
    if (metaReady) return;
    metaReady = true;
    const dur = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
    // Mulai potongan di bagian tengah lagu (28%–58%) supaya tidak langsung ketahuan dari intro.
    const startAt = dur > 20 ? dur * (0.28 + Math.random() * 0.30) : 0;
    try { audio.currentTime = startAt; } catch (_) {}
    G.clipEndAt = Date.now() + clipMs;
    const p = audio.play();
    if (p && p.catch) {
      p.catch(() => {
        if (token !== G.roundToken) return;
        setStatus('Tekan "Putar Ulang Potongan" untuk memutar audio (browser butuh izin autoplay).');
      });
    }
    G.playing = true;
    setDiscSpinning(true);
    setStatus('Dengarkan potongannya, lalu pilih jawabanmu!');
    setControls({ replay: true, hint: !G.hintUsed, skip: true, next: false });
  };
  audio.onloadedmetadata = onMeta;
  audio.onerror = () => {
    if (token !== G.roundToken || G.answered) return;
    stopClip();
    setStatus('Audio lagu ini gagal dimuat. Tekan "Lewati" untuk lagu lain.');
    setControls({ replay: false, hint: !G.hintUsed && !!G.current, skip: true, next: false });
  };

  updateHud();
  clearTimer();
  G.timerId = setInterval(() => {
    if (G.answered || token !== G.roundToken) { clearTimer(); return; }
    G.timeLeftMs -= 100;
    if (G.playing && G.clipEndAt && Date.now() >= G.clipEndAt) {
      stopClip();
      setStatus('Potongan selesai. Masih ada waktu untuk menebak!');
    }
    updateTimerBar();
    if (G.timeLeftMs <= 0) {
      clearTimer();
      stopClip();
      timeUp();
    }
  }, 100);
}

function replayClip() {
  const audio = G.audio;
  if (!audio || !G.current || G.answered) return;
  try {
    const dur = isFinite(audio.duration) ? audio.duration : 0;
    if (dur > 20) audio.currentTime = dur * (0.28 + Math.random() * 0.30);
    if (window.player && typeof window.player.pause === 'function') window.player.pause();
    if (window.RushtifyLocal && typeof window.RushtifyLocal.pause === 'function') window.RushtifyLocal.pause();
    audio.play().catch(() => {});
    G.playing = true;
    G.clipEndAt = Date.now() + 10000;
    setDiscSpinning(true);
  } catch (_) {}
}

function useHint() {
  if (!G.current || G.answered || G.hintUsed) return;
  const diff = DIFFICULTY[(el('guessDifficulty') && el('guessDifficulty').value) || 'normal'] || DIFFICULTY.normal;
  G.hintUsed = true;
  // Tampilkan inisial artis pada pilihan jawaban yang bukan jawaban benar (efek petunjuk)
  const correctArtist = String(G.current.artist || '').toLowerCase();
  const wrap = el('guessOptions');
  if (wrap) {
    wrap.querySelectorAll('.guess-option').forEach((btn, idx) => {
      const opt = G.options[idx];
      const artEl = btn.querySelector('.guess-option-artist');
      if (artEl && opt) artEl.textContent = opt.artist;
      btn.classList.toggle('guess-option-hinted', String(opt && opt.artist || '').toLowerCase() === correctArtist);
    });
  }
  setStatus(`Petunjuk: artis lagu ini adalah ${G.current.artist}. (−${diff.hintCost} poin)`);
  setControls({ replay: !!G.audio, hint: false, skip: !G.answered, next: false });
}

function lockOptions(correctIndex, chosenIndex) {
  const wrap = el('guessOptions');
  if (!wrap) return;
  wrap.querySelectorAll('.guess-option').forEach((btn, idx) => {
    btn.disabled = true;
    btn.classList.remove('guess-option-hinted');
    if (idx === correctIndex) btn.classList.add('guess-option-correct');
    if (chosenIndex != null && idx === chosenIndex && idx !== correctIndex) btn.classList.add('guess-option-wrong');
    const artEl = btn.querySelector('.guess-option-artist');
    if (artEl && G.options[idx]) artEl.textContent = G.options[idx].artist;
  });
}

function finishRound({ correct, chosenIndex = null, reason = '' }) {
  if (G.answered) return;
  G.answered = true;
  clearTimer();
  stopClip();
  const diff = DIFFICULTY[(el('guessDifficulty') && el('guessDifficulty').value) || 'normal'] || DIFFICULTY.normal;
  const correctIndex = G.options.findIndex(o => G.current && o.id === G.current.id);
  lockOptions(correctIndex, chosenIndex);

  if (correct && G.current) {
    const timeBonus = Math.round(Math.max(0, G.timeLeftMs) / 1000) * 5;
    const streakBonus = Math.min(G.streak, 10) * 10;
    let gained = diff.base + timeBonus + streakBonus - (G.hintUsed ? diff.hintCost : 0);
    gained = Math.max(20, gained);
    G.score += gained;
    G.streak += 1;
    G.correctCount += 1;
    G.maxStreak = Math.max(G.maxStreak, G.streak);
    setStatus(`Benar! +${gained} poin${G.hintUsed ? ' (sudah dipotong petunjuk)' : ''}${streakBonus ? ` · bonus beruntun +${streakBonus}` : ''}`);
  } else {
    G.streak = 0;
    const ans = G.current ? `"${G.current.title}" — ${G.current.artist}` : '';
    setStatus(reason === 'time' ? `Waktu habis! Jawaban yang benar: ${ans}` : reason === 'skip' ? `Dilewati. Jawaban yang benar: ${ans}` : `Belum tepat. Jawaban yang benar: ${ans}`);
  }
  if (G.score > G.best) {
    G.best = G.score;
    try { localStorage.setItem(BEST_KEY, String(G.best)); } catch (_) {}
  }
  updateHud();
  const isLast = G.round >= TOTAL_ROUNDS;
  setControls({ replay: false, hint: false, skip: false, next: true });
  const nextBtn = el('guessNextBtn');
  if (nextBtn) nextBtn.textContent = isLast ? 'Lihat Hasil' : 'Ronde Berikutnya';
}

function onAnswer(index) {
  if (G.answered || !G.current || !G.options[index]) return;
  const correct = G.options[index].id === G.current.id;
  finishRound({ correct, chosenIndex: index });
}

function timeUp() {
  if (G.answered || !G.current) { if (!G.current) { clearTimer(); setControls({ replay: false, hint: false, skip: true, next: false }); setStatus('Tidak ada lagu yang bisa diputar. Tekan "Lewati" untuk mencoba lagi.'); } return; }
  finishRound({ correct: false, chosenIndex: null, reason: 'time' });
}

function skipRound() {
  if (!G.current) {
    // Tidak ada lagu yang termuat: langsung coba ronde baru tanpa dihitung.
    startRound();
    return;
  }
  if (G.answered) return;
  finishRound({ correct: false, chosenIndex: null, reason: 'skip' });
}

function showSummary() {
  clearTimer();
  stopClip();
  const diffKey = (el('guessDifficulty') && el('guessDifficulty').value) || 'normal';
  const prof = loadProfile();
  prof.totalPoints += G.score;
  prof.gamesPlayed += 1;
  prof.totalCorrect += G.correctCount;
  prof.bestStreak = Math.max(prof.bestStreak, G.maxStreak);
  saveProfile(prof);
  const board = loadBoard();
  board.push({
    player: getCurrentPlayerName(),
    score: G.score,
    correct: G.correctCount,
    total: TOTAL_ROUNDS,
    maxStreak: G.maxStreak,
    difficulty: diffKey,
    date: Date.now(),
  });
  board.sort((a, b) => (b.score || 0) - (a.score || 0));
  saveBoard(board);
  renderProfileBar();
  renderScoreboard();
  const tier = getRankTier(prof.totalPoints);

  const wrap = el('guessSummary');
  const optsWrap = el('guessOptions');
  if (optsWrap) optsWrap.innerHTML = '';
  setControls({ replay: false, hint: false, skip: false, next: false });
  setStatus('');
  if (!wrap) return;
  wrap.style.display = '';
  wrap.innerHTML = `
    <div class="guess-summary-title">Permainan selesai!</div>
    <div class="guess-summary-score">${G.score.toLocaleString('id-ID')} poin</div>
    <div class="guess-summary-desc">${G.correctCount}/${TOTAL_ROUNDS} benar · Streak terbaik ${G.maxStreak}x · Rekor ${G.best.toLocaleString('id-ID')} poin · Peringkat: <b>Lv. ${tier.level} ${escText(tier.name)}</b></div>
    <button type="button" class="action-btn highlight" id="guessPlayAgainBtn">Main Lagi</button>`;
  const again = el('guessPlayAgainBtn');
  if (again) again.addEventListener('click', startGame);
}

function nextRound() {
  if (G.round >= TOTAL_ROUNDS) { showSummary(); return; }
  startRound();
}

function startGame() {
  const pool = G.pool;
  if (pool && pool.length > 0) { G.usedIds.clear(); }
  G.score = 0;
  G.streak = 0;
  G.maxStreak = 0;
  G.correctCount = 0;
  G.round = 0;
  G.current = null;
  G.answered = false;
  const summary = el('guessSummary');
  if (summary) { summary.style.display = 'none'; summary.innerHTML = ''; }
  G.round = 1;
  wireLazyHooks();
  updateHud();
  startRound();
}

// Saat jawaban benar/salah & klik berikutnya, ronde bertambah di sini.
function advanceRound() {
  if (!G.answered) return;
  G.round = Math.min(G.round + 1, TOTAL_ROUNDS + 1);
  if (G.round > TOTAL_ROUNDS) { showSummary(); return; }
  startRound();
}

// --- Hook global -----------------------------------------------------------
function wireLazyHooks() {
  if (!G.playerHooked && window.player) {
    G.playerHooked = true;
    try {
      const mainAudio = window.player.audio;
      if (mainAudio && mainAudio.addEventListener) {
        mainAudio.addEventListener('play', () => {
          if (G.playing) { stopClip(); if (el('guessReplayBtn')) el('guessReplayBtn').disabled = false; }
        });
      }
    } catch (_) {}
  }
  if (!G.viewHooked) {
    let tries = 0;
    const hook = () => {
      if (typeof window.switchView === 'function' && !window.switchView.__guessWrapped) {
        const orig = window.switchView;
        const wrapped = function (view, ...rest) {
          if (view !== 'guess') { clearTimer(); stopClip(); }
          if (view === 'local' && window.RushtifyLocal && typeof window.RushtifyLocal.onShow === 'function') {
            try { window.RushtifyLocal.onShow(); } catch (_) {}
          }
          return orig.call(this, view, ...rest);
        };
        wrapped.__guessWrapped = true;
        window.switchView = wrapped;
        G.viewHooked = true;
      } else if (tries++ < 40) {
        setTimeout(hook, 250);
      }
    };
    hook();
  }
}

function wireUi() {
  if (G.wired) return;
  G.wired = true;
  loadBest();
  renderProfileBar();
  renderScoreboard();
  updateHud();
  const boardFilter = el('guessBoardFilter');
  if (boardFilter) boardFilter.addEventListener('change', () => renderScoreboard(boardFilter.value));
  const resetBoardBtn = el('guessResetBoardBtn');
  if (resetBoardBtn) resetBoardBtn.addEventListener('click', () => {
    if (!confirm('Reset semua riwayat papan skor Tebak Lagu?')) return;
    saveBoard([]);
    renderScoreboard();
  });
  const startBtn = el('guessStartBtn');
  if (startBtn) startBtn.addEventListener('click', () => { wireLazyHooks(); startGame(); });
  const replay = el('guessReplayBtn');
  if (replay) replay.addEventListener('click', replayClip);
  const hint = el('guessHintBtn');
  if (hint) hint.addEventListener('click', useHint);
  const skip = el('guessSkipBtn');
  if (skip) skip.addEventListener('click', skipRound);
  const next = el('guessNextBtn');
  if (next) next.addEventListener('click', advanceRound);
  const diff = el('guessDifficulty');
  if (diff) diff.addEventListener('change', () => {
    if (G.round > 0 && G.round <= TOTAL_ROUNDS) showToast('Tingkat kesulitan baru berlaku saat mulai main lagi');
  });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireUi);
else wireUi();

window.RushtifyGuess = {
  startGame,
  stop() { clearTimer(); stopClip(); },
  state: G,
};
