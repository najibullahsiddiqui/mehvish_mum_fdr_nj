# CreatorPilot V2 — Reel Feature Gap Analysis
Date: 2026-12-12 | Baseline main c077a51a164f8bb2228a18907d0d3559209db2a3
Source: user-supplied igexport-Dgm44UEPAA3.mp4 (126 seconds), sampled visuals/captions and previous review. Creator claims and dashboard appearance are not verified business outcomes or architecture. No independent audio transcription. Reference is a product benchmark, not a spec to clone.

## Reel observations
Approximate time windows: 0:00–0:16 claimed 1.6 lakh views in one day; 0:16–0:43 production dashboard, seven reels in production and self-directed content production claim; 0:40–0:56 autopilot idea discovery; 0:56–1:04 analytics; 1:04–1:32 graph-like internal brain and design/behavior guidelines; 1:33–1:49 claimed quality-control checks. Multi-page operation and publishing are described in the earlier reel review; exact count and platforms are not independently verified in this pass. No evidence of the creator's source code, cost, revenue, technical implementation or guaranteed virality.

## Status definitions
Static = source code exists; runtime not established. Partial = related existing capability but benchmark scope unmet. Gap = no dedicated implementation identified in complete tree and selected source review. All proposed thresholds are engineering targets subject to owner approval, not measured results.

| ID | Benchmark capability | Existing evidence (pinned paths) | Status | Required V2 outcome | Phase |
|---|---|---|---|---|---|
| G01 | Central operations cockpit | CreatorCockpit.tsx, CreatorDashboard.tsx, dashboard-data.ts | Partial | Real per-channel queue, blockers, costs and next releases; clearly label demo | 2 |
| G02 | Many independent page brains | api/channel/route.ts findFirst, ChannelProfile | Partial | Explicit channel ID everywhere; scoped guidelines, language, audience, history and versioned policy | 1 |
| G03 | Content discovery on autopilot | api/generate/research/route.ts, prompts.ts, Idea/ResearchBrief | Partial | Scheduled permitted RSS/API/manual source connectors; canonicalize, provenance, ranking | 3 |
| G04 | Topic selection and originality | Idea Bank + research and script routes | Partial | Topic scoring, freshness, similarity, editorial policy and dedupe per channel | 3 |
| G05 | Persistent intelligence / graph | ChannelProfile; Random Rooms prompt-context, characters, rooms | Partial | Structured memory and change history; retrieval scoped by channel; graph UI optional, no need to train a model | 1/3 |
| G06 | Script and storyboard | ScriptVersion, planning-service.ts, Episode/Scene/Shot/DialogueLine | Static | Generic content brief and short-form template contract; retain series mode | 4 |
| G07 | Asset creation | production-service.ts, RunPod/ComfyUI/TTS adapters, MediaAsset | Static | Low-cost template path, approved/licensed assets, optional GPU; runtime smoke tests | 4 |
| G08 | Automatic video editing | render/service.ts, render/plan.ts, RenderStudio | Static | Worker-driven 9:16 render, captions, audio normalization and preview | 4 |
| G09 | Multiple videos simultaneously | GenerationJob, active-job indexes, job-runner.ts | Partial | Durable bounded-concurrency workflow queue, per-channel fairness, restart recovery | 2 |
| G10 | Production autopilot without browser | AutomationStudio.tsx 8s timer; job-runner.ts polls existing jobs | Partial | Server-driven scheduler from idea to review, persistent stages and pause | 2 |
| G11 | Technical quality controller | pipeline-service.ts, keyframe/final reviews, render validation | Partial | FFprobe and frame inspection, dimensions, duration, audio, safe areas, captions, asset integrity | 5 |
| G12 | Editorial quality / fake-news checks | ResearchBrief referenceLinks and manual approval | Gap | Claim-to-evidence checks, freshness/contradiction and risk escalation; cannot guarantee truth | 5 |
| G13 | Rights and originality checks | MediaAsset metadata, review | Partial | License/provenance records, similarity checks, disclosure and block unknown rights | 5 |
| G14 | Automatic revise / reject | regenerateProductionTarget and explicit manual rejection | Partial | Bounded targeted repair, immutable revisions, hard-stop on budget/failure | 5 |
| G15 | Scheduled publishing | release-service.ts, YouTubeClient, RandomRoomsPublication | Partial | Durable release intents, account-scoped dedup, reconciliation; private-first YouTube | 6 |
| G16 | Instagram Reels publishing | No Instagram adapter/route in audited tree | Gap | Official permitted Meta API, professional account, scoped consent, status poll, manual export fallback | 6 |
| G17 | Performance dashboard | RandomRoomsAnalyticsSnapshot, PerformanceEntry, analytics route | Partial | Scheduled normalized platform metrics, windows and comparisons; API availability-dependent | 7 |
| G18 | Learning and feedback | performance generation route + journal | Partial | Versioned experiment recommendations, comparison cohorts, explicit policy approval/rollback | 7 |
| G19 | Safe operating cost | provider flags, idempotency, generation logs | Partial | Atomic budget reservations and actual/estimated costs, caps and unknown-charge reconciliation | 2 |
| G20 | Autonomous multi-page operation | Combined manual/episode-oriented features | Gap | Demonstrate isolated two-channel execution only after single-page pilot passes | 8 |

## Important distinction
CreatorPilot currently solves structured video planning, recurring-character production, approval and YouTube release. V2 adds independent content discovery, generic faceless short-form formats, durable workflow scheduling, editorial QA, multi-platform release and learning. The graph visualization from the reel is not evidence of a knowledge graph or custom-trained model; structured relational memory is the initial design.

## MVP boundary
One existing page, two original short videos/day, one low-cost template, manual final approval, official account connection or manual export, no public auto-posting until authorized. Start with non-news original content to reduce factual/rights risk. 30-day/60-video pilot is a proposed validation design, not a commitment or forecast; measure quality, spend, completion, failures, retention and shares rather than guaranteed growth. No copying viral videos or scraping restricted sources. No need for fifteen pages, custom model, vector DB, agent framework, distributed services or paid video for every scene.
