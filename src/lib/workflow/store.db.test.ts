import { randomUUID } from "node:crypto";
import { afterAll, afterEach, describe, expect, it } from "vitest";

function isCp2Sql(url: string | undefined) {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
    return database === "cp2_sql" && (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost");
  } catch {
    return false;
  }
}

const live = isCp2Sql(process.env.DATABASE_URL);

describe.skipIf(!live)("workflow compare-and-set on cp2_sql", () => {
  const channelIds: string[] = [];

  async function dropChannels() {
    if (!channelIds.length) return;
    const { prisma } = await import("@/lib/prisma");
    await prisma.channelProfile.deleteMany({ where: { id: { in: channelIds } } });
    channelIds.length = 0;
  }

  afterEach(async () => {
    if (!live) return;
    await dropChannels();
  });

  afterAll(async () => {
    if (!live) return;
    const { prisma } = await import("@/lib/prisma");
    await dropChannels();
    await prisma.$disconnect();
  });

  async function openChannel() {
    const { prisma } = await import("@/lib/prisma");
    const id = "wf-" + randomUUID();
    channelIds.push(id);
    await prisma.channelProfile.create({
      data: {
        id,
        slug: id,
        name: "Workflow fixture",
        niche: "fixture",
        audience: "fixture",
        language: "en",
        tone: "plain",
        videoStyle: "plain",
        contentPillars: [],
        ctaStyle: "none",
        doNotSay: [],
        competitorChannels: [],
        monetizationGoal: "none",
      },
    });
    return id;
  }

  it("lets only one of two workers execute a claimed run", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { createWorkflow, runClaimedWorkflow } = await import("@/lib/workflow/store");
    const channelId = await openChannel();
    const run = await createWorkflow(channelId, "research");
    let executions = 0;
    const now = new Date();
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
    const stored = await prisma.workflowRun.findUnique({ where: { id: run.id } });

    expect(results.filter((result) => result !== null)).toHaveLength(1);
    expect(executions).toBe(1);
    expect(stored).toMatchObject({ status: "COMPLETED", outcome: "known", leaseOwner: null });
    expect(stored?.fence).toBeGreaterThanOrEqual(2);
  });

  it("keeps a claimed run after the browser closes and reclaims it on restart", async () => {
    const { claimWorkflow, completeWorkflow, listWorkflows, createWorkflow } = await import("@/lib/workflow/store");
    const channelId = await openChannel();
    const run = await createWorkflow(channelId, "research");
    const start = new Date("2026-12-18T00:00:00.000Z");
    const claimed = await claimWorkflow("worker-a", start);
    const closed = await listWorkflows(channelId);

    expect(claimed).toMatchObject({ id: run.id, status: "RUNNING", leaseOwner: "worker-a" });
    expect(closed[0]).toMatchObject({ id: run.id, status: "RUNNING", leaseOwner: "worker-a" });
    expect(await claimWorkflow("worker-b", new Date(start.getTime() + 1_000))).toBeNull();

    const restarted = await claimWorkflow("worker-b", new Date(start.getTime() + 30_000));
    expect(restarted).toMatchObject({ id: run.id, leaseOwner: "worker-b" });
    expect(restarted!.fence).toBe(claimed!.fence + 1);
    await expect(completeWorkflow(run.id, claimed!.fence, "worker-a", "known")).rejects.toThrow(/Stale/);
  });

  it("pauses, resumes, and holds an unknown outcome", async () => {
    const {
      beginWorkflowExecution,
      claimWorkflow,
      completeWorkflow,
      createWorkflow,
      setWorkflowStatus,
    } = await import("@/lib/workflow/store");
    const channelId = await openChannel();
    const run = await createWorkflow(channelId, "research");
    const now = new Date("2026-12-18T00:00:00.000Z");

    await setWorkflowStatus(channelId, run.id, "PAUSED");
    expect(await claimWorkflow("worker-a", now)).toBeNull();

    await setWorkflowStatus(channelId, run.id, "QUEUED");
    const claimed = await claimWorkflow("worker-a", now);
    expect(claimed?.status).toBe("RUNNING");

    await setWorkflowStatus(channelId, run.id, "PAUSED");
    expect(await beginWorkflowExecution(run.id, claimed!.fence, "worker-a")).toBeNull();

    await setWorkflowStatus(channelId, run.id, "QUEUED");
    const resumed = await claimWorkflow("worker-b", now);
    const fence = await beginWorkflowExecution(resumed!.id, resumed!.fence, "worker-b");
    const finished = await completeWorkflow(resumed!.id, fence!, "worker-b", "unknown");
    expect(finished).toMatchObject({ id: run.id, status: "UNKNOWN", outcome: "unknown" });
    const later = await claimWorkflow("worker-c", new Date(now.getTime() + 60_000));
    expect(later?.id === run.id ? later : null).toBeNull();
    const { prisma } = await import("@/lib/prisma");
    expect(await prisma.workflowRun.findUnique({ where: { id: run.id } })).toMatchObject({
      status: "UNKNOWN",
      outcome: "unknown",
    });
  });

  it("blocks paid work at the zero default cap and reserves atomically", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { readChannelBudget, reserveChannelCost, startPaidEffect } = await import("@/lib/workflow/store");
    const channelId = await openChannel();

    expect(await readChannelBudget(channelId)).toEqual({ capMinor: 0, reservedMinor: 0 });
    let started = 0;
    await expect(startPaidEffect(channelId, 1, async () => {
      started += 1;
    })).rejects.toThrow(/cap/);
    expect(started).toBe(0);

    await reserveChannelCost(channelId, 0);
    await prisma.channelBudget.update({
      where: { channelId },
      data: { capMinor: 1, reservedMinor: 0 },
    });
    const results = await Promise.allSettled([
      reserveChannelCost(channelId, 1),
      reserveChannelCost(channelId, 1),
    ]);
    const budget = await readChannelBudget(channelId);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(budget).toEqual({ capMinor: 1, reservedMinor: 1 });
  });
});
