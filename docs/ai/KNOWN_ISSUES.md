# Known issues

Verified from source and the 2026-12-20 local run.

## Limitations

- This laptop has Intel Iris Xe shared graphics and 16 GB RAM. Image-to-video and lip sync are not practical here.
- ComfyUI is not installed. `COMFYUI_ENABLED=false`. With `MEDIA_GENERATION_PROVIDER=openvino-local`, Random Rooms keyframes come from the local image sidecar and shot clips are FFmpeg motion over the keyframe.
- Random Rooms keyframes are reference-guided when a character has a `CHARACTER_REFERENCE` asset (plate + cutout composite + img2img at strength 0.42). Consistency depends on the reference: until the owner marks a primary, the oldest local candidate is used and the keyframe metadata says `referencesAllPrimary: false`. The cutout keys out the reference's flat background; busy backgrounds cut out badly. LCM Dreamshaper has no IP-Adapter or identity conditioning, so faces and proportions still drift between shots. Owner review is required before approval.
- Local images use a 4-step LCM model at 512 on the short side, upscaled to the frame. Expect soft detail and occasional anatomy errors. No safety checker runs in the OpenVINO GenAI pipeline; prompts come from the owner's own scripts.
- Standard slides without the image sidecar are moving gradients with text. They are FFmpeg slides, not AI images.
- After Ollama is unloaded, free RAM was about 3.3 GB while the studio and sidecars were running. Diffusers on CPU is impractical at that budget. OpenVINO on the iGPU fits.
- Caption timing is approximate unless `LOCAL_ALIGN_ENABLED=true` and `LOCAL_ALIGN_URL` returns word times. The local sidecar does return measured times when it is running.
- `compileEdlToFfmpeg` is retired and unwired; the live executor `src/lib/edit/live.ts` replaced it. Music is an original procedural pad generated in the filter graph, so it carries no third-party rights; it is simple and repetitive (four chords, four seconds each). A licensed music file can be used through `music.source: "file"` with a `licenseId`.
- Renders made before 2026-12-20 13:30 fail measured QC (silence, freeze, loudness). Standard renders after the batch-1 fix pass every measured probe. Old renders were not re-rendered in place.
- Kokoro narrates fast. Adaptive pacing now re-voices only scenes that read faster than their target, down to 0.85 speed, and records `pacing` in `caption-timing.json`. Lines can still exceed 17 chars/s after that; they are burned and counted, not dropped.
- Random Rooms `RR_EP_0002` used local FFmpeg motion cards. Those pictures are not AI-generated images.
- Premium adapters stay off by default.
- `local-tone` renders are rejected by `src/lib/quality/verify-media.ts`.
- Production build emits Turbopack warnings for dynamic filesystem tracing in media and export paths.
- Next.js development overlay reports a React `eval()` CSP warning. Production build does not use that overlay.
- External `D:` (One Touch, exFAT) volume health is `Warning`, operational status "Full Repair Needed", and `fsutil dirty query D:` reports the dirty bit (2026-12-20). The physical disk reports Healthy; SMART counters are not available over USB; the event log has no disk errors for 14 days. A read-only `chkdsk D:` was started 13:52 and was still reading (about 1 GB a minute, 50 GB by 14:43) at the end of the session. Until the owner runs a repair (`chkdsk D: /f`, which needs exclusive access), new media and image caches were written to `C:/CreatorPilot-Staging` (see HANDOVER). Irreplaceable data is backed up and checksum-verified on `C:/CreatorPilot-SafetyBackup/2026-12-20`; that is the same laptop, so a second off-machine copy is still recommended. Earlier inspection showed `FOUND.000` / `FOUND.001`. Do not format the drive.

## Test gaps

- On this machine Vitest sometimes fails every file at startup with "Cannot read properties of undefined (reading 'config')" or "failed to find the runner". It happens with `npx vitest run <folder>`, with `npm test -- <folder>`, and occasionally with plain `npm test`. Re-running plain `npm test` has always passed. Cause not investigated.

- Default `npm test` skips database race tests unless the database is loopback `cp2_sql`. Local isolated run on 2026-12-20: 9 passed.
- Windows file-symlink tests stay skipped on win32. Junction checks cover the Windows directory case.

## Documentation debt

- Historical files under `docs/CURRENT_STATE.md`, `docs/architecture/SYSTEM_ARCHITECTURE.md`, testing strategy, engineering standards, product scope, and the master roadmap now carry CP2-D14 banners. Their older bodies remain for traceability.
- `docs/WORKSTATION_MIGRATION_GUIDE.md` is not in this tree.

## Pending remediation

- A 7B local LLM was not installed. Free RAM is usually too low while sidecars are resident.
