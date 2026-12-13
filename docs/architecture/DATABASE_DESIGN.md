# Logical database design (proposed)
No schema migrations in CP2-00. PostgreSQL/Prisma; extend/backfill existing tables, not destructive replacement.

| Entity | Core keys and invariants |
|---|---|
| ChannelProfile / SocialAccount | channel ID; explicit owner scope; unique platform/externalAccountId; credential reference not plaintext |
| ChannelPolicyVersion / ChannelMemoryEntry | channel ID, immutable version, approval, provenance, effective period; no cross-channel retrieval |
| ContentSource / SourceSnapshot / CandidateTopic / ClaimEvidence | canonical source URL, hash, capture time, rights, claim/source relation; dedupe within channel |
| ContentItem / ContentRevision / RenderManifest | channel ID, version, format, source and policy snapshots, immutable manifest and render hash |
| WorkflowRun / Step / Attempt / ScheduleRule | channel ID, status, priority, nextRunAt, lease owner, fencing token, heartbeat, attempt, unique logical intent |
| GenerationJob / MediaAsset | reuse existing provider IDs, active partial indexes and hashes; scope through explicit ownership; retain prior approved versions |
| QualityReport / Approval | exact revision/render hash/policy version, severity, evidence, actor; changed revision invalidates approval |
| PublicationIntent | unique logical target account/revision/placement; external session/receipt, schedule UTC, UNKNOWN state; preserve historical YouTube publications |
| BudgetPolicy / CostReservation / UsageLedger | decimal or integer minor units, currency, caps, immutable attempt key, estimate/actual/unknown; transactionally reserve |
| MetricSnapshot / Experiment / PolicyRecommendation | platform/account/content/window/metric definition; idempotent snapshots; missing != zero; versioned approved policy |
| AuditEvent | actor, action, channel, target, correlation ID, safe metadata; append-only application contract |

Indexes: channelId + createdAt/status, nextRunAt/status, external IDs and idempotency; enforce FK and same-channel ownership. Use transaction for claiming, budgets and transition consistency; no network call inside transaction. Migration sequence expand → backup → backfill → validate → contract only with evidence; no dropped production data; test fresh and representative upgrade DB. CP2-D12 allows the CP2-00 representative database to be synthetic. Retention, encrypted backup and a tested production restore stay required before live operation. Existing schema/partial indexes authoritative until reviewed migrations.
