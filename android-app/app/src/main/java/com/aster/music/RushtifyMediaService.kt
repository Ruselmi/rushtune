package com.aster.music

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.database.StandaloneDatabaseProvider
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.ResolvingDataSource
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaLibraryService.LibraryParams
import androidx.media3.session.MediaLibraryService.MediaLibrarySession
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionError
import androidx.media3.session.SessionResult
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import com.google.common.util.concurrent.SettableFuture
import java.util.concurrent.Executors
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/**
 * Service audio utama (proses :audio) berbasis Media3 ExoPlayer + MediaLibrarySession.
 *
 * Tahap 1 (Engine Metrolist):
 * - SimpleCache 250 MB disk (100 MB - 1 GB) dengan LRU Evictor → cache hit < 100 ms.
 * - ResolvingDataSource direct ke googlevideo.com (tanpa hop proxy 127.0.0.1:7180).
 * - Parallel InnerTube client race + StreamUrlCache persisten + silent retry 2x (0% auto-skip).
 * - Hardware Audio Offload + zero-copy bypass saat DSP mati / layar mati.
 * - Hybrid DSEE-Lite DSP + 4-Layer Neural BWE Lite + Volume Normalization + Silence Detector.
 * - Bluetooth AAC Auto-Match (itag 140/141) + MediaRouter2 Audio Output Switcher.
 * - Pre-resolve URL lagu berikutnya di 10% progres.
 */
@OptIn(UnstableApi::class)
class RushtifyMediaService : MediaLibraryService() {

    private lateinit var player: ExoPlayer
    private var audioSink: DefaultAudioSink? = null
    private var simpleCache: SimpleCache? = null
    private var cacheBytes = 0L
    private var sinkUsesDsp = false
    private var librarySession: MediaLibrarySession? = null
    private val mainHandler = Handler(Looper.getMainLooper())

    // Library browse/search memanggil engine lokal (HTTP) — jalankan di thread khusus,
    // JANGAN di looper aplikasi service (memblokir transport & custom commands).
    private val libExecutor = Executors.newSingleThreadExecutor { r ->
        Thread(r, "rushtune-library").apply { isDaemon = true }
    }

    lateinit var resolver: InnerTubeStreamResolver
        private set
    lateinit var codecMonitor: BluetoothCodecMonitor
        private set
    lateinit var outputRouter: AudioOutputRouter
        private set

    @Volatile
    var config: AudioEngineConfig = AudioEngineConfig()
        private set
    @Volatile
    var lastResolved: InnerTubeStreamResolver.ResolvedStream? = null
        private set
    @Volatile
    var screenOff: Boolean = false
        private set

    @Volatile private var btResumePending: Boolean = false
    @Volatile private var lastCodecWireless: Boolean = false

    private var lastPrefetchKey = ""
    private var lastPrefetchSourceId = ""
    private var crossfadeArmed = false
    private var sharedCacheFactory: CacheDataSource.Factory? = null
    private var crossfadePlayer: ExoPlayer? = null
    private var crossfadeInProgress = false
    private var crossfadeReadyStarted = false
    private var crossfadeTargetIndex = C.INDEX_UNSET
    private var crossfadeStartMs = 0L
    private var crossfadeDurMs = 5000L
    private var errorRetryKey = ""
    private var errorRetryCount = 0

    private val crossfadeRampRunnable = object : Runnable {
        override fun run() {
            if (!crossfadeInProgress || !::player.isInitialized) return
            val cp = crossfadePlayer ?: run {
                cancelCrossfadeBlend(restoreVol = true)
                return
            }
            val nowMs = android.os.SystemClock.elapsedRealtime()
            if (!crossfadeReadyStarted) {
                if (cp.playbackState == Player.STATE_READY || (nowMs - crossfadeStartMs) >= 2500L) {
                    crossfadeReadyStarted = true
                    crossfadeStartMs = nowMs
                } else {
                    mainHandler.postDelayed(this, 25L)
                    return
                }
            }
            val elapsed = (nowMs - crossfadeStartMs).coerceAtLeast(0L)
            val progress = (elapsed.toFloat() / crossfadeDurMs.coerceAtLeast(1000L)).coerceIn(0f, 1f)
            val theta = progress * (Math.PI / 2.0)
            // Equal-power trigonometric crossfade (40fps): musik lama melemah halus, musik baru naik halus tanpa jeda
            player.volume = kotlin.math.cos(theta).toFloat().coerceIn(0f, 1f)
            cp.volume = kotlin.math.sin(theta).toFloat().coerceIn(0f, 1f)

            val outgoingEnded = player.playbackState == Player.STATE_ENDED
            val outgoingSilent = crossfadeReadyStarted && progress >= 0.45f && stemProcessor.currentLufs < -44.0
            if (progress >= 1f || outgoingEnded || outgoingSilent) {
                val targetIdx = crossfadeTargetIndex
                val handoffPos = cp.currentPosition.coerceAtLeast(0L)
                cancelCrossfadeBlend(restoreVol = false)
                if (targetIdx in 0 until player.mediaItemCount) {
                    player.seekTo(targetIdx, handoffPos)
                    player.volume = 1f
                    player.play()
                } else {
                    player.volume = 1f
                }
                return
            }
            mainHandler.postDelayed(this, 25L)
        }
    }

