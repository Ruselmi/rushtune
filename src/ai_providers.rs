use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

/// Satu model yang dapat dipanggil tanpa API key pengguna.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiModel {
    pub provider: String,
    pub provider_label: String,
    pub id: String,
    pub label: String,
    /// Prioritas global lebih rendah = dicoba lebih dulu saat mode auto.
    pub priority: u8,
    pub streaming: bool,
    #[serde(skip)]
    pub last_ok: Option<Instant>,
    #[serde(skip)]
    pub last_error: Option<String>,
    #[serde(skip)]
    pub healthy: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProviderInfo {
    pub id: String,
    pub label: String,
    pub homepage: String,
    pub needs_key: bool,
    pub models: Vec<String>,
    pub online: bool,
    pub latency_ms: u64,
    pub note: String,
}

fn registry() -> &'static Mutex<Vec<AiModel>> {
    static MODELS: OnceLock<Mutex<Vec<AiModel>>> = OnceLock::new();
    MODELS.get_or_init(|| Mutex::new(default_models()))
}

fn health() -> &'static Mutex<Vec<(String, bool, u64, String, Instant)>> {
    static HEALTH: OnceLock<Mutex<Vec<(String, bool, u64, String, Instant)>>> = OnceLock::new();
    HEALTH.get_or_init(|| Mutex::new(Vec::new()))
}

/// Daftar provider keyless yang benar-benar diuji hidup pada 2026.
/// - pollinations: OpenAI-compatible, anonim, satu model publik.
/// - ai_horde: komunitas worker, key anonim "0000000000", puluhan model.
/// - ovhcloud: OVHcloud AI Endpoints, anonim 2 RPM per IP per model.
/// - llm7: LLM7.io, anonim dengan key "unused", 30 RPM.
/// - animica: Animica.dev, anonim, 30 RPM per IP.
/// - kilo: Kilo AI Gateway, anonim 200 req/hour per IP.
/// - requesty: Requesty, anonim 200 req/day (butuh akun gratis untuk limit lebih tinggi).
/// - openrouter: OpenRouter free tier, butuh akun gratis.
#[allow(dead_code)]
fn legacy_default_models() -> Vec<AiModel> {
    let mut list = Vec::new();

    // Pollinations (prioritas 1-2)
    for (id, label, prio) in [
        ("openai", "OpenAI via Pollinations (utas utama)", 1u8),
        (
            "openai-fast",
            "OpenAI Fast via Pollinations (utas cepat)",
            2u8,
        ),
    ] {
        list.push(AiModel {
            provider: "pollinations".into(),
            provider_label: "Pollinations".into(),
            id: id.into(),
            label: label.into(),
            priority: prio,
            streaming: false,
            last_ok: None,
            last_error: None,
            healthy: true,
        });
    }

    // OVHcloud AI Endpoints (prioritas 3-6)
    for (id, label, prio) in [
        ("gpt-oss-120b", "GPT-OSS 120B (OVHcloud)", 3u8),
        ("qwen3-8-27b", "Qwen3 8 27B (OVHcloud)", 4u8),
        ("gemma-4-26b", "Gemma 4 26B (OVHcloud)", 5u8),
        ("nemotron-3-ultra", "Nemotron 3 Ultra 550B (OVHcloud)", 6u8),
    ] {
        list.push(AiModel {
            provider: "ovhcloud".into(),
            provider_label: "OVHcloud AI Endpoints".into(),
            id: id.into(),
            label: label.into(),
            priority: prio,
            streaming: true,
            last_ok: None,
            last_error: None,
            healthy: true,
        });
    }

    // LLM7.io (prioritas 7-9)
    for (id, label, prio) in [
        ("gpt-4.1-nano", "GPT-4.1 Nano (LLM7)", 7u8),
        ("gpt-4.1-mini", "GPT-4.1 Mini (LLM7)", 8u8),
        ("qwen3-32b", "Qwen3 32B (LLM7)", 9u8),
    ] {
        list.push(AiModel {
            provider: "llm7".into(),
            provider_label: "LLM7.io".into(),
            id: id.into(),
            label: label.into(),
            priority: prio,
            streaming: true,
            last_ok: None,
            last_error: None,
            healthy: true,
        });
    }

    // Animica.dev (prioritas 10-11)
    for (id, label, prio) in [
        ("kimi-k3", "Kimi K3 (Animica)", 10u8),
        ("animica-chat", "Animica Chat (Animica)", 11u8),
    ] {
        list.push(AiModel {
            provider: "animica".into(),
            provider_label: "Animica.dev".into(),
            id: id.into(),
            label: label.into(),
            priority: prio,
            streaming: true,
            last_ok: None,
            last_error: None,
            healthy: true,
        });
    }

    // Kilo AI Gateway (prioritas 12-13)
    for (id, label, prio) in [
        ("nemotron-3.5-ultra", "Nemotron 3.5 Ultra 550B (Kilo)", 12u8),
        (
            "nemotron-3.5-super-vl",
            "Nemotron 3.5 Super VL (Kilo)",
            13u8,
        ),
    ] {
        list.push(AiModel {
            provider: "kilo".into(),
            provider_label: "Kilo AI Gateway".into(),
            id: id.into(),
            label: label.into(),
            priority: prio,
            streaming: true,
            last_ok: None,
            last_error: None,
            healthy: true,
        });
    }

    // Requesty (prioritas 14-15)
    for (id, label, prio) in [
        ("gpt-4o-mini", "GPT-4o Mini (Requesty)", 14u8),
        ("claude-3.5-haiku", "Claude 3.5 Haiku (Requesty)", 15u8),
    ] {
        list.push(AiModel {
            provider: "requesty".into(),
            provider_label: "Requesty".into(),
            id: id.into(),
            label: label.into(),
            priority: prio,
            streaming: true,
            last_ok: None,
            last_error: None,
            healthy: true,
        });
    }

    // OpenRouter free tier (prioritas 16-17)
    for (id, label, prio) in [
        (
            "meta-llama/llama-3.2-3b-instruct:free",
            "Llama 3.2 3B (OpenRouter Free)",
            16u8,
        ),
        (
            "mistralai/mistral-7b-instruct:free",
            "Mistral 7B (OpenRouter Free)",
            17u8,
        ),
    ] {
        list.push(AiModel {
            provider: "openrouter".into(),
            provider_label: "OpenRouter Free".into(),
            id: id.into(),
            label: label.into(),
            priority: prio,
            streaming: true,
            last_ok: None,
            last_error: None,
            healthy: true,
        });
    }

    // Model Horde diurutkan dari yang paling terbukti cepat/siap (prioritas 18+).
    for (id, label, prio) in [
        (
            "koboldcpp/Llama-3.2-3B-Instruct-Q4_K_M",
            "Llama 3.2 3B (Horde)",
            18u8,
        ),
        ("Qwen/Qwen3.8-Flash-Next", "Qwen 3.8 Flash (Horde)", 19u8),
        (
            "koboldcpp/gemma-4-31B-it-heretic",
            "Gemma 4 31B (Horde)",
            20u8,
        ),
        (
            "koboldcpp/Mistral-Nemo-12B-Instruct",
            "Mistral Nemo 12B (Horde)",
            21u8,
        ),
        (
            "aphrodite/TheDrummer/Skyfall-31B-v4.2",
            "Skyfall 31B (Horde)",
            22u8,
        ),
        (
            "koboldcpp/Qwen_Qwen3-0.6B-IQ4_XS",
            "Qwen 3 0.6B Cepat (Horde)",
            23u8,
        ),
    ] {
        list.push(AiModel {
            provider: "ai_horde".into(),
            provider_label: "AI Horde".into(),
            id: id.into(),
            label: label.into(),
            priority: prio,
            streaming: false,
            last_ok: None,
            last_error: None,
            healthy: true,
        });
    }
    list
}

