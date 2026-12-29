use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tokio::process::Command;
use tokio::sync::RwLock;
use tokio::task::JoinSet;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

const CACHE_TTL_SECS: u64 = 3 * 3600; // signed URL berlaku ~6 jam; pakai 3 jam agar aman
const CACHE_MAX_ENTRIES: usize = 256;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct StreamInfo {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub duration: u64,
    #[serde(rename = "streamUrl")]
    pub stream_url: String,
    pub thumbnail: String,
    pub bitrate: Option<f64>,
    pub format: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub itag: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub codec: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub client: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct CacheEntry {
    info: StreamInfo,
    expires_at: u64,
    last_used: u64,
}

fn get_stream_cache() -> &'static RwLock<HashMap<String, CacheEntry>> {
    static CACHE: OnceLock<RwLock<HashMap<String, CacheEntry>>> = OnceLock::new();
    CACHE.get_or_init(|| RwLock::new(HashMap::new()))
}

fn cache_loaded_flag() -> &'static AtomicBool {
    static LOADED: OnceLock<AtomicBool> = OnceLock::new();
    LOADED.get_or_init(|| AtomicBool::new(false))
}

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn cache_file_path() -> std::path::PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            return dir.join("rushtune_stream_cache.json");
        }
    }
    std::env::current_dir()
        .unwrap_or_else(|_| std::path::PathBuf::from("."))
        .join("rushtune_stream_cache.json")
}

fn load_persistent_cache_sync(map: &mut HashMap<String, CacheEntry>) {
    let path = cache_file_path();
    let Ok(text) = std::fs::read_to_string(&path) else {
        return;
    };
    let Ok(all) = serde_json::from_str::<HashMap<String, CacheEntry>>(&text) else {
        return;
    };
    let now = now_unix();
    for (k, e) in all {
        if e.expires_at > now + 60 && !e.info.stream_url.is_empty() {
            map.insert(k, e);
        }
    }
    // Batasi ukuran saat load
    while map.len() > CACHE_MAX_ENTRIES {
        let oldest = map
            .iter()
            .min_by_key(|(_, e)| e.last_used)
            .map(|(k, _)| k.clone());
        match oldest {
            Some(k) => {
                map.remove(&k);
            }
            None => break,
        }
    }
}

fn save_persistent_cache_sync(snapshot: &HashMap<String, CacheEntry>) {
    let path = cache_file_path();
    let tmp = path.with_extension("json.tmp");
    if let Ok(text) = serde_json::to_string(snapshot) {
        if std::fs::write(&tmp, text).is_ok() {
            let _ = std::fs::rename(&tmp, &path);
        }
    }
}

async fn ensure_cache_loaded() {
    if cache_loaded_flag().swap(true, Ordering::SeqCst) {
        return;
    }
    let mut map = get_stream_cache().write().await;
    load_persistent_cache_sync(&mut map);
}

async fn cache_get(key: &str) -> Option<StreamInfo> {
    ensure_cache_loaded().await;
    let now = now_unix();
    let mut map = get_stream_cache().write().await;
    let expired = match map.get(key) {
        Some(e) => e.expires_at <= now + 60,
        None => return None,
    };
    if expired {
        map.remove(key);
        let snap = map.clone();
        drop(map);
        save_persistent_cache_sync(&snap);
        return None;
    }
    if let Some(e) = map.get_mut(key) {
        e.last_used = now;
        return Some(e.info.clone());
    }
    None
}

async fn cache_put(key: &str, info: StreamInfo) {
    ensure_cache_loaded().await;
    let now = now_unix();
    let snap = {
        let mut map = get_stream_cache().write().await;
        map.insert(
            key.to_string(),
            CacheEntry {
                info,
                expires_at: now + CACHE_TTL_SECS,
                last_used: now,
            },
        );
        while map.len() > CACHE_MAX_ENTRIES {
            let oldest = map
                .iter()
                .min_by_key(|(_, e)| e.last_used)
                .map(|(k, _)| k.clone());
            match oldest {
                Some(k) => {
                    map.remove(&k);
                }
                None => break,
            }
        }
        map.clone()
    };
    save_persistent_cache_sync(&snap);
}

