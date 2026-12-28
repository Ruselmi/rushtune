package com.aster.music

import android.Manifest
import android.content.ComponentCallbacks2
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.compose.setContent
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.runtime.mutableStateOf
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import coil.Coil
import coil.ImageLoader
import coil.disk.DiskCache
import coil.memory.MemoryCache
import com.aster.music.ui.PlaybackHolder
import com.aster.music.ui.LyricSettings
import com.aster.music.ui.RushMotion
import com.aster.music.ui.RushThemeState
import com.aster.music.ui.RushtifyNativeApp
import com.aster.music.ui.RushtifyTheme

/**
 * Launcher utama RushTune: UI Jetpack Compose native + ExoPlayer (proses :audio).
 * Layar lanjutan (Studio, Room Party, Video/MV, Cast, dll.) tetap tersedia lewat
 * tombol "UI Lengkap" yang membuka MainActivity (WebView).
 */
class ComposeActivity : AppCompatActivity() {

    companion object {
        @Volatile
        private var coilConfigured = false
    }

    private var holder: PlaybackHolder? = null
    private val pendingAction = mutableStateOf<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (!coilConfigured) {
            synchronized(Companion) {
                if (!coilConfigured) {
                    val loader = ImageLoader.Builder(applicationContext)
                        .memoryCache {
                            MemoryCache.Builder(applicationContext)
                                .maxSizePercent(0.06)
                                .build()
                        }
                        .diskCache {
                            DiskCache.Builder()
                                .directory(cacheDir.resolve("img_cache"))
                                .maxSizeBytes(40L * 1024L * 1024L)
                                .build()
                        }
                        .allowRgb565(true)
                        .respectCacheHeaders(false)
                        .build()
                    Coil.setImageLoader(loader)
                    coilConfigured = true
                }
            }
        }
        RushThemeState.init(applicationContext)
        LyricSettings.init(applicationContext)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        pendingAction.value = intent?.getStringExtra("rushtify_action")

        val h = PlaybackHolder(this)
        holder = h
        requestNotificationPermission()

        setContent {
            RushtifyTheme {
                RushtifyNativeApp(
                    holder = h,
                    action = pendingAction.value,
                    onActionConsumed = { pendingAction.value = null },
                    onOpenWebUi = { openWebUi() },
                    onOpenYtLogin = { openYtLogin() }
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val a = intent.getStringExtra("rushtify_action")
        if (a != null) pendingAction.value = a
    }

    override fun onStart() {
        super.onStart()
        holder?.setForeground(true)
    }

    override fun onStop() {
        holder?.setForeground(false)
        try { Coil.imageLoader(this).memoryCache?.clear() } catch (_: Throwable) {}
        super.onStop()
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (level >= ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN) {
            try { Coil.imageLoader(this).memoryCache?.clear() } catch (_: Throwable) {}
        }
    }

    override fun onResume() {
        super.onResume()
        // Hormati setelan sistem "Hapus animasi" (reduced motion).
        RushMotion.reduced = try {
            Settings.Global.getFloat(contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
        } catch (_: Throwable) {
            false
        }
        // Segarkan favorit dari SQLite setiap kali layar aktif kembali (mis.
        // setelah menambah/menghapus favorit di UI Lengkap/WebView).
        holder?.refreshFavorites()
    }

    override fun onDestroy() {
        holder?.release()
        holder = null
        super.onDestroy()
    }

    private fun openWebUi() {
        try {
            val i = Intent(this, MainActivity::class.java).apply {
                putExtra("force_web_ui", true)
                addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
            }
            startActivity(i)
        } catch (_: Throwable) {
        }
    }

    private fun openYtLogin() {
        try {
            startActivity(Intent(this, YtMusicLoginActivity::class.java))
        } catch (_: Throwable) {
        }
    }

    private fun requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33) {
            val granted = ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) ==
                PackageManager.PERMISSION_GRANTED
            if (!granted) {
                try {
                    ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 71)
                } catch (_: Throwable) {
                }
            }
        }
    }
}
