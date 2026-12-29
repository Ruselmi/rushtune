//! DLNA / UPnP cast controller.
//!
//! Menemukan perangkat MediaRenderer di jaringan lokal lewat SSDP (M-SEARCH UDP
//! multicast 239.255.255.250:1900), membaca deskripsi perangkat (XML), lalu
//! mengendalikannya lewat SOAP AVTransport (play/pause/stop/seek) dan
//! RenderingControl (volume). Demi keamanan hanya berbicara dengan alamat
//! jaringan lokal (privat / link-local / loopback).

use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::net::{IpAddr, SocketAddr};
use std::time::{Duration, Instant};
use tokio::net::UdpSocket;

const SSDP_MULTICAST: &str = "239.255.255.250:1900";
const SEARCH_TARGET: &str = "urn:schemas-upnp-org:device:MediaRenderer:1";
const AVT_SERVICE: &str = "urn:schemas-upnp-org:service:AVTransport:1";
const RC_SERVICE: &str = "urn:schemas-upnp-org:service:RenderingControl:1";
const HTTP_TIMEOUT: Duration = Duration::from_secs(6);

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DlnaDevice {
    pub udn: String,
    pub name: String,
    #[serde(default)]
    pub model: String,
    #[serde(default)]
    pub manufacturer: String,
    pub location: String,
    pub ip: String,
    #[serde(default)]
    pub av_control_url: String,
    #[serde(default)]
    pub rc_control_url: String,
}

#[derive(Debug, Default, Deserialize)]
pub struct DlnaActionRequest {
    #[serde(default)]
    pub action: String,
    #[serde(default)]
    pub av_control_url: String,
    #[serde(default)]
    pub rc_control_url: String,
    #[serde(default)]
    pub url: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub mime: String,
    #[serde(default)]
    pub seconds: f64,
    #[serde(default)]
    pub volume: u32,
}

// ---------------------------------------------------------------------------
// Helper XML sederhana: deskripsi perangkat & respons SOAP UPnP berupa XML
// datar, jadi cukup ambil isi tag pertama yang cocok (tanpa parser penuh).
// ---------------------------------------------------------------------------

fn strip_cdata(s: &str) -> &str {
    let t = s.trim();
    match t.strip_prefix("<![CDATA[").and_then(|x| x.strip_suffix("]]>")) {
        Some(inner) => inner,
        None => t,
    }
}

fn unescape_xml(s: &str) -> String {
    s.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&#39;", "'")
        .replace("&amp;", "&")
}

fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

/// Isi teks tag pertama <tag ...>...</tag> (case-insensitive; tag ber-atribut didukung).
fn tag_text(xml: &str, tag: &str) -> Option<String> {
    let lower = xml.to_ascii_lowercase();
    let open_prefix = format!("<{}", tag.to_ascii_lowercase());
    let close = format!("</{}>", tag.to_ascii_lowercase());
    let mut from = 0usize;
    while let Some(rel) = lower[from..].find(&open_prefix) {
        let start_tag = from + rel;
        let after_name = start_tag + open_prefix.len();
        let next_ch = lower[after_name..].chars().next();
        // Pastikan nama tag persis sama (bukan <friendlyNameX>).
        if matches!(next_ch, Some('>') | Some('/') | Some(' ') | Some('\t') | Some('\n') | Some('\r')) {
            let gt = lower[after_name..].find('>')? + after_name;
            if lower[after_name..gt].trim_end().ends_with('/') {
                return Some(String::new()); // <tag/>
            }
            let content_start = gt + 1;
            let content_end_rel = lower[content_start..].find(&close)?;
            let raw = &xml[content_start..content_start + content_end_rel];
            return Some(unescape_xml(strip_cdata(raw)));
        }
        from = after_name;
    }
    None
}

fn header_value(msg: &str, name: &str) -> Option<String> {
    let prefix = format!("{}:", name.to_ascii_lowercase());
    for line in msg.lines() {
        let t = line.trim();
        if t.to_ascii_lowercase().starts_with(&prefix) {
            return Some(t[prefix.len()..].trim().to_string());
        }
    }
    None
}

