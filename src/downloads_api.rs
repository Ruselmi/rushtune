//! Handler unduhan bersama (dipakai desktop main.rs dan Android lib.rs).
//!
//! Logika satu kali di sini agar perbaikan bug tidak perlu dilakukan dua kali:
//! - unduhan ke folder custom dicerminkan (mirror) ke folder utama agar
//!   muncul di Unduhan Offline/Koleksi dan bisa diputar.
//! - unduhan subfolder Favorit/Lokal tetap di subfolder (ditemukan scan).

use std::collections::HashMap;

/// Ambil downloader aktif untuk satu unduhan.
/// Mengembalikan (active, temp) — temp adalah downloader folder lain bila
/// tujuan bukan folder utama; pemanggil mencerminkannya bila perlu.
pub fn resolve_download_target(
    main_dl: &crate::downloader::Downloader,
    params: &HashMap<String, String>,
) -> (
    crate::downloader::Downloader,
    Option<crate::downloader::Downloader>,
) {
    let downloads_dir = &main_dl.downloads_dir;
    let subfolder = params
        .get("subfolder")
        .map(|s| s.trim().to_lowercase())
        .unwrap_or_default();
    let sub_dl = if subfolder == "favorites" || subfolder == "local" {
        let sub = if subfolder == "favorites" {
            crate::downloader::FAVORITES_SUBDIR
        } else {
            crate::downloader::LOCAL_SUBDIR
        };
        Some(crate::downloader::Downloader::new(downloads_dir.join(sub)))
    } else {
        None
    };
    let custom_dir = params
        .get("download_dir")
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && !s.contains('%') && !s.starts_with('~'));
    let temp_dl = sub_dl.or_else(|| {
        custom_dir
            .as_ref()
            .filter(|d| std::path::Path::new(d.as_str()) != downloads_dir.as_path())
            .map(|d| crate::downloader::Downloader::new(d.clone()))
    });
    let active = temp_dl
        .clone()
        .unwrap_or_else(|| main_dl.clone_downloader());
    (active, temp_dl)
}

/// Apakah hasil unduhan harus dicerminkan ke folder utama?
/// Hanya unduhan folder-custom (bukan subfolder Favorit/Lokal).
pub fn should_mirror(params: &HashMap<String, String>) -> bool {
    let subfolder = params
        .get("subfolder")
        .map(|s| s.trim().to_lowercase())
        .unwrap_or_default();
    subfolder.is_empty()
}

/// Respons daftar unduhan (satu format untuk desktop & Android).
pub fn downloads_list_json(list: &[crate::downloader::DownloadedTrack]) -> serde_json::Value {
    serde_json::json!({ "downloads": list, "count": list.len() })
}
