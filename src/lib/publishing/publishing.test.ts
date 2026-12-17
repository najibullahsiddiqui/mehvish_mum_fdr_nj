import { afterEach, expect, it, vi } from "vitest";
import { createLocalFixtureAdapter } from "./adapters";
import { isLocalhostUrl, publishingAdapterMode, publicPublishAllowed } from "./config";
import {
  CONFIRM_PUBLISH_NOT_ACCEPTED,
  evaluateOfficialAccountEligibility,
  PublishingService,
  type PublishRequest,
} from "./publish";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function request(overrides: Partial<PublishRequest> = {}): PublishRequest {
  return {
    attemptId: "attempt-1",
    channelId: "channel-a",
    contentId: "content-1",
    revisionId: "rev-1",
    placement: "youtube_shorts",
    accountLabel: "studio",
    metadata: {
      title: "Fixture short",
      description: "Local fixture only",
      tags: ["shorts"],
      privacy: "private",
      aspect: "9:16",
    },
    ...overrides,
  };
}

it("keeps adapters on local fixtures and never calls fetch", async () => {
  const fetchSpy = vi.fn(async () => {
    throw new Error("Network forbidden");
  });
  vi.stubGlobal("fetch", fetchSpy);
  vi.stubEnv("YOUTUBE_PUBLISH_BASE_URL", "https://www.googleapis.com/upload/youtube/v3");
  vi.stubEnv("INSTAGRAM_PUBLISH_BASE_URL", "https://graph.instagram.com");

  expect(publishingAdapterMode("youtube")).toEqual({ mode: "local-fixture", baseUrl: "" });
  expect(publishingAdapterMode("instagram")).toEqual({ mode: "local-fixture", baseUrl: "" });
  expect(isLocalhostUrl("http://127.0.0.1:4010")).toBe(true);
  expect(publicPublishAllowed()).toBe(false);

  const service = new PublishingService();
  const uploaded = await service.publish(request());
  expect(uploaded.status).toBe("uploaded");
  expect(uploaded.platformMediaId).toMatch(/^ytshort_/);
  expect(fetchSpy).not.toHaveBeenCalled();
});

it("publishes the same attempt id once and keeps Instagram and YouTube placements independent", async () => {
  const service = new PublishingService();
  const first = await service.publish(request());
  const again = await service.publish(request());
  const reels = await service.publish(request({
    attemptId: "attempt-ig",
    placement: "instagram_reels",
    accountLabel: "reels",
  }));
  const longform = await service.publish(request({
    attemptId: "attempt-long",
    placement: "youtube_longform",
    metadata: {
      title: "Fixture long",
      description: "Landscape fixture",
      privacy: "private",
      aspect: "16:9",
    },
  }));

  expect(again).toEqual(first);
  expect(again.platformMediaId).toBe(first.platformMediaId);
  expect(reels.platformMediaId).not.toBe(first.platformMediaId);
  expect(longform.aspect).toBe("16:9");
  expect(service.list("channel-a")).toHaveLength(3);
  expect(service.list("channel-b")).toHaveLength(0);
});

it("lets one concurrent attempt win and does not dispatch a second upload", async () => {
  let publishCalls = 0;
  const adapter = createLocalFixtureAdapter("youtube_shorts");
  const original = adapter.publish.bind(adapter);
  adapter.publish = async (input) => {
    publishCalls += 1;
    await new Promise((resolve) => setTimeout(resolve, 20));
    return original(input);
  };
  const service = new PublishingService({ youtube_shorts: adapter });

  const [left, right] = await Promise.all([
    service.publish(request({ attemptId: "race-a" })),
    service.publish(request({ attemptId: "race-b" })),
  ]);

  expect(publishCalls).toBe(1);
  expect(left.platformMediaId).toBe(right.platformMediaId);
  expect(left.status).toBe("uploaded");
});

