/**
 * Grounding for factual narration: a rewritten line may only use numbers and names that its source
 * sentences contain. It cannot prove a claim, but it stops the common failure of a small model, which
 * is adding dates, figures and names of its own.
 */
import { incompleteSentence, words } from "@/lib/creative/script-check";

const NUMBER = /\d[\d,.]*/g;
const NUMBER_WORD = /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|hundred|thousand|million|billion|half|quarter|dozen)\b/gi;
const PROPER = /(?<![.!?]["'”]?\s)(?<!^)\b[A-Z][a-z]{2,}\b/g;

const flat = (text: string) => text.toLowerCase().replace(/(\d),(\d)/g, "$1$2");

export function ungrounded(line: string, evidence: string) {
  const source = flat(evidence);
  const found = new Set<string>();
  for (const match of line.match(NUMBER) ?? []) {
    const number = match.replace(/,/g, "").replace(/\.$/, "");
    if (!source.includes(number)) found.add(match);
  }
  for (const match of line.match(NUMBER_WORD) ?? []) if (!source.includes(match.toLowerCase())) found.add(match);
  for (const match of line.match(PROPER) ?? []) if (!source.includes(match.toLowerCase().replace(/s$/, ""))) found.add(match);
  return [...found];
}

/** A source sentence made fit to be read aloud: no citation marks, brackets or pronunciation guides. */
export function speakable(sentence: string) {
  let text = sentence.replace(/\[[^\]]*\]/g, "");
  for (let previous = ""; previous !== text; ) {
    previous = text;
    text = text.replace(/\s*\([^()]*\)/g, "");
  }
  return text.replace(/\s+([,.;:])/g, "$1").replace(/\s{2,}/g, " ").trim();
}

export function lineProblems(line: string, evidence: string, seen: string[], maxWords = 45) {
  const problems: string[] = [];
  const count = words(line).length;
  if (count < 5) problems.push("too short");
  if (count > maxWords) problems.push("too long");
  if (incompleteSentence(line)) problems.push("incomplete sentence");
  const extra = ungrounded(line, evidence);
  if (extra.length) problems.push(`not in the source: ${extra.join(", ")}`);
  if (/\b(in this video|let'?s (dive|explore|take a look)|welcome|subscribe)\b/i.test(line)) problems.push("filler opening");
  if (repeats(line, seen)) problems.push("repeats an earlier line");
  return problems;
}

const tokens = (text: string) => text.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(Boolean);

/** True when five words in a row already appeared in an earlier line. */
export function repeats(line: string, earlier: string[]) {
  const phrases = new Set<string>();
  for (const text of earlier) {
    const list = tokens(text);
    for (let i = 0; i + 5 <= list.length; i += 1) phrases.add(list.slice(i, i + 5).join(" "));
  }
  const list = tokens(line);
  for (let i = 0; i + 5 <= list.length; i += 1) if (phrases.has(list.slice(i, i + 5).join(" "))) return true;
  return false;
}
