package com.aster.music.ui

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Pengaturan lirik native RushTune (disimpan di SharedPreferences).
 * Opsi & istilah mengikuti panel "Pengaturan Animasi, Gaya & Latar Lirik" di UI web.
 */
object LyricSettings {
    private const val PREFS = "rushtify_lyric_prefs"

    data class Option(val id: String, val label: String)

    val AnimStyles = listOf(
        Option("apple", "Apple Music (Halus)"),
        Option("braccato", "Braccato (Pop Suku Kata)"),
        Option("expressive", "M3 Expressive (Gradien Hidup)"),
        Option("karaoke", "Karaoke Word Sweep"),
        Option("simple", "Simple (Bersih)"),
        Option("glow", "Karaoke Neon Glow"),
        Option("line", "Line-by-Line Highlight"),
        Option("none", "Tanpa Animasi (Statis)")
    )

    val ViewModes = listOf(
        Option("stage", "Panggung Penuh"),
        Option("focus", "Fokus Karaoke (3-Baris)")
    )

    val BgModes = listOf(
        Option("dynamic", "Warna Musik Dinamis"),
        Option("aurora", "Aurora Wave"),
        Option("sunset", "Sunset Glow"),
        Option("blur", "Latar Cover"),
        Option("oled", "Gelap Murni (OLED)")
    )

    val Weights = listOf(
        Option("500", "Normal (500)"),
        Option("600", "Sedang (600)"),
        Option("700", "Tebal (700)"),
        Option("800", "Ekstra Tebal (800)")
    )

    val Alignments = listOf(
        Option("left", "Rata Kiri"),
        Option("center", "Rata Tengah"),
        Option("right", "Rata Kanan")
    )

    val ScrollSpeeds = listOf(
        Option("smooth", "Halus (Default)"),
        Option("instant", "Instan")
    )

    var animStyle by mutableStateOf("karaoke"); private set
    var viewMode by mutableStateOf("stage"); private set
    var bgMode by mutableStateOf("dynamic"); private set
    var bgBrightness by mutableIntStateOf(75); private set
    var fontSize by mutableIntStateOf(22); private set
    var fontWeight by mutableIntStateOf(700); private set
    var alignment by mutableStateOf("left"); private set
    var lineSpacing by mutableIntStateOf(135); private set
    var scrollSpeed by mutableStateOf("smooth"); private set
    var syncOffsetMs by mutableLongStateOf(0L); private set
    var showRoman by mutableStateOf(true); private set
    var showTrans by mutableStateOf(true); private set

    fun init(context: Context) {
        val sp = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        animStyle = sp.getString("anim_style", "karaoke") ?: "karaoke"
        viewMode = sp.getString("view_mode", "stage") ?: "stage"
        bgMode = sp.getString("bg_mode", "dynamic") ?: "dynamic"
        bgBrightness = sp.getInt("bg_brightness", 75).coerceIn(20, 100)
        fontSize = sp.getInt("font_size", 22).coerceIn(16, 36)
        fontWeight = sp.getInt("font_weight", 700).coerceIn(500, 800)
        alignment = sp.getString("alignment", "left") ?: "left"
        lineSpacing = sp.getInt("line_spacing", 135).coerceIn(100, 220)
        scrollSpeed = sp.getString("scroll_speed", "smooth") ?: "smooth"
        syncOffsetMs = sp.getLong("sync_offset", 0L).coerceIn(-2000L, 2000L)
        showRoman = sp.getBoolean("show_roman", true)
        showTrans = sp.getBoolean("show_trans", true)
    }

    fun update(
        context: Context,
        animStyle: String = this.animStyle,
        viewMode: String = this.viewMode,
        bgMode: String = this.bgMode,
        bgBrightness: Int = this.bgBrightness,
        fontSize: Int = this.fontSize,
        fontWeight: Int = this.fontWeight,
        alignment: String = this.alignment,
        lineSpacing: Int = this.lineSpacing,
        scrollSpeed: String = this.scrollSpeed,
        syncOffsetMs: Long = this.syncOffsetMs,
        showRoman: Boolean = this.showRoman,
        showTrans: Boolean = this.showTrans
    ) {
        this.animStyle = animStyle
        this.viewMode = viewMode
        this.bgMode = bgMode
        this.bgBrightness = bgBrightness.coerceIn(20, 100)
        this.fontSize = fontSize.coerceIn(16, 36)
        this.fontWeight = fontWeight.coerceIn(500, 800)
        this.alignment = alignment
        this.lineSpacing = lineSpacing.coerceIn(100, 220)
        this.scrollSpeed = scrollSpeed
        this.syncOffsetMs = syncOffsetMs.coerceIn(-2000L, 2000L)
        this.showRoman = showRoman
        this.showTrans = showTrans
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("anim_style", this.animStyle)
            .putString("view_mode", this.viewMode)
            .putString("bg_mode", this.bgMode)
            .putInt("bg_brightness", this.bgBrightness)
            .putInt("font_size", this.fontSize)
            .putInt("font_weight", this.fontWeight)
            .putString("alignment", this.alignment)
            .putInt("line_spacing", this.lineSpacing)
            .putString("scroll_speed", this.scrollSpeed)
            .putLong("sync_offset", this.syncOffsetMs)
            .putBoolean("show_roman", this.showRoman)
            .putBoolean("show_trans", this.showTrans)
            .apply()
    }
}

