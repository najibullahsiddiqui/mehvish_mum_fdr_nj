# CreatorPilot V2 — Locked master roadmap
CP2-SCOPE-1.0 | 2026-12-12. This ten-phase numbering supersedes earlier nine-phase proposal, without removing requirements or audit findings. Existing audit roadmap provides detailed risk/architecture background. Product scope is Instagram Reels + YouTube Shorts + YouTube long-form.

Current local operating scope is CP2-D14. The phase table below is preserved for traceability. For local use, owner auth, automatic publishing, public deployment, mandatory GitHub push, remote CI, and a production pilot are deferred. Manual export is the supported delivery path. Live phase status is [IMPLEMENTATION_TRACKER.md](IMPLEMENTATION_TRACKER.md).

| Phase | Deliverables | Exit gate | Dependency |
|---|---|---|---|
| CP2-00 Engineering Foundation | Scope, requirements, governance, baseline lint/CI, migrations, security boundary and current feature verification | green full CI, clean migration plus synthetic representative validation (CP2-D12), local checkpoint reconciliation or documented limitation, separate review report | none |
| CP2-01 Platform Core & Channel Management | Owner auth, independent channels, accounts, permissions, settings, additive backfill, cockpit shell | two channels isolated by UI/API, auth negative tests, preserved legacy data | 00 |
| CP2-02 AI Brain & Memory | versioned policy, scoped memory, guidelines and prompt context, controlled change/rollback | same input/policy reproducible, no cross-channel leak, hostile fixture safe | 01 |
| CP2-03 Autonomous Workflow | durable DB scheduler/worker, state machine, pause/resume, leases/recovery, cost ledger and dashboard | browser close/restart, two workers, atomic caps, unknown outcome and pause tests | 01/02 |
| CP2-04 Discovery & Research | permitted adapters, source snapshots, ranking/dedup, grounded evidence and calendar | duplicate collapse, source restrictions, missing evidence blocks factual claims | 02/03 |
| CP2-05 Universal Content Production | standard template and cinematic engines, short/long script/storyboard, voice, captions, rendering, thumbnails/chapters | original vertical and landscape playable renders, manifest/provenance, existing Random Rooms regression | 03/04 |
| CP2-06 Intelligent Quality Controller | technical/visual/editorial/rights checks, bounded repair, revision-bound approval | corrupt/clipped/unsupported/unlicensed fixtures blocked, changed revision invalidates approval | 05 |
| CP2-07 Multi-Platform Publishing | official Instagram Reels, YouTube Shorts and long-form adapters, platform metadata and independent placement, scheduling and reconciliation | concurrent/unknown outcome tests, official account eligibility, authorized smoke or explicit blocked/export | 03/06 |
| CP2-08 Analytics & Learning | normalized snapshots, experiments, evidence-backed recommendations and policy rollback | idempotent sync, missing != zero, human-approved policy update | 07 |
| CP2-09 Production Operations & Pilot | deployment, backup/restore, monitoring, load/security, kill switch, two-platform pilot plus long-form track | all blockers closed, real measured pilot and owner acceptance | 00–08 |

## Execution protocol
Historical execution protocol: Requirement definition → technical design → implementation directly on main (CP2-D11) → testing (unit/integration/E2E/regression and push CI) → independent audit by a separate reviewer → remediation and retest → owner phase acceptance. CP2-D12 allows conditional owner acceptance when the SHA, outstanding risks and deferred gates are explicit, and it allows synthetic representative validation for CP2-00. Production backup/restore stays on CP2-09. Each phase requires updated register, exact commit and test artifacts. Do not advance on red CI or open critical/high gate risks. No production change, paid call or public publish without explicit approval. Earlier estimates indicative only; phase dates after baseline measurement. External approvals and actual pilot observation excluded from coding estimates.

Current local protocol under CP2-D14: implement on `main`, verify locally, keep owner acceptance separate, and do not treat GitHub push, remote CI, or an external reviewer as mandatory before local use.

## Pilot
Historical kickoff pilot, deferred by CP2-D14. One Instagram + one YouTube channel, two original shorts/day, up to 120 placements per 30 days. Long-form independently validated before release; owner sets cadence/budget. No virality or revenue promise. See PRODUCT_SCOPE for pass targets. Current local delivery is manual export.
