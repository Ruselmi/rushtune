# 🚀 Rushtify - Blazing Fast Rust Music Engine & SQLite Database

Aplikasi streaming musik modern, ultra-ringan, dan mandiri yang ditenagai oleh **100% backend Rust murni** (`tokio`, `reqwest`, `rusqlite` bundled) dan **database SQLite lokal** (`rushtify.db`).

---

## 🌟 Fitur Utama
1. **Full Rust Backend (`rushtify.exe`):**
   - Dibangun dengan Rust 1.100 & Tokio async runtime.
   - Zero eksternal dependency runtime (tidak memerlukan Python, Node, atau DLL SQLite terpisah karena SQLite di-*bundle* langsung ke dalam binary).
2. **Database SQLite Lokal (`rushtify.db`):**
   - Menggunakan mode WAL (`Write-Ahead Logging`) untuk performa baca/tulis concurrency tinggi.
   - Tabel: `favorites`, `playlists`, `playlist_tracks`, `history`, `settings`.
   - Sinkronisasi instan dua arah antara UI dan database lokal.
3. **InnerTube VISIONOS Streaming Engine:**
   - Pencarian lagu YouTube Music native tanpa batasan API key.
   - Audio stream resolver berkecepatan tinggi dengan auto-visitorData caching.
   - Proxy audio lokal berkinerja tinggi dengan dukungan HTTP `Range: bytes` untuk instant seeking.
4. **AMLL Synced Lyrics:**
   - Multi-tier lyrics provider (Musixmatch, Netease, Kugou, LRCLIB).
   - Dynamic transliterasi Romaji/Pinyin/Kana & terjemahan lirik otomatis.
   - Parsing LRC tahan banting: multi-timestamp per baris, tag `[offset:±ms]`, sortir & dedupe otomatis.
   - Pemilihan versi lirik (Tombol "Judul Serupa") lewat `/api/lyrics/candidates`.
   - Koreksi lirik / tap-to-sync disimpan ke SQLite sehingga bertahan setelah restart.
5. **Modern Emerald Dark UI:**
   - Antarmuka responsif untuk Desktop & Mobile.
   - Floating Player Dock dengan kontrol Play/Pause, Next/Prev, Volume, Like, dan AMLL Lyrics modal.
6. **1-Click Windows Portable:**
   - `Buka-Rushtify.vbs`: Menjalankan aplikasi langsung ke jendela native Edge/Chrome tanpa jendela console hitam.
   - Tersedia paket portable `dist/Rushtify-Windows-Portable.zip` (~6.4 MB, termasuk UI web).

7. **Paritas UI & Fitur dengan Metrolist:**
   - **Gaya pemutar** Klasik / Modern / Ekspresif (dock pill besar dengan aksen warna cover).
   - **Bentuk sampul** Lembut / Kotak / Bulat / Gelombang (scalloped mask).
   - **Latar pemutar** Padat / Gradien warna lagu / Kaca blur.
   - **Font antarmuka** Default / Geometris / Humanis / Grotesk / Mono.
   - **Dock ringkas (miniplayer)** — pil kecil berisi sampul, judul, dan tombol putar; klik untuk membuka.
   - **Motion Expressive**: transisi halaman berpegas, kartu masuk berurutan, umpan balik tekan, dan modal pop; otomatis nonaktif saat "Kurangi Animasi" atau `prefers-reduced-motion`.
   - **Halaman Statistik Mendengar** dari riwayat SQLite nyata: total putar, lagu/artis unik, hari aktif, artis teratas, distribusi jam, hari favorit, dan artis baru per bulan.
   - **Rushtify Rewind** (raport tahunan): empat bab dengan transisi arah + stagger, angka count-up, grafik bulan yang tumbuh, geser kiri/kanan, pintasan ←/→/Home/End/1–4, putar otomatis 9 detik dengan garis progres, klik lagu untuk memutar, tombol Profil artis, serta bagikan sebagai poster PNG (fallback salin ringkasan). Semua animasi nonaktif saat "Kurangi Animasi" atau `prefers-reduced-motion`.

   Fitur Metrolist yang sudah setara: equalizer, sleep timer, crossfade/gapless, kecepatan & transpose, lirik tersinkron dengan terjemahan/romanisasi, video MV, impor playlist, Last.fm, dan Canvas Spotify.

   **Letak Asisten AI (lirik AI) di UI:** buka tampilan lirik (ikon lirik di dock atau tombol `K`), lalu tekan **Tanya AI** (ikon kilau, tombol paling terang di toolbar lirik). Drawer *Asisten Musik AI* terbuka berisi: pemilih model + 11 provider (yang tanpa API key tampil ONLINE, yang butuh key tetap tampil OFFLINE), kartu konteks lagu dengan badge **Akor Siap** / **Lirik Terhubung**, 4 pintasan (Makna Lirik, Terjemahkan Lirik, Kunci & Strumming, rekomendasi serupa), dan kolom chat. Pintasan yang sama juga bisa dibuka dari tombol AI di toolbar atas; **AI Karaoke** (di toolbar lirik atau menu ⋮ dock) untuk memisah vokal dan transpose nada.
   Belum tersedia dan tidak diklaim: casting Chromecast/FCast/SONOS/DLNA, Discord Rich Presence, ListenBrainz, pengenalan musik ala Shazam, filter konten AI/explicit/SFW, serta ikon aplikasi kustom. Fitur-fitur itu butuh protokol/akun/aset khusus, bukan sekadar perubahan UI.

