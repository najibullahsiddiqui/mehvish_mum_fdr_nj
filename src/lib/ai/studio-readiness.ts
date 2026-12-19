import { statfs } from "node:fs/promises";
import os from "node:os";
import { QUALITY_PROFILES, resolveQualityProfile } from "@/lib/ai/quality-profiles";
import { getSpeechCapability } from "@/lib/tts/synthesize";

export type ModelOption = {
  id: string;
  role: "language" | "voice" | "image" | "video";
  downloadGb: number;
  ramGb: number;
  diskGb: number;
  cost: string;
  license: string;
  fitsThisMachine: boolean;
  reason: string;
};

const MODEL_OPTIONS: ModelOption[] = [
  {
    id: "qwen2.5:1.5b",
    role: "language",
    downloadGb: 1.0,
    ramGb: 2.5,
    diskGb: 1.2,
    cost: "Free local",
    license: "Qwen research / Apache-style license depending on the exact Ollama tag",
    fitsThisMachine: false,
    reason: "Small enough for 16 GB RAM after other apps close, but this disk has under 8 GB free.",
  },
  {
    id: "qwen2.5:3b",
    role: "language",
    downloadGb: 2.0,
    ramGb: 4,
    diskGb: 2.3,
    cost: "Free local",
    license: "Qwen license for the selected tag",
    fitsThisMachine: false,
    reason: "Better scripts, still no dedicated GPU. Needs more free disk and about 4 GB of free RAM.",
  },
  {
    id: "llama3.2:3b",
    role: "language",
    downloadGb: 2.0,
    ramGb: 4,
    diskGb: 2.3,
    cost: "Free local",
    license: "Llama 3.2 community license",
    fitsThisMachine: false,
    reason: "Same class as Qwen 3B. Not installed, and the disk cannot spare the download.",
  },
  {
    id: "windows-speech",
    role: "voice",
    downloadGb: 0,
    ramGb: 0.2,
    diskGb: 0,
    cost: "Free, already installed",
    license: "Windows speech voices already on this PC",
    fitsThisMachine: true,
    reason: "David, Zira, Mark, Heera, and Ravi are installed. This is real speech, not a neural studio voice.",
  },
  {
    id: "kokoro-82m",
    role: "voice",
    downloadGb: 0.4,
    ramGb: 1,
    diskGb: 0.6,
    cost: "Free local",
    license: "Apache-2.0 weights for Kokoro",
    fitsThisMachine: false,
    reason: "Better narration than Windows speech, but Kokoro is not installed and the disk is too full to add it safely.",
  },
  {
    id: "sd-1.5",
    role: "image",
    downloadGb: 4.2,
    ramGb: 6,
    diskGb: 5,
    cost: "Free local",
    license: "CreativeML Open RAIL-M",
    fitsThisMachine: false,
    reason: "Iris Xe has no dedicated VRAM. A 4 GB model does not fit the remaining disk.",
  },
  {
    id: "wan-or-ltx-video",
    role: "video",
    downloadGb: 8,
    ramGb: 12,
    diskGb: 10,
    cost: "Free local weights, impractical here",
    license: "Model-specific open license",
    fitsThisMachine: false,
    reason: "Image-to-video needs a discrete GPU and far more RAM and disk than this PC has.",
  },
];

async function probe(url: string) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
    return response.ok;
  } catch {
    return false;
  }
}

export async function readStudioReadiness(env: Record<string, string | undefined> = process.env) {
  const profile = resolveQualityProfile(env.CONTENT_QUALITY_PROFILE);
  const memory = os.totalmem();
  const freeMemory = os.freemem();
  let freeDisk = 0;
  try {
    const disk = await statfs(process.cwd());
    freeDisk = Number(disk.bavail) * Number(disk.bsize);
  } catch {
    freeDisk = 0;
  }
  const [ollama, comfy, kokoro, speech] = await Promise.all([
    probe(env.OLLAMA_BASE_URL?.trim() || "http://127.0.0.1:11434/api/tags"),
    probe(`${(env.COMFYUI_BASE_URL?.trim() || "http://127.0.0.1:8188").replace(/\/$/, "")}/system_stats`),
    probe(env.LOCAL_TTS_BASE_URL?.trim() || "http://127.0.0.1:8880/v1/models"),
    getSpeechCapability(),
  ]);
  const llm = env.LLM_PROVIDER?.trim() || "mock";
  const realLlm = llm !== "mock" && (llm !== "ollama" || (ollama && !!env.OLLAMA_MODEL?.trim()));
  const imageReady = (env.COMFYUI_ENABLED === "true" && comfy) || env.RUNPOD_ENABLED === "true";
  const videoReady = env.RUNPOD_ENABLED === "true" || (env.COMFYUI_ENABLED === "true" && !!env.COMFYUI_VIDEO_WORKFLOW_PATH?.trim() && comfy);
  const blockers: string[] = [];
  if (profile.requiresRealLlm && !realLlm) blockers.push("A real language model is not configured.");
  if (profile.requiresImageModel && !imageReady) blockers.push("No image model is running.");
  if (profile.requiresVideoModel && !videoReady) blockers.push("No image-to-video model is running.");
  if (!speech.windowsSpeech && !speech.localHttpTtsEnabled) blockers.push("No speech engine is available.");
  const genuineShortReady = profile.id !== "lightweight_local" && blockers.length === 0;
  return {
    profile,
    profiles: Object.values(QUALITY_PROFILES),
    hardware: {
      cpu: os.cpus()[0]?.model || "unknown",
      ramGb: Math.round((memory / 1024 ** 3) * 10) / 10,
      freeRamGb: Math.round((freeMemory / 1024 ** 3) * 10) / 10,
      freeDiskGb: Math.round((freeDisk / 1024 ** 3) * 10) / 10,
      gpu: "Intel Iris Xe integrated graphics",
      dedicatedVramGb: 0,
    },
    services: {
      ollama,
      comfy,
      kokoro,
      windowsSpeech: speech.windowsSpeech,
      llm,
      genuineLlm: realLlm,
    },
    models: MODEL_OPTIONS,
    blockers,
    genuineShortReady,
    ownerDecision: genuineShortReady
      ? null
      : "Free at least 15 GB of disk and 6 GB of RAM, then approve one local model install. The smallest useful script model is qwen2.5:1.5b, about 1.0 GB. Image and video models do not fit this PC.",
  };
}
