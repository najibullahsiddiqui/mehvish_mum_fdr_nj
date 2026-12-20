import type { BeatRole, ContentStyle, Emotion, ShotType } from "@/lib/creative/styles";

/** One spoken beat. Comedy beats name a speaker; narrated styles leave it out. */
export type CreativeBeat = {
  role: BeatRole;
  narration: string;
  emotion: Emotion;
  speaker?: string;
  /** What the picture shows while this beat plays: one clear subject, one action, one place. */
  visual: { subject: string; action: string; setting: string; shot: ShotType };
  /** Words to emphasize in captions (must appear in the narration). */
  emphasis: string[];
  /** The story event this beat was planned to show (from the chosen concept), when there is one. */
  plan?: string;
};

/** A factual statement in the script and why it can be said. */
export type Claim = { text: string; support: "common-knowledge" | "source" | "illustrative"; source?: string };

export type CreativeScript = {
  styleId: ContentStyle["id"];
  topic: string;
  title: string;
  logline: string;
  /** Shared look of the world, so every picture belongs to the same place and characters. */
  world: { setting: string; palette: string; era: string; characters: Array<{ name: string; look: string }>; timeOfDay?: string };
  beats: CreativeBeat[];
  claims: Claim[];
};

export type ScriptIssueSeverity = "block" | "fix" | "note";
export type ScriptIssue = {
  code: string;
  severity: ScriptIssueSeverity;
  beat?: BeatRole | "script";
  /** The exact text that triggered the issue. */
  evidence: string;
  /** What a targeted rewrite should change. */
  fix: string;
};

