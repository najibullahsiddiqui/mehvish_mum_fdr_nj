import { afterEach, expect, it, vi } from "vitest";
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
