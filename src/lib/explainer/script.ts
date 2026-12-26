/**
 * Scene script for code-drawn explainer videos. The script is written outside the app (by a person or
 * a strong model), and this module decides whether it may be produced: every figure needs a source and
 * no line may be repeated.
 */
import { z } from "zod";
import { BASE_SPEED, FORMATS, MAX_HOOK_WORDS, MAX_SHORT_SEC, SCENE_TAIL_SEC, WORDS_PER_SEC, type FormatId } from "@/lib/explainer/formats";

const element = z.object({
  type: z.enum(["man", "column", "temple", "bed", "stall", "coins", "cup", "sack", "label", "tally",
    "woman", "house", "table", "bread", "amphora", "scroll", "arrow", "sun", "tree", "crowd", "lamp", "balance", "cross", "check", "fire"]),
  x: z.number().min(0).max(1920),
  y: z.number().min(0).max(1080).optional(),
  scale: z.number().positive().max(4).optional(),
  /** Appears at this fraction of the scene. */
  at: z.number().min(0).max(1).optional(),
  text: z.string().max(60).optional(),
  count: z.number().int().min(1).max(16).optional(),
  mood: z.enum(["happy", "flat", "sad"]).optional(),
  pose: z.enum(["stand", "raise", "walk", "sleep"]).optional(),
  color: z.enum(["red", "blue", "green", "white", "brown"]).optional(),
  size: z.number().int().min(30).max(160).optional(),
});

const background = z.enum(["night", "dawn", "day", "dusk", "parchment"]);
const formatIds = Object.keys(FORMATS) as [FormatId, ...FormatId[]];

export const explainerScriptSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1).max(100),
  voice: z.string().default("am_michael"),
  /** Kokoro reading speed; lower is slower. */
  speed: z.number().min(0.7).max(1.2).default(BASE_SPEED),
  /** Silence after each scene, in seconds. */
  pause: z.number().min(0.1).max(1.5).default(SCENE_TAIL_SEC),
  /** Respellings for words the voice gets wrong, keyed by the written word or phrase. */
  say: z.record(z.string().min(1), z.string().min(1)).default({}),
  format: z.enum(formatIds).default("sample"),
  titleOptions: z.array(z.string().max(100)).default([]),
  tags: z.array(z.string().max(40)).default([]),
  thumbnail: z.object({ background, elements: z.array(element).min(1) }).optional(),
  /** A vertical cut made from scenes of this script. */
  short: z.object({ title: z.string().min(1).max(100), scenes: z.array(z.string()).min(1) }).optional(),
  sources: z.array(z.object({ id: z.string(), title: z.string(), url: z.url(), note: z.string() })),
  scenes: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9-]+$/),
        narration: z.string().min(1).max(400),
        sources: z.array(z.string()).default([]),
        background,
        beat: z.string().optional(),
        /** Starts a YouTube chapter with this title. */
        chapter: z.string().max(60).optional(),
        camera: z.enum(["none", "in", "out", "left", "right"]).default("in"),
        elements: z.array(element).min(1),
      }),
    )
    .min(1),
});

export type ExplainerScript = z.infer<typeof explainerScriptSchema>;
export type ScriptProblem = {
  scene: string;
  code: "unsourced-figure" | "unknown-source" | "repeated-phrase" | "long-scene" | "missing-beat" | "beat-order" | "long-hook" | "length" | "short-cut";
  evidence: string;
};
export type ScriptWarning = { scene: string; code: "same-background" | "static-scene"; evidence: string };

const FIGURE = /\d|\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|hundred|thousand|million|half|quarter|double)\b/i;
const REPEAT_WORDS = 5;
const MAX_SCENE_WORDS = 45;

const words = (text: string) => text.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").split(/\s+/).filter(Boolean);

