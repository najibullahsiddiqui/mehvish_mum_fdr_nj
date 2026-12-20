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
| Image generation | none | none | Not installed (see next action) |

## Active configuration (keys only, values in `.env`)

`LLM_PROVIDER=ollama`, `OLLAMA_MODEL=qwen2.5:3b`, `OLLAMA_EMBED_ENABLED=true`, `LOCAL_TTS_ENABLED=true` (Kokoro 8880), `LOCAL_ALIGN_ENABLED=true` (8091), `RENDER_ENABLED=true`, `COMFYUI_ENABLED=false`, `RUNPOD_ENABLED=false`, `ALLOW_PAID_AI=false`, `ALLOW_CLOUD_AI=false`, `YOUTUBE_PUBLISH_ENABLED=false`, `CONTENT_QUALITY_PROFILE=lightweight_local`, `CREATORPILOT_STORAGE_ROOT`, `MEDIA_ROOT`, `MODEL_STORAGE_ROOT`, `BACKUP_ROOT`, `HF_HOME`, `TORCH_HOME`, `OLLAMA_MODELS` all under `D:/CreatorPilot-Storage`.

Start everything: `npm run local:start` (app on http://localhost:3132). Sidecars only: `scripts/start-sidecars.ps1`.

## Completed requirements

See the [implementation tracker](delivery/IMPLEMENTATION_TRACKER.md). CP2-00 conditionally accepted by the owner. CP2-01 and CP2-02 done. CP2-03 through CP2-09 are `IN_PROGRESS` with local evidence, not owner-accepted.

## Test results

- 2026-12-20 baseline at `655b61c`: `npm run typecheck` PASS. `npm test` 278 passed, 11 skipped (79 files passed, 3 skipped).

## Failed attempts and causes

- Cursor 2026-12-19: `local:start` failed because `Start-Process npm` is not Win32. Fixed by using `npm.cmd`.
- Cursor 2026-12-20: Stable Diffusion via ComfyUI judged impractical on Iris Xe with about 3 GB free RAM. ComfyUI was not installed.
- Measured QC on 2026-12-20 renders: `silence_segment` (8 gaps of 0.6 to 1.15 s at scene boundaries, caused by `ceil(spoken + 0.35)` scene padding), `freeze_segment` (static `color` + `drawtext` slides), and loudness (-25.5 LUFS against a -14 ±1 target, no normalization). Diagnosed by Claude Code on 2026-12-20 on project `cmxvdsrh00008wcyzrcnbvdmb`.

## Pending tasks (in order)

1. Fix standard render QC: tight scene timing, gentle motion on slides, loudness normalization. Re-render one project and re-measure.
2. Activate a local image provider that fits Iris Xe (OpenVINO on CPU/iGPU) with weights on `D:`, label provenance as AI-generated, and use the images as scene backgrounds behind the slide text.
3. Let Random Rooms advance past keyframes when a local render path is used, without claiming AI keyframes.
4. Wire or retire the EDL compiler for standard renders.

## Latest local Git checkpoint

`655b61c` (Cursor). Update this line after each commit.

## Exact next action

Start pending task 1 in `src/lib/production/standard-render.ts` and `src/lib/render/encode.ts`.
