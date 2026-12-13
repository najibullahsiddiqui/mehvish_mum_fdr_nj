# CreatorPilot V2 — Feature & Verification Register
Status at kickoff: PLANNED unless identified as existing/partial in audited main. Existing does not mean accepted. Each requirement has a test gate; update evidence and state after implementation.

| Requirement | Phase | Initial status | Verification ID |
|---|---|---|---|
| CP2-R01 | 01 | Partial | T01 auth + channel isolation |
| CP2-R02 | 01/07 | Partial YouTube | T02 account connect/revoke |
| CP2-R03 | 02 | Partial | T03 scoped memory/version rollback |
| CP2-R04 | 04 | Partial | T04 ingestion/dedupe/calendar |
| CP2-R05 | 04/06 | Gap | T05 evidence and hostile source tests |
| CP2-R06 | 05 | Existing planning | T06 short/long storyboard schemas |
| CP2-R07 | 05 | Partial | T07 low-cost short/long media fixture |
| CP2-R08 | 05 | Existing static | T08 Random Rooms regression/live optional |
| CP2-R09 | 07 | Gap | T09 Instagram adapter/export |
| CP2-R10 | 07 | Partial | T10 Shorts private upload |
| CP2-R11 | 05/07 | Partial | T11 landscape render, chapters, thumbnail, upload |
| CP2-R12 | 03 | Partial | T12 restart, contention, lease fencing |
| CP2-R13 | 06 | Partial | T13 invalid media/evidence/license fixtures |
| CP2-R14 | 07 | Partial | T14 concurrent/ambiguous publishing |
| CP2-R15 | 08 | Partial | T15 analytics sync and windows |
| CP2-R16 | 08 | Partial | T16 controlled experiment/rollback |
| CP2-R17 | 03 | Partial | T17 simultaneous reservations and caps |
| CP2-R18 | 09 | Planned | T18 deploy/restore/observability |
| CP2-R19 | 00–09 | Existing static | T19 regression each phase |
| CP2-R20 | 03/06/07 | Partial | T20 modes/pause/no side effects |
| CP2-R21 | 01/03/09 | Partial | T21 real/sample UI and workflow state |
| CP2-R22 | 00–09 | Partial | T22 CI/test/acceptance evidence |

Use PLANNED → IN_PROGRESS → IMPLEMENTED_UNVERIFIED → VERIFIED → ACCEPTED; BLOCKED as needed. Link commit, test report, unresolved risk and reviewer; do not mark accepted without evidence.

## Integrated evidence update · 2026-12-12

[Checkpoint](../reports/CP2-00_CHECKPOINT.md) at 0bf1813 and [open gates](../delivery/IMPLEMENTATION_TRACKER.md) supplement the initial statuses. R08/T08 and R19/T19 blocked by F01–F03 and F06. R20/T20 partial, F04/F07 pending. R22/T22 blocked by red CI and F05/F08–F10. Historical test totals confer no acceptance. Other roadmap requirements retain their initial status.

## CP2-00 remediation evidence

[Foundation validation](../reports/CP2-00_FOUNDATION_VALIDATION.md) supersedes the red checkpoint for R08/T08 and R19/T19 reference and planning checks, R14/T14 duplicate upload protection, R17/T17 uncertain submission containment, R20/T20 download controls and R22/T22 CI evidence. All remain partial pending the outstanding [gates](../delivery/EXECUTION_STATE.md). No change to locked scope.


## 13 December F04/F07 recovery evidence

