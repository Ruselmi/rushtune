package com.aster.music.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameMillis
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlin.math.sin

private val lyricsCache = mutableMapOf<String, LyricsDoc?>()

/** Menahan sentuhan agar tidak tembus ke layar di bawah overlay. */
private fun Modifier.blockTouches(): Modifier = pointerInput(Unit) { detectTapGestures { } }

// ============================================================================
// FULL PLAYER (overlay layar penuh, slide-up)
// ============================================================================

@Composable
fun NowPlayingScreen(
    holder: PlaybackHolder,
    onClose: () -> Unit,
    onOpenLyrics: () -> Unit,
    onOpenQueue: () -> Unit,
    onOpenWebUi: () -> Unit
) {
    val track = holder.track
    if (track == null) {
        Column(
            modifier = Modifier.fillMaxSize().blockTouches().background(RushColors.Bg).statusBarsPadding().navigationBarsPadding(),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Row(Modifier.fillMaxWidth().padding(10.dp)) {
                IconBtn(RushtifyIcons.ChevronDown, onClose, size = 42.dp, contentDescription = "Tutup")
            }
            Spacer(Modifier.weight(1f))
            EmptyState("Belum ada lagu diputar", "Pilih lagu dari Beranda, Cari, atau Koleksi")
            Spacer(Modifier.weight(1f))
        }
        return
    }

    val accent by animateColorAsState(
        targetValue = trackAccent(track),
        animationSpec = tween(RushMotion.dur(480), easing = FastOutSlowInEasing),
        label = "accent"
    )
    val coverAnim = remember { Animatable(if (RushMotion.reduced) 1f else 0f) }
    LaunchedEffect(track.key) {
        if (RushMotion.reduced) {
            coverAnim.snapTo(1f)
        } else {
            coverAnim.snapTo(0f)
            coverAnim.animateTo(1f, tween(420, easing = FastOutSlowInEasing))
        }
    }

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .blockTouches()
            .background(RushColors.Bg)
            .background(
                Brush.verticalGradient(
                    0f to accent.copy(alpha = 0.62f),
                    0.42f to Color(0xFF0E1013),
                    0.78f to RushColors.Bg,
                    1f to RushColors.Bg
                )
            )
    ) {
        val cover = (minOf(maxWidth - 60.dp, maxHeight * 0.46f)).coerceAtLeast(110.dp)
        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
                .padding(horizontal = 22.dp, vertical = 6.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            // Bar atas
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                IconBtn(RushtifyIcons.ChevronDown, onClose, size = 42.dp, iconSize = 22.dp, contentDescription = "Tutup pemutar")
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("SEDANG DIPUTAR", color = RushColors.Text2, fontSize = 10.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 1.4.sp)
                    val q = holder.queue
                    if (holder.index >= 0 && q.isNotEmpty()) {
                        Spacer(Modifier.height(2.dp))
                        Text("Antrean ${holder.index + 1}/${q.size}", color = RushColors.Muted, fontSize = 11.sp)
                    }
                }
                IconBtn(RushtifyIcons.Globe, onOpenWebUi, size = 42.dp, iconSize = 19.dp, tint = RushColors.Text2, contentDescription = "Buka UI Lengkap (Web)")
            }

            Spacer(Modifier.weight(1f))

            // Cover besar dengan animasi fade + scale saat lagu berganti
            Box(
                modifier = Modifier
                    .size(cover)
                    .graphicsLayer {
                        alpha = coverAnim.value
                        val s = 0.93f + 0.07f * coverAnim.value
                        scaleX = s
                        scaleY = s
                    }
            ) {
                CoverArt(
                    url = track.thumbnail,
                    key = track.id.ifBlank { track.title },
                    modifier = Modifier.fillMaxSize().border(1.dp, RushColors.Line, RoundedCornerShape(14.dp)),
                    corner = 14.dp
                )
            }

            Spacer(Modifier.height(22.dp))

            // Judul + artis + tombol Favorit nyata
            val isFav = holder.isFavorite(track)
            val playerScope = rememberCoroutineScope()
            var dlStatus by remember(track.key) { mutableStateOf<String?>(null) }
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(
                        text = track.title,
                        color = RushColors.Text,
                        fontSize = 21.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = (-0.3).sp,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = dlStatus ?: track.artist,
                        color = if (dlStatus != null) RushColors.Green else RushColors.Text2,
                        fontSize = 14.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Spacer(Modifier.width(8.dp))
                IconBtn(
                    icon = if (isFav) RushtifyIcons.HeartFilled else RushtifyIcons.Heart,
                    onClick = { holder.toggleFavorite(track) },
                    size = 42.dp,
                    iconSize = 22.dp,
                    tint = if (isFav) RushColors.Red else RushColors.Text2,
                    bg = Color(0x14FFFFFF),
                    contentDescription = "Favorit"
                )
                Spacer(Modifier.width(6.dp))
                IconBtn(
                    icon = RushtifyIcons.Downloads,
                    onClick = {
                        dlStatus = "Mengunduh..."
                        playerScope.launch {
                            val ok = EngineApi.downloadTrack(track)
                            dlStatus = if (ok) "Tersimpan offline" else "Gagal mengunduh"
                        }
                    },
                    size = 42.dp,
                    iconSize = 20.dp,
                    tint = RushColors.Text2,
                    bg = Color(0x14FFFFFF),
                    contentDescription = "Unduh"
                )
            }

            Spacer(Modifier.height(10.dp))

            // Progres + waktu
            val totalMs = if (holder.durationMs > 0) holder.durationMs else trackDurationMs(track)
            var drag by remember(track.key) { mutableStateOf<Float?>(null) }
            val rangeMax = totalMs.coerceAtLeast(1000L).toFloat()
            val shownPos = (drag ?: holder.positionMs.toFloat()).coerceIn(0f, rangeMax)
            Slider(
                value = shownPos,
                valueRange = 0f..rangeMax,
                onValueChange = { drag = it },
                onValueChangeFinished = {
                    drag?.let { holder.seekTo(it.toLong()) }
                    drag = null
                },
                colors = SliderDefaults.colors(
                    thumbColor = RushColors.Text,
                    activeTrackColor = RushColors.Text,
                    inactiveTrackColor = Color(0x2EFFFFFF),
                    activeTickColor = Color.Transparent,
                    inactiveTickColor = Color.Transparent
                ),
                modifier = Modifier.fillMaxWidth()
            )
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(EngineApi.formatTime(shownPos.toLong()), color = RushColors.Muted, fontSize = 11.sp, modifier = Modifier.weight(1f))
                Text(if (totalMs > 0) EngineApi.formatTime(totalMs) else "--:--", color = RushColors.Muted, fontSize = 11.sp)
            }

            val err = holder.error
            if (err != null) {
                Spacer(Modifier.height(8.dp))
                Text(
                    text = err,
                    color = RushColors.Text2,
                    fontSize = 11.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    textAlign = TextAlign.Center,
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .background(Color(0x14FFFFFF))
                        .padding(horizontal = 12.dp, vertical = 7.dp)
                )
            }

            Spacer(Modifier.height(8.dp))

            // Kontrol utama: shuffle · prev · play · next · repeat
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceEvenly
            ) {
                IconBtn(
                    icon = RushtifyIcons.Shuffle,
                    onClick = { holder.toggleShuffle() },
                    size = 44.dp,
                    iconSize = 19.dp,
                    tint = if (holder.shuffle) RushColors.Green else RushColors.Text2,
                    contentDescription = "Acak"
                )
                IconBtn(
                    icon = RushtifyIcons.Prev,
                    onClick = { holder.prev() },
                    size = 48.dp,
                    iconSize = 24.dp,
                    contentDescription = "Sebelumnya"
                )
                Box(
                    modifier = Modifier
                        .size(66.dp)
                        .clip(CircleShape)
                        .background(RushColors.Green)
                        .clickable { holder.toggle() },
                    contentAlignment = Alignment.Center
                ) {
                    if (holder.buffering && holder.playWhenReady) {
                        EqualizerBars(playing = true, color = RushColors.OnGreen, height = 18.dp, barWidth = 3.dp)
                    } else {
                        Icon(
                            imageVector = if (holder.playing) RushtifyIcons.Pause else RushtifyIcons.Play,
                            contentDescription = if (holder.playing) "Jeda" else "Putar",
                            tint = RushColors.OnGreen,
                            modifier = Modifier.size(30.dp)
                        )
                    }
                }
                IconBtn(
                    icon = RushtifyIcons.Next,
                    onClick = { holder.next() },
                    size = 48.dp,
                    iconSize = 24.dp,
                    contentDescription = "Berikutnya"
                )
                Box(contentAlignment = Alignment.Center) {
                    IconBtn(
                        icon = RushtifyIcons.Repeat,
                        onClick = { holder.cycleRepeat() },
                        size = 44.dp,
                        iconSize = 19.dp,
                        tint = if (holder.repeatMode != "off") RushColors.Green else RushColors.Text2,
                        contentDescription = "Ulangi"
                    )
                    if (holder.repeatMode == "one") {
                        Text(
                            "1",
                            color = RushColors.Green,
                            fontSize = 8.sp,
                            fontWeight = FontWeight.Black,
                            modifier = Modifier
                                .padding(top = 12.dp, start = 12.dp)
                                .clip(CircleShape)
                                .background(RushColors.Bg)
                                .padding(horizontal = 3.dp)
                        )
                    }
                }
            }

            Spacer(Modifier.height(16.dp))

            // Tombol sekunder: Lirik & Antrean
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                SecondaryPill(
                    icon = RushtifyIcons.Lyrics,
                    label = "Lirik",
                    modifier = Modifier.weight(1f),
                    onClick = onOpenLyrics
                )
                SecondaryPill(
                    icon = RushtifyIcons.Queue,
                    label = if (holder.queue.isNotEmpty()) "Antrean · ${holder.queue.size}" else "Antrean",
                    modifier = Modifier.weight(1f),
                    onClick = onOpenQueue
                )
            }

            Spacer(Modifier.weight(0.6f))
        }
    }
}

