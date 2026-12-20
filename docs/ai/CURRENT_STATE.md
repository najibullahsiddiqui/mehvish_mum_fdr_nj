# Current state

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

## Not complete

- ComfyUI is not running. Standard renders use the local OpenVINO image sidecar when it is running. Random Rooms pictures are still local motion cards, not AI images.
- Image-to-video, Wan, LTX-Video, and lip sync are not practical on Intel Iris Xe with 16 GB RAM.
- Caption word timing is measured only while the alignment sidecar is running.
- Standard and Random Rooms renders still use `buildRenderTimeline`. The EDL compiler is not the default path.
- P1 features are partial. P2 and P3 premium adapters are off by default.
- Phases CP2-03 through CP2-09 remain `IN_PROGRESS`. None of this verification is owner acceptance.

## Blockers

- Cinematic image and video generation need a discrete GPU this laptop does not have.
- Free RAM often falls near 1 GB while the studio, Kokoro, and alignment sidecars are running. Heavy jobs must stay sequential.
- Random Rooms keyframes are not reference-guided. Character consistency across shots is weak.

## Priority

Keep the local studio usable with Ollama, Kokoro, measured captions, and external storage. Do not enable paid providers. Do not treat mock scripts, test tones, or motion-card renders as genuine AI images or cinematic video.
