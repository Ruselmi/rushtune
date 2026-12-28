package com.aster.music.ui

import android.content.ComponentName
import android.content.Context
import android.media.audiofx.BassBoost
import android.media.audiofx.Equalizer
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionToken
import com.aster.music.RushtifyMediaService
import com.aster.music.RushtifyWidgetHelper
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Penghubung UI Compose dengan ExoPlayer di RushtifyMediaService (proses :audio)
 * lewat MediaController. Semua state yang dibaca UI berupa Compose State.
 */
class PlaybackHolder(private val context: Context) {

    companion object {
        private const val TAG = "RushTune"
    }

    private val main = Handler(Looper.getMainLooper())
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var controller: MediaController? = null
    private var released = false
    private var inForeground = true
    private var highPrecisionSync = false
    private var endHandled = false
    private var lastWidgetKey = ""
    private var lastRecordedTrackId = ""
    private var pendingPlay: Pair<List<Track>, Int>? = null

    var ready by mutableStateOf(false); private set
    var favoriteIds by mutableStateOf<Set<String>>(emptySet()); private set
    var playing by mutableStateOf(false); private set
    var playWhenReady by mutableStateOf(false); private set
    var buffering by mutableStateOf(false); private set
    var positionMs by mutableStateOf(0L); private set
    var durationMs by mutableStateOf(0L); private set
    var bufferedMs by mutableStateOf(0L); private set
    var index by mutableStateOf(-1); private set
    var queue by mutableStateOf<List<Track>>(emptyList()); private set
    var track by mutableStateOf<Track?>(null); private set
    var repeatMode by mutableStateOf("off"); private set
    var shuffle by mutableStateOf(false); private set
    var error by mutableStateOf<String?>(null); private set
    var autoRadio by mutableStateOf(true)
    var playbackSpeed by mutableStateOf(1.0f); private set
    var sleepRemainingSec by mutableStateOf(0); private set
    var sleepAtTrackEnd by mutableStateOf(false); private set
    var eqPreset by mutableStateOf("Flat"); private set
    var eqBands by mutableStateOf(listOf(0, 0, 0, 0, 0)); private set
    var bassStrength by mutableStateOf(0); private set

    private var equalizer: Equalizer? = null
    private var bassBoost: BassBoost? = null
    private var lastAudioSessionId = 0

    // SessionId audio dari proses :audio (Tahap 2: tidak lagi baca static lintas proses)
    @Volatile private var fetchedSessionId = 0
    @Volatile private var sessionFetchInFlight = false

    private fun fetchSessionIdAsync() {
        if (sessionFetchInFlight || released) return
        val c = controller ?: return
        sessionFetchInFlight = true
        try {
            val fut = c.sendCustomCommand(
                SessionCommand("com.rushtune.GET_AUDIO_STATUS", Bundle()),
                Bundle()
            )
            fut.addListener({
                sessionFetchInFlight = false
                if (released) return@addListener
                try {
                    val sid = fut.get().extras?.getInt("sessionId", 0) ?: 0
                    if (sid > 0 && sid != fetchedSessionId) {
                        fetchedSessionId = sid
                        ensureAudioFx()
                    }
                } catch (_: Throwable) {}
            }, ContextCompat.getMainExecutor(context))
        } catch (_: Throwable) {
            sessionFetchInFlight = false
        }
    }

    private val sleepTicker = object : Runnable {
        override fun run() {
            if (released || sleepRemainingSec <= 0) return
            sleepRemainingSec = (sleepRemainingSec - 1).coerceAtLeast(0)
            if (sleepRemainingSec == 0) {
                try { controller?.pause() } catch (_: Throwable) {}
            } else {
                main.postDelayed(this, 1000L)
            }
        }
    }

    private val listener = object : Player.Listener {
        override fun onEvents(player: Player, events: Player.Events) {
            if (released) return
            sync(player, checkQueue = true)
            if (events.containsAny(Player.EVENT_PLAYER_ERROR)) {
                error = player.playerError?.let { it.errorCodeName + ": " + (it.message ?: "pemutaran gagal") }
            }
        }

        override fun onPlayerError(error: PlaybackException) {
            if (released) return
            this@PlaybackHolder.error = error.errorCodeName + ": " + (error.message ?: "pemutaran gagal")
        }
    }

    private val ticker = object : Runnable {
        override fun run() {
            if (released || !inForeground) return
            controller?.let { sync(it, checkQueue = false) }
            updateTicker()
        }
    }

    fun setForeground(active: Boolean) {
        inForeground = active
        if (active) {
            controller?.let { sync(it, checkQueue = true) }
            updateTicker()
        } else {
            main.removeCallbacks(ticker)
        }
    }

