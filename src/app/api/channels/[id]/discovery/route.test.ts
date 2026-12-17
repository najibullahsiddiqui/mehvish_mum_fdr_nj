import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/api";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  read: vi.fn(),
  ingest: vi.fn(),
  schedule: vi.fn(),
}));

vi.mock("@/lib/discovery/store", () => ({
  listChannelDiscovery: (...args: unknown[]) => api.list(...args),
  readChannelSource: (...args: unknown[]) => api.read(...args),
  ingestChannelSources: (...args: unknown[]) => api.ingest(...args),
  scheduleChannelSlot: (...args: unknown[]) => api.schedule(...args),
}));

import { GET, POST } from "./route";

beforeEach(() => {
  api.list.mockReset();
  api.read.mockReset();
  api.ingest.mockReset();
  api.schedule.mockReset();
});

describe("channel discovery route", () => {
  it("asks the store for the path channel and does not return another channel", async () => {
    api.list.mockResolvedValue({
      sources: [{ id: "title:A", channelId: "channel-a", title: "A" }],
      calendar: [],
    });

    const response = await GET(
      new Request("http://local/api/channels/channel-a/discovery"),
      { params: Promise.resolve({ id: "channel-a" }) },
    );
    const body = await response.json() as { ok: boolean; data: { sources: Array<{ channelId: string; title: string }> } };

    expect(response.status).toBe(200);
    expect(api.list).toHaveBeenCalledWith("channel-a");
    expect(body.data.sources).toEqual([{ id: "title:A", channelId: "channel-a", title: "A" }]);
    expect(JSON.stringify(body)).not.toContain("channel-b");
  });

  it("returns 404 when a source id is not readable on this channel", async () => {
    api.read.mockRejectedValue(new HttpError("Not found.", 404));

    const response = await GET(
      new Request("http://local/api/channels/channel-a/discovery?sourceId=title:Secret"),
      { params: Promise.resolve({ id: "channel-a" }) },
    );

    expect(response.status).toBe(404);
    expect(api.read).toHaveBeenCalledWith("channel-a", "title:Secret");
  });

  it("schedules a claim only on the path channel", async () => {
    api.schedule.mockResolvedValue({
      id: "slot-1",
      channelId: "channel-a",
      scheduledOn: "2026-04-01",
      title: "Monday short",
      claim: "The launch was on Monday.",
      sourceId: "url:https://example.com/story",
    });

    const response = await POST(
      new Request("http://local/api/channels/channel-a/discovery", {
        method: "POST",
        body: JSON.stringify({
          action: "schedule",
          scheduledOn: "2026-04-01",
          title: "Monday short",
          claim: "The launch was on Monday.",
          sourceId: "url:https://example.com/story",
        }),
      }),
      { params: Promise.resolve({ id: "channel-a" }) },
    );

    expect(response.status).toBe(200);
    expect(api.schedule).toHaveBeenCalledWith("channel-a", expect.objectContaining({
      claim: "The launch was on Monday.",
      sourceId: "url:https://example.com/story",
    }));
  });
});
