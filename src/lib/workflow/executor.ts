import { prisma } from "@/lib/prisma";
import { renderStandardProject } from "@/lib/production/standard-render";
import { verifyProjectMedia } from "@/lib/quality/verify-media";
import { createExportHandoff } from "@/lib/export/handoff";
import { runLoggedJsonGeneration } from "@/lib/ai/generation-runner";
import { runRetentionScriptPipeline } from "@/lib/script/pipeline";
import { CREATOR_SYSTEM_PROMPT, buildResearchPrompt, buildScriptPrompt, buildUploadPackPrompt } from "@/lib/ai/prompts";
import { researchOutputSchema, scriptOutputSchema, uploadPackOutputSchema, type ScriptOutput } from "@/lib/ai/schemas";
import { loadChannelPromptContext } from "@/lib/channels/policy-store";
import { serializeChannel, serializeProject } from "@/lib/serializers";
import { getProjectOrThrow } from "@/lib/project-query";
import type { Prisma } from "@/generated/prisma/client";
import { executeStudioRun } from "@/lib/studio/pipeline";
import { claimWorkflow, completeWorkflow, beginWorkflowExecution, renewWorkflowLease } from "@/lib/workflow/store";

export const PRODUCE_STEPS = ["research", "script", "render", "quality", "upload_pack", "export"] as const;
export type ProduceStep = (typeof PRODUCE_STEPS)[number];

function sectionsToBody(output: ScriptOutput) {
  return output.sections
    .map((section) => {
      const example = section.example ? `\n\nExample: ${section.example}` : "";
      return `## ${section.heading}\n\n${section.narration}${example}`;
    })
    .join("\n\n");
}

async function ensureSteps(runId: string) {
  const existing = await prisma.workflowStep.findMany({ where: { runId } });
  if (existing.length === PRODUCE_STEPS.length) return existing;
  for (const [position, name] of PRODUCE_STEPS.entries()) {
    await prisma.workflowStep.upsert({
      where: { runId_name: { runId, name } },
      create: { runId, name, position, status: "PENDING" },
      update: {},
    });
  }
  return prisma.workflowStep.findMany({ where: { runId }, orderBy: { position: "asc" } });
}

async function markStep(runId: string, name: string, status: string, error?: string, checkpoint?: Prisma.InputJsonValue) {
  await prisma.workflowStep.update({
    where: { runId_name: { runId, name } },
    data: {
      status,
      error: error ?? null,
      checkpoint: checkpoint ?? undefined,
      attempt: { increment: status === "RUNNING" ? 1 : 0 },
      startedAt: status === "RUNNING" ? new Date() : undefined,
      finishedAt: status === "COMPLETED" || status === "FAILED" || status === "WAITING_REVIEW" ? new Date() : undefined,
    },
  });
  await prisma.workflowRun.update({ where: { id: runId }, data: { currentStep: name } });
}

async function runResearch(projectId: string, channelId: string) {
  const projectRecord = await getProjectOrThrow(projectId, channelId);
  if (projectRecord.researchBriefs.length > 0) return { reused: true, id: projectRecord.researchBriefs[0].id };
  const channelRecord = await prisma.channelProfile.findUnique({ where: { id: channelId } });
  const project = serializeProject(projectRecord);
  const channel = channelRecord ? serializeChannel(channelRecord) : null;
  const result = await runLoggedJsonGeneration({
    featureName: "research_desk",
    projectId,
    system: CREATOR_SYSTEM_PROMPT,
    prompt: buildResearchPrompt({
      topic: project.topic,
      channel,
      policyContext: await loadChannelPromptContext(channelId),
      referenceLinks: [],
    }),
    schema: researchOutputSchema,
    maxTokens: 2600,
  });
  const output = result.data;
  const brief = await prisma.researchBrief.create({
    data: {
      projectId,
      topic: project.topic,
      referenceLinks: [],
      viewerPain: output.viewerPain,
      videoPromise: output.videoPromise,
      mainPoints: output.mainPoints,
      examples: output.examples,
      commonMistakes: output.commonMistakes,
      contrarianAngle: output.contrarianAngle,
      hookAngles: output.hookAngles,
      titleAngles: output.titleAngles,
      rawOutput: output as Prisma.InputJsonValue,
    },
  });
  await prisma.videoProject.update({ where: { id: projectId }, data: { status: "researching" } });
  return { reused: false, id: brief.id };
}

