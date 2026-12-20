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
```

Local Random Rooms keyframe check. This creates one real `READY` keyframe for a shot without one (or the given shot), and renders a motion clip into a scratch folder. It approves nothing:

```powershell
npx tsx scripts/verify-local-keyframe.ts - <scratchDir>
```

Run a test folder with `npm test -- src/lib/random-rooms`. On this machine `npx vitest run <folder>` can fail on startup.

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
