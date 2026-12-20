import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { HttpError } from "@/lib/api";
import { resolveMediaPath } from "@/lib/media/storage";
import { prisma } from "@/lib/prisma";
import { encodeTimeline, sha256File } from "@/lib/render/encode";
import { resolveFfmpegBinary } from "@/lib/render/ffmpeg-bin";
import { buildRenderManifest } from "@/lib/render/manifest";
import { buildRenderTimeline } from "@/lib/render/plan";
import { probeAudioDuration, probePlayableVideo } from "@/lib/render/probe";
import { compressLongPauses, sceneDurationForSpeech, trimSpeechEdges } from "@/lib/render/audio-trim";
import { synthesizeLocalSpeech } from "@/lib/tts/synthesize";
import { alignWordsToAudio } from "@/lib/captions/align";
import { buildAssKaraokeWithStats, chunkCaptionLines } from "@/lib/captions/ass";
import { assertResourcesForHeavyJob, recordBenchmark } from "@/lib/runtime/resource-manager";
import { buildScenePrompt, generateLocalImage, imageSizeForFrame, localImageHealth, unloadLocalImageModel, type LocalImageResult } from "@/lib/image/local-image";

const execFileAsync = promisify(execFile);

function dimensions(format: "short" | "long") {
  return format === "long"
    ? { width: 1280, height: 720, aspectRatio: "16:9" as const }
    : { width: 720, height: 1280, aspectRatio: "9:16" as const };
}

