# DESIGN SYSTEM & ARCHITECTURE: RUSHTIFY WEB-UI

> **Document Version:** 2.0.0 (diselaraskan dengan kode aktual)
> **Runtime:** Rust `tokio` HTTP server + Web UI (HTML/CSS/JS) di `web-ui/`
> **Design Language:** Material 3 Expressive, dark-first, emerald accent dengan palet dinamis dari cover lagu
> **Platform:** Windows desktop (Chrome/Edge app window), browser, dan Android WebView (`src/lib.rs`)
> **Port default:** `7180`

---

## 1. Ringkasan & Visi

Rushtify adalah aplikasi musik dengan **backend Rust murni** dan **antarmuka web** yang di-serve langsung oleh binary yang sama. Tidak ada framework frontend, tidak ada bundler, dan tidak ada dependency runtime tambahan: `index.html`, `styles.css`, dan file JS modul dimuat apa adanya.

Dokumen versi 1.0.0 sebelumnya mendeskripsikan target migrasi ke Slint native. Migrasi itu **tidak dijalankan**. Arsitektur yang benar-benar berjalan hari ini adalah web-ui, dan seluruh spesifikasi di bawah ini mengikuti kode tersebut.

Prinsip desain:

1. **Konten dulu.** Cover, judul, dan lirik adalah bintang; chrome UI dibuat setipis mungkin.
2. **Warna mengikuti musik.** Palet aksen, aura latar, dan glow dock diturunkan dari cover lagu aktif.
3. **Tenang saat dipakai.** Transisi halus, tanpa animasi yang mengganggu, dan menghormati `prefers-reduced-motion`.
4. **Jujur soal data.** Chord yang belum terverifikasi ditandai "belum tersedia"; laporan tahunan hanya memakai jejak putar nyata.

---

## 2. Arsitektur Aktual

```text
+--------------------------------------------------------------+
|  Browser / WebView (web-ui/)                                 |
|                                                              |
|  index.html      struktur view, dock, modal, drawer          |
|  styles.css      design tokens M3 + seluruh komponen         |
|  player-core.js  queue, audio, history, media session        |
|  amll-lyrics.js  render lirik sinkron per kata               |
|  chords-engine.js teori akor + diagram gitar/ukulele/piano   |
|  instrument-studio.js  synth piano/gitar/ukulele/bass/drum   |
|  fluid-background.js   kanvas latar reaktif                  |
+-----------------------------+--------------------------------+
                              | fetch /api/*
+-----------------------------v--------------------------------+
|  Rust HTTP server (src/main.rs, src/lib.rs)                  |
|                                                              |
|  Routing manual di atas tokio TcpListener (tanpa framework)  |
|  Static assets: disk `web-ui/` lalu fallback `include_str!`  |
|  SQLite (rusqlite bundled): favorites, playlists, history     |
|  InnerTube search + stream resolver + /api/proxy-audio       |
|  Lyrics multi-provider + /api/lyrics/custom                  |
|  /api/chords  (data terverifikasi, bukan generator)          |
|  /api/ai/*    (registry provider keyless + failover)         |
+--------------------------------------------------------------+
```

Catatan penting:

- **Aset frontend dibaca dari disk lebih dulu**, lalu jatuh ke salinan yang di-embed lewat `include_str!`. Artinya mengubah `web-ui/` langsung terlihat saat runtime, tetapi build rilis tetap membawa salinan embedded sebagai fallback.
- **Routing bukan framework.** Setiap endpoint adalah cabang `match` pada path+method di `handle_client`.
- **Database dipilih saat start** oleh `resolve_db_path()`: kandidat dari folder kerja dan folder binary, dipilih file `rushtify.db` paling sehat. Path yang dipakai selalu dicetak di log (`SQLite DB path: ...`).

---

## 3. Design Tokens

Token didefinisikan sebagai CSS custom property di `:root` (`styles.css`) dan sebagian ditimpa runtime oleh theme engine.

### 3.1 Permukaan & Elevasi

| Token | Nilai | Pemakaian |
| :--- | :--- | :--- |
| `--md-sys-color-background` | `#090c10` | Latar root |
| `--md-sys-color-surface` | `#0e1217` | Sidebar, panel |
| `--md-sys-color-surface-dim` | `#070a0d` | Area tenggelam |
| `--md-sys-color-surface-container-lowest` | `#050709` | Celah tergelap |
| `--md-sys-color-surface-container-low` | `#12171e` | Kartu media |
| `--md-sys-color-surface-container` | `#171d26` | Kartu hover |
| `--md-sys-color-surface-container-high` | `#1c2430` | Popover |
| `--md-sys-color-surface-container-highest` | `#232d3b` | Lapisan tertinggi |
| `--md-sys-color-outline` | `rgba(255,255,255,0.12)` | Garis jelas |
| `--md-sys-color-outline-variant` | `rgba(255,255,255,0.06)` | Garis halus |

### 3.2 Teks

| Token | Nilai | Pemakaian |
| :--- | :--- | :--- |
| `--md-sys-color-on-surface` | `#e3e2e6` | Teks utama |
| `--md-sys-color-on-surface-variant` | `#c4c6d0` | Teks sekunder |
| `--md-sys-color-error` | `#f2b8b5` | Pesan gagal |

### 3.3 Aksen Preset

Preset dipilih di Pengaturan dan disimpan di `localStorage` (`rushtify_ui_theme`). Setiap preset menyuplai satu set token M3 lengkap.

| Preset | Primary | On-primary | Container | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `emerald` (default) | `#1ed760` | `#00381e` | `#00522c` | Identitas Rushtify |
| `cyan` | `#22d3ee` | `#00272e` | `#155e6e` | Dingin, tajam |
| `violet` | `#a78bfa` | `#2e1065` | `#4c1d95` | Nuansa karaoke |
| `rose` | `#fb7185` | `#4c0519` | `#881337` | Hangat, emosional |
| `amber` | `#fbbf24` | `#451a03` | `#92400e` | Retro, hangat |

### 3.4 Token Turunan Runtime

`applyUiTheme()` menulis token ini setiap kali preset atau palet dinamis berubah:

| Token | Isi |
| :--- | :--- |
| `--accent` / `--accent-color` | Warna aksen aktif (hex) |
| `--accent-rgb` | Komponen RGB untuk `rgba()` |
| `--accent-soft` | `rgba(..., 0.16)` untuk chip dan hover |
| `--accent-glow` | `rgba(..., 0.42)` untuk aura dan shadow |
| `--accent-contrast` | Warna teks di atas aksen |
| `--aura-opacity` | `0.16 + intensitas*0.6` (rentang 0.16–0.76) |
| `--aura-scale` | `0.86 + intensitas*0.3` |

Intensitas aura diatur pengguna (0–100, default 60). `html.auto-accent-on` menyalakan lapisan `body::before` yang memakai `--accent-glow` dan `--md-sys-color-tertiary-container`.

---

## 4. Tipografi

Font stack: `-apple-system, BlinkMacSystemFont, "Google Sans", "Segoe UI", Roboto, Helvetica, Arial, sans-serif`.

| Peran | Ukuran | Berat | Catatan |
| :--- | :--- | :--- | :--- |
| Hero judul | 32px+ | 800 | Banner playlist/artis |
| Judul seksi | 20px | 700 | "Pilihan Cepat", "Sering Diputar" |
| Judul kartu | 14px | 600 | Nama lagu di kartu/tabel |
| Body | 13px | 400 | Artis, metadata |
| Label | 12px | 600 | Chip filter, tombol |
| Mikro | 11px | 500 | Timestamp `0:45 / 3:20` |
| Lirik panggung | `--lyric-font-size` (32px), `--lyric-font-weight` (700) | — | Dapat diubah pengguna |

### 4.1 Gaya Tampilan (paritas Metrolist)

Preferensi tampilan disimpan di `localStorage["rushtify_ui_theme"]` dan diterapkan sebagai atribut pada `<html>`, sehingga CSS dapat mengganti gaya tanpa memuat ulang halaman.

| Atribut | Nilai | Efek |
| :--- | :--- | :--- |
| `data-player-style` | `classic` \| `modern` \| `expressive` | Tinggi dock, radius, ukuran sampul, dan tombol putar |
| `data-cover-style` | `soft` \| `square` \| `circle` \| `scallop` | Sudut sampul dock; `scallop` memakai `mask` radial |
| `data-player-bg` | `solid` \| `gradient` \| `blur` | Latar dock: padat, gradien aksen cover, atau kaca buram |
| `data-ui-font` | `default` \| `geometric` \| `humanist` \| `grotesk` \| `mono` | Mengganti `--md-sys-font-family` |
| `html.dock-miniplayer` | kelas boolean | Mengubah dock menjadi pil ringkas; klik area non-tombol membuka dock penuh |

Motion memakai token `--m3-ease-spring`, `--m3-ease-emphasized`, dan durasi `--m3-motion-*`. Semua animasi baru wajib dimatikan oleh `html.reduce-motion` dan `prefers-reduced-motion`.

Halaman `#view-statistics` menghitung metrik dari `/api/db/history?limit=2000` (field `played_at`, `track_id`, `artist`). Tidak ada deret data contoh: bila riwayat kosong, halaman menampilkan status kosong.

### 4.2 Asisten AI di Tampilan Lirik

Lirik AI tidak berada di halaman terpisah. Alurnya:

1. Buka overlay lirik lewat `#btnDockLyrics` (ikon lirik di dock) atau tombol `K`.
2. Di `.lyrics-toolbar` tekan `#btnOpenAiFromLyrics` ("Tanya AI", kelas `highlight`).
3. Drawer `#drawerMusicAi` terbuka: `#selectAiModel` (auto + model per provider), `#aiProviderStatus` (11 pill provider; keyless ONLINE, butuh-key OFFLINE), `#aiSongContextCard` dengan badge `#aiContextChordBadge`/`#aiContextLyricsBadge`, empat `.ai-prompt-chip`, `#aiChatFeed`, dan form `#aiChatForm` (`#inputAiMessage`).
4. `#btnLyricsKaraoke` / `#btnDockKaraoke` membuka panel karaoke (pisah vokal + transpose), bukan chat.

Di ponsel drawer memakai latar pekat `#0f172a` agar teks lirik di belakangnya tidak menembus.

### 4.3 Aturan Tata Letak yang Dikunci

Ditemukan lewat `scripts/ui_audit.mjs` (audit `clipX`/`clipY`/viewport untuk 16 view) dan `scripts/ui_probe.mjs`:

- `.sidebar` desktop memakai `overflow-y: auto`, bukan `hidden`, dan anak-anaknya `flex-shrink: 0`; tanpa ini bagian bawah sidebar terpotong dan tak bisa digulir.
- `.stage`/`.views-viewport`/`.view-section` di `max-width: 768px` memakai lebar 100% (bukan `100vw`) agar sisi kanan tidak terpotong.
- Tabel `.track-table` pada `<= 640px` memakai `table-layout: fixed`; kolom "#" dan kolom meta disembunyikan, kolom aksi 150px. Jangan mengubah `tbody` menjadi `display: table` — setiap tabel akan menghitung lebar sendiri dan meluber.
- Dock ponsel menempel ke nav bawah (`bottom: calc(60px + safe-area)`) supaya tidak ada celah 6px yang memperlihatkan potongan baris.
- `.home-section-header` menjadi kolom di `<= 900px` dan anaknya `flex: 0 0 auto` (bukan `flex-basis: 240px`, yang di mode kolom menjadi tinggi 240px).
- Grid `1fr` pada kartu Pengaturan/Widget diganti `minmax(0, 1fr)`; tombol kartu widget memakai `flex: 1 1 100%`.
- Animasi masuk `.pro-modal` wajib memakai `@keyframes expressive-pop-modal` yang menyertakan `translate(-50%, -50%)`. Keyframes lama `expressive-pop` hanya menulis `scale()`, sehingga selama animasi modal melompat ke titik (50%, 50%) layar dan terpotong tepi jendela.
- `.rewind-shell` memakai `height: auto` (bukan 820px tetap) agar tinggi modal mengikuti tab aktif; `max-height` tetap membatasi di layar pendek. Petunjuk "Geser bagian…" hanya tampil saat kelas `.is-scrollable` aktif di `.rewind-scenes`.
- Di ponsel, `.rewind-modal` dikecualikan dari `max-height: 88vh` milik `.pro-modal`, karena header + hero + dua baris footer membuat tombol "Selesai" terpotong.
- `.card-artist .artist-link` dibuat `display: block` + elipsis supaya nama artis panjang tidak berhenti mendadak di tepi kartu. Aturan yang sama berlaku untuk `.track-artist-muted .artist-link` (dulu terpotong tanpa elipsis di tabel lagu).
- `.rewind-shell` dianimasikan tingginya lewat FLIP manual: ukur tinggi lama, set inline `height`, paksa reflow (`void offsetHeight`), lalu set tinggi baru di frame yang sama. Jangan memakai `requestAnimationFrame` untuk langkah terakhir — di Chrome headless/tab latar rAF tertunda dan transisi terlihat melompat. Kelas `.rewind-shell.is-flipping` (420ms) dilepas setelah 460ms.
- Jangan menganimasikan `height` pada bar grafik bulan; pakai `transform: scaleY()` dengan `transform-origin: bottom` agar tetap di compositor.

---

## 5. Hierarki Komponen

```text
body
├── aside.sidebar#appSidebar              (250px, desktop)
│   ├── brand + status pill
│   ├── nav-item[data-view]               home/search/charts/radio/
│   │                                     downloads/favorites/history/settings
│   └── daftar playlist pengguna
├── main.stage
│   ├── header.top-toolbar                (58px, sticky, blur)
│   ├── section.view-section              satu aktif per waktu
│   │   ├── #view-home      kartu hero, chip mood, quick picks
│   │   ├── #view-search    input + hasil
│   │   ├── #view-charts    tangga lagu
│   │   ├── #view-radio     stasiun
│   │   ├── #view-downloads unduhan lokal
│   │   ├── #view-favorites
│   │   ├── #view-history
│   │   ├── #view-playlist
│   │   ├── #view-artist
│   │   ├── #view-album
│   │   └── #view-settings  tema, aura, audio, cache, AI
│   └── footer.player-dock                (72px, fixed, radius 24)
│       ├── .dock-left-meta               cover, judul, like, unduh, playlist, antrean
│       ├── .dock-center-controls         shuffle, prev, play, next, speed, repeat, scrubber
│       └── .dock-right-actions           karaoke, queue, lyrics, video, DSP, mute, volume, more
├── #lyricsOverlay                        lirik AMLL + panel antrean panggung
├── #queueDrawer                          antrean
├── #trackContextMenu                     menu konteks lagu (lihat §12)
├── #dockMoreMenu                         menu "titik tiga" dock
├── #rewindModal                          laporan tahunan (4 scene)
└── nav#mobileBottomNav                   (60px, <= 768px)
```

### 5.1 Dock

- `position: fixed; bottom: 12px; left: 262px; right: 14px; height: 72px;`
- Latar `rgba(27, 28, 36, 0.94)` + `backdrop-filter: blur(20px)`.
- Radius 24px (pill island), border `--md-sys-color-outline-variant`.
- Saat lagu berganti, `.player-dock.track-change` dan `.dock-track-meta.track-change` menjalankan `trackPulse` 0.55s.

### 5.2 Menu "titik tiga" (`#dockMoreMenu`)

Berisi aksi sekunder termasuk **Lihat MV** (`#menuItemWatchMv`). Handler-nya membuka overlay lirik lalu beralih ke mode video, bukan sekadar toast. Menu konteks lagu juga punya item **Lihat MV** dengan handler yang sama.

---

## 6. Tema Dinamis per Lagu

Alur warna:

```text
lagu aktif
  -> ambil thumbnail (https://i.ytimg.com/... )
  -> /api/proxy-image (allowlist host, maks 6 MB, hanya image/*)
  -> ekstrak palet (canvas, cache per URL)
  -> uiThemeState.dynamicPalette = { primary, onPrimary, ... }
  -> applyUiTheme()
       - tulis token --md-sys-color-* dan --accent-*
       - set data-accent="dynamic"
       - tambah .auto-accent-on dan .theme-smoothing (900 ms)
```

Aturan:

- **Hanya jika** `autoAccent` aktif **dan** palet tersedia. Jika tidak, preset pengguna yang dipakai.
- Transisi 0.85–1.1s dengan easing `cubic-bezier(0.16, 1, 0.3, 1)` agar pergantian tidak berkedip.
- `prefers-reduced-motion: reduce` mematikan animasi aura dan `trackPulse` (durasi transisi tetap).
- Aura memakai dua radial gradient: satu dari `--accent-glow`, satu dari `--md-sys-color-tertiary-container`, dengan `blur(46px)` dan animasi drift 18s.
- **Sapuan antar-lagu:** setelah palet baru siap, `playTrackPaletteWash()` membuat `#trackPaletteWash` (full-screen, `pointer-events:none`, `mix-blend-mode:screen`) dan menambahkan `body.track-shift`. Animasi 1,6 dtk memudar masuk-keluar, sementara kartu, dock, dan cover berdenyut mengikuti `--accent-rgb` baru. Jika `prefers-reduced-motion`, keduanya tidak dijalankan sama sekali.
- Sapuan hanya dipicu oleh **pergantian lagu** dan palet yang benar-benar diekstrak dari cover; tidak ada warna acak atau animasi template.

---

## 7. Lirik Sinkron (AMLL)

### 7.1 Struktur

- Setiap baris = `.lyric-item`, state `past`, `active`, `upcoming`.
- Setiap kata = `.word-span`, dengan `.word-singing` saat sedang dinyanyikan.
- Baris aktif diberi skala dan glow; baris lain diredupkan.

### 7.2 Aturan warna (perbaikan bug)

Bug lama: kata yang sudah selesai dinyanyikan kehilangan warna karena `background-clip: text` tanpa gradient, sehingga tampak hitam. Aturan sekarang:

| State | Warna |
| :--- | :--- |
| Kata sedang dinyanyikan (`.word-singing`) | `rgba(255,255,255,0.93)` + glow aksen |
| Kata selesai (`.word-sung`) | `rgba(255,255,255,0.84)` (varian Apple `0.88`), `-webkit-text-fill-color: currentColor` |
| Kata lain (`.word-span:not(.word-singing)`) | `rgba(255,255,255,0.76)`, `-webkit-text-fill-color: currentColor` |
| Kata akan datang (`.word-upcoming`) | `rgba(255,255,255,0.78)` |
| Baris `.lyric-item.past` | `opacity 0.76`, teks `rgba(255,255,255,0.8)`, tanpa text-shadow |
| Baris `.lyric-item.upcoming` | `opacity 0.72` |

Prinsipnya: **redup, bukan hilang.** Tidak ada state yang membuat teks menjadi hitam di atas latar gelap.

### 7.3 Perilaku

- Auto-scroll menjaga baris aktif di tengah; scroll manual menunda auto-scroll sebentar.
- Saat audio dijeda, `update()` tidak menimpa warna kata yang sudah dilukis.
- Mode video (`switchLyricsToVideoMode`) menyisipkan pemutar YouTube pada overlay lirik yang sama.
- Sumber lirik dapat dikoreksi manual dan disimpan ke SQLite (`/api/lyrics/custom`).

---

## 8. Mesin Akor (`chords-engine.js`)

### 8.1 Sumber data

| Sumber | Perilaku |
| :--- | :--- |
| `CHORD_DATABASE` (terverifikasi) | Voicing gitar, ukulele, piano, bass lengkap |
| `/api/chords` (`src/chords.rs`) | Lagu terverifikasi: progresi, lirik berakor, intro tab, tuning, `source: "verified"` |
| Tidak ditemukan | `needs_source: true`, UI menampilkan header "Chord belum tersedia" |

Tidak ada generator progresi karangan. Ini keputusan produk: lebih baik kosong dan jujur daripada enak dilihat tapi salah.

### 8.2 Teori akor

`getChordTones(symbol)` mengurai simbol menjadi pitch class + interval:

- Kualitas: `maj`, `m`, `7`, `maj7`, `m7`, `m7b5`, `dim`, `aug`, `sus2`, `sus4`, `add9`, `6`, `9`.
- Bass slash (`D/F#`) menambahkan nada bass tanpa mengubah kualitas.
- Enharmonik dinormalisasi agar `A#m7` dan `Bbm7` menghasilkan nada yang sama.

### 8.3 Fallback voicing

- **Gitar:** bentuk barre E-shape, digeser sesuai root; senar yang tidak dibunyikan ditandai `-1`.
- **Ukulele:** voicing GCEA nyata, bukan tabel asal.
- **Piano:** digambar dari pitch class; root ditandai berbeda.
- **Bass:** menampilkan root dan fifth dari akor aktual.

`getChordVoicing()` diekspor dan dipakai ulang oleh `instrument-studio.js` supaya diagram, fretboard, dan bunyi tidak pernah berbeda pendapat.

### 8.4 Instrumen

`InstrumentStudio` mendukung `piano`, `guitar`, `ukulele`, `bass`, `drum`. `buildChordNotes()` membangun nada dari mesin akor yang sama; `playChord()` memutar voicing aktual, bukan tabel `CHORD_NOTES` lama.

### 8.5 Alur UI akor

- **Bar akor mengambang** (`#chordModeBar`) berada di bawah tombol atas. `.lyrics-stream-wrapper` mendapat `padding-top: 132px !important` (190px di layar ≤768px) saat `.chord-bar-open`, supaya header `Do = ...`, tempo, dan progresi tidak tertutup.
- **Intro Tab** (`#btnToggleIntroTab`) adalah tombol eksplisit. Kartu tab disembunyikan default (lirik tetap lega) dan hanya muncul saat diminta; tombol yang sama menutupnya.
- **Diagram Alat** (`#btnToggleLiveVis`) membuka panel gitar/piano/ukulele/bass on-demand. Panel tidak terbuka otomatis agar tidak menutupi lirik. Tombol instrumen memakai `getChordVoicing()` yang sama dengan mesin akor.
- **Pemetaan lirik→akor** tidak menempelkan satu set akor ke potongan baris. Baris satu kata (mis. "Dan") dan potongan akhir ("Datang kembali") dibiarkan tanpa akor; akor hanya muncul pada baris yang memuat frasa utuh. Ini mencegah akor ganda/bergeser.
- **Tidak ada data** → header "Chord belum tersedia · Rushtify hanya menampilkan chord yang sudah terverifikasi. Tidak ada progresi karangan." Tombol Diagram Alat tetap bisa dibuka, tetapi tidak mengarang progresi.

---

## 9. AI Multi-Provider

### 9.1 Prinsip

- **Tanpa API key pengguna.** Hanya provider yang bisa diakses anonim yang dipakai mode auto.
- **Registry di `src/ai_providers.rs`.** Enam provider keyless yang diuji hidup: **APIAIFree**, **JarvisClaw**, **FLM Stonech**, **OVHcloud AI Endpoints**, **Pollinations**, dan **AI Horde**. Total puluhan model; OVHcloud menyumbang 12 model dan AI Horde menyinkronkan model worker yang aktif.
- **Provider yang butuh akun tetap ditampilkan.** LLM7, Kilo, Requesty, dan OpenRouter tampil sebagai `offline · butuh key`, tidak pernah dipakai mode auto, dan tidak disembunyikan.
- **Failover otomatis.** Timeout, 402 limit, 429, 5xx, 401, atau balasan kosong memindahkan permintaan ke model/provider berikutnya (maksimal 14 kandidat, 3 percobaan per provider).
- **Pemeriksaan saat startup.** Frontend memanggil `/api/ai/providers` sekali setelah aplikasi menyala, lalu mengulang ringan tiap 5 menit. Setiap pill menampilkan status online/offline, jumlah model, dan latensi.
- **Tanpa fallback template.** Jika semua provider gagal, jawaban lokal hanya berisi analisis lirik nyata (bukan teks generik).

### 9.2 Endpoint

| Endpoint | Fungsi |
| :--- | :--- |
| `GET /api/ai/models` | Daftar model + kesehatan tiap model |
| `GET /api/ai/providers` | Status provider: online / limit / mati, plus latensi |
| `POST /api/ai/chat` | Chat dengan `prompt`, `title`, `artist`, `lyrics`, `chords`, `model` (format `provider::model` atau `auto`) |

### 9.3 UI

`#selectAiModel` berisi opsi `auto` dan model manual yang dikelompokkan per provider (`<optgroup>`, nilai `provider::model`). `#btnRefreshAiModels` memeriksa ulang semua provider. Pill provider dapat diklik untuk langsung memilih model pertama dari provider tersebut. Setiap balasan mencantumkan model yang benar-benar menjawab dan rantai failover-nya.

Batasan nyata: Pollinations membatasi sekitar 1 balasan / 45 detik per IP (`HTTP 402 FREE_LIMIT`) dan kadang `503`. OVHcloud membatasi per model/IP sehingga satu model bisa 429 sementara model lain tetap jalan. AI Horde anonim mengantre. UI menyampaikan ini sebagai status, bukan menyamarkannya.

---

## 10. Laporan Tahunan (Rewind)

Empat scene, dapat digeser dan dinavigasi lewat tab/dot:

| Scene | Isi |
| :--- | :--- |
| 0 Ringkasan | total putar, waktu mendengar, lagu unik, artis unik, lagu teratas |
| 1 Artis & Lagu | artis teratas + cover, top 5 lagu |
| 2 Ritme | grafik per bulan, jam favorit, hari favorit, rentetan hari |
| 3 Kepribadian | arketipe, chip genre, badge, kutipan |

Sumber data: riwayat SQLite (`/api/db/history?limit=2000`) digabung dengan cache `localStorage`, di-dedupe berdasarkan track+timestamp. Tidak ada data contoh. Jika belum ada jejak putar, UI menampilkan status "belum ada jejak putar" — bukan angka karangan.

**Aturan animasi (dikunci):**

- Perpindahan bab memakai `data-rewind-dir` pada `#wrappedScenes`: maju `1` (masuk dari kanan, `rewind-scene-in`), mundur `-1` (dari kiri, `rewind-scene-in-back`). Durasi 460ms, easing `--m3-ease-emphasized`, plus blur halus.
- Anak scene memakai `rewind-rise` dengan delay bertingkat 45ms (`0s`, `0.045s`, `0.09s`, …). Kelas animasi dilepas lalu dipasang ulang setiap bab dibuka agar stagger berjalan lagi.
- Angka hero dan kartu statistik memakai count-up 900ms (`animateRewindNumber`, easing cubic); dilewati saat reduce-motion.
- Tinggi `.rewind-shell` mengikuti isi lewat FLIP manual (lihat §4.3), sehingga modal tidak "melompat" saat pindah bab.
- Semua animasi dimatikan oleh `html.reduce-motion` dan `prefers-reduced-motion: reduce` (termasuk FLIP, stagger, count-up, dan bar autoplay).

**Interaksi:**

| Aksi | Perilaku |
| :--- | :--- |
| Geser kiri/kanan di area bab | Pindah bab; ambang 55px dan harus lebih horizontal daripada vertikal |
| Klik baris lagu teratas / sampul hero | Memutar lagu lewat `player.playTrack` (metadata dari jejak putar nyata) |
| Tombol putar otomatis | Pindah bab tiap 9 detik; garis progres di footer; hitungan di-reset saat pindah manual; mati saat modal ditutup |
| Keyboard | ←/→, Home, End, angka 1–4, Escape |
| Profil | Menutup raport lalu membuka profil artis teratas |
| Bagikan | Poster PNG via `navigator.share`; fallback salin ringkasan teks |

Ekspor poster PNG dan tombol bagikan memakai data scene yang sedang aktif.

---

## 11. Notifikasi & Media Session

`navigator.mediaSession` diisi metadata lagu, `setPositionState` pada `timeupdate`, dan handler `play` / `pause` / `stop` / `seekto` / `nexttrack` / `previoustrack`.

Aturan: handler **membaca `player.audio.paused`** sebagai sumber kebenaran, tidak membalik flag internal. Bug lama (tidak bisa pause dari notifikasi OS) berasal dari state ganda; sekarang satu sumber.

---

## 12. Konvensi Penamaan

Ini menjawab kebingungan "badge Ctx" di dokumen lama. **Tidak ada badge UI berlabel "Ctx".** `ctx` adalah singkatan `context` dan hanya muncul sebagai nama teknis:

| Nama | Arti | Jangan ditulis sebagai |
| :--- | :--- | :--- |
| `#trackContextMenu`, `.track-context-menu` | Menu konteks lagu (klik kanan / tombol opsi) | "badge Ctx" |
| `#ctxTrackCover`, `#ctxTrackTitle`, `#ctxTrackArtist`, `.ctx-track-*` | Elemen header di dalam menu konteks lagu | label yang terlihat pengguna |
| `activeCtxTrack` | Variabel JS lagu yang sedang menjadi target menu konteks | teks UI |
| `ctx` (di `fluid-background.js`, `instrument-studio.js`) | `CanvasRenderingContext2D` / `AudioContext` | istilah desain |

Aturan dokumentasi: tulis `ctx` dengan backtick, huruf kecil, dan sebutkan konteksnya ("context menu" atau "audio context"). Jangan pernah memakai "Ctx" sebagai nama fitur, badge, atau label yang dilihat pengguna.

---

## 13. Matriks Responsif

Breakpoint utama: `768px` (19 blok media query), dengan penyempurnaan di `430`, `520`, `640`, `900`, `980`, `1080`, `1180`, `1250`, `1520`, dan `min-width: 769px`.

| Komponen | Desktop (> 768px) | Mobile (<= 768px) |
| :--- | :--- | :--- |
| Sidebar | 250px tetap | Drawer off-canvas |
| Toolbar | 58px, pencarian + aksi | Ringkas, pencarian penuh |
| Dock | Fixed, `left: 262px`, 72px | Mini-pill di atas bottom nav |
| Bottom nav | Tersembunyi | 60px, 4 tujuan (Beranda, Cari, Koleksi, Pengaturan) |
| Lirik | Dua kolom: cover + stream | Satu kolom penuh |
| Rewind | Panel lebar | Scene bertumpuk, geser |
| Room Party | Baris kode + tombol sejajar | Tombol selebar kartu, link room satu baris sendiri, QR 224px |

Mode `compact-ui` dan `amoled-ui` di-set sebagai kelas di `<html>` dan menimpa token permukaan.

---

## 14. Performa & Batasan

| Aspek | Kondisi aktual |
| :--- | :--- |
| Shell desktop | `desktop-tauri/` (Tauri 2 + WebView2) → `dist\Rushtify.exe` (~9 MB) |
| Engine | `rushtify-engine.exe` (~18 MB, Rust + SQLite bundled + aset embedded) |
| Startup | Shell Tauri tampil dengan splash lokal, menyalakan engine (tanpa konsol) bila port 7180 kosong, lalu berpindah ke `http://127.0.0.1:7180` |
| Siklus hidup | Menutup jendela Tauri ikut menghentikan engine yang dinyalakan shell; engine yang sudah berjalan sendiri tidak dibunuh |
| Aset | Disk lebih dulu (`web-ui/`), embedded di engine sebagai fallback |
| Gambar cover | Lewat `/api/proxy-image` + cache palet per URL |
| Animasi | CSS transform/opacity; dimatikan saat `html.reduce-motion` atau `html.perf-lite` |
| Mode hemat HP | `html.perf-lite` (otomatis di Android/HP, sakelar di Pengaturan) |

Target Slint di dokumen lama (RAM 18–30 MB, startup < 120 ms) **bukan kondisi saat ini** dan tidak boleh dikutip sebagai fakta.

### 14.1 Shell desktop Tauri (pengganti jendela Chrome/Edge `--app`)

Sebelumnya `launch_windows_desktop_app` di `src/main.rs` membuka Chrome/Edge `--app=http://127.0.0.1:7180`; kini peluncur desktop adalah crate terpisah `desktop-tauri/`:

- `tauri.conf.json`: satu jendela `main` 1280×820 (min 960×640), `frontendDist: splash` (halaman splash lokal, tanpa jaringan), `backgroundColor: #0b0d12`.
- `src/main.rs`: bila port 7180 belum terbuka, cari `rushtify-engine.exe`/`rushtify.exe` di folder shell/folder induk (yang punya `web-ui/` atau `rushtify.db`), jalankan tanpa jendela konsol dengan `RUSHTIFY_SHELL=1`, lalu navigasi jendela ke server lokal setelah `/` merespons. Jika 30 detik tidak siap, splash menampilkan pesan kesalahan.
- `RUSHTIFY_URL` / `RUSHTIFY_QUERY`: opsional, untuk membuka server LAN atau menambah query (mis. `perf=1`) tanpa mengubah kode.
- `Rushtify.exe` lama (engine) kini di `dist` bernama `rushtify-engine.exe`. `launch_windows_desktop_app` di engine tetap ada: menghormati `RUSHTIFY_SHELL`, mencari shell Tauri, dan baru jatuh ke browser `--app` sebagai fallback pengembangan.
- `Buka-Rushtify.vbs` / `.bat` menjalankan `Rushtify.exe` (shell Tauri); engine tidak dijalankan terpisah.
- Build tanpa `cargo-tauri` CLI: `cargo build --release` di `desktop-tauri/` (output di `D:\cargo\target\release\rushtify-desktop.exe` via `.cargo/config.toml`), lalu salin sebagai `dist\Rushtify.exe`.

Pengukuran di mesin pengembangan (WS = working set semua proses dalam pohon):

| Kondisi | Chrome `--app` (10 proses) | Tauri 2 (9–10 proses: shell + engine + WebView2) |
| :--- | ---: | ---: |
| WS setelah halaman siap | ~527 MB | ~231 MB |
| WS setelah 10 dtk tenang | ~401 MB (tanpa audio) | ~388 MB |
| CPU 10 dtk (halaman penuh animasi + latar) | ~28 dtk (GPU 15,4 + renderer 8,9) | ~30 dtk tanpa mode hemat |
| CPU 10 dtk (mode hemat, audio jeda) | tidak diukur untuk mode hemat | ~4,6–6,5 dtk; ~11 dtk saat panggilan audio berjalan |

Kesimpulan jujur: shell Tauri menurunkan jejak memori jendela dan menghapus ketergantungan Chrome, tetapi beban CPU utama berasal dari animasi latar halaman; itu yang ditangani mode hemat.

### 14.2 Mode hemat HP (`perf-lite`)

- Skrip kecil di `<head>` menambahkan `html.perf-lite` sebelum CSS dirender: otomatis aktif bila UA Android, `?platform=android`, atau perangkat pointer kasar dengan sisi terpendek ≤ 900 px; nilai tersimpan di `rushtify_ui_theme.perfLite` (true/false) menimpa default. Sakelar "Mode Hemat (HP Lambat)" ada di Pengaturan.
- `styles.css` blok `html.perf-lite`: mematikan `backdrop-filter`, `filter`, `box-shadow`, `text-shadow`, `will-change`, mempersempit properti transisi (hanya transform/opacity/warna), menyembunyikan `#trackPaletteWash` dan `body::before` aura (blur 46px + drift 18 dtk), mematikan animasi dekoratif infinite (aura blob, equalizer, shimmer skeleton, ring cover, vinyl Rewind, dll.) sambil membiarkan spinner/loading.
- `fluid-background.js`: di mode hemat buffer kanvas 0,12× layar (maks 220×280), tanpa `blur()` CSS, ~7 fps, dan berhenti total untuk mode `oled`/`artwork-blur` setelah digambar sekali; menghormati `reduce-motion`.
- `amll-lyrics.js`: `update()` meng-cache span + timing baris aktif dan hanya menulis gaya saat status kata berubah (upcoming → singing → sung) atau persentase sapuan bergeser ≥ 0,6%; `updateActiveClasses()` hanya me-reset span baris yang berubah status (aktif lama, aktif baru, atau baris terlewati saat seek), bukan semua baris. Warna kata yang sudah dinyanyikan tidak berubah.
- Perbaikan reduced-motion: `setAnimationLevel('minimal')` dan pemulihan preferensi kini menambah/menghapus `reduce-motion` di `<html>` (tempat aturan CSS berada), bukan hanya `<body>`.

Pengukuran emulasi HP (CDP 390×844, dpr 2, mobile, CPU throttle 6×, build lokal):

