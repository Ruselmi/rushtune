# RushTune — Task & Daftar Animasi Mikro

Versi kerja: **0.4.4.4.7** (`versionCode 21`) · basis rilis 0.4.4.4.6 (`6db72ba`) · patch 0.4.4.4.7: Material You/M3 Expressive lebih nyata + swipe atas/bawah semua panel + perbaikan Kenali Musik (backend `/api/recognize`)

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

## Bab 0.4.4.4.6 — Perbaikan bug lirik mobile/video/efek lirik/ikon menu + DJ Studio + DLNA + warna cover/aura & lag next/prev

| # | Masalah | Status |
|---|---------|--------|
| 1 | Tombol minimize (−/+) di deck lirik mobile dihapus; baris opsi like/dislike/timer/acak/ulang/info tampil lagi di deck | ✅ Selesai — `#btnNpMinimizeDeck` dihapus dari `index.html` + handler di `app.js`; metrolist 34×34 tampil, `mlBtnQueue/Lyrics/Related` tetap none |
| 2 | Tab Lirik tidak menampilkan lirik (poster hero besar menutupi stream) | ✅ Selesai — `#lyricsStreamViewport` 362×588 y116; hero jadi baris kompak (cover 48×48) |
| 3 | Tombol titik-tiga header lirik tanpa ikon; menu opsi tanpa ikon | ✅ Selesai — ikon `.msr` `e5d4` 21px, menu 21 item, ikon Material Symbols di tiap aksi + tombol tutup |
| 4 | Efek animasi lirik (Fade/Slide/Glow/Karaoke) tidak bekerja di mesin lirik baru; glow hilang karena kulit minimalis | ✅ Selesai — wiring `karaoke` di `style-prefs.js`; blok final `styles.css`; glow `text-shadow` `!important` (minimal.css) terverifikasi |
| 5 | Video mobile: tombol fullscreen tanpa ikon/terpotong; fullscreen tidak jalan di APK | ✅ Selesai — ikon + tombol bulat 38px; `MainActivity.kt` dukung `onShowCustomView/onHideCustomView` + fallback `video-pseudo-fs` |
| 6 | Unduhan offline error generik | ✅ Selesai — pesan spesifik di `downloads.js` |
| 7 | Fitur ikut rilis: DJ Studio & DLNA/UPnP Cast | ✅ DJ Studio (`dj-studio.js`, view `#view-dj`); DLNA (`dlna.rs`, `dlna-cast.js`, modal) — route DLNA di-port ke `src/lib.rs` agar tersedia di APK |
| 8 | Warna mengikuti album tidak jalan di beberapa test saat next/prev; animasi Material You mati | ✅ Selesai — `applyAutoAccentFromTrack` selalu dipanggil (tidak di-gate `perf-lite`), palet cover menang atas preset M3E statis (`activeUiPalette`), `applyDynamicAccentFast` (tanpa `applyUiTheme` penuh), sistem lama `extractM3DynamicColors` dinonaktifkan (`window.__rtAutoAccentManaged`), aura `body::before` tidak lagi tertutup `minimal.css`, wash/aura/ring versi ringan di perf-lite, fallback cover dari ID YouTube/protocol-relative |
| 9 | Klik next/prev lag parah | ✅ Dikurangi — tanpa `void offsetWidth` (dock/cover/wash, restart animasi via rAF), tanpa `theme-smoothing` wildcard `.player-dock *`, tanpa `applyUiTheme()` penuh per lagu, `track-shift` box-shadow dilewati di Mode Hemat |
| 10 | Tampilan Liquid Glass untuk seluruh UI (permintaan user) | ✅ Selesai (sesi paralel Freecode) — blok `LIQUID GLASS - SELURUH UI` bagian 1–11 di akhir `web-ui/styles.css`; uji headless 1440×1000 + 390×844 lolos, matriks M3E/AMOLED/perf-lite/reduce-motion/LG-off lolos |
| 11 | Tombol opsi "Latar Belakang Lirik" (Gradien/Aurora/Gambar/AMOLED/Warna) terpotong ellipsis di menu "Opsi Tampilan Lirik" mobile | ✅ Selesai (sesi paralel Freecode) — blok `--- 12. Perbaikan tombol mode Latar Belakang Lirik` di akhir `web-ui/styles.css` (`.lbg-pill` lebar penuh + dikecualikan dari aturan tombol toolbar 32px); 6/6 pil utuh di 320/390/900/1440 px; `styles.css` 910.889 B MD5 `AC2B8630…` identik 3 lokasi |

