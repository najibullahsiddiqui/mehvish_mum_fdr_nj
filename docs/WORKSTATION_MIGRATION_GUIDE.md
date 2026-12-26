# Workstation migration guide

CreatorPilot stays a private local studio. This guide moves the existing project to another Windows laptop and reconnects portable storage. It does not publish, deploy, or push to GitHub.

The GitHub repository `https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj` is public. Do not push private development commits there. Use a Git bundle on the external drive, or make the repository private and explicitly authorize a code-only push.

## What stays on each laptop

- Application source
- `node_modules` installed from the lockfile
- Local PostgreSQL data directory
- Machine-specific `.env` and `.creatorpilot/machine.json`

Do not copy `node_modules`, Python virtualenvs, or a running PostgreSQL data directory between laptops.

## What can live on the external drive

```
CreatorPilot-Storage/
  .creatorpilot-storage
  models/
  media/
  outputs/
  cache/
  backups/
  workflows/
  manifests/
  logs/
```

The drive letter may change. Reconnect by path. CreatorPilot identifies the volume by the `.creatorpilot-storage` marker, not by `D:` or `E:`.

External disk capacity is storage. It is not RAM or VRAM.

## Current workstation transfer package

1. Stop `npm run local:start` and wait for the worker to finish.
2. Run `npm run local:backup`.
3. Copy `local-backups/current` and, if used, the marked storage root to the external drive.
4. Copy the Git bundle from `local-backups/transfer/` if you are not using a private remote.
5. Eject the drive only after writes finish.

## New laptop setup

1. Install Node.js, PostgreSQL 18, FFmpeg, and Git.
2. Restore the Git bundle onto `main`:

```powershell
git clone <path-to-creatorpilot-main.bundle> creatorpilot
Set-Location creatorpilot
git checkout main
```
3. Copy `.env.example` to `.env` and set the new local `DATABASE_URL`. Do not reuse another machine's secrets blindly; create a local database user.
4. Connect the external drive and note its current path.
5. Run:

```powershell
npm run local:setup
```

6. If you are restoring existing work:

```powershell
npm run local:restore
```

`local:restore` writes only to disposable `cp2_local_restore`. It never drops `creatorpilot`. Restoring into a new empty `creatorpilot` on the destination laptop requires a separate explicit owner decision. Copy `local-backups/current` from the external drive into the new clone before restore. Keep PostgreSQL's live data directory on the new laptop's local disk.

7. Initialize or reconnect storage. The current drive letter can be anything. CreatorPilot looks for `.creatorpilot-storage`.

```powershell
npx tsx scripts/storage-admin.ts init <path-to-CreatorPilot-Storage>
npm run local:storage:validate
```

Machine-specific paths are stored in `.creatorpilot/machine.json`. Those storage keys override `.env` on that laptop. Leave media on the existing `outputs` folder until you explicitly choose to use the external drive for media. The dashboard checkbox does that without moving files. Preview remap before applying path updates.

8. If old absolute media paths moved, preview remapping:

```powershell
npm run local:storage:remap
```

Apply only after the preview looks right:

```powershell
npx tsx scripts/storage-admin.ts remap --apply
```

9. Start daily use:

```powershell
npm run local:start
```

## Runtime model paths

When a marked storage root is connected, CreatorPilot sets these official runtime variables for the app process if they are unset:

- `OLLAMA_MODELS` → `<storage>/models/ollama`
- `HF_HOME` → `<storage>/cache/huggingface`
- `HF_HUB_CACHE` → `<storage>/cache/huggingface/hub`
- `TORCH_HOME` → `<storage>/cache/torch`

Ollama on Windows still needs `OLLAMA_MODELS` in the user environment if the Ollama tray app, not CreatorPilot, loads the models. Restart Ollama after changing that user variable.

ComfyUI model folders are configured with `extra_model_paths.yaml`, not an invented environment variable. A generated example is written to `<storage>/workflows/comfyui/extra_model_paths.yaml.example`.

## If the drive is disconnected

The dashboard shows a warning. Generation and rendering stop. Database records stay. CreatorPilot does not silently write large files to `C:`. Planning, health, and other non-media screens remain available.

## Model installation

No model download is authorized by this guide. After the new laptop is assessed:

```powershell
npm run local:hardware
npm run local:models
```

A catalogued or downloaded model is not operational until inference is verified.

## Daily commands

```powershell
npm run local:start
npm run local:backup
npm run local:hardware
npm run local:storage:validate
```
