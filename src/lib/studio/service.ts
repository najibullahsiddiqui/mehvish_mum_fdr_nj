/** What the dashboard does with studio runs: create, list, inspect, control and change single scenes. */
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { HttpError } from "@/lib/api";
import { resolveMediaPath } from "@/lib/media/storage";
import { prisma } from "@/lib/prisma";
import { STUDIO_STEPS, studioDirectory } from "@/lib/studio/pipeline";
import { requestSchema, type StoryboardScene, type StudioRequest, type StudioScript } from "@/lib/studio/types";

export const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.enum(["pause", "resume", "cancel", "retry", "approve"]) }),
  z.object({ action: z.literal("regenerate"), sceneId: z.string().max(20), narration: z.string().trim().min(3).max(400).optional(), visual: z.string().trim().max(300).optional() }),
]);

const exists = (file: string) => stat(file).then((info) => info.isFile()).catch(() => false);
const readJson = async <T>(file: string) => readFile(file, "utf8").then((text) => JSON.parse(text) as T).catch(() => null);
const heartbeatFile = () => resolveMediaPath(["studio", "worker.json"]);

export async function workerAlive() {
  const beat = await readJson<{ at: string }>(heartbeatFile());
  return Boolean(beat && Date.now() - Date.parse(beat.at) < 30_000);
}

export async function createRun(input: unknown) {
  const request = requestSchema.parse(input);
  const channel = await prisma.channelProfile.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true } });
  if (!channel) throw new HttpError("Create a channel first.", 409);
  const project = await prisma.videoProject.create({
    data: {
      channelId: channel.id,
      topic: request.topic,
      pillar: request.category,
      videoType: request.platform === "youtube_long" ? "long" : "short",
      targetLength: `${request.durationSec} seconds`,
      language: "English",
      productionStage: "studio",
      productionPlan: { studio: request },
    },
  });
  return prisma.workflowRun.create({
    data: { channelId: channel.id, projectId: project.id, kind: "studio", mode: request.mode, status: "QUEUED", steps: { create: STUDIO_STEPS.map((name, position) => ({ name, position })) } },
  });
}

async function findRun(id: string) {
  const run = await prisma.workflowRun.findFirst({ where: { id, kind: "studio" }, include: { steps: { orderBy: { position: "asc" } } } });
  if (!run?.projectId) throw new HttpError("Video not found.", 404);
  return { ...run, projectId: run.projectId };
}

const summaryOf = (request: StudioRequest | undefined) => (request ? { platform: request.platform, category: request.category, style: request.style, durationSec: request.durationSec, voice: request.voice } : null);

export async function listRuns() {
  const runs = await prisma.workflowRun.findMany({ where: { kind: "studio" }, orderBy: { createdAt: "desc" }, take: 40, include: { steps: { orderBy: { position: "asc" } } } });
  const projects = await prisma.videoProject.findMany({ where: { id: { in: runs.map((run) => run.projectId!).filter(Boolean) } }, select: { id: true, topic: true, productionPlan: true } });
  return {
    workerAlive: await workerAlive(),
    runs: runs.map((run) => {
      const project = projects.find((item) => item.id === run.projectId);
      const current = run.steps.find((step) => step.status !== "COMPLETED");
      return {
        id: run.id,
        topic: project?.topic ?? "(deleted project)",
        ...summaryOf((project?.productionPlan as { studio?: StudioRequest } | null)?.studio),
        status: run.status,
        step: current?.name ?? "done",
        stepStatus: current?.status ?? "COMPLETED",
        note: (current?.checkpoint as { note?: string } | null)?.note ?? null,
        done: run.steps.filter((step) => step.status === "COMPLETED").length,
        total: run.steps.length,
        error: run.failureReason,
        createdAt: run.createdAt.toISOString(),
      };
    }),
  };
}

export async function runDetail(id: string) {
  const run = await findRun(id);
  const project = await prisma.videoProject.findUniqueOrThrow({ where: { id: run.projectId } });
  const [revision, brief, uploadPack] = await Promise.all([
    prisma.scriptVersion.findFirst({ where: { projectId: run.projectId }, orderBy: { createdAt: "desc" } }),
    prisma.researchBrief.findFirst({ where: { projectId: run.projectId }, orderBy: { createdAt: "desc" }, select: { topic: true, referenceLinks: true, videoPromise: true, mainPoints: true } }),
    prisma.uploadPack.findFirst({ where: { projectId: run.projectId }, orderBy: { createdAt: "desc" }, select: { finalTitle: true, description: true, titleOptions: true } }),
  ]);
  const directory = studioDirectory(run.projectId);
  const file = async (name: string) => ((await exists(path.join(directory, name))) ? path.join(directory, name) : null);
  const rendered = run.steps.find((step) => step.name === "render")?.status === "COMPLETED";
  const script = revision?.structuredOutput as unknown as StudioScript | null;
  const scenes = (revision?.beatsJson ?? []) as unknown as StoryboardScene[];
  const approval = await prisma.projectApproval.findFirst({ where: { projectId: run.projectId }, orderBy: { createdAt: "desc" } });
  return {
    id: run.id,
    projectId: run.projectId,
    status: run.status,
    error: run.failureReason,
    request: (project.productionPlan as { studio: StudioRequest }).studio,
    steps: run.steps.map((step) => ({ name: step.name, status: step.status, error: step.error, note: (step.checkpoint as { note?: string } | null)?.note ?? null })),
    brief,
    title: script?.title ?? project.topic,
    sources: script?.sources ?? [],
    scenes: await Promise.all(scenes.map(async (scene) => ({ id: scene.id, beat: scene.beat, narration: scene.narration, speaker: scene.speaker ?? null, environment: scene.environment, framing: scene.framing, camera: scene.camera, animation: scene.animation, transition: scene.transition, onScreenText: scene.onScreenText, sfx: scene.sfx, imagePrompt: scene.imagePrompt ?? null, preview: await file(path.join("storyboard", `${scene.id}.png`)) }))),
    video: rendered ? await file("final.mp4") : null,
    thumbnail: rendered ? await file("thumbnail.png") : null,
    captions: rendered ? await file("captions.srt") : null,
    publishingPack: await file("publishing-pack.md"),
    quality: rendered ? await readJson<{ technical: { passed: boolean; checks: Array<{ code: string; pass: boolean; value?: unknown }> }; creative: { passed: boolean; checks: Array<{ criterion: string; pass: boolean; evidence: string; scenes: string[] }> }; actualSec: number; targetSec: number }>(path.join(directory, "quality.json")) : null,
    uploadPack,
    approvedAt: rendered && approval && approval.createdAt > (run.steps.find((step) => step.name === "render")?.finishedAt ?? new Date()) ? approval.createdAt.toISOString() : null,
    workerAlive: await workerAlive(),
  };
}

