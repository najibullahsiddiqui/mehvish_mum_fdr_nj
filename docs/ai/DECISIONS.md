# Decisions

Source of truth for decision text is [docs/delivery/DECISION_REGISTER.md](../delivery/DECISION_REGISTER.md). This file is the short index.

## Approved and still in force

| ID | Constraint |
|---|---|
| CP2-D01 | Keep the existing repository. Do not rewrite it. |
| CP2-D02 | Instagram Reels, YouTube Shorts, and long-form. |
| CP2-D03 | Personal private app first. SaaS is deferred. |
| CP2-D04 | PostgreSQL is the durable store. No Redis or pgvector by default. |
| CP2-D05 | Low-cost standard engine, optional cinematic engine. GPU is not mandatory. |
| CP2-D06 | Manual, approval, and autopilot modes. Paid providers and publication stay safe-off. |
| CP2-D07 | Ten phases CP2-00 through CP2-09. |
| CP2-D08 | Dual-platform short pilot plus a separate long-form track. Proposed cadence is not actual output. |
| CP2-D10 | Structured memory. No self-modifying policy. |
| CP2-D11 | Direct commits on `main`. No feature branches. Independent SHA review is recorded here. |
| CP2-D12 | CP2-00 may validate on a synthetic representative database. Independent review may be a separate session. Owner acceptance may be conditional. |
| CP2-D13 | No login. No public publish. |
| CP2-D14 | Local-first completion. No login, OAuth, automatic publish, public deploy, mandatory GitHub push, mandatory remote CI, or mandatory external reviewer before local use. Owner publishes exported files manually. |

CP2-D09, feature branches and pull requests, is superseded by CP2-D11. CP2-D14 supersedes a mandatory external reviewer before local use. Historical D11 review text remains in the decision register.

## Local operating constraints confirmed in code

- Paid AI stays blocked unless `ALLOW_PAID_AI=true`, except the legacy case in `src/lib/providers/config.ts` where `LLM_PROVIDER` is unset and `CLAUDE_API_KEY` is set.
- Cloud AI stays blocked unless `ALLOW_CLOUD_AI=true`, with the same legacy exception.
- `CONTENT_QUALITY_PROFILE` defaults to `lightweight_local`. `high_quality_story` and `cinematic_random_rooms` refuse mock text.
- Export is manual. Handoff metadata records `published: false`. `ExportHandoff.publishedUrl` is not a publish action.
- Missing analytics metrics stay unavailable. They are not stored as zero.
- Portable storage is optional. `MEDIA_ROOT` still defaults to `outputs`. A configured storage root must contain `.creatorpilot-storage`. Drive letters are not hardcoded.
- PostgreSQL live data stays on local disk. Workstation moves use dump/restore, not a shared running data directory.

## Needs confirmation

- Whether phases CP2-03 through CP2-09 may be marked DONE. The tracker still says `IN_PROGRESS`, and no owner acceptance of the current SHA is recorded here.
- Model installation. The 2026-12-20 workstation setup was owner-authorized for free local runtimes and compatible model downloads. Paid providers remain unauthorized.
