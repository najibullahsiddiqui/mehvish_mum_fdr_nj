import { safeMediaSegment } from "./storage";

// Only passive media formats may be presented inline on the application origin.
const INLINE_TYPES = new Map([
  ["image/png", "png"], ["image/jpeg", "jpg"], ["image/webp", "webp"],
  ["image/gif", "gif"], ["image/avif", "avif"],
  ["video/mp4", "mp4"], ["video/webm", "webm"], ["video/quicktime", "mov"],
  ["audio/wav", "wav"], ["audio/x-wav", "wav"], ["audio/mpeg", "mp3"],
  ["audio/mp4", "m4a"], ["audio/ogg", "ogg"], ["audio/webm", "webm"],
]);

export function mediaResponseHeaders(asset: { id: string; assetType: string; mimeType: string | null }, bytes: number) {
  const mime = asset.mimeType?.split(";")[0].trim().toLowerCase() || "";
  const extension = INLINE_TYPES.get(mime);
  const name = safeMediaSegment(asset.assetType.toLowerCase()) + "-" + safeMediaSegment(asset.id);
  return {
    "content-type": extension ? mime : "application/octet-stream",
    "content-length": String(bytes),
    "cache-control": "private, max-age=60",
    "content-disposition": `${extension ? "inline" : "attachment"}; filename="${name}.${extension || "bin"}"`,
    "x-content-type-options": "nosniff",
  };
}
