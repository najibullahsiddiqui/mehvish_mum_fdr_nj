import { beforeEach, expect, it, vi } from "vitest";
import { submitShotImageJob, submitShotVideoJob, synthesizeDialogueVoice } from "./production-service";

const mocks = vi.hoisted(() => ({
  shot: vi.fn(), room: vi.fn(), cast: vi.fn(), active: vi.fn(), dialogue: vi.fn(), assetCreate: vi.fn(),
  create: vi.fn(), update: vi.fn(), image: vi.fn(), video: vi.fn(), run: vi.fn(), read: vi.fn(), lock: vi.fn(), mkdir: vi.fn(), atomicWrite: vi.fn(), tts: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: {
  shot: { findUnique: mocks.shot },
  mediaAsset: { findFirst: mocks.room, findMany: mocks.cast, create: mocks.assetCreate },
  dialogueLine: { findUnique: mocks.dialogue },
  generationJob: { findFirst: mocks.active, create: mocks.create, update: mocks.update },
  $transaction: async (input: unknown) => {
    if (typeof input === "function") return input({
      $queryRaw: mocks.lock,
      generationJob: { findFirst: mocks.active, create: mocks.create },
      mediaAsset: { findFirst: mocks.room },
    });
    return Promise.all(input as Promise<unknown>[]);
  },
} }));
vi.mock("node:fs/promises", async (original) => ({
  ...await original<typeof import("node:fs/promises")>(), readFile: mocks.read, mkdir: mocks.mkdir,
}));
vi.mock("@/lib/comfyui/provider", () => ({
  ComfyUiProvider: class { submitImage = mocks.image; submitVideo = mocks.video; },
}));
vi.mock("@/lib/media/atomic-write", () => ({ writeMediaFileAtomically: mocks.atomicWrite }));
vi.mock("@/lib/tts/client", () => ({ LocalTtsClient: class { synthesize = mocks.tts; } }));
vi.mock("@/lib/tts/synthesize", () => ({
  synthesizeLocalSpeech: async (input: { text: string; outputPath: string }) => {
    mocks.tts(input);
    return { bytes: Buffer.from("RIFF"), mimeType: "audio/wav", model: "windows-speech", voice: "Microsoft Zira", provider: "windows-speech" };
  },
}));
vi.mock("@/lib/runpod/client", () => ({
  RunPodClient: class { submit = mocks.run; },
}));

const scene = {
  roomId: "room", episode: { characterAssignments: [] },
  dialogueLines: [{ shotId: "other", characterId: "b" }, { shotId: "s", characterId: "a" }],
};
const shot = { id: "s", imagePrompt: "hello", scene };
const dialogue = {
  id: "line", text: "Hello", lineNumber: 1, emotion: null, deliveryStyle: null,
  characterId: "c", shotId: "s", sceneId: "scene",
  character: { code: "C", voiceProfile: null },
  scene: { episode: { id: "episode", seriesId: "series", code: "EP1", series: { slug: "series" } } },
};
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("MEDIA_GENERATION_PROVIDER", "comfyui");
  vi.stubEnv("COMFYUI_IMAGE_WORKFLOW_PATH", "creatorpilot_qwen_keyframe_v1.api.json");
  mocks.shot.mockResolvedValue(shot);
  mocks.dialogue.mockResolvedValue(dialogue);
  mocks.assetCreate.mockResolvedValue({ id: "asset" });
  mocks.mkdir.mockResolvedValue(undefined);
  mocks.atomicWrite.mockResolvedValue(undefined);
  mocks.tts.mockResolvedValue({ bytes: Buffer.from("audio"), mimeType: "audio/wav", model: "fixture", voice: "fixture" });
  mocks.cast.mockResolvedValue(["a","b"].map(characterId => ({ characterId, id: characterId+"1", localPath: characterId })));
  mocks.room.mockImplementation(({ where }) => where.roomId ? { id: "r1", localPath: "r" } : null);
  mocks.read.mockResolvedValue(Buffer.from("image"));
  mocks.create.mockResolvedValue({ id: "job" });
  mocks.image.mockResolvedValue({ prompt_id: "remote" });
  mocks.run.mockResolvedValue({ id: "remote" });
});

it("uses only the shot speaker and room for Qwen", async () => {
  await submitShotImageJob("s");
  expect(mocks.create.mock.calls[0][0].data.input).toMatchObject({
    task: "reference_image_edit", reference_assets: { character_asset_ids: ["a1"], room_asset_id: "r1" },
  });
  expect(mocks.image.mock.calls[0][1].map((r: {filename:string}) => r.filename)).toEqual(["a","r"]);
});

it("keeps custom uploads and stored references in dialogue order", async () => {
  vi.stubEnv("COMFYUI_IMAGE_WORKFLOW_PATH", "custom.json");
  await submitShotImageJob("s");
  expect(mocks.create.mock.calls[0][0].data.input.reference_assets.character_asset_ids).toEqual(["b1","a1"]);
  expect(mocks.image.mock.calls[0][0]).toMatchObject({ CHARACTER_REFERENCE_COUNT: 2, PROMPT: "hello" });
  expect(mocks.image.mock.calls[0][1]).toMatchObject([
    { filename: "b", variablePrefix: "CHARACTER_REFERENCE_1" },
    { filename: "a", variablePrefix: "CHARACTER_REFERENCE_2" },
    { filename: "r", variablePrefix: "ROOM_REFERENCE" },
  ]);
});

