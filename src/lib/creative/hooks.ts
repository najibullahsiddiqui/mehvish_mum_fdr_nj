import { incompleteSentence, words } from "@/lib/creative/script-check";

export type HookScore = { hook: string; score: number; evidence: string[] };

const CURIOSITY = /\?|\b(why|how|what|until|but|except|instead|nobody|no one|the reason|secret|wrong|turns out|only one|never)\b/i;
const STAKES = /\b(lose|lost|risk|danger|before|last|only|dark|cold|freez|alone|trapped|minutes?|hours?|tonight|deadline|fail|broke|gone|missing)\w*/i;
const CONCRETE = /\b(\d+|one|two|three|midnight|dawn|[A-Z][a-z]{2,})\b/;
const BAD_OPEN = /^\s*(hi|hello|hey|welcome|today|in this video|so,|did you know)\b/i;
const HYPE = /\b(you won'?t believe|shocking|insane|mind[- ]blowing|crazy)\b/i;

/**
 * Scores a hook line 0 to 10 by rules a viewer feels in the first seconds: a complete sentence,
 * short enough to land in about three seconds, an open question, stakes, a concrete detail, and
 * relevance to the topic. Every point comes with the reason, so the pick can be audited.
 * This rates craft, not reach: it does not predict views.
 */
export function scoreHook(hook: string, context: { topicWords: string[] }): HookScore {
  const evidence: string[] = [];
  let score = 0;
  const count = words(hook).length;
  if (incompleteSentence(hook)) evidence.push("-3 incomplete sentence");
  else {
    score += 2;
    evidence.push("+2 complete sentence");
  }
  if (count >= 6 && count <= 14) {
    score += 2;
    evidence.push(`+2 ${count} words lands in about ${Math.round(count / 2.6)} s`);
  } else if (count <= 18) {
    score += 1;
    evidence.push(`+1 ${count} words`);
  } else evidence.push(`0 ${count} words is too long for the first three seconds`);
  if (CURIOSITY.test(hook)) {
    score += 2;
    evidence.push(`+2 open loop ("${hook.match(CURIOSITY)![0]}")`);
  }
  if (STAKES.test(hook)) {
    score += 1.5;
    evidence.push(`+1.5 stakes ("${hook.match(STAKES)![0]}")`);
  }
  if (CONCRETE.test(hook.slice(1))) {
    score += 1;
    evidence.push(`+1 concrete detail ("${hook.slice(1).match(CONCRETE)![0]}")`);
  }
  const lower = hook.toLowerCase();
  const related = context.topicWords.filter((word) => word.length > 3 && lower.includes(word.toLowerCase()));
  if (related.length) {
    score += 1.5;
    evidence.push(`+1.5 on topic (${related.slice(0, 3).join(", ")})`);
  }
  if (BAD_OPEN.test(hook)) {
    score -= 3;
    evidence.push(`-3 weak opener ("${hook.match(BAD_OPEN)![0].trim()}")`);
  }
  if (HYPE.test(hook)) {
    score -= 2;
    evidence.push(`-2 hype instead of detail ("${hook.match(HYPE)![0]}")`);
  }
  if (incompleteSentence(hook)) score -= 3;
  return { hook: hook.trim(), score: Math.max(0, Math.min(10, Math.round(score * 10) / 10)), evidence };
}

export function topicWords(topic: string) {
  return words(topic.replace(/[^\p{L}\p{N}\s']/gu, " ")).filter((word) => word.length > 3);
}

/** Ranks hook candidates, best first; duplicates (case-insensitive) are dropped. */
export function rankHooks(candidates: string[], topic: string): HookScore[] {
  const seen = new Set<string>();
  const context = { topicWords: topicWords(topic) };
  return candidates
    .map((hook) => hook.replace(/\s+/g, " ").trim())
    .filter((hook) => hook && !seen.has(hook.toLowerCase()) && seen.add(hook.toLowerCase()))
    .map((hook) => scoreHook(hook, context))
    .sort((a, b) => b.score - a.score);
}
