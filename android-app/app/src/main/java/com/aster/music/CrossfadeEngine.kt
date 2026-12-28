package com.aster.music

import android.content.Context
import android.os.Handler
import android.os.SystemClock
import androidx.media3.common.C
import androidx.media3.common.Player
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import kotlin.math.cos
import kotlin.math.sin

/**
 * Mesin crossfade equal-power (dipisah dari RushtifyMediaService).
 *
 * Prinsip anti-jeda sepersekian detik:
 * - Bridge player (lagu berikutnya) TIDAK dimatikan saat handoff. Ia terus
 *   berbunyi sampai player utama benar-benar READY + playing di lagu yang
 *   sama, baru bridge dilepas. Jadi tidak ada momen senyap di antara lagu.
 * - Bila player utama berpindah lagu sendiri tepat waktu (AUTO), bridge
 *   langsung dilepas dan volume utama dipulihkan (tanpa seek ulang).
 * - Seek manual / pause di tengah fade membatalkan blend dengan bersih.
 */
class CrossfadeEngine(
    private val context: Context,
    private val handler: Handler,
    private val playerSupplier: () -> ExoPlayer?,
    private val configSupplier: () -> AudioEngineConfig,
    private val lufsSupplier: () -> Double,
) {
    var cacheFactory: CacheDataSource.Factory? = null

    var isInProgress: Boolean = false
        private set
    var handoffPending: Boolean = false
        private set

    private var armed: Boolean = false
    private var bridge: ExoPlayer? = null
    private var bridgeCheck: Runnable? = null
    private var targetIndex: Int = C.INDEX_UNSET
    private var startMs: Long = 0L
    private var durMs: Long = 5000L
    private var readyStarted: Boolean = false

    private val ramp = object : Runnable {
        override fun run() {
            if (!isInProgress) return
            val cp = bridge ?: run {
                cancel(restoreVol = true)
                return
            }
            val p = playerSupplier() ?: return
            val nowMs = SystemClock.elapsedRealtime()
            if (!readyStarted) {
                if (cp.playbackState == Player.STATE_READY || (nowMs - startMs) >= 2500L) {
                    readyStarted = true
                    startMs = nowMs
                } else {
                    handler.postDelayed(this, 25L)
                    return
                }
            }
            val elapsed = (nowMs - startMs).coerceAtLeast(0L)
            val progress = (elapsed.toFloat() / durMs.coerceAtLeast(1000L)).coerceIn(0f, 1f)
            val theta = progress * (Math.PI / 2.0)
            // Equal-power trigonometric blend: musik lama melemah halus, musik baru naik halus tanpa jeda
            p.volume = cos(theta).toFloat().coerceIn(0f, 1f)
            cp.volume = sin(theta).toFloat().coerceIn(0f, 1f)

            val outgoingEnded = p.playbackState == Player.STATE_ENDED
            val outgoingSilent = readyStarted && progress >= 0.45f && lufsSupplier() < -44.0
            if (progress >= 1f || outgoingEnded || outgoingSilent) {
                finishHandoff()
                return
            }
            handler.postDelayed(this, 25L)
        }
    }

    fun start(nextIndex: Int, durationMs: Long) {
        if (isInProgress || handoffPending) return
        val p = playerSupplier() ?: return
        val factory = cacheFactory ?: return
        if (nextIndex !in 0 until p.mediaItemCount) return
        val nextItem = p.getMediaItemAt(nextIndex)
        val dur = durationMs.coerceIn(1000L, 20000L)
        try {
            val cp = ExoPlayer.Builder(context)
                .setMediaSourceFactory(DefaultMediaSourceFactory(factory))
                .setHandleAudioBecomingNoisy(false)
                .setWakeMode(C.WAKE_MODE_NETWORK)
                .build()
            cp.volume = 0f
            cp.skipSilenceEnabled = configSupplier().silenceSkip
            cp.setMediaItem(nextItem)
            cp.prepare()
            cp.play()
            bridge = cp
            targetIndex = nextIndex
            durMs = dur
            startMs = SystemClock.elapsedRealtime()
            readyStarted = false
            isInProgress = true
            armed = true
            handler.removeCallbacks(ramp)
            handler.postDelayed(ramp, 50L)
        } catch (_: Throwable) {
            cancel(restoreVol = true)
        }
    }

    fun cancel(restoreVol: Boolean = true) {
        handler.removeCallbacks(ramp)
        stopBridgeCheck()
        isInProgress = false
        handoffPending = false
        readyStarted = false
        targetIndex = C.INDEX_UNSET
        armed = false
        releaseBridge()
        if (restoreVol) {
            try { playerSupplier()?.volume = 1f } catch (_: Throwable) {}
        }
    }

    fun release() {
        cancel(restoreVol = false)
    }

    /**
     * Dipanggil progressTicker service. Mengembalikan true bila ticker kilo
     * perlu jalan cepat (500 ms) karena fade sudah dekat.
     */
    fun tick(player: ExoPlayer): Boolean {
        val cfg = configSupplier()
        val dur = player.duration
        val pos = player.currentPosition
        if (dur <= 0L) return false
        val remain = dur - pos
        val cfMs = if (cfg.automix && cfg.crossfadeSeconds > 0) (cfg.crossfadeSeconds * 1000L).coerceIn(1000L, 20000L) else 0L
        val fast = cfMs > 0L && remain <= cfMs + 3000L
        if (cfMs > 0L && !isInProgress && !handoffPending && dur > cfMs + 4000L && remain in 300L..cfMs && player.hasNextMediaItem()) {
            start(player.nextMediaItemIndex, remain)
        } else if (!isInProgress && !handoffPending && armed && pos < 2000L) {
            armed = false
            player.volume = 1f
        }
        return fast
    }

    /** Player utama pindah lagu sendiri (AUTO) saat bridge aktif: lepas bridge, pulihkan volume, tanpa seek. */
    fun onAutoTransition(player: ExoPlayer) {
        handler.removeCallbacks(ramp)
        stopBridgeCheck()
        isInProgress = false
        handoffPending = false
        readyStarted = false
        targetIndex = C.INDEX_UNSET
        releaseBridge()
        try {
            player.volume = 1f
            player.play()
        } catch (_: Throwable) {}
    }

    private fun finishHandoff() {
        val cp = bridge ?: return
        val p = playerSupplier() ?: return
        val pos = cp.currentPosition.coerceAtLeast(0L)
        val idx = targetIndex
        isInProgress = false
        handoffPending = true
        handler.removeCallbacks(ramp)
        if (idx in 0 until p.mediaItemCount) {
            p.seekTo(idx, pos)
        }
        p.volume = 1f
        p.play()
        // Bridge tetap berbunyi sampai player utama benar-benar playing;
        // periksa tiap 100 ms, maks 3 detik sebagai pengaman.
        val deadline = SystemClock.elapsedRealtime() + 3000L
        val check = object : Runnable {
            override fun run() {
                if (!handoffPending) return
                val mainPlaying = p.playbackState == Player.STATE_READY && p.isPlaying
                val timedOut = SystemClock.elapsedRealtime() >= deadline
                if (mainPlaying || timedOut) {
                    releaseBridge()
                    handoffPending = false
                    bridgeCheck = null
                    return
                }
                handler.postDelayed(this, 100L)
            }
        }
        bridgeCheck = check
        handler.postDelayed(check, 100L)
    }

    private fun releaseBridge() {
        try { bridge?.stop() } catch (_: Throwable) {}
        try { bridge?.release() } catch (_: Throwable) {}
        bridge = null
    }

    private fun stopBridgeCheck() {
        bridgeCheck?.let { handler.removeCallbacks(it) }
        bridgeCheck = null
    }
}
