package com.aster.music.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/**
 * Pure java.net + org.json client talking to the local Rust/SQLite engine
 * running inside :audio (RushtifyMediaService) on http://127.0.0.1:7180.
 */
object RushtifyApi {
    const val BASE = "http://127.0.0.1:7180"

    private fun enc(v: String) = URLEncoder.encode(v, "UTF-8")

    private fun httpGet(path: String, timeoutMs: Int = 6000): String {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(BASE + path).openConnection() as HttpURLConnection).apply {
                connectTimeout = 2500
                readTimeout = timeoutMs
                requestMethod = "GET"
            }
            if (conn.responseCode in 200..299) {
                conn.inputStream.bufferedReader().use { it.readText() }
            } else ""
        } catch (_: Exception) {
            ""
        } finally {
            try { conn?.disconnect() } catch (_: Exception) {}
        }
    }

    private fun httpPostJson(path: String, body: JSONObject, timeoutMs: Int = 25000): String {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(BASE + path).openConnection() as HttpURLConnection).apply {
                connectTimeout = 4000
                readTimeout = timeoutMs
                requestMethod = "POST"
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
                setRequestProperty("Accept", "application/json")
            }
            conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val stream = if (conn.responseCode in 200..299) conn.inputStream else conn.errorStream
            stream?.bufferedReader()?.use { it.readText() }.orEmpty()
        } catch (_: Exception) {
            ""
        } finally {
            try { conn?.disconnect() } catch (_: Exception) {}
        }
    }

    private fun parseTrackList(raw: String): List<TrackItem> {
        if (raw.isBlank()) return emptyList()
        return try {
            val trimmed = raw.trim()
            val arr = if (trimmed.startsWith("[")) {
                JSONArray(trimmed)
            } else {
                val obj = JSONObject(trimmed)
                obj.optJSONArray("results")
                    ?: obj.optJSONArray("tracks")
                    ?: obj.optJSONArray("downloads")
                    ?: obj.optJSONArray("history")
                    ?: obj.optJSONArray("favorites")
                    ?: JSONArray()
            }
            val out = ArrayList<TrackItem>(arr.length())
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                val id = o.optString("id", o.optString("track_id", o.optString("videoId", "")))
                val title = o.optString("title", "").trim()
                if (title.isBlank()) continue
                out.add(
                    TrackItem(
                        id = id.ifBlank { title },
                        title = title,
                        artist = o.optString("artist", "").trim(),
                        duration = o.optString("duration", "").trim(),
                        thumbnail = o.optString("thumbnail", "").trim(),
                        album = o.optString("album", "").trim()
                    )
                )
            }
            out
        } catch (_: Exception) {
            emptyList()
        }
    }

    suspend fun waitForEngine(maxAttempts: Int = 12): Boolean = withContext(Dispatchers.IO) {
        repeat(maxAttempts) {
            val res = httpGet("/api/charts?country=ID&period=today", timeoutMs = 2000)
            if (res.isNotBlank()) return@withContext true
            kotlinx.coroutines.delay(350)
        }
        false
    }

    suspend fun fetchCharts(country: String = "ID"): List<TrackItem> = withContext(Dispatchers.IO) {
        val raw = httpGet("/api/charts?country=${enc(country)}&period=today", timeoutMs = 10000)
        parseTrackList(raw)
    }

    suspend fun search(query: String, filter: String = "songs"): List<TrackItem> = withContext(Dispatchers.IO) {
        if (query.isBlank()) return@withContext emptyList()
        val raw = httpGet("/api/search?q=${enc(query)}&filter=${enc(filter)}", timeoutMs = 10000)
        parseTrackList(raw)
    }

    suspend fun fetchRadio(videoId: String, title: String = "", artist: String = ""): List<TrackItem> = withContext(Dispatchers.IO) {
        val raw = httpGet("/api/radio?id=${enc(videoId)}&title=${enc(title)}&artist=${enc(artist)}", timeoutMs = 8000)
        parseTrackList(raw)
    }

    suspend fun fetchFavorites(): List<TrackItem> = withContext(Dispatchers.IO) {
        parseTrackList(httpGet("/api/db/favorites"))
    }

    suspend fun toggleFavorite(track: TrackItem, add: Boolean) = withContext(Dispatchers.IO) {
        if (add) {
            httpPostJson("/api/db/favorites", JSONObject().apply {
                put("track_id", track.id)
                put("title", track.title)
                put("artist", track.artist)
                put("duration", track.duration)
                put("thumbnail", track.safeThumb)
            })
        } else {
            var conn: HttpURLConnection? = null
            try {
                conn = (URL("$BASE/api/db/favorites?track_id=${enc(track.id)}").openConnection() as HttpURLConnection).apply {
                    requestMethod = "DELETE"
                    connectTimeout = 2500
                    readTimeout = 4000
                }
                conn.responseCode
            } catch (_: Exception) {
            } finally {
                try { conn?.disconnect() } catch (_: Exception) {}
            }
        }
    }

    suspend fun fetchHistory(): List<TrackItem> = withContext(Dispatchers.IO) {
        parseTrackList(httpGet("/api/db/history"))
    }

    suspend fun recordHistory(track: TrackItem) = withContext(Dispatchers.IO) {
        httpPostJson("/api/db/history", JSONObject().apply {
            put("track_id", track.id)
            put("title", track.title)
            put("artist", track.artist)
            put("duration", track.duration)
            put("thumbnail", track.safeThumb)
        })
    }

    suspend fun fetchDownloads(): List<TrackItem> = withContext(Dispatchers.IO) {
        parseTrackList(httpGet("/api/downloads"))
    }

    suspend fun fetchPlaylists(): List<PlaylistSummary> = withContext(Dispatchers.IO) {
        val raw = httpGet("/api/db/playlists")
        if (raw.isBlank()) return@withContext emptyList()
        try {
            val arr = JSONArray(raw.trim())
            (0 until arr.length()).mapNotNull { i ->
                val o = arr.optJSONObject(i) ?: return@mapNotNull null
                val id = o.optString("id", "")
                if (id.isBlank()) null
                else PlaylistSummary(
                    id = id,
                    name = o.optString("name", "Playlist"),
                    description = o.optString("description", ""),
                    trackCount = o.optInt("track_count", 0)
                )
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    suspend fun fetchPlaylistTracks(playlistId: String): List<TrackItem> = withContext(Dispatchers.IO) {
        parseTrackList(httpGet("/api/db/playlist-tracks?playlist_id=${enc(playlistId)}"))
    }

    suspend fun createPlaylist(name: String, description: String = ""): String = withContext(Dispatchers.IO) {
        val raw = httpPostJson("/api/db/playlists", JSONObject().apply {
            put("name", name)
            put("description", description)
        })
        try { JSONObject(raw).optString("id", "") } catch (_: Exception) { "" }
    }

    suspend fun addTrackToPlaylist(playlistId: String, track: TrackItem) = withContext(Dispatchers.IO) {
        httpPostJson("/api/db/playlist-tracks", JSONObject().apply {
            put("playlist_id", playlistId)
            put("track_id", track.id)
            put("title", track.title)
            put("artist", track.artist)
            put("duration", track.duration)
            put("thumbnail", track.safeThumb)
        })
    }

    suspend fun fetchLyrics(title: String, artist: String): LyricsPayload = withContext(Dispatchers.IO) {
        val raw = httpGet("/api/lyrics?title=${enc(title)}&artist=${enc(artist)}", timeoutMs = 10000)
        if (raw.isBlank()) return@withContext LyricsPayload()
        try {
            val o = JSONObject(raw)
            val source = o.optString("source", o.optString("provider", "LRCLIB"))
            val synced = o.optBoolean("synced", false)
            val linesArr = o.optJSONArray("lines") ?: JSONArray()
            val lines = ArrayList<LyricLine>(linesArr.length())
            for (i in 0 until linesArr.length()) {
                val lo = linesArr.optJSONObject(i) ?: continue
                val text = lo.optString("text", lo.optString("line", "")).trim()
                if (text.isBlank()) continue
                val tMs = when {
                    lo.has("timeMs") -> lo.optLong("timeMs", 0L)
                    lo.has("time") -> {
                        val v = lo.optDouble("time", 0.0)
                        if (v < 1000 && v > 0 && synced) (v * 1000).toLong() else v.toLong()
                    }
                    else -> 0L
                }
                lines.add(LyricLine(timeMs = tMs, text = text, translation = lo.optString("translation", "")))
            }
            if (lines.isEmpty()) {
                val plain = o.optString("plainLyrics", o.optString("lyrics", ""))
                plain.split('\n').map { it.trim() }.filter { it.isNotEmpty() }.forEach {
                    lines.add(LyricLine(0L, it))
                }
            }
            LyricsPayload(source = source, synced = synced && lines.any { it.timeMs > 0L }, lines = lines)
        } catch (_: Exception) {
            LyricsPayload()
        }
    }

    suspend fun fetchAiModels(): List<AiModelItem> = withContext(Dispatchers.IO) {
        val fallback = listOf(
            AiModelItem("auto", "RushTune AI Auto (Cepat)"),
            AiModelItem("ovhcloud::DeepSeek-V4.1-Flash-1017", "DeepSeek V4.1 Flash · OVHcloud", "ovhcloud"),
            AiModelItem("apiaifree::free-ai", "APIAIFree Router", "apiaifree"),
            AiModelItem("jarvisclaw::auto/free", "Nemotron 3 Ultra 550B · JarvisClaw", "jarvisclaw"),
            AiModelItem("ovhcloud::Meta-Llama-3_3-70B-Instruct", "Llama 3.3 70B · OVHcloud", "ovhcloud"),
            AiModelItem("ovhcloud::gemma-4-26b-a4b", "Gemma 4 26B · OVHcloud", "ovhcloud"),
            AiModelItem("ovhcloud::gpt-oss-120b", "GPT-OSS 120B · OVHcloud", "ovhcloud"),
            AiModelItem("flm::auto", "FLM Auto · Stonech", "flm"),
            AiModelItem("pollinations::openai-fast", "OpenAI Fast · Pollinations", "pollinations")
        )
        val raw = httpGet("/api/ai/models", timeoutMs = 6000)
        if (raw.isBlank()) return@withContext fallback
        try {
            val arr = JSONObject(raw).optJSONArray("models") ?: return@withContext fallback
            val out = mutableListOf(AiModelItem("auto", "RushTune AI Auto (Cepat)"))
            for (i in 0 until arr.length()) {
                val m = arr.optJSONObject(i) ?: continue
                val id = m.optString("id", "")
                val provider = m.optString("provider", "")
                val label = m.optString("label", m.optString("name", id))
                val value = if (provider.isNotBlank() && !id.contains("::")) "$provider::$id" else id
                if (value.isNotBlank()) out.add(AiModelItem(value, label, provider))
            }
            if (out.size > 1) out else fallback
        } catch (_: Exception) {
            fallback
        }
    }

    suspend fun chatAi(
        prompt: String,
        model: String,
        effort: String,
        title: String = "",
        artist: String = ""
    ): JSONObject = withContext(Dispatchers.IO) {
        val raw = httpPostJson("/api/ai/chat", JSONObject().apply {
            put("message", prompt)
            put("prompt", prompt)
            put("model", model)
            put("effort", effort)
            put("title", title)
            put("artist", artist)
        }, timeoutMs = 45000)
        if (raw.isNotBlank()) {
            try { return@withContext JSONObject(raw) } catch (_: Exception) {}
        }
        // Direct keyless multi-provider fallback if local Rust AI timed out
        val providers = listOf(
            Triple("apiaifree", "https://api.apiaifree.com/v1/chat/completions", "free-ai"),
            Triple("jarvisclaw", "https://api.jarvisclaw.ai/v1/chat/completions", "auto/free"),
            Triple("pollinations", "https://text.pollinations.ai/openai", "openai-fast"),
            Triple("ovhcloud", "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions", "DeepSeek-V4.1-Flash-1017")
        )
        for ((prov, url, defModel) in providers) {
            var conn: HttpURLConnection? = null
            try {
                val body = JSONObject().apply {
                    put("model", defModel)
                    put("messages", JSONArray().apply {
                        put(JSONObject().put("role", "system").put("content", "Anda adalah RushTune AI, asisten musik berbahasa Indonesia. Jawab langsung dan ringkas dengan Markdown."))
                        put(JSONObject().put("role", "user").put("content", prompt))
                    })
                    put("temperature", 0.7)
                    put("stream", false)
                }
                conn = (URL(url).openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    doOutput = true
                    connectTimeout = 6000
                    readTimeout = 25000
                    setRequestProperty("Content-Type", "application/json")
                    setRequestProperty("Accept", "application/json")
                    setRequestProperty("User-Agent", "RushTune/2.0 (Android Compose)")
                }
                conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
                if (conn.responseCode in 200..299) {
                    val j = JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
                    val content = j.optJSONArray("choices")?.optJSONObject(0)
                        ?.optJSONObject("message")?.optString("content", "")
                        .orEmpty().replace(Regex("<think>[\\s\\S]*?</think>", RegexOption.IGNORE_CASE), "").trim()
                    if (content.length > 2) {
                        return@withContext JSONObject().apply {
                            put("success", true)
                            put("live", true)
                            put("reply", content)
                            put("model_used", defModel)
                            put("actual_model", j.optString("model", defModel))
                            put("provider_used", prov)
                        }
                    }
                }
            } catch (_: Exception) {
            } finally {
                try { conn?.disconnect() } catch (_: Exception) {}
            }
        }
        JSONObject().apply {
            put("success", false)
            put("live", false)
            put("error", "Semua provider AI sedang tidak merespons.")
        }
    }

    suspend fun downloadTrack(track: TrackItem): Boolean = withContext(Dispatchers.IO) {
        val e = { v: String -> java.net.URLEncoder.encode(v, "UTF-8") }
        val raw = httpGet("/api/download?id=" + e(track.id) + "&title=" + e(track.title) + "&artist=" + e(track.artist) + "&duration=" + e(track.duration) + "&thumbnail=" + e(track.safeThumb), timeoutMs = 180000)
        raw.contains("file_name") && !raw.contains("error")
    }
}
