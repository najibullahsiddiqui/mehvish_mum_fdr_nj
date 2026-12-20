# Handover

Live resume document for any AI coding agent. Update it after every significant batch. No secrets here.

Last updated: 2026-12-20 (session 2) by Claude Code. Session 1 took over from Cursor, which stopped when its credits ran out.

## Current objective

Session 2 batch (owner request, 2026-12-20): protect data on the failing `D:` volume, make Rex and Glitch consistent from reference pictures, pace narration per scene, run every render through a persisted live EDL, raise creative quality (transitions, camera, sound), and deliver a 45 to 60 s short plus a Random Rooms episode for manual review. Scope stays CP2-D14: local only, no paid APIs, no push, deploy or publishing, no automatic keyframe approval.

## STORAGE WARNING: read first

`chkdsk D:` (read-only, 2026-12-20, 70 min) found **corruption in files and directories and in the volume bitmap**, 0 KB in bad sectors. Windows reports the volume as `Warning` / "Full Repair Needed" and the dirty bit is set. A corrupt bitmap means new writes can land on clusters that belong to existing files. `D:` also holds about 773 GB in 4.96 million files outside CreatorPilot.

- Since this was found, new media, image caches and new models are written to **`C:/CreatorPilot-Staging`** (`media`, `cache/openvino`, `models/segmentation`, `logs`). Models already on `D:` are only read. `.env` was not changed; the staging root is passed per command (see `docs/ai/ENGINEERING_COMMANDS.md`).
- Irreplaceable CreatorPilot data is backed up and checksum-verified at `C:/CreatorPilot-SafetyBackup/2026-12-20` (database dump, 254/254 media files). That is the same laptop; an off-machine copy is still needed.
- Still writing to `D:`: the Kokoro (8880) and alignment (8091) sidecars append logs to `D:/CreatorPilot-Storage/logs`; they were not started by Claude Code and were left running.
- Owner decision needed: back up the rest of `D:` to another healthy drive, then run `chkdsk D: /f` (needs every process using `D:` stopped: Ollama, the Python sidecars, the app). After repair, move `C:/CreatorPilot-Staging/media` into `D:/CreatorPilot-Storage/media`, update the stored paths (they are absolute), and move `models/segmentation` and `cache/openvino` back.

## Where Cursor stopped

Cursor's last commit is `655b61c` ("latest imple", 2026-12-20 12:34 +0530). It added the Kokoro and alignment sidecars, the resource manager, embedding checks, the local Random Rooms producer script, and refreshed `docs/ai`. The tree was clean at handover. The remaining items from `docs/ai/KNOWN_ISSUES.md` were not started:

1. Measured QC fails on real renders (silence, freeze, and loudness).
2. No visual generation provider. ComfyUI is not installed and no image weights exist.
3. Random Rooms UI gates later stages on ComfyUI keyframes.
4. EDL compiler is not the default render path.

## Workstation

