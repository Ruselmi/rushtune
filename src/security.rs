// ============================================================================
// KEAMANAN AKUN & KUNCI APLIKASI
// - Redaksi rahasia (cookie/token) dari respons API akun.
// - Pemeriksaan Origin untuk menolak request lintas-situs (CSRF / DNS rebinding).
// - Kunci aplikasi (PIN) tersimpan di SQLite dengan segel integritas; bila segel
//   atau data kunci diubah/dihapus di luar alur resmi, sesi akun di database
//   diputus otomatis (anti-sabotase).
// ============================================================================

use crate::db::DatabaseManager;
use serde_json::{json, Value};
use std::collections::HashMap;

pub const LOCK_KEY: &str = "security:lock";
pub const ARMED_KEY: &str = "security:lock_armed";
pub const SEAL_KEY: &str = "security:lock_seal";
/// Penanda bahwa sabotase pernah terdeteksi & sudah ditangani. Disimpan agar
/// peringatan tidak hilang bila request lain (mis. GET /api/account) datang
/// lebih dulu daripada GET /api/security/lock. Dihapus saat pengguna menekan
/// "Mengerti" (aksi `ack_tamper`), saat kunci diaktifkan ulang, atau reset.
pub const TAMPER_KEY: &str = "security:lock_tamper_notice";
/// Header bukti PIN (hash PBKDF2) yang dikirim klien saat aplikasi terkunci.
pub const LOCK_HEADER: &str = "x-rushtify-lock-hash";
/// Penanda pendamping di folder database. Bila kunci di database dihapus
/// seluruhnya tetapi penanda ini masih ada, itu dianggap sabotase.
const GUARD_FILE: &str = ".rushtify-lock-guard";

/// SHA-256 → hex (tanpa dependensi tambahan).
pub fn sha256_hex(input: &str) -> String {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];
    let data = input.as_bytes();
    let ml = (data.len() as u64) * 8;
    let mut msg = data.to_vec();
    msg.push(0x80);
    while msg.len() % 64 != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&ml.to_be_bytes());
    for chunk in msg.chunks(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([chunk[i * 4], chunk[i * 4 + 1], chunk[i * 4 + 2], chunk[i * 4 + 3]]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let (mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh) =
            (h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7]);
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let temp1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);
            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
        }
        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }
    h.iter().map(|x| format!("{:08x}", x)).collect()
}

/// Buang rahasia (cookie/token/password/secret) dari entri akun sebelum dikirim ke UI.
/// Menyisipkan penanda `has_cookie`/`has_token` agar UI tetap tahu sesi tersedia.
pub fn redact_account_entry(entry: &Value) -> Value {
    let Some(map) = entry.as_object() else {
        return entry.clone();
    };
    let mut out = serde_json::Map::new();
    let mut had_cookie = false;
    let mut has_cookie = false;
    let mut had_token = false;
    let mut has_token = false;
    for (k, v) in map {
        let lk = k.to_ascii_lowercase();
        let non_empty = v
            .as_str()
            .map(|s| !s.trim().is_empty())
            .unwrap_or_else(|| !v.is_null());
        if lk == "cookie" {
            had_cookie = true;
            if non_empty {
                has_cookie = true;
            }
            continue;
        }
        if lk.contains("token") || lk == "password" || lk == "secret" || lk == "api_key" || lk == "apikey" {
            had_token = true;
            if non_empty {
                has_token = true;
            }
            continue;
        }
        out.insert(k.clone(), v.clone());
    }
    if had_cookie {
        out.insert("has_cookie".to_string(), Value::Bool(has_cookie));
    }
    if had_token {
        out.insert("has_token".to_string(), Value::Bool(has_token));
    }
    Value::Object(out)
}

