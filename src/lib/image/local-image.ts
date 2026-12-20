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

/**
 * Positive words only. The image model's text encoder has no negation: "no text, no logo" pulls text and
 * logos INTO the picture, and "editorial illustration" invites poster layouts (both seen in session 3).
 */
const STYLE = "cinematic film still, dramatic lighting, rich colour, shallow depth of field, one clear subject, full frame";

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
/**
 * Camera language by story role, so the pictures read as a sequence: a bold hook, an establishing
 * shot, alternating medium and detail shots through the body, and a warm wide close.
 */
export function sceneShotLanguage(index: number, count: number) {
  if (index === 0) return "dramatic close-up, bold centered composition, high contrast";
  if (index === 1) return "establishing wide shot, sense of place";
  if (index === count - 1) return "warm inviting wide shot, hopeful soft light";
  return index % 2 === 0 ? "detail close-up, shallow depth of field" : "medium shot, clear subject";
}

export function buildScenePrompt(input: { narration: string; visualNote?: string | null; topic?: string | null; shot?: string | null }) {
  const subject = cleanPromptText(input.visualNote?.trim() || input.narration)
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .slice(0, 40)
    .join(" ");
  const topic = input.topic ? cleanPromptText(input.topic).slice(0, 80) : "";
  const parts = [subject, input.shot?.trim() ?? "", topic && !subject.toLowerCase().includes(topic.toLowerCase()) ? `theme: ${topic}` : "", STYLE];
  return parts.filter(Boolean).join(", ").slice(0, 600);
}

/** Generation size for a frame: SD 1.5 class models work best near 512 on the short side. */
export function imageSizeForFrame(width: number, height: number) {
  const portrait = height >= width;
  const long = Math.min(896, Math.round((512 * Math.max(width, height)) / Math.min(width, height) / 8) * 8);
  return portrait ? { width: 512, height: long } : { width: long, height: 512 };
}

async function postForPng(url: string, body: unknown, timeoutMs: number) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Local image sidecar failed (${response.status}). ${detail.slice(0, 200)}`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength < 1024 || bytes.subarray(1, 4).toString("ascii") !== "PNG") {
    throw new Error("Local image sidecar did not return a PNG.");
  }
  return { bytes, headers: response.headers };
}

async function writePngAtomically(outputPath: string, bytes: Buffer) {
  await mkdir(path.dirname(outputPath), { recursive: true });
  const partial = `${outputPath}.partial`;
  try {
    await writeFile(partial, bytes);
    await rename(partial, outputPath);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
}

function resultFromHeaders(headers: Headers, outputPath: string, prompt: string, fallbackSeed: number | undefined, fallbackSteps: number): LocalImageResult {
  return {
    path: outputPath,
    provider: "openvino-local",
    model: headers.get("x-image-model") || "unknown",
    license: headers.get("x-image-license") || "unknown",
    device: headers.get("x-image-device") || "unknown",
    seed: Number(headers.get("x-image-seed") || fallbackSeed || 0),
    steps: Number(headers.get("x-image-steps") || fallbackSteps),
    elapsedMs: Number(headers.get("x-image-elapsed-ms") || 0),
    prompt,
  };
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
  const { bytes, headers } = await postForPng(
    `${config.baseUrl}/generate`,
    { prompt: input.prompt, width: input.width, height: input.height, steps: config.steps, seed: input.seed },
    config.timeoutMs,
  );
  await writePngAtomically(input.outputPath, bytes);
  return resultFromHeaders(headers, input.outputPath, input.prompt, input.seed, config.steps);
}

/**
 * Re-renders an existing picture toward a prompt. Lower strength keeps more of the init image,
 * which is how reference identity carries into a keyframe.
 */
export async function img2imgLocal(input: {
  prompt: string;
  initImagePath: string;
  strength: number;
  width: number;
  height: number;
  seed?: number;
  steps?: number;
  outputPath: string;
  env?: Record<string, string | undefined>;
}): Promise<LocalImageResult & { strength: number }> {
  const config = localImageConfig(input.env);
  if (!config.enabled) throw new Error("Local image generation is disabled.");
  const steps = input.steps ?? 8;
  const { bytes, headers } = await postForPng(
    `${config.baseUrl}/img2img`,
    { prompt: input.prompt, init_image_path: input.initImagePath, strength: input.strength, width: input.width, height: input.height, steps, seed: input.seed },
    config.timeoutMs,
  );
  await writePngAtomically(input.outputPath, bytes);
  return { ...resultFromHeaders(headers, input.outputPath, input.prompt, input.seed, steps), strength: Number(headers.get("x-image-strength") || input.strength) };
}

export type CompositeLayer = { imagePath: string; centerX: number; bottomY: number; heightFrac: number; flip?: boolean };

/** Places character cutouts from reference sheets on a background. No model runs for this step. */
export async function compositeLocal(input: {
  backgroundPath: string;
  layers: CompositeLayer[];
  width: number;
  height: number;
  outputPath: string;
  env?: Record<string, string | undefined>;
}) {
  const config = localImageConfig(input.env);
  if (!config.enabled) throw new Error("Local image generation is disabled.");
  const { bytes } = await postForPng(
    `${config.baseUrl}/composite`,
    {
      background_path: input.backgroundPath,
      width: input.width,
      height: input.height,
      layers: input.layers.map((layer) => ({
        image_path: layer.imagePath,
        center_x: layer.centerX,
        bottom_y: layer.bottomY,
        height_frac: layer.heightFrac,
        flip: layer.flip ?? false,
      })),
    },
    60_000,
  );
  await writePngAtomically(input.outputPath, bytes);
  return { path: input.outputPath };
}

/** Where each character stands in a shot. One character is centred; two face each other. */
export function characterLayout(count: number): Array<{ centerX: number; bottomY: number; heightFrac: number; flip: boolean }> {
  if (count <= 1) return [{ centerX: 0.5, bottomY: 0.97, heightFrac: 0.62, flip: false }];
  if (count === 2) {
    return [
      { centerX: 0.29, bottomY: 0.97, heightFrac: 0.56, flip: false },
      { centerX: 0.71, bottomY: 0.97, heightFrac: 0.56, flip: true },
    ];
  }
  const total = Math.min(4, count);
  return Array.from({ length: total }, (_, index) => ({
    centerX: (index + 1) / (total + 1),
    bottomY: 0.97,
    heightFrac: 0.48,
    flip: index >= total / 2,
  }));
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
