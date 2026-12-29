use crate::ai_providers;
use reqwest::Client;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

static AI_CACHE: OnceLock<Mutex<HashMap<String, (Instant, String)>>> = OnceLock::new();

fn ai_cache() -> &'static Mutex<HashMap<String, (Instant, String)>> {
    AI_CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Hasil chat beserta jejak provider/model yang benar-benar menjawab,
/// supaya UI bisa menampilkan status failover yang jujur.
#[derive(Debug, Clone, serde::Serialize)]
pub struct AiReply {
    pub text: String,
    pub model_used: String,
    pub provider_used: String,
    pub attempts: Vec<String>,
    pub live: bool,
}

pub async fn handle_music_ai_chat(
    client: &Client,
    model: &str,
    prompt: &str,
    title: &str,
    artist: &str,
    lyrics: &str,
    chords: &str,
) -> AiReply {
    let lower_prompt = prompt.to_lowercase();
    let cache_key = format!(
        "{}|{}|{}|{}|{}",
        model,
        title,
        artist,
        prompt.trim().to_lowercase(),
        lyrics.len() / 200
    );
    if let Ok(cache) = ai_cache().lock() {
        if let Some((saved_at, cached)) = cache.get(&cache_key) {
            if saved_at.elapsed() < Duration::from_secs(20 * 60) {
                return AiReply {
                    text: cached.clone(),
                    model_used: "cache".into(),
                    provider_used: "cache".into(),
                    attempts: vec!["cache".into()],
                    live: true,
                };
            }
        }
    }

    let system_msg = build_system_prompt(title, artist, lyrics, chords);
    let mut attempts: Vec<String> = Vec::new();
    let mut errors: Vec<String> = Vec::new();

    let models = ai_providers::snapshot_models();
    let ordered = ai_providers::ordering(&models);
    let requested = model.trim();
    // Nilai dari UI: "provider::model". Format lama "model" tetap didukung.
    let (wanted_provider, wanted_id) = match requested.split_once("::") {
        Some((provider, id)) => (Some(provider), id),
        None => (None, requested),
    };
    let requeue: Vec<ai_providers::AiModel> =
        if !wanted_id.is_empty() && !(wanted_provider.is_none() && wanted_id == "auto") {
            let mut exact: Vec<ai_providers::AiModel> = models
                .iter()
                .filter(|m| m.id == wanted_id)
                .filter(|m| wanted_provider.map_or(true, |p| m.provider == p))
                .cloned()
                .collect();
            if exact.is_empty() {
                ordered
            } else {
                let first = exact.remove(0);
                let mut list = vec![first.clone()];
                list.extend(
                    ordered
                        .into_iter()
                        .filter(|m| !(m.provider == first.provider && m.id == first.id)),
                );
                list
            }
        } else {
            ordered
        };

    // Batasi percobaan agar respons tidak menggantung terlalu lama,
    // tetapi tetap melewati beberapa provider berbeda.
    // Batas total: rantai provider tidak boleh menggantung UI bermenit-menit.
    let deadline = Instant::now() + Duration::from_secs(25);
    for candidate in requeue.into_iter().take(14) {
        if Instant::now() >= deadline {
            attempts.push("batas waktu AI 25 dtk tercapai".into());
            break;
        }
        if attempts
            .iter()
            .filter(|a| a.contains(&candidate.provider))
            .count()
            >= 3
        {
            continue;
        }
        let started = Instant::now();
        let remaining = deadline.saturating_duration_since(started);
        let result: Result<String, String> = match tokio::time::timeout(remaining, async {
            match candidate.provider.as_str() {
            "apiaifree" => {
                ai_providers::apiaifree_chat(client, &candidate.id, &system_msg, prompt).await
            }
            "jarvisclaw" => {
                ai_providers::jarvis_chat(client, &candidate.id, &system_msg, prompt).await
            }
            "flm" => ai_providers::flm_chat(client, &candidate.id, &system_msg, prompt).await,
            "pollinations" => {
                ai_providers::pollinations_chat(client, &candidate.id, &system_msg, prompt).await
            }
            "ovhcloud" => {
                ai_providers::ovhcloud_chat(client, &candidate.id, &system_msg, prompt).await
            }
            "llm7" => ai_providers::llm7_chat(client, &candidate.id, &system_msg, prompt).await,
            "animica" => {
                ai_providers::animica_chat(client, &candidate.id, &system_msg, prompt).await
            }
            "kilo" => ai_providers::kilo_chat(client, &candidate.id, &system_msg, prompt).await,
            "requesty" => {
                ai_providers::requesty_chat(client, &candidate.id, &system_msg, prompt).await
            }
            "openrouter" => {
                // OpenRouter needs API key - skip if not available for now
                Err("OpenRouter memerlukan API key".into())
            }
            "ai_horde" => {
                ai_providers::horde_chat(client, &candidate.id, &system_msg, prompt).await
            }
                _ => Err(format!("Provider tidak dikenal: {}", candidate.provider)),
            }
        })
        .await
        {
            Ok(r) => r,
            Err(_) => Err("timeout provider".to_string()),
        };
        let latency = started.elapsed().as_millis() as u64;
        match result {
            Ok(raw) => {
                let cleaned = clean_ai_answer(&raw);
                if cleaned.len() > 2 {
                    attempts.push(format!(
                        "{} · {} · {} ms",
                        candidate.provider_label, candidate.label, latency
                    ));
                    ai_providers::mark_ok(&candidate.id, latency);
                    if let Ok(mut cache) = ai_cache().lock() {
                        cache.insert(cache_key.clone(), (Instant::now(), cleaned.clone()));
                        if cache.len() > 120 {
                            cache.retain(|_, (saved_at, _)| {
                                saved_at.elapsed() < Duration::from_secs(20 * 60)
                            });
                        }
                    }
                    return AiReply {
                        text: cleaned,
                        model_used: candidate.id.clone(),
                        provider_used: candidate.provider.clone(),
                        attempts,
                        live: true,
                    };
                }
                ai_providers::mark_fail(&candidate.id, "jawaban kosong");
                errors.push(format!("{}: jawaban kosong", candidate.label));
                attempts.push(format!(
                    "{} · {} · kosong",
                    candidate.provider_label, candidate.label
                ));
            }
            Err(err) => {
                // Check if it's a rate limit error and mark for failover
                let err_str = err.to_string();
                if err_str.contains("429")
                    || err_str.contains("rate limit")
                    || err_str.contains("FREE_LIMIT")
                    || err_str.contains("quota")
                {
                    ai_providers::mark_fail(&candidate.id, &format!("rate limit: {}", err_str));
                    errors.push(format!("{}: rate limit - auto failover", candidate.label));
                } else {
                    ai_providers::mark_fail(&candidate.id, &err_str);
                    errors.push(format!("{}: {}", candidate.label, err_str));
                }
                attempts.push(format!(
                    "{} · {} · gagal",
                    candidate.provider_label, candidate.label
                ));
            }
        }
    }

    // Tidak ada AI live. Jangan mengarang: beri analisis nyata dari data lagu
    // yang tersedia, atau status jujur bila datanya juga kosong.
    let has_lyrics = !lyrics.trim().is_empty();
    if has_lyrics {
        attempts.push("analisis lokal dari lirik aktif".into());
        return AiReply {
            text: local_lyric_analysis(title, artist, lyrics, &lower_prompt),
            model_used: "local-lyrics".into(),
            provider_used: "offline".into(),
            attempts,
            live: false,
        };
    }

    let detail = if errors.is_empty() {
        "Semua penyedia gratis sedang tidak merespons.".to_string()
    } else {
        format!(
            "Semua penyedia gratis gagal ({}).",
            errors.into_iter().take(3).collect::<Vec<_>>().join("; ")
        )
    };
    attempts.push("tidak ada AI live & lirik belum termuat".into());
    AiReply {
        text: format!(
            "### Koneksi AI sedang tidak tersedia\n\n{}\n\nSaya tidak akan mengisi jawaban dengan template karangan. Buka panel lirik untuk lagu **{}** - *{}* lalu kirim ulang pertanyaanmu; analisis akan dibuat langsung dari lirik yang termuat, atau dicoba lagi ke model/provider berikutnya secara otomatis.",
            detail,
            if title.is_empty() { "(tanpa judul)" } else { title },
            if artist.is_empty() { "(tanpa artis)" } else { artist }
        ),
        model_used: String::new(),
        provider_used: String::new(),
        attempts,
        live: false,
    }
}

