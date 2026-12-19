# CreatorPilot V2 — System Architecture

Current local architecture is [docs/ai/ARCHITECTURE.md](../ai/ARCHITECTURE.md). CP2-D14 is the current operating scope: private single-user local use, no login, no OAuth, no automatic publishing, no public deployment. Manual export is the delivery path.

The remainder of this file is the earlier CP2-SCOPE-1.0 proposed architecture. It is kept for traceability. Auth, TLS reverse-proxy deployment, official publishing adapters, and public endpoints are deferred. They are not current local acceptance gates.

Baseline CP2-SCOPE-1.0; proposed architecture locked for phased design, not implemented.
Retain Next.js App Router/TypeScript/Tailwind, Prisma/PostgreSQL, existing provider interfaces and Random Rooms. Modular monolith plus independent worker; no Redis/vector DB/new microservice without measured need and decision record.

## Component boundaries
- Operations cockpit: channel switcher, health, calendar, jobs, quality, approvals, release, analytics and budget. Show demo/live distinctly.
- Platform core: owner auth, channel/account authorization, credential vault reference, channel policy and asset ownership.
- AI Brain: versioned policy, structured memory, evidence and scoped prompt context. Provider registry returns validated schemas.
- Discovery/research: permissioned source adapters, snapshots, canonical dedupe, ranking, provenance and claim evidence. Treat retrieved text as untrusted.
- Workflow: durable PostgreSQL scheduler, worker lease/fencing, heartbeat, stage idempotency, retry classification, budget reservation and reconciliation.
- Standard production: brief -> script -> storyboard -> licensed/original visual assets -> voice/captions -> deterministic FFmpeg render. Vertical short and landscape long form. Cinematic adapter: existing Random Rooms, TTS, RunPod/ComfyUI, approved keyframes, render.
- Quality: technical probe, visual sampling, editorial/rights evidence, repair and version-bound human approval.
- Publishing: official Instagram and YouTube adapters, publication intent and independent platform placement. Protect against ambiguous external outcomes. Manual export fallback.
- Analytics: immutable snapshots by platform/account/window, experiments and recommendations. Policy changes require approval.
- Operations: structured logs and metrics, backup/restore, deployment manifests and health probes.

## Deployment topology
Private owner access -> TLS reverse proxy -> Next.js web/API -> Postgres and protected media root. Separate worker processes share DB and media or approved object-store abstraction. Provider network egress allowlisted. Secrets supplied through environment/secret store, never client bundle. No public endpoint before authentication and authorization gates. Local dev mock, staging isolated, production credentials separate. Docker artifacts, migrations as explicit release step, volume backup and recovery drills.

## Content contracts
A channel owns content items and revisions; each revision references policy version, provenance, manifest and rendered asset hash. One revision may yield multiple platform-specific renditions and placements. Shorts/Reels share eligible vertical MP4; long form uses configurable multi-scene landscape timeline, captions, chapter metadata and thumbnail. Adapters validate current provider format and account capabilities before submission. No forced reuse when rights differ.

## Architecture evolution
Keep current endpoints and existing data; additive migration/backfill and regression. Move long synchronous rendering to worker. Preserve provider safe-off and manual approval. See DATABASE_DESIGN, AI_BRAIN_DESIGN, WORKFLOW_ENGINE; detailed audit and previous roadmap remain historical inputs.
