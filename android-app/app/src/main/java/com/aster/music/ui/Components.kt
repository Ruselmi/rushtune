package com.aster.music.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import android.graphics.Bitmap
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import coil.request.ImageRequest
import kotlin.math.abs

/** Palet gradien cover pengganti (sama dengan tile web: hijau, ungu, amber, biru). */
private val TileGradients: List<Pair<Color, Color>> = listOf(
    Color(0xFF1F3B2C) to Color(0xFF0E2A1C),
    Color(0xFF33213F) to Color(0xFF1D1327),
    Color(0xFF3D2A1A) to Color(0xFF24170D),
    Color(0xFF1B2C46) to Color(0xFF0E1828),
    Color(0xFF123B36) to Color(0xFF0A211F),
    Color(0xFF3A1F2B) to Color(0xFF22111A)
)

fun accentIndex(key: String): Int {
    if (key.isEmpty()) return 0
    var h = 0
    for (ch in key) h = (h * 31 + ch.code) and 0x7fffffff
    return h % TileGradients.size
}

fun trackAccent(track: Track?): Color {
    if (track == null) return Color(0xFF1F3B2C)
    return TileGradients[accentIndex(track.id.ifBlank { track.title })].first
}

@Composable
fun CoverArt(
    url: String,
    modifier: Modifier = Modifier,
    corner: Dp = 8.dp,
    key: String = url,
    contentScale: ContentScale = ContentScale.Crop
) {
    val pair = TileGradients[accentIndex(key)]
    val shape = RoundedCornerShape(corner)
    val ctx = LocalContext.current
    Box(
        modifier = modifier
            .clip(shape)
            .background(Brush.linearGradient(listOf(pair.first, pair.second)))
    ) {
        if (url.isNotBlank()) {
            val req = remember(url) {
                ImageRequest.Builder(ctx)
                    .data(url)
                    .size(300, 300)
                    .bitmapConfig(Bitmap.Config.RGB_565)
                    .crossfade(RushMotion.dur(220))
                    .build()
            }
            AsyncImage(
                model = req,
                contentDescription = null,
                contentScale = contentScale,
                modifier = Modifier.fillMaxWidth().fillMaxHeight()
            )
        }
    }
}

/** Tombol ikon bulat tanpa batas minimum 48dp agar baris kontrol tetap rapi. */
@Composable
fun IconBtn(
    icon: ImageVector,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    size: Dp = 40.dp,
    iconSize: Dp = 20.dp,
    tint: Color = RushColors.Text,
    bg: Color = Color.Transparent,
    border: Color = Color.Transparent,
    enabled: Boolean = true,
    contentDescription: String? = null
) {
    Box(
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .background(bg)
            .then(if (border != Color.Transparent) Modifier.border(1.dp, border, CircleShape) else Modifier)
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Icon(
            imageVector = icon,
            contentDescription = contentDescription,
            tint = if (enabled) tint else tint.copy(alpha = 0.38f),
            modifier = Modifier.size(iconSize)
        )
    }
}

@Composable
private fun AnimBars(color: Color, barWidth: Dp, height: Dp) {
    val t = rememberInfiniteTransition(label = "eq")
    val a0 by t.animateFloat(0.25f, 1f, infiniteRepeatable(tween(380, easing = LinearEasing), RepeatMode.Reverse), label = "a0")
    val a1 by t.animateFloat(1f, 0.3f, infiniteRepeatable(tween(460, easing = LinearEasing), RepeatMode.Reverse), label = "a1")
    val a2 by t.animateFloat(0.35f, 0.95f, infiniteRepeatable(tween(520, easing = LinearEasing), RepeatMode.Reverse), label = "a2")
    Row(
        verticalAlignment = Alignment.Bottom,
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        modifier = Modifier.height(height)
    ) {
        Box(Modifier.width(barWidth).fillMaxHeight(a0).clip(RoundedCornerShape(1.dp)).background(color))
        Box(Modifier.width(barWidth).fillMaxHeight(a1).clip(RoundedCornerShape(1.dp)).background(color))
        Box(Modifier.width(barWidth).fillMaxHeight(a2).clip(RoundedCornerShape(1.dp)).background(color))
    }
}

@Composable
private fun StaticBars(color: Color, barWidth: Dp, height: Dp) {
    Row(
        verticalAlignment = Alignment.Bottom,
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        modifier = Modifier.height(height)
    ) {
        Box(Modifier.width(barWidth).fillMaxHeight(0.4f).clip(RoundedCornerShape(1.dp)).background(color.copy(alpha = 0.7f)))
        Box(Modifier.width(barWidth).fillMaxHeight(0.85f).clip(RoundedCornerShape(1.dp)).background(color.copy(alpha = 0.7f)))
        Box(Modifier.width(barWidth).fillMaxHeight(0.55f).clip(RoundedCornerShape(1.dp)).background(color.copy(alpha = 0.7f)))
    }
}

