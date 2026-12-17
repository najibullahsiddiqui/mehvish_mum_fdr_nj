import { describe, expect, it } from "vitest";
import { renderArtifactPaths } from "./service";

describe("render artifact paths", () => {
  it("gives each render job its own concat list, partial file and final file", () => {
    const first = renderArtifactPaths("renders", "EP1", "job-a");
    const second = renderArtifactPaths("renders", "EP1", "job-b");
    expect(first.concatPath).not.toBe(second.concatPath);
    expect(first.partialPath).not.toBe(second.partialPath);
    expect(first.outputPath).not.toBe(second.outputPath);
    expect(first.partialPath).not.toBe(first.outputPath);
    expect(first.outputPath).toContain("job-a");
    expect(first.partialPath.endsWith(".partial.mp4")).toBe(true);
    expect(first.manifestPath.endsWith(".manifest.json")).toBe(true);
    expect(first.thumbnailPath.endsWith(".jpg")).toBe(true);
    expect(second.outputPath).toContain("job-b");
  });
});
