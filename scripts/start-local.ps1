$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)

function Fail($message) {
  Write-Host "STARTUP FAILED: $message" -ForegroundColor Red
  exit 1
}

function Import-LocalEnv($path) {
  Get-Content $path | ForEach-Object {
    $line = $_.Trim()
    if (-not $line -or $line.StartsWith("#")) { return }
    $eq = $line.IndexOf("=")
    if ($eq -lt 1) { return }
    $key = $line.Substring(0, $eq).Trim()
    if (-not $key) { return }
    if (Test-Path "Env:$key") { return }
    $value = $line.Substring($eq + 1).Trim()
    if (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'"))) {
      $value = $value.Substring(1, $value.Length - 2)
    }
    Set-Item -Path "Env:$key" -Value $value
  }
}

if (-not (Test-Path ".env")) { Fail ".env is missing. Copy .env.example and set DATABASE_URL for the local creatorpilot database." }

Import-LocalEnv ".env"
if (Test-Path ".creatorpilot\machine.json") {
  $machine = Get-Content ".creatorpilot\machine.json" -Raw | ConvertFrom-Json
  $storageKeys = @(
    "CREATORPILOT_STORAGE_ROOT",
    "MODEL_STORAGE_ROOT",
    "MEDIA_ROOT",
    "OUTPUT_ROOT",
    "CACHE_ROOT",
    "BACKUP_ROOT",
    "TEMP_ROOT"
  )
  $machine.PSObject.Properties | ForEach-Object {
    if ($storageKeys -contains $_.Name -or -not (Test-Path "Env:$($_.Name)")) {
      Set-Item -Path "Env:$($_.Name)" -Value ([string]$_.Value)
    }
  }
}
if (-not $env:DATABASE_URL) { Fail "DATABASE_URL is not set in .env." }
if ($env:CREATORPILOT_STORAGE_ROOT) {
  $marker = Join-Path $env:CREATORPILOT_STORAGE_ROOT ".creatorpilot-storage"
  if (-not (Test-Path $marker)) {
    Write-Host "WARNING: External storage is disconnected or uninitialized: $($env:CREATORPILOT_STORAGE_ROOT)" -ForegroundColor Yellow
    Write-Host "Reconnect the drive or run npm run local:storage:init. Generation and rendering will stay blocked. Existing database records are preserved."
  } elseif (-not $env:OLLAMA_MODELS) {
    $env:OLLAMA_MODELS = Join-Path $env:CREATORPILOT_STORAGE_ROOT "models\ollama"
    $env:HF_HOME = Join-Path $env:CREATORPILOT_STORAGE_ROOT "cache\huggingface"
    $env:HF_HUB_CACHE = Join-Path $env:HF_HOME "hub"
    $env:TORCH_HOME = Join-Path $env:CREATORPILOT_STORAGE_ROOT "cache\torch"
  }
}

Write-Host "Checking PostgreSQL..."
$pg = Get-Service -Name "postgresql*" -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq "Running" }
if (-not $pg) { Fail "PostgreSQL is not running." }

Write-Host "Checking FFmpeg and FFprobe..."
$ffmpeg = Get-Command ffmpeg -ErrorAction SilentlyContinue
$ffprobe = Get-Command ffprobe -ErrorAction SilentlyContinue
if (-not $ffmpeg -or -not $ffprobe) {
  $wingetRoot = Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Packages"
  $found = Get-ChildItem $wingetRoot -Recurse -Filter "ffmpeg.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
  $probe = Get-ChildItem $wingetRoot -Recurse -Filter "ffprobe.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $found -or -not $probe) { Fail "FFmpeg or FFprobe was not found on PATH or in WinGet Packages." }
}

Write-Host "Checking external storage..."
if ($env:CREATORPILOT_STORAGE_ROOT -and -not (Test-Path (Join-Path $env:CREATORPILOT_STORAGE_ROOT ".creatorpilot-storage"))) {
  Fail "External CreatorPilot storage is not available at CREATORPILOT_STORAGE_ROOT."
}

Write-Host "Starting local AI sidecars when the runtime is present..."
$sidecar = Join-Path $PSScriptRoot "start-sidecars.ps1"
if (Test-Path $sidecar) {
  try { & powershell -NoProfile -ExecutionPolicy Bypass -File $sidecar } catch { Write-Host "Sidecar startup skipped: $_" }
}

Write-Host "Checking Windows speech voices..."
$voices = & powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\windows-speech.ps1" -Action list
if (-not $voices) { Fail "No Windows speech voices were found." }

$env:RENDER_ENABLED = "true"
if (-not $env:LLM_PROVIDER) { $env:LLM_PROVIDER = "mock" }

Write-Host "Starting CreatorPilot and the workflow worker..."
$npm = (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source
if (-not $npm) { Fail "npm.cmd was not found." }
$app = Start-Process -FilePath $npm -ArgumentList "exec","--","next","dev","-p","3132" -PassThru -NoNewWindow
$worker = Start-Process -FilePath $npm -ArgumentList "run","workflow:run" -PassThru -NoNewWindow

Start-Sleep -Seconds 8
try {
  $health = Invoke-RestMethod -Uri "http://localhost:3132/api/local/health" -TimeoutSec 20
  Write-Host ("Health: database={0} ffmpeg={1} speech={2} llm={3}" -f $health.data.database, $health.data.ffmpeg, $health.data.speech, $health.data.llmProvider)
} catch {
  Write-Host "Health endpoint is not ready yet. Open http://localhost:3132 after the Next.js server finishes starting."
}

Write-Host "CreatorPilot is starting at http://localhost:3132"
Write-Host "App PID $($app.Id). Worker PID $($worker.Id)."
Write-Host "To stop: close this window, or run Stop-Process -Id $($app.Id),$($worker.Id)"
Wait-Process -Id $app.Id
