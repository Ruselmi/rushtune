use crate::parsers::krc::{decrypt_krc, parse_krc};
use crate::parsers::lrc::parse_lrc;
use crate::parsers::ttml::parse_ttml;
use crate::parsers::yrc::parse_yrc;
use crate::types::LyricLine;
use base64::Engine;

pub struct CandidateResult {
    pub provider: String,
    pub is_word_synced: bool,
    pub quality_score: u32,
    pub lines: Vec<LyricLine>,
}

fn is_artist_match(expected: &str, candidate: &str) -> bool {
    let exp = expected.trim().to_lowercase();
    let cand = candidate.trim().to_lowercase();
    if exp.is_empty() || cand.is_empty() {
        return true;
    }
    if exp == cand || cand.contains(&exp) || exp.contains(&cand) {
        return true;
    }
    // Check first word of artist (e.g. "Slank" in "Slank Music" or "Sheila On 7")
    let first_exp = exp.split_whitespace().next().unwrap_or("");
    let first_cand = cand.split_whitespace().next().unwrap_or("");
    if !first_exp.is_empty() && first_exp == first_cand {
        return true;
    }
    false
}

/// Normalisasi judul lagu untuk pencocokan: huruf kecil, buang isi tanda kurung
/// (mis. "(Official Video)", "[Remastered]"), buang penanda versi, sisakan huruf/angka.
fn normalize_title(raw: &str) -> String {
    let mut s = raw.trim().to_lowercase();
    for _ in 0..4 {
        let mut out = String::with_capacity(s.len());
        let mut depth = 0i32;
        for ch in s.chars() {
            match ch {
                '(' | '[' | '{' => depth += 1,
                ')' | ']' | '}' => depth = (depth - 1).max(0),
                _ if depth == 0 => out.push(ch),
                _ => {}
            }
        }
        if out == s {
            break;
        }
        s = out;
    }
    let mut cleaned = String::with_capacity(s.len());
    for part in s.split(" - ") {
        let p = part.trim();
        if p.is_empty() {
            continue;
        }
        let is_marker = [
            "topic", "official", "lyric", "audio", "video", "mv", "remaster", "version",
            "versi", "single", "album", "hd", "hq",
        ]
        .iter()
        .any(|m| p == *m || p.starts_with(&format!("{} ", m)));
        if is_marker && !cleaned.is_empty() {
            continue;
        }
        if !cleaned.is_empty() {
            cleaned.push(' ');
        }
        cleaned.push_str(p);
    }
    let mut stop = cleaned.len();
    for marker in [" feat.", " feat ", " ft.", " ft ", " featuring "] {
        if let Some(pos) = cleaned.find(marker) {
            stop = stop.min(pos);
        }
    }
    cleaned.truncate(stop);
    // Sisakan huruf/angka dan satu spasi pemisah kata (jangan digabung).
    let mut out = String::with_capacity(cleaned.len());
    let mut last_space = true;
    for ch in cleaned.chars() {
        if ch.is_alphanumeric() {
            out.push(ch);
            last_space = false;
        } else if !last_space {
            out.push(' ');
            last_space = true;
        }
    }
    out.trim().to_string()
}

fn title_tokens(s: &str) -> Vec<String> {
    s.split(|c: char| !c.is_alphanumeric())
        .filter(|t| !t.is_empty())
        .map(|t| t.to_string())
        .collect()
}

/// Cocokkan judul hasil provider dengan judul lagu yang diputar.
/// Longgar untuk edisi/versi ("Official Video", "Remastered") tetapi menolak lagu lain.
pub fn title_matches_expected(expected: &str, candidate: &str) -> bool {
    let e = normalize_title(expected);
    let c = normalize_title(candidate);
    if e.is_empty() || c.is_empty() {
        return true;
    }
    if e == c {
        return true;
    }
    let et = title_tokens(&e);
    let ct = title_tokens(&c);
    if et.is_empty() || ct.is_empty() {
        return false;
    }
    // Judul satu kata: hanya boleh sama dengan kata pertama judul kandidat
    // ("Harvey" vs "Harvey - Her's"), bukan muncul di tengah judul lagu lain
    // ("Doremi" vs "Budi Doremi - Melukis Senja").
    if et.len() == 1 || ct.len() == 1 {
        return et[0] == ct[0];
    }
    let (short, long) = if et.len() <= ct.len() {
        (&et, &ct)
    } else {
        (&ct, &et)
    };
    // Judul yang dicari muncul utuh sebagai potongan kata berurutan di judul
    // kandidat (mis. "melukis senja" di "budi doremi melukis senja").
    if long
        .windows(short.len())
        .any(|w| w == short.as_slice())
    {
        return true;
    }
    // Versi dengan sedikit tambahan kata (mis. "Acoustic", "Remix").
    let common = short.iter().filter(|t| long.contains(t)).count();
    common >= 2 && (common as f32 / short.len() as f32) >= 0.75
}

