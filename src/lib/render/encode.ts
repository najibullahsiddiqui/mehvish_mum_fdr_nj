import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { captionsToSrt, ffconcatContent, type CaptionCue, type VoiceCue } from "@/lib/render/plan";

const execFileAsync = promisify(execFile);

export type EncodeTimelineInput = {
  ffmpegPath: string;
  videoPaths: string[];
  voices: VoiceCue[];
  captions: CaptionCue[];
  concatPath: string;
  subtitlesPath: string;
  assPath?: string | null;
  partialPath: string;
  outputPath: string;
  width: number;
  height: number;
  fps: number;
  preset: string;
  videoCrf: number;
  /** Integrated loudness target for the final mix. Platforms normalize near -14 LUFS. Null skips normalization. */
  loudnessTargetLufs?: number | null;
};

export const DEFAULT_LOUDNESS_TARGET_LUFS = -14;

export function loudnormFilter(targetLufs: number) {
  return `loudnorm=I=${targetLufs}:TP=-1.5:LRA=11,aresample=48000`;
}

export type LoudnormMeasurement = {
  input_i: string;
  input_tp: string;
  input_lra: string;
  input_thresh: string;
  target_offset: string;
};

/** Reads the JSON block that loudnorm prints with print_format=json. */
export function parseLoudnormJson(output: string): LoudnormMeasurement | null {
  const start = output.lastIndexOf("{");
  const end = output.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(output.slice(start, end + 1)) as Partial<LoudnormMeasurement>;
    const keys = ["input_i", "input_tp", "input_lra", "input_thresh", "target_offset"] as const;
    if (keys.some((key) => !Number.isFinite(Number(parsed[key])))) return null;
    return parsed as LoudnormMeasurement;
  } catch {
    return null;
  }
}

/** Second loudnorm pass with measured values, linear when the measured range allows it. */
export function loudnormSecondPassFilter(measured: LoudnormMeasurement, targetLufs: number, truePeakDb = -1.5) {
  const lra = Math.min(20, Math.max(11, Math.ceil(Number(measured.input_lra) + 1)));
  return [
    `loudnorm=I=${targetLufs}:TP=${truePeakDb}:LRA=${lra}`,
    `measured_I=${measured.input_i}`,
    `measured_TP=${measured.input_tp}`,
    `measured_LRA=${measured.input_lra}`,
    `measured_thresh=${measured.input_thresh}`,
    `offset=${measured.target_offset}`,
    "linear=true",
  ].join(":") + ",aresample=48000";
}

/**
 * Measures the mixed audio and applies a linear second loudnorm pass when the first pass missed the target.
 * Failure keeps the single-pass result, which is already normalized.
 */
export async function refineLoudness(ffmpegPath: string, mediaPath: string, targetLufs: number, truePeakDb = -1.5) {
  const refinedPath = `${mediaPath}.loud.mp4`;
  try {
    const { stderr } = await execFileAsync(
      ffmpegPath,
      ["-hide_banner", "-nostats", "-i", mediaPath, "-vn", "-af", `loudnorm=I=${targetLufs}:TP=${truePeakDb}:LRA=11:print_format=json`, "-f", "null", "-"],
      { timeout: 10 * 60_000, maxBuffer: 8 * 1024 * 1024, windowsHide: true },
    );
    const measured = parseLoudnormJson(stderr);
    if (!measured || Math.abs(Number(measured.input_i) - targetLufs) <= 0.5) return false;
    await execFileAsync(
      ffmpegPath,
      [
        "-hide_banner", "-y", "-i", mediaPath,
        "-map", "0:v", "-map", "0:a",
        "-c:v", "copy",
        "-af", loudnormSecondPassFilter(measured, targetLufs, truePeakDb),
        "-c:a", "aac", "-b:a", "192k",
        "-movflags", "+faststart",
        "-f", "mp4", refinedPath,
      ],
      { timeout: 10 * 60_000, maxBuffer: 8 * 1024 * 1024, windowsHide: true },
    );
    await rename(refinedPath, mediaPath);
    return true;
  } catch {
    await rm(refinedPath, { force: true });
    return false;
  }
}

function subtitleFilterPath(filePath: string) {
  return filePath.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

export function buildEncodeArgs(input: EncodeTimelineInput) {
  const args = ["-y", "-f", "concat", "-safe", "0", "-i", input.concatPath];
  for (const voice of input.voices) args.push("-i", voice.localPath);

  const baseVideoFilters = `scale=${input.width}:${input.height}:force_original_aspect_ratio=increase,crop=${input.width}:${input.height},fps=${input.fps}`;
  const videoFilters = input.assPath
    ? `${baseVideoFilters},ass='${subtitleFilterPath(input.assPath)}'`
    : input.captions.length
      ? `${baseVideoFilters},subtitles='${subtitleFilterPath(input.subtitlesPath)}':force_style='Alignment=2,FontSize=18,Outline=2,Shadow=1,MarginV=110'`
      : baseVideoFilters;

  if (input.voices.length) {
    const audioParts = input.voices.map((voice, index) => `[${index + 1}:a]adelay=${Math.round(voice.startMs)}|${Math.round(voice.startMs)}[a${index}]`);
    const mixInputs = input.voices.map((_, index) => `[a${index}]`).join("");
    const target = input.loudnessTargetLufs === undefined ? DEFAULT_LOUDNESS_TARGET_LUFS : input.loudnessTargetLufs;
    const loudness = target === null ? "" : `,${loudnormFilter(target)}`;
    args.push(
      "-filter_complex",
      `${audioParts.join(";")};[0:v]${videoFilters}[vout];${mixInputs}amix=inputs=${input.voices.length}:normalize=0:dropout_transition=0${loudness}[aout]`,
      "-map",
      "[vout]",
      "-map",
      "[aout]",
    );
  } else {
    args.push("-filter_complex", `[0:v]${videoFilters}[vout]`, "-map", "[vout]", "-an");
  }
  args.push("-c:v", "libx264", "-preset", input.preset, "-crf", String(input.videoCrf), "-pix_fmt", "yuv420p");
  if (input.voices.length) args.push("-c:a", "aac", "-b:a", "192k");
  args.push("-movflags", "+faststart", input.partialPath);
  return args;
}

export async function encodeTimeline(input: EncodeTimelineInput) {
  await writeFile(input.concatPath, ffconcatContent(input.videoPaths), "utf8");
  if (input.captions.length) await writeFile(input.subtitlesPath, captionsToSrt(input.captions), "utf8");

  try {
    await execFileAsync(input.ffmpegPath, buildEncodeArgs(input), {
      timeout: 20 * 60_000,
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true,
    });
    const target = input.loudnessTargetLufs === undefined ? DEFAULT_LOUDNESS_TARGET_LUFS : input.loudnessTargetLufs;
    if (input.voices.length && target !== null) await refineLoudness(input.ffmpegPath, input.partialPath, target);
    await rename(input.partialPath, input.outputPath);
    const bytes = await readFile(input.outputPath);
    return {
      checksum: createHash("sha256").update(bytes).digest("hex"),
      byteLength: bytes.byteLength,
    };
  } catch (error) {
    await rm(input.partialPath, { force: true });
    throw error;
  }
}

export async function sha256File(filePath: string) {
  const bytes = await readFile(filePath);
  return createHash("sha256").update(bytes).digest("hex");
}
