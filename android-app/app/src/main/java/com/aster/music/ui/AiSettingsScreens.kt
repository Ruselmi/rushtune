package com.aster.music.ui

import android.content.Context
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
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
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
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.Coil
import com.aster.music.data.AiModelItem
import com.aster.music.data.RushtifyApi
import com.aster.music.data.TrackItem
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

private data class NativeChatMsg(
    val id: String,
    val isUser: Boolean,
    val text: String,
    val meta: String = "",
    val quizOptions: List<Pair<String, String>> = emptyList(),
    val playlistSuggestion: Pair<String, List<String>>? = null
)

private fun parseQuizOptions(reply: String): List<Pair<String, String>> {
    val lines = reply.lines().map { it.trim() }
    val regex = Regex("""^([A-D])[.)]\s+(.+)$""")
    val out = ArrayList<Pair<String, String>>()
    for (line in lines) {
        val m = regex.matchEntire(line) ?: continue
        out.add(m.groupValues[1] to m.groupValues[2].trim())
    }
    return if (out.size >= 2) out.take(4) else emptyList()
}

private fun saveAiHistory(ctx: Context, messages: List<NativeChatMsg>) {
    if (messages.isEmpty()) return
    try {
        val sp = ctx.getSharedPreferences("rushtify_ai_history", Context.MODE_PRIVATE)
        val arr = JSONArray(sp.getString("sessions", "[]") ?: "[]")
        val msgArr = JSONArray()
        messages.takeLast(30).forEach { m ->
            msgArr.put(JSONObject().apply {
                put("isUser", m.isUser)
                put("text", m.text)
                put("meta", m.meta)
            })
        }
        val title = messages.firstOrNull { it.isUser }?.text?.take(42) ?: "Obrolan AI"
        val newEntry = JSONObject().apply {
            put("title", title)
            put("ts", System.currentTimeMillis())
            put("messages", msgArr)
        }
        val updated = JSONArray().apply { put(newEntry) }
        for (i in 0 until minOf(arr.length(), 14)) {
            val item = arr.optJSONObject(i) ?: continue
            if (item.optString("title") != title) updated.put(item)
        }
        sp.edit().putString("sessions", updated.toString()).apply()
    } catch (_: Throwable) {}
}

private fun loadAiHistoryTitles(ctx: Context): List<Pair<String, JSONArray>> {
    return try {
        val sp = ctx.getSharedPreferences("rushtify_ai_history", Context.MODE_PRIVATE)
        val arr = JSONArray(sp.getString("sessions", "[]") ?: "[]")
        (0 until arr.length()).mapNotNull { i ->
            val o = arr.optJSONObject(i) ?: return@mapNotNull null
            val t = o.optString("title", "Obrolan")
            val msgs = o.optJSONArray("messages") ?: return@mapNotNull null
            t to msgs
        }
    } catch (_: Throwable) {
        emptyList()
    }
}

