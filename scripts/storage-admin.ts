import "../src/lib/env/load-local-env";
import { assessHardware } from "../src/lib/hardware/assess";
import { discoverInstalledModels } from "../src/lib/models/registry";
import { initializeStorageRoot, writeMachineStorageConfig } from "../src/lib/storage/init";
import { readStorageHealth } from "../src/lib/storage/health";
import { resolveStorageConfig } from "../src/lib/storage/config";
import { prisma } from "../src/lib/prisma";
import { remapStoredMediaPath } from "../src/lib/storage/remap";

async function remapMedia(apply: boolean) {
  const assets = await prisma.mediaAsset.findMany({ where: { localPath: { not: null } }, select: { id: true, localPath: true } });
  const renders = await prisma.projectRender.findMany({ select: { id: true, outputPath: true, thumbnailPath: true, captionsPath: true, manifestPath: true } });
  let changed = 0;
  for (const asset of assets) {
    if (!asset.localPath) continue;
    const next = remapStoredMediaPath(asset.localPath);
    if (next !== asset.localPath) {
      changed += 1;
      if (apply) await prisma.mediaAsset.update({ where: { id: asset.id }, data: { localPath: next } });
    }
  }
  for (const render of renders) {
    const outputPath = remapStoredMediaPath(render.outputPath);
    if (outputPath !== render.outputPath) {
      changed += 1;
      if (apply) {
        await prisma.projectRender.update({
          where: { id: render.id },
          data: {
            outputPath,
            thumbnailPath: render.thumbnailPath ? remapStoredMediaPath(render.thumbnailPath) : null,
            captionsPath: render.captionsPath ? remapStoredMediaPath(render.captionsPath) : null,
            manifestPath: render.manifestPath ? remapStoredMediaPath(render.manifestPath) : null,
          },
        });
      }
    }
  }
  console.log(JSON.stringify({ apply, changed }, null, 2));
}

async function main() {
  const mode = (process.argv[2] || "").trim();
  if (mode === "hardware") {
    console.log(JSON.stringify(await assessHardware(), null, 2));
    return;
  }
  if (mode === "init") {
    const root = process.argv[3] || process.env.CREATORPILOT_STORAGE_ROOT;
    if (!root) throw new Error("Usage: storage-admin.ts init <storage-root>");
    const initialized = await initializeStorageRoot(root);
    await writeMachineStorageConfig({ CREATORPILOT_STORAGE_ROOT: initialized.root });
    console.log(JSON.stringify(initialized, null, 2));
    return;
  }
  if (mode === "validate") {
    const health = await readStorageHealth();
    console.log(JSON.stringify(health, null, 2));
    if (health.portable && !health.connected) process.exitCode = 2;
    return;
  }
  if (mode === "models") {
    console.log(JSON.stringify(await discoverInstalledModels(), null, 2));
    return;
  }
  if (mode === "remap") {
    await remapMedia(process.argv.includes("--apply"));
    return;
  }
  if (mode === "status") {
    console.log(JSON.stringify(resolveStorageConfig(), null, 2));
    return;
  }
  throw new Error("Usage: storage-admin.ts hardware|init|validate|models|remap|status");
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
