import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import {
  applySync,
  recommendPolicy,
  SNAPSHOT_METRIC_NAMES,
  type ChannelPolicy,
  type MetricReading,
  type PolicyProposal,
  type SnapshotInput,
  type SnapshotMetricInput,
  type SnapshotMetricName,
  type SyncSnapshot,
} from "@/lib/analytics/snapshots";

export type AnalyticsPolicy = ChannelPolicy & {
  approvedProposalId?: string;
};

export type ProposalApproval = {
  proposalId: string;
  actor: string;
};

export type AnalyticsProposal = PolicyProposal & {
  id: string;
};

export type ChannelAnalyticsView = {
  snapshots: SyncSnapshot[];
  proposal: AnalyticsProposal;
  approval: ProposalApproval | null;
  policy: AnalyticsPolicy;
};

export type ApprovedPolicyUpdate = {
  applied: true;
  proposalId: string;
  actor: string;
  summary: string;
};

export type PolicyUpdateDecision = ApprovedPolicyUpdate | { applied: false };

type ChannelRecord = {
  snapshots: SyncSnapshot[];
  policy: AnalyticsPolicy;
  approval: ProposalApproval | null;
  appliedProposalIds: string[];
};

function copyPolicy(policy: AnalyticsPolicy): AnalyticsPolicy {
  return { ...policy };
}

function snapshotViews(rows: readonly SyncSnapshot[]) {
  return rows.reduce<SyncSnapshot[]>((copied, row) => applySync(copied, row), []);
}

function explicitNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value && typeof value === "object" && "status" in value) {
    const reading = value as MetricReading;
    if (reading.status === "available" && typeof reading.value === "number" && Number.isFinite(reading.value)) {
      return reading.value;
    }
  }
  return undefined;
}

function assertMissingIsNotZero(metrics: SnapshotMetricInput | null | undefined, row: SyncSnapshot) {
  const source = metrics ?? {};
  for (const name of SNAPSHOT_METRIC_NAMES) {
    const reading = row.metrics[name];
    const provided = Object.prototype.hasOwnProperty.call(source, name);
    const explicit = provided ? explicitNumber(source[name]) : undefined;
    if (explicit === undefined) {
      if (!reading || reading.status !== "unavailable" || reading.value !== null) {
        throw new Error("A missing metric cannot be stored as zero.");
      }
      continue;
    }
    if (!reading || reading.status !== "available" || reading.value !== explicit) {
      throw new Error("An explicit metric was stored incorrectly.");
    }
  }
}

function proposalFor(record: ChannelRecord): AnalyticsProposal {
  const policy = copyPolicy(record.policy);
  const proposal = recommendPolicy({ snapshots: snapshotViews(record.snapshots), policy });
  if (JSON.stringify(policy) !== JSON.stringify(record.policy)) {
    throw new Error("Analytics recommendation must not change channel policy.");
  }
  const id = createHash("sha256")
    .update(JSON.stringify({
      snapshots: record.snapshots.map((row) => ({
        id: row.id,
        fetchedAt: row.fetchedAt,
        platform: row.platform,
        windowStart: row.windowStart,
        windowEnd: row.windowEnd,
        metrics: row.metrics,
      })),
      proposal,
    }))
    .digest("hex");
  return { id, ...proposal };
}

function asSnapshot(row: {
  snapshotKey: string;
  fetchedAt: string;
  platform: string;
  windowStart: string;
  windowEnd: string;
  metrics: unknown;
}): SyncSnapshot {
  return {
    id: row.snapshotKey,
    fetchedAt: row.fetchedAt,
    platform: row.platform,
    windowStart: row.windowStart,
    windowEnd: row.windowEnd,
    metrics: row.metrics as SyncSnapshot["metrics"],
  };
}

async function loadRecord(channelId: string): Promise<ChannelRecord> {
  const [rows, state] = await Promise.all([
    prisma.analyticsSnapshotRecord.findMany({ where: { channelId }, orderBy: { createdAt: "asc" } }),
    prisma.analyticsLearningState.findUnique({ where: { channelId } }),
  ]);
  return {
    snapshots: rows.map(asSnapshot),
    policy: {
      version: state?.policyVersion ?? 0,
      approvedProposalId: state?.approvedProposalId ?? undefined,
    },
    approval: state?.approvalProposalId && state.approvalActor
      ? { proposalId: state.approvalProposalId, actor: state.approvalActor }
      : null,
    appliedProposalIds: state?.appliedProposalIds ?? [],
  };
}

