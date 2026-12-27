package com.aster.music.ui

import android.net.Uri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

data class Track(
    val id: String,
    val title: String,
    val artist: String,
    val thumbnail: String = "",
    val duration: String = "",
    val fileName: String = ""
) {
    val key: String get() = id.ifBlank { title + "|" + artist }
}

data class Playlist(val id: String, val name: String, val description: String = "", val trackCount: Int = 0)

data class LyricWord(val word: String, val start: Long, val end: Long)
data class LyricLine(
    val time: Long,
    val duration: Long,
    val text: String,
    val words: List<LyricWord> = emptyList(),
    val roman: String = "",
    val translation: String = ""
)
data class LyricsDoc(val provider: String, val lines: List<LyricLine>, val wordSynced: Boolean)

/** Klien HTTP untuk engine Rust + SQLite (127.0.0.1:7180). */
object EngineApi {
    const val BASE = "http://127.0.0.1:7180"

    private fun enc(v: String): String = URLEncoder.encode(v, "UTF-8")

    private suspend fun <T> io(block: () -> T): T = withContext(Dispatchers.IO) { block() }

    private fun getRaw(path: String, timeoutMs: Int = 20000): String {
        val conn = (URL(BASE + path).openConnection() as HttpURLConnection).apply {
            connectTimeout = 3000
            readTimeout = timeoutMs
            requestMethod = "GET"
        }
        try {
            if (conn.responseCode !in 200..299) return ""
            return conn.inputStream.bufferedReader().use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }

    private fun postJson(path: String, body: JSONObject, timeoutMs: Int = 15000): String {
        val conn = (URL(BASE + path).openConnection() as HttpURLConnection).apply {
            connectTimeout = 3500
            readTimeout = timeoutMs
            requestMethod = "POST"
            doOutput = true
            setRequestProperty("Content-Type", "application/json")
            setRequestProperty("Accept", "application/json")
        }
        return try {
            conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val stream = if (conn.responseCode in 200..299) conn.inputStream else conn.errorStream
            stream?.bufferedReader()?.use { it.readText() }.orEmpty()
        } catch (_: Throwable) {
            ""
        } finally {
            conn.disconnect()
        }
    }

    private fun deleteReq(path: String, timeoutMs: Int = 8000): Boolean {
        val conn = (URL(BASE + path).openConnection() as HttpURLConnection).apply {
            connectTimeout = 3000
            readTimeout = timeoutMs
            requestMethod = "DELETE"
        }
        return try {
            conn.responseCode in 200..299
        } catch (_: Throwable) {
            false
        } finally {
            conn.disconnect()
        }
    }

    private fun str(o: JSONObject, key: String, fallback: String = ""): String {
        if (!o.has(key) || o.isNull(key)) return fallback
        val v = o.opt(key)
        return when (v) {
            is String -> v
            is Number, is Boolean -> v.toString()
            else -> fallback
        }
    }

    private fun parseTrack(o: JSONObject): Track? {
        val id = str(o, "track_id").ifBlank { str(o, "videoId").ifBlank { str(o, "id") } }
        val title = str(o, "title").ifBlank { str(o, "name") }.trim()
        // Buang baris sampah/kosong dari SQLite history
        if (title.isBlank()) return null
        return Track(
            id = id,
            title = title,
            artist = str(o, "artist").ifBlank { str(o, "subtitle") }.trim().ifBlank { "Rushtify" },
            thumbnail = str(o, "thumbnail").ifBlank { str(o, "cover_url") },
            duration = str(o, "duration"),
            fileName = str(o, "file_name").ifBlank { str(o, "filename") }
        )
    }

    private fun parseArray(arr: JSONArray?): List<Track> {
        if (arr == null) return emptyList()
        val out = ArrayList<Track>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            parseTrack(o)?.let { out.add(it) }
        }
        return out
    }

    private fun parseArrayJson(body: String): JSONArray? = try {
        if (body.isBlank()) null else JSONArray(body.trim())
    } catch (_: Throwable) { null }

    private fun parseObjectJson(body: String): JSONObject? = try {
        if (body.isBlank()) null else JSONObject(body.trim())
    } catch (_: Throwable) { null }

