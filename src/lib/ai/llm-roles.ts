import { createHash } from "node:crypto";
import { ZodError, type ZodType } from "zod";
import { assertLLMGenerationFeature } from "@/lib/ai/generation-policy";
import { assertGenuineTextGeneration } from "@/lib/ai/quality-profiles";
import { getAIProviderConfig } from "@/lib/providers/config";
import { createLLMProvider } from "@/lib/providers/registry";
import { normalizeProviderError, ProviderResponseError } from "@/lib/providers/errors";
import { getAttemptCount, retryProviderOperation } from "@/lib/providers/retry";
import { withTimeout } from "@/lib/providers/timeout";
import { completeGenerationLog, failGenerationLog, startGenerationLog } from "@/lib/generation-log";
import type { LLMProviderId } from "@/lib/providers/types";

export type LlmRole = "draft" | "critic" | "final";

export function roleModelEnv(role: LlmRole, env: Record<string, string | undefined> = process.env) {
  const key = role === "draft" ? "OLLAMA_DRAFT_MODEL" : role === "critic" ? "OLLAMA_CRITIC_MODEL" : "OLLAMA_FINAL_MODEL";
  return env[key]?.trim() || env.OLLAMA_MODEL?.trim() || null;
}

export function resolveRoleProviderId(role: LlmRole, env: Record<string, string | undefined> = process.env): LLMProviderId {
  const configured = env.LLM_PROVIDER?.trim().toLowerCase() as LLMProviderId | undefined;
  if (configured) return configured;
  if (env.NODE_ENV === "test") return "mock";
  if (roleModelEnv(role, env)) return "ollama";
  if (env.CLAUDE_API_KEY?.trim()) return "claude";
  return "mock";
}

function promptHash(system: string, prompt: string) {
  return createHash("sha256").update(`${system}\n---\n${prompt}`).digest("hex").slice(0, 16);
}

export async function runLoggedRoleJsonGeneration<T>(input: {
  featureName: string;
  role: LlmRole;
  projectId?: string | null;
  system: string;
  prompt: string;
  schema: ZodType<T>;
  maxTokens?: number;
  temperature?: number;
}) {
  const attempt = await startGenerationLog({
    featureName: input.featureName,
    projectId: input.projectId,
    role: input.role,
    promptHash: promptHash(input.system, input.prompt),
  });

  const env = process.env;
  const config = getAIProviderConfig(env);
  const providerId = resolveRoleProviderId(input.role, env);
  const modelOverride = providerId === "ollama" ? roleModelEnv(input.role, env) : null;

  let providerName: string | undefined;
  let providerKind: string | undefined;
  let modelName: string | undefined;
  let attemptCount = 1;

  const parseWithRepair = async (provider: ReturnType<typeof createLLMProvider>, repair: boolean) => {
    const extra = repair ? "\n\nPrevious output failed schema validation. Return valid JSON only." : "";
    const { value, attempts } = await retryProviderOperation({
      maxRetries: config.maxRetries,
      operation: async () =>
        withTimeout(
          async (signal) => {
            const result = await provider.generateJson<unknown>({
              featureName: input.featureName,
              system: input.system,
              prompt: `${input.prompt}${extra}`,
              maxTokens: input.maxTokens,
              temperature: input.temperature,
              signal,
            });
            try {
              return { result, data: input.schema.parse(result.data) };
            } catch (error) {
              if (error instanceof ZodError) {
                throw new ProviderResponseError("Provider returned JSON that did not match the required schema.", {
                  issues: error.issues.map((issue) => issue.path.join(".")),
                });
              }
              throw error;
            }
          },
          config.requestTimeoutMs,
          `${provider.id} ${input.featureName}`,
        ),
    });
    attemptCount = attempts;
    return value;
  };

  try {
    assertLLMGenerationFeature(input.featureName);
    const provider = createLLMProvider(providerId, {
      ...config,
      ollamaModel: modelOverride || config.ollamaModel,
    });
    assertGenuineTextGeneration({ providerId: provider.id });
    providerName = provider.name;
    providerKind = provider.capability.kind;
    modelName = provider.model;

    let value: Awaited<ReturnType<typeof parseWithRepair>>;
    try {
      value = await parseWithRepair(provider, false);
    } catch (first) {
      if (!(first instanceof ProviderResponseError)) throw first;
      value = await parseWithRepair(provider, true);
    }

    await completeGenerationLog(attempt, {
      featureName: input.featureName,
      provider: value.result.provider,
      providerId: value.result.providerId,
      providerKind: value.result.providerKind,
      model: value.result.model,
      inputTokens: value.result.usage?.inputTokens,
      outputTokens: value.result.usage?.outputTokens,
      costEstimate: value.result.costEstimate,
      attemptCount,
      projectId: input.projectId,
      role: input.role,
      promptHash: promptHash(input.system, input.prompt),
    });

    return {
      data: value.data,
      role: input.role,
      provider: value.result.provider,
      providerId: value.result.providerId,
      providerKind: value.result.providerKind,
      model: value.result.model,
      usage: value.result.usage,
      costEstimate: value.result.costEstimate,
      rawText: value.result.rawText,
      attemptCount,
      isMock: value.result.providerId === "mock",
    };
  } catch (error) {
    const normalized = normalizeProviderError(error);
    attemptCount = getAttemptCount(error, attemptCount);
    await failGenerationLog(attempt, {
      featureName: input.featureName,
      provider: providerName,
      providerId,
      providerKind,
      model: modelName,
      error: normalized,
      errorCode: normalized.code,
      attemptCount,
      projectId: input.projectId,
      role: input.role,
      promptHash: promptHash(input.system, input.prompt),
    });
    throw normalized;
  }
}