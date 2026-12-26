export type ModelCategory =
  | "research"
  | "script"
  | "critic"
  | "embeddings"
  | "image"
  | "voice"
  | "alignment"
  | "image_to_video"
  | "text_to_video"
  | "lip_sync";

export type CatalogModel = {
  modelId: string;
  provider: string;
  family: string;
  revision: string;
  purpose: ModelCategory;
  downloadGb: number;
  quantization: string;
  estimatedRamGb: number;
  estimatedVramGb: number;
  hardware: Array<"cpu" | "integrated_gpu" | "discrete_gpu">;
  languages: string[];
  license: string;
  commercialUse: string;
};

export const MODEL_CATALOG: CatalogModel[] = [
  {
    modelId: "qwen2.5:1.5b",
    provider: "ollama",
    family: "qwen2.5",
    revision: "1.5b",
    purpose: "script",
    downloadGb: 1.0,
    quantization: "Q4_K_M typical Ollama tag",
    estimatedRamGb: 2.5,
    estimatedVramGb: 0,
    hardware: ["cpu", "integrated_gpu", "discrete_gpu"],
    languages: ["en", "zh"],
    license: "Verify the exact Ollama tag license before install",
    commercialUse: "Check the selected tag; do not assume commercial rights",
  },
  {
    modelId: "qwen2.5:3b",
    provider: "ollama",
    family: "qwen2.5",
    revision: "3b",
    purpose: "research",
    downloadGb: 2.0,
    quantization: "Q4_K_M typical Ollama tag",
    estimatedRamGb: 4,
    estimatedVramGb: 0,
    hardware: ["cpu", "integrated_gpu", "discrete_gpu"],
    languages: ["en", "zh"],
    license: "Verify the exact Ollama tag license before install",
    commercialUse: "Check the selected tag; do not assume commercial rights",
  },
  {
    modelId: "qwen2.5:3b-critic",
    provider: "ollama",
    family: "qwen2.5",
    revision: "3b",
    purpose: "critic",
    downloadGb: 2.0,
    quantization: "Q4_K_M typical Ollama tag",
    estimatedRamGb: 4,
    estimatedVramGb: 0,
    hardware: ["cpu", "integrated_gpu", "discrete_gpu"],
    languages: ["en"],
    license: "Verify the exact Ollama tag license before install",
    commercialUse: "Check the selected tag; do not assume commercial rights",
  },
  {
    modelId: "nomic-embed-text",
    provider: "ollama",
    family: "nomic",
    revision: "latest",
    purpose: "embeddings",
    downloadGb: 0.3,
    quantization: "provider default",
    estimatedRamGb: 1,
    estimatedVramGb: 0,
    hardware: ["cpu", "integrated_gpu", "discrete_gpu"],
    languages: ["en"],
    license: "Apache-2.0 for Nomic Embed weights; verify tag",
    commercialUse: "Apache-2.0 generally allows commercial use; verify tag",
  },
  {
    modelId: "windows-speech",
    provider: "windows-speech",
    family: "sapi",
    revision: "system",
    purpose: "voice",
    downloadGb: 0,
    quantization: "n/a",
    estimatedRamGb: 0.2,
    estimatedVramGb: 0,
    hardware: ["cpu", "integrated_gpu", "discrete_gpu"],
    languages: ["en"],
    license: "Windows speech voices already installed on the workstation",
    commercialUse: "Local personal use of installed Windows voices",
  },
  {
    modelId: "kokoro-82m",
    provider: "kokoro",
    family: "kokoro",
    revision: "82m",
    purpose: "voice",
    downloadGb: 0.4,
    quantization: "fp16/onnx depending on runtime",
    estimatedRamGb: 1,
    estimatedVramGb: 0,
    hardware: ["cpu", "integrated_gpu", "discrete_gpu"],
    languages: ["en"],
    license: "Apache-2.0 weights for Kokoro; verify the runtime package",
    commercialUse: "Apache-2.0 generally allows commercial use; verify package",
  },
  {
    modelId: "piper-en",
    provider: "piper",
    family: "piper",
    revision: "en",
    purpose: "voice",
    downloadGb: 0.1,
    quantization: "onnx",
    estimatedRamGb: 0.5,
    estimatedVramGb: 0,
    hardware: ["cpu", "integrated_gpu", "discrete_gpu"],
    languages: ["en"],
    license: "Verify the selected Piper voice license",
    commercialUse: "Verify the selected voice; do not assume commercial rights",
  },
  {
    modelId: "faster-whisper-small",
    provider: "faster-whisper",
    family: "whisper",
    revision: "small",
    purpose: "alignment",
    downloadGb: 0.5,
    quantization: "int8 recommended on CPU",
    estimatedRamGb: 2,
    estimatedVramGb: 0,
    hardware: ["cpu", "integrated_gpu", "discrete_gpu"],
    languages: ["multilingual"],
    license: "MIT for Whisper weights; verify the faster-whisper package",
    commercialUse: "MIT generally allows commercial use; verify package",
  },
  {
    modelId: "sd-1.5",
    provider: "comfyui",
    family: "stable-diffusion",
    revision: "1.5",
    purpose: "image",
    downloadGb: 4.2,
    quantization: "fp16 or pruned checkpoint",
    estimatedRamGb: 6,
    estimatedVramGb: 4,
    hardware: ["discrete_gpu"],
    languages: ["en"],
    license: "CreativeML Open RAIL-M",
    commercialUse: "Open RAIL-M use restrictions apply",
  },
  {
    modelId: "wan-or-ltx-video",
    provider: "comfyui",
    family: "image-to-video",
    revision: "unspecified",
    purpose: "image_to_video",
    downloadGb: 8,
    quantization: "model-specific",
    estimatedRamGb: 12,
    estimatedVramGb: 8,
    hardware: ["discrete_gpu"],
    languages: ["en"],
    license: "Model-specific open license; verify before install",
    commercialUse: "Verify the selected video model license",
  },
  {
    modelId: "text-to-video-local",
    provider: "comfyui",
    family: "text-to-video",
    revision: "unspecified",
    purpose: "text_to_video",
    downloadGb: 8,
    quantization: "model-specific",
    estimatedRamGb: 12,
    estimatedVramGb: 8,
    hardware: ["discrete_gpu"],
    languages: ["en"],
    license: "Model-specific open license; verify before install",
    commercialUse: "Verify the selected video model license",
  },
  {
    modelId: "lip-sync-local",
    provider: "optional-local",
    family: "lip-sync",
    revision: "unspecified",
    purpose: "lip_sync",
    downloadGb: 2,
    quantization: "model-specific",
    estimatedRamGb: 6,
    estimatedVramGb: 4,
    hardware: ["discrete_gpu"],
    languages: ["en"],
    license: "Model-specific; verify before install",
    commercialUse: "Verify the selected lip-sync model license",
  },
];
