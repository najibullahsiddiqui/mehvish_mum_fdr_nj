import type { WordTiming } from "@/lib/captions/ass";
import { approximateWordTimings } from "@/lib/captions/ass";

type AlignResponse = { words: Array<{ word: string; start: number; end: number }>; timing: "measured" | "approximate" };

export async function alignWordsToAudio(input: {
  text: string;
  audioPath: string;
  startMs?: number;
  endMs?: number;
}): Promise<{ words: WordTiming[]; timing: "measured" | "approximate" }> {
  const startMs = input.startMs ?? 0;
  const endMs = input.endMs ?? startMs + 5000;
  const baseUrl = process.env.LOCAL_ALIGN_URL?.trim();
  const enabled = process.env.LOCAL_ALIGN_ENABLED === "true";
  if (enabled && baseUrl) {
    try {
      const response = await fetch(`${baseUrl.replace(/\/$/, "")}/align`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(60_000),
        body: JSON.stringify({ text: input.text, audioPath: input.audioPath }),
      });
      if (response.ok) {
        const payload = (await response.json()) as AlignResponse;
        if (payload.words?.length) {
          // Timings are measured; the words shown are the script's own (the recognizer misspells names).
          return {
            timing: "measured",
            words: retimeScriptWords(
              input.text,
              payload.words.map((w) => ({ word: w.word, startMs: Math.round(w.start * 1000), endMs: Math.round(w.end * 1000) })),
            ),
          };
        }
      }
    } catch {
      // fall through to approximate
    }
  }
  return {
    timing: "approximate",
    words: approximateWordTimings(input.text, startMs, endMs),
  };
}

const norm = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");

function similar(a: string, b: string) {
  if (a === b) return true;
  if (!a || !b) return false;
  // Same start and close length: "Eli" / "Ali", "Mara's" / "Maras".
  return a.length > 2 && b.length > 2 && a.slice(1) === b.slice(1) || (a.slice(0, 3) === b.slice(0, 3) && Math.abs(a.length - b.length) <= 2);
}

/**
 * Puts the script's words on the recognizer's measured timings. A minimal-edit alignment pairs each
 * script word with a recognized word (matched or substituted); script words the recognizer skipped get
 * times interpolated between their neighbours. The caption text is therefore exactly the script.
 */
export function retimeScriptWords(script: string, recognized: WordTiming[]): WordTiming[] {
  const tokens = script.split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  if (!recognized.length) return approximateWordTimings(script, 0, 1000);
  const a = tokens.map(norm);
  const b = recognized.map((word) => norm(word.word));
  const n = a.length;
  const m = b.length;
  const cost = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = 0; i <= n; i += 1) cost[i]![0] = i;
  for (let j = 0; j <= m; j += 1) cost[0]![j] = j;
  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      const sub = cost[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : similar(a[i - 1]!, b[j - 1]!) ? 0.4 : 1);
      cost[i]![j] = Math.min(sub, cost[i - 1]![j]! + 1, cost[i]![j - 1]! + 1);
    }
  }
  const timed: Array<{ startMs: number; endMs: number } | null> = new Array(n).fill(null);
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    const sub = cost[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : similar(a[i - 1]!, b[j - 1]!) ? 0.4 : 1);
    if (cost[i]![j] === sub) {
      timed[i - 1] = { startMs: recognized[j - 1]!.startMs, endMs: recognized[j - 1]!.endMs };
      i -= 1;
      j -= 1;
    } else if (cost[i]![j] === cost[i - 1]![j]! + 1) i -= 1;
    else j -= 1;
  }
  // Interpolate script words that had no recognized partner.
  const first = recognized[0]!.startMs;
  const last = recognized[recognized.length - 1]!.endMs;
  let index = 0;
  while (index < n) {
    if (timed[index]) {
      index += 1;
      continue;
    }
    let end = index;
    while (end < n && !timed[end]) end += 1;
    const from = index > 0 ? timed[index - 1]!.endMs : first;
    const to = end < n ? timed[end]!.startMs : last;
    const span = Math.max(0, to - from) / (end - index);
    for (let k = index; k < end; k += 1) timed[k] = { startMs: Math.round(from + span * (k - index)), endMs: Math.round(from + span * (k - index + 1)) };
    index = end;
  }
  return tokens.map((word, k) => ({ word, startMs: timed[k]!.startMs, endMs: Math.max(timed[k]!.startMs + 1, timed[k]!.endMs) }));
}