8. **Room Party (dengar bareng antar-perangkat):**
   - Sinkronisasi jam gaya NTP (5 sampel RTT terkecil, rata-rata bergerak, ulang tiap 15 detik) dan koreksi drift: `seek` bila selisih > 2,5 detik, selain itu penyesuaian `playbackRate` 0,9–1,1.
   - Ganti lagu dari host ikut terkirim ke semua tamu, termasuk posisi dan status putar.
   - **Kunci kontrol host:** saat dikunci, tamu tidak bisa mengganti lagu atau menambah antrean (server menolak, UI memblokir + toast). Hanya host yang bisa membuka kunci.
   - Panel **Uji Latensi** + log sinkronisasi berisi `rtt`, `offset`, `jitter`, jumlah sampel, dan kejadian kunci/seek.
   - QR gabung dibuat **lokal** (mode byte, ECC M, versi 1–10) dan sudah diuji terbaca decoder; link `http://<IP-LAN>:7180/?party=KODE` bisa disalin langsung.

9. **Surprise Mix personal:**
   - Meracik lagu dari riwayat putar SQLite + favorit, bukan kata kunci asing acak.
   - Lapisan "kebiasaan jam ini" memakai lagu nyata yang biasa diputar pada pagi/siang/sore/malam/dini hari (dihitung dengan zona waktu perangkat).
   - Lapisan radio mengambil lagu mirip dari lagu tersering, ditambah artis yang benar-benar biasa diputar.
   - Pola `[kebiasaan jam, artis, penemuan, artis]`, dedupe judul/versi, maksimal 4 lagu per artis, tanpa mengulang 15 lagu terakhir. Judul hanya menyebut artis yang benar-benar masuk mix.

   **Letak Asisten AI (lirik AI) di UI:** buka tampilan lirik (ikon lirik di dock atau tombol `K`), lalu tekan **Tanya AI** (ikon kilau, tombol paling terang di toolbar lirik). Drawer *Asisten Musik AI* terbuka berisi: pemilih model + 11 provider (yang tanpa API key tampil ONLINE, yang butuh key tetap tampil OFFLINE), kartu konteks lagu dengan badge **Akor Siap** / **Lirik Terhubung**, 4 pintasan (Makna Lirik, Terjemahkan Lirik, Kunci & Strumming, rekomendasi serupa), dan kolom chat. Pintasan yang sama juga bisa dibuka dari tombol AI di toolbar atas; **AI Karaoke** (di toolbar lirik atau menu ⋮ dock) untuk memisah vokal dan transpose nada.
   Belum tersedia dan tidak diklaim: casting Chromecast/FCast/SONOS/DLNA, Discord Rich Presence, ListenBrainz, pengenalan musik ala Shazam, filter konten AI/explicit/SFW, serta ikon aplikasi kustom. Fitur-fitur itu butuh protokol/akun/aset khusus, bukan sekadar perubahan UI.

