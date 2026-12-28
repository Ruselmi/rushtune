# RushTune Master PRD & 5-Stage Agent Handoff (`rombak.md`)

> Dokumen ini dirancang agar **Gemini Antigravity** atau AI coding agent lain bisa langsung melanjutkan rombak **RushTune** dari nol konteks tanpa riset ulang.
> **Visi:** Ringan (`40 MB` UI / `12 MB` `:audio`), cepat (`< 600 ms` stream baru, `< 100 ms` cache), CPU `< 10%`, `0%` auto-skip, setara **Metrolist** + **Spotify** + **Apple Music**.

---

## 0. Agent Context & Environment Cheat Sheet (WAJIB BACA)

| Item | Nilai / Aturan |
| :--- | :--- |
| **Workspace Utama** | `C:\Users\rusel\.gemini\antigravity\scratch\rushtune` |
| **Repo Referensi Metrolist** | `C:\Users\rusel\.gemini\antigravity\scratch\metrolist` |
| **GitHub Repo** | `https://github.com/Ruselmi/rushtune.git` (HEAD terakhir pushed: `e4cd9fb`) |
| **Android Package** | `applicationId = "com.rushtune.musik"`, `namespace = "com.aster.music"` (**jangan ubah `namespace`** agar simbol JNI `librushtify.so` tetap aman) |
| **Dual Asset Sync Rule** | Setiap edit di `web-ui/` **WAJIB** disalin ke **KEDUA** folder: `android-app\app\src\main\assets\` **dan** `android-app\app\src\main\assets\web\` |
| **Android Build** | `Set-Location android-app; .\gradlew.bat assembleRelease --console=plain` (Gradle heap `-Xmx3072m` sudah diset) |
| **Windows Rust Build** | `$env:CARGO_TARGET_DIR='D:\cargo\target'; cargo +stable-x86_64-pc-windows-msvc build --release` → copy `D:\cargo\target\release\rushtify.exe` ke `rushtune.exe`, `dist\rushtify-engine.exe`, dan `dist\release-v2.0.0\RushTune-Windows-x64.exe` |
| **ADB & Target HP** | `D:\AndroidSdk\platform-tools\adb.exe` · Device ID: `59I78HNV4LIBX8HA` |
| **Aturan Versi & GitHub** | Pola versi **`0.x` naik `+0.1`**. Target rilis berikutnya: **`v0.3` stable**. **Jangan push ke GitHub** sebelum user selesai cek di HP |
| **Gotchas Penting** | 1. Jangan hapus/rename ID DOM lama di `web-ui/index.html`.<br>2. Jangan spoof `userAgentString` di `YtMusicLoginActivity.kt` (bikin tombol Next Google macet).<br>3. Terjemahan Mozhi wajib pakai delimiter ` \|\|\| `.<br>4. Jangan pernah ketik, log, atau simpan password Google user.<br>5. `SimpleCache 250 MB` adalah **disk storage**, **bukan RAM** (RAM index `~1–2 MB`). |

### Status Lokal Terakhir (Sudah Selesai — Jangan Dikerjakan Ulang)
- [x] **Android Native GitHub Auto-Updater** (`MainActivity.kt`, `AndroidManifest.xml`, `res/xml/file_paths.xml`) + `getMaterialYouPalette()` + `VISITOR_DATA`/`DATASYNC_ID`/`SESSION_INDEX` di `YtMusicLoginActivity.kt`.
- [x] **Settings Material 3 Expressive Tenang (`data-tone="calm"`)**: Hub → 8 sub-halaman di Mobile, 2-kolom split-pane di Desktop (`≥960px`), Liquid Glass (iOS 26/27) toggle, Gaya Mini-Player/Slider/Artwork, **8 Ikon Aplikasi**, **Pratinjau Lirik Langsung**.
- [x] **Wrapped Story Mode** 10-slide + **Buat Playlist Wrapped** (sudah diperbaiki dari bug terselip di `#pinSetupModal`).
- [x] **Home**: Speed Dial (3×3 / 6 kolom + pin), Favorit yang Terlupakan, promo Wrapped.
- [x] **Tebak Lagu**: Sistem Poin/Level (Lv. 1–5) + Papan Skor Top 15 + `guess-game.js` **di-embed di `src/main.rs`**.
- [x] **Now Playing**: Bar aksi bawah ala Metrolist (`#lyricsMetrolistBar`) + modal **Tentang Lagu / Detail Lagu** (`#modalSongDetails`).
- [x] **Smooth Crossfade/Ramp** dasar di `HybridBridge.kt` & `player-core.js`, `applyAppLanguage()` diperluas ke 8 bahasa, `#cardHubStemMixer` & `#cardHubAppearance` diperbaiki.
- [x] Build lokal terbaru ada di `dist/release-v2.0.0/` (`arm64-v8a` 19.33 MB, `armeabi-v7a` 15.18 MB, `Windows-x64.exe` 0 error) — **belum di-push ke GitHub**.