async fn cache_invalidate_video(vid: &str) {
    ensure_cache_loaded().await;
    let prefix = format!("{}|", vid);
    let snap = {
        let mut map = get_stream_cache().write().await;
        map.retain(|k, _| !(k.starts_with(&prefix) || k == vid));
        map.clone()
    };
    save_persistent_cache_sync(&snap);
}

pub fn cache_key(video_id: &str, quality: &str, prefer_aac: bool) -> String {
    format!(
        "{}|{}|{}",
        video_id,
        quality,
        if prefer_aac { "aac" } else { "auto" }
    )
}

fn get_http_client() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(3))
            .timeout(Duration::from_secs(6))
            .build()
            .unwrap_or_default()
    })
}

async fn get_visitor_data(client: &reqwest::Client) -> Option<String> {
    static VISITOR_DATA_CACHE: OnceLock<RwLock<Option<(String, Instant)>>> = OnceLock::new();
    let cache = VISITOR_DATA_CACHE.get_or_init(|| RwLock::new(None));
    {
        let r = cache.read().await;
        if let Some((ref vd, time)) = *r {
            if time.elapsed() < Duration::from_secs(3600) {
                return Some(vd.clone());
            }
        }
    }

    let payload = serde_json::json!({
        "context": {
            "client": {
                "clientName": "WEB_REMIX",
                "clientVersion": "1.20240101.01.00",
                "hl": "en",
                "gl": "US"
            }
        },
        "input": "a"
    });

    if let Ok(resp) = client
        .post("https://music.youtube.com/youtubei/v1/music/get_search_suggestions")
        .json(&payload)
        .send()
        .await
    {
        if let Ok(val) = resp.json::<serde_json::Value>().await {
            if let Some(vd) = val
                .pointer("/responseContext/visitorData")
                .and_then(|v| v.as_str())
            {
                let s = vd.to_string();
                let mut w = cache.write().await;
                *w = Some((s.clone(), Instant::now()));
                return Some(s);
            }
        }
    }

    None
}

async fn clear_visitor_data() {
    static VISITOR_DATA_CACHE: OnceLock<RwLock<Option<(String, Instant)>>> = OnceLock::new();
    let cache = VISITOR_DATA_CACHE.get_or_init(|| RwLock::new(None));
    let mut w = cache.write().await;
    *w = None;
}

#[derive(Clone, Copy)]
struct ClientSpec {
    name: &'static str,
    client_name: &'static str,
    version: &'static str,
    client_id: &'static str,
    user_agent: &'static str,
    os_name: Option<&'static str>,
    os_version: Option<&'static str>,
    device_model: Option<&'static str>,
    use_visitor: bool,
}

fn client_specs() -> [ClientSpec; 5] {
    [
        ClientSpec {
            name: "VISIONOS",
            client_name: "VISIONOS",
            version: "1.02",
            client_id: "101",
            user_agent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15",
            os_name: Some("visionOS"),
            os_version: Some("26.5.23O471"),
            device_model: Some("RealityDevice17,1"),
            use_visitor: true,
        },
        ClientSpec {
            name: "IOS",
            client_name: "IOS",
            version: "19.29.1",
            client_id: "5",
            user_agent: "com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X)",
            os_name: Some("iPhone"),
            os_version: Some("17.5.1.21F90"),
            device_model: Some("iPhone16,2"),
            use_visitor: false,
        },
        ClientSpec {
            name: "ANDROID",
            client_name: "ANDROID",
            version: "19.44.38",
            client_id: "3",
            user_agent: "com.google.android.youtube/19.44.38 (Linux; U; Android 12; en_US) gzip",
            os_name: Some("Android"),
            os_version: Some("12"),
            device_model: Some("Pixel 6"),
            use_visitor: false,
        },
        ClientSpec {
            name: "TVHTML5",
            client_name: "TVHTML5",
            version: "7.20250316.18.00",
            client_id: "7",
            user_agent: "Mozilla/5.0 (ChromiumStylePlatform) Cobalt/Version",
            os_name: None,
            os_version: None,
            device_model: None,
            use_visitor: true,
        },
        ClientSpec {
            name: "WEB_REMIX",
            client_name: "WEB_REMIX",
            version: "1.20250312.01.00",
            client_id: "67",
            user_agent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
            os_name: None,
            os_version: None,
            device_model: None,
            use_visitor: true,
        },
    ]
}

