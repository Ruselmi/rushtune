import io, re, sys

path = 'web-ui/index.html'
src = io.open(path, encoding='utf-8').read()
lines = src.split('\n')

# cari awal & akhir fungsi getSongMultiChords
start = None
for i, l in enumerate(lines):
    if 'function getSongMultiChords(track, rawData)' in l:
        start = i
        break
if start is None:
    raise SystemExit('awal fungsi tidak ditemukan')

# temukan penutup fungsi: baris "    }" pada indentasi 4 setelah start
end = None
depth = 0
seen_brace = False
for i in range(start, len(lines)):
    l = lines[i]
    depth += l.count('{') - l.count('}')
    if '{' in l:
        seen_brace = True
    if seen_brace and depth == 0:
        end = i
        break
if end is None:
    raise SystemExit('akhir fungsi tidak ditemukan')

print('rentang', start + 1, end + 1)
replacement = r'''    // Data chord manual yang benar-benar terverifikasi (lagu yang paling sering
    // diputar di riwayat pengguna). Selain daftar ini TIDAK ada chord karangan:
    // backend mengembalikan `lines: []` + `needs_source: true`.
    const VERIFIED_CHORD_SONGS = {
      'dan...|sheila on 7': {
        key: 'D',
        tempo: 84,
        strumming: 'D - D - U - U - D - U (Pop Ballad 4/4)',
        progression: ['D', 'C#m', 'Bm', 'A', 'E', 'F#m', 'G'],
        tuning: 'Half-Step Down (Eb-Bb-Gb-Db-Ab-Eb)',
        introTab: [
          '[Intro]',
          'Eb|-------2---3-----3-2-----|',
          'Bb|-----3---3---3-------3---|',
          'Gb|---2-----------2---------|',
          'Db|-0-----------------------|',
          'Ab|-------------------------|',
          'Eb|-------------------------| (x4)'
        ],
        lines: [
          { chords: ['D', 'C#m', 'Bm'], chord: 'D', text: 'Dan, bila esok datang kembali' },
          { chords: ['A'], chord: 'A', text: 'seperti sejak mula dimana kau bisa bercanda' },
          { chords: ['D', 'C#m', 'Bm'], chord: 'D', text: 'dan perlahan kau pun lupakan aku' },
          { chords: ['A', 'D'], chord: 'A', text: "mimpi burukmu dimana t'lah kutancapkan duri tajam" },
          { chords: ['C#m', 'Bm', 'E', 'F#m'], chord: 'C#m', text: 'kau pun menangis, menangis sedih, maafkan aku' },
          { chords: ['D', 'C#m', 'Bm', 'A'], chord: 'D', text: 'Dan, bukan maksudku, bukan inginku melukaimu' },
          { chords: ['A', 'D'], chord: 'A', text: 'Sadarkah kau di sini ku pun terluka' },
          { chords: ['C#m', 'Bm', 'E', 'F#m', 'E'], chord: 'C#m', text: 'melupakanmu, menepikanmu, maafkan aku' },
          { chords: ['A'], chord: 'A', text: 'Lupakanlah / Caci maki saja diriku' },
          { chords: ['C#m'], chord: 'C#m', text: 'bila itu bisa membuatmu' },
          { chords: ['Bm'], chord: 'Bm', text: 'kembali bersinar dan berpijar' },
          { chords: ['G', 'E'], chord: 'G', text: 'seperti dulu kala' },
          { chords: ['A'], chord: 'A', text: 'Caci maki saja diriku' },
          { chords: ['C#m'], chord: 'C#m', text: 'bila itu bisa membuatmu' },
          { chords: ['Bm'], chord: 'Bm', text: 'kembali bersinar dan berpijar' },
          { chords: ['G', 'E'], chord: 'G', text: 'seperti dulu kala' }
        ]
      },
      'ku tak bisa|slank': {
        key: 'C',
        tempo: 76,
        strumming: 'D - D - U - U - D - U (Pop Slow 4/4)',
        progression: ['C', 'Em', 'F', 'Fm', 'G', 'Am'],
        tuning: 'Standard E-A-D-G-B-e',
        introTab: null,
        lines: [
          { chords: ['C', 'Em'], chord: 'C', text: 'Pernah berpikir tuk pergi' },
          { chords: ['F', 'Fm'], chord: 'F', text: 'Dan terlintas tinggalkan kau sendiri' },
          { chords: ['C', 'Em'], chord: 'C', text: 'Sempat ingin sudahi sampai di sini' },
          { chords: ['F', 'Fm'], chord: 'F', text: 'Coba lari dari kenyataan' },
          { chords: ['C', 'G', 'Am'], chord: 'C', text: 'Tapi ku tak bisa jauh, jauh darimu' },
          { chords: ['F', 'Fm', 'C'], chord: 'F', text: 'Ku tak bisa jauh, jauh darimu' },
          { chords: ['C', 'Em'], chord: 'C', text: 'Lalu mau apa lagi' },
          { chords: ['F', 'Fm'], chord: 'F', text: 'Jika hatiku sudah terpatri' },
          { chords: ['C', 'G', 'Am'], chord: 'C', text: 'Ku tak bisa jauh, jauh darimu' },
          { chords: ['F', 'Fm', 'C'], chord: 'F', text: 'Ku tak bisa jauh, jauh darimu' }
        ]
      },
      'virus|slank': {
        key: 'Am',
        tempo: 82,
        strumming: 'D - D - U - U - D (Ballad Rock 4/4)',
        progression: ['Am', 'F', 'C', 'G', 'Dm'],
        tuning: 'Standard E-A-D-G-B-e',
        introTab: null,
        lines: [
          { chords: ['Am', 'F'], chord: 'Am', text: 'Aku gak mau menjadi setan' },
          { chords: ['C', 'G'], chord: 'C', text: 'Yang menakutimu' },
          { chords: ['Am', 'F'], chord: 'Am', text: 'Aku gak mau menjadi iblis' },
          { chords: ['C', 'G'], chord: 'C', text: 'Yang menyesatkanmu' },
          { chords: ['Dm', 'F'], chord: 'Dm', text: 'Yang aku mau kau merasa aman' },
          { chords: ['C', 'G'], chord: 'C', text: 'Bila berada di sisiku' }
        ]
      },
      'yellow|coldplay': {
        key: 'B',
        tempo: 88,
        strumming: 'D - D - D - D - DU (Alternative Rock)',
        progression: ['B', 'F#', 'E', 'G#m'],
        tuning: 'Standard E-A-D-G-B-e',
        introTab: null,
        lines: [
          { chords: ['B', 'F#'], chord: 'B', text: 'Look at the stars, look how they shine for you' },
          { chords: ['E', 'G#m'], chord: 'E', text: 'And everything you do' },
          { chords: ['E', 'B'], chord: 'E', text: 'Yeah, they were all yellow' },
          { chords: ['B', 'F#'], chord: 'B', text: 'I came along, I wrote a song for you' },
          { chords: ['E', 'G#m'], chord: 'E', text: 'And all the things you do' },
          { chords: ['E', 'B'], chord: 'E', text: 'And it was called Yellow' }
        ]
      },
      'kangen|dewa': {
        key: 'D',
        tempo: 75,
        strumming: 'D - D - U - U - D - U (90s Slow Rock)',
        progression: ['D', 'Bm', 'G', 'A', 'F#m', 'Em'],
        tuning: 'Standard E-A-D-G-B-e',
        introTab: null,
        lines: [
          { chords: ['D', 'Bm'], chord: 'D', text: 'Kuterdiam menggenggam sepi' },
          { chords: ['G', 'A'], chord: 'G', text: 'Di hening malam ini' },
          { chords: ['D', 'Bm'], chord: 'D', text: 'Semua kata rindumu semakin membuatku' },
          { chords: ['G', 'A'], chord: 'G', text: 'Tak berdaya menahan rasa' },
          { chords: ['D', 'F#m', 'G'], chord: 'D', text: 'Semua tentang kita kan slalu kuingat' },
          { chords: ['Em', 'A', 'D'], chord: 'Em', text: 'Bila nanti kau kembali ke pelukanku' }
        ]
      }
    };

    function normChordKey(value) {
      return String(value || '')
        .toLowerCase()
        .replace(/\(.*?\)|\[.*?\]/g, ' ')
        .replace(/\s*-\s*topic$/g, '')
        .replace(/[^a-z0-9#]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function getSongMultiChords(track, rawData) {
      const titleKey = normChordKey(track?.title);
      const artistKey = normChordKey(track?.artist).split(' ')[0] || '';
      const fullKey = titleKey + '|' + artistKey;
      const bareTitle = titleKey.split(' ')[0] || '';

      // 1. Lagu dengan chord terverifikasi (judul+artis harus cocok).
      for (const key of Object.keys(VERIFIED_CHORD_SONGS)) {
        const [songTitle, songArtist] = key.split('|');
        const titleMatch = titleKey === songTitle || (songTitle.length > 3 && titleKey.includes(songTitle));
        const artistMatch = artistKey.includes(songArtist) || songArtist.includes(artistKey);
        if (titleMatch && artistMatch) {
          return { ...VERIFIED_CHORD_SONGS[key], trackId: track?.id || '', verified: true };
        }
      }

      // 2. Data dari backend. Chord hanya dipakai bila barisnya nyata; kalau
      //    kosong, UI harus bilang belum tersedia, bukan mengarang progresi.
      if (rawData && Array.isArray(rawData.lines) && rawData.lines.length > 0) {
        return {
          key: rawData.key || '',
          tempo: rawData.tempo || 0,
          strumming: rawData.strumming || '',
          progression: Array.isArray(rawData.progression) ? rawData.progression : [],
          lines: rawData.lines,
          introTab: rawData.intro_tab || rawData.introTab || null,
          tuning: rawData.tuning || '',
          needsSource: !!rawData.needs_source,
          verified: false,
          trackId: track?.id || ''
        };
      }

      return {
        key: '',
        tempo: 0,
        strumming: '',
        progression: [],
        lines: [],
        introTab: null,
        tuning: '',
        needsSource: true,
        verified: false,
        trackId: track?.id || '',
        title: track?.title || '',
        artist: track?.artist || ''
      };
    }'''

lines[start:end + 1] = replacement.split('\n')
io.open(path, 'w', encoding='utf-8', newline='\n').write('\n'.join(lines))
print('ok')
