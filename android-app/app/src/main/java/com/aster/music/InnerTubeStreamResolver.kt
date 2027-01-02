package com.aster.music

import android.content.Context
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.Callable
import java.util.concurrent.CompletionService
import java.util.concurrent.ExecutorCompletionService
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/**
 * Resolver stream audio langsung ke googlevideo.com (Tahap 1).
 *
 * - Parallel client race InnerTube (VISIONOS / IOS / ANDROID / TVHTML5 / WEB_REMIX):
 *   permintaan dikirim bersamaan, kandidat terbaik dipilih dalam < 600 ms.
 * - Silent retry 2x lintas client di dalam ResolvingDataSource sebelum error dilempar
 *   ke ExoPlayer → 0% auto-skip akibat gangguan jaringan sesaat.
 * - StreamUrlCache persisten (expiry-aware, LRU) → < 100 ms saat cache hit.
 * - Bluetooth AAC Auto-Match: pilih itag 140/141 (AAC/M4A asli) saat headphone AAC
 *   tersambung agar tidak terjadi double-transcoding.
 */
class InnerTubeStreamResolver(private val context: Context) {

    data class ResolvedStream(
        val url: String,
        val itag: Int = 0,
        val codec: String = "Opus",
        val bitrateKbps: Int = 0,
        val client: String = "",
        val fromCache: Boolean = false,
        val durationSec: Long = 0L,
        val userAgent: String = ""
    ) {
        fun badge(): String = "$codec · ${bitrateKbps} kbps"
    }

    private data class Candidate(
        val url: String,
        val itag: Int,
        val mime: String,
        val bitrate: Int,
        val durationSec: Long,
        val client: String
    )

    private data class ClientSpec(
        val name: String,
        val clientName: String,
        val version: String,
        val clientId: String,
        val userAgent: String,
        val osName: String? = null,
        val osVersion: String? = null,
        val deviceModel: String? = null,
        val useVisitorData: Boolean = false
    )

    private val cache = StreamUrlCache(context)
    private val prefs = context.getSharedPreferences("rushtify_prefs", Context.MODE_PRIVATE)
    // 5 thread = 5 client yang di-race paralel; pool 4 membuat client kelima selalu antre.
    private val pool: ExecutorService = Executors.newFixedThreadPool(5) { r ->
        Thread(r, "rushtune-innertube").apply { isDaemon = true; priority = Thread.MIN_PRIORITY + 2 }
    }
    private val prefetchPool: ExecutorService = Executors.newSingleThreadExecutor { r ->
        Thread(r, "rushtune-prefetch").apply { isDaemon = true; priority = Thread.MIN_PRIORITY + 1 }
    }
    private val raceCounter = AtomicInteger(0)

    @Volatile
    private var visitorData: String = ""
    @Volatile
    private var lastFailureReason: String = ""
    // Circuit breaker InnerTube: setelah 3 attempt race gagal berturut-turut, resolve/prefetch
    // berikutnya langsung memakai engine lokal (/api/stream) sampai cooldown habis.
    @Volatile
    private var innerTubeDownUntilMs: Long = 0L

    init {
        try {
            visitorData = prefs.getString("yt_visitor_data", "").orEmpty()
            innerTubeDownUntilMs = prefs.getLong("yt_it_breaker_until", 0L)
        } catch (_: Throwable) {}
    }

    private fun setBreaker(untilMs: Long) {
        innerTubeDownUntilMs = untilMs
        try { prefs.edit().putLong("yt_it_breaker_until", untilMs).apply() } catch (_: Throwable) {}
    }

    fun cache(): StreamUrlCache = cache
    fun lastError(): String = lastFailureReason

    fun updateVisitorData(vd: String) {
        if (vd.isNotBlank()) visitorData = vd
    }

