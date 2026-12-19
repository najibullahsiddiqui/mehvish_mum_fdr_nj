import "../src/lib/env/load-local-env";
import { prisma } from "@/lib/prisma";
import { ACTIVE_GENERATION_STATUSES } from "@/lib/random-rooms/generation-safety";
import { getMediaRoot } from "@/lib/media/storage";
import { pruneOrphanMediaFiles } from "@/lib/media/orphan-cleanup";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const confirmOffline = args.includes("--confirm-offline");
const hoursArgument = args.find(argument => argument.startsWith("--older-than-hours="));
const graceHours = hoursArgument ? Number(hoursArgument.split("=")[1]) : 24;

if (args.some(argument => argument !== "--apply" && argument !== "--confirm-offline" && !argument.startsWith("--older-than-hours="))) {
  throw new Error("Supported arguments: --older-than-hours=24..720, --apply, --confirm-offline.");
}
if (!Number.isInteger(graceHours) || graceHours < 24 || graceHours > 720) {
  throw new Error("The orphan cleanup grace period must be between 24 and 720 whole hours.");
}
if (apply && !confirmOffline) {
  throw new Error("Deletion requires both --apply and --confirm-offline. Stop the web app and worker before applying.");
}

try {
  const activeJobs = await prisma.generationJob.count({
    where: { status: { in: [...ACTIVE_GENERATION_STATUSES] } },
  });
  if (apply && activeJobs > 0) {
    throw new Error(`Refusing deletion while ${activeJobs} generation job(s) are active. Resolve or pause them first.`);
  }

  const assets = await prisma.mediaAsset.findMany({
    where: { localPath: { not: null } },
    select: { localPath: true },
  });
  const referencedPaths = assets.flatMap(asset => asset.localPath ? [asset.localPath] : []);
  const olderThan = new Date(Date.now() - graceHours * 60 * 60 * 1000);
  const result = await pruneOrphanMediaFiles({
    mediaRoot: getMediaRoot(),
    referencedPaths,
    olderThan,
    apply,
  });
  const totalBytes = result.candidates.reduce((sum, candidate) => sum + candidate.size, 0);
  console.log(JSON.stringify({
    mode: apply ? "APPLY" : "DRY_RUN",
    mediaRoot: getMediaRoot(),
    graceHours,
    activeGenerationJobs: activeJobs,
    scannedFiles: result.scanned,
    orphanCandidates: result.candidates.length,
    candidateBytes: totalBytes,
    deletedFiles: result.deleted.length,
    files: result.candidates.map(candidate => ({ path: candidate.path, size: candidate.size, modifiedAt: candidate.modifiedAt })),
    nextStep: apply ? "Review the deleted-file count and run isolated recovery checks." : "Inspect this report. For an offline, confirmed cleanup run: npm run media:prune-orphans -- --older-than-hours=24 --apply --confirm-offline",
  }, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : "Orphan media cleanup failed.");
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