---

## 1. Target KPI & Spesifikasi Audio/Memori

| Metrik | Target | Cara Ukur |
| :--- | :--- | :--- |
| **Android FG Ultra-Ringan (Native Views, 0 WebView, 0 Rust)** | **`~35–45 MB` PSS** (`40 MB`) | `adb shell dumpsys meminfo com.rushtune.musik` |
| **Android FG WebView UI Lengkap** | `< 90 MB` PSS | `adb shell dumpsys meminfo com.rushtune.musik` |
| **Android BG / Mode Ringan (`:audio` ExoPlayer + Offload)** | **`~12–18 MB` PSS** (`12 MB`) | `dumpsys meminfo` proses `:audio` |
| **Android CPU Max** | **`< 10%` peak** (`< 3%` Offload) | `adb shell top -n 1` |
| **Time-to-First-Audio (TTFA)** | `< 600 ms` (baru) / `< 100 ms` (cache) | Logcat klik → `STATE_READY` |
| **Auto-Skip karena error jaringan sesaat** | **`0%`** | Uji putar 30 menit + simulasi 403 |

### Spesifikasi Ringkas Audio Lanjutan
- **Hybrid `DSEE-Lite DSP` + `4-Layer Neural BWE Lite`:** Low–mid `< 8 kHz` dibiarkan 100% asli + EBU R128 + soft limiter; **4-Layer Tiny Depthwise-Separable 1D-CNN** (`FP16/INT8`, bobot `~60–150 KB`, `< 1.5 MB` RAM, `~1.5–3%` CPU, **tanpa ONNX/TFLite 30 MB**) hanya memproses pita **`8–20 kHz`**. Auto-bypass ke **Hardware Audio Offload** saat layar mati / Mode `12 MB`.
- **Bluetooth AAC Anti-Double-Transcoding:** Deteksi codec aktif via `AudioDeviceInfo` / `BluetoothA2dp`, badge **`SBC / AAC / aptX / LDAC`**, otomatis pilih stream asli **AAC/M4A (`itag 140/141`)** saat tersambung headphone AAC.
- **Audio Output Switcher:** `MediaRouter2` (Android) & `HTMLMediaElement.setSinkId()` (Windows/Web).
- **Deteksi Musik 5 Detik (Dual Engine):** Shazam/Vibra fingerprint 5 dtk (lagu sekitar, gratis) + Hum-to-Search 5–10 dtk (dengungan/siulan/nada acak via AudD/ACRCloud + fallback Gemini Audio).

---

## 2. Roadmap 5 Tahap (Agent-Ready Checklists)

### Tahap 1 — Engine Audio Metrolist & Audio Enhancement
**Target File:** `android-app/app/src/main/java/com/aster/music/RushtifyMediaService.kt`, `HybridBridge.kt`, `StemAudioProcessor.kt`, `web-ui/player-core.js`

