export type WorkflowStatus = "QUEUED" | "RUNNING" | "PAUSED" | "UNKNOWN" | "COMPLETED" | "FAILED";

export type WorkflowSnapshot = {
  id: string;
  channelId: string;
  status: WorkflowStatus;
  leaseOwner: string | null;
  leaseUntil: number | null;
  fence: number;
  outcome: "known" | "unknown" | null;
};

export type BudgetSnapshot = {
  capMinor: number;
  reservedMinor: number;
};

export function claimNext(runs: WorkflowSnapshot[], workerId: string, now: number, leaseMs: number) {
  const index = runs.findIndex((run) =>
    run.status === "QUEUED" || (run.status === "RUNNING" && run.leaseUntil !== null && run.leaseUntil <= now),
  );
  if (index < 0) return { runs, claimed: null as WorkflowSnapshot | null };
  const current = runs[index];
  const claimed: WorkflowSnapshot = {
    ...current,
    status: "RUNNING",
    leaseOwner: workerId,
    leaseUntil: now + leaseMs,
    fence: current.fence + 1,
    outcome: null,
  };
  const next = runs.slice();
  next[index] = claimed;
  return { runs: next, claimed };
}

export function pauseRun(run: WorkflowSnapshot): WorkflowSnapshot {
  if (run.status !== "QUEUED" && run.status !== "RUNNING") return run;
  return { ...run, status: "PAUSED", leaseOwner: null, leaseUntil: null };
}

export function resumeRun(run: WorkflowSnapshot): WorkflowSnapshot {
  if (run.status !== "PAUSED") return run;
  return { ...run, status: "QUEUED", leaseOwner: null, leaseUntil: null };
}

export function finishRun(run: WorkflowSnapshot, fence: number, outcome: "known" | "unknown"): WorkflowSnapshot {
  if (run.fence !== fence || run.status !== "RUNNING") {
    throw new Error("Stale workflow lease.");
  }
  if (outcome === "unknown") {
    return { ...run, status: "UNKNOWN", leaseOwner: null, leaseUntil: null, outcome };
  }
  return { ...run, status: "COMPLETED", leaseOwner: null, leaseUntil: null, outcome };
}

export function reserveCost(budget: BudgetSnapshot, amountMinor: number): BudgetSnapshot {
  if (!Number.isInteger(amountMinor) || amountMinor < 0) {
    throw new Error("Cost must be a non-negative integer.");
  }
  if (budget.reservedMinor + amountMinor > budget.capMinor) {
    throw new Error("Budget cap reached.");
  }
  return { ...budget, reservedMinor: budget.reservedMinor + amountMinor };
}