/// Registry provider keyless yang sudah diuji langsung (bukan daftar teori).
/// Provider yang sekarang mewajibkan API key tetap ditampilkan sebagai offline
/// supaya UI jujur, tetapi tidak pernah dipakai pada mode auto.
pub fn default_models() -> Vec<AiModel> {
    let mut list = Vec::new();
    let mut priority: u8 = 1;

    let groups: [(&str, &str, &[(&str, &str)]); 11] = [
        (
            "apiaifree",
            "APIAIFree (keyless)",
            &[("free-ai", "Free AI · 10.000 request/hari")],
        ),
        (
            "jarvisclaw",
            "JarvisClaw (keyless)",
            &[("auto/free", "Auto Free · Nemotron 3 Ultra 550B")],
        ),
        (
            "flm",
            "FLM Stonech (keyless)",
            &[("auto", "FLM Auto · 60 req/menit")],
        ),
        (
            "ovhcloud",
            "OVHcloud AI Endpoints",
            &[
                ("Meta-Llama-3_3-70B-Instruct", "Llama 3.3 70B · OVHcloud"),
                ("Qwen3.5-397B-A17B", "Qwen 3.5 397B · OVHcloud"),
                ("Qwen3.8-27B", "Qwen 3.8 27B · OVHcloud"),
                ("gpt-oss-120b", "GPT-OSS 120B · OVHcloud"),
                ("gpt-oss-20b", "GPT-OSS 20B · OVHcloud"),
                (
                    "Mistral-Small-3.2-24B-Instruct-2506",
                    "Mistral Small 3.2 · OVHcloud",
                ),
                ("gemma-4-26b-a4b", "Gemma 4 26B · OVHcloud"),
                ("DeepSeek-V4.1-Flash-1017", "DeepSeek V4.1 Flash · OVHcloud"),
                ("Qwen3.6-27B", "Qwen 3.6 27B · OVHcloud"),
                ("nemotron3-nano-30b", "Nemotron 3 Nano 30B · OVHcloud"),
                ("Qwen3.5-9B", "Qwen 3.5 9B · OVHcloud"),
                ("clef-flash", "Clef Flash · OVHcloud"),
            ],
        ),
        (
            "pollinations",
            "Pollinations",
            &[
                ("openai-fast", "OpenAI Fast · Pollinations"),
                ("openai", "OpenAI · Pollinations"),
                ("gpt-oss", "GPT-OSS · Pollinations"),
                ("gpt-oss-20b", "GPT-OSS 20B · Pollinations"),
                ("ovh-reasoning", "OVH Reasoning · Pollinations"),
            ],
        ),
        (
            "ai_horde",
            "AI Horde (komunitas)",
            &[
                ("koboldcpp/Qwen3-4B-Instruct-2507", "Qwen 3 4B · Horde"),
                ("Qwen/Qwen3-4B-Instruct-2507", "Qwen 3 4B Q · Horde"),
                ("koboldcpp/gemma-3-270m-it-F16", "Gemma 3 270M · Horde"),
                ("koboldcpp/mythomax-l2-13b.Q2_K", "MythoMax 13B · Horde"),
            ],
        ),
        (
            "llm7",
            "LLM7.io (butuh key)",
            &[("gpt-4.1-mini", "GPT-4.1 Mini · LLM7")],
        ),
        (
            "kilo",
            "Kilo Gateway (butuh key)",
            &[("kilo-auto/efficient", "Auto Efficient · Kilo")],
        ),
        (
            "requesty",
            "Requesty (butuh key)",
            &[("gpt-4o-mini", "GPT-4o Mini · Requesty")],
        ),
        (
            "openrouter",
            "OpenRouter Free (butuh key)",
            &[(
                "meta-llama/llama-3.2-3b-instruct:free",
                "Llama 3.2 3B · OpenRouter",
            )],
        ),
        (
            "animica",
            "Animica.dev (offline)",
            &[("kimi-k3", "Kimi K3 · Animica")],
        ),
    ];

    for (provider, provider_label, models) in groups {
        for (id, label) in models {
            list.push(AiModel {
                provider: provider.into(),
                provider_label: provider_label.into(),
                id: (*id).into(),
                label: (*label).into(),
                priority,
                streaming: provider != "ai_horde",
                last_ok: None,
                last_error: None,
                healthy: provider == "apiaifree"
                    || provider == "jarvisclaw"
                    || provider == "flm"
                    || provider == "ovhcloud"
                    || provider == "pollinations",
            });
            priority = priority.saturating_add(1);
        }
    }
    list
}

/// Provider yang endpoint-nya ada tetapi wajib token/akun.
pub fn provider_needs_key(provider: &str) -> bool {
    matches!(provider, "llm7" | "kilo" | "requesty" | "openrouter")
}

pub fn snapshot_models() -> Vec<AiModel> {
    registry().lock().map(|g| g.clone()).unwrap_or_default()
}

pub fn latest_health() -> Vec<(String, bool, u64, String, Instant)> {
    health().lock().map(|g| g.clone()).unwrap_or_default()
}

pub fn health_score(model_id: &str) -> Option<(bool, u64, String)> {
    health().lock().ok().and_then(|g| {
        g.iter()
            .find(|(id, ..)| id == model_id)
            .map(|(_, ok, ms, note, _)| (*ok, *ms, note.clone()))
    })
}

