# CreatorPilot local user manual

CreatorPilot is a private local studio. It does not log in, publish, or upload to Instagram or YouTube.

## Start

1. Connect the external CreatorPilot storage volume and confirm `.env` still points at that storage root and the local `creatorpilot` database.
2. Start PostgreSQL, Ollama, and confirm `.env` has `LLM_PROVIDER=ollama` when genuine local text is required.
3. Apply migrations: `npx prisma migrate deploy`
4. Start the app, worker, and local sidecars together: `npm run local:start`
5. Open `http://localhost:3132`

Windows speech remains the fallback voice. The voice router tries Kokoro HTTP, Piper CLI, Indic Parler sidecar, then Windows SAPI. Mock LLM output is labeled **MOCK OUTPUT** in Creator Tools when `LLM_PROVIDER=mock`. Set `OLLAMA_MODEL` (and optional `OLLAMA_DRAFT_MODEL` / `OLLAMA_CRITIC_MODEL` / `OLLAMA_FINAL_MODEL`) for genuine local text when Ollama is running. Hindi speech is available through Kokoro Hindi voices, Piper Hindi voices, and installed Windows Hindi voices.

Captions use ASS karaoke styling. Word timing is **approximate** unless `LOCAL_ALIGN_ENABLED=true` and a local alignment sidecar is running at `LOCAL_ALIGN_URL`.

The dashboard **Creative Director** panel builds an evidence-grounded production plan (hooks, titles, beats, coverage, review gates). It extracts the subject from prompts such as “about why humans procrastinate” before writing variants. **Produce locally** queues a produce workflow and still stops at export. Opportunity scores are decision aids, not virality forecasts. Wikipedia pageviews are used only as a public-interest proxy. If that lookup fails, search demand stays unavailable. Publishing stays disabled. Mock plans stay labeled **MOCK OUTPUT**.

Standard renders now compile a versioned Edit Decision List: original motion cards, Ken Burns motion, ASS captions, ducked original music bed, and loudness normalization. Caption timing stays labeled approximate unless a local aligner is enabled. Measured QC records loudness, true peak, black, silence, and freeze. A produce workflow fails if measured checks fail.

`CONTENT_QUALITY_PROFILE` defaults to `lightweight_local`. `high_quality_story` and `cinematic_random_rooms` refuse mock text and colored plates. They stay blocked until a real model is installed and selected. Profile aliases `A`/`B`/`C` map to those three modes.

The dashboard **Portable storage and hardware** panel shows the detected machine, free space, and model registry. To use an external drive, enter any current path, save, and initialize. The drive letter may change later. If the marked drive is missing, generation and rendering stop and large files are not written to `C:`. Existing `outputs` media stays in place until you choose to remap. See [docs/WORKSTATION_MIGRATION_GUIDE.md](WORKSTATION_MIGRATION_GUIDE.md).

## Content Studio

Open `http://localhost:3132/studio` (the app, worker and sidecars start with `npm run local:start`).

1. Type a topic, or type a subject and press **Discover topics** (ordered by Wikipedia readers in the last 30 days).
2. Choose platform, category, visual style, length, voice, and whether to stop at the storyboard for review.
3. Press **Make video**. The page shows each step. **Pause**, **Resume**, **Cancel** and **Retry from the failed step** work between scenes.
4. Open the video to watch it, read the checks, change a single scene and regenerate, **Approve**, and download the MP4, thumbnail, captions and publishing pack.

Explainer and history videos take facts from one Wikipedia article; check them before publishing. Nothing is uploaded.

## Workflow

1. Create or switch a channel.
2. Discover a topic with a manual note or channel history. RSS runs only when `DISCOVERY_NETWORK=true` and the feed host is allowlisted.
3. Research and write a script in Creator Tools.
4. Render a local short or long video. The soundtrack is spoken narration from the installed Windows voice. A test tone is not treated as real speech.
5. Run quality verification. The server probes the rendered file. The browser cannot mark a failed file as passed.
6. Review the revision and export an Instagram Reels, YouTube Shorts, or YouTube long-form package.
7. Download the ZIP and publish it yourself.
8. Enter performance numbers manually or paste a YouTube Studio / Instagram CSV into the dashboard import box. Re-importing the same file is idempotent. Missing metrics stay unavailable, not zero. Content experiments can be saved on the dashboard; they do not change policy automatically.
9. Approve a learning proposal before it can change channel policy.

## What the app will not do

- It will not publish or upload a video.
- It will not treat an export package as a published post.
- It will not invent live trend scores from fixture text.
