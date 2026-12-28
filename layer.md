# LAYER.md — Dewan 1.000 Layer, Satu Memori Bersama

> **Status:** dokumen konsep arsitektur (belum diimplementasikan sebagai kode).
> **Tanggal:** 28 Desember 2026
> **Inti ide:** AI tidak disusun sebagai satu model raksasa berantai, melainkan
> sebagai **dewan ±1.000 layer spesialis** yang berpikir **paralel**, saling
> memberi probabilitas, saling menguji jawaban lawannya, dan berbagi
> **satu memori yang sama**. Ukuran AI dihitung terutama dari **jumlah layer**
> dan kedalaman deliberasinya — bukan dari besar parameter semata.

---

## 1. Ringkasan ide

Istilah "layer" di dokumen ini **bukan** layer jaringan saraf biasa yang
berurutan (lapis 1 → lapis 2 → lapis 3). Satu layer di sini adalah **satu
spesialis anotasi**: modul kecil yang memahami satu wilayah
(mis. keluarga huruf A, angka 7, nada 3, simbol matematika, emoji wajah)
dan hanya menjawab untuk wilayahnya.

Tiga prinsip utamanya:

1. **Ditanya bersamaan.** Setiap input disiarkan ke semua layer.
   Semua layer memberi probabilitas, bukti pendukung, dan kandidat lawannya.
2. **Satu ingatan bersama.** Semua layer membaca dan menulis ke satu
   memori bersama (blackboard), bukan 1.000 memori terpisah.
3. **Jawaban diuji lawannya.** Jika satu layer jelas menang, jawabannya
   diajukan kembali ke semua layer untuk divalidasi. Jika banyak layer sama-sama
   percaya diri, para juara saling diadu: masing-masing wajib menunjukkan
   kandidat lawan terkuat dan keberatannya, lalu semua layer ditanya ulang.

Struktur dasarnya:

```text
26 layer keluarga alfabet (A–Z, lintas bahasa)
+ 10 layer angka (0–9)
+ layer variasi huruf (e, é, è, ê, ǎ, ...)
+ layer aksara bahasa lain (Arab, Ibrani, Yunani, Hangul, Kana, Han, ...)
+ layer nada/diakritik
+ layer simbol & emoji
+ layer turunan/dekomposisi
+ layer lawan (ambiguity) & validator
+ layer meta-router/putusan
= target 1.000 layer spesialis
```

---

## 2. Cara AI "berpikir": tanya → adu → tanya ulang

| Tahap | Yang terjadi |
|---|---|
| 0. Input diterima | Teks mentah disimpan apa adanya (raw), termasuk codepoint Unicode-nya. Konteks (bahasa, sumber) ikut dibaca. |
| 1. Broadcast | Pertanyaan yang sama dikirim ke semua layer lewat memori bersama. |
| 2. Gate murah | Semua layer menilai relevansi awal (lookup tabel/gate kecil). Hanya layer yang relevan yang diproses dalam. Ini yang membuat 1.000 layer tetap terjangkau dihitung. |
| 3. Jawab probabilitas | Layer yang aktif (top-k, mis. 8–16) menjawab: kandidat + probabilitas + bukti + kandidat lawan. |
| 4. Skor global | Skor akhir dihitung dari probabilitas layer × relevansi × bukti memori − penalti kontradiksi. |
| 5a. Satu juara jelas | Kandidat diajukan **kembali** ke semua layer: "adakah yang lebih baik / ada keberatan?" Jika tidak ada keberatan kuat, jawaban dikeluarkan. |
| 5b. Banyak juara / skor berdekatan | Masuk **putaran adu lawan**: setiap champion menyebut lawan terkuatnya dan alasannya menggugurkan kandidat lain. Bukti + keberatan masuk memori, lalu semua layer ditanya ulang. |
| 6. Putusan | Konsensus tercapai → keluarkan jawaban + probabilitas + jejak layer pendukung/penentang. Tidak tercapai → keluarkan beberapa kandidat ambigu atau minta konteks tambahan (abstain). |

Syarat konsensus awal (dapat dikalibrasi):

- kandidat teratas ≥ 0,85,
- selisih skor dengan peringkat 2 ≥ 0,15,
- tidak ada keberatan kuat yang belum terjawab,
- maksimum 3 putaran tanya–lawan–tanya-ulang (anti deadlock).

Rumus skor akhir:

```text
skor =
    probabilitas_layer
  × relevansi_gate
  × bukti_dari_memori_bersama
  − penalti_kontradiksi
```

Rumus ini penting karena probabilitas mentah antar-layer tidak bisa langsung
dibandingkan: setiap layer cenderung yakin di wilayahnya sendiri. Gate dan
validator bertugas menormalisasi ulang sebelum diadu.

---

## 3. Anatomi satu layer: isi setiap layer

Setiap layer, apa pun wilayahnya, berisi komponen standar berikut:

| # | Komponen | Isi | Fungsi |
|---|---|---|---|
| 1 | Identitas | ID (`L001`…`L1000`), nama, kelompok, versi | Pengenal unik; ID tidak dipakai ulang bila layer pensiun |
| 2 | Inventaris bentuk | Daftar bentuk yang dikuasai: codepoint Unicode, glyph, bentuk posisi (awal/tengah/akhir), varian diakritik, bentuk majemuk/ligatur, nama transliterasi | "Kosakata" wilayah layer ini |
| 3 | Penaut lintas aksara | Pemetaan ke aksara lain dengan jenis tautan: *cognate* (satu asal-usul sejarah), *padanan bunyi* (IPA mirip), *lookalike* (mirip rupa), *konvensi transliterasi* | Membuat `a`, `α`, `ا`, `א` terbaca sebagai satu keluarga |
| 4 | Ekstraktor fitur | Ciri yang dibaca dari input: goresan/rupa, bunyi perkiraan (IPA), tempat & cara artikulasi, vokal/konsonan, nada, nilai angka, kategori semantik | Bahan mentah untuk penilaian probabilitas |
| 5 | Mesin probabilitas spesialis | Klasifier/aturan kecil milik layer + konstanta kalibrasi + ambang batas | Mengeluarkan probabilitas kandidat di wilayahnya |
| 6 | Generator bukti | Fakta pendukung yang bisa diverifikasi (codepoint, ciri bunyi, nilai, konteks memori) | Bukti masuk memori bersama, bukan klaim kosong |
| 7 | Generator lawan | Kandidat terkuat di luar wilayahnya + alasan keberatan terhadap kandidat lain | Bahan putaran adu lawan |
| 8 | Antarmuka memori bersama | Aturan baca/tulis ke satu memori: membaca snapshot hipotesis, menulis dukungan/keberatan dengan provenance (sumber layer + versi) | Semua layer belajar dari kesimpulan yang sama |
| 9 | Gerbang aktivasi | Skor relevansi murah + batas aktivasi dalam (top-k) | Memungkinkan 1.000 layer "ditanya semua" tanpa semua dihitung penuh |
| 10 | Penanganan tidak tahu | Abstain untuk wilayahnya, daftar kandidat ambigu, permintaan konteks | Layer boleh berkata "bukan wilayah saya" |

Contoh isi satu layer (ringkas, format JSON/YAML):

```json
{
  "id": "L005",
  "nama": "Keluarga E",
  "kelompok": "alfabet",
  "inventaris_bentuk": [
    { "bentuk": "e", "codepoint": "U+0065", "aksara": "Latin" },
    { "bentuk": "ε", "codepoint": "U+03B5", "aksara": "Yunani", "tautan": "cognate" },
    { "bentuk": "е", "codepoint": "U+0435", "aksara": "Sirilik", "tautan": "cognate" },
    { "bentuk": "é", "codepoint": "U+00E9", "aksara": "Latin", "tautan": "varian-diakritik:acute" }
  ],
  "fitur": ["vokal", "IPA:/e/", "tak bersuara", "mid-front"],
  "mesin": { "jenis": "klasifier-spesialis", "parameter": 512, "kalibrasi": 0.98 },
  "ambang_aktivasi": 0.05,
  "kebijakan_memori": { "baca": "snapshot", "tulis": ["dukungan", "keberatan"] }
}
```

Contoh keluaran satu layer saat ditanya:

```json
{
  "layer_id": "L005",
  "kandidat": "E",
  "probabilitas": 0.96,
  "relevansi_gate": 0.97,
  "bukti": ["codepoint U+00E9", "akar U+0065 + diakritik acute"],
  "lawan": { "kandidat": "F (visual mirip di beberapa font)", "keberatan": "tidak ada batang tengah ganda pada U+0065" },
  "abstain": false
}
```

Catatan: daftar inventaris bentuk (tabel Unicode) adalah **data**, bukan
parameter. Parameter hanya bobot/konstanta mesin probabilitas spesialisnya.

---

## 4. Memori bersama: satu ingatan untuk semua layer

Semua layer berbagi **satu blackboard** berisi keadaan perdebatan saat ini:

```json
{
  "snapshot_id": 17,
  "input": {
    "raw": "ǎ",
    "codepoint": ["U+01CE"],
    "normalisasi": "NFC dibentuk; bentuk mentah tetap disimpan",
    "konteks": { "bahasa": "pinyin/mandarin", "sumber": "teks" }
  },
  "kandidat": [
    {
      "nilai": "A + nada 3",
      "skor": 0.94,
      "pendukung": ["L001", "L039", "L061"],
      "penentang": [],
      "bukti": ["akar huruf A", "diakritik caron = nada 3 pada pinyin"],
      "status": "diusulkan"
    }
  ]
}
```

Isi memori bersama:

- input mentah + codepoint + bentuk ternormalisasi (keduanya disimpan),
- konteks (bahasa, posisi dalam kata/kalimat bila diketahui),
- daftar kandidat beserta skor,
- dukungan dan keberatan tiap layer (dengan provenance),
- status kandidat: `diusulkan → diperdebatkan → diterima / ditolak`,
- cache jawaban persis (input sama persis → jawaban memori dipakai ulang).

Aturan memori:

1. Layer **tidak boleh** langsung menulis jawaban final; hanya boleh
   menambah dukungan/keberatan berprovenance.
2. Hanya layer penerbit keputusan (`L1000`) yang boleh menandai status akhir.
3. Setiap putaran membaca satu versi snapshot yang sama, agar semua layer
   berdebat atas fakta yang sama.
4. Entri yang salah tidak dihapus diam-diam: ditandai ditolak/disputed beserta
   alasannya, supaya tidak terulang dan bisa diaudit.

---

## 5. Registri ringkas 1.000 layer