    suspend fun search(query: String, filter: String = ""): List<Track> = io {
        val q = query.trim()
        if (q.isEmpty()) return@io emptyList()
        val path = if (filter.isNotBlank() && filter != "songs") {
            "/api/search?q=${enc(q)}&filter=${enc(filter)}"
        } else {
            "/api/search?q=${enc(q)}"
        }
        val body = getRaw(path)
        val obj = parseObjectJson(body)
        val items = parseArray(obj?.optJSONArray("results") ?: obj?.optJSONArray("tracks") ?: parseArrayJson(body))
        if (items.isEmpty() && filter.isNotBlank() && filter != "songs") {
            val retry = getRaw("/api/search?q=${enc(q)}")
            val retryObj = parseObjectJson(retry)
            return@io parseArray(retryObj?.optJSONArray("results") ?: retryObj?.optJSONArray("tracks") ?: parseArrayJson(retry))
        }
        items
    }

    suspend fun searchSuggestions(query: String): List<String> = io {
        val q = query.trim()
        if (q.length < 2) return@io emptyList()
        val body = getRaw("/api/search-suggestions?q=${enc(q)}", 4000)
        val arr = parseObjectJson(body)?.optJSONArray("suggestions") ?: parseArrayJson(body) ?: return@io emptyList()
        val out = ArrayList<String>(minOf(arr.length(), 8))
        for (i in 0 until minOf(arr.length(), 8)) {
            val s = arr.optString(i, "").trim()
            if (s.isNotBlank()) out.add(s)
        }
        out
    }

    suspend fun recordHistory(t: Track): Boolean = io {
        if (t.id.isBlank() || t.title.isBlank()) return@io false
        val body = JSONObject().apply {
            put("track_id", t.id)
            put("title", t.title)
            put("artist", t.artist)
            put("duration", t.duration)
            put("thumbnail", t.thumbnail)
        }
        postJson("/api/db/history", body, 6000).isNotBlank()
    }

    suspend fun toggleFavorite(t: Track, add: Boolean): Boolean = io {
        if (t.id.isBlank()) return@io false
        if (add) {
            val body = JSONObject().apply {
                put("track_id", t.id)
                put("title", t.title)
                put("artist", t.artist)
                put("duration", t.duration)
                put("thumbnail", t.thumbnail)
            }
            postJson("/api/db/favorites", body, 8000).isNotBlank()
        } else {
            deleteReq("/api/db/favorites?track_id=${enc(t.id)}")
        }
    }

    suspend fun downloadTrack(t: Track): Boolean = io {
        if (t.id.isBlank() && t.title.isBlank()) return@io false
        val body = JSONObject().apply {
            put("id", t.id)
            put("title", t.title)
            put("artist", t.artist)
            put("thumbnail", t.thumbnail)
        }
        val res = postJson("/api/download", body, 60000)
        res.isNotBlank() && !res.contains("\"error\"")
    }

    suspend fun createPlaylist(name: String, description: String = ""): String = io {
        val n = name.trim()
        if (n.isEmpty()) return@io ""
        val res = postJson("/api/db/playlists", JSONObject().apply {
            put("name", n)
            put("description", description)
        }, 8000)
        parseObjectJson(res)?.optString("id", "").orEmpty()
    }

    suspend fun addTrackToPlaylist(playlistId: String, t: Track): Boolean = io {
        if (playlistId.isBlank() || t.title.isBlank()) return@io false
        val body = JSONObject().apply {
            put("playlist_id", playlistId)
            put("track_id", t.id)
            put("title", t.title)
            put("artist", t.artist)
            put("duration", t.duration)
            put("thumbnail", t.thumbnail)
        }
        postJson("/api/db/playlist-tracks", body, 8000).isNotBlank()
    }

    suspend fun translateTexts(lines: List<String>, targetLang: String): List<String> = io {
        if (lines.isEmpty()) return@io emptyList()
        val arr = JSONArray()
        lines.forEach { arr.put(it) }
        val res = postJson("/api/translate", JSONObject().apply {
            put("texts", arr)
            put("target", targetLang)
        }, 15000)
        val obj = parseObjectJson(res) ?: return@io emptyList()
        val out = obj.optJSONArray("translations") ?: obj.optJSONArray("results") ?: return@io emptyList()
        (0 until out.length()).map { out.optString(it, "") }
    }