function sceneTexts(
  project: { topic: string; scripts: Array<{ hook: string; intro: string; body: string; cta: string; outro: string }> },
  format: "short" | "long",
) {
  const script = project.scripts[0];
  if (!script) {
    return [project.topic, "Explain the practical point.", "Close with one next action."];
  }
  const bodyParts = script.body
    .split(/\n{2,}/)
    .map((part) => part.replace(/^#+\s*/, "").trim())
    .filter(Boolean)
    .slice(0, format === "short" ? 3 : 16);
  return [script.hook, script.intro, ...bodyParts, script.cta || script.outro].filter(Boolean);
}

function escapeDrawtext(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'").slice(0, 80);
}

const SLIDE_PALETTES = [
  ["0x1e3a8a", "0x0f172a", "0x312e81"],
  ["0x7c2d12", "0x1c1917", "0x9a3412"],
] as const;

/**
 * Text slide over a slowly moving gradient. The motion keeps measured freeze checks honest
 * for a real moving picture. It is an FFmpeg slide, not an AI image.
 */
export function slideSourceFilter(width: number, height: number, durationSec: number, paletteIndex: number) {
  const [c0, c1, c2] = SLIDE_PALETTES[paletteIndex % SLIDE_PALETTES.length];
  return `gradients=s=${width}x${height}:d=${durationSec.toFixed(3)}:r=30:c0=${c0}:c1=${c1}:c2=${c2}:n=3:speed=0.02:type=linear`;
}

async function makeSlide(ffmpegPath: string, outputPath: string, width: number, height: number, text: string, durationSec: number, paletteIndex: number) {
  const font = process.platform === "win32" ? "C\\\\:/Windows/Fonts/arial.ttf" : "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf";
  await execFileAsync(
    ffmpegPath,
    [
      "-y",
      "-f", "lavfi",
      "-i", slideSourceFilter(width, height, durationSec, paletteIndex),
      "-vf", `drawtext=fontfile=${font}:text='${escapeDrawtext(text)}':fontcolor=white:fontsize=28:x=(w-text_w)/2:y=80`,
      "-c:v", "libx264",
      "-pix_fmt", "yuv420p",
      "-an",
      outputPath,
    ],
    { timeout: 60_000, windowsHide: true },
  );
}

/**
 * Slow Ken Burns push-in over a generated picture with a boxed title. Upscaling first keeps zoompan smooth.
 */
export function imageSlideFilter(width: number, height: number, durationSec: number, title: string, font: string) {
  const frames = Math.max(1, Math.round(durationSec * 30));
  const zoomStep = (0.12 / frames).toFixed(6);
  return [
    `scale=${width * 2}:${height * 2}:force_original_aspect_ratio=increase`,
    `crop=${width * 2}:${height * 2}`,
    `zoompan=z='min(zoom+${zoomStep},1.12)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${width}x${height}:fps=30`,
    `drawtext=fontfile=${font}:text='${escapeDrawtext(title)}':fontcolor=white:fontsize=28:x=(w-text_w)/2:y=80:box=1:boxcolor=black@0.45:boxborderw=14`,
  ].join(",");
}

async function makeImageSlide(ffmpegPath: string, imagePath: string, outputPath: string, width: number, height: number, text: string, durationSec: number) {
  const font = process.platform === "win32" ? "C\\\\:/Windows/Fonts/arial.ttf" : "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf";
  await execFileAsync(
    ffmpegPath,
    [
      "-y",
      "-i", imagePath,
      "-vf", imageSlideFilter(width, height, durationSec, text, font),
      "-frames:v", String(Math.max(1, Math.round(durationSec * 30))),
      "-c:v", "libx264",
      "-pix_fmt", "yuv420p",
      "-an",
      outputPath,
    ],
    { timeout: 120_000, windowsHide: true },
  );
}

/** Deterministic per-scene seed so a re-render of the same revision repeats its pictures. */
export function sceneSeed(revisionId: string, index: number) {
  let hash = 2166136261;
  for (const char of `${revisionId}:${index}`) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 2_147_483_647;
}

function spokenNarration(text: string) {
  return text.replace(/^#+\s*/, "").replace(/\s+/g, " ").trim();
}

function slideTitle(text: string) {
  // Typographic apostrophe keeps contractions readable without drawtext quote escaping.
  const words = spokenNarration(text).replace(/'/g, "\u2019").replace(/["\\:]/g, "").split(" ");
  let line = "";
  for (const word of words) {
    const next = `${line} ${word}`.trim();
    if (next.length > 42) break;
    line = next;
  }
  return line || "Scene";
}

export async function renderStandardProject(input: {
  projectId: string;
  channelId: string;
  format: "short" | "long";
  durationSec?: number;
  voice?: string | null;
  speed?: number;
}) {
  const project = await prisma.videoProject.findUnique({
    where: { id: input.projectId },
    include: { scripts: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  if (!project || project.channelId !== input.channelId) throw new HttpError("Not found.", 404);

  await assertResourcesForHeavyJob("render");
  const ffmpegPath = await resolveFfmpegBinary("ffmpeg");
  if (!ffmpegPath) throw new HttpError("Local FFmpeg was not found.", 422);
  const renderStarted = Date.now();

  const format = input.format;
  const size = dimensions(format);
  const texts = sceneTexts(project, format);
  const revisionId = project.scripts[0]?.id ?? `topic-${project.id}`;
  const directory = resolveMediaPath(["projects", project.id, "renders", revisionId, format]);
  await mkdir(directory, { recursive: true });

  const scenes: Array<{
    id: string;
    durationSec: number;
    shots: Array<{ id: string; sceneId: string; durationSec: number; localVideoPath: string }>;
    dialogue: Array<{
      id: string;
      sceneId: string;
      shotId: string;
      captionText: string;
      startOffsetMs: number;
      durationEstimateMs: number;
      localVoicePath: string;
    }>;
  }> = [];
  let voiceSource = "windows-speech";
  const alignedLines: Array<{ words: Array<{ word: string; startMs: number; endMs: number }>; timing: "measured" | "approximate" }> = [];
  let timelineCursorMs = 0;
  // Pictures first, then free the image model before speech, so both are never resident in RAM together.
  const sceneImages: Array<LocalImageResult | null> = texts.map(() => null);
  const imageErrors: string[] = [];
  const imageHealth = await localImageHealth();
  if (imageHealth.available) {
    await assertResourcesForHeavyJob("image");
    const imageSize = imageSizeForFrame(size.width, size.height);
    const visualNotes = project.scripts[0]?.visualNotes ?? [];
    for (const [index, text] of texts.entries()) {
      try {
        sceneImages[index] = await generateLocalImage({
          prompt: buildScenePrompt({ narration: spokenNarration(text), visualNote: visualNotes[index], topic: project.topic }),
          width: imageSize.width,
          height: imageSize.height,
          seed: sceneSeed(revisionId, index),
          outputPath: path.join(directory, `image-${index + 1}.png`),
        });
      } catch (error) {
        imageErrors.push(`scene ${index + 1}: ${error instanceof Error ? error.message : "image failed"}`);
      }
    }
    await unloadLocalImageModel();
  }

  for (const [index, text] of texts.entries()) {
    const clip = path.join(directory, `scene-${index + 1}.mp4`);
    const voice = path.join(directory, `voice-${index + 1}.wav`);
    const narration = spokenNarration(text);
    const speech = await synthesizeLocalSpeech({
      text: narration,
      voice: input.voice,
      speed: input.speed,
      language: project.language,
      outputPath: voice,
    });
    voiceSource = speech.provider;
    await trimSpeechEdges({ ffmpegPath, audioPath: voice, probeDuration: (filePath) => probeAudioDuration(filePath, ffmpegPath) });
    await compressLongPauses({ ffmpegPath, audioPath: voice });
    const spokenSec = await probeAudioDuration(voice, ffmpegPath);
    if (!(spokenSec > 0.2)) throw new HttpError("Spoken narration did not produce a usable audio duration.", 422);
    const sceneDuration = sceneDurationForSpeech(spokenSec);
    const aligned = await alignWordsToAudio({
      text: narration,
      audioPath: voice,
      startMs: 0,
      endMs: Math.round(spokenSec * 1000),
    });
    alignedLines.push({
      timing: aligned.timing,
      words: aligned.words.map((word) => ({
        word: word.word,
        startMs: word.startMs + timelineCursorMs,
        endMs: word.endMs + timelineCursorMs,
      })),
    });
    const sceneImage = sceneImages[index];
    if (sceneImage) {
      await makeImageSlide(ffmpegPath, sceneImage.path, clip, size.width, size.height, slideTitle(text), sceneDuration);
    } else {
      await makeSlide(ffmpegPath, clip, size.width, size.height, slideTitle(text), sceneDuration, index);
    }
    scenes.push({
      id: `scene-${index + 1}`,
      durationSec: sceneDuration,
      shots: [{ id: `shot-${index + 1}`, sceneId: `scene-${index + 1}`, durationSec: sceneDuration, localVideoPath: clip }],
      dialogue: [{
        id: `line-${index + 1}`,
        sceneId: `scene-${index + 1}`,
        shotId: `shot-${index + 1}`,
        captionText: narration.slice(0, 180),
        startOffsetMs: 0,
        durationEstimateMs: Math.round(spokenSec * 1000),
        localVoicePath: voice,
      }],
    });
    timelineCursorMs += Math.round(sceneDuration * 1000);
  }
  const timeline = buildRenderTimeline(scenes);
  const outputPath = path.join(directory, "final.mp4");
  const thumbnailPath = path.join(directory, "thumbnail.jpg");
  const captionsPath = path.join(directory, "captions.srt");
  const assPath = path.join(directory, "captions.ass");
  const timingPath = path.join(directory, "caption-timing.json");
  const manifestPath = path.join(directory, "manifest.json");
  const measured = alignedLines.length > 0 && alignedLines.every((line) => line.timing === "measured");
  let burnedAss: string | null = null;
  let captionStats: { lines: number; maxCps: number; linesOverCap: number; cpsCap: number } | null = null;
  let captionFallback: string | null = null;
  try {
    // Short on-screen lines per scene. Measured lines that read faster than the cap are reported, not dropped;
    // approximate timing stays strict and falls back to SRT.
    const captionLines = alignedLines.flatMap((line, index) =>
      chunkCaptionLines(line.words, { nextStartMs: alignedLines[index + 1]?.words[0]?.startMs }),
    );
    const built = buildAssKaraokeWithStats({
      lines: captionLines,
      platform: format === "long" ? "long" : "shorts",
      timingKind: measured ? "measured" : "approximate",
      cpsPolicy: measured ? "report" : "throw",
    });
    await writeFile(assPath, built.ass, "utf8");
    burnedAss = assPath;
    captionStats = built.stats;
  } catch (error) {
    burnedAss = null;
    captionFallback = error instanceof Error ? error.message : "ASS caption build failed.";
  }
  await writeFile(
    timingPath,
    `${JSON.stringify({ timing: measured ? "measured" : "approximate", burned: burnedAss ? "ass-karaoke" : "srt", captionStats, captionFallback, lines: alignedLines }, null, 2)}\n`,
    "utf8",
  );
  const encoded = await encodeTimeline({
    ffmpegPath,
    videoPaths: timeline.videoPaths,
    voices: timeline.voices,
    captions: timeline.captions,
    concatPath: path.join(directory, "timeline.ffconcat"),
    subtitlesPath: captionsPath,
    assPath: burnedAss,
    partialPath: path.join(directory, ".final.partial.mp4"),
    outputPath,
    width: size.width,
    height: size.height,
    fps: 30,
    preset: "ultrafast",
    videoCrf: 28,
  });
  await recordBenchmark("standard-render", {
    projectId: project.id,
    format,
    voiceSource,
    captionTiming: measured ? "measured" : "approximate",
    durationMs: Date.now() - renderStarted,
    aiImages: sceneImages.filter(Boolean).length,
    imageDevice: sceneImages.find(Boolean)?.device ?? null,
    imageMs: sceneImages.reduce((total, image) => total + (image?.elapsedMs ?? 0), 0),
    imageErrors: imageErrors.length,
  });

  await execFileAsync(ffmpegPath, ["-y", "-i", outputPath, "-frames:v", "1", thumbnailPath], { timeout: 15_000, windowsHide: true });
  const probe = await probePlayableVideo(outputPath, ffmpegPath);
  const checksum = encoded.checksum;
  const manifest = buildRenderManifest({
    kind: "render-manifest",
    format,
    aspectRatio: size.aspectRatio,
    width: size.width,
    height: size.height,
    durationMs: Math.round(timeline.durationMs),
    engine: "standard",
    provider: "local-ffmpeg",
    output: { path: outputPath, checksum, mimeType: "video/mp4" },
    thumbnail: { path: thumbnailPath, checksum: await sha256File(thumbnailPath), mimeType: "image/jpeg" },
    chapters: scenes.map((scene, index) => ({
      startMs: Math.round(scenes.slice(0, index).reduce((total, item) => total + item.durationSec, 0) * 1000),
      title: texts[index]?.slice(0, 40) || `Scene ${index + 1}`,
    })),
    provenance: {
      rights: "original",
      generatedAt: new Date().toISOString(),
      ffmpeg: "local-ffmpeg",
      syntheticMedia: sceneImages.some(Boolean),
      sources: [
        ...(await Promise.all(timeline.videoPaths.map(async (sourcePath) => ({
          role: "video" as const,
          path: sourcePath,
          checksum: await sha256File(sourcePath),
          rights: "original" as const,
        })))),
        ...(await Promise.all(sceneImages.filter((image): image is LocalImageResult => Boolean(image)).map(async (image) => ({
          role: "image" as const,
          path: image.path,
          checksum: await sha256File(image.path),
          rights: "ai-generated" as const,
          generator: {
            provider: image.provider,
            model: image.model,
            license: image.license,
            device: image.device,
            seed: image.seed,
            steps: image.steps,
            prompt: image.prompt,
          },
        })))),
      ],
    },
  });
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  const saved = await prisma.projectRender.create({
    data: {
      projectId: project.id,
      revisionId,
      format,
      outputPath,
      thumbnailPath,
      captionsPath,
      manifestPath,
      checksum,
      width: probe.width,
      height: probe.height,
      durationMs: Math.round(probe.durationSec * 1000),
      voiceSource,
    },
  });

  return { render: saved, probe, manifest, voiceSource };
}