pub async fn fetch_lrclib(
    client: &reqwest::Client,
    title: &str,
    artist: &str,
    duration: u64,
) -> Option<CandidateResult> {
    if duration > 0 {
        let url = format!(
            "https://lrclib.net/api/get?track_name={}&artist_name={}&duration={}",
            urlencoding::encode(title),
            urlencoding::encode(artist),
            duration
        );

        if let Ok(resp) = client
            .get(&url)
            .header("User-Agent", "Rushtify/1.0")
            .send()
            .await
        {
            if resp.status().is_success() {
                if let Ok(json_val) = resp.json::<serde_json::Value>().await {
                    if let Some(synced) = json_val.get("syncedLyrics").and_then(|v| v.as_str()) {
                        let lines = parse_lrc(synced);
                        let cand_artist = json_val
                            .get("artistName")
                            .and_then(|v| v.as_str())
                            .unwrap_or("");
                        let cand_title = json_val
                            .get("trackName")
                            .and_then(|v| v.as_str())
                            .unwrap_or("");
                        // Jangan terima lagu lain dari artis yang sama (mis. "Doremi" untuk "Melukis Senja").
                        let artist_ok = is_artist_match(artist, cand_artist);
                        let title_ok = title_matches_expected(title, cand_title);
                        if !lines.is_empty() && artist_ok && title_ok {
                            return Some(CandidateResult {
                                provider: "LRCLIB".to_string(),
                                is_word_synced: false,
                                quality_score: 98,
                                lines,
                            });
                        }
                    }
                }
            }
        }
    }

    // Search fallback: find synced lyrics by title and artist search
    let search_query = format!("{} {}", title.trim(), artist.trim());
    let search_url = format!(
        "https://lrclib.net/api/search?q={}",
        urlencoding::encode(&search_query)
    );

    if let Ok(resp) = client
        .get(&search_url)
        .header("User-Agent", "Rushtify/1.0")
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(json_arr) = resp.json::<Vec<serde_json::Value>>().await {
                // First pass: try to find an item with matching artist
                for item in &json_arr {
                    let cand_artist = item
                        .get("artistName")
                        .and_then(|v| v.as_str())
                        .unwrap_or("");
                    let cand_title = item
                        .get("trackName")
                        .and_then(|v| v.as_str())
                        .unwrap_or("");
                    if is_artist_match(artist, cand_artist)
                        && title_matches_expected(title, cand_title)
                    {
                        if let Some(synced) = item.get("syncedLyrics").and_then(|v| v.as_str()) {
                            let lines = parse_lrc(synced);
                            if !lines.is_empty() {
                                return Some(CandidateResult {
                                    provider: "LRCLIB".to_string(),
                                    is_word_synced: false,
                                    quality_score: 95,
                                    lines,
                                });
                            }
                        }
                    }
                }

                // Second pass: judul harus tetap cocok (versi cover/remaster boleh,
                // lagu lain dari artis yang sama tidak).
                for item in &json_arr {
                    let cand_title = item
                        .get("trackName")
                        .and_then(|v| v.as_str())
                        .unwrap_or("");
                    if !title_matches_expected(title, cand_title) {
                        continue;
                    }
                    if let Some(synced) = item.get("syncedLyrics").and_then(|v| v.as_str()) {
                        let lines = parse_lrc(synced);
                        if !lines.is_empty() {
                            return Some(CandidateResult {
                                provider: "LRCLIB".to_string(),
                                is_word_synced: false,
                                quality_score: 65,
                                lines,
                            });
                        }
                    }
                }
            }
        }
    }

    None
}

// ============================================================
// METROLIST-STYLE EXTRA PROVIDERS
// ============================================================

