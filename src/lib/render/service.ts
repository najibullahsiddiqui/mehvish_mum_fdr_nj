import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { HttpError } from "@/lib/api";
import { episodeMediaDirectory, safeMediaSegment } from "@/lib/media/storage";
import { resolveExistingMediaFile } from "@/lib/media/local-file";
import { prisma } from "@/lib/prisma";
import {
  ACTIVE_GENERATION_STATUSES,
  assertNoActiveGeneration,
  duplicateGenerationError,
  generationIdempotencyKey,
  isUniqueConstraintError,
  nextGenerationAttempt,
} from "@/lib/random-rooms/generation-safety";
import { assertRenderConfigured, getRenderConfig } from "@/lib/render/config";
import { buildRenderTimeline, captionsToSrt, ffconcatContent } from "@/lib/render/plan";

const execFileAsync = promisify(execFile);
const RENDERABLE_ASSET_STATUSES = ["READY", "APPROVED"];

export function renderArtifactPaths(directory: string, episodeCode: string, jobId: string) {
  const stem = `${safeMediaSegment(episodeCode)}-${safeMediaSegment(jobId)}`;
  return {
    concatPath: path.join(directory, `${stem}.ffconcat`),
    subtitlesPath: path.join(directory, `${stem}.srt`),
    partialPath: path.join(directory, `.${stem}.partial.mp4`),
    outputPath: path.join(directory, `${stem}.mp4`),
  };
}

function subtitleFilterPath(filePath: string) {
  return filePath.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

export async function getRenderStatus() {
  const config = getRenderConfig();
  let available = false;
  let version: string | null = null;
  try {
    const result = await execFileAsync(config.ffmpegPath, ["-version"], { timeout: 5000, windowsHide: true });
    version = result.stdout.split(/\r?\n/)[0] || null;
    available = true;
  } catch {
    available = false;
  }
  return { ...config, available, version };
}

async function ensureFile(filePath: string, label: string) {
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error("not a file");
  } catch {
    throw new HttpError(`${label} is not available locally: ${filePath}`, 422);
  }
}

