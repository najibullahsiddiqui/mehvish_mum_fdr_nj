import { assertStorageWritable } from "@/lib/storage/guard";
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { HttpError } from "@/lib/api";
import { resolveMediaPath } from "@/lib/media/storage";
import { prisma } from "@/lib/prisma";
import { sha256File } from "@/lib/render/encode";
import { resolveFfmpegBinary } from "@/lib/render/ffmpeg-bin";
import { buildRenderManifest } from "@/lib/render/manifest";
import { captionsToSrt } from "@/lib/render/plan";
import { probeAudioDuration, probePlayableVideo } from "@/lib/render/probe";
import { compressLongPauses, trimSpeechEdges } from "@/lib/render/audio-trim";
import { synthesizeLocalSpeech } from "@/lib/tts/synthesize";
import { adaptiveSpeed, captionLimitsForFormat, speechRateCps, targetCpsForScene, type ScenePacing } from "@/lib/voice/pacing";
import { alignWordsToAudio } from "@/lib/captions/align";
import { buildAssKaraokeWithStats, chunkCaptionLines } from "@/lib/captions/ass";
import { assertResourcesForHeavyJob, recordBenchmark } from "@/lib/runtime/resource-manager";
import { buildScenePrompt, generateLocalImage, imageSizeForFrame, localImageHealth, sceneShotLanguage, stableSeed, unloadLocalImageModel, type LocalImageResult } from "@/lib/image/local-image";
import { kenBurnsFilter } from "@/lib/render/ken-burns";
import { executeEdl } from "@/lib/edit/live";
import { buildStoryEdl, type StorySceneInput } from "@/lib/edit/story";

const execFileAsync = promisify(execFile);

function dimensions(format: "short" | "long") {
  return format === "long"
    ? { width: 1280, height: 720, aspectRatio: "16:9" as const }
    : { width: 720, height: 1280, aspectRatio: "9:16" as const };
}

/** Spoken words a short can hold and still land near 45 to 60 seconds after the edit. */
export const SHORT_WORD_BUDGET = 140;

function wordCount(text: string) {
  return text.split(/\s+/).filter(Boolean).length;
}

