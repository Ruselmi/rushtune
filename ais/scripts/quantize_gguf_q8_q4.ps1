param(
  [string]$WorkDir = "D:\rushtune_gguf",
  [string]$Quantizer = "llama-quantize"
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null

$SrcUrl = "https://huggingface.co/thepatch/htdemucs-GGUF/resolve/main/htdemucs_6s-27M-v1.0-F16.gguf"
$F16 = Join-Path $WorkDir "htdemucs_6s-27M-v1.0-F16.gguf"
$Q8  = Join-Path $WorkDir "htdemucs_6s-27M-v1.0-Q8_K_M.gguf"
$Q4  = Join-Path $WorkDir "htdemucs_6s-27M-v1.0-Q4_K_M.gguf"

if (-not (Test-Path $F16)) {
  Write-Host "Downloading $SrcUrl -> $F16 ..."
  Invoke-WebRequest -Uri $SrcUrl -OutFile $F16 -UseBasicParsing
}

if (-not (Get-Command $Quantizer -ErrorAction SilentlyContinue)) {
  Write-Host "Quantizer '$Quantizer' not found on PATH."
  Write-Host "Build stems.cpp / llama.cpp quantizer, then re-run:"
  Write-Host "  powershell -File ais\scripts\quantize_gguf_q8_q4.ps1 -Quantizer <path-to-quantize.exe>"
  exit 1
}

Write-Host "Quantizing F16 -> Q8_K_M (fallback Q8_0) ..."
& $Quantizer $F16 $Q8 Q8_K_M
if ($LASTEXITCODE -ne 0) {
  & $Quantizer $F16 $Q8 Q8_0
}

Write-Host "Quantizing F16 -> Q4_K_M ..."
& $Quantizer $F16 $Q4 Q4_K_M

Get-Item $F16, $Q8, $Q4 | Select-Object Name, @{N='SizeMB';E={[math]::Round($_.Length/1MB,2)}}
Write-Host "Done! Upload Q8_K_M & Q4_K_M to GitHub Releases v0.3."
