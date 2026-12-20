import { describe, expect, it } from "vitest";
import { parseEbur128Summary, SEGMENT_PROBES, segmentProbeArgs } from "@/lib/quality/measure";

describe("measured probe arguments", () => {
  it("routes silencedetect through the audio filter chain", () => {
    const silence = SEGMENT_PROBES.find((probe) => probe.code === "silence_segment")!;
    const args = segmentProbeArgs("in.mp4", silence);
    expect(args[args.indexOf(silence.filter) - 1]).toBe("-af");
  });

  it("routes black and freeze detection through the video filter chain", () => {
    for (const code of ["black_segment", "freeze_segment"] as const) {
      const probe = SEGMENT_PROBES.find((item) => item.code === code)!;
      const args = segmentProbeArgs("in.mp4", probe);
      expect(args[args.indexOf(probe.filter) - 1]).toBe("-vf");
    }
  });
});

describe("ebur128 summary", () => {
  it("reads integrated loudness and true peak from the summary block", () => {
    const stderr = "[Parsed_ebur128_0 @ x] t: 1 M: -20 S: -21 I: -30.0 LUFS\n[Parsed_ebur128_0 @ x] Summary:\n\n  Integrated loudness:\n    I:         -14.2 LUFS\n    Threshold: -24.6 LUFS\n\n  True peak:\n    Peak:       -1.6 dBFS\n";
    expect(parseEbur128Summary(stderr)).toEqual({ loudnessLUFS: -14.2, truePeakDb: -1.6 });
  });

  it("returns undefined when there is no summary", () => {
    expect(parseEbur128Summary("")).toEqual({ loudnessLUFS: undefined, truePeakDb: undefined });
  });
});
