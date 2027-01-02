// #![windows_subsystem = "windows"]

mod ai;
mod ai_providers;
mod chords;
mod db;
mod downloader;
mod downloads_api;
mod extras;
mod innertube;
mod lastfm;
mod parsers;
mod providers;
mod resolver;
mod security;
mod smart;
mod translation;
mod transliteration;
mod types;

mod dlna;
mod party;
mod recognize;
use db::{DatabaseManager, FavoriteTrack, PlaylistTrack};
use downloader::Downloader;
use innertube::{
    get_album_details, get_artist_profile, get_auto_radio, get_community_playlists,
    get_dynamic_trending, get_live_charts, get_search_suggestions,
    search_youtube_music_with_filter, search_youtube_music_with_filter_hl, search_youtube_videos,
};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use translation::translate_lyric_lines;
use transliteration::{generate_ruby_html, transliterate};
use types::LyricDocument;

pub struct LyricsEngineCore {
    client: reqwest::Client,
}

impl LyricsEngineCore {
    pub fn new() -> Self {
        Self {
            client: reqwest::Client::builder()
                .timeout(std::time::Duration::from_secs(8))
                .build()
                .unwrap(),
        }
    }

    /// Ambil semua kandidat lirik dari seluruh provider (untuk pemilih sumber).
    pub async fn get_candidates(
        &self,
        title: &str,
        artist: &str,
        duration: u64,
        video_id: Option<&str>,
        enabled: Option<&[String]>,
    ) -> Vec<providers::CandidateResult> {
        providers::collect_candidates(&self.client, title, artist, duration, video_id, enabled)
            .await
    }

    /// Kompatibilitas: get_lyrics lama tanpa opsi pemilihan provider.
    pub async fn get_lyrics(
        &self,
        title: &str,
        artist: &str,
        duration: u64,
        target_lang: &str,
    ) -> Option<LyricDocument> {
        self.get_lyrics_with_options(title, artist, duration, target_lang, None, None, None)
            .await
    }

    /// Ambil lirik dengan pemilihan provider (id tertentu / urutan preferensi pengguna).
    pub async fn get_lyrics_with_options(
        &self,
        title: &str,
        artist: &str,
        duration: u64,
        target_lang: &str,
        provider: Option<&str>,
        provider_order: Option<&[String]>,
        video_id: Option<&str>,
    ) -> Option<LyricDocument> {
        let mut candidates =
            providers::collect_candidates(&self.client, title, artist, duration, video_id, None)
                .await;

        if candidates.is_empty() {
            return None;
        }

        // Provider yang dipilih manual: hanya pakai sumber itu.
        if let Some(pid) = provider.map(str::trim).filter(|p| !p.is_empty()) {
            let idx = candidates.iter().position(|c| {
                providers::provider_id_for_name(&c.provider).eq_ignore_ascii_case(pid)
            })?;
            candidates = vec![candidates.remove(idx)];
        } else if let Some(order) = provider_order.filter(|o| !o.is_empty()) {
            // Urutan preferensi pengguna: sumber paling atas menang.
            candidates.sort_by_key(|c| {
                let id = providers::provider_id_for_name(&c.provider);
                order
                    .iter()
                    .position(|p| p.eq_ignore_ascii_case(id))
                    .unwrap_or(usize::MAX)
            });
        } else {
            candidates.sort_by(|a, b| {
                b.is_word_synced
                    .cmp(&a.is_word_synced)
                    .then_with(|| b.quality_score.cmp(&a.quality_score))
            });
        }

        let best = candidates.remove(0);

        let credit_regex = regex::Regex::new(
            r"(?i)^(作词|作曲|编曲|制作人|Written\s*by|Lyrics\s*by|Produced\s*by)",
        )
        .unwrap();
        let filtered_lines: Vec<_> = best
            .lines
            .into_iter()
            .filter(|l| l.is_background || !credit_regex.is_match(&l.text))
            .filter(|l| !l.text.trim().is_empty())
            .collect();

        if filtered_lines.is_empty() {
            return None;
        }

        let timing = providers::detect_timing(&filtered_lines).to_string();
        let mut doc = LyricDocument {
            title: title.to_string(),
            artist: artist.to_string(),
            provider_url: providers::provider_url(&best.provider),
            provider_id: providers::provider_id_for_name(&best.provider).to_string(),
            provider: best.provider,
            is_word_synced: timing == "word",
            timing,
            has_translation: false,
            has_romanization: false,
            lines: filtered_lines,
        };

        for line in &mut doc.lines {
            let had_roman = line
                .roman_text
                .as_deref()
                .map(str::trim)
                .map(|s| !s.is_empty())
                .unwrap_or(false);

            if !had_roman {
                let roman = transliterate(&line.text);
                line.roman_text = Some(roman);
            }

            let roman_for_ruby = line.roman_text.clone().unwrap_or_default();
            line.ruby_html = Some(generate_ruby_html(&line.text, &roman_for_ruby));

            if !had_roman {
                if let Some(ref mut words) = line.words {
                    for w in words.iter_mut() {
                        if w.roman_word
                            .as_deref()
                            .map(str::trim)
                            .unwrap_or("")
                            .is_empty()
                        {
                            w.roman_word = Some(transliterate(&w.word));
                        }
                    }
                }
            }
        }
        doc.has_romanization = true;

        if !target_lang.is_empty() && target_lang != "none" && target_lang != "original" {
            let sample_text = doc
                .lines
                .iter()
                .take(3)
                .map(|l| l.text.as_str())
                .collect::<Vec<_>>()
                .join(" ");
            let is_foreign = sample_text.chars().any(|c| (c as u32) > 0x007F);

            if is_foreign {
                if translate_lyric_lines(&self.client, &mut doc.lines, target_lang)
                    .await
                    .is_ok()
                {
                    doc.has_translation = doc.lines.iter().any(|l| {
                        l.translated_text
                            .as_deref()
                            .map(|t| !t.trim().is_empty())
                            .unwrap_or(false)
                    });
                }
            }
        }

        Some(doc)
    }
}

/// Cache hasil `/api/video-search` (kunci: judul|artis|exclude_id). Pencarian
/// YouTube bisa lambat (10-15 dtk saat jaringan ramai) dan UI memanggil ulang
/// endpoint yang sama saat klip pertama diblokir embed; cache membuat panggilan
/// kedua instan dan konsisten. Hasil kosong hanya disimpan 90 detik.
type VideoSearchCache = std::sync::Mutex<
    HashMap<String, (std::time::Instant, serde_json::Value)>,
>;

fn video_search_cache() -> &'static VideoSearchCache {
    static CACHE: std::sync::OnceLock<VideoSearchCache> = std::sync::OnceLock::new();
    CACHE.get_or_init(|| std::sync::Mutex::new(HashMap::new()))
}

pub struct AppState {
    pub lyrics: LyricsEngineCore,
    pub downloader: Downloader,
    pub db: DatabaseManager,
    pub client: reqwest::Client,
    pub stream_client: reqwest::Client,
    pub web_dir: PathBuf,
    pub party: party::PartyManager,
    /// Identitas instalasi ini; berubah saat data folder dibuat ulang.
    pub install_id: String,
    pub install_created_at: u64,
    pub install_fresh: bool,
    pub db_path: PathBuf,
}

// Batas aman request agar satu koneksi lambat tidak menghabiskan memori server.
const MAX_HEADER_BYTES: usize = 64 * 1024;
const MAX_BODY_BYTES: usize = 4 * 1024 * 1024;

// Kebijakan dasar: halaman hanya boleh memuat aset dari origin sendiri,
// HTTPS (lirik/terjemahan/thumbnail), dan alamat loopback backend.
const SECURITY_HEADERS: &str = concat!(
    "X-Content-Type-Options: nosniff\r\n",
    "X-Frame-Options: SAMEORIGIN\r\n",
    "Referrer-Policy: no-referrer\r\n",
    // Mikrofon diizinkan untuk origin aplikasi sendiri (deteksi lagu via getUserMedia);
    // Speech-to-text memang tidak terkena directive ini, sehingga sebelumnya hanya
    // deteksi musik yang gagal. Kamera & lokasi tetap diblokir.
    "Permissions-Policy: geolocation=(), microphone=(self), camera=()\r\n",
    "Connection: close\r\n",
);

const CONTENT_SECURITY_POLICY: &str = concat!(
    "default-src 'self'; ",
    "img-src 'self' data: blob: https:; ",
    "media-src 'self' data: blob: https: http://127.0.0.1:* http://localhost:*; ",
    "connect-src 'self' https: http://127.0.0.1:* http://localhost:* ws: wss:; ",
    "script-src 'self' 'unsafe-inline'; ",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; ",
    "font-src 'self' data: https://fonts.gstatic.com; ",
    "frame-src https://www.youtube.com https://www.youtube-nocookie.com https://open.spotify.com; ",
    "object-src 'none'; base-uri 'self'; form-action 'self'"
);

fn find_header_end(buf: &[u8]) -> Option<usize> {
    buf.windows(4)
        .position(|w| w == b"\r\n\r\n")
        .map(|p| p + 4)
        .or_else(|| buf.windows(2).position(|w| w == b"\n\n").map(|p| p + 2))
}

// Cegah path traversal: hasil kanonik wajib berada di dalam direktori dasar.
fn safe_join(base: &Path, relative: &str) -> Option<PathBuf> {
    if relative.contains('\0') {
        return None;
    }
    let normalized = relative.replace('\\', "/");
    // Tolak path absolut dan segmen ".." sebelum menyentuh disk.
    if normalized.starts_with('/') || normalized.contains(':') {
        return None;
    }
    if normalized.split('/').any(|seg| seg == ".." || seg == ".") {
        return None;
    }

    let base_canon = base.canonicalize().ok()?;
    let joined = base_canon.join(normalized.trim_start_matches('/'));
    // Kalau file belum ada, cukup validasi leksikal; kalau ada, resolusi symlink dulu.
    let final_path = joined.canonicalize().unwrap_or(joined);
    if final_path.starts_with(&base_canon) {
        Some(final_path)
    } else {
        None
    }
}

// Hanya host musik resmi yang boleh diproksi (mencegah SSRF ke jaringan lokal).
fn is_allowed_proxy_host(host: &str) -> bool {
    let h = host.trim().trim_matches(['[', ']']).to_ascii_lowercase();
    if h.is_empty() || h == "localhost" || h.ends_with(".local") || h.ends_with(".internal") {
        return false;
    }
    if h.parse::<std::net::IpAddr>().is_ok() {
        return false;
    }
    const ALLOWED: [&str; 6] = [
        "googlevideo.com",
        "youtube.com",
        "ytimg.com",
        "googleusercontent.com",
        "ggpht.com",
        "youtube-nocookie.com",
    ];
    ALLOWED
        .iter()
        .any(|d| h == *d || h.ends_with(&format!(".{}", d)))
}

async fn send_method_not_allowed(mut socket: tokio::net::TcpStream, allow: &str) {
    let body = b"{\"error\":\"Method not allowed\"}";
    let header = format!(
 "HTTP/1.1 405 Method Not Allowed\r\n{}Access-Control-Allow-Origin: http://127.0.0.1:7180\r\nAccess-Control-Allow-Methods: {}\r\nAccess-Control-Allow-Headers: *\r\nAllow: {}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\n\r\n",
 SECURITY_HEADERS, allow, allow, body.len()
 );
    let _ = socket.write_all(header.as_bytes()).await;
    let _ = socket.write_all(body).await;
}

// Bentuk satu kandidat lirik dari hasil provider menjadi JSON yang dipakai UI.
fn candidate_json(
    provider: &str,
    title: &str,
    artist: &str,
    c: &providers::CandidateResult,
) -> serde_json::Value {
    use std::collections::hash_map::DefaultHasher;
    use std::hash::{Hash, Hasher};

    let mut hasher = DefaultHasher::new();
    provider.hash(&mut hasher);
    title.hash(&mut hasher);
    artist.hash(&mut hasher);
    c.lines.len().hash(&mut hasher);
    let id = format!("cand_{:x}", hasher.finish());
    let timing = providers::detect_timing(&c.lines);
    let provider_id = providers::provider_id_for_name(provider);
    let preview: Vec<String> = c
        .lines
        .iter()
        .filter(|l| !l.text.trim().is_empty())
        .take(3)
        .map(|l| l.text.chars().take(90).collect::<String>())
        .collect();

    serde_json::json!({
    "id": id,
    "title": title,
    "trackName": title,
    "artist": artist,
    "artistName": artist,
    "provider": provider,
    "provider_id": provider_id,
    "provider_url": providers::provider_url(provider),
    "duration": 0,
    "is_word_synced": timing == "word",
    "wordSynced": timing == "word",
    "timing": timing,
    "quality_score": c.quality_score,
    "lines_count": c.lines.len(),
    "has_translation": c.lines.iter().any(|l| l.translated_text.is_some()),
    "has_romanization": c.lines.iter().any(|l| l.roman_text.is_some()),
    "preview": preview,
    "synced": timing != "unsynced",
    "lines": c.lines,
    })
}
fn get_mime_type(path: &Path) -> &'static str {
    match path.extension().and_then(|s| s.to_str()).unwrap_or("") {
        "html" | "htm" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" => "application/javascript; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "lrc" => "text/plain; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "ico" => "image/x-icon",
        "woff2" => "font/woff2",
        "woff" => "font/woff",
        "ttf" => "font/ttf",
        "mp3" => "audio/mpeg",
        "m4a" => "audio/mp4",
        "webm" => "audio/webm",
        "ogg" => "audio/ogg",
        "wav" => "audio/wav",
        _ => "application/octet-stream",
    }
}

fn parse_query(query: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            let key = urlencoding::decode(k)
                .unwrap_or(std::borrow::Cow::Borrowed(k))
                .into_owned();
            let val = urlencoding::decode(v)
                .unwrap_or(std::borrow::Cow::Borrowed(v))
                .into_owned();
            map.insert(key, val);
        }
    }
    map
}

async fn send_response(
    mut socket: tokio::net::TcpStream,
    status: u16,
    content_type: &str,
    body: &[u8],
) {
    let status_text = match status {
        200 => "OK",
        201 => "Created",
        204 => "No Content",
        206 => "Partial Content",
        400 => "Bad Request",
        401 => "Unauthorized",
        403 => "Forbidden",
        404 => "Not Found",
        405 => "Method Not Allowed",
        413 => "Payload Too Large",
        431 => "Request Header Fields Too Large",
        500 => "Internal Server Error",
        _ => "OK",
    };

    // Halaman HTML mendapat CSP ketat; API tidak perlu CSP.
    let extra = if content_type.starts_with("text/html") {
        format!("Content-Security-Policy: {}\r\n", CONTENT_SECURITY_POLICY)
    } else {
        String::new()
    };

    let header = format!(
 "HTTP/1.1 {} {}\r\n{}Access-Control-Allow-Origin: http://127.0.0.1:7180\r\nAccess-Control-Allow-Methods: GET, POST, DELETE, OPTIONS\r\nAccess-Control-Allow-Headers: *\r\n{}Content-Type: {}\r\nContent-Length: {}\r\n\r\n",
 status, status_text, SECURITY_HEADERS, extra, content_type, body.len()
 );

    let _ = socket.write_all(header.as_bytes()).await;
    let _ = socket.write_all(body).await;
}

async fn send_json<T: serde::Serialize>(socket: tokio::net::TcpStream, status: u16, val: &T) {
    let json_bytes = serde_json::to_vec(val).unwrap_or_else(|_| b"{}".to_vec());
    send_response(
        socket,
        status,
        "application/json; charset=utf-8",
        &json_bytes,
    )
    .await;
}

