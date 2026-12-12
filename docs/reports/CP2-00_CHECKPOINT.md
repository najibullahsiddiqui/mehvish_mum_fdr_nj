# CreatorPilot integrated checkpoint · 12 December 2026

**HOLD** on CP2-00. CP2-01 closed. Direct governance changes only. Recovery parent for this documentation update is 0bf18130796a5b9d20a5a3e2b75fc416f68e0466. This is a reproducible red baseline. Last confirmed green main in this sequence was 104a0c4. Do not reset to it. The audited 3cdeffc8c2668d1fd70d174361dcb58e1d43bdc2 is a comparison source, not the integrated build.

## GitHub chronology

| PR | Main merge | Push CI | Meaning |
|---|---|---|---|
| [12](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/pull/12) | 104a0c4012a0913565395fe374daa24e7cb2e5d1 | [pass](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/48982011829) | Foundation and abortable reads |
| [11](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/pull/11) | 38acc4ec837bb471ea553c8e6a38a9cb284eb1dc | [fail](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49000849696) | Original M5 entered main |
| [13](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/pull/13) | aba910b144257d36d9a54403751499ccaac182ef | [fail](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49001151777) | Selective replacement also landed |
| [14](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/pull/14) | 0bf18130796a5b9d20a5a3e2b75fc416f68e0466 | [fail](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49001228944) | Audit of earlier candidate, no runtime repair |

Zero open PRs at query. The [independent audit](CP2-00_INDEPENDENT_AUDIT_3cdeffc.md) and [interim evidence](CP2-00_RECONCILIATION.md) apply to their named trees. Both M5 lines entered history despite the earlier selective-port recommendation. Reapplying either branch would duplicate work.

## Verification boundary

At 0bf1813 GitHub job 150718204010 passed install, client generation, schema validation and clean PostgreSQL migration deployment. Lint failed. Typecheck, tests and build skipped. Separate local Node 24.24.0 checkout ran npm ci --no-audit, Prisma generate and validate successfully. npm audit reported zero vulnerabilities. ESLint found one error at ReferenceManager.tsx:44 and four warnings. TypeScript reported four TS2300 locations at production-service.ts:5,13. Vitest passed 125 tests in 38 files. Next build failed on both duplicate Qwen names. No coverage percentage measured. No fresh browser, representative database, live service or media acceptance run. CI uses Node 22. Source tree 2b6ea95bf4133f638fb894e24b15b0667369eaf7.

## Historical inventory

Paths below are relative to src unless noted. Historical completion means a capability landed. Runtime parity still needs F01–F09. For 1–5 use the early plan and e7df39f inventory, which bundles these capabilities without independent phase sign-offs. For 6–10 use delivered history rather than the older proposed 14-step sequence.

| Historical work | Implementation and test anchors | Disposition |
|---|---|---|
| 1 stabilization | lib/project-create, project-export, serializers and corresponding tests, prisma/schema.prisma at repo root | Preserve existing planning data and exports. R19 |
| 2 providers | lib/providers/registry, mock, Claude, Ollama, Qwen, retry/timeout tests and lib/ai/generation-policy | Retain provider interfaces. R17/20 partial, no hard-cap proof |
| 3 characters | CharacterStudio, lib/random-rooms/service and schemas tests | Preserve relationships, reference ownership and recurring cast. R06/19 |
| 4 rooms | RoomStudio, room-service.test.ts and prompt-context snapshots | Preserve continuity and room assets. R06/19 |
| 5 episodes | EpisodeStudio, planning-service, manifest and validation tests | Preserve scenes, dialogue, shots and prompts. R06, long-form still open |
| 6 media | 5f6bdf2, media/storage, runpod/client and config tests, ProductionStudio | Retain storage and polling. R08, live execution unverified |
| 7 production | 9e263eb, tts/client tests, media/download, production-service | Voice, keyframe and video paths present. R07/08 blocked end to end |
| 8 renderer | 904f7e9, render/plan.test.ts, render/service and RenderStudio | Keep FFmpeg assembly. R07/11, playable output unverified |
| 9 automation | 18047ef, AutomationStudio, pipeline.test.ts and pipeline-service | Retain staged advancement and review. R12/13 lack durable orchestration and full QC proof |
| 10 release | 132a585, ReleaseStudio, release-service and youtube/config tests | Keep drafts, YouTube upload and analytics. R10/14/15 lack placement and recovery evidence |
| UI overhaul | 286fb16, app/page.tsx mounts CreatorCockpit, which still mounts CreatorDashboard. RandomRoomsStudio gates episode work | Both interfaces intentional. R19/21 browser replay required |
| M1 | 1ecbf57, d143451 release tables and f131099 Prisma persistence | Earlier missing-table finding addressed in migrations. Verify backed-up upgrade and release rows |
| M2 | 3c5f0d7, generation-safety.test.ts, job-runner, 47af3e3 retains prior assets | Keep idempotency and polling. Ambiguous submission still unsafe |
| M3 | cb1a687, comfyui client/config/workflow tests and provider dispatch | Retain optional provider and local output handling. No pod acceptance |
| M4 | c077a51, 498b242 constraints, reference-service, pipeline-service, keyframe review API | Keep primary packs and approval gate. Test delayed mutations and bypass rejection |
| M5 | #11 and #13, keyframe-planning and qwen-keyframe-workflow tests, media-generation/safe-off.test.ts | Graph and helpers present. Mixed wiring broken. No verified WAN video workflow |
| CP2-00 | #12–14, ab07e1d dependency refresh, CI flags and audit | Preserve all non-conflicting changes. Earlier green results are historical |

