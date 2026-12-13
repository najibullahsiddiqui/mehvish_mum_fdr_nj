# CP2-00 execution state · HOLD · 2026-12-13

Current task is foundation verification. CP2-01 remains closed. Last locally verified implementation is 36be141118505faa92b4a60051b33f96aa195a95. Previous green GitHub main is e56c7965eec76b506e4e832761851ba7ee8a9268. Baseline 2e8823f0363585f10dc12dd83b690a7692cdad12 was red. Verify the enclosing documentation SHA and its push CI on resume.

[Validation and risk register](../reports/CP2-00_FOUNDATION_VALIDATION.md) records implementation, review, remediation, tests and rollback. F01–04 fixes include reference race isolation, Qwen and custom upload parity, dispatch holds, atomic upload claim, leased polling and transactional replacement. F07 restricts downloads. Local lint passed with four warnings, typecheck and build passed, 146 tests passed, both Chromium and both database checks passed. No paid or public activity.

## Continuation

1. Read AGENTS.md, D11, tracker and [handoff](../reports/CP2-00_HANDOFF.md). Fetch origin main, verify exact SHA, open PRs and Actions jobs. Inspect any new delta before editing. Remain on main.
2. Use the saved cloud startup instructions with loopback PostgreSQL 16 on 55432, disposable cp2_sql, mock LLM and all external flags false. Never run migrate deploy on the raw SQL fixture. Once the Prisma checksum host is accessible, run native migrate deploy on a fresh isolated database. CI has independently tested clean deploy.
3. Repeat npm ci, Prisma generation and validation, lint, typecheck, tests, build and git diff --check. Start the local production build on 3131. With NODE_PATH=/workspace/tools/node_modules run node scripts/reference-races.mjs, node scripts/cloud-db-check.mjs, node scripts/cloud-smoke.mjs and npx tsx scripts/cloud-poll-check.ts in that order. Each poll check needs a fresh smoke shot. Preserve user changes to generated tracked files.
4. The offline service replay through mock analytics passed. Next executable task is F06 full UI replay using isolated media, including reference selection and stale revisions. Test process restart after a provider response and before recording the job ID. Keep real external adapters disabled. F05 is blocked. The owner confirmed no backup is available. It needs an authorized sanitized representative DB backup and matching media for isolated upgrade and restore. Never use production.
5. Finish F07 security checks, F08 evidence, F09 independent exact-SHA review and F10 owner acceptance. No release until all gates close.


## Latest direct-main work · 13 December

Scheduled engineering execution is paused at the owner's request; continue in the active ChatGPT conversation, directly on main. No Codex/Dot dependency. Starting revision dd3332b; application revision 9d7bfc59ce6ff4567059efb9744f8e64e0fb50b0. Final approval/upload and image/video claim fixes passed full CI at 457abd5 and 6b4dfa6 respectively (149 and 152 tests). Media containment and MIME fixes at 9d7bfc5: PASS; 162 tests passed in 44 files. See [validation report](../reports/CP2-00_FOUNDATION_VALIDATION.md) for exact CI links and the corrected intermediate lint failure. The earlier 146-test result is historical. Verify the enclosing documentation SHA and its CI on resume.

Next implementable tasks: F04 actual process-kill/restart and unknown outcome recovery; address orphan media and render/release concurrency; F06 full offline browser replay (existing browser scripts require Playwright/Chromium and isolated test environment); F07 residual provider/file/authorization boundaries; F08 final evidence. F05 representative restore still blocked. F09 independent review and F10 formal owner acceptance required before CP2-01. No paid, GPU, public or deployment activity authorized.


## Latest direct-main execution · 13 December 2026 · CP2-00 F04/F07

Current integrated application SHA: [39d489e23254f298131038941ce246edcaae108c](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/commit/39d489e23254f298131038941ce246edcaae108c). Added a conservative orphan-media recovery utility in code commit [a7602058353ef0b7388f99a67e9e6c6991504f70](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/commit/a7602058353ef0b7388f99a67e9e6c6991504f70) and corrected the symlink regression assertion in 39d489e. Exact-SHA CI [49077473967](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49077473967) PASS: npm ci, Prisma generate/validate/migrate deploy, lint, typecheck, 166 tests in 45 files, and production build.

New utility: `src/lib/media/orphan-cleanup.ts`, `src/lib/media/orphan-cleanup.test.ts`, `scripts/prune-orphan-media.ts`, and package command `media:prune-orphans`. It only scans `MEDIA_ROOT/random-rooms`, protects every path in the MediaAsset localPath set, ignores symlinks, requires a 24-hour minimum grace period and defaults to dry-run. Apply requires `--apply --confirm-offline`, an offline app/worker and zero active generation jobs. **No cleanup was actually run against a real media root.** The CI fixtures use temporary synthetic files.

The first candidate CI run [49077326968](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49077326968) caught a flawed test expectation about Node removing symlinks; correction is preserved in history and the exact corrected SHA is green. A separate local clone/test was unavailable because this execution environment cannot resolve github.com; CI is the actual verification evidence.

Next: F04 process-kill/restart and ambiguous provider outcome reconciliation; F06 full isolated browser replay; F07 remaining access/provider boundaries; F08 evidence; F09 independent exact-SHA review; F10 explicit owner acceptance. F05 remains blocked pending authorized sanitized representative DB + matching media backup. CP2-00 HOLD; CP2-01 remains closed. No provider/GPU/paid calls, deployment or public publishing.
