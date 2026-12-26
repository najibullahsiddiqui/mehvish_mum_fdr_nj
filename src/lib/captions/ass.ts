export type WordTiming = {
  word: string;
  startMs: number;
  endMs: number;
  emphasis?: boolean;
};

export type CaptionTimingKind = "measured" | "approximate";

const PLAY_RES = { shorts: { x: 1080, y: 1920 }, reels: { x: 1080, y: 1920 }, long: { x: 1920, y: 1080 } };

export function charsPerSecond(words: WordTiming[], startMs: number, endMs: number) {
  const text = words.map((w) => w.word).join("");
  const sec = Math.max(0.001, (endMs - startMs) / 1000);
  return text.length / sec;
}

export function approximateWordTimings(text: string, startMs: number, endMs: number): WordTiming[] {
  const parts = text.match(/\*\*[^*]+\*\*|[^\s]+/g) ?? [];
  const duration = Math.max(1, endMs - startMs);
  const weights = parts.map((p) => (p.startsWith("**") ? 1.4 : 1));
  const total = weights.reduce((a, b) => a + b, 0);
  let cursor = startMs;
  return parts.map((token, index) => {
    const slice = (duration * weights[index]!) / total;
    const clean = token.replace(/^\*\*|\*\*$/g, "");
    const timing = { word: clean, startMs: cursor, endMs: cursor + slice, emphasis: token.startsWith("**") };
    cursor += slice;
    return timing;
  });
}

export const CAPTION_MAX_CPS = 17;

export type CaptionLine = { words: WordTiming[]; displayEndMs?: number };

/**
 * Splits word timings into short on-screen caption lines. Breaks after sentence punctuation,
 * or when a line would exceed maxWords or maxChars. Each line is held after its last word,
 * up to the next line's start, until it meets the reading-speed cap where room allows.
 */
export function chunkCaptionLines(
  words: WordTiming[],
  options: { maxWords?: number; maxChars?: number; maxCps?: number; maxHoldMs?: number; nextStartMs?: number } = {},
): CaptionLine[] {
  const maxWords = options.maxWords ?? 6;
  const maxChars = options.maxChars ?? 28;
  const maxCps = options.maxCps ?? CAPTION_MAX_CPS;
  const maxHoldMs = options.maxHoldMs ?? 600;
  const groups: WordTiming[][] = [];
  let current: WordTiming[] = [];
  for (const word of words) {
    const textLength = [...current, word].map((w) => w.word).join(" ").length;
    if (current.length && (current.length >= maxWords || textLength > maxChars)) {
      groups.push(current);
      current = [];
    }
    current.push(word);
    if (/[.!?;:]$/.test(word.word)) {
      groups.push(current);
      current = [];
    }
  }
  if (current.length) groups.push(current);

  return groups.map((group, index) => {
    const start = group[0]!.startMs;
    const lastEnd = group[group.length - 1]!.endMs;
    const next = groups[index + 1]?.[0]?.startMs ?? options.nextStartMs ?? lastEnd + maxHoldMs;
    const chars = group.map((w) => w.word).join("").length;
    const readableEnd = start + (chars / maxCps) * 1000;
    const displayEndMs = Math.max(lastEnd, Math.min(readableEnd, next, lastEnd + maxHoldMs));
    return { words: group, displayEndMs: Math.round(displayEndMs) };
  });
}

function assTime(ms: number) {
  const cs = Math.max(0, Math.round(ms / 10));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(c).padStart(2, "0")}`;
}

export function buildAssKaraoke(input: {
  lines: CaptionLine[];
  platform: keyof typeof PLAY_RES;
  timingKind: CaptionTimingKind;
  marginBottomPercent?: number;
  marginRightPercent?: number;
  /** throw (default) refuses fast lines. report keeps them and counts them in the returned stats. */
  cpsPolicy?: "throw" | "report";
}) {
  return buildAssKaraokeWithStats(input).ass;
}

export function buildAssKaraokeWithStats(input: {
  lines: CaptionLine[];
  platform: keyof typeof PLAY_RES;
  timingKind: CaptionTimingKind;
  marginBottomPercent?: number;
  marginRightPercent?: number;
  cpsPolicy?: "throw" | "report";
}) {
  let maxCps = 0;
  let linesOverCap = 0;
  const res = PLAY_RES[input.platform] ?? PLAY_RES.shorts;
  const marginV = Math.round(res.y * ((input.marginBottomPercent ?? 20) / 100));
  const marginR = Math.round(res.x * ((input.marginRightPercent ?? 12) / 100));
  const header = `[Script Info]
Title: CreatorPilot captions (${input.timingKind})
ScriptType: v4.00+
WrapStyle: 0
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709
PlayResX: ${res.x}
PlayResY: ${res.y}

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,42,&H00FFFFFF,&H000088FF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,3,1,2,40,${marginR},${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const events = input.lines
    .map((line) => {
      if (!line.words.length) return "";
      const start = line.words[0]!.startMs;
      const end = Math.max(line.words[line.words.length - 1]!.endMs, line.displayEndMs ?? 0);
      const cps = charsPerSecond(line.words, start, end);
      maxCps = Math.max(maxCps, cps);
      if (cps > CAPTION_MAX_CPS) {
        if ((input.cpsPolicy ?? "throw") === "throw") {
          throw new Error(`Caption reading speed exceeds ${CAPTION_MAX_CPS} characters per second.`);
        }
        linesOverCap += 1;
      }
      const karaoke = line.words
        .map((w) => {
          const durCs = Math.max(1, Math.round((w.endMs - w.startMs) / 10));
          const text = w.emphasis ? `{\\b1}${w.word}{\\b0}` : w.word;
          return `{\\kf${durCs}}${text}`;
        })
        .join(" ");
      return `Dialogue: 0,${assTime(start)},${assTime(end)},Default,,0,0,0,,${karaoke}`;
    })
    .filter(Boolean)
    .join("\n");
  return {
    ass: `${header}${events}\n`,
    stats: { lines: input.lines.length, maxCps: Math.round(maxCps * 10) / 10, linesOverCap, cpsCap: CAPTION_MAX_CPS },
  };
}

export function splitWordsForCps(words: WordTiming[], maxCps = 17): Array<{ words: WordTiming[] }> {
  if (!words.length) return [];
  const lines: Array<{ words: WordTiming[] }> = [];
  let current: WordTiming[] = [];
  for (const word of words) {
    const next = [...current, word];
    const start = next[0]!.startMs;
    const end = next[next.length - 1]!.endMs;
    if (current.length && (charsPerSecond(next, start, end) > maxCps || current.length >= 6)) {
      lines.push({ words: current });
      current = [word];
    } else {
      current = next;
    }
  }
  if (current.length) lines.push({ words: current });
  return lines;
}

export function assertNoOverlaps(lines: Array<{ words: WordTiming[] }>) {
  let lastEnd = 0;
  for (const line of lines) {
    const start = line.words[0]?.startMs ?? 0;
    const end = line.words[line.words.length - 1]?.endMs ?? 0;
    if (start < lastEnd) throw new Error("Caption cue overlap detected.");
    lastEnd = end;
  }
}