@Composable
fun AiChatScreen(
    holder: PlaybackHolder,
    initialPrompt: String? = null,
    onInitialPromptConsumed: () -> Unit = {}
) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var models by remember { mutableStateOf(listOf(AiModelItem("auto", "RushTune AI Auto (Cepat)"))) }
    var selectedModel by remember { mutableStateOf("auto") }
    var effort by remember { mutableStateOf("Medium") }
    var input by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    var showHistory by remember { mutableStateOf(false) }
    var statusBanner by remember { mutableStateOf<String?>(null) }
    val messages = remember { mutableStateListOf<NativeChatMsg>() }
    var historyList by remember { mutableStateOf(loadAiHistoryTitles(ctx)) }

    LaunchedEffect(Unit) {
        val fetched = RushtifyApi.fetchAiModels()
        if (fetched.isNotEmpty()) models = fetched
    }

    fun sendPrompt(rawPrompt: String) {
        val q = rawPrompt.trim()
        if (q.isEmpty() || loading) return
        input = ""
        showHistory = false
        statusBanner = null
        val t = holder.track
        messages.add(NativeChatMsg("u_${System.currentTimeMillis()}", true, q))
        loading = true
        scope.launch {
            val res = RushtifyApi.chatAi(
                prompt = q,
                model = selectedModel,
                effort = effort.lowercase(),
                title = t?.title.orEmpty(),
                artist = t?.artist.orEmpty()
            )
            val reply = res.optString("reply", res.optString("error", "Tidak ada respons AI."))
            val modelUsed = res.optString("actual_model", res.optString("model_used", selectedModel))
            val provUsed = res.optString("provider_used", "")
            val meta = listOf(modelUsed, provUsed, effort).filter { it.isNotBlank() }.joinToString(" · ")
            val quiz = parseQuizOptions(reply)
            val songLines = reply.lines()
                .map { it.trim() }
                .filter { it.startsWith("- ") || it.startsWith("* ") }
                .map { it.removePrefix("- ").removePrefix("* ").trim() }
                .filter { it.contains(" - ") || it.length in 6..70 }
                .take(8)
            val plSuggestion = if (songLines.size >= 3 && (q.contains("playlist", true) || q.contains("daftar", true) || reply.contains("playlist", true))) {
                "Mix AI: ${q.take(22)}" to songLines
            } else null
            messages.add(
                NativeChatMsg(
                    id = "a_${System.currentTimeMillis()}",
                    isUser = false,
                    text = reply.trim(),
                    meta = meta,
                    quizOptions = quiz,
                    playlistSuggestion = plSuggestion
                )
            )
            saveAiHistory(ctx, messages.toList())
            historyList = loadAiHistoryTitles(ctx)
            loading = false
        }
    }

    LaunchedEffect(initialPrompt) {
        val p = initialPrompt?.trim()
        if (!p.isNullOrEmpty()) {
            sendPrompt(p)
            onInitialPromptConsumed()
        }
    }

    Column(modifier = Modifier.fillMaxSize().imePadding()) {
        // Header
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 12.dp, top = 12.dp, bottom = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(RushtifyIcons.Sparkles, null, tint = RushColors.Green, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(8.dp))
            Text("RushTune AI", color = RushColors.Text, fontSize = 20.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            PillChip(text = "Riwayat", selected = showHistory, onClick = {
                historyList = loadAiHistoryTitles(ctx)
                showHistory = !showHistory
            })
            Spacer(Modifier.width(6.dp))
            IconBtn(
                icon = RushtifyIcons.Plus,
                onClick = { messages.clear(); showHistory = false; statusBanner = null },
                size = 34.dp,
                iconSize = 18.dp,
                bg = RushColors.Card,
                contentDescription = "Chat Baru"
            )
        }

        // Model selector row
        Row(
            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            models.take(8).forEach { m ->
                PillChip(
                    text = m.label.substringBefore(" · "),
                    selected = selectedModel == m.value,
                    onClick = { selectedModel = m.value }
                )
            }
        }

        // Effort selector row
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("Mode:", color = RushColors.Muted, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
            listOf("Low", "Medium", "High", "XHigh").forEach { e ->
                val sel = effort == e
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(if (sel) RushColors.Green.copy(alpha = 0.2f) else RushColors.Card)
                        .border(1.dp, if (sel) RushColors.Green else RushColors.Line, RoundedCornerShape(999.dp))
                        .clickable { effort = e }
                        .padding(horizontal = 10.dp, vertical = 5.dp)
                ) {
                    Text(e, color = if (sel) RushColors.Green else RushColors.Text2, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }

        if (statusBanner != null) {
            Text(
                text = statusBanner ?: "",
                color = RushColors.Green,
                fontSize = 12.sp,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)
            )
        }

        if (showHistory) {
            LazyColumn(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                if (historyList.isEmpty()) {
                    item { EmptyState("Belum ada riwayat chat", "Mulai obrolan musik dengan RushTune AI") }
                } else {
                    items(historyList) { (title, arr) ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(RushColors.Card)
                                .border(1.dp, RushColors.Line, RoundedCornerShape(12.dp))
                                .clickable {
                                    messages.clear()
                                    for (i in 0 until arr.length()) {
                                        val o = arr.optJSONObject(i) ?: continue
                                        messages.add(
                                            NativeChatMsg(
                                                id = "h_${i}_${System.currentTimeMillis()}",
                                                isUser = o.optBoolean("isUser", false),
                                                text = o.optString("text", ""),
                                                meta = o.optString("meta", "")
                                            )
                                        )
                                    }
                                    showHistory = false
                                }
                                .padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(RushtifyIcons.History, null, tint = RushColors.Green, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(10.dp))
                            Text(title, color = RushColors.Text, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
        } else if (messages.isEmpty()) {
            Column(
                modifier = Modifier.weight(1f).fillMaxWidth().padding(horizontal = 20.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Icon(RushtifyIcons.Sparkles, null, tint = RushColors.Green, modifier = Modifier.size(34.dp))
                Spacer(Modifier.height(10.dp))
                Text("Asisten Musik AI", color = RushColors.Text, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(6.dp))
                Text(
                    text = holder.track?.let { "Sedang diputar: ${it.title} — ${it.artist}" }
                        ?: "Tanyakan rekomendasi lagu, makna lirik, atau minta buatkan playlist.",
                    color = RushColors.Muted,
                    fontSize = 12.sp
                )
                Spacer(Modifier.height(18.dp))
                listOf(
                    "Buatkan playlist santai malam hari",
                    "Rekomendasi lagu mirip yang sedang diputar",
                    "Jelaskan makna lagu ini"
                ).forEach { chip ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 4.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(RushColors.Card)
                            .border(1.dp, RushColors.Line, RoundedCornerShape(12.dp))
                            .clickable { sendPrompt(chip) }
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(chip, color = RushColors.Text, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                    }
                }
            }
        } else {
            LazyColumn(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(messages, key = { it.id }) { m ->
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalAlignment = if (m.isUser) Alignment.End else Alignment.Start
                    ) {
                        Column(
                            modifier = Modifier
                                .clip(RoundedCornerShape(14.dp))
                                .background(if (m.isUser) RushColors.Green.copy(alpha = 0.22f) else RushColors.Card)
                                .border(1.dp, if (m.isUser) RushColors.Green.copy(alpha = 0.5f) else RushColors.Line, RoundedCornerShape(14.dp))
                                .padding(12.dp)
                        ) {
                            Text(m.text, color = RushColors.Text, fontSize = 13.5.sp, lineHeight = 19.sp)
                            if (m.meta.isNotBlank()) {
                                Spacer(Modifier.height(6.dp))
                                Text(m.meta, color = RushColors.Muted, fontSize = 10.sp)
                            }
                            if (m.quizOptions.isNotEmpty()) {
                                Spacer(Modifier.height(8.dp))
                                m.quizOptions.forEach { (key, label) ->
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(vertical = 3.dp)
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(RushColors.Bg)
                                            .border(1.dp, RushColors.LineStrong, RoundedCornerShape(10.dp))
                                            .clickable { sendPrompt("$key. $label") }
                                            .padding(horizontal = 10.dp, vertical = 8.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text("$key.", color = RushColors.Green, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                        Spacer(Modifier.width(8.dp))
                                        Text(label, color = RushColors.Text, fontSize = 12.sp)
                                    }
                                }
                            }
                            val pl = m.playlistSuggestion
                            if (pl != null) {
                                Spacer(Modifier.height(8.dp))
                                PillChip(
                                    text = "Simpan Playlist (${pl.second.size} lagu)",
                                    selected = true,
                                    icon = RushtifyIcons.Plus,
                                    onClick = {
                                        scope.launch {
                                            val pid = RushtifyApi.createPlaylist(pl.first, "Dibuat oleh RushTune AI")
                                            if (pid.isNotBlank()) {
                                                pl.second.forEachIndexed { idx, line ->
                                                    val parts = line.split(" - ", limit = 2)
                                                    val item = TrackItem(
                                                        id = "ai_${System.currentTimeMillis()}_$idx",
                                                        title = parts.getOrNull(0)?.trim().orEmpty().ifBlank { line },
                                                        artist = parts.getOrNull(1)?.trim().orEmpty().ifBlank { "AI Pick" }
                                                    )
                                                    RushtifyApi.addTrackToPlaylist(pid, item)
                                                }
                                                statusBanner = "Playlist \"${pl.first}\" tersimpan!"
                                            } else {
                                                statusBanner = "Gagal menyimpan playlist (engine belum siap)."
                                            }
                                        }
                                    }
                                )
                            }
                        }
                    }
                }
                if (loading) {
                    item(key = "ai_loading") { LoadingBlock(Modifier.padding(vertical = 8.dp)) }
                }
            }
        }

        // Bottom input bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 10.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(RushColors.Card)
                .border(1.dp, RushColors.LineStrong, RoundedCornerShape(999.dp))
                .padding(start = 16.dp, end = 6.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            BasicTextField(
                value = input,
                onValueChange = { input = it },
                singleLine = true,
                textStyle = TextStyle(color = RushColors.Text, fontSize = 14.sp),
                cursorBrush = SolidColor(RushColors.Green),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                keyboardActions = KeyboardActions(onSend = { sendPrompt(input) }),
                modifier = Modifier.weight(1f).padding(vertical = 8.dp),
                decorationBox = { inner ->
                    Box(contentAlignment = Alignment.CenterStart) {
                        if (input.isEmpty()) Text("Tanya AI musik apa saja...", color = RushColors.Muted, fontSize = 14.sp)
                        inner()
                    }
                }
            )
            IconBtn(
                icon = RushtifyIcons.Send,
                onClick = { sendPrompt(input) },
                enabled = !loading && input.isNotBlank(),
                size = 38.dp,
                iconSize = 18.dp,
                bg = RushColors.Green,
                tint = RushColors.OnGreen,
                contentDescription = "Kirim"
            )
        }
    }
}

@Composable
fun SettingsScreen(
    holder: PlaybackHolder,
    onOpenWebUi: () -> Unit,
    onOpenYtLogin: () -> Unit,
    onOpenLyricsSettings: () -> Unit,
    onOpenFeature: (FeatureView) -> Unit = {}
) {
    val ctx = LocalContext.current
    var cacheMsg by remember { mutableStateOf<String?>(null) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Column {
            Text("Pengaturan & Fitur", color = RushColors.Text, fontSize = 24.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.4).sp)
            Spacer(Modifier.height(4.dp))
            Text("Semua studio, audio, lirik, tema & akun RushTune", color = RushColors.Muted, fontSize = 12.sp)
        }

        // Akun Card
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(RushColors.Card)
                .border(1.dp, RushColors.Line, RoundedCornerShape(14.dp))
                .clickable { onOpenFeature(FeatureView.SpotifyAccount) }
                .padding(14.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier.size(42.dp).clip(CircleShape).background(RushColors.Green),
                contentAlignment = Alignment.Center
            ) {
                Text(RushThemeState.profileName.firstOrNull()?.uppercase() ?: "R", color = RushColors.OnGreen, fontSize = 18.sp, fontWeight = FontWeight.Black)
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(RushThemeState.profileName, color = RushColors.Text, fontSize = 14.5.sp, fontWeight = FontWeight.Bold)
                Text("Login Google / YT Music & Spotify", color = RushColors.Muted, fontSize = 11.5.sp)
            }
            PillChip("Akun", true) { onOpenFeature(FeatureView.SpotifyAccount) }
        }

        // Pusat Fitur (Feature Hub 2-kolom)
        SettingsCard("Pusat Fitur") {
            val hubRows = listOf(
                ("Room Party" to "Dengar bareng") to FeatureView.RoomParty,
                ("Stem AI Mixer" to "Vokal/Drum/Bass") to FeatureView.StemMixer,
                ("Equalizer & DSP" to "5-Band + Bass") to FeatureView.Equalizer,
                ("Alat Musik Studio" to "Piano & Drum Pad") to FeatureView.InstrumentStudio,
                ("Impor Playlist" to "Spotify / Teks") to FeatureView.ImportPlaylist,
                ("Waktu Tidur" to if (holder.sleepRemainingSec > 0) "Aktif (${holder.sleepRemainingSec / 60}m)" else "Sleep Timer") to FeatureView.SleepTimer
            )
            hubRows.chunked(2).forEach { pair ->
                Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    pair.forEach { (info, target) ->
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(12.dp))
                                .background(RushColors.Bg)
                                .border(1.dp, RushColors.LineStrong, RoundedCornerShape(12.dp))
                                .clickable { onOpenFeature(target) }
                                .padding(horizontal = 12.dp, vertical = 12.dp)
                        ) {
                            Text(info.first, color = RushColors.Text, fontSize = 13.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                            Spacer(Modifier.height(2.dp))
                            Text(info.second, color = RushColors.Green, fontSize = 11.sp, maxLines = 1)
                        }
                    }
                }
            }
        }

        // Kualitas Audio & Pemutaran
        SettingsCard("Kualitas Audio & Pemutaran") {
            Text("Kualitas Streaming", color = RushColors.Text2, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(8.dp))
            Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("lossless" to "Lossless", "high" to "Tinggi 320k", "normal" to "Normal", "saver" to "Hemat").forEach { (k, label) ->
                    PillChip(label, RushThemeState.audioQuality == k) {
                        RushThemeState.update(ctx, audioQuality = k)
                    }
                }
            }
            Spacer(Modifier.height(10.dp))
            Text("Crossfade: ${RushThemeState.crossfadeSec} detik", color = RushColors.Text2, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            androidx.compose.material3.Slider(
                value = RushThemeState.crossfadeSec.toFloat(),
                onValueChange = { RushThemeState.update(ctx, crossfadeSec = it.toInt()) },
                valueRange = 0f..20f,
                colors = androidx.compose.material3.SliderDefaults.colors(thumbColor = RushColors.Green, activeTrackColor = RushColors.Green)
            )
            Spacer(Modifier.height(8.dp))
            var prefUi by androidx.compose.runtime.remember {
                androidx.compose.runtime.mutableStateOf(
                    ctx.getSharedPreferences("rushtify_prefs", android.content.Context.MODE_PRIVATE)
                        .getString("preferred_start_ui", "full") ?: "full"
                )
            }
            Text("UI Utama (Tampilan Awal saat Dibuka)", color = RushColors.Text2, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(6.dp))
            Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("full" to "UI Lengkap", "lite" to "Mode Sederhana").forEach { (k, label) ->
                    PillChip(label, prefUi == k) {
                        prefUi = k
                        ctx.getSharedPreferences("rushtify_prefs", android.content.Context.MODE_PRIVATE)
                            .edit().putString("preferred_start_ui", k).apply()
                    }
                }
            }
            SettingsSwitchRow(
                title = "Auto-Radio",
                subtitle = "Putar lagu serupa otomatis saat antrean habis",
                checked = holder.autoRadio,
                onCheckedChange = { holder.autoRadio = it }
            )
            SettingsSwitchRow(
                title = "SponsorBlock",
                subtitle = "Lewati intro/outro non-musik otomatis",
                checked = RushThemeState.sponsorBlock,
                onCheckedChange = { RushThemeState.update(ctx, sponsorBlock = it) }
            )
            SettingsSwitchRow(
                title = "Spotify Canvas",
                subtitle = "Tampilkan visual gerak saat tersedia",
                checked = RushThemeState.spotifyCanvas,
                onCheckedChange = { RushThemeState.update(ctx, spotifyCanvas = it) }
            )
        }

        // Lirik & Bahasa
        SettingsCard("Lirik, Animasi & Bahasa") {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(RushColors.Bg)
                    .border(1.dp, RushColors.Line, RoundedCornerShape(10.dp))
                    .clickable(onClick = onOpenLyricsSettings)
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(RushtifyIcons.Lyrics, null, tint = RushColors.Green, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text("Pengaturan Lirik & Animasi per Kata", color = RushColors.Text, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    val animLabel = LyricSettings.AnimStyles.firstOrNull { it.id == LyricSettings.animStyle }?.label ?: "Karaoke Word Sweep"
                    Text("Gaya: $animLabel", color = RushColors.Muted, fontSize = 11.sp)
                }
            }
            Spacer(Modifier.height(10.dp))
            Text("Bahasa Aplikasi", color = RushColors.Text2, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(8.dp))
            Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("id" to "Indonesia", "en" to "English", "ja" to "日本語", "ko" to "한국어").forEach { (k, label) ->
                    PillChip(label, RushThemeState.language == k) { RushThemeState.update(ctx, language = k) }
                }
            }
            Spacer(Modifier.height(10.dp))
            Text("Bahasa Terjemahan Lirik", color = RushColors.Text2, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(8.dp))
            Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("id" to "ID", "en" to "EN", "ja" to "JA", "ko" to "KO", "zh" to "ZH", "es" to "ES").forEach { (k, label) ->
                    PillChip(label, RushThemeState.translateLang == k) { RushThemeState.update(ctx, translateLang = k) }
                }
            }
        }

        // Tema & Personalisasi
        SettingsCard("Tema & Personalisasi") {
            Text("Aksen Warna", color = RushColors.Text2, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                RushThemeState.Accents.forEach { acc ->
                    val sel = RushThemeState.accentId == acc.id
                    Box(
                        modifier = Modifier
                            .size(36.dp)
                            .clip(CircleShape)
                            .background(acc.color)
                            .then(if (sel) Modifier.border(3.dp, Color.White, CircleShape) else Modifier)
                            .clickable { RushThemeState.update(ctx, accentId = acc.id) },
                        contentAlignment = Alignment.Center
                    ) {
                        if (sel) Icon(RushtifyIcons.Check, null, tint = Color(0xFF05120A), modifier = Modifier.size(16.dp))
                    }
                }
            }
            Spacer(Modifier.height(12.dp))
            Text("Intensitas Aura: ${RushThemeState.auraIntensity}%", color = RushColors.Text2, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            androidx.compose.material3.Slider(
                value = RushThemeState.auraIntensity.toFloat(),
                onValueChange = { RushThemeState.update(ctx, auraIntensity = it.toInt()) },
                valueRange = 0f..100f,
                colors = androidx.compose.material3.SliderDefaults.colors(thumbColor = RushColors.Green, activeTrackColor = RushColors.Green)
            )
            SettingsSwitchRow(
                title = "Aksen Otomatis dari Sampul",
                subtitle = "Sesuaikan warna aksen dengan lagu aktif",
                checked = RushThemeState.autoAccent,
                onCheckedChange = { RushThemeState.update(ctx, autoAccent = it) }
            )
            SettingsSwitchRow(
                title = "Mode AMOLED Hitam Pekat",
                subtitle = "Latar #000000 untuk layar OLED & hemat daya",
                checked = RushThemeState.amoled,
                onCheckedChange = { RushThemeState.update(ctx, amoled = it) }
            )
            SettingsSwitchRow(
                title = "Mode Ringkas",
                subtitle = "Padatkan spasi daftar lagu & kartu",
                checked = RushThemeState.compactMode,
                onCheckedChange = { RushThemeState.update(ctx, compactMode = it) }
            )
            SettingsSwitchRow(
                title = "Hemat Animasi",
                subtitle = "Matikan transisi & animasi ringan di HP",
                checked = RushMotion.reduced,
                onCheckedChange = { RushMotion.reduced = it }
            )
            SettingsSwitchRow(
                title = "Mode Super Hemat Daya",
                subtitle = "Kurangi beban CPU & animasi saat memutar",
                checked = RushThemeState.powerSave,
                onCheckedChange = { RushThemeState.update(ctx, powerSave = it) }
            )
            Spacer(Modifier.height(6.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(RushColors.Bg)
                    .border(1.dp, RushColors.Line, RoundedCornerShape(10.dp))
                    .clickable {
                        try {
                            val il = Coil.imageLoader(ctx)
                            il.memoryCache?.clear()
                            @Suppress("OPT_IN_USAGE")
                            il.diskCache?.clear()
                            cacheMsg = "Cache gambar berhasil dibersihkan."
                        } catch (_: Throwable) {
                            cacheMsg = "Gagal membersihkan cache."
                        }
                    }
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(RushtifyIcons.Trash, null, tint = RushColors.Red, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text("Bersihkan Cache Gambar", color = RushColors.Text, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    Text(cacheMsg ?: "Bebaskan RAM & penyimpanan sampul lagu", color = RushColors.Muted, fontSize = 11.sp)
                }
            }
        }

        // Keamanan & Integrasi
        SettingsCard("Keamanan & Integrasi") {
            SettingsSwitchRow(
                title = "Kunci Aplikasi (PIN)",
                subtitle = "Lindungi koleksi dan riwayat pribadi",
                checked = RushThemeState.pinLockEnabled,
                onCheckedChange = { RushThemeState.update(ctx, pinLockEnabled = it) }
            )
            Spacer(Modifier.height(8.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(RushColors.Bg)
                    .border(1.dp, RushColors.Line, RoundedCornerShape(10.dp))
                    .clickable(onClick = onOpenYtLogin)
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(RushtifyIcons.User, null, tint = RushColors.Green, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text("Login YouTube Music / Google", color = RushColors.Text, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    Text("Sinkronisasi riwayat & rekomendasi akun", color = RushColors.Muted, fontSize = 11.sp)
                }
            }
            Spacer(Modifier.height(8.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(RushColors.Bg)
                    .border(1.dp, RushColors.Line, RoundedCornerShape(10.dp))
                    .clickable(onClick = onOpenWebUi)
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(RushtifyIcons.Globe, null, tint = RushColors.Text2, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text("Buka UI Web Lengkap (Cadangan)", color = RushColors.Text, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    Text("Mode web klasik dengan semua plugin", color = RushColors.Muted, fontSize = 11.sp)
                }
            }
        }

        // Tentang
        SettingsCard("Tentang") {
            Text(
                text = "RushTune Native v0.4.3.1 · 1-Proses Media3 ExoPlayer + Rust SQLite",
                color = RushColors.Muted,
                fontSize = 12.sp
            )
        }
        Spacer(Modifier.height(12.dp))
    }
}

@Composable
private fun SettingsCard(title: String, content: @Composable () -> Unit) {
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
private fun SettingsSwitchRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit
) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, color = RushColors.Text, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            Text(subtitle, color = RushColors.Muted, fontSize = 11.sp)
        }
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = RushColors.OnGreen,
                checkedTrackColor = RushColors.Green
            )
        )
    }
}