fn is_direct_audio_url(url: &str) -> bool {
    url.contains("googlevideo.com") || url.contains("googleusercontent.com")
}

fn codec_for(itag: u64, mime: &str) -> (&'static str, &'static str) {
    if itag == 140 || itag == 141 || mime.contains("mp4") {
        ("AAC", "m4a")
    } else {
        ("Opus", "webm")
    }
}

fn score_format(itag: u64, mime: &str, bitrate: u64, quality: &str, prefer_aac: bool, client: &str) -> f64 {
    let order: &[u64] = if prefer_aac {
        &[141, 140, 251, 250, 249]
    } else {
        match quality {
            "high" => &[251, 141, 140, 250, 249],
            "standard" => &[250, 140, 251, 249],
            "saver" => &[249, 139, 250, 140],
            _ => &[251, 140, 250, 141, 249],
        }
    };
    let idx = order.iter().position(|&x| x == itag);
    let rank = match idx {
        Some(i) => 1000.0 - (i as f64) * 140.0,
        None => {
            if mime.contains("webm") {
                400.0
            } else {
                300.0
            }
        }
    };
    let bonus = if client == "VISIONOS" || client == "IOS" {
        20.0
    } else {
        0.0
    };
    rank + ((bitrate / 1000).min(320) as f64) * 0.15 + bonus
}

fn score_info(info: &StreamInfo, quality: &str, prefer_aac: bool) -> f64 {
    let itag = info.itag.unwrap_or(0);
    let bitrate = info.bitrate.map(|b| (b * 1000.0) as u64).unwrap_or(0);
    let mime = if info.format.as_deref() == Some("m4a") {
        "audio/mp4"
    } else {
        "audio/webm"
    };
    score_format(
        itag,
        mime,
        bitrate,
        quality,
        prefer_aac,
        info.client.as_deref().unwrap_or(""),
    )
}

