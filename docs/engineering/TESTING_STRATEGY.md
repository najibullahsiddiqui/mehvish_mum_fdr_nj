# Testing strategy
Layered: unit (schemas, hashes, ranking, transitions, costs), DB integration (constraints, migrations, concurrent claims and reservations), contract (mock providers, retry/unknown result, OAuth failure), browser E2E (channel setup through review, existing Random Rooms), security negatives and operational recovery (restart, backup restore). Fixture renders for vertical and long-form; FFprobe assertions; actual provider smoke separate, owner-authorized and budgeted. 
Baseline commands: npm ci; npm run prisma:generate; npx prisma validate; npx prisma migrate deploy; npm run lint; npm run typecheck; npm test; npm run build. Use PostgreSQL 16 and locked Node environment; test upgrade of backed-up DB before deployment. CI mocks and explicit safe-off flags. Add tests for safe-off defaults, auth/isolation, browser-independent worker, two-worker contention, unknown publication and budget reconciliation, media restrictions and revision invalidation. Record exact SHA, run URL, counts, failures, skips and limitations; no historical pass count reused as fresh evidence. Phase acceptance requires full applicable green gates and independent review; real upload and paid GPU only with explicit consent.

## CP2-D11 verification

Compare the parent and candidate under identical safe settings. CI uses Node 22 and disposable PostgreSQL 16. Record local deviations. Capture the exact parent and pushed commit, affected requirement → path → test, commands, counts, job URL, skipped steps, failures and recovery. Verify Markdown links, scope and diff for governance changes. For code, add negative and regression tests before fixes and repeat on the integrated tree. Preserve evidence of pre-existing failures. A passing subset cannot clear a failed gate.

Independent QA checks out the exact SHA, replays critical paths and publishes a separate verdict. Recheck subsequent diffs and push CI before acceptance. For CP2-00 use the [audit instructions](../reports/CP2-00_HANDOFF.md).


## CI-backed isolated browser and DB regression (13 December 2026)

The push CI now adds a disposable PostgreSQL 16 password-auth instance, Prisma migration+seed, pinned Playwright 1.66.0 installed in the runner only, Chromium, and a production Next server on loopback. It executes:

- ReferenceManager browser race harness: Remove, Make primary and Upload.
- Cloud smoke browser: dashboard/studio, mock research, episode creation through Random Rooms UI, persisted DB reload, Draft stage-gate assertions (Plan enabled; Voice/later stages locked), export and invalid status handling.
- PostgreSQL uniqueness/constraint regression.
- Offline poll/release/analytics integration fixture with ComfyUI, TTS and YouTube adapters mocked and network fetch blocked; it includes a simulated interrupted media persistence retry.

Exact current-main CI: [49079465599](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49079465599), 170 passed/5 skipped tests and 45 passed/2 skipped test files, all workflow steps PASS. External provider calls, paid services, GPU, render and public publishing remain disabled. These checks are not a live media/provider or full end-to-end UI production acceptance.
