import { access } from "node:fs/promises";
import { HttpError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { evaluateQuality, type QualityReport } from "@/lib/quality/gates";
import { runFfmpegMeasurement } from "@/lib/quality/measure";
import { sha256File } from "@/lib/render/encode";
import { resolveFfmpegBinary } from "@/lib/render/ffmpeg-bin";
import { probePlayableVideo } from "@/lib/render/probe";
import { remapStoredMediaPath } from "@/lib/storage/remap";

async function fileExists(filePath: string | null | undefined) {
  if (!filePath) return false;
  try {
    await access(remapStoredMediaPath(filePath));
    return true;
  } catch {
    return false;
  }
}

function aspectOf(width: number, height: number) {
  if (width <= 0 || height <= 0) return null;
  if (height > width) return "9:16";
  if (width > height) return "16:9";
  return "1:1";
}

export async function verifyProjectMedia(projectId: string, channelId: string) {
  const project = await prisma.videoProject.findUnique({
    where: { id: projectId },
    include: {
      scripts: { orderBy: { createdAt: "desc" }, take: 1 },
      renders: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  if (!project || project.channelId !== channelId) throw new HttpError("Not found.", 404);

  const render = project.renders[0];
  const revisionId = project.scripts[0]?.id ?? render?.revisionId ?? "";
  const ffmpegPath = await resolveFfmpegBinary("ffmpeg");
  const outputExists = await fileExists(render?.outputPath);
  let probe = { playable: false, width: 0, height: 0, durationSec: 0, codec: "" };
  let checksum = "";

  if (render && outputExists && ffmpegPath) {
    const outputPath = remapStoredMediaPath(render.outputPath);
    probe = await probePlayableVideo(outputPath, ffmpegPath);
    checksum = await sha256File(outputPath);
  }

  const captionsPresent = await fileExists(render?.captionsPath);
  if (render?.voiceSource === "local-tone") {
    throw new HttpError("This render used a test tone instead of spoken narration. Render again with local speech.", 422);
  }
  const checksumMatches = Boolean(render && checksum && checksum === render.checksum);
  const report: QualityReport = {
    mediaMissing: !outputExists,
    mediaCorrupt: outputExists ? !probe.playable || !checksumMatches : true,
    format: render?.format === "long" ? "long" : render?.format === "short" ? "short" : null,
    aspectRatio: aspectOf(probe.width, probe.height),
    clipped: probe.playable ? false : undefined,
    captionsRequired: true,
    captionsPresent,
    rights: "original",
    claims: [],
    revisionId,
    approvedRevisionId: revisionId,
    repairAttempts: 0,
  };

  const result = evaluateQuality(report);
  let measured = null;
  const ffprobePath = await resolveFfmpegBinary("ffprobe");
  if (render && outputExists && ffmpegPath && ffprobePath) {
    measured = await runFfmpegMeasurement({
      ffmpegPath,
      ffprobePath,
      mediaPath: remapStoredMediaPath(render.outputPath),
      plannedDurationSec: probe.durationSec || undefined,
    });
  }
  const saved = await prisma.qualityReportRecord.create({
    data: {
      projectId,
      renderId: render?.id ?? "",
      revisionId,
      checksum: checksum || render?.checksum || "",
      passed: result.pass,
      report: {
        ...report,
        probe,
        ffmpegAvailable: Boolean(ffmpegPath),
        voiceSource: render?.voiceSource ?? null,
        failures: result.pass ? [] : result.failures,
        measuredChecks: measured?.checks ?? [],
        measuredPassed: measured?.passed ?? null,
      },
    },
  });

  return { report: saved, evaluation: result, render, measured };
}

export async function latestServerQuality(projectId: string) {
  return prisma.qualityReportRecord.findFirst({
    where: { projectId },
    orderBy: { createdAt: "desc" },
  });
}

export async function approveVerifiedRevision(projectId: string, channelId: string) {
  const verified = await verifyProjectMedia(projectId, channelId);
  if (!verified.evaluation.pass || !verified.render) {
    const message = verified.evaluation.pass
      ? "A verified render is required before approval."
      : verified.evaluation.failures.map((failure) => failure.message).join(" ");
    throw new HttpError(message, 422);
  }

  const approval = await prisma.projectApproval.upsert({
    where: {
      projectId_revisionId_checksum: {
        projectId,
        revisionId: verified.render.revisionId,
        checksum: verified.render.checksum,
      },
    },
    create: {
      projectId,
      revisionId: verified.render.revisionId,
      checksum: verified.render.checksum,
      qualityReportId: verified.report.id,
    },
    update: { qualityReportId: verified.report.id },
  });

  return { approval, quality: verified.report };
}
