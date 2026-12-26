import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { renderMotionCardSvg, type MotionCardKind } from "@/lib/assets/motion-cards";

const execFileAsync = promisify(execFile);

function escapeDrawtext(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'").slice(0, 72);
}

const CARD_COLORS: Record<MotionCardKind, string> = {
  number_reveal: "0x1e3a8a",
  comparison_bars: "0x1f2937",
  map_pin: "0x1e293b",
  quote: "0x312e81",
};

export async function renderMotionCardPng(input: {
  ffmpegPath: string;
  kind: MotionCardKind;
  payload: Record<string, string | number>;
  outputPng: string;
  outputSvg: string;
  width: number;
  height: number;
}) {
  const svg = renderMotionCardSvg(input.kind, input.payload);
  await writeFile(input.outputSvg, svg, "utf8");
  const title = escapeDrawtext(String(input.payload.title || "Fact"));
  const value = escapeDrawtext(String(input.payload.value || ""));
  const font = process.platform === "win32" ? "C\\\\:/Windows/Fonts/arial.ttf" : "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf";
  const vf = `drawtext=fontfile=${font}:text='${title}':fontcolor=white:fontsize=48:x=(w-text_w)/2:y=h*0.38,drawtext=fontfile=${font}:text='${value}':fontcolor=0x7dd3fc:fontsize=72:x=(w-text_w)/2:y=h*0.52`;
  await execFileAsync(
    input.ffmpegPath,
    [
      "-y",
      "-f",
      "lavfi",
      "-i",
      `color=c=${CARD_COLORS[input.kind]}:s=${input.width}x${input.height}:d=1`,
      "-vf",
      vf,
      "-frames:v",
      "1",
      input.outputPng,
    ],
    { timeout: 30_000, windowsHide: true },
  );
  return { png: input.outputPng, svg: input.outputSvg, rights: "original" as const };
}