fn is_lan_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => v4.is_private() || v4.is_link_local() || v4.is_loopback(),
        IpAddr::V6(v6) => {
            let seg = v6.segments();
            v6.is_loopback() || (seg[0] & 0xfe00) == 0xfc00 || (seg[0] & 0xffc0) == 0xfe80
        }
    }
}

/// Hanya izinkan URL http(s) ke alamat jaringan lokal (mencegah SSRF lewat endpoint ini).
pub fn is_allowed_device_url(raw: &str) -> bool {
    let url = match reqwest::Url::parse(raw) {
        Ok(u) => u,
        Err(_) => return false,
    };
    if !matches!(url.scheme(), "http" | "https") {
        return false;
    }
    match url.host_str() {
        Some(host) => {
            let bare = host.trim_matches(['[', ']']);
            match bare.parse::<IpAddr>() {
                Ok(ip) => is_lan_ip(ip),
                Err(_) => {
                    bare.eq_ignore_ascii_case("localhost")
                        || bare.to_ascii_lowercase().ends_with(".local")
                }
            }
        }
        None => false,
    }
}

/// Gabungkan controlURL relatif terhadap LOCATION deskripsi perangkat.
pub fn resolve_control_url(location: &str, control_url: &str) -> String {
    let cu = control_url.trim();
    if cu.is_empty() {
        return String::new();
    }
    match reqwest::Url::parse(location).and_then(|base| base.join(cu)) {
        Ok(u) => u.to_string(),
        Err(_) => cu.to_string(),
    }
}

/// Ekstrak perangkat + URL kontrol AVTransport/RenderingControl dari XML deskripsi UPnP.
pub fn parse_device_description(xml: &str, location: &str, ip: &str) -> Option<DlnaDevice> {
    let name = tag_text(xml, "friendlyName")
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Perangkat DLNA".to_string());
    let model = tag_text(xml, "modelName").unwrap_or_default();
    let manufacturer = tag_text(xml, "manufacturer").unwrap_or_default();
    let udn = tag_text(xml, "UDN")
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| location.to_string());
    let mut av_control_url = String::new();
    let mut rc_control_url = String::new();
    let re = Regex::new(r"(?is)<service\b[^>]*>(.*?)</service>").ok()?;
    for cap in re.captures_iter(xml) {
        let svc = &cap[1];
        let stype = tag_text(svc, "serviceType").unwrap_or_default();
        let ctrl = tag_text(svc, "controlURL").unwrap_or_default();
        if ctrl.is_empty() {
            continue;
        }
        let abs = resolve_control_url(location, &ctrl);
        if stype.contains(":service:AVTransport:") && av_control_url.is_empty() {
            av_control_url = abs;
        } else if stype.contains(":service:RenderingControl:") && rc_control_url.is_empty() {
            rc_control_url = abs;
        }
    }
    Some(DlnaDevice {
        udn,
        name,
        model,
        manufacturer,
        location: location.to_string(),
        ip: ip.to_string(),
        av_control_url,
        rc_control_url,
    })
}

fn msearch_message(st: &str, mx_secs: u8) -> String {
    format!(
        "M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: {}\r\nST: {}\r\nUSER-AGENT: Windows/10.0 UPnP/1.1 RushTune/0.4\r\n\r\n",
        mx_secs.max(1),
        st
    )
}