fn parse_best_format(
    val: &serde_json::Value,
    video_id: &str,
    spec: &ClientSpec,
    quality: &str,
    prefer_aac: bool,
) -> Option<StreamInfo> {
    let sd = val.pointer("/streamingData")?;
    let mut best: Option<StreamInfo> = None;
    let mut best_score = f64::MIN;

    let mut duration_sec: u64 = val
        .pointer("/videoDetails/lengthSeconds")
        .and_then(|v| v.as_str())
        .and_then(|s| s.parse::<u64>().ok())
        .or_else(|| val.pointer("/videoDetails/lengthSeconds").and_then(|v| v.as_u64()))
        .unwrap_or(0);

    let mut consider = |formats: &Vec<serde_json::Value>| {
        for f in formats {
            let mime = f.get("mimeType").and_then(|v| v.as_str()).unwrap_or("");
            if !mime.starts_with("audio/") {
                continue;
            }
            let Some(url) = f.get("url").and_then(|v| v.as_str()) else {
                continue;
            };
            if !is_direct_audio_url(url) {
                continue;
            }
            let itag = f.get("itag").and_then(|v| v.as_u64()).unwrap_or(0);
            let bitrate = f.get("bitrate").and_then(|v| v.as_u64()).unwrap_or(0);
            if duration_sec == 0 {
                if let Some(dur_ms) = f
                    .get("approxDurationMs")
                    .and_then(|v| v.as_str())
                    .and_then(|s| s.parse::<u64>().ok())
                {
                    if dur_ms > 0 {
                        duration_sec = dur_ms / 1000;
                    }
                }
            }
            let score = score_format(itag, mime, bitrate, quality, prefer_aac, spec.name);
            if score > best_score {
                let (codec, format) = codec_for(itag, mime);
                best_score = score;
                best = Some(StreamInfo {
                    id: video_id.to_string(),
                    title: val
                        .pointer("/videoDetails/title")
                        .and_then(|v| v.as_str())
                        .unwrap_or("Track")
                        .to_string(),
                    artist: val
                        .pointer("/videoDetails/author")
                        .and_then(|v| v.as_str())
                        .unwrap_or("Artist")
                        .to_string(),
                    duration: duration_sec,
                    stream_url: url.to_string(),
                    thumbnail: format!("https://i.ytimg.com/vi/{}/maxresdefault.jpg", video_id),
                    bitrate: Some(bitrate as f64 / 1000.0),
                    format: Some(format.to_string()),
                    itag: Some(itag),
                    codec: Some(codec.to_string()),
                    client: Some(spec.name.to_string()),
                });
            }
        }
    };

    if let Some(arr) = sd.get("adaptiveFormats").and_then(|v| v.as_array()) {
        consider(arr);
    }
    if let Some(arr) = sd.get("formats").and_then(|v| v.as_array()) {
        consider(arr);
    }

    if let Some(ref mut b) = best {
        if b.duration == 0 {
            b.duration = duration_sec;
        }
    }
    best
}

async fn fetch_client(
    client: reqwest::Client,
    spec: ClientSpec,
    video_id: String,
    quality: String,
    prefer_aac: bool,
) -> Result<StreamInfo, Box<dyn std::error::Error + Send + Sync>> {
    let visitor_data = if spec.use_visitor {
        get_visitor_data(&client).await
    } else {
        None
    };

    let mut client_obj = serde_json::json!({
        "clientName": spec.client_name,
        "clientVersion": spec.version,
        "hl": "en",
        "gl": "US"
    });
    if let Some(os) = spec.os_name {
        client_obj["osName"] = serde_json::Value::String(os.to_string());
    }
    if let Some(osv) = spec.os_version {
        client_obj["osVersion"] = serde_json::Value::String(osv.to_string());
    }
    if let Some(model) = spec.device_model {
        client_obj["deviceModel"] = serde_json::Value::String(model.to_string());
    }
    if spec.client_name == "ANDROID" {
        client_obj["androidSdkVersion"] = serde_json::json!(30);
    }

    let payload = serde_json::json!({
        "context": { "client": client_obj },
        "videoId": video_id,
        "playbackContext": {
            "contentPlaybackContext": { "html5Preference": "HTML5_PREF_WANTS" }
        },
        "contentCheckOk": true,
        "racyCheckOk": true
    });

    let mut req = client
        .post("https://www.youtube.com/youtubei/v1/player?prettyPrint=false")
        .header("Content-Type", "application/json")
        .header("X-YouTube-Client-Name", spec.client_id)
        .header("X-YouTube-Client-Version", spec.version)
        .header("User-Agent", spec.user_agent)
        .header("Accept", "*/*");

    if let Some(ref vd) = visitor_data {
        req = req.header("X-Goog-Visitor-Id", vd.as_str());
    }

    let resp = req.json(&payload).send().await?;
    if !resp.status().is_success() {
        return Err(format!("{} HTTP {}", spec.name, resp.status()).into());
    }
    let val: serde_json::Value = resp.json().await?;
    parse_best_format(&val, &video_id, &spec, &quality, prefer_aac)
        .ok_or_else(|| format!("{}: no audio format", spec.name).into())
}

