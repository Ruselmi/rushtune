//! Fitur tambahan engine: sinkronisasi lirik manual ke database (sync-cloud)
//! dan endpoint diagnostics yang aman (tanpa data sensitif).

use crate::db::DatabaseManager;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::OnceLock;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

static START: OnceLock<Instant> = OnceLock::new();

pub const MAX_SYNC_ENTRIES: usize = 500;
pub const MAX_SYNC_BYTES: usize = 3 * 1024 * 1024;
const PREFIX: &str = "lyrics_cloud:";

pub fn uptime_secs() -> u64 {
    START.get_or_init(Instant::now).elapsed().as_secs()
}

/// Validasi syncId: hanya huruf, angka, '_' dan '-', panjang 1..=48.
/// String kosong berarti "default"; karakter lain ditolak.
pub fn sanitize_sync_id(raw: &str) -> Result<String, &'static str> {
    let t = raw.trim();
    if t.is_empty() {
        return Ok("default".to_string());
    }
    if t.len() > 48 {
        return Err("syncId maksimal 48 karakter");
    }
    if !t
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return Err("syncId hanya boleh berisi huruf, angka, '_' atau '-'");
    }
    Ok(t.to_string())
}

/// Validasi peta lirik manual: objek string->string, maks 500 entri & 3 MB.
pub fn validate_lyrics_map(v: &Value) -> Result<serde_json::Map<String, Value>, String> {
    let obj = v
        .as_object()
        .ok_or_else(|| "lyrics harus berupa objek (peta id lagu -> lirik)".to_string())?;
    if obj.len() > MAX_SYNC_ENTRIES {
        return Err(format!(
            "Terlalu banyak entri lirik ({}); maksimal {}",
            obj.len(),
            MAX_SYNC_ENTRIES
        ));
    }
    let mut clean = serde_json::Map::new();
    let mut total = 0usize;
    for (k, val) in obj {
        if k.is_empty() || k.len() > 200 {
            return Err("Kunci lirik tidak valid (panjang 1-200 karakter)".to_string());
        }
        let s = match val {
            Value::String(s) => s.clone(),
            _ => return Err("Nilai lirik harus berupa string".to_string()),
        };
        total += k.len() + s.len();
        if total > MAX_SYNC_BYTES {
            return Err(format!(
                "Total ukuran lirik melebihi batas {} MB",
                MAX_SYNC_BYTES / (1024 * 1024)
            ));
        }
        clean.insert(k.clone(), Value::String(s));
    }
    Ok(clean)
}

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Handler /api/lyrics/sync-cloud. Data disimpan di tabel settings database
/// engine ini (bukan layanan cloud eksternal).
pub fn sync_cloud(
    db: &DatabaseManager,
    method: &str,
    params: &HashMap<String, String>,
    body_str: &str,
) -> (u16, Value) {
    let body: Value = serde_json::from_str::<Value>(body_str.trim())
        .ok()
        .filter(|v| v.is_object())
        .unwrap_or(Value::Null);

    let raw_id = body
        .get("syncId")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .or_else(|| params.get("syncId").cloned())
        .unwrap_or_default();
    let sync_id = match sanitize_sync_id(&raw_id) {
        Ok(id) => id,
        Err(e) => return (400, json!({ "ok": false, "error": e })),
    };
    let key = format!("{}{}", PREFIX, sync_id);

    match method {
        "GET" => match db.get_setting(&key) {
            Ok(Some(raw)) => match serde_json::from_str::<Value>(&raw) {
                Ok(stored) => {
                    let lyrics = stored.get("lyrics").cloned().unwrap_or_else(|| json!({}));
                    let updated_at = stored.get("updated_at").cloned().unwrap_or(Value::Null);
                    (
                        200,
                        json!({
                            "ok": true,
                            "syncId": sync_id,
                            "lyrics": lyrics,
                            "updated_at": updated_at,
                            "count": lyrics.as_object().map(|o| o.len()).unwrap_or(0),
                        }),
                    )
                }
                Err(_) => (
                    200,
                    json!({ "ok": true, "syncId": sync_id, "lyrics": {}, "updated_at": null, "count": 0 }),
                ),
            },
            Ok(None) => (
                200,
                json!({ "ok": true, "syncId": sync_id, "lyrics": {}, "updated_at": null, "count": 0 }),
            ),
            Err(e) => (500, json!({ "ok": false, "error": e.to_string() })),
        },
        "POST" => {
            let lyrics_val = match body.get("lyrics") {
                Some(v) => v,
                None => return (400, json!({ "ok": false, "error": "Field lyrics wajib diisi" })),
            };
            let clean = match validate_lyrics_map(lyrics_val) {
                Ok(m) => m,
                Err(e) => return (400, json!({ "ok": false, "error": e })),
            };
            let count = clean.len();
            let updated_at = now_unix();
            let stored = match serde_json::to_string(&json!({
                "lyrics": Value::Object(clean),
                "updated_at": updated_at,
            })) {
                Ok(s) => s,
                Err(e) => return (500, json!({ "ok": false, "error": e.to_string() })),
            };
            if stored.len() > MAX_SYNC_BYTES {
                return (
                    413,
                    json!({ "ok": false, "error": "Total ukuran lirik melebihi batas 3 MB" }),
                );
            }
            match db.set_setting(&key, &stored) {
                Ok(()) => (
                    200,
                    json!({ "ok": true, "syncId": sync_id, "count": count, "updated_at": updated_at }),
                ),
                Err(e) => (500, json!({ "ok": false, "error": e.to_string() })),
            }
        }
        "DELETE" => match db.delete_setting(&key) {
            Ok(()) => (200, json!({ "ok": true, "syncId": sync_id, "deleted": true })),
            Err(e) => (500, json!({ "ok": false, "error": e.to_string() })),
        },
        _ => (405, json!({ "ok": false, "error": "Gunakan GET, POST, atau DELETE" })),
    }
}

