import { describe, expect, it } from "vitest";
import { lintRetentionScript } from "@/lib/script/lints";

describe("lintRetentionScript", () => {
  it("flags greeting openers and long hooks", () => {
    const result = lintRetentionScript({
      templateId: "educational-short",
      hook: "Hey guys welcome back to the channel today",
      beats: [{ name: "payoff", text: "A short callback line." }],
    });
    expect(result.pass).toBe(false);
    expect(result.issues.some((i) => i.code === "hook_greeting")).toBe(true);
  });
});