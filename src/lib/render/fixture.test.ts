import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolveFfmpegBinary } from "@/lib/render/ffmpeg-bin";
import { renderOriginalFixture } from "@/lib/render/fixture";
import { renderManifestSchema } from "@/lib/render/manifest";

const workspaces: string[] = [];

afterEach(async () => {
  await Promise.all(workspaces.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

const ffmpegPath = await resolveFfmpegBinary("ffmpeg");

describe("original local fixture renders", () => {
  it("renders a playable vertical short and a landscape long-form with provenance", async () => {
    expect(ffmpegPath, "Local FFmpeg is required for render verification.").toBeTruthy();
    if (!ffmpegPath) return;

    const workDir = await mkdtemp(path.join(tmpdir(), "cp2-05-render-"));
    workspaces.push(workDir);

    const shortRender = await renderOriginalFixture({ workDir, format: "short", ffmpegPath });
    const longRender = await renderOriginalFixture({ workDir, format: "long", ffmpegPath });

    expect(shortRender.probe.playable).toBe(true);
    expect(shortRender.probe.codec).toBe("h264");
    expect(shortRender.probe.width).toBe(360);
    expect(shortRender.probe.height).toBe(640);
    expect(shortRender.probe.durationSec).toBeGreaterThan(0);

    expect(longRender.probe.playable).toBe(true);
    expect(longRender.probe.codec).toBe("h264");
    expect(longRender.probe.width).toBe(640);
    expect(longRender.probe.height).toBe(360);
    expect(longRender.probe.durationSec).toBeGreaterThan(0);
    expect(longRender.manifest.chapters).toHaveLength(2);
    expect(longRender.manifest.format).toBe("long");
    expect(shortRender.manifest.format).toBe("short");

    for (const result of [shortRender, longRender]) {
      const parsed = renderManifestSchema.parse(JSON.parse(await readFile(result.manifestPath, "utf8")));
      expect(parsed.provenance.rights).toBe("original");
      expect(parsed.provenance.sources.length).toBeGreaterThan(0);
      expect(parsed.output.checksum).toHaveLength(64);
      expect(parsed.provider).toBe("local-ffmpeg");
      expect(parsed.thumbnail?.mimeType).toBe("image/jpeg");
    }
  }, 120_000);
});
