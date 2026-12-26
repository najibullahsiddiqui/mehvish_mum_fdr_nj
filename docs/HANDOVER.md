# Handover

Live resume document for any AI coding agent. Update it after every significant batch. No secrets here.

Last updated: 2026-12-20 19:40 (session 3) by Claude Code. Session 1 took over from Cursor, which stopped when its credits ran out.

## Update 2026-12-26: reconciliation audit (read first)

Owner asked for a controlled reconciliation and Phases 0 to 3 only. Audit, matrix and plan: `docs/delivery/RECONCILIATION_AUDIT_2026-12-26.md`. **Do not change application code until the owner approves.** Do not push without a new authorization.

## Update 2026-12-26: merged origin/main

Merged the seven GitHub commits (portable storage, hardware assessment, model registry, resource manager, experiments) with the local engine and studio work; migration `20261220010000_portable_storage_models` applied (database dump first: `backups/creatorpilot-pre-merge-2026-12-26.dump`). Where the two render engines collided, the local tested one was kept; `standard-render.ts` and the backup script are the local versions (the incoming backup script called undefined functions), with the storage guard added to the renderer. The incoming `encode-edl.ts` path is no longer used by the standard render, and its resource-manager calls there were not carried over. The studio does not yet use the model registry or resource manager. After the merge: typecheck, build pass; `npm test` 413 passed, 11 skipped, 1 failed (Windows junction test); one studio Short rendered.

## Update 2026-12-26: Content Studio 2.0 (read first)

The owner's course correction: no per-video scripts or hand-written storyboards; one reusable studio in the dashboard. The explainer sections below are superseded (that path is retired; tag `recovery/pre-studio-reconcile-2026-12-26`).

- Design and deviations: `docs/delivery/STUDIO_2_RECONCILIATION.md`. Code: `src/lib/studio/`, pages `src/app/studio/`, API `src/app/api/studio/`, renderer `scripts/render/stickfigure.py`.
- One `WorkflowRun` of kind `studio`: research, script, storyboard, assets, render, quality, pack. The worker is `npm run workflow:run` (also started by `npm run local:start`); it must be restarted after code changes.
- Database dump before the change: `backups/creatorpilot-pre-studio-2026-12-26.dump` under the storage root. Media paths that still pointed at the deleted `C:` staging were repointed (38 assets, 6 renders).
- Random Rooms uses `REX-candidate-9.png` and `GLITCH-candidate-10.png` as unapproved default references; an owner-chosen primary wins.
- Known limits: the 3B model often fails the grounding check, so many factual lines are the source sentence as written (attributed CC BY-SA); dialogue is weak; puppets bounce and lean but have no lip sync; AI stills are stills with camera moves; English only.

Verified 2026-12-26 from the dashboard with local Ollama, Kokoro, faster-whisper, OpenVINO and U2-Net: an infographic Short (Black hole), a cinematic-stills Reel (Volcano), a stick-figure long video (Roman aqueduct, 164 s, rendered before the later label and line fixes) and a Random Rooms puppet episode (47 s). Storyboard review gate, pause, resume and single-scene regeneration were exercised. Typecheck and production build pass; `npm test` 395 passed, 11 skipped, 1 failed (the known Windows junction test).

Not exercised: retry after a failure, cancel, Approve (left to the owner), Discover topics button, story and comedy categories, documentary, historical and cartoon styles. No model-management screen was added. The automatic checks do not notice an irrelevant picture. Next: owner watches the videos; then a better local writing model or owner-edited scripts, and lip sync or mouth shapes for puppets.

## Update 2026-12-26: explainer engine (superseded)

Owner direction: CreatorPilot is the base to make production grade for their channel (stick-figure history and money explainers, "How They Got By" is only a proposed name). Models and similar files belong on `D:`. Owner writes in Hinglish.

