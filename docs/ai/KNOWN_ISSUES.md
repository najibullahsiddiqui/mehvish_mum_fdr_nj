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
  <<<<<<< HEAD
- Commit `f268e43` has the subject `roko`.

## Pending remediation

- Owner decision on a local model install. Installation is still unauthorized.
- Genuine critic/final LLM passes remain blocked while the provider is mock.
- # Random Rooms cinematic EDL, generated character consistency, and lip sync remain incomplete.
- `docs/WORKSTATION_MIGRATION_GUIDE.md` is not in this tree.

## Pending remediation

- A 7B local LLM was not installed. Free RAM is usually too low while sidecars are resident.
  > > > > > > > 655b61c90454d6fabccf877addba65581256c0ad
