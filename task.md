# Master Task & Parity Roadmap: Rushtify = Metrolist (Full Feature, Android Auto & Hemat Daya)

Dokumen ini memetakan **seluruh fitur `MetrolistGroup/Metrolist`** terhadap kondisi **Rushtify** saat ini, mencakup:
1. Fitur yang **belum ada** di Rushtify.
2. Fitur yang **sudah ada tapi belum sama/parsial** dan harus disamakan perilakunya dengan Metrolist.
3. Teknik arsitektur agar aplikasi **ringan (low RAM/CPU)**, mendukung **Android Auto**, dan **hemat daya baterai**.

---

## 1. Matriks Paritas Lengkap: Metrolist vs Rushtify

| Kategori | Fitur di Metrolist | Status di Rushtify | Aksi Penyamakan |
| :--- | :--- | :--- | :--- |
| **Akun & Sync** | Login YouTube Music (OAuth/Cookie) + Sync 2-arah (Liked, Playlists, History) | Parsial (input cookie manual) | Tambah WebView OAuth login YTM + sync 2-arah otomatis ke SQLite |
| **Akun & Sync** | Impor Playlist dari 30+ klien & 6 layanan (Spotify, Apple, YT, M3U, CSV, JSON) | Parsial (`modalUniversalImport`) | Tambah parser M3U/PLS/CSV/XSPF, Apple Music link, SoundCloud, & JSON Metrolist |
| **Pemutaran** | Audio Offload (Hardware DSP Android) | Belum ada (masih `<audio>` WebView) | Tambah Media3 ExoPlayer native dengan `AudioOffloadPreferences` |
| **Pemutaran** | Skip Silence (lewati bagian hening) | Belum ada | Tambah audio silence detector / ExoPlayer `setSkipSilenceEnabled(true)` |
| **Pemutaran** | Persistent Queue (antrean & posisi tersimpan saat app ditutup) | Parsial | Simpan `queue`, `queueIndex`, & `currentTime` ke SQLite/localStorage (debounced) |
| **Pemutaran** | Gapless Playback & Crossfade | Sudah ada | Samakan kurva equal-power crossfade & zero-gap buffer pre-append |
| **Pemutaran** | Playback Speed & Pitch Control | Sudah ada (`1.0x` + Karaoke transpose) | Pastikan pitch-preserving time-stretch & sinkron ke MediaSession |
| **Pemutaran** | Volume Normalization (ReplayGain / EBU R128) | Sudah ada (Web Audio DSP) | Tambah fallback ReplayGain metadata agar hemat CPU saat offload aktif |
| **Pemutaran** | Video Playback (toggle Audio <-> Video di Now Playing) | Parsial (`btnDockVideo`) | Satukan player video di kartu cover Now Playing (tanpa modal terpisah) |
| **Lirik & Visual** | Synced Lyrics (Musixmatch, NetEase, Kugou, LRCLIB) + Romanization + Translation | Sudah ada (AMLL) | Tambah toggle per-provider, alignment kiri/tengah, & Share Lyric Card PNG |
| **Lirik & Visual** | Canvas Visualizer (Apple Music, Spotify, YouTube Music) | Parsial (toggle Spotify Canvas) | Tambah resolver Canvas dari Apple Music & YouTube Music looping motion |
| **Discovery** | Pengenal Lagu (Shazam / Audio Fingerprint) | Belum ada | Tambah tombol Mic Recognition di Search untuk identifikasi lagu sekitar |
| **Filter Konten** | Filter Konten (Hide AI-generated, Explicit-only, SFW-only) | Belum ada | Tambah filter di Search, Home, & Auto-Radio berdasarkan metadata/tag |
| **Sosial & RPC** | Listen Together (Room Party real-time) | Sudah ada (`Room Party`) | Samakan sync drift correction (`< 50ms`) & host-guest chat/reactions |
| **Sosial & RPC** | Scrobbling (Last.fm & ListenBrainz) | Belum ada | Tambah API client Last.fm (MD5 sig) & ListenBrainz token scrobbler |
| **Sosial & RPC** | Discord Rich Presence (RPC) | Belum ada | Tambah Discord IPC/Gateway status ("Listening to ... on Rushtify") |
| **Casting** | Google Cast, F-Cast, SONOS, & DLNA/UPnP | Parsial (Google Cast only) | Tambah discovery DLNA/UPnP, SONOS SOAP, & F-Cast di Android & Rust |
| **Tampilan** | Pure Black AMOLED, Material You Dynamic, Custom Font, Custom App Icon | Parsial (ada toggle AMOLED) | Pastikan AMOLED memakai `#000000` di semua pane/dock/modal + DynamicColors Android 12+ |
| **Tampilan** | Gesture Mobile (Swipe-to-Queue, Swipe-to-Like, Drag Reorder) | Belum ada | Tambah touch swipe gesture pada baris lagu & drag handle antrean |
| **Otomotif & TV** | Android Auto + Android TV Leanback | TV ada, Android Auto belum | Tambah `MediaBrowserServiceCompat` + `automotive_app_desc.xml` |
| **Widget & Offline** | Home-Screen Widgets + Cache-First Offline + Backup/Restore penuh | Sudah ada (7 widget + Cache-First) | Tambah eksport/impor full SQLite `.db` / `.json` termasuk history & play counts |