/// Katalog provider lirik yang didukung engine.
pub const PROVIDER_CATALOG: &[(&str, &str, &str, &str)] = &[
    (
        "betterlyrics",
        "BetterLyrics",
        "Lirik Apple Music dengan timing per kata, terjemahan, dan romanisasi.",
        "https://github.com/better-lyrics/better-lyrics",
    ),
    (
        "unison",
        "Unison",
        "Lirik komunitas word-synced (TTML Apple).",
        "https://unison.boidu.dev",
    ),
    (
        "lrcred",
        "Lrcred",
        "Lirik dari lrc.red dengan timing kata/baris.",
        "https://lrc.red",
    ),
    (
        "netease",
        "NetEase",
        "Lirik NetEase (YRC/KRC) dengan timing per kata.",
        "https://music.163.com",
    ),
    (
        "kugou",
        "KuGou",
        "Lirik KRC word-synced.",
        "https://www.kugou.com",
    ),
    (
        "lrclib",
        "LRCLIB",
        "Database lirik terbuka, sinkron per baris.",
        "https://lrclib.net",
    ),
    (
        "lyricsovh",
        "LyricsOVH",
        "Fallback lirik tanpa timing.",
        "https://lyrics.ovh",
    ),
];

/// ID provider internal dari nama tampilan (dipakai endpoint HTTP).
pub fn provider_id_for_name(name: &str) -> &'static str {
    match name {
        "BetterLyrics" => "betterlyrics",
        "Unison" => "unison",
        "Lrcred" => "lrcred",
        "NetEase" => "netease",
        "KuGou" => "kugou",
        "LRCLIB" => "lrclib",
        "LyricsOVH" => "lyricsovh",
        _ => "unknown",
    }
}

#[allow(dead_code)]
pub fn provider_name_for_id(id: &str) -> Option<&'static str> {
    PROVIDER_CATALOG
        .iter()
        .find(|(pid, _, _, _)| pid.eq_ignore_ascii_case(id))
        .map(|(_, name, _, _)| *name)
}

pub fn provider_url(name: &str) -> Option<String> {
    let id = provider_id_for_name(name);
    PROVIDER_CATALOG
        .iter()
        .find(|(pid, _, _, _)| *pid == id)
        .map(|(_, _, _, url)| (*url).to_string())
}

/// Katalog siap-kirim dalam bentuk JSON.
pub fn provider_catalog_json() -> serde_json::Value {
    let providers: Vec<serde_json::Value> = PROVIDER_CATALOG
        .iter()
        .map(|(id, name, description, url)| {
            let capabilities = match *id {
                "betterlyrics" | "unison" | "lrcred" | "netease" | "kugou" => {
                    vec!["word", "line", "translation", "romanization"]
                }
                "lrclib" => vec!["line"],
                _ => vec!["plain"],
            };
            serde_json::json!({
              "id": id,
              "name": name,
              "description": description,
              "url": url,
              "capabilities": capabilities,
            })
        })
        .collect();
    serde_json::json!({ "providers": providers })
}

/// Deteksi jenis timing dari dokumen lirik ("word", "line", atau "unsynced").
pub fn detect_timing(lines: &[LyricLine]) -> &'static str {
    if lines
        .iter()
        .any(|l| l.words.as_ref().map(|w| !w.is_empty()).unwrap_or(false))
    {
        "word"
    } else if lines.iter().any(|l| l.time > 0) {
        "line"
    } else {
        "unsynced"
    }
}

fn plain_lines(text: &str) -> Vec<LyricLine> {
    text.lines()
        .map(|l| l.trim())
        .filter(|l| !l.is_empty())
        .enumerate()
        .map(|(_, text)| LyricLine {
            time: 0,
            duration: 0,
            text: text.to_string(),
            words: None,
            roman_text: None,
            translated_text: None,
            ruby_html: None,
            agent: None,
            song_part: None,
            is_background: false,
        })
        .enumerate()
        .map(|(i, mut line)| {
            line.time = (i as u64) * 3500;
            line.duration = 3500;
            line
        })
        .collect()
}

