import { createHash } from "node:crypto";
import { mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { HttpError } from "@/lib/api";
import { composeQwenKeyframePrompt, primaryKeyframeCharacter, usesQwenKeyframe, validateQwenKeyframeReferences } from "@/lib/random-rooms/keyframe-planning";
import { getComfyUiConfig } from "@/lib/comfyui/config";
import { ComfyUiProvider, getComfyUiStatusSnapshot } from "@/lib/comfyui/provider";
import { downloadRemoteMedia } from "@/lib/media/download";
import { writeMediaFileAtomically } from "@/lib/media/atomic-write";
import { getMediaGenerationProvider } from "@/lib/media-generation/config";
import { episodeMediaDirectory, safeMediaSegment } from "@/lib/media/storage";
import { prisma } from "@/lib/prisma";
import { isProviderError, normalizeProviderError } from "@/lib/providers/errors";
import {
  ACTIVE_GENERATION_STATUSES,
  assertNoActiveGeneration,
  duplicateGenerationError,
  generationIdempotencyKey,
  isUniqueConstraintError,
  nextGenerationAttempt,
} from "@/lib/random-rooms/generation-safety";
import { RunPodClient } from "@/lib/runpod/client";
import { assertRunPodConfigured, getRunPodConfig } from "@/lib/runpod/config";
import type { RunPodStatusResponse, RunPodStatusSnapshot } from "@/lib/runpod/types";
import { synthesizeLocalSpeech } from "@/lib/tts/synthesize";
import { characterLayout, cleanPromptText, compositeLocal, generateLocalImage, imageSizeForAspect, img2imgLocal, localImageHealth, stableSeed } from "@/lib/image/local-image";
import { referenceForCharacter, type CharacterReference } from "@/lib/random-rooms/local-references";
import { renderKenBurnsClip } from "@/lib/render/ken-burns";
import { resolveFfmpegBinary } from "@/lib/render/ffmpeg-bin";
import { assertResourcesForHeavyJob } from "@/lib/runtime/resource-manager";

// Only typed, definitive rejections can release the active-job constraint.
function submissionCouldHaveSucceeded(error: unknown) {
  if (!isProviderError(error)) return true;
  if (["PROVIDER_CONFIGURATION_ERROR", "PROVIDER_COST_GUARD"].includes(error.code)) return false;
  return ![400, 401, 403, 422, 429].includes(Number(error.diagnostics?.status));
}

function internalStatus(status: string) {
  switch (status) {
    case "IN_QUEUE":
      return "QUEUED";
    case "IN_PROGRESS":
      return "RUNNING";
    case "COMPLETED":
      return "COMPLETED";
    case "FAILED":
    case "TIMED_OUT":
    case "CANCELLED":
      return status;
    default:
      // Preserve the active-job constraint until a recognized terminal state.
      return "RUNNING";
  }
}

function firstUrl(value: unknown): string | null {
  if (typeof value === "string" && /^https?:\/\//i.test(value)) return value;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = firstUrl(item);
      if (found) return found;
    }
    return null;
  }
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    for (const key of ["videoUrl", "video_url", "imageUrl", "image_url", "outputUrl", "output_url", "url", "fileUrl", "file_url"]) {
      const found = firstUrl(object[key]);
      if (found) return found;
    }
    for (const nested of Object.values(object)) {
      const found = firstUrl(nested);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Default casting for a character whose profile names no voice, chosen from its voice style so two
 * characters do not share one voice. A voiceId in the profile always wins.
 */
const DEFAULT_CASTING: Array<{ match: RegExp; voice: string }> = [
  { match: /theatrical|energetic|fast|loud|excited/i, voice: "am_puck" },
  { match: /calm|precise|dry|deadpan|measured/i, voice: "bf_emma" },
  { match: /warm|gentle|kind/i, voice: "af_heart" },
  { match: /deep|serious|grave/i, voice: "am_onyx" },
];

export function castDefaultVoice(profile: unknown) {
  const style = profile && typeof profile === "object" && !Array.isArray(profile) ? (profile as Record<string, unknown>).voiceStyle : null;
  if (typeof style !== "string") return null;
  return DEFAULT_CASTING.find((entry) => entry.match.test(style))?.voice ?? null;
}

export function voiceIdFromProfile(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const voiceId = (value as Record<string, unknown>).voiceId;
  return typeof voiceId === "string" && voiceId.trim() ? voiceId.trim() : castDefaultVoice(value);
}

export async function getRunPodStatusSnapshot(checkHealth = true): Promise<RunPodStatusSnapshot> {
  const config = getRunPodConfig();
  const videoConfigured = !!config.apiKey && !!config.videoEndpointId;
  const imageConfigured = !!config.apiKey && !!config.imageEndpointId;
  const configured = videoConfigured || imageConfigured;

  const base: RunPodStatusSnapshot = {
    enabled: config.enabled,
    configured,
    videoConfigured,
    imageConfigured,
    available: null,
    baseUrl: config.baseUrl,
    videoEndpointId: config.videoEndpointId,
    imageEndpointId: config.imageEndpointId,
    videoModel: config.videoModel,
    imageModel: config.imageModel,
    requestTimeoutMs: config.requestTimeoutMs,
    message: !config.enabled
      ? "RunPod is configured in safe-off mode. Set RUNPOD_ENABLED=true only when GPU execution is intended."
      : configured
        ? undefined
        : "Add RUNPOD_API_KEY and at least one endpoint ID.",
    health: null,
  };

  if (!checkHealth || !config.enabled || !videoConfigured || !config.videoEndpointId) return base;

  try {
    const client = new RunPodClient(config);
    const health = await client.health(config.videoEndpointId);
    return { ...base, available: true, health, message: undefined };
  } catch (error) {
    const normalized = normalizeProviderError(error);
    return { ...base, available: false, message: normalized.message, health: null };
  }
}

export async function listProductionState(seriesId: string) {
  const series = await prisma.randomRoomsSeries.findUnique({ where: { id: seriesId }, select: { id: true, name: true } });
  if (!series) throw new HttpError("Random Rooms series not found.", 404);

  const [jobs, assets, runPod, comfyUi] = await Promise.all([
    prisma.generationJob.findMany({
      where: { seriesId },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        episode: { select: { id: true, code: true, title: true, episodeNumber: true } },
        scene: { select: { id: true, sceneNumber: true, title: true } },
        shot: { select: { id: true, shotNumber: true, shotType: true } },
      },
    }),
    prisma.mediaAsset.findMany({
      where: { seriesId },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        episode: { select: { id: true, code: true, title: true, episodeNumber: true } },
        scene: { select: { id: true, sceneNumber: true, title: true } },
        shot: { select: { id: true, shotNumber: true, shotType: true } },
      },
    }),
    getRunPodStatusSnapshot(false),
    getComfyUiStatusSnapshot(false),
  ]);

  const localImage = await localImageHealth();
  return { series, mediaGenerationProvider: getMediaGenerationProvider(), runPod, comfyUi, localImage, jobs, assets };
}

