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

function assTime(ms: number) {
  const cs = Math.max(0, Math.round(ms / 10));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(c).padStart(2, "0")}`;
}

export function buildAssKaraoke(input: {
  lines: Array<{ words: WordTiming[] }>;
  platform: keyof typeof PLAY_RES;
  timingKind: CaptionTimingKind;
  marginBottomPercent?: number;
  marginRightPercent?: number;
}) {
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
      const end = line.words[line.words.length - 1]!.endMs;
      if (charsPerSecond(line.words, start, end) > 17 && line.words.length > 1) {
        throw new Error("Caption reading speed exceeds 17 characters per second.");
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
  return `${header}${events}\n`;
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