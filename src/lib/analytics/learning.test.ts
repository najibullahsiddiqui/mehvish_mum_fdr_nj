import { beforeEach, expect, it, vi } from "vitest";
import { resetChannelAnalytics, storedMetric } from "@/lib/analytics/learning";
import { GET, POST } from "@/app/api/channels/[id]/analytics/route";

const db = vi.hoisted(() => {
  const snapshots: Array<Record<string, unknown>> = [];
  const states = new Map<string, Record<string, unknown>>();
  return {
    snapshots,
    states,
    append: vi.fn(async (_channelId: string, _fields: { guidelines: string }, _note: string) => ({
      id: "policy-2",
      createdAt: new Date("2026-12-18T00:00:00.000Z"),
    })),
  };
});

vi.mock("@/lib/prisma", () => ({
  prisma: {
    channelProfile: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        if (where.id === "missing") return null;
        return {
          id: where.id,
          niche: "tools",
          language: "en",
          audience: "creators",
          tone: "direct",
          videoStyle: "talking",
          contentPillars: ["tools"],
          ctaStyle: "subscribe",
          doNotSay: [],
          competitorChannels: [],
          monetizationGoal: "trust",
        };
      },
    },
    channelPolicyVersion: {
      findFirst: async () => null,
    },
    analyticsSnapshotRecord: {
      findMany: async ({ where }: { where: { channelId: string } }) => db.snapshots.filter((row) => row.channelId === where.channelId),
      deleteMany: async () => {
        db.snapshots.splice(0, db.snapshots.length);
        return { count: 0 };
      },
      upsert: async ({ where, create, update }: { where: { channelId_snapshotKey: { channelId: string; snapshotKey: string } }; create: Record<string, unknown>; update: Record<string, unknown> }) => {
        const index = db.snapshots.findIndex((row) => row.channelId === where.channelId_snapshotKey.channelId && row.snapshotKey === where.channelId_snapshotKey.snapshotKey);
        if (index === -1) {
          const row = { id: `row-${db.snapshots.length + 1}`, createdAt: new Date(), ...create };
          db.snapshots.push(row);
          return row;
        }
        db.snapshots[index] = { ...db.snapshots[index], ...update };
        return db.snapshots[index];
      },
    },
    analyticsLearningState: {
      findUnique: async ({ where }: { where: { channelId: string } }) => db.states.get(where.channelId) ?? null,
      deleteMany: async () => {
        db.states.clear();
        return { count: 0 };
      },
      upsert: async ({ where, create, update }: { where: { channelId: string }; create: Record<string, unknown>; update: Record<string, unknown> }) => {
        const next = db.states.has(where.channelId) ? { ...db.states.get(where.channelId), ...update } : { ...create };
        db.states.set(where.channelId, next);
        return next;
      },
    },
  },
}));

vi.mock("@/lib/channels/policy-store", () => ({
  appendPolicyVersion: db.append,
}));

const window = {
  platform: "youtube",
  windowStart: "2026-01-01T00:00:00.000Z",
  windowEnd: "2026-01-08T00:00:00.000Z",
};

async function post(channelId: string, body: unknown) {
  const response = await POST(new Request("http://localhost/api/channels/" + channelId + "/analytics", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }), { params: Promise.resolve({ id: channelId }) });
  return { status: response.status, body: await response.json() };
}

async function get(channelId: string) {
  const response = await GET(new Request("http://localhost/api/channels/" + channelId + "/analytics"), {
    params: Promise.resolve({ id: channelId }),
  });
  return { status: response.status, body: await response.json() };
}

beforeEach(async () => {
  await resetChannelAnalytics();
  db.append.mockClear();
});

it("does not store a missing metric as zero", async () => {
  const saved = await post("channel-a", {
    action: "sync",
    snapshot: {
      id: "snap-missing",
      fetchedAt: "2026-01-08T00:00:00.000Z",
      ...window,
      metrics: { views: 0, likes: null },
    },
  });

  expect(saved.status).toBe(200);
  const row = saved.body.data.snapshots[0];
  expect(storedMetric(row, "views")).toEqual({ status: "available", value: 0 });
  expect(storedMetric(row, "likes")).toEqual({ status: "unavailable", value: null });
  expect(storedMetric(row, "comments")).toEqual({ status: "unavailable", value: null });
  expect(storedMetric(row, "likes").value).not.toBe(0);
  expect(storedMetric(row, "comments").value).not.toBe(0);

  const read = await get("channel-a");
  expect(storedMetric(read.body.data.snapshots[0], "likes").value).not.toBe(0);
  expect(storedMetric(read.body.data.snapshots[0], "comments").status).toBe("unavailable");
});