async function shotWithPlanning(shotId: string) {
  const shot = await prisma.shot.findUnique({
    where: { id: shotId },
    include: {
      scene: {
        include: {
          episode: {
            include: {
              characterAssignments: { include: { character: true }, orderBy: { priority: "asc" } },
              series: { select: { slug: true } },
            },
          },
          room: true,
          dialogueLines: { select: { characterId: true, shotId: true }, orderBy: { lineNumber: "asc" } },
        },
      },
    },
  });
  if (!shot) throw new HttpError("Shot not found.", 404);
  return shot;
}

async function primaryReferenceAssetsForShot(shot: Awaited<ReturnType<typeof shotWithPlanning>>, qwen: boolean) {
  const dialogueCharacterIds = [...new Set(shot.scene.dialogueLines.map((line) => line.characterId))];
  const fallbackCharacterIds = shot.scene.episode.characterAssignments.map((assignment) => assignment.characterId);
  const primary = primaryKeyframeCharacter(shot.id, shot.scene.dialogueLines, shot.scene.episode.characterAssignments);
  const characterIds = qwen
    ? (primary ? [primary] : [])
    : (dialogueCharacterIds.length ? dialogueCharacterIds : fallbackCharacterIds);

  const [characters, room] = await Promise.all([
    prisma.mediaAsset.findMany({
      where: {
        characterId: { in: characterIds },
        assetType: "CHARACTER_REFERENCE",
        isPrimary: true,
        status: { in: ["READY", "APPROVED"] },
        localPath: { not: null },
      },
      orderBy: [{ characterId: "asc" }, { createdAt: "desc" }],
    }),
    shot.scene.roomId
      ? prisma.mediaAsset.findFirst({
          where: {
            roomId: shot.scene.roomId,
            assetType: "ROOM_REFERENCE",
            isPrimary: true,
            status: { in: ["READY", "APPROVED"] },
            localPath: { not: null },
          },
          orderBy: { createdAt: "desc" },
        })
      : null,
  ]);

  const byCharacterId = new Map(characters.map((asset) => [asset.characterId, asset]));
  const orderedCharacters = characterIds
    .map((characterId) => byCharacterId.get(characterId) || null)
    .filter((asset): asset is NonNullable<typeof asset> => !!asset);

  return { characters: orderedCharacters, room };
}

type PlannedShot = Awaited<ReturnType<typeof shotWithPlanning>>;