it("holds an unknown outcome and refuses a blind retry until reconciliation", async () => {
  const adapter = createLocalFixtureAdapter("instagram_reels", { nextOutcome: "unknown" });
  const service = new PublishingService({ instagram_reels: adapter });
  const unknown = await service.publish(request({
    placement: "instagram_reels",
    accountLabel: "reels",
    attemptId: "unknown-1",
  }));

  expect(unknown.status).toBe("unknown");
  expect(unknown.platformMediaId).toBeNull();
  await expect(service.publish(request({
    placement: "instagram_reels",
    accountLabel: "reels",
    attemptId: "unknown-2",
  }))).rejects.toThrow(/Reconcile before retrying/);

  await expect(service.reconcile("channel-a", "content-1", "rev-1", "instagram_reels", {
    action: "confirm-not-published",
    confirmation: "yes",
  })).rejects.toThrow(/explicit confirmation/i);

  const attached = await service.reconcile("channel-a", "content-1", "rev-1", "instagram_reels", {
    action: "attach-media-id",
    platformMediaId: "igfix_manual01",
  });
  expect(attached).toMatchObject({ status: "uploaded", platformMediaId: "igfix_manual01" });
});

it("unlocks a retry only after the operator confirms the platform has no publication", async () => {
  const adapter = createLocalFixtureAdapter("youtube_longform", { nextOutcome: "unknown" });
  const service = new PublishingService({ youtube_longform: adapter });
  await service.publish(request({
    attemptId: "long-unknown",
    placement: "youtube_longform",
    metadata: { title: "Long", description: "Unknown", privacy: "private", aspect: "16:9" },
  }));

  await service.reconcile("channel-a", "content-1", "rev-1", "youtube_longform", {
    action: "confirm-not-published",
    confirmation: CONFIRM_PUBLISH_NOT_ACCEPTED,
  });

  const retried = await service.publish(request({
    attemptId: "long-retry",
    placement: "youtube_longform",
    metadata: { title: "Long", description: "Retry", privacy: "private", aspect: "16:9" },
  }));
  expect(retried.status).toBe("uploaded");
  expect(retried.platformMediaId).toMatch(/^ytlong_/);
});

it("blocks public publish and returns an export package without a platform call", async () => {
  const fetchSpy = vi.fn(async () => {
    throw new Error("Network forbidden");
  });
  vi.stubGlobal("fetch", fetchSpy);
  const adapter = createLocalFixtureAdapter("youtube_shorts");
  const publishSpy = vi.spyOn(adapter, "publish");
  const service = new PublishingService({ youtube_shorts: adapter });

  const blocked = await service.publish(request({
    metadata: {
      title: "Would be public",
      description: "Must stay local",
      privacy: "public",
      aspect: "9:16",
    },
  }));

  expect(blocked.status).toBe("exported");
  expect(blocked.platformMediaId).toBeNull();
  expect(blocked.exportPackage).toMatchObject({
    placement: "youtube_shorts",
    title: "Would be public",
    reason: "Public publish is blocked. Export the package instead.",
  });
  expect(publishSpy).not.toHaveBeenCalled();
  expect(fetchSpy).not.toHaveBeenCalled();
});

it("schedules a private fixture placement and rejects the wrong aspect", async () => {
  const service = new PublishingService();
  const scheduled = await service.publish(request({
    attemptId: "sched-1",
    metadata: {
      title: "Later",
      description: "Private schedule",
      privacy: "private",
      scheduledAt: "2026-12-20T10:00:00.000Z",
      aspect: "9:16",
    },
  }));
  expect(scheduled.status).toBe("scheduled");
  expect(scheduled.privacy).toBe("private");

  await expect(service.publish(request({
    attemptId: "bad-aspect",
    contentId: "content-2",
    metadata: { title: "Wrong", description: "Landscape short", privacy: "private", aspect: "16:9" },
  }))).rejects.toThrow(/9:16/);
});

it("does not treat a local account label as official eligibility", () => {
  expect(evaluateOfficialAccountEligibility({
    platform: "youtube",
    label: "studio",
    verifiedIdentity: true,
    scopes: ["youtube.upload"],
  })).toEqual({
    eligible: false,
    status: "unverified",
    reason: "Official account eligibility requires verified external identity and scopes.",
  });
});
