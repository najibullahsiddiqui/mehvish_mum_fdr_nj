import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { HttpError } from "@/lib/api";
import { renderMotionCardPng } from "@/lib/assets/motion-render";
import { alignWordsToAudio } from "@/lib/captions/align";
import { assertNoOverlaps, buildAssKaraoke, splitWordsForCps, type WordTiming } from "@/lib/captions/ass";
import { encodeEditDecisionList } from "@/lib/edit/encode-edl";
import { validateEdl, type EditDecisionList } from "@/lib/edit/edl";
import { resolveMediaPath } from "@/lib/media/storage";
import { prisma } from "@/lib/prisma";
import { sha256File } from "@/lib/render/encode";
import { resolveFfmpegBinary } from "@/lib/render/ffmpeg-bin";
import { buildRenderManifest } from "@/lib/render/manifest";
import { probeAudioDuration, probePlayableVideo } from "@/lib/render/probe";
import { synthesizeLocalSpeech } from "@/lib/tts/synthesize";
import { alignWordsToAudio } from "@/lib/captions/align";
import { buildAssKaraoke } from "@/lib/captions/ass";
import { assertResourcesForHeavyJob, recordBenchmark } from "@/lib/runtime/resource-manager";

const execFileAsync = promisify(execFile);

function dimensions(format: "short" | "long") {
  return format === "long"
    ? { width: 1280, height: 720, aspectRatio: "16:9" as const, platform: "long" as const }
    : { width: 1080, height: 1920, aspectRatio: "9:16" as const, platform: "shorts" as const };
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

function spokenNarration(text: string) {
  return text.replace(/^#+\s*/, "").replace(/\s+/g, " ").trim();
}

function cardKind(index: number) {
  const kinds = ["number_reveal", "comparison_bars", "quote", "map_pin"] as const;
  return kinds[index % kinds.length]!;
}

async function concatWavs(ffmpegPath: string, inputs: string[], outputPath: string, listPath: string) {
  const body = inputs.map((file) => `file '${file.replace(/\\/g, "/")}'`).join("\n");
  await writeFile(listPath, `${body}\n`, "utf8");
  await execFileAsync(ffmpegPath, ["-y", "-f", "concat", "-safe", "0", "-i", listPath, "-c", "copy", outputPath], {
    timeout: 60_000,
    windowsHide: true,
  });
}

async function makeRoomTone(ffmpegPath: string, outputPath: string, durationSec: number) {
  await execFileAsync(
    ffmpegPath,
    ["-y", "-f", "lavfi", "-i", `anoisesrc=color=pink:amplitude=0.04:sample_rate=48000:duration=${durationSec}`, "-c:a", "pcm_s16le", outputPath],
    { timeout: 30_000, windowsHide: true },
  );
}

async function mixVoiceAndTone(ffmpegPath: string, voicePath: string, tonePath: string, outputPath: string) {
  await execFileAsync(
    ffmpegPath,
    [
      "-y",
      "-i",
      voicePath,
      "-i",
      tonePath,
      "-filter_complex",
      "[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono[vce];[1:a]aresample=48000,volume=0.9[tone];[vce][tone]amix=inputs=2:duration=first:dropout_transition=0[aout]",
      "-map",
      "[aout]",
      outputPath,
    ],
    { timeout: 60_000, windowsHide: true },
  );
}

async function makeMusicBed(ffmpegPath: string, outputPath: string, durationSec: number) {
  await execFileAsync(
    ffmpegPath,
    [
      "-y",
      "-f",
      "lavfi",
      "-i",
      `sine=frequency=196:sample_rate=48000:duration=${durationSec}`,
      "-f",
      "lavfi",
      "-i",
      `sine=frequency=247:sample_rate=48000:duration=${durationSec}`,
      "-filter_complex",
      "[0:a][1:a]amix=inputs=2:duration=longest,volume=0.08[aout]",
      "-map",
      "[aout]",
      outputPath,
    ],
    { timeout: 30_000, windowsHide: true },
  );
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
    include: { scripts: { orderBy: { createdAt: "desc" }, take: 1 }, channel: { select: { defaultQualityProfile: true } } },
  });
  if (!project || project.channelId !== input.channelId) throw new HttpError("Not found.", 404);
  await assertStorageWritable();
  await acquireResource({ kind: "voice", modelId: "windows-speech", estimatedRamGb: 0.2 });
  await acquireResource({ kind: "ffmpeg", modelId: "ffmpeg" });
  try {
    return await renderStandardProjectUnlocked(input, project);
  } finally {
    await releaseResource("ffmpeg");
    await releaseResource("voice");
  }
}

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

  const clips: EditDecisionList["video"] = [];
  const voiceParts: string[] = [];
  const captionLines: Array<{ words: WordTiming[] }> = [];
  let voiceSource = "windows-speech";
  const alignedLines: Array<{ words: Array<{ word: string; startMs: number; endMs: number }>; timing: "measured" | "approximate" }> = [];
  let timelineCursorMs = 0;
  for (const [index, text] of texts.entries()) {
    const png = path.join(directory, `card-${index + 1}.png`);
    const svg = path.join(directory, `card-${index + 1}.svg`);
    const voice = path.join(directory, `voice-${index + 1}.wav`);
    const narration = spokenNarration(text);
    await renderMotionCardPng({
      ffmpegPath,
      kind: cardKind(index),
      payload: { title: narration.slice(0, 48) || project.topic, value: format === "long" ? `Ch ${index + 1}` : `${index + 1}` },
      outputPng: png,
      outputSvg: svg,
      width: size.width,
      height: size.height,
    });
    const speech = await synthesizeLocalSpeech({
      text: narration,
      voice: input.voice,
      speed: input.speed,
      language: project.language,
      outputPath: voice,
    });
    voiceSource = speech.provider;
    const spokenSec = await probeAudioDuration(voice, ffmpegPath);
    if (!(spokenSec > 0.2)) throw new HttpError("Spoken narration did not produce a usable audio duration.", 422);
    const sceneDuration = Math.max(2, Math.ceil(spokenSec + 0.35));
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
    await makeSlide(ffmpegPath, clip, size.width, size.height, slideTitle(text), sceneDuration, index % 2 === 0 ? "0x1e3a8a" : "0x7c2d12");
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
    timelineCursorMs += sceneDuration * 1000;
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
  try {
    const ass = buildAssKaraoke({
      lines: alignedLines.map((line) => ({ words: line.words })),
      platform: format === "long" ? "long" : "shorts",
      timingKind: measured ? "measured" : "approximate",
    });
    await writeFile(assPath, ass, "utf8");
    burnedAss = assPath;
  } catch {
    burnedAss = null;
  }
  await writeFile(
    timingPath,
    `${JSON.stringify({ timing: measured ? "measured" : "approximate", lines: alignedLines }, null, 2)}\n`,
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
    platform: size.platform,
    video: clips,
    voice: { path: voicedPath },
    music: { path: musicPath, gainDb: -20, duckUnderVoiceDb: 8 },
    captions: {
      assPath: captionsPath,
      timing: timingKind,
      safeZone: { marginBottomPercent: 20, marginRightPercent: 12 },
    },
    transitions: clips.slice(1).map((_, index) => ({ atClipIndex: index + 1, kind: "cut", durationSec: 0 })),
    plannedHolds: [],
    loudness: { targetLUFS: -14, truePeakDb: -1 },
  });

  await prisma.editDecisionList.upsert({
    where: { projectId_revisionId_version: { projectId: project.id, revisionId, version: 1 } },
    create: {
      projectId: project.id,
      revisionId,
      version: 1,
      templateId,
      timeline: edl,
      validatedAt: new Date(),
    },
    update: { templateId, timeline: edl, validatedAt: new Date() },
  });

  const outputPath = path.join(directory, "final.mp4");
  const thumbnailPath = path.join(directory, "thumbnail.jpg");
  const manifestPath = path.join(directory, "manifest.json");
  const encoded = await encodeEditDecisionList({
    ffmpegPath,
    edl,
    workDir: directory,
    concatPath: path.join(directory, "timeline.ffconcat"),
    partialPath: path.join(directory, ".final.partial.mp4"),
    outputPath,
  });
  await recordBenchmark("standard-render", {
    projectId: project.id,
    format,
    voiceSource,
    captionTiming: measured ? "measured" : "approximate",
    durationMs: Date.now() - renderStarted,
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
    durationMs: Math.round(totalSec * 1000),
    engine: "standard",
    provider: "local-ffmpeg",
    output: { path: outputPath, checksum, mimeType: "video/mp4" },
    thumbnail: { path: thumbnailPath, checksum: await sha256File(thumbnailPath), mimeType: "image/jpeg" },
    chapters: texts.map((text, index) => ({
      startMs: Math.round(clips.slice(0, index).reduce((total, item) => total + item.durationSec, 0) * 1000),
      title: text.slice(0, 40) || `Scene ${index + 1}`,
    })),
    provenance: {
      rights: "original",
      generatedAt: new Date().toISOString(),
      ffmpeg: "local-ffmpeg",
      sources: await Promise.all(
        clips.map(async (clip) => ({
          role: "video" as const,
          path: clip.assetPath,
          checksum: await sha256File(clip.assetPath),
          rights: "original" as const,
        })),
      ),
    },
  });
  await writeFile(
    manifestPath,
    `${JSON.stringify({
      ...manifest,
      production: {
        llmProvider: resolveLLMProviderId(process.env),
        llmModel: process.env.OLLAMA_MODEL || process.env.CLAUDE_MODEL || "creatorpilot-mock",
        qualityProfile: resolveChannelQualityProfile(project.channel?.defaultQualityProfile).id,
        voiceSource,
        captionTiming: timingKind,
        mockLabeled: resolveLLMProviderId(process.env) === "mock",
      },
      edit: { templateId, captionTiming: timingKind, compiler: "edl-v1", notes: encoded.notes },
    }, null, 2)}\n`,
    "utf8",
  );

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

  return { render: saved, probe, manifest, voiceSource, captionTiming: timingKind };
}