/// BetterLyrics (Apple Music TTML via lyrics-api.boidu.dev).
pub async fn fetch_betterlyrics(
    client: &reqwest::Client,
    title: &str,
    artist: &str,
    duration: u64,
) -> Option<CandidateResult> {
    let title = title.trim();
    let artist = artist.trim();
    if title.is_empty() {
        return None;
    }

    let mut url = format!(
        "https://lyrics-api.boidu.dev/getLyrics?s={}&a={}",
        urlencoding::encode(title),
        urlencoding::encode(artist)
    );
    if duration > 0 {
        url.push_str(&format!("&d={}", duration));
    }

    let resp = client
        .get(&url)
        .header("User-Agent", "Rushtify/2.0")
        .header("Accept", "application/json")
        .timeout(std::time::Duration::from_secs(7))
        .send()
        .await
        .ok()?;

    if !resp.status().is_success() {
        return None;
    }

    let json: serde_json::Value = resp.json().await.ok()?;
    let ttml = json.get("ttml").and_then(|v| v.as_str())?;
    let lines = parse_ttml(ttml);
    if lines.is_empty() {
        return None;
    }
    let is_word = lines.iter().any(|l| l.words.is_some());
    Some(CandidateResult {
        provider: "BetterLyrics".to_string(),
        is_word_synced: is_word,
        quality_score: if is_word { 100 } else { 84 },
        lines,
    })
}

/// Unison (Apple TTML community database).
pub async fn fetch_unison(
    client: &reqwest::Client,
    title: &str,
    artist: &str,
    duration: u64,
    video_id: Option<&str>,
) -> Option<CandidateResult> {
    let title = title.trim();
    let artist = artist.trim();
    let url = match video_id.map(str::trim).filter(|v| !v.is_empty()) {
        Some(vid) => format!(
            "https://unison.boidu.dev/lyrics?v={}",
            urlencoding::encode(vid)
        ),
        None if !title.is_empty() => {
            let mut u = format!(
                "https://unison.boidu.dev/lyrics?song={}&artist={}",
                urlencoding::encode(title),
                urlencoding::encode(artist)
            );
            if duration > 0 {
                u.push_str(&format!("&duration={}", duration));
            }
            u
        }
        None => return None,
    };

    let resp = client
        .get(&url)
        .header("User-Agent", "Rushtify/2.0")
        .header("Accept", "application/json")
        .timeout(std::time::Duration::from_secs(7))
        .send()
        .await
        .ok()?;

    if !resp.status().is_success() {
        return None;
    }

    let json: serde_json::Value = resp.json().await.ok()?;
    if json.get("success").and_then(|v| v.as_bool()) == Some(false) {
        return None;
    }
    let data = json.get("data")?;
    let matched_artist = data.get("artist").and_then(|v| v.as_str()).unwrap_or("");
    if !artist.is_empty() && !matched_artist.is_empty() && !is_artist_match(artist, matched_artist)
    {
        return None;
    }
    // Bila respons menyertakan judul, pastikan bukan lagu lain dari artis yang sama.
    let matched_title = data
        .get("title")
        .or_else(|| data.get("song"))
        .or_else(|| data.get("trackName"))
        .or_else(|| data.get("name"))
        .and_then(|v| v.as_str())
        .unwrap_or("");
    if !title.is_empty()
        && !matched_title.is_empty()
        && !title_matches_expected(title, matched_title)
    {
        return None;
    }

    let raw_lyrics = data.get("lyrics").and_then(|v| v.as_str())?.trim();
    if raw_lyrics.is_empty() {
        return None;
    }
    let format = data
        .get("format")
        .and_then(|v| v.as_str())
        .unwrap_or("ttml")
        .to_lowercase();

    let lines = match format.as_str() {
        "ttml" => parse_ttml(raw_lyrics),
        "lrc" => parse_lrc(raw_lyrics),
        _ => plain_lines(raw_lyrics),
    };
    if lines.is_empty() {
        return None;
    }

    let is_word = lines.iter().any(|l| l.words.is_some());
    let timing = detect_timing(&lines);
    let base = match timing {
        "word" => 96,
        "line" => 78,
        _ => 58,
    };
    Some(CandidateResult {
        provider: "Unison".to_string(),
        is_word_synced: is_word,
        quality_score: base,
        lines,
    })
}