export function checkExplainerScript(script: ExplainerScript): ScriptProblem[] {
  const problems: ScriptProblem[] = [];
  const known = new Set(script.sources.map((source) => source.id));
  const seen = new Map<string, string>();
  for (const scene of script.scenes) {
    const onScreen = scene.elements.map((item) => item.text ?? "").join(" ");
    for (const id of scene.sources) if (!known.has(id)) problems.push({ scene: scene.id, code: "unknown-source", evidence: id });
    const figure = FIGURE.exec(`${scene.narration} ${onScreen}`);
    if (figure && !scene.sources.some((id) => known.has(id))) problems.push({ scene: scene.id, code: "unsourced-figure", evidence: figure[0] });
    const tokens = words(scene.narration);
    if (tokens.length > MAX_SCENE_WORDS) problems.push({ scene: scene.id, code: "long-scene", evidence: `${tokens.length} words` });
    let reported = false;
    for (let index = 0; index + REPEAT_WORDS <= tokens.length; index += 1) {
      const phrase = tokens.slice(index, index + REPEAT_WORDS).join(" ");
      const first = seen.get(phrase);
      if (first !== undefined && !reported) {
        problems.push({ scene: scene.id, code: "repeated-phrase", evidence: `"${phrase}" also in ${first}` });
        reported = true;
      }
      seen.set(phrase, scene.id);
    }
  }
  problems.push(...checkShape(script));
  return problems;
}

export function estimateSeconds(scenes: Array<{ narration: string }>, speed = BASE_SPEED, pause = SCENE_TAIL_SEC) {
  const wordsPerSec = (WORDS_PER_SEC * speed) / BASE_SPEED;
  return scenes.reduce((total, scene) => total + words(scene.narration).length / wordsPerSec + pause, 0);
}

/** Format rules: beat order, hook length, running time and the vertical cut. */
function checkShape(script: ExplainerScript): ScriptProblem[] {
  const problems: ScriptProblem[] = [];
  const format = FORMATS[script.format];
  const beats: readonly string[] = format.beats;
  if (beats.length) {
    let last = 0;
    for (const scene of script.scenes) {
      const at = beats.indexOf(scene.beat ?? "");
      if (at < 0) problems.push({ scene: scene.id, code: "beat-order", evidence: `beat "${scene.beat ?? "none"}" is not part of ${script.format}` });
      else if (at < last) problems.push({ scene: scene.id, code: "beat-order", evidence: `"${scene.beat}" comes after "${beats[last]}"` });
      else last = at;
    }
    for (const beat of beats) if (!script.scenes.some((scene) => scene.beat === beat)) problems.push({ scene: "script", code: "missing-beat", evidence: beat });
    const hook = script.scenes.filter((scene) => scene.beat === "hook").flatMap((scene) => words(scene.narration));
    if (hook.length > MAX_HOOK_WORDS) problems.push({ scene: "hook", code: "long-hook", evidence: `${hook.length} words` });
    const seconds = Math.round(estimateSeconds(script.scenes, script.speed, script.pause));
    if (seconds < format.minSec || seconds > format.maxSec) problems.push({ scene: "script", code: "length", evidence: `about ${seconds} s, allowed ${format.minSec} to ${format.maxSec}` });
  }
  if (script.short) {
    const picked = script.short.scenes.map((id) => script.scenes.find((scene) => scene.id === id));
    const missing = script.short.scenes.filter((_, index) => !picked[index]);
    if (missing.length) problems.push({ scene: "short", code: "short-cut", evidence: `unknown scene ${missing.join(", ")}` });
    const seconds = estimateSeconds(picked.filter((scene) => scene !== undefined), script.speed, script.pause);
    if (seconds > MAX_SHORT_SEC) problems.push({ scene: "short", code: "short-cut", evidence: `about ${Math.round(seconds)} s` });
  }
  return problems;
}

/** Things worth a look that do not block a render. */
export function scriptWarnings(script: ExplainerScript): ScriptWarning[] {
  const warnings: ScriptWarning[] = [];
  let run = 0;
  let previous = "";
  for (const scene of script.scenes) {
    run = scene.background === previous ? run + 1 : 1;
    previous = scene.background;
    if (run === 4) warnings.push({ scene: scene.id, code: "same-background", evidence: `4 ${scene.background} scenes in a row` });
    const moves = scene.elements.some((item) => (item.at ?? 0) > 0 || item.pose === "walk" || item.pose === "sleep");
    if (!moves && words(scene.narration).length > 20) warnings.push({ scene: scene.id, code: "static-scene", evidence: "nothing new appears" });
  }
  return warnings;
}

/** Source list for the video description; only sources a scene actually uses. */
export function sourceList(script: ExplainerScript) {
  const used = new Set(script.scenes.flatMap((scene) => scene.sources));
  return script.sources.filter((source) => used.has(source.id)).map((source) => `- ${source.title}: ${source.url}`).join("\n");
}