fn build_system_prompt(title: &str, artist: &str, lyrics: &str, chords: &str) -> String {
    let lyrics_snippet = safe_snippet(lyrics, 2200);
    let chord_snippet = truncate_chars(chords, 700);
    format!(
        "Anda adalah Rushtify AI, asisten musik berbahasa Indonesia. \
         Konteks lagu yang sedang diputar: judul '{}', artis '{}'. \
         Lirik aktif: {}. Akor aktif: {}. \
         Jawab langsung, akurat, dan spesifik terhadap lirik/akor di atas. \
         Jangan mengarang fakta tentang lagu bila tidak ada di lirik. \
         Jika ditanya makna lagu, kutip baris lirik yang mendukung. \
         Jika ditanya chord, berikan akor konkret serta pola genjreng. \
         Gunakan Markdown ringkas dan Bahasa Indonesia yang ramah. \
         Awali jawaban dengan isi, bukan sapaan generik.",
        if title.is_empty() {
            "(tidak ada)"
        } else {
            title
        },
        if artist.is_empty() {
            "(tidak ada)"
        } else {
            artist
        },
        if lyrics_snippet.is_empty() {
            "(belum tersedia)"
        } else {
            &lyrics_snippet
        },
        if chord_snippet.is_empty() {
            "(belum tersedia)"
        } else {
            &chord_snippet
        }
    )
}