/// Lrcred (lrc.red): pencarian lalu ambil TTML.
pub async fn fetch_lrcred(
    client: &reqwest::Client,
    title: &str,
    artist: &str,
    duration: u64,
) -> Option<CandidateResult> {
    let title = title.trim();
    let artist = artist.trim();
    if title.is_empty() {
        return None;
    }

    let search_url = format!(
        "https://lrc.red/api/v1?q={}",
        urlencoding::encode(&format!("{} {}", title, artist))
    );
    let resp = client
        .get(&search_url)
        .header("User-Agent", "Rushtify/2.0")
        .header("Accept", "application/json")
        .timeout(std::time::Duration::from_secs(7))
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }

    let json: serde_json::Value = resp.json().await.ok()?;
    let results = json.get("results").and_then(|v| v.as_array())?;

    let mut chosen: Option<&serde_json::Value> = None;
    for item in results.iter().take(10) {
        let cand_artist = item
            .get("artist_name")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        if !artist.is_empty() && !cand_artist.is_empty() && !is_artist_match(artist, cand_artist) {
            continue;
        }
        let cand_title = item
            .get("track_name")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        if !title.is_empty()
            && !cand_title.is_empty()
            && !title_matches_expected(title, cand_title)
        {
            continue;
        }
        if duration > 0 {
            if let Some(cand_dur) = item.get("duration").and_then(|v| v.as_u64()) {
                if cand_dur.abs_diff(duration) > 12 {
                    continue;
                }
            }
        }
        chosen = Some(item);
        break;
    }
    let item = chosen?;

    let lyrics_url = item.get("lyricsUrl").and_then(|v| v.as_str())?;
    let full_url = if lyrics_url.starts_with("http") {
        lyrics_url.to_string()
    } else if lyrics_url.starts_with('/') {
        format!("https://lrc.red{}", lyrics_url)
    } else {
        format!("https://lrc.red/{}", lyrics_url)
    };

    let ttml_resp = client
        .get(&full_url)
        .header("User-Agent", "Rushtify/2.0")
        .timeout(std::time::Duration::from_secs(7))
        .send()
        .await
        .ok()?;
    if !ttml_resp.status().is_success() {
        return None;
    }
    let ttml = ttml_resp.text().await.ok()?;
    let lines = parse_ttml(&ttml);
    if lines.is_empty() {
        return None;
    }

    let timing_type = item
        .get("timing_type")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_lowercase();
    let is_word = timing_type == "word" || lines.iter().any(|l| l.words.is_some());
    let timing = detect_timing(&lines);
    let quality = match timing {
        "word" => 95,
        "line" => 80,
        _ => 60,
    };
    Some(CandidateResult {
        provider: "Lrcred".to_string(),
        is_word_synced: is_word,
        quality_score: quality,
        lines,
    })
}

/// Jalankan semua provider secara paralel dan kembalikan kandidat terurut.
pub async fn collect_candidates(
    client: &reqwest::Client,
    title: &str,
    artist: &str,
    duration: u64,
    video_id: Option<&str>,
    enabled: Option<&[String]>,
) -> Vec<CandidateResult> {
    let allow = |id: &str| -> bool {
        enabled
            .map(|list| list.iter().any(|x| x.eq_ignore_ascii_case(id)))
            .unwrap_or(true)
    };
    let (want_better, want_unison, want_lrcred, want_netease, want_kugou, want_lrclib, want_ovh) = (
        allow("betterlyrics"),
        allow("unison"),
        allow("lrcred"),
        allow("netease"),
        allow("kugou"),
        allow("lrclib"),
        allow("lyricsovh"),
    );

    let (better, unison, lrcred, netease, kugou, lrclib, ovh) = tokio::join!(
        async {
            if want_better {
                fetch_betterlyrics(client, title, artist, duration).await
            } else {
                None
            }
        },
        async {
            if want_unison {
                fetch_unison(client, title, artist, duration, video_id).await
            } else {
                None
            }
        },
        async {
            if want_lrcred {
                fetch_lrcred(client, title, artist, duration).await
            } else {
                None
            }
        },
        async {
            if want_netease {
                fetch_netease(client, title, artist).await
            } else {
                None
            }
        },
        async {
            if want_kugou {
                fetch_kugou(client, title, artist, duration).await
            } else {
                None
            }
        },
        async {
            if want_lrclib {
                fetch_lrclib(client, title, artist, duration).await
            } else {
                None
            }
        },
        async {
            if want_ovh {
                fetch_lyrics_ovh(client, title, artist).await
            } else {
                None
            }
        }
    );

    let mut candidates = Vec::new();
    if let Some(c) = better {
        candidates.push(c);
    }
    if let Some(c) = unison {
        candidates.push(c);
    }
    if let Some(c) = lrcred {
        candidates.push(c);
    }
    if let Some(c) = netease {
        candidates.push(c);
    }
    if let Some(c) = kugou {
        candidates.push(c);
    }
    if let Some(c) = lrclib {
        candidates.push(c);
    }
    if let Some(c) = ovh {
        candidates.push(c);
    }

    // Urutkan: word-synced dulu, lalu skor kualitas.
    candidates.sort_by(|a, b| {
        b.is_word_synced
            .cmp(&a.is_word_synced)
            .then_with(|| b.quality_score.cmp(&a.quality_score))
    });
    candidates
}

