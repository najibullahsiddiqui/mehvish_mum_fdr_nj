/** Script formats. A format fixes the order of beats and the allowed length. */
export const FORMATS = {
  wage: { label: "What did a day's pay buy?", beats: ["hook", "question", "work", "pay", "prices", "squeeze", "twist", "payoff"], minSec: 360, maxSec: 720 },
  "day-in-life": { label: "A day in the life", beats: ["hook", "question", "morning", "work", "money", "evening", "payoff"], minSec: 360, maxSec: 720 },
  "how-did-they": { label: "How did people manage without it?", beats: ["hook", "question", "problem", "method", "cost", "limits", "payoff"], minSec: 360, maxSec: 720 },
  "myth-check": { label: "Is it true?", beats: ["hook", "myth", "evidence", "verdict", "nuance", "payoff"], minSec: 240, maxSec: 720 },
  short: { label: "Short: one question, one answer", beats: ["hook", "answer", "payoff"], minSec: 10, maxSec: 60 },
  /** Engine tests and style samples. No beats and no length limit. */
  sample: { label: "Sample", beats: [], minSec: 0, maxSec: Infinity },
} as const;

export type FormatId = keyof typeof FORMATS;

/** Kokoro am_michael at speed 0.95, measured on a 39 scene Rome render. */
export const WORDS_PER_SEC = 2.9;
/** The reading speed WORDS_PER_SEC was measured at. */
export const BASE_SPEED = 0.95;
export const SCENE_TAIL_SEC = 0.35;
export const MAX_HOOK_WORDS = 25;
export const MAX_SHORT_SEC = 60;