---

## 2. Daftar Tugas Fitur yang Belum Ada & Penyamakan Perilaku

### A. Pemutaran, Audio & Konten (Parity Metrolist)
- [ ] **Media3 ExoPlayer Native Engine (Android):** Pindahkan playback audio utama di Android dari HTML5 `<audio>` ke **AndroidX Media3 ExoPlayer** agar mendukung **Hardware Audio Offload**, **Skip Silence**, dan konsumsi baterai minimal.
- [ ] **Skip Silence:** Tambahkan toggle **Lewati Bagian Hening** di Pengaturan Pemutar (`exoPlayer.setSkipSilenceEnabled(true)` di Android, dan Web Audio RMS threshold detector di Desktop/Web).
- [ ] **Persistent Queue & Resume State:** Simpan antrean aktif (`queue`, `queueIndex`, `positionMs`) ke SQLite saat lagu berganti, jeda, atau app ditutup, lalu pulihkan otomatis saat dibuka kembali.
- [ ] **Video Playback Inline:** Tambahkan switch **Audio / Video** langsung di area cover Now Playing (Mobile & Desktop) dengan sinkronisasi timestamp tanpa jeda.
- [ ] **Content Filter (AI / Explicit / SFW):** Tambahkan 3 toggle filter konten di Pengaturan Konten untuk menyembunyikan lagu AI-generated, menyaring konten Explicit (`[E]`), atau mode ramah keluarga (SFW-only).
- [ ] **Podcast & Audiobook Position Memory:** Simpan timestamp terakhir secara otomatis untuk track berdurasi `> 15 menit`.

### B. Integrasi Eksternal (Scrobble, Discord, Cast, Shazam)
- [ ] **Last.fm & ListenBrainz Scrobbler:**
  - Tambah form token/login di Pengaturan Integrasi.
  - Kirim `updateNowPlaying` saat lagu mulai, dan `scrobble` saat melewati 50% durasi atau 4 menit.
- [ ] **Discord Rich Presence (RPC):**
  - Desktop (`src/`): hubungkan ke Discord Local IPC (`\\.\pipe\discord-ipc-0`) dari Rust untuk menampilkan judul, artis, album art, dan sisa waktu lagu.
  - Android: opsi koneksi Discord Gateway token / companion RPC.
- [ ] **Pengenal Lagu (Shazam-style Recognition):**
  - Tambah tombol **Kenali Lagu** di halaman Cari untuk merekam sampel mikrofon 5-8 detik dan mencocokkan judul + artis langsung ke pencarian Rushtify.
- [ ] **Multi-Protocol Casting (DLNA / SONOS / F-Cast):**
  - Tambah SSDP/UPnP discovery di backend Rust (`src/`) dan Android untuk mengirim `/api/proxy-audio` ke speaker DLNA, SONOS, dan F-Cast.