- [ ] Pasang Media3 **`SimpleCache` + `LeastRecentlyUsedCacheEvictor(250 MB disk)`** (bisa diatur `100 MB–1 GB`; RAM index `~1–2 MB`).
- [ ] Ganti sumber audio ExoPlayer dari proxy `127.0.0.1:7180` ke **`ResolvingDataSource` direct** ke `googlevideo.com`.
- [ ] Implementasi **`StreamUrlCache`** persisten (expiry-aware, LRU) + **parallel client race** InnerTube.
- [ ] Tambahkan **silent retry 2× lintas client** di dalam `ResolvingDataSource` sebelum emit `PlaybackException` (`0%` auto-skip).
- [ ] Aktifkan **Hardware Audio Offload** & bypass zero-copy `AudioProcessor` saat DSP mati / layar mati.
- [ ] Implementasi **Hybrid `DSEE-Lite DSP` + `4-Layer Neural BWE Lite`** (low–mid `< 8 kHz` asli, 4-layer Conv1D `~60–150 KB` di `8–20 kHz`, `< 1.5 MB` RAM).
- [ ] Tambahkan **`VolumeNormalizationAudioProcessor`**, **`SilenceDetectorAudioProcessor`**, dan **Automix / Crossfade**.
- [ ] Tambahkan **Bluetooth AAC Auto-Match (`itag 140/141`)** + badge codec + **Audio Output Switcher** (`MediaRouter2` / `setSinkId()`).
- [ ] Tambahkan toggle **Auto-Skip saat Error** (default `OFF`) & **Kualitas Wi-Fi vs Seluler** terpisah.
- [ ] Pre-resolve URL lagu berikutnya saat progres lagu aktif mencapai `10%`.

**Verifikasi:** `gradlew assembleRelease` (`0 error`) + uji putar langsung di HP (TTFA `< 600 ms`, `< 100 ms` cache, 0 auto-skip).

**Prompt Handoff Siap-Pakai (Tahap 1):**
```text
Baca C:\Users\rusel\.gemini\antigravity\scratch\rushtune\rombak.md dan kerjakan Tahap 1 saja:
pasang ResolvingDataSource direct ke googlevideo.com + SimpleCache 250 MB disk + parallel client race
+ silent retry 2x anti-auto-skip + Hardware Audio Offload + Hybrid DSEE-Lite DSP & 4-Layer Neural BWE Lite
di RushtifyMediaService.kt / HybridBridge.kt / player-core.js. Jangan push ke GitHub dulu.
```

---

### Tahap 2 — Hemat RAM (`40 MB` / `12 MB`) & Pemecahan Monolit `index.html`
**Target File:** `web-ui/index.html` (`31k+` baris), `web-ui/core/*.js`, `web-ui/lazy/*.js`, `android-app/.../MainActivity.kt`, `src/main.rs`

- [ ] Siapkan jalur **Android Ultra-Ringan (`~35–45 MB` PSS):** Native Views / `RecyclerView` (0 WebView, 0 `librushtify.so`), SQLite native + OkHttp, thumbnail `RGB_565` (max cache `8 MB`), nol blur real-time.
- [ ] Pisahkan proses **Mode Ringan / Background (`:audio`)** khusus ExoPlayer + MediaSession (target **`~12–18 MB` PSS** tanpa Activity UI).
- [ ] Pecah `web-ui/index.html` menjadi:
  - `core/`: `home.js`, `search.js`, `library.js`, `now-playing.js`, `artist-album.js`, `settings.js`, `i18n.js`.
  - `lazy/` (dynamic `import()`, **0 RAM saat tutup**): `ai-chat.js`, `instruments.js`, `party.js`, `stem-mixer.js`, `recognition.js`, `eq-wizard.js`, `wrapped.js`, `guess-game.js`.
- [ ] Terapkan **`content-visibility: auto`** & virtual list untuk antrean, hasil cari, dan riwayat.
- [ ] Bersihkan duplikat CSS/DOM/listener; matikan semua timer/visualizer/polling saat background & destroy WebView pada `TRIM_MEMORY_UI_HIDDEN`.
- [ ] Pastikan `src/main.rs` meng-embed semua file `core/` & `lazy/` yang baru dan sinkronkan ke 2 folder asset Android.

**Verifikasi:** `index.html` `< 250 KB`, `verify_js.js` `0 error`, `dumpsys meminfo` sesuai KPI.

**Prompt Handoff Siap-Pakai (Tahap 2):**
```text
Baca C:\Users\rusel\.gemini\antigravity\scratch\rushtune\rombak.md dan kerjakan Tahap 2:
pecah web-ui/index.html menjadi core/ + lazy/ dynamic import, optimasi RAM WebView/background,
dan siapkan jalur Ultra-Ringan 40 MB + proses :audio 12 MB. Sinkronkan 2 folder asset Android.
```

