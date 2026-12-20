import { describe, expect, it } from "vitest";
import { adaptiveSpeed, captionLimitsForFormat, PACING, speechRateCps, targetCpsForScene } from "@/lib/voice/pacing";

describe("adaptive narration pacing", () => {
  it("measures visible characters per second like the caption check", () => {
    expect(speechRateCps("ab cd", 2)).toBe(2);
    expect(speechRateCps("x", 0)).toBe(0);
  });

  it("leaves readable scenes alone", () => {
    expect(adaptiveSpeed({ measuredCps: 15, currentSpeed: 1, targetCps: 15.5 })).toBeNull();
    expect(adaptiveSpeed({ measuredCps: 15.8, currentSpeed: 1, targetCps: 15.5 })).toBeNull();
  });

  it("slows a fast scene only as much as needed", () => {
    expect(adaptiveSpeed({ measuredCps: 17.2, currentSpeed: 1, targetCps: 15.5 })).toBe(0.9);
  });

  it("never drops below the floor or speeds a scene up", () => {
    expect(adaptiveSpeed({ measuredCps: 30, currentSpeed: 1, targetCps: 15.5 })).toBe(PACING.minSpeed);
    expect(adaptiveSpeed({ measuredCps: 20, currentSpeed: PACING.minSpeed, targetCps: 15.5 })).toBeNull();
  });

  it("lets the hook run a little faster than body scenes", () => {
    expect(targetCpsForScene(0)).toBeGreaterThan(targetCpsForScene(1));
  });

  it("gives landscape captions wider lines than vertical ones", () => {
    expect(captionLimitsForFormat("long").maxChars).toBeGreaterThan(captionLimitsForFormat("short").maxChars);
  });
});
