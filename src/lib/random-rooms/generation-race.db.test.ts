import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { submitShotImageJob, submitShotVideoJob, syncGenerationJob } from "./production-service";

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
const mock = vi.hoisted(() => ({ image: vi.fn(), video: vi.fn(), poll: vi.fn(), download: vi.fn() }));
vi.mock("@/lib/comfyui/provider", () => ({
  ComfyUiProvider: class {
    submitImage = mock.image;
    submitVideo = mock.video;
    poll = mock.poll;
    download = mock.download;
  },
}));

describe.skipIf(!isolated)("image and video claim isolation with PostgreSQL", () => {
  let seriesId: string;
  let episodeId: string;
  let sceneId: string;
  let shotId: string;
  let assetId: string;
  let root: string;

  beforeEach(async () => {
    vi.resetAllMocks();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("Network forbidden"); }));
    vi.stubEnv("MEDIA_GENERATION_PROVIDER", "comfyui");
    vi.stubEnv("COMFYUI_IMAGE_WORKFLOW_PATH", "fixture.json");
    vi.stubEnv("COMFYUI_ENABLED", "false");
    root = await mkdtemp(join(tmpdir(), "cp2-claim-"));
    vi.stubEnv("MEDIA_ROOT", root);
    const series = await prisma.randomRoomsSeries.create({ data: { slug: "claim-" + randomUUID() } });
    seriesId = series.id;
    const episode = await prisma.episode.create({
      data: { seriesId, code: "fixture", title: "Claim fixture", premise: "Test", episodeNumber: 1 },
    });
    episodeId = episode.id;
    const scene = await prisma.scene.create({
      data: { episodeId, sceneNumber: 1, title: "Scene", summary: "Test", purpose: "Test", beat: "Test" },
    });
    sceneId = scene.id;
    const shot = await prisma.shot.create({
      data: { sceneId, shotNumber: 1, shotType: "wide", cameraFraming: "wide", cameraMovement: "static",
        actionDescription: "Test", visualDescription: "Test", imagePrompt: "Image", videoPrompt: "Video", emotion: "neutral" },
    });
    shotId = shot.id;
    const localPath = join(root, "fixture.png");
    await writeFile(localPath, Buffer.from("offline fixture"));
    const asset = await prisma.mediaAsset.create({
      data: { seriesId, episodeId, sceneId, shotId, assetType: "IMAGE_KEYFRAME", status: "APPROVED", localPath },
    });
    assetId = asset.id;
    mock.image.mockImplementation(async (_input, _references, dispatch: () => void) => {
      dispatch();
      return { prompt_id: randomUUID() };
    });
    mock.video.mockImplementation(async (input: { onDispatch: () => void }) => {
      input.onDispatch();
      return { prompt_id: randomUUID() };
    });
    mock.poll.mockResolvedValue({
      status: "COMPLETED", output: { filename: "fixture.png", subfolder: "", type: "output" },
      outputs: [], error: null, raw: {},
    });
    mock.download.mockResolvedValue({ bytes: Buffer.from("replacement"), mimeType: "image/png" });
  });

  afterEach(async () => {
    try {
      if (seriesId) await prisma.randomRoomsSeries.deleteMany({ where: { id: seriesId } });
      if (root) await rm(root, { recursive: true, force: true });
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });

  it("allows only one of competing image replacement and video claims to dispatch", async () => {
    const results = await Promise.allSettled([
      submitShotImageJob(shotId, { regenerate: true }),
      submitShotVideoJob(shotId),
    ]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(mock.image.mock.calls.length + mock.video.mock.calls.length).toBe(1);
    expect(await prisma.generationJob.count({ where: { shotId } })).toBe(1);
    expect((await prisma.mediaAsset.findUniqueOrThrow({ where: { id: assetId } })).status).toBe("APPROVED");
  });

  it("holds an already submitted legacy replacement until its competing video settles", async () => {
    const common = { seriesId, episodeId, sceneId, shotId, provider: "comfyui", input: {} };
    const video = await prisma.generationJob.create({
      data: { ...common, jobType: "VIDEO", status: "RUNNING", providerJobId: randomUUID() },
    });
    const image = await prisma.generationJob.create({
      data: { ...common, jobType: "IMAGE", status: "RUNNING", attempt: 2, providerJobId: randomUUID() },
    });
    await expect(syncGenerationJob(image.id)).rejects.toThrow(/replacement is held/i);
    expect((await prisma.mediaAsset.findUniqueOrThrow({ where: { id: assetId } })).status).toBe("APPROVED");
    const held = await prisma.generationJob.findUniqueOrThrow({ where: { id: image.id } });
    expect(held.status).toBe("RUNNING");
    expect(held.leaseUntil).toBeNull();
    expect(await prisma.mediaAsset.count({ where: { shotId } })).toBe(1);
    await prisma.generationJob.update({ where: { id: video.id }, data: { status: "COMPLETED" } });
    const result = await syncGenerationJob(image.id);
    expect(result.asset?.status).toBe("READY");
    expect((await prisma.mediaAsset.findUniqueOrThrow({ where: { id: assetId } })).status).toBe("SUPERSEDED");
    expect((await prisma.generationJob.findUniqueOrThrow({ where: { id: image.id } })).status).toBe("COMPLETED");
    expect(mock.image).not.toHaveBeenCalled();
    expect(mock.video).not.toHaveBeenCalled();
  });
});