/// Apakah Origin request boleh diterima?
/// Izinkan origin aplikasi lokal, atau same-origin dari host berupa localhost / IP
/// literal loopback/privat (mis. akses Room Party lewat LAN). Domain asing ditolak,
/// termasuk upaya DNS rebinding (Origin evil.com dengan Host evil.com).
pub fn origin_allowed(origin: &str, host: &str) -> bool {
    let o = origin.trim();
    if o.is_empty() || o.eq_ignore_ascii_case("null") {
        return false;
    }
    // Origin non-HTTP (shell Tauri / aset WebView Android) tidak membawa host
    // yang sama dengan header Host, jadi dicocokkan langsung.
    const FIXED: [&str; 5] = [
        "tauri://localhost",
        "http://tauri.localhost",
        "https://tauri.localhost",
        "http://appassets.androidplatform.net",
        "https://appassets.androidplatform.net",
    ];
    if FIXED.iter().any(|x| o.eq_ignore_ascii_case(x)) {
        return true;
    }
    // Origin HTTP wajib cocok dengan header Host (mencegah DNS rebinding: halaman
    // di evil.example yang diarahkan ke 127.0.0.1 tetap membawa Origin evil.example).
    let rest = o.split_once("://").map(|(_, r)| r).unwrap_or("");
    let origin_host = rest.split('/').next().unwrap_or("");
    let host = host.trim();
    if host.is_empty() || !origin_host.eq_ignore_ascii_case(host) {
        return false;
    }
    let h = host.split(':').next().unwrap_or("").trim_matches(['[', ']']);
    if h.eq_ignore_ascii_case("localhost") {
        return true;
    }
    match h.parse::<std::net::IpAddr>() {
        Ok(std::net::IpAddr::V4(v4)) => {
            v4.is_loopback() || v4.is_private() || v4.is_link_local()
        }
        Ok(std::net::IpAddr::V6(v6)) => v6.is_loopback(),
        Err(_) => false,
    }
}

#[derive(Debug, PartialEq)]
enum LockState {
    Disabled,
    Enabled(String),
    Tampered,
}

fn seal_for(lock_json: &str) -> String {
    sha256_hex(&format!("rushtify-lock-seal-v1|{}", lock_json))
}

fn valid_hex(s: &str, min: usize, max: usize) -> bool {
    s.len() >= min && s.len() <= max && s.bytes().all(|b| b.is_ascii_hexdigit())
}

fn guard_path(db: &DatabaseManager) -> Option<std::path::PathBuf> {
    db.path().parent().map(|p| p.join(GUARD_FILE))
}

fn read_guard(db: &DatabaseManager) -> Option<String> {
    let p = guard_path(db)?;
    let s = std::fs::read_to_string(p).ok()?;
    let t = s.trim().to_string();
    if t.is_empty() {
        None
    } else {
        Some(t)
    }
}

fn write_guard(db: &DatabaseManager, seal: &str) -> bool {
    match guard_path(db) {
        Some(p) => std::fs::write(p, seal.as_bytes()).is_ok(),
        None => false,
    }
}

fn remove_guard(db: &DatabaseManager) {
    if let Some(p) = guard_path(db) {
        let _ = std::fs::remove_file(p);
    }
}

fn read_lock_state(db: &DatabaseManager) -> LockState {
    let armed = db.get_setting(ARMED_KEY).ok().flatten();
    let lock = db.get_setting(LOCK_KEY).ok().flatten();
    let seal = db.get_setting(SEAL_KEY).ok().flatten();
    let guard = read_guard(db);
    match (armed, lock, seal) {
        (None, None, None) => {
            // Semua data kunci di database hilang. Bila penanda pendamping masih
            // ada, kunci dihapus di luar alur resmi (mis. database diedit) ->
            // anggap sabotase.
            if guard.is_some() {
                LockState::Tampered
            } else {
                LockState::Disabled
            }
        }
        (Some(a), Some(lock_json), Some(seal)) if a == "1" => {
            if seal != seal_for(&lock_json) {
                return LockState::Tampered;
            }
            // Penanda pendamping wajib ada dan sama persis dengan segel database.
            if guard.as_deref() != Some(seal.as_str()) {
                return LockState::Tampered;
            }
            let ok = serde_json::from_str::<Value>(&lock_json)
                .ok()
                .and_then(|v| {
                    let salt = v.get("salt").and_then(|x| x.as_str()).unwrap_or("");
                    let hash = v.get("hash").and_then(|x| x.as_str()).unwrap_or("");
                    let it = v.get("iterations").and_then(|x| x.as_u64()).unwrap_or(0);
                    Some(valid_hex(salt, 16, 64) && valid_hex(hash, 64, 64) && (10_000..=2_000_000).contains(&it))
                })
                .unwrap_or(false);
            if ok {
                LockState::Enabled(lock_json)
            } else {
                LockState::Tampered
            }
        }
        _ => LockState::Tampered,
    }
}

