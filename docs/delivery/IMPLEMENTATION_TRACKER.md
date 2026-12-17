# Implementation tracker
Project CP2-SCOPE-1.0 | 2026-12-13 | Source of truth for phase status
| Phase | Status | Evidence / next action |
|---|---|---|
| CP2-00 | CONDITIONALLY ACCEPTED | 2026-12-13 · SHA `11ced8cd87213038720add9a7746dd7506818618` · [acceptance report](../reports/CP2-00_ACCEPTANCE_REPORT.md) · not fully reviewed while F09 is open |
| CP2-01 | DONE | `02624a6` · [CI 49138309913](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49138309913). Direct ids require the owning channel. Login stays deferred under CP2-D13. Encrypted credentials stay on CP2-07. Random Rooms stays shared until CP2-05. |
| CP2-02 | DONE | Versioned channel policy and memory. Rollback copies an earlier version forward. Prompt context is reproducible, drops another channel's notes, and treats hostile text as data. |
| CP2-03 | DONE | Browser close/restart, two-worker execution, atomic caps, unknown outcome, and pause/resume are covered. The default budget cap stays zero. `src/lib/workflow/store.db.test.ts` runs PostgreSQL compare-and-set on `cp2_sql`. Full local Vitest: 251 passed, 7 skipped. |
| CP2-04 | DONE | `b699c81ea4f337d87eabf88af1e3bb94e4b782df`. Manual and local-fixture adapters, channel-scoped source snapshots, ranking/dedup, and a grounded calendar. Exit tests passed: duplicate collapse, source restrictions, missing evidence blocks a factual claim. Channel discovery API refuses another channel's sources. No public fetch. |
| CP2-05 | DONE | Local FFmpeg fixture renders produced a playable 9:16 short and a 16:9 long-form. Each render wrote a manifest with original provenance. Random Rooms unit regression passed. Paid render stayed off. |
| CP2-06 | DONE | Project status `upload_pack` and `uploaded`, and `POST /api/generate/upload-pack`, call `evaluateQuality`. Corrupt, clipped, unsupported, and unlicensed fixtures block approval. Repair stays at two attempts. A changed revision id invalidates approval. A missing or failed quality report cannot produce `upload_pack`. Local Vitest quality and upload-pack route tests passed. No Instagram or YouTube publish. |
| CP2-07 | IN_PROGRESS | Local fixture adapters cover Instagram Reels, YouTube Shorts, and long-form. Concurrent and unknown-outcome tests passed, public publish is blocked with export, and adapters do not call platform APIs. Open exit bullet: official account eligibility. Authorized live smoke stays deferred by CP2-D13. |
| CP2-08 | DONE | Channel analytics stores a missing metric as unavailable, keeps an explicit 0, and applies the same snapshot id once. A policy version is written only after a person approves that exact proposal. Local Vitest passed missing-is-not-zero, repeat-sync, and unapproved-policy cases. No live platform sync. |
| CP2-09 | IN_PROGRESS | Local dump of `cp2_f05_representative` restored onto disposable `cp2_local_restore`; counts matched; `outputs` absent. Unauthorized and still required: production deploy, real production backup, production restore, and the pilot. See [local rehearsal](../reports/CP2-09_LOCAL_BACKUP_REHEARSAL.md). |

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

### 18 December · CP2-03, CP2-04, CP2-06, and CP2-08 slices

These commits are on origin/main. The tip at recording was `7562a6e8b60d2e05a3a9d5629e1c67261ce8591f`. Counts below are local Vitest results from the slice commits. CI for this tip is not recorded here.

`e840ce316809663f4d565b10bf2c3225125cf426` is a CP2-03 two-worker claim unit proof in `src/lib/workflow/store.test.ts`. `store.ts` is unchanged. Vitest 5 passed. CP2-03 stays IN_PROGRESS. This is not a live two-process database race.

`c6ec159adcd3bfc93f00d1fa70cdac21e76ec935` is the CP2-04 first slice: `src/lib/discovery/sources.ts` and `sources.test.ts`. Duplicate collapse, allowlist, ranking, untrusted source data, and an evidence block. Vitest 5 passed. Calendar and live adapters are not done. CP2-04 stays PLANNED.

`7562a6e8b60d2e05a3a9d5629e1c67261ce8591f` is the CP2-06 first slice: `src/lib/quality/gates.ts` and `gates.test.ts`. Fixture checks only, no ffprobe and no real media. Vitest 14 passed. CP2-06 stays PLANNED.

`33a37794fa60cc1f6aa2ca6de21ce91f1ae2868e` is the CP2-08 first slice: `src/lib/analytics/snapshots.ts` and `snapshots.test.ts`. A missing metric stays unavailable, an explicit 0 stays 0, sync is idempotent, and empty evidence blocks a proposal. Vitest 3 passed. No live platform sync. CP2-08 stays PLANNED.

CP2-05, CP2-07, and CP2-09 stay PLANNED. These slices are not exit gates.

### 18 December · CP2-03 exit

CP2-03 exit tests passed. A claimed run stays in the database after the browser closes, and a restarted worker reclaims it only after the lease expires. Two workers execute one claimed run once. Pause and resume hold, an unknown outcome is not reclaimed, and the zero default cap blocks paid work. Concurrent reservations cannot pass the cap.

### 18 December · CP2-06 approval and publish handoff

A project status change into `upload_pack` or `uploaded`, and upload pack generation, now run `evaluateQuality` before writing `upload_pack`. Corrupt, clipped, unsupported, and unlicensed fixtures block approval, repair stays at two attempts, and a changed revision id invalidates approval. A missing or failed quality report cannot produce `upload_pack`. Local Vitest passed those cases. This path does not publish to Instagram or YouTube. CP2-06 is DONE.

### 18 December · CP2-04 discovery exit

Permitted adapters accept manual input or the bundled local-desk fixture and do not fetch the public internet. Snapshots and calendar slots are stored per channel. Duplicate URLs collapse, disallowed hosts are dropped, and a factual claim or calendar slot without a usable source is blocked. Local Vitest passed the discovery library, store, and channel API tests.

### 18 December · CP2-08 exit gate

Channel analytics now stores normalized snapshots for a channel and writes a policy version only after a person approves that exact proposal. A missing metric stays unavailable and is not stored as zero. Syncing the same snapshot id does not add the counts again. Local Vitest passed those three cases. No live YouTube or Instagram call.

### 18 December · CP2-09 local backup rehearsal

Local rehearsal dumped `cp2_f05_representative` and restored it onto disposable `cp2_local_restore`. Counts, public tables, and unique/primary constraints matched. The `outputs` media folder is absent. `creatorpilot` was not the restore target. Production deploy, a real production backup, production restore, and the pilot remain unauthorized, so CP2-09 stays IN_PROGRESS.

### 18 December · CP2-07 fixture publishing

Local fixture adapters now publish Instagram Reels, YouTube Shorts, and YouTube long-form without a network call. The same attempt id is applied once, one concurrent attempt wins, and an unknown outcome stays blocked until offline reconciliation. Public publish is refused and returns an export package. Official account eligibility still needs verified external identity and scopes, so that exit bullet stays open and CP2-07 stays IN_PROGRESS. Authorized live smoke stays deferred by CP2-D13.

### 18 December · CP2-05 production exit

Local FFmpeg generated original fixture clips and rendered a playable vertical short and a landscape long-form. Each output has a manifest with source checksums, original rights, and the local-ffmpeg provider. Random Rooms planning, stage-gate, production, and manifest tests passed. Paid render services stayed off.
