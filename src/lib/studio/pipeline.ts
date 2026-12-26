/**
 * One studio video as a recoverable workflow: research, script, storyboard, assets, render, quality,
 * pack. Each step saves its result in the database, so pause, cancel, retry and a restart resume it.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Prisma } from "@/generated/prisma/client";
import { resolveMediaPath } from "@/lib/media/storage";
import { prisma } from "@/lib/prisma";
import { runFfmpegMeasurement } from "@/lib/quality/measure";
import { resolveFfmpegBinary } from "@/lib/render/ffmpeg-bin";
import { probePlayableVideo } from "@/lib/render/probe";
import { cutout, ensureServices, paintScene, randomRoomsCast, roomPlate, unloadLanguageModel, voiceScene, type Picture, type Take } from "@/lib/studio/assets";
import { direct, type Puppet } from "@/lib/studio/direct";
import { creativeChecks } from "@/lib/studio/quality";
import { fetchArticle, type Article } from "@/lib/studio/research";
import { renderStudioVideo } from "@/lib/studio/render";
import { CATEGORIES, PLATFORMS, requestSchema, STYLES, type StoryboardScene, type StudioRequest, type StudioScript } from "@/lib/studio/types";
import { writeFactualScript, writeFictionScript } from "@/lib/studio/write";
import { localImageConfig, unloadLocalImageModel } from "@/lib/image/local-image";

export const STUDIO_STEPS = ["research", "script", "storyboard", "assets", "render", "quality", "pack"] as const;
export type StudioStep = (typeof STUDIO_STEPS)[number];

const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

export const studioDirectory = (projectId: string) => resolveMediaPath(["projects", projectId, "studio"]);

class Interrupted extends Error {
  constructor(public reason: "paused" | "cancelled") {
    super(reason);
  }
}

async function checkInterrupt(runId: string) {
  const run = await prisma.workflowRun.findUnique({ where: { id: runId }, select: { status: true, cancelRequested: true } });
  if (!run || run.cancelRequested) throw new Interrupted("cancelled");
  if (run.status === "PAUSED") throw new Interrupted("paused");
}

type Context = { runId: string; projectId: string; channelId: string; request: StudioRequest; directory: string; note: (text: string) => Promise<void> };

const latestScript = (projectId: string) => prisma.scriptVersion.findFirstOrThrow({ where: { projectId }, orderBy: { createdAt: "desc" } });

async function research(context: Context) {
  const { request, projectId, channelId } = context;
  if (!CATEGORIES[request.category].factual) return { skipped: "fiction needs no research" };
  const article = await fetchArticle(request.topic);
  const [intro, ...sections] = article.sections;
  await prisma.sourceSnapshot.upsert({
    where: { channelId_sourceKey: { channelId, sourceKey: article.url } },
    create: { channelId, sourceKey: article.url, adapter: "wikipedia", url: article.url, title: article.title, text: intro!.sentences.join(" "), fetchedAt: article.fetchedAt, rights: "allowed" },
    update: { text: intro!.sentences.join(" "), fetchedAt: article.fetchedAt },
  });
  await prisma.researchBrief.create({
    data: {
      projectId,
      topic: article.title,
      referenceLinks: [article.url],
      viewerPain: `${request.audience} know the name but not the story`,
      videoPromise: `What ${article.title} was and why it matters`,
      mainPoints: sections.slice(0, 8).map((section) => section.heading),
      examples: intro!.sentences.slice(0, 3),
      commonMistakes: [],
      contrarianAngle: "",
      hookAngles: [],
      titleAngles: [`${article.title}, explained`],
      rawOutput: json(article),
    },
  });
  return { article: article.title, url: article.url, views30d: article.views30d, sections: article.sections.length, license: article.license };
}

async function script(context: Context) {
  const { request, projectId } = context;
  let written: StudioScript;
  if (CATEGORIES[request.category].factual) {
    const brief = await prisma.researchBrief.findFirstOrThrow({ where: { projectId }, orderBy: { createdAt: "desc" } });
    written = await writeFactualScript({ article: brief.rawOutput as unknown as Article, request, projectId, progress: async (text) => { await checkInterrupt(context.runId); await context.note(text); } });
  } else {
    const cast = request.category === "random_rooms" ? (await randomRoomsCast()).cast : undefined;
    written = await writeFictionScript({ request, projectId, cast, progress: async (text) => { await checkInterrupt(context.runId); await context.note(text); } });
  }
  const last = written.lines.length - 1;
  await prisma.scriptVersion.create({
    data: {
      projectId,
      scriptType: request.platform === "youtube_long" ? "long_form" : "shorts",
      versionName: `Studio ${request.style}`,
      hook: written.lines[0]!.narration,
      intro: written.lines[1]?.narration ?? "",
      body: written.lines.slice(2, last).map((line) => line.narration).join("\n\n"),
      cta: "",
      outro: written.lines[last]!.narration,
      visualNotes: written.lines.map((line) => line.visual),
      onScreenText: [],
      contentMarkdown: `# ${written.title}\n\n${written.lines.map((line) => `${line.speaker ? `**${line.speaker}:** ` : ""}${line.narration}`).join("\n\n")}\n`,
      structuredOutput: json(written),
    },
  });
  return { title: written.title, lines: written.lines.length, fromSource: written.lines.filter((line) => line.origin === "source-sentence").length };
}

async function puppetsFor(request: StudioRequest) {
  if (request.style !== "puppet") return { puppets: [] as Puppet[], room: null };
  const { cast, rooms } = await randomRoomsCast();
  const topic = request.topic.toLowerCase();
  const room = rooms.find((item) => item.name.toLowerCase().split(/\W+/).some((word) => word.length > 3 && topic.includes(word))) ?? rooms.find((item) => item.code === "REX_APARTMENT") ?? rooms[0]!;
  const puppets = await Promise.all(cast.map(async (member) => ({ name: member.name, voice: member.voice, imagePath: await cutout(member.reference, member.name), room: room.name })));
  return { puppets, room };
}

async function storyboard(context: Context) {
  const { request, projectId } = context;
  const revision = await latestScript(projectId);
  if (request.style === "puppet") await ensureServices(true);
  const { puppets } = await puppetsFor(request);
  const scenes = direct(revision.structuredOutput as unknown as StudioScript, request, puppets);
  await prisma.scriptVersion.update({ where: { id: revision.id }, data: { beatsJson: json(scenes) } });
  return { scenes: scenes.length };
}

async function assets(context: Context) {
  const { request, projectId, directory } = context;
  const scenes = (await latestScript(projectId)).beatsJson as unknown as StoryboardScene[];
  const platform = PLATFORMS[request.platform];
  const portrait = platform.height > platform.width;
  const ffmpegPath = (await resolveFfmpegBinary("ffmpeg"))!;
  const picture = STYLES[request.style].kind === "picture";
  await ensureServices(picture || request.style === "puppet");
  await unloadLanguageModel();
  const takes: Take[] = [];
  for (const [i, scene] of scenes.entries()) {
    await checkInterrupt(context.runId);
    await context.note(`voice ${i + 1} of ${scenes.length}`);
    takes.push(await voiceScene(scene, directory, ffmpegPath));
  }
  const pictures: Array<Picture | null> = scenes.map(() => null);
  if (picture) {
    for (const [i, scene] of scenes.entries()) {
      await checkInterrupt(context.runId);
      await context.note(`picture ${i + 1} of ${scenes.length}`);
      pictures[i] = await paintScene(scene, directory, portrait);
    }
  } else if (request.style === "puppet") {
    const { room } = await puppetsFor(request);
    const plate = await roomPlate(room!, platform.width, platform.height);
    pictures.fill({ image: plate, accepted: true });
  }
  await unloadLocalImageModel().catch(() => undefined);
  await writeFile(path.join(directory, "assets.json"), JSON.stringify({ takes, pictures }));
  return { voices: takes.length, pictures: picture ? pictures.length : 0, imageModel: picture ? localImageConfig().baseUrl : null };
}

async function loadAssets(context: Context) {
  const scenes = (await latestScript(context.projectId)).beatsJson as unknown as StoryboardScene[];
  const saved = JSON.parse(await readFile(path.join(context.directory, "assets.json"), "utf8")) as { takes: Take[]; pictures: Array<Picture | null> };
  return { scenes, ...saved };
}

async function render(context: Context) {
  const { request, projectId, directory } = context;
  const revision = await latestScript(projectId);
  const written = revision.structuredOutput as unknown as StudioScript;
  const { scenes, takes, pictures } = await loadAssets(context);
  const platform = PLATFORMS[request.platform];
  const ffmpegPath = (await resolveFfmpegBinary("ffmpeg"))!;
  await context.note("drawing and editing the video");
  const result = await renderStudioVideo({ directory, ffmpegPath, frame: { width: platform.width, height: platform.height }, title: written.title, scenes, takes, pictures });
  const output = path.join(directory, "final.mp4");
  const probe = await probePlayableVideo(output, ffmpegPath);
  await prisma.editDecisionList.create({ data: { projectId, revisionId: revision.id, version: (await prisma.editDecisionList.count({ where: { projectId } })) + 1, templateId: result.edl.templateId, timeline: json({ edl: result.edl, applied: result.applied }), validatedAt: new Date() } });
  const saved = await prisma.projectRender.create({
    data: { projectId, revisionId: revision.id, format: platform.height > platform.width ? "short" : "long", outputPath: output, thumbnailPath: path.join(directory, "thumbnail.png"), captionsPath: path.join(directory, "captions.srt"), manifestPath: path.join(directory, "edl.json"), checksum: result.checksum, width: probe.width, height: probe.height, durationMs: Math.round(probe.durationSec * 1000), voiceSource: "local-tts" },
  });
  await writeFile(path.join(directory, "render.json"), JSON.stringify({ renderId: saved.id, total: result.total, starts: result.starts, durations: result.durations, maxCps: result.maxCps, timing: result.timing }));
  return { renderId: saved.id, seconds: Math.round(probe.durationSec), captions: result.timing };
}

const renderRecord = async (directory: string) => JSON.parse(await readFile(path.join(directory, "render.json"), "utf8")) as { renderId: string; total: number; starts: number[]; durations: number[]; maxCps: number; timing: string };

async function quality(context: Context) {
  const { request, projectId, directory } = context;
  const written = (await latestScript(projectId)).structuredOutput as unknown as StudioScript;
  const { scenes, pictures } = await loadAssets(context);
  const record = await renderRecord(directory);
  const ffmpegPath = (await resolveFfmpegBinary("ffmpeg"))!;
  const ffprobePath = (await resolveFfmpegBinary("ffprobe"))!;
  const technical = await runFfmpegMeasurement({ ffmpegPath, ffprobePath, mediaPath: path.join(directory, "final.mp4"), plannedDurationSec: record.total });
  const creative = creativeChecks({ script: written, scenes, durationsSec: record.durations, captionMaxCps: record.maxCps, rejectedPictures: scenes.filter((_, i) => pictures[i] && !pictures[i]!.accepted).map((scene) => scene.id), factual: CATEGORIES[request.category].factual });
  const report = { technical: { passed: technical.passed, checks: technical.checks }, creative: { passed: creative.every((check) => check.pass), checks: creative }, captions: record.timing, targetSec: request.durationSec, actualSec: Math.round(record.total), note: "Automated checks only. A person should watch for facts, sound and interest." };
  await writeFile(path.join(directory, "quality.json"), JSON.stringify(report, null, 2));
  const saved = await prisma.projectRender.findUniqueOrThrow({ where: { id: record.renderId } });
  await prisma.qualityReportRecord.create({ data: { projectId, renderId: saved.id, revisionId: saved.revisionId, checksum: saved.checksum, passed: technical.passed, report: json(report) } });
  return { technical: technical.passed, creative: report.creative.passed };
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

async function pack(context: Context) {
  const { request, projectId, directory } = context;
  const written = (await latestScript(projectId)).structuredOutput as unknown as StudioScript;
  const { scenes } = await loadAssets(context);
  const record = await renderRecord(directory);
  const chapters: string[] = [];
  if (request.platform === "youtube_long") {
    let last = -60;
    let beat = "";
    scenes.forEach((scene, i) => {
      if (scene.beat !== beat && record.starts[i]! - last >= 20) {
        chapters.push(`${clock(record.starts[i]!)} ${i === 0 ? "Start" : scene.beat}`);
        last = record.starts[i]!;
      }
      beat = scene.beat;
    });
  }
  const tags = [...new Set([...written.title.toLowerCase().split(/\W+/).filter((word) => word.length > 3), CATEGORIES[request.category].label.toLowerCase()])].slice(0, 10);
  const sources = written.sources.map((source) => `${source.title} (${source.license}): ${source.url}`);
  const description = [
    written.logline,
    chapters.length >= 3 ? `Chapters:\n${chapters.join("\n")}` : "",
    sources.length ? `Sources (narration adapted from them):\n${sources.join("\n")}` : "",
    "Made with local AI tools: synthetic voice and computer-made pictures.",
  ].filter(Boolean).join("\n\n");
  await prisma.uploadPack.create({
    data: {
      projectId,
      titleOptions: written.titleOptions,
      finalTitle: written.titleOptions[0] ?? written.title,
      description,
      tags,
      hashtags: tags.slice(0, 3).map((tag) => `#${tag.replace(/\s+/g, "")}`),
      chapters,
      pinnedComment: sources.length ? "Sources are in the description." : "",
      communityPost: written.logline,
      shortsCutdownIdeas: written.hookOptions.slice(0, 3),
      uploadChecklist: ["Watch the whole video", "Check the facts against the sources", "Mark as altered or synthetic content where the platform asks", "Upload by hand"],
    },
  });
  await writeFile(path.join(directory, "publishing-pack.md"), `# ${written.titleOptions[0] ?? written.title}\n\nOther titles:\n${written.titleOptions.slice(1).map((t) => `- ${t}`).join("\n")}\n\n## Description\n\n${description}\n\nTags: ${tags.join(", ")}\n`);
  await prisma.videoProject.update({ where: { id: projectId }, data: { status: "upload_pack" } });
  if (request.category === "random_rooms") await recordEpisode(projectId, written, record);
  return { title: written.titleOptions[0], published: false };
}

/** Keeps the Random Rooms episode list complete. */
async function recordEpisode(projectId: string, written: StudioScript, record: { total: number }) {
  const { seriesId, cast } = await randomRoomsCast();
  const marker = `studio project ${projectId}`;
  if (await prisma.episode.findFirst({ where: { seriesId, notes: marker } })) return;
  const number = ((await prisma.episode.aggregate({ where: { seriesId }, _max: { episodeNumber: true } }))._max.episodeNumber ?? 0) + 1;
  await prisma.episode.create({
    data: {
      seriesId,
      episodeNumber: number,
      code: `RR_EP_${String(number).padStart(4, "0")}`,
      title: written.title.slice(0, 120),
      premise: written.logline,
      hook: written.lines[0]?.narration ?? "",
      targetDurationSec: Math.round(record.total),
      language: "english",
      notes: marker,
      characterAssignments: { create: cast.map((member, i) => ({ characterId: member.id, roleInEpisode: i ? "support" : "lead", priority: i + 1 })) },
      scenes: {
        create: [{
          sceneNumber: 1,
          title: written.title.slice(0, 120),
          summary: written.logline,
          purpose: "episode",
          beat: "full",
          durationSec: Math.round(record.total),
          dialogueLines: {
            create: written.lines.flatMap((line, i) => {
              const speaker = cast.find((member) => member.name === line.speaker);
              return speaker ? [{ characterId: speaker.id, lineNumber: i + 1, text: line.narration, captionText: line.narration }] : [];
            }),
          },
        }],
      },
    },
  });
}

