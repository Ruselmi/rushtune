pub mod ai;
pub mod ai_providers;
pub mod chords;
pub mod db;
pub mod dlna;
pub mod downloader;
pub mod downloads_api;
pub mod extras;
pub mod innertube;
pub mod lastfm;
pub mod parsers;
pub mod party;
pub mod providers;
pub mod recognize;
pub mod resolver;
pub mod security;
pub mod smart;
pub mod translation;
pub mod transliteration;
pub mod types;

use db::{DatabaseManager, FavoriteTrack, PlaylistTrack};
use downloader::Downloader;
use innertube::{
    get_album_details, get_artist_profile, get_auto_radio, get_dynamic_trending, get_live_charts,
    get_search_suggestions, get_youtube_official_lyrics, search_youtube_music_with_filter,
    search_youtube_music_with_filter_hl,
    search_youtube_videos,
};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use translation::translate_lyric_lines;
use transliteration::{generate_ruby_html, transliterate};
use types::LyricDocument;

static SERVER_RUNNING: AtomicBool = AtomicBool::new(false);

// Batas aman request agar satu koneksi lambat tidak menghabiskan memori server.
const MAX_HEADER_BYTES: usize = 64 * 1024;
const MAX_BODY_BYTES: usize = 4 * 1024 * 1024;

fn find_header_end(buf: &[u8]) -> Option<usize> {
    if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
        return Some(pos + 4);
    }
    buf.windows(2).position(|w| w == b"\n\n").map(|p| p + 2)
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


/// Cache hasil `/api/video-search` (kunci: judul|artis|exclude_id).
type VideoSearchCache = std::sync::Mutex<HashMap<String, (std::time::Instant, serde_json::Value)>>;

