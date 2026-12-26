import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { HttpError } from "@/lib/api";
import { buildStoredZip } from "@/lib/export/zip";
import { resolveMediaPath } from "@/lib/media/storage";
import { prisma } from "@/lib/prisma";
import { approveVerifiedRevision } from "@/lib/quality/verify-media";
import { remapStoredMediaPath } from "@/lib/storage/remap";
import { resolveLLMProviderId } from "@/lib/providers/config";

const PLACEMENTS = ["instagram_reels", "youtube_shorts", "youtube_longform"] as const;
export type ExportPlacement = (typeof PLACEMENTS)[number];

/**
 * Reads whether the render used generated pictures, so the owner can tick the platform's
 * altered or synthetic content disclosure when uploading by hand. Unknown counts as not confirmed.
 */
export function syntheticDisclosure(manifestText: string | null) {
  let synthetic: boolean | null = null;
  if (manifestText) {
    try {
      const parsed = JSON.parse(manifestText) as { provenance?: { syntheticMedia?: boolean; sources?: Array<{ rights?: string }> } };
      synthetic = Boolean(parsed.provenance?.syntheticMedia || parsed.provenance?.sources?.some((source) => source.rights === "ai-generated"));
    } catch {
      synthetic = null;
    }
  }
  return {
    syntheticMedia: synthetic,
    disclosure:
      synthetic === true
        ? "This video contains AI-generated pictures. Mark it as altered or synthetic content when you upload it."
        : synthetic === false
          ? "No AI-generated pictures are recorded in the render manifest."
          : "The render manifest could not be read. Check provenance before upload.",
  };
}

function requiredFormat(placement: ExportPlacement) {
  return placement === "youtube_longform" ? "long" : "short";
}

export async function createExportHandoff(input: {
  channelId: string;
  projectId: string;
  placement: ExportPlacement;
}) {
  if (!PLACEMENTS.includes(input.placement)) throw new HttpError("Unknown export placement.", 422);
  const project = await prisma.videoProject.findUnique({
    where: { id: input.projectId },
    include: {
      uploadPacks: { orderBy: { createdAt: "desc" }, take: 1 },
      renders: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  if (!project || project.channelId !== input.channelId) throw new HttpError("Not found.", 404);

  const approved = await approveVerifiedRevision(project.id, input.channelId);
  const render = project.renders[0];
  if (!render || render.format !== requiredFormat(input.placement)) {
    throw new HttpError("The latest verified render does not match this placement.", 422);
  }

  const pack = project.uploadPacks[0];
  const directory = resolveMediaPath(["projects", project.id, "exports", render.revisionId, input.placement]);
  await mkdir(directory, { recursive: true });

  const manifestText = render.manifestPath ? await readFile(render.manifestPath, "utf8").catch(() => null) : null;
  const metadata = {
    placement: input.placement,
    title: pack?.finalTitle ?? project.topic,
    description: pack?.description ?? project.notes ?? "",
    tags: pack?.tags ?? [],
    hashtags: pack?.hashtags ?? [],
    chapters: pack?.chapters ?? [],
    pinnedComment: pack?.pinnedComment ?? "",
    revisionId: render.revisionId,
    checksum: render.checksum,
    ...syntheticDisclosure(manifestText),
    published: false,
    llmProvider: resolveLLMProviderId(process.env),
    llmModel: process.env.OLLAMA_MODEL || process.env.CLAUDE_MODEL || "creatorpilot-mock",
    qualityProfile: process.env.CONTENT_QUALITY_PROFILE || "lightweight_local",
    voiceSource: render.voiceSource,
    note: "Export only. This package is not a publication.",
  };

  const files: Array<{ name: string; source: string | null; data?: Buffer }> = [
    { name: "video.mp4", source: render.outputPath ? remapStoredMediaPath(render.outputPath) : null },
    { name: "thumbnail.jpg", source: render.thumbnailPath ? remapStoredMediaPath(render.thumbnailPath) : null },
    { name: "captions.srt", source: render.captionsPath ? remapStoredMediaPath(render.captionsPath) : null },
    { name: "manifest.json", source: render.manifestPath ? remapStoredMediaPath(render.manifestPath) : null },
  ];
  const zipFiles: Array<{ name: string; data: Buffer }> = [];
  for (const file of files) {
    if (!file.source) continue;
    const data = await readFile(file.source);
    await writeFile(path.join(directory, file.name), data);
    zipFiles.push({ name: file.name, data });
  }
  const metadataBuffer = Buffer.from(`${JSON.stringify(metadata, null, 2)}\n`, "utf8");
  const qualityBuffer = Buffer.from(`${JSON.stringify(approved.quality.report, null, 2)}\n`, "utf8");
  await writeFile(path.join(directory, "metadata.json"), metadataBuffer);
  await writeFile(path.join(directory, "quality-report.json"), qualityBuffer);
  zipFiles.push({ name: "metadata.json", data: metadataBuffer }, { name: "quality-report.json", data: qualityBuffer });

  const zipPath = path.join(directory, "package.zip");
  await writeFile(zipPath, buildStoredZip(zipFiles));

  return prisma.exportHandoff.upsert({
    where: {
      projectId_revisionId_placement: {
        projectId: project.id,
        revisionId: render.revisionId,
        placement: input.placement,
      },
    },
    create: {
      channelId: input.channelId,
      projectId: project.id,
      revisionId: render.revisionId,
      placement: input.placement,
      status: "exported",
      packageDir: directory,
      zipPath,
    },
    update: {
      status: "exported",
      packageDir: directory,
      zipPath,
      publishedUrl: null,
    },
  });
}

export async function markManualUpload(input: {
  channelId: string;
  handoffId: string;
  publishedUrl?: string | null;
}) {
  const handoff = await prisma.exportHandoff.findFirst({
    where: { id: input.handoffId, channelId: input.channelId },
  });
  if (!handoff) throw new HttpError("Not found.", 404);
  return prisma.exportHandoff.update({
    where: { id: handoff.id },
    data: {
      status: "manually_uploaded",
      publishedUrl: input.publishedUrl?.trim() || null,
    },
  });
}
