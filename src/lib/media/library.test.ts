import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { hasFaststart, judgePlayback, locationOf } from "./library";
import { LIBRARY_TYPES, parseRange } from "./serve";

function box(type: string, payload = 0) {
  const buffer = Buffer.alloc(8 + payload);
  buffer.writeUInt32BE(8 + payload, 0);
  buffer.write(type, 4, "latin1");
  return buffer;
}

describe("library playback checks", () => {
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "cp2-lib-")); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it("detects the MP4 index before or after the media data", async () => {
    const front = join(dir, "front.mp4");
    const back = join(dir, "back.mp4");
    await writeFile(front, Buffer.concat([box("ftyp", 8), box("moov", 16), box("mdat", 32)]));
    await writeFile(back, Buffer.concat([box("ftyp", 8), box("mdat", 32), box("moov", 16)]));
    expect(await hasFaststart(front)).toBe(true);
    expect(await hasFaststart(back)).toBe(false);
  });

  it("calls H.264 yuv420p with AAC and faststart browser-safe, and names every problem otherwise", () => {
    expect(judgePlayback({ videoCodec: "h264", audioCodec: "aac", pixelFormat: "yuv420p", faststart: true }).browserSafe).toBe(true);
    const bad = judgePlayback({ videoCodec: "hevc", audioCodec: "pcm_s16le", pixelFormat: "yuv444p", faststart: false });
    expect(bad.browserSafe).toBe(false);
    expect(bad.problems).toHaveLength(4);
  });

  it("labels staging and read-only external locations", () => {
    const env = { MEDIA_ROOT: join(dir, "staging"), MEDIA_READ_ROOTS: join(dir, "external") } as unknown as NodeJS.ProcessEnv;
    expect(locationOf(join(dir, "staging", "a.mp4"), env)).toBe("staging");
    expect(locationOf(join(dir, "external", "b.mp4"), env)).toBe("external");
    expect(locationOf(join(dir, "elsewhere.mp4"), env)).toBe("other");
  });
});

describe("library file serving", () => {
  it("parses byte ranges for seeking", () => {
    expect(parseRange(null, 100)).toBeNull();
    expect(parseRange("bytes=0-", 100)).toEqual({ start: 0, end: 99 });
    expect(parseRange("bytes=10-19", 100)).toEqual({ start: 10, end: 19 });
    expect(parseRange("bytes=-10", 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange("bytes=50-500", 100)).toEqual({ start: 50, end: 99 });
    expect(() => parseRange("bytes=200-", 100)).toThrow(/not satisfiable/);
  });

  it("serves only known media and document types, and ZIPs as downloads", () => {
    expect(LIBRARY_TYPES[".mp4"]).toMatchObject({ mime: "video/mp4", inline: true });
    expect(LIBRARY_TYPES[".zip"]?.inline).toBe(false);
    expect(LIBRARY_TYPES[".exe"]).toBeUndefined();
    expect(LIBRARY_TYPES[".html"]).toBeUndefined();
  });
});
