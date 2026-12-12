# CreatorPilot V2 — Autonomous Content Engine Roadmap
Date: 2026-12-12 | Proposed implementation, not completed work
Baseline: c077a51a164f8bb2228a18907d0d3559209db2a3
Dependencies: [audit](CREATORPILOT_V2_CODEBASE_AUDIT.md), [gap analysis](CREATORPILOT_V2_REEL_GAP_ANALYSIS.md)

## Product decision
Private personal app first; one existing Instagram page as proposed pilot, two original reels per day. Preserve Random Rooms and YouTube workflows. Generic short-form template engine alongside cinematic GPU series. Default all paid/cloud/publication flags OFF; user approval required for actual paid or public operations. No new repo, framework migration, SaaS billing, or custom model training. Proposed decisions below can be revised before implementation.

## Target architecture
Next.js cockpit/API -> PostgreSQL durable workflow and policy store -> independent worker process -> provider adapters (LLM, sources, TTS, FFmpeg, optional RunPod/ComfyUI, publisher) -> asset store -> QA -> approval -> release -> analytics -> versioned policy recommendations. PostgreSQL queue using transactional claim/lease/fencing and SKIP LOCKED; retain existing generation runner initially. Redis/BullMQ or pgvector only if profiling demonstrates need. Keep local media storage with protected paths and backup; add object-store abstraction later if deployment requires reachable media URLs. Do not assume current VPS or credentials exist.

## Logical model (proposed; names may adapt after schema design)
- ChannelProfile (extend existing), ChannelPolicyVersion, ChannelMemoryEntry: immutable effective policy + scoped guidelines and evidence; explicit channelId required on operational content.
- SocialAccount: channelId, platform, externalAccountId, status, credential reference; unique platform/account; encrypted secrets outside normal API payloads.
- ContentSource, SourceSnapshot, CandidateTopic, ContentBrief, ClaimEvidence: canonical source URL, timestamp, hash, rights, trust, text/excerpt, claim mapping; policy-approved ingestion only.
- ContentItem, ContentRevision, ProductionPlan, RenderManifest: channel-scoped, content type, asset pointers, template/version and policy snapshot; reuse existing VideoProject/Episode via adapters and existing MediaAsset/GenerationJob, do not duplicate binary storage.
- WorkflowRun, WorkflowStep/Attempt, ScheduleRule: stage, target, priority, lease owner, fencing version, heartbeat, nextRunAt, attempt count, idempotency key, error, cancellation.
- QualityReport/QualityCheck, Approval: revision + asset hash + policy version, check evidence/severity/decision; changes invalidate approval.
- PublicationIntent: target account + revision/placement, scheduledAt UTC, external receipt/session, status, unique logical intent; preserve RandomRoomsPublication history and backfill carefully.
- BudgetPolicy, CostReservation, UsageLedger: currency, estimated/actual/unknown, provider receipt, unique attempt key; atomic caps and conservative reservation.
- MetricSnapshot, Experiment, PolicyRecommendation: platform/time window/metric definition, baseline/variant, evidence and approved changes.
- AuditEvent: actor, correlation ID, action, target, policy version, result; redact tokens/PII. Index channelId/status/nextRunAt; validate same-channel links with tests/constraints; migration expand/backfill/validate/contract and backups.

## Workflow contract
DISCOVERED -> SHORTLISTED -> RESEARCHED -> SCRIPTED -> PLANNED -> PRODUCING -> RENDERED -> QA_PENDING -> QA_PASSED -> APPROVAL_PENDING -> APPROVED -> SCHEDULED -> PUBLISHING -> PUBLISHED -> ANALYZED.
Side states: BLOCKED, RETRY_WAIT, REJECTED, CANCELLED, UNKNOWN_EXTERNAL_RESULT, FAILED. Manual mode = individual stages; approval mode = worker to approval; full autopilot = explicitly enabled allowlisted format + account + policy + budget, no bypass of hard quality gates. Any revision change invalidates prior approval and scheduling. Pause blocks new side effects, allows safe reconciliation. Use UTC storage and channel timezone scheduling; daylight/overlap tested. Worker claims transactionally; no network call inside DB transaction. Use lease fencing, heartbeat, idempotent intent, backoff, dead-letter/blocked state, bounded repair and restart reconciliation. External exactly-once cannot be promised; unknown outcomes require reconciliation.

## Phase delivery plan
Each phase: feature branch, small PR, migrations if needed, mock-safe tests, updated docs, exact SHA/evidence, no merge without owner review. Effort is planning estimate in focused engineering days, not delivery promises or vendor approval estimates.

