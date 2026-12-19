export type ScoreKind = "measured" | "derived" | "judged" | "owner";

export type OpportunityDimension = {
  id: string;
  label: string;
  kind: ScoreKind;
  value: number | null;
  confidence: number;
  available: boolean;
  reason?: string;
};

const JUDGED_WEIGHT_CAP = 0.4;

export function scoreOpportunity(dimensions: OpportunityDimension[]) {
  const available = dimensions.filter((d) => d.available && d.value !== null);
  const coveragePercent = dimensions.length ? (available.length / dimensions.length) * 100 : 0;
  const measured = available.filter((d) => d.kind === "measured" || d.kind === "derived");
  const judged = available.filter((d) => d.kind === "judged");
  const measuredWeight = measured.reduce((sum, d) => sum + d.confidence, 0) || 1;
  const judgedWeightRaw = judged.reduce((sum, d) => sum + d.confidence, 0);
  const judgedWeight = Math.min(judgedWeightRaw, measuredWeight * JUDGED_WEIGHT_CAP);
  const measuredScore =
    measured.reduce((sum, d) => sum + (d.value || 0) * d.confidence, 0) / measuredWeight || 0;
  const judgedScore =
    judged.length && judgedWeight > 0
      ? judged.reduce((sum, d) => sum + (d.value || 0) * d.confidence, 0) / judgedWeightRaw
      : 0;
  const totalWeight = measuredWeight + judgedWeight;
  const score =
    coveragePercent < 40
      ? null
      : totalWeight
        ? (measuredScore * measuredWeight + judgedScore * judgedWeight) / totalWeight
        : null;
  const status = coveragePercent < 40 ? "hypothesis" : "opportunity";
  return {
    score,
    coveragePercent,
    status,
    label:
      coveragePercent < 40
        ? "Hypothesis — evidence coverage below 40%."
        : "Opportunity on available evidence. Decision aid, not a forecast.",
  };
}

export function sampleMoneyExplainerDimensions(partial: Partial<Record<string, number>>): OpportunityDimension[] {
  const defs: Array<Omit<OpportunityDimension, "value" | "available">> = [
    { id: "search_demand", label: "Search demand", kind: "measured", confidence: 0.9 },
    { id: "trend_slope", label: "Trend slope", kind: "measured", confidence: 0.75 },
    { id: "saturation", label: "Saturation (inverse)", kind: "measured", confidence: 0.8 },
    { id: "audience_fit", label: "Audience fit", kind: "derived", confidence: 0.7 },
    { id: "pillar_retention", label: "Past pillar retention", kind: "measured", confidence: 0.65 },
    { id: "hook_strength", label: "Hook strength", kind: "judged", confidence: 0.6 },
    { id: "novelty", label: "Novelty", kind: "judged", confidence: 0.6 },
    { id: "shareability", label: "Shareability", kind: "judged", confidence: 0.55 },
    { id: "emotional_impact", label: "Emotional impact", kind: "judged", confidence: 0.5 },
    { id: "production_feasibility", label: "Production feasibility", kind: "derived", confidence: 0.85 },
    { id: "source_reliability", label: "Source reliability", kind: "derived", confidence: 0.8 },
  ];
  return defs.map((d) => {
    const value = partial[d.id];
    const available = value !== undefined;
    return { ...d, value: available ? value : null, available };
  });
}