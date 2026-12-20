import { describe, expect, it } from "vitest";
import { parseSilenceSpans, pauseCompressionFilter, sceneDurationForSpeech, trimSilenceFilter } from "@/lib/render/audio-trim";
import { buildEncodeArgs, loudnormFilter, loudnormSecondPassFilter, parseLoudnormJson } from "@/lib/render/encode";

describe("speech-led scene timing", () => {
  it("keeps the gap after narration below the measured silence threshold", () => {
    const spoken = 2.11;
    const scene = sceneDurationForSpeech(spoken);
    expect(scene - spoken).toBeGreaterThanOrEqual(0.25);
    expect(scene - spoken).toBeLessThan(0.6);
  });

  it("aligns scene length to whole frames", () => {
    const scene = sceneDurationForSpeech(3.333);
    expect(Math.abs(scene * 30 - Math.round(scene * 30))).toBeLessThan(1e-9);
  });

  it("never returns a scene shorter than the minimum", () => {
    expect(sceneDurationForSpeech(0.4)).toBe(1.5);
  });

  it("trims both edges and keeps inner pauses", () => {
    const filter = trimSilenceFilter();
    expect(filter.match(/silenceremove/g)).toHaveLength(2);
    expect(filter).toContain("areverse");
    expect(filter).not.toContain("stop_periods");
  });
});

describe("final mix loudness", () => {
  const base = {
    ffmpegPath: "ffmpeg",
    videoPaths: ["a.mp4"],
    voices: [{ localPath: "v.wav", startMs: 0 }],
    captions: [],
    concatPath: "t.ffconcat",
    subtitlesPath: "c.srt",
    partialPath: "p.mp4",
    outputPath: "o.mp4",
    width: 720,
    height: 1280,
    fps: 30,
    preset: "ultrafast",
    videoCrf: 28,
  } as unknown as Parameters<typeof buildEncodeArgs>[0];

  it("normalizes the voice mix to -14 LUFS by default", () => {
    const graph = buildEncodeArgs(base).join(" ");
    expect(graph).toContain(loudnormFilter(-14));
  });

  it("can skip normalization explicitly", () => {
    const graph = buildEncodeArgs({ ...base, loudnessTargetLufs: null }).join(" ");
    expect(graph).not.toContain("loudnorm");
  });

  it("does not add an audio chain when there is no voice", () => {
    const graph = buildEncodeArgs({ ...base, voices: [] }).join(" ");
    expect(graph).not.toContain("loudnorm");
    expect(graph).toContain("-an");
  });
});

describe("inner pause compression", () => {
  it("parses silencedetect spans", () => {
    const stderr = "[x] silence_start: 1.5\n[x] silence_end: 2.3 | silence_duration: 0.8\n[x] silence_start: 4\n[x] silence_end: 4.2 | silence_duration: 0.2\n";
    expect(parseSilenceSpans(stderr)).toEqual([
      { startSec: 1.5, endSec: 2.3 },
      { startSec: 4, endSec: 4.2 },
    ]);
  });

  it("cuts only the middle of pauses longer than the limit", () => {
    const filter = pauseCompressionFilter([
      { startSec: 1.5, endSec: 2.3 },
      { startSec: 4, endSec: 4.2 },
    ]);
    expect(filter).toBe("aselect='not(between(t,1.700,2.100))',asetpts=N/SR/TB");
  });

  it("returns null when no pause is long", () => {
    expect(pauseCompressionFilter([{ startSec: 0, endSec: 0.3 }])).toBeNull();
  });
});

describe("two-pass loudness", () => {
  const json = `[Parsed_loudnorm_0 @ x]\n{\n\t"input_i" : "-15.30",\n\t"input_tp" : "-1.50",\n\t"input_lra" : "6.20",\n\t"input_thresh" : "-25.60",\n\t"output_i" : "-14.10",\n\t"target_offset" : "0.10"\n}\n`;

  it("parses loudnorm measurement JSON", () => {
    expect(parseLoudnormJson(json)).toMatchObject({ input_i: "-15.30", input_lra: "6.20", target_offset: "0.10" });
  });

  it("rejects incomplete measurement output", () => {
    expect(parseLoudnormJson("no json here")).toBeNull();
    expect(parseLoudnormJson('{"input_i":"-15"}')).toBeNull();
  });

  it("builds a linear second pass with measured values", () => {
    const filter = loudnormSecondPassFilter(parseLoudnormJson(json)!, -14);
    expect(filter).toContain("measured_I=-15.30");
    expect(filter).toContain("linear=true");
    expect(filter).toContain("LRA=11");
  });
});
