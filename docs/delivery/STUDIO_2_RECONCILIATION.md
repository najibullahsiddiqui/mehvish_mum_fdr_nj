# CreatorPilot 2.0: course correction and reconciliation (2026-12-26)

Owner direction: one reusable studio in this app. A new topic must not need code. Claude and Cursor build the app; they are not needed to make videos.

Recovery checkpoint: git tag `recovery/pre-studio-reconcile-2026-12-26`, database dump `D:/CreatorPilot-Storage/backups/creatorpilot-pre-studio-2026-12-26.dump`.

## Deviations found

| Deviation | Why it is wrong | Action |
|---|---|---|
| `scripts/produce-explainer.ts` + `content/explainers/*.json`: a second video pipeline, scripts written by a coding agent, scenes placed by hand | A new topic needs a developer; nothing is in the database | Retired. Its renderer, captions, speech respelling and voice settings move into the studio pipeline |
| `/studio` read script files from the repository | Parallel to projects, workflows and the library | Replaced by the database-backed studio |
| `produceCreativeVideo` (the original reusable pipeline) is only reachable from a command line script | Not usable from the dashboard | Its writer, image checks and styles are reused by the studio |
| Random Rooms reference pictures still point at the deleted `C:/CreatorPilot-Staging` | Broken media links | Paths repointed to the verified copies on `D:` |

## Target design (reuses what exists)

One `WorkflowRun` of kind `studio` per video, using the existing pause, resume, cancel and retry:

research → script → storyboard → assets (voice, pictures) → render → quality → pack

- Records: `VideoProject`, `ResearchBrief`, `SourceSnapshot`, `ScriptVersion` (script and storyboard JSON), `ProjectRender`, `QualityReportRecord`, `UploadPack`, `Episode` for Random Rooms. No schema change.
- Research: Wikipedia search, article text and 30-day page views (real interest data, no invented trends). Factual narration is checked against the source sentences; a line that adds a number or name is replaced by the source sentence itself.
- Writing: local Ollama. Fiction and comedy use the existing creative writer.
- Visual styles: animated (stick figures, infographic, character puppets drawn frame by frame) and picture styles (local LCM images with camera movement, labelled as stills).
- Editing: the storyboard is the edit plan; picture track plus voices, music, effects, captions and loudness go through the existing EDL renderer.

## Honest limits on this laptop

qwen2.5:3b writes plainly; pictures are SD 1.5 class; puppets move and bounce but have no lip-synced mouths. English narration only for now.