CP2-00 now includes a manual orphan-media recovery utility to address the provider download → disk write → database asset commit interruption window. It has conservative dry-run defaults, 24h grace, MediaAsset localPath protection, symlink skipping, root containment rechecks and explicit offline apply/active-job safeguards. See [validation report](../reports/CP2-00_FOUNDATION_VALIDATION.md#13-december-2026--orphan-media-recovery-utility) and exact SHA 39d489e23254f298131038941ce246edcaae108c / CI 49077473967 (166 tests, 45 files, full pipeline PASS). This is partial evidence for R19/T19, R20/T20 and R22/T22; it does not mark any requirement VERIFIED or ACCEPTED and does not satisfy F04 restart reconciliation or F09 independent audit.


## 13 December F04/F06 verification evidence

R19/T19 and R20/T20 have additional partial CI-backed evidence from atomic media promotion, stable per-job generated media paths, per-job voice revision files, safe orphan cleanup and tested Random Rooms episode-stage gates. R21/T21 and R22/T22 now have a repeatable Chromium + seeded PostgreSQL workflow in push CI: ReferenceManager races, dashboard/studio smoke, mock research, persisted reload, draft stage gating, export, API gate negatives, DB constraints and offline poll/release/analytics integration. Exact main SHA c37b3b99dd789ed4f6a19918e24e48759b47606a; [CI 49078781232](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49078781232) PASS (170 tests, 5 skipped; 45 test files, 2 skipped). This remains partial evidence only: no live provider, actual media encoding, complete UI-driven end-to-end release, real process kill, independent F09 review or owner acceptance. See [validation report](../reports/CP2-00_FOUNDATION_VALIDATION.md).


## 13 December · browser planning workflow evidence

F06 additional CI evidence: actual Chromium UI creates Episode, Scene, Shot and Dialogue through Random Rooms/Episode Studio forms, verifies success and persisted PostgreSQL records, reloads and checks stage gates, export and invalid API status. ReferenceManager race browser cases, DB constraints and offline poll/release fixture are also green. Main SHA 61833204ab60f922048fce4f158425dfcc650743; [CI 49080212475](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49080212475) PASS, 170 tests/5 skipped, 45 files/2 skipped. This is partial acceptance evidence only: no actual UI media generation/render/release, live provider, process kill, independent audit or owner acceptance.


## 13 December · persisted workflow gate browser evidence

F06 additional Chromium evidence: UI-created episode/scene/shot/dialogue persisted in PostgreSQL, reload and stage state assertions after persisted PLANNED, REVIEW and APPROVED transitions (Voice, Review, Publish unlock at their state; Analyze remains locked until uploaded/published). Exact main SHA caac7265d147e582c4f9577676add3618a4b81a0; [CI 49080796409](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49080796409) PASS. 170 tests pass, 5 skipped. Partial only; full media UI, real provider, actual process kill, independent audit and owner acceptance remain outstanding.


## 13 December · F07 baseline header evidence

CSP and baseline browser security headers are now emitted by Next.js and verified by Chromium cloud smoke (CSP, frame denial, nosniff and referrer policy). Exact main SHA 57a1e3072e817f763a3344692d44b5e254f23ffc; [CI 49081094608](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49081094608) PASS. Partial security evidence only: no owner authentication, scoped API authorization, secret lifecycle, egress/IP guard, full audit or public exposure acceptance.


## 13 December · crash boundary and origin evidence

R17/T17 has additional partial evidence: an image submit child is SIGKILLed after a local fixture accepts the job and before the provider ID is stored; retry stays blocked until manual reconciliation. R20/T20 has a browser-checked API origin and `Sec-Fetch-Site` block. Exact passing main SHA 9c68fc2412e3440bb3da33c2990cfbd46aa2e9de; [CI 49091492887](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49091492887) PASS, 178 tests / 5 skipped. Neither requirement is VERIFIED or ACCEPTED. Live providers, video crash coverage, authentication and public exposure remain open.

## 13 December · CP2-D12 evidence

R18/T18 remains planned for CP2-09. The CP2-00 synthetic representative check does not move it to VERIFIED. R22/T22 has a local disposable dump/restore of synthetic seed, one synthetic media checksum and a `DRAFT` publication. The Product Owner conditionally accepted CP2-00 at `11ced8cd87213038720add9a7746dd7506818618` on 2026-12-13. No requirement is fully ACCEPTED, and F09 is still open. See the [acceptance report](../reports/CP2-00_ACCEPTANCE_REPORT.md).
