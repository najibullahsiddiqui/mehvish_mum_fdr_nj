import { afterEach, describe, expect, it, vi } from "vitest";
import { buildScenePrompt, cleanPromptText, generateLocalImage, imageSizeForFrame, localImageConfig, localImageHealth } from "@/lib/image/local-image";
import { renderManifestSchema } from "@/lib/render/manifest";
import { imageSlideFilter, sceneSeed } from "@/lib/production/standard-render";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("local image configuration", () => {
  it("is off unless explicitly enabled", () => {
    expect(localImageConfig({}).enabled).toBe(false);
    expect(localImageConfig({ LOCAL_IMAGE_ENABLED: "true" }).enabled).toBe(true);
  });

  it("caps steps for the few-step LCM model", () => {
    expect(localImageConfig({ LOCAL_IMAGE_STEPS: "50" }).steps).toBe(8);
    expect(localImageConfig({}).steps).toBe(4);
  });

  it("reports unavailable without calling the sidecar when disabled", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const health = await localImageHealth({});
    expect(health.available).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("refuses to generate when disabled", async () => {
    await expect(generateLocalImage({ prompt: "x", width: 512, height: 512, outputPath: "x.png", env: {} })).rejects.toThrow(/disabled/);
  });

  it("rejects a non-PNG response", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("not an image", { status: 200 })));
    await expect(
      generateLocalImage({ prompt: "x", width: 512, height: 512, outputPath: "x.png", env: { LOCAL_IMAGE_ENABLED: "true" } }),
    ).rejects.toThrow(/PNG/);
  });
});

describe("scene prompts and sizes", () => {
  it("prefers the visual note, strips markdown, and uses positive words only (no negations the model would draw)", () => {
    const prompt = buildScenePrompt({ narration: "## Ignore me", visualNote: "**A lighthouse** at dawn", topic: "Sleep habits" });
    expect(prompt.startsWith("A lighthouse at dawn")).toBe(true);
    expect(prompt).toContain("theme: Sleep habits");
    expect(prompt).not.toMatch(/\bno (text|letters|words|watermark|logo|caption)\b/);
    expect(prompt).toContain("full frame");
    expect(prompt).not.toContain("#");
  });

  it("drops workflow tags and note labels from prompts", () => {
    const prompt = buildScenePrompt({ narration: "x", visualNote: "Global visual note: Rice in jars", topic: "[QC verify] Leftover rice" });
    expect(prompt.startsWith("Rice in jars")).toBe(true);
    expect(prompt).toContain("theme: Leftover rice");
    expect(prompt).not.toContain("QC verify");
    expect(cleanPromptText("Example: For instance, a jar")).toBe("For instance, a jar");
  });

  it("keeps generation near 512 on the short side and a multiple of 8", () => {
    expect(imageSizeForFrame(720, 1280)).toEqual({ width: 512, height: 896 });
    expect(imageSizeForFrame(1280, 720)).toEqual({ width: 896, height: 512 });
  });

  it("gives each scene a stable seed", () => {
    expect(sceneSeed("rev", 0)).toBe(sceneSeed("rev", 0));
    expect(sceneSeed("rev", 0)).not.toBe(sceneSeed("rev", 1));
  });

  it("animates the picture so it is not a frozen frame", () => {
    const filter = imageSlideFilter(720, 1280, 4, "Title", "font.ttf");
    expect(filter).toContain("zoompan=");
    expect(filter).toContain("d=120");
    expect(filter).toContain("box=1");
  });
});

describe("render manifest provenance for AI pictures", () => {
  const base = {
    kind: "render-manifest" as const,
    format: "short" as const,
    aspectRatio: "9:16" as const,
    width: 720,
    height: 1280,
    durationMs: 1000,
    engine: "standard" as const,
    provider: "local-ffmpeg" as const,
    output: { path: "o.mp4", checksum: "c", mimeType: "video/mp4" as const },
    thumbnail: null,
    chapters: [],
  };
  const generator = { provider: "openvino-local" as const, model: "m", license: "MIT", device: "GPU", seed: 1, steps: 4, prompt: "p" };

  it("accepts an AI image that names its generator", () => {
    const parsed = renderManifestSchema.parse({
      ...base,
      provenance: { rights: "original", generatedAt: "now", ffmpeg: "local-ffmpeg", syntheticMedia: true, sources: [{ role: "image", path: "i.png", checksum: "c", rights: "ai-generated", generator }] },
    });
    expect(parsed.provenance.syntheticMedia).toBe(true);
  });

  it("rejects an AI image without a generator and an original source with one", () => {
    for (const source of [
      { role: "image", path: "i.png", checksum: "c", rights: "ai-generated" },
      { role: "video", path: "v.mp4", checksum: "c", rights: "original", generator },
    ]) {
      expect(() =>
        renderManifestSchema.parse({ ...base, provenance: { rights: "original", generatedAt: "now", ffmpeg: "local-ffmpeg", sources: [source] } }),
      ).toThrow();
    }
  });
});
