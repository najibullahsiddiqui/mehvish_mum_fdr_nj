import { expect, it, vi } from "vitest";
import { publishEpisodeToYouTube, savePublicationDraft } from "./release-service";
import { reapStaleGenerationJobs, syncDueExternalJobs } from "./job-runner";

const db = vi.hoisted(() => ({
  due: vi.fn().mockResolvedValue([]), update: vi.fn(), reap: vi.fn(), upload: vi.fn(), publication: vi.fn(),
  lock: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/lib/prisma", () => ({ prisma: {
  generationJob: { findMany: db.due, updateMany: db.reap },
  episode: { findUnique: async () => ({
    id: "episode", title: "Episode", language: "en", status: "APPROVED", series: { name: "show" },
    mediaAssets: [{ id: "final", status: "APPROVED", localPath: "fixture.mp4" }],
  }) },
  randomRoomsPublication: { findUnique: db.publication, updateMany: db.update },
  $transaction: async (callback: (tx: { $queryRaw: typeof db.lock; randomRoomsPublication: { updateMany: typeof db.update } }) => unknown) =>
    callback({ $queryRaw: db.lock, randomRoomsPublication: { updateMany: db.update } }),
  randomRoomsAnalyticsSnapshot: { findFirst: async () => null },
} }));
vi.mock("@/lib/render/service", () => ({ resolveLocalMediaAsset: async () => ({ path: "fixture.mp4" }) }));
vi.mock("@/lib/youtube/client", () => ({ YouTubeClient: class { uploadVideo = db.upload; } }));

it("keeps stale submissions active and limits lease failures to local TTS and rendering", async () => {
  db.reap.mockResolvedValue({ count: 1 });
  await reapStaleGenerationJobs();
  expect(db.reap.mock.calls[0][0]).toMatchObject({
    where: { status: "SUBMITTING", providerJobId: null },
    data: { status: "SUBMITTING", errorCode: "SUBMISSION_UNCERTAIN", leaseUntil: null },
  });
  expect(db.reap.mock.calls[1][0].where.provider).toEqual({ in: ["local-ffmpeg", "openvino-local"] });
  expect(db.reap.mock.calls[1][0].data).toMatchObject({ status: "FAILED", errorCode: "LEASE_EXPIRED" });
  expect(db.reap.mock.calls[2][0].where.provider).toBe("local-tts");
  expect(db.reap.mock.calls[2][0].data).toMatchObject({ status: "SUBMITTING", errorCode: "SUBMISSION_UNCERTAIN", completedAt: null });
});

it("refuses disabled publication without claiming an upload", async () => {
  vi.stubEnv("YOUTUBE_PUBLISH_ENABLED", "false");
  await expect(publishEpisodeToYouTube("episode")).rejects.toThrow(/disabled/);
  expect(db.update).not.toHaveBeenCalled();
  expect(db.upload).not.toHaveBeenCalled();
});

it("permits one concurrent upload and locks retries and edits after a lost response", async () => {
  vi.stubEnv("YOUTUBE_PUBLISH_ENABLED", "true");
  for (const key of ["CLIENT_ID","CLIENT_SECRET","REFRESH_TOKEN"]) vi.stubEnv("YOUTUBE_"+key,"fixture");
  let status = "DRAFT";
  db.publication.mockImplementation(() => ({ id: "p", status, hashtags: [], updatedAt: new Date(0) }));
  db.update.mockImplementation(({ where, data }) => {
    if (where.status !== status) return { count: 0 };
    status = data.status ?? status;
    return { count: 1 };
  });
  db.upload.mockImplementation(async (_, dispatch) => {
    dispatch();
    throw new Error("lost response");
  });
  const results = await Promise.allSettled([publishEpisodeToYouTube("episode"), publishEpisodeToYouTube("episode")]);
  expect(results.map(r => r.status)).toEqual(["rejected","rejected"]);
  expect(db.update.mock.calls[0][0].where).toMatchObject({
    status: "DRAFT", finalAssetId: "final", youtubeVideoId: null, updatedAt: new Date(0),
    finalAsset: { episodeId: "episode", assetType: "FINAL_VIDEO", status: "APPROVED" },
  });
  expect(status).toBe("UPLOADING");
  await expect(publishEpisodeToYouTube("episode")).rejects.toThrow(/Reconcile/);
  await expect(savePublicationDraft({episodeId:"episode"})).rejects.toThrow(/locked/);
  expect(db.upload).toHaveBeenCalledTimes(1);
});

it("returns to draft if preparation fails before video dispatch", async () => {
  vi.stubEnv("YOUTUBE_PUBLISH_ENABLED", "true");
  for (const key of ["CLIENT_ID","CLIENT_SECRET","REFRESH_TOKEN"]) vi.stubEnv("YOUTUBE_"+key,"fixture");
  db.publication.mockResolvedValue({ id:"p", status:"DRAFT", hashtags:[] });
  db.update.mockResolvedValue({ count:1 });
  db.upload.mockRejectedValue(new Error("OAuth failure"));
  await expect(publishEpisodeToYouTube("episode")).rejects.toThrow(/OAuth/);
  expect(db.update.mock.lastCall?.[0].data.status).toBe("DRAFT");
});

it("excludes leased jobs before limiting the sweep and includes legacy unknown jobs", async () => {
  vi.stubEnv("COMFYUI_ENABLED", "true");
  const now = new Date();
  await syncDueExternalJobs(now);
  expect(db.due.mock.calls[0][0]).toMatchObject({
    where: {
      status: { in: expect.arrayContaining(["UNKNOWN"]) },
      AND: expect.arrayContaining([{ OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }] }]),
    },
    take: 20,
  });
});