fn clear_lock_keys(db: &DatabaseManager) {
    let _ = db.delete_setting(LOCK_KEY);
    let _ = db.delete_setting(SEAL_KEY);
    let _ = db.delete_setting(ARMED_KEY);
    remove_guard(db);
}

/// Putus sesi akun yang tersimpan di database (Google, Spotify, nama tampilan).
pub fn wipe_account_session(db: &DatabaseManager) -> Vec<&'static str> {
    let mut cleared = Vec::new();
    for k in ["account:google", "account:spotify", "account:display_name"] {
        if db.delete_setting(k).is_ok() {
            cleared.push(k);
        }
    }
    cleared
}

fn stored_hash_of(lock_json: &str) -> String {
    serde_json::from_str::<Value>(lock_json)
        .ok()
        .and_then(|v| v.get("hash").and_then(|h| h.as_str()).map(|s| s.to_ascii_lowercase()))
        .unwrap_or_default()
}

/// Periksa integritas sistem kunci. Bila terdeteksi diubah/dihapus di luar alur
/// resmi: hapus data kunci yang rusak DAN putus sesi akun di database. Mengembalikan
/// `true` bila terjadi sabotase.
pub fn check_and_enforce_tamper(db: &DatabaseManager) -> bool {
    if let LockState::Tampered = read_lock_state(db) {
        clear_lock_keys(db);
        wipe_account_session(db);
        let _ = db.set_setting(TAMPER_KEY, "1");
        true
    } else {
        false
    }
}

fn tamper_notice_set(db: &DatabaseManager) -> bool {
    db.get_setting(TAMPER_KEY).ok().flatten().as_deref() == Some("1")
}

fn clear_tamper_notice(db: &DatabaseManager) {
    let _ = db.delete_setting(TAMPER_KEY);
}

/// Status kunci untuk klien. `hash` & `salt` bukan rahasia akun (hash PBKDF2 satu arah),
/// tetapi hanya diberikan ke origin aplikasi yang lolos pemeriksaan Origin.
pub fn lock_state_json(db: &DatabaseManager) -> Value {
    let tampered = check_and_enforce_tamper(db) || tamper_notice_set(db);
    match read_lock_state(db) {
        LockState::Enabled(lock_json) => {
            if let Ok(v) = serde_json::from_str::<Value>(&lock_json) {
                // Hash PIN tidak pernah dikirim keluar; klien memverifikasi PIN
                // lewat aksi `verify` memakai salt + iterations ini.
                return json!({
                    "ok": true,
                    "enabled": true,
                    "tampered": tampered,
                    "salt": v.get("salt").cloned().unwrap_or(Value::Null),
                    "iterations": v.get("iterations").cloned().unwrap_or(Value::Null),
                });
            }
            json!({ "ok": true, "enabled": false, "tampered": tampered })
        }
        _ => json!({ "ok": true, "enabled": false, "tampered": tampered }),
    }
}

