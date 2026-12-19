import { prisma } from "@/lib/prisma";
import { resolveTemplate, type ScriptTemplateId } from "@/lib/script/beats";
import { beatsBelowThreshold, critiqueRubricSchema, scoreScriptHeuristic } from "@/lib/script/critic";
import { lintRetentionScript } from "@/lib/script/lints";
import { rewriteWeakBeats, type ScriptBeatLine } from "@/lib/script/rewrite";

export type RetentionScript = {
  templateId: ScriptTemplateId;
  hook: string;
  beats: ScriptBeatLine[];
  lintPass: boolean;
  lintIssues: ReturnType<typeof lintRetentionScript>["issues"];
  rounds: number;
  finalRubric: ReturnType<typeof scoreScriptHeuristic>;
};

export async function runRetentionScriptPipeline(input: {
  projectId: string;
  templateId?: ScriptTemplateId | string;
  hook: string;
  beats: ScriptBeatLine[];
  maxRounds?: number;
  persist?: boolean;
  factualMode?: boolean;
}): Promise<RetentionScript> {
  const template = resolveTemplate(input.templateId);
  const maxRounds = Math.min(3, Math.max(1, input.maxRounds ?? 2));
  let hook = input.hook;
  let beats = input.beats;
  let round = 0;
  let rubric = scoreScriptHeuristic({ hook, beats });

  while (round < maxRounds) {
    round += 1;
    const below = beatsBelowThreshold(rubric);
    if (!below.length && rubric.hook >= 3) break;
    const rewritten = rewriteWeakBeats({ hook, beats, rubric });
    hook = rewritten.hook;
    beats = rewritten.beats;
    rubric = scoreScriptHeuristic({ hook, beats });
    if (input.persist) {
      const draft = await prisma.scriptDraft.create({
        data: {
          projectId: input.projectId,
          templateId: template.id,
          round,
          providerRole: "critic",
          beatsJson: template.beats,
          scriptJson: { hook, beats },
        },
      });
      const parsed = critiqueRubricSchema.parse(rubric);
      await prisma.scriptCritique.create({
        data: {
          scriptDraftId: draft.id,
          round,
          rubric: parsed,
          weakestLine: parsed.weakestLine,
          passed: below.length === 0,
        },
      });
    }
  }

  const lint = lintRetentionScript({
    templateId: template.id,
    hook,
    beats,
    factualMode: input.factualMode,
  });

  return {
    templateId: template.id,
    hook,
    beats,
    lintPass: lint.pass,
    lintIssues: lint.issues,
    rounds: round,
    finalRubric: rubric,
  };
}