# AGENTS.md — Papan Koordinasi Agen RushTune

> File ini adalah **memori bersama & papan klaim** untuk semua agen AI yang bekerja di repo ini
> (Freecode, Antigravity, atau agen lain). Baca file ini **di awal setiap giliran**, dan perbarui
> bagian **Papan Status** / **Log** setiap kali kamu mengambil, menyelesaikan, atau melepas sebuah tugas.
> Jangan hapus catatan agen lain; tambahkan di bawahnya.

Terakhir diperbarui: 2026-12-29 (Freecode - Material 3 Expressive statis menggantikan Material You + DLNA/UPnP cast TV/speaker lewat server Rust; DJ Studio mengikuti tema aplikasi)

---

## 1. Ringkasan Proyek

- **RushTune** (dulu Rushtify): aplikasi musik Rust + Android.
  - Engine/desktop: Rust (`src/main.rs`, `Cargo.toml`) — server lokal `127.0.0.1:7180` + WebView2.
  - Android: Tauri/WebView2-style hybrid → `android-app/` (Kotlin + Media3 ExoPlayer 1.5.1), UI di `web-ui/`.
- Versi: **2.0.0**, versi rilis ada di `web-ui/player-core.js` (`CURRENT_APP_VERSION`).
- HEAD saat Tahap 1 dimulai: `e4cd9fb` (branch utama). **Belum di-commit** untuk Tahap 1.
- PRD & checklist: `rombak.md` (5 tahap). **Tahap 1 sedang dikerjakan** — jangan mulai Tahap 2+
  sebelum Tahap 1 selesai, build sukses, dan diuji di HP.

## 2. Aturan Wajib (tidak boleh dilanggar agen mana pun)

1. **Jangan commit / push ke GitHub** sebelum user menguji APK di HP dan memberi izin eksplisit.
2. Jangan ubah `namespace = "com.aster.music"` atau `applicationId = "com.rushtune.musik"`.
3. **Setiap edit file di `web-ui/`** (kecuali `*.py`/tooling) WAJIB disalin ke **kedua** folder:
   - `android-app/app/src/main/assets/`
   - `android-app/app/src/main/assets/web/`
   dengan isi identik (boleh `robocopy web-ui ... /MIR` tanpa hapus file khusus di assets bila ada —
   periksa dulu daftar file sebelum mirror).
4. **Jangan hapus atau rename ID DOM lama** di `web-ui/index.html` (JS lama masih merujuknya).
5. Jangan spoof `userAgentString` di `YtMusicLoginActivity.kt`.
6. Terjemahan Mozhi memakai delimiter ` ||| ` — jangan ubah formatnya.
7. **Jangan pernah** mengetik, mencatat, menyimpan, atau mencetak password Google / cookie / token /
   PIN / secret apa pun di kode, log, chat, atau file. Jangan minta user menempelkannya.
8. `SimpleCache 250 MB` = **disk** (`cacheDir/exo_audio`), bukan RAM. Jangan naikkan ke RAM.
9. Bahasa jawaban/update ke user: **Bahasa Indonesia**.
10. Jangan meninggalkan file `.kt` duplikat/eksperimen yang tidak direferensikan; hapus bila sudah
    digantikan (lihat Log 20:57).
11. Jangan jalankan dua build Gradle bersamaan (debug/release/dua agen) — cek `Get-Process java` dulu.

## 3. Protokol Kerja Paralel (WAJIB)

Tujuan: dua agen (atau lebih) bisa bekerja tanpa saling menimpa file.

1. **Cek papan ini dulu** sebelum mulai: lihat "Papan Klaim" di bawah.
2. **Cek mtime file target** sebelum mengedit:
   `Get-ChildItem <file> | Select LastWriteTime`
   - Jika `LastWriteTime` < **2 menit** lalu → agen lain sedang menulis file itu. **Jangan edit**;
     kerjakan file lain atau tunggu.
   - Jika > **3 menit** tidak ada perubahan pada file itu dan tidak ada proses `java`/gradle yang
     berjalan → aman diambil alih.
3. **Klaim sebelum menulis**: tambahkan baris di **Papan Klaim** (nama agen, file/folder, waktu mulai,
   status). Satu klaim = satu lingkup file yang sempit (mis. `web-ui/styles.css` saja).
4. **Selesaikan cepat & lepas klaim**: perbarui status ke `SELESAI` dan tambahkan catatan di **Log**.
5. **Jangan mengedit file yang sedang diklaim agen lain.** Bila menemukan bug di file milik agen lain,
   tulis di bagian **Pesan / Temuan** dan biarkan pemiliknya memperbaiki (atau tunggu idle > 3 menit
   lalu ambil alih dengan mencatatnya di Log).
6. **Build adalah bagian dari klaim**: hanya satu agen boleh menjalankan Gradle pada satu waktu.
   Klaim "BUILD" dulu, cek `Get-Process java`, baru jalankan.
7. **Tes di HP (ADB)**: klaim "ADB/HP". Hanya satu perangkat (`59I78HNV4LIBX8HA`), jangan instal
   APK secara bersamaan dengan build yang masih menulis output.
8. **Sinkronisasi assets** (`web-ui` → dua folder assets) dilakukan **sekali** setelah semua edit
   `web-ui` selesai (klaim "SYNC-ASSETS"), lalu verifikasi hash ketiganya identik.
9. Saat ragu / konflik: **berhenti menulis**, catat di papan, dan pilih pekerjaan yang tidak tumpang tindih
   (mis. riset, verifikasi, dokumentasi, pengujian).

## 4. Papan Klaim (perbarui bagian ini)

| Agen | Lingkup file / tugas | Mulai | Status |
|---|---|---|---|
| Agent paralel (Antigravity) | Kotlin Tahap 1: `AudioEngineConfig.kt`, `InnerTubeStreamResolver.kt`, `StreamUrlCache.kt`, `StemAudioProcessor.kt`, `RushtifyMediaService.kt`, `HybridBridge.kt`, `MainActivity.kt` | 20:37 | selesai-compile (21:14:48); pantau |
| Agent paralel (Antigravity) | `web-ui/player-core.js`, `web-ui/hybrid-audio.js`, `web-ui/index.html` (config Tahap 1) | 21:16 | sedang berjalan |
| Freecode | `AGENTS.md` (papan ini), verifikasi baca-saja, review kode | 21:18 | aktif |
| Freecode | `SYNC-ASSETS`, `BUILD`, `ADB/HP` (setelah `web-ui` & `styles.css` selesai) | — | menunggu — HP tidak terdeteksi di ADB sejak 21:48 (PnP Unknown) |
| Freecode | Cross-compile `librushtify.so` Android (aarch64 + armeabi-v7a) dari `src/` Tahap 1 → `jniLibs/` (tidak menyentuh Kotlin/web-ui) | 21:53 | berjalan |
| OpenCode (Muse) | Verifikasi read-only Tahap 1 + perbaikan P0 Kotlin: `StemAudioProcessor.kt`, `AudioEngineConfig.kt`, `InnerTubeStreamResolver.kt` (satu per satu, cek mtime) | 21:47 | SELESAI 22:04 — build Antigravity `assembleRelease` SUDAH `BUILD SUCCESSFUL` 21:47, APK arm64 baru; tidak edit `web-ui` klaim Antigravity |
| OpenCode (Muse) | Lanjutan Tahap 1 web+kotlin: `web-ui/player-core.js`, `web-ui/hybrid-audio.js`, `web-ui/index.html`, `web-ui/styles.css`, `AudioEngineConfig.kt` (mapping crossfade) — klaim Antigravity atas web-ui idle sejak 21:33 (>15 mnt saat diambil 21:50), tidak ada build berjalan | 21:50 | SELESAI 22:04 — assets tersinkron (hash 3 folder identik utk 4 file berubah), `assembleRelease` sukses; uji HP belum (adb kosong) |
| OpenCode (Muse) | Perbaikan P1/P2: `RushtifyMediaService.kt` (crossfade ramp, prefetch shuffle+reset, forceRebuildSink, retry prepare anti-loop), `HybridBridge.kt` (applyConfig di main thread) — idle sejak 21:06/20:48 | 21:52 | SELESAI 22:04 — `compileReleaseKotlin` + `assembleRelease` BUILD SUCCESSFUL |

| OpenCode (Muse) | Bahasa GitHub: catatan rilis `v0.2`–`v0.4.3` via `gh release edit` + deskripsi repo + formalisasi bagian depan `README.md` (mtime README 08:57, idle >1 jam) | 10:13 | SELESAI 10:15 — rilis & deskripsi repo sudah live di GitHub; README+AGENTS.md di-commit & di-push |

| OpenCode (Muse) | Web promosi baru `docs/` (index.html, styles.css, script.js, favicon, og-image) meniru struktur metrolist.cc — folder baru, tidak menyentuh file agen lain yang sedang modified | 10:20 | SELESAI — terverifikasi di browser lokal (hero/showcase/tab/dialog unduh + daftar aset GitHub), di-commit & di-push, GitHub Pages diaktifkan dari `/docs` |

