// Shell desktop Rushtify (Tauri 2 + WebView2).
//
// Menggantikan jendela Chrome/Edge `--app=` dengan WebView2 milik sistem:
// - jendela langsung tampil dengan halaman splash lokal;
// - engine Rust (`rushtify-engine.exe` / `rushtify.exe`) dinyalakan di latar
//   belakang tanpa jendela konsol bila port 7180 belum mendengarkan;
// - setelah server siap, jendela berpindah ke http://127.0.0.1:7180;
// - engine yang dinyalakan shell ini ikut dihentikan saat jendela ditutup.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::HashSet;
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::webview::{NewWindowFeatures, NewWindowResponse};
use tauri::{Manager, RunEvent, Url, WebviewUrl, WebviewWindowBuilder};

const PORT: u16 = 7180;
const APP_URL: &str = "http://127.0.0.1:7180";

/// Penghitung label jendela popup login supaya setiap `window.open` mendapat
/// jendela Tauri sendiri (bukan ditolak seperti default OnNewWindow=Deny).
static POPUP_SEQ: AtomicUsize = AtomicUsize::new(0);

fn host_is(url: &Url, domain: &str) -> bool {
    url.host_str()
        .map(|h| {
            let h = h.to_ascii_lowercase();
            h == domain || h.ends_with(&format!(".{domain}"))
        })
        .unwrap_or(false)
}

/// Buka tautan di browser bawaan sistem (dipakai untuk tautan eksternal dan
/// tombol "Tonton di YouTube" yang sebelumnya diam saja karena popup ditolak).
fn open_external(url: &Url) {
    let s = url.as_str();
    #[cfg(windows)]
    {
        let _ = Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", s])
            .spawn();
    }
    #[cfg(not(windows))]
    {
        let _ = Command::new("xdg-open").arg(s).spawn();
    }
}

/// Kumpulkan cookie Google/YouTube dari penyimpanan WebView2 popup menjadi
/// string header `name=value; ...` yang bisa dipakai engine (SAPISIDHASH).
fn build_cookie_header(popup: &tauri::WebviewWindow) -> String {
    let Ok(cookies) = popup.cookies() else {
        return String::new();
    };
    let mut yt: Vec<(String, String)> = Vec::new();
    let mut gg: Vec<(String, String)> = Vec::new();
    for c in cookies {
        let name = c.name().trim();
        let value = c.value();
        if name.is_empty() || value.is_empty() {
            continue;
        }
        let domain = c.domain().unwrap_or("").to_ascii_lowercase();
        let is_yt = domain.contains("youtube.com");
        let is_gg = domain.contains("google.com")
            || domain.contains("googleusercontent.com")
            || domain.contains("gstatic.com");
        if !is_yt && !is_gg {
            continue;
        }
        // Nama yang sama di domain berbeda disimpan dua kali; domain YouTube
        // didahulukan, sedangkan SAPISID (hanya di .google.com) tetap ikut.
        if is_yt {
            if !yt.iter().any(|(n, _)| n == name) {
                yt.push((name.to_string(), value.to_string()));
            }
        } else if !gg.iter().any(|(n, _)| n == name) {
            gg.push((name.to_string(), value.to_string()));
        }
    }
    let mut seen: HashSet<String> = HashSet::new();
    let mut parts: Vec<String> = Vec::new();
    for (name, value) in yt.into_iter().chain(gg.into_iter()) {
        if seen.insert(name.clone()) {
            parts.push(format!("{name}={value}"));
        }
    }
    parts.join("; ")
}

fn looks_authenticated(cookie_header: &str) -> bool {
    let has = |name: &str| {
        let prefix = format!("{name}=");
        cookie_header
            .split(';')
            .any(|p| p.trim().starts_with(&prefix) && p.trim().len() > prefix.len())
    };
    (has("SAPISID") || has("__Secure-3PAPISID"))
        && (has("SID") || has("HSID") || has("SSID") || has("LOGIN_INFO"))
}

/// Setelah popup login YouTube Music mencapai music.youtube.com, tunggu cookie
/// sesi terbentuk, lalu kirim ke jendela utama (`window.onNativeYtLogin`) dan
/// tutup popup. UI otomatis menyimpan ke database, mengambil profil, dan sync.
fn start_cookie_capture(app: tauri::AppHandle, label: String, done: Arc<AtomicBool>) {
    std::thread::spawn(move || {
        let mut header = String::new();
        for _ in 0..10 {
            std::thread::sleep(Duration::from_millis(700));
            let Some(popup) = app.get_webview_window(&label) else {
                done.store(false, Ordering::SeqCst);
                return;
            };
            let candidate = build_cookie_header(&popup);
            if looks_authenticated(&candidate) {
                header = candidate;
                break;
            }
        }
        if header.is_empty() {
            // Belum login (mis. pengguna baru membuka halaman login); izinkan
            // navigasi berikutnya memicu percobaan ulang.
            done.store(false, Ordering::SeqCst);
            return;
        }
        let Ok(js_str) = serde_json::to_string(&header) else {
            done.store(false, Ordering::SeqCst);
            return;
        };
        if let Some(main) = app.get_webview_window("main") {
            let _ = main.eval(format!(
                "window.onNativeYtLogin && window.onNativeYtLogin({js_str});"
            ));
        }
        if let Some(popup) = app.get_webview_window(&label) {
            let _ = popup.close();
        }
    });
}