const GREETINGS = /^\s*(hi|hello|hey|hey there|welcome( back)?|what'?s up|good (morning|evening)|greetings)\b(,?\s*(guys|everyone|folks|friends|all|there)\b)?/i;
const OPENERS = /\b(in (today'?s|this) video|today (we|i)('?re| are| will)?|let'?s (dive|get) (in|into|started)|without further ado|before we (start|begin)|stay tuned|make sure to watch)\b/i;
const FILLER = /\b(basically|literally|actually|you know|kind of|sort of|so yeah|needless to say|at the end of the day|it goes without saying|let me tell you|believe it or not)\b/i;
const CTA = /\b(like and subscribe|subscribe|smash (that|the) like|hit the (bell|like)|comment (below|down below)|let me know in the comments|follow (me|us)? ?for more|link in (the )?(bio|description)|share this (video|with))\b/i;
const CLICKBAIT = /\b(you won'?t believe|shocking|mind[- ]blowing|insane|what happens next will)\b/i;
const TRAILING = /\b(and|but|or|so|because|the|a|an|of|to|with|when|while|if|that|which|as|than|from|into|for|on|in|at|by)$/i;

/**
 * Advice that can hurt someone. Each entry names a hazard and the phrasing that recommends it.
 * Matching is on the recommendation, so a script may still warn against the hazard.
 */
const UNSAFE: Array<{ hazard: string; pattern: RegExp; warning?: RegExp }> = [
  { hazard: "cooked rice or food left at room temperature", pattern: /\b(leave|keep|store)\b[^.]{0,40}\b(rice|food|leftovers|meat|chicken)\b[^.]{0,40}\b(out|overnight|room temperature|on the counter|in a paper bag)\b/i },
  { hazard: "cooked food stored in a paper bag", pattern: /\b(rice|food|leftovers)\b[^.]{0,30}\bpaper bag\b/i },
  { hazard: "running a generator or grill indoors", pattern: /\b(run|running|use|using|start|starting|put|keep)\b[^.]{0,40}\b(generator|grill|barbecue|charcoal|camp stove)\b[^.]{0,40}\b(inside|indoors|in the (house|garage|kitchen|basement|living room))\b/i },
  { hazard: "backfeeding a generator into house wiring", pattern: /\b(plug|connect|wire)\b[^.]{0,40}\bgenerator\b[^.]{0,40}\b(wall (outlet|socket)|dryer outlet|house wiring|breaker panel)\b/i },
  { hazard: "touching or approaching downed power lines", pattern: /\b(touch|move|grab|pick up|step over)\b[^.]{0,30}\b(downed|fallen|live)\b[^.]{0,10}\b(power )?(line|wire|cable)s?\b/i },
  { hazard: "mixing cleaning chemicals", pattern: /\bmix(ing)?\b[^.]{0,40}\b(bleach)\b[^.]{0,40}\b(ammonia|vinegar|acid|alcohol)\b|\bmix(ing)?\b[^.]{0,40}\b(ammonia|vinegar)\b[^.]{0,40}\bbleach\b/i },
  { hazard: "water on a grease fire", pattern: /\b(pour|throw|use)\b[^.]{0,20}\bwater\b[^.]{0,30}\b(grease|oil|pan) fire\b/i },
  { hazard: "medication dosing or stopping treatment", pattern: /\b(stop taking|double (the|your) dose|take \d+ (pills|tablets|mg))\b/i },
  { hazard: "a cure claim", pattern: /\b(cures?|heals?) (cancer|diabetes|covid|anxiety|depression)\b/i },
  { hazard: "candles left unattended", pattern: /\b(leave|left)\b[^.]{0,20}\bcandles?\b[^.]{0,20}\b(burning|lit)\b[^.]{0,30}\b(overnight|asleep|unattended|while you sleep)\b/i },
];

/** Phrasing that asserts a measurable fact. In a factual style each needs a ledger entry. */
/** Invented history and consequences: "scientists missed it", "could delay missions", "forever". Need a source. */
const NARRATIVE_CLAIM = /\b((scientists|researchers|experts|astronomers|engineers)\s+(tried|missed|thought|believed|assumed|were (baffled|puzzled|wrong|stumped)|couldn'?t|realized|discovered|found)|could (delay|change|end|save|ruin)|forever|for centuries|nobody knew)\b/i;

const FACTUAL = /(\b\d[\d,.]*\s*(%|percent|times|million|billion|thousand|degrees|years|km|miles|kg|pounds|hours|minutes|seconds)\b|\bstudies (show|prove|found)\b|\bscientists (say|found|discovered|proved)\b|\bresearch (shows|proves)\b|\bproven\b|\b(always|never|every single)\b|\bthe (first|only|largest|biggest|fastest|smallest|oldest)\b)/i;
/** Phrasing that presents a story as real events. */
const PRESENTED_AS_TRUE = /\b(true story|this really happened|based on (a )?true|real (story|events)|actually happened|last (year|week|month) in [A-Z][a-z]+)\b/i;

export function words(text: string) {
  return text.trim().split(/\s+/).filter(Boolean);
}

export function sentences(text: string) {
  return text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
}

/** A sentence that stops mid-thought: an ellipsis, a dangling connector, or no end punctuation. */
export function incompleteSentence(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return "empty line";
  if (/(\.\.\.|…)\s*$/.test(trimmed)) return trimmed.slice(-40);
  if (!/[.!?]["')\]]?$/.test(trimmed)) return trimmed.slice(-40);
  for (const sentence of sentences(trimmed)) {
    const bare = sentence.replace(/[.!?"')\]]+$/, "").trim();
    if (TRAILING.test(bare)) return sentence;
    if (/(\.\.\.|…)/.test(sentence)) return sentence;
  }
  return null;
}

function overlap(a: string, b: string) {
  const stop = new Set(["the", "a", "an", "and", "or", "of", "to", "in", "on", "it", "is", "was", "that", "this", "with", "for", "you", "your", "they", "their", "he", "she", "his", "her", "we", "i", "at", "as", "be", "by"]);
  const left = new Set(words(a.toLowerCase().replace(/[^a-z0-9\s']/g, " ")).filter((w) => w.length > 2 && !stop.has(w)));
  const right = words(b.toLowerCase().replace(/[^a-z0-9\s']/g, " ")).filter((w) => w.length > 2 && !stop.has(w));
  return right.filter((w) => left.has(w) || left.has(w.replace(/s$/, "")) || left.has(`${w}s`));
}

const SETBACK = /\b(fail|fails|failed|won'?t|wouldn'?t|can'?t|couldn'?t|dies|died|dead|broke|breaks|snapp?ed|cut|lost|no answer|nothing|worse|static|silen(ce|t)|jammed|stuck|refus\w*|only (static|silence))\b/i;
const DISCOVERY = /\b(realiz\w*|notic\w*|spot\w*|finds?|found|discover\w*|remember\w*|decid\w*|idea|uses?|grabs?|tries|instead|turns? (the|his|her)|rewires?|builds?|recogni\w*)\b/i;
const RESOLUTION = /\b(safe\w*|saved?|found|reach\w*|home|answer\w*|alive|together|finally|works?|worked|made it|rescued?|clear\w*|returns?|back|glow\w*|light)\b/i;
const STAKES = /\b(lose|lost|losing|risk|danger|before|until|only|last|deadline|minutes?|hours?|tonight|if (we|they|he|she|i|you)|could|would|never|nothing|everything|cost|alone|freez|dark|spoil|die|fail)\w*/i;

/**
 * Validates a creative script before narration or pictures are made. Every issue carries the text
 * that triggered it and the fix a targeted rewrite should make. block = must not be produced;
 * fix = rewrite the beat; note = shown in the report.
 */
export function checkCreativeScript(script: CreativeScript, style: ContentStyle): { pass: boolean; issues: ScriptIssue[]; wordCount: number } {
  const issues: ScriptIssue[] = [];
  const add = (issue: ScriptIssue) => issues.push(issue);
  const all = script.beats.map((beat) => beat.narration).join(" ");
  const total = words(all).length;

  // Structure: every beat the style needs, in order.
  const roles = script.beats.map((beat) => beat.role);
  for (const spec of style.beats) {
    if (!roles.includes(spec.role)) add({ code: "missing_beat", severity: "fix", beat: spec.role, evidence: `no ${spec.role} beat`, fix: spec.purpose });
  }
  const order = style.beats.map((spec) => spec.role);
  const positions = roles.map((role) => order.indexOf(role)).filter((index) => index >= 0);
  if (positions.some((value, index) => index > 0 && value < positions[index - 1]!)) {
    add({ code: "beat_order", severity: "fix", beat: "script", evidence: roles.join(" > "), fix: `Order beats as ${order.join(" > ")}.` });
  }

  if (total < style.wordBudget.min || total > style.wordBudget.max) {
    add({ code: "length", severity: "fix", beat: "script", evidence: `${total} words`, fix: `Keep the spoken script between ${style.wordBudget.min} and ${style.wordBudget.max} words.` });
  }

  for (const beat of script.beats) {
    const spec = style.beats.find((item) => item.role === beat.role);
    const text = beat.narration.trim();
    const count = words(text).length;
    const incomplete = incompleteSentence(text);
    if (incomplete) add({ code: "incomplete_sentence", severity: "fix", beat: beat.role, evidence: incomplete, fix: "Finish every sentence; no trailing ellipsis or dangling words." });
    if (GREETINGS.test(text)) add({ code: "greeting", severity: "fix", beat: beat.role, evidence: text.match(GREETINGS)![0], fix: "Start on the story, not a greeting." });
    const opener = text.match(OPENERS);
    if (opener) add({ code: "filler_opener", severity: "fix", beat: beat.role, evidence: opener[0], fix: "Cut channel talk; say the thing itself." });
    const filler = text.match(FILLER);
    if (filler) add({ code: "filler", severity: "fix", beat: beat.role, evidence: filler[0], fix: `Remove "${filler[0]}".` });
    const cta = text.match(CTA);
    if (cta) add({ code: "irrelevant_cta", severity: "fix", beat: beat.role, evidence: cta[0], fix: "No calls to action; end on the story." });
    const bait = text.match(CLICKBAIT);
    if (bait) add({ code: "clickbait", severity: "fix", beat: beat.role, evidence: bait[0], fix: "Replace hype with a concrete detail." });
    if (spec && (count < spec.minWords || count > spec.maxWords)) {
      add({ code: "beat_length", severity: count > spec.maxWords * 1.5 || count < spec.minWords / 2 ? "fix" : "note", beat: beat.role, evidence: `${count} words`, fix: `${spec.role} should be ${spec.minWords} to ${spec.maxWords} words.` });
    }
    for (const sentence of sentences(text)) {
      if (words(sentence).length > 24) add({ code: "long_sentence", severity: "note", beat: beat.role, evidence: sentence.slice(0, 80), fix: "Split sentences over 24 words for the ear." });
    }
    for (const hazard of UNSAFE) {
      const match = text.match(hazard.pattern);
      if (match) add({ code: "unsafe_advice", severity: "block", beat: beat.role, evidence: match[0], fix: `Do not recommend ${hazard.hazard}. Show the safe practice or cut the line.` });
    }
    if (style.factual) {
      for (const sentence of sentences(text)) {
        const fact = sentence.match(FACTUAL) ?? sentence.match(NARRATIVE_CLAIM);
        if (!fact) continue;
        const supported = script.claims.some((claim) => claim.support !== "illustrative" && overlap(claim.text, sentence).length >= 2);
        if (!supported) add({ code: "unsupported_claim", severity: "fix", beat: beat.role, evidence: sentence.slice(0, 120), fix: "Back the claim with a ledger entry (common knowledge or a named source) or soften it." });
      }
    }
    const missing = beat.emphasis.filter((word) => !text.toLowerCase().includes(word.toLowerCase()));
    if (missing.length) add({ code: "emphasis_not_spoken", severity: "note", beat: beat.role, evidence: missing.join(", "), fix: "Emphasis words must be words the narrator says." });
    if (!beat.visual.subject.trim()) add({ code: "no_visual", severity: "fix", beat: beat.role, evidence: "empty visual subject", fix: "Name one clear subject for the picture." });
  }

  if (style.fiction && PRESENTED_AS_TRUE.test(all)) {
    add({ code: "misleading_framing", severity: "block", beat: "script", evidence: all.match(PRESENTED_AS_TRUE)![0], fix: "This is original fiction; do not present it as real events." });
  }
  for (const claim of script.claims) {
    if (style.factual && claim.support === "source" && !claim.source?.trim()) {
      add({ code: "claim_without_source", severity: "fix", beat: "script", evidence: claim.text.slice(0, 120), fix: "Name the source or mark the claim common knowledge only if it truly is." });
    }
  }

  // Hook quality.
  const hook = script.beats.find((beat) => beat.role === "hook");
  if (hook) {
    const hookWords = words(hook.narration).length;
    if (hookWords > 18) add({ code: "hook_long", severity: "fix", beat: "hook", evidence: `${hookWords} words`, fix: "Land the hook in 18 words or fewer, as a complete sentence." });
    const payoff = script.beats.find((beat) => beat.role === "payoff");
    if (payoff && overlap(hook.narration, payoff.narration).length === 0 && style.id !== "comedy-sketch") {
      add({ code: "no_callback", severity: "fix", beat: "payoff", evidence: payoff.narration.slice(0, 80), fix: "Answer the hook: reuse one of its key words or images in the payoff." });
    }
  }
  // Story function: each middle beat must do its job, not only set a mood.
  if (style.id !== "curiosity-explainer") {
    const escalation = script.beats.find((beat) => beat.role === "escalation");
    if (escalation && !SETBACK.test(escalation.narration)) {
      add({ code: "no_setback", severity: "fix", beat: "escalation", evidence: escalation.narration.slice(0, 80), fix: "Show a concrete attempt that fails or makes things worse (an action, then what goes wrong)." });
    }
    const turn = script.beats.find((beat) => beat.role === "turn");
    if (turn && !DISCOVERY.test(turn.narration)) {
      add({ code: "no_turn", severity: "fix", beat: "turn", evidence: turn.narration.slice(0, 80), fix: "Make the protagonist discover something or decide something that changes the situation." });
    }
  }
  const resolving = script.beats.find((beat) => beat.role === "payoff");
  if (resolving && style.id !== "comedy-sketch" && !RESOLUTION.test(resolving.narration)) {
    add({ code: "no_resolution", severity: "fix", beat: "payoff", evidence: resolving.narration.slice(0, 80), fix: "Resolve the problem from the stakes beat in a concrete image." });
  }
  // Plan adherence: a beat must show the event the concept planned for it (the small writer drifts into mood).
  // Character names do not count as overlap: "Emma fumbles" does not show "Emma guides the drivers out".
  const names = new Set(script.world.characters.flatMap((character) => words(character.name.toLowerCase())));
  for (const beat of script.beats) {
    if (!beat.plan?.trim() || beat.role === "hook") continue;
    const shared = overlap(beat.plan, beat.narration).filter((word) => word.length > 3 && !names.has(word));
    // An explainer beat must actually explain its assigned facts (two shared content words, not one).
    if (shared.length < (style.factual ? 2 : 1)) {
      add({ code: "off_plan", severity: "fix", beat: beat.role, evidence: beat.narration.slice(0, 80), fix: `Show the planned event in concrete words: ${beat.plan.slice(0, 160)}` });
    }
  }
  const stakes = script.beats.find((beat) => beat.role === "stakes");
  // The payoff must answer the stakes, not drift to a mood ("a glimmer of hope"): it shares a content word
  // with the stakes line or its planned problem. Names do not count.
  const ending = script.beats.find((beat) => beat.role === "payoff");
  if (stakes && ending && style.id === "story-thriller") {
    const shared = overlap(`${stakes.narration} ${stakes.plan ?? ""}`, ending.narration).filter((word) => word.length > 3 && !names.has(word));
    if (!shared.length) add({ code: "payoff_ignores_stakes", severity: "fix", beat: "payoff", evidence: ending.narration.slice(0, 80), fix: `Show the problem from the stakes being solved by what the protagonist does: ${(stakes.plan || stakes.narration).slice(0, 140)}` });
  }
  if (stakes && !STAKES.test(stakes.narration)) {
    add({ code: "weak_stakes", severity: "fix", beat: "stakes", evidence: stakes.narration.slice(0, 80), fix: "Say what can be lost, and by when." });
  }

  // Repetition: the same three-word run in two beats reads as padding.
  const seen = new Map<string, BeatRole>();
  for (const beat of script.beats) {
    const list = words(beat.narration.toLowerCase().replace(/[^a-z0-9\s']/g, ""));
    for (let index = 0; index + 2 < list.length; index += 1) {
      const gram = list.slice(index, index + 3).join(" ");
      const earlier = seen.get(gram);
      if (earlier && earlier !== beat.role) {
        add({ code: "repetition", severity: "note", beat: beat.role, evidence: gram, fix: `Repeats "${gram}" from the ${earlier} beat.` });
        break;
      }
      seen.set(gram, beat.role);
    }
  }

  // Repeated lines: a run of six identical words in two beats is a copied sentence, not an echo.
  const runs = new Map<string, BeatRole>();
  const reported = new Set<BeatRole>();
  for (const beat of script.beats) {
    const list = words(beat.narration.toLowerCase().replace(/[^a-z0-9\s']/g, ""));
    for (let index = 0; index + 5 < list.length; index += 1) {
      const run = list.slice(index, index + 6).join(" ");
      const earlier = runs.get(run);
      if (earlier && earlier !== beat.role && !reported.has(beat.role)) {
        reported.add(beat.role);
        add({ code: "repeated_line", severity: "fix", beat: beat.role, evidence: run, fix: `This beat copies a line from the ${earlier} beat ("${run}"). Say something new that moves the video forward.` });
      }
      if (!earlier) runs.set(run, beat.role);
    }
  }

  return { pass: !issues.some((issue) => issue.severity !== "note"), issues, wordCount: total };
}

/** Deterministic clean-up before any rewrite: strip greetings, channel talk, filler words and CTAs. */
export function cleanNarration(text: string) {
  let out = text.replace(/\s+/g, " ").trim();
  out = out.replace(/(\.\.\.|…)+/g, ".");
  out = out.replace(GREETINGS, "").replace(/^[\s,!.]+/, "");
  out = out.replace(/\b(in (today'?s|this) video|let'?s (dive|get) (in|into|started)|without further ado|stay tuned)[^.!?]*[.!?]?/gi, "");
  out = out.replace(/,?\s*\b(basically|literally|actually|you know|so yeah|needless to say)\b,?/gi, " ");
  out = sentences(out).filter((sentence) => !CTA.test(sentence)).join(" ");
  out = out.replace(/\s+([,.!?])/g, "$1").replace(/\s+/g, " ").trim();
  if (out && !/[.!?]["')\]]?$/.test(out)) out = `${out}.`;
  return out.charAt(0).toUpperCase() + out.slice(1);
}
