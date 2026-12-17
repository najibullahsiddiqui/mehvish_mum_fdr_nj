import { expect, it, vi } from "vitest";
import { claimWorkflow, runClaimedWorkflow } from "@/lib/workflow/store";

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
};

type ClaimWhere = {
  OR: Array<{ status: string; leaseUntil?: { lte: Date } }>;
};

const db = vi.hoisted(() => ({
  run: null as Run | null,
  readers: 0,
  releaseReads: () => {},
  readsOpen: Promise.resolve() as Promise<void>,
  attempts: [] as Array<{ fence: number; count: number }>,
}));

function claimable(run: Run, where: ClaimWhere) {
  return where.OR.some((clause) => {
    if (clause.status !== run.status) return false;
    if (!clause.leaseUntil) return true;
    return run.leaseUntil !== null && run.leaseUntil.getTime() <= clause.leaseUntil.lte.getTime();
  });
}

function matchesRun(run: Run | null, where: { id: string; fence?: number; status?: string; leaseOwner?: string }) {
  return !!run && run.id === where.id
    && (where.fence === undefined || run.fence === where.fence)
    && (where.status === undefined || run.status === where.status)
    && (where.leaseOwner === undefined || run.leaseOwner === where.leaseOwner);
}

function snapshot(run: Run) {
  return { ...run, createdAt: new Date(run.createdAt), leaseUntil: run.leaseUntil ? new Date(run.leaseUntil) : null };
}

async function updateMany(args: { where: { id: string; fence?: number; status?: string; leaseOwner?: string }; data: Partial<Run> }) {
  const run = db.run;
  const matches = matchesRun(run, args.where);
  if (matches && run) db.run = { ...run, ...args.data };
  const count = matches ? 1 : 0;
  db.attempts.push({ fence: args.where.fence ?? -1, count });
  return { count };
}

async function findUnique(args: { where: { id: string } }) {
  const run = db.run;
  if (!run || run.id !== args.where.id) return null;
  return snapshot(run);
}

vi.mock("@/lib/prisma", () => ({
  prisma: {
    workflowRun: { updateMany, findUnique },
    $transaction: async (work: (tx: {
      workflowRun: {
        findFirst: (args: { where: ClaimWhere }) => Promise<Run | null>;
        updateMany: typeof updateMany;
        findUnique: typeof findUnique;
      };
    }) => Promise<Run | null>) => work({
      workflowRun: {
        findFirst: async ({ where }) => {
          const run = db.run;
          if (!run || !claimable(run, where)) return null;
          const copy = snapshot(run);
          db.readers += 1;
          if (db.readers >= 2) db.releaseReads();
          await db.readsOpen;
          return copy;
        },
        updateMany,
        findUnique,
      },
    }),
  },
}));

it("gives one queued run to only one of two concurrent claimWorkflow callers", async () => {
  const now = new Date("2026-12-18T00:00:00.000Z");
  db.run = {
    id: "run-1",
    channelId: "channel-a",
    kind: "publish",
    status: "QUEUED",
    leaseOwner: null,
    leaseUntil: null,
    fence: 0,
    outcome: null,
    createdAt: new Date("2026-12-17T00:00:00.000Z"),
  };
  db.readers = 0;
  db.attempts = [];
  db.readsOpen = new Promise<void>((resolve) => {
    db.releaseReads = resolve;
  });

  const claims = await Promise.all([
    claimWorkflow("worker-a", now),
    claimWorkflow("worker-b", now),
  ]);
  const won = claims.filter((claim) => claim !== null);

  expect(won).toHaveLength(1);
  expect(claims).toContain(null);
  expect(won[0]).toMatchObject({
    id: "run-1",
    status: "RUNNING",
    fence: 1,
    outcome: null,
  });
  expect(["worker-a", "worker-b"]).toContain(won[0]?.leaseOwner);
  expect(db.attempts.map((attempt) => attempt.fence)).toEqual([0, 0]);
  expect(db.attempts.map((attempt) => attempt.count).sort()).toEqual([0, 1]);
  expect(db.run).toMatchObject({ fence: 1, leaseOwner: won[0]?.leaseOwner, status: "RUNNING" });
});

it("executes one claimed run on only one of two concurrent workers", async () => {
  const now = new Date("2026-12-18T00:00:00.000Z");
  db.run = {
    id: "run-1",
    channelId: "channel-a",
    kind: "publish",
    status: "QUEUED",
    leaseOwner: null,
    leaseUntil: null,
    fence: 0,
    outcome: null,
    createdAt: new Date("2026-12-17T00:00:00.000Z"),
  };
  db.readers = 0;
  db.attempts = [];
  db.readsOpen = new Promise<void>((resolve) => {
    db.releaseReads = resolve;
  });

  let executions = 0;
  const results = await Promise.all([
    runClaimedWorkflow("worker-a", now, async () => {
      executions += 1;
      return "known";
    }),
    runClaimedWorkflow("worker-b", now, async () => {
      executions += 1;
      return "known";
    }),
  ]);
  const finished = results.filter((result) => result !== null);

  expect(executions).toBe(1);
  expect(finished).toHaveLength(1);
  expect(finished[0]).toMatchObject({ id: "run-1", status: "COMPLETED", outcome: "known", fence: 2 });
  expect(db.run).toMatchObject({ status: "COMPLETED", outcome: "known", fence: 2, leaseOwner: null });
});