/// Tangani `window.open` dari UI: popup login dibuat sebagai jendela Tauri
/// (berbagi cookie WebView2 dengan jendela utama), tautan eksternal dibuka di
/// browser sistem.
fn handle_new_window(
    app: &tauri::AppHandle,
    url: Url,
    features: NewWindowFeatures,
) -> NewWindowResponse<tauri::Wry> {
    if !matches!(url.scheme(), "http" | "https") {
        return NewWindowResponse::Deny;
    }
    let host = url.host_str().unwrap_or("").to_ascii_lowercase();
    let is_yt_auth =
        host == "accounts.google.com" || host == "accounts.youtube.com" || host == "music.youtube.com";
    let is_oauth = host == "accounts.spotify.com" || host == "www.last.fm" || host == "last.fm";
    if !is_yt_auth && !is_oauth {
        open_external(&url);
        return NewWindowResponse::Deny;
    }

    let n = POPUP_SEQ.fetch_add(1, Ordering::Relaxed);
    let label = format!("rushtune-popup-{n}");
    let title = if is_yt_auth {
        "Login YouTube Music / Google"
    } else {
        "Login"
    };
    let mut builder = WebviewWindowBuilder::new(
        app,
        &label,
        WebviewUrl::External(
            "about:blank"
                .parse()
                .expect("about:blank adalah URL yang valid"),
        ),
    )
    .window_features(features)
    .title(title);

    if is_yt_auth {
        let done = Arc::new(AtomicBool::new(false));
        let nav_app = app.clone();
        let nav_label = label.clone();
        let nav_done = done.clone();
        builder = builder.on_navigation(move |u| {
            if host_is(u, "music.youtube.com") || host_is(u, "youtube.com") {
                if !nav_done.swap(true, Ordering::SeqCst) {
                    start_cookie_capture(nav_app.clone(), nav_label.clone(), nav_done.clone());
                }
            }
            // Google login bisa melewati banyak domain (accounts, consent, dll).
            true
        });
    } else {
        // Popup OAuth (Spotify PKCE / Last.fm): izinkan redirect balik ke
        // callback lokal (127.0.0.1:7180) yang dibaca UI; tautan asing ke browser.
        builder = builder.on_navigation(|u| {
            let h = u.host_str().unwrap_or("").to_ascii_lowercase();
            if h == "127.0.0.1" || h == "localhost" {
                return true;
            }
            let allowed = host_is(u, "spotify.com")
                || host_is(u, "last.fm")
                || host_is(u, "lastfm.freetls.fastly.net")
                || host_is(u, "google.com")
                || host_is(u, "youtube.com")
                || h == "challenges.cloudflare.com"
                || h.ends_with(".spotifycdn.com");
            if !allowed {
                open_external(u);
                return false;
            }
            true
        });
    }

    match builder.build() {
        Ok(window) => NewWindowResponse::Create { window },
        Err(e) => {
            eprintln!("[RushTune] Gagal membuat jendela popup login: {e}");
            NewWindowResponse::Deny
        }
    }
}

/// URL yang dibuka jendela: default server lokal. Bisa diarahkan ke mesin lain
/// (mis. engine di LAN/HP) lewat env `RUSHTIFY_URL`, atau tambahan query lewat
/// env `RUSHTIFY_QUERY` (mis. `perf=1`).
fn app_url() -> String {
    match std::env::var("RUSHTIFY_URL") {
        Ok(u) if !u.trim().is_empty() => u.trim().to_string(),
        _ => {
            let q = std::env::var("RUSHTIFY_QUERY").unwrap_or_default();
            if q.trim().is_empty() {
                APP_URL.to_string()
            } else {
                let q = q.trim().trim_start_matches('?');
                format!("{APP_URL}/?{q}")
            }
        }
    }
}

fn is_local_url(url: &str) -> bool {
    url.starts_with("http://127.0.0.1:") || url.starts_with("http://localhost:")
}

struct Engine(Mutex<Option<Child>>);

fn port_open() -> bool {
    let addr = SocketAddr::from(([127, 0, 0, 1], PORT));
    TcpStream::connect_timeout(&addr, Duration::from_millis(250)).is_ok()
}

