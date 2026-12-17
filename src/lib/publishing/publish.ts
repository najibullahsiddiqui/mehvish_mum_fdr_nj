import { HttpError } from "@/lib/api";
import {
  createDefaultFixtureAdapters,
  PUBLISH_PLACEMENTS,
  type FixtureAdapter,
  type PublishPlacement,
} from "./adapters";
import { type PublishingEnv } from "./config";

export const CONFIRM_PUBLISH_NOT_ACCEPTED = "CONFIRM_PUBLISH_NOT_ACCEPTED";

export type PlacementPrivacy = "private" | "unlisted" | "public";

export type PlacementMetadata = {
  title: string;
  description: string;
  tags?: string[];
  privacy?: PlacementPrivacy;
  scheduledAt?: string | null;
  aspect: "9:16" | "16:9";
};

export type PublishRequest = {
  attemptId: string;
  channelId: string;
  contentId: string;
  revisionId: string;
  placement: PublishPlacement;
  accountLabel: string;
  metadata: PlacementMetadata;
};

export type PlacementStatus = "blocked" | "exported" | "scheduled" | "uploading" | "unknown" | "uploaded";

export type ExportPackage = {
  placement: PublishPlacement;
  title: string;
  description: string;
  tags: string[];
  aspect: "9:16" | "16:9";
  reason: string;
};

export type PlacementRecord = {
  id: string;
  channelId: string;
  contentId: string;
  revisionId: string;
  placement: PublishPlacement;
  accountLabel: string;
  attemptId: string;
  status: PlacementStatus;
  privacy: PlacementPrivacy;
  scheduledAt: string | null;
  platformMediaId: string | null;
  exportPackage: ExportPackage | null;
  title: string;
  description: string;
  tags: string[];
  aspect: "9:16" | "16:9";
};

export type OfficialEligibility = {
  eligible: false;
  status: "unverified";
  reason: string;
};

export type ReconcileAction =
  | { action: "attach-media-id"; platformMediaId: string }
  | { action: "confirm-not-published"; confirmation: string };

function placementKey(input: Pick<PublishRequest, "channelId" | "contentId" | "revisionId" | "placement">) {
  return [input.channelId, input.contentId, input.revisionId, input.placement].join(":");
}

function requiredAspect(placement: PublishPlacement): "9:16" | "16:9" {
  return placement === "youtube_longform" ? "16:9" : "9:16";
}

function normalizeTags(tags: string[] | undefined) {
  return [...new Set((tags ?? []).map((tag) => tag.trim()).filter(Boolean))].slice(0, 30);
}

function copyRecord(record: PlacementRecord): PlacementRecord {
  return {
    ...record,
    tags: [...record.tags],
    exportPackage: record.exportPackage
      ? { ...record.exportPackage, tags: [...record.exportPackage.tags] }
      : null,
  };
}

export function evaluateOfficialAccountEligibility(account: {
  platform: string;
  label: string;
  verifiedIdentity?: boolean;
  scopes?: readonly string[];
}): OfficialEligibility {
  void account;
  return {
    eligible: false,
    status: "unverified",
    reason: "Official account eligibility requires verified external identity and scopes.",
  };
}

export class PublishingService {
  private readonly records = new Map<string, PlacementRecord>();
  private readonly attempts = new Map<string, PlacementRecord>();
  private readonly inflight = new Map<string, Promise<PlacementRecord>>();
  private readonly adapters: Record<PublishPlacement, FixtureAdapter>;
  private nextId = 1;

  constructor(adapters?: Partial<Record<PublishPlacement, FixtureAdapter>>, env: PublishingEnv = process.env) {
    const defaults = createDefaultFixtureAdapters(env);
    this.adapters = {
      instagram_reels: adapters?.instagram_reels ?? defaults.instagram_reels,
      youtube_shorts: adapters?.youtube_shorts ?? defaults.youtube_shorts,
      youtube_longform: adapters?.youtube_longform ?? defaults.youtube_longform,
    };
  }

  list(channelId: string) {
    return [...this.records.values()].filter((row) => row.channelId === channelId).map(copyRecord);
  }

  get(channelId: string, contentId: string, revisionId: string, placement: PublishPlacement) {
    const record = this.records.get(placementKey({ channelId, contentId, revisionId, placement }));
    return record ? copyRecord(record) : null;
  }

  async publish(request: PublishRequest): Promise<PlacementRecord> {
    this.assertRequest(request);
    const priorAttempt = this.attempts.get(request.attemptId);
    if (priorAttempt) return copyRecord(priorAttempt);

    const key = placementKey(request);
    const pending = this.inflight.get(key);
    if (pending) {
      await pending;
      const current = this.records.get(key);
      if (current) {
        this.attempts.set(request.attemptId, current);
        return copyRecord(current);
      }
    }

    const work = this.publishOnce(request, key);
    this.inflight.set(key, work);
    try {
      return copyRecord(await work);
    } finally {
      this.inflight.delete(key);
    }
  }

