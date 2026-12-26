use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};
use tokio::sync::RwLock;

fn current_time_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PartyMember {
    pub id: String,
    pub name: String,
    pub role: String, // 'host', 'speaker', 'screen', 'co_dj', 'listener'
    pub device: String,
    pub joined_at: u64,
    pub last_seen: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PartyTrack {
    pub id: String,
    pub title: String,
    pub artist: String,
    #[serde(default)]
    pub thumbnail: String,
    #[serde(default)]
    pub duration: f64,
}

/// Hasil uji latensi satu perangkat. Dikirim klien setelah mengukur
/// round-trip ke server, sehingga semua perangkat bisa melihat MS satu sama lain.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LatencySample {
    pub member_id: String,
    pub name: String,
    pub device: String,
    pub rtt_ms: f64,
    pub offset_ms: f64,
    pub drift_ms: f64,
    pub at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PartyRoom {
    pub code: String,
    pub host_name: String,
    pub created_at: u64,
    pub members: Vec<PartyMember>,
    pub current_track: Option<PartyTrack>,
    pub is_playing: bool,
    pub current_time: f64,
    /// Waktu *pengambilan* posisi lagu, bukan waktu server menerima request.
    /// Host mengirim cap waktu jam-server-nya sendiri supaya delay upload tidak
    /// membuat tamu tertinggal beberapa milidetik.
    pub server_timestamp: u64,
    pub queue: Vec<PartyTrack>,
    #[serde(default)]
    pub latency: Vec<LatencySample>,
    /// Host mengunci kontrol: hanya host yang boleh mengganti lagu/antrean.
    #[serde(default)]
    pub locked: bool,
}

#[derive(Clone, Default)]
pub struct PartyManager {
    rooms: Arc<RwLock<HashMap<String, PartyRoom>>>,
}

impl PartyManager {
    pub fn new() -> Self {
        Self {
            rooms: Arc::new(RwLock::new(HashMap::new())),
        }
    }

    pub async fn create_room(&self, host_name: &str, device: &str) -> (String, String, PartyRoom) {
        let mut rooms = self.rooms.write().await;
        let now = current_time_millis();

        // Generate 4-letter uppercase room code
        let alphabet = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        let mut code = String::new();
        for _ in 0..4 {
            let idx = (now as usize + rooms.len() * 7 + code.len() * 13) % alphabet.len();
            code.push(alphabet[idx] as char);
        }
        if rooms.contains_key(&code) {
            code = format!("R{:03}", (now % 900) + 100);
        }

        let host_id = format!("host_{:x}", now % 0xFFFFFF);
        let host_member = PartyMember {
            id: host_id.clone(),
            name: if host_name.trim().is_empty() {
                "Host DJ".into()
            } else {
                host_name.trim().into()
            },
            role: "host".into(),
            device: if device.trim().is_empty() {
                "PC Desktop".into()
            } else {
                device.trim().into()
            },
            joined_at: now,
            last_seen: now,
        };

        let room = PartyRoom {
            code: code.clone(),
            host_name: host_member.name.clone(),
            created_at: now,
            members: vec![host_member],
            current_track: None,
            is_playing: false,
            current_time: 0.0,
            server_timestamp: now,
            queue: Vec::new(),
            latency: Vec::new(),
            locked: false,
        };

        rooms.insert(code.clone(), room.clone());
        (code, host_id, room)
    }

    pub async fn join_room(
        &self,
        code: &str,
        name: &str,
        role: &str,
        device: &str,
    ) -> Option<(String, PartyRoom)> {
        let code_clean = code.trim().to_uppercase();
        let mut rooms = self.rooms.write().await;
        let now = current_time_millis();

        if let Some(room) = rooms.get_mut(&code_clean) {
            let member_id = format!("m_{:x}", now % 0xFFFFFF);
            let member = PartyMember {
                id: member_id.clone(),
                name: if name.trim().is_empty() {
                    "Teman".into()
                } else {
                    name.trim().into()
                },
                role: if role.trim().is_empty() {
                    "speaker".into()
                } else {
                    role.trim().into()
                },
                device: if device.trim().is_empty() {
                    "Mobile".into()
                } else {
                    device.trim().into()
                },
                joined_at: now,
                last_seen: now,
            };
            room.members.push(member);
            room.server_timestamp = now;
            Some((member_id, room.clone()))
        } else {
            None
        }
    }

    pub async fn update_role(&self, code: &str, target_id: &str, new_role: &str) -> bool {
        let code_clean = code.trim().to_uppercase();
        let mut rooms = self.rooms.write().await;
        if let Some(room) = rooms.get_mut(&code_clean) {
            for m in &mut room.members {
                if m.id == target_id {
                    m.role = new_role.to_string();
                    m.last_seen = current_time_millis();
                    return true;
                }
            }
        }
        false
    }

    pub async fn sync_playback(
        &self,
        code: &str,
        member_id: &str,
        is_playing: bool,
        current_time: f64,
        track: Option<PartyTrack>,
        capture_ts: Option<u64>,
    ) -> Result<(), &'static str> {
        let code_clean = code.trim().to_uppercase();
        let mut rooms = self.rooms.write().await;
        let now = current_time_millis();

        if let Some(room) = rooms.get_mut(&code_clean) {
            // Bila host mengunci kontrol, hanya host yang boleh mengubah lagu
            // atau status putar. Peran lain tetap diizinkan melapor `last_seen`.
            let is_host = room
                .members
                .iter()
                .any(|m| m.id == member_id && m.role == "host");
            if room.locked && !is_host {
                for m in &mut room.members {
                    if m.id == member_id {
                        m.last_seen = now;
                    }
                }
                return Err("locked");
            }
            // Update member last_seen
            for m in &mut room.members {
                if m.id == member_id {
                    m.last_seen = now;
                }
            }
            room.is_playing = is_playing;
            room.current_time = current_time;
            // Cap waktu pengambilan dari host bila masuk akal (toleransi 5 detik
            // ke belakang untuk upload lambat, 2 detik ke depan untuk jam miring).
            room.server_timestamp = match capture_ts {
                Some(ts) if ts > 0 && ts + 5_000 >= now && ts <= now + 2_000 => ts,
                _ => now,
            };
            if let Some(t) = track {
                if !t.id.is_empty() {
                    room.current_track = Some(t);
                }
            }
            Ok(())
        } else {
            Err("not_found")
        }
    }

    /// Hanya host yang boleh mengunci/membuka kontrol musik room.
    pub async fn set_locked(&self, code: &str, member_id: &str, locked: bool) -> Result<bool, &'static str> {
        let code_clean = code.trim().to_uppercase();
        let mut rooms = self.rooms.write().await;
        let now = current_time_millis();
        if let Some(room) = rooms.get_mut(&code_clean) {
            let is_host = room
                .members
                .iter()
                .any(|m| m.id == member_id && m.role == "host");
            if !is_host {
                return Err("forbidden");
            }
            room.locked = locked;
            room.server_timestamp = now;
            Ok(room.locked)
        } else {
            Err("not_found")
        }
    }

    /// Catat hasil uji latensi perangkat. Disimpan terbatas 40 sampel terakhir.
    pub async fn record_latency(
        &self,
        code: &str,
        sample: LatencySample,
    ) -> Option<Vec<LatencySample>> {
        let code_clean = code.trim().to_uppercase();
        let mut rooms = self.rooms.write().await;
        let room = rooms.get_mut(&code_clean)?;
        for m in &mut room.members {
            if m.id == sample.member_id {
                m.last_seen = sample.at;
            }
        }
        room.latency.push(sample);
        let len = room.latency.len();
        if len > 40 {
            room.latency.drain(0..(len - 40));
        }
        Some(room.latency.clone())
    }

    pub async fn touch_member(&self, code: &str, member_id: &str) {
        let code_clean = code.trim().to_uppercase();
        let mut rooms = self.rooms.write().await;
        let now = current_time_millis();
        if let Some(room) = rooms.get_mut(&code_clean) {
            for m in &mut room.members {
                if m.id == member_id {
                    m.last_seen = now;
                }
            }
        }
    }

    pub fn server_time() -> u64 {
        current_time_millis()
    }

    pub async fn add_to_queue(&self, code: &str, member_id: &str, track: PartyTrack) -> Result<(), &'static str> {
        let code_clean = code.trim().to_uppercase();
        let mut rooms = self.rooms.write().await;
        if let Some(room) = rooms.get_mut(&code_clean) {
            let is_host = room
                .members
                .iter()
                .any(|m| m.id == member_id && m.role == "host");
            if room.locked && !is_host {
                return Err("locked");
            }
            room.queue.push(track);
            room.server_timestamp = current_time_millis();
            Ok(())
        } else {
            Err("not_found")
        }
    }

    pub async fn poll_room(&self, code: &str, member_id: &str) -> Option<PartyRoom> {
        let code_clean = code.trim().to_uppercase();
        let mut rooms = self.rooms.write().await;
        let now = current_time_millis();

        if let Some(room) = rooms.get_mut(&code_clean) {
            for m in &mut room.members {
                if m.id == member_id {
                    m.last_seen = now;
                }
            }
            Some(room.clone())
        } else {
            None
        }
    }

    pub async fn leave_room(&self, code: &str, member_id: &str) {
        let code_clean = code.trim().to_uppercase();
        let mut rooms = self.rooms.write().await;
        if let Some(room) = rooms.get_mut(&code_clean) {
            room.members.retain(|m| m.id != member_id);
            room.server_timestamp = current_time_millis();
        }
    }

    pub fn get_network_info() -> (String, String) {
        let local_ip = if let Ok(socket) = std::net::UdpSocket::bind("0.0.0.0:0") {
            if socket.connect("8.8.8.8:80").is_ok() {
                if let Ok(addr) = socket.local_addr() {
                    addr.ip().to_string()
                } else {
                    "127.0.0.1".into()
                }
            } else {
                "127.0.0.1".into()
            }
        } else {
            "127.0.0.1".into()
        };
        let lan_url = format!("http://{}:7180", local_ip);
        (local_ip, lan_url)
    }
}