/** Tiga batang equalizer hijau; statis saat dijeda / reduced-motion. */
@Composable
fun EqualizerBars(playing: Boolean, color: Color = RushColors.Green, barWidth: Dp = 3.dp, height: Dp = 14.dp) {
    if (playing && !RushMotion.reduced) AnimBars(color, barWidth, height) else StaticBars(color, barWidth, height)
}

@Composable
fun SectionTitle(text: String, modifier: Modifier = Modifier, actionLabel: String? = null, onAction: (() -> Unit)? = null) {
    Row(
        modifier = modifier.fillMaxWidth().padding(top = 22.dp, bottom = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = text,
            color = RushColors.Text,
            fontSize = 17.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = (-0.2).sp,
            modifier = Modifier.weight(1f)
        )
        if (actionLabel != null && onAction != null) {
            Text(
                text = actionLabel,
                color = RushColors.Muted,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.clip(RoundedCornerShape(8.dp)).clickable(onClick = onAction).padding(6.dp)
            )
        }
    }
}

fun trackDurationMs(t: Track): Long = EngineApi.parseDurationSec(t.duration) * 1000L

fun trackDurationLabel(t: Track): String {
    val ms = trackDurationMs(t)
    return if (ms > 0) EngineApi.formatTime(ms) else ""
}