---

## 📂 Struktur Proyek
```text
rushtify/
├── Cargo.toml                  # Konfigurasi dependensi Rust & SQLite
├── rushtify.exe                # Binary engine rilis Rust mandiri (~18 MB, aset web embedded)
├── rushtify.db                 # Database SQLite lokal (auto-created)
├── Buka-Rushtify.vbs           # 1-klik desktop launcher (shell Tauri)
├── Buka-Rushtify.bat           # 1-klik batch launcher
├── desktop-tauri/              # Shell desktop Tauri 2 (WebView2) pengganti jendela Chrome/Edge --app
│   ├── tauri.conf.json         # Jendela utama + splash lokal (tanpa jaringan)
│   ├── splash/index.html       # Halaman "Menyiapkan mesin musik lokal…"
│   └── src/main.rs             # Menyalakan/mematikan rushtify-engine.exe, navigasi ke 127.0.0.1:7180
├── src/
│   ├── main.rs                 # HTTP Server async (port 7180), routing & static assets
│   ├── db.rs                   # DatabaseManager SQLite CRUD thread-safe
│   ├── party.rs                # Room Party: clock sync, antrean, kunci host
│   ├── innertube.rs            # YouTube Music, radio, Surprise Mix personal
│   ├── resolver.rs             # VISIONOS 1.02 audio stream extractor
│   ├── types.rs                # Model data & lirik
│   ├── providers/              # Multi-tier lyrics fetching
│   └── translation/            # Terjemahan & transliterasi
├── web-ui/                     # Antarmuka web modern responsif
│   ├── index.html
│   ├── styles.css              # Rushtify Obsidian + Emerald design
│   ├── player-core.js          # Player engine + SQLite sync hooks
│   └── amll-lyrics.js          # Synchronized lyrics renderer
├── android-app/                # Proyek Android (WebView + jembatan ke engine Rust JNI)
│   └── app/src/main/assets/web/  # Salinan web-ui untuk Android (wajib disinkronkan ulang)
└── dist/
    ├── Rushtify.exe            # Shell desktop Tauri 2 (~9 MB)
    ├── rushtify-engine.exe     # Engine Rust + SQLite (~18 MB)
    ├── Buka-Rushtify.vbs
    ├── Buka-Rushtify.bat
    ├── web-ui/
    ├── Rushtify-Android.apk    # APK terbaru
    └── Rushtify-Windows-Portable.zip   # Paket siap pakai 1-klik (shell + engine + web-ui)
```

---

## ⚡ Cara Menjalankan di Windows

### Cara 1: Menggunakan 1-Klik Launcher (Direkomendasikan)
Cukup klik ganda file:
```text
Buka-Rushtify.vbs
```
Aplikasi akan langsung membuka Rushtify sebagai jendela desktop mandiri (shell Tauri 2 di atas WebView2, tanpa jendela terminal hitam). Shell menyalakan `rushtify-engine.exe` di latar belakang bila perlu, menampilkan splash sebentar, lalu membuka UI; menutup jendela ikut mematikan engine yang dinyalakan shell.

### Cara 2: Menjalankan Binary Langsung
```bash
cd rushtify
rushtify.exe
```
Buka browser dan akses: `http://127.0.0.1:7180`

### Mode Hemat di HP
Di Android mode hemat aktif otomatis (atau kapan saja lewat **Pengaturan → Tampilan → Mode Hemat (HP Lambat)**). Mode ini mematikan efek kaca blur, bayangan berat, dan animasi latar, serta meringankan lirik karaoke; fitur tetap berfungsi. Mode hemat juga bisa dipaksa di desktop dengan `Rushtify.exe` dari shell Tauri setelah mengaturnya di Pengaturan, atau lewat `RUSHTIFY_QUERY=perf=1`.

---

