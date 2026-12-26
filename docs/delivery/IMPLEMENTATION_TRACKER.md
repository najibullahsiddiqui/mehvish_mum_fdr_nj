# Implementation tracker
Project CP2-SCOPE-1.0 | 2026-12-13 | Source of truth for phase status

## Portable workstation architecture · 20 December 2026 (not owner-accepted)

Evidence is from this workstation after adding storage, hardware, model registry, and resource-manager code. No phase is marked owner-accepted. No model was downloaded. No push was made.

- Hardware profile `integrated_gpu`. Iris Xe, 0 dedicated VRAM, 15.7 GB RAM, about 9.8 GB free on `C:`.
- Storage validate kept existing `outputs` media. No external root configured.
- `npm test`: 296 passed, 11 skipped. `cp2_sql`: 9 passed. Typecheck PASS. Lint 7 warnings. Build PASS.
- Dashboard storage panel loaded. Windows speech capability benchmark verified. Mock LLM stayed labeled.
- Transfer path: local commits plus a Git bundle. Public GitHub push is not authorized.
- Confirm HEAD with `git rev-parse HEAD`. Recreate and verify `local-backups/transfer/creatorpilot-main.bundle` after the latest local commit.

| Phase | Status | Evidence / next action |
|---|---|---|
| CP2-00 | CONDITIONALLY ACCEPTED | 2026-12-13 · SHA `11ced8cd87213038720add9a7746dd7506818618` · [acceptance report](../reports/CP2-00_ACCEPTANCE_REPORT.md) · not fully reviewed while F09 is open |
| CP2-01 | DONE | `02624a6` · [CI 49138309913](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49138309913). Direct ids require the owning channel. Login stays deferred under CP2-D13. Encrypted credentials stay on CP2-07. Random Rooms stays shared until CP2-05. |
| CP2-02 | DONE | Versioned channel policy and memory. Rollback copies an earlier version forward. Prompt context is reproducible, drops another channel's notes, and treats hostile text as data. |
| CP2-03 | IN_PROGRESS | Produce worker ran research, script, Windows speech render, quality, upload pack, and export. Run `cmxs3e62n0001estkbkwbacnu` was interrupted during render, restarted, retried, and completed with one script, one render, one brief, one pack, and one handoff. Pause, resume, cancel, and retry were recorded in `outputs/verification/workflow-recovery.json`. |
| CP2-04 | IN_PROGRESS | Manual, import, history, fixture, and optional allowlisted RSS discovery are implemented. Quality profiles now refuse to treat mock text as high-quality or cinematic AI. A 2026-12-19 check found Ollama, Kokoro, Piper, and ComfyUI unavailable, `LLM_PROVIDER=mock`, and about 19.1 GB free on `C:`. A genuine AI short remains blocked pending an owner model decision. |
| CP2-05 | IN_PROGRESS | Spoken short `cmxs3hzy70000dktk6olvf3r4` is 40s, 720x1280, mean audio -19.7 dB. Spoken long `cmxs3hzyf0001dktk6j27ryf5` is 159s, 1280x720. Random Rooms `RR-LOCAL-2` is 24s, 1080x1920, approved, with characters Glitch and Rex. Hindi speech is unavailable because no Hindi voice is installed. |
| CP2-06 | IN_PROGRESS | Server quality passed the spoken short and long renders. A `local-tone` render is rejected. Uploaded status still requires the stored server report. |
| CP2-07 | IN_PROGRESS | Reels, Shorts, and long-form ZIP packages were written for the spoken renders. Random Rooms `RR-LOCAL-2` has a local export ZIP. Nothing was published. |
| CP2-08 | IN_PROGRESS | Analytics snapshots and approvals persist in PostgreSQL. Missing metrics stay unavailable. Policy still changes only after human approval. |
| CP2-09 | IN_PROGRESS | `npm run local:start` checks PostgreSQL, FFmpeg, and Windows speech. Backup of `creatorpilot` restored into disposable `cp2_local_restore` with matching counts `projects=11, episodes=2, renders=9` and 321 media checksums. `creatorpilot` was not dropped. |

## Agent handover · 20 December 2026 (not owner-accepted)

