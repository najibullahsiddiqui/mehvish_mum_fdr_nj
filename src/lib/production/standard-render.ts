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
import { probePlayableVideo } from "@/lib/render/probe";

const execFileAsync = promisify(execFile);

function dimensions(format: "short" | "long") {
  return format === "long"
    ? { width: 1280, height: 720, aspectRatio: "16:9" as const }
    : { width: 720, height: 1280, aspectRatio: "9:16" as const };
}

function sceneTexts(project: { topic: string; scripts: Array<{ hook: string; intro: string; body: string; cta: string; outro: string }> }) {
  const script = project.scripts[0];
  if (!script) {
    return [project.topic, "Explain the practical point.", "Close with one next action."];
  }
  const bodyParts = script.body
    .split(/\n{2,}/)
    .map((part) => part.replace(/^#+\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 6);
  return [script.hook, script.intro, ...bodyParts, script.cta || script.outro].filter(Boolean);
}

function escapeDrawtext(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'").slice(0, 80);
}

async function makeSlide(ffmpegPath: string, outputPath: string, width: number, height: number, text: string, durationSec: number, color: string) {
  const font = process.platform === "win32" ? "C\\\\:/Windows/Fonts/arial.ttf" : "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf";
  await execFileAsync(
    ffmpegPath,
    [
      "-y",
      "-f", "lavfi",
      "-i", `color=c=${color}:s=${width}x${height}:d=${durationSec}:r=30`,
      "-vf", `drawtext=fontfile=${font}:text='${escapeDrawtext(text)}':fontcolor=white:fontsize=36:x=(w-text_w)/2:y=(h-text_h)/2`,
      "-c:v", "libx264",
      "-pix_fmt", "yuv420p",
      "-an",
      outputPath,
    ],
    { timeout: 60_000, windowsHide: true },
  );
}

async function makeTone(ffmpegPath: string, outputPath: string, durationSec: number, frequency: number) {
  await execFileAsync(
    ffmpegPath,
    ["-y", "-f", "lavfi", "-i", `sine=frequency=${frequency}:duration=${durationSec}`, "-c:a", "pcm_s16le", outputPath],
    { timeout: 30_000, windowsHide: true },
  );
}

export async function renderStandardProject(input: {
  projectId: string;
  channelId: string;
  format: "short" | "long";
  durationSec?: number;
}) {
  const project = await prisma.videoProject.findUnique({
    where: { id: input.projectId },
    include: { scripts: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  if (!project || project.channelId !== input.channelId) throw new HttpError("Not found.", 404);

  const ffmpegPath = await resolveFfmpegBinary("ffmpeg");
  if (!ffmpegPath) throw new HttpError("Local FFmpeg was not found.", 422);

  const format = input.format;
  const size = dimensions(format);
  const durationSec = Math.max(input.durationSec ?? (format === "long" ? 120 : 30), format === "long" ? 8 : 4);
  const texts = sceneTexts(project);
  const sceneDuration = Math.max(2, Math.floor(durationSec / texts.length));
  const revisionId = project.scripts[0]?.id ?? `topic-${project.id}`;
  const directory = resolveMediaPath(["projects", project.id, "renders", revisionId, format]);
  await mkdir(directory, { recursive: true });

  const scenes = [];
  for (const [index, text] of texts.entries()) {
    const clip = path.join(directory, `scene-${index + 1}.mp4`);
    const voice = path.join(directory, `voice-${index + 1}.wav`);
    await makeSlide(ffmpegPath, clip, size.width, size.height, text, sceneDuration, index % 2 === 0 ? "0x1e3a8a" : "0x7c2d12");
    await makeTone(ffmpegPath, voice, sceneDuration, 220 + index * 30);
    scenes.push({
      id: `scene-${index + 1}`,
      durationSec: sceneDuration,
      shots: [{ id: `shot-${index + 1}`, sceneId: `scene-${index + 1}`, durationSec: sceneDuration, localVideoPath: clip }],
      dialogue: [{
        id: `line-${index + 1}`,
        sceneId: `scene-${index + 1}`,
        shotId: `shot-${index + 1}`,
        captionText: text.slice(0, 120),
        startOffsetMs: 0,
        durationEstimateMs: sceneDuration * 1000,
        localVoicePath: voice,
      }],
    });
  }

  const timeline = buildRenderTimeline(scenes);
  const outputPath = path.join(directory, "final.mp4");
  const thumbnailPath = path.join(directory, "thumbnail.jpg");
  const captionsPath = path.join(directory, "captions.srt");
  const manifestPath = path.join(directory, "manifest.json");
  const encoded = await encodeTimeline({
    ffmpegPath,
    videoPaths: timeline.videoPaths,
    voices: timeline.voices,
    captions: timeline.captions,
    concatPath: path.join(directory, "timeline.ffconcat"),
    subtitlesPath: captionsPath,
    partialPath: path.join(directory, ".final.partial.mp4"),
    outputPath,
    width: size.width,
    height: size.height,
    fps: 30,
    preset: "ultrafast",
    videoCrf: 28,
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
    durationMs: timeline.durationMs,
    engine: "standard",
    provider: "local-ffmpeg",
    output: { path: outputPath, checksum, mimeType: "video/mp4" },
    thumbnail: { path: thumbnailPath, checksum: await sha256File(thumbnailPath), mimeType: "image/jpeg" },
    chapters: scenes.map((scene, index) => ({ startMs: index * sceneDuration * 1000, title: texts[index]?.slice(0, 40) || `Scene ${index + 1}` })),
    provenance: {
      rights: "original",
      generatedAt: new Date().toISOString(),
      ffmpeg: "local-ffmpeg",
      sources: await Promise.all(timeline.videoPaths.map(async (sourcePath) => ({
        role: "video" as const,
        path: sourcePath,
        checksum: await sha256File(sourcePath),
        rights: "original" as const,
      }))),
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
      voiceSource: "local-tone",
    },
  });

  return { render: saved, probe, manifest, voiceSource: "local-tone" as const };
}