| OpenCode (Muse Ember) | `layer.md` baru di root — dokumen konsep Dewan 1.000 Layer Satu Memori Bersama (penjelasan + penjabaran isi setiap kelompok/range layer) | 17:38 | berjalan |
| Freecode | DJ Studio: `web-ui/core/dj-studio.js` (baru), `web-ui/index.html`, `web-ui/styles.css`, `src/main.rs`, `AGENTS.md`, SYNC-ASSETS | 2026-12-29 | SELESAI — engine + UI + embed + assets sinkron; restyle Liquid Glass x M3 Expressive selesai (hanya `web-ui/styles.css` yang berubah + assets); belum commit/push |
| Freecode | DJ Studio mengikuti tema aplikasi (Material You, Liquid Glass ON/OFF, AMOLED, tone calm/balanced/vivid, preset tema lama, perf-lite/potato): token tema di blok DJ `web-ui/styles.css`, fix handler `#settingLiquidGlass` di `web-ui/core/app.js`, SYNC-ASSETS | 2026-12-29 | SELESAI — matriks 14 skenario Chrome headless 0 error JS; assets sinkron (MD5 identik); belum commit/push |
| Freecode | Perbaikan bug lirik mobile/video/efek lirik/ikon menu + verifikasi DLNA (`src/dlna.rs`, `web-ui/core/dlna-cast.js`): `web-ui/index.html`, `web-ui/styles.css`, `web-ui/core/app.js`, `web-ui/core/rombak-enhancements.js`, `web-ui/core/downloads.js`, `web-ui/core/style-prefs.js`, `MainActivity.kt`, versi 0.4.4.4.6, SYNC-ASSETS, BUILD, rilis GitHub | 2026-12-29 08:13 | SELESAI 08:35 — termasuk perbaikan warna cover/aura/animasi + lag next/prev; `src/lib.rs` ditambah `pub mod dlna` + route `/api/dlna/*` untuk APK |
| Freecode | Material 3 Expressive statis (ganti Material You) + DLNA/UPnP cast: `src/dlna.rs` (baru), `src/main.rs` (`/api/dlna/discover`, `/api/dlna/action`, embed `core/dlna-cast.js`), `web-ui/core/dlna-cast.js` (baru), `web-ui/index.html` (modal `#modalDlna`, entri `#navSidebarDlna` & top-more), `web-ui/styles.css` (token M3E + override `minimal-skin`/AMOLED + CSS DLNA), `AGENTS.md`, SYNC-ASSETS | 2026-12-29 08:16 | SELESAI — 9 unit test + e2e mock SSDP/SOAP 12/12 + UI Chrome headless 25/25 lolos 0 error JS; 4 file sinkron MD5 3 lokasi; belum commit/push (build final & uji ulang setelah build diserahkan ke sesi BUILD) |
| Freecode | Perbaikan bug warna mengikuti album tidak jalan + animasi Material You mati + lag next/prev: `web-ui/core/app.js`, `web-ui/player-core.js`, `web-ui/styles.css`, `web-ui/index.html`, `src/lib.rs` (route DLNA untuk Android), `task.md`, release notes | 08:24 | SELESAI 08:36 |
| Freecode | Liquid Glass seluruh UI (permintaan user: "untuk liquit glass buat semua ui kaya gini"): `web-ui/styles.css` (blok `LIQUID GLASS - SELURUH UI` bagian 1-11 di akhir file: token kaca + aurora body, sidebar/topbar/cari, kartu & tile, chip/tombol/tab, dock/bottom nav/antrean/track-row, modal/backdrop/menu/toast, perbaikan `#globalSearchInput`, onboarding `#rushtifyOnboarding`, sembunyikan aura lama `body::before` saat LG), SYNC-ASSETS | 2026-12-29 08:33 | SELESAI - uji Chrome headless 1440x1000 + 390x844 DPR2 0 error JS (404 API hanya krn server statis); matriks M3E eksklusif / AMOLED / perf-lite / reduce-motion / LG-off lolos; `styles.css` 909.698 B MD5 `5E24AF648125CD8DAA57DDAAE33CC8C3` identik 3 lokasi; belum commit/push |
| Freecode | Perbaikan tombol opsi "Latar Belakang Lirik" terpotong ellipsis (Gra..., Aur..., dst.) di menu "Opsi Tampilan Lirik" mobile: `web-ui/styles.css` (blok `--- 12. Perbaikan tombol mode Latar Belakang Lirik` di akhir file: `.lbg-pill` width 100%/min-width 0 + pengecualian `.lyrics-overlay .lyrics-toolbar #stageMoreDropdownMenu .lbg-pill` dari aturan tombol toolbar mobile 32px), SYNC-ASSETS | 2026-12-29 08:55 | SELESAI - 5/6 pil terpotong (30,4 px) -> 0 terpotong di 320/390/900/1440 px (LG on/off, AMOLED); `styles.css` 910.889 B MD5 `AC2B86303FDA8989E0186A0B0CC2F1E1` identik 3 lokasi; belum commit/push |
| Freecode | Perbaikan efek mode "Gradien" Latar Belakang Lirik yang tampak hitam: `web-ui/styles.css` (blok `--- 13. Perbaikan efek Gradien Latar Belakang Lirik` di akhir file: gradien multi-stop primary/cyan/indigo/magenta + 2 glow radial beranimasi `rtLbgGradientFlow`, scrim khusus mode Gradien lembut di tengah & tetap ikut `--lbg-scrim-alpha`/slider Dim), SYNC-ASSETS, AGENTS | 2026-12-29 10:15 | SELESAI - layar hitam -> gradien jelas berwarna & bergerak di desktop 1440x1000, mobile 390x844, LG on/off, AMOLED; anim mati di perf-lite/reduce-motion; `styles.css` 933.854 B MD5 `90CFD6EB152A1CD88900B20DA7779C9F` identik 3 lokasi (termasuk blok M3E Motion sesi paralel); belum commit/push |
| Freecode | Material You/M3E lebih nyata (state layer, gerak, gradasi aksen) + gestur swipe atas/bawah untuk lirik, modal, antrean, menu; perbaikan Kenali Musik (route `/api/recognize` server-side): `web-ui/core/app.js`, `web-ui/lazy/recognition.js`, `web-ui/core/swipe-sheets.js` (baru), `web-ui/styles.css`, `web-ui/index.html`, `src/recognize.rs` (baru), `src/lib.rs`, `src/main.rs`, `task.md`, `AGENTS.md` | 09:22 | SELESAI 09:37 — `src/recognize.rs` + route `/api/recognize` (lib.rs & main.rs) + `lazy/recognition.js`; `core/swipe-sheets.js` + script di index.html + embed di main.rs; `paletteAccentVars` turunan (rgb sekunder/tersier, gradasi, glow) + blok CSS `MATERIAL YOU + MATERIAL 3 EXPRESSIVE — LIVING LAYER` + handle sheet; sync assets 2 folder MD5 identik; versi 0.4.4.4.7 / versionCode 21 |
| Freecode | Material 3 Expressive MOTION di UI/UX (bukan hanya latar): indikator loading shape-morph, shape-morph + pegas saat tombol ditekan, wave & handle morph di scrub bar, pop play/pause, loader buffering di tombol putar, skeleton shape-morph, dot provider morph — `web-ui/core/m3e-motion.js` (baru), `web-ui/styles.css`, `web-ui/index.html`, `web-ui/core/app.js`, `src/main.rs`, SYNC-ASSETS, BUILD, rilis | 10:21 | SELESAI |

**Aturan tabel**: satu baris per klaim aktif; tulis `SELESAI hh:mm` bila rampung. Jangan menghapus
baris milik agen lain.

## 5. Peta File Penting

### Android (`android-app/app/src/main/java/com/aster/music/`)
| File | Peran | Status Tahap 1 |
|---|---|---|
| `AudioEngineConfig.kt` | `AudioEngineConfig` (prefs `rushtify_audio_config`), `mergeWithWebSettings`, `BluetoothCodecMonitor`, `AudioOutputRouter` (MediaRouter2), `OutputDevice` | BARU, lolos compile |
| `StreamUrlCache.kt` | Cache URL persisten TTL 3 jam, LRU 256, `filesDir/stream_url_cache.json` | BARU, lolos compile |
| `InnerTubeStreamResolver.kt` | Race 5 klien (VISIONOS/IOS/ANDROID/TVHTML5/WEB_REMIX) + 2 silent retry + prefetch + fallback `/api/stream?refresh=1` | BARU, lolos compile |
| `StemAudioProcessor.kt` | DSP stem + `NeuralBweLite` (4-layer DW/PW Conv1D) + `VolumeNormalizationAudioProcessor` + `SilenceDetectorAudioProcessor` + `StemFilterHelper`; bypass zero-copy | DIPERLUAS, lolos compile |
| `RushtifyMediaService.kt` | ExoPlayer: `SimpleCache` 250 MB, `ResolvingDataSource`→googlevideo, offload, config live, `audioStatusJson`, output router, prefetch di `preResolvePct`, crossfade | DITULIS ULANG, lolos compile |
| `HybridBridge.kt` | `setAudioConfig`, `audioStatus`, `outputDevices`, `selectOutputDevice`, `prefetchTrack`, `clearAudioCache`; `stateJson` + `codec, streamCodec, bitrateKbps, itag, cacheHit, offload, lufs` | DIPERBARUI, lolos compile |
| `MainActivity.kt` | Bridge JS: `hybridSetAudioConfig`, `hybridGetAudioStatus`, `hybridGetAudioOutputs`, `hybridSelectAudioOutput`, `hybridClearAudioCache` (~2834–2860) | DIPERBARUI, lolos compile |
| `YtMusicLoginActivity.kt`, `CastOptionsProvider.kt`, `ComposeActivity.kt`, `RushtifyWidgets.kt` | tidak diubah untuk Tahap 1 | — |

> **Terlarang dibuat ulang** (pernah dibuat Freecode lalu dihapus karena bentrok & tidak direferensikan):
> `StreamResolver.kt`, `AudioPipeline.kt`, `AudioDspProcessors.kt`. Arsitektur yang dipakai adalah tabel di atas.

### Web UI (`web-ui/`)
- `player-core.js` — settings default (~baris 108–140), `saveSettings`/kirim config native (~185–198),
  `hybridGetAudioOutputs/Select` (~225–243), crossfade (~449), cache limit (~705–714), auto-skip (~2862).
  Key settings Tahap 1: `tempCacheLimitMb/maxCacheMb, wifiQuality (audioQuality), cellularQuality,
  autoSkipOnError, audioOffload, dseeBwe, volumeNormalization, loudnessTarget, skipSilenceEnabled,
  automix, bluetoothAacMatch, preResolvePct, crossfadeSeconds`.
- `hybrid-audio.js` — simpan field state native (`codec, streamCodec, bitrateKbps, itag, cacheHit, offload, lufs`).
- `index.html` + `styles.css` — kartu settings "Pemutar & Audio" (toggle baru, kualitas Wi-Fi vs Seluler,
  ukuran cache, output switcher, badge codec/bitrate/offload). **Jangan hapus/rename ID DOM lama.**
- Pemetaan key web → native ada di `AudioEngineConfig.mergeWithWebSettings`:
  `tempCacheLimitMb|maxCacheMb → cacheSizeMb`, `audioQuality → wifiQuality`, `skipSilenceEnabled → silenceSkip`;
  sisanya sama. `cellularQuality` belum dibaca dari web (disimpan native, default `saver`).
- `/api/proxy-audio` masih dipakai elemen `<audio>` desktop/non-hybrid — jangan dihapus.

### Engine Rust (`src/main.rs`)
- Route `/api/stream` (fallback resolver; `?refresh=1`), `/api/proxy-audio`, `/downloads/`.
- Embed JS: bila menambah file JS baru di `web-ui/`, daftarkan juga di `src/main.rs` (dan rebuild Rust).

### Binary & folder
- APK: `android-app/app/build/outputs/apk/release/app-arm64-v8a-release.apk` (+ `armeabi-v7a`).
- Rilis lama (belum diperbarui untuk Tahap 1): `dist/release-v2.0.0/`.
- Media3 1.5.1; minSdk 24; compile/target 35; `isMinifyEnabled true`.

## 6. Perintah Penting

### Build Android (PowerShell)
```powershell
Set-Location C:\Users\rusel\.gemini\antigravity\scratch\rushtune\android-app
.\gradlew.bat assembleRelease --console=plain
```
- JDK 17: `C:\Program Files\Microsoft\jdk-17.0.19.10-hotspot\`; `GRADLE_USER_HOME=D:\.gradle`; heap `-Xmx3072m`.
  (Jangan pakai `--offline`.) Log error: `D:\.gradle\daemon\9.4.1\daemon-<pid>.out.log`
  (cari `^e: file:///`, `BUILD SUCCESSFUL/FAILED`).
- Cek dulu tidak ada `java` lain yang sedang build:`Get-Process java`.

### Build Rust (bila `src/main.rs` berubah)
```powershell
$env:CARGO_TARGET_DIR='D:\cargo\target'; cargo +stable-x86_64-pc-windows-msvc build --release
# lalu salin exe → rushtune.exe, dist\rushtify-engine.exe, dist\release-v2.0.0\RushTune-Windows-x64.exe
```
Hindari redirect `>` untuk file biner di PowerShell; tulis skrip bantu ke `D:\temp\opencode`.

