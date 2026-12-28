package com.aster.music.ui

import android.content.Context
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

data class RushAccentOption(val id: String, val label: String, val color: Color)

object RushThemeState {
    private const val PREFS = "rushtify_native_prefs"

    val Accents = listOf(
        RushAccentOption("emerald", "Emerald", Color(0xFF1ED760)),
        RushAccentOption("cyan", "Cyan", Color(0xFF22D3EE)),
        RushAccentOption("violet", "Violet", Color(0xFFA78BFA)),
        RushAccentOption("rose", "Rose", Color(0xFFFB7185)),
        RushAccentOption("amber", "Amber", Color(0xFFFBBF24))
    )

    var accentId by mutableStateOf("emerald")
        private set
    var autoAccent by mutableStateOf(false)
        private set
    var amoled by mutableStateOf(false)
        private set
    var auraIntensity by mutableStateOf(60)
        private set
    var compactMode by mutableStateOf(false)
        private set
    var powerSave by mutableStateOf(false)
        private set
    var language by mutableStateOf("id")
        private set
    var translateLang by mutableStateOf("id")
        private set
    var audioQuality by mutableStateOf("high")
        private set
    var sponsorBlock by mutableStateOf(true)
        private set
    var spotifyCanvas by mutableStateOf(true)
        private set
    var crossfadeSec by mutableStateOf(15)
        private set
    var profileName by mutableStateOf("Pengguna RushTune")
        private set
    var pinLockEnabled by mutableStateOf(false)
        private set

    fun init(context: Context) {
        val sp = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        accentId = sp.getString("accent_id", "emerald") ?: "emerald"
        autoAccent = sp.getBoolean("auto_accent", false)
        amoled = sp.getBoolean("amoled", false)
        auraIntensity = sp.getInt("aura_intensity", 60)
        compactMode = sp.getBoolean("compact_mode", false)
        powerSave = sp.getBoolean("power_save", false)
        language = sp.getString("language", "id") ?: "id"
        translateLang = sp.getString("translate_lang", "id") ?: "id"
        audioQuality = sp.getString("audio_quality", "high") ?: "high"
        sponsorBlock = sp.getBoolean("sponsor_block", true)
        spotifyCanvas = sp.getBoolean("spotify_canvas", true)
        crossfadeSec = sp.getInt("crossfade_sec", 15)
        profileName = sp.getString("profile_name", "Pengguna RushTune") ?: "Pengguna RushTune"
        pinLockEnabled = sp.getBoolean("pin_lock", false)
        if (powerSave) RushMotion.reduced = true
    }

    fun update(
        context: Context,
        accentId: String = this.accentId,
        autoAccent: Boolean = this.autoAccent,
        amoled: Boolean = this.amoled,
        auraIntensity: Int = this.auraIntensity,
        compactMode: Boolean = this.compactMode,
        powerSave: Boolean = this.powerSave,
        language: String = this.language,
        translateLang: String = this.translateLang,
        audioQuality: String = this.audioQuality,
        sponsorBlock: Boolean = this.sponsorBlock,
        spotifyCanvas: Boolean = this.spotifyCanvas,
        crossfadeSec: Int = this.crossfadeSec,
        profileName: String = this.profileName,
        pinLockEnabled: Boolean = this.pinLockEnabled
    ) {
        this.accentId = accentId
        this.autoAccent = autoAccent
        this.amoled = amoled
        this.auraIntensity = auraIntensity.coerceIn(0, 100)
        this.compactMode = compactMode
        this.powerSave = powerSave
        this.language = language
        this.translateLang = translateLang
        this.audioQuality = audioQuality
        this.sponsorBlock = sponsorBlock
        this.spotifyCanvas = spotifyCanvas
        this.crossfadeSec = crossfadeSec.coerceIn(0, 20)
        this.profileName = profileName
        this.pinLockEnabled = pinLockEnabled
        if (powerSave) RushMotion.reduced = true
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("accent_id", this.accentId)
            .putBoolean("auto_accent", this.autoAccent)
            .putBoolean("amoled", this.amoled)
            .putInt("aura_intensity", this.auraIntensity)
            .putBoolean("compact_mode", this.compactMode)
            .putBoolean("power_save", this.powerSave)
            .putString("language", this.language)
            .putString("translate_lang", this.translateLang)
            .putString("audio_quality", this.audioQuality)
            .putBoolean("sponsor_block", this.sponsorBlock)
            .putBoolean("spotify_canvas", this.spotifyCanvas)
            .putInt("crossfade_sec", this.crossfadeSec)
            .putString("profile_name", this.profileName)
            .putBoolean("pin_lock", this.pinLockEnabled)
            .apply()
    }

