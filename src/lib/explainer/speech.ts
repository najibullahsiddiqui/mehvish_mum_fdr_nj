/** How a script is read aloud. Captions keep the written words; only the voice gets the respelling. */

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Replaces whole words or phrases before synthesis, longest first. A phrase can pin down a word that is
 * only sometimes wrong: "one as" (the Roman coin) is respelled, the everyday "as" is left alone.
 */
export function spokenText(narration: string, say: Record<string, string>) {
  const phrases = Object.keys(say).sort((a, b) => b.length - a.length);
  if (!phrases.length) return narration;
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${phrases.map(escape).join("|")})(?![\\p{L}\\p{N}])`, "giu");
  const lookup = new Map(phrases.map((phrase) => [phrase.toLowerCase(), say[phrase]!]));
  return narration.replace(pattern, (found) => lookup.get(found.toLowerCase()) ?? found);
}
