export function buildHookTitleThumbnailVariants(input: { topic: string; hook: string }) {
  const base = input.hook.trim() || input.topic.trim();
  return {
    hooks: [
      base,
      `Stop scrolling: ${base.replace(/\.$/, "")}`,
      `The part nobody explains about ${input.topic.toLowerCase()}`,
    ],
    titles: [
      input.topic.slice(0, 70),
      `${input.topic.slice(0, 50)} (explained)`,
      `Why ${input.topic.toLowerCase()} matters now`,
    ],
    thumbnailTexts: [
      input.topic.split(/\s+/).slice(0, 4).join(" "),
      "Watch this",
      "Real answer",
    ],
  };
}