    suspend fun fetchChords(title: String, artist: String): JSONObject? = io {
        parseObjectJson(getRaw("/api/chords?title=${enc(title)}&artist=${enc(artist)}", 12000))
    }

    suspend fun partyCreate(name: String): JSONObject? = io {
        parseObjectJson(postJson("/api/party/create", JSONObject().put("name", name), 10000))
    }

    suspend fun partyJoin(code: String, name: String): JSONObject? = io {
        parseObjectJson(postJson("/api/party/join", JSONObject().put("code", code.trim().uppercase()).put("name", name), 10000))
    }

    suspend fun partyPoll(code: String): JSONObject? = io {
        parseObjectJson(getRaw("/api/party/poll?code=${enc(code.trim().uppercase())}", 8000))
    }

    suspend fun partyLeave(code: String): Boolean = io {
        postJson("/api/party/leave", JSONObject().put("code", code.trim().uppercase()), 6000).isNotBlank()
    }

    suspend fun stemsStatus(trackId: String): JSONObject? = io {
        parseObjectJson(getRaw("/api/stems/status?id=${enc(trackId)}", 8000))
    }

    suspend fun stemsSeparate(t: Track): JSONObject? = io {
        parseObjectJson(postJson("/api/stems/separate", JSONObject().apply {
            put("id", t.id)
            put("title", t.title)
            put("artist", t.artist)
        }, 30000))
    }

    suspend fun importSpotifyPlaylist(urlOrToken: String): List<Track> = io {
        val raw = urlOrToken.trim()
        if (raw.isEmpty()) return@io emptyList()
        val body = postJson("/api/spotify/playlist", JSONObject().put("url", raw), 20000)
            .ifBlank { getRaw("/api/spotify/playlist?url=${enc(raw)}", 20000) }
        val obj = parseObjectJson(body)
        parseArray(obj?.optJSONArray("tracks") ?: obj?.optJSONArray("results") ?: parseArrayJson(body))
    }

    suspend fun saveSpotifyAuth(token: String): Boolean = io {
        postJson("/api/account/spotify", JSONObject().put("token", token.trim()), 10000).isNotBlank()
    }

    suspend fun saveProfile(name: String): Boolean = io {
        postJson("/api/account/profile", JSONObject().put("name", name.trim()), 8000).isNotBlank()
    }

    suspend fun getAccount(): JSONObject? = io {
        parseObjectJson(getRaw("/api/account", 6000))
    }

    suspend fun trending(): List<Track> = io {
        val obj = parseObjectJson(getRaw("/api/trending"))
        val sections = obj?.optJSONArray("sections") ?: obj?.optJSONArray("feeds")
        val out = ArrayList<Track>()
        if (sections != null) {
            for (i in 0 until sections.length()) {
                val sec = sections.optJSONObject(i) ?: continue
                out.addAll(parseArray(sec.optJSONArray("tracks") ?: sec.optJSONArray("items")))
            }
        }
        out
    }

    suspend fun charts(): List<Track> = io {
        val obj = parseObjectJson(getRaw("/api/charts"))
        parseArray(obj?.optJSONArray("tracks"))
    }

    suspend fun radio(): List<Track> = io {
        val obj = parseObjectJson(getRaw("/api/radio"))
        parseArray(obj?.optJSONArray("tracks"))
    }

    suspend fun favorites(): List<Track> = io { parseArray(parseArrayJson(getRaw("/api/db/favorites"))) }

    suspend fun history(): List<Track> = io { parseArray(parseArrayJson(getRaw("/api/db/history"))) }

    suspend fun downloads(): List<Track> = io {
        val obj = parseObjectJson(getRaw("/api/downloads"))
        parseArray(obj?.optJSONArray("downloads"))
    }