pub async fn fetch_netease(
    client: &reqwest::Client,
    title: &str,
    artist: &str,
) -> Option<CandidateResult> {
    let query = format!("{} {}", title, artist);
    let search_url = format!(
        "https://music.163.com/api/cloudsearch/pc?s={}&type=1&limit=10",
        urlencoding::encode(&query)
    );

    let search_resp = client
        .get(&search_url)
        .header("User-Agent", "Mozilla/5.0")
        .header("Referer", "https://music.163.com/")
        .send()
        .await
        .ok()?;

    let search_json: serde_json::Value = search_resp.json().await.ok()?;
    let songs = search_json
        .pointer("/result/songs")
        .and_then(|v| v.as_array())?;
    // Pilih hasil yang judul DAN artisnya cocok; jangan asal ambil hasil #0
    // (mis. query "Melukis Senja Budi Doremi" mengembalikan "Doremi" di posisi pertama).
    let mut chosen_song: Option<i64> = None;
    for song in songs.iter().take(10) {
        let cand_title = song.get("name").and_then(|v| v.as_str()).unwrap_or("");
        let cand_artist = song
            .pointer("/ar/0/name")
            .or_else(|| song.pointer("/artists/0/name"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        if !title_matches_expected(title, cand_title) {
            continue;
        }
        if !artist.trim().is_empty()
            && !cand_artist.trim().is_empty()
            && !is_artist_match(artist, cand_artist)
        {
            continue;
        }
        if let Some(id) = song.get("id").and_then(|v| v.as_i64()) {
            chosen_song = Some(id);
            break;
        }
    }
    let song_id = chosen_song?;

    let lyric_url = format!(
        "https://music.163.com/api/song/lyric?id={}&lv=1&kv=1&tv=1&rv=1",
        song_id
    );

    let lyric_resp = client
        .get(&lyric_url)
        .header("User-Agent", "Mozilla/5.0")
        .header("Referer", "https://music.163.com/")
        .send()
        .await
        .ok()?;

    let lyric_json: serde_json::Value = lyric_resp.json().await.ok()?;

    if let Some(yrc_raw) = lyric_json.pointer("/yrc/lyric").and_then(|v| v.as_str()) {
        let lines = parse_yrc(yrc_raw);
        if !lines.is_empty() {
            return Some(CandidateResult {
                provider: "NetEase".to_string(),
                is_word_synced: true,
                quality_score: 100,
                lines,
            });
        }
    }

    if let Some(lrc_raw) = lyric_json.pointer("/lrc/lyric").and_then(|v| v.as_str()) {
        let lines = parse_lrc(lrc_raw);
        if !lines.is_empty() {
            return Some(CandidateResult {
                provider: "NetEase".to_string(),
                is_word_synced: false,
                quality_score: 75,
                lines,
            });
        }
    }

    None
}

pub async fn fetch_kugou(
    client: &reqwest::Client,
    title: &str,
    artist: &str,
    duration: u64,
) -> Option<CandidateResult> {
    let query = format!("{} - {}", artist, title);
    let duration_ms = duration * 1000;
    let search_url = format!(
        "http://lyrics.kugou.com/v1/search?ver=1&man=yes&client=pc&keyword={}&duration={}&hash=",
        urlencoding::encode(&query),
        duration_ms
    );

    let search_resp = client
        .get(&search_url)
        .header("User-Agent", "Mozilla/5.0")
        .send()
        .await
        .ok()?;

    let search_json: serde_json::Value = search_resp.json().await.ok()?;
    let candidates = search_json.get("candidates").and_then(|v| v.as_array())?;
    // Iterasi kandidat: cocokkan judul, artis, dan (bila ada) durasi.
    let mut chosen: Option<&serde_json::Value> = None;
    for cand in candidates.iter().take(10) {
        let cand_song = cand.get("song").and_then(|v| v.as_str()).unwrap_or("");
        let cand_singer = cand.get("singer").and_then(|v| v.as_str()).unwrap_or("");
        if !cand_song.trim().is_empty() && !title_matches_expected(title, cand_song) {
            continue;
        }
        if !artist.trim().is_empty()
            && !cand_singer.trim().is_empty()
            && !is_artist_match(artist, cand_singer)
        {
            continue;
        }
        if duration > 0 {
            let cand_dur = cand.get("duration").and_then(|v| {
                v.as_u64()
                    .or_else(|| v.as_str().and_then(|s| s.trim().parse::<u64>().ok()))
            });
            if let Some(cd) = cand_dur {
                // KuGou memakai milidetik; abaikan bila nilainya tampak dalam detik.
                if cd > 1000 && cd.abs_diff(duration_ms) > 12_000 {
                    continue;
                }
            }
        }
        chosen = Some(cand);
        break;
    }
    let candidate = chosen?;
    let id = candidate.get("id")?.as_str()?;
    let accesskey = candidate.get("accesskey")?.as_str()?;

    let dl_url = format!(
        "http://lyrics.kugou.com/download?ver=1&client=pc&id={}&accesskey={}&fmt=krc&charset=utf8",
        id, accesskey
    );

    let dl_resp = client.get(&dl_url).send().await.ok()?;
    let dl_json: serde_json::Value = dl_resp.json().await.ok()?;
    let content_b64 = dl_json.get("content")?.as_str()?;

    let raw_bytes = base64::engine::general_purpose::STANDARD
        .decode(content_b64)
        .ok()?;

    let decrypted = decrypt_krc(&raw_bytes).ok()?;
    let lines = parse_krc(&decrypted);

    if !lines.is_empty() {
        Some(CandidateResult {
            provider: "KuGou".to_string(),
            is_word_synced: true,
            quality_score: 95,
            lines,
        })
    } else {
        None
    }
}

pub async fn fetch_lyrics_ovh(
    client: &reqwest::Client,
    title: &str,
    artist: &str,
) -> Option<CandidateResult> {
    let clean_artist = artist.split('&').next().unwrap_or(artist).trim();
    let clean_title = title.split('(').next().unwrap_or(title).trim();
    let url = format!(
        "https://api.lyrics.ovh/v1/{}/{}",
        urlencoding::encode(clean_artist),
        urlencoding::encode(clean_title)
    );

    let resp = client
        .get(&url)
        .header("User-Agent", "AsterMusic/1.0")
        .timeout(std::time::Duration::from_secs(4))
        .send()
        .await
        .ok()?;

    if !resp.status().is_success() {
        return None;
    }

    let json_val: serde_json::Value = resp.json().await.ok()?;
    let lyrics_text = json_val.get("lyrics")?.as_str()?;
    if lyrics_text.trim().is_empty() {
        return None;
    }

    let lines: Vec<LyricLine> = lyrics_text
        .lines()
        .map(|l| l.trim())
        .filter(|l| !l.is_empty())
        .enumerate()
        .map(|(i, text)| LyricLine {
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

    if !lines.is_empty() {
        Some(CandidateResult {
            provider: "LyricsOVH".to_string(),
            is_word_synced: false,
            quality_score: 55,
            lines,
        })
    } else {
        None
    }
}

#[cfg(test)]
mod title_match_tests {
    use super::*;

    #[test]
    fn title_match_accepts_same_song_variants() {
        assert!(title_matches_expected("Melukis Senja", "Melukis Senja"));
        assert!(title_matches_expected("Melukis Senja", "Melukis Senja (Acoustic)"));
        assert!(title_matches_expected("Melukis Senja", "Budi Doremi - Melukis Senja (Official Video)"));
        assert!(title_matches_expected("Harvey", "Harvey - Her's"));
        assert!(title_matches_expected("Sial", "Sial (Remastered 2024)"));
    }

    #[test]
    fn title_match_rejects_other_songs_by_same_artist() {
        assert!(!title_matches_expected("Melukis Senja", "Doremi"));
        assert!(!title_matches_expected("Melukis Senja", "Melukis Luka"));
        assert!(!title_matches_expected("Sial", "Satu Bulan"));
        assert!(!title_matches_expected("Harvey", "Her's Song"));
        // Judul satu kata tidak boleh cocok dengan judul lain yang kebetulan memuat kata itu.
        assert!(!title_matches_expected("Doremi", "Budi Doremi - Melukis Senja (Official Video)"));
        assert!(!title_matches_expected("Sial", "Sialnya, Hidup Harus Tetap Berjalan"));
    }
}
