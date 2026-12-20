# Handover

Live resume document for any AI coding agent. Update it after every significant batch. No secrets here.

Last updated: 2026-12-20 by Claude Code (took over from Cursor, which stopped when its credits ran out).

## Current objective

Finish the owner-authorized new-workstation setup and local AI activation for the CreatorPilot local studio (scope CP2-D14), then close the measured-quality gaps on real local renders. Free local software and model downloads are authorized. Paid APIs, push, deploy, and publishing are not.

## Where Cursor stopped

Cursor's last commit is `655b61c` ("latest imple", 2026-12-20 12:34 +0530). It added the Kokoro and alignment sidecars, the resource manager, embedding checks, the local Random Rooms producer script, and refreshed `docs/ai`. The tree was clean at handover. The remaining items from `docs/ai/KNOWN_ISSUES.md` were not started:

1. Measured QC fails on real renders (silence, freeze, and loudness).
2. No visual generation provider. ComfyUI is not installed and no image weights exist.
3. Random Rooms UI gates later stages on ComfyUI keyframes.
4. EDL compiler is not the default render path.

## Workstation

- Dell Latitude 7420, Windows 11 Pro, Intel Iris Xe (shared memory), 16 GB RAM. Free RAM is often 1 to 3 GB while sidecars run.
- `C:` about 29 GB free. External `D:` One Touch, exFAT, 1.8 TB, about 1 TB free. Windows reported the `D:` volume health as `Warning` on 2026-12-20 (earlier `Healthy`). Do not format it. Back up important outputs.
- PostgreSQL 15 service `postgresql-x64-15` running. Application database `creatorpilot`.

## Installed providers and models (verified 2026-12-20)

All weights are on `D:/CreatorPilot-Storage`. No partial downloads were found.

| Provider | Runtime | Model / data | Status |
|---|---|---|---|
| LLM | Ollama (`%LOCALAPPDATA%/Programs/Ollama`), `OLLAMA_MODELS` on `D:` | `qwen2.5:3b` (1.9 GB) | Working, port 11434 |
| Embeddings | Ollama | `nomic-embed-text` (274 MB), 768 dims | Working |
| TTS English | Kokoro ONNX sidecar `scripts/sidecars/kokoro_server.py`, Python 3.12 venv on `D:` | `kokoro-v1.0.onnx`, `voices-v1.0.bin` | Working, port 8880 |
| TTS fallback | Piper on `D:/.../runtimes/piper` | en_US lessac/amy, en_GB alan, hi_IN priyamvada/rohan | Installed |
| TTS last resort | Windows speech `scripts/windows-speech.ps1` | System voices | Working |
| Alignment | faster-whisper sidecar `scripts/sidecars/align_server.py` | `Systran/faster-whisper-base` | Working, port 8091 |
| Render | FFmpeg 9.1 (WinGet Gyan) | — | Working |
| Image generation | OpenVINO GenAI 2026.5.1 sidecar `scripts/sidecars/image_server.py` (telemetry opted out) | `OpenVINO/LCM_Dreamshaper_v7-int8-ov` (MIT, 2.3 GB) in `models/image/`, compiled-kernel cache 1.6 GB in `cache/openvino/` | Working, port 8092, Iris Xe GPU, about 10 s per warm 512x896 image |

## Active configuration (keys only, values in `.env`)