/// Handler /api/diagnostics: informasi umum aplikasi & statistik database
/// tanpa kredensial, cookie, path pengguna, atau data pribadi.
pub fn diagnostics(db: &DatabaseManager) -> (u16, Value) {
    match db.get_stats() {
        Ok(stats) => (
            200,
            json!({
                "ok": true,
                "app": "Rushtify",
                "version": env!("CARGO_PKG_VERSION"),
                "platform": std::env::consts::OS,
                "uptime_secs": uptime_secs(),
                "db": {
                    "total_favorites": stats.total_favorites,
                    "total_playlists": stats.total_playlists,
                    "total_history": stats.total_history,
                },
                "features": {
                    "smart_playlist": true,
                    "lastfm": true,
                    "lyrics_sync": true,
                },
            }),
        ),
        Err(e) => (500, json!({ "ok": false, "error": e.to_string() })),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sync_id_validation() {
        assert_eq!(sanitize_sync_id("").unwrap(), "default");
        assert_eq!(sanitize_sync_id("  ").unwrap(), "default");
        assert_eq!(sanitize_sync_id("hp_rumah-01").unwrap(), "hp_rumah-01");
        assert!(sanitize_sync_id("a b").is_err());
        assert!(sanitize_sync_id("../../etc").is_err());
        assert!(sanitize_sync_id(&"x".repeat(49)).is_err());
        assert!(sanitize_sync_id(&"x".repeat(48)).is_ok());
    }

    #[test]
    fn lyrics_map_validation() {
        assert!(validate_lyrics_map(&json!("bukan objek")).is_err());
        assert!(validate_lyrics_map(&json!({"a": 1})).is_err());
        assert!(validate_lyrics_map(&json!({"": "x"})).is_err());
        let ok = validate_lyrics_map(&json!({"lagu1": "lirik", "lagu2": "lirik dua"})).unwrap();
        assert_eq!(ok.len(), 2);

        let mut too_many = serde_json::Map::new();
        for i in 0..=MAX_SYNC_ENTRIES {
            too_many.insert(format!("k{}", i), Value::String("v".to_string()));
        }
        assert!(validate_lyrics_map(&Value::Object(too_many)).is_err());

        let big = "x".repeat(MAX_SYNC_BYTES + 1);
        assert!(validate_lyrics_map(&json!({"besar": big})).is_err());
    }
}