/// Probe ringan saat aplikasi baru menyala: satu request mini per provider,
/// dengan timeout pendek agar startup tidak terasa lambat.
pub async fn probe_all(client: &Client) -> Vec<ProviderInfo> {
    let mut out = Vec::new();

    // --- Provider keyless yang benar-benar dipakai failover ---
    // Semua probe jaringan dijalankan bersamaan; dulu berurutan bisa ~7 dtk.
    let keyless = [
        (
            "apiaifree",
            "APIAIFree (keyless)",
            "https://apiaifree.com",
            "Tanpa API key. Kuota 10.000 request/hari, ±2 permintaan paralel.",
        ),
        (
            "jarvisclaw",
            "JarvisClaw (keyless)",
            "https://jarvisclaw.ai",
            "Tanpa API key. Route auto/free memakai Nemotron 3 Ultra 550B.",
        ),
        (
            "flm",
            "FLM Stonech (keyless)",
            "https://flm.stonech.at",
            "Tanpa API key. Batas 60 request/menit dan 20.000/hari per IP.",
        ),
    ];
    let (r_api, r_jarvis, r_flm, r_poll, r_ovh, (r_horde, horde_latency)) = tokio::join!(
        apiaifree_probe(client),
        jarvis_probe(client),
        flm_probe(client),
        pollinations_probe(client),
        ovhcloud_probe(client),
        async {
            let t = Instant::now();
            let r = horde_models(client).await;
            (r, t.elapsed().as_millis() as u64)
        },
    );
    for ((id, label, homepage, note), result) in keyless.into_iter().zip([r_api, r_jarvis, r_flm]) {
        let provider_models: Vec<String> = snapshot_models()
            .into_iter()
            .filter(|m| m.provider == id)
            .map(|m| m.id)
            .collect();
        match result {
            Ok(latency) => {
                for model_id in &provider_models {
                    record_health(model_id, true, latency, "provider merespons");
                }
                out.push(ProviderInfo {
                    id: id.into(),
                    label: label.into(),
                    homepage: homepage.into(),
                    needs_key: false,
                    models: provider_models,
                    online: true,
                    latency_ms: latency,
                    note: note.into(),
                });
            }
            Err(err) => {
                for model_id in &provider_models {
                    record_health(model_id, false, 0, &err);
                }
                out.push(ProviderInfo {
                    id: id.into(),
                    label: label.into(),
                    homepage: homepage.into(),
                    needs_key: false,
                    models: provider_models,
                    online: false,
                    latency_ms: 0,
                    note: format!(
                        "Probe gagal: {}. Tetap ditampilkan dan dicoba lagi saat chat.",
                        truncate(&err, 140)
                    ),
                });
            }
        }
    }

    // Pollinations — endpoint model sering hidup walau kuota chat habis.
    let poll = r_poll;
    let poll_models: Vec<String> = snapshot_models()
        .into_iter()
        .filter(|m| m.provider == "pollinations")
        .map(|m| m.id)
        .collect();
    match poll {
        Ok(latency) => {
            for model_id in &poll_models {
                record_health(model_id, true, latency, "endpoint hidup");
            }
            out.push(ProviderInfo {
                id: "pollinations".into(),
                label: "Pollinations (OpenAI-compatible)".into(),
                homepage: "https://pollinations.ai".into(),
                needs_key: false,
                models: poll_models,
                online: true,
                latency_ms: latency,
                note: "Tanpa API key. Kuota anonim 1 balasan / 45 detik; failover otomatis.".into(),
            });
        }
        Err(err) => {
            for model_id in &poll_models {
                record_health(model_id, false, 0, &err);
            }
            out.push(ProviderInfo {
                id: "pollinations".into(),
                label: "Pollinations (OpenAI-compatible)".into(),
                homepage: "https://pollinations.ai".into(),
                needs_key: false,
                models: poll_models,
                online: false,
                latency_ms: 0,
                note: "Endpoint tidak merespons; tetap ditampilkan.".into(),
            });
        }
    }

    // OVHcloud — model list hidup tanpa key; chat dibatasi per model/IP.
    let ovh_models: Vec<String> = snapshot_models()
        .into_iter()
        .filter(|m| m.provider == "ovhcloud")
        .map(|m| m.id)
        .collect();
    match r_ovh {
        Ok((latency, _)) => {
            for model_id in &ovh_models {
                record_health(model_id, true, latency, "model tersedia");
            }
            out.push(ProviderInfo {
                id: "ovhcloud".into(),
                label: "OVHcloud AI Endpoints".into(),
                homepage: "https://ovhcloud.com/public-cloud/ai-endpoints".into(),
                needs_key: false,
                models: ovh_models,
                online: true,
                latency_ms: latency,
                note: "Anonim tanpa key. Rate limit per model; failover ke model lain.".into(),
            });
        }
        Err(err) => {
            for model_id in &ovh_models {
                record_health(model_id, false, 0, &err);
            }
            out.push(ProviderInfo {
                id: "ovhcloud".into(),
                label: "OVHcloud AI Endpoints".into(),
                homepage: "https://ovhcloud.com/public-cloud/ai-endpoints".into(),
                needs_key: false,
                models: ovh_models,
                online: false,
                latency_ms: 0,
                note: format!("Probe gagal: {}. Tetap ditampilkan.", truncate(&err, 140)),
            });
        }
    }

    // AI Horde — antrean komunitas; model hidup disinkronkan ke registry.
    let horde = r_horde;
    match horde {
        Ok(models) if !models.is_empty() => {
            sync_horde_models(&models);
            let listed: Vec<String> = snapshot_models()
                .into_iter()
                .filter(|m| m.provider == "ai_horde")
                .map(|m| m.id)
                .collect();
            for model_id in &listed {
                record_health(model_id, true, horde_latency, "worker tersedia");
            }
            out.push(ProviderInfo {
                id: "ai_horde".into(),
                label: "AI Horde (komunitas, key anonim)".into(),
                homepage: "https://aihorde.net".into(),
                needs_key: false,
                models: listed,
                online: true,
                latency_ms: horde_latency,
                note: "Puluhan model komunitas. Bisa antre saat ramai; failover ke provider lain."
                    .into(),
            });
        }
        _ => out.push(ProviderInfo {
            id: "ai_horde".into(),
            label: "AI Horde (komunitas, key anonim)".into(),
            homepage: "https://aihorde.net".into(),
            needs_key: false,
            models: snapshot_models()
                .into_iter()
                .filter(|m| m.provider == "ai_horde")
                .map(|m| m.id)
                .collect(),
            online: false,
            latency_ms: 0,
            note: "Tidak ada worker merespons; endpoint tetap ditampilkan.".into(),
        }),
    }

    // Provider yang butuh akun tetap ditampilkan sebagai offline — jujur,
    // tidak dipakai di mode auto, tetapi bisa dipilih manual setelah user
    // memasang API key pada build berikutnya.
    for (id, label, homepage, note) in [
        (
            "llm7",
            "LLM7.io (butuh key)",
            "https://llm7.io",
            "Model list hidup, tetapi chat menolak key anonim 'unused'. Butuh API key gratis.",
        ),
        (
            "kilo",
            "Kilo Gateway (butuh key)",
            "https://kilo.ai",
            "Gateway membalas 401 PAID_MODEL_AUTH_REQUIRED untuk request tanpa akun.",
        ),
        (
            "requesty",
            "Requesty (butuh key)",
            "https://requesty.ai",
            "Router membalas 401 Unauthorized tanpa API key.",
        ),
        (
            "openrouter",
            "OpenRouter Free (butuh key)",
            "https://openrouter.ai",
            "Butuh akun gratis dan API key; tidak dipakai pada mode auto.",
        ),
        (
            "animica",
            "Animica.dev (offline)",
            "https://animica.dev",
            "DNS/endpoint tidak merespons saat diuji. Ditampilkan sebagai offline.",
        ),
    ] {
        let models: Vec<String> = snapshot_models()
            .into_iter()
            .filter(|m| m.provider == id)
            .map(|m| m.id)
            .collect();
        if models.is_empty() {
            continue;
        }
        for model_id in &models {
            record_health(model_id, false, 0, note);
        }
        out.push(ProviderInfo {
            id: id.into(),
            label: label.into(),
            homepage: homepage.into(),
            needs_key: matches!(id, "llm7" | "kilo" | "requesty" | "openrouter"),
            models,
            online: false,
            latency_ms: 0,
            note: note.into(),
        });
    }

    remember_probe(&out);
    out
}

