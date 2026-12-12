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

## CP2-D11 · effective immediately

The Product Owner selected direct delivery over D09 feature branches and pull requests. The overlap between #11 and #13 illustrates the cost of maintaining competing patches. Engineering owns reconciliation, validation and recovery. The owner controls product direction, phase acceptance and separate live authorizations. No merge approval step remains. Main may contain unaccepted work, so failed CI blocks advancement and release.

Applies to all phases, especially CP2-R19/T19, R20/T20 and R22/T22. Only the delivery mechanism changes. Product scope, stack, test obligations, architecture and phase order stand. Follow [engineering standards](../engineering/ENGINEERING_STANDARDS.md). Earlier reports are historical evidence.

Changes require new decision ID, reason, alternatives, impacted requirements/tests, owner approval and date. Keep superseded records for history.