    fun setHighPrecisionSync(enabled: Boolean) {
        highPrecisionSync = enabled
        updateTicker()
    }

    private fun updateTicker() {
        main.removeCallbacks(ticker)
        if (!released && inForeground && playing) {
            val interval = if (highPrecisionSync) 150L else 500L
            main.postDelayed(ticker, interval)
        }
    }

    init {
        try {
            val token = SessionToken(context, ComponentName(context, RushtifyMediaService::class.java))
            val future = MediaController.Builder(context, token).buildAsync()
            future.addListener({
                if (released) {
                    try { MediaController.releaseFuture(future) } catch (_: Throwable) {}
                    return@addListener
                }
                try {
                    val c = future.get()
                    controller = c
                    c.addListener(listener)
                    ready = true
                    sync(c, checkQueue = true)
                    updateTicker()
                    refreshFavorites()
                    // Permintaan putar yang masuk sebelum service siap dijalankan sekarang.
                    pendingPlay?.let { (tracks, idx) ->
                        pendingPlay = null
                        playTracks(tracks, idx)
                    }
                } catch (t: Throwable) {
                    Log.w(TAG, "PlaybackHolder: MediaController gagal terhubung: ${t.message}")
                    error = "Service audio belum siap"
                }
            }, ContextCompat.getMainExecutor(context))
        } catch (t: Throwable) {
            Log.w(TAG, "PlaybackHolder init: ${t.message}")
        }
    }

    // ---------- perintah ----------

    fun refreshFavorites() {
        scope.launch {
            try {
                favoriteIds = EngineApi.favorites().map { it.key }.toSet()
            } catch (_: Throwable) {}
        }
    }

    fun isFavorite(t: Track?): Boolean = t != null && favoriteIds.contains(t.key)

    fun toggleFavorite(t: Track) {
        val adding = !favoriteIds.contains(t.key)
        favoriteIds = if (adding) favoriteIds + t.key else favoriteIds - t.key
        scope.launch {
            try {
                EngineApi.toggleFavorite(t, adding)
            } catch (_: Throwable) {}
        }
    }

    fun enqueueNext(t: Track) {
        val c = controller ?: return
        val item = buildItem(t)
        if (c.mediaItemCount == 0) {
            playTracks(listOf(t), 0)
            return
        }
        val pos = (c.currentMediaItemIndex + 1).coerceIn(0, c.mediaItemCount)
        c.addMediaItem(pos, item)
        sync(c, checkQueue = true)
    }

    fun playTracks(tracks: List<Track>, startIndex: Int = 0) {
        if (tracks.isEmpty()) return
        val idx = startIndex.coerceIn(0, tracks.size - 1)
        val c = controller
        if (c == null) {
            // Service audio belum terhubung: simpan permintaan agar tidak "tap tanpa reaksi".
            pendingPlay = tracks to idx
            queue = tracks
            index = idx
            track = tracks[idx]
            return
        }
        pendingPlay = null
        error = null
        endHandled = false
        val items = tracks.map { buildItem(it) }
        queue = tracks
        index = idx
        track = tracks[idx]
        c.setMediaItems(items, idx, 0L)
        c.prepare()
        c.play()
        sync(c, checkQueue = true)
    }

    /** Putar antrean yang sama mulai dari indeks tertentu (dipakai daftar Antrean). */
    fun playAt(i: Int) {
        val c = controller ?: return
        if (i < 0 || i >= c.mediaItemCount) return
        error = null
        c.seekTo(i, 0L)
        c.prepare()
        c.play()
    }

    fun toggle() {
        val c = controller ?: return
        if (c.playWhenReady && c.playbackState != Player.STATE_ENDED && c.playbackState != Player.STATE_IDLE) {
            c.pause()
        } else {
            when (c.playbackState) {
                Player.STATE_IDLE -> c.prepare()
                Player.STATE_ENDED -> if (c.mediaItemCount > 0) c.seekTo(0, 0L)
            }
            c.play()
        }
    }

    fun next() {
        val c = controller ?: return
        if (c.hasNextMediaItem()) c.seekToNextMediaItem()
        else if (c.mediaItemCount > 0) { c.seekTo(0, 0L); c.play() }
    }

    fun prev() {
        val c = controller ?: return
        if (c.currentPosition > 3000L || !c.hasPreviousMediaItem()) c.seekTo(0L)
        else c.seekToPreviousMediaItem()
    }