    val accentColor: Color
        get() = Accents.firstOrNull { it.id == accentId }?.color ?: Color(0xFF1ED760)
}

/** Token desain reaktif dari tema aktif (Accent + Mode AMOLED). */
object RushColors {
    val Bg: Color get() = if (RushThemeState.amoled) Color(0xFF000000) else Color(0xFF0B0C0E)
    val Sidebar: Color get() = if (RushThemeState.amoled) Color(0xFF000000) else Color(0xFF050607)
    val Panel: Color get() = if (RushThemeState.amoled) Color(0xFF000000) else Color(0xFF08090A)
    val Card: Color get() = if (RushThemeState.amoled) Color(0xFF0E1012) else Color(0xFF17191C)
    val CardHover: Color get() = if (RushThemeState.amoled) Color(0xFF1A1D21) else Color(0xFF24282C)
    val CardSoft: Color get() = if (RushThemeState.amoled) Color(0xFF08090A) else Color(0xFF121417)
    val Text = Color(0xFFFFFFFF)
    val Text2 = Color(0xFFB7BCC2)
    val Muted = Color(0xFF8B9096)
    val Line = Color(0x14FFFFFF)
    val LineStrong = Color(0x24FFFFFF)
    val Green: Color get() = RushThemeState.accentColor
    val OnGreen = Color(0xFF06170C)
    val Red = Color(0xFFFF5A6E)
    val TileA = Color(0xFF1F3B2C)
    val TileB = Color(0xFF33213F)
    val TileC = Color(0xFF3D2A1A)
    val TileD = Color(0xFF1B2C46)
}

private val RushTypography = Typography(
    headlineMedium = TextStyle(fontSize = 26.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.4).sp),
    headlineSmall = TextStyle(fontSize = 22.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.3).sp),
    titleLarge = TextStyle(fontSize = 19.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.2).sp),
    titleMedium = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.SemiBold),
    titleSmall = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.SemiBold),
    bodyLarge = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.Normal),
    bodyMedium = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.Normal),
    bodySmall = TextStyle(fontSize = 12.sp, fontWeight = FontWeight.Normal),
    labelLarge = TextStyle(fontSize = 13.sp, fontWeight = FontWeight.SemiBold),
    labelMedium = TextStyle(fontSize = 12.sp, fontWeight = FontWeight.Medium),
    labelSmall = TextStyle(fontSize = 11.sp, fontWeight = FontWeight.Medium, letterSpacing = 0.3.sp)
)

/** Durasi animasi mengikuti reduced-motion / super hemat daya. */
object RushMotion {
    var reduced: Boolean by mutableStateOf(false)

    fun dur(ms: Int): Int = if (reduced || RushThemeState.powerSave) 0 else ms
}

/** Turunan nada TonalSpot sederhana: campuran aksen ke latar (tonal palette manual). */
private fun tonalBlend(c: Color, toward: Color, f: Float): Color = Color(
    red = c.red * (1f - f) + toward.red * f,
    green = c.green * (1f - f) + toward.green * f,
    blue = c.blue * (1f - f) + toward.blue * f,
    alpha = 1f
)

@Composable
fun RushtifyTheme(content: @Composable () -> Unit) {
    val accent = RushThemeState.accentColor
    // Basis TonalSpot sistem (dynamic color Android 12+) bila tersedia; aksen
    // pengguna tetap menimpa primary/container agar identitas RushTune terjaga.
    val context = androidx.compose.ui.platform.LocalContext.current
    val dynamicScheme = if (android.os.Build.VERSION.SDK_INT >= 31) {
        try {
            androidx.compose.material3.dynamicDarkColorScheme(context)
        } catch (_: Throwable) {
            null
        }
    } else {
        null
    }
    val scheme = (dynamicScheme ?: darkColorScheme(
        background = RushColors.Bg,
        onBackground = RushColors.Text,
        surface = RushColors.Bg,
        onSurface = RushColors.Text,
        surfaceVariant = RushColors.Card,
        onSurfaceVariant = RushColors.Text2,
        outline = RushColors.LineStrong
    )).copy(
        primary = accent,
        onPrimary = RushColors.OnGreen,
        primaryContainer = tonalBlend(accent, RushColors.Bg, 0.68f),
        onPrimaryContainer = Color(0xFFFFFFFF),
        secondary = tonalBlend(accent, RushColors.Bg, 0.35f),
        secondaryContainer = tonalBlend(accent, RushColors.Bg, 0.82f),
        tertiary = tonalBlend(accent, RushColors.Bg, 0.18f),
        error = Color(0xFFF2B8B5)
    )
    MaterialTheme(colorScheme = scheme, typography = RushTypography, content = content)
}
