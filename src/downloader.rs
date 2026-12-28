use crate::resolver;

/// Nama subfolder di dalam folder unduhan untuk lagu Favorit (hasil auto-cache).
pub const FAVORITES_SUBDIR: &str = "Favorit";
/// Nama subfolder untuk lagu dari folder Musik Lokal pengguna (cache offline).
pub const LOCAL_SUBDIR: &str = "Lokal";

/// Folder unduhan publik yang terlihat pengguna di pengelola file desktop.
/// Desktop: ~/Music/RushTune (atau %USERPROFILE%\Music\RushTune).
///
/// Android: SELALU `None`. Proses engine (Rust, berjalan di proses `:audio`)
/// tidak boleh menulis langsung ke /storage/emulated/0 karena scoped storage
/// menolak tulis native (dan HOME bisa saja menunjuk folder aplikasi). Engine
/// menulis ke folder privat `files/downloads`, lalu MainActivity mem-publish
/// salinannya ke `Music/RushTune[/Favorit|/Lokal]` lewat MediaStore.
pub fn public_downloads_dir() -> Option<PathBuf> {
    #[cfg(target_os = "android")]
    {
        return None;
    }
    #[cfg(not(target_os = "android"))]
    {
        if let Ok(home) = std::env::var("HOME") {
            if !home.trim().is_empty() {
                return Some(Path::new(&home).join("Music").join("RushTune"));
            }
        }
        if let Ok(userprofile) = std::env::var("USERPROFILE") {
            if !userprofile.trim().is_empty() {
                return Some(Path::new(&userprofile).join("Music").join("RushTune"));
            }
        }
        None
    }
}

