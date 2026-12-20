import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/**
 * Slow push-in over a still picture. Upscaling first keeps zoompan smooth.
 * This is camera motion over one image. It is not image-to-video generation.
 */
export function kenBurnsFilter(width: number, height: number, durationSec: number, fps = 30, maxZoom = 1.12) {
  const frames = Math.max(1, Math.round(durationSec * fps));
  const zoomStep = ((maxZoom - 1) / frames).toFixed(6);
  return [
    `scale=${width * 2}:${height * 2}:force_original_aspect_ratio=increase`,
    `crop=${width * 2}:${height * 2}`,
    `zoompan=z='min(zoom+${zoomStep},${maxZoom})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${width}x${height}:fps=${fps}`,
  ].join(",");
}

export async function renderKenBurnsClip(input: {
  ffmpegPath: string;
  imagePath: string;
  outputPath: string;
  width: number;
  height: number;
  durationSec: number;
  extraFilter?: string;
  preset?: string;
}) {
  const frames = Math.max(1, Math.round(input.durationSec * 30));
  const filter = [kenBurnsFilter(input.width, input.height, input.durationSec), input.extraFilter].filter(Boolean).join(",");
  await execFileAsync(
    input.ffmpegPath,
    [
      "-y",
      "-i", input.imagePath,
      "-vf", filter,
      "-frames:v", String(frames),
      "-c:v", "libx264",
      "-preset", input.preset ?? "veryfast",
      "-pix_fmt", "yuv420p",
      "-an",
      input.outputPath,
    ],
    { timeout: 180_000, windowsHide: true },
  );
}