/// Hasil probe terakhir + waktunya. Dipakai agar beberapa tab/jendela tidak
/// memicu probe jaringan beruntun dan pembukaan ulang UI langsung dapat data.
fn probe_cache() -> &'static Mutex<Option<(Instant, Vec<ProviderInfo>)>> {
    static CACHE: OnceLock<Mutex<Option<(Instant, Vec<ProviderInfo>)>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(None))
}

fn remember_probe(list: &[ProviderInfo]) {
    if let Ok(mut g) = probe_cache().lock() {
        *g = Some((Instant::now(), list.to_vec()));
    }
}

/// `probe_all` dengan cache 120 dtk. `force = true` (tombol Refresh di UI)
/// selalu melakukan probe baru.
pub async fn probe_all_cached(client: &Client, force: bool) -> Vec<ProviderInfo> {
    if !force {
        if let Ok(g) = probe_cache().lock() {
            if let Some((at, list)) = g.as_ref() {
                if at.elapsed() < Duration::from_secs(120) {
                    return list.clone();
                }
            }
        }
    }
    probe_all(client).await
}

#[allow(dead_code)]
async fn legacy_probe_all(client: &Client) -> Vec<ProviderInfo> {
    let mut out = Vec::new();

    // Pollinations
    let poll = pollinations_probe(client).await;
    if let Ok(latency) = poll {
        record_health("openai", true, latency, "ok");
        out.push(ProviderInfo {
            id: "pollinations".into(),
            label: "Pollinations (OpenAI-compatible)".into(),
            homepage: "https://pollinations.ai".into(),
            needs_key: false,
            models: vec!["openai".into(), "openai-fast".into()],
            online: true,
            latency_ms: latency,
            note: "Tanpa API key. Satu model publik anonim; autofailover ke provider lain.".into(),
        });
    } else {
        record_health("openai", false, 0, "probe gagal");
        out.push(ProviderInfo {
            id: "pollinations".into(),
            label: "Pollinations (OpenAI-compatible)".into(),
            homepage: "https://pollinations.ai".into(),
            needs_key: false,
            models: vec!["openai".into(), "openai-fast".into()],
            online: false,
            latency_ms: 0,
            note: "Probe gagal; sistem akan mencoba lagi saat chat pertama.".into(),
        });
    }

    // OVHcloud AI Endpoints
    let ovh = ovhcloud_probe(client).await;
    if let Ok((latency, models)) = ovh {
        for id in &models {
            record_health(id, true, latency, "model tersedia");
        }
        out.push(ProviderInfo {
            id: "ovhcloud".into(),
            label: "OVHcloud AI Endpoints".into(),
            homepage: "https://ovhcloud.com/public-cloud/ai-endpoints".into(),
            needs_key: false,
            models,
            online: true,
            latency_ms: latency,
            note: "Anonim 2 RPM per IP per model. Tidak perlu akun.".into(),
        });
    } else {
        out.push(ProviderInfo {
            id: "ovhcloud".into(),
            label: "OVHcloud AI Endpoints".into(),
            homepage: "https://ovhcloud.com/public-cloud/ai-endpoints".into(),
            needs_key: false,
            models: Vec::new(),
            online: false,
            latency_ms: 0,
            note: "Tidak merespons; endpoint tetap ditampilkan.".into(),
        });
    }

    // LLM7.io
    let llm7 = llm7_probe(client).await;
    if let Ok((latency, models)) = llm7 {
        for id in &models {
            record_health(id, true, latency, "model tersedia");
        }
        out.push(ProviderInfo {
            id: "llm7".into(),
            label: "LLM7.io".into(),
            homepage: "https://llm7.io".into(),
            needs_key: false,
            models,
            online: true,
            latency_ms: latency,
            note: "Anonim dengan key 'unused', 30 RPM. Email opsional untuk 120 RPM.".into(),
        });
    } else {
        out.push(ProviderInfo {
            id: "llm7".into(),
            label: "LLM7.io".into(),
            homepage: "https://llm7.io".into(),
            needs_key: false,
            models: Vec::new(),
            online: false,
            latency_ms: 0,
            note: "Tidak merespons; endpoint tetap ditampilkan.".into(),
        });
    }

    // Animica.dev
    let animica = animica_probe(client).await;
    if let Ok((latency, models)) = animica {
        for id in &models {
            record_health(id, true, latency, "model tersedia");
        }
        out.push(ProviderInfo {
            id: "animica".into(),
            label: "Animica.dev".into(),
            homepage: "https://animica.dev".into(),
            needs_key: false,
            models,
            online: true,
            latency_ms: latency,
            note: "Anonim, 30 RPM per IP. Model dari jaringan volunteer.".into(),
        });
    } else {
        out.push(ProviderInfo {
            id: "animica".into(),
            label: "Animica.dev".into(),
            homepage: "https://animica.dev".into(),
            needs_key: false,
            models: Vec::new(),
            online: false,
            latency_ms: 0,
            note: "Tidak merespons; endpoint tetap ditampilkan.".into(),
        });
    }

    // Kilo AI Gateway
    let kilo = kilo_probe(client).await;
    if let Ok((latency, models)) = kilo {
        for id in &models {
            record_health(id, true, latency, "model tersedia");
        }
        out.push(ProviderInfo {
            id: "kilo".into(),
            label: "Kilo AI Gateway".into(),
            homepage: "https://kilo.ai".into(),
            needs_key: false,
            models,
            online: true,
            latency_ms: latency,
            note: "Anonim 200 req/hour per IP. Model gratis terbatas.".into(),
        });
    } else {
        out.push(ProviderInfo {
            id: "kilo".into(),
            label: "Kilo AI Gateway".into(),
            homepage: "https://kilo.ai".into(),
            needs_key: false,
            models: Vec::new(),
            online: false,
            latency_ms: 0,
            note: "Tidak merespons; endpoint tetap ditampilkan.".into(),
        });
    }

    // Requesty
    let requesty = requesty_probe(client).await;
    if let Ok((latency, models)) = requesty {
        for id in &models {
            record_health(id, true, latency, "model tersedia");
        }
        out.push(ProviderInfo {
            id: "requesty".into(),
            label: "Requesty".into(),
            homepage: "https://requesty.ai".into(),
            needs_key: false,
            models,
            online: true,
            latency_ms: latency,
            note: "Butuh akun gratis untuk limit lebih tinggi (200 req/day anonim).".into(),
        });
    } else {
        out.push(ProviderInfo {
            id: "requesty".into(),
            label: "Requesty".into(),
            homepage: "https://requesty.ai".into(),
            needs_key: false,
            models: Vec::new(),
            online: false,
            latency_ms: 0,
            note: "Tidak merespons; endpoint tetap ditampilkan.".into(),
        });
    }

    // OpenRouter free tier
    let openrouter = openrouter_probe(client).await;
    if let Ok((latency, models)) = openrouter {
        for id in &models {
            record_health(id, true, latency, "model tersedia");
        }
        out.push(ProviderInfo {
            id: "openrouter".into(),
            label: "OpenRouter Free Tier".into(),
            homepage: "https://openrouter.ai".into(),
            needs_key: true,
            models,
            online: true,
            latency_ms: latency,
            note: "Butuh akun gratis. Model :free terbatas 20 req/min, 1000 req/day.".into(),
        });
    } else {
        out.push(ProviderInfo {
            id: "openrouter".into(),
            label: "OpenRouter Free Tier".into(),
            homepage: "https://openrouter.ai".into(),
            needs_key: true,
            models: Vec::new(),
            online: false,
            latency_ms: 0,
            note: "Tidak merespons; endpoint tetap ditampilkan.".into(),
        });
    }

    // AI Horde
    let horde_started = Instant::now();
    let horde = horde_models(client).await;
    let horde_latency = horde_started.elapsed().as_millis() as u64;
    match horde {
        Ok(models) if !models.is_empty() => {
            for id in &models {
                record_health(id, true, horde_latency, "worker tersedia");
            }
            sync_horde_models(&models);
            out.push(ProviderInfo {
                id: "ai_horde".into(),
                label: "AI Horde (komunitas, key anonim)".into(),
                homepage: "https://aihorde.net".into(),
                needs_key: false,
                models,
                online: true,
                latency_ms: horde_latency,
                note: "Puluhan model, key anonim 0000000000. Bisa antre saat ramai.".into(),
            });
        }
        _ => out.push(ProviderInfo {
            id: "ai_horde".into(),
            label: "AI Horde (komunitas, key anonim)".into(),
            homepage: "https://aihorde.net".into(),
            needs_key: false,
            models: Vec::new(),
            online: false,
            latency_ms: 0,
            note: "Tidak ada worker merespons; endpoint tetap ditampilkan.".into(),
        }),
    }

    out
}

