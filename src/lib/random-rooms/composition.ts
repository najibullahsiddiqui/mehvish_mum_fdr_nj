export const COMPOSITION_PRESETS = {
  ots: { framing: "over-shoulder", movement: "static" },
  two_shot: { framing: "two-shot", movement: "static" },
  insert: { framing: "insert", movement: "static" },
  reaction: { framing: "close-up", movement: "slow-push" },
} as const;

export function compositionForShot(index: number) {
  const keys = Object.keys(COMPOSITION_PRESETS) as Array<keyof typeof COMPOSITION_PRESETS>;
  return COMPOSITION_PRESETS[keys[index % keys.length]!];
}
