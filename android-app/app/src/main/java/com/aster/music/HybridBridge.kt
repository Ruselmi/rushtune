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
import androidx.media3.session.SessionToken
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
        private const val TAG = "Rushtify"
        const val BASE = "http://127.0.0.1:7180"
    }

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
    private var connectAttempts = 0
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
                    c.addListener(listener)
                    // Perintah play/antrean yang sempat dikirim sebelum controller siap dijalankan sekarang.
                    val pending = pendingPlay
                    val pendingQueue = pendingSync
                    pendingPlay = null
                    pendingSync = null
                    if (pending != null) play(pending)
                    if (pendingQueue != null) applySyncQueue(c, pendingQueue)
                    push("ready", force = true)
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
                ctrl.setMediaItems(items, index, pos)
                ctrl.volume = o.optDouble("volume", 1.0).toFloat().coerceIn(0f, 1f)
                val speed = o.optDouble("speed", 1.0).toFloat().coerceIn(0.5f, 2f)
                ctrl.playbackParameters = PlaybackParameters(speed, ctrl.playbackParameters.pitch)
                ctrl.prepare()
                ctrl.playWhenReady = o.optBoolean("play", true)
                push("track", force = true)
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
        if (c.hasNextMediaItem()) c.seekToNextMediaItem()
    }

    fun prev() = onMain {
        val c = controller ?: return@onMain
        if (c.currentPosition > 3000L || !c.hasPreviousMediaItem()) c.seekTo(0L) else c.seekToPreviousMediaItem()
    }

    fun seek(ms: Double) = onMain { controller?.seekTo(ms.toLong().coerceAtLeast(0L)) }

    fun stop() = onMain { controller?.stop() }

    fun setRepeat(mode: String) = onMain { controller?.let { applyModes(it, mode, null) } }

    fun setShuffle(on: Boolean) = onMain { controller?.let { applyModes(it, null, on) } }

    fun setVolume(v: Double) = onMain { controller?.volume = v.toFloat().coerceIn(0f, 1f) }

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

    fun setStemDsp(vocal: Int, guitar: Int, bass: Int, drum: Int) {
        RushtifyMediaService.stemProcessor.setStems(vocal, guitar, bass, drum)
        onMain {
            val sid = RushtifyMediaService.audioSessionId
            if (sid <= 0) return@onMain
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
                Log.w(TAG, "setStemDsp bassBoost: ${t.message}")
            }
        }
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
        val title = t.optString("title", "Rushtify")
        val artist = t.optString("artist", "")
        val thumb = t.optString("thumbnail", "")
        val durationMs = t.optLong("durationMs", 0L)
        var url = t.optString("url", "")
        if (url.isBlank()) {
            url = "$BASE/api/proxy-audio?id=${enc(id)}&title=${enc(title)}&artist=${enc(artist)}"
        } else if (url.startsWith("/")) {
            url = BASE + url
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
        return obj.toString()
    }

    private fun push(event: String, force: Boolean) {
        val json = stateJson(event)
        if (!force && json == lastPushed) return
        lastPushed = json
        onEvent(json)
    }
}
