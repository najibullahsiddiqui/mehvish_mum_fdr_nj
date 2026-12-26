import { describe, expect, it } from "vitest";
import { planSeriesSlots } from "@/lib/director/series-plan";

describe("series planning", () => {
  it("spaces local episode drafts weekly without publishing", () => {
    const slots = planSeriesSlots({ seriesTitle: "Random Rooms", episodeCount: 2, startDate: "2026-12-21" });
    expect(slots).toHaveLength(2);
    expect(slots[1]?.scheduledOn).toBe("2026-12-28");
    expect(slots[0]?.note).toContain("manual");
  });
});
