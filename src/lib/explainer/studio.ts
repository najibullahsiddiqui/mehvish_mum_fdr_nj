/** What the /studio page shows: the content plan and every explainer script with its checks and renders. */
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { renderFingerprint } from "@/lib/explainer/approval";
import { FORMATS } from "@/lib/explainer/formats";
import { checkExplainerScript, estimateSeconds, explainerScriptSchema, scriptWarnings } from "@/lib/explainer/script";
import { resolveMediaPath } from "@/lib/media/storage";

const SCRIPT_DIR = path.resolve("content/explainers");
const PLAN_FILE = path.resolve("content/plan/calendar.json");

const planSchema = z.object({
  items: z.array(z.object({ date: z.string(), title: z.string(), format: z.string(), status: z.string(), scriptId: z.string().optional(), note: z.string().optional() })),
});

const exists = (file: string) => stat(file).then((info) => info.isFile()).catch(() => false);
const readJson = async (file: string) => readFile(file, "utf8").then((text) => JSON.parse(text) as unknown).catch(() => null);

export function scriptPathFor(id: string) {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error("Unknown script id.");
  return path.join(SCRIPT_DIR, `${id}.json`);
}

async function describe(fileName: string) {
  const scriptPath = path.join(SCRIPT_DIR, fileName);
  const parsed = explainerScriptSchema.safeParse(await readJson(scriptPath));
  if (!parsed.success) return { id: fileName.replace(/\.json$/, ""), invalid: parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") } as const;
  const script = parsed.data;
  const output = (name: string) => resolveMediaPath(["explainers", script.id, name]);
  const file = async (name: string) => ((await exists(output(name))) ? output(name) : null);
  const video = await file("final.mp4");
  const approval = (await readJson(output("approval.json"))) as { fingerprint: string; at: string } | null;
  const approved = Boolean(video && approval && approval.fingerprint === (await renderFingerprint(scriptPath, video)));
  const quality = (await readJson(output("quality.json"))) as { passed: boolean } | null;
  return {
    id: script.id,
    title: script.title,
    format: FORMATS[script.format].label,
    scenes: script.scenes.map((scene) => ({ id: scene.id, beat: scene.beat ?? null, narration: scene.narration, sources: scene.sources })),
    sources: script.sources,
    estimatedSec: Math.round(estimateSeconds(script.scenes)),
    problems: checkExplainerScript(script),
    warnings: scriptWarnings(script),
    video,
    short: await file("short.mp4"),
    thumbnail: await file("thumbnail.png"),
    description: await readFile(output("description.txt"), "utf8").catch(() => null),
    technicalPass: quality?.passed ?? null,
    approvedAt: approved ? approval!.at : null,
  };
}

export async function listStudio() {
  const names = (await readdir(SCRIPT_DIR).catch(() => [])).filter((name) => name.endsWith(".json")).sort();
  const plan = planSchema.safeParse(await readJson(PLAN_FILE));
  const scripts = await Promise.all(names.map(describe));
  // Real videos first; engine samples after them.
  const isSample = (script: (typeof scripts)[number]) => Number(!("invalid" in script) && script.format === FORMATS.sample.label);
  return { plan: plan.success ? plan.data.items : [], scripts: scripts.sort((a, b) => isSample(a) - isSample(b)) };
}

export async function approveRender(id: string) {
  const scriptPath = scriptPathFor(id);
  const script = explainerScriptSchema.parse(await readJson(scriptPath));
  const video = resolveMediaPath(["explainers", script.id, "final.mp4"]);
  if (checkExplainerScript(script).length) throw new Error("The script does not pass its checks.");
  const quality = (await readJson(resolveMediaPath(["explainers", script.id, "quality.json"]))) as { passed: boolean } | null;
  if (!quality?.passed) throw new Error("The render has not passed the technical checks.");
  const record = { fingerprint: await renderFingerprint(scriptPath, video), at: new Date().toISOString() };
  await writeFile(resolveMediaPath(["explainers", script.id, "approval.json"]), JSON.stringify(record));
  return record;
}

export type Studio = Awaited<ReturnType<typeof listStudio>>;
