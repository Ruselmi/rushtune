use crate::types::LyricLine;
use regex::Regex;

/// Parse konten LRC menjadi baris lirik dengan waktu dalam milidetik.
///
/// Mendukung:
/// - `[mm:ss.xx]` dan `[mm:ss.xxx]`
/// - beberapa timestamp pada satu baris (reff yang diulang), mis.
///   `[00:12.00][01:02.00]Chorus`
/// - tag `[offset:±N]` (nilai milidetik, positif = lirik tampil lebih lambat)
/// - melewati baris metadata/`[ar:]`/`[ti:]` dan baris teks kosong
pub fn parse_lrc(lrc_content: &str) -> Vec<LyricLine> {
    let time_re = Regex::new(r"^\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]").unwrap();
    let offset_re = Regex::new(r"^\[offset:\s*([+-]?\d+)\s*\]").unwrap();
    // Tag metadata yang boleh muncul di mana saja tapi bukan lirik.
    let meta_re =
        Regex::new(r"^\[(ar|ti|al|by|length|re|ve|au|tool|encoding|language|offset):.*\]$")
            .unwrap();

    let mut global_offset_ms: i64 = 0;
    let mut lines: Vec<LyricLine> = Vec::new();

    for raw_line in lrc_content.lines() {
        let trimmed = raw_line.trim();
        if trimmed.is_empty() {
            continue;
        }

        if let Some(caps) = offset_re.captures(trimmed) {
            global_offset_ms = caps[1].parse().unwrap_or(0);
            continue;
        }

        if meta_re.is_match(trimmed) {
            continue;
        }

        // Satu baris bisa memiliki beberapa tag waktu sekaligus. Semua tag di depan
        // dikonsumsi, sisanya adalah teks lirik.
        let mut rest = trimmed;
        let mut times: Vec<u64> = Vec::new();
        while let Some(caps) = time_re.captures(rest) {
            let minutes: u64 = caps[1].parse().unwrap_or(0);
            let seconds: u64 = caps[2].parse().unwrap_or(0);
            let millis: u64 = match caps.get(3) {
                Some(m) => {
                    // 1 digit = persepuluh detik, 2 digit = perseratus, 3 digit = ms.
                    let digits: u64 = m.as_str().parse().unwrap_or(0);
                    match m.as_str().len() {
                        1 => digits * 100,
                        2 => digits * 10,
                        _ => digits,
                    }
                }
                None => 0,
            };
            times.push(minutes * 60_000 + seconds * 1_000 + millis);

            match caps.get(0) {
                Some(m) => rest = &rest[m.end()..],
                None => break,
            }
        }

        if times.is_empty() {
            continue;
        }

        let text = rest.trim().to_string();
        if text.is_empty() {
            continue;
        }

        for time in times {
            let adjusted = (time as i64 + global_offset_ms).max(0) as u64;
            lines.push(LyricLine {
                time: adjusted,
                duration: 0,
                text: text.clone(),
                words: None,
                roman_text: None,
                translated_text: None,
                ruby_html: None,
                agent: None,
                song_part: None,
                is_background: false,
            });
        }
    }

    // Urutkan supaya pencarian baris aktif di frontend selalu benar walau file
    // LRC tidak terurut, lalu buang duplikat persis (waktu + teks sama).
    lines.sort_by(|a, b| a.time.cmp(&b.time).then_with(|| a.text.cmp(&b.text)));
    lines.dedup_by(|a, b| a.time == b.time && a.text == b.text);

    // Durasi tiap baris dihitung dari timestamp baris berikutnya.
    for i in 0..lines.len() {
        if i + 1 < lines.len() {
            let next_time = lines[i + 1].time;
            lines[i].duration = if next_time > lines[i].time {
                next_time - lines[i].time
            } else {
                3_000
            };
        } else {
            // Baris terakhir tidak punya acuan; pakai durasi wajar.
            lines[i].duration = 4_000;
        }
    }

    lines
}