| Rentang | Jumlah | Kelompok | Isi utama |
|---|---:|---|---|
| L001–L026 | 26 | Keluarga alfabet A–Z | Satu layer per posisi huruf; berisi semua aksara padanannya lintas bahasa + varian diakritiknya |
| L027–L036 | 10 | Nilai angka 0–9 | Satu layer per nilai; berisi semua penulisan angka itu lintas aksara & sistem |
| L037–L066 | 30 | Diakritik & nada | Tanda pengubah huruf (`é è ê ǎ` dkk.) + penafsiran nada Mandarin (1–4, netral) |
| L067–L166 | 100 | Aksara fonetik khusus | Yunani, Arab, Ibrani, Sirilik, dan aksara Indic per peran (vokal/konsonan/modifier) |
| L167–L266 | 100 | Komponen Asia Timur | Kana, komponen jamo Hangul, keluarga radikal/komponen Han |
| L267–L366 | 100 | Dekomposisi turunan | Suku kata, pola kata, gabungan aksara (conjunct), komponen fono-semantik Han |
| L367–L466 | 100 | Simbol | Tanda baca, matematika, mata uang/satuan, panah/logika/geometri |
| L467–L566 | 100 | Emoji & piktogram | Kelompok semantik emoji + urutan gabungan (ZWJ, flag) |
| L567–L666 | 100 | Bentuk historis & varian langka | Ligatur, huruf kuno, bentuk arsip per tradisi aksara |
| L667–L766 | 100 | Posisi & konteks tampilan | Bentuk awal/tengah/akhir, super/subskrip, huruf besar-kecil, full/halfwidth |
| L767–L866 | 100 | Layer lawan (ambiguity) | Pasangan mirip-rupa/mirip-bunyi lintas domain; tugasnya menghasilkan kandidat lawan + keberatan terkuat |
| L867–L966 | 100 | Validator bukti | Memeriksa kandidat pada identitas Unicode, bunyi, nada, angka, semantik, dan konteks |
| L967–L1000 | 34 | Meta-router & putusan | Gerbang, perutean, kalibrasi, penghitung skor, pengendali putaran adu, abstain, penerbit keputusan |
| **Total** | **1.000** | | |

---

## 6. L001–L026: isi 26 layer keluarga alfabet

Satu layer per posisi huruf Latin. Di dalamnya, huruf-huruf dari berbagai
aksara ditautkan menurut jenisnya: *cognate* (satu asal sejarah huruf),
*padanan bunyi*, *mirip rupa*, atau *konvensi transliterasi*. Tautan yang
lemah/rancu tetap disimpan, tetapi ditandai jenis dan kekuatannya — di sinilah
putaran adu lawan bekerja.

