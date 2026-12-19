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

## Test gaps

- Default `npm test` skips database race tests unless the database is loopback `cp2_sql`. Local isolated run on 2026-12-20: 9 passed.
- Windows file-symlink tests stay skipped on win32. Junction checks cover the Windows directory case.

## Documentation debt

- Historical files under `docs/CURRENT_STATE.md`, `docs/architecture/SYSTEM_ARCHITECTURE.md`, testing strategy, engineering standards, product scope, and the master roadmap now carry CP2-D14 banners. Their older bodies remain for traceability.
- Commit `f268e43` has the subject `roko`.

## Pending remediation

- Owner decision on a local model install. Installation is still unauthorized.
- Genuine critic/final LLM passes remain blocked while the provider is mock.
- Random Rooms cinematic EDL, generated character consistency, and lip sync remain incomplete.
