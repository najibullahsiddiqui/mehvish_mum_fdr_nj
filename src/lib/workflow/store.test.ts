import { expect, it, vi } from "vitest";
import { claimWorkflow } from "@/lib/workflow/store";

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

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: async (work: (tx: {
      workflowRun: {
        findFirst: (args: { where: ClaimWhere }) => Promise<Run | null>;
        updateMany: (args: { where: { id: string; fence: number; status: string }; data: Partial<Run> }) => Promise<{ count: number }>;
        findUnique: (args: { where: { id: string } }) => Promise<Run | null>;
      };
    }) => Promise<Run | null>) => work({
      workflowRun: {
        findFirst: async ({ where }) => {
          const run = db.run;
          if (!run || !claimable(run, where)) return null;
          const snapshot: Run = { ...run, createdAt: new Date(run.createdAt), leaseUntil: run.leaseUntil ? new Date(run.leaseUntil) : null };
          db.readers += 1;
          if (db.readers >= 2) db.releaseReads();
          await db.readsOpen;
          return snapshot;
        },
        updateMany: async ({ where, data }) => {
          const run = db.run;
          const matches = !!run && run.id === where.id && run.fence === where.fence && run.status === where.status;
          if (matches && run) db.run = { ...run, ...data };
          const count = matches ? 1 : 0;
          db.attempts.push({ fence: where.fence, count });
          return { count };
        },
        findUnique: async ({ where }) => {
          const run = db.run;
          if (!run || run.id !== where.id) return null;
          return { ...run, createdAt: new Date(run.createdAt), leaseUntil: run.leaseUntil ? new Date(run.leaseUntil) : null };
        },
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
