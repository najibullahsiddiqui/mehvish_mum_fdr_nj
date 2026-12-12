// Requires the isolated db and a completed cloud-smoke run. Never connects to a provider.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prisma } from "../src/lib/prisma";
import { ComfyUiProvider } from "../src/lib/comfyui/provider";
import { syncGenerationJob } from "../src/lib/random-rooms/production-service";

assert.equal(process.env.DATABASE_URL, "postgresql://postgres@127.0.0.1:55432/cp2_sql");
assert.equal(process.env.COMFYUI_ENABLED, "false");
process.env.MEDIA_ROOT = await mkdtemp(join(tmpdir(), "cp2-test-"));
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
    include: { scene: { include: { episode:true } } },
    orderBy: { createdAt:"desc" },
  });
  const target = { seriesId:shot.scene.episode.seriesId, episodeId:shot.scene.episodeId, shotId:shot.id };
  const prior = await prisma.mediaAsset.create({
    data: { ...target, status:"APPROVED", assetType:"IMAGE_KEYFRAME", provider:"fixture" },
  });
  const job = await prisma.generationJob.create({
    data: { ...target, provider:"comfyui", providerJobId:randomUUID(), jobType:"IMAGE",
      input:{}, attempt:2, status:"RUNNING", leaseUntil:new Date(0) },
  });
  await assert.rejects(syncGenerationJob(job.id), /fixture storage failure/);
  const readPrior = () => prisma.mediaAsset.findUniqueOrThrow({ where:{ id:prior.id } });
  assert.equal((await readPrior()).status, "APPROVED");
  assert.equal((await prisma.generationJob.findUniqueOrThrow({ where:{ id:job.id } })).status, "RUNNING");
  ComfyUiProvider.prototype.download = async () => ({ bytes:Buffer.from("fixture"), mimeType:"image/png" });
  const results = await Promise.allSettled([syncGenerationJob(job.id), syncGenerationJob(job.id)]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  assert.equal(polls, 2);
  assert.equal((await readPrior()).status, "SUPERSEDED");
  assert.equal(await prisma.mediaAsset.count({ where:{providerJobId:job.providerJobId} }), 1);
  await assert.rejects(syncGenerationJob(job.id), /no longer active/);
} finally {
  await prisma.$disconnect();
}
