/**
 * Smoke test for the live EDL executor on real inputs, without touching the database.
 *
 *   npx tsx scripts/verify-live-edl.ts <folder with image-N.png and voice-N.wav> <output folder>
 *
 * Builds an EDL with alternating camera moves, crossfades, a hook punch-in, the procedural music
 * bed, transition sounds and the progress bar, validates it, renders it, and writes edl.json.
 */
import { readdir, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { executeEdl } from "@/lib/edit/live";
import { buildStoryEdl } from "@/lib/edit/story";
import { resolveFfmpegBinary } from "@/lib/render/ffmpeg-bin";
import { probeAudioDuration } from "@/lib/render/probe";

async function main() {
  const [source, out] = process.argv.slice(2);
  if (!source || !out) throw new Error("Usage: verify-live-edl.ts <source folder> <output folder>");
  const ffmpegPath = await resolveFfmpegBinary("ffmpeg");
  if (!ffmpegPath) throw new Error("FFmpeg not found.");
  await mkdir(out, { recursive: true });
  const files = await readdir(source);
  const count = files.filter((file) => /^image-\d+\.png$/.test(file)).length;
  const scenes = [];
  for (let index = 1; index <= count; index += 1) {
    const voicePath = path.join(source, `voice-${index}.wav`);
    scenes.push({
      assetPath: path.join(source, `image-${index}.png`),
      kind: "image" as const,
      rights: "ai-generated" as const,
      title: index === 1 ? "Live EDL smoke test" : undefined,
      voicePath,
      spokenSec: await probeAudioDuration(voicePath, ffmpegPath),
    });
  }
  const story = buildStoryEdl({ templateId: "verify-live-edl", width: 720, height: 1280, platform: "shorts", scenes, captions: { timing: "approximate" } });
  await writeFile(path.join(out, "edl.json"), `${JSON.stringify(story.edl, null, 2)}\n`, "utf8");
  const started = Date.now();
  const result = await executeEdl({
    ffmpegPath,
    edl: story.edl,
    outputPath: path.join(out, "final.mp4"),
    partialPath: path.join(out, ".final.partial.mp4"),
    preset: "veryfast",
    crf: 23,
    fontFile: process.platform === "win32" ? "C\\\\:/Windows/Fonts/arialbd.ttf" : "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
  });
  console.log(JSON.stringify({ seconds: result.plan.durationSec, applied: result.plan.applied, loudnessRefined: result.loudnessRefined, renderMs: Date.now() - started }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
