package com.aster.music.ui

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.pow
import kotlin.math.sin
import kotlin.random.Random

enum class FeatureView {
    None,
    RoomParty,
    StemMixer,
    Equalizer,
    InstrumentStudio,
    ImportPlaylist,
    SleepTimer,
    SpotifyAccount
}

@Composable
private fun FeatureHeader(title: String, subtitle: String, onBack: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        IconBtn(RushtifyIcons.Back, onBack, size = 40.dp, iconSize = 20.dp, bg = RushColors.Card, contentDescription = "Kembali")
        Spacer(Modifier.width(10.dp))
        Column {
            Text(title, color = RushColors.Text, fontSize = 20.sp, fontWeight = FontWeight.Bold)
            Text(subtitle, color = RushColors.Muted, fontSize = 11.5.sp)
        }
    }
}

@Composable
private fun FeatureCard(title: String, content: @Composable () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(RushColors.Card)
            .border(1.dp, RushColors.Line, RoundedCornerShape(14.dp))
            .padding(14.dp)
    ) {
        Text(title, color = RushColors.Text, fontSize = 14.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(10.dp))
        content()
    }
}

@Composable
private fun FeatureInput(value: String, onValueChange: (String) -> Unit, placeholder: String, singleLine: Boolean = true) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(RushColors.Bg)
            .border(1.dp, RushColors.LineStrong, RoundedCornerShape(10.dp))
            .padding(horizontal = 12.dp, vertical = 11.dp)
    ) {
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            singleLine = singleLine,
            textStyle = TextStyle(color = RushColors.Text, fontSize = 13.5.sp),
            cursorBrush = SolidColor(RushColors.Green),
            modifier = Modifier.fillMaxWidth(),
            decorationBox = { inner ->
                if (value.isEmpty()) Text(placeholder, color = RushColors.Muted, fontSize = 13.5.sp)
                inner()
            }
        )
    }
}

@Composable
private fun PrimaryButton(label: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .height(44.dp)
            .clip(RoundedCornerShape(999.dp))
            .background(RushColors.Green)
            .clickable(onClick = onClick)
            .padding(horizontal = 18.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(label, color = RushColors.OnGreen, fontSize = 13.sp, fontWeight = FontWeight.Bold)
    }
}

// ============================================================================
// 1. ROOM PARTY
// ============================================================================

