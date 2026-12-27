use serde_json::{json, Value};
use slint::{ComponentHandle, Model, ModelRc, SharedString, VecModel};
use std::rc::Rc;
use std::sync::{Arc, Mutex};

slint::include_modules!();

const ENGINE_BASE: &str = "http://127.0.0.1:7180";

#[derive(Clone, Default)]
struct TrackDto {
    id: String,
    title: String,
    artist: String,
    duration: String,
}

impl TrackDto {
    fn into_slint(self) -> TrackData {
        TrackData {
            id: SharedString::from(self.id),
            title: SharedString::from(self.title),
            artist: SharedString::from(self.artist),
            duration: SharedString::from(self.duration),
            thumbnail: slint::Image::default(),
            is_playing: false,
            is_studio: false,
        }
    }
}

#[derive(Default)]
struct AppState {
    active_list: Vec<TrackDto>,
    current_index: usize,
    current_track: Option<TrackDto>,
    favorite_ids: Vec<String>,
}

fn to_model(items: Vec<TrackDto>) -> ModelRc<TrackData> {
    let data: Vec<TrackData> = items.into_iter().map(TrackDto::into_slint).collect();
    ModelRc::from(Rc::new(VecModel::from(data)))
}

fn parse_tracks(val: &Value) -> Vec<TrackDto> {
    let arr = val
        .as_array()
        .or_else(|| val.get("results").and_then(|v| v.as_array()))
        .or_else(|| val.get("tracks").and_then(|v| v.as_array()))
        .or_else(|| val.get("downloads").and_then(|v| v.as_array()))
        .or_else(|| val.get("favorites").and_then(|v| v.as_array()));
    let Some(items) = arr else {
        return Vec::new();
    };
    items
        .iter()
        .take(50)
        .filter_map(|o| {
            let title = o
                .get("title")
                .or_else(|| o.get("name"))
                .and_then(|v| v.as_str())?
                .trim();
            if title.is_empty() {
                return None;
            }
            let id = o
                .get("track_id")
                .or_else(|| o.get("videoId"))
                .or_else(|| o.get("id"))
                .and_then(|v| v.as_str())
                .unwrap_or(title);
            let artist = o
                .get("artist")
                .or_else(|| o.get("subtitle"))
                .and_then(|v| v.as_str())
                .unwrap_or("Rushtify");
            let duration = o.get("duration").and_then(|v| v.as_str()).unwrap_or("");
            Some(TrackDto {
                id: id.to_string(),
                title: title.to_string(),
                artist: artist.to_string(),
                duration: duration.to_string(),
            })
        })
        .collect()
}