Cursor stopped at `655b61c` after the workstation AI setup. Claude Code resumed from a clean tree. Baseline: typecheck PASS, `npm test` 278 passed, 11 skipped. Live resume plan, installed models, failed attempts, and next action are in [docs/HANDOVER.md](../HANDOVER.md). Measured QC on render `cmxvdsrh00008wcyzrcnbvdmb` failed silence (8 boundary gaps), freeze (static slides), and loudness (-25.5 LUFS). Fix is CP2-06 work in progress.

Batch 1 (CP2-05/CP2-06): measured QC now passes on genuine renders. Short `cmxvjmoi70000xoyzp1oc3m2m` -14.7 LUFS and long `cmxvjos9a0000noyz84dmulp0` -14.8 LUFS, 148 s, with black, silence, and freeze at 0. Karaoke ASS captions are burned for measured timing. Two probe bugs were fixed: silence ran as a video filter, and loudness was parsed from the wrong stream. `npm test` 298 passed, 11 skipped. Not owner-accepted.

Batch 2 (CP2-04/CP2-05): local AI image generation is active through an OpenVINO sidecar on the Iris Xe iGPU, model `OpenVINO/LCM_Dreamshaper_v7-int8-ov` (MIT) on `D:`. QC copy `cmxvk95x9000050yz6lx38mbm` used 6 AI scene pictures and passed every measured check. Manifests record each picture as `ai-generated` with model, seed, and prompt. Export metadata adds a synthetic-content disclosure. `npm test` 314 passed, 11 skipped. Build PASS. Not owner-accepted.

Batch 3 (CP2-05): Random Rooms `MEDIA_GENERATION_PROVIDER=openvino-local`. Keyframes come from the local image sidecar under the existing shot lock and job claim. Shot clips are labeled FFmpeg keyframe motion, not image-to-video. One real `READY` keyframe exists for `RR_EP_0002` and awaits owner review. Fixed voice jobs recorded as `local-speech`, which the lease reaper never matched. `npm test` 321 passed, 11 skipped; `cp2_sql` 9 passed. Not owner-accepted.

Session 2 (CP2-04/05/06/09, 2026-12-20): read-only `chkdsk D:` found file, directory and volume-bitmap corruption (0 bad sectors); new media now goes to `C:/CreatorPilot-Staging` until the owner repairs the volume, and CreatorPilot data is backed up and checksum-verified on `C:`. Every render now runs through a validated, persisted live EDL (`src/lib/edit/live.ts`): camera moves, cuts and crossfades, hook punch-in, titles, progress bar, original procedural music ducked under the voice, whoosh and impact effects, captions and two-pass loudness. Narration speed adapts per scene. Random Rooms keyframes are reference-guided (plate, U2-Net cutout composite, img2img) from local reference candidates; nothing is approved automatically. Review deliverables: 49.6 s short render `cmxvmy499000108yzmh2egold` (all measured checks PASS, -14.3 LUFS, EDL `cmxvmy3zu000008yzijblkbk4`) and a watermarked `RR_EP_0002` review animatic (15.3 s, all measured checks PASS). `npm test` 353 passed, 11 skipped; lint 0 errors; build PASS. Not owner-accepted.

Session 3 (CP2-04/05/06/09, 2026-12-20): media library with in-app player, folder, path, download, ZIP, status and playback checks (`09c8292`). Reusable creative workflow and creative quality gate in `src/lib/creative/` (styles, script validation, hooks, writer, storyboard, CLIP image checks, parallax, grade, mood score, styled captions, gate with evidence and corrections). One real story run: technical PASS, creative gate FAIL (4.3/5), reviewed and used to fix the workflow. `D:` became unreadable after sleep at 19:19; repair blocked (no verified backup possible); model-dependent work stopped. `npm test` 379 passed, 11 skipped; lint 0 errors; build PASS. Not owner-accepted.

## Creative-intelligence implementation · 19 December 2026 evening (not owner-accepted)

Evidence is from this workstation after wiring the EDL render path, measured QC, Creative Director produce, and labeled local benchmarks. HEAD remains `f268e43`. No phase is marked owner-accepted. Mock LLM was not presented as genuine AI.