@Composable
private fun SecondaryPill(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Row(
        modifier = modifier
            .height(44.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(Color(0x14FFFFFF))
            .border(1.dp, RushColors.Line, RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center
    ) {
        Icon(icon, null, tint = RushColors.Text2, modifier = Modifier.size(16.dp))
        Spacer(Modifier.width(7.dp))
        Text(label, color = RushColors.Text, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
    }
}

// ============================================================================
// ANTREAN
// ============================================================================

@Composable
fun QueueScreen(
    holder: PlaybackHolder,
    onClose: () -> Unit
) {
    val list = holder.queue
    val state = rememberLazyListState()
    LaunchedEffect(Unit) {
        if (holder.index > 0) {
            state.scrollToItem((holder.index - 1).coerceAtLeast(0))
        }
    }
    val accent = trackAccent(holder.track)
    Box(
        modifier = Modifier
            .fillMaxSize()
            .blockTouches()
            .background(RushColors.Bg)
            .background(Brush.verticalGradient(0f to accent.copy(alpha = 0.35f), 0.35f to RushColors.Bg, 1f to RushColors.Bg))
    ) {
        Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(start = 8.dp, end = 16.dp, top = 6.dp, bottom = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconBtn(RushtifyIcons.ChevronDown, onClose, size = 42.dp, iconSize = 22.dp, contentDescription = "Tutup antrean")
                Spacer(Modifier.width(4.dp))
                Column(Modifier.weight(1f)) {
                    Text("Antrean", color = RushColors.Text, fontSize = 20.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.3).sp)
                    Text(
                        if (list.isNotEmpty() && holder.index >= 0) "${list.size} lagu · diputar ${holder.index + 1}" else "Belum ada lagu",
                        color = RushColors.Muted,
                        fontSize = 12.sp
                    )
                }
            }
            if (list.isEmpty()) {
                EmptyState("Antrean kosong", "Putar lagu dari Beranda, Cari, atau Koleksi")
            } else {
                LazyColumn(
                    state = state,
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = 12.dp, end = 12.dp, top = 6.dp, bottom = 24.dp)
                ) {
                    itemsIndexed(list, key = { i, t -> "q:${t.key}:$i" }) { i, t ->
                        val active = i == holder.index
                        TrackRow(
                            track = t,
                            onClick = { holder.playAt(i) },
                            active = active,
                            leading = {
                                if (active) {
                                    EqualizerBars(playing = holder.playing, height = 13.dp, barWidth = 2.5.dp)
                                } else {
                                    Text("${i + 1}", color = RushColors.Muted, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                }
                            },
                            trailing = {
                                if (active) {
                                    Text("Diputar", color = RushColors.Green, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                                } else {
                                    val label = trackDurationLabel(t)
                                    if (label.isNotEmpty()) Text(label, color = RushColors.Muted, fontSize = 12.sp)
                                }
                            }
                        )
                    }
                }
            }
        }
    }
}

// ============================================================================
// LIRIK SINKRON (karaoke kata-per-kata)
// ============================================================================

@Composable
fun LyricsScreen(
    holder: PlaybackHolder,
    onClose: () -> Unit,
    onOpenQueue: () -> Unit,
    showGear: Boolean = true
) {
    val track = holder.track
    if (track == null) {
        Column(
            modifier = Modifier.fillMaxSize().blockTouches().background(RushColors.Bg).statusBarsPadding().navigationBarsPadding(),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Row(Modifier.fillMaxWidth().padding(10.dp)) {
                IconBtn(RushtifyIcons.ChevronDown, onClose, size = 42.dp, contentDescription = "Tutup lirik")
            }
            Spacer(Modifier.weight(1f))
            EmptyState("Belum ada lagu diputar", "Pilih lagu untuk melihat lirik sinkron")
            Spacer(Modifier.weight(1f))
        }
        return
    }

    val key = track.key
    var doc by remember(key) { mutableStateOf<LyricsDoc?>(null) }
    var loaded by remember(key) { mutableStateOf(lyricsCache.containsKey(key)) }
    var error by remember(key) { mutableStateOf<String?>(null) }
    LaunchedEffect(key) {
        if (lyricsCache.containsKey(key)) {
            doc = lyricsCache[key]
            loaded = true
            return@LaunchedEffect
        }
        try {
            val d = EngineApi.lyrics(track)
            lyricsCache[key] = d
            if (lyricsCache.size > 24) lyricsCache.keys.firstOrNull()?.let { lyricsCache.remove(it) }
            doc = d
        } catch (e: CancellationException) {
            throw e
        } catch (t: Throwable) {
            error = t.message ?: "Lirik gagal dimuat"
            doc = null
        }
        loaded = true
    }

    val accent by animateColorAsState(
        targetValue = trackAccent(track),
        animationSpec = tween(RushMotion.dur(480), easing = FastOutSlowInEasing),
        label = "lyricAccent"
    )

    val ctx = LocalContext.current
    DisposableEffect(Unit) {
        holder.setHighPrecisionSync(true)
        onDispose { holder.setHighPrecisionSync(false) }
    }
    var showSettings by remember { mutableStateOf(false) }
    var stageMode by remember { mutableStateOf(false) }
    var actorChordMode by remember { mutableStateOf(false) }
    var chordKey by remember(key) { mutableStateOf("") }
    var chordList by remember(key) { mutableStateOf<List<String>>(emptyList()) }
    var transpose by remember(key) { mutableStateOf(0) }
    var showTranslate by remember { mutableStateOf(false) }
    var translatedLines by remember(key) { mutableStateOf<List<String>>(emptyList()) }
    var showRoman by remember { mutableStateOf(true) }
    val lyricScope = rememberCoroutineScope()
    val bright = LyricSettings.bgBrightness / 100f
    val bg = LyricSettings.bgMode

    fun transposeChordName(raw: String, semi: Int): String {
        if (semi == 0 || raw.isBlank()) return raw
        val notes = listOf("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")
        val flatMap = mapOf("Db" to "C#", "Eb" to "D#", "Gb" to "F#", "Ab" to "G#", "Bb" to "A#")
        val m = Regex("^([A-G][#b]?)(.*)$").matchEntire(raw.trim()) ?: return raw
        val root = flatMap[m.groupValues[1]] ?: m.groupValues[1]
        val suffix = m.groupValues[2]
        val idx = notes.indexOf(root)
        if (idx < 0) return raw
        val next = (idx + semi % 12 + 12) % 12
        return notes[next] + suffix
    }

    Box(modifier = Modifier.fillMaxSize().blockTouches().background(RushColors.Bg)) {
        when (bg) {
            "blur" -> {
                CoverArt(
                    url = track.thumbnail,
                    key = track.id.ifBlank { track.title },
                    corner = 0.dp,
                    modifier = Modifier.fillMaxSize().graphicsLayer { alpha = 0.34f * bright }
                )
                Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0f to Color(0x99000000), 0.45f to Color(0xD90B0C0E), 1f to RushColors.Bg)))
            }
            "oled" -> Unit
            else -> {
                val brush = when (bg) {
                    "aurora" -> Brush.verticalGradient(
                        0f to Color(0xFF7C3AED).copy(alpha = 0.46f * bright),
                        0.30f to Color(0xFF10B981).copy(alpha = 0.24f * bright),
                        0.62f to Color(0xFF08090A),
                        1f to Color(0xFF050607)
                    )
                    "sunset" -> Brush.verticalGradient(
                        0f to Color(0xFFFF7A18).copy(alpha = 0.48f * bright),
                        0.30f to Color(0xFFD9267A).copy(alpha = 0.32f * bright),
                        0.64f to Color(0xFF08090A),
                        1f to Color(0xFF050607)
                    )
                    else -> Brush.verticalGradient(
                        0f to accent.copy(alpha = 0.34f * bright),
                        0.30f to Color(0xFF08090A),
                        1f to Color(0xFF050607)
                    )
                }
                Box(Modifier.fillMaxSize().background(brush))
            }
        }
        Column(Modifier.fillMaxSize().statusBarsPadding()) {
            // Bar atas: tutup + pengaturan lirik + antrean
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 2.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconBtn(RushtifyIcons.ChevronDown, onClose, size = 42.dp, iconSize = 22.dp, contentDescription = "Kembali ke pemutar")
                Spacer(Modifier.weight(1f))
                if (showGear) IconBtn(RushtifyIcons.Settings, { showSettings = true }, size = 42.dp, iconSize = 19.dp, tint = RushColors.Text2, contentDescription = "Pengaturan lirik")
                IconBtn(RushtifyIcons.Queue, onOpenQueue, size = 42.dp, iconSize = 19.dp, tint = RushColors.Text2, contentDescription = "Antrean")
            }

            val d = doc
            if (!loaded) {
                LoadingBlock(Modifier.padding(top = 24.dp))
                return@Column
            }

            // Header lagu: cover kecil, judul, artis, pil sumber lirik (disembunyikan di mode Fokus Karaoke)
            if (LyricSettings.viewMode != "focus") {
            Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                val coverAnim = remember(key) { Animatable(if (RushMotion.reduced) 1f else 0f) }
                LaunchedEffect(key) {
                    if (RushMotion.reduced) coverAnim.snapTo(1f) else {
                        coverAnim.snapTo(0f)
                        coverAnim.animateTo(1f, tween(360, easing = FastOutSlowInEasing))
                    }
                }
                CoverArt(
                    url = track.thumbnail,
                    key = track.id.ifBlank { track.title },
                    corner = 12.dp,
                    modifier = Modifier
                        .size(76.dp)
                        .graphicsLayer {
                            alpha = coverAnim.value
                            val s = 0.9f + 0.1f * coverAnim.value
                            scaleX = s
                            scaleY = s
                        }
                        .border(1.dp, RushColors.Line, RoundedCornerShape(12.dp))
                )
                Spacer(Modifier.height(10.dp))
                Text(
                    text = track.title,
                    color = RushColors.Text,
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold,
                    textAlign = TextAlign.Center,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
                Spacer(Modifier.height(2.dp))
                Text(track.artist, color = RushColors.Muted, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center)
                Spacer(Modifier.height(10.dp))
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(Color(0x14FFFFFF))
                        .border(1.dp, RushColors.Line, RoundedCornerShape(999.dp))
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Box(Modifier.size(6.dp).clip(CircleShape).background(RushColors.Green))
                    Spacer(Modifier.width(7.dp))
                    Text(
                        "Sumber: ${d?.provider ?: "Otomatis"}",
                        color = RushColors.Text2,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    if (d != null && d.wordSynced) {
                        Spacer(Modifier.width(7.dp))
                        Text("Karaoke", color = RushColors.Green, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
            }

            if (LyricSettings.viewMode == "focus") {
                Spacer(Modifier.height(6.dp))
            }

            // Bar mode lirik: Panggung · Aktor/Kord · Terjemahkan · Frase
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                PillChip("Panggung", stageMode) { stageMode = !stageMode }
                PillChip("Kord / Aktor", actorChordMode) {
                    actorChordMode = !actorChordMode
                    if (actorChordMode && chordList.isEmpty()) {
                        lyricScope.launch {
                            val obj = EngineApi.fetchChords(track.title, track.artist)
                            if (obj != null) {
                                chordKey = obj.optString("key", "")
                                val arr = obj.optJSONArray("chords")
                                if (arr != null) {
                                    chordList = (0 until minOf(arr.length(), 16)).mapNotNull { i ->
                                        val c = arr.optJSONObject(i)?.optString("chord", "")?.ifBlank { arr.optString(i, "") }
                                            ?: arr.optString(i, "")
                                        c.takeIf { it.isNotBlank() }
                                    }.distinct()
                                }
                            }
                        }
                    }
                }
                PillChip("Terjemahkan", showTranslate) {
                    showTranslate = !showTranslate
                    val srcLines = d?.lines?.map { it.text }.orEmpty()
                    if (showTranslate && translatedLines.isEmpty() && srcLines.isNotEmpty()) {
                        lyricScope.launch {
                            translatedLines = EngineApi.translateTexts(srcLines.take(40), RushThemeState.translateLang)
                        }
                    }
                }
                PillChip("Frase", showRoman) { showRoman = !showRoman }
                PillChip("-0.5s", false) { LyricSettings.update(ctx, syncOffsetMs = (LyricSettings.syncOffsetMs - 500L).coerceAtLeast(-2000L)) }
                PillChip("${if (LyricSettings.syncOffsetMs > 0) "+" else ""}${LyricSettings.syncOffsetMs / 1000.0}s", LyricSettings.syncOffsetMs != 0L) {
                    LyricSettings.update(ctx, syncOffsetMs = 0L)
                }
                PillChip("+0.5s", false) { LyricSettings.update(ctx, syncOffsetMs = (LyricSettings.syncOffsetMs + 500L).coerceAtMost(2000L)) }
            }

            if (actorChordMode) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState())
                        .padding(horizontal = 16.dp, vertical = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        "Transpose: ${if (transpose > 0) "+" else ""}$transpose",
                        color = RushColors.Green,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.Bold
                    )
                    PillChip("-", false) { transpose = (transpose - 1).coerceAtLeast(-6) }
                    PillChip("0", transpose == 0) { transpose = 0 }
                    PillChip("+", false) { transpose = (transpose + 1).coerceAtMost(6) }
                    if (chordKey.isNotBlank()) {
                        Text("Nada: ${transposeChordName(chordKey, transpose)}", color = RushColors.Text2, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                    if (chordList.isEmpty()) {
                        Text("Kord otomatis sedang dicari / belum tersedia", color = RushColors.Muted, fontSize = 11.sp)
                    } else {
                        chordList.forEach { ch ->
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(RushColors.Green.copy(alpha = 0.16f))
                                    .border(1.dp, RushColors.Green.copy(alpha = 0.45f), RoundedCornerShape(8.dp))
                                    .padding(horizontal = 9.dp, vertical = 4.dp)
                            ) {
                                Text(transposeChordName(ch, transpose), color = RushColors.Green, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }

            if (stageMode && !d?.lines.isNullOrEmpty()) {
                val stagePos = (rememberLyricPosition(holder) - LyricSettings.syncOffsetMs).coerceAtLeast(0L)
                val curIdx = indexOfActiveLine(d!!.lines, stagePos).coerceIn(0, d.lines.size - 1)
                val activeLine = d.lines.getOrNull(curIdx)
                val prevLine = d.lines.getOrNull(curIdx - 1)
                val nextLine = d.lines.getOrNull(curIdx + 1)
                Column(
                    modifier = Modifier.weight(1f).fillMaxWidth().padding(horizontal = 24.dp),
                    verticalArrangement = Arrangement.Center,
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    if (prevLine != null) {
                        Text(prevLine.text, color = RushColors.Muted.copy(alpha = 0.55f), fontSize = 16.sp, textAlign = TextAlign.Center)
                        Spacer(Modifier.height(14.dp))
                    }
                    Text(
                        activeLine?.text.orEmpty(),
                        color = RushColors.Text,
                        fontSize = 30.sp,
                        fontWeight = FontWeight.Black,
                        lineHeight = 38.sp,
                        textAlign = TextAlign.Center
                    )
                    if (showRoman && !activeLine?.roman.isNullOrBlank()) {
                        Spacer(Modifier.height(6.dp))
                        Text(activeLine?.roman.orEmpty(), color = RushColors.Green.copy(alpha = 0.85f), fontSize = 14.sp, textAlign = TextAlign.Center)
                    }
                    if (showTranslate) {
                        val tr = translatedLines.getOrNull(curIdx).orEmpty().ifBlank { activeLine?.translation.orEmpty() }
                        if (tr.isNotBlank()) {
                            Spacer(Modifier.height(6.dp))
                            Text(tr, color = RushColors.Text2, fontSize = 15.sp, fontStyle = FontStyle.Italic, textAlign = TextAlign.Center)
                        }
                    }
                    if (nextLine != null) {
                        Spacer(Modifier.height(16.dp))
                        Text(nextLine.text, color = RushColors.Text2.copy(alpha = 0.65f), fontSize = 17.sp, textAlign = TextAlign.Center)
                    }
                }
                return@Column
            }
            val lines = d?.lines ?: emptyList()
            if (lines.isEmpty()) {
                Column(
                    modifier = Modifier.fillMaxSize().padding(horizontal = 28.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center
                ) {
                    Box(
                        modifier = Modifier.size(86.dp).clip(CircleShape).background(Color(0x14FFFFFF)).border(1.dp, RushColors.Line, CircleShape),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(RushtifyIcons.Lyrics, null, tint = RushColors.Green, modifier = Modifier.size(34.dp))
                    }
                    Spacer(Modifier.height(16.dp))
                    Text("Lagu Tanpa Lirik", color = RushColors.Text, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(5.dp))
                    Text(
                        if (error != null) "Lirik belum tersedia atau gagal dimuat untuk lagu ini" else "Lirik belum tersedia untuk lagu ini",
                        color = RushColors.Muted,
                        fontSize = 12.sp,
                        textAlign = TextAlign.Center
                    )
                    Spacer(Modifier.height(18.dp))
                    Row(
                        modifier = Modifier
                            .size(52.dp)
                            .clip(CircleShape)
                            .background(RushColors.Green)
                            .clickable { holder.toggle() },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center
                    ) {
                        Icon(
                            if (holder.playing) RushtifyIcons.Pause else RushtifyIcons.Play,
                            contentDescription = "Putar",
                            tint = RushColors.OnGreen,
                            modifier = Modifier.size(22.dp)
                        )
                    }
                }
                return@Column
            }

            LyricsStream(
                holder = holder,
                lines = lines,
                wordSynced = d?.wordSynced == true,
                modifier = Modifier.fillMaxSize()
            )
        }
        if (showSettings && showGear) {
            LyricsSettingsPanel(onClose = { showSettings = false })
        }
    }
}

@Composable
private fun rememberLyricPosition(holder: PlaybackHolder): Long {
    val anchor = holder.positionMs
    val playing = holder.playing
    var pos by remember { mutableStateOf(anchor) }
    LaunchedEffect(anchor, playing) {
        pos = anchor
        if (!playing || RushMotion.reduced) return@LaunchedEffect
        var last = 0L
        while (true) {
            withFrameMillis { frame ->
                if (last != 0L) {
                    val step = (frame - last).coerceIn(0L, 64L)
                    val next = pos + step
                    // Jaga interpolasi tetap dekat dengan posisi ExoPlayer asli
                    pos = next.coerceAtMost(anchor + 500L)
                }
                last = frame
            }
        }
    }
    return pos
}

/** Warna kata sesuai gaya animasi; raw = progres 0..1 selama kata dinyanyikan. */
private fun karaokeWordColor(style: String, raw: Float, reduced: Boolean): Color {
    val unsung = Color(0xCCFFFFFF)
    if (reduced) return if (raw >= 1f) RushColors.Green else unsung
    return when (style) {
        "apple" -> {
            // Apple Music: mulai memudar ke hijau di 55% durasi kata, halus.
            val p = ((raw - 0.55f) / 0.45f).coerceIn(0f, 1f)
            lerp(unsung, RushColors.Green, p)
        }
        "braccato" -> {
            // Braccato: pop suku kata (warna cepat + skala kata di LyricLineView).
            val p = 1f - (1f - raw) * (1f - raw)
            lerp(unsung, RushColors.Green, p)
        }
        "expressive" -> {
            // M3 Expressive: gradien hidup cyan -> hijau mengikuti progres kata.
            val p = 1f - (1f - raw) * (1f - raw)
            lerp(unsung, lerp(Color(0xFF22D3EE), Color(0xFF7CF5A0), raw), p)
        }
        "glow" -> {
            // Neon Glow: warna + bayangan hijau menyala (lihat LyricLineView).
            val p = 1f - (1f - raw) * (1f - raw) * (1f - raw)
            lerp(unsung, RushColors.Green, p)
        }
        else -> {
            // Karaoke Word Sweep: menyapu dari 30% durasi kata.
            val p = ((raw - 0.30f) / 0.70f).coerceIn(0f, 1f)
            lerp(unsung, RushColors.Green, p)
        }
    }
}

@Composable
private fun LyricsStream(
    holder: PlaybackHolder,
    lines: List<LyricLine>,
    wordSynced: Boolean,
    modifier: Modifier = Modifier
) {
    val listState = rememberLazyListState()
    val posMs = (rememberLyricPosition(holder) - LyricSettings.syncOffsetMs).coerceAtLeast(0L)
    val current = indexOfActiveLine(lines, posMs).coerceIn(0, lines.size - 1)
    val currentTime = lines[current].time
    val focus = LyricSettings.viewMode == "focus"
    val align = when (LyricSettings.alignment) {
        "center" -> TextAlign.Center
        "right" -> TextAlign.Right
        else -> TextAlign.Left
    }

    if (focus) {
        // Fokus Karaoke: 3 baris (sebelumnya, aktif, berikutnya) skala besar di tengah layar.
        val from = (current - 1).coerceAtLeast(0)
        val to = (current + 1).coerceAtMost(lines.size - 1)
        Column(
            modifier = modifier.navigationBarsPadding().padding(horizontal = 26.dp),
            verticalArrangement = Arrangement.Center
        ) {
            for (i in from..to) {
                LyricLineView(
                    line = lines[i],
                    state = if (i < current) 0 else if (i == current) 1 else 2,
                    posMs = posMs,
                    wordSynced = wordSynced,
                    align = align,
                    fontScale = 1.3f
                )
                if (i != to) Spacer(Modifier.height(22.dp))
            }
        }
        return
    }

    // Auto-scroll saat baris aktif berganti (baris aktif berada di sepertiga atas).
    LaunchedEffect(currentTime, LyricSettings.scrollSpeed) {
        val target = (current - 1).coerceIn(0, lines.size - 1)
        if (RushMotion.reduced || LyricSettings.scrollSpeed == "instant") listState.scrollToItem(target)
        else listState.animateScrollToItem(target)
    }

    LazyColumn(
        state = listState,
        modifier = modifier.navigationBarsPadding(),
        contentPadding = PaddingValues(start = 26.dp, end = 26.dp, top = 24.dp, bottom = 190.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp)
    ) {
        itemsIndexed(lines, key = { i, _ -> "ly:$i" }) { i, line ->
            LyricLineView(
                line = line,
                state = if (i < current) 0 else if (i == current) 1 else 2,
                posMs = posMs,
                wordSynced = wordSynced,
                align = align
            )
        }
    }
}

private fun indexOfActiveLine(lines: List<LyricLine>, posMs: Long): Int {
    var idx = 0
    for (i in lines.indices) {
        if (lines[i].time <= posMs + 150L) idx = i else break
    }
    return idx
}

/** Baris romanisasi / terjemahan (bila tersedia dan diaktifkan di Pengaturan Lirik). */
@Composable
private fun LyricSubtitles(line: LyricLine, active: Boolean, align: TextAlign, activeSp: Float) {
    if (LyricSettings.showRoman && line.roman.isNotBlank()) {
        val sz = (activeSp * 0.62f).coerceAtLeast(11f)
        Text(
            text = line.roman,
            color = if (active) Color(0xCCB7BCC2) else Color(0x80B7BCC2),
            fontSize = sz.sp,
            fontStyle = FontStyle.Italic,
            lineHeight = (sz * 1.35f).sp,
            textAlign = align,
            modifier = Modifier.fillMaxWidth().padding(top = 4.dp)
        )
    }
    if (LyricSettings.showTrans && line.translation.isNotBlank()) {
        val sz = (activeSp * 0.64f).coerceAtLeast(11f)
        Text(
            text = line.translation,
            color = if (active) Color(0xDDB7BCC2) else Color(0x80B7BCC2),
            fontSize = sz.sp,
            fontWeight = FontWeight.Medium,
            lineHeight = (sz * 1.38f).sp,
            textAlign = align,
            modifier = Modifier.fillMaxWidth().padding(top = 3.dp)
        )
    }
}

/**
 * Satu baris lirik.
 *  - state 0 = sudah lewat (redup), 1 = aktif, 2 = akan datang.
 *  Baris aktif memakai gaya animasi per kata dari Pengaturan Lirik (8 gaya).
 */
@Composable
private fun LyricLineView(
    line: LyricLine,
    state: Int,
    posMs: Long,
    wordSynced: Boolean,
    align: TextAlign,
    fontScale: Float = 1f
) {
    val style = LyricSettings.animStyle
    val weight = FontWeight(LyricSettings.fontWeight)
    val activeSp = (LyricSettings.fontSize * fontScale).coerceIn(14f, 48f)
    val spacing = LyricSettings.lineSpacing / 100f
    val reduced = RushMotion.reduced || RushThemeState.powerSave
    val plain = line.text.ifBlank { line.words.joinToString(" ") { it.word } }

    if (state == 1) {
        val wordStyled = line.words.isNotEmpty() && wordSynced &&
            (style == "karaoke" || style == "apple" || style == "braccato" || style == "expressive" || style == "glow" || style == "simple")
        val text: AnnotatedString = if (wordStyled) {
            buildAnnotatedString {
                val words = line.words
                for (j in words.indices) {
                    val w = words[j]
                    val spanMs = (w.end - w.start).coerceAtLeast(1L)
                    val raw = ((posMs - w.start).toFloat() / spanMs).coerceIn(0f, 1f)
                    val color = if (style == "simple") {
                        if (w.start <= posMs) RushColors.Green else Color(0xCCFFFFFF)
                    } else {
                        karaokeWordColor(style, raw, reduced)
                    }
                    val sizeMul = if (style == "braccato" && !reduced) {
                        val pop = if (w.start <= posMs && posMs <= w.end) sin(raw * Math.PI).toFloat() else 0f
                        1f + 0.16f * pop
                    } else 1f
                    val shadow = if (style == "glow" && !reduced && raw > 0.04f) {
                        Shadow(RushColors.Green.copy(alpha = 0.9f * raw), Offset(0f, 0f), 16f)
                    } else null
                    withStyle(
                        SpanStyle(
                            color = color,
                            fontWeight = weight,
                            fontSize = (activeSp * sizeMul).sp,
                            shadow = shadow
                        )
                    ) {
                        append(w.word)
                    }
                    if (j != words.lastIndex && !w.word.endsWith(" ") && !words[j + 1].word.startsWith(" ") &&
                        !words[j + 1].word.startsWith(",") && !words[j + 1].word.startsWith(".") &&
                        !words[j + 1].word.startsWith("!") && !words[j + 1].word.startsWith("?")
                    ) {
                        append(" ")
                    }
                }
            }
        } else {
            buildAnnotatedString { append(plain) }
        }
        Text(
            text = text,
            color = RushColors.Text,
            fontSize = activeSp.sp,
            fontWeight = weight,
            lineHeight = (activeSp * spacing).sp,
            textAlign = align,
            modifier = Modifier.fillMaxWidth()
        )
        LyricSubtitles(line, active = true, align = align, activeSp = activeSp)
    } else {
        val past = state == 0
        val otherSp = (activeSp * 0.82f).coerceAtLeast(13f)
        Text(
            text = plain,
            color = if (past) Color(0x59FFFFFF) else Color(0x99FFFFFF),
            fontSize = otherSp.sp,
            fontWeight = if (past) FontWeight.Medium else FontWeight.SemiBold,
            lineHeight = (otherSp * spacing).sp,
            textAlign = align,
            modifier = Modifier.fillMaxWidth()
        )
        if (!past) LyricSubtitles(line, active = false, align = align, activeSp = activeSp)
    }
}

/** Transisi overlay pemutar/lirik/antrean (hormati reduced-motion). */
@Composable
fun PlayerOverlayHost(
    holder: PlaybackHolder,
    showPlayer: Boolean,
    showLyrics: Boolean,
    showQueue: Boolean,
    onClosePlayer: () -> Unit,
    onOpenLyrics: () -> Unit,
    onOpenQueue: () -> Unit,
    onCloseLyrics: () -> Unit,
    onCloseQueue: () -> Unit,
    onOpenWebUi: () -> Unit,
    simple: Boolean = false
) {
    AnimatedVisibility(
        visible = showPlayer,
        enter = slideInVertically(tween(RushMotion.dur(360), easing = FastOutSlowInEasing)) { it } + fadeIn(tween(RushMotion.dur(220))),
        exit = slideOutVertically(tween(RushMotion.dur(280), easing = FastOutSlowInEasing)) { it } + fadeOut(tween(RushMotion.dur(180)))
    ) {
        Box(Modifier.fillMaxSize().blockTouches()) { NowPlayingScreen(holder, onClosePlayer, onOpenLyrics, onOpenQueue, onOpenWebUi) }
    }
    AnimatedVisibility(
        visible = showQueue,
        enter = slideInHorizontally(tween(RushMotion.dur(320), easing = FastOutSlowInEasing)) { it } + fadeIn(tween(RushMotion.dur(200))),
        exit = slideOutHorizontally(tween(RushMotion.dur(260), easing = FastOutSlowInEasing)) { it } + fadeOut(tween(RushMotion.dur(180)))
    ) {
        Box(Modifier.fillMaxSize().blockTouches()) { QueueScreen(holder, onCloseQueue) }
    }
    AnimatedVisibility(
        visible = showLyrics,
        enter = slideInVertically(tween(RushMotion.dur(360), easing = FastOutSlowInEasing)) { it / 3 } + fadeIn(tween(RushMotion.dur(240))),
        exit = slideOutVertically(tween(RushMotion.dur(280), easing = FastOutSlowInEasing)) { it / 3 } + fadeOut(tween(RushMotion.dur(180)))
    ) {
        Box(Modifier.fillMaxSize().blockTouches()) { LyricsScreen(holder, onCloseLyrics, onOpenQueue, showGear = !simple) }
    }
}