  async reconcile(channelId: string, contentId: string, revisionId: string, placement: PublishPlacement, action: ReconcileAction) {
    const key = placementKey({ channelId, contentId, revisionId, placement });
    const record = this.records.get(key);
    if (!record || record.channelId !== channelId) throw new HttpError("Placement not found.", 404);
    if (record.status !== "unknown" || record.platformMediaId) {
      throw new HttpError("Only an unknown publication without a platform media ID can be reconciled.", 409);
    }

    if (action.action === "attach-media-id") {
      const platformMediaId = action.platformMediaId.trim();
      if (!platformMediaId) throw new HttpError("Platform media ID is required.", 422);
      const duplicate = [...this.records.values()].find((row) => row.platformMediaId === platformMediaId);
      if (duplicate) throw new HttpError("That platform media ID is already attached to another placement.", 409);
      record.status = record.scheduledAt ? "scheduled" : "uploaded";
      record.platformMediaId = platformMediaId;
      record.exportPackage = null;
      this.attempts.set(record.attemptId, record);
      return copyRecord(record);
    }

    if (action.confirmation !== CONFIRM_PUBLISH_NOT_ACCEPTED) {
      throw new HttpError("Explicit confirmation that the platform has no publication is required before retry is unlocked.", 422);
    }
    this.records.delete(key);
    this.attempts.delete(record.attemptId);
    return copyRecord({ ...record, status: "blocked", platformMediaId: null });
  }

  private assertRequest(request: PublishRequest) {
    if (!request.attemptId.trim()) throw new HttpError("Attempt ID is required.", 422);
    if (!request.channelId.trim() || !request.contentId.trim() || !request.revisionId.trim()) {
      throw new HttpError("Channel, content, and revision are required.", 422);
    }
    if (!PUBLISH_PLACEMENTS.includes(request.placement)) throw new HttpError("Unknown placement.", 422);
    if (!request.accountLabel.trim()) throw new HttpError("Account label is required.", 422);
    if (!request.metadata.title.trim()) throw new HttpError("Title is required.", 422);
    if (request.metadata.aspect !== requiredAspect(request.placement)) {
      throw new HttpError(
        request.placement === "youtube_longform"
          ? "Long-form placement requires 16:9 metadata."
          : "Short placement requires 9:16 metadata.",
        422,
      );
    }
  }

  private async publishOnce(request: PublishRequest, key: string): Promise<PlacementRecord> {
    const existing = this.records.get(key);
    if (existing) {
      if (existing.status === "unknown" || existing.status === "uploading") {
        throw new HttpError("Publication outcome is unknown. Reconcile before retrying.", 409);
      }
      this.attempts.set(request.attemptId, existing);
      return existing;
    }

    const privacy = request.metadata.privacy ?? "private";
    const scheduledAt = request.metadata.scheduledAt?.trim() || null;
    if (scheduledAt && Number.isNaN(Date.parse(scheduledAt))) {
      throw new HttpError("Invalid scheduled publish date.", 422);
    }
    const tags = normalizeTags(request.metadata.tags);
    const title = request.metadata.title.trim().slice(0, 100);
    const description = request.metadata.description.trim().slice(0, 5000);

    if (privacy === "public") {
      return this.writeRecord(request, key, {
        status: "exported",
        privacy,
        scheduledAt,
        platformMediaId: null,
        title,
        description,
        tags,
        exportPackage: {
          placement: request.placement,
          title,
          description,
          tags,
          aspect: request.metadata.aspect,
          reason: "Public publish is blocked. Export the package instead.",
        },
      });
    }

    const uploading = this.writeRecord(request, key, {
      status: "uploading",
      privacy: scheduledAt ? "private" : privacy,
      scheduledAt,
      platformMediaId: null,
      title,
      description,
      tags,
      exportPackage: null,
    });

    const result = await this.adapters[request.placement].publish({
      placement: request.placement,
      attemptId: request.attemptId,
      title,
      description,
      privacy: uploading.privacy,
      scheduledAt,
      aspect: request.metadata.aspect,
    });

    if (result.outcome === "unknown") {
      uploading.status = "unknown";
      this.attempts.set(request.attemptId, uploading);
      return uploading;
    }
    if (result.outcome === "rejected") {
      this.records.delete(key);
      this.attempts.delete(request.attemptId);
      throw new HttpError(result.reason, 422);
    }

    uploading.status = scheduledAt ? "scheduled" : "uploaded";
    uploading.platformMediaId = result.platformMediaId;
    this.attempts.set(request.attemptId, uploading);
    return uploading;
  }

  private writeRecord(
    request: PublishRequest,
    key: string,
    data: Pick<PlacementRecord, "status" | "privacy" | "scheduledAt" | "platformMediaId" | "exportPackage" | "title" | "description" | "tags">,
  ) {
    const record: PlacementRecord = {
      id: `plc-${this.nextId++}`,
      channelId: request.channelId,
      contentId: request.contentId,
      revisionId: request.revisionId,
      placement: request.placement,
      accountLabel: request.accountLabel.trim(),
      attemptId: request.attemptId,
      aspect: request.metadata.aspect,
      ...data,
    };
    this.records.set(key, record);
    this.attempts.set(request.attemptId, record);
    return record;
  }
}
