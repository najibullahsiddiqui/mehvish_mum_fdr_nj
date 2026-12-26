# Known issues

Verified from source and the 2026-12-19 evening local run.

## Limitations

- Default text generation is the mock provider. `.env` sets `LLM_PROVIDER=mock`. Mock output is labeled. It is not genuine AI.
- Ollama, Kokoro, Piper, and ComfyUI were unavailable on 2026-12-19. `LOCAL_TTS_ENABLED=false`. `PIPER_BIN` is unset.
- Hindi speech fails closed when no Hindi voice is installed.
- Caption timing is approximate unless `LOCAL_ALIGN_ENABLED=true` and `LOCAL_ALIGN_URL` returns word times.
- Standard renders now use the EDL encoder. Random Rooms still concatenates shot clips, then loudness-normalizes.
- The 2026-12-19 evening benchmark shorts and long-form passed measured QC after loudness, peak, silence, and freeze repairs. Earlier same-day shorts had failed silence and freeze probes.
- Long-form benchmark D is 110 seconds, not 5–10 minutes.
- Premium adapters stay off by default. Image-to-video and lip sync have not been verified here.
- `local-tone` renders are rejected by `src/lib/quality/verify-media.ts`.
- Production build emits Turbopack warnings for dynamic filesystem tracing in media and export paths.
- Disk free space fell to about 9.8 GB after later assessments.
- No external storage root is configured on this workstation yet. Existing media remains under `outputs`.
- Free RAM during the 2026-12-20 hardware assessment was about 1.6 GB. Sequential model use is required.
- Production build now also traces `.env` and `.creatorpilot/machine.json` reads.
- Wikipedia pageviews are a public-interest proxy. If OpenSearch cannot resolve a title, search demand stays unavailable.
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
  <<<<<<< HEAD
- Commit `f268e43` has the subject `roko`.

## Pending remediation

- Owner decision on a local model install. Installation is still unauthorized.
- Genuine critic/final LLM passes remain blocked while the provider is mock.
- # Random Rooms cinematic EDL, generated character consistency, and lip sync remain incomplete.
- `docs/WORKSTATION_MIGRATION_GUIDE.md` is not in this tree.

## Pending remediation

- Wire or explicitly retire the EDL path for standard renders.
- Measured silence and freeze failures on local renders remain open.
- Random Rooms UI still expects ComfyUI keyframes before later stages unlock.
- A 7B local LLM was not installed. Free RAM is usually too low while sidecars are resident.
  > > > > > > > 655b61c90454d6fabccf877addba65581256c0ad
