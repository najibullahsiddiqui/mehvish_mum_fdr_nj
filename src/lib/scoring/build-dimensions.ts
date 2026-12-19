import type { OpportunityDimension } from "@/lib/scoring/opportunity";

export function buildEvidenceDimensions(input: {
  pageviews?: number | null;
  historyCount?: number;
  similarTopicCount?: number;
  productionFeasible?: boolean;
  sourceCount?: number;
  judged?: Partial<Record<"hook_strength" | "novelty" | "shareability" | "emotional_impact", number>>;
}): OpportunityDimension[] {
  const pageviews = input.pageviews ?? null;
  const demand = pageviews === null ? null : Math.max(1, Math.min(100, Math.round(Math.log10(pageviews + 1) * 20)));
  return [
    {
      id: "search_demand",
      label: "Search demand",
      kind: "measured",
      value: demand,
      confidence: 0.7,
      available: demand !== null,
      reason: demand === null ? "No Wikipedia pageview signal stored." : "Derived from stored Wikipedia pageviews, not a platform trend API.",
    },
    {
      id: "trend_slope",
      label: "Trend slope",
      kind: "measured",
      value: null,
      confidence: 0.5,
      available: false,
      reason: "No time-series trend source is configured.",
    },
    {
      id: "saturation",
      label: "Saturation (inverse)",
      kind: "derived",
      value: input.similarTopicCount === undefined ? null : Math.max(10, 100 - input.similarTopicCount * 12),
      confidence: 0.55,
      available: input.similarTopicCount !== undefined,
      reason: "Inverse of similar topics already on this channel.",
    },
    {
      id: "audience_fit",
      label: "Audience fit",
      kind: "derived",
      value: (input.historyCount ?? 0) > 0 ? 70 : null,
      confidence: 0.5,
      available: (input.historyCount ?? 0) > 0,
      reason: "Uses channel history count only.",
    },
    {
      id: "pillar_retention",
      label: "Past pillar retention",
      kind: "measured",
      value: null,
      confidence: 0.65,
      available: false,
      reason: "No published retention analytics imported yet.",
    },
    {
      id: "hook_strength",
      label: "Hook strength",
      kind: "judged",
      value: input.judged?.hook_strength ?? null,
      confidence: 0.45,
      available: input.judged?.hook_strength !== undefined,
      reason: "Heuristic or LLM judgment, not a measurement.",
    },
    {
      id: "novelty",
      label: "Novelty",
      kind: "judged",
      value: input.judged?.novelty ?? null,
      confidence: 0.45,
      available: input.judged?.novelty !== undefined,
    },
    {
      id: "shareability",
      label: "Shareability",
      kind: "judged",
      value: input.judged?.shareability ?? null,
      confidence: 0.4,
      available: input.judged?.shareability !== undefined,
    },
    {
      id: "emotional_impact",
      label: "Emotional impact",
      kind: "judged",
      value: input.judged?.emotional_impact ?? null,
      confidence: 0.4,
      available: input.judged?.emotional_impact !== undefined,
    },
    {
      id: "production_feasibility",
      label: "Production feasibility",
      kind: "derived",
      value: input.productionFeasible === false ? 35 : 85,
      confidence: 0.8,
      available: true,
      reason: "Local FFmpeg and Windows speech path.",
    },
    {
      id: "source_reliability",
      label: "Source reliability",
      kind: "derived",
      value: (input.sourceCount ?? 0) > 0 ? 75 : 40,
      confidence: 0.6,
      available: true,
      reason: "Counts permitted local or Wikipedia sources.",
    },
  ];
}
