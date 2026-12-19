import { z } from "zod";

export const SCRIPT_TEMPLATE_IDS = [
  "educational-short",
  "facts",
  "mystery",
  "story-short",
  "comedy",
  "explainer-long",
  "documentary-long",
] as const;

export type ScriptTemplateId = (typeof SCRIPT_TEMPLATE_IDS)[number];

export const beatSchema = z.object({
  name: z.string(),
  targetSec: z.number().positive(),
  purpose: z.string(),
});

export const templateSchema = z.object({
  id: z.enum(SCRIPT_TEMPLATE_IDS),
  label: z.string(),
  targetDurationSec: z.number().positive(),
  wpsMin: z.number().positive(),
  wpsMax: z.number().positive(),
  beats: z.array(beatSchema).min(3),
});

export type ScriptTemplate = z.infer<typeof templateSchema>;

export const SCRIPT_TEMPLATES: Record<ScriptTemplateId, ScriptTemplate> = {
  "educational-short": {
    id: "educational-short",
    label: "Educational short",
    targetDurationSec: 45,
    wpsMin: 2.2,
    wpsMax: 3.4,
    beats: [
      { name: "hook", targetSec: 3, purpose: "Promise a concrete payoff in one breath." },
      { name: "problem", targetSec: 8, purpose: "Name the viewer pain with specificity." },
      { name: "mechanism", targetSec: 18, purpose: "Explain how it works in plain steps." },
      { name: "example", targetSec: 10, purpose: "Ground the idea with one example." },
      { name: "payoff", targetSec: 4, purpose: "Deliver the promised takeaway." },
      { name: "cta", targetSec: 2, purpose: "One next action only." },
    ],
  },
  facts: {
    id: "facts",
    label: "Rapid facts",
    targetDurationSec: 35,
    wpsMin: 2.5,
    wpsMax: 3.8,
    beats: [
      { name: "hook", targetSec: 3, purpose: "Surprising number or contrast." },
      { name: "fact-1", targetSec: 8, purpose: "First fact with source." },
      { name: "fact-2", targetSec: 8, purpose: "Escalate stakes." },
      { name: "fact-3", targetSec: 8, purpose: "Third fact ties to viewer." },
      { name: "loop", targetSec: 6, purpose: "Callback to hook." },
      { name: "cta", targetSec: 2, purpose: "Follow for part two if earned." },
    ],
  },
  mystery: {
    id: "mystery",
    label: "Mystery short",
    targetDurationSec: 50,
    wpsMin: 2.0,
    wpsMax: 3.2,
    beats: [
      { name: "hook", targetSec: 4, purpose: "Open a curiosity gap." },
      { name: "setup", targetSec: 10, purpose: "Context without answering." },
      { name: "clue-1", targetSec: 10, purpose: "First clue." },
      { name: "clue-2", targetSec: 10, purpose: "Complicate the theory." },
      { name: "reveal", targetSec: 12, purpose: "Pay off the gap." },
      { name: "cta", targetSec: 4, purpose: "Invite comment with one question." },
    ],
  },
  "story-short": {
    id: "story-short",
    label: "Emotional story short",
    targetDurationSec: 55,
    wpsMin: 1.8,
    wpsMax: 2.8,
    beats: [
      { name: "hook", targetSec: 4, purpose: "Sensory moment in present tense." },
      { name: "before", targetSec: 12, purpose: "Show ordinary world." },
      { name: "turn", targetSec: 14, purpose: "Change that cannot be ignored." },
      { name: "struggle", targetSec: 15, purpose: "Friction with emotional cost." },
      { name: "change", targetSec: 8, purpose: "Visible shift." },
      { name: "close", targetSec: 6, purpose: "Quiet landing line." },
    ],
  },
  comedy: {
    id: "comedy",
    label: "Comedy short",
    targetDurationSec: 40,
    wpsMin: 2.4,
    wpsMax: 3.6,
    beats: [
      { name: "hook", targetSec: 3, purpose: "Unexpected framing." },
      { name: "setup", targetSec: 10, purpose: "Establish the absurd rule." },
      { name: "escalation", targetSec: 15, purpose: "Two tighter reversals." },
      { name: "button", targetSec: 8, purpose: "Tag on the hook." },
      { name: "cta", targetSec: 4, purpose: "Light CTA." },
    ],
  },
  "explainer-long": {
    id: "explainer-long",
    label: "Explainer long-form",
    targetDurationSec: 480,
    wpsMin: 2.0,
    wpsMax: 3.0,
    beats: [
      { name: "hook", targetSec: 15, purpose: "Why now." },
      { name: "chapter-1", targetSec: 90, purpose: "Foundations." },
      { name: "chapter-2", targetSec: 120, purpose: "Mechanism depth." },
      { name: "chapter-3", targetSec: 120, purpose: "Examples and edge cases." },
      { name: "chapter-4", targetSec: 100, purpose: "Implications." },
      { name: "cta", targetSec: 35, purpose: "Next step and sources." },
    ],
  },
  "documentary-long": {
    id: "documentary-long",
    label: "Documentary long-form",
    targetDurationSec: 600,
    wpsMin: 1.8,
    wpsMax: 2.6,
    beats: [
      { name: "cold-open", targetSec: 20, purpose: "Scene before thesis." },
      { name: "act-1", targetSec: 150, purpose: "Question and stakes." },
      { name: "act-2", targetSec: 200, purpose: "Investigation beats." },
      { name: "act-3", targetSec: 180, purpose: "Resolution with tension." },
      { name: "epilogue", targetSec: 50, purpose: "Human consequence." },
    ],
  },
};

export function resolveTemplate(id: string | undefined): ScriptTemplate {
  const key = (id?.trim() || "educational-short") as ScriptTemplateId;
  return SCRIPT_TEMPLATES[key] ?? SCRIPT_TEMPLATES["educational-short"];
}