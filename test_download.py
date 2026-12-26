import urllib.request
import urllib.parse
import json

search_url = 'http://127.0.0.1:7180/api/search?q=Slank+Ku+Tak+Bisa&filter=songs'
req = urllib.request.urlopen(search_url)
data = json.loads(req.read().decode())
tracks = data.get('tracks', [])
if not tracks:
    print("No tracks found!")
    exit(1)

t = tracks[0]
print(f"Testing Track: {t['title']} by {t['artist']} (ID: {t['id']})")

dl_url = f"http://127.0.0.1:7180/api/download?id={t['id']}&title={urllib.parse.quote(t['title'])}&artist={urllib.parse.quote(t['artist'])}"
print("Calling download endpoint:", dl_url)
dl_req = urllib.request.urlopen(dl_url)
dl_res = json.loads(dl_req.read().decode())
print("Download Result:")
print(json.dumps(dl_res, indent=2))