| Layer | Keluarga | Bentuk utama di dalamnya (lintas aksara) | Varian/turunan khas |
|---|---|---|---|
| L001 | A | `a A` · Yunani `α Α` · Sirilik `а А` · Arab `ا` (Alif) · Ibrani `א` (Aleph) · Armenia `ա Ա` | `á à â ã ä å ā ă ą ǎ` |
| L002 | B | `b B` · Yunani `β Β` · Arab `ب` (Ba) · Ibrani `ב` (Bet) · Armenia `բ Բ` | `ḇ` · Sirilik `В` ditautkan sebagai *mirip rupa* (bunyi /v/) |
| L003 | C | `c C` · Sirilik `с С` (*mirip rupa*; bunyi /s/) · Yunani huruf Sigma berbentuk bulan `Ϲ` (historis) | `ç ć` · penafsiran bunyi /k/ atau /s/ bergantung konteks bahasa |
| L004 | D | `d D` · Yunani `δ Δ` · Sirilik `д Д` · Arab `د` (Dal) · Ibrani `ד` (Dalet) · Armenia `դ Դ` | `ď đ ð` |
| L005 | E | `e E` · Yunani `ε Ε` · Sirilik `е Е` | `é è ê ë ē ĕ ė ę ẻ ẽ ě` (varian nada penuh ada di L037–L066) |
| L006 | F | `f F` · Yunani kuno `Ϝ ϝ` (Digamma) · Yunani `φ Φ` · Sirilik `ф Ф` · Arab `ف` (Fa) | `ƒ` · Ibrani `פ` ditautkan konteks (bunyi /p~f/) |
| L007 | G | `g G` · Yunani `γ Γ` · Sirilik `г Г` · Ibrani `ג` (Gimel) | `ĝ ğ ġ ģ` · Arab `ج` ditautkan sebagai padanan transliterasi (/ɟ~dʒ/) |
| L008 | H | `h H` · Yunani `η Η` (Eta) · Ibrani `ח` (Het) · Arab `ح` (Ḥa) | `ħ` · Sirilik `Н` ditautkan sebagai *mirip rupa* (bunyi /n/) |
| L009 | I | `i I` · Yunani `ι Ι` · Sirilik `і І` · Ibrani `י` (Yod) · Arab `ي` (Ya, pembawa /iː/) | `í ì î ï ī ĭ į ı` (termasuk i tanpa titik) |
| L010 | J | `j J` (turunan historis I) · Sirilik Serbia `ј Ј` | `ĵ` · Arab `ج` ditautkan sebagai konvensi transliterasi |
| L011 | K | `k K` · Yunani `κ Κ` · Sirilik `к К` · Arab `ك` (Kaf) · Ibrani `כ ך` (Kaf) · Armenia `կ Կ` | `ķ` |
| L012 | L | `l L` · Yunani `λ Λ` · Sirilik `л Л` · Arab `ل` (Lam) · Ibrani `ל` (Lamed) · Armenia `լ Լ` | `ĺ ļ ľ ł` |
| L013 | M | `m M` · Yunani `μ Μ` · Sirilik `м М` · Arab `م` (Mim) · Ibrani `מ ם` (Mem) · Armenia `մ Մ` | `ṁ` |
| L014 | N | `n N` · Yunani `ν Ν` · Sirilik `н Н` · Arab `ن` (Nun) · Ibrani `נ ן` (Nun) · Armenia `ն Ն` | `ń ñ ŋ` |
| L015 | O | `o O` · Yunani `ο Ο` · Sirilik `о О` · Armenia `ո Ո` | `ó ò ô õ ö ō ȯ ǫ ỏ` · Arab `ع` / Ibrani `ע` ditautkan sebagai padanan asal Semitik (bunyi /ʕ/, bukan /o/) |
| L016 | P | `p P` · Yunani `π Π` · Sirilik `п П` · Ibrani `פ ף` (Pe) | Arab tidak punya /p/ asli: `ب` ditautkan sebagai padanan terdekat pinjaman |
| L017 | Q | `q Q` · Yunani kuno `Ϙ ϙ` (Koppa) · Arab `ق` (Qaf) · Ibrani `ק` (Qof) | `ʠ` |
| L018 | R | `r R` · Yunani `ρ Ρ` · Sirilik `р Р` · Arab `ر` (Ra) · Ibrani `ר` (Resh) · Armenia `ր Ր` | `ŕ ŗ ř` |
| L019 | S | `s S` · Yunani `σ ς Σ` (termasuk sigma akhir) · Sirilik `с С` · Arab `س` (Sin) · Ibrani `ס` (Samekh) · Armenia `ս Ս` | `ś ŝ ş š ș` · `ſ` (long-s historis) · `ش`/`ש` ditautkan sebagai varian bunyi /ʃ/ |
| L020 | T | `t T` · Yunani `τ Τ` · Sirilik `т Т` · Arab `ت` (Ta) · Armenia `տ Տ` | `ť ţ ț` · Arab `ط` / Ibrani `ט` ditautkan sebagai varian penekanan (emphatic) |
| L021 | U | `u U` · Yunani `υ Υ` · Sirilik `у У` | `ú ù û ü ũ ū ŭ ů ű ų ụ` · Ibrani `ו` / Arab `و` ditautkan sebagai pembawa /uː~w/ |
| L022 | V | `v V` · Sirilik `в В` (bunyi /v/) · Yunani modern `β` ditautkan konteks | `ṽ` · Arab tidak punya /v/ asli: `ڤ` (dipakai di beberapa bahasa) |
| L023 | W | `w W` ("dobel-V/U") | `ẁ ẅ ŵ ẇ` · ditautkan silang ke L021 (U) — tidak ada huruf kognat langsung di Yunani/Sirilik/Arab |
| L024 | X | `x X` · Yunani `χ Χ` · Sirilik `х Х` (keduanya bunyi /x~kh/) | `ẋ` · Arab `خ` / Ibrani `ח` ditautkan sebagai padanan transliterasi /kh/ |
| L025 | Y | `y Y` (asal Yunani Iota/Upsilon) · Sirilik `ы Ы` | `ý ÿ` · Ibrani `י` / Arab `ي` ditautkan sebagai pembawa bunyi /j~iː/ |
| L026 | Z | `z Z` · Yunani `ζ Ζ` · Sirilik `з З` · Arab `ز` (Zay) · Ibrani `ז` (Zayin) · Armenia `զ Զ` | `ź ż ž` |

Isi wajib tiap layer keluarga di atas: bentuk besar & kecil, bentuk
fullwidth (`Ａ`), bentuk terlingkari (`Ⓐ`), varian diakritik (dirujuk ke
L037–L066), dan daftar tautan lintas aksara beserta jenis/kekuatan tautannya.

---

## 7. L027–L036: isi 10 layer angka

Satu layer per **nilai**, bukan per glyph. Semua penulisan nilai itu di
berbagai sistem masuk ke layer yang sama; layer lawan (L767 dst.) yang
menentukan apakah glyph tertentu dalam konteks tertentu memang angka atau
huruf mirip (`O` vs `0`).

| Layer | Nilai | Isi bentuk di dalamnya |
|---|---|---|
| L027 | 0 | `0` · Arab-Indic `٠` · Timur `۰` · Bengali `০` · Dewanagari `०` · Han `零 〇` · fullwidth `０` |
| L028 | 1 | `1` · `١ ۱ ১ १` · Han `一 壹` · terkait Romawi `I` (tautan silang) |
| L029 | 2 | `2` · `٢ ۲ ২ २` · Han `二 贰` · terkait Romawi `II` |
| L030 | 3 | `3` · `٣ ۳ ৩ ३` · Han `三 叁` |
| L031 | 4 | `4` · `٤ ۴ ৪ ४` · Han `四 肆` |
| L032 | 5 | `5` · `٥ ۵ ৫ ५` · Han `五 伍` · terkait Romawi `V` |
| L033 | 6 | `6` · `٦ ۶ ৬ ६` · Han `六 陆` |
| L034 | 7 | `7` · `٧ ۷ ৭ ७` · Han `七 柒` |
| L035 | 8 | `8` · `٨ ۸ ৮ ८` · Han `八 捌` |
| L036 | 9 | `9` · `٩ ۹ ৯ ९` · Han `玖` |

Di semua layer angka juga tersedia: bentuk superskrip/subskrip (`²`, `₁`),
bentuk terlingkari (`①`), pecahan gabungan (`½` ditautkan), dan penulisan
bilangan sebagai kata lintas bahasa (dirujuk ke validator semantik L927–L941).

