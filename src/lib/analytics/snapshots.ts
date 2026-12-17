export const SNAPSHOT_METRIC_NAMES = [
  "views",
  "likes",
  "comments",
  "estimatedMinutesWatched",
  "averageViewDurationSec",
  "averageViewPercentage",
  "subscribersGained",
  "impressions",
  "impressionsCtr",
] as const;

export type SnapshotMetricName = (typeof SNAPSHOT_METRIC_NAMES)[number];

export type MetricReading = {
  status: "available" | "unavailable";
  value: number | null;
};

export type SnapshotMetricInput = Partial<Record<SnapshotMetricName, number | null | undefined | MetricReading>>;

export type SnapshotInput = {
  platform: string;
  windowStart: string;
  windowEnd: string;
  metrics?: SnapshotMetricInput | null;
};

export type NormalizedSnapshot = {
  platform: string;
  windowStart: string;
  windowEnd: string;
  metrics: Record<SnapshotMetricName, MetricReading>;
};

export type SyncSnapshot = NormalizedSnapshot & {
  id: string;
  fetchedAt: string;
};

export type ChannelPolicy = {
  version: number;
  [key: string]: unknown;
};

export type RecommendationEvidence = {
  snapshots?: readonly SyncSnapshot[];
  policy?: ChannelPolicy;
};

export type PolicyObservation = {
  kind: "observation";
  summary: string;
};

export type PolicyProposal = {
  status: "blocked" | "proposed";
  reason: string;
  appliesAutomatically: false;
  changes: PolicyObservation[];
};

function unavailable(): MetricReading {
  return { status: "unavailable", value: null };
}

function readingFromValue(value: unknown): MetricReading {
  if (typeof value === "number" && Number.isFinite(value)) {
    return { status: "available", value };
  }
  if (value && typeof value === "object" && "status" in value) {
    const reading = value as MetricReading;
    if (reading.status === "available" && typeof reading.value === "number" && Number.isFinite(reading.value)) {
      return { status: "available", value: reading.value };
    }
  }
  return unavailable();
}

export function normalizeSnapshot(input: SnapshotInput): NormalizedSnapshot {
  const source = input.metrics ?? {};
  const metrics = {} as Record<SnapshotMetricName, MetricReading>;
  for (const name of SNAPSHOT_METRIC_NAMES) {
    metrics[name] = Object.prototype.hasOwnProperty.call(source, name) ? readingFromValue(source[name]) : unavailable();
  }
  return {
    platform: input.platform,
    windowStart: input.windowStart,
    windowEnd: input.windowEnd,
    metrics,
  };
}

function copyReading(reading: MetricReading): MetricReading {
  return reading.status === "available" && typeof reading.value === "number"
    ? { status: "available", value: reading.value }
    : unavailable();
}

function copySnapshot(row: SyncSnapshot): SyncSnapshot {
  const metrics = {} as Record<SnapshotMetricName, MetricReading>;
  for (const name of SNAPSHOT_METRIC_NAMES) {
    metrics[name] = copyReading(row.metrics[name] ?? unavailable());
  }
  return {
    id: row.id,
    fetchedAt: row.fetchedAt,
    platform: row.platform,
    windowStart: row.windowStart,
    windowEnd: row.windowEnd,
    metrics,
  };
}

function isNewerFetch(incoming: string, current: string) {
  const next = Date.parse(incoming);
  const previous = Date.parse(current);
  if (Number.isNaN(next)) return false;
  if (Number.isNaN(previous)) return true;
  return next > previous;
}

export function applySync(existing: readonly SyncSnapshot[], incoming: SnapshotInput & { id: string; fetchedAt: string }): SyncSnapshot[] {
  const nextRow = copySnapshot({
    id: incoming.id,
    fetchedAt: incoming.fetchedAt,
    ...normalizeSnapshot(incoming),
  });
  const index = existing.findIndex((row) => row.id === nextRow.id);
  if (index === -1) return [...existing.map(copySnapshot), nextRow];
  if (!isNewerFetch(nextRow.fetchedAt, existing[index].fetchedAt)) return existing.map(copySnapshot);
  return existing.map((row, rowIndex) => (rowIndex === index ? nextRow : copySnapshot(row)));
}

function windowLength(row: { windowStart: string; windowEnd: string }) {
  const start = Date.parse(row.windowStart);
  const end = Date.parse(row.windowEnd);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return end - start;
}

function likeForLike(rows: readonly SyncSnapshot[]) {
  const platform = rows[0]?.platform;
  const age = rows[0] ? windowLength(rows[0]) : null;
  if (!platform || age === null) return false;
  return rows.every((row) => row.platform === platform && windowLength(row) === age);
}

function availableNumbers(rows: readonly SyncSnapshot[], name: SnapshotMetricName) {
  return rows.flatMap((row) => {
    const reading = row.metrics[name];
    return reading?.status === "available" && typeof reading.value === "number" ? [reading.value] : [];
  });
}

function propose(rows: readonly SyncSnapshot[], policy: ChannelPolicy | undefined): PolicyProposal {
  if (rows.length === 0) {
    return {
      status: "blocked",
      reason: "Evidence is empty.",
      appliesAutomatically: false,
      changes: [],
    };
  }
  if (!likeForLike(rows)) {
    return {
      status: "blocked",
      reason: "Evidence must use the same platform and window length.",
      appliesAutomatically: false,
      changes: [],
    };
  }

  const views = availableNumbers(rows, "views");
  const platform = rows[0].platform;
  const viewSummary = views.length === 0
    ? `No available view counts in ${rows.length} like-for-like ${platform} windows. Missing metrics stay unavailable.`
    : `Available views across ${rows.length} like-for-like ${platform} windows: ${views.reduce((sum, value) => sum + value, 0)}. Missing metrics were excluded.`;
  const versionNote = policy ? ` Policy version ${policy.version} stays unchanged until a person approves an update.` : "";

  return {
    status: "proposed",
    reason: "Human approval is required before any policy change.",
    appliesAutomatically: false,
    changes: [{ kind: "observation", summary: `${viewSummary}${versionNote}` }],
  };
}

function isSnapshotList(evidence: readonly SyncSnapshot[] | RecommendationEvidence): evidence is readonly SyncSnapshot[] {
  return Array.isArray(evidence);
}

export function recommendPolicy(evidence: readonly SyncSnapshot[] | RecommendationEvidence): PolicyProposal {
  const snapshots = isSnapshotList(evidence) ? evidence : evidence.snapshots ?? [];
  const policy = isSnapshotList(evidence) ? undefined : evidence.policy;
  const policyBefore = policy ? JSON.stringify(policy) : null;
  const proposal = propose(snapshots, policy);
  if (policy && JSON.stringify(policy) !== policyBefore) {
    throw new Error("Analytics recommendation must not change channel policy.");
  }
  return proposal;
}
