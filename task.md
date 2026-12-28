# RushTune — Task & Daftar Animasi Mikro

Versi kerja: **0.4.4.4.5** (`versionCode 19`) · basis commit `0d8f052` · rilis 0.4.4.4.4 sudah terbit, patch 0.4.4.4.5 untuk perbaikan tombol minimize deck lirik mobile.

## Status tugas

| # | Tugas | Status |
|---|-------|--------|
| 1 | Bug tab **Lirik** membuka Antrean & tombol Lirik dobel di mobile | ✅ Selesai (pemetaan tunggal `window.__rtNpGoTab`; `#btnNpLyricsSmall` disembunyikan ≤768px) |
| 2 | Animasi transisi tahap Now Playing (Musik ↔ Lirik ↔ Antrean) | ✅ Selesai (`RT NP STAGE TRANSITIONS` + FLIP cover) |
| 3 | Animasi mikro: like berkali-kali klik, menu titik-tiga, buka/tutup lirik, dll | ✅ Selesai (lihat tabel di bawah) |
| 4 | Restyle menu titik-tiga opsi lirik di HP jadi kotak-kotak pratinjau | ✅ Selesai (`RT STAGE MORE TILES`, grid 2 kolom, 20 tile) |
| 5 | Verifikasi browser pratinjau 8986 (mobile 390×844) | ✅ Lolos (kelas & computed animation terbaca, tanpa overflow) |
| 6 | Sinkron assets Android (root & `web/`) | ✅ Identik MD5 |
| 7 | Uji di HP fisik via ADB | ⏳ HP `59I78HNV4LIBX8HA` belum terdeteksi ADB |
| 8 | Commit + push perubahan & GitHub Release 4 APK `v0.4.4.4.4` | ⏳ Di proses pada bab 0.4.4.4.4 (lihat bagian bawah) |

## Daftar animasi yang dibuat (RT MICRO MOTION 1)

Semua animasi memakai `transform`/`opacity` (GPU) dengan easing M3 emphasized `cubic-bezier(.2,0,0,1)` dan **otomatis mati** di `html.perf-lite`, `html.perf-potato`, `html.reduce-motion`, serta `prefers-reduced-motion: reduce`.
Helper JS: `window.__rtMotionOff()`, `window.__rtLikeFX(btn, liked)`, `window.__rtStageMore(open|toggle|close)`, `window.__rtTabPop(tab)`, `window.__rtQueueStagger()`.