@Composable
fun RoomPartyScreen(holder: PlaybackHolder, onBack: () -> Unit) {
    val scope = rememberCoroutineScope()
    var joinCode by remember { mutableStateOf("") }
    var activeCode by remember { mutableStateOf<String?>(null) }
    var members by remember { mutableIntStateOf(1) }
    var status by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(activeCode) {
        val code = activeCode ?: return@LaunchedEffect
        while (activeCode == code) {
            try {
                val res = EngineApi.partyPoll(code)
                if (res != null) {
                    val m = res.optJSONArray("members")?.length() ?: res.optInt("member_count", 1)
                    members = m.coerceAtLeast(1)
                }
            } catch (_: Throwable) {}
            delay(4000)
        }
    }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        FeatureHeader("Room Party", "Dengarkan musik bersama antar perangkat", onBack)

        if (activeCode != null) {
            FeatureCard("Ruangan Aktif") {
                Text("Kode Ruangan: ${activeCode}", color = RushColors.Green, fontSize = 22.sp, fontWeight = FontWeight.Black)
                Spacer(Modifier.height(6.dp))
                Text("Pendengar terhubung: $members perangkat", color = RushColors.Text2, fontSize = 12.5.sp)
                Text("Sedang diputar: ${holder.track?.title ?: "Belum ada lagu"}", color = RushColors.Muted, fontSize = 12.sp)
                Spacer(Modifier.height(12.dp))
                PrimaryButton("Keluar dari Room", onClick = {
                    val c = activeCode ?: ""
                    activeCode = null
                    scope.launch { EngineApi.partyLeave(c) }
                    status = "Berhasil keluar dari ruangan."
                }, modifier = Modifier.fillMaxWidth())
            }
        } else {
            FeatureCard("Buat Room Baru") {
                Text("Jadi host dan sinkronkan pemutaran lagu ke teman di jaringan lokal.", color = RushColors.Muted, fontSize = 12.sp)
                Spacer(Modifier.height(10.dp))
                PrimaryButton("Buat Room Party", onClick = {
                    status = "Membuat ruangan..."
                    scope.launch {
                        val res = EngineApi.partyCreate(RushThemeState.profileName)
                        val code = res?.optString("code", res.optString("room_code", "")).orEmpty()
                        if (code.isNotBlank()) {
                            activeCode = code
                            status = "Room berhasil dibuat!"
                        } else {
                            status = "Gagal membuat room (pastikan engine aktif)."
                        }
                    }
                }, modifier = Modifier.fillMaxWidth())
            }

            FeatureCard("Gabung ke Room Teman") {
                FeatureInput(joinCode, { joinCode = it.uppercase() }, "Masukkan kode room (mis. AB12CD)")
                Spacer(Modifier.height(10.dp))
                PrimaryButton("Gabung Room", onClick = {
                    val c = joinCode.trim()
                    if (c.isNotEmpty()) {
                        status = "Menghubungkan ke $c..."
                        scope.launch {
                            val res = EngineApi.partyJoin(c, RushThemeState.profileName)
                            if (res != null && !res.optString("error").isNotBlank()) {
                                activeCode = c
                                status = "Terhubung ke room $c!"
                            } else {
                                status = "Kode room tidak ditemukan."
                            }
                        }
                    }
                }, modifier = Modifier.fillMaxWidth())
            }
        }

        if (status != null) {
            Text(status ?: "", color = RushColors.Green, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

// ============================================================================
// 2. STEM AI MIXER
// ============================================================================

@Composable
fun StemMixerScreen(holder: PlaybackHolder, onBack: () -> Unit) {
    val scope = rememberCoroutineScope()
    val track = holder.track
    var vocal by remember { mutableFloatStateOf(1f) }
    var drums by remember { mutableFloatStateOf(1f) }
    var bass by remember { mutableFloatStateOf(1f) }
    var other by remember { mutableFloatStateOf(1f) }
    var stemState by remember { mutableStateOf("Siap memisahkan stem AI") }

    LaunchedEffect(track?.id) {
        val id = track?.id ?: return@LaunchedEffect
        try {
            val res = EngineApi.stemsStatus(id)
            val st = res?.optString("status", "").orEmpty()
            if (st.isNotBlank()) stemState = "Status stem: $st"
        } catch (_: Throwable) {}
    }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        FeatureHeader("Stem AI Mixer", "Pisahkan & atur Vokal, Drum, Bass, Instrumen", onBack)

        FeatureCard("Lagu Aktif") {
            Text(track?.title ?: "Belum ada lagu diputar", color = RushColors.Text, fontSize = 15.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(track?.artist ?: "Putar lagu dulu untuk menggunakan Stem AI", color = RushColors.Muted, fontSize = 12.sp)
            Spacer(Modifier.height(8.dp))
            Text(stemState, color = RushColors.Green, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(10.dp))
            PrimaryButton("Pisahkan Stem AI", onClick = {
                if (track == null) {
                    stemState = "Putar lagu terlebih dahulu."
                } else {
                    stemState = "Memproses pemisahan stem AI..."
                    scope.launch {
                        val res = EngineApi.stemsSeparate(track)
                        stemState = res?.optString("status", "Permintaan pemisahan dikirim ke engine.").orEmpty()
                    }
                }
            }, modifier = Modifier.fillMaxWidth())
        }

        FeatureCard("Preset Cepat") {
            Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PillChip("Original", vocal == 1f && drums == 1f && bass == 1f && other == 1f) {
                    vocal = 1f; drums = 1f; bass = 1f; other = 1f
                }
                PillChip("Karaoke", vocal == 0f && other == 1f) {
                    vocal = 0f; drums = 1f; bass = 1f; other = 1f
                }
                PillChip("Acapella", vocal == 1f && drums == 0f && bass == 0f) {
                    vocal = 1f; drums = 0f; bass = 0f; other = 0f
                }
                PillChip("Drum & Bass", vocal == 0f && other == 0f) {
                    vocal = 0f; drums = 1f; bass = 1f; other = 0f
                }
            }
        }

        FeatureCard("Mixer 4-Kanal") {
            StemSlider("Vokal", vocal) { vocal = it; holder.setVolume((0.4f + 0.6f * it).coerceIn(0f, 1f)) }
            StemSlider("Drum", drums) { drums = it }
            StemSlider("Bass", bass) { bass = it; holder.setBass(((it - 0.5f) * 1000).toInt().coerceIn(0, 1000)) }
            StemSlider("Instrumen Lain", other) { other = it }
        }
    }
}

@Composable
private fun StemSlider(label: String, value: Float, onChange: (Float) -> Unit) {
    Column(Modifier.padding(vertical = 4.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(label, color = RushColors.Text, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
            Text("${(value * 100).toInt()}%", color = RushColors.Green, fontSize = 12.sp, fontWeight = FontWeight.Bold)
        }
        Slider(
            value = value,
            onValueChange = onChange,
            colors = SliderDefaults.colors(thumbColor = RushColors.Green, activeTrackColor = RushColors.Green)
        )
    }
}

// ============================================================================
// 3. EQUALIZER & DSP
// ============================================================================

@Composable
fun EqualizerScreen(holder: PlaybackHolder, onBack: () -> Unit) {
    val bands = listOf("60Hz", "230Hz", "910Hz", "3.6kHz", "14kHz")
    val presets = listOf("Flat", "Bass Boost", "Pop", "Rock", "Vocal", "Jazz", "Studio")
    val speeds = listOf(0.75f, 1.0f, 1.25f, 1.5f, 2.0f)

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        FeatureHeader("Equalizer & Suara", "EQ 5-Band hardware, Bass Boost & kecepatan", onBack)

        FeatureCard("Preset Equalizer") {
            Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                presets.forEach { p ->
                    PillChip(p, holder.eqPreset == p) { holder.applyEqPreset(p) }
                }
            }
        }

        FeatureCard("5-Band Equalizer") {
            bands.forEachIndexed { i, label ->
                val db = holder.eqBands.getOrElse(i) { 0 }
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(label, color = RushColors.Text2, fontSize = 12.sp, modifier = Modifier.width(52.dp))
                    Slider(
                        value = db.toFloat(),
                        onValueChange = { holder.setEqBand(i, it.toInt()) },
                        valueRange = -12f..12f,
                        colors = SliderDefaults.colors(thumbColor = RushColors.Green, activeTrackColor = RushColors.Green),
                        modifier = Modifier.weight(1f)
                    )
                    Text("${if (db > 0) "+" else ""}${db}dB", color = RushColors.Green, fontSize = 11.5.sp, modifier = Modifier.width(42.dp))
                }
            }
        }

        FeatureCard("Bass Boost") {
            val pct = (holder.bassStrength / 10).coerceIn(0, 100)
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text("Bass", color = RushColors.Text, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                Text("$pct%", color = RushColors.Green, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            }
            Slider(
                value = holder.bassStrength.toFloat(),
                onValueChange = { holder.setBass(it.toInt()) },
                valueRange = 0f..1000f,
                colors = SliderDefaults.colors(thumbColor = RushColors.Green, activeTrackColor = RushColors.Green)
            )
        }

        FeatureCard("Kecepatan Putar") {
            Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                speeds.forEach { sp ->
                    PillChip("${sp}x", holder.playbackSpeed == sp) { holder.setSpeed(sp) }
                }
            }
        }
    }
}

