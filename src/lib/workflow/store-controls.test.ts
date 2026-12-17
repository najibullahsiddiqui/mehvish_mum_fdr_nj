import { beforeEach, expect, it, vi } from "vitest";
import {
  beginWorkflowExecution,
  claimWorkflow,
  completeWorkflow,
  readChannelBudget,
  reserveChannelCost,
  runClaimedWorkflow,
  setWorkflowStatus,
  startPaidEffect,
} from "@/lib/workflow/store";

type Run = {
  id: string;
  channelId: string;
  kind: string;
  status: string;
  leaseOwner: string | null;
  leaseUntil: Date | null;
  fence: number;
  outcome: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type Budget = { channelId: string; capMinor: number; reservedMinor: number };

const memory = vi.hoisted(() => {
  const state = {
    channels: new Set<string>(["channel-a"]),
    runs: [] as Run[],
    budgets: new Map<string, Budget>(),
    readers: 0,
    releaseReads: () => {},
    readsOpen: Promise.resolve() as Promise<void>,
  };

  function copyRun(run: Run): Run {
    return {
      ...run,
      createdAt: new Date(run.createdAt),
      updatedAt: new Date(run.updatedAt),
      leaseUntil: run.leaseUntil ? new Date(run.leaseUntil) : null,
    };
  }

  function statusMatches(run: Run, status: unknown) {
    if (status === undefined) return true;
    if (typeof status === "string") return run.status === status;
    if (status && typeof status === "object" && "in" in status) {
      return (status as { in: string[] }).in.includes(run.status);
    }
    return false;
  }

  function runMatches(run: Run, where: Record<string, unknown>) {
    if (where.id !== undefined && run.id !== where.id) return false;
    if (where.channelId !== undefined && run.channelId !== where.channelId) return false;
    if (!statusMatches(run, where.status)) return false;
    if (where.fence !== undefined && run.fence !== where.fence) return false;
    if (where.leaseOwner !== undefined && run.leaseOwner !== where.leaseOwner) return false;
    if (where.OR) {
      const clauses = where.OR as Array<{ status: string; leaseUntil?: { lte: Date } }>;
      return clauses.some((clause) => {
        if (clause.status !== run.status) return false;
        if (!clause.leaseUntil) return true;
        return run.leaseUntil !== null && run.leaseUntil.getTime() <= clause.leaseUntil.lte.getTime();
      });
    }
    return true;
  }

  const workflowRun = {
    findFirst: async ({ where }: { where: Record<string, unknown> }) => {
      const run = state.runs.find((row) => runMatches(row, where));
      return run ? copyRun(run) : null;
    },
    findUnique: async ({ where }: { where: { id: string } }) => {
      const run = state.runs.find((row) => row.id === where.id);
      return run ? copyRun(run) : null;
    },
    updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Partial<Run> }) => {
      let count = 0;
      state.runs = state.runs.map((run) => {
        if (!runMatches(run, where)) return run;
        count += 1;
        return { ...run, ...data, updatedAt: new Date() };
      });
      return { count };
    },
  };

  return { state, workflowRun };
});

vi.mock("@/lib/prisma", () => ({
  prisma: {
    channelProfile: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        memory.state.channels.has(where.id) ? { id: where.id } : null,
    },
    workflowRun: memory.workflowRun,
    channelBudget: {
      findUnique: async ({ where }: { where: { channelId: string } }) => memory.state.budgets.get(where.channelId) ?? null,
    },
    $transaction: async (work: (tx: {
      workflowRun: typeof memory.workflowRun;
      channelBudget: {
        upsert: (args: { where: { channelId: string }; create: Budget }) => Promise<Budget>;
        updateMany: (args: { where: { channelId: string; reservedMinor: number }; data: { reservedMinor: number } }) => Promise<{ count: number }>;
      };
    }) => Promise<unknown>) => work({
      workflowRun: memory.workflowRun,
      channelBudget: {
        upsert: async ({ where, create }) => {
          const existing = memory.state.budgets.get(where.channelId);
          const snapshot = existing ? { ...existing } : { ...create };
          if (!existing) memory.state.budgets.set(where.channelId, { ...create });
          memory.state.readers += 1;
          if (memory.state.readers >= 2) memory.state.releaseReads();
          await memory.state.readsOpen;
          return snapshot;
        },
        updateMany: async ({ where, data }) => {
          const budget = memory.state.budgets.get(where.channelId);
          if (!budget || budget.reservedMinor !== where.reservedMinor) return { count: 0 };
          memory.state.budgets.set(where.channelId, { ...budget, reservedMinor: data.reservedMinor });
          return { count: 1 };
        },
      },
    }),
  },
}));