fn exe_dir() -> PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|p| p.to_path_buf()))
        .unwrap_or_else(|| PathBuf::from("."))
}

fn same_file(a: &Path, b: &Path) -> bool {
    match (a.canonicalize(), b.canonicalize()) {
        (Ok(x), Ok(y)) => x == y,
        _ => false,
    }
}

/// Cari binary engine di sekitar shell. Urutan: folder shell, folder induk
/// (mode pengembangan: target/release), lalu folder kerja.
fn find_engine() -> Option<PathBuf> {
    let me = std::env::current_exe().ok();
    let here = exe_dir();
    let cwd = std::env::current_dir().unwrap_or_else(|_| here.clone());

    let mut dirs: Vec<PathBuf> = vec![
        here.clone(),
        here.join("resources"),
        here.join("../Resources"),
        here.join("../Resources/resources"),
        here.join("../lib/RushTune"),
        here.join("../lib/RushTune/resources"),
        here.join("../share/rushtune"),
        here.join(".."),
        cwd.clone(),
        cwd.join(".."),
    ];
    #[cfg(target_os = "linux")]
    {
        dirs.push(PathBuf::from("/usr/lib/RushTune"));
        dirs.push(PathBuf::from("/usr/lib/RushTune/resources"));
        dirs.push(PathBuf::from("/usr/share/rushtune"));
    }
    dirs.dedup();

    #[cfg(windows)]
    let names = ["rushtune-engine.exe", "rushtune.exe", "rushtify-engine.exe", "rushtify.exe"];
    #[cfg(not(windows))]
    let names = ["rushtune-engine", "rushtune", "rushtify-engine", "rushtify"];

    // Utamakan folder yang juga punya web-ui atau database (instalasi nyata).
    for d in &dirs {
        let looks_like_app = d.join("web-ui").exists() || d.join("rushtune.db").exists() || d.join("rushtify.db").exists();
        if !looks_like_app {
            continue;
        }
        for n in names {
            let p = d.join(n);
            if p.exists() && me.as_ref().map_or(true, |m| !same_file(&p, m)) {
                return Some(p);
            }
        }
    }
    for d in &dirs {
        for n in names {
            let p = d.join(n);
            if p.exists() && me.as_ref().map_or(true, |m| !same_file(&p, m)) {
                return Some(p);
            }
        }
    }
    None
}

fn render_app_icon_rgba(icon_id: &str) -> Vec<u8> {
    let (bg, fg): ([u8; 3], [u8; 3]) = match icon_id.to_ascii_lowercase().as_str() {
        "amoled" => ([0, 0, 0], [255, 255, 255]),
        "crimson" => ([28, 7, 12], [255, 59, 92]),
        "cyan" => ([4, 21, 28], [0, 229, 255]),
        "violet" => ([20, 9, 31], [168, 85, 247]),
        "gold" => ([26, 18, 4], [245, 158, 11]),
        _ => ([8, 20, 13], [30, 215, 96]),
    };
    let size = 64usize;
    let mut buf = vec![0u8; size * size * 4];
    for y in 0..size {
        for x in 0..size {
            let fx = (x as f32 + 0.5) / size as f32 * 100.0;
            let fy = (y as f32 + 0.5) / size as f32 * 100.0;
            let dx = fx - 50.0;
            let dy = fy - 50.0;
            let dist = (dx * dx + dy * dy).sqrt();
            if dist > 48.0 {
                continue;
            }
            let mut r = bg[0];
            let mut g = bg[1];
            let mut b = bg[2];
            let mut a = 255u8;
            if dist > 46.5 {
                let t = ((48.0 - dist) / 1.5).clamp(0.0, 1.0);
                a = (t * 255.0) as u8;
            }
            // Outer neon ring
            if (41.5..=46.0).contains(&dist) {
                r = fg[0];
                g = fg[1];
                b = fg[2];
            }
            // Bold R glyph approximation
            let in_stem = (28.0..=39.5).contains(&fx) && (27.0..=75.0).contains(&fy);
            let in_top_bar = (28.0..=62.0).contains(&fx) && (27.0..=38.0).contains(&fy);
            let in_mid_bar = (28.0..=62.0).contains(&fx) && (48.0..=58.0).contains(&fy);
            let bd = ((fx - 58.0).powi(2) + (fy - 42.5).powi(2)).sqrt();
            let in_bowl = fx >= 55.0 && (7.5..=15.5).contains(&bd);
            let leg_line = (fx - 45.0) - (fy - 55.0) * 1.05;
            let in_leg = fy >= 54.0 && fy <= 75.0 && fx >= 44.0 && fx <= 73.0 && leg_line.abs() <= 6.2;
            // Two speed dots
            let d1 = ((fx - 76.0).powi(2) + (fy - 27.0).powi(2)).sqrt();
            let d2 = ((fx - 82.0).powi(2) + (fy - 37.5).powi(2)).sqrt();
            if in_stem || in_top_bar || in_mid_bar || in_bowl || in_leg || d1 <= 3.5 || d2 <= 2.9 {
                r = fg[0];
                g = fg[1];
                b = fg[2];
            }
            let idx = (y * size + x) * 4;
            buf[idx] = r;
            buf[idx + 1] = g;
            buf[idx + 2] = b;
            buf[idx + 3] = a;
        }
    }
    buf
}

