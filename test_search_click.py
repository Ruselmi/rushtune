import urllib.request
import urllib.parse
import json
import time

res = urllib.request.urlopen('http://127.0.0.1:7180/api/search?q=Nadin+Amizah&filter=songs')
data = json.loads(res.read().decode())
tracks = data.get('tracks', [])
print(f"Total search tracks: {len(tracks)}")

for i in [0, 1, 2]:
    t = tracks[i]
    print(f"\n--- Testing Track {i+1}: {t['title']} by {t['artist']} (id: {t['id']}) ---")
    t0 = time.time()
    url = f"http://127.0.0.1:7180/api/proxy-audio?id={t['id']}&title={urllib.parse.quote(t['title'])}&artist={urllib.parse.quote(t['artist'])}"
    req = urllib.request.Request(url, headers={'Range': 'bytes=0-2048'})
    try:
        resp = urllib.request.urlopen(req, timeout=30)
        chunk = resp.read(2048)
        print(f"Track {i+1} OK! Status: {resp.status}, Bytes read: {len(chunk)}, Time taken: {round(time.time() - t0, 2)}s")
    except Exception as e:
        print(f"Track {i+1} FAILED: {e}, Time taken: {round(time.time() - t0, 2)}s")
