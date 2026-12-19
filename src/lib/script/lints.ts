import { resolveTemplate, type ScriptTemplateId } from "@/lib/script/beats";

export type ScriptLintIssue = { code: string; message: string; beat?: string };

const BANNED = [/hey guys/i, /welcome back/i, /smash that like/i, /in today's video/i];

export function wordCount(text: string) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function lintRetentionScript(input: {
  templateId: ScriptTemplateId | string;
  hook: string;
  beats: Array<{ name: string; text: string; evidenceId?: string | null }>;
  factualMode?: boolean;
}) {
  const template = resolveTemplate(input.templateId);
  const issues: ScriptLintIssue[] = [];
  const fullText = [input.hook, ...input.beats.map((b) => b.text)].join(" ");
  const words = wordCount(fullText);
  const wps = words / template.targetDurationSec;
  if (wps < template.wpsMin || wps > template.wpsMax) {
    issues.push({
      code: "wps_band",
      message: `Words per second ${wps.toFixed(2)} outside ${template.wpsMin}-${template.wpsMax} for ${template.id}.`,
    });
  }
  const opener = input.hook.trim().split(/\s+/).filter(Boolean);
  if (opener.length > 9) issues.push({ code: "hook_length", message: "Hook opener exceeds 9 words.", beat: "hook" });
  if (/^(hi|hello|hey)\b/i.test(input.hook.trim())) {
    issues.push({ code: "hook_greeting", message: "Hook must not open with a greeting.", beat: "hook" });
  }
  for (const phrase of BANNED) {
    if (phrase.test(fullText)) issues.push({ code: "banned_phrase", message: `Banned phrase matched: ${phrase}` });
  }
  for (const beat of input.beats) {
    for (const sentence of beat.text.split(/(?<=[.!?])\s+/)) {
      if (sentence.split(/\s+/).length > 28) {
        issues.push({ code: "sentence_length", message: "Sentence too long for short-form.", beat: beat.name });
      }
    }
    if (input.factualMode && beat.text.match(/\d|%|₹|\$/) && !beat.evidenceId) {
      issues.push({ code: "missing_evidence", message: "Factual beat needs evidenceId.", beat: beat.name });
    }
  }
  if (template.id === "educational-short" || template.id === "facts") {
    const loop = input.beats.find((b) => b.name === "loop" || b.name === "payoff");
    if (loop && !loop.text.toLowerCase().includes(input.hook.split(/\s+/).slice(0, 3).join(" ").toLowerCase().slice(0, 12))) {
      issues.push({ code: "loop_line", message: "Short should callback to hook language in payoff/loop.", beat: loop.name });
    }
  }
  return { pass: issues.length === 0, issues, wps, words };
}