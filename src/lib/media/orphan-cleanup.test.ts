import { afterEach, expect, it, vi } from "vitest";
import { mkdtemp, mkdir, lstat, realpath, rm, symlink, utimes, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

async function canonical(filePath: string) {
  try {
    return await realpath(filePath);
  } catch {
    return join(await realpath(dirname(filePath)), basename(filePath));
  }
}

async function samePath(left: string, right: string) {
  return (await canonical(left)) === (await canonical(right));
}
import { tmpdir } from "node:os";
import { pruneOrphanMediaFiles } from "./orphan-cleanup";

async function fixture() {
  const workspace = await mkdtemp(join(tmpdir(), "cp2-orphan-"));
  const root = join(workspace, "media");
  const generated = join(root, "random-rooms", "series", "episodes", "ep1", "video");
  await mkdir(generated, { recursive: true });
  const orphan = join(generated, "orphan.mp4");
  const referenced = join(generated, "referenced.mp4");
  const recent = join(generated, "recent.mp4");
  await writeFile(orphan, "orphan fixture");
  await writeFile(referenced, "db referenced fixture");
  await writeFile(recent, "recent fixture");
  const old = new Date(Date.now() - 48 * 60 * 60_000);
  await utimes(orphan, old, old);
  await utimes(referenced, old, old);
  return { workspace, root, generated, orphan, referenced, recent, cutoff: new Date(Date.now() - 24 * 60 * 60_000) };
}

afterEach(() => { vi.restoreAllMocks(); });

it("dry-runs only old unreferenced files under the generated media tree", async () => {
  const f = await fixture();
  try {
    const result = await pruneOrphanMediaFiles({
      mediaRoot: f.root,
      referencedPaths: [f.referenced],
      olderThan: f.cutoff,
    });
    expect(result.scanned).toBe(3);
    expect(result.candidates).toHaveLength(1);
    expect(await samePath(result.candidates[0].path, f.orphan)).toBe(true);
    expect(result.deleted).toEqual([]);
    await expect(writeFile(f.orphan, "still present")).resolves.toBeUndefined();
  } finally {
    await rm(f.workspace, { recursive: true, force: true });
  }
});

it("deletes only dry-run candidates after explicit apply and preserves database references", async () => {
  const f = await fixture();
  try {
    const result = await pruneOrphanMediaFiles({
      mediaRoot: f.root,
      referencedPaths: [f.referenced],
      olderThan: f.cutoff,
      apply: true,
    });
    expect(result.deleted).toHaveLength(1);
    expect(await samePath(result.deleted[0], f.orphan)).toBe(true);
    await expect(rm(f.orphan, { force: false })).rejects.toThrow();
    await expect(writeFile(f.referenced, "still protected")).resolves.toBeUndefined();
    await expect(writeFile(f.recent, "still recent")).resolves.toBeUndefined();
  } finally {
    await rm(f.workspace, { recursive: true, force: true });
  }
});

it("never follows a Windows junction in the generated media tree", async () => {
  if (process.platform !== "win32") return;
  const f = await fixture();
  const outside = join(f.workspace, "outside-dir");
  const link = join(f.generated, "outside-junction");
  try {
    await mkdir(outside);
    await writeFile(join(outside, "clip.mp4"), "outside fixture");
    await symlink(outside, link, "junction");
    const result = await pruneOrphanMediaFiles({
      mediaRoot: f.root,
      referencedPaths: [],
      olderThan: f.cutoff,
      apply: true,
    });
    expect(result.candidates.some(candidate => candidate.path === link || candidate.path.startsWith(link))).toBe(false);
    await expect(writeFile(join(outside, "clip.mp4"), "still outside")).resolves.toBeUndefined();
  } finally {
    await rm(f.workspace, { recursive: true, force: true });
  }
});

it.skipIf(process.platform === "win32")("never follows symlinks in the generated media tree", async () => {
  const f = await fixture();
  const outside = join(f.workspace, "outside.mp4");
  const link = join(f.generated, "outside-link.mp4");
  try {
    await writeFile(outside, "outside fixture");
    await symlink(outside, link);
    const result = await pruneOrphanMediaFiles({
      mediaRoot: f.root,
      referencedPaths: [],
      olderThan: f.cutoff,
      apply: true,
    });
    expect(result.candidates.some(candidate => candidate.path === link)).toBe(false);
    await expect(writeFile(outside, "still outside")).resolves.toBeUndefined();
    expect((await lstat(link)).isSymbolicLink()).toBe(true);
  } finally {
    await rm(f.workspace, { recursive: true, force: true });
  }
});

it("fails closed when the configured media root is missing", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "cp2-orphan-missing-"));
  try {
    await expect(pruneOrphanMediaFiles({
      mediaRoot: join(workspace, "missing"),
      referencedPaths: [],
      olderThan: new Date(),
    })).rejects.toThrow(/MEDIA_ROOT must exist/);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});
