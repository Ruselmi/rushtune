# Audit Fitur Rushtify: UI Baru (Compose & Slint) vs Sistem Lama (Web)

Tanggal audit: 2026-12-26  
Sumber pembanding: `web-ui/index.html`, `src/lib.rs`, `android-app/.../ui/*.kt`, `ui/*.slint`, `desktop-slint/src/main.rs`

---

## 1. Penyebab Bug Utama yang Ditemukan

1. **Bug SQLite / Engine `127.0.0.1:7180` "Tidak Konek" di HP**
   - Di HP terpasang **dua APK sekaligus**: `com.rushtify.musik` (release baru) dan `com.rushtify.musik.beta` (debug lama).
   - Keduanya berebut bind ke port yang sama (`127.0.0.1:7180`), sehingga koneksi SQLite/HTTP bisa menggantung atau timeout (`/api/db/stats` timeout saat keduanya hidup).
   - **Solusi:** Hapus `com.rushtify.musik.beta` dan sisakan hanya `com.rushtify.musik` (1 proses).
2. **Bug Lirik Tidak Sinkron & Mode Panggung Dobel**
   - `PlaybackHolder` hanya mem-poll posisi ExoPlayer setiap `500ms` (kurang presisi untuk lirik per kata/baris).
   - `EngineApi.lyrics()` perlu menormalkan timestamp detik vs milidetik.
   - `stageMode` di `PlayerOverlay.kt` tidak punya `return@Column`, sehingga `LyricsStream` tetap ter-render di bawahnya dan posisi tidak memakai `rememberLyricPosition` + `syncOffsetMs`.
   - **Solusi:** Ditambahkan mode `highPrecisionSync` (`150ms`) saat layar Lirik dibuka, normalisasi timestamp detik→ms, perbaikan `stageMode`, dan tombol cepat offset `-0.5s / 0 / +0.5s`.

---

## 2. Fitur yang Sudah Ada & Aktif di UI Baru

| Fitur | Android Compose | Windows Slint | Endpoint / Engine |
|---|:-:|:-:|---|
| Beranda + Filter Mood (`Semua`, `Santai`, `Fokus`, `Energi`, `Indonesia`) | ✅ | ✅ | `/api/trending`, `/api/charts`, `/api/search` |
| Pencarian + Autocomplete Suggestions (fix bug `&country=ID`) | ✅ | ✅ | `/api/search`, `/api/search-suggestions` |
| Chat AI (Model picker, `Low/Medium/High/XHigh`, Quiz, Simpan Playlist, Riwayat) | ✅ | ✅ | `/api/ai/models`, `/api/ai/chat` |
| Koleksi (Favorit, Unduhan, Playlist, Buat Playlist, Riwayat bersih) | ✅ | ✅ (Favorit/Unduh/Charts) | `/api/db/*`, `/api/downloads` |
| Menu Aksi Lagu (`⋮`: Putar Berikutnya, Favorit, Unduh, Playlist, Tanya AI) | ✅ | ⏳ | `/api/db/*`, `/api/download` |
| Room Party (Buat, Gabung, Poll, Keluar) | ✅ | ⏳ shortcut | `/api/party/*` |
| Stem AI Mixer (Pisah stem + 4 fader + preset Karaoke/Acapella) | ✅ | ⏳ shortcut | `/api/stems/*` |
| Equalizer 5-Band Hardware + Bass Boost + Kecepatan Putar (`0.75x–2.0x`) | ✅ | ⏳ shortcut | `android.media.audiofx` |
| Alat Musik Studio (Piano/Gitar/Synth/Bass + Oktav + Transpose + Drum Pad) | ✅ | ⏳ shortcut | `AudioTrack` PCM native |
| Impor Playlist (Spotify URL / Teks massal) | ✅ | ⏳ shortcut | `/api/spotify/playlist` |
| Waktu Tidur / Sleep Timer (`15/30/45/60m` + Akhir Lagu) | ✅ | ⏳ shortcut | Native timer |
| Akun & Login Google / YT Music & Token Spotify | ✅ | ⏳ | `/api/account/*` |
| Lirik (Panggung, Kord/Aktor + Transpose live, Terjemahkan, Frase/Roman, Offset) | ✅ | ⏳ dasar | `/api/lyrics`, `/api/chords`, `/api/translate` |
| Setelan (Kualitas Audio, Crossfade, SponsorBlock, Canvas, Bahasa, 5 Aksen, Auto-Accent, AMOLED, Aura, Mode Ringkas, Hemat Daya, Kunci PIN toggle) | ✅ | ✅ (sebagian) | `SharedPreferences` |

