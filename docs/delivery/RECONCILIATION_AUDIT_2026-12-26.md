# Controlled reconciliation: audit and plan (Phases 0 to 3)

Date: 2026-12-26. Status: **waiting for owner approval. No application code has been changed.**

## 1. Git checkpoint and commit comparison

| Baseline | Commit | Verified |
|---|---|---|
| A, creative production | `aefb693` (2026-12-20) | exists, ancestor of `main` |
| B, portable infrastructure | `43618bb` (2026-12-26 13:29) | exists, ancestor of `main` |
| C, latest main | `2aab726` (2026-12-26 13:48) | equals `main` and `origin/main` |

- Merge base of A and B: `655b61c`. A has 20 commits after it, B has 7. `main` has 18 commits after A.
- Working tree was clean. `2aab726` adds only `scripts/tmp-script.ts` (a debugging script, no secrets) and `tsconfig.tsbuildinfo` to the merge commit `9a46da0`.
- Recovery: local tag `recovery/pre-controlled-reconcile-2026-12-26`; bundle `backups/creatorpilot-2aab726.bundle` on the storage volume (`git bundle verify` passed, complete history, SHA-256 `bcb275ced806ed1e320a91d223697390fa9f77b01d8e9c3951e82756598093c0`). The two database dumps beside it list 49 tables each (listing only, not restore-tested).
- Fresh checkout: `C:\Najeeb\Workspace\mehvish_mum_fdr_nj_recon` (6 MB, at `2aab726`). The old workspace is untouched.
- The GitHub repository is public.

**What changed since A.** The creative engine (`src/lib/creative`, live EDL, image sidecar) is essentially intact. Code changes in those areas come from B's merge plus 12 lines in `edit/live.ts`. The larger additions since A are the explainer engine (added, then removed) and the Content Studio.

**What the merge dropped from B.** `standard-render.ts` kept the A-side version: B's encoder (`edit/encode-edl.ts`, now unused by any caller) and its resource-manager calls in that renderer were not carried over. B's backup script called `backupRoot()` and `mediaRoot()`, which it never defined, so the A-side script was kept.

## 2. Hardware

| Item | Detected |
|---|---|
| Machine, OS | Dell Latitude 7420, Windows 11 Pro 10.0.22631 |
| CPU | i5-1135G7, 4 cores, 8 threads |
| GPU | Intel Iris Xe (integrated), driver 32.0.101.7088 |
| VRAM | No dedicated VRAM of practical size; shared with system RAM. WMI reports 2048 MB adapter RAM |
| RAM | 15.7 GB total, 2.1 GB free with the app, sidecars and IDE running |
| CUDA | none |
| OpenVINO | 2026.5.1, devices CPU and GPU |
| Torch | 2.16.0 CPU only |
| ONNX Runtime | 1.32.0, CPU only (no DirectML provider) |
| Node, npm | 22.22.0, 10.9.4 |
| Python | 3.12.10 in the storage venvs; 3.10.3 on PATH |
| Other | FFmpeg and FFprobe 9.1, PostgreSQL 15 (running), Ollama 0.40.25, no ComfyUI |

## 3. Storage

| Volume | Health | Free | Notes |
|---|---|---|---|
| C: internal NVMe | Healthy (dirty bit not readable without admin) | 10.1 of 235.6 GB | holds the repo and PostgreSQL |
| D: Seagate One Touch, USB, password, exFAT | Healthy, not dirty | 1055 of 1863 GB | storage root with `.creatorpilot-storage` |

- Disk errors in the last 7 days are three `disk/51` entries from 2026-12-20 (the sleep incident). `FOUND.000` to `FOUND.002` hold chkdsk fragments.
- Storage root: models 5.26 GB, runtimes 1.42 GB, media 0.60 GB, cache 3.36 GB (OpenVINO 3.10, pip 0.26).
- Generated media has **one copy**, on the external drive.
- 51 media-asset paths and 26 render paths in the database all resolve.

## 4. Model inventory

Status ladder: downloaded, configured, compatible, loadable, inference verified, production verified. **No model is production verified** (no video has owner approval as publish-worthy).