/** A body part as narration: headings are section labels, not lines to speak, and "Example:" style labels are dropped. */
export function narrationPart(part: string) {
  const trimmed = part.trim();
  if (!trimmed || /^#+\s/.test(trimmed)) return "";
  return trimmed.replace(/^(example|note|tip)\s*:\s*/i, "").trim();
}

/**
 * Scene texts in story order. A short always keeps its hook, intro and call to action and takes body
 * parts in order while the spoken total stays inside the word budget, so the story never skips ahead.
 */
export function sceneTexts(
  project: { topic: string; scripts: Array<{ hook: string; intro: string; body: string; cta: string; outro: string }> },
  format: "short" | "long",
) {
  const script = project.scripts[0];
  if (!script) {
    return [project.topic, "Explain the practical point.", "Close with one next action."];
  }
  const close = script.cta || script.outro;
  const bodyParts = script.body.split(/\n{2,}/).map(narrationPart).filter(Boolean);
  if (format === "long") return [script.hook, script.intro, ...bodyParts.slice(0, 16), close].filter(Boolean);
  let words = wordCount(script.hook) + wordCount(script.intro) + wordCount(close);
  const chosen: string[] = [];
  for (const part of bodyParts) {
    if (chosen.length >= 4 || words + wordCount(part) > SHORT_WORD_BUDGET) break;
    chosen.push(part);
    words += wordCount(part);
  }
  if (!chosen.length && bodyParts[0]) chosen.push(bodyParts[0]);
  return [script.hook, script.intro, ...chosen, close].filter(Boolean);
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

/** Moving gradient background clip. The EDL executor draws the title over it. */
async function makeSlide(ffmpegPath: string, outputPath: string, width: number, height: number, durationSec: number, paletteIndex: number) {
  await execFileAsync(
    ffmpegPath,
    ["-y", "-f", "lavfi", "-i", slideSourceFilter(width, height, durationSec, paletteIndex), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-an", outputPath],
    { timeout: 60_000, windowsHide: true },
  );
}

const TITLE_FONT = process.platform === "win32" ? "C\\\\:/Windows/Fonts/arialbd.ttf" : "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf";

/** Push-in over a generated picture with a boxed title. */
export function imageSlideFilter(width: number, height: number, durationSec: number, title: string, font: string) {
  return [
    kenBurnsFilter(width, height, durationSec),
    `drawtext=fontfile=${font}:text='${escapeDrawtext(title)}':fontcolor=white:fontsize=28:x=(w-text_w)/2:y=80:box=1:boxcolor=black@0.45:boxborderw=14`,
  ].join(",");
}

/** Deterministic per-scene seed so a re-render of the same revision repeats its pictures. */
export function sceneSeed(revisionId: string, index: number) {
  return stableSeed(`${revisionId}:${index}`);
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
  await assertStorageWritable();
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

  let voiceSource = "windows-speech";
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
          prompt: buildScenePrompt({
            narration: spokenNarration(text),
            visualNote: visualNotes[index],
            topic: project.topic,
            shot: sceneShotLanguage(index, texts.length),
          }),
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

  // Voice every scene and align its words. Timing on the final timeline is decided by the edit below.
  const pacing: ScenePacing[] = [];
  const voiced: Array<{ narration: string; voicePath: string; spokenSec: number; timing: "measured" | "approximate"; words: Array<{ word: string; startMs: number; endMs: number }> }> = [];
  for (const [index, text] of texts.entries()) {
    const voice = path.join(directory, `voice-${index + 1}.wav`);
    const narration = spokenNarration(text);
    // Voice, clean the edges and long pauses, then measure the pace. A scene that reads faster than a
    // readable caption pace is re-voiced once, only as slow as needed. An explicit owner speed is kept as is.
    const voiceOnce = async (speed: number | undefined) => {
      const speech = await synthesizeLocalSpeech({ text: narration, voice: input.voice, speed, language: project.language, outputPath: voice });
      voiceSource = speech.provider;
      await trimSpeechEdges({ ffmpegPath, audioPath: voice, probeDuration: (filePath) => probeAudioDuration(filePath, ffmpegPath) });
      await compressLongPauses({ ffmpegPath, audioPath: voice });
      return probeAudioDuration(voice, ffmpegPath);
    };
    const startSpeed = input.speed ?? 1;
    let spokenSec = await voiceOnce(input.speed);
    const targetCps = targetCpsForScene(index);
    const initialCps = speechRateCps(narration, spokenSec);
    const slower = input.speed === undefined ? adaptiveSpeed({ measuredCps: initialCps, currentSpeed: startSpeed, targetCps }) : null;
    if (slower !== null) spokenSec = await voiceOnce(slower);
    pacing.push({
      scene: index + 1,
      targetCps,
      initialCps: Math.round(initialCps * 10) / 10,
      finalCps: Math.round(speechRateCps(narration, spokenSec) * 10) / 10,
      speed: slower ?? startSpeed,
      revoiced: slower !== null,
    });
    if (!(spokenSec > 0.2)) throw new HttpError("Spoken narration did not produce a usable audio duration.", 422);
    const aligned = await alignWordsToAudio({ text: narration, audioPath: voice, startMs: 0, endMs: Math.round(spokenSec * 1000) });
    voiced.push({ narration, voicePath: voice, spokenSec, timing: aligned.timing, words: aligned.words.map(({ word, startMs, endMs }) => ({ word, startMs, endMs })) });
  }

  // Editing decisions: one EDL decides clip lengths, overlaps, camera, sound and where each line lands.
  const outputPath = path.join(directory, "final.mp4");
  const thumbnailPath = path.join(directory, "thumbnail.jpg");
  const captionsPath = path.join(directory, "captions.srt");
  const assPath = path.join(directory, "captions.ass");
  const timingPath = path.join(directory, "caption-timing.json");
  const manifestPath = path.join(directory, "manifest.json");
  const edlPath = path.join(directory, "edl.json");
  const measured = voiced.length > 0 && voiced.every((line) => line.timing === "measured");
  const storyScenes: StorySceneInput[] = texts.map((text, index) => {
    const image = sceneImages[index];
    return {
      assetPath: image ? image.path : path.join(directory, `scene-${index + 1}.mp4`),
      kind: image ? "image" : "video",
      rights: image ? "ai-generated" : "original",
      // The hook carries its title. Picture scenes after it let the captions speak; plain slides keep a title.
      title: index === 0 || !image ? slideTitle(text) : undefined,
      voicePath: voiced[index]!.voicePath,
      spokenSec: voiced[index]!.spokenSec,
    };
  });
  const draft = buildStoryEdl({ templateId: `standard-${format}-story-v1`, width: size.width, height: size.height, platform: format === "long" ? "long" : "shorts", scenes: storyScenes, captions: { timing: measured ? "measured" : "approximate" } });
  for (const [index, clip] of draft.edl.video.entries()) {
    if (clip.kind === "video") await makeSlide(ffmpegPath, clip.assetPath, size.width, size.height, clip.durationSec, index);
  }

  const alignedLines = voiced.map((line, index) => {
    const offsetMs = Math.round(draft.scenes[index]!.voiceStartSec * 1000);
    return { timing: line.timing, words: line.words.map((word) => ({ word: word.word, startMs: word.startMs + offsetMs, endMs: word.endMs + offsetMs })) };
  });
  const captionLines = alignedLines.flatMap((line, index) =>
    chunkCaptionLines(line.words, { ...captionLimitsForFormat(format), nextStartMs: alignedLines[index + 1]?.words[0]?.startMs }),
  );
  await writeFile(
    captionsPath,
    captionsToSrt(captionLines.filter((line) => line.words.length).map((line) => ({
      text: line.words.map((word) => word.word).join(" "),
      startMs: line.words[0]!.startMs,
      endMs: Math.max(line.words[line.words.length - 1]!.endMs, line.displayEndMs ?? 0),
    }))),
    "utf8",
  );
  let burnedAss: string | null = null;
  let captionStats: { lines: number; maxCps: number; linesOverCap: number; cpsCap: number } | null = null;
  let captionFallback: string | null = null;
  try {
    // Measured lines that read faster than the cap are reported, not dropped; approximate timing stays strict and falls back to SRT.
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
    `${JSON.stringify({ timing: measured ? "measured" : "approximate", burned: burnedAss ? "ass-karaoke" : "srt", captionStats, captionFallback, pacing, lines: alignedLines }, null, 2)}\n`,
    "utf8",
  );
  const edl = buildStoryEdl({
    templateId: draft.edl.templateId,
    width: size.width,
    height: size.height,
    platform: draft.edl.platform,
    scenes: storyScenes,
    captions: burnedAss ? { assPath: burnedAss, timing: measured ? "measured" : "approximate" } : { srtPath: captionsPath, timing: measured ? "measured" : "approximate" },
  }).edl;

  const encoded = await executeEdl({
    ffmpegPath,
    edl,
    outputPath,
    partialPath: path.join(directory, ".final.partial.mp4"),
    preset: "veryfast",
    crf: 23,
    fontFile: TITLE_FONT,
  });
  // The EDL that produced this render is the record of the edit: file next to the render and a database row.
  await writeFile(edlPath, `${JSON.stringify(edl, null, 2)}\n`, "utf8");
  const edlVersion = (await prisma.editDecisionList.count({ where: { projectId: project.id, revisionId } })) + 1;
  const edlRecord = await prisma.editDecisionList.create({
    data: {
      projectId: project.id,
      revisionId,
      version: edlVersion,
      templateId: edl.templateId,
      timeline: JSON.parse(JSON.stringify({ edl, applied: encoded.plan.applied, output: { path: outputPath, checksum: encoded.checksum } })),
      validatedAt: new Date(),
    },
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
    edlVersion,
    edit: encoded.plan.applied.join(" "),
  });

  // Thumbnail from the hook after the punch-in settles, not the first frame.
  await execFileAsync(ffmpegPath, ["-y", "-ss", "0.6", "-i", outputPath, "-frames:v", "1", thumbnailPath], { timeout: 15_000, windowsHide: true });
  const probe = await probePlayableVideo(outputPath, ffmpegPath);
  const checksum = encoded.checksum;
  const starts = draft.scenes.map((scene) => scene.clipStartSec);
  const manifest = buildRenderManifest({
    kind: "render-manifest",
    format,
    aspectRatio: size.aspectRatio,
    width: size.width,
    height: size.height,
    durationMs: Math.round(encoded.plan.durationSec * 1000),
    engine: "standard",
    provider: "local-ffmpeg",
    output: { path: outputPath, checksum, mimeType: "video/mp4" },
    thumbnail: { path: thumbnailPath, checksum: await sha256File(thumbnailPath), mimeType: "image/jpeg" },
    chapters: texts.map((text, index) => ({
      startMs: Math.round((starts[index] ?? 0) * 1000),
      title: text.slice(0, 40) || `Scene ${index + 1}`,
    })),
    edit: {
      edlId: edlRecord.id,
      edlVersion,
      edlPath,
      edlChecksum: await sha256File(edlPath),
      templateId: edl.templateId,
      applied: encoded.plan.applied,
    },
    provenance: {
      rights: "original",
      generatedAt: new Date().toISOString(),
      ffmpeg: "local-ffmpeg",
      syntheticMedia: sceneImages.some(Boolean),
      sources: [
        ...(await Promise.all(edl.video.filter((clip) => clip.kind === "video").map(async (clip) => ({
          role: "video" as const,
          path: clip.assetPath,
          checksum: await sha256File(clip.assetPath),
          rights: "original" as const,
        })))),
        ...(await Promise.all(voiced.map(async (line) => ({
          role: "voice" as const,
          path: line.voicePath,
          checksum: await sha256File(line.voicePath),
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

  return { render: saved, probe, manifest, voiceSource, captionTiming: measured ? "measured" : "approximate", edl: { id: edlRecord.id, version: edlVersion, applied: encoded.plan.applied } };
}
