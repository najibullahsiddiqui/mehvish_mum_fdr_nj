import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/** Provenance for one locally generated picture. It is an AI image, never "original footage". */
export type LocalImageResult = {
  path: string;
  provider: "openvino-local";
  model: string;
  license: string;
  device: string;
  seed: number;
  steps: number;
  elapsedMs: number;
  prompt: string;
};

export function localImageConfig(env: Record<string, string | undefined> = process.env) {
  return {
    enabled: env.LOCAL_IMAGE_ENABLED === "true",
    baseUrl: (env.LOCAL_IMAGE_URL?.trim() || "http://127.0.0.1:8092").replace(/\/$/, ""),
    timeoutMs: Number(env.LOCAL_IMAGE_TIMEOUT_MS) > 0 ? Number(env.LOCAL_IMAGE_TIMEOUT_MS) : 180_000,
    steps: Number(env.LOCAL_IMAGE_STEPS) > 0 ? Math.min(8, Number(env.LOCAL_IMAGE_STEPS)) : 4,
  };
}

export async function localImageHealth(env: Record<string, string | undefined> = process.env) {
  const config = localImageConfig(env);
  if (!config.enabled) return { available: false as const, reason: "LOCAL_IMAGE_ENABLED is not true." };
  try {
    const response = await fetch(`${config.baseUrl}/health`, { signal: AbortSignal.timeout(2500) });
    if (!response.ok) return { available: false as const, reason: `Image sidecar returned ${response.status}.` };
    const body = (await response.json()) as { model?: string; device?: string; license?: string };
    return { available: true as const, model: body.model ?? "unknown", device: body.device ?? "unknown", license: body.license ?? "unknown" };
  } catch {
    return { available: false as const, reason: "Image sidecar is not reachable." };
  }
}

const STYLE = "editorial illustration, cinematic lighting, rich color, high detail, clean composition";
const AVOID = ["text", "letters", "words", "watermark", "logo", "caption"];

/** Drops markdown, bracketed workflow tags such as [QC verify], and labels such as "Global visual note:". */
export function cleanPromptText(value: string) {
  return value
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/^\s*[\w ]{0,30}\b(?:visual note|note|example|scene \d+)\s*:\s*/i, "")
    .replace(/[#*_`>"]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Turns a scene's narration (and optional visual note) into a picture prompt.
 * Text inside the picture is avoided because captions and titles are drawn separately.
 */
export function buildScenePrompt(input: { narration: string; visualNote?: string | null; topic?: string | null }) {
  const subject = cleanPromptText(input.visualNote?.trim() || input.narration)
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .slice(0, 40)
    .join(" ");
  const topic = input.topic ? cleanPromptText(input.topic).slice(0, 80) : "";
  const parts = [subject, topic && !subject.toLowerCase().includes(topic.toLowerCase()) ? `theme: ${topic}` : "", STYLE, `no ${AVOID.join(", no ")}`];
  return parts.filter(Boolean).join(", ").slice(0, 600);
}

/** Generation size for a frame: SD 1.5 class models work best near 512 on the short side. */
export function imageSizeForFrame(width: number, height: number) {
  const portrait = height >= width;
  const long = Math.min(896, Math.round((512 * Math.max(width, height)) / Math.min(width, height) / 8) * 8);
  return portrait ? { width: 512, height: long } : { width: long, height: 512 };
}

export async function generateLocalImage(input: {
  prompt: string;
  width: number;
  height: number;
  seed?: number;
  outputPath: string;
  env?: Record<string, string | undefined>;
}): Promise<LocalImageResult> {
  const config = localImageConfig(input.env);
  if (!config.enabled) throw new Error("Local image generation is disabled.");
  const response = await fetch(`${config.baseUrl}/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: input.prompt, width: input.width, height: input.height, steps: config.steps, seed: input.seed }),
    signal: AbortSignal.timeout(config.timeoutMs),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Local image generation failed (${response.status}). ${detail.slice(0, 200)}`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength < 1024 || bytes.subarray(1, 4).toString("ascii") !== "PNG") {
    throw new Error("Local image sidecar did not return a PNG.");
  }
  await mkdir(path.dirname(input.outputPath), { recursive: true });
  const partial = `${input.outputPath}.partial`;
  try {
    await writeFile(partial, bytes);
    await rename(partial, input.outputPath);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
  return {
    path: input.outputPath,
    provider: "openvino-local",
    model: response.headers.get("x-image-model") || "unknown",
    license: response.headers.get("x-image-license") || "unknown",
    device: response.headers.get("x-image-device") || "unknown",
    seed: Number(response.headers.get("x-image-seed") || input.seed || 0),
    steps: Number(response.headers.get("x-image-steps") || config.steps),
    elapsedMs: Number(response.headers.get("x-image-elapsed-ms") || 0),
    prompt: input.prompt,
  };
}

/** Stable 31-bit seed for a key, so the same shot or scene repeats its picture. */
export function stableSeed(key: string) {
  let hash = 2166136261;
  for (const char of key) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 2_147_483_647;
}

/** Generation size for an episode aspect ratio. */
export function imageSizeForAspect(aspectRatio: string) {
  if (aspectRatio === "16:9") return { width: 896, height: 512 };
  if (aspectRatio === "1:1") return { width: 512, height: 512 };
  return { width: 512, height: 896 };
}

/** Frees the sidecar's model memory before another heavy step. Best effort. */
export async function unloadLocalImageModel(env: Record<string, string | undefined> = process.env) {
  const config = localImageConfig(env);
  if (!config.enabled) return;
  try {
    await fetch(`${config.baseUrl}/unload`, { method: "POST", signal: AbortSignal.timeout(5000) });
  } catch {
    // Idle unload in the sidecar is the fallback.
  }
}