| Model | Size | Highest status reached |
|---|---|---|
| Ollama `qwen2.5:3b` | 1.9 GB | inference verified today |
| Ollama `nomic-embed-text` | 274 MB | configured; inference last verified 2026-12-20 |
| LCM Dreamshaper v7 int8 OpenVINO (SD 1.5 class) | 2.14 GB incl. 1.16 GB safety checker | inference verified today (GPU) |
| CLIP ViT-B/32 quantized ONNX | 147 MB | inference verified today |
| U2-Net | 168 MB | inference verified today |
| Kokoro v1.0 and voices | 337 MB | inference verified today |
| faster-whisper base | 138 MB | inference verified today |
| Piper: 3 English, 2 Hindi voices | 301 MB | configured (`PIPER_BIN`); not run today (test files from 2026-12-20) |
| Windows speech voices | OS | listed by the health check |
| ComfyUI, Diffusers, video models | none | ComfyUI env keys exist, nothing installed |

The model registry table (`AiModelRecord`) is empty. Character and room references are in media: Rex and Glitch candidates, **none marked primary**.

## 5. Runtimes and services

| Service | Port | State at audit |
|---|---|---|
| Next.js dev server | 3132 | running (450 MB) |
| Kokoro | 8880 | healthy (658 MB) |
| Alignment | 8091 | healthy, measured timing |
| Image, CLIP, layers | 8092 | healthy, GPU, model not loaded |
| Ollama | 11434 | running, no model resident |
| PostgreSQL | 5432 | running; schema valid; 19 migrations, up to date |
| Workflow worker | none | stopped for this audit |

Build, typecheck, lint and tests were **not** rerun on the fresh checkout (Phase 5). Earlier today on the same code: typecheck and build passed; 413 tests passed, 11 skipped, 1 failed (`orphan-cleanup`, Windows junction).

## 6. Reconciliation matrix

| Module | Decision | Reason |
|---|---|---|
| `creative/writer`, `hooks`, `script-check` | KEEP | primary script path |
| `creative/storyboard`, `image-qc`, `captions`, `timeline` | KEEP | primary shot, image and caption path |
| `creative/produce.ts` | REFACTOR | make it the one pipeline: resumable steps, long form and 16:9, research input, progress, storage guard |
| `creative/gate.ts` | REFACTOR | too lenient (defect 4) |
| `edit/edl.ts`, `edit/live.ts` | KEEP | the one renderer |
| `image/`, image sidecar (LCM, CLIP, U2-Net) | KEEP | |
| `tts/`, `voice/`, alignment | KEEP | |
| `quality/measure`, `verify-media`, `gates` | REFACTOR | approval must include the creative result |
| Media library, publishing pack, `export/` | KEEP | add the creative status |
| `random-rooms/` references and episode records | KEEP | |
| Random Rooms render paths (render service, review script) | REFACTOR | route through the primary pipeline |
| `studio/research.ts`, `ground.ts`, `dialogue.ts` | KEEP, move into the creative path | topic discovery, sources, grounding |
| `studio/pipeline.ts`, `service.ts`, API, `/studio` pages | REFACTOR | keep the UI, steps, pause, retry and scene regeneration; call the creative engine |
| `studio/write.ts`, `direct.ts`, `assets.ts`, `render.ts`, `quality.ts`, `captions.ts` | RETIRE after the merge above | second production engine |
| `scripts/render/stickfigure.py`, stick, infographic and puppet styles | ISOLATE as experimental, off the production UI | not cinematic |
| `production/standard-render.ts` (gradient slides) | RETIRE from the UI, then decide on removal | third path; slides are not scenes |
| `edit/encode-edl.ts`, `edit/compile.ts`, templates, `assets/motion-render.ts`, `creative-benchmark.ts` | RETIRE | unused or benchmark only; motion cards |
| `storage/` (config, guard, remap, health, init), `storage-admin.ts` | KEEP, wire in | |
| `hardware/assess.ts` | REFACTOR | wrong DirectML claim, motion-card advice |
| `ai/studio-readiness.ts` | REFACTOR | hardcodes Iris Xe |
| `resources/manager.ts` and `runtime/resource-manager.ts` | REFACTOR into one | two managers |
| `models/registry`, `catalog`, `benchmark` | KEEP, wire in | |
| `research/wikipedia.ts`, `director/`, experiments | KEEP; merge the two Wikipedia clients | |
| Launchers and `setup-workstation.ps1` | REFACTOR | cache paths disagree (defect 10) |
| Prisma schema and migrations | KEEP | no migration planned |

