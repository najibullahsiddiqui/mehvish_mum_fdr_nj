import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { encodeTimeline, sha256File } from "@/lib/render/encode";
import { resolveFfmpegBinary } from "@/lib/render/ffmpeg-bin";
import { fixtureDimensions, type RenderFormat } from "@/lib/render/format";
import { buildRenderManifest, type RenderManifest } from "@/lib/render/manifest";
import { buildRenderTimeline } from "@/lib/render/plan";
import { probePlayableVideo } from "@/lib/render/probe";

const execFileAsync = promisify(execFile);

export type FixtureRenderResult = {
  format: RenderFormat;
  outputPath: string;
  manifestPath: string;
  thumbnailPath: string;
  manifest: RenderManifest;
  probe: Awaited<ReturnType<typeof probePlayableVideo>>;
};

async function ffmpegVersion(ffmpegPath: string) {
  const result = await execFileAsync(ffmpegPath, ["-version"], { timeout: 5000, windowsHide: true });
  return result.stdout.split(/\r?\n/)[0] || "ffmpeg";
}

async function makeColorClip(ffmpegPath: string, outputPath: string, width: number, height: number, color: string, durationSec: number) {
  await execFileAsync(
    ffmpegPath,
    [
      "-y",
      "-f",
      "lavfi",
      "-i",
      `color=c=${color}:s=${width}x${height}:d=${durationSec}:r=30`,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-an",
      outputPath,
    ],
    { timeout: 30_000, windowsHide: true },
  );
}

async function makeVoice(ffmpegPath: string, outputPath: string, frequency: number, durationSec: number) {
  await execFileAsync(
    ffmpegPath,
    ["-y", "-f", "lavfi", "-i", `sine=frequency=${frequency}:duration=${durationSec}`, "-c:a", "pcm_s16le", outputPath],
    { timeout: 15_000, windowsHide: true },
  );
}

async function makeThumbnail(ffmpegPath: string, videoPath: string, thumbnailPath: string) {
  await execFileAsync(
    ffmpegPath,
    ["-y", "-i", videoPath, "-frames:v", "1", thumbnailPath],
    { timeout: 15_000, windowsHide: true },
  );
}

export async function renderOriginalFixture(options: {
  workDir: string;
  format: RenderFormat;
  ffmpegPath?: string;
}): Promise<FixtureRenderResult> {
  const ffmpegPath = options.ffmpegPath || (await resolveFfmpegBinary("ffmpeg"));
  if (!ffmpegPath) throw new Error("Local FFmpeg is required for fixture renders.");

  const dimensions = fixtureDimensions(options.format);
  const directory = path.join(options.workDir, options.format);
  await mkdir(directory, { recursive: true });

  const clipA = path.join(directory, "clip-a.mp4");
  const clipB = path.join(directory, "clip-b.mp4");
  const voiceA = path.join(directory, "voice-a.wav");
  const voiceB = path.join(directory, "voice-b.wav");
  await makeColorClip(ffmpegPath, clipA, dimensions.width, dimensions.height, options.format === "long" ? "0x1d4e89" : "0x7c2d12", 1);
  await makeColorClip(ffmpegPath, clipB, dimensions.width, dimensions.height, options.format === "long" ? "0x0f766e" : "0x1e3a8a", 1);
  await makeVoice(ffmpegPath, voiceA, options.format === "long" ? 330 : 440, 0.8);
  await makeVoice(ffmpegPath, voiceB, options.format === "long" ? 392 : 523, 0.8);

  const scenes =
    options.format === "long"
      ? [
          {
            id: "scene-1",
            durationSec: 1,
            shots: [{ id: "shot-1", sceneId: "scene-1", durationSec: 1, localVideoPath: clipA }],
            dialogue: [
              {
                id: "line-1",
                sceneId: "scene-1",
                shotId: "shot-1",
                captionText: "Chapter one opens.",
                startOffsetMs: 0,
                durationEstimateMs: 800,
                localVoicePath: voiceA,
              },
            ],
          },
          {
            id: "scene-2",
            durationSec: 1,
            shots: [{ id: "shot-2", sceneId: "scene-2", durationSec: 1, localVideoPath: clipB }],
            dialogue: [
              {
                id: "line-2",
                sceneId: "scene-2",
                shotId: "shot-2",
                captionText: "Chapter two continues.",
                startOffsetMs: 0,
                durationEstimateMs: 800,
                localVoicePath: voiceB,
              },
            ],
          },
        ]
      : [
          {
            id: "scene-1",
            durationSec: 2,
            shots: [
              { id: "shot-1", sceneId: "scene-1", durationSec: 1, localVideoPath: clipA },
              { id: "shot-2", sceneId: "scene-1", durationSec: 1, localVideoPath: clipB },
            ],
            dialogue: [
              {
                id: "line-1",
                sceneId: "scene-1",
                shotId: "shot-1",
                captionText: "Short hook.",
                startOffsetMs: 0,
                durationEstimateMs: 800,
                localVoicePath: voiceA,
              },
            ],
          },
        ];

  const timeline = buildRenderTimeline(scenes);
  const concatPath = path.join(directory, "fixture.ffconcat");
  const subtitlesPath = path.join(directory, "fixture.srt");
  const partialPath = path.join(directory, ".fixture.partial.mp4");
  const outputPath = path.join(directory, "fixture.mp4");
  const thumbnailPath = path.join(directory, "fixture.jpg");
  const manifestPath = path.join(directory, "fixture.manifest.json");

  const encoded = await encodeTimeline({
    ffmpegPath,
    videoPaths: timeline.videoPaths,
    voices: timeline.voices,
    captions: timeline.captions,
    concatPath,
    subtitlesPath,
    partialPath,
    outputPath,
    width: dimensions.width,
    height: dimensions.height,
    fps: 30,
    preset: "ultrafast",
    videoCrf: 28,
  });

  await makeThumbnail(ffmpegPath, outputPath, thumbnailPath);
  const probe = await probePlayableVideo(outputPath, ffmpegPath);

  const chapters =
    options.format === "long"
      ? [
          { startMs: 0, title: "Opening" },
          { startMs: 1000, title: "Continuation" },
        ]
      : [{ startMs: 0, title: "Hook" }];

  const sources = await Promise.all(
    [
      { role: "video" as const, path: clipA },
      { role: "video" as const, path: clipB },
      { role: "voice" as const, path: voiceA },
      ...(options.format === "long" ? [{ role: "voice" as const, path: voiceB }] : []),
      { role: "thumbnail" as const, path: thumbnailPath },
    ].map(async (source) => ({
      ...source,
      checksum: await sha256File(source.path),
      rights: "original" as const,
    })),
  );

  const manifest = buildRenderManifest({
    kind: "render-manifest",
    format: dimensions.format,
    aspectRatio: dimensions.aspectRatio,
    width: dimensions.width,
    height: dimensions.height,
    durationMs: timeline.durationMs,
    engine: "standard",
    provider: "local-ffmpeg",
    output: { path: outputPath, checksum: encoded.checksum, mimeType: "video/mp4" },
    thumbnail: { path: thumbnailPath, checksum: await sha256File(thumbnailPath), mimeType: "image/jpeg" },
    chapters,
    provenance: {
      rights: "original",
      generatedAt: new Date().toISOString(),
      ffmpeg: await ffmpegVersion(ffmpegPath),
      sources,
    },
  });

  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  return { format: options.format, outputPath, manifestPath, thumbnailPath, manifest, probe };
}
