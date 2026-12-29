# Legacy UI/UX RushTune

Snapshot UI lama RushTune (`web-ui/`) sebelum integrasi UI prototipe
(`rushtune-ui.html`) sebagai UI baru.

- **Tanggal snapshot:** 2026-12-29
- **Commit sumber:** `13ee812` (branch `ui-seperti-prototipe`)
- **Isi:** salinan persis file ter-track di `web-ui/` saat commit sumber,
  struktur folder dipertahankan (index.html, styles.css, minimal.css,
  core/, prototype-ui.css, fonts/, lazy/, ikon, manifest, sw.js, dll).
  Tanpa database, keystore, kredensial, atau file unduhan.

## Cara rollback

Salin kembali isi folder ini ke `web-ui/` (timpa), lalu sinkronkan
assets Android seperti biasa sebelum build:

```bash
cp -r legacy/ui-ux/* web-ui/
rm web-ui/README.md   # README ini khusus folder legacy
```

Atau ambil dari git: `git checkout 13ee812 -- web-ui/`.