| Metrik | Mode penuh | Mode hemat |
| :--- | ---: | ---: |
| Elemen dengan `backdrop-filter` aktif | 7 | 1 (tidak terlihat) |
| Elemen dengan `filter: blur` | 6 | 0 |
| Gulir beranda: frame / p90 / frame > 50 ms | 22–29 / ~83 ms / 24–25 | 116–118 / 16,7 ms / 0 |
| Frame saat pindah tab | ~21 | ~97 |
| Long task saat buka lirik (ms) | ~66–80 | ~0–27 |

Angka emulasi hanya indikator relatif, bukan benchmark perangkat nyata.

### 14.3 Optimasi lanjutan (startup, jaringan, shell Android)

Putaran optimasi kedua menyasar sisa biaya yang terlihat di profil CPU startup (CDP, throttle 6×):

- **Startup beranda:** feed chart, feed trending, personalisasi, sidebar, dan daftar unduhan tidak lagi dijalankan berurutan saat skrip dievaluasi; semuanya dijadwalkan lewat `requestIdleCallback` (`window.rushtifyWhenIdle`, fallback `setTimeout`) setelah `renderQuickPicks`/`renderHomeGrid` agar frame pertama cepat tampil.
- **Status AI:** `aiLoadModels(false)` (endpoint lokal) dimuat lebih dulu, sedangkan probe semua provider (`aiLoadModels(true)`, 11 fetch) baru dijadwalkan di waktu idle berikutnya.
- **Palet cover:** `extractCoverPalette(url)` kini memakai cache LRU di memori + `localStorage` (`rushtify_cover_palette_v1`, maks. 80 entri); cover yang sama tidak diunduh dan dianalisis ulang lewat kanvas.
- **Sapuan palet:** `playTrackPaletteWash()` langsung berhenti di mode hemat sehingga tidak ada `void offsetWidth` (layout sinkron) atau toggle `body.track-shift`.
- **Handler klik sidebar:** mengecek `body.classList.contains('sidebar-open')` lebih dulu sebelum membaca `window.innerWidth`, jadi klik biasa tidak memaksa layout flush.
- **Latar fluida:** resize awal dijadwalkan ke `requestAnimationFrame` (tidak mengukur viewport di tengah evaluasi modul), event `resize` di-debounce + `passive`, dan `resize()` tidak menulis ulang `canvas.width/height` bila ukurannya sama. Di mode hemat, loop latar tidur dengan `setTimeout(130ms)` lalu bangun di vsync, bukan callback rAF kosong 60×/detik.
- **Service Worker (`sw.js?v=4`):** hanya mencegat `/rushtify-audio-cache/`; permintaan lain dibiarkan lewat jalur jaringan native tanpa hop ke thread SW. Pembersih cache lama tidak lagi menghapus `aster-audio-cache-v1` (sebelumnya cache audio ikut terhapus setiap startup).
- **Shell Android (`MainActivity.kt`):** zoom bawaan dimatikan (`setSupportZoom(false)`, `builtInZoomControls=false`, `displayZoomControls=false`, `setSupportMultipleWindows(false)`), `offscreenPreRaster` aktif (API 23+), dan koneksi HTTP yang gagal (4xx/5xx) ditutup (`errorStream.close()` + `disconnect()`) sebelum fallback.
- **APK:** resource/packaging di-build ulang bersih dari `.ap_` lama yang basi; APK menyusut dari 36,99 MB menjadi 31,19 MB (isi tetap lengkap: dex, `lib/arm64-v8a` + `lib/x86_64`, seluruh `assets/web`).

Pengukuran ulang emulasi HP (CDP 390×844, dpr 2, mobile, throttle 6×, mode hemat otomatis):

| Metrik | Sebelum putaran ini | Sesudah |
| :--- | ---: | ---: |
| Gulir beranda: frame / p90 / frame > 50 ms | 116–118 / 16,7 ms / 0 | 116–133 / 16,7 ms / 0 |
| Frame saat pindah ke tab Pencarian | 85–97 | 97–111 |
| Long task pindah tab Pencarian (ms) | 153, 54 | 64–99 |
| `backdrop-filter` aktif / `filter: blur` | 1 (tersembunyi) / 0 | 1 (tersembunyi) / 0 |

Catatan jujur: profil startup absolut (waktu `dcl`/`load`) tidak stabil saat diukur karena mesin pengembangan sedang dibebani proses lain (load CPU 80–100%), jadi angka absolutnya tidak dilaporkan sebagai hasil. Yang terlihat dari atribusi sampel: handler klik sidebar (sebelumnya 202–725 ms di profil) dan `playTrackPaletteWash` (605 ms) hilang dari daftar teratas; biaya terbesar yang tersisa adalah `(program)` (parse HTML/CSS 1 MB + layout pertama) yang memang dilakukan browser saat pertama kali memuat halaman.

---

## 15. Room Party (Sinkronisasi Antar-Perangkat)

Room Party memakai server lokal yang sama (port 7180); tamu membuka `http://<IP-LAN>:7180/?party=KODE`. Endpoint ada di `src/party.rs` + `src/main.rs`: `create`, `join`, `poll`, `sync`, `queue`, `role`, `lock`, `timesync`, `latency`, `leave`, `network-info`.

### 15.1 Sinkronisasi jam

- Offset gaya NTP: `offset = server_time − (t0 + t1) / 2`; RTT dihitung dari selisih waktu kirim/terima.
- Lima sampel per putaran, dipakai sampel dengan RTT terkecil, lalu dirata-ratakan bergerak (bobot 0,65) agar tidak melompat.
- Sinkronisasi diulang tiap 15 detik dan saat tamu baru bergabung.
- Host mengirim `capture` (waktu host memulai lagu). Tamu menerima toleransi +5 detik / −2 detik agar tidak mengejar lagu yang sudah lewat.

### 15.2 Polling & koreksi drift

- Tamu poll tiap 700 ms dengan `AbortController` 4 detik; kegagalan tidak mematikan loop (`scheduleNext` selalu dijadwalkan).
- Host heartbeat 1200 ms agar posisi lagu terus terkirim.
- Drift > 2,5 detik: `seek` ke posisi host, maksimal sekali tiap 2,5 detik.
- Drift kecil: `playbackRate` disetel `1 − diff × 0,25`, dibatasi 0,9–1,1.
- Koreksi diabaikan saat `isLoading` atau `readyState < 2`. Posisi awal dipasang lewat `pendingSeek` + listener `loadedmetadata`/`canplay` (`tryPendingSeek`), bukan `seek` langsung sebelum metadata siap.

### 15.3 Kunci kontrol host

- `PartyRoom.locked` disimpan di server. Saat terkunci, `sync_playback` dan `add_to_queue` dari non-host ditolak dengan alasan `"locked"`.
- `POST/GET /api/party/lock` hanya boleh host; tamu mendapat `403 forbidden`.
- Frontend memasang `installPlayGuard` yang membungkus `player.playTrack`. Penerapan lagu dari host melewati guard lewat flag `applyingRemote`, jadi tamu tetap mengikuti host tanpa bisa mengganti lagu sendiri.
- Saat tamu mencoba memutar lagu, muncul toast "Host mengunci kontrol musik di room ini" dan tombol kunci disembunyikan; hint `#partyLockHint` tampil.

### 15.4 Uji latensi & log

Tombol **Uji Latensi Sekarang** memanggil `timesync`/`latency` berkali-kali, menampilkan `rtt`, `offset`, `jitter`, dan jumlah sampel di `#partySyncStatus` serta menulis baris log ke `#partySyncLog` (clock, lock, seek, room). Log bisa dibersihkan tanpa mengubah state room.

### 15.5 QR gabung (dibuat lokal)

- Encoder `window.RushtifyQR` tertanam di `index.html`: mode byte, ECC M, versi 1–10, pemilihan mask dengan penalti standar. Tidak memanggil layanan luar.
- Link gabung: `getJoinUrl()` = `lanUrl` tanpa slash akhir + `/?party=KODE`. Link ini yang disalin/ditampilkan dan yang dikodekan ke QR.
- QR **tertutup secara default**, dibuka lewat tombol **Tampilkan QR**; render ulang poll tidak boleh menutupnya (`qrOpen`, `qrCacheKey`).
- Verifikasi dilakukan dengan mendekode tangkapan layar memakai decoder independen; jangan mengklaim QR bisa dipindai tanpa uji ini.

### 15.6 Tata letak responsif

Di bawah 560 px, `.party-code-row` menumpuk tombol selebar kartu (`.party-code-actions`), `.party-network-head` menaruh link di baris sendiri dengan `word-break: break-all`, dan `.party-sync-row` menumpuk label/nilai. Tujuannya: link room tidak terpotong dan tombol tidak menjadi lingkaran dua baris.

---

## 16. Instalasi Baru & Kebersihan Data

- Server menulis `.rushtify-install.json` di folder database berisi `install_id` dan `created_at`.
- `/api/install` mengembalikan `install_id`, `fresh`, `has_user_data` (dari statistik DB), dan `db_size`.
- Klien `syncInstallIdentity` membandingkan `install_id` tersimpan. Data lokal **hanya** dihapus bila server menyatakan `has_user_data === false`; setelah itu halaman dimuat ulang.
- Data lokal yang dibersihkan: kunci `appLocalKeys` (riwayat pencarian, antrean terakhir, history, playlist, favorit, tema, listening events), Cache Storage, dan IndexedDB.
- Jika server masih punya data pengguna, data lokal dipertahankan. Ini mencegah instalasi baru "mewarisi" sisa pencarian dari perangkat lama, tanpa menghapus data pada instalasi yang sah.
- **Gerbang instalasi (perbaikan 12/23):** `window.rushtifyInstallReady` dibuat sebelum `PlayerCore` diinstansiasi dan baru selesai setelah `syncInstallIdentity()` rampung. `PlayerCore.syncWithSqliteDb()` menunggu gerbang ini (batas 5 detik) dan berhenti total bila `window.__rushtifyInstallWiped` aktif, sehingga favorit/riwayat lama di localStorage tidak sempat terkirim ke database instalasi baru. `wipeLocalAppData()` juga mengosongkan state pemutar di memori sebelum reload.
- **Beranda instalasi baru (pembaruan 12/23):** `hasUserLibraryActivity()` (riwayat, favorit, playlist, atau hitungan putar > 0) tetap dipakai, tetapi tanpa aktivitas beranda kini menampilkan **musik populer nyata** dari grafik resmi YouTube Music, bukan empty-state. "Pilihan Cepat" berisi 8 lagu populer (`diversifyTrackList(homeInitialTracks, 8, 2)`), judul "Paling Sering Diputar" berganti menjadi "Populer di Indonesia" dengan 6 lagu grafik, dan "Rekomendasi Populer" selalu dimuat (section "Populer di Indonesia/Global/Jepang/Korea"). Selama grafik belum tiba, Pilihan Cepat menampilkan kerangka (skeleton). Empty-state hanya muncul bila grafik gagal/kosong. Setelah ada riwayat, judul kembali "Paling Sering Diputar" dan isinya data pengguna (`window.refreshHomeAfterActivity()`).
- **Sumber grafik resmi:** `POST https://music.youtube.com/youtubei/v1/browse` (`WEB_REMIX`, `browseId: FEmusic_charts`, `formData.selectedValues: [kode negara]`) → carousel tangga lagu → playlist mis. "Trending 20 Indonesia" → baris `musicPlaylistShelfRenderer` → `parse_responsive_item`. Fungsi `get_ymusic_charts(client, country)` di `src/innertube.rs` (cache 1800 dtk) dipakai `/api/charts` (`today` = playlist 0, `week`/`month` = playlist 1, `year` = playlist terakhir) dan `/api/trending` (Indonesia/Global/Jepang/Korea), dengan fallback ke kueri lama lalu kurasi. Hasilnya lagu nyata (mis. Denny Caknan, Raim Laode), bukan kompilasi "Top 100 … (DJ Mix)".
- Semua salinan `Rushtify.exe` di satu mesin berbagi profil WebView2 yang sama; karena itu pembersihan lokal di atas wajib, bukan opsional.

---

## 17. Surprise Mix Personal

Surprise Mix tidak memakai kata kunci asing hardcoded. Semua bahan berasal dari riwayat putar SQLite dan favorit.

### 17.1 Bahan

- Riwayat 300 baris terakhir + favorit.
- `rank_top_artists`: bobot 3,0 untuk 10 putar terbaru, 2,0 untuk 30 berikutnya, 1,0 sisanya; favorit 4,0. Nama artis dipecah dari "A feat. B" / "A & B".
- `hour_bucket` + `local_hour_of(played_at, tz)`: pagi 5–9, siang 10–14, sore 15–18, malam 19–23, dini hari 0–4. `tz` dikirim klien (`-new Date().getTimezoneOffset()`) supaya jam dihitung lokal, bukan UTC.
- `time_tracks`: lagu nyata yang pernah diputar pada bucket jam yang sama (maks 12, tanpa 15 lagu terakhir).
- `mood_seed`: lagu tersering pada bucket jam ini; `radio_seed`: lagu tersering keseluruhan. Keduanya dipakai untuk radio "mirip lagu ini" (Innertube `RDAMVM`).

### 17.2 Penyaringan

- Lapisan akrab wajib cocok nama artis (`required_artist`), karena pencarian "Sore" juga memancing lagu berjudul "sore" dari artis lain.
- Dedupe berdasarkan `id` dan `song_key` (judul tanpa isi kurung/siku), maksimal 4 lagu per artis.
- Durasi 30–1200 detik; 15 lagu terakhir yang diputar masuk `avoid_ids`.
- Tanpa riwayat sama sekali: satu kurasi Indonesia netral, bukan kata kunci Inggris.

### 17.3 Susunan

Pola `[0, 1, 2, 1]` berulang: lagu kebiasaan jam ini → lagu artis kebiasaan → penemuan (radio jam ini / radio favorit / kurasi) → lagu artis kebiasaan lagi. Penemuan diambil bergiliran dari beberapa pool agar tidak didominasi satu selera.

Parameter `r` menggeser titik mulai: pool lagu akrab hanya digeser di dalam 4 lagu teratas (agar artis paling sering tetap tampil lebih dulu), sedangkan pool waktu dan penemuan digeser penuh. Setiap klik mengirim `r` acak sehingga susunannya berubah tanpa keluar dari lagu relevan.

Judul jujur: `Surprise Mix · {Pagi|Siang|Sore|Malam|Dini Hari} · {artis yang lagunya benar-benar masuk mix}`. Tidak ada klaim genre yang tidak diverifikasi.

Chip suasana memakai kueri Indonesia dan hasilnya diurutkan ulang agar artis yang dikenal (`getTopListenArtists(12)`) tampil lebih dulu.

---

## 18. Peta Jalan

Dokumen ini sengaja tidak menjanjikan migrasi framework. Pekerjaan berikutnya bersifat perbaikan di arsitektur web-ui:

1. **Ketahanan AI:** backoff terukur, indikator antrean AI Horde, cache jawaban per lagu.
2. **Cakupan chord:** tambah lagu terverifikasi beserta sumber; jangan pernah mengisi kekosongan dengan generator.
3. **Rewind:** agregasi tahunan di backend agar tidak bergantung pada 2000 baris terakhir.
4. **Lirik:** deteksi kata yang lebih halus untuk lagu tanpa timing per kata.
5. **Aksesibilitas:** audit fokus, label ARIA pada menu konteks dan dock.

---

## 19. Tebak Lagu, Musik Lokal & Efek DSP

### 19.1 Tebak Lagu (`web-ui/guess-game.js`, view `guess`)

- Game kuis 10 ronde: potongan audio acak 7–15 detik (dari 28%–58% durasi lagu) diputar lewat `/api/stream`, pemain memilih 1 dari 4–6 opsi judul + artis.
- Sumber lagu: `/api/charts?country=ID` (`week`, `today`) lalu `/api/trending` sebagai tambahan; kompilasi/DJ mix disaring. Stream di-cache per lagu (maks 40).
- Tingkat kesulitan: Mudah (4 opsi, 15 dtk), Sedang (4 opsi, 10 dtk), Sulit (6 opsi, 7 dtk). Setelah potongan habis masih ada 5 detik untuk menebak; timer total = potongan + 5 dtk.
- Skor = basis kesulitan (100/150/200) + bonus waktu (5/dtk) + bonus beruntun (maks 10×10) − biaya petunjuk (30/40/50); minimal 20. Rekor disimpan di localStorage `rushtify_guess_best_v1`.
- Petunjuk menampilkan artis pada opsi yang benar dan menyorotnya. "Putar Ulang Potongan", "Lewati", dan "Ronde Berikutnya" tersedia; stream gagal → opsi dilewati/dicoba ulang tanpa membuat game macet.
- Pindah view menghentikan klip; memutar pemutar utama menjeda klip. Animasi piringan berhenti pada `prefers-reduced-motion`, `html.reduce-motion`, dan `html.perf-lite`.

### 19.2 Musik Lokal (`web-ui/local-music.js`, view `local`)

- Impor file audio (MP3, FLAC, WAV, M4A, AAC, OGG, Opus) lewat tombol atau seret & lepas ke halaman; file disimpan sebagai blob + metadata di IndexedDB `rushtify_local_music_v1` (tetap ada setelah aplikasi ditutup). Duplikat (nama + ukuran sama) dilewati.
- Metadata: tag ID3v2 (TIT2/TPE1/TALB/TCON/TDRC/TYER) untuk MP3, sisanya dari nama file `Artis - Judul`; durasi dibaca lewat elemen Audio sementara.
- Tab otomatis: Semua Lagu, Baru Ditambah, Favorit, Sering Diputar (hitungan putar disimpan per lagu), Album; pencarian lokal atas judul/artis/album. Hapus lagu juga menghapus blob dari IndexedDB.
- Pemutar: putar/jeda, sebelumnya/berikutnya, seek, lanjut otomatis, Media Session (judul/artis/album + tombol notifikasi). Koordinasi: memutar lagu lokal menjeda pemutar utama dan game; memutar pemutar utama menjeda lagu lokal.
- DSP Web Audio: equalizer 5 band dengan preset Normal/Classical/Jazz/Rock/Pop/Hip-Hop/Heavy Metal/Akustik, Bass Boost 0–12 dB, Reverb (Convolver dengan impulse buatan) 0–100%, Virtualizer 0–100%. Pengaturan disimpan di localStorage `rushtify_local_fx_v1`.

