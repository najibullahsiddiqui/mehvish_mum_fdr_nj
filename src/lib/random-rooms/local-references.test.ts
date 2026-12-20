import { describe, expect, it } from "vitest";
import { characterSheetPrompt, REFERENCE_BACKGROUND } from "@/lib/random-rooms/local-references";
import { characterLayout } from "@/lib/image/local-image";

describe("character reference sheets", () => {
  it("describes one full-body character on a plain background for clean cutouts", () => {
    const prompt = characterSheetPrompt({
      name: "Rex",
      characterType: "robot",
      visualDescription: "Compact rounded robot with expressive LED eyes, a red hoodie.",
      signatureTraits: ["red hoodie", "**LED eyes**"],
    });
    expect(prompt).toContain("full body character design of Rex");
    expect(prompt).toContain("red hoodie");
    expect(prompt).toContain(REFERENCE_BACKGROUND);
    expect(prompt).toContain("no other characters");
    expect(prompt).not.toContain("**");
  });
});

describe("character layout", () => {
  it("centres one character and stages two facing each other", () => {
    expect(characterLayout(1)).toEqual([{ centerX: 0.5, bottomY: 0.97, heightFrac: 0.62, flip: false }]);
    const two = characterLayout(2);
    expect(two[0]!.centerX).toBeLessThan(0.5);
    expect(two[1]!.centerX).toBeGreaterThan(0.5);
    expect(two[1]!.flip).toBe(true);
  });

  it("never stages more than four", () => {
    expect(characterLayout(9)).toHaveLength(4);
  });
});
