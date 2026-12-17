# CreatorPilot local user manual

CreatorPilot is a private local studio. It does not log in, publish, or upload to Instagram or YouTube.

## Start

1. Start PostgreSQL and confirm `.env` points at the local `creatorpilot` database.
2. Apply migrations: `npx prisma migrate deploy`
3. Start the app: `npm run dev`
4. Start the background worker in a second terminal: `npm run workflow:run`
5. Open `http://localhost:3000`

Paid providers, RunPod, ComfyUI, and local TTS stay off until you enable them in `.env`.

## Workflow

1. Create or switch a channel.
2. Discover a topic with a manual note or channel history. RSS runs only when `DISCOVERY_NETWORK=true` and the feed host is allowlisted.
3. Research and write a script in Creator Tools.
4. Render a local short or long video. If TTS is off, the soundtrack is a local tone and is labeled `local-tone`.
5. Run quality verification. The server probes the rendered file. The browser cannot mark a failed file as passed.
6. Review the revision and export an Instagram Reels, YouTube Shorts, or YouTube long-form package.
7. Download the ZIP and publish it yourself.
8. Enter performance numbers manually. Missing metrics stay unavailable, not zero.
9. Approve a learning proposal before it can change channel policy.

## What the app will not do

- It will not publish or upload a video.
- It will not treat an export package as a published post.
- It will not invent live trend scores from fixture text.
