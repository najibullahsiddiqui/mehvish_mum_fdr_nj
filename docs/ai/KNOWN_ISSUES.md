# Known issues

Verified from source and the 2026-12-20 local run.

## Limitations

- This laptop has Intel Iris Xe shared graphics and 16 GB RAM. Image-to-video and lip sync are not practical here.
- ComfyUI is not installed. `COMFYUI_ENABLED=false`. Random Rooms keyframe and video stages stay locked in the UI.
- After Ollama is unloaded, free RAM was about 3.3 GB while the studio and sidecars were running. That is below a practical Stable Diffusion 1.5 CPU budget.
- Caption timing is approximate unless `LOCAL_ALIGN_ENABLED=true` and `LOCAL_ALIGN_URL` returns word times. The local sidecar does return measured times when it is running.
- Standard and Random Rooms renders still use `buildRenderTimeline`. `compileEdlToFfmpeg` is not the default render path.
- The 2026-12-20 produce renders passed playable media, caption, and duration checks. Measured `silence_segment` and `freeze_segment` probes failed. `measuredPassed` was false.
- Random Rooms `RR_EP_0002` used local FFmpeg motion cards. Those pictures are not AI-generated images.
- Premium adapters stay off by default.
- `local-tone` renders are rejected by `src/lib/quality/verify-media.ts`.
- Production build emits Turbopack warnings for dynamic filesystem tracing in media and export paths.
- Next.js development overlay reports a React `eval()` CSP warning. Production build does not use that overlay.
- The connected One Touch volume reports Healthy. Windows does not identify whether that USB disk is HDD or SSD. Earlier volume inspection also showed filesystem warning folders `FOUND.000` / `FOUND.001`. Do not format the drive.

## Test gaps

- Default `npm test` skips database race tests unless the database is loopback `cp2_sql`. Local isolated run on 2026-12-20: 9 passed.
- Windows file-symlink tests stay skipped on win32. Junction checks cover the Windows directory case.

## Documentation debt

- Historical files under `docs/CURRENT_STATE.md`, `docs/architecture/SYSTEM_ARCHITECTURE.md`, testing strategy, engineering standards, product scope, and the master roadmap now carry CP2-D14 banners. Their older bodies remain for traceability.
- `docs/WORKSTATION_MIGRATION_GUIDE.md` is not in this tree.

## Pending remediation

- Wire or explicitly retire the EDL path for standard renders.
- Measured silence and freeze failures on local renders remain open.
- Random Rooms UI still expects ComfyUI keyframes before later stages unlock.
- A 7B local LLM was not installed. Free RAM is usually too low while sidecars are resident.
