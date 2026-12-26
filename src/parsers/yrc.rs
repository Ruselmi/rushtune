use crate::types::{LyricLine, LyricWord};
use regex::Regex;

pub fn parse_yrc(yrc_content: &str) -> Vec<LyricLine> {
    let line_re = Regex::new(r"^\[(\d+),(\d+)\](.*)").unwrap();
    let word_re = Regex::new(r"\((\d+),(\d+),\d+\)([^\(\)]*)").unwrap();
    let mut lines = Vec::new();

    for raw_line in yrc_content.lines() {
        let trimmed = raw_line.trim();
        if trimmed.is_empty() {
            continue;
        }

        if let Some(caps) = line_re.captures(trimmed) {
            let line_time: u64 = caps[1].parse().unwrap_or(0);
            let line_dur: u64 = caps[2].parse().unwrap_or(0);
            let content_part = &caps[3];

            let mut words = Vec::new();
            let mut full_text = String::new();

            for word_cap in word_re.captures_iter(content_part) {
                let w_start: u64 = word_cap[1].parse().unwrap_or(0);
                let w_dur: u64 = word_cap[2].parse().unwrap_or(0);
                let w_text = &word_cap[3];

                full_text.push_str(w_text);
                words.push(LyricWord {
                    word: w_text.to_string(),
                    start: w_start,
                    end: w_start + w_dur,
                    roman_word: None,
                    is_background: false,
                });
            }

            if !words.is_empty() {
                lines.push(LyricLine {
                    time: line_time,
                    duration: line_dur,
                    text: full_text,
                    words: Some(words),
                    roman_text: None,
                    translated_text: None,
                    ruby_html: None,
                    agent: None,
                    song_part: None,
                    is_background: false,
                });
            }
        }
    }

    lines
}
