import type { HookScore } from "@/lib/creative/hooks";
import type { CaptionReport } from "@/lib/creative/captions";
import type { ImageVerdict } from "@/lib/creative/image-qc";
import { words, type CreativeScript, type ScriptIssue } from "@/lib/creative/script-check";
import type { ContentStyle, Emotion } from "@/lib/creative/styles";

/**
 * Creative quality gate, separate from technical QC (loudness, black, silence, freeze, playback).
 * It scores craft from measurements of the actual production, each score with the evidence behind
 * it, and names a targeted correction for every failed check. It never predicts views or virality.
 */

export const CREATIVE_DISCLAIMER = "Craft scores from measurements of this production. They are not a prediction of views, retention or virality.";

export const CRITERIA = [
  "firstThreeSeconds",
  "hookAndVisualRelevance",
  "narrativeCoherence",
  "visualDefectsAndConsistency",
  "pacingAndVariety",
  "captionReadability",
  "narration",
  "emotionalEngagement",
  "endingAndPayoff",
] as const;
export type Criterion = (typeof CRITERIA)[number];

export type CorrectionAction =
  | { action: "regenerate-shots"; shotIds: string[] }
  /** Re-plan these shots at another size and angle: they look too much like the shot before. */
  | { action: "vary-shots"; shotIds: string[] }
  | { action: "rewrite-beat"; role: string; reason: string }
  | { action: "revoice-beat"; role: string; speed: number }
  | { action: "recut"; maxShotSec: number }
  | { action: "rechunk-captions"; maxWordsPerLine: number }
  | { action: "none"; reason: string };

export type CriterionResult = { criterion: Criterion; score: number; pass: boolean; evidence: string[]; correction?: CorrectionAction };

export type GateShot = {
  id: string;
  beatRole: string;
  type: string;
  camera: string;
  startSec: number;
  durationSec: number;
  verdict: ImageVerdict | null;
  promptSimilarity: number | null;
  parallax: boolean;
  /** CLIP similarity to the environment anchor, for shots in the main setting. */
  anchorSimilarity: number | null;
  kind: "image" | "video";
  /** CLIP image embedding of the picture, to measure how alike neighbouring shots look. */
  embedding?: number[];
};

export type GateBeat = { role: string; emotion: Emotion; voiceStartSec: number; voiceEndSec: number; cps: number; speed: number; speaker?: string };

export type GateEvidence = {
  style: ContentStyle;
  script: CreativeScript;
  scriptIssues: ScriptIssue[];
  hook: HookScore | null;
  beats: GateBeat[];
  shots: GateShot[];
  captions: CaptionReport;
  captionTiming: "measured" | "approximate";
  transitions: Array<{ atSec: number; style: string }>;
  sfx: Array<{ kind: string; atSec: number }>;
  musicMoods: Array<{ atSec: number; mood: string }>;
  totalSec: number;
  /** Capabilities the edit applied (from the EDL executor). */
  applied: string[];
};

const PASS = 3;
/** Neighbouring pictures this alike (CLIP ViT-B/32 image cosine) read as the same shot again. */
// Calibrated 2026-12-20 on the first story run: frames judged by eye as near repeats
// (same frontal portrait, same tunnel) scored 0.80 to 0.89; the one clearly different
// pair scored 0.62. Same-character consistency keeps neighbours fairly high anyway.
export const LOOKALIKE = 0.87;
export const LOOKALIKE_MEAN = 0.8;

function cosineOf(a: number[], b: number[]) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let index = 0; index < Math.min(a.length, b.length); index += 1) {
    dot += a[index]! * b[index]!;
    na += a[index]! * a[index]!;
    nb += b[index]! * b[index]!;
  }
  return Math.round((dot / Math.sqrt(na * nb || 1)) * 1000) / 1000;
}
const clamp = (value: number) => Math.max(0, Math.min(5, Math.round(value * 10) / 10));
const fmt = (value: number, digits = 1) => value.toFixed(digits);

function result(criterion: Criterion, score: number, evidence: string[], correction?: CorrectionAction): CriterionResult {
  const s = clamp(score);
  return { criterion, score: s, pass: s >= PASS, evidence, correction: s >= PASS ? undefined : correction };
}

