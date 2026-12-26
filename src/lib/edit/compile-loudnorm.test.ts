import { describe, expect, it } from "vitest";
import { parseLoudnormMeasuredI } from "@/lib/edit/compile";
import { splitWordsForCps } from "@/lib/captions/ass";
import { compositionForShot } from "@/lib/random-rooms/composition";

describe("compiler helpers", () => {
  it("parses loudnorm input_i from ffmpeg json", () => {
    expect(parseLoudnormMeasuredI('{ "input_i" : "-18.40" }')).toBe("-18.40");
  });

  it("splits caption lines that would exceed 17 CPS", () => {
    const words = [
      { word: "supercalifragilistic", startMs: 0, endMs: 200 },
      { word: "expialidocious", startMs: 200, endMs: 400 },
    ];
    const lines = splitWordsForCps(words, 17);
    expect(lines.length).toBeGreaterThan(1);
  });

  it("cycles Random Rooms composition presets", () => {
    expect(compositionForShot(0).framing).toBe("over-shoulder");
    expect(compositionForShot(1).framing).toBe("two-shot");
  });
});