### Verifikasi v0.4.4.4.6 (headless CDP 9333, 390×844, pratinjau 8986)
- `perfLite=true, materialYouSystem=true, autoAccent=true`: primary `rgb(73,243,144)` (statis) → `rgb(243,73,135)` (cover merah) → `rgb(74,163,243)` (cover biru); `auto-accent-on` true; status "Aura aktif · warna cover lagu ini"; wash `display:block` animasi `trackPaletteWashLite`; aura `display:block`, `filter:none`, `animationName:none`, gradien memakai `rgba(73,164,243,0.42)`; ring sampul `now-playing-ring`; `body.track-shift` tidak dipakai; panggilan sinkron 0,1–0,2 ms.
- `perfLite=false, materialYouSystem=false, autoAccent=true`: primary mengikuti cover (merah → biru), `data-accent=dynamic`; aura `display:block`, `filter:blur(46px) saturate(1.15)`, `animationName:auraDrift`; wash `trackPaletteWash`; `body.track-shift` aktif lalu lepas setelah ~1,35 dtk.
- `node --check` lolos (`app.js`, `player-core.js`); `cargo check --lib` lolos (hanya warning lama `search_youtube_music_with_filter`); asset sync robocopy → `assets/` & `assets/web/` MD5 identik (index.html `0BB1FA96…`, styles.css `D75BA876…`, minimal.css `0644A37D…`, player-core.js `180B9310…`, core/app.js `B4B568FB…`).
- Catatan: HP target `59I78HNV4LIBX8HA` belum terdeteksi ADB — uji perangkat nyata belum dilakukan; backend Rust tidak berjalan di pratinjau statis 8986.

### Hasil build & rilis v0.4.4.4.6
- GitHub Release: https://github.com/Ruselmi/rushtune/releases/tag/v0.4.4.4.6 (4 aset, state `uploaded`, `isDraft: false`); commit rilis `6db72ba` (push ke `origin/main`).
- `librushtify.so` release dibangun ulang (dengan `pub mod dlna` + route `/api/dlna/discover` & `/api/dlna/action`): arm64-v8a 13.653.192 byte, armeabi-v7a 10.224.928 byte; keduanya sudah ada di `jniLibs` dan cocok MD5 dengan isi APK.
- Build Gradle `:app:assembleRelease :app:assembleReleaseUnsigned`: percobaan pertama gagal (`MainActivity.kt:2877 Unresolved reference 'onHideCustomView'`) → diperbaiki dengan mengekstrak `exitVideoFullscreen()`; build kedua `BUILD SUCCESSFUL in 15m 7s`; rebuild incremental `BUILD SUCCESSFUL in 12s` setelah sesi paralel menambah perbaikan `.lbg-pill` ke `styles.css` (08:55:54).
- `rushtune-arm64-v8a-signed-release.apk` — 20.998.633 byte — MD5 `C45554445031583A87CCBFBED8262A11` — cert SHA-256 `f53192c4…dfda8` — apksigner `Verifies`
- `rushtune-armeabi-v7a-signed-release.apk` — 17.570.373 byte — MD5 `F7B740EED4D418B88510FD0C6BCB930D` — cert SHA-256 `f53192c4…dfda8` — apksigner `Verifies`
- `rushtune-arm64-v8a-unsigned-releaseUnsigned.apk` — 21.831.491 byte — MD5 `88DF79BCD3E660F24CD0605340F4B405` — cert SHA-256 `e9874de4…55010b2d` — apksigner `Verifies`
- `rushtune-armeabi-v7a-unsigned-releaseUnsigned.apk` — 18.403.231 byte — MD5 `5D4FDD79E96A464DC66E948911E576FC` — cert SHA-256 `e9874de4…55010b2d` — apksigner `Verifies`
- Keempat APK: versionCode 20 / versionName 0.4.4.4.6, native-code sesuai ABI, asset `assets/web/*` (index.html, styles.css 910.889 B MD5 `AC2B8630…`, minimal.css, player-core.js, core/app.js, dj-studio.js, dlna-cast.js, updater.js) identik dengan `web-ui/`, `.so` identik dengan `jniLibs`.
- Belum diuji di HP fisik (target `59I78HNV4LIBX8HA` belum terdeteksi ADB).

