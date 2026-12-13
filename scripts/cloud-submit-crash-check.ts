import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { prisma } from "../src/lib/prisma";
import { reapStaleGenerationJobs } from "../src/lib/random-rooms/job-runner";
import { submitShotImageJob } from "../src/lib/random-rooms/production-service";
import { reconcileUncertainGenerationJob } from "../src/lib/random-rooms/generation-reconciliation";

assert.equal(process.env.DATABASE_URL, "postgresql://postgres:postgres@127.0.0.1:55432/cp2_sql");
process.env.MEDIA_GENERATION_PROVIDER = "comfyui";
process.env.COMFYUI_ENABLED = "false";

const scene = await prisma.scene.findFirstOrThrow({
  where: { episode: { title: { startsWith: "Foundation smoke " } } },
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
const server = createServer(async (request, response) => {
  for await (const _chunk of request) { /* consume the local fixture request */ }
  if (request.method === "POST" && request.url === "/prompt") {
    acceptedCount += 1;
    acceptedPromptId = `cp2_crash_${randomUUID().replace(/-/g, "")}`;
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ prompt_id: acceptedPromptId }));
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
  console.log("CP2 F04 process-kill boundary PASS: provider accepted once, child was SIGKILLed before DB ID persistence, stale reaper quarantined, retry blocked, operator reconciliation attached the known remote ID.");
} finally {
  if (listening) await new Promise<void>(resolve => server.close(() => resolve()));
  await prisma.generationJob.deleteMany({ where: { shotId: shot.id } });
  await prisma.shot.delete({ where: { id: shot.id } });
  await rm(tempRoot, { recursive: true, force: true });
  await prisma.$disconnect();
}