    fun seekTo(ms: Long) {
        val c = controller ?: return
        c.seekTo(ms.coerceAtLeast(0L))
        positionMs = ms.coerceAtLeast(0L)
    }

    fun toggleShuffle() {
        val c = controller ?: return
        c.shuffleModeEnabled = !c.shuffleModeEnabled
        sync(c)
    }

    fun cycleRepeat() {
        val c = controller ?: return
        c.repeatMode = when (c.repeatMode) {
            Player.REPEAT_MODE_OFF -> Player.REPEAT_MODE_ALL
            Player.REPEAT_MODE_ALL -> Player.REPEAT_MODE_ONE
            else -> Player.REPEAT_MODE_OFF
        }
        sync(c)
    }

    fun setVolume(v: Float) {
        controller?.volume = v.coerceIn(0f, 1f)
    }

    fun volume(): Float = controller?.volume ?: 1f

    fun setSpeed(speed: Float) {
        val s = speed.coerceIn(0.5f, 2.0f)
        playbackSpeed = s
        try { controller?.setPlaybackSpeed(s) } catch (_: Throwable) {}
    }

    fun setSleepTimerMinutes(min: Int) {
        main.removeCallbacks(sleepTicker)
        sleepAtTrackEnd = false
        if (min <= 0) {
            sleepRemainingSec = 0
            return
        }
        sleepRemainingSec = min * 60
        main.postDelayed(sleepTicker, 1000L)
    }

    fun setSleepEndOfTrack() {
        main.removeCallbacks(sleepTicker)
        sleepRemainingSec = 0
        sleepAtTrackEnd = true
    }

    fun cancelSleepTimer() {
        main.removeCallbacks(sleepTicker)
        sleepRemainingSec = 0
        sleepAtTrackEnd = false
    }

    private fun ensureAudioFx() {
        val sid = fetchedSessionId
        if (sid <= 0) {
            fetchSessionIdAsync()
            return
        }
        if (sid == lastAudioSessionId) return
        lastAudioSessionId = sid
        try { equalizer?.release() } catch (_: Throwable) {}
        try { bassBoost?.release() } catch (_: Throwable) {}
        try {
            equalizer = Equalizer(0, sid).apply { enabled = true }
            bassBoost = BassBoost(0, sid).apply { enabled = true }
            applyEqToHardware()
            bassBoost?.setStrength(bassStrength.toShort())
        } catch (_: Throwable) {
            equalizer = null
            bassBoost = null
        }
    }

    private fun applyEqToHardware() {
        val eq = equalizer ?: return
        try {
            val range = eq.bandLevelRange
            val minMb = range[0].toInt()
            val maxMb = range[1].toInt()
            val count = minOf(eq.numberOfBands.toInt(), eqBands.size)
            for (i in 0 until count) {
                val targetMb = (eqBands[i] * 100).coerceIn(minMb, maxMb)
                eq.setBandLevel(i.toShort(), targetMb.toShort())
            }
        } catch (_: Throwable) {}
    }

    fun setEqBand(index: Int, db: Int) {
        if (index !in 0..4) return
        val mutable = eqBands.toMutableList()
        mutable[index] = db.coerceIn(-12, 12)
        eqBands = mutable
        eqPreset = "Custom"
        ensureAudioFx()
        applyEqToHardware()
    }

    fun applyEqPreset(name: String) {
        eqPreset = name
        eqBands = when (name) {
            "Bass Boost" -> listOf(7, 4, 0, 1, 2)
            "Pop" -> listOf(-1, 2, 4, 3, 1)
            "Rock" -> listOf(5, 3, -1, 3, 5)
            "Vocal" -> listOf(-2, 0, 4, 4, 1)
            "Jazz" -> listOf(3, 1, -1, 2, 4)
            "Studio" -> listOf(1, 0, 0, 2, 3)
            else -> listOf(0, 0, 0, 0, 0)
        }
        bassStrength = if (name == "Bass Boost") 700 else if (name == "Rock") 350 else 0
        ensureAudioFx()
        applyEqToHardware()
        try { bassBoost?.setStrength(bassStrength.toShort()) } catch (_: Throwable) {}
    }

    fun setBass(strength: Int) {
        bassStrength = strength.coerceIn(0, 1000)
        ensureAudioFx()
        try { bassBoost?.setStrength(bassStrength.toShort()) } catch (_: Throwable) {}
    }

    fun release() {
        released = true
        main.removeCallbacks(ticker)
        main.removeCallbacks(sleepTicker)
        scope.cancel()
        try { equalizer?.release() } catch (_: Throwable) {}
        try { bassBoost?.release() } catch (_: Throwable) {}
        equalizer = null
        bassBoost = null
        try {
            controller?.removeListener(listener)
            controller?.release()
        } catch (_: Throwable) {}
        controller = null
    }