#[tauri::command]
fn set_app_icon(window: tauri::WebviewWindow, icon_id: String) -> Result<(), String> {
    let rgba = render_app_icon_rgba(&icon_id);
    let img = tauri::image::Image::new_owned(rgba, 64, 64);
    window.set_icon(img).map_err(|e| e.to_string())
}

fn spawn_engine(engine: &Path) -> std::io::Result<Child> {
    let mut cmd = Command::new(engine);
    // Folder kerja = folder engine supaya database & web-ui ditemukan konsisten.
    if let Some(dir) = engine.parent() {
        cmd.current_dir(dir);
    }
    // Beri tahu engine bahwa jendela sudah diurus shell Tauri.
    cmd.env("RUSHTIFY_SHELL", "1");
    cmd.stdin(std::process::Stdio::null());
    cmd.stdout(std::process::Stdio::null());
    cmd.stderr(std::process::Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.spawn()
}

fn main() {
    let mut engine_child: Option<Child> = None;
    let target_url = app_url();
    // Engine lokal hanya dinyalakan bila jendela memang menunjuk server lokal 7180.
    let need_local_engine = target_url == APP_URL
        || target_url.starts_with("http://127.0.0.1:7180/")
        || target_url.starts_with("http://localhost:7180/");

    if need_local_engine && !port_open() {
        match find_engine() {
            Some(engine) => match spawn_engine(&engine) {
                Ok(child) => {
                    engine_child = Some(child);
                }
                Err(e) => eprintln!("[RushTune] Gagal menjalankan engine {}: {e}", engine.display()),
            },
            None => eprintln!("[RushTune] Binary engine tidak ditemukan di folder aplikasi."),
        }
    }

    let app = tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![set_app_icon])
        .setup(move |app| {
            app.manage(Engine(Mutex::new(engine_child)));

            // Jendela utama dibuat manual dari konfigurasi (`create: false`)
            // supaya bisa dipasangi handler `on_new_window`: popup login Google
            // / Spotify / Last.fm dibuka sebagai jendela Tauri, tautan luar ke
            // browser sistem.
            let win_cfg = app
                .config()
                .app
                .windows
                .first()
                .cloned()
                .expect("konfigurasi jendela utama tidak ditemukan");
            let popup_app = app.handle().clone();
            match WebviewWindowBuilder::from_config(app.handle(), &win_cfg) {
                Ok(builder) => {
                    let builder = builder.on_new_window(move |url, features| {
                        handle_new_window(&popup_app, url, features)
                    });
                    if let Err(e) = builder.build() {
                        eprintln!("[RushTune] Gagal membuat jendela utama: {e}");
                    }
                }
                Err(e) => eprintln!("[RushTune] Konfigurasi jendela utama tidak valid: {e}"),
            }

            let handle = app.handle().clone();

            let target_url = target_url.clone();
            let wait_local = need_local_engine;
            std::thread::spawn(move || {
                let start = Instant::now();
                let mut ready = if wait_local { port_open() } else { true };
                while !ready && start.elapsed() < Duration::from_secs(30) {
                    std::thread::sleep(Duration::from_millis(120));
                    ready = port_open();
                }

                if let Some(win) = handle.get_webview_window("main") {
                    if ready {
                        match target_url.parse::<Url>() {
                            Ok(url) => {
                                if let Err(e) = win.navigate(url) {
                                    eprintln!("[RushTune] Gagal membuka UI: {e}");
                                    let _ = win.eval("window.__rushtifyTimeout && window.__rushtifyTimeout()");
                                }
                            }
                            Err(e) => eprintln!("[RushTune] URL tidak valid: {e}"),
                        }
                    } else {
                        let _ = win.eval("window.__rushtifyTimeout && window.__rushtifyTimeout()");
                    }
                    let _ = win.set_focus();
                }
            });

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("gagal membangun aplikasi Tauri");

    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            if let Some(state) = handle.try_state::<Engine>() {
                if let Ok(mut guard) = state.0.lock() {
                    if let Some(mut child) = guard.take() {
                        let _ = child.kill();
                        let _ = child.wait();
                    }
                }
            }
        }
    });
}
