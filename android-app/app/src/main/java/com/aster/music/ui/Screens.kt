package com.aster.music.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

enum class LibrarySegment(val label: String) {
    Favorites("Favorit"),
    Downloads("Unduhan"),
    Playlists("Playlist"),
    History("Riwayat")
}

private data class QuickPick(
    val label: String,
    val sub: String,
    val icon: ImageVector,
    val colors: List<Color>,
    val onClick: () -> Unit
)

@Composable
private fun QuickPickTile(item: QuickPick, modifier: Modifier = Modifier) {
    Row(
        modifier = modifier
            .height(58.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(Brush.linearGradient(item.colors))
            .clickable(onClick = item.onClick)
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(item.icon, null, tint = RushColors.Text, modifier = Modifier.size(20.dp))
        Spacer(Modifier.width(10.dp))
        Column {
            Text(item.label, color = RushColors.Text, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
            if (item.sub.isNotBlank()) {
                Text(item.sub, color = Color(0xCCFFFFFF), fontSize = 11.sp, maxLines = 1)
            }
        }
    }
}

@Composable
private fun TrackActionSheet(
    track: Track,
    holder: PlaybackHolder,
    onDismiss: () -> Unit,
    onAskAi: (String) -> Unit,
    onToast: (String) -> Unit,
    showAi: Boolean = true
) {
    val scope = rememberCoroutineScope()
    val isFav = holder.isFavorite(track)
    var showPlaylists by remember { mutableStateOf(false) }
    var playlists by remember { mutableStateOf<List<Playlist>>(emptyList()) }
    var newPlaylistName by remember { mutableStateOf("") }

    LaunchedEffect(showPlaylists) {
        if (showPlaylists) {
            try { playlists = EngineApi.playlists() } catch (_: Throwable) {}
        }
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = RushColors.Card,
        titleContentColor = RushColors.Text,
        textContentColor = RushColors.Text2,
        title = {
            Row(verticalAlignment = Alignment.CenterVertically) {
                CoverArt(url = track.thumbnail, key = track.key, modifier = Modifier.size(40.dp), corner = 8.dp)
                Spacer(Modifier.width(10.dp))
                Column {
                    Text(track.title, color = RushColors.Text, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(track.artist, color = RushColors.Muted, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (!showPlaylists) {
                    SheetActionRow(RushtifyIcons.Queue, "Putar Berikutnya") {
                        holder.enqueueNext(track)
                        onToast("Ditambahkan ke antrean berikutnya")
                        onDismiss()
                    }
                    SheetActionRow(
                        if (isFav) RushtifyIcons.HeartFilled else RushtifyIcons.Heart,
                        if (isFav) "Hapus dari Favorit" else "Tambah ke Favorit",
                        tint = if (isFav) RushColors.Red else RushColors.Green
                    ) {
                        holder.toggleFavorite(track)
                        onToast(if (isFav) "Dihapus dari Favorit" else "Ditambahkan ke Favorit")
                        onDismiss()
                    }
                    SheetActionRow(RushtifyIcons.Downloads, "Unduh Offline") {
                        onDismiss()
                        onToast("Mengunduh ${track.title}...")
                        scope.launch {
                            val ok = EngineApi.downloadTrack(track)
                            onToast(if (ok) "Tersimpan offline" else "Gagal mengunduh lagu")
                        }
                    }
                    SheetActionRow(RushtifyIcons.Playlist, "Tambah ke Playlist") {
                        showPlaylists = true
                    }
                    if (showAi) {
                        SheetActionRow(RushtifyIcons.Sparkles, "Tanya AI tentang lagu ini", tint = RushColors.Green) {
                            onDismiss()
                            onAskAi("Jelaskan makna dan beri rekomendasi lagu mirip ${track.title} oleh ${track.artist}")
                        }
                    }
                } else {
                    Text("Pilih atau buat playlist:", color = RushColors.Text, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(8.dp))
                            .background(RushColors.Bg)
                            .border(1.dp, RushColors.Line, RoundedCornerShape(8.dp))
                            .padding(horizontal = 10.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        BasicTextField(
                            value = newPlaylistName,
                            onValueChange = { newPlaylistName = it },
                            singleLine = true,
                            textStyle = TextStyle(color = RushColors.Text, fontSize = 13.sp),
                            cursorBrush = SolidColor(RushColors.Green),
                            modifier = Modifier.weight(1f),
                            decorationBox = { inner ->
                                if (newPlaylistName.isEmpty()) Text("Nama playlist baru...", color = RushColors.Muted, fontSize = 13.sp)
                                inner()
                            }
                        )
                        Text(
                            "Buat",
                            color = RushColors.Green,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier
                                .clickable {
                                    val name = newPlaylistName.trim()
                                    if (name.isNotEmpty()) {
                                        scope.launch {
                                            val pid = EngineApi.createPlaylist(name)
                                            if (pid.isNotBlank()) {
                                                EngineApi.addTrackToPlaylist(pid, track)
                                                onToast("Ditambahkan ke playlist \"$name\"")
                                                onDismiss()
                                            }
                                        }
                                    }
                                }
                                .padding(horizontal = 6.dp, vertical = 4.dp)
                        )
                    }
                    playlists.forEach { p ->
                        SheetActionRow(RushtifyIcons.Playlist, "${p.name} (${p.trackCount} lagu)") {
                            scope.launch {
                                val ok = EngineApi.addTrackToPlaylist(p.id, track)
                                onToast(if (ok) "Ditambahkan ke ${p.name}" else "Gagal menambahkan")
                                onDismiss()
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text("Tutup", color = RushColors.Muted)
            }
        }
    )
}

@Composable
private fun SheetActionRow(
    icon: ImageVector,
    label: String,
    tint: Color = RushColors.Text2,
    onClick: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(RushColors.Bg)
            .border(1.dp, RushColors.Line, RoundedCornerShape(10.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(10.dp))
        Text(label, color = RushColors.Text, fontSize = 13.sp, fontWeight = FontWeight.Medium)
    }
}

// ============================================================================
// BERANDA
// ============================================================================

@Composable
fun HomeScreen(
    holder: PlaybackHolder,
    onOpenSearch: () -> Unit,
    onOpenLibrary: (LibrarySegment) -> Unit,
    onOpenWebUi: () -> Unit,
    onAskAi: (String) -> Unit,
    simple: Boolean = false
) {
    var trends by remember { mutableStateOf<List<Track>?>(null) }
    var charts by remember { mutableStateOf<List<Track>?>(null) }
    var frequent by remember { mutableStateOf<List<Track>>(emptyList()) }
    var suggestions by remember { mutableStateOf<List<Track>>(emptyList()) }
    var favCount by remember { mutableStateOf<Int?>(null) }
    var dlCount by remember { mutableStateOf<Int?>(null) }
    var activeMood by remember { mutableStateOf("Semua") }
    var moodTracks by remember { mutableStateOf<List<Track>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    var menuTrack by remember { mutableStateOf<Track?>(null) }
    var toast by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    LaunchedEffect(toast) {
        if (toast != null) {
            delay(2500)
            toast = null
        }
    }

    LaunchedEffect(reload) {
        error = null
        try {
            val t = EngineApi.trending().distinctBy { it.key }
            val c = EngineApi.charts().distinctBy { it.key }
            trends = t
            charts = c
            try {
                val h = EngineApi.history().distinctBy { it.key }
                frequent = if (h.isNotEmpty()) h.take(15) else EngineApi.favorites().distinctBy { it.key }.take(15)
            } catch (_: Throwable) {}
            try {
                val s = EngineApi.search("lagu populer indonesia hits").distinctBy { it.key }
                suggestions = if (s.isNotEmpty()) s.take(15) else t.take(15)
            } catch (_: Throwable) {
                suggestions = t.take(15)
            }
        } catch (e: CancellationException) {
            throw e
        } catch (t: Throwable) {
            error = t.message ?: "Gagal memuat"
            if (trends == null) trends = emptyList()
            if (charts == null) charts = emptyList()
        }
    }
    LaunchedEffect(reload, holder.favoriteIds.size) {
        try { favCount = holder.favoriteIds.size } catch (_: Throwable) {}
        try { dlCount = EngineApi.downloads().size } catch (e: CancellationException) { throw e } catch (_: Throwable) {}
    }

    LaunchedEffect(activeMood) {
        if (activeMood == "Semua") {
            moodTracks = null
            return@LaunchedEffect
        }
        val query = when (activeMood) {
            "Santai" -> "lagu santai akustik indonesia"
            "Fokus" -> "lofi instrumental fokus belajar"
            "Energi" -> "lagu semangat workout pop"
            "Indonesia" -> "lagu pop indonesia terbaru"
            else -> activeMood
        }
        moodTracks = emptyList()
        try {
            moodTracks = EngineApi.search(query).distinctBy { it.key }
        } catch (e: CancellationException) {
            throw e
        } catch (_: Throwable) {
            moodTracks = emptyList()
        }
    }

    fun playQuick(kind: LibrarySegment) {
        scope.launch {
            try {
                val list = when (kind) {
                    LibrarySegment.Favorites -> EngineApi.favorites().distinctBy { it.key }
                    LibrarySegment.Downloads -> EngineApi.downloads().distinctBy { it.key }
                    LibrarySegment.History -> EngineApi.history().distinctBy { it.key }
                    LibrarySegment.Playlists -> emptyList()
                }
                if (list.isNotEmpty()) holder.playTracks(list, 0) else onOpenLibrary(kind)
            } catch (e: CancellationException) {
                throw e
            } catch (_: Throwable) {
                onOpenLibrary(kind)
            }
        }
    }

    fun playRadio() {
        scope.launch {
            try {
                val list = EngineApi.radio().distinctBy { it.key }
                if (list.isNotEmpty()) holder.playTracks(list, 0)
            } catch (e: CancellationException) {
                throw e
            } catch (_: Throwable) {
                error = "Auto-Radio tidak dapat dimuat"
            }
        }
    }

    fun playCharts() {
        val c = charts
        if (c != null && c.isNotEmpty()) {
            holder.playTracks(c, 0)
        } else {
            scope.launch {
                try {
                    val list = EngineApi.charts().distinctBy { it.key }
                    if (list.isNotEmpty()) { charts = list; holder.playTracks(list, 0) }
                } catch (e: CancellationException) { throw e } catch (_: Throwable) {}
            }
        }
    }

    val tiles = listOf(
        QuickPick("Favorit", favCount?.let { "$it lagu" } ?: "Koleksi disukai", RushtifyIcons.HeartFilled, listOf(Color(0xFF3FBF6E), Color(0xFF14683A)), { playQuick(LibrarySegment.Favorites) }),
        QuickPick("Auto Radio", "Mix otomatis cerdas", RushtifyIcons.Sparkles, listOf(Color(0xFF6C4BE0), Color(0xFF33217A)), { playRadio() }),
        QuickPick("Charts", "Tangga lagu populer", RushtifyIcons.Sparkles, listOf(Color(0xFFE0902A), Color(0xFF8A4A12)), { playCharts() }),
        QuickPick("Unduhan", dlCount?.let { "$it lagu offline" } ?: "Putar offline", RushtifyIcons.Downloads, listOf(Color(0xFF2B7BD6), Color(0xFF133A70)), { playQuick(LibrarySegment.Downloads) })
    )

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 28.dp)
    ) {
        item(key = "header") {
            Row(
                modifier = Modifier.fillMaxWidth().padding(top = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(
                    modifier = Modifier.size(28.dp).clip(CircleShape).background(RushColors.Green),
                    contentAlignment = Alignment.Center
                ) {
                    Text("R", color = RushColors.OnGreen, fontSize = 16.sp, fontWeight = FontWeight.Black)
                }
                Spacer(Modifier.width(9.dp))
                Text(
                    "RushTune",
                    color = RushColors.Text,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = (-0.3).sp,
                    modifier = Modifier.weight(1f)
                )
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(RushColors.Card)
                        .border(1.dp, RushColors.Line, RoundedCornerShape(999.dp))
                        .clickable(onClick = onOpenWebUi)
                        .padding(horizontal = 11.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(RushtifyIcons.Globe, null, tint = RushColors.Text2, modifier = Modifier.size(13.dp))
                    Spacer(Modifier.width(5.dp))
                    Text(if (simple) "UI Lengkap" else "Studio", color = RushColors.Text2, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }

        if (toast != null) {
            item(key = "toast") {
                Box(
                    modifier = Modifier
                        .padding(top = 10.dp)
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(RushColors.Green.copy(alpha = 0.18f))
                        .border(1.dp, RushColors.Green.copy(alpha = 0.45f), RoundedCornerShape(10.dp))
                        .padding(horizontal = 12.dp, vertical = 8.dp)
                ) {
                    Text(toast ?: "", color = RushColors.Green, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }

        item(key = "greeting") {
            Column(Modifier.padding(top = 16.dp)) {
                Text("Pilihan Cepat Untuk Anda", color = RushColors.Text, fontSize = 23.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.4).sp)
                Spacer(Modifier.height(4.dp))
                Text(if (simple) "Dipilih otomatis untuk Anda" else "Dipilih otomatis dari musik yang sering Anda dengar & sukai", color = RushColors.Muted, fontSize = 12.sp)
            }
        }

        item(key = "searchpill") {
            Row(
                modifier = Modifier
                    .padding(top = 14.dp)
                    .fillMaxWidth()
                    .height(46.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(RushColors.Card)
                    .border(1.dp, RushColors.Line, RoundedCornerShape(999.dp))
                    .clickable(onClick = onOpenSearch)
                    .padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(RushtifyIcons.Search, null, tint = RushColors.Muted, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(10.dp))
                Text("Cari lagu, artis, album...", color = RushColors.Muted, fontSize = 14.sp)
            }
        }

        if (!simple) {
            item(key = "moods") {
                Row(
                    modifier = Modifier
                        .padding(top = 14.dp)
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    listOf("Semua", "Santai", "Fokus", "Energi", "Indonesia").forEach { mood ->
                        PillChip(text = mood, selected = activeMood == mood, onClick = { activeMood = mood })
                    }
                }
            }
        }

        item(key = "quick") {
            Column(Modifier.padding(top = 18.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    QuickPickTile(tiles[0], Modifier.weight(1f))
                    QuickPickTile(tiles[1], Modifier.weight(1f))
                }
                if (!simple) {
                    Spacer(Modifier.height(10.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        QuickPickTile(tiles[2], Modifier.weight(1f))
                        QuickPickTile(tiles[3], Modifier.weight(1f))
                    }
                }
            }
        }

        if (error != null) {
            item(key = "error") { InlineError(error ?: "", onRetry = { reload++ }) }
        }

        if (activeMood != "Semua") {
            val mt = moodTracks
            item(key = "mood-title") { SectionTitle("Suasana: $activeMood") }
            if (mt == null || mt.isEmpty()) {
                item(key = "mood-loading") { LoadingBlock() }
            } else {
                itemsIndexed(mt, key = { i, t -> "md:${t.key}:$i" }) { i, t ->
                    val active = holder.track?.key == t.key
                    TrackRow(
                        track = t,
                        onClick = { holder.playTracks(mt, i) },
                        active = active,
                        leading = if (active) {
                            { EqualizerBars(playing = holder.playing, height = 13.dp, barWidth = 2.5.dp) }
                        } else null,
                        trailing = {
                            IconBtn(RushtifyIcons.DotsVertical, { menuTrack = t }, size = 34.dp, iconSize = 18.dp, tint = RushColors.Muted)
                        }
                    )
                }
            }
        } else {
            if (frequent.isNotEmpty()) {
                item(key = "freq-title") { SectionTitle("Sering Diputar") }
                item(key = "freq-row") {
                    LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        contentPadding = PaddingValues(end = 4.dp)
                    ) {
                        itemsIndexed(frequent, key = { i, t -> "fq:${t.key}:$i" }) { i, t ->
                            Column(
                                modifier = Modifier
                                    .width(136.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .clickable { holder.playTracks(frequent, i) }
                                    .padding(bottom = 4.dp)
                            ) {
                                CoverArt(url = t.thumbnail, key = t.id.ifBlank { t.title }, modifier = Modifier.fillMaxWidth().aspectRatio(1f), corner = 10.dp)
                                Spacer(Modifier.height(6.dp))
                                Text(t.title, color = RushColors.Text, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(t.artist, color = RushColors.Muted, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        }
                    }
                }
            }

            if (suggestions.isNotEmpty()) {
                item(key = "sug-title") { SectionTitle("Saran Musik untuk Kamu") }
                item(key = "sug-row") {
                    LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        contentPadding = PaddingValues(end = 4.dp)
                    ) {
                        itemsIndexed(suggestions, key = { i, t -> "sg:${t.key}:$i" }) { i, t ->
                            Column(
                                modifier = Modifier
                                    .width(136.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .clickable { holder.playTracks(suggestions, i) }
                                    .padding(bottom = 4.dp)
                            ) {
                                CoverArt(url = t.thumbnail, key = t.id.ifBlank { t.title }, modifier = Modifier.fillMaxWidth().aspectRatio(1f), corner = 10.dp)
                                Spacer(Modifier.height(6.dp))
                                Text(t.title, color = RushColors.Text, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(t.artist, color = RushColors.Muted, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        }
                    }
                }
            }

            val trending = trends
            if (trending == null) {
                item(key = "trend-loading") { LoadingBlock() }
            } else if (trending.isNotEmpty()) {
                item(key = "trend-title") { SectionTitle("Trending Sekarang") }
                item(key = "trend-row") {
                    LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        contentPadding = PaddingValues(end = 4.dp)
                    ) {
                        itemsIndexed(trending, key = { i, t -> "tr:${t.key}:$i" }) { i, t ->
                            Column(
                                modifier = Modifier
                                    .width(142.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .clickable { holder.playTracks(trending, i) }
                                    .padding(bottom = 4.dp)
                            ) {
                                CoverArt(
                                    url = t.thumbnail,
                                    key = t.id.ifBlank { t.title },
                                    modifier = Modifier.fillMaxWidth().aspectRatio(1f),
                                    corner = 10.dp
                                )
                                Spacer(Modifier.height(8.dp))
                                Text(t.title, color = RushColors.Text, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Spacer(Modifier.height(2.dp))
                                Text(t.artist, color = RushColors.Muted, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        }
                    }
                }
            }

            val chartList = charts
            if (chartList != null && chartList.isNotEmpty()) {
                item(key = "charts-title") { SectionTitle("Charts", actionLabel = "Putar semua", onAction = { playCharts() }) }
                itemsIndexed(chartList.take(15), key = { i, t -> "ch:${t.key}:$i" }) { i, t ->
                    val active = holder.track?.key == t.key
                    TrackRow(
                        track = t,
                        onClick = { holder.playTracks(chartList, i) },
                        active = active,
                        leading = {
                            if (active) {
                                EqualizerBars(playing = holder.playing, height = 13.dp, barWidth = 2.5.dp)
                            } else {
                                Text("${i + 1}", color = RushColors.Muted, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            }
                        },
                        trailing = {
                            IconBtn(RushtifyIcons.DotsVertical, { menuTrack = t }, size = 34.dp, iconSize = 18.dp, tint = RushColors.Muted)
                        }
                    )
                }
            }
        }
    }

    menuTrack?.let { t ->
        TrackActionSheet(
            track = t,
            holder = holder,
            onDismiss = { menuTrack = null },
            onAskAi = onAskAi,
            onToast = { toast = it }
        )
    }
}

// ============================================================================
// CARI
// ============================================================================

@Composable
fun SearchScreen(
    holder: PlaybackHolder,
    onAskAi: (String) -> Unit,
    simple: Boolean = false
) {
    var query by remember { mutableStateOf("") }
    var submittedTick by remember { mutableIntStateOf(0) }
    var results by remember { mutableStateOf<List<Track>?>(null) }
    var suggestions by remember { mutableStateOf<List<String>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var history by remember { mutableStateOf<List<Track>>(emptyList()) }
    var popular by remember { mutableStateOf<List<Track>>(emptyList()) }
    var menuTrack by remember { mutableStateOf<Track?>(null) }
    var toast by remember { mutableStateOf<String?>(null) }
    val focus = LocalFocusManager.current

    LaunchedEffect(toast) {
        if (toast != null) {
            delay(2500)
            toast = null
        }
    }

    LaunchedEffect(Unit) {
        try { history = EngineApi.history().distinctBy { it.key }.take(10) } catch (e: CancellationException) { throw e } catch (_: Throwable) {}
        try { popular = EngineApi.charts().distinctBy { it.key }.take(10) } catch (e: CancellationException) { throw e } catch (_: Throwable) {}
    }

    LaunchedEffect(query.trim(), submittedTick) {
        val q = query.trim()
        if (q.isEmpty()) {
            results = null
            suggestions = emptyList()
            loading = false
            error = null
            return@LaunchedEffect
        }
        loading = true
        error = null
        delay(350)
        try {
            suggestions = EngineApi.searchSuggestions(q)
        } catch (e: CancellationException) {
            throw e
        } catch (_: Throwable) {
            suggestions = emptyList()
        }
        try {
            results = EngineApi.search(q).distinctBy { it.key }
        } catch (e: CancellationException) {
            throw e
        } catch (t: Throwable) {
            error = t.message ?: "Pencarian gagal"
            results = emptyList()
        }
        loading = false
    }

    Column(modifier = Modifier.fillMaxSize().imePadding()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 6.dp)
                .height(48.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(RushColors.Card)
                .border(1.dp, RushColors.Line, RoundedCornerShape(999.dp))
                .padding(start = 15.dp, end = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(RushtifyIcons.Search, null, tint = RushColors.Muted, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(10.dp))
            BasicTextField(
                value = query,
                onValueChange = { query = it },
                singleLine = true,
                textStyle = TextStyle(color = RushColors.Text, fontSize = 15.sp),
                cursorBrush = SolidColor(RushColors.Green),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                keyboardActions = KeyboardActions(onSearch = { focus.clearFocus(); submittedTick++ }),
                modifier = Modifier.weight(1f),
                decorationBox = { inner ->
                    Box(contentAlignment = Alignment.CenterStart) {
                        if (query.isEmpty()) {
                            Text("Cari lagu, artis, album...", color = RushColors.Muted, fontSize = 15.sp, maxLines = 1)
                        }
                        inner()
                    }
                }
            )
            if (query.isNotEmpty()) {
                IconBtn(
                    icon = RushtifyIcons.Close,
                    onClick = { query = "" },
                    size = 34.dp,
                    iconSize = 16.dp,
                    tint = RushColors.Muted,
                    contentDescription = "Hapus pencarian"
                )
            }
        }

        if (toast != null) {
            Text(
                text = toast ?: "",
                color = RushColors.Green,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)
            )
        }

        if (suggestions.isNotEmpty() && query.isNotBlank()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                suggestions.forEach { sug ->
                    PillChip(text = sug, selected = false, onClick = {
                        query = sug
                        focus.clearFocus()
                        submittedTick++
                    })
                }
            }
        }

        val q = query.trim()
        when {
            q.isEmpty() -> {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp)
                ) {
                    if (history.isNotEmpty()) {
                        item(key = "hist-title") { SectionTitle("Baru Diputar") }
                        itemsIndexed(history, key = { i, t -> "hs:${t.key}:$i" }) { i, t ->
                            TrackRow(
                                track = t,
                                onClick = { holder.playTracks(history, i) },
                                trailing = {
                                    IconBtn(RushtifyIcons.DotsVertical, { menuTrack = t }, size = 34.dp, iconSize = 18.dp, tint = RushColors.Muted)
                                }
                            )
                        }
                    }
                    if (popular.isNotEmpty()) {
                        item(key = "pop-title") { SectionTitle("Rekomendasi Populer") }
                        itemsIndexed(popular, key = { i, t -> "pop:${t.key}:$i" }) { i, t ->
                            TrackRow(
                                track = t,
                                onClick = { holder.playTracks(popular, i) },
                                trailing = {
                                    IconBtn(RushtifyIcons.DotsVertical, { menuTrack = t }, size = 34.dp, iconSize = 18.dp, tint = RushColors.Muted)
                                }
                            )
                        }
                    } else if (history.isEmpty()) {
                        item(key = "hint") {
                            EmptyState("Mulai mencari musik", "Ketik judul lagu atau nama artis di atas")
                        }
                    }
                }
            }
            loading -> LoadingBlock(Modifier.padding(top = 30.dp))
            error != null -> InlineError(error ?: "", onRetry = { submittedTick++ })
            else -> {
                val list = results ?: emptyList()
                if (list.isEmpty()) {
                    EmptyState("Tidak ada hasil", "Tidak ditemukan lagu untuk \"$q\"")
                } else {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp)
                    ) {
                        item(key = "res-title") {
                            Text(
                                "Hasil untuk \"$q\" · ${list.size} lagu",
                                color = RushColors.Muted,
                                fontSize = 12.sp,
                                modifier = Modifier.padding(top = 8.dp, bottom = 6.dp)
                            )
                        }
                        itemsIndexed(list, key = { i, t -> "sr:${t.key}:$i" }) { i, t ->
                            val active = holder.track?.key == t.key
                            TrackRow(
                                track = t,
                                onClick = { focus.clearFocus(); holder.playTracks(list, i) },
                                active = active,
                                leading = if (active) {
                                    { EqualizerBars(playing = holder.playing, height = 13.dp, barWidth = 2.5.dp) }
                                } else null,
                                trailing = {
                                    IconBtn(RushtifyIcons.DotsVertical, { menuTrack = t }, size = 34.dp, iconSize = 18.dp, tint = RushColors.Muted)
                                }
                            )
                        }
                    }
                }
            }
        }
    }

    menuTrack?.let { t ->
        TrackActionSheet(
            track = t,
            holder = holder,
            onDismiss = { menuTrack = null },
            onAskAi = onAskAi,
            onToast = { toast = it },
            showAi = !simple
        )
    }
}

// ============================================================================
// KOLEKSI
// ============================================================================

@Composable
fun LibraryScreen(
    holder: PlaybackHolder,
    segment: LibrarySegment,
    onSegmentChange: (LibrarySegment) -> Unit,
    onAskAi: (String) -> Unit
) {
    var favorites by remember { mutableStateOf<List<Track>?>(null) }
    var downloads by remember { mutableStateOf<List<Track>?>(null) }
    var history by remember { mutableStateOf<List<Track>?>(null) }
    var playlists by remember { mutableStateOf<List<Playlist>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    var openPlaylist by remember { mutableStateOf<Pair<Playlist, List<Track>>?>(null) }
    var showCreatePlaylist by remember { mutableStateOf(false) }
    var newPlName by remember { mutableStateOf("") }
    var menuTrack by remember { mutableStateOf<Track?>(null) }
    var toast by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    LaunchedEffect(toast) {
        if (toast != null) {
            delay(2500)
            toast = null
        }
    }

    LaunchedEffect(segment, reload, holder.favoriteIds) {
        error = null
        try {
            when (segment) {
                LibrarySegment.Favorites -> favorites = EngineApi.favorites().distinctBy { it.key }
                LibrarySegment.Downloads -> downloads = EngineApi.downloads().distinctBy { it.key }
                LibrarySegment.History -> history = EngineApi.history().distinctBy { it.key }
                LibrarySegment.Playlists -> playlists = EngineApi.playlists()
            }
        } catch (e: CancellationException) {
            throw e
        } catch (t: Throwable) {
            error = t.message ?: "Gagal memuat"
        }
    }

    Column(Modifier.fillMaxSize()) {
        val opened = openPlaylist
        if (opened != null) {
            val (pl, tracks) = opened
            Row(
                modifier = Modifier.fillMaxWidth().padding(start = 8.dp, end = 16.dp, top = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconBtn(
                    icon = RushtifyIcons.Back,
                    onClick = { openPlaylist = null },
                    size = 42.dp,
                    iconSize = 20.dp,
                    contentDescription = "Kembali ke Koleksi"
                )
                Spacer(Modifier.width(4.dp))
                Column {
                    Text(pl.name, color = RushColors.Text, fontSize = 20.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("Kembali ke Koleksi · ${tracks.size} lagu", color = RushColors.Muted, fontSize = 12.sp)
                }
            }
            if (tracks.isEmpty()) {
                EmptyState("Playlist kosong", "Tambahkan lagu lewat tombol titik tiga (⋮) di lagu mana saja")
            } else {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Spacer(Modifier.weight(1f))
                    PillChip(text = "Putar Semua", selected = true, icon = RushtifyIcons.Play, onClick = { holder.playTracks(tracks, 0) })
                }
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp)
                ) {
                    itemsIndexed(tracks, key = { i, t -> "pl:${t.key}:$i" }) { i, t ->
                        val active = holder.track?.key == t.key
                        TrackRow(
                            track = t,
                            onClick = { holder.playTracks(tracks, i) },
                            active = active,
                            leading = if (active) {
                                { EqualizerBars(playing = holder.playing, height = 13.dp, barWidth = 2.5.dp) }
                            } else null,
                            trailing = {
                                IconBtn(RushtifyIcons.DotsVertical, { menuTrack = t }, size = 34.dp, iconSize = 18.dp, tint = RushColors.Muted)
                            }
                        )
                    }
                }
            }
            menuTrack?.let { t ->
                TrackActionSheet(t, holder, { menuTrack = null }, onAskAi, { toast = it })
            }
            return@Column
        }

        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(Modifier.weight(1f)) {
                Text("Koleksi Anda", color = RushColors.Text, fontSize = 24.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.4).sp)
                Spacer(Modifier.height(4.dp))
                Text("Favorit, unduhan, playlist, dan riwayat", color = RushColors.Muted, fontSize = 12.sp)
            }
            if (segment == LibrarySegment.Playlists) {
                PillChip(text = "Buat", selected = true, icon = RushtifyIcons.Plus, onClick = { showCreatePlaylist = true })
            }
        }
        if (toast != null) {
            Text(
                text = toast ?: "",
                color = RushColors.Green,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)
            )
        }
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 14.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            for (seg in LibrarySegment.entries) {
                PillChip(text = seg.label, selected = segment == seg, onClick = { onSegmentChange(seg) })
            }
        }

        when {
            error != null -> InlineError(error ?: "", onRetry = { reload++ })
            else -> {
                val list: List<Track>? = when (segment) {
                    LibrarySegment.Favorites -> favorites
                    LibrarySegment.Downloads -> downloads
                    LibrarySegment.History -> history
                    LibrarySegment.Playlists -> null
                }
                if (segment == LibrarySegment.Playlists) {
                    val pls = playlists
                    when {
                        pls == null -> LoadingBlock()
                        pls.isEmpty() -> EmptyState("Belum ada playlist", "Tekan tombol + Buat di kanan atas untuk membuat playlist")
                        else -> LazyColumn(
                            modifier = Modifier.fillMaxSize(),
                            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp)
                        ) {
                            itemsIndexed(pls, key = { i, p -> "pls:${p.id}:$i" }) { _, p ->
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(10.dp))
                                        .clickable {
                                            if (p.id.isNotBlank()) {
                                                scope.launch {
                                                    try {
                                                        val tracks = EngineApi.playlistTracks(p.id).distinctBy { it.key }
                                                        openPlaylist = p to tracks
                                                    } catch (e: CancellationException) {
                                                        throw e
                                                    } catch (_: Throwable) {
                                                        openPlaylist = p to emptyList()
                                                    }
                                                }
                                            }
                                        }
                                        .padding(horizontal = 6.dp, vertical = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Box(
                                        modifier = Modifier.size(46.dp).clip(RoundedCornerShape(8.dp)).background(RushColors.Card),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(RushtifyIcons.Playlist, null, tint = RushColors.Green, modifier = Modifier.size(20.dp))
                                    }
                                    Spacer(Modifier.width(12.dp))
                                    Column(Modifier.weight(1f)) {
                                        Text(p.name, color = RushColors.Text, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Spacer(Modifier.height(2.dp))
                                        Text(
                                            if (p.description.isNotBlank()) "${p.trackCount} lagu · ${p.description}" else "${p.trackCount} lagu",
                                            color = RushColors.Muted,
                                            fontSize = 12.sp,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                }
                            }
                        }
                    }
                } else if (list == null) {
                    LoadingBlock()
                } else if (list.isEmpty()) {
                    when (segment) {
                        LibrarySegment.Favorites -> EmptyState("Belum ada lagu favorit", "Tekan ikon hati pada pemutar atau menu ⋮ di lagu")
                        LibrarySegment.Downloads -> EmptyState("Belum ada unduhan", "Unduh lagu lewat menu ⋮ atau ikon unduh di pemutar")
                        LibrarySegment.History -> EmptyState("Belum ada riwayat", "Lagu yang Anda putar akan muncul di sini otomatis")
                        else -> EmptyState("Kosong", "")
                    }
                } else {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(bottom = 8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("${list.size} lagu", color = RushColors.Muted, fontSize = 12.sp, modifier = Modifier.weight(1f))
                        PillChip(text = "Putar Semua", selected = true, icon = RushtifyIcons.Play, onClick = { holder.playTracks(list, 0) })
                    }
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp)
                    ) {
                        itemsIndexed(list, key = { i, t -> "${segment.name}:${t.key}:$i" }) { i, t ->
                            val active = holder.track?.key == t.key
                            TrackRow(
                                track = t,
                                onClick = { holder.playTracks(list, i) },
                                active = active,
                                leading = if (active) {
                                    { EqualizerBars(playing = holder.playing, height = 13.dp, barWidth = 2.5.dp) }
                                } else null,
                                trailing = {
                                    IconBtn(RushtifyIcons.DotsVertical, { menuTrack = t }, size = 34.dp, iconSize = 18.dp, tint = RushColors.Muted)
                                }
                            )
                        }
                    }
                }
            }
        }
    }

    if (showCreatePlaylist) {
        AlertDialog(
            onDismissRequest = { showCreatePlaylist = false },
            containerColor = RushColors.Card,
            title = { Text("Buat Playlist Baru", color = RushColors.Text, fontSize = 16.sp, fontWeight = FontWeight.Bold) },
            text = {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(8.dp))
                        .background(RushColors.Bg)
                        .border(1.dp, RushColors.LineStrong, RoundedCornerShape(8.dp))
                        .padding(horizontal = 12.dp, vertical = 10.dp)
                ) {
                    BasicTextField(
                        value = newPlName,
                        onValueChange = { newPlName = it },
                        singleLine = true,
                        textStyle = TextStyle(color = RushColors.Text, fontSize = 14.sp),
                        cursorBrush = SolidColor(RushColors.Green),
                        modifier = Modifier.fillMaxWidth(),
                        decorationBox = { inner ->
                            if (newPlName.isEmpty()) Text("Contoh: Santai Malam", color = RushColors.Muted, fontSize = 14.sp)
                            inner()
                        }
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    val name = newPlName.trim()
                    if (name.isNotEmpty()) {
                        showCreatePlaylist = false
                        newPlName = ""
                        scope.launch {
                            val pid = EngineApi.createPlaylist(name)
                            if (pid.isNotBlank()) {
                                toast = "Playlist \"$name\" dibuat"
                                reload++
                            } else {
                                toast = "Gagal membuat playlist"
                            }
                        }
                    }
                }) {
                    Text("Simpan", color = RushColors.Green, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showCreatePlaylist = false }) {
                    Text("Batal", color = RushColors.Muted)
                }
            }
        )
    }

    menuTrack?.let { t ->
        TrackActionSheet(t, holder, { menuTrack = null }, onAskAi, { toast = it })
    }
}

// ============================================================================
// FAVORIT (UI SEDERHANA — tanpa segmen, tanpa setelan)
// ============================================================================

@Composable
fun SimpleFavoritesScreen(holder: PlaybackHolder) {
    var favorites by remember { mutableStateOf<List<Track>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    var menuTrack by remember { mutableStateOf<Track?>(null) }
    var toast by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(toast) {
        if (toast != null) {
            delay(2500)
            toast = null
        }
    }
    // Muat ulang otomatis setiap daftar favorit berubah (tambah/hapus dari mana pun).
    LaunchedEffect(reload, holder.favoriteIds) {
        error = null
        try {
            favorites = EngineApi.favorites().distinctBy { it.key }
        } catch (e: CancellationException) {
            throw e
        } catch (t: Throwable) {
            error = t.message ?: "Gagal memuat favorit"
        }
    }

    Column(Modifier.fillMaxSize()) {
        Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp)) {
            Text("Favorit", color = RushColors.Text, fontSize = 24.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.4).sp)
            Spacer(Modifier.height(4.dp))
            Text("Lagu yang Anda sukai, tersimpan otomatis", color = RushColors.Muted, fontSize = 12.sp)
        }
        if (toast != null) {
            Text(
                text = toast ?: "",
                color = RushColors.Green,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)
            )
        }
        val list = favorites
        when {
            error != null -> InlineError(error ?: "", onRetry = { reload++ })
            list == null -> LoadingBlock(Modifier.padding(top = 20.dp))
            list.isEmpty() -> EmptyState("Belum ada lagu favorit", "Tekan ikon hati saat memutar lagu, atau lewat menu titik tiga di daftar musik")
            else -> {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("${list.size} lagu", color = RushColors.Muted, fontSize = 12.sp, modifier = Modifier.weight(1f))
                    PillChip(text = "Putar Semua", selected = true, icon = RushtifyIcons.Play, onClick = { holder.playTracks(list, 0) })
                }
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp)
                ) {
                    itemsIndexed(list, key = { i, t -> "sf:${t.key}:$i" }) { i, t ->
                        val active = holder.track?.key == t.key
                        TrackRow(
                            track = t,
                            onClick = { holder.playTracks(list, i) },
                            active = active,
                            leading = if (active) {
                                { EqualizerBars(playing = holder.playing, height = 13.dp, barWidth = 2.5.dp) }
                            } else null,
                            trailing = {
                                IconBtn(RushtifyIcons.DotsVertical, { menuTrack = t }, size = 34.dp, iconSize = 18.dp, tint = RushColors.Muted)
                            }
                        )
                    }
                }
            }
        }
    }

    menuTrack?.let { t ->
        TrackActionSheet(t, holder, { menuTrack = null }, {}, { toast = it }, showAi = false)
    }
}