async fn race_clients(
    vid: &str,
    quality: &str,
    prefer_aac: bool,
) -> Option<StreamInfo> {
    let client = get_http_client().clone();
    let mut set: JoinSet<Result<StreamInfo, Box<dyn std::error::Error + Send + Sync>>> = JoinSet::new();
    for spec in client_specs() {
        let c = client.clone();
        let v = vid.to_string();
        let q = quality.to_string();
        set.spawn(async move { fetch_client(c, spec, v, q, prefer_aac).await });
    }

    let start = Instant::now();
    let mut collected: Vec<StreamInfo> = Vec::new();

    // Tunggu kandidat pertama (maks 2200 ms)
    let deadline = Duration::from_millis(2200);
    while start.elapsed() < deadline {
        let remain = deadline - start.elapsed();
        match tokio::time::timeout(remain, set.join_next()).await {
            Ok(Some(Ok(Ok(info)))) => {
                collected.push(info);
                break;
            }
            Ok(Some(_)) => continue,
            Ok(None) => break,
            Err(_) => break,
        }
    }

    if collected.is_empty() {
        set.abort_all();
        return None;
    }

    // Grace window 140 ms agar klien yang lebih baik ikut bertanding.
    // Bila AAC diminta tetapi kandidat pertama bukan AAC, beri waktu ekstra
    // (maks 800 ms) agar klien iOS yang membawa itag 140/141 sempat tiba.
    let is_aac = |i: &StreamInfo| {
        i.itag == Some(140) || i.itag == Some(141) || i.codec.as_deref() == Some("AAC")
    };
    let grace_ms = if prefer_aac && !collected.iter().any(is_aac) {
        800
    } else {
        140
    };
    let grace_deadline = Instant::now() + Duration::from_millis(grace_ms);
    while Instant::now() < grace_deadline {
        let remain = grace_deadline - Instant::now();
        match tokio::time::timeout(remain, set.join_next()).await {
            Ok(Some(Ok(Ok(info)))) => {
                let got_aac = prefer_aac && is_aac(&info);
                collected.push(info);
                if got_aac {
                    break;
                }
            }
            Ok(Some(_)) => continue,
            Ok(None) => break,
            Err(_) => break,
        }
    }
    set.abort_all();

    let best = collected
        .into_iter()
        .max_by(|a, b| {
            score_info(a, quality, prefer_aac)
                .partial_cmp(&score_info(b, quality, prefer_aac))
                .unwrap_or(std::cmp::Ordering::Equal)
        })?;
    println!(
        "[Rust-Resolver] Race {} → {} itag={:?} {:?} in {:?}",
        vid,
        best.client.as_deref().unwrap_or("-"),
        best.itag,
        best.codec,
        start.elapsed()
    );
    Some(best)
}

fn normalize_video_id(id_or_query: &str) -> Option<String> {
    let s = id_or_query.trim();
    if s.len() == 11 && !s.contains(' ') && !s.contains('/') {
        Some(s.to_string())
    } else if s.contains("v=") {
        s.split("v=")
            .nth(1)
            .and_then(|x| x.split('&').next())
            .map(|x| x.chars().take(11).collect::<String>())
            .filter(|x| !x.is_empty())
    } else if s.contains("youtu.be/") {
        s.split("youtu.be/")
            .nth(1)
            .and_then(|x| x.split('?').next())
            .map(|x| x.chars().take(11).collect::<String>())
            .filter(|x| !x.is_empty())
    } else {
        None
    }
}

