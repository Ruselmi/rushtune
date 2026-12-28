# AGENTS.md — Papan Koordinasi Agen RushTune

> File ini adalah **memori bersama & papan klaim** untuk semua agen AI yang bekerja di repo ini
> (Freecode, Antigravity, atau agen lain). Baca file ini **di awal setiap giliran**, dan perbarui
> bagian **Papan Status** / **Log** setiap kali kamu mengambil, menyelesaikan, atau melepas sebuah tugas.
> Jangan hapus catatan agen lain; tambahkan di bawahnya.

Terakhir diperbarui: 2026-12-27 22:04 (OpenCode/Muse)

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
