# Project decision register
| ID | Decision | Rationale / impact | Status |
|---|---|---|---|
| CP2-D01 | Existing repository, no rewrite | Preserve proven workflow/data | Locked kickoff |
| CP2-D02 | Instagram Reels + YouTube Shorts + long-form | Full platform-independent scope; distinct long-form acceptance | Locked kickoff |
| CP2-D03 | Personal private app first; SaaS/Facebook deferred | Cost and focus | Locked kickoff |
| CP2-D04 | PostgreSQL durable queue; no Redis/pgvector by default | Reuse infrastructure; revisit with metrics | Adopted architecture baseline |
| CP2-D05 | Standard low-cost and optional cinematic engine | Avoid mandatory GPU; retain Random Rooms | Locked kickoff |
| CP2-D06 | Manual/approval/autopilot, safe-off paid/publication | Owner controls spend and side effects | Locked kickoff |
| CP2-D07 | Ten phases CP2-00 through 09 | Refined plan supersedes previous numbering; preserve audit | Locked kickoff |
| CP2-D08 | Dual-platform short pilot plus long-form separate track | Verify both platforms; proposed cadence not actual output | Locked plan |
| CP2-D09 | Feature branch + review before merge | Keep main untouched; CI acceptance | Superseded by CP2-D11 |
| CP2-D10 | Structured memory first, controlled recommendations | No self-modifying policy or custom model training | Adopted baseline |
| CP2-D11 | Direct commits to main with independent SHA review | Remove manual Git work and prevent divergent integrations | Owner approved 2026-12-12 |
| CP2-D12 | CP2-00 may validate on a synthetic representative database; independent review may be a separate session; owner acceptance may be conditional | Unblock foundation engineering when no sanitized backup exists, without treating that as production recovery or self-audit | Owner approved 2026-12-13 |
| CP2-D13 | Private local tool: no login, no public publish; external services stay on env URLs with static fixtures until the owner sets them | The owner is the only operator and will not publish the app | Owner approved 2026-12-13 |
| CP2-D14 | Single-user local-first completion: no login, no OAuth, no automatic publish, no public deploy, no mandatory GitHub push or remote CI | The owner operates the app on a personal Windows machine and publishes exported files manually | Owner approved 2026-12-18 |

## CP2-D11 · effective immediately

The Product Owner selected direct delivery over D09 feature branches and pull requests. The overlap between #11 and #13 illustrates the cost of maintaining competing patches. Engineering owns reconciliation, validation and recovery. The owner controls product direction, phase acceptance and separate live authorizations. No merge approval step remains. Main may contain unaccepted work, so failed CI blocks advancement and release.

Applies to all phases, especially CP2-R19/T19, R20/T20 and R22/T22. Only the delivery mechanism changes. Product scope, stack, test obligations, architecture and phase order stand. Follow [engineering standards](../engineering/ENGINEERING_STANDARDS.md). Earlier reports are historical evidence.

Changes require new decision ID, reason, alternatives, impacted requirements/tests, owner approval and date. Keep superseded records for history.

## CP2-D12 · effective 2026-12-13

The Product Owner authorized a pragmatic CP2-00 acceptance policy. Product scope, CP2-R18, and the CP2-09 production backup/restore gate stay in force. Earlier handoff text that said synthetic-only evidence is insufficient for F05 is superseded for CP2-00 only.

Alternatives considered: keep F05 blocked until a sanitized backup exists, or treat a fresh synthetic database as proof of production restore. The first leaves foundation acceptance stuck without a backup. The second would overclaim recovery. The selected path records both limits.

- F05. A fully validated synthetic representative PostgreSQL database is an allowed CP2-00 engineering path: clean migrations, seed data, integrity checks, matching synthetic media, and a dump/restore onto a separate disposable database. The original sanitized-backup restoration requirement moves to CP2-09 production readiness (CP2-R18 / T18). Synthetic validation does not prove backup recovery or production-data restoration. Reports must not say an actual backup restore completed.
- F09. Independent audit remains required. A separate reviewer agent, a separate review session, or a designated independent reviewer may perform it. The agent that implemented the change cannot declare its own work independently audited.
- F10. Product Owner acceptance remains required. The owner may give explicit conditional acceptance of a named SHA when outstanding risks and deferred gates are written down. Engineering prepares the evidence and does not record acceptance on the owner's behalf. CP2-01 stays closed until that written decision exists.

Impacted checks: F05, F09, F10, CP2-R18, CP2-R22, the handoff, tracker, engineering standards, testing strategy, and release checklist. No paid infrastructure, deployment, or production data access is authorized by this decision.

## CP2-D13 · effective 2026-12-13

The Product Owner reviewed commit `11ced8cd87213038720add9a7746dd7506818618` and recorded PASS. The implementing agent records that verdict and did not issue it. The same message defers login and public publishing: this tool stays on the owner's machine. CP2-R01 remains the later requirement if the app is ever published. External image, video, voice, and YouTube calls keep reading their base URL from the environment and stay on fixtures until the owner sets a localhost URL in `.env`.

Local recovery is a dump of the database named by `DATABASE_URL` and a copy of the `outputs` media folder. On 2026-12-13 that database was `cp2_f05_representative` on localhost port 5432. A rehearsal restored it to `cp2_local_restore` and then dropped only the copy. Counts matched: 1 series, 0 episodes, 2 characters. No `outputs` folder was present. There is no remote production database in this setup.

## CP2-D14 · effective 2026-12-18

The Product Owner revised the completion target. CreatorPilot 2.0 is a private, single-user, local-first production app on the owner's Windows computer. The owner uploads exported videos manually.

Superseded as mandatory acceptance gates: application login, OAuth, social tokens, automatic publishing, live account eligibility, mandatory live analytics APIs, public deployment, cloud disaster recovery, production pilot, mandatory GitHub push, pull requests, remote CI, and an external reviewer before local use.

Still required: loopback-first local services, input validation, secret hygiene, paid-provider defaults off, duplicate-generation protection, local backup and restore onto a disposable target, server-side media verification, persistent workflow/export/analytics records, and a usable export package. Historical audit records stay in place and are marked superseded where they conflict with this decision.

This decision does not authorize paid APIs, GPU jobs, public publishing, or deployment.