## 📡 REST API & SQLite Endpoints

| Method | Endpoint | Deskripsi |
|---|---|---|
| `GET` | `/api/ping` | Status server dan engine |
| `GET` | `/api/db/stats` | Statistik SQLite (jumlah favorit, playlist, riwayat) |
| `GET` | `/api/db/favorites` | Daftar lagu favorit dari SQLite |
| `POST` | `/api/db/favorites` | Tambah lagu ke favorit SQLite |
| `DELETE` | `/api/db/favorites?track_id=...` | Hapus lagu dari favorit SQLite |
| `GET` | `/api/db/playlists` | Daftar playlist dari SQLite |
| `POST` | `/api/db/playlists` | Buat playlist baru di SQLite |
| `DELETE` | `/api/db/playlists?id=...` | Hapus playlist di SQLite |
| `GET` | `/api/db/playlist-tracks?id=...` | Daftar lagu dalam playlist tertentu |
| `POST` | `/api/db/playlist-tracks` | Masukkan lagu ke dalam playlist |
| `GET` | `/api/db/history` | Riwayat pemutaran dari SQLite |
| `POST` | `/api/db/history` | Catat pemutaran lagu ke SQLite |
| `GET` | `/api/search?q=...` | Pencarian YouTube Music |
| `GET` | `/api/stream?id=...` | Resolusi stream audio murni |
| `GET` | `/api/proxy-audio?id=...` | Streaming audio lokal dengan HTTP Range support |
| `GET` | `/api/lyrics?title=...&artist=...` | Lirik sinkron multi-tier |
| `GET` | `/api/lyrics/candidates?title=...&artist=...&duration=...` | Daftar versi lirik dari semua provider (diurutkan kualitas) |
| `GET/POST/DELETE` | `/api/lyrics/custom?id=...` | Simpan / baca / hapus koreksi lirik manual per lagu (SQLite) |
| `GET/POST` | `/api/user-data/track-speed?id=...&speed=...` | Kecepatan putar per lagu yang persisten |
| `GET` | `/api/user-data/track-speeds` | Semua kecepatan putar tersimpan |
| `GET` | `/api/chords?title=...&artist=...` | Chord gitar/piano/ukulele/bass. `needs_source: true` berarti chord asli belum tersedia (tidak dikarang). |
| `GET` | `/api/proxy-image?url=...` | Proxy gambar cover/artist (allowlist host, maks 6 MB) untuk palet warna dinamis |
| `GET` | `/api/ai/models` | Daftar model AI keyless + status kesehatan tiap provider |
| `GET` | `/api/ai/providers` | Status provider AI (online / limit / mati) untuk indikator di UI |
| `POST` | `/api/ai/chat` | Chat AI multi-provider dengan failover otomatis. Body: `prompt`, `title`, `artist`, `lyrics`, `chords`, `model` |
| `GET` | `/api/account` | Profil akun Google & Spotify yang tersimpan di database utama (SQLite `settings`: `account:google`, `account:spotify`, `account:display_name`) |
| `POST` | `/api/account/google` | Simpan cookie sesi Google ke database lalu ambil nama/email/foto/handle dari akun Google (`account/account_menu`, SAPISIDHASH). Body: `cookie` (opsional bila sudah tersimpan), `refresh`, dan isian manual `name`/`email`/`avatar`/`handle`/`channel_id`. Cookie baru wajib berbentuk cookie sesi lengkap (`SAPISID`/`__Secure-3PAPISID` + `SID`/`HSID`/`SSID`/`LOGIN_INFO`) dan terbukti diterima Google; teks sembarang ditolak `400 {ok:false,error:"invalid_cookie"}`, sesi kedaluwarsa ditolak `400 {ok:false,error:"session_rejected"}` |
| `POST` | `/api/account/spotify` | Simpan profil Spotify ke database. Body: `name`, `avatar`, `user_id` |
| `POST` | `/api/account/playlists` | Impor pustaka akun YouTube Music ke database utama: playlist milik akun (maks 12, 150 lagu/playlist), **Lagu yang Disukai** (`LM`), **Lagu di Pustaka** (`FEmusic_liked_videos`, maks 200), dan **album pustaka** (`FEmusic_liked_albums`, maks 10 album, 120 lagu/album). Koleksi yang sudah ada diganti isinya agar tidak menggandakan. Mengembalikan `{ok, imported:[{id,name,kind,tracks}], albums, total_tracks}` |
| `POST` | `/api/account/profile` | Simpan nama tampilan manual ke database. Body: `display_name` |
| `DELETE` | `/api/account?provider=all\|google\|spotify` | Keluar: hapus profil & sesi akun dari database |