/// Tambahkan model Horde yang hidup ke registry. Prioritas mengikuti urutan
/// abjad dari API supaya tidak "menabrak" prioritas model utama.
fn sync_horde_models(alive: &[String]) {
    let Ok(mut models) = registry().lock() else {
        return;
    };
    let mut next_priority = models
        .iter()
        .filter(|m| m.provider == "ai_horde")
        .map(|m| m.priority)
        .max()
        .unwrap_or(17)
        .saturating_add(1);
    for id in alive {
        if models
            .iter()
            .any(|m| m.provider == "ai_horde" && m.id == *id)
        {
            continue;
        }
        models.push(AiModel {
            provider: "ai_horde".into(),
            provider_label: "AI Horde".into(),
            id: id.clone(),
            label: format!("{} (Horde)", short_model_label(id)),
            priority: next_priority,
            streaming: false,
            last_ok: None,
            last_error: None,
            healthy: true,
        });
        next_priority = next_priority.saturating_add(1);
    }
}

/// Nama model Horde panjang ("koboldcpp/Llama-3.2-3B-Instruct-Q4_K_M").
/// Ambil bagian setelah "/" dan buang akhiran kuantisasi agar dropdown terbaca.
fn short_model_label(id: &str) -> String {
    let base = id.rsplit('/').next().unwrap_or(id);
    let trimmed = base
        .trim_end_matches("-Q4_K_M")
        .trim_end_matches("-Q5_K_M")
        .trim_end_matches("-Q8_0")
        .trim_end_matches("-iq4_xs")
        .trim_end_matches(".gguf");
    if trimmed.is_empty() {
        base.to_string()
    } else {
        trimmed.to_string()
    }
}

fn record_health(id: &str, ok: bool, latency_ms: u64, note: &str) {
    if let Ok(mut g) = health().lock() {
        g.retain(|(mid, ..)| mid != id);
        g.push((
            id.to_string(),
            ok,
            latency_ms,
            note.to_string(),
            Instant::now(),
        ));
        if g.len() > 128 {
            g.remove(0);
        }
    }
    if let Ok(mut models) = registry().lock() {
        if let Some(m) = models.iter_mut().find(|m| m.id == id) {
            m.healthy = ok;
            m.last_error = if ok { None } else { Some(note.to_string()) };
            if ok {
                m.last_ok = Some(Instant::now());
            }
        }
    }
}

pub fn mark_ok(id: &str, latency_ms: u64) {
    record_health(id, true, latency_ms, "jawaban diterima");
}

pub fn mark_fail(id: &str, note: &str) {
    record_health(id, false, 0, note);
}

#[allow(dead_code)]
pub fn chosen_model(requested: &str) -> Option<AiModel> {
    let models = snapshot_models();
    let req = requested.trim();
    if !req.is_empty() && req != "auto" {
        if let Some(m) = models.iter().find(|m| m.id == req) {
            return Some(m.clone());
        }
    }
    ordering(&models).into_iter().next()
}

/// Urutan percobaan: model sehat paling cepat dulu, lalu sisanya.
pub fn ordering(models: &[AiModel]) -> Vec<AiModel> {
    let mut list: Vec<AiModel> = models
        .iter()
        .filter(|m| m.id != "auto")
        .filter(|m| !provider_needs_key(&m.provider))
        .filter(|m| m.provider != "animica")
        .cloned()
        .collect();
    list.sort_by_key(|m| {
        let h = health_score(&m.id);
        let penalty = match h {
            Some((true, ..)) => 0u32,
            Some((false, ..)) => 2,
            None => 1,
        };
        penalty * 10 + m.priority as u32
    });
    list
}

