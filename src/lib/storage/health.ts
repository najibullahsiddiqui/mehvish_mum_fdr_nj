import { readdir, stat, statfs } from "node:fs/promises";
import path from "node:path";
import { resolveStorageConfig, type StorageEnv } from "@/lib/storage/config";

async function directoryBytes(root: string): Promise<number> {
  let total = 0;
  async function walk(current: string) {
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const next = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(next);
      else if (entry.isFile()) {
        const info = await stat(next).catch(() => null);
        if (info) total += info.size;
      }
    }
  }
  await walk(root);
  return total;
}

async function volumeStats(target: string) {
  try {
    const disk = await statfs(target);
    const total = Number(disk.blocks) * Number(disk.bsize);
    const free = Number(disk.bavail) * Number(disk.bsize);
    return {
      totalGb: Math.round((total / 1024 ** 3) * 10) / 10,
      freeGb: Math.round((free / 1024 ** 3) * 10) / 10,
    };
  } catch {
    return { totalGb: 0, freeGb: 0 };
  }
}

export async function readStorageHealth(env: StorageEnv = process.env) {
  const storage = resolveStorageConfig(env);
  const volume = await volumeStats(storage.connected ? storage.mediaRoot : process.cwd());
  const categories = {
    media: await directoryBytes(storage.mediaRoot),
    models: storage.modelRoot ? await directoryBytes(storage.modelRoot) : 0,
    cache: await directoryBytes(storage.cacheRoot),
    backups: await directoryBytes(storage.backupRoot),
    outputs: await directoryBytes(storage.outputRoot),
  };
  return {
    ...storage,
    volume,
    usageGb: Object.fromEntries(
      Object.entries(categories).map(([key, bytes]) => [key, Math.round((bytes / 1024 ** 3) * 100) / 100]),
    ),
  };
}
