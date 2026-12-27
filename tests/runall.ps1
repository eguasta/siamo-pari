# Avvia il server di prova, esegue insieme le pagine di test in Chrome e stampa i risultati.
# Uso:  powershell -ExecutionPolicy Bypass -File tests\runall.ps1
param([int]$Port = 8091)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$chrome = "C:\Program Files\Google\Chrome\Application\chrome.exe"
$work = Join-Path $env:TEMP ("siamo-pari-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $work | Out-Null
$srv = Start-Process powershell -PassThru -WindowStyle Hidden -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSScriptRoot\serve.ps1`" -Port $Port -Results `"$work`""
$bad = 0; $tests = 'core', 'ui'
try {
  foreach ($i in 1..40) { try { Invoke-WebRequest "http://localhost:$Port/" -UseBasicParsing | Out-Null; break } catch { Start-Sleep -Milliseconds 250 } }
  foreach ($t in $tests) {
    Start-Process $chrome -RedirectStandardError "$work\$t.err" -ArgumentList '--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0', "--user-data-dir=`"$work\p-$t`"", "http://localhost:$Port/__test/$t.html"
  }
  $end = (Get-Date).AddSeconds(30)
  foreach ($t in $tests) {
    while (-not (Test-Path "$work\$t.txt") -and (Get-Date) -lt $end) { Start-Sleep -Milliseconds 200 }
    $out = if (Test-Path "$work\$t.txt") { [IO.File]::ReadAllText("$work\$t.txt", [Text.Encoding]::UTF8) } else { 'ERROR nessun risultato' }
    "== $t"; $out
    if ($out -match 'FAIL|ERROR' -or $out -notmatch 'DONE') { $bad = 1 }
  }
} finally {
  # Chiude solo i processi avviati qui: hanno la cartella temporanea nella riga di comando.
  Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='powershell.exe'" | Where-Object { $_.CommandLine -like "*$(Split-Path $work -Leaf)*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 500; Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
}
exit $bad