// ---------------------------------------------------------------------------
// Provider keyless baru (diuji hidup 2026): APIAIFree, JarvisClaw, FLM.
// ---------------------------------------------------------------------------

async fn keyless_openai_chat(
    client: &Client,
    url: &str,
    model: &str,
    system_msg: &str,
    prompt: &str,
    bearer: Option<&str>,
    timeout_secs: u64,
) -> Result<String, String> {
    let payload = serde_json::json!({
        "model": model,
        "messages": [
            { "role": "system", "content": system_msg },
            { "role": "user", "content": prompt }
        ],
        "temperature": 0.72,
        "stream": false
    });
    let mut req = client
        .post(url)
        .header("Content-Type", "application/json")
        .header("Accept", "application/json")
        .header("User-Agent", "Rushtify/2.1 (Music Assistant)")
        .json(&payload)
        .timeout(Duration::from_secs(timeout_secs));
    if let Some(token) = bearer {
        req = req.header("Authorization", format!("Bearer {}", token));
    }
    let resp = req.send().await.map_err(|e| e.to_string())?;
    let status = resp.status();
    let body = resp.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        return Err(format!("HTTP {}: {}", status, truncate(&body, 180)));
    }
    let json: serde_json::Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
    let content = json
        .pointer("/choices/0/message/content")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if content.is_empty() {
        return Err("jawaban kosong".into());
    }
    Ok(content)
}

async fn apiaifree_probe(client: &Client) -> Result<u64, String> {
    let started = Instant::now();
    let resp = client
        .get("https://api.apiaifree.com/v1/models")
        .header("User-Agent", "Rushtify/2.1 (Music Assistant)")
        .timeout(Duration::from_secs(10))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("HTTP {}", resp.status()));
    }
    Ok(started.elapsed().as_millis() as u64)
}

pub async fn apiaifree_chat(
    client: &Client,
    model: &str,
    system_msg: &str,
    prompt: &str,
) -> Result<String, String> {
    keyless_openai_chat(
        client,
        "https://api.apiaifree.com/v1/chat/completions",
        model,
        system_msg,
        prompt,
        None,
        45,
    )
    .await
}

async fn jarvis_probe(client: &Client) -> Result<u64, String> {
    let started = Instant::now();
    let resp = client
        .post("https://api.jarvisclaw.ai/v1/chat/completions")
        .header("Content-Type", "application/json")
        .header("User-Agent", "Rushtify/2.1 (Music Assistant)")
        .json(&serde_json::json!({
            "model": "auto/free",
            "messages": [{ "role": "user", "content": "ping" }],
            "max_tokens": 1,
            "stream": false
        }))
        .timeout(Duration::from_secs(25))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = resp.status();
    if !status.is_success() {
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("HTTP {}: {}", status, truncate(&body, 140)));
    }
    Ok(started.elapsed().as_millis() as u64)
}

pub async fn jarvis_chat(
    client: &Client,
    model: &str,
    system_msg: &str,
    prompt: &str,
) -> Result<String, String> {
    keyless_openai_chat(
        client,
        "https://api.jarvisclaw.ai/v1/chat/completions",
        model,
        system_msg,
        prompt,
        None,
        45,
    )
    .await
}

async fn flm_probe(client: &Client) -> Result<u64, String> {
    let started = Instant::now();
    let resp = client
        .get("https://flm.stonech.at/v1/models")
        .header("User-Agent", "Rushtify/2.1 (Music Assistant)")
        .timeout(Duration::from_secs(10))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("HTTP {}", resp.status()));
    }
    Ok(started.elapsed().as_millis() as u64)
}

pub async fn flm_chat(
    client: &Client,
    model: &str,
    system_msg: &str,
    prompt: &str,
) -> Result<String, String> {
    keyless_openai_chat(
        client,
        "https://flm.stonech.at/v1/chat/completions",
        model,
        system_msg,
        prompt,
        None,
        45,
    )
    .await
}

// ---------------------------------------------------------------------------
// Provider 1: Pollinations
// ---------------------------------------------------------------------------

async fn pollinations_probe(client: &Client) -> Result<u64, String> {
    let started = Instant::now();
    let resp = client
        .get("https://text.pollinations.ai/models")
        .header("User-Agent", "Rushtify/2.1 (Music Assistant)")
        .timeout(Duration::from_secs(6))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if resp.status().is_success() {
        Ok(started.elapsed().as_millis() as u64)
    } else {
        Err(format!("HTTP {}", resp.status()))
    }
}

pub async fn pollinations_chat(
    client: &Client,
    model: &str,
    system_msg: &str,
    prompt: &str,
) -> Result<String, String> {
    let payload = serde_json::json!({
        "model": model,
        "messages": [
            { "role": "system", "content": system_msg },
            { "role": "user", "content": prompt }
        ],
        "temperature": 0.7,
        "private": true,
        "referrer": "rushtify-app"
    });
    let resp = client
        .post("https://text.pollinations.ai/openai")
        .header("Content-Type", "application/json")
        .header("Accept", "application/json")
        .header("User-Agent", "Rushtify/2.1 (Music Assistant)")
        .json(&payload)
        .timeout(Duration::from_secs(36))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = resp.status();
    let body = resp.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        return Err(format!(
            "Pollinations HTTP {}: {}",
            status,
            truncate(&body, 160)
        ));
    }
    let json: serde_json::Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
    let content = json
        .pointer("/choices/0/message/content")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if content.is_empty() {
        return Err("Pollinations mengembalikan jawaban kosong".into());
    }
    Ok(content)
}

// ---------------------------------------------------------------------------
// Provider 2: OVHcloud AI Endpoints
// ---------------------------------------------------------------------------

async fn ovhcloud_probe(client: &Client) -> Result<(u64, Vec<String>), String> {
    let started = Instant::now();
    let resp = client
        .get("https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/models")
        .header("User-Agent", "Rushtify/2.1 (Music Assistant)")
        .timeout(Duration::from_secs(8))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("OVHcloud HTTP {}", resp.status()));
    }
    let json: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let models: Vec<String> = json
        .get("data")
        .and_then(|d| d.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|m| m.get("id").and_then(|v| v.as_str()))
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string())
                .collect()
        })
        .unwrap_or_default();
    Ok((started.elapsed().as_millis() as u64, models))
}

pub async fn ovhcloud_chat(
    client: &Client,
    model: &str,
    system_msg: &str,
    prompt: &str,
) -> Result<String, String> {
    let payload = serde_json::json!({
        "model": model,
        "messages": [
            { "role": "system", "content": system_msg },
            { "role": "user", "content": prompt }
        ],
        "temperature": 0.7,
        "stream": false
    });
    let resp = client
        .post("https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions")
        .header("Content-Type", "application/json")
        .header("Accept", "application/json")
        .header("User-Agent", "Rushtify/2.1 (Music Assistant)")
        .json(&payload)
        .timeout(Duration::from_secs(60))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = resp.status();
    let body = resp.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        return Err(format!(
            "OVHcloud HTTP {}: {}",
            status,
            truncate(&body, 160)
        ));
    }
    let json: serde_json::Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
    let content = json
        .pointer("/choices/0/message/content")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if content.is_empty() {
        return Err("OVHcloud mengembalikan jawaban kosong".into());
    }
    Ok(content)
}