| ID | Status | Evidence |
|---|---|---|
| P0-1 Real LLM roles | PARTIAL | Produce uses draft/critic/final role logging. `.env` remains `LLM_PROVIDER=mock`. Ollama was unavailable. Genuine generation stays blocked. |
| P0-2 Retention script engine | DONE (local) | Existing beat/critic/rewrite/lint pipeline remains; workflow persists drafts and critiques. Heuristic critic is used when the provider is mock. |
| P0-3 Word-timed captions | PARTIAL | Standard renders write ASS karaoke files labeled `approximate`. Measured alignment still needs `LOCAL_ALIGN_URL`. |
| P0-4 EDL compiler | DONE (local, standard path) | `standard-render.ts` persists `EditDecisionList` and encodes through `encode-edl.ts`. Random Rooms still concatenates clips, then loudness-normalizes. |
| P0-5 Voice router | DONE (local) | Windows speech remains the fallback. Kokoro/Piper were unavailable. Hindi still fails closed. |
| P0-6 Measured QC | DONE (local, benchmark files) | Educational short measured -14.5 LUFS, peak -1.2 dBTP, silence/freeze/black passed. Produce now fails if measured checks fail. |
| P0-7 Rights + motion cards | PARTIAL | Original motion-card PNGs/SVGs are rendered locally. Pexels stays disabled. |
| P0-8 Analytics CSV | DONE (local) | Dashboard CSV import added on top of existing persistent importer. |
| P0-9 Originality guard | PARTIAL | Produce checks topic originality. Embeddings still fall back to bag-of-words without Ollama. |
| P1-1 Viral intelligence | PARTIAL | Director scoring uses Wikipedia pageviews when fetch succeeds; missing demand stays unavailable. Dashboard plan on 2026-12-19 showed measured demand 75 after resolving `Procrastination`. No virality claim. |
| P1-2 Channel brain | PARTIAL | Approved lessons and similar scripts are injected into script prompts. |
| P1-3 Creative Director UI | PARTIAL | Plan and Produce locally actions, modes, mock banner. Local UI plan extracted `why humans procrastinate` and stayed labeled mock. |
| P1-4 RR consistency | PARTIAL | `RR-LOCAL-2` now has local reference plates, locked seeds, and typed Windows voice profiles. Not a generated character model. |
| P1-5 Experiments | PARTIAL | Dashboard save verified locally: `Hook pattern test · draft`. |
| P1-6 Hook/title/thumb variants | PARTIAL | Variants stored on director plans and benchmark scripts. |
| P2/P3 premium | BLOCKED / optional | Iris Xe, no NVIDIA, ~10.0 GB free. Ken Burns remains the local motion path. Paid adapters stay off. |

Benchmark files: `outputs/verification/creative-benchmark-2026-12-19.json`. Checks after the topic-extraction fix: typecheck PASS; lint 7 warnings; `npm test` 286 passed / 11 skipped; `cp2_sql` 9 passed; build PASS.

## Local verification · 19 December 2026 (not owner-accepted)

Evidence is from this workstation on 2026-12-19 against the working tree after the knowledge-reconciliation changes. Historical 18 December counts below are unchanged. No phase is marked owner-accepted.

- `npm run typecheck` PASS
- `npm run lint` PASS with 7 warnings and 0 errors
- `npx prisma validate` PASS
- `npm test`: 278 passed, 11 skipped
- Isolated `cp2_sql` tests: 9 passed
- `npm run build` PASS, with 4 Turbopack filesystem-tracing warnings
- `npm run local:start` first failed because `Start-Process npm` is not a Win32 application. After switching the launcher to `npm.cmd`, health reported database, FFmpeg, Windows speech, and mock LLM.
- Produce workflow `cmxuop8cp0001xktkenukt55e` completed for project `cmxuop7vl0000xktkiml3mk90`. Render was 720x1280 H.264, 65s, `windows-speech`. Server quality `passed=true`. Measured probes reported silence and freeze failures.
- Manual export ZIP existed, 2,271,281 bytes, metadata `published: false`.
- `npm run local:backup` dumped `creatorpilot`. `npm run local:restore` restored disposable `cp2_local_restore` with `projects=12, episodes=2, renders=12` and 432 media files. `creatorpilot` was preserved.
- Phases CP2-03 through CP2-09 stay `IN_PROGRESS`. Technical verification is not owner acceptance.

## Independent review traceability · 18 December 2026 (local working tree, not owner-accepted)

Evidence is from the current local repo and Vitest/typecheck/build runs on this workstation (2026-12-18): 277 tests passed, 11 skipped; `npm run build` PASS; migration `20261218130000_cp2_creative_layer` applied to `creatorpilot`. No phase marked owner-accepted.

