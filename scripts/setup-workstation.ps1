$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)

Write-Host "CreatorPilot workstation setup"
Write-Host "This script does not download models, enable paid providers, or overwrite creatorpilot."

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "Node.js is required." }
if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) { throw "npm.cmd is required." }

Write-Host "Installing dependencies from the lockfile..."
npm.cmd ci
if ($LASTEXITCODE -ne 0) { npm.cmd install }

if (-not (Test-Path ".env")) {
  Copy-Item ".env.example" ".env"
  Write-Host "Created .env from .env.example. Set DATABASE_URL for the local creatorpilot database before continuing."
}

Write-Host "Assessing hardware..."
npx tsx scripts/storage-admin.ts hardware

if ($env:CREATORPILOT_STORAGE_ROOT) {
  Write-Host "Initializing or validating external storage..."
  npx tsx scripts/storage-admin.ts init $env:CREATORPILOT_STORAGE_ROOT
  npx tsx scripts/storage-admin.ts validate
} else {
  Write-Host "No CREATORPILOT_STORAGE_ROOT is set. Existing outputs stay in place."
}

Write-Host "Generating Prisma client and applying pending migrations to the configured local database..."
npx prisma generate
npx prisma migrate deploy

Write-Host "Discovering installed models. Downloaded models stay unverified until inference is tested."
npx tsx scripts/storage-admin.ts models

Write-Host "Setup checks finished. Start the studio with: npm run local:start"
Write-Host "Restore onto a new workstation only with an explicit dump restore. Never overwrite creatorpilot unless you authorize that separately."
