import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { ProviderResponseError } from "@/lib/providers/errors";
import { episodeMediaDirectory, safeMediaSegment } from "@/lib/media/storage";
import { writeMediaFileAtomically } from "@/lib/media/atomic-write";

const DEFAULT_MAX_BYTES = 250 * 1024 * 1024;

function extensionFor(contentType: string | null, url: string) {
  const type = contentType?.split(";")[0].trim().toLowerCase();
  if (type === "video/mp4") return ".mp4";
  if (type === "image/png") return ".png";
  if (type === "image/jpeg") return ".jpg";
  if (type === "image/webp") return ".webp";
  if (type === "audio/wav" || type === "audio/x-wav") return ".wav";
  if (type === "audio/mpeg") return ".mp3";
  try {
    const ext = path.extname(new URL(url).pathname).toLowerCase();
    if (/^\.[a-z0-9]{2,5}$/.test(ext)) return ext;
  } catch {
    // fall through
  }
  return ".bin";
}

export async function downloadRemoteMedia(options: {
  url: string;
  seriesSlug: string;
  episodeCode: string;
  category: string;
  fileStem: string;
  maxBytes?: number;
  fetchImpl?: typeof fetch;
}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const url = new URL(options.url);
  const hosts = (process.env.RUNPOD_OUTPUT_HOSTS || "").split(",").map(host => host.trim().toLowerCase());
  if (url.protocol !== "https:" || url.port || url.username || url.password || !hosts.includes(url.hostname)) {
    throw new ProviderResponseError("Provider output host is not approved.");
  }
  const response = await fetchImpl(url, { redirect: "error", signal: AbortSignal.timeout(120_000) });
  if (!response.ok) {
    throw new ProviderResponseError(`Could not download provider output (${response.status}).`);
  }

  const declaredLength = Number(response.headers.get("content-length") || 0);
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  if (declaredLength > maxBytes) {
    throw new ProviderResponseError("Provider output is larger than the configured media download limit.");
  }

  const reader = response.body?.getReader();
  if (!reader) throw new ProviderResponseError("Provider output download was empty.");
  let total = 0;
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      await reader.cancel();
      throw new ProviderResponseError("Provider output is larger than the configured media download limit.");
    }
    chunks.push(value);
  }
  const bytes = Buffer.concat(chunks);
  if (!bytes.length) throw new ProviderResponseError("Provider output download was empty.");

  const directory = episodeMediaDirectory(options.seriesSlug, options.episodeCode, options.category);
  await mkdir(directory, { recursive: true });
  const extension = extensionFor(response.headers.get("content-type"), options.url);
  const filename = `${safeMediaSegment(options.fileStem)}${extension}`;
  const localPath = path.join(directory, filename);
  await writeMediaFileAtomically(localPath, bytes);

  return {
    localPath,
    mimeType: response.headers.get("content-type")?.split(";")[0] || null,
    checksum: createHash("sha256").update(bytes).digest("hex"),
    bytes: bytes.length,
  };
}
