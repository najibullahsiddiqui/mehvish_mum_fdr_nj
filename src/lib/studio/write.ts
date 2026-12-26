/**
 * Scripts. Factual videos are retold from research sentences by the local model, a few at a time, and
 * every line is checked against its source; a line that fails is replaced by the source sentence.
 * Fiction and comedy use the existing creative writer.
 */
import { z } from "zod";
import { runLoggedRoleJsonGeneration } from "@/lib/ai/llm-roles";
import { rankHooks } from "@/lib/creative/hooks";
import { writeDialogueScript } from "@/lib/studio/dialogue";
import { resolveStyle } from "@/lib/creative/styles";
import { incompleteSentence, words } from "@/lib/creative/script-check";
import { writeCreativeScript } from "@/lib/creative/writer";
import { lineProblems, repeats, ungrounded } from "@/lib/studio/ground";
import type { Article } from "@/lib/studio/research";
import type { ScriptLine, StudioRequest, StudioScript } from "@/lib/studio/types";

export type CastVoice = { name: string; look: string; personality: string; voice: string };

/** Spoken words per second at the studio's usual pace, pauses included. */
export const PACE_WPS = 2.45;
const BATCH = 3;

const retellSchema = z.object({ lines: z.array(z.object({ n: z.coerce.number(), line: z.string(), picture: z.string().default(""), heading: z.string().default("") })) });
const hookSchema = z.object({ hooks: z.array(z.string()).min(1) });

type Choice = { beat: string; sentence: string };

/** A line too long for one picture is cut at its sentence or clause boundary nearest the middle. */
export function splitLong(line: string, most = 24): string[] {
  if (words(line).length <= most) return [line];
  const cuts = [...line.matchAll(/(?<=[.!?;:])\s+|(?<=,)\s+(?=(but|which|while|where|because)\b)/g)].map((match) => match.index);
  const best = cuts
    .map((at) => [line.slice(0, at).trim(), line.slice(at).trim()] as const)
    .filter(([a, b]) => words(a).length >= 7 && words(b).length >= 7)
    .sort((x, y) => Math.abs(x[0].length - x[1].length) - Math.abs(y[0].length - y[1].length))[0];
  if (!best) return [line];
  const [first, second] = best;
  return [...splitLong(first.replace(/[,;:]$/, "."), most), ...splitLong(second.charAt(0).toUpperCase() + second.slice(1), most)];
}

/** "Both scholars ..." makes no sense when the sentence before it is left out. */
const leansBack = (sentence: string) => /^(both|these|those|this|that|they|he|she|it|such|the other|however|but|also|as a result|for example)\b/i.test(sentence);

/** Sentences to tell, in article order: the introduction, then sections until the running time is filled. */
export function selectSentences(article: Pick<Article, "sections">, targetWords: number): Choice[] {
  const picks: Choice[] = [];
  let total = 0;
  const [intro, ...rest] = article.sections;
  const take = (heading: string, sentences: string[], most: number) => {
    // A very long sentence makes one picture sit on screen too long, so it is passed over.
    const usable = sentences.filter((item, i) => words(item).length <= 32 && !(leansBack(item) && !picks.some((p) => p.sentence === sentences[i - 1])));
    for (const sentence of usable.slice(0, most)) {
      if (total >= targetWords || (picks.length && total + words(sentence).length > targetWords * 1.2)) return;
      picks.push({ beat: heading, sentence });
      total += words(sentence).length;
    }
  };
  take("Introduction", intro?.sentences ?? [], Math.max(2, Math.round(targetWords / 90)));
  // A share for each section so a long article is not told only from its first pages.
  const share = Math.max(2, Math.ceil((targetWords - total) / 22 / Math.max(1, Math.min(rest.length, 12))));
  for (const section of rest) take(section.heading, section.sentences, share);
  if (total < targetWords * 0.85) for (const section of article.sections) take(section.heading, section.sentences.filter((s) => !picks.some((p) => p.sentence === s)), 40);
  return picks;
}
async function retell(batch: Choice[], title: string, projectId: string) {
  const numbered = batch.map((item, i) => `${i + 1}. ${item.sentence}`).join("\n");
  try {
    const result = await runLoggedRoleJsonGeneration({
      featureName: "creative_studio",
      role: "draft",
      projectId,
      system: "You retell facts for a spoken video. You never add facts, numbers or names. Plain, warm, simple English. Return JSON only.",
      prompt: `Topic: ${title}\nRetell each numbered sentence as one or two short spoken sentences. Keep every number and name exactly as written. Add nothing.\nAlso give "picture": 4 to 10 words naming what a viewer should see, and "heading": the 1 to 3 most important words from the sentence.\n\n${numbered}\n\nJSON: {"lines":[{"n":1,"line":"...","picture":"...","heading":"..."}]}`,
      schema: retellSchema,
      maxTokens: 900,
      temperature: 0.4,
    });
    return new Map(result.data.lines.map((item) => [item.n, item]));
  } catch {
    // The source sentences are still usable; the run does not fail because one rewrite did.
    return new Map<number, z.infer<typeof retellSchema>["lines"][number]>();
  }
}

