import { execFile } from "node:child_process";
import { open, readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { prisma } from "@/lib/prisma";
import { resolveFfmpegBinary } from "@/lib/render/ffmpeg-bin";
import { getMediaRoot, getMediaRoots } from "@/lib/media/storage";

const execFileAsync = promisify(execFile);

/**
 * One place to find everything the studio has made: project renders, Random Rooms finals and
 * review drafts, showcase packs, and character looks. Status is explicit so a draft is never
 * mistaken for an approved render or an exported publishing pack.
 */
export type LibraryStatus = "review-draft" | "draft" | "approved" | "exported";

export type LibraryArtifact = { label: string; path: string };

export type PlaybackCheck = {
  videoCodec: string | null;
  audioCodec: string | null;
  pixelFormat: string | null;
  faststart: boolean;
  /** H.264 yuv420p video, AAC or no audio, and the index at the front: plays in every current browser. */
  browserSafe: boolean;
  problems: string[];
};

export type LibraryVideo = {
  key: string;
  kind: "project-render" | "episode-final" | "review-draft" | "showcase";
  title: string;
  subtitle: string;
  status: LibraryStatus;
  statusNote: string;
  path: string;
  thumbnailPath: string | null;
  durationSec: number | null;
  width: number | null;
  height: number | null;
  createdAt: string;
  location: "staging" | "external" | "other";
  exists: boolean;
  playback: PlaybackCheck | null;
  artifacts: LibraryArtifact[];
  projectId?: string;
  channelId?: string;
  format?: string;
  exportZipPath?: string | null;
  exportHandoffId?: string | null;
};

export type CharacterLook = {
  assetId: string;
  path: string;
  isPrimary: boolean;
  status: string;
  candidate: boolean;
  createdAt: string;
  note: string | null;
  /** CLIP evidence for the owner: similarity to the character brief minus similarity to the usual drift. */
  lookMatch: { brief: string; margin: number } | null;
};

export type LibraryCharacter = { id: string; name: string; code: string; looks: CharacterLook[] };

export type MediaLibrary = {
  roots: Array<{ path: string; role: "write" | "read-only"; available: boolean }>;
  videos: LibraryVideo[];
  characters: LibraryCharacter[];
};

const ARTIFACT_FILES: Array<[string, string]> = [
  ["Script", "script.md"],
  ["Storyboard", "storyboard.json"],
  ["Edit decision list", "edl.json"],
  ["Creative report", "creative-report.json"],
  ["Technical QC", "quality-report.json"],
  ["Caption timing", "caption-timing.json"],
  ["Captions (SRT)", "captions.srt"],
  ["Render manifest", "manifest.json"],
  ["Publishing pack", "publishing-pack.json"],
  ["Review report", "review.json"],
];

export function locationOf(filePath: string, env: NodeJS.ProcessEnv = process.env): LibraryVideo["location"] {
  const resolved = path.resolve(filePath).toLowerCase();
  const write = getMediaRoot(env).toLowerCase();
  if (resolved.startsWith(write + path.sep) || resolved === write) return "staging";
  if (getMediaRoots(env).slice(1).some((root) => resolved.startsWith(root.toLowerCase() + path.sep))) return "external";
  return "other";
}

async function exists(filePath: string | null | undefined) {
  if (!filePath) return false;
  return stat(filePath).then((info) => info.isFile()).catch(() => false);
}

async function artifactsIn(directory: string, extra: LibraryArtifact[] = []) {
  const found: LibraryArtifact[] = [];
  for (const [label, name] of ARTIFACT_FILES) {
    const candidate = path.join(directory, name);
    if (await exists(candidate)) found.push({ label, path: candidate });
  }
  for (const item of extra) if (await exists(item.path) && !found.some((f) => f.path === item.path)) found.push(item);
  return found;
}

/** True when the MP4 index (moov) comes before the media data, so playback can start before download ends. */
export async function hasFaststart(filePath: string) {
  const handle = await open(filePath, "r");
  try {
    const size = (await handle.stat()).size;
    let offset = 0;
    const header = Buffer.alloc(16);
    for (let guard = 0; guard < 64 && offset + 8 <= size; guard += 1) {
      await handle.read(header, 0, 16, offset);
      let boxSize = header.readUInt32BE(0);
      const type = header.toString("latin1", 4, 8);
      if (type === "moov") return true;
      if (type === "mdat") return false;
      if (boxSize === 1) boxSize = Number(header.readBigUInt64BE(8));
      if (boxSize < 8) return false;
      offset += boxSize;
    }
    return false;
  } finally {
    await handle.close();
  }
}

export function judgePlayback(input: { videoCodec: string | null; audioCodec: string | null; pixelFormat: string | null; faststart: boolean }): PlaybackCheck {
  const problems: string[] = [];
  if (input.videoCodec !== "h264") problems.push(`video codec ${input.videoCodec ?? "missing"} (needs H.264)`);
  if (input.pixelFormat && input.pixelFormat !== "yuv420p") problems.push(`pixel format ${input.pixelFormat} (needs yuv420p)`);
  if (input.audioCodec && input.audioCodec !== "aac") problems.push(`audio codec ${input.audioCodec} (needs AAC)`);
  if (!input.faststart) problems.push("index at the end of the file (no faststart)");
  return { ...input, browserSafe: problems.length === 0, problems };
}

const playbackCache = new Map<string, PlaybackCheck>();

export async function checkPlayback(filePath: string): Promise<PlaybackCheck | null> {
  const info = await stat(filePath).catch(() => null);
  if (!info?.isFile()) return null;
  const cacheKey = `${filePath}:${info.mtimeMs}:${info.size}`;
  const cached = playbackCache.get(cacheKey);
  if (cached) return cached;
  const ffprobe = process.env.FFPROBE_PATH?.trim() || (await resolveFfmpegBinary("ffprobe"));
  if (!ffprobe) return null;
  try {
    const { stdout } = await execFileAsync(ffprobe, ["-v", "error", "-show_entries", "stream=codec_type,codec_name,pix_fmt", "-of", "json", filePath], { timeout: 15_000, windowsHide: true });
    const streams = (JSON.parse(stdout) as { streams?: Array<{ codec_type?: string; codec_name?: string; pix_fmt?: string }> }).streams ?? [];
    const video = streams.find((s) => s.codec_type === "video");
    const audio = streams.find((s) => s.codec_type === "audio");
    const result = judgePlayback({
      videoCodec: video?.codec_name ?? null,
      audioCodec: audio?.codec_name ?? null,
      pixelFormat: video?.pix_fmt ?? null,
      faststart: await hasFaststart(filePath),
    });
    playbackCache.set(cacheKey, result);
    return result;
  } catch {
    return null;
  }
}

async function readJson<T>(filePath: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(filePath, "utf8")) as T;
  } catch {
    return null;
  }
}

