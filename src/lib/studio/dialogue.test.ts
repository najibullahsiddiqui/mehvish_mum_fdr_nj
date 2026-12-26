import { describe, expect, it } from "vitest";
import { isSpoken, usableLines } from "@/lib/studio/dialogue";

const names = ["Rex", "Glitch"];

describe("dialogue checks", () => {
  it("accepts speech, including a line that addresses the other character", () => {
    expect(isSpoken("Glitch, please tidy the kitchen.", names)).toBe(true);
    expect(isSpoken("Which window do you want cracked?", names)).toBe(true);
  });

  it("refuses narration and stage directions", () => {
    expect(isSpoken("Rex pulls a toaster towards the fridge, toppling it.", names)).toBe(false);
    expect(isSpoken("Glitch's face scrunches up in confusion.", names)).toBe(false);
    expect(isSpoken("(sighs) Fine.", names)).toBe(false);
  });

  it("drops unknown speakers and repeats, and strips a name prefix", () => {
    const kept = usableLines([{ speaker: "rex", line: "Rex: I am the tidiest robot alive." }, { speaker: "Bob", line: "Hello there everyone." }, { speaker: "Glitch", line: "I am the tidiest robot alive." }], names);
    expect(kept).toEqual([{ speaker: "Rex", line: "I am the tidiest robot alive." }]);
  });
});
