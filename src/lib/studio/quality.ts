/**
 * Creative checks, separate from technical QC. Each result states what was measured. They point out
 * weak spots for a person to judge; they say nothing about how an audience will respond.
 */
import { incompleteSentence, words } from "@/lib/creative/script-check";
import { repeats } from "@/lib/studio/ground";
import type { StoryboardScene, StudioScript } from "@/lib/studio/types";

export type CreativeCheck = { criterion: string; pass: boolean; evidence: string; scenes: string[] };

export function creativeChecks(input: { script: StudioScript; scenes: StoryboardScene[]; durationsSec: number[]; captionMaxCps: number; rejectedPictures: string[]; factual: boolean }): CreativeCheck[] {
  const { script, scenes, durationsSec } = input;
  const hook = script.lines[0]?.narration ?? "";
  const unfinished = script.lines.filter((line) => incompleteSentence(line.narration)).map((line) => line.id);
  const repeated = script.lines.filter((line, i) => repeats(line.narration, script.lines.slice(0, i).map((l) => l.narration))).map((line) => line.id);
  const long = scenes.filter((_, i) => durationsSec[i]! > 14).map((scene) => scene.id);
  const looks = scenes.map((scene) => scene.imagePrompt ?? JSON.stringify(scene.elements.map((e) => [e.type, e.x, e.talking])));
  const distinct = new Set(looks).size / Math.max(1, looks.length);
  const quoted = script.lines.filter((line) => line.origin === "source-sentence").length;
  const payoff = script.lines[script.lines.length - 1];
  const checks: CreativeCheck[] = [
    { criterion: "hook", pass: words(hook).length <= 18 && (/\?$/.test(hook) || /\d/.test(hook) || /\b(you|never|no|without|why|how)\b/i.test(hook)), evidence: `"${hook}" (${words(hook).length} words)`, scenes: scenes[0] ? [scenes[0].id] : [] },
    { criterion: "complete sentences", pass: !unfinished.length, evidence: `${unfinished.length} unfinished`, scenes: unfinished },
    { criterion: "no repetition", pass: !repeated.length, evidence: `${repeated.length} lines repeat earlier wording`, scenes: repeated },
    { criterion: "pacing", pass: !long.length, evidence: `longest scene ${Math.max(0, ...durationsSec).toFixed(1)} s`, scenes: long },
    { criterion: "visual variety", pass: distinct >= 0.6, evidence: `${Math.round(distinct * 100)}% of scenes look different`, scenes: [] },
    { criterion: "caption reading speed", pass: input.captionMaxCps <= 21, evidence: `${input.captionMaxCps.toFixed(1)} characters per second at most`, scenes: [] },
    { criterion: "ending", pass: Boolean(payoff && payoff.narration !== hook && /[.!?]$/.test(payoff.narration)), evidence: `"${payoff?.narration ?? ""}"`, scenes: scenes.length ? [scenes[scenes.length - 1]!.id] : [] },
    { criterion: "pictures without defects", pass: !input.rejectedPictures.length, evidence: `${input.rejectedPictures.length} pictures still flagged after retries`, scenes: input.rejectedPictures },
  ];
  if (input.factual) checks.push({ criterion: "told in our own words", pass: quoted / Math.max(1, script.lines.length) <= 0.5, evidence: `${quoted} of ${script.lines.length} lines are source sentences read as written`, scenes: script.lines.filter((l) => l.origin === "source-sentence").map((l) => l.id) });
  return checks;
}
