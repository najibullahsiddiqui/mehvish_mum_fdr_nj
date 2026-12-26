/**
 * Produces a code-drawn explainer from a scene script: checks it, voices each scene with Kokoro,
 * times captions, draws, muxes, cuts the Short, draws the thumbnail and measures the result.
 * Never publishes.
 *
 *   npx tsx scripts/produce-explainer.ts content/explainers/<id>.json --check    (rules only)
 *   npx tsx scripts/produce-explainer.ts content/explainers/<id>.json --stills   (preview, no voice)
 *   npx tsx scripts/produce-explainer.ts content/explainers/<id>.json
 */
import "../src/lib/env/load-local-env";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { alignWordsToAudio } from "../src/lib/captions/align";
import { chunkStyledCaptions, type TimedWord } from "../src/lib/creative/captions";
import { explainerAss } from "../src/lib/explainer/captions";
import { FORMATS } from "../src/lib/explainer/formats";
import { chapterList, videoDescription } from "../src/lib/explainer/package";
import { unplannedSilences } from "../src/lib/explainer/pauses";
import { spokenText } from "../src/lib/explainer/speech";
import { checkExplainerScript, estimateSeconds, explainerScriptSchema, scriptWarnings, type ExplainerScript } from "../src/lib/explainer/script";
import { resolveMediaPath } from "../src/lib/media/storage";
import { runFfmpegMeasurement, segmentProbeArgs, SEGMENT_PROBES } from "../src/lib/quality/measure";
import { compressLongPauses, parseSilenceSpans, trimSpeechEdges } from "../src/lib/render/audio-trim";
import { refineLoudness } from "../src/lib/render/encode";
import { resolveFfmpegBinary } from "../src/lib/render/ffmpeg-bin";
import { probeAudioDuration } from "../src/lib/render/probe";
import { synthesizeLocalSpeech } from "../src/lib/tts/synthesize";

const run = promisify(execFile);
const FPS = 24;
/** Voice and pace candidates for --audition; the first one is what the script uses now. */
const AUDITIONS = [
  { name: "B-michael-slow", voice: "am_michael", speed: 0.86, pause: 0.6 },
  { name: "C-fenrir-slow", voice: "am_fenrir", speed: 0.88, pause: 0.6 },
  { name: "D-george-british", voice: "bm_george", speed: 0.9, pause: 0.6 },
  { name: "E-heart-female", voice: "af_heart", speed: 0.9, pause: 0.6 },
];

type Scene = ExplainerScript["scenes"][number];
type Voiced = Scene & { durationSec: number; audioPath: string; words: TimedWord[]; measured: boolean };