---

## Bab 0.4.4.4.7 — Material You/M3 Expressive lebih nyata + swipe atas/bawah semua panel + perbaikan Kenali Musik

Versi **0.4.4.4.7** (`versionCode 21`).

| # | Permintaan / Masalah | Status |
|---|----------------------|--------|
| 1 | Kenali Musik tidak jalan (tombol ditekan tidak ada hasil) | ✅ Selesai — `fetch('https://api.audd.io/')` dari halaman diblokir CORS di WebView; kini lewat route backend baru `POST /api/recognize` (`src/recognize.rs`, dipakai `src/lib.rs` & `src/main.rs`) yang menyusun multipart dan meneruskan ke AudD. Frontend (`web-ui/lazy/recognition.js`) mengirim base64, menunggu dialog izin mikrofon Android (polling `requestMicPermission` maks 20 dtk), fallback langsung ke AudD bila backend tidak ada (pratinjau statis), dan pesan spesifik saat token demo habis. |
| 2 | Gestur swipe atas/bawah untuk buka-tutup semua panel/sheet | ✅ Selesai — `web-ui/core/swipe-sheets.js` (baru): swipe turun menutup `.pro-modal`, `#lyricsOverlay`, `#queueDrawer`, `#stageMoreDropdownMenu`, `#lyricsStageQueuePanel`, `#lyricsRelatedPanel` (drag mengikuti jari via properti `translate`, spring-back, animasi keluar, cegah klik hantu, guard scroll & swipe sampul horizontal); swipe naik di `#mobileBottomNav` membuka Now Playing. Handle visual di lirik (`#rtLyricsGrabHandle`), modal & antrean (`:before`). |
| 3 | Material You & Material 3 Expressive lebih terasa (animasi & efek nyata) | ✅ Selesai — `paletteAccentVars` (`core/app.js`) menambah variabel turunan (rgb sekunder/tersier, `--m3e-gradient`, glow, state layer); blok CSS baru `MATERIAL YOU + MATERIAL 3 EXPRESSIVE — LIVING LAYER` di akhir `web-ui/styles.css`: sapuan ganti lagu 3 nada, progress gradasi 3 warna + glow, tab aktif bottom nav mengikuti aksen, item antrean aktif bergradasi, ripple/state layer + tekan pegas, isi modal & item antrean masuk bergiliran, permukaan tonal + glow dock/modal, transisi warna saat tema berganti. Animasi dimatikan di `perf-lite`/`perf-potato`/`reduce-motion`; warna & sapuan cover tetap jalan di `perf-lite`. |
| 4 | Verifikasi headless CDP 9333 (390×844, pratinjau 8986) | ✅ Lolos — variabel `--accent-secondary-rgb`/`--accent-tertiary-rgb`/`--m3e-gradient` terisi; swipe turun menutup lirik, modal (manual lirik & Kenali Musik), antrean, menu ⋮ panggung; swipe naik lirik tidak menutup; swipe naik `#mobileBottomNav` membuka lirik; ripple `::after` & handle terbaca; `perf-lite`: animasi isi modal `none` sedangkan sapuan warna & warna tab aktif tetap aksen. |
| 5 | Uji di HP fisik via ADB | ⏳ HP `59I78HNV4LIBX8HA` belum terdeteksi ADB; panggilan AudD nyata dari APK belum diuji |

