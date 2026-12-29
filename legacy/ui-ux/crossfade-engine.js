// crossfade-engine.js — Mesin crossfade gapless web (dipisah dari player-core.js).
//
// Prinsip anti-jeda sepersekian detik:
// - Deck kedua ("bridge") TIDAK dimatikan saat handoff. Ia terus berbunyi
//   sampai elemen utama benar-benar memutar lagu yang sama ('playing'),
//   baru bridge dilepas. Jadi tidak ada momen senyap di antara dua lagu.
// - Ramp dimulai hanya setelah bridge siap (canplay) atau maks 2,5 dtk,
//   sama seperti mesin native Kotlin.
// - Saat pengguna pause/skip di tengah fade, cancelCrossfade() mengembalikan
//   volume dan mematikan bridge agar tidak ada audio ganda yang tertinggal.

const FADE_STEP_MS = 25;
const BRIDGE_READY_WAIT_MS = 2500;
const BRIDGE_SAFETY_MS = 3500;

function avgEnergy(player) {
  if (!player.analyser) return null;
  try {
    const bins = new Uint8Array(player.analyser.frequencyBinCount);
    player.analyser.getByteFrequencyData(bins);
    let sum = 0;
    for (let i = 0; i < bins.length; i++) sum += bins[i];
    return bins.length ? sum / bins.length : null;
  } catch (_) {
    return null;
  }
}

export function cancelCrossfade(player) {
  if (!player.crossfading && !player._cfHandoffPending && !player._crossfadeTimer) return;
  if (player._crossfadeTimer) {
    clearInterval(player._crossfadeTimer);
    player._crossfadeTimer = null;
  }
  if (player._cfBridgeCleanup) {
    try { player._cfBridgeCleanup(); } catch (_) {}
    player._cfBridgeCleanup = null;
  }
  try { player.crossfadeDeck.pause(); } catch (_) {}
  try { player.crossfadeDeck.currentTime = 0; } catch (_) {}
  try { player.crossfadeDeck.volume = 1; } catch (_) {}
  const vol = player.isMuted ? 0 : (player.lastVolume || (player.audio && player.audio.volume) || 0.9);
  try { player.audio.volume = vol; } catch (_) {}
  player.crossfading = false;
  player._cfHandoffPending = false;
}

function finishHandoff(player, upcoming, nextUrl, initialVol) {
  const bridge = player.crossfadeDeck;
  const main = player.audio;
  const handoffTime = bridge.currentTime || 0;

  player._cfHandoffPending = true;
  player.queueIndex = upcoming.index;
  player.currentTrack = player.cleanTrack(upcoming.track);
  if (player.currentTrack.id) player.sessionPlayedIds.add(player.currentTrack.id);
  player.recordTrackPlay(player.currentTrack);
  player.submitListenBrainz(player.currentTrack, 'playing_now');
  player.onTrackChange(player.currentTrack);
  player.onQueueUpdate(player.queue, player.queueIndex);
  player.updateMediaSession(player.currentTrack);
  player.savePersistentQueue(false);

  let settled = false;
  let safetyTimer = null;

  function cleanup() {
    main.removeEventListener('canplay', onReady);
    main.removeEventListener('playing', settle);
    main.removeEventListener('error', onMainError);
    if (safetyTimer) { clearTimeout(safetyTimer); safetyTimer = null; }
    if (player._cfBridgeCleanup === settleCleanup) player._cfBridgeCleanup = null;
  }

  function settleCleanup() {
    if (settled) return;
    settled = true;
    cleanup();
    try { bridge.pause(); } catch (_) {}
  }

  function settle() {
    if (settled) return;
    settled = true;
    cleanup();
    try { bridge.pause(); } catch (_) {}
    try { main.volume = initialVol; } catch (_) {}
    player._cfHandoffPending = false;
    player.crossfading = false;
    try { player.preloadNextInQueue(); } catch (_) {}
  }

  function onMainError() {
    // Elemen utama gagal memuat URL yang sama dengan bridge: coba putar ulang
    // sekali; bridge tetap berbunyi sebagai jembatan sampai settle.
    if (!settled) {
      try { const pr = main.play(); if (pr && pr.catch) pr.catch(() => {}); } catch (_) {}
    }
  }

  function onReady() {
    if (settled) return;
    try {
      if (Math.abs((main.currentTime || 0) - handoffTime) > 0.05) main.currentTime = handoffTime;
    } catch (_) {}
    try { const pr = main.play(); if (pr && pr.catch) pr.catch(() => {}); } catch (_) {}
  }

  player._cfBridgeCleanup = settleCleanup;
  main.addEventListener('canplay', onReady);
  main.addEventListener('playing', settle);
  main.addEventListener('error', onMainError);

  // Bridge sudah berbunyi di level penuh; elemen utama mulai dari senyap dan
  // hanya naik ke level normal setelah benar-benar playing (settle).
  try { main.volume = 0; } catch (_) {}
  main.src = nextUrl;
  try { main.load(); } catch (_) {}
  safetyTimer = setTimeout(settle, BRIDGE_SAFETY_MS);
}

