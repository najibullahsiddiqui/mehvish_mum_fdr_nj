$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)
node --env-file=.env --import tsx scripts/local-current-backup-restore.ts restore
