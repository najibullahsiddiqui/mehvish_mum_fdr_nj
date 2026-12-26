import { describe, expect, it } from "vitest";
import { unplannedSilences } from "@/lib/explainer/pauses";

describe("unplannedSilences", () => {
  const ends = [5, 10];

  it("accepts the pause between scenes", () => {
    expect(unplannedSilences([{ startSec: 4.35, endSec: 5.05 }], ends, 0.6)).toEqual([]);
  });

  it("flags dead air inside a scene and an overlong gap", () => {
    const inside = { startSec: 2, endSec: 2.8 };
    const long = { startSec: 8.5, endSec: 10.1 };
    expect(unplannedSilences([inside, long], ends, 0.6)).toEqual([inside, long]);
  });
});