async function main() {
  const [scriptPath, flag] = process.argv.slice(2);
  if (!scriptPath) throw new Error("Usage: produce-explainer.ts <script.json> [--check|--stills|--audition]");
  const script = explainerScriptSchema.parse(JSON.parse(await readFile(scriptPath, "utf8")));
  for (const warning of scriptWarnings(script)) console.log(`warning ${warning.scene}: ${warning.code} (${warning.evidence})`);
  const problems = checkExplainerScript(script);
  if (problems.length) throw new Error(`Script blocked:\n${problems.map((p) => `  ${p.scene}: ${p.code} ${p.evidence}`).join("\n")}`);
  if (flag === "--check") {
    console.log(`script passes (${script.scenes.length} scenes, about ${Math.round(estimateSeconds(script.scenes, script.speed, script.pause))} s)`);
    return;
  }

  const storage = process.env.CREATORPILOT_WRITE_ROOT || process.env.CREATORPILOT_STORAGE_ROOT || "D:/CreatorPilot-Storage";
  const python = process.env.STICKFIGURE_PYTHON || path.join(storage, "runtimes", "draw-venv", "Scripts", "python.exe");
  const renderer = path.resolve("scripts/render/stickfigure.py");
  const ffmpegPath = await resolveFfmpegBinary("ffmpeg");
  const ffprobePath = await resolveFfmpegBinary("ffprobe");
  if (!ffmpegPath || !ffprobePath) throw new Error("Local FFmpeg was not found.");
  const directory = resolveMediaPath(["explainers", script.id]);
  const voiceDirectory = path.join(directory, "voice");
  await mkdir(voiceDirectory, { recursive: true });
  const file = (name: string) => path.join(directory, name);
  const draw = (args: string[]) => run(python, [renderer, ...args], { timeout: 60 * 60_000, maxBuffer: 8 * 1024 * 1024, windowsHide: true });
  const status = async (state: "running" | "done" | "failed", step: string) => {
    console.log(step);
    await writeFile(file("status.json"), JSON.stringify({ state, step, at: new Date().toISOString() }));
  };

  if (flag === "--stills") {
    const scenes = script.scenes.map((scene) => ({ ...scene, durationSec: 8 }));
    await writeFile(file("timeline-preview.json"), JSON.stringify({ fps: FPS, scenes }));
    await draw([file("timeline-preview.json"), "--stills", file("contact-sheet.png")]);
    console.log(file("contact-sheet.png"));
    return;
  }

  /** A scene is voiced again only when its spoken words, voice or speed changed. */
  async function voice(scene: Scene, delivery: { voice: string; speed: number; pause: number } = script): Promise<Voiced> {
    const text = spokenText(scene.narration, script.say);
    const key = createHash("sha256").update(`${delivery.voice}|${delivery.speed}|${text}`).digest("hex").slice(0, 16);
    const audioPath = path.join(voiceDirectory, `${key}.wav`);
    const cachePath = path.join(voiceDirectory, `${key}.json`);
    const cached = await readFile(cachePath, "utf8").then((text) => JSON.parse(text) as { spoken: number; words: TimedWord[]; measured: boolean }).catch(() => null);
    // Approximate timing is retried, in case the alignment sidecar has come back.
    if (cached?.measured && (await stat(audioPath).catch(() => null))) {
      return { ...scene, durationSec: cached.spoken + delivery.pause, audioPath, words: cached.words, measured: true };
    }
    const speech = await synthesizeLocalSpeech({ text, voice: delivery.voice, speed: delivery.speed, language: "en", outputPath: audioPath });
    // A fallback voice would change the channel's sound without anyone noticing.
    if (speech.provider !== "local-tts") throw new Error(`Kokoro did not answer (got ${speech.provider}). Start it with scripts/start-sidecars.ps1.`);
    await trimSpeechEdges({ ffmpegPath: ffmpegPath!, audioPath, probeDuration: (p) => probeAudioDuration(p, ffmpegPath!) });
    await compressLongPauses({ ffmpegPath: ffmpegPath!, audioPath });
    const spoken = await probeAudioDuration(audioPath, ffmpegPath!);
    const aligned = await alignWordsToAudio({ text: scene.narration, audioPath, startMs: 0, endMs: Math.round(spoken * 1000) });
    const measured = aligned.timing !== "approximate";
    await writeFile(cachePath, JSON.stringify({ spoken, words: aligned.words, measured }));
    return { ...scene, durationSec: spoken + delivery.pause, audioPath, words: aligned.words, measured };
  }

  async function assemble(scenes: Voiced[], name: "final" | "short") {
    const portrait = name === "short";
    const starts: number[] = [];
    const words: TimedWord[] = [];
    let cursor = 0;
    for (const scene of scenes) {
      starts.push(cursor);
      for (const word of scene.words) words.push({ word: word.word, startMs: word.startMs + cursor * 1000, endMs: word.endMs + cursor * 1000 });
      cursor += scene.durationSec;
    }
    const timing = scenes.every((scene) => scene.measured) ? "measured" : "approximate";
    const timeline = `timeline-${name}.json`;
    await writeFile(file(timeline), JSON.stringify({ fps: FPS, scenes }));
    await draw([file(timeline), "--video", file(`silent-${name}.mp4`), "--ffmpeg", ffmpegPath!, ...(portrait ? ["--portrait"] : [])]);
    const chunks = chunkStyledCaptions(words, portrait ? { maxWordsPerLine: 4, maxCharsPerLine: 24 } : { maxWordsPerLine: 7, maxCharsPerLine: 40 });
    await writeFile(file(`captions-${name}.ass`), explainerAss(chunks, timing, portrait));
    const inputs = scenes.flatMap((scene) => ["-i", scene.audioPath]);
    const delayed = scenes.map((_, i) => `[${i + 1}:a]adelay=${Math.round(starts[i] * 1000)}:all=1[a${i}]`).join(";");
    const mix = `${scenes.map((_, i) => `[a${i}]`).join("")}amix=inputs=${scenes.length}:normalize=0:dropout_transition=0,apad[aout]`;
    // The filter graph grows with the scene count, so it goes in a file, not on the command line.
    await writeFile(file(`mix-${name}.txt`), `${delayed};${mix};[0:v]ass=captions-${name}.ass[vout]`);
    // cwd is the output folder so the subtitle filter needs no Windows path escaping.
    await run(
      ffmpegPath!,
      ["-y", "-loglevel", "error", "-i", `silent-${name}.mp4`, ...inputs, "-/filter_complex", `mix-${name}.txt`,
        "-map", "[vout]", "-map", "[aout]", "-shortest", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", "-movflags", "+faststart", `${name}.mp4`],
      { cwd: directory, timeout: 60 * 60_000, maxBuffer: 8 * 1024 * 1024, windowsHide: true },
    );
    await refineLoudness(ffmpegPath!, file(`${name}.mp4`), -14);
    const measured = await runFfmpegMeasurement({ ffmpegPath: ffmpegPath!, ffprobePath: ffprobePath!, mediaPath: file(`${name}.mp4`), plannedDurationSec: cursor });
    // Pauses between scenes are part of the script, so only other silences fail.
    const silence = measured.checks.find((check) => check.code === "silence_segment");
    const probe = SEGMENT_PROBES.find((item) => item.code === "silence_segment")!;
    const { stderr } = await run(ffmpegPath!, segmentProbeArgs(file(`${name}.mp4`), probe), { windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
    const ends = [...starts.slice(1), cursor];
    const unplanned = unplannedSilences(parseSilenceSpans(stderr), ends, script.pause);
    if (silence && !silence.message) {
      Object.assign(silence, { pass: unplanned.length === 0, value: unplanned.length, threshold: `0 silences other than the ${script.pause} s scene pauses` });
      measured.passed = measured.checks.every((check) => check.pass);
    }
    // The estimate that let the script through can be wrong, so the real running time is checked too.
    const format = FORMATS[portrait ? "short" : script.format];
    const withinLength = cursor >= format.minSec && cursor <= format.maxSec;
    measured.checks.push({ kind: "deterministic", code: "format_length", pass: withinLength, value: Math.round(cursor), threshold: Number.isFinite(format.maxSec) ? `${format.minSec} to ${format.maxSec} s` : "no limit" });
    measured.passed = measured.passed && withinLength;
    return { starts, seconds: cursor, timing, measured };
  }

  if (flag === "--audition") {
    // The hook plus the scenes with the hardest words, read the same way by each candidate.
    const hard = script.scenes.filter((scene) => spokenText(scene.narration, script.say) !== scene.narration);
    const sample = [...new Set([script.scenes[0]!, ...hard.slice(0, 3)])];
    const folder = path.join(directory, "audition");
    await mkdir(folder, { recursive: true });
    for (const candidate of [{ name: "A-current", voice: script.voice, speed: script.speed, pause: script.pause }, ...AUDITIONS]) {
      const parts: Voiced[] = [];
      for (const scene of sample) parts.push(await voice(scene, candidate));
      const pads = parts.map((_, i) => `[${i}:a]apad=pad_dur=${candidate.pause}[a${i}]`).join(";");
      const join = `${parts.map((_, i) => `[a${i}]`).join("")}concat=n=${parts.length}:v=0:a=1,loudnorm=I=-14:TP=-1.5[out]`;
      const output = path.join(folder, `${candidate.name}.mp3`);
      await run(ffmpegPath, ["-y", "-loglevel", "error", ...parts.flatMap((part) => ["-i", part.audioPath]),
        "-filter_complex", `${pads};${join}`, "-map", "[out]", "-ar", "48000", "-b:a", "160k", output], { windowsHide: true });
      console.log(`${output} (${(await probeAudioDuration(output, ffmpegPath)).toFixed(1)} s)`);
    }
    return;
  }

  try {
    const voiced: Voiced[] = [];
    for (const [index, scene] of script.scenes.entries()) {
      await status("running", `voice ${index + 1}/${script.scenes.length}: ${scene.id}`);
      voiced.push(await voice(scene));
    }
    await status("running", "drawing the video");
    await writeFile(file("timeline.json"), JSON.stringify({ fps: FPS, scenes: voiced }));
    await draw([file("timeline.json"), "--stills", file("contact-sheet.png")]);
    const main = await assemble(voiced, "final");

    let short: Awaited<ReturnType<typeof assemble>> | null = null;
    if (script.short) {
      await status("running", "cutting the Short");
      short = await assemble(script.short.scenes.map((id) => voiced.find((scene) => scene.id === id)!), "short");
    }
    if (script.thumbnail) {
      await writeFile(file("timeline-thumbnail.json"), JSON.stringify({ fps: FPS, scenes: [{ ...script.thumbnail, durationSec: 1 }] }));
      await draw([file("timeline-thumbnail.json"), "--thumbnail", file("thumbnail.png")]);
    }
    await writeFile(file("description.txt"), videoDescription(script, chapterList(script.scenes, main.starts)));
    const passed = main.measured.passed && (short?.measured.passed ?? true) && main.timing === "measured";
    await writeFile(
      file("quality.json"),
      JSON.stringify(
        {
          passed,
          warnings: scriptWarnings(script),
          video: { seconds: main.seconds, captions: main.timing, checks: main.measured.checks },
          short: short && { seconds: short.seconds, captions: short.timing, checks: short.measured.checks },
          note: "Technical checks only. Facts, pronunciation and interest need a person to watch.",
        },
        null,
        2,
      ),
    );
    await status("done", `${file("final.mp4")} (${main.seconds.toFixed(1)} s, captions ${main.timing}, technical checks ${passed ? "pass" : "FAIL"})`);
  } catch (error) {
    await status("failed", error instanceof Error ? error.message.slice(0, 500) : String(error));
    throw error;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
