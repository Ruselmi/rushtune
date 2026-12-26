import urllib.request, json

# 1. Fetch visitorData
u1 = "https://music.youtube.com/youtubei/v1/music/get_search_suggestions"
p1 = {
    "context": {"client": {"clientName": "WEB_REMIX", "clientVersion": "1.20240101.01.00", "hl": "en", "gl": "US"}},
    "input": "a"
}
req1 = urllib.request.Request(u1, data=json.dumps(p1).encode('utf-8'), headers={"Content-Type": "application/json"})
with urllib.request.urlopen(req1) as r1:
    d1 = json.loads(r1.read().decode('utf-8'))
    vd = d1.get("responseContext", {}).get("visitorData", "")
    print("Obtained visitorData:", vd[:40])

# 2. Player request with X-Goog-Visitor-Id
u2 = "https://www.youtube.com/youtubei/v1/player"
p2 = {
    "context": {
        "client": {
            "clientName": "VISIONOS",
            "clientVersion": "1.02",
            "deviceMake": "Apple",
            "deviceModel": "RealityDevice17,1",
            "osName": "visionOS",
            "osVersion": "26.5.23O471",
            "hl": "en",
            "timeZone": "UTC",
            "utcOffsetMinutes": 0
        }
    },
    "videoId": "3UdVruU2qGc",
    "playbackContext": {"contentPlaybackContext": {"html5Preference": "HTML5_PREF_WANTS"}},
    "contentCheckOk": True,
    "racyCheckOk": True
}
req2 = urllib.request.Request(
    u2,
    data=json.dumps(p2).encode('utf-8'),
    headers={
        "Content-Type": "application/json",
        "X-YouTube-Client-Name": "101",
        "X-YouTube-Client-Version": "1.02",
        "X-Goog-Visitor-Id": vd,
        "Origin": "https://www.youtube.com",
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15"
    }
)
with urllib.request.urlopen(req2) as r2:
    d2 = json.loads(r2.read().decode('utf-8'))
    status = d2.get("playabilityStatus", {}).get("status")
    formats = d2.get("streamingData", {}).get("adaptiveFormats", [])
    audio_urls = [f.get("url") for f in formats if f.get("mimeType", "").startswith("audio/") and f.get("url")]
    print(f"Status: {status}, Formats: {len(formats)}, Audio URLs: {len(audio_urls)}")
    if audio_urls:
        print("Success! Audio URL:", audio_urls[0][:70])