- New: `src/lib/explainer/` (scene script schema, checks: unsourced figures, unknown sources, repeated 5-word phrases, long scenes), `scripts/render/stickfigure.py` (pycairo, 1920x1080), `scripts/produce-explainer.ts`, pilot script `content/explainers/rome-days-wage-pilot.json`.
- Drawing venv: `D:/CreatorPilot-Storage/runtimes/draw-venv` (pycairo 1.29.2), override with `STICKFIGURE_PYTHON`.
- Verified: full voiced render of the pilot, `final.mp4` 66.1 s, 1920x1080, -14.2 LUFS, true peak -1.5 dB, 40 measured caption lines; 15 frames inspected. Typecheck PASS. Owner has not reviewed it yet.
- Full `npm test`: 388 passed, 11 skipped, 1 failed (`orphan-cleanup.test.ts`, Windows junction, ENOTEMPTY; untouched code, not checked against the previous commit).
- `D:` repaired on 2026-12-26 by the owner (chkdsk): Healthy, not dirty, Ollama blobs match their SHA-256. Staging media, CLIP, U2-Net and experiments were copied to `D:` and compared byte for byte; `.env` points back to `D:` (previous copy in `C:/CreatorPilot-SafetyBackup/env-before-D-2026-12-26.bak`). The pilot was re-rendered from `D:` (66.2 s). `C:/CreatorPilot-Staging` is kept until the owner agrees to delete it. The older render of one project is in its `short.older` folder. `D:/FOUND.000` to `FOUND.002` hold fragments chkdsk recovered; not inspected.
- Next: owner reviews the pilot; then list explainers in `/library`, then 8 to 12 minute scripts.

## Update 2026-12-26 (later): Explainer Studio

- Plan: `docs/delivery/EXPLAINER_STUDIO_PLAN.md`. E1 to E5 built; E6 rendered, waiting for the owner to watch it; E7 not started.
- Built: script formats and checks (`src/lib/explainer/formats.ts`, `script.ts`), more drawing elements, voice cache, Short, thumbnail, chapters, `quality.json`, `/studio` page with approval, `content/plan/calendar.json` (proposed dates, not owner-confirmed).
- `content/explainers/rome-days-wage.json`: 44 scenes. Render 371 s, Short 35 s, technical checks PASS. Not approved, nothing published. Facts were checked against the listed pages by web fetch; the Pompeii graffito is a quoting page, not the corpus.
- Not verified: nobody has listened to the audio (pronunciation, pacing). The approve button has not been clicked. Studio has no render button; render with `npx tsx scripts/produce-explainer.ts <script.json>` after `scripts/start-sidecars.ps1`.

## Current objective

Session 3 (owner request, 2026-12-20): the owner watched the session 2 short and found it technically fine but **not creatively acceptable**. Phases in priority order: (1) data safety on the corrupted `D:` volume, (2) usability: an in-app media library with player, gallery, folder/path/download/ZIP actions and clear draft/approved/exported status, (3) a reusable creative workflow (hook variants, script validation, safety and claim checks, shot-level prompts, image defect rejection, consistency, dynamic editing, caption emphasis, beat-matched sound, multiple content styles), (4) a creative quality gate separate from technical QC, with evidence and no virality claims, plus targeted regeneration, (5) better Random Rooms characters and comedy, (6) three showcase videos with script, storyboard, EDL, quality report, MP4 and publishing pack, playable in the dashboard. Owner acceptance is not claimed until the owner watches them.

Previous, session 2: protect data on the failing `D:` volume, make Rex and Glitch consistent from reference pictures, pace narration per scene, run every render through a persisted live EDL, raise creative quality (transitions, camera, sound), and deliver a 45 to 60 s short plus a Random Rooms episode for manual review. Scope stays CP2-D14: local only, no paid APIs, no push, deploy or publishing, no automatic keyframe approval.

## STORAGE INCIDENT UPDATE, 2026-12-20 21:05: `D:` is readable again. Read first.

