/**
 * Renders a labeled copy of an existing project and runs the measured QC probes.
 * The source project, its renders, and their media are not modified.
 *
 *   npx tsx scripts/qc-verify-render.ts <sourceProjectId> [short|long]
 *   npx tsx scripts/qc-verify-render.ts --measure <mediaPath>
 *   npx tsx scripts/qc-verify-render.ts --in-place <projectId> [short|long]
 *
 * --in-place renders the project itself, as the Render button does, for owner review. It never publishes.
 */
import "../src/lib/env/load-local-env";
import { prisma } from "../src/lib/prisma";
import { renderStandardProject } from "../src/lib/production/standard-render";
import { runFfmpegMeasurement } from "../src/lib/quality/measure";
import { resolveFfmpegBinary } from "../src/lib/render/ffmpeg-bin";

async function measure(mediaPath: string) {
  const ffmpegPath = await resolveFfmpegBinary("ffmpeg");
  const ffprobePath = process.env.FFPROBE_PATH?.trim() || (await resolveFfmpegBinary("ffprobe"));
  if (!ffmpegPath || !ffprobePath) throw new Error("FFmpeg or FFprobe was not found.");
  const measured = await runFfmpegMeasurement({ ffmpegPath, ffprobePath, mediaPath });
  console.log(JSON.stringify({ step: "measure", passed: measured.passed, loudnessLUFS: measured.loudnessLUFS, truePeakDb: measured.truePeakDb, checks: measured.checks }));
  if (!measured.passed) process.exitCode = 2;
}

async function main() {
  if (process.argv[2] === "--measure") {
    if (!process.argv[3]) throw new Error("Usage: qc-verify-render.ts --measure <mediaPath>");
    await measure(process.argv[3]);
    return;
  }
  if (process.argv[2] === "--in-place") {
    const projectId = process.argv[3];
    if (!projectId) throw new Error("Usage: qc-verify-render.ts --in-place <projectId> [short|long]");
    const project = await prisma.videoProject.findUnique({ where: { id: projectId }, include: { scripts: { orderBy: { createdAt: "desc" }, take: 1 } } });
    if (!project?.scripts[0]) throw new Error("Project or script not found.");
    if (/MOCK OUTPUT/i.test(project.scripts[0].contentMarkdown)) throw new Error("Script is mock output. Use a genuine script.");
    const started = Date.now();
    const result = await renderStandardProject({ projectId, channelId: project.channelId, format: process.argv[4] === "long" ? "long" : "short" });
    console.log(JSON.stringify({ step: "render", projectId, renderId: result.render.id, edl: result.edl, voiceSource: result.voiceSource, durationSec: result.probe.durationSec, elapsedSec: Math.round((Date.now() - started) / 1000), output: result.render.outputPath }));
    await measure(result.render.outputPath);
    return;
  }
  const sourceId = process.argv[2];
  const format = process.argv[3] === "long" ? "long" : "short";
  if (!sourceId) throw new Error("Usage: qc-verify-render.ts <sourceProjectId> [short|long]");

  const source = await prisma.videoProject.findUnique({
    where: { id: sourceId },
    include: { scripts: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  if (!source) throw new Error("Source project not found.");
  const script = source.scripts[0];
  if (!script) throw new Error("Source project has no script.");
  if (/MOCK OUTPUT/i.test(script.contentMarkdown)) throw new Error("Source script is mock output. Use a genuine script.");

  const copy = await prisma.videoProject.create({
    data: {
      channelId: source.channelId,
      topic: `[QC verify] ${source.topic}`.slice(0, 300),
      pillar: source.pillar,
      videoType: source.videoType,
      targetLength: source.targetLength,
      language: source.language,
      notes: `Measured QC verification copy of ${source.id}. Not for publication.`,
      scripts: {
        create: {
          scriptType: script.scriptType,
          versionName: `${script.versionName} (QC copy)`,
          hook: script.hook,
          intro: script.intro,
          body: script.body,
          cta: script.cta,
          outro: script.outro,
          visualNotes: script.visualNotes,
          onScreenText: script.onScreenText,
          contentMarkdown: script.contentMarkdown,
        },
      },
    },
  });
  console.log(JSON.stringify({ step: "copy", sourceId, copyId: copy.id, format }));

  const started = Date.now();
  const result = await renderStandardProject({ projectId: copy.id, channelId: copy.channelId, format });
  console.log(JSON.stringify({
    step: "render",
    renderId: result.render.id,
    voiceSource: result.voiceSource,
    durationSec: result.probe.durationSec,
    width: result.probe.width,
    height: result.probe.height,
    elapsedSec: Math.round((Date.now() - started) / 1000),
  }));

  await measure(result.render.outputPath);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