// Embedded Static Frontend Assets (Makes rushtify.exe self-contained)
const EMBEDDED_INDEX_HTML: &str = include_str!("../web-ui/index.html");
// UI lama dipertahankan sebagai rollback (legacy.html), snapshot penuh di legacy/ui-ux/.
const EMBEDDED_LEGACY_HTML: &str = include_str!("../web-ui/legacy.html");
const EMBEDDED_STYLES_CSS: &str = include_str!("../web-ui/styles.css");
const EMBEDDED_ICONS_JS: &str = include_str!("../web-ui/icons.js");
const EMBEDDED_PLAYER_CORE_JS: &str = include_str!("../web-ui/player-core.js");
const EMBEDDED_AMLL_LYRICS_JS: &str = include_str!("../web-ui/amll-lyrics.js");
const EMBEDDED_FLUID_BG_JS: &str = include_str!("../web-ui/fluid-background.js");
const EMBEDDED_FAVICON_SVG: &str = include_str!("../web-ui/favicon.svg");
const EMBEDDED_STANDALONE_ADAPTER_JS: &str = include_str!("../web-ui/standalone-adapter.js");
const EMBEDDED_LOCAL_TRANSLATE_JS: &str = include_str!("../web-ui/local-translate.js");
const EMBEDDED_ONBOARDING_JS: &str = include_str!("../web-ui/onboarding.js");
const EMBEDDED_HYBRID_AUDIO_JS: &str = include_str!("../web-ui/hybrid-audio.js");
const EMBEDDED_MINIMAL_CSS: &str = include_str!("../web-ui/minimal.css");
const EMBEDDED_GUESS_GAME_JS: &str = include_str!("../web-ui/lazy/guess-game.js");
// Tahap 2: monolit index.html dipecah ke core/ (eager) + lazy/ (dynamic import)
const EMBEDDED_CORE_APP_JS: &str = include_str!("../web-ui/core/app.js");
const EMBEDDED_CORE_UPDATER_JS: &str = include_str!("../web-ui/core/updater.js");
const EMBEDDED_CORE_STYLE_PREFS_JS: &str = include_str!("../web-ui/core/style-prefs.js");
const EMBEDDED_CORE_DOM_HELPERS_JS: &str = include_str!("../web-ui/core/dom-helpers.js");
const EMBEDDED_CORE_QUICK_MENU_JS: &str = include_str!("../web-ui/core/quick-menu.js");
const EMBEDDED_CORE_ROMBAK_JS: &str = include_str!("../web-ui/core/rombak-enhancements.js");
const EMBEDDED_CORE_REWIND_STORY_JS: &str = include_str!("../web-ui/core/rewind-story.js");
const EMBEDDED_CORE_DJ_STUDIO_JS: &str = include_str!("../web-ui/core/dj-studio.js");
const EMBEDDED_CORE_DLNA_CAST_JS: &str = include_str!("../web-ui/core/dlna-cast.js");
const EMBEDDED_CORE_SWIPE_SHEETS_JS: &str = include_str!("../web-ui/core/swipe-sheets.js");
const EMBEDDED_CORE_M3E_MOTION_JS: &str = include_str!("../web-ui/core/m3e-motion.js");
const EMBEDDED_PROTOTYPE_UI_CSS: &str = include_str!("../web-ui/prototype-ui.css");
const EMBEDDED_CORE_PROTOTYPE_UI_JS: &str = include_str!("../web-ui/core/prototype-ui.js");
const EMBEDDED_LAZY_EQ_WIZARD_JS: &str = include_str!("../web-ui/lazy/eq-wizard.js");
const EMBEDDED_LAZY_RECOGNITION_JS: &str = include_str!("../web-ui/lazy/recognition.js");
// Modul yang diimpor core/app.js & player-core.js serta aset yang dirujuk
// index.html — tanpa embed ini engine desktop/web mengembalikan 404 untuk
// minimal-ui.js, downloads/power-save/library, chords/instrument/pip/
// local-music, ikon, dan font Material Symbols (ikon tampil kotak).
const EMBEDDED_MINIMAL_UI_JS: &str = include_str!("../web-ui/minimal-ui.js");
const EMBEDDED_CHORDS_ENGINE_JS: &str = include_str!("../web-ui/chords-engine.js");
const EMBEDDED_INSTRUMENT_STUDIO_JS: &str = include_str!("../web-ui/instrument-studio.js");
const EMBEDDED_PIP_LYRICS_JS: &str = include_str!("../web-ui/pip-lyrics.js");
const EMBEDDED_LOCAL_MUSIC_JS: &str = include_str!("../web-ui/local-music.js");
const EMBEDDED_CROSSFADE_ENGINE_JS: &str = include_str!("../web-ui/crossfade-engine.js");
const EMBEDDED_CORE_DOWNLOADS_JS: &str = include_str!("../web-ui/core/downloads.js");
const EMBEDDED_CORE_POWER_SAVE_JS: &str = include_str!("../web-ui/core/power-save.js");
const EMBEDDED_CORE_LIBRARY_JS: &str = include_str!("../web-ui/core/library.js");
const EMBEDDED_MANIFEST_JSON: &str = include_str!("../web-ui/manifest.json");
// rombak-enhancements.js fetch /setup-prefs.json tiap load. {} kosong: 200 +
// flag rushtune_setup_applied terpasang tanpa menimpa pilihan bahasa/negara
// pengguna. File setup-prefs.json di folder web-ui (bila ada) tetap menang
// karena handler statis memeriksa disk sebelum fallback embedded ini.
const EMBEDDED_SETUP_PREFS_JSON: &str = "{}";
const EMBEDDED_SW_JS: &str = include_str!("../web-ui/sw.js");
const EMBEDDED_LASTFM_CALLBACK_HTML: &str = include_str!("../web-ui/lastfm-callback.html");
const EMBEDDED_ICON_512_PNG: &[u8] = include_bytes!("../web-ui/icon-512.png");
const EMBEDDED_ICON_192_PNG: &[u8] = include_bytes!("../web-ui/icon-192.png");
const EMBEDDED_FAVICON_PNG: &[u8] = include_bytes!("../web-ui/favicon.png");
const EMBEDDED_FAVICON_ICO: &[u8] = include_bytes!("../web-ui/favicon.ico");
const EMBEDDED_MATERIAL_SYMBOLS_WOFF2: &[u8] =
    include_bytes!("../web-ui/fonts/MaterialSymbolsRounded.woff2");

fn launch_windows_desktop_app(url: &str) {
    // Kalau engine dinyalakan oleh shell desktop Tauri (RUSHTIFY_SHELL=1),
    // jendela sudah diurus shell tersebut; jangan buka jendela kedua.
    if std::env::var("RUSHTIFY_SHELL").ok().as_deref() == Some("1") {
        println!("[Desktop-Window] Diurus shell Tauri; tidak membuka jendela browser.");
        return;
    }

    // 1) Shell desktop Tauri (WebView2) di folder yang sama atau folder induk.
    if let Ok(me) = std::env::current_exe() {
        let me_canon = me.canonicalize().ok();
        let mut dirs: Vec<PathBuf> = Vec::new();
        if let Some(parent) = me.parent() {
            dirs.push(parent.to_path_buf());
            dirs.push(parent.join("../dist"));
        }
        if let Ok(cwd) = std::env::current_dir() {
            dirs.push(cwd.join("dist"));
        }
        let shell_names = ["RushTune.exe", "rushtify-desktop.exe"];
        for dir in &dirs {
            for name in shell_names {
                let cand = dir.join(name);
                if !cand.exists() {
                    continue;
                }
                if let Some(mc) = &me_canon {
                    if cand.canonicalize().ok().as_ref() == Some(mc) {
                        continue;
                    }
                }
                // Hanya anggap shell jika ada engine terpisah di folder itu,
                // atau namanya memang shell khusus (rushtify-desktop.exe).
                let has_engine = dir.join("rushtify-engine.exe").exists()
                    || name == "rushtify-desktop.exe";
                if !has_engine {
                    continue;
                }
                let res = std::process::Command::new(&cand).arg("--engine-ready").spawn();
                if res.is_ok() {
                    println!("[Desktop-Window] Launched RushTune Tauri shell: {}", cand.display());
                    return;
                }
            }
        }
    }

    // 2) Fallback: jendela mode aplikasi browser (untuk pengembangan tanpa shell Tauri).
    let candidate_browsers = [
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    ];

    let mut launched = false;
    for exe in candidate_browsers {
        if std::path::Path::new(exe).exists() {
            let res = std::process::Command::new(exe)
                .args([
                    &format!("--app={}", url),
                    "--window-size=1280,820",
                    "--window-position=120,60",
                ])
                .spawn();
            if res.is_ok() {
                launched = true;
                println!(
                    "[Desktop-Window] Launched native RushTune app window via: {}",
                    exe
                );
                break;
            }
        }
    }

    if !launched {
        println!("[Desktop-Window] Opening in default browser...");
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            let mut cmd = std::process::Command::new("cmd");
            cmd.creation_flags(0x08000000);
            let _ = cmd.args(["/c", "start", url]).spawn();
        }
    }
}

fn is_dir_writable(dir: &std::path::Path) -> bool {
    if !dir.exists() {
        return false;
    }
    let probe = dir.join(".rt_write_probe");
    match std::fs::write(&probe, b"ok") {
        Ok(()) => {
            let _ = std::fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

fn user_data_dir() -> PathBuf {
    #[cfg(windows)]
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    #[cfg(target_os = "macos")]
    let base = std::env::var_os("HOME")
        .map(|h| PathBuf::from(h).join("Library").join("Application Support"))
        .unwrap_or_else(|| PathBuf::from("."));
    #[cfg(all(not(windows), not(target_os = "macos")))]
    let base = std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local").join("share")))
        .unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("RushTune");
    let _ = fs::create_dir_all(&dir);
    dir
}

/// Pilih database yang benar: file dengan data terbanyak di antara
/// `rushtify.db` dan `rushtune.db`, dengan folder kerja proyek diprioritaskan
/// di atas folder target/build. Jika folder tidak bisa ditulis (mis. Program Files,
/// /usr/lib, atau /Applications), otomatis pindah ke folder data pengguna.
fn resolve_db_path(exe_dir: &std::path::Path, current_dir: &std::path::Path) -> PathBuf {
    let data_dir = user_data_dir();
    let candidates = [
        current_dir.join("rushtify.db"),
        current_dir.join("rushtune.db"),
        exe_dir.join("rushtify.db"),
        exe_dir.join("rushtune.db"),
        exe_dir.join("../rushtify.db"),
        exe_dir.join("../rushtune.db"),
        data_dir.join("rushtify.db"),
        data_dir.join("rushtune.db"),
    ];

    let mut best: Option<(PathBuf, u64)> = None;
    for candidate in candidates {
        if !candidate.exists() {
            continue;
        }
        let parent_writable = candidate.parent().map(is_dir_writable).unwrap_or(false);
        if !parent_writable {
            continue;
        }
        // File SQLite kecil (<= 8 KB) biasanya baru dibuat dan masih kosong.
        let size = std::fs::metadata(&candidate).map(|m| m.len()).unwrap_or(0);
        if size <= 8192 {
            continue;
        }
        match &best {
            Some((_, best_size)) if *best_size >= size => {}
            _ => best = Some((candidate, size)),
        }
    }

    if let Some((path, _)) = best {
        return path;
    }

    // Belum ada database berisi data: buat di folder kerja jika writable,
    // atau di folder data pengguna (%LOCALAPPDATA%\RushTune / ~/.local/share/RushTune).
    let preferred =
        if current_dir.join("rushtify.db").exists() || current_dir.join("web-ui").exists() {
            current_dir.join("rushtify.db")
        } else {
            exe_dir.join("rushtify.db")
        };
    if preferred.parent().map(is_dir_writable).unwrap_or(false) {
        preferred
    } else {
        data_dir.join("rushtify.db")
    }
}

/// Penanda instalasi: dibuat sekali per folder data. Dipakai frontend untuk
/// mendeteksi instalasi baru sehingga cache lokal (riwayat pencarian, antrean,
/// tema) tidak terbawa dari instalasi sebelumnya di perangkat yang sama.
fn install_marker_path(db_path: &std::path::Path) -> PathBuf {
    db_path
        .parent()
        .map(|p| p.join(".rushtify-install.json"))
        .unwrap_or_else(|| PathBuf::from(".rushtify-install.json"))
}

fn ensure_install_identity(db_path: &std::path::Path) -> (String, u64, bool) {
    let marker = install_marker_path(db_path);
    if let Ok(raw) = fs::read_to_string(&marker) {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) {
            let id = v
                .get("install_id")
                .and_then(|x| x.as_str())
                .unwrap_or_default();
            let created = v.get("created_at").and_then(|x| x.as_u64()).unwrap_or(0);
            if !id.is_empty() {
                return (id.to_string(), created, false);
            }
        }
    }
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let id = format!("rt{:x}{:x}", now, std::process::id());
    let payload = serde_json::json!({ "install_id": id, "created_at": now });
    let _ = fs::write(&marker, payload.to_string());
    (id, now, true)
}

fn get_local_ip() -> String {    if let Ok(socket) = std::net::UdpSocket::bind("0.0.0.0:0") {
        if socket.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = socket.local_addr() {
                let ip_str = addr.ip().to_string();
                if ip_str != "0.0.0.0" {
                    return ip_str;
                }
            }
        }
    }
    "127.0.0.1".to_string()
}

fn chrono_like_stamp() -> String {
    match std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH) {
        Ok(d) => format!("epoch {}.{:03}", d.as_secs(), d.subsec_millis()),
        Err(_) => "epoch ?".to_string(),
    }
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    // Diagnostik: catat setiap panic ke berkas agar penyebab server mati
    // tidak hilang ketika jendela konsol/redirect ditutup.
    std::panic::set_hook(Box::new(|info| {
        use std::io::Write;
        let msg = format!(
            "[{}] PANIC: {}\n",
            chrono_like_stamp(),
            info
        );
        if let Ok(mut f) = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open("rushtify_panic.log")
        {
            let _ = f.write_all(msg.as_bytes());
        }
        eprintln!("{msg}");
    }));

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()?;

    let stream_client = reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(15))
        .build()?;

    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|p| p.to_path_buf()))
        .unwrap_or_else(|| PathBuf::from("."));
    let current_dir = std::env::current_dir().unwrap_or_else(|_| exe_dir.clone());

    let web_dir = if exe_dir.join("web-ui").exists() {
        exe_dir.join("web-ui")
    } else if current_dir.join("web-ui").exists() {
        current_dir.join("web-ui")
    } else if exe_dir.join("../web-ui").exists() {
        exe_dir.join("../web-ui")
    } else {
        PathBuf::from(r"C:\Users\rusel\.gemini\antigravity\scratch\rushtune\web-ui")
    };

    // Resolusi database: utamakan `rushtify.db` milik pengguna, lalu file legacy
    // `rushtune.db`. Jangan pernah membuat database kosong di folder build saat
    // data asli ada di folder proyek (penyebab riwayat/favorit terlihat hilang).
    let db_path = resolve_db_path(&exe_dir, &current_dir);
    let db = DatabaseManager::new(&db_path)?;

    // Identitas instalasi: dipakai UI untuk membedakan "instalasi baru" dari
    // "buka ulang instalasi yang sama", supaya data lokal lama tidak terbawa
    // saat aplikasi dipasang di tempat/perangkat lain.
    let (install_id, install_created_at, install_fresh) = ensure_install_identity(&db_path);
    println!(
        "[RushTune] Install id {} ({}), db {}",
        install_id,
        if install_fresh { "baru" } else { "lanjutan" },
        db_path.display()
    );

    let downloads_dir = if exe_dir.join("downloads").exists() && is_dir_writable(&exe_dir.join("downloads")) {
        exe_dir.join("downloads")
    } else if current_dir.join("downloads").exists() && is_dir_writable(&current_dir.join("downloads")) {
        current_dir.join("downloads")
    } else {
        db_path
            .parent()
            .map(|p| p.join("downloads"))
            .unwrap_or_else(|| user_data_dir().join("downloads"))
    };
    let _ = fs::create_dir_all(&downloads_dir);
    // Subfolder Favorit & Lokal di dalam folder unduhan utama (bukan di root).
    let _ = fs::create_dir_all(downloads_dir.join(downloader::FAVORITES_SUBDIR));
    let _ = fs::create_dir_all(downloads_dir.join(downloader::LOCAL_SUBDIR));

    let state = Arc::new(AppState {
        lyrics: LyricsEngineCore::new(),
        downloader: Downloader::new(downloads_dir),
        db: db.clone(),
        client: client.clone(),
        stream_client: stream_client.clone(),
        web_dir,
        party: party::PartyManager::new(),
        install_id,
        install_created_at,
        install_fresh,
        db_path: db_path.clone(),
    });

    let addr = "0.0.0.0:7180";
    let listener = match TcpListener::bind(addr).await {
        Ok(l) => l,
        Err(_) => {
            println!("[RushTune] Server already running on http://127.0.0.1:7180. Launching UI window...");
            launch_windows_desktop_app("http://127.0.0.1:7180");
            return Ok(());
        }
    };
    println!("========================================================");
    println!("   RUSHTUNE: NEXT-GEN MULTI-PLATFORM MUSIC CORE (v0.4.3)");
    println!("   Combining: Metrolist + InterTune + InnerTubeX + Nuvx ");
    println!("   Material 3 Expressive | 100% Rust Core | Android TV  ");
    println!("========================================================");
    println!(
        "[RushTune] Server listening on http://0.0.0.0:7180 (LAN: http://{}:7180)",
        get_local_ip()
    );
    println!("[RushTune] Web assets path: {:?}", state.web_dir);
    println!("[RushTune] SQLite DB path: {:?}", db_path);

    // Pemanasan cache grafik resmi di latar belakang: begitu beranda meminta
    // /api/trending atau /api/charts, datanya sudah tersedia (dan tersimpan ke SQLite).
    {
        let warm_client = state.client.clone();
        let warm_db = state.db.clone();
        tokio::spawn(async move {
            let _ = get_dynamic_trending(&warm_client, &warm_db).await;
        });
    }
    // Launch standalone native Windows desktop application window
    let app_url = "http://127.0.0.1:7180".to_string();
    tokio::spawn(async move {
        tokio::time::sleep(tokio::time::Duration::from_millis(500)).await;
        launch_windows_desktop_app(&app_url);
    });

    // Heartbeat: kalau log berhenti tepat sebelum proses hilang, kita tahu
    // server berhenti mendadak (bukan karena panic yang tertangkap hook).
    tokio::spawn(async {
        let mut tick: u64 = 0;
        loop {
            tokio::time::sleep(tokio::time::Duration::from_secs(15)).await;
            tick += 1;
            println!("[RushTune] heartbeat #{tick} ({})", chrono_like_stamp());
        }
    });

    // Probe AI providers on startup (background, non-blocking)
    let startup_client = client.clone();
    tokio::spawn(async move {
        tokio::time::sleep(tokio::time::Duration::from_millis(1000)).await;
        println!("[RushTune] Probing AI providers on startup...");
        let providers = ai_providers::probe_all(&startup_client).await;
        for p in &providers {
            let status = if p.online { "ONLINE" } else { "OFFLINE" };
            println!(
                "[RushTune] AI Provider: {} - {} ({}ms) - {}",
                p.label, status, p.latency_ms, p.note
            );
        }
    });

    // Jangan pernah keluar dari loop ini karena satu accept() gagal. Sebelumnya
    // `accept().await?` membuat proses mati diam-diam (tanpa panic, tanpa pesan)
    // ketika koneksi di-reset tepat saat diterima, misalnya oleh probe browser.
    loop {
        let (socket, _) = match listener.accept().await {
            Ok(pair) => pair,
            Err(e) => {
                eprintln!("[RushTune] accept() gagal: {e} - server tetap berjalan");
                // Hindari busy-loop bila error-nya persisten (mis. kehabisan FD).
                tokio::time::sleep(tokio::time::Duration::from_millis(50)).await;
                continue;
            }
        };
        let state_clone = Arc::clone(&state);
        // Setiap koneksi berjalan di task sendiri: panic di satu handler hanya
        // menghentikan task itu, bukan proses server.
        let handle = tokio::spawn(async move {
            handle_client(socket, state_clone).await;
        });
        tokio::spawn(async move {
            if let Err(e) = handle.await {
                eprintln!("[RushTune] handler koneksi berhenti: {e}");
            }
        });
    }
}

