# Engineering commands

Run these from the repository root. On PowerShell, do not chain commands with `&&`.

Prisma CLI loads `.env`. `tsx` entry scripts load unset keys from `.env` through `src/lib/env/load-local-env.ts`. Existing process environment values win.

## Daily use

Apply migrations first, as in [docs/LOCAL_USER_MANUAL.md](../LOCAL_USER_MANUAL.md):

```powershell
npx prisma migrate deploy
npm run local:start
```

`npm run local:start` loads `.env` and `.creatorpilot/machine.json`, checks PostgreSQL, FFmpeg, and Windows speech, then starts the app and worker at `http://localhost:3132` with `npm.cmd`. It does not apply migrations. If `LLM_PROVIDER` is still unset after loading `.env`, the launcher sets it to `mock`. Stop the printed process IDs when finished.

New workstation: `npm run local:setup`. Hardware: `npm run local:hardware`. Storage init/validate: `npm run local:storage:init`, `npm run local:storage:validate`. Model discovery: `npm run local:models`. See [docs/WORKSTATION_MIGRATION_GUIDE.md](../WORKSTATION_MIGRATION_GUIDE.md).

Manual alternative:

```powershell
npx prisma migrate deploy
npm run dev -- -p 3132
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

## Database and media

```powershell
npx prisma generate
npx prisma migrate deploy
npm run db:seed
npm run local:backup
npm run local:restore
```

`npm run local:backup` dumps `creatorpilot` and copies `outputs`. `npm run local:restore` restores that dump into disposable `cp2_local_restore`. Neither command drops `creatorpilot`.

## Do not run by default

Paid provider calls, model downloads, restore into `creatorpilot`, and any publish command.