function startRamp(player, upcoming, nextUrl, initialVol, xSec) {
  const steps = Math.max(20, Math.round((xSec * 1000) / FADE_STEP_MS));
  let step = 0;
  if (player._crossfadeTimer) clearInterval(player._crossfadeTimer);
  player._crossfadeTimer = setInterval(() => {
    step++;
    const progress = Math.min(1, step / steps);
    // Equal-power trigonometric blend: lagu lama melemah, lagu baru naik halus
    const theta = progress * (Math.PI / 2);
    player.audio.volume = Math.max(0, initialVol * Math.cos(theta));
    player.crossfadeDeck.volume = Math.min(initialVol, initialVol * Math.sin(theta));

    const avgEnergyNow = progress >= 0.45 ? avgEnergy(player) : null;
    const silentTailCut = avgEnergyNow !== null && avgEnergyNow < 3;
    if (progress >= 1 || silentTailCut || !player.isPlaying) {
      clearInterval(player._crossfadeTimer);
      player._crossfadeTimer = null;
      if (!player.isPlaying) {
        cancelCrossfade(player);
        return;
      }
      finishHandoff(player, upcoming, nextUrl, initialVol);
    }
  }, FADE_STEP_MS);
}

export async function crossfadeTrigger(player, curSec, durSec) {
  if (player.hybrid) return;
  if (!durSec || durSec <= 8 || player.crossfading || player._cfHandoffPending) return;
  const remaining = durSec - curSec;
  const upcoming = player.getUpcomingTrackInfo();
  if (!upcoming) return;

  const rawX = player.settings.crossfadeSeconds !== undefined
    ? player.settings.crossfadeSeconds
    : (player.settings.crossfadeDuration !== undefined ? player.settings.crossfadeDuration : 15);
  const xSec = Math.max(0, Math.min(20, Number(rawX) || 0));

  // Pre-warm secondary deck before end for 0ms Gapless / Crossfade readiness
  if (remaining <= Math.max(12, xSec + 6) && player._prewarmedTrackId !== upcoming.track.id) {
    player._prewarmedTrackId = upcoming.track.id;
    player.resolveTrackUrlFast(upcoming.track).then(url => {
      if (url && player._prewarmedTrackId === upcoming.track.id && !player.crossfading) {
        player.crossfadeDeck.src = url;
        player.crossfadeDeck.load();
      }
    }).catch(() => {});
  }

  const avgEnergyPre = remaining <= 18 ? avgEnergy(player) : (curSec < 10 ? avgEnergy(player) : null);
  if (player.settings.skipSilenceEnabled !== false && avgEnergyPre !== null && avgEnergyPre < 3) {
    player._silentTickCount = (player._silentTickCount || 0) + 1;
    if (player._silentTickCount >= 2) {
      if (curSec >= 0.5 && curSec < 10 && durSec > 20) {
        player.audio.currentTime = Math.min(durSec - 1, curSec + 1.2);
        player._silentTickCount = 0;
        return;
      }
      if (durSec > 20 && remaining <= 18 && remaining > 0.6 && xSec <= 0) {
        player._silentTickCount = 0;
        player.next(false);
        return;
      }
    }
  } else {
    player._silentTickCount = 0;
  }
  const earlyTrailingSilence = player.settings.skipSilenceEnabled !== false && avgEnergyPre !== null && avgEnergyPre < 3 && remaining > 0.6 && remaining <= 18 && durSec > 20;
  if (xSec <= 0 || durSec <= xSec + 4 || (!earlyTrailingSilence && remaining > xSec) || remaining <= 0.2) return;

  player.crossfading = true;
  const initialVol = player.isMuted ? 0 : (player.audio.volume || 0.9);
  const nextUrl = player.crossfadeDeck.src && player._prewarmedTrackId === upcoming.track.id
    ? player.crossfadeDeck.src
    : await player.resolveTrackUrlFast(upcoming.track);

  if (!nextUrl || !player.isPlaying) {
    player.crossfading = false;
    return;
  }

  if (player.crossfadeDeck.src !== nextUrl) {
    player.crossfadeDeck.src = nextUrl;
  }
  try { player.crossfadeDeck.currentTime = 0; } catch (_) {}
  player.crossfadeDeck.volume = 0;
  try { const pr = player.crossfadeDeck.play(); if (pr && pr.catch) pr.catch(() => {}); } catch (_) {}

  // Tunggu bridge benar-benar bisa didengar (atau maks 2,5 dtk) sebelum ramp
  // dimulai; selama menunggu, lagu lama tetap di volume penuh.
  const waitStarted = Date.now();
  const waitReady = () => {
    if (!player.crossfading) return;
    const ready = player.crossfadeDeck.readyState >= 3;
    const timedOut = Date.now() - waitStarted >= BRIDGE_READY_WAIT_MS;
    if (ready || timedOut) {
      if (!player.isPlaying) { cancelCrossfade(player); return; }
      startRamp(player, upcoming, nextUrl, initialVol, xSec);
    } else {
      setTimeout(waitReady, 100);
    }
  };
  setTimeout(waitReady, 100);
}

export function attachCrossfadeEngine(player) {
  player._cfHandoffPending = false;
  player._cfCancelCrossfade = () => cancelCrossfade(player);
}