### 19.3 Efek DSP pemutar utama (`web-ui/player-core.js`)

- Setelah `gainNode`: jalur kering tetap penuh ke `destination` dan `analyser`; ditambah jalur basah Reverb (Convolver 2 dtk, `fxReverb × 0.55`) dan Virtualizer 3D (Haas widening: kanal kanan → kiri tertunda 13 ms, kiri → kanan tertunda 17 ms, `fxVirtualizer × 0.45`).
- `setFxReverb(v)` / `setFxVirtualizer(v)` (0..1) dengan transisi halus (`setTargetAtTime`), disimpan di `rushtify_fx_reverb` / `rushtify_fx_virtualizer`. Slider ada di modal "Equalizer 5-Band & DSP".

---

## 20. Akun Google & Spotify di Database Utama

**Masalah sebelumnya:** cookie YouTube Music hanya tersimpan di `localStorage` (`rushtify_player_settings`), dan nama/foto akun di `rushtify_account_name`/`rushtify_account_avatar`. Akibatnya di perangkat lain (atau setelah cache dibersihkan) akun "hilang", nama tetap "Google Music User", dan ikon profil tidak pernah mengikuti akun Google.

**Sekarang database SQLite (`settings`) adalah sumber utama:**

| Kunci `settings` | Isi |
|---|---|
| `account:google` | JSON `{connected, cookie, name, email, avatar, handle, channel_id, profile_resolved, connected_at, profile_updated_at}` |
| `account:spotify` | JSON `{connected, name, avatar, user_id, updated_at}` |
| `account:display_name` | Nama tampilan manual (dipakai bila tidak ada akun Google/Spotify aktif) |

- **Endpoint** (`src/main.rs` dan `src/lib.rs`, keduanya wajib sama): `GET /api/account`, `POST /api/account/google`, `POST /api/account/spotify`, `POST /api/account/profile`, `DELETE /api/account` (opsional `?provider=google|spotify`).
- **Profil Google otomatis** (`src/innertube.rs` → `fetch_ytmusic_account`): cookie (penuh atau token SAPISID saja) dipakai untuk membuat header `Authorization: SAPISIDHASH {ts}_{sha1(ts sapisid origin)}` tanpa crate tambahan (SHA-1 diimplementasikan manual, diuji dengan vektor uji standar), lalu `POST https://music.youtube.com/youtubei/v1/account/account_menu` (klien `WEB_REMIX`, `hl=id`, `gl=ID`). `parse_ytmusic_account` mencari objek `accountItem` (punya `accountName` + `accountPhoto`) secara rekursif lalu mengambil nama, email, foto resolusi terbesar, `channelHandle`, dan `channelId`.
- **Fallback:** bila Google menolak/mengubah format, cookie tetap tersimpan di database (`profile_resolved: false`), UI memberi tahu bahwa nama/foto belum bisa diambil otomatis dan bisa diisi manual. Saat modal akun dibuka atau aplikasi dimulai, profil Google disegarkan diam-diam di latar belakang sehingga perubahan nama/foto di akun Google ikut terbawa.
- **Frontend** (`AccountSessionManager` di `web-ui/index.html`):
  - `init()` memuat `GET /api/account` lebih dulu (mengalahkan cache `localStorage` yang basi), lalu `applyAccount()` menulis cermin ke `localStorage`, mengisi `inputAccountName`/`inputOnboardingName`, dan menghidrasi ulang `player.settings.ytMusicCookie` dari database bila kosong.
  - Semua jalur login memanggil `connectGoogle(cookie)`: `onNativeYtLogin` (WebView Android), tombol "Auto-Ambil Cookie", `btnSaveYtCookie`, dan onboarding → `POST /api/account/google` → nama, email, foto, `ID Sync: RUSH-GG-xxxxxxxx`, dan badge sidebar/topbar/modal langsung diperbarui (`renderBadges`).
  - Profil Spotify (`onSpotifyConnected`) memanggil `saveSpotifyProfile(me)` → `POST /api/account/spotify`; `RushtifyAccountSync` kini memakai `window.RushtifyAccountSync`.
  - Nama manual (`btnSaveAccountProfile`, `btnFinishOnboarding`) disimpan lewat `POST /api/account/profile`; bila akun Google terhubung, nama Google tetap diutamakan.
  - `btnAccLogoutAll` → `logoutAll()`: `DELETE /api/account`, kosongkan token/cookie pemutar, hapus cermin `localStorage`, reset badge.
  - Foto profil dirender lewat elemen `<img>` dengan `referrerPolicy="no-referrer"` dan fallback inisial huruf bila gambar gagal dimuat.
  - Avatar dari Google (`lh3.googleusercontent.com`) dapat dimuat langsung oleh WebView karena cookie sesi sudah ada; tidak butuh proxy gambar.
- **Uji:** unit test Rust `account_tests` (SHA-1, ekstraksi SAPISID, parsing `account_menu` 2 bentuk respons), uji endpoint dengan cookie palsu (tersimpan di DB, `profile_resolved:false`), dan uji headless `D:\temp\opencode\account_check.mjs` (localStorage kosong, cache basi, buka modal, nama manual, selesai onboarding, logout). Belum diuji dengan akun Google asli.

---

## 21. Grafik Cepat, Login Google Auto, Sinkron & Restart Aplikasi

**Masalah sebelumnya:** Tangga Lagu/trending lambat (~9-10 dtk saat dingin) dan di Android sering gagal muat karena proxy engine timeout 8 dtk lalu jatuh ke fallback yang formatnya salah; popup login YouTube Music tidak menutup otomatis; data akun tidak disinkronkan saat aplikasi dibuka; tidak ada opsi restart setelah akun terhubung.

**Perbaikan engine Rust (`src/innertube.rs`, `src/main.rs`, `src/lib.rs`):**
- `get_ymusic_charts_cached(client, db, country)`: cache berlapis memori -> disk -> jaringan.
  - Cache disk disimpan di tabel `settings` dengan kunci `cache:charts:<CC>` berisi JSON `{saved_at, sections}`. Setelah engine restart, grafik langsung tersaji dari disk (~25-90 ms) tanpa menunggu jaringan.
  - Data lebih dari 30 menit disajikan seketika lalu diperbarui di latar belakang (stale-while-revalidate).
  - Gerbang anti-duplikat (`charts_try_start`) mencegah `/api/trending` dan `/api/charts` mengambil grafik yang sama bersamaan (single-flight).
  - Detail 3 playlist grafik diambil paralel (sebelumnya berurutan), sehingga cold fetch turun ke ~4 dtk.
  - `get_live_charts` dan `get_dynamic_trending` sekarang menerima `&DatabaseManager`; seluruh call site di `main.rs` dan `lib.rs` diperbarui (router wajib sama).
  - Saat startup engine (desktop & Android) `get_dynamic_trending` dipanaskan di latar belakang sehingga cache memori & disk terisi sebelum beranda meminta.
  - Respons `/api/trending` di `lib.rs` mengeluarkan `sections` (format yang dibaca beranda) sekaligus `feeds` (kompatibilitas).

**Android (`MainActivity.kt`, `YtMusicLoginActivity.kt`):**
- Proxy `/api/*` ke engine Rust: `connectTimeout` 1200 ms, `readTimeout` 25 dtk untuk `/api/charts`, `/api/trending`, `/api/stream`, `/api/proxy-audio` dan 15 dtk untuk rute lain, sehingga engine Rust yang menjawab.
- Fallback `/api/trending` sekarang mengembalikan `sections` (+ `feeds`); ditambah rute fallback `/api/charts` yang mengembalikan `{country, period, tracks}`.
- `YtMusicLoginActivity`: polling cookie tiap 700 ms (Handler) selain `onPageFinished`/`doUpdateVisitedHistory`; begitu `SAPISID`/`__Secure-3PAPISID` terdeteksi, popup menunggu 300 ms (cookie sesi selesai ditulis), mengirim hasil, lalu `finish()` otomatis. Polling berhenti di `onPause`/`onDestroy`.
- `AndroidBridge.restartApp()`: meluncurkan ulang `MainActivity` dengan `FLAG_ACTIVITY_NEW_TASK | FLAG_ACTIVITY_CLEAR_TASK`, lalu mematikan proses lama (termasuk engine Rust) setelah 400 ms.

**Frontend (`web-ui/index.html`):**
- `RushtifyAppRestart.prompt(provider)` menampilkan kartu "Akun Google/Spotify terhubung" dengan tombol **Restart Sekarang** dan **Nanti** (hilang otomatis setelah 30 dtk bila diabaikan). **Restart Sekarang** memanggil `AndroidApp.restartApp()` di Android, `__TAURI__.process.relaunch()` bila tersedia, atau `location.reload()`.
- `AccountSessionManager.connectGoogle(cookie)` (non-silent) dan `onSpotifyConnected` (non-silent): setelah profil tersimpan ke SQLite dan sinkron berjalan, popup akun ditutup otomatis (`closeAccountModal()`) lalu prompt restart ditampilkan. Onboarding yang masih terbuka tidak ikut tertutup.
- `init()`: setelah `loadFromDb()`, bila akun Google/Spotify aktif (atau sesi Spotify ada), `syncNow(true)` dipanggil otomatis ~1,5 dtk setelah aplikasi dibuka.
- `closeAccountModal()` hanya menutup `modalRushtifyAccount` dan backdrop bila tidak ada modal lain yang terbuka.

**Impor playlist akun Google (best-effort, `src/innertube.rs`, `src/db.rs`, `src/main.rs`, `src/lib.rs`, `web-ui/index.html`):**
- `fetch_ytmusic_library_playlists(client, cookie)` mem-browse `FEmusic_liked_playlists` memakai header `SAPISIDHASH`; `fetch_ytmusic_playlist_tracks(client, cookie, browseId)` membaca `VL...` dan mengekstrak baris `musicPlaylistShelfRenderer` (judul, artis, durasi, thumbnail). Maks 8 playlist, 150 lagu/playlist.
- `DatabaseManager::upsert_external_playlist(id, name, description, cover_url)` + `add_playlist_track` menyimpan playlist dengan ID stabil `yt_<playlistId>` sehingga sinkron ulang memperbarui, bukan menggandakan.
- Endpoint `POST /api/account/playlists` (kembar di `main.rs` dan `lib.rs`): membaca cookie `account:google`, mengambil semua playlist paralel, menyimpan ke SQLite, mengembalikan `{ok, imported:[{id,name,tracks}]}`.
- `syncNow()` di frontend memanggil endpoint ini: selalu saat sinkron manual, dan otomatis saat aplikasi dibuka maksimal sekali tiap 6 jam (`localStorage.rushtify_playlists_synced_at`). Bila ada playlist terimpor, `player.syncWithSqliteDb()` dipanggil ulang agar sidebar playlist langsung terisi.
- Format respons YouTube Music dapat berubah dan belum diuji dengan cookie akun asli; bila Google menolak/format berbeda, endpoint mengembalikan `imported: []` tanpa mengganggu sinkron lain. Unit test `playlist_library_tests` (3 test) memakai respons tiruan.
- Android: `readTimeout` proxy untuk `/api/account/playlists` 25 dtk.

**Uji:** cold `/api/charts?country=ID&period=week` ~3,9 dtk; setelah engine restart ~86 ms; `/api/trending` ~35 ms; cache disk tetap terpakai pada direktori DB baru (instalasi bersih). Probe headless `account_sync_check.mjs`: profil DB + cookie + avatar termuat saat buka, auto-sync tercatat, modal auto-tutup, prompt restart muncul untuk Google & Spotify, tombol Restart memanggil jembatan native, tombol Nanti menutup prompt, tanpa error konsol.

---

## 22. Shell Desktop Berbasis Madify (Pengganti Tauri)

