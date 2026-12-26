/** Two characters talking. A small model drifts into narration, so every line is checked and narration is refused. */
import { z } from "zod";
import { runLoggedRoleJsonGeneration } from "@/lib/ai/llm-roles";
import { words } from "@/lib/creative/script-check";
import { repeats } from "@/lib/studio/ground";
import type { ScriptLine, StudioRequest, StudioScript } from "@/lib/studio/types";

export type Speaker = { name: string; personality: string };

const schema = z.object({ title: z.string().default(""), lines: z.array(z.object({ speaker: z.string(), line: z.string() })).min(1).max(40) });

const STAGE = /[*()[\]{}]|\b(deadpans|sighs and says|narrator|scene|camera|voice ?over)\b/i;

/** Spoken words only: no third-person description of a character, no stage directions. */
export function isSpoken(line: string, speakers: string[]) {
  const names = speakers.join("|");
  if (STAGE.test(line)) return false;
  // "Rex pulls the toaster" or "Glitch's face" is description; "Glitch, stop." is speech.
  if (new RegExp(`\\b(${names})('s\\b|\\s+(?!and\\b|or\\b)[a-z]+(s|ed)\\b)`).test(line)) return false;
  if (/^(he|she|they)\s+[a-z]+(s|ed)\b/i.test(line)) return false;
  const count = words(line).length;
  return count >= 2 && count <= 22 && /[.!?]["']?$/.test(line);
}

export function usableLines(raw: Array<{ speaker: string; line: string }>, speakers: string[]) {
  const kept: Array<{ speaker: string; line: string }> = [];
  for (const item of raw) {
    const speaker = speakers.find((name) => name.toLowerCase() === item.speaker.trim().toLowerCase());
    const line = item.line.trim().replace(/^["“]|["”]$/g, "").replace(new RegExp(`^(${speakers.join("|")})\\s*:\\s*`, "i"), "");
    if (!speaker || !isSpoken(line, speakers) || repeats(line, kept.map((other) => other.line))) continue;
    kept.push({ speaker, line });
  }
  return kept;
}

export async function writeDialogueScript(input: { request: StudioRequest; projectId: string; cast: Speaker[]; progress?: (text: string) => Promise<void> }): Promise<StudioScript> {
  const { request, cast } = input;
  const names = cast.map((member) => member.name);
  const [first, second] = names as [string, string];
  const target = Math.max(6, Math.min(30, Math.round(request.durationSec / 3.4)));
  let best: ReturnType<typeof usableLines> = [];
  let title = "";
  for (let attempt = 1; attempt <= 4 && best.length < target * 0.85; attempt += 1) {
    await input.progress?.(`writing the dialogue, try ${attempt}`);
    const result = await runLoggedRoleJsonGeneration({
      featureName: "creative_studio",
      role: "draft",
      projectId: input.projectId,
      system: "You write short comedy dialogue. Every line is only the words the character says out loud. Never describe actions. Never use stage directions. Return JSON only.",
      prompt: `Characters:\n${cast.map((member) => `- ${member.name}: ${member.personality}`).join("\n")}\n\nSituation: ${request.topic}\n\nWrite ${target + 3} lines. ${first} and ${second} take turns, ${first} starts. Each line is 4 to 16 words, spoken directly to the other, using "I" and "you". Build three funny misunderstandings, each bigger than the last, and end with a punchline.\n\nExample of the form:\n{"title":"The Window","lines":[{"speaker":"${first}","line":"Can you crack a window? It is boiling in here."},{"speaker":"${second}","line":"Gladly. Which window do you want cracked, and how badly?"}]}\n\nJSON: {"title":"...","lines":[{"speaker":"...","line":"..."}]}`,
      schema,
      maxTokens: 1100,
      temperature: 0.75,
    }).catch(() => null);
    if (!result) continue;
    const kept = usableLines(result.data.lines, names).filter((item) => !item.line.startsWith("Can you crack a window") && !item.line.startsWith("Gladly. Which window"));
    if (kept.length > best.length) [best, title] = [kept, result.data.title.trim()];
  }
  if (best.length < 6) throw new Error(`The local model wrote only ${best.length} usable lines of dialogue. Retry, or describe the situation differently.`);
  const chosen = best.slice(0, target);
  const lines: ScriptLine[] = chosen.map((item, i) => {
    const beat = i === 0 ? "Setup" : i === chosen.length - 1 ? "Payoff" : "Exchange";
    return { id: `s${i + 1}`, beat, narration: item.line, speaker: item.speaker, emotion: beat === "Payoff" ? "humor" : "playful", visual: request.topic, sourceIds: [], origin: "written" };
  });
  const name = (title || request.topic).slice(0, 90);
  return { title: name, titleOptions: [name, `${first} and ${second}: ${name}`.slice(0, 100)], logline: request.topic, hookOptions: [lines[0]!.narration], lines, sources: [] };
}
