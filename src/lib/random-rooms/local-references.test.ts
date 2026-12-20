import { describe, expect, it } from "vitest";
import { characterSheetPrompt, lookLabels, REFERENCE_BACKGROUND, silhouetteWords } from "@/lib/random-rooms/local-references";
import { characterLayout } from "@/lib/image/local-image";

describe("character reference sheets", () => {
  it("describes one full-body character on a plain background for clean cutouts", () => {
    const prompt = characterSheetPrompt({
      name: "Rex",
      characterType: "robot",
      visualDescription: "Compact rounded robot with expressive LED eyes, a red hoodie.",
      signatureTraits: ["red hoodie", "**LED eyes**"],
    });
    expect(prompt.startsWith("one single ")).toBe(true);
    expect(prompt).toContain("red hoodie");
    expect(prompt).toContain(REFERENCE_BACKGROUND);
    expect(prompt).toContain("one character alone");
    expect(prompt).not.toMatch(/\bno (text|watermark|other characters)\b/);
    expect(prompt).not.toContain("**");
  });

  it("spells out compact proportions for Rex and a non-robot silhouette for Glitch", () => {
    const rex = { name: "Rex", characterType: "robot", visualDescription: "Compact rounded robot with expressive LED eyes, a red hoodie.", signatureTraits: ["red hoodie", "compact rounded body"] };
    const glitch = { name: "Glitch", characterType: "AI assistant / digital entity", visualDescription: "Recognizable digital AI personality with a distinct non-robot silhouette.", signatureTraits: ["flickering cyan/magenta accents"] };
    expect(characterSheetPrompt(rex)).toMatch(/small round toy robot.*chibi proportions.*short stubby arms and legs/);
    expect(silhouetteWords(glitch).kind).toBe("a tiny floating holographic orb creature");
    expect(silhouetteWords(glitch).shape).not.toMatch(/body/);
    expect(characterSheetPrompt(glitch)).not.toMatch(/\brobot\b(?!-)/);
    expect(lookLabels(rex).drift).toMatch(/tall humanoid robot/);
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
