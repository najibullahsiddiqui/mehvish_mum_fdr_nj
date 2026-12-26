import "../src/lib/env/load-local-env";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { resolveMediaPath } from "../src/lib/media/storage";
import { sweepWorkflowWorker } from "../src/lib/workflow/executor";

const intervalMs = Number(process.env.WORKFLOW_RUNNER_INTERVAL_MS || 4000);
const workerId = process.env.WORKFLOW_WORKER_ID || `workflow-${process.pid}`;
let running = false;

async function tick() {
  if (running) return;
  running = true;
  try {
    const result = await sweepWorkflowWorker(workerId);
    if (result) console.log("[workflow-runner]", JSON.stringify({ id: result.id, status: result.status, step: result.currentStep }));
  } catch (error) {
    console.error("[workflow-runner]", error);
  } finally {
    running = false;
  }
}

// The dashboard reads this to tell whether queued videos will be picked up.
const heartbeat = resolveMediaPath(["studio", "worker.json"]);
async function beat() {
  await mkdir(path.dirname(heartbeat), { recursive: true });
  await writeFile(heartbeat, JSON.stringify({ workerId, at: new Date().toISOString() }));
}
void beat().catch(() => undefined);
setInterval(() => void beat().catch(() => undefined), 10_000);

console.log(`[workflow-runner] started; worker=${workerId}; interval=${intervalMs}ms`);
void tick();
const timer = setInterval(() => void tick(), intervalMs);

function shutdown() {
  clearInterval(timer);
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
