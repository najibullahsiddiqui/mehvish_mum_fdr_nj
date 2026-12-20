import { z } from "zod";
import { runLoggedRoleJsonGeneration } from "@/lib/ai/llm-roles";
import { rankHooks, type HookScore } from "@/lib/creative/hooks";
import { checkCreativeScript, cleanNarration, incompleteSentence, words, type Claim, type CreativeBeat, type CreativeScript, type ScriptIssue } from "@/lib/creative/script-check";
import { SHOT_TYPES, type BeatSpec, type ContentStyle, type ShotType } from "@/lib/creative/styles";

/**
 * Writes a script in steps a small local model can do well: concepts, hook variants, then one beat at
 * a time with a word range, each checked and retried with the reason. Every decision is kept in the
 * returned log so the creative report can show how the script was chosen.
 */

/** A fact the explainer may state, with where it comes from. Explainers state nothing else. */
export type FactSheetEntry = { text: string; source: string };

export type WriterLog = {
  concepts: Array<{ concept: Concept; completeness: number }>;
  hooks: HookScore[];
  beatAttempts: Array<{ role: string; attempt: number; narration: string; problems: string[] }>;
  rewrites: Array<{ role: string; issues: string[]; before: string; after: string }>;
  model: string | null;
};

const conceptSchema = z.object({
  title: z.string().min(1),
  logline: z.string().min(1),
  protagonist: z.string().default(""),
  setting: z.string().default(""),
  problem: z.string().default(""),
  deadline: z.string().default(""),
  failedAttempt: z.string().default(""),
  twist: z.string().default(""),
  resolution: z.string().default(""),
  palette: z.string().default(""),
  protagonistLook: z.string().default(""),
  timeOfDay: z.string().default(""),
});
type Concept = z.infer<typeof conceptSchema>;

const visualSchema = z.object({ subject: z.string().default(""), action: z.string().default(""), setting: z.string().default(""), shot: z.string().default("medium") });
const beatSchema = z.object({ narration: z.string().min(1), visual: visualSchema.default({ subject: "", action: "", setting: "", shot: "medium" }), emphasis: z.array(z.string()).default([]), speaker: z.string().optional() });

const SYSTEM = [
  "You are a careful writer of original short-form video scripts for a vertical video channel.",
  "Write plain spoken English a narrator can read aloud. Concrete images, active verbs, short sentences.",
  "Never greet the viewer, never mention the video or the channel, never ask to like, subscribe or comment.",
  "Never use hype words such as shocking, insane or unbelievable. Never end a sentence with an ellipsis.",
  "Never recommend anything unsafe. Return JSON only.",
].join(" ");

type Generate = <T>(input: { prompt: string; schema: z.ZodType<T>; temperature: number; maxTokens?: number }) => Promise<{ data: T; model: string }>;

function llm(projectId: string | null): Generate {
  return async ({ prompt, schema, temperature, maxTokens }) => {
    const result = await runLoggedRoleJsonGeneration({ featureName: "creative_studio", role: "draft", projectId, system: SYSTEM, prompt, schema, temperature, maxTokens: maxTokens ?? 900 });
    return { data: result.data, model: result.model };
  };
}

/** How complete a concept is, and how closely it keeps to the requested topic (the writer drifts otherwise). */
function completeness(concept: Concept, topic: string) {
  const fields = [concept.protagonist, concept.setting, concept.problem, concept.deadline, concept.failedAttempt, concept.twist, concept.resolution];
  let score = fields.filter((field) => words(field).length >= 2).length;
  const topicTerms = words(topic.toLowerCase().replace(/[^a-z0-9\s-]/g, " ")).filter((word) => word.length > 3);
  const conceptText = `${concept.logline} ${concept.protagonist} ${concept.problem} ${concept.setting}`.toLowerCase();
  score += Math.min(4, topicTerms.filter((word) => conceptText.includes(word.replace(/s$/, ""))).length);
  if (/\b(\d|midnight|dawn|tonight|minute|hour|before|by)\b/i.test(concept.deadline)) score += 1;
  if (concept.twist && concept.problem && concept.twist.toLowerCase() !== concept.problem.toLowerCase()) score += 1;
  return score;
}

function shotType(value: string, fallback: ShotType): ShotType {
  const lower = value.toLowerCase();
  return (SHOT_TYPES as readonly string[]).find((type) => lower.includes(type)) as ShotType | undefined ?? fallback;
}

const DEFAULT_SHOT: Record<string, ShotType> = { hook: "close", setup: "wide", stakes: "medium", escalation: "medium", turn: "close", payoff: "wide", button: "reaction" };

const PLAN_STOP = new Set(["that", "this", "with", "from", "into", "their", "there", "they", "them", "when", "what", "which", "while", "will", "would", "about", "after", "before", "then", "than", "have", "been", "were", "your"]);

