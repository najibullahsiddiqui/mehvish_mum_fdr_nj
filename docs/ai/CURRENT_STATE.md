# Current state

## 2026-12-26: Content Studio 2.0

Dashboard `/studio` makes videos from a topic through the database workflow (`studio` runs, `src/lib/studio/`). The older sections below describe the state on 2026-12-20. Details and limits: top of `docs/HANDOVER.md`. Not owner-accepted.

Verified 2026-12-20 on this Dell Latitude 7420 workstation. Git HEAD remains `f268e43a0981fdabf8a3f9f52c3675094c20087b`. The working tree contains uncommitted local-ops, sidecar, resource-manager, and knowledge updates from this setup. No phase is owner-accepted by this verification.

## Verified 2026-12-20

- Typecheck PASS. Lint PASS with 7 warnings. Prisma schema valid.
- `npm test`: 278 passed, 11 skipped. Isolated `cp2_sql` tests: 9 passed.
- Production build PASS, with 4 Turbopack filesystem-tracing warnings.
- Local app at `http://localhost:3132`. Health: database, FFmpeg, Ollama `qwen2.5:3b`, Kokoro local TTS, Hindi voices.
- Genuine Ollama produce workflows completed for an educational short, a storytelling short, and a long-form explainer. Narration is Kokoro `local-tts`. Caption timing is measured.
- Random Rooms `RR_EP_0002` rendered locally with Kokoro dialogue and FFmpeg motion cards. Image-to-video was not used.
- Embeddings: `nomic-embed-text`, 768 dimensions. Related cosine 0.736, unrelated 0.306.
- External storage is `CreatorPilot-Storage` on the connected One Touch volume. Models, media, caches, and runtimes live there.

## Working locally

- Channel dashboard, discovery, analytics persistence, workflow queue, and manual export.
- Ollama text generation, Kokoro and Piper speech, Windows speech fallback, faster-whisper measured captions, and FFmpeg renders.
- Random Rooms planning and a local episode render path. Characters include Glitch and Rex.
- Creative-layer code is present: script roles, retention pipeline, ASS captions, EDL compiler, voice router, measured probes, rights records, CSV import, originality checks, and Creative Director UI.
- Quality profiles refuse to call mock text genuine AI.
- Resource manager checks RAM, disk, and external storage, and unloads Ollama before later heavy jobs when free RAM is low.
- `tsx` workers and database scripts load `.env` when a key is unset. `local:start` copies `.env`, checks storage, and starts sidecars when the runtime is present.

## Verified 2026-12-20 afternoon (Claude Code)

- Measured QC now passes on genuine Ollama + Kokoro renders: short QC copy `cmxvjmoi70000xoyzp1oc3m2m` (50.6 s, -14.7 LUFS, -1.5 dBTP) and long QC copy `cmxvjos9a0000noyz84dmulp0` (148.2 s, -14.8 LUFS, -1.4 dBTP). Black, silence, and freeze each 0.
- Fixes: narration edge trim and inner pause compression to 0.4 s, frame-aligned scene timing, moving gradient slides, two-pass loudness to -14 LUFS in the shared encoder, `silencedetect` now runs as an audio filter, and the ebur128 summary is read from stderr. Before these fixes the silence probe could never pass and loudness was never recorded.
- Karaoke ASS captions are burned for measured timing, split into short lines. Before this fix the ASS step always threw on whole-scene lines and the render fell back to one SRT cue per scene, cut at 180 characters.
- `npm test`: 298 passed, 11 skipped. Typecheck PASS. Lint 0 errors, 7 warnings.

- Local AI image generation is active. `openvino-genai` 2026.5.1 is installed in the `D:` venv with telemetry opted out. `OpenVINO/LCM_Dreamshaper_v7-int8-ov` (MIT, 2.3 GB) is in `D:/CreatorPilot-Storage/models/image/`. Iris Xe GPU: about 10 s per warm 512x896 image. QC copy `cmxvk95x9000050yz6lx38mbm` rendered 6 of 6 AI scene pictures on GPU in 71 s and passed every measured check (-15.0 LUFS).
- `npm test` 314 passed, 11 skipped. Build PASS with the same 4 Turbopack warnings.

