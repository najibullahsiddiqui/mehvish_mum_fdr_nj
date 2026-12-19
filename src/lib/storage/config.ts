import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { STORAGE_MARKER } from "@/lib/storage/layout";

export type StorageEnv = Record<string, string | undefined>;

export type ResolvedStorage = {
  storageRoot: string | null;
  markerPresent: boolean;
  connected: boolean;
  portable: boolean;
  modelRoot: string | null;
  mediaRoot: string;
  outputRoot: string;
  cacheRoot: string;
  backupRoot: string;
  tempRoot: string;
  warnings: string[];
};

function trim(value: string | undefined) {
  return value?.trim() || "";
}

function resolveMaybe(value: string) {
  return path.resolve(value);
}

export function machineConfigPath(cwd = process.cwd()) {
  return path.join(cwd, ".creatorpilot", "machine.json");
}

export function readMachineStorageConfig(cwd = process.cwd()): Record<string, string> {
  const file = machineConfigPath(cwd);
  if (!existsSync(file)) return {};
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    const next: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string" && value.trim()) next[key] = value.trim();
    }
    return next;
  } catch {
    return {};
  }
}

export function mergeStorageEnv(env: StorageEnv = process.env, cwd = process.cwd()): StorageEnv {
  const machine = readMachineStorageConfig(cwd);
  return { ...machine, ...env };
}

export function resolveStorageConfig(env: StorageEnv = process.env, cwd = process.cwd()): ResolvedStorage {
  const merged = mergeStorageEnv(env, cwd);
  const storageRootRaw = trim(merged.CREATORPILOT_STORAGE_ROOT);
  const storageRoot = storageRootRaw ? resolveMaybe(storageRootRaw) : null;
  const markerPresent = storageRoot ? existsSync(path.join(storageRoot, STORAGE_MARKER)) : false;
  const connected = !storageRoot || (existsSync(storageRoot) && markerPresent);
  const warnings: string[] = [];

  if (storageRoot && !existsSync(storageRoot)) {
    warnings.push(`External storage is disconnected or the path is missing: ${storageRoot}. Reconnect the drive or update CREATORPILOT_STORAGE_ROOT. Large files will not be written to the system disk.`);
  } else if (storageRoot && !markerPresent) {
    warnings.push(`Storage marker ${STORAGE_MARKER} was not found under ${storageRoot}. Initialize the storage root before using it.`);
  }

  const mediaRoot = trim(merged.MEDIA_ROOT)
    ? resolveMaybe(trim(merged.MEDIA_ROOT))
    : storageRoot && connected
      ? path.join(storageRoot, "media")
      : path.resolve(cwd, "outputs");

  const outputRoot = trim(merged.OUTPUT_ROOT)
    ? resolveMaybe(trim(merged.OUTPUT_ROOT))
    : storageRoot && connected
      ? path.join(storageRoot, "outputs")
      : mediaRoot;

  const modelRoot = trim(merged.MODEL_STORAGE_ROOT)
    ? resolveMaybe(trim(merged.MODEL_STORAGE_ROOT))
    : storageRoot && connected
      ? path.join(storageRoot, "models")
      : null;

  const cacheRoot = trim(merged.CACHE_ROOT)
    ? resolveMaybe(trim(merged.CACHE_ROOT))
    : storageRoot && connected
      ? path.join(storageRoot, "cache")
      : path.resolve(cwd, ".creatorpilot", "cache");

  const backupRoot = trim(merged.BACKUP_ROOT)
    ? resolveMaybe(trim(merged.BACKUP_ROOT))
    : storageRoot && connected
      ? path.join(storageRoot, "backups")
      : path.resolve(cwd, "local-backups");

  const tempRoot = trim(merged.TEMP_ROOT)
    ? resolveMaybe(trim(merged.TEMP_ROOT))
    : storageRoot && connected
      ? path.join(storageRoot, "cache", "temporary")
      : path.resolve(cwd, ".creatorpilot", "tmp");

  return {
    storageRoot,
    markerPresent,
    connected,
    portable: Boolean(storageRoot),
    modelRoot,
    mediaRoot,
    outputRoot,
    cacheRoot,
    backupRoot,
    tempRoot,
    warnings,
  };
}
