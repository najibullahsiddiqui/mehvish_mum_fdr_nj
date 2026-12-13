import { lstat, readdir, realpath, stat, unlink } from "node:fs/promises";
import path from "node:path";

export type OrphanMediaCandidate = {
  path: string;
  size: number;
  modifiedAt: string;
};

function isDescendant(root: string, target: string) {
  const relative = path.relative(root, target);
  return !!relative && relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative);
}

export async function pruneOrphanMediaFiles(input: {
  mediaRoot: string;
  referencedPaths: Iterable<string>;
  olderThan: Date;
  apply?: boolean;
}) {
  const configuredRoot = path.resolve(input.mediaRoot);
  const canonicalRoot = await realpath(configuredRoot).catch(() => null);
  if (!canonicalRoot) throw new Error("MEDIA_ROOT must exist before orphan cleanup can run.");

  const generatedRoot = path.join(canonicalRoot, "random-rooms");
  const generatedRootInfo = await lstat(generatedRoot).catch(() => null);
  if (!generatedRootInfo) return { scanned: 0, candidates: [] as OrphanMediaCandidate[], deleted: [] as string[] };
  if (generatedRootInfo.isSymbolicLink() || !generatedRootInfo.isDirectory()) {
    throw new Error("Refusing to traverse a non-directory or symlink at MEDIA_ROOT/random-rooms.");
  }

  const canonicalGeneratedRoot = await realpath(generatedRoot);
  if (canonicalGeneratedRoot !== generatedRoot || !isDescendant(canonicalRoot, canonicalGeneratedRoot)) {
    throw new Error("Generated media directory escapes MEDIA_ROOT.");
  }

  const protectedPaths = new Set<string>();
  for (const referencedPath of input.referencedPaths) {
    if (!referencedPath?.trim()) continue;
    const absolutePath = path.resolve(referencedPath);
    protectedPaths.add(absolutePath);
    const canonicalPath = await realpath(absolutePath).catch(() => null);
    if (canonicalPath) protectedPaths.add(canonicalPath);
  }

  let scanned = 0;
  const candidates: OrphanMediaCandidate[] = [];
  async function walk(directory: string) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const candidatePath = path.join(directory, entry.name);
      // Never follow symlinks during cleanup. They may point outside the media root.
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        await walk(candidatePath);
        continue;
      }
      if (!entry.isFile()) continue;
      scanned++;

      const canonicalPath = await realpath(candidatePath).catch(() => null);
      if (!canonicalPath || !isDescendant(canonicalGeneratedRoot, canonicalPath)) continue;
      if (protectedPaths.has(candidatePath) || protectedPaths.has(canonicalPath)) continue;

      const info = await stat(canonicalPath);
      if (!info.isFile() || info.mtimeMs >= input.olderThan.getTime()) continue;
      candidates.push({ path: candidatePath, size: info.size, modifiedAt: info.mtime.toISOString() });
    }
  }
  await walk(canonicalGeneratedRoot);

  const deleted: string[] = [];
  if (input.apply) {
    for (const candidate of candidates) {
      // Recheck the exact file immediately before unlinking to reduce TOCTOU risk.
      const canonicalPath = await realpath(candidate.path).catch(() => null);
      if (!canonicalPath || canonicalPath !== candidate.path || !isDescendant(canonicalGeneratedRoot, canonicalPath)) continue;
      const info = await lstat(candidate.path).catch(() => null);
      if (!info || info.isSymbolicLink() || !info.isFile() || info.mtimeMs >= input.olderThan.getTime()) continue;
      if (protectedPaths.has(candidate.path) || protectedPaths.has(canonicalPath)) continue;
      await unlink(candidate.path);
      deleted.push(candidate.path);
    }
  }

  return { scanned, candidates, deleted };
}
