import { expect, it } from "vitest";
import { applySync, normalizeSnapshot, recommendPolicy, type ChannelPolicy, type SyncSnapshot } from "@/lib/analytics/snapshots";

it("keeps an explicit zero and marks a missing metric unavailable", () => {
  const normalized = normalizeSnapshot({
    platform: "youtube",
    windowStart: "2026-01-01T00:00:00.000Z",
    windowEnd: "2026-01-08T00:00:00.000Z",
    metrics: { views: 0, likes: null },
  });

  expect(normalized.platform).toBe("youtube");
  expect(normalized.windowStart).toBe("2026-01-01T00:00:00.000Z");
  expect(normalized.windowEnd).toBe("2026-01-08T00:00:00.000Z");
  expect(normalized.metrics.views).toEqual({ status: "available", value: 0 });
  expect(normalized.metrics.likes).toEqual({ status: "unavailable", value: null });
  expect(normalized.metrics.comments).toEqual({ status: "unavailable", value: null });
  expect(normalized.metrics.likes.value).not.toBe(0);
  expect(normalized.metrics.comments.value).not.toBe(0);
});

it("syncs the same snapshot id once and keeps a different id separate", () => {
  const first: SyncSnapshot = {
    id: "snap-1",
    fetchedAt: "2026-01-08T00:00:00.000Z",
    ...normalizeSnapshot({
      platform: "youtube",
      windowStart: "2026-01-01T00:00:00.000Z",
      windowEnd: "2026-01-08T00:00:00.000Z",
      metrics: { views: 5, likes: 0 },
    }),
  };
  const once = applySync([], first);
  const twice = applySync(once, first);
  const views = (rows: SyncSnapshot[]) => rows.reduce((sum, row) => sum + (row.metrics.views.value ?? 0), 0);

  expect(twice).toHaveLength(1);
  expect(views(twice)).toBe(5);
  expect(twice[0].metrics.likes).toEqual({ status: "available", value: 0 });
  expect(once).toHaveLength(1);
  expect(once[0].metrics.views.value).toBe(5);

  const replaced = applySync(twice, {
    ...first,
    fetchedAt: "2026-01-09T00:00:00.000Z",
    metrics: { ...first.metrics, views: { status: "available", value: 9 } },
  });
  expect(replaced).toHaveLength(1);
  expect(views(replaced)).toBe(9);

  const separate = applySync(replaced, {
    ...first,
    id: "snap-2",
    metrics: { ...first.metrics, views: { status: "available", value: 4 } },
  });
  expect(separate.map((row) => row.id)).toEqual(["snap-1", "snap-2"]);
  expect(views(separate)).toBe(13);
});

it("blocks an empty recommendation without changing policy", () => {
  const policy: ChannelPolicy = { version: 3, tone: "direct" };
  Object.freeze(policy);
  const blocked = recommendPolicy({ snapshots: [], policy });

  expect(blocked).toEqual({
    status: "blocked",
    reason: "Evidence is empty.",
    appliesAutomatically: false,
    changes: [],
  });
  expect(policy).toEqual({ version: 3, tone: "direct" });

  const evidence = {
    snapshots: [
      {
        id: "snap-1",
        fetchedAt: "2026-01-08T00:00:00.000Z",
        ...normalizeSnapshot({
          platform: "youtube",
          windowStart: "2026-01-01T00:00:00.000Z",
          windowEnd: "2026-01-08T00:00:00.000Z",
          metrics: { views: 5 },
        }),
      },
    ],
    policy,
  };
  const proposal = recommendPolicy(evidence);

  expect(proposal.status).toBe("proposed");
  expect(proposal.appliesAutomatically).toBe(false);
  expect(proposal.changes).toHaveLength(1);
  expect(policy).toEqual({ version: 3, tone: "direct" });
  expect(evidence.policy).toBe(policy);
});
