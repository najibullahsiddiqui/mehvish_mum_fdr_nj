import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { ProviderUnavailableError } from "@/lib/providers/errors";

const execFileAsync = promisify(execFile);

export type WindowsSpeechVoice = {
  id: string;
  name: string;
  language: string;
  gender: string;
  engine: string;
};

function scriptPath() {
  return path.join(process.cwd(), "scripts", "windows-speech.ps1");
}

export async function listWindowsSpeechVoices(): Promise<WindowsSpeechVoice[]> {
  if (process.platform !== "win32") return [];
  try {
    const result = await execFileAsync(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", scriptPath(), "-Action", "list"],
      { timeout: 20_000, windowsHide: true, maxBuffer: 1024 * 1024 },
    );
    const parsed = JSON.parse(result.stdout.trim() || "[]") as WindowsSpeechVoice | WindowsSpeechVoice[];
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [];
  }
}

export async function synthesizeWindowsSpeech(input: {
  text: string;
  voice?: string | null;
  rate?: number;
  outputPath: string;
}) {
  if (process.platform !== "win32") {
    throw new ProviderUnavailableError("Windows speech is only available on Windows.");
  }
  const directory = await mkdtemp(path.join(tmpdir(), "cp-speech-"));
  const textPath = path.join(directory, "line.txt");
  try {
    await mkdir(path.dirname(input.outputPath), { recursive: true });
    await writeFile(textPath, input.text, "utf8");
    await execFileAsync(
      "powershell.exe",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        scriptPath(),
        "-Action",
        "speak",
        "-TextPath",
        textPath,
        "-OutputPath",
        input.outputPath,
        "-Voice",
        input.voice || "",
        "-Rate",
        String(input.rate ?? 0),
      ],
      { timeout: 120_000, windowsHide: true, maxBuffer: 1024 * 1024 },
    );
    const bytes = await readFile(input.outputPath);
    if (bytes.length < 44) throw new ProviderUnavailableError("Windows speech returned an empty audio file.");
    return { bytes, mimeType: "audio/wav" as const, model: "windows-speech", voice: input.voice || "default" };
  } catch (error) {
    throw new ProviderUnavailableError(error instanceof Error ? error.message : "Windows speech failed.");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
