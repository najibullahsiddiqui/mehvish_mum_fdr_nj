import type { CaptionChunk } from "@/lib/creative/captions";

const time = (ms: number) => {
  const cs = Math.round(ms / 10);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${Math.floor(cs / 360000)}:${pad(Math.floor(cs / 6000) % 60)}:${pad(Math.floor(cs / 100) % 60)}.${pad(cs % 100)}`;
};

/** Plain boxed subtitles for 16:9, below the ground line so they never cover the drawing. */
export function explainerAss(chunks: CaptionChunk[], timing: "measured" | "approximate") {
  const events = chunks.map((chunk) => `Dialogue: 0,${time(chunk.startMs)},${time(chunk.endMs)},Cap,,0,0,0,,${chunk.words.map((word) => word.word.replace(/[{}\\]/g, "")).join(" ")}`);
  return `[Script Info]
Title: Explainer captions (${timing})
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,Arial,58,&H00FFFFFF,&H00FFFFFF,&H40000000,&H40000000,-1,0,0,0,100,100,0,0,3,10,0,2,80,80,70,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events.join("\n")}
`;
}
