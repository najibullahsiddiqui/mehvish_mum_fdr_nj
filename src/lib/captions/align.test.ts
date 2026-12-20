import { describe, expect, it } from "vitest";
import { retimeScriptWords } from "@/lib/captions/align";

describe("script words on measured timings", () => {
  it("keeps the script's spelling of names the recognizer got wrong", () => {
    const recognized = [
      { word: "Ali", startMs: 0, endMs: 300 },
      { word: "stands", startMs: 320, endMs: 600 },
      { word: "alone.", startMs: 620, endMs: 1000 },
    ];
    expect(retimeScriptWords("Eli stands alone.", recognized)).toEqual([
      { word: "Eli", startMs: 0, endMs: 300 },
      { word: "stands", startMs: 320, endMs: 600 },
      { word: "alone.", startMs: 620, endMs: 1000 },
    ]);
  });

  it("interpolates words the recognizer skipped and drops words it invented", () => {
    const recognized = [
      { word: "the", startMs: 0, endMs: 100 },
      { word: "lamp", startMs: 100, endMs: 400 },
      { word: "uh", startMs: 400, endMs: 500 },
      { word: "dead", startMs: 900, endMs: 1200 },
    ];
    const words = retimeScriptWords("The lamp stayed dead.", recognized);
    expect(words.map((word) => word.word)).toEqual(["The", "lamp", "stayed", "dead."]);
    expect(words[2]!.startMs).toBeGreaterThanOrEqual(400);
    expect(words[2]!.endMs).toBeLessThanOrEqual(900);
  });
});