### Berkas yang diubah (bab 0.4.4.4.7)
- `src/recognize.rs` (baru) — klien AudD sisi server (multipart manual, batas 2 MB, timeout 25 dtk, token demo fallback, 3 unit test).
- `src/lib.rs`, `src/main.rs` — `pub mod recognize;` + route `/api/recognize`; `main.rs` juga meng-embed `core/swipe-sheets.js`.
- `web-ui/lazy/recognition.js` — kirim ke `/api/recognize`, tunggu izin mikrofon, fallback & pesan error spesifik.
- `web-ui/core/swipe-sheets.js` (baru) — gestur swipe panel/sheet.
- `web-ui/core/m3e-motion.js` (baru) — runtime M3E motion: indikator loading shape-morph (`.m3e-busy`), shape-morph saat ditekan, pop play/pause & nav, loader buffering di tombol putar, dot provider AI morph.
- `web-ui/styles.css` — blok `MATERIAL 3 EXPRESSIVE — MOTION & SHAPE SYSTEM` (token pegas, loader polygon, press shape-morph, wave & handle scrub bar, skeleton blob, tombol putar squircle saat playing).
- `web-ui/core/app.js` — `onLoading` menyalakan `html.rt-m3e-buffering`; `web-ui/index.html` memuat `core/m3e-motion.js`; `src/main.rs` meng-embed + route `core/m3e-motion.js`.
- `web-ui/core/app.js` — `paletteAccentVars` dengan variabel turunan Material You.
- `web-ui/styles.css` — blok `MATERIAL YOU + MATERIAL 3 EXPRESSIVE — LIVING LAYER` + gaya handle swipe.
- `web-ui/index.html` — `<script src="core/swipe-sheets.js" defer>` + label versi 0.4.4.4.7.
- `android-app/app/build.gradle.kts`, `android-app/app/src/main/java/com/aster/music/MainActivity.kt`, `web-ui/core/updater.js` — versi 0.4.4.4.7 / versionCode 21.
- Assets `android-app/app/src/main/assets/` & `assets/web/` disinkronkan (MD5 identik 3 lokasi).

### Catatan teknis
- `.pro-modal` memakai `transform: translate(-50%, -50%)`; drag swipe memakai properti CSS `translate` terpisah sehingga posisi tengah modal tidak rusak. Animasi keluar lirik/antrean menunggu animasi tutup bawaannya (`exitMs` 250/340 ms) sebelum membersihkan gaya inline agar tidak melompat.
- Klik yang dipicu kode saat menutup sheet (tombol tutup antrean, tombol lirik dock) memakai `withBypass` agar tidak ikut diblokir penekan klik-hantu setelah drag.
- Menggeser ke atas pada lirik tidak menutup overlay; guard scroll mencegah overlay tertutup saat stream lirik sedang di-scroll.

### Hasil build & rilis v0.4.4.4.7
- **Build ulang setelah addendum M3E motion (final):** `.so` tidak berubah (lib tidak meng-embed web-ui; `rt_build_so.cmd` 10:14 "Finished" 3 dtk, file identik). Assets `web-ui` disinkronkan ulang (MD5 identik 3 lokasi): styles.css `2CE6FFACE335666D997BBCD6D817AF7B` (931.578 B, kurung 5223/5223), index.html `7E30ADF5A11BD68FAED936E46B19AE85`, core/m3e-motion.js `B95FDD26AFB5CA73C1CAB50EE85FBFA2`, core/app.js `9B58C6CBB3F5F67CE9D53B64CC2808A2`, core/swipe-sheets.js `A72E178C5617269A740D8726DC5C47F5`, lazy/recognition.js `B91939A521CE3981A7EEDE48358A563E`.
- `cargo check --lib --bin rushtune --tests --offline` lolos (Finished 15.44s, warning saja) setelah edit `src/main.rs` (embed + route `core/m3e-motion.js`).
- Gradle `:app:assembleRelease :app:assembleReleaseUnsigned` (skrip `rt_build_apks.cmd`, log `gradle_release_4444.log`): `BUILD SUCCESSFUL in 27s` (86 actionable tasks: 7 executed, 79 up-to-date), `EXIT=0` — incremental karena build dasar 0.4.4.4.7 sudah ada.
- Verifikasi APK final (`verify_4447.ps1` + `chk447.py`, daftar `files` ditambah `core/m3e-motion.js`): keempat APK `versionCode='21' versionName='0.4.4.4.7'`, native-code sesuai ABI, apksigner `Verifies`, semua asset web di APK MD5 cocok dengan `web-ui` (assets/web & assets), `librushtify.so` cocok dengan jniLibs:
  - `rushtune-arm64-v8a-signed-release.apk` — 21.053.093 byte — MD5 `8C7662FB09F0E58330F56DD15252924B` — cert SHA-256 `f53192c4…dfda8` — `Verifies`
  - `rushtune-armeabi-v7a-signed-release.apk` — 16.898.661 byte — MD5 `A5A01B6E39D721FDEA645E42268313CA` — cert SHA-256 `f53192c4…dfda8` — `Verifies`
  - `rushtune-arm64-v8a-unsigned-releaseUnsigned.apk` — 21.885.951 byte — MD5 `E7FDF47D3750A9C7CD2F072D2F13A9CC` — cert SHA-256 `e9874de4…55010b2d` — `Verifies`
  - `rushtune-armeabi-v7a-unsigned-releaseUnsigned.apk` — 17.731.519 byte — MD5 `47B58DBC0567DCC1A9AE060935F01C90` — cert SHA-256 `e9874de4…55010b2d` — `Verifies`
