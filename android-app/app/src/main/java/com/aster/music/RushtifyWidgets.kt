package com.aster.music

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews

/**
 * Shared state and update helper for all 7 RushTune Android home-screen widgets.
 */
object RushtifyWidgetHelper {
    private const val PREFS_NAME = "rushtify_widget_state"
    private const val KEY_PLAYING = "is_playing"
    private const val KEY_TITLE = "title"
    private const val KEY_ARTIST = "artist"
    private const val KEY_LYRIC = "lyric"

    fun saveState(context: Context, isPlaying: Boolean, title: String, artist: String, lyric: String = "") {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().apply {
            putBoolean(KEY_PLAYING, isPlaying)
            if (title.isNotBlank()) putString(KEY_TITLE, title)
            if (artist.isNotBlank()) putString(KEY_ARTIST, artist)
            if (lyric.isNotBlank()) putString(KEY_LYRIC, lyric)
            apply()
        }
        updateAllWidgets(context)
    }

    fun updateAllWidgets(context: Context) {
        val mgr = AppWidgetManager.getInstance(context)
        val providers = listOf(
            MiniPlayerWidgetProvider::class.java to R.layout.widget_mini_player,
            ClassicPlayerWidgetProvider::class.java to R.layout.widget_classic_player,
            ArtLargeWidgetProvider::class.java to R.layout.widget_art_large,
            LyricsCardWidgetProvider::class.java to R.layout.widget_lyrics_card,
            QuickSearchWidgetProvider::class.java to R.layout.widget_quick_search,
            ShortcutsGridWidgetProvider::class.java to R.layout.widget_shortcuts_grid,
            VerticalCardWidgetProvider::class.java to R.layout.widget_vertical_card
        )
        for ((cls, layoutId) in providers) {
            val ids = mgr.getAppWidgetIds(ComponentName(context, cls))
            if (ids.isNotEmpty()) {
                val views = buildViews(context, layoutId)
                mgr.updateAppWidget(ids, views)
            }
        }
    }

    fun buildViews(context: Context, layoutId: Int): RemoteViews {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val isPlaying = prefs.getBoolean(KEY_PLAYING, false)
        val title = prefs.getString(KEY_TITLE, "RushTune") ?: "RushTune"
        val artist = prefs.getString(KEY_ARTIST, "Siap Memutar") ?: "Siap Memutar"
        val lyric = prefs.getString(KEY_LYRIC, "Putar lagu untuk melihat lirik sinkron") ?: ""

        val views = RemoteViews(context.packageName, layoutId)
        views.setOnClickPendingIntent(R.id.widget_root, launchPendingIntent(context, "open_app", 100))

        when (layoutId) {
            R.layout.widget_mini_player,
            R.layout.widget_classic_player,
            R.layout.widget_art_large,
            R.layout.widget_vertical_card -> {
                views.setTextViewText(R.id.widget_title, title)
                views.setTextViewText(R.id.widget_artist, artist)
                val playText = if (layoutId == R.layout.widget_art_large) {
                    if (isPlaying) "⏸  Jeda" else "▶  Putar"
                } else {
                    if (isPlaying) "⏸" else "▶"
                }
                views.setTextViewText(R.id.widget_btn_play, playText)
                views.setOnClickPendingIntent(R.id.widget_btn_play, launchPendingIntent(context, "play_pause", 101))
                if (layoutId == R.layout.widget_classic_player || layoutId == R.layout.widget_art_large) {
                    views.setOnClickPendingIntent(R.id.widget_btn_prev, launchPendingIntent(context, "prev", 102))
                    views.setOnClickPendingIntent(R.id.widget_btn_next, launchPendingIntent(context, "next", 103))
                }
                if (layoutId == R.layout.widget_vertical_card) {
                    views.setOnClickPendingIntent(R.id.widget_btn_next, launchPendingIntent(context, "next", 103))
                }
                if (layoutId == R.layout.widget_art_large) {
                    views.setTextViewText(
                        R.id.widget_status,
                        if (isPlaying) "RUSHTUNE • SEDANG DIPUTAR" else "RUSHTUNE • DIJEDA"
                    )
                }
            }
            R.layout.widget_lyrics_card -> {
                views.setTextViewText(R.id.widget_title, "$title • $artist")
                views.setTextViewText(R.id.widget_lyric_line, lyric)
                views.setTextViewText(R.id.widget_btn_play, if (isPlaying) "⏸" else "▶")
                views.setOnClickPendingIntent(R.id.widget_btn_play, launchPendingIntent(context, "play_pause", 101))
                views.setOnClickPendingIntent(R.id.widget_btn_lyrics, launchPendingIntent(context, "open_lyrics", 104))
            }
            R.layout.widget_quick_search -> {
                val searchPi = launchPendingIntent(context, "open_search", 105)
                views.setOnClickPendingIntent(R.id.widget_btn_search, searchPi)
                views.setOnClickPendingIntent(R.id.widget_btn_mic, searchPi)
            }
            R.layout.widget_shortcuts_grid -> {
                views.setOnClickPendingIntent(R.id.widget_sc_home, launchPendingIntent(context, "open_home", 106))
                views.setOnClickPendingIntent(R.id.widget_sc_fav, launchPendingIntent(context, "open_favorites", 107))
                views.setOnClickPendingIntent(R.id.widget_sc_radio, launchPendingIntent(context, "open_radio", 108))
                views.setOnClickPendingIntent(R.id.widget_sc_downloads, launchPendingIntent(context, "open_downloads", 109))
            }
        }
        return views
    }

    private fun launchPendingIntent(context: Context, action: String, reqCode: Int): PendingIntent {
        val intent = Intent(context, ComposeActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("rushtify_action", action)
        }
        return PendingIntent.getActivity(
            context,
            reqCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }
}

open class BaseRushtifyWidget(private val layoutId: Int) : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        val views = RushtifyWidgetHelper.buildViews(context, layoutId)
        for (appWidgetId in appWidgetIds) {
            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}

class MiniPlayerWidgetProvider : BaseRushtifyWidget(R.layout.widget_mini_player)
class ClassicPlayerWidgetProvider : BaseRushtifyWidget(R.layout.widget_classic_player)
class ArtLargeWidgetProvider : BaseRushtifyWidget(R.layout.widget_art_large)
class LyricsCardWidgetProvider : BaseRushtifyWidget(R.layout.widget_lyrics_card)
class QuickSearchWidgetProvider : BaseRushtifyWidget(R.layout.widget_quick_search)
class ShortcutsGridWidgetProvider : BaseRushtifyWidget(R.layout.widget_shortcuts_grid)
class VerticalCardWidgetProvider : BaseRushtifyWidget(R.layout.widget_vertical_card)
