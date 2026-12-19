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
    const { stdout } = await execFileAsync(
      input.ffmpegPath,
      ["-hide_banner", "-i", input.mediaPath, "-af", "ebur128=framelog=quiet", "-f", "null", "-"],
      { timeout: 120_000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
    );
    const integrated = stdout.match(/I:\s*(-?\d+(?:\.\d+)?)\s*LUFS/);
    const peak = stdout.match(/Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS/);
    if (integrated) loudnessLUFS = Number(integrated[1]);
    if (peak) truePeakDb = Number(peak[1]);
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

  for (const [code, filter] of [
    ["black_segment", "blackdetect=d=0.5:pix_th=0.10"],
    ["silence_segment", "silencedetect=noise=-35dB:d=0.6"],
    ["freeze_segment", "freezedetect=n=-60dB:d=0.6"],
  ] as const) {
    try {
      const { stderr } = await execFileAsync(
        input.ffmpegPath,
        ["-hide_banner", "-i", input.mediaPath, "-vf", filter, "-f", "null", "-"],
        { timeout: 120_000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
      );
      const hits = (stderr.match(/black_start|silence_start|freeze_start/g) || []).length;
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