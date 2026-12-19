import { HttpError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { reserveCost } from "@/lib/workflow/engine";

const LEASE_MS = 30_000;

async function requireChannel(channelId: string) {
  const channel = await prisma.channelProfile.findUnique({ where: { id: channelId }, select: { id: true } });
  if (!channel) throw new HttpError("Channel not found.", 404);
}

export async function listWorkflows(channelId: string) {
  await requireChannel(channelId);
  return prisma.workflowRun.findMany({
    where: { channelId },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
}

export async function createWorkflow(channelId: string, kind: string) {
  await requireChannel(channelId);
  return prisma.workflowRun.create({
    data: { channelId, kind, status: "QUEUED" },
  });
}

export async function claimWorkflow(workerId: string, now = new Date()) {
  return prisma.$transaction(async (tx) => {
    const run = await tx.workflowRun.findFirst({
      where: {
        OR: [
          { status: "QUEUED" },
          { status: "RUNNING", leaseUntil: { lte: now } },
        ],
      },
      orderBy: { createdAt: "asc" },
    });
    if (!run) return null;
    const fence = run.fence + 1;
    const updated = await tx.workflowRun.updateMany({
      where: { id: run.id, fence: run.fence, status: run.status },
      data: {
        status: "RUNNING",
        leaseOwner: workerId,
        leaseUntil: new Date(now.getTime() + LEASE_MS),
        fence,
        outcome: null,
      },
    });
    if (updated.count !== 1) return null;
    return tx.workflowRun.findUnique({ where: { id: run.id } });
  });
}

export async function setWorkflowStatus(channelId: string, workflowId: string, status: "PAUSED" | "QUEUED") {
  const run = await prisma.workflowRun.findFirst({ where: { id: workflowId, channelId }, select: { id: true, status: true } });
  if (!run) throw new HttpError("Not found.", 404);
  if (status === "PAUSED" && run.status !== "QUEUED" && run.status !== "RUNNING") {
    throw new HttpError("Only a queued or running workflow can pause.", 409);
  }
  if (status === "QUEUED" && run.status !== "PAUSED") {
    throw new HttpError("Only a paused workflow can resume.", 409);
  }
  const updated = await prisma.workflowRun.updateMany({
    where: {
      id: workflowId,
      channelId,
      status: status === "PAUSED" ? { in: ["QUEUED", "RUNNING"] } : "PAUSED",
    },
    data: { status, leaseOwner: null, leaseUntil: null },
  });
  if (updated.count !== 1) {
    throw new HttpError(
      status === "PAUSED" ? "Only a queued or running workflow can pause." : "Only a paused workflow can resume.",
      409,
    );
  }
  const saved = await prisma.workflowRun.findUnique({ where: { id: workflowId } });
  if (!saved) throw new HttpError("Not found.", 404);
  return saved;
}

export async function renewWorkflowLease(runId: string, workerId: string, now = new Date()) {
  await prisma.workflowRun.updateMany({
    where: { id: runId, leaseOwner: workerId, status: "RUNNING" },
    data: { leaseUntil: new Date(now.getTime() + LEASE_MS) },
  });
}

export async function beginWorkflowExecution(runId: string, fence: number, workerId: string) {
  const nextFence = fence + 1;
  const updated = await prisma.workflowRun.updateMany({
    where: { id: runId, fence, leaseOwner: workerId, status: "RUNNING" },
    data: { fence: nextFence },
  });
  return updated.count === 1 ? nextFence : null;
}

export async function completeWorkflow(
  runId: string,
  fence: number,
  workerId: string,
  outcome: "known" | "unknown",
) {
  const updated = await prisma.workflowRun.updateMany({
    where: { id: runId, fence, leaseOwner: workerId, status: "RUNNING" },
    data: {
      status: outcome === "unknown" ? "UNKNOWN" : "COMPLETED",
      outcome,
      leaseOwner: null,
      leaseUntil: null,
    },
  });
  if (updated.count !== 1) throw new HttpError("Stale workflow lease.", 409);
  const saved = await prisma.workflowRun.findUnique({ where: { id: runId } });
  if (!saved) throw new HttpError("Not found.", 404);
  return saved;
}

async function failWorkflow(runId: string, fence: number, workerId: string) {
  await prisma.workflowRun.updateMany({
    where: { id: runId, fence, leaseOwner: workerId, status: "RUNNING" },
    data: { status: "FAILED", leaseOwner: null, leaseUntil: null },
  });
}

export async function runClaimedWorkflow(
  workerId: string,
  now: Date,
  execute: (run: { id: string; fence: number; channelId: string }) => Promise<"known" | "unknown">,
  amountMinor = 0,
) {
  const claimed = await claimWorkflow(workerId, now);
  if (!claimed) return null;
  const fence = await beginWorkflowExecution(claimed.id, claimed.fence, workerId);
  if (fence === null) return null;
  if (amountMinor > 0) {
    try {
      await reserveChannelCost(claimed.channelId, amountMinor);
    } catch (error) {
      await failWorkflow(claimed.id, fence, workerId);
      throw error;
    }
  }
  let outcome: "known" | "unknown";
  try {
    outcome = await execute({ id: claimed.id, fence, channelId: claimed.channelId });
  } catch {
    outcome = "unknown";
  }
  return completeWorkflow(claimed.id, fence, workerId, outcome);
}

export async function readChannelBudget(channelId: string) {
  await requireChannel(channelId);
  const budget = await prisma.channelBudget.findUnique({
    where: { channelId },
    select: { capMinor: true, reservedMinor: true },
  });
  return { capMinor: budget?.capMinor ?? 0, reservedMinor: budget?.reservedMinor ?? 0 };
}

export async function startPaidEffect(channelId: string, amountMinor: number, effect: () => Promise<void>) {
  await reserveChannelCost(channelId, amountMinor);
  await effect();
}

export async function reserveChannelCost(channelId: string, amountMinor: number) {
  await requireChannel(channelId);
  return prisma.$transaction(async (tx) => {
    const budget = await tx.channelBudget.upsert({
      where: { channelId },
      create: { channelId, capMinor: 0, reservedMinor: 0 },
      update: {},
    });
    const next = reserveCost(budget, amountMinor);
    const updated = await tx.channelBudget.updateMany({
      where: { channelId, reservedMinor: budget.reservedMinor },
      data: { reservedMinor: next.reservedMinor },
    });
    if (updated.count !== 1) throw new HttpError("Budget cap reached.", 409);
    return next;
  });
}