async fn resolve_via_ytdlp(
    id_or_query: &str,
    quality: &str,
    prefer_aac: bool,
    key: &str,
) -> Result<StreamInfo, Box<dyn std::error::Error + Send + Sync>> {
    let target = if !id_or_query.starts_with("http") {
        if id_or_query.len() == 11 && !id_or_query.contains(' ') {
            format!("https://www.youtube.com/watch?v={}", id_or_query)
        } else if id_or_query.starts_with("ytsearch") {
            id_or_query.to_string()
        } else {
            format!("ytsearch1:{}", id_or_query)
        }
    } else {
        id_or_query.to_string()
    };

    println!(
        "[Rust-Resolver] Fallback: resolving stream via yt-dlp for target: {}",
        target
    );

    // Pilih format eksplisit agar AAC auto-match tetap dihormati di fallback
    let fmt_arg = if prefer_aac {
        "140/141/bestaudio[ext=m4a]/bestaudio"
    } else if quality == "saver" {
        "249/139/bestaudio/worstaudio"
    } else if quality == "standard" {
        "250/140/bestaudio"
    } else {
        "251/140/bestaudio/best"
    };

    let mut cmd = Command::new("python");
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let output = cmd
        .args([
            "-m",
            "yt_dlp",
            "-j",
            "--no-playlist",
            "-f",
            fmt_arg,
            "--quiet",
            "--no-warnings",
            &target,
        ])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .await?;

    if !output.status.success() {
        let err_msg = String::from_utf8_lossy(&output.stderr);
        return Err(format!("yt-dlp failed: {}", err_msg).into());
    }

    let stdout_str = String::from_utf8_lossy(&output.stdout);
    let val: serde_json::Value = serde_json::from_str(stdout_str.trim())?;

    let id = val
        .get("id")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let title = val
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let artist = val
        .get("artist")
        .or_else(|| val.get("uploader"))
        .and_then(|v| v.as_str())
        .unwrap_or("Unknown Artist")
        .to_string();
    let duration = val.get("duration").and_then(|v| v.as_u64()).unwrap_or(0);
    let stream_url = val
        .get("url")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let mut thumbnail = val
        .get("thumbnail")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if thumbnail.contains("hqdefault.jpg") {
        thumbnail = thumbnail.replace("hqdefault.jpg", "maxresdefault.jpg");
    }
    let bitrate = val
        .get("abr")
        .or_else(|| val.get("tbr"))
        .and_then(|v| v.as_f64());
    let format = val
        .get("ext")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let itag = val
        .get("format_id")
        .and_then(|v| v.as_str())
        .and_then(|s| s.split('-').next())
        .and_then(|s| s.parse::<u64>().ok());
    let codec_label = match format.as_deref() {
        Some("m4a") | Some("mp4") => Some("AAC".to_string()),
        Some(_) => Some("Opus".to_string()),
        None => None,
    };

    if stream_url.is_empty() {
        return Err("No stream URL extracted".into());
    }

    let res = StreamInfo {
        id: id.clone(),
        title,
        artist,
        duration,
        stream_url,
        thumbnail,
        bitrate,
        format,
        itag,
        codec: codec_label,
        client: Some("yt-dlp".to_string()),
    };

    cache_put(key, res.clone()).await;
    if !id.is_empty() && id != key.split('|').next().unwrap_or("") {
        cache_put(&cache_key(&id, quality, prefer_aac), res.clone()).await;
    }

    Ok(res)
}

pub async fn resolve_audio_stream_with_fallback_ex(
    id_or_query: &str,
    title: &str,
    artist: &str,
    quality: &str,
    prefer_aac: bool,
    force_refresh: bool,
) -> Result<StreamInfo, Box<dyn std::error::Error + Send + Sync>> {
    let direct_res = resolve_audio_stream_ex(id_or_query, quality, prefer_aac, force_refresh).await;

    if let Ok(ref info) = direct_res {
        if !info.stream_url.is_empty() && info.duration >= 15 {
            return Ok(info.clone());
        }
        if !info.stream_url.is_empty() && info.duration == 0 {
            return Ok(info.clone());
        }
    }

    // Fallback pencarian cerdas bila gagal / durasi mencurigakan (< 15 dtk)
    if !title.is_empty() {
        let fallback_query = if !artist.is_empty() {
            format!("ytsearch1:{} {} official audio", title, artist)
        } else {
            format!("ytsearch1:{} official audio", title)
        };
        println!("[Rust-Resolver] Fallback searching: {}", fallback_query);
        if let Ok(alt_info) =
            resolve_audio_stream_ex(&fallback_query, quality, prefer_aac, false).await
        {
            if alt_info.duration >= 15 {
                return Ok(alt_info);
            }
        }
    }

    direct_res
}

