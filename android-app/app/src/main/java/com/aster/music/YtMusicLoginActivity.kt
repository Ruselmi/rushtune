package com.aster.music

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity

/**
 * In-app WebView OAuth login for YouTube Music (Metrolist-style).
 * Otomatis mengambil cookie SAPISID & sesi begitu login di music.youtube.com selesai,
 * lalu menutup popup sendiri tanpa perlu menekan tombol apa pun.
 */
class YtMusicLoginActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var completed = false
    private var finishing = false
    private val handler = Handler(Looper.getMainLooper())

    // Cek cookie secara berkala: redirect login Google kadang selesai tanpa
    // memicu onPageFinished di music.youtube.com (mis. redirect di dalam SPA),
    // jadi polling inilah yang memastikan popup selalu tertutup otomatis.
    private val cookiePoll = object : Runnable {
        override fun run() {
            if (completed || finishing || isFinishing || isDestroyed) return
            val cur = try { webView.url.orEmpty() } catch (_: Exception) { "" }
            // Hanya auto-capture setelah redirect keluar dari accounts.google.com ke music.youtube.com
            if (cur.contains("music.youtube.com") && !cur.contains("accounts.google.com")) {
                tryCaptureCookies(forceWarn = false)
            }
            if (!completed && !finishing) {
                handler.postDelayed(this, 900L)
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#0F1115"))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        val topBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.parseColor("#161920"))
            setPadding(24, 20, 24, 20)
        }

        val btnClose = Button(this).apply {
            text = "Tutup"
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.parseColor("#2A2F3A"))
            setOnClickListener {
                handler.removeCallbacks(cookiePoll)
                setResult(Activity.RESULT_CANCELED)
                finish()
            }
        }

        val titleView = TextView(this).apply {
            text = "Login YouTube Music"
            setTextColor(Color.WHITE)
            textSize = 16f
            setPadding(28, 0, 28, 0)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }

        val btnReload = Button(this).apply {
            text = "Muat Ulang"
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.parseColor("#2A2F3A"))
            setOnClickListener {
                if (::webView.isInitialized) webView.reload()
            }
        }

        val btnCapture = Button(this).apply {
            text = "Ambil Sesi"
            setTextColor(Color.BLACK)
            setBackgroundColor(Color.parseColor("#55F293"))
            setOnClickListener { tryCaptureCookies(forceWarn = true) }
        }

        topBar.addView(btnClose)
        topBar.addView(titleView)
        topBar.addView(btnReload)
        topBar.addView(btnCapture)
        root.addView(topBar)

        webView = WebView(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                setSupportZoom(true)
                builtInZoomControls = true
                displayZoomControls = false
            }
        }

        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(webView, true)

        webView.webChromeClient = WebChromeClient()
        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url ?: return false
                val scheme = url.scheme?.lowercase() ?: return false
                if (scheme == "http" || scheme == "https" || scheme == "about" || scheme == "javascript" || scheme == "data") {
                    return false
                }
                if (scheme == "intent") {
                    runCatching {
                        Intent.parseUri(url.toString(), Intent.URI_INTENT_SCHEME)
                            .apply {
                                addCategory(Intent.CATEGORY_BROWSABLE)
                                component = null
                                selector = null
                            }.let { startActivity(it) }
                    }
                }
                return true
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (url != null && url.contains("music.youtube.com") && !url.contains("accounts.google.com")) {
                    tryCaptureCookies(forceWarn = false)
                }
            }

            override fun doUpdateVisitedHistory(view: WebView?, url: String?, isReload: Boolean) {
                super.doUpdateVisitedHistory(view, url, isReload)
                if (url != null && url.contains("music.youtube.com") && !url.contains("accounts.google.com")) {
                    tryCaptureCookies(forceWarn = false)
                }
            }
        }

        root.addView(webView)
        setContentView(root)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (::webView.isInitialized && webView.canGoBack()) {
                    webView.goBack()
                } else {
                    handler.removeCallbacks(cookiePoll)
                    setResult(Activity.RESULT_CANCELED)
                    finish()
                }
            }
        })

        val loginUrl = "https://accounts.google.com/ServiceLogin?continue=https%3A%2F%2Fmusic.youtube.com"
        webView.loadUrl(loginUrl)
    }

    override fun onResume() {
        super.onResume()
        handler.removeCallbacks(cookiePoll)
        handler.postDelayed(cookiePoll, 700L)
    }

    override fun onPause() {
        handler.removeCallbacks(cookiePoll)
        super.onPause()
    }

    private fun readYtCookies(): String {
        val cm = CookieManager.getInstance()
        try { cm.flush() } catch (_: Exception) {}
        val merged = linkedMapOf<String, String>()
        listOf("https://music.youtube.com", "https://www.youtube.com", "https://accounts.google.com").forEach { origin ->
            val raw = cm.getCookie(origin).orEmpty()
            raw.split(';').forEach { part ->
                val trimmed = part.trim()
                val eq = trimmed.indexOf('=')
                if (eq > 0) {
                    val k = trimmed.substring(0, eq).trim()
                    val v = trimmed.substring(eq + 1).trim()
                    if (k.isNotEmpty() && v.isNotEmpty() && !merged.containsKey(k)) {
                        merged[k] = v
                    }
                }
            }
        }
        return merged.entries.joinToString("; ") { "${it.key}=${it.value}" }
    }

    private fun tryCaptureCookies(forceWarn: Boolean) {
        if (completed || finishing) return
        val cur = try { webView.url.orEmpty() } catch (_: Exception) { "" }
        if (!forceWarn && (!cur.contains("music.youtube.com") || cur.contains("accounts.google.com"))) {
            return
        }
        val ytCookies = readYtCookies()
        val hasAuth = ytCookies.contains("SAPISID=") || ytCookies.contains("__Secure-3PAPISID=")

        if (hasAuth && ytCookies.isNotBlank()) {
            // Kunci lebih dulu supaya polling tidak memicu proses ganda.
            finishing = true
            handler.removeCallbacks(cookiePoll)
            // Beri jeda singkat agar seluruh cookie sesi selesai ditulis, lalu baca ulang.
            handler.postDelayed({
                val latest = readYtCookies().ifBlank { ytCookies }
                completed = true
                val resultIntent = Intent().apply {
                    putExtra("yt_cookie", latest)
                }
                setResult(Activity.RESULT_OK, resultIntent)
                Toast.makeText(this, "Login YouTube Music berhasil!", Toast.LENGTH_SHORT).show()
                finish()
            }, 300L)
        } else if (forceWarn) {
            Toast.makeText(this, "Silakan selesaikan login Google Anda terlebih dahulu.", Toast.LENGTH_SHORT).show()
        }
    }

    override fun onDestroy() {
        handler.removeCallbacks(cookiePoll)
        if (::webView.isInitialized) {
            webView.destroy()
        }
        super.onDestroy()
    }
}
