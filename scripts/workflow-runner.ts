import "../src/lib/env/load-local-env";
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

console.log(`[workflow-runner] started; worker=${workerId}; interval=${intervalMs}ms`);
void tick();
const timer = setInterval(() => void tick(), intervalMs);

function shutdown() {
  clearInterval(timer);
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