/// Bila kunci aplikasi aktif dan request tidak membawa bukti PIN yang cocok,
/// kembalikan respons penolakan. `None` = request boleh lanjut.
pub fn locked_rejection(db: &DatabaseManager, headers: &HashMap<String, String>) -> Option<Value> {
    match read_lock_state(db) {
        LockState::Enabled(lock_json) => {
            let proof = headers
                .get(LOCK_HEADER)
                .map(|s| s.trim().to_ascii_lowercase())
                .unwrap_or_default();
            if !proof.is_empty() && proof == stored_hash_of(&lock_json) {
                None
            } else {
                Some(json!({
                    "ok": false,
                    "error": "locked",
                    "locked": true,
                    "message": "Aplikasi terkunci. Buka kunci dengan PIN terlebih dahulu."
                }))
            }
        }
        _ => None,
    }
}

/// Gerbang endpoint akun: tangani sabotase lebih dulu (mengembalikan `tampered`),
/// lalu tolak dengan `Err` bila aplikasi terkunci tanpa bukti PIN.
pub fn account_access(
    db: &DatabaseManager,
    headers: &HashMap<String, String>,
) -> Result<bool, Value> {
    let tampered = check_and_enforce_tamper(db);
    if let Some(rej) = locked_rejection(db, headers) {
        return Err(rej);
    }
    Ok(tampered)
}

fn wrong_pin(code: u16, message: &str) -> (u16, Value) {
    // Jeda kecil agar tebakan PIN beruntun lewat API berjalan lambat.
    std::thread::sleep(std::time::Duration::from_millis(200));
    (
        code,
        json!({ "ok": false, "error": "wrong_pin", "message": message }),
    )
}

