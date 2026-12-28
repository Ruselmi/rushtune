package com.aster.music

import android.bluetooth.BluetoothA2dp
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.content.Context
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.media.MediaRoute2Info
import android.media.MediaRouter2
import android.media.RouteDiscoveryPreference
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import org.json.JSONObject
import java.util.concurrent.CopyOnWriteArrayList

/**
 * Konfigurasi engine audio Metrolist (Tahap 1).
 * Semua opsi tersimpan di SharedPreferences dan langsung berefek tanpa restart aplikasi.
 */
data class AudioEngineConfig(
    val cacheSizeMb: Int = 50,               // 50 MB - 1 GB (disk, bukan RAM)
    val wifiQuality: String = "high",        // adaptive | high | standard | saver
    val cellularQuality: String = "saver",
    val autoSkipOnError: Boolean = false,    // WAJIB default OFF (0% auto-skip)
    val audioOffload: Boolean = true,
    val dseeBwe: Boolean = false,            // Hybrid DSEE-Lite + 4-Layer Neural BWE Lite (default OFF)
    val bweStrengthPct: Int = 50,            // 0..100% kekuatan AI peningkat bitrate lokal
    val volumeNormalization: Boolean = false,
    val loudnessTarget: Double = -14.0,      // EBU R128 target LUFS
    val silenceSkip: Boolean = true,
    val automix: Boolean = true,
    val bluetoothAacMatch: Boolean = true,
    val preResolvePct: Int = 1,              // Pre-resolve URL lagu berikutnya segera agar Next instan
    val crossfadeSeconds: Int = 15,
    val resumeOnBluetooth: Boolean = false,  // Tahap 4: lanjutkan putar saat BT tersambung lagi
    val stopOnTaskClear: Boolean = false     // Tahap 4: berhenti total saat task dihapus (onTaskRemoved)
) {
    fun qualityFor(wifi: Boolean): String = if (wifi) wifiQuality else cellularQuality

    fun toJson(): JSONObject = JSONObject().apply {
        put("cacheSizeMb", cacheSizeMb)
        put("wifiQuality", wifiQuality)
        put("cellularQuality", cellularQuality)
        put("autoSkipOnError", autoSkipOnError)
        put("audioOffload", audioOffload)
        put("dseeBwe", dseeBwe)
        put("bweStrengthPct", bweStrengthPct)
        put("volumeNormalization", volumeNormalization)
        put("loudnessTarget", loudnessTarget)
        put("silenceSkip", silenceSkip)
        put("automix", automix)
        put("bluetoothAacMatch", bluetoothAacMatch)
        put("preResolvePct", preResolvePct)
        put("crossfadeSeconds", crossfadeSeconds)
        put("resumeOnBluetooth", resumeOnBluetooth)
        put("stopOnTaskClear", stopOnTaskClear)
    }

    companion object {
        private const val PREFS = "rushtify_audio_config"
        private const val TAG = "RushTune"

        fun fromJson(o: JSONObject, base: AudioEngineConfig = AudioEngineConfig()): AudioEngineConfig {
            fun bool(key: String, def: Boolean) = if (o.has(key)) o.optBoolean(key, def) else def
            fun int(key: String, def: Int) = if (o.has(key)) o.optInt(key, def) else def
            fun double(key: String, def: Double) = if (o.has(key)) o.optDouble(key, def) else def
            fun quality(key: String, def: String): String {
                val v = if (o.has(key)) o.optString(key, def) else def
                return if (v in setOf("ultrabit", "adaptive", "high", "standard", "saver")) v else def
            }
            return AudioEngineConfig(
                cacheSizeMb = int("cacheSizeMb", base.cacheSizeMb).coerceIn(50, 1024),
                wifiQuality = quality("wifiQuality", base.wifiQuality),
                cellularQuality = quality("cellularQuality", base.cellularQuality),
                autoSkipOnError = bool("autoSkipOnError", base.autoSkipOnError),
                audioOffload = bool("audioOffload", base.audioOffload),
                dseeBwe = bool("dseeBwe", base.dseeBwe),
                bweStrengthPct = int("bweStrengthPct", base.bweStrengthPct).coerceIn(0, 100),
                volumeNormalization = bool("volumeNormalization", base.volumeNormalization),
                loudnessTarget = double("loudnessTarget", base.loudnessTarget).coerceIn(-24.0, -8.0),
                silenceSkip = bool("silenceSkip", base.silenceSkip),
                automix = bool("automix", base.automix),
                bluetoothAacMatch = bool("bluetoothAacMatch", base.bluetoothAacMatch),
                preResolvePct = int("preResolvePct", base.preResolvePct).coerceIn(1, 50),
                crossfadeSeconds = int("crossfadeSeconds", base.crossfadeSeconds).coerceIn(0, 20),
                resumeOnBluetooth = bool("resumeOnBluetooth", base.resumeOnBluetooth),
                stopOnTaskClear = bool("stopOnTaskClear", base.stopOnTaskClear)
            )
        }

        fun load(context: Context): AudioEngineConfig {
            return try {
                val p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                val raw = p.getString("json", null) ?: return AudioEngineConfig()
                fromJson(JSONObject(raw))
            } catch (t: Throwable) {
                Log.w(TAG, "AudioEngineConfig.load: ${t.message}")
                AudioEngineConfig()
            }
        }

        /** Gabungkan dengan settings dari UI Web (player.settings) tanpa menghilangkan opsi native. */
        fun mergeWithWebSettings(context: Context, webSettings: JSONObject): AudioEngineConfig {
            val current = load(context)
            val merged = JSONObject(current.toJson().toString())
            fun copyIf(key: String, webKey: String = key) {
                if (webSettings.has(webKey)) merged.put(key, webSettings.opt(webKey))
            }
            // tempCacheLimitMb spesifik menang atas maxCacheMb generik: settings web
            // selalu membawa keduanya (default 250/1024), jadi urutan sebaliknya
            // membuat cache efektif selalu 1024 MB dan selector lama tak berfungsi.
            copyIf("cacheSizeMb", "maxCacheMb")
            copyIf("cacheSizeMb", "tempCacheLimitMb")
            copyIf("wifiQuality", "audioQuality")
            copyIf("wifiQuality")
            copyIf("cellularQuality")
            copyIf("autoSkipOnError")
            copyIf("audioOffload")
            copyIf("dseeBwe", "dseeBwe")
            copyIf("volumeNormalization")
            copyIf("loudnessTarget")
            copyIf("silenceSkip", "skipSilenceEnabled")
            copyIf("automix")
            copyIf("bluetoothAacMatch")
            copyIf("resumeOnBluetooth")
            copyIf("stopOnTaskClear")
            copyIf("preResolvePct")
            // Slider lama menulis crossfadeDuration; key eksplisit tetap menang bila keduanya ada.
            copyIf("crossfadeSeconds", "crossfadeDuration")
            copyIf("crossfadeSeconds")
            val cfg = fromJson(merged, current)
            save(context, cfg)
            return cfg
        }

        fun save(context: Context, cfg: AudioEngineConfig) {
            try {
                context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit().putString("json", cfg.toJson().toString()).apply()
            } catch (t: Throwable) {
                Log.w(TAG, "AudioEngineConfig.save: ${t.message}")
            }
        }

        fun isWifi(context: Context): Boolean {
            return try {
                val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? android.net.ConnectivityManager
                val net = cm?.activeNetwork ?: return true
                val caps = cm.getNetworkCapabilities(net) ?: return true
                caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI) ||
                    caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_ETHERNET)
            } catch (_: Throwable) {
                true
            }
        }
    }
}