fn truncate_chars(value: &str, max_chars: usize) -> String {
    let total = value.chars().count();
    if total <= max_chars {
        return value.to_string();
    }
    let mut out: String = value.chars().take(max_chars).collect();
    out.push_str("...");
    out
}

fn safe_snippet(lyrics: &str, max_chars: usize) -> String {
    let cleaned = lyrics
        .lines()
        .map(|line| line.trim())
        .filter(|line| !line.is_empty() && !line.starts_with('['))
        .collect::<Vec<_>>()
        .join("\n");
    truncate_chars(&cleaned, max_chars)
}

/// Analisis murni dari lirik: frekuensi kata, baris kunci, dan struktur.
/// Tidak memakai kalimat template tentang "penerimaan diri" dsb.
fn local_lyric_analysis(title: &str, artist: &str, lyrics: &str, prompt_lower: &str) -> String {
    let clean_lines: Vec<&str> = lyrics
        .lines()
        .map(|line| line.trim())
        .filter(|line| {
            !line.is_empty()
                && !line.starts_with('[')
                && !line.starts_with("Artist:")
                && !line.starts_with("Title:")
        })
        .collect();
    if clean_lines.is_empty() {
        return format!(
            "### Lirik belum termuat\n\nLirik untuk **{}** - *{}* belum terbaca, jadi analisis tidak bisa dibuat tanpa mengarang. Buka panel lirik, lalu kirim pertanyaan lagi.",
            title, artist
        );
    }

    let stopwords: [&str; 57] = [
        "yang", "dan", "di", "ke", "dari", "ini", "itu", "aku", "ku", "kau", "kamu", "dia", "the",
        "and", "you", "a", "an", "to", "in", "of", "is", "it", "my", "i", "me", "we", "with",
        "for", "on", "that", "this", "but", "not", "so", "tak", "tidak", "akan", "ada", "untuk",
        "dengan", "bila", "jika", "hanya", "kita", "pun", "lah", "kah", "nya", "juga", "sudah",
        "masih", "bisa", "mau", "saja", "lagi", "tapi", "seperti",
    ];
    let mut freq: HashMap<String, usize> = HashMap::new();
    for line in &clean_lines {
        for word in line.split_whitespace() {
            let normalized: String = word
                .chars()
                .filter(|c| c.is_alphanumeric() || *c == '-')
                .collect::<String>()
                .to_lowercase();
            if normalized.chars().count() < 3 || stopwords.contains(&normalized.as_str()) {
                continue;
            }
            *freq.entry(normalized).or_insert(0) += 1;
        }
    }
    let mut themes: Vec<(String, usize)> = freq.into_iter().collect();
    themes.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    let theme_text = themes
        .iter()
        .take(6)
        .map(|(word, count)| format!("**{}** ({}x)", word, count))
        .collect::<Vec<_>>()
        .join(", ");

    // Cari baris yang memuat kata tema terbanyak = kandidat baris inti.
    let top_word = themes.first().map(|(w, _)| w.clone()).unwrap_or_default();
    let key_line = clean_lines
        .iter()
        .max_by_key(|line| {
            let lower = line.to_lowercase();
            themes
                .iter()
                .take(6)
                .filter(|(w, _)| lower.contains(w.as_str()))
                .count()
        })
        .copied()
        .unwrap_or(clean_lines[0]);

    let repeated = themes.iter().filter(|(_, c)| *c >= 3).count();
    let structure = if repeated >= 4 {
        "Pengulangan kata kunci kuat, ciri refrein yang menegaskan satu emosi."
    } else if repeated >= 2 {
        "Ada beberapa kata kunci yang berulang, biasanya di bagian refrein."
    } else {
        "Kata-kata tersebar merata, ciri lirik bertutur (naratif) ketimbang refrein berulang."
    };

    let focus = if prompt_lower.contains("terjemah") || prompt_lower.contains("arti") {
        "Terjemahan per baris memerlukan AI live. Berikut inti lirik aslinya lebih dulu.\n\n"
    } else {
        ""
    };

    format!(
        "### Analisis lirik: **{}** - *{}*\n\n{}**Kata yang paling sering muncul:** {}\n\n**Baris yang paling memuat tema itu:**\n> {}\n\n**Struktur:** {}\n\n**Cara membaca:** bandingkan kata `{}` di bait dan refrein. Perubahan kata ganti (aku/kamu/kita) biasanya menandai pergantian sudut pandang cerita, dan baris yang mengulang tema terbanyak adalah inti pesannya.\n\n*Analisis ini dihitung langsung dari lirik yang termuat, bukan jawaban template.*",
        title,
        artist,
        focus,
        if theme_text.is_empty() { "(lirik terlalu pendek)".to_string() } else { theme_text },
        key_line,
        structure,
        if top_word.is_empty() { "tersebut" } else { top_word.as_str() }
    )
}

fn clean_ai_answer(raw: &str) -> String {
    let mut text = raw.trim().to_string();
    if text.starts_with('"') && text.ends_with('"') && text.len() > 2 {
        text = text[1..text.len() - 1].to_string();
    }
    text = text.replace("\\n", "\n");
    for prefix in [
        "Assistant:",
        "Asisten:",
        "Jawaban:",
        "Answer:",
        "### Response:",
        "Response:",
    ] {
        if let Some(rest) = text.strip_prefix(prefix) {
            text = rest.trim_start().to_string();
        }
    }
    // Beberapa model kecil mengulang instruksi prompt; buang ekor instruksi.
    if let Some(cut) = text.find("### Instruction:") {
        text.truncate(cut);
    }
    text.trim().to_string()
}