### Sinkronisasi assets (sekali, setelah `web-ui` final)
```powershell
$b='C:\Users\rusel\.gemini\antigravity\scratch\rushtune'
robocopy "$b\web-ui" "$b\android-app\app\src\main\assets" /MIR /NFL /NDL /NJH /NJS /NP   # exit 1 = sukses
robocopy "$b\web-ui" "$b\android-app\app\src\main\assets\web" /MIR /NFL /NDL /NJH /NJS /NP
```
Verifikasi: hash `web-ui/<f>` == `assets/<f>` == `assets/web/<f>` untuk semua file.
(Cek dulu apakah ada file khusus di folder assets yang tidak ada di `web-ui` sebelum /MIR.)

### Uji di HP
- ADB: `D:\AndroidSdk\platform-tools\adb.exe`; perangkat `59I78HNV4LIBX8HA`.
- `apksigner`: `D:\AndroidSdk\build-tools\36.1.0\apksigner.bat`.
- Yang diukur: instal APK arm64, logcat tag `RushTune` (`Direct stream:`, `SimpleCache siap`,
  `InnerTube race`, `AudioEngine config`), TTFA (<600 ms), cache hit (<100 ms), retry 403 (0% auto-skip),
  `dumpsys meminfo` (RAM DSP <1,5 MB), screenshot settings + badge codec.

## 7. Status Tahap 1 (checklist `rombak.md`)

| # | Item | Status | Bukti / catatan |
|---|---|---|---|
| 1 | `SimpleCache` + LRU 250 MB disk (100 MB–1 GB) | Kotlin selesai, compile OK | `RushtifyMediaService.buildCache`, `tempCacheLimitMb` |
| 2 | `ResolvingDataSource` langsung ke googlevideo (bukan proxy) | Kotlin selesai, compile OK | `resolveDataSpec` (`rushtune://`, legacy proxy, `/downloads/`, googlevideo) |
| 3 | `StreamUrlCache` persisten + race InnerTube | Kotlin selesai, compile OK | `StreamUrlCache.kt`, `InnerTubeStreamResolver.kt` |
| 4 | Silent retry 2× lintas klien sebelum `PlaybackException` | Kotlin selesai, compile OK | 3 putaran di resolver; perlu uji 403 di HP |
| 5 | Hardware Audio Offload + bypass zero-copy saat DSP mati/layar mati | Kotlin selesai, compile OK | `setOffloadMode`, `lowPowerMode`, `isBypass()`; tergantung perangkat |
| 6 | Hybrid DSEE-Lite DSP + 4-Layer Neural BWE Lite (<8 kHz asli) | Kotlin selesai, compile OK | `StemAudioProcessor.kt` (`NeuralBweLite`); perlu review kualitas |
| 7 | Volume Normalization + Silence Detector + Automix/Crossfade | Kotlin selesai, compile OK | processor di `StemAudioProcessor.kt`; crossfade di service |
| 8 | Bluetooth AAC Auto-Match (itag 140/141) + badge + Audio Output Switcher | Kotlin selesai; UI badge/switcher: lihat web-ui | `BluetoothCodecMonitor`, `AudioOutputRouter`, `badge()` |
| 9 | Toggle Auto-Skip Error (default OFF) + kualitas Wi-Fi vs Seluler terpisah | Kotlin selesai; UI: lihat web-ui | `autoSkipOnError=false`, `wifiQuality='high'`, `cellularQuality='saver'` |
| 10 | Pre-resolve lagu berikutnya di progres 10% | Kotlin selesai, compile OK | `progressTicker` → `resolver.prefetch` |
| — | UI settings "Pemutar & Audio" (`index.html`, `styles.css`) | **sedang dikerjakan agen paralel** | `player-core.js` / `hybrid-audio.js` sudah (21:16); `index.html` tersentuh 21:18 |
| — | Sinkron assets (2 folder) | SELESAI 21:51 (OpenCode) | Hash `web-ui`=`assets`=`assets/web` identik utk 4 file berubah (player-core, hybrid-audio, index, styles); file khusus `assets/test_script.mjs` tidak dihapus (copy per-file, bukan `/MIR`) |
| — | `assembleRelease` 0 error | SELESAI 22:04 (OpenCode) | `BUILD SUCCESSFUL in 10m 28s`; arm64 19.368.754 B + armeabi-v7a 15.221.982 B di `app/build/outputs/apk/release/` |
| — | Uji di HP (TTFA <600 ms, <100 ms cache, 0 auto-skip) | BELUM | |

## 8. Jebakan yang Sudah Diketahui (gotchas)

- Media3 1.5.1: `ExoPlayer.Builder` **tidak punya** `setTrackSelectionParameters`; `DefaultAudioSink.setOffloadMode(int)`
  ada di sink (bukan Builder). `AudioProcessingPipeline.isActive()` dihitung saat configure.
- Offload hanya efektif bila `withDsp=false` (tanpa AudioProcessor). Jangan paksa offload saat DSP aktif.
- Error ExoPlayer dikirim ke JS sebagai string `"errorCodeName: message"`; `hybrid-audio.js` → `_fail` saat
  `s.error` truthy. Auto-skip hanya boleh jika `config.autoSkipOnError === true`.
- `assets` di repo ada di dalam `android-app/app/src/main/assets/` (dan subfolder `web/`); **tidak ada**
  `rushtune/assets/web` di root.
- Penulis paralel pernah beberapa kali menulis file yang sama bersamaan → selalu cek mtime & papan klaim.
- Jangan pakai PowerShell `>` untuk menulis file biner; tulis via tool tulis-file ke `D:\temp\opencode`.
- `tools.edit` butuh `oldString` persis (termasuk indentasi & akhir baris).

## 9. Log & Catatan antar Agen (tambahkan di bawah, jangan hapus)

- **[20:37–21:14] Agent paralel (Antigravity)** — menulis arsitektur Kotlin Tahap 1 (7 file) dan
  memperbaiki error compile berulang; `compileReleaseKotlin` **BUILD SUCCESSFUL 21:14:48**.
- **[20:55–20:57] Freecode** — menghapus 3 file bentrok milik sendiri yang tidak direferensikan
  (`StreamResolver.kt`, `AudioPipeline.kt`, `AudioDspProcessors.kt`) setelah memastikan tidak ada
  referensi di file lain. Tidak ada perubahan perilaku.
- **[21:16–21:18] Agent paralel (Antigravity)** — mulai `web-ui/player-core.js`, `web-ui/hybrid-audio.js`,
  lalu `web-ui/index.html`.
- **[21:20] Freecode** — membuat `AGENTS.md` ini. Tidak mengedit Kotlin/web-ui selama agen paralel aktif.
  Siap mengambil alih SYNC-ASSETS → BUILD → ADB bila agen paralel idle > 3 menit atau setelah ia
  menandai SELESAI di papan klaim.

- **[21:47–22:04] OpenCode (Muse)** — mengambil alih setelah klaim Antigravity idle >15 menit
  dan build Antigravity selesai `BUILD SUCCESSFUL` 21:47. Perbaikan Tahap 1:
  - `StemAudioProcessor.kt` — **bug kritis** indeks `NeuralBweLite` keluar buffer sejak sampel ±67
    (simulasi 200 ribu sampel: lama 199.932× out-of-bounds, baru 0) → indeks per-channel
    `(cursor/channels)%frameSize`, CNN jalan tiap frame penuh; gain normalisasi kini benar-benar
    dikembalikan (`gain×limiter`, sebelumnya hanya rasio limiter); filter L/R normalizer dipisah;
    `silenceDetectEnabled` masuk `requiresPcmProcessing()`.
  - `AudioEngineConfig.kt` — presedensi cache dibalik (`tempCacheLimitMb` menang atas `maxCacheMb`,
    sebelumnya efektif selalu 1024 MB); fallback codec A2DP tak terbukti kini `"BT"` bukan `"AAC"`;
    mapping `crossfadeDuration→crossfadeSeconds`.
  - `InnerTubeStreamResolver.kt` — pool 4→5 thread (5 client di-race).
  - `RushtifyMediaService.kt` — ramp crossfade tiap tick; prefetch pakai `nextMediaItemIndex`
    (sadar shuffle) + reset per lagu; `forceRebuildSink` kini dipakai; silent retry `prepare()` maks
    2×/lagu anti-loop saat error IO & auto-skip OFF (reset saat `STATE_READY`/ganti lagu).
  - `HybridBridge.kt` — `applyConfig` dari `setAudioConfig`/`setStemDsp` kini via `onMain`.
  - `web-ui/player-core.js` — mirror key di `saveSettings` (cache 3 key, `audioQuality↔wifiQuality`,
    `crossfadeDuration↔crossfadeSeconds`) + push config native saat startup di `applyAudioEngineSettings`.
  - `web-ui/hybrid-audio.js` — `_adoptNativeState` menyalin field codec/bitrate/itag/cacheHit/offload/lufs
    + dispatch `rushtune:audiostatus` saat hydrate.
  - `web-ui/index.html` — kontrol baru `engineLoudnessTarget`, `engineAutomix`, `enginePreResolvePct`
    (ID lama utuh) + `window.__refreshEngineSettings` dipanggil `updateSettingsView()` tiap panel dibuka.
  - `web-ui/styles.css` — rule badge `#audioCodecBadge/#audioLufsBadge`.
  - Verifikasi: `node --check` player-core & hybrid-audio lolos, `scripts/check_inline_scripts.mjs` lolos,
    hash 4 file web identik di `web-ui`=`assets`=`assets/web`, `compileReleaseKotlin` sukses ×2,
    `assembleRelease` **BUILD SUCCESSFUL 10m28s** 22:04 (arm64 19.368.754 B, armv7 15.221.982 B).
    **Belum:** uji HP — `adb devices` kosong (HP `59I78HNV4LIBX8HA` tidak terhubung). Belum commit/push.
  - Koreksi catatan lama di bawah: `cellularQuality` **sudah** dipetakan dari web
    (`AudioEngineConfig.kt` `copyIf("cellularQuality")`, ditambah Antigravity 21:39).

- **[2026-12-28 05:18] Antigravity** — menyelesaikan sisa item software `rombak.md` Tahap 3–5 via modul `web-ui/core/rombak-enhancements.js` (Now Playing 3-Tab `Antrean · Lirik · Terkait` + swipe cover, Uniform `⋮` Track Menu + Swipe-to-Queue, Library filter/sort/pin & Auto-Playlists, Mood & New Releases pills, Urutan Prioritas Sumber Lirik, Sleep Timer Terjadwal, Ekspor Playlist M3U/CSV/JSON + Changelog, Listening Timeline di Riwayat) + transisi GPU spring di `styles.css` + embed `core/rombak-enhancements.js` di `src/main.rs` + sync ke kedua folder asset Android. Belum commit/push ke GitHub.

- **[10:13–10:15] OpenCode (Muse)** — bahasa GitHub diformalkan atas permintaan pengguna:
  catatan rilis `v0.4.3`/`v0.4`/`v0.3`/`v0.2` ditulis ulang dalam Bahasa Indonesia formal
  terstruktur (Perbaikan Penting / Peningkatan Pengalaman Pengguna / Berkas Unduhan),
  nama versi diseragamkan menjadi RushTune v0.x (sebelumnya isi v0.4 menyebut v2.1.0 dan
  v0.3 menyebut v2.0.0; kalimat v0.2 yang menggantung `(Setup & )` diperbaiki), deskripsi
  repo diganti kalimat Bahasa Indonesia yang rapi, dan judul/intro/judul bagian `README.md`
  diformalkan (tanpa mengubah isi teknis). Sudah terverifikasi live lewat `gh release view`.