/**
 * Deteksi codec Bluetooth A2DP aktif (SBC / AAC / aptX / LDAC).
 *
 * - API 28+: BluetoothA2dp.getSupportedCodecTypes() → nama codec sebenarnya
 *   (butuh BLUETOOTH_CONNECT di API 31+; bila ditolak, fallback aman).
 * - API 23+: AudioDeviceInfo.getEncodings() / status A2DP.
 * Tidak pernah meminta izin lokasi atau mencatat identitas perangkat.
 */
class BluetoothCodecMonitor(
    context: Context,
    private val onCodecChanged: (String) -> Unit
) {
    private val appCtx = context.applicationContext
    private val audioManager = appCtx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private val bluetoothManager = appCtx.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
    private val handler = Handler(Looper.getMainLooper())
    private val listeners = CopyOnWriteArrayList<(String) -> Unit>()

    @Volatile
    private var currentCodec: String = "UNKNOWN"
    @Volatile
    private var a2dp: BluetoothA2dp? = null
    private val proxyCallback = object : BluetoothProfile.ServiceListener {
        override fun onServiceConnected(profile: Int, proxy: BluetoothProfile?) {
            a2dp = proxy as? BluetoothA2dp
            handler.post { refresh() }
        }
        override fun onServiceDisconnected(profile: Int) { a2dp = null }
    }

    private val deviceCallback = object : AudioDeviceCallback() {
        override fun onAudioDevicesAdded(addedDevices: Array<out AudioDeviceInfo>) {
            handler.post { refresh() }
        }
        override fun onAudioDevicesRemoved(removedDevices: Array<out AudioDeviceInfo>) {
            handler.post { refresh() }
        }
    }

    init {
        listeners.add(onCodecChanged)
        try { audioManager.registerAudioDeviceCallback(deviceCallback, handler) } catch (_: Throwable) {}
        try {
            bluetoothManager?.getAdapter()?.getProfileProxy(appCtx, proxyCallback, BluetoothProfile.A2DP)
        } catch (_: Throwable) {}
        refresh()
    }

    fun codec(): String = currentCodec

    /** True bila headphone nirkabel mendukung AAC / LDAC / aptX secara native. */
    fun prefersAac(): Boolean {
        val c = currentCodec.uppercase()
        return c.contains("AAC") || c.contains("LDAC") || c.contains("APTX")
    }

    fun isWireless(): Boolean {
        val c = currentCodec.uppercase()
        return c == "AAC" || c == "SBC" || c == "LDAC" || c.startsWith("APTX") || c == "BT"
    }

    fun refresh(): String {
        val detected = detect()
        if (detected != currentCodec) {
            currentCodec = detected
            listeners.forEach { runCatching { it(detected) } }
        }
        return currentCodec
    }

    private fun detect(): String {
        val devices = try { audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS) } catch (_: Throwable) { emptyArray() }
        val a2dpConnected = devices.any { it.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP } ||
            try {
                bluetoothManager?.adapter?.getProfileConnectionState(BluetoothProfile.A2DP) == BluetoothProfile.STATE_CONNECTED
            } catch (_: Throwable) { false }

        if (a2dpConnected && Build.VERSION.SDK_INT >= 28) {
            val types = try { a2dp?.supportedCodecTypes } catch (_: Throwable) { null }
            if (!types.isNullOrEmpty()) {
                val names = types.map { it.codecName.uppercase() }
                return when {
                    names.any { it.contains("LDAC") } -> "LDAC"
                    names.any { it.contains("APTX") && it.contains("HD") } -> "aptX HD"
                    names.any { it.contains("APTX") } -> "aptX"
                    names.any { it.contains("AAC") } -> "AAC"
                    names.any { it.contains("SBC") } -> "SBC"
                    else -> "BT"
                }
            }
            // API 31+: periksa encoding yang didukung perangkat A2DP
            if (Build.VERSION.SDK_INT >= 31) {
                val enc = devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP }?.encodings ?: intArrayOf()
                if (enc.contains(android.media.AudioFormat.ENCODING_AAC_LC) ||
                    enc.contains(android.media.AudioFormat.ENCODING_AAC_HE_V1)) return "AAC"
            }
            return "BT" // codec A2DP aktif tak terbukti; jangan klaim AAC (memicu itag AAC keliru)
        }

        if (a2dpConnected) return "BT"
        if (devices.any { it.type == AudioDeviceInfo.TYPE_USB_HEADSET || it.type == AudioDeviceInfo.TYPE_USB_DEVICE }) return "USB"
        if (devices.any { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }) return "BUILTIN"
        return "UNKNOWN"
    }

    fun release() {
        try { audioManager.unregisterAudioDeviceCallback(deviceCallback) } catch (_: Throwable) {}
        try {
            a2dp?.let { bluetoothManager?.adapter?.closeProfileProxy(BluetoothProfile.A2DP, it) }
        } catch (_: Throwable) {}
        a2dp = null
        listeners.clear()
    }
}