function planWords(text: string) {
  return words(text.toLowerCase().replace(/[^a-z0-9\s']/g, " ")).filter((word) => word.length > 3 && !PLAN_STOP.has(word)).map((word) => word.replace(/(ing|ed|es|s)$/, ""));
}

function beatProblems(narration: string, spec: BeatSpec & { factual?: boolean }, plan = "", concept?: Concept) {
  const problems: string[] = [];
  if (plan) {
    const names = new Set(planWords(concept?.protagonist.split(/[,(]/)[0] ?? ""));
    const said = new Set(planWords(narration));
    const hits = new Set(planWords(plan).filter((word) => said.has(word) && !names.has(word))).size;
    if (hits < (spec.factual ? 2 : 1)) problems.push(spec.factual ? `does not explain its facts (${plan.slice(0, 160)})` : `does not show the planned event (${plan.slice(0, 120)})`);
  }
  const count = words(narration).length;
  if (count < spec.minWords) problems.push(`too short: ${count} words, needs ${spec.minWords} to ${spec.maxWords}`);
  if (count > spec.maxWords) problems.push(`too long: ${count} words, needs ${spec.minWords} to ${spec.maxWords}`);
  const incomplete = incompleteSentence(narration);
  if (incomplete) problems.push(`unfinished sentence: "${incomplete}"`);
  return problems;
}

/** The concept event each beat must show, so the story follows its plan instead of drifting into mood. */
/**
 * An explainer shares its sourced facts out over the beats after the hook, in order, so every fact is
 * explained once and nothing else is needed (the writer otherwise invents history to fill the time).
 */
function factPlan(role: string, roles: string[], facts: FactSheetEntry[]) {
  const body = roles.filter((item) => item !== "hook");
  const index = body.indexOf(role);
  if (index < 0 || !facts.length) return "";
  const per = facts.length / body.length;
  const share = facts.slice(Math.round(index * per), Math.round((index + 1) * per));
  return share.map((fact) => fact.text).join(" ");
}

function plannedEvent(role: string, concept: Concept, fiction: boolean) {
  if (!fiction) return "";
  const plan: Record<string, string> = {
    setup: concept.protagonist && concept.setting ? `${concept.protagonist} in ${concept.setting}` : "",
    stakes: [concept.problem, concept.deadline && `deadline: ${concept.deadline}`].filter(Boolean).join("; "),
    escalation: concept.failedAttempt,
    turn: concept.twist,
    payoff: concept.resolution,
  };
  return (plan[role] ?? "").trim();
}

function conceptBrief(concept: Concept) {
  return [
    `Title: ${concept.title}`,
    `Logline: ${concept.logline}`,
    concept.protagonist && `Protagonist: ${concept.protagonist}`,
    concept.setting && `Setting: ${concept.setting}`,
    concept.problem && `Problem: ${concept.problem}`,
    concept.deadline && `Deadline: ${concept.deadline}`,
    concept.failedAttempt && `First attempt that fails: ${concept.failedAttempt}`,
    concept.twist && `Turn: ${concept.twist}`,
    concept.resolution && `Resolution: ${concept.resolution}`,
    concept.timeOfDay && `Time of day: ${concept.timeOfDay}`,
  ].filter(Boolean).join("\n");
}

function factsBlock(facts: FactSheetEntry[]) {
  return facts.length ? `Facts you may state (state no other facts, no other numbers):\n${facts.map((fact, index) => `${index + 1}. ${fact.text}`).join("\n")}` : "";
}

export type WriteInput = {
  topic: string;
  style: ContentStyle;
  projectId?: string | null;
  /** Optional direction from the owner: a premise, characters, or a tone note. */
  brief?: string;
  facts?: FactSheetEntry[];
  /** Fixed characters (Random Rooms), each with a voice and a look. */
  cast?: Array<{ name: string; look: string; personality: string }>;
  generate?: Generate;
};

export async function writeCreativeScript(input: WriteInput): Promise<{ script: CreativeScript; check: ReturnType<typeof checkCreativeScript>; log: WriterLog }> {
  const generate = input.generate ?? llm(input.projectId ?? null);
  const { style } = input;
  const facts = input.facts ?? [];
  const log: WriterLog = { concepts: [], hooks: [], beatAttempts: [], rewrites: [], model: null };
  const castBlock = input.cast?.length ? `Characters (use exactly these):\n${input.cast.map((c) => `- ${c.name}: ${c.personality}. Looks: ${c.look}`).join("\n")}` : "";

  // 1. Concepts.
  const conceptPrompt = [
    `Topic: ${input.topic}`,
    input.brief ? `Direction: ${input.brief}` : "",
    castBlock,
    factsBlock(facts),
    style.fiction ? "This is original fiction about invented people. Do not present it as real events." : "This is a true explainer. Use only the facts listed.",
    `Propose 3 different concepts for a ${style.label.toLowerCase()} of about 50 seconds.`,
    style.factual ? "For this explainer the protagonist is the thing being explained (for example the sky or the sunset), never an invented person; leave protagonistLook empty." : "",
    "Each concept needs: title (max 7 words), logline (one sentence), protagonist, setting (one specific place), problem, deadline (when it must be solved), failedAttempt, twist (a surprising turn), resolution (what the protagonist does that solves the problem, as a specific final image), palette (3 colours), protagonistLook (age, clothing, one distinctive feature), timeOfDay (night, dawn, morning, afternoon, dusk).",
    'JSON: {"concepts":[{"title":"","logline":"","protagonist":"","setting":"","problem":"","deadline":"","failedAttempt":"","twist":"","resolution":"","palette":"","protagonistLook":"","timeOfDay":""}]}',
  ].filter(Boolean).join("\n");
  const concepts = await generate({ prompt: conceptPrompt, schema: z.object({ concepts: z.array(conceptSchema).min(1) }), temperature: 0.9, maxTokens: 1400 });
  log.model = concepts.model;
  log.concepts = concepts.data.concepts.map((concept) => ({ concept, completeness: completeness(concept, input.topic) })).sort((a, b) => b.completeness - a.completeness);
  const concept = log.concepts[0]!.concept;

  // 2. Hook variants, ranked by rule with evidence.
  const hookPrompt = [
    conceptBrief(concept),
    factsBlock(facts),
    "Write 6 different opening lines (hooks) for this video. Each is ONE complete sentence of 8 to 14 words that opens a question the viewer needs answered, with one concrete detail, and hints at what is at stake. No greetings, no questions to the viewer like 'did you know'.",
    'JSON: {"hooks":["", "", "", "", "", ""]}',
  ].filter(Boolean).join("\n");
  const hookResult = await generate({ prompt: hookPrompt, schema: z.object({ hooks: z.array(z.string()).min(1) }), temperature: 0.95, maxTokens: 600 });
  log.hooks = rankHooks(hookResult.data.hooks.map(cleanNarration), `${input.topic} ${concept.title}`);
  const hook = log.hooks[0]!.hook;

  // 3. Beats, one at a time, each checked and retried with the reason.
  const beats: CreativeBeat[] = [];
  for (const spec of style.beats) {
    if (spec.role === "hook") {
      beats.push({ role: "hook", narration: hook, emotion: spec.emotion, visual: { subject: concept.protagonist || concept.title, action: concept.problem, setting: concept.setting, shot: "close" }, emphasis: [] });
      continue;
    }
    const plan = style.factual ? factPlan(spec.role, style.beats.map((beat) => beat.role), facts) : plannedEvent(spec.role, concept, style.fiction);
    const sofar = beats.map((beat) => `${beat.role}${beat.speaker ? ` (${beat.speaker})` : ""}: ${beat.narration}`).join("\n");
    let feedback = "";
    let chosen: z.infer<typeof beatSchema> | null = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const prompt = [
        conceptBrief(concept),
        castBlock,
        factsBlock(facts),
        `Script so far:\n${sofar}`,
        `Write the next beat: ${spec.role}. Purpose: ${spec.purpose}`,
        plan ? (style.factual ? `This beat must explain these facts in plain words, with one vivid comparison, and add nothing else: ${plan}` : `This beat must show this planned event, in concrete actions: ${plan}`) : "",
        style.factual ? "Speak to the viewer about the thing itself. No invented people, scientists or stories." : "",
        `Length: ${spec.minWords} to ${spec.maxWords} words of narration, complete sentences.`,
        input.cast?.length ? "Comedy: make it a line of dialogue spoken by one character; set speaker to that character's name. Keep it funny through character, not insults." : "",
        "Also give visual: one picture for this moment with ONE clear subject, what it is doing, and where (no text or signs, no crowds), and shot: wide, medium, close, insert or reaction. And emphasis: one or two important words from your narration.",
        feedback,
        'JSON: {"narration":"","speaker":"","visual":{"subject":"","action":"","setting":"","shot":""},"emphasis":[""]}',
      ].filter(Boolean).join("\n");
      const result = await generate({ prompt, schema: beatSchema, temperature: 0.75 });
      const narration = cleanNarration(result.data.narration);
      const problems = beatProblems(narration, { ...spec, factual: style.factual }, plan, concept);
      log.beatAttempts.push({ role: spec.role, attempt, narration, problems });
      if (!chosen || problems.length === 0 || beatProblems(cleanNarration(chosen.narration), { ...spec, factual: style.factual }, plan, concept).length > problems.length) chosen = { ...result.data, narration };
      if (!problems.length) break;
      feedback = `Your previous attempt was rejected: ${problems.join("; ")}. Previous attempt: "${narration}". Write it again.`;
    }
    const picked = chosen!;
    beats.push({
      role: spec.role,
      narration: picked.narration,
      emotion: spec.emotion,
      speaker: input.cast?.find((member) => member.name.toLowerCase() === (picked.speaker ?? "").toLowerCase())?.name,
      visual: { subject: picked.visual.subject, action: picked.visual.action, setting: picked.visual.setting || concept.setting, shot: shotType(picked.visual.shot, DEFAULT_SHOT[spec.role] ?? "medium") },
      ...(plan ? { plan } : {}),
      emphasis: picked.emphasis.filter((word) => word && picked.narration.toLowerCase().includes(word.toLowerCase())).slice(0, 2),
    });
  }

  const claims: Claim[] = facts.map((fact) => ({ text: fact.text, support: "source", source: fact.source }));
  let script: CreativeScript = {
    styleId: style.id,
    topic: input.topic,
    title: concept.title,
    logline: concept.logline,
    world: {
      setting: concept.setting,
      timeOfDay: concept.timeOfDay || undefined,
      palette: concept.palette,
      era: "",
      // Explainers have no invented protagonist; their pictures are of the phenomenon itself.
      characters: input.cast?.length ? input.cast.map((c) => ({ name: c.name, look: c.look })) : concept.protagonistLook && !style.factual ? [{ name: concept.protagonist || "protagonist", look: concept.protagonistLook }] : [],
    },
    beats,
    claims,
  };

  // 4. Targeted rewrites: only beats with issues, told exactly what is wrong. Two rounds at most.
  let check = checkCreativeScript(script, style);
  for (let round = 1; round <= 2 && !check.pass; round += 1) {
    const byBeat = new Map<string, ScriptIssue[]>();
    for (const issue of check.issues) {
      if (issue.severity === "note" || !issue.beat || issue.beat === "script") continue;
      byBeat.set(issue.beat, [...(byBeat.get(issue.beat) ?? []), issue]);
    }
    // Script-wide length problems go to the beat furthest from its range.
    const lengthIssue = check.issues.find((issue) => issue.code === "length");
    if (lengthIssue && !byBeat.size) {
      const short = check.wordCount < style.wordBudget.min;
      const target = [...script.beats].filter((beat) => beat.role !== "hook").sort((a, b) => (short ? words(a.narration).length - words(b.narration).length : words(b.narration).length - words(a.narration).length))[0];
      if (target) byBeat.set(target.role, [{ ...lengthIssue, beat: target.role, fix: short ? "Add one concrete sentence." : "Cut one sentence." }]);
    }
    if (!byBeat.size) break;
    const rewritten = [...script.beats];
    for (const [role, issues] of byBeat) {
      const index = rewritten.findIndex((beat) => beat.role === role);
      const beat = rewritten[index];
      const spec = style.beats.find((item) => item.role === role);
      if (!beat || !spec) continue;
      const prompt = [
        conceptBrief(concept),
        factsBlock(facts),
        `Full script:\n${rewritten.map((item) => `${item.role}: ${item.narration}`).join("\n")}`,
        `Rewrite ONLY the ${role} beat. Purpose: ${spec.purpose}. Length ${spec.minWords} to ${spec.maxWords} words.`,
        `Fix these problems:\n${issues.map((issue) => `- ${issue.fix} (found: "${issue.evidence}")`).join("\n")}`,
        'JSON: {"narration":""}',
      ].filter(Boolean).join("\n");
      try {
        const result = await generate({ prompt, schema: z.object({ narration: z.string().min(1) }), temperature: 0.6, maxTokens: 400 });
        const after = cleanNarration(result.data.narration);
        log.rewrites.push({ role, issues: issues.map((issue) => issue.code), before: beat.narration, after });
        rewritten[index] = { ...beat, narration: after, emphasis: beat.emphasis.filter((word) => after.toLowerCase().includes(word.toLowerCase())) };
      } catch (error) {
        log.rewrites.push({ role, issues: issues.map((issue) => issue.code), before: beat.narration, after: `(rewrite failed: ${error instanceof Error ? error.message : "error"})` });
      }
    }
    const candidate = { ...script, beats: rewritten };
    const candidateCheck = checkCreativeScript(candidate, style);
    // Keep a rewrite only when it does not add new blocking or fix-level problems.
    const weight = (result: typeof check) => result.issues.filter((issue) => issue.severity === "block").length * 10 + result.issues.filter((issue) => issue.severity === "fix").length;
    if (weight(candidateCheck) <= weight(check)) {
      script = candidate;
      check = candidateCheck;
    }
  }
  return { script, check, log };
}
