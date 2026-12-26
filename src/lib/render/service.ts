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
import { sha256File } from "@/lib/render/encode";
import { buildEpisodeEdl } from "@/lib/edit/episode";
import { executeEdl } from "@/lib/edit/live";
import { dimensionsForAspect } from "@/lib/render/format";
import { buildRenderManifest } from "@/lib/render/manifest";
import { captionsToSrt } from "@/lib/render/plan";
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

  const renderDir = episodeMediaDirectory(episode.series.slug, episode.code, "renders");
  const dimensions = dimensionsForAspect(episode.targetAspectRatio, { width: config.width, height: config.height });
  // The edit is decided before the job starts, so a bad plan never leaves a running job behind.
  const draft = buildEpisodeEdl({ templateId: "random-rooms-episode-v1", width: dimensions.width, height: dimensions.height, fps: config.fps, scenes, srtPath: path.join(renderDir, "pending.srt") });
  if (!draft.edl.video.length) throw new HttpError("Episode has no shot video clips to render.", 422);
  for (const clip of draft.edl.video) await ensureFile(clip.assetPath, "Video clip");
  for (const voice of draft.edl.voices) await ensureFile(voice.path, "Voice asset");
  await mkdir(renderDir, { recursive: true });

  const unapprovedClips = episode.scenes.flatMap((scene) => scene.shots).filter((shot) => shot.mediaAssets[0]?.status !== "APPROVED").length;
  const renderInput = {
    clips: draft.edl.video.length,
    voices: draft.edl.voices.length,
    captions: draft.captions.length,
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

  const { subtitlesPath, partialPath, outputPath, manifestPath, thumbnailPath } = renderArtifactPaths(renderDir, episode.code, job.id);
  const edlPath = outputPath.replace(/\.mp4$/, ".edl.json");

  try {
    const { edl, captions } = buildEpisodeEdl({ templateId: "random-rooms-episode-v1", width: dimensions.width, height: dimensions.height, fps: config.fps, scenes, srtPath: subtitlesPath });
    if (captions.length) await writeFile(subtitlesPath, captionsToSrt(captions), "utf8");
    const encoded = await executeEdl({
      ffmpegPath,
      edl,
      outputPath,
      partialPath,
      preset: config.preset,
      crf: config.videoCrf,
      fontFile: process.platform === "win32" ? "C\\\\:/Windows/Fonts/arialbd.ttf" : "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    });
    await writeFile(edlPath, `${JSON.stringify(edl, null, 2)}\n`, "utf8");
    await execFileAsync(ffmpegPath, ["-y", "-i", outputPath, "-frames:v", "1", thumbnailPath], {
      timeout: 30_000,
      windowsHide: true,
    });
    const ffmpegVersion = (await execFileAsync(ffmpegPath, ["-version"], { timeout: 5000, windowsHide: true })).stdout.split(/\r?\n/)[0] || "ffmpeg";
    const sourceEntries = await Promise.all(
      [
        ...edl.video.map((clip) => ({ role: "video" as const, path: clip.assetPath })),
        ...edl.voices.map((voice) => ({ role: "voice" as const, path: voice.path })),
        { role: "thumbnail" as const, path: thumbnailPath },
      ].map(async (source) => ({
        ...source,
        checksum: await sha256File(source.path),
        rights: "original" as const,
      })),
    );
    const starts = encoded.plan.clipStartsSec;
    const chapters = episode.scenes.map((scene) => {
      const firstClip = edl.video.findIndex((clip) => clip.id === scene.shots[0]?.id);
      return { startMs: Math.round((starts[Math.max(0, firstClip)] ?? 0) * 1000), title: scene.title || `Scene ${scene.sceneNumber}` };
    });
    const manifest = buildRenderManifest({
      kind: "render-manifest",
      format: dimensions.format,
      aspectRatio: dimensions.aspectRatio,
      width: dimensions.width,
      height: dimensions.height,
      durationMs: Math.round(encoded.plan.durationSec * 1000),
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
        durationSec: encoded.plan.durationSec,
        width: dimensions.width,
        height: dimensions.height,
        checksum: encoded.checksum,
        metadata: {
          captions: captions.length,
          captionTiming: "approximate",
          voices: edl.voices.length,
          clips: edl.video.length,
          edlPath,
          edit: encoded.plan.applied,
          // Clips not yet approved by the owner make this a review draft. Release still requires an approved final.
          reviewDraft: unapprovedClips > 0,
          unapprovedClips,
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
