import { z } from "zod";
import { runLoggedRoleJsonGeneration } from "@/lib/ai/llm-roles";
import { cleanNarration, type CreativeScript } from "@/lib/creative/script-check";
import type { ContentStyle } from "@/lib/creative/styles";
import type { FactSheetEntry } from "@/lib/creative/writer";

/** Rewrites one beat for a named reason (a creative gate correction), keeping the rest of the script. */
export async function rewriteBeat(input: { script: CreativeScript; style: ContentStyle; role: string; reason: string; projectId?: string | null; facts?: FactSheetEntry[] }): Promise<CreativeScript> {
  const index = input.script.beats.findIndex((beat) => beat.role === input.role);
  const spec = input.style.beats.find((beat) => beat.role === input.role);
  if (index < 0 || !spec) return input.script;
  const facts = input.facts?.length ? `Facts you may state (no others):\n${input.facts.map((fact) => `- ${fact.text}`).join("\n")}` : "";
  const result = await runLoggedRoleJsonGeneration({
    featureName: "creative_studio",
    role: "critic",
    projectId: input.projectId ?? null,
    system: "You revise one line of a short video script. Plain spoken English, complete sentences, no greetings, no calls to action, nothing unsafe. Return JSON only.",
    prompt: [
      `Title: ${input.script.title}. Logline: ${input.script.logline}`,
      facts,
      `Script:\n${input.script.beats.map((beat) => `${beat.role}: ${beat.narration}`).join("\n")}`,
      `Rewrite ONLY the ${input.role} beat (${spec.minWords} to ${spec.maxWords} words). Purpose: ${spec.purpose}`,
      `Reason: ${input.reason}`,
      'JSON: {"narration":""}',
    ].filter(Boolean).join("\n"),
    schema: z.object({ narration: z.string().min(1) }),
    temperature: 0.6,
    maxTokens: 400,
  });
  const narration = cleanNarration(result.data.narration);
  const beats = input.script.beats.map((beat, beatIndex) => (beatIndex === index ? { ...beat, narration, emphasis: beat.emphasis.filter((word) => narration.toLowerCase().includes(word.toLowerCase())) } : beat));
  return { ...input.script, beats };
}
