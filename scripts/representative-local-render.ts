import "../src/lib/env/load-local-env";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { renderStandardProject } from "../src/lib/production/standard-render";
import { prisma } from "../src/lib/prisma";
import { verifyProjectMedia } from "../src/lib/quality/verify-media";
import { createExportHandoff } from "../src/lib/export/handoff";

async function ensureProject(channelId: string, topic: string, videoType: string) {
  const existing = await prisma.videoProject.findFirst({ where: { channelId, topic } });
  if (existing) return existing;
  return prisma.videoProject.create({
    data: {
      channelId,
      topic,
      pillar: "Local verification",
      videoType,
      targetLength: videoType.includes("long") ? "2 minutes" : "30 seconds",
      language: "en",
      status: "planning",
      notes: "Disposable local verification project.",
    },
  });
}

async function main() {
  const channel = await prisma.channelProfile.findFirst({ orderBy: { createdAt: "asc" } });
  if (!channel) throw new Error("No channel exists for local verification.");

  const shortProject = await ensureProject(channel.id, "Spoken short verification 3", "shorts");
  const longProject = await ensureProject(channel.id, "Spoken long verification 3", "long");
  await prisma.scriptVersion.create({
    data: {
      projectId: shortProject.id,
      scriptType: "shorts",
      versionName: "Spoken short",
      hook: "If your notes disappear after a meeting, the problem is usually the capture step, not your memory.",
      intro: "Write the decision, the owner, and the next date before you leave the room.",
      body: "First, capture the decision in one sentence.\n\nSecond, name the person who will do the next action.\n\nThird, put a date on that action so it cannot hide in a chat thread.",
      cta: "Try this on the next meeting and keep the note where you will actually see it.",
      outro: "A short note beats a perfect memory.",
      visualNotes: ["Show the three capture steps"],
      onScreenText: ["Capture the decision"],
      contentMarkdown: "Spoken short verification",
    },
  });
  await prisma.scriptVersion.create({
    data: {
      projectId: longProject.id,
      scriptType: "long_form",
      versionName: "Spoken long",
      hook: "A useful weekly review is short enough to finish and specific enough to change next week.",
      intro: "This walkthrough builds a weekly review from finished work, blocked work, and one decision.",
      body: [
        "Start by listing what actually shipped this week, not what you hoped would ship. Write each finished item in one sentence so the review stays factual.",
        "Then write the blocked items and the reason each one stopped. A missing file, a waiting reply, or an unclear decision should be named directly.",
        "Pick one decision that would unblock the most important item. Do not collect five decisions if one decision would move the work.",
        "Give that decision an owner and a date before you close the review. An action without a date usually disappears into the next week.",
        "Keep the review in the same place every week so the history stays readable. A scattered set of notes makes last week's promise hard to find.",
        "If a metric is missing, leave it blank instead of inventing a zero. A blank number is honest. A fake zero changes the next decision.",
        "Look at the previous week's next action and say whether it happened. If it did not, write the reason before you invent a new plan.",
        "Separate creative work from maintenance work. A week of only maintenance can still be useful, but it should not be described as new production.",
        "Check whether the exported video still matches the approved revision. If the file changed, review it again before you upload it yourself.",
        "Write one sentence about what the audience should understand after watching. If that sentence is unclear, the script is not ready.",
        "End by choosing the first action for Monday morning. Make it small enough to start without another planning session.",
        "A review that produces one next action is more useful than a long status dump. Close the note, keep the file, and start that action.",
      ].join("\n\n"),
      cta: "Run this review once this week and keep only the next action.",
      outro: "The point of the review is a clearer next week.",
      visualNotes: ["Weekly review board"],
      onScreenText: ["Weekly review"],
      contentMarkdown: "Spoken long verification",
    },
  });

  const shortRender = await renderStandardProject({
    projectId: shortProject.id,
    channelId: channel.id,
    format: "short",
    durationSec: 30,
  });
  const longRender = await renderStandardProject({
    projectId: longProject.id,
    channelId: channel.id,
    format: "long",
    durationSec: 120,
  });

  const shortQuality = await verifyProjectMedia(shortProject.id, channel.id);
  const longQuality = await verifyProjectMedia(longProject.id, channel.id);

  const evidence = {
    short: {
      durationMs: shortRender.render.durationMs,
      width: shortRender.render.width,
      height: shortRender.render.height,
      checksum: shortRender.render.checksum,
      voiceSource: shortRender.voiceSource,
      qualityPassed: shortQuality.evaluation.pass,
      failures: shortQuality.evaluation.pass ? [] : shortQuality.evaluation.failures,
      outputPath: shortRender.render.outputPath,
    },
    long: {
      durationMs: longRender.render.durationMs,
      width: longRender.render.width,
      height: longRender.render.height,
      checksum: longRender.render.checksum,
      voiceSource: longRender.voiceSource,
      qualityPassed: longQuality.evaluation.pass,
      failures: longQuality.evaluation.pass ? [] : longQuality.evaluation.failures,
      outputPath: longRender.render.outputPath,
    },
  };

  let exportNote = "Export skipped because quality did not pass.";
  if (shortQuality.evaluation.pass) {
    await prisma.uploadPack.create({
      data: {
        projectId: shortProject.id,
        titleOptions: ["Local short verification"],
        finalTitle: "Local short verification",
        description: "Disposable export package.",
        tags: ["local"],
        hashtags: ["#local"],
        chapters: ["Hook"],
        pinnedComment: "Manual publish only.",
        communityPost: "",
        shortsCutdownIdeas: [],
        uploadChecklist: ["Export only"],
      },
    });
    const reels = await createExportHandoff({ channelId: channel.id, projectId: shortProject.id, placement: "instagram_reels" });
    const shorts = await createExportHandoff({ channelId: channel.id, projectId: shortProject.id, placement: "youtube_shorts" });
    exportNote = `Exported ${reels.zipPath} and ${shorts.zipPath}. Nothing was published.`;
  }
  if (longQuality.evaluation.pass) {
    await prisma.uploadPack.create({
      data: {
        projectId: longProject.id,
        titleOptions: ["Spoken long verification"],
        finalTitle: "Spoken long verification",
        description: "Disposable long-form export package.",
        tags: ["local"],
        hashtags: ["#local"],
        chapters: ["Hook"],
        pinnedComment: "Manual publish only.",
        communityPost: "",
        shortsCutdownIdeas: [],
        uploadChecklist: ["Export only"],
      },
    });
    const longform = await createExportHandoff({ channelId: channel.id, projectId: longProject.id, placement: "youtube_longform" });
    exportNote = `${exportNote} Long-form package: ${longform.zipPath}.`;
  }

  const outDir = path.resolve("outputs", "verification");
  await mkdir(outDir, { recursive: true });
  await writeFile(path.join(outDir, "representative-render.json"), `${JSON.stringify({ evidence, exportNote }, null, 2)}\n`, "utf8");
  console.log(JSON.stringify({ evidence, exportNote }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
}).finally(async () => {
  await prisma.$disconnect();
});