async function projectRenders(): Promise<LibraryVideo[]> {
  const renders = await prisma.projectRender.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { project: { select: { id: true, topic: true, channelId: true, approvals: true, exportHandoffs: true } } },
  });
  const videos: LibraryVideo[] = [];
  for (const render of renders) {
    const approval = render.project.approvals.find((item) => item.revisionId === render.revisionId && item.checksum === render.checksum);
    // An export packs the latest render of a revision, so it only belongs to renders made before it.
    const later = renders.find((other) => other.projectId === render.projectId && other.revisionId === render.revisionId && other.format === render.format && other.createdAt > render.createdAt);
    const exported = render.project.exportHandoffs.find((item) => item.revisionId === render.revisionId && item.zipPath && item.createdAt >= render.createdAt && (!later || item.createdAt < later.createdAt));
    const directory = path.dirname(render.outputPath);
    const showcase = await readJson<{ kind?: string; style?: string; title?: string }>(path.join(directory, "publishing-pack.json"));
    const status: LibraryStatus = exported ? "exported" : approval ? "approved" : "draft";
    videos.push({
      key: `render:${render.id}`,
      kind: showcase ? "showcase" : "project-render",
      title: render.project.topic.replace(/^\[QC verify\]\s*/, ""),
      subtitle: `${render.format === "long" ? "Long video" : "Short"} · ${render.voiceSource}${render.project.topic.startsWith("[QC verify]") ? " · QC copy" : ""}${showcase?.style ? ` · ${showcase.style}` : ""}`,
      status,
      statusNote: exported
        ? "Manual publishing pack exported. Not published."
        : approval
          ? "Approved by the owner's export check. Not exported yet."
          : "Draft: not approved, not exported.",
      path: render.outputPath,
      thumbnailPath: render.thumbnailPath,
      durationSec: render.durationMs / 1000,
      width: render.width,
      height: render.height,
      createdAt: render.createdAt.toISOString(),
      location: locationOf(render.outputPath),
      exists: await exists(render.outputPath),
      playback: null,
      artifacts: await artifactsIn(directory, [
        ...(render.manifestPath ? [{ label: "Render manifest", path: render.manifestPath }] : []),
        ...(exported?.zipPath ? [{ label: "Export ZIP", path: exported.zipPath }] : []),
      ]),
      projectId: render.project.id,
      channelId: render.project.channelId,
      format: render.format,
      exportZipPath: exported?.zipPath ?? null,
      exportHandoffId: exported?.id ?? null,
    });
  }
  return videos;
}

async function episodeFinals(): Promise<LibraryVideo[]> {
  const assets = await prisma.mediaAsset.findMany({
    where: { assetType: "FINAL_VIDEO", status: { in: ["READY", "APPROVED"] }, localPath: { not: null } },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { episode: { select: { code: true, title: true } } },
  });
  const videos: LibraryVideo[] = [];
  for (const asset of assets) {
    const metadata = (asset.metadata ?? {}) as Record<string, unknown>;
    const approved = asset.status === "APPROVED";
    videos.push({
      key: `asset:${asset.id}`,
      kind: "episode-final",
      title: `${asset.episode?.code ?? "Episode"} · ${asset.episode?.title ?? ""}`.trim(),
      subtitle: `Random Rooms final render${metadata.reviewDraft ? " · built from unapproved clips" : ""}`,
      status: approved ? "approved" : "draft",
      statusNote: approved ? "Approved final render." : "Final render awaiting owner approval.",
      path: asset.localPath!,
      thumbnailPath: typeof metadata.thumbnailPath === "string" ? metadata.thumbnailPath : null,
      durationSec: asset.durationSec,
      width: asset.width,
      height: asset.height,
      createdAt: asset.createdAt.toISOString(),
      location: locationOf(asset.localPath!),
      exists: await exists(asset.localPath),
      playback: null,
      artifacts: await artifactsIn(path.dirname(asset.localPath!), [
        ...(typeof metadata.manifestPath === "string" ? [{ label: "Render manifest", path: metadata.manifestPath }] : []),
        ...(typeof metadata.edlPath === "string" ? [{ label: "Edit decision list", path: metadata.edlPath }] : []),
      ]),
    });
  }
  return videos;
}

