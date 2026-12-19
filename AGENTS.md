# CreatorPilot

Private, single-user, local-first video studio. The owner exports files and publishes them manually.

## Mandatory rules

- Work on `main` only. No feature branches, pull requests, force pushes, or rewritten history.
- Engineering owns checkpointing, conflict resolution, regression prevention, atomic requirement-linked commits, and safe recovery. Report blocked access. Never delegate Git operations to the owner.
- Do not push, deploy, publish, enable paid providers, or run GPU jobs unless the owner separately authorizes that action.
- Do not print secrets or `DATABASE_URL`. Never drop or overwrite the `creatorpilot` database.
- Mock LLM output must stay labeled mock. A test tone is not speech. Approximate caption timing must stay labeled approximate.
- Formal owner phase acceptance is required before treating a phase as accepted. Do not mark a phase owner-accepted.
- Current tracker takes precedence over historical delivery instructions: [docs/delivery/IMPLEMENTATION_TRACKER.md](docs/delivery/IMPLEMENTATION_TRACKER.md).
- CP2-D14 in [docs/delivery/DECISION_REGISTER.md](docs/delivery/DECISION_REGISTER.md) is the current local-scope decision. Older instructions that require a GitHub push, remote CI, or an external reviewer before local use are superseded for local operation by CP2-D14.

## Knowledge loading

Read only the file the task needs:

| Need | File |
|---|---|
| Stack, data flow, dependencies | [docs/ai/ARCHITECTURE.md](docs/ai/ARCHITECTURE.md) |
| Where code lives | [docs/ai/PROJECT_MAP.md](docs/ai/PROJECT_MAP.md) |
| Approved constraints | [docs/ai/DECISIONS.md](docs/ai/DECISIONS.md) |
| What works now | [docs/ai/CURRENT_STATE.md](docs/ai/CURRENT_STATE.md) |
| Commands | [docs/ai/ENGINEERING_COMMANDS.md](docs/ai/ENGINEERING_COMMANDS.md) |
| Bugs and limits | [docs/ai/KNOWN_ISSUES.md](docs/ai/KNOWN_ISSUES.md) |

Do not load `docs/architecture`, `docs/CURRENT_STATE.md`, or old audit reports unless the task is about those records. Those files describe earlier baselines.

When architecture, modules, approved decisions, milestones, verified issues, or commands change, update the matching `docs/ai` file. Do not regenerate the whole knowledge base.