| `GET` | `/api/diagnostics` | Info umum aplikasi (versi, platform, uptime, jumlah favorit/playlist/riwayat, fitur aktif) tanpa data sensitif/path DB |
| `GET` | `/api/install` | Status instalasi. Di Android hanya `{status, fresh, has_user_data, platform, version}` (tanpa path DB/install ID) |
| `GET` | `/api/lastfm/status` | Status konfigurasi/koneksi Last.fm; API key, shared secret, dan session key tidak pernah dikembalikan |
| `POST/DELETE` | `/api/lastfm/config` | Simpan (32 hex API key + shared secret milik pengguna) / hapus kredensial Last.fm dari DB engine |
| `POST` | `/api/lastfm/auth/start` | Mulai otorisasi Last.fm (token disimpan di server; mengembalikan URL otorisasi) |
| `POST` | `/api/lastfm/auth/complete` | Selesaikan otorisasi memakai token pending; session key disimpan di DB engine, tidak dikirim ke UI |
| `POST` | `/api/lastfm/disconnect` | Putuskan akun Last.fm lokal (hapus session key/pending) |
| `POST` | `/api/lastfm/scrobble`, `/api/lastfm/nowplaying` | Scrobble / now playing ke Last.fm memakai kredensial tersimpan; butuh akun terhubung (401 bila belum) |
| `GET` | `/api/lastfm/user-info`, `/recent-tracks`, `/top-artists`, `/top-tracks` | Statistik akun Last.fm yang terhubung (butuh API key/secret + sesi) |
| `POST` | `/api/ai/smart-playlist` | Buat playlist otomatis `{category, limit}` (12 kategori; limit 1–50, default 30) tanpa API key AI; mengembalikan `{ok, category, count, tracks}` |
| `GET/POST/DELETE` | `/api/lyrics/sync-cloud?syncId=...` | Simpan/muat/hapus peta lirik manual (`syncId` 1–48 karakter `[A-Za-z0-9_-]`, maks 500 entri / 3 MB) di **database engine lokal**, bukan cloud eksternal |

Catatan: parameter `limit` pada `/api/db/history?limit=2000` dipakai laporan tahunan (Rewind) untuk membaca jejak putar nyata. Rentang yang diterima 1–5000.

## Catatan grafik, login & sinkron akun

- Grafik resmi (Tangga Lagu/Trending) di-cache berlapis: memori -> SQLite (`settings` kunci `cache:charts:<CC>`) -> jaringan, dengan stale-while-revalidate 30 menit dan pemanasan otomatis saat engine start.
- Setelah login Google/Spotify berhasil, popup akun tertutup otomatis, profil disimpan ke database utama, lalu **data akun langsung diambil otomatis** (impor pustaka YouTube Music — playlist, Lagu yang Disukai, Lagu di Pustaka, dan album — tarik ulang favorit/riwayat/playlist dari SQLite, dan cache otomatis lagu favorit bila pengaturan *Auto-Cache Musik Favorit & Album* aktif) tanpa perlu menekan tombol Sinkronkan. Setelah itu muncul opsi **Restart Sekarang** / **Nanti**.
- **Login hanya dianggap berhasil bila sesinya nyata.** Engine menolak data yang bukan cookie sesi lengkap (`invalid_cookie`) dan sesi yang ditolak Google/YouTube Music (`session_rejected`, profil tidak terbaca) — keduanya tidak disimpan ke database, modal tidak ditutup, dan UI menampilkan pesan gagal. Entri lama di database yang berisi teks sembarang tanpa profil terbaca otomatis dibersihkan saat `/api/account` dibaca. Tombol clipboard/simpan cookie manual hanya menerima cookie sesi lengkap (bukan sekadar nilai `SAPISID` atau teks apa pun); cara termudah tetap tombol **Login Google / YT Music** di jendela aplikasi karena cookie diambil otomatis dari popup setelah login selesai.
- Saat aplikasi dibuka dan akun tersimpan aktif, data disinkronkan otomatis.
- Di Android, popup login YouTube Music menutup sendiri begitu cookie sesi (SAPISID) terdeteksi; tombol Restart memakai `AndroidApp.restartApp()`.

