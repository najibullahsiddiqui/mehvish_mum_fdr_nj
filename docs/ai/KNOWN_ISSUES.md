# Known issues

Verified from source and the 2026-12-20 local run.

## Limitations

- This laptop has Intel Iris Xe shared graphics and 16 GB RAM. Image-to-video and lip sync are not practical here.
- ComfyUI is not installed. `COMFYUI_ENABLED=false`. With `MEDIA_GENERATION_PROVIDER=openvino-local`, Random Rooms keyframes come from the local image sidecar and shot clips are FFmpeg motion over the keyframe.
- Local Random Rooms keyframes are text-to-image only. Character reference sheets are not used, so Rex and Glitch do not stay visually consistent across shots. Owner review is required before approval.
- Local images use a 4-step LCM model at 512 on the short side, upscaled to the frame. Expect soft detail and occasional anatomy errors. No safety checker runs in the OpenVINO GenAI pipeline; prompts come from the owner's own scripts.
- Standard slides without the image sidecar are moving gradients with text. They are FFmpeg slides, not AI images.
- After Ollama is unloaded, free RAM was about 3.3 GB while the studio and sidecars were running. Diffusers on CPU is impractical at that budget. OpenVINO on the iGPU fits.
- Caption timing is approximate unless `LOCAL_ALIGN_ENABLED=true` and `LOCAL_ALIGN_URL` returns word times. The local sidecar does return measured times when it is running.
- `compileEdlToFfmpeg` is retired and unwired. If revived, fix these first: frame size is hardcoded to 1080x1920, the second loudnorm pass passes the whole JSON as `measured_I`, and the music-duck graph reuses the consumed `[voice]` label. Music beds would also need a licensed source.
- Renders made before 2026-12-20 13:30 fail measured QC (silence, freeze, loudness). Standard renders after the batch-1 fix pass every measured probe. Old renders were not re-rendered in place.
- Kokoro narrates fast. On QC copy `cmxvjtqtk0000xkyzzsb7hn8x`, 10 of 24 caption lines read above 17 chars/s (peak 22.5). Measured lines are burned and the count is reported in `caption-timing.json`. A slower default voice speed is not set.
- Random Rooms `RR_EP_0002` used local FFmpeg motion cards. Those pictures are not AI-generated images.
- Premium adapters stay off by default.
- `local-tone` renders are rejected by `src/lib/quality/verify-media.ts`.
- Production build emits Turbopack warnings for dynamic filesystem tracing in media and export paths.
- Next.js development overlay reports a React `eval()` CSP warning. Production build does not use that overlay.
- The connected One Touch volume reports Healthy. Windows does not identify whether that USB disk is HDD or SSD. Earlier volume inspection also showed filesystem warning folders `FOUND.000` / `FOUND.001`. Do not format the drive.

## Test gaps

- On this machine `npx vitest run <folder>` can fail every file with "Cannot read properties of undefined (reading 'config')". Use `npm test -- <folder>` instead.

- Default `npm test` skips database race tests unless the database is loopback `cp2_sql`. Local isolated run on 2026-12-20: 9 passed.
- Windows file-symlink tests stay skipped on win32. Junction checks cover the Windows directory case.

## Documentation debt

- Historical files under `docs/CURRENT_STATE.md`, `docs/architecture/SYSTEM_ARCHITECTURE.md`, testing strategy, engineering standards, product scope, and the master roadmap now carry CP2-D14 banners. Their older bodies remain for traceability.
- `docs/WORKSTATION_MIGRATION_GUIDE.md` is not in this tree.

## Pending remediation

- Random Rooms UI still expects ComfyUI keyframes before later stages unlock.
- A 7B local LLM was not installed. Free RAM is usually too low while sidecars are resident.
