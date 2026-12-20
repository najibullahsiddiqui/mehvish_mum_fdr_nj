import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { HttpError } from "@/lib/api";
import { resolveExistingMediaFile } from "@/lib/media/local-file";

/** Files the library may serve. Anything else is refused, even inside a media root. */
export const LIBRARY_TYPES: Record<string, { mime: string; inline: boolean }> = {
  ".mp4": { mime: "video/mp4", inline: true },
  ".png": { mime: "image/png", inline: true },
  ".jpg": { mime: "image/jpeg", inline: true },
  ".jpeg": { mime: "image/jpeg", inline: true },
  ".wav": { mime: "audio/wav", inline: true },
  ".json": { mime: "application/json; charset=utf-8", inline: true },
  ".md": { mime: "text/plain; charset=utf-8", inline: true },
  ".srt": { mime: "text/plain; charset=utf-8", inline: true },
  ".ass": { mime: "text/plain; charset=utf-8", inline: true },
  ".zip": { mime: "application/zip", inline: false },
};

/** Parses a single "bytes=" range. Returns null for no or unsupported range, throws 416 when unsatisfiable. */
export function parseRange(header: string | null, size: number) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const [, startText, endText] = match;
  let start: number;
  let end: number;
  if (startText === "" && endText === "") return null;
  if (startText === "") {
    start = Math.max(0, size - Number(endText));
    end = size - 1;
  } else {
    start = Number(startText);
    end = endText === "" ? size - 1 : Math.min(Number(endText), size - 1);
  }
  if (!(start <= end) || start >= size) throw new HttpError("Requested range not satisfiable.", 416);
  return { start, end };
}

export async function serveLibraryFile(request: Request) {
  const url = new URL(request.url);
  const requested = url.searchParams.get("path") ?? "";
  if (!requested) throw new HttpError("A file path is required.", 400);
  const filePath = await resolveExistingMediaFile(requested);
  const type = LIBRARY_TYPES[path.extname(filePath).toLowerCase()];
  if (!type) throw new HttpError("This file type is not served by the library.", 415);
  const size = (await stat(filePath)).size;
  const download = url.searchParams.get("download") === "1" || !type.inline;
  const name = path.basename(filePath).replace(/["\\\r\n]/g, "_");
  const headers: Record<string, string> = {
    "content-type": type.mime,
    "accept-ranges": "bytes",
    "cache-control": "private, max-age=30",
    "x-content-type-options": "nosniff",
    "content-disposition": `${download ? "attachment" : "inline"}; filename="${name}"`,
  };
  const range = parseRange(request.headers.get("range"), size);
  if (range) {
    headers["content-range"] = `bytes ${range.start}-${range.end}/${size}`;
    headers["content-length"] = String(range.end - range.start + 1);
    const stream = Readable.toWeb(createReadStream(filePath, { start: range.start, end: range.end })) as ReadableStream;
    return new Response(stream, { status: 206, headers });
  }
  headers["content-length"] = String(size);
  return new Response(Readable.toWeb(createReadStream(filePath)) as ReadableStream, { status: 200, headers });
}
