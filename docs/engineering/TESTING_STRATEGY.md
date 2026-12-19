# Testing strategy

Current local gates under CP2-D14: `npm run lint`, `npm run typecheck`, `npm test`, isolated `cp2_sql` database tests, `npm run build`, local startup, produce/render, manual export, and backup/restore onto a disposable database. Remote CI, GitHub push, OAuth, and an external reviewer are not mandatory before local use. Owner phase acceptance remains separate from technical verification.

The remainder of this file is the earlier CP2-SCOPE-1.0 / CP2-D11 testing record. Historical CI runs stay in place. They are not current local acceptance gates.

Layered: unit (schemas, hashes, ranking, transitions, costs), DB integration (constraints, migrations, concurrent claims and reservations), contract (mock providers, retry/unknown result, OAuth failure), browser E2E (channel setup through review, existing Random Rooms), security negatives and operational recovery (restart, backup restore). Fixture renders for vertical and long-form; FFprobe assertions; actual provider smoke separate, owner-authorized and budgeted. 
Baseline commands: npm ci; npm run prisma:generate; npx prisma validate; npx prisma migrate deploy; npm run lint; npm run typecheck; npm test; npm run build. Use PostgreSQL 16 and locked Node environment; test upgrade of backed-up DB before deployment. CI mocks and explicit safe-off flags. Add tests for safe-off defaults, auth/isolation, browser-independent worker, two-worker contention, unknown publication and budget reconciliation, media restrictions and revision invalidation. Record exact SHA, run URL, counts, failures, skips and limitations; no historical pass count reused as fresh evidence. Phase acceptance requires full applicable green gates and independent review; real upload and paid GPU only with explicit consent.

## CP2-D11 verification

Compare the parent and candidate under identical safe settings. CI uses Node 22 and disposable PostgreSQL 16. Record local deviations. Capture the exact parent and pushed commit, affected requirement → path → test, commands, counts, job URL, skipped steps, failures and recovery. Verify Markdown links, scope and diff for governance changes. For code, add negative and regression tests before fixes and repeat on the integrated tree. Preserve evidence of pre-existing failures. A passing subset cannot clear a failed gate.

Independent QA checks out the exact SHA, replays critical paths and publishes a separate verdict. A separate reviewer agent or review session may do that work. The implementing session cannot publish the verdict. Recheck subsequent diffs and push CI before acceptance. For CP2-00 use the [audit instructions](../reports/CP2-00_HANDOFF.md). CP2-D12 adds `npm run db:synthetic-representative` as the CP2-00 representative path. It is disposable and synthetic. Production backup restore remains outside this phase.


## CI-backed isolated browser and DB regression (13 December 2026)

The push CI now adds a disposable PostgreSQL 16 password-auth instance, Prisma migration+seed, pinned Playwright 1.66.0 installed in the runner only, Chromium, and a production Next server on loopback. It executes:

- ReferenceManager browser race harness: Remove, Make primary and Upload.
- Cloud smoke browser: dashboard/studio, mock research, episode creation through Random Rooms UI, persisted DB reload, Draft stage-gate assertions (Plan enabled; Voice/later stages locked), export and invalid status handling.
- PostgreSQL uniqueness/constraint regression.
- Offline poll/release/analytics integration fixture with ComfyUI, TTS and YouTube adapters mocked and network fetch blocked; it includes a simulated interrupted media persistence retry.

Exact current-main CI: [49079465599](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49079465599), 170 passed/5 skipped tests and 45 passed/2 skipped test files, all workflow steps PASS. External provider calls, paid services, GPU, render and public publishing remain disabled. These checks are not a live media/provider or full end-to-end UI production acceptance.


## Planning UI regression expansion · 13 December 2026

The Chromium cloud smoke now creates Episode, Scene, Shot and Dialogue through actual Random Rooms/Episode Studio forms, waits for success messages and reads the persisted records back through API/PostgreSQL. It reloads and verifies draft stage gates (Plan only; Voice and later stages locked), export and negative API status behavior. Existing ReferenceManager browser race checks cover Remove, Make-primary and Upload. Exact-SHA [CI 49080212475](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49080212475) PASS (170 passed/5 skipped; 45 passed/2 skipped files), with PostgreSQL password auth, Prisma migrations+seed, Playwright 1.66.0/Chromium, production build/start, DB constraints and offline poll/release/analytics fixture. Live generation, actual media encoding and public publishing are not part of this safe CI.


## Persisted stage transition UI checks · 13 December 2026

Chromium cloud smoke now verifies episode creation through UI, scene/shot/dialogue UI forms, persisted PostgreSQL reload and stage gates across persisted status transitions: PLANNED enables Voice, REVIEW enables Review, APPROVED enables Publish while Analyze remains locked. It resets the fixture to DRAFT before offline provider-poll/release tests. Exact-SHA [CI 49080796409](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49080796409) PASS, 170 passed/5 skipped tests, 45 passed/2 skipped files. Full UI media generation/render/live release remains excluded; no external provider calls.


## Response security header checks · 13 December 2026

The Chromium cloud smoke validates actual homepage response CSP, X-Frame-Options DENY, nosniff and strict-origin referrer policy. The full UI/DB smoke, planning stage transitions and offline provider integration pass under CSP. Exact-SHA [CI 49081094608](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49081094608) PASS; 170 tests/5 skipped, 45 test files/2 skipped. This verifies headers in the test runtime only; auth, API access scope and public deployment remain gated.
