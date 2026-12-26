# Architecture

Verified against the local tree on 2026-12-20. Declared versions in `package.json` now match the lockfile-resolved versions for Next.js, Prisma, Zod, and Vitest. No packages were upgraded in this pass.

## Stack

| Piece               | Version / role                                                                                                                                                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Next.js             | 16.5.1, App Router. UI entry is `src/app/page.tsx`. Request guard is `src/proxy.ts` on `/api/:path*`.                                                                                                                           |
| React               | 19.2.7                                                                                                                                                                                                                          |
| TypeScript          | 6.0.3                                                                                                                                                                                                                           |
| Prisma              | 7.10.1 with `@prisma/client` 7.10.1 and `@prisma/adapter-pg` 7.10.1. Client output is `src/generated/prisma`. Import path is `@/generated/prisma/client`.                                                                       |
| PostgreSQL          | Local service `postgresql-x64-15` is running on this workstation. Application database is `creatorpilot`. `scripts/pg-bin.ts` searches PostgreSQL 18 through 14.                                                                |
| Vitest              | 4.1.12. Tests are `src/**/*.test.ts`.                                                                                                                                                                                           |
| Zod                 | 4.6.7                                                                                                                                                                                                                           |
| FFmpeg / FFprobe    | Local binaries. Resolver is `src/lib/render/ffmpeg-bin.ts`. `scripts/start-local.ps1` also searches WinGet Packages.                                                                                                            |
| Media root          | `MEDIA_ROOT`, default `outputs`. Optional `CREATORPILOT_STORAGE_ROOT` plus marker `.creatorpilot-storage`. See `src/lib/storage/` and `src/lib/media/storage.ts`. Gitignored with `.env`, `.creatorpilot`, and `local-backups`. |
| Hardware and models | `src/lib/hardware/assess.ts`, `src/lib/models/registry.ts`, `src/lib/resources/manager.ts`. External disk space is not RAM or VRAM.                                                                                             |
| Media root          | `MEDIA_ROOT`, default `outputs`. See `src/lib/media/storage.ts`. Gitignored with `.env` and `local-backups`.                                                                                                                    |
| External storage    | `CREATORPILOT_STORAGE_ROOT` with marker `.creatorpilot-storage`. Models, media, caches, backups, and Python/Piper runtimes live under that root. Drive letters are configuration, not source.                                   |

## Components

- **Cockpit.** `src/components/CreatorCockpit.tsx` hosts dashboard, Random Rooms, creator tools, accounts, channel brain, workflows, health, discovery, analytics, and Creative Director.
- **Channel brain.** Policy and memory live in `src/lib/channels/`. Retrieval of approved lessons is `src/lib/brain/retrieval.ts`.
- **Generation.** `src/lib/ai/generation-runner.ts` and `src/lib/ai/llm-roles.ts` call the LLM registry in `src/lib/providers/`. Retention script flow is `src/lib/script/pipeline.ts`.
- **Workflow.** Durable runs are `WorkflowRun` / `WorkflowStep`. The worker is `scripts/workflow-runner.ts` calling `src/lib/workflow/executor.ts`. Produce steps are research, script, render, quality, upload_pack, export.

- **Voice.** `src/lib/tts/synthesize.ts` calls `src/lib/voice/router.ts`. English tries Kokoro, Piper, then Windows speech. Hindi tries Indic Parler, Piper, then Windows speech and fails closed if no Hindi voice exists.
- # **Render.** Standard projects use `src/lib/production/standard-render.ts`, which builds a version 1 EDL, persists `EditDecisionList`, and encodes through `src/lib/edit/encode-edl.ts`. Random Rooms still concatenates shot clips in `src/lib/render/service.ts`, then applies loudness normalization. `compileEdlToFfmpeg` lives in `src/lib/edit/compile.ts` and never emits shell commands.
- **Voice.** `src/lib/tts/synthesize.ts` calls `src/lib/voice/router.ts`. English tries Kokoro, Piper, then Windows speech. Hindi tries Indic Parler, Piper, then Windows speech and fails closed if no Hindi voice exists. Local Kokoro HTTP sidecar: `scripts/sidecars/kokoro_server.py`.
- **Captions.** ASS writer is `src/lib/captions/`. Measured word times come from `LOCAL_ALIGN_URL` when `LOCAL_ALIGN_ENABLED=true`. Sidecar: `scripts/sidecars/align_server.py`.
- **Resources.** `src/lib/runtime/resource-manager.ts` checks free RAM, disk, and external storage before heavy jobs, unloads Ollama when needed, and appends benchmarks under the storage `logs` folder.
- **Render.** Standard projects use `src/lib/production/standard-render.ts`. Random Rooms uses `src/lib/render/service.ts`. Both call `buildRenderTimeline` in `src/lib/render/plan.ts`. `compileEdlToFfmpeg` exists only in `src/lib/edit/`.
- **Quality and export.** Server verification is `src/lib/quality/verify-media.ts`. Manual ZIP export is `src/lib/export/handoff.ts`. Export metadata records `published: false`. Schema field is `ExportHandoff.publishedUrl`.
- **Random Rooms.** Planning and production stay under `src/lib/random-rooms/` and `src/components/random-rooms/`.
- **Portable storage.** `src/lib/storage/` resolves media, model, cache, backup, and temp roots. A missing marked drive blocks generation and rendering and does not fall back to writing large files on `C:`.

## Data flow

1. The browser calls `src/app/api/**`.
2. `src/proxy.ts` rejects cross-origin mutations.
3. Route handlers validate input and call `src/lib`.
4. Prisma writes PostgreSQL through `src/lib/prisma.ts`. `tsx` workers load unset `.env` keys first through `src/lib/env/load-local-env.ts`.
5. Generated media is written under the media root.
6. The workflow worker claims queued runs and executes produce steps.
7. Export writes a local package. Publication stays a manual owner action.

## External boundaries

`.env.example` sets `LLM_PROVIDER=mock`, `ALLOW_PAID_AI=false`, and `ALLOW_CLOUD_AI=false`. This workstation `.env` sets `LLM_PROVIDER=ollama` and `OLLAMA_MODEL=qwen2.5:3b`. `resolveLLMProviderId` in `src/lib/providers/config.ts` uses an explicit `LLM_PROVIDER`, else mock in tests, else Ollama if `OLLAMA_MODEL` is set, else Claude if `CLAUDE_API_KEY` is set, else mock. If `LLM_PROVIDER` is unset and `CLAUDE_API_KEY` is set, paid and cloud flags default to allowed unless the env vars override them.

`CONTENT_QUALITY_PROFILE` defaults to `lightweight_local`. `high_quality_story` and `cinematic_random_rooms` refuse mock text. ComfyUI and RunPod stay optional. Premium adapters in `src/lib/premium/adapters.ts` are off by default. `lip_sync` and `kling` can enable only with paid flags and extra config.

Database design notes that predate this tree are in `docs/architecture/DATABASE_DESIGN.md`. Prefer `prisma/schema.prisma` when they disagree. Current schema has 19 migrations through `20261220010000_portable_storage_models`.
