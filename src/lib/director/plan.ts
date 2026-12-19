import { resolveTemplate } from "@/lib/script/beats";
import { scoreOpportunity, sampleMoneyExplainerDimensions } from "@/lib/scoring/opportunity";
import { readStudioReadiness } from "@/lib/ai/studio-readiness";

export type DirectorMode = "manual" | "approval" | "autonomous";

export type ProductionPlan = {
  prompt: string;
  format: "short" | "long";
  durationSec: number;
  language: string;
  tone: string;
  templateId: string;
  opportunity: ReturnType<typeof scoreOpportunity>;
  hooks: string[];
  beats: Array<{ name: string; targetSec: number; purpose: string }>;
  assetPlan: { stockClips: number; motionCards: number; paidGenerations: number };
  voice: string;
  editTemplate: string;
  estimatedMinutes: [number, number];
  estimatedCostInr: number;
  gates: string[];
  mode: DirectorMode;
  llmLabel: "genuine" | "mock";
  blockers: string[];
};

function detectFormat(prompt: string) {
  if (/\b(long|documentary|8\s*min|10\s*min)\b/i.test(prompt)) return "long" as const;
  return "short" as const;
}

function durationFromPrompt(prompt: string, format: "short" | "long") {
  const match = prompt.match(/(\d+)\s*[- ]?\s*second|\b(\d+)s\b/i);
  if (match) return Number(match[1] || match[2]);
  return format === "long" ? 480 : 45;
}

export async function buildCreativeDirectorPlan(prompt: string, mode: DirectorMode = "approval"): Promise<ProductionPlan> {
  const readiness = await readStudioReadiness();
  const format = detectFormat(prompt);
  const durationSec = durationFromPrompt(prompt, format);
  const template = resolveTemplate(format === "long" ? "explainer-long" : "educational-short");
  const opportunity = scoreOpportunity(
    sampleMoneyExplainerDimensions({
      search_demand: 72,
      trend_slope: 55,
      saturation: 64,
      audience_fit: 80,
      hook_strength: 74,
      novelty: 70,
      shareability: 66,
      emotional_impact: 58,
      production_feasibility: 90,
      source_reliability: 85,
    }),
  );
  const llmLabel = readiness.services.genuineLlm ? "genuine" : "mock";
  return {
    prompt,
    format,
    durationSec,
    language: /\benglish\b/i.test(prompt) ? "en" : "en",
    tone: /\bcurious\b/i.test(prompt) ? "curious" : "clear",
    templateId: template.id,
    opportunity,
    hooks: [
      "The hidden rule that makes this number feel wrong.",
      "Everyone repeats this myth — the receipts say otherwise.",
      "If you only remember one thing, remember this pattern.",
    ],
    beats: template.beats,
    assetPlan: { stockClips: 6, motionCards: 4, paidGenerations: 0 },
    voice: readiness.services.kokoro ? "kokoro" : "windows-speech",
    editTemplate: format === "long" ? "documentary-long" : "explainer-short",
    estimatedMinutes: format === "long" ? [60, 180] : [15, 35],
    estimatedCostInr: 0,
    gates: mode === "autonomous" ? ["rights", "paid_spend"] : ["hook", "script", "final_review", "rights"],
    mode,
    llmLabel,
    blockers: readiness.blockers,
  };
}