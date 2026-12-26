use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LyricWord {
    pub word: String,
    pub start: u64, // ms
    pub end: u64,   // ms
    #[serde(skip_serializing_if = "Option::is_none")]
    pub roman_word: Option<String>,
    #[serde(default)]
    pub is_background: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LyricLine {
    pub time: u64,     // start time in ms
    pub duration: u64, // duration in ms
    pub text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub words: Option<Vec<LyricWord>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub roman_text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub translated_text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ruby_html: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub agent: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub song_part: Option<String>,
    #[serde(default)]
    pub is_background: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LyricDocument {
    pub title: String,
    pub artist: String,
    pub provider: String,
    #[serde(default)]
    pub provider_id: String,
    #[serde(default)]
    pub provider_url: Option<String>,
    /// "word" (karaoke per suku kata), "line" (sinkron per baris), atau "unsynced".
    #[serde(default)]
    pub timing: String,
    pub is_word_synced: bool,
    pub has_translation: bool,
    pub has_romanization: bool,
    pub lines: Vec<LyricLine>,
}
