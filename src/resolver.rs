use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::process::Stdio;
use std::sync::OnceLock;
use std::time::{Duration, Instant};
use tokio::process::Command;
use tokio::sync::RwLock;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Serialize, Deserialize)]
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
}

fn get_stream_cache() -> &'static RwLock<HashMap<String, (StreamInfo, Instant)>> {
    static CACHE: OnceLock<RwLock<HashMap<String, (StreamInfo, Instant)>>> = OnceLock::new();
    CACHE.get_or_init(|| RwLock::new(HashMap::new()))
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

async fn resolve_native(
    client: &reqwest::Client,
    video_id: &str,
) -> Result<StreamInfo, Box<dyn std::error::Error + Send + Sync>> {
    let visitor_data = get_visitor_data(client).await;

    let payload = serde_json::json!({
        "context": {
            "client": {
                "clientName": "VISIONOS",
                "clientVersion": "1.02",
                "deviceMake": "Apple",
                "deviceModel": "RealityDevice17,1",
                "osName": "visionOS",
                "osVersion": "26.5.23O471",
                "hl": "en",
                "timeZone": "UTC",
                "utcOffsetMinutes": 0
            }
        },
        "videoId": video_id,
        "playbackContext": {
            "contentPlaybackContext": {
                "html5Preference": "HTML5_PREF_WANTS"
            }
        },
        "contentCheckOk": true,
        "racyCheckOk": true
    });

    let mut req = client
        .post("https://www.youtube.com/youtubei/v1/player")
        .header("Content-Type", "application/json")
        .header("X-YouTube-Client-Name", "101")
        .header("X-YouTube-Client-Version", "1.02")
        .header("Origin", "https://www.youtube.com")
        .header(
            "User-Agent",
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15",
        );

    if let Some(ref vd) = visitor_data {
        req = req.header("X-Goog-Visitor-Id", vd);
    }

    let resp = req.json(&payload).send().await?;
    let val: serde_json::Value = resp.json().await?;

    let adaptive = val
        .pointer("/streamingData/adaptiveFormats")
        .and_then(|v| v.as_array());

    if let Some(formats) = adaptive {
        let mut best_url = String::new();
        let mut max_bitrate: u64 = 0;
        let mut best_format: Option<String> = None;
        let mut duration_sec: u64 = 0;

        for f in formats {
            let mime = f.get("mimeType").and_then(|v| v.as_str()).unwrap_or("");
            if mime.starts_with("audio/") {
                if let Some(url) = f.get("url").and_then(|v| v.as_str()) {
                    let bitrate = f.get("bitrate").and_then(|v| v.as_u64()).unwrap_or(0);
                    if let Some(dur_ms) = f
                        .get("approxDurationMs")
                        .and_then(|v| v.as_str())
                        .and_then(|s| s.parse::<u64>().ok())
                    {
                        if dur_ms > 0 {
                            duration_sec = dur_ms / 1000;
                        }
                    }
                    if bitrate > max_bitrate {
                        max_bitrate = bitrate;
                        best_url = url.to_string();
                        best_format = if mime.contains("webm") {
                            Some("webm".to_string())
                        } else {
                            Some("m4a".to_string())
                        };
                    }
                }
            }
        }

        if duration_sec == 0 {
            if let Some(sec) = val
                .pointer("/videoDetails/lengthSeconds")
                .and_then(|v| v.as_str())
                .and_then(|s| s.parse::<u64>().ok())
            {
                duration_sec = sec;
            } else if let Some(sec_num) = val
                .pointer("/videoDetails/lengthSeconds")
                .and_then(|v| v.as_u64())
            {
                duration_sec = sec_num;
            }
        }

        if !best_url.is_empty() {
            let title = val
                .pointer("/videoDetails/title")
                .and_then(|v| v.as_str())
                .unwrap_or("Track")
                .to_string();
            let artist = val
                .pointer("/videoDetails/author")
                .and_then(|v| v.as_str())
                .unwrap_or("Artist")
                .to_string();
            let thumb = format!("https://i.ytimg.com/vi/{}/maxresdefault.jpg", video_id);

            return Ok(StreamInfo {
                id: video_id.to_string(),
                title,
                artist,
                duration: duration_sec,
                stream_url: best_url,
                thumbnail: thumb,
                bitrate: Some(max_bitrate as f64 / 1000.0),
                format: best_format,
            });
        }
    }

    Err("No adaptive audio format found in YouTube response".into())
}