---

### Tahap 3 — Tuntaskan Fitur Dasar Pemutar (Metrolist + Spotify + Apple Music)
**Target File:** `web-ui/core/*`, `android-app/.../YtMusicLoginActivity.kt`, `android-app/.../MainActivity.kt`

- [ ] **Menu `⋮` Seragam** di semua lagu (Putar Berikutnya, Tambah Antrean, **Swipe-to-Queue**, Mulai Radio, Lihat Artis, Lihat Album, Unduh Offline, Tambah Playlist, Bagikan, **Tentang Lagu / Song Credits**).
- [ ] **Now Playing Terpadu 3-Tab (`Antrean · Lirik · Terkait`)** dengan swipe sampul, bar aksi bawah Metrolist, badge codec/bitrate (Opus/AAC/FLAC), opsi **Canvas / Visual Loop** ringan, dan **Sing Vocal Slider** (Karaoke PCM).
- [ ] **Halaman Profil Artis** (banner, bio, top songs, diskografi album/single, artis serupa, Acak/Radio) & **Detail Album** (tahun, jumlah lagu, durasi total, simpan/unduh).
- [ ] **Mood & Genres** (`MoodAndGenresScreen`) & **New Releases** (`NewReleaseScreen`).
- [ ] **Koleksi (Library)**: chip filter (`Playlist · Lagu · Album · Artis · Unduhan · Podcast`), **Pin Favorit** di atas, sortir (`Terbaru · A–Z · Sering Diputar`), dan **Auto-Playlists** (`Cache`, `Top Played`, `Favorit`, `Baru Ditambahkan`).
- [ ] **Pencarian**: tab `Online / Lokal`, saran instan, **Voice Search**, dan filter kategori.
- [ ] **Multi-Channel YouTube Picker** pada alur Google Login (setelah `SAPISID` + `VISITOR_DATA` + `DATASYNC_ID` + `SESSION_INDEX`).

**Verifikasi:** Uji navigasi Home → Search → Artis/Album → Menu `⋮` → Now Playing 3-Tab → Library di Android & Windows.

**Prompt Handoff Siap-Pakai (Tahap 3):**
```text
Baca C:\Users\rusel\.gemini\antigravity\scratch\rushtune\rombak.md dan kerjakan Tahap 3:
tuntaskan Menu ⋮ seragam, Now Playing 3-Tab (Antrean/Lirik/Terkait) + swipe sampul, halaman Artis & Album lengkap,
Library filter/sort/pin/Auto-Playlists, Mood & Genres, New Releases, dan Multi-Channel Google Login.
```

---

### Tahap 4 — Paritas Settings Penuh, Utilitas & Personalisasi
**Target File:** `web-ui/core/settings.js`, `web-ui/lazy/recognition.js`, `web-ui/lazy/eq-wizard.js`, `web-ui/lazy/wrapped.js`, `android-app/...`

- [ ] **Settings Privasi:** Jeda Riwayat Putar, Jeda Riwayat Pencarian, Hapus Riwayat, **Blokir Screenshot (`FLAG_SECURE`)**.
- [ ] **Settings Pemutar Lengkap:** Audio Offload, Normalization + Loudness Level, Persistent Queue, Cegah Duplikat, Pause on Mute, Resume Bluetooth, Stop on Task Clear, Keep Screen On, Varispeed, Seek Extra Seconds (`+5/+10 dtk`).
- [ ] **Settings Konten & Lirik:** Negara & Bahasa Konten YT Music terpisah, Filter (`Explicit / Video / Shorts`), **Urutan Prioritas Sumber Lirik (Drag & Drop)** (`LRCLIB / BetterLyrics / Kugou / Paxsenix / LyricsPlus / Zemer`), Romanisasi & Terjemahan.
- [ ] **Settings Tampilan Tambahan:** Tab Awal saat App Dibuka, Ukuran Grid Kartu, Skala Kepadatan, High Refresh Rate (120Hz), Sembunyikan Status Bar Fullscreen.
- [ ] **Utilitas Baru:**
  - **Sleep Timer Terjadwal** (hari, jam mulai/selesai, fade-out, berhenti setelah lagu ini).
  - **Music Alarm** (bangun dengan lagu/playlist + fade-in).
  - **Parametric EQ + Frequency Response Graph + Calibration Wizard**.
  - **Deteksi Musik 5 Detik (Dual Engine):** Shazam/Vibra fingerprint + **Hum-to-Search 5–10 dtk** (AudD/ACRCloud + fallback Gemini Audio) + Riwayat.
  - **Backup/Restore JSON + Playlist Exporter** (M3U / JSON / CSV) + **Crash Handler & Changelog Screen**.
