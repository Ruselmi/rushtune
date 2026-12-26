# Verifikasi cepat endpoint Rushtify (dipakai manual, bukan bagian build).
$base = "http://127.0.0.1:7180"
$fail = 0
function Check($name, $cond, $detail) {
  if ($cond) { Write-Output ("OK   " + $name + "  " + $detail) }
  else { Write-Output ("FAIL " + $name + "  " + $detail); $script:fail++ }
}

$ping = Invoke-RestMethod "$base/api/ping" -TimeoutSec 10
Check "ping" ($ping.status -eq "ok") $ping.version

$stats = Invoke-RestMethod "$base/api/db/stats" -TimeoutSec 15
Check "stats" ($stats.total_history -gt 0) ("history=" + $stats.total_history)

$h = Invoke-RestMethod "$base/api/db/history?limit=2000" -TimeoutSec 30
Check "history limit" ($h.Count -ge 700) ("rows=" + $h.Count)
$h1 = Invoke-RestMethod "$base/api/db/history?limit=1" -TimeoutSec 15
Check "history clamp min" ($h1.Count -eq 1) ("rows=" + $h1.Count)

$c1 = Invoke-RestMethod "$base/api/chords?title=Dan...&artist=Sheila%20On%207" -TimeoutSec 20
Check "chords verified" (($c1.needs_source -eq $false) -and ($c1.lines.Count -gt 0)) ("lines=" + $c1.lines.Count + " src=" + $c1.source)
Check "chords tuning" ([bool]$c1.tuning) $c1.tuning

$c2 = Invoke-RestMethod "$base/api/chords?title=Sssst...&artist=Sore" -TimeoutSec 20
Check "chords unknown" (($c2.needs_source -eq $true) -and ($c2.lines.Count -eq 0)) ("needs_source=" + $c2.needs_source)
$c3 = Invoke-RestMethod "$base/api/chords?title=Judul%20Acak%20Tidak%20Ada&artist=Artis%20Fiktif" -TimeoutSec 20
Check "chords bogus" (($c3.needs_source -eq $true) -and ($c3.lines.Count -eq 0)) ("needs_source=" + $c3.needs_source)

$ai = Invoke-RestMethod "$base/api/ai/providers" -TimeoutSec 60
Check "ai providers" ($ai.providers.Count -ge 2) (($ai.providers | ForEach-Object { $_.id + ":" + $_.models.Count }) -join " ")
$bad = @($ai.providers | Where-Object { $_.id -eq "ai_horde" } | ForEach-Object { $_.models } | Where-Object { $_.Trim() -ne $_ -or $_ -match "/$" })
Check "horde model names clean" ($bad.Count -eq 0) ("bad=" + $bad.Count)

$models = Invoke-RestMethod "$base/api/ai/models" -TimeoutSec 20
Check "ai models" ($models.models.Count -ge 5) ("count=" + $models.models.Count)
$blank = @($models.models | Where-Object { [string]::IsNullOrWhiteSpace($_.label) })
Check "ai labels non-empty" ($blank.Count -eq 0) ("blank=" + $blank.Count)

foreach ($a in @("/", "/styles.css", "/chords-engine.js", "/instrument-studio.js", "/amll-lyrics.js", "/player-core.js")) {
  $r = Invoke-WebRequest ($base + $a) -UseBasicParsing -TimeoutSec 10
  Check ("asset " + $a) ($r.StatusCode -eq 200) ($r.RawContentLength.ToString() + " bytes")
}

Write-Output ("--- gagal: " + $fail)
if ($fail -gt 0) { exit 1 }
