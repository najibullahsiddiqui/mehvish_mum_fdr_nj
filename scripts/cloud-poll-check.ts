// Requires the isolated db and a completed cloud-smoke run. Never connects to a provider.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { prisma } from "../src/lib/prisma";
import { writeMediaFileAtomically } from "../src/lib/media/atomic-write";
import { episodeMediaDirectory, safeMediaSegment } from "../src/lib/media/storage";
import { ComfyUiProvider } from "../src/lib/comfyui/provider";
import { LocalTtsClient } from "../src/lib/tts/client";
import { YouTubeClient } from "../src/lib/youtube/client";
import { reviewFinalVideo, reviewKeyframe } from "../src/lib/random-rooms/pipeline-service";
import { publishEpisodeToYouTube, savePublicationDraft, syncYouTubeAnalytics } from "../src/lib/random-rooms/release-service";
import { submitShotVideoJob, synthesizeDialogueVoice, syncGenerationJob } from "../src/lib/random-rooms/production-service";

assert.equal(process.env.DATABASE_URL, "postgresql://postgres:postgres@127.0.0.1:55432/cp2_sql");
assert.equal(process.env.COMFYUI_ENABLED, "false");
process.env.MEDIA_ROOT = await mkdtemp(join(tmpdir(), "cp2-test-"));
globalThis.fetch = async () => { throw new Error("Network forbidden in offline fixture"); };
process.env.MEDIA_GENERATION_PROVIDER = "comfyui";
const output = { filename: "fixture.png", subfolder: "", type: "output" };
let polls = 0;
ComfyUiProvider.prototype.poll = async () => {
  polls++;
  return { status:"COMPLETED", output, outputs:[output], error:null, raw:{} };
};
ComfyUiProvider.prototype.download = async () => { throw new Error("fixture storage failure"); };

