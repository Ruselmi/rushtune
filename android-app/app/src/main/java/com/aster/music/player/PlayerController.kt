package com.aster.music.player

import android.content.ComponentName
import android.content.Context
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.aster.music.RushtifyMediaService
import com.aster.music.data.RushtifyApi
import com.aster.music.data.TrackItem
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder

data class PlayerUiState(
    val currentTrack: TrackItem? = null,
    val isPlaying: Boolean = false,
    val isBuffering: Boolean = false,
    val positionMs: Long = 0L,
    val durationMs: Long = 0L,
    val repeatMode: Int = Player.REPEAT_MODE_OFF,
    val shuffleEnabled: Boolean = false,
    val speed: Float = 1.0f,
    val fixedQueue: List<TrackItem> = emptyList(),
    val candidateQueue: List<TrackItem> = emptyList(),
    val isLoadingMoreCandidates: Boolean = false,
    val connected: Boolean = false
)

class PlayerController(private val appContext: Context) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val main = Handler(Looper.getMainLooper())
    private val prefs = appContext.getSharedPreferences("rushtify_native_player", Context.MODE_PRIVATE)

    private var controller: MediaController? = null
    private var released = false
    private var candidatePage = 0

    private val _state = MutableStateFlow(PlayerUiState(fixedQueue = loadFixedQueue()))
    val state: StateFlow<PlayerUiState> = _state.asStateFlow()

    private val tickRunnable = object : Runnable {
        override fun run() {
            if (released) return
            val c = controller
            if (c != null && c.isPlaying) {
                val dur = c.duration
                _state.value = _state.value.copy(
                    positionMs = c.currentPosition.coerceAtLeast(0L),
                    durationMs = if (dur == C.TIME_UNSET || dur < 0L) _state.value.durationMs else dur
                )
            }
            main.postDelayed(this, if (c?.isPlaying == true) 500L else 1500L)
        }
    }

    private val listener = object : Player.Listener {
        override fun onEvents(player: Player, events: Player.Events) {
            syncFromPlayer(player)
        }

        override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
            val item = mediaItem?.let { toTrackItem(it) }
            if (item != null) {
                scope.launch { RushtifyApi.recordHistory(item) }
            }
            controller?.let { syncFromPlayer(it) }
        }
    }

    init {
        connect()
    }

    private fun connect() {
        try {
            val token = SessionToken(appContext, ComponentName(appContext, RushtifyMediaService::class.java))
            val future = MediaController.Builder(appContext, token).buildAsync()
            future.addListener({
                if (released) {
                    try { MediaController.releaseFuture(future) } catch (_: Throwable) {}
                    return@addListener
                }
                try {
                    val c = future.get()
                    controller = c
                    c.addListener(listener)
                    syncFromPlayer(c)
                    main.removeCallbacks(tickRunnable)
                    main.post(tickRunnable)
                } catch (_: Throwable) {
                }
            }, ContextCompat.getMainExecutor(appContext))
        } catch (_: Throwable) {
        }
    }

    private fun syncFromPlayer(c: Player) {
        val current = c.currentMediaItem?.let { toTrackItem(it) } ?: _state.value.currentTrack
        val dur = c.duration
        _state.value = _state.value.copy(
            connected = true,
            currentTrack = current,
            isPlaying = c.isPlaying,
            isBuffering = c.playbackState == Player.STATE_BUFFERING,
            positionMs = c.currentPosition.coerceAtLeast(0L),
            durationMs = if (dur == C.TIME_UNSET || dur < 0L) 0L else dur,
            repeatMode = c.repeatMode,
            shuffleEnabled = c.shuffleModeEnabled,
            speed = c.playbackParameters.speed
        )
    }

    private fun enc(v: String) = URLEncoder.encode(v, "UTF-8")

    private fun toMediaItem(t: TrackItem): MediaItem {
        val url = "${RushtifyApi.BASE}/api/proxy-audio?id=${enc(t.id)}&title=${enc(t.title)}&artist=${enc(t.artist)}"
        val extras = Bundle().apply {
            putString("id", t.id)
            putString("thumbnail", t.safeThumb)
            putString("duration", t.duration)
        }
        val md = MediaMetadata.Builder()
            .setTitle(t.title)
            .setArtist(t.artist)
            .setMediaType(MediaMetadata.MEDIA_TYPE_MUSIC)
            .setIsPlayable(true)
            .setIsBrowsable(false)
            .setExtras(extras)
            .apply { if (t.safeThumb.startsWith("http")) setArtworkUri(Uri.parse(t.safeThumb)) }
            .build()
        return MediaItem.Builder()
            .setMediaId(t.id)
            .setUri(url)
            .setMediaMetadata(md)
            .build()
    }

    private fun toTrackItem(item: MediaItem): TrackItem {
        val md = item.mediaMetadata
        val extras = md.extras
        return TrackItem(
            id = extras?.getString("id") ?: item.mediaId,
            title = md.title?.toString().orEmpty(),
            artist = md.artist?.toString().orEmpty(),
            duration = extras?.getString("duration").orEmpty(),
            thumbnail = extras?.getString("thumbnail") ?: md.artworkUri?.toString().orEmpty()
        )
    }

    fun playTrackNow(track: TrackItem, contextTracks: List<TrackItem> = emptyList()) {
        candidatePage = 0
        val candidates = contextTracks.filter { it.id != track.id }.distinctBy { it.id }
        _state.value = _state.value.copy(
            currentTrack = track,
            candidateQueue = candidates
        )
        val playOrder = buildList {
            add(track)
            addAll(_state.value.fixedQueue.filter { it.id != track.id })
            addAll(candidates.filter { c -> _state.value.fixedQueue.none { it.id == c.id } })
        }
        val c = controller
        if (c != null) {
            c.setMediaItems(playOrder.map { toMediaItem(it) }, 0, 0L)
            c.prepare()
            c.play()
        }
        scope.launch {
            RushtifyApi.recordHistory(track)
            if (candidates.size < 6) {
                loadMoreCandidates(track)
            }
        }
    }

    fun togglePlay() {
        val c = controller ?: return
        if (c.isPlaying) {
            c.pause()
        } else {
            if (c.currentMediaItem == null && _state.value.currentTrack != null) {
                playTrackNow(_state.value.currentTrack!!, _state.value.candidateQueue)
                return
            }
            if (c.playbackState == Player.STATE_IDLE) c.prepare()
            c.play()
        }
    }

    fun next() {
        val fixed = _state.value.fixedQueue
        val c = controller
        if (fixed.isNotEmpty()) {
            val nextFixed = fixed.first()
            val remain = fixed.drop(1)
            _state.value = _state.value.copy(fixedQueue = remain)
            saveFixedQueue(remain)
            playTrackNow(nextFixed, _state.value.candidateQueue)
            return
        }
        if (c != null && c.hasNextMediaItem()) {
            c.seekToNextMediaItem()
            c.play()
        } else {
            val cand = _state.value.candidateQueue
            if (cand.isNotEmpty()) {
                val first = cand.first()
                playTrackNow(first, cand.drop(1))
            }
        }
    }

    fun prev() {
        val c = controller ?: return
        if (c.currentPosition > 3000L || !c.hasPreviousMediaItem()) c.seekTo(0L)
        else c.seekToPreviousMediaItem()
    }

    fun seekTo(positionMs: Long) {
        controller?.seekTo(positionMs.coerceAtLeast(0L))
        _state.value = _state.value.copy(positionMs = positionMs.coerceAtLeast(0L))
    }

    fun cycleRepeat() {
        val c = controller ?: return
        val nextMode = when (c.repeatMode) {
            Player.REPEAT_MODE_OFF -> Player.REPEAT_MODE_ALL
            Player.REPEAT_MODE_ALL -> Player.REPEAT_MODE_ONE
            else -> Player.REPEAT_MODE_OFF
        }
        c.repeatMode = nextMode
        _state.value = _state.value.copy(repeatMode = nextMode)
    }

    fun toggleShuffle() {
        val c = controller ?: return
        val nextVal = !c.shuffleModeEnabled
        c.shuffleModeEnabled = nextVal
        _state.value = _state.value.copy(shuffleEnabled = nextVal)
    }

    fun setSpeed(speed: Float) {
        val clamped = speed.coerceIn(0.75f, 2.0f)
        controller?.playbackParameters = PlaybackParameters(clamped)
        _state.value = _state.value.copy(speed = clamped)
    }

    // ---------- Two-Section Queue ----------

    fun promoteCandidateToFixed(track: TrackItem) {
        val newFixed = (_state.value.fixedQueue.filter { it.id != track.id }) + track
        val newCand = _state.value.candidateQueue.filter { it.id != track.id }
        _state.value = _state.value.copy(fixedQueue = newFixed, candidateQueue = newCand)
        saveFixedQueue(newFixed)
    }

    fun removeFromFixed(index: Int) {
        val list = _state.value.fixedQueue.toMutableList()
        if (index in list.indices) {
            list.removeAt(index)
            _state.value = _state.value.copy(fixedQueue = list)
            saveFixedQueue(list)
        }
    }

    fun moveFixed(from: Int, to: Int) {
        val list = _state.value.fixedQueue.toMutableList()
        if (from !in list.indices || to !in list.indices || from == to) return
        val item = list.removeAt(from)
        list.add(to, item)
        _state.value = _state.value.copy(fixedQueue = list)
        saveFixedQueue(list)
    }

    fun loadMoreCandidates(seedOverride: TrackItem? = null) {
        if (_state.value.isLoadingMoreCandidates) return
        val seed = seedOverride
            ?: _state.value.candidateQueue.lastOrNull()
            ?: _state.value.currentTrack
            ?: return
        _state.value = _state.value.copy(isLoadingMoreCandidates = true)
        val page = candidatePage++
        scope.launch {
            try {
                val existingIds = buildSet {
                    _state.value.currentTrack?.id?.let { add(it) }
                    _state.value.fixedQueue.forEach { add(it.id) }
                    _state.value.candidateQueue.forEach { add(it.id) }
                }
                val fetched = RushtifyApi.fetchRadio(seed.id, seed.title, seed.artist)
                    .filter { it.id !in existingIds }
                    .toMutableList()
                if (fetched.size < 4) {
                    val suffixes = listOf("mix", "pop indonesia", "hits", "indie", "akustik", "terbaik")
                    val q = "${seed.artist.ifBlank { "musik indonesia" }} ${suffixes[page % suffixes.size]}"
                    fetched.addAll(RushtifyApi.search(q).filter { it.id !in existingIds })
                }
                val toAdd = fetched.distinctBy { it.id }.take(12)
                if (toAdd.isNotEmpty()) {
                    _state.value = _state.value.copy(
                        candidateQueue = _state.value.candidateQueue + toAdd
                    )
                }
            } finally {
                _state.value = _state.value.copy(isLoadingMoreCandidates = false)
            }
        }
    }

    fun aiSmartShuffle(seedArtist: String = "", favorites: List<TrackItem> = emptyList()) {
        val query = seedArtist.ifBlank {
            _state.value.currentTrack?.artist
                ?: favorites.firstOrNull()?.artist
                ?: "pop indonesia hits"
        }
        scope.launch {
            val pool = RushtifyApi.search(query, "songs").shuffled()
            if (pool.isNotEmpty()) {
                playTrackNow(pool.first(), pool.drop(1))
            }
        }
    }

    private fun saveFixedQueue(list: List<TrackItem>) {
        val arr = JSONArray()
        list.take(100).forEach { t ->
            arr.put(JSONObject().apply {
                put("id", t.id)
                put("title", t.title)
                put("artist", t.artist)
                put("duration", t.duration)
                put("thumbnail", t.thumbnail)
            })
        }
        prefs.edit().putString("fixed_queue", arr.toString()).apply()
    }

    private fun loadFixedQueue(): List<TrackItem> {
        val raw = prefs.getString("fixed_queue", null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            (0 until arr.length()).mapNotNull { i ->
                val o = arr.optJSONObject(i) ?: return@mapNotNull null
                TrackItem(
                    id = o.optString("id"),
                    title = o.optString("title"),
                    artist = o.optString("artist"),
                    duration = o.optString("duration"),
                    thumbnail = o.optString("thumbnail")
                )
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun release() {
        released = true
        main.removeCallbacks(tickRunnable)
        try {
            controller?.removeListener(listener)
            controller?.release()
        } catch (_: Throwable) {}
        controller = null
    }
}