async function runScript(projectId: string, channelId: string) {
  const projectRecord = await getProjectOrThrow(projectId, channelId);
  if (projectRecord.scripts.length > 0) return { reused: true, id: projectRecord.scripts[0].id };
  const channelRecord = await prisma.channelProfile.findUnique({ where: { id: channelId } });
  const project = serializeProject(projectRecord);
  const channel = channelRecord ? serializeChannel(channelRecord) : null;
  const scriptType = project.videoType.toLowerCase().includes("short") ? "shorts" : "long_form";
  const result = await runLoggedJsonGeneration({
    featureName: "script_studio",
    projectId,
    system: CREATOR_SYSTEM_PROMPT,
    prompt: buildScriptPrompt({
      project,
      channel,
      policyContext: await loadChannelPromptContext(channelId),
      scriptType,
    }),
    schema: scriptOutputSchema,
    maxTokens: 5000,
  });
  const output = result.data;
  const retention = await runRetentionScriptPipeline({
    projectId,
    templateId: scriptType === "shorts" ? "educational-short" : "explainer-long",
    hook: output.hook,
    beats: [
      { name: "intro", text: output.intro },
      ...output.sections.map((section) => ({
        name: section.heading.toLowerCase().replace(/\s+/g, "-").slice(0, 24),
        text: section.narration,
      })),
      { name: "cta", text: output.cta || output.outro },
    ],
    persist: true,
  });
  const script = await prisma.scriptVersion.create({
    data: {
      projectId,
      scriptType,
      versionName: "Workflow draft",
      hook: retention.hook,
      intro: output.intro,
      body: sectionsToBody(output),
      cta: output.cta,
      outro: output.outro,
      visualNotes: output.visualNotes,
      onScreenText: output.onScreenText,
      contentMarkdown: output.markdown,
      structuredOutput: output as Prisma.InputJsonValue,
      beatsJson: retention.beats,
      templateId: retention.templateId,
      critiqueSummary: retention.finalRubric,
    },
  });
  await prisma.videoProject.update({ where: { id: projectId }, data: { status: "scripting" } });
  return { reused: false, id: script.id };
}

async function runUploadPack(projectId: string, channelId: string) {
  const projectRecord = await getProjectOrThrow(projectId, channelId);
  if (projectRecord.uploadPacks.length > 0) return { reused: true, id: projectRecord.uploadPacks[0].id };
  const channelRecord = await prisma.channelProfile.findUnique({ where: { id: channelId } });
  const project = serializeProject(projectRecord);
  const channel = channelRecord ? serializeChannel(channelRecord) : null;
  const result = await runLoggedJsonGeneration({
    featureName: "upload_pack",
    projectId,
    system: CREATOR_SYSTEM_PROMPT,
    prompt: buildUploadPackPrompt({
      project,
      channel,
      policyContext: await loadChannelPromptContext(channelId),
    }),
    schema: uploadPackOutputSchema,
    maxTokens: 3600,
  });
  const output = result.data;
  const pack = await prisma.uploadPack.create({
    data: {
      projectId,
      titleOptions: output.titleOptions,
      finalTitle: output.finalTitle,
      description: output.description,
      tags: output.tags,
      hashtags: output.hashtags,
      chapters: output.chapters,
      pinnedComment: output.pinnedComment,
      communityPost: output.communityPost,
      shortsCutdownIdeas: output.shortsCutdownIdeas,
      uploadChecklist: output.uploadChecklist,
      rawOutput: output as Prisma.InputJsonValue,
    },
  });
  await prisma.videoProject.update({ where: { id: projectId }, data: { status: "upload_pack" } });
  return { reused: false, id: pack.id };
}