| # | Animasi | Target | Pemicu | Durasi / easing | Efek |
|---|---------|--------|--------|-----------------|------|
| 1 | Like beat + combo (`rtLikeBeat`) | `#npBtnLike`, `#btnDockLike` (class `.rt-like-pop`) | Klik like (favorit) | 520 ms `cubic-bezier(.22,1.4,.36,1)` | Jantung memantul & miring; skala makin besar bila diklik beruntun (< 1,1 dtk, combo maks 4 via `--rt-combo`) |
| 2 | Ring ledakan (`rtLikeRing`) | `.rt-like-ring` di dalam tombol | Klik like | 520 ms `cubic-bezier(.2,.8,.2,1)` | Cincin melebar lalu pudar |
| 3 | Percikan partikel (`rtLikeP`) | 4–12 `.rt-like-p` (dot & spark) | Klik like | 620 ms + delay acak 0–40 ms `cubic-bezier(.85,.3,1)` | Titik warna (pink/amber/biru) menyebar radial; lebih banyak saat combo |
| 4 | Hati melayang (`rtLikeFloat`) | `.rt-like-heart` (♥) | Klik like (saat disukai) | 760 ms + delay 40 ms | Hati naik & memudar di atas tombol |
| 5 | Detak jantung saat disukai (`rtDockHeartbeat`) | `#btnDockLike.is-liked svg`, `#npBtnLike.is-fav svg` | Selama lagu berstatus favorit | 2,4 dtk loop `ease-in-out` | Ikon hati berdenyut halus |
| 6 | Buka menu titik-tiga (`rtMenuIn`) | `#stageMoreDropdownMenu.rt-menu-open` | Klik `#btnStageMoreMenu` | 260 ms `cubic-bezier(.2,0,0,1)` | Menu muncul dari atas (fade + scale .92→1) |
| 7 | Tutup menu titik-tiga (`rtMenuOut`) | `#stageMoreDropdownMenu.rt-menu-closing` | Klik ulang tombol, klik luar, Esc, pilih tile, atau pemicu lain | 160 ms `cubic-bezier(.4,0,1,1)` | Menu mengecil & memudar sebelum `hidden` (ditunda 160 ms) |
| 8 | Ikon titik-tiga berputar | `#btnStageMoreMenu.is-open svg` | Menu terbuka | 320 ms `cubic-bezier(.2,0,0,1)` | Tiga titik vertikal berputar 90° jadi horizontal |
| 9 | Stagger tile menu (`rtMenuStagger`) | Anak langsung menu (blok latar, grup Subtitle, tiap tile) | Menu terbuka | 340 ms, delay bertingkat 18 ms (maks 216 ms) | Tile masuk bergiliran |
| 10 | Ketuk tile (`rtTileTap`) | `.stage-more-item.rt-tile-tap` | Klik/ketuk tile opsi | 220 ms | Tile mengecil sesaat |
| 11 | Buka lirik — overlay (`rtLyrIn`) | `.lyrics-overlay.rt-lyr-opening` | `toggleLyrics(true)` / tombol lirik | 340 ms `cubic-bezier(.2,0,0,1)` | Overlay fade + naik + scale halus |
| 12 | Buka lirik — header (`rtLyrDown`) | `.lyrics-header-bar` | Buka lirik | 380 ms | Bar header turun halus |
| 13 | Buka lirik — judul & artis (`rtLyrUp`) | `#lyricsHeroTitle` (delay 50 ms), `#lyricsHeroArtist` (delay 110 ms) | Buka lirik | 420 ms | Judul/artis naik bergiliran |
| 14 | Buka lirik — tab & info lagu (`rtLyrUp`) | `.np-tabs-row`, `.lyrics-bottom-track-info` | Buka lirik | 440 ms + delay 130 ms | Tab bawah & info lagu naik halus |
| 15 | Tutup lirik — overlay (`rtLyrOut`) | `.lyrics-overlay.rt-lyr-closing` | `toggleLyrics(false)` / tombol sembunyikan / Esc | 190 ms `cubic-bezier(.4,0,1,1)` | Overlay mengecil & memudar; state `visible` dilepas setelah 190 ms. Buka lagi saat proses tutup membatalkan timer & memutar animasi buka |
| 16 | Pop tab bawah (`rtTabPop`) | `.np-tab.rt-tab-pop` (tab aktif) | Klik tab Antrean / Musik / Lirik | 320 ms | Tab aktif memantul kecil |
| 17 | Stagger baris antrean (`rtQueueRowIn`) | `#stageQueueList.rt-queue-stagger > *` | Buka panel Antrean / `toggleLyricsQueue(true)` | 340 ms, delay 36 ms per baris (maks 216 ms) | Baris antrean masuk bergiliran dari kanan |
| 18 | Tekan tombol (`:active`) | `.player-dock button`, `.lyrics-transport-btn`, `.lyrics-ml-btn`, `.np-act-btn`, `#btnStageMoreMenu`, `.stage-more-item` | Sentuh / klik tahan | transisi 140 ms; skala 0,9–0,95 | Umpan balik tekan Material Expressive |
| 19 | Transisi tahap Now Playing (sudah ada, dipertahankan) | `#npMusicStage` (`rtMacStageIn` / `rtNpCoverIn`), `#lyricsStreamViewport` (`rtNpStageIn`), `#lyricsStageQueuePanel` (`rtNpQueueIn`) | Pindah tab Antrean/Musik/Lirik | 300–520 ms `cubic-bezier(.2,0,0,1)` | Tahap baru masuk halus; FLIP cover album 470 ms |

### Guard performa
- `window.__rtMotionOff()` mengembalikan `true` (semua helper berhenti, tidak ada class/partikel dibuat) bila `html` punya `perf-lite`, `perf-potato`, `reduce-motion`, atau media `prefers-reduced-motion: reduce`.
- CSS: blok guard eksplisit `animation: none !important` untuk `html.perf-lite`, `html.perf-potato`, `html.reduce-motion`, dan `@media (prefers-reduced-motion: reduce)`. (Catatan: `perf-potato` & `reduce-motion` sebenarnya sudah dimatikan global oleh aturan lama; guard ditambah agar `!important` animasi menu tidak menimpanya.)

## Perubahan menu titik-tiga di HP (RT STAGE MORE TILES, ≤768 px)