- [ ] **Personalisasi:** **Daylist / Daily Mix** berbasis waktu, **Smart Shuffle**, **Discovery Station**, **Listening Timeline**, **Replay Bulanan + Wrapped Story 12-Slide**, dan integrasi **Last.fm / ListenBrainz / Discord RPC / YouTube History Reporter**.

**Verifikasi:** Pastikan semua opsi tersimpan (`localStorage` / DataStore) dan langsung berefek tanpa restart.

**Prompt Handoff Siap-Pakai (Tahap 4):**
```text
Baca C:\Users\rusel\.gemini\antigravity\scratch\rushtune\rombak.md dan kerjakan Tahap 4:
lengkapi paritas Settings Metrolist (Privasi, Kontrol Pemutar, Urutan Lirik Drag-Drop, Tab Awal),
Sleep Timer Terjadwal, Music Alarm, EQ Graph + Wizard, Deteksi Musik 5 dtk Dual Engine, dan Daylist/Smart Shuffle.
```

---

### Tahap 5 — Animasi Spring 60–120 FPS, Compose/Desktop Polish, Benchmark & Rilis `v0.3` Stable
**Target File:** `web-ui/styles.css`, `android-app/.../ComposeActivity.kt`, `android-app/app/build.gradle.kts`, `Cargo.toml`, `dist/release-v2.0.0/`

- [ ] Ganti transisi view/sheet/tab menjadi GPU-composited (`transform` & `opacity`, kurva spring / cubic-bezier, nol reflow).
- [ ] **Shared-Element Mini-Player → Fullscreen Now Playing** (drag/gesture mengikuti jari).
- [ ] Sinkronkan **Mode Ringan Jetpack Compose Native** (`< 60 MB` RAM) dengan navigasi inti & M3 Expressive (`TonalSpot`).
- [ ] Poles **Windows Desktop (`x64`)**: split-pane Settings, sidebar tonal, tray icon, shortcut global, standalone embedded assets.
- [ ] **Benchmark nyata di HP `59I78HNV4LIBX8HA`:** `dumpsys meminfo`, `top`, TTFA stream baru & cache, uji putar 30 menit `0%` auto-skip, ambil screenshot + `screenrecord` audit.
- [ ] Uji **Google Login** langsung di perangkat & **GitHub Auto-Updater** (`Ruselmi/rushtune`).
- [ ] Ubah versi di `build.gradle.kts`, `Cargo.toml`, `index.html`, dan `MainActivity.kt` ke **`0.3` stable** (pola `+0.1`), commit, push ke `https://github.com/Ruselmi/rushtune.git`, dan rilis 3 binary:
  - `RushTune-Windows-x64.exe`
  - `RushTune-Android-64bit-arm64-v8a.apk`
  - `RushTune-Android-32bit-armeabi-v7a.apk`

**Verifikasi:** `verify_js.js` `0 error`, `gradlew assembleRelease` `BUILD SUCCESSFUL`, `cargo build --release` `0 error`, benchmark KPI terpenuhi, rilis GitHub `v0.3` aktif.

**Prompt Handoff Siap-Pakai (Tahap 5):**
```text
Baca C:\Users\rusel\.gemini\antigravity\scratch\rushtune\rombak.md dan kerjakan Tahap 5:
animasi spring GPU 60-120 FPS, Compose Lite & Windows Desktop polish, benchmark RAM/CPU/TTFA + screenrecord di HP 59I78HNV4LIBX8HA,
lalu setelah user konfirmasi, bump versi ke 0.3 stable dan rilis ke GitHub Ruselmi/rushtune.
```
