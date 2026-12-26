import { describe, expect, it } from "vitest";
import { buildEvidenceDimensions } from "@/lib/scoring/build-dimensions";
import { scoreOpportunity } from "@/lib/scoring/opportunity";

describe("evidence dimensions", () => {
  it("leaves search demand unavailable without a stored pageview signal", () => {
    const dims = buildEvidenceDimensions({});
    const demand = dims.find((d) => d.id === "search_demand");
    expect(demand?.available).toBe(false);
    expect(demand?.value).toBeNull();
    const scored = scoreOpportunity(dims);
    expect(scored.label.toLowerCase()).not.toContain("viral");
  });

  it("tags judged dimensions separately from measured ones", () => {
    const dims = buildEvidenceDimensions({ pageviews: 12000, judged: { hook_strength: 70 } });
    expect(dims.find((d) => d.id === "search_demand")?.kind).toBe("measured");
    expect(dims.find((d) => d.id === "hook_strength")?.kind).toBe("judged");
  });
});
