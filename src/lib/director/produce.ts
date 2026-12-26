import { prisma } from "@/lib/prisma";
import { buildCreativeDirectorPlan, type DirectorMode } from "@/lib/director/plan";
import { topicFromDirectorPrompt } from "@/lib/director/topic";
import { queueProduceWorkflow } from "@/lib/workflow/executor";

export async function produceFromDirector(input: {
  channelId: string;
  prompt: string;
  mode: DirectorMode;
}) {
  const plan = await buildCreativeDirectorPlan(input.prompt, input.mode, input.channelId);
  if (plan.originality.decision === "block") {
    throw new Error(plan.originality.message);
  }
  const channel = await prisma.channelProfile.findUnique({ where: { id: input.channelId } });
  if (!channel) throw new Error("Not found.");
  const project = await prisma.videoProject.create({
    data: {
      channelId: input.channelId,
      topic: topicFromDirectorPrompt(plan.prompt),
      pillar: channel.contentPillars[0] || "General",
      videoType: plan.format === "long" ? "Long-form" : "YouTube Short",
      targetLength: plan.format === "long" ? "5-8 minutes" : `${plan.durationSec} seconds`,
      language: plan.language === "hi" ? "Hindi" : "English",
      notes: `Creative Director ${plan.mode}. LLM ${plan.llmLabel}.`,
      productionStage: "plan",
      productionPlan: plan,
    },
  });
  await prisma.contentBrief.create({
    data: {
      projectId: project.id,
      objective: plan.prompt,
      format: plan.format,
      durationSec: plan.durationSec,
      language: plan.language,
      evidencePack: plan.opportunity,
    },
  });
  const workflow = await queueProduceWorkflow(input.channelId, project.id, input.mode);
  return { plan, projectId: project.id, workflowId: workflow.id, mockLlmBanner: plan.llmLabel === "mock" ? "MOCK OUTPUT — not genuine AI generation" : null };
}
