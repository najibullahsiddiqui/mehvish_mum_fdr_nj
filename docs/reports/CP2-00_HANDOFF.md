# CP2-00 execution and independent acceptance

## 02 — Development Execution · copy this section

Act as CreatorPilot engineering lead. Complete foundation remediation only in najibullahsiddiqui/mehvish_mum_fdr_nj. Read AGENTS.md, CP2-D11, locked scope, product and architecture docs, engineering standards, feature register, roadmap, tracker, [checkpoint](CP2-00_CHECKPOINT.md) and all subsequent reports. Fetch current main and inspect open PRs and refs. Compare against 0bf1813 and audited 3cdeffc. Record full current parent, affected paths, failure reproduction, requirements, tests, technical design and safe recovery before edits. If the tree advanced, re-evaluate every finding. Avoid duplicate repairs.

Work directly on main in small, reversible commits with CP2 requirement and F IDs. Never create a PR or branch, force push, rewrite history, merge historical work, expose credentials, deploy, spend, publish or require manual Git by the owner. Use disposable isolated data, mock network adapters and explicit CI safe-off flags. No live render, cloud, GPU or provider calls. Resolve in this order.

1. F01–03 (R08/T08, R19/T19). Restore integrated compile and lint safety together. Remove the duplicate import at production-service.ts:13 while preserving all four helpers. Compare the abortable effect in 06d53a3. Retain error handling and guard initial reads, uploads, primary changes, deletes, errors and refreshes by owner type, ID and request generation. Invalidate stale controls on switch. Test delayed A after B, A→B→A and unmount. No suppressions.
2. F02. Preserve the graph, provider flags and dependency fixes. Test submitShotImageJob through mocked storage, Prisma and provider boundaries. Only the named Qwen template selects reference edit, dialogue-led primary character and room. Missing required assets must fail before job creation or network. Verify absent cast, missing files and stable ordering. Custom ComfyUI keeps numbered multi-character uploads with matching counts and persisted IDs. RunPod retains text_to_image and its original payload. Use fixtures with two characters and distinct asset IDs. Avoid wholesale file replacement.
3. F04 (R08/14/17/20). Trace submission, catch, polling, reaper and regeneration paths. Distinguish definitive rejection from ambiguous acceptance. Hold uncertain jobs, identity and cost exposure across restart, lease expiry and concurrent retry. Reconcile before resubmission. Test timeout after acceptance with exactly one mocked dispatch. Exercise duplicate publication and lost response offline. Block unsafe retries, preserve prior good assets and deny irreversible actions by default. Keep future full budget and publishing engines out of scope. Review additive schema changes and rollback before applying to disposable data.
4. F05 (R19/22). Validate clean PostgreSQL 16 and separately restore an authorized sanitized representative backup with matching media in isolation. Capture counts, keys, unique primary constraints, publication states, hashes and links before/after migrate deploy. Rehearse recovery to a separate target. No production access. If unavailable, label BLOCKED and continue all independent work.
5. F06–07 (R19/20/22). Automate CreatorPilot project creation, planning, persistence and export. Replay Random Rooms series, characters, rooms, references, episode, scenes, dialogue, shots, mocked voice/image, rejected and approved keyframes, video, fixture render, final approval, release draft, mocked upload and analytics. Check reload, failure recovery, stale revisions and direct API negatives. Exercise absent and false external flags with zero outbound calls. Review dependency and secret scans, media paths, remote URL restrictions, API access, log redaction and isolation. Record later-phase gaps and remediation of immediate exposure.
6. F08. Run npm ci, npm run prisma:generate, npx prisma validate, npx prisma migrate deploy on disposable DB, npm run lint, npm run typecheck, npm test and npm run build. Include targeted regressions, browser evidence and security scans. Recheck remote tip before each normal push. Inspect the pushed SHA and CI jobs. Correct or safely revert regressions with new commits. Stop unrelated work on red. Report protection failures directly.
7. Update tracker, feature register and report with parent and final SHAs, paths, test names and counts, environment, CI URLs, skips, outstanding risks and recovery steps. Hand off to 03. No self-acceptance or CP2-01 work.

## 03 — Independent Audit & QA · mandatory criteria

Independently fetch and identify the exact integrated SHA, compare its history and diff to the checkpoint and any earlier tested candidate. Use a clean checkout and separate disposable fixtures. Inspect implementation and actual job logs. Review later commits before issuing a verdict. Never infer a pass from the development report.

| Gate | Required independent evidence |
|---|---|
| F01 | Push CI green for submitted SHA. Reproduce install, generation, schema check, clean migrations, lint, typecheck, tests and build. Compare warnings and skipped suites. |
| F02 | Capture payloads and persisted IDs for named Qwen, generic multi-reference and RunPod. Negative cases create zero jobs and submit zero calls. |
| F03 | Delayed reads, mutation completion, errors, unmount and rapid switches leave only current owner data actionable. |
| F04 | Fault injection, restart, stale sweep and contention cause at most one mock dispatch per logical action. Unknown costs remain held. No unauthorized charge, publish or replacement. |
| F05 | Independently inspect authorized backup provenance and replay clean, representative upgrade and restore with data/media integrity. Synthetic-only evidence is insufficient. |
| F06 | Reproduce both browser journeys and negative approval gates with persisted state, traces and sanitized artifacts. |
| F07 | Verify safe defaults, isolation and security findings. No open critical/high foundation risks. Preserve future live blockers. |
| F08 | Trace each requirement to implementation, test, result, SHA and CI run. Verify rollback readiness and no scope drift. |
| F09 | Log severity, reproduction, impact, fix SHA and independent retest for each finding. Publish PASS, HOLD or FAIL with limitations. Missing mandatory evidence means HOLD. Failed controls mean FAIL. |
| F10 | Return to Master Project Control for explicit owner acceptance only after all prior gates pass. Record accepted SHA, evidence, date and residual risk decisions. |

No automatic deployment or phase advancement. No paid, public or production verification.
