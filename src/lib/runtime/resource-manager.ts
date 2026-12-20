import { statfs } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { ProviderUnavailableError } from "@/lib/providers/errors";

export type ResourceSnapshot = {
  freeRamGb: number;
  totalRamGb: number;
  freeDiskGb: number;
  storageRoot: string | null;
  storageAvailable: boolean;
};

function envNumber(name: string, fallback: number) {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export async function readResourceSnapshot(): Promise<ResourceSnapshot> {
  const storageRoot = process.env.CREATORPILOT_STORAGE_ROOT?.trim() || process.env.MEDIA_ROOT?.trim() || null;
  let freeDiskGb = 0;
  let storageAvailable = false;
  // Free space matters where new files are written: the write root when one is set.
  const diskTarget = process.env.CREATORPILOT_WRITE_ROOT?.trim() || storageRoot || process.cwd();
  try {
    const disk = await statfs(diskTarget);
    freeDiskGb = Math.round(((Number(disk.bavail) * Number(disk.bsize)) / 1024 ** 3) * 10) / 10;
    storageAvailable = true;
  } catch {
    storageAvailable = false;
  }
  return {
    freeRamGb: Math.round((os.freemem() / 1024 ** 3) * 10) / 10,
    totalRamGb: Math.round((os.totalmem() / 1024 ** 3) * 10) / 10,
    freeDiskGb,
    storageRoot,
    storageAvailable,
  };
}

async function unloadOllamaModels() {
  const baseUrl = (process.env.OLLAMA_BASE_URL?.trim() || "http://127.0.0.1:11434").replace(/\/$/, "");
  try {
    const tags = await fetch(`${baseUrl}/api/ps`, { signal: AbortSignal.timeout(3000) });
    if (!tags.ok) return;
    const payload = (await tags.json()) as { models?: Array<{ name?: string }> };
    for (const model of payload.models ?? []) {
      if (!model.name) continue;
      await fetch(`${baseUrl}/api/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: model.name, keep_alive: 0 }),
        signal: AbortSignal.timeout(10_000),
      });
    }
  } catch {
    // Best-effort unload. The RAM check below still fails closed.
  }
}

export async function assertResourcesForHeavyJob(kind: "llm" | "tts" | "align" | "image" | "video" | "render") {
  let snapshot = await readResourceSnapshot();
  const minRam = envNumber("RESOURCE_MIN_FREE_RAM_GB", 2);
  const minDisk = envNumber("RESOURCE_MIN_FREE_DISK_GB", 8);
  if (process.env.CREATORPILOT_STORAGE_ROOT?.trim() && !snapshot.storageAvailable) {
    throw new ProviderUnavailableError("External CreatorPilot storage is not available.", snapshot);
  }
  if (snapshot.freeRamGb < minRam && kind !== "llm") {
    await unloadOllamaModels();
    snapshot = await readResourceSnapshot();
  }
  if (snapshot.freeRamGb < minRam) {
    throw new ProviderUnavailableError(
      `Insufficient free RAM for ${kind}: ${snapshot.freeRamGb} GB available, ${minRam} GB required.`,
      snapshot,
    );
  }
  if (snapshot.freeDiskGb < minDisk) {
    throw new ProviderUnavailableError(
      `Insufficient free disk for ${kind}: ${snapshot.freeDiskGb} GB available, ${minDisk} GB required.`,
      snapshot,
    );
  }
  return snapshot;
}

export async function recordBenchmark(name: string, payload: Record<string, unknown>) {
  const root = process.env.CREATORPILOT_WRITE_ROOT?.trim() || process.env.CREATORPILOT_STORAGE_ROOT?.trim() || process.env.OUTPUT_ROOT?.trim() || path.resolve("outputs");
  const directory = path.join(root, "logs");
  await mkdir(directory, { recursive: true });
  const file = path.join(directory, "benchmarks.jsonl");
  await writeFile(file, `${JSON.stringify({ name, at: new Date().toISOString(), ...payload })}\n`, { flag: "a" });
}