    /** Dipanggil oleh ResolvingDataSource. Melempar IOException hanya setelah 2x silent retry gagal. */
    fun resolve(
        videoId: String,
        title: String,
        artist: String,
        cfg: AudioEngineConfig,
        wifi: Boolean,
        preferAac: Boolean,
        forceRefresh: Boolean = false
    ): ResolvedStream {
        val vid = normalizeId(videoId)
        val quality = cfg.qualityFor(wifi)
        val aac = preferAac && cfg.bluetoothAacMatch
        val ck = cache.key(vid, quality, aac)

        if (!forceRefresh) {
            cache.get(ck)?.let { hit ->
                return ResolvedStream(
                    url = hit.url,
                    itag = hit.itag,
                    codec = hit.codec.ifBlank { if (hit.itag == 140 || hit.itag == 141) "AAC" else "Opus" },
                    bitrateKbps = hit.bitrateKbps,
                    client = hit.client,
                    fromCache = true,
                    userAgent = userAgentForClient(hit.client)
                )
            }
        } else {
            cache.invalidate(vid)
        }

        // Engine lokal Rust (VISIONOS) biasanya menjawab 0,4–1,3 dtk, sedangkan race client
        // Kotlin saat ini sering dibalas HTTP 400 sehingga harus menunggu 3 percobaan (~8 dtk)
        // sebelum fallback. Coba engine lokal lebih dulu agar lagu mulai cepat.
        val localStart = System.currentTimeMillis()
        var engineStream: ResolvedStream? = null
        var localTry = 0
        while (engineStream == null && localTry < 3) {
            if (localTry > 0) try { Thread.sleep(250) } catch (_: InterruptedException) {}
            engineStream = try {
                resolveViaLocalEngine(vid, title, artist)
            } catch (_: Throwable) { null }
            localTry++
        }
        if (engineStream != null) {
            cache.put(
                ck,
                StreamUrlCache.Entry(
                    url = engineStream.url,
                    itag = engineStream.itag,
                    codec = engineStream.codec,
                    bitrateKbps = engineStream.bitrateKbps,
                    client = "local-engine",
                    expiresAtMs = StreamUrlCache.defaultExpiry(),
                    lastUsedMs = System.currentTimeMillis()
                )
            )
            Log.i(TAG, "Local engine dulu OK in ${System.currentTimeMillis() - localStart}ms ($vid)")
            return engineStream
        }

        val specs = clientSpecs()
        var lastError = "No audio format"
        val nowMs = System.currentTimeMillis()

        // Circuit breaker: InnerTube baru saja gagal total (3 attempt) → jangan ulangi race yang
        // memakan 3-5 dtk; langsung minta URL ke engine lokal Rust (/api/stream).
        if (nowMs < innerTubeDownUntilMs) {
            val leftSec = (innerTubeDownUntilMs - nowMs) / 1000L
            Log.i(TAG, "InnerTube breaker open (${leftSec}s left) → local engine ($vid)")
            val fbStart = System.currentTimeMillis()
            val fallback = try {
                resolveViaLocalEngine(vid, title, artist)
            } catch (t: Throwable) {
                lastError = "local engine: ${t.message}"
                null
            }
            if (fallback != null) {
                cache.put(
                    ck,
                    StreamUrlCache.Entry(
                        url = fallback.url,
                        itag = fallback.itag,
                        codec = fallback.codec,
                        bitrateKbps = fallback.bitrateKbps,
                        client = "local-engine",
                        expiresAtMs = StreamUrlCache.defaultExpiry(),
                        lastUsedMs = System.currentTimeMillis()
                    )
                )
                Log.i(TAG, "Local engine fallback OK in ${System.currentTimeMillis() - fbStart}ms ($vid)")
                return fallback.copy(fromCache = false)
            }
            // Fallback lokal juga gagal (mungkin jaringan putus) → tutup breaker, coba InnerTube biasa.
            setBreaker(0L)
        }

        // Attempt 0 + 2 silent retry = total 3 putaran (2 retry setelah kegagalan pertama)
        for (attempt in 0..2) {
            val activeSpecs = if (attempt == 0) specs else specs.shuffled()
            val reasons = java.util.concurrent.ConcurrentLinkedQueue<String>()
            val result = raceClients(vid, activeSpecs, quality, aac, attempt) { spec, reason ->
                reasons.add("$spec: $reason")
            }
            if (result != null) {
                setBreaker(0L) // InnerTube sehat lagi
                val codec = when {
                    result.itag == 140 || result.itag == 141 || result.mime.contains("mp4") -> "AAC"
                    result.mime.contains("webm") -> "Opus"
                    else -> "AAC"
                }
                cache.put(
                    ck,
                    StreamUrlCache.Entry(
                        url = result.url,
                        itag = result.itag,
                        codec = codec,
                        bitrateKbps = result.bitrate / 1000,
                        client = result.client,
                        expiresAtMs = StreamUrlCache.defaultExpiry(),
                        lastUsedMs = System.currentTimeMillis()
                    )
                )
                return ResolvedStream(
                    url = result.url,
                    itag = result.itag,
                    codec = codec,
                    bitrateKbps = result.bitrate / 1000,
                    client = result.client,
                    durationSec = result.durationSec,
                    userAgent = userAgentForClient(result.client)
                )
            }
            val detail = reasons.toList().takeLast(3).joinToString("; ")
            lastError = "InnerTube race attempt ${attempt + 1} failed" + if (detail.isNotBlank()) " [$detail]" else ""
            Log.w(TAG, "$lastError ($vid)")
            // Refresh visitor data pada retry ke-2
            if (attempt == 1) visitorData = ""
        }

        // Semua attempt InnerTube gagal → buka circuit breaker agar resolve/prefetch berikutnya
        // (termasuk prefetch lagu berikutnya) tidak membuang waktu 3-5 dtk lagi.
        setBreaker(System.currentTimeMillis() + INNERTUBE_COOLDOWN_MS)
        Log.w(TAG, "InnerTube circuit breaker OPEN for ${INNERTUBE_COOLDOWN_MS / 60000L} min ($vid)")

        // Fallback terakhir: minta resolver Rust (/api/stream) mengembalikan URL googlevideo.com
        // (bukan mem-proxy audio), lalu tetap putar langsung.
        try {
            val fbStart = System.currentTimeMillis()
            val fallback = resolveViaLocalEngine(vid, title, artist)
            if (fallback != null) {
                cache.put(
                    ck,
                    StreamUrlCache.Entry(
                        url = fallback.url,
                        itag = fallback.itag,
                        codec = fallback.codec,
                        bitrateKbps = fallback.bitrateKbps,
                        client = "local-engine",
                        expiresAtMs = StreamUrlCache.defaultExpiry(),
                        lastUsedMs = System.currentTimeMillis()
                    )
                )
                Log.i(TAG, "Local engine fallback OK in ${System.currentTimeMillis() - fbStart}ms ($vid)")
                return fallback.copy(fromCache = false)
            }
            lastError = "$lastError; local engine returned no stream"
        } catch (t: Throwable) {
            lastError = "$lastError; local engine: ${t.message}"
        }

        // Keduanya gagal → tutup breaker agar kesempatan berikutnya InnerTube dicoba lagi.
        setBreaker(0L)
        lastFailureReason = lastError
        throw IOException("RushTune stream resolve failed ($vid): $lastError")
    }