- `#stageMoreDropdownMenu` berubah dari daftar tombol polos menjadi **grid 2 kolom** (`display: grid`, `minmax(0,1fr)`, gap 8 px), latar surface-container-high, sudut 24 px, judul kecil "Opsi Tampilan Lirik" (pseudo `::before`).
- Grup **Subtitle Terjemahan** dan blok **Latar Belakang Lirik** (dari rombak-enhancements) melebar penuh 2 kolom, jadi kartu dengan sudut 16 px; tombol toggle "Aktif" dibuat pill ≥68×32 px dan select bahasa ≥34 px tinggi.
- **20 tile** (2 kolom × 10 baris) masing-masing: kartu sudut 18 px, tinggi ±90–96 px, ikon di dalam **kotak pratinjau 42×42 px** (sudut 13 px, latar gradasi aksen + border aksen lembut), label 12 px yang membungkus rapi. Item yang disembunyikan inline (`#btnDemoActorRoles`) tetap tersembunyi.
- Tile aktif (`.active`/`.is-active`) memakai border & latar aksen; saat ditekan mengecil 0,95×.
- Menu bisa digulir di dalam (max-height `100dvh − 128px`, overscroll contain); desktop (>768 px) tidak berubah.

## Berkas yang diubah (bab ini)
- `web-ui/styles.css` — blok `RT MICRO MOTION 1`, `RT STAGE MORE TILES`, `RT MICRO MOTION 1 FIX`, `RT STAGE MORE TILES polish` (ditambahkan di akhir file; depth 0).
- `web-ui/core/app.js` — helper animasi (setelah `showToast`), `updateLikeBtn` (class `is-liked`), handler `npBtnLike` & `btnDockLike`, `__rtNpGoTab` (tab pop + stagger), `toggleLyricsQueue` (stagger), handler menu titik-tiga (Animasi buka/tutup + Esc + tile tap), `toggleLyrics` (animasi buka/tutup), semua pemanggil tutup menu memakai `__rtStageMoreClose()`.
- `android-app/app/src/main/assets/` (root & `web/`) — salinan identik `styles.css`, `core/app.js` (plus `core/rombak-enhancements.js` dari bab sebelumnya).

## Catatan verifikasi
- `node --check web-ui/core/app.js` OK; CSS depth 0 (min 0), panjang 726.387 byte.
- Chrome pratinjau `http://127.0.0.1:8986/index.html` (no-store), viewport 390×844 mobile:
  - Buka lirik: `visible rt-lyr-opening`, `rtLyrIn` 0.34 s, header `rtLyrDown`, tab `rtLyrUp`; class lepas setelah ±480 ms.
  - Tutup lirik: `rt-lyr-closing`, `rtLyrOut` 0.19 s; `visible` lepas setelah ±190 ms; buka lagi saat menutup membatalkan timer.
  - Menu: buka `rt-menu-open` (`rtMenuIn` 0.26 s), tombol `is-open`, tile stagger; tutup `rt-menu-closing` (`rtMenuOut` 0.16 s) lalu `hidden`; klik tile dua panggilan tutup tidak nyangkut.
  - Like: `rtLikeBeat`, 9–10 partikel `rtLikeP`, `rtLikeRing`, `rtLikeFloat`, combo naik (2 saat diklik dua kali); bersih setelah ±720 ms.
  - Tab: `rt-tab-pop` + `rtTabPop`; antrean: `rt-queue-stagger` + `rtQueueRowIn`.
  - `perf-lite`: tidak ada class/partikel animasi; menu & lirik langsung buka/tutup.
  - Tiles: 20 tile terlihat, 153×90 px, kolom `flex-direction: column`, ikon kotak ±39×39 px radius 13 px; grup & blok latar 314 px (penuh); tidak ada teks terpotong/overflow horizontal; menu 343×670 px di dalam layar 390×844.
- `take_screenshot` MCP masih timeout (keterbatasan tool, bukan aplikasi) — verifikasi visual memakai pengukuran DOM/computed style.
- MD5 `web-ui` vs `android-app/app/src/main/assets` (root & `web/`): identik untuk `styles.css`, `core/app.js`, `core/rombak-enhancements.js`.


---

# Bab 0.4.4.4.4 — Perbaikan updater/unduhan/performa + Material Symbols (Material You)

Versi **0.4.4.4.4** (`versionCode 18`) · basis commit `4d35b96`.

