import { afterEach, expect, it, vi } from "vitest";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { downloadRemoteMedia } from "./download";

const options = { seriesSlug:"fixture", episodeCode:"test", category:"images", fileStem:"image" };
afterEach(() => { vi.unstubAllEnvs(); });

it.each(["http://media.example/test", "https://media.example.evil.test/test",
  "https://user@media.example/test", "https://media.example:444/test", "https://127.0.0.1/test"])(
  "rejects untrusted output %s before fetching", async url => {
    vi.stubEnv("RUNPOD_OUTPUT_HOSTS", "media.example");
    const fetchImpl = vi.fn();
    await expect(downloadRemoteMedia({ ...options, url, fetchImpl })).rejects.toThrow(/not approved/);
    expect(fetchImpl).not.toHaveBeenCalled();
  },
);

it("denies redirects and enforces size even without a declared length", async () => {
  vi.stubEnv("RUNPOD_OUTPUT_HOSTS", "media.example");
  const fetchImpl = vi.fn().mockResolvedValue(new Response("oversize"));
  await expect(downloadRemoteMedia({
    ...options, url:"https://media.example/image", maxBytes:2, fetchImpl,
  })).rejects.toThrow(/larger/);
  expect(fetchImpl.mock.calls[0][1].redirect).toBe("error");
});

it("reuses a stable job output path and atomically replaces bytes without temp-file residue", async () => {
  const mediaRoot = await mkdtemp(join(tmpdir(), "cp2-download-"));
  vi.stubEnv("MEDIA_ROOT", mediaRoot);
  vi.stubEnv("RUNPOD_OUTPUT_HOSTS", "media.example");
  const fetchImpl = vi.fn()
    .mockResolvedValueOnce(new Response("first completed output", { headers: { "content-type": "image/png" } }))
    .mockResolvedValueOnce(new Response("reconciled completed output", { headers: { "content-type": "image/png" } }));
  try {
    const first = await downloadRemoteMedia({ ...options, fileStem: "job-42-image", url: "https://media.example/output", fetchImpl });
    const second = await downloadRemoteMedia({ ...options, fileStem: "job-42-image", url: "https://media.example/output", fetchImpl });
    expect(second.localPath).toBe(first.localPath);
    expect(await readFile(second.localPath, "utf8")).toBe("reconciled completed output");
    expect(await readdir(dirname(second.localPath))).toEqual(["job-42-image.png"]);
  } finally {
    await rm(mediaRoot, { recursive: true, force: true });
  }
});