/// Handler endpoint `/api/security/lock` (dipakai engine desktop & Android).
pub fn handle_lock_request(
    db: &DatabaseManager,
    method: &str,
    params: &HashMap<String, String>,
) -> (u16, Value) {
    if method == "GET" {
        return (200, lock_state_json(db));
    }
    // Bersihkan sabotase lebih dulu (bila ada).
    let _ = check_and_enforce_tamper(db);
    if method != "POST" {
        return (405, json!({ "ok": false, "error": "method_not_allowed" }));
    }
    let action = params.get("action").map(|s| s.as_str()).unwrap_or("");
    match action {
        "enable" => {
            let salt = params.get("salt").cloned().unwrap_or_default().to_ascii_lowercase();
            let hash = params.get("hash").cloned().unwrap_or_default().to_ascii_lowercase();
            let iterations: u64 = params
                .get("iterations")
                .and_then(|s| s.parse::<u64>().ok())
                .unwrap_or(0);
            if !valid_hex(&salt, 16, 64) || !valid_hex(&hash, 64, 64) || !(10_000..=2_000_000).contains(&iterations) {
                return (
                    400,
                    json!({
                        "ok": false,
                        "error": "invalid_lock_data",
                        "message": "Data kunci aplikasi tidak valid."
                    }),
                );
            }
            if let LockState::Enabled(existing) = read_lock_state(db) {
                let cur = params.get("current_hash").cloned().unwrap_or_default().to_ascii_lowercase();
                if cur.is_empty() || cur != stored_hash_of(&existing) {
                    return wrong_pin(403, "PIN saat ini salah. Kunci aplikasi tidak diubah.");
                }
            }
            let lock_json = format!(
                "{{\"v\":1,\"salt\":\"{}\",\"hash\":\"{}\",\"iterations\":{}}}",
                salt, hash, iterations
            );
            let seal = seal_for(&lock_json);
            // Urutan aman: tulis lock → segel → armed → penanda pendamping terakhir.
            // Gagal di tengah = rollback (kunci dibatalkan, bukan dianggap sabotase).
            let ok = db.set_setting(LOCK_KEY, &lock_json).is_ok()
                && db.set_setting(SEAL_KEY, &seal).is_ok()
                && db.set_setting(ARMED_KEY, "1").is_ok()
                && write_guard(db, &seal);
            if !ok {
                clear_lock_keys(db);
                return (500, json!({ "ok": false, "error": "db_error", "message": "Gagal menyimpan kunci aplikasi." }));
            }
            clear_tamper_notice(db);
            (200, json!({ "ok": true, "enabled": true, "tampered": false }))
        }
        "ack_tamper" => {
            // Pengguna sudah membaca peringatan sabotase; sembunyikan peringatan.
            clear_tamper_notice(db);
            (200, json!({ "ok": true, "tampered": false }))
        }
        "verify" => {
            // Verifikasi PIN tanpa pernah mengirim hash tersimpan ke klien.
            let proof = params.get("hash").cloned().unwrap_or_default().to_ascii_lowercase();
            match read_lock_state(db) {
                LockState::Enabled(existing) => {
                    if !proof.is_empty() && proof == stored_hash_of(&existing) {
                        (200, json!({ "ok": true, "verified": true, "enabled": true }))
                    } else {
                        wrong_pin(403, "PIN salah.")
                    }
                }
                _ => (200, json!({ "ok": true, "verified": false, "enabled": false })),
            }
        }
        "disable" => {
            let cur = params.get("hash").cloned().unwrap_or_default().to_ascii_lowercase();
            match read_lock_state(db) {
                LockState::Disabled => {
                    clear_tamper_notice(db);
                    (200, json!({ "ok": true, "enabled": false, "tampered": false }))
                }
                LockState::Enabled(existing) => {
                    if cur.is_empty() || cur != stored_hash_of(&existing) {
                        return wrong_pin(403, "PIN salah. Kunci aplikasi tidak dimatikan.");
                    }
                    clear_lock_keys(db);
                    clear_tamper_notice(db);
                    (200, json!({ "ok": true, "enabled": false, "tampered": false }))
                }
                // Tamper sudah dibersihkan di atas; selanjutnya state Disabled.
                LockState::Tampered => (200, json!({ "ok": true, "enabled": false, "tampered": true })),
            }
        }
        "reset" => {
            // Lupa PIN: boleh atur ulang, TETAPI sesi akun di database selalu diputus.
            clear_lock_keys(db);
            clear_tamper_notice(db);
            wipe_account_session(db);
            (
                200,
                json!({ "ok": true, "enabled": false, "tampered": false, "account_cleared": true }),
            )
        }
        _ => (400, json!({ "ok": false, "error": "unknown_action" })),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static SEQ: AtomicU64 = AtomicU64::new(0);

    fn temp_db(tag: &str) -> DatabaseManager {
        let n = SEQ.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("rushtify_sec_test_{}_{}_{}", std::process::id(), tag, n));
        let _ = std::fs::create_dir_all(&dir);
        DatabaseManager::new(&dir.join("t.sqlite")).expect("db uji")
    }

    #[test]
    fn sha256_matches_known_vectors() {
        assert_eq!(
            sha256_hex("abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert_eq!(
            sha256_hex(""),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
    }

    #[test]
    fn redacts_cookie_and_tokens() {
        let g = json!({
            "connected": true,
            "name": "Akugak Tau",
            "cookie": "SAPISID=rahasia; SID=rahasia2",
            "access_token": "tok",
            "email": "a@b.c"
        });
        let r = redact_account_entry(&g);
        assert!(r.get("cookie").is_none());
        assert!(r.get("access_token").is_none());
        assert_eq!(r.get("has_cookie"), Some(&json!(true)));
        assert_eq!(r.get("has_token"), Some(&json!(true)));
        assert_eq!(r.get("name"), Some(&json!("Akugak Tau")));
        assert_eq!(r.get("email"), Some(&json!("a@b.c")));
        // Teks respons tidak boleh memuat nilai rahasia.
        assert!(!r.to_string().contains("rahasia"));
        let empty = redact_account_entry(&json!({ "connected": false, "cookie": "" }));
        assert_eq!(empty.get("has_cookie"), Some(&json!(false)));
    }

    #[test]
    fn origin_rules() {
        assert!(origin_allowed("http://127.0.0.1:7180", "127.0.0.1:7180"));
        assert!(origin_allowed("http://localhost:7180", "localhost:7180"));
        assert!(origin_allowed("http://192.168.1.5:7180", "192.168.1.5:7180"));
        assert!(origin_allowed("tauri://localhost", "tauri.localhost"));
        assert!(!origin_allowed("https://evil.example", "127.0.0.1:7180"));
        assert!(!origin_allowed("https://evil.example", "evil.example"));
        assert!(!origin_allowed("http://127.0.0.1:7180", "evil.example"));
        assert!(!origin_allowed("null", "127.0.0.1:7180"));
        assert!(!origin_allowed("", "127.0.0.1:7180"));
        // Origin lokal tapi Host tujuan berbeda -> tetap ditolak (DNS rebinding).
        assert!(!origin_allowed("http://evil.example:7180", "evil.example:7180"));
    }

    fn hex(ch: char, n: usize) -> String {
        std::iter::repeat(ch).take(n).collect()
    }

    fn params(pairs: &[(&str, &str)]) -> HashMap<String, String> {
        pairs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect()
    }

    #[test]
    fn lock_lifecycle_and_account_wipe_on_reset() {
        let db = temp_db("life");
        let salt = hex('a', 32);
        let hash = hex('b', 64);
        let salt2 = hex('c', 32);
        let hash2 = hex('d', 64);
        // Fresh: disabled, tidak tamper.
        let s = lock_state_json(&db);
        assert_eq!(s["enabled"], json!(false));
        assert_eq!(s["tampered"], json!(false));
        // Simpan sesi akun tiruan.
        db.set_setting("account:google", "{\"connected\":true,\"cookie\":\"x\"}").unwrap();
        db.set_setting("account:display_name", "Tester").unwrap();
        // Enable tanpa current_hash saat belum terkunci -> ok.
        let (code, _) = handle_lock_request(&db, "POST", &params(&[("action", "enable"), ("salt", &salt), ("hash", &hash), ("iterations", "120000")]));
        assert_eq!(code, 200);
        let s = lock_state_json(&db);
        assert_eq!(s["enabled"], json!(true));
        assert_eq!(s["tampered"], json!(false));
        // Hash tersimpan tidak boleh pernah dikirim keluar.
        assert!(s.get("hash").is_none());
        // Verifikasi PIN lewat aksi verify.
        let (code, v) = handle_lock_request(&db, "POST", &params(&[("action", "verify"), ("hash", &hash)]));
        assert_eq!(code, 200);
        assert_eq!(v["verified"], json!(true));
        let (code, v) = handle_lock_request(&db, "POST", &params(&[("action", "verify"), ("hash", &hash2)]));
        assert_eq!(code, 403);
        assert_eq!(v["error"], json!("wrong_pin"));
        // Ganti PIN tanpa PIN lama -> ditolak & akun tetap.
        let (code, _) = handle_lock_request(&db, "POST", &params(&[("action", "enable"), ("salt", &salt2), ("hash", &hash2), ("iterations", "120000")]));
        assert_eq!(code, 403);
        assert!(db.get_setting("account:google").unwrap().is_some());
        // Ganti PIN dengan PIN lama -> ok.
        let (code, _) = handle_lock_request(&db, "POST", &params(&[("action", "enable"), ("salt", &salt2), ("hash", &hash2), ("iterations", "150000"), ("current_hash", &hash)]));
        assert_eq!(code, 200);
        let (code, v) = handle_lock_request(&db, "POST", &params(&[("action", "verify"), ("hash", &hash2)]));
        assert_eq!(code, 200);
        assert_eq!(v["verified"], json!(true));
        // Disable dengan PIN salah -> 403.
        let (code, _) = handle_lock_request(&db, "POST", &params(&[("action", "disable"), ("hash", &hash)]));
        assert_eq!(code, 403);
        // Disable dengan PIN benar -> ok, akun tidak terhapus.
        let (code, _) = handle_lock_request(&db, "POST", &params(&[("action", "disable"), ("hash", &hash2)]));
        assert_eq!(code, 200);
        assert_eq!(lock_state_json(&db)["enabled"], json!(false));
        assert!(db.get_setting("account:google").unwrap().is_some());
        // Enable lagi lalu reset (lupa PIN) -> kunci mati DAN akun terhapus.
        let (code, _) = handle_lock_request(&db, "POST", &params(&[("action", "enable"), ("salt", &salt), ("hash", &hash), ("iterations", "120000")]));
        assert_eq!(code, 200);
        let (code, body) = handle_lock_request(&db, "POST", &params(&[("action", "reset")]));
        assert_eq!(code, 200);
        assert_eq!(body["account_cleared"], json!(true));
        assert!(db.get_setting("account:google").unwrap().is_none());
        assert!(db.get_setting("account:display_name").unwrap().is_none());
        assert_eq!(lock_state_json(&db)["enabled"], json!(false));
    }

    #[test]
    fn tampering_with_lock_or_seal_wipes_account() {
        let db = temp_db("tamper");
        let salt = hex('a', 32);
        let hash = hex('b', 64);
        // Tanpa kunci: tidak ada sabotase.
        db.set_setting("account:google", "{\"connected\":true}").unwrap();
        assert!(!check_and_enforce_tamper(&db));
        let (code, _) = handle_lock_request(&db, "POST", &params(&[("action", "enable"), ("salt", &salt), ("hash", &hash), ("iterations", "120000")]));
        assert_eq!(code, 200);
        // Skenario 1: penyerang menghapus record kunci tetapi armed tertinggal.
        db.delete_setting(LOCK_KEY).unwrap();
        let s = lock_state_json(&db);
        assert_eq!(s["tampered"], json!(true));
        assert_eq!(s["enabled"], json!(false));
        assert!(db.get_setting("account:google").unwrap().is_none(), "akun harus diputus otomatis");
        // Peringatan sabotase tetap tersedia untuk GET berikutnya (mis. GET /api/account
        // datang lebih dulu daripada GET /api/security/lock)...
        let s = lock_state_json(&db);
        assert_eq!(s["tampered"], json!(true));
        // ...sampai pengguna menekan "Mengerti" (ack_tamper).
        let (code, ack) = handle_lock_request(&db, "POST", &params(&[("action", "ack_tamper")]));
        assert_eq!(code, 200);
        assert_eq!(ack["tampered"], json!(false));
        let s = lock_state_json(&db);
        assert_eq!(s["tampered"], json!(false));
        // Skenario 2: PIN diubah langsung di database (segel tidak cocok).
        let _ = handle_lock_request(&db, "POST", &params(&[("action", "enable"), ("salt", &salt), ("hash", &hash), ("iterations", "120000")]));
        db.set_setting("account:google", "{\"connected\":true}").unwrap();
        db.set_setting(LOCK_KEY, &format!("{{\"v\":1,\"salt\":\"{}\",\"hash\":\"{}\",\"iterations\":120000}}", salt, hex('e', 64))).unwrap();
        assert!(check_and_enforce_tamper(&db));
        assert!(db.get_setting("account:google").unwrap().is_none());
        assert!(db.get_setting(ARMED_KEY).unwrap().is_none());
        // Skenario 3: armed dihapus tetapi lock tertinggal.
        let _ = handle_lock_request(&db, "POST", &params(&[("action", "enable"), ("salt", &salt), ("hash", &hash), ("iterations", "120000")]));
        db.set_setting("account:google", "{\"connected\":true}").unwrap();
        db.delete_setting(ARMED_KEY).unwrap();
        let s = lock_state_json(&db);
        assert_eq!(s["tampered"], json!(true));
        assert!(db.get_setting("account:google").unwrap().is_none());
    }

    #[test]
    fn enable_rejects_bad_lock_data() {
        let db = temp_db("bad");
        let (code, _) = handle_lock_request(&db, "POST", &params(&[("action", "enable"), ("salt", "zz"), ("hash", "abc"), ("iterations", "5")]));
        assert_eq!(code, 400);
        assert_eq!(lock_state_json(&db)["enabled"], json!(false));
        assert_eq!(lock_state_json(&db)["tampered"], json!(false));
        // Data tidak valid tidak boleh meninggalkan penanda sabotase.
        assert!(read_guard(&db).is_none());
    }

    #[test]
    fn deleting_all_lock_keys_or_guard_file_is_detected() {
        let db = temp_db("guard");
        let salt = hex('a', 32);
        let hash = hex('b', 64);
        db.set_setting("account:google", "{\"connected\":true}").unwrap();
        let (code, _) = handle_lock_request(&db, "POST", &params(&[("action", "enable"), ("salt", &salt), ("hash", &hash), ("iterations", "120000")]));
        assert_eq!(code, 200);
        assert!(read_guard(&db).is_some(), "penanda pendamping harus dibuat");
        assert!(!check_and_enforce_tamper(&db));

        // Skenario A: semua record kunci di DB dihapus, penanda pendamping tertinggal.
        db.delete_setting(LOCK_KEY).unwrap();
        db.delete_setting(SEAL_KEY).unwrap();
        db.delete_setting(ARMED_KEY).unwrap();
        let s = lock_state_json(&db);
        assert_eq!(s["tampered"], json!(true));
        assert!(db.get_setting("account:google").unwrap().is_none(), "akun harus diputus otomatis");
        assert!(read_guard(&db).is_none(), "penanda dibersihkan setelah ditangani");

        // Skenario B: penanda pendamping dihapus saat kunci masih aktif.
        db.set_setting("account:google", "{\"connected\":true}").unwrap();
        let (code, _) = handle_lock_request(&db, "POST", &params(&[("action", "enable"), ("salt", &salt), ("hash", &hash), ("iterations", "120000")]));
        assert_eq!(code, 200);
        std::fs::remove_file(guard_path(&db).unwrap()).unwrap();
        let s = lock_state_json(&db);
        assert_eq!(s["tampered"], json!(true));
        assert_eq!(s["enabled"], json!(false));
        assert!(db.get_setting("account:google").unwrap().is_none());

        // Disable resmi tidak dianggap sabotase dan menghapus penanda.
        db.set_setting("account:google", "{\"connected\":true}").unwrap();
        let (code, _) = handle_lock_request(&db, "POST", &params(&[("action", "enable"), ("salt", &salt), ("hash", &hash), ("iterations", "120000")]));
        assert_eq!(code, 200);
        let (code, _) = handle_lock_request(&db, "POST", &params(&[("action", "disable"), ("hash", &hash)]));
        assert_eq!(code, 200);
        assert!(read_guard(&db).is_none());
        assert!(db.get_setting("account:google").unwrap().is_some(), "disable resmi tidak memutus akun");
    }

    #[test]
    fn locked_rejection_requires_pin_proof_header() {
        let db = temp_db("locked");
        let salt = hex('a', 32);
        let hash = hex('b', 64);
        let empty = HashMap::new();
        // Belum terkunci: selalu boleh.
        assert!(account_access(&db, &empty).is_ok());
        let (code, _) = handle_lock_request(&db, "POST", &params(&[("action", "enable"), ("salt", &salt), ("hash", &hash), ("iterations", "120000")]));
        assert_eq!(code, 200);
        // Terkunci tanpa bukti -> ditolak.
        let err = account_access(&db, &empty).unwrap_err();
        assert_eq!(err["error"], json!("locked"));
        let wrong = HashMap::from([(LOCK_HEADER.to_string(), hex('c', 64))]);
        assert!(account_access(&db, &wrong).is_err());
        // Terkunci dengan bukti PIN benar -> boleh.
        let good = HashMap::from([(LOCK_HEADER.to_string(), hash.clone())]);
        assert!(account_access(&db, &good).is_ok());
        // Matikan kunci -> tidak butuh bukti lagi.
        let (code, _) = handle_lock_request(&db, "POST", &params(&[("action", "disable"), ("hash", &hash)]));
        assert_eq!(code, 200);
        assert!(account_access(&db, &empty).is_ok());
    }
}
