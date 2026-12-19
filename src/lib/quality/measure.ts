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

function combinedOutput(result: { stdout?: string; stderr?: string }) {
  return `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
}

export async function runFfmpegMeasurement(input: {
  ffmpegPath: string;
  ffprobePath: string;
  mediaPath: string;
  captionsCps?: number;
  plannedDurationSec?: number;
  captionTiming?: "measured" | "approximate";
  plannedHoldCount?: number;
}) {
  const checks: MeasuredCheck[] = [];
  let loudnessLUFS: number | undefined;
  let truePeakDb: number | undefined;

  try {
    const result = await execFileAsync(
      input.ffmpegPath,
      ["-hide_banner", "-i", input.mediaPath, "-af", "ebur128=peak=true", "-f", "null", "-"],
      { timeout: 120_000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
    );
    const text = combinedOutput(result);
    const summary = text.includes("Summary:") ? text.slice(text.lastIndexOf("Summary:")) : text;
    const integrated = summary.match(/I:\s*(-?\d+(?:\.\d+)?)\s*LUFS/);
    const peak = summary.match(/Peak:\s*(-?\d+(?:\.\d+)?)\s*dB(?:FS|TP)/) || summary.match(/True peak:\s*(-?\d+(?:\.\d+)?)/i);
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
    } else {
      checks.push({ kind: "deterministic", code: "loudness_lufs", pass: false, message: "Could not parse integrated loudness." });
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

  for (const [code, filter, stream] of [
    ["black_segment", "blackdetect=d=0.5:pix_th=0.10", "v"],
    ["silence_segment", "silencedetect=noise=-35dB:d=0.6", "a"],
    ["freeze_segment", "freezedetect=n=-60dB:d=0.6", "v"],
  ] as const) {
    try {
      const result = await execFileAsync(
        input.ffmpegPath,
        ["-hide_banner", "-i", input.mediaPath, stream === "a" ? "-af" : "-vf", filter, "-f", "null", "-"],
        { timeout: 120_000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
      );
      const hits = (combinedOutput(result).match(/black_start|silence_start|freeze_start/g) || []).length;
      const planned = code !== "black_segment" && (input.plannedHoldCount ?? 0) > 0;
      checks.push({
        kind: "deterministic",
        code,
        pass: hits === 0 || planned,
        value: hits,
        threshold: planned ? "planned holds allowed" : "0 unplanned hits > 0.5s",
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

  if (input.captionTiming) {
    checks.push({
      kind: "deterministic",
      code: "caption_timing",
      pass: true,
      value: input.captionTiming,
      threshold: "approximate timing must stay labeled approximate",
      message: input.captionTiming === "approximate" ? "Caption timing is approximate, not measured." : "Caption timing is measured.",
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

  const passed = checks.filter((c) => c.code !== "caption_timing").every((c) => c.pass);
  return { checks, passed, loudnessLUFS, truePeakDb };
}

export function mergeMeasuredIntoQualityReport(base: QualityReport, measured: MeasuredQualityReport): QualityReport {
  return {
    ...base,
    clipped: measured.truePeakDb !== undefined ? measured.truePeakDb > -1 : base.clipped,
    captionsPresent: base.captionsPresent,
  };
}
