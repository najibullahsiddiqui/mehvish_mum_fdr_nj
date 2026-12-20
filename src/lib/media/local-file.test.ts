import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveExistingMediaFile } from "./local-file";
import { mediaResponseHeaders } from "./response";

describe("media file containment", () => {
  let workspace: string;
  let root: string;
  let outside: string;
  beforeEach(async () => {
    workspace = await mkdtemp(join(tmpdir(), "cp2-media-"));
    root = join(workspace, "media");
    outside = join(workspace, "media-other");
    await mkdir(root);
    await mkdir(outside);
    await writeFile(join(root, "asset.png"), "fixture");
    await writeFile(join(outside, "private.txt"), "private fixture");
  });
  afterEach(async () => { await rm(workspace, { recursive: true, force: true }); });

  it("resolves a regular file inside the configured root", async () => {
    const file = join(root, "asset.png");
    await expect(resolveExistingMediaFile(file, { MEDIA_ROOT: root })).resolves.toBe(await realpath(file));
  });
  it("reads from extra read-only roots but still refuses anything outside every root", async () => {
    const env = { MEDIA_ROOT: root, MEDIA_READ_ROOTS: `${outside};` };
    await expect(resolveExistingMediaFile(join(outside, "private.txt"), env)).resolves.toBe(await realpath(join(outside, "private.txt")));
    await expect(resolveExistingMediaFile(join(workspace, "elsewhere.txt"), env)).rejects.toMatchObject({ status: 403 });
  });
  it("rejects sibling paths, directories and missing files", async () => {
    const env = { MEDIA_ROOT: root };
    await expect(resolveExistingMediaFile(join(outside, "private.txt"), env)).rejects.toMatchObject({ status: 403 });
    await expect(resolveExistingMediaFile(root, env)).rejects.toMatchObject({ status: 403 });
    await mkdir(join(root, "directory"));
    await expect(resolveExistingMediaFile(join(root, "directory"), env)).rejects.toMatchObject({ status: 404 });
    await expect(resolveExistingMediaFile(join(root, "missing"), env)).rejects.toMatchObject({ status: 404 });
  });
  it("rejects a Windows junction that escapes MEDIA_ROOT", async () => {
    if (process.platform !== "win32") return;
    const env = { MEDIA_ROOT: root };
    await symlink(outside, join(root, "dir-junction"), "junction");
    await expect(resolveExistingMediaFile(join(root, "dir-junction", "private.txt"), env)).rejects.toMatchObject({ status: 403 });
  });
  it.skipIf(process.platform === "win32")("rejects symlink escapes and permits a configured symlink root", async () => {
    const env = { MEDIA_ROOT: root };
    await symlink(join(outside, "private.txt"), join(root, "file-link"));
    await symlink(outside, join(root, "dir-link"));
    await expect(resolveExistingMediaFile(join(root, "file-link"), env)).rejects.toMatchObject({ status: 403 });
    await expect(resolveExistingMediaFile(join(root, "dir-link", "private.txt"), env)).rejects.toMatchObject({ status: 403 });
    const alias = join(workspace, "alias");
    await symlink(root, alias);
    await expect(resolveExistingMediaFile(join(alias, "asset.png"), { MEDIA_ROOT: alias }))
      .resolves.toBe(await realpath(join(root, "asset.png")));
  });
});

describe("media response security", () => {
  it.each([["image/png", "png"], ["video/mp4", "mp4"], ["audio/mpeg", "mp3"]])("serves %s inline", (mimeType, extension) => {
    const headers = mediaResponseHeaders({ id: "fixture", assetType: "FILE", mimeType }, 42);
    expect(headers).toMatchObject({
      "content-type": mimeType, "content-length": "42",
      "content-disposition": `inline; filename="file-fixture.${extension}"`,
      "x-content-type-options": "nosniff",
    });
  });
  it.each(["text/html", "image/svg+xml", "application/javascript", null])("forces %s to a non-inline download", mimeType => {
    expect(mediaResponseHeaders({ id: "fixture", assetType: "FILE", mimeType }, 42)).toMatchObject({
      "content-type": "application/octet-stream",
      "content-disposition": 'attachment; filename="file-fixture.bin"',
      "x-content-type-options": "nosniff",
    });
  });
});
