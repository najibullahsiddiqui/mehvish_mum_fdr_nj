# CreatorPilot local user manual

CreatorPilot is a private local studio. It does not log in, publish, or upload to Instagram or YouTube.

## Start

1. Start PostgreSQL and confirm `.env` points at the local `creatorpilot` database.
2. Apply migrations: `npx prisma migrate deploy`
3. Start the app and worker together: `npm run local:start`
4. Open `http://localhost:3132`

Windows speech is the baseline local voice through the voice router (Kokoro HTTP, Piper CLI, Indic Parler sidecar, then Windows SAPI). Mock LLM output is labeled **MOCK OUTPUT** in Creator Tools when `LLM_PROVIDER=mock`. Set `OLLAMA_MODEL` (and optional `OLLAMA_DRAFT_MODEL` / `OLLAMA_CRITIC_MODEL` / `OLLAMA_FINAL_MODEL`) for genuine local text when Ollama is running. Hindi speech is only offered when a Hindi Windows voice is installed; the app does not pretend Hindi is available.

Captions use ASS karaoke styling. Word timing is **approximate** unless `LOCAL_ALIGN_ENABLED=true` and a local alignment sidecar is running at `LOCAL_ALIGN_URL`.

The dashboard **Creative Director** panel builds a production plan (hooks, beats, asset plan, review gates) and stops at export. Publishing stays disabled.

`CONTENT_QUALITY_PROFILE` defaults to `lightweight_local`. `high_quality_story` and `cinematic_random_rooms` refuse mock text and colored plates. They stay blocked until a real model is installed and selected.

## Workflow

1. Create or switch a channel.
2. Discover a topic with a manual note or channel history. RSS runs only when `DISCOVERY_NETWORK=true` and the feed host is allowlisted.
3. Research and write a script in Creator Tools.
4. Render a local short or long video. The soundtrack is spoken narration from the installed Windows voice. A test tone is not treated as real speech.
5. Run quality verification. The server probes the rendered file. The browser cannot mark a failed file as passed.
6. Review the revision and export an Instagram Reels, YouTube Shorts, or YouTube long-form package.
7. Download the ZIP and publish it yourself.
8. Enter performance numbers manually or import a YouTube Studio / Instagram CSV through the analytics import API (`POST /api/channels/{id}/analytics/import`). Re-importing the same file is idempotent. Missing metrics stay unavailable, not zero.
9. Approve a learning proposal before it can change channel policy.

## What the app will not do

- It will not publish or upload a video.
- It will not treat an export package as a published post.
- It will not invent live trend scores from fixture text.