---

## 3. Fitur Lama yang MASIH HILANG di UI Baru

### Prioritas P0 (Paling Penting & Sering Dipakai)
| # | Fitur Hilang | ID / Referensi Lama | Endpoint Backend | Status |
|---|---|---|---|---|
| 1 | **Rapor Tahunan / Rushtify Wrapped** | `modalRushtifyWrapped`, `btnOpenWrappedModal` | `/api/db/stats`, `/api/db/history` | Belum ada di Compose & Slint |
| 2 | **Statistik & Grafik Mendengarkan** (Top artis, top lagu, jam dengar, grafik bar/tren) | `view-statistics`, `data-view="statistics"` | `/api/db/stats`, `/api/db/history` | Belum ada di Compose & Slint |
| 3 | **Halaman Detail Artis & Detail Album** (+ "Tanya AI tentang Album" & "AI Acak Album") | `view-artist`, `view-album`, `btnAlbumAskAi`, `btnAlbumMoreAiShuffle` | `/api/artist`, `/api/album` | Belum ada di Compose & Slint |
| 4 | **Antrean 2-Bagian** (`Daftar Musik Fix` + garis pembatas + `Calon Daftar Musik` infinite scroll, tombol `+`, seret/geser naik-turun) | Queue Web UI | `/api/radio` | Compose baru antrean tunggal |
| 5 | **Audio Playback Native Windows Slint** (saat ini `desktop-slint` baru UI + kontrol API, belum memutar suara) | `rodio` / web `<audio>` | `/api/proxy-audio` | Perlu `rodio` / audio stream |

### Prioritas P1 (Fitur Kuat & Produktivitas Musik)
| # | Fitur Hilang | ID / Referensi Lama | Endpoint Backend | Status |
|---|---|---|---|---|
| 6 | **Pencarian Lirik Manual, Editor Lirik Kustom & Sync Cloud** | `modalManualLyrics`, `inputManualLyricsModal` | `/api/lyrics/candidates`, `/api/lyrics/custom`, `/api/lyrics/sync-cloud` | Belum ada di Compose & Slint |
| 7 | **Share Kartu Lirik (Lyric Card Image)** | `modalLyricCard` | Render lokal | Belum ada di Compose & Slint |
| 8 | **Pemutar & Impor File Musik Lokal** (MP3/FLAC/WAV dari penyimpanan HP/PC) | `view-local`, `localImportBtn` | Storage / File picker | Belum ada di Compose & Slint |
| 9 | **Smart Playlists & Community Playlists** | `view-smart-playlists` | `/api/ai/smart-playlist`, `/api/community-playlists`, `/api/random-playlist` | Belum ada di Compose & Slint |
| 10 | **Manajer Cache 2-Tier & Offline Manager** (cache sementara 250 MB, promosi otomatis 3–5x putar ke cache tetap, hapus per item) | `view-offline` | `/api/downloads`, `/api/downloads/delete` | Belum ada UI terkelola |
| 11 | **AI Canvas Viewer** (pratinjau HTML/SVG/Markdown/DOCX dari jawaban AI) | `geminiCanvasPanel` | WebView on-demand | Belum ada di Compose & Slint |
| 12 | **Onboarding Awal (Pilih Nama & Setup Pertama) & Layar Kunci PIN Aktif** | `modalRushtifyOnboarding`, `pinSetupModal` | `/api/security/lock` | Toggle ada, layar lock aktif belum |