it("does not double counts when the same snapshot syncs again", async () => {
  const snapshot = {
    id: "snap-once",
    fetchedAt: "2026-01-08T00:00:00.000Z",
    ...window,
    metrics: { views: 5, likes: 0 },
  };
  await post("channel-a", { action: "sync", snapshot });
  const twice = await post("channel-a", { action: "sync", snapshot });
  const views = twice.body.data.snapshots.reduce((sum: number, row: { metrics: { views: { value: number | null } } }) => {
    return sum + (row.metrics.views.value ?? 0);
  }, 0);

  expect(twice.body.data.snapshots).toHaveLength(1);
  expect(views).toBe(5);
  expect(twice.body.data.snapshots[0].metrics.likes).toEqual({ status: "available", value: 0 });

  const separate = await post("channel-a", {
    action: "sync",
    snapshot: { ...snapshot, id: "snap-two", metrics: { views: 4, likes: 0 } },
  });
  const added = separate.body.data.snapshots.reduce((sum: number, row: { metrics: { views: { value: number | null } } }) => {
    return sum + (row.metrics.views.value ?? 0);
  }, 0);
  expect(separate.body.data.snapshots).toHaveLength(2);
  expect(added).toBe(9);
});

it("does not apply a policy update unless a human approved that exact proposal", async () => {
  const synced = await post("channel-a", {
    action: "sync",
    snapshot: {
      id: "snap-policy",
      fetchedAt: "2026-01-08T00:00:00.000Z",
      ...window,
      metrics: { views: 5 },
    },
  });
  const proposalId = synced.body.data.proposal.id as string;
  expect(synced.body.data.proposal.status).toBe("proposed");
  expect(synced.body.data.proposal.appliesAutomatically).toBe(false);
  expect(synced.body.data.policy.version).toBe(0);

  const unapproved = await post("channel-a", { action: "apply", proposalId });
  expect(unapproved.body.message).toBe("Policy was not changed.");
  expect(unapproved.body.data.policy.version).toBe(0);
  expect(db.append).not.toHaveBeenCalled();

  const wrong = await post("channel-a", { action: "approve", proposalId: "other-proposal", actor: "owner" });
  expect(wrong.body.data.approval).toBeNull();
  expect(wrong.body.data.policy.version).toBe(0);

  const machine = await post("channel-a", { action: "approve", proposalId, actor: "system" });
  expect(machine.body.data.approval).toBeNull();
  await post("channel-a", { action: "apply", proposalId });
  expect(db.append).not.toHaveBeenCalled();

  const approved = await post("channel-a", { action: "approve", proposalId, actor: "owner" });
  expect(approved.body.data.approval).toEqual({ proposalId, actor: "owner" });
  expect(approved.body.data.policy.version).toBe(0);
  expect(db.append).not.toHaveBeenCalled();

  const applied = await post("channel-a", { action: "apply", proposalId });
  expect(applied.status).toBe(200);
  expect(applied.body.data.policy.version).toBe(1);
  expect(applied.body.data.policy.approvedProposalId).toBe(proposalId);
  expect(db.append).toHaveBeenCalledTimes(1);
  expect(db.append.mock.calls[0][0]).toBe("channel-a");
  expect(db.append.mock.calls[0][1].guidelines).toContain(proposalId.slice(0, 12));
  expect(db.append.mock.calls[0][2]).toContain(proposalId);

  const again = await post("channel-a", { action: "apply", proposalId });
  expect(again.body.data.policy.version).toBe(1);
  expect(db.append).toHaveBeenCalledTimes(1);

  const moved = await post("channel-a", {
    action: "sync",
    snapshot: {
      id: "snap-next",
      fetchedAt: "2026-01-08T00:00:00.000Z",
      ...window,
      metrics: { views: 8 },
    },
  });
  expect(moved.body.data.proposal.id).not.toBe(proposalId);
  expect(moved.body.data.approval).toBeNull();
  const stale = await post("channel-a", { action: "apply", proposalId: moved.body.data.proposal.id });
  expect(stale.body.message).toBe("Policy was not changed.");
  expect(stale.body.data.policy.version).toBe(1);
  expect(db.append).toHaveBeenCalledTimes(1);

  const missing = await post("missing", { action: "apply", proposalId });
  expect(missing.status).toBe(404);
  expect(db.append).toHaveBeenCalledTimes(1);
});