/** Panel pengaturan lirik layar penuh (dipakai dari layar Lirik dan tab Setelan). */
@Composable
fun LyricsSettingsPanel(onClose: () -> Unit) {
    val ctx = LocalContext.current
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(RushColors.Bg)
            .pointerInput(Unit) { detectTapGestures { } }
            .statusBarsPadding()
            .navigationBarsPadding()
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                IconBtn(RushtifyIcons.ChevronDown, onClose, size = 42.dp, iconSize = 22.dp, contentDescription = "Tutup pengaturan lirik")
                Spacer(Modifier.width(4.dp))
                Column(Modifier.weight(1f)) {
                    Text("Pengaturan Lirik", color = RushColors.Text, fontSize = 19.sp, fontWeight = FontWeight.Bold)
                    Text("Animasi per kata, tampilan, latar & tipografi", color = RushColors.Muted, fontSize = 11.sp)
                }
            }

            LyricOptionCard(
                title = "Gaya Animasi Lirik",
                hint = "Efek transisi pergantian suku kata",
                options = LyricSettings.AnimStyles,
                selected = LyricSettings.animStyle,
                onSelect = { LyricSettings.update(ctx, animStyle = it) }
            )
            LyricOptionCard(
                title = "Variasi Tampilan Lirik",
                hint = "Tata letak & fokus panggung musik",
                options = LyricSettings.ViewModes,
                selected = LyricSettings.viewMode,
                onSelect = { LyricSettings.update(ctx, viewMode = it) }
            )
            LyricOptionCard(
                title = "Latar Belakang Kanvas",
                hint = "Efek aura & warna latar panggung",
                options = LyricSettings.BgModes,
                selected = LyricSettings.bgMode,
                onSelect = { LyricSettings.update(ctx, bgMode = it) }
            )
            LyricSliderCard(
                title = "Kecerahan Warna Latar",
                hint = "${LyricSettings.bgBrightness}%",
                value = LyricSettings.bgBrightness.toFloat(),
                range = 20f..100f,
                steps = 15,
                onChange = { LyricSettings.update(ctx, bgBrightness = it.toInt()) }
            )
            LyricSliderCard(
                title = "Ukuran Huruf Lirik",
                hint = "${LyricSettings.fontSize} sp",
                value = LyricSettings.fontSize.toFloat(),
                range = 16f..36f,
                steps = 19,
                onChange = { LyricSettings.update(ctx, fontSize = it.toInt()) }
            )
            LyricOptionCard(
                title = "Ketebalan Huruf",
                hint = "Bobot tipografi lirik",
                options = LyricSettings.Weights,
                selected = LyricSettings.fontWeight.toString(),
                onSelect = { LyricSettings.update(ctx, fontWeight = it.toIntOrNull() ?: 700) }
            )
            LyricOptionCard(
                title = "Perataan Teks",
                hint = "Posisi teks dalam layar",
                options = LyricSettings.Alignments,
                selected = LyricSettings.alignment,
                onSelect = { LyricSettings.update(ctx, alignment = it) }
            )
            LyricSliderCard(
                title = "Jarak Antarbaris",
                hint = String.format("%.2fx", LyricSettings.lineSpacing / 100f),
                value = LyricSettings.lineSpacing.toFloat(),
                range = 100f..220f,
                steps = 23,
                onChange = { LyricSettings.update(ctx, lineSpacing = it.toInt()) }
            )
            LyricOptionCard(
                title = "Fisika Autoscroll",
                hint = "Kehalusan pergerakan scroll lirik",
                options = LyricSettings.ScrollSpeeds,
                selected = LyricSettings.scrollSpeed,
                onSelect = { LyricSettings.update(ctx, scrollSpeed = it) }
            )
            LyricToggleCard(
                title = "Tampilkan Romanisasi",
                hint = "Romaji / Hangul / Pinyin",
                checked = LyricSettings.showRoman,
                onChange = { LyricSettings.update(ctx, showRoman = it) }
            )
            LyricToggleCard(
                title = "Tampilkan Terjemahan",
                hint = "Subtitel bahasa Indonesia",
                checked = LyricSettings.showTrans,
                onChange = { LyricSettings.update(ctx, showTrans = it) }
            )

            // Kalibrasi waktu lirik
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(RushColors.Card)
                    .border(1.dp, RushColors.Line, RoundedCornerShape(14.dp))
                    .padding(14.dp)
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("Kalibrasi Waktu Lirik", color = RushColors.Text, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                        Text("Geser sinkronisasi lirik lebih cepat / lambat", color = RushColors.Muted, fontSize = 11.sp)
                    }
                    val off = LyricSettings.syncOffsetMs
                    Text(
                        text = (if (off > 0) "+$off" else "$off") + " ms",
                        color = if (off == 0L) RushColors.Text2 else RushColors.Green,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold
                    )
                }
                Spacer(Modifier.height(10.dp))
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    LyricOffsetBtn("-200") { LyricSettings.update(ctx, syncOffsetMs = LyricSettings.syncOffsetMs - 200L) }
                    LyricOffsetBtn("-50") { LyricSettings.update(ctx, syncOffsetMs = LyricSettings.syncOffsetMs - 50L) }
                    LyricOffsetBtn("Reset") { LyricSettings.update(ctx, syncOffsetMs = 0L) }
                    LyricOffsetBtn("+50") { LyricSettings.update(ctx, syncOffsetMs = LyricSettings.syncOffsetMs + 50L) }
                    LyricOffsetBtn("+200") { LyricSettings.update(ctx, syncOffsetMs = LyricSettings.syncOffsetMs + 200L) }
                }
            }
            Spacer(Modifier.height(18.dp))
        }
    }
}

