# CreatorPilot V2 — Existing Codebase Audit
Date: 2026-12-12 | Status: static audit; conditional GO for stabilization, NO-GO for unattended production
Baseline: [main c077a51a164f8bb2228a18907d0d3559209db2a3](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/commit/c077a51a164f8bb2228a18907d0d3559209db2a3)

## Scope and method
Read the complete non-truncated Git tree and branch inventory; inspect README, CURRENT_STATE, IMPLEMENTATION_STATUS, schema/model inventory, package/CI, channel and research routes, prompts, dashboard data, pipeline, automation UI and route, worker, generation safety and migration, production, render, media download, release and YouTube client. Selected large files reviewed by relevant source excerpts, not every line. Reopened the supplied 126-second reel via sampled frames and visible captions; no independent audio transcription or verification of creator claims. No local checkout, new tests, deployment, credentials, paid calls or publishing. Findings apply to the pinned main SHA; local November checkpoint and other branches are not audited/merged. 19 remote branches listed; no creatorpilot-pilot-fixes branch in returned inventory. Do not assume branch names imply unmerged work.

## Executive decision
Retain Next.js App Router, TypeScript, Prisma/PostgreSQL, existing provider boundary, production and release code. Keep personal single-user deployment. Add a generic channel-scoped content operations layer alongside Random Rooms, not a rewrite. Treat existing workflows as regression contracts. No new queue service or vector DB until measured need. Main is not release-green.

## Baseline verification
[CI run 39395776133, 2026-10-20](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/39395776133), job 118538023434: npm ci, prisma generate, prisma validate, migrate deploy passed; lint failed (1 error, 4 warnings); typecheck, tests and build skipped. Error ReferenceManager.tsx:39:10, setState synchronously within effect (load invocation). Historical IMPLEMENTATION_STATUS (Aug 29) says Phase 10 CI passed; that is not the current baseline result. README also says no YouTube auto-upload while release code exists; reconcile documentation. No claim of 118 current passing tests. CI uses Node 22, PostgreSQL 16, mock LLM, safe-off flags; explicitly disable every external capability in CI.

## Evidence register
Paths below refer to the pinned SHA and can be opened from the commit tree. Static = implementation visible, not runtime acceptance.