- [ ] **YouTube Music 2-Way Account Sync:**
  - Tambah login WebView OAuth YouTube Music yang mengambil `SAPISID` / `Cookie` secara aman, lalu sinkronkan Like/Unlike dan tambah/hapus lagu playlist ke akun YouTube Music.

### C. Lirik, Canvas & Personalisasi Tampilan
- [ ] **Multi-Source Motion Canvas:** Gabungkan sumber motion cover dari **YouTube Music**, **Spotify**, dan **Apple Music** di belakang cover Now Playing (dengan opsi matikan otomatis saat hemat daya).
- [ ] **Share Lyric Card:** Tombol di halaman Lirik untuk memilih 1-4 bait lirik lalu mengekspornya menjadi gambar PNG siap bagikan (mirip Metrolist/Spotify).
- [ ] **Pure Black AMOLED True-Dark Pass:** Audit seluruh CSS `.sidebar`, `.main-stage`, `.player-dock`, `.pro-modal`, dan `.mobile-bottom-nav` agar saat **Mode AMOLED** aktif semua surface menjadi `#000000` dengan border tipis `#1F1F1F`.
- [ ] **Material You Dynamic Color (Android 12+):** Ambil warna `system_accent1_500` dari `MainActivity.kt` dan suntikkan ke CSS `--accent-emerald` saat mode *Dynamic System* dipilih.
- [ ] **Mobile Swipe & Drag Gestures:** Tambah swipe-right (*Putar Berikutnya*), swipe-left (*Tambah ke Favorit*), dan drag-to-reorder di antrean mobile.

---

## 3. Teknik Agar Aplikasi Ringan (Low RAM & CPU)

- [ ] **Virtual Scrolling Daftar Lagu (`web-ui`):** Ganti render penuh `innerHTML` ratusan baris `<tr>` dengan virtual list (hanya render ~25 item di viewport + buffer 5 item), menjaga jumlah DOM node di bawah 500.
- [ ] **LRU Cache untuk `blobUrlCache` (`player-core.js`):** Batasi maksimal 8-10 ObjectURL aktif di memori; panggil `URL.revokeObjectURL(oldUrl)` saat item terdorong keluar agar RAM WebView tidak bocor.
- [ ] **Thumbnail Downscaling & Lazy Loading:** Paksa `loading="lazy"` + `decoding="async"` pada semua `<img>` list, dan gunakan resolusi kecil (`120px`) untuk tabel/antrean serta `544px` hanya untuk Now Playing.
- [ ] **Adaptive Low-End Mode:** Saat *Mode Hemat (HP Lambat)* aktif, nonaktifkan `backdrop-filter: blur()`, `app-aura` radial blur, dan Canvas fluid background.
- [ ] **R8 / ProGuard & ABI Split (`android-app/app/build.gradle.kts`):**
  - Aktifkan `isMinifyEnabled = true` dan `isShrinkResources = true` pada build release.
  - Tambah `splits { abi { enable true; reset(); include("arm64-v8a", "armeabi-v7a", "x86_64") } }` untuk memangkas ukuran APK ~45%.
- [ ] **Rust Backend Memory Cap (`src/`):**
  - Gunakan buffer streaming tetap `64 KB` di `/api/proxy-audio`.
  - Terapkan `PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA cache_size = -4000;` di `src/db.rs` agar SQLite cepat dengan batas cache 4 MB.

---

## 4. Teknik Android Auto Native

- [ ] **Deklarasi Manifest & Resource:**
  - Buat `res/xml/automotive_app_desc.xml` berisi `<automotiveApp><uses name="media" /></automotiveApp>`.
  - Tambahkan `<meta-data android:name="com.google.android.gms.car.application" android:resource="@xml/automotive_app_desc" />` dan `<service android:name=".RushtifyMediaService" android:exported="true">` dengan intent-filter `android.media.browse.MediaBrowserService`.