// ---------------------------------------------------------------------------
// Provider 3: LLM7.io
// ---------------------------------------------------------------------------

#[allow(dead_code)]
async fn llm7_probe(client: &Client) -> Result<(u64, Vec<String>), String> {
    let started = Instant::now();
    let resp = client
        .get("https://api.llm7.io/v1/models")
        .header("User-Agent", "Rushtify/2.1 (Music Assistant)")
        .timeout(Duration::from_secs(8))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("LLM7 HTTP {}", resp.status()));
    }
    let json: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let models: Vec<String> = json
        .get("data")
        .and_then(|d| d.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|m| m.get("id").and_then(|v| v.as_str()))
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string())
                .collect()
        })
        .unwrap_or_default();
    Ok((started.elapsed().as_millis() as u64, models))
}

pub async fn llm7_chat(
    client: &Client,
    model: &str,
    system_msg: &str,
    prompt: &str,
) -> Result<String, String> {
    let payload = serde_json::json!({
        "model": model,
        "messages": [
            { "role": "system", "content": system_msg },
            { "role": "user", "content": prompt }
        ],
        "temperature": 0.7,
        "stream": false
    });
    let resp = client
        .post("https://api.llm7.io/v1/chat/completions")
        .header("Content-Type", "application/json")
        .header("Accept", "application/json")
        .header("Authorization", "Bearer unused")
        .header("User-Agent", "Rushtify/2.1 (Music Assistant)")
        .json(&payload)
        .timeout(Duration::from_secs(60))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = resp.status();
    let body = resp.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        return Err(format!("LLM7 HTTP {}: {}", status, truncate(&body, 160)));
    }
    let json: serde_json::Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
    let content = json
        .pointer("/choices/0/message/content")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if content.is_empty() {
        return Err("LLM7 mengembalikan jawaban kosong".into());
    }
    Ok(content)
}

// ---------------------------------------------------------------------------
// Provider 4: Animica.dev
// ---------------------------------------------------------------------------

#[allow(dead_code)]
async fn animica_probe(client: &Client) -> Result<(u64, Vec<String>), String> {
    let started = Instant::now();
    let resp = client
        .get("https://animica.dev/v1/models")
        .header("User-Agent", "Rushtify/2.1 (Music Assistant)")
        .timeout(Duration::from_secs(8))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("Animica HTTP {}", resp.status()));
    }
    let json: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let models: Vec<String> = json
        .get("data")
        .and_then(|d| d.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|m| m.get("id").and_then(|v| v.as_str()))
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string())
                .collect()
        })
        .unwrap_or_default();
    Ok((started.elapsed().as_millis() as u64, models))
}

pub async fn animica_chat(
    client: &Client,
    model: &str,
    system_msg: &str,
    prompt: &str,
) -> Result<String, String> {
    let payload = serde_json::json!({
        "model": model,
        "messages": [
            { "role": "system", "content": system_msg },
            { "role": "user", "content": prompt }
        ],
        "temperature": 0.7,
        "stream": false
    });
    let resp = client
        .post("https://animica.dev/v1/chat/completions")
        .header("Content-Type", "application/json")
        .header("Accept", "application/json")
        .header("User-Agent", "Rushtify/2.1 (Music Assistant)")
        .json(&payload)
        .timeout(Duration::from_secs(120))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = resp.status();
    let body = resp.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        return Err(format!("Animica HTTP {}: {}", status, truncate(&body, 160)));
    }
    let json: serde_json::Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
    let content = json
        .pointer("/choices/0/message/content")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if content.is_empty() {
        return Err("Animica mengembalikan jawaban kosong".into());
    }
    Ok(content)
}

// ---------------------------------------------------------------------------
// Provider 5: Kilo AI Gateway
// ---------------------------------------------------------------------------

#[allow(dead_code)]
async fn kilo_probe(client: &Client) -> Result<(u64, Vec<String>), String> {
    let started = Instant::now();
    let resp = client
        .get("https://api.kilo.ai/api/gateway/v1/models")
        .header("User-Agent", "Rushtify/2.1 (Music Assistant)")
        .timeout(Duration::from_secs(8))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("Kilo Gateway HTTP {}", resp.status()));
    }
    let json: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let models: Vec<String> = json
        .get("data")
        .and_then(|d| d.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|m| m.get("id").and_then(|v| v.as_str()))
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string())
                .collect()
        })
        .unwrap_or_default();
    Ok((started.elapsed().as_millis() as u64, models))
}

pub async fn kilo_chat(
    client: &Client,
    model: &str,
    system_msg: &str,
    prompt: &str,
) -> Result<String, String> {
    let payload = serde_json::json!({
        "model": model,
        "messages": [
            { "role": "system", "content": system_msg },
            { "role": "user", "content": prompt }
        ],
        "temperature": 0.7,
        "stream": false
    });
    let resp = client
        .post("https://api.kilo.ai/api/gateway/v1/chat/completions")
        .header("Content-Type", "application/json")
        .header("Accept", "application/json")
        .header("User-Agent", "Rushtify/2.1 (Music Assistant)")
        .json(&payload)
        .timeout(Duration::from_secs(60))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = resp.status();
    let body = resp.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        return Err(format!(
            "Kilo Gateway HTTP {}: {}",
            status,
            truncate(&body, 160)
        ));
    }
    let json: serde_json::Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
    let content = json
        .pointer("/choices/0/message/content")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if content.is_empty() {
        return Err("Kilo Gateway mengembalikan jawaban kosong".into());
    }
    Ok(content)
}

// ---------------------------------------------------------------------------
// Provider 6: Requesty
// ---------------------------------------------------------------------------

#[allow(dead_code)]
async fn requesty_probe(client: &Client) -> Result<(u64, Vec<String>), String> {
    let started = Instant::now();
    let resp = client
        .get("https://router.requesty.ai/v1/models")
        .header("User-Agent", "Rushtify/2.1 (Music Assistant)")
        .timeout(Duration::from_secs(8))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("Requesty HTTP {}", resp.status()));
    }
    let json: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let models: Vec<String> = json
        .get("data")
        .and_then(|d| d.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|m| m.get("id").and_then(|v| v.as_str()))
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string())
                .collect()
        })
        .unwrap_or_default();
    Ok((started.elapsed().as_millis() as u64, models))
}