    private fun cancelCrossfadeBlend(restoreVol: Boolean = true) {
        mainHandler.removeCallbacks(crossfadeRampRunnable)
        crossfadeInProgress = false
        crossfadeReadyStarted = false
        crossfadeTargetIndex = C.INDEX_UNSET
        crossfadeArmed = false
        try {
            crossfadePlayer?.stop()
            crossfadePlayer?.release()
        } catch (_: Throwable) {}
        crossfadePlayer = null
        if (restoreVol && ::player.isInitialized) {
            try { player.volume = 1f } catch (_: Throwable) {}
        }
    }

    private fun startCrossfadeBlend(nextIndex: Int, durationMs: Long) {
        if (crossfadeInProgress || !::player.isInitialized) return
        val factory = sharedCacheFactory ?: return
        if (nextIndex !in 0 until player.mediaItemCount) return
        val nextItem = player.getMediaItemAt(nextIndex)
        val dur = durationMs.coerceIn(1000L, 20000L)
        try {
            val cp = ExoPlayer.Builder(this)
                .setMediaSourceFactory(DefaultMediaSourceFactory(factory))
                .setHandleAudioBecomingNoisy(false)
                .setWakeMode(C.WAKE_MODE_NETWORK)
                .build()
            cp.volume = 0f
            cp.skipSilenceEnabled = config.silenceSkip
            cp.setMediaItem(nextItem)
            cp.prepare()
            cp.play()
            crossfadePlayer = cp
            crossfadeTargetIndex = nextIndex
            crossfadeDurMs = dur
            crossfadeStartMs = android.os.SystemClock.elapsedRealtime()
            crossfadeReadyStarted = false
            crossfadeInProgress = true
            crossfadeArmed = true
            mainHandler.removeCallbacks(crossfadeRampRunnable)
            mainHandler.postDelayed(crossfadeRampRunnable, 50L)
        } catch (_: Throwable) {
            cancelCrossfadeBlend(restoreVol = true)
        }
    }