## Status tugas bab ini

| # | Tugas | Status |
|---|-------|--------|
| 1 | App versi terbaru masih disuruh install versi sama | ✅ Selesai — cache `gh_update_cache_json` divalidasi ulang terhadap versi/kanal/arsitektur terpasang, `hasUpdate` dihitung ulang; aset dipilih ketat per kanal; fallback redirect via `probeReleaseAsset` (HEAD) |
| 2 | Install APK gagal lalu lanjut sehingga APK tidak bisa di-install | ✅ Selesai — APK divalidasi `getPackageArchiveInfo` (paket, versi > terpasang, tanda tangan cocok kanal + cocok app terpasang) sebelum pemasang dibuka; APK pending valid di-reuse; status jujur (`downloading`/`ready`/`permission`/`install_prompt`/`error`/`uptodate`) |
| 3 | Hasil download tidak masuk ke Musik | ✅ Selesai — engine Rust menulis ke `files/downloads` privat, Kotlin mem-publish salinan ke publik via MediaStore `Music/RushTune` (subfolder `Favorit`/`Lokal`); `syncAllDownloadsToMusic` saat start; `deletePublishedDownload` ikut hapus salinan publik |
| 4 | Lag parah saat next/pause dll (RAM 2 GB) | ✅ Selesai — bridge Kotlin `getDevicePerfInfo()` → `perfDeviceScore()`; `renderQueue` di-coalesce (rAF/timer 16 ms); `persistQueueSoon` debounce 400 ms + flush saat `pagehide`/`visibilitychange hidden`; `scheduleNonCritical` (home-refresh 500 ms, radio 900 ms, sidebars 350 ms); `applyAutoAccentFromTrack` ditunda 260 ms & dilewati saat perf; reflow paksa dilewati saat perf |
| 5 | Semua ikon gaya Material You/Material 3 | ✅ Selesai — font **Material Symbols Rounded** subset **137 ikon** (224 glyph, **148.460 byte**, fvar dipertahankan: FILL/GRAD/opsz/wght); `icons.js` ditulis ulang (GLYPH 133 nama PUA, KEY_TO_MS 73 key lama, EXTRA_KEYS, `ms()`, `Icons.ms`, `window.RT_ms`); SVG inline dikonversi ke `<span class="msr">&#xHEX;</span>` (index 329, app.js 35, onboarding 7, minimal-ui 2, dom-helpers 2) |
| 6 | Animasi lebih mulus di Material You | ✅ Selesai — blok CSS `RT M3 ICONS + MATERIAL YOU MOTION 2`: token `--md-sys-motion-easing-*`, `--md-sys-state-*`, `--md-sys-shape-corner-*`; `.msr` + `.msr--fill`; ikon nav/tab aktif terisi (FILL 1); press scale & hover spring; text-shadow Liquid Glass; **mati total** di `html.perf-lite`/`perf-potato`/`reduce-motion` + `prefers-reduced-motion` |
| 7 | Tombol login YouTube Music tanpa ikon | ✅ Selesai — `#btnYtWebViewLogin` diberi ikon Material Symbols `login` (`&#xea77;`) |
| 8 | Bug ikon nav tertimpa teks label (temuan verifikasi) | ✅ Selesai — `applyAppLanguage` (`core/app.js`) memakai selektor `span:not(.nav-item-icon):not(.nav-counter):not(.msr)` + `span:not(.msr)` untuk bottom nav; `btnTapToSync` mempertahankan ikon; `btnSnapSyncLyrics` pakai `span:not(.msr)`; `subContCards` pakai `> span:last-child` |
| 9 | Bug ikon toast/menu konteks berukuran 2–2.4 px (temuan verifikasi) | ✅ Selesai — regex konverter sempat membaca `stroke-width`; 8 ikon toast di `core/app.js` dan 13 ikon `.ctx-item` di `index.html` diset `font-size:15px`; ditambah CSS `.ctx-item .msr` (15 px, opacity .85, warna primary) dan `.ctx-item.highlight-play .msr` |
| 10 | Verifikasi browser pratinjau 8986 (mobile 390×844) | ✅ Lolos — `.msr` 393, teks label nyasar (weird) **0**, font `loaded` weight `100 700`, canvas glyph 24 px vs fallback 13,19 px; guard `perf-lite`/`perf-potato`/`reduce-motion` → transition 0s, animation none; tanpa error JS baru |
| 11 | Uji di HP fisik via ADB | ⏳ HP `59I78HNV4LIBX8HA` belum terdeteksi ADB |
| 12 | Rebuild 4 APK, commit + push, GitHub Release `v0.4.4.4.4` | ✅ Selesai — 4 APK (arm64/armeabi-v7a × signed/unsigned), `versionCode 18`, versi `0.4.4.4.4`, sertifikat cocok, `apksigner verify` OK; commit `d394562`; rilis https://github.com/Ruselmi/rushtune/releases/tag/v0.4.4.4.4 |