/// Cari MediaRenderer di LAN lewat SSDP lalu ambil deskripsinya.
pub async fn discover(client: &reqwest::Client, timeout_ms: u64) -> Result<Vec<DlnaDevice>, String> {
    let wait = Duration::from_millis(timeout_ms.clamp(800, 8000));
    let bind_addr: SocketAddr = "0.0.0.0:0".parse().map_err(|e| format!("{e}"))?;
    let target: SocketAddr = SSDP_MULTICAST.parse().map_err(|e| format!("{e}"))?;
    let socket = UdpSocket::bind(bind_addr)
        .await
        .map_err(|e| format!("Gagal membuka soket SSDP: {e}"))?;
    let _ = socket.set_multicast_ttl_v4(4);
    let _ = socket.set_multicast_loop_v4(true);
    let msg = msearch_message(SEARCH_TARGET, 2);
    for _ in 0..2 {
        socket
            .send_to(msg.as_bytes(), target)
            .await
            .map_err(|e| format!("Gagal mengirim M-SEARCH: {e}"))?;
        tokio::time::sleep(Duration::from_millis(150)).await;
    }

    let deadline = Instant::now() + wait;
    let mut found: Vec<(String, String)> = Vec::new(); // (location, ip)
    let mut seen: HashSet<String> = HashSet::new();
    let mut buf = [0u8; 8192];
    loop {
        let remaining = deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            break;
        }
        let step = remaining.min(Duration::from_millis(500));
        match tokio::time::timeout(step, socket.recv_from(&mut buf)).await {
            Ok(Ok((n, src))) => {
                let text = String::from_utf8_lossy(&buf[..n]);
                if !text.starts_with("HTTP/1.") {
                    continue; // abaikan paket yang bukan respons SSDP
                }
                let loc = header_value(&text, "location").unwrap_or_default();
                if loc.is_empty() || !is_allowed_device_url(&loc) {
                    continue;
                }
                if seen.insert(loc.to_ascii_lowercase()) {
                    found.push((loc, src.ip().to_string()));
                }
            }
            Ok(Err(_)) => break,
            Err(_) => { /* belum ada paket di jendela ini; lanjut sampai deadline */ }
        }
    }

    // Ambil deskripsi perangkat secara paralel (dibatasi wajar).
    let mut tasks = Vec::new();
    for (loc, ip) in found.into_iter().take(24) {
        let c = client.clone();
        tasks.push(tokio::spawn(async move {
            fetch_device_description(&c, &loc, &ip).await
        }));
    }
    let mut devices = Vec::new();
    for t in tasks {
        if let Ok(Some(dev)) = t.await {
            devices.push(dev);
        }
    }
    // Utamakan perangkat yang punya AVTransport (bisa dikendalikan).
    devices.sort_by_key(|d| if d.av_control_url.is_empty() { 1 } else { 0 });
    Ok(devices)
}

async fn fetch_device_description(
    client: &reqwest::Client,
    location: &str,
    ip: &str,
) -> Option<DlnaDevice> {
    if !is_allowed_device_url(location) {
        return None;
    }
    let resp = client.get(location).timeout(HTTP_TIMEOUT).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let text = resp.text().await.ok()?;
    parse_device_description(&text, location, ip)
}

// ---------------------------------------------------------------------------
// SOAP AVTransport / RenderingControl
// ---------------------------------------------------------------------------

fn soap_envelope(service: &str, action: &str, args: &str) -> String {
    format!(
        "<?xml version=\"1.0\" encoding=\"utf-8\"?><s:Envelope xmlns:s=\"http://schemas.xmlsoap.org/soap/envelope/\" s:encodingStyle=\"http://schemas.xmlsoap.org/soap/encoding/\"><s:Body><u:{action} xmlns:u=\"{service}\">{args}</u:{action}></s:Body></s:Envelope>"
    )
}

pub async fn soap_call(
    client: &reqwest::Client,
    control_url: &str,
    service: &str,
    action: &str,
    args: &str,
) -> Result<String, String> {
    if !is_allowed_device_url(control_url) {
        return Err("URL kontrol DLNA tidak diizinkan (hanya perangkat di jaringan lokal)".into());
    }
    let body = soap_envelope(service, action, args);
    let resp = client
        .post(control_url)
        .timeout(HTTP_TIMEOUT)
        .header("Content-Type", "text/xml; charset=\"utf-8\"")
        .header("SOAPACTION", format!("\"{}#{}\"", service, action))
        .header("User-Agent", "Windows/10.0 UPnP/1.1 RushTune/0.4")
        .body(body)
        .send()
        .await
        .map_err(|e| format!("Gagal menghubungi perangkat DLNA: {e}"))?;
    let status = resp.status();
    let text = resp.text().await.unwrap_or_default();
    if !status.is_success() {
        let detail = tag_text(&text, "errorDescription")
            .filter(|s| !s.is_empty())
            .or_else(|| tag_text(&text, "errorCode").map(|c| format!("kode UPnP {c}")))
            .unwrap_or_else(|| format!("HTTP {}", status.as_u16()));
        return Err(format!("{action} gagal: {detail}"));
    }
    Ok(text)
}

