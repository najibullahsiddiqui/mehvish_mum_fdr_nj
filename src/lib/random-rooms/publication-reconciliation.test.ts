import { beforeEach, expect, it, vi } from "vitest";
import {
  CONFIRM_UPLOAD_NOT_ACCEPTED,
  reconcileUncertainPublication,
} from "./publication-reconciliation";

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  findUnique: vi.fn(),
  findFirst: vi.fn(),
  update: vi.fn(),
  episodeUpdate: vi.fn(),
  transaction: vi.fn(),
}));
const publication = {
  id: "pub-1",
  episodeId: "episode-1",
  status: "UPLOADING",
  youtubeVideoId: null,
};

vi.mock("@/lib/prisma", () => ({
  prisma: { $transaction: mocks.transaction },
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.transaction.mockImplementation(async (work: (tx: unknown) => unknown) => work({
    $queryRaw: mocks.query,
    randomRoomsPublication: {
      findUnique: mocks.findUnique,
      findFirst: mocks.findFirst,
      update: mocks.update,
    },
    episode: { update: mocks.episodeUpdate },
  }));
  mocks.findUnique.mockResolvedValue(publication);
  mocks.findFirst.mockResolvedValue(null);
  mocks.update.mockImplementation(({ data }: { data: Record<string, unknown> }) => ({ ...publication, ...data }));
});

it("attaches a known YouTube ID without calling YouTube", async () => {
  const result = await reconcileUncertainPublication(publication.episodeId, {
    action: "attach-video-id",
    youtubeVideoId: "abcdefghijk",
  });
  expect(mocks.query).toHaveBeenCalledTimes(1);
  expect(mocks.findFirst).toHaveBeenCalledWith({ where: { youtubeVideoId: "abcdefghijk" } });
  expect(mocks.episodeUpdate).toHaveBeenCalledWith({
    where: { id: publication.episodeId },
    data: { status: "UPLOADED" },
  });
  expect(result).toMatchObject({
    status: "UPLOADED",
    youtubeVideoId: "abcdefghijk",
    youtubeUrl: "https://www.youtube.com/watch?v=abcdefghijk",
    errorMessage: null,
  });
});

it("rejects a duplicate YouTube ID and a malformed ID", async () => {
  await expect(reconcileUncertainPublication(publication.episodeId, {
    action: "attach-video-id",
    youtubeVideoId: "short",
  })).rejects.toThrow(/11 letters/i);
  mocks.findFirst.mockResolvedValue({ id: "other" });
  await expect(reconcileUncertainPublication(publication.episodeId, {
    action: "attach-video-id",
    youtubeVideoId: "abcdefghijk",
  })).rejects.toThrow(/already attached/i);
  expect(mocks.update).not.toHaveBeenCalled();
});

it("returns the publication to DRAFT only with the explicit no-video confirmation", async () => {
  await expect(reconcileUncertainPublication(publication.episodeId, {
    action: "confirm-not-uploaded",
    confirmation: "yes",
  })).rejects.toThrow(/explicit confirmation/i);
  const result = await reconcileUncertainPublication(publication.episodeId, {
    action: "confirm-not-uploaded",
    confirmation: CONFIRM_UPLOAD_NOT_ACCEPTED,
  });
  expect(result).toMatchObject({ status: "DRAFT" });
  expect(mocks.episodeUpdate).not.toHaveBeenCalled();
});
