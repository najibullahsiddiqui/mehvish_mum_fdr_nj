import "../src/lib/env/load-local-env";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "../src/lib/prisma";
import { retryProduceWorkflow } from "../src/lib/workflow/executor";

const runId = "cmxs3e62n0001estkbkwbacnu";

const run = await prisma.workflowRun.findUnique({ where: { id: runId } });
if (!run) throw new Error("Workflow not found.");
const retried = await retryProduceWorkflow(run.channelId, run.id);
const worker = spawn(process.execPath, ["--env-file=.env", "--import", "tsx", "scripts/workflow-runner.ts"], {
  env: { ...process.env, WORKFLOW_WORKER_ID: "recovery-retry", WORKFLOW_RUNNER_INTERVAL_MS: "1500" },
  stdio: "ignore",
  windowsHide: true,
});

const started = Date.now();
let finished = retried;
while (Date.now() - started < 12 * 60_000) {
  const current = await prisma.workflowRun.findUnique({ where: { id: run.id }, include: { steps: true } });
  if (current && (current.status === "COMPLETED" || current.status === "FAILED")) {
    finished = current;
    break;
  }
  await new Promise((resolve) => setTimeout(resolve, 1500));
}
worker.kill();

const projectId = run.projectId;
const evidence = {
  runId,
  status: finished.status,
  steps: "steps" in finished && Array.isArray(finished.steps)
    ? finished.steps.map((step: { name: string; status: string }) => ({ name: step.name, status: step.status }))
    : [],
  scripts: await prisma.scriptVersion.count({ where: { projectId: projectId || "" } }),
  renders: await prisma.projectRender.count({ where: { projectId: projectId || "" } }),
  briefs: await prisma.researchBrief.count({ where: { projectId: projectId || "" } }),
  packs: await prisma.uploadPack.count({ where: { projectId: projectId || "" } }),
  handoffs: await prisma.exportHandoff.count({ where: { projectId: projectId || "" } }),
};
const outDir = path.resolve("outputs", "verification");
await mkdir(outDir, { recursive: true });
await writeFile(path.join(outDir, "workflow-recovery.json"), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify(evidence, null, 2));
if (finished.status !== "COMPLETED" || evidence.scripts !== 1 || evidence.renders !== 1) process.exit(1);
await prisma.$disconnect();