/** A review draft's poster: its thumbnail if one was written, else the first still its EDL cuts to. */
async function reviewPoster(directory: string): Promise<string | null> {
  const thumbnail = path.join(directory, "thumbnail.jpg");
  if (await exists(thumbnail)) return thumbnail;
  const edl = await readJson<{ video?: Array<{ assetPath?: string; kind?: string }> }>(path.join(directory, "edl.json"));
  const still = edl?.video?.find((clip) => clip.kind === "image" && typeof clip.assetPath === "string")?.assetPath;
  return still && (await exists(still)) ? still : null;
}

/** Review drafts live in episode review folders and have no database row on purpose. */
async function reviewDrafts(): Promise<LibraryVideo[]> {
  const videos: LibraryVideo[] = [];
  for (const root of getMediaRoots()) {
    const seriesRoot = path.join(root, "random-rooms");
    const seriesDirs = await readdir(seriesRoot).catch(() => [] as string[]);
    for (const series of seriesDirs) {
      const episodesRoot = path.join(seriesRoot, series, "episodes");
      for (const episode of await readdir(episodesRoot).catch(() => [] as string[])) {
        const reviewRoot = path.join(episodesRoot, episode, "review");
        for (const stamp of await readdir(reviewRoot).catch(() => [] as string[])) {
          const directory = path.join(reviewRoot, stamp);
          const report = await readJson<{ episode?: { code?: string; title?: string }; output?: string; durationSec?: number; watermark?: string; qc?: { passed?: boolean } }>(path.join(directory, "review.json"));
          const output = report?.output ?? path.join(directory, "review.mp4");
          if (!report || !(await exists(output))) continue;
          const info = await stat(output);
          videos.push({
            key: `review:${directory}`,
            kind: "review-draft",
            title: `${report.episode?.code ?? episode} · ${report.episode?.title ?? ""}`.trim(),
            subtitle: `Random Rooms review draft · ${report.watermark ?? "watermarked"}`,
            status: "review-draft",
            statusNote: "Review draft from unapproved keyframes. Cannot be exported or released.",
            path: output,
            thumbnailPath: await reviewPoster(directory),
            durationSec: report.durationSec ?? null,
            width: null,
            height: null,
            createdAt: info.mtime.toISOString(),
            location: locationOf(output),
            exists: true,
            playback: null,
            artifacts: await artifactsIn(directory),
          });
        }
      }
    }
  }
  return videos;
}

async function characterLooks(): Promise<LibraryCharacter[]> {
  const characters = await prisma.character.findMany({
    orderBy: { name: "asc" },
    include: { mediaAssets: { where: { assetType: "CHARACTER_REFERENCE", localPath: { not: null } }, orderBy: { createdAt: "desc" } } },
  });
  return characters.map((character) => ({
    id: character.id,
    name: character.name,
    code: character.code,
    looks: character.mediaAssets.map((asset) => {
      const metadata = (asset.metadata ?? {}) as Record<string, unknown>;
      return {
        assetId: asset.id,
        path: asset.localPath!,
        isPrimary: asset.isPrimary,
        status: asset.status,
        candidate: metadata.candidate === true,
        createdAt: asset.createdAt.toISOString(),
        note: typeof metadata.style === "string" ? metadata.style : null,
        lookMatch: (() => {
          const match = metadata.lookMatch as { brief?: unknown; margin?: unknown } | null | undefined;
          return match && typeof match.brief === "string" && typeof match.margin === "number" ? { brief: match.brief, margin: match.margin } : null;
        })(),
      };
    }),
  }));
}

export async function listMediaLibrary(options: { probe?: boolean } = {}): Promise<MediaLibrary> {
  const roots = getMediaRoots();
  const [renders, finals, drafts, characters] = await Promise.all([projectRenders(), episodeFinals(), reviewDrafts(), characterLooks()]);
  const videos = [...renders, ...finals, ...drafts].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (options.probe !== false) {
    for (const video of videos) if (video.exists) video.playback = await checkPlayback(video.path);
  }
  return {
    roots: await Promise.all(roots.map(async (root, index) => ({
      path: root,
      role: index === 0 ? ("write" as const) : ("read-only" as const),
      available: await stat(root).then((info) => info.isDirectory()).catch(() => false),
    }))),
    videos,
    characters,
  };
}