- [ ] **Implementasi `RushtifyMediaService` (`MediaBrowserServiceCompat`):**
  - `onGetRoot()`: Validasi package caller Android Auto (`com.google.android.projection.gearhead`) dan kembalikan root ID `RUSHTIFY_ROOT`.
  - `onLoadChildren()`: Sajikan hierarki dangkal (maks 2-3 level sesuai aturan keselamatan berkendara):
    - `Beranda` (Pilihan Cepat / Sering Diputar)
    - `Favorit` (`/api/db/favorites`)
    - `Unduhan` (`/api/downloads`)
    - `Playlist` (`/api/db/playlists`)
    - `Auto-Radio` (`/api/radio`)
  - Ambil data langsung via HTTP lokal ke `127.0.0.1:7180` atau SQLite sehingga Android Auto tetap bekerja walau WebView belum dibuka.
- [ ] **Kontrol Suara & `MediaSessionCompat`:**
  - Implementasikan `onPlayFromMediaId`, `onPlayFromSearch` (Google Assistant voice search), `onSkipToNext`, `onSkipToPrevious`, `onSeekTo`, dan `onCustomAction` (Like / Shuffle / Repeat).

---

## 5. Teknik Hemat Daya (Battery Optimization)

- [ ] **Hardware Audio Offload (DSP):**
  - Aktifkan `AudioOffloadMode = AUDIO_OFFLOAD_MODE_ENABLED` pada Media3 ExoPlayer saat pemutaran standar agar SoC utama masuk deep sleep ketika layar mati.
  - Nonaktifkan offload secara dinamis hanya jika user menyalakan **Skip Silence** atau **5-Band EQ / Vocal Cancel**.
- [ ] **Hentikan Render Loop saat Background / Layar Mati:**
  - Dengarkan `document.visibilitychange` (`document.hidden`) di `web-ui` dan `onStop()` di `MainActivity.kt` untuk menghentikan `requestAnimationFrame`, animasi aura, visualiser spektrum, dan ticker UI progress bar hingga layar menyala kembali.
- [ ] **Debounced State & DB Persistence:**
  - Jangan menulis posisi detik atau statistik ke SQLite/localStorage tiap detik. Tulis hanya saat `pause`, `ended`, ganti lagu, atau interval `30 detik` sekali (menghindari wake-up disk terus-menerus seperti issue lama Metrolist).
- [ ] **Throttled Widget & Notification Updates:**
  - Kirim broadcast `APPWIDGET_UPDATE` ke 7 widget hanya saat `trackId` atau `isPlaying` berubah (jangan update widget setiap detik).
- [ ] **Smart WakeLock Management:**
  - Lepaskan `PARTIAL_WAKE_LOCK` seketika pada `pause`, `stop`, atau `error`, dan gunakan timeout pengaman.
- [ ] **Network & Battery-Aware Pre-Caching:**
  - Cek `navigator.getBattery()` dan `navigator.connection`: jika baterai `< 20%` atau sedang memakai koneksi seluler (*cellular*), batasi preload hanya 1 lagu berikutnya atau tunda hingga terhubung Wi-Fi.

---

## 6. Urutan Eksekusi Bertahap

1. **Fase 1 — Ringan & Hemat Daya Instan (WebView + Gradle):**
   - Pause animasi & `requestAnimationFrame` saat `document.hidden`.
   - Tambah LRU limit + `URL.revokeObjectURL()` di `blobUrlCache`.
   - Virtual scrolling untuk tabel lagu & lazy-load thumbnail.
   - Mode **Pure Black AMOLED** penuh & aktifkan **R8 (`isMinifyEnabled`)** di `build.gradle.kts`.
2. **Fase 2 — Native Android Audio & Android Auto:**
   - Tambah `RushtifyMediaService` (`MediaBrowserServiceCompat` + `automotive_app_desc.xml`).
   - Integrasikan **Media3 ExoPlayer** dengan **Audio Offload**, **Skip Silence**, dan **Persistent Queue**.
3. **Fase 3 — Ekosistem & Paritas Fitur Penuh Metrolist:**
   - **Last.fm / ListenBrainz Scrobbling**, **Discord RPC**, **YouTube Music 2-Way Sync**, **Content Filters**, **Shazam Recognition**, **Multi-Protocol Cast (DLNA/SONOS)**, dan **Share Lyric Card**.
