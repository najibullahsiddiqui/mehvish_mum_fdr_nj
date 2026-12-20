/**
 * Generates one real Random Rooms keyframe through the local OpenVINO provider and checks the
 * keyframe-motion clip path into a scratch file. The keyframe stays READY for the owner to review.
 * Nothing is approved here.
 *
 *   npx tsx scripts/verify-local-keyframe.ts [shotId] [scratchDir]
 */
import "../src/lib/env/load-local-env";
import os from "node:os";
import path from "node:path";
import { prisma } from "../src/lib/prisma";
import { submitShotImageJob } from "../src/lib/random-rooms/production-service";
import { renderKenBurnsClip } from "../src/lib/render/ken-burns";
import { resolveFfmpegBinary } from "../src/lib/render/ffmpeg-bin";
import { probePlayableVideo } from "../src/lib/render/probe";

async function main() {
  process.env.MEDIA_GENERATION_PROVIDER = "openvino-local";
  const shotId = process.argv[2] && process.argv[2] !== "-" ? process.argv[2] : (await prisma.shot.findFirst({
    where: { imagePrompt: { not: "" }, mediaAssets: { none: { assetType: "IMAGE_KEYFRAME" } } },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  }))?.id;
  if (!shotId) throw new Error("No shot without a keyframe was found.");

  const started = Date.now();
  const asset = await submitShotImageJob(shotId);
  if (!("assetType" in asset)) throw new Error("Local provider did not return a media asset.");
  console.log(JSON.stringify({ step: "keyframe", shotId, assetId: asset.id, status: asset.status, provider: asset.provider, model: asset.model, path: asset.localPath, metadata: asset.metadata, elapsedSec: Math.round((Date.now() - started) / 1000) }));

  const ffmpegPath = await resolveFfmpegBinary("ffmpeg");
  if (!ffmpegPath || !asset.localPath) throw new Error("FFmpeg or keyframe path missing.");
  const scratch = process.argv[3] || os.tmpdir();
  const clip = path.join(scratch, `keyframe-motion-${asset.id}.mp4`);
  await renderKenBurnsClip({ ffmpegPath, imagePath: asset.localPath, outputPath: clip, width: 720, height: 1280, durationSec: 3 });
  const probe = await probePlayableVideo(clip, ffmpegPath);
  console.log(JSON.stringify({ step: "motion-clip", clip, ...probe }));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
