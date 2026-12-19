import "../src/lib/env/load-local-env";
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { prisma } from "../src/lib/prisma";
import { renderStandardProject } from "../src/lib/production/standard-render";
import { verifyProjectMedia } from "../src/lib/quality/verify-media";
import { createExportHandoff } from "../src/lib/export/handoff";
import { renderEpisode } from "../src/lib/render/service";
import { auditEpisodeConsistency } from "../src/lib/random-rooms/consistency-pack";
import { renderMotionCardPng } from "../src/lib/assets/motion-render";
import { resolveFfmpegBinary } from "../src/lib/render/ffmpeg-bin";
import { resolveMediaPath } from "../src/lib/media/storage";
import { buildHookTitleThumbnailVariants } from "../src/lib/script/variants";

type BenchResult = Record<string, unknown>;

async function ensureScriptedProject(input: {
  channelId: string;
  topic: string;
  videoType: string;
  targetLength: string;
  hook: string;
  intro: string;
  body: string;
  cta: string;
  templateId: string;
}) {
  const existing = await prisma.videoProject.findFirst({ where: { channelId: input.channelId, topic: input.topic } });
  const project =
    existing ??
    (await prisma.videoProject.create({
      data: {
        channelId: input.channelId,
        topic: input.topic,
        pillar: "Creative benchmark",
        videoType: input.videoType,
        targetLength: input.targetLength,
        language: "English",
        notes: "Local benchmark draft. MOCK/local text, not genuine AI.",
      },
    }));
  const script = await prisma.scriptVersion.findFirst({ where: { projectId: project.id }, orderBy: { createdAt: "desc" } });
  if (!script || script.versionName !== "Local benchmark draft v5 (not genuine AI)") {
    await prisma.scriptVersion.create({
      data: {
        projectId: project.id,
        scriptType: input.videoType.toLowerCase().includes("long") ? "long_form" : "shorts",
        versionName: "Local benchmark draft v5 (not genuine AI)",
        hook: input.hook,
        intro: input.intro,
        body: input.body,
        cta: input.cta,
        outro: input.cta,
        visualNotes: ["Original local motion cards"],
        onScreenText: [input.hook.slice(0, 40)],
        contentMarkdown: `${input.hook}\n\n${input.intro}\n\n${input.body}\n\n${input.cta}`,
        templateId: input.templateId,
        structuredOutput: {
          llmLabel: "local-draft-not-genuine-ai",
          variants: buildHookTitleThumbnailVariants({ topic: input.topic, hook: input.hook }),
        },
      },
    });
  }
  return project;
}

async function produceStandard(channelId: string, projectId: string, format: "short" | "long") {
  const started = Date.now();
  const ramBefore = os.freemem();
  const rendered = await renderStandardProject({ projectId, channelId, format });
  const renderMs = Date.now() - started;
  const quality = await verifyProjectMedia(projectId, channelId);
  const placement = format === "long" ? "youtube_longform" : "youtube_shorts";
  let exportPath: string | null = null;
  try {
    const handoff = await createExportHandoff({ channelId, projectId, placement });
    exportPath = handoff.zipPath ?? null;
  } catch (error) {
    exportPath = error instanceof Error ? error.message : "export failed";
  }
  return {
    projectId,
    renderId: rendered.render.id,
    outputPath: rendered.render.outputPath,
    captionsPath: rendered.render.captionsPath,
    durationMs: rendered.render.durationMs,
    width: rendered.render.width,
    height: rendered.render.height,
    voiceSource: rendered.voiceSource,
    captionTiming: rendered.captionTiming,
    renderMs,
    ramDropMb: Math.round((ramBefore - os.freemem()) / 1024 / 1024),
    qualityPass: quality.evaluation.pass,
    measuredPassed: quality.measured?.passed ?? null,
    measuredChecks: quality.measured?.checks ?? [],
    exportPath,
    published: false,
    llmLabel: "local-draft-not-genuine-ai",
  };
}

