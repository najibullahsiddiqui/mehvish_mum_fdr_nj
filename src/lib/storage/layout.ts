export const STORAGE_MARKER = ".creatorpilot-storage";

export const STORAGE_DIRECTORIES = [
  "models/ollama",
  "models/llm",
  "models/embeddings",
  "models/tts",
  "models/whisper",
  "models/comfyui",
  "models/checkpoints",
  "models/loras",
  "models/vae",
  "models/controlnet",
  "models/video",
  "media/original",
  "media/references",
  "media/characters",
  "media/rooms",
  "media/projects",
  "media/generated",
  "media/audio",
  "media/images",
  "media/videos",
  "outputs/renders",
  "outputs/exports",
  "outputs/verification",
  "cache/huggingface",
  "cache/torch",
  "cache/pip",
  "cache/temporary",
  "backups/database",
  "backups/media",
  "backups/configuration",
  "workflows/comfyui",
  "workflows/templates",
  "manifests",
  "logs",
] as const;

export type StorageMarker = {
  kind: "creatorpilot-storage";
  version: 1;
  createdAt: string;
  note: string;
};
