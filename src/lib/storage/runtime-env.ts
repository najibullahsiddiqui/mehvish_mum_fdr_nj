import path from "node:path";
import { resolveStorageConfig, type StorageEnv } from "@/lib/storage/config";

export type RuntimeStorageEnv = {
  OLLAMA_MODELS?: string;
  HF_HOME?: string;
  HF_HUB_CACHE?: string;
  TORCH_HOME?: string;
};

export function resolveRuntimeStorageEnv(env: StorageEnv = process.env): RuntimeStorageEnv {
  const storage = resolveStorageConfig(env);
  const next: RuntimeStorageEnv = {};
  if (env.OLLAMA_MODELS?.trim()) next.OLLAMA_MODELS = env.OLLAMA_MODELS.trim();
  else if (storage.modelRoot) next.OLLAMA_MODELS = path.join(storage.modelRoot, "ollama");

  if (env.HF_HOME?.trim()) next.HF_HOME = env.HF_HOME.trim();
  else if (storage.portable && storage.connected) next.HF_HOME = path.join(storage.cacheRoot, "huggingface");

  if (env.HF_HUB_CACHE?.trim()) next.HF_HUB_CACHE = env.HF_HUB_CACHE.trim();
  else if (next.HF_HOME) next.HF_HUB_CACHE = path.join(next.HF_HOME, "hub");

  if (env.TORCH_HOME?.trim()) next.TORCH_HOME = env.TORCH_HOME.trim();
  else if (storage.portable && storage.connected) next.TORCH_HOME = path.join(storage.cacheRoot, "torch");

  return next;
}

export function applyRuntimeStorageEnv(env: NodeJS.ProcessEnv = process.env) {
  const resolved = resolveRuntimeStorageEnv(env);
  for (const [key, value] of Object.entries(resolved)) {
    if (value && env[key] === undefined) env[key] = value;
  }
  return resolved;
}
