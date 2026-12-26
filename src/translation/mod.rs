use crate::types::LyricLine;

fn detect_source_lang(text: &str) -> &'static str {
    let mut has_hangul = false;
    let mut has_kana = false;
    let mut has_cjk = false;

    for c in text.chars() {
        let code = c as u32;
        if (0xAC00..=0xD7A3).contains(&code) {
            has_hangul = true;
            break;
        }
        if (0x3040..=0x309F).contains(&code) || (0x30A0..=0x30FF).contains(&code) {
            has_kana = true;
            break;
        }
        if (0x4E00..=0x9FFF).contains(&code) {
            has_cjk = true;
        }
    }

    if has_hangul {
        "ko"
    } else if has_kana {
        "ja"
    } else if has_cjk {
        "zh"
    } else {
        "auto"
    }
}

pub async fn translate_lyric_lines(
    client: &reqwest::Client,
    lines: &mut [LyricLine],
    target_lang: &str,
) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    if lines.is_empty() {
        return Ok(());
    }

    // Determine representative source language for the track
    let sample_text: String = lines
        .iter()
        .take(10)
        .map(|l| l.text.as_str())
        .collect::<Vec<_>>()
        .join(" ");
    let detected_src = detect_source_lang(&sample_text);

    if detected_src != "auto" && detected_src == target_lang {
        for line in lines.iter_mut() {
            line.translated_text = Some(line.text.clone());
        }
        return Ok(());
    }

    // Process in batches of 20 lines
    for chunk in lines.chunks_mut(20) {
        let combined_text: String = chunk
            .iter()
            .map(|l| l.text.trim())
            .collect::<Vec<_>>()
            .join("\n");

        if combined_text.is_empty() {
            continue;
        }

        let mut translated_lines: Option<Vec<String>> = None;

        // --- TIER 1: ismalzikri/free-translate-api (Local or Custom Server) ---
        // Expected endpoint: POST http://localhost:8000/translate with {"text": "...", "to": "id"}
        // Response: {"translatedText": "...", "status": true}
        let free_translate_payload = serde_json::json!({
            "text": combined_text,
            "to": target_lang
        });

        if let Ok(resp) = client
            .post("http://localhost:8000/translate")
            .header("Content-Type", "application/json")
            .timeout(std::time::Duration::from_millis(1500))
            .json(&free_translate_payload)
            .send()
            .await
        {
            if resp.status().is_success() {
                if let Ok(json_val) = resp.json::<serde_json::Value>().await {
                    let trans_str = json_val
                        .get("translatedText")
                        .or_else(|| json_val.get("text"))
                        .and_then(|v| v.as_str());

                    if let Some(text) = trans_str {
                        if !text.trim().is_empty() {
                            let lines_vec: Vec<String> =
                                text.split('\n').map(|s| s.trim().to_string()).collect();
                            translated_lines = Some(lines_vec);
                        }
                    }
                }
            }
        }

        // --- TIER 2: Google Chrome Extension Translation API (clients5.google.com) ---
        // Fast, high-capacity, bypasses GTX 429 rate limits
        if translated_lines.is_none() {
            let encoded_text = urlencoding::encode(&combined_text);
            let url = format!(
                "https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl={}&tl={}&q={}",
                detected_src, target_lang, encoded_text
            );

            if let Ok(resp) = client
                .get(&url)
                .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36")
                .header("Referer", "https://chrome.google.com/")
                .timeout(std::time::Duration::from_millis(3000))
                .send()
                .await
            {
                if resp.status().is_success() {
                    if let Ok(json_val) = resp.json::<serde_json::Value>().await {
                        // Response format: [["Translated text line 1\nLine 2", "src_lang"]]
                        if let Some(arr) = json_val.as_array() {
                            if let Some(first) = arr.get(0).and_then(|v| v.as_array()) {
                                if let Some(txt) = first.get(0).and_then(|v| v.as_str()) {
                                    let lines_vec: Vec<String> = txt.split('\n').map(|s| s.trim().to_string()).collect();
                                    translated_lines = Some(lines_vec);
                                }
                            }
                        }
                    }
                }
            }
        }

        // --- TIER 3: Google Translate Single Web Endpoint (translate.googleapis.com) ---
        if translated_lines.is_none() {
            let encoded_text = urlencoding::encode(&combined_text);
            let url = format!(
                "https://translate.googleapis.com/translate_a/single?client=gtx&sl={}&tl={}&dt=t&q={}",
                detected_src, target_lang, encoded_text
            );

            if let Ok(resp) = client
                .get(&url)
                .header(
                    "User-Agent",
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                )
                .header("Referer", "https://translate.google.com/")
                .timeout(std::time::Duration::from_millis(3500))
                .send()
                .await
            {
                if resp.status().is_success() {
                    if let Ok(json_val) = resp.json::<serde_json::Value>().await {
                        if let Some(arr) = json_val.get(0).and_then(|v| v.as_array()) {
                            let mut full_translated = String::new();
                            for seg in arr {
                                if let Some(txt) = seg.get(0).and_then(|s| s.as_str()) {
                                    full_translated.push_str(txt);
                                }
                            }

                            let lines_vec: Vec<String> = full_translated
                                .split('\n')
                                .map(|s| s.trim().to_string())
                                .collect();
                            translated_lines = Some(lines_vec);
                        }
                    }
                }
            }
        }

        // --- TIER 4: MyMemory Translation API Fallback ---
        if translated_lines.is_none() {
            let src_param = if detected_src == "auto" {
                "en"
            } else {
                detected_src
            };
            let url = format!(
                "https://api.mymemory.translated.net/get?q={}&langpair={}|{}",
                urlencoding::encode(&combined_text),
                src_param,
                target_lang
            );

            if let Ok(resp) = client
                .get(&url)
                .header("User-Agent", "AsterMusicDesktop/2.0")
                .timeout(std::time::Duration::from_millis(4000))
                .send()
                .await
            {
                if let Ok(json) = resp.json::<serde_json::Value>().await {
                    if let Some(tr) = json
                        .get("responseData")
                        .and_then(|r| r.get("translatedText"))
                        .and_then(|s| s.as_str())
                    {
                        if !tr.is_empty()
                            && !tr.starts_with("MYMEMORY WARNING")
                            && !tr.contains("INVALID SOURCE LANGUAGE")
                        {
                            let lines_vec: Vec<String> =
                                tr.split('\n').map(|s| s.trim().to_string()).collect();
                            translated_lines = Some(lines_vec);
                        }
                    }
                }
            }
        }

        // Apply translated lines to chunk
        if let Some(ref tr_vec) = translated_lines {
            for (i, line) in chunk.iter_mut().enumerate() {
                if let Some(tr) = tr_vec.get(i) {
                    if !tr.is_empty() {
                        line.translated_text = Some(tr.clone());
                    } else {
                        line.translated_text = Some(line.text.clone());
                    }
                } else {
                    line.translated_text = Some(line.text.clone());
                }
            }
        }
    }

    Ok(())
}
