use rusqlite::{params, Connection, OptionalExtension, Result};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

fn current_timestamp() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64
}

// ID unik: milidetik + penghitung atomik, sehingga dua playlist yang dibuat
// pada detik yang sama tidak saling menimpa primary key.
/// Validasi ID playlist dari klien: hanya format aman agar tidak bisa
/// menimpa/menyisipkan ID sembarang ke database.
fn sanitize_client_playlist_id(raw: &str) -> Option<String> {
    let s = raw.trim();
    if s.len() < 4 || s.len() > 80 || !s.starts_with("pl_") {
        return None;
    }
    if !s.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return None;
    }
    Some(s.to_string())
}

fn next_playlist_id() -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    format!("pl_{}_{}", nanos, COUNTER.fetch_add(1, Ordering::Relaxed))
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct FavoriteTrack {
    pub track_id: String,
    pub title: String,
    pub artist: String,
    pub duration: String,
    pub thumbnail: String,
    pub added_at: i64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct HistoryTrack {
    pub id: i64,
    pub track_id: String,
    pub title: String,
    pub artist: String,
    pub duration: String,
    pub thumbnail: String,
    pub played_at: i64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Playlist {
    pub id: String,
    pub name: String,
    pub description: String,
    pub cover_url: String,
    pub track_count: i64,
    pub created_at: i64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct PlaylistTrack {
    pub playlist_id: String,
    pub track_id: String,
    pub title: String,
    pub artist: String,
    pub duration: String,
    pub thumbnail: String,
    pub added_at: i64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct AppStats {
    pub total_favorites: i64,
    pub total_playlists: i64,
    pub total_history: i64,
}

#[derive(Clone)]
pub struct DatabaseManager {
    conn: Arc<Mutex<Connection>>,
    db_path: std::path::PathBuf,
}

impl DatabaseManager {
    /// Lokasi file database (dipakai modul keamanan untuk penanda kunci aplikasi).
    pub fn path(&self) -> &Path {
        &self.db_path
    }

    pub fn new<P: AsRef<Path>>(db_path: P) -> Result<Self> {
        let db_path_buf = db_path.as_ref().to_path_buf();
        let conn = Connection::open(&db_path_buf)?;

        // Initialize schema
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;

            CREATE TABLE IF NOT EXISTS favorites (
                track_id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                artist TEXT NOT NULL,
                duration TEXT DEFAULT '',
                thumbnail TEXT DEFAULT '',
                added_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                track_id TEXT NOT NULL,
                title TEXT NOT NULL,
                artist TEXT NOT NULL,
                duration TEXT DEFAULT '',
                thumbnail TEXT DEFAULT '',
                played_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS playlists (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                description TEXT DEFAULT '',
                cover_url TEXT DEFAULT '',
                created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS playlist_tracks (
                playlist_id TEXT NOT NULL,
                track_id TEXT NOT NULL,
                title TEXT NOT NULL,
                artist TEXT NOT NULL,
                duration TEXT DEFAULT '',
                thumbnail TEXT DEFAULT '',
                added_at INTEGER NOT NULL,
                PRIMARY KEY (playlist_id, track_id),
                FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            ",
        )?;

        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
            db_path: db_path_buf,
        })
    }

    // --- FAVORITES ---
    pub fn get_favorites(&self) -> Result<Vec<FavoriteTrack>> {
        let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        let mut stmt = conn.prepare("SELECT track_id, title, artist, duration, thumbnail, added_at FROM favorites WHERE track_id != '' ORDER BY added_at DESC")?;
        let rows = stmt.query_map([], |row| {
            Ok(FavoriteTrack {
                track_id: row.get(0)?,
                title: row.get(1)?,
                artist: row.get(2)?,
                duration: row.get(3)?,
                thumbnail: row.get(4)?,
                added_at: row.get(5)?,
            })
        })?;

        let mut list = Vec::new();
        for r in rows {
            list.push(r?);
        }
        Ok(list)
    }

    pub fn add_favorite(&self, mut track: FavoriteTrack) -> Result<()> {
        if track.track_id.trim().is_empty() {
            return Ok(());
        }
        if track.added_at == 0 {
            track.added_at = current_timestamp();
        }
        let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        conn.execute(
            "INSERT OR REPLACE INTO favorites (track_id, title, artist, duration, thumbnail, added_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![track.track_id, track.title, track.artist, track.duration, track.thumbnail, track.added_at],
        )?;
        Ok(())
    }

    pub fn remove_favorite(&self, track_id: &str) -> Result<bool> {
        let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        let count = conn.execute(
            "DELETE FROM favorites WHERE track_id = ?1",
            params![track_id],
        )?;
        Ok(count > 0)
    }

    pub fn is_favorite(&self, track_id: &str) -> Result<bool> {
        let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        let mut stmt = conn.prepare("SELECT COUNT(1) FROM favorites WHERE track_id = ?1")?;
        let count: i64 = stmt.query_row(params![track_id], |row| row.get(0))?;
        Ok(count > 0)
    }

    // --- HISTORY ---
    pub fn get_history(&self, limit: i64) -> Result<Vec<HistoryTrack>> {
        let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        let mut stmt = conn.prepare("SELECT id, track_id, title, artist, duration, thumbnail, played_at FROM history ORDER BY id DESC LIMIT ?1")?;
        let rows = stmt.query_map(params![limit], |row| {
            Ok(HistoryTrack {
                id: row.get(0)?,
                track_id: row.get(1)?,
                title: row.get(2)?,
                artist: row.get(3)?,
                duration: row.get(4)?,
                thumbnail: row.get(5)?,
                played_at: row.get(6)?,
            })
        })?;

        let mut list = Vec::new();
        for r in rows {
            list.push(r?);
        }
        Ok(list)
    }

    pub fn add_history(
        &self,
        track_id: &str,
        title: &str,
        artist: &str,
        duration: &str,
        thumbnail: &str,
    ) -> Result<()> {
        if track_id.trim().is_empty() {
            return Ok(());
        }
        let now = current_timestamp();
        let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        conn.execute(
            "INSERT INTO history (track_id, title, artist, duration, thumbnail, played_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![track_id, title, artist, duration, thumbnail, now],
        )?;
        Ok(())
    }

    pub fn clear_history(&self) -> Result<()> {
        let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        conn.execute("DELETE FROM history", [])?;
        Ok(())
    }

    // --- PLAYLISTS ---
    pub fn get_playlists(&self) -> Result<Vec<Playlist>> {
        let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        let mut stmt = conn.prepare("
            SELECT p.id, p.name, p.description, p.cover_url, p.created_at,
                   (SELECT COUNT(1) FROM playlist_tracks pt WHERE pt.playlist_id = p.id) as track_count
            FROM playlists p
            ORDER BY p.created_at DESC
        ")?;

        let rows = stmt.query_map([], |row| {
            Ok(Playlist {
                id: row.get(0)?,
                name: row.get(1)?,
                description: row.get(2)?,
                cover_url: row.get(3)?,
                created_at: row.get(4)?,
                track_count: row.get(5)?,
            })
        })?;

        let mut list = Vec::new();
        for r in rows {
            list.push(r?);
        }
        Ok(list)
    }

    pub fn create_playlist(
        &self,
        name: &str,
        description: &str,
        cover_url: &str,
    ) -> Result<Playlist> {
        self.create_playlist_with_id(None, name, description, cover_url)
    }

    /// Buat playlist baru. Bila klien (Web UI) mengirim `id` yang aman
    /// (diawali "pl_", hanya huruf/angka/_/-, maks 80 karakter), ID itu dipakai
    /// apa adanya supaya ID di localStorage sama dengan ID di SQLite — tanpa
    /// ini lagu yang ditambahkan ke playlist baru tersimpan di ID berbeda dan
    /// "hilang" setelah sinkronisasi berikutnya. Bila ID sudah ada, baris yang
    /// ada dikembalikan (idempoten).
    pub fn create_playlist_with_id(
        &self,
        requested_id: Option<&str>,
        name: &str,
        description: &str,
        cover_url: &str,
    ) -> Result<Playlist> {
        let cover = if cover_url.is_empty() {
            "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&auto=format&fit=crop".to_string()
        } else {
            cover_url.to_string()
        };

        let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());

        if let Some(id) = requested_id.and_then(sanitize_client_playlist_id) {
            let existing = conn
                .query_row(
                    "SELECT p.id, p.name, p.description, p.cover_url, p.created_at,
                            (SELECT COUNT(1) FROM playlist_tracks pt WHERE pt.playlist_id = p.id)
                     FROM playlists p WHERE p.id = ?1",
                    params![id],
                    |row| {
                        Ok(Playlist {
                            id: row.get(0)?,
                            name: row.get(1)?,
                            description: row.get(2)?,
                            cover_url: row.get(3)?,
                            created_at: row.get(4)?,
                            track_count: row.get(5)?,
                        })
                    },
                )
                .optional()?;
            if let Some(pl) = existing {
                return Ok(pl);
            }
            let now = current_timestamp();
            conn.execute(
                "INSERT INTO playlists (id, name, description, cover_url, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![id, name, description, cover, now],
            )?;
            return Ok(Playlist {
                id,
                name: name.to_string(),
                description: description.to_string(),
                cover_url: cover,
                track_count: 0,
                created_at: now,
            });
        }

        let id = next_playlist_id();
        let now = current_timestamp();
        conn.execute(
            "INSERT INTO playlists (id, name, description, cover_url, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![id, name, description, cover, now],
        )?;

        Ok(Playlist {
            id,
            name: name.to_string(),
            description: description.to_string(),
            cover_url: cover,
            track_count: 0,
            created_at: now,
        })
    }

    pub fn delete_playlist(&self, id: &str) -> Result<()> {
        let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        conn.execute(
            "DELETE FROM playlist_tracks WHERE playlist_id = ?1",
            params![id],
        )?;
        conn.execute("DELETE FROM playlists WHERE id = ?1", params![id])?;
        Ok(())
    }

    pub fn get_playlist_tracks(&self, playlist_id: &str) -> Result<Vec<PlaylistTrack>> {
        let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        let mut stmt = conn.prepare(
            "
            SELECT playlist_id, track_id, title, artist, duration, thumbnail, added_at
            FROM playlist_tracks
            WHERE playlist_id = ?1
            ORDER BY added_at ASC
        ",
        )?;

        let rows = stmt.query_map(params![playlist_id], |row| {
            Ok(PlaylistTrack {
                playlist_id: row.get(0)?,
                track_id: row.get(1)?,
                title: row.get(2)?,
                artist: row.get(3)?,
                duration: row.get(4)?,
                thumbnail: row.get(5)?,
                added_at: row.get(6)?,
            })
        })?;

        let mut list = Vec::new();
        for r in rows {
            list.push(r?);
        }
        Ok(list)
    }

    pub fn add_playlist_track(&self, mut track: PlaylistTrack) -> Result<()> {
        if track.playlist_id.trim().is_empty() || track.track_id.trim().is_empty() {
            return Ok(());
        }
        if track.added_at == 0 {
            track.added_at = current_timestamp();
        }
        let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        conn.execute(
            "INSERT OR REPLACE INTO playlist_tracks (playlist_id, track_id, title, artist, duration, thumbnail, added_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                track.playlist_id,
                track.track_id,
                track.title,
                track.artist,
                track.duration,
                track.thumbnail,
                track.added_at
            ],
        )?;
        Ok(())
    }

    /// Kosongkan daftar lagu satu playlist (dipakai sebelum menulis ulang
    /// hasil impor akun agar lagu yang sudah dihapus dari akun ikut hilang).
    pub fn clear_playlist_tracks(&self, playlist_id: &str) -> Result<()> {
        let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        conn.execute(
            "DELETE FROM playlist_tracks WHERE playlist_id = ?1",
            params![playlist_id],
        )?;
        Ok(())
    }

    /// Buat atau perbarui playlist hasil impor akun (mis. YouTube Music). ID
    /// tetap sehingga sinkronisasi berikutnya memperbarui, bukan menggandakan.
    pub fn upsert_external_playlist(
        &self,
        id: &str,
        name: &str,
        description: &str,
        cover_url: &str,
    ) -> Result<()> {
        let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        conn.execute(
            "INSERT INTO playlists (id, name, description, cover_url, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                description = excluded.description,
                cover_url = excluded.cover_url",
            params![id, name, description, cover_url, current_timestamp()],
        )?;
        Ok(())
    }
    pub fn remove_playlist_track(&self, playlist_id: &str, track_id: &str) -> Result<()> {
        let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        conn.execute(
            "DELETE FROM playlist_tracks WHERE playlist_id = ?1 AND track_id = ?2",
            params![playlist_id, track_id],
        )?;
        Ok(())
    }

    // --- STATS ---
    pub fn get_stats(&self) -> Result<AppStats> {
        let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        let favs: i64 = conn.query_row("SELECT COUNT(1) FROM favorites", [], |r| r.get(0))?;
        let pls: i64 = conn.query_row("SELECT COUNT(1) FROM playlists", [], |r| r.get(0))?;
        let hist: i64 = conn.query_row("SELECT COUNT(1) FROM history", [], |r| r.get(0))?;

        Ok(AppStats {
            total_favorites: favs,
            total_playlists: pls,
            total_history: hist,
        })
    }

    // --- SETTINGS ---
    pub fn get_setting(&self, key: &str) -> Result<Option<String>> {
        let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        let mut stmt = conn.prepare("SELECT value FROM settings WHERE key = ?1")?;
        let mut rows = stmt.query(params![key])?;
        if let Some(row) = rows.next()? {
            let val: String = row.get(0)?;
            Ok(Some(val))
        } else {
            Ok(None)
        }
    }

    pub fn set_setting(&self, key: &str, value: &str) -> Result<()> {
        let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        conn.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES (?1, ?2)",
            params![key, value],
        )?;
        Ok(())
    }

    pub fn delete_setting(&self, key: &str) -> Result<()> {
        let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        conn.execute("DELETE FROM settings WHERE key = ?1", params![key])?;
        Ok(())
    }

    /// Semua setting yang key-nya diawali `prefix`, mis. "track_speed:".
    pub fn get_all_settings_with_prefix(&self, prefix: &str) -> Result<Vec<(String, String)>> {
        let conn = self.conn.lock().unwrap_or_else(|e| e.into_inner());
        let mut stmt = conn.prepare("SELECT key, value FROM settings WHERE key LIKE ?1")?;
        let rows = stmt.query_map(params![format!("{}%", prefix)], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }
}