## Berkas yang diubah (bab 0.4.4.4.4)
- `web-ui/icons.js` — ditulis ulang (Material Symbols Rounded via codepoint PUA).
- `web-ui/fonts/MaterialSymbolsRounded.woff2` — subset 137 ikon (148.460 byte; font penuh di-backup di `D:\temp\opencode\backup_svg\MaterialSymbolsRounded.full.woff2`).
- `web-ui/styles.css` — blok `RT M3 ICONS + MATERIAL YOU MOTION 2` + `.ctx-item .msr`.
- `web-ui/index.html`, `web-ui/core/app.js`, `web-ui/onboarding.js` — konversi SVG inline → `.msr`, perbaikan i18n selektor label, ikon tombol login.
- `web-ui/minimal-ui.js` — toggle "Lainnya" (ikon + chevron) jadi `.msr`; `web-ui/core/dom-helpers.js` — ikon repeat jadi `.msr`.
- `web-ui/core/updater.js`, `web-ui/core/downloads.js`, `web-ui/core/style-prefs.js`, `web-ui/player-core.js`, `web-ui/core/rewind-story.js`, `web-ui/core/rombak-enhancements.js`, `web-ui/fluid-background.js`, `web-ui/lazy/recognition.js` — perubahan bab sebelumnya + dukungan tema/perf.
- `src/downloader.rs`, `src/lib.rs`, `src/main.rs` — folder unduhan & `rel_path`.
- `android-app/app/src/main/java/com/aster/music/MainActivity.kt`, `AndroidManifest.xml`, `build.gradle.kts` — MediaStore publish, updater helpers, `getDevicePerfInfo`, versi `0.4.4.4.4` / `versionCode 18`, `syncWebUiAssets`.

## Catatan verifikasi
- `cargo check --lib` selesai tanpa error; `:app:compileDebugKotlin` → `BUILD SUCCESSFUL`.
- `node --check` OK untuk `web-ui/core/app.js`, `web-ui/icons.js`, `web-ui/onboarding.js`, `web-ui/minimal-ui.js`, `web-ui/core/dom-helpers.js`.
- `web-ui/styles.css` brace depth 0 (min 0); total 771.319 byte.
- Runtime DOM (Chrome page 2, `?rtm3=5`): `.msr` 393, weird 0, `document.fonts.check("16px 'Material Symbols Rounded'")` true, font status `loaded` weight `100 700`, canvas measure glyph 24 px vs fallback monospace 13,19 px; `#mMoreNavToggle` ikon `\ue5d3`, chevron `\ue5cf`; `#btnYtWebViewLogin` ikon `\uea77`; 39 `<svg>` tersisa (logo/ring/gemini, tombol video, grafik/ringkasan Rewind, dsb).
- Guard performa: `html.perf-lite` → `transition-duration 0s`, `animation-name none` pada `.msr`; idem `html.reduce-motion` dan `html.perf-potato`.
- Console: 404 resource lama (sudah ada sebelum bab ini) + peringatan meta `apple-mobile-web-app-capable`; tidak ada TypeError baru.
- `take_screenshot` MCP masih timeout — verifikasi visual memakai pengukuran DOM/computed style.
- Catatan: `android-app/app/src/main/assets/` di-`.gitignore` dan disinkronkan otomatis oleh task Gradle `syncWebUiAssets` saat build.