**Permintaan:** engine browser bawaan desktop diganti ke [Madify](https://github.com/madriztra/Madify) (`madriztra/Madify-Source`, MIT, Rust + WebView2).

**Yang dilakukan:**
- Sumber Madify (v1.1.3, MIT) disalin ke `desktop-madify/` di repo ini, dengan atribusi lisensi tetap di `LICENSE` dan metadata PE (`Copyright (C) 2026 Madriztra`).
- `desktop-madify/Cargo.toml`: crate `rushtify-shell`, binary `Rushtify` → hasil build `dist\Rushtify.exe` (~1,6 MB, sebelumnya shell Tauri ~9,2 MB). Workspace member `setup` dihapus; ikon memakai `assets/rushtify.ico`.
- `desktop-madify/src/main.rs`:
  - Tanpa argumen URL, shell membuka `http://127.0.0.1:7180` (menghormati env `RUSHTIFY_URL` / `RUSHTIFY_QUERY` seperti shell Tauri lama).
  - `ensure_engine()`: bila port 7180 belum mendengarkan, menyalakan `rushtify-engine.exe` (sibling/parent/cwd, tanpa konsol, `RUSHTIFY_SHELL=1`, folder kerja = folder engine) dan menunggu port terbuka (maks ~18 dtk). Engine yang dinyalakan shell dihentikan saat jendela ditutup. Bila port sudah terbuka (engine dijalankan manual), shell tidak menyentuhnya.
  - Data browser dipisah dari Madify biasa: `MADIFY_DATA` diarahkan ke `<exe>\data` bila folder itu ada (mode portabel), selain itu `%LOCALAPPDATA%\Rushtify\browser`.
  - Judul jendela "Rushtify", ukuran awal 1280×820.
  - `is_local_app_url()` dipakai untuk mencegah tab ganda UI Rushtify saat sesi dipulihkan, dan tur peramban pertama kali (intro) tidak ditampilkan otomatis (`app.rs`).
- `desktop-tauri/` tetap disimpan sebagai arsip shell lama, tetapi tidak lagi dikirim di paket; `dist\Rushtify.exe` dan `Rushtify-Windows-Portable.zip` kini berisi shell Madify.
- Fitur Madify yang ikut terbawa: tab, address bar, ad/tracker blocking, DNS terenkripsi, download manager, tema, ekstensi Chrome Web Store, mode privat, dan manajemen memori (tab tidur).
- Build: `cd desktop-madify; cargo build --release` → `D:\cargo\target\release\Rushtify.exe` (deps Madify sudah ter-cache di target global).

**Uji:** di folder uji berisi `Rushtify.exe` + `rushtify-engine.exe` + `web-ui`, menjalankan `Rushtify.exe` menyalakan engine anak (PID engine parent = PID shell), port 7180 menjawab `/api/ping`, judul jendela `127.0.0.1 - Rushtify`, folder data `%LOCALAPPDATA%\Rushtify\browser` terbuat, dan saat jendela ditutup proses engine ikut berhenti.

**Catatan:** tampilan Madify (tab bar + address bar) tetap terlihat karena memakai aplikasi Madify utuh sebagai shell; halaman tab baru memakai beranda Madify. Di perangkat ini uji dilakukan dengan meluncurkan dan menutup jendela secara otomatis (judul/port/proses), belum dengan pemeriksaan visual manual.

---

## 23. Kulit UI Minimalis (Referensi Spotifast/Spotify Desktop)

**Permintaan:** UI diubah menjadi rapi minimalis seperti foto referensi pengguna (`user_ref_0.webp`), dengan [Spotifast](https://github.com/crmne/spotifast) sebagai pembanding gaya (gelap, aksen hijau, sidebar + panel antrean + player bar). Spotifast sendiri adalah klien Spotify Rust/egui; yang diambil hanya gaya visualnya.

**Pendekatan:** tidak menulis ulang `index.html`/`styles.css`. Ditambahkan dua berkas baru yang dimuat dari `index.html` (di `<head>`, setelah `styles.css`):
- `web-ui/minimal.css` — seluruh aturan di-scope ke `html.minimal-skin` agar tidak bocor ke mode lain. Mengganti token warna (`--md-sys-color-primary: #1ed760`, permukaan near-black `#0b0c0e`/`#17191c`, teks `#fff`/`#b7bcc2`), mematikan aura/glass/glow, dan menata ulang komponen.
- `web-ui/minimal-ui.js` — skrip kecil (IIFE) yang menambahkan kelas `minimal-skin` ke `<html>`, menyisipkan sapaan waktu ("Selamat pagi/siang/sore/malam") di awal beranda, mengelompokkan menu lanjutan ke lipatan **Lainnya** di sidebar, menyelaraskan avatar bulat top bar dengan avatar akun sidebar, dan memindahkan `#queueDrawer` ke dalam `.desktop-shell` agar bisa menjadi kolom grid.

**Tata letak desktop (≥ 1100px):**
- `.desktop-shell` menjadi CSS grid `252px | minmax(0,1fr) | 340px` dengan baris player `88px`; sidebar, stage, panel antrean, dan player dock masing-masing menempati `grid-area` (tanpa padding/`gap`).
- Panel **Antrean Putar** (`#queueDrawer`) menempel permanen di kolom kanan (`body.queue-docked`), sehingga klik di luar panel tidak menutupnya (pengecekan di handler klik-luar `index.html`). Tombol antrean di dock (`#btnDockQueue`) dan tombol tutup (`#btnCloseQueue`) melipat/membuka kolom (`body.queue-dock-collapsed`); lebar yang tersisa langsung dipakai stage. Bila lebar < 1100px, drawer kembali menjadi slide-over biasa.
- Sidebar hitam: item rata kiri, ikon 18px, item aktif berlatar `rgba(255,255,255,.1)` dengan ikon hijau; kartu akun sidebar disembunyikan di desktop (digantikan avatar top bar).
- Top bar: tombol sidebar bulat, kolom pencarian pill `#1b1e21` (melebar/menyusut sesuai ruang, tidak lagi meluber ke tombol), tombol aksi menjadi ikon bulat 36px (di ≤ 1360px lebih rapat), dan tombol akun menjadi avatar bulat 34px (`#mTopAvatar`, memakai foto Google bila ada atau inisial hijau).
- Beranda: sapaan besar 30px, judul section 19–24px, **Pilihan Cepat** menjadi tile 2 kolom setinggi 64px (sampul 64px, radius 5px, latar `#17191c`), kartu DJ hero diratakan menjadi kotak gelap ringkas dengan tombol hijau, kartu media tanpa bayangan/angkat.
- Player bar full-width di bawah: sampul 56px radius 4px, tombol putar lingkaran putih 36px, progress bar tipis (isi putih), volume hijau, aksen hijau pada tombol aktif.
- Modal/toast/input disamakan (latar `#17191c`, radius 12px, tanpa blur).

**Mobile (≤ 768px) dan tablet:** tidak memakai grid 3 kolom; layout asli (sidebar off-canvas, bottom nav, dock melayang) dipertahankan, hanya warna disamakan (dock `#0e1013`, bottom nav `#050607`, quick picks 1 kolom, sapaan 24px). Animasi/transisi dimatikan pada `prefers-reduced-motion` dan `html.reduce-motion`.

**Uji:** probe CDP (`cdp_probe_min.mjs`, `cdp_click_min.mjs`) di 1440×900, 1280×800, 1024×768, 390×844: tanpa error konsol/permintaan gagal; grid desktop `252px 848px 340px` (1440) dan `252px 688px 340px` (1280); panel antrean menutup (`… 0px`) dan terbuka kembali lewat `#btnDockQueue`; klik di area konten tidak menutup panel saat mode dock; lipatan "Lainnya" menampilkan 11 item lanjutan; navigasi ke Tangga Lagu dan Pengaturan tetap berfungsi. `node scripts\check_inline_scripts.mjs` lolos (1 blok module).

---

## 24. Kembali ke Shell Tauri + Optimasi Performa

**Permintaan:** "jaki ga ada beda pake tauri aja dan optimalkan super". Pengukuran RAM sebelumnya (§22) menunjukkan overhead shell hanya ~6 MB memori privat dan ~95% RAM berasal dari WebView2, dengan Working Set Madify (505 MB) vs Tauri (455 MB) setara. Karena itu shell desktop dikembalikan ke Tauri, lalu UI dan engine dioptimasi.

### 24.1 Shell desktop Tauri lagi
- Sumber `desktop-tauri/` (crate `rushtify-desktop` v2.0.0, Tauri 2 + WebView2, splash `splash/index.html`, ikon `icons/icon.ico`, jendela "Rushtify" 1280×820) di-build ulang: `cargo build --release` → `D:\cargo\target\release\rushtify-desktop.exe` (9.229.312 byte) → disalin ke `dist\Rushtify.exe` (sha256 prefix `A8B50FDF43DB`) dan ke paket portabel. `desktop-madify/` disimpan sebagai arsip sumber dan tidak lagi dikirim.
- Alur shell tidak berubah: splash lokal tampil dulu; bila port 7180 belum terbuka shell menyalakan `rushtify-engine.exe` (folder kerja = folder engine, `RUSHTIFY_SHELL=1`, tanpa jendela konsol) dan menunggu port siap (maks 30 dtk), lalu bernavigasi ke `http://127.0.0.1:7180`; saat jendela ditutup (`RunEvent::Exit`) child engine di-`kill` + `wait`. `RUSHTIFY_URL` / `RUSHTIFY_QUERY` tetap didukung. Data WebView2 di `%LOCALAPPDATA%\app.rushtify.desktop\EBWebView`.
- Catatan: bila engine dijalankan manual tanpa `RUSHTIFY_SHELL=1`, engine masih otomatis membuka shell desktop (`launch_windows_desktop_app`, arg `--engine-ready`); ini perilaku lama dan hanya terlihat saat engine dijalankan manual.

### 24.2 Optimasi frontend (`web-ui/index.html`, `web-ui/player-core.js`)
- **Google Fonts non-blokir:** stylesheet fonts.googleapis dipindah ke `media="print" onload="this.media='all'"`.
- **Rak "Karena kamu suka":** tiga sumber per artis (`/api/search`, `/api/search ... hits`, `/api/auto-radio`) kini diambil paralel (dulu berurutan); hasil di-cache di `localStorage` (`rushtify_home_personalized_v1`, 6 jam, dikunci signature artis); promise yang sedang berjalan dipakai bersama sehingga tidak ada lagi dua rangkaian 8 search + 4 auto-radio.
- **Trending:** `loadTrendingFeeds` memakai satu promise in-flight + pakai ulang hasil < 2 menit + cek `res.ok` (dulu 2× `/api/trending`).
- **Sampul lagu:** `loading="lazy" decoding="async"` pada `quick-pick-thumb`, `card-img`, `track-cover-mini`, dan `community-card-cover` (gambar yang tidak terlihat tidak diunduh saat start).
- **Visualizer:** `initSpectrumVisualizer` tidak lagi memanggil rAF 60×/dtk saat overlay lirik tertutup atau lagu berhenti — hanya rAF saat overlay terbuka **dan** `player.isPlaying`, di luar itu cek ringan tiap 600 ms; ada guard satu instance dan `stopSpectrumVisualizer()` dipakai saat tab disembunyikan. `AudioVisualizer` hanya menganimasi saat view `visualizer` aktif dan tab terlihat, memakai ulang buffer `Uint8Array` (`halfArray`) alih-alih alokasi baru tiap frame, dan menghentikan `animationId` saat `stop()`.
- **Race grafik:** `loadLiveCharts` dan `loadCommunityPlaylists` memakai nomor urut (`liveChartsSeq`, `communityPlaylistsSeq`); respons lama dari negara/periode sebelumnya dibuang, dan `/api/charts` yang gagal (`!res.ok`) masuk state error alih-alih render data kosong.
- **`/api/downloads`:** cache bersama 5 dtk di `player-core.js` (`window.rushtifyGetDownloads` / `rushtifyInvalidateDownloads`) dipakai indeks pemutar dan panel Unduhan; sekaligus memperbaiki `refreshDownloadedIndex` yang dulu mengharapkan array padahal respons `{downloads, count}`.
- **Panel AI:** `aiFetchJson` men-dedupe `/api/ai/models` (60 dtk) dan `/api/ai/providers?force=1`, sehingga pemanggilan ganda saat start tidak mengulang probe.
- **Rewind:** prefetch `/api/db/history?limit=2000` (~233 KB) dipindah ke waktu idle, bukan saat skrip dimuat; saat raport dibuka tetap di-refresh dari SQLite.

### 24.3 Optimasi engine (`src/ai_providers.rs`, `src/main.rs`, `src/lib.rs`)
- `probe_all` kini menjalankan semua probe jaringan (APIAIFree, JarvisClaw, FLM, Pollinations, OVHcloud, AI Horde) bersamaan lewat `tokio::join!`; latency masing-masing tetap dihitung dari jam probe-nya sendiri.
- Hasil probe disimpan di cache memori 120 dtk (`probe_all_cached`, dipakai route `/api/ai/providers` di `main.rs` dan `lib.rs`); parameter `force=1` (tombol Refresh di UI) selalu melakukan probe baru. Prewarm saat startup mengisi cache yang sama.
- Cache pencarian YouTube Music di engine sudah ada (TTL 300 dtk, kunci filter+negara+query) sehingga beranda yang sama tidak memukul jaringan lagi dalam 5 menit.

### 24.4 Hasil ukur sebelum → sesudah
Alat: `D:\temp\opencode\cdp_perf_min.mjs` (Chromium headless 1440×900, cache HTTP dimatikan, tunggu 16 dtk, profil yang sama) dan `measure_ram.ps1`.

| Metrik | Sebelum | Sesudah (1× muat pertama, cache personalisasi dingin) | Sesudah (muat berikutnya) |
|---|---|---|---|
| Total request | 129 | 76 | 62 |
| Request `/api` | 42 | 29 | 15 |
| DOMContentLoaded | 3.752 ms | 1.393 ms | 877 ms |
| Load event | 3.873 ms | 1.419 ms | 961 ms |
| Transfer | 3.073 KB | 1.878 KB | 1.751 KB |
| Pilihan Cepat tampil | 3.954 ms | 1.452 ms | 998 ms |
| Trending tampil | 4.778 ms | 2.128 ms | 1.438 ms |
| `/api/ai/providers` | 6.933 ms | — | 2.107 ms (`?force=1`) |
| rAF saat idle (3 dtk) | 0 | 0 | 0 |

- Duplikat yang hilang: `/api/trending` 2→1, `/api/downloads` 2→1, `/api/ai/models` 2→1, `/api/search` 16→8 (hanya saat cache personalisasi belum ada) / 0 saat cache kena, `/api/auto-radio` 8→4/0.
- RAM (`measure_ram.ps1`, label `tauri_opt`, shell Tauri + WebView2 + engine idle): shell 2,6 MB WS / 6,2 MB privat; 6 proses WebView2 248,2 MB WS / 508,3 MB privat (renderer 99,8/120,4; GPU 57,4/318,7; runtime 65,3/43,9; utilitas 18,7+5,2; crashpad 1,8); engine 7,9 MB WS / 10,0 MB privat; **total WS 258,7 MB** (sebelum optimasi: Tauri 463,5 MB WS, Madify 516 MB WS). Memori privat total 524,5 MB dan **tidak** turun — penyebabnya proses GPU WebView2 yang me-reserve memori privat besar (318,7 MB) dan angkanya berfluktuasi antar-run (sebelumnya 408–510 MB). Penurunan WS terutama di renderer (~160 MB → ~100 MB). Ini satu kali ukur di satu mesin; bukan jaminan untuk perangkat lain.

### 24.5 Uji
- Shell Tauri di folder uji `D:\temp\opencode\tauri_shell_test` (Rushtify.exe + rushtify-engine.exe + web-ui): jendela dibuka → engine anak (PID 14832) menyala, `/api/ping` 200, `rushtify.db` terbuat di folder uji; jendela ditutup (`CloseMainWindow`) → shell keluar dan engine anak ikut berhenti.
- `node D:\temp\opencode\cdp_probe_min.mjs`, `cdp_mobile_queue.mjs`, `cdp_click_min.mjs`: semua exit 0, `CONSOLE_ERRORS []`, `FAILED_REQ []`, 0 error; layout 1440/1280/1024/390 dan mode dock antrean tetap normal.
- `node scripts\check_inline_scripts.mjs` lolos (blok 0 OK, 1 blok module); `node --check web-ui\player-core.js` OK; `cargo build --release` selesai tanpa error.
- Belum diuji: perilaku drag/dock Tauri di beberapa DPI, profil baru tanpa cache localStorage pada shell Tauri asli (probe memakai Chromium headless), dan pengukuran RAM berulang untuk memisahkan noise GPU WebView2.

---

## 25. Perbaikan Bug "Musik Tidak Mau Diputar" & Tabrakan UI

**Laporan:** "bug musik ga bisa ke play dan aneh ga mau ke play dan bug banyak ui tabrakan kaya play menu dkk tabrakan sama home dkk". Diuji langsung pada jendela Tauri asli lewat remote debugging WebView2 (`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333`, skrip `D:\temp\opencode\tauri_*.mjs`), bukan hanya Chromium headless.

### 25.1 Penyebab musik tidak mau diputar
- **`TypeError: player.resume is not a function`** di `handleTrackClick` (`web-ui/index.html`, cabang "lagu yang diklik = lagu aktif"): saat pemutar berhenti dengan trek aktif (mis. antrean tersimpan setelah app dibuka), mengklik kartu lagu itu memanggil `player.resume()` yang tidak ada di `PlayerCore`, sehingga muncul unhandled rejection dan lagu tidak berbunyi.
  - `web-ui/player-core.js`: ditambah `resume()` (lanjutkan lagu aktif; bila audio belum punya sumber, panggil `playTrack` ulang), `previous()` (alias `prev()`, dipakai Command Palette & daftar pintasan), `setVocalGain()` (alias `setVocalLevel()` untuk tombol redam vokal Studio), dan `savePlaylists()` (alias `saveLibraryData()` untuk impor playlist).
  - Pemindaian ulang semua panggilan `player.<metode>(` di `index.html` vs metode `PlayerCore` (`D:\temp\opencode\scan_player_methods.mjs`): 117 metode, tidak ada lagi yang hilang.
- **Modal onboarding menutupi beranda pada profil WebView baru.** Pindah shell Madify -> Tauri membuat data WebView2 baru sehingga flag `rushtify_onboarded` hilang; modal "Selamat Datang di Rushtify" (`z-index: 7000`) muncul di atas beranda dan menelan semua klik pada kartu lagu.
  - `web-ui/index.html`: onboarding hanya ditampilkan bila `/api/install` menyatakan belum ada data pengguna **dan** `/api/account` belum punya nama/akun tertaut. Bila database sudah berisi data nyata, flag `rushtify_onboarded` diisi otomatis dan modal tidak muncul. Instalasi benar-benar baru tetap mendapat onboarding.

### 25.2 Penyebab tabrakan UI
- **Aturan lama `body.sidebar-collapsed`** (`styles.css` bagian 15) membuat `.stage` selebar `100vw` sehingga menimpa panel antrean di desktop, memunculkan bottom nav mobile di atas dock, dan mengangkat dock ke `bottom: 68px`. Di `minimal.css` (blok desktop `@media (min-width: 1100px)`) aturan itu dinetralkan di bawah `html.minimal-skin`; layout kembali 3 kolom (sidebar + stage + antrean) dan dock tetap di dasar.
- **Ctrl+K membuka dua command palette sekaligus:** palette baru `#commandPaletteOverlay` dan palette lama `CommandPalette` (div `#commandPalette` yang di-append ke `body`). Kelas `.command-palette` lama di `styles.css` (`position: fixed; inset: 0; padding-top: 15vh`) menimpa panel palette baru sehingga kotaknya menjadi layar penuh menempel pojok kiri dan baris pencarian melayang.
  - `web-ui/styles.css`: aturan palette lama diganti nama menjadi `.command-palette-legacy`.
  - `web-ui/index.html`: palette lama memakai kelas `command-palette-legacy`, `CommandPalette.init()` tidak mendaftarkan listener Ctrl+K bila `#commandPaletteOverlay` ada, dan `toggle()` mendelegasikan ke `openCommandPalette()`/`closeCommandPalette()`.

### 25.3 Uji pada jendela Tauri asli (WebView2, 1280x820, DPR 1.25)
- Setelah perbaikan, reload tanpa flag onboarding: `onbShown=false`, `bdShown=false`; data pengguna di DB terdeteksi (`fresh:false`, `has_user_data:true`).
- Klik nyata (mouse event CDP) kartu "Ssidst..." saat pemutar berhenti: `isPlaying:true`, `readyState:4`, durasi 269 dtk, tanpa error.
- Alur putar (`tauri_play_flow_test.mjs`): klik "Paradise (Live)" -> berputar (durasi 332 dtk); Berikutnya -> "Sephia" berputar; Sebelumnya (>3 dtk) mengulang "Sephia" dari awal; tombol Putar menjeda; klik kartu aktif saat berhenti melanjutkan lagu (resume); Space menjeda. `logs: []`.
- Layout `sidebar-collapsed`: stage 0-940, antrean 940-1280, dock 0-1280 di y=732-820, bottom nav `display:none`. Lebar 1100/1360/1440 dengan sidebar diciutkan: `overlapStageQueue=false`. Lebar 1024: sidebar ciut memakai layout asli (dock melayang di atas bottom nav).
- Command palette: panel 660x620 di x=310,y=74 (tengah), `legacyExists=false`, Escape menutup.
- Menu "..." dock (popover 320x424 di x=942,y=308, z 5200, top adalah dirinya sendiri), menu klik kanan lagu (290x419, z 10001, backdrop 10000) tampil benar; Escape menutup menu klik kanan.
- Regresi headless (Chromium 1440/1280/1024/390): `cdp_probe_min` `errCount 0`, `FAILED_REQ []`; `cdp_mobile_queue` tanpa error; `cdp_click_min` alur klik normal. Satu-satunya log error berasal dari permintaan Google Translate publik (HTTP 429/ERR_FAILED) untuk fitur terjemahan lirik, bukan dari perubahan ini.
- Belum diuji: drag & drop dock di DPI berbeda, perangkat Android fisik.

### 25.4 Paket
- UI diperbarui di `web-ui/`, `dist/web-ui`, `android-app/app/src/main/assets/web`, dan `D:/temp/opencode/rushtify_pkg/rushtify_pkg/web-ui` (hash index.html `017A54D30D0E`, styles.css `835460293BFA`, player-core.js `192DA25BBE18`).
- `dist/Rushtify-Windows-Portable.zip` 10.846.773 byte (sha `06A0DFF7713D`); `dist/Rushtify-Android.apk` / `dist/rushtify.apk` 34.594.179 byte (sha `04631B568B22`), dibangun ulang dari aset baru.

## 26. Perbaikan Popup Login, Auto-Sinkron Setelah Login, Visualizer & Video Klip (MV)

**Laporan:** "popup login ga bisa dan ga daa dan saat login berhasil di backend auto ambil data dkk ga harus klik auto chace dan visualisasi video ga jalan dan banyak hal lainya ga jalan". Diuji pada jendela Tauri asli (WebView2, CDP port 9333) dan Chromium headless.

### 26.1 Popup login tidak pernah muncul di shell Tauri (akar masalah)
- Di Tauri 2, `window.open` ditangani `on_new_window`; nilai bawaannya `Deny` (`tauri-runtime-wry` -> `wry::NewWindowResponse::Deny`). `desktop-tauri/src/main.rs` sebelumnya tidak punya handler dan jendela `main` dibuat langsung dari `tauri.conf.json`, sehingga semua popup login (`#btnYtWebViewLogin` -> accounts.google.com, `#btnAutoCaptureClipboard`, Spotify OAuth PKCE, Last.fm) diam saja.
- Perbaikan di `desktop-tauri/src/main.rs` + `tauri.conf.json` (`"create": false` pada jendela `main`, `Cargo.toml` + `serde_json`):
  - Jendela utama dibangun di `setup` lewat `WebviewWindowBuilder::from_config(...).on_new_window(handle_new_window)`.
  - `handle_new_window`: URL login (accounts.google.com, accounts.youtube.com, music.youtube.com, accounts.spotify.com, last.fm) -> popup `WebviewWindowBuilder::new(app, "rushtify-popup-N", about:blank).window_features(features)` -> `NewWindowResponse::Create { window }` (berbagi cookie WebView2 dengan jendela utama). Tautan eksternal biasa -> dibuka di browser sistem (`rundll32 url.dll,FileProtocolHandler`) lalu `Deny`.
  - Popup Google/YouTube Music: `on_navigation` memantau; saat mencapai `music.youtube.com`/`youtube.com`, thread latar (0,7 dtk x maks 10) membaca `popup.cookies()`, menyusun header `name=value; ...` (domain youtube.com didahulukan, SAPISID/__Secure-3PAPISID dari google.com ikut, dedupe per nama), memverifikasi ada SAPISID + SID/HSID/SSID/LOGIN_INFO, lalu `main.eval("window.onNativeYtLogin && window.onNativeYtLogin(<json>)")` dan menutup popup. UI menyimpan cookie ke database, mengambil profil, dan sinkron otomatis. Bila belum login, popup dibiarkan terbuka.
  - Popup OAuth Spotify/Last.fm: `on_navigation` mengizinkan domain provider + loopback (`127.0.0.1`/`localhost`), domain asing dilempar ke browser sistem.
- Uji (`tauri_popup_test.mjs`): klik nyata pil akun -> `#btnAccGoogleLogin` membuka jendela popup "YouTube" berisi form login Google (8 input, "Sign in to continue to YouTube"); `#btnAccSpotifyLogin` membuka popup "Spotify" di accounts.spotify.com. Penangkapan cookie diuji dengan menyuntikkan cookie uji (SAPISID/__Secure-3PAPISID/SID/HSID/SSID) via CDP ke popup music.youtube.com lalu navigasi ulang: jendela utama menerima `window.onNativeYtLogin` berisi kelima cookie, popup tertutup otomatis; cookie uji lalu dihapus kembali dari profil (`tauri_cookie_cleanup.mjs`, `fakeValuesLeft: []`).
- Catatan uji: shell yang sedang berjalan ikut berhenti saat engine uji di-restart; shell dinyalakan ulang dan seluruh uji di atas dijalankan pada proses yang baru.

### 26.2 Data akun langsung diambil otomatis setelah login
- `web-ui/index.html` `AccountSessionManager`:
  - `connectGoogle()` non-silent (dipanggil `window.onNativeYtLogin` -> `connectGoogle(cookie)`): setelah `_applyDbPatch`, selalu memanggil `this.syncNow(true, { force: true, afterLogin: true })` (tidak lagi bergantung checkbox "Auto-Sync saat Login" maupun batas 6 jam `rushtify_playlists_synced_at`). `onSpotifyConnected` juga memanggil `syncNow(true, { force: true, afterLogin: true })` tanpa syarat.
  - `syncNow(silent, opts)`: `force` melewati throttle 6 jam; setelah `POST /api/account/playlists` dan `player.syncWithSqliteDb()` (yang memicu `rushtify:library-synced` -> render ulang Pilihan Cepat, beranda, personalisasi, trending, sidebar), selama `force`/`afterLogin` ditarik ulang pustaka dari SQLite; bila `player.settings.autoCacheFavorites` aktif, hingga 12 lagu favorit di-`cacheTrack()` berurutan di latar (berhenti bila pengaturan dimatikan) tanpa perlu menekan tombol apa pun.
  - Toast hasil impor playlist tetap muncul sekali setelah login (`afterLogin`), sedangkan sinkron otomatis biasa tetap senyap.
- Engine: `/api/video-search` kini punya cache (lihat 26.4); `/api/account/playlists` & `/api/account/google` paritas di `src/main.rs` dan `src/lib.rs` (Android) diverifikasi ada.
- Uji (`tauri_login_auto.mjs` di jendela Tauri, tanpa akun Google asli): patch `_applyDbPatch({google:{connected:true,cookie:'TESESI'}})` lalu `syncNow(true,{force:true,afterLogin:true})`: `POST /api/account/playlists` terkirim otomatis walau `silent`, diikuti `GET /api/db/favorites`, `/api/db/playlists`, `/api/db/history?limit=400`, playlist-tracks, `/api/trending`; `cacheCalls: 4` (4 favorit di DB uji otomatis masuk antrean cache); ret `true`. Jejak uji (localStorage) dibersihkan kembali.
- Belum diuji: login dengan akun Google/Spotify asli (tidak ada kredensial di lingkungan uji), termasuk balasan nyata `/api/account/playlists`.

### 26.3 Audio Visualizer selalu kosong
- **Akar masalah:** `AudioVisualizer.start()` membuat analyser sendiri lalu menyambungkannya hanya `if (player.masterGain) { ... }`; `PlayerCore` tidak punya `masterGain` (yang ada `gainNode` + `analyser` yang disambung ulang di `connectDspPipeline()` tiap ganti lagu). Akibatnya `dataArray` semua nol dan kanvas diam.
- Perbaikan (`web-ui/index.html`): `start()` resume `player.ctx` bila suspended, memakai `player.analyser` (fftSize minimal 1024, smoothing ikut sakelar; fallback buat analyser baru dari `player.gainNode` tanpa menyambungkannya ke destination agar audio tidak dobel), dan baru memulai loop animasi bila analyser + dataArray siap. Sakelar smoothing langsung mengubah `smoothingTimeConstant`.
- Uji (`tauri_vis4.mjs`, jendela Tauri, lagu "Paradise (Live)" sedang berbunyi): mode bars piksel tergambar 136.671 -> 149.806 dengan jumlah intensitas berubah (78,2 jt -> 87,5 jt) dalam 0,9 dtk; mode Waves, Circular, Bars semuanya berubah antar-frame; tanpa error konsol.

### 26.4 Video klip (MV) hitam / gagal
- **Akar masalah:** (a) `resolveYouTubeVideoId` membatalkan pencarian `/api/video-search` setelah 6,5 dtk; saat pencarian YouTube lambat (terukur 11-15 dtk), kode fallback memakai `track.id` yang sering video Topic yang diblokir embed (error 150) -> hitam; (b) fetch pencarian di penanganan error tidak punya timeout sehingga `_resolvingAlt` bisa macet; (c) `/api/video-search` tidak ada di `src/lib.rs` (engine Android) dan di desktop tidak di-cache; (d) pada uji sebelumnya video dipanggil tanpa gesture pengguna.
- Perbaikan:
  - `src/main.rs`: cache `/api/video-search` (kunci judul|artis|exclude_id; 30 menit untuk hasil berisi, 90 detik untuk hasil kosong, maks 400 entri).
  - `src/lib.rs`: menambah rute `/api/video-search` yang sama (filter judul cocok, buang Shorts < 90 dtk, skor video resmi, cache yang sama) — sebelumnya hanya ada di desktop.
  - `web-ui/index.html`: batas waktu `resolveYouTubeVideoId` 6,5 -> 15 dtk; fetch fallback error dan "Ganti Klip" memakai AbortController 15 dtk + toast gagal; refresh kandidat latar juga 15 dtk; toast "mencari video alternatif" dipindah agar tidak dobel.
- Uji (`tauri_mv_test3.mjs`, klik nyata `#btnOpenLyrics` -> `#btnLyricsWatchVideo` pada lagu "Paradise (Live)"): pada detik ~7 kandidat pertama (Coldplay - Paradise) dimuat; kandidat yang diblokir embed (150) dilewati otomatis 2 kali; detik ~11 klip embeddable mulai diputar, `infoDelivery.currentTime` maju 47 -> 57+ dtk, status pemutar berubah ke playing, screenshot `mv3_20s.png` menampilkan video (Coldplay - Paradise, 0:54/4:19) lengkap dengan subtitle terjemahan, tanpa banner fallback. Untuk lagu dengan klip pertama yang bisa di-embed, tidak ada lompatan kandidat.
- Catatan: ketersediaan embed ditentukan YouTube/label; bila semua kandidat diblokir, kartu fallback tampil (dengan tombol "Tonton di YouTube" yang kini membuka browser sistem lewat shell).

### 26.5 Belum tercakup / tindak lanjut
- "Banyak hal lainnya ga jalan" belum dirinci pengguna; temuan audit lama (panel diagnostik, Smart Playlists, sinkron lirik cloud, Collab lokal, sleep timer, dll.) belum dikerjakan di bagian ini.
- Klip video di Android belum diuji di perangkat; rute `/api/video-search` kini tersedia di engine Android.

### 26.6 Paket & build
- Engine desktop: `cargo build --release --offline` -> `D:/cargo/target/release/rushtify.exe` (19.027.447 byte, sha `0BDE4C4DE8DC`) disalin ke `dist/rushtify-engine.exe`; shell Tauri: `cargo build --release --offline` di `desktop-tauri` -> `dist/Rushtify.exe` (9.264.128 byte, sha `822F0F191661`).
- Android: `cargo build --release --lib --target aarch64-linux-android / x86_64-linux-android --offline` dengan PATH NDK `D:/AndroidSdk/ndk/29.0.14206865/toolchains/llvm/prebuilt/windows-x86_64/bin` (clang.exe untuk cc-rs) -> `librushtify.so` (arm64-v8a 12.391.080 byte sha `1FBDA3329A48`, x86_64 12.375.208 byte sha `5D7D7BEDB108`) disalin ke `jniLibs/`; `gradlew.bat clean assembleDebug --offline` -> APK 34.402.801 byte (build inkremental tanpa `clean` sempat menyisakan celah ~12 MB di dalam arsip APK sehingga ukurannya 46,7 MB; build bersih memperbaikinya).
- UI `index.html` (sha `8ACBF3799B8E`, 1.108.070 byte) disebar ke `web-ui/`, `dist/web-ui`, `android-app/app/src/main/assets/web`, `D:/temp/opencode/rushtify_pkg/rushtify_pkg/web-ui`.
- `dist/Rushtify-Windows-Portable.zip`: 10.862.937 byte (sha `BBCFCD14D2A8`); `dist/Rushtify-Android.apk` & `dist/rushtify.apk`: 34.402.801 byte (sha `63A12E68EB02`).
- Regresi headless setelah perubahan: `cdp_probe_min` 1440x900 & 1280x820 `errCount 0` (hanya log Google Translate 429/ERR_FAILED), `cdp_mobile_queue` tanpa error, `cdp_click_min` alur klik normal; `check_inline_scripts.mjs` 1/1 lolos; `node --check player-core.js` OK.

## 27. Validasi login Google + sinkronisasi pustaka YouTube Music (playlist, lagu disukai, album) + badge profil

**Keluhan pengguna:** "ko masih tetep ya udah coba login musik ga singron dan daftar musik album dkk icon nama dkk ga singron."

### 27.1 Akar masalah
- Database utama (root `rushtify.db`, key `settings` `account:google`) menyimpan `{"connected":true,"connected_at":1798031487286,"cookie":"night-bush-pilot","profile_resolved":false}`. Nilai `night-bush-pilot` adalah frasa acak 3 kata (bukan header cookie: tanpa `=`/`;`), kemungkinan tersimpan lewat jalur clipboard/input manual lama (jalur yang sama dulu menerima teks apa pun, bahkan hanya **nilai** `SAPISID` tanpa nama cookie) atau dari clipboard yang kebetulan berisi frasa tersebut.
- `/api/account/google` tidak memvalidasi apa pun: string non-kosong apa pun disimpan, dibalas `ok:true, connected:true, profile_resolved:false`. UI menutup modal dan menganggap akun terhubung, padahal cookie itu tidak bisa dipakai `SAPISIDHASH` → profil gagal, pustaka gagal diimpor. `/api/account` (GET) juga menampilkan entri itu sebagai `connected:true`. Di database: `playlists` 2 (bukan hasil impor YT), `playlist_tracks` 0.
- Selain itu `/api/account/playlists` hanya mengimpor playlist milik akun (maks 8), belum pernah menarik Lagu yang Disukai, Lagu di Pustaka, maupun album pustaka — jadi "daftar musik album dkk" memang belum pernah ikut sinkron.
- `renderBadges` menganggap cookie terhubung bila panjangnya > 12 karakter atau mengandung teks `SAPISID` di mana saja, sehingga frasa acak pun tampil "Terhubung".

### 27.2 Perbaikan backend (paritas `src/main.rs` & `src/lib.rs`)
- `innertube::looks_like_yt_session(cookie)` (`src/innertube.rs`, dekat `fetch_ytmusic_account`): valid bila panjang ≥ 24, tanpa baris baru, punya `SAPISID`/`__Secure-3PAPISID` **dan** salah satu `SID`/`HSID`/`SSID`/`LOGIN_INFO` (format `nama=nilai` dipisah `;`). Unit test `rejects_non_cookie_text_but_accepts_full_session`.
- `POST /api/account/google`: cookie baru yang tidak lolos → `400 {ok:false,error:"invalid_cookie",message:...}` sebelum menyentuh database. Cookie baru yang formatnya benar tetapi `fetch_ytmusic_account` gagal (sesi kedaluwarsa/palsu) → `400 {ok:false,error:"session_rejected",message:...}` dan tidak disimpan. Hanya sesi yang terbukti diterima Google yang disimpan; `profile_resolved:true` + nama/email/avatar/handle/channel_id.
- `GET /api/account`: entri `account:google` dengan `profile_resolved:false` dan cookie yang tidak lolos `looks_like_yt_session` dianggap rusak → dihapus dari `settings` dan dikembalikan `google:null` (pengguna otomatis diminta login ulang). Entri yang sudah pernah terbaca profilnya tidak dihapus.
- `fetch_ytmusic_account` & `ytmusic_cookie_browse`: ditambah timeout 12 dtk per permintaan agar login tidak menggantung.
- `innertube.rs`:
  - `fetch_ytmusic_library_playlists`: batas dinaikkan 8 → 12 playlist.
  - `fetch_ytmusic_liked_songs` (playlist `VLLM`), `fetch_ytmusic_library_songs` (`FEmusic_liked_videos`, maks 200 lagu), `collect_track_rows`/`rows_to_tracks` (kumpulkan `musicResponsiveListItemRenderer` dari `musicShelfRenderer`/`musicPlaylistShelfRenderer` di pohon JSON).
  - `fetch_ytmusic_library_albums` (`FEmusic_liked_albums`; hanya item dengan `browseId` berawalan `MPRE`, judul + artis + cover; unit test `parses_library_albums_and_album_tracks`), `fetch_ytmusic_album_tracks` (`browseId MPRE...`, maks 120 lagu).
  - `import_ytmusic_library(client, db, cookie)`: menjalankan playlist, lagu disukai, lagu pustaka, dan daftar album secara paralel (`tokio::spawn`); album diambil maks 10. Tiap koleksi disimpan lewat `store_imported_collection`: `upsert_external_playlist` + `clear_playlist_tracks` + `add_playlist_track` (ID `yt_<playlist>`, `yt_LM` "Lagu yang Disukai", `yt_lib_songs` "Lagu di Pustaka", `yt_album_<MPRE...>` "Album: <judul>") sehingga sinkron ulang mengganti isi, tidak menggandakan. Mengembalikan `{ok, imported:[{id,name,kind,tracks}], albums, total_tracks}`.
- `src/db.rs`: `clear_playlist_tracks(playlist_id)`.
- `POST /api/account/playlists` (main.rs & lib.rs) memanggil `import_ytmusic_library`; `ok` = `looks_like_yt_session(cookie)`; tanpa sesi → `{ok:false,error:"not_connected",imported:[]}`.

### 27.3 Perbaikan frontend (`web-ui/index.html`)
- `looksLikeYtSessionCookie` + `YT_COOKIE_HINT`: tombol clipboard & simpan cookie manual hanya menerima cookie sesi lengkap; **tidak lagi** memotong hanya nilai `SAPISID` (nilai token saja tidak cukup untuk SAPISIDHASH dan tidak bisa dianggap login) dan tidak menyimpan teks sembarang. Clipboard kosong/tidak valid → toast panduan, tidak memanggil backend.
- `AccountSessionManager.connectGoogle`: tolak cookie tidak valid di klien sebelum POST (toast "Login belum berhasil: ..."); bila backend menolak (`ok:false`), cookie di pengaturan pemutar dikosongkan, modal tidak ditutup, toast "Login gagal: <message>"; bila sukses → `_applyDbPatch`, toast nama akun, tutup modal, `await syncNow(true,{force:true,afterLogin:true})`, tawarkan restart.
- `applyAccount`: bila database tidak lagi menganggap Google terhubung, cookie non-sesi yang tersisa di pengaturan pemutar dibersihkan supaya badge tidak menampilkan "Terhubung" (data pengguna lain tidak disentuh).
- `renderBadges`: `hasGoogle` memakai aturan cookie sesi lengkap (≥ 24 karakter + `SAPISID`/`__Secure-3PAPISID` + `SID`/`HSID`/`SSID`/`LOGIN_INFO`), bukan "panjang > 12".
- `syncNow`: setelah impor, toast ringkasan `Pustaka YouTube Music diimpor: N playlist, M album, X lagu.`; bila daftar kosong setelah login → toast informasi; bila `ok:false` karena sesi ditolak → toast "Sesi YouTube Music ditolak — silakan login ulang...". Impor 0 koleksi tetap menarik ulang SQLite (favorit/riwayat) lewat `force`.
- Listener `rushtify:library-synced`: selain beranda, sidebar playlist, dan favorit, kini juga merender ulang `view-playlist` yang sedang terbuka (bila `currentSelectedPlaylistId` masih ada) supaya daftar lagu playlist/album hasil impor langsung tampil tanpa klik ulang.

### 27.4 Pengujian
- `cargo test --release --lib --offline`: **9 lulus, 0 gagal** (termasuk `rejects_non_cookie_text_but_accepts_full_session`, `parses_library_albums_and_album_tracks`, test playlist & akun lama).
- Backend nyata (engine `dist`, DB root): sebelum perbaikan `GET /api/account` → `google.connected:true` cookie `night-bush-pilot`; sesudah → `{"display_name":"Pengguna","google":null,...}` (entri rusak dibersihkan dari `settings`). `POST /api/account/google {"cookie":"night-bush-pilot"}` → **400** `invalid_cookie`; `POST {"cookie":"SAPISID=...; __Secure-3PAPISID=...; SID=...; HSID=...; SSID=...; LOGIN_INFO=..."}` (format lengkap, palsu) → **400** `session_rejected`; `GET /api/account` tetap `google:null`; `POST /api/account/playlists {}` tanpa sesi → `{"error":"not_connected","imported":[],"ok":false}`.
- UI nyata (Tauri shell `tauri_shell_test`, CDP 9333, skrip `tauri_login_guard.mjs` → `login_guard.txt`): mulai dengan `google:null` → status `"Belum Login"`, `ytCookie:""`; `connectGoogle('night-bush-pilot')` → `null`, cookie tetap kosong, modal tetap terbuka, toast "Login belum berhasil: data yang diterima bukan cookie sesi YouTube Music lengkap..."; tidak ada error konsol (`logs: []`).
- `node scripts/check_inline_scripts.mjs`: 1/1 blok lolos (810.537 byte).
- **Belum diuji**: login dengan akun Google asli (tidak ada kredensial di lingkungan) dan impor pustaka nyata dari akun tersebut; parser impor hanya diuji dengan JSON contoh struktur YT Music. Karena itu hasil impor nyata (jumlah playlist/lagu disukai/album) belum terverifikasi.
- Catatan lingkungan: saat build, ada sesi lain yang mengompilasi proyek `night-bush-pilot` di `D:\cargo\target` yang sama sehingga `cargo` sempat menunggu lock ±8 menit; build akhir tetap sukses.

### 27.5 Paket & build
- Engine desktop: `cargo build --release --offline` → `D:/cargo/target/release/rushtify.exe` 19.119.395 byte sha `AF0F01DE3EAD` disalin ke `dist/rushtify-engine.exe`, `D:/temp/opencode/rushtify_pkg/rushtify_pkg/`, dan `tauri_shell_test/`. Shell Tauri `dist/Rushtify.exe` tidak berubah (9.264.128 byte sha `822F0F191661`).
- Android: `librushtify.so` arm64-v8a 12.503.896 byte sha `5E1F6DD52818`, x86_64 12.475.128 byte sha `E0621F977392` disalin ke `jniLibs/`; `gradlew.bat clean assembleDebug --offline` → `app-debug.apk` 34.618.837 byte sha `BC8C104B480B` (BUILD SUCCESSFUL), disalin ke `dist/Rushtify-Android.apk` & `dist/rushtify.apk`.
- UI `index.html` 1.112.173 byte sha `9E3BC0FAE00B` identik di `web-ui/`, `dist/web-ui`, `android-app/app/src/main/assets/web`, `D:/temp/opencode/rushtify_pkg/rushtify_pkg/web-ui`.
- `dist/Rushtify-Windows-Portable.zip` 10.885.522 byte sha `6BF3160E7101` (berisi shell, engine baru, web-ui baru).
- Engine uji dinyalakan ulang dari `dist` setelah pengujian Tauri (DB root utuh, `account:google` sudah bersih).

---

## 28. Toolbar Ringkas (Menu Titik Tiga), Akun di Pojok Kanan, dan User Settings

### 28.1 Perubahan UI
- **Toolbar atas kini hanya berisi pencarian + satu tombol titik tiga + pill akun.** Semua tombol fitur lama (Mode Akor, Tanya AI, Play Alat Musik, Room Party, Lirik AMLL, Equalizer, Sleep Timer, Perintah Cepat Ctrl+K, Pintasan Keyboard, Pengaturan) dipindah ke menu `#topMoreMenu` (10 item `button.top-more-item[data-top-target]`), dibuka dari `#btnTopMoreMenu` (ikon 3 titik vertikal, `aria-controls="topMoreMenu"`, `aria-expanded`). Tombol aslinya tetap ada di DOM di dalam `#topMoreOriginals[hidden]` sehingga pemanggil lama (`getElementById(...).click()`, pintasan keyboard, modul lain) tetap berfungsi.
- **Pill akun di pojok kanan atas** (`#btnTopAccountPill`): avatar `#topAccountAvatar` + label `#topAccountPillLabel` ("Masuk" saat belum login, atau nama akun/Google/Spotify setelah login). Tombol akun lama yang dulu di tengah dihapus. Klik pill membuka modal akun (`openRushtifyAccountModal`).
- **Menu titik tiga** diangkat ke `<body>` saat dimuat (karena `.top-toolbar`/`.stage` ber-`overflow:hidden`), `position: fixed`, `z-index: 4500`, posisi `left/top` dihitung dari rect tombol dan di-clamp ke viewport. Menutup saat: pilih item (lalu memanggil `.click()` tombol target), klik luar, Escape (fokus kembali ke tombol), resize, atau scroll halaman (kecuali scroll di dalam menu).
- **Kartu "User Settings"** (`#settingsUserCard`) di bagian atas halaman Pengaturan: avatar besar `#settingsUserAvatar`, nama `#settingsUserName`, badge status `#settingsUserBadge` (Terhubung / Belum Login), meta `#settingsUserMeta` (`ID Sync: <id> · <email> · Google / YouTube Music tersinkron otomatis` atau Spotify atau belum terhubung), input nickname `#inputSettingsNickname` (maks 40, simpan via `#btnSaveSettingsNickname` atau Enter → `setDisplayName` → `POST /api/account/profile`, server menyimpan `account:display_name`), tombol `#btnSettingsGoogleLogin` (memicu `#btnYtWebViewLogin` → popup login), `#btnSettingsSyncNow` (sinkron sekarang), `#btnSettingsOpenAccount` (modal akun), `#btnSettingsLogout` (keluar).
- **Logout (`logoutAll`)**: `DELETE /api/account` (server menghapus `account:google`, `account:spotify`, `account:display_name`), lalu mengosongkan cookie/token Spotify, localStorage akun (`rushtify_account_avatar`, `rushtify_google_*`, `rushtify_spotify_*`, `rushtify_account_name`), input akun/nickname/cookie, penanda sinkron; `renderBadges()` mengembalikan kartu modal & pill ke "Belum Login"/"Masuk". `rushtify_sync_id` (ID perangkat) sengaja dipertahankan.
- Label toast tombol login: "Selesaikan login di jendela yang terbuka. Setelah berhasil, sesi, profil, playlist, lagu disukai, dan album diambil otomatis."
- CSS: blok akhir `web-ui/styles.css` (penanda "TOP BAR: Menu titik tiga (semua fitur)") dan `web-ui/minimal.css` (penanda "PILL AKUN DI POJOK KANAN ATAS: avatar + nama akun") — aturan pill juga mengalahkan aturan penyembunyi label lama di ≤1520px agar avatar + nama tetap tampil di kulit klasik maupun minimalis. Di ≤768px pill menjadi lingkaran 34px.

### 28.2 Hasil uji
- Sintaks JS: `node scripts/check_inline_scripts.mjs` → 1/1 blok module lolos (813.771 byte); 4 script biasa lolos (`check_plain_scripts.mjs`).
- Uji UI di shell Tauri asli (CDP 9333, `tauri_topbar_test.mjs` → `topbar_test.txt`, screenshot `shots_topbar_*.png`):
  - 1440×900 kulit minimalis: pill `R Masuk` 92×36 di ujung kanan toolbar (kanan=1072 saat drawer antrean terbuka), tombol titik tiga 34×36, 10 tombol asli tersembunyi, pencarian 380px; menu tertutup saat awal.
  - Kulit klasik (class `minimal-skin` dilepas): toolbarRight 1432, pill x=1308..1416 lebar 108×36, avatar 28px tampil, label "Masuk" tampil, pencarian 440px.
  - Buka menu: rect 248×379 (x=724, y=58) di dalam viewport, 10 item, semua target ada; klik "Pintasan Keyboard" → menu tertutup, `modalShortcuts` terbuka; klik "Pengaturan" → `view-settings` aktif dan `#settingsUserCard` tampil 774×281 dengan 5 tombol (tinggi 31).
  - Simpan nickname "Rusel Uji" → server `display_name` "Rusel Uji", localStorage `rushtify_account_name` "Rusel Uji", `#settingsUserName`/`#sidebarAccountName` ikut berubah, input terisi, toast `Profil "Rusel Uji" disimpan di database`.
  - Logout → server `google:null, spotify:null, display_name:""`, localStorage akun bersih (sisa `rushtify_sync_id`), `ytCookie:""`, input nickname kosong, kartu/modal/pill kembali "Belum Login"/"Masuk".
  - Mobile 390×844: `mobile-top-bar` 390×46, `scrollWidth` 390, kartu User Settings tetap tampil (screenshot `shots_topbar_mobile_settings.png`); error konsol `[]`.
- Regresi terhadap engine `dist` yang berjalan (CDP headless): `cdp_probe_min.mjs 1440,900 1280,820` → `errCount 0`, `docScrollW` = lebar viewport; `cdp_mobile_queue.mjs` → drawer antrean buka (x=0, w=390, fixed) dan tutup rapi; `cdp_click_min.mjs` → lipat/buka antrean, klik di luar, navigasi grafik & pengaturan OK (error konsol hanya fetch Google Translate eksternal yang gagal di lingkungan offline/headless). Catatan: menjalankan dua probe sekaligus gagal karena profil Chrome headless yang sama dipakai bersamaan — jalankan berurutan.
- **Login Google nyata (berhasil)**: popup login di shell `dist/Rushtify.exe` dibuka dari pill akun → modal → tombol login Google; email diisi lewat `login_hint`; pengguna mengetik kata sandi sendiri di popup dan menyelesaikan verifikasi Google (selfie). Begitu popup mencapai YouTube Music, shell menangkap cookie sesi → `window.onNativeYtLogin` → `connectGoogle` → `syncNow(true,{force:true,afterLogin:true})` **tanpa klik manual**. Hasil: `GET /api/account` → `google.connected:true`, `name:"Akugak Tau"`, `handle:"@AkugakTau-n1k"`, `email:"akugakt6@gmail.com"`, `profile_resolved:true`, avatar `yt3.ggpht.com`; `GET /api/account/playlists` → `ok:true`, `total_tracks:79` (Musik yang Disukai 20, songs 19, Lagu yang Disukai 20, Lagu di Pustaka 20; pembersih entri ganda menghapus `yt_LM` duplikat dari daftar impor). DB root: `playlist_tracks` 59 baris untuk `yt_LM` (20), `yt_PLSiY6jzs7kA8c0StWMR_TEOdODKqY2Hdu` ("songs", 19), `yt_lib_songs` (20); `settings` menyimpan `account:google` (3.803 byte). UI setelah shell dinyalakan ulang: pill kanan atas "Akugak Tau" + foto (123×36 pada jendela 1280×820), kartu User Settings nama "Akugak Tau" badge "Terhubung" meta `ID Sync: RUSH-9HQC-8AGH · akugakt6@gmail.com · Google / YouTube Music tersinkron otomatis`, modal akun "Akugak Tau · akugakt6@gmail.com · Google Terhubung", sidebar memuat playlist nyata dengan jumlah lagu (20/19/20), `player.playlists` berisi ketiga playlist nyata; error konsol `[]`.
- **Perbaikan email & nickname**: `account_menu` YouTube Music ternyata tidak memuat email untuk akun brand channel ini; `fetch_ytmusic_account` (src/innertube.rs) kini, bila `profile.email` kosong, memanggil `account/accounts_list` dan membaca `googleAccountHeaderRenderer.email.runs[0].text` lewat `find_account_email` (unit test `finds_email_in_accounts_list`; `cargo test --release --lib --offline` → 10 passed). `POST /api/account/google {}` memaksa refresh profil → `email:akugakt6@gmail.com` tersimpan dan tampil di UI. Bila `display_name` masih kosong/generik "Pengguna" dan akun terhubung, kolom nickname di kartu User Settings diisi nama akun Google/Spotify (tidak ditulis ke DB sampai pengguna menekan Simpan).

### 28.3 Paket & build
- Frontend disajikan engine dari `dist/web-ui` di disk. Hash `index.html` `C5229D014AD8` (1.126.155 byte; setelah perbaikan nickname), `styles.css` `C61A56B7A141`, `minimal.css` `95A07C8491CF` — identik di 5 lokasi: `web-ui/`, `dist/web-ui/`, `android-app/app/src/main/assets/web/`, `D:/temp/opencode/rushtify_pkg/rushtify_pkg/web-ui/`, `D:/temp/opencode/tauri_shell_test/web-ui/`. Sintaks: 1/1 blok module lolos (814.008 byte), 4 script biasa lolos.
- Engine desktop dibangun ulang karena perbaikan email di `src/innertube.rs`: `cargo build --release --offline` → `rushtify.exe` 19.140.677 byte sha `D546B92C3D0B`, disalin ke `dist/rushtify-engine.exe`, `D:/temp/opencode/rushtify_pkg/rushtify_pkg/`, dan `D:/temp/opencode/tauri_shell_test/`. Shell `dist/Rushtify.exe` tidak berubah (9.264.128 byte sha `822F0F191661`).
- Android: library dibangun ulang dengan sumber yang sama (`cargo build --release --lib --target aarch64-linux-android` 1m 35s → `librushtify.so` 12.513.872 byte sha `7E360FABD396`; `x86_64-linux-android` 1m 39s → 12.484.048 byte sha `91355A763B61`), disalin ke `jniLibs/arm64-v8a/` dan `jniLibs/x86_64/`; `gradlew.bat clean assembleDebug --offline` → BUILD SUCCESSFUL in 2m 50s, `app-debug.apk` 34.632.913 byte sha `C7B996E066B3` disalin ke `dist/Rushtify-Android.apk` & `dist/rushtify.apk`.
- `dist/Rushtify-Windows-Portable.zip` dibuat ulang setelah engine baru: 10.894.667 byte sha `7D9E762DD1C0` (shell, engine sha `D546B92C3D0B`, web-ui sha `C5229D014AD8`).

## 29. Kunci Aplikasi (PIN), Anti-Sabotase, Kontrol Lirik, dan Hardening Akun

### 29.1 Ringkasan
- **Kontrol pemutar di overlay lirik**: tombol sebelumnya/putar-jeda/berikutnya (`btnLyricsPrev`, `btnLyricsPlay`, `btnLyricsNext`) selalu tampil di overlay (termasuk kulit minimalis); tombol antrean (`btnLyricsQueue`) tetap membuka/menutup panel antrean.
- **Kunci Aplikasi (AppLock)** di Pengaturan → blok KEAMANAN APLIKASI: aktifkan PIN 4–12 angka, badge status (Kunci Nonaktif / Kunci Aktif / Segel Rusak), tombol **Ubah PIN**, **Kunci Sekarang** (mengunci tanpa mematikan PIN), **Matikan Kunci**, **Lupa PIN?** (reset + keluar akun), dan **Keamanan Akun Google** (tautan ke `https://myaccount.google.com/security`).
- **Layar kunci** menutupi seluruh UI saat terkunci (memuat ulang halaman tetap terkunci). Saat terkunci, frontend menghapus cache profil & data akun di `localStorage`; setelah PIN benar baru dimuat ulang dari engine.
- **Kunci Sekarang**: mengosongkan bukti buka kunci di memori dan langsung menampilkan layar kunci; PIN & hash tidak berubah.

### 29.2 Mesin kunci & anti-sabotase (`src/security.rs`)
- PIN tidak pernah disimpan; hanya hash PBKDF2-HMAC-SHA256 (SHA-256 dari WebCrypto browser) yang dikirim/dicek; `GET /api/security/lock` tidak pernah mengirim `hash`.
- Kunci disimpan sebagai 3 key di tabel `settings`: `security:lock` (JSON `{"v":1,"salt","hash","iterations"}`; salt hex 16–64, hash 64 hex, iterasi 10.000–2.000.000), `security:lock_armed`, `security:lock_seal`. Segel = `sha256_hex("rushtify-lock-seal-v1|" + lock_json)`, dicocokkan dengan key DB dan file penanda `.rushtify-lock-guard` di folder DB.
- `LockState::Disabled / Enabled / Tampered`. Kombinasi parsial (mis. `lock` dihapus tapi `armed` tinggal), segel berbeda, penanda hilang/berbeda, atau semua key kunci hilang padahal penanda masih ada → **Tampered**: engine menulis `security:lock_tamper_notice = "1"`, membersihkan key kunci, dan me-wipe sesi akun (cookie/token sesi dihapus dari DB, akun otomatis keluar).
- **Peringatan sabotase andal**: `GET /api/security/lock` dan `GET /api/account` melaporkan `tampered:true` selama notice aktif (tidak lagi habis dikonsumsi satu endpoint lebih dulu — mengatasi race saat load). Notice dibersihkan oleh `ack_tamper` (frontend saat pengguna menekan "Mengerti" di dialog "Keamanan Aplikasi Diubah"), `enable`, `disable`, atau `reset`.
- **API `/api/security/lock`**: `GET` → `{ok, enabled, tampered[, salt, iterations]}`; `POST enable {salt, hash, iterations[, current_hash]}`; `POST verify {hash}` → 200 `verified` / 403 `wrong_pin` (jeda 200 ms); `POST disable {hash}`; `POST reset` → `{account_cleared:true}` + wipe akun; `POST ack_tamper` → `{ok:true, tampered:false}`; metode lain 405; action tak dikenal 400.
- **Proteksi API akun saat terkunci**: saat lock `Enabled`, semua `/api/account*` wajib header `X-Rushtify-Lock-Hash` yang cocok dengan hash tersimpan. Tanpa header/salah → `403 {ok:false, error:"locked", locked:true}` (kecuali `GET /api/account` yang diizinkan tetapi hanya mengembalikan status terkunci tanpa data akun). Ini memutus akses data akun meski PIN belum dimasukkan.
- **Guard Origin** (`origin_allowed`): menolak `Origin` kosong/"null" untuk permintaan lintas asal; origin non-HTTP khusus shell (Tauri `tauri://localhost`, `http://tauri.localhost`, `https://tauri.localhost`, `http://appassets.androidplatform.net`) diizinkan; origin HTTP wajib cocok host dengan header `Host` dan berupa `localhost`/loopback/privat/link-local. Hanya aktif bila header `Origin` dikirim.
- **Redaksi data sensitif**: entri akun yang dikembalikan API tidak pernah memuat `cookie`/token/password/secret/api_key — hanya penanda `has_cookie`/`has_token`.

### 29.3 Batas jujur (bukan klaim berlebih)
- Aplikasi **tidak dapat memblokir akun Google di server Google**. Yang bisa dilakukan: memutus sesi lokal, menghapus kredensial tersimpan, dan menolak akses API akun saat terkunci. Bila HP/akun diduga dibobol, pengguna tetap harus memakai "Keluar dari semua perangkat" dan memeriksa keamanan di `https://myaccount.google.com/security`.
- Penyerang dengan akses tulis penuh ke folder data yang menghapus **semua** key kunci + file penanda `.rushtify-lock-guard` (atau menghapus DB) akan membuat aplikasi tampak seperti belum pernah dikunci — kondisi ini tidak terdeteksi. Sebaliknya, menghapus sebagian, mengubah, atau hanya menghapus penanda akan terdeteksi sebagai `Tampered`.
- PIN bersifat lokal 4–12 angka; bukan otentikasi biometrik dan bukan pengganti kunci layar perangkat.

### 29.4 Hasil uji
- `cargo test --release --lib --offline` → **18 passed** (unit test `security.rs`: seal, kombinasi parsial, tamper notice, origin, redaksi).
- Uji API keamanan (`test_lock_api.mjs`, engine temp + salinan DB): **69 lulus, 0 gagal** — siklus enable/verify/disable/reset, header bukti kunci, wipe akun, tamper persisten + `ack_tamper`, urutan `GET /api/account` lebih dulu dari `GET /api/security/lock`, cookie tidak pernah muncul di respons.
- Uji UI kunci + lirik (`lock_ui_test.mjs`, headless Chrome CDP): **69 lulus, 0 gagal** — layar kunci, PIN salah/benar, Kunci Sekarang, ubah PIN, lupa PIN → reset & akun keluar, badge "Segel Rusak", dialog sabotase + "Mengerti", kontrol lirik. Screenshot: `lock_screen.png`, `tamper_screen.png`, `settings_security.png`.
- Sapu endpoint (`api_sweep.mjs`): **60 ok, 0 bermasalah** — semua GET, OPTIONS/HEAD, path traversal (`/../rushtify.db`, `%2e%2e`, `..%2f..%2fWindows%2fwin.ini` → 404), JSON rusak, parameter aneh; tidak ada 500/panic di `engine.log`.
- Sapu fitur UI (`ui_sweep.mjs`): **43 lulus, 0 gagal**, `CONSOLE_ERRORS_TOTAL 0`, `BADREQ_TOTAL 0` — kulit minimalis, 18 view (`home, search, charts, radio, downloads, favorites, history, guess, local, statistics, smart-playlists, lastfm, themes, widgets, offline, visualizer, collab, settings`), Tebak Lagu, Musik Lokal, Pengaturan (blok keamanan, badge, link Google Security), Equalizer, Room Party, Sleep Timer, antrean docked + lipat/buka, pencarian "Coldplay" (20 hasil), tema, overlay lirik, mobile 390×844 (tanpa overflow, navigasi bawah berpindah view).
- Uji interaksi tambahan (`ui_interact.mjs`): **11 lulus, 0 gagal** — Ctrl+K command palette buka/tutup Escape, slider EQ & preset Bass Boost mengubah band lalu dikembalikan Flat, Tebak Lagu mulai ronde (4 pilihan jawaban, klip siap ~2,8 dtk, status "Dengarkan potongannya…", putar ulang/petunjuk/lewati aktif), impor file WAV nyata ke Musik Lokal lalu diputar (dek menampilkan judul/artis), ganti preset tema lalu kembali dengan kulit minimalis tetap.
- Catatan: commit SQLite/fsync di mesin uji lambat (>1,5 dtk) dan PBKDF2 headless ~33 ms, sehingga tes UI memakai polling status sibuk, bukan jeda tetap.

### 29.5 Paket & build (rilis ini)
- `web-ui/index.html` 1.157.333 byte sha `E1CD324A5D3F`, `web-ui/styles.css` 459.735 byte sha `62D27D62BFBB` — identik di 5 lokasi: `web-ui/`, `dist/web-ui/`, `android-app/app/src/main/assets/web/`, `D:/temp/opencode/rushtify_pkg/rushtify_pkg/web-ui/`, `D:/temp/opencode/tauri_shell_test/web-ui/`.
- Engine desktop: `cargo build --release --offline` → `rushtify.exe` 19.238.421 byte sha `517C20EF09D1`, disalin ke `dist/rushtify-engine.exe`, `rushtify_pkg/rushtify_pkg/`, dan `tauri_shell_test/`. Shell `dist/Rushtify.exe` tidak berubah (9.264.128 byte sha `822F0F191661`).
- Android: `librushtify.so` arm64 12.584.064 byte & x86_64 12.555.552 byte dari sumber yang sama, disalin ke `jniLibs/`; `gradlew.bat clean assembleDebug --offline` → BUILD SUCCESSFUL in 1m 6s; `app-debug.apk` 34.796.725 byte sha `A655143CB773` disalin ke `dist/Rushtify-Android.apk` & `dist/rushtify.apk`.
- `dist/Rushtify-Windows-Portable.zip` dibuat ulang: 10.930.203 byte sha `4B0A32ABB13A` (25 entri; shell `822F0F191661`, engine `517C20EF09D1`, `web-ui` 21 file dengan index `E1CD324A5D3F`).
- Temuan audit lama yang belum dikerjakan tetap dicatat terpisah (di luar cakupan permintaan kunci/keamanan akun): `GET /api/diagnostics`, Smart Playlists/Last.fm/`/api/lyrics/sync-cloud`/Collab lokal lanjutan, `#btnDockVideo` tersembunyi di kulit minimalis, kunci `rushtify_provider` vs `rushtune_provider`, penerusan POST body besar di proxy Android, fallback `handleStandaloneApi`, `restartApp`, hardening timeout, dan video embed YouTube error 150/101.
## 30. Audit Endpoint, Last.fm, Smart Playlist, Sinkron Lirik, Diagnostics & Paritas Android

### 30.1 Ringkasan
- **Audit endpoint UI vs engine**: dipindai 64 panggilan API dari `web-ui/` terhadap `src/main.rs` dan `src/lib.rs`. Tidak ada lagi route yang hanya ada di desktop (selisih MAIN-ONLY/LIB-ONLY = 0) dan tidak ada panggilan UI yang hilang di library Android. 22 route yang sebelumnya hanya ada di desktop dipindahkan ke `src/lib.rs` (handler diduplikasi karena binary dan library crate terpisah).
- **Paritas Android** (`src/lib.rs`): `/api/lastfm/*`, `/api/ai/smart-playlist`, `/api/lyrics/sync-cloud`, `/api/diagnostics`, `/api/install`, `/api/chords`, `/api/proxy-image`, `/api/translate`, `/api/community-playlists`, `/api/providers/status`, `/api/spotify/playlist`, `/api/downloads*`, `/api/lyrics/providers|candidates|custom`, `/api/user-data/track-speed*`, dan `/api/stems/*` kini tersedia di kedua engine. Perbedaan yang disengaja di Android: `/api/install` hanya mengembalikan `{status, fresh, has_user_data, platform:"android", version}` (tanpa path DB/install ID), dan `/api/stems/separate` langsung mengembalikan `ready_dsp` karena Android memakai pemisahan DSP realtime (tanpa Python/HTDemucs); `/api/stems/status` tetap membaca folder.
- **Last.fm (kredensial milik pengguna)**: view **Last.fm Scrobbling** menerima API key + shared secret 32 karakter heksadesimal buatan pengguna sendiri (dari `last.fm/api/account/create`), tombol **Simpan Kredensial**, **Hubungkan Akun**, **Putuskan**, dan hapus kredensial.
- **Smart Playlist (tanpa API key AI)**: 12 kategori, tombol **Buat** dan **Putar** di view Smart Playlists.
- **Sinkron lirik manual**: di Pengaturan → Backup & Restore, tombol **Unggah Lirik ke Engine** dan **Pulihkan Lirik dari Engine**.
- **Diagnostics**: `GET /api/diagnostics` untuk info umum aplikasi tanpa data sensitif.

### 30.2 Detail teknis
- **Last.fm** (`src/lastfm.rs`): API root `https://ws.audioscrobbler.com/2.0/`; signature MD5 (implementasi Rust murni, tanpa crate tambahan) dari pasangan key+value terurut + shared secret. Kredensial disimpan di tabel `settings` dengan key `lastfm:api_key`, `lastfm:api_secret`, `lastfm:session_key`, `lastfm:username`, `lastfm:pending_token`. Validasi config: key & secret wajib `[0-9a-fA-F]{32}`; mengganti kredensial menghapus session & pending token. `GET /api/lastfm/status` dan respons config tidak pernah memuat API key, shared secret, maupun session key. Callback `cb` di `/auth/start` hanya boleh `http://127.0.0.1:*` atau `http://localhost:*` (default `http://127.0.0.1:7180/lastfm-callback.html`). Kode error Last.fm 4/9/13/14/29 dipetakan ke HTTP 401, error API lain 400, kegagalan jaringan 502. UI mem-polling `/api/lastfm/auth/complete` setelah jendela otorisasi dibuka; session key hanya di DB engine, tidak di `localStorage`. `web-ui/lastfm-callback.html` adalah halaman callback (file ke-22 di web-ui).
- **Smart Playlist** (`src/smart.rs`): `POST /api/ai/smart-playlist {category, limit}` → `{ok:true, category, count, tracks}`. Kategori: `discover-weekly`, `daily-mix-1`, `daily-mix-2`, `release-radar`, `repeat-rewind`, `mood-chill`, `mood-workout`, `mood-focus`, `time-morning`, `time-night`, `throwback`, `hidden-gems`. `limit` di-clamp 1–50 (default 30). Sumber: `get_history(200)` + `get_favorites()` lokal dan pencarian `search_youtube_music_with_filter(client, query, "ID", "songs")` yang dijalankan paralel (`join_all`). Perbaikan yang ditemukan lewat uji regresi: `hidden-gems` sebelumnya mengabaikan `limit` (mengembalikan 49 lagu untuk limit 5) dan `daily-mix-1/2` memaksa minimal 2 benih — keduanya kini menghormati `limit` (termasuk `limit=1`).
- **Sinkron lirik** (`src/extras.rs`): `GET/POST/DELETE /api/lyrics/sync-cloud?syncId=...` menyimpan peta lirik di setting `lyrics_cloud:{syncId}` sebagai JSON `{lyrics, updated_at}`. `syncId` wajib `[A-Za-z0-9_-]{1,48}` (kosong → `default`). Batas: maks 500 entri, total ≤ 3 MB, nilai wajib string, key 1–200 karakter. Tombol **Pulihkan Lirik dari Engine** hanya menulis ulang key `localStorage` berawalan `aster_manual_lyrics_` dengan nilai string. **Ini penyimpanan DB engine lokal, bukan cloud eksternal.**
- **Diagnostics** (`src/extras.rs`): `GET /api/diagnostics` → `{ok, app:"Rushtify", version, platform, uptime_secs, db:{total_favorites, total_playlists, total_history}, features:{smart_playlist:true, lastfm:true, lyrics_sync:true}}`; POST 405; tidak memuat path DB, cookie, token, atau kredensial.
- **Keamanan**: semua route `/api/lastfm*` di `main.rs` dan `lib.rs` melewati gate `security::account_access`, sehingga ikut terkunci saat Kunci Aplikasi aktif. Di `main.rs` seluruh prefix `/api/lastfm` dilayani satu gate; di `lib.rs` route ditulis eksplisit.
- **Perbaikan frontend**: method `async playCurrent()` ditambahkan di `web-ui/player-core.js` (memutar `queue[queueIndex]` lewat `playTrack`, mengembalikan `false` bila antrean kosong). Sebelumnya wrapper `originalPlay.apply` di `index.html` gagal (`Cannot read properties of undefined (reading 'apply')`) sehingga tombol **Putar** Smart Playlist tidak memulai lagu. Kunci provider di `player-core.js` kini membaca `rushtify_provider` lalu fallback `rushtune_provider`; typo "RuStyfify" di halaman callback diperbaiki menjadi "Rushtify".

### 30.3 Batas jujur
- Sinkron lirik adalah **penyimpanan di database engine lokal**, bukan sinkronisasi cloud antarperangkat. Memindahkan ke perangkat lain harus lewat penyalinan DB/backup.
- Last.fm membutuhkan API key & shared secret milik pengguna sendiri serta akun Last.fm; rilis ini diuji dengan API key dummy (validasi format, penyimpanan, rahasia tidak bocor ke UI, dan penolakan API key tidak valid dengan pesan error kode 10 dari Last.fm) dan **belum diuji dengan akun Last.fm asli**. Tidak ada API secret yang di-hardcode.
- Smart Playlist membutuhkan jaringan untuk kategori yang memakai pencarian YouTube Music; bila pencarian gagal, hasil lokal tetap dikembalikan (sesuai data yang tersedia).
- Android: `/api/stems/separate` hanya DSP; kualitas pemisahan berbeda dari versi desktop.
- Item besar yang belum dikerjakan dan tetap tercatat terpisah: ExoPlayer native, Android Auto, Shake, Shazam, Cast, Discord RPC, `handleStandaloneApi`, `restartApp` Android, hardening timeout, video embed error 150/101, pending sleep timer, backup/sync restore lanjutan, Collab lokal lanjutan; folder `desktop-madify/` belum diperiksa.

### 30.4 Hasil uji
- `cargo test --release --lib --offline` → **28 passed, 0 failed** (security termasuk di dalamnya).
- Uji API fitur baru (`test_new_api.mjs`, engine temp + salinan DB root): **50 lulus, 0 gagal** — diagnostics, sync lirik GET/POST/DELETE/validasi `syncId`/`>500` entri/`>3 MB`/PUT 405, Last.fm status/config invalid & dummy hex (secret tidak muncul di respons)/auth complete tanpa pending 400/scrobble & nowplaying tanpa koneksi 401/auth start dummy → error kode 10/user-info/recent/top 4xx/disconnect/DELETE config.
- Uji regresi (`test_regress.mjs`): **32 lulus, 0 gagal** — ping, db/stats, alias `/api/db/*` & `/api/user-data/*`, security/lock, account, lyrics/providers, chords, ai/providers, community-playlists, proxy-image 200 & host reject 403; 12 kategori Smart Playlist (limit 5) dan `limit=1` untuk `hidden-gems`, `daily-mix-1`, `repeat-rewind`, `mood-chill`.
- Uji UI headless Chrome CDP (`test_new_ui.mjs`): **25 lulus, 0 gagal** — form Last.fm (input invalid ditolak, simpan kredensial dummy, placeholder & kartu hubungkan, tidak ada key/secret di DOM/localStorage/sessionStorage, hubungkan dgn dummy gagal jelas, hapus kredensial), 12 kartu Smart Playlists, klik Putar `mood-chill` mengisi antrean 30 lagu lalu memutar lagu pertama (sumber audio terisi, toast `Playlist "Chill Vibes" dimulai (30 lagu)`), unggah 1 entri lirik & pulihkan menulis ulang `localStorage` tanpa menyentuh kunci asing, form Last.fm mobile 390px tidak meluber.
- `node --check` semua `web-ui/*.js` lolos; `scripts/check_inline_scripts.mjs` → blok module OK.
- `scripts/ui_audit.mjs`: desktop 1440×900 → view baru `smart-playlists=0`, `lastfm=0` (charts/favorites/history = 2 sudah ada sebelumnya); mobile 390×844 menghitung 30–35 per view (home=30 sudah ada sebelumnya; form Last.fm teruji terpisah tidak meluber).
- `api_scan.cjs`: 64 panggilan UI, selisih main vs lib kosong, 0 panggilan UI hilang di lib Android; 10 baris `MISSING /api/lastfm/*` di main adalah positif palsu karena main menangani prefix `/api/lastfm`.

### 30.5 Paket & build (rilis ini)
- `web-ui` 22 file (termasuk `lastfm-callback.html`) identik di 5 lokasi: `web-ui/`, `dist/web-ui/`, `android-app/app/src/main/assets/web/`, `D:/temp/opencode/rushtify_pkg/rushtify_pkg/web-ui/`, `D:/temp/opencode/tauri_shell_test/web-ui/`.
- `web-ui/index.html` 1.169.705 byte sha `91BC637C24E5`; `web-ui/styles.css` 461.469 byte sha `33989D264FC9`; `web-ui/player-core.js` 111.527 byte sha `5CFAD0234549`; `web-ui/lastfm-callback.html` 1.796 byte sha `B6A20FC93794`.
- Engine desktop: `cargo build --release --offline` → `rushtify.exe` 19.579.795 byte sha `EAFF4FE089FC`, disalin ke `dist/rushtify-engine.exe`, `rushtify_pkg/rushtify_pkg/`, dan `tauri_shell_test/`. Shell `dist/Rushtify.exe` tidak berubah (9.264.128 byte sha `822F0F191661`).
- Database root diverifikasi utuh setelah pengujian: `rushtify.db` 413.696 byte `C80BE8E33282`, `rushtify.db-wal` 4.124.152 byte `5063D40444F6`, `rushtify.db-shm` 32.768 byte `08A0AAD4258C`.
- Android: `librushtify.so` arm64 13.169.584 byte sha `ACA8C2FCA336` & x86_64 13.176.176 byte sha `A9896490C3DF` dari sumber yang sama (paritas route), disalin ke `android-app/app/src/main/jniLibs/arm64-v8a/` & `jniLibs/x86_64/`; `gradlew.bat clean assembleDebug` → BUILD SUCCESSFUL in 5m 45s; `app-debug.apk` 35.995.798 byte sha `78DE4A26AF7F` disalin ke `dist/Rushtify-Android.apk` & `dist/rushtify.apk`. Isi APK diverifikasi memuat kedua `.so` di atas dan `assets/web/index.html` `91BC637C24E5`.
- `dist/Rushtify-Windows-Portable.zip` dibuat ulang: 11.057.969 byte sha `EF322A75416B` (26 entri: 4 file root — shell `822F0F191661`, engine `EAFF4FE089FC`, `Buka-Rushtify.bat`, `Buka-Rushtify.vbs` — dan `web-ui` 22 file dengan index `91BC637C24E5`).
- Dokumentasi: `README.md` 26.698 byte sha `8E320E18D695` — 12 baris endpoint baru di tabel REST API dan bagian "Audit endpoint, Last.fm, Smart Playlist, sinkron lirik & diagnostics".
