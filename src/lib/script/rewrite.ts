import type { CritiqueRubric } from "@/lib/script/critic";

export type ScriptBeatLine = { name: string; text: string; evidenceId?: string | null };

export function rewriteWeakBeats(input: {
  hook: string;
  beats: ScriptBeatLine[];
  rubric: CritiqueRubric;
  threshold?: number;
}) {
  const threshold = input.threshold ?? 3;
  const beatName =
    input.rubric.hook < threshold
      ? "hook"
      : input.rubric.weakestBeat ||
        input.beats.find((b) => b.text.includes(input.rubric.weakestLine.slice(0, 24)))?.name ||
        "hook";

  if (beatName === "hook" && input.rubric.hook < threshold) {
    const tightened = input.hook.replace(/^(hi|hello|hey)[,!.\s]+/i, "").trim();
    // Never cut a hook mid-sentence (session 2 shipped "a sudden power…"). A long hook keeps its first
    // complete clause when that clause still says something; otherwise it stays whole.
    const firstClause = tightened.split(/(?<=[.!?])\s+/)[0] ?? tightened;
    const hook = (firstClause.split(/\s+/).length >= 6 ? firstClause : tightened) || "One concrete reason this matters in the next ten seconds.";
    return { hook, beats: input.beats, rewrittenBeat: "hook" as const };
  }

  const beats = input.beats.map((beat) => {
    if (beat.name !== beatName) return beat;
  const trimmed = beat.text.trim();
    if (!trimmed) return { ...beat, text: "Make this beat one specific image the viewer can picture." };
    return { ...beat, text: trimmed.replace(/\b(very|really|basically|actually)\b/gi, "").replace(/\s+/g, " ").trim() };
  });
  return { hook: input.hook, beats, rewrittenBeat: beatName };
}