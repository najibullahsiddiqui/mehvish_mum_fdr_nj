import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export function loadLocalEnv(file = path.resolve(".env")) {
  if (!existsSync(file)) return;
  const text = readFileSync(file, "utf8");
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!key || process.env[key] !== undefined) continue;
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

const MACHINE_STORAGE_KEYS = new Set([
  "CREATORPILOT_STORAGE_ROOT",
  "MODEL_STORAGE_ROOT",
  "MEDIA_ROOT",
  "OUTPUT_ROOT",
  "CACHE_ROOT",
  "BACKUP_ROOT",
  "TEMP_ROOT",
]);

export function loadMachineStorageConfig(file = path.resolve(".creatorpilot", "machine.json")) {
  if (!existsSync(file)) return;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value !== "string" || !value.trim()) continue;
      if (MACHINE_STORAGE_KEYS.has(key) || process.env[key] === undefined) {
        process.env[key] = value.trim();
      }
    }
  } catch {
    // Ignore a corrupt machine file; storage validation reports the problem later.
  }
}

function applyPortableRuntimeEnv() {
  const storageRoot = process.env.CREATORPILOT_STORAGE_ROOT?.trim();
  if (!storageRoot || !existsSync(path.join(storageRoot, ".creatorpilot-storage"))) return;
  const join = (...parts: string[]) => path.join(storageRoot, ...parts);
  if (process.env.OLLAMA_MODELS === undefined) process.env.OLLAMA_MODELS = join("models", "ollama");
  if (process.env.HF_HOME === undefined) process.env.HF_HOME = join("cache", "huggingface");
  if (process.env.HF_HUB_CACHE === undefined) process.env.HF_HUB_CACHE = join("cache", "huggingface", "hub");
  if (process.env.TORCH_HOME === undefined) process.env.TORCH_HOME = join("cache", "torch");
}

loadLocalEnv();
loadMachineStorageConfig();
applyPortableRuntimeEnv();