export async function executeProduceRun(run: { id: string; channelId: string; projectId: string | null; mode: string }) {
  if (!run.projectId) throw new Error("A produce workflow needs a project.");
  const steps = await ensureSteps(run.id);
  const project = await prisma.videoProject.findUnique({ where: { id: run.projectId }, select: { videoType: true } });
  const format = project?.videoType.toLowerCase().includes("long") ? "long" : "short";

  for (const step of steps) {
    const fresh = await prisma.workflowRun.findUnique({ where: { id: run.id } });
    if (!fresh) return "cancelled" as const;
    if (fresh.cancelRequested) return "cancelled" as const;
    if (fresh.status === "PAUSED") return "paused" as const;
    if (step.status === "COMPLETED") continue;
    if (step.name === "export" && run.mode === "approval") {
      await markStep(run.id, step.name, "WAITING_REVIEW");
      return "review" as const;
    }

    await markStep(run.id, step.name, "RUNNING");
    try {
      let checkpoint: Prisma.InputJsonValue = {};
      if (step.name === "research") checkpoint = await runResearch(run.projectId, run.channelId);
      else if (step.name === "script") checkpoint = await runScript(run.projectId, run.channelId);
      else if (step.name === "render") {
        const existing = await prisma.projectRender.findFirst({ where: { projectId: run.projectId }, orderBy: { createdAt: "desc" } });
        checkpoint = existing
          ? { reused: true, id: existing.id }
          : { reused: false, id: (await renderStandardProject({ projectId: run.projectId, channelId: run.channelId, format })).render.id };
      } else if (step.name === "quality") {
        const verified = await verifyProjectMedia(run.projectId, run.channelId);
        if (!verified.evaluation.pass) {
          throw new Error(verified.evaluation.failures.map((failure) => failure.message).join(" "));
        }
        checkpoint = { reportId: verified.report.id, passed: true };
      } else if (step.name === "upload_pack") checkpoint = await runUploadPack(run.projectId, run.channelId);
      else if (step.name === "export") {
        const placement = format === "long" ? "youtube_longform" : "youtube_shorts";
        const handoff = await createExportHandoff({ channelId: run.channelId, projectId: run.projectId, placement });
        checkpoint = { handoffId: handoff.id, published: false };
      }
      await markStep(run.id, step.name, "COMPLETED", undefined, checkpoint);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Step failed.";
      await markStep(run.id, step.name, "FAILED", message);
      await prisma.workflowRun.update({ where: { id: run.id }, data: { failureReason: message } });
      throw error;
    }
  }
  return "known" as const;
}

export async function retryProduceWorkflow(channelId: string, workflowId: string) {
  const run = await prisma.workflowRun.findFirst({ where: { id: workflowId, channelId } });
  if (!run) throw new Error("Not found.");
  if (run.status !== "FAILED") throw new Error("Only a failed workflow can be retried.");
  if (run.cancelRequested && run.failureReason === "Cancelled by owner.") {
    // Retry is allowed after an explicit owner retry request.
  }
  await prisma.workflowStep.updateMany({
    where: { runId: run.id, status: { in: ["FAILED", "RUNNING"] } },
    data: { status: "PENDING", error: null, finishedAt: null },
  });
  return prisma.workflowRun.update({
    where: { id: run.id },
    data: { status: "QUEUED", cancelRequested: false, failureReason: null, leaseOwner: null, leaseUntil: null },
  });
}

export async function sweepWorkflowWorker(workerId: string) {
  const claimed = await claimWorkflow(workerId);
  if (!claimed) return null;
  const fence = await beginWorkflowExecution(claimed.id, claimed.fence, workerId);
  if (fence === null) return null;
  const heartbeat = setInterval(() => {
    void renewWorkflowLease(claimed.id, workerId);
  }, 8_000);
  try {
    let outcome: "known" | "paused" | "cancelled" | "review" = "known";
    if (claimed.kind === "produce") {
      outcome = await executeProduceRun(claimed);
    } else if (claimed.kind === "studio") {
      outcome = await executeStudioRun(claimed);
    }
    if (outcome === "paused" || outcome === "review") {
      await prisma.workflowRun.updateMany({
        where: { id: claimed.id, fence, leaseOwner: workerId },
        data: { status: "PAUSED", leaseOwner: null, leaseUntil: null },
      });
      return prisma.workflowRun.findUnique({ where: { id: claimed.id } });
    }
    if (outcome === "cancelled") {
      await prisma.workflowRun.updateMany({
        where: { id: claimed.id, fence, leaseOwner: workerId },
        data: { status: "FAILED", failureReason: "Cancelled by owner.", leaseOwner: null, leaseUntil: null },
      });
      return prisma.workflowRun.findUnique({ where: { id: claimed.id } });
    }
    return completeWorkflow(claimed.id, fence, workerId, "known");
  } catch {
    await prisma.workflowRun.updateMany({
      where: { id: claimed.id, fence, leaseOwner: workerId },
      data: { status: "FAILED", leaseOwner: null, leaseUntil: null },
    });
    return prisma.workflowRun.findUnique({ where: { id: claimed.id } });
  } finally {
    clearInterval(heartbeat);
  }
}

export async function queueProduceWorkflow(channelId: string, projectId: string, mode: "manual" | "approval" | "autonomous") {
  const project = await prisma.videoProject.findUnique({ where: { id: projectId }, select: { channelId: true } });
  if (!project || project.channelId !== channelId) throw new Error("Not found.");
  const run = await prisma.workflowRun.create({
    data: { channelId, projectId, kind: "produce", mode, status: mode === "manual" ? "PAUSED" : "QUEUED" },
  });
  await ensureSteps(run.id);
  return run;
}