| Phase | Work packages / outputs | Depends | Estimate |
|---|---|---|---|
| CP2-00 Baseline | Fix ReferenceManager lint; resolve warnings appropriately; green CI; compare local cee5514 if available; check auth/runtime/dependencies, docs parity and backup | None | 1–3d |
| CP2-01 Identity & memory | Owner auth/authorization; channel-scoped data, default-channel migration, versioned policy and structured memory; channel switcher and isolation tests | 00 | 3–5d |
| CP2-02 Workflow & cost | Durable queue/worker, scheduler, pause/resume, job reconciliation, budget ledger, operational cockpit, observability; adapt existing generation sweep | 01 | 4–7d |
| CP2-03 Discovery & editorial | Allowed RSS/manual/API adapters, evidence store, ranking, dedupe and topic review, grounded research, prompt-injection isolation, policy snapshots | 01/02 | 3–6d |
| CP2-04 Production | Generic short-form plan/template, legal assets, voice/captions, worker FFmpeg, preview, reuse GPU optional; manifest and immutable revisions | 02/03 | 4–7d |
| CP2-05 QA | FFprobe checks, frame sampling/safe area, claim and rights checks, review UI, bounded regeneration, approval hash | 04 | 3–6d |
| CP2-06 Release | Official Instagram and existing YouTube adapter, account-scoped credentials, intent/reconciliation, scheduler, private/draft or manual export fallback | 02/05 | 4–8d + approvals |
| CP2-07 Analytics | Snapshot jobs, metric normalization, experiment dashboard, controlled learning recommendations | 06 | 3–5d |
| CP2-08 Pilot & hardening | Backups/restore, kill switch, operational dashboard, one-page approval pilot, second isolated page only after pass | 00–07 | 3–5d engineering + pilot observation |

Total indicative engineering effort 28–52 days plus external approvals/runtime setup and 30-day proposed observation; sequencing can overlap only after prerequisites. Avoid asserting firm dates.

## Phase acceptance gates
00: fresh Postgres migration and upgrade backup test; lint, typecheck, tests, build green; report actual commands and exact SHA; no paid calls.
01: two channels with same names/topic cannot access each other's data via UI or direct API; existing data backfill verified; unauthorized mutation rejected; secrets redacted.
02: close browser/restart worker mid-run and resume; two workers cannot execute same claimed step; stale lease fencing; budget cap blocks simultaneous reservations; UNKNOWN costs held; pause prevents new paid/public calls; test all with fake provider and clock.
03: duplicate sources collapse, fetch restricted by trusted URLs/network and timeouts; hostile source instructions treated as data; missing evidence blocks factual claims; ranking reproducible, rights recorded.
04: render one original 9:16 1080x1920 MP4 (proposed 20–45 seconds) using low-cost authorized assets, captions and voice; FFprobe metadata, deterministic timeline and safe local paths; fixture-based test; Random Rooms regression. Real provider execution separately authorized.
05: corrupt, clipped, unlicensed, unsupported/factually ungrounded fixtures fail hard gates. QA score advisory; approval tied to exact render and policy. Maximum two repair attempts proposed, budget permitting; uncertain claims go manual. No absolute fake-news prevention.
06: mocked upload collision, 429, timeouts, expired OAuth, unknown success and reconciliation tests. Explicit account verification and current official platform requirements before live; no browser bot or private API workaround. Private YouTube smoke only with consent; Instagram may not support private test publishing, use test account/authorized post or export. No public posting by default.
07: missing metrics marked unavailable, not zero; compare like-for-like platform and age; repeated sync idempotent; changes proposed not self-applied; rollback policy version.
08: one page, 2/day target, 30-day observation, 60 planned originals. Proposed gates: 100% posted revisions have approval/provenance/budget record; zero duplicate posts or unauthorized paid calls; at least 95% scheduled items reach review by due time excluding documented external outages; measure cost/reel, QA pass rate, failures, retention/shares/follower change. No viral or revenue guarantee. Require explicit owner signoff before increasing autonomy or channel count.

## API and UI worklist (design, not existing routes)
Channel switcher + /api/channels, /api/channels/:id/policy, /sources, /topics, /content; /api/workflows/:id/{pause,resume,cancel}; /api/quality/:revisionId; /api/approvals; /api/publications; /api/analytics; /api/budgets. Apply explicit channel ownership on all endpoints, stable pagination, idempotency for side effects and structured errors. UI: Operations, Channel Brain, Discovery, Editorial Calendar, Production, Quality & Approval, Release, Analytics, Cost & Settings. Display live/sample mode, failure cause, next action, queue age, approval and spend. Preserve existing screens/API contracts during rollout.

## Cost and operating policy
Start with mock and local TTS/FFmpeg; optional local LLM if hardware supports it, cloud only authorized. Use licensed reusable footage or original template graphics; no GPU for every shot. Proposed budget: owner-configured hard cap initially zero paid spend; calculate per-reel cost from LLM tokens + media/TTS + compute + storage/egress + retries; no fabricated provider prices. Reserve worst-case known cost transactionally; unknown price blocks automatic calls, unknown result holds reservation. Require daily/monthly/channel limits and per-run limits. Track estimated and settled separately. CPU/GPU concurrency configurable. Pilot scale is not a promise of monetization.

## First implementation ticket: CP2-00
1. Start from audited main SHA; compare any local checkpoint safely before merging.
2. Reproduce CI failure; fix ReferenceManager.tsx effect pattern and relevant warnings without blanket disables.
3. Ensure CI forces all external generation/render/publish/analytics OFF; add tests for safe-off defaults.
4. Run full clean checks with PostgreSQL 16 and mock, include migration deploy and existing workflow tests; record exact results. Investigate dependency advisories and upgrade only with explicit rationale.
5. Document private network/auth boundary; no external deployment until R02 closed. Reconcile README/CURRENT_STATE/IMPLEMENTATION_STATUS with actual features and verification.
6. Open reviewable PR with evidence; CP2-01 starts only after baseline accepted. This audit branch contains documents only; no product code or production configuration changes.
