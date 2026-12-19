import { describe, expect, it } from "vitest";
import { sampleMoneyExplainerDimensions, scoreOpportunity } from "@/lib/scoring/opportunity";

describe("opportunity scoring", () => {
  it("marks low coverage as hypothesis", () => {
    const dims = sampleMoneyExplainerDimensions({});
    const scored = scoreOpportunity(dims);
    expect(scored.status).toBe("hypothesis");
    expect(scored.score).toBeNull();
  });

  it("never returns a score without coverage context", () => {
    const dims = sampleMoneyExplainerDimensions({ search_demand: 72, production_feasibility: 90 });
    const scored = scoreOpportunity(dims);
    expect(scored.coveragePercent).toBeGreaterThan(0);
    expect(scored.label.toLowerCase()).toMatch(/hypothesis|opportunity/);
  });
});