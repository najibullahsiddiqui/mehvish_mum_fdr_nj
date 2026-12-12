# Proposed API contracts
Current routes remain compatible; new routes are design, not implemented. Explicit owner/channel context on every request, server validates ownership even if supplied IDs are valid. Zod request/response schemas; consistent envelope {ok,data} or {ok:false,error,code,correlationId}; 401/403/404/409/422/429 as appropriate; no raw secrets or stack trace. Stable pagination and UTC timestamps.
- /api/channels, /api/channels/:id/policy, /accounts, /memory: CRUD/version/revoke with owner control.
- /sources, /topics, /content, /revisions: source ingestion, shortlist, versioned briefs, format metadata.
- /workflows and /workflows/:id/{pause,resume,cancel}: enqueue/read/transition, idempotency key on mutation; async 202 with run ID for long jobs.
- /quality/:revisionId and /approvals: immutable report + exact revision hash and policy; invalidated on change.
- /publications: target account/placement, schedule and authorized submission, external receipt/reconciliation; no blind retries.
- /analytics, /experiments, /budgets: normalized snapshots, recommendations, caps and usage.
Use server-generated IDs, auth at boundary, transactional invariant checks, contract tests and backwards compatibility. Final endpoint names and schemas settled per phase design.
