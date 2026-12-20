import { describe, expect, it } from "vitest";
import { narrationPart, sceneTexts, SHORT_WORD_BUDGET } from "@/lib/production/standard-render";

const words = (count: number, word = "word") => Array.from({ length: count }, () => word).join(" ");

describe("scene texts", () => {
  it("drops heading-only parts and example labels", () => {
    expect(narrationPart("## The Power Outage")).toBe("");
    expect(narrationPart("Example: A family of four.")).toBe("A family of four.");
  });

  it("fits a short's body to the word budget in story order", () => {
    const body = ["## One", words(30, "a"), words(35, "b"), words(27, "c"), words(5, "zz")].join("\n\n");
    const texts = sceneTexts({ topic: "t", scripts: [{ hook: words(9), intro: words(39), body, cta: words(25), outro: "" }] }, "short");
    expect(texts).toHaveLength(5);
    const total = texts.join(" ").split(/\s+/).length;
    expect(total).toBeLessThanOrEqual(SHORT_WORD_BUDGET);
    // The 27-word part does not fit, so the later 5-word part is not pulled forward out of order.
    expect(texts.join(" ")).not.toContain("zz");
  });

  it("keeps every body part of a long video up to sixteen", () => {
    const body = Array.from({ length: 20 }, (_, i) => `Part ${i}`).join("\n\n");
    expect(sceneTexts({ topic: "t", scripts: [{ hook: "h", intro: "i", body, cta: "c", outro: "" }] }, "long")).toHaveLength(19);
  });
});
