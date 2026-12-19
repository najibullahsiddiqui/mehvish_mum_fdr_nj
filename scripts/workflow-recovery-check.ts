import "../src/lib/env/load-local-env";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "../src/lib/prisma";
import { queueProduceWorkflow, retryProduceWorkflow } from "../src/lib/workflow/executor";
import { setWorkflowStatus } from "../src/lib/workflow/store";

function startWorker(id: string) {
  return spawn(process.execPath, ["--env-file=.env", "--import", "tsx", "scripts/workflow-runner.ts"], {
    env: { ...process.env, WORKFLOW_WORKER_ID: id, WORKFLOW_RUNNER_INTERVAL_MS: "1500" },
    stdio: "ignore",
    windowsHide: true,
  });
}

async function waitFor(runId: string, predicate: (status: string, step: string | null) => boolean, timeoutMs: number) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const run = await prisma.workflowRun.findUnique({ where: { id: runId } });
    if (run && predicate(run.status, run.currentStep)) return run;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Timed out waiting for workflow ${runId}.`);
}

async function main() {
  const channel = await prisma.channelProfile.findFirst({ orderBy: { createdAt: "asc" } });
  if (!channel) throw new Error("No channel exists.");
  const project = await prisma.videoProject.create({
    data: {
      channelId: channel.id,
      topic: `Workflow recovery ${Date.now()}`,
      pillar: "Local verification",
      videoType: "shorts",
      targetLength: "30 seconds",
      language: "en",
      status: "planning",
      notes: "Disposable workflow recovery project.",
    },
  });

  const run = await queueProduceWorkflow(channel.id, project.id, "autonomous");
  let worker: ChildProcess | null = startWorker("recovery-a");
  await waitFor(run.id, (status, step) => status === "RUNNING" || Boolean(step), 60_000);
  worker.kill();
  worker = null;
  await new Promise((resolve) => setTimeout(resolve, 35_000));
  const interrupted = await prisma.workflowRun.findUnique({ where: { id: run.id }, include: { steps: true } });
  worker = startWorker("recovery-b");
  const finished = await waitFor(run.id, (status) => status === "COMPLETED" || status === "FAILED", 12 * 60_000);
  worker.kill();

  const scripts = await prisma.scriptVersion.count({ where: { projectId: project.id } });
  const renders = await prisma.projectRender.count({ where: { projectId: project.id } });
  const briefs = await prisma.researchBrief.count({ where: { projectId: project.id } });
  const packs = await prisma.uploadPack.count({ where: { projectId: project.id } });
  const handoffs = await prisma.exportHandoff.count({ where: { projectId: project.id } });

  const pauseProject = await prisma.videoProject.create({
    data: {
      channelId: channel.id,
      topic: `Workflow pause ${Date.now()}`,
      pillar: "Local verification",
      videoType: "shorts",
      targetLength: "30 seconds",
      language: "en",
      status: "planning",
    },
  });
  const pauseRun = await queueProduceWorkflow(channel.id, pauseProject.id, "autonomous");
  await setWorkflowStatus(channel.id, pauseRun.id, "PAUSED");
  const paused = await prisma.workflowRun.findUnique({ where: { id: pauseRun.id } });
  await setWorkflowStatus(channel.id, pauseRun.id, "QUEUED");
  const resumed = await prisma.workflowRun.findUnique({ where: { id: pauseRun.id } });
  await prisma.workflowRun.update({ where: { id: pauseRun.id }, data: { cancelRequested: true, status: "FAILED", failureReason: "Cancelled by owner." } });
  const cancelled = await prisma.workflowRun.findUnique({ where: { id: pauseRun.id } });
  const retried = await retryProduceWorkflow(channel.id, pauseRun.id);

  const evidence = {
    runId: run.id,
    interruptedStatus: interrupted?.status,
    interruptedSteps: interrupted?.steps.map((step) => ({ name: step.name, status: step.status })),
    finalStatus: finished.status,
    scripts,
    renders,
    briefs,
    packs,
    handoffs,
    pause: paused?.status,
    resume: resumed?.status,
    cancel: cancelled?.status,
    retry: retried.status,
    duplicateSafe: scripts <= 1 && renders <= 1 && briefs <= 1 && packs <= 1 && handoffs <= 1,
  };
  const outDir = path.resolve("outputs", "verification");
  await mkdir(outDir, { recursive: true });
  await writeFile(path.join(outDir, "workflow-recovery.json"), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(JSON.stringify(evidence, null, 2));
  if (finished.status !== "COMPLETED" || !evidence.duplicateSafe) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
}).finally(async () => {
  await prisma.$disconnect();
});
