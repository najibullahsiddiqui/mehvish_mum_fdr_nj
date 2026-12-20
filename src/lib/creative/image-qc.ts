import path from "node:path";
import { generateLocalImage, img2imgLocal, localImageConfig, type LocalImageResult } from "@/lib/image/local-image";

/** Measurements from the image sidecar's /analyze endpoint. */
export type ImageAnalysis = {
  width: number;
  height: number;
  pixels: {
    meanLuma: number;
    lumaStd: number;
    clippedDark: number;
    clippedBright: number;
    sharpness: number;
    /** Sharpest 1/16 tile at full resolution (absent from older sidecars). */
    maxTileSharpness?: number;
    halvesSimilarityLR: number;
    halvesSimilarityTB: number;
    margins: { top: number; bottom: number; left: number; right: number };
  };
  clip: null | {
    model: string;
    defects: { text: number; panels: number; deformed: number; lowQuality: number; poster: number; stacked: number };
    promptSimilarity?: number;
    referenceSimilarity?: number[];
    labels?: Record<string, number>;
    embedding?: number[];
  };
};

export type ImageVerdict = { accept: boolean; score: number; reasons: string[] };

/**
 * Thresholds were calibrated on this machine's LCM Dreamshaper output (session 3): a poster layout with
 * a white frame and print scored poster 0.95; clean full-bleed frames scored up to 0.81, so poster alone
 * rejects only at 0.9 and otherwise needs a second signal. Weak contrasts (deformed, stacked, low
 * quality) did not separate good from bad frames and only lower the score.
 */
export const IMAGE_LIMITS = {
  minPromptSimilarity: 0.2,
  /** Calibrated on 17 story frames (2026-12-20): a smeared face 5.5 with CLIP lowQuality 0.98; usable frames 6.1 to 15. */
  minTileSharpness: 6,
  lowQualityWithSoft: 0.9,
  posterAlone: 0.9,
  posterWithSignal: 0.7,
  text: 0.5,
  textWithPoster: 0.15,
  panels: 0.6,
  brightMargin: 0.06,
  minLumaStd: 0.035,
  minMeanLuma: 0.05,
  maxMeanLuma: 0.94,
} as const;

export function judgeImage(analysis: ImageAnalysis): ImageVerdict {
  const reasons: string[] = [];
  const p = analysis.pixels;
  const margin = Math.max(p.margins.top, p.margins.bottom, p.margins.left, p.margins.right);
  if (margin >= IMAGE_LIMITS.brightMargin) reasons.push(`printed border or matte: ${(margin * 100).toFixed(0)}% of one side is a flat light band`);
  if (p.lumaStd < IMAGE_LIMITS.minLumaStd) reasons.push(`flat picture: luminance spread ${p.lumaStd}`);
  if (p.meanLuma < IMAGE_LIMITS.minMeanLuma) reasons.push(`almost black: mean luminance ${p.meanLuma}`);
  if (p.meanLuma > IMAGE_LIMITS.maxMeanLuma) reasons.push(`washed out: mean luminance ${p.meanLuma}`);
  let score = 5;
  const clip = analysis.clip;
  if (clip) {
    const d = clip.defects;
    if (d.poster >= IMAGE_LIMITS.posterAlone || (d.poster >= IMAGE_LIMITS.posterWithSignal && (d.text >= IMAGE_LIMITS.textWithPoster || margin >= IMAGE_LIMITS.brightMargin / 2))) {
      reasons.push(`looks like a poster or cover (CLIP poster ${d.poster}, text ${d.text})`);
    }
    if (d.text >= IMAGE_LIMITS.text) reasons.push(`visible writing (CLIP text ${d.text})`);
    if (d.panels >= IMAGE_LIMITS.panels) reasons.push(`split into panels (CLIP panels ${d.panels})`);
    // Two signals must agree: nothing in the frame is in focus, and CLIP reads it as blurry or low quality.
    if (p.maxTileSharpness !== undefined && p.maxTileSharpness < IMAGE_LIMITS.minTileSharpness && d.lowQuality >= IMAGE_LIMITS.lowQualityWithSoft) {
      reasons.push(`out of focus: sharpest region ${p.maxTileSharpness}, CLIP low quality ${d.lowQuality}`);
    }
    const similarity = clip.promptSimilarity ?? 0.25;
    if (similarity < IMAGE_LIMITS.minPromptSimilarity) reasons.push(`does not show the shot (CLIP prompt match ${similarity})`);
    score = similarity * 20 - d.poster * 1.5 - d.text * 3 - d.panels * 2 - d.stacked * 0.5 - d.lowQuality * 0.5 - d.deformed * 0.3;
  }
  score -= reasons.length * 2;
  return { accept: reasons.length === 0, score: Math.round(score * 100) / 100, reasons };
}