try {
  const shot = await prisma.shot.findFirstOrThrow({
    where: { mediaAssets: { none: {} }, scene: { episode: { title: { startsWith:"Foundation smoke " } } } },
    include: { scene: { include: { episode: { include: { series:true } } } } },
    orderBy: { createdAt:"desc" },
  });
  const target = { seriesId:shot.scene.episode.seriesId, episodeId:shot.scene.episodeId, shotId:shot.id };
  const prior = await prisma.mediaAsset.create({
    data: { ...target, status:"APPROVED", assetType:"IMAGE_KEYFRAME", provider:"fixture" },
  });
  const job = await prisma.generationJob.create({
    data: { ...target, provider:"comfyui", providerJobId:randomUUID(), jobType:"IMAGE",
      input:{}, attempt:2, status:"UNKNOWN", leaseUntil:new Date(0) },
  });
  await assert.rejects(syncGenerationJob(job.id), /fixture storage failure/);
  const readPrior = () => prisma.mediaAsset.findUniqueOrThrow({ where:{ id:prior.id } });
  assert.equal((await readPrior()).status, "APPROVED");
  assert.equal((await prisma.generationJob.findUniqueOrThrow({ where:{ id:job.id } })).status, "RUNNING");
  ComfyUiProvider.prototype.download = async () => ({ bytes:Buffer.from("fixture"), mimeType:"image/png" });
  // Simulate a worker restart after the provider output reached disk but before
  // the MediaAsset transaction committed. The retry must reuse this job's path.
  const outputDirectory = episodeMediaDirectory(shot.scene.episode.series.slug, shot.scene.episode.code, "images");
  await mkdir(outputDirectory, { recursive:true });
  const interruptedOutputPath = join(outputDirectory, `${safeMediaSegment(`${job.id}-image`)}.png`);
  await writeMediaFileAtomically(interruptedOutputPath, Buffer.from("orphan from interrupted worker"));
  const results = await Promise.allSettled([syncGenerationJob(job.id), syncGenerationJob(job.id)]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  assert.equal(polls, 2);
  assert.equal((await readPrior()).status, "SUPERSEDED");
  assert.equal(await prisma.mediaAsset.count({ where:{providerJobId:job.providerJobId} }), 1);
  const frame = await prisma.mediaAsset.findFirstOrThrow({where:{providerJobId:job.providerJobId}});
  assert.equal(frame.localPath, interruptedOutputPath);
  assert.ok(frame.localPath);
  assert.equal(await readFile(frame.localPath, "utf8"), "fixture");
  assert.deepEqual(await readdir(dirname(frame.localPath)), [basename(frame.localPath)]);
  await assert.rejects(syncGenerationJob(job.id), /no longer active/);
  await assert.rejects(reviewKeyframe(prior.id, "approve"), /no longer available/);
  await reviewKeyframe(frame.id, "reject");
  await assert.rejects(reviewKeyframe(frame.id, "approve"), /no longer available/);
  await assert.rejects(submitShotVideoJob(shot.id), /approve a keyframe/i);
  const replacement = await prisma.mediaAsset.create({
    data:{ ...target, provider:"fixture", assetType:"IMAGE_KEYFRAME", localPath:frame.localPath },
  });
  await reviewKeyframe(replacement.id,"approve");
  const line = await prisma.dialogueLine.findFirstOrThrow({where:{shotId:shot.id}});
  LocalTtsClient.prototype.synthesize = async () => ({
    bytes:Buffer.from("mock audio"), mimeType:"audio/wav", model:"fixture", voice:"fixture",
  });
  assert.equal((await synthesizeDialogueVoice(line.id)).assetType, "VOICE_AUDIO");
  ComfyUiProvider.prototype.submitVideo = async input => {
    input.onDispatch?.();
    return {prompt_id:randomUUID()};
  };
  const video = await submitShotVideoJob(shot.id);
  await assert.rejects(reviewKeyframe(replacement.id,"reject"), /already active/);
  output.filename = "fixture.mp4";
  ComfyUiProvider.prototype.download = async () => ({bytes:Buffer.from("mock video"), mimeType:"video/mp4"});
  const clip = (await syncGenerationJob(video.id)).asset;
  assert.equal(clip?.assetType,"VIDEO_CLIP");
  const [retry, rejection] = await Promise.allSettled([
    submitShotVideoJob(shot.id, { regenerate:true }), reviewKeyframe(replacement.id,"reject"),
  ]);
  assert.notEqual(retry.status, rejection.status);
  if (retry.status === "fulfilled") await syncGenerationJob(retry.value.id);
  const {episodeId, seriesId} = target;
  // A fixture stands in for render output. No encoding or playable-media claim.
  const final = await prisma.mediaAsset.create({
    data:{episodeId, seriesId, provider:"fixture", assetType:"FINAL_VIDEO", localPath:clip.localPath, mimeType:"video/mp4"},
  });
  await assert.rejects(savePublicationDraft({episodeId}), /approve the final/i);
  await reviewFinalVideo(final.id, "approve");
  const draft = await savePublicationDraft({episodeId});
  assert.equal(draft.status,"DRAFT");
  let uploads = 0;
  YouTubeClient.prototype.uploadVideo = async (_, dispatch) => {
    dispatch?.();
    uploads++;
    return { videoId:randomUUID(), url:"https://example.invalid/fixture", status:null };
  };
  YouTubeClient.prototype.fetchAnalytics = async () => ({
    views:42, likes:1, comments:0, estimatedMinutesWatched:null, averageViewDurationSec:null,
    averageViewPercentage:null, subscribersGained:null,
  });
  // Only this test process sees fixture values. Both adapters and fetch are replaced.
  Object.assign(process.env, {
    YOUTUBE_PUBLISH_ENABLED:"true", YOUTUBE_CLIENT_ID:"fixture", YOUTUBE_CLIENT_SECRET:"fixture",
    YOUTUBE_REFRESH_TOKEN:"fixture",
  });
  const attempts = await Promise.allSettled([publishEpisodeToYouTube(episodeId),publishEpisodeToYouTube(episodeId)]);
  assert.equal(attempts.filter(r => r.status === "fulfilled").length, 1);
  assert.equal(uploads,1);
  await assert.rejects(publishEpisodeToYouTube(episodeId), /already has/);
  const state = await syncYouTubeAnalytics(episodeId);
  assert.equal(state.analytics?.views,42);
  assert.equal(state.episode.status,"ANALYZED");
} finally {
  await prisma.$disconnect();
}
