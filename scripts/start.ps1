# Starts the web site and the background worker, then opens the site in the browser.
# Used by the desktop shortcut. Safe to run again: if the site is already up, it only opens the browser.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
$env:NEXT_TELEMETRY_DISABLED = '1'
$url = 'http://localhost:3000'

function Test-Site {
  try { (Invoke-WebRequest "$url/api/health" -UseBasicParsing -TimeoutSec 3).StatusCode -eq 200 } catch { $false }
}

if (-not (Test-Site)) {
  if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    Write-Host 'Node.js is not installed. Install Node.js LTS and try again.' -ForegroundColor Red
    Read-Host 'Press Enter to close'
    exit 1
  }
  if (-not (Test-Path (Join-Path $root 'node_modules'))) {
    Write-Host 'First run: installing packages...'
    npm ci
  }
  if (-not (Test-Path (Join-Path $root '.env'))) {
    Copy-Item (Join-Path $root '.env.example') (Join-Path $root '.env')
  }
  if (-not (Test-Path (Join-Path $root 'data\app.db'))) {
    Write-Host 'First run: creating the database...'
    npm run setup
  }
  if (-not (Test-Path (Join-Path $root '.next\BUILD_ID'))) {
    Write-Host 'First run: building the site (a few minutes)...'
    npm run build
    if ($LASTEXITCODE) { Read-Host 'Build failed. Press Enter to close'; exit 1 }
  }

  Write-Host 'Starting the site and the background worker...'
  Start-Process powershell -WorkingDirectory $root -WindowStyle Minimized -ArgumentList @(
    '-NoExit', '-Command', "`$host.UI.RawUI.WindowTitle = 'Zakup monitor - site (close to stop)'; npm start")
  Start-Process powershell -WorkingDirectory $root -WindowStyle Minimized -ArgumentList @(
    '-NoExit', '-Command', "`$host.UI.RawUI.WindowTitle = 'Zakup monitor - worker (close to stop)'; npm run worker")

  for ($i = 0; $i -lt 60 -and -not (Test-Site); $i++) { Start-Sleep -Seconds 2 }
  if (-not (Test-Site)) {
    Write-Host 'The site did not start. Open the minimized "Zakup monitor - site" window to see the error.' -ForegroundColor Red
    Read-Host 'Press Enter to close'
    exit 1
  }
}

Start-Process $url