| ID | Area | Evidence | Assessment |
|---|---|---|---|
| A01 | App and data | package.json; prisma/schema.prisma; .github/workflows/ci.yml | Single Next package with relational models and Vitest; reuse. |
| A02 | Channel identity | src/app/api/channel/route.ts: GET/PATCH findFirst ordered by creation; src/lib/dashboard-data.ts | Singleton-oriented behavior; cannot guarantee independent multi-page scope. |
| A03 | Research | src/app/api/generate/research/route.ts; src/lib/ai/prompts.ts buildResearchPrompt | LLM generation from topic, notes and referenceLinks, persisted ResearchBrief. No verified source ingestion/retrieval in this route. |
| A04 | Creative planning | schema: Idea, VideoProject, ScriptVersion, ThumbnailPack, UploadPack; generate routes; RandomRoomsSeries, Character, RoomProfile, Episode, Scene, Shot, DialogueLine | Strong structured planning and continuity; generic short-form pipeline not established. |
| A05 | Provider abstraction | README; src/lib/providers/*; src/lib/ai/generation-policy.ts and generation-runner.ts tree | Claude/mock/Ollama boundary, paid/cloud controls, logs; Qwen documented placeholder. Validate actual provider availability; preserve deterministic steps. |
| A06 | Media jobs | src/lib/random-rooms/production-service.ts:195,336,478,746; RunPod/ComfyUI/TTS modules | Image, approved keyframe-to-video, voice and external sync code exists. Live execution unverified. |
| A07 | Generation protection | src/lib/random-rooms/generation-safety.ts; prisma/migrations/20261020081000_generation_job_safety/migration.sql | Hash/idempotency, active-job partial unique indexes, asset provider-job uniqueness. Preserve and test concurrent attempts. |
| A08 | Automation | src/components/random-rooms/AutomationStudio.tsx:55-81; src/app/api/random-rooms/automation/route.ts; pipeline-service.ts:119-247 | UI timer advances episode every 8s; advance syncs jobs, creates missing media, blocks on approvals/failures and renders. Not durable end-to-end scheduling. |
| A09 | Worker | scripts/generation-runner.ts; src/lib/random-rooms/job-runner.ts | 5s default sweep, process-local running flag, stale submission/lease handling and due provider polling (20/job batch). Does not schedule ideas, advance all episode stages or publish. |
| A10 | Rendering | src/lib/render/service.ts:49-189; render/plan.ts; README and status doc | Local FFmpeg, timeline/captions, voice mix, asset persistence. Long synchronous render call (20-minute timeout); move to durable worker before scaling. |
| A11 | Review | pipeline-service.ts:250-326; keyframes/review and automation/review routes | Explicit keyframe and final approve/reject, regeneration; no independent source/rights/visual scoring engine established. |
| A12 | Publishing | prisma RandomRoomsPublication episodeId @unique; release-service.ts:67-178; youtube/client.ts:48-96 | Approval-gated YouTube upload, scheduling and video-ID duplicate check; one publication per episode and no Instagram adapter identified. |
| A13 | Analytics | release-service.ts:184-221; RandomRoomsAnalyticsSnapshot; PerformanceEntry; generate/performance route | YouTube snapshot sync + journal infrastructure; automatic experiment-to-policy feedback loop not evidenced. |
| A14 | Runtime mode | dashboard-data.ts fallback; README | Sample-mode dashboard on DB outage; clearly separate demo from live and fail closed for all side effects. |
| A15 | Security boundaries | channel and automation routes; src/lib/api.ts; src/lib/media/download.ts; render/service.ts:193-200 | Zod and path-root check exist; selected routes lack visible request auth guard; generic error helper returns error.message. Remote downloader follows redirects and buffers response before post-size check. Confirm network boundary, add authentication and safe streaming/URL checks. |

## Prioritized risk register
| ID | Severity | Finding / risk | Required closure |
|---|---|---|---|
| R01 | P0 | Baseline CI red; subsequent checks skipped | Fix lint without disabling rules; full green CI, clean DB migration, existing workflow regression. |
| R02 | P0 before external exposure | Private app assumptions; auth not evident in inspected routes | Owner authentication, CSRF/origin protections for cookie mutations, authorization on every resource, private network default, secret-safe errors/logs; negative API tests. No claim of exploitability without deployment review. |
| R03 | P0 before autopilot | Browser-driven advancement; no durable workflow scheduler | DB-backed state machine, claim/lease/fencing, resumable stages, bounded retries, pause switch, crash and concurrent-worker tests. |
| R04 | P0 before publishing | release-service read/check then UPLOADING then external call; concurrent upload/ambiguous success risk (not reproduced) | Atomic claim, unique intent, persist remote upload session/receipt, reconciliation before retry; never blindly reupload after unknown result. |
| R05 | P0 before paid automation | Existing allow flags are not a monetary budget | Per-channel/day/month caps; atomic reservation, settlement, unknown cost hold; bounded attempts and provider reconciliation. |
| R06 | P1 | Remote media download redirect/SSRF, memory and timeout risk | Trusted provider hosts, validated redirects/IPs with network egress guard, streaming byte cap and timeout, MIME/magic checks, atomic writes. |
| R07 | P1 | Singleton ChannelProfile and episode-unique publishing | Add channel ownership/explicit context, target-account-scoped publication uniqueness, backfill and isolation tests. |
| R08 | P1 | No verified discovery/provenance or QA policy engine | Source IDs, snapshots, evidence-linked claims, rights records, hard gates and manual escalation. |
| R09 | P1 | FFmpeg tied to request lifecycle; output/lease race possible | Worker execution, per-attempt staging paths, atomic commit, timeout/heartbeat and cleanup; test concurrency. |
| R10 | P1 | Provider output/DB partial failures | Reconcile ambiguous submission, keep job receipts, retries with backoff; preserve original inputs and approved artifacts. |
| R11 | P2 | Documentation drift; dependency and runtime compatibility unverified | Update canonical status, dependency audit, reproducible release checklist. |
| R12 | P2 | No verified unattended analytics loop | Time-windowed metric normalization, versioned recommendations and bounded human-approved learning. |

## Preserve / extend / avoid
Preserve existing APIs and Random Rooms data, provider defaults and safety guards, manual approval, release history, seeds and migration history. Extend rather than replace provider interfaces, GenerationJob and MediaAsset; use adapters for existing and new content formats. No mass regeneration, production data modification, auto-publishing, paid generation, branch merge or dependency upgrade in this audit.

## Acceptance baseline
Run npm ci; npm run prisma:generate; npx prisma validate; npx prisma migrate deploy (fresh and backed-up upgrade DB); npm run lint; npm run typecheck; npm test; npm run build; mock browser workflow; owner-auth negatives; explicit runtime smoke checks for TTS/FFmpeg/RunPod/ComfyUI/YouTube when authorized. Record exact SHA, command outputs and skipped items. No production GO until P0 controls and real private pilot pass.

Companions: [feature gap matrix](CREATORPILOT_V2_REEL_GAP_ANALYSIS.md) and [implementation roadmap](CREATORPILOT_V2_DEVELOPMENT_ROADMAP.md).
