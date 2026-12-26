/** Storyboard plus voices and pictures into the finished video: picture track, then the EDL renderer. */
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { chunkStyledCaptions, type TimedWord } from "@/lib/creative/captions";
import { validateEdl, type EditDecisionList } from "@/lib/edit/edl";
import { executeEdl } from "@/lib/edit/live";
import { explainerAss } from "@/lib/studio/captions";
import { run, type Picture, type Take } from "@/lib/studio/assets";
import type { StoryboardScene } from "@/lib/studio/types";
import { captionsToSrt } from "@/lib/render/plan";

export const FPS = 24;
const TITLE_FONT = process.platform === "win32" ? "C\\\\:/Windows/Fonts/arialbd.ttf" : "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf";
const PAUSE_SEC = 0.45;
const LEAD_SEC = 0.12;

export type Frame = { width: number; height: number };

export function sceneDurations(takes: Take[]) {
  return takes.map((take) => Math.round((LEAD_SEC + take.spokenSec + PAUSE_SEC) * FPS) / FPS);
}

export function drawPython() {
  const storage = process.env.CREATORPILOT_WRITE_ROOT || process.env.CREATORPILOT_STORAGE_ROOT || "";
  return process.env.STICKFIGURE_PYTHON || path.join(storage, "runtimes", "draw-venv", "Scripts", "python.exe");
}

const RENDERER = () => path.resolve("scripts/render/stickfigure.py");

export function timelineFor(input: { frame: Frame; title: string; scenes: StoryboardScene[]; takes: Take[]; pictures: Array<Picture | null>; durations: number[] }) {
  return {
    ...input.frame,
    fps: FPS,
    title: input.title,
    scenes: input.scenes.map((scene, i) => ({
      id: scene.id,
      background: scene.background,
      image: input.pictures[i]?.image,
      foreground: input.pictures[i]?.foreground,
      elements: scene.elements,
      camera: scene.camera,
      transition: scene.transition,
      onScreenText: scene.onScreenText,
      speech: input.takes[i]!.words.map((word) => [LEAD_SEC + word.startMs / 1000, LEAD_SEC + word.endMs / 1000]),
      durationSec: input.durations[i]!,
    })),
  };
}

/** Music follows the scenes' moods, changing at most eight times so the bed stays a bed. */
function moodsFor(scenes: StoryboardScene[], starts: number[], total: number) {
  const moods: Array<{ atSec: number; mood: StoryboardScene["mood"] }> = [];
  scenes.forEach((scene, i) => {
    const last = moods[moods.length - 1];
    if (!last || (last.mood !== scene.mood && starts[i]! - last.atSec >= total / 8)) moods.push({ atSec: starts[i]!, mood: scene.mood });
  });
  return moods;
}

export async function renderStudioVideo(input: { directory: string; ffmpegPath: string; frame: Frame; title: string; scenes: StoryboardScene[]; takes: Take[]; pictures: Array<Picture | null> }) {
  const durations = sceneDurations(input.takes);
  const starts: number[] = [];
  durations.reduce((at, duration) => {
    starts.push(at);
    return at + duration;
  }, 0);
  const total = durations.reduce((sum, value) => sum + value, 0);
  const file = (name: string) => path.join(input.directory, name);

  await writeFile(file("timeline.json"), JSON.stringify(timelineFor({ ...input, durations })));
  await run(drawPython(), [RENDERER(), file("timeline.json"), "--video", file("picture.mp4"), "--ffmpeg", input.ffmpegPath]);
  await run(drawPython(), [RENDERER(), file("timeline.json"), "--stills", file("storyboard")]);
  await run(drawPython(), [RENDERER(), file("timeline.json"), "--thumbnail", file("thumbnail.png")]);

  const words: TimedWord[] = input.takes.flatMap((take, i) => take.words.map((word) => ({ word: word.word, startMs: word.startMs + (starts[i]! + LEAD_SEC) * 1000, endMs: word.endMs + (starts[i]! + LEAD_SEC) * 1000, speaker: input.scenes[i]!.speaker })));
  const portrait = input.frame.height > input.frame.width;
  const chunks = chunkStyledCaptions(words, portrait ? { maxWordsPerLine: 4, maxCharsPerLine: 24 } : { maxWordsPerLine: 7, maxCharsPerLine: 40 });
  const timing = input.takes.every((take) => take.measured) ? "measured" : "approximate";
  await writeFile(file("captions.ass"), explainerAss(chunks, timing, portrait));
  const plain = chunks.map((chunk) => ({ text: chunk.words.map((word) => word.word).join(" "), startMs: chunk.startMs, endMs: chunk.endMs }));
  await writeFile(file("captions.srt"), captionsToSrt(plain));
  const maxCps = Math.max(0, ...plain.filter((line) => line.endMs - line.startMs > 1000).map((line) => line.text.length / ((line.endMs - line.startMs) / 1000)));

  const edl: EditDecisionList = validateEdl({
    version: 1,
    templateId: "studio-storyboard-v1",
    ...input.frame,
    fps: FPS,
    platform: portrait ? "shorts" : "long",
    video: [{ id: "picture", assetPath: file("picture.mp4"), kind: "video", durationSec: total }],
    voices: input.takes.map((take, i) => ({ path: take.path, startSec: Math.round((starts[i]! + LEAD_SEC) * 1000) / 1000 })),
    music: { source: "procedural", gainDb: -23, duckUnderVoiceDb: 10, moods: moodsFor(input.scenes, starts, total) },
    sfx: input.scenes.flatMap((scene, i) => (scene.sfx === "none" ? [] : [{ kind: scene.sfx, atSec: Math.max(0.05, starts[i]!), gainDb: -21 }])).slice(0, 24),
    captions: { assPath: file("captions.ass"), timing, safeZone: { marginBottomPercent: 20, marginRightPercent: 12 } },
    loudness: { targetLUFS: -14, truePeakDb: -1.5 },
  });
  await writeFile(file("edl.json"), JSON.stringify(edl, null, 2));
  const encoded = await executeEdl({ ffmpegPath: input.ffmpegPath, edl, outputPath: file("final.mp4"), partialPath: file("final.partial.mp4"), preset: "veryfast", crf: 21, fontFile: TITLE_FONT });
  return { edl, checksum: encoded.checksum, applied: encoded.plan.applied, total, starts, durations, maxCps, timing };
}
