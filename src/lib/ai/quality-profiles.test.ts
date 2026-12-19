import { describe, expect, it } from "vitest";
import { assertGenuineTextGeneration, resolveChannelQualityProfile, resolveQualityProfile } from "@/lib/ai/quality-profiles";

describe("content quality profiles", () => {
  it("keeps lightweight mode explicit about mock text", () => {
    const profile = resolveQualityProfile(undefined);
    expect(profile.id).toBe("lightweight_local");
    expect(profile.allowsMockText).toBe(true);
    expect(() => assertGenuineTextGeneration({ providerId: "mock", profile })).not.toThrow();
  });

  it("refuses to present mock text as high-quality AI", () => {
    const profile = resolveQualityProfile("high_quality_story");
    expect(() => assertGenuineTextGeneration({ providerId: "mock", profile })).toThrow(/not genuine AI/i);
  });

  it("allows a configured local model for cinematic text", () => {
    const profile = resolveQualityProfile("cinematic_random_rooms");
    expect(() => assertGenuineTextGeneration({ providerId: "ollama", profile })).not.toThrow();
  });

  it("maps profile aliases and prefers a channel default over the machine default", () => {
    expect(resolveQualityProfile("A").id).toBe("lightweight_local");
    expect(resolveChannelQualityProfile("high_quality_story", "lightweight_local").id).toBe("high_quality_story");
  });
});
