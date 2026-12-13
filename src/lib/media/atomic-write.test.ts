import { afterEach, expect, it } from "vitest";
import { mkdtemp, mkdir, readFile, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { writeMediaFileAtomically } from "./atomic-write";

it("atomically replaces completed output at a stable path and leaves no temporary files", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "cp2-atomic-media-"));
  try {
    const destination = join(workspace, "job-image.png");
    await writeMediaFileAtomically(destination, Buffer.from("first complete result"));
    await writeMediaFileAtomically(destination, Buffer.from("second complete result"));
    expect(await readFile(destination, "utf8")).toBe("second complete result");
    expect(await readdir(workspace)).toEqual(["job-image.png"]);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

it("removes its temporary file when atomic promotion fails", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "cp2-atomic-media-failure-"));
  try {
    const destination = join(workspace, "occupied-directory");
    await mkdir(destination);
    await expect(writeMediaFileAtomically(destination, Buffer.from("result"))).rejects.toThrow();
    expect(await readdir(workspace)).toEqual(["occupied-directory"]);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});
