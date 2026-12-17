import { jsonOk, routeError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { resolveFfmpegBinary } from "@/lib/render/ffmpeg-bin";
import { getMediaRoot } from "@/lib/media/storage";
import { stat } from "node:fs/promises";

export async function GET() {
  try {
    let database = false;
    try {
      await prisma.$queryRaw`SELECT 1`;
      database = true;
    } catch {
      database = false;
    }
    const ffmpeg = await resolveFfmpegBinary("ffmpeg");
    const ffprobe = await resolveFfmpegBinary("ffprobe");
    let mediaRoot = false;
    try {
      mediaRoot = (await stat(getMediaRoot())).isDirectory();
    } catch {
      mediaRoot = false;
    }
    const queued = database ? await prisma.workflowRun.count({ where: { status: { in: ["QUEUED", "RUNNING"] } } }) : 0;
    return jsonOk({
      database,
      ffmpeg: Boolean(ffmpeg),
      ffprobe: Boolean(ffprobe),
      mediaRoot,
      queuedWorkflows: queued,
      publish: "disabled",
      paidProviders: process.env.ALLOW_PAID_AI === "true" ? "enabled" : "disabled",
    });
  } catch (error) {
    return routeError(error);
  }
}
