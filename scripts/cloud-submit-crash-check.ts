import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { prisma } from "../src/lib/prisma";
import { reapStaleGenerationJobs } from "../src/lib/random-rooms/job-runner";
import { submitShotImageJob, submitShotVideoJob, synthesizeDialogueVoice } from "../src/lib/random-rooms/production-service";
import { CONFIRM_PROVIDER_HAS_NO_ACCEPTED_JOB, reconcileUncertainGenerationJob } from "../src/lib/random-rooms/generation-reconciliation";
import { episodeMediaDirectory } from "../src/lib/media/storage";

assert.equal(process.env.DATABASE_URL, "postgresql://postgres:postgres@127.0.0.1:55432/cp2_sql");
process.env.MEDIA_GENERATION_PROVIDER = "comfyui";
process.env.COMFYUI_ENABLED = "false";

const scene = await prisma.scene.findFirstOrThrow({
  where: { episode: { title: { startsWith: "Foundation smoke " } } },
  include: { episode: { include: { series: true } } },
});
const shot = await prisma.shot.create({
  data: {
    sceneId: scene.id,
    shotNumber: 9901,
    shotType: "CRASH_RECOVERY_FIXTURE",
    cameraFraming: "medium",
    cameraMovement: "static",
    actionDescription: "Crash boundary fixture only",
    visualDescription: "Synthetic isolated test frame",
    imagePrompt: "Synthetic crash recovery fixture; do not generate real media",
    videoPrompt: "Synthetic crash recovery fixture",
    emotion: "neutral",
  },
});
const tempRoot = await mkdtemp(join(tmpdir(), "cp2-submit-crash-"));
const workflowPath = join(tempRoot, "workflow.json");
await writeFile(workflowPath, JSON.stringify({}));