export async function analyzeImage(input: { imagePath: string; prompt?: string; referencePaths?: string[]; labels?: string[]; includeEmbedding?: boolean }): Promise<ImageAnalysis> {
  const config = localImageConfig();
  const response = await fetch(`${config.baseUrl}/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image_path: input.imagePath, prompt: input.prompt, reference_paths: input.referencePaths, labels: input.labels, include_embedding: input.includeEmbedding }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new Error(`Image analysis failed (${response.status}): ${(await response.text()).slice(0, 200)}`);
  return (await response.json()) as ImageAnalysis;
}

export type ShotAttempt = { attempt: number; seed: number; prompt: string; path: string; verdict: ImageVerdict; analysis: ImageAnalysis; elapsedMs: number };

/**
 * Generates a shot, measures it and regenerates on a defect: a new seed first, then a simpler prompt.
 * Keeps the best accepted attempt, or the best scoring one flagged with its defects.
 */
export async function generateCheckedShot(input: {
  prompt: string;
  simplePrompt: string;
  /** Text CLIP compares the picture with: what the shot should show, without style words. */
  matchText: string;
  width: number;
  height: number;
  seed: number;
  outputDir: string;
  name: string;
  maxAttempts?: number;
  init?: { imagePath: string; strength: number; everyAttempt?: boolean };
}): Promise<{ chosen: ShotAttempt; attempts: ShotAttempt[]; image: LocalImageResult }> {
  const attempts: ShotAttempt[] = [];
  const results = new Map<number, LocalImageResult>();
  const max = input.maxAttempts ?? 3;
  for (let attempt = 1; attempt <= max; attempt += 1) {
    const prompt = attempt === max && max > 2 ? input.simplePrompt : input.prompt;
    const seed = input.seed + (attempt - 1) * 7919;
    const outputPath = path.join(input.outputDir, `${input.name}-try${attempt}.png`);
    // An anchor picture (img2img) keeps the place and palette consistent; a retry falls back to a fresh picture.
    const image = input.init && (attempt === 1 || input.init.everyAttempt)
      ? await img2imgLocal({ prompt, initImagePath: input.init.imagePath, strength: input.init.strength, width: input.width, height: input.height, seed, outputPath })
      : await generateLocalImage({ prompt, width: input.width, height: input.height, seed, outputPath });
    const analysis = await analyzeImage({ imagePath: image.path, prompt: input.matchText, includeEmbedding: true });
    const verdict = judgeImage(analysis);
    attempts.push({ attempt, seed, prompt, path: image.path, verdict, analysis, elapsedMs: image.elapsedMs });
    results.set(attempt, image);
    if (verdict.accept) break;
  }
  const accepted = attempts.filter((item) => item.verdict.accept);
  const chosen = (accepted.length ? accepted : attempts).sort((a, b) => b.verdict.score - a.verdict.score)[0]!;
  return { chosen, attempts: attempts.sort((a, b) => a.attempt - b.attempt), image: results.get(chosen.attempt)! };
}

export function cosine(a: number[] | undefined, b: number[] | undefined) {
  if (!a || !b || a.length !== b.length) return null;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let index = 0; index < a.length; index += 1) {
    dot += a[index]! * b[index]!;
    na += a[index]! * a[index]!;
    nb += b[index]! * b[index]!;
  }
  return Math.round((dot / Math.sqrt(na * nb)) * 1000) / 1000;
}
