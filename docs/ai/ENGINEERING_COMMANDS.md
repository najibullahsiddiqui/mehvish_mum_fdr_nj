# Engineering commands

Run these from the repository root. On PowerShell, do not chain commands with `&&`.

Prisma CLI loads `.env`. `tsx` entry scripts load unset keys from `.env` through `src/lib/env/load-local-env.ts`. Existing process environment values win.

## Daily use

Connect the external CreatorPilot storage volume first. Apply migrations, then start:

```powershell
npx prisma migrate deploy
npm run local:start
```

`npm run local:start` loads `.env`, checks PostgreSQL, FFmpeg, Windows speech, and `CREATORPILOT_STORAGE_ROOT`, starts Kokoro and alignment sidecars when the external Python runtime is present, then starts the app and worker at `http://localhost:3132`. It launches Next with `npm exec -- next dev -p 3132`. It does not apply migrations. If `LLM_PROVIDER` is still unset after loading `.env`, the launcher sets it to `mock`. Stop the printed process IDs when finished.

Sidecars only. The image sidecar starts only when `.env` sets `LOCAL_IMAGE_ENABLED=true`. Its first request after a cold cache compiles GPU kernels (about 200 s once). Later cold loads take about 30 s and warm images about 10 s at 512x896:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-sidecars.ps1
```

Restart one sidecar after changing its code (stops whatever listens on its port, then starts it in the same mode):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-sidecars.ps1 -Restart image
```

Storage is on `D:` again (repaired 2026-12-26); `CREATORPILOT_WRITE_ROOT` is commented out in `.env`. Set it only while `D:` is unhealthy, so logs, caches and new media go elsewhere. Logs: `D:/CreatorPilot-Storage/logs`.

Watch generated videos: `http://localhost:3132/library` (player, folder, path, download, ZIP, creative report, storyboard, script, publishing pack, character looks).

Creative workflow (real local providers; never publishes). Each run writes a project, a script version, an EDL row, a render row and these files in the render folder: `final.mp4`, `script.md`, `storyboard.json`, `edl.json`, `quality-report.json` (technical), `creative-report.json` (creative gate), `publishing-pack.json`, `captions.ass/.srt`, `manifest.json`, `shots/` (every attempt):

```powershell
npx tsx scripts/produce-creative.ts story
npx tsx scripts/produce-creative.ts curiosity
npx tsx scripts/produce-creative.ts random-rooms
npx tsx scripts/produce-creative.ts custom story-thriller "<topic>" "<direction>"
```

A story run takes about 15 to 25 minutes on this laptop (most of it image generation and checks). It needs Ollama, Kokoro, alignment and the image sidecar (with the CLIP model under `C:/CreatorPilot-Staging/models/clip`).

Manual alternative:

```powershell
npx prisma migrate deploy
npm exec -- next dev -p 3132
npm run workflow:run
```

## Checks

```powershell
npm run lint
npm run typecheck
npx prisma validate
npx prisma migrate deploy
npm test
npm run build
```

`npm test` skips database race tests unless `DATABASE_URL` points at loopback database `cp2_sql`. Local isolated run:

```powershell
npx tsx scripts/ensure-cp2-sql.ts
npx tsx scripts/migrate-cp2-sql.ts
npm run test:db
```

Do not point those race tests at `creatorpilot` on this machine.

Measured QC on a real render. This clones the project and its latest genuine script into a new `[QC verify]` project, renders it, and prints the measured checks. The source project and its media are not touched:

```powershell
npx tsx scripts/qc-verify-render.ts <projectId> short
npx tsx scripts/qc-verify-render.ts --measure <path-to-final.mp4>
npx tsx scripts/qc-verify-render.ts --in-place <projectId> short   # renders the project itself for owner review, as the Render button does
```

Live EDL smoke test on existing pictures and voices (no database writes):

```powershell
npx tsx scripts/verify-live-edl.ts <folder with image-N.png and voice-N.wav> <scratchDir>
```

Random Rooms review draft (reference candidates, reference-guided keyframes, re-voiced lines, then a watermarked keyframe animatic in the episode `review` folder). It approves nothing and creates no clip or final asset. `--skip-generation` only re-cuts the animatic:

```powershell
npx tsx scripts/produce-random-rooms-review.ts RR_EP_0002
```

While the `D:` volume needs repair (see `docs/ai/KNOWN_ISSUES.md`), point new media at the internal staging root for these commands only. In Git Bash:

```bash
MEDIA_ROOT="C:/CreatorPilot-Staging/media" CREATORPILOT_STORAGE_ROOT="C:/CreatorPilot-Staging" npx tsx scripts/qc-verify-render.ts --in-place <projectId> short
```

The image sidecar must then run with `CREATORPILOT_STORAGE_ROOT=C:/CreatorPilot-Staging`, `LOCAL_IMAGE_MODEL_DIR=D:/CreatorPilot-Storage/models/image/lcm-dreamshaper-v7-int8-ov` (read only) and `LOCAL_IMAGE_CACHE_DIR=C:/CreatorPilot-Staging/cache/openvino`, or it refuses input paths outside its storage root.

Local Random Rooms keyframe check. This creates one real `READY` keyframe for a shot without one (or the given shot), and renders a motion clip into a scratch folder. It approves nothing:

```powershell
npx tsx scripts/verify-local-keyframe.ts - <scratchDir>
```

Run the suite with `npm test`. Vitest sometimes fails every file at startup on this machine; re-run plain `npm test` (see `docs/ai/KNOWN_ISSUES.md`).

Embedding smoke:

```powershell
npx tsx scripts/verify-embeddings.ts
```

## Database and media

```powershell
npx prisma generate
npx prisma migrate deploy
npm run db:seed
npm run local:backup
npm run local:restore
```

`npm run local:backup` dumps `creatorpilot` and copies media. Backup files go to `BACKUP_ROOT` when that key is set. `npm run local:restore` restores that dump into disposable `cp2_local_restore`. Neither command drops `creatorpilot`. PostgreSQL client binaries are resolved by `scripts/pg-bin.ts`.

## Do not run by default

Paid provider calls, restore into `creatorpilot`, and any publish command. Model downloads need owner authorization. This workstation already has authorized local Ollama, Kokoro, Piper, and Whisper weights on external storage.

## Explainer videos (code-drawn)

```
npx tsx scripts/produce-explainer.ts content/explainers/<id>.json --stills   # contact sheet only
npx tsx scripts/produce-explainer.ts content/explainers/<id>.json            # needs Kokoro sidecar
```

Explainer Studio: `npm run dev -- -p 3132`, then `http://localhost:3132/studio`. Script rules only: `npx tsx scripts/produce-explainer.ts <script.json> --check`. Outputs: `MEDIA_ROOT/explainers/<id>/` (`final.mp4`, `short.mp4`, `thumbnail.png`, `description.txt`, `quality.json`).

Voice and pace samples (needs the Kokoro sidecar): `npx tsx scripts/produce-explainer.ts content/explainers/<id>.json --audition` writes mp3 files to `<MEDIA_ROOT>/explainers/<id>/audition/`.
Script fields `voice`, `speed` (default 0.95), `pause` (seconds after each scene, default 0.35) and `say` (respellings used only for speech; captions keep the written words).