## Hasil build APK v0.4.4.4.4 (4 varian)
- `librushtify.so` dibangun ulang: arm64-v8a (13.465.024 byte) dan armeabi-v7a (9.317.456 byte, flag cortex-a7/thumb2/vfp3 + CFLAGS `-march=armv7-a -mthumb -mfpu=vfpv3-d16`); build Gradle `BUILD SUCCESSFUL in 6m 50s` (`:app:assembleRelease :app:assembleReleaseUnsigned`).
- `rushtune-arm64-v8a-signed-release.apk` — 20.684.637 byte — cert SHA-256 `f53192c4…dfda8`
- `rushtune-armeabi-v7a-signed-release.apk` — 16.537.073 byte — cert SHA-256 `f53192c4…dfda8`
- `rushtune-arm64-v8a-unsigned-releaseUnsigned.apk` — 21.517.495 byte — cert SHA-256 `e9874de4…55010b2d`
- `rushtune-armeabi-v7a-unsigned-releaseUnsigned.apk` — 17.369.931 byte — cert SHA-256 `e9874de4…55010b2d`
- Semua APK: `versionCode 18`, `versionName 0.4.4.4.4`, `native-code` sesuai ABI, memuat `assets/fonts/MaterialSymbolsRounded.woff2` (148.460 byte), `assets/icons.js`, `assets/index.html` & `assets/web/index.html` (MD5 sama dengan `web-ui` di disk), `assets/styles.css` & `assets/web/styles.css` (MD5 sama), `assets/core/app.js` (1.072.146 byte), dan `librushtify.so` hasil rebuild.
- GitHub Release: https://github.com/Ruselmi/rushtune/releases/tag/v0.4.4.4.4 (4 aset, state `uploaded`).
- Push memakai kredensial GitHub CLI yang sudah login (config `%APPDATA%\GitHub CLI`); `.cargo/config.toml` tidak diikutkan ke commit.

## Bab 0.4.4.4.5 — Perbaikan tombol hide/unhide (minimize) deck lirik mobile

| # | Masalah | Status |
|---|---------|--------|
| 1 | Tombol minimize (`#btnNpMinimizeDeck`) tidak pernah mengecilkan deck lirik di mobile | ✅ Selesai — tombol dipindah dari transport mini header (`#lyricsStageMiniHeader`, tersembunyi di mode normal / menumpuk di mode Panggung) ke deck utama `.lyrics-transport`; handler di `web-ui/core/app.js` memilih deck yang punya `.lyrics-transport-controls` (bukan `querySelector` pertama), toggle `.np-deck-min`, ubah label `−` ↔ `+`, title/aria-label "Perkecil pemutar" ↔ "Tampilkan pemutar", `aria-expanded` |
| 2 | Opsi like/dislike ("love dkk") di atas play di lirik mobile | ✅ Sudah dimatikan total di mobile (`.lyrics-overlay .lyrics-metrolist-bar { display: none !important; }`); diverifikasi computed `display: none` di 390×844 |
| 3 | Deck minimized tetap lebar & tombol kecil | ✅ CSS `RT MINIMIZE DECK FIX`: deck utama dapat tombol pojok kanan atas (34px, 40px di pointer coarse); saat `.np-deck-min` hanya tersisa pill bulat di kanan bawah berisi tombol `+`; transport mini header Mode Panggung dibuat `position: static` di mobile agar tidak menumpuk deck |
| 4 | Verifikasi browser pratinjau 8986 (mobile 390×844) | ✅ Lolos — tombol 38×38 px pojok deck, tidak menimpa tombol opsi (jarak ≥3 px); klik → deck 49×49 px hanya tombol `+` (controls/progress/tab/metrolist `display: none`), `aria-expanded=false`; klik lagi → deck 352×117 px pulih, `aria-expanded=true`; mode Panggung: transport mini header `position: static` di dalam header, tidak menumpuk deck |



### Hasil build & rilis v0.4.4.4.5
- 4 APK (arm64-v8a / armeabi-v7a × signed / unsigned) — semua `versionCode 19`, `versionName 0.4.4.4.5`, cert sesuai, `apksigner verify` OK; MD5 `index.html`, `styles.css`, `core/app.js`, `core/updater.js` di dalam APK sama dengan `web-ui` di disk.
- Ukuran: arm64 signed 20.686.213 B; armeabi-v7a signed 16.538.649 B; arm64 unsigned 21.519.071 B; armeabi-v7a unsigned 17.371.507 B.
- Commit kode: `18c683f`; GitHub Release: https://github.com/Ruselmi/rushtune/releases/tag/v0.4.4.4.5 (4 aset state `uploaded`).
- Catatan: build pertama gagal karena Gradle daemon mati mendadak; setelah daemon dibersihkan (`gradlew --stop`), build ulang sukses `BUILD SUCCESSFUL in 7m 12s`.