    private val progressTicker = object : Runnable {
        override fun run() {
            if (!::player.isInitialized) return
            var nextDelay = 1000L
            try {
                val p = if (player.isPlaying) player else null
                if (p != null) {
                    val dur = p.duration
                    val pos = p.currentPosition
                    if (dur > 0L) {
                        val pct = (pos * 100L) / dur
                        val cfg = config
                        val curId = p.currentMediaItem?.mediaId.orEmpty()
                        if (curId != lastPrefetchSourceId) {
                            lastPrefetchSourceId = curId
                            lastPrefetchKey = ""
                        }
                        // Pre-resolve URL lagu berikutnya saat mencapai 10%
                        // nextMediaItemIndex sadar shuffle (current+1 salah saat shuffle aktif)
                        if (pct >= cfg.preResolvePct.toLong() && pct < cfg.preResolvePct.toLong() + 8L) {
                            val nextIdx = p.nextMediaItemIndex
                            if (nextIdx >= 0 && nextIdx < p.mediaItemCount) {
                                val next = p.getMediaItemAt(nextIdx)
                                val key = next.mediaId
                                if (key.isNotBlank() && key != lastPrefetchKey) {
                                    lastPrefetchKey = key
                                    resolver.prefetch(
                                        key,
                                        next.mediaMetadata.title?.toString().orEmpty(),
                                        next.mediaMetadata.artist?.toString().orEmpty(),
                                        cfg,
                                        AudioEngineConfig.isWifi(this@RushtifyMediaService),
                                        codecMonitor.prefersAac()
                                    )
                                }
                            }
                        }
                        // Automix / true 15s overlapping equal-power blend crossfade
                        val remain = dur - pos
                        val cfMs = if (cfg.automix && cfg.crossfadeSeconds > 0) (cfg.crossfadeSeconds * 1000L).coerceIn(1000L, 20000L) else 0L
                        if (cfMs > 0L && remain <= cfMs + 3000L) {
                            nextDelay = 500L
                        }
                        if (cfMs > 0L && !crossfadeInProgress && dur > cfMs + 4000L && remain in 300L..cfMs && p.hasNextMediaItem()) {
                            startCrossfadeBlend(p.nextMediaItemIndex, remain)
                        } else if (!crossfadeInProgress && crossfadeArmed && pos < 2000L) {
                            crossfadeArmed = false
                            p.volume = 1f
                        }
                    }
                }
            } catch (_: Throwable) {}
            mainHandler.postDelayed(this, nextDelay)
        }
    }

    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            val off = when (intent?.action) {
                Intent.ACTION_SCREEN_OFF -> true
                Intent.ACTION_SCREEN_ON -> false
                else -> return
            }
            screenOff = off
            // Layar mati → auto-bypass DSP agar Hardware Audio Offload aktif (Mode 12 MB)
            stemProcessor.lowPowerMode = off
            applyConfig(config, forceRebuildSink = true)
        }
    }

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
        private const val STREAM_SCHEME = "rushtune"

        // --- IPC engine audio lintas proses :audio (Tahap 2) ---
        // Harus sama persis dengan konstanta di HybridBridge / PlaybackHolder.
        const val CMD_SET_STEMS = "com.rushtune.SET_STEMS"
        const val CMD_SET_AUDIO_CONFIG = "com.rushtune.SET_AUDIO_CONFIG"
        const val CMD_GET_AUDIO_STATUS = "com.rushtune.GET_AUDIO_STATUS"
        const val CMD_GET_OUTPUTS = "com.rushtune.GET_OUTPUTS"
        const val CMD_SELECT_OUTPUT = "com.rushtune.SELECT_OUTPUT"
        const val CMD_PREFETCH = "com.rushtune.PREFETCH"
        const val CMD_CLEAR_CACHE = "com.rushtune.CLEAR_CACHE"
        const val CMD_RETRY_ENGINE = "com.rushtune.RETRY_ENGINE"

        fun audioSessionCommands(): androidx.media3.session.SessionCommands =
            MediaSession.ConnectionResult.DEFAULT_SESSION_AND_LIBRARY_COMMANDS.buildUpon()
                .add(SessionCommand(CMD_SET_STEMS, Bundle()))
                .add(SessionCommand(CMD_SET_AUDIO_CONFIG, Bundle()))
                .add(SessionCommand(CMD_GET_AUDIO_STATUS, Bundle()))
                .add(SessionCommand(CMD_GET_OUTPUTS, Bundle()))
                .add(SessionCommand(CMD_SELECT_OUTPUT, Bundle()))
                .add(SessionCommand(CMD_PREFETCH, Bundle()))
                .add(SessionCommand(CMD_CLEAR_CACHE, Bundle()))
                .add(SessionCommand(CMD_RETRY_ENGINE, Bundle()))
                .build()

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

        @Volatile
        var serviceInstance: RushtifyMediaService? = null
            private set

        val stemProcessor = StemAudioProcessor()

        private fun enc(v: String): String = URLEncoder.encode(v, "UTF-8")

        /** URI logis yang dipakai ExoPlayer sebagai cache key stabil (URL signed berubah, cache tetap hit). */
        fun streamUri(id: String, title: String, artist: String): String {
            return "$STREAM_SCHEME://${enc(id)}?title=${enc(title)}&artist=${enc(artist)}"
        }

        @JvmStatic
        private external fun startRushtifyEngine(port: Int): Int

        fun retryEngineIfNeeded() {
            if (engineStarted || !engineRequested || !libLoaded) return
            synchronized(Companion) {
                if (engineStarted || retryInFlight) return
                retryInFlight = true
            }
            Thread {
                try {
                    val r = startRushtifyEngine(ENGINE_PORT)
                    if (r == 1) engineStarted = true
                } catch (_: Throwable) {
                } finally {
                    retryInFlight = false
                }
            }.start()
        }
    }

    override fun onCreate() {
        super.onCreate()
        serviceInstance = this

        startRustEngineIfNeeded()

        config = AudioEngineConfig.load(this)
        resolver = InnerTubeStreamResolver(this)
        codecMonitor = BluetoothCodecMonitor(this) { codec ->
            Log.d(TAG, "Bluetooth codec berubah: $codec")
            // Tahap 4 Resume Bluetooth: ingat pemutaran aktif saat BT hilang,
            // lanjutkan otomatis hanya bila opsi aktif dan BT tersambung lagi.
            try {
                // Jangan panggil codecMonitor di sini: callback bisa terpicu dari
                // refresh() di dalam konstruktornya sebelum assignment selesai (lateinit).
                val up = codec.uppercase()
                val nowWireless = up == "AAC" || up == "SBC" || up == "LDAC" || up.contains("APTX") || up == "BT"
                if (!nowWireless && lastCodecWireless && ::player.isInitialized && player.playWhenReady) {
                    btResumePending = true
                }
                if (nowWireless) lastCodecWireless = true else if (codec != "UNKNOWN") lastCodecWireless = false
                if (nowWireless && btResumePending && config.resumeOnBluetooth) {
                    btResumePending = false
                    if (::player.isInitialized && !player.isPlaying) {
                        Log.i(TAG, "Resume Bluetooth: memutar ulang")
                        player.play()
                    }
                }
            } catch (_: Throwable) {}
            applyConfig(config)
        }
        outputRouter = AudioOutputRouter(this)
        stemProcessor.setEnhancement(
            dseeBwe = config.dseeBwe,
            normalization = config.volumeNormalization,
            targetLufs = config.loudnessTarget,
            silenceSkip = config.silenceSkip,
            lowPower = screenOff,
            bweStrength = config.bweStrengthPct
        )
        stemProcessor.onSilenceDetected = { ms ->
            Log.d(TAG, "Silence terdeteksi ${ms} ms")
            if (config.silenceSkip && ms >= 1400L) {
                mainHandler.post {
                    try {
                        if (!::player.isInitialized || !player.isPlaying) return@post
                        val dur = player.duration
                        val pos = player.currentPosition
                        val remain = dur - pos
                        if (dur > 15_000L && remain in 400L..20_000L && player.hasNextMediaItem()) {
                            if (config.automix && config.crossfadeSeconds > 0 && !crossfadeInProgress) {
                                startCrossfadeBlend(player.nextMediaItemIndex, remain.coerceAtMost(config.crossfadeSeconds * 1000L))
                            } else if (!crossfadeInProgress) {
                                player.seekToNextMediaItem()
                            }
                        }
                    } catch (_: Throwable) {}
                }
            }
        }

        buildCache(config.cacheSizeMb)
        val needDsp = stemProcessor.requiresPcmProcessing()
        player = buildPlayer(needDsp)
        sinkUsesDsp = needDsp
        player.repeatMode = Player.REPEAT_MODE_OFF
        audioSessionId = player.audioSessionId
        player.addListener(playerListener)

        try {
            val filter = IntentFilter(Intent.ACTION_SCREEN_ON).apply { addAction(Intent.ACTION_SCREEN_OFF) }
            registerReceiver(screenReceiver, filter)
        } catch (t: Throwable) {
            Log.w(TAG, "screenReceiver: ${t.message}")
        }
        mainHandler.post(progressTicker)

        val sessionActivity = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val callback = object : MediaLibrarySession.Callback {
            // Terima custom commands engine audio (lintas proses :audio)
            override fun onConnect(
                session: MediaSession,
                controller: MediaSession.ControllerInfo
            ): MediaSession.ConnectionResult {
                // Custom commands engine (config/cache) HANYA untuk aplikasi ini sendiri.
                // Controller lain (Android Auto/SystemUI) tetap dapat browse & transport standar.
                val isOwnApp = controller.packageName == packageName
                val commands = if (isOwnApp) {
                    audioSessionCommands()
                } else {
                    MediaSession.ConnectionResult.DEFAULT_SESSION_AND_LIBRARY_COMMANDS
                }
                return MediaSession.ConnectionResult.accept(
                    commands,
                    MediaSession.ConnectionResult.DEFAULT_PLAYER_COMMANDS
                )
            }

            override fun onCustomCommand(
                session: MediaSession,
                controller: MediaSession.ControllerInfo,
                command: SessionCommand,
                args: Bundle
            ): ListenableFuture<SessionResult> {
                if (controller.packageName != packageName) {
                    return Futures.immediateFuture(SessionResult(SessionResult.RESULT_ERROR_PERMISSION_DENIED))
                }
                val result = handleAudioCustomCommand(command.customAction, args)
                return Futures.immediateFuture(result)
            }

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
                val future = SettableFuture.create<LibraryResult<ImmutableList<MediaItem>>>()
                libExecutor.execute {
                    val items = try {
                        loadChildren(parentId)
                    } catch (t: Throwable) {
                        Log.w(TAG, "loadChildren($parentId): ${t.message}")
                        emptyList()
                    }
                    val paged = if (pageSize > 0) {
                        val from = (page.coerceAtLeast(0) * pageSize).coerceAtMost(items.size)
                        items.subList(from, (from + pageSize).coerceAtMost(items.size))
                    } else {
                        items
                    }
                    future.set(LibraryResult.ofItemList(ImmutableList.copyOf(paged), params))
                }
                return future
            }

            // Wajib untuk browse/subscribe Android Auto (MediaBrowserCompat)
            override fun onGetItem(
                session: MediaLibrarySession,
                browser: MediaSession.ControllerInfo,
                mediaId: String
            ): ListenableFuture<LibraryResult<MediaItem>> {
                val future = SettableFuture.create<LibraryResult<MediaItem>>()
                libExecutor.execute {
                    val item = resolveSingleItem(mediaId)
                    if (item != null) {
                        future.set(LibraryResult.ofItem(item, null))
                    } else {
                        future.set(
                            LibraryResult.ofError(SessionError.ERROR_BAD_VALUE, null)
                        )
                    }
                }
                return future
            }

            override fun onAddMediaItems(
                session: MediaSession,
                controller: MediaSession.ControllerInfo,
                mediaItems: MutableList<MediaItem>
            ): ListenableFuture<MutableList<MediaItem>> {
                val resolved = ArrayList<MediaItem>(mediaItems.size)
                for (item in mediaItems) resolved.add(resolvePlayable(item))
                return Futures.immediateFuture(resolved)
            }

            override fun onSearch(
                session: MediaLibrarySession,
                browser: MediaSession.ControllerInfo,
                query: String,
                params: LibraryParams?
            ): ListenableFuture<LibraryResult<Void>> {
                val future = SettableFuture.create<LibraryResult<Void>>()
                libExecutor.execute {
                    val count = try {
                        fetchTracks("/api/search?q=" + enc(query) + "&filter=songs&country=ID").size
                    } catch (_: Throwable) {
                        0
                    }
                    try { session.notifySearchResultChanged(browser, query, count, params) } catch (_: Throwable) {}
                    future.set(LibraryResult.ofVoid(params))
                }
                return future
            }

            override fun onGetSearchResult(
                session: MediaLibrarySession,
                browser: MediaSession.ControllerInfo,
                query: String,
                page: Int,
                pageSize: Int,
                params: LibraryParams?
            ): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> {
                val future = SettableFuture.create<LibraryResult<ImmutableList<MediaItem>>>()
                libExecutor.execute {
                    val items = try {
                        fetchTracks("/api/search?q=" + enc(query) + "&filter=songs&country=ID")
                    } catch (_: Throwable) {
                        emptyList()
                    }
                    val from = (page.coerceAtLeast(0) * pageSize.coerceAtLeast(1)).coerceAtMost(items.size)
                    val to = (from + pageSize.coerceAtLeast(1)).coerceAtMost(items.size)
                    future.set(LibraryResult.ofItemList(ImmutableList.copyOf(items.subList(from, to)), params))
                }
                return future
            }
        }

        librarySession = MediaLibrarySession.Builder(this, player, callback)
            .setSessionActivity(sessionActivity)
            .setId("RushtifyExoSession")
            .build()
    }

    private fun startRustEngineIfNeeded() {
        try {
            val shouldStart = synchronized(Companion) {
                if (engineRequested) false else {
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
                            if (startRushtifyEngine(ENGINE_PORT) == 1) {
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
                }.start()
            }
        } catch (t: Throwable) {
            engineStarted = false
            Log.w(TAG, "lib rushtify tidak dapat dimuat: ${t.message}")
        }
    }

    // ---------- Audio Engine Pipeline ----------

    private fun buildCache(sizeMb: Int) {
        val targetBytes = sizeMb.coerceIn(100, 1024) * 1024L * 1024L
        if (simpleCache != null && cacheBytes == targetBytes) return
        try { simpleCache?.release() } catch (_: Throwable) {}
        val dir = File(cacheDir, "exo_audio")
        val evictor = LeastRecentlyUsedCacheEvictor(targetBytes)
        simpleCache = SimpleCache(dir, evictor, StandaloneDatabaseProvider(this))
        cacheBytes = targetBytes
        Log.i(TAG, "SimpleCache siap: ${sizeMb} MB disk (RAM index ~1-2 MB)")
    }

    private fun buildPlayer(withDsp: Boolean): ExoPlayer {
        val httpFactory = DefaultHttpDataSource.Factory()
            .setConnectTimeoutMs(2500)
            .setReadTimeoutMs(6000)
            .setAllowCrossProtocolRedirects(true)
            .setUserAgent(InnerTubeStreamResolver.ANDROID_VR_UA)

        // ResolvingDataSource: mengubah URI logis → URL googlevideo.com langsung
        // dengan silent retry 2x lintas client sebelum ExoPlayer menerima error.
        val resolvingFactory = ResolvingDataSource.Factory(httpFactory) { spec -> resolveDataSpec(spec) }

        val cacheFactory = CacheDataSource.Factory()
            .setCache(simpleCache!!)
            .setUpstreamDataSourceFactory(resolvingFactory)
            .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR)
        sharedCacheFactory = cacheFactory

        val isUltraBit = config.wifiQuality == "ultrabit" || config.cellularQuality == "ultrabit"
        val sink = DefaultAudioSink.Builder(this)
            .setEnableFloatOutput(isUltraBit)
            .setEnableAudioTrackPlaybackParams(false)
            .setAudioProcessors(if (withDsp) arrayOf(stemProcessor) else emptyArray())
            .build()
        // API 29+: 0 = non-offload (DSP / skipSilence aktif), 1 = Hardware Audio Offload preferred
        if (android.os.Build.VERSION.SDK_INT >= 29) {
            sink.setOffloadMode(if (withDsp || config.silenceSkip || !config.audioOffload) 0 else 1)
        }
        audioSink = sink

        val renderersFactory = object : DefaultRenderersFactory(this) {
            override fun buildAudioSink(
                context: android.content.Context,
                enableFloatOutput: Boolean,
                enableAudioTrackPlaybackParams: Boolean
            ): AudioSink = sink
        }

        val audioAttrs = AudioAttributes.Builder()
            .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
            .setUsage(C.USAGE_MEDIA)
            .build()

        val loadControl = DefaultLoadControl.Builder()
            .setBufferDurationsMs(15_000, 30_000, 1_500, 3_000)
            .setTargetBufferBytes(8 * 1024 * 1024)
            .setPrioritizeTimeOverSizeThresholds(false)
            .build()

        return ExoPlayer.Builder(this, renderersFactory)
            .setMediaSourceFactory(DefaultMediaSourceFactory(cacheFactory))
            .setAudioAttributes(audioAttrs, true)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .setLoadControl(loadControl)
            .build()
            .apply { skipSilenceEnabled = config.silenceSkip }
    }

    /** Resolver inti yang dipanggil ExoPlayer setiap kali butuh stream baru. */
    private fun resolveDataSpec(spec: DataSpec): DataSpec {
        val uri = spec.uri
        val scheme = uri.scheme?.lowercase().orEmpty()
        val host = uri.host?.lowercase().orEmpty()
        val path = uri.path.orEmpty()

        // Sudah URL langsung dari googlevideo.com (dari JS / preset)
        if (host.endsWith("googlevideo.com")) return spec

        // File offline lokal dari engine Rust: tetap lewat localhost
        if ((host == "127.0.0.1" || host == "localhost") && path.startsWith("/downloads/")) return spec

        // Legacy proxy URI dari UI lama → ubah ke direct resolver tanpa hop proxy
        var vid = ""
        var title = ""
        var artist = ""
        if (scheme == STREAM_SCHEME) {
            vid = uri.host.orEmpty()
            title = uri.getQueryParameter("title").orEmpty()
            artist = uri.getQueryParameter("artist").orEmpty()
        } else if (host == "127.0.0.1" || host == "localhost") {
            if (path.startsWith("/api/proxy-audio")) {
                vid = uri.getQueryParameter("id").orEmpty()
                title = uri.getQueryParameter("title").orEmpty()
                artist = uri.getQueryParameter("artist").orEmpty()
                val direct = uri.getQueryParameter("url").orEmpty()
                if (direct.isNotBlank() && URL(direct).host.endsWith("googlevideo.com")) {
                    return spec.buildUpon().setUri(Uri.parse(direct)).build()
                }
            } else {
                return spec
            }
        } else {
            return spec
        }

        if (vid.isBlank()) return spec
        val resolved = resolver.resolve(
            vid, title, artist, config,
            AudioEngineConfig.isWifi(this),
            codecMonitor.prefersAac()
        )
        lastResolved = resolved
        val ua = resolved.userAgent.ifBlank { resolver.userAgentForClient(resolved.client) }
        Log.d(TAG, "Direct stream: $vid → ${resolved.badge()} (${resolved.client}, cache=${resolved.fromCache})")
        return spec.buildUpon()
            .setUri(Uri.parse(resolved.url))
            .setHttpRequestHeaders(mapOf("User-Agent" to ua))
            .build()
    }

    private val playerListener = object : Player.Listener {
        override fun onAudioSessionIdChanged(sessionId: Int) {
            if (sessionId > 0) audioSessionId = sessionId
        }

        override fun onPlaybackStateChanged(state: Int) {
            if (state == Player.STATE_READY) {
                errorRetryCount = 0
                errorRetryKey = ""
            }
        }

        override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
            errorRetryCount = 0
            errorRetryKey = ""
            if (crossfadeInProgress && reason != Player.MEDIA_ITEM_TRANSITION_REASON_SEEK) {
                cancelCrossfadeBlend(restoreVol = true)
            }
        }

        override fun onIsPlayingChanged(isPlaying: Boolean) {
            if (!isPlaying && crossfadeInProgress) {
                cancelCrossfadeBlend(restoreVol = true)
            }
        }

        override fun onPlayerError(error: PlaybackException) {
            val ioError = error.errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED ||
                error.errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT ||
                error.errorCode == PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS ||
                error.errorCode == PlaybackException.ERROR_CODE_IO_READ_POSITION_OUT_OF_RANGE ||
                error.errorCode == PlaybackException.ERROR_CODE_IO_FILE_NOT_FOUND
            if (ioError) {
                // Cache signed URL yang mungkin kedaluwarsa, retry berikutnya memakai URL baru
                resolver.cache().invalidate(player.currentMediaItem?.mediaId.orEmpty())
            }
            // Default OFF: jangan pernah auto-skip karena error jaringan sesaat (0% auto-skip).
            if (config.autoSkipOnError && ioError && player.hasNextMediaItem()) {
                Log.w(TAG, "autoSkipOnError=ON → lompat ke lagu berikutnya: ${error.errorCodeName}")
                player.seekToNextMediaItem()
            } else if (ioError) {
                // Silent retry di level playback: URL sudah di-invalidate di atas,
                // prepare() akan resolve ulang lagu yang sama (maks 2× per lagu, reset saat READY).
                val key = player.currentMediaItem?.mediaId.orEmpty()
                if (key != errorRetryKey) {
                    errorRetryKey = key
                    errorRetryCount = 0
                }
                if (errorRetryCount < 2) {
                    errorRetryCount++
                    Log.w(TAG, "Silent retry prepare ${errorRetryCount}/2 lagu yang sama: ${error.errorCodeName}")
                    try { player.prepare() } catch (t: Throwable) {
                        Log.w(TAG, "Silent retry prepare gagal: ${t.message}")
                    }
                } else {
                    Log.w(TAG, "Playback error, retry habis (autoSkip=${config.autoSkipOnError}): ${error.errorCodeName} ${error.message}")
                }
            } else {
                Log.w(TAG, "Playback error (autoSkip=${config.autoSkipOnError}): ${error.errorCodeName} ${error.message}")
            }
        }
    }

    /**
     * Tangani perintah engine dari proses UI (HybridBridge/PlaybackHolder).
     * Dijalankan di looper aplikasi service; operasi berat (rebuild player)
     * diposting ke mainHandler bila dipanggil dari thread lain.
     */
    private fun handleAudioCustomCommand(action: String?, args: Bundle): SessionResult {
        fun ok(extras: Bundle = Bundle()) = SessionResult(SessionResult.RESULT_SUCCESS, extras)
        return try {
            when (action) {
                CMD_SET_STEMS -> {
                    stemProcessor.setStems(
                        args.getInt("vocal", 100),
                        args.getInt("guitar", 100),
                        args.getInt("bass", 100),
                        args.getInt("drum", 100),
                        args.getInt("piano", 100)
                    )
                    mainHandler.post { applyConfig(config) }
                    ok()
                }
                CMD_SET_AUDIO_CONFIG -> {
                    val json = args.getString("json").orEmpty()
                    if (json.isNotBlank()) {
                        val cfg = AudioEngineConfig.mergeWithWebSettings(this, JSONObject(json))
                        mainHandler.post { applyConfig(cfg) }
                    }
                    ok()
                }
                CMD_GET_AUDIO_STATUS -> ok(Bundle().apply {
                    putString("json", audioStatusJson())
                    putInt("sessionId", audioSessionId)
                })
                CMD_GET_OUTPUTS -> ok(Bundle().apply {
                    putString("json", outputDevicesJson())
                })
                CMD_SELECT_OUTPUT -> {
                    var selected = false
                    outputRouter.selectDevice(args.getString("routeId").orEmpty()) { selected = it }
                    ok(Bundle().apply { putBoolean("selected", selected) })
                }
                CMD_PREFETCH -> {
                    resolver.prefetch(
                        args.getString("id").orEmpty(),
                        args.getString("title").orEmpty(),
                        args.getString("artist").orEmpty(),
                        config,
                        AudioEngineConfig.isWifi(this),
                        codecMonitor.prefersAac()
                    )
                    ok()
                }
                CMD_CLEAR_CACHE -> {
                    mainHandler.post { clearStreamCache() }
                    ok()
                }
                CMD_RETRY_ENGINE -> {
                    retryEngineIfNeeded()
                    ok(Bundle().apply { putBoolean("engineStarted", engineStarted) })
                }
                else -> SessionResult(SessionResult.RESULT_ERROR_NOT_SUPPORTED)
            }
        } catch (t: Throwable) {
            Log.w(TAG, "handleAudioCustomCommand($action): ${t.message}")
            SessionResult(SessionResult.RESULT_ERROR_UNKNOWN)
        }
    }

    /** Terapkan konfigurasi engine secara live (tanpa restart aplikasi). */
    fun applyConfig(newConfig: AudioEngineConfig, forceRebuildSink: Boolean = false) {
        config = newConfig
        AudioEngineConfig.save(this, newConfig)
        stemProcessor.lowPowerMode = screenOff
        stemProcessor.setEnhancement(
            dseeBwe = newConfig.dseeBwe,
            normalization = newConfig.volumeNormalization,
            targetLufs = newConfig.loudnessTarget,
            silenceSkip = newConfig.silenceSkip,
            lowPower = screenOff
        )
        if (::player.isInitialized) {
            player.skipSilenceEnabled = newConfig.silenceSkip
        }
        val sizeChanged = cacheBytes != newConfig.cacheSizeMb.coerceIn(100, 1024) * 1024L * 1024L
        if (sizeChanged) buildCache(newConfig.cacheSizeMb)

        val needDsp = stemProcessor.requiresPcmProcessing() && !screenOff
        if (needDsp != sinkUsesDsp || sizeChanged || forceRebuildSink) {
            rebuildPlayerKeepingPosition(needDsp)
        } else if (android.os.Build.VERSION.SDK_INT >= 29) {
            audioSink?.setOffloadMode(if (needDsp || newConfig.silenceSkip || !newConfig.audioOffload) 0 else 1)
        }
        Log.d(TAG, "AudioEngine config: cache=${newConfig.cacheSizeMb}MB wifi=${newConfig.wifiQuality} cellular=${newConfig.cellularQuality} dsp=$needDsp offload=${newConfig.audioOffload} autoSkip=${newConfig.autoSkipOnError}")
    }

    private fun rebuildPlayerKeepingPosition(withDsp: Boolean) {
        if (!::player.isInitialized) return
        try {
            val items = (0 until player.mediaItemCount).map { player.getMediaItemAt(it) }
            val idx = player.currentMediaItemIndex
            val pos = player.currentPosition
            val wasPlaying = player.playWhenReady
            val repeat = player.repeatMode
            val shuffle = player.shuffleModeEnabled
            player.removeListener(playerListener)
            player.release()
            player = buildPlayer(withDsp)
            sinkUsesDsp = withDsp
            audioSessionId = player.audioSessionId
            player.addListener(playerListener)
            if (items.isNotEmpty()) {
                player.setMediaItems(items, idx.coerceIn(0, items.size - 1), pos.coerceAtLeast(0L))
                player.repeatMode = repeat
                player.shuffleModeEnabled = shuffle
                player.prepare()
                player.playWhenReady = wasPlaying
            }
        } catch (t: Throwable) {
            Log.w(TAG, "rebuildPlayerKeepingPosition: ${t.message}")
        }
    }

    fun audioStatusJson(): String {
        val codec = codecMonitor.codec()
        val res = lastResolved
        return JSONObject().apply {
            put("codec", codec)
            put("streamCodec", res?.codec ?: "Opus")
            put("bitrateKbps", res?.bitrateKbps ?: 0)
            put("itag", res?.itag ?: 0)
            put("resolvedBy", res?.client ?: "")
            put("cacheHit", res?.fromCache ?: false)
            put("cacheBytes", simpleCache?.cacheSpace ?: 0L)
            put("cacheSizeMb", config.cacheSizeMb)
            put("streamUrlCacheEntries", resolver.cache().size())
            put("offloadActive", sinkUsesDsp == false && config.audioOffload && android.os.Build.VERSION.SDK_INT >= 29)
            put("dspActive", sinkUsesDsp)
            put("lufs", stemProcessor.currentLufs)
            put("screenOff", screenOff)
            put("wifiQuality", config.wifiQuality)
            put("cellularQuality", config.cellularQuality)
            put("autoSkipOnError", config.autoSkipOnError)
            put("dseeBwe", config.dseeBwe)
            put("volumeNormalization", config.volumeNormalization)
            put("audioOffload", config.audioOffload)
            put("bluetoothAacMatch", config.bluetoothAacMatch)
            put("isWifi", AudioEngineConfig.isWifi(this@RushtifyMediaService))
            put("prefersAac", codecMonitor.prefersAac())
            put("preResolvePct", config.preResolvePct)
            put("crossfadeSeconds", config.crossfadeSeconds)
        }.toString()
    }

    fun outputDevicesJson(): String {
        val arr = JSONArray()
        for (d in outputRouter.listDevices()) {
            arr.put(JSONObject().apply {
                put("id", d.id)
                put("name", d.name)
                put("selected", d.isSelected)
                put("type", d.type)
            })
        }
        return JSONObject().put("devices", arr).toString()
    }

    fun invalidateStreamCache(videoId: String) {
        resolver.cache().invalidate(videoId)
    }

    fun clearStreamCache() {
        resolver.cache().clear()
        // Lepaskan player lama DULU agar tidak ada yang memakai SimpleCache saat dirilis/dihapus
        try { rebuildPlayerKeepingPosition(sinkUsesDsp) } catch (_: Throwable) {}
        try { simpleCache?.release() } catch (_: Throwable) {}
        simpleCache = null
        try { File(cacheDir, "exo_audio").deleteRecursively() } catch (_: Throwable) {}
        buildCache(config.cacheSizeMb)
        rebuildPlayerKeepingPosition(sinkUsesDsp)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)
        return START_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // Tahap 4 Stop on Task Clear: berhenti total hanya bila opsi diaktifkan pengguna.
        // Jika mati (default), tetap biarkan musik menyala di background meski app ditutup/dihapus dari Recent Apps.
        if (config.stopOnTaskClear) {
            try { librarySession?.release() } catch (_: Throwable) {}
            librarySession = null
            try {
                if (::player.isInitialized) {
                    player.stop()
                    player.release()
                }
            } catch (_: Throwable) {}
            stopSelf()
            super.onTaskRemoved(rootIntent)
            return
        }
        val keepAlive = ::player.isInitialized && (
            player.isPlaying ||
            player.playWhenReady ||
            player.playbackState == Player.STATE_BUFFERING
        )
        if (!keepAlive) {
            super.onTaskRemoved(rootIntent)
        }
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaLibrarySession? = librarySession

    override fun onDestroy() {
        serviceInstance = null
        cancelCrossfadeBlend(restoreVol = false)
        try { libExecutor.shutdownNow() } catch (_: Throwable) {}
        mainHandler.removeCallbacks(progressTicker)
        try { unregisterReceiver(screenReceiver) } catch (_: Throwable) {}
        librarySession?.run {
            player.removeListener(playerListener)
            player.release()
            release()
        }
        librarySession = null
        try { simpleCache?.release() } catch (_: Throwable) {}
        simpleCache = null
        try { resolver.shutdown() } catch (_: Throwable) {}
        try { codecMonitor.release() } catch (_: Throwable) {}
        try { outputRouter.release() } catch (_: Throwable) {}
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

    /** Resolusi satu item untuk onGetItem (Android Auto subscribe/browse). */
    private fun resolveSingleItem(mediaId: String): MediaItem? {
        return try {
            when (mediaId) {
                ROOT_ID -> folder(ROOT_ID, "RushTune", "Musik Anda")
                NODE_FAVORITES -> folder(NODE_FAVORITES, "Lagu Favorit", "Koleksi disukai")
                NODE_DOWNLOADS -> folder(NODE_DOWNLOADS, "Unduhan Offline", "Tersimpan di perangkat")
                NODE_PLAYLISTS -> folder(NODE_PLAYLISTS, "Playlist Anda", "Daftar putar SQLite")
                NODE_RADIO -> folder(NODE_RADIO, "Auto-Radio", "Mix otomatis cerdas")
                else -> {
                    if (mediaId.startsWith(PLAYLIST_PREFIX)) {
                        loadChildren(NODE_PLAYLISTS).firstOrNull { it.mediaId == mediaId }
                    } else {
                        val favs = try { fetchTracks("/api/db/favorites") } catch (_: Throwable) { emptyList() }
                        favs.firstOrNull { it.mediaId == mediaId }
                            ?: try { loadChildren(NODE_DOWNLOADS).firstOrNull { it.mediaId == mediaId } } catch (_: Throwable) { null }
                            ?: MediaItem.Builder()
                                .setMediaId(mediaId)
                                .setUri(streamUri(mediaId, "", ""))
                                .setMediaMetadata(meta(mediaId, "", "", playable = true))
                                .build()
                    }
                }
            }
        } catch (t: Throwable) {
            Log.w(TAG, "resolveSingleItem($mediaId): ${t.message}")
            null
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
                    val uri = if (file.isNotBlank()) BASE_URL + "/downloads/" + enc(file) else streamUri(id, title, artist)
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
                    .setUri(streamUri(id, title, artist))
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

    /** Pastikan setiap MediaItem memakai URI logis direct-resolver (bukan proxy localhost). */
    private fun resolvePlayable(item: MediaItem): MediaItem {
        if (item.localConfiguration != null) return item
        val id = item.mediaId
        val md = item.mediaMetadata
        val title = md.title?.toString() ?: ""
        val artist = md.artist?.toString() ?: ""
        val uri = when {
            id.startsWith("http://") || id.startsWith("https://") -> id
            else -> streamUri(id, title, artist)
        }
        return item.buildUpon().setUri(uri).build()
    }
}
