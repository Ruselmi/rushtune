/**
 * Rushtify Local Offline Translator (Apertium-inspired phrase + morphology rules)
 * Zero network, zero API key, 0ms latency fallback when all online APIs hit 429/offline.
 * Exposes: window.RushtifyLocalTranslate = { supportedPairs, translateLine, translateBatch }
 */
(function (global) {
  'use strict';

  const SUPPORTED_PAIRS = [
    'en|id', 'id|en', 'id|ms', 'ms|id',
    'es|id', 'es|en', 'ja|id', 'ko|id'
  ];

  // Multi-word phrases (checked longest-first before word-by-word lookup)
  const EN_ID_PHRASES = [
    ["i don't want to", "aku tidak ingin"],
    ["don't leave me alone", "jangan tinggalkan aku sendiri"],
    ["don't leave me", "jangan tinggalkan aku"],
    ["i love you so much", "aku sangat mencintaimu"],
    ["i love you", "aku mencintaimu"],
    ["i miss you", "aku merindukanmu"],
    ["i need you", "aku membutuhkanmu"],
    ["i want you", "aku menginginkanmu"],
    ["i'm sorry", "maafkan aku"],
    ["i am sorry", "maafkan aku"],
    ["thank you", "terima kasih"],
    ["hold my hand", "genggam tanganku"],
    ["break my heart", "mematahkan hatiku"],
    ["broken heart", "patah hati"],
    ["in my heart", "di dalam hatiku"],
    ["in my mind", "di pikiranku"],
    ["in my dreams", "dalam mimpiku"],
    ["in the dark", "dalam kegelapan"],
    ["in the night", "di malam hari"],
    ["all night long", "sepanjang malam"],
    ["let me go", "biarkan aku pergi"],
    ["never let you go", "tak pernah melepaskanmu"],
    ["don't let go", "jangan lepaskan"],
    ["come back to me", "kembalilah padaku"],
    ["come back", "kembali"],
    ["stay with me", "tinggallah bersamaku"],
    ["walk away", "pergi menjauh"],
    ["run away", "lari menjauh"],
    ["fall in love", "jatuh cinta"],
    ["falling in love", "jatuh cinta"],
    ["every single day", "setiap hari"],
    ["every day", "setiap hari"],
    ["every night", "setiap malam"],
    ["for the rest of my life", "seumur hidupku"],
    ["by my side", "di sisiku"],
    ["by your side", "di sisimu"],
    ["right now", "sekarang juga"],
    ["right here", "di sini"],
    ["so far away", "begitu jauh"],
    ["far away", "jauh di sana"],
    ["good night", "selamat malam"],
    ["good morning", "selamat pagi"],
    ["close your eyes", "pejamkan matamu"],
    ["open your eyes", "buka matamu"],
    ["look at me", "lihatlah aku"],
    ["talk to me", "bicaralah padaku"],
    ["listen to me", "dengarkan aku"],
    ["without you", "tanpamu"],
    ["with you", "bersamamu"],
    ["because of you", "karenamu"],
    ["thinking of you", "memikirkanmu"],
    ["missing you", "merindukanmu"],
    ["waiting for you", "menunggumu"],
    ["set me free", "bebaskan aku"],
    ["save me", "selamatkan aku"],
    ["too late", "terlambat"],
    ["no more", "tidak lagi"],
    ["once again", "sekali lagi"],
    ["forever and ever", "selamanya"],
    ["take my hand", "raih tanganku"],
    ["tell me why", "katakan padaku mengapa"],
    ["tell me", "katakan padaku"],
    ["don't cry", "jangan menangis"],
    ["don't worry", "jangan khawatir"],
    ["don't know", "tidak tahu"],
    ["used to", "dulu pernah"],
    ["want to", "ingin"],
    ["going to", "akan"],
    ["have to", "harus"],
    ["need to", "perlu"],
    ["try to", "mencoba"],
    ["how to", "bagaimana cara"],
    ["a little", "sedikit"],
    ["so much", "begitu banyak"],
    ["too much", "terlalu banyak"],
    ["my love", "cintaku"],
    ["my heart", "hatiku"],
    ["my soul", "jiwaku"],
    ["my life", "hidupku"],
    ["my mind", "pikiranku"],
    ["my eyes", "mataku"],
    ["your heart", "hatimu"],
    ["your eyes", "matamu"],
    ["your smile", "senyummu"],
    ["your voice", "suaramu"],
    ["your love", "cintamu"],
    ["the world", "dunia"],
    ["the sky", "langit"],
    ["the rain", "hujan"],
    ["the sun", "matahari"],
    ["the moon", "bulan"],
    ["the stars", "bintang-bintang"]
  ];

  const EN_ID_CONTRACTIONS = {
    "i'm": "aku",
    "i've": "aku sudah",
    "i'll": "aku akan",
    "i'd": "aku akan",
    "you're": "kamu",
    "you've": "kamu sudah",
    "you'll": "kamu akan",
    "you'd": "kamu akan",
    "we're": "kita",
    "we've": "kita sudah",
    "we'll": "kita akan",
    "they're": "mereka",
    "it's": "itu",
    "that's": "itu",
    "there's": "ada",
    "here's": "ini",
    "don't": "jangan",
    "doesn't": "tidak",
    "didn't": "tidak",
    "can't": "tidak bisa",
    "cannot": "tidak bisa",
    "couldn't": "tidak bisa",
    "won't": "tidak akan",
    "wouldn't": "tidak akan",
    "shouldn't": "seharusnya tidak",
    "isn't": "bukan",
    "aren't": "bukan",
    "wasn't": "tidak",
    "weren't": "tidak",
    "ain't": "tidak",
    "gonna": "akan",
    "wanna": "ingin",
    "gotta": "harus",
    "kinda": "agak",
    "cause": "karena",
    "'cause": "karena"
  };

  const EN_ID_WORDS = {
    // Pronouns & determiners
    i: "aku", me: "aku", my: "ku", mine: "milikku", myself: "diriku",
    you: "kamu", your: "mu", yours: "milikmu", yourself: "dirimu",
    we: "kita", us: "kami", our: "kita", they: "mereka", them: "mereka", their: "mereka",
    he: "dia", him: "dia", his: "nya", she: "dia", her: "dia", hers: "miliknya",
    it: "itu", its: "nya", this: "ini", that: "itu", these: "ini", those: "itu",
    all: "semua", every: "setiap", some: "beberapa", any: "apapun", no: "tidak", none: "tidak ada",
    nothing: "tidak ada", everything: "segalanya", someone: "seseorang", nobody: "tidak seorang pun",
    something: "sesuatu", anything: "apa saja", anywhere: "di mana saja", somewhere: "suatu tempat",
    // Common prepositions & conjunctions
    and: "dan", or: "atau", but: "tetapi", so: "jadi", if: "jika", when: "ketika",
    while: "sementara", because: "karena", though: "meskipun", although: "walaupun",
    until: "sampai", since: "sejak", before: "sebelum", after: "setelah",
    in: "di", on: "di", at: "di", to: "ke", from: "dari", with: "dengan", without: "tanpa",
    for: "untuk", of: "dari", by: "oleh", about: "tentang", into: "ke dalam", out: "keluar",
    up: "naik", down: "turun", over: "di atas", under: "di bawah", through: "melalui",
    between: "di antara", around: "sekitar", back: "kembali", away: "jauh", off: "mati",
    here: "di sini", there: "di sana", where: "di mana", why: "mengapa", how: "bagaimana",
    what: "apa", who: "siapa", which: "yang mana",
    // Be/Aux/Modals
    am: "", is: "adalah", are: "adalah", was: "dulu", were: "dulu", be: "menjadi", been: "telah",
    have: "punya", has: "punya", had: "punya", do: "lakukan", does: "lakukan", did: "lakukan",
    will: "akan", would: "akan", can: "bisa", could: "bisa", shall: "akan", should: "seharusnya",
    must: "harus", may: "mungkin", might: "mungkin",
    // Time
    now: "sekarang", then: "lalu", today: "hari ini", tonight: "malam ini",
    tomorrow: "besok", yesterday: "kemarin", morning: "pagi", afternoon: "siang",
    evening: "sore", night: "malam", day: "hari", week: "minggu", month: "bulan", year: "tahun",
    time: "waktu", moment: "momen", forever: "selamanya", always: "selalu", never: "tidak pernah",
    sometimes: "kadang-kadang", again: "lagi", still: "masih", already: "sudah", yet: "belum",
    soon: "segera", late: "terlambat", early: "awal", long: "lama",
    // Emotions & lyric core
    love: "cinta", loved: "mencintai", loving: "mencintai", lover: "kekasih",
    heart: "hati", soul: "jiwa", mind: "pikiran", dream: "mimpi", dreams: "mimpi-mimpi",
    miss: "rindu", missed: "merindukan", missing: "merindukan",
    feel: "rasa", feels: "terasa", feeling: "perasaan", feelings: "perasaan", felt: "merasakan",
    cry: "menangis", cries: "menangis", crying: "menangis", cried: "menangis", tear: "air mata", tears: "air mata",
    smile: "senyum", smiling: "tersenyum", laugh: "tertawa", happy: "bahagia", sad: "sedih",
    alone: "sendiri", lonely: "kesepian", empty: "kosong", broken: "hancur", hurt: "sakit", hurts: "menyakitkan",
    pain: "luka", fear: "takut", afraid: "takut", hope: "harapan", wish: "berharap",
    true: "nyata", truth: "kebenaran", lie: "kebohongan", lies: "kebohongan", lied: "berbohong",
    faith: "iman", trust: "percaya", believe: "percaya", sorry: "maaf", forgive: "maafkan",
    peace: "damai", free: "bebas", strong: "kuat", weak: "lemah", brave: "berani",
    good: "baik", better: "lebih baik", best: "terbaik", bad: "buruk", worse: "lebih buruk",
    sweet: "manis", cold: "dingin", warm: "hangat", hot: "panas", soft: "lembut", hard: "keras",
    deep: "dalam", high: "tinggi", low: "rendah", close: "dekat", far: "jauh", near: "dekat",
    fast: "cepat", slow: "pelan", quiet: "hening", loud: "keras", still_adj: "tenang",
    beautiful: "indah", pretty: "cantik", bright: "terang", dark: "gelap", light: "cahaya",
    // Actions & verbs
    go: "pergi", goes: "pergi", going: "pergi", gone: "pergi", went: "pergi",
    come: "datang", comes: "datang", coming: "datang", came: "datang",
    stay: "tinggal", stays: "tinggal", staying: "tinggal", stayed: "tinggal",
    leave: "tinggalkan", leaves: "meninggalkan", leaving: "meninggalkan", left: "meninggalkan",
    run: "lari", running: "berlari", walk: "berjalan", walking: "berjalan",
    fall: "jatuh", falling: "jatuh", fell: "jatuh", fly: "terbang", flying: "terbang",
    hold: "genggam", holding: "menggenggam", held: "menggenggam",
    touch: "sentuh", kiss: "cium", hug: "peluk", embrace: "peluk",
    keep: "simpan", lose: "kehilangan", lost: "hilang", find: "temukan", found: "ditemukan",
    give: "berikan", take: "ambil", make: "buat", made: "membuat", break: "pecah", broke: "patah",
    know: "tahu", knew: "tahu", known: "dikenal", think: "pikir", thought: "pikiran",
    remember: "ingat", forget: "lupa", forgot: "lupa", learn: "belajar",
    see: "lihat", saw: "melihat", seen: "terlihat", look: "lihat", watch: "amati",
    hear: "dengar", heard: "terdengar", listen: "dengarkan",
    say: "katakan", said: "berkata", tell: "beri tahu", told: "berkata", speak: "bicara", talk: "bicara",
    sing: "bernyanyi", song: "lagu", music: "musik", dance: "menari", play: "main",
    sleep: "tidur", wake: "bangun", breathe: "bernapas", breath: "napas",
    live: "hidup", living: "hidup", life: "hidup", die: "mati", dead: "mati",
    wait: "tunggu", waiting: "menunggu", need: "butuh", want: "ingin", like: "suka",
    try: "coba", tried: "mencoba", stop: "berhenti", start: "mulai", begin: "mulai",
    end: "akhir", fight: "berjuang", win: "menang", save: "selamatkan", help: "bantu",
    call: "panggil", follow: "ikuti", hide: "bersembunyi", show: "tunjukkan", open: "buka",
    shine: "bersinar", burn: "terbakar", fade: "memudar", drown: "tenggelam", rise: "bangkit",
    heal: "sembuh", pray: "berdoa", promise: "janji", change: "berubah", turn: "berbalik",
    let: "biarkan", put: "taruh", bring: "bawa", send: "kirim", move: "bergerak", stand: "berdiri",
    // Nouns & nature
    world: "dunia", earth: "bumi", sky: "langit", cloud: "awan", clouds: "awan",
    sun: "matahari", moon: "bulan", star: "bintang", stars: "bintang-bintang",
    rain: "hujan", wind: "angin", storm: "badai", fire: "api", water: "air", sea: "laut",
    ocean: "samudra", river: "sungai", wave: "ombak", waves: "ombak",
    home: "rumah", house: "rumah", room: "ruangan", door: "pintu", window: "jendela",
    road: "jalan", way: "jalan", street: "jalanan", city: "kota", place: "tempat",
    hand: "tangan", hands: "tangan", eye: "mata", eyes: "mata", face: "wajah",
    lips: "bibir", voice: "suara", name: "nama", word: "kata", words: "kata-kata",
    story: "cerita", shadow: "bayangan", angel: "malaikat", flower: "bunga",
    friend: "teman", friends: "teman-teman", baby: "sayang", darling: "sayang",
    girl: "gadis", boy: "pria", man: "pria", woman: "wanita", people: "orang-orang",
    god: "tuhan", heaven: "surga", hell: "neraka", memory: "kenangan", memories: "kenangan",
    reason: "alasan", chance: "kesempatan", secret: "rahasia", side: "sisi",
    one: "satu", two: "dua", first: "pertama", last: "terakhir", only: "hanya",
    just: "hanya", very: "sangat", really: "sungguh", more: "lebih", less: "kurang",
    too: "juga", also: "juga", even: "bahkan", well: "baik", yes: "ya", okay: "oke",
    hello: "halo", hi: "hai", hey: "hei", bye: "selamat tinggal", goodbye: "selamat tinggal",
    oh: "oh", yeah: "ya", please: "tolong", right: "benar", wrong: "salah",
    same: "sama", different: "berbeda", new: "baru", old: "lama", young: "muda",
    real: "nyata", whole: "utuh", enough: "cukup", ready: "siap", safe: "aman",
    wild: "liar", crazy: "gila", sweet_n: "manis", mine_v: "milikku",
    head: "kepala", body: "tubuh", blood: "darah", skin: "kulit", wings: "sayap",
    sound: "suara", silence: "sunyi", summer: "musim panas", winter: "musim dingin",
    spring: "musim semi", fall_n: "musim gugur", gold: "emas", silver: "perak",
    white: "putih", black: "hitam", red: "merah", blue: "biru", green: "hijau"
  };

  // Auto-build ID -> EN dictionary from EN -> ID + extra Indonesian lyric words
  const ID_EN_WORDS = {
    aku: "I", ku: "I", kamu: "you", kau: "you", mu: "your", kita: "we", kami: "we",
    dia: "he/she", mereka: "they", ini: "this", itu: "that", dan: "and", atau: "or",
    tapi: "but", tetapi: "but", jika: "if", kalau: "if", bila: "when", ketika: "when",
    saat: "when", karena: "because", untuk: "for", dengan: "with", tanpa: "without",
    dari: "from", di: "in", ke: "to", pada: "at", dalam: "inside", luar: "outside",
    yang: "that", tidak: "not", tak: "not", bukan: "not", jangan: "don't", belum: "not yet",
    sudah: "already", telah: "have", akan: "will", bisa: "can", dapat: "can",
    harus: "must", ingin: "want", mau: "want", suka: "like", cinta: "love", sayang: "dear",
    rindu: "miss", hati: "heart", jiwa: "soul", mimpi: "dream", rasa: "feel", perasaan: "feeling",
    tangis: "cry", menangis: "cry", senyum: "smile", bahagia: "happy", sedih: "sad",
    sendiri: "alone", sepi: "lonely", sakit: "hurt", luka: "pain", takut: "afraid",
    harap: "hope", harapan: "hope", maaf: "sorry", maafkan: "forgive", percaya: "believe",
    jauh: "far", dekat: "near", sini: "here", sana: "there", mana: "where",
    waktu: "time", malam: "night", pagi: "morning", siang: "noon", sore: "evening",
    hari: "day", esok: "tomorrow", kemarin: "yesterday", selalu: "always", selamanya: "forever",
    pernah: "ever", lagi: "again", masih: "still", hanya: "only", semua: "all",
    pergi: "go", datang: "come", kembali: "return", tinggal: "stay", tinggalkan: "leave",
    lari: "run", jalan: "walk/road", jatuh: "fall", terbang: "fly", genggam: "hold",
    peluk: "hug", cium: "kiss", lupa: "forget", ingat: "remember", tahu: "know",
    lihat: "see", dengar: "hear", katakan: "say", bicara: "speak", nyanyi: "sing",
    lagu: "song", tidur: "sleep", bangun: "wake", hidup: "life", mati: "die",
    tunggu: "wait", butuh: "need", beri: "give", ambil: "take", buat: "make",
    dunia: "world", langit: "sky", hujan: "rain", angin: "wind", matahari: "sun",
    bulan: "moon", bintang: "star", laut: "sea", api: "fire", air: "water",
    rumah: "home", tangan: "hand", mata: "eye", wajah: "face", suara: "voice",
    nama: "name", kata: "word", cerita: "story", kenangan: "memory", rahasia: "secret",
    benar: "right", salah: "wrong", indah: "beautiful", gelap: "dark", terang: "bright",
    cahaya: "light", tenang: "calm", damai: "peace", kuat: "strong", lemah: "weak",
    gila: "crazy", nyata: "real", sama: "same", beda: "different", baru: "new", lama: "old",
    halo: "hello", selamat: "happy/safe", terima: "receive", kasih: "love/give"
  };

  const ID_MS_WORDS = {
    tidak: "tidak", gak: "tak", nggak: "tak", kamu: "awak", aku: "saya",
    bisa: "boleh", ingin: "mahu", sangat: "sangat", rumah: "rumah",
    teman: "kawan", uang: "wang", kantor: "pejabat", jalan: "jalan",
    senang: "gembira", sedih: "sedih", cinta: "cinta", lagu: "lagu",
    malam: "malam", pagi: "pagi", butuh: "perlu", bicara: "bercakap",
    lihat: "tengok", cepat: "laju", gratis: "percuma", ponsel: "telefon",
    kabar: "khabar", mobil: "kereta", sepeda: "basikal", rumahsakit: "hospital"
  };

  const MS_ID_WORDS = {
    awak: "kamu", boleh: "bisa", mahu: "ingin", kawan: "teman", wang: "uang",
    pejabat: "kantor", gembira: "senang", bercakap: "bicara", tengok: "lihat",
    laju: "cepat", percuma: "gratis", telefon: "ponsel", khabar: "kabar",
    kereta: "mobil", basikal: "sepeda", hospital: "rumah sakit"
  };

  const ES_ID_WORDS = {
    hola: "halo", amor: "cinta", corazon: "hati", corazón: "hati", te: "kamu",
    amo: "mencintai", quiero: "ingin", necesito: "butuh", extra: "rindu",
    noche: "malam", dia: "hari", día: "hari", sol: "matahari", luna: "bulan",
    estrella: "bintang", cielo: "langit", mar: "laut", lluvia: "hujan",
    vida: "hidup", alma: "jiwa", sueno: "mimpi", sueño: "mimpi", ojos: "mata",
    mano: "tangan", manos: "tangan", voz: "suara", cancion: "lagu", canción: "lagu",
    siempre: "selalu", nunca: "tidak pernah", contigo: "bersamamu", sin: "tanpa",
    pero: "tetapi", porque: "karena", cuando: "ketika", donde: "di mana",
    todo: "semua", nada: "tidak ada", solo: "sendiri", triste: "sedih",
    feliz: "bahagia", llorar: "menangis", bailar: "menari", cantar: "bernyanyi",
    gracias: "terima kasih", adios: "selamat tinggal", adiós: "selamat tinggal",
    perdon: "maaf", perdón: "maaf", no: "tidak", si: "ya", sí: "ya", mi: "ku", tu: "mu"
  };

  const JA_KO_PHRASES = [
    ["あいしてる", "aku mencintaimu"], ["愛してる", "aku mencintaimu"], ["愛している", "aku mencintaimu"],
    ["すき", "suka"], ["好き", "suka"], ["だいすき", "sangat suka"], ["大好き", "sangat suka"],
    ["ありがとう", "terima kasih"], ["ごめん", "maaf"], ["ごめんなさい", "maafkan aku"],
    ["さよなら", "selamat tinggal"], ["さようなら", "selamat tinggal"], ["おはよう", "selamat pagi"],
    ["こんばんは", "selamat malam"], ["おやすみ", "selamat tidur"], ["あいたい", "aku merindukanmu"],
    ["会いたい", "aku merindukanmu"], ["ひとり", "sendiri"], ["一人", "sendiri"],
    ["こころ", "hati"], ["心", "hati"], ["ゆめ", "mimpi"], ["夢", "mimpi"],
    ["そら", "langit"], ["空", "langit"], ["あめ", "hujan"], ["雨", "hujan"],
    ["よる", "malam"], ["夜", "malam"], ["なみだ", "air mata"], ["涙", "air mata"],
    ["사랑해", "aku mencintaimu"], ["사랑해요", "aku mencintaimu"], ["보고 싶어", "aku merindukanmu"],
    ["보고싶어", "aku merindukanmu"], ["고마워", "terima kasih"], ["감사합니다", "terima kasih"],
    ["미안해", "maaf"], ["죄송합니다", "maafkan aku"], ["안녕", "halo / selamat tinggal"],
    ["잘자", "selamat tidur"], ["행복", "bahagia"], ["슬퍼", "sedih"],
    ["눈물", "air mata"], ["마음", "hati"], ["꿈", "mimpi"], ["하늘", "langit"],
    ["비", "hujan"], ["밤", "malam"], ["혼자", "sendiri"], ["함께", "bersama"],
    ["영원히", "selamanya"], ["기억", "kenangan"], ["시간", "waktu"], ["노래", "lagu"],
    ["aishiteru", "aku mencintaimu"], ["arigatou", "terima kasih"], ["sayonara", "selamat tinggal"],
    ["saranghae", "aku mencintaimu"], ["bogoshipo", "aku merindukanmu"], ["gomawo", "terima kasih"],
    ["mianhae", "maaf"], ["annyeong", "halo / selamat tinggal"]
  ];

  function preserveCase(orig, trans) {
    if (!trans) return '';
    if (orig && orig[0] === orig[0].toUpperCase() && orig[0] !== orig[0].toLowerCase()) {
      return trans.charAt(0).toUpperCase() + trans.slice(1);
    }
    return trans;
  }

  function lookupEnWord(w) {
    const low = w.toLowerCase();
    if (EN_ID_CONTRACTIONS[low] !== undefined) return EN_ID_CONTRACTIONS[low];
    if (EN_ID_WORDS[low] !== undefined) return EN_ID_WORDS[low];
    // Simple morphological stem fallback (plural -s, -ing, -ed)
    if (low.length > 4 && low.endsWith('ing')) {
      const base = low.slice(0, -3);
      if (EN_ID_WORDS[base]) return EN_ID_WORDS[base];
      if (EN_ID_WORDS[base + 'e']) return EN_ID_WORDS[base + 'e'];
    }
    if (low.length > 4 && low.endsWith('ed')) {
      const base = low.slice(0, -2);
      if (EN_ID_WORDS[base]) return EN_ID_WORDS[base];
      if (EN_ID_WORDS[base + 'e']) return EN_ID_WORDS[base + 'e'];
    }
    if (low.length > 3 && low.endsWith('s') && !low.endsWith('ss')) {
      const base = low.slice(0, -1);
      if (EN_ID_WORDS[base]) return EN_ID_WORDS[base];
    }
    return null;
  }

  function translateEnToId(line) {
    let out = line;
    let changed = 0;
    for (const [phrase, tr] of EN_ID_PHRASES) {
      const re = new RegExp('\\b' + phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'gi');
      if (re.test(out)) {
        out = out.replace(re, (m) => { changed++; return preserveCase(m, tr); });
      }
    }
    out = out.replace(/[A-Za-z']+/g, (tok) => {
      const tr = lookupEnWord(tok);
      if (tr === null) return tok;
      changed++;
      return preserveCase(tok, tr);
    });
    out = out.replace(/\s{2,}/g, ' ').trim();
    return changed > 0 ? out : '';
  }

  function translateWordMap(line, map) {
    let changed = 0;
    const out = line.replace(/[A-Za-zÀ-ÿ]+/g, (tok) => {
      const low = tok.toLowerCase();
      if (map[low] !== undefined) {
        changed++;
        return preserveCase(tok, map[low]);
      }
      return tok;
    });
    return changed > 0 ? out.replace(/\s{2,}/g, ' ').trim() : '';
  }

  function translateJaKo(line) {
    let out = line;
    let changed = 0;
    for (const [src, tr] of JA_KO_PHRASES) {
      if (out.toLowerCase().includes(src.toLowerCase())) {
        const re = new RegExp(src.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
        out = out.replace(re, tr);
        changed++;
      }
    }
    return changed > 0 ? out.trim() : '';
  }

  function translateLine(line, src, tgt) {
    const raw = String(line || '').trim();
    if (!raw) return '';
    const s = String(src || 'auto').toLowerCase();
    const t = String(tgt || 'id').toLowerCase();
    if (s === t && s !== 'auto') return '';

    if (t === 'id') {
      if (s === 'ja' || s === 'ko' || /[\uAC00-\uD7A3\u3040-\u30FF\u4E00-\u9FFF]/.test(raw)) {
        return translateJaKo(raw);
      }
      if (s === 'es') return translateWordMap(raw, ES_ID_WORDS);
      if (s === 'ms') return translateWordMap(raw, MS_ID_WORDS);
      return translateEnToId(raw);
    }
    if (t === 'en') {
      if (s === 'id' || s === 'ms') return translateWordMap(raw, ID_EN_WORDS);
      return '';
    }
    if (t === 'ms' && s === 'id') {
      return translateWordMap(raw, ID_MS_WORDS);
    }
    return '';
  }

  function translateBatch(text, src, tgt) {
    const lines = String(text || '').split('\n');
    let any = false;
    const out = lines.map((l) => {
      const tr = translateLine(l, src, tgt);
      if (tr && tr.toLowerCase() !== l.trim().toLowerCase()) {
        any = true;
        return tr;
      }
      return '';
    });
    return any ? out.join('\n') : '';
  }

  global.RushtifyLocalTranslate = {
    supportedPairs: SUPPORTED_PAIRS,
    translateLine,
    translateBatch
  };
})(typeof window !== 'undefined' ? window : globalThis);
