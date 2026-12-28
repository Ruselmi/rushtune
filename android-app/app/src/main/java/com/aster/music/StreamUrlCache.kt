package com.aster.music

import android.content.Context
import android.util.Log
import org.json.JSONObject
import java.io.File
import java.util.LinkedHashMap

/**
 * Cache URL stream persisten, expiry-aware & LRU (Tahap 1).
 *
 * - Signed URL googlevideo.com berlaku ~6 jam; TTL diset 3 jam agar tidak pernah
 *   mengembalikan URL yang sudah kedaluwarsa (mendukung 0% auto-skip).
 * - RAM index ~30-60 KB untuk 256 entri, file JSON < 100 KB di filesDir.
 * - Key = videoId|quality|aac agar perubahan kualitas/codec tidak memakai URL salah.
 */
class StreamUrlCache(context: Context) {

    data class Entry(
        val url: String,
        val itag: Int = 0,
        val codec: String = "",
        val bitrateKbps: Int = 0,
        val client: String = "",
        val expiresAtMs: Long = 0L,
        var lastUsedMs: Long = 0L
    ) {
        fun isValid(now: Long = System.currentTimeMillis()): Boolean =
            url.isNotBlank() && expiresAtMs > now + 60_000L
    }

    private val file = File(context.filesDir, "stream_url_cache.json")
    private val lock = Any()
    private val entries = LinkedHashMap<String, Entry>(64, 0.75f, true) // access-order = LRU

    @Volatile
    private var dirty = false

    init {
        load()
    }

    fun key(videoId: String, quality: String, preferAac: Boolean): String =
        "$videoId|$quality|${if (preferAac) "aac" else "auto"}"

    fun get(videoId: String, quality: String, preferAac: Boolean): Entry? =
        get(key(videoId, quality, preferAac))

    fun get(key: String): Entry? {
        synchronized(lock) {
            val e = entries[key] ?: return null
            val now = System.currentTimeMillis()
            if (!e.isValid(now)) {
                entries.remove(key)
                dirty = true
                return null
            }
            e.lastUsedMs = now
            return e
        }
    }

    fun put(key: String, entry: Entry) {
        synchronized(lock) {
            entries[key] = entry
            while (entries.size > MAX_ENTRIES) {
                val oldest = entries.keys.firstOrNull() ?: break
                entries.remove(oldest)
            }
            dirty = true
        }
        flushIfNeeded()
    }

    fun invalidate(videoId: String) {
        synchronized(lock) {
            val keys = entries.keys.filter { it.startsWith("$videoId|") }
            if (keys.isNotEmpty()) {
                keys.forEach { entries.remove(it) }
                dirty = true
            }
        }
    }

    fun clear() {
        synchronized(lock) {
            entries.clear()
            dirty = true
        }
        flush()
    }

    fun size(): Int = synchronized(lock) { entries.size }

    fun isDirty(): Boolean = dirty

    fun flushIfNeeded() {
        val now = System.currentTimeMillis()
        if (dirty && now - lastFlushMs > 2_000L) flush()
    }

    fun flush() {
        val snapshot: Map<String, Entry>
        synchronized(lock) {
            if (!dirty) return
            val now = System.currentTimeMillis()
            // Buang entri kedaluwarsa saat flush
            val expired = entries.filterValues { !it.isValid(now) }.keys
            expired.forEach { entries.remove(it) }
            snapshot = HashMap(entries)
            dirty = false
        }
        lastFlushMs = System.currentTimeMillis()
        try {
            val root = JSONObject()
            for ((k, e) in snapshot) {
                val o = JSONObject().apply {
                    put("url", e.url)
                    put("itag", e.itag)
                    put("codec", e.codec)
                    put("bitrateKbps", e.bitrateKbps)
                    put("client", e.client)
                    put("expiresAtMs", e.expiresAtMs)
                    put("lastUsedMs", e.lastUsedMs)
                }
                root.put(k, o)
            }
            val tmp = File(file.parentFile, file.name + ".tmp")
            tmp.writeText(root.toString())
            if (!tmp.renameTo(file)) {
                file.writeText(root.toString())
                tmp.delete()
            }
        } catch (t: Throwable) {
            Log.w("RushTune", "StreamUrlCache.flush: ${t.message}")
        }
    }

    private fun load() {
        try {
            if (!file.exists()) return
            val root = JSONObject(file.readText())
            val now = System.currentTimeMillis()
            val loaded = ArrayList<Pair<String, Entry>>(root.length())
            val it = root.keys()
            while (it.hasNext()) {
                val k = it.next()
                val o = root.optJSONObject(k) ?: continue
                val e = Entry(
                    url = o.optString("url"),
                    itag = o.optInt("itag"),
                    codec = o.optString("codec"),
                    bitrateKbps = o.optInt("bitrateKbps"),
                    client = o.optString("client"),
                    expiresAtMs = o.optLong("expiresAtMs", 0L),
                    lastUsedMs = o.optLong("lastUsedMs", 0L)
                )
                if (e.isValid(now)) loaded.add(k to e)
            }
            // Urutkan LRU (paling lama dipakai di depan)
            loaded.sortBy { it.second.lastUsedMs }
            for ((k, e) in loaded.takeLast(MAX_ENTRIES)) {
                entries[k] = e
            }
        } catch (t: Throwable) {
            Log.w("RushTune", "StreamUrlCache.load: ${t.message}")
        }
    }

    companion object {
        private const val MAX_ENTRIES = 256
        private const val TTL_MS = 3L * 60L * 60L * 1000L // 3 jam < masa berlaku signed URL
        private var lastFlushMs = 0L

        fun ttlMs(): Long = TTL_MS
        fun defaultExpiry(): Long = System.currentTimeMillis() + TTL_MS
    }
}