async function hooks(article: Article, projectId: string) {
  const evidence = article.sections[0]!.sentences.slice(0, 5).join(" ");
  const options: string[] = [];
  try {
    const result = await runLoggedRoleJsonGeneration({
      featureName: "creative_studio",
      role: "draft",
      projectId,
      system: "You write opening lines for videos. Only use facts from the text. No greetings. Return JSON only.",
      prompt: `Write 4 different opening lines, each under 16 words, that make someone want to keep watching a video about ${article.title}. Use a question or a surprising fact from this text only.\n\n${evidence}\n\nJSON: {"hooks":["..."]}`,
      schema: hookSchema,
      maxTokens: 300,
      temperature: 0.8,
    });
    options.push(...result.data.hooks.map((hook) => hook.trim().replace(/^["'.…\s-]+|["']+$/g, "").replace(/^(surprising |fun |did you know,? )?fact:\s*/i, "")));
  } catch {
    // Fall through to the plain question below.
  }
  const usable = options.filter((hook) => words(hook).length <= 18 && /^[A-Z0-9]/.test(hook) && !incompleteSentence(hook) && !ungrounded(hook, `${evidence} ${article.title}`).length);
  const ranked = rankHooks(usable, article.title);
  const fallback = `What is the real story behind ${article.title}?`;
  return { best: ranked[0]?.hook ?? fallback, all: [...ranked.map((item) => item.hook), fallback] };
}

export async function writeFactualScript(input: { article: Article; request: StudioRequest; projectId: string; progress?: (note: string) => Promise<void> | void }): Promise<StudioScript> {
  const { article, request } = input;
  const goal = Math.max(30, Math.round(request.durationSec * PACE_WPS) - 14);
  const picks = selectSentences(article, Math.round(goal * 1.4));
  let narrated = 0;
  const opening = await hooks(article, input.projectId);
  const lines: ScriptLine[] = [{ id: "s1", beat: "Hook", narration: opening.best, emotion: "intrigue", visual: article.title, sourceIds: ["S1"], origin: "written" }];
  const spoken = () => lines.map((line) => line.narration);
  for (let start = 0; start < picks.length && narrated < goal; start += BATCH) {
    const batch = picks.slice(start, start + BATCH);
    await input.progress?.(`writing lines ${start + 1} to ${start + batch.length} of ${picks.length}`);
    const written = await retell(batch, article.title, input.projectId);
    batch.forEach((pick, i) => {
      const candidate = written.get(i + 1)?.line.trim() ?? "";
      const good = candidate && !lineProblems(candidate, `${article.title}. ${pick.sentence}`, spoken()).length;
      const narration = good ? candidate : pick.sentence;
      if (narrated >= goal || repeats(narration, spoken())) return;
      narrated += words(narration).length;
      const heading = written.get(i + 1)?.heading.trim() ?? "";
      const caption = heading && words(heading).length <= 3 && pick.sentence.toLowerCase().includes(heading.toLowerCase()) ? heading : undefined;
      splitLong(narration).forEach((part, at) => {
        lines.push({ id: `s${lines.length + 1}`, beat: pick.beat, narration: part, emotion: "wonder", visual: written.get(i + 1)?.picture || pick.sentence, caption: at ? undefined : caption, sourceIds: ["S1"], origin: good ? "written" : "source-sentence" });
      });
    });
  }
  lines.push({ id: `s${lines.length + 1}`, beat: "Payoff", narration: `Now you know the story behind ${article.title}.`, emotion: "relief", visual: article.title, sourceIds: [], origin: "written" });
  return {
    title: article.title,
    titleOptions: [`${article.title}, explained`, opening.best, `The real story of ${article.title}`].map((title) => title.slice(0, 100)),
    logline: lines[1]?.narration ?? article.title,
    hookOptions: opening.all,
    lines,
    sources: [{ id: "S1", title: `Wikipedia: ${article.title}`, url: article.url, license: article.license }],
  };
}

const WRITER_STYLE = { story: "story-thriller", comedy: "comedy-sketch", random_rooms: "comedy-sketch" } as const;

export async function writeFictionScript(input: { request: StudioRequest; projectId: string; cast?: CastVoice[]; progress?: (text: string) => Promise<void> }): Promise<StudioScript> {
  const { request } = input;
  if (request.category !== "story") {
    const cast = input.cast ?? [
      { name: "Sam", personality: "confident, dramatic, sure of being right" },
      { name: "Max", personality: "literal, calm, takes every word at face value" },
    ];
    return writeDialogueScript({ request, projectId: input.projectId, cast, progress: input.progress });
  }
  const style = resolveStyle(WRITER_STYLE[request.category as keyof typeof WRITER_STYLE]);
  const written = await writeCreativeScript({ topic: request.topic, style, projectId: input.projectId, cast: input.cast?.map((member) => ({ name: member.name, look: member.look, personality: member.personality, voice: member.voice })) });
  const lines: ScriptLine[] = written.script.beats.map((beat, i) => ({
    id: `s${i + 1}`,
    beat: beat.role,
    narration: beat.narration,
    speaker: beat.speaker,
    emotion: beat.emotion,
    visual: `${beat.visual.subject}, ${beat.visual.action}, ${beat.visual.setting}`,
    sourceIds: [],
    origin: "written",
  }));
  return {
    title: written.script.title,
    titleOptions: [written.script.title, ...written.log.hooks.slice(0, 2).map((hook) => hook.hook)],
    logline: written.script.logline,
    hookOptions: written.log.hooks.map((hook) => hook.hook),
    lines,
    sources: [],
  };
}