    suspend fun playlists(): List<Playlist> = io {
        val arr = parseArrayJson(getRaw("/api/db/playlists"))
        val out = ArrayList<Playlist>()
        if (arr != null) {
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                val id = str(o, "id")
                if (id.isBlank()) continue
                out.add(
                    Playlist(
                        id = id,
                        name = str(o, "name").ifBlank { "Playlist" },
                        description = str(o, "description"),
                        trackCount = o.optInt("track_count", 0)
                    )
                )
            }
        }
        out
    }

    suspend fun playlistTracks(playlistId: String): List<Track> = io {
        val body = getRaw("/api/db/playlist-tracks?playlist_id=${enc(playlistId)}")
        val arr = parseArrayJson(body)
        if (arr != null) parseArray(arr) else parseArray(parseObjectJson(body)?.optJSONArray("tracks"))
    }

    suspend fun lyrics(track: Track): LyricsDoc? = io {
        val durationSec = parseDurationSec(track.duration)
        val body = getRaw(
            "/api/lyrics?title=${enc(track.title)}&artist=${enc(track.artist)}&duration=$durationSec&id=${enc(track.id)}",
            25000
        )
        val obj = parseObjectJson(body) ?: return@io null
        val arr = obj.optJSONArray("lines") ?: return@io null
        val rawTimes = ArrayList<Double>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val tVal = o.optDouble("time", 0.0)
            if (tVal > 0.0) rawTimes.add(tVal)
        }
        val maxRawTime = rawTimes.maxOrNull() ?: 0.0
        val timeIsSeconds = rawTimes.size > 3 && maxRawTime > 0.0 && maxRawTime < 1000.0

        val lines = ArrayList<LyricLine>()
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val words = ArrayList<LyricWord>()
            val wa = o.optJSONArray("words")
            if (wa != null) {
                for (j in 0 until wa.length()) {
                    val w = wa.optJSONObject(j) ?: continue
                    val ww = str(w, "word").ifBlank { str(w, "text") }
                    if (ww.isBlank()) continue
                    val ws = if (timeIsSeconds) (w.optDouble("start", 0.0) * 1000.0).toLong() else w.optLong("start", 0L)
                    val we = if (timeIsSeconds) (w.optDouble("end", 0.0) * 1000.0).toLong() else w.optLong("end", 0L)
                    words.add(LyricWord(ww, ws, we))
                }
            }
            val text = str(o, "text")
            if (text.isBlank() && words.isEmpty()) continue
            val rawT = o.optDouble("time", 0.0)
            val normTime = if (timeIsSeconds && rawT > 0.0) (rawT * 1000.0).toLong() else o.optLong("time", 0L)
            val rawDur = o.optDouble("duration", 0.0)
            val normDur = if (timeIsSeconds && rawDur > 0.0) (rawDur * 1000.0).toLong() else o.optLong("duration", 0L)
            lines.add(
                LyricLine(
                    time = normTime,
                    duration = normDur,
                    text = text,
                    words = words,
                    roman = str(o, "roman_text").ifBlank { str(o, "roman") },
                    translation = str(o, "translation").ifBlank { str(o, "translated_text") }
                )
            )
        }
        LyricsDoc(
            provider = str(obj, "provider").ifBlank { "Otomatis" },
            lines = lines,
            wordSynced = obj.optBoolean("is_word_synced", false)
        )
    }

    fun parseDurationSec(dur: String): Long {
        val raw = dur.trim()
        if (raw.isEmpty()) return 0L
        if (raw.contains(":")) {
            val parts = raw.split(":").map { it.trim().toDoubleOrNull() ?: 0.0 }
            return when (parts.size) {
                3 -> (parts[0] * 3600 + parts[1] * 60 + parts[2]).toLong()
                2 -> (parts[0] * 60 + parts[1]).toLong()
                else -> parts[0].toLong()
            }
        }
        // Format engine "3.20" berarti 3 menit 20 detik.
        if (Regex("^\\d+\\.\\d{2}$").matches(raw)) {
            val p = raw.split(".")
            return (p[0].toLongOrNull() ?: 0L) * 60L + (p[1].toLongOrNull() ?: 0L)
        }
        return raw.toDoubleOrNull()?.toLong() ?: 0L
    }

    fun formatTime(ms: Long): String {
        val total = (ms / 1000L).coerceAtLeast(0L)
        val m = total / 60L
        val s = total % 60L
        return "%d:%02d".format(m, s)
    }

    /** URL audio untuk ExoPlayer: file unduhan lokal atau proxy engine. */
    fun audioUrl(t: Track): String {
        if (t.fileName.isNotBlank()) {
            return BASE + "/downloads/" + Uri.encode(t.fileName)
        }
        return Uri.parse(BASE + "/api/proxy-audio").buildUpon()
            .appendQueryParameter("id", t.id)
            .appendQueryParameter("title", t.title)
            .appendQueryParameter("artist", t.artist)
            .build().toString()
    }
}
