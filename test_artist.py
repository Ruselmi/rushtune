import urllib.request
import json

data = json.loads(urllib.request.urlopen('http://127.0.0.1:7180/api/artist?name=Slank').read().decode())
print('Artist Name:', data.get('name'))
print('Bio:', data.get('bio'))
print('Total Albums:', len(data.get('albums', [])))
for a in data.get('albums', []):
    print(f"  - Album: {a['title']} ({a['year']})")

top_tracks = data.get('top_tracks', [])
print(f'Total Top Tracks: {len(top_tracks)}')
for i, t in enumerate(top_tracks[:10]):
    print(f"  #{i+1}: {t['title']} by {t['artist']} [{t.get('duration', '')}] (id: {t['id']})")
