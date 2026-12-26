//! Integrasi Last.fm: tanda tangan API (MD5), penyimpanan kredensial di DB,
//! scrobble/now playing, dan statistik pengguna.
//!
//! API key & secret diisi sendiri oleh pengguna lewat UI dan TIDAK pernah
//! dikirim balik ke klien. Session key hanya tersimpan di database lokal.

use crate::db::DatabaseManager;
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};
use std::time::{SystemTime, UNIX_EPOCH};

const API_ROOT: &str = "https://ws.audioscrobbler.com/2.0/";
const KEY_API_KEY: &str = "lastfm:api_key";
const KEY_API_SECRET: &str = "lastfm:api_secret";
const KEY_SESSION: &str = "lastfm:session_key";
const KEY_USERNAME: &str = "lastfm:username";
const KEY_PENDING: &str = "lastfm:pending_token";

// ---------------------------------------------------------------------------
// MD5 (RFC 1321) - implementasi kecil tanpa crate eksternal.
// ---------------------------------------------------------------------------

const MD5_S: [u32; 64] = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9,
    14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15,
    21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const MD5_K: [u32; 64] = [
    0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
    0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
    0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
    0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
    0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
    0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
    0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
    0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391,
];

/// Hitung digest MD5 (16 byte) dari data apa pun.
pub fn md5(input: &[u8]) -> [u8; 16] {
    let mut msg = input.to_vec();
    let bit_len = (input.len() as u64).wrapping_mul(8);
    msg.push(0x80);
    while msg.len() % 64 != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_le_bytes());

    let mut a0: u32 = 0x67452301;
    let mut b0: u32 = 0xefcdab89;
    let mut c0: u32 = 0x98badcfe;
    let mut d0: u32 = 0x10325476;

    for chunk in msg.chunks_exact(64) {
        let mut m = [0u32; 16];
        for (i, w) in m.iter_mut().enumerate() {
            *w = u32::from_le_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        let (mut a, mut b, mut c, mut d) = (a0, b0, c0, d0);
        for i in 0..64 {
            let (f, g) = match i {
                0..=15 => ((b & c) | (!b & d), i),
                16..=31 => ((d & b) | (!d & c), (5 * i + 1) % 16),
                32..=47 => (b ^ c ^ d, (3 * i + 5) % 16),
                _ => (c ^ (b | !d), (7 * i) % 16),
            };
            let f = f
                .wrapping_add(a)
                .wrapping_add(MD5_K[i])
                .wrapping_add(m[g]);
            a = d;
            d = c;
            c = b;
            b = b.wrapping_add(f.rotate_left(MD5_S[i]));
        }
        a0 = a0.wrapping_add(a);
        b0 = b0.wrapping_add(b);
        c0 = c0.wrapping_add(c);
        d0 = d0.wrapping_add(d);
    }

    let mut out = [0u8; 16];
    out[0..4].copy_from_slice(&a0.to_le_bytes());
    out[4..8].copy_from_slice(&b0.to_le_bytes());
    out[8..12].copy_from_slice(&c0.to_le_bytes());
    out[12..16].copy_from_slice(&d0.to_le_bytes());
    out
}

/// MD5 dalam bentuk string heksadesimal huruf kecil.
pub fn md5_hex(input: &[u8]) -> String {
    let mut s = String::with_capacity(32);
    for b in md5(input) {
        s.push_str(&format!("{:02x}", b));
    }
    s
}

/// Tanda tangan API Last.fm: urutkan nama parameter, buang format/callback/api_sig
/// dan nilai kosong, gabungkan key+value lalu tambahkan secret dan hash MD5.
pub fn api_signature(params: &BTreeMap<String, String>, api_secret: &str) -> String {
    let mut buf = String::new();
    for (k, v) in params {
        if v.is_empty() {
            continue;
        }
        if matches!(k.as_str(), "format" | "callback" | "api_sig") {
            continue;
        }
        buf.push_str(k);
        buf.push_str(v);
    }
    buf.push_str(api_secret);
    md5_hex(buf.as_bytes())
}

