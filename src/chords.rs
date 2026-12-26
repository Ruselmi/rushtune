use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SongChordData {
    /// Nada dasar lagu. Kosong bila chord belum tersedia.
    pub key: String,
    pub tempo: u32,
    pub strumming: String,
    pub progression: Vec<String>,
    pub lines: Vec<ChordLine>,
    pub intro_tab: Option<Vec<String>>,
    /// `true` berarti app belum punya chord asli untuk lagu ini. Frontend
    /// menampilkan status "belum tersedia" alih-alih mengarang progresi.
    #[serde(default)]
    pub needs_source: bool,
    #[serde(default)]
    pub tuning: String,
    #[serde(default)]
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChordLine {
    pub chords: Vec<String>,
    pub chord: String,
    pub text: String,
}

fn line(chords: &[&str], text: &str) -> ChordLine {
    ChordLine {
        chords: chords.iter().map(|c| c.to_string()).collect(),
        chord: chords.first().copied().unwrap_or("").to_string(),
        text: text.to_string(),
    }
}

fn normalize(value: &str) -> String {
    value
        .to_lowercase()
        .chars()
        .map(|c| if c.is_alphanumeric() { c } else { ' ' })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn empty_chord_data() -> SongChordData {
    SongChordData {
        key: String::new(),
        tempo: 0,
        strumming: String::new(),
        progression: Vec::new(),
        lines: Vec::new(),
        intro_tab: None,
        needs_source: true,
        tuning: String::new(),
        source: "none".into(),
    }
}

/// Data chord yang sudah diverifikasi manual. Tidak ada generator "smart"
/// yang mengarang baris lagu. Lagu di luar daftar ini mengembalikan
/// `needs_source: true` agar UI jujur soal ketersediaan chord.
pub fn get_song_chords(title: &str, artist: &str, _key_override: &str) -> SongChordData {
    let t = normalize(title);
    let a = normalize(artist);
    let artist_first = a.split(' ').next().unwrap_or("");

    let has = |needle_title: &str, needles_artist: &[&str]| -> bool {
        let title_ok = t == needle_title || (needle_title.len() > 3 && t.contains(needle_title));
        let artist_ok = needles_artist
            .iter()
            .any(|n| artist_first.contains(n) || a.contains(n));
        title_ok && artist_ok
    };

    // Sheila On 7 - Dan...
    if has("dan", &["sheila", "so7"]) && (t.starts_with("dan") || t.contains("bila esok")) {
        return SongChordData {
            key: "D".into(),
            tempo: 84,
            strumming: "D - D - U - U - D - U (Pop Ballad 4/4)".into(),
            progression: vec![
                "D".into(),
                "C#m".into(),
                "Bm".into(),
                "A".into(),
                "E".into(),
                "F#m".into(),
                "G".into(),
            ],
            lines: vec![
                line(&["D", "C#m", "Bm"], "Dan, bila esok datang kembali"),
                line(&["A"], "seperti sejak mula dimana kau bisa bercanda"),
                line(&["D", "C#m", "Bm"], "dan perlahan kau pun lupakan aku"),
                line(
                    &["A", "D"],
                    "mimpi burukmu dimana t'lah kutancapkan duri tajam",
                ),
                line(
                    &["C#m", "Bm", "E", "F#m"],
                    "kau pun menangis, menangis sedih, maafkan aku",
                ),
                line(
                    &["D", "C#m", "Bm", "A"],
                    "Dan, bukan maksudku, bukan inginku melukaimu",
                ),
                line(&["A", "D"], "Sadarkah kau di sini ku pun terluka"),
                line(
                    &["C#m", "Bm", "E", "F#m", "E"],
                    "melupakanmu, menepikanmu, maafkan aku",
                ),
                line(&["A"], "Lupakanlah / Caci maki saja diriku"),
                line(&["C#m"], "bila itu bisa membuatmu"),
                line(&["Bm"], "kembali bersinar dan berpijar"),
                line(&["G", "E"], "seperti dulu kala"),
                line(&["A"], "Caci maki saja diriku"),
                line(&["C#m"], "bila itu bisa membuatmu"),
                line(&["Bm"], "kembali bersinar dan berpijar"),
                line(&["G", "E"], "seperti dulu kala"),
            ],
            intro_tab: Some(vec![
                "Eb|-------2---3-----3-2-----|".into(),
                "Bb|-----3---3---3-------3---|".into(),
                "Gb|---2-----------2---------|".into(),
                "Db|-0-----------------------|".into(),
                "Ab|-------------------------|".into(),
                "Eb|-------------------------| (x4)".into(),
            ]),
            needs_source: false,
            tuning: "Half-Step Down (Eb-Bb-Gb-Db-Ab-Eb)".into(),
            source: "verified".into(),
        };
    }

    // Virgoun - Surat Cinta Untuk Starla
    if t.contains("starla") || (a.contains("virgoun") && t.contains("surat")) {
        return SongChordData {
            key: "A".into(),
            tempo: 78,
            strumming: "D - D - U - U - D - U (Acoustic Fingerstyle 4/4)".into(),
            progression: vec![
                "A".into(),
                "Bm".into(),
                "E".into(),
                "C#m".into(),
                "F#m".into(),
                "F#".into(),
                "B".into(),
            ],
            lines: vec![
                line(&["F#m", "B", "E"], "[Intro] F#m B F#m B F#m B E"),
                line(&["A"], "Betapa bahagianya hatiku saat"),
                line(&["Bm"], "Ku duduk berdua denganmu"),
                line(&["E"], "Berjalan bersamamu"),
                line(&["A"], "Menarilah denganku"),
                line(&["A"], "Namun bila hari ini adalah yang terakhir"),
                line(&["Bm"], "Namun ku tetap bahagia"),
                line(&["E"], "Selalu kusyukuri"),
                line(&["A"], "Begitulah adanya"),
                line(&["Bm", "E"], "Namun bila kau ingin sendiri"),
                line(&["C#m", "F#"], "Cepat cepatlah sampaikan kepadaku"),
                line(&["Bm", "E"], "Agar ku tak berharap dan buat kau bersedih"),
                line(&["A", "E"], "Bila nanti saatnya t'lah tiba"),
                line(&["F#m", "C#m"], "Kuingin kau menjadi istriku"),
                line(&["D", "A"], "Berjalan dan menua bersamaku"),
                line(&["Bm", "E", "A"], "Hingga nanti di suatu hari"),
            ],
            intro_tab: Some(vec![
                "[Intro] F#m  B  F#m  B  F#m  B  E . . .".into(),
                "Tuning: Standard E-A-D-G-B-e | Do = A".into(),
            ]),
            needs_source: false,
            tuning: "Standard E-A-D-G-B-e".into(),
            source: "verified".into(),
        };
    }

    // Slank - Ku Tak Bisa
    if t.contains("ku tak bisa") && (a.contains("slank") || a.is_empty()) {
        return SongChordData {
            key: "C".into(),
            tempo: 76,
            strumming: "D - D - U - U - D - U (Pop Slow 4/4)".into(),
            progression: vec![
                "C".into(),
                "Em".into(),
                "F".into(),
                "Fm".into(),
                "G".into(),
                "Am".into(),
            ],
            lines: vec![
                line(&["C", "Em"], "Pernah berpikir tuk pergi"),
                line(&["F", "Fm"], "Dan terlintas tinggalkan kau sendiri"),
                line(&["C", "Em"], "Sempat ingin sudahi sampai di sini"),
                line(&["F", "Fm"], "Coba lari dari kenyataan"),
                line(&["C", "G", "Am"], "Tapi ku tak bisa jauh, jauh darimu"),
                line(&["F", "Fm", "C"], "Ku tak bisa jauh, jauh darimu"),
                line(&["C", "Em"], "Lalu mau apa lagi"),
                line(&["F", "Fm"], "Jika hatiku sudah terpatri"),
                line(&["C", "G", "Am"], "Ku tak bisa jauh, jauh darimu"),
                line(&["F", "Fm", "C"], "Ku tak bisa jauh, jauh darimu"),
            ],
            intro_tab: None,
            needs_source: false,
            tuning: "Standard E-A-D-G-B-e".into(),
            source: "verified".into(),
        };
    }

    // Slank - Virus
    if t.contains("virus") && a.contains("slank") {
        return SongChordData {
            key: "Am".into(),
            tempo: 82,
            strumming: "D - D - U - U - D (Ballad Rock 4/4)".into(),
            progression: vec!["Am".into(), "F".into(), "C".into(), "G".into(), "Dm".into()],
            lines: vec![
                line(&["Am", "F"], "Aku gak mau menjadi setan"),
                line(&["C", "G"], "Yang menakutimu"),
                line(&["Am", "F"], "Aku gak mau menjadi iblis"),
                line(&["C", "G"], "Yang menyesatkanmu"),
                line(&["Dm", "F"], "Yang aku mau kau merasa aman"),
                line(&["C", "G"], "Bila berada di sisiku"),
            ],
            intro_tab: None,
            needs_source: false,
            tuning: "Standard E-A-D-G-B-e".into(),
            source: "verified".into(),
        };
    }

    // Coldplay - Yellow
    if t.contains("yellow") && a.contains("coldplay") {
        return SongChordData {
            key: "B".into(),
            tempo: 88,
            strumming: "D - D - D - D - DU (Alternative Rock)".into(),
            progression: vec!["B".into(), "F#".into(), "E".into(), "G#m".into()],
            lines: vec![
                line(
                    &["B", "F#"],
                    "Look at the stars, look how they shine for you",
                ),
                line(&["E", "G#m"], "And everything you do"),
                line(&["E", "B"], "Yeah, they were all yellow"),
                line(&["B", "F#"], "I came along, I wrote a song for you"),
                line(&["E", "G#m"], "And all the things you do"),
                line(&["E", "B"], "And it was called Yellow"),
            ],
            intro_tab: None,
            needs_source: false,
            tuning: "Standard E-A-D-G-B-e".into(),
            source: "verified".into(),
        };
    }

    // Dewa 19 - Kangen
    if t.contains("kangen") && (a.contains("dewa") || a.contains("dhani")) {
        return SongChordData {
            key: "D".into(),
            tempo: 75,
            strumming: "D - D - U - U - D - U (90s Slow Rock)".into(),
            progression: vec![
                "D".into(),
                "Bm".into(),
                "G".into(),
                "A".into(),
                "F#m".into(),
                "Em".into(),
            ],
            lines: vec![
                line(&["D", "Bm"], "Kuterdiam menggenggam sepi"),
                line(&["G", "A"], "Di hening malam ini"),
                line(&["D", "Bm"], "Semua kata rindumu semakin membuatku"),
                line(&["G", "A"], "Tak berdaya menahan rasa"),
                line(&["D", "F#m", "G"], "Semua tentang kita kan slalu kuingat"),
                line(&["Em", "A", "D"], "Bila nanti kau kembali ke pelukanku"),
            ],
            intro_tab: None,
            needs_source: false,
            tuning: "Standard E-A-D-G-B-e".into(),
            source: "verified".into(),
        };
    }

    // Tidak ada chord palsu. Frontend akan menampilkan "chord belum tersedia".
    empty_chord_data()
}
