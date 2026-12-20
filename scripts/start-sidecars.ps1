$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo

function Import-LocalEnv($path) {
  if (-not (Test-Path $path)) { return }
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

Import-LocalEnv ".env"

$storage = $env:CREATORPILOT_STORAGE_ROOT
if (-not $storage) { throw "CREATORPILOT_STORAGE_ROOT is not set." }
if (-not (Test-Path (Join-Path $storage ".creatorpilot-storage"))) {
  throw "External CreatorPilot storage marker was not found at $storage."
}

$python = Join-Path $storage "runtimes\python\venv\Scripts\python.exe"
if (-not (Test-Path $python)) { throw "Python runtime venv was not found." }
if (-not $env:KOKORO_MODEL_DIR) { $env:KOKORO_MODEL_DIR = Join-Path $storage "models\tts\kokoro" }
if (-not $env:HF_HOME) { $env:HF_HOME = Join-Path $storage "models\huggingface" }
if (-not $env:HF_HUB_CACHE) { $env:HF_HUB_CACHE = Join-Path $storage "models\huggingface\hub" }
if (-not $env:TORCH_HOME) { $env:TORCH_HOME = Join-Path $storage "models\torch" }

$logDir = Join-Path $storage "logs"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

function Start-Sidecar($name, $script, $port) {
  $listening = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  if ($listening) {
    Write-Host "$name already listening on $port"
    return
  }
  $out = Join-Path $logDir "$name.out.log"
  $err = Join-Path $logDir "$name.err.log"
  Start-Process -FilePath $python -ArgumentList $script -WorkingDirectory $repo -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err
  Write-Host "Started $name on port $port"
}

Start-Sidecar "kokoro" (Join-Path $repo "scripts\sidecars\kokoro_server.py") 8880
Start-Sidecar "align" (Join-Path $repo "scripts\sidecars\align_server.py") 8091
if ($env:LOCAL_IMAGE_ENABLED -eq "true") {
  # Loads the OpenVINO model on first request and unloads it after LOCAL_IMAGE_IDLE_SEC.
  Start-Sidecar "image" (Join-Path $repo "scripts\sidecars\image_server.py") 8092
}
