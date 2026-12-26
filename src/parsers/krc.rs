use crate::types::{LyricLine, LyricWord};
use flate2::read::ZlibDecoder;
use regex::Regex;
use std::io::Read;

const KRC_KEY: [u8; 16] = [
    0x40, 0x47, 0x61, 0x77, 0x5e, 0x32, 0x74, 0x47, 0x51, 0x36, 0x31, 0x2d, 0xce, 0xd2, 0x6e, 0x69,
];

pub fn decrypt_krc(raw_data: &[u8]) -> Result<String, Box<dyn std::error::Error + Send + Sync>> {
    if raw_data.len() < 4 {
        return Err("KRC data too short".into());
    }

    // Skip the 4-byte header 'krc1'
    let payload = &raw_data[4..];
    let mut decrypted = Vec::with_capacity(payload.len());

    for (i, &byte) in payload.iter().enumerate() {
        let key_byte = KRC_KEY[i % KRC_KEY.len()];
        decrypted.push(byte ^ key_byte);
    }

    let mut decoder = ZlibDecoder::new(&decrypted[..]);
    let mut decompressed = String::new();
    decoder.read_to_string(&mut decompressed)?;

    Ok(decompressed)
}

pub fn parse_krc(krc_text: &str) -> Vec<LyricLine> {
    let line_re = Regex::new(r"^\[(\d+),(\d+)\](.*)").unwrap();
    let word_re = Regex::new(r"<(\d+),(\d+),\d+>([^<]*)").unwrap();
    let mut lines = Vec::new();

    for raw_line in krc_text.lines() {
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
                let offset: u64 = word_cap[1].parse().unwrap_or(0);
                let w_dur: u64 = word_cap[2].parse().unwrap_or(0);
                let w_text = &word_cap[3];

                let w_start = line_time + offset;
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
