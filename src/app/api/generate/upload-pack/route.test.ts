import { expect, it, vi } from "vitest";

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

function post(body: unknown) {
  return new Request("http://localhost/api/generate/upload-pack", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

it("lets the upload pack UI generate without a client quality report", async () => {
  const { POST } = await import("./route");
  db.findProject.mockResolvedValue({
    id: "p1",
    channelId: "ch1",
    ideaId: null,
    topic: "Topic",
    pillar: "General",
    videoType: "short",
    targetLength: "30 seconds",
    language: "en",
    status: "scripting",
    notes: null,
    researchBriefs: [],
    scripts: [],
    thumbnailPacks: [],
    uploadPacks: [],
    performanceEntries: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  db.findChannel.mockResolvedValue(null);
  db.generate.mockResolvedValue({
    data: {
      titleOptions: ["a", "b", "c", "d", "e"],
      finalTitle: "Title",
      description: "Description",
      tags: ["1", "2", "3", "4", "5", "6", "7", "8"],
      hashtags: ["#a", "#b", "#c"],
      chapters: ["one", "two", "three"],
      pinnedComment: "Pin",
      communityPost: "Post",
      shortsCutdownIdeas: ["cut"],
      uploadChecklist: ["check"],
    },
  });
  db.createPack.mockResolvedValue({
    id: "pack-1",
    projectId: "p1",
    titleOptions: ["a"],
    finalTitle: "Title",
    description: "Description",
    tags: [],
    hashtags: [],
    chapters: [],
    pinnedComment: "",
    communityPost: "",
    shortsCutdownIdeas: [],
    uploadChecklist: [],
    rawOutput: null,
    createdAt: new Date(),
  });
  db.updateProject.mockResolvedValue({});

  const response = await POST(post({ channelId: "ch1", projectId: "p1" }));
  expect(response.status).toBe(200);
  expect(db.generate).toHaveBeenCalled();
  expect(db.createPack).toHaveBeenCalled();
});
