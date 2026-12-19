import { z } from "zod";

export const critiqueRubricSchema = z.object({
  hook: z.number().min(0).max(5),
  curiosityGap: z.number().min(0).max(5),
  specificity: z.number().min(0).max(5),
  escalation: z.number().min(0).max(5),
  payoff: z.number().min(0).max(5),
  repetition: z.number().min(0).max(5),
  naturalness: z.number().min(0).max(5),
  weakestLine: z.string(),
  weakestBeat: z.string().optional(),
});

export type CritiqueRubric = z.infer<typeof critiqueRubricSchema>;

export function scoreScriptHeuristic(input: { hook: string; beats: Array<{ name: string; text: string }> }): CritiqueRubric {
  const hookWords = input.hook.trim().split(/\s+/).filter(Boolean).length;
  const hookScore = hookWords <= 9 && !/^hi\b/i.test(input.hook) ? 4 : 2;
  const hasQuestion = input.hook.includes("?") || /\bwhy\b|\bhow\b/i.test(input.hook);
  const curiosityGap = hasQuestion ? 4 : 3;
  const specificity = /\d/.test(input.hook) ? 4 : 3;
  const escalation = input.beats.length >= 4 ? 4 : 3;
  const payoffBeat = input.beats.find((b) => /payoff|reveal|close|cta|loop/.test(b.name));
  const payoff = payoffBeat && payoffBeat.text.length > 20 ? 4 : 3;
  const joined = input.beats.map((b) => b.text).join(" ");
  const repetition = new Set(joined.toLowerCase().split(/\s+/)).size / Math.max(1, joined.split(/\s+/).length) > 0.55 ? 4 : 3;
  const naturalness = /[!]{2,}/.test(joined) ? 2 : 4;
  const weakestBeat =
    input.beats.find((b) => b.name === "hook")?.name ||
    input.beats[0]?.name ||
    "hook";
  const weakestLine = input.beats.find((b) => b.name === weakestBeat)?.text.slice(0, 120) || input.hook.slice(0, 120);
  return {
    hook: hookScore,
    curiosityGap,
    specificity,
    escalation,
    payoff,
    repetition,
    naturalness,
    weakestLine,
    weakestBeat,
  };
}

export function beatsBelowThreshold(rubric: CritiqueRubric, threshold = 3) {
  const entries = Object.entries(rubric).filter(([key]) =>
    ["hook", "curiosityGap", "specificity", "escalation", "payoff", "repetition", "naturalness"].includes(key),
  ) as Array<[keyof CritiqueRubric, number]>;
  return entries.filter(([, value]) => typeof value === "number" && value < threshold).map(([key]) => key);
}