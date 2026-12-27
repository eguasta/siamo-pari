# Local test server: serves the app from the repository root and the test pages under /__test/.
# Usage (from the repository root):  powershell -ExecutionPolicy Bypass -File tests\serve.ps1
param([string]$Root = (Split-Path $PSScriptRoot -Parent), [string]$TestRoot = $PSScriptRoot, [int]$Port = 8080, [string]$Results = "")
$types = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.css'='text/css; charset=utf-8'; '.svg'='image/svg+xml'; '.png'='image/png'; '.webmanifest'='application/manifest+json'; '.json'='application/json' }
$l = New-Object System.Net.HttpListener
$l.Prefixes.Add("http://localhost:$Port/")
$l.Start()
"Serving $Root on http://localhost:$Port/ (tests under /__test/). Ctrl+C to stop."
while ($l.IsListening) {
  $c = $l.GetContext()
  $p = [Uri]::UnescapeDataString($c.Request.Url.AbsolutePath)
  if ($Results -and $c.Request.HttpMethod -eq "POST" -and $p -match "^/__result/([a-z]+)$") {
    $out = Join-Path $Results ($Matches[1] + ".txt"); $fs = [IO.File]::Create("$out.tmp"); $c.Request.InputStream.CopyTo($fs); $fs.Close()
    Move-Item -Force "$out.tmp" $out; $c.Response.Close(); continue
  }
  if ($p -eq '/') { $p = '/index.html' }
  if ($p.StartsWith('/__test/')) { $f = Join-Path $TestRoot $p.Substring(8) } else { $f = Join-Path $Root $p.TrimStart('/') }
  if (Test-Path $f -PathType Leaf) {
    $b = [IO.File]::ReadAllBytes($f)
    $ext = [IO.Path]::GetExtension($f)
    $c.Response.ContentType = $(if ($types[$ext]) { $types[$ext] } else { 'application/octet-stream' })
    $c.Response.OutputStream.Write($b, 0, $b.Length)
  } else { $c.Response.StatusCode = 404 }
  $c.Response.Close()
}
