import { describe, expect, it, beforeEach } from "vitest";
import { acquireResource, listResidentModels, releaseResource, resetResourceManagerForTests } from "@/lib/resources/manager";

describe("resource manager", () => {
  beforeEach(() => {
    resetResourceManagerForTests();
  });

  it("reuses a resident model instead of treating a second acquire as a new load", async () => {
    await acquireResource({ kind: "llm", modelId: "mock", env: { MEDIA_ROOT: process.cwd(), MIN_FREE_DISK_GB: "0" } });
    const second = await acquireResource({ kind: "llm", modelId: "mock", env: { MEDIA_ROOT: process.cwd(), MIN_FREE_DISK_GB: "0" } });
    expect(second.reused).toBe(true);
    expect(listResidentModels()).toHaveLength(1);
    await releaseResource("llm");
    await releaseResource("llm");
  });

  it("allows sequential voice and FFmpeg stages inside one job", async () => {
    const env = { MEDIA_ROOT: process.cwd(), MIN_FREE_DISK_GB: "0", AI_MAX_CONCURRENCY: "1" };
    await acquireResource({ kind: "voice", modelId: "windows-speech", env });
    await acquireResource({ kind: "ffmpeg", modelId: "ffmpeg", env });
    expect(listResidentModels()).toHaveLength(2);
    await releaseResource("ffmpeg", env);
    await releaseResource("voice", env);
    expect(listResidentModels()).toHaveLength(0);
  });
});