const HANDLERS: Record<StudioStep, (context: Context) => Promise<object>> = { research, script, storyboard, assets, render, quality, pack };

export async function executeStudioRun(run: { id: string; channelId: string; projectId: string | null; mode: string }) {
  if (!run.projectId) throw new Error("A studio run needs a project.");
  const project = await prisma.videoProject.findUniqueOrThrow({ where: { id: run.projectId } });
  const request = requestSchema.parse((project.productionPlan as { studio?: unknown } | null)?.studio);
  const directory = studioDirectory(project.id);
  await mkdir(directory, { recursive: true });
  const steps = await prisma.workflowStep.findMany({ where: { runId: run.id }, orderBy: { position: "asc" } });

  for (const step of steps) {
    try {
      await checkInterrupt(run.id);
    } catch (error) {
      if (error instanceof Interrupted) return error.reason;
      throw error;
    }
    if (step.status === "COMPLETED") continue;
    const where = { runId_name: { runId: run.id, name: step.name } };
    const reviewed = (step.checkpoint as { reviewed?: boolean } | null)?.reviewed;
    if (step.name === "assets" && run.mode === "approval" && !reviewed) {
      await prisma.workflowStep.update({ where, data: { status: "WAITING_REVIEW" } });
      return "review" as const;
    }
    await prisma.workflowStep.update({ where, data: { status: "RUNNING", error: null, startedAt: new Date(), attempt: { increment: 1 } } });
    await prisma.workflowRun.update({ where: { id: run.id }, data: { currentStep: step.name } });
    const context: Context = {
      runId: run.id,
      projectId: project.id,
      channelId: run.channelId,
      request,
      directory,
      note: async (text) => {
        await prisma.workflowStep.update({ where, data: { checkpoint: { note: text, reviewed: reviewed ?? false } } });
      },
    };
    try {
      const result = await HANDLERS[step.name as StudioStep](context);
      await prisma.workflowStep.update({ where, data: { status: "COMPLETED", finishedAt: new Date(), checkpoint: json({ ...result, reviewed }) } });
    } catch (error) {
      if (error instanceof Interrupted) {
        await prisma.workflowStep.update({ where, data: { status: "PENDING" } });
        return error.reason;
      }
      const message = error instanceof Error ? error.message.slice(0, 800) : "Step failed.";
      await prisma.workflowStep.update({ where, data: { status: "FAILED", error: message, finishedAt: new Date() } });
      await prisma.workflowRun.update({ where: { id: run.id }, data: { failureReason: `${step.name}: ${message}` } });
      throw error;
    }
  }
  return "known" as const;
}
