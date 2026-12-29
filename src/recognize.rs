//! Pengenalan musik 5 detik (AudD) lewat backend RushTune.
//!
//! Frontend tidak lagi memanggil `api.audd.io` langsung (permintaan lintas-origin dari
//! WebView Android / halaman pratinjau diblokir CORS sehingga selalu "Failed to fetch").
//! Sekarang frontend mengirim rekaman base64 ke `/api/recognize` (same-origin), lalu modul
//! ini menyusun body `multipart/form-data` dan meneruskan hasil AudD apa adanya.
//! Body multipart disusun manual agar tidak perlu mengaktifkan fitur `multipart` reqwest.

use base64::Engine;
use serde_json::{json, Value};
use std::time::Duration;

const AUDD_URL: &str = "https://api.audd.io/";
const MAX_AUDIO_BYTES: usize = 2 * 1024 * 1024;
const AUDD_TIMEOUT_SECS: u64 = 25;

fn err_json(msg: &str, code: &str) -> Value {
    json!({ "ok": false, "error": msg, "error_code": code, "result": null })
}

fn sanitize_token(raw: &str) -> String {
    let cleaned: String = raw
        .trim()
        .chars()
        .filter(|c| !c.is_control() && !c.is_whitespace())
        .take(128)
        .collect();
    if cleaned.is_empty() {
        "test".to_string()
    } else {
        cleaned
    }
}

fn file_meta(mime_in: &str, name_in: &str, mode: &str) -> (String, String) {
    let mime = {
        let m = mime_in.split(';').next().unwrap_or("").trim().to_ascii_lowercase();
        if m.starts_with("audio/") || m == "video/webm" || m == "video/mp4" {
            m
        } else {
            String::new()
        }
    };
    let ext = if mime.contains("mp4") || mime.contains("m4a") || mime.contains("aac") {
        "m4a"
    } else if mime.contains("ogg") || mime.contains("opus") && mime.contains("ogg") {
        "ogg"
    } else if mime.contains("wav") {
        "wav"
    } else if mime.contains("mpeg") || mime.contains("mp3") {
        "mp3"
    } else if mime.contains("webm") {
        "webm"
    } else if mime.is_empty() {
        // WebView Android biasanya merekam `audio/webm` (Opus) bila tidak melaporkan mime.
        let lower = name_in.to_ascii_lowercase();
        if lower.ends_with(".m4a") || lower.ends_with(".mp4") {
            "m4a"
        } else if lower.ends_with(".ogg") {
            "ogg"
        } else if lower.ends_with(".wav") {
            "wav"
        } else if lower.ends_with(".mp3") {
            "mp3"
        } else {
            "webm"
        }
    } else {
        "webm"
    };
    let content_type = match ext {
        "m4a" => "audio/mp4",
        "ogg" => "audio/ogg",
        "wav" => "audio/wav",
        "mp3" => "audio/mpeg",
        _ => "audio/webm",
    };
    let prefix = if mode == "hum" { "hum" } else { "fingerprint" };
    (format!("{prefix}.{ext}"), content_type.to_string())
}

fn push_text_part(body: &mut Vec<u8>, boundary: &str, name: &str, value: &str) {
    body.extend_from_slice(format!("--{boundary}\r\n").as_bytes());
    body.extend_from_slice(
        format!("Content-Disposition: form-data; name=\"{name}\"\r\n\r\n").as_bytes(),
    );
    body.extend_from_slice(value.as_bytes());
    body.extend_from_slice(b"\r\n");
}

/// Bangun body multipart AudD: api_token, return, file, (mode hum → return=apple_music,spotify).
fn build_multipart(
    boundary: &str,
    token: &str,
    filename: &str,
    content_type: &str,
    audio: &[u8],
) -> Vec<u8> {
    let mut body = Vec::with_capacity(audio.len() + 512);
    push_text_part(&mut body, boundary, "api_token", token);
    push_text_part(&mut body, boundary, "return", "apple_music,spotify");
    push_text_part(&mut body, boundary, "timecode", "0");
    body.extend_from_slice(format!("--{boundary}\r\n").as_bytes());
    body.extend_from_slice(
        format!(
            "Content-Disposition: form-data; name=\"file\"; filename=\"{filename}\"\r\nContent-Type: {content_type}\r\n\r\n"
        )
        .as_bytes(),
    );
    body.extend_from_slice(audio);
    body.extend_from_slice(b"\r\n");
    body.extend_from_slice(format!("--{boundary}--\r\n").as_bytes());
    body
}