fn didl_metadata(url: &str, title: &str, mime: &str) -> String {
    let mime = if mime.trim().is_empty() { "audio/mpeg" } else { mime.trim() };
    let title = if title.trim().is_empty() { "RushTune" } else { title.trim() };
    format!(
        "<DIDL-Lite xmlns=\"urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/\" xmlns:dc=\"http://purl.org/dc/elements/1.1/\" xmlns:upnp=\"urn:schemas-upnp-org:metadata-1-0/upnp/\"><item id=\"0\" parentID=\"-1\" restricted=\"1\"><dc:title>{}</dc:title><upnp:class>object.item.audioItem.musicTrack</upnp:class><res protocolInfo=\"http-get:*:{}:*\">{}</res></item></DIDL-Lite>",
        xml_escape(title),
        xml_escape(mime),
        xml_escape(url)
    )
}

fn hms(seconds: f64) -> String {
    let total = if seconds.is_finite() && seconds > 0.0 {
        seconds.round() as u64
    } else {
        0
    };
    format!("{:02}:{:02}:{:02}", total / 3600, (total % 3600) / 60, total % 60)
}

pub async fn play(
    client: &reqwest::Client,
    av_url: &str,
    url: &str,
    title: &str,
    mime: &str,
) -> Result<(), String> {
    if url.trim().is_empty() {
        return Err("URL media kosong".into());
    }
    let meta = didl_metadata(url, title, mime);
    let args = format!(
        "<InstanceID>0</InstanceID><CurrentURI>{}</CurrentURI><CurrentURIMetaData>{}</CurrentURIMetaData>",
        xml_escape(url),
        xml_escape(&meta)
    );
    soap_call(client, av_url, AVT_SERVICE, "SetAVTransportURI", &args).await?;
    // Sebagian renderer butuh jeda singkat sebelum Play setelah URI diganti.
    tokio::time::sleep(Duration::from_millis(350)).await;
    soap_call(client, av_url, AVT_SERVICE, "Play", "<InstanceID>0</InstanceID><Speed>1</Speed>").await?;
    Ok(())
}

