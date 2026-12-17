import { execFile } from "node:child_process";
import { access } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

async function exists(filePath: string) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function works(binary: string) {
  try {
    await execFileAsync(binary, ["-version"], { timeout: 5000, windowsHide: true });
    return true;
  } catch {
    return false;
  }
}

function wingetCandidates(name: "ffmpeg" | "ffprobe") {
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) return [];
  return [
    path.join(localAppData, "Microsoft", "WinGet", "Links", `${name}.exe`),
    path.join(localAppData, "Microsoft", "WinGet", "Links", name),
  ];
}

async function wingetPackageCandidates(name: "ffmpeg" | "ffprobe") {
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) return [];
  const root = path.join(localAppData, "Microsoft", "WinGet", "Packages");
  try {
    const { readdir } = await import("node:fs/promises");
    const packages = await readdir(root, { withFileTypes: true });
    const found: string[] = [];
    for (const entry of packages) {
      if (!entry.isDirectory() || !/ffmpeg/i.test(entry.name)) continue;
      const packageRoot = path.join(root, entry.name);
      const builds = await readdir(packageRoot, { withFileTypes: true });
      for (const build of builds) {
        if (!build.isDirectory()) continue;
        found.push(path.join(packageRoot, build.name, "bin", `${name}.exe`));
      }
      found.push(path.join(packageRoot, "bin", `${name}.exe`));
    }
    return found;
  } catch {
    return [];
  }
}

export async function resolveFfmpegBinary(kind: "ffmpeg" | "ffprobe" = "ffmpeg") {
  const configured = kind === "ffmpeg" ? process.env.FFMPEG_PATH?.trim() : process.env.FFPROBE_PATH?.trim();
  const candidates = [configured, kind, ...wingetCandidates(kind), ...(await wingetPackageCandidates(kind))].filter((value): value is string => !!value);

  for (const candidate of candidates) {
    if (candidate.includes(path.sep) || candidate.endsWith(".exe")) {
      if (!(await exists(candidate))) continue;
    }
    if (await works(candidate)) return candidate;
  }

  return null;
}

export function siblingFfprobe(ffmpegPath: string) {
  if (ffmpegPath === "ffmpeg") return "ffprobe";
  const parsed = path.parse(ffmpegPath);
  const probeName = parsed.name.toLowerCase().includes("ffmpeg")
    ? parsed.base.replace(/ffmpeg/i, "ffprobe")
    : `ffprobe${parsed.ext}`;
  return path.join(parsed.dir, probeName);
}
