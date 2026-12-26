package com.aster.music

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.support.v4.media.MediaBrowserCompat
import android.support.v4.media.MediaDescriptionCompat
import android.support.v4.media.MediaMetadataCompat
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat
import androidx.media.MediaBrowserServiceCompat
import org.json.JSONArray
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * Native Android Auto MediaBrowserServiceCompat for Rushtify.
 * Exposes Favorites, Downloads, Playlists, and Auto-Radio directly from the local Rust/SQLite engine.
 */
class RushtifyMediaService : MediaBrowserServiceCompat() {

    private lateinit var mediaSession: MediaSessionCompat
    private val executor = Executors.newSingleThreadExecutor()

    companion object {
        private const val ROOT_ID = "RUSHTIFY_ROOT"
        private const val NODE_FAVORITES = "NODE_FAVORITES"
        private const val NODE_DOWNLOADS = "NODE_DOWNLOADS"
        private const val NODE_PLAYLISTS = "NODE_PLAYLISTS"
        private const val NODE_RADIO = "NODE_RADIO"
        private const val BASE_URL = "http://127.0.0.1:7180"
    }

    override fun onCreate() {
        super.onCreate()
        mediaSession = MediaSessionCompat(this, "RushtifyAutoSession").apply {
            setCallback(object : MediaSessionCompat.Callback() {
                override fun onPlay() {
                    dispatchToMain("play_pause")
                    updatePlaybackState(PlaybackStateCompat.STATE_PLAYING)
                }

                override fun onPause() {
                    dispatchToMain("play_pause")
                    updatePlaybackState(PlaybackStateCompat.STATE_PAUSED)
                }

                override fun onSkipToNext() {
                    dispatchToMain("next")
                }

                override fun onSkipToPrevious() {
                    dispatchToMain("prev")
                }

                override fun onPlayFromMediaId(mediaId: String?, extras: Bundle?) {
                    val action = when (mediaId) {
                        NODE_FAVORITES -> "open_favorites"
                        NODE_DOWNLOADS -> "open_downloads"
                        NODE_RADIO -> "open_radio"
                        else -> "play_pause"
                    }
                    dispatchToMain(action)
                    updatePlaybackState(PlaybackStateCompat.STATE_PLAYING)
                }

                override fun onPlayFromSearch(query: String?, extras: Bundle?) {
                    dispatchToMain("open_search")
                    updatePlaybackState(PlaybackStateCompat.STATE_BUFFERING)
                }
            })
            setPlaybackState(
                PlaybackStateCompat.Builder()
                    .setActions(
                        PlaybackStateCompat.ACTION_PLAY or
                            PlaybackStateCompat.ACTION_PAUSE or
                            PlaybackStateCompat.ACTION_PLAY_PAUSE or
                            PlaybackStateCompat.ACTION_SKIP_TO_NEXT or
                            PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS or
                            PlaybackStateCompat.ACTION_PLAY_FROM_MEDIA_ID or
                            PlaybackStateCompat.ACTION_PLAY_FROM_SEARCH
                    )
                    .setState(PlaybackStateCompat.STATE_PAUSED, 0L, 1.0f)
                    .build()
            )
            setMetadata(
                MediaMetadataCompat.Builder()
                    .putString(MediaMetadataCompat.METADATA_KEY_TITLE, "Rushtify")
                    .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, "Siap Memutar")
                    .build()
            )
            isActive = true
        }
        sessionToken = mediaSession.sessionToken
    }

    override fun onDestroy() {
        mediaSession.release()
        executor.shutdownNow()
        super.onDestroy()
    }

    override fun onGetRoot(
        clientPackageName: String,
        clientUid: Int,
        rootHints: Bundle?
    ): BrowserRoot {
        return BrowserRoot(ROOT_ID, null)
    }

    override fun onLoadChildren(
        parentId: String,
        result: Result<MutableList<MediaBrowserCompat.MediaItem>>
    ) {
        if (parentId == ROOT_ID) {
            val items = mutableListOf(
                browsableItem(NODE_FAVORITES, "Lagu Favorit", "Koleksi disukai"),
                browsableItem(NODE_DOWNLOADS, "Unduhan Offline", "Tersimpan di perangkat"),
                browsableItem(NODE_PLAYLISTS, "Playlist Anda", "Daftar putar SQLite"),
                browsableItem(NODE_RADIO, "Auto-Radio", "Mix otomatis cerdas")
            )
            result.sendResult(items)
            return
        }

        result.detach()
        executor.execute {
            val items = mutableListOf<MediaBrowserCompat.MediaItem>()
            try {
                val endpoint = when (parentId) {
                    NODE_FAVORITES -> "/api/db/favorites"
                    NODE_DOWNLOADS -> "/api/downloads"
                    NODE_PLAYLISTS -> "/api/db/playlists"
                    NODE_RADIO -> "/api/radio"
                    else -> ""
                }
                if (endpoint.isNotEmpty()) {
                    val conn = (URL("$BASE_URL$endpoint").openConnection() as HttpURLConnection).apply {
                        connectTimeout = 2500
                        readTimeout = 3000
                    }
                    if (conn.responseCode == 200) {
                        val body = conn.inputStream.bufferedReader().use { it.readText() }
                        val arr = JSONArray(body)
                        val limit = minOf(arr.length(), 40)
                        for (i in 0 until limit) {
                            val obj = arr.optJSONObject(i) ?: continue
                            val id = obj.optString("id", "item_$i")
                            val title = obj.optString("title", obj.optString("name", "Rushtify Track"))
                            val artist = obj.optString("artist", "Rushtify")
                            val thumb = obj.optString("thumbnail", "")
                            val desc = MediaDescriptionCompat.Builder()
                                .setMediaId(id)
                                .setTitle(title)
                                .setSubtitle(artist)
                                .apply { if (thumb.isNotEmpty()) setIconUri(Uri.parse(thumb)) }
                                .build()
                            items.add(
                                MediaBrowserCompat.MediaItem(
                                    desc,
                                    MediaBrowserCompat.MediaItem.FLAG_PLAYABLE
                                )
                            )
                        }
                    }
                    conn.disconnect()
                }
            } catch (_: Exception) {
            }
            result.sendResult(items)
        }
    }

    private fun browsableItem(id: String, title: String, subtitle: String): MediaBrowserCompat.MediaItem {
        val desc = MediaDescriptionCompat.Builder()
            .setMediaId(id)
            .setTitle(title)
            .setSubtitle(subtitle)
            .build()
        return MediaBrowserCompat.MediaItem(desc, MediaBrowserCompat.MediaItem.FLAG_BROWSABLE)
    }

    private fun updatePlaybackState(state: Int) {
        mediaSession.setPlaybackState(
            PlaybackStateCompat.Builder()
                .setActions(
                    PlaybackStateCompat.ACTION_PLAY or
                        PlaybackStateCompat.ACTION_PAUSE or
                        PlaybackStateCompat.ACTION_PLAY_PAUSE or
                        PlaybackStateCompat.ACTION_SKIP_TO_NEXT or
                        PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS
                )
                .setState(state, 0L, 1.0f)
                .build()
        )
    }

    private fun dispatchToMain(action: String) {
        val intent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra("rushtify_action", action)
        }
        startActivity(intent)
    }
}