| ID | Status | Evidence |
|---|---|---|
| P0-1 Real LLM roles | PARTIAL | `src/lib/ai/llm-roles.ts`, `resolveLLMProviderId` defaults to Ollama when `OLLAMA_MODEL` is set; mock banner in `CreatorDashboard` and Creative Director API; genuine generation blocked without Ollama on this PC |
| P0-2 Retention script engine | DONE (local) | `src/lib/script/*`, workflow persists `ScriptDraft` / `ScriptCritique`, Vitest `lints.test.ts`, `critic.test.ts` |
| P0-3 Word-timed captions | PARTIAL | `src/lib/captions/ass.ts`, `align.ts`; approximate default; measured only with optional `LOCAL_ALIGN_URL` |
| P0-4 EDL compiler | DONE (local, 2026-12-20) | Live executor `src/lib/edit/live.ts` renders standard projects and Random Rooms episodes from a validated EDL; EDL persisted to `EditDecisionList` and `edl.json`; `compile.ts` retired. Not owner-accepted |
| P0-5 Voice router | DONE (local) | `src/lib/voice/router.ts`, `synthesize.ts` delegates; Windows speech fallback; Hindi fails closed |
| P0-6 Measured QC | PARTIAL | `src/lib/quality/measure.ts` integrated in `verify-media.ts`; loudness/black/silence/freeze probes when FFmpeg runs |
| P0-7 Rights + motion cards | PARTIAL | `AssetLicense` model, `assets/license.ts`, `motion-cards.ts` SVG snapshots; stock/Pexels adapter not enabled |
| P0-8 Analytics CSV | DONE (local) | Prisma `PerformanceImport`, `analytics/csv-import.ts`, persistent `learning.ts` already on Prisma |
| P0-9 Originality guard | PARTIAL | `brain/originality.ts`, bag-of-words + optional Ollama embed; thresholds 0.88/0.93 with owner override field |
| P1-1 Viral intelligence | PARTIAL | `scoring/opportunity.ts` separates measured/derived/judged; no live trend APIs |
| P1-2 Channel brain | PARTIAL | `brain/retrieval.ts`, `KnowledgeItem` table; approved-lesson retrieval only |
| P1-3 Creative Director UI | PARTIAL | `director/plan.ts`, dashboard panel, `POST /api/channels/[id]/director` |
| P1-4 RR consistency | PARTIAL | `random-rooms/consistency-pack.ts` audits reference sheets / seed / voice profile |
| P1-5 Experiments | PARTIAL | `analytics/experiments.ts`, `ContentExperiment` model |
| P1-6 Hook/title/thumb variants | PARTIAL | `script/variants.ts` |
| P2-1..P2-4 premium/hybrid | BLOCKED | `premium/adapters.ts` lists disabled adapters with owner approval sizes |
| P3-1..P3-3 | BLOCKED | Same registry; paid/cloud off by default |

Historical tracker entries below this section are unchanged.

## CP2-00 · 12 December 2026

D11 supersedes D09. #12, #11, #13 and #14 merged. No open PRs at inspection. The earlier 3cdeffc audit remains a hold. Scope, design baseline, safety flags, dependency refresh and historical documentation are present. The November workstation is unavailable, so unpublished parity remains unknown. The merged ReferenceManager regression has been repaired. See the [validation report](../reports/CP2-00_FOUNDATION_VALIDATION.md) for F01–F08 evidence and residual risks. No phase accepted.

[Risk register and branch evidence](../reports/CP2-00_CHECKPOINT.md) · [Execution and independent acceptance instructions](../reports/CP2-00_HANDOFF.md)

| Open ID | Lead | Exit evidence |
|---|---|---|
| F01 | Engineering | Repair duplicate imports and effect regression. Green integrated lint, typecheck, tests, build and CI. |
| F02 | Engineering | Qwen and custom template payload isolation, RunPod parity and missing-input service negatives. |
| F03 | Engineering | Owner-switch and mutation race tests, including delayed failures and stale actions. |
| F04 | Engineering | Uncertain job outcomes survive retries, lease expiry and restart without duplicate spend. Verify publication fail-closed behavior offline. |
| F05 | Data/QA | Disposable clean migration plus synthetic representative integrity, matching synthetic media, and dump/restore onto a second disposable database (CP2-D12). Sanitized production backup restore is deferred to CP2-09. |
| F06 | QA | Browser regression stays on fixtures. External services read a base URL from the environment and stay disabled until the owner sets a localhost URL. |
| F07 | Engineering/security | Login and public publishing are deferred by CP2-D13. File containment, headers, and the mutation-origin check remain. |
| F08 | Engineering | Update feature evidence and recovery record with exact SHAs, CI, failures, skips and residual risks. |
| F09 | Product Owner | PASS for `11ced8cd87213038720add9a7746dd7506818618`, reviewed by the owner on 2026-12-13. The implementing agent did not issue this verdict. |
| F10 | Product Owner | Recorded 2026-12-13. Conditional acceptance of `11ced8cd87213038720add9a7746dd7506818618` with the risks named in the acceptance report. This is not a full review. |

