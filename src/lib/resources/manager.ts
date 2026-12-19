import os from "node:os";
import { ProviderConfigurationError } from "@/lib/providers/errors";
import { assertStorageWritable } from "@/lib/storage/guard";

export type ResourceKind = "llm" | "voice" | "alignment" | "image" | "video" | "ffmpeg";

type Resident = {
  kind: ResourceKind;
  modelId: string;
  loadedAt: number;
};

const residents = new Map<ResourceKind, Resident>();
let activeJobs = 0;

function maxConcurrency(env: Record<string, string | undefined> = process.env) {
  const value = Number(env.AI_MAX_CONCURRENCY || "1");
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 1;
}

export function listResidentModels() {
  return [...residents.values()];
}

export async function acquireResource(input: {
  kind: ResourceKind;
  modelId: string;
  estimatedRamGb?: number;
  env?: Record<string, string | undefined>;
}) {
  const env = input.env ?? process.env;
  await assertStorageWritable(env, Number(env.MIN_FREE_DISK_GB || "1"));
  const current = residents.get(input.kind);
  if (current?.modelId === input.modelId) {
    current.loadedAt = Date.now();
    return { reused: true, modelId: input.modelId };
  }
  const startingJob = residents.size === 0;
  if (startingJob && activeJobs >= maxConcurrency(env)) {
    throw new ProviderConfigurationError("The local resource manager is already running the configured number of jobs. Wait for the current job to finish.");
  }
  const freeRamGb = os.freemem() / 1024 ** 3;
  if ((input.estimatedRamGb || 0) > 0 && freeRamGb < (input.estimatedRamGb || 0)) {
    throw new ProviderConfigurationError(
      `Not enough free RAM to load ${input.modelId}. Free memory is ${freeRamGb.toFixed(1)} GB. Close other apps or choose a smaller quantized model.`,
    );
  }
  if (current && current.modelId !== input.modelId) {
    await releaseResource(input.kind, env);
  }
  if (startingJob) activeJobs += 1;
  residents.set(input.kind, { kind: input.kind, modelId: input.modelId, loadedAt: Date.now() });
  return { reused: false, modelId: input.modelId };
}

export async function releaseResource(kind: ResourceKind, env: Record<string, string | undefined> = process.env) {
  const current = residents.get(kind);
  if (!current) return { unloaded: false };
  if (kind === "llm" && env.LLM_PROVIDER === "ollama" && env.OLLAMA_MODEL?.trim()) {
    await unloadOllamaModel(env.OLLAMA_MODEL.trim(), env).catch(() => undefined);
  }
  residents.delete(kind);
  if (residents.size === 0) activeJobs = Math.max(0, activeJobs - 1);
  return { unloaded: true, modelId: current.modelId };
}

export async function releaseIdleResources(maxIdleMs = 5 * 60 * 1000, env: Record<string, string | undefined> = process.env) {
  const now = Date.now();
  for (const resident of residents.values()) {
    if (now - resident.loadedAt >= maxIdleMs) await releaseResource(resident.kind, env);
  }
}

export async function unloadOllamaModel(model: string, env: Record<string, string | undefined> = process.env) {
  const baseUrl = (env.OLLAMA_BASE_URL?.trim() || "http://127.0.0.1:11434").replace(/\/$/, "");
  const response = await fetch(`${baseUrl}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, prompt: "", keep_alive: 0, stream: false }),
    signal: AbortSignal.timeout(8000),
  });
  return response.ok;
}

export function resetResourceManagerForTests() {
  residents.clear();
  activeJobs = 0;
}
