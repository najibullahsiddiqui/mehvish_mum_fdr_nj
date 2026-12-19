import { statfs } from "node:fs/promises";
import { ProviderConfigurationError } from "@/lib/providers/errors";
import { resolveStorageConfig, type StorageEnv } from "@/lib/storage/config";

export async function freeDiskGb(targetPath: string) {
  try {
    const disk = await statfs(targetPath);
    return (Number(disk.bavail) * Number(disk.bsize)) / 1024 ** 3;
  } catch {
    return 0;
  }
}

export async function assertStorageWritable(env: StorageEnv = process.env, minFreeGb = 1) {
  const storage = resolveStorageConfig(env);
  if (storage.portable && !storage.connected) {
    throw new ProviderConfigurationError(
      storage.warnings[0] || "External storage is unavailable. Reconnect the drive before generating or rendering.",
    );
  }
  const free = await freeDiskGb(storage.mediaRoot);
  if (free < minFreeGb) {
    throw new ProviderConfigurationError(
      `Not enough free space on the media volume (${free.toFixed(1)} GB). Free space or reconnect external storage before writing large files.`,
    );
  }
  return storage;
}
