package com.aster.music

import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.util.Log
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaLibraryService.LibraryParams
import androidx.media3.session.MediaLibraryService.MediaLibrarySession
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionError
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/**
 * Service audio utama (proses :audio) berbasis Media3 ExoPlayer + MediaLibrarySession.
 *
 * - Memutar audio lewat ExoPlayer (bukan <audio> WebView), tetap hidup saat UI dibunuh.
 * - Menjalankan engine Rust + SQLite di proses ini (port 7180).
 * - Menyediakan pustaka Favorit/Unduhan/Playlist/Radio untuk Android Auto & Compose.
 */
@OptIn(UnstableApi::class)
class RushtifyMediaService : MediaLibraryService() {

    private lateinit var player: ExoPlayer
    private var librarySession: MediaLibrarySession? = null

    companion object {
        const val BASE_URL = "http://127.0.0.1:7180"
        const val ENGINE_PORT = 7180
        private const val TAG = "RushTune"
        private const val ROOT_ID = "RUSHTIFY_ROOT"
        private const val NODE_FAVORITES = "NODE_FAVORITES"
        private const val NODE_DOWNLOADS = "NODE_DOWNLOADS"
        private const val NODE_PLAYLISTS = "NODE_PLAYLISTS"
        private const val NODE_RADIO = "NODE_RADIO"
        private const val PLAYLIST_PREFIX = "PLAYLIST:"

        @Volatile
        private var engineRequested = false

        @Volatile
        private var libLoaded = false

        @Volatile
        private var retryInFlight = false

        @Volatile
        var engineStarted = false
            private set

        @Volatile
        var audioSessionId: Int = 0
            private set

        val stemProcessor = StemAudioProcessor()

        // Static native (nama simbol JNI tetap Java_com_aster_music_RushtifyMediaService_startRushtifyEngine).
        @JvmStatic
        private external fun startRushtifyEngine(port: Int): Int

        /**
         * Coba mulai engine lagi bila sebelumnya gagal (mis. port 7180 sempat
         * dipakai APK lain). Dipanggil dari UI saat engine terdeteksi mati.
         */
        fun retryEngineIfNeeded() {
            if (engineStarted || !engineRequested || !libLoaded) return
            synchronized(Companion) {
                if (engineStarted || retryInFlight) return
                retryInFlight = true
            }
            Thread {
                try {
                    val r = startRushtifyEngine(ENGINE_PORT)
                    if (r == 1) {
                        engineStarted = true
                        Log.i(TAG, "Rust engine aktif di port $ENGINE_PORT (retry)")
                    }
                } catch (_: Throwable) {
                } finally {
                    retryInFlight = false
                }
            }.start()
        }
    }

