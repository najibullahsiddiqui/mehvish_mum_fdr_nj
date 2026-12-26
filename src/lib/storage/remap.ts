import { existsSync } from "node:fs";
import path from "node:path";
import { getMediaRoot } from "@/lib/media/storage";
import { resolveStorageConfig, type StorageEnv } from "@/lib/storage/config";

const LEGACY_MARKERS = ["outputs", "media", "CreatorPilot-Storage"];

export function toPortableMediaRef(absolutePath: string, env: StorageEnv = process.env) {
  const root = getMediaRoot(env);
  const resolved = path.resolve(absolutePath);
  const relative = path.relative(root, resolved);
  if (relative && !relative.startsWith("..") && !path.isAbsolute(relative)) {
    return relative.replace(/\\/g, "/");
  }
  return resolved;
}

export function remapStoredMediaPath(storedPath: string, env: StorageEnv = process.env) {
  const trimmed = storedPath.trim();
  if (!trimmed) return trimmed;
  const mediaRoot = getMediaRoot(env);
  const storage = resolveStorageConfig(env);

  if (!path.isAbsolute(trimmed)) {
    return path.resolve(mediaRoot, trimmed);
  }

  const resolved = path.resolve(trimmed);
  if (existsSync(resolved)) return resolved;

  const normalized = resolved.replace(/\\/g, "/");
  for (const marker of LEGACY_MARKERS) {
    const token = `/${marker}/`;
    const index = normalized.toLowerCase().lastIndexOf(token);
    if (index >= 0) {
      const suffix = normalized.slice(index + token.length);
      const candidate = path.resolve(mediaRoot, suffix);
      if (existsSync(candidate)) return candidate;
      if (storage.storageRoot) {
        const portable = path.resolve(storage.storageRoot, marker === "outputs" ? "outputs" : "media", suffix);
        if (existsSync(portable)) return portable;
      }
    }
  }
  return resolved;
}
