import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { reviewFinalVideo } from "./pipeline-service";
import { publishEpisodeToYouTube, savePublicationDraft } from "./release-service";

// Explicitly restrict database mutation to the disposable CI service.
function isolatedDatabase(url: string | undefined) {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
    return (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") && (database === "cp2_sql" || (process.env.GITHUB_ACTIONS === "true" && database === "creatorpilot"));
  } catch {
    return false;
  }
}
const isolated = isolatedDatabase(process.env.DATABASE_URL);
const mock = vi.hoisted(() => ({ upload: vi.fn() }));
vi.mock("@/lib/render/service", () => ({
  resolveLocalMediaAsset: async () => ({ path: "offline-fixture.mp4" }),
}));
vi.mock("@/lib/youtube/client", () => ({
  YouTubeClient: class { uploadVideo = mock.upload; },
}));

describe.skipIf(!isolated)("final review and release claim with PostgreSQL", () => {
  let seriesId: string;
  let episodeId: string;
  let assetId: string;

  beforeEach(async () => {
    mock.upload.mockReset();
    vi.stubEnv("YOUTUBE_PUBLISH_ENABLED", "true");
    for (const key of ["CLIENT_ID", "CLIENT_SECRET", "REFRESH_TOKEN"]) {
      vi.stubEnv("YOUTUBE_" + key, "offline-fixture");
    }
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("Network forbidden"); }));
    const series = await prisma.randomRoomsSeries.create({ data: { slug: "release-race-" + randomUUID() } });
    seriesId = series.id;
    const episode = await prisma.episode.create({
      data: { seriesId, code: "fixture", title: "Offline release", premise: "Test", episodeNumber: 1, status: "REVIEW" },
    });
    episodeId = episode.id;
    const asset = await prisma.mediaAsset.create({
      data: { seriesId, episodeId, assetType: "FINAL_VIDEO", status: "READY", localPath: "offline-fixture.mp4" },
    });
    assetId = asset.id;
    await reviewFinalVideo(assetId, "approve");
    await savePublicationDraft({ episodeId });
  });

  afterEach(async () => {
    try {
      if (seriesId) {
        await prisma.randomRoomsPublication.deleteMany({ where: { seriesId } });
        await prisma.randomRoomsSeries.deleteMany({ where: { id: seriesId } });
      }
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });

  it("blocks a later upload after final approval is rejected", async () => {
    await reviewFinalVideo(assetId, "reject");
    await expect(publishEpisodeToYouTube(episodeId)).rejects.toThrow(/approve the final/i);
    expect(mock.upload).not.toHaveBeenCalled();
    expect((await prisma.randomRoomsPublication.findUniqueOrThrow({ where: { episodeId } })).status).toBe("DRAFT");
  });

  it("allows exactly one outcome for competing upload and rejection", async () => {
    mock.upload.mockImplementation(async (_, dispatch: () => void) => {
      dispatch();
      return { videoId: "offline-" + randomUUID(), url: "https://example.invalid/offline" };
    });
    const results = await Promise.allSettled([
      publishEpisodeToYouTube(episodeId), reviewFinalVideo(assetId, "reject"),
    ]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const publication = await prisma.randomRoomsPublication.findUniqueOrThrow({ where: { episodeId } });
    const asset = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: assetId } });
    const episode = await prisma.episode.findUniqueOrThrow({ where: { id: episodeId } });
    if (publication.youtubeVideoId) {
      expect(mock.upload).toHaveBeenCalledTimes(1);
      expect(asset.status).toBe("APPROVED");
      expect(episode.status).toBe("UPLOADED");
      await expect(reviewFinalVideo(assetId, "reject")).rejects.toThrow(/locked/i);
    } else {
      expect(mock.upload).not.toHaveBeenCalled();
      expect(publication.status).toBe("DRAFT");
      expect(asset.status).toBe("REJECTED");
      expect(episode.status).toBe("REVIEW");
    }
  });

  it("retains the approved revision when a dispatched upload has an unknown outcome", async () => {
    mock.upload.mockImplementation(async (_, dispatch: () => void) => {
      dispatch();
      throw new Error("lost response");
    });
    await expect(publishEpisodeToYouTube(episodeId)).rejects.toThrow(/lost response/);
    await expect(reviewFinalVideo(assetId, "reject")).rejects.toThrow(/locked/i);
    expect((await prisma.mediaAsset.findUniqueOrThrow({ where: { id: assetId } })).status).toBe("APPROVED");
    expect((await prisma.randomRoomsPublication.findUniqueOrThrow({ where: { episodeId } })).status).toBe("UPLOADING");
    expect(mock.upload).toHaveBeenCalledTimes(1);
  });
});