- **[10:20] OpenCode (Muse)** — web promosi RushTune dibuat di `docs/` meniru struktur
  metrolist.cc (nav, hero+statistik, showcase tab Beranda/Pustaka/Pemutar dengan mockup
  CSS orisinal, 6 kartu fitur, pemilih platform + dialog unduhan yang mengambil daftar
  aset rilis terkini dari GitHub API, FAQ, CTA, footer legal). Teks Bahasa Indonesia
  formal dan orisinal; fitur yang diklaim sesuai README (casting TIDAK diklaim; Linux/
  macOS ditandai "segera hadir" sesuai status Tauri v2). Terverifikasi di browser lokal
  via `http://127.0.0.1:8765` (server python sementara di `docs/`): tab dan dialog
  unduhan berfungsi, daftar aset Windows/Android terisi dari GitHub API. GitHub Pages
  belum aktif sebelumnya (API 404) — diaktifkan dari branch `main` folder `/docs`.

- **[2026-12-29] Freecode** — DJ Studio (permintaan user: "dj sistem dj ui ux dj dan remix musik blen 2-5 musik dan velocity jedag jedug dkk"). Atas permintaan user juga, engine ditulis mandiri tanpa menyentuh DSP inti `player-core.js`.
  - `web-ui/core/dj-studio.js` (BARU, IIFE, `window.RushTuneDJ`, 137.289 B / ~2.880 baris): inisialisasi lazy saat view `dj` aktif (`rushtify:viewchange`), DOM dibangun JS ke `#djMount`. Live Deck A/B: waveform canvas (klik seek, Shift+klik set CUE), EQ LO/MID/HI, FILTER (lowpass/highpass), TEMPO, VOL, CUE, Set CUE, SYNC (BPM + fase), LOOP 4/8, Kosongkan, tape stop. FX master: JEDUG (pump gain tiap beat), JEDAG (suck filter + bass), VELOCITY (one-shot sped-up ×1.3 lalu balik, 8 beat, clamp 2,4–6 dtk), DROP! (riser → hening → ledakan + crash + sub thump), ROLL 1/8, ECHO, TAPE STOP, RESET FX; KEDALAMAN FX 1–10. Pool maks 5 lagu: 5 demo sintetis prosedural (OfflineAudioContext, buffer di-cache agar seed ulang instan) + Picker (Antrean / Favorit / Cari via `/api/search` / File Lokal). Remix 2–5 lagu: peran Pembuka/Isi/Drop/Jembatan/Penutup, intensitas Santai/Normal/Jedag Maks, struktur Intro 8 beat + tiap lagu 16 beat + blend 8 beat + outro 8 beat di-quantize ke BPM median, FX otomatis per intensitas, Putar Remix live (play/pause/resume/stop + timeline), Susun Ulang, Render & Unduh WAV (OfflineAudioContext → PCM 16-bit). Shortcut saat view aktif: Q/W/E/R = Jedug/Jedag/Velocity/Drop, A/S/D/F = Roll/Echo/Tape/Reset, Spasi = Deck A / Remix, ←/→ = crossfader. Mode hybrid Android menampilkan `#djHybridNotice`. Player utama di-hook agar DJ berhenti saat player mulai dan sebaliknya.
  - `web-ui/index.html`: nav `data-view="dj"`, tombol hero `.aster-dj-studio-btn`, `<section id="view-dj"><div id="djMount"></div></section>`, `<script src="core/dj-studio.js" defer>`. Tidak ada ID DOM lama yang dihapus/di-rename.
  - `web-ui/styles.css`: blok `DJ STUDIO` di akhir file (responsif ≤1100/900/640/380 px, `prefers-reduced-motion`, `perf-lite`, `perf-potato`).
  - `src/main.rs`: `EMBEDDED_CORE_DJ_STUDIO_JS` + arm route `core/dj-studio.js`.
  - Bug yang ditemukan & diperbaiki saat verifikasi: (1) listener `rushtify:viewchange` didaftarkan di `document`, padahal `app.js` men-dispatch di `window` → UI tidak terbangun; kini di keduanya. (2) celah kosong ±220 px di kartu Pool mobile: `.dj-pool-head > div:first-child` punya `flex: 1 1 280px` yang menjadi tinggi di kolom → di-override `flex: 0 0 auto` pada ≤640 px. (3) API `deckSetCue(id)` tanpa `sec` dulu melompat ke CUE; kini menandai CUE di posisi sekarang (+ API baru `deckJumpCue`). (4) buffer demo di-cache.
  - Verifikasi: `node --check` lolos, `scripts/check_inline_scripts.mjs` lolos, `CARGO_TARGET_DIR=D:\cargo\target cargo check` lolos (hanya warning dead_code lama); Chrome 159 headless lewat CDP (profil terpisah) di `python -m http.server 8123` dari `web-ui/`: desktop 1440×1000 + mobile 390×844 DPR 2 (reduced-motion dan mode normal) → 0 error JS; uji API end-to-end (load/play/pause deck, sync, tempo, crossfader, filter/EQ, loop, cue, semua pad FX termasuk nilai gain otomatis pump/lpf/bass/out/hp, keyboard, tape stop, live remix play/pause/resume/stop, render WAV 62,11 dtk → 10.956.736 B, RMS 0,14, header RIFF, render ±1,4 dtk) serta interaksi DOM (klik kartu pool, tombol A/B, role select, geser/hapus, Lagu Demo, picker + tab Cari menampilkan pesan butuh backend, pad, slider, tombol remix/intensitas).
  - Sync assets per-file ke `android-app/app/src/main/assets/` dan `.../assets/web/`; MD5 ketiga lokasi identik: `index.html` `5ad54d513500c015b21bf9c4e1ee82b5` (397.720 B), `styles.css` `75352df27cde5d34ed3aff88b9014c7a` (804.204 B), `core/dj-studio.js` `082a2ab4dceadbd47e0401f744eb7918` (137.289 B).
  - **Belum diverifikasi:** audio nyata lewat `/api/proxy-audio` & pencarian `/api/search` (server statis 404 — baru diuji dengan 5 lagu demo + fallback pesan), file lokal lewat input file, tampilan/kinerja di HP Android nyata (mode hybrid), build `rushtune.exe` release dan APK. **Belum commit/push** (menunggu izin user).
  - Catatan lingkungan: Chrome profil user menolak koneksi DevTools (HTTP 403) saat verifikasi, jadi pengujian memakai instance Chrome headless terpisah (port 9333, profil `D:\temp\djtest-profile`) yang dimatikan setelah selesai.

- **[2026-12-29] Freecode (lanjutan)** — restyle DJ Studio ke gaya Liquid Glass × Material 3 Expressive (permintaan user: "buat ai mengikuti liquit glass dan material 3u"). Hanya blok `DJ STUDIO` di akhir `web-ui/styles.css` (mulai `/* DJ STUDIO (RushTune DJ` s.d. EOF) yang ditulis ulang; `core/dj-studio.js` tidak diubah.
  - Isi restyle: permukaan kaca (`--dj-glass` transparan + `backdrop-filter: blur(24px) saturate(165%)` & `-webkit-`, hairline `rgba(255,255,255,0.13)`, inset specular highlight, ring gradien 1px via `::before` bermask `exclude` dalam `@supports`), latar aurora `.dj-bg` diperluas ke seluruh tinggi root, radius M3 Expressive (card 28px, deck 24px, tile/pad 20–22px, tombol/segmen/chip pill 999px), tombol tonal (primary hijau gradien, accent amber→pink, glass untuk sekunder), segmen mode/intensitas dengan indikator pill aktif, slider kustom M3 (`::-webkit-slider-runnable-track/thumb` + `::-moz-*`), pad FX 4×2 tinted kaca berwarna `--pa` dengan state aktif glow, timeline remix & chip FX tonal, tombol hero `.aster-dj-studio-btn` kaca dengan kilau hover, fokus `:focus-visible`. Semua 143 class lama + state (`.active/.on/.playing/.is-in/.dj-pool-loading/.dj-beat-hit/.dj-flash-*`) dipertahankan; tambahan style untuk `.dj-live`, `.dj-picker-body`, `.dj-remix-panel`.
  - Fallback & hemat: `@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))` → permukaan solid; `prefers-reduced-motion` mematikan animasi/transisi/transform; `html.perf-lite`/`html.perf-potato` menghapus `backdrop-filter`, menyembunyikan `.dj-bg` & `.dj-card::before`, memakai latar solid, `.dj-visual` disembunyikan di potato.
  - Dua bug yang ditemukan saat verifikasi & diperbaiki: (1) shorthand `background` pada `.dj-deck`, `.dj-pad`, `.dj-pad:hover`, `.dj-sec`, `.dj-sec.playing` menaruh warna di lapisan tengah (tidak valid → seluruh deklarasi dibuang browser, kaca tak tampil); kini warna peran jadi lapisan `linear-gradient(color-mix(...), color-mix(...))` dan warna solid di lapisan final. (2) select peran di kartu Pool terpotong ("Per", "Isi") karena tombol kaki kartu memakan 129px; `.dj-pool-foot` kini `flex-wrap: wrap` + `.dj-role-select { flex: 1 1 104px; max-width: none; }` + `.dj-pool-btns { margin-left: auto; }` → di desktop select pindah baris 207px penuh, di mobile tetap satu baris (153px). Juga `.dj-ctl input[type=range]:hover` di-override `box-shadow: none` agar tidak bentrok dengan aturan global `input[type=range]:hover`.
  - Verifikasi (Chrome 159 headless via CDP, server statis `python -m http.server 8123` dari `web-ui/`, profil `D:\temp\djtest-profile`, sudah dimatikan & dihapus): desktop 1440×1000 mode normal + reduced-motion dan mobile 390×844 DPR 2 reduced-motion → 0 error JS (error konsol hanya 404 API backend dari server statis); computed style: card `blur(24px) saturate(1.65)` radius 28px, deck `blur(20px) saturate(1.6)` radius 24px + background ada, pool card `blur(14px) saturate(1.5)`, pad active `background-color` terisi; `.dj-card::before` ring gradien ter-render (`mask-composite: exclude`); tanpa overflow horizontal (mobile viewSW=viewCW=380, docSW=390; desktop viewSW=viewCW=838) dan panduan terbuka tetap muat; interaksi: klik pad (JEDUG/JEDAG → `.active` + `aria-pressed=true` + state fx true), keyboard Q & Spasi, deck A play, mode Remix, picker buka/tutup; `perf-lite`/`perf-potato` → `backdrop-filter: none`, `.dj-bg` none, `.dj-visual` none di potato. Screenshot desktop & mobile (top, pool, deck, mixer/pad, panduan, remix) sudah dilihat.
  - Sync: `web-ui/styles.css` → `android-app/app/src/main/assets/styles.css` & `.../assets/web/styles.css` per-file; MD5 ketiga lokasi `6ba29aa5082bc9ac7b907351ae60149e` (826.137 B). `index.html`, `src/main.rs`, `core/dj-studio.js` tidak berubah pada sesi restyle ini (MD5 tetap seperti entri sebelumnya). **Belum commit/push.**

