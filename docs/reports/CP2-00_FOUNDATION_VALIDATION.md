# CP2-00 foundation acceptance report · 2026-12-12

**HOLD.** No authorization to start CP2-01 or to expose the app. See [execution state](../delivery/EXECUTION_STATE.md) for the current revision and next check.

## Reconciliation and evidence

The clean cloud checkout matched GitHub main at 2e8823f0363585f10dc12dd83b690a7692cdad12. The [baseline push](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49003211027) failed. Git ancestry confirmed #12 at 104a0c4, #11 at 38acc4e, #13 at aba910b and #14 at 0bf1813. GitHub returned no open PRs at inspection. D11 and AGENTS.md already require direct main delivery. The [historical inventory](CP2-00_CHECKPOINT.md) remains applicable to phases 1–10, the UI overhaul and M1–M4. The worker branch remains excluded.

M5 #11 contained a320c71 graph, 9017189 configuration, 6ebcb1a documentation, 0da45f7 planning, 8145e2e wiring, c578fd2 and 11952a5 tests, f811ac3 effect and ef8379e test typing before the merge update. Compared with 3cdeffc, only ReferenceManager and production-service differed under src. The baseline reproduced one effect lint error and four TS2300 diagnostics despite 125 tests passing. No historical branch was reapplied.

| Gate | Evidence | Remaining work |
|---|---|---|
| F01–02 R08/R19 | be4ac0d and 289c516 restore abortable reads and one planning import. production-service.test.ts verifies shot speaker, room, custom numbered uploads, original RunPod input, absent cast, missing room and unreadable or empty files. | Live services remain off. No WAN acceptance inferred. |
| F03 R19 | 75ebcfe and scripts/reference-races.mjs cover delayed reads, failed and successful mutations, A→B→A, unmount and pending writes across remounts for upload, primary and removal. | Browser checks use controlled responses. Cross-tab concurrency remains unverified. |
| F04 R08/R14/R17 | 6de5fde and 70d525f preserve the active index for uncertain responses, keep expired local leases recoverable, distinguish preparation from dispatch and use an atomic draft claim. dispatch-safety.test.ts covers lost response, disabled publication, concurrent claim, OAuth preparation and reaper scope. | Reconcile uncertain rows with provider records before retrying. No automatic release or spend. Historical FAILED rows need review. |
| F05 R19/R22 | 7e954c7 adds rollback-only uniqueness probes. All twelve SQL files applied to fresh PostgreSQL 16.14. Seed and restart verified. [Push CI](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49004792246) passed native migrate deploy at 7e954c73b89a89a13f96d4f1f7c40c1cc40fcf6b. | Local native engine checksum request returned HTTP 403. Local SQL fixtures lack Prisma migration history. No authorized representative backup with matching media was available. |
| F06 R19 | 7f09bc7 and 9cbae36 open the cockpit and studio in Chromium, then exercise same-origin project creation, mock research, persistence, Markdown export, episode planning, assignment, scene, shot, dialogue, manifest and API approval negatives. | Full UI replay through reference upload, voice, video, render, approval, mock publication and analytics remains open. |
| F07 R20 | ffc31df restricts RunPod downloads to explicit HTTPS hosts, rejects redirects and caps streamed bytes. npm audit reported zero known vulnerabilities. A filename and selected key-pattern scan found no private keys or matching tokens in the tracked non-test tree. | Limited scan only. Provider egress, DNS, authenticated media access, symlink handling, secret history and authorization require review before exposure. |

## Review and recovery

Separate reviewer at 6de5fde identified FFmpeg lease regression, prior-file overwrite, premature terminal states, stale remounts and preparation failures. At 7e954c7 the reviewer confirmed prior fixes with 19 targeted tests and three Chromium scenarios, then flagged poll concurrency and nontransactional supersession. This review does not satisfy F09. No real provider, GPU, rendering, upload or deployment was used.

Use additive corrective commits. If rollback is necessary, inspect dependencies and revert only affected commits in reverse order. Do not restore the red baseline or remove held database records. Keep all external execution disabled while reconciling outcomes. No migration or dependency declaration changed.

## Integrated validation at a91c3bb72b066b2850fb3688c873423b1f127d2e

Claim each poll by timestamp and lease, check lease ownership on update, and transact asset creation with supersession. The external download occurs outside that transaction. scripts/cloud-poll-check.ts exercised an expired lease, failed storage, retention of the approved row, two competing sync attempts, one replacement and terminal rejection against PostgreSQL with a stubbed ComfyUI adapter. Filesystem writes and the final job update remain separate. An interrupted worker can leave an orphan file. Full process-kill and restart reconciliation is outstanding.

Node 22.22.0, PostgreSQL 16.14 and Prisma 7.10.1. Frozen npm installation repeated. Bundled Prisma WASM allowed local generate and validate. No checksum verification was disabled. npm run lint passed with two existing image warnings and two existing hook dependency warnings. npm run typecheck, npm test (144 passed across 41 files), npm run build and git diff --check passed. Both Chromium scripts and both PostgreSQL scripts passed. Coverage percentage was not measured. The GitHub Actions run for the documentation commit containing this report must be checked separately.

## Follow-up validation at 1f958ad2c3474780e24b52ec8f1baf010a6d2954

[5cada8a push CI](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49005211970) passed. The separate read-only review identified legacy UNKNOWN rows, leased rows occupying the sweep limit and insufficient proof of browser database isolation. b80e1e7 includes UNKNOWN in application guards, promotes it on poll claim, filters leases before limiting and verifies a random local database marker through the browser before project creation. The existing partial indexes do not cover legacy UNKNOWN rows until converted. Reconcile preexisting duplicates before enabling providers.

1f958ad blocks reviews of superseded or rejected assets and conditions writes on the observed status and timestamp. The PostgreSQL fixture now checks stale review rejection, keyframe approval, mock voice and video, the active video gate, a fixture final asset, draft gating, two competing upload attempts, one mock dispatch, duplicate denial and persisted mock analytics. All network fetches are blocked in the fixture process. Fixture bytes are not playable media. No encoding, genuine provider outcome, full UI walkthrough, process-kill recovery or representative restore is claimed. A new review of these changes is required.

Final local run passed npm audit (zero known vulnerabilities), lint (four warnings), typecheck, 145 tests in 41 files, Next production build, three Chromium owner-race scenarios, cloud-smoke, cloud-db-check, cloud-poll-check and git diff --check. The earlier 144-test result is historical. The pg driver emitted a concurrent-query deprecation warning during app use. Investigate before upgrading to pg 9.

## Final implementation check · 36be141118505faa92b4a60051b33f96aa195a95

[Push CI at e56c796](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49005633395) passed. The independent reviewer passed 25 targeted tests and identified conflicting historical jobs, inconsistent legacy reporting and review versus submission races. The pipeline summary now shares the active status list. Keyframe review and video submission serialize on the same shot row, and submission rechecks the approved revision under lock. Provider calls occur after the transaction. The PostgreSQL fixture raced rejection against video regeneration and verified exactly one successful operation. The owner confirmed no representative backup is available yet.

Local checks at 36be141 passed with 146 tests across 41 files, four lint warnings, zero audit findings, successful typecheck, production build, Chromium checks, database constraint checks, offline production and release checks, and whitespace validation. F09 still needs independent reproduction on the integrated revision. Existing UNKNOWN conflicts must be reconciled without automatic retries. Further checks include image replacement racing video dispatch and final review racing upload. Keep all external services off.
