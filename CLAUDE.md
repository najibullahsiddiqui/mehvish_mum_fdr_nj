# CLAUDE.md

Entry point for Claude Code and other AI coding agents on this repository.

1. Read [AGENTS.md](AGENTS.md). Its mandatory rules apply to every agent.
2. Read [docs/HANDOVER.md](docs/HANDOVER.md). It holds the current objective, installed providers and models, active configuration, failed attempts, the latest local checkpoint, and the exact next action.
3. Phase status lives in [docs/delivery/IMPLEMENTATION_TRACKER.md](docs/delivery/IMPLEMENTATION_TRACKER.md). Verified state lives in [docs/ai/CURRENT_STATE.md](docs/ai/CURRENT_STATE.md).

## Short rules

- Work on `main`. Commit small, requirement-linked local checkpoints. Do not push, deploy, or publish.
- Do not enable paid or cloud providers. Do not run GPU cloud jobs.
- Never print `.env` values, `DATABASE_URL`, or keys. Never drop or overwrite the `creatorpilot` database.
- Keep models, media, caches, and runtimes on `CREATORPILOT_STORAGE_ROOT` (external One Touch volume, currently `D:/CreatorPilot-Storage`).
- Mock LLM output stays labeled mock. Test tones are not speech. Approximate caption timing stays labeled approximate. Motion cards and FFmpeg slides are not AI images.
- Do not mark any phase owner-accepted.
- After each significant batch: update `docs/HANDOVER.md`, the matching `docs/ai` file, then commit.

## Shell notes

Windows 11, PowerShell 5.1 and Git Bash. In PowerShell do not chain with `&&`. Commands are in [docs/ai/ENGINEERING_COMMANDS.md](docs/ai/ENGINEERING_COMMANDS.md).