let acceptedPromptId = "";
let acceptedCount = 0;
let speechCount = 0;
const server = createServer(async (request, response) => {
  for await (const _chunk of request) { /* consume the local fixture request */ }
  if (request.method === "POST" && request.url === "/prompt") {
    acceptedCount += 1;
    acceptedPromptId = `cp2_crash_${randomUUID().replace(/-/g, "")}`;
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ prompt_id: acceptedPromptId }));
    return;
  }
  if (request.method === "POST" && request.url === "/v1/audio/speech") {
    speechCount += 1;
    response.writeHead(200, { "content-type": "audio/wav" });
    response.end(Buffer.from("RIFF-synthetic-voice"));
    return;
  }
  if (request.method === "POST" && request.url === "/upload/image") {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ name: "fixture.png", subfolder: "input", type: "input" }));
    return;
  }
  response.writeHead(404);
  response.end("not found");
});
let listening = false;
try {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  listening = true;
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const child = spawn(process.execPath, ["--import", "tsx", "scripts/cloud-submit-crash-child.ts"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      CP2_CRASH_TEST_SHOT_ID: shot.id,
      MEDIA_GENERATION_PROVIDER: "comfyui",
      COMFYUI_ENABLED: "true",
      COMFYUI_BASE_URL: baseUrl,
      COMFYUI_IMAGE_WORKFLOW_PATH: workflowPath,
      COMFYUI_REQUEST_TIMEOUT_MS: "5000",
      ALLOW_CLOUD_AI: "false",
      ALLOW_PAID_AI: "false",
      RUNPOD_ENABLED: "false",
      YOUTUBE_PUBLISH_ENABLED: "false",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout?.on("data", chunk => { stdout += String(chunk); });
  child.stderr?.on("data", chunk => { stderr += String(chunk); });
  const exit = await new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(resolve => {
    child.once("exit", (code, signal) => resolve({ code, signal }));
  });
  assert.equal(exit.signal, "SIGKILL", `Child did not die at provider-accepted boundary. exit=${JSON.stringify(exit)} stdout=${stdout} stderr=${stderr}`);
  assert.equal(acceptedCount, 1, "The local provider fixture must accept exactly one submission.");

  let job = await prisma.generationJob.findFirstOrThrow({
    where: { shotId: shot.id, jobType: "IMAGE" },
    orderBy: { createdAt: "desc" },
  });
  assert.equal(job.status, "SUBMITTING");
  assert.equal(job.providerJobId, null);
  assert.equal(job.errorCode, null);

  const reap = await reapStaleGenerationJobs(new Date(job.updatedAt.getTime() + 3 * 60_000));
  assert.equal(reap.staleSubmitting, 1);
  job = await prisma.generationJob.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(job.status, "SUBMITTING");
  assert.equal(job.errorCode, "SUBMISSION_UNCERTAIN");

  await assert.rejects(submitShotImageJob(shot.id, { regenerate: true }), /already active/i);
  assert.equal(acceptedCount, 1, "A crash-recovery retry must not duplicate the accepted provider submission.");

  const recovered = await reconcileUncertainGenerationJob(job.id, {
    action: "attach-provider-id",
    providerJobId: acceptedPromptId,
  });
  assert.equal(recovered.status, "QUEUED");
  assert.equal(recovered.providerJobId, acceptedPromptId);
  assert.equal(recovered.errorCode, null);

  await prisma.generationJob.deleteMany({ where: { shotId: shot.id } });
  const keyframePath = join(tempRoot, "keyframe.png");
  await writeFile(keyframePath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  await prisma.mediaAsset.create({
    data: {
      seriesId: scene.episode.seriesId,
      episodeId: scene.episode.id,
      sceneId: scene.id,
      shotId: shot.id,
      assetType: "IMAGE_KEYFRAME",
      status: "APPROVED",
      localPath: keyframePath,
      mimeType: "image/png",
    },
  });
  const promptsBeforeVideo = acceptedCount;
  const videoChild = spawn(process.execPath, ["--import", "tsx", "scripts/cloud-submit-crash-child.ts"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      CP2_CRASH_TEST_SHOT_ID: shot.id,
      CP2_CRASH_TEST_KIND: "video",
      MEDIA_GENERATION_PROVIDER: "comfyui",
      COMFYUI_ENABLED: "true",
      COMFYUI_BASE_URL: baseUrl,
      COMFYUI_IMAGE_WORKFLOW_PATH: workflowPath,
      COMFYUI_VIDEO_WORKFLOW_PATH: workflowPath,
      COMFYUI_REQUEST_TIMEOUT_MS: "5000",
      ALLOW_CLOUD_AI: "false",
      ALLOW_PAID_AI: "false",
      RUNPOD_ENABLED: "false",
      YOUTUBE_PUBLISH_ENABLED: "false",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let videoStdout = "";
  let videoStderr = "";
  videoChild.stdout?.on("data", chunk => { videoStdout += String(chunk); });
  videoChild.stderr?.on("data", chunk => { videoStderr += String(chunk); });
  const videoExit = await new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(resolve => {
    videoChild.once("exit", (code, signal) => resolve({ code, signal }));
  });
  assert.equal(videoExit.signal, "SIGKILL", `Video child did not die at provider-accepted boundary. exit=${JSON.stringify(videoExit)} stdout=${videoStdout} stderr=${videoStderr}`);
  assert.equal(acceptedCount, promptsBeforeVideo + 1, "The video fixture must accept exactly one additional submission.");

  let videoJob = await prisma.generationJob.findFirstOrThrow({
    where: { shotId: shot.id, jobType: "VIDEO" },
    orderBy: { createdAt: "desc" },
  });
  assert.equal(videoJob.status, "SUBMITTING");
  assert.equal(videoJob.providerJobId, null);
  const videoReap = await reapStaleGenerationJobs(new Date(videoJob.updatedAt.getTime() + 3 * 60_000));
  assert.equal(videoReap.staleSubmitting, 1);
  videoJob = await prisma.generationJob.findUniqueOrThrow({ where: { id: videoJob.id } });
  assert.equal(videoJob.errorCode, "SUBMISSION_UNCERTAIN");
  await assert.rejects(submitShotVideoJob(shot.id, { regenerate: true }), /already active/i);
  assert.equal(acceptedCount, promptsBeforeVideo + 1, "A video crash-recovery retry must not duplicate the accepted provider submission.");

  const dialogue = await prisma.dialogueLine.create({
    data: {
      sceneId: scene.id,
      shotId: shot.id,
      characterId: "random-rooms-character-rex",
      lineNumber: 9901,
      text: "Synthetic voice crash fixture",
      captionText: "Synthetic voice crash fixture",
    },
  });
  const voiceChild = spawn(process.execPath, ["--import", "tsx", "scripts/cloud-submit-crash-child.ts"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      CP2_CRASH_TEST_SHOT_ID: shot.id,
      CP2_CRASH_TEST_DIALOGUE_ID: dialogue.id,
      CP2_CRASH_TEST_KIND: "voice",
      LOCAL_TTS_ENABLED: "true",
      LOCAL_TTS_BASE_URL: baseUrl,
      LOCAL_TTS_SPEECH_PATH: "/v1/audio/speech",
      LOCAL_TTS_TIMEOUT_MS: "5000",
      ALLOW_CLOUD_AI: "false",
      ALLOW_PAID_AI: "false",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let voiceStdout = "";
  let voiceStderr = "";
  voiceChild.stdout?.on("data", chunk => { voiceStdout += String(chunk); });
  voiceChild.stderr?.on("data", chunk => { voiceStderr += String(chunk); });
  const voiceExit = await new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(resolve => {
    voiceChild.once("exit", (code, signal) => resolve({ code, signal }));
  });
  assert.equal(voiceExit.signal, "SIGKILL", `Voice child did not die after the audio file was written. exit=${JSON.stringify(voiceExit)} stdout=${voiceStdout} stderr=${voiceStderr}`);
  assert.equal(speechCount, 1, "The local speech fixture must be called once.");
  let voiceJob = await prisma.generationJob.findFirstOrThrow({
    where: { dialogueLineId: dialogue.id, jobType: "VOICE" },
    orderBy: { createdAt: "desc" },
  });
  assert.equal(voiceJob.status, "RUNNING");
  assert.equal(await prisma.mediaAsset.count({ where: { dialogueLineId: dialogue.id } }), 0);
  const voiceReap = await reapStaleGenerationJobs(new Date(voiceJob.leaseUntil!.getTime() + 1_000));
  assert.equal(voiceReap.expiredLeases, 1);
  voiceJob = await prisma.generationJob.findUniqueOrThrow({ where: { id: voiceJob.id } });
  assert.equal(voiceJob.status, "SUBMITTING");
  assert.equal(voiceJob.errorCode, "SUBMISSION_UNCERTAIN");
  await assert.rejects(synthesizeDialogueVoice(dialogue.id, { regenerate: true }), /already active/i);
  assert.equal(speechCount, 1, "A voice crash-recovery retry must not call the speech service again.");
  const released = await reconcileUncertainGenerationJob(voiceJob.id, {
    action: "confirm-not-submitted",
    confirmation: CONFIRM_PROVIDER_HAS_NO_ACCEPTED_JOB,
  });
  assert.equal(released.status, "FAILED");
  const voiceDir = episodeMediaDirectory(scene.episode.series.slug, scene.episode.code, "voice");
  for (const name of await readdir(voiceDir).catch(() => [])) {
    if (name.includes(voiceJob.id)) await rm(join(voiceDir, name), { force: true });
  }
  await prisma.dialogueLine.delete({ where: { id: dialogue.id } });
  console.log("CP2 F04 process-kill boundary PASS: image, video, and voice children were SIGKILLed after one local acceptance, and retries stayed blocked.");
} finally {
  if (listening) await new Promise<void>(resolve => server.close(() => resolve()));
  await prisma.generationJob.deleteMany({ where: { shotId: shot.id } });
  await prisma.mediaAsset.deleteMany({ where: { shotId: shot.id } });
  await prisma.dialogueLine.deleteMany({ where: { sceneId: scene.id, lineNumber: 9901 } });
  await prisma.shot.delete({ where: { id: shot.id } });
  await rm(tempRoot, { recursive: true, force: true });
  await prisma.$disconnect();
}
