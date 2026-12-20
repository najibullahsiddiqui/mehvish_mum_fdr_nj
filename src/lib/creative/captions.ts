import type { CaptionLook } from "@/lib/creative/styles";

/** A spoken word on the final timeline. */
export type TimedWord = { word: string; startMs: number; endMs: number; emphasis?: boolean; speaker?: string };
export type CaptionChunk = { words: TimedWord[]; startMs: number; endMs: number };

export type CaptionReport = {
  lines: number;
  maxCharsPerLine: number;
  maxWordsPerLine: number;
  maxCps: number;
  linesOverCps: number;
  /** Start (s) of each 1.5 s window read faster than the cap; used to pick the beat to slow down. */
  fastAtSec: number[];
  minLineMs: number;
  emphasized: number;
  centerY: number;
  timing: "measured" | "approximate";
};

/** Reading speed above this is hard to follow on a phone (same cap as the standard captions). */
export const STYLED_MAX_CPS = 17;

const PLAY = { x: 1080, y: 1920 };

function assTime(ms: number) {
  const cs = Math.max(0, Math.round(ms / 10));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
}

function escapeAss(text: string) {
  return text.replace(/\\/g, "\\\\").replace(/\{/g, "(").replace(/\}/g, ")").replace(/\n/g, " ");
}

/**
 * Short lines for a phone screen: break at the style's word and character limits, after sentence or
 * clause punctuation, and whenever the speaker changes. Each line stays up until the next begins, or
 * 400 ms after its last word, so there is no flicker between lines.
 */
export function chunkStyledCaptions(words: TimedWord[], look: Pick<CaptionLook, "maxWordsPerLine" | "maxCharsPerLine">): CaptionChunk[] {
  const chunks: CaptionChunk[] = [];
  let current: TimedWord[] = [];
  const flush = () => {
    if (current.length) chunks.push({ words: current, startMs: current[0]!.startMs, endMs: current[current.length - 1]!.endMs });
    current = [];
  };
  for (const word of words) {
    const text = [...current, word].map((item) => item.word).join(" ");
    const speakerChange = current.length > 0 && current[0]!.speaker !== word.speaker;
    const gap = current.length > 0 && word.startMs - current[current.length - 1]!.endMs > 700;
    if (current.length && (current.length >= look.maxWordsPerLine || text.length > look.maxCharsPerLine || speakerChange || gap)) flush();
    current.push(word);
    if (/[.!?]$/.test(word.word) || (/[,;:]$/.test(word.word) && current.length >= 2)) flush();
  }
  flush();
  chunks.forEach((chunk, index) => {
    const next = chunks[index + 1];
    const hold = chunk.endMs + 400;
    chunk.endMs = next ? Math.max(chunk.endMs, Math.min(hold, next.startMs)) : hold;
  });
  return chunks;
}

/**
 * Styled captions: each line pops in, the word being spoken is highlighted and slightly larger, and
 * emphasis words keep their own colour. Lines sit at the style's height, inside the area that phone
 * apps leave clear. Speakers can carry their own colour in dialogue.
 */
export function buildStyledAss(input: { words: TimedWord[]; look: CaptionLook; timing: "measured" | "approximate"; speakerColors?: Record<string, string> }) {
  const { look } = input;
  const chunks = chunkStyledCaptions(input.words, look);
  const x = Math.round(PLAY.x / 2);
  const y = Math.round(PLAY.y * look.centerY);
  const border = look.boxed ? 3 : 1;
  const back = look.boxed ? "&H64000000" : "&H96000000";
  const header = `[Script Info]
Title: CreatorPilot styled captions (${input.timing})
ScriptType: v4.00+
WrapStyle: 2
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709
PlayResX: ${PLAY.x}
PlayResY: ${PLAY.y}

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,${look.font},${look.fontSize * 1.5},${look.textColor},${look.textColor},&H00000000,${back},-1,0,0,0,100,100,1,0,${border},${look.boxed ? 12 : look.outline},${look.boxed ? 0 : 2},5,60,60,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  let maxCps = 0;
  let linesOverCps = 0;
  let minLineMs = Infinity;
  let emphasized = 0;
  const events: string[] = [];
  for (const chunk of chunks) {
    const chars = chunk.words.map((word) => word.word).join("").length;
    const spokenMs = Math.max(1, chunk.words[chunk.words.length - 1]!.endMs - chunk.startMs);
    const cps = chars / (Math.max(spokenMs, chunk.endMs - chunk.startMs) / 1000);
    maxCps = Math.max(maxCps, cps);
    if (cps > STYLED_MAX_CPS) linesOverCps += 1;
    minLineMs = Math.min(minLineMs, chunk.endMs - chunk.startMs);
    const base = chunk.words[0]!.speaker && input.speakerColors?.[chunk.words[0]!.speaker] ? input.speakerColors[chunk.words[0]!.speaker]! : look.textColor;
    chunk.words.forEach((active, index) => {
      const start = index === 0 ? chunk.startMs : active.startMs;
      const end = index + 1 < chunk.words.length ? chunk.words[index + 1]!.startMs : chunk.endMs;
      if (end <= start) return;
      // Scale is set per word, so the pop-in is applied per word too (a line-level tag would be overridden).
      const popping = index === 0 && look.popMs > 0;
      const text = chunk.words
        .map((word, wordIndex) => {
          const colour = wordIndex === index ? look.activeColor : word.emphasis ? look.emphasisColor : base;
          const scale = wordIndex === index ? 108 : 100;
          const size = popping ? `\\fscx${Math.round(scale * 0.82)}\\fscy${Math.round(scale * 0.82)}\\t(0,${look.popMs},\\fscx${scale}\\fscy${scale})` : `\\fscx${scale}\\fscy${scale}`;
          return `{\\c${colour}${size}}${escapeAss(word.word.toUpperCase())}`;
        })
        .join(" ");
      events.push(`Dialogue: 0,${assTime(start)},${assTime(end)},Cap,,0,0,0,,{\\an5\\pos(${x},${y})}${text}`);
    });
    emphasized += chunk.words.filter((word) => word.emphasis).length;
  }
  // Reading demand over rolling windows of at least 1.5 s: word-by-word captions flash short lines, so a
  // per-line rate overstates how fast the viewer must read.
  maxCps = 0;
  linesOverCps = 0;
  const fastAtSec: number[] = [];
  chunks.forEach((chunk, index) => {
    let end = index;
    while (end + 1 < chunks.length && chunks[end]!.endMs - chunk.startMs < 1500) end += 1;
    const span = chunks.slice(index, end + 1);
    const chars = span.reduce((sum, item) => sum + item.words.map((word) => word.word).join("").length, 0);
    const cps = chars / Math.max(0.001, (chunks[end]!.endMs - chunk.startMs) / 1000);
    maxCps = Math.max(maxCps, cps);
    if (cps > STYLED_MAX_CPS) {
      linesOverCps += 1;
      fastAtSec.push(Math.round(chunk.startMs / 100) / 10);
    }
  });
  const report: CaptionReport = {
    lines: chunks.length,
    maxCharsPerLine: Math.max(0, ...chunks.map((chunk) => chunk.words.map((word) => word.word).join(" ").length)),
    maxWordsPerLine: Math.max(0, ...chunks.map((chunk) => chunk.words.length)),
    maxCps: Math.round(maxCps * 10) / 10,
    linesOverCps,
    fastAtSec,
    minLineMs: Number.isFinite(minLineMs) ? minLineMs : 0,
    emphasized,
    centerY: look.centerY,
    timing: input.timing,
  };
  return { ass: `${header}${events.join("\n")}\n`, report, chunks };
}
