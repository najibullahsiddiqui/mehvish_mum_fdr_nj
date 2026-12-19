import { describe, expect, it } from "vitest";
import { approximateWordTimings, assertNoOverlaps, buildAssKaraoke } from "@/lib/captions/ass";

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