fn encode_q(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) {
            out.push(b as char);
        } else if b == b' ' {
            out.push('+');
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

fn apply_track_to_ui(ui: &AppWindow, t: &TrackDto, is_fav: bool) {
    ui.set_current_title(SharedString::from(&t.title));
    ui.set_current_artist(SharedString::from(&t.artist));
    ui.set_time_total(SharedString::from(&t.duration));
    ui.set_is_favorite(is_fav);
    ui.set_is_playing(true);
}

fn spawn_fetch_lyrics(ui_handle: slint::Weak<AppWindow>, track: TrackDto) {
    tokio::spawn(async move {
        let url = format!(
            "{ENGINE_BASE}/api/lyrics?title={}&artist={}&id={}",
            encode_q(&track.title),
            encode_q(&track.artist),
            encode_q(&track.id)
        );
        let lines: Vec<String> = match reqwest::get(&url).await {
            Ok(resp) => resp
                .json::<Value>()
                .await
                .ok()
                .and_then(|v| {
                    v.get("lines").and_then(|l| l.as_array()).map(|arr| {
                        arr.iter()
                            .filter_map(|o| o.get("text").and_then(|x| x.as_str()))
                            .map(|s| s.trim().to_string())
                            .filter(|s| !s.is_empty())
                            .collect()
                    })
                })
                .unwrap_or_default(),
            Err(_) => Vec::new(),
        };
        let _ = slint::invoke_from_event_loop(move || {
            if let Some(ui) = ui_handle.upgrade() {
                let data: Vec<LyricLineData> = lines
                    .into_iter()
                    .map(|text| LyricLineData {
                        text: SharedString::from(text),
                        time_ms: 0,
                        is_active: false,
                        roman: SharedString::default(),
                        translation: SharedString::default(),
                    })
                    .collect();
                ui.set_lyrics_lines(ModelRc::from(Rc::new(VecModel::from(data))));
            }
        });
    });
}

fn spawn_record_history(track: TrackDto) {
    tokio::spawn(async move {
        let client = reqwest::Client::new();
        let _ = client
            .post(format!("{ENGINE_BASE}/api/db/history"))
            .json(&json!({
                "track_id": track.id,
                "title": track.title,
                "artist": track.artist,
                "duration": track.duration,
            }))
            .send()
            .await;
    });
}

fn spawn_load_initial(ui_handle: slint::Weak<AppWindow>, state: Arc<Mutex<AppState>>) {
    let client = reqwest::Client::new();
    tokio::spawn(async move {
        let trends = match client
            .get(format!("{ENGINE_BASE}/api/trending"))
            .send()
            .await
        {
            Ok(resp) => resp.json::<Value>().await.ok().map(|v| {
                let mut out = Vec::new();
                if let Some(secs) = v
                    .get("sections")
                    .or_else(|| v.get("feeds"))
                    .and_then(|s| s.as_array())
                {
                    for s in secs {
                        if let Some(items) = s.get("tracks").or_else(|| s.get("items")) {
                            out.extend(parse_tracks(items));
                        }
                    }
                }
                if out.is_empty() {
                    out = parse_tracks(&v);
                }
                out
            }),
            Err(_) => None,
        };

        let charts = match client
            .get(format!("{ENGINE_BASE}/api/charts?country=ID&period=today"))
            .send()
            .await
        {
            Ok(resp) => resp.json::<Value>().await.ok().map(|v| parse_tracks(&v)),
            Err(_) => None,
        };

        let favorites = match client
            .get(format!("{ENGINE_BASE}/api/db/favorites"))
            .send()
            .await
        {
            Ok(resp) => resp.json::<Value>().await.ok().map(|v| parse_tracks(&v)),
            Err(_) => None,
        };

        let downloads = match client
            .get(format!("{ENGINE_BASE}/api/downloads"))
            .send()
            .await
        {
            Ok(resp) => resp.json::<Value>().await.ok().map(|v| parse_tracks(&v)),
            Err(_) => None,
        };

        if let Ok(mut st) = state.lock() {
            if let Some(ref favs) = favorites {
                st.favorite_ids = favs.iter().map(|t| t.id.clone()).collect();
            }
            if st.active_list.is_empty() {
                if let Some(ref tr) = trends {
                    st.active_list = tr.clone();
                } else if let Some(ref ch) = charts {
                    st.active_list = ch.clone();
                }
            }
        }

        let online = trends.is_some() || charts.is_some() || favorites.is_some();
        let _ = slint::invoke_from_event_loop(move || {
            if let Some(ui) = ui_handle.upgrade() {
                ui.set_engine_status(SharedString::from(if online {
                    "Terhubung (127.0.0.1:7180)"
                } else {
                    "Offline — jalankan rushtify.exe di port 7180"
                }));
                if let Some(list) = trends {
                    ui.set_trending_tracks(to_model(list));
                }
                if let Some(list) = charts {
                    ui.set_chart_tracks(to_model(list));
                }
                if let Some(list) = favorites {
                    ui.set_favorite_count(list.len() as i32);
                    ui.set_favorite_tracks(to_model(list));
                }
                if let Some(list) = downloads {
                    ui.set_download_count(list.len() as i32);
                    ui.set_downloaded_tracks(to_model(list));
                }
            }
        });
    });
}

fn spawn_search(ui_handle: slint::Weak<AppWindow>, state: Arc<Mutex<AppState>>, query: String) {
    tokio::spawn(async move {
        let q = query.trim().to_string();
        if q.is_empty() {
            return;
        }
        let sug_url = format!("{ENGINE_BASE}/api/search-suggestions?q={}", encode_q(&q));
        let suggestions: Vec<String> = match reqwest::get(&sug_url).await {
            Ok(resp) => resp
                .json::<Value>()
                .await
                .ok()
                .and_then(|v| {
                    v.get("suggestions")
                        .or_else(|| if v.is_array() { Some(&v) } else { None })
                        .and_then(|a| a.as_array())
                        .map(|arr| {
                            arr.iter()
                                .take(6)
                                .filter_map(|x| x.as_str().map(String::from))
                                .collect()
                        })
                })
                .unwrap_or_default(),
            Err(_) => Vec::new(),
        };
        let url = format!("{ENGINE_BASE}/api/search?q={}", encode_q(&q));
        let list = match reqwest::get(&url).await {
            Ok(resp) => resp
                .json::<Value>()
                .await
                .ok()
                .map(|v| parse_tracks(&v))
                .unwrap_or_default(),
            Err(_) => Vec::new(),
        };
        if let Ok(mut st) = state.lock() {
            if !list.is_empty() {
                st.active_list = list.clone();
            }
        }
        let _ = slint::invoke_from_event_loop(move || {
            if let Some(ui) = ui_handle.upgrade() {
                ui.set_search_suggestions(ModelRc::from(Rc::new(VecModel::from(
                    suggestions
                        .into_iter()
                        .map(SharedString::from)
                        .collect::<Vec<_>>(),
                ))));
                ui.set_search_results(to_model(list));
            }
        });
    });
}

#[tokio::main]
async fn main() -> Result<(), slint::PlatformError> {
    let ui = AppWindow::new()?;
    let state = Arc::new(Mutex::new(AppState::default()));
    let ai_messages: Rc<VecModel<ChatMessageData>> = Rc::new(VecModel::default());
    ui.set_ai_messages(ModelRc::from(ai_messages.clone()));

    spawn_load_initial(ui.as_weak(), state.clone());

    // Search callback (no &country=ID bug!)
    {
        let weak = ui.as_weak();
        let st = state.clone();
        ui.on_search_query(move |q| {
            spawn_search(weak.clone(), st.clone(), q.to_string());
        });
    }

    // Mood filter callback
    {
        let weak = ui.as_weak();
        let st = state.clone();
        ui.on_filter_mood(move |mood| {
            let m = mood.to_string();
            if m == "all" {
                spawn_load_initial(weak.clone(), st.clone());
                return;
            }
            let query = match m.as_str() {
                "relax" => "lagu santai akustik indonesia",
                "focus" => "lofi instrumental fokus",
                "workout" => "lagu semangat workout pop",
                "indonesia" => "lagu pop indonesia terbaru",
                _ => m.as_str(),
            }
            .to_string();
            let weak = weak.clone();
            let st = st.clone();
            tokio::spawn(async move {
                let url = format!("{ENGINE_BASE}/api/search?q={}", encode_q(&query));
                let list = match reqwest::get(&url).await {
                    Ok(resp) => resp
                        .json::<Value>()
                        .await
                        .ok()
                        .map(|v| parse_tracks(&v))
                        .unwrap_or_default(),
                    Err(_) => Vec::new(),
                };
                if let Ok(mut s) = st.lock() {
                    if !list.is_empty() {
                        s.active_list = list.clone();
                    }
                }
                let _ = slint::invoke_from_event_loop(move || {
                    if let Some(ui) = weak.upgrade() {
                        ui.set_trending_tracks(to_model(list));
                    }
                });
            });
        });
    }

    // Play track callback (records history + fetches lyrics)
    {
        let weak = ui.as_weak();
        let st = state.clone();
        ui.on_play_track(move |track| {
            let dto = TrackDto {
                id: track.id.to_string(),
                title: track.title.to_string(),
                artist: track.artist.to_string(),
                duration: track.duration.to_string(),
            };
            let is_fav = if let Ok(mut s) = st.lock() {
                if let Some(pos) = s.active_list.iter().position(|x| x.id == dto.id) {
                    s.current_index = pos;
                }
                s.current_track = Some(dto.clone());
                s.favorite_ids.contains(&dto.id)
            } else {
                false
            };
            if let Some(ui) = weak.upgrade() {
                apply_track_to_ui(&ui, &dto, is_fav);
            }
            spawn_record_history(dto.clone());
            spawn_fetch_lyrics(weak.clone(), dto);
        });
    }

    // Next track callback
    {
        let weak = ui.as_weak();
        let st = state.clone();
        ui.on_next_track(move || {
            let next = if let Ok(mut s) = st.lock() {
                if s.active_list.is_empty() {
                    None
                } else {
                    s.current_index = (s.current_index + 1) % s.active_list.len();
                    let t = s.active_list[s.current_index].clone();
                    s.current_track = Some(t.clone());
                    let fav = s.favorite_ids.contains(&t.id);
                    Some((t, fav))
                }
            } else {
                None
            };
            if let Some((t, fav)) = next {
                if let Some(ui) = weak.upgrade() {
                    apply_track_to_ui(&ui, &t, fav);
                }
                spawn_record_history(t.clone());
                spawn_fetch_lyrics(weak.clone(), t);
            }
        });
    }

    // Prev track callback
    {
        let weak = ui.as_weak();
        let st = state.clone();
        ui.on_prev_track(move || {
            let prev = if let Ok(mut s) = st.lock() {
                if s.active_list.is_empty() {
                    None
                } else {
                    s.current_index = if s.current_index == 0 {
                        s.active_list.len() - 1
                    } else {
                        s.current_index - 1
                    };
                    let t = s.active_list[s.current_index].clone();
                    s.current_track = Some(t.clone());
                    let fav = s.favorite_ids.contains(&t.id);
                    Some((t, fav))
                }
            } else {
                None
            };
            if let Some((t, fav)) = prev {
                if let Some(ui) = weak.upgrade() {
                    apply_track_to_ui(&ui, &t, fav);
                }
                spawn_record_history(t.clone());
                spawn_fetch_lyrics(weak.clone(), t);
            }
        });
    }

    // Toggle play/pause
    {
        let weak = ui.as_weak();
        ui.on_toggle_play_pause(move || {
            if let Some(ui) = weak.upgrade() {
                ui.set_is_playing(!ui.get_is_playing());
            }
        });
    }

    // Toggle favorite
    {
        let weak = ui.as_weak();
        let st = state.clone();
        ui.on_toggle_favorite(move || {
            let action = if let Ok(mut s) = st.lock() {
                if let Some(cur) = s.current_track.clone() {
                    let adding = !s.favorite_ids.contains(&cur.id);
                    if adding {
                        s.favorite_ids.push(cur.id.clone());
                    } else {
                        s.favorite_ids.retain(|id| id != &cur.id);
                    }
                    Some((cur, adding))
                } else {
                    None
                }
            } else {
                None
            };
            if let Some((track, adding)) = action {
                if let Some(ui) = weak.upgrade() {
                    ui.set_is_favorite(adding);
                }
                let weak = weak.clone();
                let st = st.clone();
                tokio::spawn(async move {
                    let client = reqwest::Client::new();
                    if adding {
                        let _ = client
                            .post(format!("{ENGINE_BASE}/api/db/favorites"))
                            .json(&json!({
                                "track_id": track.id,
                                "title": track.title,
                                "artist": track.artist,
                                "duration": track.duration,
                            }))
                            .send()
                            .await;
                    } else {
                        let _ = client
                            .delete(format!(
                                "{ENGINE_BASE}/api/db/favorites?track_id={}",
                                encode_q(&track.id)
                            ))
                            .send()
                            .await;
                    }
                    spawn_load_initial(weak, st);
                });
            }
        });
    }

    // Download current track
    {
        let weak = ui.as_weak();
        let st = state.clone();
        ui.on_download_current(move || {
            let cur = st.lock().ok().and_then(|s| s.current_track.clone());
            if let Some(track) = cur {
                let weak = weak.clone();
                let st = st.clone();
                tokio::spawn(async move {
                    let client = reqwest::Client::new();
                    let _ = client
                        .post(format!("{ENGINE_BASE}/api/download"))
                        .json(&json!({
                            "id": track.id,
                            "title": track.title,
                            "artist": track.artist,
                        }))
                        .send()
                        .await;
                    spawn_load_initial(weak, st);
                });
            }
        });
    }

    // Clear AI chat
    {
        let msgs = ai_messages.clone();
        ui.on_clear_ai_chat(move || {
            msgs.clear();
        });
    }

    // Send AI prompt
    {
        let weak = ui.as_weak();
        let msgs = ai_messages.clone();
        ui.on_send_ai_prompt(move |prompt, model, effort| {
            let p = prompt.to_string();
            let m = model.to_string();
            let e = effort.to_string();
            if p.trim().is_empty() {
                return;
            }
            msgs.push(ChatMessageData {
                is_user: true,
                text: SharedString::from(&p),
                meta: SharedString::default(),
            });
            if let Some(ui) = weak.upgrade() {
                ui.set_ai_loading(true);
            }
            let weak = weak.clone();
            tokio::spawn(async move {
                let client = reqwest::Client::new();
                let res = client
                    .post(format!("{ENGINE_BASE}/api/ai/chat"))
                    .json(&json!({
                        "message": p,
                        "prompt": p,
                        "model": m,
                        "effort": e.to_lowercase(),
                    }))
                    .send()
                    .await;
                let (reply, meta) = match res {
                    Ok(resp) => match resp.json::<Value>().await {
                        Ok(v) => {
                            let text = v
                                .get("reply")
                                .or_else(|| v.get("error"))
                                .and_then(|x| x.as_str())
                                .unwrap_or("Tidak ada respons AI.")
                                .to_string();
                            let mu = v
                                .get("actual_model")
                                .or_else(|| v.get("model_used"))
                                .and_then(|x| x.as_str())
                                .unwrap_or(&m);
                            let pv = v
                                .get("provider_used")
                                .and_then(|x| x.as_str())
                                .unwrap_or("");
                            let info = if pv.is_empty() {
                                format!("{mu} · {e}")
                            } else {
                                format!("{mu} · {pv} · {e}")
                            };
                            (text, info)
                        }
                        Err(err) => (format!("Gagal membaca respons AI: {err}"), String::new()),
                    },
                    Err(_) => (
                        "Engine lokal 127.0.0.1:7180 belum aktif. Jalankan rushtify.exe dulu."
                            .to_string(),
                        String::new(),
                    ),
                };
                let _ = slint::invoke_from_event_loop(move || {
                    if let Some(ui) = weak.upgrade() {
                        let model_rc = ui.get_ai_messages();
                        if let Some(vec_model) = model_rc
                            .as_any()
                            .downcast_ref::<VecModel<ChatMessageData>>()
                        {
                            vec_model.push(ChatMessageData {
                                is_user: false,
                                text: SharedString::from(reply),
                                meta: SharedString::from(meta),
                            });
                        }
                        ui.set_ai_loading(false);
                    }
                });
            });
        });
    }

    // Refresh data on nav change
    {
        let weak = ui.as_weak();
        let st = state.clone();
        ui.on_nav_changed(move |nav| {
            if nav == "home" || nav == "favorites" || nav == "downloads" || nav == "charts" {
                spawn_load_initial(weak.clone(), st.clone());
            }
        });
    }

    ui.run()
}