export function evaluateCreativeGate(e: GateEvidence) {
  const results: CriterionResult[] = [];
  const hookBeat = e.beats.find((beat) => beat.role === "hook");
  const firstShots = e.shots.filter((shot) => shot.startSec < 3);

  // 1. First three seconds.
  {
    const evidence: string[] = [];
    let score = 0;
    const voiceStart = hookBeat?.voiceStartSec ?? 99;
    if (voiceStart <= 0.5) score += 1.5;
    evidence.push(`voice starts at ${fmt(voiceStart, 2)} s (target 0.5 s or less)`);
    const hookEnd = hookBeat?.voiceEndSec ?? 99;
    if (hookEnd <= 5) score += 1;
    evidence.push(`hook line finishes at ${fmt(hookEnd)} s`);
    const moving = firstShots.some((shot) => shot.camera !== "static") || e.applied.includes("punch-zoom");
    if (moving) score += 0.5;
    evidence.push(moving ? `camera moves from the first frame (${firstShots.map((shot) => shot.camera).join(", ")})` : "first shot is static");
    const opener = firstShots[0];
    const sim = opener?.promptSimilarity ?? null;
    if (opener?.verdict?.accept) score += 1;
    evidence.push(opener ? `opening picture ${opener.verdict?.accept ? "passed" : `failed: ${opener.verdict?.reasons.join("; ")}`}${sim !== null ? `, matches its shot at CLIP ${sim}` : ""}` : "no opening picture");
    if ((e.hook?.score ?? 0) >= 6) score += 1;
    evidence.push(`hook craft score ${e.hook?.score ?? "n/a"}/10`);
    results.push(result("firstThreeSeconds", score, evidence, opener && !opener.verdict?.accept ? { action: "regenerate-shots", shotIds: [opener.id] } : { action: "rewrite-beat", role: "hook", reason: "The opening needs a faster, sharper line." }));
  }

  // 2. Hook and visual relevance.
  {
    const evidence: string[] = [...(e.hook?.evidence ?? []).map((item) => `hook: ${item}`)];
    const sims = e.shots.map((shot) => shot.promptSimilarity).filter((value): value is number => value !== null);
    const mean = sims.length ? sims.reduce((a, b) => a + b, 0) / sims.length : 0;
    const weak = e.shots.filter((shot) => shot.promptSimilarity !== null && shot.promptSimilarity < 0.22);
    evidence.push(`pictures match their shot descriptions at mean CLIP ${fmt(mean, 3)} (0.25 and up is a clear match for this model)`);
    if (weak.length) evidence.push(`weak matches: ${weak.map((shot) => `${shot.id} ${shot.promptSimilarity}`).join(", ")}`);
    const score = ((e.hook?.score ?? 0) / 10) * 2.5 + Math.min(2.5, Math.max(0, (mean - 0.18) / 0.1) * 2.5) - weak.length * 0.3;
    results.push(result("hookAndVisualRelevance", score, evidence, weak.length ? { action: "regenerate-shots", shotIds: weak.map((shot) => shot.id) } : { action: "rewrite-beat", role: "hook", reason: "Hook is not specific or relevant enough." }));
  }

  // 3. Narrative coherence.
  {
    const evidence: string[] = [];
    const expected = e.style.beats.map((beat) => beat.role);
    const present = e.script.beats.map((beat) => beat.role);
    const missing = expected.filter((role) => !present.includes(role));
    evidence.push(missing.length ? `missing beats: ${missing.join(", ")}` : `all ${expected.length} story beats present in order (${expected.join(" > ")})`);
    const blocking = e.scriptIssues.filter((issue) => issue.severity === "block");
    const fixes = e.scriptIssues.filter((issue) => issue.severity === "fix");
    for (const issue of [...blocking, ...fixes].slice(0, 6)) evidence.push(`${issue.severity}: ${issue.code} in ${issue.beat}: "${issue.evidence}"`);
    if (!blocking.length && !fixes.length) evidence.push("script validation passed (no incomplete sentences, greetings, filler, CTAs, unsafe advice or unsupported claims found)");
    const score = 5 - missing.length * 1.5 - blocking.length * 5 - fixes.length * 0.7;
    const target = fixes[0] ?? blocking[0];
    results.push(result("narrativeCoherence", score, evidence, target?.beat && target.beat !== "script" ? { action: "rewrite-beat", role: target.beat, reason: target.fix } : { action: "none", reason: "Rewrite the script structure." }));
  }

  // 4. Visual defects and consistency.
  {
    const evidence: string[] = [];
    const images = e.shots.filter((shot) => shot.kind === "image");
    const rejected = images.filter((shot) => shot.verdict && !shot.verdict.accept);
    evidence.push(`${images.length - rejected.length}/${images.length} pictures passed the defect checks (border, poster, text, panels, flat, exposure, prompt match)`);
    for (const shot of rejected.slice(0, 5)) evidence.push(`${shot.id}: ${shot.verdict!.reasons.join("; ")}`);
    const anchored = images.map((shot) => shot.anchorSimilarity).filter((value): value is number => value !== null);
    const consistency = anchored.length ? anchored.reduce((a, b) => a + b, 0) / anchored.length : null;
    if (consistency !== null) evidence.push(`same-setting shots resemble the setting anchor at mean CLIP ${fmt(consistency, 3)} across ${anchored.length} shots`);
    if (e.applied.some((item) => item.startsWith("grade:"))) evidence.push(`one colour grade over every shot (${e.applied.find((item) => item.startsWith("grade:"))})`);
    const score = 5 * ((images.length - rejected.length) / Math.max(1, images.length)) - (consistency !== null && consistency < 0.7 ? 1 : 0);
    results.push(result("visualDefectsAndConsistency", score, evidence, { action: "regenerate-shots", shotIds: rejected.map((shot) => shot.id) }));
  }

  // 5. Editing pace and variety.
  {
    const evidence: string[] = [];
    const durations = e.shots.map((shot) => shot.durationSec);
    const mean = durations.reduce((a, b) => a + b, 0) / Math.max(1, durations.length);
    const longest = Math.max(0, ...durations);
    const cameras = new Set(e.shots.map((shot) => shot.camera));
    const types = new Set(e.shots.map((shot) => shot.type));
    const parallax = e.shots.filter((shot) => shot.parallax).length;
    // Look at the pictures, not the labels: CLIP similarity between each picture and the previous different one.
    const distinct = e.shots.filter((shot, index) => shot.embedding && (index === 0 || shot.id.replace(/t$/, "") !== e.shots[index - 1]!.id.replace(/t$/, "")));
    const pairs = distinct.slice(1).map((shot, index) => ({ id: shot.id.replace(/t$/, ""), sim: cosineOf(shot.embedding!, distinct[index]!.embedding!) }));
    const lookAlike = pairs.filter((pair) => pair.sim >= LOOKALIKE);
    const meanSim = pairs.length ? pairs.reduce((sum, pair) => sum + pair.sim, 0) / pairs.length : null;
    if (meanSim !== null) evidence.push(`neighbouring pictures look alike at mean CLIP ${fmt(meanSim, 3)}; ${lookAlike.length} of ${pairs.length} pairs at ${LOOKALIKE} or more (near repeats)`);
    const cutsPer10 = (e.shots.length - 1) / Math.max(1, e.totalSec / 10);
    evidence.push(`${e.shots.length} shots, mean ${fmt(mean)} s, longest ${fmt(longest)} s, ${fmt(cutsPer10)} cuts per 10 s`);
    evidence.push(`${cameras.size} camera moves (${[...cameras].join(", ")}), ${types.size} shot sizes (${[...types].join(", ")}), ${parallax} parallax shots`);
    evidence.push(`${e.transitions.length} styled transitions (${[...new Set(e.transitions.map((t) => t.style))].join(", ") || "none"}), the rest hard cuts`);
    let score = 0;
    if (mean >= 1.4 && mean <= 4.5) score += 1.5;
    if (longest <= e.style.editing.maxShotSec + 1.5) score += 1;
    score += Math.min(1, cameras.size / 4);
    score += Math.min(1, types.size / 3);
    if (parallax > 0) score += 0.5;
    score -= Math.min(2.5, (lookAlike.length / Math.max(1, pairs.length)) * 5);
    if (meanSim !== null && meanSim > LOOKALIKE_MEAN) score -= Math.min(1, (meanSim - LOOKALIKE_MEAN) * 10);
    results.push(result("pacingAndVariety", score, evidence, lookAlike.length ? { action: "vary-shots", shotIds: lookAlike.map((pair) => pair.id) } : { action: "recut", maxShotSec: Math.max(2.4, e.style.editing.maxShotSec - 0.8) }));
  }

  // 6. Caption readability.
  {
    const c = e.captions;
    const evidence = [
      `${c.lines} lines, at most ${c.maxWordsPerLine} words and ${c.maxCharsPerLine} characters per line`,
      `fastest line ${c.maxCps} characters per second (cap 17), ${c.linesOverCps} lines over`,
      `shortest line on screen ${c.minLineMs} ms; ${c.emphasized} emphasized words; block centred at ${Math.round(c.centerY * 100)}% height, clear of app buttons`,
      `timing ${e.captionTiming}`,
    ];
    let score = 5;
    score -= Math.min(2.5, c.linesOverCps * 0.5);
    if (c.maxWordsPerLine > e.style.captions.maxWordsPerLine + 1) score -= 1;
    if (c.minLineMs < 350) score -= 1;
    if (e.captionTiming !== "measured") score -= 1;
    // Reading speed over a window is set by how fast the words are spoken; shorter lines cannot fix it.
    // Slow the beat holding most of the fast windows; rechunk only when lines are too long or too brief.
    const fastBeats = new Map<GateBeat, number>();
    for (const at of c.fastAtSec ?? []) {
      const beat = e.beats.find((item) => at >= item.voiceStartSec - 0.2 && at <= item.voiceEndSec);
      if (beat) fastBeats.set(beat, (fastBeats.get(beat) ?? 0) + 1);
    }
    const slowest = [...fastBeats.entries()].sort((a, b) => b[1] - a[1])[0];
    if (slowest) evidence.push(`fast windows by beat: ${[...fastBeats.entries()].map(([beat, count]) => `${beat.role} ${count}`).join(", ")}`);
    const fix: CorrectionAction = slowest && slowest[0].speed > 0.86
      ? { action: "revoice-beat", role: slowest[0].role, speed: Math.max(0.85, Math.round(slowest[0].speed * Math.min(0.95, 17 / Math.max(17.1, c.maxCps)) * 100) / 100) }
      : { action: "rechunk-captions", maxWordsPerLine: Math.max(2, e.style.captions.maxWordsPerLine - 1) };
    results.push(result("captionReadability", score, evidence, fix));
  }

  // 7. Narration.
  {
    const evidence: string[] = [];
    const fast = e.beats.filter((beat) => beat.cps > 17);
    const speeds = new Set(e.beats.map((beat) => beat.speed.toFixed(2)));
    evidence.push(`spoken pace per beat: ${e.beats.map((beat) => `${beat.role} ${fmt(beat.cps)}`).join(", ")} characters per second`);
    evidence.push(`delivery speed changes with the beat: ${[...speeds].join(", ")}`);
    const payoff = e.beats.find((beat) => beat.role === "payoff");
    const before = payoff ? e.beats[e.beats.indexOf(payoff) - 1] : undefined;
    const pause = payoff && before ? payoff.voiceStartSec - before.voiceEndSec : 0;
    evidence.push(`pause before the payoff ${fmt(pause, 2)} s`);
    let score = 5 - fast.length * 0.8;
    if (speeds.size < 2) score -= 0.5;
    if (pause < 0.3) score -= 0.5;
    const worst = [...fast].sort((a, b) => b.cps - a.cps)[0];
    results.push(result("narration", score, evidence, worst ? { action: "revoice-beat", role: worst.role, speed: Math.max(0.85, worst.speed * (16 / worst.cps)) } : { action: "none", reason: "Narration needs a human listen." }));
  }

  // 8. Emotional engagement (structure of the feeling, not a feeling score).
  {
    const evidence: string[] = [];
    const emotions = new Set(e.beats.map((beat) => beat.emotion));
    evidence.push(`emotional arc: ${e.beats.map((beat) => beat.emotion).join(" > ")}`);
    const moods = new Set(e.musicMoods.map((mood) => mood.mood));
    evidence.push(`music follows the arc through ${moods.size} moods (${[...moods].join(", ")})`);
    const stakes = e.beats.find((beat) => beat.role === "stakes");
    const payoff = e.beats.find((beat) => beat.role === "payoff");
    const sfxNear = (sec: number | undefined, kinds: string[]) => sec !== undefined && e.sfx.some((effect) => kinds.includes(effect.kind) && Math.abs(effect.atSec - sec) < 1.5);
    const stakesHit = sfxNear(stakes?.voiceStartSec, ["boom", "impact"]);
    const payoffHit = sfxNear(payoff?.voiceStartSec, ["riser", "impact", "pop"]);
    evidence.push(`sound marks the stakes: ${stakesHit ? "yes" : "no"}; builds into the payoff: ${payoffHit ? "yes" : "no"}`);
    let score = Math.min(2, emotions.size / 2) + Math.min(1.5, moods.size / 2) + (stakesHit || !stakes ? 0.75 : 0) + (payoffHit ? 0.75 : 0);
    if (e.style.id === "comedy-sketch" && e.sfx.some((effect) => effect.kind === "pop")) score += 0.5;
    results.push(result("emotionalEngagement", score, evidence, { action: "none", reason: "Arc is flat: rewrite the turn beat with a stronger reversal." }));
  }

  // 9. Ending and payoff.
  {
    const evidence: string[] = [];
    const payoff = e.script.beats.find((beat) => beat.role === "payoff");
    const hook = e.script.beats.find((beat) => beat.role === "hook");
    const last = e.script.beats[e.script.beats.length - 1];
    let score = 0;
    if (payoff) {
      score += 1.5;
      const hookWords = new Set(words(hook?.narration.toLowerCase().replace(/[^a-z0-9\s']/g, "") ?? "").filter((word) => word.length > 3));
      const callback = words(payoff.narration.toLowerCase().replace(/[^a-z0-9\s']/g, "")).filter((word) => hookWords.has(word));
      if (callback.length || e.style.id === "comedy-sketch") score += 1.5;
      evidence.push(callback.length ? `payoff calls back to the hook ("${[...new Set(callback)].join(", ")}")` : "payoff does not reuse the hook's words");
    } else evidence.push("no payoff beat");
    const cta = e.scriptIssues.some((issue) => issue.code === "irrelevant_cta");
    if (!cta) score += 0.5;
    evidence.push(cta ? "ends with a call to action" : "no call to action");
    const lastBeat = e.beats[e.beats.length - 1];
    const tail = lastBeat ? e.totalSec - lastBeat.voiceEndSec : 0;
    if (tail >= 0.8 && tail <= 3) score += 1;
    evidence.push(`picture and music hold ${fmt(tail)} s after the last word`);
    if (last && ["relief", "warmth", "humor"].includes(last.emotion)) score += 0.5;
    evidence.push(`ends on ${last?.emotion ?? "n/a"}`);
    results.push(result("endingAndPayoff", score, evidence, { action: "rewrite-beat", role: "payoff", reason: "Answer the hook explicitly, reusing its key word, with a concrete final image." }));
  }

  const failed = results.filter((item) => !item.pass);
  const blocked = e.scriptIssues.some((issue) => issue.severity === "block");
  return {
    disclaimer: CREATIVE_DISCLAIMER,
    pass: failed.length === 0 && !blocked,
    blocked,
    overall: Math.round((results.reduce((sum, item) => sum + item.score, 0) / results.length) * 10) / 10,
    results,
    corrections: failed.map((item) => item.correction).filter((item): item is CorrectionAction => Boolean(item) && item!.action !== "none"),
  };
}

export type CreativeGateReport = ReturnType<typeof evaluateCreativeGate>;