// ============================================================================
// 4. ALAT MUSIK STUDIO (Native PCM AudioTrack Synth — Zero WebView!)
// ============================================================================

private fun playSynthTone(freqHz: Double, instrument: String, isDrum: String? = null) {
    val sampleRate = 22050
    val durationSec = if (isDrum != null) 0.22 else 0.45
    val numSamples = (sampleRate * durationSec).toInt()
    val buf = ShortArray(numSamples)
    for (i in 0 until numSamples) {
        val t = i.toDouble() / sampleRate
        val env = exp(-t * if (isDrum == "hihat") 22.0 else if (isDrum != null) 12.0 else 4.2)
        val raw = when {
            isDrum == "kick" -> sin(2.0 * PI * (120.0 * exp(-t * 14.0) + 42.0) * t)
            isDrum == "snare" -> (Random.nextDouble() * 2.0 - 1.0) * 0.7 + sin(2.0 * PI * 185.0 * t) * 0.3
            isDrum == "hihat" -> (Random.nextDouble() * 2.0 - 1.0)
            isDrum == "clap" -> (Random.nextDouble() * 2.0 - 1.0) * (0.5 + 0.5 * sin(2.0 * PI * 60.0 * t))
            instrument == "Synth" -> if (sin(2.0 * PI * freqHz * t) >= 0) 0.5 else -0.5
            instrument == "Bass" -> sin(2.0 * PI * (freqHz / 2.0) * t) * 0.8 + sin(4.0 * PI * (freqHz / 2.0) * t) * 0.2
            instrument == "Gitar" -> sin(2.0 * PI * freqHz * t) * 0.65 + sin(4.0 * PI * freqHz * t) * 0.25 + sin(6.0 * PI * freqHz * t) * 0.1
            else -> sin(2.0 * PI * freqHz * t) * 0.75 + sin(4.0 * PI * freqHz * t) * 0.25
        }
        buf[i] = (raw * env * 18000).toInt().coerceIn(-32767, 32767).toShort()
    }
    try {
        val track = AudioTrack.Builder()
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build()
            )
            .setAudioFormat(
                AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(sampleRate)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build()
            )
            .setBufferSizeInBytes(buf.size * 2)
            .setTransferMode(AudioTrack.MODE_STATIC)
            .build()
        track.write(buf, 0, buf.size)
        track.play()
        Thread {
            try { Thread.sleep((durationSec * 1000).toLong() + 80L) } catch (_: Throwable) {}
            try { track.release() } catch (_: Throwable) {}
        }.start()
    } catch (_: Throwable) {}
}

