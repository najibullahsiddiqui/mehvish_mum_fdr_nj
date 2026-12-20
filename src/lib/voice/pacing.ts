/**
 * Adaptive narration pacing. Speech is measured per scene after synthesis; only scenes that run
 * faster than a readable caption pace are re-voiced, and only as slow as needed. Hooks may run a
 * little faster than body scenes. Speed is never pushed below a floor that starts to sound sluggish.
 */

export const PACING = {
  /** Readable karaoke pace for body scenes, in visible characters per second. */
  bodyTargetCps: 15.5,
  /** Hooks carry energy, so they may run slightly faster. */
  hookTargetCps: 16.5,
  /** Below this the voice starts to sound dragged. */
  minSpeed: 0.85,
  /** Ignore overshoot smaller than this. */
  toleranceCps: 0.4,
} as const;

/** Visible characters per second, matching how caption reading speed is measured. */
export function speechRateCps(text: string, durationSec: number) {
  const visible = text.replace(/\s+/g, "").length;
  return durationSec > 0 ? visible / durationSec : 0;
}

export function targetCpsForScene(index: number) {
  return index === 0 ? PACING.hookTargetCps : PACING.bodyTargetCps;
}

/**
 * Returns the speed to re-voice a scene at, or null when its measured pace is already readable.
 * Rate scales roughly linearly with speed, so the new speed is the ratio of target to measured pace.
 */
export function adaptiveSpeed(input: { measuredCps: number; currentSpeed: number; targetCps: number; minSpeed?: number }) {
  const floor = input.minSpeed ?? PACING.minSpeed;
  if (!(input.measuredCps > input.targetCps + PACING.toleranceCps)) return null;
  if (input.currentSpeed <= floor) return null;
  const next = input.currentSpeed * (input.targetCps / input.measuredCps);
  return Math.round(Math.max(floor, Math.min(input.currentSpeed, next)) * 100) / 100;
}

export type ScenePacing = {
  scene: number;
  targetCps: number;
  initialCps: number;
  finalCps: number;
  speed: number;
  revoiced: boolean;
};

/** Caption line limits per format. Landscape frames carry wider lines. */
export function captionLimitsForFormat(format: "short" | "long") {
  return format === "long" ? { maxWords: 8, maxChars: 42, maxHoldMs: 700 } : { maxWords: 6, maxChars: 28, maxHoldMs: 600 };
}
