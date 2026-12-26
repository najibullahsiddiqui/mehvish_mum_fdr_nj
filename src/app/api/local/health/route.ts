import { jsonOk, routeError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { resolveFfmpegBinary } from "@/lib/render/ffmpeg-bin";
import { getMediaRoot } from "@/lib/media/storage";
import { stat } from "node:fs/promises";
import { getSpeechCapability } from "@/lib/tts/synthesize";
import { readStudioReadiness } from "@/lib/ai/studio-readiness";
import { resolveLLMProviderId } from "@/lib/providers/config";
import { resolveStorageConfig } from "@/lib/storage/config";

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
    const speech = await getSpeechCapability();
    const readiness = await readStudioReadiness();
    const storage = resolveStorageConfig();
    return jsonOk({
      database,
      ffmpeg: Boolean(ffmpeg),
      ffprobe: Boolean(ffprobe),
      mediaRoot,
      queuedWorkflows: queued,
      speech: readiness.services.kokoro
        ? "local-tts"
        : speech.windowsSpeech
          ? "windows-speech"
          : speech.localHttpTtsEnabled
            ? "local-tts"
            : "unavailable",
      voices: speech.windowsVoices.map((voice) => voice.name),
      hindiSupported: speech.hindiSupported,
      llmProvider: resolveLLMProviderId(process.env),
      qualityProfile: readiness.profile.id,
      genuineShortReady: readiness.genuineShortReady,
      blockers: readiness.blockers,
      ownerDecision: readiness.ownerDecision,
      hardware: readiness.hardware,
      storage,
      services: readiness.services,
      models: readiness.models,
      publish: "disabled",
      paidProviders: process.env.ALLOW_PAID_AI === "true" ? "enabled" : "disabled",
    });
  } catch (error) {
    return routeError(error);
  }
}