[Feature register](../product/FEATURE_REGISTER.md) covers all 22 IDs. Remaining gaps include R01/02 isolation and account lifecycle, R03 scoped versioned memory, R04/05 discovery and evidence, R09 Instagram, R16 controlled learning and R18 recovery. R06–08 and R10–15 have reusable components only. R17 and R19–22 remain constrained by the risks below. Do not infer readiness from existing screens.

## Remote branch inventory

Generated by ancestry and unique commit comparison against the checkpoint. Keep all refs. Integrated tips require no action. Phase 8 scratch aliases have zero independent changes and are superseded as integration sources. No evidence establishes intentional abandonment of unique work.

| Remote branch | Tip | Unique commits | Disposition |
|---|---|---:|---|
| audit/cp2-00-3cdeffc | 6624f07 | 0 | Integrated |
| cp2-00/m5-reconciliation | f2d0295 | 0 | Integrated |
| creatorpilot-v2-autopilot-audit | 1b675f9 | 0 | Integrated |
| m1-data-release-hardening | d8c99dc | 0 | Integrated |
| m2-generation-safety | 1870a2f | 0 | Integrated |
| m3-comfyui-pod-provider | 0101d7b | 0 | Integrated |
| m4-reference-packs-keyframe-approval | 8a73407 | 0 | Integrated |
| m5-wan-workflows-live-pod | fd4d0e5 | 0 | Integrated |
| main | 0bf1813 | 0 | Baseline |
| phase-cp2-00-engineering-foundation | 5066576 | 0 | Integrated |
| phase10-publishing-analytics-ui | ba02ef6 | 0 | Integrated |
| phase6-runpod-media-foundation | 5f6bdf2 | 0 | Integrated |
| phase7-voice-image-production | 9e263eb | 0 | Integrated |
| phase8-final-renderer | 9e263eb | 0 | Superseded alias |
| phase8-final-renderer-tempcheck | 9e263eb | 0 | Superseded alias |
| phase8-final-renderer-work | 9e263eb | 0 | Superseded alias |
| phase8-renderer-final | 9e263eb | 0 | Superseded alias |
| phase8-renderer-final2 | 9e263eb | 0 | Superseded alias |
| phase8-renderer-final3 | 904f7e9 | 0 | Integrated |
| phase8-renderer-impl | 9e263eb | 0 | Superseded alias |
| phase9-end-to-end-automation | a5baeaf | 0 | Integrated |
| runpod-deployment-workers | 27d350f | 4 | Defer smoke worker |
| ui-overhaul-connected-workflow | e3dde2e | 0 | Integrated |

The unmerged worker comprises 8a32211 handler, 8a23e2d dependency, 6f6f26c Dockerfile and 27d350f instructions. It echoes input and reports worker and GPU metadata. It performs no content generation. Preserve as a reference for CP2-09 only. Before any selective reuse remove sensitive echo/identifiers, pin and scan dependencies and image, isolate privileges and test offline. No deployment or GPU authorization.

## Prioritized risk register

| Priority | Evidence and impact | Control and owner |
|---|---|---|
| P0 | ReferenceManager effect regressed and duplicate composeQwenKeyframePrompt and validateQwenKeyframeReferences imports break integration | Engineering F01, halt feature work |
| P0 | Lost provider response can leave FAILED while remote work may exist. job-runner also fails stale submissions and expired leases. New attempts risk duplicate charges | F04 Engineering, keep external calls off and quarantine unknown outcomes |
| P1 | Generic ComfyUI sends only first character, count 0/1 despite broader asset metadata. Mixed cast ordering can change reference identity | F02 Engineering, verify payload and stored IDs per provider |
| P1 | Initial reads and mutation refreshes can race owner changes, stale assets may become actionable | F03 Engineering, guard owner and request lifetime |
| P1 | Release reads youtubeVideoId before unconditional UPLOADING update. Concurrent and lost-response safety unproven | F04/F07 QA, deny live upload, reproduce offline |
| P1 | Representative data and media recovery unverified. Earlier upgrade was synthetic | F05 Data/QA, require isolated restore evidence |
| P1 | Browser smoke omits complete workflows. Authorization, secrets, egress, media access and spending gates insufficient for exposure | F06/F07 Security and QA, isolated fixtures only |
| P2 | Four lint warnings, tracked compiler cache churn, scoped Effect override, unknown unpublished workstation changes | F08 record warning disposition, exclude generated churn, reassess override and retain documented limitation |

## Integration order

Freeze features. Compare 3cdeffc to current main before editing. At the checkpoint the only source deltas are components/random-rooms/ReferenceManager.tsx and lib/random-rooms/production-service.ts. Preserve valid changes from both lines. Follow [execution and QA instructions](CP2-00_HANDOFF.md). Never revert both merges wholesale. A revert to this checkpoint restores the prior broken state, so verify recovery explicitly.
