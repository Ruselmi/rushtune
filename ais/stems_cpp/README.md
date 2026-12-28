# `stems.cpp` Engine (GGML / GGUF)

Single native local stem separation engine: https://github.com/betweentwomidnights/stems.cpp

- **No Python / No PyTorch / No ONNX Runtime.**
- **Models (`ais/models.json`):**
  - `htdemucs_6s-27M-v1.0-F16.gguf` (**74.3 MB**, HuggingFace)
  - `htdemucs_6s-27M-v1.0-Q8_K_M.gguf` (**~42 MB**, INT8, GitHub Releases)
  - `htdemucs_6s-27M-v1.0-Q4_K_M.gguf` (**~24 MB**, INT4, GitHub Releases)
  - `htdemucs-42M-v1.0-F16.gguf` (**105 MB**, HuggingFace)
- **Zero bundled weights:** Models are downloaded on-demand from Settings AI.
- **Zero idle RAM:** Load context only while processing a track, then free immediately.
