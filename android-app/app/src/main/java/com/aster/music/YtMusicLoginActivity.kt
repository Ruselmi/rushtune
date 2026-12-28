package com.aster.music

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ProgressBar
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
    private lateinit var titleView: TextView
    private var completed = false
    private var finishing = false
    private var capturedVisitorData = ""
    private var capturedDataSyncId = ""
    private var capturedSessionIndex = ""
    private var capturedChannelName = ""
    private var capturedChannelAvatar = ""
    private val handler = Handler(Looper.getMainLooper())

    inner class AndroidLoginBridge {
        @JavascriptInterface
        fun onRetrieveVisitorData(newVisitorData: String?) {
            if (!newVisitorData.isNullOrBlank()) {
                capturedVisitorData = newVisitorData.trim()
            }
        }

        @JavascriptInterface
        fun onRetrieveDataSyncId(newDataSyncId: String?) {
            if (!newDataSyncId.isNullOrBlank()) {
                capturedDataSyncId = newDataSyncId.substringBefore("||").trim()
            }
        }

        @JavascriptInterface
        fun onRetrieveSessionIndex(newSessionIndex: String?) {
            if (!newSessionIndex.isNullOrBlank()) {
                capturedSessionIndex = newSessionIndex.trim()
            }
        }

        @JavascriptInterface
        fun onRetrieveChannel(name: String?, avatar: String?) {
            if (!name.isNullOrBlank()) {
                capturedChannelName = name.trim().take(120)
            }
            if (!avatar.isNullOrBlank()) {
                capturedChannelAvatar = avatar.trim().take(500)
            }
        }
    }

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

        titleView = TextView(this).apply {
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

        val progressBar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            progress = 10
            progressTintList = android.content.res.ColorStateList.valueOf(Color.parseColor("#55F293"))
            progressBackgroundTintList = android.content.res.ColorStateList.valueOf(Color.parseColor("#232834"))
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                (3 * resources.displayMetrics.density).toInt().coerceAtLeast(4)
            )
        }
        root.addView(progressBar)

        webView = WebView(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                cacheMode = WebSettings.LOAD_DEFAULT
                useWideViewPort = true
                loadWithOverviewMode = true
                mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                javaScriptCanOpenWindowsAutomatically = true
                setSupportZoom(true)
                builtInZoomControls = true
                displayZoomControls = false
            }
        }

        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(webView, true)

        webView.addJavascriptInterface(AndroidLoginBridge(), "AndroidLogin")
        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                super.onProgressChanged(view, newProgress)
                progressBar.progress = newProgress
                progressBar.visibility = if (newProgress in 1..99) View.VISIBLE else View.GONE
                if (newProgress < 95 && !finishing && !completed) {
                    val cur = try { view?.url.orEmpty() } catch (_: Exception) { "" }
                    titleView.text = if (cur.contains("music.youtube.com")) "Menyelesaikan sesi..." else "Memuat login..."
                } else if (!finishing && !completed) {
                    titleView.text = "Login YouTube Music"
                }
            }
        }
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

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)
                progressBar.visibility = View.VISIBLE
                if (url != null && url.contains("music.youtube.com") && !url.contains("accounts.google.com")) {
                    titleView.text = "Menyelesaikan sesi..."
                    tryCaptureCookies(forceWarn = false)
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                progressBar.visibility = View.GONE
                if (url != null && url.contains("music.youtube.com") && !url.contains("accounts.google.com")) {
                    view?.evaluateJavascript(
                        "(function(){try{if(window.yt&&window.yt.config_){var c=window.yt.config_;if(c.VISITOR_DATA)AndroidLogin.onRetrieveVisitorData(String(c.VISITOR_DATA));if(c.DATASYNC_ID)AndroidLogin.onRetrieveDataSyncId(String(c.DATASYNC_ID));if(c.SESSION_INDEX!==undefined)AndroidLogin.onRetrieveSessionIndex(String(c.SESSION_INDEX));}var n='',a='';var b=document.querySelector('#avatar-btn')||document.querySelector('ytmusic-avatar-button button')||document.querySelector('#account-menu-button');if(b){n=b.getAttribute('aria-label')||b.title||'';var im=b.querySelector('img');if(im)a=im.src||'';}if(!a){var ai=document.querySelector('ytmusic-menu-renderer img#avatar-img')||document.querySelector('#header img');if(ai)a=ai.src||'';}n=n.replace(/^(Akun Google|Google Account)[:：]?\\s*/i,'').trim();if(n)AndroidLogin.onRetrieveChannel(n,a||'');}catch(e){}})();",
                        null
                    )
                    tryCaptureCookies(forceWarn = false)
                }
            }

            override fun onReceivedError(view: WebView?, request: WebResourceRequest?, error: WebResourceError?) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    progressBar.visibility = View.GONE
                    titleView.text = "Gagal memuat"
                    Toast.makeText(this@YtMusicLoginActivity, "Koneksi lambat atau terputus. Tekan Muat Ulang.", Toast.LENGTH_SHORT).show()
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

        webView.resumeTimers()
        webView.onResume()
        val loginUrl = "https://accounts.google.com/ServiceLogin?continue=https%3A%2F%2Fmusic.youtube.com"
        webView.loadUrl(loginUrl)
    }

    override fun onResume() {
        super.onResume()
        if (::webView.isInitialized) {
            webView.resumeTimers()
            webView.onResume()
        }
    }

    override fun onPause() {
        handler.removeCallbacks(cookiePoll)
        super.onPause()
    }

    private fun readYtCookies(flushFirst: Boolean = false): String {
        val cm = CookieManager.getInstance()
        if (flushFirst) {
            try { cm.flush() } catch (_: Exception) {}
        }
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
        val ytCookies = readYtCookies(flushFirst = forceWarn)
        val hasAuth = ytCookies.contains("SAPISID=") || ytCookies.contains("__Secure-3PAPISID=")

        if (hasAuth && ytCookies.isNotBlank()) {
            // Kunci lebih dulu supaya polling tidak memicu proses ganda.
            finishing = true
            handler.removeCallbacks(cookiePoll)
            titleView.text = "Menyimpan sesi..."
            // Beri jeda singkat agar seluruh cookie sesi selesai ditulis, lalu baca ulang.
            handler.postDelayed({
                val latest = readYtCookies(flushFirst = true).ifBlank { ytCookies }
                completed = true
                val resultIntent = Intent().apply {
                    putExtra("yt_cookie", latest)
                    if (capturedVisitorData.isNotBlank()) putExtra("visitor_data", capturedVisitorData)
                    if (capturedDataSyncId.isNotBlank()) putExtra("datasync_id", capturedDataSyncId)
                    if (capturedSessionIndex.isNotBlank()) putExtra("session_index", capturedSessionIndex)
                    if (capturedChannelName.isNotBlank()) putExtra("channel_name", capturedChannelName)
                    if (capturedChannelAvatar.isNotBlank()) putExtra("channel_avatar", capturedChannelAvatar)
                }
                setResult(Activity.RESULT_OK, resultIntent)
                Toast.makeText(this, "Login YouTube Music berhasil!", Toast.LENGTH_SHORT).show()
                finish()
            }, 250L)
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