@Composable
private fun LyricSettingCard(title: String, hint: String, content: @Composable () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(RushColors.Card)
            .border(1.dp, RushColors.Line, RoundedCornerShape(14.dp))
            .padding(14.dp)
    ) {
        Text(title, color = RushColors.Text, fontSize = 14.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(2.dp))
        Text(hint, color = RushColors.Muted, fontSize = 11.sp)
        Spacer(Modifier.height(10.dp))
        content()
    }
}

@Composable
private fun LyricOptionCard(
    title: String,
    hint: String,
    options: List<LyricSettings.Option>,
    selected: String,
    onSelect: (String) -> Unit
) {
    LyricSettingCard(title, hint) {
        Row(
            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            options.forEach { opt ->
                PillChip(text = opt.label, selected = selected == opt.id, onClick = { onSelect(opt.id) })
            }
        }
    }
}

@Composable
private fun LyricSliderCard(
    title: String,
    hint: String,
    value: Float,
    range: ClosedFloatingPointRange<Float>,
    steps: Int,
    onChange: (Float) -> Unit
) {
    LyricSettingCard(title, hint) {
        Slider(
            value = value.coerceIn(range.start, range.endInclusive),
            onValueChange = { onChange(it) },
            valueRange = range,
            steps = steps,
            colors = SliderDefaults.colors(
                thumbColor = RushColors.Green,
                activeTrackColor = RushColors.Green,
                inactiveTrackColor = RushColors.LineStrong,
                activeTickColor = Color.Transparent,
                inactiveTickColor = Color.Transparent
            ),
            modifier = Modifier.fillMaxWidth().height(28.dp)
        )
    }
}

@Composable
private fun LyricToggleCard(title: String, hint: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(RushColors.Card)
            .border(1.dp, RushColors.Line, RoundedCornerShape(14.dp))
            .clickable { onChange(!checked) }
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, color = RushColors.Text, fontSize = 14.sp, fontWeight = FontWeight.Bold)
            Text(hint, color = RushColors.Muted, fontSize = 11.sp)
        }
        Switch(
            checked = checked,
            onCheckedChange = onChange,
            colors = SwitchDefaults.colors(checkedThumbColor = RushColors.OnGreen, checkedTrackColor = RushColors.Green)
        )
    }
}

@Composable
private fun LyricOffsetBtn(label: String, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(RushColors.Bg)
            .border(1.dp, RushColors.LineStrong, RoundedCornerShape(999.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(label, color = RushColors.Text, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
    }
}