## Visualizer & video klip (MV)

- **Visualizer** mengambil sinyal audio dari `player.analyser` (titik yang sama dengan pemutar) sehingga gelombang/batang/lingkaran bergerak mengikuti musik yang sedang berbunyi; tidak lagi bergantung pada node `masterGain` yang tidak ada.
- **Tonton Video Klip** (tombol di overlay lirik) memutar MV YouTube di layar penuh. Bila klip pertama diblokir embed oleh label (error 150), aplikasi otomatis mencoba kandidat berikutnya dari `/api/video-search`; hasil pencarian di-cache 30 menit di engine (desktop & Android) sehingga percobaan ulang instan. Bila semua kandidat diblokir, kartu fallback dengan tombol "Tonton di YouTube" ditampilkan.

## Shell desktop (Tauri)

- Aplikasi desktop Windows memakai shell **Tauri 2 + WebView2** (`desktop-tauri/`, crate `rushtify-desktop` v2.0.0; binary `dist\Rushtify.exe` ~9,2 MB). Shell Madify tetap ada di `desktop-madify/` hanya sebagai arsip dan tidak lagi dikirim di paket.
- `Rushtify.exe` menampilkan halaman splash lokal, menyalakan `rushtify-engine.exe` bila port 7180 belum mendengarkan (dengan `RUSHTIFY_SHELL=1`), lalu berpindah ke `http://127.0.0.1:7180` begitu server siap. Engine yang dinyalakan shell ikut dihentikan saat jendela ditutup. Env `RUSHTIFY_URL` / `RUSHTIFY_QUERY` tetap didukung.
- Data WebView2 tersimpan di `%LOCALAPPDATA%\app.rushtify.desktop\EBWebView`, terpisah dari data aplikasi lain.
- **Popup login berfungsi di shell Tauri:** `window.open` untuk login (Google/YouTube Music, Spotify, Last.fm) dibuka sebagai jendela popup Tauri yang berbagi cookie WebView2 dengan jendela utama; tautan eksternal biasa dibuka di browser sistem. Setelah login YouTube Music mencapai `music.youtube.com`, shell membaca cookie sesi (termasuk SAPISID) dari popup, mengirimkannya ke jendela utama, menutup popup, dan UI otomatis menyimpan akun, mengambil profil, serta sinkron.

## Performa super

- Start beranda lebih cepat: Google Fonts tidak lagi memblokir render, rak "Karena kamu suka" diambil paralel dan di-cache 6 jam, trending/unduhan/model AI tidak lagi diambil ganda, sampul lagu memakai `loading="lazy"`, dan loop visualizer hanya hidup saat benar-benar terlihat.
- Engine: probe provider AI berjalan paralel dengan cache 120 detik (tombol Refresh memakai `?force=1`), pencarian YouTube Music tetap di-cache 5 menit.
- Hasil ukur (Chromium headless 1440×900, `?perf=`): muat awal ~3,9 dtk → ~0,9–1,4 dtk, request total 129 → 62–76, permintaan `/api` 42 → 15–29, transfer 3,0 MB → ~1,8 MB. RAM (Working Set, shell Tauri + WebView2 + engine idle) ~464 MB → ~259 MB; memori privat tetap didominasi proses GPU WebView2 dan berfluktuasi antar-run. Angka ini dari satu mesin uji, bukan jaminan untuk semua perangkat.