- Random Rooms can use the local provider: `MEDIA_GENERATION_PROVIDER=openvino-local`. Real keyframe asset `cmxvkny690001m0yz0vqdca1q` for shot `cmxvfq6rb000im4yz4s8chkvw` (`RR_EP_0002`) was generated on GPU in 62 s and left `READY` for owner review. The keyframe-motion clip path produced a playable 3 s 720x1280 clip in a scratch folder. Nothing was approved.
- Voice jobs now record provider `local-tts`, which the lease reaper and reconciliation expect. Since `23e515d` they recorded `local-speech`, so a crashed voice job would have stayed active forever.
- `npm test` 321 passed, 11 skipped. Isolated `cp2_sql` tests 9 passed.

## Verified 2026-12-20 session 2 (Claude Code)

- `D:` volume: read-only `chkdsk` found file, directory and volume-bitmap corruption, 0 bad sectors. New media, caches and the segmentation model went to `C:/CreatorPilot-Staging`; CreatorPilot data is backed up and checksum-verified at `C:/CreatorPilot-SafetyBackup/2026-12-20`. Repair awaits the owner.
- Live EDL engine renders every standard project and Random Rooms episode; the EDL is validated, stored in `EditDecisionList`, written as `edl.json`, and linked from the manifest. It applies camera moves, wide/tight cuts, crossfades with whooshes, hook punch-in and impact, titles, progress bar, original procedural music ducked under the voice, captions and two-pass loudness.
- Narration pacing is decided per scene (re-voice once, only if faster than target, floor 0.85).
- Random Rooms keyframes are reference-guided (room plate, U2-Net cutout composite, img2img 0.42) from local reference candidates. Characters without a voice get default casting (Rex `am_puck`, Glitch `bf_emma`).
- 49.6 s short render `cmxvmy499000108yzmh2egold` for project `cmxvdsrh00008wcyzrcnbvdmb`: every measured check PASS (-14.3 LUFS). `RR_EP_0002` review animatic (watermarked, no assets created): every measured check PASS. Nothing approved.
- `npm test` 353 passed, 11 skipped. Typecheck PASS. Lint 0 errors, 7 warnings. Build PASS.

## Not complete

- ComfyUI is not running. Standard renders and Random Rooms keyframes use the local OpenVINO image sidecar when it is running. Random Rooms clips are FFmpeg motion over an approved keyframe, not image-to-video.
- Image-to-video, Wan, LTX-Video, and lip sync are not practical on Intel Iris Xe with 16 GB RAM.
- Caption word timing is measured only while the alignment sidecar is running.
- The old EDL compiler is retired; renders use the live EDL executor.
- Session 3: a reusable creative workflow (`src/lib/creative/`): content styles, script validation with evidence, hook variants, stepwise local writing, shot-level storyboard, CLIP-checked pictures with regeneration, parallax, colour grade, mood-following score, styled captions, and a creative gate separate from technical QC that names corrections and never predicts virality. First real run produced a 42.7 s draft that failed the gate; the fixes it exposed are in. Remaining showcases are blocked by the `D:` incident.
- Session 3: a media library at `/library` (and cockpit "Media Library") lists every generated video from staging and read-only `D:` with an in-app player, status (review draft, draft, approved, exported, showcase), folder, path, download and ZIP actions, artifact links, a browser playback check, and the character look gallery.
- P1 features are partial. P2 and P3 premium adapters are off by default.
- Phases CP2-03 through CP2-09 remain `IN_PROGRESS`. None of this verification is owner acceptance.

## Blockers

- **Update 21:05: `D:` is readable again; data verified by hash (Ollama models, all media). Likely the password-protected drive locked itself during sleep. The earlier exFAT errors still need a repair after a backup.** Earlier: 2026-12-20 19:20: `D:` became unreadable after the laptop woke from sleep ("does not contain a recognized file system", folders empty, files read as zeros). Every model and the Python runtime are on `D:`, so new productions cannot run. Nothing was written to `D:` and no repair was run. See `docs/HANDOVER.md`.

- Cinematic image and video generation need a discrete GPU this laptop does not have.
- Free RAM often falls near 1 GB while the studio, Kokoro, and alignment sidecars are running. Heavy jobs must stay sequential.
- Random Rooms character consistency depends on the owner choosing primary references; LCM Dreamshaper has no identity conditioning, so drift remains.
- The `D:` volume needs repair. Repair is blocked until a healthy drive of at least 800 GB exists for a full verified backup (owner condition). All CreatorPilot writes now go to `C:/CreatorPilot-Staging`; `D:` is read only (models, older media).

## Priority

Keep the local studio usable with Ollama, Kokoro, measured captions, and external storage. Do not enable paid providers. Do not treat mock scripts, test tones, or motion-card renders as genuine AI images or cinematic video.
