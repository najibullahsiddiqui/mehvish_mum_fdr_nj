import { describe, expect, it } from "vitest";
import { buildRenderManifest, renderManifestSchema } from "@/lib/render/manifest";

const sample = {
  kind: "render-manifest" as const,
  format: "short" as const,
  aspectRatio: "9:16" as const,
  width: 360,
  height: 640,
  durationMs: 2000,
  engine: "standard" as const,
  provider: "local-ffmpeg" as const,
  output: { path: "outputs/short.mp4", checksum: "abc", mimeType: "video/mp4" as const },
  thumbnail: { path: "outputs/short.jpg", checksum: "def", mimeType: "image/jpeg" as const },
  chapters: [{ startMs: 0, title: "Hook" }],
  provenance: {
    rights: "original" as const,
    generatedAt: "2026-12-18T00:00:00.000Z",
    ffmpeg: "ffmpeg version fixture",
    sources: [{ role: "video" as const, path: "outputs/clip-a.mp4", checksum: "aaa", rights: "original" as const }],
  },
};

describe("render manifest provenance", () => {
  it("accepts an original local render manifest", () => {
    expect(buildRenderManifest(sample).provenance.rights).toBe("original");
    expect(renderManifestSchema.parse(sample).provider).toBe("local-ffmpeg");
  });

  it("rejects a manifest that omits source provenance", () => {
    expect(() =>
      buildRenderManifest({
        ...sample,
        provenance: { ...sample.provenance, sources: [] },
      }),
    ).toThrow();
  });
});
