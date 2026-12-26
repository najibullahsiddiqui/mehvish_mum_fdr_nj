import { prisma } from "@/lib/prisma";
import { MODEL_CATALOG } from "@/lib/models/catalog";
import { assessHardware } from "@/lib/hardware/assess";
import { resolveStorageConfig } from "@/lib/storage/config";

export async function syncModelCatalog() {
  for (const model of MODEL_CATALOG) {
    await prisma.aiModelRecord.upsert({
      where: { modelId: model.modelId },
      create: {
        modelId: model.modelId,
        provider: model.provider,
        family: model.family,
        revision: model.revision,
        purpose: model.purpose,
        downloadGb: model.downloadGb,
        quantization: model.quantization,
        estimatedRamGb: model.estimatedRamGb,
        estimatedVramGb: model.estimatedVramGb,
        supportedHardware: model.hardware,
        languages: model.languages,
        license: model.license,
        commercialUse: model.commercialUse,
        installationStatus: model.modelId === "windows-speech" ? "installed" : "catalogued",
        availability: model.modelId === "windows-speech" ? "configured" : "unavailable",
        healthStatus: model.modelId === "windows-speech" ? "available" : "unknown",
        benchmarkStatus: "unverified",
        updatedAt: new Date(),
      },
      update: {
        license: model.license,
        commercialUse: model.commercialUse,
        estimatedRamGb: model.estimatedRamGb,
        estimatedVramGb: model.estimatedVramGb,
      },
    });
  }
}

export async function discoverInstalledModels(env: Record<string, string | undefined> = process.env) {
  await syncModelCatalog();
  const hardware = await assessHardware(env);
  const storage = resolveStorageConfig(env);

  if (hardware.runtimes.windowsSpeech) {
    await prisma.aiModelRecord.update({
      where: { modelId: "windows-speech" },
      data: { installationStatus: "installed", availability: "configured", healthStatus: "available" },
    });
  }

  if (hardware.runtimes.ollamaHttp) {
    try {
      const response = await fetch(`${(env.OLLAMA_BASE_URL?.trim() || "http://127.0.0.1:11434").replace(/\/$/, "")}/api/tags`, {
        signal: AbortSignal.timeout(2000),
      });
      if (response.ok) {
        const payload = (await response.json()) as { models?: Array<{ name?: string; size?: number }> };
        for (const installed of payload.models || []) {
          if (!installed.name) continue;
          await prisma.aiModelRecord.upsert({
            where: { modelId: installed.name },
            create: {
              modelId: installed.name,
              provider: "ollama",
              family: installed.name.split(":")[0] || "ollama",
              revision: installed.name,
              purpose: "script",
              downloadGb: installed.size ? installed.size / 1024 ** 3 : 0,
              installedGb: installed.size ? installed.size / 1024 ** 3 : null,
              fileLocation: storage.modelRoot,
              quantization: "ollama-tag",
              estimatedRamGb: 4,
              estimatedVramGb: 0,
              supportedHardware: ["cpu", "integrated_gpu", "discrete_gpu"],
              languages: ["en"],
              license: "Verify the installed Ollama tag license",
              commercialUse: "Verify the installed tag",
              installationStatus: "downloaded",
              availability: "configured",
              healthStatus: "available",
              benchmarkStatus: "unverified",
              updatedAt: new Date(),
            },
            update: {
              installationStatus: "downloaded",
              availability: "configured",
              healthStatus: "available",
              installedGb: installed.size ? installed.size / 1024 ** 3 : null,
              fileLocation: storage.modelRoot,
            },
          });
        }
      }
    } catch {
      // Discovery stays best-effort. A downloaded tag is not marked operational.
    }
  }

  const records = await prisma.aiModelRecord.findMany({ orderBy: { modelId: "asc" } });
  return records.map((record) => ({
    ...record,
    compatible: isCompatible(record, hardware),
    operational: record.benchmarkStatus === "verified" && record.healthStatus === "available",
  }));
}

function isCompatible(
  record: { estimatedRamGb: number; estimatedVramGb: number; supportedHardware: string[] },
  hardware: Awaited<ReturnType<typeof assessHardware>>,
) {
  if (hardware.memory.totalGb + 0.1 < record.estimatedRamGb) return false;
  if (record.estimatedVramGb > 0 && hardware.dedicatedVramGb < record.estimatedVramGb) return false;
  if (hardware.profile === "cpu_laptop" && !record.supportedHardware.includes("cpu")) return false;
  return true;
}

export async function markModelBenchmark(modelId: string, verified: boolean) {
  return prisma.aiModelRecord.update({
    where: { modelId },
    data: {
      benchmarkStatus: verified ? "verified" : "failed",
      lastUsedAt: new Date(),
      healthStatus: verified ? "available" : "failed",
    },
  });
}
