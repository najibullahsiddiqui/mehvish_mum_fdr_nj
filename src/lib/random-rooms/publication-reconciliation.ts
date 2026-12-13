import { HttpError } from "@/lib/api";
import { prisma } from "@/lib/prisma";

export const CONFIRM_UPLOAD_NOT_ACCEPTED = "CONFIRM_UPLOAD_NOT_ACCEPTED";

export type UncertainPublicationReconciliation =
  | { action: "attach-video-id"; youtubeVideoId: string }
  | { action: "confirm-not-uploaded"; confirmation: string };

/**
 * Recover an upload that stayed UPLOADING with no YouTube video ID.
 * This performs no YouTube request and is not exposed as an HTTP route.
 * Attaching an ID records UPLOADED. It does not mark the episode public.
 */
export async function reconcileUncertainPublication(
  episodeId: string,
  reconciliation: UncertainPublicationReconciliation,
) {
  if (!episodeId.trim()) throw new HttpError("Episode ID is required.", 422);

  let youtubeVideoId: string | null = null;
  if (reconciliation.action === "attach-video-id") {
    youtubeVideoId = reconciliation.youtubeVideoId.trim();
    if (!/^[A-Za-z0-9_-]{11}$/.test(youtubeVideoId)) {
      throw new HttpError("YouTube video ID must be 11 letters, numbers, underscores or hyphens.", 422);
    }
  } else if (reconciliation.confirmation !== CONFIRM_UPLOAD_NOT_ACCEPTED) {
    throw new HttpError("Explicit confirmation that YouTube has no video is required before retry is unlocked.", 422);
  }

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Episode" WHERE id = ${episodeId} FOR UPDATE`;
    const publication = await tx.randomRoomsPublication.findUnique({ where: { episodeId } });
    if (!publication) throw new HttpError("Publication not found.", 404);
    if (publication.status !== "UPLOADING" || publication.youtubeVideoId) {
      throw new HttpError("Only an UPLOADING publication without a YouTube video ID can be reconciled.", 409);
    }

    if (youtubeVideoId) {
      const duplicate = await tx.randomRoomsPublication.findFirst({ where: { youtubeVideoId } });
      if (duplicate) {
        throw new HttpError("That YouTube video ID is already attached to another publication.", 409);
      }
      const updated = await tx.randomRoomsPublication.update({
        where: { id: publication.id },
        data: {
          status: "UPLOADED",
          youtubeVideoId,
          youtubeUrl: `https://www.youtube.com/watch?v=${youtubeVideoId}`,
          errorMessage: null,
          lastSyncAt: new Date(),
        },
      });
      await tx.episode.update({ where: { id: episodeId }, data: { status: "UPLOADED" } });
      return updated;
    }

    return tx.randomRoomsPublication.update({
      where: { id: publication.id },
      data: {
        status: "DRAFT",
        errorMessage: "Operator confirmed YouTube has no video for this attempt. A new upload may be submitted.",
      },
    });
  });
}