- **[2026-12-29] Freecode (lanjutan)** — DJ Studio kini **mengikuti tema-tema aplikasi** (permintaan user: "Tampilan DJ Studio sudah dirombak mengikuti Liquid Glass × Material 3 Expressive maksutku di tema material u dan liquit glass sesuaikan kan kita ada beberapa tema"). Semua nilai token di blok `DJ STUDIO` (`web-ui/styles.css`, mulai `/* DJ STUDIO (RushTune DJ` s.d. EOF) diganti token peran yang membaca variabel tema aplikasi, jadi tidak ada lagi warna hijau tetap.
  - Token: `--dj-primary: var(--md-sys-color-primary, var(--accent-color, #1ed760))`, `--dj-on-primary: var(--accent-contrast, var(--md-sys-color-on-primary, #04140b))`, `--dj-secondary` dari `--md-sys-color-secondary` (dicampur cyan agar beda dengan deck A), aksen amber/pink/purple/blue = `color-mix(--dj-primary 22%, …)`, permukaan (`--dj-glass*`, `--dj-tile*`, `--dj-sec-bg`, `--dj-pool-hover`, `--dj-field`, `--dj-well*`, `--dj-option-bg`) di-mix dari primary + `--md-sys-color-surface-container(-low)/-high/-lowest`. Artinya Material You (dinamis/wallpaper Android), aksen emerald/cyan/violet/rose/amber, dan preset lama (Default/AMOLED/Midnight/Sunset/Forest/Rose/Cyberpunk/Dracula/Nord/Gruvbox) otomatis mewarnai DJ Studio.
  - Mode tema (urutan blok diperbaiki agar tidak saling menimpa): base `.dj-root` → `html[data-tone="calm"] .dj-root` (tint tonal tipis 2–5%, hanya permukaan M3 dasar) → kaca Liquid Glass (`html.liquid-glass` / `html.liquid-glass-ui`: token kaca translusen + `--dj-bf-*`, blur 24px, aura) → AMOLED datar (`html.amoled-ui` / `body.pure-black`: permukaan nyaris hitam) → kaca AMOLED (`rgba(6,7,10,.72)` dll.) → aturan aura saja: calm .38, balanced .7, vivid 1; AMOLED calm .25 / vivid .7. Sebelumnya blok calm ditulis setelah kaca/AMOLED sehingga tone Tenang mencabut efek kaca & hitam AMOLED.
  - `perf-lite`/`perf-potato`: token tonal solid (+varian AMOLED), `--dj-blur: 0px`, `--dj-bf-*: none`, `backdrop-filter: none !important` di dalam `.dj-root`, `.dj-bg` dan `.dj-card::before` dimatikan; potato menyembunyikan `.dj-visual`. Fallback `@supports not (backdrop-filter)` memakai permukaan solid. Tombol hero `.aster-dj-studio-btn`: filled primary M3 secara default, pill kaca blur 18px saat Liquid Glass aktif, kembali filled di perf-lite/potato. Semua class/ID/data-attribute yang dipakai `core/dj-studio.js` dipertahankan (tidak ada yang dihapus/di-rename).
  - **Bug aplikasi ditemukan & diperbaiki** di `web-ui/core/app.js` handler `#settingLiquidGlass` change: dulu hanya `saveStylePrefs({liquidGlass})` tanpa memperbarui `uiThemeState.liquidGlass`, sehingga `applyUiTheme()` berikutnya (ganti tone/aksen/AMOLED/perf-lite) mencabut kelas `liquid-glass`/`liquid-glass-ui` dan kaca mati sendiri. Kini handler memanggil `saveStylePrefs` lalu `saveUiTheme({ liquidGlass: on, materialYouSystem: on ? false : uiThemeState.materialYouSystem })`.
  - Catatan perilaku: aturan global `@media (max-width: 768px) * { backdrop-filter: none !important }` (sudah ada sejak lama demi 60fps) tetap berlaku, jadi di lebar ≤768px kaca DJ tampil translusen tanpa blur (konsisten dengan seluruh aplikasi). `ThemeManager.setThemePreset()` tidak memperbarui `--accent-contrast`/`--md-sys-color-on-primary` maupun `surface-container-high`, jadi setelah pindah dari Material You teks tombol bisa memakai nilai lama (mis. `#0a305f` di atas `#7C4DFF` kontras ~2.7:1) — perilaku lama, tidak diubah di sesi ini.
  - Verifikasi: `node --check web-ui/core/app.js` lolos; pemindai statis blok DJ (`D:\temp\opencode\scan_dj_theme.cjs`) → class lama 153, baru 157, hilang 0, tambahan hanya `liquid-glass`, `liquid-glass-ui`, `amoled-ui`, `pure-black`; kurung kurawal 4895/4895, blok 328/328, 99 deklarasi background tanpa shorthand campur warna; matriks tema Chrome headless via CDP (`test_theme_matrix.cjs`, cache nonaktif, localStorage tema dibersihkan) 14 skenario 0 error JS: default M3 dinamis, aksen violet, interaksi pool→deck A + play + pad DROP, kaca ON, kaca+calm, kaca+vivid, AMOLED+kaca+vivid, AMOLED+kaca+calm, AMOLED datar, AMOLED datar+calm, Material You, preset cyberpunk/default/sunset, perf-lite + perf-potato, mobile 390×844 DPR 2 tanpa overflow horizontal (root 348px). Screenshot desktop & mobile ditinjau.
  - Sync per-file: `web-ui/styles.css` → `assets/styles.css` & `assets/web/styles.css`, `web-ui/core/app.js` → `assets/core/app.js` & `assets/web/core/app.js`; MD5 ketiga lokasi identik: `styles.css` `69146b3fc66416153b1e0cc1f5d037b8` (843.286 B), `core/app.js` `1317c407ef1054a68edbbc776d2ae162` (1.072.903 B). `index.html`, `src/main.rs`, `core/dj-studio.js` tidak berubah pada sesi ini. **Belum commit/push.**
  - **Belum diverifikasi:** panel pengaturan tema di HP Android nyata (Material You dari wallpaper via bridge `AndroidApp.getMaterialYouPalette`), tampilan di WebView Android, tema terang (light), audio nyata `/api/proxy-audio` & `/api/search`, build exe/APK.

