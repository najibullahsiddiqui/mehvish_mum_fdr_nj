# Engineering standards
Version CP2-SCOPE-1.0. Mandatory for every phase.
- CP2-D11 requires atomic direct commits on main only; no unrelated refactors; keep package lockfile and reviewed migrations. Existing working features cannot be removed silently.
- TypeScript strict contracts; Zod at inputs/provider outputs; deterministic formatting/transitions; isolate network providers from business logic.
- Atomic DB constraints and transactions for races; idempotent side effects; no blanket eslint/type suppressions; no secrets, sample data presented as real, or TODOs masking acceptance failures.
- Structured errors with safe client messages, correlation IDs, redacted internal logs. UI loading/empty/failure states, responsive keyboard-accessible workflow.
- Reproducible Docker deployment and environment separation; migrations as release action; media and DB backup/restore. No paid/cloud/render/publish in routine CI.
- Every change maps requirement/verification IDs to commit, tests and report. Independent review and remediation of blocking findings before acceptance; unresolved non-blockers documented and accepted explicitly.
Definition of done: code + migration (if needed) + tests + docs + exact SHA evidence + review + acceptance. Static implementation is not production acceptance.

## Direct delivery protocol

1. Fetch origin, inspect latest main, outstanding refs, decisions, tracker, requirements, architecture and audit reports. Record a recoverable full parent SHA, existing failures and affected workflow behavior. Preserve unrelated changes. Establish a tested data recovery point before risky migrations.
2. Define requirement, verification ID, technical design, compatibility and rollback before implementation. Compare existing paths and preserve valid behavior. Use a clean main checkout. Engineering handles conflicts and all Git operations.
3. Run applicable checks locally. Stage explicit paths, inspect the diff, reference IDs in atomic commit subjects and recheck remote HEAD. If advanced, reconcile on the latest main and retest. Never force, rewrite history or overwrite concurrent work. No new branches or PRs. Report protection or permission failures immediately.
4. Verify the pushed SHA and its push CI. Stop unrelated work on red. Correct the failure or revert only the offending change by a new commit after checking dependencies and data safety. Verify recovery with the same checks. Never roll back data blindly.
5. Record evidence, obtain independent SHA review, remediate and retest. Owner acceptance closes the phase. Commits never authorize deployment, external spend, GPU execution or publication.