async fn handle_client(mut socket: tokio::net::TcpStream, state: Arc<AppState>) {
    // Baca header bertahap sampai separator, lalu body persis sebesar
    // Content-Length. Versi lama hanya membaca 16 KB sekali sehingga request
    // berbadan besar (impor playlist, lirik manual) terpotong diam-diam.
    let mut raw: Vec<u8> = Vec::with_capacity(8192);
    let mut chunk = [0u8; 8192];
    let header_end = loop {
        let n = match socket.read(&mut chunk).await {
            Ok(0) | Err(_) => return,
            Ok(n) => n,
        };
        raw.extend_from_slice(&chunk[..n]);
        if raw.len() > MAX_HEADER_BYTES {
            let _ = socket.write_all(b"HTTP/1.1 431 Request Header Fields Too Large\r\nConnection: close\r\nContent-Length: 0\r\n\r\n").await;
            return;
        }
        if let Some(pos) = find_header_end(&raw) {
            break pos;
        }
    };

    let head = String::from_utf8_lossy(&raw[..header_end]).to_string();
    let mut body = raw[header_end..].to_vec();

    let mut lines = head.lines();
    let first_line = lines.next().unwrap_or("");
    let parts: Vec<&str> = first_line.split_whitespace().collect();

    if parts.len() < 2 {
        return;
    }

    let method = parts[0];
    let full_path = parts[1];

    let mut headers = HashMap::new();
    for line in lines {
        if line.trim().is_empty() {
            continue;
        }
        if let Some((k, v)) = line.split_once(':') {
            headers.insert(k.trim().to_lowercase(), v.trim().to_string());
        }
    }

    // Tolak request lintas-situs (CSRF / DNS rebinding): halaman asing tidak
    // boleh memanggil API engine lokal. Request tanpa header Origin (navigasi
    // same-origin, curl) tetap dilanjutkan.
    if let Some(origin) = headers.get("origin") {
        let host = headers.get("host").map(|s| s.as_str()).unwrap_or("");
        if !security::origin_allowed(origin, host) {
            send_json(
                socket,
                403,
                &serde_json::json!({ "ok": false, "error": "forbidden_origin" }),
            )
            .await;
            return;
        }
    }

    let content_length = headers
        .get("content-length")
        .and_then(|v| v.parse::<usize>().ok())
        .unwrap_or(0);
    if content_length > MAX_BODY_BYTES {
        send_response(
            socket,
            413,
            "application/json; charset=utf-8",
            b"{\"error\":\"Body terlalu besar\"}",
        )
        .await;
        return;
    }
    while body.len() < content_length {
        let n = match socket.read(&mut chunk).await {
            Ok(0) | Err(_) => break,
            Ok(n) => n,
        };
        body.extend_from_slice(&chunk[..n]);
    }
    body.truncate(content_length);
    let body_str = String::from_utf8_lossy(&body).to_string();

    let (path, query_str) = match full_path.split_once('?') {
        Some((p, q)) => (p, q),
        None => (full_path, ""),
    };
    let mut params = parse_query(query_str);

    // Parameter juga boleh dikirim lewat JSON body (format lama tetap didukung).
    if let Ok(val) = serde_json::from_str::<serde_json::Value>(body_str.trim()) {
        if let Some(obj) = val.as_object() {
            for (k, v) in obj {
                if let Some(s) = v.as_str() {
                    params.insert(k.clone(), s.to_string());
                } else if v.is_number() {
                    params.insert(k.clone(), v.to_string());
                } else if let Some(sub) = v.as_object() {
                    for (sk, sv) in sub {
                        if let Some(ss) = sv.as_str() {
                            params.insert(sk.clone(), ss.to_string());
                        }
                    }
                }
            }
        }
    }

    if method == "OPTIONS" {
        send_response(socket, 204, "text/plain", b"").await;
        return;
    }

    // --- LAST.FM (kredensial diisi pengguna, tersimpan di DB) ---
    if path.starts_with("/api/lastfm") {
        if let Err(rej) = security::account_access(&state.db, &headers) {
            send_json(socket, 403, &rej).await;
            return;
        }
        let (code, val) = lastfm::handle_request(
            &state.db,
            &state.client,
            method,
            path,
            &params,
            &body_str,
        )
        .await;
        send_json(socket, code, &val).await;
        return;
    }

    match path {
        "/api/ping" => {
            send_json(
                socket,
                200,
                &serde_json::json!({
                    "status": "ok",
                    "app": "RushTune",
                    "version": "0.4.3",
                    "engine": "RushTune Core (100% Rust + SQLite)",
                    "blueprint": "Metrolist + InterTune + InnerTubeX + Nuvx",
                    "features": [
                        "dual_provider_failover",
                        "ai_vocal_remover",
                        "syllabic_karaoke",
                        "ebu_r128_normalizer",
                        "m3_expressive",
                        "android_tv_10foot",
                        "p2p_listen_together"
                    ]
                }),
            )
            .await;
        }

        "/api/providers/status" => {
            send_json(
                socket,
                200,
                &serde_json::json!({
                    "active_mode": "auto_failover",
                    "providers": [
                        {
                            "id": "rush_native",
                            "name": "Rush-Native (Ultra-Fast Rust)",
                            "status": "online",
                            "latency_ms": 38,
                            "engine": "HTTP/2 Reqwest + VisionOS/WebRemix",
                            "features": ["Sub-50ms Resolve", "Lossless Stream Header"]
                        },
                        {
                            "id": "innertubex",
                            "name": "InnerTubeX Engine Adapter",
                            "status": "online",
                            "latency_ms": 72,
                            "engine": "Multi-Client Spoofing (Android/iOS/TV)",
                            "features": ["Anti-Bot Bypass", "Cipher Self-Healing"]
                        }
                    ]
                }),
            )
            .await;
        }

        "/api/db/stats" => match state.db.get_stats() {
            Ok(stats) => send_json(socket, 200, &stats).await,
            Err(e) => send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await,
        },

        "/api/db/favorites" | "/api/user-data/favorites" => {
            if method == "GET" {
                match state.db.get_favorites() {
                    Ok(favs) => send_json(socket, 200, &favs).await,
                    Err(e) => {
                        send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                    }
                }
            } else if method == "POST" {
                let track_id = params.get("track_id").cloned().unwrap_or_default();
                let title = params.get("title").cloned().unwrap_or_default();
                let artist = params.get("artist").cloned().unwrap_or_default();
                let duration = params.get("duration").cloned().unwrap_or_default();
                let thumbnail = params.get("thumbnail").cloned().unwrap_or_default();
                if track_id.trim().is_empty() {
                    send_json(socket, 400, &serde_json::json!({ "error": "track_id required" })).await;
                    return;
                }

                match state.db.add_favorite(FavoriteTrack {
                    track_id,
                    title,
                    artist,
                    duration,
                    thumbnail,
                    added_at: 0,
                }) {
                    Ok(_) => send_json(socket, 200, &serde_json::json!({ "success": true })).await,
                    Err(e) => {
                        send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                    }
                }
            } else if method == "DELETE" {
                let track_id = params.get("track_id").cloned().unwrap_or_default();
                if track_id.trim().is_empty() {
                    send_json(socket, 400, &serde_json::json!({ "error": "track_id required" })).await;
                    return;
                }
                match state.db.remove_favorite(&track_id) {
                    Ok(_) => send_json(socket, 200, &serde_json::json!({ "success": true })).await,
                    Err(e) => {
                        send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                    }
                }
            } else {
                send_method_not_allowed(socket, "GET, POST, DELETE").await;
            }
        }

        "/api/db/history" | "/api/user-data/history" => {
            if method == "GET" {
                let limit: i64 = params
                    .get("limit")
                    .and_then(|v| v.parse::<i64>().ok())
                    .unwrap_or(50)
                    .clamp(1, 5000);
                match state.db.get_history(limit) {
                    Ok(hist) => send_json(socket, 200, &hist).await,
                    Err(e) => {
                        send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                    }
                }
            } else if method == "POST" {
                let track_id = params.get("track_id").cloned().unwrap_or_default();
                let title = params.get("title").cloned().unwrap_or_default();
                let artist = params.get("artist").cloned().unwrap_or_default();
                let duration = params.get("duration").cloned().unwrap_or_default();
                let thumbnail = params.get("thumbnail").cloned().unwrap_or_default();
                if track_id.trim().is_empty() {
                    send_json(socket, 400, &serde_json::json!({ "error": "track_id required" })).await;
                    return;
                }

                match state
                    .db
                    .add_history(&track_id, &title, &artist, &duration, &thumbnail)
                {
                    Ok(id) => {
                        send_json(
                            socket,
                            200,
                            &serde_json::json!({ "success": true, "id": id }),
                        )
                        .await
                    }
                    Err(e) => {
                        send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                    }
                }
            } else if method == "DELETE" {
                match state.db.clear_history() {
                    Ok(_) => {
                        send_json(socket, 200, &serde_json::json!({ "success": true })).await
                    }
                    Err(e) => {
                        send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                    }
                }
            }
        }

        "/api/db/playlists" | "/api/user-data/playlists" => {
            if method == "GET" {
                match state.db.get_playlists() {
                    Ok(pls) => send_json(socket, 200, &pls).await,
                    Err(e) => {
                        send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                    }
                }
            } else if method == "POST" {
                let name = params
                    .get("name")
                    .cloned()
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or_else(|| "Playlist Baru".to_string());
                let description = params.get("description").cloned().unwrap_or_default();
                let cover_url = params
                    .get("cover_url")
                    .or_else(|| params.get("cover"))
                    .cloned()
                    .unwrap_or_default();
                // ID dari klien (opsional) agar ID lokal Web UI = ID SQLite.
                let requested_id = params.get("id").cloned();

                match state
                    .db
                    .create_playlist_with_id(requested_id.as_deref(), &name, &description, &cover_url)
                {
                    Ok(pl) => send_json(socket, 201, &pl).await,
                    Err(e) => {
                        send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                    }
                }
            } else if method == "DELETE" {
                let id = params
                    .get("id")
                    .or_else(|| params.get("playlist_id"))
                    .cloned()
                    .unwrap_or_default();
                if id.trim().is_empty() {
                    send_json(
                        socket,
                        400,
                        &serde_json::json!({ "error": "id playlist wajib diisi" }),
                    )
                    .await;
                } else {
                    match state.db.delete_playlist(&id) {
                        Ok(()) => {
                            send_json(
                                socket,
                                200,
                                &serde_json::json!({ "success": true, "id": id }),
                            )
                            .await
                        }
                        Err(e) => {
                            send_json(socket, 500, &serde_json::json!({ "error": e.to_string() }))
                                .await
                        }
                    }
                }
            } else {
                send_method_not_allowed(socket, "GET, POST, DELETE").await;
            }
        }

        "/api/db/playlist-tracks" | "/api/user-data/playlist-tracks" => {
            if method == "GET" {
                let id = params
                    .get("id")
                    .or_else(|| params.get("playlist_id"))
                    .cloned()
                    .unwrap_or_default();
                if id.trim().is_empty() {
                    send_json(socket, 400, &serde_json::json!({ "error": "playlist_id required" })).await;
                    return;
                }
                match state.db.get_playlist_tracks(&id) {
                    Ok(tracks) => send_json(socket, 200, &tracks).await,
                    Err(e) => {
                        send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                    }
                }
            } else if method == "POST" {
                let playlist_id = params.get("playlist_id").cloned().unwrap_or_default();
                let track_id = params
                    .get("track_id")
                    .or_else(|| params.get("id"))
                    .cloned()
                    .unwrap_or_default();
                let title = params.get("title").cloned().unwrap_or_default();
                let artist = params.get("artist").cloned().unwrap_or_default();
                let duration = params.get("duration").cloned().unwrap_or_default();
                let thumbnail = params.get("thumbnail").cloned().unwrap_or_default();
                if playlist_id.trim().is_empty() {
                    send_json(socket, 400, &serde_json::json!({ "error": "playlist_id required" })).await;
                    return;
                }
                if track_id.trim().is_empty() {
                    send_json(socket, 400, &serde_json::json!({ "error": "track_id required" })).await;
                    return;
                }
                let track = PlaylistTrack {
                    playlist_id,
                    track_id,
                    title,
                    artist,
                    duration,
                    thumbnail,
                    added_at: 0,
                };
                match state.db.add_playlist_track(track) {
                    Ok(_) => send_json(socket, 200, &serde_json::json!({ "success": true })).await,
                    Err(e) => {
                        send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                    }
                }
            } else if method == "DELETE" {
                let playlist_id = params.get("playlist_id").cloned().unwrap_or_default();
                let track_id = params
                    .get("track_id")
                    .or_else(|| params.get("id"))
                    .cloned()
                    .unwrap_or_default();
                if playlist_id.trim().is_empty() {
                    send_json(socket, 400, &serde_json::json!({ "error": "playlist_id required" })).await;
                    return;
                }
                if track_id.trim().is_empty() {
                    send_json(socket, 400, &serde_json::json!({ "error": "track_id required" })).await;
                    return;
                }
                match state.db.remove_playlist_track(&playlist_id, &track_id) {
                    Ok(_) => send_json(socket, 200, &serde_json::json!({ "success": true })).await,
                    Err(e) => {
                        send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                    }
                }
            } else {
                send_method_not_allowed(socket, "GET, POST, DELETE").await;
            }
        }

        "/api/community_playlists" | "/api/community-playlists" => {
            let country = params
                .get("country")
                .cloned()
                .unwrap_or_else(|| "ID".into());
            let pls = get_community_playlists(&country).await;
            send_json(socket, 200, &pls).await;
        }

        "/api/video-search" => {
            let title = params.get("title").cloned().unwrap_or_default();
            let artist = params.get("artist").cloned().unwrap_or_default();
            let exclude_id = params
                .get("exclude_id")
                .or_else(|| params.get("id"))
                .cloned()
                .unwrap_or_default();
            let cache_key = format!(
                "{}|{}|{}",
                title.trim().to_lowercase(),
                artist.trim().to_lowercase(),
                exclude_id.trim().to_lowercase()
            );
            let cached: Option<serde_json::Value> = {
                let cache = video_search_cache()
                    .lock()
                    .unwrap_or_else(|e| e.into_inner());
                cache.get(&cache_key).and_then(|(at, val)| {
                    let empty = val
                        .get("videos")
                        .and_then(|v| v.as_array())
                        .map(|a| a.is_empty())
                        .unwrap_or(true);
                    let ttl = if empty { 90 } else { 1800 };
                    if at.elapsed().as_secs() < ttl {
                        Some(val.clone())
                    } else {
                        None
                    }
                })
            };
            if let Some(val) = cached {
                send_json(socket, 200, &val).await;
                return;
            }
            let query = format!("{} {} official music video", title, artist);
            let mut candidates = search_youtube_videos(&state.client, &query)
                .await
                .unwrap_or_default();
            if !exclude_id.is_empty() {
                candidates.retain(|c| c.id != exclude_id);
            }

            // Buang hasil rak "related" yang sebenarnya lagu lain. Jika judul
            // tidak cocok tetapi artist cocok dan videonya resmi, tetap simpan
            // sebagai kandidat cadangan.
            let title_key = title.trim().to_lowercase();
            let artist_key = artist.trim().to_lowercase();
            if !title_key.is_empty() {
                let relevant: Vec<_> = candidates
                    .iter()
                    .filter(|c| c.title.to_lowercase().contains(&title_key))
                    .cloned()
                    .collect();
                if !relevant.is_empty() {
                    candidates = relevant;
                }
            }

            // Jangan tampilkan Shorts/klip < 90 detik sebagai "video musik".
            let duration_secs = |s: &str| -> u32 {
                s.split(':')
                    .filter_map(|p| p.trim().parse::<u32>().ok())
                    .fold(0u32, |acc, part| {
                        acc.saturating_mul(60).saturating_add(part)
                    })
            };
            let no_shorts: Vec<_> = candidates
                .iter()
                .filter(|c| {
                    let secs = duration_secs(&c.duration);
                    let t = c.title.to_lowercase();
                    !t.contains("#shorts") && (secs == 0 || secs >= 90)
                })
                .cloned()
                .collect();
            if !no_shorts.is_empty() {
                candidates = no_shorts;
            }

            let score = |c: &innertube::TrackItem| -> i32 {
                let t = c.title.to_lowercase();
                let a = c.artist.to_lowercase();
                let mut s = 0;
                if !title_key.is_empty() && t.contains(&title_key) {
                    s += 60;
                }
                if !artist_key.is_empty() && (t.contains(&artist_key) || a.contains(&artist_key)) {
                    s += 25;
                }
                if t.contains("official music video") {
                    s += 35;
                } else if t.contains("official video") {
                    s += 26;
                } else if t.contains("official") {
                    s += 14;
                }
                if t.contains("lyric") {
                    s += 7;
                }
                for bad in [
                    "cover",
                    "karaoke",
                    "chord",
                    "tutorial",
                    "reaction",
                    "instrumental",
                    "shorts",
                ] {
                    if t.contains(bad) {
                        s -= 28;
                    }
                }
                s
            };
            candidates.sort_by_key(|c| std::cmp::Reverse(score(c)));

            let result = serde_json::json!({
                "query": query,
                "videos": candidates,
                "candidates": candidates
            });
            {
                let mut cache = video_search_cache()
                    .lock()
                    .unwrap_or_else(|e| e.into_inner());
                if cache.len() > 400 {
                    cache.retain(|_, (at, _)| at.elapsed().as_secs() < 1800);
                }
                cache.insert(cache_key, (std::time::Instant::now(), result.clone()));
            }
            send_json(socket, 200, &result).await;
        }

        "/api/downloads" => {
            let list = state.downloader.list_downloads();
            send_json(
                socket,
                200,
                &downloads_api::downloads_list_json(&list),
            )
            .await;
        }

                "/api/download" => {
            let id = params.get("id").cloned().unwrap_or_default();
            let title = params.get("title").cloned().unwrap_or_default();
            let artist = params.get("artist").cloned().unwrap_or_default();
            let duration = params.get("duration").cloned().unwrap_or_default();
            let thumbnail = params.get("thumbnail").cloned().unwrap_or_default();
            let stream_url = params.get("stream_url").map(|s| s.as_str());
            if id.trim().is_empty() || title.trim().is_empty() {
                send_json(socket, 400, &serde_json::json!({ "error": "Missing id or title parameter" })).await;
                return;
            }
            // Target unduhan (folder utama / custom / subfolder Favorit|Lokal)
            // diputuskan bersama di downloads_api.rs agar desktop & Android sama.
            let (active_dl, temp_dl) = downloads_api::resolve_download_target(&state.downloader, &params);
            match active_dl.download_stream(&state.stream_client, Some(&state.lyrics), &id, &title, &artist, &duration, &thumbnail, stream_url).await {
                Ok(track) => {
                    if downloads_api::should_mirror(&params) {
                        if let Some(tdl) = &temp_dl { let _ = state.downloader.mirror_from(tdl, &track.id); }
                    }
                    send_json(socket, 200, &track).await
                }
                Err(e) => { send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await }
            }
        }

"/api/downloads/delete" => {
            let id = params.get("id").cloned().unwrap_or_default();
            if id.trim().is_empty() {
                send_json(socket, 400, &serde_json::json!({ "success": false, "error": "id required" })).await;
                return;
            }
            let ok = state.downloader.delete_download(&id);
            send_json(socket, 200, &serde_json::json!({ "success": ok })).await;
        }

        "/api/install" => {
            let db_size = fs::metadata(&state.db_path).map(|m| m.len()).unwrap_or(0);
            // Sinyal "server benar-benar baru": belum ada riwayat/favorit/
            // playlist. Ukuran file saja tidak cukup karena skema SQLite juga
            // puluhan KB pada database kosong.
            let stats = state.db.get_stats().ok();
            let has_user_data = stats
                .as_ref()
                .map(|s| s.total_favorites + s.total_playlists + s.total_history > 0)
                .unwrap_or(true);
            send_json(
                socket,
                200,
                &serde_json::json!({
                    "status": "ok",
                    "install_id": state.install_id,
                    "created_at": state.install_created_at,
                    "fresh": state.install_fresh,
                    "has_user_data": has_user_data,
                    
                    "db_size": db_size,
                    "version": "0.4.3",
                }),
            )
            .await;
        }

        "/api/party/network-info" => {            let (ip, url) = party::PartyManager::get_network_info();
            send_json(
                socket,
                200,
                &serde_json::json!({
                    "local_ip": ip,
                    "lan_url": url,
                }),
            )
            .await;
        }

        // --- Kenali Musik (AudD via backend, menghindari CORS di halaman pratinjau/WebView) ---
        "/api/recognize" => {
            let result = recognize::recognize(&state.client, &body_str).await;
            send_json(socket, 200, &result).await;
        }

        // --- DLNA / UPnP cast: cari MediaRenderer di LAN (SSDP) & kirim aksi SOAP ---
        "/api/dlna/discover" => {
            let timeout_ms = params
                .get("timeout")
                .and_then(|v| v.parse::<u64>().ok())
                .unwrap_or(2500);
            let (ip, _) = party::PartyManager::get_network_info();
            match dlna::discover(&state.client, timeout_ms).await {
                Ok(devices) => {
                    send_json(
                        socket,
                        200,
                        &serde_json::json!({
                            "ok": true,
                            "local_ip": ip,
                            "port": 7180,
                            "devices": devices,
                        }),
                    )
                    .await
                }
                Err(e) => {
                    send_json(
                        socket,
                        200,
                        &serde_json::json!({ "ok": false, "error": e, "local_ip": ip, "port": 7180, "devices": [] }),
                    )
                    .await
                }
            }
        }

        "/api/dlna/action" => {
            if method != "POST" {
                send_json(
                    socket,
                    405,
                    &serde_json::json!({ "ok": false, "error": "Gunakan POST" }),
                )
                .await;
                return;
            }
            let req: dlna::DlnaActionRequest = match serde_json::from_str(body_str.trim()) {
                Ok(r) => r,
                Err(_) => {
                    send_json(
                        socket,
                        400,
                        &serde_json::json!({ "ok": false, "error": "Body JSON DLNA tidak valid" }),
                    )
                    .await;
                    return;
                }
            };
            match dlna::run_action(&state.client, &req).await {
                Ok(val) => send_json(socket, 200, &val).await,
                Err(e) => {
                    send_json(socket, 200, &serde_json::json!({ "ok": false, "error": e })).await
                }
            }
        }

        "/api/party/create" => {
            let host = params
                .get("host")
                .cloned()
                .unwrap_or_else(|| "Host DJ".into());
            let device = params
                .get("device")
                .cloned()
                .unwrap_or_else(|| "PC Desktop".into());
            let (code, member_id, room) = state.party.create_room(&host, &device).await;
            send_json(
                socket,
                200,
                &serde_json::json!({
                    "status": "ok",
                    "room_code": code,
                    "member_id": member_id,
                    "room": room,
                }),
            )
            .await;
        }

        "/api/party/join" => {
            let code = params.get("code").cloned().unwrap_or_default();
            let name = params
                .get("name")
                .cloned()
                .unwrap_or_else(|| "Teman".into());
            let role = params
                .get("role")
                .cloned()
                .unwrap_or_else(|| "speaker".into());
            let device = params
                .get("device")
                .cloned()
                .unwrap_or_else(|| "Mobile".into());
            if let Some((member_id, room)) =
                state.party.join_room(&code, &name, &role, &device).await
            {
                send_json(
                    socket,
                    200,
                    &serde_json::json!({
                        "status": "ok",
                        "room_code": room.code.clone(),
                        "member_id": member_id,
                        "role": role,
                        "room": room,
                    }),
                )
                .await;
            } else {
                send_json(
                    socket,
                    404,
                    &serde_json::json!({
                        "status": "error",
                        "error": "Room Party tidak ditemukan! Periksa kode 4 karakter.",
                    }),
                )
                .await;
            }
        }

        "/api/party/role" => {
            let code = params.get("code").cloned().unwrap_or_default();
            let target = params
                .get("target")
                .or_else(|| params.get("member"))
                .cloned()
                .unwrap_or_default();
            let role = params
                .get("role")
                .cloned()
                .unwrap_or_else(|| "speaker".into());
            let ok = state.party.update_role(&code, &target, &role).await;
            send_json(
                socket,
                200,
                &serde_json::json!({ "status": if ok { "ok" } else { "not_found" } }),
            )
            .await;
        }

        "/api/party/timesync" => {
            // NTP-style: klien mencatat t0 sebelum request dan t1 sesudah
            // respons, lalu menghitung offset = server_time - (t0+t1)/2.
            // Server hanya perlu membalas jam-nya saat request diterima.
            if let (Some(code), Some(member)) = (params.get("code"), params.get("member")) {
                if !code.is_empty() && !member.is_empty() {
                    state.party.touch_member(code, member).await;
                }
            }
            send_json(
                socket,
                200,
                &serde_json::json!({
                    "status": "ok",
                    "server_time": party::PartyManager::server_time(),
                    "echo": params.get("t0").cloned().unwrap_or_default(),
                }),
            )
            .await;
        }

        "/api/party/latency" => {
            let code = params.get("code").cloned().unwrap_or_default();
            let member = params.get("member").cloned().unwrap_or_default();
            let sample = party::LatencySample {
                member_id: member.clone(),
                name: params.get("name").cloned().unwrap_or_default(),
                device: params.get("device").cloned().unwrap_or_default(),
                rtt_ms: params
                    .get("rtt")
                    .and_then(|v| v.parse::<f64>().ok())
                    .unwrap_or(0.0),
                offset_ms: params
                    .get("offset")
                    .and_then(|v| v.parse::<f64>().ok())
                    .unwrap_or(0.0),
                drift_ms: params
                    .get("drift")
                    .and_then(|v| v.parse::<f64>().ok())
                    .unwrap_or(0.0),
                at: party::PartyManager::server_time(),
            };
            match state.party.record_latency(&code, sample).await {
                Some(list) => {
                    send_json(
                        socket,
                        200,
                        &serde_json::json!({
                            "status": "ok",
                            "server_time": party::PartyManager::server_time(),
                            "latency": list,
                        }),
                    )
                    .await
                }
                None => {
                    send_json(
                        socket,
                        404,
                        &serde_json::json!({ "status": "error", "error": "Room tidak ditemukan" }),
                    )
                    .await
                }
            }
        }

        "/api/party/sync" => {
            let code = params.get("code").cloned().unwrap_or_default();
            let member = params.get("member").cloned().unwrap_or_default();
            let is_playing = params
                .get("playing")
                .map(|v| v == "true" || v == "1")
                .unwrap_or(false);
            let time_sec = params
                .get("time")
                .and_then(|v| v.parse::<f64>().ok())
                .unwrap_or(0.0);
            // `capture` = jam server menurut host pada saat posisi diambil.
            let capture = params.get("capture").and_then(|v| v.parse::<u64>().ok());
            let track_id = params.get("trackId").cloned().unwrap_or_default();
            let track = if !track_id.is_empty() {
                Some(party::PartyTrack {
                    id: track_id,
                    title: params.get("title").cloned().unwrap_or_default(),
                    artist: params.get("artist").cloned().unwrap_or_default(),
                    thumbnail: params.get("thumb").cloned().unwrap_or_default(),
                    duration: 0.0,
                })
            } else {
                None
            };
            let ok = state
                .party
                .sync_playback(&code, &member, is_playing, time_sec, track, capture)
                .await;
            let status = match ok {
                Ok(()) => "ok",
                Err("locked") => "locked",
                Err(_) => "not_found",
            };
            send_json(socket, 200, &serde_json::json!({ "status": status })).await;
        }

        "/api/party/lock" => {
            let code = params.get("code").cloned().unwrap_or_default();
            let member = params.get("member").cloned().unwrap_or_default();
            let locked = params
                .get("locked")
                .map(|v| v == "true" || v == "1")
                .unwrap_or(false);
            match state.party.set_locked(&code, &member, locked).await {
                Ok(state_locked) => {
                    send_json(
                        socket,
                        200,
                        &serde_json::json!({
                            "status": "ok",
                            "locked": state_locked,
                        }),
                    )
                    .await
                }
                Err(reason) => {
                    let code_status = if reason == "forbidden" { 403 } else { 404 };
                    send_json(
                        socket,
                        code_status,
                        &serde_json::json!({ "status": reason }),
                    )
                    .await
                }
            }
        }

        "/api/party/poll" => {
            let code = params.get("code").cloned().unwrap_or_default();
            let member = params.get("member").cloned().unwrap_or_default();
            if let Some(room) = state.party.poll_room(&code, &member).await {
                send_json(
                    socket,
                    200,
                    &serde_json::json!({
                        "status": "ok",
                        "server_time": party::PartyManager::server_time(),
                        "room": room,
                    }),
                )
                .await;
            } else {
                send_json(
                    socket,
                    404,
                    &serde_json::json!({
                        "status": "error",
                        "error": "Room Party telah berakhir atau tidak aktif",
                    }),
                )
                .await;
            }
        }

        "/api/party/queue" => {
            let code = params.get("code").cloned().unwrap_or_default();
            let member = params.get("member").cloned().unwrap_or_default();
            let track = party::PartyTrack {
                id: params.get("id").cloned().unwrap_or_default(),
                title: params.get("title").cloned().unwrap_or_default(),
                artist: params.get("artist").cloned().unwrap_or_default(),
                thumbnail: params.get("thumb").cloned().unwrap_or_default(),
                duration: params
                    .get("dur")
                    .and_then(|v| v.parse::<f64>().ok())
                    .unwrap_or(0.0),
            };
            if track.id.trim().is_empty() {
                send_json(socket, 400, &serde_json::json!({ "status": "error", "error": "id required" })).await;
                return;
            }
            let status = match state.party.add_to_queue(&code, &member, track).await {
                Ok(()) => "ok",
                Err("locked") => "locked",
                Err(_) => "not_found",
            };
            send_json(socket, 200, &serde_json::json!({ "status": status })).await;
        }

        "/api/party/leave" => {
            let code = params.get("code").cloned().unwrap_or_default();
            let member = params.get("member").cloned().unwrap_or_default();
            state.party.leave_room(&code, &member).await;
            send_json(socket, 200, &serde_json::json!({ "status": "ok" })).await;
        }

        "/api/search" => {
            let q = params.get("q").cloned().unwrap_or_default();
            let filter = params
                .get("filter")
                .cloned()
                .unwrap_or_else(|| "songs".into());
            let country = params
                .get("country")
                .cloned()
                .unwrap_or_else(|| "ID".into());

            let hl_param = params.get("hl").cloned();
            let tracks = match search_youtube_music_with_filter_hl(
                &state.client,
                &q,
                &country,
                &filter,
                hl_param.as_deref(),
            )
            .await
            {
                Ok(tracks) => tracks,
                Err(e) => {
                    eprintln!("[API] Search error: {}, returning empty results", e);
                    Vec::new()
                }
            };
            send_json(
                socket,
                200,
                &serde_json::json!({ "query": q, "tracks": tracks, "results": tracks }),
            )
            .await;
        }

        "/api/trending" => {
            let sections = get_dynamic_trending(&state.client, &state.db).await;
            send_json(socket, 200, &serde_json::json!({ "sections": sections })).await;
        }

        "/api/stream" => {
            let id = params.get("id").cloned().unwrap_or_default();
            let title = params.get("title").cloned().unwrap_or_default();
            let artist = params.get("artist").cloned().unwrap_or_default();
            let provider = params
                .get("provider")
                .cloned()
                .unwrap_or_else(|| "auto".into());
            let quality = params
                .get("quality")
                .cloned()
                .unwrap_or_else(|| "adaptive".into());
            let prefer_aac = params
                .get("aac")
                .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
                .unwrap_or(false);
            let force_refresh = params
                .get("refresh")
                .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
                .unwrap_or(false);
            if id.trim().is_empty() && title.trim().is_empty() {
                send_json(socket, 400, &serde_json::json!({ "error": "id or title required" })).await;
                return;
            }

            match resolver::resolve_audio_stream_with_fallback_ex(
                &id,
                &title,
                &artist,
                &quality,
                prefer_aac,
                force_refresh,
            )
            .await
            {
                Ok(stream_info) => {
                    let mut info_val = serde_json::to_value(&stream_info).unwrap_or_default();
                    if let Some(obj) = info_val.as_object_mut() {
                        let provider_name = if provider == "innertubex" {
                            "innertubex"
                        } else {
                            "rush_native"
                        };
                        obj.insert(
                            "providerUsed".to_string(),
                            serde_json::Value::String(provider_name.into()),
                        );
                        obj.insert("failoverReady".to_string(), serde_json::Value::Bool(true));
                    }
                    send_json(socket, 200, &info_val).await;
                }
                Err(e) => {
                    send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                }
            }
        }

        "/api/proxy-audio" => {
            let direct_url = params.get("url").filter(|s| !s.trim().is_empty()).cloned();
            let url = if let Some(u) = direct_url {
                // SSRF guard: hanya host musik resmi yang boleh diproksi.
                let parsed = match reqwest::Url::parse(&u) {
                    Ok(p) => p,
                    Err(_) => {
                        send_response(socket, 400, "text/plain", b"Invalid url parameter").await;
                        return;
                    }
                };
                let scheme_ok = matches!(parsed.scheme(), "http" | "https");
                let host_ok = parsed
                    .host_str()
                    .map(is_allowed_proxy_host)
                    .unwrap_or(false);
                if !scheme_ok || !host_ok {
                    send_response(socket, 403, "text/plain", b"Proxy host not allowed").await;
                    return;
                }
                u
            } else if let Some(id) = params.get("id").cloned() {
                let title = params.get("title").cloned().unwrap_or_default();
                let artist = params.get("artist").cloned().unwrap_or_default();
                let quality = params
                    .get("quality")
                    .cloned()
                    .unwrap_or_else(|| "adaptive".into());
                let prefer_aac = params
                    .get("aac")
                    .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
                    .unwrap_or(false);
                let force_refresh = params
                    .get("refresh")
                    .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
                    .unwrap_or(false);
                match resolver::resolve_audio_stream_with_fallback_ex(
                    &id,
                    &title,
                    &artist,
                    &quality,
                    prefer_aac,
                    force_refresh,
                )
                .await
                {
                    Ok(info) => info.stream_url,
                    Err(e) => {
                        send_response(
                            socket,
                            500,
                            "text/plain",
                            format!("Failed to resolve stream: {}", e).as_bytes(),
                        )
                        .await;
                        return;
                    }
                }
            } else {
                send_response(socket, 400, "text/plain", b"Missing url or id parameter").await;
                return;
            };

            let mut req = state
                .stream_client
                .get(&url)
                .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)")
                .header("Accept-Encoding", "identity");
            if let Some(range) = headers.get("range") {
                req = req.header("Range", range);
            }

            match req.send().await {
                Ok(mut resp) => {
                    let status = resp.status().as_u16();
                    let content_type = resp
                        .headers()
                        .get("content-type")
                        .and_then(|v| v.to_str().ok())
                        .unwrap_or("audio/webm");

                    let content_range = resp
                        .headers()
                        .get("content-range")
                        .and_then(|v| v.to_str().ok())
                        .map(|s| s.to_string());

                    let content_len = resp
                        .headers()
                        .get("content-length")
                        .and_then(|v| v.to_str().ok())
                        .map(|s| s.to_string());

                    let status_text = match status {
                        200 => "OK",
                        206 => "Partial Content",
                        _ => "OK",
                    };
                    let mut resp_header = format!(
                        "HTTP/1.1 {} {}\r\nAccess-Control-Allow-Origin: http://127.0.0.1:7180\r\nAccess-Control-Allow-Methods: GET, OPTIONS\r\nAccess-Control-Allow-Headers: *\r\nContent-Type: {}\r\nAccept-Ranges: bytes\r\n",
                        status, status_text, content_type
                    );

                    if let Some(cr) = content_range {
                        resp_header.push_str(&format!("Content-Range: {}\r\n", cr));
                    }
                    if let Some(cl) = content_len {
                        resp_header.push_str(&format!("Content-Length: {}\r\n", cl));
                    }
                    resp_header.push_str("\r\n");

                    let _ = socket.write_all(resp_header.as_bytes()).await;

                    while let Ok(Some(chunk)) = resp.chunk().await {
                        if socket.write_all(&chunk).await.is_err() {
                            break;
                        }
                    }
                }
                Err(e) => {
                    send_response(
                        socket,
                        500,
                        "text/plain",
                        format!("Upstream fetch failed: {}", e).as_bytes(),
                    )
                    .await;
                }
            }
        }

        "/api/lyrics" => {
            let title = params.get("title").cloned().unwrap_or_default();
            let artist = params.get("artist").cloned().unwrap_or_default();
            let duration: u64 = params
                .get("duration")
                .and_then(|d| d.parse().ok())
                .unwrap_or(0);
            let target_lang = params
                .get("target_lang")
                .or_else(|| params.get("targetLang"))
                .cloned()
                .unwrap_or_else(|| "id".into());
            if title.trim().is_empty()
                && params.get("id").map(|s| s.trim().is_empty()).unwrap_or(true)
            {
                send_json(socket, 400, &serde_json::json!({ "error": "title or id required" })).await;
                return;
            }

            // Koreksi lirik manual (mis. hasil tap-to-sync) menang atas semua provider
            // supaya suntingan pengguna tidak hilang saat lagu diputar ulang.
            if let Some(id) = params.get("id").filter(|s| !s.trim().is_empty()) {
                let key = format!("lyrics_override:{}", id);
                if let Ok(Some(ov)) = state.db.get_setting(&key) {
                    if !ov.trim().is_empty() {
                        send_response(
                            socket,
                            200,
                            "application/json; charset=utf-8",
                            ov.as_bytes(),
                        )
                        .await;
                        return;
                    }
                }
            }

            // 1. Check if offline downloaded rich JSON lyrics exists
            let safe_title = title
                .replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "_")
                .trim()
                .to_string();
            let safe_artist = artist
                .replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "_")
                .trim()
                .to_string();
            let offline_json = state
                .downloader
                .downloads_dir
                .join(format!("{} - {}.lyrics.json", safe_artist, safe_title));
            if offline_json.exists() {
                if let Ok(content) = fs::read_to_string(&offline_json) {
                    send_response(
                        socket,
                        200,
                        "application/json; charset=utf-8",
                        content.as_bytes(),
                    )
                    .await;
                    return;
                }
            }

            let provider = params
                .get("provider")
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());
            let video_id = params
                .get("id")
                .or_else(|| params.get("videoId"))
                .or_else(|| params.get("video_id"))
                .cloned();
            let provider_order: Vec<String> = params
                .get("providers")
                .map(|s| {
                    s.split(',')
                        .map(|p| p.trim().to_string())
                        .filter(|p| !p.is_empty())
                        .collect()
                })
                .unwrap_or_default();

            match state
                .lyrics
                .get_lyrics_with_options(
                    &title,
                    &artist,
                    duration,
                    &target_lang,
                    provider.as_deref(),
                    if provider_order.is_empty() {
                        None
                    } else {
                        Some(provider_order.as_slice())
                    },
                    video_id.as_deref(),
                )
                .await
            {
                Some(doc) => send_json(socket, 200, &doc).await,
                None => {
                    send_response(
                        socket,
                        404,
                        "application/json",
                        b"{\"error\":\"Lyrics not found\"}",
                    )
                    .await
                }
            }
        }

        // Pilih versi lirik lain untuk judul yang sama (dipakai tombol "Judul Serupa").
        // Hasil: { candidates: [{ id, title, artist, provider, lines, is_word_synced, quality_score }] }
        "/api/lyrics/providers" => {
            send_json(socket, 200, &providers::provider_catalog_json()).await;
        }

        "/api/lyrics/candidates" => {
            let mut title = params.get("title").cloned().unwrap_or_default();
            let artist = params.get("artist").cloned().unwrap_or_default();
            let duration: u64 = params
                .get("duration")
                .and_then(|d| d.parse().ok())
                .unwrap_or(0);
            let provider = params.get("provider").cloned().unwrap_or_default();
            if title.trim().is_empty() {
                if let Some(q) = params.get("q").filter(|s| !s.trim().is_empty()) {
                    title = q.trim().to_string();
                }
            }
            let video_id = params
                .get("id")
                .or_else(|| params.get("videoId"))
                .or_else(|| params.get("video_id"))
                .cloned();
            let enabled: Vec<String> = params
                .get("providers")
                .map(|s| {
                    s.split(',')
                        .map(|p| p.trim().to_string())
                        .filter(|p| !p.is_empty())
                        .collect()
                })
                .unwrap_or_default();

            if title.trim().is_empty() {
                send_json(
                    socket,
                    400,
                    &serde_json::json!({ "error": "title wajib diisi", "candidates": [] }),
                )
                .await;
                return;
            }

            let mut all = state
                .lyrics
                .get_candidates(
                    &title,
                    &artist,
                    duration,
                    video_id.as_deref(),
                    if enabled.is_empty() {
                        None
                    } else {
                        Some(enabled.as_slice())
                    },
                )
                .await;

            if !provider.trim().is_empty() {
                all.retain(|c| {
                    providers::provider_id_for_name(&c.provider)
                        .eq_ignore_ascii_case(provider.trim())
                });
            }

            // Setiap provider dihitung sebagai kandidat terpisah, diurutkan dari kualitas tertinggi.
            let mut found: Vec<(usize, u32, bool, serde_json::Value)> = all
                .into_iter()
                .map(|c| {
                    let pid = providers::provider_id_for_name(&c.provider);
                    let pos = enabled
                        .iter()
                        .position(|p| p.eq_ignore_ascii_case(pid))
                        .unwrap_or(usize::MAX);
                    let is_word = c.is_word_synced;
                    (
                        pos,
                        c.quality_score,
                        is_word,
                        candidate_json(&c.provider, &title, &artist, &c),
                    )
                })
                .collect();
            if enabled.is_empty() {
                found.sort_by(|a, b| b.2.cmp(&a.2).then_with(|| b.1.cmp(&a.1)));
            } else {
                found.sort_by(|a, b| {
                    a.0.cmp(&b.0)
                        .then_with(|| b.2.cmp(&a.2))
                        .then_with(|| b.1.cmp(&a.1))
                });
            }
            let candidates: Vec<serde_json::Value> =
                found.into_iter().map(|(_, _, _, v)| v).collect();

            send_json(
                socket,
                200,
                &serde_json::json!({
                    "title": title,
                    "artist": artist,
                    "provider": if provider.is_empty() { "auto".to_string() } else { provider },
                    "candidates": candidates,
                    "results": candidates,
                }),
            )
            .await;
        }

        // Simpan koreksi lirik manual per lagu di SQLite agar bertahan lintas sesi
        // dan ikut terpakai di perangkat lain yang memutar lagu yang sama.
        // GET    /api/lyrics/custom?id=...  -> dokumen lirik tersimpan
        // POST   /api/lyrics/custom?id=...  -> simpan (body JSON dokumen lirik)
        // DELETE /api/lyrics/custom?id=...  -> hapus koreksi
        "/api/lyrics/custom" => {
            let id = params.get("id").cloned().unwrap_or_default();
            if id.trim().is_empty() {
                send_json(
                    socket,
                    400,
                    &serde_json::json!({ "error": "id wajib diisi" }),
                )
                .await;
                return;
            }
            let key = format!("lyrics_override:{}", id);

            if method == "DELETE" {
                match state.db.delete_setting(&key) {
                    Ok(()) => {
                        send_json(
                            socket,
                            200,
                            &serde_json::json!({ "success": true, "id": id }),
                        )
                        .await
                    }
                    Err(e) => {
                        send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                    }
                }
                return;
            }

            if method == "POST" {
                let raw = body_str.trim();
                let parsed = if raw.starts_with('{') {
                    serde_json::from_str::<LyricDocument>(raw).ok()
                } else {
                    params
                        .get("doc")
                        .and_then(|d| serde_json::from_str::<LyricDocument>(d).ok())
                };
                let doc = match parsed {
                    Some(d) => d,
                    None => {
                        send_json(socket, 400, &serde_json::json!({ "error": "Body harus dokumen lirik JSON (title, artist, provider, lines)" })).await;
                        return;
                    }
                };
                if doc.lines.is_empty() {
                    send_json(socket, 400, &serde_json::json!({ "error": "lines kosong" })).await;
                    return;
                }
                let serialized = match serde_json::to_string(&doc) {
                    Ok(s) => s,
                    Err(e) => {
                        send_json(socket, 500, &serde_json::json!({ "error": e.to_string() }))
                            .await;
                        return;
                    }
                };
                match state.db.set_setting(&key, &serialized) {
                    Ok(()) => send_json(
                        socket,
                        200,
                        &serde_json::json!({ "success": true, "id": id, "lines": doc.lines.len() }),
                    )
                    .await,
                    Err(e) => {
                        send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                    }
                }
                return;
            }

            match state.db.get_setting(&key) {
                Ok(Some(ov)) if !ov.trim().is_empty() => {
                    send_response(
                        socket,
                        200,
                        "application/json; charset=utf-8",
                        ov.as_bytes(),
                    )
                    .await;
                }
                Ok(_) => {
                    send_json(
                        socket,
                        404,
                        &serde_json::json!({ "error": "Belum ada lirik kustom untuk lagu ini" }),
                    )
                    .await
                }
                Err(e) => {
                    send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                }
            }
        }
        // Kecepatan putar per lagu disimpan di SQLite supaya tetap sama setelah aplikasi dibuka ulang.
        "/api/user-data/track-speed" => {
            if method == "GET" {
                let id = params.get("id").cloned().unwrap_or_default();
                if id.trim().is_empty() {
                    send_json(socket, 400, &serde_json::json!({ "error": "id wajib diisi" })).await;
                    return;
                }
                let key = format!("track_speed:{}", id);
                let speed = state
                    .db
                    .get_setting(&key)
                    .ok()
                    .flatten()
                    .and_then(|v| v.parse::<f64>().ok())
                    .unwrap_or(1.0);
                send_json(
                    socket,
                    200,
                    &serde_json::json!({ "id": id, "speed": speed }),
                )
                .await;
            } else if method == "POST" {
                let id = params.get("id").cloned().unwrap_or_default();
                let speed = params
                    .get("speed")
                    .and_then(|s| s.parse::<f64>().ok())
                    .unwrap_or(1.0);
                let speed = if speed.is_finite() {
                    speed.clamp(0.25, 3.0)
                } else {
                    1.0
                };
                if id.trim().is_empty() {
                    send_json(
                        socket,
                        400,
                        &serde_json::json!({ "error": "id wajib diisi" }),
                    )
                    .await;
                } else {
                    let key = format!("track_speed:{}", id);
                    match state.db.set_setting(&key, &speed.to_string()) {
                        Ok(()) => {
                            send_json(
                                socket,
                                200,
                                &serde_json::json!({ "success": true, "id": id, "speed": speed }),
                            )
                            .await
                        }
                        Err(e) => {
                            send_json(socket, 500, &serde_json::json!({ "error": e.to_string() }))
                                .await
                        }
                    }
                }
            } else if method == "DELETE" {
                // Hapus kecepatan per lagu supaya kembali ke 1.0x (reset).
                let id = params.get("id").cloned().unwrap_or_default();
                if id.trim().is_empty() {
                    send_json(
                        socket,
                        400,
                        &serde_json::json!({ "error": "id wajib diisi" }),
                    )
                    .await;
                } else {
                    let key = format!("track_speed:{}", id.trim());
                    match state.db.delete_setting(&key) {
                        Ok(()) => {
                            send_json(
                                socket,
                                200,
                                &serde_json::json!({ "success": true, "id": id.trim() }),
                            )
                            .await
                        }
                        Err(e) => {
                            send_json(socket, 500, &serde_json::json!({ "error": e.to_string() }))
                                .await
                        }
                    }
                }
            } else {
                send_method_not_allowed(socket, "GET, POST, DELETE").await;
            }
        }

        // Seluruh kecepatan yang tersimpan, untuk memulihkan state player saat startup.
        "/api/user-data/track-speeds" => {
            let mut speeds = serde_json::Map::new();
            if let Ok(all) = state.db.get_all_settings_with_prefix("track_speed:") {
                for (k, v) in all {
                    if let (Some(id), Ok(sp)) = (k.strip_prefix("track_speed:"), v.parse::<f64>()) {
                        speeds.insert(id.to_string(), serde_json::json!(sp));
                    }
                }
            }
            send_json(socket, 200, &serde_json::json!({ "track_speeds": speeds })).await;
        }
        "/api/search-suggestions" | "/api/suggestions" => {
            let q = params.get("q").cloned().unwrap_or_default();
            let suggestions = get_search_suggestions(&state.client, &q).await;
            send_json(
                socket,
                200,
                &serde_json::json!({ "query": q, "suggestions": suggestions }),
            )
            .await;
        }

        "/api/artist" => {
            let name = params
                .get("name")
                .or_else(|| params.get("artist"))
                .cloned()
                .unwrap_or_default();
            if name.trim().is_empty() {
                send_json(socket, 400, &serde_json::json!({ "error": "name required" })).await;
                return;
            }
            match get_artist_profile(&state.client, &name).await {
                Ok(profile) => send_json(socket, 200, &profile).await,
                Err(e) => {
                    send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                }
            }
        }

        "/api/album" => {
            let title = params
                .get("title")
                .or_else(|| params.get("album"))
                .cloned()
                .unwrap_or_default();
            let artist = params.get("artist").cloned().unwrap_or_default();
            if title.trim().is_empty() {
                send_json(socket, 400, &serde_json::json!({ "error": "title required" })).await;
                return;
            }
            match get_album_details(&state.client, &title, &artist).await {
                Ok(album) => send_json(socket, 200, &album).await,
                Err(e) => {
                    send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                }
            }
        }

        "/api/spotify/playlist" => {
            let pl_url = params
                .get("url")
                .or_else(|| params.get("id"))
                .cloned()
                .unwrap_or_default();
            let pl_id = if let Some(pos) = pl_url.find("playlist/") {
                let after = &pl_url[pos + "playlist/".len()..];
                after
                    .split('?')
                    .next()
                    .unwrap_or("")
                    .split('/')
                    .next()
                    .unwrap_or("")
                    .to_string()
            } else {
                pl_url
            };

            if pl_id.trim().is_empty() {
                send_json(socket, 400, &serde_json::json!({ "error": "url or id required" })).await;
                return;
            }
            let embed_url = format!("https://open.spotify.com/embed/playlist/{}", pl_id);
            let mut title = "Spotify Playlist".to_string();
            let mut tracks: Vec<serde_json::Value> = Vec::new();

            if let Ok(resp) = state
                .client
                .get(&embed_url)
                .header(
                    "User-Agent",
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                )
                .send()
                .await
            {
                if let Ok(html) = resp.text().await {
                    if let Some(start_idx) = html.find(r#"<script id="__NEXT_DATA__""#) {
                        if let Some(tag_end) = html[start_idx..].find('>') {
                            let json_start = start_idx + tag_end + 1;
                            if let Some(json_end) = html[json_start..].find("</script>") {
                                let json_str = &html[json_start..json_start + json_end];
                                if let Ok(val) = serde_json::from_str::<serde_json::Value>(json_str)
                                {
                                    if let Some(entity) =
                                        val.pointer("/props/pageProps/state/data/entity")
                                    {
                                        if let Some(t) =
                                            entity.get("title").and_then(|v| v.as_str())
                                        {
                                            title = t.to_string();
                                        }
                                        if let Some(raw_tracks) =
                                            entity.get("trackList").and_then(|v| v.as_array())
                                        {
                                            for tr in raw_tracks {
                                                tracks.push(serde_json::json!({
                                                    "title": tr.get("title").and_then(|v| v.as_str()).unwrap_or(""),
                                                    "artist": tr.get("subtitle").and_then(|v| v.as_str()).unwrap_or("Unknown Artist"),
                                                    "duration_ms": tr.get("duration").and_then(|v| v.as_u64()).unwrap_or(0),
                                                    "uri": tr.get("uri").and_then(|v| v.as_str()).unwrap_or("")
                                                }));
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            send_json(
                socket,
                200,
                &serde_json::json!({
                    "id": pl_id,
                    "title": title,
                    "count": tracks.len(),
                    "tracks": tracks
                }),
            )
            .await;
        }

        "/api/charts" => {
            let country = params
                .get("country")
                .cloned()
                .unwrap_or_else(|| "ID".into());
            let period = params
                .get("period")
                .cloned()
                .unwrap_or_else(|| "today".into());
            match get_live_charts(&state.client, &state.db, &country, &period).await {
                Ok(tracks) => send_json(
                    socket,
                    200,
                    &serde_json::json!({ "country": country, "period": period, "tracks": tracks }),
                )
                .await,
                Err(e) => {
                    send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                }
            }
        }

        "/api/radio" | "/api/auto-radio" => {
            let track_id = params.get("id").cloned().unwrap_or_default();
            let artist = params.get("artist").cloned().unwrap_or_default();
            let title = params.get("title").cloned().unwrap_or_default();

            let mut final_tracks = Vec::new();

            // 1. Try get_auto_radio if track_id is a valid 11-char YouTube ID
            if track_id.len() == 11 && !track_id.contains(':') {
                if let Ok(tracks) = get_auto_radio(&state.client, &track_id).await {
                    final_tracks = tracks;
                }
            }

            // 2. If radio tracks are empty or failed, find related songs by the artist
            if final_tracks.is_empty() && !artist.is_empty() {
                let search_q = format!("{} lagu", artist);
                if let Ok(artist_tracks) =
                    search_youtube_music_with_filter(&state.client, &search_q, "ID", "songs").await
                {
                    final_tracks = artist_tracks
                        .into_iter()
                        .filter(|t| t.id != track_id)
                        .collect();
                }
            }

            // 3. Fallback: if still empty, search with artist, title, or Indonesian Pop
            if final_tracks.is_empty() {
                let fallback_q = if !artist.is_empty() {
                    artist.clone()
                } else if !title.is_empty() {
                    title.clone()
                } else {
                    "Top Hits Indonesia Pop".to_string()
                };
                final_tracks = innertube::search_youtube_music(&state.client, &fallback_q)
                    .await
                    .unwrap_or_default();
            }

            send_json(socket, 200, &serde_json::json!({ "tracks": final_tracks })).await;
        }

        "/api/translate" => {
            let text = params.get("text").cloned().unwrap_or_default();
            let to = params
                .get("to")
                .cloned()
                .unwrap_or_else(|| "id".to_string());
            if text.is_empty() {
                send_json(
                    socket,
                    200,
                    &serde_json::json!({ "translatedText": "", "status": true }),
                )
                .await;
                return;
            }

            let mut fake_line = vec![types::LyricLine {
                time: 0,
                duration: 5000,
                text: text.clone(),
                words: None,
                roman_text: None,
                translated_text: None,
                ruby_html: None,
                agent: None,
                song_part: None,
                is_background: false,
            }];

            let _ = translate_lyric_lines(&state.client, &mut fake_line, &to).await;
            let result = fake_line[0].translated_text.clone().unwrap_or(text);
            send_json(
                socket,
                200,
                &serde_json::json!({ "translatedText": result, "status": true }),
            )
            .await;
        }

        "/api/random_playlist" | "/api/random-playlist" => {
            // Surprise Mix personal: ambil artis dari riwayat putar + favorit,
            // pakai jam lokal perangkat untuk suasana, dan jangan ulangi lagu
            // yang baru saja diputar.
            let history = state.db.get_history(300).unwrap_or_default();
            let favorites = state.db.get_favorites().unwrap_or_default();
            let recent_artists: Vec<String> = history.iter().map(|h| h.artist.clone()).collect();
            let favorite_artists: Vec<String> =
                favorites.iter().map(|f| f.artist.clone()).collect();
            let top_artists = innertube::rank_top_artists(&recent_artists, &favorite_artists, 3);
            let history_ids: Vec<String> =
                history.iter().map(|h| h.track_id.clone()).collect();
            let radio_seed = innertube::most_common_track_id(&history_ids);
            let avoid_ids: Vec<String> = history
                .iter()
                .take(15)
                .map(|h| h.track_id.clone())
                .collect();
            let hour = params
                .get("hour")
                .and_then(|v| v.parse::<u32>().ok())
                .unwrap_or(20);
            // Offset zona waktu perangkat (menit di timur UTC) supaya lagu
            // kebiasaan "jam ini" dihitung dengan jam lokal pengguna.
            let tz = params
                .get("tz")
                .and_then(|v| v.parse::<i64>().ok())
                .unwrap_or(0);
            let timed: Vec<(String, i64)> = history
                .iter()
                .map(|h| (h.track_id.clone(), h.played_at))
                .collect();
            let mood_seed = innertube::time_of_day_track(&timed, tz, hour);
            // Lagu nyata yang biasa diputar pada rentang jam ini.
            let bucket = innertube::hour_bucket(hour);
            let mut time_seen: std::collections::HashSet<String> =
                std::collections::HashSet::new();
            let time_tracks: Vec<innertube::TrackItem> = history
                .iter()
                .filter(|h| {
                    innertube::hour_bucket(innertube::local_hour_of(h.played_at, tz)) == bucket
                })
                .filter(|h| !avoid_ids.contains(&h.track_id))
                .filter(|h| time_seen.insert(h.track_id.clone()))
                .take(12)
                .map(|h| innertube::TrackItem {
                    id: h.track_id.clone(),
                    title: h.title.clone(),
                    artist: h.artist.clone(),
                    duration: h.duration.clone(),
                    thumbnail: h.thumbnail.clone(),
                })
                .collect();
            let limit = params
                .get("limit")
                .and_then(|v| v.parse::<usize>().ok())
                .unwrap_or(24);
            let rotate = params
                .get("r")
                .and_then(|v| v.parse::<usize>().ok())
                .unwrap_or(0);
            let mix = innertube::build_surprise_mix(
                &state.client,
                innertube::SurpriseInput {
                    hour,
                    limit,
                    top_artists,
                    avoid_ids,
                    radio_seed,
                    mood_seed,
                    rotate,
                    time_tracks,
                },
            )
            .await;
            send_json(
                socket,
                200,
                &serde_json::json!({
                    "title": mix.title,
                    "mood": mix.mood,
                    "artists": mix.artists,
                    "tracks": mix.tracks
                }),
            )
            .await;
        }

        "/api/artist-thumbnail" => {
            let name = params.get("name").cloned().unwrap_or_default();
            if name.is_empty() || name.contains("RushTune") {
                send_json(
                    socket,
                    200,
                    &serde_json::json!({ "thumbnail": "/icon-512.png" }),
                )
                .await;
            } else {
                match get_artist_profile(&state.client, &name).await {
                    Ok(profile) if !profile.thumbnail.is_empty() => {
                        send_json(
                            socket,
                            200,
                            &serde_json::json!({ "thumbnail": profile.thumbnail }),
                        )
                        .await;
                    }
                    _ => {
                        send_json(
                            socket,
                            200,
                            &serde_json::json!({ "thumbnail": "/icon-512.png" }),
                        )
                        .await;
                    }
                }
            }
        }

        "/api/proxy-image" => {
            let raw = params.get("url").cloned().unwrap_or_default();
            let parsed = match reqwest::Url::parse(&raw) {
                Ok(p) => p,
                Err(_) => {
                    send_response(socket, 400, "text/plain", b"Invalid url").await;
                    return;
                }
            };
            let scheme_ok = matches!(parsed.scheme(), "http" | "https");
            let host_ok = parsed
                .host_str()
                .map(|h| {
                    let h = h.to_ascii_lowercase();
                    matches!(
                        h.as_str(),
                        "i.ytimg.com"
                            | "yt3.ggpht.com"
                            | "lh3.googleusercontent.com"
                            | "i.scdn.co"
                            | "mosaic.scdn.co"
                    ) || h.ends_with(".ytimg.com")
                        || h.ends_with(".ggpht.com")
                        || h.ends_with(".googleusercontent.com")
                        || h.ends_with(".scdn.co")
                })
                .unwrap_or(false);
            if !scheme_ok || !host_ok {
                send_response(socket, 403, "text/plain", b"Image host not allowed").await;
                return;
            }
            match state
                .client
                .get(parsed)
                .timeout(std::time::Duration::from_secs(12))
                .send()
                .await
            {
                Ok(resp) if resp.status().is_success() => {
                    let content_type = resp
                        .headers()
                        .get("content-type")
                        .and_then(|v| v.to_str().ok())
                        .unwrap_or("image/jpeg")
                        .to_string();
                    if !content_type.starts_with("image/") {
                        send_response(socket, 415, "text/plain", b"Not an image").await;
                        return;
                    }
                    match resp.bytes().await {
                        Ok(bytes) if bytes.len() <= 6 * 1024 * 1024 => {
                            send_response(socket, 200, &content_type, &bytes).await;
                        }
                        _ => send_response(socket, 413, "text/plain", b"Image too large").await,
                    }
                }
                _ => send_response(socket, 502, "text/plain", b"Upstream image failed").await,
            }
        }

        "/api/ai/chat" => {
            let prompt = params
                .get("prompt")
                .or_else(|| params.get("message"))
                .cloned()
                .unwrap_or_default();
            if prompt.trim().is_empty() {
                send_json(socket, 400, &serde_json::json!({ "ok": false, "error": "prompt wajib diisi" })).await;
                return;
            }
            let prompt: String = prompt.chars().take(4000).collect();
            let title = params.get("title").cloned().unwrap_or_default();
            let artist = params.get("artist").cloned().unwrap_or_default();
            let lyrics = params.get("lyrics").cloned().unwrap_or_default();
            let chords = params.get("chords").cloned().unwrap_or_default();
            let model = params
                .get("model")
                .cloned()
                .unwrap_or_else(|| "auto".into());

            let reply = ai::handle_music_ai_chat(
                &state.client,
                &model,
                &prompt,
                &title,
                &artist,
                &lyrics,
                &chords,
            )
            .await;
            send_json(
                socket,
                200,
                &serde_json::json!({
                    "success": true,
                    "reply": reply.text,
                    "answer": reply.text,
                    "live": reply.live,
                    "model_used": reply.model_used,
                    "provider_used": reply.provider_used,
                    "attempts": reply.attempts,
                    "title": title,
                    "artist": artist
                }),
            )
            .await;
        }

        "/api/ai/models" => {
            let models = ai_providers::snapshot_models();
            let health = ai_providers::latest_health();
            let items: Vec<serde_json::Value> = models
                .iter()
                .map(|m| {
                    let h = health.iter().find(|(id, ..)| *id == m.id);
                    serde_json::json!({
                        "id": m.id,
                        "label": m.label,
                        "provider": m.provider,
                        "provider_label": m.provider_label,
                        "needs_key": ai_providers::provider_needs_key(&m.provider),
                        "priority": m.priority,
                        "healthy": h.map(|(_, ok, ..)| *ok).unwrap_or(m.healthy),
                        "latency_ms": h.map(|(_, _, ms, ..)| *ms).unwrap_or(0),
                        "last_error": h.map(|(_, _, _, note, ..)| note.clone()).unwrap_or_default(),
                        "checked_ago_secs": h.map(|(_, _, _, _, at)| at.elapsed().as_secs()).unwrap_or(0)
                    })
                })
                .collect();
            send_json(
                socket,
                200,
                &serde_json::json!({
                    "mode": "auto_failover",
                    "checked_at": std::time::SystemTime::now()
                        .duration_since(std::time::UNIX_EPOCH)
                        .map(|d| d.as_secs())
                        .unwrap_or(0),
                    "models": items
                }),
            )
            .await;
        }

        "/api/ai/providers" => {
            let force = params
                .get("force")
                .map(|v| v == "1" || v == "true")
                .unwrap_or(false);
            let providers = ai_providers::probe_all_cached(&state.client, force).await;
            send_json(
                socket,
                200,
                &serde_json::json!({
                    "mode": "auto_failover",
                    "providers": providers
                }),
            )
            .await;
        }

        "/api/chords" => {
            let title = params.get("title").cloned().unwrap_or_default();
            let artist = params.get("artist").cloned().unwrap_or_default();
            let key = params.get("key").cloned().unwrap_or_else(|| "C".into());

            let chords_data = chords::get_song_chords(&title, &artist, &key);
            send_json(socket, 200, &chords_data).await;
        }

        "/api/stems/models" => {
            let models_dir = state.downloader.downloads_dir.join("stems_models");
            let defs = [
                (
                    "htdemucs-6s-f16",
                    "htdemucs_6s-27M-v1.0-F16.gguf",
                    "HTDemucs 6-Stem F16 (stems.cpp GGUF)",
                    74.3_f64,
                    6,
                    "6stem_f16",
                    "https://github.com/Ruselmi/rushtune/releases/download/v0.4/htdemucs_6s-27M-v1.0-F16.gguf",
                    "Default 6-Stem GGUF F16 (74.3 MB via GitHub Releases v0.4)",
                ),
                (
                    "htdemucs-6s-q8km",
                    "htdemucs_6s-27M-v1.0-Q8_K_M.gguf",
                    "HTDemucs 6-Stem Q8_K_M (INT8 GGUF)",
                    42.0_f64,
                    6,
                    "6stem_q8km",
                    "https://github.com/Ruselmi/rushtune/releases/download/v0.4/htdemucs_6s-27M-v1.0-Q8_K_M.gguf",
                    "Kualitas tinggi INT8 (~42 MB GGUF Q8_K_M via GitHub Releases)",
                ),
                (
                    "htdemucs-6s-q4km",
                    "htdemucs_6s-27M-v1.0-Q4_K_M.gguf",
                    "HTDemucs 6-Stem Q4_K_M (INT4 GGUF)",
                    24.0_f64,
                    6,
                    "6stem_q4km",
                    "https://github.com/Ruselmi/rushtune/releases/download/v0.4/htdemucs_6s-27M-v1.0-Q4_K_M.gguf",
                    "Mode hemat kuota INT4 (~24 MB GGUF Q4_K_M via GitHub Releases)",
                ),
                (
                    "htdemucs-4s-f16",
                    "htdemucs-42M-v1.0-F16.gguf",
                    "HTDemucs 4-Stem F16 (stems.cpp GGUF)",
                    105.0_f64,
                    4,
                    "4stem_f16",
                    "https://huggingface.co/thepatch/htdemucs-GGUF/resolve/main/htdemucs-42M-v1.0-F16.gguf",
                    "4-Stem GGUF siap unduh langsung dari HuggingFace (Vokal, Bass, Drum, Lain)",
                ),
            ];
            let list: Vec<serde_json::Value> = defs
                .iter()
                .map(|(id, file, name, mb, stems, role, url, note)| {
                    let path = models_dir.join(file);
                    let disk_mb = path
                        .metadata()
                        .map(|m| (m.len() as f64) / (1024.0 * 1024.0))
                        .unwrap_or(0.0);
                    serde_json::json!({
                        "id": id,
                        "file": file,
                        "name": name,
                        "size_mb": mb,
                        "disk_mb": (disk_mb * 10.0).round() / 10.0,
                        "stems": stems,
                        "role": role,
                        "url": url,
                        "note": note,
                        "installed": path.exists(),
                        "path": path.to_string_lossy()
                    })
                })
                .collect();
            send_json(
                socket,
                200,
                &serde_json::json!({
                    "engine": "stems.cpp",
                    "models_dir": models_dir.to_string_lossy(),
                    "idle_ram_mb": 0,
                    "models": list
                }),
            )
            .await;
        }

        "/api/stems/download" => {
            let model_id = params.get("model").cloned().unwrap_or_default();
            let target = match model_id.as_str() {
                "htdemucs-6s-f16" => Some((
                    "htdemucs_6s-27M-v1.0-F16.gguf",
                    "https://huggingface.co/thepatch/htdemucs-GGUF/resolve/main/htdemucs_6s-27M-v1.0-F16.gguf",
                )),
                "htdemucs-6s-q8km" => Some((
                    "htdemucs_6s-27M-v1.0-Q8_K_M.gguf",
                    "https://github.com/Ruselmi/rushtune/releases/download/v0.4/htdemucs_6s-27M-v1.0-Q8_K_M.gguf",
                )),
                "htdemucs-6s-q4km" => Some((
                    "htdemucs_6s-27M-v1.0-Q4_K_M.gguf",
                    "https://github.com/Ruselmi/rushtune/releases/download/v0.4/htdemucs_6s-27M-v1.0-Q4_K_M.gguf",
                )),
                "htdemucs-4s-f16" => Some((
                    "htdemucs-42M-v1.0-F16.gguf",
                    "https://huggingface.co/thepatch/htdemucs-GGUF/resolve/main/htdemucs-42M-v1.0-F16.gguf",
                )),
                _ => None,
            };
            let Some((filename, url)) = target else {
                send_json(
                    socket,
                    400,
                    &serde_json::json!({ "ok": false, "error": "Model tidak dikenal" }),
                )
                .await;
                return;
            };
            let models_dir = state.downloader.downloads_dir.join("stems_models");
            if let Err(e) = tokio::fs::create_dir_all(&models_dir).await {
                send_json(
                    socket,
                    500,
                    &serde_json::json!({ "ok": false, "error": e.to_string() }),
                )
                .await;
                return;
            }
            let final_path = models_dir.join(filename);
            let part_path = models_dir.join(format!("{}.part", filename));
            let client = reqwest::Client::builder()
                .timeout(std::time::Duration::from_secs(300))
                .build()
                .unwrap_or_default();
            match client.get(url).send().await {
                Ok(resp) if resp.status().is_success() => match resp.bytes().await {
                    Ok(bytes) => {
                        if let Err(e) = tokio::fs::write(&part_path, &bytes).await {
                            send_json(
                                socket,
                                500,
                                &serde_json::json!({ "ok": false, "error": e.to_string() }),
                            )
                            .await;
                            return;
                        }
                        if let Err(e) = tokio::fs::rename(&part_path, &final_path).await {
                            let _ = tokio::fs::remove_file(&part_path).await;
                            send_json(
                                socket,
                                500,
                                &serde_json::json!({ "ok": false, "error": e.to_string() }),
                            )
                            .await;
                            return;
                        }
                        let size_mb = ((bytes.len() as f64) / (1024.0 * 1024.0) * 10.0).round() / 10.0;
                        send_json(
                            socket,
                            200,
                            &serde_json::json!({
                                "ok": true,
                                "model": model_id,
                                "file": filename,
                                "size_mb": size_mb,
                                "path": final_path.to_string_lossy()
                            }),
                        )
                        .await;
                    }
                    Err(e) => {
                        send_json(
                            socket,
                            502,
                            &serde_json::json!({ "ok": false, "error": e.to_string() }),
                        )
                        .await;
                    }
                },
                Ok(resp) => {
                    send_json(
                        socket,
                        502,
                        &serde_json::json!({ "ok": false, "error": format!("HTTP {}", resp.status()) }),
                    )
                    .await;
                }
                Err(e) => {
                    send_json(
                        socket,
                        502,
                        &serde_json::json!({ "ok": false, "error": e.to_string() }),
                    )
                    .await;
                }
            }
        }

        "/api/stems/delete" => {
            let model_id = params.get("model").cloned().unwrap_or_default();
            let filename = match model_id.as_str() {
                "htdemucs-6s-f16" => Some("htdemucs_6s-27M-v1.0-F16.gguf"),
                "htdemucs-6s-q8km" => Some("htdemucs_6s-27M-v1.0-Q8_K_M.gguf"),
                "htdemucs-6s-q4km" => Some("htdemucs_6s-27M-v1.0-Q4_K_M.gguf"),
                "htdemucs-4s-f16" => Some("htdemucs-42M-v1.0-F16.gguf"),
                _ => None,
            };
            if let Some(f) = filename {
                let path = state.downloader.downloads_dir.join("stems_models").join(f);
                let existed = path.exists();
                if existed {
                    let _ = tokio::fs::remove_file(&path).await;
                }
                send_json(
                    socket,
                    200,
                    &serde_json::json!({ "ok": true, "model": model_id, "deleted": existed }),
                )
                .await;
            } else {
                send_json(
                    socket,
                    400,
                    &serde_json::json!({ "ok": false, "error": "Model tidak dikenal" }),
                )
                .await;
            }
        }

        "/api/stems/status" => {
            let id = params.get("id").cloned().unwrap_or_default();
            if id.trim().is_empty() {
                send_json(socket, 400, &serde_json::json!({ "error": "id required" })).await;
                return;
            }

            let _req_model = params
                .get("model")
                .cloned()
                .unwrap_or_else(|| "htdemucs-6s-f16".to_string());
            let safe_id = id.replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "_");
            let stem_dir = state.downloader.downloads_dir.join("stems").join(&safe_id);

            let stems = ["vocals", "drums", "bass", "guitar", "piano", "other"];
            let mut ready_stems = serde_json::Map::new();
            let mut all_ready = true;

            for s in &stems {
                let wav_file = stem_dir.join(format!("{}.wav", s));
                let mp3_file = stem_dir.join(format!("{}.mp3", s));
                if wav_file.exists() {
                    ready_stems.insert(
                        s.to_string(),
                        serde_json::Value::String(format!(
                            "/downloads/stems/{}/{}.wav",
                            safe_id, s
                        )),
                    );
                } else if mp3_file.exists() {
                    ready_stems.insert(
                        s.to_string(),
                        serde_json::Value::String(format!(
                            "/downloads/stems/{}/{}.mp3",
                            safe_id, s
                        )),
                    );
                } else {
                    all_ready = false;
                }
            }

            if all_ready && !stems.is_empty() {
                send_json(
                    socket,
                    200,
                    &serde_json::json!({
                        "status": "ready",
                        "track_id": id,
                        "model": "htdemucs_6s",
                        "stems": ready_stems
                    }),
                )
                .await;
            } else if stem_dir.exists() {
                send_json(
                    socket,
                    200,
                    &serde_json::json!({
                        "status": "processing",
                        "track_id": id,
                        "model": "htdemucs_6s"
                    }),
                )
                .await;
            } else {
                send_json(
                    socket,
                    200,
                    &serde_json::json!({
                        "status": "not_started",
                        "track_id": id
                    }),
                )
                .await;
            }
        }

        "/api/stems/separate" => {
            let id = params.get("id").cloned().unwrap_or_default();
            if id.trim().is_empty() {
                send_json(socket, 400, &serde_json::json!({ "error": "id required" })).await;
                return;
            }

            let title = params.get("title").cloned().unwrap_or_default();
            let artist = params.get("artist").cloned().unwrap_or_default();
            let safe_id = id.replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "_");
            let stem_dir = state.downloader.downloads_dir.join("stems").join(&safe_id);

            let _ = fs::create_dir_all(&stem_dir);

            // Find or get audio source file in downloads
            let mut audio_file = None;
            let candidates = [
                state
                    .downloader
                    .downloads_dir
                    .join(format!("{}.mp3", safe_id)),
                state
                    .downloader
                    .downloads_dir
                    .join(format!("{}.m4a", safe_id)),
                state
                    .downloader
                    .downloads_dir
                    .join(format!("{}.opus", safe_id)),
                state
                    .downloader
                    .downloads_dir
                    .join(format!("{} - {}.mp3", artist, title)),
                state
                    .downloader
                    .downloads_dir
                    .join(format!("{} - {}.opus", artist, title)),
            ];
            for cand in &candidates {
                if cand.exists() && cand.is_file() {
                    audio_file = Some(cand.clone());
                    break;
                }
            }

            if audio_file.is_none() {
                if let Ok(entries) = fs::read_dir(&state.downloader.downloads_dir) {
                    for entry in entries.flatten() {
                        let path = entry.path();
                        if path.is_file() {
                            let name = path
                                .file_name()
                                .and_then(|n| n.to_str())
                                .unwrap_or_default();
                            if name.contains(&safe_id)
                                || (name.contains(&title) && !name.ends_with(".json"))
                            {
                                audio_file = Some(path);
                                break;
                            }
                        }
                    }
                }
            }

            let script_path = PathBuf::from("scripts/stem_separator.py");

            if let Some(src_audio) = audio_file {
                let out_dir_clone = stem_dir.clone();
                tokio::task::spawn_blocking(move || {
                    let _ = std::process::Command::new("python")
                        .arg(&script_path)
                        .arg("--input")
                        .arg(&src_audio)
                        .arg("--output")
                        .arg(&out_dir_clone)
                        .status();
                });

                send_json(
                    socket,
                    202,
                    &serde_json::json!({
                        "status": "processing",
                        "track_id": id,
                        "message": "Pemisahan 6-Stem AI HTDemucs sedang berjalan"
                    }),
                )
                .await;
            } else {
                send_json(socket, 200, &serde_json::json!({
                    "status": "ready_dsp",
                    "track_id": id,
                    "message": "Audio stream online: Menggunakan DSP Multi-band Separator Realtime"
                })).await;
            }
        }

        // --- AKUN GOOGLE / SPOTIFY (profil disimpan di database utama, bukan cache) ---
        "/api/account" => {
            // Sabotase pada sistem kunci diproses lebih dulu (memutus sesi akun
            // di database). Saat kunci aplikasi aktif, profil tidak diberikan dan
            // perubahan akun ditolak sampai PIN dibuka.
            let tampered = match security::account_access(&state.db, &headers) {
                Ok(t) => t,
                Err(rej) => {
                    if method == "GET" {
                        send_json(
                            socket,
                            200,
                            &serde_json::json!({
                                "ok": true,
                                "locked": true,
                                "tampered": false,
                                "google": null,
                                "spotify": null,
                                "display_name": ""
                            }),
                        )
                        .await;
                    } else {
                        send_json(socket, 403, &rej).await;
                    }
                    return;
                }
            };
            let read_json = |key: &str| -> serde_json::Value {
                state
                    .db
                    .get_setting(key)
                    .ok()
                    .flatten()
                    .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
                    .unwrap_or(serde_json::Value::Null)
            };
            if method == "DELETE" {
                let provider = params.get("provider").map(|s| s.as_str()).unwrap_or("all");
                let keys: Vec<&str> = match provider {
                    "google" => vec!["account:google"],
                    "spotify" => vec!["account:spotify"],
                    _ => vec!["account:google", "account:spotify", "account:display_name"],
                };
                let mut cleared = Vec::new();
                for k in keys {
                    if state.db.delete_setting(k).is_ok() {
                        cleared.push(k);
                    }
                }
                send_json(
                    socket,
                    200,
                    &serde_json::json!({ "ok": true, "provider": provider, "cleared": cleared }),
                )
                .await;
            } else {
                let display_name = state
                    .db
                    .get_setting("account:display_name")
                    .ok()
                    .flatten()
                    .unwrap_or_default();
                let mut google = read_json("account:google");
                // Bersihkan sesi Google yang tersimpan tetapi jelas bukan cookie
                // sesi (mis. teks sembarang dari clipboard) dan profilnya tidak
                // pernah terbaca: jangan tampilkan sebagai "Terhubung".
                if let Some(g) = google.as_object() {
                    let ck = g.get("cookie").and_then(|v| v.as_str()).unwrap_or("");
                    let resolved = g
                        .get("profile_resolved")
                        .and_then(|v| v.as_bool())
                        .unwrap_or(false);
                    if !resolved && !innertube::looks_like_yt_session(ck) {
                        let _ = state.db.delete_setting("account:google");
                        google = serde_json::Value::Null;
                    }
                }
                // Cookie/token tidak pernah keluar dari engine; UI hanya menerima
                // `has_cookie`/`has_token` sebagai penanda sesi tersedia.
                send_json(
                    socket,
                    200,
                    &serde_json::json!({
                        "ok": true,
                        "tampered": tampered,
                        "google": security::redact_account_entry(&google),
                        "spotify": security::redact_account_entry(&read_json("account:spotify")),
                        "display_name": display_name
                    }),
                )
                .await;
            }
        }
        "/api/account/google/history" => {
            if let Err(rej) = security::account_access(&state.db, &headers) {
                send_json(socket, 403, &rej).await;
                return;
            }
            let video_id = params
                .get("video_id")
                .map(|s| s.trim().to_string())
                .unwrap_or_default();
            let watch_time = params
                .get("watch_time")
                .and_then(|s| s.parse::<u64>().ok())
                .unwrap_or(0);
            if video_id.len() != 11 {
                send_json(
                    socket,
                    400,
                    &serde_json::json!({ "ok": false, "error": "invalid_video_id" }),
                )
                .await;
                return;
            }
            let cookie = state
                .db
                .get_setting("account:google")
                .ok()
                .flatten()
                .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
                .and_then(|v| v.get("cookie").and_then(|c| c.as_str()).map(|c| c.to_string()))
                .unwrap_or_default();
            if cookie.is_empty() {
                send_json(
                    socket,
                    400,
                    &serde_json::json!({ "ok": false, "error": "not_logged_in" }),
                )
                .await;
                return;
            }
            let ok = innertube::report_ytmusic_history(&state.client, &cookie, &video_id, watch_time).await;
            send_json(socket, if ok { 200 } else { 502 }, &serde_json::json!({ "ok": ok })).await;
        }
        "/api/account/google" => {
            if let Err(rej) = security::account_access(&state.db, &headers) {
                send_json(socket, 403, &rej).await;
                return;
            }
            if method == "DELETE" {
                let _ = state.db.delete_setting("account:google");
                send_json(socket, 200, &serde_json::json!({ "ok": true })).await;
            } else {
                let now_ms = || -> i64 {
                    std::time::SystemTime::now()
                        .duration_since(std::time::UNIX_EPOCH)
                        .map(|d| d.as_millis() as i64)
                        .unwrap_or(0)
                };
                let mut entry = state
                    .db
                    .get_setting("account:google")
                    .ok()
                    .flatten()
                    .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
                    .unwrap_or_else(|| serde_json::json!({}));
                if !entry.is_object() {
                    entry = serde_json::json!({});
                }
                let new_cookie = params
                    .get("cookie")
                    .map(|s| s.trim().to_string())
                    .unwrap_or_default();
                if !new_cookie.is_empty() && !innertube::looks_like_yt_session(&new_cookie) {
                    // Teks sembarang (mis. frasa kata sandi dari clipboard) bukan
                    // cookie sesi: tolak sebelum menyentuh database.
                    send_json(
                        socket,
                        400,
                        &serde_json::json!({
                            "ok": false,
                            "error": "invalid_cookie",
                            "message": "Data yang dikirim bukan cookie sesi YouTube Music lengkap (SAPISID/SID tidak ditemukan). Login ulang lewat tombol Login Google / YT Music."
                        }),
                    )
                    .await;
                    return;
                }
                if !new_cookie.is_empty() {
                    entry["cookie"] = serde_json::Value::String(new_cookie.clone());
                    // Cookie baru = akun bisa berbeda; profil akan diambil ulang.
                    entry["profile_resolved"] = serde_json::Value::Bool(false);
                }
                let cookie = entry
                    .get("cookie")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();

                // Isian manual dari klien (bila ada) ditampilkan lebih dulu.
                let manual_name = params.get("name").map(|s| s.trim().to_string()).unwrap_or_default();
                let manual_email = params.get("email").map(|s| s.trim().to_string()).unwrap_or_default();
                let manual_avatar = params.get("avatar").map(|s| s.trim().to_string()).unwrap_or_default();
                let manual_handle = params.get("handle").map(|s| s.trim().to_string()).unwrap_or_default();
                let manual_channel = params
                    .get("channel_id")
                    .map(|s| s.trim().to_string())
                    .unwrap_or_default();

                let want_refresh = params
                    .get("refresh")
                    .map(|s| s == "1" || s == "true")
                    .unwrap_or(false)
                    || method == "POST";
                let have_profile = entry
                    .get("profile_resolved")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                let mut resolved = false;
                if !cookie.is_empty() && (want_refresh || !have_profile) {
                    if let Some(p) = innertube::fetch_ytmusic_account(&state.client, &cookie).await {
                        if !p.name.is_empty() {
                            entry["name"] = serde_json::Value::String(p.name);
                        }
                        if !p.email.is_empty() {
                            entry["email"] = serde_json::Value::String(p.email);
                        }
                        if !p.avatar.is_empty() {
                            entry["avatar"] = serde_json::Value::String(p.avatar);
                        }
                        if !p.handle.is_empty() {
                            entry["handle"] = serde_json::Value::String(p.handle);
                        }
                        if !p.channel_id.is_empty() {
                            entry["channel_id"] = serde_json::Value::String(p.channel_id);
                        }
                        entry["profile_resolved"] = serde_json::Value::Bool(true);
                        entry["profile_updated_at"] = serde_json::json!(now_ms());
                        resolved = true;
                    }
                }
                if !manual_name.is_empty() {
                    entry["name"] = serde_json::Value::String(manual_name);
                }
                if !manual_email.is_empty() {
                    entry["email"] = serde_json::Value::String(manual_email);
                }
                if !manual_avatar.is_empty() {
                    entry["avatar"] = serde_json::Value::String(manual_avatar);
                }
                if !manual_handle.is_empty() {
                    entry["handle"] = serde_json::Value::String(manual_handle);
                }
                if !manual_channel.is_empty() {
                    entry["channel_id"] = serde_json::Value::String(manual_channel);
                }

                if !new_cookie.is_empty() && !resolved {
                    // Cookie baru wajib terbukti diterima YouTube Music (profil
                    // berhasil dibaca). Sesi palsu/kedaluwarsa tidak disimpan.
                    send_json(
                        socket,
                        400,
                        &serde_json::json!({
                            "ok": false,
                            "error": "session_rejected",
                            "message": "YouTube Music menolak sesi tersebut (profil tidak bisa dibaca). Selesaikan login di jendela login lalu coba lagi."
                        }),
                    )
                    .await;
                    return;
                }

                if cookie.is_empty()
                    && entry.get("name").and_then(|v| v.as_str()).unwrap_or("").is_empty()
                {
                    send_json(
                        socket,
                        400,
                        &serde_json::json!({ "ok": false, "error": "cookie wajib diisi" }),
                    )
                    .await;
                    return;
                }
                entry["connected"] = serde_json::Value::Bool(true);
                if entry.get("connected_at").and_then(|v| v.as_i64()).unwrap_or(0) == 0 {
                    entry["connected_at"] = serde_json::json!(now_ms());
                }
                let serialized = serde_json::to_string(&entry).unwrap_or_else(|_| "{}".to_string());
                match state.db.set_setting("account:google", &serialized) {
                    Ok(()) => {
                        send_json(
                            socket,
                            200,
                            &serde_json::json!({ "ok": true, "profile_resolved": resolved, "google": security::redact_account_entry(&entry) }),
                        )
                        .await
                    }
                    Err(e) => {
                        send_json(
                            socket,
                            500,
                            &serde_json::json!({ "ok": false, "error": e.to_string() }),
                        )
                        .await
                    }
                }
            }
        }
        "/api/account/spotify" => {
            if let Err(rej) = security::account_access(&state.db, &headers) {
                send_json(socket, 403, &rej).await;
                return;
            }
            if method == "DELETE" {
                let _ = state.db.delete_setting("account:spotify");
                send_json(socket, 200, &serde_json::json!({ "ok": true })).await;
            } else if method == "GET" {
                // Status saja: GET tidak boleh menandai terhubung / menulis DB.
                let entry = state
                    .db
                    .get_setting("account:spotify")
                    .ok()
                    .flatten()
                    .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
                    .filter(|v| v.is_object())
                    .unwrap_or_else(|| serde_json::json!({ "connected": false }));
                send_json(
                    socket,
                    200,
                    &serde_json::json!({ "ok": true, "spotify": security::redact_account_entry(&entry) }),
                )
                .await;
            } else if method != "POST" {
                send_json(socket, 405, &serde_json::json!({ "ok": false, "error": "Gunakan GET, POST, atau DELETE" })).await;
            } else {
                let mut entry = state
                    .db
                    .get_setting("account:spotify")
                    .ok()
                    .flatten()
                    .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
                    .unwrap_or_else(|| serde_json::json!({}));
                if !entry.is_object() {
                    entry = serde_json::json!({});
                }
                for (param, key) in [("name", "name"), ("avatar", "avatar"), ("user_id", "user_id")] {
                    if let Some(v) = params.get(param) {
                        let v = v.trim();
                        if !v.is_empty() {
                            entry[key] = serde_json::Value::String(v.to_string());
                        }
                    }
                }
                let token = params.get("token").map(|v| v.trim().to_string()).unwrap_or_default();
                let has_profile = ["name", "user_id"].iter().any(|k| {
                    entry.get(*k).and_then(|v| v.as_str()).map(|v| !v.trim().is_empty()).unwrap_or(false)
                });
                if token.is_empty() && !has_profile {
                    send_json(socket, 400, &serde_json::json!({ "ok": false, "error": "token atau profil Spotify wajib diisi" })).await;
                    return;
                }
                if !token.is_empty() {
                    // Token mentah tidak disimpan; cukup hash sebagai bukti sesi.
                    entry["token_hash"] = serde_json::Value::String(security::sha256_hex(&token));
                }
                entry["connected"] = serde_json::Value::Bool(true);
                entry["updated_at"] = serde_json::json!(std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_millis() as i64)
                    .unwrap_or(0));
                let serialized = serde_json::to_string(&entry).unwrap_or_else(|_| "{}".to_string());
                match state.db.set_setting("account:spotify", &serialized) {
                    Ok(()) => {
                        send_json(
                            socket,
                            200,
                            &serde_json::json!({ "ok": true, "spotify": security::redact_account_entry(&entry) }),
                        )
                        .await
                    }
                    Err(e) => {
                        send_json(
                            socket,
                            500,
                            &serde_json::json!({ "ok": false, "error": e.to_string() }),
                        )
                        .await
                    }
                }
            }
        }
        "/api/account/playlists" => {
            if let Err(rej) = security::account_access(&state.db, &headers) {
                send_json(socket, 403, &rej).await;
                return;
            }
            // Impor pustaka akun YouTube Music ke database utama: playlist,
            // Lagu yang Disukai, Lagu di Pustaka, dan album pustaka.
            let cookie = state
                .db
                .get_setting("account:google")
                .ok()
                .flatten()
                .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
                .and_then(|v| v.get("cookie").and_then(|c| c.as_str()).map(|s| s.to_string()))
                .unwrap_or_default();
            if cookie.trim().is_empty() {
                send_json(socket, 200, &serde_json::json!({ "ok": false, "error": "not_connected", "imported": [] })).await;
            } else {
                let mut result = innertube::import_ytmusic_library(&state.client, &state.db, &cookie).await;
                if let Some(obj) = result.as_object_mut() {
                    obj.insert("ok".to_string(), serde_json::Value::Bool(innertube::looks_like_yt_session(&cookie)));
                }
                send_json(socket, 200, &result).await;
            }
        }
        "/api/account/profile" => {
            if let Err(rej) = security::account_access(&state.db, &headers) {
                send_json(socket, 403, &rej).await;
                return;
            }
            if method == "DELETE" {
                let _ = state.db.delete_setting("account:display_name");
                send_json(socket, 200, &serde_json::json!({ "ok": true })).await;
            } else {
                let name = params
                    .get("display_name")
                    .or_else(|| params.get("name"))
                    .map(|s| s.trim().to_string())
                    .unwrap_or_default();
                match state.db.set_setting("account:display_name", &name) {
                    Ok(()) => {
                        send_json(
                            socket,
                            200,
                            &serde_json::json!({ "ok": true, "display_name": name }),
                        )
                        .await
                    }
                    Err(e) => {
                        send_json(
                            socket,
                            500,
                            &serde_json::json!({ "ok": false, "error": e.to_string() }),
                        )
                        .await
                    }
                }
            }
        }

        // --- SMART PLAYLIST, SINKRON LIRIK & DIAGNOSTICS ---
        "/api/ai/smart-playlist" => {
            if method != "POST" {
                send_json(
                    socket,
                    405,
                    &serde_json::json!({ "ok": false, "error": "Gunakan POST" }),
                )
                .await;
                return;
            }
            let body_val: serde_json::Value =
                serde_json::from_str(body_str.trim()).unwrap_or(serde_json::Value::Null);
            let category = body_val
                .get("category")
                .and_then(|v| v.as_str())
                .map(|s| s.trim().to_string())
                .or_else(|| params.get("category").cloned())
                .unwrap_or_default();
            let category = if smart::is_supported(&category) {
                category
            } else {
                // UI baru (Aster DJ/mood) mengirim prompt/mood bebas, bukan kategori.
                let hint = format!(
                    "{} {}",
                    body_val.get("mood").and_then(|v| v.as_str()).unwrap_or(""),
                    body_val.get("prompt").and_then(|v| v.as_str()).unwrap_or("")
                )
                .to_lowercase();
                let mapped = if hint.contains("lari") || hint.contains("workout") || hint.contains("olahraga") || hint.contains("semangat") {
                    "mood-workout"
                } else if hint.contains("fokus") || hint.contains("kerja") || hint.contains("belajar") {
                    "mood-focus"
                } else if hint.contains("malam") || hint.contains("tidur") || hint.contains("night") {
                    "time-night"
                } else if hint.contains("pagi") || hint.contains("morning") {
                    "time-morning"
                } else if hint.contains("galau") || hint.contains("santai") || hint.contains("chill") || hint.contains("tenang") {
                    "mood-chill"
                } else if hint.contains("lama") || hint.contains("nostalgia") || hint.contains("throwback") {
                    "throwback"
                } else if !hint.trim().is_empty() {
                    "discover-weekly"
                } else {
                    ""
                };
                mapped.to_string()
            };
            if !smart::is_supported(&category) {
                send_json(
                    socket,
                    400,
                    &serde_json::json!({ "ok": false, "error": "Kategori smart playlist tidak dikenal" }),
                )
                .await;
                return;
            }
            let limit = body_val
                .get("limit")
                .and_then(|v| v.as_u64())
                .map(|n| n as usize)
                .or_else(|| params.get("limit").and_then(|s| s.parse::<usize>().ok()))
                .unwrap_or(30)
                .clamp(1, 50);
            let tracks = smart::generate(&state.client, &state.db, &category, limit).await;
            send_json(
                socket,
                200,
                &serde_json::json!({
                    "ok": true,
                    "category": category,
                    "count": tracks.len(),
                    "tracks": tracks,
                }),
            )
            .await;
        }
        "/api/lyrics/sync-cloud" => {
            let (code, val) = extras::sync_cloud(&state.db, method, &params, &body_str);
            send_json(socket, code, &val).await;
        }
        "/api/diagnostics" => {
            if method != "GET" {
                send_json(
                    socket,
                    405,
                    &serde_json::json!({ "ok": false, "error": "Gunakan GET" }),
                )
                .await;
                return;
            }
            let (code, val) = extras::diagnostics(&state.db);
            send_json(socket, code, &val).await;
        }

        // --- KUNCI APLIKASI & ANTI-SABOTASE ---
        "/api/security/lock" => {
            let (code, val) = security::handle_lock_request(&state.db, method, &params);
            send_json(socket, code, &val).await;
        }

        // Static Assets & Downloads Fallback
        _ => {
            if path.starts_with("/downloads/") {
                let rel = &path["/downloads/".len()..];
                let decoded = match urlencoding::decode(rel) {
                    Ok(d) => d.into_owned(),
                    Err(_) => rel.to_string(),
                };
                let file_path = match safe_join(&state.downloader.downloads_dir, &decoded) {
                    Some(p) => p,
                    None => {
                        send_response(socket, 403, "text/plain", b"Forbidden").await;
                        return;
                    }
                };
                if file_path.exists() && file_path.is_file() {
                    let mime = get_mime_type(&file_path);
                    if let Ok(file_bytes) = fs::read(&file_path) {
                        let total_len = file_bytes.len();
                        if let Some(range) = headers.get("range") {
                            if let Some(range_spec) = range.strip_prefix("bytes=") {
                                let parts: Vec<&str> = range_spec.split('-').collect();
                                let start: usize =
                                    parts.get(0).and_then(|s| s.parse().ok()).unwrap_or(0);
                                let end: usize = parts
                                    .get(1)
                                    .and_then(|s| s.parse().ok())
                                    .unwrap_or(total_len.saturating_sub(1));
                                let end = end.min(total_len.saturating_sub(1));
                                if start <= end && start < total_len {
                                    let chunk = &file_bytes[start..=end];
                                    let header = format!(
                                        "HTTP/1.1 206 Partial Content\r\nAccess-Control-Allow-Origin: http://127.0.0.1:7180\r\nAccept-Ranges: bytes\r\nContent-Type: {}\r\nContent-Range: bytes {}-{}/{}\r\nContent-Length: {}\r\n\r\n",
                                        mime, start, end, total_len, chunk.len()
                                    );
                                    let _ = socket.write_all(header.as_bytes()).await;
                                    let _ = socket.write_all(chunk).await;
                                    return;
                                }
                            }
                        }
                        let header = format!(
                            "HTTP/1.1 200 OK\r\nAccess-Control-Allow-Origin: http://127.0.0.1:7180\r\nAccept-Ranges: bytes\r\nContent-Type: {}\r\nContent-Length: {}\r\n\r\n",
                            mime, total_len
                        );
                        let _ = socket.write_all(header.as_bytes()).await;
                        let _ = socket.write_all(&file_bytes).await;
                        return;
                    }
                }
                send_response(socket, 404, "text/plain", b"File Not Found in downloads").await;
                return;
            }

            let rel_path = if path == "/" || path.is_empty() {
                "index.html"
            } else {
                &path[1..]
            };
            let clean_rel = rel_path.strip_prefix("web-ui/").unwrap_or(rel_path);
            // Web UI boleh tidak ada di disk (dipakai fallback embedded). Path traversal
            // akan menghasilkan None sehingga otomatis jatuh ke fallback yang aman.
            if let Some(file_path) = safe_join(&state.web_dir, clean_rel) {
                if file_path.exists() && file_path.is_file() {
                    let mime = get_mime_type(&file_path);
                    if let Ok(bytes) = fs::read(&file_path) {
                        send_response(socket, 200, mime, &bytes).await;
                        return;
                    }
                }
            }

            match clean_rel {
                "index.html" => {
                    send_response(
                        socket,
                        200,
                        "text/html; charset=utf-8",
                        EMBEDDED_INDEX_HTML.as_bytes(),
                    )
                    .await
                }
                "legacy.html" => {
                    send_response(
                        socket,
                        200,
                        "text/html; charset=utf-8",
                        EMBEDDED_LEGACY_HTML.as_bytes(),
                    )
                    .await
                }
                "styles.css" => {
                    send_response(
                        socket,
                        200,
                        "text/css; charset=utf-8",
                        EMBEDDED_STYLES_CSS.as_bytes(),
                    )
                    .await
                }
                "icons.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_ICONS_JS.as_bytes(),
                    )
                    .await
                }
                "player-core.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_PLAYER_CORE_JS.as_bytes(),
                    )
                    .await
                }
                "amll-lyrics.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_AMLL_LYRICS_JS.as_bytes(),
                    )
                    .await
                }
                "fluid-background.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_FLUID_BG_JS.as_bytes(),
                    )
                    .await
                }
                "favicon.svg" => {
                    send_response(
                        socket,
                        200,
                        "image/svg+xml",
                        EMBEDDED_FAVICON_SVG.as_bytes(),
                    )
                    .await
                }
                "standalone-adapter.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_STANDALONE_ADAPTER_JS.as_bytes(),
                    )
                    .await
                }
                "local-translate.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_LOCAL_TRANSLATE_JS.as_bytes(),
                    )
                    .await
                }
                "onboarding.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_ONBOARDING_JS.as_bytes(),
                    )
                    .await
                }
                "hybrid-audio.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_HYBRID_AUDIO_JS.as_bytes(),
                    )
                    .await
                }
                "minimal.css" => {
                    send_response(
                        socket,
                        200,
                        "text/css; charset=utf-8",
                        EMBEDDED_MINIMAL_CSS.as_bytes(),
                    )
                    .await
                }
                "guess-game.js" | "lazy/guess-game.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_GUESS_GAME_JS.as_bytes(),
                    )
                    .await
                }
                "core/app.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_CORE_APP_JS.as_bytes(),
                    )
                    .await
                }
                "core/updater.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_CORE_UPDATER_JS.as_bytes(),
                    )
                    .await
                }
                "core/style-prefs.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_CORE_STYLE_PREFS_JS.as_bytes(),
                    )
                    .await
                }
                "core/dom-helpers.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_CORE_DOM_HELPERS_JS.as_bytes(),
                    )
                    .await
                }
                "core/quick-menu.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_CORE_QUICK_MENU_JS.as_bytes(),
                    )
                    .await
                }
                "core/rombak-enhancements.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_CORE_ROMBAK_JS.as_bytes(),
                    )
                    .await
                }
                "core/rewind-story.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_CORE_REWIND_STORY_JS.as_bytes(),
                    )
                    .await
                }
                "core/dj-studio.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_CORE_DJ_STUDIO_JS.as_bytes(),
                    )
                    .await
                }
                "core/dlna-cast.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_CORE_DLNA_CAST_JS.as_bytes(),
                    )
                    .await
                }
                "core/swipe-sheets.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_CORE_SWIPE_SHEETS_JS.as_bytes(),
                    )
                    .await
                }
                "core/m3e-motion.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_CORE_M3E_MOTION_JS.as_bytes(),
                    )
                    .await
                }
                "prototype-ui.css" => {
                    send_response(
                        socket,
                        200,
                        "text/css; charset=utf-8",
                        EMBEDDED_PROTOTYPE_UI_CSS.as_bytes(),
                    )
                    .await
                }
                "core/prototype-ui.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_CORE_PROTOTYPE_UI_JS.as_bytes(),
                    )
                    .await
                }
                "lazy/eq-wizard.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_LAZY_EQ_WIZARD_JS.as_bytes(),
                    )
                    .await
                }
                "lazy/recognition.js" => {
                    send_response(
                        socket,
                        200,
                        "application/javascript; charset=utf-8",
                        EMBEDDED_LAZY_RECOGNITION_JS.as_bytes(),
                    )
                    .await
                }
                "minimal-ui.js" => {
                    send_response(socket, 200, "application/javascript; charset=utf-8", EMBEDDED_MINIMAL_UI_JS.as_bytes()).await
                }
                "chords-engine.js" => {
                    send_response(socket, 200, "application/javascript; charset=utf-8", EMBEDDED_CHORDS_ENGINE_JS.as_bytes()).await
                }
                "instrument-studio.js" => {
                    send_response(socket, 200, "application/javascript; charset=utf-8", EMBEDDED_INSTRUMENT_STUDIO_JS.as_bytes()).await
                }
                "pip-lyrics.js" => {
                    send_response(socket, 200, "application/javascript; charset=utf-8", EMBEDDED_PIP_LYRICS_JS.as_bytes()).await
                }
                "local-music.js" => {
                    send_response(socket, 200, "application/javascript; charset=utf-8", EMBEDDED_LOCAL_MUSIC_JS.as_bytes()).await
                }
                "crossfade-engine.js" => {
                    send_response(socket, 200, "application/javascript; charset=utf-8", EMBEDDED_CROSSFADE_ENGINE_JS.as_bytes()).await
                }
                "core/downloads.js" => {
                    send_response(socket, 200, "application/javascript; charset=utf-8", EMBEDDED_CORE_DOWNLOADS_JS.as_bytes()).await
                }
                "core/power-save.js" => {
                    send_response(socket, 200, "application/javascript; charset=utf-8", EMBEDDED_CORE_POWER_SAVE_JS.as_bytes()).await
                }
                "core/library.js" => {
                    send_response(socket, 200, "application/javascript; charset=utf-8", EMBEDDED_CORE_LIBRARY_JS.as_bytes()).await
                }
                "sw.js" => {
                    send_response(socket, 200, "application/javascript; charset=utf-8", EMBEDDED_SW_JS.as_bytes()).await
                }
                "manifest.json" => {
                    send_response(socket, 200, "application/manifest+json; charset=utf-8", EMBEDDED_MANIFEST_JSON.as_bytes()).await
                }
                "setup-prefs.json" => {
                    send_response(socket, 200, "application/json; charset=utf-8", EMBEDDED_SETUP_PREFS_JSON.as_bytes()).await
                }
                "lastfm-callback.html" => {
                    send_response(socket, 200, "text/html; charset=utf-8", EMBEDDED_LASTFM_CALLBACK_HTML.as_bytes()).await
                }
                "icon-512.png" => {
                    send_response(socket, 200, "image/png", EMBEDDED_ICON_512_PNG).await
                }
                "icon-192.png" => {
                    send_response(socket, 200, "image/png", EMBEDDED_ICON_192_PNG).await
                }
                "favicon.png" => {
                    send_response(socket, 200, "image/png", EMBEDDED_FAVICON_PNG).await
                }
                "favicon.ico" => {
                    send_response(socket, 200, "image/x-icon", EMBEDDED_FAVICON_ICO).await
                }
                "fonts/MaterialSymbolsRounded.woff2" => {
                    send_response(socket, 200, "font/woff2", EMBEDDED_MATERIAL_SYMBOLS_WOFF2).await
                }
                _ => send_response(socket, 404, "text/plain", b"File Not Found").await,
            }
        }
    }
}