pub async fn requesty_chat(
    client: &Client,
    model: &str,
    system_msg: &str,
    prompt: &str,
) -> Result<String, String> {
    let payload = serde_json::json!({
        "model": model,
        "messages": [
            { "role": "system", "content": system_msg },
            { "role": "user", "content": prompt }
        ],
        "temperature": 0.7,
        "stream": false
    });
    let resp = client
        .post("https://router.requesty.ai/v1/chat/completions")
        .header("Content-Type", "application/json")
        .header("Accept", "application/json")
        .header("User-Agent", "Rushtify/2.1 (Music Assistant)")
        .json(&payload)
        .timeout(Duration::from_secs(60))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = resp.status();
    let body = resp.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        return Err(format!(
            "Requesty HTTP {}: {}",
            status,
            truncate(&body, 160)
        ));
    }
    let json: serde_json::Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
    let content = json
        .pointer("/choices/0/message/content")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if content.is_empty() {
        return Err("Requesty mengembalikan jawaban kosong".into());
    }
    Ok(content)
}

// ---------------------------------------------------------------------------
// Provider 7: OpenRouter Free Tier
// ---------------------------------------------------------------------------

#[allow(dead_code)]
async fn openrouter_probe(client: &Client) -> Result<(u64, Vec<String>), String> {
    let started = Instant::now();
    let resp = client
        .get("https://openrouter.ai/api/v1/models")
        .header("User-Agent", "Rushtify/2.1 (Music Assistant)")
        .timeout(Duration::from_secs(8))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("OpenRouter HTTP {}", resp.status()));
    }
    let json: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let models: Vec<String> = json
        .get("data")
        .and_then(|d| d.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|m| m.get("id").and_then(|v| v.as_str()))
                .filter(|s| s.ends_with(":free") && !s.is_empty())
                .map(|s| s.to_string())
                .collect()
        })
        .unwrap_or_default();
    Ok((started.elapsed().as_millis() as u64, models))
}

#[allow(dead_code)]
pub async fn openrouter_chat(
    client: &Client,
    model: &str,
    system_msg: &str,
    prompt: &str,
    api_key: &str,
) -> Result<String, String> {
    let payload = serde_json::json!({
        "model": model,
        "messages": [
            { "role": "system", "content": system_msg },
            { "role": "user", "content": prompt }
        ],
        "temperature": 0.7,
        "stream": false
    });
    let resp = client
        .post("https://openrouter.ai/api/v1/chat/completions")
        .header("Content-Type", "application/json")
        .header("Accept", "application/json")
        .header("Authorization", format!("Bearer {}", api_key))
        .header("User-Agent", "Rushtify/2.1 (Music Assistant)")
        .json(&payload)
        .timeout(Duration::from_secs(60))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = resp.status();
    let body = resp.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        return Err(format!(
            "OpenRouter HTTP {}: {}",
            status,
            truncate(&body, 160)
        ));
    }
    let json: serde_json::Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
    let content = json
        .pointer("/choices/0/message/content")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if content.is_empty() {
        return Err("OpenRouter mengembalikan jawaban kosong".into());
    }
    Ok(content)
}

// ---------------------------------------------------------------------------
// Provider 8: AI Horde (async job + poll)
// ---------------------------------------------------------------------------

const HORDE_ANON_KEY: &str = "0000000000";
const HORDE_AGENT: &str = "rushtify:2.1:music-assistant";

fn horde_headers() -> Vec<(&'static str, String)> {
    vec![
        ("apikey", HORDE_ANON_KEY.to_string()),
        ("Client-Agent", HORDE_AGENT.to_string()),
        (
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36".to_string(),
        ),
    ]
}

pub async fn horde_models(client: &Client) -> Result<Vec<String>, String> {
    let mut req = client
        .get("https://aihorde.net/api/v2/status/models?type=text")
        .timeout(Duration::from_secs(8));
    for (k, v) in horde_headers().iter() {
        req = req.header(*k, v);
    }
    let resp = req.send().await.map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("Horde model list HTTP {}", resp.status()));
    }
    let list: Vec<serde_json::Value> = resp.json().await.map_err(|e| e.to_string())?;
    let mut ids: Vec<String> = list
        .iter()
        .filter(|m| m.get("count").and_then(|c| c.as_u64()).unwrap_or(0) > 0)
        .filter_map(|m| m.get("name").and_then(|n| n.as_str()))
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .filter(|s| {
            s.rsplit('/')
                .next()
                .map(|tail| !tail.trim().is_empty())
                .unwrap_or(false)
        })
        .collect();
    ids.sort();
    ids.dedup();
    Ok(ids)
}

pub async fn horde_chat(
    client: &Client,
    model: &str,
    system_msg: &str,
    prompt: &str,
) -> Result<String, String> {
    let full_prompt = format!(
        "### System:\n{}\n\n### Instruction:\n{}\n\n### Response:\n",
        system_msg, prompt
    );
    let payload = serde_json::json!({
        "prompt": full_prompt,
        "params": {
            "max_length": 420,
            "temperature": 0.7,
            "top_p": 0.92,
            "rep_pen": 1.08
        },
        "models": [model],
        "trusted_workers": false,
        "slow_workers": true
    });
    let headers = horde_headers();
    let mut req = client
        .post("https://aihorde.net/api/v2/generate/text/async")
        .timeout(Duration::from_secs(20));
    for (k, v) in headers.iter() {
        req = req.header(*k, v);
    }
    let resp = req.json(&payload).send().await.map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!(
            "Horde queue HTTP {}: {}",
            status,
            truncate(&body, 140)
        ));
    }
    let job: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let job_id = job
        .get("id")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "Horde tidak memberi job id".to_string())?
        .to_string();

    let status_url = format!("https://aihorde.net/api/v2/generate/text/status/{}", job_id);
    let deadline = Instant::now() + Duration::from_secs(75);
    while Instant::now() < deadline {
        tokio::time::sleep(Duration::from_millis(2200)).await;
        let mut req = client.get(&status_url).timeout(Duration::from_secs(12));
        for (k, v) in headers.iter() {
            req = req.header(*k, v);
        }
        let Ok(resp) = req.send().await else { continue };
        if !resp.status().is_success() {
            continue;
        }
        let Ok(json) = resp.json::<serde_json::Value>().await else {
            continue;
        };
        let done = json.get("done").and_then(|v| v.as_bool()).unwrap_or(false);
        let faulted = json
            .get("faulted")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        if faulted {
            return Err("Horde: worker gagal menyelesaikan job".into());
        }
        if done {
            let text = json
                .pointer("/generations/0/text")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            if text.is_empty() {
                return Err("Horde mengembalikan teks kosong".into());
            }
            return Ok(text);
        }
    }
    Err("Horde timeout menunggu worker".into())
}

fn truncate(value: &str, max_chars: usize) -> String {
    if value.chars().count() <= max_chars {
        return value.to_string();
    }
    value.chars().take(max_chars).collect::<String>() + "..."
}