Re-checked read-only at about 21:05 at the owner's request:
- `D:\CreatorPilot-Storage` lists all its folders again: models 97 files (5.0 GB), media 254 files, runtimes 32,475 files. The venv `python.exe` starts with the normal `MZ` header, and the storage marker reads correctly.
- Integrity evidence: both Ollama model files (1.80 GB and 0.26 GB) hash exactly to the SHA-256 in their file names; the LCM UNet, Kokoro and faster-whisper files contain real data; all 254 media files are byte-identical (SHA-256) to the copy in `C:/CreatorPilot-SafetyBackup/2026-12-20/media`.
- The owner's folders list again (`D:\Najibullah` 49 entries, `D:\New Data Najeeb` 7, `D:\Data - Najeeb's PC` 3).
- Likely cause: the drive is a Seagate One Touch **with password** (hardware-encrypted). The System log shows BitLocker event 24687 ("timed out attempting to enumerate bands during volume discovery on this hardware encrypting drive") at 21:01 and 21:02. After sleep the drive was most likely locked, which is why Windows saw zeros, empty folders, "no recognized file system" and "write protected". It came back when it was unlocked or re-discovered. This was probably not new corruption.
- Still true: `Get-Volume` reports Warning / Full Repair Needed, and the session 2 read-only chkdsk found real exFAT errors before the sleep. The repair remains blocked until the owner's data is backed up to a separate healthy drive of at least 800 GB.
- Risk: sleep can lock the drive again in the middle of a production. Keep the laptop awake during long runs (owner's choice; Claude Code has not changed power settings).

The section below records what was seen at 19:20, before the drive came back.

## STORAGE INCIDENT, 2026-12-20 19:20 (resolved itself at about 21:01, see above)

The laptop slept from 17:36 to 19:19 (USB drive D0Exit/D0Entry events in the System log). After it woke:
- Windows reports `D:` as "does not contain a recognized file system" and "write protected". `Get-Volume` still says exFAT, Warning, Full Repair Needed, but free space jumped from 1057.6 GB to 1135.6 GB.
- Folders list as empty, including `D:\Najibullah`, `D:\New Data Najeeb`, `D:\CreatorPilot-Storage\models` and `\media`. Files opened by path read as all zeros (`python.exe` in the venv, the LCM UNet, Kokoro, `.creatorpilot-storage`).
- `Get-PhysicalDisk` still reports the Seagate One Touch as Healthy/OK, so this looks like file-system (exFAT metadata) failure rather than a dead disk. The data may still be physically on the platters.

What Claude Code did: read-only checks only. Nothing was written to `D:` and no repair was run (the owner's condition, a verified full backup, cannot be met: there is no healthy drive large enough).

What this blocks: everything that loads a model. The Ollama models, OpenVINO image model, Kokoro and Piper voices, faster-whisper and the Python venv all live on `D:`. The Kokoro (8880) and alignment (8091) sidecars that were already running keep working from RAM until they stop; the image sidecar cannot be restarted; Ollama cannot load `qwen2.5:3b`.

Owner action, in this order:
1. Stop using `D:`. Do not run `chkdsk /f`, do not format, do not let Windows "scan and fix", do not copy anything onto it.
2. Get a new drive of at least 2 TB and make a sector-level image of the One Touch onto it with a recovery tool (for example ddrescue or a professional service), then recover files from the image. A `chkdsk /f` on the original can make recovery harder.
3. CreatorPilot data is safe on `C:`: database dump and checksum-verified media at `C:/CreatorPilot-SafetyBackup/2026-12-20`, all session 3 media in `C:/CreatorPilot-Staging`, the CLIP model in `C:/CreatorPilot-Staging/models/clip` and U2-Net in `C:/CreatorPilot-Staging/models/segmentation`. The models on `D:` were downloaded, so they can be downloaded again.

To resume production without `D:` (needs owner approval: about 6.5 GB on `C:`, leaving about 9.5 GB free, close to the 8 GB guard): install a Python 3.12 venv under `C:/CreatorPilot-Staging/runtimes`, reinstall the sidecar packages (openvino-genai, onnxruntime, flask, kokoro-onnx, faster-whisper, numpy, pillow, tokenizers), download `OpenVINO/LCM_Dreamshaper_v7-int8-ov`, Kokoro v1.0 ONNX and voices, `Systran/faster-whisper-base`, set `OLLAMA_MODELS` to a `C:` folder and pull `qwen2.5:3b`, and point `CREATORPILOT_STORAGE_ROOT` at `C:/CreatorPilot-Staging` (create the `.creatorpilot-storage` marker there). A bigger external drive for models is the better fix.

## STORAGE WARNING (before the incident)

`chkdsk D:` (read-only, session 2, 70 min) found **corruption in files and directories and in the volume bitmap**, 0 KB in bad sectors. Windows reports `Warning` / "Full Repair Needed". A corrupt bitmap means new writes can land on clusters that belong to existing files.

**Repair is BLOCKED (session 3).** The owner authorized `chkdsk D: /f` only after a verified backup of *all* important data on `D:`, including non-CreatorPilot files, on healthy storage, and said to stop and report if no such storage exists. `D:` holds about 773 GB in 4.96 million files (folders such as `Najibullah`, `New Data Najeeb`, `Data - Najeeb's PC`, `Mohit's Data`, `Rishabh Raj`, `Gunjan`, `FOUND.000/001`, `ssc22_backup.zip`, `CreatorPilot-Storage`). The only other drive is `C:` with about 16 GB free. **Owner action: attach a healthy drive with at least 800 GB free.** Then: copy everything with `robocopy D:\ <target> /E /COPY:DT /R:1 /W:1 /XJ /LOG:<log>` (read-only on `D:`), verify counts and sizes (and hashes for the important folders), stop every `D:` reader (Ollama, sidecars, app), and only then run `chkdsk D: /f`. No repair was run and nothing on `D:` was deleted or overwritten.

What is protected now:
- CreatorPilot database dump and media checksum-verified at `C:/CreatorPilot-SafetyBackup/2026-12-20` (254/254 files). Same laptop, so an off-machine copy is still needed.
- **No CreatorPilot process writes to `D:` any more.** `.env` (backed up first to `C:/CreatorPilot-SafetyBackup/env-before-staging.bak`) now sets `MEDIA_ROOT`, `OUTPUT_ROOT`, `CACHE_ROOT` and `CREATORPILOT_WRITE_ROOT` under `C:/CreatorPilot-Staging`, `BACKUP_ROOT` under `C:/CreatorPilot-SafetyBackup/current`, and `MEDIA_READ_ROOTS=D:/CreatorPilot-Storage/media` so old media stays playable read-only. `CREATORPILOT_STORAGE_ROOT` stays on `D:` because models are read from there.
- The Kokoro, alignment and image sidecars were stopped (they wrote logs and bytecode to `D:`) and restarted by `scripts/start-sidecars.ps1` in write-root mode: logs to `C:/CreatorPilot-Staging/logs`, `PYTHONDONTWRITEBYTECODE=1`, `HF_HUB_OFFLINE=1`, image cache and U2-Net under the write root. Ollama only reads models from `D:` and was left running.
- After repair: move `C:/CreatorPilot-Staging/media` into `D:/CreatorPilot-Storage/media`, update stored absolute paths, restore `.env` from the backup, and move `models/segmentation` and `cache/openvino` back.

## Where Cursor stopped

Cursor's last commit is `655b61c` ("latest imple", 2026-12-20 12:34 +0530). It added the Kokoro and alignment sidecars, the resource manager, embedding checks, the local Random Rooms producer script, and refreshed `docs/ai`. The tree was clean at handover. The remaining items from `docs/ai/KNOWN_ISSUES.md` were not started:

1. Measured QC fails on real renders (silence, freeze, and loudness).
2. No visual generation provider. ComfyUI is not installed and no image weights exist.
3. Random Rooms UI gates later stages on ComfyUI keyframes.
4. EDL compiler is not the default render path.

## Workstation

- Dell Latitude 7420, Windows 11 Pro, Intel Iris Xe (shared memory), 16 GB RAM. Free RAM is often 1 to 3 GB while sidecars run.
- `C:` about 16 GB free (session 3) after staging (`C:/CreatorPilot-Staging` about 1.9 GB, safety backup under `C:/CreatorPilot-SafetyBackup`). External `D:` One Touch, exFAT, 1.8 TB, about 1 TB free, volume corrupted (see STORAGE WARNING). Do not format it.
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

`LLM_PROVIDER=ollama`, `OLLAMA_MODEL=qwen2.5:3b`, `OLLAMA_EMBED_ENABLED=true`, `LOCAL_TTS_ENABLED=true` (Kokoro 8880), `LOCAL_ALIGN_ENABLED=true` (8091), `LOCAL_IMAGE_ENABLED=true` (8092, `LOCAL_IMAGE_DEVICE=GPU`, `LOCAL_IMAGE_STEPS=4`), `RENDER_ENABLED=true`, `COMFYUI_ENABLED=false`, `RUNPOD_ENABLED=false`, `ALLOW_PAID_AI=false`, `ALLOW_CLOUD_AI=false`, `YOUTUBE_PUBLISH_ENABLED=false`, `CONTENT_QUALITY_PROFILE=lightweight_local`, `CREATORPILOT_WRITE_ROOT`, `MEDIA_READ_ROOTS` (session 3 staging, see STORAGE WARNING), `CREATORPILOT_STORAGE_ROOT`, `MEDIA_GENERATION_PROVIDER=openvino-local` (Random Rooms keyframes from the local sidecar; was `comfyui` with ComfyUI disabled), `MEDIA_ROOT`, `MODEL_STORAGE_ROOT`, `BACKUP_ROOT`, `HF_HOME`, `TORCH_HOME`, `OLLAMA_MODELS` all under `D:/CreatorPilot-Storage`.

Start everything: `npm run local:start` (app on http://localhost:3132). **Generated videos: http://localhost:3132/library** (also "Media Library" in the cockpit nav and "Watch generated videos" on the dashboard). Sidecars only: `scripts/start-sidecars.ps1`.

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
- 2026-12-20 session 3, media library batch: typecheck PASS, lint 0 errors / 7 warnings, `npm test` 359 passed, 11 skipped (88 files), `npm run build` PASS. Live checks on the dev server: `/api/library` lists 13 videos across `C:` staging and read-only `D:` (all H.264 yuv420p + AAC with the index at the front, so browser-safe), Range request returns 206 with the right `content-range`, `C:/Windows/win.ini` and `..` traversal return 403, reveal outside the media roots and cross-origin POSTs are refused. Headless Edge screenshot of `/library` shows the player, filters and character gallery.
- 2026-12-20 session 3, creative workflow batch: typecheck PASS, lint 0 errors / 8 warnings, `npm test` 379 passed, 11 skipped (90 files), `npm run build` PASS.
- **First creative-workflow run (story showcase, before the gate fixes):** project `cmxvrj3s60000e0yzsz1jp1ax`, render `cmxvs12q4000je0yz40e0uoqi`, "Silent Signal", 42.7 s (under the 45 s target), `C:/CreatorPilot-Staging/media/projects/cmxvrj3s60000e0yzsz1jp1ax/renders/cmxvrntso000he0yzxvgkifg1/short/final.mp4` (round 1) and `final-r0.mp4` (round 0). Real providers: qwen2.5:3b (13 logged calls), Kokoro, faster-whisper measured timing, LCM on the GPU, CLIP and U2-Net checks. Technical measured checks PASS (-14.0 LUFS, -1.5 dBTP, black/silence/freeze 0). Creative gate FAIL, 4.3/5: hook and visual relevance 2, caption readability 1.5. Correction round regenerated 4 shots and rechunked captions; still failed. 0 pictures with text, posters or panels. Honest review of the frames: one consistent protagonist, but 8 near-identical frontal portraits, the recognizer's misspelled name in captions, the concept drifted from the radio-operator topic, and the escalation beat is mood, not action. All of these led to the fixes in 8b (variety enforcement and CLIP look-alike check, script words in captions, topic relevance, story-function checks, longer beat minimums). The run predates them; it is a draft, not a showcase.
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
8. OWNER: attach a healthy drive of at least 800 GB so `D:` can be fully backed up and verified; repair is blocked until then (see STORAGE WARNING).
8a. DONE session 3: centralized media library (`/library`, cockpit "Media Library"): in-app player (audio, seek via HTTP Range, fullscreen, speed), status badges (review draft / draft / approved / exported pack / showcase), filters, open containing folder (Explorer, validated path), copy path, download MP4, export ZIP through the existing handoff route, artifact links (script, storyboard, EDL, quality and creative reports, captions, publishing pack), playback compatibility check (ffprobe + MP4 `moov` before `mdat`), character look gallery with "Make primary" as an owner action.
8b. DONE session 3 (code, unit-tested): Phase 3 creative workflow and Phase 4 creative gate in `src/lib/creative/`:
   - `styles.ts`: three original content styles (story-thriller, curiosity-explainer, comedy-sketch) as data: beats, word budgets, picture look, lighting per emotion, voice speed per emotion, caption look, camera per emotion, music gain.
   - `script-check.ts`: validation before any voice or picture, every issue with the exact text as evidence and a fix: incomplete sentences (catches "a sudden power…"), greetings, channel talk, filler, CTAs, hype, unsafe advice (rice in a paper bag, generator indoors, backfeeding, downed lines, bleach mixes, grease fires, dosing, cure claims, candles), unsupported factual claims against a claim ledger, fiction presented as true, missing beats, beat order and length, story function (escalation needs a setback, turn a discovery or decision, payoff a resolution), hook callback, stakes, repetition. `cleanNarration` strips greetings, filler and CTAs.
   - `hooks.ts`: rule-scored hook variants with evidence (complete, 6 to 14 words, open loop, stakes, concrete detail, on topic, penalties for greetings and hype). Not a reach prediction.
   - `writer.ts`: stepwise writing for the 3B model: 3 concepts (ranked by completeness and topic relevance), 6 hooks, one beat at a time with retries and reasons, then up to two rounds of targeted rewrites that are kept only when they do not make the script worse. Explainers may state only facts from a sourced fact sheet.
   - `storyboard.ts`: shot-level prompts per beat (positive words only), shot size by story role with variety enforced, rotating camera angles, cutaways and reaction shots for long lines, world palette and character looks repeated for consistency, environment anchor for img2img, character names replaced by their looks in the CLIP comparison text.
   - `image-qc.ts` + sidecar `/analyze` (`scripts/sidecars/image_analysis.py`): CLIP ViT-B/32 (ONNX, quantized, MIT, `C:/CreatorPilot-Staging/models/clip`, SHA-256 in `SOURCE.txt`) prompt match and defect contrasts, plus pixel checks (light borders, flat, exposure). Thresholds calibrated on real session 2 and 3 pictures (a poster with a white frame scored 0.95; clean frames up to 0.81). Up to 3 attempts per shot (new seed, then a simpler prompt); every attempt kept in `shots/` and `storyboard.json`.
   - Sidecar `/layers`: U2-Net foreground cutout plus a filled background plate; the EDL renders parallax (foreground travels 1.6x, background 0.5x and softened).
   - EDL engine additions (`src/lib/edit/edl.ts`, `live.ts`): camera moves rise, shake, snap-zoom; parallax layers; one colour grade per video (cool-night, warm-gold, teal-orange, vivid) with vignette and grain; sound effects riser, boom, pop; procedural score whose mood follows the beats (intrigue, tension, urgency, wonder, warmth, playful), crossfading over 1.5 s.
   - `captions.ts`: styled ASS captions: 2 to 4 word lines broken at punctuation and speaker changes, pop-in, the spoken word highlighted and enlarged, emphasis words coloured, per-speaker colours, placed clear of app buttons; readability measured over rolling 1.5 s windows.
   - `timeline.ts`: beats with emotional pauses (longest before the payoff), shots weighted inside each beat, long shots split into a tighter reframe, transitions by emotion (dissolve, slide with whoosh, zoom into the payoff), impact on the hook, boom on the stakes, riser into the payoff.
   - `gate.ts`: creative gate separate from technical QC, 9 criteria scored 0 to 5 with evidence (first three seconds, hook and visual relevance, coherence, visual defects and consistency, pace and variety including CLIP look-alike neighbours, caption readability, narration, emotional structure, ending and payoff), the disclaimer that scores are not a prediction of views or virality, and a correction per failed criterion (regenerate shots, vary shots, rewrite beat, revoice beat, recut, rechunk captions).
   - `produce.ts` + `scripts/produce-creative.ts`: end to end with real local providers; one correction round by default; writes `script.md`, `storyboard.json`, `edl.json`, `quality-report.json`, `creative-report.json`, `publishing-pack.json`, captions, manifest, and DB rows (project, script version, EDL, render). The library shows all of it under the player (Creative report, Storyboard, Script, Publishing pack tabs).
   - Root causes fixed in the old path too: `rewriteWeakBeats` no longer cuts hooks to 9 words plus "…"; scene, keyframe and reference prompts no longer contain "no text / no logo / no people" (the model draws what it is told not to); captions everywhere show the script's words on measured timings (`retimeScriptWords`), not the recognizer's misspellings ("Ali" for "Eli").
8c. PARTIAL session 3, Phase 5: character sheet prompts spell out compact chibi proportions for Rex and a floating hologram silhouette for Glitch (taken from their own descriptions, negated words removed), sheets at 512x640, each candidate scored by CLIP against its brief versus "tall humanoid robot" (shown as "Brief match" in the gallery; evidence for the owner, not a pick). Cast shots composite the reference cutouts onto one room plate and blend with img2img 0.45 for consistent looks. Distinct voices (Rex `am_puck`, Glitch `bf_emma`), per-speaker caption colours, pop on reaction shots, and an on-screen "Animatic: still frames, no lip sync" label. Not yet run: new candidates (`scripts/generate-character-looks.ts`) and the comedy episode, both blocked by the `D:` incident.
8d. Phase 6 showcases: 1 of 3 produced before the incident (see Test results). Curiosity explainer and Random Rooms episode are blocked by the `D:` incident.
9. OWNER: in the Random Rooms cockpit, mark one Rex and one Glitch reference candidate primary (Rex candidate 2 matches the hoodie brief best; none matches "compact rounded"), then review the four READY keyframes. Approve or regenerate; nothing was approved.
10. OWNER: watch the short and the review draft. The short's hook line is cut off in the script itself ("a sudden power…"); fix the script if wanted. The rice script (`cmxvd7uk70000wcyz1xxb625s`) suggests storing cooked rice in a paper bag, which is unsafe advice; it was not used.
11. ENGINEERING: after a primary reference exists, regenerate `RR_EP_0002` keyframes and compare consistency (`npx tsx scripts/produce-random-rooms-review.ts RR_EP_0002`).
12. ENGINEERING: character sheet prompt should push "compact rounded" proportions for Rex harder; LCM Dreamshaper tends to tall humanoid robots.

## Latest local Git checkpoint

Session 3: `e2cc0fb` write-root staging for every write, `09c8292` media library, then the creative workflow commit and a docs commit. Session 2: `c61d648` backup, `954fc0c` reference-guided keyframes, `6785270` live EDL + pacing + sound, `da55961` framings, budget, review draft, `9e98069` U2-Net cutout, then a docs commit. Session 1: `ad00bfa`, `ed0dbe5`, `51ed072`, `0dac2bb`. Cursor's last: `655b61c`. Update this line after each batch.

## Exact next action

`D:` is readable again (see the top of this file), so models can load from it while every write stays on `C:` staging. Restart the sidecars with `scripts/start-sidecars.ps1` and keep the laptop awake during runs.

Then engineering, in order:
1. Re-run `npx tsx scripts/produce-creative.ts story` and look at the frames (`ffmpeg -i final.mp4 -vf fps=1/3,scale=240:-1,tile=7x2 sheet.jpg`). Check the new variety evidence, caption readability and 45 to 60 s length. Tune `LOOKALIKE` (0.9) in `src/lib/creative/gate.ts` with real numbers; it is not calibrated yet because the image sidecar went down with `D:`.
2. `npx tsx scripts/produce-creative.ts curiosity` (fact sheet with sources is in the script).
3. `npx tsx scripts/generate-character-looks.ts Rex Glitch 4`, then `npx tsx scripts/produce-creative.ts random-rooms`. Owner picks primaries; nothing is approved automatically.
4. Watch each result in `/library` (Showcase filter); do not call anything owner-accepted.

Runtime note (session 3): dev server `npx next dev -p 3132` started by Claude Code (log `C:/CreatorPilot-Staging/logs/next-dev.log`); Kokoro 8880, alignment 8091 and image 8092 started by `scripts/start-sidecars.ps1` in write-root mode; Ollama 11434 from before.

Previous next action (session 2, done in part): strengthen `characterSheetPrompt` for Rex (compact, rounded) and generate new candidates. Folded into Phase 5.

Previous next action (done): pending task 3. Read `src/lib/random-rooms/production-service.ts` and the keyframe/media generation path (`MEDIA_GENERATION_PROVIDER`, ComfyUI provider) and add an `openvino-local` image provider that calls `src/lib/image/local-image.ts`. Keep the image sidecar out of RAM while Kokoro runs (generate keyframes, unload, then voice).

Previous next action (done): install `openvino-genai` into the `D:` Python venv (dry run resolved openvino 2026.5.1 with no conflicts), opt out of OpenVINO telemetry, download `OpenVINO/LCM_Dreamshaper_v7-int8-ov` into `D:/CreatorPilot-Storage/models/image/`, add an image sidecar beside `scripts/sidecars/kokoro_server.py`, and benchmark GPU vs CPU at 512x512, 4 steps.

## Update 2026-12-26: voice and pace

- Owner picked voice and pace as the first thing to improve. Scripts now have `speed`, `pause` and `say` (respelling) fields; the Rome script respells the coin `as`, `denarius` and `Falernian` (checked by phonemes, not by ear).
- Current read measured at about 175 words per minute (am_michael, speed 0.95).
- Five audition samples are in `media/explainers/rome-days-wage/audition/`. Next action: owner picks one, then set it in the script and re-render. The existing final.mp4 still has the old read.

Owner chose sample C (am_fenrir, speed 0.88, pause 0.6). Rome video and Short re-rendered with it. The silence gate now ignores only the scripted pauses on scene boundaries. Next action: owner watches the new final.mp4.