    override fun onCreate() {
        super.onCreate()

        // Engine Rust dimulai sekali dalam 1 proses bersama UI. startRushtifyEngine
        // mengembalikan 0 bila port 7180 sudah dipakai (mis. APK lain yang terpasang
        // bersamaan), jadi hasilnya tidak boleh dianggap selalu sukses: coba ulang
        // berkala dan laporkan status sebenarnya.
        try {
            val shouldStart = synchronized(Companion) {
                if (engineRequested) {
                    false
                } else {
                    System.loadLibrary("rushtify")
                    libLoaded = true
                    engineRequested = true
                    true
                }
            }
            if (shouldStart) {
                Thread {
                    var started = false
                    for (attempt in 0 until 5) {
                        try {
                            val r = startRushtifyEngine(ENGINE_PORT)
                            if (r == 1) {
                                started = true
                                break
                            }
                            Log.w(TAG, "Rust engine belum bisa mulai (port $ENGINE_PORT terpakai?) percobaan ${attempt + 1}")
                        } catch (t: Throwable) {
                            Log.w(TAG, "Rust engine init notice: ${t.message}")
                            break
                        }
                        try { Thread.sleep(1500) } catch (_: InterruptedException) { break }
                    }
                    engineStarted = started
                    if (started) {
                        Log.i(TAG, "Rust engine aktif di port $ENGINE_PORT")
                    } else {
                        Log.w(TAG, "Rust engine TIDAK aktif di port $ENGINE_PORT (kemungkinan dipakai aplikasi lain)")
                    }
                }.start()
            }
        } catch (t: Throwable) {
            engineStarted = false
            Log.w(TAG, "lib rushtify tidak dapat dimuat: ${t.message}")
        }

        val audioAttrs = AudioAttributes.Builder()
            .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
            .setUsage(C.USAGE_MEDIA)
            .build()

        val loadControl = androidx.media3.exoplayer.DefaultLoadControl.Builder()
            .setBufferDurationsMs(15_000, 30_000, 1_500, 3_000)
            .setTargetBufferBytes(8 * 1024 * 1024)
            .setPrioritizeTimeOverSizeThresholds(false)
            .build()

        val renderersFactory = object : DefaultRenderersFactory(this) {
            override fun buildAudioSink(
                context: android.content.Context,
                enableFloatOutput: Boolean,
                enableAudioTrackPlaybackParams: Boolean
            ): AudioSink {
                return DefaultAudioSink.Builder(context)
                    .setEnableFloatOutput(enableFloatOutput)
                    .setEnableAudioTrackPlaybackParams(enableAudioTrackPlaybackParams)
                    .setAudioProcessors(arrayOf(stemProcessor))
                    .build()
            }
        }

        player = ExoPlayer.Builder(this, renderersFactory)
            .setAudioAttributes(audioAttrs, true)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .setLoadControl(loadControl)
            .build()
        player.repeatMode = androidx.media3.common.Player.REPEAT_MODE_OFF
        audioSessionId = player.audioSessionId
        player.addListener(object : androidx.media3.common.Player.Listener {
            override fun onAudioSessionIdChanged(sessionId: Int) {
                if (sessionId > 0) audioSessionId = sessionId
            }
        })

        val sessionActivity = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val callback = object : MediaLibrarySession.Callback {
            override fun onGetLibraryRoot(
                session: MediaLibrarySession,
                browser: MediaSession.ControllerInfo,
                params: LibraryParams?
            ): ListenableFuture<LibraryResult<MediaItem>> {
                val root = MediaItem.Builder()
                    .setMediaId(ROOT_ID)
                    .setMediaMetadata(
                        MediaMetadata.Builder()
                            .setTitle("RushTune")
                            .setSubtitle("Musik Anda")
                            .setIsBrowsable(true)
                            .setIsPlayable(false)
                            .setMediaType(MediaMetadata.MEDIA_TYPE_FOLDER_MIXED)
                            .build()
                    )
                    .build()
                return Futures.immediateFuture(LibraryResult.ofItem(root, params))
            }

            override fun onGetChildren(
                session: MediaLibrarySession,
                browser: MediaSession.ControllerInfo,
                parentId: String,
                page: Int,
                pageSize: Int,
                params: LibraryParams?
            ): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> {
                val items = try {
                    loadChildren(parentId)
                } catch (t: Throwable) {
                    Log.w(TAG, "loadChildren($parentId): ${t.message}")
                    emptyList()
                }
                return Futures.immediateFuture(LibraryResult.ofItemList(ImmutableList.copyOf(items), params))
            }

            override fun onAddMediaItems(
                session: MediaSession,
                controller: MediaSession.ControllerInfo,
                mediaItems: MutableList<MediaItem>
            ): ListenableFuture<MutableList<MediaItem>> {
                val resolved = ArrayList<MediaItem>(mediaItems.size)
                for (item in mediaItems) {
                    resolved.add(resolvePlayable(item))
                }
                return Futures.immediateFuture(resolved)
            }

            override fun onSearch(
                session: MediaLibrarySession,
                browser: MediaSession.ControllerInfo,
                query: String,
                params: LibraryParams?
            ): ListenableFuture<LibraryResult<Void>> {
                val count = try {
                    fetchTracks("/api/search?q=" + enc(query) + "&filter=songs&country=ID").size
                } catch (_: Throwable) {
                    0
                }
                session.notifySearchResultChanged(browser, query, count, params)
                return Futures.immediateFuture(LibraryResult.ofVoid(params))
            }

            override fun onGetSearchResult(
                session: MediaLibrarySession,
                browser: MediaSession.ControllerInfo,
                query: String,
                page: Int,
                pageSize: Int,
                params: LibraryParams?
            ): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> {
                val items = try {
                    fetchTracks("/api/search?q=" + enc(query) + "&filter=songs&country=ID")
                } catch (_: Throwable) {
                    emptyList()
                }
                val from = (page.coerceAtLeast(0) * pageSize.coerceAtLeast(1)).coerceAtMost(items.size)
                val to = (from + pageSize.coerceAtLeast(1)).coerceAtMost(items.size)
                return Futures.immediateFuture(LibraryResult.ofItemList(ImmutableList.copyOf(items.subList(from, to)), params))
            }
        }

        librarySession = MediaLibrarySession.Builder(this, player, callback)
            .setSessionActivity(sessionActivity)
            .setId("RushtifyExoSession")
            .build()
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaLibrarySession? = librarySession

    override fun onDestroy() {
        librarySession?.run {
            player.release()
            release()
        }
        librarySession = null
        super.onDestroy()
    }

    // ---------- Pustaka untuk Android Auto / MediaController ----------

    private fun enc(v: String): String = URLEncoder.encode(v, "UTF-8")

    private fun httpGet(path: String): String {
        val conn = (URL(BASE_URL + path).openConnection() as HttpURLConnection).apply {
            connectTimeout = 2500
            readTimeout = 4000
        }
        try {
            if (conn.responseCode != 200) return ""
            return conn.inputStream.bufferedReader().use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }

    private fun loadChildren(parentId: String): List<MediaItem> {
        return when {
            parentId == ROOT_ID -> listOf(
                folder(NODE_FAVORITES, "Lagu Favorit", "Koleksi disukai"),
                folder(NODE_DOWNLOADS, "Unduhan Offline", "Tersimpan di perangkat"),
                folder(NODE_PLAYLISTS, "Playlist Anda", "Daftar putar SQLite"),
                folder(NODE_RADIO, "Auto-Radio", "Mix otomatis cerdas")
            )
            parentId == NODE_FAVORITES -> fetchTracks("/api/db/favorites")
            parentId == NODE_DOWNLOADS -> {
                val obj = JSONObject(httpGet("/api/downloads").ifBlank { "{}" })
                val arr = obj.optJSONArray("downloads") ?: JSONArray()
                val out = ArrayList<MediaItem>()
                for (i in 0 until minOf(arr.length(), 100)) {
                    val o = arr.optJSONObject(i) ?: continue
                    val file = o.optString("file_name", o.optString("filename", ""))
                    val id = o.optString("id", o.optString("track_id", "dl_$i"))
                    val title = o.optString("title", "RushTune Track")
                    val artist = o.optString("artist", "RushTune")
                    val thumb = o.optString("thumbnail", "")
                    val uri = if (file.isNotBlank()) BASE_URL + "/downloads/" + enc(file) else proxyUri(id, title, artist)
                    out.add(
                        MediaItem.Builder()
                            .setMediaId(id)
                            .setUri(uri)
                            .setMediaMetadata(meta(title, artist, thumb, playable = true))
                            .build()
                    )
                }
                out
            }
            parentId == NODE_PLAYLISTS -> {
                val arr = JSONArray(httpGet("/api/db/playlists").ifBlank { "[]" })
                val out = ArrayList<MediaItem>()
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    val id = o.optString("id", "")
                    if (id.isBlank()) continue
                    val name = o.optString("name", "Playlist")
                    val count = o.optInt("track_count", 0)
                    out.add(folder(PLAYLIST_PREFIX + id, name, "$count lagu"))
                }
                out
            }
            parentId.startsWith(PLAYLIST_PREFIX) -> {
                val pid = parentId.removePrefix(PLAYLIST_PREFIX)
                fetchTracks("/api/db/playlist-tracks?playlist_id=" + enc(pid))
            }
            parentId == NODE_RADIO -> {
                val obj = JSONObject(httpGet("/api/radio").ifBlank { "{}" })
                fromJsonTracks(obj.optJSONArray("tracks") ?: JSONArray())
            }
            else -> emptyList()
        }
    }

    private fun fromJsonTracks(arr: JSONArray, limit: Int = 100): List<MediaItem> {
        val out = ArrayList<MediaItem>()
        val n = minOf(arr.length(), limit)
        for (i in 0 until n) {
            val o = arr.optJSONObject(i) ?: continue
            val id = o.optString("id", o.optString("track_id", o.optString("videoId", "")))
            val title = o.optString("title", "RushTune Track")
            val artist = o.optString("artist", "RushTune")
            val thumb = o.optString("thumbnail", "")
            if (id.isBlank()) continue
            out.add(
                MediaItem.Builder()
                    .setMediaId(id)
                    .setUri(proxyUri(id, title, artist))
                    .setMediaMetadata(meta(title, artist, thumb, playable = true))
                    .build()
            )
        }
        return out
    }

    private fun fetchTracks(path: String): List<MediaItem> {
        val body = httpGet(path)
        if (body.isBlank()) return emptyList()
        val trimmed = body.trim()
        return if (trimmed.startsWith("[")) {
            fromJsonTracks(JSONArray(trimmed))
        } else {
            val obj = JSONObject(trimmed)
            val arr = obj.optJSONArray("tracks") ?: obj.optJSONArray("results") ?: JSONArray()
            fromJsonTracks(arr)
        }
    }

    private fun folder(id: String, title: String, subtitle: String): MediaItem =
        MediaItem.Builder()
            .setMediaId(id)
            .setMediaMetadata(
                MediaMetadata.Builder()
                    .setTitle(title)
                    .setSubtitle(subtitle)
                    .setIsBrowsable(true)
                    .setIsPlayable(false)
                    .setMediaType(MediaMetadata.MEDIA_TYPE_FOLDER_MIXED)
                    .build()
            )
            .build()

    private fun meta(title: String, artist: String, thumb: String, playable: Boolean): MediaMetadata =
        MediaMetadata.Builder()
            .setTitle(title)
            .setArtist(artist)
            .setIsBrowsable(false)
            .setIsPlayable(playable)
            .setMediaType(MediaMetadata.MEDIA_TYPE_MUSIC)
            .apply { if (thumb.isNotBlank()) setArtworkUri(Uri.parse(thumb)) }
            .build()

    private fun proxyUri(id: String, title: String, artist: String): String =
        "$BASE_URL/api/proxy-audio?id=${enc(id)}&title=${enc(title)}&artist=${enc(artist)}"

    /** Pastikan setiap MediaItem punya URI yang bisa diputar ExoPlayer. */
    private fun resolvePlayable(item: MediaItem): MediaItem {
        if (item.localConfiguration != null) return item
        val id = item.mediaId
        val md = item.mediaMetadata
        val title = md.title?.toString() ?: ""
        val artist = md.artist?.toString() ?: ""
        val uri = when {
            id.startsWith("http://") || id.startsWith("https://") -> id
            else -> proxyUri(id, title, artist)
        }
        return item.buildUpon().setUri(uri).build()
    }
}