async fn resolve_native_ios(
    client: &reqwest::Client,
    video_id: &str,
) -> Result<StreamInfo, Box<dyn std::error::Error + Send + Sync>> {
    let payload = serde_json::json!({
        "context": {
            "client": {
                "clientName": "IOS",
                "clientVersion": "19.29.1",
                "deviceMake": "Apple",
                "deviceModel": "iPhone16,2",
                "osName": "iPhone",
                "osVersion": "17.5.1.21F90",
                "hl": "en",
                "gl": "US"
            }
        },
        "videoId": video_id,
        "contentCheckOk": true,
        "racyCheckOk": true
    });

    let resp = client
        .post("https://www.youtube.com/youtubei/v1/player")
        .header("Content-Type", "application/json")
        .header("X-YouTube-Client-Name", "5")
        .header("X-YouTube-Client-Version", "19.29.1")
        .header(
            "User-Agent",
            "com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X)",
        )
        .json(&payload)
        .send()
        .await?;

    let val: serde_json::Value = resp.json().await?;
    let adaptive = val
        .pointer("/streamingData/adaptiveFormats")
        .and_then(|v| v.as_array())
        .ok_or("No adaptiveFormats in IOS response")?;

    let mut best_url = String::new();
    let mut max_bitrate: u64 = 0;
    let mut best_format: Option<String> = None;
    let mut duration_sec: u64 = val
        .pointer("/videoDetails/lengthSeconds")
        .and_then(|v| v.as_str())
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(0);

    for f in adaptive {
        let mime = f.get("mimeType").and_then(|v| v.as_str()).unwrap_or("");
        if mime.starts_with("audio/") {
            if let Some(url) = f.get("url").and_then(|v| v.as_str()) {
                let bitrate = f.get("bitrate").and_then(|v| v.as_u64()).unwrap_or(0);
                if duration_sec == 0 {
                    if let Some(dur_ms) = f
                        .get("approxDurationMs")
                        .and_then(|v| v.as_str())
                        .and_then(|s| s.parse::<u64>().ok())
                    {
                        duration_sec = dur_ms / 1000;
                    }
                }
                if bitrate > max_bitrate {
                    max_bitrate = bitrate;
                    best_url = url.to_string();
                    best_format = if mime.contains("webm") {
                        Some("webm".into())
                    } else {
                        Some("m4a".into())
                    };
                }
            }
        }
    }

    if best_url.is_empty() {
        return Err("No audio stream in IOS response".into());
    }

    Ok(StreamInfo {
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
        stream_url: best_url,
        thumbnail: format!("https://i.ytimg.com/vi/{}/maxresdefault.jpg", video_id),
        bitrate: Some(max_bitrate as f64 / 1000.0),
        format: best_format,
    })
}

pub async fn resolve_audio_stream_with_fallback(
    id_or_query: &str,
    title: &str,
    artist: &str,
) -> Result<StreamInfo, Box<dyn std::error::Error + Send + Sync>> {
    // 1. First attempt direct resolve
    let direct_res = resolve_audio_stream(id_or_query).await;

    // If direct result is valid and has audio stream, return immediately
    if let Ok(ref info) = direct_res {
        if !info.stream_url.is_empty() {
            return Ok(info.clone());
        }
    }

    // 2. If direct resolve failed or duration was suspiciously short (< 15s), try smart query fallback
    if !title.is_empty() {
        let fallback_query = if !artist.is_empty() {
            format!("ytsearch1:{} {} official audio", title, artist)
        } else {
            format!("ytsearch1:{} official audio", title)
        };
        println!("[Rust-Resolver] Fallback searching: {}", fallback_query);
        if let Ok(alt_info) = resolve_audio_stream(&fallback_query).await {
            if alt_info.duration >= 15 {
                return Ok(alt_info);
            }
        }
    }

    // Return direct result or its original error
    direct_res
}

pub async fn resolve_audio_stream(
    id_or_query: &str,
) -> Result<StreamInfo, Box<dyn std::error::Error + Send + Sync>> {
    let cache = get_stream_cache();
    {
        let r = cache.read().await;
        if let Some((info, time)) = r.get(id_or_query) {
            if time.elapsed() < Duration::from_secs(4 * 3600) {
                return Ok(info.clone());
            }
        }
    }

    let client = get_http_client();

    // Check if id_or_query is a direct 11-char video ID or youtube URL
    let direct_video_id =
        if id_or_query.len() == 11 && !id_or_query.contains(' ') && !id_or_query.contains('/') {
            Some(id_or_query.to_string())
        } else if id_or_query.contains("v=") {
            id_or_query
                .split("v=")
                .nth(1)
                .and_then(|s| s.split('&').next())
                .map(|s| s.to_string())
        } else if id_or_query.contains("youtu.be/") {
            id_or_query
                .split("youtu.be/")
                .nth(1)
                .and_then(|s| s.split('?').next())
                .map(|s| s.to_string())
        } else {
            None
        };

    if let Some(ref vid) = direct_video_id {
        println!(
            "[Rust-Resolver] Resolving stream natively for videoId: {}",
            vid
        );
        match resolve_native(client, vid).await {
            Ok(info) => {
                let mut w = cache.write().await;
                w.insert(id_or_query.to_string(), (info.clone(), Instant::now()));
                w.insert(vid.clone(), (info.clone(), Instant::now()));
                return Ok(info);
            }
            Err(e) => {
                println!(
                    "[Rust-Resolver] Native VISIONOS error ({}): {}, trying IOS native...",
                    vid, e
                );
                if let Ok(info) = resolve_native_ios(client, vid).await {
                    let mut w = cache.write().await;
                    w.insert(id_or_query.to_string(), (info.clone(), Instant::now()));
                    w.insert(vid.clone(), (info.clone(), Instant::now()));
                    return Ok(info);
                }
                println!(
                    "[Rust-Resolver] Native IOS also failed ({}), trying yt-dlp fallback...",
                    vid
                );
            }
        }
    }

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
            "bestaudio/best",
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
    };

    {
        let mut w = cache.write().await;
        w.insert(id_or_query.to_string(), (res.clone(), Instant::now()));
        if !id.is_empty() {
            w.insert(id, (res.clone(), Instant::now()));
        }
    }

    Ok(res)
}
