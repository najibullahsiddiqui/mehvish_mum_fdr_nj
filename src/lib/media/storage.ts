import { mkdir } from "node:fs/promises";
import path from "node:path";
import { ProviderConfigurationError } from "@/lib/providers/errors";
import { resolveStorageConfig } from "@/lib/storage/config";

const SEGMENT_PATTERN = /[^a-zA-Z0-9._-]+/g;
export type MediaEnv = Record<string, string | undefined>;

export function getMediaRoot(env: MediaEnv = process.env) {
  if (env.MEDIA_ROOT?.trim()) return path.resolve(env.MEDIA_ROOT.trim());
  return resolveStorageConfig(env).mediaRoot;
}

/**
 * Every root media may be read from: MEDIA_ROOT (where new media is written) first, then the
 * read-only MEDIA_READ_ROOTS (";"-separated), for example the external volume while it awaits repair.
 */
export function getMediaRoots(env: MediaEnv = process.env) {
  const extra = (env.MEDIA_READ_ROOTS ?? "").split(";").map((item) => item.trim()).filter(Boolean).map((item) => path.resolve(item));
  return [...new Set([getMediaRoot(env), ...extra])];
}

export function safeMediaSegment(value: string, fallback = "item") {
  const cleaned = value.trim().replace(SEGMENT_PATTERN, "-").replace(/^-+|-+$/g, "").slice(0, 96);
  return cleaned || fallback;
}

export function resolveMediaPath(parts: string[], env: MediaEnv = process.env) {
  const root = getMediaRoot(env);
  const target = path.resolve(root, ...parts.map((part) => safeMediaSegment(part)));
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) {
    throw new ProviderConfigurationError("Resolved media path escapes MEDIA_ROOT.");
  }
  return target;
}

export function episodeMediaDirectory(seriesSlug: string, episodeCode: string, category: string, env: MediaEnv = process.env) {
  return resolveMediaPath(["random-rooms", seriesSlug, "episodes", episodeCode, category], env);
}

export async function ensureEpisodeMediaDirectory(
  seriesSlug: string,
  episodeCode: string,
  category: string,
  env: MediaEnv = process.env,
) {
  const directory = episodeMediaDirectory(seriesSlug, episodeCode, category, env);
  await mkdir(directory, { recursive: true });
  return directory;
}


export function seriesMediaDirectory(seriesSlug: string, category: string, env: MediaEnv = process.env) {
  return resolveMediaPath(["random-rooms", seriesSlug, category], env);
}

export async function ensureSeriesMediaDirectory(
  seriesSlug: string,
  category: string,
  env: MediaEnv = process.env,
) {
  const directory = seriesMediaDirectory(seriesSlug, category, env);
  await mkdir(directory, { recursive: true });
  return directory;
}
