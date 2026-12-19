import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { siblingFfprobe } from "@/lib/render/ffmpeg-bin";

const execFileAsync = promisify(execFile);

export type PlayableProbe = {
  codec: string;
  width: number;
  height: number;
  durationSec: number;
  playable: boolean;
};

export async function probeAudioDuration(filePath: string, ffmpegPath: string) {
  const ffprobePath = process.env.FFPROBE_PATH?.trim() || siblingFfprobe(ffmpegPath);
  const result = await execFileAsync(
    ffprobePath,
    ["-v", "error", "-show_entries", "format=duration", "-of", "json", filePath],
    { timeout: 15_000, windowsHide: true, maxBuffer: 1024 * 1024 },
  );
  const parsed = JSON.parse(result.stdout) as { format?: { duration?: string } };
  return Number(parsed.format?.duration || 0);
}

export async function probePlayableVideo(filePath: string, ffmpegPath: string): Promise<PlayableProbe> {
  const ffprobePath = process.env.FFPROBE_PATH?.trim() || siblingFfprobe(ffmpegPath);
  const result = await execFileAsync(
    ffprobePath,
    ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name,width,height:format=duration", "-of", "json", filePath],
    { timeout: 15_000, windowsHide: true, maxBuffer: 1024 * 1024 },
  );
  const parsed = JSON.parse(result.stdout) as {
    streams?: Array<{ codec_name?: string; width?: number; height?: number }>;
    format?: { duration?: string };
  };
  const stream = parsed.streams?.[0];
  const durationSec = Number(parsed.format?.duration || 0);
  const width = Number(stream?.width || 0);
  const height = Number(stream?.height || 0);
  const codec = stream?.codec_name || "";
  return {
    codec,
    width,
    height,
    durationSec,
    playable: codec.length > 0 && width > 0 && height > 0 && durationSec > 0,
  };
}