/**
 * Audio Output Switcher berbasis MediaRouter2 (API 30+).
 * Mendukung getRoutes() (API 34+) dan getRouterList() (API 30-33 via reflection).
 */
class AudioOutputRouter(private val context: Context) {
    private val router: MediaRouter2? =
        if (Build.VERSION.SDK_INT >= 30) MediaRouter2.getInstance(context) else null
    private val handler = Handler(Looper.getMainLooper())
    private val routeCallback: MediaRouter2.RouteCallback? =
        if (Build.VERSION.SDK_INT >= 30) object : MediaRouter2.RouteCallback() {
        override fun onRoutesChanged(routes: MutableList<MediaRoute2Info>) { refreshListeners() }
        override fun onRoutesAdded(routes: MutableList<MediaRoute2Info>) { refreshListeners() }
        override fun onRoutesRemoved(routes: MutableList<MediaRoute2Info>) { refreshListeners() }
    } else null
    private val listeners = CopyOnWriteArrayList<() -> Unit>()

    data class OutputDevice(val id: String, val name: String, val isSelected: Boolean, val type: String)

    private fun allRoutes(): List<MediaRoute2Info> {
        val r = router ?: return emptyList()
        if (Build.VERSION.SDK_INT < 30) return emptyList()
        if (Build.VERSION.SDK_INT >= 34) return runCatching { r.routes }.getOrDefault(emptyList())
        // API 30-33: getRouterList() → List<RouterInfo>, tiap RouterInfo punya routes
        return runCatching {
            val m = MediaRouter2::class.java.getMethod("getRouterList")
            @Suppress("UNCHECKED_CAST")
            val list = m.invoke(r) as List<*>
            list.flatMap { info ->
                runCatching {
                    val rm = info!!.javaClass.getMethod("getRoutes")
                    @Suppress("UNCHECKED_CAST")
                    (rm.invoke(info) as List<*>).filterIsInstance<MediaRoute2Info>()
                }.getOrDefault(emptyList())
            }
        }.getOrDefault(emptyList())
    }