// ---------------------------------------------------------------------------
// Helper HTTP
// ---------------------------------------------------------------------------

async fn call_lastfm(
    client: &reqwest::Client,
    mut params: BTreeMap<String, String>,
) -> Result<Value, (u16, String)> {
    params.insert("format".to_string(), "json".to_string());
    let pairs: Vec<(&str, &str)> = params
        .iter()
        .map(|(k, v)| (k.as_str(), v.as_str()))
        .collect();
    let resp = client
        .post(API_ROOT)
        .form(&pairs)
        .send()
        .await
        .map_err(|e| (502, format!("Tidak dapat menghubungi Last.fm: {}", e)))?;
    let http_code = resp.status().as_u16();
    let text = resp
        .text()
        .await
        .map_err(|e| (502, format!("Gagal membaca balasan Last.fm: {}", e)))?;
    let val: Value = serde_json::from_str(&text).map_err(|_| {
        (
            502,
            format!("Last.fm membalas HTTP {} bukan JSON yang valid", http_code),
        )
    })?;
    if let Some(err) = val.get("error") {
        let code = err.as_i64().unwrap_or(0);
        let msg = val
            .get("message")
            .and_then(|m| m.as_str())
            .unwrap_or("kesalahan tidak diketahui");
        let status = match code {
            4 | 9 | 13 | 14 | 29 => 401,
            _ => 400,
        };
        return Err((status, format!("Last.fm: {} (kode {})", msg, code)));
    }
    Ok(val)
}

async fn call_signed(
    client: &reqwest::Client,
    api_key: &str,
    api_secret: &str,
    mut params: BTreeMap<String, String>,
) -> Result<Value, (u16, String)> {
    params.insert("api_key".to_string(), api_key.to_string());
    let sig = api_signature(&params, api_secret);
    params.insert("api_sig".to_string(), sig);
    call_lastfm(client, params).await
}

fn is_hex32(s: &str) -> bool {
    s.len() == 32 && s.chars().all(|c| c.is_ascii_hexdigit())
}

fn read_creds(db: &DatabaseManager) -> Option<(String, String)> {
    let key = db.get_setting(KEY_API_KEY).ok().flatten()?;
    let secret = db.get_setting(KEY_API_SECRET).ok().flatten()?;
    if is_hex32(&key) && is_hex32(&secret) {
        Some((key, secret))
    } else {
        None
    }
}

fn read_session(db: &DatabaseManager) -> Option<(String, String)> {
    let sk = db.get_setting(KEY_SESSION).ok().flatten()?;
    let user = db.get_setting(KEY_USERNAME).ok().flatten()?;
    if sk.is_empty() || user.is_empty() {
        None
    } else {
        Some((sk, user))
    }
}

fn body_obj(body_str: &str) -> Value {
    serde_json::from_str::<Value>(body_str.trim())
        .ok()
        .filter(|v| v.is_object())
        .unwrap_or(Value::Null)
}

fn val_str(v: &Value, key: &str) -> Option<String> {
    match v.get(key) {
        Some(Value::String(s)) => {
            let t = s.trim();
            if t.is_empty() {
                None
            } else {
                Some(t.to_string())
            }
        }
        Some(Value::Number(n)) => Some(n.to_string()),
        _ => None,
    }
}

fn param_first(params: &HashMap<String, String>, keys: &[&str]) -> Option<String> {
    for k in keys {
        if let Some(v) = params.get(*k) {
            let t = v.trim();
            if !t.is_empty() {
                return Some(t.to_string());
            }
        }
    }
    None
}

fn body_or_param(
    body: &Value,
    params: &HashMap<String, String>,
    keys: &[&str],
) -> Option<String> {
    for k in keys {
        if let Some(v) = val_str(body, k) {
            return Some(v);
        }
    }
    param_first(params, keys)
}

