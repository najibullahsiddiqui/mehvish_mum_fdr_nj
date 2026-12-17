import { expect, it, vi } from "vitest";
import type { QualityReport } from "@/lib/quality/gates";

const db = vi.hoisted(() => ({
  findProject: vi.fn(),
  findChannel: vi.fn(),
  createPack: vi.fn(),
  updateProject: vi.fn(),
  generate: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    videoProject: {
      findUnique: db.findProject,
      update: db.updateProject,
    },
    channelProfile: {
      findUnique: db.findChannel,
    },
    uploadPack: {
      create: db.createPack,
    },
  },
}));

vi.mock("@/lib/ai/generation-runner", () => ({
  runLoggedJsonGeneration: db.generate,
}));

vi.mock("@/lib/channels/policy-store", () => ({
  loadChannelPromptContext: async () => "",
}));

function clean(): QualityReport {
  return {
    mediaCorrupt: false,
    mediaMissing: false,
    format: "short",
    aspectRatio: "9:16",
    clipped: false,
    captionsRequired: true,
    captionsPresent: true,
    rights: "licensed",
    claims: [{ evidenceId: "evidence-1" }],
    revisionId: "rev-1",
    approvedRevisionId: "rev-1",
    repairAttempts: 0,
  };
}

function post(body: unknown) {
  return new Request("http://localhost/api/generate/upload-pack", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function resetMocks() {
  db.findProject.mockReset();
  db.findChannel.mockReset();
  db.createPack.mockReset();
  db.updateProject.mockReset();
  db.generate.mockReset();
}

it("refuses upload_pack when the quality report is missing", async () => {
  const { POST } = await import("./route");
  resetMocks();

  const response = await POST(
    post({
      channelId: "ch1",
      projectId: "p1",
    }),
  );

  expect(response.status).toBe(422);
  expect(db.generate).not.toHaveBeenCalled();
  expect(db.createPack).not.toHaveBeenCalled();
  expect(db.updateProject).not.toHaveBeenCalled();
  const payload = (await response.json()) as { ok: boolean; error: string };
  expect(payload.ok).toBe(false);
  expect(payload.error.length).toBeGreaterThan(0);
});

it("refuses upload_pack when evaluateQuality fails", async () => {
  const { POST } = await import("./route");
  resetMocks();

  const response = await POST(
    post({
      channelId: "ch1",
      projectId: "p1",
      quality: { ...clean(), mediaCorrupt: true },
    }),
  );

  expect(response.status).toBe(422);
  expect(db.generate).not.toHaveBeenCalled();
  expect(db.createPack).not.toHaveBeenCalled();
  expect(db.updateProject).not.toHaveBeenCalled();
  const payload = (await response.json()) as { ok: boolean; error: string };
  expect(payload.ok).toBe(false);
  expect(payload.error).toMatch(/corrupt/i);
});
