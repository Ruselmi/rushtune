# RushTune Local AI (`ais/`) — 100% `stems.cpp` (GGML / GGUF)

RushTune menggunakan **1 engine tunggal** [betweentwomidnights/stems.cpp](https://github.com/betweentwomidnights/stems.cpp) (`ggml` / `.gguf`). Semua kode & bobot ONNX telah dihapus.

- **0 MB di installer APK/EXE & repo git** (`ais/.gitignore` mengabaikan seluruh `*.gguf` / `*.bin`).
- **0 MB RAM saat idle** (model diunduh on-demand dari Pengaturan AI, dimuat saat memproses lagu, lalu langsung dilepas).
- **Akselerasi hardware:** CPU (ARM NEON / AVX2), Vulkan, CUDA, Metal.

## Daftar Model GGUF

| ID | File | Kuantisasi | Ukuran | Stem | Sumber |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `htdemucs-6s-f16` | `htdemucs_6s-27M-v1.0-F16.gguf` | **F16** | **74.3 MB** | 6 | HuggingFace (`thepatch/htdemucs-GGUF`) |
| `htdemucs-6s-q8km` | `htdemucs_6s-27M-v1.0-Q8_K_M.gguf` | **Q8_K_M (INT8)** | **~42 MB** | 6 | GitHub Releases (`v0.3`) |
| `htdemucs-6s-q4km` | `htdemucs_6s-27M-v1.0-Q4_K_M.gguf` | **Q4_K_M (INT4)** | **~24 MB** | 6 | GitHub Releases (`v0.3`) |
| `htdemucs-4s-f16` | `htdemucs-42M-v1.0-F16.gguf` | **F16** | **105 MB** | 4 | HuggingFace (`thepatch/htdemucs-GGUF`) |

## Membuat Varian `Q8_K_M` & `Q4_K_M` untuk GitHub Releases
```powershell
powershell -ExecutionPolicy Bypass -File ais\scripts\quantize_gguf_q8_q4.ps1
gh release upload v0.3 D:\rushtune_gguf\htdemucs_6s-27M-v1.0-Q8_K_M.gguf D:\rushtune_gguf\htdemucs_6s-27M-v1.0-Q4_K_M.gguf --repo Ruselmi/rushtune
```
