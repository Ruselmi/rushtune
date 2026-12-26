import urllib.request, json

def test_public_stream(video_id):
    endpoints = [
        f"https://pipedapi.kavin.rocks/streams/{video_id}",
        f"https://api.piped.privacydev.net/streams/{video_id}",
        f"https://invidious.nerdvpn.de/api/v1/videos/{video_id}",
        f"https://yt.artemislena.eu/api/v1/videos/{video_id}"
    ]
    for ep in endpoints:
        try:
            req = urllib.request.Request(ep, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=5) as resp:
                if resp.status == 200:
                    data = json.loads(resp.read().decode('utf-8'))
                    print(f"Success from {ep}!")
                    audio_streams = data.get("audioStreams", []) or [f for f in data.get("adaptiveFormats", []) if "audio" in f.get("type", "")]
                    print("Found audio streams:", len(audio_streams))
                    if audio_streams:
                        url = audio_streams[0].get("url")
                        print("Stream url:", url[:60] if url else "none")
                        return
        except Exception as e:
            print(f"Failed {ep}: {e}")

test_public_stream("3UdVruU2qGc")
