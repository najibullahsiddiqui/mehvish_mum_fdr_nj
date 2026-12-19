import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { readFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { compileEdlToFfmpeg, parseLoudnormStats, subtitleFilterPath } from "@/lib/edit/compile";
import type { EditDecisionList } from "@/lib/edit/edl";
import { ffconcatContent } from "@/lib/render/plan";
import { writeFile } from "node:fs/promises";

const execFileAsync = promisify(execFile);

async function runFfmpeg(ffmpegPath: string, args: string[], timeout = 20 * 60_000) {
  return execFileAsync(ffmpegPath, args, { timeout, maxBuffer: 12 * 1024 * 1024, windowsHide: true });
}

async function kenBurnsClip(input: {
  ffmpegPath: string;
  sourcePath: string;
  kind: "video" | "image";
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  zoomTo: number;
  outputPath: string;
}) {
  const frames = Math.max(1, Math.round(input.durationSec * input.fps));
  const zoomStep = Math.max(0.0004, (input.zoomTo - 1) / frames);
  const zoom = `zoompan=z='min(zoom+${zoomStep.toFixed(6)},${input.zoomTo})':x='iw/2-(iw/zoom/2)+sin(on/10)*10':y='ih/2-(ih/zoom/2)+cos(on/13)*8':d=${frames}:s=${input.width}x${input.height}:fps=${input.fps}`;
  const vf = `scale=${input.width}:${input.height}:force_original_aspect_ratio=increase,crop=${input.width}:${input.height},${zoom}`;
  const args =
    input.kind === "image"
      ? ["-y", "-loop", "1", "-i", input.sourcePath, "-vf", vf, "-t", String(input.durationSec), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-an", input.outputPath]
      : ["-y", "-i", input.sourcePath, "-vf", vf, "-t", String(input.durationSec), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-an", input.outputPath];
  await runFfmpeg(input.ffmpegPath, args, 120_000);
}

export async function encodeEditDecisionList(input: {
  ffmpegPath: string;
  edl: EditDecisionList;
  workDir: string;
  concatPath: string;
  partialPath: string;
  outputPath: string;
}) {
  const plan = compileEdlToFfmpeg(input.edl);
  const prepared: string[] = [];
  for (const [index, clip] of input.edl.video.entries()) {
    const preparedPath = path.join(input.workDir, `edl-clip-${index + 1}.mp4`);
    await kenBurnsClip({
      ffmpegPath: input.ffmpegPath,
      sourcePath: clip.assetPath,
      kind: clip.kind,
      durationSec: clip.durationSec,
      width: input.edl.width,
      height: input.edl.height,
      fps: input.edl.fps,
      zoomTo: clip.motion?.kenBurns?.zoomTo ?? 1.06,
      outputPath: preparedPath,
    });
    prepared.push(preparedPath);
  }
  await writeFile(input.concatPath, ffconcatContent(prepared), "utf8");

  const silentVideo = path.join(input.workDir, "edl-video.mp4");
  const videoArgs = ["-y", "-f", "concat", "-safe", "0", "-i", input.concatPath];
  if (input.edl.captions.assPath) {
    videoArgs.push("-vf", `subtitles='${subtitleFilterPath(input.edl.captions.assPath)}'`);
  }
  videoArgs.push("-c:v", "libx264", "-preset", "ultrafast", "-crf", "23", "-pix_fmt", "yuv420p", "-an", silentVideo);
  await runFfmpeg(input.ffmpegPath, videoArgs);

  const mixedPath = path.join(input.workDir, "edl-mixed.mp4");
  if (input.edl.voice?.path) {
    const mixArgs = ["-y", "-i", silentVideo, "-i", input.edl.voice.path];
    if (input.edl.music?.path) {
      mixArgs.push("-i", input.edl.music.path);
      const graphPath = path.join(input.workDir, "mix.filter");
      const graph = `[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=1,asplit=2[vce1][vce2];[2:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${input.edl.music.gainDb ?? -18}dB[bed];[bed][vce1]sidechaincompress=threshold=0.08:ratio=8:attack=200:release=1000[ducked];[ducked][vce2]amix=inputs=2:duration=first:dropout_transition=0[aout]`;
      await writeFile(graphPath, graph, "utf8");
      mixArgs.push("-filter_complex", graph, "-map", "0:v", "-map", "[aout]");
    } else {
      mixArgs.push("-map", "0:v", "-map", "1:a");
    }
    mixArgs.push("-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", mixedPath);
    await runFfmpeg(input.ffmpegPath, mixArgs);
  } else {
    await runFfmpeg(input.ffmpegPath, ["-y", "-i", silentVideo, "-c", "copy", mixedPath]);
  }

  const pass1 = await runFfmpeg(input.ffmpegPath, ["-hide_banner", "-i", mixedPath, ...plan.loudnormPass1, "-f", "null", "-"]);
  const stats = parseLoudnormStats(`${pass1.stderr}\n${pass1.stdout}`);
  const measuredI = stats.input_i ?? String(input.edl.loudness.targetLUFS);
  const loudnorm = stats.input_i && stats.input_tp && stats.input_lra && stats.input_thresh
    ? `loudnorm=I=${input.edl.loudness.targetLUFS}:TP=-2:LRA=11:measured_I=${stats.input_i}:measured_TP=${stats.input_tp}:measured_LRA=${stats.input_lra}:measured_thresh=${stats.input_thresh}:offset=${stats.target_offset ?? 0}:linear=true,alimiter=limit=0.79`
    : `loudnorm=I=${input.edl.loudness.targetLUFS}:TP=-2:LRA=11,alimiter=limit=0.79`;
  try {
    await runFfmpeg(input.ffmpegPath, [
      "-y",
      "-i",
      mixedPath,
      "-af",
      loudnorm,
      "-c:v",
      "copy",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-ar",
      "48000",
      input.partialPath,
    ]);
    const limitedPath = path.join(input.workDir, "edl-limited.mp4");
    await runFfmpeg(input.ffmpegPath, [
      "-y",
      "-i",
      input.partialPath,
      "-af",
      "volume=-1.3dB",
      "-c:v",
      "copy",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-ar",
      "48000",
      "-movflags",
      "+faststart",
      limitedPath,
    ]);
    await rm(input.outputPath, { force: true });
    await rename(limitedPath, input.outputPath);
    await rm(input.partialPath, { force: true });
    const bytes = await readFile(input.outputPath);
    return {
      checksum: createHash("sha256").update(bytes).digest("hex"),
      byteLength: bytes.byteLength,
      notes: plan.notes,
      measuredI,
    };
  } catch (error) {
    await rm(input.partialPath, { force: true });
    throw error;
  }
}
