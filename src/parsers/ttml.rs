use crate::types::{LyricLine, LyricWord};
use regex::Regex;
use std::collections::HashMap;

/** Batas ukuran dokumen TTML agar regex tidak bekerja pada payload raksasa. */
const MAX_TTML_BYTES: usize = 2 * 1024 * 1024;

fn decode_entities(input: &str) -> String {
    let numeric = Regex::new(r"&#(x?[0-9a-fA-F]+);").unwrap();
    let hex_tag = Regex::new(r"<[^>]*>").unwrap();
    let without_tags = hex_tag.replace_all(input, "");
    let replaced = numeric.replace_all(&without_tags, |caps: &regex::Captures| {
        let raw = &caps[1];
        let value = if let Some(hex) = raw.strip_prefix('x').or_else(|| raw.strip_prefix('X')) {
            u32::from_str_radix(hex, 16).ok()
        } else {
            raw.parse::<u32>().ok()
        };
        value
            .and_then(char::from_u32)
            .map(|c| c.to_string())
            .unwrap_or_default()
    });
    replaced
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace('\u{200B}', "")
}

fn attr_value(attrs: &str, name: &str) -> Option<String> {
    let pattern = format!(r#"\b{}="([^"]*)""#, regex::escape(name));
    Regex::new(&pattern)
        .ok()?
        .captures(attrs)
        .map(|c| c[1].to_string())
}

/** Membaca waktu TTML: "1:23.456", "00:01:23.456", "83.4s", "83456ms", "83.4". */
pub fn parse_ttml_time(raw: &str) -> u64 {
    let t = raw.trim();
    if t.is_empty() {
        return 0;
    }
    let lower = t.to_lowercase();
    if let Some(ms) = lower.strip_suffix("ms") {
        return ms
            .trim()
            .parse::<f64>()
            .map(|v| v.max(0.0) as u64)
            .unwrap_or(0);
    }
    if let Some(sec) = lower.strip_suffix('s') {
        return sec
            .trim()
            .parse::<f64>()
            .map(|v| (v * 1000.0).max(0.0) as u64)
            .unwrap_or(0);
    }
    if lower.contains(':') {
        let parts: Vec<&str> = lower.split(':').collect();
        let mut total = 0f64;
        for (idx, part) in parts.iter().enumerate() {
            let value = part.trim().parse::<f64>().unwrap_or(0.0);
            let factor = 60f64.powi((parts.len() - 1 - idx) as i32);
            total += value * factor;
        }
        return (total * 1000.0).max(0.0) as u64;
    }
    lower
        .parse::<f64>()
        .map(|v| (v * 1000.0).max(0.0) as u64)
        .unwrap_or(0)
}

struct WordFrame {
    begin: Option<String>,
    end: Option<String>,
    background: bool,
    wrapper: bool,
    text: String,
    has_begin: bool,
}

fn scan_content(content: &str) -> (Vec<LyricWord>, bool) {
    let tag_re = Regex::new(r"(?s)<span\b([^>]*?)(/?)>|</span>|([^<]+)").unwrap();
    let mut stack: Vec<WordFrame> = Vec::new();
    let mut words: Vec<LyricWord> = Vec::new();
    let mut background_depth = 0usize;
    let mut has_bg_words = false;

    for caps in tag_re.captures_iter(content) {
        if let Some(text) = caps.get(3) {
            let decoded = decode_entities(text.as_str());
            if decoded.trim().is_empty() {
                // Spasi di antara dua kata harus tetap menempel agar kalimat utuh.
                if !decoded.is_empty() && !words.is_empty() {
                    if let Some(last) = words.last_mut() {
                        if !last.word.ends_with(' ') {
                            last.word.push(' ');
                        }
                    }
                }
                continue;
            }
            for frame in stack.iter_mut() {
                if frame.has_begin {
                    frame.text.push_str(&decoded);
                }
            }
            continue;
        }

        if caps.get(2).map(|m| !m.as_str().is_empty()).unwrap_or(false) {
            continue;
        }

        if caps
            .get(0)
            .map(|m| m.as_str().starts_with("</"))
            .unwrap_or(false)
        {
            if let Some(frame) = stack.pop() {
                if frame.has_begin {
                    let text = frame.text.trim_end().to_string();
                    if !text.trim().is_empty() {
                        let begin = frame.begin.as_deref().map(parse_ttml_time).unwrap_or(0);
                        let mut end = frame.end.as_deref().map(parse_ttml_time).unwrap_or(0);
                        if end <= begin {
                            end = begin + 900;
                        }
                        let is_bg = frame.background;
                        has_bg_words |= is_bg;
                        words.push(LyricWord {
                            word: text,
                            start: begin,
                            end,
                            roman_word: None,
                            is_background: is_bg,
                        });
                    }
                } else if frame.wrapper {
                    background_depth = background_depth.saturating_sub(1);
                }
            }
            continue;
        }

        let attrs = caps.get(1).map(|m| m.as_str()).unwrap_or("");
        let is_bg = attrs.contains(r#"ttm:role="x-bg""#) || attrs.contains("ttm:role='x-bg'");
        let has_begin = attrs.contains("begin=");
        let wrapper = is_bg && !has_begin;
        if wrapper {
            background_depth += 1;
        }
        stack.push(WordFrame {
            begin: attr_value(attrs, "begin"),
            end: attr_value(attrs, "end"),
            background: is_bg || background_depth > 0,
            wrapper,
            text: String::new(),
            has_begin,
        });
    }

    (words, has_bg_words)
}

fn collect_metadata_section(ttml: &str, container: &str) -> HashMap<String, String> {
    let mut map: HashMap<String, String> = HashMap::new();
    let container_re =
        Regex::new(&format!(r"(?s)<{0}(?:\s[^>]*)?>(.*?)</{0}>", container)).unwrap();
    let text_re = Regex::new(r#"(?s)<text\s+for="([^"]+)"[^>]*>(.*?)</text>"#).unwrap();
    if let Some(container_caps) = container_re.captures(ttml) {
        let body = container_caps.get(1).map(|m| m.as_str()).unwrap_or("");
        for caps in text_re.captures_iter(body) {
            let key = caps[1].to_string();
            let text = decode_entities(caps.get(2).map(|m| m.as_str()).unwrap_or(""))
                .replace('\n', " ")
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ");
            if !text.is_empty() {
                map.insert(key, text);
            }
        }
    }
    map
}

fn normalize_line_text(raw: &str) -> String {
    decode_entities(raw)
        .replace("<br/>", " ")
        .replace("<br />", " ")
        .replace("<br>", " ")
        .replace('\n', " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

/** Parse dokumen TTML (Apple Music / BetterLyrics / Unison / lrc.red) menjadi baris lirik. */
pub fn parse_ttml(ttml: &str) -> Vec<LyricLine> {
    if ttml.trim().is_empty() || ttml.len() > MAX_TTML_BYTES {
        return Vec::new();
    }
    let translations = collect_metadata_section(ttml, "translations");
    let transliterations = collect_metadata_section(ttml, "transliterations");
    let translations = if translations.is_empty() {
        collect_metadata_section(ttml, "translation")
    } else {
        translations
    };

    let body_start = ttml.find("<body").unwrap_or(0);
    let body = &ttml[body_start..];

    let scan_re = Regex::new(r"(?s)<div\b([^>]*)>|<p\b([^>]*)>(.*?)</p>").unwrap();
    let key_re = Regex::new(r#"itunes:key="([^"]*)""#).unwrap();
    let role_re = Regex::new(r#"ttm:role="([^"]*)""#).unwrap();
    let agent_re = Regex::new(r#"ttm:agent="([^"]*)""#).unwrap();
    let part_re = Regex::new(r#"itunes:songPart="([^"]*)""#).unwrap();

    let mut lines: Vec<LyricLine> = Vec::new();
    let mut current_part: Option<String> = None;

    for caps in scan_re.captures_iter(body) {
        if let Some(div_attrs) = caps.get(1) {
            current_part = part_re
                .captures(div_attrs.as_str())
                .map(|c| c[1].to_string());
            continue;
        }

        let attrs = caps.get(2).map(|m| m.as_str()).unwrap_or("");
        let inner = caps.get(3).map(|m| m.as_str()).unwrap_or("");
        let begin = attr_value(attrs, "begin")
            .map(|v| parse_ttml_time(&v))
            .unwrap_or(0);
        let end = attr_value(attrs, "end")
            .map(|v| parse_ttml_time(&v))
            .unwrap_or(0);
        let key = key_re.captures(attrs).map(|c| c[1].to_string());
        let role = role_re.captures(attrs).map(|c| c[1].to_lowercase());
        let agent = agent_re.captures(attrs).map(|c| c[1].to_string());

        let (words, _has_bg_words) = scan_content(inner);
        let text = normalize_line_text(inner);
        if text.is_empty() {
            continue;
        }

        // Baris yang isinya murni credit/songwriter tidak ditampilkan.
        let lower = text.to_lowercase();
        if lower.starts_with("written by")
            || lower.starts_with("lyrics by")
            || lower.starts_with("produced by")
        {
            continue;
        }

        let translated = key.as_ref().and_then(|k| translations.get(k)).cloned();
        let roman = key.as_ref().and_then(|k| transliterations.get(k)).cloned();
        let is_bg_line = role.as_deref().map(|r| r.contains("x-bg")).unwrap_or(false);

        lines.push(LyricLine {
            time: begin,
            duration: if end > begin { end - begin } else { 0 },
            text,
            words: if words.is_empty() { None } else { Some(words) },
            roman_text: roman,
            translated_text: translated,
            ruby_html: None,
            agent,
            song_part: current_part.clone(),
            is_background: is_bg_line,
        });
    }

    if lines.is_empty() {
        return Vec::new();
    }

    lines.sort_by_key(|l| l.time);
    let len = lines.len();
    for idx in 0..len {
        if lines[idx].duration == 0 {
            lines[idx].duration = if idx + 1 < len {
                let delta = lines[idx + 1].time.saturating_sub(lines[idx].time);
                if delta > 0 && delta < 20_000 {
                    delta
                } else {
                    3_500
                }
            } else {
                4_000
            };
        }
    }
    lines
}
