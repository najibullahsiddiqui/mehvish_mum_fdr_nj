# CreatorPilot V2 — Product Requirements
CP2-SCOPE-1.0 | see PRODUCT_SCOPE.md; verification IDs in FEATURE_REGISTER.md.

| ID | Requirement | Acceptance |
|---|---|---|
| CP2-R01 | Owner-authenticated private cockpit and independent channels | Unauthorized routes denied; two channel datasets isolated even by direct API IDs |
| CP2-R02 | Multiple platform account connections | Verify external identity/scopes; encrypted credentials; revoke and reconnect without exposing secrets |
| CP2-R03 | Persistent page intelligence | Versioned niche, language, audience, guidelines, examples, exclusions, history; channel-only context; rollback |
| CP2-R04 | Permitted discovery and editorial calendar | Scheduled RSS/API/manual ingestion; source attribution, ranking, dedup and explicit review |
| CP2-R05 | Grounded research | Claim-to-source evidence, timestamps, rights, contradictions; unsupported risky facts blocked |
| CP2-R06 | Script/storyboard/production planning | Versioned brief, script, shots, voice, asset requirements and platform variant; deterministic validation |
| CP2-R07 | Standard production | Original/licensed assets, template animation, captions, TTS and FFmpeg; playable output without paid GPU |
| CP2-R08 | Cinematic production | Reuse Random Rooms, reference/keyframe approval, optional RunPod/ComfyUI, cost-safe job recovery |
| CP2-R09 | Instagram Reels | Valid vertical output and metadata; official supported upload/reconciliation or clear export fallback |
| CP2-R10 | YouTube Shorts | Independent metadata/account/placement and valid vertical video; actual upload tested privately when authorized |
| CP2-R11 | YouTube long-form | Landscape 16:9 default, configurable duration, multi-scene timeline, audio continuity, captions, thumbnail, metadata/chapters; separate acceptance render/upload |
| CP2-R12 | Autonomous orchestration | Durable scheduler, worker leases/fencing, pause/resume/restart and bounded retries; browser-independent |
| CP2-R13 | Quality controller | FFprobe, visual/caption/audio checks, factual and rights evidence; hard gates; bounded regeneration; human escalation |
| CP2-R14 | Publication lifecycle | Revision-bound approval, platform-specific schedule, duplicate protection, reconciliation of unknown outcomes; no blind retry |
| CP2-R15 | Analytics | Scheduled normalized metrics with platform/time windows, missing != zero; performance dashboard |
| CP2-R16 | Learning | Experiments and evidence-backed recommendations; policy changes versioned and owner-approved |
| CP2-R17 | Budget | Atomic hard caps per run/day/month/channel, estimated/actual/unknown costs, provider receipts and stop switch |
| CP2-R18 | Operations | Structured correlation logs, status/alerts, backup/restore, secure reproducible deployment and runbooks |
| CP2-R19 | Regression | Existing CreatorPilot and Random Rooms planning, references, generation, rendering, review and release preserved |
| CP2-R20 | Modes and control | Manual, approval-based, explicitly opted-in autopilot; pause prevents new side effects; allowlisted formats/accounts |
| CP2-R21 | Honest UX | Live vs sample visible; per-channel queue, failures, progress, budget, approvals, next action; no fake successful data |
| CP2-R22 | Verification | Unit/integration/E2E, migration upgrade/clean DB, concurrency, crash and security tests; exact SHA evidence |

## Nonfunctional requirements
Fail closed for irreversible operations; no credentials in UI/logs/repo; source and asset rights retained; UTC persistence/channel timezone; reproducible builds with lockfile; accessible responsive UI; independent worker with bounded CPU/GPU concurrency; configurable retention, encrypted backups and tested restores. Performance/SLO values require measured baseline and owner-approved targets. Do not claim compliance or production readiness from static code alone.

## CP2-D12 interpretation

CP2-R18 and the tested-restore sentence remain production-operations requirements for CP2-09. CP2-00 may validate a synthetic representative database. That result does not satisfy CP2-R18 and is not a completed backup restore. Product scope is unchanged.