    /** Pre-resolve URL lagu berikutnya (dipanggil saat progres lagu aktif mencapai 10%). */
    fun prefetch(videoId: String, title: String, artist: String, cfg: AudioEngineConfig, wifi: Boolean, preferAac: Boolean) {
        if (videoId.isBlank()) return
        try {
            prefetchPool.submit {
                try {
                    resolve(videoId, title, artist, cfg, wifi, preferAac, forceRefresh = false)
                } catch (_: Throwable) {}
            }
        } catch (_: Throwable) {}
    }

    private fun raceClients(
        vid: String,
        specs: List<ClientSpec>,
        quality: String,
        preferAac: Boolean,
        attempt: Int,
        reasonSink: ((String, String) -> Unit)? = null
    ): Candidate? {
        val ecs: CompletionService<Candidate> = ExecutorCompletionService(pool)
        val futures = ArrayList<Future<Candidate>>(specs.size)
        val timeoutMs = if (attempt == 0) 2200L else 2800L
        val start = System.nanoTime()

        for (spec in specs) {
            futures.add(ecs.submit(Callable {
                fetchCandidate(vid, spec, quality, preferAac) { reason -> reasonSink?.invoke(spec.name, reason) }
                    ?: throw IOException("${spec.name}: no audio")
            }))
        }

        val found = ArrayList<Candidate>(4)
        fun takeDone(timeout: Long): Candidate? {
            val fut = ecs.poll(timeout, TimeUnit.MILLISECONDS) ?: return null
            return try { fut.get() } catch (_: Throwable) { null }
        }
        fun isAac(c: Candidate): Boolean = c.itag == 140 || c.itag == 141 || c.mime.contains("mp4")
        try {
            val first = takeDone(timeoutMs)
            if (first != null) {
                found.add(first)
                // Grace window 140 ms; bila AAC diminta tetapi belum ada kandidat AAC,
                // tunggu hingga 800 ms agar klien iOS (itag 140/141) sempat tiba.
                val wantAac = preferAac && found.none { isAac(it) }
                val spent = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start)
                val graceBudget = if (wantAac) 800L else 140L
                var grace = (graceBudget - spent).coerceAtLeast(0L)
                while (grace > 0) {
                    val gStart = System.nanoTime()
                    val cand = takeDone(grace) ?: break
                    found.add(cand)
                    if (preferAac && found.any { isAac(it) }) break
                    val used = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - gStart)
                    grace = (grace - used).coerceAtLeast(0L)
                }
                while (true) {
                    val next = takeDone(0L) ?: break
                    found.add(next)
                }
            }
        } catch (t: InterruptedException) {
            Thread.currentThread().interrupt()
        } finally {
            futures.forEach { it.cancel(true) }
        }

        if (found.isEmpty()) {
            Log.w(TAG, "InnerTube race attempt ${attempt + 1} empty in ${TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start)}ms ($vid)")
            return null
        }
        val best = pickBest(found, quality, preferAac)
        Log.d(TAG, "InnerTube race #${raceCounter.incrementAndGet()} $vid → ${best.client} itag=${best.itag} ${best.bitrate / 1000}kbps in ${TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start)}ms")
        return best
    }

    private fun fetchCandidate(
        vid: String,
        spec: ClientSpec,
        quality: String,
        preferAac: Boolean,
        onFail: (String) -> Unit = {}
    ): Candidate? {
        val payload = buildPayload(vid, spec)
        val conn = (URL("https://www.youtube.com/youtubei/v1/player?prettyPrint=false").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 1800
            readTimeout = 2400
            setRequestProperty("Content-Type", "application/json")
            setRequestProperty("X-YouTube-Client-Name", spec.clientId)
            setRequestProperty("X-YouTube-Client-Version", spec.version)
            setRequestProperty("User-Agent", spec.userAgent)
            setRequestProperty("Accept", "*/*")
            if (spec.useVisitorData && visitorData.isNotBlank()) {
                setRequestProperty("X-Goog-Visitor-Id", visitorData)
            }
            doOutput = true
        }
        try {
            conn.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            if (code != 200) {
                onFail("HTTP $code")
                return null
            }
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            val jsonResp = JSONObject(body)
            val formats = JSONArray()
            val sd = jsonResp.optJSONObject("streamingData")
            if (sd == null) {
                val ps = jsonResp.optJSONObject("playabilityStatus")?.optString("status").orEmpty()
                onFail(if (ps.isNotBlank()) "no streamingData (playability=$ps)" else "no streamingData")
                return null
            }
            sd.optJSONArray("adaptiveFormats")?.let { appendAll(formats, it) }
            sd.optJSONArray("formats")?.let { appendAll(formats, it) }

            var durationSec = jsonResp.optJSONObject("videoDetails")?.optString("lengthSeconds").orEmpty().toLongOrNull() ?: 0L
            var best: Candidate? = null
            for (i in 0 until formats.length()) {
                val f = formats.optJSONObject(i) ?: continue
                val url = f.optString("url", "")
                if (url.isBlank() || !isDirectAudioHost(url)) continue
                val mime = f.optString("mimeType", "")
                if (!mime.startsWith("audio/")) continue
                val itag = f.optInt("itag", 0)
                val bitrate = f.optInt("bitrate", 0)
                if (durationSec <= 0L) {
                    durationSec = f.optString("approxDurationMs").toLongOrNull()?.div(1000) ?: 0L
                }
                val c = Candidate(url, itag, mime, bitrate, durationSec, spec.name)
                if (best == null || score(c, quality, preferAac) > score(best, quality, preferAac)) best = c
            }
            if (best == null) {
                onFail("no audio format")
                return null
            }
            if (!probeStreamReachable(best.url, spec.userAgent)) {
                Log.w(TAG, "Stream HTTP 403/unreachable from ${spec.name} ($vid), skipping candidate")
                onFail("stream 403/unreachable")
                return null
            }
            return best
        } catch (t: Throwable) {
            onFail(t.javaClass.simpleName + (t.message?.let { ": $it" } ?: ""))
            return null
        } finally {
            conn.disconnect()
        }
    }

    private fun probeStreamReachable(url: String, userAgent: String): Boolean {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(url).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                instanceFollowRedirects = true
                connectTimeout = 900
                readTimeout = 900
                setRequestProperty("Range", "bytes=0-0")
                if (userAgent.isNotBlank()) setRequestProperty("User-Agent", userAgent)
            }
            val code = conn.responseCode
            // Hanya tolak jika server secara eksplisit memblokir (403/410)
            !(code == 403 || code == 410)
        } catch (_: Throwable) {
            // Timeout/gangguan sesaat jangan menggugurkan URL valid
            true
        } finally {
            conn?.disconnect()
        }
    }

    private fun appendAll(target: JSONArray, src: JSONArray) {
        for (i in 0 until src.length()) target.put(src.opt(i))
    }

    private fun buildPayload(vid: String, spec: ClientSpec): JSONObject {
        val client = JSONObject().apply {
            put("clientName", spec.clientName)
            put("clientVersion", spec.version)
            put("hl", "en")
            put("gl", "US")
            if (spec.osName != null) put("osName", spec.osName)
            if (spec.osVersion != null) put("osVersion", spec.osVersion)
            if (spec.deviceModel != null) put("deviceModel", spec.deviceModel)
            if (spec.clientName == "ANDROID") put("androidSdkVersion", 30)
        }
        val cp = JSONObject().apply {
            put("html5Preference", "HTML5_PREF_WANTS")
        }
        val playback = JSONObject().apply {
            put("contentPlaybackContext", cp)
        }
        return JSONObject().apply {
            put("context", JSONObject().put("client", client))
            put("videoId", vid)
            put("playbackContext", playback)
            put("contentCheckOk", true)
            put("racyCheckOk", true)
        }
    }

    private fun pickBest(candidates: List<Candidate>, quality: String, preferAac: Boolean): Candidate =
        candidates.maxByOrNull { score(it, quality, preferAac) } ?: candidates.first()

    private fun score(c: Candidate, quality: String, preferAac: Boolean): Double {
        if (quality == "ultrabit") {
            // UltraBit Hi-Res: utamakan Opus 774/251 & AAC-256 141 serta bitrate absolut tertinggi
            val ultraOrder = intArrayOf(774, 251, 141, 140, 250, 249)
            val uidx = ultraOrder.indexOf(c.itag)
            val urank = if (uidx >= 0) (1200 - uidx * 110).toDouble() else 250.0
            val aacBonus = if (preferAac && (c.itag == 141 || c.itag == 140)) 260.0 else 0.0
            return urank + aacBonus + (c.bitrate / 1000).coerceAtMost(512) * 1.15
        }
        val order = when {
            preferAac -> intArrayOf(141, 140, 251, 250, 249)
            quality == "high" -> intArrayOf(251, 141, 140, 250, 249)
            quality == "standard" -> intArrayOf(250, 140, 251, 249)
            quality == "saver" -> intArrayOf(249, 139, 250, 140)
            else -> intArrayOf(251, 140, 250, 141, 249)
        }
        val idx = order.indexOf(c.itag)
        val rank = if (idx >= 0) (1000 - idx * 140).toDouble() else 200.0
        return rank + (c.bitrate / 1000).coerceAtMost(320) * 0.15 + if (c.client == "ANDROID_VR") 25.0 else 0.0
    }

    private fun isDirectAudioHost(url: String): Boolean {
        return try {
            val host = URL(url).host.orEmpty().lowercase()
            host.endsWith("googlevideo.com") || host.endsWith("googleusercontent.com")
        } catch (_: Throwable) {
            false
        }
    }

    /** Resolver lokal Rust hanya untuk mendapatkan URL langsung (tidak mem-proxy stream). */
    private fun resolveViaLocalEngine(vid: String, title: String, artist: String): ResolvedStream? {
        val q = buildString {
            append("id=").append(enc(vid))
            if (title.isNotBlank()) append("&title=").append(enc(title))
            if (artist.isNotBlank()) append("&artist=").append(enc(artist))
            append("&refresh=1")
        }
        val conn = (URL("${RushtifyMediaService.BASE_URL}/api/stream?$q").openConnection() as HttpURLConnection).apply {
            connectTimeout = 1800
            readTimeout = 3000
        }
        try {
            if (conn.responseCode != 200) return null
            val o = JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
            val u = o.optString("streamUrl", "")
            if (u.isBlank() || !isDirectAudioHost(u)) return null
            val bitrate = o.optDouble("bitrate", 0.0).toInt()
            val format = o.optString("format", "webm")
            return ResolvedStream(
                url = u,
                itag = if (format == "m4a" || u.contains("mime=audio/mp4")) 140 else 251,
                codec = if (format == "m4a") "AAC" else "Opus",
                bitrateKbps = bitrate,
                client = "local-engine"
            )
        } catch (_: Throwable) {
            return null
        } finally {
            conn.disconnect()
        }
    }

    private fun normalizeId(raw: String): String {
        val s = raw.trim()
        return when {
            s.length == 11 && !s.contains('/') && !s.contains(' ') -> s
            s.contains("v=") -> s.substringAfter("v=").substringBefore('&').take(11)
            s.contains("youtu.be/") -> s.substringAfter("youtu.be/").substringBefore('?').take(11)
            else -> s
        }
    }

    private fun enc(v: String): String = URLEncoder.encode(v, "UTF-8")

    private fun clientSpecs(): List<ClientSpec> = listOf(
        ClientSpec(
            name = "ANDROID_VR", clientName = "ANDROID_VR", version = "1.60.19", clientId = "28",
            userAgent = ANDROID_VR_UA,
            osName = "Android", osVersion = "12L", deviceModel = "Quest 3"
        ),
        ClientSpec(
            name = "VISIONOS", clientName = "VISIONOS", version = "1.02", clientId = "101",
            userAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15",
            osName = "visionOS", osVersion = "26.5.23O471", deviceModel = "RealityDevice17,1",
            useVisitorData = true
        ),
        ClientSpec(
            name = "IOS", clientName = "IOS", version = "19.29.1", clientId = "5",
            userAgent = "com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X)",
            osName = "iPhone", osVersion = "17.5.1.21F90", deviceModel = "iPhone16,2"
        ),
        ClientSpec(
            name = "ANDROID", clientName = "ANDROID", version = "19.44.38", clientId = "3",
            userAgent = "com.google.android.youtube/19.44.38 (Linux; U; Android 12; en_US) gzip",
            osName = "Android", osVersion = "12", deviceModel = "Pixel 6"
        ),
        ClientSpec(
            name = "WEB_REMIX", clientName = "WEB_REMIX", version = "1.20250312.01.00", clientId = "67",
            userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
            useVisitorData = true
        )
    )

    fun userAgentForClient(client: String): String = when (client.uppercase()) {
        "ANDROID_VR" -> ANDROID_VR_UA
        "VISIONOS" -> "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15"
        "IOS" -> "com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X)"
        "ANDROID" -> "com.google.android.youtube/19.44.38 (Linux; U; Android 12; en_US) gzip"
        "TVHTML5" -> "Mozilla/5.0 (ChromiumStylePlatform) Cobalt/Version"
        "WEB_REMIX" -> "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36"
        else -> ANDROID_VR_UA
    }

    fun shutdown() {
        pool.shutdownNow()
        prefetchPool.shutdownNow()
        cache.flush()
    }

    companion object {
        private const val TAG = "RushTune"
        private const val INNERTUBE_COOLDOWN_MS = 10L * 60L * 1000L
        const val ANDROID_VR_UA = "com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip"
    }
}
