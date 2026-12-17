import { requireEvidence, type SourceItem } from "./sources";

export type CalendarSlotDraft = {
  channelId: string;
  scheduledOn: string;
  title: string;
  claim: string;
  sourceId: string;
};

export type CalendarDecision =
  | { allowed: true; slot: CalendarSlotDraft }
  | { allowed: false; reason: "missing_evidence" | "rights_denied" | "invalid_date" };

const UTC_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A calendar slot may carry a factual claim only when that claim cites a
 * collected source whose rights are not denied.
 */
export function scheduleGroundedSlot(input: {
  channelId: string;
  scheduledOn: string;
  title: string;
  claim: string;
  sourceId?: string | null;
  sources: readonly SourceItem[];
}): CalendarDecision {
  const scheduledOn = input.scheduledOn.trim();
  if (!UTC_DAY.test(scheduledOn) || !Number.isFinite(Date.parse(`${scheduledOn}T00:00:00.000Z`))) {
    return { allowed: false, reason: "invalid_date" };
  }

  const decision = requireEvidence({ text: input.claim, sourceId: input.sourceId }, input.sources);
  if (!decision.allowed) {
    return { allowed: false, reason: decision.reason };
  }

  return {
    allowed: true,
    slot: {
      channelId: input.channelId,
      scheduledOn,
      title: input.title.trim(),
      claim: input.claim,
      sourceId: decision.sourceId,
    },
  };
}