/** Marks the steps from `from` onwards as not done and queues the run again. */
async function redoFrom(runId: string, from: (typeof STUDIO_STEPS)[number]) {
  await prisma.workflowStep.updateMany({ where: { runId, position: { gte: STUDIO_STEPS.indexOf(from) } }, data: { status: "PENDING", error: null, finishedAt: null } });
  await prisma.workflowRun.update({ where: { id: runId }, data: { status: "QUEUED", cancelRequested: false, failureReason: null, outcome: null, leaseOwner: null, leaseUntil: null } });
}

export async function controlRun(id: string, input: z.infer<typeof actionSchema>) {
  const run = await findRun(id);
  const busy = run.status === "QUEUED" || run.status === "RUNNING";
  if (input.action === "pause") {
    if (!busy) throw new HttpError("Only a queued or running video can be paused.", 409);
    await prisma.workflowRun.update({ where: { id }, data: { status: "PAUSED", leaseOwner: null, leaseUntil: null } });
  } else if (input.action === "resume") {
    if (run.status !== "PAUSED") throw new HttpError("This video is not paused.", 409);
    await prisma.workflowStep.updateMany({ where: { runId: id, status: "WAITING_REVIEW" }, data: { status: "PENDING", checkpoint: { reviewed: true } } });
    await prisma.workflowRun.update({ where: { id }, data: { status: "QUEUED" } });
  } else if (input.action === "cancel") {
    await prisma.workflowRun.update({ where: { id }, data: { cancelRequested: true, status: "FAILED", failureReason: "Cancelled by owner.", leaseOwner: null, leaseUntil: null } });
  } else if (input.action === "retry") {
    if (run.status !== "FAILED" && run.status !== "UNKNOWN") throw new HttpError("Only a failed or cancelled video can be retried.", 409);
    const first = run.steps.find((step) => step.status !== "COMPLETED");
    await redoFrom(id, (first?.name ?? "research") as (typeof STUDIO_STEPS)[number]);
  } else if (input.action === "approve") {
    if (run.status !== "COMPLETED") throw new HttpError("Only a finished video can be approved.", 409);
    const report = await prisma.qualityReportRecord.findFirst({ where: { projectId: run.projectId }, orderBy: { createdAt: "desc" } });
    if (!report?.passed) throw new HttpError("The technical checks have not passed.", 409);
    const key = { projectId: run.projectId, revisionId: report.revisionId, checksum: report.checksum };
    await prisma.projectApproval.upsert({ where: { projectId_revisionId_checksum: key }, create: { ...key, qualityReportId: report.id }, update: {} });
  } else if (input.action === "regenerate") {
    if (busy) throw new HttpError("Pause the video before changing a scene.", 409);
    const revision = await prisma.scriptVersion.findFirstOrThrow({ where: { projectId: run.projectId }, orderBy: { createdAt: "desc" } });
    const scenes = revision.beatsJson as unknown as StoryboardScene[];
    const script = revision.structuredOutput as unknown as StudioScript;
    const scene = scenes.find((item) => item.id === input.sceneId);
    if (!scene) throw new HttpError("Scene not found.", 404);
    scene.seed += 7919;
    const line = script.lines.find((item) => item.id === input.sceneId);
    if (input.narration && line) {
      scene.narration = input.narration;
      line.narration = input.narration;
      line.origin = "written";
    }
    if (input.visual) {
      scene.environment = input.visual;
      if (scene.imagePrompt) scene.imagePrompt = [input.visual, ...scene.imagePrompt.split(", ").slice(-4)].join(", ");
    }
    await prisma.scriptVersion.update({ where: { id: revision.id }, data: { beatsJson: JSON.parse(JSON.stringify(scenes)), structuredOutput: JSON.parse(JSON.stringify(script)) } });
    await redoFrom(id, "assets");
  }
  return { id };
}