Full channel auth, autonomous scheduler, budget ledger, platform adapters and pilot remain in their roadmap phases. Verify containment now. Do not implement later phases to close foundation.


### 13 December remediation checkpoint

F04 final approval/upload and competing image/video claims now have CI-backed fixes (149 then 152 passing tests). F07 canonical file containment and safe media response types implemented, CI: PASS; 162 tests passed in 44 files. Remaining tasks and exact SHAs in [validation report](../reports/CP2-00_FOUNDATION_VALIDATION.md). No gate or phase accepted. Automation paused per owner; direct-main engineering continues in the active conversation.


### 13 December direct-main continuation · F04/F07

Added [orphan-media recovery tooling](../reports/CP2-00_FOUNDATION_VALIDATION.md#13-december-2026--orphan-media-recovery-utility) after tracing the provider download → filesystem write → asset transaction interruption window. Utility is conservative and manual: generated subtree only, DB-referenced paths protected, symlinks skipped, 24h grace, dry-run default, explicit offline apply and active-generation guard. Exact integrated SHA 39d489e23254f298131038941ce246edcaae108c; CI [49077473967](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49077473967) PASS, 166 tests / 45 files. This improves orphan handling but is not proof of process-kill recovery. F04 remains open. F06 full browser replay, F07 remaining security controls, F08 final evidence, F09 independent audit and F10 owner acceptance remain open. F05 representative restore remains blocked; CP2-01 closed.


### 13 December F04/F06 CI integration update

F04 media durability improved: atomic write/promotion, stable job output path across lease retry, and per-generation TTS filename preserves the prior voice asset. F04 offline poll check simulates a leftover output from an interrupted worker, then retries the same job and asserts stable path, one persisted asset and no duplicate file. It is a simulated restart boundary, not a real process-kill test.

F06 browser and DB checks are now part of push CI: seeded disposable PostgreSQL, pinned Playwright 1.66.0/Chromium in ephemeral runner, production Next server, ReferenceManager Remove/Make-primary/Upload race browser cases, cloud smoke UI + mock research + persisted reload + draft stage gate + export + negative release gates, DB uniqueness checks and offline poll/release/analytics fixture. Exact main SHA c37b3b99dd789ed4f6a19918e24e48759b47606a; [CI 49078781232](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49078781232) PASS; 170 tests pass, 5 skipped, 45 test files pass, 2 skipped. F06 materially improved but complete UI-driven voice/keyframe/video/render/release and live media remain unverified. F04 actual OS process restart and unknown provider outcome remain open. F05 backup blocked; F07, F08, F09, F10 open. No phase accepted.


### 13 December · final current-main CI checkpoint

Latest main [c37edafbc360ab06860a68943dc49839baa3d20f](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/commit/c37edafbc360ab06860a68943dc49839baa3d20f); exact-SHA [CI 49079465599](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49079465599) PASS. Full pipeline now includes disposable PostgreSQL 16 password-auth DB, clean Prisma migration and seed, lint/typecheck, 170 passed/5 skipped unit tests, pinned Playwright 1.66.0 + Chromium, production server, ReferenceManager browser races, cloud smoke that creates episode in UI and verifies persisted reload + stage gating, DB constraint checks and offline poll/release/analytics integration. No live provider or public publishing.

F04 has atomic media promotion, stable per-job output paths, voice-generation-specific file names, orphan dry-run cleanup and a restart-boundary fixture. F06 browser + DB smoke is CI-backed; full UI-driven media pipeline and live media/publish remain open. F07 remains partial. F05 sanitized representative restore is blocked; F09 independent audit and F10 owner acceptance remain mandatory. No phase accepted; CP2-00 HOLD.


### 13 December · planning workflow browser replay extended

Latest main SHA [61833204ab60f922048fce4f158425dfcc650743](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/commit/61833204ab60f922048fce4f158425dfcc650743); exact-SHA [CI 49080212475](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49080212475) PASS. Cloud smoke now creates episode, scene, shot and dialogue via actual browser UI forms, waits for each success notice, confirms PostgreSQL persistence through GET API, reloads and verifies persisted stage gating. ReferenceManager race harness, DB constraints and offline poll/release fixture also pass. 170 tests pass/5 skipped; 45 files pass/2 skipped. F06 still does not verify actual UI voice/image/video generation, FFmpeg render, final review and full release/analytics; no live provider/publish. F04 real process kill and unknown external outcome remain open. F05 restore blocker, F07 security work, F09 independent audit and F10 owner acceptance remain. CP2-00 HOLD.


### 13 December · persisted stage transition browser assertions

Latest main [caac7265d147e582c4f9577676add3618a4b81a0](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/commit/caac7265d147e582c4f9577676add3618a4b81a0), exact-SHA [CI 49080796409](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49080796409) PASS. Chromium smoke now reloads UI after persisted episode status transitions and asserts PLANNED→Voice unlocked, REVIEW→Review unlocked, APPROVED→Publish unlocked/Analyze locked, then resets test episode to DRAFT. 170 tests pass/5 skipped; 45 files pass/2 skipped. F06 is stronger CI-backed planning UI coverage but remains partial for full media production/release UI. F04 real process-kill and unknown external outcome, F05 sanitized restore, F07 remaining security, F09 independent audit and F10 owner acceptance remain open. CP2-00 HOLD.


### 13 December · F07 baseline response headers

Added CSP, X-Frame-Options DENY, nosniff, strict-origin referrer policy, DNS prefetch off and restrictive Permissions-Policy in Next.js response headers. Chromium smoke asserts actual headers and the full workflow runs successfully under CSP. Main SHA 57a1e3072e817f763a3344692d44b5e254f23ffc; [CI 49081094608](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49081094608) PASS. Defense-in-depth only; authentication/authorization, encrypted secret store, rotation, network egress and remaining F07 controls are open. Not public-ready.


### 13 December · F04 process-kill boundary and F07 mutation origin

Image submission now has an OS-level crash seam: a child process is SIGKILLed after a local ComfyUI fixture accepts the job and before the provider ID is stored. The stale reaper marks `SUBMISSION_UNCERTAIN`, a retry does not submit again, and manual reconciliation can attach the known ID. That fixture is [0e7d9ebccc119ad618d765bcd0e27a07c5e21e35](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/commit/0e7d9ebccc119ad618d765bcd0e27a07c5e21e35), [CI 49088576066](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49088576066) PASS. [ffe8387433efe98deb99e5e67edba9700df8baab](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/commit/ffe8387433efe98deb99e5e67edba9700df8baab) calls the crash hook once. This is not a live provider outcome and does not cover the video submit path.

API mutations now reject a foreign `Origin` or a cross-site `Sec-Fetch-Site`. The comparison uses the request `Host`, after an internal Next URL mismatch rejected same-origin studio saves ([failed CI 49090949697](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49090949697)). Corrected main [9c68fc2412e3440bb3da33c2990cfbd46aa2e9de](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/commit/9c68fc2412e3440bb3da33c2990cfbd46aa2e9de), [CI 49091492887](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49091492887) PASS: 178 tests passed, 5 skipped; Chromium smoke, DB checks, offline poll and the process-kill fixture passed. Requests that omit `Origin` are still allowed for local non-browser clients. Authentication, authorization, secrets, egress, rate limits and audit remain open. CP2-00 HOLD. CP2-01 closed.


### 13 December · F04 video crash boundary and render promotion

Video submission now uses the same crash seam as image submission. The offline fixture SIGKILLs a video child after the local ComfyUI fixture accepts one prompt and before the provider ID is stored. The reaper marks `SUBMISSION_UNCERTAIN`, and a second video submit does not call the provider again. Render jobs take an episode row lock, write job-specific concat and subtitle files, and promote a partial MP4 to the final path only after FFmpeg exits. Main [e0f58b9e4707d91c31264ca596df8432811db7ce](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/commit/e0f58b9e4707d91c31264ca596df8432811db7ce), [CI 49098366530](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49098366530) PASS: 180 tests passed, 5 skipped, including the image and video SIGKILL fixture. This is still a local fixture, not a live provider. A killed upload that never stored a YouTube video ID remains stuck in `UPLOADING`. Voice has no crash hook. CP2-00 HOLD. CP2-01 closed.


### 13 December · CP2-D12 synthetic validation and conditional acceptance policy

Owner decision [CP2-D12](DECISION_REGISTER.md) changes the live F05, F09 and F10 rows above. Older paragraphs that call F05 blocked are historical. Synthetic dump/restore evidence is in the [acceptance report](../reports/CP2-00_ACCEPTANCE_REPORT.md). Uncertain YouTube uploads can be reconciled offline. The voice crash hook is unit-tested and is not an OS kill in CI. F06 full media UI and F07 auth, secrets, egress, rate limits and audit remain open.


### 13 December · owner conditional acceptance

The Product Owner wrote, on 2026-12-13: "I conditionally accept CP2-00 at commit 11ced8cd87213038720add9a7746dd7506818618. Date: 2026-12-13. I accept these outstanding risks: synthetic F05 is not a production restore; F06 full media UI is open; F07 auth, secrets, egress, rate limits and audit are open; voice has no OS kill test; YouTube reconcile is offline; F09 is still required before I treat the phase as fully reviewed."

That SHA is the green main commit. [CI 49107841226](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49107841226) passed: 184 tests, 5 skipped, including the synthetic representative step. Earlier [CI 49107457613](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49107457613) failed and is fixed inside the accepted SHA. F09 is not done. The phase is not fully reviewed. CP2-01 is not started.

### 13 December · owner PASS, local-only scope, voice process kill

The owner wrote "11ced8c -- PASS, reviewed by me". Login and publishing are deferred under CP2-D13. External services stay on the URLs in `.env.example` and remain disabled until the owner sets a localhost URL. Voice now joins the CI process-kill fixture: a local speech server returns static audio, the child is SIGKILLed after the file is written, the lease sweep holds the job as `SUBMISSION_UNCERTAIN`, and a retry does not call the speech server again. The local database `cp2_f05_representative` was dumped and restored to `cp2_local_restore`, counts matched, and only the copy was dropped. No `outputs` media folder exists yet.

### 13 December · CP2-01 closed

The owner directed CP2-01 to be finished and marked done. The cockpit switches channels. Ideas, projects, research, scripts, thumbnails, upload packs, performance, and markdown export require the owning channel, and a direct id for another channel returns 404. Instagram and YouTube connect and revoke as labels, and a token or password on that request is rejected. Login and auth-negative tests remain deferred by CP2-D13. Verified external credentials remain CP2-R02 work for CP2-07. Random Rooms remains the shared CP2-05 studio. Closure commit `02624a6fe6b6f230a6eb85ffe1e0eb59a078f714`, [CI 49138309913](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49138309913) passed. This close does not replace the CP2-00 acceptance of `11ced8c`.

### 17 December · CP2-02 channel memory

Each channel keeps immutable policy versions. Saving the channel profile writes the next version when the fields change. Rollback copies an earlier version forward and restores the live profile. Memory notes are channel-scoped. Generation prompts receive that policy and memory as untrusted data. A note from another channel is omitted. The same policy and notes render the same context twice. Login stays deferred. CP2-03 is next.

### 18 December · CP2-05 production exit

Local FFmpeg generated original fixture clips and rendered a playable vertical short and a landscape long-form. Each output has a manifest with source checksums, original rights, and the local-ffmpeg provider. Random Rooms planning, stage-gate, production, and manifest tests passed. Paid render services stayed off.

### 18 December · closure verification

Default Vitest on `creatorpilot`: 266 passed, 11 skipped, 71 files passed, 3 files skipped. The earlier GitHub baseline of 266 passed and 6 skipped is historical. The current suite adds speech, Windows junction, and workflow tests. The 11 default skips are the two Windows file-symlink cases plus the database race files, which stay skipped unless `DATABASE_URL` points at loopback `cp2_sql`. Isolated `cp2_sql` run: 9 passed, 0 skipped, covering workflow compare-and-set, generation claim isolation, and release claim isolation. Windows directory junctions are tested in place of privileged file symlinks. Coverage was not disabled. Ollama is not installed. Hindi speech is not installed. Mock LLM remains labeled mock.