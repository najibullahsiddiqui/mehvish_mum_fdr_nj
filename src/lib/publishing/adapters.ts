import { publishingAdapterMode, type PublishingEnv, type PublishingPlatform } from "./config";

export const PUBLISH_PLACEMENTS = ["instagram_reels", "youtube_shorts", "youtube_longform"] as const;
export type PublishPlacement = (typeof PUBLISH_PLACEMENTS)[number];

export type FixturePublishOutcome = "uploaded" | "unknown" | "rejected";

export type FixturePublishRequest = {
  placement: PublishPlacement;
  attemptId: string;
  title: string;
  description: string;
  privacy: "private" | "unlisted" | "public";
  scheduledAt: string | null;
  aspect: "9:16" | "16:9";
};

export type FixturePublishResult =
  | { outcome: "uploaded"; platformMediaId: string }
  | { outcome: "unknown"; dispatched: true }
  | { outcome: "rejected"; reason: string };

export type FixtureAdapter = {
  placement: PublishPlacement;
  platform: PublishingPlatform;
  publish: (request: FixturePublishRequest) => Promise<FixturePublishResult>;
  lookup: (attemptId: string) => Promise<{ platformMediaId: string } | null>;
};

type FixtureRecord = {
  attemptId: string;
  platformMediaId: string | null;
  outcome: FixturePublishOutcome;
};

function mediaIdFor(placement: PublishPlacement, attemptId: string) {
  const prefix = placement === "instagram_reels" ? "igfix" : placement === "youtube_shorts" ? "ytshort" : "ytlong";
  const compact = attemptId.replace(/[^A-Za-z0-9]/g, "").slice(0, 16).padEnd(8, "0");
  return `${prefix}_${compact}`;
}

export function createLocalFixtureAdapter(
  placement: PublishPlacement,
  options: { nextOutcome?: FixturePublishOutcome; env?: PublishingEnv } = {},
): FixtureAdapter {
  const platform: PublishingPlatform = placement === "instagram_reels" ? "instagram" : "youtube";
  publishingAdapterMode(platform, options.env);
  const records = new Map<string, FixtureRecord>();
  let forced = options.nextOutcome;

  return {
    placement,
    platform,
    async publish(request) {
      if (request.placement !== placement) {
        return { outcome: "rejected", reason: "Placement does not match this adapter." };
      }
      const existing = records.get(request.attemptId);
      if (existing?.outcome === "uploaded" && existing.platformMediaId) {
        return { outcome: "uploaded", platformMediaId: existing.platformMediaId };
      }
      if (existing?.outcome === "unknown") {
        return { outcome: "unknown", dispatched: true };
      }

      const outcome = forced ?? "uploaded";
      forced = undefined;
      if (outcome === "rejected") {
        records.set(request.attemptId, { attemptId: request.attemptId, platformMediaId: null, outcome });
        return { outcome: "rejected", reason: "Fixture adapter rejected the attempt." };
      }
      if (outcome === "unknown") {
        records.set(request.attemptId, { attemptId: request.attemptId, platformMediaId: null, outcome });
        return { outcome: "unknown", dispatched: true };
      }

      const platformMediaId = mediaIdFor(placement, request.attemptId);
      records.set(request.attemptId, { attemptId: request.attemptId, platformMediaId, outcome: "uploaded" });
      return { outcome: "uploaded", platformMediaId };
    },
    async lookup(attemptId) {
      const record = records.get(attemptId);
      return record?.platformMediaId ? { platformMediaId: record.platformMediaId } : null;
    },
  };
}

export function createDefaultFixtureAdapters(env: PublishingEnv = process.env) {
  return {
    instagram_reels: createLocalFixtureAdapter("instagram_reels", { env }),
    youtube_shorts: createLocalFixtureAdapter("youtube_shorts", { env }),
    youtube_longform: createLocalFixtureAdapter("youtube_longform", { env }),
  } as const;
}