### Prioritas P2 (Tambahan & Pengalaman Ekstra)
| # | Fitur Hilang | ID / Referensi Lama | Endpoint Backend | Status |
|---|---|---|---|---|
| 13 | **Mini-Game Tebak Lagu** | `view-guess`, `guessStage` | `/api/charts`, `/api/search` | Belum ada di Compose & Slint |
| 14 | **Last.fm Scrobbling** | `view-lastfm` | `/api/lastfm/*` | Belum ada di Compose & Slint |
| 15 | **Audio Visualizer Real-time & Video/MV Player + Chromecast** | `view-visualizer`, `CastOptionsProvider` | `/api/video-search` | Hanya ada di UI Web cadangan |
| 16 | **Galeri Tema Lengkap, Font Kustom, Ubah Ikon App & Pintasan Keyboard** | `view-themes`, `settingFontStyle`, `modalShortcuts` | Preferensi lokal | Sebagian (5 aksen + AMOLED) |
| 17 | **Pengelola / Preview 7 Widget Layar Utama** | `view-widgets` | `RushtifyWidgets.kt` | Widget aktif, UI pengelola belum |
| 18 | **Playlist Kolaboratif** | `view-collab` | `/api/party/*` | Belum ada di Compose & Slint |
| 19 | **Pengaturan Bahasa Dinamis Penuh (i18n)** (saat ini simpan kode bahasa, belum terjemahkan seluruh label UI Compose/Slint) | `settingLanguage` | Lokal | Sebagian |

---

## 4. Roadmap Implementasi Disarankan

1. **Tahap 1 (Data & Analisis):** Layar **Statistik & Grafik Mendengarkan** + **Rapor Tahunan / Wrapped** (baca langsung dari SQLite `/api/db/stats` & `/api/db/history`) + **Detail Artis & Album**.
2. **Tahap 2 (Pemutaran & Lirik):** **Antrean 2-Bagian** (Fix + Calon infinite scroll + geser naik/turun) + **Pencarian Lirik Manual** + **Kartu Lirik**.
3. **Tahap 3 (Offline & AI):** **Impor File Musik Lokal** + **Manajer Cache 2-Tier (250 MB)** + **AI Canvas Viewer** + **Smart Playlists**.
4. **Tahap 4 (Windows Slint & Ekstra):** Audio playback native di `desktop-slint` + **Tebak Lagu**, **Last.fm**, **Visualizer/MV**, dan layar **Kunci PIN** aktif.

---

## 5. Catatan Perbaikan 2026-12-26 (malam): lirik, halaman artis, Android

