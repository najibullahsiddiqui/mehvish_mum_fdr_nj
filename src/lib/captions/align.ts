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
          return {
            timing: "measured",
            words: payload.words.map((w) => ({
              word: w.word,
              startMs: Math.round(w.start * 1000),
              endMs: Math.round(w.end * 1000),
            })),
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