pub async fn resolve_audio_stream_with_fallback(
    id_or_query: &str,
    title: &str,
    artist: &str,
) -> Result<StreamInfo, Box<dyn std::error::Error + Send + Sync>> {
    resolve_audio_stream_with_fallback_ex(id_or_query, title, artist, "adaptive", false, false).await
}

// API publik lib (pub mod resolver) — wrapper praktis resolve_audio_stream_ex
// dengan kualitas adaptif; pemanggil internal memakai varian _ex/_with_fallback.
#[allow(dead_code)]
pub async fn resolve_audio_stream(
    id_or_query: &str,
) -> Result<StreamInfo, Box<dyn std::error::Error + Send + Sync>> {
    resolve_audio_stream_ex(id_or_query, "adaptive", false, false).await
}

pub async fn resolve_audio_stream_ex(
    id_or_query: &str,
    quality: &str,
    prefer_aac: bool,
    force_refresh: bool,
) -> Result<StreamInfo, Box<dyn std::error::Error + Send + Sync>> {
    let quality = if ["adaptive", "high", "standard", "saver"].contains(&quality) {
        quality
    } else {
        "adaptive"
    };

    let direct_video_id = normalize_video_id(id_or_query);

    // Cache lookup (persisten, expiry-aware, LRU)
    if let Some(ref vid) = direct_video_id {
        if force_refresh {
            cache_invalidate_video(vid).await;
        } else {
            let key = cache_key(vid, quality, prefer_aac);
            if let Some(info) = cache_get(&key).await {
                return Ok(info);
            }
            // Kompatibilitas: cache lama berkunci videoId polos — hanya dipakai
            // bila cocok dengan preferensi codec (jangan sajikan Opus saat AAC diminta)
            if let Some(info) = cache_get(vid).await {
                let cached_is_aac = info.itag == Some(140)
                    || info.itag == Some(141)
                    || info.codec.as_deref() == Some("AAC");
                if !prefer_aac || cached_is_aac {
                    return Ok(info);
                }
            }
        }
    } else if !force_refresh {
        // Kueri ytsearch: kunci dari string asli (tetap persisten)
        let key = cache_key(id_or_query, quality, prefer_aac);
        if let Some(info) = cache_get(&key).await {
            return Ok(info);
        }
    }

    if let Some(ref vid) = direct_video_id {
        println!(
            "[Rust-Resolver] Parallel race for videoId: {} (quality={}, aac={})",
            vid, quality, prefer_aac
        );
        // Silent retry 2x lintas client sebelum menyerah (0% auto-skip jaringan sesaat)
        for attempt in 0..=2u8 {
            if let Some(info) = race_clients(vid, quality, prefer_aac).await {
                let key = cache_key(vid, quality, prefer_aac);
                cache_put(&key, info.clone()).await;
                cache_put(vid, info.clone()).await;
                return Ok(info);
            }
            if attempt == 1 {
                clear_visitor_data().await;
            }
            if attempt < 2 {
                println!(
                    "[Rust-Resolver] Race attempt {} gagal untuk {}, silent retry…",
                    attempt + 1,
                    vid
                );
                tokio::time::sleep(Duration::from_millis(150)).await;
            }
        }
        println!(
            "[Rust-Resolver] All clients failed for {}, trying yt-dlp fallback...",
            vid
        );
        let key = cache_key(vid, quality, prefer_aac);
        if let Ok(info) = resolve_via_ytdlp(id_or_query, quality, prefer_aac, &key).await {
            return Ok(info);
        }
        return Err(format!("All InnerTube clients failed for {}", vid).into());
    }

    // Bukan videoId langsung (kueri pencarian): langsung ke yt-dlp
    let key = cache_key(id_or_query, quality, prefer_aac);
    resolve_via_ytdlp(id_or_query, quality, prefer_aac, &key).await
}