## Tampilan minimalis (desktop)

- Kulit antarmuka baru ada di `web-ui/minimal.css` dan `web-ui/minimal-ui.js` (dimuat dari `index.html` setelah `styles.css`), bergaya gelap dengan aksen hijau `#1ed760`.
- Di desktop (lebar ≥ 1100px) tampilan dibagi tiga kolom: sidebar hitam di kiri (menu utama, koleksi, playlist, dan lipatan **Lainnya**), konten di tengah (sapaan waktu + tile **Pilihan Cepat** 2 kolom), serta panel **Antrean Putar** yang menempel di kanan. Tombol antrean di player bawah melipat/membuka panel kanan tersebut.
- Player bar berada penuh di bawah dengan tombol putar bulat putih dan garis progres tipis. Tampilan HP/tablet tidak berubah tata letaknya, hanya warnanya yang disamakan.


## Toolbar ringkas & User Settings

- Di bagian atas aplikasi kini hanya ada kotak pencarian, satu tombol **titik tiga** (berisi Mode Akor, Tanya AI, Play Alat Musik, Room Party, Lirik AMLL, Equalizer, Sleep Timer, Perintah Cepat Ctrl+K, Pintasan Keyboard, Pengaturan), dan **pill akun di pojok kanan atas** (avatar + "Masuk"/nama akun). Klik pill untuk membuka modal akun.
- Halaman **Pengaturan** diawali kartu **User Settings**: avatar, nama, status login, ID Sync, email, kolom nickname (tersimpan ke database lewat tombol Simpan atau Enter), serta tombol Login Google, Sinkronkan Sekarang, Buka Akun, dan Keluar.
- **Keluar** benar-benar membersihkan akun: data akun di engine (Google/Spotify/nickname), cookie sesi YouTube Music, token Spotify, dan data akun di penyimpanan browser. ID perangkat (ID Sync) tetap disimpan.
- Setelah login Google lewat popup, sesi, profil, playlist, lagu disukai, dan album diambil otomatis; bila Google meminta verifikasi tambahan (mis. selfie), selesaikan langsung di jendela popup.

## Kunci aplikasi & keamanan akun

- **Kunci Aplikasi (PIN 4–12 angka)** ada di Pengaturan → blok **KEAMANAN APLIKASI**: aktifkan kunci, Ubah PIN, **Kunci Sekarang** (kunci tanpa mematikan PIN), Matikan Kunci, **Lupa PIN?** (reset kunci + otomatis keluar dari akun), dan tautan **Keamanan Akun Google**.
- Saat terkunci, layar kunci menutupi seluruh aplikasi (memuat ulang halaman tetap terkunci) dan cache profil/akun di browser dibersihkan; API akun menolak akses tanpa bukti PIN.
- **Anti-sabotase**: kunci diamankan dengan segel di database + file penanda `.rushtify-lock-guard` di folder data. Bila kunci/segel diubah atau dihapus sebagian, engine mendeteksinya, memunculkan peringatan "Keamanan Aplikasi Diubah", memutus sesi akun, dan menghapus kredensial tersimpan (akun harus login ulang). Peringatan bertahan sampai pengguna menekan "Mengerti".
- **Batas jujur**: aplikasi tidak dapat memblokir akun Google di sisi server Google. Jika HP/akun diduga dibobol, gunakan "Keluar dari semua perangkat" dan periksa `https://myaccount.google.com/security`. Menghapus total database/penanda kunci membuat aplikasi tampak seperti belum pernah dikunci (tidak terdeteksi).
- Data sensitif (cookie sesi/token) tidak pernah dikirim ke antarmuka; permintaan lintas asal dari luar shell lokal ditolak, dan endpoint statis menolak path traversal. Detail teknis, API, hasil uji, dan hash rilis ada di `DESIGN.md` §29.
- Kontrol lirik: tombol sebelumnya/putar-jeda/berikutnya tersedia di overlay lirik, dan pencarian cepat Ctrl+K membuka perintah cepat.

## Audit endpoint, Last.fm, Smart Playlist, sinkron lirik & diagnostics