## 7. Defects

P0, block a publish-worthy video or risk wrong status:

1. Several production paths: creative engine, Content Studio, standard render, Random Rooms renderers, unused encoder. The Content Studio is a second engine built on 2026-12-26.
2. The dashboard does not run the creative engine; `produceCreativeVideo` is reachable only from `scripts/produce-creative.ts`.
3. Studio **Approve** checks technical QC only (`studio/service.ts`). Export approval (`verify-media.ts`) does not read the creative gate. 4 of 10 studio reports are technical pass, creative fail.
4. The creative gate passed videos with visible faults: one scored 4.9 with a repeated line, an unsupported claim and drifting faces. The studio image check passed an unrelated portrait in a volcano video.
5. The creative engine is 9:16 only (512x768 stills, 1080x1920 captions) with short word budgets: no long form.
6. Writing is the weakest link: `qwen2.5:3b` often fails grounding, so studio narration falls back to source sentences.

P1, reliability:

7. Studio and creative engine never call the storage disconnect guard.
8. Two resource managers; the studio uses neither.
9. `/api/local/models` returns "Cannot read properties of undefined (reading 'upsert')". Likely a Prisma client older than the merge in the running dev server; not confirmed (that GET writes rows, so it was not retried).
10. `start-local.ps1` defaults Hugging Face and Torch caches to `cache\`, `start-sidecars.ps1` to `models\`. On a new machine this can download models twice.
11. `BACKUP_ROOT` is on C: (10 GB free); media has no second copy.
12. Model registry is empty and no provider reads it.

P2:

13. Hardware assessment says DirectML is available (it is not for ONNX) and recommends motion cards.
14. Iris Xe is hardcoded in `studio-readiness.ts` and `hardware-recheck.ts`.
15. Python venvs hold absolute paths, so moving to another workstation needs a rebuild.
16. Known failing Windows junction test.

## 8. Plan (after approval), in order

1. **Truthful status.** Approval requires technical and creative pass plus human review; library shows both.
2. **One pipeline.** Split `produce.ts` into workflow steps; point the existing Studio UI at it; bring over research, grounding, pause, retry and scene regeneration; take stick, infographic and puppet out of production.
3. **Safety and infrastructure.** One resource manager, storage guard everywhere, registry filled from disk, launcher cache paths aligned, hardware text from detection.
4. **Creative quality.** Stricter gate (repetition, unsupported claims, relevance threshold, identity drift), long form and 16:9.
5. **Verify** (Phase 5) on the fresh checkout; no database migration.
6. **Benchmark plan** (Phase 6), run only with authorization: image time and quality at two sizes and step counts; identity consistency with references (img2img, composite); 1.5B/3B versus a 7B writer on fixed topics; voice comparison; end-to-end time and peak RAM. About 12 s per 512x768 picture was observed today on the GPU.
7. **One cinematic video**, reviewed by the owner before any scaling.

**Motion limit.** Genuine AI image-to-video or character animation is not practical on this laptop (integrated GPU, 16 GB shared RAM). Camera moves and parallax over stills are what it can do, and they will be labelled as that. Real motion needs a machine with a suitable discrete GPU, owned or rented (rented is paid and needs authorization).

## 9. Changes that need owner approval

1. Start Phase 4 with the matrix above.
2. Remove stick, infographic and puppet styles from the production UI (code kept, isolated).
3. Delete the unused B encoder, old compiler, templates and motion cards (or keep them isolated).
4. Stricter approval: existing unapproved media stays unapproved; old approvals are not changed.
5. Stills with camera motion as the accepted form of the first cinematic video, or a different machine.
6. Any model download (for example a 7B writer, about 4.7 GB).
7. Any generation benchmark, including on the integrated GPU.
8. Any push, and any database migration (none planned).
9. A second copy of the media on another drive.
10. Primary reference images for Rex and Glitch (a creative choice).
