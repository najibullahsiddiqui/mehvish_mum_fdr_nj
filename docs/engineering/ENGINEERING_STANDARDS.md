# Engineering standards

Current local operating rules follow CP2-D14. Work stays on `main`. Local lint, typecheck, tests, and build are the verification path. GitHub push, remote CI, public deployment, login, and automatic publishing are not mandatory before local use. Owner phase acceptance remains required and is not recorded by the implementing agent.

The remainder of this file is the earlier CP2-SCOPE-1.0 / CP2-D11 standard. Push-CI and independent-review-before-local-use language below is historical where it conflicts with CP2-D14.

Version CP2-SCOPE-1.0. Mandatory for every phase.
- CP2-D11 requires atomic direct commits on main only; no unrelated refactors; keep package lockfile and reviewed migrations. Existing working features cannot be removed silently.
- TypeScript strict contracts; Zod at inputs/provider outputs; deterministic formatting/transitions; isolate network providers from business logic.
- Atomic DB constraints and transactions for races; idempotent side effects; no blanket eslint/type suppressions; no secrets, sample data presented as real, or TODOs masking acceptance failures.
- Structured errors with safe client messages, correlation IDs, redacted internal logs. UI loading/empty/failure states, responsive keyboard-accessible workflow.
- Reproducible Docker deployment and environment separation; migrations as release action; media and DB backup/restore. No paid/cloud/render/publish in routine CI.
- Every change maps requirement/verification IDs to commit, tests and report. Independent review is a separate reviewer, review session, or designated reviewer. The author of the change cannot declare that review passed. Unresolved non-blockers stay written and can be conditionally accepted only by the owner.
Definition of done: code + migration (if needed) + tests + docs + exact SHA evidence + independent review + owner acceptance. Conditional acceptance names the SHA, outstanding risks and deferred gates. Static implementation is not production acceptance. CP2-D12 lets CP2-00 use synthetic representative data; CP2-R18 backup/restore remains a CP2-09 production gate.

## Direct delivery protocol

1. Fetch origin, inspect latest main, outstanding refs, decisions, tracker, requirements, architecture and audit reports. Record a recoverable full parent SHA, existing failures and affected workflow behavior. Preserve unrelated changes. Establish a tested data recovery point before risky migrations.
2. Define requirement, verification ID, technical design, compatibility and rollback before implementation. Compare existing paths and preserve valid behavior. Use a clean main checkout. Engineering handles conflicts and all Git operations.
3. Run applicable checks locally. Stage explicit paths, inspect the diff, reference IDs in atomic commit subjects and recheck remote HEAD. If advanced, reconcile on the latest main and retest. Never force, rewrite history or overwrite concurrent work. No new branches or PRs. Report protection or permission failures immediately.
4. Verify the pushed SHA and its push CI. Stop unrelated work on red. Correct the failure or revert only the offending change by a new commit after checking dependencies and data safety. Verify recovery with the same checks. Never roll back data blindly.
5. Record evidence and hand the exact SHA to a separate reviewer. Remediate and retest findings. The owner then accepts the SHA, conditionally or in full. The implementing agent records neither verdict. Commits never authorize deployment, external spend, GPU execution or publication.
