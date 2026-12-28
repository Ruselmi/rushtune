package com.aster.music

import android.content.ComponentName
import android.media.audiofx.BassBoost
import android.media.audiofx.Equalizer
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.core.content.ContextCompat
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * Jembatan antara UI web (WebView) dan Media3 ExoPlayer di proses :audio.
 * Web tetap memakai PlayerCore, tetapi elemen <audio>-nya diganti NativeAudioElement
 * (hybrid-audio.js) yang memerintahkan ExoPlayer lewat MediaController.
 */
class HybridBridge(
    private val activity: MainActivity,
    private val onEvent: (String) -> Unit
) {
    companion object {
        private const val TAG = "RushTune"
        const val BASE = "http://127.0.0.1:7180"

        // Harus sama persis dengan RushtifyMediaService (proses :audio)
        private const val CMD_SET_STEMS = "com.rushtune.SET_STEMS"
        private const val CMD_SET_AUDIO_CONFIG = "com.rushtune.SET_AUDIO_CONFIG"
        private const val CMD_GET_AUDIO_STATUS = "com.rushtune.GET_AUDIO_STATUS"
        private const val CMD_GET_OUTPUTS = "com.rushtune.GET_OUTPUTS"
        private const val CMD_SELECT_OUTPUT = "com.rushtune.SELECT_OUTPUT"
        private const val CMD_PREFETCH = "com.rushtune.PREFETCH"
        private const val CMD_CLEAR_CACHE = "com.rushtune.CLEAR_CACHE"
        private const val CMD_RETRY_ENGINE = "com.rushtune.RETRY_ENGINE"
    }

    // Cache status engine dari proses :audio (diperbarui via custom command)
    @Volatile private var cachedAudioStatusJson: String = ""
    @Volatile private var cachedSessionId: Int = 0
    @Volatile private var lastBassPct: Int = 100
    private var statusTickCounter = 0

    private val main = Handler(Looper.getMainLooper())
    private var controller: MediaController? = null
    @Volatile
    private var released = false
    private var tickerOn = false
    private var lastPushed: String = ""
    private var pendingPlay: String? = null
    private var pendingSync: String? = null
    @Volatile
    private var activeSeq: Long = 0L
    private var debouncedPlayRunnable: Runnable? = null
    private var targetVolume: Float = 1f
    private var volumeRampRunnable: Runnable? = null
    private var connectAttempts = 0

    private fun cancelVolumeRamp() {
        volumeRampRunnable?.let { main.removeCallbacks(it) }
        volumeRampRunnable = null
    }

    private fun rampVolume(from: Float, to: Float, durationMs: Long, onDone: (() -> Unit)? = null) {
        cancelVolumeRamp()
        val ctrl = controller
        if (ctrl == null || released) {
            onDone?.invoke()
            return
        }
        val steps = 12
        val stepDelay = (durationMs / steps).coerceAtLeast(10L)
        var step = 0
        val r = object : Runnable {
            override fun run() {
                if (released) return
                val c = controller ?: return
                step++
                val frac = (step.toFloat() / steps.toFloat()).coerceIn(0f, 1f)
                // Smooth ease-in-out curve
                val eased = frac * frac * (3f - 2f * frac)
                val v = (from + (to - from) * eased).coerceIn(0f, 1f)
                try { c.volume = v } catch (_: Throwable) {}
                if (step < steps) {
                    main.postDelayed(this, stepDelay)
                } else {
                    volumeRampRunnable = null
                    onDone?.invoke()
                }
            }
        }
        volumeRampRunnable = r
        main.post(r)
    }
    private var stemEq: Equalizer? = null
    private var stemBass: BassBoost? = null
    private var boundSessionId = 0

    private val listener = object : Player.Listener {
        override fun onEvents(player: Player, events: Player.Events) {
            if (released) return
            val trackChanged = events.containsAny(
                Player.EVENT_MEDIA_ITEM_TRANSITION,
                Player.EVENT_TIMELINE_CHANGED,
                Player.EVENT_MEDIA_METADATA_CHANGED
            )
            push(if (trackChanged) "track" else "state", force = true)
        }

        override fun onPlayerError(error: PlaybackException) {
            if (released) return
            try {
                val obj = JSONObject(stateJson("error"))
                obj.put("error", error.errorCodeName + ": " + (error.message ?: "pemutaran gagal"))
                onEvent(obj.toString())
            } catch (_: Throwable) {
                onEvent("{\"event\":\"error\"}")
            }
        }
    }

    private val ticker = object : Runnable {
        override fun run() {
            if (released || !tickerOn) return
            push("tick", force = false)
            // Segarkan cache status engine :audio tiap ~2 detik (codec/LUFS/sessionId)
            if (++statusTickCounter % 8 == 0) refreshAudioStatusAsync()
            main.postDelayed(this, 250L)
        }
    }

    init {
        connect()
    }

    private fun connect() {
        if (released || controller != null) return
        try {
            val token = SessionToken(activity, ComponentName(activity, RushtifyMediaService::class.java))
            val future = MediaController.Builder(activity, token).buildAsync()
            future.addListener({
                if (released) {
                    try { MediaController.releaseFuture(future) } catch (_: Throwable) {}
                    return@addListener
                }
                try {
                    val c = future.get()
                    controller = c
                    connectAttempts = 0
                    c.addListener(listener)
                    // Perintah play/antrean yang sempat dikirim sebelum controller siap dijalankan sekarang.
                    val pending = pendingPlay
                    val pendingQueue = pendingSync
                    pendingPlay = null
                    pendingSync = null
                    if (pending != null) play(pending)
                    if (pendingQueue != null) applySyncQueue(c, pendingQueue)
                    push("ready", force = true)
                    refreshAudioStatusAsync()
                    tickerOn = true
                    main.removeCallbacks(ticker)
                    main.post(ticker)
                    Log.i(TAG, "Hybrid MediaController siap (engine di proses :audio)")
                } catch (t: Throwable) {
                    Log.w(TAG, "MediaController gagal terhubung: ${t.message}")
                    // Service bisa belum siap: coba sambung ulang beberapa kali.
                    if (!released && connectAttempts < 6) {
                        connectAttempts++
                        main.postDelayed({ connect() }, 600L)
                    }
                }
            }, ContextCompat.getMainExecutor(activity))
        } catch (t: Throwable) {
            Log.w(TAG, "HybridBridge connect: ${t.message}")
        }
    }

    fun release() {
        released = true
        pendingPlay = null
        pendingSync = null
        debouncedPlayRunnable?.let { main.removeCallbacks(it) }
        debouncedPlayRunnable = null
        cancelVolumeRamp()
        tickerOn = false
        main.removeCallbacks(ticker)
        try { stemEq?.release() } catch (_: Throwable) {}
        try { stemBass?.release() } catch (_: Throwable) {}
        stemEq = null
        stemBass = null
        boundSessionId = 0
        try {
            controller?.removeListener(listener)
            controller?.release()
        } catch (_: Throwable) {}
        controller = null
    }

    fun isReady(): Boolean = controller != null

    // ---------- perintah dari JS (dipanggil di thread JavaBridge) ----------

    fun play(payloadJson: String) = onMain {
        // Payload play penuh selalu menggantikan antrean lama, termasuk sync tertunda.
        pendingSync = null
        val seq = try {
            JSONObject(payloadJson).optLong("seq", activeSeq + 1)
        } catch (_: Throwable) { activeSeq + 1 }
        activeSeq = seq
        val c = controller
        if (c == null) {
            // MediaController belum siap: simpan perintah terakhir agar dijalankan
            // begitu controller tersambung, bukan dibuang diam-diam.
            pendingPlay = payloadJson
            return@onMain
        }
        pendingPlay = null
        debouncedPlayRunnable?.let { main.removeCallbacks(it) }
        val r = Runnable {
            debouncedPlayRunnable = null
            if (released || seq < activeSeq) return@Runnable
            val ctrl = controller ?: return@Runnable
            try {
                val o = JSONObject(payloadJson)
                val items = parseItems(o)
                if (items.isEmpty()) return@Runnable
                val index = o.optInt("index", 0).coerceIn(0, items.size - 1)
                val pos = o.optLong("positionMs", 0L).coerceAtLeast(0L)
                applyModes(ctrl, o.optString("repeat", "off"), o.optBoolean("shuffle", false))
                targetVolume = o.optDouble("volume", 1.0).toFloat().coerceIn(0f, 1f)
                val shouldPlay = o.optBoolean("play", true)
                val speed = o.optDouble("speed", 1.0).toFloat().coerceIn(0.5f, 2f)
                val wasPlaying = ctrl.isPlaying
                val startNext: () -> Unit = {
                    if (!released && seq >= activeSeq) {
                        val c2 = controller
                        if (c2 != null) {
                            c2.setMediaItems(items, index, pos)
                            c2.volume = if (shouldPlay && wasPlaying) 0.02f else targetVolume
                            c2.playbackParameters = PlaybackParameters(speed, c2.playbackParameters.pitch)
                            c2.prepare()
                            c2.playWhenReady = shouldPlay
                            if (shouldPlay) rampVolume(if (wasPlaying) 0.02f else 0.15f, targetVolume, 380L)
                            push("track", force = true)
                        }
                    }
                }
                if (wasPlaying && shouldPlay) {
                    rampVolume(ctrl.volume, 0.02f, 180L) { startNext() }
                } else {
                    startNext()
                }
            } catch (t: Throwable) {
                Log.w(TAG, "hybridPlay: ${t.message}")
            }
        }
        debouncedPlayRunnable = r
        main.postDelayed(r, 75L)
    }

    /**
     * Sinkronkan ulang daftar putar native tanpa menghentikan lagu yang sedang diputar.
     * Hanya diterapkan bila item pertama payload adalah lagu yang sedang diputar di
     * ExoPlayer (payload dari JS selalu diawali lagu aktif: aktif → fix → calon).
     */
    fun syncQueue(payloadJson: String) = onMain {
        val c = controller
        if (c == null) {
            pendingSync = payloadJson
            return@onMain
        }
        applySyncQueue(c, payloadJson)
    }

    private fun applySyncQueue(c: Player, payloadJson: String) {
        try {
            val o = JSONObject(payloadJson)
            val items = parseItems(o)
            if (items.isEmpty()) return
            val current = c.currentMediaItem
            if (current == null || c.playbackState == Player.STATE_IDLE) return
            // Jangan menyentuh antrean bila native sedang memutar lagu lain dari yang
            // diyakini JS (mis. baru saja auto-advance dan event belum diproses).
            if (items[0].mediaId != current.mediaId) return
            if (sameQueue(c, items)) return
            applyModes(c, o.optString("repeat", "off"), false)
            val pos = c.currentPosition.coerceAtLeast(0L)
            c.setMediaItems(items, 0, pos)
            c.prepare()
        } catch (t: Throwable) {
            Log.w(TAG, "syncQueue: ${t.message}")
        }
    }

    private fun parseItems(o: JSONObject): ArrayList<MediaItem> {
        val queue = o.optJSONArray("queue") ?: JSONArray()
        val items = ArrayList<MediaItem>()
        for (i in 0 until queue.length()) {
            val t = queue.optJSONObject(i) ?: continue
            items.add(buildItem(t))
        }
        return items
    }

    private fun sameQueue(c: Player, items: List<MediaItem>): Boolean {
        if (c.mediaItemCount != items.size) return false
        for (i in items.indices) {
            val cur = c.getMediaItemAt(i)
            if (cur.mediaId != items[i].mediaId) return false
            if (cur.localConfiguration?.uri != items[i].localConfiguration?.uri) return false
        }
        return true
    }

    fun resume() = onMain {
        val c = controller ?: return@onMain
        if (c.playbackState == Player.STATE_IDLE) c.prepare()
        c.play()
    }

    fun pause() = onMain { controller?.pause() }

    fun toggle() = onMain {
        val c = controller ?: return@onMain
        if (c.isPlaying) c.pause() else {
            if (c.playbackState == Player.STATE_IDLE) c.prepare()
            c.play()
        }
    }

    fun next() = onMain {
        val c = controller ?: return@onMain
        if (!c.hasNextMediaItem()) return@onMain
        if (c.isPlaying) {
            rampVolume(c.volume, 0.02f, 160L) {
                val c2 = controller ?: return@rampVolume
                if (c2.hasNextMediaItem()) {
                    c2.seekToNextMediaItem()
                    rampVolume(0.02f, targetVolume, 360L)
                }
            }
        } else {
            c.seekToNextMediaItem()
        }
    }

    fun prev() = onMain {
        val c = controller ?: return@onMain
        if (c.currentPosition > 3000L || !c.hasPreviousMediaItem()) {
            c.seekTo(0L)
        } else if (c.isPlaying) {
            rampVolume(c.volume, 0.02f, 160L) {
                val c2 = controller ?: return@rampVolume
                if (c2.hasPreviousMediaItem()) {
                    c2.seekToPreviousMediaItem()
                    rampVolume(0.02f, targetVolume, 360L)
                }
            }
        } else {
            c.seekToPreviousMediaItem()
        }
    }

    fun seek(ms: Double) = onMain { controller?.seekTo(ms.toLong().coerceAtLeast(0L)) }

    fun stop() = onMain { controller?.stop() }

    fun setRepeat(mode: String) = onMain { controller?.let { applyModes(it, mode, null) } }

    fun setShuffle(on: Boolean) = onMain { controller?.let { applyModes(it, null, on) } }

    fun setVolume(v: Double) = onMain {
        val nv = v.toFloat().coerceIn(0f, 1f)
        targetVolume = nv
        cancelVolumeRamp()
        controller?.volume = nv
    }

    fun setSpeed(s: Double) = onMain {
        val c = controller ?: return@onMain
        val curPitch = c.playbackParameters.pitch
        c.playbackParameters = PlaybackParameters(s.toFloat().coerceIn(0.5f, 2f), curPitch)
    }

    fun setPitch(pitch: Float) = onMain {
        val c = controller ?: return@onMain
        val curSpeed = c.playbackParameters.speed
        c.playbackParameters = PlaybackParameters(curSpeed, pitch.coerceIn(0.5f, 2f))
    }

    // ---------- IPC ke engine audio di proses :audio ----------

    private fun sendAudioCommand(action: String, args: Bundle = Bundle()): ListenableFuture<SessionResult>? {
        val c = controller ?: return null
        if (Looper.myLooper() != Looper.getMainLooper()) {
            onMain {
                try { controller?.sendCustomCommand(SessionCommand(action, args), args) }
                catch (t: Throwable) { Log.w(TAG, "sendAudioCommand($action): ${t.message}") }
            }
            return null
        }
        return try {
            c.sendCustomCommand(SessionCommand(action, args), args)
        } catch (t: Throwable) {
            Log.w(TAG, "sendAudioCommand($action): ${t.message}")
            null
        }
    }

    private fun refreshAudioStatusAsync() {
        val fut = sendAudioCommand(CMD_GET_AUDIO_STATUS) ?: return
        try {
            fut.addListener({
                if (released) return@addListener
                try {
                    val res = fut.get()
                    val extras = res.extras
                    extras?.getString("json")?.let { cachedAudioStatusJson = it }
                    val sid = extras?.getInt("sessionId", 0) ?: 0
                    if (sid > 0) {
                        cachedSessionId = sid
                        onMain { applyBassBoost(sid, lastBassPct) }
                    }
                } catch (_: Throwable) {}
            }, ContextCompat.getMainExecutor(activity))
        } catch (_: Throwable) {}
    }

    private fun blockingCommandJson(action: String, args: Bundle = Bundle(), timeoutMs: Long = 1800L): String? {
        val fut = sendAudioCommand(action, args) ?: return null
        return try {
            fut.get(timeoutMs, TimeUnit.MILLISECONDS).extras?.getString("json")
        } catch (t: Throwable) {
            Log.w(TAG, "blockingCommand($action): ${t.message}")
            null
        }
    }

    private fun applyBassBoost(sid: Int, bass: Int) {
        if (sid <= 0) return
        try {
            if (sid != boundSessionId || stemBass == null) {
                try { stemEq?.release() } catch (_: Throwable) {}
                try { stemBass?.release() } catch (_: Throwable) {}
                stemEq = null
                stemBass = BassBoost(0, sid).apply { enabled = true }
                boundSessionId = sid
            }
            val bbStrength = if (bass > 100) ((bass - 100) * 10).coerceIn(0, 1000) else 0
            stemBass?.setStrength(bbStrength.toShort())
        } catch (t: Throwable) {
            Log.w(TAG, "applyBassBoost: ${t.message}")
        }
    }

    fun setStemDsp(vocal: Int, guitar: Int, bass: Int, drum: Int, piano: Int = 100) {
        lastBassPct = bass
        sendAudioCommand(CMD_SET_STEMS, Bundle().apply {
            putInt("vocal", vocal); putInt("guitar", guitar)
            putInt("bass", bass); putInt("drum", drum)
            putInt("piano", piano)
        })
        onMain {
            val sid = cachedSessionId
            if (sid <= 0) {
                refreshAudioStatusAsync()
                return@onMain
            }
            applyBassBoost(sid, bass)
        }
    }

    /** Terapkan settings dari UI Web ke engine audio native secara live (lintas proses). */
    fun setAudioConfig(settingsJson: String) {
        try {
            JSONObject(settingsJson)
            sendAudioCommand(CMD_SET_AUDIO_CONFIG, Bundle().apply {
                putString("json", settingsJson)
            })
            Log.d(TAG, "AudioConfig terkirim ke :audio")
        } catch (t: Throwable) {
            Log.w(TAG, "setAudioConfig: ${t.message}")
        }
    }

    fun audioStatus(): String {
        // Dipanggil dari thread JavaBridge → blocking get aman (bukan main thread)
        blockingCommandJson(CMD_GET_AUDIO_STATUS)?.let { return it }
        return cachedAudioStatusJson.ifBlank {
            AudioEngineConfig.load(activity).toJson().toString()
        }
    }

    fun outputDevices(): String =
        blockingCommandJson(CMD_GET_OUTPUTS) ?: "{\"devices\":[]}"

    fun selectOutputDevice(routeId: String, onResult: (Boolean) -> Unit = {}) {
        // Blocking agar pemanggil sinkron (hybridSelectAudioOutput) mendapat hasil nyata
        val fut = sendAudioCommand(CMD_SELECT_OUTPUT, Bundle().apply {
            putString("routeId", routeId)
        })
        if (fut == null) {
            onResult(false)
            return
        }
        try {
            val res = fut.get(2500, TimeUnit.MILLISECONDS)
            onResult(res.extras?.getBoolean("selected", false) ?: false)
        } catch (t: Throwable) {
            Log.w(TAG, "selectOutputDevice: ${t.message}")
            onResult(false)
        }
    }

    fun prefetchTrack(trackJson: String) {
        try {
            val o = JSONObject(trackJson)
            sendAudioCommand(CMD_PREFETCH, Bundle().apply {
                putString("id", o.optString("id", ""))
                putString("title", o.optString("title", ""))
                putString("artist", o.optString("artist", ""))
            })
        } catch (_: Throwable) {}
    }

    fun clearAudioCache() {
        sendAudioCommand(CMD_CLEAR_CACHE)
    }

    /** Minta proses :audio mencoba lagi menyalakan engine Rust (static lintas proses tidak berguna). */
    fun retryEngine() {
        sendAudioCommand(CMD_RETRY_ENGINE)
    }

    /** State sinkron untuk getter currentTime/duration di JS. */
    fun stateSync(): String {
        if (Looper.myLooper() == Looper.getMainLooper()) return stateJson("sync")
        var result = "{}"
        val latch = CountDownLatch(1)
        main.post {
            result = stateJson("sync")
            latch.countDown()
        }
        latch.await(700, TimeUnit.MILLISECONDS)
        return result
    }

    // ---------- internal ----------

    private fun onMain(block: () -> Unit) {
        if (released) return
        if (Looper.myLooper() == Looper.getMainLooper()) block() else main.post { if (!released) block() }
    }

    private fun applyModes(c: Player, repeat: String?, shuffle: Boolean?) {
        if (repeat != null) {
            c.repeatMode = when (repeat.lowercase()) {
                "one", "1" -> Player.REPEAT_MODE_ONE
                "all", "2" -> Player.REPEAT_MODE_ALL
                else -> Player.REPEAT_MODE_OFF
            }
        }
        if (shuffle != null) c.shuffleModeEnabled = shuffle
    }

    private fun enc(v: String) = URLEncoder.encode(v, "UTF-8")

    private fun buildItem(t: JSONObject): MediaItem {
        val id = t.optString("id", "")
        val title = t.optString("title", "RushTune")
        val artist = t.optString("artist", "")
        val thumb = t.optString("thumbnail", "")
        val durationMs = t.optLong("durationMs", 0L)
        var url = t.optString("url", "")
        if (url.startsWith("/downloads/") || url.startsWith("/api/proxy-audio")) {
            url = BASE + url
        } else if (url.isBlank() || url.contains("/api/proxy-audio")) {
            // Direct ResolvingDataSource: tanpa hop proxy localhost, cache key stabil per lagu
            url = RushtifyMediaService.streamUri(id, title, artist)
        }
        val extras = Bundle().apply {
            putString("id", id)
            putString("thumbnail", thumb)
            putLong("durationMs", durationMs)
        }
        val md = MediaMetadata.Builder()
            .setTitle(title)
            .setArtist(artist)
            .setMediaType(MediaMetadata.MEDIA_TYPE_MUSIC)
            .setIsPlayable(true)
            .setIsBrowsable(false)
            .setDurationMs(durationMs)
            .setExtras(extras)
            .apply { if (thumb.startsWith("http")) setArtworkUri(Uri.parse(thumb)) }
            .build()
        return MediaItem.Builder()
            .setMediaId(id.ifBlank { title })
            .setUri(url)
            .setMediaMetadata(md)
            .build()
    }

    private fun trackJson(item: MediaItem): JSONObject {
        val md = item.mediaMetadata
        val extras = md.extras
        val o = JSONObject()
        o.put("id", extras?.getString("id") ?: item.mediaId)
        o.put("title", md.title?.toString() ?: "")
        o.put("artist", md.artist?.toString() ?: "")
        o.put("thumbnail", extras?.getString("thumbnail") ?: md.artworkUri?.toString().orEmpty())
        o.put("durationMs", extras?.getLong("durationMs", md.durationMs ?: 0L) ?: (md.durationMs ?: 0L))
        return o
    }

    private fun stateJson(event: String): String {
        val obj = JSONObject()
        obj.put("event", event)
        val c = controller
        if (c == null) {
            obj.put("ready", false)
            return obj.toString()
        }
        obj.put("ready", true)
        obj.put("seq", activeSeq)
        obj.put("playing", c.isPlaying)
        obj.put("playWhenReady", c.playWhenReady)
        obj.put("positionMs", c.currentPosition.coerceAtLeast(0L))
        val dur = c.duration
        obj.put("durationMs", if (dur == C.TIME_UNSET || dur < 0L) 0L else dur)
        obj.put("bufferedMs", c.bufferedPosition)
        obj.put("index", c.currentMediaItemIndex)
        obj.put("count", c.mediaItemCount)
        obj.put("ended", c.playbackState == Player.STATE_ENDED)
        obj.put("buffering", c.playbackState == Player.STATE_BUFFERING)
        obj.put("volume", c.volume.toDouble())
        obj.put("speed", c.playbackParameters.speed.toDouble())
        obj.put("repeat", when (c.repeatMode) {
            Player.REPEAT_MODE_ONE -> "one"
            Player.REPEAT_MODE_ALL -> "all"
            else -> "off"
        })
        obj.put("shuffle", c.shuffleModeEnabled)
        val item = c.currentMediaItem
        if (item != null) obj.put("track", trackJson(item))
        // Status engine dari cache proses :audio (diperbarui refreshAudioStatusAsync)
        val cached = cachedAudioStatusJson
        if (cached.isNotBlank()) {
            try {
                val st = JSONObject(cached)
                obj.put("codec", st.optString("codec", "UNKNOWN"))
                obj.put("streamCodec", st.optString("streamCodec", "Opus"))
                obj.put("bitrateKbps", st.optInt("bitrateKbps", 0))
                obj.put("itag", st.optInt("itag", 0))
                obj.put("cacheHit", st.optBoolean("cacheHit", false))
                obj.put("offload", st.optBoolean("offloadActive", false))
                obj.put("lufs", st.optDouble("lufs", -14.0))
            } catch (_: Throwable) {}
        }
        return obj.toString()
    }

    private fun push(event: String, force: Boolean) {
        val json = stateJson(event)
        if (!force && json == lastPushed) return
        lastPushed = json
        onEvent(json)
    }
}
