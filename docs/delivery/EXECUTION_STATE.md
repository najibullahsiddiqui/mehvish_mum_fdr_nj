# CP2-00 execution state · HOLD · 2026-12-12

Current task is foundation verification. CP2-01 remains closed. Last locally verified implementation is 36be141118505faa92b4a60051b33f96aa195a95. Previous green GitHub main is e56c7965eec76b506e4e832761851ba7ee8a9268. Baseline 2e8823f0363585f10dc12dd83b690a7692cdad12 was red. Verify the enclosing documentation SHA and its push CI on resume.

[Validation and risk register](../reports/CP2-00_FOUNDATION_VALIDATION.md) records implementation, review, remediation, tests and rollback. F01–04 fixes include reference race isolation, Qwen and custom upload parity, dispatch holds, atomic upload claim, leased polling and transactional replacement. F07 restricts downloads. Local lint passed with four warnings, typecheck and build passed, 146 tests passed, both Chromium and both database checks passed. No paid or public activity.

## Continuation

1. Read AGENTS.md, D11, tracker and [handoff](../reports/CP2-00_HANDOFF.md). Fetch origin main, verify exact SHA, open PRs and Actions jobs. Inspect any new delta before editing. Remain on main.
2. Use the saved cloud startup instructions with loopback PostgreSQL 16 on 55432, disposable cp2_sql, mock LLM and all external flags false. Never run migrate deploy on the raw SQL fixture. Once the Prisma checksum host is accessible, run native migrate deploy on a fresh isolated database. CI has independently tested clean deploy.
3. Repeat npm ci, Prisma generation and validation, lint, typecheck, tests, build and git diff --check. Start the local production build on 3131. With NODE_PATH=/workspace/tools/node_modules run node scripts/reference-races.mjs, node scripts/cloud-db-check.mjs, node scripts/cloud-smoke.mjs and npx tsx scripts/cloud-poll-check.ts in that order. Each poll check needs a fresh smoke shot. Preserve user changes to generated tracked files.
4. The offline service replay through mock analytics passed. Next executable task is F06 full UI replay using isolated media, including reference selection and stale revisions. Test process restart after a provider response and before recording the job ID. Keep real external adapters disabled. F05 is blocked. The owner confirmed no backup is available. It needs an authorized sanitized representative DB backup and matching media for isolated upgrade and restore. Never use production.
5. Finish F07 security checks, F08 evidence, F09 independent exact-SHA review and F10 owner acceptance. No release until all gates close.
