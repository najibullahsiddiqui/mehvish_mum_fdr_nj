# Known issues

Verified from source and the 2026-12-19 local run.

## Limitations

- Default text generation is the mock provider. `.env` sets `LLM_PROVIDER=mock`. Mock output is labeled. It is not genuine AI.
- Ollama, Kokoro, Piper, and ComfyUI were unavailable on 2026-12-19. `LOCAL_TTS_ENABLED=false`. `PIPER_BIN` is unset.
- Hindi speech fails closed when no Hindi voice is installed. The 2026-12-19 Windows voice list was English only.
- `src/lib/tts/synthesize.ts` maps a successful Piper or Indic Parler result to `provider: "windows-speech"` in `SpeechResult`. The router still records the real provider.
- Caption timing is approximate unless `LOCAL_ALIGN_ENABLED=true` and `LOCAL_ALIGN_URL` returns word times.
- Standard and Random Rooms renders still use `buildRenderTimeline`. `compileEdlToFfmpeg` is not the default render path.
- The 2026-12-19 produce render passed server quality, but measured `silence_segment` and `freeze_segment` probes failed. `measuredPassed` was false.
- Premium adapters stay off by default. Image-to-video and lip sync have not been verified here.
- `local-tone` renders are rejected by `src/lib/quality/verify-media.ts`.
- Production build emits Turbopack warnings for dynamic filesystem tracing in media and export paths.

## Test gaps

- Default `npm test` skips database race tests unless the database is loopback `cp2_sql`. Local isolated run on 2026-12-19: 9 passed.
- Windows file-symlink tests stay skipped on win32. Junction checks cover the Windows directory case.

## Documentation debt

- Historical files under `docs/CURRENT_STATE.md`, `docs/architecture/SYSTEM_ARCHITECTURE.md`, testing strategy, engineering standards, product scope, and the master roadmap now carry CP2-D14 banners. Their older bodies remain for traceability.
- Commit `23e515d` has the subject `imple`.

## Pending remediation

- Wire or explicitly retire the EDL path for standard renders.
- Measured silence and freeze failures on the local short remain open.
- Owner decision on a local model install. Disk free space was about 19.1 GB on 2026-12-19. Installation is still unauthorized.
