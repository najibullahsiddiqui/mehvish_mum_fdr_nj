import { execFile } from "node:child_process";
import { statfs } from "node:fs/promises";
import os from "node:os";
import { promisify } from "node:util";
import { resolveFfmpegBinary } from "@/lib/render/ffmpeg-bin";
import { resolveStorageConfig } from "@/lib/storage/config";
import { getSpeechCapability } from "@/lib/tts/synthesize";

const execFileAsync = promisify(execFile);

export type HardwareProfileId = "cpu_laptop" | "integrated_gpu" | "discrete_gpu" | "hybrid_optional_cloud";

export type GpuInfo = {
  name: string;
  adapterRamGb: number | null;
  dedicatedVramGb: number | null;
  integrated: boolean;
};

export type DiskInfo = {
  id: string;
  label: string;
  totalGb: number;
  freeGb: number;
  removable: boolean;
};

async function commandOutput(command: string, args: string[]) {
  try {
    const result = await execFileAsync(command, args, { timeout: 8000, windowsHide: true });
    return result.stdout.trim();
  } catch {
    return "";
  }
}

async function probe(url: string) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
    return response.ok;
  } catch {
    return false;
  }
}

async function detectGpus(): Promise<GpuInfo[]> {
  const nvidia = await commandOutput("nvidia-smi", ["--query-gpu=name,memory.total", "--format=csv,noheader,nounits"]);
  if (nvidia) {
    return nvidia.split(/\r?\n/).filter(Boolean).map((line) => {
      const [name, memory] = line.split(",").map((part) => part.trim());
      const vram = Number(memory);
      return {
        name: name || "NVIDIA GPU",
        adapterRamGb: Number.isFinite(vram) ? Math.round((vram / 1024) * 10) / 10 : null,
        dedicatedVramGb: Number.isFinite(vram) ? Math.round((vram / 1024) * 10) / 10 : null,
        integrated: false,
      };
    });
  }

  if (process.platform === "win32") {
    const raw = await commandOutput("powershell", [
      "-NoProfile",
      "-Command",
      "Get-CimInstance Win32_VideoController | Select-Object Name,AdapterRAM | ConvertTo-Json -Compress",
    ]);
    if (raw) {
      const parsed = JSON.parse(raw) as Array<{ Name?: string; AdapterRAM?: number }> | { Name?: string; AdapterRAM?: number };
      const rows = Array.isArray(parsed) ? parsed : [parsed];
      return rows.map((row) => {
        const name = row.Name || "Unknown GPU";
        const adapterRamGb = row.AdapterRAM ? Math.round((row.AdapterRAM / 1024 ** 3) * 10) / 10 : null;
        const integrated = /iris|uhd|vega|radeon graphics|integrated/i.test(name);
        return {
          name,
          adapterRamGb,
          dedicatedVramGb: integrated ? 0 : adapterRamGb,
          integrated,
        };
      });
    }
  }

  return [];
}

async function detectDisks(): Promise<DiskInfo[]> {
  if (process.platform === "win32") {
    const raw = await commandOutput("powershell", [
      "-NoProfile",
      "-Command",
      "Get-CimInstance Win32_LogicalDisk | Select-Object DeviceID,VolumeName,Size,FreeSpace,DriveType | ConvertTo-Json -Compress",
    ]);
    if (raw) {
      const parsed = JSON.parse(raw) as Array<{ DeviceID?: string; VolumeName?: string; Size?: number; FreeSpace?: number; DriveType?: number }> | { DeviceID?: string; VolumeName?: string; Size?: number; FreeSpace?: number; DriveType?: number };
      const rows = Array.isArray(parsed) ? parsed : [parsed];
      return rows
        .filter((row) => row.DeviceID && row.Size)
        .map((row) => ({
          id: row.DeviceID || "",
          label: row.VolumeName || "",
          totalGb: Math.round(((row.Size || 0) / 1024 ** 3) * 10) / 10,
          freeGb: Math.round(((row.FreeSpace || 0) / 1024 ** 3) * 10) / 10,
          removable: row.DriveType === 2,
        }));
    }
  }

  try {
    const disk = await statfs(process.cwd());
    return [{
      id: process.cwd(),
      label: "workspace",
      totalGb: Math.round((Number(disk.blocks) * Number(disk.bsize) / 1024 ** 3) * 10) / 10,
      freeGb: Math.round((Number(disk.bavail) * Number(disk.bsize) / 1024 ** 3) * 10) / 10,
      removable: false,
    }];
  } catch {
    return [];
  }
}

export function classifyHardwareProfile(input: {
  gpus: GpuInfo[];
  ramGb: number;
  paidOrCloudConfigured: boolean;
}): HardwareProfileId {
  const discrete = input.gpus.some((gpu) => !gpu.integrated && (gpu.dedicatedVramGb || 0) >= 4);
  if (discrete && input.paidOrCloudConfigured) return "hybrid_optional_cloud";
  if (discrete) return "discrete_gpu";
  if (input.gpus.some((gpu) => gpu.integrated) || input.gpus.length > 0) return "integrated_gpu";
  return "cpu_laptop";
}

