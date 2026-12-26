import { describe, expect, it } from "vitest";
import { spokenText } from "@/lib/explainer/speech";

describe("spokenText", () => {
  const say = { "one as": "one ass", denarius: "dinarius" };

  it("respells a phrase without touching the everyday word", () => {
    expect(spokenText("For one as, as far as we know.", say)).toBe("For one ass, as far as we know.");
  });

  it("matches whole words in any case", () => {
    expect(spokenText("Denarius. Denariuses.", say)).toBe("dinarius. Denariuses.");
  });
});
