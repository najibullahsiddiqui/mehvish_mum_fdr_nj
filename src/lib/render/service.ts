import { execFile } from "node:child_process";
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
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
import { resolveFfmpegBinary } from "@/lib/render/ffmpeg-bin";
import { encodeTimeline, sha256File } from "@/lib/render/encode";
import { dimensionsForAspect } from "@/lib/render/format";
import { buildRenderManifest } from "@/lib/render/manifest";
import { buildRenderTimeline } from "@/lib/render/plan";
import { assertStorageWritable } from "@/lib/storage/guard";
import { remapStoredMediaPath } from "@/lib/storage/remap";

const execFileAsync = promisify(execFile);
const RENDERABLE_ASSET_STATUSES = ["READY", "APPROVED"];

export function renderArtifactPaths(directory: string, episodeCode: string, jobId: string) {
  const stem = `${safeMediaSegment(episodeCode)}-${safeMediaSegment(jobId)}`;
  return {
    concatPath: path.join(directory, `${stem}.ffconcat`),
    subtitlesPath: path.join(directory, `${stem}.srt`),
    partialPath: path.join(directory, `.${stem}.partial.mp4`),
    outputPath: path.join(directory, `${stem}.mp4`),
    manifestPath: path.join(directory, `${stem}.manifest.json`),
    thumbnailPath: path.join(directory, `${stem}.jpg`),
  };
}

export async function getRenderStatus() {
  const config = getRenderConfig();
  let available = false;
  let version: string | null = null;
  try {
    const ffmpegPath = (await resolveFfmpegBinary("ffmpeg")) || config.ffmpegPath;
    const result = await execFileAsync(ffmpegPath, ["-version"], { timeout: 5000, windowsHide: true });
    version = result.stdout.split(/\r?\n/)[0] || null;
    available = true;
  } catch {
    available = false;
  }
  return { ...config, available, version };
}

async function ensureFile(filePath: string, label: string) {
  try {
    const info = await stat(remapStoredMediaPath(filePath));
    if (!info.isFile()) throw new Error("not a file");
  } catch {
    throw new HttpError(`${label} is not available locally: ${filePath}`, 422);
  }
}

export async function renderEpisode(episodeId: string, options: { regenerate?: boolean } = {}) {
  await assertStorageWritable();
  const config = getRenderConfig();
  assertRenderConfigured(config);
  const ffmpegPath = (await resolveFfmpegBinary("ffmpeg")) || config.ffmpegPath;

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
      const localVideoPath = remapStoredMediaPath(shot.mediaAssets.find((asset) => !!asset.localPath)?.localPath || "");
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
      localVoicePath: line.mediaAssets.find((asset) => !!asset.localPath)?.localPath
        ? remapStoredMediaPath(line.mediaAssets.find((asset) => !!asset.localPath)!.localPath!)
        : null,
    })),
  }));

  if (missingShots.length) throw new HttpError(`Generate and sync local video assets first: ${missingShots.join(", ")}.`, 422);

  const timeline = buildRenderTimeline(scenes);
  if (!timeline.videoPaths.length) throw new HttpError("Episode has no shot video clips to render.", 422);
  for (const videoPath of timeline.videoPaths) await ensureFile(videoPath, "Video clip");
  for (const voice of timeline.voices) await ensureFile(voice.localPath, "Voice asset");

  const renderDir = episodeMediaDirectory(episode.series.slug, episode.code, "renders");
  await mkdir(renderDir, { recursive: true });

  const dimensions = dimensionsForAspect(episode.targetAspectRatio, { width: config.width, height: config.height });
  const renderInput = {
    clips: timeline.videoPaths.length,
    voices: timeline.voices.length,
    captions: timeline.captions.length,
    width: dimensions.width,
    height: dimensions.height,
    fps: config.fps,
    aspectRatio: dimensions.aspectRatio,
    format: dimensions.format,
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

  const { concatPath, subtitlesPath, partialPath, outputPath, manifestPath, thumbnailPath } = renderArtifactPaths(renderDir, episode.code, job.id);

  try {
    const encoded = await encodeTimeline({
      ffmpegPath,
      videoPaths: timeline.videoPaths,
      voices: timeline.voices,
      captions: timeline.captions,
      concatPath,
      subtitlesPath,
      partialPath,
      outputPath,
      width: dimensions.width,
      height: dimensions.height,
      fps: config.fps,
      preset: config.preset,
      videoCrf: config.videoCrf,
    });
    const loudPath = `${outputPath}.loud.mp4`;
    await execFileAsync(
      ffmpegPath,
      ["-y", "-i", outputPath, "-af", "loudnorm=I=-14:TP=-2:LRA=11,volume=-1.3dB", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", loudPath],
      { timeout: 10 * 60_000, windowsHide: true },
    );
    await rm(outputPath, { force: true });
    await rename(loudPath, outputPath);
    encoded.checksum = await sha256File(outputPath);
    await execFileAsync(ffmpegPath, ["-y", "-i", outputPath, "-frames:v", "1", thumbnailPath], {
      timeout: 30_000,
      windowsHide: true,
    });
    const ffmpegVersion = (await execFileAsync(ffmpegPath, ["-version"], { timeout: 5000, windowsHide: true })).stdout.split(/\r?\n/)[0] || "ffmpeg";
    const sourceEntries = await Promise.all(
      [
        ...timeline.videoPaths.map((sourcePath) => ({ role: "video" as const, path: sourcePath })),
        ...timeline.voices.map((voice) => ({ role: "voice" as const, path: voice.localPath })),
        { role: "thumbnail" as const, path: thumbnailPath },
      ].map(async (source) => ({
        ...source,
        checksum: await sha256File(source.path),
        rights: "original" as const,
      })),
    );
    let chapterOffsetMs = 0;
    const chapters = episode.scenes.map((scene) => {
      const chapter = { startMs: chapterOffsetMs, title: scene.title || `Scene ${scene.sceneNumber}` };
      const shotMs = scene.shots.reduce((total, shot) => total + Math.max(1, shot.durationSec) * 1000, 0);
      chapterOffsetMs += Math.max(Math.max(1, scene.durationSec) * 1000, shotMs);
      return chapter;
    });
    const manifest = buildRenderManifest({
      kind: "render-manifest",
      format: dimensions.format,
      aspectRatio: dimensions.aspectRatio,
      width: dimensions.width,
      height: dimensions.height,
      durationMs: timeline.durationMs,
      engine: "cinematic",
      provider: "local-ffmpeg",
      output: { path: outputPath, checksum: encoded.checksum, mimeType: "video/mp4" },
      thumbnail: { path: thumbnailPath, checksum: await sha256File(thumbnailPath), mimeType: "image/jpeg" },
      chapters,
      provenance: {
        rights: "original",
        generatedAt: new Date().toISOString(),
        ffmpeg: ffmpegVersion,
        sources: sourceEntries,
      },
    });
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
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
        width: dimensions.width,
        height: dimensions.height,
        checksum: encoded.checksum,
        metadata: {
          captions: timeline.captions.length,
          voices: timeline.voices.length,
          clips: timeline.videoPaths.length,
          manifestPath,
          thumbnailPath,
          provenance: manifest.provenance,
        },
      },
    });
    await prisma.generationJob.update({ where: { id: job.id }, data: { status: "COMPLETED", completedAt: new Date(), leaseUntil: null, nextPollAt: null, output: { assetId: asset.id, localPath: outputPath, manifestPath } } });
    return { jobId: job.id, asset, outputPath, manifestPath, manifest };
  } catch (error) {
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