export async function assessHardware(env: Record<string, string | undefined> = process.env) {
  const storage = resolveStorageConfig(env);
  const [gpus, disks, ffmpeg, ffprobe, python, ollamaCli, speech] = await Promise.all([
    detectGpus(),
    detectDisks(),
    resolveFfmpegBinary("ffmpeg"),
    resolveFfmpegBinary("ffprobe"),
    commandOutput(process.platform === "win32" ? "python" : "python3", ["--version"]),
    commandOutput("ollama", ["--version"]),
    getSpeechCapability(),
  ]);
  const [ollamaHttp, comfy, kokoro] = await Promise.all([
    probe(`${(env.OLLAMA_BASE_URL?.trim() || "http://127.0.0.1:11434").replace(/\/$/, "")}/api/tags`),
    probe(`${(env.COMFYUI_BASE_URL?.trim() || "http://127.0.0.1:8188").replace(/\/$/, "")}/system_stats`),
    probe(`${(env.LOCAL_TTS_BASE_URL?.trim() || "http://127.0.0.1:8880").replace(/\/$/, "")}/v1/models`),
  ]);

  const ramGb = Math.round((os.totalmem() / 1024 ** 3) * 10) / 10;
  let physicalCores = os.cpus().length;
  if (process.platform === "win32") {
    const coreText = await commandOutput("powershell", [
      "-NoProfile",
      "-Command",
      "(Get-CimInstance Win32_Processor | Measure-Object -Property NumberOfCores -Sum).Sum",
    ]);
    const parsedCores = Number(coreText);
    if (Number.isFinite(parsedCores) && parsedCores > 0) physicalCores = parsedCores;
  }
  const profile = classifyHardwareProfile({
    gpus,
    ramGb,
    paidOrCloudConfigured: env.ALLOW_PAID_AI === "true" || env.ALLOW_CLOUD_AI === "true" || env.RUNPOD_ENABLED === "true",
  });

  return {
    assessedAt: new Date().toISOString(),
    profile,
    cpu: {
      model: os.cpus()[0]?.model || "unknown",
      architecture: os.arch(),
      cores: physicalCores,
      logicalProcessors: os.cpus().length,
    },
    memory: {
      totalGb: ramGb,
      freeGb: Math.round((os.freemem() / 1024 ** 3) * 10) / 10,
    },
    gpus,
    dedicatedVramGb: gpus.reduce((max, gpu) => Math.max(max, gpu.dedicatedVramGb || 0), 0),
    disks,
    storage: {
      configuredRoot: storage.storageRoot,
      connected: storage.connected,
      portable: storage.portable,
      warnings: storage.warnings,
    },
    runtimes: {
      node: process.version,
      python: python || null,
      ffmpeg: Boolean(ffmpeg),
      ffprobe: Boolean(ffprobe),
      ollamaCli: Boolean(ollamaCli),
      ollamaHttp,
      comfyui: comfy,
      kokoro,
      windowsSpeech: speech.windowsSpeech,
      piper: Boolean(env.PIPER_BIN?.trim()) || Boolean(await commandOutput(process.platform === "win32" ? "where" : "which", ["piper"])),
    },
    backends: {
      cpu: true,
      cuda: gpus.some((gpu) => /nvidia/i.test(gpu.name)),
      directml: process.platform === "win32" && gpus.length > 0,
      note: "External SSD capacity is storage, not RAM or VRAM. Disk offload is not treated as extra memory.",
    },
    recommendations: recommendInference(profile, ramGb, gpus),
  };
}

export function recommendInference(profile: HardwareProfileId, ramGb: number, gpus: GpuInfo[]) {
  const vram = gpus.reduce((max, gpu) => Math.max(max, gpu.dedicatedVramGb || 0), 0);
  if (profile === "cpu_laptop" || profile === "integrated_gpu") {
    return {
      llm: ramGb >= 12 ? "Quantized 1.5B–3B GGUF / Ollama Q4 on CPU" : "Stay on labeled mock until more RAM is free",
      voice: "Windows speech fallback; Kokoro only if installed",
      images: "Original motion cards and imported assets",
      video: "FFmpeg Ken Burns; no image-to-video",
      offload: "Do not treat pagefile or SSD as VRAM. Sequential model use only.",
    };
  }
  return {
    llm: vram >= 8 ? "Quantized 7B-class model with GPU layers if verified" : "Quantized 3B–7B with partial GPU offload after a benchmark",
    voice: "Neural TTS if installed",
    images: "Hardware-compatible image model after install approval",
    video: vram >= 8 ? "Optional image-to-video after owner approval" : "FFmpeg motion until VRAM is verified",
    offload: "Use provider GPU layer offload. Do not raise the Windows pagefile automatically.",
  };
}
