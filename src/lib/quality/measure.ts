import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { QualityReport } from "@/lib/quality/gates";

const execFileAsync = promisify(execFile);

export type QualityCheckKind = "deterministic" | "ai_judgment" | "human_review";

export type MeasuredCheck = {
  kind: QualityCheckKind;
  code: string;
  pass: boolean;
  value?: number | string | boolean;
  threshold?: string;
  message?: string;
};

export type MeasuredQualityReport = {
  checks: MeasuredCheck[];
  passed: boolean;
  loudnessLUFS?: number;
  truePeakDb?: number;
};

export const SEGMENT_PROBES = [
  { code: "black_segment", stream: "video", filter: "blackdetect=d=0.5:pix_th=0.10", marker: "black_start" },
  { code: "silence_segment", stream: "audio", filter: "silencedetect=noise=-35dB:d=0.6", marker: "silence_start" },
  { code: "freeze_segment", stream: "video", filter: "freezedetect=n=-60dB:d=0.6", marker: "freeze_start" },
] as const;

/** FFmpeg arguments for one segment probe. Audio filters must go through -af, video filters through -vf. */
export function segmentProbeArgs(mediaPath: string, probe: (typeof SEGMENT_PROBES)[number]) {
  return ["-hide_banner", "-i", mediaPath, probe.stream === "audio" ? "-af" : "-vf", probe.filter, "-f", "null", "-"];
}

/** Reads the ebur128 summary. FFmpeg prints it on stderr. */
export function parseEbur128Summary(output: string) {
  const summary = output.includes("Summary:") ? output.slice(output.lastIndexOf("Summary:")) : output;
  const integrated = summary.match(/I:\s*(-?\d+(?:\.\d+)?)\s*LUFS/);
  const peak = summary.match(/Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS/);
  return {
    loudnessLUFS: integrated ? Number(integrated[1]) : undefined,
    truePeakDb: peak ? Number(peak[1]) : undefined,
  };
}

export async function runFfmpegMeasurement(input: {
  ffmpegPath: string;
  ffprobePath: string;
  mediaPath: string;
  captionsCps?: number;
  plannedDurationSec?: number;
}) {
  const checks: MeasuredCheck[] = [];
  let loudnessLUFS: number | undefined;
  let truePeakDb: number | undefined;

  try {
    const { stdout, stderr } = await execFileAsync(
      input.ffmpegPath,
      ["-hide_banner", "-nostats", "-i", input.mediaPath, "-af", "ebur128=framelog=quiet:peak=true", "-f", "null", "-"],
      { timeout: 120_000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
    );
    ({ loudnessLUFS, truePeakDb } = parseEbur128Summary(`${stdout}\n${stderr}`));
    if (loudnessLUFS === undefined) {
      checks.push({ kind: "deterministic", code: "loudness_lufs", pass: false, message: "Loudness summary was not found." });
    }
    if (typeof loudnessLUFS === "number") {
      checks.push({
        kind: "deterministic",
        code: "loudness_lufs",
        pass: loudnessLUFS >= -15 && loudnessLUFS <= -13,
        value: loudnessLUFS,
        threshold: "-14 ±1 LUFS",
      });
    }
    if (typeof truePeakDb === "number") {
      checks.push({
        kind: "deterministic",
        code: "true_peak",
        pass: truePeakDb <= -1,
        value: truePeakDb,
        threshold: "<= -1 dBTP",
      });
    }
  } catch {
    checks.push({ kind: "deterministic", code: "loudness_lufs", pass: false, message: "Could not measure loudness." });
  }

  for (const probe of SEGMENT_PROBES) {
    const code = probe.code;
    try {
      const { stderr } = await execFileAsync(
        input.ffmpegPath,
        segmentProbeArgs(input.mediaPath, probe),
        { timeout: 120_000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
      );
      const hits = (stderr.match(new RegExp(probe.marker, "g")) || []).length;
      checks.push({
        kind: "deterministic",
        code,
        pass: hits === 0,
        value: hits,
        threshold: "0 unplanned hits > 0.5s",
      });
    } catch {
      checks.push({ kind: "deterministic", code, pass: false, message: `${code} probe failed.` });
    }
  }

  if (typeof input.captionsCps === "number") {
    checks.push({
      kind: "deterministic",
      code: "caption_cps",
      pass: input.captionsCps <= 17,
      value: input.captionsCps,
      threshold: "<= 17 chars/s",
    });
  }

  if (typeof input.plannedDurationSec === "number") {
    try {
      const { stdout } = await execFileAsync(input.ffprobePath, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", input.mediaPath], {
        timeout: 30_000,
        windowsHide: true,
      });
      const actual = Number(stdout.trim());
      if (Number.isFinite(actual)) {
        checks.push({
          kind: "deterministic",
          code: "duration_plan",
          pass: Math.abs(actual - input.plannedDurationSec) <= Math.max(2, input.plannedDurationSec * 0.15),
          value: actual,
          threshold: `~${input.plannedDurationSec}s plan`,
        });
      }
    } catch {
      checks.push({ kind: "deterministic", code: "duration_plan", pass: false, message: "Duration probe failed." });
    }
  }

  const passed = checks.every((c) => c.pass);
  return { checks, passed, loudnessLUFS, truePeakDb };
}

export function mergeMeasuredIntoQualityReport(base: QualityReport, measured: MeasuredQualityReport): QualityReport {
  return {
    ...base,
    clipped: measured.truePeakDb !== undefined ? measured.truePeakDb > -1 : base.clipped,
    captionsPresent: base.captionsPresent,
  };
}