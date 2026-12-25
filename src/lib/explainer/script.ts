/**
 * Scene script for code-drawn explainer videos. The script is written outside the app (by a person or
 * a strong model), and this module decides whether it may be produced: every figure needs a source and
 * no line may be repeated.
 */
import { z } from "zod";

const element = z.object({
  type: z.enum(["man", "column", "temple", "bed", "stall", "coins", "cup", "sack", "label", "tally"]),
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

export const explainerScriptSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1).max(100),
  voice: z.string().default("am_michael"),
  sources: z.array(z.object({ id: z.string(), title: z.string(), url: z.url(), note: z.string() })),
  scenes: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9-]+$/),
        narration: z.string().min(1).max(400),
        sources: z.array(z.string()).default([]),
        background: z.enum(["night", "dawn", "day", "dusk", "parchment"]),
        elements: z.array(element).min(1),
      }),
    )
    .min(1),
});

export type ExplainerScript = z.infer<typeof explainerScriptSchema>;
export type ScriptProblem = { scene: string; code: "unsourced-figure" | "unknown-source" | "repeated-phrase" | "long-scene"; evidence: string };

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
  return problems;
}

/** Source list for the video description; only sources a scene actually uses. */
export function sourceList(script: ExplainerScript) {
  const used = new Set(script.scenes.flatMap((scene) => scene.sources));
  return script.sources.filter((source) => used.has(source.id)).map((source) => `- ${source.title}: ${source.url}`).join("\n");
}