/// Cek nyata apakah folder bisa ditulis (create_dir_all saja bisa sukses untuk
/// folder yang sudah ada meski read-only / milik user lain).
pub fn dir_is_writable(dir: &Path) -> bool {
    let probe = dir.join(".rushtune_write_test");
    match fs::write(&probe, b"ok") {
        Ok(_) => {
            let _ = fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

/// Pindahkan file unduhan lama dari folder privat ke folder publik (sekali,
/// best-effort) supaya lagu yang sudah terunduh langsung terlihat di
/// folder Download/Music HP dan di Unduhan Offline.
pub fn migrate_downloads(old_dir: &Path, new_dir: &Path) -> usize {
    if old_dir == new_dir {
        return 0;
    }
    let _ = fs::create_dir_all(new_dir);
    let mut moved = 0usize;
    let exts = ["webm", "mp3", "m4a", "flac", "ogg", "wav", "opus"];
    let audio_exts: Vec<String> = exts.iter().map(|s| s.to_string()).collect();
    let mut names: Vec<String> = Vec::new();
    if let Ok(entries) = fs::read_dir(old_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let is_audio = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|x| audio_exts.iter().any(|a| a.eq_ignore_ascii_case(x)))
                .unwrap_or(false);
            let name = match path.file_name().and_then(|n| n.to_str()) {
                Some(n) => n.to_string(),
                None => continue,
            };
            if is_audio || name == "metadata.json" || name.ends_with(".lrc") || name.ends_with(".lyrics.json") {
                names.push(name);
            }
        }
    }
    for name in names {
        let src = old_dir.join(&name);
        let dst = new_dir.join(&name);
        if dst.exists() {
            continue;
        }
        if fs::rename(&src, &dst).is_err() {
            let _ = fs::copy(&src, &dst);
            let _ = fs::remove_file(&src);
        }
        moved += 1;
    }
    moved
}
use crate::types::LyricDocument;
use crate::LyricsEngineCore;
use futures::StreamExt;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use tokio::io::AsyncWriteExt;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadedTrack {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub duration: String,
    pub thumbnail: String,
    pub file_name: String,
    pub file_size: u64,
    pub download_date: String,
    #[serde(default)]
    pub has_lyrics: bool,
    #[serde(default)]
    pub lyrics_file: Option<String>,
}

fn parse_duration_to_secs(d: &str) -> u64 {
    let parts: Vec<&str> = d.split(':').collect();
    if parts.len() == 2 {
        let min = parts[0].parse::<u64>().unwrap_or(0);
        let sec = parts[1].parse::<u64>().unwrap_or(0);
        min * 60 + sec
    } else if parts.len() == 3 {
        let hr = parts[0].parse::<u64>().unwrap_or(0);
        let min = parts[1].parse::<u64>().unwrap_or(0);
        let sec = parts[2].parse::<u64>().unwrap_or(0);
        hr * 3600 + min * 60 + sec
    } else {
        parts[0].parse::<u64>().unwrap_or(200)
    }
}

pub fn convert_doc_to_lrc(doc: &LyricDocument) -> String {
    let mut out = String::new();
    out.push_str(&format!("[ti:{}]\n", doc.title));
    out.push_str(&format!("[ar:{}]\n", doc.artist));
    out.push_str("[by:Rushtify Native Engine]\n\n");
    for line in &doc.lines {
        let mins = line.time / 60000;
        let secs = (line.time % 60000) / 1000;
        let csecs = (line.time % 1000) / 10;
        out.push_str(&format!(
            "[{:02}:{:02}.{:02}]{}\n",
            mins, secs, csecs, line.text
        ));
        if let Some(ref trans) = line.translated_text {
            if !trans.is_empty() && trans != &line.text {
                out.push_str(&format!(
                    "[{:02}:{:02}.{:02}]{}\n",
                    mins, secs, csecs, trans
                ));
            }
        }
    }
    out
}

#[derive(Clone)]
pub struct Downloader {
    pub downloads_dir: PathBuf,
}

impl Downloader {
    /// Klon murah (hanya path) untuk resolve_download_target di downloads_api.rs.
    pub fn clone_downloader(&self) -> Self {
        Self { downloads_dir: self.downloads_dir.clone() }
    }

    pub fn new<P: AsRef<Path>>(dir: P) -> Self {
        let p = dir.as_ref().to_path_buf();
        if !p.exists() {
            let _ = fs::create_dir_all(&p);
        }
        Self { downloads_dir: p }
    }

    pub fn list_downloads(&self) -> Vec<DownloadedTrack> {
        let mut list: Vec<DownloadedTrack> = Vec::new();
        let meta_file = self.downloads_dir.join("metadata.json");
        if meta_file.exists() {
            if let Ok(content) = fs::read_to_string(&meta_file) {
                if let Ok(parsed) = serde_json::from_str::<Vec<DownloadedTrack>>(&content) {
                    list = parsed;
                }
            }
        }
        // Fallback: pindai file audio langsung di folder unduhan bila metadata.json kosong/belum sinkron.
        // Subfolder Favorit/Lokal ikut dipindai supaya lagu favorit & lokal
        // yang ter-cache di sana tetap muncul di Unduhan Offline/Koleksi.
        let mut known_files: std::collections::HashSet<String> =
            list.iter().map(|t| t.file_name.to_lowercase()).collect();
        let mut scan_dirs: Vec<(PathBuf, Option<&'static str>)> = vec![(self.downloads_dir.clone(), None)];
        for sub in [FAVORITES_SUBDIR, LOCAL_SUBDIR] {
            let d = self.downloads_dir.join(sub);
            if d.is_dir() {
                scan_dirs.push((d, Some(if sub == FAVORITES_SUBDIR { "Favorit" } else { "Lokal" })));
            }
        }
        for (scan_dir, scope) in scan_dirs {
            if let Ok(entries) = fs::read_dir(&scan_dir) {
            let mut added = false;
            for entry in entries.flatten() {
                let path = entry.path();
                if !path.is_file() {
                    continue;
                }
                let ext = path
                    .extension()
                    .and_then(|e| e.to_str())
                    .unwrap_or("")
                    .to_lowercase();
                if !matches!(ext.as_str(), "webm" | "mp3" | "m4a" | "flac" | "ogg" | "wav" | "opus") {
                    continue;
                }
                let fname = match path.file_name().and_then(|n| n.to_str()) {
                    Some(n) => n.to_string(),
                    None => continue,
                };
                if known_files.contains(&fname.to_lowercase()) {
                    continue;
                }
                let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or(&fname);
                let (artist, title) = match stem.split_once(" - ") {
                    Some((a, t)) => (a.trim().to_string(), t.trim().to_string()),
                    None => ("Musik Unduhan".to_string(), stem.trim().to_string()),
                };
                let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
                // Lirik bisa sefolder dengan audio (subfolder Favorit/Lokal ikut dicek).
                let lrc_name = format!("{}.lrc", stem);
                let has_lyrics = scan_dir.join(&lrc_name).exists()
                    || self.downloads_dir.join(&lrc_name).exists();
                let id = format!("local_{}", fname.chars().filter(|c| c.is_alphanumeric()).take(16).collect::<String>());
                known_files.insert(fname.to_lowercase());
                // file_name memakai path relatif terhadap downloads_dir agar
                // handler /downloads/<file> bisa membuka file di subfolder.
                let rel_name = match scope {
                    Some("Favorit") => format!("{}/{}", FAVORITES_SUBDIR, fname),
                    Some("Lokal") => format!("{}/{}", LOCAL_SUBDIR, fname),
                    _ => fname,
                };
                list.push(DownloadedTrack {
                    id,
                    title,
                    artist,
                    duration: String::new(),
                    thumbnail: String::new(),
                    file_name: rel_name,
                    file_size: size,
                    download_date: "Offline".to_string(),
                    has_lyrics,
                    lyrics_file: if has_lyrics { Some(lrc_name) } else { None },
                });
                added = true;
            }
            if added {
                self.save_metadata(&list);
            }
            }
        }
        list
    }

    /// Salin hasil unduhan dari folder custom (param download_dir) ke folder
    /// unduhan utama + daftarkan di metadata.json utama. Tanpa ini, lagu yang
    /// diunduh ke folder custom tidak pernah muncul di Unduhan Offline/Koleksi
    /// dan tidak bisa diputar lewat /downloads/<file>.
    pub fn mirror_from(&self, other: &Downloader, track_id: &str) -> bool {
        let src_list = other.list_downloads();
        let Some(track) = src_list.iter().find(|t| t.id == track_id).cloned() else {
            return false;
        };
        let src_file = other.downloads_dir.join(&track.file_name);
        let dst_file = self.downloads_dir.join(&track.file_name);
        if track.file_name.contains('/') {
            if let Some(parent) = dst_file.parent() {
                let _ = fs::create_dir_all(parent);
            }
        }
        if src_file.exists() && !dst_file.exists() {
            if fs::copy(&src_file, &dst_file).is_err() {
                return false;
            }
        }
        if let Some(lrc) = &track.lyrics_file {
            let s = other.downloads_dir.join(lrc);
            let d = self.downloads_dir.join(lrc);
            if s.exists() && !d.exists() {
                let _ = fs::copy(&s, &d);
            }
        }
        let mut current = self.list_downloads();
        current.retain(|t| t.id != track.id);
        current.insert(0, track);
        self.save_metadata(&current);
        true
    }

    pub fn save_metadata(&self, list: &[DownloadedTrack]) {
        let meta_file = self.downloads_dir.join("metadata.json");
        if let Ok(serialized) = serde_json::to_string_pretty(list) {
            let _ = fs::write(meta_file, serialized);
        }
    }

    pub fn delete_download(&self, id: &str) -> bool {
        let mut list = self.list_downloads();
        if let Some(pos) = list.iter().position(|t| t.id == id) {
            let track = list.remove(pos);
            let file_path = self.downloads_dir.join(&track.file_name);
            let _ = fs::remove_file(file_path);
            if let Some(ref lrc) = track.lyrics_file {
                let lrc_path = self.downloads_dir.join(lrc);
                let _ = fs::remove_file(lrc_path);
            }
            let safe_title = track
                .title
                .replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "_")
                .trim()
                .to_string();
            let safe_artist = track
                .artist
                .replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "_")
                .trim()
                .to_string();
            let json_path = self
                .downloads_dir
                .join(format!("{} - {}.lyrics.json", safe_artist, safe_title));
            let _ = fs::remove_file(json_path);

            self.save_metadata(&list);
            true
        } else {
            false
        }
    }

    pub async fn download_stream(
        &self,
        client: &reqwest::Client,
        lyrics_engine: Option<&LyricsEngineCore>,
        id: &str,
        title: &str,
        artist: &str,
        duration: &str,
        thumbnail: &str,
        stream_url_opt: Option<&str>,
    ) -> Result<DownloadedTrack, Box<dyn std::error::Error + Send + Sync>> {
        let safe_title = title
            .replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "_")
            .trim()
            .to_string();
        let safe_artist = artist
            .replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "_")
            .trim()
            .to_string();
        let base_name = format!("{} - {}", safe_artist, safe_title);
        let file_name = format!("{}.webm", base_name);
        let dest_path = self.downloads_dir.join(&file_name);

        println!(
            "[Downloader] Starting Native Rust Download: \"{}\" -> {:?}",
            title, dest_path
        );

        // 1. Resolve Audio Stream URL
        let resolved_url = if let Some(u) = stream_url_opt {
            if !u.trim().is_empty() {
                u.to_string()
            } else {
                let info = resolver::resolve_audio_stream_with_fallback(id, title, artist).await?;
                info.stream_url
            }
        } else {
            let info = resolver::resolve_audio_stream_with_fallback(id, title, artist).await?;
            info.stream_url
        };

        // 2. Fetch and stream audio bytes directly to disk via Reqwest (multi-UA fallback on 403/410)
        let uas = [
            "com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12; en_US; Quest 3; Build/SQ3A.220605.009.A1; Cronet/132.0.6808.3)",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            "com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X;)",
        ];
        let mut resp_opt = None;
        let mut last_status = reqwest::StatusCode::FORBIDDEN;
        for ua in uas {
            let r = client
                .get(&resolved_url)
                .header("User-Agent", ua)
                .header("Accept", "*/*")
                .header("Accept-Encoding", "identity;q=1, *;q=0")
                .send()
                .await?;
            if r.status().is_success() {
                resp_opt = Some(r);
                break;
            }
            last_status = r.status();
            if r.status() != reqwest::StatusCode::FORBIDDEN && r.status() != reqwest::StatusCode::GONE {
                return Err(format!("HTTP audio stream error: status {}", r.status()).into());
            }
        }
        let resp = resp_opt.ok_or_else(|| format!("HTTP audio stream error: status {}", last_status))?;

        let mut file = tokio::fs::File::create(&dest_path).await?;
        let mut stream = resp.bytes_stream();
        let mut file_size: u64 = 0;
        while let Some(chunk_res) = stream.next().await {
            let chunk = chunk_res?;
            file.write_all(&chunk).await?;
            file_size += chunk.len() as u64;
        }
        file.flush().await?;

        println!(
            "[Downloader] Audio file saved: {:?} ({} bytes)",
            dest_path, file_size
        );

        // 3. Fetch and save synchronized lyrics (.lrc and .lyrics.json)
        let mut has_lyrics = false;
        let mut lyrics_file = None;

        if let Some(engine) = lyrics_engine {
            println!(
                "[Downloader] Fetching synchronized lyrics for \"{}\"...",
                title
            );
            let dur_secs = parse_duration_to_secs(duration);
            if let Some(doc) = engine.get_lyrics(title, artist, dur_secs, "id").await {
                let lrc_content = convert_doc_to_lrc(&doc);
                let lrc_file_name = format!("{}.lrc", base_name);
                let lrc_path = self.downloads_dir.join(&lrc_file_name);
                if let Ok(_) = fs::write(&lrc_path, lrc_content) {
                    println!("[Downloader] Synchronized .lrc saved: {:?}", lrc_path);
                    has_lyrics = true;
                    lyrics_file = Some(lrc_file_name);
                }

                // Also save JSON lyrics AST for full rich AMLL rendering
                let json_file_name = format!("{}.lyrics.json", base_name);
                let json_path = self.downloads_dir.join(&json_file_name);
                if let Ok(json_str) = serde_json::to_string_pretty(&doc) {
                    let _ = fs::write(&json_path, json_str);
                    println!("[Downloader] Rich AMLL lyrics JSON saved: {:?}", json_path);
                }
            } else {
                println!(
                    "[Downloader] No online lyrics found for \"{}\", offline audio ready.",
                    title
                );
            }
        }

        let track = DownloadedTrack {
            id: id.to_string(),
            title: title.to_string(),
            artist: artist.to_string(),
            duration: duration.to_string(),
            thumbnail: thumbnail.to_string(),
            file_name,
            file_size,
            download_date: "Offline".to_string(),
            has_lyrics,
            lyrics_file,
        };

        let mut current = self.list_downloads();
        current.retain(|t| t.id != id);
        current.insert(0, track.clone());
        self.save_metadata(&current);

        println!(
            "[Downloader] Download completed successfully: {} (has_lyrics: {})",
            title, has_lyrics
        );

        Ok(track)
    }
}
