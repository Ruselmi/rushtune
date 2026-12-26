//! Generator Smart Playlist: menggabungkan riwayat/favorit lokal dengan
//! pencarian YouTube Music sesuai kategori. Tidak memerlukan API key AI.

use crate::db::DatabaseManager;
use crate::innertube::{search_youtube_music_with_filter, TrackItem};
use std::collections::{HashMap, HashSet};
use std::time::{SystemTime, UNIX_EPOCH};

pub const CATEGORIES: &[&str] = &[
    "discover-weekly",
    "daily-mix-1",
    "daily-mix-2",
    "release-radar",
    "repeat-rewind",
    "mood-chill",
    "mood-workout",
    "mood-focus",
    "time-morning",
    "time-night",
    "throwback",
    "hidden-gems",
];

pub fn is_supported(category: &str) -> bool {
    CATEGORIES.contains(&category)
}

fn add_unique(out: &mut Vec<TrackItem>, seen: &mut HashSet<String>, item: TrackItem) {
    let id = item.id.trim().to_string();
    if id.is_empty() || item.title.trim().is_empty() || seen.contains(&id) {
        return;
    }
    seen.insert(id);
    out.push(item);
}

fn day_index() -> usize {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| (d.as_secs() / 86_400) as usize)
        .unwrap_or(0)
}

fn current_year() -> i32 {
    1970 + (day_index() / 365) as i32
}

fn pick_rotated(artists: &[String], offset: usize, count: usize) -> Vec<String> {
    let mut out = Vec::new();
    if artists.is_empty() {
        return out;
    }
    for i in 0..count.min(artists.len()) {
        out.push(artists[(offset + i) % artists.len()].clone());
    }
    out
}

/// Susun daftar query pencarian untuk sebuah kategori. Dipisah agar mudah diuji.
fn build_queries(category: &str, artists: &[String], offset: usize, year: i32) -> Vec<String> {
    let mut q: Vec<String> = Vec::new();
    let mut push = |s: String| {
        if !s.trim().is_empty() && !q.contains(&s) {
            q.push(s);
        }
    };
    match category {
        "discover-weekly" => {
            for a in pick_rotated(artists, offset, 2) {
                push("{artist} mix".replace("{artist}", &a));
                push("lagu mirip {artist}".replace("{artist}", &a));
            }
            push("lagu populer indonesia".to_string());
            push("top hits global".to_string());
            push("new music friday".to_string());
        }
        "daily-mix-1" => {
            for a in pick_rotated(artists, offset, 3) {
                push("{artist} best songs".replace("{artist}", &a));
                push("{artist} popular songs".replace("{artist}", &a));
            }
            push("hits indonesia".to_string());
            push("pop hits".to_string());
        }
        "daily-mix-2" => {
            for a in pick_rotated(artists, offset + 3, 3) {
                push("{artist} songs".replace("{artist}", &a));
                push("artis mirip {artist}".replace("{artist}", &a));
            }
            push("indie pop hits".to_string());
            push("rnb hits".to_string());
            push("dangdut koplo populer".to_string());
        }
        "release-radar" => {
            for a in pick_rotated(artists, offset, 3) {
                push("{artist} latest songs".replace("{artist}", &a));
                push("{artist} new release".replace("{artist}", &a));
            }
            push(format!("rilis musik baru {}", year));
            push("new songs this week".to_string());
        }
        "repeat-rewind" => {
            for a in pick_rotated(artists, offset, 3) {
                push("{artist} greatest hits".replace("{artist}", &a));
                push("{artist} throwback songs".replace("{artist}", &a));
            }
            push("lagu nostalgia populer".to_string());
        }
        "mood-chill" => {
            push("chill acoustic songs".to_string());
            push("lofi chill mix".to_string());
            push("relaxing indie songs".to_string());
            push("lagu santai akustik".to_string());
            push("ambient chill playlist".to_string());
        }
        "mood-workout" => {
            push("workout motivation songs".to_string());
            push("high energy pop hits".to_string());
            push("lagu workout semangat".to_string());
            push("edm gym songs".to_string());
            push("rock workout anthems".to_string());
        }
        "mood-focus" => {
            push("instrumental focus music".to_string());
            push("lo fi study beats".to_string());
            push("ambient instrumental".to_string());
            push("piano instrumental focus".to_string());
            push("classical study music".to_string());
        }
        "time-morning" => {
            push("morning coffee jazz".to_string());
            push("happy morning songs".to_string());
            push("lagu pagi santai".to_string());
            push("acoustic morning playlist".to_string());
            push("bossanova pagi".to_string());
        }
        "time-night" => {
            push("late night chill songs".to_string());
            push("downtempo night music".to_string());
            push("lagu malam santai".to_string());
            push("midnight indie songs".to_string());
            push("smooth jazz night".to_string());
        }
        "throwback" => {
            push("throwback 2015 hits".to_string());
            push("nostalgic 2010s songs".to_string());
            push("throwback 2000s hits".to_string());
            push("lagu lawas nostalgia".to_string());
            push("90s hits".to_string());
        }
        "hidden-gems" => {
            for a in pick_rotated(artists, offset, 2) {
                push("{artist} deep cuts".replace("{artist}", &a));
            }
            push("underrated indie songs".to_string());
            push("hidden gems playlist".to_string());
            push("lagu indie lokal bagus".to_string());
        }
        _ => {}
    }
    q.truncate(5);
    q
}