function queuedRun(): Run {
  const now = new Date("2026-12-18T00:00:00.000Z");
  return {
    id: "run-1",
    channelId: "channel-a",
    kind: "research",
    status: "QUEUED",
    leaseOwner: null,
    leaseUntil: null,
    fence: 0,
    outcome: null,
    createdAt: now,
    updatedAt: now,
  };
}

beforeEach(() => {
  memory.state.channels = new Set(["channel-a"]);
  memory.state.runs = [queuedRun()];
  memory.state.budgets = new Map();
  memory.state.readers = 0;
  memory.state.readsOpen = Promise.resolve();
});

it("pauses a queued run so a worker cannot claim it, then resumes it", async () => {
  const now = new Date("2026-12-18T00:00:00.000Z");
  await setWorkflowStatus("channel-a", "run-1", "PAUSED");
  expect(memory.state.runs[0]?.status).toBe("PAUSED");
  expect(await claimWorkflow("worker-a", now)).toBeNull();

  await setWorkflowStatus("channel-a", "run-1", "QUEUED");
  const claimed = await claimWorkflow("worker-a", now);
  expect(claimed).toMatchObject({ id: "run-1", status: "RUNNING", leaseOwner: "worker-a", fence: 1 });
});

it("does not execute a claimed run after pause", async () => {
  const now = new Date("2026-12-18T00:00:00.000Z");
  const claimed = await claimWorkflow("worker-a", now);
  await setWorkflowStatus("channel-a", "run-1", "PAUSED");
  expect(await beginWorkflowExecution(claimed!.id, claimed!.fence, "worker-a")).toBeNull();
  expect(memory.state.runs[0]?.status).toBe("PAUSED");
});

it("holds an unknown outcome and does not reclaim it", async () => {
  const now = new Date("2026-12-18T00:00:00.000Z");
  const claimed = await claimWorkflow("worker-a", now);
  const fence = await beginWorkflowExecution(claimed!.id, claimed!.fence, "worker-a");
  const finished = await completeWorkflow(claimed!.id, fence!, "worker-a", "unknown");
  expect(finished).toMatchObject({ status: "UNKNOWN", outcome: "unknown" });
  expect(await claimWorkflow("worker-b", new Date(now.getTime() + 60_000))).toBeNull();
  expect(memory.state.runs[0]?.status).toBe("UNKNOWN");
});

it("records an unknown outcome when execute throws", async () => {
  const now = new Date("2026-12-18T00:00:00.000Z");
  const finished = await runClaimedWorkflow("worker-a", now, async () => {
    throw new Error("lost response");
  });
  expect(finished).toMatchObject({ status: "UNKNOWN", outcome: "unknown" });
  expect(await claimWorkflow("worker-b", new Date(now.getTime() + 60_000))).toBeNull();
});

it("keeps the default budget cap at zero and does not start paid work", async () => {
  expect(await readChannelBudget("channel-a")).toEqual({ capMinor: 0, reservedMinor: 0 });
  let started = 0;
  await expect(startPaidEffect("channel-a", 1, async () => {
    started += 1;
  })).rejects.toThrow(/cap/);
  expect(started).toBe(0);
  expect(await readChannelBudget("channel-a")).toEqual({ capMinor: 0, reservedMinor: 0 });
});

it("does not execute paid work when the default cap is zero", async () => {
  const now = new Date("2026-12-18T00:00:00.000Z");
  let executions = 0;
  await expect(runClaimedWorkflow("worker-a", now, async () => {
    executions += 1;
    return "known";
  }, 1)).rejects.toThrow(/cap/);
  expect(executions).toBe(0);
  expect(memory.state.runs[0]?.status).toBe("FAILED");
});

it("lets only one of two concurrent reservations pass a cap of one", async () => {
  memory.state.budgets.set("channel-a", { channelId: "channel-a", capMinor: 1, reservedMinor: 0 });
  memory.state.readers = 0;
  memory.state.readsOpen = new Promise<void>((resolve) => {
    memory.state.releaseReads = resolve;
  });

  const results = await Promise.allSettled([
    reserveChannelCost("channel-a", 1),
    reserveChannelCost("channel-a", 1),
  ]);
  const won = results.filter((result) => result.status === "fulfilled");
  const lost = results.filter((result) => result.status === "rejected");

  expect(won).toHaveLength(1);
  expect(lost).toHaveLength(1);
  expect(memory.state.budgets.get("channel-a")?.reservedMinor).toBe(1);
});
