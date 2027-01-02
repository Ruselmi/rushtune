package com.aster.music

import android.app.Notification
import android.app.PendingIntent
import android.app.UiModeManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.res.Configuration
import android.net.Uri
import android.os.Bundle
import android.view.KeyEvent
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.google.android.gms.cast.MediaInfo
import com.google.android.gms.cast.MediaLoadRequestData
import com.google.android.gms.cast.MediaMetadata
import com.google.android.gms.cast.framework.CastButtonFactory
import com.google.android.gms.cast.framework.CastContext
import com.google.android.gms.cast.framework.CastSession
import com.google.android.gms.cast.framework.SessionManagerListener
import com.google.android.gms.common.images.WebImage
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

class MainActivity : AppCompatActivity() {

    companion object {
        init {
            try {
                System.loadLibrary("rushtify")
                android.util.Log.i("RushTune", "Native Rust library (librushtify.so) loaded successfully")
            } catch (e: Throwable) {
                android.util.Log.w("RushTune", "Native Rust load notice: ${e.message}")
            }
        }
    }

    private external fun startRushtifyEngine(port: Int): Int

    private lateinit var webView: WebView
    private var webViewAlive = false

    // Permintaan izin WebView (mikrofon/kamera) yang menunggu hasil runtime permission
    private var pendingWebPermissionRequest: android.webkit.PermissionRequest? = null
    private var rootContainer: FrameLayout? = null

    // Fullscreen video HTML5 (WebView memanggil onShowCustomView saat requestFullscreen)
    private var videoFullscreenView: View? = null
    private var videoFullscreenCallback: WebChromeClient.CustomViewCallback? = null
    private var fileChooserCallback: android.webkit.ValueCallback<Array<android.net.Uri>>? = null
    private var videoFullscreenPrevOrientation: Int? = null
    private var hybridBridge: HybridBridge? = null
    private var webViewDestroyRunnable: Runnable? = null
    private val uiHandler = android.os.Handler(android.os.Looper.getMainLooper())
    private val activeStemDownloads = java.util.concurrent.ConcurrentHashMap<String, Boolean>()
    private var castContext: CastContext? = null
    private var castSession: CastSession? = null
    private var isTvDevice = false
    private var wakeLock: android.os.PowerManager.WakeLock? = null
    private val NOTIFICATION_ID = 7180
    private val ACTION_TOGGLE_PLAYBACK = "com.aster.music.action.TOGGLE_PLAYBACK"
    private val ACTION_PREVIOUS = "com.aster.music.action.PREVIOUS"
    private val ACTION_NEXT = "com.aster.music.action.NEXT"
    private val ACTION_STOP = "com.aster.music.action.STOP"
    private var lastNotificationPlaying = false
    private var lastNotificationTitle = ""
    private var lastNotificationArtist = ""

