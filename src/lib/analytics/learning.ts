import { createHash } from "node:crypto";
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
};

const channels = new Map<string, ChannelRecord>();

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

function ensure(channelId: string) {
  const existing = channels.get(channelId);
  if (existing) return existing;
  const created: ChannelRecord = { snapshots: [], policy: { version: 0 }, approval: null };
  channels.set(channelId, created);
  return created;
}

function view(channelId: string): ChannelAnalyticsView {
  const record = ensure(channelId);
  return {
    snapshots: snapshotViews(record.snapshots),
    proposal: proposalFor(record),
    approval: record.approval ? { ...record.approval } : null,
    policy: copyPolicy(record.policy),
  };
}

export function resetChannelAnalytics() {
  channels.clear();
}

export function readChannelAnalytics(channelId: string) {
  return view(channelId);
}

export function syncChannelAnalytics(channelId: string, incoming: SnapshotInput & { id: string; fetchedAt: string }) {
  const record = ensure(channelId);
  const next = applySync(record.snapshots, incoming);
  const stored = next.find((row) => row.id === incoming.id);
  if (!stored) throw new Error("Snapshot sync did not keep the incoming snapshot.");
  assertMissingIsNotZero(incoming.metrics, stored);
  const changed = JSON.stringify(next) !== JSON.stringify(record.snapshots);
  record.snapshots = next;
  if (changed) record.approval = null;
  return view(channelId);
}

function humanActor(actor: string) {
  const name = actor.trim();
  if (!name || /^(system|automatic|auto)$/i.test(name)) return null;
  return name;
}

export function approveChannelProposal(channelId: string, proposalId: string, actor: string) {
  const record = ensure(channelId);
  const proposal = proposalFor(record);
  const name = humanActor(actor);
  if (!name || proposal.id !== proposalId || proposal.status !== "proposed") return view(channelId);
  record.approval = { proposalId, actor: name };
  return view(channelId);
}

export function peekApprovedPolicyUpdate(channelId: string, proposalId: string): PolicyUpdateDecision {
  const record = channels.get(channelId);
  if (!record?.approval) return { applied: false };
  const proposal = proposalFor(record);
  if (record.approval.proposalId !== proposalId || proposal.id !== proposalId) return { applied: false };
  if (proposal.status !== "proposed") return { applied: false };
  if (record.policy.approvedProposalId === proposalId) return { applied: false };
  const summary = proposal.changes.map((change) => change.summary).join(" ").trim();
  if (!summary) return { applied: false };
  return { applied: true, proposalId, actor: record.approval.actor, summary };
}

export function commitApprovedPolicyUpdate(channelId: string, proposalId: string) {
  const decision = peekApprovedPolicyUpdate(channelId, proposalId);
  if (!decision.applied) return false;
  const record = channels.get(channelId);
  if (!record) return false;
  record.policy = {
    ...record.policy,
    version: Number(record.policy.version) + 1,
    approvedProposalId: proposalId,
  };
  return true;
}

export function storedMetric(row: SyncSnapshot, name: SnapshotMetricName) {
  return row.metrics[name] ?? { status: "unavailable" as const, value: null };
}