async function main() {
  const channel = await prisma.channelProfile.findFirst({ orderBy: { createdAt: "asc" } });
  if (!channel) throw new Error("No channel exists.");
  const results: Record<string, BenchResult> = {};

  const educational = await ensureScriptedProject({
    channelId: channel.id,
    topic: "Why a delayed start feels easier than the task itself",
    videoType: "YouTube Short",
    targetLength: "45 seconds",
    hook: "Your brain is not lazy. It is avoiding a cost.",
    intro: "Procrastination often starts as relief, not rebellion. The first minute feels heavier than the work itself.",
    body: "The task feels expensive because the reward is late, so the mind buys a cheaper feeling now.\n\nA two-minute start lowers that cost because the body gets evidence that the work is survivable.\n\nName the first physical action, not the whole project. Open the file. Write one ugly sentence. Put the timer on.\n\nWhen the timer ends, you can stop. Most people continue because the cost already dropped.",
    cta: "Pick one two-minute start before noon and write the first physical action on a card.",
    templateId: "educational-short",
  });
  results.A = await produceStandard(channel.id, educational.id, "short");

  const story = await ensureScriptedProject({
    channelId: channel.id,
    topic: "The night the last train left without her notes",
    videoType: "YouTube Short",
    targetLength: "55 seconds",
    hook: "She had the answer. The platform clock did not wait.",
    intro: "Maya stayed on the bench to rewrite one sentence that nobody asked for. The last train announcement had already started.",
    body: "The doors closed on the work she meant to send, and the platform went quiet except for the clock.\n\nOn the walk home she finally wrote the messy version, with the missing number and the unfinished example.\n\nIt was the first draft anyone could use, because it named the decision instead of polishing the fear.\n\nThe next morning she sent it before she could start rewriting again. The reply came back in four minutes, not four days.",
    cta: "Send the useful draft, not the perfect one, while the door is still open.",
    templateId: "story-short",
  });
  results.B = await produceStandard(channel.id, story.id, "short");

  const longform = await ensureScriptedProject({
    channelId: channel.id,
    topic: "A practical tour of why unfinished work keeps returning",
    videoType: "Long-form",
    targetLength: "5 minutes",
    hook: "Unfinished work returns because the next action is still vague.",
    intro: "This chaptered local documentary uses original cards, spoken narration, and approximate captions. It is a local draft, not genuine AI.",
    body: "Chapter one names the open loop. A task stays loud in memory when the next physical step is missing. The mind keeps rehearsing the unfinished work because it cannot file it away.\n\nChapter two shows the cost of a vague next step. People rewrite the plan because the plan never said who moves first. A vague plan feels like progress and still leaves the loop open.\n\nChapter three uses a meeting example. The decision was clear, but nobody wrote the owner or the date, so the same topic returned on Thursday. The team spent the second meeting reconstructing a choice they had already made.\n\nChapter four turns the loop into a dated action. One sentence, one owner, one day, stored where the person will actually look. If the note lives in a chat that nobody reopens, the loop is still open.\n\nChapter five keeps the claim local. These are production notes from this studio, not live trend statistics and not a retention forecast. Missing analytics stay unavailable.\n\nChapter six repeats the close. If the next action cannot be done in two minutes, it is still a project, not a next action. Split it until the first movement is obvious.\n\nChapter seven is the practical drill. After the next meeting, write the decision, the owner, and the date before leaving the room. Then stop. The documentary ends on that single habit.",
    cta: "Close one loop with a named owner and a date before the day ends.",
    templateId: "documentary-long",
  });
  results.D = await produceStandard(channel.id, longform.id, "long");

  const episode = await prisma.episode.findFirst({
    where: { status: { in: ["APPROVED", "REVIEW", "RENDERED"] } },
    orderBy: { updatedAt: "desc" },
  });
  if (episode) {
    try {
      const ffmpegPath = await resolveFfmpegBinary("ffmpeg");
      const assignments = await prisma.episodeCharacter.findMany({ where: { episodeId: episode.id }, include: { character: true } });
      for (const assignment of assignments) {
        const character = assignment.character;
        await prisma.character.update({
          where: { id: character.id },
          data: {
            voiceProfile: {
              provider: "windows-speech",
              voiceId: character.code === "REX" ? "Microsoft David Desktop" : "Microsoft Zira Desktop",
              speed: 1,
              pitch: 1,
              styleNote: "Locked local fallback voice. Not a neural character model.",
              seed: character.code === "REX" ? 17 : 23,
            },
          },
        });
        if (ffmpegPath) {
          const dir = resolveMediaPath(["random-rooms", "consistency", character.code]);
          await mkdir(dir, { recursive: true });
          const png = path.join(dir, "reference-sheet.png");
          await renderMotionCardPng({
            ffmpegPath,
            kind: "quote",
            payload: { title: character.name, value: character.code },
            outputPng: png,
            outputSvg: path.join(dir, "reference-sheet.svg"),
            width: 1080,
            height: 1920,
          });
          const existingSheet = await prisma.mediaAsset.findFirst({ where: { characterId: character.id, assetType: "reference_sheet" } });
          if (!existingSheet) {
            await prisma.mediaAsset.create({
              data: {
                seriesId: character.seriesId,
                characterId: character.id,
                assetType: "reference_sheet",
                status: "READY",
                provider: "local-ffmpeg",
                localPath: png,
                mimeType: "image/png",
                width: 1080,
                height: 1920,
                metadata: { note: "Local original reference plate, not a generated character model." },
              },
            });
          }
        }
      }
      const consistency = await auditEpisodeConsistency(episode.id);
      let renderNote = "existing episode inspected";
      try {
        process.env.RENDER_ENABLED = "true";
        const rendered = await renderEpisode(episode.id, { regenerate: true });
        renderNote = rendered.outputPath;
      } catch (error) {
        renderNote = error instanceof Error ? error.message : "Random Rooms render skipped";
      }
      results.C = { episodeId: episode.id, code: episode.code, consistency, renderNote };
    } catch (error) {
      results.C = { error: error instanceof Error ? error.message : "consistency audit failed" };
    }
  } else {
    results.C = { error: "No Random Rooms episode was available to re-render." };
  }

  const variants = [
    "Why a two-minute start beats a perfect plan",
    "The hidden cost of rewriting a sentence nobody asked for",
    "Open loops survive when the next action has no owner",
  ];
  const scriptIds: string[] = [];
  for (const [index, topic] of variants.entries()) {
    const project = await ensureScriptedProject({
      channelId: channel.id,
      topic,
      videoType: "YouTube Short",
      targetLength: "40 seconds",
      hook: topic,
      intro: `Variation ${index + 1} uses a different hook pattern.`,
      body: `This draft stays local and labeled.\n\nIt does not reuse the previous hook.\n\nThe example changes with the topic.`,
      cta: "Keep one next action visible.",
      templateId: index === 1 ? "story-short" : "educational-short",
    });
    scriptIds.push(project.id);
  }
  results.E = { projectIds: scriptIds, note: "Three original local scripts with distinct hooks. Not genuine AI." };

  const outDir = path.resolve("outputs", "verification");
  await mkdir(outDir, { recursive: true });
  const outPath = path.join(outDir, "creative-benchmark-2026-12-19.json");
  await writeFile(outPath, `${JSON.stringify({ date: "2026-12-19", channelId: channel.id, results }, null, 2)}\n`, "utf8");
  console.log(outPath);
}

void main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