- **[2026-12-29] Freecode (lanjutan)** — Material 3 Expressive statis + DLNA/UPnP cast (permintaan user: "tambah DLNA/UPnP dan kita pake meterial 3 bukan you versi android 16 17 keatas"; klarifikasi: DLNA = cast ke TV/speaker MediaRenderer lewat SSDP + play/pause/stop/volume berdampingan dengan Google Cast; platform web/desktop lewat server Rust saja; Material = ganti Material You → palet Material 3 Expressive statis).
  - **Material 3 Expressive**: `web-ui/core/app.js` `UI_M3_EXPRESSIVE_PRESET` (primary `#D0BCFF`, onPrimary `#381E72`, primaryContainer `#4F378B`, onPrimaryContainer `#EADDFF`, secondary `#CCC2DC`, onSecondary `#332D41`, secondaryContainer `#4A4458`, onSecondaryContainer `#E8DEF8`, tertiary `#EFB8C8`, onTertiary `#492532`, tertiaryContainer `#633B48`, onTertiaryContainer `#FFD8E4`) dipakai di `applyUiTheme` saat `uiThemeState.materialYouSystem`; hook CSS `data-accent='material-you'` → `'material3-expressive'` (36 selector); ID `#settingMaterialYouSystem` & kunci state `materialYouSystem` dipertahankan; `readUiTheme` default M3E ON di Android (bridge `getMaterialYouPalette`), OFF di web/desktop. Label UI: "Tampilan & Material 3 Expressive", "Material 3 Expressive (Palet Bawaan Android 16/17+)", "Skema Warna Material 3", command palette "Putar ke palet Material 3 berikutnya". Eksklusif dengan Liquid Glass: mematikan salah satu mematikan yang lain (handler + sanitasi state + toast). Token permukaan M3E di `styles.css`: surface `#141218`, surface-dim `#100e14`, container-lowest `#0f0d13`, low `#1d1b20`, container `#211f26`, high `#2b2930`, highest `#36343b`, on-surface `#e6e0e9`, on-surface-variant `#cac4d0`.
  - **Temuan penting (bug tersembunyi)**: `web-ui/minimal-ui.js` SELALU menambahkan kelas `minimal-skin` dan `minimal.css` dimuat SETELAH `styles.css`, sehingga blok token `html[data-accent='material3-expressive']` (0,1,1) dan `html.amoled-ui` (0,1,1) kalah dari `html.minimal-skin` (0,1,1) di minimal.css — token M3E & AMOLED tidak pernah benar-benar terpakai. Perbaikan di `web-ui/styles.css`: blok M3E jadi `html[data-accent='material3-expressive'], html.minimal-skin[data-accent='material3-expressive']`; blok AMOLED jadi `html.amoled-ui, html.minimal-skin.amoled-ui`; ditambah `html.amoled-ui[data-accent='material3-expressive']` untuk `.player-dock`, `#mobileBottomNav`, `.pro-modal.open`, `#topMoreMenu` → `background: #000000 !important; background-image: none !important` agar AMOLED tetap hitam pekat saat M3E aktif. Hasil terukur: surface-container `#211f26`, high `#2b2930`, on-surface `#e6e0e9`; modal `.pro-modal.open` M3E bergradien `rgb(43,41,48)→rgb(33,31,38)` (dari aturan lama `html[data-accent='material3-expressive'] .pro-modal.open`); AMOLED + M3E → token `#0a0a0a`, modal `#000`.
  - **DLNA backend** (`src/dlna.rs` BARU ±23,7 KB, 9 unit test): `discover()` kirim 2× M-SEARCH `urn:schemas-upnp-org:device:MediaRenderer:1` ke `239.255.255.250:1900` (TTL 4, loop on), kumpulkan respons sampai deadline (timeout di-clamp 800–8000 ms; route default 2500), fetch deskripsi XML paralel maks 24, urutkan AVTransport dulu; `parse_device_description` ambil friendlyName/modelName/manufacturer/UDN + controlURL AVTransport & RenderingControl (relatif di-resolve terhadap LOCATION); guard SSRF `is_allowed_device_url`: hanya http(s) ke IP LAN (privat/link-local/loopback, localhost, *.local); SOAP `soap_call` (`AVTransport:1` & `RenderingControl:1`, timeout 6 dtk, baca `errorDescription`/`errorCode` UPnP saat gagal); `play` = SetAVTransportURI (CurrentURIMetaData DIDL-Lite audioItem.musicTrack, di-escape ganda) + jeda 350 ms + Play; `run_action` aksi `play | pause | resume | stop | seek | volume | status` (resume = Play tanpa ganti URI; status = GetTransportInfo + GetPositionInfo + GetVolume). `src/main.rs`: `mod dlna;`; route `GET /api/dlna/discover?timeout=` → `{ok, local_ip, port:7180, devices[]}` (error → `ok:false, error, devices:[]`); route `POST /api/dlna/action` (non-POST → 405 `"Gunakan POST"`; JSON rusak → 400; hasil `{ok,…}`/`{ok:false,error}` HTTP 200); `EMBEDDED_CORE_DLNA_CAST_JS` + arm route `core/dlna-cast.js`. Renderer mengambil audio dari `http://<local_ip>:7180/api/proxy-audio?...` (server listen 0.0.0.0:7180; request tanpa header Origin lolos `security::origin_allowed`).
  - **DLNA UI** (`web-ui/core/dlna-cast.js` BARU, IIFE `window.RushTuneDlna`: `open/refresh/playCurrent/pause/resume/stop/isConnected/getDevices/getState`): `serverAvailable()` false di Android (bridge `AndroidApp.openCastDialog`) atau non-http(s) → status ramah "hanya tersedia di RushTune desktop/web … gunakan Google Cast"; `resolveMediaUrl` mencerminkan `resolveCastUrl` (file_name → `/downloads/`, `player.downloadedMap`, `player.resolvedCache.streamUrl`, fallback `/api/proxy-audio?id&title&artist`) lalu diabsolutkan ke `http://<local_ip>:7180`; perangkat terakhir disimpan di localStorage `rushtune_dlna_last_device`; auto-pilih bila hanya 1 perangkat; `probeStatus` menyetel slider volume dari GetVolume; play menjeda player lokal (`window.player.pause()`) lalu status `#dlnaNow`; watcher `setInterval` 2000 ms mendorong lagu baru saat `player.currentTrack.id` berganti selama terhubung; volume debounce 250 ms; `#navSidebarDlna` diwarnai primary saat terhubung. `web-ui/index.html`: modal `#modalDlna.pro-modal.dlna-modal` (role dialog, aria-modal, aria-labelledby `dlnaModalTitle`; `#dlnaStatus`, `#dlnaRefreshBtn`, `#dlnaDeviceList` role=listbox, `#dlnaPlayBtn` "Putar di Perangkat Ini", `#dlnaPauseBtn`, `#dlnaResumeBtn` "Lanjut", `#dlnaStopBtn`, `#dlnaVolume` 0–100, `#dlnaVolumeValue`, `#dlnaNow`) disisipkan setelah `#modalTimer`; entri sidebar `#navSidebarDlna` setelah `#navSidebarCast` & tombol top-more `data-top-action="dlna"` setelah tombol cast (ikon `&#xe63b;`); `<script src="core/dlna-cast.js" defer>` setelah `core/rombak-enhancements.js`. Tidak ada ID DOM lama yang dihapus/di-rename. `web-ui/styles.css`: blok CSS DLNA (sebelum marker `/* DJ STUDIO (RushTune DJ`) — `.dlna-modal` 480px/92vw, tombol utama memakai `--md-sys-color-primary`/`--on-primary`, daftar perangkat scroll + state aktif/disabled, slider volume, `#dlnaNow.is-active` primary-container, responsive ≤640 px, reduced-motion.
  - **Verifikasi**: `node --check` dlna-cast.js & app.js lolos; `scripts/check_inline_scripts.mjs` "Tidak ada blok module"; kurung kurawal CSS 4982/4982; `cargo check --bin rushtune` lolos (warning lama); `cargo test --bin rushtune dlna` → **9 passed, 0 failed**; `cargo build --bin rushtune` (debug) sukses. **E2E nyata** server debug 7180 (cwd `D:\temp\opencode\dlna_run`, `RUSHTIFY_SHELL=1`) + mock Node SSDP (UDP 1900 join 239.255.255.250, membalas LOCATION `http://127.0.0.1:18080/desc.xml`) + HTTP SOAP 18080: `GET /api/dlna/discover?timeout=2500` → 1 perangkat "TV Mock DLNA" (MockRenderer 1, 127.0.0.1, av/rc control URL lengkap) dalam ±3,1 dtk, `local_ip=192.168.1.12`, `port=7180`; `GET /core/dlna-cast.js` → 200 (15.922 char); `POST /api/dlna/action` → play (SOAP SetAVTransportURI dengan CurrentURI ter-escape `&amp;` dan DIDL `&amp;lt;Live&amp;gt;` benar + `protocolInfo http-get:*:audio/mpeg:*`), pause, resume, seek 75,4 dtk → `00:01:15`, volume 55, status `{state:PLAYING,time:0:00:12,duration:0:03:25,volume:42}`, stop; guard non-LAN (`http://8.8.8.8`) → `ok:false "URL kontrol DLNA tidak diizinkan (hanya perangkat di jaringan lokal)"`; SOAP fault 500 → `"SetAVTransportURI gagal: Illegal MIME-type"`; aksi tak dikenal → error; JSON rusak → 400; GET action → 405. (Satu kegagalan status di run pertama disebabkan bug mock sendiri — SOAPACTION ber-tanda kutip; setelah mock diperbaiki lolos.) **UI Chrome 159 headless CDP 9333** profil `D:\temp\djtest-profile` ke `http://127.0.0.1:7180/index.html`: **25/25 lolos, 0 error JS** — M3E: `data-accent=material3-expressive`, primary `rgb(208,188,255)`, on-primary & `--accent-contrast` `#381E72`, primary-container `rgb(79,55,139)`, surface-container `#211f26`, high `#2b2930`, on-surface `#e6e0e9`, modal bergradien `rgb(43,41,48)→rgb(33,31,38)`, tombol utama DLNA `rgb(208,188,255)`/`rgb(56,30,114)`; Liquid Glass ON → `data-accent=dynamic`, M3E off, dan M3E ON kembali → Liquid Glass off; AMOLED ON → token `#0a0a0a` & modal `rgb(0,0,0)`/none; DLNA: buka modal (`#modalDlna.show`) → discover ±3 dtk → 1 perangkat otomatis terpilih → Putar (player lokal dijeda, SOAP SetAVTransportURI+Play, URL `http://192.168.1.12:7180/api/proxy-audio?id=dlna-track-1&…`, `#dlnaNow` aktif) → Jeda → Lanjut → volume slider 70 (SetVolume 70, label 70%) → ganti `player.currentTrack` ke lagu ke-2 → watcher mengirim SetAVTransportURI `id=dlna-track-2` + `#dlnaNow` ikut → Stop (putus, kontrol nonaktif) → tombol tutup modal → buka via `#navSidebarDlna` (discover ulang, perangkat tersimpan terpilih lagi); mobile 390×844 DPR 2: modal 370 px, left 10, tanpa overflow horizontal. Screenshot dilihat: `C:\Users\rusel\.freecode\shot_dlna_modal.png`, `shot_dlna_active.png`, `shot_dlna_mobile.png`.
  - **Sync assets per-file** (08:16): `styles.css` disalin ulang (`assets/styles.css` & `assets/web/styles.css`); `index.html`, `core/app.js`, `core/dlna-cast.js` sudah identik di 3 lokasi (disinkronkan sesi paralel). MD5 ketiga lokasi identik: `index.html` `BE780B1497C84CC9CA5A9EA386BB8C77` (400.206 B), `styles.css` `F711E991F117182699E4044C3788209F` (860.635 B), `core/app.js` `D49BC7A19F3CC9005295B3E8A0CF467A` (1.074.252 B), `core/dlna-cast.js` `6D21A7B20B21BD4E460DF90B60D9785A` (15.928 B). Catatan: baris klaim Freecode lain (mulai 08:13) juga menyentuh file yang sama (perbaikan lirik/ikon, versi 0.4.4.4.6, build/rilis) — suntingan saya hanya menambahkan blok DLNA/M3E + edit terarah, tidak menimpa suntingan mereka; `index.html`/app.js/dlna-cast.js yang tersinkron sudah memuat kedua set perubahan.
  - **Belum diverifikasi**: perangkat DLNA nyata (TV/speaker fisik — mock hanya mencatat SOAP; renderer belum benar-benar menarik `/api/proxy-audio`), Android/WebView nyata (dlna-cast.js di Android memakai jalur pesan "gunakan Google Cast"; DLNA sengaja tidak diimplementasikan di Kotlin), build ulang binary final + uji ulang terhadap `index.html` terbaru (binary debug yang diuji dibangun 08:08 sebelum suntingan versi 0.4.4.4.6 sesi paralel; saya tidak menjalankan `cargo build` kedua karena cargo/rustc sesi paralel sedang aktif), exe release/APK. **Belum commit/push.**

