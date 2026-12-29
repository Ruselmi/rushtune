<#
.SYNOPSIS
  Menandatangani APK RushTune dengan release keystore lokal (resmi/signed).

.DESCRIPTION
  Alur rilis RushTune:
    1. GitHub Actions (workflow build-all) membangun APK unsigned/debug.
    2. Script ini dijalankan DI LAPTOP pemilik untuk sign resmi.
  Keystore TIDAK pernah masuk git/GitHub/chat. Password ditanya apksigner
  di terminal dan tidak disimpan di mana pun oleh script ini.

  Script: melepas tanda tangan debug bila ada -> zipalign -> apksigner sign
  -> apksigner verify -> cek SHA-256 sertifikat == sidik jari resmi.

.PARAMETER Apk
  Satu atau lebih file APK unsigned, atau folder berisi APK.
  Default: semua *.apk di folder saat ini yang belum *-signed.apk.

.PARAMETER Keystore
  Path release keystore. Default: $env:USERPROFILE\.rushtune-keys\rushtune-release.jks

.EXAMPLE
  .\scripts\sign-release.ps1 C:\Downloads\rushtune-android-unsigned
#>
param(
  [string[]]$Apk,
  [string]$Keystore = "$env:USERPROFILE\.rushtune-keys\rushtune-release.jks",
  [string]$Alias = "rushtune"
)
$ErrorActionPreference = "Stop"

# Sidik jari SHA-256 sertifikat resmi (publik, untuk verifikasi hasil sign).
$ExpectedSha256 = "F53192C4D06A6D77D4F14150A40EBC0B3C6A768273FCEBDD788E1CD79C6DFDA8"

if (-not (Test-Path $Keystore)) { throw "Keystore tidak ditemukan: $Keystore" }

# Cari build-tools Android SDK terbaru yang punya apksigner + zipalign.
$sdkRoots = @($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT,
              "$env:LOCALAPPDATA\Android\Sdk") | Where-Object { $_ }
$bt = $null
foreach ($root in $sdkRoots) {
  $cand = Get-ChildItem "$root\build-tools" -Directory -ErrorAction SilentlyContinue |
          Sort-Object Name -Descending |
          Where-Object { (Test-Path "$($_.FullName)\apksigner.bat") -and
                         (Test-Path "$($_.FullName)\zipalign.exe") } |
          Select-Object -First 1
  if ($cand) { $bt = $cand.FullName; break }
}
if (-not $bt) { throw "apksigner/zipalign tidak ditemukan. Install Android SDK build-tools." }
Write-Host "build-tools: $bt"

# Kumpulkan daftar APK.
$files = @()
if (-not $Apk) { $Apk = @(".") }
foreach ($a in $Apk) {
  if (Test-Path $a -PathType Container) {
    $files += Get-ChildItem $a -Filter *.apk |
              Where-Object { $_.Name -notlike "*-signed.apk" }
  } elseif (Test-Path $a) { $files += Get-Item $a }
  else { throw "Tidak ditemukan: $a" }
}
if (-not $files) { throw "Tidak ada APK untuk di-sign." }

Add-Type -AssemblyName System.IO.Compression.FileSystem

foreach ($f in $files) {
  $out = Join-Path $f.DirectoryName ($f.BaseName -replace "-unsigned$","" ) 
  $out = "$out-signed.apk"
  $tmp = Join-Path $env:TEMP ("rushtune-sign-" + [guid]::NewGuid().ToString("N"))
  New-Item -ItemType Directory $tmp | Out-Null
  try {
    # Salin APK, lepas tanda tangan lama (debug) dari META-INF bila ada.
    $stripped = Join-Path $tmp "stripped.apk"
    Copy-Item $f.FullName $stripped
    $zip = [System.IO.Compression.ZipFile]::Open($stripped, "Update")
    try {
      @($zip.Entries | Where-Object {
        $_.FullName -match "^META-INF/.*\.(SF|RSA|DSA|EC)$" -or
        $_.FullName -eq "META-INF/MANIFEST.MF"
      }) | ForEach-Object { $_.Delete() }
    } finally { $zip.Dispose() }

    $aligned = Join-Path $tmp "aligned.apk"
    & "$bt\zipalign.exe" -f -p 4 $stripped $aligned
    if ($LASTEXITCODE -ne 0) { throw "zipalign gagal: $($f.Name)" }

    Write-Host "`nSign $($f.Name) -> $(Split-Path $out -Leaf)"
    & "$bt\apksigner.bat" sign --ks $Keystore --ks-key-alias $Alias `
        --out $out $aligned
    if ($LASTEXITCODE -ne 0) { throw "apksigner sign gagal: $($f.Name)" }

    $verify = & "$bt\apksigner.bat" verify --print-certs $out 2>&1 | Out-String
    if ($LASTEXITCODE -ne 0) { throw "apksigner verify gagal: $out" }
    $digest = ([regex]::Match($verify, "SHA-256 digest:\s*([0-9a-fA-F]+)")).Groups[1].Value.ToUpper()
    if ($digest -ne $ExpectedSha256) {
      throw "SHA-256 tidak cocok! Dapat $digest, resmi $ExpectedSha256"
    }
    Write-Host "OK  $out"
    Write-Host "    SHA-256 resmi cocok: $digest"
  } finally {
    Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
  }
}
Write-Host "`nSelesai. APK *-signed.apk siap di-upload ke release."