    private fun selectedRouteIds(): Set<String> {
        if (Build.VERSION.SDK_INT < 30) return emptySet()
        return runCatching {
            router?.systemController?.selectedRoutes?.map { it.id }?.toSet().orEmpty()
        }.getOrDefault(emptySet())
    }

    fun listDevices(): List<OutputDevice> {
        val selected = selectedRouteIds()
        return allRoutes().distinctBy { it.id }.map { route ->
            OutputDevice(
                id = route.id,
                name = route.name.toString(),
                isSelected = route.id in selected,
                type = route.type.toString()
            )
        }
    }

    fun selectDevice(routeId: String, onResult: (Boolean) -> Unit = {}) {
        val r = router
        if (r == null || Build.VERSION.SDK_INT < 30) {
            onResult(false)
            return
        }
        val found = allRoutes().firstOrNull { it.id == routeId }
        if (found == null) {
            onResult(false)
            return
        }
        try {
            r.transferTo(found)
            onResult(true)
        } catch (t: Throwable) {
            Log.w("RushTune", "transferTo: ${t.message}")
            onResult(false)
        }
    }

    fun register(onRoutesChanged: () -> Unit) {
        if (Build.VERSION.SDK_INT < 30) return
        listeners.add(onRoutesChanged)
        if (listeners.size == 1) {
            try {
                routeCallback?.let { cb ->
                    router?.registerRouteCallback(
                        { handler.post { refreshListeners() } },
                        cb,
                        RouteDiscoveryPreference.Builder(emptyList(), true).build()
                    )
                }
            } catch (_: Throwable) {}
        }
    }

    private fun refreshListeners() {
        listeners.forEach { runCatching { it() } }
    }

    fun release() {
        if (Build.VERSION.SDK_INT >= 30) {
            try { routeCallback?.let { cb -> router?.unregisterRouteCallback(cb) } } catch (_: Throwable) {}
        }
        listeners.clear()
    }
}
