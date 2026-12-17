import { beforeEach, describe, expect, it, vi } from "vitest";
import { LOCAL_FIXTURE_ID } from "@/lib/discovery/adapters";
import {
  ingestChannelSources,
  listChannelDiscovery,
  readChannelSource,
  scheduleChannelSlot,
} from "@/lib/discovery/store";

type SnapshotRow = {
  id: string;
  channelId: string;
  adapter: string;
  sourceKey: string;
  url: string | null;
  title: string;
  text: string;
  fetchedAt: string;
  rights: string;
};

type SlotRow = {
  id: string;
  channelId: string;
  scheduledOn: string;
  title: string;
  claim: string;
  sourceSnapshotId: string;
};

const db = vi.hoisted(() => ({
  channels: new Set<string>(["channel-a", "channel-b"]),
  snapshots: [] as SnapshotRow[],
  slots: [] as SlotRow[],
  ids: 0,
  leak: null as SnapshotRow | null,
  queriedChannels: [] as Array<string | undefined>,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    channelProfile: {
      findUnique: async ({ where }: { where: { id: string } }) => (
        db.channels.has(where.id) ? { id: where.id } : null
      ),
    },
    sourceSnapshot: {
      findMany: async ({ where }: { where: { channelId: string } }) => {
        db.queriedChannels.push(where.channelId);
        return db.snapshots.filter((row) => row.channelId === where.channelId);
      },
      findFirst: async ({ where }: { where: { channelId: string; sourceKey?: string } }) => {
        if (db.leak) {
          return db.leak;
        }
        return db.snapshots.find((row) => row.channelId === where.channelId && row.sourceKey === where.sourceKey) ?? null;
      },
      upsert: async ({ where, create, update }: {
        where: { channelId_sourceKey: { channelId: string; sourceKey: string } };
        create: Omit<SnapshotRow, "id">;
        update: Partial<SnapshotRow>;
      }) => {
        const key = where.channelId_sourceKey;
        const index = db.snapshots.findIndex((row) => row.channelId === key.channelId && row.sourceKey === key.sourceKey);
        if (index === -1) {
          const row = { ...create, id: `snap-${db.ids += 1}` };
          db.snapshots.push(row);
          return row;
        }
        const next = { ...db.snapshots[index], ...update };
        db.snapshots[index] = next;
        return next;
      },
    },
    channelCalendarSlot: {
      findMany: async ({ where }: { where: { channelId: string } }) => (
        db.slots
          .filter((slot) => slot.channelId === where.channelId)
          .map((slot) => ({
            ...slot,
            sourceSnapshot: db.snapshots.find((row) => row.id === slot.sourceSnapshotId) ?? null,
          }))
      ),
      create: async ({ data }: { data: Omit<SlotRow, "id"> }) => {
        const row = { ...data, id: `slot-${db.ids += 1}` };
        db.slots.push(row);
        return row;
      },
    },
  },
}));

beforeEach(() => {
  db.channels.clear();
  db.channels.add("channel-a");
  db.channels.add("channel-b");
  db.snapshots.length = 0;
  db.slots.length = 0;
  db.ids = 0;
  db.leak = null;
  db.queriedChannels.length = 0;
});

describe("channel discovery store", () => {
  it("does not return another channel's sources", async () => {
    db.snapshots.push({
      id: "other",
      channelId: "channel-b",
      adapter: "manual",
      sourceKey: "title:Secret",
      url: null,
      title: "Secret",
      text: "other channel",
      fetchedAt: "2026-01-01T00:00:00.000Z",
      rights: "allowed",
    });

    const discovery = await listChannelDiscovery("channel-a");
    expect(discovery.sources).toEqual([]);
    expect(db.queriedChannels).toContain("channel-a");
    await expect(readChannelSource("channel-a", "title:Secret")).rejects.toMatchObject({ status: 404 });

    db.leak = db.snapshots[0] ?? null;
    await expect(readChannelSource("channel-a", "title:Secret")).rejects.toMatchObject({ status: 404 });
  });

  it("ingests a local fixture without fetching and collapses the duplicate snapshot", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const discovery = await ingestChannelSources("channel-a", {
        adapter: "fixture",
        fixtureId: LOCAL_FIXTURE_ID,
        allowlist: ["example.com"],
      });
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(discovery.sources.map((source) => source.title)).toEqual(["Current copy", "Desk note"]);
      expect(db.snapshots).toHaveLength(2);
      expect(db.snapshots.every((row) => row.channelId === "channel-a")).toBe(true);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("blocks a factual claim without evidence and does not write a calendar slot", async () => {
    await ingestChannelSources("channel-a", {
      adapter: "fixture",
      fixtureId: LOCAL_FIXTURE_ID,
      allowlist: ["example.com"],
    });

    await expect(scheduleChannelSlot("channel-a", {
      scheduledOn: "2026-04-01",
      title: "Monday short",
      claim: "The launch was on Monday.",
    })).rejects.toMatchObject({ status: 422 });
    expect(db.slots).toHaveLength(0);

    const cited = db.snapshots.find((row) => row.title === "Current copy");
    const slot = await scheduleChannelSlot("channel-a", {
      scheduledOn: "2026-04-01",
      title: "Monday short",
      claim: "The launch was on Monday.",
      sourceId: cited?.sourceKey,
    });
    expect(slot.channelId).toBe("channel-a");
    expect(slot.sourceId).toBe(cited?.sourceKey);
    expect(db.slots).toHaveLength(1);
  });

  it("stores nothing when RSS is requested and network discovery is off", async () => {
    const previous = process.env.DISCOVERY_NETWORK;
    delete process.env.DISCOVERY_NETWORK;
    const result = await ingestChannelSources("channel-a", { adapter: "rss", allowlist: ["example.com"] });
    if (previous === undefined) delete process.env.DISCOVERY_NETWORK;
    else process.env.DISCOVERY_NETWORK = previous;
    expect(result.sources).toHaveLength(0);
    expect(db.snapshots).toHaveLength(0);
  });

  it("rejects an unknown remote adapter and stores nothing", async () => {
    await expect(ingestChannelSources("channel-a", { adapter: "http", allowlist: ["example.com"] })).rejects.toMatchObject({
      status: 403,
    });
    expect(db.snapshots).toHaveLength(0);
  });
});