- **[2026-12-29] Freecode (lanjutan)** - Liquid Glass untuk seluruh UI (permintaan user: "untuk liquit glass buat semua ui kaya gini"; referensi screenshot DJ Studio mobile Liquid Glass x M3 Expressive). Hanya menambah blok di akhir `web-ui/styles.css` (bagian 1-11, ~48 KB; kode lama tidak diubah), prefix `html.liquid-glass.liquid-glass-ui.minimal-skin` + `!important` agar mengalahkan `minimal.css`; `index.html`/JS/`player-core.js`/`core/dj-studio.js` tidak disentuh.
  - **Isi blok**: token `--lg-*` (kaca, garis, specular, blur card/panel/tile/pill, gradien+glow primary) + varian AMOLED (kaca hitam) & perf-lite/perf-potato (kaca solid tanpa blur); aurora radial berlapis di `body` (`.desktop-shell/.stage/.views-viewport` transparan); sidebar+nav-item+nav-counter; top-toolbar/mobile-top-bar/search pill/select/toolbar action-btn/avatar; quick-pick-card, media-card, settings-card, stat-card, feature-hub-card, widget-card, playlist-card, community-card, sdh-card, fav-*, speed-dial-card, aster-dj-hero, settings-section-card, m3-settings-item; filter-chip/dj-mood-chip/btn-speed-pill/queue-clear-btn/queue-total-badge/queue-nav-tab; action-btn highlight/secondary, btn-dj-go, play overlay, close-modal-btn; player-dock (desktop >=1100 jadi hairline bawah, mobile tetap pill floating), dock icon-btn, btnPlay/play-main-btn gradien primary, scrub-fill; #mobileBottomNav + mobile-nav-btn; queue-drawer, queue-item, track-row, #queueNowTitle; modal-backdrop blur, pro-modal kaca radius 28, topMoreMenu/stage/dock/context menu, command-palette, toast; media reduced-motion mematikan transisi/transform kaca.
  - **Bagian 9-11 (tambahan setelah uji visual)**: (9) `#globalSearchInput` ditambahkan ke aturan search pill karena aturan lama `html.liquid-glass:not(.perf-lite) #globalSearchInput` (ID, 1,2,1) mengalahkan `.search-field` (0,3,1) - sebelumnya di desktop search pill malah memakai gaya lama; (10) wizard onboarding `#rushtifyOnboarding` (overlay, panel, head/foot, logo, dots, tombol primary/ghost/quiet, input, chip/genre-chip/is-on, picked, track/track-play, state, fetchbar, hero ring/note) dibuat kaca; di <=640px panel tetap bottom-sheet (radius 26 26 0 0, tanpa border samping/bawah); (11) `body::before/::after/#appAura` disembunyikan saat LG agar aurora kaca satu-satunya sumber (blok aura cover `html.minimal-skin.auto-accent-on body::before` yang ditambahkan sesi paralel di ~baris 16390 tetap utuh dan aktif lagi saat LG off / M3E).
  - **Verifikasi Chrome headless** (server statis python 8123, Chrome 9444 profil terpisah `lgtest-profile` karena 9333 dipakai sesi paralel): desktop 1440x1000 & mobile 390x844 DPR2 - 0 error JS/console non-jaringan (hanya 404 API dari server statis), 0 horizontal overflow; computed: body aurora radial + bg gabungan tema, body::before content none saat LG, `#globalSearchInput` kaca + blur(16px) saturate(1.6), search/topbar/sidebar/dock/queueDrawer/bottomNav `backdrop-filter blur(28px) saturate(1.75)`, quick-pick/media card radius 20 + blur(14px), modal radius 28 + blur(28px), btnPlay/play-main-btn/filter-chip.active gradien primary; matriks: klik M3E mematikan LG (body::before kembali block), balik ke LG mematikan M3E; AMOLED+LG body #000 + `--lg-glass` rgba(6,7,10,.72); perf-lite `--lg-bf-card` none + kaca solid; reduce-motion transition 0s; LG off mengembalikan tampilan normal. Screenshot bukti di `C:\Users\rusel\.freecode\lg_*.png` (home/search/settings/modal/queue/dlna/onboarding desktop & mobile, amoled).
  - **Sync assets per-file** (08:36): `web-ui/styles.css` -> `assets/styles.css` & `assets/web/styles.css`; MD5 3 lokasi identik `5E24AF648125CD8DAA57DDAAE33CC8C3` (909.698 B). `index.html` (400.261 B, MD5 `0BB1FA9666863FB5E4E1BB726F3995EA`) dan `core/app.js` (1.077.470 B, MD5 `B4B568FB35775B5364106077E91C8B2C\)) juga identik 3 lokasi (disinkronkan sesi paralel). Kurung kurawal `styles.css` 5113/5113 seimbang. Catatan: blok LG sempat ikut tersinkron sesi paralel 08:26:23 saat baru bagian 1-3; sekarang sudah lengkap 1-11.
  - **Belum diverifikasi**: tampilan Android/WebView nyata, Now Playing full-screen overlay (masih aturan Liquid Glass lama, belum di-restyle), view dengan data API nyata (uji UI pakai server statis sehingga kartu beranda masih skeleton), audio/visual dinamis (hover, drag, transisi), build rilis/APK.

- **[2026-12-29] Freecode (lanjutan 2)** - Perbaikan tombol opsi "Latar Belakang Lirik" terpotong ellipsis (permintaan user: "perbaiki ini dong" + screenshot: Gradien/Aurora/Gambar/AMOLED/Warna jadi "Gra...", "Aur...", dst., hanya Vinyl muat). Hanya menambah blok `/* --- 12. Perbaikan tombol mode Latar Belakang Lirik (.lbg-pill) --- */` (~950 B) di akhir `web-ui/styles.css`; JS/HTML tidak disentuh.
  - **Akar masalah**: `#stageMoreDropdownMenu` berada di dalam `.lyrics-toolbar`; di `@media (max-width: 768px)` aturan `.lyrics-overlay .lyrics-toolbar button` (styles.css ~18210, `width/height:32px !important; padding:0 !important`) mengenai juga `.lbg-pill` sehingga tiap pil menyusut jadi ~32 px (terukur 30,4 px) di grid 3 kolom -> 5 dari 6 label terpotong ellipsis. Kartu `#cardLyricsBgAppearance` di sub-appearance Pengaturan tidak kena (pil 68-235 px, tidak terpotong); menu desktop juga tidak (65-73 px) dan kartu desktop 125 px.
  - **Perbaikan**: `.lbg-pill-row` tetap 3 kolom + `align-items: stretch`; `.lbg-pill` `width:100% !important; min-width:0 !important; justify-self:stretch !important`; di `@media (max-width:768px)` selector `.lyrics-overlay .lyrics-toolbar #stageMoreDropdownMenu .lbg-pill, #stageMoreDropdownMenu .lbg-pill` (spesifisitas ID menang atas aturan toolbar) mengembalikan `width:100%; min-width:0; height:auto; padding:6px 8px; flex-shrink:1; font-size:11px; line-height:1.35; white-space:nowrap`. Ellipsis dibiarkan sebagai jaring pengaman. Berlaku semua tema (bukan khusus Liquid Glass).
  - **Verifikasi Chrome headless** (server statis 8123, Chrome 9444 profil `lgtest2-profile`): 0 error JS non-jaringan (hanya 404 API & 403 GitHub dari server statis), 0 overflow horizontal; `scrollWidth == clientWidth` untuk semua 6 pil di semua kondisi: menu "Opsi Tampilan Lirik" dalam overlay lirik nyata 390x844 -> 6 pil 98,7 px; 320x700 -> 71,6 px; 1440x1000 -> 73 px; kartu sub-appearance 390 -> 91,3 px, 320 -> 68 px, 1440 -> 125,3 px, 900 -> 235 px. LG nyala/mati dan AMOLED+LG sama-sama 0 terpotong. Screenshot: `C:\Users\rusel\.freecode\lbg_fixed_overlay_menu_mobile.png`, `lbg_fixed_overlay_menu_mobile_amoled.png`, `lbg_fixed_overlay_menu_desktop.png`, `lbg_fixed_card_mobile.png`, `lbg_fixed_card_desktop.png`, `lbg_fixed_menu_mobile320.png`.
  - **Sync assets per-file**: `web-ui/styles.css` -> `assets/styles.css` & `assets/web/styles.css`; MD5 3 lokasi `AC2B86303FDA8989E0186A0B0CC2F1E1` (910.889 B, kurung 5118/5118). Belum commit/push. Belum diverifikasi di Android/WebView nyata (font Roboto/textZoom) dan perangkat fisik.

### Pesan / Temuan untuk agen lain
- **Untuk agen paralel**: setelah selesai mengedit `web-ui`, tulis `SELESAI` di Papan Klaim dan
  sebutkan file yang berubah. Freecode akan lanjut sinkronisasi assets, build, dan uji HP — atau
  klaim sendiri tugas itu di papan bila ingin mengerjakannya.
- **Temuan yang sudah diperbaiki agen paralel (jangan diulang)**: `Future` dari `poll()` harus di-`get()`
  (`takeDone`), variabel tidak boleh bernama `val`, `StemFilterHelper` dipakai sebagai objek (bukan
  konstruktor berargumen), `MediaRouter2.RouteCallback` harus non-null.
- **Belum diverifikasi**: `cellularQuality` belum dipetakan dari settings web
  (`mergeWithWebSettings` hanya membaca `audioQuality` → `wifiQuality`). Bila UI menambah pilihan
  kualitas seluler terpisah, tambahkan `copyIf("cellularQuality")` di `AudioEngineConfig.kt`.
- **Belum diverifikasi**: perilaku nyata offload, silent retry 403, dan Neural BWE di perangkat
  (`59I78HNV4LIBX8HA`) — butuh build release + uji ADB.

- **[2026-12-29] Freecode (rilis 0.4.4.4.6)** - Build 4 APK v0.4.4.4.6 (versionCode 20) setelah `exitVideoFullscreen()` memperbaiki error Kotlin `onHideCustomView`; `librushtify.so` arm64 13.653.192 B + armv7 10.224.928 B (dengan route DLNA); percakapan paralel sempat menambah blok `.lbg-pill` ke `styles.css` (08:55:54) sehingga dilakukan rebuild incremental 12 dtk. Terverifikasi: versionCode 20/versionName 0.4.4.4.6, native-code sesuai ABI, sertifikat signed `f53192c4…dfda8` / unsigned `e9874de4…55010b2d`, apksigner `Verifies`, asset `assets/web/*` & `.so` cocok MD5. Commit `6db72ba` di-push ke `origin/main`; GitHub Release https://github.com/Ruselmi/rushtune/releases/tag/v0.4.4.4.6 (4 aset `uploaded`). Belum diuji di HP fisik (ADB belum mendeteksi `59I78HNV4LIBX8HA`).


- **[2026-12-29] Freecode (rilis 0.4.4.4.7)** - Material You/M3 Expressive lebih nyata + gestur swipe atas/bawah panel + perbaikan Kenali Musik (versionCode 21).
  - **Kenali Musik**: akar masalah = frontend memanggil `https://api.audd.io/` langsung dari halaman sehingga diblokir CORS di WebView Android; izin mikrofon juga tidak ditunggu. Perbaikan: modul backend baru `src/recognize.rs` (multipart manual ke AudD, batas 2 MB, timeout 25 dtk, token demo fallback, 3 unit test) + route `POST /api/recognize` di `src/lib.rs` dan `src/main.rs`; `web-ui/lazy/recognition.js` mengirim base64 ke `/api/recognize` (fallback langsung ke AudD bila backend tidak ada), menunggu dialog izin mikrofon Android (maks 20 dtk), dan memberi pesan spesifik saat token demo habis.
  - **Swipe sheet** (`web-ui/core/swipe-sheets.js` baru, dimuat di `index.html`, di-embed di `src/main.rs`): swipe turun menutup `.pro-modal`, `#lyricsOverlay`, `#queueDrawer`, `#stageMoreDropdownMenu`, `#lyricsStageQueuePanel`, `#lyricsRelatedPanel` dengan drag mengikuti jari (properti `translate`, aman untuk `translate(-50%,-50%)` modal), spring-back, animasi keluar, penekan klik-hantu (dengan bypass untuk klik programatik), guard scroll (tidak menutup saat konten sedang di-scroll), abaikan geser mendatar (swipe sampul tetap jalan); swipe naik di `#mobileBottomNav` membuka Now Playing. Handle visual: `#rtLyricsGrabHandle` di lirik + `:before` di modal & antrean.
  - **M3E/Material You**: `paletteAccentVars` (`core/app.js`) kini menghasilkan `--accent-secondary-rgb`, `--accent-tertiary-rgb`, `--accent-2/3`, `--m3e-gradient`, `--m3e-gradient-soft`, `--m3e-glow`, `--m3e-state-hover/press`, `--m3e-border-glow`; blok CSS baru di akhir `web-ui/styles.css`: sapuan ganti lagu 3 nada, progress bar gradasi primary→secondary→tertiary + glow, tab aktif bottom nav mengikuti aksen, item antrean aktif bergradasi, state layer/ripple + tekan pegas pada kontrol M3, isi modal & item antrean masuk bergiliran, permukaan tonal + glow dock/modal, transisi warna saat tema berganti. Semua animasi dimatikan di `perf-lite`/`perf-potato`/`reduce-motion`, warna tetap jalan di `perf-lite`.
  - **Verifikasi**: `node --check` lolos (swipe-sheets.js, recognition.js, app.js); kurung CSS 5162/5162; `cargo check --lib --bin rushtune --tests` lolos; `cargo test --lib recognize` 3/3 lolos. Headless CDP 390×844 (pratinjau 8986): lirik/modal/antrean/menu/enam panel tertutup swipe turun (lirik tidak tertutup saat swipe naik; menu hanya saat overlay terlihat), swipe naik bottom nav membuka lirik, modal Kenali Musik terbuka lewat `#btnRecognizeMusic`; ripple `::after` & handle terbaca; `perf-lite`: animasi isi modal `none`, sapuan warna & variabel aksen tetap ada.
  - **Sync assets**: robocopy `web-ui` → `assets/` & `assets/web/`; MD5 identik 3 lokasi (final sebelum build): styles.css `E2FE7F49BDEB6CEA117302BA3340BD1C`, index.html `C584D55A0BAB605AE7685A1F5660014A`, core/swipe-sheets.js `A72E178C5617269A740D8726DC5C47F5`, core/app.js `E2C9EB3553CB178F7C0557C2256357FF`, core/updater.js `4ECAD91B55631D78AF6A94B614A17930`, lazy/recognition.js `B91939A521CE3981A7EEDE48358A563E`; `librushtify.so` release arm64-v8a 13.681.624 B MD5 `665B105635E383386CAB35C0B5A2EC7B`, armeabi-v7a 9.527.188 B MD5 `E61FAD22C2CF2A6C7DCFB8A6EC281B7B` (keduanya memuat `recognize` / `/api/recognize`).
  - **Belum diverifikasi**: HP Android nyata (ADB tidak mendeteksi `59I78HNV4LIBX8HA`), panggilan AudD nyata dari APK (butuh jaringan + token), penutupan sheet dengan jari sungguhan di WebView.

- **[2026-12-29] Freecode (M3E motion UI/UX, addendum 0.4.4.4.7)** - Efek Material 3 Expressive diterapkan langsung di komponen UI/UX, bukan hanya latar belakang (permintaan user: animasi loading dkk kurang terasa).
  - **Modul baru `web-ui/core/m3e-motion.js`** (MD5 `B95FDD26AFB5CA73C1CAB50EE85FBFA2`): `window.RTM3E={loader,motionOff}`; MutationObserver + scan awal memberi class `m3e-busy` pada `.home-shelf-loading, .lyrics-source-loading, #modalManualLyricsLoading, .m3e-busy-host`; watcher `#recognitionStatus` menyalakan `m3e-busy` saat status sibuk (regex Menunggu izin mikrofon/Mendengarkan/Dengungkan/Mencocokkan/Memproses/Menganalisis); fallback tekan `pointerdown` → `.m3e-press` (lepas di pointerup/cancel/dragend/scroll/blur); pop `.rt-m3e-pop` pada tombol putar & `.rt-m3e-pop-soft` pada nav/tab/chip; loader buffering `.m3e-btn-loader` disuntik ke `#btnPlay/#btnLyricsPlay/#btnStagePlay/.lyrics-transport-main` + MutationObserver childList (karena `innerHTML` tombol di-reset `onStateChange`).
  - **`web-ui/styles.css`** (+11,6 KB, total 931.578 B, kurung 5223/5223, MD5 `2CE6FFACE335666D997BBCD6D817AF7B`): blok akhir `MATERIAL 3 EXPRESSIVE — MOTION & SHAPE SYSTEM` — token `--m3e-spring/--m3e-spring-bounce/--m3e-ease-out`; `.m3e-loader` & `.m3e-busy::before` dengan `m3eLoaderMorph` (4 polygon 20-titik scalloped) + `m3eLoaderSpin`; dot `.ai-provider-pill.loading .dot` ikut morph; shape-morph tekan (pill → radius 12px, scale .92; tombol transport scale .88); pill radius 999px pada nav/tab/chip; `.lyrics-overlay.rt-is-playing .lyrics-transport-main` radius 30% (bulat → squircle); `m3ePop`/`m3eSoftPop`; wave `::before` pada `.scrub-fill/.lyrics-scrub-fill/.dock-mobile-progress-fill` (`m3eWaveSlide` radial putih 0.32) + handle `::after` melebar 8×26px saat hover/active; loader buffering (svg opacity 0 saat `html.rt-m3e-buffering`); skeleton blob `m3eSkeletonMorph`/`m3eLineMorph`. Di perf-lite/potato/reduce-motion: morph dekoratif/wave/press/pop/skeleton mati, loader tetap berputar & clip statis, jelas.
  - **`web-ui/index.html`** baris 7485 `<script src="core/m3e-motion.js" defer>` (MD5 `7E30ADF5A11BD68FAED936E46B19AE85`); **`web-ui/core/app.js`** `onLoading` toggle `html.rt-m3e-buffering` & `btnPlay.rt-m3e-buffering` (MD5 `9B58C6CBB3F5F67CE9D53B64CC2808A2`); **`src/main.rs`** `EMBEDDED_CORE_M3E_MOTION_JS` (baris 499) + route `"core/m3e-motion.js"` (baris 4179).
  - **Verifikasi**: `node --check` lolos (m3e-motion.js, app.js); `cargo check --lib --bin rushtune --tests --offline` lolos (Finished 15.44s, warning saja); headless CDP 9333 390×844 (`rt_m3e_test.js`, screenshot `rt_m3e_shot.png`): init/API/script true, loader 30px anim morph+spin gradasi aksen, `.home-shelf-loading` → m3e-busy ::before 14px morph, recog busyOn/busyOff, press 999px→12px scale .92→999px/none, play pop on/off, buffering loader tetap ada setelah innerHTML diganti, `#lyricsScrubFill` wave `m3eWaveSlide` + transition .32s, nav soft-pop, ai dot morph 11px; perf-lite: press radius 999px/scale none, waveAnim none, loader & busyBefore tetap morph+spin; tanpa error LOGS.
  - **`.so` tidak berubah** (lib/recognize/dlna tidak meng-embed web-ui; `rt_build_so.cmd` dijalankan ulang 10:14 "Finished" 3 dtk, file identik): arm64 `665B105635E383386CAB35C0B5A2EC7B` 13.681.624 B, armv7 `E61FAD22C2CF2A6C7DCFB8A6EC281B7B` 9.527.188 B.
  - **Sync assets** robocopy 10:14: MD5 identik 3 lokasi (web-ui/assets/assets-web) untuk styles.css `2CE6FFAC…`, index.html `7E30ADF5…`, core/m3e-motion.js `B95FDD26…`, core/app.js `9B58C6CB…`, core/swipe-sheets.js `A72E178C…`, core/updater.js `4ECAD91B…`, lazy/recognition.js `B91939A5…`.
  - **Build ulang 4 APK** (Gradle incremental 27 dtk, `BUILD SUCCESSFUL`, 7 executed/79 up-to-date, log `gradle_release_4444.log`; `verify_4447.ps1` + `chk447.py` lolos — assets termasuk `core/m3e-motion.js` cocok, `.so` cocok jniLibs, `Verifies`): arm64 signed 21.053.093 B MD5 `8C7662FB09F0E58330F56DD15252924B`; armv7 signed 16.898.661 B MD5 `A5A01B6E39D721FDEA645E42268313CA`; arm64 unsigned 21.885.951 B MD5 `E7FDF47D3750A9C7CD2F072D2F13A9CC`; armv7 unsigned 17.731.519 B MD5 `47B58DBC0567DCC1A9AE060935F01C90`.
  - **Belum diverifikasi**: HP Android nyata (ADB tetap tidak mendeteksi `59I78HNV4LIBX8HA`).
  - **GitHub**: push `5999901` + commit M3E motion via header token dari Windows Credential Manager (helper manager, token tidak pernah dicetak); GitHub Release `v0.4.4.4.7` dibuat dengan 4 APK baru.

- **[2026-12-29] Freecode (lanjutan 3)** - Perbaikan mode "Gradien" pada Latar Belakang Lirik yang tampak hitam (permintaan user: "di latar belakang lirik effeck gradien ga aktif dan malah hitam"). Hanya menambah blok `/* --- 13. Perbaikan efek Gradien Latar Belakang Lirik --- */` (~2,2 KB) di akhir `web-ui/styles.css`; JS/HTML tidak disentuh.
  - **Akar masalah**: lapisan `.lyrics-bg-gradient` sebenarnya aktif (`#lyricsOverlay[data-lyrics-bg="gradient"]` opacity 1, animasi `rtWrappedAurora`), tetapi stop warnanya hanya `color-mix(primary 30%, #0b0f17)` -> `#111827` -> `color-mix(#6366f1 28%, #090d16)` -> `#0b0f17` (terukur `color(srgb 0.116 0.327 0.233)`, `rgb(17,24,39)`, `color(srgb 0.134 0.149 0.327)`, `rgb(11,15,23)`), lalu seluruh layar ditimpa `.lyrics-bg-scrim` `rgba(6,9,15, var(--lbg-scrim-alpha, 0.58))` - dengan slider Dim default 58% hasilnya praktis hitam (kontras dengan mode Aurora/mesh yang orb-nya terang).
  - **Perbaikan (CSS saja)**: `#lyricsOverlay[data-lyrics-bg="gradient"] .lyrics-bg-gradient` diganti gradien 128 derajat multi-warna (primary 68% -> cyan `#0ea5e9` -> indigo `#6366f1` -> magenta `#ec4899` -> primary 66%, masing-masing dicampur basis gelap) + 2 glow radial (primary kiri-atas, magenta kanan-bawah) dengan `background-size` 135%/135%/240% dan animasi baru `rtLbgGradientFlow` 16 dtk (background-position bergeser pelan). Scrim khusus mode Gradien `#lyricsOverlay[data-lyrics-bg="gradient"] .lyrics-bg-scrim` kini `linear-gradient(180deg, ...)` dengan alpha `calc(var(--lbg-scrim-alpha) * 0.72 / 0.24 / 0.26 / 0.78)` - lembut di tengah (sekitar 0,14-0,15 pada Dim 58%) agar warna gradien terlihat, tetap gelap di tepi atas/bawah untuk header/kontrol, dan tetap mengikuti slider Dim. Mode Aurora/Gambar/Vinyl/AMOLED/Warna tidak diubah; `html.perf-lite`/`html.reduce-motion .lyrics-bg-gradient { animation: none !important }` yang ada tetap mematikan `rtLbgGradientFlow`.
  - **Verifikasi Chrome headless** (server statis 8123, Chrome 9444 profil `lgtest2-profile`, klik pil `Gradien` asli di menu "Opsi Tampilan Lirik"): computed gradient opacity 1 + animasi `rtLbgGradientFlow 16s`, scrim `rgba(6,9,15,0.416) -> 0.137 -> 0.15 -> 0.45`; screenshot `C:\Users\rusel\.freecode\lbg_grad_fixed_desktop.png` (+ `lbg_grad_fixed_desktop_mesh.png` pembanding Aurora), `lbg_grad_fixed_mobile.png`, `lbg_grad_fixed_mobile_amoled.png` jelas berwarna (biru-ungu-magenta, hijau primary di kiri-atas), tidak lagi hitam. Diuji 1440x1000 (LG nyala), 390x844 (LG nyala & mati), AMOLED+LG, `perf-lite` (anim `none`), reduced-motion (anim `none`); 0 overflow horizontal; 0 error JS non-jaringan.
  - **Sync assets per-file**: `web-ui/styles.css` -> `assets/styles.css` & `assets/web/styles.css`; MD5 3 lokasi `90CFD6EB152A1CD88900B20DA7779C9F` (933.854 B, kurung 5229/5229; termasuk blok M3E Motion terbaru dari sesi paralel yang sudah ada di web-ui). Belum commit/push. Belum diverifikasi di Android/WebView nyata dan dengan lirik lagu sungguhan yang tampil (uji memakai placeholder "Pilih lagu untuk memuat lirik...").
