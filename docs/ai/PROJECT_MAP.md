# Project map

Use this to find code. Do not treat it as a full file list.

## Entry points

| Entry | Path |
|---|---|
| Web UI | `src/app/page.tsx` → `src/components/CreatorCockpit.tsx` |
| Dashboard data | `src/lib/dashboard-data.ts` |
| Mutation origin guard | `src/proxy.ts` |
| API routes | `src/app/api/` |
| Dev server | `npm run dev` |
| Local launcher | `scripts/start-local.ps1` (`npm run local:start`) |
| AI sidecars | `scripts/start-sidecars.ps1`, `scripts/sidecars/kokoro_server.py`, `scripts/sidecars/align_server.py`, `scripts/sidecars/image_server.py` |
| Workflow worker | `scripts/workflow-runner.ts` (`npm run workflow:run`) |
| Generation job runner | `scripts/generation-runner.ts` (`npm run jobs:run`) |
| Prisma schema | `prisma/schema.prisma` |
| Seed | `prisma/seed.ts` |

## Source directories

| Path | Responsibility |
|---|---|
| `src/app/api/` | HTTP handlers |
| `src/components/` | Cockpit panels: dashboard, accounts, brain, workflows, health, discovery, analytics, Creative Director |
| `src/components/random-rooms/` | Random Rooms studios |
| `src/lib/ai/` | Generation runner, LLM roles, quality profiles, studio readiness |
| `src/lib/providers/` | Mock, Claude, Ollama, Qwen registry and guards |
| `src/lib/script/` | Beats, critic, rewrite, lints, variants |
| `src/lib/image/` | Local OpenVINO image client (text-to-image, img2img, composite), scene prompt builder with role-based shot language, frame-size helper |
| `src/lib/captions/` | ASS karaoke captions, caption line chunking, optional alignment |
| `src/lib/edit/` | EDL schema (`edl.ts`), live executor (`live.ts`), story edit decisions for standard renders (`story.ts`), episode edit decisions for Random Rooms (`episode.ts`), retired compiler (`compile.ts`, unwired) |
| `src/lib/voice/` and `src/lib/tts/` | Voice router, Windows / Kokoro speech, adaptive narration pacing (`voice/pacing.ts`) |
| `src/lib/production/` | Standard short and long render |
| `src/lib/render/` | FFmpeg plan, encode (two-pass loudness to -14 LUFS), narration edge trim and pause compression (`audio-trim.ts`), probe, Random Rooms render |
| `src/lib/quality/` | Gates, server media verification, measured probes (`measure.ts`: loudness, true peak, black, silence, freeze) |
| `src/lib/export/` | Manual export package and ZIP |
| `src/lib/workflow/` | Queue, lease, produce executor |
| `src/lib/discovery/` | Manual, import, history, fixture, optional RSS |
| `src/lib/analytics/` | Snapshots, learning, CSV import, experiments |
| `src/lib/brain/` | Originality, embeddings, lesson retrieval |
| `src/lib/director/` | Creative Director plan |
| `src/lib/scoring/` | Opportunity scoring |
| `src/lib/assets/` | License gate and motion cards |
| `src/lib/random-rooms/` | Series, episodes, generation safety, consistency audit, local character reference candidates (`local-references.ts`) |
| `src/lib/media/` | Media root, containment, atomic writes |
| `src/lib/channels/` | Channel policy and memory |
| `src/lib/premium/` | Premium adapter registry, off by default |
| `src/lib/runtime/` | Hardware-adaptive RAM, disk, storage checks, Ollama unload, and benchmark logging |
| `src/lib/research/`                 | Optional Wikipedia pageview signals                                                                    |
| `src/lib/storage/`                  | Portable storage root, marker, remap, health, runtime cache paths                                      |
| `src/lib/hardware/`                 | Hardware assessment and profile classification                                                         |
| `src/lib/models/`                   | Model catalog and persistent registry                                                                  |
| `src/lib/resources/`                | Sequential resource manager and Ollama unload                                                          |
| `src/lib/studio/` | Content Studio: research, script, storyboard, assets, render, quality |

## Shared utilities

- `src/lib/prisma.ts` — Prisma client. Falls back to a local URL if `DATABASE_URL` is unset. Do not rely on that fallback.
- `src/lib/api.ts` — JSON helpers used by routes.
- `src/lib/types.ts` — dashboard and API types.
- `src/lib/serializers.ts` — channel and project serialization.
- `src/lib/utils.ts` — `cn` and small UI helpers.
- `src/lib/http/mutation-origin.ts` — mutation origin decision used by `src/proxy.ts`.
- `src/lib/env/load-local-env.ts` — loads unset `.env` keys for `tsx` scripts.

## Scripts worth knowing

Backup: `npm run local:backup`. Restore onto disposable `cp2_local_restore`: `npm run local:restore`. Both call `scripts/local-current-backup-restore.ts` with `backup` or `restore`. Isolated DB tests: `scripts/ensure-cp2-sql.ts`, `scripts/migrate-cp2-sql.ts`, `scripts/test-cp2-sql.ts`. PostgreSQL binaries: `scripts/pg-bin.ts`. Windows speech helper: `scripts/windows-speech.ps1`. Hardware snapshot: `scripts/hardware-recheck.ts`. Embedding smoke: `scripts/verify-embeddings.ts`. Local Random Rooms produce helper: `scripts/produce-local-random-rooms.ts`. Measured QC check on a labeled project copy: `scripts/qc-verify-render.ts`. Local Random Rooms keyframe check: `scripts/verify-local-keyframe.ts`. Live EDL smoke test: `scripts/verify-live-edl.ts`. Random Rooms review draft (watermarked keyframe animatic): `scripts/produce-random-rooms-review.ts`. Shared push-in motion: `src/lib/render/ken-burns.ts`.

- Explainer videos: `src/lib/explainer/`, `scripts/render/stickfigure.py`, `scripts/produce-explainer.ts`, scripts in `content/explainers/`.