fn num_from(v: &Value) -> u64 {
    match v {
        Value::Number(n) => n.as_u64().unwrap_or(0),
        Value::String(s) => s.trim().parse::<u64>().unwrap_or(0),
        _ => 0,
    }
}

fn num_json(v: &Value) -> Value {
    json!(num_from(v))
}

fn images(v: &Value) -> Vec<String> {
    v.get("image")
        .and_then(|i| i.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|img| img.get("#text").and_then(|t| t.as_str()))
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string())
                .collect()
        })
        .unwrap_or_default()
}

fn status_json(db: &DatabaseManager) -> Value {
    let configured = read_creds(db).is_some();
    let session = read_session(db);
    let pending = db
        .get_setting(KEY_PENDING)
        .ok()
        .flatten()
        .map(|s| !s.is_empty())
        .unwrap_or(false);
    json!({
        "ok": true,
        "configured": configured,
        "connected": session.is_some(),
        "username": session.map(|(_, u)| u),
        "pending": pending && configured,
    })
}

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn parse_limit(params: &HashMap<String, String>, default: usize, max: usize) -> usize {
    params
        .get("limit")
        .and_then(|s| s.trim().parse::<usize>().ok())
        .unwrap_or(default)
        .clamp(1, max)
}

fn parse_period(params: &HashMap<String, String>) -> &'static str {
    match params.get("period").map(|s| s.as_str()).unwrap_or("7day") {
        "overall" => "overall",
        "7day" => "7day",
        "1month" => "1month",
        "3month" => "3month",
        "6month" => "6month",
        "12month" => "12month",
        _ => "7day",
    }
}

fn valid_callback(cb: Option<&str>) -> String {
    const DEFAULT_CB: &str = "http://127.0.0.1:7180/lastfm-callback.html";
    if let Some(cb) = cb {
        let t = cb.trim();
        let ok = t.starts_with("http://127.0.0.1:") || t.starts_with("http://localhost:");
        if ok && !t.contains(char::is_whitespace) && t.len() <= 200 {
            return t.to_string();
        }
    }
    DEFAULT_CB.to_string()
}

