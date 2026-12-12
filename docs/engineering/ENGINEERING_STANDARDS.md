# Engineering standards
Version CP2-SCOPE-1.0. Mandatory for every phase.
- Small scoped branches/PRs; no unrelated refactors; keep package lockfile and reviewed migrations. Existing working features cannot be removed silently.
- TypeScript strict contracts; Zod at inputs/provider outputs; deterministic formatting/transitions; isolate network providers from business logic.
- Atomic DB constraints and transactions for races; idempotent side effects; no blanket eslint/type suppressions; no secrets, sample data presented as real, or TODOs masking acceptance failures.
- Structured errors with safe client messages, correlation IDs, redacted internal logs. UI loading/empty/failure states, responsive keyboard-accessible workflow.
- Reproducible Docker deployment and environment separation; migrations as release action; media and DB backup/restore. No paid/cloud/render/publish in routine CI.
- Every change maps requirement/verification IDs to commit, tests and report. Independent review and remediation of blocking findings before merge; unresolved non-blockers documented and accepted explicitly.
Definition of done: code + migration (if needed) + tests + docs + exact SHA evidence + review + acceptance. Static implementation is not production acceptance.