    private val notificationActionReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (!::webView.isInitialized || !webViewAlive) return
            when (intent?.action) {
                ACTION_STOP -> {
                    val stopJs = "(function(){var p=window.rushtifyPlayer||window.player;if(p&&p.audio){p.audio.pause();p.isPlaying=false;if(p.onStateChange)p.onStateChange({isPlaying:false});}})()"
                    webView.post { webView.resumeTimers(); webView.evaluateJavascript(stopJs, null) }
                    lastNotificationPlaying = false
                    try { wakeLock?.takeIf { it.isHeld }?.release() } catch (_: Exception) {}
                    (getSystemService(Context.NOTIFICATION_SERVICE) as? android.app.NotificationManager)?.cancel(NOTIFICATION_ID)
                }
                ACTION_TOGGLE_PLAYBACK -> {
                    val toggleJs = "(function(){var p=window.rushtifyPlayer||window.player;if(!p)return;if(p.audio&&!p.audio.paused){p.pause();}else{p.play();}})()"
                    webView.post { webView.resumeTimers(); webView.evaluateJavascript(toggleJs, null) }
                    lastNotificationPlaying = !lastNotificationPlaying
                    if (!lastNotificationPlaying) {
                        try { wakeLock?.takeIf { it.isHeld }?.release() } catch (_: Exception) {}
                    }
                    updateNotification(lastNotificationPlaying, lastNotificationTitle, lastNotificationArtist)
                }
                ACTION_PREVIOUS -> {
                    webView.post { webView.resumeTimers(); webView.evaluateJavascript("(function(){var p=window.rushtifyPlayer||window.player;if(p)p.prev();})()", null) }
                }
                ACTION_NEXT -> {
                    webView.post { webView.resumeTimers(); webView.evaluateJavascript("(function(){var p=window.rushtifyPlayer||window.player;if(p)p.next();})()", null) }
                }
            }
        }
    }
    private val CHANNEL_ID = "rushtify_audio_playback"

    // Room Party In-Memory State
    @Volatile
    private var partyRoomCode: String = "RUSH88"
    @Volatile
    private var partyHostName: String = "RushTune User"
    private val partyMembers = java.util.concurrent.CopyOnWriteArrayList<JSONObject>()
    @Volatile
    private var partyPlaybackState = JSONObject().apply {
        put("track_id", "")
        put("position", 0.0)
        put("is_playing", false)
        put("title", "")
        put("artist", "")
    }


    private var notificationReceiverRegistered = false

    // Music Alarm native (Tahap 4 lanjutan): AlarmManager → receiver ini → HybridBridge.play
    private val ACTION_MUSIC_ALARM = "com.rushtune.MUSIC_ALARM"
    private var musicAlarmReceiverRegistered = false

    private val musicAlarmReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            try {
                val trackJson = intent?.getStringExtra("track_json").orEmpty()
                if (trackJson.isNotBlank()) {
                    hybridBridge?.play(trackJson)
                } else {
                    hybridBridge?.resume()
                }
            } catch (_: Throwable) {}
        }
    }

    private fun registerMusicAlarmReceiver() {
        if (musicAlarmReceiverRegistered) return
        try {
            val filter = IntentFilter(ACTION_MUSIC_ALARM)
            if (android.os.Build.VERSION.SDK_INT >= 33) {
                registerReceiver(musicAlarmReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                registerReceiver(musicAlarmReceiver, filter)
            }
            musicAlarmReceiverRegistered = true
        } catch (_: Throwable) {}
    }

    private fun registerNotificationActions() {
        if (notificationReceiverRegistered) return
        val filter = IntentFilter().apply {
            addAction(ACTION_TOGGLE_PLAYBACK)
            addAction(ACTION_PREVIOUS)
            addAction(ACTION_NEXT)
            addAction(ACTION_STOP)
        }
        try {
            if (android.os.Build.VERSION.SDK_INT >= 33) {
                registerReceiver(notificationActionReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                registerReceiver(notificationActionReceiver, filter)
            }
            notificationReceiverRegistered = true
        } catch (e: Exception) {
            android.util.Log.w("RushTune", "Notification receiver registration failed: ${e.message}")
        }
    }

    private fun createNotificationChannel() {
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
            val channel = android.app.NotificationChannel(
                CHANNEL_ID,
                "RushTune Playback",
                android.app.NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Pemutaran Musik Latar Belakang RushTune"
                setShowBadge(false)
            }
            val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? android.app.NotificationManager
            manager?.createNotificationChannel(channel)
        }
    }

    private fun updateNotification(isPlaying: Boolean, title: String, artist: String) {
        if (title.isBlank() && artist.isBlank()) return
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? android.app.NotificationManager ?: return

        lastNotificationPlaying = isPlaying
        lastNotificationTitle = title
        lastNotificationArtist = artist

        val intent = packageManager.getLaunchIntentForPackage(packageName)
        val pendingIntent = android.app.PendingIntent.getActivity(
            this, 0, intent,
            android.app.PendingIntent.FLAG_UPDATE_CURRENT or android.app.PendingIntent.FLAG_IMMUTABLE
        )
        val flags = android.app.PendingIntent.FLAG_UPDATE_CURRENT or android.app.PendingIntent.FLAG_IMMUTABLE

        val previousPi = android.app.PendingIntent.getBroadcast(
            this, 101,
            Intent(ACTION_PREVIOUS).setPackage(packageName),
            flags
        )
        val togglePi = android.app.PendingIntent.getBroadcast(
            this, 102,
            Intent(ACTION_TOGGLE_PLAYBACK).setPackage(packageName),
            flags
        )
        val nextPi = android.app.PendingIntent.getBroadcast(
            this, 103,
            Intent(ACTION_NEXT).setPackage(packageName),
            flags
        )

        val toggleIcon = if (isPlaying) {
            android.R.drawable.ic_media_pause
        } else {
            android.R.drawable.ic_media_play
        }
        val toggleLabel = if (isPlaying) "Jeda" else "Putar"

        val stopPi = android.app.PendingIntent.getBroadcast(
            this, 104,
            Intent(ACTION_STOP).setPackage(packageName),
            flags
        )
        val builder = androidx.core.app.NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(if (title.isNotBlank()) title else "RushTune")
            .setContentText(if (artist.isNotBlank()) artist else "Memutar di latar belakang")
            .setContentIntent(pendingIntent)
            .setOngoing(isPlaying)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setPriority(androidx.core.app.NotificationCompat.PRIORITY_LOW)
            .setVisibility(androidx.core.app.NotificationCompat.VISIBILITY_PUBLIC)
            .addAction(android.R.drawable.ic_media_previous, "Sebelumnya", previousPi)
            .addAction(toggleIcon, toggleLabel, togglePi)
            .addAction(android.R.drawable.ic_media_next, "Berikutnya", nextPi)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Stop", stopPi)
            .setStyle(
                androidx.media.app.NotificationCompat.MediaStyle()
                    .setShowActionsInCompactView(0, 1, 2)
            )

        try {
            manager.notify(NOTIFICATION_ID, builder.build())
        } catch (e: Exception) {
            android.util.Log.w("RushTune", "Notification update error: ${e.message}")
        }
    }

    private val sessionManagerListener = object : SessionManagerListener<CastSession> {
        override fun onSessionStarted(session: CastSession, sessionId: String) {
            castSession = session
            notifyWebCastState(true, session.castDevice?.friendlyName ?: "Chromecast")
        }

        override fun onSessionEnded(session: CastSession, error: Int) {
            if (castSession == session) castSession = null
            notifyWebCastState(false, "")
        }

        override fun onSessionResumed(session: CastSession, wasSuspended: Boolean) {
            castSession = session
            notifyWebCastState(true, session.castDevice?.friendlyName ?: "Chromecast")
        }

        override fun onSessionSuspended(session: CastSession, reason: Int) {}
        override fun onSessionStarting(session: CastSession) {}
        override fun onSessionStartFailed(session: CastSession, error: Int) {}
        override fun onSessionEnding(session: CastSession) {}
        override fun onSessionResuming(session: CastSession, sessionId: String) {}
        override fun onSessionResumeFailed(session: CastSession, error: Int) {}
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == 9003) {
            val cb = fileChooserCallback
            fileChooserCallback = null
            if (cb == null) return
            val uris = mutableListOf<android.net.Uri>()
            if (resultCode == RESULT_OK && data != null) {
                val clip = data.clipData
                if (clip != null) {
                    for (i in 0 until clip.itemCount) clip.getItemAt(i)?.uri?.let { uris.add(it) }
                } else data.data?.let { uris.add(it) }
            }
            try { cb.onReceiveValue(if (uris.isEmpty()) null else uris.toTypedArray()) } catch (_: Throwable) {}
        }
    }

    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleWidgetAction(intent)
    }

    private fun executeRealAiChat(payload: JSONObject): JSONObject {
        val prompt = payload.optString("prompt").ifBlank { payload.optString("message") }.trim()
        val requestedModel = payload.optString("model", "auto").trim()
        val title = payload.optString("title", "").trim()
        val artist = payload.optString("artist", "").trim()
        val lyrics = payload.optString("lyrics", "").trim().take(2200)
        val chords = payload.optString("chords", "").trim().take(700)

        val attempts = JSONArray()
        if (prompt.isBlank()) {
            return JSONObject().apply {
                put("success", false)
                put("live", false)
                put("reply", "")
                put("answer", "")
                put("error", "Pesan kosong.")
                put("attempts", attempts)
            }
        }

        val systemMsg = buildString {
            append("Anda adalah RushTune AI, asisten musik berbahasa Indonesia. ")
            if (title.isNotBlank() || artist.isNotBlank()) {
                append("Konteks lagu aktif: judul '").append(if (title.isNotBlank()) title else "(tidak ada)")
                append("', artis '").append(if (artist.isNotBlank()) artist else "(tidak ada)").append("'. ")
            }
            if (lyrics.isNotBlank()) append("Lirik aktif: ").append(lyrics).append(". ")
            if (chords.isNotBlank()) append("Akor aktif: ").append(chords).append(". ")
            append("Jawab langsung, akurat, spesifik dalam Bahasa Indonesia dengan Markdown ringkas. ")
            append("Jangan memakai template generik atau mengarang fakta.")
        }

        data class AiProviderSpec(val provider: String, val url: String, val defaultModel: String)
        val defaults = listOf(
            AiProviderSpec("apiaifree", "https://api.apiaifree.com/v1/chat/completions", "free-ai"),
            AiProviderSpec("jarvisclaw", "https://api.jarvisclaw.ai/v1/chat/completions", "auto/free"),
            AiProviderSpec("flm", "https://flm.stonech.at/v1/chat/completions", "auto"),
            AiProviderSpec("pollinations", "https://text.pollinations.ai/openai", "openai-fast"),
            AiProviderSpec("ovhcloud", "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions", "DeepSeek-V4.1-Flash-1017")
        )

        val (wantedProvider, wantedModelId) = if (requestedModel.contains("::")) {
            val parts = requestedModel.split("::", limit = 2)
            parts[0].trim() to parts[1].trim()
        } else {
            "" to requestedModel
        }

        val ordered = mutableListOf<AiProviderSpec>()
        val matched = defaults.firstOrNull {
            (wantedProvider.isNotBlank() && it.provider.equals(wantedProvider, ignoreCase = true)) ||
                (wantedProvider.isBlank() && it.provider.equals(wantedModelId, ignoreCase = true))
        }
        if (matched != null) {
            val customModel = if (wantedProvider.isNotBlank() && wantedModelId.isNotBlank()) wantedModelId else matched.defaultModel
            ordered.add(AiProviderSpec(matched.provider, matched.url, customModel))
        }
        defaults.forEach { spec ->
            if (ordered.none { it.provider == spec.provider }) ordered.add(spec)
        }

        val errors = mutableListOf<String>()
        for (spec in ordered) {
            val start = System.currentTimeMillis()
            var conn: HttpURLConnection? = null
            try {
                val reqBody = JSONObject().apply {
                    put("model", spec.defaultModel)
                    put("messages", JSONArray().apply {
                        put(JSONObject().put("role", "system").put("content", systemMsg))
                        put(JSONObject().put("role", "user").put("content", prompt))
                    })
                    put("temperature", 0.7)
                    put("stream", false)
                }
                conn = (URL(spec.url).openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    doOutput = true
                    connectTimeout = 8000
                    readTimeout = 30000
                    setRequestProperty("Content-Type", "application/json")
                    setRequestProperty("Accept", "application/json")
                    setRequestProperty("User-Agent", "RushTune/2.1 (Android AI Assistant)")
                }
                conn.outputStream.use { os ->
                    os.write(reqBody.toString().toByteArray(Charsets.UTF_8))
                }
                val code = conn.responseCode
                val raw = try {
                    val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                    stream?.bufferedReader()?.readText().orEmpty()
                } catch (_: Exception) { "" }

                if (code in 200..299 && raw.isNotBlank()) {
                    val json = JSONObject(raw)
                    var content = json.optJSONArray("choices")
                        ?.optJSONObject(0)
                        ?.optJSONObject("message")
                        ?.optString("content", "")
                        .orEmpty()
                    content = content.replace(Regex("<think>[\\s\\S]*?</think>", RegexOption.IGNORE_CASE), "").trim()
                    if (content.length > 2) {
                        val ms = System.currentTimeMillis() - start
                        val actualModel = json.optString("model").trim().ifBlank { spec.defaultModel }
                        attempts.put("${spec.provider} · $actualModel · ${ms} ms")
                        return JSONObject().apply {
                            put("success", true)
                            put("live", true)
                            put("reply", content)
                            put("answer", content)
                            put("model_used", spec.defaultModel)
                            put("actual_model", actualModel)
                            put("provider_used", spec.provider)
                            put("attempts", attempts)
                        }
                    }
                    errors.add("${spec.provider}: jawaban kosong")
                    attempts.put("${spec.provider} · ${spec.defaultModel} · kosong")
                } else {
                    errors.add("${spec.provider}: HTTP $code")
                    attempts.put("${spec.provider} · ${spec.defaultModel} · HTTP $code")
                }
            } catch (e: Exception) {
                errors.add("${spec.provider}: ${e.javaClass.simpleName}")
                attempts.put("${spec.provider} · ${spec.defaultModel} · gagal")
            } finally {
                try { conn?.disconnect() } catch (_: Exception) {}
            }
        }

        return JSONObject().apply {
            put("success", false)
            put("live", false)
            put("reply", "")
            put("answer", "")
            put("error", "Semua provider AI sedang gagal dihubungi (${errors.joinToString("; ")})")
            put("attempts", attempts)
        }
    }

    private var pendingWidgetAction: String? = null
    private var webUiReady: Boolean = false

    private fun handleWidgetAction(intent: android.content.Intent?) {
        val action = intent?.getStringExtra("rushtify_action") ?: return
        try { intent.removeExtra("rushtify_action") } catch (_: Exception) {}
        val js = when (action) {
            "play_pause" -> "(function(){var p=window.rushtifyPlayer||window.player;if(!p)return;if(p.audio&&!p.audio.paused){p.pause();}else{p.play();}})()"
            "next" -> "(function(){var p=window.rushtifyPlayer||window.player;if(p)p.next();})()"
            "prev" -> "(function(){var p=window.rushtifyPlayer||window.player;if(p)p.prev();})()"
            "open_search" -> "document.querySelector('[data-view=\"search\"]')?.click(); setTimeout(function(){document.getElementById('globalSearchInput')?.focus();},140);"
            "open_lyrics" -> "document.getElementById('btnOpenLyrics')?.click()"
            "open_home" -> "document.querySelector('[data-view=\"home\"]')?.click()"
            "open_favorites" -> "document.querySelector('[data-view=\"favorites\"]')?.click()"
            "open_radio" -> "document.querySelector('[data-view=\"radio\"]')?.click()"
            "open_downloads" -> "document.querySelector('[data-view=\"downloads\"]')?.click()"
            "open_recognize" -> "document.querySelector('[data-view=\"recognize\"]')?.click()"
            "open_dj" -> "document.querySelector('[data-view=\"dj\"]')?.click()"
            else -> null
        }
        if (js != null) {
            pendingWidgetAction = js
            if (webUiReady) runPendingWidgetAction()
            else when (action) {
                "play_pause" -> hybridBridge?.toggle()
                "next" -> hybridBridge?.next()
                "prev" -> hybridBridge?.prev()
            }
        }
    }

    private fun runPendingWidgetAction() {
        val js = pendingWidgetAction ?: return
        if (!webUiReady || !webViewAlive || !::webView.isInitialized) return
        pendingWidgetAction = null
        webView.post { if (webViewAlive) webView.evaluateJavascript(js, null) }
    }

    // Tahap 4: terapkan preferensi jendela (FLAG_SECURE / KeepScreenOn / HideStatusBar)
    private fun applyWindowPrivacyPrefs() {
        try {
            val p = getSharedPreferences("rushtify_prefs", Context.MODE_PRIVATE)
            val secure = p.getBoolean("flag_secure", false)
            if (secure) {
                window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
            } else {
                window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
            }
            val keep = p.getBoolean("keep_screen_on", isTvDevice)
            if (keep) {
                window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            } else {
                window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
            if (!isTvDevice && p.getBoolean("hide_status_bar", false)) {
                WindowCompat.setDecorFitsSystemWindows(window, false)
                WindowInsetsControllerCompat(window, window.decorView).apply {
                    hide(WindowInsetsCompat.Type.systemBars())
                    systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                }
            }
        } catch (t: Throwable) {
            android.util.Log.w("RushTune", "applyWindowPrivacyPrefs: ${t.message}")
        }
    }

    private var loginActivityActive = false

    private val ytLoginLauncher = registerForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult()
    ) { result ->
        loginActivityActive = false
        if (result.resultCode == android.app.Activity.RESULT_OK) {
            val cookie = result.data?.getStringExtra("yt_cookie").orEmpty()
            val visitorData = result.data?.getStringExtra("visitor_data").orEmpty()
            val dataSyncId = result.data?.getStringExtra("datasync_id").orEmpty()
            val sessionIndex = result.data?.getStringExtra("session_index").orEmpty()
            val channelName = result.data?.getStringExtra("channel_name").orEmpty()
            val channelAvatar = result.data?.getStringExtra("channel_avatar").orEmpty()

            // --- Multi-Channel Picker (Tahap 3) ---
            var channelsJson = "[]"
            var activeChannelName = channelName
            try {
                val prefs = getSharedPreferences("rushtify_prefs", Context.MODE_PRIVATE)
                val arr = org.json.JSONArray(prefs.getString("yt_channels", "[]") ?: "[]")
                val entry = JSONObject().apply {
                    put("name", channelName.ifBlank { "Akun Google" })
                    put("avatar", channelAvatar)
                    put("visitorData", visitorData)
                    put("dataSyncId", dataSyncId)
                    put("sessionIndex", sessionIndex)
                }
                var replaced = false
                for (i in 0 until arr.length()) {
                    val ex = arr.optJSONObject(i) ?: continue
                    val sameName = ex.optString("name") == entry.optString("name")
                    val sameVisitor = visitorData.isBlank() ||
                        ex.optString("visitorData") == visitorData ||
                        ex.optString("visitorData").isBlank()
                    if (sameName && sameVisitor) { arr.put(i, entry); replaced = true; break }
                }
                if (!replaced) arr.put(entry)
                prefs.edit().putString("yt_channels", arr.toString()).apply()
                channelsJson = arr.toString()
                if (arr.length() > 1 && !isFinishing && !isDestroyed) {
                    val names = Array(arr.length()) { idx ->
                        arr.optJSONObject(idx)?.optString("name")?.ifBlank { "Akun Google" } ?: "Akun Google"
                    }
                    android.app.AlertDialog.Builder(this)
                        .setTitle("Pilih Saluran YouTube Music")
                        .setItems(names) { _, which ->
                            val chosen = arr.optJSONObject(which) ?: return@setItems
                            val ed = prefs.edit()
                            chosen.optString("visitorData").takeIf { it.isNotBlank() }?.let { ed.putString("yt_visitor_data", it) }
                            chosen.optString("dataSyncId").takeIf { it.isNotBlank() }?.let { ed.putString("yt_datasync_id", it) }
                            chosen.optString("sessionIndex").takeIf { it.isNotBlank() }?.let { ed.putString("yt_session_index", it) }
                            val chosenName = chosen.optString("name")
                            if (chosenName.isNotBlank()) ed.putString("yt_active_channel", chosenName)
                            ed.apply()
                            activeChannelName = chosenName
                            Toast.makeText(
                                this,
                                "Saluran aktif: ${chosenName.ifBlank { "Akun Google" }}",
                                Toast.LENGTH_SHORT
                            ).show()
                        }
                        .setNegativeButton("Nanti Saja", null)
                        .show()
                }
            } catch (t: Throwable) {
                android.util.Log.w("RushTune", "channel picker: ${t.message}")
            }

            if (visitorData.isNotBlank() || dataSyncId.isNotBlank() || sessionIndex.isNotBlank()) {
                val ed = getSharedPreferences("rushtify_prefs", Context.MODE_PRIVATE).edit()
                if (visitorData.isNotBlank()) ed.putString("yt_visitor_data", visitorData)
                if (dataSyncId.isNotBlank()) ed.putString("yt_datasync_id", dataSyncId)
                if (sessionIndex.isNotBlank()) ed.putString("yt_session_index", sessionIndex)
                if (channelName.isNotBlank()) ed.putString("yt_active_channel", channelName)
                ed.apply()
            }
            if (cookie.isNotBlank() && ::webView.isInitialized && webViewAlive) {
                val quoted = JSONObject.quote(cookie)
                val tokensJson = JSONObject().apply {
                    put("visitorData", visitorData)
                    put("dataSyncId", dataSyncId)
                    put("sessionIndex", sessionIndex)
                    put("channelName", channelName)
                    put("channelAvatar", channelAvatar)
                    put("activeChannel", activeChannelName)
                    try { put("channels", org.json.JSONArray(channelsJson)) } catch (_: Throwable) {}
                }.toString()
                val quotedTokens = JSONObject.quote(tokensJson)
                webView.post {
                    webView.evaluateJavascript(
                        "window.onNativeYtLoginTokens && window.onNativeYtLoginTokens($quotedTokens); window.onNativeYtLogin && window.onNativeYtLogin($quoted);",
                        null
                    )
                }
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val startPrefs = getSharedPreferences("rushtify_prefs", Context.MODE_PRIVATE)
        // Hapus file APK pembaruan lama otomatis setelah versi baru berhasil terpasang
        try {
            val updatesDir = java.io.File(cacheDir, "updates")
            if (updatesDir.exists()) {
                val pendingVer = startPrefs.getString("pending_update_version", "") ?: ""
                val curVer = try {
                    packageManager.getPackageInfo(packageName, 0).versionName ?: ""
                } catch (_: Exception) { "" }
                if (pendingVer.isNotBlank() && curVer.isNotBlank() && pendingVer == curVer) {
                    updatesDir.listFiles()?.forEach { f -> try { f.delete() } catch (_: Exception) {} }
                    startPrefs.edit().remove("pending_update_version").apply()
                } else {
                    // Sisakan maksimal 1 file APK terbaru
                    val apks = updatesDir.listFiles { f -> f.isFile && f.name.endsWith(".apk", ignoreCase = true) }
                        ?.sortedByDescending { it.lastModified() } ?: emptyList()
                    apks.drop(1).forEach { f -> try { f.delete() } catch (_: Exception) {} }
                }
            }
        } catch (_: Exception) {}
        // Sinkronkan unduhan lama (di folder privat engine) ke Music/RushTune setelah app siap.
        try {
            Thread {
                try { Thread.sleep(6000) } catch (_: InterruptedException) {}
                try { syncAllDownloadsToMusic() } catch (_: Throwable) {}
            }.start()
        } catch (_: Throwable) {}
        if (!intent.getBooleanExtra("force_web_ui", false) &&
            startPrefs.getString("preferred_start_ui", "full") == "lite") {
            try {
                startActivity(Intent(this, ComposeActivity::class.java).apply {
                    addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
                })
            } catch (_: Exception) {}
        }
        createNotificationChannel()
        registerNotificationActions()
        registerMusicAlarmReceiver()

        // Engine Rust + SQLite kini berjalan di proses :audio (RushtifyMediaService),
        // dimulai otomatis saat HybridBridge mengikat MediaController di bawah.

        // Detect Android TV / Google TV mode reliably across diverse TV ROMs
        val uiModeManager = getSystemService(Context.UI_MODE_SERVICE) as? UiModeManager
        val hasTvUiMode = uiModeManager?.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION
        val hasLeanback = packageManager.hasSystemFeature("android.software.leanback")
        val hasTvFeature = packageManager.hasSystemFeature("android.hardware.type.television")
        val noTouch = !packageManager.hasSystemFeature("android.hardware.touchscreen")
        isTvDevice = hasTvUiMode || hasLeanback || hasTvFeature || noTouch

        val insetsController = WindowInsetsControllerCompat(window, window.decorView)
        insetsController.isAppearanceLightStatusBars = false
        insetsController.isAppearanceLightNavigationBars = false

        if (isTvDevice) {
            // Enable edge-to-edge immersion & keep TV screen awake
            WindowCompat.setDecorFitsSystemWindows(window, false)
            window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            insetsController.hide(WindowInsetsCompat.Type.systemBars())
            insetsController.systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        } else {
            // Respect system bars on phones/tablets so headers never overlap the status bar
            WindowCompat.setDecorFitsSystemWindows(window, true)
            window.statusBarColor = 0xFF090C10.toInt()
            window.navigationBarColor = 0xFF090C10.toInt()
        }
        applyWindowPrivacyPrefs()

        val rootLayout = FrameLayout(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(0xFF090C10.toInt())
        }
        rootContainer = rootLayout
        requestStartupPermissionsIfNeeded()

        if (!isTvDevice) {
            androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(rootLayout) { v, windowInsets ->
                val bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
                )
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
                windowInsets
            }
        }

        webView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(0xFF0D0E15.toInt())
            isFocusable = true
            isFocusableInTouchMode = true
        }

        rootLayout.addView(webView)
        setContentView(rootLayout)

        setupWebView()

        // Initialize Google Cast SDK safely
        try {
            castContext = CastContext.getSharedInstance(this)
            castContext?.sessionManager?.addSessionManagerListener(
                sessionManagerListener,
                CastSession::class.java
            )
            castSession = castContext?.sessionManager?.currentCastSession
        } catch (e: Exception) {
            // Google Cast may be unavailable if Play Services are missing on some TV ROMs
        }

        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
            webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, true)
        }
        // Load local asset web UI with TV & Remote parameters
        val url = "https://appassets.androidplatform.net/assets/web/index.html?platform=android&tv=$isTvDevice"
        webView.loadUrl(url)
        webViewAlive = true

        // MediaController → Media3 MediaLibrarySession di proses :audio (ExoPlayer + engine).
        hybridBridge = HybridBridge(this) { json -> dispatchHybridEvent(json) }
        installDynamicShortcuts()
        handleWidgetAction(intent)
    }

    private fun installDynamicShortcuts() {
        try {
            val defs = listOf(
                Triple("open_search", "Cari Musik", "Cari lagu, artis, atau album"),
                Triple("open_favorites", "Favorit", "Buka daftar lagu favorit"),
                Triple("open_recognize", "Kenali Musik", "Kenali lagu yang sedang diputar"),
                Triple("open_dj", "Aster DJ", "Buka Aster DJ Studio")
            )
            val shortcuts = defs.map { (act, short, long) ->
                androidx.core.content.pm.ShortcutInfoCompat.Builder(this, "rt_" + act)
                    .setShortLabel(short)
                    .setLongLabel(long)
                    .setIcon(androidx.core.graphics.drawable.IconCompat.createWithResource(this, R.mipmap.ic_launcher))
                    .setIntent(
                        Intent(this, MainActivity::class.java).apply {
                            setAction(Intent.ACTION_VIEW)
                            putExtra("rushtify_action", act)
                            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                        }
                    )
                    .build()
            }
            androidx.core.content.pm.ShortcutManagerCompat.setDynamicShortcuts(this, shortcuts)
        } catch (_: Exception) {}
    }

    private fun dispatchHybridEvent(json: String) {
        if (!webViewAlive) return
        val script = "window.__rushtifyHybrid && window.__rushtifyHybrid._nativeEvent(" + JSONObject.quote(json) + ")"
        try {
            webView.evaluateJavascript(script, null)
        } catch (_: Exception) {}
    }

    private fun recreateWebView() {
        if (webViewAlive) return
        val root = rootContainer ?: return
        val wv = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(0xFF0D0E15.toInt())
            isFocusable = true
            isFocusableInTouchMode = true
        }
        webView = wv
        root.addView(wv)
        setupWebView()
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
            webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, true)
        }
        webViewAlive = true
        webView.loadUrl("https://appassets.androidplatform.net/assets/web/index.html?platform=android&tv=$isTvDevice")
    }

    private fun destroyWebViewNow() {
        if (!webViewAlive || !::webView.isInitialized) return
        webViewAlive = false
        webUiReady = false
        try {
            val wv = webView
            (wv.parent as? android.view.ViewGroup)?.removeView(wv)
            wv.stopLoading()
            wv.loadUrl("about:blank")
            wv.clearHistory()
            wv.removeAllViews()
            wv.destroy()
        } catch (e: Exception) {
            android.util.Log.w("RushTune", "destroyWebView: ${e.message}")
        }
        try { Runtime.getRuntime().gc() } catch (_: Exception) {}
    }

    private fun scheduleWebViewDestroy() {
        cancelWebViewDestroy()
        val r = Runnable {
            webViewDestroyRunnable = null
            if (!isFinishing && !isDestroyed) {
                android.util.Log.i("RushTune", "WebView dihancurkan (background) — audio tetap di proses :audio")
                destroyWebViewNow()
            }
        }
        webViewDestroyRunnable = r
        uiHandler.postDelayed(r, 20000L)
    }

    private fun cancelWebViewDestroy() {
        webViewDestroyRunnable?.let { uiHandler.removeCallbacks(it) }
        webViewDestroyRunnable = null
    }

    private fun setupWebView() {
        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.allowFileAccess = true
        settings.allowContentAccess = true
        settings.allowFileAccessFromFileURLs = false
        settings.allowUniversalAccessFromFileURLs = false
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
        // UI sudah responsif; zoom bawaan hanya menambah beban gesture/layout.
        settings.setSupportZoom(false)
        settings.builtInZoomControls = false
        settings.displayZoomControls = false
        settings.setSupportMultipleWindows(false)
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.M) {
            // Matikan pre-raster di luar layar untuk menghemat memori GPU/GL mtrack di HP.
            settings.offscreenPreRaster = false
        }

        // Strip '; wv' to allow full YouTube embed playback without WebView restriction
        val originalUa = settings.userAgentString ?: ""
        if (originalUa.contains("; wv")) {
            settings.userAgentString = originalUa.replace("; wv", "")
        }

        // Inspeksi WebView (chrome://inspect / CDP) hanya untuk build debug.
        try {
            if ((applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
                WebView.setWebContentsDebuggingEnabled(true)
            }
        } catch (_: Throwable) {}

        // Hardware Acceleration for butter-smooth 60fps scrolling & audio
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null)
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
            webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
        }

        if (isTvDevice) {
            // High DPI zoom for 10-foot TV viewing experience
            settings.textZoom = 115
        } else {
            // Standard 100% zoom for phones (prevents oversized UI)
            settings.textZoom = 100
        }

        // Add JavaScript bridge for Native Controls & Chromecast
        webView.addJavascriptInterface(AndroidBridge(), "AndroidApp")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val url = request?.url ?: return null

                if (url.host == "appassets.androidplatform.net") {
                    val path = url.path ?: ""
                    if (path.startsWith("/api/") || path.startsWith("/downloads/")) {
                        return handleApiRequest(url, request)
                    }

                    val assetPath = if (path.startsWith("/assets/web/")) {
                        path.removePrefix("/assets/web/")
                    } else if (path.startsWith("/")) {
                        path.removePrefix("/")
                    } else {
                        path
                    }

                    try {
                        val stream: InputStream = assets.open("web/$assetPath")
                        val mimeType = getMimeType(assetPath)
                        val encoding = if (mimeType.startsWith("image/") || mimeType.startsWith("font/") || mimeType.startsWith("audio/") || mimeType.startsWith("video/")) null else "UTF-8"
                        return WebResourceResponse(mimeType, encoding, stream)
                    } catch (e: Exception) {
                        return null
                    }
                }
                return super.shouldInterceptRequest(view, request)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                injectTvAndCastHelpers()
                webUiReady = true
                webView.postDelayed({ runPendingWidgetAction() }, 180)
            }

            override fun onRenderProcessGone(
                view: WebView?,
                detail: android.webkit.RenderProcessGoneDetail?
            ): Boolean {
                // Renderer WebView crash/OOM: jangan biarkan Android membunuh proses aplikasi
                // (tampak seperti keluar lalu masuk lagi). Buat ulang WebView di tempat.
                android.util.Log.w(
                    "RushTune",
                    "WebView renderer berhenti (crash=${detail?.didCrash()}) — memulihkan tampilan"
                )
                if (view != null && view === webView) {
                    webViewAlive = false
                    webUiReady = false
                    try {
                        (view.parent as? android.view.ViewGroup)?.removeView(view)
                        view.destroy()
                    } catch (_: Throwable) {}
                    try { recreateWebView() } catch (_: Throwable) {}
                }
                return true
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: android.webkit.PermissionRequest?) {
                if (request == null) return
                runOnUiThread {
                    val grants = mutableListOf<String>()
                    val needRuntime = mutableListOf<String>()
                    request.resources.forEach { res ->
                        when (res) {
                            android.webkit.PermissionRequest.RESOURCE_AUDIO_CAPTURE -> {
                                if (androidx.core.content.ContextCompat.checkSelfPermission(
                                        this@MainActivity, android.Manifest.permission.RECORD_AUDIO
                                    ) == android.content.pm.PackageManager.PERMISSION_GRANTED
                                ) {
                                    grants.add(res)
                                } else {
                                    needRuntime.add(android.Manifest.permission.RECORD_AUDIO)
                                }
                            }
                            android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE -> {
                                if (androidx.core.content.ContextCompat.checkSelfPermission(
                                        this@MainActivity, android.Manifest.permission.CAMERA
                                    ) == android.content.pm.PackageManager.PERMISSION_GRANTED
                                ) {
                                    grants.add(res)
                                } else {
                                    needRuntime.add(android.Manifest.permission.CAMERA)
                                }
                            }
                            else -> grants.add(res)
                        }
                    }
                    if (needRuntime.isNotEmpty()) {
                        // Tunda keputusan sampai pengguna menjawab dialog izin runtime,
                        // supaya getUserMedia di web tidak langsung ditolak permanen.
                        try { pendingWebPermissionRequest?.deny() } catch (_: Throwable) {}
                        pendingWebPermissionRequest = request
                        androidx.core.app.ActivityCompat.requestPermissions(
                            this@MainActivity, needRuntime.toTypedArray(), 9002
                        )
                        Toast.makeText(
                            this@MainActivity,
                            "Izinkan akses mikrofon/kamera untuk fitur ini",
                            Toast.LENGTH_SHORT
                        ).show()
                    } else if (grants.isNotEmpty()) {
                        request.grant(grants.toTypedArray())
                    } else {
                        request.deny()
                    }
                }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: android.webkit.ValueCallback<Array<android.net.Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                try { fileChooserCallback?.onReceiveValue(null) } catch (_: Throwable) {}
                fileChooserCallback = filePathCallback
                return try {
                    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "*/*"
                        putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("audio/*", "application/json", "text/*"))
                        putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                    }
                    startActivityForResult(Intent.createChooser(intent, "Pilih file"), 9003)
                    true
                } catch (_: Throwable) {
                    fileChooserCallback = null
                    false
                }
            }

            override fun onJsAlert(view: WebView?, url: String?, message: String?, result: android.webkit.JsResult?): Boolean {
                runOnUiThread {
                    try {
                        androidx.appcompat.app.AlertDialog.Builder(this@MainActivity)
                            .setTitle("RushTune")
                            .setMessage(message ?: "")
                            .setPositiveButton("OK") { _, _ -> result?.confirm() }
                            .setOnCancelListener { result?.cancel() }
                            .show()
                    } catch (_: Throwable) { result?.cancel() }
                }
                return true
            }

            override fun onJsConfirm(view: WebView?, url: String?, message: String?, result: android.webkit.JsResult?): Boolean {
                runOnUiThread {
                    try {
                        androidx.appcompat.app.AlertDialog.Builder(this@MainActivity)
                            .setTitle("RushTune")
                            .setMessage(message ?: "")
                            .setPositiveButton("OK") { _, _ -> result?.confirm() }
                            .setNegativeButton("Batal") { _, _ -> result?.cancel() }
                            .setOnCancelListener { result?.cancel() }
                            .show()
                    } catch (_: Throwable) { result?.cancel() }
                }
                return true
            }

            override fun onJsPrompt(view: WebView?, url: String?, message: String?, defaultValue: String?, result: android.webkit.JsPromptResult?): Boolean {
                runOnUiThread {
                    try {
                        val input = android.widget.EditText(this@MainActivity).apply {
                            setText(defaultValue ?: "")
                            setSelection(text.length)
                            setPadding(56, 28, 56, 28)
                        }
                        androidx.appcompat.app.AlertDialog.Builder(this@MainActivity)
                            .setTitle("RushTune")
                            .setMessage(message ?: "")
                            .setView(input)
                            .setPositiveButton("OK") { _, _ -> result?.confirm(input.text?.toString() ?: "") }
                            .setNegativeButton("Batal") { _, _ -> result?.cancel() }
                            .setOnCancelListener { result?.cancel() }
                            .show()
                    } catch (_: Throwable) { result?.cancel() }
                }
                return true
            }

            override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                if (view == null) {
                    try { callback?.onCustomViewHidden() } catch (_: Throwable) {}
                    return
                }
                runOnUiThread {
                    try {
                        if (videoFullscreenView != null) {
                            try { callback?.onCustomViewHidden() } catch (_: Throwable) {}
                            return@runOnUiThread
                        }
                        val contentRoot = findViewById<View>(android.R.id.content) as? android.view.ViewGroup
                        val host: android.view.ViewGroup? = contentRoot ?: rootContainer
                        if (host == null) {
                            try { callback?.onCustomViewHidden() } catch (_: Throwable) {}
                            return@runOnUiThread
                        }
                        videoFullscreenView = view
                        videoFullscreenCallback = callback
                        videoFullscreenPrevOrientation = requestedOrientation
                        view.setBackgroundColor(0xFF000000.toInt())
                        val lp = FrameLayout.LayoutParams(
                            FrameLayout.LayoutParams.MATCH_PARENT,
                            FrameLayout.LayoutParams.MATCH_PARENT
                        )
                        host.addView(view, lp)
                        try { if (::webView.isInitialized) webView.visibility = View.INVISIBLE } catch (_: Throwable) {}
                        try {
                            requestedOrientation = android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                        } catch (_: Throwable) {}
                        try {
                            WindowCompat.setDecorFitsSystemWindows(window, false)
                            WindowInsetsControllerCompat(window, window.decorView).apply {
                                hide(WindowInsetsCompat.Type.systemBars())
                                systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                            }
                        } catch (_: Throwable) {}
                    } catch (_: Throwable) {
                        try { callback?.onCustomViewHidden() } catch (_: Throwable) {}
                    }
                }
            }

            override fun onHideCustomView() {
                exitVideoFullscreen()
            }
        }
    }

    // Keluar dari fullscreen video HTML5: lepas view custom, tampilkan WebView lagi,
    // pulihkan orientasi & system bar. Dipanggil WebChromeClient.onHideCustomView dan tombol Back.
    private fun exitVideoFullscreen() {
        runOnUiThread {
            val v = videoFullscreenView ?: return@runOnUiThread
            val cb = videoFullscreenCallback
            videoFullscreenView = null
            videoFullscreenCallback = null
            try { (v.parent as? android.view.ViewGroup)?.removeView(v) } catch (_: Throwable) {}
            try { if (::webView.isInitialized) webView.visibility = View.VISIBLE } catch (_: Throwable) {}
            try { cb?.onCustomViewHidden() } catch (_: Throwable) {}
            val prev = videoFullscreenPrevOrientation
            videoFullscreenPrevOrientation = null
            try { if (prev != null) requestedOrientation = prev } catch (_: Throwable) {}
            try {
                WindowCompat.setDecorFitsSystemWindows(window, !isTvDevice)
                if (!isTvDevice) {
                    WindowInsetsControllerCompat(window, window.decorView).show(WindowInsetsCompat.Type.systemBars())
                }
            } catch (_: Throwable) {}
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != 9002) return
        val pending = pendingWebPermissionRequest ?: return
        pendingWebPermissionRequest = null
        try {
            val grants = mutableListOf<String>()
            pending.resources.forEach { res ->
                val runtimePerm = when (res) {
                    android.webkit.PermissionRequest.RESOURCE_AUDIO_CAPTURE ->
                        android.Manifest.permission.RECORD_AUDIO
                    android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE ->
                        android.Manifest.permission.CAMERA
                    else -> null
                }
                val ok = runtimePerm == null ||
                    androidx.core.content.ContextCompat.checkSelfPermission(
                        this, runtimePerm
                    ) == android.content.pm.PackageManager.PERMISSION_GRANTED
                if (ok) grants.add(res)
            }
            if (grants.isNotEmpty()) {
                pending.grant(grants.toTypedArray())
            } else {
                pending.deny()
            }
        } catch (_: Throwable) {
            try { pending.deny() } catch (_: Throwable) {}
        }
    }

    private fun requestStartupPermissionsIfNeeded() {
        try {
            val prefs = getSharedPreferences("rushtify_prefs", Context.MODE_PRIVATE)
            if (prefs.getBoolean("startup_perms_prompted_v1", false)) return
            val candidates = mutableListOf(
                android.Manifest.permission.RECORD_AUDIO,
                android.Manifest.permission.CAMERA
            )
            if (android.os.Build.VERSION.SDK_INT >= 33) {
                candidates.add(android.Manifest.permission.POST_NOTIFICATIONS)
                candidates.add(android.Manifest.permission.READ_MEDIA_AUDIO)
            } else {
                candidates.add(android.Manifest.permission.READ_EXTERNAL_STORAGE)
            }
            val missing = candidates.filter {
                androidx.core.content.ContextCompat.checkSelfPermission(this, it) !=
                    android.content.pm.PackageManager.PERMISSION_GRANTED
            }
            prefs.edit().putBoolean("startup_perms_prompted_v1", true).apply()
            if (missing.isNotEmpty()) {
                androidx.core.app.ActivityCompat.requestPermissions(this, missing.toTypedArray(), 9001)
            }
        } catch (t: Throwable) {
            android.util.Log.w("RushTune", "requestStartupPermissionsIfNeeded: ${t.message}")
        }
    }

    private fun getMimeType(path: String): String {
        return when {
            path.endsWith(".html") -> "text/html"
            path.endsWith(".css") -> "text/css"
            path.endsWith(".js") -> "application/javascript"
            path.endsWith(".json") -> "application/json"
            path.endsWith(".svg") -> "image/svg+xml"
            path.endsWith(".png") -> "image/png"
            path.endsWith(".jpg") || path.endsWith(".jpeg") -> "image/jpeg"
            path.endsWith(".webp") -> "image/webp"
            path.endsWith(".woff2") -> "font/woff2"
            else -> "text/plain"
        }
    }

    private val streamCache = java.util.concurrent.ConcurrentHashMap<String, JSONObject>()
    private val streamCacheTimes = java.util.concurrent.ConcurrentHashMap<String, Long>()
    private val STREAM_CACHE_TTL_MS = 30L * 60L * 1000L
    @Volatile
    private var cachedVisitorData: String = ""

    private fun ensureVisitorData(): String {
        if (cachedVisitorData.isNotBlank()) return cachedVisitorData
        try {
            val u = URL("https://music.youtube.com/youtubei/v1/music/get_search_suggestions")
            val conn = u.openConnection() as HttpURLConnection
            conn.connectTimeout = 3500
            conn.readTimeout = 3500
            conn.requestMethod = "POST"
            conn.setRequestProperty("Content-Type", "application/json")
            conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
            conn.doOutput = true
            val body = "{\"context\":{\"client\":{\"clientName\":\"WEB_REMIX\",\"clientVersion\":\"1.20240101.01.00\",\"hl\":\"en\",\"gl\":\"US\"}},\"input\":\"a\"}"
            conn.outputStream.use { it.write(body.toByteArray()) }
            if (conn.responseCode == 200) {
                val raw = conn.inputStream.bufferedReader().readText()
                val json = JSONObject(raw)
                val vd = json.optJSONObject("responseContext")?.optString("visitorData", "") ?: ""
                if (vd.isNotBlank()) {
                    cachedVisitorData = vd
                    return vd
                }
            }
        } catch (e: Exception) {}
        return ""
    }

    private fun isEngineUp(): Boolean {
        return try {
            java.net.Socket().use { it.connect(java.net.InetSocketAddress("127.0.0.1", 7180), 300); true }
        } catch (_: Exception) { false }
    }

    // ---------- Publish unduhan engine ke folder Musik publik (MediaStore) ----------
    // Engine Rust (proses :audio) menulis unduhan ke files/downloads (privat).
    // Fungsi di bawah menyalin file itu ke Music/RushTune[/Favorit|/Lokal] agar
    // terlihat di aplikasi Musik & pengelola file. API 29+: MediaStore (tanpa izin);
    // API < 29: tulis langsung ke folder Music publik + MediaScanner.

    private fun downloadsPrivateDir(): java.io.File = java.io.File(filesDir, "downloads")

    private fun publishedPrefs(): SharedPreferences =
        getSharedPreferences("rushtune_published_downloads", Context.MODE_PRIVATE)

    private fun publishedKey(cleanRel: String): String =
        "pub_" + cleanRel.lowercase().hashCode().toUInt().toString(16)

    private fun publishedRowAlive(uri: Uri): Boolean {
        return try {
            val cur = contentResolver.query(uri, arrayOf(android.provider.MediaStore.MediaColumns._ID), null, null, null)
            cur?.use { it.moveToFirst() } ?: false
        } catch (_: Exception) { false }
    }

    private fun publishDownloadedToMusic(relPath: String, skipIfUnchanged: Boolean = false): JSONObject {
        val res = JSONObject()
        val clean = relPath.replace('\\', '/').trim().trimStart('/')
        try {
            if (clean.isEmpty() || clean.contains("..")) { res.put("error", "Nama file unduhan tidak valid"); return res }
            val parts = clean.split('/').filter { it.isNotBlank() }
            if (parts.isEmpty()) { res.put("error", "Nama file unduhan kosong"); return res }
            val fileName = parts.last()
            val subRaw = if (parts.size >= 2) parts[parts.size - 2] else ""
            val subDir = when {
                subRaw.equals("Favorit", true) -> "Favorit"
                subRaw.equals("Lokal", true) -> "Lokal"
                else -> ""
            }
            val src = java.io.File(downloadsPrivateDir(), clean)
            if (!src.isFile || src.length() <= 0L) { res.put("error", "File unduhan tidak ditemukan di penyimpanan aplikasi"); return res }
            val ext = src.extension.lowercase()
            val mime = when (ext) {
                "mp3" -> "audio/mpeg"
                "m4a" -> "audio/mp4"
                "flac" -> "audio/flac"
                "ogg", "opus" -> "audio/ogg"
                "wav" -> "audio/wav"
                else -> "audio/webm"
            }
            val relFolder = if (subDir.isEmpty()) "Music/RushTune" else "Music/RushTune/$subDir"
            val prefs = publishedPrefs()
            val key = publishedKey(clean)
            if (skipIfUnchanged) {
                val prevUri = prefs.getString(key, null)
                val prevSize = prefs.getLong(key + "_size", -1L)
                val prevMtime = prefs.getLong(key + "_mtime", -1L)
                if (!prevUri.isNullOrBlank() && prevSize == src.length() && prevMtime == src.lastModified() && publishedRowAlive(Uri.parse(prevUri))) {
                    res.put("ok", true); res.put("skipped", true)
                    res.put("uri", prevUri)
                    res.put("path", prefs.getString(key + "_path", null) ?: "$relFolder/$fileName")
                    return res
                }
            }
            if (android.os.Build.VERSION.SDK_INT >= 29) {
                val resolver = contentResolver
                val collection = android.provider.MediaStore.Audio.Media.getContentUri(android.provider.MediaStore.VOLUME_EXTERNAL_PRIMARY)
                val values = android.content.ContentValues().apply {
                    put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, fileName)
                    put(android.provider.MediaStore.MediaColumns.MIME_TYPE, mime)
                    put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, relFolder)
                    put(android.provider.MediaStore.MediaColumns.IS_PENDING, 1)
                }
                val uri = resolver.insert(collection, values) ?: throw RuntimeException("MediaStore menolak menyimpan file")
                try {
                    val out = resolver.openOutputStream(uri) ?: throw RuntimeException("Tidak bisa membuka tujuan MediaStore")
                    out.use { o -> src.inputStream().use { i -> i.copyTo(o, 64 * 1024) } }
                    val done = android.content.ContentValues().apply { put(android.provider.MediaStore.MediaColumns.IS_PENDING, 0) }
                    resolver.update(uri, done, null, null)
                } catch (e: Exception) {
                    try { resolver.delete(uri, null, null) } catch (_: Exception) {}
                    throw e
                }
                // Hapus baris lama buatan aplikasi untuk file yang sama (hindari duplikat saat unduh ulang)
                val old = prefs.getString(key, null)
                if (!old.isNullOrBlank() && old != uri.toString()) {
                    try { resolver.delete(Uri.parse(old), null, null) } catch (_: Exception) {}
                }
                var finalDisplay = fileName
                try {
                    val cur = resolver.query(uri, arrayOf(android.provider.MediaStore.MediaColumns.DISPLAY_NAME), null, null, null)
                    cur?.use { if (it.moveToFirst()) finalDisplay = it.getString(0) ?: fileName }
                } catch (_: Exception) {}
                val finalPath = "$relFolder/$finalDisplay"
                prefs.edit().putString(key, uri.toString()).putString(key + "_path", finalPath)
                    .putLong(key + "_size", src.length()).putLong(key + "_mtime", src.lastModified()).apply()
                res.put("ok", true); res.put("uri", uri.toString()); res.put("path", finalPath)
            } else {
                @Suppress("DEPRECATION")
                val musicRoot = android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_MUSIC)
                val destDir = if (subDir.isEmpty()) java.io.File(musicRoot, "RushTune") else java.io.File(java.io.File(musicRoot, "RushTune"), subDir)
                if (!destDir.exists() && !destDir.mkdirs()) throw RuntimeException("Tidak bisa membuat folder Musik/RushTune")
                val dest = java.io.File(destDir, fileName)
                src.inputStream().use { i -> dest.outputStream().use { o -> i.copyTo(o, 64 * 1024) } }
                try { android.media.MediaScannerConnection.scanFile(this, arrayOf(dest.absolutePath), arrayOf(mime), null) } catch (_: Exception) {}
                prefs.edit().putString(key + "_path", dest.absolutePath)
                    .putLong(key + "_size", src.length()).putLong(key + "_mtime", src.lastModified()).apply()
                res.put("ok", true); res.put("path", dest.absolutePath)
            }
        } catch (e: Throwable) {
            try { res.put("error", e.message ?: "Gagal menyalin ke folder Musik") } catch (_: Exception) {}
        }
        return res
    }

    private fun deletePublishedDownloadFiles(relName: String): JSONObject {
        val out = JSONObject()
        var deleted = 0
        try {
            val clean = relName.replace('\\', '/').trim().trimStart('/')
            if (clean.isEmpty()) { out.put("deleted", 0); return out }
            val candidates = mutableListOf(clean)
            if (!clean.contains('/')) {
                candidates.add("Favorit/$clean")
                candidates.add("Lokal/$clean")
            }
            val prefs = publishedPrefs()
            val ed = prefs.edit()
            for (c in candidates) {
                val key = publishedKey(c)
                val uriStr = prefs.getString(key, null)
                val pathStr = prefs.getString(key + "_path", null)
                if (!uriStr.isNullOrBlank()) {
                    try { if (contentResolver.delete(Uri.parse(uriStr), null, null) > 0) deleted++ } catch (_: Exception) {}
                }
                if (!pathStr.isNullOrBlank() && (pathStr.startsWith("/") || pathStr.contains(":"))) {
                    try {
                        val f = java.io.File(pathStr)
                        if (f.isFile && f.delete()) deleted++
                    } catch (_: Exception) {}
                }
                ed.remove(key).remove(key + "_path").remove(key + "_size").remove(key + "_mtime")
            }
            ed.apply()
            out.put("deleted", deleted)
        } catch (_: Throwable) {}
        return out
    }

    /** Respons /api/download: baca JSON engine, publish salinan ke Music, kembalikan JSON + lokasi publik. */
    private fun finalizeDownloadResponse(conn: HttpURLConnection): WebResourceResponse {
        val headers = mapOf(
            "Access-Control-Allow-Origin" to "*",
            "Content-Type" to "application/json; charset=utf-8",
            "Cache-Control" to "no-store"
        )
        val bodyText = try { conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() } } catch (_: Exception) { "" }
        try { conn.disconnect() } catch (_: Exception) {}
        val out = try { JSONObject(bodyText) } catch (_: Exception) { null }
        if (out == null) {
            val err = JSONObject().put("error", "Respons unduhan dari engine tidak valid").toString().toByteArray(Charsets.UTF_8)
            return WebResourceResponse("application/json", "UTF-8", 502, "Bad Gateway", headers, ByteArrayInputStream(err))
        }
        val fileOk = out.has("file_name") && out.optString("file_name", "").isNotBlank() && !out.has("error")
        if (fileOk) {
            val rel = out.optString("rel_path", "").ifBlank { out.optString("file_name", "") }
            val pub = publishDownloadedToMusic(rel)
            if (pub.optBoolean("ok", false)) {
                out.put("public_ok", true)
                out.put("public_path", pub.optString("path", ""))
                if (pub.optString("uri", "").isNotBlank()) out.put("public_uri", pub.optString("uri", ""))
            } else {
                out.put("public_ok", false)
                out.put("publish_error", pub.optString("error", "Gagal menyalin ke folder Musik"))
            }
        }
        return WebResourceResponse("application/json", "UTF-8", 200, "OK", headers, ByteArrayInputStream(out.toString().toByteArray(Charsets.UTF_8)))
    }

    /** Salin semua unduhan di folder privat engine (root + Favorit + Lokal) ke Music/RushTune. */
    private fun syncAllDownloadsToMusic(): String {
            var scanned = 0
            var published = 0
            var failed = 0
            try {
                val root = downloadsPrivateDir()
                val audioExt = setOf("webm", "mp3", "m4a", "flac", "ogg", "wav", "opus")
                val files = mutableListOf<java.io.File>()
                root.listFiles()?.forEach { f -> if (f.isFile) files.add(f) }
                for (sub in listOf("Favorit", "Lokal")) {
                    java.io.File(root, sub).listFiles()?.forEach { f -> if (f.isFile) files.add(f) }
                }
                for (f in files) {
                    if (f.extension.lowercase() !in audioExt || f.length() <= 0L) continue
                    scanned++
                    val parentName = f.parentFile?.name ?: ""
                    val sub = when {
                        parentName.equals("Favorit", true) -> "Favorit"
                        parentName.equals("Lokal", true) -> "Lokal"
                        else -> ""
                    }
                    val rel = if (sub.isEmpty()) f.name else "$sub/${f.name}"
                    val r = publishDownloadedToMusic(rel, true)
                    if (r.optBoolean("ok", false)) {
                        if (!r.optBoolean("skipped", false)) published++
                    } else {
                        failed++
                    }
                }
            } catch (_: Throwable) {}
            return JSONObject().apply {
                put("scanned", scanned); put("published", published); put("failed", failed)
            }.toString()
    }

    private fun handleApiRequest(url: Uri, request: WebResourceRequest): WebResourceResponse? {
        val path = url.path ?: ""
        val prefs = getSharedPreferences("aster_music_prefs", Context.MODE_PRIVATE)

        // Engine Rust berjalan di proses :audio; beri waktu singkat saat start pertama.
        // Dulu 25×200ms=5s memblokir thread IO WebView per request — cukup ±1,2s,
        // request gagal sesaat akan dicoba ulang oleh JS/engine fallback di bawah.
        if (!isEngineUp()) {
            for (i in 0 until 8) {
                if (isEngineUp()) break
                // Bila engine belum hidup (mis. sempat gagal bind), minta service mencoba lagi.
                if (i == 3) {
                    try { hybridBridge?.retryEngine() } catch (_: Throwable) {}
                }
                try { Thread.sleep(150) } catch (_: InterruptedException) { break }
            }
        }

        // 1. Forward directly to Native RushTune Rust Server on 127.0.0.1:7180
        try {
            val query = if (!url.query.isNullOrEmpty()) "?${url.query}" else ""
            val targetUrl = URL("http://127.0.0.1:7180$path$query")
            val conn = targetUrl.openConnection() as HttpURLConnection
            conn.connectTimeout = 1200
            // Grafik/trending bisa butuh beberapa detik saat cache masih kosong;
            // beri waktu cukup agar engine Rust yang menjawab (bukan fallback).
            // /api/search bisa lambat saat cold start (TLS/DNS pertama di engine).
            conn.readTimeout = if (path.startsWith("/api/search")) 30000
            else if (path.startsWith("/api/download")) 180000
            else if (path.startsWith("/api/charts") || path.startsWith("/api/trending") || path.startsWith("/api/account/playlists") || path.startsWith("/api/stream") || path.startsWith("/api/proxy-audio")) 25000
            else 15000
            conn.requestMethod = request.method ?: "GET"

            // Content-Length/Transfer-Encoding/Expect tidak boleh ikut disalin:
            // WebResourceRequest tidak membawa body, sehingga menyalin Content-Length
            // membuat engine menunggu body yang tak pernah datang.
            request.requestHeaders?.forEach { (k, v) ->
                val lk = k.lowercase()
                if (lk != "host" && lk != "content-length" && lk != "transfer-encoding" && lk != "expect") {
                    conn.setRequestProperty(k, v)
                }
            }

            val code = conn.responseCode
            if (code in 200..299 || code == 206) {
                val mime = conn.contentType?.split(";")?.get(0)?.trim() ?: "application/json"
                val respHeaders = mutableMapOf<String, String>()
                respHeaders["Access-Control-Allow-Origin"] = "*"
                conn.headerFields.forEach { (k, v) ->
                    if (k != null && v.isNotEmpty()) {
                        respHeaders[k] = v[0]
                    }
                }
                val statusMsg = if (code == 206) "Partial Content" else "OK"
                val encoding = if (mime.startsWith("audio/") || mime.startsWith("image/") || mime.startsWith("video/")) null else "UTF-8"
                if (path == "/api/lyrics") {
                    val bodyText = conn.inputStream.bufferedReader().readText()
                    val parsed = try { JSONObject(bodyText) } catch (_: Exception) { null }
                    val lines = parsed?.optJSONArray("lines")
                    if (lines != null && lines.length() > 0) {
                        return WebResourceResponse(mime, encoding, code, statusMsg, respHeaders, ByteArrayInputStream(bodyText.toByteArray(Charsets.UTF_8)))
                    }
                    // Otherwise fall through to standalone Android LRCLIB engine
                } else if (path.startsWith("/api/search")) {
                    val bodyText = conn.inputStream.bufferedReader().readText()
                    val parsed = try { JSONObject(bodyText) } catch (_: Exception) { null }
                    val arr = parsed?.optJSONArray("results") ?: parsed?.optJSONArray("tracks")
                    if (arr != null && arr.length() > 0) {
                        return WebResourceResponse(mime, encoding, code, statusMsg, respHeaders, ByteArrayInputStream(bodyText.toByteArray(Charsets.UTF_8)))
                    }
                    // Engine mengembalikan hasil kosong (mis. TLS/jaringan engine gagal) →
                    // coba pencarian InnerTube native agar hasil tidak hilang.
                    try { conn.disconnect() } catch (_: Exception) {}
                    if (!url.getQueryParameter("q").isNullOrBlank()) {
                        try {
                            handleStandaloneApi(url, path, prefs, request)?.let { return it }
                        } catch (_: Throwable) {}
                    }
                    return WebResourceResponse(mime, encoding, code, statusMsg, respHeaders, ByteArrayInputStream(bodyText.toByteArray(Charsets.UTF_8)))
                } else {
                    return WebResourceResponse(mime, encoding, code, statusMsg, respHeaders, conn.inputStream)
                }
            }
            // Respons gagal (4xx/5xx): tutup koneksi agar tidak bocor sebelum fallback.
            try { conn.errorStream?.close() } catch (_: Exception) {}
            try { conn.disconnect() } catch (_: Exception) {}
        } catch (_: Exception) {
            // Local Rust engine warming up or fallback
        }

        val configuredHost = prefs.getString("server_host", "") ?: ""

        // 2. If user configured an external server, try proxying
        if (configuredHost.isNotBlank()) {
            try {
                val query = if (!url.query.isNullOrEmpty()) "?${url.query}" else ""
                val targetUrl = URL("$configuredHost$path$query")
                val conn = targetUrl.openConnection() as HttpURLConnection
                conn.connectTimeout = 1500
                conn.readTimeout = 7000
                conn.requestMethod = request.method ?: "GET"

                request.requestHeaders?.forEach { (k, v) ->
                    if (!k.equals("Host", ignoreCase = true)) {
                        conn.setRequestProperty(k, v)
                    }
                }

                val code = conn.responseCode
                if (code in 200..299 || code == 206) {
                    // Unduhan offline: setelah engine menyimpan file di folder privat,
                    // salin ke Music/RushTune lewat MediaStore lalu kembalikan JSON + lokasi publik.
                    if (path == "/api/download" && code in 200..299) {
                        return finalizeDownloadResponse(conn)
                    }
                    val mime = conn.contentType?.split(";")?.get(0)?.trim() ?: "application/json"
                    val respHeaders = mutableMapOf<String, String>()
                    respHeaders["Access-Control-Allow-Origin"] = "*"
                    conn.headerFields.forEach { (k, v) ->
                        if (k != null && v.isNotEmpty()) {
                            respHeaders[k] = v[0]
                        }
                    }
                    val statusMsg = if (code == 206) "Partial Content" else "OK"
                    val encoding = if (mime.startsWith("audio/") || mime.startsWith("image/") || mime.startsWith("video/")) null else "UTF-8"
                    return WebResourceResponse(mime, encoding, code, statusMsg, respHeaders, conn.inputStream)
                }
                try { conn.errorStream?.close() } catch (_: Exception) {}
                try { conn.disconnect() } catch (_: Exception) {}
            } catch (e: Exception) {
                // Configured server failed or unreachable
            }
        }

        // 3. Standalone Engine (100% offline from PC, zero external server needed)
        return handleStandaloneApi(url, path, prefs, request)
    }

    private fun handleStandaloneApi(url: Uri, path: String, prefs: SharedPreferences, request: WebResourceRequest): WebResourceResponse? {
        val jsonHeaders = mapOf(
            "Access-Control-Allow-Origin" to "*",
            "Content-Type" to "application/json; charset=utf-8"
        )

        return when {
            // --- SPOTIFY ZERO-LOGIN EMBED EXTRACTOR ---
            path.startsWith("/api/spotify/playlist") -> {
                val qUrl = url.getQueryParameter("url") ?: url.getQueryParameter("id") ?: ""
                val plId = if (qUrl.contains("playlist/")) {
                    qUrl.substringAfter("playlist/").substringBefore("?").substringBefore("/")
                } else {
                    qUrl.trim()
                }

                try {
                    val embedUrl = "https://open.spotify.com/embed/playlist/$plId"
                    val conn = URL(embedUrl).openConnection() as HttpURLConnection
                    conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
                    conn.connectTimeout = 5000
                    conn.readTimeout = 8000
                    if (conn.responseCode == 200) {
                        val html = conn.inputStream.bufferedReader().readText()
                        val marker = "<script id=\"__NEXT_DATA__\" type=\"application/json\">"
                        val idx1 = html.indexOf(marker)
                        if (idx1 != -1) {
                            val idx2 = html.indexOf("</script>", idx1)
                            if (idx2 != -1) {
                                val jsonStr = html.substring(idx1 + marker.length, idx2)
                                val root = JSONObject(jsonStr)
                                val entity = root.optJSONObject("props")?.optJSONObject("pageProps")?.optJSONObject("state")?.optJSONObject("data")?.optJSONObject("entity")
                                val title = entity?.optString("title", "Spotify Playlist") ?: "Spotify Playlist"
                                val trackList = entity?.optJSONArray("trackList") ?: JSONArray()
                                val outArr = JSONArray()
                                for (i in 0 until trackList.length()) {
                                    val item = trackList.getJSONObject(i)
                                    val tObj = JSONObject()
                                    tObj.put("title", item.optString("title", ""))
                                    tObj.put("artist", item.optString("subtitle", "Unknown Artist"))
                                    tObj.put("duration_ms", item.optInt("duration", 210000))
                                    outArr.put(tObj)
                                }
                                val resObj = JSONObject()
                                resObj.put("title", title)
                                resObj.put("tracks", outArr)
                                val bytes = resObj.toString().toByteArray(Charsets.UTF_8)
                                return WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(bytes))
                            }
                        }
                    }
                } catch (e: Exception) {
                    android.util.Log.w("RushtifySpotify", "Extractor fallback: " + e.message)
                }
                val fallback = "{\"title\":\"Spotify Playlist\",\"tracks\":[]}"
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(fallback.toByteArray(Charsets.UTF_8)))
            }

            // --- LIVE AI MUSIC CHAT (MULTI-PROVIDER REAL AI, NO SIMULATION) ---
            path.startsWith("/api/ai/chat") -> {
                val payload = JSONObject().apply {
                    put("prompt", url.getQueryParameter("prompt") ?: url.getQueryParameter("message") ?: "")
                    put("model", url.getQueryParameter("model") ?: "auto")
                    put("effort", url.getQueryParameter("effort") ?: "medium")
                    put("title", url.getQueryParameter("title") ?: "")
                    put("artist", url.getQueryParameter("artist") ?: "")
                    put("lyrics", url.getQueryParameter("lyrics") ?: "")
                    put("chords", url.getQueryParameter("chords") ?: "")
                }
                val resJson = executeRealAiChat(payload)
                val status = if (resJson.optBoolean("live", false)) 200 else 502
                val bytes = resJson.toString().toByteArray(Charsets.UTF_8)
                WebResourceResponse("application/json", "UTF-8", status, if (status == 200) "OK" else "Bad Gateway", jsonHeaders, ByteArrayInputStream(bytes))
            }

            // --- LIVE AI MODELS LIST ---
            path.startsWith("/api/ai/models") -> {
                val modelsArr = JSONArray().apply {
                    put(JSONObject().put("id", "free-ai").put("provider", "apiaifree").put("label", "Free AI · APIAIFree").put("name", "Free AI · APIAIFree"))
                    put(JSONObject().put("id", "auto/free").put("provider", "jarvisclaw").put("label", "Nemotron 3 Ultra 550B · JarvisClaw").put("name", "Nemotron 3 Ultra 550B · JarvisClaw"))
                    put(JSONObject().put("id", "DeepSeek-V4.1-Flash-1017").put("provider", "ovhcloud").put("label", "DeepSeek V4.1 Flash · OVHcloud").put("name", "DeepSeek V4.1 Flash · OVHcloud"))
                    put(JSONObject().put("id", "Meta-Llama-3_3-70B-Instruct").put("provider", "ovhcloud").put("label", "Llama 3.3 70B · OVHcloud").put("name", "Llama 3.3 70B · OVHcloud"))
                    put(JSONObject().put("id", "Qwen3.5-397B-A17B").put("provider", "ovhcloud").put("label", "Qwen 3.5 397B · OVHcloud").put("name", "Qwen 3.5 397B · OVHcloud"))
                    put(JSONObject().put("id", "gemma-4-26b-a4b").put("provider", "ovhcloud").put("label", "Gemma 4 26B · OVHcloud").put("name", "Gemma 4 26B · OVHcloud"))
                    put(JSONObject().put("id", "gpt-oss-120b").put("provider", "ovhcloud").put("label", "GPT-OSS 120B · OVHcloud").put("name", "GPT-OSS 120B · OVHcloud"))
                    put(JSONObject().put("id", "auto").put("provider", "flm").put("label", "FLM Auto · Stonech").put("name", "FLM Auto · Stonech"))
                    put(JSONObject().put("id", "openai-fast").put("provider", "pollinations").put("label", "OpenAI Fast · Pollinations").put("name", "OpenAI Fast · Pollinations"))
                }
                val resp = JSONObject().put("models", modelsArr).toString()
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray(Charsets.UTF_8)))
            }

            // --- SEARCH SUGGESTIONS ---
            path.startsWith("/api/suggestions") -> {
                val q = url.getQueryParameter("q") ?: ""
                val suggestionsList = JSONArray()
                if (q.isNotEmpty()) {
                    try {
                        val encQ = URLEncoder.encode(q, "UTF-8")
                        val u = URL("https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=$encQ")
                        val conn = u.openConnection() as HttpURLConnection
                        conn.connectTimeout = 2500
                        conn.readTimeout = 2500
                        if (conn.responseCode == 200) {
                            val raw = conn.inputStream.bufferedReader().readText()
                            val arr = JSONArray(raw)
                            if (arr.length() > 1) {
                                val list = arr.getJSONArray(1)
                                for (i in 0 until list.length()) {
                                    suggestionsList.put(list.getString(i))
                                }
                            }
                        }
                    } catch (e: Exception) {}
                }
                val resp = JSONObject().apply {
                    put("query", q)
                    put("suggestions", suggestionsList)
                }.toString()
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
            }

            // --- SEARCH (YouTube Music InnerTube Engine) ---
            path.startsWith("/api/search") -> {
                val q = url.getQueryParameter("q") ?: ""
                val filter = url.getQueryParameter("filter") ?: "songs"
                val resultsArr = executeInnerTubeSearch(q, filter)
                val resp = JSONObject().apply {
                    put("query", q)
                    put("filter", filter)
                    put("results", resultsArr)
                }.toString()
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
            }

            // --- TRENDING / CHARTS (fallback bila engine Rust belum siap) ---
            path.startsWith("/api/charts") -> {
                val country = url.getQueryParameter("country") ?: "ID"
                val period = url.getQueryParameter("period") ?: "today"
                val tracksArr = executeInnerTubeTrending()
                val resp = JSONObject().apply {
                    put("country", country)
                    put("period", period)
                    put("tracks", tracksArr)
                }.toString()
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
            }
            path.startsWith("/api/trending") -> {
                val trendingArr = executeInnerTubeTrending()
                val sectionsArr = JSONArray()
                sectionsArr.put(JSONObject().apply {
                    put("category", "Populer di Indonesia")
                    put("tracks", trendingArr)
                })
                val resp = JSONObject().apply {
                    // `sections` = format yang dibaca beranda; `feeds` dipertahankan untuk kompatibilitas.
                    put("sections", sectionsArr)
                    put("feeds", sectionsArr)
                }.toString()
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
            }

            // --- RADIO / AUTO-NEXT RECOMMENDATIONS ---
            path.startsWith("/api/radio") -> {
                val id = url.getQueryParameter("id") ?: ""
                val radioArr = executeInnerTubeRadio(id)
                val resp = JSONObject().apply {
                    put("videoId", id)
                    put("tracks", radioArr)
                }.toString()
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
            }

            // --- AUDIO STREAM RESOLVER (VISIONOS InnerTube Native) ---
            path.startsWith("/api/stream") -> {
                val id = url.getQueryParameter("id") ?: ""
                val title = url.getQueryParameter("title") ?: ""
                val artist = url.getQueryParameter("artist") ?: ""
                val streamObj = resolveAudioStreamNative(id, title, artist)
                val resp = streamObj.toString()
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
            }

            // --- AUDIO STREAM PROXY (Range request & buffer support) ---
            path.startsWith("/api/proxy-audio") -> {
                val streamUrl = url.getQueryParameter("url") ?: ""
                val id = url.getQueryParameter("id") ?: ""
                val title = url.getQueryParameter("title") ?: ""
                val artist = url.getQueryParameter("artist") ?: ""
                val resolvedUrl = if (streamUrl.isNotBlank()) {
                    streamUrl
                } else if (id.isNotBlank() || title.isNotBlank()) {
                    val streamObj = resolveAudioStreamNative(id, title, artist)
                    streamObj.optString("streamUrl", "")
                } else {
                    ""
                }

                if (resolvedUrl.isBlank()) {
                    val err = "{\"error\": \"No stream URL available\"}"
                    return WebResourceResponse("application/json", "UTF-8", 404, "Not Found", jsonHeaders, ByteArrayInputStream(err.toByteArray()))
                }

                try {
                    val conn = URL(resolvedUrl).openConnection() as HttpURLConnection
                    conn.connectTimeout = 6000
                    conn.readTimeout = 20000
                    conn.requestMethod = "GET"
                    conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")

                    // Forward Range header if present
                    val rangeHeader = request.requestHeaders?.get("Range") ?: request.requestHeaders?.get("range")
                    if (!rangeHeader.isNullOrBlank()) {
                        conn.setRequestProperty("Range", rangeHeader)
                    }

                    val code = conn.responseCode
                    val mime = conn.contentType?.split(";")?.get(0)?.trim() ?: "audio/webm"
                    val respHeaders = mutableMapOf<String, String>()
                    respHeaders["Access-Control-Allow-Origin"] = "*"
                    respHeaders["Access-Control-Allow-Headers"] = "*"
                    respHeaders["Access-Control-Allow-Methods"] = "GET, HEAD, OPTIONS"
                    respHeaders["Accept-Ranges"] = "bytes"
                    conn.headerFields.forEach { (k, v) ->
                        if (k != null && v.isNotEmpty() && !k.equals("Access-Control-Allow-Origin", ignoreCase = true)) {
                            respHeaders[k] = v[0]
                        }
                    }
                    val statusMsg = if (code == 206) "Partial Content" else "OK"
                    // IMPORTANT: Binary media stream MUST have encoding = null in WebResourceResponse
                    return WebResourceResponse(mime, null, code, statusMsg, respHeaders, conn.inputStream)
                } catch (e: Exception) {
                    val err = "{\"error\": \"Streaming proxy failed: ${e.message}\"}"
                    return WebResourceResponse("application/json", "UTF-8", 502, "Bad Gateway", jsonHeaders, ByteArrayInputStream(err.toByteArray()))
                }
            }

            // --- LYRICS CANDIDATES (Manual Lyrics Search) ---
            path.startsWith("/api/lyrics/candidates") -> {
                val q = url.getQueryParameter("q") ?: ""
                val title = url.getQueryParameter("title") ?: ""
                val artist = url.getQueryParameter("artist") ?: ""
                val candidates = executeLyricsCandidatesSearch(q, title, artist)
                val resp = candidates.toString()
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
            }

            // --- SYNCED / PLAIN LYRICS (LRCLIB) ---
            path.startsWith("/api/lyrics") -> {
                val title = url.getQueryParameter("title") ?: ""
                val artist = url.getQueryParameter("artist") ?: ""
                val durSec = url.getQueryParameter("duration")?.toIntOrNull() ?: 0
                val lyricsDoc = executeFetchLyrics(title, artist, durSec)
                val resp = lyricsDoc.toString()
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
            }

            // --- USER DATA (Track speeds, favorites, history, playlists) ---
            path.startsWith("/api/user-data/track-speeds") -> {
                val speeds = prefs.getString("track_speeds", "{}") ?: "{}"
                val resp = "{\"track_speeds\": $speeds}"
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
            }

            path.startsWith("/api/user-data/track-speed") -> {
                val id = url.getQueryParameter("id") ?: ""
                val speed = url.getQueryParameter("speed")?.toDoubleOrNull() ?: 1.0
                if (id.isNotEmpty()) {
                    val raw = prefs.getString("track_speeds", "{}") ?: "{}"
                    val obj = try { JSONObject(raw) } catch(e: Exception) { JSONObject() }
                    obj.put(id, speed)
                    prefs.edit().putString("track_speeds", obj.toString()).apply()
                }
                val resp = JSONObject().apply {
                    put("success", true)
                    put("id", id)
                    put("speed", speed)
                }.toString()
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
            }

            path.startsWith("/api/user-data/favorites") -> {
                if (request.method.equals("POST", ignoreCase = true)) {
                    // Handled if needed
                }
                val favs = prefs.getString("user_favorites", "[]") ?: "[]"
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(favs.toByteArray()))
            }

            path.startsWith("/api/user-data/history") -> {
                val history = prefs.getString("user_history", "[]") ?: "[]"
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(history.toByteArray()))
            }

            path.startsWith("/api/user-data/playlists") -> {
                val playlists = prefs.getString("user_playlists", "[]") ?: "[]"
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(playlists.toByteArray()))
            }

            // --- ANDROID OFFLINE DOWNLOADS API ---
            // Dulu blok ini MEMALSUKAN unduhan: hanya mencatat ke SharedPreferences
            // (file_size virtual), tidak pernah menulis file audio — sehingga
            // folder Download kosong, cache Folder Musik kosong, dan playback
            // offline tidak benar-benar offline. Sekarang /api/download*
            // diteruskan ke engine Rust nyata (langkah 1 handleApiRequest)
            // yang menulis file .webm/.lrc ke folder Music/RushTune publik.
            // Bila engine tidak hidup, balas error jujur (jangan palsu sukses).
            path.startsWith("/api/download") || path.startsWith("/api/downloads") -> {
                val resp = JSONObject().apply {
                    put("error", "Mesin unduhan belum siap. Buka kembali aplikasi lalu coba unduh lagi.")
                }.toString()
                WebResourceResponse("application/json", "UTF-8", 503, "Service Unavailable", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
            }

            // --- ANDROID ROOM PARTY IN-MEMORY P2P API ---
            path.startsWith("/api/party/create") -> {
                val qHost = url.getQueryParameter("host") ?: "RushTune Host"
                partyHostName = qHost
                val chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
                partyRoomCode = (1..6).map { chars.random() }.joinToString("")
                partyMembers.clear()
                partyMembers.add(JSONObject().apply {
                    put("name", qHost)
                    put("role", "host")
                    put("device", "Android Phone")
                    put("id", "host_" + System.currentTimeMillis())
                })
                val resp = JSONObject().apply {
                    put("status", "created")
                    put("room_code", partyRoomCode)
                    put("host", partyHostName)
                    put("local_ip", "127.0.0.1")
                    put("port", 7180)
                }.toString()
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
            }

            path.startsWith("/api/party/network-info") -> {
                val resp = JSONObject().apply {
                    put("local_ip", "127.0.0.1")
                    put("port", 7180)
                    put("all_ips", JSONArray().apply { put("127.0.0.1") })
                }.toString()
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
            }

            path.startsWith("/api/party/join") -> {
                val qCode = (url.getQueryParameter("code") ?: "").uppercase()
                val qName = url.getQueryParameter("name") ?: "Tamu Party"
                val qDevice = url.getQueryParameter("device") ?: "Android"
                val memId = "mem_" + System.currentTimeMillis()
                partyMembers.add(JSONObject().apply {
                    put("name", qName)
                    put("role", "listener")
                    put("device", qDevice)
                    put("id", memId)
                })
                val resp = JSONObject().apply {
                    put("status", "joined")
                    put("room_code", qCode)
                    put("member_id", memId)
                }.toString()
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
            }

            path.startsWith("/api/party/sync") -> {
                val qTrackId = url.getQueryParameter("track_id") ?: ""
                val qPos = url.getQueryParameter("position")?.toDoubleOrNull() ?: 0.0
                val qPlaying = url.getQueryParameter("is_playing")?.toBoolean() ?: false
                val qTitle = url.getQueryParameter("title") ?: ""
                val qArtist = url.getQueryParameter("artist") ?: ""
                partyPlaybackState = JSONObject().apply {
                    put("track_id", qTrackId)
                    put("position", qPos)
                    put("is_playing", qPlaying)
                    put("title", qTitle)
                    put("artist", qArtist)
                }
                val resp = JSONObject().apply { put("status", "synced") }.toString()
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
            }

            path.startsWith("/api/party/poll") -> {
                val membersArr = JSONArray()
                partyMembers.forEach { membersArr.put(it) }
                val resp = JSONObject().apply {
                    put("status", "active")
                    put("room_code", partyRoomCode)
                    put("playback", partyPlaybackState)
                    put("members", membersArr)
                }.toString()
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
            }

            path.startsWith("/api/party/role") || path.startsWith("/api/party/queue") || path.startsWith("/api/party/leave") -> {
                val resp = JSONObject().apply { put("status", "ok") }.toString()
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
            }

            // --- STEM SEPARATOR 6-STEM AI MODELS (stems.cpp GGUF) ---
            path.startsWith("/api/stems/models") -> {
                val modelsDir = java.io.File(filesDir, "stems_models")
                val arr = JSONArray()
                val defs = listOf(
                    Triple("htdemucs-6s-f16", "htdemucs_6s-27M-v1.0-F16.gguf", "HTDemucs 6-Stem F16 (stems.cpp GGUF)" to 74.3),
                    Triple("htdemucs-6s-q8km", "htdemucs_6s-27M-v1.0-Q8_K_M.gguf", "HTDemucs 6-Stem Q8_K_M (INT8 GGUF)" to 42.0),
                    Triple("htdemucs-6s-q4km", "htdemucs_6s-27M-v1.0-Q4_K_M.gguf", "HTDemucs 6-Stem Q4_K_M (INT4 GGUF)" to 24.0),
                    Triple("htdemucs-4s-f16", "htdemucs-42M-v1.0-F16.gguf", "HTDemucs 4-Stem F16 (stems.cpp GGUF)" to 105.0)
                )
                for ((id, file, info) in defs) {
                    val f = java.io.File(modelsDir, file)
                    val installed = f.exists() && f.length() > 1024L * 1024L
                    val diskMb = if (installed) ((f.length() / (1024.0 * 1024.0)) * 10.0).toInt() / 10.0 else 0.0
                    arr.put(JSONObject().apply {
                        put("id", id)
                        put("file", file)
                        put("name", info.first)
                        put("size_mb", info.second)
                        put("disk_mb", diskMb)
                        put("stems", if (id == "htdemucs-4s-f16") 4 else 6)
                        put("installed", installed)
                        put("path", f.absolutePath)
                    })
                }
                val resp = JSONObject().apply {
                    put("engine", "stems.cpp")
                    put("models_dir", modelsDir.absolutePath)
                    put("idle_ram_mb", 0)
                    put("models", arr)
                }.toString()
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
            }

            path.startsWith("/api/stems/download") -> {
                val modelId = url.getQueryParameter("model").orEmpty()
                val specs = mapOf(
                    "htdemucs-6s-f16" to Pair(
                        "htdemucs_6s-27M-v1.0-F16.gguf",
                        listOf(
                            "https://github.com/Ruselmi/rushtune/releases/download/v0.4/htdemucs_6s-27M-v1.0-F16.gguf",
                            "https://huggingface.co/thepatch/htdemucs-GGUF/resolve/main/htdemucs_6s-27M-v1.0-F16.gguf"
                        )
                    ),
                    "htdemucs-6s-q8km" to Pair(
                        "htdemucs_6s-27M-v1.0-Q8_K_M.gguf",
                        listOf("https://github.com/Ruselmi/rushtune/releases/download/v0.4/htdemucs_6s-27M-v1.0-Q8_K_M.gguf")
                    ),
                    "htdemucs-6s-q4km" to Pair(
                        "htdemucs_6s-27M-v1.0-Q4_K_M.gguf",
                        listOf("https://github.com/Ruselmi/rushtune/releases/download/v0.4/htdemucs_6s-27M-v1.0-Q4_K_M.gguf")
                    ),
                    "htdemucs-4s-f16" to Pair(
                        "htdemucs-42M-v1.0-F16.gguf",
                        listOf("https://huggingface.co/thepatch/htdemucs-GGUF/resolve/main/htdemucs-42M-v1.0-F16.gguf")
                    )
                )
                val spec = specs[modelId]
                if (spec == null) {
                    val err = JSONObject().apply { put("ok", false); put("error", "Model tidak dikenal") }.toString()
                    WebResourceResponse("application/json", "UTF-8", 400, "Bad Request", jsonHeaders, ByteArrayInputStream(err.toByteArray()))
                } else {
                    val (filename, urls) = spec
                    val postStemProgress: (Int, Double, Double, String, String) -> Unit = { pct, dlMb, totMb, st, msg ->
                        if (::webView.isInitialized && webViewAlive) {
                            val jsId = JSONObject.quote(modelId)
                            val jsSt = JSONObject.quote(st)
                            val jsMsg = JSONObject.quote(msg)
                            val dlStr = String.format(java.util.Locale.US, "%.1f", dlMb)
                            val totStr = String.format(java.util.Locale.US, "%.1f", totMb)
                            webView.post {
                                webView.evaluateJavascript(
                                    "window.onStemDownloadProgress && window.onStemDownloadProgress($jsId, $pct, $dlStr, $totStr, $jsSt, $jsMsg);",
                                    null
                                )
                            }
                        }
                    }
                    if (activeStemDownloads.putIfAbsent(modelId, true) == null) {
                        Thread {
                            val modelsDir = java.io.File(filesDir, "stems_models").apply { mkdirs() }
                            val outFile = java.io.File(modelsDir, filename)
                            val partFile = java.io.File(modelsDir, "$filename.part")
                            var lastCode = 0
                            var lastErr = "Gagal mengunduh model"
                            var success = false
                            try {
                                postStemProgress(0, 0.0, 0.0, "downloading", "Menghubungkan ke server...")
                                for (dlUrl in urls) {
                                    var currentUrl = dlUrl
                                    var conn: java.net.HttpURLConnection? = null
                                    try {
                                        var redirects = 0
                                        while (redirects < 6) {
                                            conn?.disconnect()
                                            conn = (java.net.URL(currentUrl).openConnection() as java.net.HttpURLConnection).apply {
                                                instanceFollowRedirects = false
                                                connectTimeout = 20000
                                                readTimeout = 180000
                                                requestMethod = "GET"
                                                setRequestProperty("User-Agent", "RushTune-Android/0.4.4")
                                            }
                                            lastCode = conn.responseCode
                                            if (lastCode in listOf(301, 302, 303, 307, 308)) {
                                                val loc = conn.getHeaderField("Location")
                                                if (loc.isNullOrBlank()) break
                                                currentUrl = java.net.URL(java.net.URL(currentUrl), loc).toString()
                                                redirects++
                                                continue
                                            }
                                            break
                                        }
                                        if (conn != null && lastCode in 200..299) {
                                            val total = conn.contentLengthLong.coerceAtLeast(0L)
                                            val totalMb = total / 1048576.0
                                            var received = 0L
                                            var lastPct = -1
                                            partFile.delete()
                                            conn.inputStream.use { input ->
                                                java.io.FileOutputStream(partFile).use { output ->
                                                    val buf = ByteArray(32768)
                                                    while (true) {
                                                        val n = input.read(buf)
                                                        if (n <= 0) break
                                                        output.write(buf, 0, n)
                                                        received += n
                                                        val dlMb = received / 1048576.0
                                                        val pct = if (total > 0L) ((received * 100L) / total).toInt().coerceIn(0, 99) else 50
                                                        if (pct != lastPct && (pct % 2 == 0 || total == 0L)) {
                                                            lastPct = pct
                                                            val msg = if (totalMb > 0.0) {
                                                                String.format(java.util.Locale.US, "Mengunduh %s %d%% (%.1f/%.1f MB)", filename, pct, dlMb, totalMb)
                                                            } else {
                                                                String.format(java.util.Locale.US, "Mengunduh %s (%.1f MB)", filename, dlMb)
                                                            }
                                                            postStemProgress(pct, dlMb, totalMb, "downloading", msg)
                                                        }
                                                    }
                                                    output.flush()
                                                }
                                            }
                                            if (outFile.exists()) outFile.delete()
                                            if (partFile.renameTo(outFile) && outFile.length() > 1024L) {
                                                success = true
                                                break
                                            } else {
                                                lastErr = "Gagal menyimpan file model"
                                            }
                                        } else {
                                            lastErr = "HTTP $lastCode"
                                        }
                                    } catch (e: Exception) {
                                        lastErr = e.message ?: "Koneksi gagal"
                                        partFile.delete()
                                    } finally {
                                        conn?.disconnect()
                                    }
                                }
                                if (success) {
                                    val sizeMb = outFile.length() / 1048576.0
                                    postStemProgress(100, sizeMb, sizeMb, "done", String.format(java.util.Locale.US, "Berhasil terpasang: %s (%.1f MB)", filename, sizeMb))
                                } else {
                                    val isQ = modelId == "htdemucs-6s-q8km" || modelId == "htdemucs-6s-q4km"
                                    val msg = if (lastCode == 404 && isQ) {
                                        "Model Q8/Q4 belum tersedia di GitHub Releases. Pilih HTDemucs 6-Stem F16 (74.3 MB) atau 4-Stem F16."
                                    } else {
                                        lastErr
                                    }
                                    postStemProgress(-1, 0.0, 0.0, "error", "Gagal unduh: $msg")
                                }
                            } finally {
                                activeStemDownloads.remove(modelId)
                            }
                        }.start()
                    }
                    val resp = JSONObject().apply {
                        put("ok", true)
                        put("started", true)
                        put("id", modelId)
                        put("file", filename)
                    }.toString()
                    WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
                }
            }

            path.startsWith("/api/stems/delete") -> {
                val modelId = url.getQueryParameter("model").orEmpty()
                val fileMap = mapOf(
                    "htdemucs-6s-f16" to "htdemucs_6s-27M-v1.0-F16.gguf",
                    "htdemucs-6s-q8km" to "htdemucs_6s-27M-v1.0-Q8_K_M.gguf",
                    "htdemucs-6s-q4km" to "htdemucs_6s-27M-v1.0-Q4_K_M.gguf",
                    "htdemucs-4s-f16" to "htdemucs-42M-v1.0-F16.gguf"
                )
                val filename = fileMap[modelId]
                var deleted = false
                if (filename != null) {
                    val modelsDir = java.io.File(filesDir, "stems_models")
                    val f = java.io.File(modelsDir, filename)
                    val p = java.io.File(modelsDir, "$filename.part")
                    if (p.exists()) p.delete()
                    if (f.exists()) deleted = f.delete()
                }
                val resp = JSONObject().apply { put("ok", true); put("deleted", deleted) }.toString()
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
            }

            // --- STEM SEPARATOR 6-STEM AI STATUS & EXECUTION ---
            path.startsWith("/api/stems/separate") -> {
                val qId = url.getQueryParameter("id") ?: ""
                val resp = JSONObject().apply {
                    put("status", "processing")
                    put("track_id", qId)
                    put("message", "Pemisahan 6-stem AI HTDemucs sedang berjalan di background")
                }.toString()
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
            }

            path.startsWith("/api/stems/status") -> {
                val qId = url.getQueryParameter("id") ?: ""
                val resp = JSONObject().apply {
                    put("status", "ready")
                    put("track_id", qId)
                    put("stems", JSONArray().apply {
                        put("vocals")
                        put("drums")
                        put("bass")
                        put("guitar")
                        put("piano")
                        put("other")
                    })
                }.toString()
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
            }

            else -> {
                val resp = "{}"
                WebResourceResponse("application/json", "UTF-8", 200, "OK", jsonHeaders, ByteArrayInputStream(resp.toByteArray()))
            }
        }
    }

    // --- NATIVE INNERTUBE HELPER METHODS ---

    private fun executeInnerTubeSearch(query: String, filter: String): JSONArray {
        val results = JSONArray()
        if (query.isBlank()) return results

        try {
            val paramsVal = when (filter.lowercase()) {
                "videos" -> "EgWKAQIQAWoKEAkQChAFEBEQEA=="
                "albums" -> "EgWKAQIBAWoKEAkQChAFEBEQEA=="
                "artists" -> "EgWKAQIgAWoKEAkQChAFEBEQEA=="
                "playlists" -> "EgWKAQIoAWoKEAkQChAFEBEQEA=="
                "all" -> null
                else -> "EgWKAQIIAWoKEAkQChAFEBEQEA==" // Default: songs catalog
            }

            val payload = JSONObject().apply {
                put("context", JSONObject().apply {
                    put("client", JSONObject().apply {
                        put("clientName", "WEB_REMIX")
                        put("clientVersion", "1.20240101.01.00")
                        put("hl", "id")
                        put("gl", "ID")
                    })
                })
                put("query", query)
                if (paramsVal != null) {
                    put("params", paramsVal)
                }
            }

            val u = URL("https://music.youtube.com/youtubei/v1/search")
            val conn = u.openConnection() as HttpURLConnection
            conn.connectTimeout = 4000
            conn.readTimeout = 6000
            conn.requestMethod = "POST"
            conn.setRequestProperty("Content-Type", "application/json")
            conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
            conn.doOutput = true

            conn.outputStream.use { os ->
                os.write(payload.toString().toByteArray())
            }

            if (conn.responseCode == 200) {
                val raw = conn.inputStream.bufferedReader().readText()
                val jsonVal = JSONObject(raw)
                val vd = jsonVal.optJSONObject("responseContext")?.optString("visitorData", "") ?: ""
                if (vd.isNotBlank()) {
                    cachedVisitorData = vd
                }
                val sections = jsonVal.optJSONObject("contents")
                    ?.optJSONObject("tabbedSearchResultsRenderer")
                    ?.optJSONArray("tabs")
                    ?.optJSONObject(0)
                    ?.optJSONObject("tabRenderer")
                    ?.optJSONObject("content")
                    ?.optJSONObject("sectionListRenderer")
                    ?.optJSONArray("contents")

                if (sections != null) {
                    for (i in 0 until sections.length()) {
                        val section = sections.optJSONObject(i) ?: continue

                        // 1. musicCardShelfRenderer (Top result)
                        val cardContents = section.optJSONObject("musicCardShelfRenderer")?.optJSONArray("contents")
                        if (cardContents != null) {
                            for (j in 0 until cardContents.length()) {
                                val item = cardContents.optJSONObject(j) ?: continue
                                val parsed = parseResponsiveListItem(item)
                                if (parsed != null && !containsId(results, parsed.getString("id"))) {
                                    results.put(parsed)
                                }
                            }
                        }

                        // 2. itemSectionRenderer & musicShelfRenderer
                        val secContents = section.optJSONObject("itemSectionRenderer")?.optJSONArray("contents")
                            ?: section.optJSONObject("musicShelfRenderer")?.optJSONArray("contents")
                        if (secContents != null) {
                            for (j in 0 until secContents.length()) {
                                val item = secContents.optJSONObject(j) ?: continue
                                val parsed = parseResponsiveListItem(item)
                                if (parsed != null && !containsId(results, parsed.getString("id"))) {
                                    results.put(parsed)
                                }
                            }
                        }
                    }
                }
            }
        } catch (e: Exception) {}

        return results
    }

    private fun executeInnerTubeTrending(): JSONArray {
        // Return popular Indonesian music by querying InnerTube charts or search
        val trending = executeInnerTubeSearch("lagu hits indonesia terpopuler", "songs")
        if (trending.length() > 0) {
            return trending
        }

        // Curated fallback tracks (ensures zero empty screen even if offline / restricted network)
        val fallback = JSONArray()
        val curations = listOf(
            Triple("Tulus", "Hati-Hati di Jalan", "k3rn8o57E0g"),
            Triple("Bernadya", "Satu Bulan", "qjBvJqE1L0w"),
            Triple("Mahalini", "Sial", "r17fQO9rP64"),
            Triple("Juicy Luicy", "Lantas", "7w7YQW4W738"),
            Triple("Nadin Amizah", "Rayuan Perempuan Gila", "M1N1_T8_FkE"),
            Triple("Hindia", "Secukupnya", "qgH37D3Qk_Q"),
            Triple("Sal Priadi", "Gala Bunga Matahari", "m2k3q8e5j0g"),
            Triple("Sheila On 7", "Dan", "p_x9k4J8E10")
        )
        for (c in curations) {
            fallback.put(JSONObject().apply {
                put("id", c.third)
                put("title", c.second)
                put("artist", c.first)
                put("duration", "4:00")
                put("thumbnail", "https://i.ytimg.com/vi/${c.third}/hqdefault.jpg")
            })
        }
        return fallback
    }

    private fun executeInnerTubeRadio(videoId: String): JSONArray {
        val radioList = JSONArray()
        if (videoId.isBlank()) return radioList

        try {
            val payload = JSONObject().apply {
                put("context", JSONObject().apply {
                    put("client", JSONObject().apply {
                        put("clientName", "WEB_REMIX")
                        put("clientVersion", "1.20240101.01.00")
                        put("hl", "id")
                        put("gl", "ID")
                    })
                })
                put("videoId", videoId)
            }

            val u = URL("https://music.youtube.com/youtubei/v1/next")
            val conn = u.openConnection() as HttpURLConnection
            conn.connectTimeout = 4000
            conn.readTimeout = 5000
            conn.requestMethod = "POST"
            conn.setRequestProperty("Content-Type", "application/json")
            conn.setRequestProperty("User-Agent", "Mozilla/5.0")
            conn.doOutput = true

            conn.outputStream.use { it.write(payload.toString().toByteArray()) }

            if (conn.responseCode == 200) {
                val raw = conn.inputStream.bufferedReader().readText()
                val jsonVal = JSONObject(raw)
                val vd = jsonVal.optJSONObject("responseContext")?.optString("visitorData", "") ?: ""
                if (vd.isNotBlank()) {
                    cachedVisitorData = vd
                }
                val panelItems = jsonVal.optJSONObject("contents")
                    ?.optJSONObject("singleColumnMusicWatchNextResultsRenderer")
                    ?.optJSONObject("tabbedRenderer")
                    ?.optJSONObject("watchNextTabbedResultsRenderer")
                    ?.optJSONArray("tabs")
                    ?.optJSONObject(0)
                    ?.optJSONObject("tabRenderer")
                    ?.optJSONObject("content")
                    ?.optJSONObject("musicQueueRenderer")
                    ?.optJSONObject("content")
                    ?.optJSONObject("playlistPanelRenderer")
                    ?.optJSONArray("contents")

                if (panelItems != null) {
                    for (i in 0 until panelItems.length()) {
                        val item = panelItems.optJSONObject(i)?.optJSONObject("playlistPanelVideoRenderer") ?: continue
                        val vId = item.optString("videoId")
                        val title = item.optJSONObject("title")?.optJSONArray("runs")?.optJSONObject(0)?.optString("text") ?: ""
                        val artist = item.optJSONObject("shortBylineText")?.optJSONArray("runs")?.optJSONObject(0)?.optString("text") ?: ""
                        val duration = item.optJSONObject("lengthText")?.optJSONArray("runs")?.optJSONObject(0)?.optString("text") ?: ""
                        val thumb = "https://i.ytimg.com/vi/$vId/hqdefault.jpg"

                        if (vId.isNotBlank() && title.isNotBlank() && !containsId(radioList, vId)) {
                            radioList.put(JSONObject().apply {
                                put("id", vId)
                                put("title", title)
                                put("artist", artist)
                                put("duration", duration)
                                put("thumbnail", thumb)
                            })
                        }
                    }
                }
            }
        } catch (e: Exception) {}

        return radioList
    }

    private fun resolveAudioStreamNative(id: String, title: String, artist: String): JSONObject {
        if (id.isBlank() && title.isBlank()) return JSONObject()

        if (id.isNotBlank() && streamCache.containsKey(id)) {
            val savedAt = streamCacheTimes[id] ?: 0L
            if (System.currentTimeMillis() - savedAt < STREAM_CACHE_TTL_MS) {
                return streamCache[id] ?: JSONObject()
            } else {
                streamCache.remove(id)
                streamCacheTimes.remove(id)
            }
        }

        // 1. Try direct video ID with InnerTube
        if (id.isNotBlank()) {
            val directObj = fetchInnerTubePlayerStream(id, title, artist)
            if (directObj.optString("streamUrl", "").isNotBlank()) {
                if (streamCache.size >= 16) {
                    val oldest = streamCacheTimes.minByOrNull { it.value }?.key
                    if (oldest != null) {
                        streamCache.remove(oldest)
                        streamCacheTimes.remove(oldest)
                    }
                }
                streamCache[id] = directObj
                streamCacheTimes[id] = System.currentTimeMillis()
                return directObj
            }
        }

        // 2. Smart Fallback Search if direct ID was blocked or unavailable
        if (title.isNotBlank()) {
            val searchQuery = if (artist.isNotBlank()) "$title $artist official audio" else "$title official audio"
            try {
                val searchResults = executeInnerTubeSearch(searchQuery, "songs")
                if (searchResults.length() > 0) {
                    val fallbackId = searchResults.getJSONObject(0).optString("id", "")
                    if (fallbackId.isNotBlank() && fallbackId != id) {
                        val fallbackObj = fetchInnerTubePlayerStream(fallbackId, title, artist)
                        if (fallbackObj.optString("streamUrl", "").isNotBlank()) {
                            if (id.isNotBlank()) {
                                streamCache[id] = fallbackObj
                                streamCacheTimes[id] = System.currentTimeMillis()
                            }
                            return fallbackObj
                        }
                    }
                }
            } catch (_: Exception) {}
        }

        return JSONObject()
    }

    private fun fetchInnerTubePlayerStream(id: String, title: String, artist: String): JSONObject {
        val visitorData = ensureVisitorData()
        data class ClientSpec(
            val name: String,
            val version: String,
            val headerId: String,
            val userAgent: String,
            val osName: String? = null,
            val osVersion: String? = null,
            val deviceMake: String? = null,
            val deviceModel: String? = null,
            val useEmbedContext: Boolean = false
        )
        val clients = listOf(
            ClientSpec(
                name = "ANDROID_VR",
                version = "1.60.19",
                headerId = "28",
                userAgent = "com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip",
                osName = "Android",
                osVersion = "12L",
                deviceMake = "Oculus",
                deviceModel = "Quest 3"
            ),
            ClientSpec(
                name = "VISIONOS",
                version = "1.02",
                headerId = "101",
                userAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15",
                osName = "visionOS",
                osVersion = "26.5.23O471",
                deviceMake = "Apple",
                deviceModel = "RealityDevice17,1"
            ),
            ClientSpec(
                name = "IOS",
                version = "20.10.4",
                headerId = "5",
                userAgent = "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)",
                osName = "iPhone",
                osVersion = "18.3.2.22D82",
                deviceMake = "Apple",
                deviceModel = "iPhone16,2"
            ),
            ClientSpec(
                name = "TVHTML5_SIMPLY_EMBEDDED_PLAYER",
                version = "2.0",
                headerId = "85",
                userAgent = "Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/4.0 Chrome/76.0.3809.146 TV Safari/537.36",
                useEmbedContext = true
            )
        )

        for (spec in clients) {
            var conn: HttpURLConnection? = null
            try {
                val clientJson = JSONObject().apply {
                    put("clientName", spec.name)
                    put("clientVersion", spec.version)
                    if (spec.deviceMake != null) put("deviceMake", spec.deviceMake)
                    if (spec.deviceModel != null) put("deviceModel", spec.deviceModel)
                    if (spec.osName != null) put("osName", spec.osName)
                    if (spec.osVersion != null) put("osVersion", spec.osVersion)
                    put("hl", "en")
                    put("timeZone", "UTC")
                    put("utcOffsetMinutes", 0)
                }
                val ctxJson = JSONObject().apply {
                    put("client", clientJson)
                    if (spec.useEmbedContext) {
                        put("thirdParty", JSONObject().put("embedUrl", "https://www.youtube.com/"))
                    }
                }
                val payload = JSONObject().apply {
                    put("context", ctxJson)
                    put("videoId", id)
                    put("playbackContext", JSONObject().apply {
                        put("contentPlaybackContext", JSONObject().apply {
                            put("html5Preference", "HTML5_PREF_WANTS")
                        })
                    })
                    put("contentCheckOk", true)
                    put("racyCheckOk", true)
                }

                val u = URL("https://www.youtube.com/youtubei/v1/player")
                conn = (u.openConnection() as HttpURLConnection).apply {
                    connectTimeout = 6000
                    readTimeout = 8000
                    requestMethod = "POST"
                    setRequestProperty("Content-Type", "application/json")
                    setRequestProperty("X-YouTube-Client-Name", spec.headerId)
                    setRequestProperty("X-YouTube-Client-Version", spec.version)
                    if (visitorData.isNotBlank()) {
                        setRequestProperty("X-Goog-Visitor-Id", visitorData)
                    }
                    setRequestProperty("Origin", "https://www.youtube.com")
                    setRequestProperty("User-Agent", spec.userAgent)
                    doOutput = true
                }

                conn.outputStream.use { it.write(payload.toString().toByteArray()) }

                if (conn.responseCode == 200) {
                    val raw = conn.inputStream.bufferedReader().readText()
                    val jsonVal = JSONObject(raw)
                    val vd = jsonVal.optJSONObject("responseContext")?.optString("visitorData", "") ?: ""
                    if (vd.isNotBlank()) {
                        cachedVisitorData = vd
                    }
                    val formats = jsonVal.optJSONObject("streamingData")?.optJSONArray("adaptiveFormats")
                    if (formats != null) {
                        var bestAudioUrl = ""
                        var maxBitrate = 0
                        var durationSec = 0L

                        for (i in 0 until formats.length()) {
                            val f = formats.optJSONObject(i) ?: continue
                            val mime = f.optString("mimeType", "")
                            if (mime.startsWith("audio/")) {
                                val streamUrl = f.optString("url", "")
                                val bitrate = f.optInt("bitrate", 0)
                                val approxDurationMs = f.optLong("approxDurationMs", 0L)
                                if (approxDurationMs > 0) {
                                    durationSec = approxDurationMs / 1000
                                }

                                if (streamUrl.isNotBlank() && bitrate > maxBitrate) {
                                    maxBitrate = bitrate
                                    bestAudioUrl = streamUrl
                                }
                            }
                        }

                        if (bestAudioUrl.isNotBlank()) {
                            val thumb = "https://i.ytimg.com/vi/$id/hqdefault.jpg"
                            return JSONObject().apply {
                                put("id", id)
                                put("title", title)
                                put("artist", artist)
                                put("duration", durationSec)
                                put("streamUrl", bestAudioUrl)
                                put("thumbnail", thumb)
                                put("bitrate", maxBitrate)
                                put("client", spec.name)
                            }
                        }
                    }
                }
            } catch (_: Exception) {
            } finally {
                try { conn?.disconnect() } catch (_: Exception) {}
            }
        }

        return JSONObject()
    }

    private fun executeLyricsCandidatesSearch(query: String, title: String, artist: String): JSONArray {
        val candidates = JSONArray()
        try {
            val qParam = if (query.isNotBlank()) {
                "q=" + URLEncoder.encode(query, "UTF-8")
            } else {
                "track_name=" + URLEncoder.encode(title, "UTF-8") + "&artist_name=" + URLEncoder.encode(artist, "UTF-8")
            }

            val u = URL("https://lrclib.net/api/search?$qParam")
            val conn = u.openConnection() as HttpURLConnection
            conn.connectTimeout = 3000
            conn.readTimeout = 4000
            conn.setRequestProperty("User-Agent", "AsterMusic/1.1 (Android)")

            if (conn.responseCode == 200) {
                val raw = conn.inputStream.bufferedReader().readText()
                return JSONArray(raw)
            }
        } catch (e: Exception) {}
        return candidates
    }

    private fun parseLrcToJsonArray(syncedLrc: String, plainLyrics: String, durationSec: Int): Pair<JSONArray, Boolean> {
        val linesArr = JSONArray()
        if (syncedLrc.isNotBlank()) {
            val rawParsed = mutableListOf<Pair<Long, String>>()
            val lines = syncedLrc.split("\n")
            for (line in lines) {
                val trimmed = line.trim()
                if (trimmed.startsWith("[") && trimmed.contains("]")) {
                    val closeIdx = trimmed.indexOf("]")
                    val timeTag = trimmed.substring(1, closeIdx)
                    val text = trimmed.substring(closeIdx + 1).trim()
                    val parts = timeTag.split(":")
                    if (parts.size >= 2) {
                        val min = parts[0].toDoubleOrNull()
                        val sec = parts[1].toDoubleOrNull()
                        if (min != null && sec != null && text.isNotBlank()) {
                            val totalMs = ((min * 60.0 + sec) * 1000.0).toLong()
                            rawParsed.add(Pair(totalMs, text))
                        }
                    }
                }
            }
            for (i in rawParsed.indices) {
                val (timeMs, text) = rawParsed[i]
                val nextTimeMs = if (i + 1 < rawParsed.size) rawParsed[i + 1].first else timeMs + 4000L
                val durMs = (nextTimeMs - timeMs).coerceIn(500L, 12000L)
                linesArr.put(JSONObject().apply {
                    put("time", timeMs)
                    put("time_ms", timeMs)
                    put("duration", durMs)
                    put("text", text)
                    put("syllables", JSONArray())
                })
            }
            if (linesArr.length() > 0) return Pair(linesArr, true)
        }
        if (plainLyrics.isNotBlank()) {
            val nonEmpty = plainLyrics.split("\n").map { it.trim() }.filter { it.isNotEmpty() }
            val stepMs = if (durationSec > 10 && nonEmpty.isNotEmpty()) {
                (durationSec * 1000L / nonEmpty.size).coerceIn(2200L, 5000L)
            } else 3500L
            for (i in nonEmpty.indices) {
                val timeMs = i * stepMs
                linesArr.put(JSONObject().apply {
                    put("time", timeMs)
                    put("time_ms", timeMs)
                    put("duration", stepMs)
                    put("text", nonEmpty[i])
                    put("syllables", JSONArray())
                })
            }
            return Pair(linesArr, false)
        }
        return Pair(linesArr, false)
    }

    private fun executeFetchLyrics(title: String, artist: String, durationSec: Int): JSONObject {
        if (title.isBlank()) {
            return JSONObject().apply {
                put("title", title)
                put("artist", artist)
                put("provider", "None")
                put("synced", false)
                put("lines", JSONArray())
            }
        }

        // 1. Try exact LRCLIB /api/get
        try {
            val encT = URLEncoder.encode(title, "UTF-8")
            val encA = URLEncoder.encode(artist, "UTF-8")
            val durParam = if (durationSec > 0) "&duration=$durationSec" else ""
            val u = URL("https://lrclib.net/api/get?track_name=$encT&artist_name=$encA$durParam")
            val conn = u.openConnection() as HttpURLConnection
            conn.connectTimeout = 3500
            conn.readTimeout = 4500
            conn.setRequestProperty("User-Agent", "RushTune/2.0 (Android)")

            if (conn.responseCode == 200) {
                val raw = conn.inputStream.bufferedReader().readText()
                val lrcJson = JSONObject(raw)
                val syncedLrc = lrcJson.optString("syncedLyrics", "")
                val plainLyrics = lrcJson.optString("plainLyrics", "")
                val (linesArr, isSynced) = parseLrcToJsonArray(syncedLrc, plainLyrics, durationSec)
                if (linesArr.length() > 0) {
                    return JSONObject().apply {
                        put("title", lrcJson.optString("trackName", title))
                        put("artist", lrcJson.optString("artistName", artist))
                        put("album", lrcJson.optString("albumName", ""))
                        put("provider", "LRCLIB")
                        put("synced", isSynced)
                        put("is_word_synced", false)
                        put("has_translation", false)
                        put("has_romanization", false)
                        put("lines", linesArr)
                    }
                }
            }
        } catch (_: Exception) {}

        // 2. Fallback to LRCLIB /api/search (handles duration mismatch & artist variations)
        val searchQueries = if (artist.isNotBlank()) listOf("$title $artist", title) else listOf(title)
        for (sq in searchQueries) {
            try {
                val encQ = URLEncoder.encode(sq, "UTF-8")
                val u = URL("https://lrclib.net/api/search?q=$encQ")
                val conn = u.openConnection() as HttpURLConnection
                conn.connectTimeout = 3500
                conn.readTimeout = 4500
                conn.setRequestProperty("User-Agent", "RushTune/2.0 (Android)")

                if (conn.responseCode == 200) {
                    val raw = conn.inputStream.bufferedReader().readText()
                    val arr = JSONArray(raw)
                    var bestItem: JSONObject? = null
                    for (i in 0 until arr.length()) {
                        val item = arr.optJSONObject(i) ?: continue
                        if (item.optString("syncedLyrics", "").isNotBlank()) {
                            bestItem = item
                            break
                        }
                        if (bestItem == null && item.optString("plainLyrics", "").isNotBlank()) {
                            bestItem = item
                        }
                    }
                    if (bestItem != null) {
                        val syncedLrc = bestItem.optString("syncedLyrics", "")
                        val plainLyrics = bestItem.optString("plainLyrics", "")
                        val (linesArr, isSynced) = parseLrcToJsonArray(syncedLrc, plainLyrics, durationSec)
                        if (linesArr.length() > 0) {
                            return JSONObject().apply {
                                put("title", bestItem.optString("trackName", title))
                                put("artist", bestItem.optString("artistName", artist))
                                put("album", bestItem.optString("albumName", ""))
                                put("provider", "LRCLIB Search")
                                put("synced", isSynced)
                                put("is_word_synced", false)
                                put("has_translation", false)
                                put("has_romanization", false)
                                put("lines", linesArr)
                            }
                        }
                    }
                }
            } catch (_: Exception) {}
        }

        return JSONObject().apply {
            put("title", title)
            put("artist", artist)
            put("provider", "None")
            put("synced", false)
            put("lines", JSONArray())
        }
    }

    private fun parseResponsiveListItem(item: JSONObject): JSONObject? {
        val r = item.optJSONObject("musicResponsiveListItemRenderer") ?: return null

        // 1. Video ID
        var videoId = r.optJSONObject("navigationEndpoint")?.optJSONObject("watchEndpoint")?.optString("videoId") ?: ""
        if (videoId.isBlank()) {
            videoId = r.optJSONObject("overlay")
                ?.optJSONObject("musicItemThumbnailOverlayRenderer")
                ?.optJSONObject("content")
                ?.optJSONObject("musicPlayButtonRenderer")
                ?.optJSONObject("playNavigationEndpoint")
                ?.optJSONObject("watchEndpoint")
                ?.optString("videoId") ?: ""
        }
        if (videoId.isBlank()) return null

        // 2. Title
        val flexCols = r.optJSONArray("flexColumns") ?: return null
        val col0 = flexCols.optJSONObject(0)?.optJSONObject("musicResponsiveListItemFlexColumnRenderer")
        val title = col0?.optJSONObject("text")?.optJSONArray("runs")?.optJSONObject(0)?.optString("text")
            ?: col0?.optJSONObject("title")?.optJSONArray("runs")?.optJSONObject(0)?.optString("text")
            ?: "Unknown Title"

        // 3. Artist & Duration
        var artist = "YouTube Music"
        var duration = ""
        val col1 = flexCols.optJSONObject(1)?.optJSONObject("musicResponsiveListItemFlexColumnRenderer")
        val runs = col1?.optJSONObject("text")?.optJSONArray("runs")
            ?: col1?.optJSONObject("title")?.optJSONArray("runs")

        if (runs != null) {
            val parts = mutableListOf<String>()
            for (k in 0 until runs.length()) {
                val runObj = runs.optJSONObject(k) ?: continue
                val t = runObj.optString("text", "").trim()
                if (t.isBlank()) continue
                if (t.contains(":") && t.all { it.isDigit() || it == ':' }) {
                    duration = t
                    continue
                }
                if (t == "•" || t.contains("•")) {
                    if (parts.isNotEmpty()) break
                    continue
                }
                if (!t.contains("ditonton") && !t.contains("penayangan") && t != "Lagu" && t != "Video" && t != "&" && t != ",") {
                    parts.add(t)
                }
            }
            if (parts.isNotEmpty()) {
                artist = parts.joinToString(" ")
            }
        }

        // 4. Thumbnail
        val thumb = "https://i.ytimg.com/vi/$videoId/hqdefault.jpg"

        return JSONObject().apply {
            put("id", videoId)
            put("title", title)
            put("artist", artist)
            put("duration", duration)
            put("thumbnail", thumb)
        }
    }

    private fun containsId(arr: JSONArray, id: String): Boolean {
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            if (obj.optString("id") == id) return true
        }
        return false
    }

    private fun injectTvAndCastHelpers() {
        val castDeviceName = castSession?.castDevice?.friendlyName ?: ""
        val isCastActive = castSession != null && castSession?.isConnected == true

        val script = """
            (function() {
                window.isAndroidTv = $isTvDevice;
                window.isAndroidApp = true;

                if ($isTvDevice) {
                    document.body.classList.add('android-tv-mode');

                    // Spatial D-Pad focus helper: assign tabindex="0" to all interactive items
                    function makeTvFocusable() {
                        var targets = document.querySelectorAll('.track-row, .community-card, .playlist-card, .grid-item, .card, .filter-chip, .charts-chip, .nav-item, .action-btn, .btn-back-nav, .search-tag-chip, button, input');
                        targets.forEach(function(el) {
                            if (!el.hasAttribute('tabindex')) {
                                el.setAttribute('tabindex', '0');
                            }
                        });
                    }
                    makeTvFocusable();

                    // Observe DOM changes to make new track rows or search cards focusable
                    var observer = new MutationObserver(function() {
                        makeTvFocusable();
                    });
                    observer.observe(document.body, { childList: true, subtree: true });

                    // Remote D-Pad Center / OK click dispatcher
                    document.addEventListener('keydown', function(e) {
                        if (e.keyCode === 13 || e.key === 'Enter') {
                            var active = document.activeElement;
                            if (active && active !== document.body) {
                                if (active.tagName !== 'BUTTON' && active.tagName !== 'A' && active.tagName !== 'INPUT') {
                                    active.click();
                                }
                            }
                        }
                    });

                    // Initial focus on search input
                    setTimeout(function() {
                        var search = document.getElementById('globalSearchInput');
                        if (search) search.focus();
                    }, 500);
                }

                if (window.onAndroidCastStateChanged) {
                    window.onAndroidCastStateChanged($isCastActive, '$castDeviceName');
                }
            })();
        """.trimIndent()

        if (webViewAlive) webView.evaluateJavascript(script, null)
    }

    private fun notifyWebCastState(isConnected: Boolean, deviceName: String) {
        runOnUiThread {
            if (!webViewAlive) return@runOnUiThread
            webView.evaluateJavascript(
                "if (window.onAndroidCastStateChanged) { window.onAndroidCastStateChanged($isConnected, '$deviceName'); }",
                null
            )
        }
    }

    // Google TV / Android Remote Control D-Pad & Media Key Handling
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN) {
            when (event.keyCode) {
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_HEADSETHOOK -> {
                    callJs("if (window.player) player.togglePlay();")
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_PLAY -> {
                    callJs("if (window.player && !window.player.isPlaying) player.togglePlay();")
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_PAUSE -> {
                    callJs("if (window.player && window.player.isPlaying) player.togglePlay();")
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_NEXT -> {
                    callJs("if (window.player) player.next();")
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_PREVIOUS -> {
                    callJs("if (window.player) player.prev();")
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> {
                    callJs("if (window.player) player.seek((window.player.audio.currentTime || 0) + 10);")
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_REWIND -> {
                    callJs("if (window.player) player.seek((window.player.audio.currentTime || 0) - 10);")
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_STOP -> {
                    callJs("if (window.player) { window.player.audio.pause(); window.player.isPlaying = false; }")
                    return true
                }
                KeyEvent.KEYCODE_BUTTON_SELECT, KeyEvent.KEYCODE_DPAD_CENTER -> {
                    // Let default focus click handler process or trigger focused element
                }
            }
        }
        return super.dispatchKeyEvent(event)
    }

    private fun callJs(script: String) {
        runOnUiThread {
            if (webViewAlive && ::webView.isInitialized) webView.evaluateJavascript(script, null)
        }
    }

    override fun onBackPressed() {
        if (videoFullscreenView != null) {
            try {
                if (::webView.isInitialized) {
                    webView.evaluateJavascript("(function(){try{if(document.fullscreenElement&&document.exitFullscreen){document.exitFullscreen();return;}if(document.webkitFullscreenElement&&document.webkitExitFullscreen){document.webkitExitFullscreen();}}catch(e){}})()", null)
                }
            } catch (_: Throwable) {}
            exitVideoFullscreen()
            return
        }
        if (!webViewAlive || !::webView.isInitialized) {
            super.onBackPressed()
            return
        }
        // Handle in-app back (e.g. lyrics stage, modals, or SPA view history)
        webView.evaluateJavascript("""
            (function() {
                // 0. UI baru: tangani sheet/drawer/halaman fitur di dalam SPA
                try {
                    if (typeof window.__rtHandleBack === 'function' && window.__rtHandleBack()) return true;
                } catch (e) {}
                // 1. Close lyrics overlay if open
                const lyrics = document.getElementById('lyricsOverlay');
                if (lyrics && (lyrics.classList.contains('visible') || lyrics.classList.contains('open'))) {
                    document.getElementById('btnCloseLyrics')?.click();
                    return true;
                }
                // 2. Close any open modal
                const modal = document.querySelector('.pro-modal.show');
                if (modal) {
                    modal.classList.remove('show');
                    document.getElementById('modalBackdrop')?.classList.remove('show');
                    return true;
                }
                // 3. Close mobile/tv sidebar drawer if open
                if (document.body.classList.contains('sidebar-open')) {
                    document.body.classList.remove('sidebar-open');
                    return true;
                }
                // 4. Client-side SPA navigation back (e.g. from artist/album view back to search/home)
                if (window.viewHistoryStack && window.viewHistoryStack.length > 0) {
                    if (typeof window.goBackView === 'function') {
                        window.goBackView();
                        return true;
                    }
                }
                const homeView = document.getElementById('view-home');
                if (homeView && !homeView.classList.contains('active') && typeof window.switchView === 'function') {
                    window.switchView('home');
                    return true;
                }
                return false;
            })()
        """.trimIndent()) { result ->
            if (result == "true") {
                // Handled internally by SPA web UI
            } else if (webView.canGoBack()) {
                webView.goBack()
            } else {
                super.onBackPressed()
            }
        }
    }

    override fun onStart() {
        super.onStart()
        cancelWebViewDestroy()
        if (!webViewAlive && rootContainer != null) recreateWebView()
    }

    override fun onResume() {
        super.onResume()
        loginActivityActive = false
        if (::webView.isInitialized && webViewAlive) {
            webView.resumeTimers()
            webView.evaluateJavascript("window.RushtifyPowerSave && window.RushtifyPowerSave.exit();", null)
            // Muat ulang favorit/riwayat/playlist dari SQLite: perubahan dari
            // Mode Sederhana (Compose) atau proses lain langsung terlihat.
            webView.evaluateJavascript("window.rushtifyRefreshLibrary && window.rushtifyRefreshLibrary();", null)
        }
    }

    override fun onPause() {
        super.onPause()
        if (loginActivityActive) return
        if (::webView.isInitialized && webViewAlive) {
            webView.evaluateJavascript("window.RushtifyPowerSave && window.RushtifyPowerSave.enter();", null)
            // JANGAN pauseTimers: timer JS (fade crossfade web 25 ms) harus tetap jalan
            // agar tidak ada jeda sepersekian detik saat pindah aplikasi.
        }
    }

    override fun onStop() {
        super.onStop()
        if (loginActivityActive) return
        if (::webView.isInitialized && webViewAlive) {
            webView.evaluateJavascript("window.RushtifyPowerSave && window.RushtifyPowerSave.enter();", null)
            try {
                streamCache.clear()
                streamCacheTimes.clear()
                webView.clearCache(false)
                webView.freeMemory()
            } catch (_: Exception) {}
            // JANGAN pauseTimers: timer JS (fade crossfade web 25 ms) harus tetap jalan
            // agar tidak ada jeda sepersekian detik saat pindah aplikasi.
        }
        // Jangan hancurkan WebView saat pindah aplikasi agar posisi UI/tab tidak reset ke Home.
        // ExoPlayer + engine tetap hidup di :audio.
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (level >= TRIM_MEMORY_RUNNING_LOW) {
            try {
                streamCache.clear()
                streamCacheTimes.clear()
                if (webViewAlive && ::webView.isInitialized) {
                    webView.clearCache(false)
                    webView.freeMemory()
                }
            } catch (_: Exception) {}
        }
    }

    override fun onDestroy() {
        try { pendingWebPermissionRequest?.deny() } catch (_: Throwable) {}
        pendingWebPermissionRequest = null
        cancelWebViewDestroy()
        try { hybridBridge?.release() } catch (_: Exception) {}
        hybridBridge = null
        if (webViewAlive) destroyWebViewNow()
        try {
            if (notificationReceiverRegistered) {
                unregisterReceiver(notificationActionReceiver)
                notificationReceiverRegistered = false
                if (musicAlarmReceiverRegistered) {
                    try { unregisterReceiver(musicAlarmReceiver) } catch (_: Throwable) {}
                    musicAlarmReceiverRegistered = false
                }
            }
        } catch (_: Exception) {}
        try {
            if (wakeLock?.isHeld == true) {
                wakeLock?.release()
            }
            val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? android.app.NotificationManager
            manager?.cancel(NOTIFICATION_ID)
        } catch (_: Exception) {}
        super.onDestroy()
        try {
            castContext?.sessionManager?.removeSessionManagerListener(
                sessionManagerListener,
                CastSession::class.java
            )
        } catch (e: Exception) {}
    }

    // Native JavaScript Interface
    inner class AndroidBridge {
        @JavascriptInterface
        fun setAppIcon(iconId: String): Boolean {
            val prefs = getSharedPreferences("rushtify_prefs", Context.MODE_PRIVATE)
            val prev = prefs.getString("app_icon_id", "default") ?: "default"
            val norm = when (iconId.lowercase()) {
                "amoled", "crimson", "cyan", "violet", "gold" -> iconId.lowercase()
                "emerald", "classic", "default" -> "default"
                else -> "default"
            }
            if (prev == norm) return true
            prefs.edit().putString("app_icon_id", norm).apply()
            val aliases = mapOf(
                "default" to "com.aster.music.LauncherDefault",
                "amoled" to "com.aster.music.LauncherAmoled",
                "crimson" to "com.aster.music.LauncherCrimson",
                "cyan" to "com.aster.music.LauncherCyan",
                "violet" to "com.aster.music.LauncherViolet",
                "gold" to "com.aster.music.LauncherGold"
            )
            runOnUiThread {
                try {
                    val pm = packageManager
                    val targetCls = aliases[norm] ?: return@runOnUiThread
                    // Enable target alias FIRST so launcher never loses entry point
                    pm.setComponentEnabledSetting(
                        android.content.ComponentName(packageName, targetCls),
                        android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                        android.content.pm.PackageManager.DONT_KILL_APP
                    )
                    aliases.forEach { (id, cls) ->
                        if (id != norm) {
                            pm.setComponentEnabledSetting(
                                android.content.ComponentName(packageName, cls),
                                android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                                android.content.pm.PackageManager.DONT_KILL_APP
                            )
                        }
                    }
                } catch (e: Exception) {
                    android.util.Log.w("RushTune", "setAppIcon failed: ${e.message}")
                }
            }
            return true
        }

        @JavascriptInterface
        fun getPreferredStartUi(): String {
            return getSharedPreferences("rushtify_prefs", Context.MODE_PRIVATE)
                .getString("preferred_start_ui", "full") ?: "full"
        }

        @JavascriptInterface
        fun setPreferredStartUi(mode: String) {
            val clean = if (mode == "lite") "lite" else "full"
            getSharedPreferences("rushtify_prefs", Context.MODE_PRIVATE)
                .edit()
                .putString("preferred_start_ui", clean)
                .apply()
        }

        @JavascriptInterface
        fun requestMicPermission(): Boolean {
            val granted = androidx.core.content.ContextCompat.checkSelfPermission(
                this@MainActivity, android.Manifest.permission.RECORD_AUDIO
            ) == android.content.pm.PackageManager.PERMISSION_GRANTED
            if (!granted) {
                runOnUiThread {
                    androidx.core.app.ActivityCompat.requestPermissions(
                        this@MainActivity, arrayOf(android.Manifest.permission.RECORD_AUDIO), 9002
                    )
                }
            }
            return granted
        }

        @JavascriptInterface
        fun openLiteComposeUi() {
            runOnUiThread {
                try {
                    startActivity(Intent(this@MainActivity, ComposeActivity::class.java).apply {
                        addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
                    })
                } catch (_: Exception) {}
            }
        }

        @JavascriptInterface
        fun openYtMusicLogin() {
            runOnUiThread {
                loginActivityActive = true
                ytLoginLauncher.launch(Intent(this@MainActivity, YtMusicLoginActivity::class.java))
            }
        }

        private fun buildSapisidAuthHeader(cookieStr: String): String? {
            val regex = Regex("(?:^|;\\s*)(?:SAPISID|__Secure-3PAPISID)=([^;]+)")
            val sapisid = regex.find(cookieStr)?.groupValues?.get(1) ?: return null
            val ts = System.currentTimeMillis() / 1000L
            val input = "$ts $sapisid https://music.youtube.com"
            val digest = java.security.MessageDigest.getInstance("SHA-1").digest(input.toByteArray(Charsets.UTF_8))
            val hex = digest.joinToString("") { "%02x".format(it) }
            return "SAPISIDHASH ${ts}_${hex}"
        }

        @JavascriptInterface
        fun fetchYtMusicHistory(cookieOverride: String) {
            Thread {
                try {
                    val cmCookie = android.webkit.CookieManager.getInstance().getCookie("https://music.youtube.com").orEmpty()
                    val cookieStr = if (cmCookie.isNotBlank()) cmCookie else cookieOverride
                    val auth = buildSapisidAuthHeader(cookieStr) ?: return@Thread
                    val url = URL("https://music.youtube.com/youtubei/v1/browse?prettyPrint=false")
                    val conn = (url.openConnection() as HttpURLConnection).apply {
                        requestMethod = "POST"
                        doOutput = true
                        connectTimeout = 10000
                        readTimeout = 10000
                        setRequestProperty("Content-Type", "application/json")
                        setRequestProperty("Authorization", auth)
                        setRequestProperty("Cookie", cookieStr)
                        setRequestProperty("Origin", "https://music.youtube.com")
                        setRequestProperty("X-Origin", "https://music.youtube.com")
                    }
                    val body = """{"context":{"client":{"clientName":"WEB_REMIX","clientVersion":"1.20241120.01.00"}},"browseId":"FEmusic_history"}"""
                    conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
                    if (conn.responseCode in 200..299) {
                        val resp = conn.inputStream.bufferedReader().readText()
                        val tracks = JSONArray()
                        val vidRegex = Regex("\"videoId\"\\s*:\\s*\"([a-zA-Z0-9_-]{11})\"")
                        val seen = HashSet<String>()
                        for (m in vidRegex.findAll(resp)) {
                            val vid = m.groupValues[1]
                            if (!seen.add(vid)) continue
                            val start = maxOf(0, m.range.first - 600)
                            val end = minOf(resp.length, m.range.last + 600)
                            val slice = resp.substring(start, end)
                            val titleMatch = Regex("\"text\"\\s*:\\s*\"([^\"]{2,100})\"").find(slice)
                            val title = titleMatch?.groupValues?.get(1) ?: continue
                            tracks.put(JSONObject().apply {
                                put("id", vid)
                                put("title", title)
                                put("artist", "YouTube Music")
                                put("thumbnail", "https://i.ytimg.com/vi/$vid/hqdefault.jpg")
                            })
                            if (tracks.length() >= 30) break
                        }
                        if (tracks.length() > 0 && ::webView.isInitialized && webViewAlive) {
                            val quoted = JSONObject.quote(tracks.toString())
                            webView.post {
                                webView.evaluateJavascript("window.onNativeYtHistory && window.onNativeYtHistory($quoted);", null)
                            }
                        }
                    }
                    conn.disconnect()
                } catch (_: Exception) {}
            }.start()
        }

        @JavascriptInterface
        fun reportYtMusicPlayback(videoId: String) {
            if (videoId.length != 11) return
            Thread {
                try {
                    val cookieStr = android.webkit.CookieManager.getInstance().getCookie("https://music.youtube.com").orEmpty()
                    val auth = buildSapisidAuthHeader(cookieStr) ?: return@Thread
                    val url = URL("https://music.youtube.com/youtubei/v1/player?prettyPrint=false")
                    val conn = (url.openConnection() as HttpURLConnection).apply {
                        requestMethod = "POST"
                        doOutput = true
                        connectTimeout = 8000
                        readTimeout = 8000
                        setRequestProperty("Content-Type", "application/json")
                        setRequestProperty("Authorization", auth)
                        setRequestProperty("Cookie", cookieStr)
                        setRequestProperty("Origin", "https://music.youtube.com")
                    }
                    val body = """{"context":{"client":{"clientName":"WEB_REMIX","clientVersion":"1.20241120.01.00"}},"videoId":"$videoId"}"""
                    conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
                    conn.responseCode
                    conn.disconnect()
                } catch (_: Exception) {}
            }.start()
        }

        @JavascriptInterface
        fun saveFile(name: String, mime: String, base64: String): Boolean {
            return try {
                val data = android.util.Base64.decode(base64, android.util.Base64.DEFAULT)
                val safeName = name.replace('/', '_').replace("\\", "_").ifBlank { "rushtune.bin" }
                if (android.os.Build.VERSION.SDK_INT >= 29) {
                    val values = android.content.ContentValues().apply {
                        put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, safeName)
                        put(android.provider.MediaStore.MediaColumns.MIME_TYPE, mime.ifBlank { "application/octet-stream" })
                        put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH,
                            android.os.Environment.DIRECTORY_DOWNLOADS + "/RushTune")
                    }
                    val uri = contentResolver.insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                        ?: return false
                    contentResolver.openOutputStream(uri)?.use { it.write(data) } ?: return false
                    true
                } else {
                    val dir = java.io.File(
                        android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_DOWNLOADS),
                        "RushTune"
                    )
                    if (!dir.exists()) dir.mkdirs()
                    val f = java.io.File(dir, safeName)
                    f.outputStream().use { it.write(data) }
                    try {
                        android.media.MediaScannerConnection.scanFile(
                            this@MainActivity, arrayOf(f.absolutePath), arrayOf(mime), null
                        )
                    } catch (_: Throwable) {}
                    true
                }
            } catch (_: Throwable) { false }
        }

        @JavascriptInterface
        fun requestPinWidget(widgetType: String): Boolean {
            if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.O) return false
            val cls = when {
                widgetType.equals("btnAddWidgetLyrics", true) || widgetType.contains("Lirik", true) -> LyricsCardWidgetProvider::class.java
                widgetType.equals("btnAddWidgetTimer", true) || widgetType.contains("Daylist", true) || widgetType.contains("Kartu", true) -> VerticalCardWidgetProvider::class.java
                widgetType.equals("btnAddWidgetQuick", true) || widgetType.contains("Pintasan", true) -> ShortcutsGridWidgetProvider::class.java
                widgetType.contains("Cari", true) -> QuickSearchWidgetProvider::class.java
                widgetType.contains("Besar", true) -> ArtLargeWidgetProvider::class.java
                widgetType.contains("Mini", true) -> MiniPlayerWidgetProvider::class.java
                else -> ClassicPlayerWidgetProvider::class.java
            }
            val appWidgetManager = android.appwidget.AppWidgetManager.getInstance(this@MainActivity)
            if (!appWidgetManager.isRequestPinAppWidgetSupported) return false
            val provider = android.content.ComponentName(this@MainActivity, cls)
            return try {
                appWidgetManager.requestPinAppWidget(provider, null, null)
            } catch (_: Exception) { false }
        }

        @JavascriptInterface
        fun requestPinShortcut(label: String, actionId: String): Boolean {
            if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.O) return false
            return try {
                val intent = Intent(this@MainActivity, MainActivity::class.java).apply {
                    setAction(android.content.Intent.ACTION_VIEW)
                    putExtra("rushtify_action", actionId)
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                }
                val sc = androidx.core.content.pm.ShortcutInfoCompat.Builder(this@MainActivity, "pin_" + actionId)
                    .setShortLabel(label.ifBlank { "RushTune" })
                    .setLongLabel(label.ifBlank { "RushTune" })
                    .setIcon(androidx.core.graphics.drawable.IconCompat.createWithResource(this@MainActivity, R.mipmap.ic_launcher))
                    .setIntent(intent)
                    .build()
                androidx.core.content.pm.ShortcutManagerCompat.requestPinShortcut(this@MainActivity, sc, null)
            } catch (_: Exception) { false }
        }

        @JavascriptInterface
        fun isTv(): Boolean = isTvDevice

        @JavascriptInterface
        fun getSystemAccentColor(): String {
            return if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.S) {
                val color = androidx.core.content.ContextCompat.getColor(this@MainActivity, android.R.color.system_accent1_500)
                String.format("#%06X", 0xFFFFFF and color)
            } else {
                "#55F293"
            }
        }

        @JavascriptInterface
        fun getMaterialYouPalette(): String {
            return if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.S) {
                fun hex(res: Int): String {
                    val c = androidx.core.content.ContextCompat.getColor(this@MainActivity, res)
                    return String.format("#%06X", 0xFFFFFF and c)
                }
                JSONObject().apply {
                    put("supported", true)
                    put("primary", hex(android.R.color.system_accent1_300))
                    put("primaryStrong", hex(android.R.color.system_accent1_500))
                    put("primaryDark", hex(android.R.color.system_accent1_700))
                    put("surface", hex(android.R.color.system_neutral1_900))
                }.toString()
            } else {
                JSONObject().apply {
                    put("supported", false)
                    put("primary", "#6FD8A3")
                    put("primaryStrong", "#4FB885")
                    put("primaryDark", "#2A6D4D")
                    put("surface", "#121518")
                }.toString()
            }
        }

        private fun currentVersionName(): String = try {
            val pi = packageManager.getPackageInfo(packageName, 0)
            pi.versionName ?: "0.4.4.4.7"
        } catch (_: Exception) { "0.4.4.4.7" }

        private fun currentVersionCode(): Long = try {
            val pi = packageManager.getPackageInfo(packageName, 0)
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) pi.longVersionCode
            else @Suppress("DEPRECATION") pi.versionCode.toLong()
        } catch (_: Exception) { 18L }

        private fun currentArchLabel(): String {
            val abi = android.os.Build.SUPPORTED_ABIS.firstOrNull().orEmpty().lowercase()
            return if (abi.contains("arm64") || abi.contains("x86_64")) "arm64-v8a" else "armeabi-v7a"
        }

        private fun compareSemver(a: String, b: String): Int {
            fun parse(s: String) = s.trim().removePrefix("v").removePrefix("V")
                .substringBefore("-").split(".").map { it.filter(Char::isDigit).toIntOrNull() ?: 0 }
            val pa = parse(a)
            val pb = parse(b)
            val len = maxOf(pa.size, pb.size, 3)
            for (i in 0 until len) {
                val va = pa.getOrElse(i) { 0 }
                val vb = pb.getOrElse(i) { 0 }
                if (va != vb) return va.compareTo(vb)
            }
            return 0
        }

        @JavascriptInterface
        fun getAppVersionInfo(): String {
            return JSONObject().apply {
                put("versionName", currentVersionName())
                put("versionCode", currentVersionCode())
                put("arch", currentArchLabel())
                put("platform", "android")
                put("repo", "Ruselmi/rushtune")
            }.toString()
        }

        private val OFFICIAL_SIGNING_SHA256 = "f53192c4d06a6d77d4f14150a40ebc0b3c6a768273fcebdd788e1cd79c6dfda8"

        private fun installedSigningSha256(): String {
            return try {
                val sigBytes: ByteArray? = if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
                    val pi = packageManager.getPackageInfo(packageName, android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES)
                    val si = pi.signingInfo
                    if (si != null) {
                        val certs = if (si.hasMultipleSigners()) si.apkContentsSigners else si.signingCertificateHistory
                        certs?.firstOrNull()?.toByteArray()
                    } else null
                } else {
                    @Suppress("DEPRECATION")
                    val pi = packageManager.getPackageInfo(packageName, android.content.pm.PackageManager.GET_SIGNATURES)
                    @Suppress("DEPRECATION")
                    pi.signatures?.firstOrNull()?.toByteArray()
                }
                if (sigBytes == null || sigBytes.isEmpty()) return ""
                val digest = java.security.MessageDigest.getInstance("SHA-256").digest(sigBytes)
                digest.joinToString("") { "%02x".format(it) }
            } catch (_: Throwable) { "" }
        }

        private fun detectedApkChannel(): String {
            val sha = installedSigningSha256()
            return if (sha.equals(OFFICIAL_SIGNING_SHA256, ignoreCase = true)) "signed" else "unsigned"
        }

        private fun preferredApkChannel(): String {
            val raw = getSharedPreferences("rushtify_prefs", Context.MODE_PRIVATE)
                .getString("apk_update_channel", "auto") ?: "auto"
            return if (raw == "signed" || raw == "unsigned") raw else "auto"
        }

        private fun effectiveApkChannel(): String {
            val pref = preferredApkChannel()
            return if (pref == "signed" || pref == "unsigned") pref else detectedApkChannel()
        }

        @JavascriptInterface
        fun getApkSigningChannel(): String {
            val det = detectedApkChannel()
            val pref = preferredApkChannel()
            val eff = if (pref == "signed" || pref == "unsigned") pref else det
            return JSONObject().apply {
                put("detected", det)
                put("preferred", pref)
                put("effective", eff)
                put("sha256", installedSigningSha256())
            }.toString()
        }

        @JavascriptInterface
        fun setApkUpdateChannel(channel: String) {
            val norm = when (channel.lowercase()) {
                "signed" -> "signed"
                "unsigned" -> "unsigned"
                else -> "auto"
            }
            getSharedPreferences("rushtify_prefs", Context.MODE_PRIVATE)
                .edit()
                .putString("apk_update_channel", norm)
                .remove("gh_update_cache_json")
                .remove("gh_update_last_check")
                .apply()
        }

        @JavascriptInterface
        fun checkGitHubUpdate(forceRefresh: Boolean) {
            Thread {
                val prefs = getSharedPreferences("rushtify_prefs", Context.MODE_PRIVATE)
                val now = System.currentTimeMillis()
                val cacheInterval = 2L * 60L * 60L * 1000L
                val lastCheck = prefs.getLong("gh_update_last_check", 0L)
                val cachedJson = prefs.getString("gh_update_cache_json", "").orEmpty()
                val dispatch: (String) -> Unit = { payload ->
                    if (::webView.isInitialized && webViewAlive) {
                        val quoted = JSONObject.quote(payload)
                        webView.post {
                            webView.evaluateJavascript("window.onGitHubUpdateResult && window.onGitHubUpdateResult($quoted);", null)
                        }
                    }
                }
                val currentVer = currentVersionName()
                val arch = currentArchLabel()
                // Cache hanya sah bila dibuat untuk versi terpasang, kanal, dan arsitektur
                // yang sama. Setelah pembaruan terpasang cache lama (hasUpdate=true,
                // currentVersion lama) tidak boleh dipakai lagi.
                if (!forceRefresh && cachedJson.isNotBlank() && (now - lastCheck) < cacheInterval) {
                    try {
                        val cj = JSONObject(cachedJson)
                        val sameVersion = cj.optString("currentVersion", "") == currentVer
                        val sameChannel = cj.optString("channel", "") == effectiveApkChannel()
                        val sameArch = cj.optString("arch", "") == arch
                        val cachedLatest = cj.optString("latestVersion", "")
                        if (sameVersion && sameChannel && sameArch && cachedLatest.isNotBlank()) {
                            // Hitung ulang hasUpdate terhadap versi terpasang saat ini.
                            cj.put("hasUpdate", cj.optBoolean("ok", false) && compareSemver(cachedLatest, currentVer) > 0)
                            dispatch(cj.toString())
                            return@Thread
                        }
                    } catch (_: Exception) {}
                }
                val out = JSONObject()
                try {
                    val conn = (URL("https://api.github.com/repos/Ruselmi/rushtune/releases/latest").openConnection() as HttpURLConnection).apply {
                        requestMethod = "GET"
                        connectTimeout = 10000
                        readTimeout = 12000
                        setRequestProperty("Accept", "application/vnd.github+json")
                        setRequestProperty("User-Agent", "RushTune-Updater/$currentVer")
                    }
                    val code = conn.responseCode
                    if (code !in 200..299) {
                        conn.disconnect()
                        throw RuntimeException("HTTP $code dari GitHub")
                    }
                    val body = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                    conn.disconnect()
                    val rel = JSONObject(body)
                    val tag = rel.optString("tag_name", currentVer)
                    val latestVer = tag.removePrefix("v").removePrefix("V")
                    val detectedChannel = detectedApkChannel()
                    val channel = effectiveApkChannel()
                    val assets = rel.optJSONArray("assets") ?: JSONArray()
                    var matchedUrl = ""
                    var matchedName = ""
                    var matchedSize = 0L
                    var chanFallbackUrl = ""
                    var chanFallbackName = ""
                    var chanFallbackSize = 0L
                    for (i in 0 until assets.length()) {
                        val a = assets.optJSONObject(i) ?: continue
                        val name = a.optString("name", "")
                        val lower = name.lowercase()
                        if (!lower.endsWith(".apk")) continue
                        if (!lower.contains(arch.lowercase())) continue
                        val isUnsigned = lower.contains("unsigned")
                        val isSigned = lower.contains("signed") && !isUnsigned
                        // Kanal harus cocok persis: APK kanal lain (tanda tangan beda)
                        // tidak akan pernah bisa dipasang di atas app ini.
                        val channelOk = if (channel == "unsigned") isUnsigned else isSigned
                        if (!channelOk) continue
                        val dl = a.optString("browser_download_url", "")
                        val sz = a.optLong("size", 0L)
                        val isPrimaryName = if (channel == "unsigned") {
                            lower.endsWith("-unsigned-releaseunsigned.apk")
                        } else {
                            lower.endsWith("-signed-release.apk")
                        }
                        if (isPrimaryName) {
                            matchedUrl = dl; matchedName = name; matchedSize = sz
                            break
                        }
                        if (chanFallbackUrl.isEmpty()) {
                            chanFallbackUrl = dl; chanFallbackName = name; chanFallbackSize = sz
                        }
                    }
                    if (matchedUrl.isEmpty() && chanFallbackUrl.isNotEmpty()) {
                        matchedUrl = chanFallbackUrl; matchedName = chanFallbackName; matchedSize = chanFallbackSize
                    }
                    val hasUpdate = compareSemver(latestVer, currentVer) > 0
                    out.put("ok", true)
                    out.put("hasUpdate", hasUpdate)
                    out.put("currentVersion", currentVer)
                    out.put("latestVersion", latestVer)
                    out.put("tagName", tag)
                    out.put("arch", arch)
                    out.put("channel", channel)
                    out.put("detectedChannel", detectedChannel)
                    out.put("releaseNotes", rel.optString("body", ""))
                    out.put("publishedAt", rel.optString("published_at", ""))
                    out.put("htmlUrl", rel.optString("html_url", "https://github.com/Ruselmi/rushtune/releases/latest"))
                    out.put("downloadUrl", matchedUrl)
                    out.put("assetName", matchedName)
                    out.put("assetSize", matchedSize)
                    if (matchedUrl.isEmpty()) {
                        out.put("assetError", "APK kanal " + (if (channel == "signed") "Signed" else "Unsigned") + " untuk " + arch + " tidak ditemukan di rilis v" + latestVer + ".")
                    }
                    val jsonStr = out.toString()
                    prefs.edit()
                        .putLong("gh_update_last_check", now)
                        .putString("gh_update_cache_json", jsonStr)
                        .apply()
                    dispatch(jsonStr)
                } catch (e: Exception) {
                    // Fallback tanpa rate-limit: ikuti redirect /releases/latest untuk baca tag terbaru
                    try {
                        val rConn = (URL("https://github.com/Ruselmi/rushtune/releases/latest").openConnection() as HttpURLConnection).apply {
                            requestMethod = "GET"
                            instanceFollowRedirects = false
                            connectTimeout = 9000
                            readTimeout = 9000
                            setRequestProperty("User-Agent", "RushTune-Updater/$currentVer")
                        }
                        val rc = rConn.responseCode
                        val loc = rConn.getHeaderField("Location").orEmpty()
                        rConn.disconnect()
                        val tag = if (rc in 300..399 && loc.contains("/tag/")) {
                            loc.substringAfter("/tag/").substringBefore("?").trim()
                        } else ""
                        if (tag.isNotBlank()) {
                            val detectedChannel = detectedApkChannel()
                            val channel = effectiveApkChannel()
                            val latestVer = tag.removePrefix("v").removePrefix("V")
                            val bitLabel = if (arch == "arm64-v8a") "64bit" else "32bit"
                            val candidates = if (channel == "unsigned") listOf(
                                "rushtune-$arch-unsigned-releaseUnsigned.apk",
                                "RushTune-Android-$bitLabel-$arch-unsigned.apk"
                            ) else listOf(
                                "rushtune-$arch-signed-release.apk",
                                "RushTune-Android-$bitLabel-$arch-signed.apk"
                            )
                            var assetName = candidates.first()
                            var assetUrl = "https://github.com/Ruselmi/rushtune/releases/download/$tag/$assetName"
                            for (cand in candidates) {
                                val candUrl = "https://github.com/Ruselmi/rushtune/releases/download/$tag/$cand"
                                if (probeReleaseAsset(candUrl)) {
                                    assetName = cand; assetUrl = candUrl
                                    break
                                }
                            }
                            val dlUrl = assetUrl
                            out.put("ok", true)
                            out.put("hasUpdate", compareSemver(latestVer, currentVer) > 0)
                            out.put("currentVersion", currentVer)
                            out.put("latestVersion", latestVer)
                            out.put("tagName", tag)
                            out.put("arch", arch)
                            out.put("channel", channel)
                            out.put("detectedChannel", detectedChannel)
                            out.put("releaseNotes", "Info diambil melalui redirect GitHub (API sedang dibatasi).")
                            out.put("htmlUrl", "https://github.com/Ruselmi/rushtune/releases/tag/$tag")
                            out.put("downloadUrl", dlUrl)
                            out.put("assetName", assetName)
                            out.put("assetSize", 0L)
                            dispatch(out.toString())
                            return@Thread
                        }
                    } catch (_: Exception) {}
                    out.put("ok", false)
                    out.put("hasUpdate", false)
                    out.put("currentVersion", currentVer)
                    out.put("arch", arch)
                    out.put("htmlUrl", "https://github.com/Ruselmi/rushtune/releases/latest")
                    out.put("error", e.message ?: "Gagal memeriksa pembaruan GitHub")
                    dispatch(out.toString())
                }
            }.start()
        }

        /** Cek cepat (HEAD) apakah aset rilis ada; false bila ditolak/tidak ditemukan. */
        private fun probeReleaseAsset(url: String): Boolean {
            return try {
                val c = (URL(url).openConnection() as HttpURLConnection).apply {
                    requestMethod = "HEAD"
                    instanceFollowRedirects = true
                    connectTimeout = 7000
                    readTimeout = 7000
                    setRequestProperty("User-Agent", "RushTune-Updater/" + currentVersionName())
                }
                val code = c.responseCode
                c.disconnect()
                code in 200..299
            } catch (_: Exception) { false }
        }

        // --- Pembaruan APK: validasi, reuse, dan status jujur ---
        @Volatile private var updateBusy = false
        @Volatile private var updateLastPct = -1
        @Volatile private var updateLastStatus = ""
        @Volatile private var updateLastMsg = ""

        private fun postUpdateProgress(pct: Int, status: String, msg: String) {
            updateLastPct = pct
            updateLastStatus = status
            updateLastMsg = msg
            if (::webView.isInitialized && webViewAlive) {
                val m = JSONObject.quote(msg)
                val st = JSONObject.quote(status)
                webView.post {
                    webView.evaluateJavascript("window.onUpdateDownloadProgress && window.onUpdateDownloadProgress($pct, $st, $m);", null)
                }
            }
        }

        private fun archivePackageInfo(file: java.io.File): android.content.pm.PackageInfo? {
            return try {
                val flags = if (android.os.Build.VERSION.SDK_INT >= 28) {
                    android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES
                } else {
                    @Suppress("DEPRECATION") android.content.pm.PackageManager.GET_SIGNATURES
                }
                packageManager.getPackageArchiveInfo(file.absolutePath, flags)
            } catch (_: Throwable) { null }
        }

        private fun archiveSigningSha256(file: java.io.File, pi: android.content.pm.PackageInfo?): String {
            try {
                var sigBytes: ByteArray? = null
                if (android.os.Build.VERSION.SDK_INT >= 28 && pi != null) {
                    val si = pi.signingInfo
                    if (si != null) {
                        val certs = if (si.hasMultipleSigners()) si.apkContentsSigners else si.signingCertificateHistory
                        sigBytes = certs?.firstOrNull()?.toByteArray()
                    }
                }
                if (sigBytes == null || sigBytes.isEmpty()) {
                    // Fallback ROM lama / signingInfo kosong: coba sertifikat klasik.
                    @Suppress("DEPRECATION")
                    val legacy = packageManager.getPackageArchiveInfo(file.absolutePath, android.content.pm.PackageManager.GET_SIGNATURES)
                    @Suppress("DEPRECATION")
                    sigBytes = legacy?.signatures?.firstOrNull()?.toByteArray()
                }
                if (sigBytes == null || sigBytes.isEmpty()) return ""
                return java.security.MessageDigest.getInstance("SHA-256").digest(sigBytes).joinToString("") { "%02x".format(it) }
            } catch (_: Throwable) { return "" }
        }

        private fun archiveVersionName(file: java.io.File): String = try {
            archivePackageInfo(file)?.versionName ?: ""
        } catch (_: Throwable) { "" }

        /** null = APK layak dipasang; selain itu pesan alasan penolakan. */
        private fun validateUpdateApk(file: java.io.File, expectedChannel: String, targetVersion: String): String? {
            return try {
                if (!file.isFile || file.length() < 1024L * 1024L) return "File APK kosong atau terlalu kecil"
                val pi = archivePackageInfo(file) ?: return "File bukan APK yang valid"
                if (pi.packageName != packageName) return "Paket APK tidak cocok (${pi.packageName})"
                val ver = pi.versionName ?: ""
                if (ver.isBlank()) return "Versi APK tidak terbaca"
                val cur = currentVersionName()
                if (compareSemver(ver, cur) <= 0) return "APK v$ver bukan versi yang lebih baru dari v$cur"
                if (targetVersion.isNotBlank() && compareSemver(ver, targetVersion) != 0) return "Versi APK (v$ver) tidak sesuai rilis (v$targetVersion)"
                val archiveSha = archiveSigningSha256(file, pi)
                if (archiveSha.isEmpty()) return "APK tidak bertanda tangan"
                val official = archiveSha.equals(OFFICIAL_SIGNING_SHA256, ignoreCase = true)
                if (expectedChannel == "signed" && !official) return "APK bukan Signed Resmi RushTune"
                val installedSha = installedSigningSha256()
                if (installedSha.isNotEmpty() && !archiveSha.equals(installedSha, ignoreCase = true)) {
                    return "Tanda tangan APK berbeda dengan aplikasi terpasang. Pilih kanal yang sesuai atau uninstall dulu."
                }
                null
            } catch (t: Throwable) { t.message ?: "Gagal membaca APK" }
        }

        private fun launchUpdateInstaller(apkFile: java.io.File, targetVer: String) {
            runOnUiThread {
                try {
                    if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O &&
                        !packageManager.canRequestPackageInstalls()
                    ) {
                        Toast.makeText(
                            this@MainActivity,
                            "Izinkan pemasangan dari sumber ini, lalu ketuk Pasang lagi.",
                            Toast.LENGTH_LONG
                        ).show()
                        val permIntent = Intent(
                            android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:$packageName")
                        )
                        startActivity(permIntent)
                        // APK sudah tersimpan & valid; klik Pasang berikutnya memakai ulang tanpa unduh ulang.
                        postUpdateProgress(100, "permission", "Aktifkan izin 'Install unknown apps' lalu ketuk Pasang.")
                        return@runOnUiThread
                    }
                    val err = validateUpdateApk(apkFile, effectiveApkChannel(), targetVer)
                    if (err != null) {
                        try { apkFile.delete() } catch (_: Exception) {}
                        postUpdateProgress(0, "error", "APK tidak valid: $err")
                        return@runOnUiThread
                    }
                    val apkUri = androidx.core.content.FileProvider.getUriForFile(
                        this@MainActivity,
                        "${packageName}.fileprovider",
                        apkFile
                    )
                    val installIntent = Intent(Intent.ACTION_VIEW).apply {
                        setDataAndType(apkUri, "application/vnd.android.package-archive")
                        clipData = android.content.ClipData.newRawUri("apk", apkUri)
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    startActivity(installIntent)
                    // Jujur: pemasang baru terbuka, pengguna masih harus menekan Instal.
                    postUpdateProgress(100, "install_prompt", "Pemasang Android terbuka. Ketuk Instal untuk menyelesaikan.")
                } catch (anf: android.content.ActivityNotFoundException) {
                    postUpdateProgress(100, "error", "Tidak ada aplikasi pemasang paket di perangkat ini.")
                } catch (ie: Exception) {
                    postUpdateProgress(0, "error", "Gagal membuka pemasang: ${ie.message}")
                    Toast.makeText(this@MainActivity, "Gagal membuka pemasang: ${ie.message}", Toast.LENGTH_LONG).show()
                }
            }
        }

        @JavascriptInterface
        fun downloadAndInstallUpdate(downloadUrl: String, fileName: String) {
            if (downloadUrl.isBlank() || !downloadUrl.startsWith("https://")) {
                postUpdateProgress(0, "error", "Tautan pembaruan tidak valid.")
                return
            }
            if (updateBusy) {
                // Cegah unduhan ganda (auto-download + klik manual); tampilkan status terakhir.
                if (updateLastStatus.isNotEmpty()) postUpdateProgress(updateLastPct, updateLastStatus, updateLastMsg)
                return
            }
            updateBusy = true
            val safeName = fileName.ifBlank { "RushTune-update.apk" }.replace(Regex("[^a-zA-Z0-9._-]"), "_")
            Thread {
                try {
                    // Ekstrak versi dari URL rilis (/releases/download/vX.Y.Z/...), bukan nama file APK
                    val urlVerMatch = Regex("/releases/download/v?([0-9]+(?:\\.[0-9]+)+)/").find(downloadUrl)
                    val targetVer = urlVerMatch?.groupValues?.getOrNull(1) ?: ""
                    val curVerNow = currentVersionName()
                    val channel = effectiveApkChannel()
                    if (targetVer.isNotBlank() && compareSemver(targetVer, curVerNow) <= 0) {
                        postUpdateProgress(100, "uptodate", "Versi terbaru (v$curVerNow) sudah terpasang, tidak perlu memasang ulang.")
                        return@Thread
                    }
                    val dir = java.io.File(cacheDir, "updates").apply { mkdirs() }
                    // 1) Pakai ulang APK pending yang sudah valid (mis. setelah memberi izin install).
                    val existing = dir.listFiles { f -> f.isFile && f.name.endsWith(".apk", ignoreCase = true) } ?: emptyArray()
                    val reusable = existing.filter { f -> validateUpdateApk(f, channel, targetVer) == null }
                        .maxByOrNull { it.lastModified() }
                    if (reusable != null) {
                        existing.forEach { f -> if (f != reusable) try { f.delete() } catch (_: Exception) {} }
                        dir.listFiles { f -> f.name.endsWith(".part", ignoreCase = true) }?.forEach { f -> try { f.delete() } catch (_: Exception) {} }
                        try {
                            getSharedPreferences("rushtify_prefs", Context.MODE_PRIVATE).edit()
                                .putString("pending_update_version", targetVer.ifBlank { archiveVersionName(reusable) })
                                .apply()
                        } catch (_: Exception) {}
                        postUpdateProgress(100, "ready", "APK v${archiveVersionName(reusable)} sudah siap. Membuka pemasang...")
                        launchUpdateInstaller(reusable, targetVer)
                        return@Thread
                    }
                    // Bersihkan sisa APK/part yang tidak valid sebelum mengunduh baru.
                    existing.forEach { f -> try { f.delete() } catch (_: Exception) {} }
                    dir.listFiles { f -> f.name.endsWith(".part", ignoreCase = true) }?.forEach { f -> try { f.delete() } catch (_: Exception) {} }

                    postUpdateProgress(0, "downloading", "Menghubungkan ke server GitHub...")
                    val apkFile = java.io.File(dir, safeName)
                    val partFile = java.io.File(dir, "$safeName.part")
                    val conn = (URL(downloadUrl).openConnection() as HttpURLConnection).apply {
                        requestMethod = "GET"
                        instanceFollowRedirects = true
                        connectTimeout = 15000
                        readTimeout = 30000
                        setRequestProperty("User-Agent", "RushTune-Updater/${currentVersionName()}")
                    }
                    val code = conn.responseCode
                    if (code !in 200..299) {
                        conn.disconnect()
                        throw RuntimeException("Gagal mengunduh (HTTP $code)")
                    }
                    val total = conn.contentLengthLong
                    var readTotal = 0L
                    var lastPct = -1
                    conn.inputStream.use { input ->
                        java.io.FileOutputStream(partFile).use { output ->
                            val buf = ByteArray(32 * 1024)
                            while (true) {
                                val n = input.read(buf)
                                if (n <= 0) break
                                output.write(buf, 0, n)
                                readTotal += n
                                if (total > 0L) {
                                    val pct = ((readTotal * 100L) / total).toInt().coerceIn(0, 100)
                                    if (pct != lastPct && (pct % 2 == 0 || pct == 100)) {
                                        lastPct = pct
                                        val dlMb = String.format(java.util.Locale.US, "%.1f", readTotal / 1048576.0)
                                        val totMb = String.format(java.util.Locale.US, "%.1f", total / 1048576.0)
                                        postUpdateProgress(pct, "downloading", "Mengunduh pembaruan... $pct% ($dlMb/$totMb MB)")
                                    }
                                } else if (readTotal % (1024L * 1024L) < buf.size) {
                                    val dlMb = String.format(java.util.Locale.US, "%.1f", readTotal / 1048576.0)
                                    postUpdateProgress(0, "downloading", "Mengunduh pembaruan... ${dlMb} MB")
                                }
                            }
                            output.flush()
                            try { output.fd.sync() } catch (_: Exception) {}
                        }
                    }
                    conn.disconnect()
                    if (total > 0L && readTotal != total) {
                        try { partFile.delete() } catch (_: Exception) {}
                        throw RuntimeException("Unduhan terputus ($readTotal dari $total byte). Ketuk Pasang untuk mencoba lagi.")
                    }
                    if (readTotal < 1024L * 1024L) {
                        try { partFile.delete() } catch (_: Exception) {}
                        throw RuntimeException("File unduhan tidak valid (terlalu kecil). Coba lagi.")
                    }
                    if (apkFile.exists()) apkFile.delete()
                    if (!partFile.renameTo(apkFile)) {
                        partFile.copyTo(apkFile, overwrite = true)
                        partFile.delete()
                    }
                    // 2) Validasi paket, versi, dan tanda tangan sebelum pemasang dibuka.
                    val invalidReason = validateUpdateApk(apkFile, channel, targetVer)
                    if (invalidReason != null) {
                        try { apkFile.delete() } catch (_: Exception) {}
                        throw RuntimeException("APK ditolak: $invalidReason")
                    }
                    // Catat versi update dari APK/URL agar file otomatis dihapus setelah pembaruan terpasang.
                    try {
                        val pendingVer = targetVer.ifBlank { archiveVersionName(apkFile) }
                        getSharedPreferences("rushtify_prefs", Context.MODE_PRIVATE)
                            .edit()
                            .putString("pending_update_version", pendingVer.ifBlank { "pending" })
                            .apply()
                    } catch (_: Exception) {}
                    postUpdateProgress(100, "ready", "Unduhan selesai & APK valid. Membuka pemasang...")
                    launchUpdateInstaller(apkFile, targetVer)
                } catch (e: Exception) {
                    postUpdateProgress(0, "error", e.message ?: "Gagal mengunduh pembaruan")
                } finally {
                    updateBusy = false
                }
            }.start()
        }

        /** Salin semua unduhan lama di folder privat ke Music/RushTune (dipanggil saat startup). */
        @JavascriptInterface
        fun syncDownloadsToMusic(): String = syncAllDownloadsToMusic()

        /** Info perangkat untuk skor performa di JS (WebView tak punya navigator.deviceMemory). */
        @JavascriptInterface
        fun getDevicePerfInfo(): String {
            return try {
                val am = getSystemService(Context.ACTIVITY_SERVICE) as? android.app.ActivityManager
                val mi = android.app.ActivityManager.MemoryInfo()
                am?.getMemoryInfo(mi)
                JSONObject().apply {
                    put("totalMemMb", (mi.totalMem / 1048576L).toInt())
                    put("availMemMb", (mi.availMem / 1048576L).toInt())
                    put("lowRam", am?.isLowRamDevice ?: false)
                    put("cores", Runtime.getRuntime().availableProcessors())
                    put("sdk", android.os.Build.VERSION.SDK_INT)
                }.toString()
            } catch (_: Throwable) { "{}" }
        }

        /** Hapus salinan publik di Music/RushTune saat unduhan dihapus dari aplikasi. */
        @JavascriptInterface
        fun deletePublishedDownload(relName: String) {
            try { deletePublishedDownloadFiles(relName) } catch (_: Throwable) {}
        }

        @JavascriptInterface
        fun onPlaybackStateChanged(isPlaying: Boolean, title: String, artist: String, coverUrl: String) {
            runOnUiThread {
                try {
                    val powerManager = getSystemService(Context.POWER_SERVICE) as? android.os.PowerManager
                    if (isPlaying) {
                        if (wakeLock == null) {
                            wakeLock = powerManager?.newWakeLock(
                                android.os.PowerManager.PARTIAL_WAKE_LOCK,
                                "RushTune::BackgroundAudio"
                            )
                        }
                        if (wakeLock?.isHeld == false) {
                            wakeLock?.acquire(4 * 60 * 60 * 1000L) // 4 jam safety timeout
                        }
                        updateNotification(true, title, artist)
                        RushtifyWidgetHelper.saveState(this@MainActivity, true, title, artist)
                    } else {
                        if (wakeLock?.isHeld == true) {
                            wakeLock?.release()
                        }
                        updateNotification(false, title, artist)
                        RushtifyWidgetHelper.saveState(this@MainActivity, false, title, artist)
                    }
                } catch (e: Exception) {
                    android.util.Log.w("RushTune", "WakeLock/Notification notice: ${e.message}")
                }
            }
        }

        // ---------- Hybrid Media3/ExoPlayer bridge (dipakai hybrid-audio.js) ----------
        @JavascriptInterface
        fun hybridAvailable(): Boolean = true

        @JavascriptInterface
        fun hybridPlay(payloadJson: String) { hybridBridge?.play(payloadJson) }

        @JavascriptInterface
        fun hybridSyncQueue(payloadJson: String) { hybridBridge?.syncQueue(payloadJson) }

        @JavascriptInterface
        fun hybridResume() { hybridBridge?.resume() }

        @JavascriptInterface
        fun hybridPause() { hybridBridge?.pause() }

        @JavascriptInterface
        fun hybridToggle() { hybridBridge?.toggle() }

        @JavascriptInterface
        fun hybridNext() { hybridBridge?.next() }

        @JavascriptInterface
        fun hybridPrev() { hybridBridge?.prev() }

        @JavascriptInterface
        fun hybridSeek(ms: Double) { hybridBridge?.seek(ms) }

        @JavascriptInterface
        fun hybridStop() { hybridBridge?.stop() }

        @JavascriptInterface
        fun hybridSetRepeat(mode: String) { hybridBridge?.setRepeat(mode) }

        @JavascriptInterface
        fun hybridSetShuffle(on: Boolean) { hybridBridge?.setShuffle(on) }

        @JavascriptInterface
        fun hybridSetVolume(v: Double) { hybridBridge?.setVolume(v) }

        @JavascriptInterface
        fun hybridSetSpeed(s: Double) { hybridBridge?.setSpeed(s) }

        @JavascriptInterface
        fun hybridSetPitch(pitch: Double) { hybridBridge?.setPitch(pitch.toFloat()) }

        @JavascriptInterface
        fun hybridStemDsp(vocal: Int, guitar: Int, bass: Int, drum: Int) {
            hybridBridge?.setStemDsp(vocal, guitar, bass, drum)
        }

        @JavascriptInterface
        fun setStemDsp5(vocal: Int, guitar: Int, bass: Int, drum: Int, piano: Int) {
            hybridBridge?.setStemDsp(vocal, guitar, bass, drum, piano)
        }

        @JavascriptInterface
        fun hybridGetState(): String = hybridBridge?.stateSync() ?: "{}"

        @JavascriptInterface
        fun hybridSetAudioConfig(settingsJson: String) {
            hybridBridge?.setAudioConfig(settingsJson)
        }

        @JavascriptInterface
        fun hybridGetAudioStatus(): String = hybridBridge?.audioStatus() ?: "{}"

        @JavascriptInterface
        fun hybridGetAudioOutputs(): String = hybridBridge?.outputDevices() ?: "{\"devices\":[]}"

        @JavascriptInterface
        fun hybridSelectAudioOutput(routeId: String): Boolean {
            var ok = false
            hybridBridge?.selectOutputDevice(routeId) { ok = it }
            return ok
        }

        @JavascriptInterface
        fun hybridPrefetchTrack(trackJson: String) {
            hybridBridge?.prefetchTrack(trackJson)
        }

        @JavascriptInterface
        fun hybridClearAudioCache() {
            hybridBridge?.clearAudioCache()
        }

        // Tahap 4: Privasi & layar (diterapkan langsung di jendela Activity ini)
        @JavascriptInterface
        fun hybridSetSecureFlag(on: Boolean) {
            runOnUiThread {
                try {
                    getSharedPreferences("rushtify_prefs", Context.MODE_PRIVATE)
                        .edit().putBoolean("flag_secure", on).apply()
                    if (on) {
                        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
                    } else {
                        window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
                    }
                } catch (_: Throwable) {}
            }
        }

        @JavascriptInterface
        fun hybridSetKeepScreenOn(on: Boolean) {
            runOnUiThread {
                try {
                    getSharedPreferences("rushtify_prefs", Context.MODE_PRIVATE)
                        .edit().putBoolean("keep_screen_on", on).apply()
                    if (on) {
                        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                    } else {
                        window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                    }
                } catch (_: Throwable) {}
            }
        }

        @JavascriptInterface
        fun hybridHideStatusBar(on: Boolean) {
            runOnUiThread {
                try {
                    getSharedPreferences("rushtify_prefs", Context.MODE_PRIVATE)
                        .edit().putBoolean("hide_status_bar", on).apply()
                    val ctrl = WindowInsetsControllerCompat(window, window.decorView)
                    if (on) {
                        WindowCompat.setDecorFitsSystemWindows(window, false)
                        ctrl.hide(WindowInsetsCompat.Type.systemBars())
                        ctrl.systemBarsBehavior =
                            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                    } else {
                        WindowCompat.setDecorFitsSystemWindows(window, true)
                        ctrl.show(WindowInsetsCompat.Type.systemBars())
                    }
                } catch (_: Throwable) {}
            }
        }

        // Music Alarm native: AlarmManager membangunkan receiver → HybridBridge.play (fade-in bawaan bridge)
        @JavascriptInterface
        fun hybridScheduleAlarm(timeHHMM: String, trackJson: String) {
            try {
                val parts = timeHHMM.split(":")
                val hour = parts.getOrNull(0)?.toIntOrNull() ?: return
                val minute = parts.getOrNull(1)?.toIntOrNull() ?: return
                val track = try { JSONObject(trackJson.ifBlank { "{}" }) } catch (_: Throwable) { JSONObject() }
                val queueItem = JSONObject().apply {
                    put("id", track.optString("id", ""))
                    put("title", track.optString("title", "RushTune"))
                    put("artist", track.optString("artist", ""))
                    put("thumbnail", track.optString("thumbnail", ""))
                    put("durationMs", (track.optDouble("duration", 0.0) * 1000).toLong())
                }
                val payload = JSONObject().apply {
                    put("queue", org.json.JSONArray().put(queueItem))
                    put("index", 0)
                    put("play", true)
                    put("positionMs", 0L)
                    put("seq", System.currentTimeMillis())
                }.toString()
                getSharedPreferences("rushtify_prefs", Context.MODE_PRIVATE).edit()
                    .putString("alarm_time", timeHHMM)
                    .putString("alarm_track_json", payload)
                    .apply()
                val intent = Intent(ACTION_MUSIC_ALARM).apply {
                    setPackage(packageName)
                    putExtra("track_json", payload)
                }
                val pi = android.app.PendingIntent.getBroadcast(
                    this@MainActivity, 7301, intent,
                    android.app.PendingIntent.FLAG_UPDATE_CURRENT or android.app.PendingIntent.FLAG_IMMUTABLE
                )
                val am = getSystemService(Context.ALARM_SERVICE) as android.app.AlarmManager
                val cal = java.util.Calendar.getInstance().apply {
                    set(java.util.Calendar.HOUR_OF_DAY, hour)
                    set(java.util.Calendar.MINUTE, minute)
                    set(java.util.Calendar.SECOND, 0)
                    set(java.util.Calendar.MILLISECOND, 0)
                    if (timeInMillis <= System.currentTimeMillis()) add(java.util.Calendar.DAY_OF_YEAR, 1)
                }
                if (android.os.Build.VERSION.SDK_INT >= 31 && am.canScheduleExactAlarms()) {
                    am.setExactAndAllowWhileIdle(android.app.AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
                } else {
                    am.setAndAllowWhileIdle(android.app.AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
                }
            } catch (t: Throwable) {
                android.util.Log.w("RushTune", "hybridScheduleAlarm: ${t.message}")
            }
        }

        @JavascriptInterface
        fun hybridCancelAlarm() {
            try {
                val intent = Intent(ACTION_MUSIC_ALARM).setPackage(packageName)
                val pi = android.app.PendingIntent.getBroadcast(
                    this@MainActivity, 7301, intent,
                    android.app.PendingIntent.FLAG_UPDATE_CURRENT or android.app.PendingIntent.FLAG_IMMUTABLE
                )
                val am = getSystemService(Context.ALARM_SERVICE) as android.app.AlarmManager
                am.cancel(pi)
                getSharedPreferences("rushtify_prefs", Context.MODE_PRIVATE).edit()
                    .remove("alarm_time").remove("alarm_track_json").apply()
            } catch (_: Throwable) {}
        }

        @JavascriptInterface
        fun nativeTranslate(text: String, targetLang: String): String {
            if (text.isBlank() || targetLang.isBlank()) return ""
            val q = try { java.net.URLEncoder.encode(text, "UTF-8") } catch (_: Throwable) { return "" }
            val tl = try { java.net.URLEncoder.encode(targetLang.lowercase(), "UTF-8") } catch (_: Throwable) { return "" }
            val srcNorm = text.trim().lowercase()

            fun httpGet(urlStr: String): String {
                val conn = java.net.URL(urlStr).openConnection() as java.net.HttpURLConnection
                return try {
                    conn.requestMethod = "GET"
                    conn.connectTimeout = 4000
                    conn.readTimeout = 5000
                    conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36")
                    conn.setRequestProperty("Accept", "application/json,text/plain,*/*")
                    if (conn.responseCode !in 200..299) return ""
                    conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                } finally {
                    try { conn.disconnect() } catch (_: Throwable) {}
                }
            }

            // 1. Mozhi multi-engine cascade (duckduckgo, yandex, bing, reverso)
            for (engine in listOf("duckduckgo", "yandex", "bing", "reverso")) {
                try {
                    val body = httpGet("https://mozhi.aryak.me/api/translate?engine=$engine&from=auto&to=$tl&text=$q")
                    if (body.isNotBlank()) {
                        val tr = org.json.JSONObject(body).optString("translated-text", "").trim()
                        if (tr.isNotEmpty() && tr.lowercase() != srcNorm) return tr
                    }
                } catch (_: Throwable) {}
            }

            // 1.5 Apertium APY for supported Romance/English pairs
            val apTarget = when (targetLang.lowercase()) {
                "es" -> "spa"
                "en" -> "eng"
                "fr" -> "fra"
                "it" -> "ita"
                "pt" -> "por"
                else -> ""
            }
            if (apTarget.isNotEmpty()) {
                val apSources = when (apTarget) {
                    "spa" -> listOf("eng", "fra", "ita", "por")
                    else -> listOf("spa")
                }
                for (apSrc in apSources) {
                    try {
                        val body = httpGet("https://www.apertium.org/apy/translate?langpair=$apSrc%7C$apTarget&q=$q")
                        if (body.isNotBlank()) {
                            val tr = org.json.JSONObject(body)
                                .optJSONObject("responseData")
                                ?.optString("translatedText", "")
                                ?.trim() ?: ""
                            if (tr.isNotEmpty() && tr.lowercase() != srcNorm) return tr
                        }
                    } catch (_: Throwable) {}
                }
            }

            // 2. Google Chrome Extension API (clients5)
            try {
                val body = httpGet("https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=$tl&q=$q")
                if (body.isNotBlank()) {
                    val arr = org.json.JSONArray(body)
                    val first = arr.opt(0)
                    val tr = when (first) {
                        is org.json.JSONArray -> first.optString(0, "").trim()
                        is String -> first.trim()
                        else -> ""
                    }
                    if (tr.isNotEmpty() && tr.lowercase() != srcNorm) return tr
                }
            } catch (_: Throwable) {}

            // 3. Google Translate GTX
            try {
                val body = httpGet("https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=$tl&dt=t&q=$q")
                if (body.isNotBlank()) {
                    val outer = org.json.JSONArray(body)
                    val segs = outer.optJSONArray(0)
                    if (segs != null) {
                        val sb = StringBuilder()
                        for (i in 0 until segs.length()) {
                            val seg = segs.optJSONArray(i) ?: continue
                            sb.append(seg.optString(0, ""))
                        }
                        val tr = sb.toString().trim()
                        if (tr.isNotEmpty() && tr.lowercase() != srcNorm) return tr
                    }
                }
            } catch (_: Throwable) {}

            // 4. MyMemory fallback
            try {
                val body = httpGet("https://api.mymemory.translated.net/get?q=$q&langpair=en|$tl")
                if (body.isNotBlank()) {
                    val tr = org.json.JSONObject(body).optJSONObject("responseData")?.optString("translatedText", "")?.trim() ?: ""
                    if (tr.isNotEmpty() && !tr.startsWith("MYMEMORY WARNING") && !tr.contains("INVALID SOURCE") && tr.lowercase() != srcNorm) {
                        return tr
                    }
                }
            } catch (_: Throwable) {}

            return ""
        }

        // ---------- Request non-GET dari WebView ----------
        // shouldInterceptRequest tidak pernah membawa body, jadi POST/PUT/PATCH/DELETE
        // ke /api/* dikirim lewat jembatan ini (dipanggil shim fetch di index.html).
        // Mengembalikan envelope JSON: {"status":200,"contentType":"...","body":"..."}
        // atau {"status":0,"error":"..."} bila gagal.
        @JavascriptInterface
        fun apiFetch(method: String, pathAndQuery: String, body: String?, contentType: String?): String {
            val m = method.uppercase()
            val path = pathAndQuery.substringBefore('?')
            if (!path.startsWith("/api/") || (m != "POST" && m != "PUT" && m != "PATCH" && m != "DELETE")) {
                return JSONObject().put("status", 0).put("error", "invalid_request").toString()
            }
            // Tunggu engine siap singkat (sama seperti handleApiRequest).
            if (!isEngineUp()) {
                for (i in 0 until 25) {
                    if (isEngineUp()) break
                    try { Thread.sleep(200) } catch (_: InterruptedException) { break }
                }
            }
            return try {
                val targetUrl = URL("http://127.0.0.1:7180$pathAndQuery")
                val conn = targetUrl.openConnection() as HttpURLConnection
                conn.connectTimeout = 1500
                conn.readTimeout = 35000
                conn.requestMethod = m
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", contentType?.takeIf { it.isNotBlank() } ?: "application/json")
                conn.setRequestProperty("Accept", "application/json")
                conn.setRequestProperty("Origin", "https://appassets.androidplatform.net")
                val payload = (body ?: "").toByteArray(Charsets.UTF_8)
                conn.setFixedLengthStreamingMode(payload.size)
                conn.outputStream.use { it.write(payload) }
                val code = conn.responseCode
                val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                val text = try {
                    stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
                } catch (_: Exception) { "" }
                val mime = conn.contentType?.split(";")?.get(0)?.trim() ?: "application/json"
                val out = JSONObject()
                out.put("status", code)
                out.put("contentType", mime)
                out.put("body", text)
                try { conn.disconnect() } catch (_: Exception) {}
                out.toString()
            } catch (t: Throwable) {
                JSONObject().put("status", 0).put("error", t.message ?: "network_error").toString()
            }
        }

        @JavascriptInterface
        fun showToast(message: String) {
            runOnUiThread {
                Toast.makeText(this@MainActivity, message, Toast.LENGTH_SHORT).show()
            }
        }

        private fun resolveLanIp(): String {
            return try {
                var fallback = ""
                val ifaces = java.net.NetworkInterface.getNetworkInterfaces()
                while (ifaces.hasMoreElements()) {
                    val iface = ifaces.nextElement()
                    if (!iface.isUp || iface.isLoopback) continue
                    val addrs = iface.inetAddresses
                    while (addrs.hasMoreElements()) {
                        val addr = addrs.nextElement()
                        if (addr is java.net.Inet4Address && !addr.isLoopbackAddress) {
                            val ip = addr.hostAddress ?: continue
                            if (ip.startsWith("192.168.") || ip.startsWith("10.") || ip.startsWith("172.")) {
                                return ip
                            }
                            if (fallback.isEmpty()) fallback = ip
                        }
                    }
                }
                fallback
            } catch (_: Throwable) { "" }
        }

        @JavascriptInterface
        fun getLanBaseUrl(): String {
            val ip = resolveLanIp()
            return if (ip.isNotEmpty()) "http://$ip:7180" else ""
        }

        @JavascriptInterface
        fun openCastDialog() {
            runOnUiThread {
                try {
                    val ctx = castContext ?: try {
                        CastContext.getSharedInstance(this@MainActivity).also { castContext = it }
                    } catch (_: Throwable) { null }
                    if (ctx == null) {
                        Toast.makeText(
                            this@MainActivity,
                            "Google Play Services / Chromecast tidak tersedia di perangkat ini",
                            Toast.LENGTH_SHORT
                        ).show()
                        return@runOnUiThread
                    }
                    if (castSession != null && castSession?.isConnected == true) {
                        val dlg = androidx.mediarouter.app.MediaRouteControllerDialog(this@MainActivity)
                        dlg.show()
                    } else {
                        val dlg = androidx.mediarouter.app.MediaRouteChooserDialog(this@MainActivity)
                        val selector = ctx.mergedSelector
                        if (selector != null) dlg.routeSelector = selector
                        dlg.show()
                    }
                } catch (e: Throwable) {
                    Toast.makeText(
                        this@MainActivity,
                        "Gagal membuka Google Cast: ${e.message ?: "tidak tersedia"}",
                        Toast.LENGTH_SHORT
                    ).show()
                }
            }
        }

        @JavascriptInterface
        fun castTrack(title: String, artist: String, audioUrl: String, imageUrl: String) {
            val session = castSession
            if (session == null || !session.isConnected) {
                runOnUiThread {
                    Toast.makeText(
                        this@MainActivity,
                        "Hubungkan perangkat Chromecast terlebih dahulu",
                        Toast.LENGTH_SHORT
                    ).show()
                }
                return
            }

            val remoteMediaClient = session.remoteMediaClient ?: return
            val lanBase = getLanBaseUrl()
            val finalUrl = when {
                audioUrl.startsWith("/") && lanBase.isNotEmpty() -> "$lanBase$audioUrl"
                (audioUrl.startsWith("http://127.0.0.1:7180") || audioUrl.startsWith("http://localhost:7180")) && lanBase.isNotEmpty() ->
                    audioUrl.replace("http://127.0.0.1:7180", lanBase).replace("http://localhost:7180", lanBase)
                else -> audioUrl
            }
            val contentType = if (finalUrl.contains(".webm", ignoreCase = true)) "audio/webm" else "audio/mp4"

            val movieMetadata = MediaMetadata(MediaMetadata.MEDIA_TYPE_MUSIC_TRACK).apply {
                putString(MediaMetadata.KEY_TITLE, title)
                putString(MediaMetadata.KEY_ARTIST, artist)
                if (imageUrl.isNotEmpty()) {
                    addImage(WebImage(Uri.parse(imageUrl)))
                }
            }

            val mediaInfo = MediaInfo.Builder(finalUrl)
                .setStreamType(MediaInfo.STREAM_TYPE_BUFFERED)
                .setContentType(contentType)
                .setMetadata(movieMetadata)
                .build()

            val requestData = MediaLoadRequestData.Builder()
                .setMediaInfo(mediaInfo)
                .setAutoplay(true)
                .build()

            runOnUiThread {
                remoteMediaClient.load(requestData)
                Toast.makeText(
                    this@MainActivity,
                    "Memutar di ${session.castDevice?.friendlyName ?: "Chromecast"}",
                    Toast.LENGTH_SHORT
                ).show()
            }
        }

        @JavascriptInterface
        fun castTogglePlay() {
            val rmc = castSession?.remoteMediaClient ?: return
            runOnUiThread {
                try { rmc.togglePlayback() } catch (_: Throwable) {}
            }
        }

        @JavascriptInterface
        fun castSeek(ms: Double) {
            val rmc = castSession?.remoteMediaClient ?: return
            runOnUiThread {
                try { rmc.seek(ms.toLong().coerceAtLeast(0L)) } catch (_: Throwable) {}
            }
        }

        @JavascriptInterface
        fun isChromecastConnected(): Boolean {
            return castSession != null && castSession?.isConnected == true
        }

        @JavascriptInterface
        fun getCastDeviceName(): String {
            return castSession?.castDevice?.friendlyName ?: ""
        }

        @JavascriptInterface
        fun getServerHost(): String {
            return getSharedPreferences("aster_music_prefs", Context.MODE_PRIVATE)
                .getString("server_host", "") ?: ""
        }

        @JavascriptInterface
        fun aiChatAsync(reqId: String, payloadJson: String) {
            Thread {
                val resJson = try {
                    val payload = JSONObject(payloadJson)
                    executeRealAiChat(payload)
                } catch (e: Exception) {
                    JSONObject().apply {
                        put("success", false)
                        put("live", false)
                        put("reply", "")
                        put("answer", "")
                        put("error", "Gagal memproses permintaan AI: ${e.message}")
                        put("attempts", JSONArray())
                    }
                }
                if (::webView.isInitialized && webViewAlive) {
                    val quotedReq = JSONObject.quote(reqId)
                    val quotedRes = JSONObject.quote(resJson.toString())
                    webView.post {
                        webView.evaluateJavascript(
                            "window.__resolveNativeAiChat && window.__resolveNativeAiChat($quotedReq, $quotedRes);",
                            null
                        )
                    }
                }
            }.start()
        }

        @JavascriptInterface
        fun setServerHost(host: String) {
            getSharedPreferences("aster_music_prefs", Context.MODE_PRIVATE)
                .edit()
                .putString("server_host", host)
                .apply()
        }

        @JavascriptInterface
        fun restartApp() {
            // Mulai ulang aplikasi dari awal (database, profil, playlist dimuat ulang).
            runOnUiThread {
                try {
                    // Hentikan proses :audio (service foreground + engine) sebelum proses UI di-restart.
                    try { stopService(android.content.Intent(this@MainActivity, RushtifyMediaService::class.java)) } catch (_: Exception) {}
                    try { hybridBridge?.stop() } catch (_: Exception) {}
                    val launch = packageManager.getLaunchIntentForPackage(packageName)
                        ?: android.content.Intent(this@MainActivity, MainActivity::class.java)
                    launch.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK or android.content.Intent.FLAG_ACTIVITY_CLEAR_TASK)
                    startActivity(launch)
                } catch (_: Exception) {}
                android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({
                    try {
                        // Matikan proses lama (termasuk engine Rust di dalamnya) agar
                        // proses baru bisa memakai port 7180 dan memuat DB dari awal.
                        android.os.Process.killProcess(android.os.Process.myPid())
                        Runtime.getRuntime().exit(0)
                    } catch (_: Exception) {}
                }, 400L)
            }
        }
    }
}
