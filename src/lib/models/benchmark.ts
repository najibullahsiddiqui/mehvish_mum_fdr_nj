import { prisma } from "@/lib/prisma";
import { getSpeechCapability } from "@/lib/tts/synthesize";
import { markModelBenchmark } from "@/lib/models/registry";
import { resolveLLMProviderId } from "@/lib/providers/config";

export async function runLightweightModelBenchmark(modelId: string, env: Record<string, string | undefined> = process.env) {
  const record = await prisma.aiModelRecord.findUnique({ where: { modelId } });
  if (!record) throw new Error(`Unknown model ${modelId}.`);

  if (modelId === "windows-speech") {
    const speech = await getSpeechCapability();
    const verified = speech.windowsSpeech;
    await markModelBenchmark(modelId, verified);
    return {
      modelId,
      verified,
      operational: verified,
      note: verified
        ? "Windows speech voices responded. This is a capability check, not a studio-quality listening test."
        : "No Windows speech voice was available.",
    };
  }

  if (record.provider === "ollama") {
    if (resolveLLMProviderId(env) === "mock" && !env.OLLAMA_MODEL?.trim()) {
      return {
        modelId,
        verified: false,
        operational: false,
        note: "Ollama is not the active provider. A downloaded tag is not marked operational until a real inference call succeeds.",
      };
    }
    const baseUrl = (env.OLLAMA_BASE_URL?.trim() || "http://127.0.0.1:11434").replace(/\/$/, "");
    const model = env.OLLAMA_MODEL?.trim() || modelId;
    try {
      const response = await fetch(`${baseUrl}/api/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, prompt: "Reply with the single word ready.", stream: false, keep_alive: 0 }),
        signal: AbortSignal.timeout(20000),
      });
      const verified = response.ok;
      await markModelBenchmark(modelId, verified);
      return {
        modelId,
        verified,
        operational: verified,
        note: verified ? "Ollama returned a live inference response." : `Ollama benchmark failed with HTTP ${response.status}.`,
      };
    } catch (error) {
      await markModelBenchmark(modelId, false);
      return {
        modelId,
        verified: false,
        operational: false,
        note: error instanceof Error ? error.message : "Ollama benchmark failed.",
      };
    }
  }

  return {
    modelId,
    verified: false,
    operational: false,
    note: "This model is not installed or has no local runtime on this workstation. No download was started.",
  };
}
