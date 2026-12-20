import { describe, expect, it } from "vitest";
import { approximateWordTimings, assertNoOverlaps, buildAssKaraoke, buildAssKaraokeWithStats, chunkCaptionLines } from "@/lib/captions/ass";

describe("ASS karaoke captions", () => {
  it("labels approximate timing and enforces CPS cap", () => {
    const words = approximateWordTimings("One two three", 0, 3000);
    const ass = buildAssKaraoke({
      lines: [{ words }],
      platform: "shorts",
      timingKind: "approximate",
    });
    expect(ass).toContain("approximate");
    expect(ass).toContain("{\\kf");
    assertNoOverlaps([{ words }]);
  });
});
describe("caption line chunking", () => {
  const words = "This is a much longer narration sentence. It keeps going with several more words here"
    .split(" ")
    .map((word, index) => ({ word, startMs: index * 300, endMs: index * 300 + 260 }));

  it("splits narration into short lines and breaks after sentence punctuation", () => {
    const lines = chunkCaptionLines(words);
    expect(lines.length).toBeGreaterThan(2);
    for (const line of lines) {
      expect(line.words.length).toBeLessThanOrEqual(6);
      expect(line.words.map((w) => w.word).join(" ").length).toBeLessThanOrEqual(28);
    }
    expect(lines[0]!.words.at(-1)!.word).toBe("longer");
    expect(lines.some((line) => line.words.at(-1)!.word === "sentence.")).toBe(true);
  });

  it("never holds a line past the next line's start", () => {
    const lines = chunkCaptionLines(words);
    for (let i = 0; i < lines.length - 1; i += 1) {
      expect(lines[i]!.displayEndMs!).toBeLessThanOrEqual(lines[i + 1]!.words[0]!.startMs);
    }
  });

  it("reports fast measured lines instead of refusing the whole caption file", () => {
    const fast = [{ words: [{ word: "Supercalifragilistic", startMs: 0, endMs: 300 }] }];
    expect(() => buildAssKaraoke({ lines: fast, platform: "shorts", timingKind: "measured" })).toThrow(/17/);
    const built = buildAssKaraokeWithStats({ lines: fast, platform: "shorts", timingKind: "measured", cpsPolicy: "report" });
    expect(built.stats.linesOverCap).toBe(1);
    expect(built.ass).toContain("Supercalifragilistic");
  });
});