/// Titik masuk semua route /api/lastfm/*. Pemanggil wajib memeriksa
/// security::account_access lebih dulu.
pub async fn handle_request(
    db: &DatabaseManager,
    client: &reqwest::Client,
    method: &str,
    path: &str,
    params: &HashMap<String, String>,
    body_str: &str,
) -> (u16, Value) {
    let body = body_obj(body_str);

    match path {
        "/api/lastfm/status" => (200, status_json(db)),

        "/api/lastfm/config" => {
            if method == "DELETE" {
                let _ = db.delete_setting(KEY_API_KEY);
                let _ = db.delete_setting(KEY_API_SECRET);
                let _ = db.delete_setting(KEY_SESSION);
                let _ = db.delete_setting(KEY_USERNAME);
                let _ = db.delete_setting(KEY_PENDING);
                return (200, status_json(db));
            }
            if method != "POST" {
                return (405, json!({ "ok": false, "error": "Gunakan POST atau DELETE" }));
            }
            let raw_key = body_or_param(&body, params, &["api_key", "apiKey", "key"]).unwrap_or_default();
            let raw_secret =
                body_or_param(&body, params, &["api_secret", "apiSecret", "secret"]).unwrap_or_default();
            let key = raw_key.trim().to_ascii_lowercase();
            let secret = raw_secret.trim().to_ascii_lowercase();
            if !is_hex32(&key) || !is_hex32(&secret) {
                return (
                    400,
                    json!({ "ok": false, "error": "API key dan API secret harus 32 karakter heksadesimal (0-9, a-f)" }),
                );
            }
            let old = read_creds(db);
            let changed = old.as_ref().map(|(k, s)| k != &key || s != &secret).unwrap_or(true);
            if let Err(e) = db.set_setting(KEY_API_KEY, &key) {
                return (500, json!({ "ok": false, "error": e.to_string() }));
            }
            if let Err(e) = db.set_setting(KEY_API_SECRET, &secret) {
                return (500, json!({ "ok": false, "error": e.to_string() }));
            }
            if changed {
                // Session key lama terikat pada key+secret lama.
                let _ = db.delete_setting(KEY_SESSION);
                let _ = db.delete_setting(KEY_USERNAME);
                let _ = db.delete_setting(KEY_PENDING);
            }
            (200, status_json(db))
        }

        "/api/lastfm/auth/start" => {
            if method != "POST" {
                return (405, json!({ "ok": false, "error": "Gunakan POST" }));
            }
            let (api_key, api_secret) = match read_creds(db) {
                Some(c) => c,
                None => {
                    return (
                        400,
                        json!({ "ok": false, "error": "Isi API key & API secret Last.fm terlebih dahulu" }),
                    )
                }
            };
            let mut p = BTreeMap::new();
            p.insert("method".to_string(), "auth.getToken".to_string());
            let val = match call_signed(client, &api_key, &api_secret, p).await {
                Ok(v) => v,
                Err((code, msg)) => return (code, json!({ "ok": false, "error": msg })),
            };
            let token = match val.get("token").and_then(|t| t.as_str()) {
                Some(t) if !t.is_empty() => t.to_string(),
                _ => {
                    return (
                        502,
                        json!({ "ok": false, "error": "Last.fm tidak memberikan token autentikasi" }),
                    )
                }
            };
            if let Err(e) = db.set_setting(KEY_PENDING, &token) {
                return (500, json!({ "ok": false, "error": e.to_string() }));
            }
            let cb = valid_callback(param_first(params, &["cb", "callback"]).as_deref());
            let url = format!(
                "https://www.last.fm/api/auth/?api_key={}&token={}&cb={}",
                api_key,
                token,
                urlencoding::encode(&cb)
            );
            (200, json!({ "ok": true, "token": token, "url": url }))
        }

        "/api/lastfm/auth/complete" => {
            if method != "POST" {
                return (405, json!({ "ok": false, "error": "Gunakan POST" }));
            }
            let (api_key, api_secret) = match read_creds(db) {
                Some(c) => c,
                None => {
                    return (
                        400,
                        json!({ "ok": false, "error": "API key & API secret Last.fm belum diatur" }),
                    )
                }
            };
            let pending = db.get_setting(KEY_PENDING).ok().flatten().filter(|s| !s.is_empty());
            let token = match body_or_param(&body, params, &["token"]) {
                Some(t) => t,
                None => match pending.clone() {
                    Some(t) => t,
                    None => {
                        return (
                            400,
                            json!({ "ok": false, "error": "Belum ada proses autentikasi. Mulai dari tombol Hubungkan." }),
                        )
                    }
                },
            };
            if let Some(p) = &pending {
                if p != &token {
                    return (
                        400,
                        json!({ "ok": false, "error": "Token tidak cocok dengan sesi autentikasi yang sedang berjalan" }),
                    );
                }
            }
            let mut p = BTreeMap::new();
            p.insert("method".to_string(), "auth.getSession".to_string());
            p.insert("token".to_string(), token);
            let val = match call_signed(client, &api_key, &api_secret, p).await {
                Ok(v) => v,
                Err((code, msg)) => return (code, json!({ "ok": false, "error": msg })),
            };
            let session = val.get("session");
            let key = session
                .and_then(|s| s.get("key"))
                .and_then(|k| k.as_str())
                .unwrap_or("");
            let name = session
                .and_then(|s| s.get("name"))
                .and_then(|n| n.as_str())
                .unwrap_or("");
            if key.is_empty() || name.is_empty() {
                return (
                    502,
                    json!({ "ok": false, "error": "Last.fm tidak mengembalikan session key" }),
                );
            }
            if let Err(e) = db.set_setting(KEY_SESSION, key) {
                return (500, json!({ "ok": false, "error": e.to_string() }));
            }
            if let Err(e) = db.set_setting(KEY_USERNAME, name) {
                return (500, json!({ "ok": false, "error": e.to_string() }));
            }
            let _ = db.delete_setting(KEY_PENDING);
            (200, json!({ "ok": true, "username": name, "connected": true }))
        }

        "/api/lastfm/disconnect" => {
            if method != "POST" && method != "DELETE" {
                return (405, json!({ "ok": false, "error": "Gunakan POST" }));
            }
            let _ = db.delete_setting(KEY_SESSION);
            let _ = db.delete_setting(KEY_USERNAME);
            let _ = db.delete_setting(KEY_PENDING);
            (200, json!({ "ok": true, "connected": false }))
        }

        "/api/lastfm/scrobble" => {
            if method != "POST" {
                return (405, json!({ "ok": false, "error": "Gunakan POST" }));
            }
            let (api_key, api_secret) = match read_creds(db) {
                Some(c) => c,
                None => return (400, json!({ "ok": false, "error": "API key & API secret Last.fm belum diatur" })),
            };
            let (sk, _user) = match read_session(db) {
                Some(s) => s,
                None => return (401, json!({ "ok": false, "error": "Belum terhubung ke akun Last.fm" })),
            };
            let track = body.get("track").filter(|t| t.is_object()).unwrap_or(&body);
            let artist = val_str(track, "artist").or_else(|| val_str(&body, "artist"));
            let title = val_str(track, "track")
                .or_else(|| val_str(track, "title"))
                .or_else(|| val_str(track, "name"))
                .or_else(|| val_str(&body, "track"))
                .or_else(|| val_str(&body, "title"));
            let (artist, title) = match (artist, title) {
                (Some(a), Some(t)) => (a, t),
                _ => return (400, json!({ "ok": false, "error": "track.artist dan track.track wajib diisi" })),
            };
            let timestamp = val_str(track, "timestamp")
                .or_else(|| val_str(&body, "timestamp"))
                .and_then(|s| s.parse::<u64>().ok())
                .unwrap_or_else(now_unix);
            let album = val_str(track, "album").or_else(|| val_str(&body, "album"));
            let mut p = BTreeMap::new();
            p.insert("method".to_string(), "track.scrobble".to_string());
            p.insert("sk".to_string(), sk);
            p.insert("artist[0]".to_string(), artist);
            p.insert("track[0]".to_string(), title);
            p.insert("timestamp[0]".to_string(), timestamp.to_string());
            if let Some(a) = album.filter(|a| !a.is_empty()) {
                p.insert("album[0]".to_string(), a);
            }
            let val = match call_signed(client, &api_key, &api_secret, p).await {
                Ok(v) => v,
                Err((code, msg)) => return (code, json!({ "ok": false, "error": msg })),
            };
            let attr = val.pointer("/scrobbles/@attr");
            let accepted = attr.map(|a| num_from(a.get("accepted").unwrap_or(&Value::Null))).unwrap_or(0);
            let ignored = attr.map(|a| num_from(a.get("ignored").unwrap_or(&Value::Null))).unwrap_or(0);
            (200, json!({ "ok": true, "accepted": accepted, "ignored": ignored }))
        }

        "/api/lastfm/nowplaying" => {
            if method != "POST" {
                return (405, json!({ "ok": false, "error": "Gunakan POST" }));
            }
            let (api_key, api_secret) = match read_creds(db) {
                Some(c) => c,
                None => return (400, json!({ "ok": false, "error": "API key & API secret Last.fm belum diatur" })),
            };
            let (sk, _user) = match read_session(db) {
                Some(s) => s,
                None => return (401, json!({ "ok": false, "error": "Belum terhubung ke akun Last.fm" })),
            };
            let track = body.get("track").filter(|t| t.is_object()).unwrap_or(&body);
            let artist = val_str(track, "artist").or_else(|| val_str(&body, "artist"));
            let title = val_str(track, "track")
                .or_else(|| val_str(track, "title"))
                .or_else(|| val_str(track, "name"))
                .or_else(|| val_str(&body, "track"))
                .or_else(|| val_str(&body, "title"));
            let (artist, title) = match (artist, title) {
                (Some(a), Some(t)) => (a, t),
                _ => return (400, json!({ "ok": false, "error": "track.artist dan track.track wajib diisi" })),
            };
            let mut p = BTreeMap::new();
            p.insert("method".to_string(), "track.updateNowPlaying".to_string());
            p.insert("sk".to_string(), sk);
            p.insert("artist".to_string(), artist);
            p.insert("track".to_string(), title);
            if let Some(a) = val_str(track, "album").or_else(|| val_str(&body, "album")) {
                p.insert("album".to_string(), a);
            }
            if let Some(d) = val_str(track, "duration").or_else(|| val_str(&body, "duration")) {
                if let Ok(n) = d.parse::<u64>() {
                    if n > 0 {
                        p.insert("duration".to_string(), n.to_string());
                    }
                }
            }
            match call_signed(client, &api_key, &api_secret, p).await {
                Ok(_) => (200, json!({ "ok": true })),
                Err((code, msg)) => (code, json!({ "ok": false, "error": msg })),
            }
        }

        "/api/lastfm/user-info" => {
            if method != "GET" {
                return (405, json!({ "ok": false, "error": "Gunakan GET" }));
            }
            let (api_key, _secret) = match read_creds(db) {
                Some(c) => c,
                None => return (400, json!({ "ok": false, "error": "API key Last.fm belum diatur" })),
            };
            let user = param_first(params, &["user"])
                .or_else(|| read_session(db).map(|(_, u)| u));
            let user = match user {
                Some(u) => u,
                None => return (400, json!({ "ok": false, "error": "Parameter user wajib diisi" })),
            };
            let mut p = BTreeMap::new();
            p.insert("method".to_string(), "user.getInfo".to_string());
            p.insert("api_key".to_string(), api_key);
            p.insert("user".to_string(), user);
            let val = match call_lastfm(client, p).await {
                Ok(v) => v,
                Err((code, msg)) => return (code, json!({ "ok": false, "error": msg })),
            };
            let u = val.get("user").cloned().unwrap_or(Value::Null);
            let name = u.get("name").and_then(|v| v.as_str()).unwrap_or("");
            if name.is_empty() {
                return (502, json!({ "ok": false, "error": "Last.fm tidak mengembalikan profil pengguna" }));
            }
            (
                200,
                json!({
                    "ok": true,
                    "name": name,
                    "realname": u.get("realname").and_then(|v| v.as_str()).unwrap_or(""),
                    "playcount": num_json(u.get("playcount").unwrap_or(&Value::Null)),
                    "artist_count": num_json(u.get("artist_count").unwrap_or(&Value::Null)),
                    "track_count": num_json(u.get("track_count").unwrap_or(&Value::Null)),
                    "album_count": num_json(u.get("album_count").unwrap_or(&Value::Null)),
                    "country": u.get("country").and_then(|v| v.as_str()).unwrap_or(""),
                    "image": images(&u),
                }),
            )
        }

        "/api/lastfm/recent-tracks" => {
            if method != "GET" {
                return (405, json!({ "ok": false, "error": "Gunakan GET" }));
            }
            let (api_key, _secret) = match read_creds(db) {
                Some(c) => c,
                None => return (400, json!({ "ok": false, "error": "API key Last.fm belum diatur" })),
            };
            let user = param_first(params, &["user"])
                .or_else(|| read_session(db).map(|(_, u)| u));
            let user = match user {
                Some(u) => u,
                None => return (400, json!({ "ok": false, "error": "Parameter user wajib diisi" })),
            };
            let mut p = BTreeMap::new();
            p.insert("method".to_string(), "user.getRecentTracks".to_string());
            p.insert("api_key".to_string(), api_key);
            p.insert("user".to_string(), user);
            p.insert("limit".to_string(), parse_limit(params, 10, 50).to_string());
            let val = match call_lastfm(client, p).await {
                Ok(v) => v,
                Err((code, msg)) => return (code, json!({ "ok": false, "error": msg })),
            };
            let raw = val
                .pointer("/recenttracks/track")
                .and_then(|t| t.as_array())
                .cloned()
                .unwrap_or_default();
            let tracks: Vec<Value> = raw
                .iter()
                .map(|t| {
                    let artist_name = t
                        .get("artist")
                        .and_then(|a| a.get("#text").or(Some(a)))
                        .and_then(|a| a.as_str())
                        .unwrap_or("")
                        .to_string();
                    let album_name = t
                        .get("album")
                        .and_then(|a| a.get("#text").or(Some(a)))
                        .and_then(|a| a.as_str())
                        .unwrap_or("")
                        .to_string();
                    let now_playing = t.get("@attr").and_then(|a| a.get("nowplaying")).and_then(|n| n.as_str()) == Some("true");
                    json!({
                        "name": t.get("name").and_then(|v| v.as_str()).unwrap_or(""),
                        "artist": { "#text": artist_name },
                        "album": { "#text": album_name },
                        "image": images(t),
                        "nowplaying": now_playing,
                        "date": t.get("date").cloned().unwrap_or(Value::Null),
                    })
                })
                .collect();
            (200, json!({ "ok": true, "track": tracks }))
        }

        "/api/lastfm/top-artists" => {
            if method != "GET" {
                return (405, json!({ "ok": false, "error": "Gunakan GET" }));
            }
            let (api_key, _secret) = match read_creds(db) {
                Some(c) => c,
                None => return (400, json!({ "ok": false, "error": "API key Last.fm belum diatur" })),
            };
            let user = param_first(params, &["user"])
                .or_else(|| read_session(db).map(|(_, u)| u));
            let user = match user {
                Some(u) => u,
                None => return (400, json!({ "ok": false, "error": "Parameter user wajib diisi" })),
            };
            let mut p = BTreeMap::new();
            p.insert("method".to_string(), "user.getTopArtists".to_string());
            p.insert("api_key".to_string(), api_key);
            p.insert("user".to_string(), user);
            p.insert("period".to_string(), parse_period(params).to_string());
            p.insert("limit".to_string(), parse_limit(params, 10, 50).to_string());
            let val = match call_lastfm(client, p).await {
                Ok(v) => v,
                Err((code, msg)) => return (code, json!({ "ok": false, "error": msg })),
            };
            let raw = val
                .pointer("/topartists/artist")
                .and_then(|t| t.as_array())
                .cloned()
                .unwrap_or_default();
            let artists: Vec<Value> = raw
                .iter()
                .map(|a| {
                    json!({
                        "name": a.get("name").and_then(|v| v.as_str()).unwrap_or(""),
                        "playcount": num_json(a.get("playcount").unwrap_or(&Value::Null)),
                        "image": images(a),
                    })
                })
                .collect();
            (200, json!({ "ok": true, "artist": artists }))
        }

        "/api/lastfm/top-tracks" => {
            if method != "GET" {
                return (405, json!({ "ok": false, "error": "Gunakan GET" }));
            }
            let (api_key, _secret) = match read_creds(db) {
                Some(c) => c,
                None => return (400, json!({ "ok": false, "error": "API key Last.fm belum diatur" })),
            };
            let user = param_first(params, &["user"])
                .or_else(|| read_session(db).map(|(_, u)| u));
            let user = match user {
                Some(u) => u,
                None => return (400, json!({ "ok": false, "error": "Parameter user wajib diisi" })),
            };
            let mut p = BTreeMap::new();
            p.insert("method".to_string(), "user.getTopTracks".to_string());
            p.insert("api_key".to_string(), api_key);
            p.insert("user".to_string(), user);
            p.insert("period".to_string(), parse_period(params).to_string());
            p.insert("limit".to_string(), parse_limit(params, 10, 50).to_string());
            let val = match call_lastfm(client, p).await {
                Ok(v) => v,
                Err((code, msg)) => return (code, json!({ "ok": false, "error": msg })),
            };
            let raw = val
                .pointer("/toptracks/track")
                .and_then(|t| t.as_array())
                .cloned()
                .unwrap_or_default();
            let tracks: Vec<Value> = raw
                .iter()
                .map(|t| {
                    let artist_name = t
                        .get("artist")
                        .and_then(|a| a.get("name").or(Some(a)))
                        .and_then(|a| a.as_str())
                        .unwrap_or("");
                    json!({
                        "name": t.get("name").and_then(|v| v.as_str()).unwrap_or(""),
                        "artist": { "name": artist_name },
                        "playcount": num_json(t.get("playcount").unwrap_or(&Value::Null)),
                        "image": images(t),
                    })
                })
                .collect();
            (200, json!({ "ok": true, "track": tracks }))
        }

        _ => (404, json!({ "ok": false, "error": "Endpoint Last.fm tidak ditemukan" })),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn md5_known_vectors() {
        assert_eq!(md5_hex(b""), "d41d8cd98f00b204e9800998ecf8427e");
        assert_eq!(md5_hex(b"a"), "0cc175b9c0f1b6a831c399e269772661");
        assert_eq!(md5_hex(b"abc"), "900150983cd24fb0d6963f7d28e17f72");
        assert_eq!(
            md5_hex(b"message digest"),
            "f96b697d7cb7938d525a2f31aaf161d0"
        );
        assert_eq!(
            md5_hex(b"The quick brown fox jumps over the lazy dog"),
            "9e107d9d372bb6826bd81d3542a419d6"
        );
        assert_eq!(
            md5_hex(b"12345678901234567890123456789012345678901234567890123456789012345678901234567890"),
            "57edf4a22be3c955ac49da2e2107b67a"
        );
    }

    #[test]
    fn signature_ignores_format_callback_and_sorts() {
        let mut p = BTreeMap::new();
        p.insert("method".to_string(), "auth.getToken".to_string());
        p.insert("api_key".to_string(), "abc123".to_string());
        p.insert("format".to_string(), "json".to_string());
        p.insert("callback".to_string(), "http://127.0.0.1/lastfm-callback.html".to_string());
        assert_eq!(api_signature(&p, "s3cr3t"), "e8e6d2d54c34e0a9ca296798d9d0525a");
    }

    #[test]
    fn signature_scrobble_sorted() {
        let mut p = BTreeMap::new();
        p.insert("method".to_string(), "track.scrobble".to_string());
        p.insert("api_key".to_string(), "abc123".to_string());
        p.insert("artist".to_string(), "Artist".to_string());
        p.insert("track".to_string(), "Song".to_string());
        p.insert("timestamp".to_string(), "1700000000".to_string());
        p.insert("sk".to_string(), "xyz".to_string());
        assert_eq!(api_signature(&p, "S3cr3t!"), "0c0cd9636c630106f61d3f003312048d");
    }

    #[test]
    fn hex32_validation() {
        assert!(is_hex32("0123456789abcdef0123456789abcdef"));
        assert!(!is_hex32("0123456789abcdef0123456789abcde"));
        assert!(!is_hex32("zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz"));
    }

    #[test]
    fn callback_validation() {
        assert_eq!(
            valid_callback(Some("http://127.0.0.1:7180/lastfm-callback.html")),
            "http://127.0.0.1:7180/lastfm-callback.html"
        );
        assert_eq!(
            valid_callback(Some("https://evil.example/cb")),
            "http://127.0.0.1:7180/lastfm-callback.html"
        );
        assert_eq!(
            valid_callback(Some("http://localhost:1420/x y")),
            "http://127.0.0.1:7180/lastfm-callback.html"
        );
    }
}
