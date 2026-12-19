import { describe, expect, it } from "vitest";
import { compileEdlToFfmpeg, estimateMusicDuckDb } from "@/lib/edit/compile";
import { validateEdl } from "@/lib/edit/edl";

describe("EDL compiler", () => {
  it("builds ffmpeg filter graph with ducking notes", () => {
    const edl = validateEdl({
      version: 1,
      templateId: "explainer-short",
      width: 1080,
      height: 1920,
      fps: 30,
      platform: "shorts",
      video: [{ id: "a", assetPath: "a.mp4", durationSec: 5, rights: "original" }],
      voice: { path: "voice.wav" },
      music: { path: "bed.wav", duckUnderVoiceDb: 10 },
      captions: { timing: "approximate", safeZone: { marginBottomPercent: 20, marginRightPercent: 12 } },
      transitions: [],
      loudness: { targetLUFS: -14, truePeakDb: -1 },
    });
    const plan = compileEdlToFfmpeg(edl);
    expect(plan.filterComplex).toContain("concat");
    expect(plan.filterComplex).toContain("1080x1920");
    expect(estimateMusicDuckDb(edl)).toBe(10);
    expect(plan.notes.some((n) => n.includes("music_duck"))).toBe(true);
    expect(plan.notes).toContain("deterministic_compiler_no_shell");
  });
});