/// Tangani permintaan `POST /api/recognize` (JSON body dari frontend).
/// Body: `{ "audio_base64": "...", "mime": "audio/webm", "mode": "fingerprint"|"hum", "token": "..." }`.
/// Hasil: `{ ok, result, error, error_code, needs_token }` (selalu HTTP 200 agar mudah dibaca UI).
pub async fn recognize(client: &reqwest::Client, body_str: &str) -> Value {
    let parsed: Value = match serde_json::from_str(body_str.trim()) {
        Ok(v) => v,
        Err(_) => return err_json("Data rekaman tidak valid.", "bad_request"),
    };
    let b64_raw = parsed
        .get("audio_base64")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim();
    if b64_raw.is_empty() {
        return err_json("Tidak ada rekaman yang dikirim.", "empty_audio");
    }
    // Buang prefix data URL bila ada ("data:audio/webm;base64,....").
    let b64 = b64_raw
        .rsplit_once(";base64,")
        .map(|(_, rest)| rest)
        .unwrap_or(b64_raw);
    let audio = match base64::engine::general_purpose::STANDARD.decode(b64.as_bytes()) {
        Ok(bytes) => bytes,
        Err(_) => return err_json("Rekaman tidak dapat dibaca (base64 rusak).", "bad_audio"),
    };
    if audio.is_empty() {
        return err_json("Rekaman kosong.", "empty_audio");
    }
    if audio.len() > MAX_AUDIO_BYTES {
        return err_json("Rekaman terlalu besar (maksimal 2 MB).", "too_large");
    }

    let mode = parsed.get("mode").and_then(|v| v.as_str()).unwrap_or("fingerprint");
    let token_raw = parsed.get("token").and_then(|v| v.as_str()).unwrap_or("");
    let token = sanitize_token(token_raw);
    let using_demo_token = token == "test";
    let mime_in = parsed.get("mime").and_then(|v| v.as_str()).unwrap_or("");
    let name_in = parsed.get("filename").and_then(|v| v.as_str()).unwrap_or("");
    let (filename, content_type) = file_meta(mime_in, name_in, mode);

    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let boundary = format!("----RushTuneBoundary{nanos:x}");
    let body = build_multipart(&boundary, &token, &filename, &content_type, &audio);

    let resp = match client
        .post(AUDD_URL)
        .header(
            reqwest::header::CONTENT_TYPE,
            format!("multipart/form-data; boundary={boundary}"),
        )
        .timeout(Duration::from_secs(AUDD_TIMEOUT_SECS))
        .body(body)
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) => {
            return json!({
                "ok": false,
                "error": format!("Gagal menghubungi layanan deteksi: {}", e.without_url()),
                "error_code": "network",
                "result": null
            });
        }
    };

    let status = resp.status();
    if !status.is_success() {
        return json!({
            "ok": false,
            "error": format!("Layanan deteksi mengembalikan HTTP {}", status.as_u16()),
            "error_code": "provider_http",
            "result": null
        });
    }
    let text = match resp.text().await {
        Ok(t) => t,
        Err(_) => return err_json("Respons layanan deteksi tidak dapat dibaca.", "provider_body"),
    };
    let data: Value = match serde_json::from_str(text.trim()) {
        Ok(v) => v,
        Err(_) => {
            return json!({
                "ok": false,
                "error": "Respons layanan deteksi tidak dikenali.",
                "error_code": "provider_format",
                "result": null
            });
        }
    };

    let provider_status = data.get("status").and_then(|v| v.as_str()).unwrap_or("");
    if provider_status == "error" {
        let err_obj = data.get("error").cloned().unwrap_or(Value::Null);
        let code = err_obj
            .get("error_code")
            .map(|v| match v {
                Value::String(s) => s.clone(),
                other => other.to_string(),
            })
            .unwrap_or_default();
        let msg = err_obj
            .get("error_message")
            .and_then(|v| v.as_str())
            .unwrap_or("Layanan deteksi menolak permintaan.")
            .to_string();
        let lower = format!("{code} {msg}").to_ascii_lowercase();
        let needs_token = lower.contains("token")
            || lower.contains("limit")
            || lower.contains("quota")
            || lower.contains("unauthorized");
        return json!({
            "ok": false,
            "error": msg,
            "error_code": code,
            "needs_token": needs_token,
            "using_demo_token": using_demo_token,
            "result": null
        });
    }

    let result = data.get("result").cloned().unwrap_or(Value::Null);
    json!({
        "ok": true,
        "result": if result.is_null() { Value::Null } else { result },
        "using_demo_token": using_demo_token
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn multipart_contains_boundary_and_audio() {
        let body = build_multipart("B123", "tok", "fingerprint.webm", "audio/webm", &[1, 2, 3, 4]);
        let text = String::from_utf8_lossy(&body);
        assert!(text.contains("name=\"api_token\"\r\n\r\ntok\r\n"));
        assert!(text.contains("name=\"file\"; filename=\"fingerprint.webm\""));
        assert!(text.ends_with("--B123--\r\n"));
    }

    #[test]
    fn file_meta_guesses_extension_from_mime() {
        assert_eq!(file_meta("audio/mp4;codecs=mp4a.40.2", "", "fingerprint").0, "fingerprint.m4a");
        assert_eq!(file_meta("", "", "hum").0, "hum.webm");
        assert_eq!(file_meta("audio/ogg; codecs=opus", "", "hum").1, "audio/ogg");
    }

    #[test]
    fn empty_token_falls_back_to_demo() {
        assert_eq!(sanitize_token("  "), "test");
        assert_eq!(sanitize_token(" abc123 "), "abc123");
    }
}