- Uji headless M3E motion (Chrome CDP 9333, 390×844, `rt_m3e_test.js`, screenshot `rt_m3e_shot.png`): semua efek aktif (loader morph+spin, press pill→squircle, pop, wave scrub, handle widen, buffering loader tahan reset innerHTML, ai dot morph, nav soft pop); di `perf-lite`: press/wave mati, loader tetap morph+spin; tanpa error konsol.
- Hasil build pertama 0.4.4.4.7 (sebelum M3E motion, digantikan di atas): arm64 signed 21.041.379 B `F3881839FB889490B1201AD46FBCD00E`, armv7 signed 16.886.947 B `A733F7964764938CF52E12CB3A19F3C2`, arm64 unsigned 21.874.237 B `6295B995FCD77837C82501C2ADDD1F37`, armv7 unsigned 17.719.805 B `329F6D176450F9D5F5476399CD42F762`.

### Addendum: debugging UI/UX mobile & desktop + perbaikan lag Next (0.4.4.4.7)

- **4 bug UI/UX diperbaiki** (semua di `web-ui/`, disinkronkan ke `assets/` & `assets/web/`):
  1. Pencarian gagal (`web-ui/core/app.js` blok catch): meta tidak lagi macet di "Mencari...", pesan ramah + HTML di-escape (termasuk atribut `title`), tombol **Coba Lagi** memanggil ulang form pencarian.
  2. `web-ui/styles.css` (`@media (max-width:640px)`): `table.track-table td[colspan] { display: table-cell !important; width: auto !important; }` — baris status/kosong/error (`colspan="4"`) di tabel trek tidak lagi ikut tersembunyi karena kolom #1 disembunyikan.
  3. `web-ui/styles.css`: `#chordModeBar .chord-bar-center { justify-content: flex-start !important; }` — chip pertama "Not Angka" tidak lagi terpotong di kiri pada layar mobile.
  4. `web-ui/core/rombak-enhancements.js`: 3 kartu sub-panel Pengaturan (AI Peningkat Bitrate, AI Pisah Suara & Karaoke, UI Utama/cardPreferredStartUi) dipindah ke **setelah** `.m3-subpage-header` (`hdrX.after(card)`), bukan `prepend` di atas tombol kembali.
- **Verifikasi UI/UX** (Chrome headless, server statis 8986, tanpa error konsol): sel error pencarian tampil di mobile (tinggi baris 168 px, tombol "Coba Lagi" 102×43, meta berubah); urutan header→kartu 10/10 sub-panel Pengaturan benar (mobile & desktop); chip akor pertama utuh (`justify-content: flex-start`); `node --check` app.js & rombak-enhancements.js lolos; kurung CSS seimbang.
- **Perbaikan lag / load tidak instan saat tombol Next**:
  - `web-ui/player-core.js`: hapus panggilan `onQueueUpdate` ganda setelah `playTrack` di `next()` (fixedQueue, shuffle, urutan utama, repeat all, default) dan `prev()`; `getCachedAudioSrc()` jalan cepat — bila trek tidak ada di indeks cache dan perangkat online, langsung lewati buka Cache Storage + `cache.match` (saat offline tetap memeriksa cache sebagai cadangan); mode hybrid tidak lagi menunggu lookup cache sebelum memanggil bridge native.
  - `web-ui/core/app.js`: `renderStageQueue()` kini koalesensi per frame (`requestAnimationFrame`/16 ms) dan pekerjaan beratnya dipindah ke `renderStageQueueNow()`; penulisan hitungan smart-play (`rushtify_smart_play_counts`) ditunda 300 ms.
  - **Dampak terukur** (queue sintetis 30–40 lagu): panggilan sinkron `next()` turun dari 15–27 ms menjadi 5–7 ms; node yang ditambahkan ke `#stageQueueList` per klik turun dari 120–163 (3× rebuild) menjadi 30–42 (1× rebuild); judul dock, `queueIndex`, dan trek aktif benar dalam 160 ms di desktop 1440×900 & mobile 390×844. Mode hybrid tiruan: `hybridPlay` dipanggil ~6–8 ms setelah klik (run dingin pertama ~35 ms).
  - **Sesi paralel (native Next, ikut di working tree)**: `InnerTubeStreamResolver.kt` (circuit breaker InnerTube 10 menit setelah 3 attempt gagal → langsung ke engine lokal `/api/stream`, log alasan gagal per kandidat) dan `RushtifyMediaService.kt` (prefetch lagu berikutnya tanpa batas atas 8%, retry tiap 30 dtk, log durasi resolve).
