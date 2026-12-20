import type { HookScore } from "@/lib/creative/hooks";
import type { CreativeScript, checkCreativeScript } from "@/lib/creative/script-check";
import type { ContentStyle } from "@/lib/creative/styles";

/** The script as a readable document: beats, delivery notes, the picture for each beat, and open issues. */
export function scriptMarkdown(script: CreativeScript, style: ContentStyle, check: ReturnType<typeof checkCreativeScript>) {
  const lines = [
    `# ${script.title}`,
    "",
    `*${script.logline}*`,
    "",
    `Style: ${style.label}. ${style.fiction ? "Original fiction; invented people and events." : "Explainer; every factual line is backed by the fact sheet below."}`,
    "",
    `World: ${script.world.setting}. Palette: ${script.world.palette || "n/a"}.`,
    ...script.world.characters.map((character) => `- ${character.name}: ${character.look}`),
    "",
  ];
  for (const beat of script.beats) {
    lines.push(`## ${beat.role} (${beat.emotion})${beat.speaker ? ` · ${beat.speaker}` : ""}`, "", beat.narration, "", `Picture: ${beat.visual.shot} of ${beat.visual.subject}${beat.visual.action ? `, ${beat.visual.action}` : ""}${beat.visual.setting ? `, ${beat.visual.setting}` : ""}.${beat.emphasis.length ? ` Emphasis: ${beat.emphasis.join(", ")}.` : ""}`, "");
  }
  if (script.claims.length) {
    lines.push("## Fact sheet", "");
    for (const claim of script.claims) lines.push(`- ${claim.text}${claim.source ? ` (${claim.source})` : ""}`);
    lines.push("");
  }
  lines.push(`## Validation`, "", `${check.wordCount} words. ${check.pass ? "Passed." : "Open issues:"}`);
  for (const issue of check.issues) lines.push(`- ${issue.severity} ${issue.code} (${issue.beat}): "${issue.evidence}". ${issue.fix}`);
  return `${lines.join("\n")}\n`;
}

/**
 * Everything the owner needs to upload by hand. Nothing here publishes: the pack is a checklist and
 * text to copy, with the disclosures this video requires.
 */
export function buildPublishingPack(input: {
  script: CreativeScript;
  style: ContentStyle;
  hooks: HookScore[];
  durationSec: number;
  imageModel: string;
  voices: string[];
  cast?: Array<{ name: string }>;
  label?: string;
}) {
  const { script, style } = input;
  const disclosures = [
    "Pictures were made with a local AI image model and moved by a virtual camera.",
    `The narration is a synthetic voice (${input.voices.join(", ")}).`,
    ...(style.fiction ? ["Original fiction. Any resemblance to real people or events is coincidental."] : []),
    ...(input.cast?.length ? ["Characters are still frames: no lip sync and no character animation."] : []),
  ];
  const tags = [...new Set(script.topic.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 3))].slice(0, 5);
  return {
    kind: "manual-publishing-pack",
    label: input.label ?? null,
    status: "draft for owner review: not approved, not published",
    platform: "YouTube Shorts (manual upload)",
    durationSec: Math.round(input.durationSec * 10) / 10,
    titleOptions: [script.title, ...input.hooks.slice(0, 2).map((hook) => hook.hook.replace(/[.!]$/, "")).filter((hook) => hook.length <= 90)],
    description: [script.logline, "", ...disclosures].join("\n"),
    hashtags: [...tags.map((tag) => `#${tag}`), "#shorts"],
    pinnedComment: style.fiction ? "What would you have done in their place?" : "Which part surprised you most?",
    thumbnail: { source: "thumbnail.jpg (frame 0.9 s, the hook)", textOption: script.title.split(" ").slice(0, 4).join(" ") },
    aiDisclosure: { syntheticMedia: true, alteredOrSyntheticContentLabel: "Turn on the platform's altered or synthetic content label.", details: disclosures, imageModel: input.imageModel },
    checklist: [
      "Watch the whole video with sound before uploading.",
      "Read the creative report and the script; fix anything that is wrong.",
      "Upload final.mp4 by hand; paste the title, description and hashtags.",
      "Turn on the synthetic or altered content disclosure.",
      "Do not claim it is a true story." ,
    ].filter((item) => style.fiction || !item.includes("true story")),
  };
}