- **Lirik salah lagu**: `src/providers/mod.rs` kini mencocokkan judul + artis ke hasil kandidat sebelum dipakai (`title_matches_expected`), tidak lagi mengambil hasil #0 NetEase/LRCLIB/Lrcred/Kugou/Unison. Terverifikasi di engine desktop: Melukis Senja (BetterLyrics, word), Harvey/Her's, Sial/Mahalini, Satu Bulan/Bernadya, Hati-Hati di Jalan/Tulus, Doremi/Budi Doremi. Limitasi: Lrcred 0 hasil untuk "Harvey Her's" (memang tidak ada di indeksnya).
- **Halaman artis kemasukan lagu asing**: `src/innertube.rs` memfilter `top_tracks` dengan `artist_name_matches` (token nama artis; kolaborasi lolos, cover artis lain tidak) + fallback query "lagu"/"songs"; fallback `/api/search` di web UI juga disaring. Terverifikasi: Budi Doremi, Tulus, Fourtwnty, Sheila On 7.
- **Search Android gagal saat cold start**: timeout search 6 dtk → 12/15 dtk + 1x ulang; readTimeout `/api/search` di `MainActivity` 30 dtk.
- **POST dari WebView Android kehilangan body**: `shouldInterceptRequest` tidak membawa body. Ditambah `AndroidApp.apiFetch` + shim `window.fetch` (hanya aktif bila `AndroidApp.apiFetch` ada; desktop tidak terpengaruh), header `content-length`/`transfer-encoding`/`expect` tidak lagi disalin; engine time out baca header 10 dtk, body 2,5 dtk.
- **Engine gagal mulai/port 7180 bentrok**: bind sinkron di `start_engine_impl` + `RunningGuard`, `startRushtifyEngine` dipindah ke companion (`@JvmStatic`), retry 5x, `retryEngineIfNeeded()` dipanggil UI, status `engineStarted` jujur.
- **Play sebelum MediaController siap**: `HybridBridge` menyimpan `pendingPlay` + retry connect 6x.
- **Build 32-bit & APK terpisah**: `jniLibs/armeabi-v7a/librushtify.so` ditambahkan; `abiFilters` diganti ABI splits Gradle `include("arm64-v8a", "armeabi-v7a")` dengan `isUniversalApk = false` → `app-arm64-v8a-*.apk` dan `app-armeabi-v7a-*.apk`. Release disalin ke `dist/Rushtify-Android-64bit.apk` (arm64-v8a, 19.183.532 B, sha 697FA1717F) dan `dist/Rushtify-Android-32bit.apk` (armeabi-v7a, 15.036.760 B, sha E6C065A62B); APK universal lama dipindah ke `D:\temp\opencode\backup_dist_20261227\`. `x86_64` (emulator) tidak disertakan. Build armv7 butuh wrapper `armv7a-linux-androideabi24-clang` (lihat `D:\temp\opencode\build_so_armv7.cmd`).
- **Teruji di HP utama CPH2591 (arm64-v8a, Android 15)**: APK debug 64-bit hasil split; `/api/diagnostics`, `/api/search` (20 hasil), `/api/artist` Budi Doremi (12, semua cocok), `/api/lyrics` Melukis Senja (BetterLyrics word) dijawab engine Android; shim `fetch`→`AndroidApp.apiFetch` terbukti dengan POST playlist (201) + DELETE (200); playback ExoPlayer PLAYING dan metadata media session sesuai lagu setelah perbaikan.
- **Dua bug tambahan hasil uji HP (sudah diperbaiki & diuji)**: (1) `applyTrackThumbnail` (index.html) melempar `TypeError ... .trim is not a function` bila item antrean punya `id`/`thumbnail` non-string → kini dipaksa string; (2) `_hybridQueuePayload` (player-core.js) memakai indeks 0 (lagu antrean lama) bila lagu aktif tidak ada di antrean saat `playTrack(track, false)` → kini memakai lagu aktif sebagai item native tunggal, sehingga ExoPlayer memutar lagu yang sama dengan UI.
- **Belum terverifikasi di HP**: APK split 32-bit di HP Samsung SM-G390Y (koneksi ADB tidak stabil saat dicoba; build universal 32-bit sebelumnya sudah terbukti menjalankan engine, search, artis, lirik); tombol "Berikutnya" login Google belum diperbaiki.

## 6. Catatan Perbaikan 2026-12-27: antrean, Daftar Musik Fix, rekomendasi Radio

- **Lagu masuk ke Calon, bukan Daftar Musik Fix**: `addToQueueNext`/`addToQueueEnd` kini memanggil `addToFixedQueue(track, true/false)`; lagu yang sedang diputar dilewati (tidak boleh dobel). Tombol tambah di dock saat ini hanya memberi tahu bahwa lagu yang sedang diputar tidak ditambahkan.
- **Urutan putar native salah / auto-advance melompat**: `_buildPlannedOrder()` menyusun `[lagu aktif, ...fixedQueue, ...sisa queue setelah posisi aktif]` dengan dedup id (fallback judul|artis); payload ke ExoPlayer selalu `index: 0`, `shuffle: false`, repeat hanya `one` bila mode repeat satu lagu. `_onNativeTrackChanged` membaca snapshot `_hybridOrder` sehingga next/previous dari notifikasi/lockscreen/earphone mengonsumsi Fix (splice) atau memajukan `queueIndex` Calon; event untuk lagu yang sama diabaikan.
- **Mutasi antrean tidak sampai ke ExoPlayer**: ditambah `HybridBridge.syncQueue` + `applySyncQueue` + `parseItems` + `sameQueue` + `pendingSync` (Kotlin) dan `@JavascriptInterface hybridSyncQueue` (MainActivity). Sync diterapkan hanya bila item pertama payload sama dengan lagu yang sedang diputar di ExoPlayer dan posisi putar dipertahankan.
- **Shuffle merusak Daftar Musik Fix**: blok di `toggleShuffle` yang memutar/menggeser fixedQueue dihapus; kini hanya mengacak Calon dengan lagu aktif di depan, lalu menyinkronkan mode + antrean native.
- **Rekomendasi Radio milik lagu lama**: `loadRadioForTrack` memakai nomor urut permintaan (`radioRecsSeq`) + `radioRecsForId` + status `radioRecsLoading`; hasil basi dibuang, daftar dikosongkan saat ganti lagu, dan pesan "Memuat rekomendasi untuk lagu ini..." ditampilkan.
- **Verifikasi**: harness Node (`player-core.js` + `hybrid-audio.js` dengan stub `AndroidApp`) 22 pemeriksaan lulus (payload awal, addToFixed/dedup, auto-advance & previous native, sync saat lagu Fix aktif, guard reset indeks 0, toggle shuffle, repeat, planned order, move/remove, `loadMoreCandidates`).

## 7. Catatan 2026-12-27: wizard onboarding selera musik

- **Wizard onboarding baru** (`web-ui/onboarding.js`, overlay `#rushtifyOnboarding`, z-index 6985) menggantikan modal nama lama: nama → genre (16, bisa difilter) → musisi (saran kurasi + pencarian `/api/search?q=...&filter=artists`) → daftar lagu untukmu (maks 60, tampil 40, progresif dengan progres bar & skeleton).
- **Integrasi beranda**: `renderQuickPicks` memakai `RushtifyOnboarding.getTasteTracks()` saat perpustakaan belum beraktivitas; `getTopListenArtists` memberi bonus pada musisi pilihan sehingga rak "Karena kamu suka X" muncul; listener `rushtify:taste-updated` menyegarkan Quick Picks, grid, dan beranda personal; `ensureTasteTracks()` dipanggil di init idle untuk memperbarui cache 14 hari.
- **Tombol buka ulang**: `btnSettingsTasteOnboarding` (Pengaturan) dan `btnAccTasteOnboarding` (modal akun). `openOnboardingModal()` lama kini hanya memanggil wizard ini.
- **Penyimpanan**: `localStorage.rushtify_taste_profile_v1` (`{name, genres, artists, skipped, doneAt}`), `localStorage.rushtify_taste_tracks_v1` (`{savedAt, tracks}`), flag `rushtify_onboarded=1`; event `rushtify:taste-updated`. Tidak ada endpoint engine baru.
- **Kunci aplikasi**: saat app terkunci wizard menunggu event `rushtify:applock-hidden` (ditambahkan di `AppLock.hideLockScreen`).
- **Verifikasi**: harness UI Chrome headless 23/23 + 7/7 lulus, tanpa error console; screenshot di `artifacts/onboarding/`. **Belum diuji di HP Android** — APK debug+release sudah dibangun ulang dengan web-ui ini, tetapi ADB belum tersambung.