fn video_search_cache() -> &'static VideoSearchCache {
    static CACHE: std::sync::OnceLock<VideoSearchCache> = std::sync::OnceLock::new();
    CACHE.get_or_init(|| std::sync::Mutex::new(HashMap::new()))
}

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

        if let Some(pid) = provider.map(str::trim).filter(|p| !p.is_empty()) {
            let idx = candidates.iter().position(|c| {
                providers::provider_id_for_name(&c.provider).eq_ignore_ascii_case(pid)
            })?;
            candidates = vec![candidates.remove(idx)];
        } else if let Some(order) = provider_order.filter(|o| !o.is_empty()) {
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

pub struct AppState {
    pub lyrics: LyricsEngineCore,
    pub downloader: Downloader,
    pub db: DatabaseManager,
    pub client: reqwest::Client,
    pub stream_client: reqwest::Client,
    pub party: party::PartyManager,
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
        404 => "Not Found",
        500 => "Internal Server Error",
        _ => "OK",
    };

    let header = format!(
        "HTTP/1.1 {} {}\r\nAccess-Control-Allow-Origin: http://127.0.0.1:7180\r\nAccess-Control-Allow-Methods: GET, POST, DELETE, OPTIONS\r\nAccess-Control-Allow-Headers: *\r\nContent-Type: {}\r\nContent-Length: {}\r\n\r\n",
        status, status_text, content_type, body.len()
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

pub async fn run_rushtify_server(port: u16, db_dir: PathBuf) {
    let addr = format!("127.0.0.1:{}", port);
    match TcpListener::bind(&addr).await {
        Ok(listener) => run_rushtify_server_on(listener, db_dir).await,
        Err(e) => eprintln!("[RushTune-Native-Android] Engine gagal bind {}: {}", addr, e),
    }
}

/// Server HTTP engine di atas listener yang sudah ter-bind (lihat start_engine_impl).
async fn run_rushtify_server_on(listener: TcpListener, db_dir: PathBuf) {
    let addr = listener
        .local_addr()
        .map(|a| a.to_string())
        .unwrap_or_else(|_| "127.0.0.1".to_string());
    let client = match reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            eprintln!("[RushTune-Native-Android] HTTP client gagal dibuat: {}", e);
            return;
        }
    };
    let stream_client = match reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(15))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            eprintln!("[RushTune-Native-Android] Stream client gagal dibuat: {}", e);
            return;
        }
    };

    let db_path = db_dir.join("rushtify.db");
    let db = match DatabaseManager::new(&db_path) {
        Ok(d) => d,
        Err(e) => {
            eprintln!(
                "[RushTune-Native-Android] DB gagal dibuka {}: {}",
                db_path.display(),
                e
            );
            return;
        }
    };

    // Folder unduhan PUBLIK (terlihat di pengelola file: Music/RushTune) agar
    // file benar-benar muncul di folder Download/Music HP — bukan hanya di
    // folder privat aplikasi. Bila folder publik gagal dibuat/ditulis
    // (scoped storage), pakai folder privat lalu migrasikan file lama bila bisa.
    let private_downloads_dir = db_dir.join("downloads");
    let _ = std::fs::create_dir_all(&private_downloads_dir);
    let downloads_dir = match downloader::public_downloads_dir() {
        Some(pub_dir)
            if std::fs::create_dir_all(&pub_dir).is_ok() && downloader::dir_is_writable(&pub_dir) =>
        {
            let moved = downloader::migrate_downloads(&private_downloads_dir, &pub_dir);
            if moved > 0 {
                eprintln!("[RushTune] Migrasi {} file unduhan lama ke folder publik {:?}", moved, pub_dir);
            }
            // Subfolder Favorit & Lokal selalu tersedia di folder unduhan utama.
            let _ = std::fs::create_dir_all(pub_dir.join(downloader::FAVORITES_SUBDIR));
            let _ = std::fs::create_dir_all(pub_dir.join(downloader::LOCAL_SUBDIR));
            pub_dir
        }
        _ => {
            let _ = std::fs::create_dir_all(private_downloads_dir.join(downloader::FAVORITES_SUBDIR));
            let _ = std::fs::create_dir_all(private_downloads_dir.join(downloader::LOCAL_SUBDIR));
            private_downloads_dir
        }
    };

    let state = Arc::new(AppState {
        lyrics: LyricsEngineCore::new(),
        downloader: Downloader::new(downloads_dir),
        db: db.clone(),
        client,
        stream_client,
        party: party::PartyManager::new(),
    });

    println!("[RushTune-Native-Android] Rust Engine running on {}", addr);

    // Pemanasan cache grafik resmi di latar belakang (tersimpan ke SQLite).
    {
        let warm_client = state.client.clone();
        let warm_db = state.db.clone();
        tokio::spawn(async move {
            let _ = get_dynamic_trending(&warm_client, &warm_db).await;
        });
    }

    loop {
        let (mut socket, _) = match listener.accept().await {
            Ok(s) => s,
            Err(_) => break,
        };
        let state_clone = Arc::clone(&state);

        tokio::spawn(async move {
            // Baca header bertahap sampai separator, lalu body persis sebesar
            // Content-Length. Versi lama hanya membaca 16 KB sekali sehingga
            // request berbadan besar (impor playlist, lirik manual, sync)
            // terpotong diam-diam di Android.
            let mut raw: Vec<u8> = Vec::with_capacity(8192);
            let mut chunk = [0u8; 8192];
            let header_end = loop {
                let n = match tokio::time::timeout(
                    std::time::Duration::from_secs(10),
                    socket.read(&mut chunk),
                )
                .await
                {
                    Ok(Ok(0)) | Ok(Err(_)) => return,
                    Ok(Ok(n)) => n,
                    Err(_) => return, // klien tidak mengirim header lengkap
                };
                raw.extend_from_slice(&chunk[..n]);
                if raw.len() > MAX_HEADER_BYTES {
                    let _ = socket
                        .write_all(
                            b"HTTP/1.1 431 Request Header Fields Too Large\r\nConnection: close\r\nContent-Length: 0\r\n\r\n",
                        )
                        .await;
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

            // Tolak request lintas-situs (CSRF / DNS rebinding). Request tanpa
            // header Origin (navigasi same-origin, proxy native) tetap jalan.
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

            if method == "OPTIONS" {
                let resp = "HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: http://127.0.0.1:7180\r\nAccess-Control-Allow-Methods: GET, POST, DELETE, OPTIONS\r\nAccess-Control-Allow-Headers: *\r\n\r\n";
                let _ = socket.write_all(resp.as_bytes()).await;
                return;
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
                // Jangan menggantung bila klien mengirim Content-Length tanpa body
                // (dulu menahan task sampai koneksi diputus).
                let n = match tokio::time::timeout(
                    std::time::Duration::from_millis(2500),
                    socket.read(&mut chunk),
                )
                .await
                {
                    Ok(Ok(0)) | Ok(Err(_)) => break,
                    Ok(Ok(n)) => n,
                    Err(_) => break,
                };
                body.extend_from_slice(&chunk[..n]);
            }
            body.truncate(content_length);
            let body_str = String::from_utf8_lossy(&body).to_string();

            let (path, query_str) = full_path.split_once('?').unwrap_or((full_path, ""));
            let mut params = parse_query(query_str);

            if let Ok(json_val) = serde_json::from_str::<serde_json::Value>(body_str.trim()) {
                if let Some(obj) = json_val.as_object() {
                    for (k, v) in obj {
                        if let Some(s) = v.as_str() {
                            params.entry(k.clone()).or_insert_with(|| s.to_string());
                        } else if let Some(n) = v.as_i64() {
                            params.entry(k.clone()).or_insert_with(|| n.to_string());
                        }
                    }
                }
            }

            handle_request(socket, method, path, params, headers, body_str, state_clone).await;
        });
    }
}

async fn handle_request(
    mut socket: tokio::net::TcpStream,
    method: &str,
    path: &str,
    params: HashMap<String, String>,
    headers: HashMap<String, String>,
    body_str: String,
    state: Arc<AppState>,
) {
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
        // rombak-enhancements.js fetch ini tiap load (applySetupPrefsOnce).
        // {} kosong: 200 + flag rushtune_setup_applied terpasang, tanpa
        // menimpa pilihan bahasa/negara pengguna.
        "/setup-prefs.json" => {
            send_json(socket, 200, &serde_json::json!({})).await;
        }
        "/api/ping" => {
            send_json(
                socket,
                200,
                &serde_json::json!({
                    "status": "ok",
                    "app": "RushTune",
                    "platform": "Android Native Rust",
                    "version": env!("CARGO_PKG_VERSION")
                }),
            )
            .await;
        }

        // --- Kenali Musik (AudD via backend, menghindari CORS di WebView) ---
        "/api/recognize" => {
            let result = recognize::recognize(&state.client, &body_str).await;
            send_json(socket, 200, &result).await;
        }

        // --- SQLITE API ---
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
                let track_id = params
                    .get("track_id")
                    .or_else(|| params.get("id"))
                    .cloned()
                    .unwrap_or_default();
                let title = params.get("title").cloned().unwrap_or_default();
                let artist = params.get("artist").cloned().unwrap_or_default();
                let duration = params.get("duration").cloned().unwrap_or_default();
                let thumbnail = params.get("thumbnail").cloned().unwrap_or_default();

                if track_id.trim().is_empty() {
                    send_json(
                        socket,
                        400,
                        &serde_json::json!({ "error": "track_id required" }),
                    )
                    .await;
                    return;
                }

                let track = FavoriteTrack {
                    track_id,
                    title,
                    artist,
                    duration,
                    thumbnail,
                    added_at: 0,
                };

                match state.db.add_favorite(track) {
                    Ok(()) => send_json(socket, 200, &serde_json::json!({ "success": true })).await,
                    Err(e) => {
                        send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                    }
                }
            } else if method == "DELETE" {
                let track_id = params
                    .get("track_id")
                    .or_else(|| params.get("id"))
                    .cloned()
                    .unwrap_or_default();
                if track_id.trim().is_empty() {
                    send_json(socket, 400, &serde_json::json!({ "error": "track_id required" })).await;
                    return;
                }
                match state.db.remove_favorite(&track_id) {
                    Ok(deleted) => {
                        send_json(
                            socket,
                            200,
                            &serde_json::json!({ "success": true, "deleted": deleted }),
                        )
                        .await
                    }
                    Err(e) => {
                        send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                    }
                }
            } else {
                send_json(
                    socket,
                    405,
                    &serde_json::json!({ "error": "Method not allowed" }),
                )
                .await;
            }
        }

        "/api/db/history" | "/api/user-data/history" => {
            if method == "GET" {
                let limit: i64 = params
                    .get("limit")
                    .and_then(|v| v.parse().ok())
                    .unwrap_or(50);
                match state.db.get_history(limit) {
                    Ok(items) => send_json(socket, 200, &items).await,
                    Err(e) => {
                        send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                    }
                }
            } else if method == "POST" {
                let track_id = params
                    .get("track_id")
                    .or_else(|| params.get("id"))
                    .cloned()
                    .unwrap_or_default();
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
                    Ok(()) => send_json(socket, 200, &serde_json::json!({ "success": true })).await,
                    Err(e) => {
                        send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                    }
                }
            } else if method == "DELETE" {
                match state.db.clear_history() {
                    Ok(_) => send_json(socket, 200, &serde_json::json!({ "success": true })).await,
                    Err(e) => {
                        send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                    }
                }
            } else {
                send_json(
                    socket,
                    405,
                    &serde_json::json!({ "error": "Method not allowed" }),
                )
                .await;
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
                    .unwrap_or_else(|| "My Playlist".to_string());
                let description = params.get("description").cloned().unwrap_or_default();
                let cover_url = params.get("cover_url").cloned().unwrap_or_default();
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
                let id = params.get("id").cloned().unwrap_or_default();
                if id.trim().is_empty() {
                    send_json(socket, 400, &serde_json::json!({ "error": "id required" })).await;
                    return;
                }
                match state.db.delete_playlist(&id) {
                    Ok(()) => send_json(socket, 200, &serde_json::json!({ "success": true })).await,
                    Err(e) => {
                        send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                    }
                }
            } else {
                send_json(
                    socket,
                    405,
                    &serde_json::json!({ "error": "Method not allowed" }),
                )
                .await;
            }
        }

        "/api/db/playlist-tracks" | "/api/user-data/playlist-tracks" => {
            let playlist_id = params
                .get("playlist_id")
                .or_else(|| params.get("id"))
                .cloned()
                .unwrap_or_default();
            if method == "GET" {
                if playlist_id.trim().is_empty() {
                    send_json(socket, 400, &serde_json::json!({ "error": "playlist_id required" })).await;
                    return;
                }
                match state.db.get_playlist_tracks(&playlist_id) {
                    Ok(tracks) => send_json(socket, 200, &tracks).await,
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
                    Ok(()) => send_json(socket, 200, &serde_json::json!({ "success": true })).await,
                    Err(e) => {
                        send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                    }
                }
            } else if method == "DELETE" {
                let track_id = params.get("track_id").cloned().unwrap_or_default();
                if playlist_id.trim().is_empty() {
                    send_json(socket, 400, &serde_json::json!({ "error": "playlist_id required" })).await;
                    return;
                }
                if track_id.trim().is_empty() {
                    send_json(socket, 400, &serde_json::json!({ "error": "track_id required" })).await;
                    return;
                }
                match state.db.remove_playlist_track(&playlist_id, &track_id) {
                    Ok(()) => send_json(socket, 200, &serde_json::json!({ "success": true })).await,
                    Err(e) => {
                        send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                    }
                }
            } else {
                send_json(
                    socket,
                    405,
                    &serde_json::json!({ "error": "Method not allowed" }),
                )
                .await;
            }
        }

        "/api/party/network-info" => {
            let (ip, url) = party::PartyManager::get_network_info();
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
                .unwrap_or_else(|| "Mobile".into());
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
                        &serde_json::json!({ "status": "ok", "locked": state_locked }),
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

        // --- MUSIC STREAMING API ---
        "/api/search" => {
            let q = params.get("q").cloned().unwrap_or_default();
            let filter = params
                .get("filter")
                .cloned()
                .unwrap_or_else(|| "songs".to_string());
            let country = params
                .get("country")
                .cloned()
                .unwrap_or_else(|| "ID".to_string());
            let hl_param = params.get("hl").cloned();
            let items = match search_youtube_music_with_filter_hl(
                &state.client,
                &q,
                &country,
                &filter,
                hl_param.as_deref(),
            )
            .await
            {
                Ok(items) => items,
                Err(e) => {
                    eprintln!("[API] Search error: {}, returning empty results", e);
                    Vec::new()
                }
            };
            send_json(socket, 200, &serde_json::json!({ "query": q, "filter": filter, "results": items, "tracks": items })).await;
        }

        "/api/trending" => {
            let feeds = get_dynamic_trending(&state.client, &state.db).await;
            send_json(socket, 200, &serde_json::json!({ "sections": feeds, "feeds": feeds })).await;
        }

        // Pencarian klip video musik (MV) untuk mode lirik + video. Sama
        // dengan engine desktop: saring hasil yang judulnya cocok, buang
        // Shorts, utamakan video resmi. Hasil di-cache 30 menit (kosong
        // 90 detik) agar panggilan ulang saat klip diblokir embed instan.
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
            let cached = {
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
            } else {
                let query = format!("{} {} official music video", title, artist);
                let mut candidates = search_youtube_videos(&state.client, &query)
                    .await
                    .unwrap_or_default();
                if !exclude_id.is_empty() {
                    candidates.retain(|c| c.id != exclude_id);
                }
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
                let duration_secs = |s: &str| -> u32 {
                    s.split(':')
                        .filter_map(|p| p.trim().parse::<u32>().ok())
                        .fold(0u32, |acc, part| acc.saturating_mul(60).saturating_add(part))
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
                        "cover", "karaoke", "chord", "tutorial", "reaction",
                        "instrumental", "shorts",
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
        }

        "/api/radio" | "/api/auto-radio" => {
            let id = params.get("id").cloned().unwrap_or_default();
            match get_auto_radio(&state.client, &id).await {
                Ok(tracks) => {
                    send_json(
                        socket,
                        200,
                        &serde_json::json!({ "videoId": id, "tracks": tracks }),
                    )
                    .await
                }
                Err(_) => {
                    let fallback = innertube::search_youtube_music(&state.client, "Top Hits Pop")
                        .await
                        .unwrap_or_default();
                    send_json(
                        socket,
                        200,
                        &serde_json::json!({ "videoId": id, "tracks": fallback }),
                    )
                    .await;
                }
            }
        }

        "/api/random_playlist" | "/api/random-playlist" => {
            // Surprise Mix personal dari riwayat putar + favorit pengguna.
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

        "/api/stream" => {
            let id = params
                .get("id")
                .or_else(|| params.get("q"))
                .cloned()
                .unwrap_or_default();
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
                Ok(info) => send_json(socket, 200, &info).await,
                Err(e) => {
                    send_json(socket, 500, &serde_json::json!({ "error": e.to_string() })).await
                }
            }
        }

        "/api/proxy-audio" => {
            let direct_url = params.get("url").filter(|s| !s.trim().is_empty()).cloned();
            let url = if let Some(u) = direct_url {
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
                            format!("Error: {}", e).as_bytes(),
                        )
                        .await;
                        return;
                    }
                }
            } else {
                send_response(socket, 400, "text/plain", b"Missing id").await;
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
                    let content_len = resp
                        .headers()
                        .get("content-length")
                        .and_then(|v| v.to_str().ok());
                    let content_range = resp
                        .headers()
                        .get("content-range")
                        .and_then(|v| v.to_str().ok());

                    let status_text = match status {
                        200 => "OK",
                        206 => "Partial Content",
                        _ => "OK",
                    };
                    let mut head = format!(
                        "HTTP/1.1 {} {}\r\nAccess-Control-Allow-Origin: http://127.0.0.1:7180\r\nAccess-Control-Allow-Methods: GET, OPTIONS\r\nAccess-Control-Allow-Headers: Range\r\nContent-Type: {}\r\nAccept-Ranges: bytes\r\n",
                        status, status_text, content_type
                    );
                    if let Some(l) = content_len {
                        head.push_str(&format!("Content-Length: {}\r\n", l));
                    }
                    if let Some(r) = content_range {
                        head.push_str(&format!("Content-Range: {}\r\n", r));
                    }
                    head.push_str("\r\n");

                    if socket.write_all(head.as_bytes()).await.is_ok() {
                        while let Ok(Some(chunk)) = resp.chunk().await {
                            if socket.write_all(&chunk).await.is_err() {
                                break;
                            }
                        }
                    }
                }
                Err(e) => send_response(socket, 500, "text/plain", e.to_string().as_bytes()).await,
            }
        }

        "/api/lyrics" => {
            let title = params.get("title").cloned().unwrap_or_default();
            let artist = params.get("artist").cloned().unwrap_or_default();
            let duration: u64 = params
                .get("duration")
                .and_then(|v| v.parse().ok())
                .unwrap_or(0);
            let target_lang = params
                .get("targetLang")
                .cloned()
                .unwrap_or_else(|| "id".to_string());
            if title.trim().is_empty()
                && params.get("id").map(|s| s.trim().is_empty()).unwrap_or(true)
            {
                send_json(socket, 400, &serde_json::json!({ "error": "title or id required" })).await;
                return;
            }

            // Lirik koreksi manual (hasil tap-to-sync / pilih versi) menang atas provider.
            if let Some(id) = params.get("id").filter(|s| !s.trim().is_empty()) {
                let key = format!("lyrics_override:{}", id.trim());
                if let Ok(Some(ov)) = state.db.get_setting(&key) {
                    if !ov.trim().is_empty() {
                        if let Ok(doc) = serde_json::from_str::<crate::types::LyricDocument>(&ov) {
                            send_json(socket, 200, &doc).await;
                            return;
                        }
                    }
                }
            }

            if let Some(doc) = state
                .lyrics
                .get_lyrics(&title, &artist, duration, &target_lang)
                .await
            {
                send_json(socket, 200, &doc).await;
            } else if let Some(video_id) = params.get("id") {
                if let Some(yt_lyrics) = get_youtube_official_lyrics(&state.client, video_id).await
                {
                    let lines: Vec<types::LyricLine> = yt_lyrics
                        .lines()
                        .map(|l| l.trim())
                        .filter(|l| !l.is_empty())
                        .enumerate()
                        .map(|(i, text)| types::LyricLine {
                            time: (i as u64) * 3500,
                            duration: 3500,
                            text: text.to_string(),
                            words: None,
                            roman_text: None,
                            translated_text: None,
                            ruby_html: None,
                            agent: None,
                            song_part: None,
                            is_background: false,
                        })
                        .collect();
                    let doc = types::LyricDocument {
                        title: title.clone(),
                        artist: artist.clone(),
                        provider: "YouTube Music (Musixmatch)".to_string(),
                        provider_id: "youtube".to_string(),
                        provider_url: None,
                        timing: "unsynced".to_string(),
                        is_word_synced: false,
                        has_translation: false,
                        has_romanization: false,
                        lines,
                    };
                    send_json(socket, 200, &doc).await;
                } else {
                    send_json(
                        socket,
                        404,
                        &serde_json::json!({ "error": "Lyrics not found" }),
                    )
                    .await;
                }
            } else {
                send_json(
                    socket,
                    404,
                    &serde_json::json!({ "error": "Lyrics not found" }),
                )
                .await;
            }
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

        // --- AI: daftar model & status provider keyless ---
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
                    "attempts": reply.attempts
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
                        "priority": m.priority,
                        "healthy": h.map(|(_, ok, ..)| *ok).unwrap_or(m.healthy),
                        "latency_ms": h.map(|(_, _, ms, ..)| *ms).unwrap_or(0)
                    })
                })
                .collect();
            send_json(
                socket,
                200,
                &serde_json::json!({ "mode": "auto_failover", "models": items }),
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
                &serde_json::json!({ "mode": "auto_failover", "providers": providers }),
            )
            .await;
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
                // Cookie/token tidak pernah keluar dari engine.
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
                    entry["profile_resolved"] = serde_json::Value::Bool(false);
                }
                let cookie = entry
                    .get("cookie")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();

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

        // --- KUNCI APLIKASI & ANTI-SABOTASE ---
        "/api/security/lock" => {
            let (code, val) = security::handle_lock_request(&state.db, method, &params);
            send_json(socket, code, &val).await;
        }

        // --- PARITAS ENDPOINT DENGAN DESKTOP ---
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
        "/api/community_playlists" | "/api/community-playlists" => {
            let country = params
                .get("country")
                .cloned()
                .unwrap_or_else(|| "ID".into());
            let pls = innertube::get_community_playlists(&country).await;
            send_json(socket, 200, &pls).await;
        }
        "/api/downloads" => {
            let list = state.downloader.list_downloads();
            send_json(
                socket,
                200,
                &crate::downloads_api::downloads_list_json(&list),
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
            let (active_dl, temp_dl) = crate::downloads_api::resolve_download_target(&state.downloader, &params);
            match active_dl.download_stream(&state.stream_client, Some(&state.lyrics), &id, &title, &artist, &duration, &thumbnail, stream_url).await {
                Ok(track) => {
                    if crate::downloads_api::should_mirror(&params) {
                        if let Some(tdl) = &temp_dl { let _ = state.downloader.mirror_from(tdl, &track.id); }
                    }
                    // rel_path = lokasi file relatif terhadap folder unduhan utama
                    // (termasuk subfolder Favorit/Lokal). Dipakai Android untuk
                    // mem-publish salinan ke Music/RushTune/<subfolder> lewat MediaStore.
                    let sub_norm = params.get("subfolder").map(|s| s.trim().to_lowercase()).unwrap_or_default();
                    let rel_path = if sub_norm == "favorites" {
                        format!("{}/{}", crate::downloader::FAVORITES_SUBDIR, track.file_name)
                    } else if sub_norm == "local" {
                        format!("{}/{}", crate::downloader::LOCAL_SUBDIR, track.file_name)
                    } else {
                        track.file_name.clone()
                    };
                    let mut val = serde_json::to_value(&track).unwrap_or_else(|_| serde_json::json!({}));
                    if let Some(obj) = val.as_object_mut() {
                        obj.insert("rel_path".to_string(), serde_json::Value::String(rel_path));
                    }
                    send_json(socket, 200, &val).await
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
            // Versi Android tidak mengekspos path database; cukup status umum.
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
                    "fresh": false,
                    "has_user_data": has_user_data,
                    "platform": "android",
                    "version": env!("CARGO_PKG_VERSION"),
                }),
            )
            .await;
        }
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
        "/api/lyrics/custom" => {
            let id = params.get("id").cloned().unwrap_or_default();
            if id.trim().is_empty() {
                send_json(socket, 400, &serde_json::json!({ "error": "id wajib diisi" })).await;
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
                send_json(socket, 200, &serde_json::json!({ "id": id, "speed": speed })).await;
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
                    send_json(socket, 400, &serde_json::json!({ "error": "id wajib diisi" })).await;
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
                let id = params.get("id").cloned().unwrap_or_default();
                if id.trim().is_empty() {
                    send_json(socket, 400, &serde_json::json!({ "error": "id wajib diisi" })).await;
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
                send_json(socket, 405, &serde_json::json!({ "error": "Metode tidak didukung" })).await;
            }
        }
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
        "/api/chords" => {
            let title = params.get("title").cloned().unwrap_or_default();
            let artist = params.get("artist").cloned().unwrap_or_default();
            let key = params.get("key").cloned().unwrap_or_else(|| "C".into());
            let chords_data = chords::get_song_chords(&title, &artist, &key);
            send_json(socket, 200, &chords_data).await;
        }
        "/api/stems/status" => {
            let id = params.get("id").cloned().unwrap_or_default();
            if id.trim().is_empty() {
                send_json(socket, 400, &serde_json::json!({ "error": "id required" })).await;
                return;
            }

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
                        serde_json::Value::String(format!("/downloads/stems/{}/{}.wav", safe_id, s)),
                    );
                } else if mp3_file.exists() {
                    ready_stems.insert(
                        s.to_string(),
                        serde_json::Value::String(format!("/downloads/stems/{}/{}.mp3", safe_id, s)),
                    );
                } else {
                    all_ready = false;
                }
            }
            if all_ready {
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
            // Android tidak menjalankan skrip Python HTDemucs; pemisahan memakai
            // DSP realtime di sisi pemutar (sama seperti fallback desktop).
            let id = params.get("id").cloned().unwrap_or_default();
            if id.trim().is_empty() {
                send_json(socket, 400, &serde_json::json!({ "error": "id required" })).await;
                return;
            }
            send_json(
                socket,
                200,
                &serde_json::json!({
                    "status": "ready_dsp",
                    "track_id": id,
                    "message": "Audio stream online: Menggunakan DSP Multi-band Separator Realtime"
                }),
            )
            .await;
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
        _ => {
            // File unduhan lokal (audio terunduh, lirik .lrc, stem) — dibutuhkan ExoPlayer/WebView.
            if path.starts_with("/downloads/") && method == "GET" {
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
                    if let Ok(file_bytes) = std::fs::read(&file_path) {
                        let total_len = file_bytes.len();
                        if let Some(range) = headers.get("range") {
                            if let Some(range_spec) = range.strip_prefix("bytes=") {
                                let parts: Vec<&str> = range_spec.split('-').collect();
                                let start: usize = parts
                                    .get(0)
                                    .and_then(|s| s.trim().parse().ok())
                                    .unwrap_or(0);
                                let end: usize = parts
                                    .get(1)
                                    .and_then(|s| s.trim().parse().ok())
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
            send_response(socket, 404, "text/plain", b"Not Found").await
        }
    }
}

fn safe_join(base: &Path, relative: &str) -> Option<PathBuf> {
    if relative.contains('\0') {
        return None;
    }
    let normalized = relative.replace('\\', "/");
    if normalized.starts_with('/') || normalized.contains(':') {
        return None;
    }
    if normalized.split('/').any(|seg| seg == ".." || seg == ".") {
        return None;
    }
    let base_canon = base.canonicalize().ok()?;
    let joined = base_canon.join(normalized.trim_start_matches('/'));
    let final_path = joined.canonicalize().unwrap_or(joined);
    if final_path.starts_with(&base_canon) {
        Some(final_path)
    } else {
        None
    }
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

/// Folder data privat aplikasi: /data/user/0/<paket>/files.
/// Nama proses bisa berakhiran ":audio" saat engine berjalan di proses terpisah.
fn android_app_files_dir() -> PathBuf {
    let mut pkg = String::new();
    if let Ok(cmdline) = std::fs::read("/proc/self/cmdline") {
        let raw = String::from_utf8_lossy(&cmdline);
        let first = raw.split('\0').next().unwrap_or("").trim();
        let base = first.split(':').next().unwrap_or("").trim();
        if !base.is_empty() && !base.contains('/') && !base.contains(' ') {
            pkg = base.to_string();
        }
    }
    if pkg.is_empty() {
        pkg = "com.rushtify.musik".to_string();
    }
    let candidates = [
        PathBuf::from(format!("/data/user/0/{}/files", pkg)),
        PathBuf::from(format!("/data/data/{}/files", pkg)),
        PathBuf::from("/data/user/0/com.rushtify.musik/files"),
        PathBuf::from("/data/data/com.rushtify.musik/files"),
        PathBuf::from("/data/data/com.aster.music/files"),
    ];
    for c in candidates {
        if c.is_dir() || std::fs::create_dir_all(&c).is_ok() {
            return c;
        }
    }
    PathBuf::from(format!("/data/user/0/{}/files", pkg))
}

// --- JNI NATIVE EXPORT FOR ANDROID ---
#[no_mangle]
pub extern "C" fn Java_com_aster_music_MainActivity_startRushtifyEngine(
    _env: *mut std::ffi::c_void,
    _class: *mut std::ffi::c_void,
    port: i32,
) -> i32 {
    start_engine_impl(port)
}

// Engine dijalankan dari proses :audio (RushtifyMediaService) agar tetap hidup
// ketika WebView / proses UI dibunuh sistem.
#[no_mangle]
pub extern "C" fn Java_com_aster_music_RushtifyMediaService_startRushtifyEngine(
    _env: *mut std::ffi::c_void,
    _this: *mut std::ffi::c_void,
    port: i32,
) -> i32 {
    start_engine_impl(port)
}

fn start_engine_impl(port: i32) -> i32 {
    if SERVER_RUNNING.swap(true, Ordering::SeqCst) {
        return 1;
    }
    if !(1..=65535).contains(&port) {
        SERVER_RUNNING.store(false, Ordering::SeqCst);
        return 0;
    }

    // Bind port di sini (sinkron) supaya hasil ke Kotlin jujur: 0 bila port
    // sudah dipakai instance lain (mis. APK beta), dan penanda SERVER_RUNNING
    // langsung dilepas sehingga percobaan berikutnya tidak "nyangkut".
    let addr = format!("127.0.0.1:{}", port);
    let std_listener = match std::net::TcpListener::bind(&addr) {
        Ok(l) => l,
        Err(e) => {
            eprintln!("[RushTune-Native-Android] Engine gagal bind {}: {}", addr, e);
            SERVER_RUNNING.store(false, Ordering::SeqCst);
            return 0;
        }
    };
    let _ = std_listener.set_nonblocking(true);

    std::thread::spawn(move || {
        // Penanda selalu dilepas saat server berhenti/error, agar engine bisa
        // dimulai ulang tanpa restart aplikasi.
        struct RunningGuard;
        impl Drop for RunningGuard {
            fn drop(&mut self) {
                SERVER_RUNNING.store(false, Ordering::SeqCst);
            }
        }
        let _guard = RunningGuard;

        let rt = match tokio::runtime::Builder::new_multi_thread()
            .worker_threads(2)
            .max_blocking_threads(4)
            .enable_all()
            .build()
        {
            Ok(r) => r,
            Err(e) => {
                eprintln!("[RushTune-Native-Android] Tokio runtime gagal: {}", e);
                return;
            }
        };

        let db_dir = android_app_files_dir();
        let _ = std::fs::create_dir_all(&db_dir);

        rt.block_on(async move {
            match TcpListener::from_std(std_listener) {
                Ok(listener) => run_rushtify_server_on(listener, db_dir).await,
                Err(e) => eprintln!("[RushTune-Native-Android] Listener tokio gagal: {}", e),
            }
        });
    });

    1
}
