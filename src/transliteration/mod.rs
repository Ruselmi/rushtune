pub fn romanize_hangul(text: &str) -> String {
    const CHOSEONG: &[&str] = &[
        "g", "kk", "n", "d", "tt", "r", "m", "b", "pp", "s", "ss", "", "j", "jj", "ch", "k", "t",
        "p", "h",
    ];
    const JUNGSEONG: &[&str] = &[
        "a", "ae", "ya", "yae", "eo", "e", "yeo", "ye", "o", "wa", "wae", "oe", "yo", "u", "wo",
        "we", "wi", "yu", "eu", "ui", "i",
    ];
    const JONGSEONG: &[&str] = &[
        "", "k", "k", "ks", "n", "nj", "nh", "t", "l", "lg", "lm", "lb", "ls", "lt", "lp", "lh",
        "m", "p", "ps", "s", "ss", "ng", "j", "ch", "k", "t", "p", "h",
    ];

    let mut result = String::new();
    for c in text.chars() {
        let code = c as u32;
        if (0xAC00..=0xD7A3).contains(&code) {
            let s_index = code - 0xAC00;
            let cho = (s_index / 588) as usize;
            let jung = ((s_index % 588) / 28) as usize;
            let jong = (s_index % 28) as usize;

            result.push_str(CHOSEONG[cho]);
            result.push_str(JUNGSEONG[jung]);
            result.push_str(JONGSEONG[jong]);
        } else {
            result.push(c);
        }
    }
    result
}

pub fn transliterate(text: &str) -> String {
    // Check if text is Korean Hangul
    if text.chars().any(|c| ('\u{AC00}'..='\u{D7A3}').contains(&c)) {
        romanize_hangul(text)
    } else {
        // Universal multi-script transliteration via any_ascii
        any_ascii::any_ascii(text)
    }
}

pub fn generate_ruby_html(text: &str, roman_text: &str) -> String {
    if text == roman_text {
        text.to_string()
    } else {
        format!("<ruby>{}<rt>{}</rt></ruby>", text, roman_text)
    }
}