/// Jalankan satu aksi DLNA dan kembalikan JSON hasil untuk UI.
pub async fn run_action(
    client: &reqwest::Client,
    req: &DlnaActionRequest,
) -> Result<serde_json::Value, String> {
    let av = req.av_control_url.trim();
    let rc = req.rc_control_url.trim();
    let no_av = || "Perangkat tidak punya layanan AVTransport".to_string();
    match req.action.as_str() {
        "play" => {
            if av.is_empty() {
                return Err(no_av());
            }
            play(client, av, &req.url, &req.title, &req.mime).await?;
            Ok(serde_json::json!({ "ok": true, "state": "PLAYING" }))
        }
        "pause" => {
            if av.is_empty() {
                return Err(no_av());
            }
            soap_call(client, av, AVT_SERVICE, "Pause", "<InstanceID>0</InstanceID>").await?;
            Ok(serde_json::json!({ "ok": true, "state": "PAUSED_PLAYBACK" }))
        }
        "resume" => {
            // Lanjutkan tanpa mengganti URI (Play biasa pada sebagian renderer memuat ulang).
            if av.is_empty() {
                return Err(no_av());
            }
            soap_call(
                client,
                av,
                AVT_SERVICE,
                "Play",
                "<InstanceID>0</InstanceID><Speed>1</Speed>",
            )
            .await?;
            Ok(serde_json::json!({ "ok": true, "state": "PLAYING" }))
        }
        "stop" => {
            if av.is_empty() {
                return Err(no_av());
            }
            soap_call(client, av, AVT_SERVICE, "Stop", "<InstanceID>0</InstanceID>").await?;
            Ok(serde_json::json!({ "ok": true, "state": "STOPPED" }))
        }
        "seek" => {
            if av.is_empty() {
                return Err(no_av());
            }
            let args = format!(
                "<InstanceID>0</InstanceID><Unit>REL_TIME</Unit><Target>{}</Target>",
                hms(req.seconds)
            );
            soap_call(client, av, AVT_SERVICE, "Seek", &args).await?;
            Ok(serde_json::json!({ "ok": true }))
        }
        "volume" => {
            if rc.is_empty() {
                return Err("Perangkat tidak punya layanan RenderingControl (volume)".into());
            }
            let vol = req.volume.min(100);
            let args = format!(
                "<InstanceID>0</InstanceID><Channel>Master</Channel><DesiredVolume>{vol}</DesiredVolume>"
            );
            soap_call(client, rc, RC_SERVICE, "SetVolume", &args).await?;
            Ok(serde_json::json!({ "ok": true, "volume": vol }))
        }
        "status" => {
            let mut state = String::new();
            let mut time = String::new();
            let mut duration = String::new();
            let mut volume: Option<u32> = None;
            if !av.is_empty() {
                if let Ok(xml) = soap_call(client, av, AVT_SERVICE, "GetTransportInfo", "<InstanceID>0</InstanceID>").await {
                    state = tag_text(&xml, "CurrentTransportState").unwrap_or_default();
                }
                if let Ok(xml) = soap_call(client, av, AVT_SERVICE, "GetPositionInfo", "<InstanceID>0</InstanceID>").await {
                    time = tag_text(&xml, "RelTime").unwrap_or_default();
                    duration = tag_text(&xml, "TrackDuration").unwrap_or_default();
                }
            }
            if !rc.is_empty() {
                if let Ok(xml) = soap_call(
                    client,
                    rc,
                    RC_SERVICE,
                    "GetVolume",
                    "<InstanceID>0</InstanceID><Channel>Master</Channel>",
                )
                .await
                {
                    volume = tag_text(&xml, "CurrentVolume").and_then(|v| v.parse::<u32>().ok());
                }
            }
            Ok(serde_json::json!({
                "ok": true,
                "state": state,
                "time": time,
                "duration": duration,
                "volume": volume
            }))
        }
        other => Err(format!("Aksi DLNA tidak dikenal: {other}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE_DESC: &str = r#"<?xml version="1.0"?>
<root xmlns="urn:schemas-upnp-org:device-1-0">
  <device>
    <deviceType>urn:schemas-upnp-org:device:MediaRenderer:1</deviceType>
    <friendlyName>TV Ruang Tamu &amp; Speaker</friendlyName>
    <manufacturer>Acme</manufacturer>
    <modelName>SmartTV 4K</modelName>
    <UDN>uuid:1234-abcd</UDN>
    <serviceList>
      <service>
        <serviceType>urn:schemas-upnp-org:service:RenderingControl:1</serviceType>
        <serviceId>urn:upnp-org:serviceId:RenderingControl</serviceId>
        <controlURL>/upnp/control/RenderingControl1</controlURL>
      </service>
      <service>
        <serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType>
        <serviceId>urn:upnp-org:serviceId:AVTransport</serviceId>
        <controlURL>upnp/control/AVTransport1</controlURL>
      </service>
    </serviceList>
  </device>
</root>"#;

    #[test]
    fn parses_device_description_and_resolves_control_urls() {
        let dev = parse_device_description(SAMPLE_DESC, "http://192.168.1.20:8008/desc.xml", "192.168.1.20").unwrap();
        assert_eq!(dev.name, "TV Ruang Tamu & Speaker");
        assert_eq!(dev.model, "SmartTV 4K");
        assert_eq!(dev.manufacturer, "Acme");
        assert_eq!(dev.udn, "uuid:1234-abcd");
        assert_eq!(dev.av_control_url, "http://192.168.1.20:8008/upnp/control/AVTransport1");
        assert_eq!(dev.rc_control_url, "http://192.168.1.20:8008/upnp/control/RenderingControl1");
    }

    #[test]
    fn allows_only_lan_device_urls() {
        assert!(is_allowed_device_url("http://192.168.1.20:8008/desc.xml"));
        assert!(is_allowed_device_url("http://10.0.0.5/control"));
        assert!(is_allowed_device_url("http://172.16.3.4:5000/x"));
        assert!(is_allowed_device_url("http://127.0.0.1:8008/x"));
        assert!(is_allowed_device_url("http://127.0.0.1:8008/x".replace("127.0.0.1", "169.254.1.2").as_str()));
        assert!(is_allowed_device_url("http://speaker.local:1400/x"));
        assert!(!is_allowed_device_url("http://8.8.8.8/x"));
        assert!(!is_allowed_device_url("http://192.168.1.20.evil.com/x"));
        assert!(!is_allowed_device_url("https://example.com/x"));
        assert!(!is_allowed_device_url("file:///etc/passwd"));
        assert!(!is_allowed_device_url("ftp://192.168.1.2/x"));
    }

    #[test]
    fn tag_text_handles_attributes_cdata_and_entities() {
        assert_eq!(tag_text("<x><friendlyName>Halo</friendlyName></x>", "friendlyName").as_deref(), Some("Halo"));
        assert_eq!(tag_text("<FriendlyName>Halo</FRIENDLYNAME>", "friendlyName").as_deref(), Some("Halo"));
        assert_eq!(tag_text("<dc:title><![CDATA[A <b> & C]]></dc:title>", "dc:title").as_deref(), Some("A <b> & C"));
        assert_eq!(tag_text("<a>1</a><b>x</b>", "b").as_deref(), Some("x"));
        assert_eq!(tag_text("<b/>", "b").as_deref(), Some(""));
        assert_eq!(tag_text("<b attr=\"1\">v</b>", "b").as_deref(), Some("v"));
        assert_eq!(tag_text("<c>t</c>", "b"), None);
    }

    #[test]
    fn soap_and_didl_escape_xml() {
        let didl = didl_metadata("http://192.168.1.9:7180/api/proxy-audio?id=1&title=a", "Rock & Roll <Live>", "");
        assert!(didl.contains("Rock &amp; Roll &lt;Live&gt;"));
        assert!(didl.contains("http-get:*:audio/mpeg:*"));
        assert!(didl.contains("id=1&amp;title=a"));
        let env = soap_envelope(AVT_SERVICE, "Play", "<InstanceID>0</InstanceID>");
        assert!(env.contains("<u:Play xmlns:u=\"urn:schemas-upnp-org:service:AVTransport:1\">"));
        assert!(env.contains("</u:Play></s:Body></s:Envelope>"));
    }

    #[test]
    fn hms_formats_relative_time() {
        assert_eq!(hms(0.0), "00:00:00");
        assert_eq!(hms(75.4), "00:01:15");
        assert_eq!(hms(3725.0), "01:02:05");
        assert_eq!(hms(f64::NAN), "00:00:00");
        assert_eq!(hms(-3.0), "00:00:00");
    }

    #[test]
    fn header_value_is_case_insensitive() {
        let resp = "HTTP/1.1 200 OK\r\nCACHE-CONTROL: max-age=1800\r\nLocation: http://192.168.1.5:8008/d.xml\r\nST: upnp:rootdevice\r\n\r\n";
        assert_eq!(header_value(resp, "location").as_deref(), Some("http://192.168.1.5:8008/d.xml"));
        assert_eq!(header_value(resp, "ST").as_deref(), Some("upnp:rootdevice"));
        assert_eq!(header_value(resp, "missing"), None);
    }

    #[tokio::test]
    async fn action_rejects_non_lan_control_url() {
        let client = reqwest::Client::new();
        let req = DlnaActionRequest {
            action: "pause".into(),
            av_control_url: "http://8.8.8.8:1234/control".into(),
            ..Default::default()
        };
        let err = run_action(&client, &req).await.unwrap_err();
        assert!(err.contains("tidak diizinkan"), "err: {err}");
    }

    #[tokio::test]
    async fn unknown_action_is_reported() {
        let client = reqwest::Client::new();
        let req = DlnaActionRequest { action: "dance".into(), ..Default::default() };
        let err = run_action(&client, &req).await.unwrap_err();
        assert!(err.contains("tidak dikenal"), "err: {err}");
    }

    #[tokio::test]
    async fn volume_requires_rendering_control() {
        let client = reqwest::Client::new();
        let req = DlnaActionRequest { action: "volume".into(), volume: 30, ..Default::default() };
        let err = run_action(&client, &req).await.unwrap_err();
        assert!(err.contains("RenderingControl"), "err: {err}");
    }
}
