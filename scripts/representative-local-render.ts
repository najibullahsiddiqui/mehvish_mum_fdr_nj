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

  const shortProject = await ensureProject(channel.id, "Local short verification", "shorts");
  const longProject = await ensureProject(channel.id, "Local long verification", "long");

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