---

## 8. L037–L066: isi 30 layer diakritik & nada

Layer-layer ini mengenali **tanda pengubah** dan **penafsiran nadanya**.
Huruf dasarnya tetap milik L001–L026; kedua kelompok menggabungkan kandidat
di memori bersama (inilah contoh "beberapa layer sama-sama benar").

| Layer | Isi slot | Contoh masukan |
|---|---|---|
| L037 | combining acute `́` | `á é í` |
| L038 | combining grave `` ` `` | `à è ù` |
| L039 | combining caron `ˇ` (nada 3 pinyin) | `ǎ ě ǐ ǔ` |
| L040 | combining circumflex `̂` | `â ê î ô û` |
| L041 | combining tilde `̃` | `ã õ ñ` |
| L042 | combining diaeresis/umlaut `̈` | `ä ë ï ö ü` |
| L043 | combining macron `̄` (nada 1 pinyin) | `ā ē ī ō ū` |
| L044 | combining breve `̆` | `ă ĕ ĭ ŏ ŭ` |
| L045 | combining dot above `̇` | `ė ż` |
| L046 | combining dot below `̣` | `ạ ẹ ị` (Vietnam & transliterasi) |
| L047 | combining ring above/below `̊ ̥` | `å` |
| L048 | combining cedilla `̧` | `ç ş` |
| L049 | combining ogonek `̨` | `ą ę` |
| L050 | combining double acute `̋` | `ő ű` |
| L051 | combining double grave / inverted breve | `ȁ ȅ` dkk. |
| L052 | combining hook above (Vietnam hỏi) | `ả ẻ ỉ` |
| L053 | combining horn (Vietnam ơ/ư) | `ơ ư` |
| L054 | marker gabungan lain (bridge below, dll.) | bentuk langka |
| L055 | harakat Arab | fatha, kasra, damma, tanwin, sukun — `بَ بِ بُ` |
| L056 | niqqud Ibrani | titik vokal di teks Ibrani |
| L057 | tanda Indic: matra & virama | `का कि ्क` (bagian dari L131–L166 juga) |
| L058 | tanda nasal aksara Indic | candrabindu, anusvara |
| L059 | penafsiran pinyin **nada 1** | `mā` → nada 1 |
| L060 | penafsiran pinyin **nada 2** | `má` → nada 2 |
| L061 | penafsiran pinyin **nada 3** | `mǎ` → nada 3 (termasuk setengah-nada 3) |
| L062 | penafsiran pinyin **nada 4** | `mà` → nada 4 |
| L063 | penafsiran pinyin **nada netral** | `ma` tanpa tanda → netral |
| L064 | sufiks angka nada `1–5` | `ma1 ma2 ma3 ma4` |
| L065 | huruf nada Chao | `˥ ˦ ˧ ˨ ˩` |
| L066 | nomor nada & notasi pelafalan lain | sistem angka nada lintas bahasa |

Catatan penting: nada pada aksara Han (`马` = *mǎ*) **tidak tertulis di glyph**.
Glyph Han dikenali layer Han (L227–L266); nadanya hanya ada bila input memberi
pinyin/annotation, atau disimpulkan konteks oleh layer dekomposisi/validator.

---

## 9. L067–L266: aksara khusus & komponen (200 layer)

### L067–L166 — aksara fonetik/fonemis non-Latin (100 layer)

| Rentang | Jumlah | Isi layer |
|---|---:|---|
| L067–L076 | 10 | **Yunani:** vokal besar, konsonan besar, vokal kecil, konsonan kecil, sigma akhir, dialytika, tonos (aksen), huruf arkais, angka Yunani, simbol Yunani |
| L077–L096 | 20 | **Arab:** bentuk terpisah (isolated), awal (initial), tengah (medial), akhir (final), hamza/madda, ta marbuta, harakat (fatha/kasra/damma), tanwin, sukun, syaddah, ligatur lam-alef, ligatur Allah & presentasi, huruf Persia luasan, huruf Urdu luasan, huruf lama Utsmani, tanda baca Arab, angka Arab-Indic (tautan), tanda Qur'ani, pembawa vokal panjang, huruf ambigu bertitik |
| L097–L110 | 14 | **Ibrani:** konsonan dasar, bentuk akhir, dagesh, ragam sheva, hataf, holam/qubuts, titik sin/syin, geresh, matres lectionis, tanda kantilasi, angka (gematria, tautan), bentuk presentasi, kuno, pasangan ambigu (bet/vet) |
| L111–L130 | 20 | **Sirilik:** vokal dasar, konsonan dasar, vokal beryotasi, tanda keras/lunak, palochka, huruf arkais, perluasan Gereja Slavonik, huruf gabungan, perluasan nasional (Komi dll.), Kirilik Mongolia, notasi angka, ligatur tak lanjut, varian transliterasi, pasangan besar-kecil, huruf pra-reformasi (yat, fita, omega), huruf berdiakritik, rujukan nama Yunani, digraf, konteks tanda baca, tautan mirip-rupa |
| L131–L166 | 36 | **Aksara Indic** per bahasa × peran: Dewanagari (L131–L137), Bengali (L138–L144), Tamil (L145–L150), Telugu (L151–L156), Kannada (L157–L161), Malayalam (L162–L166). Peran per bahasa: vokal mandiri, konsonan, tanda vokal (matra), virama, penandaan nasal, gabungan (conjunct), angka & tanda lain |

### L167–L266 — komponen Asia Timur (100 layer)

| Rentang | Jumlah | Isi layer |
|---|---:|---|
| L167–L186 | 20 | **Kana:** hiragana `a i u e o` (L167–L171, satu per vokal), baris `k/s/t/n/h/m/y/r/w` (L172–L180), kana kecil, dakuten/handakuten, sokuon & choon, dasar katakana, baris katakana & kana kecil, hentaigana/mark pengulangan |
| L187–L226 | 40 | **Hangul:** 19 jamo awal satu per slot (L187–L205: `ㄱ ㄲ ㄴ ㄷ ㄸ ㄹ ㅁ ㅂ ㅃ ㅅ ㅆ ㅇ ㅈ ㅉ ㅊ ㅋ ㅌ ㅍ ㅎ`), 11 kelompok vokal tengah (L206–L216), 10 kelompok jamo akhir/gugus (L217–L226) |
| L227–L266 | 40 | **Han:** 20 keluarga radikal/komponen semantik utama (orang/tubuh, tangan, air, api, kayu, gunung/bumi, matahari/hari, bulan, mulut/bicara, mata, hati/pikiran, perempuan/keluarga, anak, raja/kekuasaan, biji/makanan, kain, logam, kendaraan/jalan, hewan, alam) + 20 slot struktur (goresan dasar, kurungan/penutup, varian sederhana–tradisional, komponen fonetik umum). 214 radikal Kangxi didistribusikan ke slot-slot ini |

---

## 10. L267–L366: dekomposisi turunan (100 layer)

Layer-layer ini membaca **turunan**: bagaimana satu bentuk dibangun dari
bagian-bagiannya. Di sinilah "bahasa Mandarin dan turunannya" serta variasi
`suku kata` ditangani.

| Rentang | Jumlah | Isi layer |
|---|---:|---|
| L267–L286 | 20 | Pola suku kata Latin & turunan: pola CV/VC/CVC/CCV…, digraf (`ch`, `kh`), gabungan vokal, huruf rangkap |
| L287–L301 | 15 | Morfologi Arab: akar 3–4 huruf, pola (wazan), prefiks/sufiks gramatikal |
| L302–L321 | 20 | Akshara & conjunct Indic: susunan konsonan+matra, ligatur, bentuk subjoin |
| L322–L336 | 15 | Silabel Hangul: rakit jamo awal–tengah–akhir, opsi rakitan |
| L337–L356 | 20 | Senyawa fono-semantik Han: radikal makna + komponen bunyi; bacaan silih (polyphone) sebagai kandidat lawan |
| L357–L366 | 10 | Gabungan kana: kana kecil, dakuten, sokuon, choon; romaji sebagai tautan transliterasi |

---

## 11. L367–L466: simbol (100 layer)

| Rentang | Jumlah | Isi layer |
|---|---:|---|
| L367–L386 | 20 | Tanda baca umum per fungsi: titik, koma, tanya/seru, kutip, kurung, pisah, elipsis, dll. |
| L387–L416 | 30 | Simbol matematika: `+ − × ÷ = < > ≤ ≥ ≠ ∞ √ ∑ ∏ π ∫` (per simbol/kelompok kecil) |
| L417–L436 | 20 | Mata uang & satuan: `$ € ¥ £ ₹ ₽`, `% ‰`, derajat, satuan teknis |
| L437–L466 | 30 | Panah, logika (`∧ ∨ ¬`), geometri, status/teknis (`✓ ⚠ ⏸`), simbol lain per kelompok |

---

## 12. L467–L566: emoji & piktogram (100 layer)

Satu layer per **kelompok semantik**; ratusan emoji sekeluarga berbagi slot.

| Rentang | Jumlah | Isi layer |
|---|---:|---|
| L467–L491 | 25 | Wajah & emosi (`😀 😢 😠 🤔` …) per ekspresi |
| L492–L511 | 20 | Orang, tubuh, peran & aktivitas |
| L512–L526 | 15 | Hewan, alam, cuaca |
| L527–L541 | 15 | Makanan, benda rumah tangga |
| L542–L556 | 15 | Transportasi, tempat, acara |
| L557–L566 | 10 | Bendera, simbol berframe, dan **urutan gabungan** (ZWJ: `👨‍👩‍👧`), modifier warna kulit, ton nada bendera |

---

## 13. L567–L666: bentuk historis & varian langka (100 layer)

| Rentang | Jumlah | Isi layer |
|---|---:|---|
| L567–L586 | 20 | Latin historis: long-s `ſ`, ligatur (`ﬁ ﬂ æ œ`), `et` ampersand, bentuk insular |
| L587–L596 | 10 | Yunani arkais: digamma, koppa, sampi, san |
| L597–L611 | 15 | Arab: bentuk presentasi, huruf lama, kaligrafi/arsip |
| L612–L621 | 10 | Ibrani: varian kuno, tanda kantilasi langka |
| L622–L636 | 15 | Sirilik: bentuk Gereja Slavonik, huruf tak terpakai |
| L637–L651 | 15 | Indic: bentuk historis & conjunct arsip |
| L652–L666 | 15 | Asia Timur: hentaigana, varian Han (itaiji), kana setengah lebar |

---

## 14. L667–L766: posisi & konteks tampilan (100 layer)

| Rentang | Jumlah | Isi layer |
|---|---:|---|
| L667–L676 | 10 | Pasangan huruf besar–kecil & aturan kapitalisasi per bahasa |
| L677–L691 | 15 | Bentuk kata Arab per posisi (awal/tengah/akhir/terpisah) per kelompok huruf |
| L692–L706 | 15 | Posisi matra Indic: sebelum/sesudah/di atas/di bawah huruf dasar, conjunct |
| L707–L721 | 15 | Superskrip, subskrip, huruf pengubah (modifier letters) |
| L722–L731 | 10 | Terlingkari/terkurung (`Ⓐ ⑴`) |
| L732–L741 | 10 | Fullwidth/halfwidth & kompatibilitas |
| L742–L751 | 10 | Teks vertikal, tumpukan combining, urutan grapheme cluster |
| L752–L766 | 15 | Gaya font, cermin, putaran, ornamen — konteks yang mengubah penafsiran |

---

## 15. L767–L866: layer lawan / ambiguity (100 layer)

Layer ini spesialis dalam **menjadi lawan**: untuk setiap kandidat, ia
menghasilkan penafsiran alternatif terkuat beserta keberatannya. Mereka
paling aktif pada putaran adu lawan.

| Rentang | Jumlah | Isi layer |
|---|---:|---|
| L767–L786 | 20 | Huruf–angka mirip: `O/0`, `l/1/I`, `S/5`, `B/8`, `Z/2`, … |
| L787–L811 | 25 | Mirip rupa lintas aksara: `A/Α/А`, `B/В`, `E/Е`, `H/Н`, `P/Р`, `C/С`, … |
| L812–L826 | 15 | Diakritik/nada mirip: acute vs grave, caron vs breve, titik atas vs bawah |
| L827–L846 | 20 | Komponen mirip: radikal Han, kana, jamo yang mudah tertukar |
| L847–L866 | 20 | Emoji mirip: visual mirip atau makna berdekatan (`😅` vs `😂`) |

---

## 16. L867–L966: validator bukti (100 layer)

Validator tidak mengusulkan jawaban baru; ia **memeriksa** kandidat juara
terhadap memori bersama dan menjatuhkan penalti bila tidak konsisten.

| Rentang | Jumlah | Isi pemeriksaan |
|---|---:|---|
| L867–L881 | 15 | Identitas Unicode: codepoint, normalisasi NFC/NFKC, grapheme cluster utuh |
| L882–L901 | 20 | Konsistensi fonetik: IPA & artikulasi cocok dengan konteks bahasa |
| L902–L916 | 15 | Konsistensi nada: tanda nada cocok dengan bacaan kamus/konteks |
| L917–L926 | 10 | Konsistensi nilai angka: rentang, format, konteks hitung |
| L927–L941 | 15 | Kategori semantik: emoji/simbol sesuai kategori klaimnya |
| L942–L956 | 15 | Konsistensi bahasa/konteks: aksara cocok dengan bahasa & sekelilingnya |
| L957–L966 | 10 | Provenance memori: sumber bukti sah, tidak ada kontradiksi menggantung |

---

## 17. L967–L1000: meta-router & putusan (34 layer)

| Rentang | Isi layer |
|---|---|
| L967–L971 | **Router inti:** gate broadcast murah, router aksara, router keluarga huruf, router angka/simbol, router nada |
| L972–L977 | **Pengadil:** kalibrasi global, detektor konflik (margin), pemilih champion, pengendali putaran adu lawan, pemeriksa konsensus, pengendali abstain |
| L978–L983 | **Memori & konteks:** pengendali batas putaran/waktu, arbiter versi snapshot, pemeriksa provenance, penggabung kandidat duplikat, penggabung kandidat komplementer (mis. `A` + `nada 3`), pengimpor konteks |
| L984–L989 | **Masukan/keluaran:** penegak konteks bahasa, formatter jawaban+probabilitas, pembangun jejak penjelasan, penangani glyph tak dikenal, penangani normalisasi, adapter masukan OCR/visual |
| L990–L995 | Adapter teks/codepoint, adapter audio/pelafalan (masa depan), cache jawaban persis, fallback cold-start, monitor kesehatan layer, pencatat ketidaksepakatan |
| L996–L1000 | **Putusan:** peringking kandidat akhir, pengelola ambang, pembangkit pertanyaan konteks ke pengguna, replay audit, penerbit keputusan final |

---

## 18. Parameter & ukuran AI

Ukuran dilaporkan sebagai gabungan **jumlah layer + layer aktif + putaran**,
dengan parameter sebagai ukuran penyimpanan sekunder:

| Profil | Parameter per layer | Total tersimpan | Yang aktif saat menjawab |
|---|---|---|---|
| Prototipe mini | 128–512 (tabel/aturan dominan) | ±128 ribu – 512 ribu | gate tabel semua layer + 4–8 layer dalam |
| Kecil (sesuai ide awal) | sampai 512 ribu | sampai ±512 juta (terkuantisasi) | 8–16 layer dalam ≈ 4–8 juta aktif |
| Menengah | head spesialis kecil di atas encoder bersama | bergantung encoder | tetap top-k; encoder bersama tidak diduplikasi per layer |

Prinsipnya: encoder/memori bersama dibangun **sekali**; tiap layer hanya
menyimpan head spesialis kecilnya. Karena itu "1.000 layer" tidak berarti
1.000 model penuh dijalankan — gate murah menyaring, lalu hanya juara yang
berdebat dalam.

---

## 19. Contoh alur

### Contoh 1 — `ǎ`

1. Broadcast ke semua layer.
2. `L001` (A) → P=0,96; `L039` (caron) → 0,91; `L061` (nada 3) → 0,88;
   layer Lain rendah.
3. Kandidat komplementer digabung di memori: **A + nada 3**.
4. Putaran tanya-ulang: layer lawan (L812–L826) menguji caron vs breve;
   lolos. Jawaban: `ǎ`, probabilitas ±0,94.

### Contoh 2 — `马`

1. Layer Han (L227–L266) mengenali glyph; layer dekomposisi (L337–L356)
   menguraikan komponennya.
2. Nada **tidak** ada di glyph: tanpa konteks pinyin, layer nada abstain dan
   kandidat bacaan (Mandarin *mǎ*, bacaan lain) diadu oleh validator konteks
   (L942–L956). Bila konteks tidak cukup, AI menyatakan ambiguitas — itulah
   fungsi abstain.

### Contoh 3 — `0` vs `O` vs `О`

1. Layer angka (L027), keluarga O (L015), dan Sirilik mengklaim tinggi.
2. Margin kecil → putaran adu lawan. Layer lawan L767–L786 dan L787–L811
   menuntut bukti konteks (kata? bilangan? bahasa?).
3. Validator konteks bahasa memutus berdasarkan surroundings; bila tidak ada
   konteks, jawaban berupa daftar berkemungkinan, bukan tebakan paksa.

### Contoh 4 — emoji gabungan `👨‍👩‍👧`

1. Layer piktogram mengurai urutan ZWJ per orang.
2. Layer emoji gabungan (L557–L566) menyusun makna keluarga.
3. Validator semantik memeriksa urutan sah; layer lawan menguji alternatif
   "tiga emoji terpisah".

---

## 20. Aturan konsistensi & jebakan yang diantisipasi

1. **Probabilitas tidak langsung dibandingkan antar-layer.** Setiap layer
   yakin di rumahnya sendiri; skor global (gate × bukti − penalti) yang
   menormalisasi.
2. **Memori bersama bisa "teracuni"** entri salah. Karena itu status,
   provenance, validator, dan larangan menulis final langsung oleh layer biasa.
3. **Deadlock adu lawan.** Dibatasi maksimum 3 putaran + timeout, lalu abstain.
4. **Normalisasi Unicode menghancurkan informasi.** Bentuk mentah (raw
   codepoint) selalu disimpan; NFC/NFKC hanya anotasi tambahan.
5. **Konvensi lintas aksara berbeda per bahasa.** Contoh: Sirilik `В` gambarnya
   seperti B tetapi bunyinya /v/; Yunani `Β` modern berbunyi /v/. Tautan diberi
   jenis (cognate/padanan bunyi/mirip rupa) dan konteks bahasa ikut ditimbang.
6. **False consensus.** Bila semua layer berbias sama, validator independen dan
   jejak audit menjadi pertahanan; ketidaksepakatan dicatat (L995), bukan
   disembunyikan.
7. **Nada Mandarin terikat pinyin/annotation**, bukan glyph Han — jangan
   mengarang nada dari glyph semata.

---

## 21. Roadmap prototipe

| Fase | Isi | Hasil |
|---|---|---|
| 0 | Generator registri dari dokumen ini (JSON/YAML per layer: ID, inventaris, tautan) + validator hitungan 1–1000 tanpa celah/tumpang tindih | Registri mesin-terbaca |
| 1 | Layer L001–L066 berbasis tabel/aturan + memori bersama in-memory + skor global | Prototipe menjawab `a/α/ا/ǎ/7/٧` dkk. |
| 2 | Putaran adu lawan + validator konteks; uji set ambigu (`O/0/О`, `rn/m`, `马`) | Metrik: akurasi top-1, tingkat abstain, jumlah putaran |
| 3 | Tambah kelompok L067–L566 bertahap; head spesialis terlatih menggantikan aturan | Cakupan aksara & simbol penuh |
| 4 | Layer lawan/validator/meta penuh; kalibrasi ambang dari data uji | Sistem deliberasi utuh sesuai dokumen |

---

## 22. Keputusan yang masih terbuka

- Nama akhir kelompok "layer" vs istilah teknisnya (modul spesialis/dewan),
  agar tidak tertukar dengan layer jaringan saraf.
- Pengelompokan slot untuk aksara dengan ribuan glyph (Han, emoji baru):
  keluarga per slot ditambah pemekaran slot bila saturasi.
- Ambang konsensus awal (0,85 / margin 0,15 / maks 3 putaran) harus
  dikalibrasi dari data uji, bukan ditetapkan permanen sekarang.
- Versi Unicode acuan dan kebijakan menambah layer baru (ID dari blok cadangan
  meta-router, bukan menimpa ID lama).

---

## Glosarium singkat

| Istilah | Arti |
|---|---|
| Layer spesialis | Satu modul kecil ahli satu wilayah anotasi |
| Keluarga huruf | Posisi huruf (A–Z) yang di dalamnya berkumpul padanannya dari banyak aksara |
| Cognate | Bentuk-bentuk yang satu asal-usul sejarah penulisan |
| Padanan bunyi | Bentuk aksara lain dengan bunyi (IPA) terdekat |
| Lookalike | Mirip rupa tetapi bisa berbeda bunyi/nilai |
| Champion | Kandidat dengan skor tertinggi sementara |
| Lawan | Kandidat alternatif terkuat + keberatan yang diajukan champion lain |
| Blackboard / memori bersama | Satu memori yang dibaca-ditulis semua layer |
| Gate | Penilaian relevansi murah untuk memilih layer yang dihitung dalam |
| Abstain | AI menyatakan tidak cukup bukti dan meminta konteks |