- **Temuan sesi paralel lain di working tree**: blok CSS 15 "Sumber Lirik" (sheet bisa di-scroll di HP, MD5 `9DE56153F66782CBED8E4D52FA9FE73B`, 942.933 B) dan blok CSS 14 Rewind/Ringkasan (sesi lanjutan 4) — ikut di-commit dan dibangun.
- **Sync assets (MD5 identik 3 lokasi: `web-ui/`, `assets/`, `assets/web/`)**: `styles.css` `9DE56153F66782CBED8E4D52FA9FE73B` (942.933 B, termasuk blok 15 Sumber Lirik), `core/app.js` `49173A2BADBCDEAFACE4D8B419C9291A` (1.080.686 B), `core/rombak-enhancements.js` `7F6F1F813A31506F63CB5DA9ADBA3A50` (140.319 B), `player-core.js` `BA96FBAEFD3C5EC08E5EC1BDAC5B8A9A` (161.424 B).
- **Build & verifikasi addendum UI/UX + Next**: `rt_build_apks.cmd` (log `gradle_release_4444.log`) `BUILD SUCCESSFUL in 3m 34s` — 86 actionable tasks: 15 executed, 71 up-to-date — `EXIT=0` (termasuk kompilasi `InnerTubeStreamResolver.kt` & `RushtifyMediaService.kt` dari sesi paralel). `chk447.py`: keempat APK aset OK + `.so` cocok `jniLibs` (arm64 13.681.624 B, armv7 9.527.188 B). `verify_4447.ps1`: semua `versionCode='21' versionName='0.4.4.4.7'`, native-code sesuai ABI, apksigner `Verifies`.
  - `rushtune-arm64-v8a-signed-release.apk` — 21.059.429 B (11:32:55) — MD5 `940B33F70CE5058F729C710868266114` — cert `f53192c4…dfda8`
  - `rushtune-armeabi-v7a-signed-release.apk` — 16.904.997 B (11:32:55) — MD5 `600D694096F24FC22CB2952A4AE4EB90` — cert `f53192c4…dfda8`
  - `rushtune-arm64-v8a-unsigned-releaseUnsigned.apk` — 21.892.287 B (11:34:20) — MD5 `14E474AD18DD8BC63F9D9CB136ECA0ED` — cert `e9874de4…55010b2d`
  - `rushtune-armeabi-v7a-unsigned-releaseUnsigned.apk` — 17.737.855 B (11:34:20) — MD5 `A7676C90EE8F2F52D67EDC1C21B2C2C5` — cert `e9874de4…55010b2d`

- **Rilis GitHub `v0.4.4.4.7` tereksekusi 11:41–11:42 WIB**: `gh release upload v0.4.4.4.7 <4 APK> --clobber` (exit 0) → 4 aset APK diganti (ukuran & state `uploaded` diverifikasi via `gh release view`); `gh release edit ... --notes-file` (exit 0) → catatan rilis memuat bagian "Perbaikan UI/UX mobile & desktop (hasil debugging)" dan "Tombol Next lebih responsif"; `draft=False`, total 8 aset (4 desktop + 4 Android). URL: https://github.com/Ruselmi/rushtune/releases/tag/v0.4.4.4.7. Belum diuji di HP fisik/backend nyata.