@Composable
fun InstrumentStudioScreen(onBack: () -> Unit) {
    val scope = rememberCoroutineScope()
    var instrument by remember { mutableStateOf("Piano") }
    var octave by remember { mutableIntStateOf(4) }
    var transpose by remember { mutableIntStateOf(0) }
    val notes = listOf("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        FeatureHeader("Alat Musik Studio", "Synthesizer & Drum Pad native berlatensi rendah", onBack)

        FeatureCard("Instrumen & Transpose") {
            Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("Piano", "Gitar", "Synth", "Bass").forEach { inst ->
                    PillChip(inst, instrument == inst) { instrument = inst }
                }
            }
            Spacer(Modifier.height(10.dp))
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("Oktav:", color = RushColors.Muted, fontSize = 12.sp)
                    listOf(3, 4, 5).forEach { o ->
                        PillChip("$o", octave == o) { octave = o }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("Tr: ${if (transpose > 0) "+" else ""}$transpose", color = RushColors.Green, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    PillChip("-", false) { transpose = (transpose - 1).coerceAtLeast(-6) }
                    PillChip("+", false) { transpose = (transpose + 1).coerceAtMost(6) }
                }
            }
        }

        FeatureCard("Tuts Nada ($instrument)") {
            notes.chunked(4).forEachIndexed { rowIdx, chunk ->
                Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    chunk.forEachIndexed { colIdx, noteName ->
                        val midi = (octave + 1) * 12 + (rowIdx * 4 + colIdx) + transpose
                        val freq = 440.0 * 2.0.pow((midi - 69) / 12.0)
                        val isSharp = noteName.contains("#")
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(58.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(if (isSharp) Color(0xFF1E2228) else RushColors.Bg)
                                .border(1.dp, if (isSharp) RushColors.Green.copy(alpha = 0.45f) else RushColors.LineStrong, RoundedCornerShape(10.dp))
                                .clickable {
                                    scope.launch(Dispatchers.IO) { playSynthTone(freq, instrument) }
                                },
                            contentAlignment = Alignment.Center
                        ) {
                            Text(noteName, color = if (isSharp) RushColors.Green else RushColors.Text, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }

        FeatureCard("Drum Pad") {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("Kick" to "kick", "Snare" to "snare", "Hi-Hat" to "hihat", "Clap" to "clap").forEach { (label, key) ->
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(64.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(RushColors.Green.copy(alpha = 0.16f))
                            .border(1.dp, RushColors.Green.copy(alpha = 0.55f), RoundedCornerShape(12.dp))
                            .clickable {
                                scope.launch(Dispatchers.IO) { playSynthTone(0.0, instrument, isDrum = key) }
                            },
                        contentAlignment = Alignment.Center
                    ) {
                        Text(label, color = RushColors.Green, fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}

// ============================================================================
// 5. IMPOR PLAYLIST (Spotify URL / Teks Massal)
// ============================================================================

@Composable
fun ImportPlaylistScreen(holder: PlaybackHolder, onBack: () -> Unit) {
    val scope = rememberCoroutineScope()
    var mode by remember { mutableStateOf("spotify") }
    var inputText by remember { mutableStateOf("") }
    var playlistName by remember { mutableStateOf("Impor RushTune") }
    var preview by remember { mutableStateOf<List<Track>>(emptyList()) }
    var status by remember { mutableStateOf<String?>(null) }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        FeatureHeader("Impor Playlist", "Impor dari link Spotify atau daftar teks lagu", onBack)

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            PillChip("Spotify / URL", mode == "spotify") { mode = "spotify" }
            PillChip("Teks Massal", mode == "text") { mode = "text" }
        }

        FeatureCard(if (mode == "spotify") "Link Playlist Spotify" else "Daftar Lagu (1 baris per lagu)") {
            FeatureInput(playlistName, { playlistName = it }, "Nama playlist hasil impor...")
            Spacer(Modifier.height(8.dp))
            FeatureInput(
                value = inputText,
                onValueChange = { inputText = it },
                placeholder = if (mode == "spotify") "https://open.spotify.com/playlist/..." else "Hati-Hati di Jalan - Tulus\nSial - Mahalini",
                singleLine = false
            )
            Spacer(Modifier.height(10.dp))
            PrimaryButton(
                label = "Ambil & Pratinjau Lagu",
                onClick = {
                    val raw = inputText.trim()
                    if (raw.isEmpty()) return@PrimaryButton
                    status = "Mengambil daftar lagu..."
                    scope.launch {
                        if (mode == "spotify") {
                            val items = EngineApi.importSpotifyPlaylist(raw)
                            preview = items
                            status = if (items.isNotEmpty()) "${items.size} lagu ditemukan!" else "Tidak ada lagu ditemukan. Cek link/token Spotify."
                        } else {
                            val found = ArrayList<Track>()
                            raw.lines().map { it.trim() }.filter { it.isNotEmpty() }.take(20).forEach { line ->
                                val res = EngineApi.search(line).firstOrNull()
                                if (res != null) found.add(res)
                            }
                            preview = found
                            status = "${found.size} lagu cocok ditemukan!"
                        }
                    }
                },
                modifier = Modifier.fillMaxWidth()
            )
        }

        if (status != null) {
            Text(status ?: "", color = RushColors.Green, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
        }

        if (preview.isNotEmpty()) {
            FeatureCard("Pratinjau (${preview.size} lagu)") {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PrimaryButton("Simpan ke Koleksi", onClick = {
                        scope.launch {
                            val pid = EngineApi.createPlaylist(playlistName.ifBlank { "Impor RushTune" })
                            if (pid.isNotBlank()) {
                                preview.forEach { EngineApi.addTrackToPlaylist(pid, it) }
                                status = "Playlist \"$playlistName\" berhasil disimpan!"
                            } else {
                                status = "Gagal menyimpan playlist."
                            }
                        }
                    }, modifier = Modifier.weight(1f))
                    PillChip("Putar", true) { holder.playTracks(preview, 0) }
                }
                Spacer(Modifier.height(8.dp))
                preview.take(12).forEach { t ->
                    Text("• ${t.title} — ${t.artist}", color = RushColors.Text2, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
    }
}

// ============================================================================
// 6. WAKTU TIDUR (SLEEP TIMER)
// ============================================================================

@Composable
fun SleepTimerScreen(holder: PlaybackHolder, onBack: () -> Unit) {
    val rem = holder.sleepRemainingSec
    val mm = rem / 60
    val ss = rem % 60

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        FeatureHeader("Waktu Tidur", "Jeda musik otomatis saat Anda tidur", onBack)

        FeatureCard("Status Timer") {
            Text(
                text = when {
                    rem > 0 -> "%02d:%02d".format(mm, ss)
                    holder.sleepAtTrackEnd -> "Akhir Lagu Ini"
                    else -> "Nonaktif"
                },
                color = if (rem > 0 || holder.sleepAtTrackEnd) RushColors.Green else RushColors.Muted,
                fontSize = 32.sp,
                fontWeight = FontWeight.Black
            )
            Spacer(Modifier.height(10.dp))
            if (rem > 0 || holder.sleepAtTrackEnd) {
                PrimaryButton("Matikan Timer", onClick = { holder.cancelSleepTimer() }, modifier = Modifier.fillMaxWidth())
            }
        }

        FeatureCard("Pilih Durasi") {
            listOf(15, 30, 45, 60).chunked(2).forEach { pair ->
                Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    pair.forEach { m ->
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(48.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(RushColors.Bg)
                                .border(1.dp, RushColors.LineStrong, RoundedCornerShape(12.dp))
                                .clickable { holder.setSleepTimerMinutes(m) },
                            contentAlignment = Alignment.Center
                        ) {
                            Text("$m Menit", color = RushColors.Text, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
            Spacer(Modifier.height(6.dp))
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(46.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(RushColors.Bg)
                    .border(1.dp, RushColors.Green.copy(alpha = 0.5f), RoundedCornerShape(12.dp))
                    .clickable { holder.setSleepEndOfTrack() },
                contentAlignment = Alignment.Center
            ) {
                Text("Hentikan di Akhir Lagu Ini", color = RushColors.Green, fontSize = 13.5.sp, fontWeight = FontWeight.Bold)
            }
        }
    }
}

// ============================================================================
// 7. AKUN SPOTIFY & GOOGLE
// ============================================================================

@Composable
fun SpotifyAccountScreen(onBack: () -> Unit, onOpenYtLogin: () -> Unit, onOpenImport: () -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf(RushThemeState.profileName) }
    var spToken by remember { mutableStateOf("") }
    var status by remember { mutableStateOf<String?>(null) }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        FeatureHeader("Akun & Login Spotify", "Sinkronisasi profil, YouTube Music & Spotify", onBack)

        FeatureCard("Profil RushTune") {
            FeatureInput(name, { name = it }, "Nama tampilan Anda...")
            Spacer(Modifier.height(10.dp))
            PrimaryButton("Simpan Profil", onClick = {
                val n = name.trim().ifBlank { "Pengguna RushTune" }
                RushThemeState.update(ctx, profileName = n)
                scope.launch { EngineApi.saveProfile(n) }
                status = "Profil disimpan sebagai \"$n\"."
            }, modifier = Modifier.fillMaxWidth())
        }

        FeatureCard("Login YouTube Music / Google") {
            Text("Sinkronkan riwayat, rekomendasi, dan akun Google Anda.", color = RushColors.Muted, fontSize = 12.sp)
            Spacer(Modifier.height(10.dp))
            PrimaryButton("Buka Login Google / YT Music", onClick = onOpenYtLogin, modifier = Modifier.fillMaxWidth())
        }

        FeatureCard("Koneksi Spotify") {
            Text("Tempel cookie/token Spotify atau gunakan impor playlist langsung.", color = RushColors.Muted, fontSize = 12.sp)
            Spacer(Modifier.height(8.dp))
            FeatureInput(spToken, { spToken = it }, "Token / sp_dc cookie Spotify...")
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PrimaryButton("Simpan Token", onClick = {
                    if (spToken.isNotBlank()) {
                        scope.launch {
                            val ok = EngineApi.saveSpotifyAuth(spToken)
                            status = if (ok) "Koneksi Spotify disimpan!" else "Gagal menyimpan token Spotify."
                        }
                    }
                }, modifier = Modifier.weight(1f))
                PillChip("Impor Playlist", true, onClick = onOpenImport)
            }
        }

        if (status != null) {
            Text(status ?: "", color = RushColors.Green, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}