/// Hasilkan maksimal 'limit' lagu untuk kategori tertentu.
pub async fn generate(
    client: &reqwest::Client,
    db: &DatabaseManager,
    category: &str,
    limit: usize,
) -> Vec<TrackItem> {
    let limit = limit.clamp(1, 50);
    let history = db.get_history(200).unwrap_or_default();
    let favorites = db.get_favorites().unwrap_or_default();
    let offset = day_index();

    // Bobot artis: favorit lebih kuat, riwayat menyusul.
    let mut weights: HashMap<String, i64> = HashMap::new();
    for f in &favorites {
        let a = f.artist.trim();
        if !a.is_empty() {
            *weights.entry(a.to_string()).or_insert(0) += 3;
        }
    }
    for h in &history {
        let a = h.artist.trim();
        if !a.is_empty() {
            *weights.entry(a.to_string()).or_insert(0) += 1;
        }
    }
    let mut artists: Vec<String> = weights.keys().cloned().collect();
    artists.sort_by(|a, b| {
        weights
            .get(b)
            .unwrap_or(&0)
            .cmp(weights.get(a).unwrap_or(&0))
            .then_with(|| a.cmp(b))
    });

    let mut out: Vec<TrackItem> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    // Riwayat diputar ulang: urutkan berdasarkan frekuensi putar.
    let mut freq: HashMap<String, usize> = HashMap::new();
    for h in &history {
        *freq.entry(h.track_id.clone()).or_insert(0) += 1;
    }

    match category {
        "repeat-rewind" => {
            let mut sorted_history = history.clone();
            sorted_history.sort_by(|a, b| {
                freq.get(&b.track_id)
                    .unwrap_or(&0)
                    .cmp(freq.get(&a.track_id).unwrap_or(&0))
                    .then_with(|| b.played_at.cmp(&a.played_at))
            });
            for h in &sorted_history {
                add_unique(
                    &mut out,
                    &mut seen,
                    TrackItem {
                        id: h.track_id.clone(),
                        title: h.title.clone(),
                        artist: h.artist.clone(),
                        duration: h.duration.clone(),
                        thumbnail: h.thumbnail.clone(),
                    },
                );
                if out.len() >= limit {
                    return out;
                }
            }
            for f in &favorites {
                add_unique(
                    &mut out,
                    &mut seen,
                    TrackItem {
                        id: f.track_id.clone(),
                        title: f.title.clone(),
                        artist: f.artist.clone(),
                        duration: f.duration.clone(),
                        thumbnail: f.thumbnail.clone(),
                    },
                );
                if out.len() >= limit {
                    return out;
                }
            }
        }
        "hidden-gems" => {
            let mut rare: Vec<&String> = weights
                .iter()
                .filter(|(_, w)| **w <= 1)
                .map(|(a, _)| a)
                .collect();
            rare.sort();
            let rare_set: HashSet<&String> = rare.into_iter().collect();
            for h in history.iter().rev() {
                if rare_set.contains(&h.artist) {
                    add_unique(
                        &mut out,
                        &mut seen,
                        TrackItem {
                            id: h.track_id.clone(),
                            title: h.title.clone(),
                            artist: h.artist.clone(),
                            duration: h.duration.clone(),
                            thumbnail: h.thumbnail.clone(),
                        },
                    );
                    if out.len() >= limit {
                        return out;
                    }
                }
            }
            for f in &favorites {
                if rare_set.contains(&f.artist) {
                    add_unique(
                        &mut out,
                        &mut seen,
                        TrackItem {
                            id: f.track_id.clone(),
                            title: f.title.clone(),
                            artist: f.artist.clone(),
                            duration: f.duration.clone(),
                            thumbnail: f.thumbnail.clone(),
                        },
                    );
                    if out.len() >= limit {
                        return out;
                    }
                }
            }
        }
        "daily-mix-1" | "daily-mix-2" => {
            // Sepertiga awal dari favorit agar campuran terasa personal.
            let seed_count = (limit / 3).max(2).min(limit);
            let fav_len = favorites.len();
            if fav_len > 0 {
                for i in 0..seed_count.min(fav_len) {
                    let f = &favorites[(offset + i) % fav_len];
                    add_unique(
                        &mut out,
                        &mut seen,
                        TrackItem {
                            id: f.track_id.clone(),
                            title: f.title.clone(),
                            artist: f.artist.clone(),
                            duration: f.duration.clone(),
                            thumbnail: f.thumbnail.clone(),
                        },
                    );
                }
            }
        }
        _ => {}
    }

    if out.len() >= limit {
        return out;
    }

    let queries = build_queries(category, &artists, offset, current_year());
    if queries.is_empty() {
        return out;
    }

    // Jalankan pencarian secara paralel agar latensi tetap rendah.
    let futs = queries.iter().map(|q| {
        let client = client.clone();
        let q = q.clone();
        async move { search_youtube_music_with_filter(&client, &q, "ID", "songs").await }
    });
    let results = futures::future::join_all(futs).await;

    let mut buckets: Vec<Vec<TrackItem>> = Vec::new();
    for res in results {
        if let Ok(items) = res {
            if !items.is_empty() {
                buckets.push(items);
            }
        }
    }

    // Ambil bergilian dari tiap query supaya hasil lebih beragam.
    let mut idx = 0usize;
    loop {
        let mut progressed = false;
        for bucket in &buckets {
            if let Some(item) = bucket.get(idx) {
                progressed = true;
                add_unique(&mut out, &mut seen, item.clone());
                if out.len() >= limit {
                    return out;
                }
            }
        }
        if !progressed {
            break;
        }
        idx += 1;
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_categories_build_queries() {
        let artists = vec!["Dewa 19".to_string(), "Tulus".to_string()];
        for cat in CATEGORIES {
            assert!(is_supported(cat), "kategori tidak terdaftar: {}", cat);
            let q = build_queries(cat, &artists, 0, 2026);
            assert!(!q.is_empty(), "query kosong untuk {}", cat);
            assert!(q.len() <= 5);
            for s in &q {
                assert!(!s.contains("{artist}"), "placeholder tersisa: {}", s);
            }
        }
        assert!(!is_supported("tidak-ada"));
        assert!(build_queries("tidak-ada", &artists, 0, 2026).is_empty());
    }

    #[test]
    fn rotation_is_stable() {
        let artists = vec!["A".to_string(), "B".to_string(), "C".to_string()];
        assert_eq!(pick_rotated(&artists, 0, 2), vec!["A".to_string(), "B".to_string()]);
        assert_eq!(pick_rotated(&artists, 2, 2), vec!["C".to_string(), "A".to_string()]);
        assert!(pick_rotated(&[], 0, 2).is_empty());
    }

    #[test]
    fn dedupe_rejects_empty_and_duplicate() {
        let mut out = Vec::new();
        let mut seen = HashSet::new();
        let mk = |id: &str, title: &str| TrackItem {
            id: id.to_string(),
            title: title.to_string(),
            artist: "Artis".to_string(),
            duration: "3:00".to_string(),
            thumbnail: String::new(),
        };
        add_unique(&mut out, &mut seen, mk("", "Tanpa id"));
        add_unique(&mut out, &mut seen, mk("x", ""));
        add_unique(&mut out, &mut seen, mk("x", "Lagu"));
        add_unique(&mut out, &mut seen, mk("x", "Duplikat"));
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].title, "Lagu");
    }
}