it.each(["room","cast","file","empty"])("rejects missing %s before creating a job", async missing => {
  if (missing === "room") mocks.room.mockResolvedValue(null);
  if (missing === "cast") mocks.shot.mockResolvedValue({ ...shot, scene: { ...scene, dialogueLines: [] } });
  if (missing === "file") mocks.read.mockRejectedValue(new Error("ENOENT"));
  if (missing === "empty") mocks.read.mockResolvedValue(Buffer.alloc(0));
  await expect(submitShotImageJob("s")).rejects.toThrow(/reference/i);
  expect(mocks.create).not.toHaveBeenCalled();
  expect(mocks.image).not.toHaveBeenCalled();
});

it("keeps the original RunPod text payload", async () => {
  vi.stubEnv("MEDIA_GENERATION_PROVIDER","runpod-serverless");
  vi.stubEnv("RUNPOD_ENABLED","true");
  vi.stubEnv("RUNPOD_API_KEY","fixture");
  vi.stubEnv("RUNPOD_IMAGE_ENDPOINT_ID","offline");
  await submitShotImageJob("s");
  expect(mocks.run.mock.calls[0][0].input).toMatchObject({
    task: "text_to_image", prompt: "hello", reference_assets: { character_asset_ids: ["b1","a1"] },
  });
  expect(mocks.read).not.toHaveBeenCalled();
});

it("holds an ambiguous dispatch across regeneration attempts", async () => {
  mocks.image.mockImplementation(async (_, __, dispatch) => {
    dispatch();
    throw new Error("timeout after acceptance");
  });
  await expect(submitShotImageJob("s")).rejects.toThrow(/timeout/);
  const held = mocks.update.mock.calls[0][0].data;
  expect(held).toMatchObject({ status: "SUBMITTING", errorCode: "SUBMISSION_UNCERTAIN", completedAt: null });
  mocks.active.mockImplementation(({where}) => where.status.in.includes(held.status) ? held : null);
  await expect(submitShotImageJob("s", { regenerate:true })).rejects.toThrow(/already active/);
  expect(mocks.image).toHaveBeenCalledTimes(1);
});

it("releases a failed reference upload before prompt dispatch", async () => {
  mocks.image.mockRejectedValue(new Error("reference upload timeout"));
  await expect(submitShotImageJob("s")).rejects.toThrow(/timeout/);
  expect(mocks.update.mock.calls[0][0].data.status).toBe("FAILED");
});


it("blocks image dispatch when a video claim already exists", async () => {
  mocks.active.mockImplementation(({ where }) =>
    Array.isArray(where.jobType?.in) ? { id: "video", status: "RUNNING" } : null);
  await expect(submitShotImageJob("s", { regenerate: true })).rejects.toThrow(/already active/);
  expect(mocks.create).not.toHaveBeenCalled();
  expect(mocks.image).not.toHaveBeenCalled();
  expect(mocks.lock).toHaveBeenCalledTimes(1);
});

it("keeps the previous approved voice file intact when a dialogue is regenerated", async () => {
  mocks.create.mockResolvedValueOnce({ id: "voice-job-1" }).mockResolvedValueOnce({ id: "voice-job-2" });
  await synthesizeDialogueVoice("line");
  await synthesizeDialogueVoice("line", { regenerate: true });
  const outputPaths = mocks.atomicWrite.mock.calls.map(call => call[0] as string);
  expect(outputPaths).toHaveLength(2);
  expect(outputPaths[0]).not.toBe(outputPaths[1]);
  expect(outputPaths[0]).toContain("voice-job-1");
  expect(outputPaths[1]).toContain("voice-job-2");
  expect(mocks.assetCreate.mock.calls.map(call => call[0].data.localPath)).toEqual(outputPaths);
});


it("runs the voice crash hook after the audio file is written and before the asset is recorded", async () => {
  const order: string[] = [];
  mocks.atomicWrite.mockImplementation(async () => { order.push("write"); });
  mocks.assetCreate.mockImplementation(async () => { order.push("asset"); return { id: "asset" }; });
  const written = vi.fn(() => { order.push("hook"); });
  await synthesizeDialogueVoice("line", { afterAudioWritten: written });
  expect(written).toHaveBeenCalledTimes(1);
  expect(order).toEqual(["write", "hook", "asset"]);
});

it("runs the crash-boundary hook after provider acceptance and before recording the provider ID", async () => {
  const accepted = vi.fn();
  await submitShotImageJob("s", { afterProviderAccepted: accepted });
  expect(accepted).toHaveBeenCalledTimes(1);
  expect(accepted).toHaveBeenCalledWith("remote");
  expect(mocks.update.mock.calls[0][0].data).toMatchObject({
    providerJobId: "remote",
    status: "QUEUED",
  });
});

it("runs the video crash hook once after acceptance and before recording the provider ID", async () => {
  mocks.shot.mockResolvedValue({
    ...shot,
    videoPrompt: "move",
    durationSec: 4,
    actionDescription: "walk",
    visualDescription: "room",
    cameraMovement: "static",
    cameraFraming: "medium",
    continuityNotes: "",
    scene: {
      ...scene,
      room: null,
      episode: { id: "episode", seriesId: "series", targetAspectRatio: "9:16", characterAssignments: [] },
    },
  });
  mocks.room.mockResolvedValue({ id: "key", localPath: "key.png", status: "APPROVED", updatedAt: new Date(0) });
  mocks.video.mockResolvedValue({ prompt_id: "remote-video" });
  const accepted = vi.fn();
  await submitShotVideoJob("s", { regenerate: true, afterProviderAccepted: accepted });
  expect(mocks.video).toHaveBeenCalledTimes(1);
  expect(accepted).toHaveBeenCalledTimes(1);
  expect(accepted).toHaveBeenCalledWith("remote-video");
  expect(mocks.update.mock.calls.at(-1)?.[0].data).toMatchObject({
    providerJobId: "remote-video",
    status: "QUEUED",
  });
});