/** Text-to-image keyframe prompt for the local model. Character and room cues come from the shot plan. */
export function localKeyframePrompt(shot: Pick<PlannedShot, "imagePrompt" | "visualDescription" | "cameraFraming"> & {
  scene: { room: { visualStyle: string | null; lighting: string | null; colorMood: string | null } | null };
}) {
  const room = shot.scene.room;
  const parts = [
    shot.imagePrompt,
    shot.visualDescription,
    shot.cameraFraming ? `${shot.cameraFraming} shot` : "",
    room?.visualStyle,
    room?.lighting,
    room?.colorMood,
    "stylized animated sitcom still, expressive characters, clean composition",
    "full frame cinematic animation still",
  ];
  const seen = new Set<string>();
  return parts
    .map((part) => cleanPromptText(part || "").replace(/[.,;\s]+$/, ""))
    .filter((part) => {
      const key = part.toLowerCase();
      if (!part || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .join(", ")
    .slice(0, 700);
}

/** Claims the shot under its row lock, the same way remote submissions do. */
async function claimShotJob(shot: PlannedShot, data: {
  jobType: "IMAGE" | "VIDEO";
  provider: string;
  model: string | null;
  attempt: number;
  input: Record<string, unknown>;
  leaseMs: number;
}) {
  try {
    return await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Shot" WHERE id = ${shot.id} FOR UPDATE`;
      const active = await tx.generationJob.findFirst({
        where: { shotId: shot.id, jobType: { in: ["IMAGE", "VIDEO"] }, status: { in: [...ACTIVE_GENERATION_STATUSES] } },
      });
      if (active) throw new HttpError("An image or video generation is already active for this shot.", 409);
      return tx.generationJob.create({
        data: {
          seriesId: shot.scene.episode.seriesId,
          episodeId: shot.scene.episode.id,
          sceneId: shot.sceneId,
          shotId: shot.id,
          roomId: shot.scene.roomId,
          jobType: data.jobType,
          provider: data.provider,
          model: data.model,
          status: "RUNNING",
          idempotencyKey: generationIdempotencyKey({ jobType: data.jobType, targetId: shot.id, payload: data.input, attempt: data.attempt }),
          attempt: data.attempt,
          maxAttempts: 2,
          input: data.input as never,
          startedAt: new Date(),
          leaseUntil: new Date(Date.now() + data.leaseMs),
        },
      });
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) throw duplicateGenerationError(data.jobType);
    throw error;
  }
}

async function recordLocalShotAsset(shot: PlannedShot, job: { id: string; attempt: number }, asset: {
  assetType: "IMAGE_KEYFRAME" | "VIDEO_CLIP";
  provider: string;
  model: string | null;
  localPath: string;
  mimeType: string;
  checksum: string;
  metadata: Record<string, unknown>;
}) {
  return prisma.$transaction(async (tx) => {
    const created = await tx.mediaAsset.create({
      data: {
        seriesId: shot.scene.episode.seriesId,
        episodeId: shot.scene.episode.id,
        sceneId: shot.sceneId,
        shotId: shot.id,
        roomId: shot.scene.roomId,
        assetType: asset.assetType,
        status: "READY",
        provider: asset.provider,
        model: asset.model,
        localPath: asset.localPath,
        mimeType: asset.mimeType,
        checksum: asset.checksum,
        metadata: asset.metadata as never,
      },
    });
    if (job.attempt > 1) {
      await tx.mediaAsset.updateMany({
        where: { shotId: shot.id, assetType: asset.assetType, status: { in: ["READY", "APPROVED"] }, id: { not: created.id } },
        data: { status: "SUPERSEDED" },
      });
    }
    await tx.generationJob.update({ where: { id: job.id }, data: { status: "COMPLETED", completedAt: new Date(), leaseUntil: null, nextPollAt: null } });
    return created;
  });
}

async function failLocalJob(jobId: string, error: unknown) {
  const normalized = normalizeProviderError(error);
  await prisma.generationJob.update({
    where: { id: jobId },
    data: { status: "FAILED", errorCode: normalized.code, errorMessage: normalized.message, completedAt: new Date(), leaseUntil: null, nextPollAt: null },
  });
  return normalized;
}

/** Characters to show in a shot: its speakers in line order, else the scene's speakers, else the episode cast. At most two. */
export function shotCharacterIds(shot: {
  id: string;
  scene: { dialogueLines: Array<{ characterId: string; shotId: string | null }>; episode: { characterAssignments: Array<{ characterId: string }> } };
}) {
  const unique = (ids: string[]) => [...new Set(ids)];
  const speakers = unique(shot.scene.dialogueLines.filter((line) => line.shotId === shot.id).map((line) => line.characterId));
  const sceneSpeakers = unique(shot.scene.dialogueLines.map((line) => line.characterId));
  const cast = unique(shot.scene.episode.characterAssignments.map((assignment) => assignment.characterId));
  return (speakers.length ? speakers : sceneSpeakers.length ? sceneSpeakers : cast).slice(0, 2);
}

/** Room-only plate prompt. Characters are added from their reference sheets, so the plate must stay empty. */
export function roomPlatePrompt(shot: Pick<PlannedShot, "visualDescription" | "cameraFraming"> & {
  scene: { room: { name?: string | null; visualStyle: string | null; lighting: string | null; colorMood: string | null } | null };
}) {
  const room = shot.scene.room;
  return [
    room?.name ? `interior of ${room.name}` : "cozy apartment interior",
    room?.visualStyle,
    room?.lighting,
    room?.colorMood,
    shot.cameraFraming ? `${shot.cameraFraming} framing` : "",
    "empty unoccupied room interior, still life of the set, stylized 3d animated sitcom set, clean composition, full frame",
  ]
    .map((part) => cleanPromptText(part || ""))
    .filter(Boolean)
    .join(", ")
    .slice(0, 600);
}

/** Img2img strength for harmonizing a composite: low enough to keep reference identity, high enough to blend light. */
export const REFERENCE_HARMONIZE_STRENGTH = 0.42;

/**
 * Keyframe from the local OpenVINO image sidecar. With character references it builds an empty room plate,
 * places each speaker's reference cutout, then harmonizes the composite with a light img2img pass, so the
 * characters keep their reference look. Without references it falls back to text-to-image and says so.
 * No spend and no remote provider: a failure fails the job and a retry is safe. The asset stays READY until
 * a person approves it.
 */
async function generateLocalKeyframe(shot: PlannedShot, attempt: number) {
  const health = await localImageHealth();
  if (!health.available) throw new HttpError(`Local image generation is not available: ${health.reason}`, 422);
  await assertResourcesForHeavyJob("image");
  const prompt = localKeyframePrompt(shot);
  const size = imageSizeForAspect(shot.scene.episode.targetAspectRatio);
  const seed = stableSeed(`${shot.id}:${attempt}`);
  const references = (await Promise.all(shotCharacterIds(shot).map((id) => referenceForCharacter(id))))
    .filter((reference): reference is CharacterReference => Boolean(reference));
  const referenceGuided = references.length > 0;
  const input = {
    task: referenceGuided ? "reference_composite_image2image" : "text_to_image",
    provider: "openvino-local",
    prompt,
    seed,
    ...size,
    aspect_ratio: shot.scene.episode.targetAspectRatio,
    reference_asset_ids: references.map((reference) => reference.assetId),
  };
  const job = await claimShotJob(shot, { jobType: "IMAGE", provider: "openvino-local", model: health.model, attempt, input, leaseMs: 10 * 60_000 });
  try {
    const directory = episodeMediaDirectory(shot.scene.episode.series.slug, shot.scene.episode.code, "images");
    await mkdir(directory, { recursive: true });
    const base = safeMediaSegment(`${job.id}-image`);
    const localPath = path.join(directory, `${base}.png`);
    let metadata: Record<string, unknown>;
    if (referenceGuided) {
      const platePath = path.join(directory, `${base}-plate.png`);
      const compositePath = path.join(directory, `${base}-composite.png`);
      const plate = await generateLocalImage({ prompt: roomPlatePrompt(shot), ...size, seed, outputPath: platePath });
      const layout = characterLayout(references.length);
      await compositeLocal({
        backgroundPath: platePath,
        ...size,
        outputPath: compositePath,
        layers: references.map((reference, index) => ({ imagePath: reference.localPath, ...layout[index]! })),
      });
      const image = await img2imgLocal({
        prompt,
        initImagePath: compositePath,
        strength: REFERENCE_HARMONIZE_STRENGTH,
        ...size,
        seed,
        outputPath: localPath,
      });
      metadata = {
        rights: "ai-generated",
        license: image.license,
        device: image.device,
        seed: image.seed,
        steps: image.steps,
        strength: image.strength,
        prompt: image.prompt,
        platePrompt: plate.prompt,
        platePath,
        compositePath,
        elapsedMs: plate.elapsedMs + image.elapsedMs,
        attempt,
        referenceGuided: true,
        method: "room plate + reference cutouts + img2img harmonize",
        references: references.map((reference) => ({ characterId: reference.characterId, assetId: reference.assetId, status: reference.status })),
        referencesAllPrimary: references.every((reference) => reference.status === "primary"),
      };
    } else {
      const image = await generateLocalImage({ prompt, ...size, seed, outputPath: localPath });
      metadata = {
        rights: "ai-generated",
        license: image.license,
        device: image.device,
        seed: image.seed,
        steps: image.steps,
        prompt: image.prompt,
        elapsedMs: image.elapsedMs,
        attempt,
        referenceGuided: false,
      };
    }
    const checksum = createHash("sha256").update(await readFile(localPath)).digest("hex");
    return await recordLocalShotAsset(shot, job, {
      assetType: "IMAGE_KEYFRAME",
      provider: "openvino-local",
      model: health.model,
      localPath,
      mimeType: "image/png",
      checksum,
      metadata,
    });
  } catch (error) {
    throw await failLocalJob(job.id, error);
  }
}

function clipSizeForAspect(aspectRatio: string) {
  if (aspectRatio === "16:9") return { width: 1280, height: 720 };
  if (aspectRatio === "1:1") return { width: 720, height: 720 };
  return { width: 720, height: 1280 };
}

/**
 * Shot clip made by a slow camera push over the approved keyframe. It is labeled as keyframe motion so it
 * is never presented as image-to-video output.
 */
async function createLocalMotionClip(shot: PlannedShot, keyframe: { id: string; localPath: string | null }, attempt: number) {
  if (!keyframe.localPath) throw new HttpError("The approved keyframe is not available locally.", 422);
  const ffmpegPath = await resolveFfmpegBinary("ffmpeg");
  if (!ffmpegPath) throw new HttpError("Local FFmpeg was not found.", 422);
  await assertResourcesForHeavyJob("render");
  const size = clipSizeForAspect(shot.scene.episode.targetAspectRatio);
  const durationSec = Math.max(1, shot.durationSec);
  const input = { task: "keyframe_motion", provider: "local-ffmpeg", keyframe_asset_id: keyframe.id, motion: "push-in", duration_seconds: durationSec, ...size };
  const job = await claimShotJob(shot, { jobType: "VIDEO", provider: "local-ffmpeg", model: "keyframe-motion", attempt, input, leaseMs: 5 * 60_000 });
  try {
    const directory = episodeMediaDirectory(shot.scene.episode.series.slug, shot.scene.episode.code, "video");
    await mkdir(directory, { recursive: true });
    const localPath = path.join(directory, `${safeMediaSegment(`${job.id}-video`)}.mp4`);
    const partialPath = `${localPath}.partial.mp4`;
    await renderKenBurnsClip({ ffmpegPath, imagePath: keyframe.localPath, outputPath: partialPath, ...size, durationSec });
    const bytes = await readFile(partialPath);
    await writeMediaFileAtomically(localPath, bytes);
    await rm(partialPath, { force: true });
    return await recordLocalShotAsset(shot, job, {
      assetType: "VIDEO_CLIP",
      provider: "local-ffmpeg-motion",
      model: "keyframe-motion",
      localPath,
      mimeType: "video/mp4",
      checksum: createHash("sha256").update(bytes).digest("hex"),
      metadata: {
        imageToVideo: false,
        motion: "push-in over approved keyframe",
        sourceKeyframeAssetId: keyframe.id,
        durationSec,
        attempt,
        note: "Camera motion over one AI keyframe. Not image-to-video generation.",
      },
    });
  } catch (error) {
    throw await failLocalJob(job.id, error);
  }
}

export async function submitShotImageJob(shotId: string, options: { regenerate?: boolean; afterProviderAccepted?: (providerJobId: string) => void } = {}) {
  const shot = await shotWithPlanning(shotId);
  if (!shot.imagePrompt.trim()) throw new HttpError("Add an image prompt before generating a keyframe.", 422);

  const episode = shot.scene.episode;
  if (!options.regenerate) {
    const existingAsset = await prisma.mediaAsset.findFirst({
      where: { shotId: shot.id, assetType: "IMAGE_KEYFRAME", status: { in: ["READY", "APPROVED"] } },
      orderBy: { createdAt: "desc" },
    });
    if (existingAsset) throw new HttpError("This shot already has a usable keyframe. Use regenerate explicitly to create another one.", 409);
  }

  await assertNoActiveGeneration({ jobType: "IMAGE", shotId: shot.id });
  const attempt = options.regenerate ? await nextGenerationAttempt({ jobType: "IMAGE", shotId: shot.id }) : 1;
  const providerName = getMediaGenerationProvider();
  if (providerName === "openvino-local") return generateLocalKeyframe(shot, attempt);

  const qwen = usesQwenKeyframe(providerName,
    providerName === "comfyui" ? getComfyUiConfig().imageWorkflowPath : null);
  const references = await primaryReferenceAssetsForShot(shot, qwen);
  if (qwen) {
    const missing = validateQwenKeyframeReferences({
      roomReferencePath: references.room?.localPath,
      characterReferencePath: references.characters[0]?.localPath,
    });
    if (missing.length) {
      throw new HttpError(`Qwen keyframes require ${missing.join(" and ")} before GPU submission.`, 422);
    }
  }
  const referenceUploads: Array<{ bytes: Uint8Array; filename: string; variablePrefix: string }> = [];
  if (providerName === "comfyui") {
    async function addReference(file: string | null, variablePrefix: string) {
      if (!file) throw new HttpError("Missing local reference path.", 422);
      const bytes = await readFile(file).catch(() => null);
      if (!bytes?.length) throw new HttpError("Reference file is unavailable or empty.", 422);
      referenceUploads.push({ bytes, filename: path.basename(file), variablePrefix });
    }
    for (const [index, asset] of references.characters.entries()) {
      await addReference(asset.localPath, `CHARACTER_REFERENCE_${index + 1}`);
    }
    if (references.room) await addReference(references.room.localPath, "ROOM_REFERENCE");
  }
  const prompt = qwen ? composeQwenKeyframePrompt({
    shotPrompt: shot.imagePrompt,
    visualDescription: shot.visualDescription,
    cameraFraming: shot.cameraFraming,
    continuityNotes: shot.continuityNotes,
  }) : shot.imagePrompt;
  const input = {
    task: qwen ? "reference_image_edit" : "text_to_image",
    prompt,
    visual_description: shot.visualDescription,
    aspect_ratio: episode.targetAspectRatio,
    camera_framing: shot.cameraFraming,
    continuity_notes: shot.continuityNotes,
    reference_assets: {
      character_asset_ids: references.characters.map((asset) => asset.id),
      room_asset_id: references.room?.id || null,
    },
    room: shot.scene.room
      ? {
          code: shot.scene.room.code,
          name: shot.scene.room.name,
          visual_style: shot.scene.room.visualStyle,
          lighting: shot.scene.room.lighting,
          color_mood: shot.scene.room.colorMood,
        }
      : null,
    metadata: { series_id: episode.seriesId, episode_id: episode.id, scene_id: shot.sceneId, shot_id: shot.id },
  };

  const provider = providerName === "comfyui" ? "comfyui" : "runpod";
  const model = providerName === "comfyui" ? null : getRunPodConfig().imageModel;

  let job;
  try {
    job = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Shot" WHERE id = ${shot.id} FOR UPDATE`;
      const active = await tx.generationJob.findFirst({
        where: { shotId: shot.id, jobType: { in: ["IMAGE", "VIDEO"] }, status: { in: [...ACTIVE_GENERATION_STATUSES] } },
      });
      if (active) throw new HttpError("An image or video generation is already active for this shot.", 409);
      return tx.generationJob.create({
        data: {
          seriesId: episode.seriesId,
          episodeId: episode.id,
          sceneId: shot.sceneId,
          shotId: shot.id,
          roomId: shot.scene.roomId,
          jobType: "IMAGE",
          provider,
          model,
          status: "SUBMITTING",
          idempotencyKey: generationIdempotencyKey({ jobType: "IMAGE", targetId: shot.id, payload: input, attempt }),
          attempt,
          maxAttempts: 2,
          input,
          startedAt: new Date(),
          leaseUntil: new Date(Date.now() + 2 * 60_000),
          nextPollAt: new Date(Date.now() + 5_000),
        },
      });
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) throw duplicateGenerationError("IMAGE");
    throw error;
  }

  let dispatchStarted = false;
  try {
    if (providerName === "comfyui") {
      const comfyConfig = getComfyUiConfig();
      const submitted = await new ComfyUiProvider().submitImage({
        PROMPT: prompt,
        NEGATIVE_PROMPT: comfyConfig.defaultNegativePrompt,
        VISUAL_DESCRIPTION: shot.visualDescription,
        ASPECT_RATIO: episode.targetAspectRatio,
        CAMERA_FRAMING: shot.cameraFraming,
        CONTINUITY_NOTES: shot.continuityNotes || "",
        SEED: attempt,
        CHARACTER_REFERENCE_COUNT: references.characters.length,
        HAS_ROOM_REFERENCE: !!references.room,
      }, referenceUploads, () => { dispatchStarted = true; });
      options.afterProviderAccepted?.(submitted.prompt_id);
      return prisma.generationJob.update({
        where: { id: job.id },
        data: {
          providerJobId: submitted.prompt_id,
          status: "QUEUED",
          leaseUntil: null,
          nextPollAt: new Date(Date.now() + 5_000),
        },
      });
    }

    const config = getRunPodConfig();
    assertRunPodConfigured(config, config.imageEndpointId);
    dispatchStarted = true;
    const submitted = await new RunPodClient(config).submit({ endpointId: config.imageEndpointId!, input });
    options.afterProviderAccepted?.(submitted.id);
    return prisma.generationJob.update({
      where: { id: job.id },
      data: {
        providerJobId: submitted.id,
        status: submitted.status === "COMPLETED" ? "RUNNING" : internalStatus(submitted.status || "IN_QUEUE"),
        leaseUntil: null,
        nextPollAt: new Date(Date.now() + 5_000),
      },
    });
  } catch (error) {
    const normalized = normalizeProviderError(error);
    const held = dispatchStarted && submissionCouldHaveSucceeded(error);
    await prisma.generationJob.update({
      where: { id: job.id },
      data: {
        status: held ? "SUBMITTING" : "FAILED",
        errorCode: held ? "SUBMISSION_UNCERTAIN" : normalized.code,
        errorMessage: held ? "Reconcile with provider before retrying." : normalized.message,
        completedAt: held ? null : new Date(),
        leaseUntil: null,
        nextPollAt: null,
      },
    });
    throw normalized;
  }
}

export async function submitShotVideoJob(shotId: string, options: { regenerate?: boolean; afterProviderAccepted?: (providerJobId: string) => void } = {}) {
  const shot = await shotWithPlanning(shotId);
  if (!shot.videoPrompt.trim()) throw new HttpError("Add a video prompt before generating this shot.", 422);

  const episode = shot.scene.episode;
  const keyframe = await prisma.mediaAsset.findFirst({
    where: { shotId: shot.id, assetType: "IMAGE_KEYFRAME", status: "APPROVED" },
    orderBy: { createdAt: "desc" },
  });
  if (!keyframe) throw new HttpError("Approve a keyframe before creating a video clip.", 422);

  if (!options.regenerate) {
    const existingAsset = await prisma.mediaAsset.findFirst({
      where: { shotId: shot.id, assetType: "VIDEO_CLIP", status: { in: ["READY", "APPROVED"] } },
      orderBy: { createdAt: "desc" },
    });
    if (existingAsset) throw new HttpError("This shot already has a usable video clip. Use regenerate explicitly to create another one.", 409);
  }

  await assertNoActiveGeneration({ jobType: "VIDEO", shotId: shot.id });
  const attempt = options.regenerate ? await nextGenerationAttempt({ jobType: "VIDEO", shotId: shot.id }) : 1;
  const providerName = getMediaGenerationProvider();
  if (providerName === "openvino-local") return createLocalMotionClip(shot, keyframe, attempt);

  const input = {
    task: "image_to_video",
    prompt: shot.videoPrompt,
    keyframe_asset_id: keyframe.id,
    image_url: keyframe.remoteUrl || null,
    local_image_path: keyframe.localPath || null,
    visual_description: shot.visualDescription,
    action_description: shot.actionDescription,
    duration_seconds: shot.durationSec,
    aspect_ratio: episode.targetAspectRatio,
    camera_framing: shot.cameraFraming,
    camera_movement: shot.cameraMovement,
    continuity_notes: shot.continuityNotes,
    room: shot.scene.room
      ? {
          code: shot.scene.room.code,
          name: shot.scene.room.name,
          visual_style: shot.scene.room.visualStyle,
          lighting: shot.scene.room.lighting,
          color_mood: shot.scene.room.colorMood,
        }
      : null,
    metadata: { series_id: episode.seriesId, episode_id: episode.id, scene_id: shot.sceneId, shot_id: shot.id },
  };

  const provider = providerName === "comfyui" ? "comfyui" : "runpod";
  const model = providerName === "comfyui" ? null : getRunPodConfig().videoModel;

  let job;
  try {
    job = await prisma.$transaction(async tx => {
      // Serialize image and video claims and approval changes, never provider calls.
      await tx.$queryRaw`SELECT id FROM "Shot" WHERE id = ${shot.id} FOR UPDATE`;
      const active = await tx.generationJob.findFirst({
        where: { shotId: shot.id, jobType: { in: ["IMAGE", "VIDEO"] }, status: { in: [...ACTIVE_GENERATION_STATUSES] } },
      });
      if (active) throw new HttpError("An image or video generation is already active for this shot.", 409);
      const approved = await tx.mediaAsset.findFirst({
        where: { id: keyframe.id, shotId: shot.id, status: "APPROVED", updatedAt: keyframe.updatedAt },
      });
      if (!approved) throw new HttpError("Keyframe approval changed. Refresh before submitting.", 409);
      return tx.generationJob.create({
        data: {
          seriesId: episode.seriesId,
          episodeId: episode.id,
          sceneId: shot.sceneId,
          shotId: shot.id,
          roomId: shot.scene.roomId,
          jobType: "VIDEO",
          provider,
          model,
          status: "SUBMITTING",
          idempotencyKey: generationIdempotencyKey({ jobType: "VIDEO", targetId: shot.id, payload: input, attempt }),
          attempt,
          maxAttempts: 2,
          input,
          startedAt: new Date(),
          leaseUntil: new Date(Date.now() + 2 * 60_000),
          nextPollAt: new Date(Date.now() + 5_000),
        },
      });
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) throw duplicateGenerationError("VIDEO");
    throw error;
  }

  let dispatchStarted = false;
  try {
    if (providerName === "comfyui") {
      if (!keyframe.localPath) {
        throw new HttpError(
          "The approved keyframe must be available locally before it can be uploaded to the remote ComfyUI Pod.",
          422,
        );
      }
      const bytes = await readFile(keyframe.localPath);
      const submitted = await new ComfyUiProvider().submitVideo({
        onDispatch: () => { dispatchStarted = true; },
        imageBytes: bytes,
        imageFilename: path.basename(keyframe.localPath),
        variables: {
          PROMPT: shot.videoPrompt,
          VIDEO_PROMPT: shot.videoPrompt,
          ACTION_DESCRIPTION: shot.actionDescription,
          DURATION_SEC: shot.durationSec,
          ASPECT_RATIO: episode.targetAspectRatio,
          CAMERA_FRAMING: shot.cameraFraming,
          CAMERA_MOVEMENT: shot.cameraMovement,
          CONTINUITY_NOTES: shot.continuityNotes || "",
        SEED: attempt,
      },
    });
    options.afterProviderAccepted?.(submitted.prompt_id);
    return prisma.generationJob.update({
      where: { id: job.id },
      data: {
        providerJobId: submitted.prompt_id,
        status: "QUEUED",
          leaseUntil: null,
          nextPollAt: new Date(Date.now() + 5_000),
        },
      });
    }

    const config = getRunPodConfig();
    assertRunPodConfigured(config, config.videoEndpointId);
    dispatchStarted = true;
    const submitted = await new RunPodClient(config).submit({ endpointId: config.videoEndpointId!, input });
    options.afterProviderAccepted?.(submitted.id);
    return prisma.generationJob.update({
      where: { id: job.id },
      data: {
        providerJobId: submitted.id,
        status: submitted.status === "COMPLETED" ? "RUNNING" : internalStatus(submitted.status || "IN_QUEUE"),
        leaseUntil: null,
        nextPollAt: new Date(Date.now() + 5_000),
      },
    });
  } catch (error) {
    const normalized = normalizeProviderError(error);
    const held = dispatchStarted && submissionCouldHaveSucceeded(error);
    await prisma.generationJob.update({
      where: { id: job.id },
      data: {
        status: held ? "SUBMITTING" : "FAILED",
        errorCode: held ? "SUBMISSION_UNCERTAIN" : normalized.code,
        errorMessage: held ? "Reconcile with provider before retrying." : normalized.message,
        completedAt: held ? null : new Date(),
        leaseUntil: null,
        nextPollAt: null,
      },
    });
    throw normalized;
  }
}

export async function synthesizeDialogueVoice(dialogueLineId: string, options: { regenerate?: boolean; afterAudioWritten?: () => void } = {}) {
  const line = await prisma.dialogueLine.findUnique({
    where: { id: dialogueLineId },
    include: { character: true, scene: { include: { episode: { include: { series: true } } } } },
  });
  if (!line) throw new HttpError("Dialogue line not found.", 404);

  if (!options.regenerate) {
    const existingAsset = await prisma.mediaAsset.findFirst({
      where: { dialogueLineId: line.id, assetType: "VOICE_AUDIO", status: { in: ["READY", "APPROVED"] } },
      orderBy: { createdAt: "desc" },
    });
    if (existingAsset) throw new HttpError("This dialogue already has usable voice audio. Use regenerate explicitly to create another one.", 409);
  }
  await assertNoActiveGeneration({ jobType: "VOICE", dialogueLineId: line.id });
  const voiceInput = { text: line.text, voice: voiceIdFromProfile(line.character.voiceProfile), emotion: line.emotion, deliveryStyle: line.deliveryStyle };
  const attempt = options.regenerate ? await nextGenerationAttempt({ jobType: "VOICE", dialogueLineId: line.id }) : 1;
  let job;
  try {
    job = await prisma.generationJob.create({
    data: {
      seriesId: line.scene.episode.seriesId,
      episodeId: line.scene.episode.id,
      sceneId: line.sceneId,
      shotId: line.shotId,
      dialogueLineId: line.id,
      characterId: line.characterId,
      jobType: "VOICE",
      // Must match the lease reaper and reconciliation, which hold crashed local TTS jobs for review.
      provider: "local-tts",
      model: null,
      status: "RUNNING",
      idempotencyKey: generationIdempotencyKey({ jobType: "VOICE", targetId: line.id, payload: voiceInput, attempt }),
      attempt,
      maxAttempts: 2,
      input: voiceInput,
      startedAt: new Date(),
      leaseUntil: new Date(Date.now() + 2 * 60_000),
    },
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) throw duplicateGenerationError("VOICE");
    throw error;
  }

  try {
    const directory = episodeMediaDirectory(line.scene.episode.series.slug, line.scene.episode.code, "voice");
    await mkdir(directory, { recursive: true });
    const filename = `${safeMediaSegment(`line-${line.lineNumber}-${line.character.code}-${job.id}`)}.wav`;
    const localPath = path.join(directory, filename);
    const result = await synthesizeLocalSpeech({
      text: line.text,
      voice: voiceIdFromProfile(line.character.voiceProfile),
      outputPath: localPath,
    });
    await writeMediaFileAtomically(localPath, result.bytes);
    options.afterAudioWritten?.();
    const checksum = createHash("sha256").update(result.bytes).digest("hex");

    const [asset] = await prisma.$transaction([
      prisma.mediaAsset.create({
        data: {
          seriesId: line.scene.episode.seriesId,
          episodeId: line.scene.episode.id,
          sceneId: line.sceneId,
          shotId: line.shotId,
          dialogueLineId: line.id,
          characterId: line.characterId,
          assetType: "VOICE_AUDIO",
          status: "READY",
          provider: result.provider,
          model: result.model,
          localPath,
          mimeType: result.mimeType,
          checksum,
          metadata: { voice: result.voice, text: line.text, bytes: result.bytes.length },
        },
      }),
      prisma.generationJob.update({ where: { id: job.id }, data: { status: "COMPLETED", completedAt: new Date(), leaseUntil: null, nextPollAt: null } }),
    ]);
    return asset;
  } catch (error) {
    const normalized = normalizeProviderError(error);
    await prisma.generationJob.update({
      where: { id: job.id },
      data: { status: "FAILED", errorCode: normalized.code, errorMessage: normalized.message, completedAt: new Date(), leaseUntil: null, nextPollAt: null },
    });
    throw normalized;
  }
}

async function ensureCompletedAsset(leaseUntil: Date, job: {
  id: string;
  seriesId: string;
  episodeId: string | null;
  sceneId: string | null;
  shotId: string | null;
  dialogueLineId: string | null;
  characterId: string | null;
  roomId: string | null;
  providerJobId: string | null;
  provider: string;
  model: string | null;
  jobType: string;
  attempt: number;
}, status: RunPodStatusResponse) {
  const remoteUrl = firstUrl(status.output);
  if (!remoteUrl || !job.providerJobId) return null;
  const assetType = job.jobType === "IMAGE" ? "IMAGE_KEYFRAME" : "VIDEO_CLIP";

  const existing = await prisma.mediaAsset.findFirst({ where: { providerJobId: job.providerJobId, assetType } });
  if (existing) return existing;

  if (!job.episodeId) throw new HttpError("Missing generation episode.", 422);
  const episode = await prisma.episode.findUnique({ where: { id: job.episodeId }, include: { series: true } });
  if (!episode) throw new HttpError("Episode not found while storing output.", 404);
  const local = await downloadRemoteMedia({
    url: remoteUrl,
    seriesSlug: episode.series.slug,
    episodeCode: episode.code,
    category: job.jobType === "IMAGE" ? "images" : "video",
    fileStem: `${job.id}-${job.jobType.toLowerCase()}`,
  });

  try {
    return await prisma.$transaction(async (tx) => {
      // Existing databases may already contain overlapping image and video jobs.
      // Hold completed image output until the video using the old keyframe settles.
      if (job.jobType === "IMAGE" && job.shotId) {
        await tx.$queryRaw`SELECT id FROM "Shot" WHERE id = ${job.shotId} FOR UPDATE`;
        const activeVideo = await tx.generationJob.findFirst({
          where: { shotId: job.shotId, jobType: "VIDEO", status: { in: [...ACTIVE_GENERATION_STATUSES] } },
        });
        if (activeVideo) throw new HttpError("Image replacement is held while video generation is active.", 409);
      }
      // Lock the claimed row before replacing any prior approved output.
      await tx.generationJob.update({ where: { id: job.id, leaseUntil }, data: { leaseUntil } });
      const created = await tx.mediaAsset.create({
        data: {
          seriesId: job.seriesId,
          episodeId: job.episodeId,
          sceneId: job.sceneId,
          shotId: job.shotId,
          dialogueLineId: job.dialogueLineId,
          characterId: job.characterId,
          roomId: job.roomId,
          assetType,
          status: "READY",
          provider: job.provider,
          providerJobId: job.providerJobId,
          model: job.model,
          remoteUrl,
          localPath: local?.localPath || null,
          mimeType: local?.mimeType || null,
          checksum: local?.checksum || null,
          metadata: {
            runPodJobId: status.id,
            delayTime: status.delayTime ?? null,
            executionTime: status.executionTime ?? null,
            downloadedBytes: local?.bytes ?? null,
            attempt: job.attempt,
          },
        },
      });
      if (job.attempt > 1 && job.shotId) {
        await tx.mediaAsset.updateMany({
          where: {
            shotId: job.shotId,
            assetType,
            status: { in: ["READY", "APPROVED"] },
            id: { not: created.id },
          },
          data: { status: "SUPERSEDED" },
        });
      }
      return created;
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return prisma.mediaAsset.findFirst({ where: { providerJobId: job.providerJobId, assetType } });
    }
    throw error;
  }
}

async function ensureCompletedComfyAsset(
  leaseUntil: Date,
  job: {
    id: string;
    seriesId: string;
    episodeId: string | null;
    sceneId: string | null;
    shotId: string | null;
    dialogueLineId: string | null;
    characterId: string | null;
    roomId: string | null;
    providerJobId: string | null;
    provider: string;
    model: string | null;
    jobType: string;
    attempt: number;
  },
  provider: ComfyUiProvider,
  output: { filename: string; subfolder: string; type: string },
) {
  if (!job.providerJobId || !job.episodeId) return null;
  const assetType = job.jobType === "IMAGE" ? "IMAGE_KEYFRAME" : "VIDEO_CLIP";
  const existing = await prisma.mediaAsset.findFirst({ where: { providerJobId: job.providerJobId, assetType } });
  if (existing) return existing;

  const episode = await prisma.episode.findUnique({
    where: { id: job.episodeId },
    include: { series: true },
  });
  if (!episode) throw new HttpError("Episode not found while storing ComfyUI output.", 404);

  const downloaded = await provider.download(output);
  if (!downloaded.bytes.length) throw new HttpError("Empty ComfyUI output.", 502);
  const fallbackExtension = job.jobType === "IMAGE" ? ".png" : ".mp4";
  const extension = path.extname(output.filename) || fallbackExtension;
  const directory = episodeMediaDirectory(
    episode.series.slug,
    episode.code,
    job.jobType === "IMAGE" ? "images" : "video",
  );
  await mkdir(directory, { recursive: true });
  const localPath = path.join(
    directory,
    `${safeMediaSegment(`${job.id}-${job.jobType.toLowerCase()}`)}${extension}`,
  );
  await writeMediaFileAtomically(localPath, downloaded.bytes);
  const checksum = createHash("sha256").update(downloaded.bytes).digest("hex");

  try {
    return await prisma.$transaction(async (tx) => {
      // Existing databases may already contain overlapping image and video jobs.
      // Hold completed image output until the video using the old keyframe settles.
      if (job.jobType === "IMAGE" && job.shotId) {
        await tx.$queryRaw`SELECT id FROM "Shot" WHERE id = ${job.shotId} FOR UPDATE`;
        const activeVideo = await tx.generationJob.findFirst({
          where: { shotId: job.shotId, jobType: "VIDEO", status: { in: [...ACTIVE_GENERATION_STATUSES] } },
        });
        if (activeVideo) throw new HttpError("Image replacement is held while video generation is active.", 409);
      }
      // Lock the claimed row before replacing any prior approved output.
      await tx.generationJob.update({ where: { id: job.id, leaseUntil }, data: { leaseUntil } });
      const created = await tx.mediaAsset.create({
        data: {
          seriesId: job.seriesId,
          episodeId: job.episodeId,
          sceneId: job.sceneId,
          shotId: job.shotId,
          dialogueLineId: job.dialogueLineId,
          characterId: job.characterId,
          roomId: job.roomId,
          assetType,
          status: "READY",
          provider: "comfyui",
          providerJobId: job.providerJobId,
          model: job.model,
          localPath,
          mimeType: downloaded.mimeType,
          checksum,
          metadata: {
            comfyPromptId: job.providerJobId,
            output,
            downloadedBytes: downloaded.bytes.length,
            attempt: job.attempt,
          },
        },
      });

      if (job.attempt > 1 && job.shotId) {
        await tx.mediaAsset.updateMany({
          where: {
            shotId: job.shotId,
            assetType,
            status: { in: ["READY", "APPROVED"] },
            id: { not: created.id },
          },
          data: { status: "SUPERSEDED" },
        });
      }
      return created;
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return prisma.mediaAsset.findFirst({ where: { providerJobId: job.providerJobId, assetType } });
    }
    throw error;
  }
}

async function claimPoll(id: string, updatedAt: Date, status: string) {
  const now = new Date();
  const leaseUntil = new Date(now.getTime() + 5 * 60_000);
  const claim = await prisma.generationJob.updateMany({
    where: {
      id, updatedAt, status: { in: [...ACTIVE_GENERATION_STATUSES] },
      OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }],
    },
    data: { leaseUntil, status: status === "UNKNOWN" ? "RUNNING" : status },
  });
  if (!claim.count) throw new HttpError("Generation job is already syncing or no longer active.", 409);
  return leaseUntil;
}

export async function syncGenerationJob(jobId: string) {
  const job = await prisma.generationJob.findUnique({ where: { id: jobId } });
  if (!job) throw new HttpError("Generation job not found.", 404);
  if (!job.providerJobId) throw new HttpError("Provider job ID is missing.", 422);

  if (job.provider === "comfyui") {
    if (job.jobType !== "IMAGE" && job.jobType !== "VIDEO") {
      throw new HttpError("ComfyUI sync supports IMAGE and VIDEO jobs only.", 422);
    }

    const leaseUntil = await claimPoll(job.id, job.updatedAt, job.status);
    try {
      const provider = new ComfyUiProvider();
      const state = await provider.poll(job.providerJobId, job.jobType);
      const asset =
        state.status === "COMPLETED" && state.output
          ? await ensureCompletedComfyAsset(leaseUntil, job, provider, state.output)
          : null;
      if (state.status === "COMPLETED" && !asset) throw new HttpError("Missing ComfyUI output.", 502);
      const terminal = state.status === "COMPLETED" || state.status === "FAILED";
      const updated = await prisma.generationJob.update({
        where: { id: job.id, leaseUntil },
        data: {
          status: state.status,
          output: state.raw as object,
          errorMessage: state.error,
          completedAt: terminal ? new Date() : null,
          leaseUntil: null,
          nextPollAt: terminal ? null : new Date(Date.now() + 5_000),
        },
      });
      return { job: updated, asset, providerStatus: state };
    } catch (error) {
      const normalized = normalizeProviderError(error);
      await prisma.generationJob.updateMany({
        where: { id: job.id, leaseUntil },
        data: { errorCode: normalized.code, errorMessage: normalized.message, leaseUntil: null },
      });
      throw normalized;
    }
  }

  if (job.provider !== "runpod") {
    throw new HttpError(`Provider ${job.provider} does not support asynchronous sync.`, 422);
  }

  const config = getRunPodConfig();
  const endpointId = job.jobType === "IMAGE" ? config.imageEndpointId : config.videoEndpointId;
  assertRunPodConfigured(config, endpointId);

  const leaseUntil = await claimPoll(job.id, job.updatedAt, job.status);
  try {
    const client = new RunPodClient(config);
    const status = await client.status(endpointId!, job.providerJobId);
    const mapped = internalStatus(status.status);
    const asset = mapped === "COMPLETED" ? await ensureCompletedAsset(leaseUntil, job, status) : null;
    if (mapped === "COMPLETED" && !asset) throw new HttpError("Missing RunPod output.", 502);
    const terminal = ["COMPLETED", "FAILED", "TIMED_OUT", "CANCELLED"].includes(mapped);
    const updated = await prisma.generationJob.update({
      where: { id: job.id, leaseUntil },
      data: {
        status: mapped,
        output: status.output === undefined ? undefined : (status.output as object),
        errorMessage: status.error || null,
        completedAt: terminal ? new Date() : null,
        leaseUntil: null,
        nextPollAt: terminal ? null : new Date(Date.now() + 5_000),
      },
    });
    return { job: updated, asset, providerStatus: status };
  } catch (error) {
    const normalized = normalizeProviderError(error);
    await prisma.generationJob.updateMany({
      where: { id: job.id, leaseUntil },
      data: { errorCode: normalized.code, errorMessage: normalized.message, leaseUntil: null },
    });
    throw normalized;
  }
}