- Dell Latitude 7420, Windows 11 Pro, Intel Iris Xe (shared memory), 16 GB RAM. Free RAM is often 1 to 3 GB while sidecars run.
- `C:` about 23 GB free after staging (`C:/CreatorPilot-Staging` about 1.9 GB, safety backup under `C:/CreatorPilot-SafetyBackup`). External `D:` One Touch, exFAT, 1.8 TB, about 1 TB free, volume corrupted (see STORAGE WARNING). Do not format it.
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
| Image generation | OpenVINO GenAI 2026.5.1 sidecar `scripts/sidecars/image_server.py` (telemetry opted out) | `OpenVINO/LCM_Dreamshaper_v7-int8-ov` (MIT, 2.3 GB) in `models/image/` on `D:`; text-to-image, img2img and composite share one set of weights | Working, port 8092, Iris Xe GPU, about 10 s per warm 512x896 image, 28 s warm img2img |
| Character cutout | U2-Net ONNX (`u2net.onnx`, Apache-2.0, 176 MB, MD5 `60024c5c889badc19c04ad937298a77b` matches rembg's published hash), run by the image sidecar on CPU onnxruntime 1.32 | `C:/CreatorPilot-Staging/models/segmentation/u2net/` (move to `D:` after repair) | Working, about 0.5 s per cutout |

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
- 2026-12-20 session 2: typecheck PASS, lint 0 errors / 7 warnings, `npm test` 353 passed, 11 skipped (87 files passed, 3 skipped). `npm run build` PASS with the known Turbopack tracing warnings.
- **45 to 60 s short for review:** project `cmxvdsrh00008wcyzrcnbvdmb` ("The night the neighborhood generator failed"), render `cmxvmy499000108yzmh2egold`, 49.6 s, 720x1280, file `C:/CreatorPilot-Staging/media/projects/cmxvdsrh00008wcyzrcnbvdmb/renders/cmxvdw2hg000c6wyzgchzx5m6/short/final.mp4`. Every measured check PASS: -14.3 LUFS, -1.4 dBTP, black/silence/freeze 0. Five AI scene pictures, Kokoro voice, measured karaoke captions (35 lines, 9 above 17 chars/s, peak 20.3). EDL `cmxvmy3zu000008yzijblkbk4` v1 stored, 10 clips, 18 capabilities applied. No scene needed re-voicing (all read at 13.7 to 16.6 chars/s).
- **Random Rooms review draft:** `RR_EP_0002` "Quiet Tea Evening", `C:/CreatorPilot-Staging/media/random-rooms/random-rooms/episodes/RR_EP_0002/review/2026-12-20T09-36-03-503Z/review.mp4` with `review.json` and `edl.json`. 15.3 s, every measured check PASS, measured captions, watermark "REVIEW DRAFT - keyframes not approved". Built from reference-guided keyframes `cmxvnf4s80001cwyzkwyib7jk`, `cmxvng30r0003cwyztubfutgd`, `cmxvnh2as0005cwyzuxsc2iav`, `cmxvnhz7k0007cwyz8r6lzn63` (all READY, not approved) and voices recast to Rex `am_puck`, Glitch `bf_emma`. Reference candidates (READY, not primary): Rex `cmxvn2byw00007cyzavj6o1ja`, `cmxvn2nea00017cyzr7cawanf`, `cmxvn2yqk00027cyz1zc0t059`; Glitch `cmxvn3aof00037cyzb8yensbc`, `cmxvn3mnm00047cyzfxod501l`, `cmxvn3xsm00057cyzsbum5uv6`. An earlier run of the same script (before U2-Net) left four more READY keyframes and voices; they are superseded, not deleted.
- Live EDL smoke test on the earlier AI-image short (no DB writes): 33 s, all measured checks PASS after two fixes (see failed attempts).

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
- Session 2, live EDL: the music bed stopped when the last voice line ended because `sidechaincompress` ends with its key input, leaving 0.8 s of digital silence; the key is now padded to the full length. A long music fade-out after the last word also measured as dead air; the fade is now 0.5 s.
- Session 2, live EDL: a hard cut followed by a crossfade failed ("First input link main timebase (1/1000000) do not match ... (1/30)"); every clip and cut now ends with `settb=1/fps`.
- Session 2, the first in-place short failed because the drawtext font path in `standard-render.ts` lost one escape level (`C\:` instead of `C\\:` in source).
- Session 2, reference keyframes: the colour key on reference sheets left background patches (sheets come back with gradient or dark backgrounds even when the prompt asks for flat gray) and img2img turned one patch into an extra grey robot. A gradient-following key leaked into grey bodies. Fixed with U2-Net segmentation.
- Session 2, `safeMediaSegment` flattens `references/rex` into one folder named `references-rex`. Harmless, left as is.

## Pending tasks (in order)

1. DONE 2026-12-20: standard render measured QC.
2. DONE 2026-12-20: local OpenVINO image provider, provenance, export disclosure.
3. DONE 2026-12-20: Random Rooms `openvino-local` keyframes and keyframe-motion clips.
4. DONE session 2: live EDL engine for standard renders and Random Rooms episodes, EDL persisted (`EditDecisionList` + `edl.json` + manifest `edit`). The old compiler stays retired.
5. DONE session 2: reference-guided Random Rooms keyframes (plate, U2-Net cutout composite, img2img 0.42) and local reference candidates.
6. DONE session 2: adaptive narration pacing per scene (replaces a global 0.9 speed); format-aware caption chunking; short word budget.
7. DONE session 2: creative pass: camera language per role, alternating camera moves, wide/tight cuts on long stills, hook punch-in and impact, slide and dissolve transitions with whooshes, original procedural music ducked under the voice, progress bar, distinct default character voices.
8. OWNER: storage repair decision (see STORAGE WARNING).
9. OWNER: in the Random Rooms cockpit, mark one Rex and one Glitch reference candidate primary (Rex candidate 2 matches the hoodie brief best; none matches "compact rounded"), then review the four READY keyframes. Approve or regenerate; nothing was approved.
10. OWNER: watch the short and the review draft. The short's hook line is cut off in the script itself ("a sudden power…"); fix the script if wanted. The rice script (`cmxvd7uk70000wcyz1xxb625s`) suggests storing cooked rice in a paper bag, which is unsafe advice; it was not used.
11. ENGINEERING: after a primary reference exists, regenerate `RR_EP_0002` keyframes and compare consistency (`npx tsx scripts/produce-random-rooms-review.ts RR_EP_0002`).
12. ENGINEERING: character sheet prompt should push "compact rounded" proportions for Rex harder; LCM Dreamshaper tends to tall humanoid robots.

## Latest local Git checkpoint

Session 2: `c61d648` backup, `954fc0c` reference-guided keyframes, `6785270` live EDL + pacing + sound, `da55961` framings, budget, review draft, `9e98069` U2-Net cutout, then a docs commit. Session 1: `ad00bfa`, `ed0dbe5`, `51ed072`, `0dac2bb`. Cursor's last: `655b61c`. Update this line after each batch.

## Exact next action

Owner first: the storage decision and the reference primaries (tasks 8 and 9). Engineering, if `D:` is still unrepaired, keep passing the `C:/CreatorPilot-Staging` roots. Next engineering step is task 12: strengthen `characterSheetPrompt` in `src/lib/random-rooms/local-references.ts` with proportion words taken from the character's visual description (for Rex: small, rounded body, short legs, big round head), generate three new candidates per character, and compare them with the current ones before the owner picks primaries.

Runtime note (end of session 2): image sidecar running on 8092 with the staging roots (`CREATORPILOT_STORAGE_ROOT=C:/CreatorPilot-Staging`, model read from `D:`), model unloaded when idle. Kokoro 8880, alignment 8091 and Ollama 11434 were running from before. The app on 3132 was not running.

Previous next action (done): pending task 3. Read `src/lib/random-rooms/production-service.ts` and the keyframe/media generation path (`MEDIA_GENERATION_PROVIDER`, ComfyUI provider) and add an `openvino-local` image provider that calls `src/lib/image/local-image.ts`. Keep the image sidecar out of RAM while Kokoro runs (generate keyframes, unload, then voice).

Previous next action (done): install `openvino-genai` into the `D:` Python venv (dry run resolved openvino 2026.5.1 with no conflicts), opt out of OpenVINO telemetry, download `OpenVINO/LCM_Dreamshaper_v7-int8-ov` into `D:/CreatorPilot-Storage/models/image/`, add an image sidecar beside `scripts/sidecars/kokoro_server.py`, and benchmark GPU vs CPU at 512x512, 4 steps.
