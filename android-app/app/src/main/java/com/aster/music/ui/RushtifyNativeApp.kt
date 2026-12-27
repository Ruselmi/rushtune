package com.aster.music.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

enum class NativeTab { Home, Search, Ai, Library, Settings }

/**
 * Aplikasi Compose native "RushTune Native":
 * Beranda · Cari · Chat AI · Koleksi · Setelan · Mini dock · Pemutar penuh · Lirik sinkron · Antrean.
 */
@Composable
fun RushtifyNativeApp(
    holder: PlaybackHolder,
    action: String?,
    onActionConsumed: () -> Unit,
    onOpenWebUi: () -> Unit,
    onOpenYtLogin: () -> Unit,
    simple: Boolean = true
) {
    var tab by rememberSaveable { mutableStateOf(NativeTab.Home) }
    var segment by rememberSaveable { mutableStateOf(LibrarySegment.Favorites) }
    var showPlayer by rememberSaveable { mutableStateOf(false) }
    var showQueue by rememberSaveable { mutableStateOf(false) }
    var showLyrics by rememberSaveable { mutableStateOf(false) }
    var showLyricSettings by rememberSaveable { mutableStateOf(false) }
    var pendingAiPrompt by rememberSaveable { mutableStateOf<String?>(null) }
    var activeFeature by rememberSaveable { mutableStateOf(FeatureView.None) }
    val scope = rememberCoroutineScope()

    fun closeOverlays() {
        showQueue = false
        showLyrics = false
        showPlayer = false
        activeFeature = FeatureView.None
    }

    fun askAi(prompt: String) {
        if (simple) return
        closeOverlays()
        pendingAiPrompt = prompt
        tab = NativeTab.Ai
    }

    // Aksi dari widget, notifikasi, atau intent eksternal (rushtify_action).
    LaunchedEffect(action) {
        val a = action ?: return@LaunchedEffect
        when (a) {
            "play_pause" -> holder.toggle()
            "next" -> holder.next()
            "prev" -> holder.prev()
            "open_home" -> { closeOverlays(); tab = NativeTab.Home }
            "open_search" -> { closeOverlays(); tab = NativeTab.Search }
            "open_favorites" -> { closeOverlays(); tab = NativeTab.Library; segment = LibrarySegment.Favorites }
            "open_downloads" -> { closeOverlays(); tab = NativeTab.Library; segment = LibrarySegment.Downloads }
            "open_lyrics" -> {
                if (holder.track != null) {
                    showPlayer = true
                    showLyrics = true
                }
            }
            "open_radio" -> {
                closeOverlays()
                tab = NativeTab.Home
                scope.launch {
                    try {
                        val list = EngineApi.radio().distinctBy { it.key }
                        if (list.isNotEmpty()) holder.playTracks(list, 0)
                    } catch (e: CancellationException) {
                        throw e
                    } catch (_: Throwable) {
                    }
                }
            }
            "open_app" -> closeOverlays()
        }
        onActionConsumed()
    }

    Box(Modifier.fillMaxSize().background(RushColors.Bg)) {
        Column(Modifier.fillMaxSize()) {
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))
            ) {
                if (activeFeature != FeatureView.None) {
                    when (activeFeature) {
                        FeatureView.RoomParty -> RoomPartyScreen(holder = holder, onBack = { activeFeature = FeatureView.None })
                        FeatureView.StemMixer -> StemMixerScreen(holder = holder, onBack = { activeFeature = FeatureView.None })
                        FeatureView.Equalizer -> EqualizerScreen(holder = holder, onBack = { activeFeature = FeatureView.None })
                        FeatureView.InstrumentStudio -> InstrumentStudioScreen(onBack = { activeFeature = FeatureView.None })
                        FeatureView.ImportPlaylist -> ImportPlaylistScreen(holder = holder, onBack = { activeFeature = FeatureView.None })
                        FeatureView.SleepTimer -> SleepTimerScreen(holder = holder, onBack = { activeFeature = FeatureView.None })
                        FeatureView.SpotifyAccount -> SpotifyAccountScreen(
                            onBack = { activeFeature = FeatureView.None },
                            onOpenYtLogin = onOpenYtLogin,
                            onOpenImport = { activeFeature = FeatureView.ImportPlaylist }
                        )
                        FeatureView.None -> Unit
                    }
                } else {
                AnimatedContent(
                    targetState = tab,
                    transitionSpec = {
                        fadeIn(tween(RushMotion.dur(200))) togetherWith fadeOut(tween(RushMotion.dur(130)))
                    },
                    label = "tab",
                    modifier = Modifier.fillMaxSize()
                ) { t ->
                    when (t) {
                        NativeTab.Home -> HomeScreen(
                            holder = holder,
                            onOpenSearch = { tab = NativeTab.Search },
                            onOpenLibrary = { seg -> segment = seg; tab = NativeTab.Library },
                            onOpenWebUi = onOpenWebUi,
                            onAskAi = { p -> askAi(p) },
                            simple = simple
                        )
                        NativeTab.Search -> SearchScreen(
                            holder = holder,
                            onAskAi = { p -> askAi(p) },
                            simple = simple
                        )
                        NativeTab.Ai -> AiChatScreen(
                            holder = holder,
                            initialPrompt = pendingAiPrompt,
                            onInitialPromptConsumed = { pendingAiPrompt = null }
                        )
                        NativeTab.Library -> if (simple) {
                            SimpleFavoritesScreen(holder = holder)
                        } else {
                            LibraryScreen(
                                holder = holder,
                                segment = segment,
                                onSegmentChange = { segment = it },
                                onAskAi = { p -> askAi(p) }
                            )
                        }
                        NativeTab.Settings -> SettingsScreen(
                            holder = holder,
                            onOpenWebUi = onOpenWebUi,
                            onOpenYtLogin = onOpenYtLogin,
                            onOpenLyricsSettings = { showLyricSettings = true },
                            onOpenFeature = { f -> activeFeature = f }
                        )
                    }
                }
                }
            }
            DockSlot(visible = holder.track != null) {
                MiniDock(holder = holder, onOpen = { showPlayer = true })
            }
            BottomNav(
                current = tab,
                hasTrack = holder.track != null,
                onSelect = { activeFeature = FeatureView.None; tab = it },
                onOpenPlayer = { showPlayer = true },
                simple = simple
            )
        }

        if (showLyricSettings && !simple) {
            LyricsSettingsPanel(onClose = { showLyricSettings = false })
        }

        PlayerOverlayHost(
            holder = holder,
            showPlayer = showPlayer,
            showLyrics = showLyrics,
            showQueue = showQueue,
            onClosePlayer = { closeOverlays() },
            onOpenLyrics = { showLyrics = true },
            onOpenQueue = { showQueue = true },
            onCloseLyrics = { showLyrics = false },
            onCloseQueue = { showQueue = false },
            onOpenWebUi = onOpenWebUi,
            simple = simple
        )
    }
}