export async function renderEpisode(episodeId: string, options: { regenerate?: boolean } = {}) {
  const config = getRenderConfig();
  assertRenderConfigured(config);

  const episode = await prisma.episode.findUnique({
    where: { id: episodeId },
    include: {
      series: true,
      scenes: {
        orderBy: { sceneNumber: "asc" },
        include: {
          shots: { orderBy: { shotNumber: "asc" }, include: { mediaAssets: { where: { assetType: "VIDEO_CLIP", status: { in: RENDERABLE_ASSET_STATUSES } }, orderBy: { createdAt: "desc" } } } },
          dialogueLines: { orderBy: { lineNumber: "asc" }, include: { mediaAssets: { where: { assetType: "VOICE_AUDIO", status: { in: RENDERABLE_ASSET_STATUSES } }, orderBy: { createdAt: "desc" } } } },
        },
      },
    },
  });
  if (!episode) throw new HttpError("Episode not found.", 404);
  if (!episode.scenes.length) throw new HttpError("Episode has no scenes to render.", 422);
  if (!options.regenerate) {
    const existing = await prisma.mediaAsset.findFirst({
      where: { episodeId: episode.id, assetType: "FINAL_VIDEO", status: { in: RENDERABLE_ASSET_STATUSES } },
      orderBy: { createdAt: "desc" },
    });
    if (existing) throw new HttpError("This episode already has a usable final render. Use regenerate explicitly to create another one.", 409);
  }
  await assertNoActiveGeneration({ jobType: "RENDER", episodeId: episode.id });

  const missingShots: string[] = [];
  const scenes = episode.scenes.map((scene) => ({
    id: scene.id,
    durationSec: scene.durationSec,
    shots: scene.shots.map((shot) => {
      const localVideoPath = shot.mediaAssets.find((asset) => !!asset.localPath)?.localPath || "";
      if (!localVideoPath) missingShots.push(`Scene ${scene.sceneNumber} / Shot ${shot.shotNumber}`);
      return { id: shot.id, sceneId: scene.id, durationSec: shot.durationSec, localVideoPath };
    }),
    dialogue: scene.dialogueLines.map((line) => ({
      id: line.id,
      sceneId: scene.id,
      shotId: line.shotId,
      captionText: line.captionText || line.text,
      startOffsetMs: line.startOffsetMs,
      durationEstimateMs: line.durationEstimateMs,
      localVoicePath: line.mediaAssets.find((asset) => !!asset.localPath)?.localPath || null,
    })),
  }));

  if (missingShots.length) throw new HttpError(`Generate and sync local video assets first: ${missingShots.join(", ")}.`, 422);

  const timeline = buildRenderTimeline(scenes);
  if (!timeline.videoPaths.length) throw new HttpError("Episode has no shot video clips to render.", 422);
  for (const videoPath of timeline.videoPaths) await ensureFile(videoPath, "Video clip");
  for (const voice of timeline.voices) await ensureFile(voice.localPath, "Voice asset");

  const renderDir = episodeMediaDirectory(episode.series.slug, episode.code, "renders");
  await mkdir(renderDir, { recursive: true });

  const renderInput = {
    clips: timeline.videoPaths.length,
    voices: timeline.voices.length,
    captions: timeline.captions.length,
    width: config.width,
    height: config.height,
    fps: config.fps,
  };
  const attempt = options.regenerate ? await nextGenerationAttempt({ jobType: "RENDER", episodeId: episode.id }) : 1;
  let job;
  try {
    job = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Episode" WHERE id = ${episode.id} FOR UPDATE`;
      const active = await tx.generationJob.findFirst({
        where: { episodeId: episode.id, jobType: "RENDER", status: { in: [...ACTIVE_GENERATION_STATUSES] } },
      });
      if (active) throw new HttpError("A render generation is already active for this target.", 409);
      return tx.generationJob.create({
        data: {
          seriesId: episode.seriesId,
          episodeId: episode.id,
          jobType: "RENDER",
          provider: "local-ffmpeg",
          model: "ffmpeg",
          status: "RUNNING",
          idempotencyKey: generationIdempotencyKey({ jobType: "RENDER", targetId: episode.id, payload: renderInput, attempt }),
          attempt,
          maxAttempts: 2,
          input: renderInput,
          startedAt: new Date(),
          leaseUntil: new Date(Date.now() + 25 * 60_000),
        },
      });
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) throw duplicateGenerationError("RENDER");
    throw error;
  }

  const { concatPath, subtitlesPath, partialPath, outputPath } = renderArtifactPaths(renderDir, episode.code, job.id);
  await writeFile(concatPath, ffconcatContent(timeline.videoPaths), "utf8");
  if (timeline.captions.length) await writeFile(subtitlesPath, captionsToSrt(timeline.captions), "utf8");

  const args = ["-y", "-f", "concat", "-safe", "0", "-i", concatPath];
  for (const voice of timeline.voices) args.push("-i", voice.localPath);

  const baseVideoFilters = `scale=${config.width}:${config.height}:force_original_aspect_ratio=increase,crop=${config.width}:${config.height},fps=${config.fps}`;
  const videoFilters = timeline.captions.length
    ? `${baseVideoFilters},subtitles='${subtitleFilterPath(subtitlesPath)}':force_style='Alignment=2,FontSize=18,Outline=2,Shadow=1,MarginV=110'`
    : baseVideoFilters;

  if (timeline.voices.length) {
    const audioParts = timeline.voices.map((voice, index) => `[${index + 1}:a]adelay=${Math.round(voice.startMs)}|${Math.round(voice.startMs)}[a${index}]`);
    const mixInputs = timeline.voices.map((_, index) => `[a${index}]`).join("");
    args.push("-filter_complex", `${audioParts.join(";")};[0:v]${videoFilters}[vout];${mixInputs}amix=inputs=${timeline.voices.length}:normalize=0:dropout_transition=0[aout]`, "-map", "[vout]", "-map", "[aout]");
  } else {
    args.push("-filter_complex", `[0:v]${videoFilters}[vout]`, "-map", "[vout]", "-an");
  }
  args.push("-c:v", "libx264", "-preset", config.preset, "-crf", String(config.videoCrf), "-pix_fmt", "yuv420p");
  if (timeline.voices.length) args.push("-c:a", "aac", "-b:a", "192k");
  args.push("-movflags", "+faststart", partialPath);

  try {
    await execFileAsync(config.ffmpegPath, args, { timeout: 20 * 60_000, maxBuffer: 10 * 1024 * 1024, windowsHide: true });
    await rename(partialPath, outputPath);
    const bytes = await readFile(outputPath);
    const checksum = createHash("sha256").update(bytes).digest("hex");
    const asset = await prisma.mediaAsset.create({
      data: {
        seriesId: episode.seriesId,
        episodeId: episode.id,
        assetType: "FINAL_VIDEO",
        status: "READY",
        provider: "local-ffmpeg",
        model: "ffmpeg",
        localPath: outputPath,
        mimeType: "video/mp4",
        durationSec: timeline.durationMs / 1000,
        width: config.width,
        height: config.height,
        checksum,
        metadata: { captions: timeline.captions.length, voices: timeline.voices.length, clips: timeline.videoPaths.length },
      },
    });
    await prisma.generationJob.update({ where: { id: job.id }, data: { status: "COMPLETED", completedAt: new Date(), leaseUntil: null, nextPollAt: null, output: { assetId: asset.id, localPath: outputPath } } });
    return { jobId: job.id, asset, outputPath };
  } catch (error) {
    await rm(partialPath, { force: true });
    const message = error instanceof Error ? error.message.slice(0, 1000) : "FFmpeg render failed.";
    await prisma.generationJob.update({ where: { id: job.id }, data: { status: "FAILED", errorCode: "RENDER_FAILED", errorMessage: message, completedAt: new Date(), leaseUntil: null, nextPollAt: null } });
    throw new HttpError(`Final render failed: ${message}`, 500);
  }
}

export async function resolveLocalMediaAsset(assetId: string) {
  const asset = await prisma.mediaAsset.findUnique({ where: { id: assetId } });
  if (!asset?.localPath || !RENDERABLE_ASSET_STATUSES.includes(asset.status)) throw new HttpError("Media asset is not available locally.", 404);
  const resolved = await resolveExistingMediaFile(asset.localPath);
  return { asset, path: resolved };
}