- **Audit & paritas endpoint**: seluruh endpoint yang dipanggil UI kini tersedia di engine desktop (`src/main.rs`) dan di engine Android/JNI (`src/lib.rs`). Yang tadinya hanya ada di desktop kini ikut tersedia di Android: `/api/lastfm/*`, `/api/ai/smart-playlist`, `/api/lyrics/sync-cloud`, `/api/diagnostics`, `/api/providers/status`, `/api/community-playlists`, `/api/downloads*`, `/api/install`, `/api/lyrics/providers|candidates|custom`, `/api/user-data/track-speed*`, `/api/spotify/playlist`, `/api/translate`, `/api/proxy-image`, `/api/chords`, dan `/api/stems/*`.
- **Last.fm (kredensial milik pengguna)**: buka view **Last.fm Scrobbling**, isi API key & shared secret 32 karakter heksadesimal dari `last.fm/api/account/create`, lalu klik **Simpan Kredensial** dan **Hubungkan Akun**. Kredensial dan session key disimpan di database engine dan tidak pernah dikembalikan ke UI atau ditulis ke `localStorage`; browser hanya memegang status terhubung. Lagu yang diputar otomatis di-scrobble. Batas jujur: fitur ini membutuhkan API key/secret dan akun Last.fm milik Anda sendiri; rilis ini diuji dengan kredensial dummy (validasi, penolakan API key tidak valid, penyamaran rahasia) dan belum diuji dengan akun Last.fm asli.
- **Smart Playlist (tanpa API key AI)**: 12 kategori (`discover-weekly`, `daily-mix-1`, `daily-mix-2`, `release-radar`, `repeat-rewind`, `mood-chill`, `mood-workout`, `mood-focus`, `time-morning`, `time-night`, `throwback`, `hidden-gems`) memakai riwayat/favorit lokal + pencarian YouTube Music. `POST /api/ai/smart-playlist {category, limit}` membatasi hasil 1–50 lagu; tombol **Putar** mengisi antrean lalu memutar lagu pertama. Perbaikan: `player.playCurrent()` yang hilang setelah pemecahan modul ditambahkan kembali di `player-core.js` (sebelumnya tombol Putar gagal dengan `reading 'apply'`), dan batas `limit` untuk `hidden-gems`/`daily-mix` kini dihormati.
- **Sinkron lirik manual**: di **Pengaturan → Backup & Restore**, tombol **Unggah Lirik ke Engine** dan **Pulihkan Lirik dari Engine** menyimpan/memuat koreksi lirik manual ke/dari database engine untuk ID sinkron (`localStorage.rushtify_sync_id`, default `default`). Ini **penyimpanan engine lokal, bukan cloud eksternal**; untuk memindahkan ke perangkat lain, salin database/backup secara manual. Batas: `syncId` hanya `[A-Za-z0-9_-]` maks 48 karakter, maks 500 entri / 3 MB.
- **Diagnostics**: `GET /api/diagnostics` mengembalikan versi, platform, uptime, jumlah favorit/playlist/riwayat, dan status fitur tanpa path database, cookie, token, atau kredensial.
- **Keamanan**: semua route `/api/lastfm*` melewati gate `security::account_access`, sehingga ikut terkunci saat Kunci Aplikasi aktif. Secret/session key tidak pernah ada di respons status/config. Config hanya menerima callback `http://127.0.0.1:*` atau `http://localhost:*`; mengganti kredensial menghapus sesi lama.
- **Batas Android**: `/api/stems/separate` di Android langsung mengembalikan `ready_dsp` (pemisahan memakai DSP realtime); tidak ada Python/HTDemucs di perangkat. `/api/install` versi Android tidak membocorkan `db_path`/`install_id`.
- Hasil uji rilis ini: unit test engine **28 passed**; uji API fitur baru **50 lulus**; regresi endpoint lama + 12 kategori Smart Playlist **32 lulus**; uji UI headless **25 lulus**; audit tata letak desktop untuk view baru **0 temuan**. Detail teknis dan hash rilis ada di `DESIGN.md` §30.
