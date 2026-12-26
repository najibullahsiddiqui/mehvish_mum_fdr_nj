import { realpath, stat } from "node:fs/promises";
import path from "node:path";
import { HttpError } from "@/lib/api";
import { getMediaRoots, type MediaEnv } from "./storage";
import { remapStoredMediaPath } from "@/lib/storage/remap";

function isDescendant(root: string, target: string) {
  const relative = path.relative(root, target);
  return !!relative && relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative);
}

// Resolve both the configured directory and the file before use. Lexical
// containment alone is insufficient when a directory or file is a symlink.
export async function resolveExistingMediaFile(filePath: string, env: MediaEnv = process.env) {
  const candidate = path.resolve(remapStoredMediaPath(filePath, env));
  const root = getMediaRoots(env).find((item) => isDescendant(item, candidate));
  if (!root) {
    throw new HttpError("Media asset path is outside the media roots.", 403);
  }
  let canonicalRoot: string;
  let canonicalFile: string;
  try {
    [canonicalRoot, canonicalFile] = await Promise.all([realpath(root), realpath(candidate)]);
  } catch {
    throw new HttpError("Media asset is not available locally.", 404);
  }
  if (!isDescendant(canonicalRoot, canonicalFile)) {
    throw new HttpError("Media asset path is outside the media roots.", 403);
  }
  const info = await stat(canonicalFile).catch(() => null);
  if (!info?.isFile()) throw new HttpError("Media asset is not available locally.", 404);
  return canonicalFile;
}
