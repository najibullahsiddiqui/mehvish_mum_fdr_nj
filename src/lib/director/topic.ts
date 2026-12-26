const DURATION_PREFIX = /^(?:create|make)\s+(?:an?\s+)?(?:original\s+)?(?:\d+\s*[- ]?\s*second\s+)?(?:engaging\s+)?(?:youtube\s+)?(?:short|video|documentary)?\s*/i;

export function topicFromDirectorPrompt(prompt: string): string {
  const trimmed = prompt.trim();
  const about = trimmed.match(/\babout\s+(.+?)(?:,|\.| using | with |$)/i);
  if (about?.[1]?.trim()) return about[1].trim().slice(0, 180);

  const why = trimmed.match(/\bwhy\s+[^,.]+/i);
  if (why?.[0]?.trim()) return why[0].trim().slice(0, 180);

  return trimmed
    .replace(DURATION_PREFIX, "")
    .replace(/^create an original\s+/i, "")
    .replace(/^make a\s+/i, "")
    .trim()
    .slice(0, 180);
}