async function saveState(channelId: string, record: ChannelRecord) {
  await prisma.analyticsLearningState.upsert({
    where: { channelId },
    create: {
      channelId,
      policyVersion: Number(record.policy.version) || 0,
      approvedProposalId: record.policy.approvedProposalId ?? null,
      approvalActor: record.approval?.actor ?? null,
      approvalProposalId: record.approval?.proposalId ?? null,
      appliedProposalIds: record.appliedProposalIds,
    },
    update: {
      policyVersion: Number(record.policy.version) || 0,
      approvedProposalId: record.policy.approvedProposalId ?? null,
      approvalActor: record.approval?.actor ?? null,
      approvalProposalId: record.approval?.proposalId ?? null,
      appliedProposalIds: record.appliedProposalIds,
    },
  });
}

function viewFrom(record: ChannelRecord): ChannelAnalyticsView {
  return {
    snapshots: snapshotViews(record.snapshots),
    proposal: proposalFor(record),
    approval: record.approval ? { ...record.approval } : null,
    policy: copyPolicy(record.policy),
  };
}

export async function resetChannelAnalytics() {
  await prisma.analyticsSnapshotRecord.deleteMany();
  await prisma.analyticsLearningState.deleteMany();
}

export async function readChannelAnalytics(channelId: string) {
  return viewFrom(await loadRecord(channelId));
}

export async function syncChannelAnalytics(channelId: string, incoming: SnapshotInput & { id: string; fetchedAt: string }) {
  const record = await loadRecord(channelId);
  const next = applySync(record.snapshots, incoming);
  const stored = next.find((row) => row.id === incoming.id);
  if (!stored) throw new Error("Snapshot sync did not keep the incoming snapshot.");
  assertMissingIsNotZero(incoming.metrics, stored);
  const changed = JSON.stringify(next) !== JSON.stringify(record.snapshots);
  await prisma.analyticsSnapshotRecord.upsert({
    where: { channelId_snapshotKey: { channelId, snapshotKey: stored.id } },
    create: {
      channelId,
      snapshotKey: stored.id,
      fetchedAt: stored.fetchedAt,
      platform: stored.platform,
      windowStart: stored.windowStart,
      windowEnd: stored.windowEnd,
      metrics: stored.metrics,
    },
    update: {
      fetchedAt: stored.fetchedAt,
      platform: stored.platform,
      windowStart: stored.windowStart,
      windowEnd: stored.windowEnd,
      metrics: stored.metrics,
    },
  });
  record.snapshots = next;
  if (changed) record.approval = null;
  await saveState(channelId, record);
  return viewFrom(record);
}

function humanActor(actor: string) {
  const name = actor.trim();
  if (!name || /^(system|automatic|auto)$/i.test(name)) return null;
  return name;
}

export async function approveChannelProposal(channelId: string, proposalId: string, actor: string) {
  const record = await loadRecord(channelId);
  const proposal = proposalFor(record);
  const name = humanActor(actor);
  if (!name || proposal.id !== proposalId || proposal.status !== "proposed") return viewFrom(record);
  record.approval = { proposalId, actor: name };
  await saveState(channelId, record);
  return viewFrom(record);
}

export async function peekApprovedPolicyUpdate(channelId: string, proposalId: string): Promise<PolicyUpdateDecision> {
  const record = await loadRecord(channelId);
  if (!record.approval) return { applied: false };
  const proposal = proposalFor(record);
  if (record.approval.proposalId !== proposalId || proposal.id !== proposalId) return { applied: false };
  if (proposal.status !== "proposed") return { applied: false };
  if (record.appliedProposalIds.includes(proposalId) || record.policy.approvedProposalId === proposalId) return { applied: false };
  const summary = proposal.changes.map((change) => change.summary).join(" ").trim();
  if (!summary) return { applied: false };
  return { applied: true, proposalId, actor: record.approval.actor, summary };
}

export async function commitApprovedPolicyUpdate(channelId: string, proposalId: string) {
  const decision = await peekApprovedPolicyUpdate(channelId, proposalId);
  if (!decision.applied) return false;
  const record = await loadRecord(channelId);
  record.policy = {
    ...record.policy,
    version: Number(record.policy.version) + 1,
    approvedProposalId: proposalId,
  };
  record.appliedProposalIds = [...record.appliedProposalIds, proposalId];
  await saveState(channelId, record);
  return true;
}

export function storedMetric(row: SyncSnapshot, name: SnapshotMetricName) {
  return row.metrics[name] ?? { status: "unavailable" as const, value: null };
}
