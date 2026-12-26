/**
 * Produces a code-drawn explainer from a scene script: checks it, voices each scene with Kokoro,
 * times captions, draws stick figures, and muxes. Never publishes.
 *
 *   npx tsx scripts/produce-explainer.ts content/explainers/<id>.json --stills   (preview only, no voice)
 *   npx tsx scripts/produce-explainer.ts content/explainers/<id>.json
 */
import "../src/lib/env/load-local-env";
import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { alignWordsToAudio } from "../src/lib/captions/align";
import { chunkStyledCaptions, type TimedWord } from "../src/lib/creative/captions";
import { checkExplainerScript, explainerScriptSchema, sourceList } from "../src/lib/explainer/script";
import { explainerAss } from "../src/lib/explainer/captions";
import { resolveMediaPath } from "../src/lib/media/storage";
import { compressLongPauses, trimSpeechEdges } from "../src/lib/render/audio-trim";
import { refineLoudness } from "../src/lib/render/encode";
import { resolveFfmpegBinary } from "../src/lib/render/ffmpeg-bin";
import { probeAudioDuration } from "../src/lib/render/probe";
import { synthesizeLocalSpeech } from "../src/lib/tts/synthesize";

const run = promisify(execFile);
const FPS = 24;
const SCENE_TAIL_SEC = 0.35;

async function main() {
  const [scriptPath, flag] = process.argv.slice(2);
  if (!scriptPath) throw new Error("Usage: produce-explainer.ts <script.json> [--stills]");
  const script = explainerScriptSchema.parse(JSON.parse(await readFile(scriptPath, "utf8")));
  const problems = checkExplainerScript(script);
  if (problems.length) throw new Error(`Script blocked:\n${problems.map((p) => `  ${p.scene}: ${p.code} ${p.evidence}`).join("\n")}`);

  const writeRoot = process.env.CREATORPILOT_WRITE_ROOT || process.env.CREATORPILOT_STORAGE_ROOT || "D:/CreatorPilot-Storage";
  const python = process.env.STICKFIGURE_PYTHON || path.join(writeRoot, "runtimes", "draw-venv", "Scripts", "python.exe");
  const renderer = path.resolve("scripts/render/stickfigure.py");
  const ffmpegPath = await resolveFfmpegBinary("ffmpeg");
  if (!ffmpegPath) throw new Error("Local FFmpeg was not found.");
  const directory = resolveMediaPath(["explainers", script.id]);
  await mkdir(directory, { recursive: true });
  const file = (name: string) => path.join(directory, name);
  const draw = (args: string[]) => run(python, [renderer, ...args], { timeout: 60 * 60_000, maxBuffer: 8 * 1024 * 1024, windowsHide: true });

  if (flag === "--stills") {
    const scenes = script.scenes.map((scene) => ({ ...scene, durationSec: 8 }));
    await writeFile(file("timeline-preview.json"), JSON.stringify({ fps: FPS, scenes }));
    await draw([file("timeline-preview.json"), "--stills", file("contact-sheet.png")]);
    console.log(file("contact-sheet.png"));
    return;
  }

  const scenes: Array<(typeof script.scenes)[number] & { durationSec: number }> = [];
  const voices: Array<{ path: string; startSec: number }> = [];
  const words: TimedWord[] = [];
  let timing: "measured" | "approximate" = "measured";
  let cursor = 0;
  for (const [index, scene] of script.scenes.entries()) {
    const audioPath = file(`voice-${index + 1}-${scene.id}.wav`);
    const speech = await synthesizeLocalSpeech({ text: scene.narration, voice: script.voice, speed: 0.95, language: "en", outputPath: audioPath });
    // A fallback voice would change the channel's sound without anyone noticing.
    if (speech.provider !== "local-tts") throw new Error(`Kokoro did not answer (got ${speech.provider}). Start it with scripts/start-sidecars.ps1.`);
    await trimSpeechEdges({ ffmpegPath, audioPath, probeDuration: (p) => probeAudioDuration(p, ffmpegPath) });
    await compressLongPauses({ ffmpegPath, audioPath });
    const spoken = await probeAudioDuration(audioPath, ffmpegPath);
    const aligned = await alignWordsToAudio({ text: scene.narration, audioPath, startMs: 0, endMs: Math.round(spoken * 1000) });
    if (aligned.timing === "approximate") timing = "approximate";
    for (const word of aligned.words) words.push({ word: word.word, startMs: word.startMs + cursor * 1000, endMs: word.endMs + cursor * 1000 });
    const durationSec = spoken + SCENE_TAIL_SEC;
    scenes.push({ ...scene, durationSec });
    voices.push({ path: audioPath, startSec: cursor });
    cursor += durationSec;
    console.log(`voiced ${scene.id}: ${spoken.toFixed(1)} s`);
  }

  await writeFile(file("timeline.json"), JSON.stringify({ fps: FPS, scenes }));
  await draw([file("timeline.json"), "--stills", file("contact-sheet.png")]);
  console.log("drawing frames");
  await draw([file("timeline.json"), "--video", file("silent.mp4"), "--ffmpeg", ffmpegPath]);

  const chunks = chunkStyledCaptions(words, { maxWordsPerLine: 7, maxCharsPerLine: 40 });
  await writeFile(file("captions.ass"), explainerAss(chunks, timing));
  const inputs = voices.flatMap((voice) => ["-i", voice.path]);
  const delayed = voices.map((voice, i) => `[${i + 1}:a]adelay=${Math.round(voice.startSec * 1000)}:all=1[a${i}]`).join(";");
  const mix = `${voices.map((_, i) => `[a${i}]`).join("")}amix=inputs=${voices.length}:normalize=0:dropout_transition=0,apad[aout]`;
  // cwd is the output folder so the subtitle filter needs no Windows path escaping.
  await run(
    ffmpegPath,
    ["-y", "-loglevel", "error", "-i", "silent.mp4", ...inputs, "-filter_complex", `${delayed};${mix};[0:v]ass=captions.ass[vout]`,
      "-map", "[vout]", "-map", "[aout]", "-shortest", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", "-movflags", "+faststart", "final.mp4"],
    { cwd: directory, timeout: 60 * 60_000, maxBuffer: 8 * 1024 * 1024, windowsHide: true },
  );
  await refineLoudness(ffmpegPath, file("final.mp4"), -14);
  await writeFile(file("description.txt"), `${script.title}\n\nSources:\n${sourceList(script)}\n\nDrawings are made with code. The voice is synthetic.\n`);
  console.log(`${file("final.mp4")} (${cursor.toFixed(1)} s, captions ${timing})`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