`LLM_PROVIDER=ollama`, `OLLAMA_MODEL=qwen2.5:3b`, `OLLAMA_EMBED_ENABLED=true`, `LOCAL_TTS_ENABLED=true` (Kokoro 8880), `LOCAL_ALIGN_ENABLED=true` (8091), `LOCAL_IMAGE_ENABLED=true` (8092, `LOCAL_IMAGE_DEVICE=GPU`, `LOCAL_IMAGE_STEPS=4`), `RENDER_ENABLED=true`, `COMFYUI_ENABLED=false`, `RUNPOD_ENABLED=false`, `ALLOW_PAID_AI=false`, `ALLOW_CLOUD_AI=false`, `YOUTUBE_PUBLISH_ENABLED=false`, `CONTENT_QUALITY_PROFILE=lightweight_local`, `CREATORPILOT_STORAGE_ROOT`, `MEDIA_GENERATION_PROVIDER=openvino-local` (Random Rooms keyframes from the local sidecar; was `comfyui` with ComfyUI disabled), `MEDIA_ROOT`, `MODEL_STORAGE_ROOT`, `BACKUP_ROOT`, `HF_HOME`, `TORCH_HOME`, `OLLAMA_MODELS` all under `D:/CreatorPilot-Storage`.

Start everything: `npm run local:start` (app on http://localhost:3132). Sidecars only: `scripts/start-sidecars.ps1`.

## Completed requirements

See the [implementation tracker](delivery/IMPLEMENTATION_TRACKER.md). CP2-00 conditionally accepted by the owner. CP2-01 and CP2-02 done. CP2-03 through CP2-09 are `IN_PROGRESS` with local evidence, not owner-accepted.

## Test results

- 2026-12-20 baseline at `655b61c`: `npm run typecheck` PASS. `npm test` 278 passed, 11 skipped (79 files passed, 3 skipped).
- 2026-12-20 after batch 1: typecheck PASS, lint 0 errors / 7 warnings, `npm test` 298 passed, 11 skipped (81 files passed, 3 skipped).
- 2026-12-20 after batch 2: typecheck PASS, lint 0 errors / 7 warnings, `npm test` 314 passed, 11 skipped (83 files passed, 3 skipped), `npm run build` PASS with 4 Turbopack warnings.
- 2026-12-20 after batch 3: typecheck PASS, lint 0 errors / 7 warnings, `npm test` 321 passed, 11 skipped, isolated `cp2_sql` 9 passed.
- Real Random Rooms keyframe through the service: asset `cmxvkny690001m0yz0vqdca1q` (`RR_EP_0002`, shot `cmxvfq6rb000im4yz4s8chkvw`), GPU, 62 s cold, status `READY`. Motion clip check: playable 720x1280 H.264, 3 s. Not approved.
- Image sidecar benchmark on Iris Xe GPU at 512x896, 4 steps: first-ever call 203 s (kernel compile), cached cold load + image 28 s, warm image 9.5 s. Free RAM with model loaded about 3.4 GB after Ollama unload.
- Real render with AI pictures: QC copy `cmxvk95x9000050yz6lx38mbm`, 6/6 scene images on GPU (71 s), total 139 s, all measured checks PASS (-15.0 LUFS, -1.4 dBTP).
- Real renders after batch 1 (`scripts/qc-verify-render.ts`): short `cmxvjmoi70000xoyzp1oc3m2m` PASS all measured checks at -14.7 LUFS; long `cmxvjos9a0000noyz84dmulp0` PASS at -14.8 LUFS, 148 s; short `cmxvjtqtk0000xkyzzsb7hn8x` PASS with burned karaoke ASS (24 lines, 10 above 17 chars/s, reported).

## Failed attempts and causes

- Cursor 2026-12-19: `local:start` failed because `Start-Process npm` is not Win32. Fixed by using `npm.cmd`.
- Cursor 2026-12-20 installed `diffusers` 0.43 and CPU `torch` 2.16 in the `D:` venv but downloaded no image weights. Those packages are kept and unused. Claude Code used `openvino-genai` instead (no torch needed, uses the iGPU).
- Bug found 2026-12-20: Cursor commit `23e515d` recorded Random Rooms voice jobs as provider `local-speech`, but the lease reaper and reconciliation match `local-tts`. Fixed back to `local-tts`.
- `npx vitest run src/lib/random-rooms` fails every file on startup on this machine. `npm test -- src/lib/random-rooms` passes. Cause not investigated.
- First image prompts leaked the `[QC verify]` topic tag and a "Global visual note:" label. `cleanPromptText` now strips both.
- Cursor 2026-12-20: Stable Diffusion via ComfyUI judged impractical on Iris Xe with about 3 GB free RAM. ComfyUI was not installed.
- FFmpeg 9.1 `silenceremove` with `stop_periods=-1` did not shorten inner Kokoro pauses. Replaced with `silencedetect` + `aselect` cuts in `src/lib/render/audio-trim.ts`.
- Single-pass `loudnorm` landed at -15.3 LUFS on a short. A measured linear second pass now lands within -14 ±1.
- Manifest validation failed when scene durations became fractional. Chapter offsets and duration are now rounded.
- Measured QC on 2026-12-20 renders: `silence_segment` (8 gaps of 0.6 to 1.15 s at scene boundaries, caused by `ceil(spoken + 0.35)` scene padding), `freeze_segment` (static `color` + `drawtext` slides), and loudness (-25.5 LUFS against a -14 ±1 target, no normalization). Diagnosed by Claude Code on 2026-12-20 on project `cmxvdsrh00008wcyzrcnbvdmb`.

## Pending tasks (in order)

1. DONE 2026-12-20: standard render measured QC (see test results).
2. DONE 2026-12-20: local OpenVINO image provider active for standard renders, provenance recorded, export disclosure added.
3. DONE 2026-12-20: Random Rooms `openvino-local` provider for keyframes and keyframe-motion clips; cockpit unlocks both stages with honest labels.
4. DONE 2026-12-20: EDL compiler retired as a render path (defects listed in `docs/ai/KNOWN_ISSUES.md`); code kept unwired.
5. Owner review: approve or reject the `READY` local keyframe for `RR_EP_0002`, then generate its keyframe-motion clip from the cockpit and render the episode.
6. Character consistency for local keyframes: an IP-Adapter or img2img pass with the character reference sheets is not available in OpenVINO GenAI `Text2ImagePipeline`. Evaluate `Image2ImagePipeline` with the primary character reference as init image.
7. Slower Kokoro speed (for example 0.9) so fewer caption lines exceed 17 chars/s. Needs an owner decision because it lengthens videos.

## Latest local Git checkpoint

`ad00bfa` (Claude Code, batch 3), followed by a docs-only handover commit. Earlier: `ed0dbe5` batch 2, `51ed072` batch 1, `0dac2bb` handover files, `655b61c` Cursor's last commit. Update this line after each batch.

## Exact next action

Engineering: pending task 6. Prototype `openvino_genai.Image2ImagePipeline` in `scripts/sidecars/image_server.py` (new `/img2img` endpoint, same model folder) using the primary `CHARACTER_REFERENCE` asset as the init image at strength about 0.6, then compare Rex consistency across three shots against the text-to-image keyframe `cmxvkny690001m0yz0vqdca1q`. Owner: tasks 5 and 7.

Runtime note: the image sidecar was left running on port 8092 at the end of the 2026-12-20 session (model unloaded, idle). Kokoro 8880, alignment 8091, and Ollama 11434 were also running. The app on 3132 was not running.

Previous next action (done): pending task 3. Read `src/lib/random-rooms/production-service.ts` and the keyframe/media generation path (`MEDIA_GENERATION_PROVIDER`, ComfyUI provider) and add an `openvino-local` image provider that calls `src/lib/image/local-image.ts`. Keep the image sidecar out of RAM while Kokoro runs (generate keyframes, unload, then voice).

Previous next action (done): install `openvino-genai` into the `D:` Python venv (dry run resolved openvino 2026.5.1 with no conflicts), opt out of OpenVINO telemetry, download `OpenVINO/LCM_Dreamshaper_v7-int8-ov` into `D:/CreatorPilot-Storage/models/image/`, add an image sidecar beside `scripts/sidecars/kokoro_server.py`, and benchmark GPU vs CPU at 512x512, 4 steps.