    // ---------- internal ----------

    private fun sync(c: Player, checkQueue: Boolean = true) {
        if (released) return
        val wasPlaying = playing
        playing = c.isPlaying
        playWhenReady = c.playWhenReady
        val state = c.playbackState
        buffering = state == Player.STATE_BUFFERING
        val d = c.duration
        durationMs = if (d == C.TIME_UNSET || d < 0L) 0L else d
        val pos = c.currentPosition.coerceAtLeast(0L)
        if (pos != positionMs) positionMs = pos
        bufferedMs = c.bufferedPosition.coerceAtLeast(0L)
        repeatMode = when (c.repeatMode) {
            Player.REPEAT_MODE_ONE -> "one"
            Player.REPEAT_MODE_ALL -> "all"
            else -> "off"
        }
        shuffle = c.shuffleModeEnabled

        if (checkQueue || c.mediaItemCount != queue.size) {
            val items = ArrayList<MediaItem>(c.mediaItemCount)
            for (i in 0 until c.mediaItemCount) {
                items.add(c.getMediaItemAt(i))
            }
            val q = queue
            var same = items.size == q.size
            if (same) {
                for (i in items.indices) {
                    val md = items[i].mediaMetadata
                    if ((md.extras?.getString("id") ?: items[i].mediaId) != q[i].id) { same = false; break }
                }
            }
            if (!same) queue = items.map { trackFromItem(it) }
        }

        index = c.currentMediaItemIndex
        val cur = c.currentMediaItem
        track = when {
            cur != null -> trackFromItem(cur)
            else -> null
        }

        if (playing != wasPlaying) {
            updateTicker()
        }

        // Perbarui widget & catat riwayat putar saat lagu berubah.
        val t = track
        if (t != null) {
            val key = t.id + "|" + t.title + "|" + playing
            if (key != lastWidgetKey) {
                lastWidgetKey = key
                try { RushtifyWidgetHelper.saveState(context, playing, t.title, t.artist) } catch (_: Throwable) {}
            }
            if (playing && t.id.isNotBlank() && t.title.isNotBlank() && t.id != lastRecordedTrackId) {
                lastRecordedTrackId = t.id
                scope.launch {
                    try { EngineApi.recordHistory(t) } catch (_: Throwable) {}
                }
            }
        }

        // Akhir antrean natural → Sleep Timer atau Auto-Radio.
        if (state == Player.STATE_ENDED) {
            if (!endHandled) {
                endHandled = true
                if (sleepAtTrackEnd) {
                    sleepAtTrackEnd = false
                    try { c.pause() } catch (_: Throwable) {}
                } else if (autoRadio) {
                    startAutoRadio()
                }
            }
        } else {
            endHandled = false
        }
    }

    private fun startAutoRadio() {
        scope.launch {
            try {
                val list = EngineApi.radio()
                if (!released && list.isNotEmpty()) playTracks(list, 0)
            } catch (t: Throwable) {
                Log.w(TAG, "Auto-Radio gagal: ${t.message}")
            }
        }
    }

    private fun buildItem(t: Track): MediaItem {
        val extras = Bundle().apply {
            putString("id", t.id)
            putString("thumbnail", t.thumbnail)
            putString("duration", t.duration)
        }
        val md = MediaMetadata.Builder()
            .setTitle(t.title)
            .setArtist(t.artist)
            .setMediaType(MediaMetadata.MEDIA_TYPE_MUSIC)
            .setIsPlayable(true)
            .setIsBrowsable(false)
            .setExtras(extras)
            .apply { if (t.thumbnail.startsWith("http")) setArtworkUri(Uri.parse(t.thumbnail)) }
            .build()
        return MediaItem.Builder()
            .setMediaId(t.id.ifBlank { t.title })
            .setUri(EngineApi.audioUrl(t))
            .setMediaMetadata(md)
            .build()
    }

    private fun trackFromItem(item: MediaItem): Track {
        val md = item.mediaMetadata
        val ex = md.extras
        return Track(
            id = ex?.getString("id")?.takeIf { it.isNotBlank() } ?: item.mediaId,
            title = md.title?.toString().orEmpty().ifBlank { "Tanpa Judul" },
            artist = md.artist?.toString().orEmpty().ifBlank { "RushTune" },
            thumbnail = ex?.getString("thumbnail") ?: md.artworkUri?.toString().orEmpty(),
            duration = ex?.getString("duration") ?: ""
        )
    }
}
