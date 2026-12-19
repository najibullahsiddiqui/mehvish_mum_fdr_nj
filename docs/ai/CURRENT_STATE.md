# Current state

Verified 2026-12-19 on this workstation. Git HEAD remains `23e515d8225904235b0ad1186d97b7d71674b17d`. The working tree also contains uncommitted knowledge, documentation, and local-ops fixes from this reconciliation. No phase is owner-accepted by this verification.

## Verified 2026-12-19

- Typecheck PASS. Lint PASS with 7 warnings. Prisma schema valid.
- `npm test`: 278 passed, 11 skipped. Isolated `cp2_sql` tests: 9 passed.
- Production build PASS, with 4 Turbopack filesystem-tracing warnings.
- Local start, after the `npm.cmd` launcher fix: database, FFmpeg, Windows speech, mock LLM.
- Produce workflow `cmxuop8cp0001xktkenukt55e` completed. Short render used Windows speech. Export ZIP was written with `published: false`.
- Backup dumped `creatorpilot`. Restore wrote disposable `cp2_local_restore` with matching counts `projects=12, episodes=2, renders=12` and 432 media files. `creatorpilot` was preserved.
- Disk free on `C:` was about 19.1 GB.

## Working locally

- Channel dashboard, discovery, analytics persistence, workflow queue, and manual export.
- Windows speech narration and FFmpeg renders for a standard short.
- Random Rooms planning and a local episode render path remain in the tree. Characters include Glitch and Rex.
- Creative-layer code is present: script roles, retention pipeline, ASS captions, EDL compiler, voice router, measured probes, rights records, CSV import, originality checks, and Creative Director UI.
- Quality profiles refuse to call mock text genuine AI.
- `tsx` workers and database scripts load `.env` when a key is unset. `local:start` copies `.env` into the launcher process before starting the app and worker.

## Not complete

- Default text generation is mock. `.env` sets `LLM_PROVIDER=mock`.
- Caption word timing is approximate unless a local alignment service is enabled.
- Standard and Random Rooms renders still use `buildRenderTimeline`. The EDL compiler is not the default path.
- The 2026-12-19 short passed server quality, but measured silence and freeze probes failed.
- P1 features are partial. P2 and P3 premium adapters are off by default.
- Phases CP2-03 through CP2-09 remain `IN_PROGRESS`. CP2-00 is conditionally accepted. CP2-01 and CP2-02 are marked DONE in the tracker. None of this verification is owner acceptance.

## Blockers

- Genuine AI script generation needs an installed local model or an explicitly approved paid provider.
- Hindi speech needs an installed Hindi voice. The 2026-12-19 voice list was English only.
- Ollama, Kokoro, Piper, and ComfyUI were unavailable on 2026-12-19.
- Image-to-video and lip sync are not verified on this machine.

## Priority

Keep the local studio usable. Do not download models or enable paid providers without owner approval. Do not treat mock scripts or color-plate renders as genuine AI production.
