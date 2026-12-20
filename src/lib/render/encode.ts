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
};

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
    args.push(
      "-filter_complex",
      `${audioParts.join(";")};[0:v]${videoFilters}[vout];${mixInputs}amix=inputs=${input.voices.length}:normalize=0:dropout_transition=0[aout]`,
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