/** Baris lagu standar: [leading] (mis. nomor/equalizer) → cover → judul/artis → durasi. */
@Composable
fun TrackRow(
    track: Track,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    active: Boolean = false,
    playing: Boolean = false,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null,
    showCover: Boolean = true
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 6.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (leading != null) {
            Box(Modifier.width(28.dp), contentAlignment = Alignment.Center) { leading() }
            Spacer(Modifier.width(4.dp))
        }
        if (showCover) {
            CoverArt(url = track.thumbnail, key = track.id.ifBlank { track.title }, modifier = Modifier.size(46.dp), corner = 8.dp)
            Spacer(Modifier.width(12.dp))
        }
        Column(Modifier.weight(1f)) {
            Text(
                text = track.title,
                color = if (active) RushColors.Green else RushColors.Text,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Spacer(Modifier.height(2.dp))
            Text(
                text = track.artist,
                color = RushColors.Muted,
                fontSize = 12.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        if (trailing != null) {
            Spacer(Modifier.width(8.dp))
            trailing()
        } else {
            val label = trackDurationLabel(track)
            if (label.isNotEmpty()) {
                Spacer(Modifier.width(8.dp))
                Text(text = label, color = RushColors.Muted, fontSize = 12.sp)
            }
        }
    }
}

/** Chip pil (dipakai untuk segmen Koleksi dan tombol kecil). */
@Composable
fun PillChip(
    text: String,
    selected: Boolean,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    onClick: () -> Unit
) {
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(999.dp))
            .background(if (selected) RushColors.Green else RushColors.Card)
            .then(if (selected) Modifier else Modifier.border(1.dp, RushColors.Line, RoundedCornerShape(999.dp)))
            .clickable(onClick = onClick)
            .padding(horizontal = 13.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center
    ) {
        if (icon != null) {
            Icon(icon, null, tint = if (selected) RushColors.OnGreen else RushColors.Text2, modifier = Modifier.size(14.dp))
            Spacer(Modifier.width(6.dp))
        }
        Text(
            text = text,
            color = if (selected) RushColors.OnGreen else RushColors.Text2,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1
        )
    }
}

@Composable
fun EmptyState(title: String, subtitle: String = "", modifier: Modifier = Modifier) {
    Column(
        modifier = modifier.fillMaxWidth().padding(vertical = 36.dp, horizontal = 20.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(text = title, color = RushColors.Text2, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
        if (subtitle.isNotBlank()) {
            Spacer(Modifier.height(6.dp))
            Text(text = subtitle, color = RushColors.Muted, fontSize = 12.sp)
        }
    }
}

@Composable
fun InlineError(message: String, onRetry: () -> Unit, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier.fillMaxWidth().padding(vertical = 30.dp, horizontal = 20.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text("Tidak dapat terhubung ke mesin Rushtify", color = RushColors.Text2, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(6.dp))
        Text(message, color = RushColors.Muted, fontSize = 12.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Spacer(Modifier.height(14.dp))
        PillChip(text = "Coba lagi", selected = true, onClick = onRetry)
    }
}

@Composable
fun LoadingBlock(modifier: Modifier = Modifier) {
    Box(modifier = modifier.fillMaxWidth().padding(vertical = 40.dp), contentAlignment = Alignment.Center) {
        val color = if (RushMotion.reduced) {
            RushColors.Muted
        } else {
            val t = rememberInfiniteTransition(label = "load")
            val a by t.animateFloat(0.35f, 1f, infiniteRepeatable(tween(700, easing = LinearEasing), RepeatMode.Reverse), label = "la")
            RushColors.Muted.copy(alpha = a)
        }
        Text(
            text = "Memuat...",
            color = color,
            fontSize = 13.sp
        )
    }
}

/** Mini player dock di atas navigasi bawah. Tap untuk membuka pemutar penuh. */
@Composable
fun MiniDock(holder: PlaybackHolder, onOpen: () -> Unit, modifier: Modifier = Modifier) {
    val t = holder.track ?: return
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 10.dp, vertical = 6.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(Color(0xFF0E1013))
            .border(1.dp, RushColors.Line, RoundedCornerShape(10.dp))
            .clickable(onClick = onOpen)
    ) {
        // Rel progres tipis di tepi atas dock.
        val frac = if (holder.durationMs > 0) (holder.positionMs.toFloat() / holder.durationMs).coerceIn(0f, 1f) else 0f
        Box(Modifier.fillMaxWidth().height(2.dp).background(Color(0x14FFFFFF))) {
            Box(Modifier.fillMaxWidth(frac).fillMaxHeight().background(RushColors.Green))
        }
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            CoverArt(url = t.thumbnail, key = t.id.ifBlank { t.title }, modifier = Modifier.size(44.dp), corner = 8.dp)
            Spacer(Modifier.width(11.dp))
            Column(Modifier.weight(1f)) {
                Text(
                    text = t.title,
                    color = RushColors.Text,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Spacer(Modifier.height(2.dp))
                Text(
                    text = t.artist,
                    color = RushColors.Muted,
                    fontSize = 12.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
            Spacer(Modifier.width(6.dp))
            IconBtn(
                icon = if (holder.playing) RushtifyIcons.Pause else RushtifyIcons.Play,
                onClick = { holder.toggle() },
                size = 42.dp,
                iconSize = 22.dp,
                tint = RushColors.Text
            )
            IconBtn(
                icon = RushtifyIcons.Next,
                onClick = { holder.next() },
                size = 42.dp,
                iconSize = 20.dp,
                tint = RushColors.Text
            )
        }
    }
}

/** Navigasi bawah: Beranda, Cari, Chat AI, Koleksi, Setelan. */
@Composable
fun BottomNav(
    current: NativeTab,
    hasTrack: Boolean,
    onSelect: (NativeTab) -> Unit,
    onOpenPlayer: () -> Unit,
    modifier: Modifier = Modifier,
    simple: Boolean = false
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .background(RushColors.Sidebar)
            .border(1.dp, RushColors.Line)
            .navigationBarsPadding()
            .padding(top = 6.dp, bottom = 6.dp, start = 4.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        // UI Sederhana: hanya Beranda, Cari, Favorit (tanpa Chat AI & Setelan).
        val items = if (simple) listOf(
            Triple(NativeTab.Home, "Beranda", RushtifyIcons.Home),
            Triple(NativeTab.Search, "Cari", RushtifyIcons.Search),
            Triple(NativeTab.Library, "Favorit", RushtifyIcons.Heart)
        ) else listOf(
            Triple(NativeTab.Home, "Beranda", RushtifyIcons.Home),
            Triple(NativeTab.Search, "Cari", RushtifyIcons.Search),
            Triple(NativeTab.Ai, "Chat AI", RushtifyIcons.Sparkles),
            Triple(NativeTab.Library, "Koleksi", RushtifyIcons.Heart),
            Triple(NativeTab.Settings, "Setelan", RushtifyIcons.Settings)
        )
        for ((tab, label, icon) in items) {
            val sel = current == tab
            Column(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(10.dp))
                    .clickable { onSelect(tab) }
                    .padding(vertical = 6.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Icon(
                    imageVector = if (tab == NativeTab.Library && sel) RushtifyIcons.HeartFilled else icon,
                    contentDescription = label,
                    tint = if (sel) RushColors.Green else RushColors.Muted,
                    modifier = Modifier.size(20.dp)
                )
                Spacer(Modifier.height(3.dp))
                Text(
                    text = label,
                    color = if (sel) RushColors.Green else RushColors.Muted,
                    fontSize = 10.sp,
                    fontWeight = if (sel) FontWeight.SemiBold else FontWeight.Medium,
                    maxLines = 1
                )
            }
        }
    }
}

/** Animasi masuk/keluar dock + navigasi saat lagu pertama diputar. */
@Composable
fun DockSlot(visible: Boolean, content: @Composable () -> Unit) {
    AnimatedVisibility(
        visible = visible,
        enter = expandVertically(tween(RushMotion.dur(260))) + fadeIn(tween(RushMotion.dur(220))),
        exit = shrinkVertically(tween(RushMotion.dur(200))) + fadeOut(tween(RushMotion.dur(160)))
    ) { content() }
}
